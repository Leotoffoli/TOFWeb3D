// The 27 parts of the study: export that keeps every voxel.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readStl, weld, analyse, writeStl } from '../src-app/src/stl.js';
import { voxelize } from '../src-app/src/voxel.js';
import { parseTopVoxel, topVoxelProblem } from '../src-app/src/topvoxel.js';
import { surfaceNets } from '../src-app/src/malha.js';
const load = (buf) => { const m = weld(readStl(buf)); return { m, a: analyse(m) }; };

test('real parts: with keep, voxels -> STL -> voxels is exact', () => {
  const dir = new URL('../../parts/', import.meta.url);
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.TopVoxel'))) {
    const prob = topVoxelProblem(parseTopVoxel(fs.readFileSync(new URL(name, dir), 'utf8'))), { nx, ny, nz } = prob, occ = Uint8Array.from(prob.type, (t) => +!!t);
    const { m, a } = load(writeStl(surfaceNets([nx, ny, nz], occ, { blur: 1, keep: true }))), back = voxelize(m, [nx, ny, nz], true);
    let d = 0; occ.forEach((v, e) => { d += v !== back[e]; }); assert.equal(a.open, 0, name); assert.equal(d, 0, `${name}: ${d} voxels differ`);
  }
});
