// Usage: node test/igual.mjs <file> [steps] [volume] [tolerance] : the list solver must follow the original one step by step
import { create, globals } from 'webgpu';
import fs from 'node:fs';
import { parseTopVoxel, topVoxelProblem } from '../src/topvoxel.js';
import { SimpGPU } from '../src/simp.js';
import { BandSimp } from '../src/band.js';
Object.assign(globalThis, globals);
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter();
const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
let bad = 0; device.addEventListener?.('uncapturederror', (e) => { if (!bad++) console.error('GPU', e.error.message.slice(0, 1500)); });
const p = topVoxelProblem(parseTopVoxel(fs.readFileSync(process.argv[2], 'utf8')), { v0Active: +(process.argv[4] || .4) }), N = +(process.argv[3] || 6), TOL = +(process.argv[5] || 1e-3), out = {};
for (const [name, C] of [['v1', SimpGPU], ['v2', BandSimp]]) {
  const o = new C(device, p, { check: 5 }), c = [], g = []; await device.queue.onSubmittedWorkDone(); const t = performance.now();
  for (let i = 0; i < N; i++) { const r = await o.step({ tol: TOL, maxit: 300 }); c.push(r.c); g.push(r.cg); if (bad) process.exit(3); }
  out[name] = { ms: (performance.now() - t) / N, c, g, x: await o.readX() }; o.destroy();
}
let m = 0; for (let e = 0; e < p.nel; e++) m = Math.max(m, Math.abs(out.v1.x[e] - out.v2.x[e]));
for (const k of ['v1', 'v2']) console.log(k, out[k].ms.toFixed(0), 'ms/step', 'cg', out[k].g.join(' '), ' c', out[k].c.map((v) => v.toPrecision(5)).join(' '));
console.log('speed-up', (out.v1.ms / out.v2.ms).toFixed(2), ' largest density difference', m.toExponential(1)); process.exit(0);
