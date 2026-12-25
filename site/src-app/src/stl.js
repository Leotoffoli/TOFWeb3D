// STL reader and writer, vertex welding, mesh checks and face selection.
// Everything works on an indexed mesh: { V: Float64Array (xyz), T: Uint32Array (3 per triangle) }.

const MAX_TRIANGLES = 1e6;

// Binary or ASCII STL -> triangle soup (9 floats per triangle). Throws Error(code).
export function readStl(buffer) {
  const n = buffer.byteLength;
  if (n < 15) throw new Error('empty');
  const dv = new DataView(buffer);
  // The size decides: some binary files also start with "solid".
  if (n >= 84) {
    const k = dv.getUint32(80, true);
    if (k > 0 && n >= 84 + 50 * k && n <= 84 + 50 * k + 1024) {
      if (k > MAX_TRIANGLES) throw new Error('large');
      const P = new Float64Array(9 * k);
      for (let t = 0, o = 84, q = 0; t < k; t++, o += 50) for (let i = 0; i < 9; i++) P[q++] = dv.getFloat32(o + 12 + 4 * i, true);
      return checked(P);
    }
  }
  const text = new TextDecoder().decode(buffer);
  if (!/^\s*solid/i.test(text)) throw new Error('format');
  const out = [], re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi;
  for (let m; (m = re.exec(text));) {
    out.push(+m[1], +m[2], +m[3]);
    if (out.length > 9 * MAX_TRIANGLES) throw new Error('large');
  }
  if (!out.length || out.length % 9) throw new Error('format');
  return checked(Float64Array.from(out));
}
function checked(P) {
  for (let i = 0; i < P.length; i++) if (!Number.isFinite(P[i])) throw new Error('format');
  return P;
}

export function bounds(P) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { if (P[i + c] < lo[c]) lo[c] = P[i + c]; if (P[i + c] > hi[c]) hi[c] = P[i + c]; }
  return [lo, hi];
}

const hash = (a, b, c) => (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0;

// Merge vertices closer than 1e-6 of the longest side and drop collapsed triangles.
export function weld(P) {
  const [lo, hi] = bounds(P), size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  if (!(size > 0)) throw new Error('flat');
  const s = 1e6 / size, n = P.length / 3;
  let cap = 16; while (cap < 2 * n) cap *= 2;
  const slot = new Int32Array(cap).fill(-1), Q = new Int32Array(P.length), id = new Uint32Array(n);
  const V = new Float64Array(P.length);
  let nv = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.round((P[3 * i] - lo[0]) * s), b = Math.round((P[3 * i + 1] - lo[1]) * s), c = Math.round((P[3 * i + 2] - lo[2]) * s);
    let h = hash(a, b, c) & (cap - 1);
    for (;;) {
      const j = slot[h];
      if (j < 0) { slot[h] = nv; Q[3 * nv] = a; Q[3 * nv + 1] = b; Q[3 * nv + 2] = c; for (let k = 0; k < 3; k++) V[3 * nv + k] = P[3 * i + k]; id[i] = nv++; break; }
      if (Q[3 * j] === a && Q[3 * j + 1] === b && Q[3 * j + 2] === c) { id[i] = j; break; }
      h = (h + 1) & (cap - 1);
    }
  }
  const T = [];
  for (let i = 0; i < n; i += 3) { const a = id[i], b = id[i + 1], c = id[i + 2]; if (a !== b && b !== c && a !== c) T.push(a, b, c); }
  if (!T.length) throw new Error('flat');
  return { V: V.slice(0, 3 * nv), T: Uint32Array.from(T) };
}

// Edge adjacency, triangle normals and areas, signed volume and closedness.
// open: edges without a partner of opposite direction (0 for a closed, consistently oriented mesh).
export function analyse({ V, T }) {
  const nt = T.length / 3, ne3 = T.length;
  const N = new Float64Array(T.length), A = new Float64Array(nt);
  let volume = 0;
  for (let t = 0; t < nt; t++) {
    const a = 3 * T[3 * t], b = 3 * T[3 * t + 1], c = 3 * T[3 * t + 2];
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
    const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    A[t] = l / 2;
    if (l > 0) { N[3 * t] = x / l; N[3 * t + 1] = y / l; N[3 * t + 2] = z / l; }
    volume += ((V[a] - V[0]) * x + (V[a + 1] - V[1]) * y + (V[a + 2] - V[2]) * z) / 6;
  }
  let cap = 16; while (cap < 2 * ne3) cap *= 2;
  const slot = new Int32Array(cap).fill(-1), ea = new Uint32Array(ne3), eb = new Uint32Array(ne3);
  const edge = new Uint32Array(ne3), uses = new Uint32Array(ne3), sum = new Int32Array(ne3);
  let ne = 0;
  for (let h3 = 0; h3 < ne3; h3++) {
    const i = T[h3], j = T[h3 % 3 === 2 ? h3 - 2 : h3 + 1], a = Math.min(i, j), b = Math.max(i, j);
    let h = hash(a, b, 7) & (cap - 1), e;
    for (;;) {
      e = slot[h];
      if (e < 0) { e = slot[h] = ne; ea[ne] = a; eb[ne++] = b; break; }
      if (ea[e] === a && eb[e] === b) break;
      h = (h + 1) & (cap - 1);
    }
    edge[h3] = e; uses[e]++; sum[e] += i < j ? 1 : -1;
  }
  let open = 0;
  for (let e = 0; e < ne; e++) if (sum[e] !== 0) open++;
  // other[h] = triangle across half-edge h (or -1 when the edge is not shared by exactly two)
  const first = new Int32Array(ne).fill(-1), other = new Int32Array(ne3).fill(-1);
  for (let h3 = 0; h3 < ne3; h3++) {
    const e = edge[h3]; if (uses[e] !== 2) continue;
    if (first[e] < 0) first[e] = h3;
    else { other[h3] = Math.floor(first[e] / 3); other[first[e]] = Math.floor(h3 / 3); }
  }
  return { N, A, other, open, volume };
}

// Split the surface into flat patches and mark which ones are true flat faces. A facet of a
// cylinder has smooth neighbours of similar area; a flat face next to a fillet is much larger
// than its smooth neighbours; a flat face with only sharp edges has none.
export function patches({ T }, { N, A, other }) {
  const nt = T.length / 3, patch = new Int32Array(nt).fill(-1), area = [], stack = [];
  const cosN = (a, b) => N[3 * a] * N[3 * b] + N[3 * a + 1] * N[3 * b + 1] + N[3 * a + 2] * N[3 * b + 2];
  const FLAT = Math.cos(Math.PI / 180), SMOOTH = Math.cos(35 * Math.PI / 180);
  for (let s = 0; s < nt; s++) {
    if (patch[s] >= 0) continue;
    const id = area.length; let sum = 0;
    patch[s] = id; stack.push(s);
    while (stack.length) {
      const t = stack.pop(); sum += A[t];
      for (let k = 0; k < 3; k++) { const u = other[3 * t + k]; if (u >= 0 && patch[u] < 0 && cosN(s, u) > FLAT) { patch[u] = id; stack.push(u); } }
    }
    area.push(sum);
  }
  const near = area.map(() => new Set());
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const u = other[3 * t + k];
    if (u >= 0 && patch[u] !== patch[t] && cosN(t, u) > SMOOTH) near[patch[t]].add(patch[u]);
  }
  const flat = near.map((set, p) => {
    if (!set.size) return true;
    const a = [...set].map((q) => area[q]).sort((x, y) => x - y);
    return area[p] >= 4 * a[(a.length - 1) >> 1];
  });
  return { patch, near, flat };
}

// Triangles of the face under triangle t: the flat patch, or the whole smooth curved surface.
export function faceOf(t, { patch, near, flat }) {
  const p0 = patch[t], keep = new Set([p0]);
  if (!flat[p0]) for (const p of keep) for (const q of near[p]) if (!flat[q]) keep.add(q);
  const out = [];
  for (let i = 0; i < patch.length; i++) if (keep.has(patch[i])) out.push(i);
  return { tris: Uint32Array.from(out), flat: flat[p0] };
}

// Nearest triangle hit by the ray o + s d (s > 0), or null.
export function pick({ V, T }, o, d) {
  let best = Infinity, hit = -1;
  for (let i = 0; i < T.length; i += 3) {
    const a = 3 * T[i], b = 3 * T[i + 1], c = 3 * T[i + 2];
    const e1x = V[b] - V[a], e1y = V[b + 1] - V[a + 1], e1z = V[b + 2] - V[a + 2];
    const e2x = V[c] - V[a], e2y = V[c + 1] - V[a + 1], e2z = V[c + 2] - V[a + 2];
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (det === 0) continue;
    const sx = o[0] - V[a], sy = o[1] - V[a + 1], sz = o[2] - V[a + 2];
    const u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < 0 || u + v > 1) continue;
    const s = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (s > 1e-9 && s < best) { best = s; hit = i / 3; }
  }
  return hit < 0 ? null : { tri: hit, point: [0, 1, 2].map((c) => o[c] + best * d[c]) };
}

// Mesh for display: one vertex per corner, normals averaged across edges below 35 degrees.
export function displayMesh({ V, T }, { N, A }) {
  const nt = T.length / 3, nv = V.length / 3, start = new Uint32Array(nv + 1);
  for (let i = 0; i < T.length; i++) start[T[i] + 1]++;
  for (let i = 0; i < nv; i++) start[i + 1] += start[i];
  const at = start.slice(), list = new Uint32Array(T.length);
  for (let i = 0; i < T.length; i++) list[at[T[i]]++] = Math.floor(i / 3);
  const pos = new Float32Array(3 * T.length), nrm = new Float32Array(3 * T.length), idx = new Uint32Array(T.length);
  const SMOOTH = Math.cos(35 * Math.PI / 180);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const i = 3 * t + k, v = T[i]; let x = 0, y = 0, z = 0;
    for (let q = start[v]; q < start[v + 1]; q++) {
      const u = list[q];
      if (u !== t && N[3 * u] * N[3 * t] + N[3 * u + 1] * N[3 * t + 1] + N[3 * u + 2] * N[3 * t + 2] < SMOOTH) continue;
      x += A[u] * N[3 * u]; y += A[u] * N[3 * u + 1]; z += A[u] * N[3 * u + 2];
    }
    const l = Math.hypot(x, y, z) || 1;
    nrm[3 * i] = x / l; nrm[3 * i + 1] = y / l; nrm[3 * i + 2] = z / l;
    for (let c = 0; c < 3; c++) pos[3 * i + c] = V[3 * v + c];
    idx[i] = i;
  }
  return { pos, nrm, idx };
}

// Binary STL of an indexed mesh; `map` converts a vertex to file coordinates.
export function writeStl({ pos, idx }, map = (p) => p, title = 'TOFWeb3D optimized part') {
  const nt = idx.length / 3, buf = new ArrayBuffer(84 + 50 * nt), dv = new DataView(buf);
  for (let i = 0; i < Math.min(80, title.length); i++) dv.setUint8(i, title.charCodeAt(i) & 127);
  dv.setUint32(80, nt, true);
  for (let t = 0, o = 84; t < nt; t++, o += 50) {
    const p = [0, 1, 2].map((k) => { const v = 3 * idx[3 * t + k]; return map([pos[v], pos[v + 1], pos[v + 2]]); });
    const u = [0, 1, 2].map((c) => p[1][c] - p[0][c]), v = [0, 1, 2].map((c) => p[2][c] - p[0][c]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    for (let c = 0; c < 3; c++) dv.setFloat32(o + 4 * c, n[c] / l, true);
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) dv.setFloat32(o + 12 + 12 * k + 4 * c, p[k][c], true);
  }
  return buf;
}
