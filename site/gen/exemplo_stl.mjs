// Sample part for the "Your part" page: a bell crank, a 24 mm plate with three bored lugs.
// Usage: node gen/exemplo_stl.mjs  (writes src-app/exemplo-balancim.stl, millimetres, Z up)
import fs from 'node:fs';
import { writeStl } from '../src-app/src/stl.js';

const SEG = 48, T = 24;
const lugs = [{ c: [28, 30], R: 26, r: 13 }, { c: [142, 24], R: 20, r: 9 }, { c: [40, 104], R: 18, r: 8 }];
const ring = ({ c, R }, n = SEG) => Array.from({ length: n }, (_, i) => [c[0] + R * Math.cos(2 * Math.PI * i / n), c[1] + R * Math.sin(2 * Math.PI * i / n)]);
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

// outline: convex hull of the three discs, counter-clockwise
const all = lugs.flatMap((l) => ring(l, 96)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const half = (pts) => { const h = []; for (const p of pts) { while (h.length > 1 && cross(h.at(-2), h.at(-1), p) <= 1e-9) h.pop(); h.push(p); } return h.slice(0, -1); };
const outline = [...half(all), ...half([...all].reverse())];
const holes = lugs.map((l) => ring({ c: l.c, R: l.r }).reverse());

// join each hole to the outline by a bridge, rightmost hole first, then clip ears
let poly = outline.slice();
const cuts = (a, b, p, q) => cross(a, b, p) * cross(a, b, q) < -1e-12 && cross(p, q, a) * cross(p, q, b) < -1e-12;
for (const hole of holes.map((h) => ({ h, x: Math.max(...h.map((p) => p[0])) })).sort((a, b) => b.x - a.x).map((o) => o.h)) {
  let best = null;
  hole.forEach((p, i) => poly.forEach((q, j) => {
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (best && d >= best.d) return;
    for (const r of [poly, ...holes]) for (let k = 0; k < r.length; k++) if (cuts(p, q, r[k], r[(k + 1) % r.length])) return;
    best = { d, i, j };
  }));
  const turned = [...hole.slice(best.i), ...hole.slice(0, best.i + 1)];
  poly = [...poly.slice(0, best.j + 1), ...turned, ...poly.slice(best.j)];
}
const tris = [], P = poly.slice();
const inside = (p, a, b, c) => cross(a, b, p) > 1e-12 && cross(b, c, p) > 1e-12 && cross(c, a, p) > 1e-12;
while (P.length > 3) {
  let best = -1, score = -1;
  for (let i = 0; i < P.length; i++) {
    const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length], s = cross(a, b, c);
    if (s <= 1e-9 || P.some((p) => inside(p, a, b, c))) continue;
    const q = s / Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(a[0] - c[0], a[1] - c[1])) ** 2;
    if (q > score) { score = q; best = i; }
  }
  if (best < 0) throw new Error('ear clipping failed');
  tris.push([P[(best + P.length - 1) % P.length], P[best], P[(best + 1) % P.length]]); P.splice(best, 1);
}
tris.push(P);

// plate standing upright: drawing plane -> X, Z; thickness -> Y
const pos = [], idx = [], at = ([u, w], t) => { pos.push(u, t, w); return pos.length / 3 - 1; };
for (const [a, b, c] of tris) { idx.push(at(a, 0), at(b, 0), at(c, 0)); idx.push(at(a, T), at(c, T), at(b, T)); }
for (const r of [outline, ...holes]) r.forEach((a, i) => { const b = r[(i + 1) % r.length]; idx.push(at(a, 0), at(b, T), at(b, 0), at(a, 0), at(a, T), at(b, T)); });
const buf = writeStl({ pos, idx }, (p) => p, 'TOFWeb3D sample: bell crank, mm');
fs.writeFileSync(new URL('../src-app/exemplo-balancim.stl', import.meta.url), Buffer.from(buf));
console.log(`${idx.length / 3} triangles, ${buf.byteLength} bytes`);
