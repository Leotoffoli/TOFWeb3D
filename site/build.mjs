import fs from 'node:fs';
import crypto from 'node:crypto';
import * as esbuild from 'esbuild';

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
    js: '/*! TOFWeb3D | Copyright (c) 2026 Leonilson Toffoli Pedrini, Rodolfo G. M. Andrade, Rafael M. Ferro. MIT License, see LICENSE.txt */',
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

// designs computed beforehand, shown when the browser cannot calculate; gen/examples.json holds their checksums
for (const [name, sha256] of Object.entries(JSON.parse(fs.readFileSync('gen/examples.json', 'utf8')))) {
  const out = fs.readFileSync(`src-app/${name}`);
  const sha = crypto.createHash('sha256').update(out).digest('hex');
  if (sha !== sha256) throw new Error(`Checksum mismatch for ${name}: ${sha} !== ${sha256}`);
  fs.writeFileSync(`dist/${name}`, out);
  console.log(`Built dist/${name} (${out.length} bytes, sha256 verified)`);
}
