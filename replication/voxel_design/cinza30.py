# Item A of PROTOCOL.md. Usage: python3 cinza30.py -> cinza30.json
import csv, json, statistics as st, numpy as np; from pathlib import Path
H = Path(__file__).resolve().parent; D = H/'..'; out = {}
PT = H/'../../parts'
def res(f): return list(map(int, next(l for l in open(f) if l.lower().startswith('resolution:')).split(':')[1].split()))
def solid(f):
    L = open(f).read().split('\n'); k = next(i for i, l in enumerate(L) if l.startswith('Solid voxels:')); return np.array(list(map(int, L[k+1:k+1+int(L[k].split(':')[1])])))
for r in csv.DictReader(open(D/'pairs.csv')):
    i = r['id']; d = json.load(open(D/f'series/dell/1_full_thingi_{i}.json')); g = d['grid']; x = np.fromfile(D/f'fields/dell/1_full_thingi_{i}.f32', '<f4').astype(float); P = [-(-v//16)*16 for v in g]
    assert x.size in (np.prod(g), np.prod(P)), (i, g, x.size); G = P if x.size == np.prod(P) else g; x = x.reshape(G); f = lambda k: ((k-1)//ry%rx, ry-1-(k-1)%ry, (k-1)//(ry*rx)); rx, ry, rz = res(PT/f'thingi_{i}.TopVoxel'); act = np.zeros(G, bool); act[f(solid(PT/f'thingi_{i}.TopVoxel'))] = True; assert act.sum() == d['nAct'] and not x[~act].any(), (i, act.sum(), d['nAct'])
    n = round(.4*d['nAct']); o = np.argsort(-x.ravel(), kind='stable')[:n]; b = np.zeros(x.size, bool); b[o] = True; b = b.reshape(x.shape); S = solid(D/f'designs/{i}/full.TopVoxel'); B0 = np.zeros(G, bool); B0[f(S)] = True; same = (B0 & b).sum()/b.sum(); assert len(S) == b.sum() and same > .9999, (i, len(S), b.sum(), same); b = B0
    pb, pa = np.pad(b, 1), np.pad(act, 1); core = (slice(1, -1),)*3; free = np.zeros_like(b); inner = np.zeros_like(b); near = np.zeros_like(b)
    for a in range(3):
        for e in (-1, 1): nb, na = np.roll(pb, e, a)[core], np.roll(pa, e, a)[core]; free |= ~nb; inner |= ~nb & na; near |= nb
    q = 4*x*(1-x); q[~act] = 0; A = (b & free) | (act & ~b & near); B = (b & inner) | (act & ~b & near)
    out[i] = dict(grey=q.sum()/d['nAct'], touch=q[A].sum()/q.sum(), touch_voxels=A.sum()/act.sum(), inner=q[B].sum()/q.sum(), inner_voxels=B.sum()/act.sum())
json.dump(out, open(H/'cinza30.json', 'w'), indent=1); print(len(out))
for k in ('grey', 'touch', 'touch_voxels', 'inner', 'inner_voxels'): v = [o[k] for o in out.values()]; print(k, 'median %.3f min %.3f max %.3f' % (st.median(v), min(v), max(v)))
