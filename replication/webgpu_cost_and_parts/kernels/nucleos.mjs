// Item Y of PROTOCOL.md: three kernels for the product of the elements on the finest grid, in the same difference form.
// kernels(BAND, hex8KE, nx, ny, nz, nu) -> { K0, K1, K2 }: WGSL modules with the entry points apply, resid and relax and the bindings of src/band.js.
// K0: kernel of the article. K1: loops unrolled, entries of the element matrix as constants, zero entries skipped, displacements read where they are used. K2: as K1, each neighbouring displacement read once.
const LOC = [0, 1, 3, 2, 4, 5, 7, 6];   // local number of the corner (x, y, z), index x + 2 y + 4 z
const lit = (v) => { const s = Math.fround(v).toPrecision(9); return /[.e]/.test(s) ? s : s + '.0'; };
export function kernels(k0, KE, nx, ny, nz) {
  const at = k0.indexOf('fn kx('), end = k0.indexOf('@compute'), head = k0.slice(0, at), tail = k0.slice(end), A = [0, 1, 2], NY1 = ny + 1, NZ1 = nz + 1;
  const body = (once) => {
    const o = ['fn kx(n: u32) -> vec3<f32> {', '  _ = ke.b[0][0].x;', '  let iz = i32(n % u32(NZ1)); let t = i32(n / u32(NZ1)); let iy = t % NY1; let ix = t / NY1; let i0 = i32(n); let u0 = ld(i0); var acc = vec3<f32>(0.0);'];
    for (const a of A.slice(0, 2)) o.push(`  let x${a} = ix - 1 + ${a} >= 0 && ix - 1 + ${a} < NX; let y${a} = iy - 1 + ${a} >= 0 && iy - 1 + ${a} < NY; let z${a} = iz - 1 + ${a} >= 0 && iz - 1 + ${a} < NZ;`);
    const off = (i, j, k) => ((i - 1) * NY1 + (j - 1)) * NZ1 + (k - 1), name = (i, j, k) => `u${i}${j}${k}`;
    if (once) for (const i of A) for (const j of A) for (const k of A) { if (i === 1 && j === 1 && k === 1) continue;
      const c = [i === 0 ? 'x0' : i === 2 ? 'x1' : '(x0 || x1)', j === 0 ? 'y0' : j === 2 ? 'y1' : '(y0 || y1)', k === 0 ? 'z0' : k === 2 ? 'z1' : '(z0 || z1)'].join(' && ');
      o.push(`  var ${name(i, j, k)} = vec3<f32>(0.0); if (${c}) { ${name(i, j, k)} = ld(i0 + (${off(i, j, k)})) - u0; }`); }
    for (const dx of [0, 1]) for (const dy of [0, 1]) for (const dz of [0, 1]) { const a = LOC[(1 - dx) + 2 * (1 - dy) + 4 * (1 - dz)], r = [[], [], []], reads = [];
      for (let c = 0; c < 8; c++) { const cx = c & 1, cy = c >> 1 & 1, cz = c >> 2, b = LOC[c], i = dx + cx, j = dy + cy, k = dz + cz; if (b === a) continue; const v = once ? name(i, j, k) : `v${c}`;
        if (!once) reads.push(`let ${v} = ld(i0 + (${off(i, j, k)})) - u0;`);
        for (const p of A) for (const q of A) { const w = Math.fround(KE[3 * a + p][3 * b + q]); if (w !== 0) r[p].push(`${lit(w)} * ${v}.${'xyz'[q]}`); } }
      o.push(`  if (x${dx} && y${dy} && z${dz}) { let Ee = E[u32(((ix - 1 + ${dx}) * NY + iy - 1 + ${dy}) * NZ + iz - 1 + ${dz})]; if (Ee != 0.0) { ${reads.join(' ')} acc += Ee * vec3<f32>(${r.map((s) => s.join(' + ').replace(/\+ -/g, '- ')).join(', ')}); } }`); }
    o.push('  return acc;', '}', ''); return o.join('\n');
  };
  return { K0: k0, K1: head + body(false) + tail, K2: head + body(true) + tail };
}
