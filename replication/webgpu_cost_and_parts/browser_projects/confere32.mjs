// Double-precision compliance of the last fields of the runs of item E. Usage: node confere32.mjs <dir>; the page of Neravox writes the modulus, the present code the filtered density
import fs from 'node:fs'; import { gpu, BandSimp, setE, Op64, solve64, modulus, f32 } from '../../verification/lib.mjs'; import { viga } from '../neravox/viga.js';
const dir = process.argv[2], device = await gpu(), out = {}, opts = { rmin: 1.5, emin: 1e-6 };
for (const [X, Y, Z] of [[32, 16, 16], [48, 24, 24]]) { const prob = viga(X, Y, Z, .3), o = new BandSimp(device, prob, opts);
  for (const code of ['neravox', 'tof']) for (const r of [1, 2, 3]) { const file = `${dir}/${code}_${X}_${r}.f32`; if (!fs.existsSync(file)) continue; const v = f32(file); let x, E;
    if (code === 'neravox') { x = new Float32Array(prob.nel); E = new Float32Array(prob.nel); for (let i = 0; i < X; i++) for (let j = 0; j < Y; j++) for (let k = 0; k < Z; k++) { const e = (i * prob.ny + j) * prob.nz + k, m = v[i + X * (j + Y * k)]; E[e] = m; x[e] = Math.cbrt(Math.max(0, (m - 1e-6) / (1 - 1e-6))); } } else { x = v; E = modulus(prob, x, 3, 1e-6); }
    let s = 0, g = 0; for (let e = 0; e < prob.nel; e++) if (prob.type[e]) { s += x[e]; g += 4 * x[e] * (1 - x[e]); } setE(o, E, x); await o.solve({ tol: 1e-3, maxit: 600 }); const [u] = await o.readU(), c = await solve64(o, new Op64(prob, E), prob.f, u); out[`${code}_${X}_${r}`] = { C64: c.c, relres64: c.relres, volume: s / prob.nAct, grey: g / prob.nAct }; console.log(code, X, r, c.c.toFixed(5), c.relres.toExponential(1), (s / prob.nAct).toFixed(4)); }
  o.destroy(); }
fs.writeFileSync(`${dir}/campos64.json`, JSON.stringify(out, null, 1)); process.exit(0);
