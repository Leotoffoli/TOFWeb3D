// Coarse-to-fine optimization: the layout is found on grids with voxels two or four times larger and
// then refined on the target grid. A coarse problem keeps the resultant of the loads and the region
// covered by the supports; the density and the displacement are carried to the next grid.

import { BandSimp } from "./band.js";

const up = (n, pad) => Math.max(pad, Math.ceil(n / pad) * pad);

// Problem on voxels twice as large (same internal layout as topVoxelProblem).
export function coarsenProblem(p, { pad = 16 } = {}) {
  const hx = Math.ceil(p.nx / 2), hy = Math.ceil(p.ny / 2), hz = Math.ceil(p.nz / 2);
  const nx = up(hx, pad), ny = up(hy, pad), nz = up(hz, pad), nel = nx * ny * nz;
  const nAll = new Uint8Array(nel), nPasC = new Uint8Array(nel);
  for (let x = 0, e = 0; x < p.nx; x++) for (let y = 0; y < p.ny; y++) for (let z = 0; z < p.nz; z++, e++) {
    const t = p.type[e]; if (!t) continue;
    const c = ((x >> 1) * ny + (y >> 1)) * nz + (z >> 1);
    nAll[c]++; if (t === 2) nPasC[c]++;
  }
  // a coarse voxel exists if at least half of it is part; it is passive if at least half of it is passive
  const type = new Uint8Array(nel);
  for (let c = 0; c < nel; c++) type[c] = nAll[c] < 4 ? 0 : nPasC[c] >= 4 ? 2 : 1;
  const nn = (nx + 1) * (ny + 1) * (nz + 1), fixed = new Uint8Array(3 * nn);
  const from = p.cases ?? [{ f: p.f, w: 1 }], cases = from.map(({ w }) => ({ f: new Float32Array(3 * nn), w }));
  const live = new Uint8Array(nn);                       // nodes that touch a coarse voxel
  const nd = (x, y, z) => (x * (ny + 1) + y) * (nz + 1) + z;
  const touch = (type) => {
    live.fill(0);
    for (let x = 0, c = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++, c++) if (type[c])
      for (let k = 0; k < 8; k++) live[nd(x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2))] = 1;
  };
  // keep the fine voxels that carry a support or a load, even where the coarse voxel is mostly empty
  const NY = p.ny + 1, NZ = p.nz + 1, marked = new Uint8Array(p.nn ?? (p.nx + 1) * NY * NZ);
  for (const { f } of [...from, { f: p.fixed }]) for (let i = 0; i < f.length; i++) if (f[i]) marked[(i / 3) | 0] = 1;
  for (let x = 0, e = 0; x < p.nx; x++) for (let y = 0; y < p.ny; y++) for (let z = 0; z < p.nz; z++, e++) {
    if (!p.type[e]) continue;
    const c = ((x >> 1) * ny + (y >> 1)) * nz + (z >> 1); if (type[c]) continue;
    for (let k = 0; k < 8; k++) if (marked[((x + (k & 1)) * NY + y + ((k >> 1) & 1)) * NZ + z + (k >> 2)]) { type[c] = p.type[e]; break; }
  }
  touch(type);
  for (let x = 0, n = 0; x <= p.nx; x++) for (let y = 0; y <= p.ny; y++) for (let z = 0; z <= p.nz; z++, n++) {
    if (!marked[n]) continue;
    // corners of the coarse voxel around the fine node, with their trilinear weights
    const nb = []; let sum = 0;
    for (let i = x >> 1; i <= (x + 1) >> 1; i++) for (let j = y >> 1; j <= (y + 1) >> 1; j++) for (let k = z >> 1; k <= (z + 1) >> 1; k++) {
      const m = nd(i, j, k); if (live[m]) { nb.push(m); sum++; }
    }
    for (const m of nb) for (let c = 0; c < 3; c++) {
      from.forEach(({ f }, i) => { cases[i].f[3 * m + c] += f[3 * n + c] / sum; });
      if (p.fixed[3 * n + c]) fixed[3 * m + c] = 1;
    }
  }
  // share of the part that the larger voxels misrepresent: high for walls thinner than two coarse voxels
  let off = 0; for (let c = 0; c < nel; c++) off += type[c] ? 8 - nAll[c] : nAll[c];
  let nAct = 0, nPas = 0;
  for (let c = 0; c < nel; c++) { if (type[c]) nAct++; if (type[c] === 2) nPas++; }
  const nFree = nAct - nPas, share = (p.vfFree * p.nFree + p.nPas) / p.nAct;   // same share of the whole part
  const vfFree = Math.min(0.98, Math.max(0.02, (share * nAct - nPas) / nFree));
  return { nx, ny, nz, nel, nn, type, fixed, f: cases[0].f, cases, nAct, nPas, nFree, vfFree, mismatch: off / p.nAct, parent: p };
}

// Density of the coarse design on the fine grid: trilinear between voxel centres, over existing voxels.
export function prolongDensity(c, xc, p) {
  const x = new Float32Array(p.nel);
  for (let i = 0, e = 0; i < p.nx; i++) for (let j = 0; j < p.ny; j++) for (let k = 0; k < p.nz; k++, e++) {
    const t = p.type[e]; if (!t) continue; if (t === 2) { x[e] = 1; continue; }
    const I = i >> 1, J = j >> 1, K = k >> 1, di = i & 1 ? 1 : -1, dj = j & 1 ? 1 : -1, dk = k & 1 ? 1 : -1;
    let s = 0, w = 0;
    for (let a = 0; a < 8; a++) {
      const X = I + (a & 1 ? di : 0), Y = J + (a & 2 ? dj : 0), Z = K + (a & 4 ? dk : 0);
      if (X < 0 || Y < 0 || Z < 0 || X >= c.nx || Y >= c.ny || Z >= c.nz) continue;
      const m = (X * c.ny + Y) * c.nz + Z; if (!c.type[m]) continue;
      const q = (a & 1 ? .25 : .75) * (a & 2 ? .25 : .75) * (a & 4 ? .25 : .75); s += q * xc[m]; w += q;
    }
    x[e] = w ? s / w : p.vfFree;
  }
  return x;
}

// Displacement on the fine grid. With unit voxels on both grids the stiffness of a voxel grows with its
// size, so the coarse solution is divided by two.
export function prolongDisplacement(c, uc, p) {
  const u = new Float32Array(3 * (p.nx + 1) * (p.ny + 1) * (p.nz + 1)), CY = c.ny + 1, CZ = c.nz + 1;
  for (let x = 0, n = 0; x <= p.nx; x++) for (let y = 0; y <= p.ny; y++) for (let z = 0; z <= p.nz; z++, n++) {
    const a = x >> 1, b = y >> 1, d = z >> 1, A = (x + 1) >> 1, B = (y + 1) >> 1, D = (z + 1) >> 1;
    for (let q = 0; q < 3; q++) {
      let s = 0;
      for (const i of [a, A]) for (const j of [b, B]) for (const k of [d, D]) s += uc[3 * ((i * CY + j) * CZ + k) + q];
      u[3 * n + q] = p.fixed[3 * n + q] ? 0 : s / 16;
    }
  }
  return u;
}

// Runs the stages from the coarsest grid to the target one.
// stages: [{ level, steps, tol, trim, ...options of the optimizer }], level 0 = target grid, 1 = voxels twice
// as large, ... trim = [first, every, last]: steps in which the empty voxels leave the analysis; after `last`
// the whole part is analysed again.
export class MultiresSimp {
  constructor(device, prob, { stages, simp = {}, Optimizer = BandSimp } = {}) {
    Object.assign(this, { device, simp, stages, Optimizer, probs: [prob], opt: null, level: null });
    const deepest = Math.max(...stages.map((s) => s.level));
    while (this.probs.length <= deepest) this.probs.push(coarsenProblem(this.probs[this.probs.length - 1]));
  }
  async enter(level, opts) {
    const p = this.probs, old = this.opt, next = new this.Optimizer(this.device, p[level], { ...this.simp, ...opts });
    if (old) {
      let x = await old.readX("x"), us = await old.readU();
      for (let l = this.level; l > level; l--) { x = prolongDensity(p[l], x, p[l - 1]); us = us.map((u) => prolongDisplacement(p[l], u, p[l - 1])); }
      next.setX(x); next.setU(us); old.destroy();
    }
    this.opt = next; this.level = level;
  }
  async run(onStep = () => {}) {
    let k = 0;
    for (const { level, steps, tol = 1e-3, maxit = 300, trim = null, ...opts } of this.stages) {
      if (this.level !== level) await this.enter(level, opts);
      for (let i = 0; i < steps; i++) {
        if (trim && i >= trim[0] && i < trim[2] && (i - trim[0]) % trim[1] === 0) await this.opt.trim();
        if (trim && i === trim[2]) this.opt.wakeAll();
        const r = await this.opt.step({ tol: typeof tol === "function" ? tol(i, steps) : tol, maxit });
        if (await onStep({ k: ++k, level, i, ...r }) === false) return this.opt;
      }
    }
    return this.opt;
  }
}
