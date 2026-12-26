// Load cases, passages, texts and copies of the optimizer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildProblem, loadCases, carve, cover, around } from '../src-app/src/voxel.js';
import { parseTopVoxel, topVoxelProblem } from '../src-app/src/topvoxel.js';
import { coarsenProblem } from '../src-app/src/multires.js';
import { TEXTOS } from '../src-app/textos.js';
import { ORDER, READY, BASES } from '../src-app/bases.js';

const here = (f) => new URL(f, import.meta.url), text = (f) => fs.readFileSync(here(f), 'utf8');
// a bar inside a larger grid, held at x = 4 and loaded at two places of the other end
const dims = [40, 20, 24], at = (x, y, z) => (x * dims[1] + y) * dims[2] + z, bar = () => { const o = new Uint8Array(dims[0] * dims[1] * dims[2]); for (let x = 4; x < 36; x++) for (let y = 5; y < 15; y++) for (let z = 6; z < 18; z++) o[at(x, y, z)] = 1; return o; };
const spot = (x, ys, zs, n) => { const voxels = new Map(), nodes = new Map(); for (const y of ys) for (const z of zs) { voxels.set(at(n[0] < 0 ? x : x - 1, y, z), n); for (const j of [0, 1]) for (const k of [0, 1]) { const m = (x * (dims[1] + 1) + y + j) * (dims[2] + 1) + z + k; nodes.set(m, (nodes.get(m) || 0) + .25); } } return { voxels, nodes }; };
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const build = (occ) => buildProblem({ occ, dims, supports: [spot(4, range(5, 15), range(6, 18), [-1, 0, 0])], loads: [{ cover: spot(36, [6, 7], [8, 9], [1, 0, 0]), force: [0, -2, 0] }, { cover: spot(36, [12, 13], [14, 15], [1, 0, 0]), force: [0, 0, 1] }] });

test('separate load cases add up to the loads of the file', () => {
  const b = build(bar()), p = topVoxelProblem(parseTopVoxel(b.text), { v0Active: .4 }), cs = loadCases(p, b.byLoad, dims);
  assert.equal(cs.length, 2); assert.ok(p.crop.x0 === 4 && p.crop.y0 === 5 && p.crop.z0 === 6, 'the grid was cropped');
  const sum = cs[0].f.map((v, i) => v + cs[1].f[i]); for (let i = 0; i < sum.length; i++) assert.ok(Math.abs(sum[i] - p.f[i]) < 1e-6);
  const total = (f) => [0, 1, 2].map((c) => f.reduce((s, v, i) => s + (i % 3 === c ? v : 0), 0));
  assert.ok(Math.abs(total(cs[0].f)[1] + 2 / 3) < 1e-6 && Math.abs(total(cs[1].f)[2] - 1 / 3) < 1e-6);
  // coarse grids keep the resultant of each case
  const c = coarsenProblem({ ...p, cases: cs }); assert.equal(c.cases.length, 2);
  cs.forEach((k, i) => total(k.f).forEach((v, q) => assert.ok(Math.abs(total(c.cases[i].f)[q] - v) < 1e-5)));
});

test('a passage opens a round way through the whole part and nothing else', () => {
  const o = bar(), c = carve(o, dims, [{ center: [20, 10, 6], n: [0, 0, 1], radius: 3 }]); let gone = 0, added = 0, depth = new Set();
  for (let x = 0, e = 0; x < 40; x++) for (let y = 0; y < 20; y++) for (let z = 0; z < 24; z++, e++) { if (o[e] && !c[e]) { gone++; depth.add(z); assert.ok(Math.hypot(x + .5 - 20, y + .5 - 10) < 3); } added += !o[e] && c[e]; }
  assert.equal(added, 0); assert.equal(depth.size, 12); assert.ok(Math.abs(gone / 12 - Math.PI * 9) < 4, `${gone / 12} voxels per layer`);
  const b = build(c), p = topVoxelProblem(parseTopVoxel(b.text)); assert.equal(b.nSolid, 32 * 10 * 12 - gone); assert.equal(p.nAct, b.nSolid);
  // slanted axis: the same area across the axis
  const s = carve(new Uint8Array(o.length).fill(1), dims, [{ center: [20, 10, 12], n: [1, 1, 0], radius: 4 }]), n = s.reduce((k, v) => k + !v, 0);
  assert.ok(Math.abs(n / (Math.PI * 16 * 20 * Math.SQRT2) - 1) < .1, `volume ratio ${n / (Math.PI * 16 * 20 * Math.SQRT2)}`);
});

test('the site runs the same optimizer as the repository', () => {
  for (const f of ['band', 'multires', 'estudio', 'galerkin', 'solver', 'hex8', 'mg', 'topvoxel']) assert.equal(text(`../src-app/src/${f}.js`), text(`../../src/${f}.js`), f);
});

test('both languages have the same texts and the page asks only for texts that exist', () => {
  const shape = (o) => (typeof o === 'function' ? 'f' + o.length : Array.isArray(o) ? o.map(shape) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, shape(o[k])])) : typeof o);
  assert.deepEqual(shape(TEXTOS.en), shape(TEXTOS.pt));
  for (const [, k] of text('../src-app/app.html').matchAll(/data-t(?:-title)?="(\w+)"/g)) assert.equal(typeof TEXTOS.pt[k], 'string', k);
  const home = text('../src-app/inicio.js'), [en, pt] = home.split(/\n  pt:\{/); for (const [, k] of text('../src-app/index.html').matchAll(/data-t="(\w+)"/g)) for (const part of [en, pt]) assert.match(part, new RegExp(`\\b${k}:'`), k);
  for (const k of [...ORDER, 'balancim']) assert.equal(TEXTOS.pt.parts[k].length, 2, k);
  assert.deepEqual(ORDER.slice(0, 4), ['cantilever', 'mbb', 'lbeam', 'ponte']); for (const k of Object.keys(BASES)) assert.ok(READY[k], k);
});
