// The interactive use of the optimizer on the ready-made parts: coarse to fine design, restart after a moved
// load, several load cases and the share of stiffness kept.   node test/estudio.mjs [part ...]
import { create, globals } from 'webgpu';
import { Studio, ladder } from '../src/estudio.js';
import { SimpGPU } from '../src/simp.js';
import { parseTopVoxel, topVoxelProblem } from '../site/src-app/src/topvoxel.js';
import { binaryDesign, checkDesign } from '../site/src-app/src/voxel.js';
import { BASES } from '../site/src-app/bases.js';
import { cantilever } from '../site/src-app/classicos.mjs';
Object.assign(globalThis, globals);
const gpu = create([]); globalThis.__keep = gpu; const ad = await gpu.requestAdapter();
const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
device.addEventListener?.('uncapturederror', (e) => { console.error('GPU', e.error.message); process.exit(3); });
const judge = async (p, occ) => { const s = new SimpGPU(device, p), E = Float32Array.from(occ, (o, e) => (p.type[e] ? (o ? 1 : 1e-4) : 0)); s.sol.setE(E); await s.sol.solve({ tol: 1e-4, maxit: 600, check: 10 }); const c = await s.sol.compliance(); s.destroy(); return c; };
const ms = (t) => (performance.now() - t).toFixed(0) + ' ms';
const ask = process.argv.slice(2), VOL = { ponte: .35, biela: .4, suporte: .35, cantilever: .2, mbb: .25, lbeam: .25 };
for (const key of ask.length ? ask : Object.keys(BASES)) {
  const p = topVoxelProblem(parseTopVoxel(BASES[key].make()), { v0Active: VOL[key] }), studio = new Studio(device);
  const L = ladder(p); let t = performance.now(), first = 0;
  const r = await studio.design(p, { onStep: ({ k }) => { if (k === 1) first = performance.now() - t; } }), time = ms(t), x = await r.opt.readX(), occ = binaryDesign(p, x), q = checkDesign(p, occ);
  t = performance.now(); const st = await studio.stiffness(occ), tS = ms(t), own = await judge(p, occ);
  const v1 = new SimpGPU(device, p, { check: 5 }); t = performance.now(); let o; for (let i = 0; i < 60; i++) o = await v1.step({ tol: 1e-3, maxit: 300 }); const t1 = ms(t), c1 = await judge(p, binaryDesign(p, await v1.readX('xPhys'))); v1.destroy();
  console.log(`${key.padEnd(11)} grids ${L.map((g) => g.nAct).join('/')} mismatch ${L.slice(1).map((g) => g.mismatch.toFixed(2)).join(' ') || '-'} | new ${time} (first step ${first.toFixed(0)} ms) binary ${own.toPrecision(5)} | paper 60 steps ${t1} binary ${c1.toPrecision(5)} | ratio ${(own / c1).toFixed(3)} | own judge ${(st.design.c / own).toFixed(4)} | stiffness ${(100 * st.share).toFixed(1)}% in ${tS} | res ${r.relres.toExponential(1)} misses ${r.misses} detached ${q.detached} loose ${q.loose}`);
  if (key === 'cantilever') {
    // the load moves from the bottom to the top of the free end: restart against a new design
    const p2 = topVoxelProblem(parseTopVoxel(cantilever(32)), { v0Active: VOL[key] });
    t = performance.now(); let n = 0; await studio.design(p2, { keep: .6, coarse: 8, stale: () => false, onStep: ({ level }) => { if (level && ++n === 8) console.log('   moved load, 8 coarse steps:', ms(t)); } });
    const cm = await judge(p2, binaryDesign(p2, await studio.last.opt.readX())); console.log('   moved load, finished:', ms(t));
    const s2 = new Studio(device); await s2.design(p2); const cn = await judge(p2, binaryDesign(p2, await s2.last.opt.readX())); s2.destroy();
    console.log('   binary compliance, restarted / new:', (cm / cn).toFixed(3));
  }
  studio.destroy();
}
process.exit(0);
