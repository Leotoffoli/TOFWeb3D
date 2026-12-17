"""Boundary conditions for the TOP3D_XL verification of binary designs.

A binary design may leave supported or loaded nodes without material, and TOP3D_XL
does not accept a boundary node outside the design mesh. One rule for every design,
TOP3D_XL's own design included:
- supports: keep only the fixed nodes touched by at least one solid voxel of the design;
- loads: if a loaded node touches no solid voxel, the design does not carry the whole
  load and is recorded as a failure (it is not evaluated; the load is not reduced).

Usage: python juiz_bc_thingi.py <in_dir> <out_dir>
<in_dir>/<part>/<arm>.TopVoxel -> <out_dir>/<part>/<arm>.TopVoxel (valid designs only) and <out_dir>/bc.json.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import juiz_topvoxel as J  # noqa: E402


def main():
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    dst.mkdir(parents=True, exist_ok=True)
    rel = {}
    for pdir in sorted(p for p in src.iterdir() if p.is_dir()):
        out = dst / pdir.name
        out.mkdir(exist_ok=True)
        rp = rel.setdefault(pdir.name, {})
        for tv in sorted(pdir.glob("*.TopVoxel")):
            d = J.parse(tv)
            cnt = J.node_active_count(J.active_mask(d))
            fix = d["fix"]
            cf = cnt[fix[:, 0] - 1]
            lt = np.array(d["load_tok"], dtype=object).reshape(-1, 4)
            ln = lt[:, 0].astype(np.int64)
            cl = cnt[ln - 1]
            r = dict(fix_in=int(len(fix)), fix_out=int((cf > 0).sum()),
                     load_nodes=int(len(ln)), load_nodes_sem_material=int((cl == 0).sum()),
                     src_sha256=J.sha256(tv))
            if (cl == 0).any() or (cf > 0).sum() == 0:
                r["status"] = "FALHA_carga" if (cl == 0).any() else "FALHA_apoio"
            else:
                o = out / tv.name
                J.write(o, d, np.sort(d["solid"]), fix[cf > 0])
                r["status"] = "ok"
                r["sha256"] = J.sha256(o)
            rp[tv.stem] = r
    (dst / "bc.json").write_text(json.dumps(rel, indent=1))
    from collections import Counter
    c = Counter((a, r["status"]) for p in rel.values() for a, r in p.items())
    for k in sorted(c):
        print(k, c[k])


if __name__ == "__main__":
    main()
