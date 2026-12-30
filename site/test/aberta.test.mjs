// The open page: it asks for nothing, loads only its own files and has every text in both languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = new URL('../src-app/', import.meta.url), read = (f) => fs.readFileSync(new URL(f, src), 'utf8'), pages = ['index.html', 'app.html', 'modelos.html', 'peca.html'];
const code = [...pages, 'style.css', 'theme.js', 'inicio.js', 'app.js', 'textos.js', 'bases.js', 'redir.js', 'vista3d.js', ...fs.readdirSync(new URL('src/', src)).map((f) => 'src/' + f)];

test('the page loads only files of its own and has no form', () => {
  for (const f of pages) {
    const html = read(f); assert.ok(!/<form|password/i.test(html), f);
    for (const [, a] of html.matchAll(/(?:src|<link[^>]*href)="([^"]+)"/g)) { assert.match(a, /^\.\//, `${f}: ${a}`); assert.ok(fs.existsSync(new URL(a, src)), `${f}: ${a}`); }
  }
  for (const f of code) { const s = read(f); assert.ok(!/(?:fetch|import|XMLHttpRequest|WebSocket|sendBeacon|EventSource)\(\s*['"`](?:https?:|wss?:)?\/\//.test(s), f); assert.ok(!/sendBeacon|WebSocket|XMLHttpRequest|method:\s*['"]POST/.test(s), f); }
});
test('the host sends the security headers and no gate', () => {
  const v = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')), h = Object.fromEntries(v.headers[0].headers.map((x) => [x.key, x.value]));
  assert.equal(v.proxy, undefined); assert.equal(v.headers[0].source, '/(.*)');
  assert.match(h['Content-Security-Policy'], /default-src 'self'/); assert.match(h['Content-Security-Policy'], /connect-src 'self'/); assert.equal(h['X-Content-Type-Options'], 'nosniff'); assert.equal(h['X-Frame-Options'], 'DENY');
});
test('every text of the pages exists in both languages', () => {
  for (const [html, js] of [['index.html', 'inicio.js'], ['app.html', 'textos.js']]) {
    const keys = [...new Set([...read(html).matchAll(/data-t="(\w+)"/g)].map((m) => m[1]))], s = read(js), [en, pt] = [s.slice(s.indexOf('en:{'), s.indexOf('pt:{')), s.slice(s.indexOf('pt:{'))];
    assert.ok(keys.length > 10, html); for (const k of keys) for (const [l, t] of [['en', en], ['pt', pt]]) assert.match(t, new RegExp(`[{,\\s]${k}:`), `${html} ${l} ${k}`);
  }
});
