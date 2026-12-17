import { parseTopVoxel, topVoxelProblem, occupancyFrom } from '../src/topvoxel.js';
import { surfaceNets } from '../src/malha.js';
import { Vista3D, quadroDe } from './vista3d.js';

const $ = (id) => document.getElementById(id);
const txt = async (u) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.text(); };
const vA = new Vista3D($('cA')), vB = new Vista3D($('cB'));
vA.onOrbit = (a, e) => vB.angulos(a, e, vA.dist);
vB.onOrbit = (a, e) => vA.angulos(a, e, vB.dist);
let resumo = {};

async function mostra(peca) {
  $('estado').textContent = 'carregando…';
  const base = await txt('/pecas/' + peca + '.TopVoxel');
  const prob = topVoxelProblem(parseTopVoxel(base));
  const dims = [prob.nx, prob.ny, prob.nz];
  const t0 = performance.now();
  const occX = occupancyFrom(prob, parseTopVoxel(await txt('/xl200/' + peca + '.TopVoxel')));
  const occN = occupancyFrom(prob, parseTopVoxel(await txt('/nosso/' + peca + '.TopVoxel')));
  const mX = surfaceNets(dims, occX, { blur: 2 }), mN = surfaceNets(dims, occN, { blur: 2 });
  const q = quadroDe(mX, mN);
  vA.malha(mX, q, [0.55, 0.58, 0.63]);
  vB.malha(mN, q, [0.22, 0.50, 0.82]);
  vB.angulos(vA.az, vA.el, vA.dist);
  const r = resumo.pecas?.[peca];
  $('capA').textContent = r ? `C = ${r.C_xl200.toFixed(4)} (referência)` : '';
  $('capB').textContent = r && r.C_xl ? `C = ${r.C_xl.toFixed(4)} · r = ${r.r_xl.toFixed(3)}` : '';
  $('estado').textContent = `${(mX.idx.length / 3 / 1e3).toFixed(0)} mil e ${(mN.idx.length / 3 / 1e3).toFixed(0)} mil triângulos · malhas em ${(performance.now() - t0).toFixed(0)} ms · arraste para girar`;
}

async function salva() {
  const peca = $('peca').value;
  for (const [cv, lado] of [[$('cA'), 'xl200'], [$('cB'), 'webgpu']]) {
    const b = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
    await fetch(`/figura?nome=${peca}_${lado}_az${vA.az.toFixed(2)}_el${vA.el.toFixed(2)}`, { method: 'POST', body: b });
  }
  $('estado').textContent = 'PNG salvos no computador de teste';
}
$('png').onclick = salva;

(async () => {
  resumo = await (await fetch('/resumo')).json();
  const l = (await (await fetch('/lista')).json()).map((f) => f.replace('.TopVoxel', ''));
  $('peca').innerHTML = l.map((p) => `<option>${p}</option>`).join('');
  $('peca').onchange = () => mostra($('peca').value);
  const q = new URLSearchParams(location.search).get('peca');
  $('peca').value = q && l.includes(q) ? q : 'thingi_100035';
  await mostra($('peca').value);
  if (new URLSearchParams(location.search).has('salvar')) { await salva(); document.title = 'salvo'; }
})().catch((e) => { $('estado').textContent = 'erro: ' + e.message; console.error(e); });
