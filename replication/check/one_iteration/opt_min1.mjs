// Item E of PROTOCOL.md: the design loop in double precision on the CPU, with the formulation of the present code (own) or of TOP3D_XL (xl).
// own: cone filter of the densities, radius sqrt(3), minimum modulus 1e-4, 60 steps, linear systems refined to a 64-bit residual of 1e-8.
// xl: sensitivity filter through a Helmholtz equation, densities not filtered, minimum modulus 1e-6, up to 200 steps, stopping rule and bisection of
//     the source of TOP3D_XL (commit 46a631f), linear systems solved in single precision with the tolerance 1e-3 of the reference.
// Written from the equations and from the published source. Usage: node opt64.mjs <own|xl> <out dir> <file.TopVoxel>...
import fs from 'node:fs'; import path from 'node:path'; import { gpu, problem, BandSimp, setE, Op64, ke64, dot } from '../../verification/lib.mjs';
const [mode, dir, ...files] = process.argv.slice(2), cplx = mode === 'xlc', xl = mode === 'xl' || cplx, device = await gpu(); fs.mkdirSync(dir, { recursive: true }); if (!xl && mode !== 'own') throw Error(mode);
const L = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]], EMIN = xl ? 1e-6 : 1e-4, STEPS = +process.env.STEPS || (xl ? 200 : 60), V0 = .4, MOVE = .2;

// solution of K u = f with a residual evaluated in double precision; the single-precision solver supplies the corrections
async function refine(opt, op, f, nf, u, tol) {
  const q = device.queue, cs = opt.cases[0]; let its = 0, rel = Infinity, cg = 0;
  for (let k = 0; k < 40; k++) {
    const r = op.apply(u); for (let i = 0; i < r.length; i++) r[i] = op.free[i] ? f[i] - r[i] : 0; const n = Math.sqrt(dot(r, r)); if (n / nf >= .9 * rel && k > 3) break; rel = n / nf; if (rel < tol) break;
    q.writeBuffer(cs.f, 0, Float32Array.from(r, (v) => v / n)); const s = await opt.solve({ tol: 1e-3, maxit: 300 }); cg += s.iters; const D = Float64Array.from((await opt.readU())[0]), KD = op.apply(D), al = dot(D, r) / dot(D, KD); for (let i = 0; i < u.length; i++) u[i] += al * D[i]; its++;
  }
  return { rel, its, cg };
}
// Helmholtz filter of TOP3D_XL: element matrix r^2 KEF0 + KEF1, r = R/(2 sqrt 3), KEF0 with the derivatives in natural coordinates and no weights, as in its source
function helmholtz(op, prob, R) {
  const g = 1 / Math.sqrt(3), M = new Float64Array(64), r2 = (R / 2 / Math.sqrt(3)) ** 2;
  for (const a of [-g, g]) for (const b of [-g, g]) for (const c of [-g, g]) {
    const N = L.map(([x, y, z]) => (1 + (2 * x - 1) * a) * (1 + (2 * y - 1) * b) * (1 + (2 * z - 1) * c) / 8), d = L.map(([x, y, z]) => { const s = 2 * x - 1, t = 2 * y - 1, p = 2 * z - 1; return [s * (1 + t * b) * (1 + p * c) / 8, t * (1 + s * a) * (1 + p * c) / 8, p * (1 + s * a) * (1 + t * b) / 8]; });
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) M[8 * i + j] += r2 * (d[i][0] * d[j][0] + d[i][1] * d[j][1] + d[i][2] * d[j][2]) + N[i] * N[j] / 8;
  }
  const nn = op.ndof / 3, bn = op.base.map((b) => b / 3), on = op.off.map((o) => o / 3), dg = new Float64Array(nn); for (let e = 0; e < op.n; e++) for (let a = 0; a < 8; a++) dg[bn[e] + on[a]] += M[9 * a];
  const A = (x) => { const y = new Float64Array(nn), v = new Float64Array(8); for (let e = 0; e < op.n; e++) { const b = bn[e]; for (let a = 0; a < 8; a++) v[a] = x[b + on[a]]; for (let a = 0; a < 8; a++) { let t = 0; for (let c = 0; c < 8; c++) t += M[8 * a + c] * v[c]; y[b + on[a]] += t; } } return y; };
  const P = (r) => { const z = new Float64Array(nn); for (let i = 0; i < nn; i++) if (dg[i]) z[i] = r[i] / dg[i]; return z; };
  return (src) => { // element to node, solution by CG from zero to 1e-4, node to element
    const b = new Float64Array(nn); for (let e = 0; e < op.n; e++) for (let a = 0; a < 8; a++) b[bn[e] + on[a]] += src[e] / 8;
    const nb = Math.sqrt(dot(b, b)), x = new Float64Array(nn), r = b.slice(); let z = P(r), p = z.slice(), rz = dot(z, r);
    for (let k = 0; k < 800; k++) { const q = A(p), al = rz / dot(p, q); for (let i = 0; i < nn; i++) { x[i] += al * p[i]; r[i] -= al * q[i]; } if (Math.sqrt(dot(r, r)) / nb < 1e-4) break; z = P(r); const t = dot(z, r), be = t / rz; rz = t; for (let i = 0; i < nn; i++) p[i] = z[i] + be * p[i]; }
    const out = new Float64Array(op.n); for (let e = 0; e < op.n; e++) { let t = 0; for (let a = 0; a < 8; a++) t += x[bn[e] + on[a]]; out[e] = t / 8; } return out;
  };
}
// cone filter over the active voxels: H and its transpose
function cone(prob, ids, R) {
  const { nx, ny, nz, nel } = prob, m = Math.ceil(R) - 1, at = new Int32Array(nel).fill(-1), n = ids.length; ids.forEach((e, i) => { at[e] = i; }); const nb = [], w = [];
  for (let a = -m; a <= m; a++) for (let b = -m; b <= m; b++) for (let c = -m; c <= m; c++) { const h = R - Math.sqrt(a * a + b * b + c * c); if (h > 0) { nb.push([a, b, c]); w.push(h); } }
  const K = nb.length, J = new Int32Array(n * K).fill(-1), Hs = new Float64Array(n);
  for (let i = 0; i < n; i++) { const e = ids[i], z = e % nz, q = (e - z) / nz, y = q % ny, x = (q - y) / ny; for (let k = 0; k < K; k++) { const X = x + nb[k][0], Y = y + nb[k][1], Z = z + nb[k][2]; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue; const j = at[(X * ny + Y) * nz + Z]; if (j >= 0) { J[i * K + k] = j; Hs[i] += w[k]; } } }
  const H = (v) => { const o = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < K; k++) { const j = J[i * K + k]; if (j >= 0) s += w[k] * v[j]; } o[i] = s / Hs[i]; } return o; };
  const T = (v) => { const o = new Float64Array(n); for (let i = 0; i < n; i++) { const t = v[i] / Hs[i]; for (let k = 0; k < K; k++) { const j = J[i * K + k]; if (j >= 0) o[j] += w[k] * t; } } return o; };
  return { H, T };
}
let ones = 0; for (const file of files) { ones = 0;
  const id = path.basename(file).replace(/^thingi_|\.TopVoxel$/g, ''), name = `${dir}/${id}_${mode}`; if (fs.existsSync(name + '.json')) continue; const t0 = performance.now();
  const prob = problem(file); if (prob.nPas) throw Error('passive voxels'); const opt = new BandSimp(device, prob, { emin: EMIN }), E32 = new Float32Array(prob.nel).fill(0), op = new Op64(prob, new Float32Array(prob.nel).fill(1)), n = op.n, ids = op.ids, K = ke64();
  const f = Float64Array.from(prob.f, (v, i) => op.free[i] ? v : 0), nf = Math.sqrt(dot(f, f)), fl = xl ? helmholtz(op, prob, Math.sqrt(3)) : cone(prob, ids, Math.sqrt(3)); let x = new Float64Array(n).fill(V0), u = new Float64Array(op.ndof), grey = 1, change = 1; const hist = [], negs = [], one = new Float64Array(n).fill(1), dv = xl ? null : fl.T(one), q = new Float64Array(n);
  for (let k = 1; k <= STEPS && (!xl || (change > 1e-4 && grey > .01)); k++) {
    const y = xl ? x : fl.H(x); for (let i = 0; i < n; i++) { op.E[i] = EMIN + y[i] ** 3 * (1 - EMIN); E32[ids[i]] = op.E[i]; } setE(opt, E32); let s;
    if (xl) { let r = await opt.solve({ tol: 1e-3, maxit: 800, warm: k > 1 }); if (!r.iters) { ones++; r = await opt.solve({ tol: 0, maxit: 1, warm: true }); } u = Float64Array.from((await opt.readU())[0]); s = { rel: r.relres, cg: r.iters, its: 0 }; } else s = await refine(opt, op, f, nf, u, 1e-8);
    op.apply(u, q); let C = 0; const g = new Float64Array(n); for (let i = 0; i < n; i++) { C += op.E[i] * q[i]; g[i] = 3 * (1 - EMIN) * y[i] ** 2 * Math.max(0, q[i]); }
    let xn = new Float64Array(n);
    if (xl) { // bisection between 0 and 1e9 on sensitivities divided by the compliance of the solid domain, which only scales the multiplier
      const h = fl(g.map((v, i) => v * x[i])).map((v, i) => v / Math.max(1e-3, x[i])); let mx = 0; for (const v of h) mx = Math.max(mx, v); let a = 0, b = 1e9, sc = 1 / C;
      const neg = h.reduce((c, v) => c + (v < 0), 0); negs.push(neg);
      if (cplx && neg && k <= (+process.env.RULE_UNTIL || STEPS)) { // rule of Octave for complex arrays: maximum and minimum by magnitude; a comparison with a complex sum is true
        const big = (p, r) => Math.abs(r) > Math.abs(p) ? r : p, small = (p, r) => Math.abs(r) < Math.abs(p) ? r : p;
        while ((b - a) / (a + b) > 1e-6) { const m = (a + b) / 2; let v = 0, im = 0; for (let i = 0; i < n; i++) { const w = x[i] * Math.sqrt(Math.abs(h[i]) * sc / m), t = small(small(x[i] + MOVE, w), 1), z = big(x[i] - MOVE, t); if (z === t && t === w && h[i] < 0 && w > 0) im++; xn[i] = z; }
          for (let i = 0; i < n; i++) { if (!im) xn[i] = Math.max(0, xn[i]); v += xn[i]; } if (im || v > V0 * n) a = m; else b = m; } // without imaginary parts the array is real again
      } else while ((b - a) / (a + b) > 1e-6) { const m = (a + b) / 2; let v = 0; for (let i = 0; i < n; i++) { const t = Math.max(0, Math.max(x[i] - MOVE, Math.min(1, Math.min(x[i] + MOVE, x[i] * Math.sqrt(Math.max(0, h[i]) * sc / m))))); xn[i] = t; v += t; } if (v > V0 * n) a = m; else b = m; }
    } else {
      const h = fl.T(g); for (let i = 0; i < n; i++) h[i] /= dv[i]; let a = -60, b = 60; while (b - a > 1e-13) { const m = (a + b) / 2, lam = Math.exp(m); let v = 0; for (let i = 0; i < n; i++) { const t = Math.min(Math.min(1, x[i] + MOVE), Math.max(Math.max(0, x[i] - MOVE), x[i] * Math.sqrt(h[i] / lam))); xn[i] = t; v += t; } if (v > V0 * n) a = m; else b = m; if (m === a && m === b) break; }
    }
    if (xn.some(Number.isNaN)) throw Error(id + ' NaN in the update of step ' + k); change = 0; for (let i = 0; i < n; i++) change = Math.max(change, Math.abs(xn[i] - x[i])); hist.push([C, change, s.cg, s.rel, s.its]); if (!xl && k === STEPS) { fs.writeFileSync(name + '.f32', Buffer.from(Float32Array.from(y).buffer)); } x = xn; grey = 0; for (const v of x) grey += 4 * v * (1 - v); grey /= n; if (!Number.isFinite(C)) throw Error(id + ' ' + k);
  }
  if (xl) fs.writeFileSync(name + '.f32', Buffer.from(Float32Array.from(x).buffer)); opt.destroy(); const sec = (performance.now() - t0) / 1000;
  fs.writeFileSync(name + '.json', JSON.stringify({ id, mode, device: device.about, when: new Date().toISOString(), nAct: n, seconds: sec, steps: hist.length, forced: ones, ...(xl ? { negative: negs } : {}), columns: ['C', 'change', 'cg', 'relres', 'refinements'], hist }));
  console.log(id, mode, n, 'steps', hist.length, 'C1', hist[0][0].toPrecision(9), 'C', hist.at(-1)[0].toPrecision(9), 'worst res', Math.max(...hist.map((h) => h[3])).toExponential(1), sec.toFixed(0) + ' s');
}
process.exit(0);
