// Item B of PROTOCOL.md. Usage: node provas.mjs <dell|refined|binary|stopped|beams|loose|alldirect> <out.json> [ids...]
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { gpu, problem, direct, BandSimp, setE, modulus, Op64, solve64, dot, f32, json, parseTopVoxel, topVoxelProblem } from '../verification/lib.mjs'; import { check } from '../../src/check.js'; import { check32bits } from './check32.js';
const [set, out, ...ids] = process.argv.slice(2), W = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), res = fs.existsSync(out) ? json(out) : {}, device = await gpu(), pct = (v) => (100 * v).toFixed(6) + '%';
const part = (id) => problem(`${W}/parts/thingi_${id}.TopVoxel`), copy = (o, u) => device.queue.writeBuffer(o.cases[0].x, 0, u), idle = () => device.queue.onSubmittedWorkDone();
const cold = async (o, maxit = 300) => { await idle(); const t = performance.now(), q = await o.solve({ tol: 1e-3, maxit }); return { u: (await o.readU())[0], rec: q.relres, cg: q.iters, ms: performance.now() - t }; };
// double-precision reference: the bound of Eq. (7) for a displacement refined to a residual of 1e-10
async function reference(o, prob, E, u) { const op = new Op64(prob, E), s = await solve64(o, op, prob.f, u), f = Float64Array.from(prob.f, (v, i) => op.free[i] ? v : 0), fu = dot(f, s.u); return { C: fu * (fu / dot(s.u, op.apply(s.u))), relres: s.relres }; }
async function judge(key, o, prob, E, sols, ref) {
  ref ??= await reference(o, prob, E, sols.difference?.u ?? Object.values(sols)[0].u); const r = res[key] = { n: prob.nAct, ref, sol: {} };
  for (const [n, s] of Object.entries(sols)) {
    copy(o, s.u); await idle(); const t = performance.now(), c = await check(o); const ms = performance.now() - t; copy(o, s.u); const b = await check32bits(o); r.sol[n] = { rec: s.rec, cg: s.cg, ms_solve: s.ms, ms_check: ms, check: c, single: { L1: b.first, L2: b.compliance, U: b.high } };
    console.log(key, n, c.compliance <= ref.C && ref.C <= c.high ? 'inside' : 'OUTSIDE', c.met ? '' : 'NOT MET', 'f.u', pct(c.reported / ref.C - 1), 'low', pct(c.compliance / ref.C - 1), 'high', pct(c.high / ref.C - 1), '| single low', pct(b.compliance / ref.C - 1), 'high', pct(b.high / ref.C - 1), `| ${s.ms.toFixed(0)} + ${ms.toFixed(0)} ms`, ref.relres < 1e-10 ? '' : 'reference ' + ref.relres.toExponential(1));
  }
  fs.writeFileSync(out, JSON.stringify(res, null, 1));
}
const uniform = (p) => new Float32Array(p.nel).fill(p.vfFree), final = (id, dir = 'm4', run = 'full') => f32(`${W}/replication/fields/${dir}/1_${run}_thingi_${id}.f32`);
async function two(prob, fields) { // solves from zero with each form; the corrections and the reference use the difference form
  const todo = Object.entries(fields).filter(([k]) => !res[k]), ud = {}; if (!todo.length) return; const d = direct(device, prob, {}); for (const [k, x] of todo) { setE(d, modulus(prob, x), x); await cold(d); ud[k] = await cold(d); } d.destroy(); for (let i = 0; i < 20; i++) { await idle(); await new Promise((r) => setTimeout(r, 50)); }
  const o = new BandSimp(device, prob, {}); for (const [k, x] of todo) { const E = modulus(prob, x); setE(o, E, x); await cold(o); await judge(k, o, prob, E, { difference: await cold(o), direct: ud[k] }); } o.destroy(); await idle();
}
function boxes(X, Y, Z, solid, load) { // one end fixed at x = 0, transverse load on the edge x = X, y = 0
  const node = (x, y, z) => 1 + Y - y + (Y + 1) * (x + z * (X + 1)), fixed = [], loads = []; for (let z = 0; z <= Z; z++) { for (let y = 0; y <= Y; y++) fixed.push(node(0, y, z) + ' 1 1 1'); loads.push(node(X, 0, z) + ' 0 -1 0'); }
  return topVoxelProblem(parseTopVoxel(['#Voxel Model Box', 'Version: 1.0', `Resolution: ${X} ${Y} ${Z}`, 'Density values: 0', 'Solid voxels: ' + X * Y * Z, ...Array.from({ length: X * Y * Z }, (_, i) => i + 1), 'Passive elements: 0', 'Fixations: ' + fixed.length, ...fixed, 'Loads: ' + loads.length, ...loads, ''].join('\n')), { v0Active: .3 });
}
if (set === 'dell') for (const id of ids) await two(part(id), { [`${id}_full`]: final(id, 'dell'), [`${id}_site`]: final(id, 'dell', 'site') });
if (set === 'refined') for (const id of ids) { const p = problem(`${W}/ladder/thingi_${id}.TopVoxel`); await two(p, { [`${id}_1`]: uniform(p), [`${id}_60`]: final(id) }); }
if (set === 'beams') for (const X of [80, 160, 320, 480, 640]) { const p = boxes(X, 8, 8); await two(p, { ['beam_' + X]: new Float32Array(p.nel).fill(.3) }); }
if (set === 'loose') for (const m of [1e-2, 1e-4, 1e-6]) {
  const p = boxes(33, 16, 16), o = new BandSimp(device, p, {}), E = new Float32Array(p.nel); for (let e = 0; e < p.nel; e++) if (p.type[e]) { const x = Math.floor(e / (p.ny * p.nz)); E[e] = x === 16 ? m : 1; } setE(o, E); await judge('loose_' + m, o, p, E, { difference: await cold(o) }); o.destroy();
}
if (set === 'binary') for (const id of ids) {
  const p = part(id), x = final(id), act = []; for (let e = 0; e < p.nel; e++) if (p.type[e]) act.push(e); const s = new Float32Array(p.nel); for (const e of act.sort((a, b) => (x[b] - x[a]) || (a - b)).slice(0, Math.round(.4 * p.nAct))) s[e] = 1;
  const o = new BandSimp(device, p, {}), E = modulus(p, s); setE(o, E, s); await cold(o); await judge('binary_' + id, o, p, E, { difference: await cold(o) }); o.destroy(); await idle();
}
if (set === 'stopped') for (const id of ids) { const p = part(id), o = new BandSimp(device, p, {}); for (const [k, x] of [['uniform', uniform(p)], ['final', final(id)]]) { const E = modulus(p, x), sols = {}; setE(o, E, x); for (const m of [2, 5, 10, 20]) sols['stop' + m] = await cold(o, m); await judge(`${id}_${k}`, o, p, E, sols, await reference(o, p, E, (await cold(o)).u)); } o.destroy(); await idle(); }
if (set === 'alldirect') for (const id of ids) { const p = part(id), o = new BandSimp(device, p, {}), d = direct(device, p, {}); for (const [k, x] of [['uniform', uniform(p)], ['final', final(id)]]) { const E = modulus(p, x); setE(o, E, x); const ref = await reference(o, p, E, (await cold(o)).u); setE(d, E, x); await judge(`${id}_${k}`, d, p, E, { direct: await cold(d) }, ref); } o.destroy(); d.destroy(); await idle(); }
process.exit(0);
