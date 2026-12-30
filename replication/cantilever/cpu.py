"""Cantilever of grid A (60 x 20 x 4 voxels) in double precision with the iterative solver of the article, in numpy and scipy.
It separates the effect of the precision from that of the linear solver. Same formulation as webgpu.mjs with minimum modulus 1e-9: conical
filter of radius 1.5, constraint on the sum of the design variables, conjugate gradients preconditioned by one V-cycle on the grid padded to
64 x 32 x 16, one sweep of l1-Jacobi with weight 1.7 before and after, 30 Chebyshev sweeps on the coarsest level, stopping test every two
iterations, warm start. The stiffness matrix is assembled, so the element products need no difference form.
With the option direct, the system of the coarsest level is solved directly instead of by the 30 sweeps.
Usage: python3 cpu.py <out.json> <levels: 4 as in the code, or 3 for a hierarchy symmetric about the midplane> <tolerance> [steps] [direct]"""
import json, sys, time; import numpy as np, scipy.linalg, scipy.sparse as sp
np.seterr(all='ignore')   # spurious warnings of the matrix products of some BLAS libraries; the first compliances are checked against the reference
out, levels, tol, steps = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 60; direct = sys.argv[5:] == ['direct']
X, Y, Z = 60, 20, 4; PX, PY, PZ = 64, 32, 16; nu, emin = .3, 1e-9; k = round(.3*X*Y*Z)
corner = np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]])
def element():
    lam, mu = nu/((1+nu)*(1-2*nu)), 1/(2*(1+nu)); D = np.diag([2*mu]*3+[mu]*3); D[:3, :3] += lam; K = 0; g = (.5-.5/3**.5, .5+.5/3**.5)
    for a in g:
        for b in g:
            for c in g:
                B = np.zeros((6, 24))
                for i, (x, y, z) in enumerate(corner):
                    fx, fy, fz = a if x else 1-a, b if y else 1-b, c if z else 1-c; sx, sy, sz = 2*x-1, 2*y-1, 2*z-1; dx, dy, dz = sx*fy*fz, fx*sy*fz, fx*fy*sz; j = 3*i
                    B[0, j], B[1, j+1], B[2, j+2], B[3, j], B[3, j+1], B[4, j+1], B[4, j+2], B[5, j], B[5, j+2] = dx, dy, dz, dy, dx, dz, dy, dz, dx
                K = K+B.T@D@B/8
    return K
K0 = element(); node = lambda x, y, z: (x*(PY+1)+y)*(PZ+1)+z; nd = 3*(PX+1)*(PY+1)*(PZ+1)
ex, ey, ez = (a.ravel() for a in np.meshgrid(range(X), range(Y), range(Z), indexing='ij')); n = np.stack([node(ex+a, ey+b, ez+c) for a, b, c in corner], 1); dof = (3*n[:, :, None]+np.arange(3)).reshape(-1, 24)
free = np.zeros(nd, bool); free[dof.ravel()] = True; wall = node(0, *np.meshgrid(range(Y+1), range(Z+1), indexing='ij')).ravel(); free[(3*wall[:, None]+np.arange(3)).ravel()] = False
f = np.zeros(nd); f[3*node(X, 0, np.arange(Z+1))+1] = -1; I, J = np.repeat(dof, 24, 1).ravel(), np.tile(dof, (1, 24)).ravel(); M = sp.diags(free.astype(float)); row = np.abs(K0).sum(1)
def linear(m):   # interpolation in one direction from m to 2m elements
    r, c, v = [], [], []
    for i in range(2*m+1):
        for q, w in (((i//2, 1.),) if i % 2 == 0 else ((i//2, .5), (i//2+1, .5))): r.append(i); c.append(q); v.append(w)
    return sp.csr_matrix((v, (r, c)), (2*m+1, m+1))
dims = [[PX, PY, PZ]]; P = []
while len(dims) < levels: d = [q//2 for q in dims[-1]]; dims.append(d); P.append(sp.kron(sp.kron(sp.kron(linear(d[0]), linear(d[1])), linear(d[2])), sp.identity(3)).tocsr())
w = [1/(1.003/2+.997/2*np.cos(np.pi*(2*i+1)/60)) for i in range(30)]; cheb = []
while w:
    cheb.append(w.pop(0))
    if w: cheb.append(w.pop())
def solve(E, u):
    K = M@sp.csr_matrix(((E[:, None, None]*K0).ravel(), (I, J)), (nd, nd))@M; d0 = np.bincount(dof.ravel(), (E[:, None]*row).ravel(), nd); A, D, F, T = [K], [np.where(free, 1/np.where(d0 > 0, d0, 1), 0)], [free], []
    for p in P:
        t = sp.diags(F[-1].astype(float))@p; a = (t.T@A[-1]@t).tocsr(); on = a.diagonal() > 0; s = np.asarray(abs(a).sum(1)).ravel(); T.append(t); A.append(a); F.append(on); D.append(np.where(on, 1/np.where(s > 0, s, 1), 0))
    if direct: on = F[-1]; inverse = scipy.linalg.pinvh(A[-1][on][:, on].toarray())
    def cycle(b, l=0):
        if l == len(P) and direct: x = np.zeros_like(b); x[on] = inverse@b[on]; return x
        if l == len(P):
            x = cheb[0]*D[l]*b
            for o in cheb[1:]: x = x+o*D[l]*(b-A[l]@x)
            return x
        x = 1.7*D[l]*b; x = x+T[l]@cycle(T[l].T@(b-A[l]@x), l+1); return x+1.7*D[l]*(b-A[l]@x)
    u = np.zeros(nd) if u is None else u; r = f-K@u; z = cycle(r); p = z; rz = r@z; it = 0
    while it < 300 and r@r > tol*tol*(f@f):
        for _ in range(2): q = K@p; al = rz/(p@q); u = u+al*p; r = r-al*q; z = cycle(r); new = r@z; p = z+new/rz*p; rz = new
        it += 2
    return u, it
c = np.c_[ex, ey, ez]; R, C, V = [], [], []
for a in (-1, 0, 1):
    for b in (-1, 0, 1):
        for g in (-1, 0, 1):
            h = 1.5-(a*a+b*b+g*g)**.5
            if h > 0: q = c+[a, b, g]; ok = ((q >= 0) & (q < [X, Y, Z])).all(1); R.append(np.flatnonzero(ok)); C.append((q[ok, 0]*Y+q[ok, 1])*Z+q[ok, 2]); V.append(np.full(ok.sum(), h))
H = sp.csr_matrix((np.concatenate(V), (np.concatenate(R), np.concatenate(C)))); H = sp.diags(1/np.asarray(H.sum(1)).ravel())@H; col = np.asarray(H.sum(0)).ravel()
x = np.full(X*Y*Z, .3); u = None; hist = []; asym = []; t0 = time.time()
for s in range(1, steps+1):
    xf = H@x; E = emin+(1-emin)*xf**3; u, it = solve(E, u); ue = u[dof]; e = np.einsum('ij,ij->i', ue@K0, ue); dc = H.T@(3*(1-emin)*xf**2*e); G = np.maximum(dc, 0)/col; lo, hi = -60., 60.
    for _ in range(80):
        m = (lo+hi)/2; new = np.clip(x*np.sqrt(G/np.exp(m)), np.maximum(0, x-.2), np.minimum(1, x+.2)); lo, hi = (m, hi) if new.sum() > k else (lo, m)
    a = xf.reshape(X, Y, Z); hist.append([float((E*e).sum()), float(np.abs(new-x).max()), it]); asym.append([s, float(np.abs(a-a[:, :, ::-1]).max())]); x = new
json.dump({'grid': [X, Y, Z], 'padded': [PX, PY, PZ], 'levels': dims, 'coarsest': 'direct' if direct else '30 sweeps', 'precision': 'double', 'tolerance': tol, 'emin': emin, 'columns': ['c', 'change', 'cg'], 'hist': hist, 'asym': asym, 'seconds': time.time()-t0}, open(out, 'w'))
print(out, 'levels', levels, 'direct' if direct else 'sweeps', 'tol', tol, 'C1 %.4f' % hist[0][0], 'C%d %.4f' % (steps, hist[-1][0]), 'CG', sum(h[2] for h in hist), 'first step above 0.1:', next((s for s, v in asym if v > .1), None), '%.0f s' % (time.time()-t0))
