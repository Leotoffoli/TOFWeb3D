"""Paired table of the 27 files from the records of the timed series.
Usage: python3 tabela.py   (reads dell/, mac/, xl200/ and judge.txt; writes pairs.csv)"""
import csv, json, math, statistics as st
from pathlib import Path
import numpy as np
H = Path(__file__).parent; OLD = H/'scripts/reference_pairs.csv'
old = {r['id']: r for r in csv.DictReader(open(OLD))}
def rec(d, r, m, i):
    f = H/d/f'{r}_{m}_thingi_{i}.json'; return json.loads(f.read_text()) if f.exists() else None
def solid(f):
    L = Path(f).read_text().split('\n'); k = next(i for i, l in enumerate(L) if l.startswith('Solid voxels:')); n = int(L[k].split(':')[1]); return np.array(L[k+1:k+1+n], dtype=np.int64)
def jac(a, b): n = np.intersect1d(a, b, assume_unique=True).size; return n/(a.size+b.size-n)
judge = {}
if (H/'judge.txt').exists():
    for l in (H/'judge.txt').read_text().split('\n'):
        p = l.split()
        if len(p) == 3: judge[p[0][7:], p[1]] = float(p[2])
BAD = {'60222'}   # the TOP3D_XL run failed on this file (reference_history.csv): no comparison with its design
rows = []
for i, o in sorted(old.items(), key=lambda t: int(t[1]['n'])):
    w = {'id': i, 'n': int(o['n']), 'box': int(o['box']), 'XL': None if i in BAD else float(o['XL']), 'old_sec_D': float(o['sec_D']), 'old_CG_D': int(o['CG_D'])}
    ref = solid(H/f'xl200/thingi_{i}/xl200.TopVoxel'); D = {}
    for dev, d in (('D', 'dell'), ('M', 'mac')):
        for m in ('full', 'site', 'first'):
            rs = [x for x in (rec(d, r, m, i) for r in ((4, 1) if m == 'first' else (1, 2, 3))) if x]
            if not rs: continue
            a = rs[0]; k = f'{m}_{dev}'; w |= {f'sec_{k}': a['seconds'], f'med_{k}': st.median(x['seconds'] for x in rs), f'n_{k}': len(rs), f'CG_{k}': a['cg'], f'misses_{k}': sum(x['misses'] for x in rs), f'dx_{k}': a['hist'][-1][2], f'C_{k}': a['hist'][-1][1], f'same_{k}': all(abs(x['hist'][-1][1]/a['hist'][-1][1]-1) < 1e-9 and x['cg'] == a['cg'] for x in rs), f'hidden_{k}': any(x.get('hidden') for x in rs)}
            if m != 'site': w[f'worst_{k}'] = max(h[4] for h in a['hist'])
            tv = H/('jz' if dev == 'D' else 'jz_mac')/f'thingi_{i}/{m}.TopVoxel'
            if tv.exists(): D[m, dev] = solid(tv); w[f'J_{k}'] = None if i in BAD else jac(D[m, dev], ref)
            if (i, m if dev == 'D' else m+'mac') in judge: w[f'CXL_{k}'] = judge[i, m if dev == 'D' else m+'mac']; w[f'r_{k}'] = None if i in BAD else w[f'CXL_{k}']/w['XL']
    for m in ('full', 'site'):
        if (m, 'D') in D and (m, 'M') in D: w[f'JDM_{m}'] = jac(D[m, 'D'], D[m, 'M'])
    if ('full', 'D') in D and ('site', 'D') in D: w['J_full_site'] = jac(D['full', 'D'], D['site', 'D'])
    rows.append(w)
keys = list(dict.fromkeys(k for w in rows for k in w))
with open(H/'pairs.csv', 'w', newline='') as f: c = csv.DictWriter(f, keys); c.writeheader(); c.writerows(rows)
def col(k): return [w[k] for w in rows if w.get(k) is not None]
print('peças', len(rows))
for k in keys:
    v = col(k)
    if k in ('id', 'n', 'box') or not v: continue
    if isinstance(v[0], bool): print(k.ljust(16), sum(v), 'de', len(v))
    else: print(k.ljust(16), 'n', len(v), ' min %.5g  mediana %.5g  max %.5g  soma %.6g' % (min(v), st.median(v), max(v), sum(v)))
for a, b in (('old_sec_D', 'sec_full_D'), ('old_sec_D', 'sec_site_D'), ('sec_full_D', 'sec_site_D'), ('sec_full_D', 'med_full_M'), ('med_first_M', 'med_full_M'), ('med_first_M', 'med_site_M')):
    q = [w[a]/w[b] for w in rows if w.get(a) and w.get(b)]
    if q: print(f'{a}/{b}', len(q), 'min %.2f mediana %.2f max %.2f' % (min(q), st.median(q), max(q)))
q = [w['CXL_site_D']/w['CXL_full_D']-1 for w in rows if 'CXL_site_D' in w and 'CXL_full_D' in w]
if q: print('site contra full, flexibilidade no juiz: mediana %+.2f%% max %+.2f%% min %+.2f%%' % (100*st.median(q), 100*max(q), 100*min(q)))
