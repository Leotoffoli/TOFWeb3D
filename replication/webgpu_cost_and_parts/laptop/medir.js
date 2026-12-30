// Item W of PROTOCOL.md: the prepared examples of the published page (served under /app/), check included, and the bell crank with 192 voxels.
const $ = (id) => document.getElementById(id), now = () => performance.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)), q = new URLSearchParams(location.search);
const say = (t) => { $('log').textContent += t + '\n'; $('log').scrollTop = 1e9; }, get = async (u) => (await fetch(u, { cache: 'no-store' })).json();
const save = async (name, v) => { const r = await fetch(`/record?name=${name}`, { method: 'POST', body: JSON.stringify(v) }); if (!r.ok) throw Error('o resultado não foi gravado'); };
let left = false, total = 1, step = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) { left = true; $('warn').textContent = 'A janela saiu da frente durante a medição.'; } });
const advance = (t) => { $('now').textContent = t; $('bar').style.width = 100 * step++ / total + '%'; };
const until = async (f, ms, what) => { const t = now(); while (!f()) { if (now() - t > ms) throw Error('tempo esgotado: ' + what); await wait(20); } };

async function runs(done, reps) {
  const f = document.createElement('iframe'); f.src = '/app/app.html'; $('frame').append(f); await new Promise((r) => { f.onload = r; }); const w = f.contentWindow, blobs = [], errors = [];
  { const o = w.URL.createObjectURL.bind(w.URL); w.URL.createObjectURL = (b) => { blobs.push(b); return o(b); }; w.HTMLAnchorElement.prototype.click = function () {}; w.addEventListener('error', (e) => errors.push(e.message)); }
  const D = () => f.contentDocument, s = (x) => D().querySelector(x), cards = () => [...D().querySelectorAll('.card:not(.own)')]; await until(() => cards().length === 7, 30000, 'abrir a página'); await wait(3000); const names = cards().map((c) => c.querySelector('b').textContent);
  const ready = () => D().body.dataset.step === 'result' && !s('#pResult').hidden && s('#nums dd') && ![...D().querySelectorAll('#nums dd')].some((e) => e.textContent === '…') && /[\d–]/.test(s('#stiff').textContent), set = (id, v) => { const e = s(id); e.value = v; for (const t of ['input', 'change']) e.dispatchEvent(new w.Event(t, { bubbles: true })); };
  const marked = () => D().body.dataset.step === 'marks' && !s('#main').disabled && s('#wait').hidden;
  const one = async (i, k, large, key) => {
    left = document.hidden; blobs.length = 0; s('[data-go=part]').click(); await wait(150); cards()[i].click(); await until(marked, 60000, 'abrir o exemplo'); await wait(500);
    if (large) { s('#options').open = true; s('[data-r="192"]').click(); await wait(1500); await until(marked, 120000, 'mudar o nível de detalhe'); s('#effort [data-n="30"]').click(); set('#volume', 50); set('#ring', 9); await wait(3000); await until(marked, 120000, 'preparar'); }
    const cfg = { material: s('#amount').textContent, layers: +s('#ring').value, kept: s('#ringSize').textContent, level: s('#res .on, #res [aria-pressed=true]')?.dataset.r, grid: s('#gridinfo').textContent }, t = now(); s('#main').click(); await wait(30); await until(ready, large ? 900000 : 600000, 'otimizar'); const seconds = (now() - t) / 1000;
    const r = { example: names[i], index: i, run: k, large, when: new Date().toISOString(), seconds, ...cfg, stiffness: s('#stiff').textContent, names: [...D().querySelectorAll('#nums dt')].map((e) => e.textContent), numbers: [...D().querySelectorAll('#nums dd')].map((e) => e.textContent), notes: [...D().querySelectorAll('#checks li')].map((e) => (e.className || 'ok') + ': ' + e.textContent), hidden: left, errors: [...errors] };
    blobs.length = 0; s('#saveTv').click(); await wait(300); r.design = blobs.length ? await blobs.at(-1).text() : null; await save(key, r); say(`${names[i]}${large ? ' 192' : ''} ${k}: ${seconds.toFixed(1)} s · ${r.numbers.slice(0, 3).join(' · ')}`); return !left;
  };
  const go = async (i, k, large, text) => { const key = (large ? 'big_' : 'ex_') + i + '_' + k; advance(text); if (done.has(key)) return; if (!await one(i, k, large, key)) await one(i, k, large, key + '_again'); };
  for (let i = 0; i < 7; i++) for (let k = 1; k <= reps; k++) await go(i, k, false, `Parte 1 de 2 · exemplo ${i + 1} de 7 · volta ${k} de ${reps}`);
  const crank = names.findIndex((n) => /balancim|crank/i.test(n)); if (crank < 0) throw Error('sem balancim');
  for (let k = 1; k <= reps; k++) await go(crank, k, true, `Parte 2 de 2 · balancim com mais detalhe · volta ${k} de ${reps}`);
  f.remove();
}

$('go').onclick = async () => {
  $('go').hidden = true; let lock = null;
  try {
    lock = await navigator.wakeLock?.request('screen').catch(() => null); const ad = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }), power = await navigator.getBattery?.(); if (!ad) throw Error('este navegador não oferece WebGPU nesta página');
    if (power && !power.charging) $('warn').textContent = 'O computador não está carregando: confira a tomada.';
    const done = new Set(await get('/done')), reps = q.has('teste') ? 1 : 3; total = 8 * reps;
    await save('machine_' + Date.now(), { when: new Date().toISOString(), userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, screen: [screen.width, screen.height, devicePixelRatio], charging: power?.charging, wakeLock: !!lock, gpu: [ad.info.vendor, ad.info.architecture, ad.info.description], binding: ad.limits.maxStorageBufferBindingSize });
    await runs(done, reps); await save('end_' + Date.now(), { when: new Date().toISOString() }); $('bar').style.width = '100%'; $('now').textContent = 'Pronto! Pode fechar esta janela.';
  } catch (e) { $('now').textContent = 'Parou: ' + e.message + ' (recarregue a página e clique em Começar: ela continua de onde parou)'; save('error_' + Date.now(), { when: new Date().toISOString(), error: String(e.stack ?? e) }).catch(() => {}); }
  lock?.release();
};
