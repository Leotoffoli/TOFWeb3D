// Usage: node test/compara.mjs <variant[,variant]> <file[:volume]> ...
// Every final density field is judged in the same way: the k densest voxels are kept and the binary
// design is analysed once on the target grid (E = 1 or 1e-4, tolerance 1e-4).
import { create, globals } from 'webgpu';
import fs from 'node:fs';
import { parseTopVoxel, topVoxelProblem } from '../src/topvoxel.js';
import { MultiresSimp, coarsenProblem } from '../src/multires.js';
import { SimpGPU } from '../src/simp.js';
Object.assign(globalThis, globals);
const R = Math.sqrt(3), loose = (a, b) => (i, n) => i < n * .7 ? a : b;
const L = (level, steps, tol, more = {}) => ({ level, steps, tol, ...more });
export const VARIANTS = {
  v1: [L(0, 60, 1e-3)], v1_200: [L(0, 200, 1e-3)],                       // solver of the paper
  band: [L(0, 60, 1e-3)],                                                // same steps, new solver
  mr2: [L(1, 40, 1e-2), L(0, 20, loose(1e-2, 1e-3))],
  mr3: [L(2, 40, 1e-2), L(1, 20, 1e-2), L(0, 15, loose(1e-2, 1e-3))],
  mr3t: [L(2, 40, 1e-2), L(1, 20, 1e-2), L(0, 15, loose(1e-2, 1e-3), { trim: [1, 4, 13] })],
  mr3l: [L(2, 40, 1e-1), L(1, 20, 5e-2), L(0, 15, loose(5e-2, 1e-3))],
  mr2l: [L(1, 60, 3e-2), L(0, 20, loose(3e-2, 1e-3), { trim: [1, 5, 16] })],
  mr2m: [L(1, 40, 3e-2), L(0, 30, loose(3e-2, 1e-3))],
  bandl: [L(0, 60, loose(3e-2, 1e-3))],
};
const V1 = class extends SimpGPU { constructor(d, p, o) { super(d, p, { check: 5, ...o }); } };
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter();
const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
device.addEventListener?.('uncapturederror', (e) => { console.error('GPU', e.error.message); process.exit(3); });

export async function judge(prob, xPhys) {
  const free = []; for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 1) free.push(e);
  free.sort((a, b) => (xPhys[b] - xPhys[a]) || (a - b));
  const k = Math.round(prob.vfFree * prob.nFree), E = new Float32Array(prob.nel), occ = new Uint8Array(prob.nel);
  for (let e = 0; e < prob.nel; e++) if (prob.type[e]) { E[e] = prob.type[e] === 2 ? 1 : 1e-4; occ[e] = prob.type[e] === 2 ? 1 : 0; }
  for (let i = 0; i < k; i++) { E[free[i]] = 1; occ[free[i]] = 1; }
  const s = new SimpGPU(device, prob); s.sol.setE(E);
  const r = await s.sol.solve({ tol: 1e-4, maxit: 600, check: 10 }), c = await s.sol.compliance(); s.destroy();   // always the solver of the paper
  return { c, cg: r.iters, relres: r.relres, occ };
}
const jac = (a, b) => { let i = 0, u = 0; for (let e = 0; e < a.length; e++) { i += a[e] & b[e]; u += a[e] | b[e]; } return i / u; };

const [vs, ...files] = process.argv.slice(2), log = [];
for (const spec of files) {
  const [file, vf] = spec.split(':'), prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(file, 'utf8')), { v0Active: +(vf || .4) });
  const name = file.split('/').pop().replace('.TopVoxel', ''), ref = `out/ref_${name}.occ`;
  const c1 = coarsenProblem(prob), c2 = coarsenProblem(c1), mis = [c1.mismatch, c2.mismatch];
  console.log(`\n${name}  ${prob.nx}x${prob.ny}x${prob.nz}  active ${prob.nAct}  misrepresented ${mis.map((v) => v.toFixed(2)).join(' ')}`);
  for (const v of vs.split(',')) {
    const t0 = performance.now(), m = new MultiresSimp(device, prob, { stages: VARIANTS[v], ...(v.startsWith('v1') ? { Optimizer: V1 } : {}) }), t1 = performance.now(), by = {}; let last, cg = 0, tp = t1;
    const opt = await m.run((r) => { last = r; cg += r.cg; const t = performance.now(); by[r.level] = (by[r.level] ?? 0) + (t - tp) / 1000; tp = t; });
    const total = (performance.now() - t0) / 1000, x = await opt.readX('xPhys'); opt.destroy();
    const j = await judge(prob, x);
    if (v === 'v1') fs.writeFileSync(ref, j.occ);
    const J = fs.existsSync(ref) ? jac(j.occ, new Uint8Array(fs.readFileSync(ref))) : NaN;
    log.push({ name, v, nAct: prob.nAct, mis, total, by, cg, c: last.c, change: last.change, relres: last.relres, binary: j.c, judgeRes: j.relres, overlapV1: J });
    console.log(`${v.padEnd(8)} ${total.toFixed(1).padStart(6)} s  [${Object.entries(by).reverse().map(([l, s]) => `n${l}: ${s.toFixed(1)}`).join('  ')}]  cg ${cg}  C ${last.c.toPrecision(5)}  dx ${last.change.toFixed(3)}  res ${last.relres.toExponential(1)}  binary ${j.c.toPrecision(5)}  overlap ${J.toFixed(3)}`);
  }
}
fs.appendFileSync('out/compara.jsonl', log.map((l) => JSON.stringify(l)).join('\n') + '\n');
process.exit(0);
