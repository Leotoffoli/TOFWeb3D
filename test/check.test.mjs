// The check of src/check.js against double-precision solutions: a density field solved with both forms of the operator, two load cases, and a case in
// which the assumption behind the upper limit fails and the check has to say so. Usage: node test/check.test.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import { create, globals } from 'webgpu';
import { parseTopVoxel, topVoxelProblem } from '../src/topvoxel.js'; import { BandSimp } from '../src/band.js'; import { check } from '../src/check.js'; import { Op64, solve64 } from './double.mjs';
Object.assign(globalThis, globals); const g = create([]); globalThis.__keep = g; const ad = await g.requestAdapter({ powerPreference: 'high-performance' }), l = ad.limits, device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: l.maxStorageBufferBindingSize, maxBufferSize: l.maxBufferSize } });
const pct = (v) => (100 * v).toPrecision(3) + '%', show = (n, c, C) => console.log(n, 'solve', pct(c.reported / C - 1), 'checked', pct(c.compliance / C - 1), 'upper limit', pct(c.high / C - 1), c.holds ? 'confirmed' : 'warning');
const inside = (c, C) => c.compliance * (1 - 1e-12) <= C && C <= c.high * (1 + 1e-12);
// the optimizer with the direct form of the operator: one edit in the shader of the finest level
function direct(prob) {
  const real = device.createShaderModule; let n = 0; device.createShaderModule = (d) => real.call(device, { ...d, code: d.code.replace(/(u\[k\] = ld\([^;]*\)) - u0;/, (_, a) => { n++; return a + ';'; }) });
  try { const o = new BandSimp(device, prob, {}); assert.equal(n, 1); return o; } finally { device.createShaderModule = real; }
}
async function reference(prob, E, f) { const o = new BandSimp(device, prob, {}); device.queue.writeBuffer(o.E, 0, E); await o.solve({ tol: 1e-3, maxit: 300 }); if (f) device.queue.writeBuffer(o.cases[0].f, 0, f); const s = await solve64(o, new Op64(prob, E), f ?? prob.f, (await o.readU())[0]); assert(s.relres < 1e-9); o.destroy(); return s.c; }

const text = fs.readFileSync(new URL('../parts/thingi_1179043.TopVoxel', import.meta.url), 'utf8'), prob = topVoxelProblem(parseTopVoxel(text), { v0Active: .4 });
for (const [name, make] of [['difference', () => new BandSimp(device, prob, {})], ['direct', () => direct(prob)]]) {
  const o = make(); for (let k = 0; k < 10; k++) await o.step(); const [u0] = await o.readU(), E = await o.read(o.E, prob.nel), c = await check(o), [u1] = await o.readU(), C = await reference(prob, E); show(name, c, C);
  assert.deepEqual(u0, u1); assert(c.holds && inside(c, C) && Math.abs(c.compliance / C - 1) < 1e-7 && c.first <= c.second * (1 + 1e-12) && c.second <= c.compliance * (1 + 1e-12)); assert((await o.step()).c > 0); o.destroy();
}
{ // two load cases: the original load and its reverse with a third of the weight
  const p = topVoxelProblem(parseTopVoxel(text), { v0Active: .4 }), f2 = p.f.map((v) => -v); p.cases = [{ f: p.f, w: .75 }, { f: f2, w: .25 }]; const o = new BandSimp(device, p, {}); for (let k = 0; k < 5; k++) await o.step();
  const E = await o.read(o.E, p.nel), c = await check(o), C = .75 * await reference(prob, E) + .25 * await reference(prob, E, f2); show('two load cases', c, C); assert(c.holds && Math.abs(c.compliance / C - 1) < 1e-7); o.destroy();
}
{ // solid bar with a middle layer of modulus 1e-8, fixed at one end: both corrections meet the tolerance, but the first removes little of the error
  const [X, Y, Z] = [33, 16, 16], node = (x, y, z) => 1 + Y - y + (Y + 1) * (x + z * (X + 1)), fix = [], load = []; for (let z = 0; z <= Z; z++) { for (let y = 0; y <= Y; y++) fix.push(node(0, y, z) + ' 1 1 1'); load.push(node(X, 0, z) + ' 0 -1 0'); }
  const p = topVoxelProblem(parseTopVoxel(['#Voxel Model Bar', 'Version: 1.0', `Resolution: ${X} ${Y} ${Z}`, 'Density values: 0', 'Solid voxels: ' + X * Y * Z, ...Array.from({ length: X * Y * Z }, (_, i) => i + 1), 'Passive elements: 0', 'Fixations: ' + fix.length, ...fix, 'Loads: ' + load.length, ...load, ''].join('\n')), { v0Active: .3 });
  for (const [m, holds] of [[1e-4, true], [1e-8, false]]) { const o = new BandSimp(device, p, {}), E = new Float32Array(p.nel); for (let e = 0; e < p.nel; e++) if (p.type[e]) E[e] = Math.floor(e / (p.ny * p.nz)) === 16 ? m : 1; device.queue.writeBuffer(o.E, 0, E); await o.solve({ tol: 1e-3, maxit: 300 }); const c = await check(o); console.log('layer', m, 'solve', pct(c.reported / c.compliance - 1), 'upper limit', pct(c.high / c.compliance - 1), c.holds ? 'confirmed' : 'warning'); assert(c.met && c.holds === holds); o.destroy(); }
}
console.log('ok'); process.exit(0);
