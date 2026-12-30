"""Cantilever with the unmodified PyTopo3D 0.3.0. Usage: python3 reference.py <package dir> <out.npz> <nelx> <width> <height> <steps> [sum] [filter] [tight] [mirror]
'sum': the volume constraint acts on the design variables instead of the filtered densities.
'filter': the filter matrix is computed here from its definition, because build_filter omits neighbours on grids that are not cubic (filter_check.py).
'tight': the bisection of the multiplier stops at 1e-10 instead of 1e-3.
'mirror': the design is averaged with its mirror image in the width of the beam after every step."""
import sys, types, time, warnings, inspect; import numpy as np, scipy.sparse as sp; warnings.filterwarnings('ignore', category=RuntimeWarning)
pkg, out, nx, ny, nz, steps = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:7]); sys.path.insert(0, pkg)
v = types.ModuleType('pytopo3d.visualization'); v.__path__ = []; d = types.ModuleType('pytopo3d.visualization.display'); d.display_3D = lambda *a, **k: None; sys.modules.update({'pytopo3d.visualization': v, 'pytopo3d.visualization.display': d})
from pytopo3d.core import optimizer as o
def cone(nx, ny, nz, r):   # y fastest, then x, then z
    n = np.arange(nx*ny*nz).reshape(nz, nx, ny); I, J, V = [], [], []; m = int(np.ceil(r))-1; cut = lambda a, N: (slice(max(0, -a), N-max(0, a)), slice(max(0, a), N-max(0, -a)))
    for a in range(-m, m+1):
        for b in range(-m, m+1):
            for q in range(-m, m+1):
                w = r-np.sqrt(a*a+b*b+q*q)
                if w > 0: (z0, z1), (x0, x1), (y0, y1) = cut(a, nz), cut(b, nx), cut(q, ny); I.append(n[z0, x0, y0].ravel()); J.append(n[z1, x1, y1].ravel()); V.append(np.full(I[-1].size, w))
    H = sp.coo_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), shape=(n.size, n.size)).tocsr(); return H, np.asarray(H.sum(1)).ravel()
a = cone(6, 6, 6, 1.5); b = o.build_filter(6, 6, 6, 1.5); assert abs(a[0]-b[0]).max() < 1e-5 and np.allclose(a[1], b[1], atol=1e-5)   # same matrix where the package is right
if 'filter' in sys.argv[7:]: o.build_filter = cone
if 'tight' in sys.argv[7:]:   # bisection of the multiplier to 1e-10 instead of 1e-3
    import pytopo3d.utils.oc_update as u; src = inspect.getsource(u); assert src.count('> 1e-3') == 2; exec(compile(src.replace('> 1e-3', '> 1e-10'), 'oc_update', 'exec'), u.__dict__); o.optimality_criteria_update = u.optimality_criteria_update
if 'sum' in sys.argv[7:]:
    real = o.optimality_criteria_update; one = lambda n: sp.identity(n, format='csr')
    o.optimality_criteria_update = lambda x, dc, dv, vf, H, Hs, *a, **k: real(x, dc, dv, vf, one(H.shape[0]), np.ones_like(Hs), *a, **k)   # the filter is used there only to test the volume
import scipy.sparse.linalg as sl   # same direct solve in double precision, with an ordering for symmetric matrices, which is several times faster
o.get_solver = lambda gpu=False: ((lambda K, f: sl.splu(K.tocsc(), permc_spec='MMD_AT_PLUS_A', diag_pivot_thresh=0.0, options=dict(SymmetricMode=True)).solve(f)), 'SuperLU, symmetric ordering')
c = []; ev = o.ComplianceEvaluator.evaluate; dx = []; oc = o.optimality_criteria_update
def rec(self, x, p): r = ev(self, x, p); c.append(float(r[0])); return r
def step(*a, **k):
    r = oc(*a, **k); dx.append(float(r[1])); assert r[0].shape == (ny, nx, nz); return ((r[0]+r[0][::-1])/2, r[1]) if 'mirror' in sys.argv[7:] else r
o.ComplianceEvaluator.evaluate = rec; o.optimality_criteria_update = step
keys = inspect.signature(o.top3d).parameters; t = time.time()
kw = dict(tolx=0.0, maxloop=steps, save_history=True, history_frequency=1); assert all(k in keys for k in kw), list(keys)
x, h = o.top3d(nx, ny, nz, 0.3, 3.0, 1.5, 0.5, **kw); f = np.array(h['density_history'])   # f[k-1]: field analysed at step k, array (y, x, z)
assert len(c) == steps and len(f) >= steps; np.savez_compressed(out, c=c, dx=dx, field=f[:steps].astype(np.float64) if nx*ny*nz < 10000 else f[[k-1 for k in (1, 30, 60, 200) if k <= steps]], seconds=time.time()-t); print(out, 'steps', len(c), 'C', c[0], c[-1], 'vol', f[steps-1].mean(), '%.0f s' % (time.time()-t))
