// Timed series over the test parts in the browser. Every run is sent to the test server, and a reloaded page goes on where it stopped.
//  full  : 60 design steps on the target grid, every solve to 1e-3
//  site  : schedule of the application (40 steps on the half-resolution grid, 30 on the target grid)
//  first : first version of the optimizer, 60 design steps, served from /antigo/
import { parseTopVoxel, topVoxelProblem } from '../src/topvoxel.js';
import { BandSimp } from '../src/band.js';
import { Studio } from '../src/estudio.js';

const $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search), now = () => performance.now();
const say = (t) => { $('log').textContent += t + '\n'; $('log').scrollTop = 1e9; };
const post = async (path, body) => { for (let i = 0; ; i++) try { const r = await fetch(path, { method: 'POST', body }); if (!r.ok) throw Error(r.status); return; } catch (e) { if (i > 20) throw e; await new Promise((r) => setTimeout(r, 3000)); } };
const plan = (q.get('plano') ?? 'full,site;full,site;full,site;first').split(';').map((s) => s.split(','));
let fail = null;

const run = {
  async full(device, prob, rec) {
    const o = new BandSimp(device, prob, {}); for (let k = 0; k < 60 && !fail; k++) rec(await o.step({ tol: 1e-3, maxit: 300 }), 0);
    return { read: () => o.readX('xPhys'), end: () => o.destroy() };
  },
  async site(device, prob, rec) {
    const s = new Studio(device), r = await s.design(prob, { onStep: (e) => rec(e, e.level) });
    return { read: () => r.opt.readX('xPhys'), end: () => s.destroy(), misses: r.misses };
  },
  async first(device, prob, rec) {
    const { SimpGPU } = await import('/antigo/simp.js'), o = new SimpGPU(device, prob, { rmin: Math.sqrt(3), penal: 3, emin: 1e-4, move: 0.2, check: 2 });
    for (let k = 0; k < 60 && !fail; k++) rec(await o.step({ tol: 1e-3, maxit: 300 }), 0);
    return { read: () => o.readX('xPhys'), end: () => o.destroy?.() };
  },
};

async function main() {
  const ad = await navigator.gpu?.requestAdapter({ powerPreference: 'low-power' }); if (!ad) throw Error('este navegador não oferece WebGPU nesta página');
  const device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
  device.lost.then((i) => { fail = 'device lost: ' + i.message; }); device.addEventListener('uncapturederror', (e) => { fail ??= e.error.message; });
  const lock = async () => { try { await navigator.wakeLock?.request('screen'); } catch { /* the page still runs */ } }; await lock();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) lock(); });
  const bat = await navigator.getBattery?.(), power = () => { $('warn').textContent = bat && !bat.charging ? 'Ligue o computador na tomada.' : ''; }; power(); bat?.addEventListener('chargingchange', power);
  const base = { gpu: { vendor: ad.info.vendor, architecture: ad.info.architecture, description: ad.info.description }, userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory, binding: ad.limits.maxStorageBufferBindingSize };
  const get = async (u) => (await fetch(u, { cache: 'no-store' })).json(), only = q.get('pecas')?.split(','), parts = (await get('/lista')).filter((p) => !only || only.some((o) => p.includes(o)));
  const jobs = plan.flatMap((modes, i) => parts.flatMap((part) => modes.map((mode) => ({ round: i + 1, part, mode })))), key = (j) => `${j.round}_${j.mode}_${j.part.replace('.TopVoxel', '')}`;
  const done = new Set(await get('/series')), t0 = now(); let here = 0, n = jobs.filter((j) => done.has(key(j))).length; if (n) say(`${n} medições já feitas`);
  for (const j of jobs) {
    if (done.has(key(j))) continue;
    $('now').textContent = `Volta ${j.round} de ${plan.length} · peça ${parts.indexOf(j.part) + 1} de ${parts.length} · ${{ full: 'completo', site: 'como no site', first: 'motor antigo' }[j.mode]}`;
    const prob = topVoxelProblem(parseTopVoxel(await (await fetch('/pecas/' + j.part, { cache: 'no-store' })).text())), hist = []; let hidden = document.hidden;
    await device.queue.onSubmittedWorkDone(); const t = now(); let last = t;
    const r = await run[j.mode](device, prob, (e, level) => { const c = now(); hist.push([level, e.c, e.change, e.cg, e.relres, +(c - last).toFixed(1)]); last = c; hidden ||= document.hidden; });
    const seconds = (now() - t) / 1000; if (fail) throw Error(fail);
    const x = await r.read(); r.end();
    await post(`/campo?nome=${key(j)}`, x);
    await post(`/serie?nome=${key(j)}`, JSON.stringify({ ...j, when: new Date().toISOString(), seconds, grid: [prob.nx, prob.ny, prob.nz], nAct: prob.nAct, cg: hist.reduce((s, h) => s + h[3], 0), misses: r.misses ?? hist.filter((h) => h[4] > 1e-3).length, columns: ['level', 'c', 'change', 'cg', 'relres', 'ms'], hist, hidden, charging: bat?.charging, ...base }));
    n++; here++; say(`${key(j)}: ${seconds.toFixed(1)} s`); $('bar').style.width = 100 * n / jobs.length + '%';
    $('left').textContent = `${n} de ${jobs.length} medições · ${Math.round((now() - t0) / 60000)} min`;
    if (here % 12 === 0) { location.reload(); return; }                    // a fresh page now and then keeps memory low
  }
  $('now').textContent = 'Pronto! Pode fechar esta janela.'; $('bar').style.width = '100%';
}
main().catch((e) => { $('now').textContent = 'Parou: ' + e.message; post('/serie?nome=erro_' + Date.now(), JSON.stringify({ erro: String(e.stack ?? e), userAgent: navigator.userAgent })).finally(() => setTimeout(() => location.reload(), 20000)); });
