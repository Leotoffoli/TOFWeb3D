// The 27 parts of the study: export and read back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readStl, weld, analyse, writeStl } from '../src-app/src/stl.js';
import { voxelize } from '../src-app/src/voxel.js';
import { parseTopVoxel, topVoxelProblem } from '../src-app/src/topvoxel.js';
import { surfaceNets } from '../src-app/src/malha.js';
const load = (buf) => { const m = weld(readStl(buf)); return { m, a: analyse(m) }; };

test('real parts: voxels -> STL -> voxels', () => {
  const dir = new URL('../../parts/', import.meta.url); let worst = 1, n = 0;
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.TopVoxel'))) {
    const prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(new URL(name, dir), 'utf8'))), { nx, ny, nz } = prob, occ = Uint8Array.from(prob.type, (t) => +!!t);
    const { m, a } = load(writeStl(surfaceNets([nx, ny, nz], occ, { blur: 1 })));
    assert.equal(a.open, 0, name + ': exported surface is closed'); assert.ok(a.volume > 0, name + ': outward normals');
    const back = voxelize(m, [nx, ny, nz], true); // same grid: vertices are already in voxel units
    let i = 0, u = 0; occ.forEach((v, e) => { i += v & back[e]; u += v | back[e]; }); worst = Math.min(worst, i / u); n++;
  }
  console.log(`  ${n} parts, lowest overlap ${worst.toFixed(4)}`); assert.ok(n === 27); assert.ok(worst > 0.8);
});
