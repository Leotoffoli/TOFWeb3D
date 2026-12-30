// Precision check on the same density field: dumps, at selected design steps, the modulus field, the f32 displacement of
// the run (warm start, difference form) and two cold solves on the same field (difference form and direct form).
// VF: volume fraction of the active voxels (default 0.40)
// Usage: node dump_prec.mjs <repo> <part.TopVoxel> <outdir> <full|site> [steps]
const [repo, file, outd, mode, stepsS] = process.argv.slice(2);
const { create, globals } = await import(repo + '/node_modules/webgpu/index.js'), fs = await import('node:fs');
const { parseTopVoxel, topVoxelProblem } = await import(repo + '/src/topvoxel.js');
const { BandSimp } = await import(repo + '/src/band.js'), { Studio } = await import(repo + '/src/estudio.js');
Object.assign(globalThis, globals);
const steps = (stepsS || (mode === 'full' ? '1,30,60' : '70')).split(',').map(Number);
fs.mkdirSync(outd, { recursive: true });
const prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(file, 'utf8')), { v0Active: +(process.env.VF || 0.40) });
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter();
const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
device.addEventListener('uncapturederror', (e) => { console.error(e.error.message); process.exit(3); });
const { nx, ny, nz, nel } = prob, w = (name, a) => fs.writeFileSync(`${outd}/${name}`, Buffer.from(a.buffer, a.byteOffset, a.byteLength));
w('f.bin', new Float32Array(prob.f)); w('fixed.bin', new Uint8Array(prob.fixed)); w('type.bin', new Uint8Array(prob.type));
// cold solves: same optimizer; in the direct form the subtraction of the central displacement is removed from the kernel
let edits = 0; const make = (direct) => {
  if (!direct) return new BandSimp(device, prob, {});
  const real = device.createShaderModule.bind(device);
  device.createShaderModule = (d) => real({ code: d.code.replace(/(u\[k\] = ld\([^;]*\)) - u0;/, (_, a) => { edits++; return a + ';'; }) });
  try { return new BandSimp(device, prob, {}); } finally { delete device.createShaderModule; }
};
const cold = { diff: make(false), direct: make(true) }; if (edits !== 1) throw Error('direct form: ' + edits + ' edits');
const meta = { file, mode, shape: [nx, ny, nz], nel, ndof: prob.f.length, emin: 1e-4, penal: 3, tol: 1e-3, maxit: 300, steps: {} };
const dump = async (k, opt, r) => {
  const E = await opt.read(opt.E, nel), [u] = await opt.readU();
  w(`E_${k}.bin`, E); w(`u_prod_${k}.bin`, u); w(`dc_${k}.bin`, await opt.readX('dc')); w(`xphys_${k}.bin`, await opt.readX('xPhys')); const s = {};
  for (const [name, o] of Object.entries(cold)) { device.queue.writeBuffer(o.E, 0, E); const q = await o.solve({ tol: 1e-3, maxit: 300 }); w(`u_cold${name}_${k}.bin`, (await o.readU())[0]); s['cold_' + name] = { cg: q.iters, relres_logged: q.relres }; }
  meta.steps[k] = { c_logged: r.c, cg: r.cg, relres_logged: r.relres, ...s }; console.log(outd.split('/').pop(), k, JSON.stringify(meta.steps[k]));
};
if (mode === 'full') { const opt = new BandSimp(device, prob, {}); for (let k = 1; k <= Math.max(...steps); k++) { const r = await opt.step({ tol: 1e-3, maxit: 300 }); if (steps.includes(k)) await dump(k, opt, r); } }
else await new Studio(device).design(prob, { onStep: async (e) => { if (steps.includes(e.k)) await dump(e.k, e.opt, e); } });
fs.writeFileSync(`${outd}/meta.json`, JSON.stringify(meta, null, 1)); process.exit(0);
