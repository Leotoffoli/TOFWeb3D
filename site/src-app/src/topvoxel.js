// TopVoxel v1.0 reader (TOP3D_XL / SGLDBench format): file arrays are column-major over (nely, nelx, nelz);
// internal grid is (x, y, z) with y reversed (file row 1 = top); the sign of Fy is kept.
// Internal element e = (x*ny + y)*nz + z; node n = (x*(ny+1) + y)*(nz+1) + z.

export function parseTopVoxel(text) {
  const tok = text.split(/\s+/).filter(Boolean);
  let p = tok.indexOf("Version:");
  if (p < 0 || Math.abs(parseFloat(tok[p + 1]) - 1.0) > 1e-6) throw new Error("TopVoxel: unsupported version");
  p = tok.indexOf("Resolution:", p);
  const nelx = +tok[p + 1], nely = +tok[p + 2], nelz = +tok[p + 3];
  p += 4;
  if (tok[p] !== "Density" || tok[p + 1] !== "values:") throw new Error("TopVoxel: expected 'Density values:'");
  const hasDens = +tok[p + 2]; p += 3;
  if (tok[p] !== "Solid" || tok[p + 1] !== "voxels:") throw new Error("TopVoxel: expected 'Solid voxels:'");
  const nS = +tok[p + 2]; p += 3;
  const solid = new Int32Array(nS);
  for (let i = 0; i < nS; i++) { solid[i] = +tok[p]; p += hasDens ? 2 : 1; }
  if (tok[p] !== "Passive" || tok[p + 1] !== "elements:") throw new Error("TopVoxel: expected 'Passive elements:'");
  const nP = +tok[p + 2]; p += 3;
  const passive = new Int32Array(nP);
  for (let i = 0; i < nP; i++) passive[i] = +tok[p++];
  if (tok[p] !== "Fixations:") throw new Error("TopVoxel: expected 'Fixations:'");
  const nF = +tok[p + 1]; p += 2;
  const fix = new Int32Array(4 * nF);
  for (let i = 0; i < 4 * nF; i++) fix[i] = +tok[p++];
  if (tok[p] !== "Loads:") throw new Error("TopVoxel: expected 'Loads:'");
  const nL = +tok[p + 1]; p += 2;
  const loads = new Float64Array(4 * nL);
  for (let i = 0; i < 4 * nL; i++) loads[i] = +tok[p++];
  return { nelx, nely, nelz, solid, passive, fix, loads };
}

// Build the internal problem on the bounding box of the active elements, padded with void
// elements up to a multiple of `pad` (multigrid needs dims divisible by 2^(levels-1)).
// Element type: 0 inactive (void, E = 0), 1 free design, 2 passive solid.
// `crop` = {x0, y0, z0, nyFull, ...} maps back to the full TopVoxel grid.
export function topVoxelProblem(tv, { v0Active = 0.40, pad = 16 } = {}) {
  const { nelx, nely, nelz } = tv;
  const elFull = (fileIdx1) => {
    const k = fileIdx1 - 1;
    const iyf = k % nely, x = Math.floor(k / nely) % nelx, z = Math.floor(k / (nely * nelx));
    return [x, nely - 1 - iyf, z];
  };
  const ndFull = (fileIdx1) => {
    const k = fileIdx1 - 1, my = nely + 1, mx = nelx + 1;
    const iyf = k % my, x = Math.floor(k / my) % mx, z = Math.floor(k / (my * mx));
    return [x, nely - iyf, z];
  };
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -1, y1 = -1, z1 = -1;
  for (const s of tv.solid) { const [x, y, z] = elFull(s); x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); }
  const up = (n) => Math.max(pad, Math.ceil(n / pad) * pad);
  const nx = up(x1 - x0 + 1), ny = up(y1 - y0 + 1), nz = up(z1 - z0 + 1);
  const nel = nx * ny * nz, nn = (nx + 1) * (ny + 1) * (nz + 1);
  const eIdx = ([x, y, z]) => ((x - x0) * ny + (y - y0)) * nz + (z - z0);
  const nIdx = ([x, y, z]) => {
    const a = x - x0, b = y - y0, c = z - z0;
    if (a < 0 || b < 0 || c < 0 || a > nx || b > ny || c > nz) return -1;
    return (a * (ny + 1) + b) * (nz + 1) + c;
  };
  const type = new Uint8Array(nel);
  for (const s of tv.solid) type[eIdx(elFull(s))] = 1;
  for (const s of tv.passive) type[eIdx(elFull(s))] = 2;
  const fixed = new Uint8Array(3 * nn);
  for (let i = 0; i < tv.fix.length; i += 4) {
    const n = nIdx(ndFull(tv.fix[i])); if (n < 0) continue;
    for (let c = 0; c < 3; c++) if (tv.fix[i + 1 + c]) fixed[3 * n + c] = 1;
  }
  const f = new Float32Array(3 * nn);
  for (let i = 0; i < tv.loads.length; i += 4) {
    const n = nIdx(ndFull(tv.loads[i])); if (n < 0) continue;
    for (let c = 0; c < 3; c++) f[3 * n + c] += tv.loads[i + 1 + c];
  }
  let nAct = 0, nPas = 0;
  for (let e = 0; e < nel; e++) { if (type[e]) nAct++; if (type[e] === 2) nPas++; }
  const nFree = nAct - nPas;
  const vfFree = Math.min(0.98, Math.max(0.02, (v0Active * nAct - nPas) / nFree));
  const crop = { x0, y0, z0, nelx, nely, nelz };
  return { nx, ny, nz, nel, nn, type, fixed, f, nAct, nPas, nFree, vfFree, crop };
}

// 1-based TopVoxel voxel ids of the elements (internal index list) of a cropped problem
export function toFileVoxelIds(prob, elems) {
  const { x0, y0, z0, nelx, nely } = prob.crop;
  const out = new Int32Array(elems.length);
  for (let i = 0; i < elems.length; i++) {
    const e = elems[i];
    const z = e % prob.nz, t = Math.floor(e / prob.nz), y = t % prob.ny, x = Math.floor(t / prob.ny);
    const X = x + x0, Y = y + y0, Z = z + z0;
    out[i] = (nely - 1 - Y) + nely * X + nely * nelx * Z + 1;
  }
  return out;
}

// Binary design as a TopVoxel file: the k = round(vfFree * nFree) free elements with the largest
// xPhys (ties broken by element index) plus every passive element; the header line, the
// passive list, fixations and loads of the original file are kept verbatim.
export function designTopVoxel(text, prob, xPhys) {
  const free = [];
  for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 1) free.push(e);
  free.sort((a, b) => (xPhys[b] - xPhys[a]) || (a - b));
  const k = Math.round(prob.vfFree * prob.nFree);
  const keep = free.slice(0, k);
  for (let e = 0; e < prob.nel; e++) if (prob.type[e] === 2) keep.push(e);
  const ids = Array.from(toFileVoxelIds(prob, Int32Array.from(keep))).sort((a, b) => a - b);
  const lines = text.split("\n");
  const iS = lines.findIndex((l) => l.startsWith("Solid voxels:"));
  const iP = lines.findIndex((l) => l.startsWith("Passive elements:"));
  if (iS < 0 || iP < 0) throw new Error("TopVoxel: missing sections");
  if (lines.some((l, i) => i < iP && l.startsWith("Density values:") && !/:\s*0\s*$/.test(l))) throw new Error("TopVoxel: density values not supported");
  return [...lines.slice(0, iS), `Solid voxels: ${ids.length}`, ...ids.map(String), ...lines.slice(iP)].join("\n");
}

// Occupancy (Uint8Array over internal elements) of the solid voxels of another TopVoxel file
// defined on the same full grid (e.g. a design to be used as a starting point).
export function occupancyFrom(prob, tv2) {
  const { x0, y0, z0, nelx, nely } = prob.crop;
  if (tv2.nelx !== nelx || tv2.nely !== nely) throw new Error("TopVoxel: different grid");
  const occ = new Uint8Array(prob.nel);
  for (const s of tv2.solid) {
    const k = s - 1, iyf = k % nely, X = Math.floor(k / nely) % nelx, Z = Math.floor(k / (nely * nelx));
    const x = X - x0, y = nely - 1 - iyf - y0, z = Z - z0;
    if (x < 0 || y < 0 || z < 0 || x >= prob.nx || y >= prob.ny || z >= prob.nz) continue;
    occ[(x * prob.ny + y) * prob.nz + z] = 1;
  }
  return occ;
}
