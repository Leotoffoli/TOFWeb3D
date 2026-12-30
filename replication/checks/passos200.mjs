// Single-grid runs carried to 200 design steps: the loop of test/series.mjs, with the binary designs of steps 60 and 200.
// Usage: node passos200.mjs <out dir> <part.TopVoxel>...
import { create, globals } from 'webgpu'; import fs from 'node:fs'; import path from 'node:path'; import { parseTopVoxel, topVoxelProblem, designTopVoxel } from '../../src/topvoxel.js'; import { BandSimp } from '../../src/band.js';
Object.assign(globalThis, globals); const [out, ...files] = process.argv.slice(2); fs.mkdirSync(out + '/d', { recursive: true });
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter({ powerPreference: 'high-performance' }), device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
let fail = null; device.addEventListener('uncapturederror', (e) => { fail ??= e.error.message; });
for (const file of files) {
  const part = path.basename(file), id = part.replace(/^thingi_|\.TopVoxel$/g, ''); if (fs.existsSync(`${out}/${id}.json`)) continue;
  const text = fs.readFileSync(file, 'utf8'), prob = topVoxelProblem(parseTopVoxel(text), { v0Active: .4 }), opt = new BandSimp(device, prob, { emin: 1e-4 }), hist = [], t = performance.now(); let s60;
  for (let k = 1; k <= 200; k++) {
    const r = await opt.step({ tol: 1e-3, maxit: 300 }); if (fail || !Number.isFinite(r.c)) throw Error(`${id} step ${k}: ${fail ?? r.c}`); hist.push([r.c, r.change, r.cg, r.relres]);
    if (k === 60 || k === 200) { fs.writeFileSync(`${out}/d/${id}_${k}.TopVoxel`, designTopVoxel(text, prob, await opt.readX('xPhys'))); if (k === 60) s60 = (performance.now() - t) / 1000; }
  }
  const seconds = (performance.now() - t) / 1000; fs.writeFileSync(`${out}/${id}.json`, JSON.stringify({ part, when: new Date().toISOString(), nAct: prob.nAct, s60, seconds, misses: hist.filter((h) => h[3] > 1e-3).length, columns: ['c', 'change', 'cg', 'relres'], hist, runtime: 'Node.js ' + process.version }));
  console.log(id, seconds.toFixed(1) + ' s', 'c60', hist[59][0], 'c200', hist[199][0], 'dx200', hist[199][1], 'misses', hist.filter((h) => h[3] > 1e-3).length); opt.destroy();
}
process.exit(0);
