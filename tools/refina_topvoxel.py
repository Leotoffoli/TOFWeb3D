"""Refines a TopVoxel file by an integer factor f (every voxel becomes f^3 voxels).

Rules (fixed before any result):
- domain: every solid voxel becomes an f x f x f block; passive voxels likewise;
- supports: a fine node is fixed in direction d if all coarse nodes that interpolate it
  (trilinear, weights > 0) are fixed in d, so the supports cover the same surface patches;
- loads: same rule for the set of loaded nodes; the force of each fine node is the
  trilinear interpolation of the coarse forces;
- supports and loads stay only on nodes of the surface of the refined solid (fewer than
  8 solid voxels around), as TOP3D_XL requires; the loads are then rescaled to the
  resultant of the original file.

Usage: python refina_topvoxel.py <in.TopVoxel> <out.TopVoxel> [f=2]
"""
import sys
from pathlib import Path

import numpy as np


def le(cam):
    tok = Path(cam).read_text().split()
    p = tok.index("Resolution:")
    nelx, nely, nelz = (int(t) for t in tok[p + 1:p + 4])
    p = tok.index("values:", p)
    if int(tok[p + 1]) != 0:
        raise SystemExit("density fields are not supported")
    p = tok.index("voxels:", p)
    n = int(tok[p + 1]); solid = np.array(tok[p + 2:p + 2 + n], dtype=np.int64); p += 2 + n
    p = tok.index("elements:", p)
    n = int(tok[p + 1]); passive = np.array(tok[p + 2:p + 2 + n], dtype=np.int64); p += 2 + n
    p = tok.index("Fixations:", p)
    n = int(tok[p + 1]); fix = np.array(tok[p + 2:p + 2 + 4 * n], dtype=np.int64).reshape(-1, 4); p += 2 + 4 * n
    p = tok.index("Loads:", p)
    n = int(tok[p + 1]); lo = np.array(tok[p + 2:p + 2 + 4 * n], dtype=np.float64).reshape(-1, 4)
    head = Path(cam).read_text().splitlines()[0]
    return head, (nelx, nely, nelz), solid, passive, fix, lo


def vox_ijk(ids, nelx, nely):
    k0 = ids - 1
    return np.stack([(k0 // nely) % nelx, nely - 1 - (k0 % nely), k0 // (nely * nelx)], 1)


def nod_ijk(ids, nelx, nely):
    ny, nx = nely + 1, nelx + 1
    k0 = ids - 1
    return np.stack([(k0 // ny) % nx, nely - (k0 % ny), k0 // (ny * nx)], 1)


def vox_id(ijk, nelx, nely):
    i, j, k = ijk.T
    return (nely - 1 - j) + nely * i + nely * nelx * k + 1


def nod_id(ijk, nelx, nely):
    i, j, k = ijk.T
    ny, nx = nely + 1, nelx + 1
    return (ny - 1 - j) + ny * i + ny * nx * k + 1


def refina_vox(ijk, f):
    o = np.stack(np.meshgrid(np.arange(f), np.arange(f), np.arange(f), indexing="ij"), -1).reshape(-1, 3)
    return (ijk[:, None, :] * f + o[None]).reshape(-1, 3)


def interp_nos(grid, f):
    """grid: (nx+1, ny+1, nz+1, c) coarse nodes -> fine nodes by trilinear interpolation.
    Returns (interpolated value, all_parents_nonzero) for each channel."""
    shp = grid.shape[:3]
    fine = [(s - 1) * f + 1 for s in shp]
    val = np.zeros(fine + [grid.shape[3]])
    allp = np.ones(fine + [grid.shape[3]], dtype=bool)
    ax = []
    for s, F in zip(shp, fine):
        x = np.arange(F) / f
        i0 = np.minimum(np.floor(x).astype(int), s - 1)
        t = x - i0
        i1 = np.minimum(i0 + 1, s - 1)
        ax.append((i0, i1, t))
    (a0, a1, ta), (b0, b1, tb), (c0, c1, tc) = ax
    for wa, ia in ((1 - ta, a0), (ta, a1)):
        for wb, ib in ((1 - tb, b0), (tb, b1)):
            for wc, ic in ((1 - tc, c0), (tc, c1)):
                w = wa[:, None, None] * wb[None, :, None] * wc[None, None, :]
                g = grid[np.ix_(ia, ib, ic)]
                val += w[..., None] * g
                allp &= (w[..., None] <= 0) | (g != 0)
    return val, allp


def main():
    src, dst = sys.argv[1], sys.argv[2]
    f = int(sys.argv[3]) if len(sys.argv) > 3 else 2
    head, (nelx, nely, nelz), solid, passive, fix, lo = le(src)
    NX, NY, NZ = nelx * f, nely * f, nelz * f
    s2 = np.sort(vox_id(refina_vox(vox_ijk(solid, nelx, nely), f), NX, NY))
    p2 = np.sort(vox_id(refina_vox(vox_ijk(passive, nelx, nely), f), NX, NY)) if len(passive) else passive
    # supports
    G = np.zeros((nelx + 1, nely + 1, nelz + 1, 3))
    fi = nod_ijk(fix[:, 0], nelx, nely)
    G[fi[:, 0], fi[:, 1], fi[:, 2]] = fix[:, 1:]
    # fine node fixed in d if all its parents are fixed in d
    vf, allf = interp_nos(G, f)
    fixd = allf & (vf > 0)
    # loads
    L = np.zeros((nelx + 1, nely + 1, nelz + 1, 3))
    li = nod_ijk(lo[:, 0].astype(np.int64), nelx, nely)
    L[li[:, 0], li[:, 1], li[:, 2]] = lo[:, 1:]
    M = np.zeros((nelx + 1, nely + 1, nelz + 1, 1)); M[li[:, 0], li[:, 1], li[:, 2]] = 1
    vl, _ = interp_nos(L, f)
    _, allm = interp_nos(M, f)
    carregado = allm[..., 0]
    vl[~carregado] = 0
    # surface nodes of the fine solid: they touch 1 to 7 solid voxels
    act = np.zeros((NX, NY, NZ), dtype=bool)
    a = refina_vox(vox_ijk(solid, nelx, nely), f); act[a[:, 0], a[:, 1], a[:, 2]] = True
    cnt = np.zeros((NX + 1, NY + 1, NZ + 1), dtype=np.int8)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                cnt[dx:dx + NX, dy:dy + NY, dz:dz + NZ] += act
    sup = (cnt > 0) & (cnt < 8)
    fixd &= sup[..., None]
    vl[~sup] = 0
    res0 = lo[:, 1:].sum(0)
    res1 = vl.reshape(-1, 3).sum(0)
    vl *= np.linalg.norm(res0) / max(np.linalg.norm(res1), 1e-30)
    toca = sup
    nf = np.argwhere(fixd.any(-1))
    nl = np.argwhere((np.abs(vl).max(-1) > 0) & toca)
    with open(dst, "w") as fh:
        fh.write(f"{head}_x{f}\nVersion: 1.0\nResolution: {NX} {NY} {NZ}\nDensity values: 0\nSolid voxels: {len(s2)}\n")
        fh.write("\n".join(map(str, s2)))
        fh.write(f"\nPassive elements: {len(p2)}\n")
        if len(p2):
            fh.write("\n".join(map(str, p2)) + "\n")
        ids = nod_id(nf, NX, NY); o = np.argsort(ids)
        fh.write(f"Fixations: {len(ids)}\n")
        fx = fixd[nf[:, 0], nf[:, 1], nf[:, 2]].astype(int)
        fh.write("\n".join(f"{a} {b} {c} {d}" for a, (b, c, d) in zip(ids[o], fx[o])))
        ids = nod_id(nl, NX, NY); o = np.argsort(ids)
        fv = vl[nl[:, 0], nl[:, 1], nl[:, 2]]
        fh.write(f"\nLoads: {len(ids)}\n")
        fh.write("\n".join(f"{a} {b:.16e} {c:.16e} {d:.16e}" for a, (b, c, d) in zip(ids[o], fv[o])))
        fh.write("\n")
    print(f"{NX}x{NY}x{NZ} solids {len(s2)} supports {len(nf)} (orig {len(fix)}) loads {len(nl)} (orig {len(lo)}) "
          f"resultante {vl.reshape(-1, 3).sum(0)} (orig {res0})")


if __name__ == "__main__":
    main()
