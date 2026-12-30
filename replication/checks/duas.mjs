// The two-grid schedule taken apart: coarse start, looser tolerance and removal of empty voxels switched separately.
// Usage: node duas.mjs <out dir> <variant> <part.TopVoxel>...   variant: letters c (coarse start), l (looser tolerance), t (removal)
// With c: 40 coarse and 30 fine steps; without c: 60 fine steps. "clt" is the schedule of the page and "o" the single-grid run.
import { create, globals } from 'webgpu'; import fs from 'node:fs'; import { parseTopVoxel, topVoxelProblem, designTopVoxel } from '../../src/topvoxel.js'; import { BandSimp } from '../../src/band.js'; import { coarsenProblem, prolongDensity, prolongDisplacement } from '../../src/multires.js';
Object.assign(globalThis, globals); const [dir, v, ...files] = process.argv.slice(2), C = v.includes('c'), Ls = v.includes('l'), T = v.includes('t'); fs.mkdirSync(dir, { recursive: true });
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter({ powerPreference: 'high-performance' }), device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
device.addEventListener('uncapturederror', (e) => { console.error(e.error.message); process.exit(3); });
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8'), prob = topVoxelProblem(parseTopVoxel(text), { v0Active: .4 }), key = file.split('/').pop().replace('.TopVoxel', ''), hist = []; let opt = new BandSimp(device, prob, {}), misses = 0;
  if (C) {
    const p = coarsenProblem(prob), o = new BandSimp(device, p, {}); for (let i = 0; i < 40; i++) { const t = Ls ? 3e-2 : 1e-3, r = await o.step({ tol: t, maxit: 300 }); if (r.relres > t) misses++; }
    const x = await o.readX('x'), us = await o.readU(); opt.setX(prolongDensity(p, x, prob)); opt.setU(us.map((u) => prolongDisplacement(p, u, prob))); o.destroy();
  }
  const n = C ? 30 : 60; let r;
  for (let i = 0; i < n; i++) { if (T && i >= 1 && i < n - 4 && (i - 1) % 5 === 0) await opt.trim(); else if (T && i === n - 4) opt.wakeAll(); const t = Ls && i < n - 5 ? 3e-2 : 1e-3; r = await opt.step({ tol: t, maxit: 300 }); if (r.relres > t) misses++; hist.push([r.c, r.change, r.cg]); }
  fs.writeFileSync(`${dir}/${key}__${v}.TopVoxel`, designTopVoxel(text, prob, await opt.readX('xPhys'))); fs.writeFileSync(`${dir}/${key}__${v}.json`, JSON.stringify({ c: r.c, change: r.change, misses, hist })); console.log(key, v, r.c, r.change.toFixed(3), 'cg', hist.reduce((s, h) => s + h[2], 0), 'falhas', misses); opt.destroy();
}
process.exit(0);
