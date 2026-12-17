"""Quality ratio r = C(design) / C(reference design), both evaluated by TOP3D_XL with zero steps.

Usage: python ratio.py <evaluated_dir> <arm> <reference_arm>
Reads <evaluated_dir>/<part>/<arm>_av/out/RunLog.log and <reference_arm>_av for every part
listed in <evaluated_dir>/bc.json; prints r per part and the median, minimum and maximum.
A design whose status in bc.json is not "ok" is a failure.
"""
import json, re, statistics as st, sys
from pathlib import Path


def compliance(av):
    p = Path(av) / "out" / "RunLog.log"
    if not p.exists():
        return None
    m = re.search(r"Compliance of Fully Solid Domain:\s*([0-9.eE+-]+)", p.read_text(errors="replace"))
    return float(m.group(1)) if m else None


root, arm, ref = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
bc = json.loads((root / "bc.json").read_text())
rs, fail = [], []
for part, arms in sorted(bc.items()):
    if arms.get(arm, {}).get("status") != "ok":
        fail.append(part); print(part, "FAILURE", arms.get(arm, {}).get("status")); continue
    c, c0 = compliance(root / part / f"{arm}_av"), compliance(root / part / f"{ref}_av")
    if c and c0:
        rs.append(c / c0); print(part, f"r = {c / c0:.4f}")
if rs:
    print(f"n = {len(rs)}, median {st.median(rs):.4f}, min {min(rs):.4f}, max {max(rs):.4f}, failures {len(fail)}")
