// Item A of PROTOCOL.md. Usage: node volume32.mjs <out dir> <fraction> <file.TopVoxel>...
import fs from 'node:fs'; import path from 'node:path'; import { gpu, BandSimp, setE, Op64, solve64, parseTopVoxel, topVoxelProblem } from '../verification/lib.mjs';
const [dir, fraction, ...files] = process.argv.slice(2), V = +fraction, device = await gpu(); fs.mkdirSync(dir, { recursive: true });
export const rank = (prob, x, v) => { const act = []; for (let e = 0; e < prob.nel; e++) if (prob.type[e]) act.push(e); return act.sort((a, b) => (x[b] - x[a]) || (a - b)).slice(0, Math.round(v * prob.nAct)); };
async function reference(prob, set) { // compliance of a solid alone, in double precision
  const type = new Uint8Array(prob.nel); for (const e of set) type[e] = 1; const p = { ...prob, type, nAct: set.length, nFree: set.length, nPas: 0 }, o = new BandSimp(device, p, {}), one = Float32Array.from(type), op = new Op64(p, one);
  let loose = 0; for (let i = 0; i < p.f.length; i++) if (p.f[i] && !op.free[i] && !p.fixed[i]) loose++;
  let r = { loose }; if (!loose) { setE(o, one, one); await o.solve({ tol: 1e-3, maxit: 600 }); const [u] = await o.readU(), s = await solve64(o, op, p.f, u); r = { loose, C64: s.c, relres64: s.relres }; } o.destroy(); return r;
}
for (const file of files) {
  const id = path.basename(file).replace(/^thingi_|\.TopVoxel$/g, ''), name = `${dir}/${id}_${fraction}`; if (fs.existsSync(name + '.json')) continue;
  const prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(file, 'utf8')), { v0Active: V }), opt = new BandSimp(device, prob, { emin: 1e-4 }), hist = []; let r; const t = performance.now();
  for (let k = 1; k <= 60; k++) { r = await opt.step({ tol: 1e-3, maxit: 300 }); hist.push([r.c, r.change, r.cg, r.relres]); }
  const seconds = (performance.now() - t) / 1000, x = await opt.readX('xPhys'); opt.destroy(); let vol = 0; for (let e = 0; e < prob.nel; e++) if (prob.type[e]) vol += x[e];
  const binary = await reference(prob, rank(prob, x, V)), solid = V === .4 ? await reference(prob, rank(prob, x, 1)) : undefined;
  fs.writeFileSync(name + '.f32', Buffer.from(x.buffer)); fs.writeFileSync(name + '.json', JSON.stringify({ id, V, device: device.about, when: new Date().toISOString(), seconds, nAct: prob.nAct, filtered_volume: vol / prob.nAct, binary, solid, misses: hist.filter((h) => h[3] > 1e-3).length, columns: ['c', 'change', 'cg', 'relres'], hist }));
  console.log(id, V, 'C', r.c.toFixed(5), 'binary', binary.C64?.toFixed(5) ?? 'loose ' + binary.loose, 'solid', solid?.C64?.toFixed(5) ?? '-', 'gap', binary.C64 ? (100 * (1 - binary.C64 / r.c)).toFixed(2) + '%' : '-', seconds.toFixed(1) + ' s');
}
process.exit(0);
