// Usage: node test/pesos.mjs <file> : CG iterations and time for several smoother weights, on the same five fields
import { create, globals } from 'webgpu';
import fs from 'node:fs';
import { parseTopVoxel, topVoxelProblem } from '../src/topvoxel.js';
import { BandSimp, chebyshev } from '../src/band.js';
Object.assign(globalThis, globals);
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter();
const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
let bad = 0; device.addEventListener?.('uncapturederror', (e) => { if (!bad++) { console.error('GPU', e.error.message.slice(0, 600)); process.exit(3); } });
const p = topVoxelProblem(parseTopVoxel(fs.readFileSync(process.argv[2], 'utf8')), { v0Active: +(process.argv[3] || .4) });
const ref = new BandSimp(device, p, { check: 5 }), fields = []; for (let i = 0; i < 25; i++) { if ([1, 4, 9, 16, 24].includes(i)) fields.push(await ref.readX('x')); await ref.step({ tol: 1e-2 }); } ref.destroy();
console.log(process.argv[2].split('/').pop());
const C = chebyshev, V = {
  'v1: jacobi 2, coarse 60': { fine: [1, 1], coarsest: Array(60).fill(1) },
  '1.5': { fine: [1.5] }, '1.7': { fine: [1.7] }, '1.85': { fine: [1.85] },
  '1.7, mid 2': { fine: [1.7], mid: C(2, .15, .8) }, '1.7, mid 3': { fine: [1.7], mid: C(3, .1, .9) },
  '1.7, coarsest 8': { fine: [1.7], coarsest: C(8, .02, 1) }, '1.7, coarsest 30': { fine: [1.7], coarsest: C(30, .003, 1) } };
for (const [name, o] of Object.entries(V)) {
  const s = new BandSimp(device, p, { check: 1, ...o }), it = []; let ms = 0;
  for (const x of fields) { s.setX(x); s.iter = 0; s.batch((c) => s.run(c, s.k.filt, [[0, s.cases[0].prm], [1, s.T], [2, s.x], [3, s.Hs], [4, s.xPhys], [5, s.E]], s.part)); await device.queue.onSubmittedWorkDone(); const t = performance.now(); const r = await s.solve({ tol: 1e-3, maxit: 150 }); ms += performance.now() - t; it.push(r.relres > 1e-3 || !(r.relres >= 0) ? '>' + r.iters : r.iters); }
  console.log(name.padEnd(22), 'iterations', it.join(' ').padEnd(22), (ms / 5).toFixed(0), 'ms per solve'); s.destroy();
}
process.exit(0);
