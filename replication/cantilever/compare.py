"""Comparison of the cantilever runs. Usage: python3 compare.py <grids, e.g. AC>  -> compare.json and the binary designs of the reference in w/ref*.TopVoxel (30% of highest filtered density)"""
import json, os, sys; import numpy as np
C = os.path.dirname(os.path.abspath(__file__))+'/'; G = {'A': (60, 20, 4), 'B': (120, 40, 8), 'C': (20, 20, 20)}; out = {}
for g in sys.argv[1]:
    X, Y, Z = G[g]; k = round(.3*X*Y*Z); T = open(C+f'w/cantilever{g}.TopVoxel').read().split('\n'); i = T.index('Solid voxels: %d' % (X*Y*Z)); tail = T[i+1+X*Y*Z:]
    ident = np.empty((X, Y, Z), int); x, y, z = np.meshgrid(range(X), range(Y), range(Z), indexing='ij'); ident[:] = Y-y+Y*(x+X*z)
    top = lambda a: set(np.argsort(-a.ravel(), kind='stable')[:k].tolist()); D = {}
    for v in ('', '_sum', '_sum_tight', '_sum_tight_mirror'):
        p = C+f'ref{g}{v}.npz'
        if not os.path.exists(p): continue
        r = np.load(p); n = len(r['c']); name = {'': 'ref_filtered', '_sum': 'ref_design', '_sum_tight': 'ref_design_tight', '_sum_tight_mirror': 'ref_design_tight_mirror'}[v]
        D[name] = dict(c=r['c'], dx=r['dx'], f={s: np.transpose(r['field'][s-1 if len(r['field']) == n else i], (1, 2, 0)) for i, s in enumerate((1, 30, 60, 200)) if s <= n}, sec=r['seconds'])
        for s in (60, 200):
            if s <= n: q = sorted(ident.ravel()[list(top(D[name]['f'][s]))].tolist()); open(C+f'w/{g}_{name}_{s}.TopVoxel', 'w').write('\n'.join(T[:i]+['Solid voxels: %d' % k, *map(str, q)]+tail))
    for e in ('1e-9', '1e-9_sym', '1e-4', 'two'):
        p = C+f'w/{g}_{e}.json'
        if not os.path.exists(p): continue
        h = json.load(open(p))['hist']; D['web_'+e] = dict(c=np.array([q[0] for q in h]), dx=np.array([q[1] for q in h]), f={s: np.fromfile(C+f'w/{g}_{e}_{s}.f32', '<f4').reshape(X, Y, Z).astype(float) for s in (1, 30, 60, 70, 200) if os.path.exists(C+f'w/{g}_{e}_{s}.f32')})
    o = out[g] = {'grid': [X, Y, Z], 'k': k, 'runs': {n: {'steps': len(d['c']), 'c': {str(s): float(d['c'][s-1]) for s in (1, 2, 5, 10, 20, 30, 60, 100, 200) if s <= len(d['c'])}, 'c_last': float(d['c'][-1]), 'dx_last': float(d['dx'][-1]), 'vol': {str(s): float(f.mean()) for s, f in d['f'].items()}, 'asym_z': {str(s): float(np.abs(f-f[:, :, ::-1]).max()) for s, f in d['f'].items()}} for n, d in D.items()}, 'pairs': {}}
    R = [n for n in D if n.startswith('ref')]; N = max(len(D[n]['c']) for n in R)   # history of the reference
    with open(C+f'ref{g}_history.csv', 'w') as f:
        f.write('step,'+','.join(f'{n}_c,{n}_dx' for n in R)+'\n')
        for i in range(N): f.write(f'{i+1},'+','.join(f"{D[n]['c'][i]:.6f},{D[n]['dx'][i]:.6f}" if i < len(D[n]['c']) else ',' for n in R)+'\n')
    J = lambda a, b: len(top(a) & top(b))/len(top(a) | top(b))
    for a in D:
        for b in D:
            if a >= b: continue
            m = min(len(D[a]['c']), len(D[b]['c'])); rel = np.abs(D[a]['c'][:m]/D[b]['c'][:m]-1); q = o['pairs'][a+' / '+b] = {'J': {str(s): round(J(D[a]['f'][s], D[b]['f'][s]), 4) for s in D[a]['f'] if s in D[b]['f']}, 'max_rel_1_10_%': float(100*rel[:10].max()), 'max_rel_all_%': float(100*rel.max())}
            if 'web_two' in (a, b): q['J_last'] = round(J(D[a]['f'][max(D[a]['f'])], D[b]['f'][60 if 60 in D[b]['f'] else max(D[b]['f'])]), 4)
json.dump(out, open(C+'compare.json', 'w'), indent=1)
for g, o in out.items():
    print(g); [print('  ', n, {s: round(c, 3) for s, c in r['c'].items() if s in ('1', '10', '60', '200')}, 'dx %.3f' % r['dx_last'], 'vol', {s: round(v, 4) for s, v in r['vol'].items()}, 'asym', {s: float('%.2g' % v) for s, v in r['asym_z'].items()}) for n, r in o['runs'].items()]; [print('  ', n, p) for n, p in o['pairs'].items()]
