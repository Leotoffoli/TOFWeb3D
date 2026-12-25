import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import * as esbuild from 'esbuild';
import { bridge } from './src-app/bridge.mjs';
import { rod, angles } from './src-app/rod.mjs';
import { bracket, offsets } from './src-app/bracket.mjs';
import { dtuCantilever, dtuMbb, dtuLbeam } from './src-app/dtu.mjs';

fs.mkdirSync('dist', { recursive: true });

await esbuild.build({
  entryPoints: { bundle: 'src-app/app.js', peca: 'src-app/peca.js' },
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

for (const f of [
  'index.html',
  'peca.html',
  'exemplo-balancim.stl',
  'style.css',
  'theme.js',
  'LICENSE.txt',
  'exemplo.json',
  'biela.json',
  'suporte.json',
  'dtu-cantilever.json',
  'dtu-mbb.json',
  'dtu-lbeam.json',
]) {
  fs.copyFileSync(`src-app/${f}`, `dist/${f}`);
}

const examples = JSON.parse(fs.readFileSync('gen/examples.json', 'utf8'));
const gens = {
  'exemplo.txt': () => bridge(48),
  'biela.txt': () => rod(angles[1]),
  'suporte.txt': () => bracket(offsets[1]),
  'dtu-cantilever.txt': () => dtuCantilever(0),
  'dtu-mbb.txt': () => dtuMbb(32),
  'dtu-lbeam.txt': () => dtuLbeam(13),
};

for (const [name, s] of Object.entries(examples)) {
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
