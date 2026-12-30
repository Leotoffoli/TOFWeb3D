// Static server for items E4 and E5, on this machine only: the repository, plus /parts-sim/ and /fea-t2/ from the folder of the clones, with the headers that allow shared memory.
// POST /record?name= saves a file. Usage: node serve_outros.mjs <folder of the clones> <out dir> [port]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; const [clones, out, port = 8353] = process.argv.slice(2), root = process.cwd(); fs.mkdirSync(out, { recursive: true });
const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wgsl': 'text/plain' }, name = (s) => path.basename(s).replace(/[^\w.-]/g, ''), iso = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cache-Control': 'no-store' };
http.createServer((q, r) => { const u = new URL(q.url, 'http://x');
  if (q.method === 'POST' && u.pathname === '/record') { const w = fs.createWriteStream(path.join(out, name(u.searchParams.get('name') ?? 'x'))); q.pipe(w); w.on('finish', () => r.end('ok')); return; }
  const base = /^\/(parts-sim|fea-t2)\//.test(u.pathname) ? clones : root, f = path.normalize(path.join(base, u.pathname)); if (!f.startsWith(base + '/') || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404, iso); return r.end(); }
  r.writeHead(200, { ...iso, 'content-type': type[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(+port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
