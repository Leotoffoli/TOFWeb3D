// Servidor HTTPS de teste na rede local: serve a página, os módulos do solver e as peças de teste,
// e grava em out/notebook/ os resultados que a página envia. Uso: node web/servidor.mjs [porta]
import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const porta = +(process.argv[2] || 8443);
// --local: HTTP only on 127.0.0.1 (localhost is already a secure context), for testing on this machine
const local = process.argv.includes('--local');
const pastas = { '/web/': 'web', '/src/': 'src', '/pecas/': 'parts', '/nosso/': 'out/thingi', '/xl200/': 'out/xl200', '/antigo/': 'out/dell27/antigo' };
// --only=<address>: answers only this machine and the given address
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const series = path.join(raiz, process.argv.find((a) => a.startsWith('--series='))?.slice(9) ?? 'out/series');
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.TopVoxel': 'text/plain; charset=utf-8', '.json': 'application/json' };
const saida = path.join(raiz, 'out/notebook');
fs.mkdirSync(saida, { recursive: true });

const tratar = (req, res) => {
  const from = req.socket.remoteAddress?.replace('::ffff:', '');
  if (only && ![only, '127.0.0.1', '::1'].includes(from)) { req.socket.destroy(); return; }
  const url = new URL(req.url, 'https://x');
  const quando = new Date().toISOString();
  if (req.method === 'POST' && url.pathname === '/resultado') {
    const partes = []; let tam = 0;
    req.on('data', (c) => { tam += c.length; if (tam < 64e6) partes.push(c); });
    req.on('end', () => {
      const nome = `${quando.replace(/[:.]/g, '-')}_${(url.searchParams.get('tipo') || 'x').replace(/[^\w-]/g, '')}.json`;
      fs.writeFileSync(path.join(saida, nome), Buffer.concat(partes));
      console.log(quando, 'gravado', nome, tam, 'bytes de', req.socket.remoteAddress);
      res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok');
    });
    return;
  }
  if (req.method === 'POST' && (url.pathname === '/campo' || url.pathname === '/serie')) {
    // web/series.js: density field (32-bit floats) and record of one timed run
    const parts = []; req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      const f = path.join(series, (url.searchParams.get('nome') || 'x').replace(/[^\w-]/g, '') + (url.pathname === '/campo' ? '.f32' : '.json'));
      fs.mkdirSync(series, { recursive: true }); fs.writeFileSync(f, Buffer.concat(parts)); console.log(quando, path.basename(f), 'de', from); res.writeHead(200); res.end('ok');
    });
    return;
  }
  if (url.pathname === '/series') {
    const l = fs.existsSync(series) ? fs.readdirSync(series).filter((f) => /^\d.*\.json$/.test(f)).map((f) => f.slice(0, -5)) : [];
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(l)); return;
  }
  if (req.method === 'POST' && url.pathname === '/figura') {
    // PNG exported by the comparison page (canvas.toBlob)
    const partes = [];
    req.on('data', (c) => partes.push(c));
    req.on('end', () => {
      const nome = (url.searchParams.get('nome') || 'figura').replace(/[^\w.-]/g, '') + '.png';
      fs.mkdirSync(path.join(raiz, 'out/figuras'), { recursive: true });
      fs.writeFileSync(path.join(raiz, 'out/figuras', nome), Buffer.concat(partes));
      console.log(quando, 'figura', nome);
      res.writeHead(200); res.end('ok');
    });
    return;
  }
  if (url.pathname === '/') { res.writeHead(302, { location: only ? '/web/series.html' : '/web/index.html' }); res.end(); return; }
  if (url.pathname === '/feitos') {
    // parts already finished without GPU error by a browser with this same user agent
    const ua = req.headers['user-agent'] || '';
    const feitos = new Set();
    for (const f of fs.readdirSync(saida).filter((n) => n.endsWith('_resultado.json'))) {
      try { const d = JSON.parse(fs.readFileSync(path.join(saida, f), 'utf8')); if (d.userAgent === ua && !d.erroGPU && d.iters >= +(url.searchParams.get('iters') || 1)) feitos.add(d.peca); } catch {}
    }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify([...feitos])); return;
  }
  if (url.pathname === '/resumo') {
    const f = path.join(raiz, 'out/resumo_webgpu60.json');
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(fs.existsSync(f) ? fs.readFileSync(f) : '{}'); return;
  }
  if (url.pathname === '/lista') {
    const l = fs.readdirSync(path.join(raiz, pastas['/pecas/'])).filter((f) => f.endsWith('.TopVoxel')).sort();
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(l)); return;
  }
  const pre = Object.keys(pastas).find((p) => url.pathname.startsWith(p));
  if (!pre) { res.writeHead(404); res.end(); return; }
  const base = path.join(raiz, pastas[pre]);
  const arq = path.normalize(path.join(base, decodeURIComponent(url.pathname.slice(pre.length))));
  if (!arq.startsWith(base + path.sep) || !fs.existsSync(arq) || !fs.statSync(arq).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': tipos[path.extname(arq)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(arq).pipe(res);
  console.log(quando, 'GET', url.pathname, 'de', req.socket.remoteAddress);
};
const srv = local ? http.createServer(tratar)
  : https.createServer({ key: fs.readFileSync(path.join(raiz, 'web/cert/key.pem')), cert: fs.readFileSync(path.join(raiz, 'web/cert/cert.pem')) }, tratar);
srv.listen(porta, local ? '127.0.0.1' : '0.0.0.0', () => console.log(`pronto em ${local ? 'http://127.0.0.1' : 'https://0.0.0.0'}:${porta}/`));
