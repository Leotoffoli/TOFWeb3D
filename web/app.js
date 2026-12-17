import { parseTopVoxel, topVoxelProblem, designTopVoxel } from '../src/topvoxel.js';
import { SimpGPU } from '../src/simp.js';

const $ = (id) => document.getElementById(id);
const logEl = $('log');
const log = (s) => { logEl.textContent += s + '\n'; logEl.scrollTop = logEl.scrollHeight; };
const estado = (s, cls = '') => { $('estado').textContent = s; $('estado').className = 'estado ' + cls; };
const envia = (tipo, dados) => fetch('/resultado?tipo=' + tipo, { method: 'POST', body: JSON.stringify(dados) }).catch((e) => log('falha ao enviar: ' + e));
const agora = () => new Date().toISOString();

let device = null, adapterInfo = {}, limites = {}, erroGPU = null;

function mostraInfo(pares) {
  $('info').innerHTML = pares.map(([k, v, c]) => `<dt>${k}</dt><dd class="${c || ''}">${v}</dd>`).join('');
}

async function iniciaGPU() {
  const ua = navigator.userAgent;
  const base = { userAgent: ua, cores: navigator.hardwareConcurrency, memoriaGB: navigator.deviceMemory ?? null, seguro: window.isSecureContext };
  if (!navigator.gpu) {
    mostraInfo([['WebGPU', 'indisponível neste navegador', 'erro'], ['Navegador', ua], ['Contexto seguro', String(window.isSecureContext)]]);
    envia('info', { quando: agora(), ...base, webgpu: false });
    return;
  }
  // default: the low-power (integrated) GPU, the target of this study; ?gpu=alto asks for the discrete one
  const pref = new URLSearchParams(location.search).get('gpu') === 'alto' ? 'high-performance' : 'low-power';
  const ad = await navigator.gpu.requestAdapter({ powerPreference: pref });
  if (!ad) {
    mostraInfo([['WebGPU', 'nenhum adaptador disponível', 'erro'], ['Navegador', ua]]);
    envia('info', { quando: agora(), ...base, webgpu: true, adaptador: null });
    return;
  }
  const inf = ad.info || (ad.requestAdapterInfo ? await ad.requestAdapterInfo() : {});
  adapterInfo = { vendor: inf.vendor, architecture: inf.architecture, device: inf.device, description: inf.description, powerPreference: pref };
  for (const k of ['maxStorageBufferBindingSize', 'maxBufferSize', 'maxComputeWorkgroupsPerDimension', 'maxStorageBuffersPerShaderStage', 'maxComputeInvocationsPerWorkgroup']) limites[k] = ad.limits[k];
  device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
  device.lost.then((i) => { erroGPU = 'dispositivo perdido: ' + i.reason + ' ' + i.message; log(erroGPU); estado(erroGPU, 'erro'); envia('erro', { quando: agora(), erro: erroGPU, adapterInfo }); });
  device.addEventListener('uncapturederror', (e) => { if (!erroGPU) { erroGPU = e.error.message; log('erro de GPU: ' + erroGPU); envia('erro', { quando: agora(), erro: erroGPU, adapterInfo }); } });
  const mb = (b) => (b / 2 ** 20).toFixed(0) + ' MB';
  mostraInfo([
    ['WebGPU', 'disponível', 'ok'],
    ['GPU', [inf.vendor, inf.architecture, inf.description].filter(Boolean).join(' · ') || '(não informado pelo navegador)'],
    ['Maior buffer', mb(ad.limits.maxBufferSize) + ' (ligação: ' + mb(ad.limits.maxStorageBufferBindingSize) + ')'],
    ['Núcleos de CPU', String(navigator.hardwareConcurrency)],
    ['Navegador', ua],
  ]);
  envia('info', { quando: agora(), ...base, webgpu: true, adapterInfo, limites });
  $('rodar').disabled = false;
}

function desenha(prob, design) {
  // three projections: number of solid voxels along the view direction (darker = thicker)
  const { nx, ny, nz } = prob;
  const P = { vxy: [nx, ny, new Uint16Array(nx * ny), new Uint8Array(nx * ny)], vxz: [nx, nz, new Uint16Array(nx * nz), new Uint8Array(nx * nz)], vzy: [nz, ny, new Uint16Array(nz * ny), new Uint8Array(nz * ny)] };
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
    const e = (x * ny + y) * nz + z; if (!prob.type[e]) continue;
    const s = design[e];
    for (const [id, i] of [['vxy', y * nx + x], ['vxz', z * nx + x], ['vzy', y * nz + z]]) { P[id][3][i] = 1; P[id][2][i] += s; }
  }
  const esc = Math.max(1, Math.floor(320 / Math.max(nx, ny, nz)));
  for (const [id, [w, h, cnt, ativo]] of Object.entries(P)) {
    const cv = $(id); cv.width = w; cv.height = h; cv.style.width = w * esc + 'px'; cv.style.height = h * esc + 'px';
    const ctx = cv.getContext('2d'); const img = ctx.createImageData(w, h);
    let mx = 1; for (const v of cnt) mx = Math.max(mx, v);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, p = ((h - 1 - j) * w + i) * 4;
      let rgb = [255, 255, 255];
      if (cnt[k]) { const t = 0.25 + 0.75 * Math.sqrt(cnt[k] / mx); rgb = [255 - t * 225, 255 - t * 160, 255 - t * 50]; }
      else if (ativo[k]) rgb = [236, 238, 242];
      img.data[p] = rgb[0]; img.data[p + 1] = rgb[1]; img.data[p + 2] = rgb[2]; img.data[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
}

async function rodaPeca(nome, iters, iPeca, nPecas) {
  erroGPU = null;
  estado(`baixando ${nome}…`);
  const t0 = performance.now();
  const texto = await (await fetch('/pecas/' + nome, { cache: 'no-store' })).text();
  const prob = topVoxelProblem(parseTopVoxel(texto));
  const tLeitura = performance.now() - t0;
  log(`${nome}: grade ${prob.nx}×${prob.ny}×${prob.nz}, ${prob.nAct} elementos ativos`);
  const t1 = performance.now();
  const opt = new SimpGPU(device, prob, { rmin: Math.sqrt(3), penal: 3, emin: 1e-4, move: 0.2, check: 2 });
  const tMontagem = performance.now() - t1;
  const hist = [];
  for (let k = 0; k < iters; k++) {
    if (erroGPU) break;
    const ts = performance.now();
    const r = await opt.step({ tol: 1e-3, maxit: 300 });
    const dt = performance.now() - ts;
    hist.push({ it: k + 1, c: r.c, change: r.change, cg: r.cg, relres: r.relres, ms: dt });
    const feito = (iPeca + (k + 1) / iters) / nPecas;
    $('prog').style.width = (100 * feito).toFixed(1) + '%';
    estado(`${nome}: iteração ${k + 1} de ${iters} · ${((performance.now() - t1) / 1000).toFixed(1)} s`);
    if (k < 3 || (k + 1) % 10 === 0) log(`  it ${k + 1}: c = ${r.c.toExponential(4)}, CG ${r.cg}, ${dt.toFixed(0)} ms`);
  }
  const tTotal = performance.now() - t1;
  const xp = await opt.readX('xPhys');
  const tvOut = designTopVoxel(texto, prob, xp);
  // marca o projeto binário para desenhar
  const livres = []; for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 1) livres.push(e);
  livres.sort((a, b) => (xp[b] - xp[a]) || (a - b));
  const des = new Uint8Array(prob.nel); const k = Math.round(prob.vfFree * prob.nFree);
  for (let i = 0; i < k; i++) des[livres[i]] = 1; for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 2) des[e] = 1;
  desenha(prob, des);
  const res = { quando: agora(), peca: nome, iters: hist.length, grade: [prob.nx, prob.ny, prob.nz], nAct: prob.nAct, tLeitura_ms: tLeitura, tMontagem_ms: tMontagem, tTotal_s: tTotal / 1000, erroGPU, adapterInfo, limites, userAgent: navigator.userAgent, hist, topvoxel: tvOut };
  await envia('resultado', res);
  log(`${nome}: ${hist.length} iterações em ${(tTotal / 1000).toFixed(1)} s${erroGPU ? ' (com erro)' : ''}; resultado enviado`);
  opt.destroy?.();
  return !erroGPU;
}

$('rodar').onclick = async () => {
  $('rodar').disabled = true;
  const iters = Math.max(1, +$('iters').value | 0);
  let lista = $('todas').checked ? [...$('peca').options].map((o) => o.value) : [$('peca').value];
  if ($('todas').checked) {
    // resume: skip parts this browser already finished (results kept on the test machine)
    const feitos = new Set(await (await fetch('/feitos?iters=' + iters, { cache: 'no-store' })).json());
    const antes = lista.length; lista = lista.filter((p) => !feitos.has(p));
    if (antes > lista.length) log(`${antes - lista.length} peças já concluídas neste computador; faltam ${lista.length}`);
  }
  try {
    for (let i = 0; i < lista.length; i++) {
      const ok = await rodaPeca(lista[i], iters, i, lista.length);
      if (!ok) break;
    }
    if (!erroGPU) estado('concluído; resultados enviados', 'ok');
  } catch (e) {
    log('erro: ' + (e.stack || e)); estado('erro: ' + e.message, 'erro');
    envia('erro', { quando: agora(), erro: String(e.stack || e), adapterInfo });
  }
  $('rodar').disabled = false;
};

(async () => {
  try {
    const l = await (await fetch('/lista')).json();
    $('peca').innerHTML = l.map((f) => `<option value="${f}">${f.replace('.TopVoxel', '')}</option>`).join('');
    $('peca').value = l.includes('thingi_100035.TopVoxel') ? 'thingi_100035.TopVoxel' : l[0];
    await iniciaGPU();
  } catch (e) {
    log('erro: ' + (e.stack || e)); estado('erro: ' + e.message, 'erro');
    envia('erro', { quando: agora(), erro: String(e.stack || e) });
  }
})();
