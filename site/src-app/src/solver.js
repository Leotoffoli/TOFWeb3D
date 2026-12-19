// Matrix-free Hex8 elasticity solver in WebGPU (WGSL), structured grid.
// Element grid (nx, ny, nz), C-order e = (x*ny + y)*nz + z; nodes (nx+1, ny+1, nz+1),
// n = (x*(ny+1) + y)*(nz+1) + z; DOF 3n+d. Element stiffness K_e = E_e * KE (E = 1, nu).
// Fixed DOFs are eliminated by masking (rows/cols of fixed DOFs act as identity on zero values).
// v1: Jacobi-preconditioned CG with all scalars kept on the GPU.

import { hex8KE, keBlocksStd140 } from "./hex8.js";

const WG = 64;
const RED_WG = 256;
const RED_N = 256; // stage-1 workgroups for dot products

export function dispatch2D(nThreads, wg) {
  const g = Math.ceil(nThreads / wg);
  const x = Math.min(g, 65535);
  return [x, Math.ceil(g / x)];
}

export const IDX = (wg) => /* wgsl */ `
fn gidx(gid: vec3<u32>, nwg: vec3<u32>) -> u32 { return gid.x + gid.y * nwg.x * ${wg}u; }`;

// direta = true evaluates sum_b K_ab u_b as written (ablation of the difference form)
export function matvecWGSL(nx, ny, nz, direta = false) {
  return /* wgsl */ `
struct KE { b: array<mat3x3<f32>, 64> };
@group(0) @binding(0) var<uniform> ke: KE;
@group(0) @binding(1) var<storage, read> E: array<f32>;
@group(0) @binding(2) var<storage, read> fr: array<f32>;   // free mask per DOF (1 free, 0 fixed)
@group(0) @binding(3) var<storage, read> X: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
const NX: i32 = ${nx}; const NY: i32 = ${ny}; const NZ: i32 = ${nz};
const NY1: i32 = ${ny + 1}; const NZ1: i32 = ${nz + 1};
const NN: u32 = ${(nx + 1) * (ny + 1) * (nz + 1)}u;
${IDX(WG)}
fn ld(n: i32) -> vec3<f32> { let b = u32(n) * 3u; return vec3<f32>(X[b], X[b + 1u], X[b + 2u]); }
// local index of corner (cx,cy,cz) in the element node order
fn loc(cx: i32, cy: i32, cz: i32) -> u32 {
  var t = array<u32, 8>(0u, 1u, 3u, 2u, 4u, 5u, 7u, 6u); // index by cx + 2*cy + 4*cz
  return t[u32(cx + 2 * cy + 4 * cz)];
}
@compute @workgroup_size(${WG})
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let n = gidx(gid, nwg);
  if (n >= NN) { return; }
  let iz = i32(n % u32(NZ1)); let t = i32(n / u32(NZ1)); let iy = t % NY1; let ix = t / NY1;
  var acc = vec3<f32>(0.0);
  let u0 = ld(i32(n));
  for (var dx = 0; dx < 2; dx++) {
    let ex = ix - 1 + dx; if (ex < 0 || ex >= NX) { continue; }
    for (var dy = 0; dy < 2; dy++) {
      let ey = iy - 1 + dy; if (ey < 0 || ey >= NY) { continue; }
      for (var dz = 0; dz < 2; dz++) {
        let ez = iz - 1 + dz; if (ez < 0 || ez >= NZ) { continue; }
        let Ee = E[u32((ex * NY + ey) * NZ + ez)];
        if (Ee == 0.0) { continue; }
        let a = loc(1 - dx, 1 - dy, 1 - dz);
        var s = vec3<f32>(0.0);
        // difference form: sum_b K_ab u_b = sum_b K_ab (u_b - u_a), rows of KE sum to zero (rigid translation)
        for (var cz = 0; cz < 2; cz++) { for (var cy = 0; cy < 2; cy++) { for (var cx = 0; cx < 2; cx++) {
          let m = ((ex + cx) * NY1 + (ey + cy)) * NZ1 + (ez + cz);
          s += ke.b[a * 8u + loc(cx, cy, cz)] * ${direta ? 'ld(m)' : '(ld(m) - u0)'};
        } } }
        acc += Ee * s;
      }
    }
  }
  let b = n * 3u;
  let xs = vec3<f32>(X[b], X[b + 1u], X[b + 2u]);
  let f = vec3<f32>(fr[b], fr[b + 1u], fr[b + 2u]);
  let y = f * acc + (vec3<f32>(1.0) - f) * xs;
  Y[b] = y.x; Y[b + 1u] = y.y; Y[b + 2u] = y.z;
}`;
}

export function diagWGSL(nx, ny, nz, l1 = false) {
  return /* wgsl */ `
struct KE { b: array<mat3x3<f32>, 64> };
@group(0) @binding(0) var<uniform> ke: KE;
@group(0) @binding(1) var<storage, read> E: array<f32>;
@group(0) @binding(2) var<storage, read> fr: array<f32>;
@group(0) @binding(3) var<storage, read_write> Minv: array<f32>;
const NX: i32 = ${nx}; const NY: i32 = ${ny}; const NZ: i32 = ${nz};
const NY1: i32 = ${ny + 1}; const NZ1: i32 = ${nz + 1};
const NN: u32 = ${(nx + 1) * (ny + 1) * (nz + 1)}u;
${IDX(WG)}
fn loc(cx: i32, cy: i32, cz: i32) -> u32 {
  var t = array<u32, 8>(0u, 1u, 3u, 2u, 4u, 5u, 7u, 6u);
  return t[u32(cx + 2 * cy + 4 * cz)];
}
@compute @workgroup_size(${WG})
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let n = gidx(gid, nwg);
  if (n >= NN) { return; }
  let iz = i32(n % u32(NZ1)); let t = i32(n / u32(NZ1)); let iy = t % NY1; let ix = t / NY1;
  var d = vec3<f32>(0.0);
  for (var dx = 0; dx < 2; dx++) { let ex = ix - 1 + dx; if (ex < 0 || ex >= NX) { continue; }
  for (var dy = 0; dy < 2; dy++) { let ey = iy - 1 + dy; if (ey < 0 || ey >= NY) { continue; }
  for (var dz = 0; dz < 2; dz++) { let ez = iz - 1 + dz; if (ez < 0 || ez >= NZ) { continue; }
    let Ee = E[u32((ex * NY + ey) * NZ + ez)];
    let a = loc(1 - dx, 1 - dy, 1 - dz);
    ${l1 ? `// L1-Jacobi: absolute row sums of the element matrix
    for (var b = 0u; b < 8u; b++) {
      let k = ke.b[a * 8u + b];
      d += Ee * vec3<f32>(abs(k[0][0]) + abs(k[1][0]) + abs(k[2][0]),
                          abs(k[0][1]) + abs(k[1][1]) + abs(k[2][1]),
                          abs(k[0][2]) + abs(k[1][2]) + abs(k[2][2]));
    }` : `let k = ke.b[a * 9u];
    d += Ee * vec3<f32>(k[0][0], k[1][1], k[2][2]);`}
  } } }
  let b = n * 3u;
  for (var c = 0u; c < 3u; c++) {
    Minv[b + c] = select(0.0, fr[b + c] / d[c], d[c] > 0.0);
  }
}`;
}

// Generic elementwise kernels over DOF vectors, scalars buffer S (f32).
function vecWGSL(ndof) {
  return /* wgsl */ `
const ND: u32 = ${ndof}u;
${IDX(WG)}
@group(0) @binding(0) var<storage, read_write> S: array<f32>;
@group(0) @binding(1) var<storage, read_write> A: array<f32>;
@group(0) @binding(2) var<storage, read_write> B: array<f32>;
@group(0) @binding(3) var<storage, read_write> C: array<f32>;
@group(0) @binding(4) var<storage, read_write> D: array<f32>;
// x += alpha p ; r -= alpha q    (A=x, B=r, C=p, D=q), alpha = S[0]/S[1]
@compute @workgroup_size(${WG})
fn upd_xr(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  let al = S[0] / S[1];
  A[i] = A[i] + al * C[i];
  B[i] = B[i] - al * D[i];
}
// p = z + beta p  (A=p, B=z), beta = S[2]/S[0]
@compute @workgroup_size(${WG})
fn upd_p(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  let be = S[2] / S[0];
  A[i] = B[i] + be * A[i];
}
// z = Minv * r (A=z, B=Minv, C=r)
@compute @workgroup_size(${WG})
fn pmul(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  A[i] = B[i] * C[i];
}
// true residual: r = free * (f - q)   (A=r, B=f, C=q, D=free)
@compute @workgroup_size(${WG})
fn resid(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  A[i] = D[i] * (B[i] - C[i]);
}
// copy A = B
@compute @workgroup_size(${WG})
fn copy(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  A[i] = B[i];
}
`;
}

function dotWGSL(ndof) {
  return /* wgsl */ `
const ND: u32 = ${ndof}u;
@group(0) @binding(0) var<storage, read> A: array<f32>;
@group(0) @binding(1) var<storage, read> B: array<f32>;
@group(0) @binding(2) var<storage, read_write> P: array<f32>;
var<workgroup> sh: array<f32, ${RED_WG}>;
@compute @workgroup_size(${RED_WG})
fn stage1(@builtin(local_invocation_id) lid: vec3<u32>, @builtin(workgroup_id) wid: vec3<u32>) {
  var s = 0.0;
  var i = wid.x * ${RED_WG}u + lid.x;
  let stride = ${RED_WG * RED_N}u;
  loop { if (i >= ND) { break; } s += A[i] * B[i]; i += stride; }
  sh[lid.x] = s;
  workgroupBarrier();
  var w = ${RED_WG / 2}u;
  loop { if (w == 0u) { break; } if (lid.x < w) { sh[lid.x] += sh[lid.x + w]; } workgroupBarrier(); w = w / 2u; }
  if (lid.x == 0u) { P[wid.x] = sh[0]; }
}`;
}

function dot2WGSL() {
  return /* wgsl */ `
@group(0) @binding(0) var<storage, read> P: array<f32>;
@group(0) @binding(1) var<storage, read_write> S: array<f32>;
@group(0) @binding(2) var<uniform> slot: vec4<u32>;
var<workgroup> sh: array<f32, ${RED_N}>;
@compute @workgroup_size(${RED_N})
fn stage2(@builtin(local_invocation_id) lid: vec3<u32>) {
  sh[lid.x] = P[lid.x];
  workgroupBarrier();
  var w = ${RED_N / 2}u;
  loop { if (w == 0u) { break; } if (lid.x < w) { sh[lid.x] += sh[lid.x + w]; } workgroupBarrier(); w = w / 2u; }
  if (lid.x == 0u) { S[slot.x] = sh[0]; }
}
@compute @workgroup_size(1)
fn swap() { S[0] = S[2]; }`;
}

export class Hex8Solver {
  constructor(device, nx, ny, nz, { nu = 0.3, direta = false } = {}) {
    this.direta = direta;
    this.device = device;
    this.nx = nx; this.ny = ny; this.nz = nz;
    this.nel = nx * ny * nz;
    this.nn = (nx + 1) * (ny + 1) * (nz + 1);
    this.ndof = 3 * this.nn;
    const d = device;
    const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    const mk = (n) => d.createBuffer({ size: 4 * n, usage: SB });
    this.keBuf = d.createBuffer({ size: 64 * 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(this.keBuf, 0, keBlocksStd140(hex8KE(nu)));
    this.E = mk(this.nel);
    this.free = mk(this.ndof);
    this.x = mk(this.ndof); this.r = mk(this.ndof); this.z = mk(this.ndof);
    this.p = mk(this.ndof); this.q = mk(this.ndof); this.minv = mk(this.ndof); this.f = mk(this.ndof);
    this.S = mk(8);
    this.partials = mk(RED_N);
    this.slots = [0, 1, 2, 3, 4].map((k) => {
      const b = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(b, 0, new Uint32Array([k, 0, 0, 0]));
      return b;
    });
    this.readS = d.createBuffer({ size: 32, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const mod = (code) => d.createShaderModule({ code });
    const pipe = (m, ep) => d.createComputePipeline({ layout: "auto", compute: { module: m, entryPoint: ep } });
    const mMat = mod(matvecWGSL(nx, ny, nz, direta));
    this.pMat = pipe(mMat, "main");
    this.pDiag = pipe(mod(diagWGSL(nx, ny, nz)), "main");
    const mVec = mod(vecWGSL(this.ndof));
    this.pUpdXR = pipe(mVec, "upd_xr"); this.pUpdP = pipe(mVec, "upd_p");
    this.pPmul = pipe(mVec, "pmul"); this.pCopy = pipe(mVec, "copy"); this.pResid = pipe(mVec, "resid");
    const mDot = mod(dotWGSL(this.ndof));
    this.pDot1 = pipe(mDot, "stage1");
    const mDot2 = mod(dot2WGSL());
    this.pDot2 = pipe(mDot2, "stage2"); this.pSwap = pipe(mDot2, "swap");
    this.gN = dispatch2D(this.nn, WG);
    this.gD = dispatch2D(this.ndof, WG);
    this._bg = new Map();
  }

  // entries: array of buffers (bindings 0..n-1) or of [binding, buffer]
  bg(pipeline, entries) {
    if (pipeline.__pid === undefined) pipeline.__pid = Hex8Solver._pid = (Hex8Solver._pid ?? 0) + 1;
    const ent = entries.map((e, i) => (Array.isArray(e) ? e : [i, e]));
    const key = pipeline.__pid + "|" + ent.map(([k, b]) => k + ":" + (b.__id ?? (b.__id = Hex8Solver._bid = (Hex8Solver._bid ?? 0) + 1))).join(",");
    let g = this._bg.get(key);
    if (!g) {
      g = this.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: ent.map(([binding, buffer]) => ({ binding, resource: { buffer } })),
      });
      this._bg.set(key, g);
    }
    return g;
  }

  setFixed(fixedU8) { // 1 = fixed
    const fr = new Float32Array(this.ndof);
    for (let i = 0; i < this.ndof; i++) fr[i] = fixedU8[i] ? 0 : 1;
    this.device.queue.writeBuffer(this.free, 0, fr);
    this.freeHost = fr;
  }
  setE(Earr) { this.device.queue.writeBuffer(this.E, 0, Earr); }
  setF(farr) {
    const f = new Float32Array(farr);
    for (let i = 0; i < this.ndof; i++) if (!this.freeHost[i]) f[i] = 0;
    this.device.queue.writeBuffer(this.f, 0, f);
  }

  pass(enc, pipeline, buffers, groups) {
    const p = enc.beginComputePass();
    p.setPipeline(pipeline);
    p.setBindGroup(0, this.bg(pipeline, buffers));
    p.dispatchWorkgroups(...groups);
    p.end();
  }
  dot(enc, a, b, slot) {
    this.pass(enc, this.pDot1, [a, b, this.partials], [RED_N, 1, 1]);
    this.pass(enc, this.pDot2, [this.partials, this.S, this.slots[slot]], [1, 1, 1]);
  }
  vec(enc, pipeline, bufs) {
    // kernels that read S use binding 0; the others start at binding 1
    const usesS = pipeline === this.pUpdXR || pipeline === this.pUpdP;
    const ent = usesS ? [[0, this.S], ...bufs.map((b, i) => [i + 1, b])] : bufs.map((b, i) => [i + 1, b]);
    this.pass(enc, pipeline, ent, this.gD);
  }

  async readScalars() {
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.S, 0, this.readS, 0, 32);
    this.device.queue.submit([enc.finish()]);
    await this.readS.mapAsync(GPUMapMode.READ);
    const s = new Float32Array(this.readS.getMappedRange().slice(0));
    this.readS.unmap();
    return s;
  }

  // Solve K(E) x = f from x = 0. Returns {iters, relres}.
  async solve({ tol = 1e-6, maxit = 5000, check = 25, replaceEvery = 0 } = {}) {
    const d = this.device;
    let enc = d.createCommandEncoder();
    this.pass(enc, this.pDiag, [this.keBuf, this.E, this.free, this.minv], this.gN);
    enc.clearBuffer(this.x);
    this.vec(enc, this.pCopy, [this.r, this.f]);
    this.vec(enc, this.pPmul, [this.z, this.minv, this.r]);
    this.vec(enc, this.pCopy, [this.p, this.z]);
    this.dot(enc, this.r, this.z, 0);
    this.dot(enc, this.f, this.f, 4);
    d.queue.submit([enc.finish()]);
    const s0 = await this.readScalars();
    const bb = s0[4];
    let it = 0, rr = bb;
    while (it < maxit) {
      enc = d.createCommandEncoder();
      for (let k = 0; k < check; k++) {
        this.pass(enc, this.pMat, [this.keBuf, this.E, this.free, this.p, this.q], this.gN);
        this.dot(enc, this.p, this.q, 1);
        this.vec(enc, this.pUpdXR, [this.x, this.r, this.p, this.q]);
        this.vec(enc, this.pPmul, [this.z, this.minv, this.r]);
        this.dot(enc, this.r, this.z, 2);
        this.vec(enc, this.pUpdP, [this.p, this.z]);
        this.pass(enc, this.pSwap, [[1, this.S]], [1, 1, 1]);
      }
      const doReplace = replaceEvery > 0 && (it + check) % replaceEvery === 0;
      if (doReplace) {
        // residual replacement + restart: r = f - K x (limits the float32 drift of the recursive residual)
        this.pass(enc, this.pMat, [this.keBuf, this.E, this.free, this.x, this.q], this.gN);
        this.vec(enc, this.pResid, [this.r, this.f, this.q, this.free]);
        this.vec(enc, this.pPmul, [this.z, this.minv, this.r]);
        this.vec(enc, this.pCopy, [this.p, this.z]);
        this.dot(enc, this.r, this.z, 0);
      }
      this.dot(enc, this.r, this.r, 3);
      d.queue.submit([enc.finish()]);
      it += check;
      const s = await this.readScalars();
      rr = s[3];
      if (!(rr > tol * tol * bb)) break;
    }
    return { iters: it, relres: Math.sqrt(rr / bb) };
  }

  async compliance() { // f . x
    const enc = this.device.createCommandEncoder();
    this.dot(enc, this.f, this.x, 5 % 5); // slot 0 overwritten; fine after solve
    this.device.queue.submit([enc.finish()]);
    const s = await this.readScalars();
    return s[0];
  }
}

// Debug: y = K(E) x for a host vector x (fixed DOFs of x are zeroed).
Hex8Solver.prototype.applyOnce = async function (xHost) {
  const x = new Float32Array(xHost);
  for (let i = 0; i < this.ndof; i++) if (!this.freeHost[i]) x[i] = 0;
  this.device.queue.writeBuffer(this.p, 0, x);
  const enc = this.device.createCommandEncoder();
  this.pass(enc, this.pMat, [this.keBuf, this.E, this.free, this.p, this.q], this.gN);
  const rb = this.device.createBuffer({ size: 4 * this.ndof, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  enc.copyBufferToBuffer(this.q, 0, rb, 0, 4 * this.ndof);
  this.device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const y = new Float32Array(rb.getMappedRange().slice(0));
  rb.unmap(); rb.destroy();
  return y;
};

Hex8Solver.prototype.readBuf = async function (buf, n) {
  const rb = this.device.createBuffer({ size: 4 * n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const enc = this.device.createCommandEncoder();
  enc.copyBufferToBuffer(buf, 0, rb, 0, 4 * n);
  this.device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const y = new Float32Array(rb.getMappedRange().slice(0));
  rb.unmap(); rb.destroy();
  return y;
};
