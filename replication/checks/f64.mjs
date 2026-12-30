// Double-precision check of the WebGPU solver. The stiffness matrix of the unit hexahedron, the operator and the residual
// are evaluated here in 64 bits; the single-precision solver only proposes corrections, so the 64-bit residual certifies
// the result whatever the solver does. The convention of the shader modules is not used: K0 is integrated here.
const L = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
export function ke64(nu = .3) {
  const lam = nu / ((1 + nu) * (1 - 2 * nu)), mu = 1 / (2 * (1 + nu)), K = new Float64Array(576), g = [.5 - .5 / Math.sqrt(3), .5 + .5 / Math.sqrt(3)];
  const D = Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (_, j) => (i < 3 && j < 3 ? lam : 0) + (i === j ? (i < 3 ? 2 * mu : mu) : 0)));
  for (const a of g) for (const b of g) for (const c of g) {
    const B = Array.from({ length: 6 }, () => new Float64Array(24));
    L.forEach(([x, y, z], n) => { const fx = x ? a : 1 - a, fy = y ? b : 1 - b, fz = z ? c : 1 - c, d = [(x ? 1 : -1) * fy * fz, fx * (y ? 1 : -1) * fz, fx * fy * (z ? 1 : -1)];
      for (let i = 0; i < 3; i++) B[i][3 * n + i] = d[i]; B[3][3 * n] = d[1]; B[3][3 * n + 1] = d[0]; B[4][3 * n + 1] = d[2]; B[4][3 * n + 2] = d[1]; B[5][3 * n] = d[2]; B[5][3 * n + 2] = d[0]; });
    for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) { let s = 0; for (let p = 0; p < 6; p++) for (let q = 0; q < 6; q++) s += B[p][i] * D[p][q] * B[q][j]; K[24 * i + j] += s / 8; }
  }
  return K;
}
export class Op64 {
  constructor(prob, E, K = ke64()) {
    const { nx, ny, nz, nel, type, fixed } = prob, NY = ny + 1, NZ = nz + 1; let n = 0; for (let e = 0; e < nel; e++) if (type[e]) n++;
    this.K = K; this.n = n; this.ids = new Int32Array(n); this.base = new Int32Array(n); this.E = new Float64Array(n); this.ndof = fixed.length;
    this.off = L.map(([a, b, c]) => 3 * ((a * NY + b) * NZ + c)); this.free = new Uint8Array(this.ndof);
    for (let e = 0, i = 0; e < nel; e++) if (type[e]) { const z = e % nz, q = (e - z) / nz, y = q % ny, x = (q - y) / ny; this.ids[i] = e; this.base[i] = 3 * ((x * NY + y) * NZ + z); this.E[i++] = E[e]; }
    for (let i = 0; i < n; i++) for (const o of this.off) for (let c = 0; c < 3; c++) this.free[this.base[i] + o + c] = 1;
    for (let i = 0; i < this.ndof; i++) if (fixed[i]) this.free[i] = 0;
  }
  // y = K u on the free degrees of freedom; q (optional): energy of each element at unit modulus
  apply(u, q) {
    const { K, base, E, off, n, free } = this, y = new Float64Array(this.ndof), v = new Float64Array(24), w = new Float64Array(24);
    for (let e = 0; e < n; e++) {
      const b = base[e], Ee = E[e]; for (let a = 0; a < 8; a++) { const o = b + off[a]; v[3 * a] = u[o]; v[3 * a + 1] = u[o + 1]; v[3 * a + 2] = u[o + 2]; }
      let s = 0; for (let i = 0; i < 24; i++) { let t = 0; const k = 24 * i; for (let j = 0; j < 24; j++) t += K[k + j] * v[j]; w[i] = t; s += t * v[i]; } if (q) q[e] = s;
      for (let a = 0; a < 8; a++) { const o = b + off[a]; y[o] += Ee * w[3 * a]; y[o + 1] += Ee * w[3 * a + 1]; y[o + 2] += Ee * w[3 * a + 2]; }
    }
    for (let i = 0; i < y.length; i++) if (!free[i]) y[i] = 0; return y;
  }
}
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
// Solution in 64 bits by refinement: each correction is a single-precision solve with the 64-bit residual as the load.
export async function solve64(opt, op, f, u0, { tol = 1e-10, most = 60 } = {}) {
  const u = Float64Array.from(u0), b = Float64Array.from(f, (v, i) => op.free[i] ? v : 0), nb = Math.sqrt(dot(b, b)), cs = opt.cases[0], q = opt.device.queue, tr = []; let bad = 0;
  for (let i = 0; i < u.length; i++) if (!op.free[i]) u[i] = 0;
  for (let k = 0; k < most; k++) {
    const y = op.apply(u), r = y; for (let i = 0; i < r.length; i++) r[i] = b[i] - r[i];
    const nr = Math.sqrt(dot(r, r)); tr.push(nr / nb); if (nr / nb < tol) break;
    if (tr.length > 1 && tr.at(-1) > .9 * tr.at(-2) && ++bad > 3) break;
    q.writeBuffer(cs.f, 0, Float32Array.from(r, (v) => v / nr)); await opt.solve({ tol: 1e-3, maxit: 300 }); const [d] = await opt.readU();
    // step length that minimizes the energy of the error along the correction, in 64 bits
    const D = Float64Array.from(d), KD = op.apply(D), al = dot(D, r) / dot(D, KD); for (let i = 0; i < u.length; i++) u[i] += al * D[i];
  }
  q.writeBuffer(cs.f, 0, Float32Array.from(f)); return { u, trace: tr, relres: tr.at(-1), c: dot(b, u) };
}
