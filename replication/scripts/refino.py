"""Refinement table, memory paragraph and their numbers -> extra.json (read by monta.py)"""
import csv, glob, json, re, statistics as st
from pathlib import Path
A = Path(__file__).resolve().parent; H = A.parent; F = lambda f: json.load(open(f))
old = {(r['id'], r['f']): r for r in csv.DictReader(open(H/'../../../cmame_tofweb3d/artigo_aes/anterior_20261225_motor1/replication/refinement.csv'))}
J = {tuple(l.split()[:2]): float(l.split()[2]) for f in ('judge.txt', 'judge_ref.txt') for l in open(H/f) if len(l.split()) == 3}; bc = F(H/'bc_refino.json'); rows = []
for i in ('138557', '60745', '100035', '43149', '39245', '64444'):
    for f in '123':
        n = f'thingi_{i}' if f == '1' else f'thingi_{i}_x{f}'; p = H/f'mac/1_full_{n}.json'
        if not p.exists(): continue
        q = {m: [F(g) for g in glob.glob(str(H/f'mac/[123]_{m}_{n}.json'))] for m in ('full', 'site')}; a = q['full'][0]; xl = J.get((f'thingi_{i}_x{f}', 'xl60')); w = dict(id=i, f=f, n=a['nAct'], N=a['grid'][0]*a['grid'][1]*a['grid'][2], GB=a['bytes']/1e9, xl=float(old[i, f]['CPU_s']), miss=sum(x['misses'] for m in q for x in q[m]))
        for m in ('full', 'site'):
            w['t_'+m] = st.median(x['seconds'] for x in q[m]); c = J.get((n, m+'mac' if f == '1' else m)); s = 'ok' if f == '1' else bc[n][m]['status']; w['s_'+m] = s
            assert (s == 'ok') == (c is not None), (n, m, s, c); w['r_'+m] = c/xl if c else None; w['C_'+m] = c
        rows.append(w)
L = []; last = None; z = lambda v: '%.4f' % v if v else 'DL'
for w in rows:
    if last and w['id'] != last: L.append('\\addlinespace[2pt]')
    L.append(' & '.join([w['id'] if w['id'] != last else '', w['f'], '%.3f' % (w['n']/1e6), '%.3f' % (w['N']/1e6), '%.2f' % w['GB'], '%.1f' % w['t_full'], '%.1f' % w['t_site'], '%.0f' % w['xl'], z(w['r_full']), z(w['r_site'])])+' \\\\'); last = w['id']
R = [w for w in rows if w['f'] != '1']; T = {'TAB_REF': '\n'.join(L)}; assert not sum(w['miss'] for w in rows); print(*L, sep='\n')
mem = {m: [(a['bytes']/(a['grid'][0]*a['grid'][1]*a['grid'][2]), a) for a in map(F, glob.glob(str(H/f'mac/1_{m}_thingi_*.json')))] for m in ('full', 'site')}
for m in mem: print(m, len(mem[m]), 'bytes/voxel %.0f a %.0f' % (min(x[0] for x in mem[m]), max(x[0] for x in mem[m])))
big = max(rows, key=lambda w: w['N']); a = F(H/f'mac/1_full_thingi_{big["id"]}_x{big["f"]}.json'); per = 3*a['largest']/big['N']; print('maior malha', big['id'], big['f'], a['largest']/2**20, 'MiB; inteiro %.2f GiB; limite sem divisão %.1f M, com divisão %.1f M' % (3*a['largest']/2**30, 2**31/per/1e6, 3*2**31/per/1e6))
rf, rs = [w['r_full'] for w in rows if w['r_full']], [w['r_site'] for w in rows if w['r_site']]; print('r1 %.4f a %.4f (%d) | r2 %.4f a %.4f (%d)' % (min(rf), max(rf), len(rf), min(rs), max(rs), len(rs)))
for w in rows: print(w['id'], w['f'], 'perda %s' % ('%.2f%%' % (100*(w['C_site']/w['C_full']-1)) if w['C_full'] and w['C_site'] else '--'), 'ganho %.2f' % (w['t_full']/w['t_site']), w['s_full'], w['s_site'])
g = lambda i, f, k: next(w[k] for w in rows if w['id'] == i and w['f'] == f)
assert (len(rf), len(rs), len(rows)) == (13, 14, 14) and big['id'] == '39245'
T['REF_TEXT'] = rf"""Fourteen of the 18 combinations fit the 7~GB estimate (Table~\ref{{tab:ladder}}); at $f=3$, files 100035, 43149, 39245 and 64444 exceeded it and were not run. All WebGPU solves met the tolerance required by their schedule. The largest number of active voxels, {g('60745', '3', 'n'):,}, took {g('60745', '3', 't_full'):.1f}~s on a single grid and {g('60745', '3', 't_site'):.1f}~s with the two-grid schedule, and the slowest single-grid run was file 43149 at $f=2$, with {g('43149', '2', 't_full'):.1f}~s. The times of \XL{{}} come from a central processor in double precision and from a different code, so they describe the cost of the reference and cannot isolate an algorithmic speedup.

The single-grid design of file 43149 at $f=2$ left one of its 2,477 loaded nodes without material, whereas the two-grid design kept them all. For the 13 remaining cases $r_1$ ranged from {min(rf):.4f} to {max(rf):.4f}. The records do not show why the node was detached; a likely cause is that small numerical differences change the ranking of voxels near the threshold, and whatever the cause, load attachment must be checked after every export.

The loss of the two-grid schedule did not vanish with refinement. It stayed below 0.7\% in five of the six files, but in file 39245 it grew from {100*(g('39245', '1', 'C_site')/g('39245', '1', 'C_full')-1):.1f}\% at $f=1$ to {100*(g('39245', '2', 'C_site')/g('39245', '2', 'C_full')-1):.1f}\% at $f=2$. The first voxels have the same physical size in both cases, because the refined run starts two levels below its target grid, which is consistent with the explanation given in Section~\ref{{sec:res-two}}."""
for w in rows:
    if w['id'] != '39245' and w['C_full']: assert w['C_site']/w['C_full']-1 < .007, w['id']
lo, hi = (round(f(x[0] for x in mem['full'])) for f in (min, max)); l2, h2 = (round(f(x[0] for x in mem['site'])) for f in (min, max)); assert hi < 360
T['MEM_TEXT'] = rf"""The GPU buffers allocated by the single-grid runs summed to {lo}--{hi} bytes per padded voxel over the 35 grids measured, below the 360 bytes used in planning; the two-grid runs, which also keep the coarse problem in memory, needed {l2}--{h2} bytes. The largest single buffer, one third of the first coarse stencil, reached {a['largest']/2**20:.0f}~MiB on the grid of {big['N']/1e6:.1f} million padded voxels; an unsplit stencil would have needed {3*a['largest']/2**30:.2f}~GiB in one binding. For the 2~GiB binding recorded on the Dell the split therefore becomes necessary above roughly {2**31/per/1e6:.0f} million padded voxels. With it the binding would allow about {3*2**31/per/1e6:.0f} million, although a grid of that size would need {3*2**31/per*lo/1e9:.0f}~GB in total, so that memory becomes the limit on a laptop. No grid in the 27-file series came near these sizes, and the M4 under Dawn reported a 4~GiB binding limit."""
T['CONC_MEM'] = rf"""and the memory allocated by the single-grid runs stayed below the planning estimate of 360 bytes per padded voxel."""
json.dump(T, open(A/'extra.json', 'w'))
