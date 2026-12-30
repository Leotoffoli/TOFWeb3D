// Smooth surface of a voxel design (surface nets on a lightly blurred field).
// Input: dims [nx, ny, nz] and a Uint8Array/Float32Array occupancy indexed e = (x*ny + y)*nz + z.
// Output: { pos: Float32Array (xyz per vertex, voxel units), nrm: Float32Array, idx: Uint32Array }.
// The field is sampled at voxel centres, padded by one empty layer, blurred with a separable
// [1 2 1]/4 kernel (`blur` passes) and contoured at `iso`. One vertex per dual cell crossed by
// the surface, placed at the mean of the edge crossings; one quad per crossed primal edge.

export function surfaceNets(dims, occ, { iso = 0.5, blur = 1, keep = false } = {}) {
  const [nx, ny, nz] = dims;
  const X = nx + 2, Y = ny + 2, Z = nz + 2;           // padded sample grid
  let f = new Float32Array(X * Y * Z);
  const at = (i, j, k) => (i * Y + j) * Z + k;
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
    const v = occ[(x * ny + y) * nz + z]; if (v) f[at(x + 1, y + 1, z + 1)] = v;
  }
  for (let b = 0; b < blur; b++) {
    for (const [s, n] of [[Y * Z, X], [Z, Y], [1, Z]]) {
      const g = new Float32Array(f.length);
      for (let p = 0; p < f.length; p++) {
        const c = Math.floor(p / s) % n;
        const lo = c > 0 ? f[p - s] : 0, hi = c < n - 1 ? f[p + s] : 0;
        g[p] = 0.25 * lo + 0.5 * f[p] + 0.25 * hi;
      }
      f = g;
    }
  }
  // keep: the blur may not flip any voxel, so thin members stay and gaps stay open
  if (keep) for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) {
    const inside = x > 0 && y > 0 && z > 0 && x <= nx && y <= ny && z <= nz && occ[((x - 1) * ny + y - 1) * nz + z - 1], p = at(x, y, z);
    f[p] = inside ? Math.max(f[p], iso + 0.1) : Math.min(f[p], iso - 0.1);
  }
  // dual cells: (i, j, k) has corners (i..i+1, j..j+1, k..k+1) of the padded grid
  const cX = X - 1, cY = Y - 1, cZ = Z - 1;
  const cell = new Int32Array(cX * cY * cZ).fill(-1);
  const cid = (i, j, k) => (i * cY + j) * cZ + k;
  const pos = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let i = 0; i < cX; i++) for (let j = 0; j < cY; j++) for (let k = 0; k < cZ; k++) {
    let m = 0;
    for (let c = 0; c < 8; c++) { v[c] = f[at(i + corner[c][0], j + corner[c][1], k + corner[c][2])] - iso; if (v[c] > 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      if ((v[a] > 0) === (v[b] > 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += corner[a][0] + t * (corner[b][0] - corner[a][0]);
      sy += corner[a][1] + t * (corner[b][1] - corner[a][1]);
      sz += corner[a][2] + t * (corner[b][2] - corner[a][2]);
      n++;
    }
    cell[cid(i, j, k)] = pos.length / 3;
    // padded sample (i,j,k) is the centre of voxel (i-1, j-1, k-1) -> coordinate i - 0.5
    pos.push(i - 0.5 + sx / n, j - 0.5 + sy / n, k - 0.5 + sz / n);
  }
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  };
  // primal edge from sample (i,j,k) along axis; the 4 dual cells around it
  for (let i = 0; i < X - 1; i++) for (let j = 0; j < Y - 1; j++) for (let k = 0; k < Z - 1; k++) {
    const p0 = f[at(i, j, k)] > iso;
    if (j > 0 && k > 0) { const p1 = f[at(i + 1, j, k)] > iso; if (p0 !== p1) quad(cell[cid(i, j - 1, k - 1)], cell[cid(i, j, k - 1)], cell[cid(i, j, k)], cell[cid(i, j - 1, k)], p0); }
    if (i > 0 && k > 0) { const p1 = f[at(i, j + 1, k)] > iso; if (p0 !== p1) quad(cell[cid(i - 1, j, k - 1)], cell[cid(i - 1, j, k)], cell[cid(i, j, k)], cell[cid(i, j, k - 1)], p0); }
    if (i > 0 && j > 0) { const p1 = f[at(i, j, k + 1)] > iso; if (p0 !== p1) quad(cell[cid(i - 1, j - 1, k)], cell[cid(i, j - 1, k)], cell[cid(i, j, k)], cell[cid(i - 1, j, k)], p0); }
  }
  const P = Float32Array.from(pos), I = Uint32Array.from(idx);
  // smooth normals: area-weighted face normals accumulated at vertices
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx_ = uy * vz - uz * vy, ny_ = uz * vx - ux * vz, nz_ = ux * vy - uy * vx;
    for (const q of [a, b, c]) { N[q] += nx_; N[q + 1] += ny_; N[q + 2] += nz_; }
  }
  for (let q = 0; q < N.length; q += 3) { const l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1; N[q] /= l; N[q + 1] /= l; N[q + 2] /= l; }
  return { pos: P, nrm: N, idx: I };
}
