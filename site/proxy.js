import crypto from 'node:crypto';
import { next } from '@vercel/functions';

const COOKIE_NAME = '__Host-tof_auth';
const LEGACY_COOKIE = 'tof_auth';
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days
const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_MAX_FAILS = 8;
const MAX_BODY_BYTES = 1024;

// Per-isolate sliding-window login failure tracker to throttle brute-force attempts.
const failLog = new Map();

const ROBOTS_TXT = [
  'User-agent: *',
  'Disallow: /',
  '',
].join('\n');

const BASE_SEC_HEADERS = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet, noimageindex',
  'Cache-Control': 'private, no-store',
};

const LOGIN_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; upgrade-insecure-requests";

function sha256(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest();
}

function safeEqualStr(a, b) {
  return crypto.timingSafeEqual(sha256(String(a ?? '')), sha256(String(b ?? '')));
}

function expectedToken(password, secret) {
  return crypto.createHmac('sha256', secret).update('tofweb3d:v2:' + password, 'utf8').digest('hex');
}

function getCookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      try { return decodeURIComponent(part.slice(idx + 1).trim()); }
      catch { return ''; }
    }
  }
  return '';
}

function clientKey(request) {
  const xff = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown';
  return xff.split(',')[0].trim().slice(0, 64);
}

function checkRateLimit(ip) {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const list = (failLog.get(ip) || []).filter(ts => ts > cutoff);
  if (list.length) failLog.set(ip, list);
  else failLog.delete(ip);
  if (list.length >= RATE_MAX_FAILS) {
    const retryAfter = Math.max(1, Math.ceil((list[0] + RATE_WINDOW_MS - now) / 1000));
    return { blocked: true, retryAfter };
  }
  return { blocked: false, retryAfter: 0 };
}

function recordFailure(ip) {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const list = (failLog.get(ip) || []).filter(ts => ts > cutoff);
  list.push(now);
  failLog.set(ip, list);
  if (failLog.size > 2000) {
    const oldest = failLog.keys().next().value;
    if (oldest) failLog.delete(oldest);
  }
}

function isSameOrigin(request, url) {
  const sfs = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  if (sfs && sfs !== 'same-origin' && sfs !== 'none') return false;
  const hosts = new Set(
    [url.host, request.headers.get('host'), request.headers.get('x-forwarded-host')]
      .filter(Boolean)
      .map(h => h.split(',')[0].trim().toLowerCase())
  );
  const origin = request.headers.get('origin');
  if (origin && origin !== 'null') {
    try { return hosts.has(new URL(origin).host.toLowerCase()); }
    catch { return false; }
  }
  const referer = request.headers.get('referer');
  if (referer) {
    try { return hosts.has(new URL(referer).host.toLowerCase()); }
    catch { return false; }
  }
  return sfs === 'same-origin';
}

function safeNext(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\r') || raw.includes('\n')) {
    return '/';
  }
  return raw;
}

const LOGIN = {
  en: { lang: 'en', title: 'Restricted Access', text: 'Enter the access password to open the application.', label: 'Access password', hint: 'Enter password', button: 'Sign in', wrong: 'Incorrect password. Please try again.', wait: (m) => `Too many attempts. Try again in ${m} minute(s).`, note: 'Restricted scientific preview · © 2026 Pedrini, Andrade &amp; Ferro · All rights reserved' },
  pt: { lang: 'pt-BR', title: 'Acesso restrito', text: 'Digite a senha de acesso para abrir o aplicativo.', label: 'Senha de acesso', hint: 'Digite a senha', button: 'Entrar', wrong: 'Senha incorreta. Tente de novo.', wait: (m) => `Muitas tentativas. Tente de novo em ${m} minuto(s).`, note: 'Prévia científica restrita · © 2026 Pedrini, Andrade &amp; Ferro · Todos os direitos reservados' },
};
const textsFor = (request) => LOGIN[/^pt/i.test(request.headers.get('accept-language') || '') ? 'pt' : 'en'];

function loginPage(t, nextPath, errorMsg) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<!doctype html>
<html lang="${t.lang}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f5f9fc">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>TOFWeb3D · ${t.title}</title>
<style>
*{box-sizing:border-box}
:root{--bg-a:#fff;--bg-b:#e8f1f8;--card:#fff;--border:#d6e2ea;--text:#132f46;--muted:#47657c;--in-bg:#f8fbfe;--in-b:#bfd2e2;--brand:#196bc1;--btn:#126ac1;--err-bg:#fdeceb;--err-fg:#9b2c22}
@media(prefers-color-scheme:dark){:root{--bg-a:#162638;--bg-b:#0b141e;--card:#101c29;--border:#213447;--text:#e6f0fa;--muted:#9cb5cb;--in-bg:#142334;--in-b:#294057;--brand:#4da8ff;--btn:#1f7ae0;--err-bg:#3c1816;--err-fg:#f89b91}}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;color:var(--text);background:radial-gradient(ellipse at top,var(--bg-a),var(--bg-b) 80%);font:16px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{width:min(100%,400px);background:var(--card);border:1px solid var(--border);border-radius:18px;padding:28px 24px;box-shadow:0 12px 32px rgba(0,0,0,.14)}
.brand{display:flex;align-items:center;gap:10px;font-size:24px;font-weight:800;letter-spacing:-1px;margin-bottom:8px}
p{margin:0 0 20px;color:var(--muted);font-size:14px;line-height:1.45}
label{display:block;font-weight:600;font-size:14px;margin-bottom:8px}
input[type=password]{width:100%;height:46px;padding:0 14px;border:1px solid var(--in-b);border-radius:10px;font:inherit;color:var(--text);background:var(--in-bg)}
input[type=password]:focus{outline:2px solid var(--brand);border-color:var(--brand)}
button{width:100%;height:46px;margin-top:14px;border:0;border-radius:10px;background:var(--btn);color:#fff;font:600 16px inherit;cursor:pointer}
.err{margin:0 0 14px;padding:10px 12px;border-radius:10px;background:var(--err-bg);color:var(--err-fg);font-size:14px;font-weight:600}
small{display:block;margin-top:16px;color:var(--muted);font-size:12px;text-align:center;line-height:1.45}
</style>
<main>
<div class="brand"><svg viewBox="0 0 32 32" width="30" fill="none" stroke="var(--brand)" stroke-width="3.5" stroke-linejoin="round"><path d="M3 27 16 4l13 23H3l18-12M16 4v23"/></svg>TOFWeb3D</div>
<p>${t.text}</p>
${errorMsg ? `<div class="err" role="alert">${esc(errorMsg)}</div>` : ''}
<form method="POST" action="/__auth">
<input type="hidden" name="next" value="${esc(nextPath)}">
<label for="pw">${t.label}</label>
<input id="pw" name="password" type="password" required autofocus autocomplete="current-password" placeholder="${t.hint}" maxlength="128">
<button type="submit">${t.button}</button>
</form>
<small>${t.note}</small>
</main>
</html>`;
}

function clearCookiesHeaders() {
  const h = new Headers({ Location: '/', ...BASE_SEC_HEADERS });
  h.append('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  h.append('Set-Cookie', `${LEGACY_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  return h;
}

export default async function proxy(request) {
  const password = process.env.APP_PASSWORD || '';
  const secret = process.env.AUTH_SECRET || '';
  if (!password || !secret) {
    return new Response('Access configuration pending.', { status: 503, headers: BASE_SEC_HEADERS });
  }

  const url = new URL(request.url);
  const method = request.method.toUpperCase();

  if (url.pathname === '/robots.txt' && (method === 'GET' || method === 'HEAD')) {
    return new Response(method === 'HEAD' ? null : ROBOTS_TXT, {
      status: 200,
      headers: { ...BASE_SEC_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  if (url.pathname === '/__logout') {
    if (method === 'POST' && !isSameOrigin(request, url)) {
      return new Response('Forbidden origin.', { status: 403, headers: BASE_SEC_HEADERS });
    }
    if (method !== 'POST' && method !== 'GET') {
      return new Response('Method not allowed.', { status: 405, headers: { ...BASE_SEC_HEADERS, Allow: 'POST' } });
    }
    return new Response(null, { status: 303, headers: clearCookiesHeaders() });
  }

  const validToken = expectedToken(password, secret);

  if (url.pathname === '/__auth') {
    if (method !== 'POST') {
      return new Response('Method not allowed.', { status: 405, headers: { ...BASE_SEC_HEADERS, Allow: 'POST' } });
    }
    if (!isSameOrigin(request, url)) {
      return new Response('Forbidden origin.', { status: 403, headers: BASE_SEC_HEADERS });
    }
    const ip = clientKey(request);
    const rl = checkRateLimit(ip);
    if (rl.blocked) {
      return new Response(loginPage(textsFor(request), '/', textsFor(request).wait(Math.ceil(rl.retryAfter / 60))), {
        status: 429,
        headers: {
          ...BASE_SEC_HEADERS,
          'Content-Security-Policy': LOGIN_CSP,
          'Content-Type': 'text/html; charset=utf-8',
          'Retry-After': String(rl.retryAfter),
        },
      });
    }
    const cl = Number(request.headers.get('content-length') || 0);
    if (cl > MAX_BODY_BYTES) {
      return new Response('Payload too large.', { status: 413, headers: BASE_SEC_HEADERS });
    }
    const body = await request.text();
    if (body.length > MAX_BODY_BYTES) {
      return new Response('Payload too large.', { status: 413, headers: BASE_SEC_HEADERS });
    }
    const params = new URLSearchParams(body);
    const submitted = (params.get('password') || '').trim();
    const target = safeNext(params.get('next') || '/');

    if (safeEqualStr(submitted, password)) {
      failLog.delete(ip);
      const h = new Headers({ Location: target, ...BASE_SEC_HEADERS });
      h.append('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(validToken)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`);
      h.append('Set-Cookie', `${LEGACY_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
      return new Response(null, { status: 303, headers: h });
    }

    recordFailure(ip);
    await new Promise(r => setTimeout(r, 350));
    return new Response(loginPage(textsFor(request), target, textsFor(request).wrong), {
      status: 401,
      headers: {
        ...BASE_SEC_HEADERS,
        'Content-Security-Policy': LOGIN_CSP,
        'Content-Type': 'text/html; charset=utf-8',
      },
    });
  }

  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method not allowed.', { status: 405, headers: { ...BASE_SEC_HEADERS, Allow: 'GET, HEAD' } });
  }

  const token = getCookie(request, COOKIE_NAME);
  if (token && safeEqualStr(token, validToken)) {
    return next();
  }

  const accept = request.headers.get('accept') || '';
  const isHtmlNav = url.pathname === '/' || url.pathname === '/index.html' || accept.includes('text/html');
  if (isHtmlNav && method === 'GET') {
    const nextPath = safeNext(url.pathname + url.search);
    return new Response(loginPage(textsFor(request), nextPath, ''), {
      status: 401,
      headers: {
        ...BASE_SEC_HEADERS,
        'Content-Security-Policy': LOGIN_CSP,
        'Content-Type': 'text/html; charset=utf-8',
      },
    });
  }

  return new Response('Restricted access.', {
    status: 401,
    headers: {
      ...BASE_SEC_HEADERS,
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}
