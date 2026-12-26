// Density fields of the timed series -> binary designs (TopVoxel). Usage: node converte.mjs <series dir> <out dir> [round]
import fs from 'node:fs';
import { parseTopVoxel, topVoxelProblem, designTopVoxel } from '../../src/topvoxel.js';
const [src, dst, round = '1'] = process.argv.slice(2); let n = 0;
for (const f of fs.readdirSync(src).filter((f) => f.startsWith(round + '_') && f.endsWith('.json'))) {
  const r = JSON.parse(fs.readFileSync(`${src}/${f}`)), text = fs.readFileSync('parts/' + r.part, 'utf8'), p = topVoxelProblem(parseTopVoxel(text)), b = fs.readFileSync(`${src}/${f.replace('.json', '.f32')}`);
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); if (x.length !== p.nel || !x.every(Number.isFinite)) throw Error('campo inválido: ' + f);
  const d = `${dst}/${r.part.replace('.TopVoxel', '')}`, out = `${d}/${r.mode}.TopVoxel`; if (fs.existsSync(out)) continue;
  fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(out, designTopVoxel(text, p, x)); n++;
}
console.log(n, 'peças convertidas');
