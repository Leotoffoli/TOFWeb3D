// Self-check of the amended item A2 of PROTOCOL.md, in single precision on the GPU. The displacement u and the modulus field belong to the design to be checked.
import { check32 } from './lib.mjs';
export async function selfcheck(opt, f, u) {
  const d = opt.device, cs = opt.cases[0], q = d.queue, a = await check32(opt, u), al = a.fu / a.uKu, v = Float32Array.from(u, (t) => al * t), L1 = a.fu * al;
  const b = await check32(opt, v), enc = d.createCommandEncoder(); enc.copyBufferToBuffer(opt.r, 0, cs.f, 0, 4 * opt.ndof); q.submit([enc.finish()]); // the residual buffer still holds f - K v
  const s = await opt.solve({ tol: 1e-3, maxit: 300 }), [e] = await opt.readU(), w = v; for (let i = 0; i < w.length; i++) w[i] += e[i];
  q.writeBuffer(cs.f, 0, f); const c = await check32(opt, w), L2 = c.fu * (c.fu / c.uKu); return { res: a.res, fu: a.fu, uKu: a.uKu, L1, L2, U: L2 + (L2 - L1), res2: c.res, cg: s.iters, ratio: a.uKu / a.fu, en: a.en };
}
