// SIMP topology optimization in WebGPU on top of the multigrid Hex8 solver.
// Density filter (cone, radius rmin, over active elements), SIMP p, OC update with move limit.
// The volume multiplier is found on the GPU: each round evaluates 32 log-spaced candidates
// in one pass and narrows the bracket (no host round trips inside the bisection).

import { Hex8GalerkinSolver } from "./galerkin.js";
import { Hex8MGSolver } from "./mg.js";
import { dispatch2D, IDX } from "./solver.js";
import { hex8KE, keBlocksStd140 } from "./hex8.js";

const WG = 64;
const NL = 32;       // candidates per round
const OC_WG = 256;
const OC_NWG = 256;  // stage-1 workgroups for the volume sums

function elemWGSL(nx, ny, nz, rmin) {
  const R = Math.ceil(rmin) - 1;
  return /* wgsl */ `
const NX: i32 = ${nx}; const NY: i32 = ${ny}; const NZ: i32 = ${nz};
const NEL: u32 = ${nx * ny * nz}u;
const RR: i32 = ${R}; const RMIN: f32 = ${rmin};
${IDX(WG)}
struct P { penal: f32, emin: f32, e0: f32, mvl: f32 };
@group(0) @binding(0) var<uniform> prm: P;
@group(0) @binding(1) var<storage, read> T: array<u32>;        // element type (0 void, 1 free, 2 passive)
@group(0) @binding(2) var<storage, read_write> A: array<f32>;
@group(0) @binding(3) var<storage, read_write> B: array<f32>;
@group(0) @binding(4) var<storage, read_write> C: array<f32>;
fn coords(e: u32) -> vec3<i32> { let z = i32(e % u32(NZ)); let t = i32(e / u32(NZ)); return vec3<i32>(t / NY, t % NY, z); }
fn ty(e: u32) -> u32 { return (T[e >> 2u] >> ((e & 3u) * 8u)) & 255u; }
fn wsum(e: u32, mode: u32) -> f32 {
  // mode 0: Hs = sum w ; 1: sum w * A ; 2: sum w * A / B (adjoint, B = Hs)
  let c = coords(e);
  var s = 0.0;
  for (var dx = -RR; dx <= RR; dx++) { let x = c.x + dx; if (x < 0 || x >= NX) { continue; }
  for (var dy = -RR; dy <= RR; dy++) { let y = c.y + dy; if (y < 0 || y >= NY) { continue; }
  for (var dz = -RR; dz <= RR; dz++) { let z = c.z + dz; if (z < 0 || z >= NZ) { continue; }
    let w = RMIN - sqrt(f32(dx * dx + dy * dy + dz * dz));
    if (w <= 0.0) { continue; }
    let j = u32((x * NY + y) * NZ + z);
    if (ty(j) == 0u) { continue; }
    if (mode == 0u) { s += w; } else if (mode == 1u) { s += w * A[j]; } else { s += w * A[j] / B[j]; }
  } } }
  return s;
}
// C = Hs
@compute @workgroup_size(${WG})
fn hs(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let e = gidx(gid, nwg); if (e >= NEL) { return; }
  C[e] = select(1.0, wsum(e, 0u), ty(e) != 0u);
}
// xPhys (C) = H x (A) / Hs (B); passive = 1; void = 0
@compute @workgroup_size(${WG})
fn filt(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let e = gidx(gid, nwg); if (e >= NEL) { return; }
  let t = ty(e);
  if (t == 0u) { C[e] = 0.0; return; }
  if (t == 2u) { C[e] = 1.0; return; }
  C[e] = wsum(e, 1u) / B[e];
}
// adjoint: C = H^T (A / B)   (A = dc in xPhys space, B = Hs)
@compute @workgroup_size(${WG})
fn filtT(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let e = gidx(gid, nwg); if (e >= NEL) { return; }
  C[e] = select(0.0, wsum(e, 2u), ty(e) == 1u);
}
// modulus: C = E(xPhys = A)
@compute @workgroup_size(${WG})
fn modulus(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let e = gidx(gid, nwg); if (e >= NEL) { return; }
  let t = ty(e);
  C[e] = select(prm.emin + pow(A[e], prm.penal) * (prm.e0 - prm.emin), 0.0, t == 0u);
}`;
}

function energyWGSL(nx, ny, nz) {
  return /* wgsl */ `
struct KE { b: array<mat3x3<f32>, 64> };
@group(0) @binding(0) var<uniform> ke: KE;
@group(0) @binding(1) var<storage, read> U: array<f32>;
@group(0) @binding(2) var<storage, read> X: array<f32>;      // xPhys
@group(0) @binding(3) var<storage, read_write> DC: array<f32>; // dc wrt xPhys
@group(0) @binding(4) var<storage, read_write> CE: array<f32>; // E * ce (element compliance)
@group(0) @binding(5) var<uniform> prm: vec4<f32>;           // penal, emin, e0
@group(0) @binding(6) var<storage, read> T: array<u32>;
const NX: i32 = ${nx}; const NY: i32 = ${ny}; const NZ: i32 = ${nz};
const NY1: i32 = ${ny + 1}; const NZ1: i32 = ${nz + 1};
const NEL: u32 = ${nx * ny * nz}u;
${IDX(WG)}
fn ty(e: u32) -> u32 { return (T[e >> 2u] >> ((e & 3u) * 8u)) & 255u; }
fn ld(n: i32) -> vec3<f32> { let b = u32(n) * 3u; return vec3<f32>(U[b], U[b + 1u], U[b + 2u]); }
@compute @workgroup_size(${WG})
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let e = gidx(gid, nwg); if (e >= NEL) { return; }
  let t = ty(e);
  if (t == 0u) { DC[e] = 0.0; CE[e] = 0.0; return; }
  let ez = i32(e % u32(NZ)); let tt = i32(e / u32(NZ)); let ey = tt % NY; let ex = tt / NY;
  var u: array<vec3<f32>, 8>;
  let o = array<vec3<i32>, 8>(vec3<i32>(0,0,0), vec3<i32>(1,0,0), vec3<i32>(1,1,0), vec3<i32>(0,1,0),
                               vec3<i32>(0,0,1), vec3<i32>(1,0,1), vec3<i32>(1,1,1), vec3<i32>(0,1,1));
  let u0 = ld((ex * NY1 + ey) * NZ1 + ez);
  for (var a = 0; a < 8; a++) { u[a] = ld(((ex + o[a].x) * NY1 + (ey + o[a].y)) * NZ1 + (ez + o[a].z)) - u0; }
  var ce = 0.0;
  for (var a = 0u; a < 8u; a++) {
    var s = vec3<f32>(0.0);
    for (var b = 0u; b < 8u; b++) { s += ke.b[a * 8u + b] * u[b]; }
    ce += dot(u[a], s);
  }
  let x = X[e];
  let Ee = prm.y + pow(x, prm.x) * (prm.z - prm.y);
  CE[e] = Ee * ce;
  DC[e] = select(0.0, -prm.x * pow(x, prm.x - 1.0) * (prm.z - prm.y) * ce, t == 1u);
}`;
}

// OC: candidates lambda_k = exp(lo + (k + 0.5) (hi - lo) / NL); volume sums for each k.
function ocWGSL(nel) {
  return /* wgsl */ `
const NEL: u32 = ${nel}u;
const NLC: u32 = ${NL}u;
@group(0) @binding(0) var<storage, read> X: array<f32>;     // x (design)
@group(0) @binding(1) var<storage, read> G: array<f32>;     // -dc_x / dv_x  (>= 0)
@group(0) @binding(2) var<storage, read_write> BR: array<f32>; // [lo, hi, target, move, ...]
@group(0) @binding(3) var<storage, read_write> PV: array<f32>; // partial volumes [OC_NWG * NL]
@group(0) @binding(4) var<storage, read> T: array<u32>;
@group(0) @binding(5) var<storage, read_write> XN: array<f32>;
fn ty(e: u32) -> u32 { return (T[e >> 2u] >> ((e & 3u) * 8u)) & 255u; }
var<workgroup> sh: array<f32, ${OC_WG * 4}>;
fn xnew(x: f32, g: f32, lam: f32, mv: f32) -> f32 {
  let xc = x * sqrt(max(g, 0.0) / lam);
  return clamp(xc, max(0.0, x - mv), min(1.0, x + mv));
}
// stage 1: each workgroup sums xnew over its elements for NL candidates (in 8 chunks of 4)
@compute @workgroup_size(${OC_WG})
fn vol1(@builtin(local_invocation_id) lid: vec3<u32>, @builtin(workgroup_id) wid: vec3<u32>) {
  let lo = BR[0]; let hi = BR[1]; let mv = BR[3];
  for (var c = 0u; c < NLC / 4u; c++) {
    var s = vec4<f32>(0.0);
    var e = wid.x * ${OC_WG}u + lid.x;
    var lam: vec4<f32>;
    for (var k = 0u; k < 4u; k++) { lam[k] = exp(lo + (f32(c * 4u + k) + 0.5) * (hi - lo) / f32(NLC)); }
    loop {
      if (e >= NEL) { break; }
      if (ty(e) == 1u) {
        let x = X[e]; let g = G[e];
        s += vec4<f32>(xnew(x, g, lam.x, mv), xnew(x, g, lam.y, mv), xnew(x, g, lam.z, mv), xnew(x, g, lam.w, mv));
      }
      e += ${OC_WG * OC_NWG}u;
    }
    for (var k = 0u; k < 4u; k++) { sh[lid.x * 4u + k] = s[k]; }
    workgroupBarrier();
    var w = ${OC_WG / 2}u;
    loop { if (w == 0u) { break; }
      if (lid.x < w) { for (var k = 0u; k < 4u; k++) { sh[lid.x * 4u + k] += sh[(lid.x + w) * 4u + k]; } }
      workgroupBarrier(); w = w / 2u; }
    if (lid.x == 0u) { for (var k = 0u; k < 4u; k++) { PV[wid.x * NLC + c * 4u + k] = sh[k]; } }
    workgroupBarrier();
  }
}
// stage 2 (one workgroup of NL threads): total volume per candidate, then narrow the bracket.
var<workgroup> vt: array<f32, ${NL}>;
@compute @workgroup_size(${NL})
fn vol2(@builtin(local_invocation_id) lid: vec3<u32>) {
  var s = 0.0;
  for (var i = 0u; i < ${OC_NWG}u; i++) { s += PV[i * NLC + lid.x]; }
  vt[lid.x] = s;
  workgroupBarrier();
  if (lid.x == 0u) {
    let lo = BR[0]; let hi = BR[1]; let tgt = BR[2];
    let h = (hi - lo) / f32(NLC);
    // volume decreases with lambda; find first candidate with volume <= target
    var k = NLC;
    for (var i = 0u; i < NLC; i++) { if (vt[i] <= tgt) { k = i; break; } }
    var nlo = lo; var nhi = hi;
    if (k == 0u) { nlo = lo - 8.0 * h; nhi = lo + 0.5 * h; }        // below range: widen downwards
    else if (k == NLC) { nlo = hi - 0.5 * h; nhi = hi + 8.0 * h; }  // above range: widen upwards
    else { nlo = lo + (f32(k) - 0.5) * h; nhi = lo + (f32(k) + 0.5) * h; }
    BR[0] = nlo; BR[1] = nhi;
    BR[4] = vt[min(k, NLC - 1u)];
  }
}
// final update with lambda = exp(mid); XN = new x; BR[5] = max change (via atomics-free 2-stage in host)
@compute @workgroup_size(${OC_WG})
fn upd(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let e = gid.x + gid.y * nwg.x * ${OC_WG}u; if (e >= NEL) { return; }
  if (ty(e) != 1u) { XN[e] = X[e]; return; }
  let lam = exp(0.5 * (BR[0] + BR[1]));
  XN[e] = xnew(X[e], G[e], lam, BR[3]);
}`;
}

function gradWGSL(nel) {
  return /* wgsl */ `
const NEL: u32 = ${nel}u;
${IDX(WG)}
@group(0) @binding(0) var<storage, read> DCX: array<f32>;
@group(0) @binding(1) var<storage, read> DVX: array<f32>;
@group(0) @binding(2) var<storage, read_write> G: array<f32>;
@compute @workgroup_size(${WG})
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let e = gidx(gid, nwg); if (e >= NEL) { return; }
  let dv = DVX[e];
  G[e] = select(0.0, max(-DCX[e], 0.0) / dv, dv > 0.0);
}`;
}

function redWGSL(n, op) {
  // stage1 over n values -> 256 partials; op: "sum" | "maxabsdiff"
  const body = op === "sum" ? "s += A[i];" : "s = max(s, abs(A[i] - B[i]));";
  const comb = op === "sum" ? "sh[lid.x] += sh[lid.x + w];" : "sh[lid.x] = max(sh[lid.x], sh[lid.x + w]);";
  return /* wgsl */ `
const N: u32 = ${n}u;
@group(0) @binding(0) var<storage, read> A: array<f32>;
@group(0) @binding(1) var<storage, read> B: array<f32>;
@group(0) @binding(2) var<storage, read_write> P: array<f32>;
@group(0) @binding(3) var<storage, read_write> S: array<f32>;
@group(0) @binding(4) var<uniform> slot: vec4<u32>;
var<workgroup> sh: array<f32, 256>;
@compute @workgroup_size(256)
fn s1(@builtin(local_invocation_id) lid: vec3<u32>, @builtin(workgroup_id) wid: vec3<u32>) {
  var s = 0.0;
  var i = wid.x * 256u + lid.x;
  loop { if (i >= N) { break; } ${body} i += 65536u; }
  sh[lid.x] = s; workgroupBarrier();
  var w = 128u;
  loop { if (w == 0u) { break; } if (lid.x < w) { ${comb} } workgroupBarrier(); w = w / 2u; }
  if (lid.x == 0u) { P[wid.x] = sh[0]; }
}
@compute @workgroup_size(256)
fn s2(@builtin(local_invocation_id) lid: vec3<u32>) {
  sh[lid.x] = P[lid.x]; workgroupBarrier();
  var w = 128u;
  loop { if (w == 0u) { break; } if (lid.x < w) { ${comb} } workgroupBarrier(); w = w / 2u; }
  if (lid.x == 0u) { S[slot.x] = sh[0]; }
}`;
}

export class SimpGPU {
  constructor(device, prob, { rmin = Math.sqrt(3), penal = 3, emin = 1e-4, e0 = 1, move = 0.2, solver = {}, check = 5 } = {}) {
    this.check = check;
    this.device = device; this.prob = prob;
    const { nx, ny, nz, nel } = prob;
    this.nel = nel; this.penal = penal; this.move = move;
    const d = device;
    const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    const mk = (n) => d.createBuffer({ size: 4 * Math.max(n, 4), usage: SB });
    // solver.tipo = 'redisc' selects the rediscretized multigrid (ablation of the Galerkin coarse operators)
    this.sol = solver.tipo === 'redisc' ? new Hex8MGSolver(device, nx, ny, nz, solver) : new Hex8GalerkinSolver(device, nx, ny, nz, solver);
    this.sol.setFixed(prob.fixed);
    this.sol.setF(prob.f);
    // packed element types (4 per u32)
    const tp = new Uint32Array(Math.ceil(nel / 4));
    for (let e = 0; e < nel; e++) tp[e >> 2] |= prob.type[e] << ((e & 3) * 8);
    this.T = mk(tp.length); d.queue.writeBuffer(this.T, 0, tp);
    this.x = mk(nel); this.xn = mk(nel); this.xPhys = mk(nel); this.Hs = mk(nel);
    this.dc = mk(nel); this.dcx = mk(nel); this.dvx = mk(nel); this.ones = mk(nel); this.ce = mk(nel); this.G = mk(nel);
    this.BR = mk(8); this.PV = mk(OC_NWG * NL); this.P = mk(256); this.S = mk(8);
    this.prmE = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(this.prmE, 0, new Float32Array([penal, emin, e0, move]));
    this.slots = [0, 1, 2, 3].map((k) => { const b = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(b, 0, new Uint32Array([k, 0, 0, 0])); return b; });
    this.rbS = d.createBuffer({ size: 32, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    this.keBuf = this.sol.keBuf;
    const mod = (code) => d.createShaderModule({ code });
    const pipe = (m, ep) => d.createComputePipeline({ layout: "auto", compute: { module: m, entryPoint: ep } });
    const me = mod(elemWGSL(nx, ny, nz, rmin));
    this.pHs = pipe(me, "hs"); this.pFilt = pipe(me, "filt"); this.pFiltT = pipe(me, "filtT"); this.pMod = pipe(me, "modulus");
    this.pEn = pipe(mod(energyWGSL(nx, ny, nz)), "main");
    const mo = mod(ocWGSL(nel));
    this.pVol1 = pipe(mo, "vol1"); this.pVol2 = pipe(mo, "vol2"); this.pUpd = pipe(mo, "upd");
    this.pGrad = pipe(mod(gradWGSL(nel)), "main");
    const ms = mod(redWGSL(nel, "sum")); this.pSum1 = pipe(ms, "s1"); this.pSum2 = pipe(ms, "s2");
    const mm = mod(redWGSL(nel, "maxabsdiff")); this.pMax1 = pipe(mm, "s1"); this.pMax2 = pipe(mm, "s2");
    this.gE = dispatch2D(nel, WG); this.gU = dispatch2D(nel, OC_WG);
    // initial design: uniform volume fraction on free elements
    const x0 = new Float32Array(nel);
    for (let e = 0; e < nel; e++) x0[e] = prob.type[e] === 1 ? prob.vfFree : prob.type[e] === 2 ? 1 : 0;
    this.setX(x0);
    d.queue.writeBuffer(this.ones, 0, new Float32Array(nel).fill(1));
    const enc = d.createCommandEncoder();
    this.pass(enc, this.pHs, [[1, this.T], [2, this.ones], [3, this.G], [4, this.Hs]], this.gE);
    // dv_x = H^T(1/Hs)
    this.pass(enc, this.pFiltT, [[1, this.T], [2, this.ones], [3, this.Hs], [4, this.dvx]], this.gE);
    d.queue.submit([enc.finish()]);
    this.target = prob.vfFree * prob.nFree;
    this.iter = 0;
  }
  setX(x) { this.device.queue.writeBuffer(this.x, 0, x); }
  pass(enc, pipeline, entries, groups) { this.sol.pass(enc, pipeline, entries, groups); }
  red(enc, p1, p2, a, b, slot) {
    this.pass(enc, p1, b ? [[0, a], [1, b], [2, this.P]] : [[0, a], [2, this.P]], [256, 1, 1]);
    this.pass(enc, p2, [[2, this.P], [3, this.S], [4, this.slots[slot]]], [1, 1, 1]);
  }
  async readS() {
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.S, 0, this.rbS, 0, 32);
    this.device.queue.submit([enc.finish()]);
    await this.rbS.mapAsync(GPUMapMode.READ);
    const s = new Float32Array(this.rbS.getMappedRange().slice(0));
    this.rbS.unmap();
    return s;
  }

  // one SIMP iteration; returns {c, change, cg}
  async step({ tol = 1e-4, maxit = 200 } = {}) {
    const d = this.device, s = this.sol;
    let enc = d.createCommandEncoder();
    this.pass(enc, this.pFilt, [[1, this.T], [2, this.x], [3, this.Hs], [4, this.xPhys]], this.gE);
    this.pass(enc, this.pMod, [[0, this.prmE], [1, this.T], [2, this.xPhys], [4, s.E]], this.gE);
    d.queue.submit([enc.finish()]);
    if (this.dumpAt === this.iter) this.dumpE = await s.readBuf(s.E, this.nel);
    const r = await s.solve({ tol, maxit, check: this.check, warm: this.iter > 0 });
    enc = d.createCommandEncoder();
    this.pass(enc, this.pEn, [[0, this.keBuf], [1, s.x], [2, this.xPhys], [3, this.dc], [4, this.ce], [5, this.prmE], [6, this.T]], this.gE);
    this.red(enc, this.pSum1, this.pSum2, this.ce, null, 0);              // compliance
    this.pass(enc, this.pFiltT, [[1, this.T], [2, this.dc], [3, this.Hs], [4, this.dcx]], this.gE);
    this.pass(enc, this.pGrad, [this.dcx, this.dvx, this.G], this.gE);
    // bracket in log(lambda): wide initial range, 7 rounds of 32 candidates
    d.queue.writeBuffer(this.BR, 0, new Float32Array([-60, 60, this.target, this.move, 0, 0, 0, 0]));
    for (let k = 0; k < 7; k++) {
      this.pass(enc, this.pVol1, [[0, this.x], [1, this.G], [2, this.BR], [3, this.PV], [4, this.T]], [OC_NWG, 1, 1]);
      this.pass(enc, this.pVol2, [[2, this.BR], [3, this.PV]], [1, 1, 1]);
    }
    this.pass(enc, this.pUpd, [[0, this.x], [1, this.G], [2, this.BR], [4, this.T], [5, this.xn]], this.gU);
    this.red(enc, this.pMax1, this.pMax2, this.xn, this.x, 1);               // change
    enc.copyBufferToBuffer(this.xn, 0, this.x, 0, 4 * this.nel);
    d.queue.submit([enc.finish()]);
    const sc = await this.readS();
    this.iter++;
    return { c: sc[0], change: sc[1], cg: r.iters, relres: r.relres };
  }

  // free every GPU buffer held by the optimizer and its solver (pipelines are released with them)
  destroy() {
    const seen = new Set();
    const walk = (o, depth) => {
      if (!o || typeof o !== "object" || seen.has(o) || depth > 5 || ArrayBuffer.isView(o)) return;
      seen.add(o);
      if (typeof GPUBuffer !== "undefined" && o instanceof GPUBuffer) { o.destroy(); return; }
      for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v, depth + 1);
    };
    walk(this, 0);
  }

  async readX(which = "xPhys") {
    return this.sol.readBuf(this[which], this.nel);
  }
}
