# Item A: final solids of TOP3D_XL with its square root protected, against its reference solids. Writes gref/<id>/reference.TopVoxel, which ../verification/solidos.mjs compares with our run and analyses in double precision.
import scipy.io as S, numpy as np, json, os, sys; from pathlib import Path
H = Path(__file__).resolve().parent; P = H/'../../parts'; out = {}
def head(f):
    L = Path(f).read_text().split('\n'); k = next(i for i, l in enumerate(L) if l.startswith('Solid voxels:')); n = int(L[k].split(':')[1]); r = next(l for l in L if l.startswith('Resolution')); X, Y, Z = map(int, r.split(':')[1].split()); return L, k, n, np.array(L[k+1:k+1+n], dtype=np.int64), (X, Y, Z)
def rank(V, ids, R, n):
    X, Y, Z = R; i = ids-1; y = i % Y; x = (i//Y) % X; z = i//(X*Y); d = V[y, x, z]; o = np.lexsort((ids, -d))[:n]; return np.sort(ids[o])
jac = lambda a, b: (lambda n: n/(a.size+b.size-n))(np.intersect1d(a, b).size)
sys.path.insert(0, str(H))
for i in '60745 150242 100037 39202 60222'.split():
    g = H/f'xl/guard_{i}/out/DesignVolume.nii.mat'
    if not g.exists(): continue
    L, k, n, ids, R = head(P/f'thingi_{i}.TopVoxel'); m = round(.4*n); V = S.loadmat(g)['V']; a = rank(V, ids, R, m)
    (H/f'gref/{i}').mkdir(parents=True, exist_ok=True); (H/f'gref/{i}/reference.TopVoxel').write_text('\n'.join(L[:k]+[f'Solid voxels: {m}']+[str(v) for v in a]+L[k+1+n:]))
    ref = head(H/f'../designs/{i}/reference.TopVoxel')[3]; out[i] = {'J_guard_reference': jac(a, ref), 'solid': m, 'reference_solid': int(ref.size)}
    print(i, out[i])
json.dump(out, open(H/'solidos_xl.json', 'w'), indent=1)
