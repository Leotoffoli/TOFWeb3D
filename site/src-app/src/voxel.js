// From a triangle mesh to a voxel problem: grid, solid voxels, supports, loads, preserved
// regions, TopVoxel text and connectivity checks of the resulting design.
// Voxel coordinates: x = X, y = Z (up), z = -Y of the STL file, so the part keeps its orientation.
// Element e = (x*ny + y)*nz + z; node n = (x*(ny+1) + y)*(nz+1) + z.

import { bounds } from './stl.js';

export const FILE_AXES = { '+X': [1, 0, 0], '-X': [-1, 0, 0], '+Y': [0, 0, -1], '-Y': [0, 0, 1], '+Z': [0, 1, 0], '-Z': [0, -1, 0] };

// Grid with `res` cubic voxels along the longest side of the part (or of the given box).
export function makeGrid(V, res, box = null) {
  const [lo, hi] = box || bounds(V), ext = [hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]];
  const h = Math.max(...ext) / res, dims = ext.map((e) => Math.max(1, Math.ceil(e / h - 1e-6)));
  return {
    h, dims, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
    toVoxel: ([X, Y, Z]) => [(X - lo[0]) / h, (Z - lo[2]) / h, (hi[1] - Y) / h],
    toFile: ([x, y, z]) => [lo[0] + h * x, hi[1] - h * z, lo[2] + h * y],
  };
}
export function toVoxelMesh({ V, T }, grid) {
  const W = new Float64Array(V.length);
  for (let i = 0; i < V.length; i += 3) W.set(grid.toVoxel([V[i], V[i + 1], V[i + 2]]), i);
  return { V: W, T };
}

// Solid test at the voxel centres along one axis: signed crossings of the surface are counted
// along each line of centres. A closed mesh gives a non-zero winding inside, also where bodies
// overlap. Lines whose crossings do not cancel (holes in the mesh) are reported as unknown.
// The side of an edge is evaluated with its ends in a fixed order, so the two triangles that
// share the edge never both claim or both miss a line; the small shift avoids exact ties.
function castAxis({ V, T }, dims, axis) {
  const a = axis, b = (axis + 1) % 3, c = (axis + 2) % 3, nb = dims[b], nc = dims[c], na = dims[a];
  const sb = 0.5 + 1.37e-5, sc = 0.5 + 2.71e-5;
  let cap = 1 << 16, n = 0, line = new Int32Array(cap), at = new Float64Array(cap), sgn = new Int8Array(cap);
  const push = (l, d, s) => {
    if (n === cap) { cap *= 2; const L = new Int32Array(cap), D = new Float64Array(cap), S = new Int8Array(cap); L.set(line); D.set(at); S.set(sgn); line = L; at = D; sgn = S; }
    line[n] = l; at[n] = d; sgn[n++] = s;
  };
  // value of the edge function of (i -> j) at (pb, pc)
  const side = (i, j, pb, pc) => {
    const f = i < j ? 1 : -1, p = 3 * (i < j ? i : j), q = 3 * (i < j ? j : i);
    const v = (V[q + b] - V[p + b]) * (pc - V[p + c]) - (V[q + c] - V[p + c]) * (pb - V[p + b]);
    return f * (v === 0 ? 1e-300 : v);
  };
  for (let t = 0; t < T.length; t += 3) {
    const i = T[t], j = T[t + 1], k = T[t + 2], I = 3 * i, J = 3 * j, K = 3 * k;
    const b0 = Math.max(0, Math.ceil(Math.min(V[I + b], V[J + b], V[K + b]) - sb)), b1 = Math.min(nb - 1, Math.floor(Math.max(V[I + b], V[J + b], V[K + b]) - sb));
    const c0 = Math.max(0, Math.ceil(Math.min(V[I + c], V[J + c], V[K + c]) - sc)), c1 = Math.min(nc - 1, Math.floor(Math.max(V[I + c], V[J + c], V[K + c]) - sc));
    const dmin = Math.min(V[I + a], V[J + a], V[K + a]), dmax = Math.max(V[I + a], V[J + a], V[K + a]);
    for (let y = b0; y <= b1; y++) for (let z = c0; z <= c1; z++) {
      const pb = y + sb, pc = z + sc;
      const wk = side(i, j, pb, pc), wi = side(j, k, pb, pc), wj = side(k, i, pb, pc);
      if (!((wi > 0 && wj > 0 && wk > 0) || (wi < 0 && wj < 0 && wk < 0))) continue;
      const w = wi + wj + wk, d = (wi * V[I + a] + wj * V[J + a] + wk * V[K + a]) / w;
      push(y * nc + z, Math.min(dmax, Math.max(dmin, d)), w > 0 ? 1 : -1);
    }
  }
  const start = new Uint32Array(nb * nc + 1);
  for (let i = 0; i < n; i++) start[line[i] + 1]++;
  for (let i = 0; i < nb * nc; i++) start[i + 1] += start[i];
  const pos = start.slice(), ord = new Uint32Array(n);
  for (let i = 0; i < n; i++) ord[pos[line[i]]++] = i;
  const [, ny, nz] = dims, occ = new Uint8Array(dims[0] * ny * nz);
  const id = (u, y, z) => { const p = [0, 0, 0]; p[a] = u; p[b] = y; p[c] = z; return (p[0] * ny + p[1]) * nz + p[2]; };
  let unknown = 0;
  for (let l = 0; l < nb * nc; l++) {
    const q = Array.from(ord.subarray(start[l], start[l + 1])).sort((x, y) => at[x] - at[y]);
    if (!q.length) continue;
    let wind = 0; for (const e of q) wind += sgn[e];
    if (wind !== 0) { unknown++; continue; }
    const y = Math.floor(l / nc), z = l % nc;
    for (let i = 0; i + 1 < q.length; i++) {
      wind += sgn[q[i]]; if (wind === 0) continue;
      const u0 = Math.max(0, Math.ceil(at[q[i]] - 0.5)), u1 = Math.min(na - 1, Math.ceil(at[q[i + 1]] - 0.5) - 1);
      for (let u = u0; u <= u1; u++) occ[id(u, y, z)] = 1;
    }
  }
  return { occ, unknown };
}

// Occupancy of the grid. A closed mesh needs one axis; an open one takes the majority of three.
export function voxelize(mesh, dims, closed) {
  if (closed) { const r = castAxis(mesh, dims, 1); if (!r.unknown) return r.occ; }
  const r = [0, 1, 2].map((a) => castAxis(mesh, dims, a).occ), occ = new Uint8Array(r[0].length);
  for (let e = 0; e < occ.length; e++) occ[e] = r[0][e] + r[1][e] + r[2][e] >= 2 ? 1 : 0;
  return occ;
}

const STEP = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

// Face-connected components. Returns the label of each solid element (0 = empty) and the sizes.
export function components(occ, [nx, ny, nz]) {
  const label = new Int32Array(occ.length), sizes = [0], stack = [];
  for (let s = 0; s < occ.length; s++) {
    if (!occ[s] || label[s]) continue;
    const id = sizes.length; let n = 0; label[s] = id; stack.push(s);
    while (stack.length) {
      const e = stack.pop(), z = e % nz, r = Math.floor(e / nz), y = r % ny, x = Math.floor(r / ny); n++;
      for (const [i, j, k] of STEP) {
        const X = x + i, Y = y + j, Z = z + k; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
        const f = (X * ny + Y) * nz + Z; if (occ[f] && !label[f]) { label[f] = id; stack.push(f); }
      }
    }
    sizes.push(n);
  }
  return { label, sizes };
}

// Node weights of a list of exposed voxel faces [element, direction index of STEP].
function nodeWeights(faces, [, ny, nz]) {
  const nodes = new Map();
  for (const [e, i] of faces) {
    const z = e % nz, r = Math.floor(e / nz), o = [Math.floor(r / ny), r % ny, z], ax = i >> 1; if (i % 2 === 0) o[ax]++;
    for (let p = 0; p < 2; p++) for (let q = 0; q < 2; q++) {
      const c = o.slice(); c[(ax + 1) % 3] += p; c[(ax + 2) % 3] += q;
      const id = (c[0] * (ny + 1) + c[1]) * (nz + 1) + c[2]; nodes.set(id, (nodes.get(id) || 0) + 0.25);
    }
  }
  return nodes;
}

// Triangles near a point whose normal agrees with n, the normal touched there (null: any normal).
export function around(center, radius, n, { V, T }, N) {
  const out = [];
  for (let t = 0; t < T.length / 3; t++) {
    if (n && N[3 * t] * n[0] + N[3 * t + 1] * n[1] + N[3 * t + 2] * n[2] <= 0.3) continue;
    let d = 0;
    for (let c = 0; c < 3; c++) {
      const a = V[3 * T[3 * t] + c], b = V[3 * T[3 * t + 1] + c], e = V[3 * T[3 * t + 2] + c], lo = Math.min(a, b, e), hi = Math.max(a, b, e);
      d += Math.max(lo - center[c], 0, center[c] - hi) ** 2;
    }
    if (d <= radius * radius) out.push(t);
  }
  return Uint32Array.from(out);
}

// Extends the cover of a flat, axis-aligned face to the whole voxel plane it lies on. Needed for
// surfaces made from voxels, whose edges are slightly rounded.
export function wholePlane(cov, occ, dims) {
  const [nx, ny, nz] = dims, l = Math.hypot(...cov.mean), i = STEP.findIndex((s) => s[0] * cov.mean[0] + s[1] * cov.mean[1] + s[2] * cov.mean[2] > 0.95 * l);
  if (!(l > 0) || i < 0) return cov;
  const s = STEP[i], at = (x, y, z) => (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && occ[(x * ny + y) * nz + z] ? (x * ny + y) * nz + z : -1);
  const pos = (e) => { const r = Math.floor(e / nz); return [Math.floor(r / ny), r % ny, e % nz]; }, out = (p) => at(p[0] + s[0], p[1] + s[1], p[2] + s[2]) < 0;
  const seen = new Set([...cov.voxels.keys()].filter((e) => out(pos(e))));
  for (const e of seen) for (const d of STEP) {
    if (d[i >> 1]) continue;
    const p = pos(e).map((q, c) => q + d[c]), f = at(...p); if (f >= 0 && out(p)) seen.add(f);
  }
  const faces = [...seen].map((e) => [e, i]);
  return { ...cov, voxels: new Map(faces.map(([e]) => [e, s])), nodes: nodeWeights(faces, dims), faces: faces.length };
}

// Voxels and node weights under a selected region.
// region = { tris, center?, radius? }: triangles of the voxel-space mesh, optionally limited to a sphere.
// Each selected exposed voxel face gives a quarter of its area to each of its four nodes.
export function cover(region, { V, T }, N, occ, dims) {
  const [nx, ny, nz] = dims, dir = new Map(), mean = [0, 0, 0], centre = [0, 0, 0]; let area = 0;
  const solid = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && occ[(x * ny + y) * nz + z];
  const r2 = region.radius ? region.radius ** 2 : Infinity;
  for (const t of region.tris) {
    const a = 3 * T[3 * t], b = 3 * T[3 * t + 1], c = 3 * T[3 * t + 2], n = [N[3 * t], N[3 * t + 1], N[3 * t + 2]];
    const u = [0, 1, 2].map((q) => V[b + q] - V[a + q]), v = [0, 1, 2].map((q) => V[c + q] - V[a + q]);
    const m = Math.max(1, Math.ceil(2 * Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]))));
    const da = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / (2 * m * m);
    // centroids of the m^2 sub-triangles
    for (let i = 0; i < m; i++) for (let j = 0; j < m - i; j++) for (let k = 0; k < (j < m - i - 1 ? 2 : 1); k++) {
      const s = (i + (k ? 2 / 3 : 1 / 3)) / m, w = (j + (k ? 2 / 3 : 1 / 3)) / m;
      const p = [0, 1, 2].map((q) => V[a + q] + s * u[q] + w * v[q]);
      if (region.radius && (p[0] - region.center[0]) ** 2 + (p[1] - region.center[1]) ** 2 + (p[2] - region.center[2]) ** 2 > r2) continue;
      area += da; for (let q = 0; q < 3; q++) { mean[q] += da * n[q]; centre[q] += da * p[q]; }
      for (const d of [0.25, 0.5, 1, 1.5]) {
        const x = Math.floor(p[0] - d * n[0]), y = Math.floor(p[1] - d * n[1]), z = Math.floor(p[2] - d * n[2]);
        if (!solid(x, y, z)) continue;
        const e = (x * ny + y) * nz + z, g = dir.get(e);
        if (g) { g[0] += da * n[0]; g[1] += da * n[1]; g[2] += da * n[2]; } else dir.set(e, [da * n[0], da * n[1], da * n[2]]);
        break;
      }
    }
  }
  const voxels = new Map(), faces = [];
  for (const [e, g] of dir) {
    const l = Math.hypot(...g); if (!(l > 0)) continue;
    const n = g.map((q) => q / l), z = e % nz, r = Math.floor(e / nz), y = r % ny, x = Math.floor(r / ny);
    const free = STEP.map((s) => (solid(x + s[0], y + s[1], z + s[2]) ? -1 : s[0] * n[0] + s[1] * n[1] + s[2] * n[2]));
    const best = Math.max(...free); if (best <= 0) continue;
    voxels.set(e, n);
    STEP.forEach((s, i) => {
      if (free[i] >= Math.min(best, 0.35)) faces.push([e, i]);
    });
  }
  return { voxels, nodes: nodeWeights(faces, dims), faces: faces.length, area, mean: mean.map((q) => q / (area || 1)), centre: centre.map((q) => q / (area || 1)) };
}

// Solid voxels within `depth` layers of the selected surface voxels: a ball of radius
// depth - 1/2 around each one, so the layer is continuous also under slanted and curved faces.
export function layer(cov, depth, occ, [nx, ny, nz], out) {
  const r = depth - 0.5, k = Math.floor(r), ball = [];
  for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) for (let l = -k; l <= k; l++) if (i * i + j * j + l * l <= r * r) ball.push([i, j, l]);
  for (const e of cov.voxels.keys()) {
    const z = e % nz, q = Math.floor(e / nz), y = q % ny, x = Math.floor(q / ny);
    for (const [i, j, l] of ball) {
      const X = x + i, Y = y + j, Z = z + l; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
      const f = (X * ny + Y) * nz + Z; if (occ[f]) out[f] = 1;
    }
  }
}

// Builds the problem. supports: covers; loads: [{ cover, force: [x, y, z] }] in voxel axes, any
// scale: the sum of the force magnitudes is set to 1. keep: covers. Throws Error(code) when the
// problem cannot be solved. depth, ring: layers kept at the preserved marks and at supports and loads. Bodies without any support or load are left out.
export function buildProblem({ occ, dims, supports, loads, keep = [], depth = 2, ring = depth, keepInterfaces = true }) {
  const [nx, ny, nz] = dims, my = ny + 1, mz = nz + 1;
  if (!supports.some((s) => s.nodes.size)) throw new Error('nosupport');
  if (!loads.some((l) => l.cover.nodes.size && Math.hypot(...l.force) > 0)) throw new Error('noload');
  const { label, sizes } = components(occ, dims), held = new Set(), pushed = new Set();
  for (const s of supports) for (const e of s.voxels.keys()) held.add(label[e]);
  for (const l of loads) for (const e of l.cover.voxels.keys()) pushed.add(label[e]);
  for (const c of pushed) if (!held.has(c)) throw new Error('loose');
  const solid = new Uint8Array(occ.length); let nSolid = 0, dropped = 0;
  for (let e = 0; e < occ.length; e++) if (occ[e]) { if (held.has(label[e])) { solid[e] = 1; nSolid++; } else dropped++; }
  const passive = new Uint8Array(occ.length);
  for (const c of keep) layer(c, depth, solid, dims, passive);
  if (keepInterfaces) { for (const c of supports) layer(c, ring, solid, dims, passive); for (const l of loads) layer(l.cover, ring, solid, dims, passive); }
  const fixed = new Set(); for (const s of supports) for (const n of s.nodes.keys()) fixed.add(n);
  const total = loads.reduce((s, l) => s + (l.cover.nodes.size ? Math.hypot(...l.force) : 0), 0), F = new Map(), byLoad = []; let lost = 0;
  for (const l of loads) {
    const own = new Map(); byLoad.push(own);
    let w = 0; for (const q of l.cover.nodes.values()) w += q;
    for (const [n, q] of l.cover.nodes) {
      const s = q / w / total; if (fixed.has(n)) { lost += s * Math.hypot(...l.force); continue; }
      const f = F.get(n) || [0, 0, 0]; for (let c = 0; c < 3; c++) f[c] += s * l.force[c]; F.set(n, f); own.set(n, l.force.map((q) => q * s));
    }
  }
  if (!F.size || lost > 0.5) throw new Error('overlap');
  const S = [], P = [], node = (n) => { const z = n % mz, r = Math.floor(n / mz), y = r % my, x = Math.floor(r / my); return 1 + ny - y + my * (x + (nx + 1) * z); };
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) for (let y = ny - 1; y >= 0; y--) {
    const e = (x * ny + y) * nz + z; if (!solid[e]) continue;
    const i = ny - y + ny * (x + nx * z); S.push(i); if (passive[e]) P.push(i);
  }
  const text = ['#Voxel model from an STL file', 'Version: 1.0', `Resolution: ${nx} ${ny} ${nz}`, 'Density values: 0',
    `Solid voxels: ${S.length}`, ...S, `Passive elements: ${P.length}`, ...P,
    `Fixations: ${fixed.size}`, ...[...fixed].map((n) => node(n) + ' 1 1 1'),
    `Loads: ${F.size}`, ...[...F].map(([n, f]) => node(n) + ' ' + f.join(' ')), ''].join('\n');
  return { text, nSolid, nPassive: P.length, dropped, lost, byLoad: byLoad.filter((m) => m.size) };
}

// One load case per load, on the cropped grid of topVoxelProblem: the design is then stiff for each load
// acting alone, instead of only for all of them together.
export function loadCases(prob, byLoad, [, ny, nz]) {
  const { x0, y0, z0 } = prob.crop, Y = ny + 1, Z = nz + 1;
  return byLoad.map((m) => {
    const f = new Float32Array(3 * prob.nn);
    for (const [n, q] of m) {
      const z = n % Z, r = Math.floor(n / Z), y = r % Y, x = Math.floor(r / Y), k = ((x - x0) * (prob.ny + 1) + y - y0) * (prob.nz + 1) + z - z0;
      for (let c = 0; c < 3; c++) f[3 * k + c] += q[c];
    }
    return { f, w: 1 };
  });
}

// Solid voxels without those of round passages that cross the whole part: { center, n, radius } in voxels.
export function carve(occ, [nx, ny, nz], passages) {
  const out = Uint8Array.from(occ);
  for (const { center: c, n, radius } of passages) {
    const l = Math.hypot(...n) || 1, a = n.map((q) => q / l);
    for (let x = 0, e = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++, e++) {
      if (!out[e]) continue;
      const d = [x + .5 - c[0], y + .5 - c[1], z + .5 - c[2]], t = d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
      if (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] - t * t < radius * radius) out[e] = 0;
    }
  }
  return out;
}

// Binary design of a density field: the same rule as designTopVoxel, without writing the text.
export function binaryDesign(prob, xPhys) {
  const free = []; for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 1) free.push(e);
  const order = Uint32Array.from(free).sort((a, b) => (xPhys[b] - xPhys[a]) || (a - b));
  const occ = new Uint8Array(prob.nel), k = Math.round(prob.vfFree * prob.nFree);
  for (let i = 0; i < k; i++) occ[order[i]] = 1;
  for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 2) occ[e] = 1;
  return occ;
}

// Is every load joined to a support by solid material? How much material is loose?
export function checkDesign(prob, occ) {
  const { nx, ny, nz, fixed, f, nn } = prob, my = ny + 1, mz = nz + 1, { label, sizes } = components(occ, [nx, ny, nz]);
  const touch = (n) => {
    const z = n % mz, r = Math.floor(n / mz), y = r % my, x = Math.floor(r / my), out = [];
    for (let i = x - 1; i <= x; i++) for (let j = y - 1; j <= y; j++) for (let k = z - 1; k <= z; k++) {
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) continue;
      const l = label[(i * ny + j) * nz + k]; if (l) out.push(l);
    }
    return out;
  };
  const held = new Set(), loaded = [];
  for (let n = 0; n < nn; n++) {
    if (fixed[3 * n]) for (const l of touch(n)) held.add(l);
    if (f[3 * n] || f[3 * n + 1] || f[3 * n + 2]) loaded.push(n);
  }
  let detached = 0; for (const n of loaded) if (!touch(n).some((l) => held.has(l))) detached++;
  let loose = 0, total = 0; sizes.forEach((s, i) => { total += s; if (i && !held.has(i)) loose += s; });
  return { loaded: loaded.length, detached, loose, total };
}

// GPU memory: bytes of all buffers (measured at 355-371 bytes per voxel of the padded box) and
// of the largest one, a third of the first coarse stencil.
export function memory({ nx, ny, nz }) {
  return { total: 365 * nx * ny * nz, largest: 324 * (nx / 2 + 1) * (ny / 2 + 1) * (nz / 2 + 1) };
}
