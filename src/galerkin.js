// Galerkin geometric multigrid for the WebGPU Hex8 solver: A_{l+1} = P~^T A_l P~ with P~ = D_free P (fixed DOFs eliminated),
// coarse operators stored as 27-point 3x3-block stencils, split in three buffers by the x offset of the
// neighbour (ox = -1, 0, +1), so no single binding exceeds the WebGPU limit (2 GiB on most devices):
// ST<g>[((slot % 9)*9+m)*nnode + node], g = slot / 9.
// Level 0 stays matrix-free (elements). Requires every coarse level to have dims = fine/2
// (the problem grid is padded to a multiple of 2^(levels-1)). Smoother: L1-Jacobi (omega = 1);
// coarsest level: a fixed number of L1-Jacobi sweeps.

import { Hex8Solver, dispatch2D, IDX, diagWGSL } from "./solver.js";
import { hex8KE, LOCAL } from "./hex8.js";

const WG = 64;

// optional list of active nodes: bindings 8 (node ids) and 9 (count)
const LIST = /* wgsl */ `
@group(0) @binding(8) var<storage, read> LST: array<u32>;
@group(0) @binding(9) var<uniform> cnt: vec4<u32>;`;

// PSUB[sub][fn][corner]: weight of coarse corner for fine node fn of child sub (child offset = sub bits x,y,z)
// GSUB[sub][row][col][3x3]: sum_{fn1,fn2} PSUB[sub][fn1][row] PSUB[sub][fn2][col] KE(fn1,fn2)
export function galerkinTables(nu = 0.3) {
  const KE = hex8KE(nu);
  const w1 = (pos, cor) => (pos === 1 ? 0.5 : (pos === 2 * cor ? 1 : 0));
  const PSUB = new Float32Array(8 * 8 * 8);
  for (let sub = 0; sub < 8; sub++) {
    const sx = (sub >> 2) & 1, sy = (sub >> 1) & 1, sz = sub & 1;
    for (let fn = 0; fn < 8; fn++) {
      const px = sx + LOCAL[fn][0], py = sy + LOCAL[fn][1], pz = sz + LOCAL[fn][2];
      for (let c = 0; c < 8; c++) PSUB[(sub * 8 + fn) * 8 + c] = w1(px, LOCAL[c][0]) * w1(py, LOCAL[c][1]) * w1(pz, LOCAL[c][2]);
    }
  }
  const GSUB = new Float32Array(8 * 8 * 8 * 9);
  for (let sub = 0; sub < 8; sub++) for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    for (let d1 = 0; d1 < 3; d1++) for (let d2 = 0; d2 < 3; d2++) {
      let s = 0;
      for (let f1 = 0; f1 < 8; f1++) {
        const wr = PSUB[(sub * 8 + f1) * 8 + r]; if (!wr) continue;
        for (let f2 = 0; f2 < 8; f2++) {
          const wc = PSUB[(sub * 8 + f2) * 8 + c]; if (!wc) continue;
          s += wr * wc * KE[3 * f1 + d1][3 * f2 + d2];
        }
      }
      GSUB[(((sub * 8 + r) * 8 + c) * 9) + d1 * 3 + d2] = s;
    }
  }
  const KEf = new Float32Array(576);
  for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) KEf[i * 24 + j] = KE[i][j];
  return { PSUB, GSUB, KEf };
}

const CORNER = /* wgsl */ `
fn corner(cx: i32, cy: i32, cz: i32) -> u32 {
  var t = array<u32, 8>(0u, 1u, 3u, 2u, 4u, 5u, 7u, 6u);
  return t[u32(cx + 2 * cy + 4 * cz)];
}
fn lx(fn_: u32) -> i32 { var t = array<i32, 8>(0, 1, 1, 0, 0, 1, 1, 0); return t[fn_]; }
fn ly(fn_: u32) -> i32 { var t = array<i32, 8>(0, 0, 1, 1, 0, 0, 1, 1); return t[fn_]; }
fn lz(fn_: u32) -> i32 { var t = array<i32, 8>(0, 0, 0, 0, 1, 1, 1, 1); return t[fn_]; }`;

export function galF2C(cx, cy, cz, list = false) {
  const nnc = (cx + 1) * (cy + 1) * (cz + 1);
  return /* wgsl */ `
const CX: i32 = ${cx}; const CY: i32 = ${cy}; const CZ: i32 = ${cz};
const FY: i32 = ${2 * cy}; const FZ: i32 = ${2 * cz};
const FYN: i32 = ${2 * cy + 1}; const FZN: i32 = ${2 * cz + 1};
const NNC: u32 = ${nnc}u;
${IDX(WG)}
${CORNER}
@group(0) @binding(0) var<storage, read> E: array<f32>;
@group(0) @binding(1) var<storage, read> FR: array<f32>;
${list ? `@group(0) @binding(2) var<storage, read> TAB: array<f32>;${LIST}
fn gsub(i: u32) -> f32 { return TAB[i]; } fn psub(i: u32) -> f32 { return TAB[4608u + i]; } fn kel(i: u32) -> f32 { return TAB[5120u + i]; }`
: `@group(0) @binding(2) var<storage, read> GSUB: array<f32>;
@group(0) @binding(3) var<storage, read> PSUB: array<f32>;
@group(0) @binding(4) var<storage, read> KE: array<f32>;`}
@group(0) @binding(5) var<storage, read_write> ST0: array<f32>;
@group(0) @binding(6) var<storage, read_write> ST1: array<f32>;
@group(0) @binding(7) var<storage, read_write> ST2: array<f32>;
fn stw(slot: u32, m: u32, t: u32, v: f32) { let i = ((slot % 9u) * 9u + m) * NNC + t; let g = slot / 9u; if (g == 0u) { ST0[i] = v; } else if (g == 1u) { ST1[i] = v; } else { ST2[i] = v; } }
@compute @workgroup_size(${WG})
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  ${list ? `let tid = gidx(gid, nwg); if (tid >= cnt.x * 27u) { return; }
  let slot = i32(tid / cnt.x); let nc = LST[tid % cnt.x];` : `let tid = gidx(gid, nwg); if (tid >= NNC * 27u) { return; }
  let slot = i32(tid / NNC); let nc = tid % NNC;`}
  let c = i32(nc % u32(CZ + 1)); let tt = i32(nc / u32(CZ + 1)); let b = tt % (CY + 1); let a = tt / (CY + 1);
  let ox = slot / 9 - 1; let oy = (slot / 3) % 3 - 1; let oz = slot % 3 - 1;
  var acc = array<f32, 9>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  if (!(a + ox < 0 || a + ox > CX || b + oy < 0 || b + oy > CY || c + oz < 0 || c + oz > CZ)) {
    let dx0 = select(0, 1, ox == -1); let dx1 = select(1, 0, ox == 1);
    let dy0 = select(0, 1, oy == -1); let dy1 = select(1, 0, oy == 1);
    let dz0 = select(0, 1, oz == -1); let dz1 = select(1, 0, oz == 1);
    for (var dx = dx0; dx <= dx1; dx++) { let mx = a - dx; if (mx < 0 || mx >= CX) { continue; }
    for (var dy = dy0; dy <= dy1; dy++) { let my = b - dy; if (my < 0 || my >= CY) { continue; }
    for (var dz = dz0; dz <= dz1; dz++) { let mz = c - dz; if (mz < 0 || mz >= CZ) { continue; }
      let crow = corner(dx, dy, dz);
      let ccol = corner(dx + ox, dy + oy, dz + oz);
      for (var sub = 0u; sub < 8u; sub++) {
        let ex = 2 * mx + i32((sub >> 2u) & 1u); let ey = 2 * my + i32((sub >> 1u) & 1u); let ez = 2 * mz + i32(sub & 1u);
        let e = E[u32((ex * FY + ey) * FZ + ez)];
        if (e == 0.0) { continue; }
        var fm: array<f32, 24>;
        var allf = true;
        for (var fn_ = 0u; fn_ < 8u; fn_++) {
          let fb = u32(((ex + lx(fn_)) * FYN + (ey + ly(fn_))) * FZN + (ez + lz(fn_))) * 3u;
          fm[fn_ * 3u] = FR[fb]; fm[fn_ * 3u + 1u] = FR[fb + 1u]; fm[fn_ * 3u + 2u] = FR[fb + 2u];
          if (FR[fb] == 0.0 || FR[fb + 1u] == 0.0 || FR[fb + 2u] == 0.0) { allf = false; }
        }
        if (allf) {
          let g = ((sub * 8u + crow) * 8u + ccol) * 9u;
          for (var m = 0u; m < 9u; m++) { acc[m] += e * ${list ? "gsub(g + m)" : "GSUB[g + m]"}; }
        } else {
          var pr: array<f32, 24>; var pc: array<f32, 24>;
          for (var fn_ = 0u; fn_ < 8u; fn_++) {
            let wr = ${list ? "psub((sub * 8u + fn_) * 8u + crow)" : "PSUB[(sub * 8u + fn_) * 8u + crow]"}; let wc = ${list ? "psub((sub * 8u + fn_) * 8u + ccol)" : "PSUB[(sub * 8u + fn_) * 8u + ccol]"};
            for (var d = 0u; d < 3u; d++) { pr[fn_ * 3u + d] = wr * fm[fn_ * 3u + d]; pc[fn_ * 3u + d] = wc * fm[fn_ * 3u + d]; }
          }
          for (var d1 = 0u; d1 < 3u; d1++) { for (var d2 = 0u; d2 < 3u; d2++) {
            var s = 0.0;
            for (var f1 = 0u; f1 < 8u; f1++) {
              let rv = pr[f1 * 3u + d1]; if (rv == 0.0) { continue; }
              let kr = (f1 * 3u + d1) * 24u;
              var inner = 0.0;
              for (var f2 = 0u; f2 < 8u; f2++) { inner += ${list ? "kel(kr + f2 * 3u + d2)" : "KE[kr + f2 * 3u + d2]"} * pc[f2 * 3u + d2]; }
              s += rv * inner;
            }
            acc[d1 * 3u + d2] += e * s;
          } }
        }
      }
    } } }
  }
  for (var m = 0u; m < 9u; m++) { stw(u32(slot), m, nc, acc[m]); }
}`;
}

export function galC2C(cx, cy, cz, list = false) {
  const nnc = (cx + 1) * (cy + 1) * (cz + 1);
  const fx = 2 * cx, fy = 2 * cy, fz = 2 * cz;
  const nnf = (fx + 1) * (fy + 1) * (fz + 1);
  return /* wgsl */ `
const CX: i32 = ${cx}; const CY: i32 = ${cy}; const CZ: i32 = ${cz};
const FX: i32 = ${fx}; const FY: i32 = ${fy}; const FZ: i32 = ${fz};
const FYN: i32 = ${fy + 1}; const FZN: i32 = ${fz + 1};
const NNC: u32 = ${nnc}u; const NNF: u32 = ${nnf}u;
${IDX(WG)}${list ? LIST : ""}
@group(0) @binding(0) var<storage, read> SF0: array<f32>;
@group(0) @binding(1) var<storage, read> SF1: array<f32>;
@group(0) @binding(2) var<storage, read> SF2: array<f32>;
@group(0) @binding(3) var<storage, read> FR: array<f32>;
@group(0) @binding(4) var<storage, read_write> ST0: array<f32>;
@group(0) @binding(5) var<storage, read_write> ST1: array<f32>;
@group(0) @binding(6) var<storage, read_write> ST2: array<f32>;
fn sf(slot: u32, m: u32, t: u32) -> f32 { let i = ((slot % 9u) * 9u + m) * NNF + t; let g = slot / 9u; if (g == 0u) { return SF0[i]; } else if (g == 1u) { return SF1[i]; } return SF2[i]; }
fn stw(slot: u32, m: u32, t: u32, v: f32) { let i = ((slot % 9u) * 9u + m) * NNC + t; let g = slot / 9u; if (g == 0u) { ST0[i] = v; } else if (g == 1u) { ST1[i] = v; } else { ST2[i] = v; } }
fn wt(p: i32) -> f32 { return select(0.5, 1.0, p == 0); }
@compute @workgroup_size(${WG})
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  ${list ? `let tid = gidx(gid, nwg); if (tid >= cnt.x * 27u) { return; }
  let slot = i32(tid / cnt.x); let nc = LST[tid % cnt.x];` : `let tid = gidx(gid, nwg); if (tid >= NNC * 27u) { return; }
  let slot = i32(tid / NNC); let nc = tid % NNC;`}
  let c = i32(nc % u32(CZ + 1)); let tt = i32(nc / u32(CZ + 1)); let b = tt % (CY + 1); let a = tt / (CY + 1);
  let ox = slot / 9 - 1; let oy = (slot / 3) % 3 - 1; let oz = slot % 3 - 1;
  var acc = array<f32, 9>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  if (!(a + ox < 0 || a + ox > CX || b + oy < 0 || b + oy > CY || c + oz < 0 || c + oz > CZ)) {
    let pxl = select(-1, 0, ox == 1); let pxh = select(1, 0, ox == -1);
    let pyl = select(-1, 0, oy == 1); let pyh = select(1, 0, oy == -1);
    let pzl = select(-1, 0, oz == 1); let pzh = select(1, 0, oz == -1);
    for (var px = pxl; px <= pxh; px++) { let f1x = 2 * a + px; if (f1x < 0 || f1x > FX) { continue; }
    for (var py = pyl; py <= pyh; py++) { let f1y = 2 * b + py; if (f1y < 0 || f1y > FY) { continue; }
    for (var pz = pzl; pz <= pzh; pz++) { let f1z = 2 * c + pz; if (f1z < 0 || f1z > FZ) { continue; }
      let w1 = wt(px) * wt(py) * wt(pz);
      let n1 = u32((f1x * FYN + f1y) * FZN + f1z);
      let m1 = vec3<f32>(FR[n1 * 3u], FR[n1 * 3u + 1u], FR[n1 * 3u + 2u]);
      if (m1.x == 0.0 && m1.y == 0.0 && m1.z == 0.0) { continue; }
      let qxl = max(-1, px - 2 * ox - 1); let qxh = min(1, px - 2 * ox + 1);
      let qyl = max(-1, py - 2 * oy - 1); let qyh = min(1, py - 2 * oy + 1);
      let qzl = max(-1, pz - 2 * oz - 1); let qzh = min(1, pz - 2 * oz + 1);
      for (var qx = qxl; qx <= qxh; qx++) { let f2x = 2 * (a + ox) + qx; if (f2x < 0 || f2x > FX) { continue; }
      for (var qy = qyl; qy <= qyh; qy++) { let f2y = 2 * (b + oy) + qy; if (f2y < 0 || f2y > FY) { continue; }
      for (var qz = qzl; qz <= qzh; qz++) { let f2z = 2 * (c + oz) + qz; if (f2z < 0 || f2z > FZ) { continue; }
        let w = w1 * wt(qx) * wt(qy) * wt(qz);
        let n2 = u32((f2x * FYN + f2y) * FZN + f2z);
        let m2 = vec3<f32>(FR[n2 * 3u], FR[n2 * 3u + 1u], FR[n2 * 3u + 2u]);
        let fs = u32(((f2x - f1x) + 1) * 9 + ((f2y - f1y) + 1) * 3 + ((f2z - f1z) + 1));
        for (var r = 0u; r < 3u; r++) {
          let rr = w * m1[r];
          acc[r * 3u] += rr * sf(fs, r * 3u, n1) * m2.x;
          acc[r * 3u + 1u] += rr * sf(fs, r * 3u + 1u, n1) * m2.y;
          acc[r * 3u + 2u] += rr * sf(fs, r * 3u + 2u, n1) * m2.z;
        }
      } } }
    } } }
  }
  for (var m = 0u; m < 9u; m++) { stw(u32(slot), m, nc, acc[m]); }
}`;
}

// stencil level kernels: apply, l1-diag + dead mask (free from diagonal), jacobi, residual
export function stencilWGSL(nx, ny, nz, list = false) {
  const nn = (nx + 1) * (ny + 1) * (nz + 1);
  return /* wgsl */ `
const NX: i32 = ${nx}; const NY: i32 = ${ny}; const NZ: i32 = ${nz};
const NYN: i32 = ${ny + 1}; const NZN: i32 = ${nz + 1};
const NN: u32 = ${nn}u;
${IDX(WG)}${list ? LIST : ""}
@group(0) @binding(0) var<storage, read> ST0: array<f32>;
@group(0) @binding(1) var<storage, read> ST1: array<f32>;
@group(0) @binding(2) var<storage, read> ST2: array<f32>;
@group(0) @binding(3) var<storage, read_write> X: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
@group(0) @binding(5) var<storage, read_write> FR: array<f32>;
fn st(slot: u32, m: u32, t: u32) -> f32 { let i = ((slot % 9u) * 9u + m) * NN + t; let g = slot / 9u; if (g == 0u) { return ST0[i]; } else if (g == 1u) { return ST1[i]; } return ST2[i]; }
// Y = (masked) A X ; dead/fixed DOFs act as identity
@compute @workgroup_size(${WG})
fn apply(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  ${list ? "let q = gidx(gid, nwg); if (q >= cnt.x) { return; } let t = LST[q];" : "let t = gidx(gid, nwg); if (t >= NN) { return; }"}
  let k = i32(t % u32(NZN)); let tt = i32(t / u32(NZN)); let j = tt % NYN; let i = tt / NYN;
  var acc = vec3<f32>(0.0);
  for (var s = 0u; s < 27u; s++) {
    let ii = i + i32(s / 9u) - 1; let jj = j + i32((s / 3u) % 3u) - 1; let kk = k + i32(s % 3u) - 1;
    if (ii < 0 || ii > NX || jj < 0 || jj > NY || kk < 0 || kk > NZ) { continue; }
    let nb = u32((ii * NYN + jj) * NZN + kk) * 3u;
    let x = vec3<f32>(X[nb] * FR[nb], X[nb + 1u] * FR[nb + 1u], X[nb + 2u] * FR[nb + 2u]);
    acc += vec3<f32>(st(s, 0u, t) * x.x + st(s, 1u, t) * x.y + st(s, 2u, t) * x.z,
                     st(s, 3u, t) * x.x + st(s, 4u, t) * x.y + st(s, 5u, t) * x.z,
                     st(s, 6u, t) * x.x + st(s, 7u, t) * x.y + st(s, 8u, t) * x.z);
  }
  let b = t * 3u;
  let f = vec3<f32>(FR[b], FR[b + 1u], FR[b + 2u]);
  let x0 = vec3<f32>(X[b], X[b + 1u], X[b + 2u]);
  let y = f * acc + (vec3<f32>(1.0) - f) * x0;
  Y[b] = y.x; Y[b + 1u] = y.y; Y[b + 2u] = y.z;
}
// FR = (diag > tiny) ; Y = L1 inverse diag (masked)
@compute @workgroup_size(${WG})
fn l1diag(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  ${list ? "let q = gidx(gid, nwg); if (q >= cnt.x) { return; } let t = LST[q];" : "let t = gidx(gid, nwg); if (t >= NN) { return; }"}
  let k = i32(t % u32(NZN)); let tt = i32(t / u32(NZN)); let j = tt % NYN; let i = tt / NYN;
  var l1 = vec3<f32>(0.0);
  for (var s = 0u; s < 27u; s++) {
    let ii = i + i32(s / 9u) - 1; let jj = j + i32((s / 3u) % 3u) - 1; let kk = k + i32(s % 3u) - 1;
    if (ii < 0 || ii > NX || jj < 0 || jj > NY || kk < 0 || kk > NZ) { continue; }
    for (var r = 0u; r < 3u; r++) { l1[r] += abs(st(s, r * 3u, t)) + abs(st(s, r * 3u + 1u, t)) + abs(st(s, r * 3u + 2u, t)); }
  }
  let b = t * 3u;
  for (var r = 0u; r < 3u; r++) {
    let dg = st(13u, r * 4u, t);
    let alive = dg > 1e-30;
    FR[b + r] = select(0.0, 1.0, alive);
    Y[b + r] = select(0.0, 1.0 / l1[r], alive);
  }
}`;
}

function vecWGSL2(ndof) {
  return /* wgsl */ `
const ND: u32 = ${ndof}u;
${IDX(WG)}
@group(0) @binding(1) var<storage, read_write> A: array<f32>;
@group(0) @binding(2) var<storage, read_write> B: array<f32>;
@group(0) @binding(3) var<storage, read_write> C: array<f32>;
@group(0) @binding(4) var<storage, read_write> D: array<f32>;
@compute @workgroup_size(${WG})
fn jac0(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  A[i] = D[i] * B[i];
}
@compute @workgroup_size(${WG})
fn jac(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  A[i] = A[i] + D[i] * (B[i] - C[i]);
}
@compute @workgroup_size(${WG})
fn resid(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let i = gidx(gid, nwg); if (i >= ND) { return; }
  A[i] = D[i] * (B[i] - C[i]);
}`;
}

// restrict / prolong between fine (2c) and coarse (c); free-DOF masks on both sides
export function transferWGSL(cx, cy, cz, list = false) {
  const fx = 2 * cx, fy = 2 * cy, fz = 2 * cz;
  return /* wgsl */ `
const CX: i32 = ${cx}; const CY: i32 = ${cy}; const CZ: i32 = ${cz};
const FX: i32 = ${fx}; const FY: i32 = ${fy}; const FZ: i32 = ${fz};
const NNC: u32 = ${(cx + 1) * (cy + 1) * (cz + 1)}u; const NNF: u32 = ${(fx + 1) * (fy + 1) * (fz + 1)}u;
${IDX(WG)}${list ? LIST : ""}
@group(0) @binding(0) var<storage, read_write> FV: array<f32>;
@group(0) @binding(1) var<storage, read_write> CV: array<f32>;
@group(0) @binding(2) var<storage, read> FF: array<f32>;
@group(0) @binding(3) var<storage, read> FC: array<f32>;
fn w(a: i32) -> f32 { return select(0.5, 1.0, a == 0); }
@compute @workgroup_size(${WG})
fn restr(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  ${list ? "let q = gidx(gid, nwg); if (q >= cnt.x) { return; } let t = LST[q];" : "let t = gidx(gid, nwg); if (t >= NNC) { return; }"}
  let c = i32(t % u32(CZ + 1)); let tt = i32(t / u32(CZ + 1)); let b = tt % (CY + 1); let a = tt / (CY + 1);
  var s = vec3<f32>(0.0);
  for (var di = -1; di <= 1; di++) { let fi = 2 * a + di; if (fi < 0 || fi > FX) { continue; }
  for (var dj = -1; dj <= 1; dj++) { let fj = 2 * b + dj; if (fj < 0 || fj > FY) { continue; }
  for (var dk = -1; dk <= 1; dk++) { let fk = 2 * c + dk; if (fk < 0 || fk > FZ) { continue; }
    let nb = u32((fi * (FY + 1) + fj) * (FZ + 1) + fk) * 3u;
    s += w(di) * w(dj) * w(dk) * vec3<f32>(FF[nb] * FV[nb], FF[nb + 1u] * FV[nb + 1u], FF[nb + 2u] * FV[nb + 2u]);
  } } }
  let o = t * 3u;
  CV[o] = FC[o] * s.x; CV[o + 1u] = FC[o + 1u] * s.y; CV[o + 2u] = FC[o + 2u] * s.z;
}
@compute @workgroup_size(${WG})
fn prolong(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  ${list ? "let q = gidx(gid, nwg); if (q >= cnt.x) { return; } let t = LST[q];" : "let t = gidx(gid, nwg); if (t >= NNF) { return; }"}
  let k = i32(t % u32(FZ + 1)); let tt = i32(t / u32(FZ + 1)); let j = tt % (FY + 1); let i = tt / (FY + 1);
  var s = vec3<f32>(0.0);
  for (var a = 0; a < 2; a++) { let I = (i + a) / 2; if (a == 1 && (i & 1) == 0) { continue; }
  for (var b = 0; b < 2; b++) { let J = (j + b) / 2; if (b == 1 && (j & 1) == 0) { continue; }
  for (var c = 0; c < 2; c++) { let K = (k + c) / 2; if (c == 1 && (k & 1) == 0) { continue; }
    let wgt = select(1.0, 0.5, (i & 1) == 1) * select(1.0, 0.5, (j & 1) == 1) * select(1.0, 0.5, (k & 1) == 1);
    let m = u32((I * (CY + 1) + J) * (CZ + 1) + K) * 3u;
    s += wgt * vec3<f32>(FC[m] * CV[m], FC[m + 1u] * CV[m + 1u], FC[m + 2u] * CV[m + 2u]);
  } } }
  let o = t * 3u;
  FV[o] += FF[o] * s.x; FV[o + 1u] += FF[o + 1u] * s.y; FV[o + 2u] += FF[o + 2u] * s.z;
}`;
}

export class Hex8GalerkinSolver extends Hex8Solver {
  constructor(device, nx, ny, nz, opts = {}) {
    super(device, nx, ny, nz, opts);
    this.nu1 = opts.nu1 ?? 2;
    this.coarseSweeps = opts.coarseSweeps ?? 60;
    const maxLevels = opts.maxLevels ?? 6;
    const d = device;
    const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    const mk = (n) => d.createBuffer({ size: 4 * Math.max(n, 4), usage: SB });
    const mod = (code) => d.createShaderModule({ code });
    const pipe = (m, ep) => d.createComputePipeline({ layout: "auto", compute: { module: m, entryPoint: ep } });
    const tb = galerkinTables(opts.nu ?? 0.3);
    this.GSUB = mk(tb.GSUB.length); d.queue.writeBuffer(this.GSUB, 0, tb.GSUB);
    this.PSUB = mk(tb.PSUB.length); d.queue.writeBuffer(this.PSUB, 0, tb.PSUB);
    this.KEf = mk(576); d.queue.writeBuffer(this.KEf, 0, tb.KEf);
    // level 0 (matrix-free, L1 diagonal from elements)
    const L0 = { dims: [nx, ny, nz], nn: this.nn, ndof: this.ndof, free: this.free, b: mk(this.ndof), x: mk(this.ndof), q: mk(this.ndof), r: mk(this.ndof), dinv: mk(this.ndof) };
    L0.pDiag = pipe(mod(diagWGSL(nx, ny, nz, true)), "main");
    const v0 = mod(vecWGSL2(this.ndof));
    L0.pJac0 = pipe(v0, "jac0"); L0.pJac = pipe(v0, "jac"); L0.pRes = pipe(v0, "resid");
    L0.gN = dispatch2D(this.nn, WG); L0.gD = dispatch2D(this.ndof, WG);
    this.levels = [L0];
    let [ax, ay, az] = [nx, ny, nz];
    while (this.levels.length < maxLevels && ax % 2 === 0 && ay % 2 === 0 && az % 2 === 0 && Math.min(ax, ay, az) >= 4) {
      const [cx, cy, cz] = [ax / 2, ay / 2, az / 2];
      const nn = (cx + 1) * (cy + 1) * (cz + 1), ndof = 3 * nn;
      const L = { dims: [cx, cy, cz], nn, ndof, free: mk(ndof), b: mk(ndof), x: mk(ndof), q: mk(ndof), r: mk(ndof), dinv: mk(ndof), ST: [mk(81 * nn), mk(81 * nn), mk(81 * nn)] };
      const prev = this.levels[this.levels.length - 1];
      L.pGal = this.levels.length === 1 ? pipe(mod(galF2C(cx, cy, cz)), "main") : pipe(mod(galC2C(cx, cy, cz)), "main");
      const sm = mod(stencilWGSL(cx, cy, cz));
      L.pApply = pipe(sm, "apply"); L.pL1 = pipe(sm, "l1diag");
      const vm = mod(vecWGSL2(ndof));
      L.pJac0 = pipe(vm, "jac0"); L.pJac = pipe(vm, "jac"); L.pRes = pipe(vm, "resid");
      const tm = mod(transferWGSL(cx, cy, cz));
      prev.pRestr = pipe(tm, "restr"); prev.pProl = pipe(tm, "prolong");
      L.gN = dispatch2D(nn, WG); L.gD = dispatch2D(ndof, WG); L.gS = dispatch2D(27 * nn, WG);
      this.levels.push(L);
      [ax, ay, az] = [cx, cy, cz];
    }
    this.stencilBytes = this.levels.slice(1).reduce((s, L) => s + 243 * 4 * L.nn, 0);
  }

  encodeSetup(enc) {
    const Ls = this.levels, L0 = Ls[0];
    this.pass(enc, L0.pDiag, [this.keBuf, this.E, this.free, L0.dinv], L0.gN);
    for (let l = 1; l < Ls.length; l++) {
      const L = Ls[l], P = Ls[l - 1];
      if (l === 1) this.pass(enc, L.pGal, [this.E, this.free, this.GSUB, this.PSUB, this.KEf, ...L.ST], L.gS);
      else this.pass(enc, L.pGal, [...P.ST, P.free, ...L.ST], L.gS);
      this.pass(enc, L.pL1, [[0, L.ST[0]], [1, L.ST[1]], [2, L.ST[2]], [4, L.dinv], [5, L.free]], L.gN);
    }
  }

  applyL(enc, l, x, y) {
    const L = this.levels[l];
    if (l === 0) this.pass(enc, this.pMat, [this.keBuf, this.E, this.free, x, y], L.gN);
    else this.pass(enc, L.pApply, [[0, L.ST[0]], [1, L.ST[1]], [2, L.ST[2]], [3, x], [4, y], [5, L.free]], L.gN);
  }

  encodeV(enc, l) {
    const Ls = this.levels, L = Ls[l];
    const coarsest = l === Ls.length - 1;
    const sweeps = coarsest ? this.coarseSweeps : this.nu1;
    const jac = (first) => {
      if (first) this.pass(enc, L.pJac0, [[1, L.x], [2, L.b], [4, L.dinv]], L.gD);
      else { this.applyL(enc, l, L.x, L.q); this.pass(enc, L.pJac, [[1, L.x], [2, L.b], [3, L.q], [4, L.dinv]], L.gD); }
    };
    for (let s = 0; s < sweeps; s++) jac(s === 0);
    if (coarsest) return;
    const C = Ls[l + 1];
    this.applyL(enc, l, L.x, L.q);
    this.pass(enc, L.pRes, [[1, L.r], [2, L.b], [3, L.q], [4, L.free]], L.gD);
    this.pass(enc, L.pRestr, [[0, L.r], [1, C.b], [2, L.free], [3, C.free]], C.gN);
    this.encodeV(enc, l + 1);
    this.pass(enc, L.pProl, [[0, L.x], [1, C.x], [2, L.free], [3, C.free]], L.gN);
    for (let s = 0; s < this.nu1; s++) jac(false);
  }

  async solve({ tol = 1e-6, maxit = 500, check = 5, warm = false } = {}) {
    const d = this.device, L0 = this.levels[0];
    const prec = (enc) => {
      enc.copyBufferToBuffer(this.r, 0, L0.b, 0, 4 * this.ndof);
      this.encodeV(enc, 0);
      enc.copyBufferToBuffer(L0.x, 0, this.z, 0, 4 * this.ndof);
    };
    let enc = d.createCommandEncoder();
    this.encodeSetup(enc);
    // setup in its own submission: on slow integrated GPUs a long command buffer can hit the OS watchdog
    d.queue.submit([enc.finish()]);
    enc = d.createCommandEncoder();
    if (warm) {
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
    this.dot(enc, this.r, this.r, 3);
    d.queue.submit([enc.finish()]);
    const s0 = await this.readScalars();
    const bb = s0[4];
    let it = 0, rr = s0[3];
    while (it < maxit && rr > tol * tol * bb) {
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
    }
    return { iters: it, relres: Math.sqrt(rr / bb), levels: this.levels.map((l) => l.dims.join("x")) };
  }
}
