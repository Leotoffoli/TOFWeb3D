// The password gate: nothing of the application leaves the server without the password.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.APP_PASSWORD = 'only-for-this-test'; process.env.AUTH_SECRET = 'secret-of-this-test';
const { default: proxy } = await import('../proxy.js');
const O = 'https://example.test', ask = (path, o = {}) => proxy(new Request(O + path, o)), post = (pw, ip = '1.1.1.1', extra = {}) => ask('/__auth', { method: 'POST', body: new URLSearchParams({ password: pw, next: '/app.html' }), headers: { 'sec-fetch-site': 'same-origin', 'x-forwarded-for': ip, ...extra } });

test('every address is closed without the password', async () => {
  for (const p of ['/', '/index.html', '/app.html', '/app.js', '/inicio.js', '/style.css', '/peca.html', '/img/ponte.webp', '/exemplo.txt', '/LICENSE.txt', '/app.js?x=1', '//app.js']) for (const accept of ['text/html', '*/*']) {
    const r = await ask(p, { headers: { accept } }); assert.equal(r.status, 401, p); assert.ok(!(await r.text()).includes('Copyright (c)'), p); assert.match(r.headers.get('cache-control'), /no-store/); assert.match(r.headers.get('x-robots-tag'), /noindex/);
  }
  assert.equal((await ask('/app.js', { headers: { cookie: '__Host-tof_auth=1234' } })).status, 401); assert.equal((await ask('/app.js', { method: 'PUT' })).status, 405);
});
test('the right password opens, the wrong one does not, and attempts are limited', async () => {
  const bad = await post('wrong', '2.2.2.2', { 'accept-language': 'pt-BR,pt' }); assert.equal(bad.status, 401); assert.match(await bad.text(), /Senha incorreta/);
  const ok = await post('only-for-this-test'); assert.equal(ok.status, 303); assert.equal(ok.headers.get('location'), '/app.html');
  const c = ok.headers.getSetCookie().find((x) => x.startsWith('__Host-tof_auth=')); assert.match(c, /HttpOnly; Secure/);
  const r = await ask('/app.js', { headers: { cookie: c.split(';')[0] } }); assert.ok(r.status === 200 && r.headers.get('x-middleware-next') === '1');
  assert.equal((await post('only-for-this-test', '1.1.1.1', { 'sec-fetch-site': 'cross-site' })).status, 403);
  let last; for (let i = 0; i < 9; i++) last = await post('wrong', '3.3.3.3'); assert.equal(last.status, 429);
});
test('the first page speaks the language of the browser', async () => {
  const f = async (l) => (await ask('/', { headers: { accept: 'text/html', 'accept-language': l } })).text();
  assert.match(await f('pt-BR,pt;q=0.9'), /lang="pt-BR"[\s\S]*Digite a senha/); assert.match(await f('en-US'), /lang="en"[\s\S]*Enter the access password/); assert.ok(!(await f('en')).includes('undefined'));
});
