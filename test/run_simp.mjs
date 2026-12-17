// Usage: node test/run_simp.mjs <part.TopVoxel> <iterations> [out_prefix]
// Environment: VF (volume fraction of the active voxels, default 0.40), EMIN (default 1e-4), TOL (1e-3), DIRETA=1 (direct-form operator), MG=redisc (rediscretized multigrid)
import { create, globals } from 'webgpu';
import fs from 'node:fs';
import { parseTopVoxel, topVoxelProblem, designTopVoxel } from '../src/topvoxel.js';
import { SimpGPU } from '../src/simp.js';
Object.assign(globalThis, globals);
const [file, itS, outp] = process.argv.slice(2);
const iters = +(itS || 60);
const t0 = performance.now();
const text = fs.readFileSync(file, 'utf8');
const prob = topVoxelProblem(parseTopVoxel(text), { v0Active: +(process.env.VF || 0.40) });
const tParse = performance.now() - t0;
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter();
const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
let gpuErr = null;
device.addEventListener?.('uncapturederror', (e) => { if (!gpuErr) { gpuErr = e.error.message; console.error('GPU', gpuErr); } });
const t1 = performance.now();
const opt = new SimpGPU(device, prob, { rmin: Math.sqrt(3), penal: 3, emin: +(process.env.EMIN || 1e-4), move: 0.2, solver: { direta: process.env.DIRETA === '1', tipo: process.env.MG || 'galerkin' } });
console.log(`grid ${prob.nx}x${prob.ny}x${prob.nz} active ${prob.nAct} free ${prob.nFree} vf_free ${prob.vfFree.toFixed(4)} levels ${opt.sol.levels.map(l => l.dims.join('x')).join(' ')} read ${tParse.toFixed(0)} ms`);
const hist = [];
for (let k = 0; k < iters; k++) {
  const ts = performance.now();
  const r = await opt.step({ tol: +(process.env.TOL || 1e-3), maxit: 300 });
  const dt = performance.now() - ts;
  hist.push({ it: k + 1, ...r, ms: dt });
  if (gpuErr || !Number.isFinite(r.c) || r.c <= 0) { console.error(`FAILED at iteration ${k + 1}: ${gpuErr || 'invalid compliance ' + r.c}`); process.exit(3); }
  if (k < 5 || (k + 1) % 10 === 0) console.log(`it ${k + 1} c ${r.c.toExponential(5)} ch ${r.change.toFixed(3)} cg ${r.cg} res ${r.relres.toExponential(1)} ${dt.toFixed(0)} ms`);
}
const tTot = performance.now() - t1;
console.log(`total ${(tTot / 1000).toFixed(1)} s`);
if (outp) {
  const xp = await opt.readX('xPhys');
  fs.writeFileSync(outp + '_xphys.bin', Buffer.from(xp.buffer));
  fs.writeFileSync(outp + '.TopVoxel', designTopVoxel(text, prob, xp));
  fs.writeFileSync(outp + '_hist.json', JSON.stringify({ file, shape: [prob.nx, prob.ny, prob.nz], iters, total_s: tTot / 1000, hist }, null, 1));
}
