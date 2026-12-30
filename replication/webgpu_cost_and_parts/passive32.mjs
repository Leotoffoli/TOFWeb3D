// Item B of PROTOCOL.md. Usage: node passive32.mjs <out.json>
import fs from 'node:fs'; import { gpu, BandSimp, setE, Op64, solve64, parseTopVoxel, topVoxelProblem } from '../verification/lib.mjs';
const device = await gpu(), R = 'replication/', read = (f, V = .5) => topVoxelProblem(parseTopVoxel(fs.readFileSync(R + f, 'utf8')), { v0Active: V });
// one edit in the shader of the voxels: the sum of the volume derivative (mode 3) skips the passive elements
function exact(prob) { const real = device.createShaderModule; let n = 0; device.createShaderModule = (d) => real.call(device, { ...d, code: d.code.replace(/else \{ s \+= w \/ B\[j\]; \}/, () => { n++; return 'else if (ty(j) != 2u) { s += w / B[j]; }'; }) });
  try { const o = new BandSimp(device, prob, {}); if (n !== 1) throw Error('edits ' + n); return o; } finally { device.createShaderModule = real; } }
const lug = () => { const P = ['lug/lug_load1.TopVoxel', 'lug/lug_load2.TopVoxel'].map((f) => read(f)), p = P[0]; p.cases = P.map((q) => ({ f: q.f, w: .5 })); return p; }, crank = () => read('bellcrank/bellcrank.TopVoxel'), out = {};
for (const [part, make] of [['lug', lug], ['crank', crank]]) {
  const des = {}; out[part] = {};
  for (const kind of ['present', 'exact']) {
    const prob = make(), opt = kind === 'exact' ? exact(prob) : new BandSimp(device, prob, {}); let r; const hist = []; for (let k = 0; k < 60; k++) { r = await opt.step({ tol: 1e-3, maxit: 300 }); hist.push(r.c); }
    const x = await opt.readX('xPhys'); opt.destroy(); const free = [], keep = []; for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 2) keep.push(e); else if (prob.type[e]) free.push(e);
    const solid = keep.concat(free.sort((a, b) => (x[b] - x[a]) || (a - b)).slice(0, Math.round(.5 * prob.nAct) - keep.length)), type = new Uint8Array(prob.nel); for (const e of solid) type[e] = 1; des[kind] = type;
    const cases = prob.cases ?? [{ f: prob.f, w: 1 }], one = Float32Array.from(type), c = []; let filt = 0; for (const e of free) filt += x[e];
    for (const q of cases) { const p = { ...prob, cases: undefined, f: q.f, type, nAct: solid.length, nFree: solid.length, nPas: 0 }, o = new BandSimp(device, p, {}), op = new Op64(p, one); setE(o, one, one); await o.solve({ tol: 1e-3, maxit: 600 }); const [u] = await o.readU(), s = await solve64(o, op, q.f, u); c.push([q.w, s.c, s.relres]); o.destroy(); }
    out[part][kind] = { filtered: r.c, change: r.change, binary: c.reduce((s, q) => s + q[0] * q[1], 0), cases: c, passive: keep.length / prob.nAct, filtered_volume: (filt + keep.length) / prob.nAct, target: .5, hist };
  }
  let i = 0, u = 0; des.present.forEach((a, e) => { const b = des.exact[e]; i += a & b; u += a | b; }); const [a, b] = [out[part].present, out[part].exact]; out[part].J = i / u; out[part].filtered_change = 100 * (b.filtered / a.filtered - 1); out[part].binary_change = 100 * (b.binary / a.binary - 1);
  console.log(part, 'passivo', (100 * a.passive).toFixed(1) + '%', 'J', out[part].J.toFixed(4), 'filtrada', a.filtered.toFixed(5), b.filtered.toFixed(5), out[part].filtered_change.toFixed(3) + '%', 'binaria', a.binary.toFixed(5), b.binary.toFixed(5), out[part].binary_change.toFixed(3) + '%', 'vol', a.filtered_volume.toFixed(4), b.filtered_volume.toFixed(4));
}
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1)); process.exit(0);
