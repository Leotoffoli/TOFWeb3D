// Timed runs outside the browser, with the same records as web/series.js.
// Usage: node test/series.mjs <mode> <round> <out dir> <part.TopVoxel>...
//  mode: full (60 steps on the target grid), site (40 steps on the half-resolution grid, 30 on the target grid),
//        first (first version of the optimizer), or full with one change: direct, emin1e-3, emin1e-5, emin1e-6
// VF: volume fraction of the active voxels (default 0.40)
import { create, globals } from 'webgpu';
import fs from 'node:fs';
import path from 'node:path';
import { parseTopVoxel, topVoxelProblem } from '../src/topvoxel.js';
import { BandSimp } from '../src/band.js';
import { Studio } from '../src/estudio.js';
import { SimpGPU } from '../src/simp.js';
Object.assign(globalThis, globals);
const [mode, round, out, ...files] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter({ powerPreference: 'high-performance' });
const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
let fail = null, bytes = 0, largest = 0; device.addEventListener('uncapturederror', (e) => { fail ??= e.error.message; });
const buffer = device.createBuffer.bind(device); device.createBuffer = (d) => { if (!(d.usage & GPUBufferUsage.MAP_READ)) { bytes += d.size; largest = Math.max(largest, d.size); } return buffer(d); };
const shader = device.createShaderModule.bind(device); let edits = 0;
if (mode === 'direct') device.createShaderModule = (d) => shader({ code: d.code.replace(/(u\[k\] = ld\([^;]*\)) - u0;/, (_, a) => { edits++; return a + ';'; }) });
for (const file of files) {
  const part = path.basename(file), name = `${round}_${mode}_${part.replace('.TopVoxel', '')}`; if (fs.existsSync(`${out}/${name}.json`)) continue;
  const prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(file, 'utf8')), { v0Active: +(process.env.VF || 0.4) }), hist = [];
  bytes = largest = edits = 0; await device.queue.onSubmittedWorkDone(); const t = performance.now(); let last = t, opt, studio, misses;
  const rec = (e, level) => { const c = performance.now(); hist.push([level, e.c, e.change, e.cg, e.relres, +(c - last).toFixed(1)]); last = c; };
  try {
    if (mode === 'site') { studio = new Studio(device); const r = await studio.design(prob, { onStep: (e) => rec(e, e.level) }); opt = r.opt; misses = r.misses; }
    else {
      const emin = +(mode.match(/^emin(.*)/)?.[1] ?? 1e-4);
      opt = mode === 'first' ? new SimpGPU(device, prob, { rmin: Math.sqrt(3), penal: 3, emin, move: 0.2, check: 2 }) : new BandSimp(device, prob, { emin });
      if (mode === 'direct' && edits !== 1) throw Error('direct form: ' + edits + ' edits');
      for (let k = 0; k < 60 && !fail; k++) { const r = await opt.step({ tol: 1e-3, maxit: 300 }); if (!Number.isFinite(r.c)) throw Error('step ' + (k + 1) + ': ' + r.c); rec(r, 0); }
    }
    if (fail) throw Error(fail);
  } catch (e) { console.log(name, 'FAILED', e.message); fs.writeFileSync(`${out}/falhou_${name}.txt`, String(e.stack)); process.exit(3); }
  const seconds = (performance.now() - t) / 1000, x = await opt.readX('xPhys'); fs.writeFileSync(`${out}/${name}.f32`, Buffer.from(x.buffer));
  fs.writeFileSync(`${out}/${name}.json`, JSON.stringify({ round: +round, mode, part, when: new Date().toISOString(), seconds, grid: [prob.nx, prob.ny, prob.nz], nAct: prob.nAct, cg: hist.reduce((s, h) => s + h[3], 0),
    misses: misses ?? hist.filter((h) => h[4] > 1e-3).length, bytes, largest, columns: ['level', 'c', 'change', 'cg', 'relres', 'ms'], hist, gpu: { vendor: ad.info.vendor, architecture: ad.info.architecture, description: ad.info.description }, runtime: 'Node.js ' + process.version }));
  console.log(name, seconds.toFixed(1) + ' s', 'cg', hist.reduce((s, h) => s + h[3], 0), (bytes / 2 ** 20).toFixed(0) + ' MB'); if (studio) studio.destroy(); else opt.destroy?.();
}
process.exit(0);
