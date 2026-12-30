// Local server of the page of this folder: 127.0.0.1 only; it writes only in <out dir>. Usage: node servidor.mjs <port> <out dir>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const [port, out] = process.argv.slice(2), H = path.dirname(fileURLToPath(import.meta.url)), W = path.join(H, '../../..'); fs.mkdirSync(out, { recursive: true });
const S = '60745 1179043 498714 237738 238421 85116 86849 79828 82257 80908 48131 311321 150242 60222 37968 39202 39182 39247 39179 64444 37972 37772 100035 138557 39245 43149 100037'.split(' ').map((i) => 'thingi_' + i), T = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8' };
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), n = path.basename(u.searchParams.get('n') ?? '');
  if (q.method === 'POST' && u.pathname === '/put' && /^[\w.]+$/.test(n)) { const b = []; q.on('data', (c) => b.push(c)); q.on('end', () => { fs.writeFileSync(path.join(out, n), Buffer.concat(b)); r.end('ok'); }); return; }
  if (u.pathname === '/list') { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ parts: S, done: fs.readdirSync(out).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) })); return; }
  const p = u.pathname === '/' ? '/index.html' : u.pathname, f = p.startsWith('/src/') || p.startsWith('/parts/') ? path.join(W, path.normalize(p)) : path.join(H, path.basename(p));
  if (!fs.existsSync(f)) { r.statusCode = 404; r.end(); return; } r.setHeader('content-type', T[path.extname(f)] ?? 'application/octet-stream'); r.setHeader('cache-control', 'no-store'); fs.createReadStream(f).pipe(r);
}).listen(+port, '127.0.0.1');
