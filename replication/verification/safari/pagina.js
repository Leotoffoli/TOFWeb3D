// Item F of PROTOCOL.md in a browser: both schedules on the 27 files, and the check of src/check.js on each final field.
import { parseTopVoxel, topVoxelProblem } from '/src/topvoxel.js'; import { BandSimp } from '/src/band.js'; import { Studio } from '/src/estudio.js'; import { check } from '/src/check.js';
const $ = (i) => document.getElementById(i), post = async (n, b) => { const r = await fetch('/put?n=' + n, { method: 'POST', body: b }); if (!r.ok) throw Error(r.status); };
try {
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), dev = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
  let fail = null; dev.lost.then((i) => { fail = 'lost ' + i.message; }); dev.addEventListener('uncapturederror', (e) => { fail ??= e.error.message; });
  const { parts, done } = await (await fetch('/list')).json(); let here = 0;
  for (const part of parts) for (const mode of ['full', 'site']) {
    const key = `${mode}_${part}`; if (done.includes(key)) continue; $('now').textContent = key;
    const prob = topVoxelProblem(parseTopVoxel(await (await fetch(`/parts/${part}.TopVoxel`)).text()), { v0Active: .4 }), hist = [], rec = (e) => hist.push([e.level ?? 0, e.c, e.change, e.cg, e.relres]); let opt, s;
    if (mode === 'site') { s = new Studio(dev); opt = (await s.design(prob, { onStep: rec })).opt; } else { opt = new BandSimp(dev, prob, { emin: 1e-4 }); for (let k = 0; k < 60 && !fail; k++) rec(await opt.step({ tol: 1e-3, maxit: 300 })); }
    const c = await check(opt), x = await opt.readX('xPhys'); if (fail) throw Error(fail); (s ?? opt).destroy(); await post(key + '.f32', x); await post(key + '.json', JSON.stringify({ part, mode, when: new Date().toISOString(), userAgent: navigator.userAgent, gpu: [ad.info?.vendor, ad.info?.architecture, ad.info?.description], nAct: prob.nAct, check: c, columns: ['level', 'c', 'change', 'cg', 'relres'], hist }));
    $('log').textContent += `${key} ${hist.at(-1)[1]} ${c.compliance}\n`; if (++here % 10 === 0) { location.reload(); await new Promise(() => {}); }
  }
  $('now').textContent = 'Pronto.'; await post('FIM.json', '{}');
} catch (e) { $('now').textContent = 'Erro: ' + e.message; await post(`erro_${Date.now()}.json`, JSON.stringify({ error: String(e.stack ?? e), userAgent: navigator.userAgent, at: $('now').textContent })); }
