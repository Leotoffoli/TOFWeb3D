// Items A, B and C1 of PROTOCOL.md. Usage: node autoconf.mjs <calib|dell|refined> <out.json> <ids...>
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { selfcheck } from './selfcheck.mjs'; import { gpu, problem, direct, BandSimp, setE, modulus, check32, check64, Op64, solve64, f32, json } from './lib.mjs';
const [set, out, ...ids] = process.argv.slice(2), H = path.dirname(fileURLToPath(import.meta.url)), W = path.join(H, '../..'), REP = process.env.REP || `${W}/..`;
const res = fs.existsSync(out) ? json(out) : {}, device = await gpu(), save = () => fs.writeFileSync(out, JSON.stringify(res, null, 1)), pct = (v) => (100 * v).toFixed(4) + '%'; console.log(device.about);
const say = (k, r) => console.log(k, 'C64', r.C64.toFixed(6), Object.entries(r.sol).map(([n, s]) => `${n}: res ${s.g.res.toExponential(2)}/${s.d.res.toExponential(2)} f.u ${pct(s.g.fu / r.C64 - 1)} L1 ${pct(s.s.L1 / r.C64 - 1)} L2 ${pct(s.s.L2 / r.C64 - 1)} U ${pct(s.s.U / r.C64 - 1)}`).join(' | '));
const cold = async (o) => { const q = await o.solve({ tol: 1e-3, maxit: 300 }), [u] = await o.readU(); return { u, rec: q.relres, cg: q.iters }; };
for (const id of ids) {
  if (set === 'calib') {
    const prob = problem(`${W}/parts/thingi_${id}.TopVoxel`), opt = new BandSimp(device, prob, {});
    for (const run of ['full', 'site']) {
      const D = `${W}/replication/precision/fields/${id}_${run}`, m = json(D + '/meta.json'), a = json(D + '/analise.json'); if (m.shape.join() !== [prob.nx, prob.ny, prob.nz].join()) throw Error('grid ' + id);
      for (const k of Object.keys(m.steps)) {
        const key = `${id}_${run}_${k}`; if (res[key]) continue; const E = f32(`${D}/E_${k}.bin`), op = new Op64(prob, E), r = { C64: a.steps[k].C64, relres64: a.steps[k].relres64, sol: {} }; setE(opt, E, f32(`${D}/xphys_${k}.bin`));
        for (const n of ['prod', 'colddiff', 'colddirect']) { const u = f32(`${D}/u_${n}_${k}.bin`); r.sol[n] = { g: await check32(opt, u), d: check64(op, prob.f, u), s: await selfcheck(opt, prob.f, u) }; } res[key] = r; say(key, r); save();
      }
    }
    opt.destroy(); continue;
  }
  // final fields recorded by Chrome on the Dell, or the uniform and the final field of the single-grid run on a refined grid
  const file = set === 'dell' ? `${W}/parts/thingi_${id}.TopVoxel` : `${W}/ladder/thingi_${id}.TopVoxel`, prob = problem(file), fields = {}, ud = {};
  if (set === 'dell') for (const run of ['full', 'site']) fields[`${id}_${run}`] = { x: f32(`${W}/replication/fields/dell/1_${run}_thingi_${id}.f32`), rec: json(`${REP}/series/dell/1_${run}_thingi_${id}.json`).hist.at(-1)[1] };
  else { const h = json(`${W}/replication/series/m4/1_full_thingi_${id}.json`).hist; fields[`${id}_1`] = { x: new Float32Array(prob.nel).fill(prob.vfFree), rec: h[0][1] }; fields[`${id}_60`] = { x: f32(`${W}/replication/fields/m4/1_full_thingi_${id}.f32`), rec: h.at(-1)[1] }; }
  // the solves of the direct form come first and alone, so that only one optimizer is in memory at a time
  for (const key of Object.keys(fields)) if (res[key]) delete fields[key]; if (!Object.keys(fields).length) continue;
  const dir = direct(device, prob, {}); for (const [key, { x }] of Object.entries(fields)) { if (x.length !== prob.nel) throw Error('size ' + key); setE(dir, modulus(prob, x)); ud[key] = await cold(dir); } dir.destroy(); await device.queue.onSubmittedWorkDone();
  const opt = new BandSimp(device, prob, {});
  for (const [key, { x, rec }] of Object.entries(fields)) {
    const E = modulus(prob, x), op = new Op64(prob, E), r = { n: prob.nAct, rec, sol: {} }; setE(opt, E, x); const a = await cold(opt), s = await solve64(opt, op, prob.f, a.u); Object.assign(r, { C64: s.c, relres64: s.relres, err_rec: rec / s.c - 1 });
    const b = ud[key]; for (const [n, w] of [['colddiff', a], ['colddirect', b]]) r.sol[n] = { rec: w.rec, cg: w.cg, g: await check32(opt, w.u), d: check64(op, prob.f, w.u), s: await selfcheck(opt, prob.f, w.u) };
    // item A3: one number that predicts the error of the direct form, from the displacement of the difference form
    let t = 0; for (let i = 0; i < op.n; i++) { let q = 0; for (let c = 0; c < 3; c++) { let m = 0; for (let j = 0; j < 8; j++) m += a.u[op.base[i] + op.off[j] + c]; q += (m / 8) ** 2; } t += op.E[i] * q; } r.trans = t / r.C64;
    if (set === 'dell') { const E1 = modulus(prob, x, 1), o1 = new Op64(prob, E1); setE(opt, E1); const c1 = await cold(opt), s1 = await solve64(opt, o1, prob.f, c1.u); r.p1 = { C64: s1.c, relres64: s1.relres }; }
    res[key] = r; say(key, r); console.log('   recorded', pct(r.err_rec), r.p1 ? 'p=1 ' + r.p1.C64.toFixed(5) : '', 'trans', r.trans.toExponential(3)); save();
  }
  opt.destroy();
}
process.exit(0);
