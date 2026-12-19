// Geometric multigrid V-cycle preconditioner for the WebGPU Hex8 solver.
// Coarse operators by rediscretization: coarse element modulus = mean of its 8 children
// times the element size factor (K_h = h * KE in 3D); trilinear prolongation P, R = P^T.
// Coarse DOF is fixed iff the coincident fine DOF is fixed. Damped Jacobi smoother;
// coarsest level: fixed number of Jacobi sweeps (keeps the V-cycle linear and symmetric).

import { Hex8Solver, matvecWGSL, diagWGSL, dispatch2D, IDX } from "./solver.js";

const WG = 64;

function levelVecWGSL(ndof) {
  return /* wgsl */ `
const ND: u32 = ${ndof}u;
${IDX(WG)}
@group(0) @binding(0) var<uniform> prm: vec4<f32>;     // x = omega
@group(0) @binding(1) var<storage, read_write> A: array<f32>;
@group(0) @binding(2) var<storage, read_write> B: array<f32>;
@group(0) @binding(3) var<storage, read_write> C: array<f32>;
@group(0) @binding(4) var<storage, read_write> D: array<f32>;
// first sweep from x = 0: x = omega * dinv * b   (A=x, B=b, D=dinv)
@compute @workgroup_size(${WG})
fn jac0(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  A[i] = prm.x * D[i] * B[i];
}
// x += omega * dinv * (b - q)   (A=x, B=b, C=q, D=dinv)
@compute @workgroup_size(${WG})
fn jac(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  A[i] = A[i] + prm.x * D[i] * (B[i] - C[i]);
}
// r = free * (b - q)   (A=r, B=b, C=q, D=free)
@compute @workgroup_size(${WG})
fn resid(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  A[i] = D[i] * (B[i] - C[i]);
}`;
}

// Transfer kernels between fine (nx,ny,nz) and coarse (cx,cy,cz) = ceil(n/2).
function transferWGSL(nx, ny, nz, cx, cy, cz) {
  return /* wgsl */ `
const FX: i32 = ${nx + 1}; const FY: i32 = ${ny + 1}; const FZ: i32 = ${nz + 1};
const CX: i32 = ${cx + 1}; const CY: i32 = ${cy + 1}; const CZ: i32 = ${cz + 1};
const ENX: i32 = ${nx}; const ENY: i32 = ${ny}; const ENZ: i32 = ${nz};
const ECX: i32 = ${cx}; const ECY: i32 = ${cy}; const ECZ: i32 = ${cz};
${IDX(WG)}
@group(0) @binding(0) var<storage, read_write> FV: array<f32>;  // fine vector (or fine E)
@group(0) @binding(1) var<storage, read_write> CV: array<f32>;  // coarse vector (or coarse E)
@group(0) @binding(2) var<storage, read_write> MK: array<f32>;  // mask (coarse free for restrict, fine free for prolong)
fn w(a: i32) -> f32 { return select(0.5, 1.0, a == 0); }
// coarse node gathers fine nodes 2I+a, a in {-1,0,1}: b_c = free_c * sum w r_f
@compute @workgroup_size(${WG})
fn restr(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let m = gidx(gid, nwg); if (m >= u32(CX * CY * CZ)) { return; }
  let K = i32(m % u32(CZ)); let t = i32(m / u32(CZ)); let J = t % CY; let I = t / CY;
  var s = vec3<f32>(0.0);
  for (var a = -1; a <= 1; a++) { let i = 2 * I + a; if (i < 0 || i >= FX) { continue; }
  for (var b = -1; b <= 1; b++) { let j = 2 * J + b; if (j < 0 || j >= FY) { continue; }
  for (var c = -1; c <= 1; c++) { let k = 2 * K + c; if (k < 0 || k >= FZ) { continue; }
    let n = u32((i * FY + j) * FZ + k) * 3u;
    s += w(a) * w(b) * w(c) * vec3<f32>(FV[n], FV[n + 1u], FV[n + 2u]);
  } } }
  let o = m * 3u;
  CV[o] = MK[o] * s.x; CV[o + 1u] = MK[o + 1u] * s.y; CV[o + 2u] = MK[o + 2u] * s.z;
}
// fine node: x_f += free_f * (P x_c)
@compute @workgroup_size(${WG})
fn prolong(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let n = gidx(gid, nwg); if (n >= u32(FX * FY * FZ)) { return; }
  let k = i32(n % u32(FZ)); let t = i32(n / u32(FZ)); let j = t % FY; let i = t / FY;
  let i0 = i / 2; let i1 = (i + 1) / 2; let j0 = j / 2; let j1 = (j + 1) / 2; let k0 = k / 2; let k1 = (k + 1) / 2;
  var s = vec3<f32>(0.0);
  for (var a = 0; a < 2; a++) { let I = select(i0, i1, a == 1); if (a == 1 && i1 == i0) { continue; }
  for (var b = 0; b < 2; b++) { let J = select(j0, j1, b == 1); if (b == 1 && j1 == j0) { continue; }
  for (var c = 0; c < 2; c++) { let K = select(k0, k1, c == 1); if (c == 1 && k1 == k0) { continue; }
    let wt = select(1.0, 0.5, i1 != i0) * select(1.0, 0.5, j1 != j0) * select(1.0, 0.5, k1 != k0);
    let m = u32((I * CY + J) * CZ + K) * 3u;
    s += wt * vec3<f32>(CV[m], CV[m + 1u], CV[m + 2u]);
  } } }
  let o = n * 3u;
  FV[o] += MK[o] * s.x; FV[o + 1u] += MK[o + 1u] * s.y; FV[o + 2u] += MK[o + 2u] * s.z;
}
// coarse element modulus: 2 * mean of children = sum / 4 (children outside the fine grid count as void)
@compute @workgroup_size(${WG})
fn restrictE(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let e = gidx(gid, nwg); if (e >= u32(ECX * ECY * ECZ)) { return; }
  let ez = i32(e % u32(ECZ)); let t = i32(e / u32(ECZ)); let ey = t % ECY; let ex = t / ECY;
  var s = 0.0;
  for (var a = 0; a < 2; a++) { let x = 2 * ex + a; if (x >= ENX) { continue; }
  for (var b = 0; b < 2; b++) { let y = 2 * ey + b; if (y >= ENY) { continue; }
  for (var c = 0; c < 2; c++) { let z = 2 * ez + c; if (z >= ENZ) { continue; }
    s += FV[u32((x * ENY + y) * ENZ + z)];
  } } }
  CV[e] = 0.25 * s;
}`;
}

export class Hex8MGSolver extends Hex8Solver {
  constructor(device, nx, ny, nz, opts = {}) {
    super(device, nx, ny, nz, opts);
    this.l1 = opts.l1 ?? true;
    this.dilate = opts.dilate ?? true;
    this.omega = opts.omega ?? (this.l1 ? 1.0 : 0.4);
    this.nu1 = opts.nu1 ?? 2;
    this.coarseSweeps = opts.coarseSweeps ?? 40;
    this.minCoarse = opts.minCoarse ?? 4;
    const d = device;
    const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    const mk = (n) => d.createBuffer({ size: 4 * Math.max(n, 4), usage: SB });
    const mod = (code) => d.createShaderModule({ code });
    const pipe = (m, ep) => d.createComputePipeline({ layout: "auto", compute: { module: m, entryPoint: ep } });
    this.prm = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(this.prm, 0, new Float32Array([this.omega, 0, 0, 0]));
    // level 0 shares E/free with the base solver
    this.levels = [];
    let dims = [nx, ny, nz];
    for (let l = 0; ; l++) {
      const [ax, ay, az] = dims;
      const nn = (ax + 1) * (ay + 1) * (az + 1), ndof = 3 * nn, nel = ax * ay * az;
      const L = { dims, nn, ndof, nel };
      L.E = l === 0 ? this.E : mk(nel);
      L.free = l === 0 ? this.free : mk(ndof);
      L.dinv = mk(ndof); L.b = mk(ndof); L.x = mk(ndof); L.q = mk(ndof); L.r = mk(ndof);
      L.pMat = pipe(mod(matvecWGSL(ax, ay, az)), "main");
      L.pDiag = pipe(mod(diagWGSL(ax, ay, az, this.l1)), "main");
      const mv = mod(levelVecWGSL(ndof));
      L.pJac0 = pipe(mv, "jac0"); L.pJac = pipe(mv, "jac"); L.pRes = pipe(mv, "resid");
      L.gN = dispatch2D(nn, WG); L.gD = dispatch2D(ndof, WG); L.gE = dispatch2D(nel, WG);
      this.levels.push(L);
      if (Math.min(ax, ay, az) < 2 * this.minCoarse || l >= 8) break;
      dims = [Math.ceil(ax / 2), Math.ceil(ay / 2), Math.ceil(az / 2)];
      const t = mod(transferWGSL(ax, ay, az, ...dims));
      L.pRestr = pipe(t, "restr"); L.pProl = pipe(t, "prolong"); L.pRestrE = pipe(t, "restrictE");
    }
  }

  setFixed(fixedU8) {
    super.setFixed(fixedU8);
    // coarse masks: fixed iff the coincident fine DOF is fixed
    let fine = this.freeHost;
    for (let l = 1; l < this.levels.length; l++) {
      const [fx, fy, fz] = this.levels[l - 1].dims.map((v) => v + 1);
      const [cx, cy, cz] = this.levels[l].dims.map((v) => v + 1);
      const fr = new Float32Array(3 * cx * cy * cz).fill(1);
      for (let I = 0; I < cx; I++) for (let J = 0; J < cy; J++) for (let K = 0; K < cz; K++) {
        const m = ((I * cy + J) * cz + K) * 3;
        // coarse DOF fixed if any fine DOF in its restriction stencil is fixed (dilated) or, by default,
        // only the coincident one
        for (let a = this.dilate ? -1 : 0; a <= (this.dilate ? 1 : 0); a++) {
          const i = 2 * I + a; if (i < 0 || i >= fx) continue;
          for (let b = this.dilate ? -1 : 0; b <= (this.dilate ? 1 : 0); b++) {
            const j = 2 * J + b; if (j < 0 || j >= fy) continue;
            for (let cc = this.dilate ? -1 : 0; cc <= (this.dilate ? 1 : 0); cc++) {
              const k = 2 * K + cc; if (k < 0 || k >= fz) continue;
              const n = ((i * fy + j) * fz + k) * 3;
              for (let c = 0; c < 3; c++) if (fine[n + c] === 0) fr[m + c] = 0;
            }
          }
        }
      }
      this.device.queue.writeBuffer(this.levels[l].free, 0, fr);
      fine = fr;
    }
  }

  lpass(enc, pipeline, entries, groups) { this.pass(enc, pipeline, entries, groups); }

  // after E changes: coarse moduli and Jacobi diagonals on every level
  encodeSetup(enc) {
    const Ls = this.levels;
    for (let l = 0; l < Ls.length; l++) {
      const L = Ls[l];
      if (l > 0) this.lpass(enc, Ls[l - 1].pRestrE, [Ls[l - 1].E, L.E], L.gE);
      this.lpass(enc, L.pDiag, [this.keBuf, L.E, L.free, L.dinv], L.gN);
    }
  }

  // z = V(r) on level l: input L.b, output L.x
  encodeV(enc, l) {
    const Ls = this.levels, L = Ls[l];
    const sweeps = l === Ls.length - 1 ? this.coarseSweeps : this.nu1;
    const jac = (first) => {
      if (first) this.lpass(enc, L.pJac0, [[0, this.prm], [1, L.x], [2, L.b], [4, L.dinv]], L.gD);
      else {
        this.lpass(enc, L.pMat, [this.keBuf, L.E, L.free, L.x, L.q], L.gN);
        this.lpass(enc, L.pJac, [[0, this.prm], [1, L.x], [2, L.b], [3, L.q], [4, L.dinv]], L.gD);
      }
    };
    for (let s = 0; s < sweeps; s++) jac(s === 0);
    if (l === Ls.length - 1) return;
    const C = Ls[l + 1];
    this.lpass(enc, L.pMat, [this.keBuf, L.E, L.free, L.x, L.q], L.gN);
    this.lpass(enc, L.pRes, [[1, L.r], [2, L.b], [3, L.q], [4, L.free]], L.gD);
    this.lpass(enc, L.pRestr, [L.r, C.b, C.free], C.gN);
    this.encodeV(enc, l + 1);
    this.lpass(enc, L.pProl, [L.x, C.x, L.free], L.gN);
    for (let s = 0; s < this.nu1; s++) jac(false);
  }

  // Preconditioned CG with the V-cycle. Same interface as Hex8Solver.solve.
  async solve({ tol = 1e-6, maxit = 500, check = 5, warm = false } = {}) {
    const d = this.device, L0 = this.levels[0];
    const prec = (enc) => {
      enc.copyBufferToBuffer(this.r, 0, L0.b, 0, 4 * this.ndof);
      this.encodeV(enc, 0);
      enc.copyBufferToBuffer(L0.x, 0, this.z, 0, 4 * this.ndof);
    };
    let enc = d.createCommandEncoder();
    this.encodeSetup(enc);
    if (warm) { // start from the previous solution: r = f - K x
      this.pass(enc, this.pMat, [this.keBuf, this.E, this.free, this.x, this.q], this.gN);
      this.vec(enc, this.pResid, [this.r, this.f, this.q, this.free]);
    } else {
      enc.clearBuffer(this.x);
      this.vec(enc, this.pCopy, [this.r, this.f]);
    }
    prec(enc);
    this.vec(enc, this.pCopy, [this.p, this.z]);
    this.dot(enc, this.r, this.z, 0);
    this.dot(enc, this.f, this.f, 4);
    d.queue.submit([enc.finish()]);
    const bb = (await this.readScalars())[4];
    let it = 0, rr = bb;
    while (it < maxit) {
      enc = d.createCommandEncoder();
      for (let k = 0; k < check; k++) {
        this.pass(enc, this.pMat, [this.keBuf, this.E, this.free, this.p, this.q], this.gN);
        this.dot(enc, this.p, this.q, 1);
        this.vec(enc, this.pUpdXR, [this.x, this.r, this.p, this.q]);
        prec(enc);
        this.dot(enc, this.r, this.z, 2);
        this.vec(enc, this.pUpdP, [this.p, this.z]);
        this.pass(enc, this.pSwap, [[1, this.S]], [1, 1, 1]);
      }
      this.dot(enc, this.r, this.r, 3);
      d.queue.submit([enc.finish()]);
      it += check;
      rr = (await this.readScalars())[3];
      if (!(rr > tol * tol * bb)) break;
    }
    return { iters: it, relres: Math.sqrt(rr / bb), levels: this.levels.map((l) => l.dims.join("x")) };
  }
}
