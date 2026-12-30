// Test of the check (src/check.js) inside the browser: for every test part, the recorded final field and its binary design are analysed as in the
// page and then checked. The records are sent to the test server; the double-precision references are computed elsewhere for the same designs.
import { parseTopVoxel, topVoxelProblem } from '/src/topvoxel.js';
import { BandSimp } from '/src/band.js';
import { check } from '/src/check.js';

const $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search), now = () => performance.now(), say = (t) => { $('log').textContent += t + '\n'; $('log').scrollTop = 1e9; };
let fail = null;
// rank threshold of the page: as many free voxels as the prescribed volume, the densest first
function binaryDesign(prob, x) {
  const free = []; for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 1) free.push(e); const order = Uint32Array.from(free).sort((a, b) => (x[b] - x[a]) || (a - b)), occ = new Float32Array(prob.nel), k = Math.round(prob.vfFree * prob.nFree);
  for (let i = 0; i < k; i++) occ[order[i]] = 1; for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 2) occ[e] = 1; return occ;
}
async function main() {
  const ad = await navigator.gpu?.requestAdapter({ powerPreference: 'low-power' }); if (!ad) throw Error('este navegador não oferece WebGPU nesta página');
  const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
  device.lost.then((i) => { fail = 'device lost: ' + i.message; }); device.addEventListener('uncapturederror', (e) => { fail ??= e.error.message; });
  const base = { gpu: { vendor: ad.info.vendor, architecture: ad.info.architecture, description: ad.info.description }, userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency };
  const get = async (u) => (await fetch(u, { cache: 'no-store' })).json(), parts = await get('/list'), done = new Set(await get('/done')); let n = 0;
  for (const part of parts) {
    const id = part.replace(/^thingi_|\.TopVoxel$/g, ''), key = `1_check_${id}`; n++; $('now').textContent = `Peça ${n} de ${parts.length}`; if (done.has(key)) continue;
    const prob = topVoxelProblem(parseTopVoxel(await (await fetch('/parts/' + part, { cache: 'no-store' })).text())), x = new Float32Array(await (await fetch(`/fields/${id}`, { cache: 'no-store' })).arrayBuffer());
    const o = new BandSimp(device, prob, {}), rec = {}, one = Float32Array.from(prob.type, (t) => +!!t); await o.analyse(one);
    for (const [name, f] of [['binary', binaryDesign(prob, x)], ['field', x]]) {
      await device.queue.onSubmittedWorkDone(); let t = now(); const a = await o.analyse(f), ms_solve = now() - t; t = now(); const c = await check(o); rec[name] = { solid: f.reduce((s, v) => s + v, 0), analysis: a, check: c, ms_solve, ms_check: now() - t };
    }
    o.destroy(); if (fail) throw Error(fail);
    await fetch(`/record?name=${key}`, { method: 'POST', body: JSON.stringify({ id, nAct: prob.nAct, when: new Date().toISOString(), hidden: document.hidden, ...rec, ...base }) }); say(`${id}: ${rec.binary.check.compliance} · ${rec.binary.ms_check.toFixed(0)} ms`); $('bar').style.width = 100 * n / parts.length + '%';
  }
  $('now').textContent = 'Pronto! Pode fechar esta janela.';
}
main().catch((e) => { $('now').textContent = 'Parou: ' + e.message; fetch('/record?name=erro_' + Date.now(), { method: 'POST', body: JSON.stringify({ erro: String(e.stack ?? e) }) }); });
