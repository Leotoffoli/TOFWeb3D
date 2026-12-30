# Smaller items of the review: size of the error of the direct form from one number (P-15), and the loaded node lost on the refined grid of file 43149 (P-16).
import json, numpy as np; from pathlib import Path
H = Path(__file__).resolve().parent; J = lambda f: json.load(open(H/'../verification'/f)); q = []
for d in ('teste_dell.json', 'refinado.json'):
    for k, r in J(d).items():
        s = 3.35e-8*r['trans']; e = s/(1-s); m = r['sol']['colddirect']['s']['fu']/r['C64']-1; q.append((e/m, k, 100*m))
q.sort(); print(len(q), 'fields, predicted over measured', q[0], q[-1], 'median', np.median([a for a, *_ in q])); big = [a for a in q if a[2] > .1]; print(len(big), 'with error above 0.1%:', big[0], big[-1])
# final density around the loaded nodes of file 43149 at s = 2
t = open(H/'../../ladder/thingi_43149_x2.TopVoxel').read().split('\n'); g = {}
i = next(k for k, l in enumerate(t) if l.startswith('Resolution')); X, Y, Z = map(int, t[i].split(':')[1].split()); print('grid', X, Y, Z)
