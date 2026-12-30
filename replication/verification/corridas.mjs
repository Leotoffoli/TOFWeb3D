// Items C2 and D of PROTOCOL.md: single-grid runs of 60 steps with one setting changed at a time, and the binary designs in double precision.
// Usage: node corridas.mjs <out dir> <variant> <file.TopVoxel>...
import fs from 'node:fs'; import path from 'node:path'; import { gpu, problem, direct, BandSimp, setE, modulus, Op64, solve64, f32, json } from './lib.mjs';
const [dir, variant, ...files] = process.argv.slice(2), device = await gpu(); fs.mkdirSync(dir, { recursive: true });
// sweeps in the order of Lebedev and Finogenov, which keeps the partial products small
const stable = (p, lo) => { let o = [1]; for (let m = 1; m < p; m *= 2) o = o.flatMap((i) => [i, 2 * m + 1 - i]); return o.map((k) => 1 / ((1 + lo) / 2 + (1 - lo) / 2 * Math.cos(Math.PI * (2 * k - 1) / (2 * p)))); };
const V = { base: {}, r10: { rmin: 1 }, r15: { rmin: 1.5 }, r25: { rmin: 2.5 }, sweeps: { coarsest: stable(256, 6e-5) }, direct: {} }[variant]; if (!V) throw Error(variant);
export const rankSolid = (prob, x) => { const act = []; for (let e = 0; e < prob.nel; e++) if (prob.type[e]) act.push(e); return act.sort((a, b) => (x[b] - x[a]) || (a - b)).slice(0, Math.round(.4 * prob.nAct)); };
for (const file of files) {
  const id = path.basename(file).replace(/^thingi_|\.TopVoxel$/g, ''), name = `${dir}/${id}_${variant}`; if (fs.existsSync(name + '.json')) continue;
  const prob = problem(file), opt = (variant === 'direct' ? direct : (d, p, o) => new BandSimp(d, p, o))(device, prob, { emin: 1e-4, ...V }), hist = []; let r;
  for (let k = 1; k <= 60; k++) { r = await opt.step({ tol: 1e-3, maxit: 300 }); hist.push([r.c, r.change, r.cg, r.relres]); }
  const x = await opt.readX('xPhys'); opt.destroy(); let grey = 0; for (let e = 0; e < prob.nel; e++) if (prob.type[e]) grey += 4 * x[e] * (1 - x[e]);
  // the binary solid is solved alone, as in the reanalysis; a loaded node without material is a failure
  const set = rankSolid(prob, x), type = new Uint8Array(prob.nel); for (const e of set) type[e] = 1; const p = { ...prob, type, nAct: set.length, nFree: set.length, nPas: 0 }, o = new BandSimp(device, p, {}), one = Float32Array.from(type), op = new Op64(p, one); let loose = 0; for (let i = 0; i < p.f.length; i++) if (p.f[i] && !op.free[i] && !p.fixed[i]) loose++;
  let solid = { loose }; if (!loose) { setE(o, one, one); await o.solve({ tol: 1e-3, maxit: 600 }); const [u] = await o.readU(), s = await solve64(o, op, p.f, u); solid = { loose, C64: s.c, relres64: s.relres }; } o.destroy();
  fs.writeFileSync(name + '.f32', Buffer.from(x.buffer)); fs.writeFileSync(name + '.json', JSON.stringify({ id, variant, device: device.about, when: new Date().toISOString(), nAct: prob.nAct, grey: grey / prob.nAct, solid, misses: hist.filter((h) => h[3] > 1e-3).length, columns: ['c', 'change', 'cg', 'relres'], hist }));
  console.log(id, variant, 'C', r.c.toFixed(5), 'solid', solid.C64?.toFixed(5) ?? 'loose ' + loose, 'gap', solid.C64 ? (100 * (1 - solid.C64 / r.c)).toFixed(2) + '%' : '-', 'grey', (grey / prob.nAct).toFixed(3), 'cg', hist.reduce((s, h) => s + h[2], 0));
}
process.exit(0);
