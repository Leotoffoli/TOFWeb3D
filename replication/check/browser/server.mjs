// Test server of the check in the browser, on this machine only. Usage: node server.mjs <repository> <folder of the final fields> <folder of the records> [port]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), [repo, fields, out, port = 8351] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' }, name = (s) => path.basename(s).replace(/[^\w.-]/g, '');
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), json = (v) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(v)); };
  if (q.method === 'POST' && u.pathname === '/record') { const b = []; q.on('data', (c) => b.push(c)); q.on('end', () => { fs.writeFileSync(path.join(out, name(u.searchParams.get('name') ?? 'x') + '.json'), Buffer.concat(b)); r.end('ok'); }); return; }
  if (u.pathname === '/list') return json(fs.readdirSync(path.join(repo, 'parts')).filter((f) => f.endsWith('.TopVoxel')).sort());
  if (u.pathname === '/done') return json(fs.readdirSync(out).map((f) => f.replace('.json', '')));
  const [, dir, ...rest] = u.pathname.split('/'), f = name(rest.at(-1) ?? ''), file = dir === 'src' ? path.join(repo, 'src', f) : dir === 'parts' ? path.join(repo, 'parts', f) : dir === 'fields' ? path.join(fields, `1_full_thingi_${f}.f32`) : path.join(here, name(dir || 'index.html'));
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': type[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(file).pipe(r);
}).listen(+port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
