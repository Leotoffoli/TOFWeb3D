// Cantilever of the public page of Neravox as an internal problem of the present code. Void voxels pad the grid to multiples of 16.
export function viga(X, Y, Z, V) {
  const up = (n) => Math.ceil(n / 16) * 16, nx = up(X), ny = up(Y), nz = up(Z), nel = nx * ny * nz, nn = (nx + 1) * (ny + 1) * (nz + 1), type = new Uint8Array(nel), fixed = new Uint8Array(3 * nn), f = new Float32Array(3 * nn);
  for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) type[(x * ny + y) * nz + z] = 1;
  const node = (x, y, z) => (x * (ny + 1) + y) * (nz + 1) + z;
  for (let y = 0; y <= Y; y++) for (let z = 0; z <= Z; z++) { for (let c = 0; c < 3; c++) fixed[3 * node(0, y, z) + c] = 1; f[3 * node(X, y, z) + 2] = -1 / ((Y + 1) * (Z + 1)); }
  const nAct = X * Y * Z; return { nx, ny, nz, nel, nn, type, fixed, f, nAct, nPas: 0, nFree: nAct, vfFree: V };
}
export async function rodar(device, BandSimp, prob, steps, opts) {
  await device.queue.onSubmittedWorkDone(); const t = performance.now(), opt = new BandSimp(device, prob, opts), hist = []; let r;
  for (let k = 0; k < steps; k++) { r = await opt.step({ tol: 1e-3, maxit: 300 }); hist.push([r.c, r.change, r.cg, r.relres]); }
  const x = await opt.readX('xPhys'), s = (performance.now() - t) / 1000; opt.destroy(); let grey = 0; for (let e = 0; e < prob.nel; e++) if (prob.type[e]) grey += 4 * x[e] * (1 - x[e]);
  return { s, c: r.c, change: r.change, worst: Math.max(...hist.map((h) => h[3])), cg: hist.reduce((a, h) => a + h[2], 0), grey: grey / prob.nAct, hist, x };
}
