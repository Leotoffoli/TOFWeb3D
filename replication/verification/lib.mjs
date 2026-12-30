// Shared by the scripts of this folder: device, problems and the self-check of item A of PROTOCOL.md.
import fs from 'node:fs'; import { create, globals } from 'webgpu'; import { parseTopVoxel, topVoxelProblem } from '../../src/topvoxel.js'; import { BandSimp } from '../../src/band.js';
Object.assign(globalThis, globals);
export { BandSimp, parseTopVoxel, topVoxelProblem }; export { Op64, solve64, dot, ke64 } from '../checks/f64.mjs';
export const f32 = (file) => new Float32Array(new Uint8Array(fs.readFileSync(file)).buffer), json = (file) => JSON.parse(fs.readFileSync(file));
export const problem = (file) => topVoxelProblem(parseTopVoxel(fs.readFileSync(file, 'utf8')), { v0Active: .4 });
export async function gpu() {
  const g = create([]); globalThis.__keep = g; const ad = await g.requestAdapter({ powerPreference: 'high-performance' }), l = ad.limits, d = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: l.maxStorageBufferBindingSize, maxBufferSize: l.maxBufferSize } });
  d.addEventListener('uncapturederror', (e) => { console.error(e.error.message); process.exit(3); }); d.about = [ad.info?.vendor, ad.info?.architecture, ad.info?.device, ad.info?.description].filter(Boolean).join(' / '); return d;
}
// The same optimizer with the direct form of the operator: one edit in the shader of the finest level, as in the factor study.
export function direct(device, prob, opts) {
  const real = device.createShaderModule; let n = 0; device.createShaderModule = (d) => real.call(device, { ...d, code: d.code.replace(/(u\[k\] = ld\([^;]*\)) - u0;/, (_, a) => { n++; return a + ';'; }) });
  try { const o = new BandSimp(device, prob, opts); if (n !== 1) throw Error('edits ' + n); return o; } finally { device.createShaderModule = real; }
}
export const setE = (opt, E, x) => { opt.device.queue.writeBuffer(opt.E, 0, E); if (x) opt.device.queue.writeBuffer(opt.xPhys, 0, x); };
export function modulus(prob, x, p = 3, emin = 1e-4) { const E = new Float32Array(prob.nel); for (let e = 0; e < E.length; e++) if (prob.type[e]) E[e] = emin + (1 - emin) * Math.pow(x[e], p); return E; }
// Explicit residual, f.u and u.(K u) in single precision on the GPU for the displacement u, and the sum of the element energies.
// The modulus field is in place, and xPhys holds the densities it came from.
export async function check32(opt, u) {
  const cs = opt.cases[0], k = opt.k, d = opt.device, L0 = opt.levels[0]; if (u) d.queue.writeBuffer(cs.x, 0, u); const s = await opt.solve({ tol: 1e-3, maxit: 0, warm: true });
  const enc = d.createCommandEncoder(); enc.clearBuffer(opt.dc); enc.clearBuffer(opt.ce); const c = enc.beginComputePass();
  opt.run(c, k.energy, [[0, opt.ke], [1, cs.x], [2, opt.xPhys], [3, opt.dc], [4, opt.ce], [5, cs.prm], [6, opt.T]], opt.band); opt.reduce(c, k.add, k.sum, opt.ce, null, opt.band, 5); opt.dot(c, cs.f, cs.x, 4);
  opt.run(c, k.apply, [[0, opt.ke], [1, opt.E], [2, cs.x], [3, opt.q], [5, opt.free]], L0); opt.dot(c, cs.x, opt.q, 1); c.end(); d.queue.submit([enc.finish()]);
  const t = await opt.scalars(); return { res: s.relres, fu: t[4], uKu: t[1], en: t[5] };
}
// The same quantities in double precision, for the displacement as stored in single precision.
export function check64(op, f, u) {
  const D = Float64Array.from(u, (v, i) => op.free[i] ? v : 0), y = op.apply(D); let rr = 0, ff = 0, fu = 0, uKu = 0;
  for (let i = 0; i < y.length; i++) if (op.free[i]) { const r = f[i] - y[i]; rr += r * r; ff += f[i] * f[i]; fu += f[i] * D[i]; uKu += y[i] * D[i]; }
  return { res: Math.sqrt(rr / ff), fu, uKu };
}
