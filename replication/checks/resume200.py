"""Single-grid runs at 60 and 200 design steps (M4): binary designs compared in double precision. Writes p200/resume.json"""
import csv, json, statistics as st
from pathlib import Path
import numpy as np
H = Path(__file__).resolve().parent; P = H/'p200'; F = lambda f: json.load(open(f)); R = {r['id']: r for r in csv.DictReader(open(H/'../pairs.csv'))}
def solid(f): L = open(f).read().split('\n'); k = next(i for i, l in enumerate(L) if l.startswith('Solid voxels:')); n = int(L[k].split(':')[1]); return np.array(L[k+1:k+1+n], dtype=np.int64)
def jac(a, b): n = np.intersect1d(a, b, assume_unique=True).size; return n/(a.size+b.size-n)
W = []
for i in R:
    if not (P/f'b_{i}.json').exists(): continue
    d, b = F(P/f'{i}.json'), F(P/f'b_{i}.json'); a, z = b[f'{i}_60'], b[f'{i}_200']; m = F(H/f'../series/m4/1_full_thingi_{i}.json')['hist']; A, Z, X = solid(P/f'd/{i}_60.TopVoxel'), solid(P/f'd/{i}_200.TopVoxel'), solid(H/f'../designs/{i}/reference.TopVoxel'); M = solid(H/f'../designs/{i}/full_m4.TopVoxel')
    assert len(d['hist']) == 200 and all(d['hist'][k][:3] == [m[k][1], m[k][2], m[k][3]] for k in range(60)) and np.array_equal(np.sort(A), np.sort(M)), f'{i}: first 60 steps differ from the timed run'
    h = d['hist']; W.append(dict(id=i, n=d['nAct'], s=d['seconds'], misses=d['misses'], dx60=h[59][1], dx200=h[199][1], cf=100*(h[199][0]/h[59][0]-1), loose=[k for k, v in (('60', a), ('200', z)) if 'loose' in v], c=100*(z['C64']/a['C64']-1) if 'C64' in a and 'C64' in z else None, J=jac(A, Z), J60=None if i == '60222' else jac(A, X), J200=None if i == '60222' else jac(Z, X), r60=a['C64']/float(R[i]['XL']) if R[i]['XL'] else None, r200=z['C64']/float(R[i]['XL']) if R[i]['XL'] else None, below=sum(x[1] <= .01 for x in h)))
json.dump(W, open(P/'resume.json', 'w'), indent=1); q = lambda k, S=W, n=4: f'{k} n {len(S)} min %.{n}f med %.{n}f max %.{n}f' % (min(w[k] for w in S), st.median(w[k] for w in S), max(w[k] for w in S)); V = [w for w in W if w['id'] != '60222']
for w in W: print(w['id'].rjust(8), 'dC %.4f%%' % w['c'] if w['c'] is not None else 'solta %s' % w['loose'], 'C_opt %.4f%%' % w['cf'], 'J60-200 %.4f' % w['J'], '| ref: r %.4f -> %.4f  J %.4f -> %.4f' % (w['r60'], w['r200'], w['J60'], w['J200']) if w['r60'] else '| sem referência', '| dx %.3f -> %.3f' % (w['dx60'], w['dx200']), w['misses'])
print(*(q(k) for k in ('c', 'cf', 'J', 'dx60', 'dx200') if all(w[k] is not None for w in W)), sep='\n'); print('contra a referência:', *(q(k, V) for k in ('r60', 'r200', 'J60', 'J200')), sep='\n'); print('dentro de 1%:', sum(abs(w['r60']-1) <= .01 for w in V), '->', sum(abs(w['r200']-1) <= .01 for w in V), '| J<0,8:', [w['id'] for w in V if w['J60'] < .8], '->', [w['id'] for w in V if w['J200'] < .8])
