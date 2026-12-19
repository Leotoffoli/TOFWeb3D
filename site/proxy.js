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
<html lang="pt-BR">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f5f9fc">
<meta name="robots" content="noindex,nofollow">
<title>TOFWeb3D · Acesso restrito</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;color:#132f46;background:radial-gradient(ellipse at top,#fff,#e8f1f8 80%);font:16px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{width:min(100%,400px);background:#fff;border:1px solid #d6e2ea;border-radius:18px;padding:28px 24px;box-shadow:0 12px 32px rgba(19,47,70,.08)}
.brand{display:flex;align-items:center;gap:10px;font-size:24px;font-weight:800;letter-spacing:-1px;margin-bottom:8px}
p{margin:0 0 20px;color:#47657c;font-size:14px;line-height:1.45}
label{display:block;font-weight:600;font-size:14px;margin-bottom:8px}
input[type=password]{width:100%;height:46px;padding:0 14px;border:1px solid #bfd2e2;border-radius:10px;font:inherit;color:#132f46;background:#f8fbfe}
input[type=password]:focus{outline:2px solid #196bc1;border-color:#196bc1;background:#fff}
button{width:100%;height:46px;margin-top:14px;border:0;border-radius:10px;background:#126ac1;color:#fff;font:600 16px inherit;cursor:pointer}
button:active{background:#0f58a3}
.err{margin:0 0 14px;padding:10px 12px;border-radius:10px;background:#fdeceb;color:#9b2c22;font-size:14px;font-weight:600}
small{display:block;margin-top:16px;color:#627d93;font-size:12px;text-align:center}
</style>
<main>
<div class="brand"><svg viewBox="0 0 32 32" width="30" fill="none" stroke="#196bc1" stroke-width="3.5" stroke-linejoin="round"><path d="M3 27 16 4l13 23H3l18-12M16 4v23"/></svg>TOFWeb3D</div>
<p>Demonstração técnica de otimização topológica 3D em WebGPU. Digite a senha para continuar.</p>
${hasError ? '<div class="err" role="alert">Senha incorreta. Tente novamente.</div>' : ''}
<form method="POST" action="/__auth">
<input type="hidden" name="next" value="${esc(nextPath)}">
<label for="pw">Senha de acesso</label>
<input id="pw" name="password" type="password" required autofocus autocomplete="current-password" placeholder="Digite a senha">
<button type="submit">Entrar</button>
</form>
<small>Acesso restrito · Todos os direitos reservados</small>
</main>
</html>`;
}

export default async function proxy(request) {
  const password = process.env.APP_PASSWORD || '';
  const secret = process.env.AUTH_SECRET || '';
  if (!password || !secret) {
    return new Response('Configuração de acesso pendente.', { status: 503 });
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

  return new Response('Acesso restrito.', {
    status: 401,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
