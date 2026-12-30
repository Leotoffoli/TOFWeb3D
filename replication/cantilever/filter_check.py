"""Filter matrix of PyTopo3D against its own definition (cone of radius rmin over all element pairs). Usage: python3 filter_check.py <package dir>..."""
import sys, importlib, types, warnings; import numpy as np, scipy.sparse as sp; warnings.filterwarnings('ignore')
def cone(nx, ny, nz, r):   # elements numbered as in top3d: y fastest, then x, then z
    k, i, j = np.meshgrid(np.arange(nz), np.arange(nx), np.arange(ny), indexing='ij'); p = np.c_[i.ravel(), j.ravel(), k.ravel()]; d = np.sqrt(((p[:, None]-p[None])**2).sum(2)); return np.maximum(0, r-d)
for pkg in sys.argv[1:]:
    for m in [m for m in sys.modules if m.startswith('pytopo3d')]: del sys.modules[m]
    sys.path.insert(0, pkg); v = types.ModuleType('pytopo3d.visualization'); v.__path__ = []; d = types.ModuleType('pytopo3d.visualization.display'); d.display_3D = lambda *a, **k: None; sys.modules.update({'pytopo3d.visualization': v, 'pytopo3d.visualization.display': d})
    import pytopo3d.utils.filter as f; print(pkg.split('/')[-1])
    for g in ((4, 4, 4), (10, 4, 6), (12, 12, 12), (30, 8, 8), (30, 4, 20), (60, 4, 20)):
        H = f.build_filter(*g, 1.5)[0].toarray(); C = cone(*g, 1.5); print('  grid', g, 'weights in the package', (H > 0).sum(), 'by definition', (C > 0).sum(), 'wrong values among those present', int((abs(H-C)[H > 0] > 1e-6).sum()), 'missing', int(((H == 0) & (C > 0)).sum()))
    sys.path.pop(0)
