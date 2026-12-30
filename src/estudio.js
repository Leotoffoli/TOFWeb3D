// Interactive use of the optimizer: a design is found on coarse grids first and refined on the target grid.
// The optimizers of the last part are kept, so a new load, support or amount of material restarts from the
// current design within a few steps.

import { BandSimp } from "./band.js";
import { check } from "./check.js";
import { coarsenProblem, prolongDensity, prolongDisplacement } from "./multires.js";

// Problems from the target grid (first) to the coarsest grid that still represents the part. One coarse grid is the
// rule: on the 27 test parts a second one saved little time and cost more stiffness.
// limit: largest share of the part that a coarser grid may misrepresent; small: fewest voxels of a grid.
export function ladder(prob, { most = prob.nAct > 1e6 ? 2 : 1, limit = 0.25, small = 1500 } = {}) {
  const ps = [prob];
  while (ps.length <= most) {
    const p = ps[ps.length - 1]; if (p.nAct < 8 * small) break;
    const c = coarsenProblem(p); if (!(c.mismatch <= limit) || c.nFree < small / 2) break;
    ps.push(c);
  }
  return ps;
}

// Tolerance of the solver: loose while the layout forms, `end` in the last steps.
const easing = (i, n, loose, end) => (i >= n - 5 ? end : loose);

// Source and entry point of every program of an optimizer on a grid, listed without a device.
class Listing extends BandSimp { load() {} }
export function programs(nx, ny, nz, simp) {
  const list = [];
  new Listing({ createBuffer: () => ({}), queue: { writeBuffer() {} }, createShaderModule: ({ code }) => ({ code }),
    createComputePipeline: ({ compute: { module, entryPoint } }) => { list.push([module.code, entryPoint]); return {}; } }, { nx, ny, nz, nel: nx * ny * nz }, simp);
  return list;
}

export class Studio {
  constructor(device, { simp = {}, grids = {} } = {}) { Object.assign(this, { device, simp, grids, kept: new Map(), warmed: new Map() }); }

  // Compiles the programs of a grid, and of the grid with half its resolution, without holding the page. The first
  // design on a slow device then does not wait for them.
  async warm(nx, ny, nz, { coarse = true } = {}) {
    for (const s of coarse ? [2, 1] : [1]) {
      const n = [nx / s, ny / s, nz / s], key = n.join("x"), mods = new Map();
      if (!this.warmed.has(key)) this.warmed.set(key, Promise.all(programs(...n, this.simp).map(([code, entryPoint]) => {
        if (!mods.has(code)) mods.set(code, this.device.createShaderModule({ code }));
        return this.device.createComputePipelineAsync({ layout: "auto", compute: { module: mods.get(code), entryPoint } });
      })));
      await this.warmed.get(key);
    }
  }

  // optimizer of a grid; the design of the previous problem on the same grid is reused if keep is given
  async at(level, prob, keep) {
    const key = [prob.nx, prob.ny, prob.nz].join("x"), old = this.kept.get(level);
    if (old?.key === key) { if (keep) await old.opt.reload(prob, keep); else old.opt.load(prob); return old.opt; }
    old?.opt.destroy(); const opt = new BandSimp(this.device, prob, this.simp); this.kept.set(level, { key, opt }); return opt;
  }

  // coarse, fine: design steps on each kind of grid; most: largest number of coarse grids (0: target grid only). keep (0 to 1): share of the current design used as the starting point, 0 for a new one.
  // stale(): true when a newer request exists; hold(): true while finer grids must wait (a mark being dragged).
  // Returns null if the design was replaced by a newer request.
  async design(prob, { coarse = 40, fine = 30, most, tol = 1e-3, maxit = 300, keep = 0, least = 4, onStep = () => {}, stale = () => false, hold = () => false } = {}) {
    const ps = ladder(prob, most === undefined ? this.grids : { ...this.grids, most }), hist = []; let x = null, us = null, opt, last, misses = 0, cg = 0, k = 0;
    const total = coarse * (ps.length - 1) + fine;
    for (let l = ps.length - 1; l >= 0; l--) {
      const top = l === ps.length - 1, n = l ? coarse : fine;
      opt = await this.at(l, ps[l], top ? keep : 0);
      if (x) { opt.setX(prolongDensity(ps[l + 1], x, ps[l])); opt.setU(us.map((u) => prolongDisplacement(ps[l + 1], u, ps[l]))); }
      const trims = !l && ps.length > 1 && n >= 12;             // empty voxels sit out while the design settles
      for (let i = 0; i < n; i++) {
        if (stale() && (!top || i >= least)) return null;
        if (trims && i >= 1 && i < n - 4 && (i - 1) % 5 === 0) await opt.trim(); else if (trims && i === n - 4) opt.wakeAll();
        const t = l ? 3e-2 : easing(i, n, 3e-2, tol); last = await opt.step({ tol: t, maxit });
        if (!(last.c > 0 && Number.isFinite(last.relres) && Number.isFinite(last.change))) throw new Error("nan");
        cg += last.cg; if (last.relres > t) misses++;
        hist.push(last.c / 2 ** l);                              // same scale on every grid
        await onStep({ k: ++k, total, level: l, prob: ps[l], opt, ...last });
      }
      while (l && hold()) { if (stale()) return null; await new Promise((r) => setTimeout(r, 30)); }
      if (l) { x = await opt.readX("x"); us = await opt.readU(); }
    }
    this.last = { prob, opt, hist, misses, cg, ...last }; return this.last;
  }

  // more steps on the target grid
  async refine(n, { tol = 1e-3, maxit = 300, onStep = () => {}, stale = () => false } = {}) {
    const s = this.last, { opt, prob } = s;
    for (let i = 0; i < n; i++) {
      if (stale()) return null;
      const r = await opt.step({ tol, maxit }); if (!(r.c > 0 && Number.isFinite(r.change))) throw new Error("nan");
      s.hist.push(r.c); s.cg += r.cg; if (r.relres > tol) s.misses++; Object.assign(s, r);
      await onStep({ k: i + 1, total: n, level: 0, prob, opt, ...r });
    }
    return s;
  }

  // stiffness of a design of zeros and ones as a share of the stiffness of the solid part, for the same loads, and its checked compliance
  async stiffness(occ, stale = () => false) {
    const { opt, prob } = this.last, full = await opt.analyse(Float32Array.from(prob.type, (t) => +!!t)); if (stale()) return null;
    const own = await opt.analyse(Float32Array.from(occ, (o, e) => +(!!o && !!prob.type[e])));
    if (stale()) return null; const checked = await check(opt, { rest: () => new Promise((r) => setTimeout(r)) }); return { share: full.c / checked.compliance, solid: full, design: own, checked };
  }
  destroy() { for (const { opt } of this.kept.values()) opt.destroy(); this.kept.clear(); this.last = null; }
}
