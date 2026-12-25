// Tests of the STL input. Usage: node --test test/stl.test.mjs  (from site/)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readStl, weld, analyse, patches, faceOf, pick, writeStl, bounds } from '../src-app/src/stl.js';
import { makeGrid, toVoxelMesh, voxelize, cover, layer, around, wholePlane, buildProblem, binaryDesign, checkDesign, components, FILE_AXES } from '../src-app/src/voxel.js';
import { parseTopVoxel, topVoxelProblem, designTopVoxel, occupancyFrom } from '../src-app/src/topvoxel.js';
import { surfaceNets } from '../src-app/src/malha.js';
import { dtuCantilever, dtuLbeam } from '../src-app/dtu.mjs';
import { BASES, baseStl } from '../src-app/bases.js';

const bytes = (f) => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const load = (buf) => { const m = weld(readStl(buf)); return { m, a: analyse(m) }; };
const sample = () => load(bytes(new URL('../src-app/exemplo-balancim.stl', import.meta.url)));
const count = (o) => o.reduce((s, v) => s + v, 0);

// ---- shapes
function box(lo, hi) {
  const pos = [], idx = [];
  for (let i = 0; i < 8; i++) pos.push(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]);
  for (const [a, b, c, d] of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) idx.push(a, b, c, a, c, d);
  return { pos, idx };
}
function torus(R, r, n = 60, k = 30) {
  const pos = [], idx = [], id = (i, j) => (i % n) * k + (j % k);
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const u = 2 * Math.PI * i / n, v = 2 * Math.PI * j / k, q = R + r * Math.cos(v); pos.push(q * Math.cos(u), q * Math.sin(u), r * Math.sin(v)); }
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) idx.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
  return { pos, idx };
}
const turn = (m, a, b) => { const p = m.pos.slice(); for (let i = 0; i < p.length; i += 3) { let [x, y, z] = p.slice(i, i + 3); [x, y] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; [y, z] = [y * Math.cos(b) - z * Math.sin(b), y * Math.sin(b) + z * Math.cos(b)]; p[i] = x; p[i + 1] = y; p[i + 2] = z; } return { pos: p, idx: m.idx }; };
const join = (...ms) => { const pos = [], idx = []; for (const m of ms) { const o = pos.length / 3; for (const p of m.pos) pos.push(p); for (const i of m.idx) idx.push(i + o); } return { pos, idx }; };

// Independent reference: generalized winding number by solid angles (Van Oosterom and Strackee, 1983).
function winding({ V, T }, px, py, pz) {
  let s = 0;
  for (let i = 0; i < T.length; i += 3) {
    const a = 3 * T[i], b = 3 * T[i + 1], c = 3 * T[i + 2];
    const ax = V[a] - px, ay = V[a + 1] - py, az = V[a + 2] - pz, bx = V[b] - px, by = V[b + 1] - py, bz = V[b + 2] - pz, cx = V[c] - px, cy = V[c + 1] - py, cz = V[c + 2] - pz;
    const la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz), lc = Math.sqrt(cx * cx + cy * cy + cz * cz);
    const det = ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    s += 2 * Math.atan2(det, la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb);
  }
  return s / (4 * Math.PI);
}
// A centre that lies on the surface has no defined side: `on` counts the differences whose
// answer changes when the centre moves by 1e-4 of a voxel.
function mismatch(m, res, closed) {
  const g = makeGrid(m.V, res), w = toVoxelMesh(m, g), occ = voxelize(w, g.dims, closed), [nx, ny, nz] = g.dims, d = 1e-4; let bad = 0, on = 0;
  const inside = (x, y, z) => (Math.abs(winding(w, x, y, z)) > 0.5 ? 1 : 0);
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
    const X = x + 0.5, Y = y + 0.5, Z = z + 0.5; if (inside(X, Y, Z) === occ[(x * ny + y) * nz + z]) continue;
    const near = [[d, 0, 0], [-d, 0, 0], [0, d, 0], [0, -d, 0], [0, 0, d], [0, 0, -d]].map((q) => inside(X + q[0], Y + q[1], Z + q[2]));
    if (new Set(near).size === 2) on++; else bad++;
  }
  return { bad, on, n: occ.length, solid: count(occ) };
}

test('voxels agree with the winding number at every voxel centre', () => {
  const s = sample(); assert.equal(s.a.open, 0);
  for (const [name, m, res] of [['sample', s.m, 40], ['torus', load(writeStl(torus(30, 11))).m, 32], ['turned torus', load(writeStl(turn(torus(30, 11), 0.4, 1.1))).m, 32], ['turned box', load(writeStl(turn(box([0, 0, 0], [40, 13, 21]), 0.7, 0.3))).m, 40]]) {
    const r = mismatch(m, res, true); console.log(`  ${name}: ${r.bad} of ${r.n} voxels differ, ${r.on} centre(s) on the surface (${r.solid} solid)`); assert.equal(r.bad, 0, name); assert.ok(r.on <= 2, name);
  }
});

test('axis-aligned box fills the grid exactly', () => {
  const { m, a } = load(writeStl(box([5, -3, 2], [69, 29, 34]))), g = makeGrid(m.V, 64);
  assert.deepEqual(g.dims, [64, 32, 32]); assert.equal(a.open, 0); assert.ok(Math.abs(a.volume - 64 * 32 * 32) < 1e-6);
  assert.equal(count(voxelize(toVoxelMesh(m, g), g.dims, true)), 64 * 32 * 32);
});

test('overlapping bodies are united, inverted meshes and cavities are read', () => {
  const u = load(writeStl(join(box([0, 0, 0], [20, 10, 10]), box([10, 2, 2], [40, 8, 8])))), g = makeGrid(u.m.V, 40);
  assert.equal(count(voxelize(toVoxelMesh(u.m, g), g.dims, true)), 2000 + 20 * 36);
  const flip = (b) => ({ pos: b.pos, idx: b.idx.map((_, i, q) => q[i - (i % 3) + [0, 2, 1][i % 3]]) });
  const inv = load(writeStl(flip(box([0, 0, 0], [20, 10, 10])))), gi = makeGrid(inv.m.V, 20);
  assert.ok(inv.a.volume < 0); assert.equal(count(voxelize(toVoxelMesh(inv.m, gi), gi.dims, true)), 2000);
  const cav = load(writeStl(join(box([0, 0, 0], [20, 20, 20]), flip(box([5, 5, 5], [15, 15, 15]))))), gc = makeGrid(cav.m.V, 20);
  assert.equal(count(voxelize(toVoxelMesh(cav.m, gc), gc.dims, true)), 8000 - 1000);
});

test('a mesh with missing triangles is still filled', () => {
  const s = sample(), T = s.m.T.filter((_, i) => Math.floor(i / 3) % 97 !== 5), m = { V: s.m.V, T }, a = analyse(m); assert.ok(a.open > 0);
  const g = makeGrid(m.V, 64), w = toVoxelMesh(m, g), whole = voxelize(toVoxelMesh(s.m, g), g.dims, true), holed = voxelize(w, g.dims, false);
  let diff = 0; whole.forEach((v, i) => { diff += v !== holed[i]; });
  console.log(`  ${a.open} open edges: ${diff} of ${count(whole)} voxels differ`); assert.ok(diff / count(whole) < 0.02);
});

test('ASCII and binary files give the same mesh; bad files are refused', () => {
  const b = writeStl(torus(30, 11, 12, 8)), P = readStl(b); let s = 'solid t\n';
  for (let i = 0; i < P.length; i += 9) s += `facet normal 0 0 0\n outer loop\n${[0, 3, 6].map((k) => `  vertex ${P[i + k]} ${P[i + k + 1]} ${P[i + k + 2]}\n`).join('')} endloop\nendfacet\n`;
  assert.deepEqual(readStl(new TextEncoder().encode(s + 'endsolid t\n').buffer), P);
  assert.throws(() => readStl(new TextEncoder().encode('PK this is not an STL file at all, only text').buffer), /format/);
  assert.throws(() => readStl(new ArrayBuffer(0)), /empty/);
  assert.throws(() => readStl(b.slice(0, b.byteLength - 60)), /format/);
});

test('a box from STL gives the same solids and supports as the DTU cantilever', () => {
  const { m, a } = load(writeStl(box([0, 0, 0], [64, 32, 32]))), g = makeGrid(m.V, 64), w = toVoxelMesh(m, g), occ = voxelize(w, g.dims, true), p = patches(m, a);
  const N = analyse(w).N, face = (o, d) => faceOf(pick(w, o, d).tri, p);
  const left = face([-50, 16, 16], [1, 0, 0]), tip = face([200, 16, 16], [-1, 0, 0]);
  assert.ok(left.flat); assert.equal(left.tris.length, 2);
  const S = cover(left, w, N, occ, g.dims), Q = cover(tip, w, N, occ, g.dims);
  assert.equal(S.faces, 32 * 32); assert.equal(S.nodes.size, 33 * 33); assert.ok(Math.abs(S.area - 1024) < 1e-9);
  const r = buildProblem({ occ, dims: g.dims, supports: [S], loads: [{ cover: Q, force: FILE_AXES['-Z'] }], keepInterfaces: false });
  const mine = parseTopVoxel(r.text), ref = parseTopVoxel(dtuCantilever(0, ['left']));
  const sorted = (x) => Array.from(x).sort((i, j) => i - j), fix = (t) => sorted(Array.from(t.fix).filter((_, i) => i % 4 === 0));
  assert.deepEqual([mine.nelx, mine.nely, mine.nelz], [ref.nelx, ref.nely, ref.nelz]);
  assert.deepEqual(sorted(mine.solid), sorted(ref.solid)); assert.deepEqual(fix(mine), fix(ref));
  const sum = [0, 0, 0]; for (let i = 0; i < mine.loads.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += mine.loads[i + 1 + c];
  assert.ok(Math.abs(sum[0]) + Math.abs(sum[2]) < 1e-12 && Math.abs(sum[1] + 1) < 1e-9);
});

test('faces: bore, flat side and brush on the sample part', () => {
  const { m, a } = sample(), p = patches(m, a), g = makeGrid(m.V, 96), w = toVoxelMesh(m, g), N = analyse(w).N, occ = voxelize(w, g.dims, true);
  const at = (o, d) => pick(w, g.toVoxel(o), (([X, Y, Z]) => [X, Z, -Y])(d));
  const bore = faceOf(at([28, 12, 30], [1, 0, 0]).tri, p); assert.equal(bore.flat, false); assert.equal(bore.tris.length, 96);
  const side = faceOf(at([60, -50, 40], [0, 1, 0]).tri, p); assert.equal(side.flat, true); assert.ok(side.tris.length > 100);
  const c = cover(bore, w, N, occ, g.dims), h = g.h, exact = 2 * Math.PI * 13 * 24 / h / h;
  assert.ok(Math.abs(c.area / exact - 1) < 0.01); assert.ok(Math.hypot(...c.mean) < 1e-3);
  const [nx, ny, nz] = g.dims; let far = 0; // every marked node lies near the bore
  for (const n of c.nodes.keys()) { const z = n % (nz + 1), r = Math.floor(n / (nz + 1)), P = g.toFile([Math.floor(r / (ny + 1)), r % (ny + 1), z]); if (Math.abs(Math.hypot(P[0] - 28, P[2] - 30) - 13) > 1.5 * h) far++; }
  assert.equal(far, 0);
  const hit = at([60, -50, 40], [0, 1, 0]), disc = cover({ ...side, center: hit.point, radius: 6 }, w, N, occ, g.dims);
  assert.ok(Math.abs(disc.area / (Math.PI * 36) - 1) < 0.05, `brush area ${disc.area}`);
});

test('impossible set-ups are refused and loose bodies are left out', () => {
  const { m } = load(writeStl(join(box([0, 0, 0], [40, 10, 10]), box([0, 20, 0], [40, 30, 10])))), g = makeGrid(m.V, 40), w = toVoxelMesh(m, g), a = analyse(w), p = patches(w, a), occ = voxelize(w, g.dims, true);
  const f = (o, d) => cover(faceOf(pick(w, g.toVoxel(o), d).tri, p), w, a.N, occ, g.dims), dn = FILE_AXES['-Z'], base = { occ, dims: g.dims };
  const s1 = f([-9, 5, 5], [1, 0, 0]), t1 = f([99, 5, 5], [-1, 0, 0]), t2 = f([99, 25, 5], [-1, 0, 0]);
  assert.throws(() => buildProblem({ ...base, supports: [], loads: [{ cover: t1, force: dn }] }), /nosupport/);
  assert.throws(() => buildProblem({ ...base, supports: [s1], loads: [] }), /noload/);
  assert.throws(() => buildProblem({ ...base, supports: [s1], loads: [{ cover: t2, force: dn }] }), /loose/);
  assert.throws(() => buildProblem({ ...base, supports: [s1], loads: [{ cover: s1, force: dn }] }), /overlap/);
  const r = buildProblem({ ...base, supports: [s1], loads: [{ cover: t1, force: dn }] });
  assert.equal(r.nSolid, 4000); assert.equal(r.dropped, 4000); assert.equal(r.nPassive, 2 * 2 * 100);
});

test('preview rule equals the exported design; detached loads are found', () => {
  const { m } = load(writeStl(box([0, 0, 0], [32, 16, 16]))), g = makeGrid(m.V, 32), w = toVoxelMesh(m, g), a = analyse(w), p = patches(w, a), occ = voxelize(w, g.dims, true);
  const f = (o, d) => cover(faceOf(pick(w, o, d).tri, p), w, a.N, occ, g.dims);
  const { text } = buildProblem({ occ, dims: g.dims, supports: [f([-9, 8, 8], [1, 0, 0])], loads: [{ cover: f([99, 8, 8], [-1, 0, 0]), force: FILE_AXES['-Z'] }] });
  const prob = topVoxelProblem(parseTopVoxel(text), { v0Active: 0.4 }), x = Float32Array.from({ length: prob.nel }, (_, e) => ((e * 7919) % 101) / 101);
  assert.deepEqual(binaryDesign(prob, x), occupancyFrom(prob, parseTopVoxel(designTopVoxel(text, prob, x))));
  const all = Uint8Array.from(prob.type, (t) => +!!t), cut = all.slice();
  assert.equal(checkDesign(prob, all).detached, 0);
  for (let e = 0; e < prob.nel; e++) if (Math.floor(e / prob.nz / prob.ny) === 15) cut[e] = 0;
  const c = checkDesign(prob, cut); assert.equal(c.detached, c.loaded); assert.equal(c.loose, 16 * 256);
});

test('real parts: voxels -> STL -> voxels', () => {
  const dir = new URL('../../parts/', import.meta.url); let worst = 1, n = 0;
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.TopVoxel'))) {
    const prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(new URL(name, dir), 'utf8'))), { nx, ny, nz } = prob, occ = Uint8Array.from(prob.type, (t) => +!!t);
    const { m, a } = load(writeStl(surfaceNets([nx, ny, nz], occ, { blur: 1 })));
    assert.equal(a.open, 0, name + ': exported surface is closed'); assert.ok(a.volume > 0, name + ': outward normals');
    const back = voxelize(m, [nx, ny, nz], true); // same grid: vertices are already in voxel units
    let i = 0, u = 0; occ.forEach((v, e) => { i += v & back[e]; u += v | back[e]; }); worst = Math.min(worst, i / u); n++;
  }
  console.log(`  ${n} parts, lowest overlap ${worst.toFixed(4)}`); assert.ok(n === 27); assert.ok(worst > 0.8);
});

test('the layer kept at a bore is one closed ring and the exported surface keeps every voxel', () => {
  const { m, a } = sample(), seg = patches(m, a);
  for (const res of [48, 64, 96, 128]) {
    const g = makeGrid(m.V, res), w = toVoxelMesh(m, g), N = analyse(w).N, occ = voxelize(w, g.dims, true), out = new Uint8Array(occ.length);
    const c = cover(faceOf(pick(w, g.toVoxel([28, 12, 30]), [1, 0, 0]).tri, seg), w, N, occ, g.dims);
    layer(c, 2, occ, g.dims, out);
    assert.equal(components(out, g.dims).sizes.length - 1, 1, `one ring at ${res}`);
    for (const design of [out, occ]) {
      const { m: q, a: b } = load(writeStl(surfaceNets(g.dims, design, { blur: 1, keep: true }))), back = voxelize(q, g.dims, true);
      assert.equal(b.open, 0); assert.ok(b.volume > 0); assert.deepEqual(back, design, `surface at ${res}`);
    }
  }
});

test('real parts: with keep, voxels -> STL -> voxels is exact', () => {
  const dir = new URL('../../parts/', import.meta.url);
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.TopVoxel'))) {
    const prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(new URL(name, dir), 'utf8'))), { nx, ny, nz } = prob, occ = Uint8Array.from(prob.type, (t) => +!!t);
    const { m, a } = load(writeStl(surfaceNets([nx, ny, nz], occ, { blur: 1, keep: true }))), back = voxelize(m, [nx, ny, nz], true);
    let d = 0; occ.forEach((v, e) => { d += v !== back[e]; }); assert.equal(a.open, 0, name); assert.equal(d, 0, `${name}: ${d} voxels differ`);
  }
});

test('ready-made parts: same voxels as the presets, usable marks, exact flat supports', () => {
  for (const key of Object.keys(BASES)) for (const mid of key === 'ponte' ? [false, true] : [false]) {
    const b = baseStl(key, mid), { m, a } = load(b.stl), seg = patches(m, a), g = makeGrid(m.V, b.res, b.box), w = toVoxelMesh(m, g), N = analyse(w).N, occ = voxelize(w, g.dims, true);
    const tv = parseTopVoxel(BASES[key].make(mid)); assert.equal(g.h, 1, key); assert.deepEqual(g.dims, [tv.nelx, tv.nely, tv.nelz], key);
    const ref = new Uint8Array(occ.length); // TopVoxel index -> element
    for (const i of tv.solid) { const k = i - 1, y = tv.nely - 1 - (k % tv.nely), x = Math.floor(k / tv.nely) % tv.nelx, z = Math.floor(k / (tv.nely * tv.nelx)); ref[(x * tv.nely + y) * tv.nelz + z] = 1; }
    assert.deepEqual(occ, ref, key + ': same voxels');
    const on = { sup: [], load: [], keep: [] };
    for (const q of BASES[key].marks(mid)) {
      const hit = pick(w, q.o, q.d); assert.ok(hit, `${key}: ${q.type} mark hits the part`); const n = [0, 1, 2].map((c) => N[3 * hit.tri + c]), f = faceOf(hit.tri, seg);
      const c = q.how === 'area' ? cover({ tris: around(q.center ?? hit.point, q.radius, q.all ? null : n, w, N), center: q.center ?? hit.point, radius: q.radius }, w, N, occ, g.dims) : f.flat ? wholePlane(cover(f, w, N, occ, g.dims), occ, g.dims) : cover(f, w, N, occ, g.dims);
      assert.ok(c.nodes.size >= 9, `${key}: ${q.type} has ${c.nodes.size} nodes`); on[q.type].push({ c, q, f });
    }
    const r = buildProblem({ occ, dims: g.dims, supports: on.sup.map((o) => o.c), loads: on.load.map((o) => ({ cover: o.c, force: FILE_AXES[o.q.dir] })), keep: on.keep.map((o) => o.c) });
    console.log(`  ${key}${mid ? ' + pier' : ''}: ${on.sup.map((o) => o.c.nodes.size)} support, ${on.load.map((o) => o.c.nodes.size)} load nodes, ${(100 * r.nPassive / r.nSolid).toFixed(1)}% preserved`);
    const fix = (t) => new Set(Array.from(t.fix).filter((_, i) => i % 4 === 0)), mine = fix(parseTopVoxel(r.text));
    if (key === 'dtu-cantilever') assert.deepEqual(new Set([...mine].sort((i, j) => i - j)), new Set([...fix(parseTopVoxel(dtuCantilever(0)))].sort((i, j) => i - j)));
    if (key === 'dtu-lbeam') assert.deepEqual(new Set([...mine].sort((i, j) => i - j)), new Set([...fix(parseTopVoxel(dtuLbeam(13)))].sort((i, j) => i - j)));
    if (key === 'biela') for (const [o, cx, R] of [[on.sup[0], 16, 9], [on.load[0], 85, 5.5]]) for (const id of o.c.nodes.keys()) { const xy = Math.floor(id / 17); assert.ok(Math.abs(Math.hypot(Math.floor(xy / 33) - cx, xy % 33 - 16) - R) < 1.7, 'bore marks stay on the bore'); }
    if (key === 'biela') for (const [o, cx] of [[on.sup[0], 16], [on.load[0], 85]]) { // marks all around, from end to end
      const turn = new Set(), end = new Set(); for (const id of o.c.nodes.keys()) { const xy = Math.floor(id / 17); turn.add(Math.floor((Math.atan2(xy % 33 - 16, Math.floor(xy / 33) - cx) + Math.PI) / (2 * Math.PI) * 11.999)); end.add(id % 17); }
      assert.equal(turn.size, 12); assert.equal(end.size, 17);
      if (cx !== 16) continue;
      const p = topVoxelProblem(tv); let ref = 0; // every node held in the preset is held here
      for (let n = 0; n < p.nn; n++) if (p.fixed[3 * n]) { ref++; assert.ok(o.c.nodes.has(n)); }
      console.log(`  bore: ${o.c.nodes.size} nodes marked, including the ${ref} of the preset`);
    }
  }
});
