// Check of a computed design on the device that computed it: the GPU solves in single precision, and JavaScript evaluates in double precision.
//
// For any displacement u, with f the load and K the stiffness matrix, (f.u)^2 / (u.K u) is a lower bound of the compliance C = f.K^-1 f, and so is
// the largest value of this quotient over the combinations of several displacements. `first` is the bound for the displacement of the last analysis.
// One more solve on the GPU, with the residual as load, gives a correction and the bound `second`; if that solve at least halves the squared energy
// norm of the error, C does not exceed `high` = 2 second - first. A further solve gives the largest bound, `compliance`, and tests that assumption:
// C cannot be smaller than `compliance`, so a value above `high` disproves it. `holds` is true if both solves met their tolerance and the assumption
// was not disproved; otherwise only the lower bound can be used. K is formed from the moduli on the GPU and the element matrix in double precision,
// so neither the rounding of the element matrix in the shader nor the residual recorded by the solver takes part in the bounds. Every bound is
// evaluated with the sum of the element energies, which are all positive, so that no digits cancel in badly conditioned problems.
//
// opt: optimizer (band.js) after a design step or an analysis; its design and its displacement are left as they were.
import { LOCAL, hex8KE } from "./hex8.js";

// y = K u in double precision on the free degrees of freedom, from displacement differences, and the energy u.(K u) as the sum over the elements;
// `rest` lets a page redraw while it runs
export function operator(prob, E, nu) {
  const { nel, ny, nz, type, fixed } = prob, K = Float64Array.from(hex8KE(nu).flatMap((r) => [...r])), n = nel - type.reduce((s, t) => s + !t, 0), base = new Int32Array(n), mod = new Float64Array(n);
  const NZ = nz + 1, off = LOCAL.map(([x, y, z]) => 3 * ((x * (ny + 1) + y) * NZ + z)), free = new Uint8Array(fixed.length);
  for (let e = 0, i = 0; e < nel; e++) if (type[e]) { const z = e % nz, c = (e - z) / nz, y = c % ny; base[i] = 3 * (((c - y) / ny * (ny + 1) + y) * NZ + z); mod[i++] = E[e]; }
  for (const b of base) for (const o of off) for (let c = 0; c < 3; c++) free[b + o + c] = !fixed[b + o + c];
  const apply = async (u, rest) => {
    const y = new Float64Array(u.length), v = new Float64Array(24); let t = Date.now(), energy = 0;
    for (let e = 0; e < n; e++) {
      const o0 = base[e] + off[0]; for (let a = 0, k = 0; a < 8; a++) for (let o = base[e] + off[a], c = 0; c < 3; c++) v[k++] = u[o + c] - u[o0 + c];
      let q = 0; for (let a = 0, k = 0, i = 0; a < 8; a++) for (let o = base[e] + off[a], c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < 24; j++) s += K[k++] * v[j]; y[o + c] += mod[e] * s; q += s * v[i++]; }
      energy += mod[e] * q;
      if (rest && !(e & 8191) && Date.now() - t > 30) { await rest(); t = Date.now(); }
    }
    for (let i = 0; i < y.length; i++) if (!free[i]) y[i] = 0;
    return { y, energy };
  };
  return { free, apply };
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export async function check(opt, { tol = 1e-3, maxit = 300, nu = 0.3, rest } = {}) {
  const { device: d, prob, ndof } = opt, K = operator(prob, await opt.read(opt.E, opt.nel), nu), put = (b, a) => d.queue.writeBuffer(b, 0, a);
  const on = (a) => { const v = new Float64Array(ndof); for (let j = 0; j < ndof; j++) if (K.free[j]) v[j] = a[j]; return v; };
  const out = { compliance: 0, high: 0, first: 0, second: 0, reported: 0, residual: 0, iters: [0, 0], met: true, holds: true }; opt.setup();
  for (let i = 0; i < opt.cases.length; i++) {
    const cs = opt.cases[i], w = prob.cases?.[i].w ?? 1, u32 = await opt.read(cs.x, ndof), f32 = await opt.read(cs.f, ndof), f = on(f32), r = f.slice(), base = [];
    const best = new Float64Array(ndof), bound = (u, energy) => dot(f, u) ** 2 / energy;
    // adds a displacement to the combination and returns the bound of the best one; r becomes its residual
    const add = async (v) => {
      let { y, energy } = await K.apply(v, rest); const first = !base.length, L = first && bound(v, energy);
      if (first) { let s = 0; for (let j = 0; j < ndof; j++) s += (f[j] - y[j]) ** 2; out.residual = Math.max(out.residual, Math.sqrt(s / dot(f, f))); out.reported += w * dot(f, v); }
      for (const b of base) { const c = dot(b.v, y); for (let j = 0; j < ndof; j++) { v[j] -= c * b.v[j]; y[j] -= c * b.y[j]; } }
      const n = Math.sqrt(dot(v, y)); if (n > 0) { const g = dot(r, v) / n / n; for (let j = 0; j < ndof; j++) { r[j] -= g * y[j]; best[j] += g * v[j]; v[j] /= n; y[j] /= n; } base.push({ v, y }); }
      return first ? L : bound(best, (await K.apply(best, rest)).energy);
    };
    const L = [await add(on(u32))];
    for (let k = 0; k < 2; k++) {
      put(cs.f, new Float32Array(r)); const s = await opt.solveCase(cs, { tol, maxit, warm: false }); out.iters[k] += s.iters; out.met &&= s.relres <= tol;
      L.push(await add(on(await opt.read(cs.x, ndof))));
    }
    put(cs.f, f32); put(cs.x, u32); const high = 2 * L[1] - L[0]; out.holds &&= L[2] <= high * (1 + 1e-12);
    out.first += w * L[0]; out.second += w * L[1]; out.compliance += w * L[2]; out.high += w * high;
  }
  out.holds &&= out.met; return out;
}
