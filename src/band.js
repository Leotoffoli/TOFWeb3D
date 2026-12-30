// Optimizer that works only where there is part. Same method as simp.js + galerkin.js (Hex8 in difference
// form, conjugate gradient, Galerkin multigrid with l1-Jacobi, density filter, optimality criteria), with
//  - lists of active nodes and voxels, so empty regions of the grid cost no time;
//  - operator and smoother in one kernel, and all dispatches of a batch in one compute pass;
//  - several load cases that share the coarse operators (weighted sum of the compliances);
//  - an optional band: voxels that became empty leave the analysis until wakeAll().

import { dispatch2D, IDX, diagWGSL } from "./solver.js";
import { hex8KE, keBlocksStd140 } from "./hex8.js";
import { galerkinTables, galF2C, galC2C, stencilWGSL, transferWGSL } from "./galerkin.js";

const WG = 64, RED = 256, NL = 32;
const LIST = /* wgsl */ `
@group(0) @binding(8) var<storage, read> LST: array<u32>;
@group(0) @binding(9) var<uniform> cnt: vec4<u32>;`;
const TY = /* wgsl */ `fn ty(e: u32) -> u32 { return (T[e >> 2u] >> ((e & 3u) * 8u)) & 255u; }`;
const MAIN = (name, wg = WG) => /* wgsl */ `@compute @workgroup_size(${wg})
fn ${name}(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let q = gid.x + gid.y * nwg.x * ${wg}u; if (q >= cnt.x) { return; }
  let n = LST[q];`;

// target grid: matrix-free operator over the voxels around a node
const fineWGSL = (nx, ny, nz) => /* wgsl */ `
struct KE { b: array<mat3x3<f32>, 64> };
@group(0) @binding(0) var<uniform> ke: KE;
@group(0) @binding(1) var<storage, read> E: array<f32>;
@group(0) @binding(2) var<storage, read> X: array<f32>;
@group(0) @binding(3) var<storage, read_write> Y: array<f32>;
@group(0) @binding(4) var<storage, read> B: array<f32>;
@group(0) @binding(5) var<storage, read> D: array<f32>;
@group(0) @binding(7) var<uniform> om: vec4<f32>;
${LIST}
const NX: i32 = ${nx}; const NY: i32 = ${ny}; const NZ: i32 = ${nz}; const NY1: i32 = ${ny + 1}; const NZ1: i32 = ${nz + 1};
const LOC = array<u32, 8>(0u, 1u, 3u, 2u, 4u, 5u, 7u, 6u);
fn ld(n: i32) -> vec3<f32> { let b = u32(n) * 3u; return vec3<f32>(X[b], X[b + 1u], X[b + 2u]); }
fn kx(n: u32) -> vec3<f32> {
  let iz = i32(n % u32(NZ1)); let t = i32(n / u32(NZ1)); let iy = t % NY1; let ix = t / NY1;
  // difference form: the rows of KE sum to zero, so u_a is subtracted before the product
  var u: array<vec3<f32>, 27>; let u0 = ld(i32(n)); var have = 0u;
  var acc = vec3<f32>(0.0); var loc = LOC;
  for (var dx = 0; dx < 2; dx++) { let ex = ix - 1 + dx; if (ex < 0 || ex >= NX) { continue; }
  for (var dy = 0; dy < 2; dy++) { let ey = iy - 1 + dy; if (ey < 0 || ey >= NY) { continue; }
  for (var dz = 0; dz < 2; dz++) { let ez = iz - 1 + dz; if (ez < 0 || ez >= NZ) { continue; }
    let Ee = E[u32((ex * NY + ey) * NZ + ez)]; if (Ee == 0.0) { continue; }
    let a = loc[(1 - dx) + 2 * (1 - dy) + 4 * (1 - dz)];
    var s = vec3<f32>(0.0);
    for (var c = 0; c < 8; c++) {
      let cx = c & 1; let cy = (c >> 1) & 1; let cz = c >> 2;
      let k = (dx + cx) * 9 + (dy + cy) * 3 + dz + cz;
      if ((have & (1u << u32(k))) == 0u) { have |= 1u << u32(k); u[k] = ld(((ex + cx) * NY1 + ey + cy) * NZ1 + ez + cz) - u0; }
      s += ke.b[a * 8u + loc[c]] * u[k];
    }
    acc += Ee * s;
  } } }
  return acc;
}
${MAIN("apply")}
  let b = n * 3u; let y = vec3<f32>(D[b], D[b + 1u], D[b + 2u]) * kx(n);
  Y[b] = y.x; Y[b + 1u] = y.y; Y[b + 2u] = y.z;
}
${MAIN("resid")}
  let b = n * 3u; let y = vec3<f32>(D[b], D[b + 1u], D[b + 2u]) * (vec3<f32>(B[b], B[b + 1u], B[b + 2u]) - kx(n));
  Y[b] = y.x; Y[b + 1u] = y.y; Y[b + 2u] = y.z;
}
${MAIN("relax")}
  let b = n * 3u; let y = vec3<f32>(X[b], X[b + 1u], X[b + 2u]) + om.x * vec3<f32>(D[b], D[b + 1u], D[b + 2u]) * (vec3<f32>(B[b], B[b + 1u], B[b + 2u]) - kx(n));
  Y[b] = y.x; Y[b + 1u] = y.y; Y[b + 2u] = y.z;
}`;

// coarse grids: 27-point stencils of 3x3 blocks (the masks are already in the stencils)
const coarseWGSL = (nx, ny, nz) => /* wgsl */ `
@group(0) @binding(0) var<storage, read> ST0: array<f32>;
@group(0) @binding(1) var<storage, read> ST1: array<f32>;
@group(0) @binding(2) var<storage, read> ST2: array<f32>;
@group(0) @binding(3) var<storage, read> X: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
@group(0) @binding(5) var<storage, read> B: array<f32>;
@group(0) @binding(6) var<storage, read> D: array<f32>;
@group(0) @binding(7) var<uniform> om: vec4<f32>;
${LIST}
const NX: i32 = ${nx}; const NY: i32 = ${ny}; const NZ: i32 = ${nz}; const NYN: i32 = ${ny + 1}; const NZN: i32 = ${nz + 1};
const NN: u32 = ${(nx + 1) * (ny + 1) * (nz + 1)}u;
fn row(g: u32, i: u32) -> f32 { if (g == 0u) { return ST0[i]; } else if (g == 1u) { return ST1[i]; } return ST2[i]; }
fn kx(t: u32) -> vec3<f32> {
  let k = i32(t % u32(NZN)); let tt = i32(t / u32(NZN)); let j = tt % NYN; let i = tt / NYN;
  var acc = vec3<f32>(0.0);
  for (var s = 0u; s < 27u; s++) {
    let g = s / 9u; let ii = i + i32(g) - 1; let jj = j + i32((s / 3u) % 3u) - 1; let kk = k + i32(s % 3u) - 1;
    if (ii < 0 || ii > NX || jj < 0 || jj > NY || kk < 0 || kk > NZ) { continue; }
    let nb = u32((ii * NYN + jj) * NZN + kk) * 3u; let x = vec3<f32>(X[nb], X[nb + 1u], X[nb + 2u]);
    let o = (s % 9u) * 9u * NN + t;
    acc += vec3<f32>(row(g, o), row(g, o + 3u * NN), row(g, o + 6u * NN)) * x.x
         + vec3<f32>(row(g, o + NN), row(g, o + 4u * NN), row(g, o + 7u * NN)) * x.y
         + vec3<f32>(row(g, o + 2u * NN), row(g, o + 5u * NN), row(g, o + 8u * NN)) * x.z;
  }
  return acc;
}
${MAIN("resid")}
  let b = n * 3u; let y = vec3<f32>(B[b], B[b + 1u], B[b + 2u]) - kx(n);
  Y[b] = y.x; Y[b + 1u] = y.y; Y[b + 2u] = y.z;
}
${MAIN("relax")}
  let b = n * 3u; let y = vec3<f32>(X[b], X[b + 1u], X[b + 2u]) + om.x * vec3<f32>(D[b], D[b + 1u], D[b + 2u]) * (vec3<f32>(B[b], B[b + 1u], B[b + 2u]) - kx(n));
  Y[b] = y.x; Y[b + 1u] = y.y; Y[b + 2u] = y.z;
}`;

const vecWGSL = /* wgsl */ `
@group(0) @binding(0) var<storage, read> S: array<f32>;
@group(0) @binding(1) var<storage, read_write> A: array<f32>;
@group(0) @binding(2) var<storage, read_write> B: array<f32>;
@group(0) @binding(3) var<storage, read> C: array<f32>;
@group(0) @binding(4) var<storage, read> D: array<f32>;
@group(0) @binding(7) var<uniform> om: vec4<f32>;
${LIST}
${MAIN("mul")} for (var i = n * 3u; i < n * 3u + 3u; i++) { A[i] = om.x * C[i] * D[i]; } }
${MAIN("copy")} for (var i = n * 3u; i < n * 3u + 3u; i++) { A[i] = C[i]; } }
${MAIN("updXR")} let al = S[0] / S[1]; for (var i = n * 3u; i < n * 3u + 3u; i++) { A[i] += al * C[i]; B[i] -= al * D[i]; } }
${MAIN("updP")} let be = S[2] / S[0]; for (var i = n * 3u; i < n * 3u + 3u; i++) { A[i] = C[i] + be * A[i]; } }`;

// reductions over a list: 256 partial results, then one number in S[slot]
const reduceWGSL = (term, max = false) => /* wgsl */ `
@group(0) @binding(0) var<storage, read> A: array<f32>;
@group(0) @binding(1) var<storage, read> B: array<f32>;
@group(0) @binding(2) var<storage, read_write> P: array<f32>;
${LIST}
var<workgroup> sh: array<f32, ${RED}>;
@compute @workgroup_size(${RED})
fn main(@builtin(local_invocation_id) lid: vec3<u32>, @builtin(workgroup_id) wid: vec3<u32>) {
  var s = 0.0; var i = wid.x * ${RED}u + lid.x;
  loop { if (i >= cnt.x) { break; } let n = LST[i]; ${term} i += ${RED * RED}u; }
  sh[lid.x] = s; workgroupBarrier();
  for (var w = ${RED / 2}u; w > 0u; w /= 2u) { if (lid.x < w) { ${max ? "sh[lid.x] = max(sh[lid.x], sh[lid.x + w]);" : "sh[lid.x] += sh[lid.x + w];"} } workgroupBarrier(); }
  if (lid.x == 0u) { P[wid.x] = sh[0]; }
}`;
const collectWGSL = (max = false) => /* wgsl */ `
@group(0) @binding(0) var<storage, read> P: array<f32>;
@group(0) @binding(1) var<storage, read_write> S: array<f32>;
@group(0) @binding(2) var<uniform> slot: vec4<u32>;
var<workgroup> sh: array<f32, ${RED}>;
@compute @workgroup_size(${RED})
fn main(@builtin(local_invocation_id) lid: vec3<u32>) {
  sh[lid.x] = P[lid.x]; workgroupBarrier();
  for (var w = ${RED / 2}u; w > 0u; w /= 2u) { if (lid.x < w) { ${max ? "sh[lid.x] = max(sh[lid.x], sh[lid.x + w]);" : "sh[lid.x] += sh[lid.x + w];"} } workgroupBarrier(); }
  if (lid.x == 0u) { S[slot.x] = sh[0]; }
}
@compute @workgroup_size(1) fn swap() { S[0] = S[2]; }`;

// density filter and modulus; types: 0 no part, 1 free, 2 passive, 3 asleep (left the band)
const voxelWGSL = (nx, ny, nz, rmin) => /* wgsl */ `
const NX: i32 = ${nx}; const NY: i32 = ${ny}; const NZ: i32 = ${nz}; const RR: i32 = ${Math.ceil(rmin) - 1}; const RMIN: f32 = ${rmin};
struct PRM { penal: f32, emin: f32, e0: f32, w: f32 };
@group(0) @binding(0) var<uniform> prm: PRM;
@group(0) @binding(1) var<storage, read> T: array<u32>;
@group(0) @binding(2) var<storage, read> A: array<f32>;
@group(0) @binding(3) var<storage, read> B: array<f32>;
@group(0) @binding(4) var<storage, read_write> C: array<f32>;
@group(0) @binding(5) var<storage, read_write> E: array<f32>;
${LIST}
${TY}
fn wsum(e: u32, mode: u32) -> f32 {
  let z0 = i32(e % u32(NZ)); let t = i32(e / u32(NZ)); let x0 = t / NY; let y0 = t % NY; var s = 0.0;
  for (var dx = -RR; dx <= RR; dx++) { let x = x0 + dx; if (x < 0 || x >= NX) { continue; }
  for (var dy = -RR; dy <= RR; dy++) { let y = y0 + dy; if (y < 0 || y >= NY) { continue; }
  for (var dz = -RR; dz <= RR; dz++) { let z = z0 + dz; if (z < 0 || z >= NZ) { continue; }
    let w = RMIN - sqrt(f32(dx * dx + dy * dy + dz * dz)); if (w <= 0.0) { continue; }
    let j = u32((x * NY + y) * NZ + z); if (ty(j) == 0u) { continue; }
    if (mode == 0u) { s += w; } else if (mode == 1u) { s += w * A[j]; } else if (mode == 2u) { s += w * A[j] / B[j]; } else if (ty(j) != 2u) { s += w / B[j]; }
  } } }
  return s;
}
${MAIN("hs")} C[n] = wsum(n, 0u); }
// derivative of the filtered volume of the free voxels: the rows of the passive ones, whose density is fixed, do not count
${MAIN("dv")} C[n] = select(0.0, wsum(n, 3u), ty(n) == 1u); }
// C = filtered density, E = modulus
${MAIN("filt")}
  let t = ty(n); var x = 0.0;
  if (t == 2u) { x = 1.0; } else if (t == 1u) { x = wsum(n, 1u) / B[n]; }
  C[n] = x; E[n] = select(prm.emin + pow(x, prm.penal) * (prm.e0 - prm.emin), 0.0, t == 3u);
}
${MAIN("adj")} C[n] = select(0.0, wsum(n, 2u), ty(n) == 1u); }`;

const energyWGSL = (nx, ny, nz) => /* wgsl */ `
struct KE { b: array<mat3x3<f32>, 64> };
struct PRM { penal: f32, emin: f32, e0: f32, w: f32 };
@group(0) @binding(0) var<uniform> ke: KE;
@group(0) @binding(1) var<storage, read> U: array<f32>;
@group(0) @binding(2) var<storage, read> X: array<f32>;
@group(0) @binding(3) var<storage, read_write> DC: array<f32>;
@group(0) @binding(4) var<storage, read_write> CE: array<f32>;
@group(0) @binding(5) var<uniform> prm: PRM;
@group(0) @binding(6) var<storage, read> T: array<u32>;
${LIST}
${TY}
const NY: i32 = ${ny}; const NZ: i32 = ${nz}; const NY1: i32 = ${ny + 1}; const NZ1: i32 = ${nz + 1};
const OFF = array<vec3<i32>, 8>(vec3<i32>(0,0,0), vec3<i32>(1,0,0), vec3<i32>(1,1,0), vec3<i32>(0,1,0), vec3<i32>(0,0,1), vec3<i32>(1,0,1), vec3<i32>(1,1,1), vec3<i32>(0,1,1));
fn ld(n: i32) -> vec3<f32> { let b = u32(n) * 3u; return vec3<f32>(U[b], U[b + 1u], U[b + 2u]); }
${MAIN("main")}
  let t = ty(n); if (t == 3u) { return; }
  let ez = i32(n % u32(NZ)); let tt = i32(n / u32(NZ)); let ey = tt % NY; let ex = tt / NY; var o = OFF;
  var u: array<vec3<f32>, 8>; let u0 = ld((ex * NY1 + ey) * NZ1 + ez); var ce = 0.0;
  for (var a = 0; a < 8; a++) { u[a] = ld(((ex + o[a].x) * NY1 + ey + o[a].y) * NZ1 + ez + o[a].z) - u0; }
  for (var a = 0u; a < 8u; a++) { var s = vec3<f32>(0.0); for (var b = 0u; b < 8u; b++) { s += ke.b[a * 8u + b] * u[b]; } ce += dot(u[a], s); }
  let x = X[n]; ce *= prm.w;
  CE[n] += (prm.emin + pow(x, prm.penal) * (prm.e0 - prm.emin)) * ce;
  if (t == 1u) { DC[n] -= prm.penal * pow(x, prm.penal - 1.0) * (prm.e0 - prm.emin) * ce; }
}`;

const updateWGSL = /* wgsl */ `
@group(0) @binding(0) var<storage, read> X: array<f32>;
@group(0) @binding(1) var<storage, read> G: array<f32>;
@group(0) @binding(2) var<storage, read_write> BR: array<f32>;   // [lo, hi, target, move, volume]
@group(0) @binding(3) var<storage, read_write> PV: array<f32>;
@group(0) @binding(4) var<storage, read> T: array<u32>;
@group(0) @binding(5) var<storage, read_write> XN: array<f32>;
@group(0) @binding(6) var<storage, read> DV: array<f32>;
${LIST}
${TY}
fn xnew(x: f32, g: f32, lam: f32, mv: f32) -> f32 { return clamp(x * sqrt(g / lam), max(0.0, x - mv), min(1.0, x + mv)); }
fn grad(e: u32) -> f32 { let dv = DV[e]; return select(0.0, max(-G[e], 0.0) / dv, dv > 0.0); }
var<workgroup> sh: array<vec4<f32>, ${RED}>;
var<workgroup> vt: array<f32, ${NL}>;
@compute @workgroup_size(${RED})
fn vol1(@builtin(local_invocation_id) lid: vec3<u32>, @builtin(workgroup_id) wid: vec3<u32>) {
  let lo = BR[0]; let hi = BR[1]; let mv = BR[3];
  for (var c = 0u; c < ${NL / 4}u; c++) {
    var s = vec4<f32>(0.0); var lam: vec4<f32>; var i = wid.x * ${RED}u + lid.x;
    for (var k = 0u; k < 4u; k++) { lam[k] = exp(lo + (f32(c * 4u + k) + 0.5) * (hi - lo) / ${NL}.0); }
    loop { if (i >= cnt.x) { break; } let e = LST[i];
      if (ty(e) == 1u) { let x = X[e]; let g = grad(e); s += vec4<f32>(xnew(x, g, lam.x, mv), xnew(x, g, lam.y, mv), xnew(x, g, lam.z, mv), xnew(x, g, lam.w, mv)); }
      i += ${RED * RED}u; }
    sh[lid.x] = s; workgroupBarrier();
    for (var w = ${RED / 2}u; w > 0u; w /= 2u) { if (lid.x < w) { sh[lid.x] += sh[lid.x + w]; } workgroupBarrier(); }
    if (lid.x == 0u) { for (var k = 0u; k < 4u; k++) { PV[wid.x * ${NL}u + c * 4u + k] = sh[0][k]; } }
    workgroupBarrier();
  }
}
@compute @workgroup_size(${NL})
fn vol2(@builtin(local_invocation_id) lid: vec3<u32>) {
  var s = 0.0; for (var i = 0u; i < ${RED}u; i++) { s += PV[i * ${NL}u + lid.x]; }
  vt[lid.x] = s; workgroupBarrier();
  if (lid.x == 0u) {
    let lo = BR[0]; let hi = BR[1]; let h = (hi - lo) / ${NL}.0; var k = ${NL}u;
    for (var i = 0u; i < ${NL}u; i++) { if (vt[i] <= BR[2]) { k = i; break; } }
    if (k == 0u) { BR[0] = lo - 8.0 * h; BR[1] = lo + 0.5 * h; } else if (k == ${NL}u) { BR[0] = hi - 0.5 * h; BR[1] = hi + 8.0 * h; }
    else { BR[0] = lo + (f32(k) - 0.5) * h; BR[1] = lo + (f32(k) + 0.5) * h; }
    BR[4] = vt[min(k, ${NL - 1}u)];
  }
}
${MAIN("upd")} if (ty(n) != 1u) { XN[n] = select(X[n], 0.0, ty(n) == 3u); return; } XN[n] = xnew(X[n], grad(n), exp(0.5 * (BR[0] + BR[1])), BR[3]); }
${MAIN("back")} XN[n] = X[n]; }`;

// weights of n Jacobi sweeps from the roots of the Chebyshev polynomial on [lo, hi], where hi bounds the
// eigenvalues of the l1-scaled operator (never above 1); large and small weights alternate for stability
export function chebyshev(n, lo, hi) {
  const w = Array.from({ length: n }, (_, k) => 1 / ((hi + lo) / 2 + (hi - lo) / 2 * Math.cos(Math.PI * (2 * k + 1) / (2 * n))));
  const out = []; while (w.length) { out.push(w.shift()); if (w.length) out.push(w.pop()); } return out;
}

export class BandSimp {
  // prob.cases (optional): [{ f, w }], loads and weights of the load cases; the default is prob.f alone
  constructor(device, prob, { rmin = Math.sqrt(3), penal = 3, emin = 1e-4, e0 = 1, move = 0.2, nu = 0.3, check = 2, fine = [1.7], mid = fine, coarsest = chebyshev(30, 0.003, 1), maxLevels = 6 } = {}) {
    Object.assign(this, { device, prob, penal, emin, move, check, iter: 0 });
    const d = device, { nx, ny, nz, nel } = prob, ndof = 3 * (nx + 1) * (ny + 1) * (nz + 1);
    this.nel = nel; this.ndof = ndof; this.buffers = []; this.groups = new Map(); this.nid = 0;
    const U = GPUBufferUsage, make = (size, usage) => { const b = d.createBuffer({ size, usage }); b.__n = ++this.nid; this.buffers.push(b); return b; };
    const mk = this.mk = (n) => make(4 * Math.max(4, n), U.STORAGE | U.COPY_SRC | U.COPY_DST);
    const uni = this.uni = (data) => { const b = make(Math.max(16, data.byteLength), U.UNIFORM | U.COPY_DST); d.queue.writeBuffer(b, 0, data); return b; };
    const mod = (code) => d.createShaderModule({ code });
    const pipe = (m, entryPoint) => { const p = d.createComputePipeline({ layout: "auto", compute: { module: m, entryPoint } }); p.__n = ++this.nid; return p; };
    this.ke = uni(keBlocksStd140(hex8KE(nu)));
    const tb = galerkinTables(nu), tab = new Float32Array(4608 + 512 + 576); tab.set(tb.GSUB, 0); tab.set(tb.PSUB, 4608); tab.set(tb.KEf, 5120);
    this.tab = mk(tab.length); d.queue.writeBuffer(this.tab, 0, tab);

    // weights of the smoothing sweeps on the target grid, on the middle grids and on the coarsest grid
    [this.omF, this.omM, this.omC] = [fine, mid, coarsest].map((w) => w.map((v) => uni(new Float32Array([v, 0, 0, 0]))));
    // solver
    this.E = mk(nel); this.free = mk(ndof);
    this.pool = []; this.common = [penal, emin, e0];
    this.r = mk(ndof); this.p = mk(ndof); this.q = mk(ndof);
    this.S = mk(8); this.P = mk(RED); this.slots = [0, 1, 2, 3, 4, 5, 6].map((k) => uni(new Uint32Array([k, 0, 0, 0])));
    this.rb = make(32, U.MAP_READ | U.COPY_DST);
    const mv = mod(vecWGSL); this.k = { mul: pipe(mv, "mul"), copy: pipe(mv, "copy"), xr: pipe(mv, "updXR"), pp: pipe(mv, "updP") };
    const dot3 = "let b = n * 3u; s += dot(vec3<f32>(A[b], A[b + 1u], A[b + 2u]), vec3<f32>(B[b], B[b + 1u], B[b + 2u]));";
    this.k.dot = pipe(mod(reduceWGSL(dot3)), "main"); const mc = mod(collectWGSL()); this.k.sum = pipe(mc, "main"); this.k.swap = pipe(mc, "swap");
    this.k.add = pipe(mod(reduceWGSL("s += A[n];")), "main");
    this.k.dif = pipe(mod(reduceWGSL("s = max(s, abs(A[n] - B[n]));", true)), "main"); this.k.max = pipe(mod(collectWGSL(true)), "main");
    this.levels = []; let dims = [nx, ny, nz];
    for (let l = 0; ; l++) {
      const [a, b, c] = dims, nn = (a + 1) * (b + 1) * (c + 1), L = { dims, nn, x: mk(3 * nn), y: mk(3 * nn), r: mk(3 * nn), dinv: mk(3 * nn), list: mk(nn), cnt: uni(new Uint32Array(4)) };
      if (l === 0) {
        const m = mod(fineWGSL(a, b, c)); L.free = this.free; L.b = this.r;
        this.k.apply = pipe(m, "apply"); L.kRes = pipe(m, "resid"); L.kSm = pipe(m, "relax"); L.kDiag = pipe(mod(diagWGSL(a, b, c, true)), "main");
      } else {
        const P = this.levels[l - 1], m = mod(coarseWGSL(a, b, c)), t = mod(transferWGSL(a, b, c, true));
        L.b = mk(3 * nn); L.free = mk(3 * nn); L.ST = [mk(81 * nn), mk(81 * nn), mk(81 * nn)];
        L.kRes = pipe(m, "resid"); L.kSm = pipe(m, "relax"); L.kDiag = pipe(mod(stencilWGSL(a, b, c, true)), "l1diag");
        L.kGal = pipe(mod((l === 1 ? galF2C : galC2C)(a, b, c, true)), "main"); P.kDown = pipe(t, "restr"); P.kUp = pipe(t, "prolong");
      }
      this.levels.push(L);
      if (this.levels.length >= maxLevels || dims.some((v) => v % 2) || Math.min(...dims) < 4) break;
      dims = dims.map((v) => v / 2);
    }

    // optimizer
    this.T = mk(Math.ceil(nel / 4));
    for (const k of ["x", "xn", "xPhys", "Hs", "dc", "dcx", "dvx", "ce"]) this[k] = mk(nel);
    this.BR = mk(8); this.PV = mk(RED * NL);
    const me = mod(voxelWGSL(nx, ny, nz, rmin)), mo = mod(updateWGSL);
    for (const k of ["hs", "dv", "filt", "adj"]) this.k[k] = pipe(me, k);
    for (const k of ["vol1", "vol2", "upd", "back"]) this.k[k] = pipe(mo, k);
    this.k.energy = pipe(mod(energyWGSL(nx, ny, nz)), "main");
    this.part = { list: mk(nel), cnt: uni(new Uint32Array(4)) }; this.band = { list: mk(nel), cnt: uni(new Uint32Array(4)) };
    this.load(prob);
  }

  // New supports, loads, passive voxels or shape on the same grid. seed (0 to 1): how much of the current design
  // is kept as a starting point; the rest is spread evenly so that material can appear where there was none.
  async reload(prob, seed = 0.6) {
    const old = await this.readX("x"); this.load(prob);
    const x = new Float32Array(this.nel); for (const e of this.part.ids) x[e] = prob.type[e] === 1 ? seed * old[e] + (1 - seed) * prob.vfFree : 1; this.setX(x);
  }
  load(prob) {
    const { device: d, nel, ndof } = this, fr = new Float32Array(ndof); this.prob = prob; this.loaded = null; this.iter = 0;
    for (let i = 0; i < ndof; i++) fr[i] = prob.fixed[i] ? 0 : 1; d.queue.writeBuffer(this.free, 0, fr);
    this.cases = (prob.cases ?? [{ f: prob.f, w: 1 }]).map(({ f, w = 1 }, i) => {
      const c = this.pool[i] ??= { f: this.mk(ndof), x: this.mk(ndof), prm: this.uni(new Float32Array(4)) }, g = new Float32Array(ndof); for (let k = 0; k < ndof; k++) g[k] = f[k] * fr[k];
      d.queue.writeBuffer(c.f, 0, g); d.queue.writeBuffer(c.prm, 0, new Float32Array([...this.common, w])); return c;
    });
    const part = []; for (let e = 0; e < nel; e++) if (prob.type[e]) part.push(e);
    this.part.ids = Uint32Array.from(part); this.part.n = part.length; this.type = Uint8Array.from(prob.type);
    d.queue.writeBuffer(this.part.list, 0, this.part.ids); d.queue.writeBuffer(this.part.cnt, 0, new Uint32Array([part.length, 0, 0, 0]));
    this.setAwake(null);
    const x0 = new Float32Array(nel); for (const e of part) x0[e] = prob.type[e] === 1 ? prob.vfFree : 1; this.setX(x0);
    this.batch((c) => {
      // the filter kernels share one layout, so the bindings they do not read are given too
      this.run(c, this.k.hs, [[1, this.T], [2, this.dc], [3, this.dcx], [4, this.Hs]], this.part);
      this.run(c, this.k.dv, [[1, this.T], [2, this.dc], [3, this.Hs], [4, this.dvx]], this.part);
    });
    this.target = prob.vfFree * prob.nFree;
  }

  // ---- lists
  // awake: Uint8Array per voxel, or null for the whole part
  setAwake(awake) {
    const { nx, ny, nz } = this.prob, d = this.device, T = this.type, ids = this.part.ids, src = this.prob.type;
    const tp = new Uint32Array(Math.ceil(this.nel / 4)), on = new Uint32Array(ids.length); let nb = 0;
    const [L0] = this.levels, Y = ny + 1, Z = nz + 1; let act = new Uint8Array(L0.nn);
    for (let i = 0; i < ids.length; i++) {
      const e = ids[i], t = T[e] = !awake || awake[e] || src[e] === 2 ? src[e] : 3; tp[e >> 2] |= t << ((e & 3) * 8);
      if (t === 3) continue;
      on[nb++] = e; const z = e % nz, q = (e / nz) | 0, y = q % ny, x = (q / ny) | 0, n = (x * Y + y) * Z + z;
      act[n] = act[n + 1] = act[n + Z] = act[n + Z + 1] = act[n + Y * Z] = act[n + Y * Z + 1] = act[n + Y * Z + Z] = act[n + Y * Z + Z + 1] = 1;
    }
    d.queue.writeBuffer(this.T, 0, tp);
    const put = (o, a, n) => { d.queue.writeBuffer(o.list, 0, a, 0, n); d.queue.writeBuffer(o.cnt, 0, new Uint32Array([n, 0, 0, 0])); o.n = n; };
    put(this.band, on, nb); this.asleep = ids.length - nb;
    this.levels.forEach((L, l) => {
      if (l) { // a coarse node is active if the fine nodes it interpolates include an active one
        const F = this.levels[l - 1], [a, b, c] = L.dims.map((v) => v + 1), [, fy, fz] = F.dims.map((v) => v + 1), up = new Uint8Array(L.nn);
        for (let n = 0; n < F.nn; n++) if (act[n]) {
          const z = n % fz, q = (n / fz) | 0, y = q % fy, x = (q / fy) | 0;
          for (let i = x >> 1; i <= (x + 1) >> 1; i++) for (let j = y >> 1; j <= (y + 1) >> 1; j++) { const m = (i * b + j) * c; up[m + (z >> 1)] = 1; up[m + ((z + 1) >> 1)] = 1; }
        }
        act = up;
      }
      const list = new Uint32Array(L.nn); let k = 0; for (let n = 0; n < L.nn; n++) if (act[n]) list[k++] = n;
      put(L, list, k);
    });
    // values left behind by nodes and voxels that leave the lists
    const enc = d.createCommandEncoder();
    for (const b of [this.p, this.q, this.r, this.E, this.dc, this.ce, this.dcx, this.xn]) enc.clearBuffer(b);
    this.levels.forEach((L, l) => { for (const b of [L.x, L.y, L.r]) enc.clearBuffer(b); if (l) { enc.clearBuffer(L.b); enc.clearBuffer(L.free); } });
    d.queue.submit([enc.finish()]);
  }
  wakeAll() { if (this.asleep) this.setAwake(null); }
  // keep in the analysis the voxels denser than `low`, one layer around them, and those that carry a load
  async trim({ low = 1e-2, halo = 1 } = {}) {
    const { nx, ny, nz, type } = this.prob, x = await this.readX("xPhys"), on = new Uint8Array(this.nel);
    const Y = ny + 1, Z = nz + 1;
    this.loaded ??= (() => { const m = new Set(); for (const { f } of this.prob.cases ?? [this.prob]) for (let i = 0; i < f.length; i++) if (f[i]) m.add((i / 3) | 0); return m; })();
    const mark = (a, b, c, h) => { for (let i = Math.max(0, a - h); i <= Math.min(nx - 1, a + h); i++) for (let j = Math.max(0, b - h); j <= Math.min(ny - 1, b + h); j++) for (let k = Math.max(0, c - h); k <= Math.min(nz - 1, c + h); k++) on[(i * ny + j) * nz + k] = 1; };
    for (const e of this.part.ids) if (x[e] > low || type[e] === 2) { const c = e % nz, q = (e / nz) | 0; mark((q / ny) | 0, q % ny, c, halo); }
    for (const n of this.loaded) { const c = n % Z, q = (n / Z) | 0, b = q % Y, a = (q / Y) | 0; for (let i = 0; i < 8; i++) mark(a - (i & 1), b - ((i >> 1) & 1), c - (i >> 2), 0); }
    this.setAwake(on);
  }

  // ---- encoding
  group(pipeline, entries) {
    const key = pipeline.__n + "|" + entries.map(([k, b]) => k + ":" + b.__n).join(",");
    let g = this.groups.get(key);
    if (!g) this.groups.set(key, g = this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: entries.map(([binding, buffer]) => ({ binding, resource: { buffer } })) }));
    return g;
  }
  raw(c, pipeline, entries, size) { c.setPipeline(pipeline); c.setBindGroup(0, this.group(pipeline, entries)); c.dispatchWorkgroups(...size); }
  run(c, pipeline, entries, on, per = 1) { this.raw(c, pipeline, [...entries, [8, on.list], [9, on.cnt]], dispatch2D(on.n * per, WG)); }
  batch(encode, after) {
    const enc = this.device.createCommandEncoder(), c = enc.beginComputePass(); encode(c); c.end(); after?.(enc); this.device.queue.submit([enc.finish()]);
  }
  reduce(c, kernel, collect, a, b, on, slot) {
    this.raw(c, kernel, [[0, a], ...(b ? [[1, b]] : []), [2, this.P], [8, on.list], [9, on.cnt]], [RED, 1, 1]);
    this.raw(c, collect, [[0, this.P], [1, this.S], [2, this.slots[slot]]], [1, 1, 1]);
  }
  dot(c, a, b, slot) { this.reduce(c, this.k.dot, this.k.sum, a, b, this.levels[0], slot); }
  async scalars() {
    const enc = this.device.createCommandEncoder(); enc.copyBufferToBuffer(this.S, 0, this.rb, 0, 32); this.device.queue.submit([enc.finish()]);
    await this.rb.mapAsync(GPUMapMode.READ); const s = new Float32Array(this.rb.getMappedRange().slice(0)); this.rb.unmap(); return s;
  }

  // ---- solver
  setup() {
    const Ls = this.levels, enc = this.device.createCommandEncoder();
    for (let l = 1; l < Ls.length; l++) enc.clearBuffer(Ls[l].free);
    const c = enc.beginComputePass();
    this.raw(c, Ls[0].kDiag, [[0, this.ke], [1, this.E], [2, this.free], [3, Ls[0].dinv]], dispatch2D(Ls[0].nn, WG));
    for (let l = 1; l < Ls.length; l++) {
      const L = Ls[l], P = Ls[l - 1];
      if (l === 1) this.run(c, L.kGal, [[0, this.E], [1, this.free], [2, this.tab], [5, L.ST[0]], [6, L.ST[1]], [7, L.ST[2]]], L, 27);
      else this.run(c, L.kGal, [[0, P.ST[0]], [1, P.ST[1]], [2, P.ST[2]], [3, P.free], [4, L.ST[0]], [5, L.ST[1]], [6, L.ST[2]]], L, 27);
      this.run(c, L.kDiag, [[0, L.ST[0]], [1, L.ST[1]], [2, L.ST[2]], [4, L.dinv], [5, L.free]], L);
    }
    c.end(); this.device.queue.submit([enc.finish()]);
  }
  op(c, L, kernel, x, y, om = this.omF[0]) {
    const w = kernel === L.kSm ? [[7, om]] : [];
    if (L === this.levels[0]) this.run(c, kernel, [[0, this.ke], [1, this.E], [2, x], [3, y], [4, L.b], [5, kernel === L.kSm ? L.dinv : this.free], ...w], L);
    else this.run(c, kernel, [[0, L.ST[0]], [1, L.ST[1]], [2, L.ST[2]], [3, x], [4, y], [5, L.b], ...(kernel === L.kSm ? [[6, L.dinv]] : []), ...w], L);
  }
  // V-cycle on L.b; returns the buffer that holds the result
  cycle(c, l = 0) {
    const L = this.levels[l], last = l === this.levels.length - 1, om = last ? this.omC : l ? this.omM : this.omF; let a = L.x, b = L.y;
    const smooth = (from) => { for (let i = from; i < om.length; i++) { this.op(c, L, L.kSm, a, b, om[i]); [a, b] = [b, a]; } };
    this.run(c, this.k.mul, [[1, a], [3, L.b], [4, L.dinv], [7, om[0]]], L); smooth(1);
    if (last) return a;
    const C = this.levels[l + 1];
    this.op(c, L, L.kRes, a, L.r);
    this.run(c, L.kDown, [[0, L.r], [1, C.b], [2, L.free], [3, C.free]], C);
    const z = this.cycle(c, l + 1);
    this.run(c, L.kUp, [[0, a], [1, z], [2, L.free], [3, C.free]], L); smooth(0);
    return a;
  }
  async solveCase({ f, x }, { tol, maxit, warm }) {
    const L0 = this.levels[0], k = this.k; let z;
    if (!warm) { const enc = this.device.createCommandEncoder(); enc.clearBuffer(x); this.device.queue.submit([enc.finish()]); }
    this.batch((c) => {
      this.run(c, L0.kRes, [[0, this.ke], [1, this.E], [2, x], [3, this.r], [4, f], [5, this.free]], L0);
      z = this.cycle(c); this.run(c, k.copy, [[1, this.p], [3, z]], L0);
      this.dot(c, this.r, z, 0); this.dot(c, f, f, 4); this.dot(c, this.r, this.r, 3);
    });
    let s = await this.scalars(), it = 0; const bb = s[4];
    while (it < maxit && s[3] > tol * tol * bb) {
      this.batch((c) => {
        for (let i = 0; i < this.check; i++) {
          this.run(c, k.apply, [[0, this.ke], [1, this.E], [2, this.p], [3, this.q], [5, this.free]], L0);
          this.dot(c, this.p, this.q, 1);
          this.run(c, k.xr, [[0, this.S], [1, x], [2, this.r], [3, this.p], [4, this.q]], L0);
          z = this.cycle(c); this.dot(c, this.r, z, 2);
          this.run(c, k.pp, [[0, this.S], [1, this.p], [3, z]], L0);
          this.raw(c, k.swap, [[1, this.S]], [1, 1, 1]);
        }
        this.dot(c, this.r, this.r, 3);
      });
      it += this.check; s = await this.scalars();
    }
    return { iters: it, relres: Math.sqrt(s[3] / bb) };
  }
  async solve({ tol = 1e-3, maxit = 300, warm = false } = {}) {
    this.setup(); let iters = 0, relres = 0;
    for (const c of this.cases) { const r = await this.solveCase(c, { tol, maxit, warm }); iters += r.iters; relres = Math.max(relres, r.relres); }
    return { iters, relres };
  }

  // ---- one design step
  async step({ tol = 1e-3, maxit = 300 } = {}) {
    const k = this.k, B = this.band, d = this.device;
    this.batch((c) => this.run(c, k.filt, [[0, this.cases[0].prm], [1, this.T], [2, this.x], [3, this.Hs], [4, this.xPhys], [5, this.E]], this.part));
    const r = await this.solve({ tol, maxit, warm: this.iter > 0 }), enc = d.createCommandEncoder();
    d.queue.writeBuffer(this.BR, 0, new Float32Array([-60, 60, this.target, this.move, 0, 0, 0, 0]));
    enc.clearBuffer(this.dc); enc.clearBuffer(this.ce);
    const c = enc.beginComputePass();
    for (const s of this.cases) this.run(c, k.energy, [[0, this.ke], [1, s.x], [2, this.xPhys], [3, this.dc], [4, this.ce], [5, s.prm], [6, this.T]], B);
    this.reduce(c, k.add, k.sum, this.ce, null, B, 5);
    this.run(c, k.adj, [[1, this.T], [2, this.dc], [3, this.Hs], [4, this.dcx]], B);
    const ids = [[8, B.list], [9, B.cnt]];
    for (let i = 0; i < 7; i++) {
      this.raw(c, k.vol1, [[0, this.x], [1, this.dcx], [2, this.BR], [3, this.PV], [4, this.T], [6, this.dvx], ...ids], [RED, 1, 1]);
      this.raw(c, k.vol2, [[2, this.BR], [3, this.PV]], [1, 1, 1]);
    }
    this.run(c, k.upd, [[0, this.x], [1, this.dcx], [2, this.BR], [4, this.T], [5, this.xn], [6, this.dvx]], this.part);
    this.reduce(c, k.dif, k.max, this.xn, this.x, this.part, 6);
    this.run(c, k.back, [[0, this.xn], [5, this.x]], this.part);
    c.end(); d.queue.submit([enc.finish()]);
    const s = await this.scalars(); this.iter++;
    return { c: s[5], change: s[6], cg: r.iters, relres: r.relres };
  }

  // Compliance of a given density without the filter, for instance a design of zeros and ones or the solid part.
  // The design variables are kept; the displacement becomes that of the density given here.
  async analyse(x, { tol = 1e-3, maxit = 600 } = {}) {
    const E = new Float32Array(this.nel), [penal, emin, e0] = this.common; this.wakeAll();
    for (const e of this.part.ids) E[e] = emin + Math.pow(x[e], penal) * (e0 - emin);
    this.device.queue.writeBuffer(this.E, 0, E); const r = await this.solve({ tol, maxit }); let c = 0;
    for (let i = 0; i < this.cases.length; i++) { this.batch((k) => this.dot(k, this.cases[i].f, this.cases[i].x, 4)); c += (this.prob.cases?.[i].w ?? 1) * (await this.scalars())[4]; }
    return { c, ...r };
  }

  // ---- data
  setX(x) { this.device.queue.writeBuffer(this.x, 0, x); }
  setU(us) { us.forEach((u, i) => this.device.queue.writeBuffer(this.cases[i].x, 0, u)); this.iter = Math.max(1, this.iter); }
  async read(buf, n) {
    const rb = this.device.createBuffer({ size: 4 * n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(buf, 0, rb, 0, 4 * n); this.device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ); const y = new Float32Array(rb.getMappedRange().slice(0)); rb.unmap(); rb.destroy(); return y;
  }
  readX(which = "xPhys") { return this.read(this[which], this.nel); }
  async readU() { const us = []; for (const c of this.cases) us.push(await this.read(c.x, this.ndof)); return us; }
  destroy() { for (const b of this.buffers) b.destroy(); this.buffers = []; this.groups.clear(); }
}

// GPU memory of the optimizer in bytes: total and largest buffer (which must fit in one binding)
export function memoryOf(nx, ny, nz, { cases = 1, maxLevels = 6 } = {}) {
  let total = 0, largest = 0, dims = [nx, ny, nz]; const add = (n, k = 1) => { total += 4 * n * k; largest = Math.max(largest, 4 * n); }, nel = nx * ny * nz;
  for (let l = 0; ; l++) {
    const nn = dims.reduce((p, v) => p * (v + 1), 1); add(3 * nn, 4); add(nn);
    if (l === 0) { add(3 * nn, 4 + 2 * cases); } else { add(3 * nn, 2); add(81 * nn, 3); }
    if (l + 1 >= maxLevels || dims.some((v) => v % 2) || Math.min(...dims) < 4) break; dims = dims.map((v) => v / 2);
  }
  add(nel, 11); add(nel / 4); return { total, largest };
}
