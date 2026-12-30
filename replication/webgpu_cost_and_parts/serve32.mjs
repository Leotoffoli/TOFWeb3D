// Static server of the repository for the tests in the browser, on this machine only; POST /record?name= saves a file. Usage: node serve32.mjs <out dir> [port]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; const [out, port = 8352] = process.argv.slice(2), root = process.cwd(); fs.mkdirSync(out, { recursive: true });
const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript' }, name = (s) => path.basename(s).replace(/[^\w.-]/g, '');
http.createServer((q, r) => { const u = new URL(q.url, 'http://x');
  if (q.method === 'POST' && u.pathname === '/record') { const w = fs.createWriteStream(path.join(out, name(u.searchParams.get('name') ?? 'x'))); q.pipe(w); w.on('finish', () => r.end('ok')); return; }
  const f = path.normalize(path.join(root, u.pathname)); if (!f.startsWith(root + '/') || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': type[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r);
}).listen(+port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
