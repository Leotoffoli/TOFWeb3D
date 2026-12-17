// Public page: loads a TopVoxel part, runs SIMP on the GPU of this device and shows the binary design in 3D.
// Everything runs locally; the page makes no request other than fetching its own files.
import { parseTopVoxel, topVoxelProblem, designTopVoxel } from './src/topvoxel.js';
import { SimpGPU } from './src/simp.js';
import { surfaceNets } from './src/malha.js';
import { Vista3D, quadroDe } from './web/vista3d.js';

const $ = (id) => document.getElementById(id);
const log = (s) => { const el = $('log'); el.textContent += s + '\n'; el.scrollTop = el.scrollHeight; };
const state = (s, cls = '') => { $('state').textContent = s; $('state').className = 'state ' + cls; };
const BYTES_PER_BOX_VOXEL = 365; // measured GPU memory of the optimizer per voxel of the padded box

let device = null, maxBuffer = 0, gpuError = null, stopped = false;
let text = null, name = '', lastDesign = null;
const view = new Vista3D($('view'));
let frame = null; // bounding box of the whole part: the design is shown in the same frame
function fitCanvas() {
  const cv = $('view'), r = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(cv.clientWidth * r); cv.height = Math.round(cv.clientHeight * r);
  view.desenha();
}
window.addEventListener('resize', fitCanvas);

function showInfo(pairs) { $('info').innerHTML = pairs.map(([k, v, c]) => `<dt>${k}</dt><dd class="${c || ''}">${v}</dd>`).join(''); }

async function initGPU() {
  if (!navigator.gpu) {
    showInfo([['WebGPU', 'not available in this browser (use a recent Chrome, Edge or Safari)', 'err'], ['Browser', navigator.userAgent]]);
    return false;
  }
  // low-power (integrated) GPU by default; ?gpu=high asks for the discrete one
  const pref = new URLSearchParams(location.search).get('gpu') === 'high' ? 'high-performance' : 'low-power';
  const ad = await navigator.gpu.requestAdapter({ powerPreference: pref });
  if (!ad) { showInfo([['WebGPU', 'no adapter available', 'err']]); return false; }
  const inf = ad.info || {};
  device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
  maxBuffer = ad.limits.maxStorageBufferBindingSize;
  device.lost.then((i) => { gpuError = 'device lost: ' + i.message; state(gpuError, 'err'); });
  device.addEventListener('uncapturederror', (e) => { if (!gpuError) { gpuError = e.error.message; log('GPU error: ' + gpuError); } });
  const mb = (b) => (b / 2 ** 20).toFixed(0) + ' MB';
  showInfo([
    ['WebGPU', 'available', 'ok'],
    ['GPU', [inf.vendor, inf.architecture, inf.description].filter(Boolean).join(' · ') || '(not reported by the browser)'],
    ['Largest binding', mb(ad.limits.maxStorageBufferBindingSize)],
  ]);
  return true;
}

function problem() {
  const vf = Math.min(0.95, Math.max(0.05, +$('vf').value.replace(',', '.') || 0.4));
  return topVoxelProblem(parseTopVoxel(text), { v0Active: vf });
}

function describe() {
  const p = problem();
  const box = p.nx * p.ny * p.nz;
  const gb = (box * BYTES_PER_BOX_VOXEL / 2 ** 30).toFixed(2);
  $('size').innerHTML = `<small>${name}: ${p.nAct.toLocaleString('en')} active voxels in a ${p.nx}×${p.ny}×${p.nz} box; about ${gb} GB of GPU memory.</small>`;
  const occ = new Uint8Array(p.nel); for (let e = 0; e < p.nel; e++) occ[e] = p.type[e] ? 1 : 0;
  frame = null;
  draw(p, occ, [0.62, 0.65, 0.70]);
}

function draw(p, occ, color) {
  const m = surfaceNets([p.nx, p.ny, p.nz], occ, { blur: 2 });
  if (!frame) frame = quadroDe(m);
  fitCanvas();
  view.malha(m, frame, color);
}

async function loadExample(f) {
  const r = await fetch('parts/' + f); if (!r.ok) throw new Error('cannot read ' + f);
  text = await r.text(); name = f.replace('.TopVoxel', ''); lastDesign = null; $('save').disabled = true;
  describe();
}

async function run() {
  $('run').disabled = true; $('stop').disabled = false; $('save').disabled = true; stopped = false; gpuError = null;
  const iters = Math.max(1, +$('iters').value | 0);
  const p = problem();
  log(`${name}: ${p.nx}×${p.ny}×${p.nz} box, ${p.nAct} active voxels, ${iters} iterations`);
  const t0 = performance.now();
  const opt = new SimpGPU(device, p, { rmin: Math.sqrt(3), penal: 3, emin: 1e-4, move: 0.2, check: 2 });
  let k = 0;
  try {
    for (; k < iters && !stopped && !gpuError; k++) {
      const r = await opt.step({ tol: 1e-3, maxit: 300 });
      if (!Number.isFinite(r.c) || r.c <= 0) { gpuError = 'invalid compliance ' + r.c; break; }
      $('prog').style.width = (100 * (k + 1) / iters).toFixed(1) + '%';
      state(`iteration ${k + 1} of ${iters} · compliance ${r.c.toExponential(4)} · ${((performance.now() - t0) / 1000).toFixed(1)} s`);
      if (k < 3 || (k + 1) % 10 === 0) log(`  it ${k + 1}: C = ${r.c.toExponential(4)}, change ${r.change.toFixed(3)}, CG ${r.cg}`);
    }
    const xp = await opt.readX('xPhys');
    // binary design: the k free voxels of largest physical density, plus passive voxels
    const free = []; for (let e = 0; e < p.nel; e++) if (p.type[e] === 1) free.push(e);
    free.sort((a, b) => (xp[b] - xp[a]) || (a - b));
    const occ = new Uint8Array(p.nel); const nk = Math.round(p.vfFree * p.nFree);
    for (let i = 0; i < nk; i++) occ[free[i]] = 1; for (let e = 0; e < p.nel; e++) if (p.type[e] === 2) occ[e] = 1;
    draw(p, occ, [0.22, 0.50, 0.82]);
    lastDesign = designTopVoxel(text, p, xp); $('save').disabled = false;
    const s = ((performance.now() - t0) / 1000).toFixed(1);
    if (gpuError) state(`stopped by an error after ${k} iterations: ${gpuError}`, 'err');
    else state(`${k} iterations in ${s} s${stopped ? ' (stopped)' : ''}`, 'ok');
    log(`${name}: ${k} iterations in ${s} s`);
  } catch (e) {
    state('error: ' + e.message, 'err'); log(String(e.stack || e));
  } finally {
    opt.destroy?.();
    $('run').disabled = false; $('stop').disabled = true;
  }
}

$('run').onclick = run;
$('stop').onclick = () => { stopped = true; };
$('vf').onchange = () => text && describe();
$('part').onchange = () => loadExample($('part').value).catch((e) => state(e.message, 'err'));
$('file').onchange = async () => {
  const f = $('file').files[0]; if (!f) return;
  text = await f.text(); name = f.name.replace(/\.TopVoxel$/i, ''); lastDesign = null; $('save').disabled = true;
  try { describe(); } catch (e) { state('cannot read this file as TopVoxel: ' + e.message, 'err'); }
};
$('save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lastDesign], { type: 'text/plain' }));
  a.download = name + '_design.TopVoxel'; a.click(); URL.revokeObjectURL(a.href);
};

(async () => {
  const ok = await initGPU();
  const list = await (await fetch('parts/index.json')).json();
  $('part').innerHTML = list.map((f) => `<option value="${f}">${f.replace('.TopVoxel', '')}</option>`).join('');
  $('part').value = list.includes('thingi_100035.TopVoxel') ? 'thingi_100035.TopVoxel' : list[0];
  await loadExample($('part').value);
  $('run').disabled = !ok;
})().catch((e) => { state('error: ' + e.message, 'err'); log(String(e.stack || e)); });
