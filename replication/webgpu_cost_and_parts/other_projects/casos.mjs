// Problems of items E4 and E5 of PROTOCOL.md in the numbering of the present code (z runs fastest), and the conversion to and from the numbering of the two projects (x runs fastest).
import { part } from '../familia.mjs';
export const estrutura = (q) => part('cantilever', q, .3); // E4: 64q x 32q x 32q
// E5: preset "cantilever" of fea-t2: face x = 0 fixed; line load, total 1, on the nodes x = X, y = Y/2; void voxels pad the grid to multiples of 16
export function linha(X, Y, Z, V) {
  const up = (n) => Math.ceil(n / 16) * 16, nx = up(X), ny = up(Y), nz = up(Z), nel = nx * ny * nz, nn = (nx + 1) * (ny + 1) * (nz + 1), type = new Uint8Array(nel), fixed = new Uint8Array(3 * nn), f = new Float32Array(3 * nn), node = (x, y, z) => (x * (ny + 1) + y) * (nz + 1) + z;
  for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) type[(x * ny + y) * nz + z] = 1;
  for (let y = 0; y <= Y; y++) for (let z = 0; z <= Z; z++) fixed.fill(1, 3 * node(0, y, z), 3 * node(0, y, z) + 3);
  for (let z = 0; z <= Z; z++) f[3 * node(X, Math.round(Y / 2), z) + 1] = -1 / (Z + 1);
  const nAct = X * Y * Z; return { nx, ny, nz, nel, nn, type, fixed, f, nAct, nPas: 0, nFree: nAct, vfFree: V };
}
export function paraX(prob) { // the problem as parts-sim takes it
  const { nx, ny, nz, nel, nn, type, fixed, f } = prob, fill = new Float32Array(nel), keep = new Uint8Array(nel), bc = new Uint8Array(3 * nn), F = new Float64Array(3 * nn);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) { const t = type[(i * ny + j) * nz + k], e = i + nx * (j + ny * k); if (t) fill[e] = 1; if (t === 2) keep[e] = 1; }
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) for (let k = 0; k <= nz; k++) { const a = 3 * ((i * (ny + 1) + j) * (nz + 1) + k), b = 3 * (i + (nx + 1) * (j + (ny + 1) * k)); for (let c = 0; c < 3; c++) { bc[b + c] = fixed[a + c]; F[b + c] = f[a + c]; } }
  return { dims: [nx, ny, nz], fill, keep, bc, f: F };
}
// element field of an X x Y x Z grid (x fastest) in the padded numbering of the present code; the same for nodal vectors with three components
export function deX(prob, v, [X, Y, Z]) { const x = new Float32Array(prob.nel); for (let i = 0; i < X; i++) for (let j = 0; j < Y; j++) for (let k = 0; k < Z; k++) x[(i * prob.ny + j) * prob.nz + k] = v[i + X * (j + Y * k)]; return x; }
export function deXnos(prob, v, [X, Y, Z]) { const u = new Float32Array(3 * prob.nn); for (let i = 0; i <= X; i++) for (let j = 0; j <= Y; j++) for (let k = 0; k <= Z; k++) for (let c = 0; c < 3; c++) u[3 * ((i * (prob.ny + 1) + j) * (prob.nz + 1) + k) + c] = v[3 * (i + (X + 1) * (j + (Y + 1) * k)) + c]; return u; }
