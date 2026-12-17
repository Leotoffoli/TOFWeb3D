// Hex8 (Q1) trilinear element on the unit cube, E = 1, 2x2x2 Gauss.
// Local node order
// (0,0,0),(1,0,0),(1,1,0),(0,1,0),(0,0,1),(1,0,1),(1,1,1),(0,1,1); DOF 3*a+d.

export const LOCAL = [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
  [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
];

function isoD(nu) {
  const lam = nu / ((1 + nu) * (1 - 2 * nu));
  const mu = 1 / (2 * (1 + nu));
  const D = Array.from({ length: 6 }, () => new Float64Array(6));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) D[i][j] = lam;
  for (let i = 0; i < 3; i++) D[i][i] += 2 * mu;
  for (let i = 3; i < 6; i++) D[i][i] = mu;
  return D;
}

export function hex8B(gx, gy, gz) {
  const B = Array.from({ length: 6 }, () => new Float64Array(24));
  LOCAL.forEach(([x, y, z], a) => {
    const fx = x ? gx : 1 - gx, fy = y ? gy : 1 - gy, fz = z ? gz : 1 - gz;
    const sx = x ? 1 : -1, sy = y ? 1 : -1, sz = z ? 1 : -1;
    const dn = [sx * fy * fz, fx * sy * fz, fx * fy * sz];
    B[0][3 * a] = dn[0]; B[1][3 * a + 1] = dn[1]; B[2][3 * a + 2] = dn[2];
    B[3][3 * a] = dn[1]; B[3][3 * a + 1] = dn[0];
    B[4][3 * a + 1] = dn[2]; B[4][3 * a + 2] = dn[1];
    B[5][3 * a] = dn[2]; B[5][3 * a + 2] = dn[0];
  });
  return B;
}

export function hex8KE(nu = 0.3) {
  const D = isoD(nu);
  const g = [0.5 - 0.5 / Math.sqrt(3), 0.5 + 0.5 / Math.sqrt(3)];
  const K = Array.from({ length: 24 }, () => new Float64Array(24));
  for (const gx of g) for (const gy of g) for (const gz of g) {
    const B = hex8B(gx, gy, gz);
    const DB = Array.from({ length: 6 }, (_, i) => {
      const r = new Float64Array(24);
      for (let j = 0; j < 24; j++) { let s = 0; for (let k = 0; k < 6; k++) s += D[i][k] * B[k][j]; r[j] = s; }
      return r;
    });
    for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) {
      let s = 0; for (let k = 0; k < 6; k++) s += B[k][i] * DB[k][j];
      K[i][j] += s / 8;
    }
  }
  return K;
}

// 64 blocks (a,b) of 3x3, packed as WGSL mat3x3<f32> (column-major, 16-byte column stride).
// Block (a,b): entry (i,j) = KE[3a+i][3b+j]; column j holds rows i.
export function keBlocksStd140(KE) {
  const out = new Float32Array(64 * 12);
  for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) {
    const base = (a * 8 + b) * 12;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) out[base + 4 * j + i] = KE[3 * a + i][3 * b + j];
  }
  return out;
}
