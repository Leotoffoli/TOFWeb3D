"""Overlap J of the binary designs of another environment with those of Chrome or Node.js on the M4 (out/dell27/mac, first run). Usage: python3 overlap33.py <dir with dados/> [reference overlap.json]"""
import json, sys, numpy as np; from pathlib import Path
d = Path(sys.argv[1]); o = {}
def binary(p, n):   # the 40% of the active voxels with the highest filtered densities
    x = np.fromfile(p, '<f4'); k = int(.4*n+.5); s = np.zeros(x.size, bool); s[np.argsort(-x, kind='stable')[:k]] = True; return s
for p in sorted((d/'dados').glob('*_thingi_*.f32')): n = json.loads(p.with_suffix('.json').read_text())['nAct']; A, B = binary(p, n), binary(Path('replication/series/m4')/('1_'+p.name), n); o[p.stem] = float((A & B).sum()/(A | B).sum())
if len(sys.argv) > 2: r = json.loads(Path(sys.argv[2]).read_text()); print('largest difference from the reference', max(abs(o[k]-r[k]) for k in o if k in r))
(d/'overlap_m4.json').write_text(json.dumps(o, indent=1)) if len(sys.argv) < 3 else None; print(len(o), 'smallest', min(o.items(), key=lambda t: t[1]))
