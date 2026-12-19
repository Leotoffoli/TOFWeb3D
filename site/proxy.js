import crypto from 'node:crypto';
import { next } from '@vercel/functions';

const COOKIE_NAME = 'tof_auth';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function sha256(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest();
}

function safeEqualStr(a, b) {
  return crypto.timingSafeEqual(sha256(String(a ?? '')), sha256(String(b ?? '')));
}

function expectedToken(password, secret) {
  return crypto.createHmac('sha256', secret).update('tofweb3d:v1:' + password, 'utf8').digest('hex');
}

function getCookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

function safeNext(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\r') || raw.includes('\n')) {
    return '/';
  }
  return raw;
}

function loginPage(nextPath, hasError) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f5f9fc">
<meta name="robots" content="noindex,nofollow">
<title>TOFWeb3D · Restricted Access</title>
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
small{display:block;margin-top:16px;color:var(--muted);font-size:12px;text-align:center}
</style>
<main>
<div class="brand"><svg viewBox="0 0 32 32" width="30" fill="none" stroke="var(--brand)" stroke-width="3.5" stroke-linejoin="round"><path d="M3 27 16 4l13 23H3l18-12M16 4v23"/></svg>TOFWeb3D</div>
<p>Interactive 3D topology optimization in WebGPU. Enter the access password to continue.</p>
${hasError ? '<div class="err" role="alert">Incorrect password. Please try again.</div>' : ''}
<form method="POST" action="/__auth">
<input type="hidden" name="next" value="${esc(nextPath)}">
<label for="pw">Access password</label>
<input id="pw" name="password" type="password" required autofocus autocomplete="current-password" placeholder="Enter password">
<button type="submit">Sign in</button>
</form>
<small>Restricted preview · All rights reserved</small>
</main>
</html>`;
}

export default async function proxy(request) {
  const password = process.env.APP_PASSWORD || '';
  const secret = process.env.AUTH_SECRET || '';
  if (!password || !secret) {
    return new Response('Access configuration pending.', { status: 503 });
  }

  const url = new URL(request.url);
  const validToken = expectedToken(password, secret);

  if (url.pathname === '/__logout') {
    return new Response(null, {
      status: 303,
      headers: {
        Location: '/',
        'Set-Cookie': `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (url.pathname === '/__auth' && request.method === 'POST') {
    const body = await request.text();
    const params = new URLSearchParams(body);
    const submitted = (params.get('password') || '').trim();
    const target = safeNext(params.get('next') || '/');

    if (safeEqualStr(submitted, password)) {
      return new Response(null, {
        status: 303,
        headers: {
          Location: target,
          'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(validToken)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`,
          'Cache-Control': 'no-store',
        },
      });
    }

    return new Response(loginPage(target, true), {
      status: 401,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const token = getCookie(request, COOKIE_NAME);
  if (token && safeEqualStr(token, validToken)) {
    return next();
  }

  const accept = request.headers.get('accept') || '';
  const isHtmlNav = url.pathname === '/' || url.pathname === '/index.html' || accept.includes('text/html');
  if (isHtmlNav && request.method === 'GET') {
    const nextPath = safeNext(url.pathname + url.search);
    return new Response(loginPage(nextPath, false), {
      status: 401,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  return new Response('Restricted access.', {
    status: 401,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
