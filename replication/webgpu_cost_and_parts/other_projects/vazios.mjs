// Compliance of a binary design in double precision with the removed voxels at E_min = 1e-4 and without them. Usage: node vazios.mjs <dir of the fields> <name>...
import fs from 'node:fs'; import { gpu, BandSimp, setE, Op64, solve64, modulus, f32 } from '../painel27/lib.mjs'; import { binaryDesign } from '../../site/src-app/src/voxel.js'; import { estrutura, linha, deX } from '../painel33/outros/casos.mjs';
const [dir, ...names] = process.argv.slice(2), device = await gpu();
for (const n of names) { const r = JSON.parse(fs.readFileSync(`${dir}/${n}.json`)), g = r.grid, e5 = /^(fea|tof5)/.test(n), p = e5 ? linha(...g, .3) : estrutura(g[0] / 64), v = f32(`${dir}/${n}.f32`), x = r.code === 'tofweb3d' ? v : deX(p, v, g), occ = binaryDesign(p, x), o = new BandSimp(device, p, { rmin: 1.5 }), out = [];
  for (const emin of [1e-4, 1e-9]) { const E = modulus(p, occ, 3, emin); setE(o, E, occ); await o.solve({ tol: 1e-3, maxit: 900 }); const [u] = await o.readU(), c = await solve64(o, new Op64(p, E), p.f, u); out.push([emin, c.c.toFixed(5), c.relres.toExponential(1)]); }
  console.log(n, JSON.stringify(out), 'recorded', JSON.parse(fs.readFileSync(`${dir}/${n}.c64.json`)).binary.toFixed(5)); o.destroy(); }
process.exit(0);
