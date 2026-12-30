// Item G of PROTOCOL.md. Usage: node provas.mjs <layers|dell|refined|binary|field|stopped|beams|loose|directbeams|alldirect> <out.json> [ids...]
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { gpu, problem, direct, BandSimp, setE, modulus, Op64, solve64, dot, ke64, f32, json, parseTopVoxel, topVoxelProblem } from '../verification/lib.mjs'; import { check } from '../../src/check.js'; 
const [set, out, ...ids] = process.argv.slice(2), W = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), res = fs.existsSync(out) ? json(out) : {}, device = await gpu(), pct = (v) => (100 * v).toFixed(6) + '%';
const part = (id) => problem(`${W}/parts/thingi_${id}.TopVoxel`), copy = (o, u) => device.queue.writeBuffer(o.cases[0].x, 0, u), idle = () => device.queue.onSubmittedWorkDone();
const cold = async (o, maxit = 300) => { await idle(); const t = performance.now(), q = await o.solve({ tol: 1e-3, maxit }); return { u: (await o.readU())[0], rec: q.relres, cg: q.iters, ms: performance.now() - t }; };
// double-precision reference: a displacement refined to a residual of 1e-10 with the difference form, and the largest bound over it and two more corrections
class OpD extends Op64 { // products from displacement differences, so that the rounding of the element matrix in double precision takes no part either
  apply(u) {
    const { K, base, E, off, n, free } = this, y = new Float64Array(this.ndof), v = new Float64Array(24); this.energy = 0;
    for (let e = 0; e < n; e++) {
      const b = base[e], z = b + off[0]; let q = 0; for (let a = 0; a < 8; a++) for (let c = 0; c < 3; c++) v[3 * a + c] = u[b + off[a] + c] - u[z + c];
      for (let a = 0; a < 8; a++) for (let c = 0; c < 3; c++) { let t = 0; const k = 24 * (3 * a + c); for (let j = 0; j < 24; j++) t += K[k + j] * v[j]; y[b + off[a] + c] += E[e] * t; q += t * v[3 * a + c]; }
      this.energy += E[e] * q;
    }
    for (let i = 0; i < y.length; i++) if (!free[i]) y[i] = 0; return y;
  }
}
async function reference(o, prob, E, u, nu) {
  const op = new OpD(prob, E, ke64(nu)), s = await solve64(o, op, prob.f, u), f = Float64Array.from(prob.f, (v, i) => op.free[i] ? v : 0), r = f.slice(), base = [], best = new Float64Array(f.length), cs = o.cases[0];
  for (let v = s.u.slice(), k = 0; ; k++) {
    const y = op.apply(v); for (const b of base) { const c = dot(b.v, y); for (let i = 0; i < v.length; i++) { v[i] -= c * b.v[i]; y[i] -= c * b.y[i]; } } const n = Math.sqrt(dot(v, y)); for (let i = 0; i < v.length; i++) { v[i] /= n; y[i] /= n; }
    const g = dot(r, v); for (let i = 0; i < r.length; i++) r[i] -= g * y[i]; for (let i = 0; i < r.length; i++) best[i] += g * v[i]; base.push({ v, y }); if (k === 2) break;
    const m = Math.sqrt(dot(r, r)); device.queue.writeBuffer(cs.f, 0, Float32Array.from(r, (t) => t / m)); await o.solve({ tol: 1e-3, maxit: 300 }); v = Float64Array.from((await o.readU())[0], (t, i) => op.free[i] ? t : 0);
  }
  device.queue.writeBuffer(cs.f, 0, Float32Array.from(f)); op.apply(best); return { C: dot(f, best) ** 2 / op.energy, relres: s.relres };
}
async function judge(key, o, prob, E, sols, ref, nu = .3) {
  ref ??= await reference(o, prob, E, sols.difference?.u ?? Object.values(sols)[0].u, nu); const r = res[key] = { n: prob.nAct, ref, sol: {} };
  for (const [n, s] of Object.entries(sols)) {
    copy(o, s.u); await idle(); const t = performance.now(), c = await check(o, { nu }); r.sol[n] = { rec: s.rec, cg: s.cg, check: c }; const e = (v) => (100 * (v / ref.C - 1)).toPrecision(3) + '%', d = 1e-12;
    console.log(key, n, c.compliance <= ref.C && ref.C <= c.high ? 'inside' : c.compliance * (1 - d) <= ref.C && ref.C <= c.high * (1 + d) ? 'inside(1e-12)' : 'OUTSIDE', c.holds ? 'holds' : 'WARNING' + (c.met ? ' disproved' : ' tolerance'), 'f.u', e(c.reported), 'L1', e(c.first), 'L2', e(c.second), 'L3', e(c.compliance), 'high', e(c.high), 'CG', s.cg, c.iters.join('+'), ref.relres < 1e-10 ? '' : 'reference ' + ref.relres.toExponential(1));
  }
  fs.writeFileSync(out, JSON.stringify(res, null, 1));
}
const uniform = (p) => new Float32Array(p.nel).fill(p.vfFree), final = (id, dir = 'm4', run = 'full') => f32(`${W}/replication/fields/${dir}/1_${run}_thingi_${id}.f32`);
async function two(prob, fields) { // solves from zero with each form; the corrections and the reference use the difference form
  const todo = Object.entries(fields).filter(([k]) => !res[k]), ud = {}; if (!todo.length) return; const d = direct(device, prob, {}); for (const [k, x] of todo) { setE(d, modulus(prob, x), x); await cold(d); ud[k] = await cold(d); } d.destroy(); await idle();
  const o = new BandSimp(device, prob, {}); for (const [k, x] of todo) { const E = modulus(prob, x); setE(o, E, x); await cold(o); await judge(k, o, prob, E, { difference: await cold(o), direct: ud[k] }); } o.destroy(); await idle();
}
function boxes(X, Y, Z, solid, load) { // one end fixed at x = 0, transverse load on the edge x = X, y = 0
  const node = (x, y, z) => 1 + Y - y + (Y + 1) * (x + z * (X + 1)), fixed = [], loads = []; for (let z = 0; z <= Z; z++) { for (let y = 0; y <= Y; y++) fixed.push(node(0, y, z) + ' 1 1 1'); loads.push(node(X, 0, z) + ' 0 -1 0'); }
  return topVoxelProblem(parseTopVoxel(['#Voxel Model Box', 'Version: 1.0', `Resolution: ${X} ${Y} ${Z}`, 'Density values: 0', 'Solid voxels: ' + X * Y * Z, ...Array.from({ length: X * Y * Z }, (_, i) => i + 1), 'Passive elements: 0', 'Fixations: ' + fixed.length, ...fixed, 'Loads: ' + loads.length, ...loads, ''].join('\n')), { v0Active: .3 });
}
if (set === 'dell') for (const id of ids) await two(part(id), { [`${id}_full`]: final(id, 'dell'), [`${id}_site`]: final(id, 'dell', 'site') });
if (set === 'refined') for (const id of ids) { const p = problem(`${W}/ladder/thingi_${id}.TopVoxel`); await two(p, { [`${id}_1`]: uniform(p), [`${id}_60`]: final(id) }); }
if (set === 'beams') for (const X of [80, 160, 320, 480, 640]) { const p = boxes(X, 8, 8), x = new Float32Array(p.nel).fill(.3); await two(p, { ['beam_' + X]: x });
  if (!res['beam035_' + X]) { const o = new BandSimp(device, p, { nu: .35 }), E = modulus(p, x); setE(o, E, x); await cold(o); await judge('beam035_' + X, o, p, E, { difference: await cold(o) }, null, .35); o.destroy(); await idle(); }
}
if (set === 'loose') for (const m of [1e-2, 1e-4, 1e-6, 1e-7, 1e-8]) {
  const p = boxes(33, 16, 16), o = new BandSimp(device, p, {}), E = new Float32Array(p.nel); for (let e = 0; e < p.nel; e++) if (p.type[e]) { const x = Math.floor(e / (p.ny * p.nz)); E[e] = x === 16 ? m : 1; } setE(o, E); await judge('loose_' + m, o, p, E, { difference: await cold(o) }); o.destroy();
}
if (set === 'layers') for (const k of [2, 3, 4, 6]) for (const m of [1e-4, 1e-6]) { // item F of ../grid_error/PROTOCOL.md: k layers of modulus m, evenly spaced
  const X = 66, p = boxes(X, 16, 16), o = new BandSimp(device, p, {}), E = new Float32Array(p.nel), at = Array.from({ length: k }, (_, i) => Math.round((i + 1) * X / (k + 1))); for (let e = 0; e < p.nel; e++) if (p.type[e]) { const x = Math.floor(e / (p.ny * p.nz)); E[e] = at.includes(x) ? m : 1; } setE(o, E); await judge(`layers${k}_${m}`, o, p, E, { difference: await cold(o) }); o.destroy(); await idle();
}
if (set === 'binary') for (const id of ids) {
  const p = part(id), x = final(id), act = []; for (let e = 0; e < p.nel; e++) if (p.type[e]) act.push(e); const s = new Float32Array(p.nel); for (const e of act.sort((a, b) => (x[b] - x[a]) || (a - b)).slice(0, Math.round(.4 * p.nAct))) s[e] = 1;
  const o = new BandSimp(device, p, {}), E = modulus(p, s); setE(o, E, s); await cold(o); await judge('binary_' + id, o, p, E, { difference: await cold(o) }); o.destroy(); await idle();
}
if (set === 'field') for (const id of ids) { // final fields of the M4, references of the test in the browser
  const p = part(id), x = final(id), E = modulus(p, x), o = new BandSimp(device, p, {}); setE(o, E, x); await cold(o); await judge('field_' + id, o, p, E, { difference: await cold(o) }); o.destroy(); await idle();
}
if (set === 'stopped') for (const id of ids) { const p = part(id), o = new BandSimp(device, p, {}); for (const [k, x] of [['uniform', uniform(p)], ['final', final(id)]]) { const E = modulus(p, x), sols = {}; setE(o, E, x); for (const m of [2, 5, 10, 20]) sols['stop' + m] = await cold(o, m); await judge(`${id}_${k}`, o, p, E, sols, await reference(o, p, E, (await cold(o)).u)); } o.destroy(); await idle(); }
if (set === 'directbeams') for (const X of [80, 160, 320, 480, 640]) { const p = boxes(X, 8, 8), x = new Float32Array(p.nel).fill(.3), E = modulus(p, x), o = new BandSimp(device, p, {}), d = direct(device, p, {}); setE(o, E, x); setE(d, E, x); await cold(o); const ref = await reference(o, p, E, (await cold(o)).u, .3); await cold(d); await judge('beam_' + X, d, p, E, { direct: await cold(d) }, ref); o.destroy(); d.destroy(); await idle(); }
if (set === 'alldirect') for (const id of ids) { const p = part(id), o = new BandSimp(device, p, {}), d = direct(device, p, {}); for (const [k, x] of [['uniform', uniform(p)], ['final', final(id)]]) { const E = modulus(p, x); setE(o, E, x); const ref = await reference(o, p, E, (await cold(o)).u); setE(d, E, x); await judge(`${id}_${k}`, d, p, E, { direct: await cold(d) }, ref); } o.destroy(); d.destroy(); await idle(); }
process.exit(0);
