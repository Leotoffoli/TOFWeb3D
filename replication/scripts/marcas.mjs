// Projected support centroids and load arrow of the two gallery parts, in the pixels of render.mjs -> marcas.json
import fs from 'node:fs'; import { surfaceNets } from '../../src/malha.js'; import { parseTopVoxel, topVoxelProblem, occupancyFrom } from '../../src/topvoxel.js';
const w = 1140, h = 894, dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), out = {};
const axes = (az, el) => [[Math.cos(az), 0, -Math.sin(az)], [-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el)], [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]];
for (const [id, az, el] of [['237738', -.6, .38], ['39202', 1.4, .3]]) {   // same views as render.mjs
  const [u, v, z] = axes(az, el), project = (t) => [dot(t, u), -dot(t, v), dot(t, z)];
  const a = fs.readFileSync(`../../parts/thingi_${id}.TopVoxel`, 'utf8'), p = topVoxelProblem(parseTopVoxel(a)), dims = [p.nx, p.ny, p.nz], { pos } = surfaceNets(dims, occupancyFrom(p, parseTopVoxel(a)), { blur: 1 });
  const lo = [1e5, 1e5], hi = [-1e5, -1e5]; for (let i = 0; i < pos.length; i += 3) { const t = project(Array.from(pos.slice(i, i + 3))); for (let d = 0; d < 2; d++) { lo[d] = Math.min(lo[d], t[d]); hi[d] = Math.max(hi[d], t[d]); } }
  const c = lo.map((x, i) => (x + hi[i]) / 2), s = .94 * Math.min(w / (hi[0] - lo[0]), h / (hi[1] - lo[1])), xy = (t) => { const q = project(t); return [(q[0] - c[0]) * s + w / 2, (q[1] - c[1]) * s + h / 2, q[2]]; };
  const X = p.nx + 1, Y = p.ny + 1, Z = p.nz + 1, node = (n) => [Math.floor(n / (Y * Z)), Math.floor(n / Z) % Y, n % Z], fix = [], load = [], F = [0, 0, 0];
  out[id] = { dims, nn: X * Y * (p.nz + 1), flen: p.f.length, fixlen: p.fixed.length };
  const st = p.f.length / (X * Y * (p.nz + 1));
  for (let n = 0; n < X * Y * (p.nz + 1); n++) { const f = [0, 1, 2].map((k) => p.f[st * n + k]); if (p.fixed[st * n] || p.fixed[st * n + 1] || p.fixed[st * n + 2]) fix.push(xy(node(n))); if (f.some((x) => x)) { load.push(xy(node(n))); f.forEach((x, k) => F[k] += x); } }
  // patches: connected sets of nodes; a node is visible if no active voxel lies between it and the viewer
  const solid = (q) => { const [x, y, k] = q.map(Math.floor); return x >= 0 && y >= 0 && k >= 0 && x < p.nx && y < p.ny && k < p.nz && p.type[(x * p.ny + y) * p.nz + k]; };
  const seen = (t) => { for (let s = 1.2; s < 260; s += .5) if (solid(t.map((x, i) => x + s * z[i]))) return 0; return 1; };
  const groups = (test) => { const left = new Set(); for (let n = 0; n < X * Y * (p.nz + 1); n++) if (test(n)) left.add(n); const G = []; while (left.size) { const q = [left.values().next().value], g = []; left.delete(q[0]); while (q.length) { const n = q.pop(); g.push(n); for (let dz = -2; dz < 3; dz++) for (let dy = -2; dy < 3; dy++) for (let dx = -2; dx < 3; dx++) { const m = n + dz + Z * (dy + Y * dx); if (left.delete(m)) q.push(m); } } G.push(g); } return G.map((g) => { const T = g.map(node), P = T.map(xy), V = T.map(seen), k = V.reduce((a, b) => a + b, 0), use = P.filter((_, i) => k ? V[i] : 1); return { n: g.length, visible: k / g.length, at: [0, 1].map((d) => use.reduce((a, x) => a + x[d], 0) / use.length) }; }); };
  out[id].supports = groups((n) => p.fixed[st * n] || p.fixed[st * n + 1] || p.fixed[st * n + 2]); out[id].loads = groups((n) => p.f[st * n] || p.f[st * n + 1] || p.f[st * n + 2]);
  const o = xy([0, 0, 0]), e = xy(F); Object.assign(out[id], { st, nfix: fix.length, nload: load.length, F, dir: [e[0] - o[0], e[1] - o[1]].map((x) => x / Math.hypot(e[0] - o[0], e[1] - o[1])), inplane: Math.hypot(e[0] - o[0], e[1] - o[1]) / s });
}
fs.writeFileSync('marcas.json', JSON.stringify(out)); for (const i in out) { console.log(i, JSON.stringify(out[i])); }
