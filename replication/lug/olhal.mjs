// Lug with other volume fractions and loads. Usage: node olhal.mjs <out dir> <name:V:loads>...   loads: a, v or ab (two separate cases); single grid, 60 steps
import { create, globals } from 'webgpu'; import fs from 'node:fs'; import { parseTopVoxel, topVoxelProblem, designTopVoxel, occupancyFrom } from '../../src/topvoxel.js'; import { BandSimp } from '../../src/band.js'; import { surfaceNets } from '../../src/malha.js'; import { checkDesign } from '../../site/src-app/src/voxel.js';
Object.assign(globalThis, globals); const D = 'replication/lug/', [out, ...opts] = process.argv.slice(2), _ = fs.mkdirSync(out, { recursive: true }), gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter({ powerPreference: 'high-performance' }), device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
const W = 900, H = 706, dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], az = -.48, el = .31, U = [Math.cos(az), 0, -Math.sin(az)], V = [-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el)], Z = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]; let view;
function render(p, o, file) {
  const { pos, nrm, idx } = surfaceNets([p.nx, p.ny, p.nz], o, { blur: 1 }), P = []; let lo = [1e9, 1e9], hi = [-1e9, -1e9];
  for (let i = 0; i < pos.length; i += 3) { const t = [pos[i], pos[i + 1], pos[i + 2]], n = [nrm[i], nrm[i + 1], nrm[i + 2]], q = [dot(t, U), -dot(t, V), dot(t, Z)]; let k = [dot(n, U), -dot(n, V), dot(n, Z)]; if (k[2] < 0) k = k.map((v) => -v); P.push([...q, .42 + .62 * Math.max(0, dot(k, [-.48, -.7, .5])) + .22 * Math.max(0, dot(k, [.84, -.4, -.34]))]); for (let d = 0; d < 2; d++) { lo[d] = Math.min(lo[d], q[d]); hi[d] = Math.max(hi[d], q[d]); } }
  view ??= { c: lo.map((v, i) => (v + hi[i]) / 2), s: .94 * Math.min(W / (hi[0] - lo[0]), H / (hi[1] - lo[1])) }; for (const t of P) { t[0] = (t[0] - view.c[0]) * view.s + W / 2; t[1] = (t[1] - view.c[1]) * view.s + H / 2; }
  const B = new Float32Array(W * H).fill(-1e9), px = new Uint8Array(3 * W * H).fill(255), col = [38, 129, 175];
  for (let i = 0; i < idx.length; i += 3) { const A = P[idx[i]], b = P[idx[i + 1]], C = P[idx[i + 2]], dx = b[0] - A[0], dy = b[1] - A[1], ex = C[0] - A[0], ey = C[1] - A[1], det = dx * ey - dy * ex; if (Math.abs(det) < 1e-9) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(A[1], b[1], C[1]))); y <= Math.min(H - 1, Math.max(A[1], b[1], C[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(A[0], b[0], C[0]))); x <= Math.min(W - 1, Math.max(A[0], b[0], C[0])); x++) { const s = ((x - A[0]) * ey - (y - A[1]) * ex) / det, t = ((y - A[1]) * dx - (x - A[0]) * dy) / det, r = 1 - s - t; if (Math.min(r, s, t) < -1e-7) continue; const l = x + W * y, d = r * A[2] + s * b[2] + t * C[2]; if (d > B[l]) { B[l] = d; const c = r * A[3] + s * b[3] + t * C[3]; for (let k = 0; k < 3; k++) px[3 * l + k] = Math.min(255, col[k] * c + 14); } } }
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), Buffer.from(px)]));
}
for (const q of opts) {
  const [name, v, loads] = q.split(':'), text = fs.readFileSync(D + ({ a: 'lug_load1', b: 'lug_load2' }[loads[0]] ?? loads[0]) + '.TopVoxel', 'utf8'), prob = topVoxelProblem(parseTopVoxel(text), { v0Active: +v });
  if (!view) render(prob, Float32Array.from(prob.type, (t) => +!!t), out + '/domain.ppm');
  if (loads.length > 1) prob.cases = [...loads].map((l) => ({ f: topVoxelProblem(parseTopVoxel(fs.readFileSync(D + ({ a: 'lug_load1', b: 'lug_load2' }[l] ?? l) + '.TopVoxel', 'utf8')), { v0Active: +v }).f, w: 1 / loads.length }));
  const opt = new BandSimp(device, prob, {}), hist = []; for (let k = 0; k < 60; k++) { const r = await opt.step({ tol: 1e-3, maxit: 300 }); hist.push([r.c, r.change, r.cg, r.relres]); }
  const des = designTopVoxel(text, prob, await opt.readX('xPhys')), o = occupancyFrom(prob, parseTopVoxel(des)); fs.writeFileSync(`${out}/${name}.TopVoxel`, des); render(prob, o, `${out}/${name}.ppm`);
  // solid voxels in a section through the four legs, 20 voxels above the base, front (x < 0) and rear (x > 0)
  let s = [0, 0]; const { nx, ny, nz } = prob; for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) s[+(x >= 56)] += o[(x * ny + 20) * nz + z] > .5;
  console.log(name, 'V', v, 'C', hist[59][0].toFixed(5), 'dx', hist[59][1].toFixed(3), 'misses', hist.filter((h) => h[3] > 1e-3).length, 'seção a 20 voxels: esquerda', s[0], 'direita', s[1], JSON.stringify(checkDesign(prob, o))); opt.destroy();
}
process.exit(0);
