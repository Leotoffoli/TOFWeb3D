"""Refinement table, memory paragraph and their numbers -> extra.json (read by monta.py)"""
import csv, glob, json, re, statistics as st
from pathlib import Path
A = Path(__file__).resolve().parent; H = A.parent; F = lambda f: json.load(open(f))
old = {(r['id'], r['f']): r for r in csv.DictReader(open(H/'scripts/reference_refinement.csv'))}
J = {tuple(l.split()[:2]): float(l.split()[2]) for f in ('judge.txt', 'judge_ref.txt') for l in open(H/f) if len(l.split()) == 3}; bc = F(H/'bc_refino.json'); rows = []
for i in ('138557', '60745', '100035', '43149', '39245', '64444'):
    for f in '123':
        n = f'thingi_{i}' if f == '1' else f'thingi_{i}_x{f}'; p = H/f'mac/1_full_{n}.json'
        if not p.exists(): continue
        q = {m: [F(g) for g in glob.glob(str(H/f'mac/[123]_{m}_{n}.json'))] for m in ('full', 'site')}; a = q['full'][0]; xl = J.get((f'thingi_{i}_x{f}', 'xl60')); w = dict(id=i, f=f, n=a['nAct'], N=a['grid'][0]*a['grid'][1]*a['grid'][2], GB=a['bytes']/1e9, xl=float(old[i, f]['CPU_s']), miss=sum(x['misses'] for m in q for x in q[m]))
        for m in ('full', 'site'):
            w['t_'+m] = st.median(x['seconds'] for x in q[m]); c = J.get((n, m+'mac' if f == '1' else m)); s = 'ok' if f == '1' else bc[n][m]['status']; w['s_'+m] = s; assert len({x['cg'] for x in q[m]}) == 1; w['cg_'+m] = q[m][0]['cg']
            assert (s == 'ok') == (c is not None), (n, m, s, c); w['r_'+m] = c/xl if c else None; w['C_'+m] = c
        rows.append(w)
L = []; last = None; z = lambda v: '%.4f' % v if v else 'DL'
for w in rows:
    if last and w['id'] != last: L.append('\\addlinespace[2pt]')
    L.append(' & '.join([w['id'] if w['id'] != last else '', w['f'], '%.3f' % (w['n']/1e6), '%.3f' % (w['N']/1e6), '%.2f' % w['GB'], f"{w['cg_full']:,}", str(w['cg_site']), '%.1f' % w['t_full'], '%.1f' % w['t_site'], f"{w['xl']:,.0f}", z(w['r_full']), z(w['r_site'])])+' \\\\'); last = w['id']
R = [w for w in rows if w['f'] != '1']; T = {'TAB_REF': '\n'.join(L)}; assert not sum(w['miss'] for w in rows); print(*L, sep='\n')
mem = {m: [(a['bytes']/(a['grid'][0]*a['grid'][1]*a['grid'][2]), a) for a in map(F, glob.glob(str(H/f'mac/1_{m}_thingi_*.json')))] for m in ('full', 'site')}
for m in mem: print(m, len(mem[m]), 'bytes/voxel %.0f a %.0f' % (min(x[0] for x in mem[m]), max(x[0] for x in mem[m])))
big = max(rows, key=lambda w: w['N']); a = F(H/f'mac/1_full_thingi_{big["id"]}_x{big["f"]}.json'); per = 3*a['largest']/big['N']; print('maior malha', big['id'], big['f'], a['largest']/2**20, 'MiB; inteiro %.2f GiB; limite sem divisão %.1f M, com divisão %.1f M' % (3*a['largest']/2**30, 2**31/per/1e6, 3*2**31/per/1e6))
rf, rs = [w['r_full'] for w in rows if w['r_full']], [w['r_site'] for w in rows if w['r_site']]; print('r1 %.4f a %.4f (%d) | r2 %.4f a %.4f (%d)' % (min(rf), max(rf), len(rf), min(rs), max(rs), len(rs)))
for w in rows: print(w['id'], w['f'], 'perda %s' % ('%.2f%%' % (100*(w['C_site']/w['C_full']-1)) if w['C_full'] and w['C_site'] else '--'), 'ganho %.2f' % (w['t_full']/w['t_site']), w['s_full'], w['s_site'])
g = lambda i, f, k: next(w[k] for w in rows if w['id'] == i and w['f'] == f)
assert (len(rf), len(rs), len(rows)) == (13, 14, 14) and big['id'] == '39245'
c2, c3 = ([g(i, f, 'cg_full')/g(i, '1', 'cg_full') for i in ('138557', '60745', '100035', '43149', '39245', '64444') if any(w['id'] == i and w['f'] == f for w in rows)] for f in '23'); assert (len(c2), len(c3)) == (6, 2); print('iterações CG', c2, c3)
T['REF_TEXT'] = rf"""The WebGPU solver met the CG tolerance required by its schedule on every refined grid. Fourteen of the 18 combinations fit the 7~GB limit (Table~\ref{{tab:ladder}}); the other four, files 100035, 43149, 39245 and 64444 at $f=3$, exceeded it. The grid with the most active voxels, {g('60745', '3', 'n'):,}, took {g('60745', '3', 't_full'):.1f}~s in the single-grid run and {g('60745', '3', 't_site'):.1f}~s in the two-grid run.

The designs stayed close to the 60-step designs of \XL{{}}, with $r_1$ from {min(rf):.4f} to {max(rf):.4f} in the 13 cases that kept their loads. The times of \XL{{}}, on another processor and in double precision, describe only the cost of the reference.

The cost grew mainly with the number of voxels, because the number of CG iterations changed much less. With eight times as many voxels, the single-grid runs needed {min(c2):.2f} to {max(c2):.2f} times the iterations of the original grids, and with 27 times as many, {c3[0]:.2f} and {c3[1]:.2f} times in the two files that fit.

One refined design lost a load. The single-grid design of file 43149 at $f=2$ left one of its 2,477 loaded nodes without material, whereas the two-grid design kept them all. The densest voxel at this node had a filtered density of 0.5237, marginally below the lowest density that the export kept, 0.5244, so the rank threshold removed it. Because the solver had met its tolerance, only the check of the exported geometry revealed the failure.

The loss caused by the two-grid schedule in file 39245 persisted under refinement: it grew from {100*(g('39245', '1', 'C_site')/g('39245', '1', 'C_full')-1):.1f}\% at $f=1$ to {100*(g('39245', '2', 'C_site')/g('39245', '2', 'C_full')-1):.1f}\% at $f=2$. In the other five files it stayed below 0.7\% wherever both designs kept their loads, and in file 64444 at $f=2$ the two-grid design was {-100*(g('64444', '2', 'C_site')/g('64444', '2', 'C_full')-1):.1f}\% stiffer. This persistence agrees with a loss that comes from the first layout (Section~\ref{{sec:res-two}})."""
for w in rows:
    if w['id'] != '39245' and w['C_full']: assert w['C_site']/w['C_full']-1 < .007, w['id']
lo, hi = (round(f(x[0] for x in mem['full'])) for f in (min, max)); l2, h2 = (round(f(x[0] for x in mem['site'])) for f in (min, max)); assert hi < 360
un = sum((x[1]['grid'][0]//2+1)*(x[1]['grid'][1]//2+1)*(x[1]['grid'][2]//2+1)*972 > 2**27 for x in mem['full'] if '_x' not in x[1]['part']); assert un == 13, un
T['MEM_TEXT'] = rf"""Memory grew in proportion to the padded grid, so the grid that fits a device can be estimated in advance. The GPU buffers of the single-grid runs summed to {lo}--{hi} bytes per padded voxel over the 35 grids measured. The two-grid runs, which also keep the coarse problem in memory, needed {l2}--{h2} bytes.

Splitting the stencil raises the limit set by the 2~GiB binding of the Dell from roughly {2**31/per/1e6:.0f} to about {3*2**31/per/1e6:.0f} million padded voxels. A grid of that size would need {3*2**31/per*lo/1e9:.0f}~GB in total, so memory becomes the limit on a laptop."""
T['loss_ref'] = '%.1f' % max(100*(w['C_site']/w['C_full']-1) for w in rows if w['f'] != '1' and w['C_full'] and w['C_site'])
import sys; sys.path.insert(0, str(H/'../checks')); from edita4 import symbols; T = {k: symbols(v) for k, v in T.items()}
json.dump(T, open(A/'extra.json', 'w'))
