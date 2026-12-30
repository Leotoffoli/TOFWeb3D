// Item E of PROTOCOL.md: overlap and double-precision compliance of the binary designs. Usage: node solidos.mjs <out.json> <dir with reference designs> <id>...
import fs from 'node:fs'; import { gpu, problem, BandSimp, setE, Op64, solve64, parseTopVoxel, topVoxelProblem, f32, json } from './lib.mjs';
const [out, REF, ...ids] = process.argv.slice(2), res = fs.existsSync(out) ? json(out) : {}, device = await gpu(), H = 'replication/verification/', has = fs.existsSync;
const J = (a, b) => { let i = 0, u = 0; for (let e = 0; e < a.length; e++) { i += a[e] & b[e]; u += a[e] | b[e]; } return i / u; };
for (const id of ids) {
  const prob = problem(`parts/thingi_${id}.TopVoxel`), act = []; for (let e = 0; e < prob.nel; e++) if (prob.type[e]) act.push(e); const n = Math.round(.4 * prob.nAct), D = {}, r = res[id] ??= { J: {}, C: {} };
  const rank = (x) => { const s = new Uint8Array(prob.nel), i = act.map((e, k) => k).sort((a, b) => (x[b] - x[a]) || (a - b)); for (const k of i.slice(0, n)) s[act[k]] = 1; return s; };
  const full = f32(`replication/fields/m4/1_full_thingi_${id}.f32`); D.own32 = rank(Float32Array.from(act, (e) => full[e])); if (has(`${H}e1/${id}_own.f32`)) D.own64 = rank(f32(`${H}e1/${id}_own.f32`)); if (has(`${H}e2/${id}_xl.f32`)) D.xl = rank(f32(`${H}e2/${id}_xl.f32`)); if (id !== '60222' && has(`${H}e2c/${id}_xlc.f32`)) D.xlc = rank(f32(`${H}e2c/${id}_xlc.f32`)); if (has(`${H}e2c_one/${id}_xlc.f32`)) D.xl1 = rank(f32(`${H}e2c_one/${id}_xlc.f32`));
  const rf = `${REF}/${id}/reference.TopVoxel`; if (has(rf)) { // the reference design on the box of the problem
    const t = parseTopVoxel(fs.readFileSync(rf, 'utf8')), { x0, y0, z0, nelx, nely } = prob.crop, s = new Uint8Array(prob.nel); for (const v of t.solid) { const k = v - 1, y = nely - 1 - k % nely - y0, x = Math.floor(k / nely) % nelx - x0, z = Math.floor(k / (nely * nelx)) - z0; s[(x * prob.ny + y) * prob.nz + z] = 1; } D.ref = s; }
  for (const [k, s] of Object.entries(D)) { if (r.C[k]) continue; const c = s.reduce((a, b) => a + b, 0), p = { ...prob, type: s, nAct: c, nFree: c, nPas: 0 }, one = Float32Array.from(s), op = new Op64(p, one); let loose = 0; for (let i = 0; i < p.f.length; i++) if (p.f[i] && !op.free[i] && !p.fixed[i]) loose++; if (loose) { r.C[k] = { loose, voxels: c }; continue; }
    const o = new BandSimp(device, p, {}); setE(o, one, one); await o.solve({ tol: 1e-3, maxit: 600 }); const [u] = await o.readU(), q = await solve64(o, op, p.f, u); o.destroy(); r.C[k] = { C64: q.c, relres64: q.relres, voxels: c }; }
  const K = Object.keys(D); for (const a of K) for (const b of K) if (a < b) r.J[`${a}-${b}`] = J(D[a], D[b]); fs.writeFileSync(out, JSON.stringify(res, null, 1)); console.log(id, JSON.stringify(r.J), Object.entries(r.C).map(([k, v]) => k + ' ' + (v.C64?.toFixed(5) ?? 'loose ' + v.loose)).join(' '));
}
process.exit(0);
