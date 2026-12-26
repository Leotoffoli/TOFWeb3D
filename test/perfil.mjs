// Usage: node test/perfil.mjs <file> : cost of the parts of one design step (wall time with the queue drained)
import { create, globals } from 'webgpu';
import fs from 'node:fs';
import { parseTopVoxel, topVoxelProblem } from '../src/topvoxel.js';
import { BandSimp } from '../src/band.js';
Object.assign(globalThis, globals);
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter();
const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
const p = topVoxelProblem(parseTopVoxel(fs.readFileSync(process.argv[2], 'utf8')), {}), o = new BandSimp(device, p), Ls = o.levels, k = o.k;
for (let i = 0; i < 3; i++) await o.step({ tol: 1e-2 });
const time = async (name, n, f, whole = false) => {
  const go = (n) => { if (whole) for (let i = 0; i < n; i++) f(); else o.batch((c) => { for (let i = 0; i < n; i++) f(c); }); };
  go(1); await device.queue.onSubmittedWorkDone(); const t = performance.now(); go(n); await device.queue.onSubmittedWorkDone();
  console.log(name.padEnd(30), ((performance.now() - t) / n).toFixed(3), 'ms');
};
console.log(`${p.nx}x${p.ny}x${p.nz} active ${p.nAct} of ${p.nel}; nodes per level ${Ls.map((L) => `${L.n}/${L.nn}`).join('  ')}`);
await time('coarse stencils, all', 5, () => o.setup(), true);
for (let l = 1; l < Ls.length; l++) { const L = Ls[l], P = Ls[l - 1]; await time(`  stencil of level ${l}`, 5, (c) => l === 1 ? o.run(c, L.kGal, [[0, o.E], [1, o.free], [2, o.tab], [5, L.ST[0]], [6, L.ST[1]], [7, L.ST[2]]], L, 27) : o.run(c, L.kGal, [[0, P.ST[0]], [1, P.ST[1]], [2, P.ST[2]], [3, P.free], [4, L.ST[0]], [5, L.ST[1]], [6, L.ST[2]]], L, 27)); }
await time('CG product K p', 40, (c) => o.run(c, k.apply, [[0, o.ke], [1, o.E], [2, o.p], [3, o.q], [5, o.free]], Ls[0]));
for (let l = 0; l < Ls.length; l++) { await time(`smoother, level ${l}`, 40, (c) => o.op(c, Ls[l], Ls[l].kSm, Ls[l].x, Ls[l].y)); }
await time('restriction 0-1', 40, (c) => o.run(c, Ls[0].kDown, [[0, Ls[0].r], [1, Ls[1].b], [2, Ls[0].free], [3, Ls[1].free]], Ls[1]));
await time('prolongation 1-0', 40, (c) => o.run(c, Ls[0].kUp, [[0, Ls[0].x], [1, Ls[1].x], [2, Ls[0].free], [3, Ls[1].free]], Ls[0]));
for (let l = 0; l < Ls.length; l++) await time(`V-cycle from level ${l}`, 10, (c) => o.cycle(c, l));
await time('dot product', 40, (c) => o.dot(c, o.r, o.p, 6));
await time('update of x and r', 40, (c) => o.run(c, k.xr, [[0, o.S], [1, o.cases[0].x], [2, o.r], [3, o.p], [4, o.q]], Ls[0]));
await time('filter and modulus', 20, (c) => o.run(c, k.filt, [[0, o.cases[0].prm], [1, o.T], [2, o.x], [3, o.Hs], [4, o.xPhys], [5, o.E]], o.part));
const t = performance.now(); for (let i = 0; i < 5; i++) await o.scalars(); console.log('read of the scalars'.padEnd(30), ((performance.now() - t) / 5).toFixed(3), 'ms');
process.exit(0);
