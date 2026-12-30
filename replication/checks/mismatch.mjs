import fs from 'node:fs'; import { parseTopVoxel, topVoxelProblem } from '../../src/topvoxel.js'; import { coarsenProblem } from '../../src/multires.js';
const L = fs.readFileSync('replication/pairs.csv', 'utf8').trim().split('\n').map((l) => l.split(',')), H = L[0], c = (r, k) => +r[H.indexOf(k)], o = [];
for (const r of L.slice(1)) { const i = r[H.indexOf('id')], p = coarsenProblem(topVoxelProblem(parseTopVoxel(fs.readFileSync(`parts/thingi_${i}.TopVoxel`, 'utf8')), { v0Active: .4 })); o.push([i, p.mismatch, 100 * (c(r, 'CXL_site_D') / c(r, 'CXL_full_D') - 1)]); }
o.sort((a, b) => b[1] - a[1]); for (const [i, m, l] of o) console.log(i, m.toFixed(3), l.toFixed(2) + '%');
