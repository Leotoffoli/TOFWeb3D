// Item C of PROTOCOL.md: energy that the element matrix rounded to single precision assigns to a rigid rotation of an element.
// Usage: node elemento30.mjs -> elemento30.json
import fs from 'node:fs'; import { hex8KE, LOCAL } from '../../src/hex8.js';
const K = hex8KE(.3).map((r) => [...r].map(Math.fround)), X = LOCAL, cross = (w, x) => [w[1] * x[2] - w[2] * x[1], w[2] * x[0] - w[0] * x[2], w[0] * x[1] - w[1] * x[0]];
const corner = (u) => { const v = u.flatMap((a) => a.map((q, c) => q - u[0][c])); let s = 0; for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) s += v[i] * K[i][j] * v[j]; return s; };
const difference = (u) => { let s = 0; for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) if (a !== b) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += u[a][i] * K[3 * a + i][3 * b + j] * (u[b][j] - u[a][j]); return s; };
const translation = (() => { let s = 0; for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) s += K[3 * a][3 * b]; return s; })(), C = [], D = [];
const N = 40; for (let i = 0; i <= N; i++) for (let j = 0; j < 2 * N; j++) { const t = Math.PI * i / N, p = Math.PI * j / N, w = [Math.sin(t) * Math.cos(p), Math.sin(t) * Math.sin(p), Math.cos(t)], u = X.map((x) => cross(w, x.map((q) => q - .5))); C.push(corner(u)); D.push(difference(u)); }
const r = { translation, operator: [Math.min(...D), Math.max(...D)], element_energy: [Math.min(...C), Math.max(...C)], axes: C.length }; console.log(r); fs.writeFileSync(new URL('elemento30.json', import.meta.url), JSON.stringify(r, null, 1));
