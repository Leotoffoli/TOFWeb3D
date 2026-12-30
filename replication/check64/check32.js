// Check of a computed design in single precision, on the device that computed it.
//
// For any displacement u, with f the load and K the stiffness matrix, (f.u)^2 / (u.K u) is a lower bound of the compliance f.K^-1 f.
// The bound is evaluated twice: for the displacement of the last analysis, and after one more solve with the explicit residual as load.
// The second value is the checked compliance. If that solve at least halves the squared energy norm of the error, the compliance lies
// between it and `high`, apart from the rounding of the sums. The solver's own residual takes no part in the check.
//
// opt: optimizer (band.js) after a design step or an analysis; its design and its displacement are left as they were.
export async function check32bits(opt, { tol = 1e-3, maxit = 300 } = {}) {
  const { device: d, levels: [L0], k, prob } = opt, us = await opt.readU(), out = { compliance: 0, high: 0, reported: 0, energy: 0, first: 0, residual: 0, iters: 0 };
  const put = (b, a) => d.queue.writeBuffer(b, 0, a);
  // explicit residual (left in opt.r), f.u and u.K u for the displacement in place
  const sums = async ({ f, x }) => {
    opt.batch((c) => {
      opt.run(c, L0.kRes, [[0, opt.ke], [1, opt.E], [2, x], [3, opt.r], [4, f], [5, opt.free]], L0); opt.dot(c, opt.r, opt.r, 3); opt.dot(c, f, f, 4);
      opt.run(c, k.apply, [[0, opt.ke], [1, opt.E], [2, x], [3, opt.q], [5, opt.free]], L0); opt.dot(c, x, opt.q, 1); opt.dot(c, f, x, 5);
    });
    const s = await opt.scalars(); return { residual: Math.sqrt(s[3] / s[4]), fu: s[5], uKu: s[1] };
  };
  opt.setup();
  for (let i = 0; i < us.length; i++) {
    const cs = opt.cases[i], w = prob.cases?.[i].w ?? 1, u = us[i], f = await opt.read(cs.f, opt.ndof), a = await sums(cs), scale = a.fu / a.uKu, v = u.map((t) => scale * t);
    put(cs.x, v); await sums(cs); const e = d.createCommandEncoder(); e.copyBufferToBuffer(opt.r, 0, cs.f, 0, 4 * opt.ndof); d.queue.submit([e.finish()]);
    const s = await opt.solveCase(cs, { tol, maxit, warm: false }), g = await opt.read(cs.x, opt.ndof); for (let j = 0; j < v.length; j++) v[j] += g[j];
    put(cs.f, f); put(cs.x, v); const b = await sums(cs), first = a.fu * scale, second = b.fu * (b.fu / b.uKu); put(cs.x, u);
    out.compliance += w * second; out.high += w * (2 * second - first); out.first += w * first; out.reported += w * a.fu; out.energy += w * a.uKu; out.residual = Math.max(out.residual, a.residual); out.iters += s.iters;
  }
  return out;
}
