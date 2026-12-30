// Everything in 64 bits except the entries of K0, rounded to 32 bits: does the rounding alone reproduce the error of the direct form?
import { create, globals } from 'webgpu'; import fs from 'node:fs'; import { BandSimp } from '../../src/band.js'; import { Op64, solve64, ke64 } from './f64.mjs';
import { parseTopVoxel, topVoxelProblem } from '../../src/topvoxel.js'; Object.assign(globalThis, globals); const res = [];
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter({ powerPreference: 'high-performance' }), device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
const real = device.createShaderModule.bind(device); device.createShaderModule = (d) => real({ code: d.code.replace(/(u\[k\] = ld\([^;]*\)) - u0;/, '$1;') });
const K = ke64(), K32 = Float64Array.from(Float32Array.from(K)); let rs = 0; for (let i = 0; i < 24; i++) for (let c = 0; c < 3; c++) { let s = 0; for (let b = 0; b < 8; b++) s += K32[24 * i + 3 * b + c]; rs = Math.max(rs, Math.abs(s)); } console.log('soma de linha', rs);
for (const i of process.argv.slice(2)) {
  const prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(`parts/thingi_${i}.TopVoxel`, 'utf8')), { v0Active: .4 }), opt = new BandSimp(device, prob, {});
  for (const [m, k] of [['full', 1], ['full', 30], ['full', 60], ['site', 70]]) { const d = `replication/precision/fields/${i}_${m}/`, rd = (n) => new Float32Array(new Uint8Array(fs.readFileSync(d + n)).buffer), an = JSON.parse(fs.readFileSync(d + 'analise.json')).steps[k], E = rd(`E_${k}.bin`); device.queue.writeBuffer(opt.E, 0, E); const s = await solve64(opt, new Op64(prob, E, K32), prob.f, rd(`u_colddirect_${k}.bin`)); const r = { i, k, so_matriz: s.c / an.C64 - 1, medido: an.colddirect.C_rel, res: s.relres, its: s.trace.length }; res.push(r); console.log(JSON.stringify(r)); } opt.destroy();
}
fs.writeFileSync(`replication/checks/mec_${process.argv[2]}.json`, JSON.stringify(res, null, 1)); process.exit(0);
