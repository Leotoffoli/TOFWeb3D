// Item I of PROTOCOL.md: the prepared examples of the page (served under /app/) with the check included, and the check of the 27 files.
import { parseTopVoxel, topVoxelProblem } from '/src/topvoxel.js';
import { BandSimp } from '/src/band.js';
import { check, operator } from '/src/check.js';

const $ = (id) => document.getElementById(id), now = () => performance.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)), q = new URLSearchParams(location.search);
const say = (t) => { $('log').textContent += t + '\n'; $('log').scrollTop = 1e9; }, get = async (u) => (await fetch(u, { cache: 'no-store' })).json();
const save = async (name, v) => { const r = await fetch(`/record?name=${name}`, { method: 'POST', body: JSON.stringify(v) }); if (!r.ok) throw Error('o resultado não foi gravado'); };
let left = false, total = 1, step = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) { left = true; $('warn').textContent = 'A janela saiu da frente durante a medição.'; } });
const advance = (t) => { $('now').textContent = t; $('bar').style.width = 100 * step++ / total + '%'; };
const until = async (f, ms, what) => { const t = now(); while (!f()) { if (now() - t > ms) throw Error('tempo esgotado: ' + what); await wait(20); } };

// rank threshold of the page: as many free voxels as the prescribed volume, the densest first
function binaryDesign(prob, x) {
  const free = []; for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 1) free.push(e); const order = Uint32Array.from(free).sort((a, b) => (x[b] - x[a]) || (a - b)), occ = new Float32Array(prob.nel), k = Math.round(prob.vfFree * prob.nFree);
  for (let i = 0; i < k; i++) occ[order[i]] = 1; for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 2) occ[e] = 1; return occ;
}

async function examples(done, reps) {
  const f = document.createElement('iframe'); f.src = '/app/app.html'; $('frame').append(f); await new Promise((r) => { f.onload = r; });
  const D = () => f.contentDocument, s = (x) => D().querySelector(x), cards = () => [...D().querySelectorAll('.card:not(.own)')]; await until(() => cards().length === 7, 30000, 'abrir a página'); await wait(3000); const names = cards().map((c) => c.querySelector('b').textContent);
  const ready = () => D().body.dataset.step === 'result' && !s('#pResult').hidden && s('#nums dd') && ![...D().querySelectorAll('#nums dd')].some((e) => e.textContent === '…') && /[\d–]/.test(s('#stiff').textContent);
  for (const [i, n] of names.entries()) for (let k = 1; k <= reps; k++) {
    advance(`Parte 1 de 2 · exemplo ${i + 1} de 7 · volta ${k} de ${reps}`); const key = `ex_${i}_${k}`; if (done.has(key)) continue; left = document.hidden;
    s('[data-go=part]').click(); await wait(150); cards()[i].click(); await until(() => D().body.dataset.step === 'marks' && !s('#main').disabled && s('#wait').hidden, 60000, 'abrir o exemplo'); await wait(500);
    const set = { material: s('#amount').textContent, layers: +s('#ring').value }, t = now(); s('#main').click(); await wait(30); await until(ready, 600000, 'otimizar'); const seconds = (now() - t) / 1000;
    const r = { example: n, index: i, run: k, when: new Date().toISOString(), seconds, ...set, stiffness: s('#stiff').textContent, names: [...D().querySelectorAll('#nums dt')].map((e) => e.textContent), numbers: [...D().querySelectorAll('#nums dd')].map((e) => e.textContent), notes: [...D().querySelectorAll('#checks li')].map((e) => (e.className || 'ok') + ': ' + e.textContent), hidden: left };
    await save(key, r); say(`${n} ${k}: ${seconds.toFixed(1)} s · ${r.numbers.slice(0, 3).join(' · ')}`);
  }
  f.remove(); await wait(1500);
}

async function solutions(done, rounds, parts) {
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'low-power' }), device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
  let fail = null; device.lost.then((i) => { fail = 'device lost: ' + i.message; }); device.addEventListener('uncapturederror', (e) => { fail ??= e.error.message; });
  for (let k = 1; k <= rounds; k++) for (const [n, part] of parts.entries()) {
    const id = part.replace(/^thingi_|\.TopVoxel$/g, ''), key = `check_${k}_${id}`; advance(`Parte 2 de 2 · volta ${k} de ${rounds} · peça ${n + 1} de ${parts.length}`); if (done.has(key)) continue; left = document.hidden;
    const prob = topVoxelProblem(parseTopVoxel(await (await fetch('/parts/' + part, { cache: 'no-store' })).text())), x = new Float32Array(await (await fetch(`/fields/${id}`, { cache: 'no-store' })).arrayBuffer()); if (x.length !== prob.nel) throw Error('campo com tamanho errado: ' + id);
    const o = new BandSimp(device, prob, {}), rec = {}; await o.analyse(Float32Array.from(prob.type, (t) => +!!t));
    for (const [name, f] of k === 1 ? [['binary', binaryDesign(prob, x)], ['field', x]] : [['binary', binaryDesign(prob, x)]]) {
      await device.queue.onSubmittedWorkDone(); let t = now(); const a = await o.analyse(f), ms_solve = now() - t; t = now(); const c = await check(o), ms_check = now() - t;
      const op = operator(prob, await o.read(o.E, o.nel), .3), u = Float64Array.from((await o.readU())[0]); t = now(); await op.apply(u); rec[name] = { analysis: a, check: c, ms_solve, ms_check, ms_product: now() - t };
    }
    o.destroy(); if (fail) throw Error(fail); await save(key, { id, round: k, nAct: prob.nAct, when: new Date().toISOString(), hidden: left, ...rec }); say(`${id}: ${(rec.binary.ms_check / 1000).toFixed(1)} s · ${rec.binary.check.holds ? 'confirmada' : 'AVISO'}`); await wait(50);
  }
}

$('go').onclick = async () => {
  $('go').hidden = true; let lock = null;
  try {
    lock = await navigator.wakeLock?.request('screen').catch(() => null); const ad = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }), low = await navigator.gpu?.requestAdapter({ powerPreference: 'low-power' }), power = await navigator.getBattery?.(); if (!ad) throw Error('este navegador não oferece WebGPU nesta página');
    if (power && !power.charging) $('warn').textContent = 'O computador não está carregando: confira a tomada.';
    const done = new Set(await get('/done')), test = q.has('teste'), parts = (await get('/list')).slice(0, test ? 2 : 99), reps = test ? 1 : 3, rounds = test ? 1 : 3; total = 7 * reps + rounds * parts.length;
    await save('machine_' + Date.now(), { when: new Date().toISOString(), userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, screen: [screen.width, screen.height, devicePixelRatio], charging: power?.charging, wakeLock: !!lock, gpu: [ad, low].map((a) => [a.info.vendor, a.info.architecture, a.info.description]), binding: ad.limits.maxStorageBufferBindingSize });
    await examples(done, reps); await solutions(done, rounds, parts); await save('end_' + Date.now(), { when: new Date().toISOString() }); $('bar').style.width = '100%'; $('now').textContent = 'Pronto! Pode fechar esta janela.';
  } catch (e) { $('now').textContent = 'Parou: ' + e.message + ' (recarregue a página e clique em Começar: ela continua de onde parou)'; save('error_' + Date.now(), { when: new Date().toISOString(), error: String(e.stack ?? e) }).catch(() => {}); }
  lock?.release();
};
