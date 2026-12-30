// Item C of PROTOCOL.md: compliance of the binary designs of the 27 single-grid runs on grids 1, 2 and 3 times finer, for the same continuous problem.
// Every voxel of the design that touches a supported node is held; the force of a loaded node is shared by the voxels of the design that touch it and
// spread over their volume. Usage: node malhas31.mjs <out.json> <largest design for factor 3> <id>...
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { gpu, problem, BandSimp, setE, Op64, solve64, f32, json } from '../verification/lib.mjs';
const [out, most, ...ids] = process.argv.slice(2), W = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), res = fs.existsSync(out) ? json(out) : {}, device = await gpu(), up = (n) => Math.max(16, Math.ceil(n / 16) * 16);
for (const id of ids) {
  const p = problem(`${W}/parts/thingi_${id}.TopVoxel`), x = f32(`${W}/replication/fields/dell/1_full_thingi_${id}.f32`), act = [], { nx, ny, nz } = p; for (let e = 0; e < p.nel; e++) if (p.type[e]) act.push(e);
  const S = act.sort((a, b) => (x[b] - x[a]) || (a - b)).slice(0, Math.round(.4 * p.nAct)), node = (X, Y, Z) => (X * (ny + 1) + Y) * (nz + 1) + Z, at = (e) => { const z = e % nz, q = (e - z) / nz, y = q % ny; return [(q - y) / ny, y, z]; };
  const of = new Map(), hold = new Map(); // loaded node -> voxels of the design that touch it; held voxels and their directions
  for (const e of S) { const [X, Y, Z] = at(e); for (let k = 0; k < 8; k++) { const n = node(X + (k >> 2), Y + (k >> 1 & 1), Z + (k & 1)); for (let c = 0; c < 3; c++) if (p.fixed[3 * n + c]) hold.set(e, (hold.get(e) ?? 0) | 1 << c); if (p.f[3 * n] || p.f[3 * n + 1] || p.f[3 * n + 2]) of.set(n, [...(of.get(n) ?? []), e]); } }
  const force = new Map(); for (const [n, v] of of) for (const e of v) { const F = force.get(e) ?? [0, 0, 0]; for (let c = 0; c < 3; c++) F[c] += p.f[3 * n + c] / v.length; force.set(e, F); }
  let loaded = 0; for (let n = 0; n < p.nn; n++) if (p.f[3 * n] || p.f[3 * n + 1] || p.f[3 * n + 2]) loaded++; const r = res[id] ??= { design: S.length, held: hold.size, loaded_voxels: force.size, loaded_nodes: loaded, detached: loaded - of.size, C: {} };
  for (const m of S.length <= +most ? [1, 2, 3] : [1, 2]) {
    if (r.C[m]) continue; let lo = [1e9, 1e9, 1e9], hi = [0, 0, 0]; for (const e of S) at(e).forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v + 1); });
    const [mx, my, mz] = hi.map((v, i) => up((v - lo[i]) * m)), nn = (mx + 1) * (my + 1) * (mz + 1), type = new Uint8Array(mx * my * mz), fixed = new Uint8Array(3 * nn), f = new Float64Array(3 * nn);
    for (const e of S) { const [X, Y, Z] = at(e).map((v, i) => (v - lo[i]) * m), h = hold.get(e), F = force.get(e);
      for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) for (let c = 0; c < m; c++) { const i = X + a, j = Y + b, l = Z + c; type[(i * my + j) * mz + l] = 1; if (h || F) for (let k = 0; k < 8; k++) { const n = 3 * (((i + (k >> 2)) * (my + 1) + j + (k >> 1 & 1)) * (mz + 1) + l + (k & 1)); for (let q = 0; q < 3; q++) { if (h & 1 << q) fixed[n + q] = 1; if (F) f[n + q] += F[q] / 8 / m ** 3; } } } }
    const n = S.length * m ** 3, q = { nx: mx, ny: my, nz: mz, nel: type.length, nn, type, fixed, f: Float32Array.from(f), nAct: n, nPas: 0, nFree: n, vfFree: 1 }, o = new BandSimp(device, q, {}), one = Float32Array.from(type), op = new Op64(q, one); setE(o, one, one);
    const s = await o.solve({ tol: 1e-3, maxit: 600 }), [u] = await o.readU(), z = await solve64(o, op, q.f, u); o.destroy(); await device.queue.onSubmittedWorkDone(); r.C[m] = { C64: m * z.c, relres64: z.relres, cg: s.iters, voxels: n }; fs.writeFileSync(out, JSON.stringify(res, null, 1));
  }
  const c = Object.entries(r.C).map(([, v]) => v.C64); console.log(id, S.length, 'held', r.held, 'loaded', r.loaded_voxels, 'detached', r.detached, c.map((v) => (100 * (v / c[0] - 1)).toFixed(3) + '%').join(' '), Object.values(r.C).map((v) => v.relres64.toExponential(1)).join(' '));
}
process.exit(0);
