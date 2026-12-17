"""TopVoxel helpers for the external-reference evaluation with TOP3D_XL.

- parse/write the .TopVoxel v1.0 layout read by TOP3D_XL (Wang et al. 2025);
- `surface_fixations`: keep only fixed nodes on the domain surface (TOP3D_XL
  requires every fixed node to have fewer than 8 active neighbour voxels);
- `design_topvoxel`: write a binary design as a TopVoxel whose solid set is the
  design plus the passive solids, with the same fixations and loads, so that the
  unmodified TOP3D_XL reports its compliance as "Compliance of Fully Solid Domain".

Index conventions (as in the TopVoxel files and TOP3D_XL):
voxel flat index (1-based) over an array of shape (nely, nelx, nelz) in
column-major order; node flat index over (nely+1, nelx+1, nelz+1).
"""
from __future__ import annotations

import hashlib
import sys
from pathlib import Path

import numpy as np


def sha256(path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def parse(path) -> dict:
    lines = Path(path).read_text().split("\n")
    header = lines[0]
    tok = " ".join(lines[1:]).split()
    i = tok.index("Resolution:")
    nelx, nely, nelz = map(int, tok[i + 1 : i + 4])
    dens = int(tok[tok.index("values:") + 1])
    i = tok.index("voxels:")
    ns = int(tok[i + 1])
    p = i + 2
    if dens:
        solid = np.array(tok[p : p + 2 * ns], dtype=float).reshape(ns, 2)[:, 0].astype(np.int64)
        p += 2 * ns
    else:
        solid = np.array(tok[p : p + ns], dtype=np.int64)
        p += ns
    assert tok[p] == "Passive" and tok[p + 1] == "elements:"
    npas = int(tok[p + 2])
    passive = np.array(tok[p + 3 : p + 3 + npas], dtype=np.int64)
    p += 3 + npas
    assert tok[p] == "Fixations:"
    nf = int(tok[p + 1])
    fix = np.array(tok[p + 2 : p + 2 + 4 * nf], dtype=np.int64).reshape(nf, 4)
    p += 2 + 4 * nf
    assert tok[p] == "Loads:"
    nl = int(tok[p + 1])
    load_tok = tok[p + 2 : p + 2 + 4 * nl]
    p += 2 + 4 * nl
    rest = tok[p:]
    if rest and not (len(rest) >= 3 and rest[0] == "Additional" and int(rest[2]) == 0):
        raise ValueError(f"multiple load cases not supported here: {rest[:6]}")
    return dict(header=header, nelx=nelx, nely=nely, nelz=nelz, solid=solid,
                passive=passive, fix=fix, load_tok=load_tok)


def active_mask(d) -> np.ndarray:
    """Active voxels as (nely, nelx, nelz) boolean array."""
    a = np.zeros(d["nely"] * d["nelx"] * d["nelz"], bool)
    a[d["solid"] - 1] = True
    return a.reshape((d["nely"], d["nelx"], d["nelz"]), order="F")


def node_active_count(act) -> np.ndarray:
    ny, nx, nz = act.shape
    pad = np.pad(act, 1).astype(np.int8)
    cnt = np.zeros((ny + 1, nx + 1, nz + 1), np.int8)
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                cnt += pad[a : a + ny + 1, b : b + nx + 1, c : c + nz + 1]
    return cnt.reshape(-1, order="F")


def write(path, d, solid, fix) -> None:
    out = [d["header"], "Version: 1.0",
           f"Resolution: {d['nelx']} {d['nely']} {d['nelz']}",
           "Density values: 0", f"Solid voxels: {len(solid)}"]
    out += [str(int(v)) for v in solid]
    out.append(f"Passive elements: {len(d['passive'])}")
    out += [str(int(v)) for v in d["passive"]]
    out.append(f"Fixations: {len(fix)}")
    out += [f"{int(r[0])} {int(r[1])} {int(r[2])} {int(r[3])}" for r in fix]
    lt = d["load_tok"]
    out.append(f"Loads: {len(lt) // 4}")
    out += [" ".join(lt[4 * k : 4 * k + 4]) for k in range(len(lt) // 4)]
    Path(path).write_text("\n".join(out) + "\n")


def surface_fixations(src, dst) -> dict:
    d = parse(src)
    cnt = node_active_count(active_mask(d))
    c = cnt[d["fix"][:, 0] - 1]
    keep = c < 8
    assert (c[keep] > 0).all(), "fixed node outside the domain"
    write(dst, d, np.sort(d["solid"]), d["fix"][keep])
    return dict(src=str(src), src_sha256=sha256(src), dst=str(dst), dst_sha256=sha256(dst),
                fixed_in=int(len(c)), fixed_interior_removed=int((~keep).sum()),
                fixed_out=int(keep.sum()))


def design_topvoxel(src_srf, solid_flat_idx, dst) -> None:
    """solid_flat_idx: 1-based voxel indices of the binary design (free solids)."""
    d = parse(src_srf)
    sol = np.union1d(np.asarray(solid_flat_idx, np.int64), d["passive"])
    assert np.isin(sol, d["solid"]).all(), "design voxel outside the active domain"
    write(dst, d, sol, d["fix"])


if __name__ == "__main__":
    import json
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    recs = []
    for s in sys.argv[2:]:
        s = Path(s)
        dst = out_dir / (s.stem + "_srf.TopVoxel")
        recs.append(surface_fixations(s, dst))
        print(json.dumps(recs[-1]))
    (out_dir / "srf_manifest.json").write_text(json.dumps(recs, indent=1))
