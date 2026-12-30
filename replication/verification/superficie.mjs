// Item G of PROTOCOL.md: compliance of the STL surface saved by the page against that of the binary voxel design, on grids 1 to 4 times finer.
// Usage: node superficie.mjs <out.json> <two|single> <m>...
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { gpu, problem, BandSimp, setE, Op64, solve64, parseTopVoxel } from './lib.mjs';
import { readStl, weld, analyse } from '../../site/src-app/src/stl.js'; import { makeGrid, toVoxelMesh, voxelize, components } from '../../site/src-app/src/voxel.js';
const [out, which, ...ms] = process.argv.slice(2), W = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), R = `${W}/replication/bellcrank/${which}_design`, bytes = (f) => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const part = weld(readStl(bytes(`${W}/site/src-app/exemplo-balancim.stl`))), g = makeGrid(part.V, 128), D = parseTopVoxel(fs.readFileSync(R + '.TopVoxel', 'utf8')), stl = weld(readStl(bytes(R + '.stl'))), sa = analyse(stl), vox = toVoxelMesh(stl, g), [NX, NY, NZ] = g.dims;
const cut = new Uint8Array(NX * NY * NZ); for (const i of D.solid) { const k = i - 1, y = NY - 1 - k % NY, x = Math.floor(k / NY) % NX, z = Math.floor(k / (NY * NX)); cut[(x * NY + y) * NZ + z] = 1; }
// bores of the part: axis along the thickness (z of the grid), radius from the vertices of the input mesh nearest to the axis
const wm = toVoxelMesh(part, g), bore = (X, Z) => { const c = g.toVoxel([X, 0, Z]); let r = Infinity; for (let i = 0; i < wm.V.length; i += 3) r = Math.min(r, Math.hypot(wm.V[i] - c[0], wm.V[i + 1] - c[1])); return { x: c[0], y: c[1], r }; };
const S = bore(28, 30), L = [{ ...bore(142, 24), d: [0, -.5, 0] }, { ...bore(40, 104), d: [-.5, 0, 0] }], device = await gpu(), res = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out)) : {}; console.log('radii, mm', [S, ...L].map((b) => (b.r * g.h).toFixed(3)).join(' '), 'closed', sa.open === 0);
const up = (n) => Math.max(16, Math.ceil(n / 16) * 16);
function build(m, solid) { // solid(x, y, z) on the grid m times finer
  const nx = up(NX * m), ny = up(NY * m), nz = up(NZ * m), type = new Uint8Array(nx * ny * nz), nn = (nx + 1) * (ny + 1) * (nz + 1), fixed = new Uint8Array(3 * nn), w = L.map(() => new Float64Array(0)), hit = [[], [], []]; let nAct = 0;
  for (let x = 0; x < NX * m; x++) for (let y = 0; y < NY * m; y++) for (let z = 0; z < NZ * m; z++) if (solid(x, y, z)) { type[(x * ny + y) * nz + z] = 1; nAct++; [S, ...L].forEach((b, i) => { if (Math.hypot((x + .5) / m - b.x, (y + .5) / m - b.y) <= b.r + 2) hit[i].push([x, y, z]); }); }
  const nodes = ([x, y, z]) => { const o = []; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) o.push(((x + a) * (ny + 1) + y + b) * (nz + 1) + z + c); return o; }, f = new Float64Array(3 * nn);
  for (const v of hit[0]) for (const n of nodes(v)) fixed.fill(1, 3 * n, 3 * n + 3); L.forEach((b, i) => { for (const v of hit[i + 1]) for (const n of nodes(v)) for (let c = 0; c < 3; c++) f[3 * n + c] += b.d[c] / hit[i + 1].length / 8; });
  return { nx, ny, nz, nel: type.length, nn, type, fixed, f: Float32Array.from(f), nAct, nPas: 0, nFree: nAct, vfFree: 1, hit: hit.map((h) => h.length) };
}
async function compliance(p) { // bodies that touch no support are left out, as on the page
  const { label, sizes } = components(p.type, [p.nx, p.ny, p.nz]), held = new Set(); for (let e = 0; e < p.nel; e++) if (label[e] && !held.has(label[e])) { const z = e % p.nz, q = Math.floor(e / p.nz), y = q % p.ny, x = Math.floor(q / p.ny); if (p.fixed[3 * ((x * (p.ny + 1) + y) * (p.nz + 1) + z)]) held.add(label[e]); }
  let loose = 0; for (let e = 0; e < p.nel; e++) if (label[e] && !held.has(label[e])) { p.type[e] = 0; loose++; } p.nAct -= loose; p.nFree = p.nAct;
  const o = new BandSimp(device, p, {}), one = Float32Array.from(p.type), op = new Op64(p, one); setE(o, one, one); const q = await o.solve({ tol: 1e-3, maxit: 600 }), [u] = await o.readU(), s = await solve64(o, op, p.f, u); o.destroy(); return { C64: s.c, relres64: s.relres, cg: q.iters, voxels: p.nAct, loose, volume: p.nAct * (g.h / +p.m) ** 3, region: p.hit };
}
for (const m of ms.map(Number)) {
  const occ = voxelize({ V: vox.V.map((v) => v * m), T: vox.T }, g.dims.map((n) => n * m), true), ny = NY * m, nz = NZ * m, at = Math.floor;
  for (const [n, f] of [['voxels', (x, y, z) => cut[(at(x / m) * NY + at(y / m)) * NZ + at(z / m)]], ['stl', (x, y, z) => occ[(x * ny + y) * nz + z]]]) { const k = `${which}_${n}_${m}`; if (res[k]) continue; const p = build(m, f); p.m = m; res[k] = await compliance(p); console.log(k, JSON.stringify(res[k])); fs.writeFileSync(out, JSON.stringify(res, null, 1)); }
  if (m === 1 && !res[which + '_page']) { const p = problem(R + '.TopVoxel'); p.type = Uint8Array.from(p.type, (t) => +!!t); p.nPas = 0; p.nFree = p.nAct; p.hit = null; p.m = 1; res[which + '_page'] = await compliance(p); console.log(which + '_page', JSON.stringify(res[which + '_page'])); fs.writeFileSync(out, JSON.stringify(res, null, 1)); }
}
res.stl = { ...(res.stl ?? {}), [which]: { volume: sa.volume, closed: sa.open === 0, triangles: stl.T.length / 3 } }; fs.writeFileSync(out, JSON.stringify(res, null, 1)); process.exit(0);
