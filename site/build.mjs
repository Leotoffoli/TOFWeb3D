import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import * as esbuild from 'esbuild';
import { bridge } from './src-app/bridge.mjs';
import { rod, angles } from './src-app/rod.mjs';
import { bracket, offsets } from './src-app/bracket.mjs';
import { cantilever, mbb, lbeam } from './src-app/classicos.mjs';

fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist', { recursive: true });
if (fs.existsSync('src-app/img')) fs.cpSync('src-app/img', 'dist/img', { recursive: true });

await esbuild.build({
  entryPoints: { app: 'src-app/app.js', inicio: 'src-app/inicio.js', redir: 'src-app/redir.js' },
  bundle: true,
  minify: true,
  sourcemap: false,
  drop: ['debugger'],
  format: 'esm',
  legalComments: 'none',
  banner: {
    js: '/*! TOFWeb3D | Copyright (c) 2026 Leonilson Toffoli Pedrini, Rodolfo G. M. Andrade, Rafael M. Ferro. All rights reserved. Unauthorized copying, reverse engineering, or redistribution prohibited. */',
  },
  outdir: 'dist',
});

// The shaders are text inside the program: leave out their comments and spare spaces, as the minifier does for the
// rest. In the minified program a line break exists only inside such a text.
{
  const [banner, ...rest] = fs.readFileSync('dist/app.js', 'utf8').split('*/\n'), text = rest.join('*/\n');
  fs.writeFileSync('dist/app.js', banner + '*/\n' + text.replace(/[ \t]*\/\/[^\n`]*(?=\n)/g, '').replace(/[ \t]+(?=\n)/g, '').replace(/\n\s+/g, '\n'));
}

for (const f of [
  'index.html',
  'app.html',
  'modelos.html',
  'peca.html',
  'exemplo-balancim.stl',
  'style.css',
  'theme.js',
  'LICENSE.txt',
]) {
  fs.copyFileSync(`src-app/${f}`, `dist/${f}`);
}

const examples = JSON.parse(fs.readFileSync('gen/examples.json', 'utf8'));
const gens = {
  'exemplo.txt': () => bridge(48),
  'biela.txt': () => rod(angles[1]),
  'suporte.txt': () => bracket(offsets[1]),
  'cantilever.txt': () => cantilever(0),
  'mbb.txt': () => mbb(32),
  'lbeam.txt': () => lbeam(13),
};

for (const [key, s] of Object.entries(examples)) {
  const name = key;
  const buf = zlib.inflateSync(Buffer.from(s.b64, 'base64'));
  const nums = [];
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (!b) continue;
    for (let bit = 0; bit < 8; bit++) {
      if (b & (1 << bit)) nums.push((i << 3) + bit);
    }
  }
  const raw = gens[name]();
  const idx = raw.indexOf('\nPassive elements:');
  const footer = raw.slice(idx) + (s.extraNl ? '\n' : '');
  const out = s.header.join('\n') + '\n' + nums.join('\n') + footer;
  const sha = crypto.createHash('sha256').update(out, 'utf8').digest('hex');
  if (sha !== s.sha256) throw new Error(`Checksum mismatch for ${name}: ${sha} !== ${s.sha256}`);
  fs.writeFileSync(`dist/${name}`, out, 'utf8');
  console.log(`Built dist/${name} (${out.length} bytes, sha256 verified)`);
}
