// Control of item A2: the check evaluated with the direct form. Usage: node controle.mjs <out.json> <id>...
import fs from 'node:fs'; import { selfcheck } from './selfcheck.mjs'; import { gpu, problem, direct, setE, f32, json } from './lib.mjs';
const [out, ...ids] = process.argv.slice(2), device = await gpu(), res = {};
for (const id of ids) { const prob = problem(`parts/thingi_${id}.TopVoxel`), o = direct(device, prob, {}); for (const run of ['full', 'site']) { const D = `replication/precision/fields/${id}_${run}`, m = json(D + '/meta.json'), a = json(D + '/analise.json');
  for (const k of Object.keys(m.steps)) { setE(o, f32(`${D}/E_${k}.bin`), f32(`${D}/xphys_${k}.bin`)); const s = await selfcheck(o, prob.f, f32(`${D}/u_colddirect_${k}.bin`)), C = a.steps[k].C64; res[`${id}_${run}_${k}`] = { C64: C, ...s }; console.log(id, run, k, 'f.u', (100 * (s.fu / C - 1)).toFixed(4), 'L1', (100 * (s.L1 / C - 1)).toFixed(4), 'L2', (100 * (s.L2 / C - 1)).toFixed(4), 'U', (100 * (s.U / C - 1)).toFixed(4)); } } o.destroy(); }
fs.writeFileSync(out, JSON.stringify(res, null, 1)); process.exit(0);
