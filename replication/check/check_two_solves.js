// Check of a computed design on the device that computed it: the GPU solves in single precision, and JavaScript evaluates in double precision.
//
// For any displacement u, with f the load and K the stiffness matrix, (f.u)^2 / (u.K u) is a lower bound of the compliance C = f.K^-1 f.
// `first` is this bound for the displacement of the last analysis. One more solve on the GPU, with the residual as load, gives a correction d,
// and `compliance` is the largest bound over all combinations of u and d. If that solve at least halves the squared energy norm of the error,
// C lies between `compliance` and `high`. K is formed from the moduli on the GPU and the element matrix in double precision, so neither the
// rounding of the element matrix in the shader nor the residual recorded by the solver takes part in the check.
//
// opt: optimizer (band.js) after a design step or an analysis; its design and its displacement are left as they were.
import { LOCAL, hex8KE } from "../../src/hex8.js";

// y = K u in double precision on the free degrees of freedom; `rest` lets a page redraw while it runs
function operator(prob, E, nu) {
  const { nel, ny, nz, type, fixed } = prob, K = Float64Array.from(hex8KE(nu).flatMap((r) => [...r])), n = nel - type.reduce((s, t) => s + !t, 0), base = new Int32Array(n), mod = new Float64Array(n);
  const NZ = nz + 1, off = LOCAL.map(([x, y, z]) => 3 * ((x * (ny + 1) + y) * NZ + z)), free = new Uint8Array(fixed.length);
  for (let e = 0, i = 0; e < nel; e++) if (type[e]) { const z = e % nz, c = (e - z) / nz, y = c % ny; base[i] = 3 * (((c - y) / ny * (ny + 1) + y) * NZ + z); mod[i++] = E[e]; }
  for (const b of base) for (const o of off) for (let c = 0; c < 3; c++) free[b + o + c] = !fixed[b + o + c];
  const apply = async (u, rest) => {
    const y = new Float64Array(u.length), v = new Float64Array(24); let t = Date.now();
    for (let e = 0; e < n; e++) {
      for (let a = 0, k = 0; a < 8; a++) for (let o = base[e] + off[a], c = 0; c < 3; c++) v[k++] = u[o + c];
      for (let a = 0, k = 0; a < 8; a++) for (let o = base[e] + off[a], c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < 24; j++) s += K[k++] * v[j]; y[o + c] += mod[e] * s; }
      if (rest && !(e & 8191) && Date.now() - t > 30) { await rest(); t = Date.now(); }
    }
    for (let i = 0; i < y.length; i++) if (!free[i]) y[i] = 0;
    return y;
  };
  return { free, apply };
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export async function check(opt, { tol = 1e-3, maxit = 300, nu = 0.3, rest } = {}) {
  const { device: d, prob, ndof } = opt, K = operator(prob, await opt.read(opt.E, opt.nel), nu), put = (b, a) => d.queue.writeBuffer(b, 0, a);
  const on = (a) => { const v = new Float64Array(ndof); for (let j = 0; j < ndof; j++) if (K.free[j]) v[j] = a[j]; return v; };
  const out = { compliance: 0, high: 0, first: 0, reported: 0, residual: 0, iters: 0, met: true }; opt.setup();
  for (let i = 0; i < opt.cases.length; i++) {
    const cs = opt.cases[i], w = prob.cases?.[i].w ?? 1, u32 = await opt.read(cs.x, ndof), f32 = await opt.read(cs.f, ndof), u = on(u32), f = on(f32);
    const y = await K.apply(u, rest), fu = dot(f, u), a = fu / dot(u, y), L1 = a * fu, r = new Float64Array(ndof); let rr = 0;
    // residual of the scaled displacement a u, and the correction that it asks for
    for (let j = 0; j < ndof; j++) { rr += (f[j] - y[j]) ** 2; r[j] = f[j] - a * y[j]; }
    put(cs.f, new Float32Array(r)); const s = await opt.solveCase(cs, { tol, maxit, warm: false }), g = on(await opt.read(cs.x, ndof)); put(cs.f, f32); put(cs.x, u32);
    const Kg = await K.apply(g, rest), gain = dot(r, g) ** 2 / (dot(g, Kg) - (a * dot(u, Kg)) ** 2 / L1);
    out.first += w * L1; out.compliance += w * (L1 + gain); out.high += w * (L1 + 2 * gain); out.reported += w * fu; out.residual = Math.max(out.residual, Math.sqrt(rr / dot(f, f))); out.iters += s.iters; out.met &&= s.relres <= tol;
  }
  return out;
}
