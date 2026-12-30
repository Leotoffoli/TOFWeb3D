// Test server of item I of PROTOCOL.md. Usage: node servidor.mjs <folder of the records> [--listen=<address> --only=<address of the client>] [--port=8443]
// Without --listen it answers only this machine, over HTTP. With it, HTTPS on that address of the private network, and only the client given receives an answer.
import http from 'node:http'; import https from 'node:https'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '../../..'), out = path.resolve(process.argv[2]), arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3), listen = arg('listen'), only = arg('only'), port = +(arg('port') ?? 8443);
if (listen && !only) throw Error('--listen needs --only'); fs.mkdirSync(out, { recursive: true });
const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' }, name = (s) => path.basename(s).replace(/[^\w.-]/g, '');
const answer = (q, r) => {
  const from = q.socket.remoteAddress?.replace('::ffff:', ''); if (listen && from !== only) { console.log(new Date().toISOString(), 'refused', from); q.socket.destroy(); return; }
  const u = new URL(q.url, 'http://x'), [, dir, ...rest] = decodeURIComponent(u.pathname).split('/'), f = name(rest.at(-1) ?? ''), json = (v) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(v)); };
  if (q.method === 'POST' && u.pathname === '/record') { const b = []; let n = 0; q.on('data', (c) => { n += c.length; if (n > 1e6) q.destroy(); else b.push(c); }); q.on('end', () => { const k = name(u.searchParams.get('name') ?? 'x'); fs.writeFileSync(path.join(out, k + '.json'), Buffer.concat(b)); console.log(new Date().toISOString(), k); r.end('ok'); }); return; }
  if (dir === 'list') return json(fs.readdirSync(path.join(repo, 'parts')).filter((f) => f.endsWith('.TopVoxel')).sort());
  if (dir === 'done') return json(fs.readdirSync(out).map((f) => f.replace('.json', '')));
  const file = dir === 'src' ? path.join(repo, 'src', f) : dir === 'parts' ? path.join(repo, 'parts', f) : dir === 'fields' ? path.join(repo, `replication/fields/m4/1_full_thingi_${f}.f32`) : dir === 'app' ? path.join(repo, 'site/dist', ...rest.map(name)) : path.join(here, dir === 'medir.js' ? dir : dir ? 'none' : 'index.html');
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': type[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(file).pipe(r);
};
const cert = (f) => fs.readFileSync(path.join(repo, 'web/cert', f)), s = listen ? https.createServer({ key: cert('key.pem'), cert: cert('cert.pem') }, answer) : http.createServer(answer);
s.listen(port, listen ?? '127.0.0.1', () => console.log(`${listen ? 'https' : 'http'}://${listen ?? '127.0.0.1'}:${port}/`));
