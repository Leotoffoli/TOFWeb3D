# Item D of PROTOCOL.md: sign of the exact solution of the discrete Helmholtz filter of TOP3D_XL (element matrix of its source: r^2 KEF0 + KEF1, KEF0 with the
# derivatives in natural coordinates and no weights), for unit sources. Usage: python3 filtro31.py <out.json> <id>...
import json, os, sys, numpy as np, scipy.sparse as sp; from pathlib import Path
out, ids = sys.argv[1], sys.argv[2:]; P = Path(__file__).resolve().parents[2]/'parts'; res = json.load(open(out)) if os.path.exists(out) else {}
L = np.array([[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]]); g = 1/np.sqrt(3); s = 2*L-1; M = np.zeros((8, 8)); r2 = (np.sqrt(3)/2/np.sqrt(3))**2
for q in s*g:
    N = np.prod(1+s*q, 1)/8; d = np.stack([s[:, i]*np.prod(np.delete(1+s*q, i, 1), 1)/8 for i in range(3)], 1); M += r2*d@d.T+np.outer(N, N)/8
for i in ids:
    T = (P/f'thingi_{i}.TopVoxel').read_text().split('\n'); X, Y, Z = map(int, next(l for l in T if l.startswith('Resolution')).split(':')[1].split()); k = next(j for j, l in enumerate(T) if l.startswith('Solid voxels')); v = np.array(T[k+1:k+1+int(T[k].split(':')[1])], int)-1
    e = np.stack([v//Y % X, Y-1-v % Y, v//(X*Y)], 1); box = np.zeros((X+2, Y+2, Z+2), np.int8); box[tuple((e+1).T)] = 1; near = -np.ones(len(e), int)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1): near += box[e[:, 0]+1+a, e[:, 1]+1+b, e[:, 2]+1+c]
    E = np.stack([((e+o)@[(Y+1)*(Z+1), Z+1, 1]) for o in L], 1); u, E = np.unique(E, return_inverse=True); E = E.reshape(-1, 8); n = len(u)
    A = sp.csr_matrix((np.tile(M.ravel(), len(E)), (np.repeat(E, 8, 1).ravel(), np.tile(E, (1, 8)).ravel())), shape=(n, n)); A.sum_duplicates(); B = sp.csr_matrix((np.full(E.size, .125), (np.repeat(np.arange(len(E)), 8), E.ravel())), shape=(len(E), n)); D = 1/A.diagonal()
    rare = np.lexsort((np.arange(len(e)), near))[:300]; rnd = np.random.default_rng(0).choice(len(e), 300, False); r = res[i] = {'voxels': len(e), 'fewest_neighbours': [int(near[rare].min()), int(near[rare].max())]}
    for name, S in (('fewest', rare), ('random', rnd)):
        cnt = 0; low = 0.; worst = 0.
        for q in range(0, 300, 50):
            b = B[S[q:q+50]].T.toarray(); x = np.zeros_like(b); R = b.copy(); z = D[:, None]*R; p = z.copy(); t = (R*z).sum(0); nb = np.linalg.norm(b, axis=0)
            for it in range(400):
                Q = A@p; al = t/(p*Q).sum(0); x += al*p; R -= al*Q
                if (np.linalg.norm(R, axis=0)/nb).max() < 1e-13: break
                z = D[:, None]*R; h = (R*z).sum(0); p = z+h/t*p; t = h
            worst = max(worst, (np.linalg.norm(b-A@x, axis=0)/nb).max()); F = B@x; f = F.min(0)/F.max(0); cnt += int((f < -1e-10).sum()); low = min(low, float(f.min()))
        r[name] = {'sources': 300, 'negative': cnt, 'lowest': low, 'residual': float(worst)}
    print(i, r, flush=True); json.dump(res, open(out, 'w'), indent=1)
