// True residual of the double-precision solution after rounding it to 32 bits, on the fields of the precision study, and the
// translation energy of the rounded element matrix. Usage: node piso32.mjs <out.json> <id>...
import { create, globals } from 'webgpu'; import fs from 'node:fs'; import { BandSimp } from '../../src/band.js'; import { Op64, solve64, ke64, dot } from './f64.mjs'; import { parseTopVoxel, topVoxelProblem } from '../../src/topvoxel.js';
Object.assign(globalThis, globals); const [out, ...ids] = process.argv.slice(2), res = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out)) : { fields: {} };
const K = ke64(), K32 = Float64Array.from(Float32Array.from(K)), en = (M) => [0, 1, 2].map((c) => { let s = 0; for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) s += M[24 * (3 * a + c) + 3 * b + c]; return s; }); res.translation_energy = { double: en(K), rounded: en(K32) };
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter({ powerPreference: 'high-performance' }), device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
for (const i of ids) {
  const prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(`parts/thingi_${i}.TopVoxel`, 'utf8')), { v0Active: .4 }), opt = new BandSimp(device, prob, {});
  for (const [m, k] of [['full', 1], ['full', 30], ['full', 60], ['site', 70]]) {
    const d = `replication/precision/fields/${i}_${m}/`, rd = (n) => new Float32Array(new Uint8Array(fs.readFileSync(d + n)).buffer), a = JSON.parse(fs.readFileSync(d + 'analise.json')).steps[k], E = rd(`E_${k}.bin`); device.queue.writeBuffer(opt.E, 0, E);
    const op = new Op64(prob, E), s = await solve64(opt, op, prob.f, rd(`u_colddiff_${k}.bin`)), b = Float64Array.from(prob.f, (v, j) => op.free[j] ? v : 0), nb = Math.sqrt(dot(b, b)), u = Float64Array.from(Float32Array.from(s.u)), y = op.apply(u); let r = 0; for (let j = 0; j < y.length; j++) r += (b[j] - y[j]) ** 2;
    const w = res.fields[`${i}_${k}`] = { relres64: s.relres, stored: Math.sqrt(r) / nb, stored_C_rel: dot(b, u) / s.c - 1, run: a.prod.relres_true }; console.log(i, k, JSON.stringify(w));
  }
  opt.destroy(); fs.writeFileSync(out, JSON.stringify(res, null, 1));
}
process.exit(0);
