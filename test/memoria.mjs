// Sums the bytes of every GPU buffer the optimizer allocates for a part (without running). Usage: node test/memoria.mjs <part.TopVoxel>...
import { create, globals } from 'webgpu';
import fs from 'node:fs';
import { parseTopVoxel, topVoxelProblem } from '../src/topvoxel.js';
import { SimpGPU } from '../src/simp.js';
Object.assign(globalThis, globals);
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter();
const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
let tot = 0, maior = 0; const cb = device.createBuffer.bind(device);
device.createBuffer = (d) => { tot += d.size; maior = Math.max(maior, d.size); return cb(d); };
for (const f of process.argv.slice(2)) {
  tot = 0; maior = 0;
  const prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(f, 'utf8')));
  const opt = new SimpGPU(device, prob, { solver: { tipo: process.env.MG || 'galerkin' } });
  const caixa = prob.nx * prob.ny * prob.nz;
  console.log(JSON.stringify({ peca: f.split('/').pop(), grade: [prob.nx, prob.ny, prob.nz], caixa, ativos: prob.nAct, MB: +(tot / 2 ** 20).toFixed(0), maiorMB: +(maior / 2 ** 20).toFixed(0), B_por_elem_caixa: +(tot / caixa).toFixed(1), B_por_ativo: +(tot / prob.nAct).toFixed(1) }));
  opt.destroy();
}
process.exit(0);
