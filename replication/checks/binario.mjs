// Compliance of binary designs with the solver of the page (32 bits) and with the 64-bit solution, on the solid voxels only,
// as in the reanalysis by TOP3D_XL: supports on empty nodes are dropped, a loaded node without material is a failure.
// Usage: node binario.mjs <out.json> <name=design.TopVoxel>...
import { create, globals } from 'webgpu'; import fs from 'node:fs'; import { parseTopVoxel, topVoxelProblem } from '../../src/topvoxel.js'; import { BandSimp } from '../../src/band.js'; import { Op64, solve64, dot } from './f64.mjs';
Object.assign(globalThis, globals); const [out, ...list] = process.argv.slice(2), res = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out)) : {};
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter({ powerPreference: 'high-performance' }), device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
device.addEventListener('uncapturederror', (e) => { console.error(e.error.message); process.exit(3); });
for (const a of list) {
  const [name, file] = a.split('='); if (res[name]) continue; const tv = parseTopVoxel(fs.readFileSync(file, 'utf8')), prob = topVoxelProblem(tv, { v0Active: .4 }); prob.type = prob.type.map((t) => +!!t); prob.nPas = 0; prob.nFree = prob.nAct;
  const opt = new BandSimp(device, prob, {}), one = Float32Array.from(prob.type), r = await opt.analyse(one), [u] = await opt.readU(), E = Float32Array.from(one), op = new Op64(prob, E); let loose = 0; for (let i = 0; i < prob.f.length; i++) if (prob.f[i] && !op.free[i] && !prob.fixed[i]) loose++;
  if (loose) { res[name] = { loose }; opt.destroy(); console.log(name, 'carga solta', loose); continue; }
  const s = await solve64(opt, op, prob.f, u); res[name] = { n: prob.nAct, c32: r.c, cg: r.iters, relres_logged: r.relres, C64: s.c, relres64: s.relres, its: s.trace.length }; opt.destroy(); console.log(name, prob.nAct, r.c, s.c, s.relres.toExponential(1), s.trace.length);
}
fs.writeFileSync(out, JSON.stringify(res, null, 1)); process.exit(0);
