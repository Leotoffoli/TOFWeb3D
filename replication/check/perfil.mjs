// Time of one solve from zero, of the check and of one product in JavaScript, medians of five, M4 with no other work. Usage: node perfil.mjs <out.json> <id>...
import fs from 'node:fs'; import { performance } from 'node:perf_hooks'; import { gpu, problem, BandSimp, setE, modulus, f32 } from '../verification/lib.mjs'; import { check, operator } from '../../src/check.js';
const [out, ...ids] = process.argv.slice(2), W = new URL('../..', import.meta.url).pathname, d = await gpu(), res = {}, med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
for (const id of ids) {
  const p = problem(`${W}/parts/thingi_${id}.TopVoxel`), o = new BandSimp(d, p, {}), x = f32(`${W}/replication/fields/m4/1_full_thingi_${id}.f32`), E = modulus(p, x); setE(o, E, x); await o.solve({ tol: 1e-3 }); const T = { solve: [], check: [], product: [] };
  for (let k = 0; k < 5; k++) { let t = performance.now(); await o.solve({ tol: 1e-3 }); T.solve.push(performance.now() - t); t = performance.now(); await check(o); T.check.push(performance.now() - t); }
  const op = operator(p, E, .3), u = Float64Array.from((await o.readU())[0]); await op.apply(u); for (let k = 0; k < 5; k++) { const t = performance.now(); await op.apply(u); T.product.push(performance.now() - t); }
  res[id] = { n: p.nAct, solve: med(T.solve), check: med(T.check), product: med(T.product) }; console.log(id, JSON.stringify(res[id])); o.destroy();
}
fs.writeFileSync(out, JSON.stringify(res, null, 1)); process.exit(0);
