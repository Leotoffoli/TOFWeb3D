// P-16: the loaded node of file 43149 at s = 2 that the single-grid design leaves without material. Usage: node no_perdido.mjs
import fs from 'node:fs'; import { parseTopVoxel, topVoxelProblem } from '../../src/topvoxel.js';
const f32 = (f) => new Float32Array(new Uint8Array(fs.readFileSync(f)).buffer), W = new URL('../..', import.meta.url).pathname, tx = fs.readFileSync(`${W}/ladder/thingi_43149_x2.TopVoxel`, 'utf8'), p = topVoxelProblem(parseTopVoxel(tx), { v0Active: .4 });
for (const run of ['full', 'site']) {
  const x = f32(`${W}/replication/fields/m4/1_${run}_thingi_43149_x2.f32`), free = []; for (let e = 0; e < p.nel; e++) if (p.type[e]) free.push(e); const s = free.map((e) => x[e]).sort((a, b) => b - a), cut = s[Math.round(.4 * p.nAct) - 1]; let loaded = 0; const lost = [], best = [];
  for (let n = 0; n < p.nn; n++) if (p.f[3 * n] || p.f[3 * n + 1] || p.f[3 * n + 2]) {
    loaded++; const NZ = p.nz + 1, NY = p.ny + 1, z = n % NZ, y = Math.floor(n / NZ) % NY, X = Math.floor(n / NZ / NY), d = [];
    for (let i = 0; i < 8; i++) { const a = X - (i & 1), b = y - (i >> 1 & 1), c = z - (i >> 2); if (a < 0 || b < 0 || c < 0 || a >= p.nx || b >= p.ny || c >= p.nz) continue; const e = (a * p.ny + b) * p.nz + c; if (p.type[e]) d.push(x[e]); }
    const m = Math.max(...d); best.push(m); if (m < cut) lost.push({ node: [X, y, z], voxels: d.map((v) => +v.toFixed(5)), load: Math.hypot(p.f[3 * n], p.f[3 * n + 1], p.f[3 * n + 2]) });
  }
  best.sort((a, b) => a - b); console.log(run, 'threshold', cut.toFixed(5), 'loaded nodes', loaded, 'lost', JSON.stringify(lost), 'lowest best densities', best.slice(0, 6).map((v) => v.toFixed(3)).join(' '), 'median', best[loaded >> 1].toFixed(3));
}
