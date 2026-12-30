# Item C of PROTOCOL.md, TOF3D (Taichi, CUDA). Usage: python3 cuda32.py <tof3d dir> <dir with E_*.f32> <grid like 64x32x32>
import sys, time, json, math, datetime, os; sys.path.insert(0, sys.argv[1]); os.environ.setdefault('TI_LOG_LEVEL', 'warn')
import numpy as np, taichi as ti, tof3d_core as C
C.init('cuda', mem_gb=float(os.environ.get('MEM', '1.0'))); import tof3d_mg as M
D, g = sys.argv[2:4]; nx, ny, nz = map(int, g.split('x')); md = lambda v: sorted(v)[len(v) // 2]
fe = C.FE(nx, ny, nz); free = np.ones((nx + 1, ny + 1, nz + 1, 3)); free[0] = 0; fe.set_bc(free); b = np.zeros_like(free); b[nx, :, :, 2] = -1 / ((ny + 1) * (nz + 1)); fe.b.from_numpy(b.astype(C.NPR))
one = np.ones((nx, ny, nz), np.float32); des = np.fromfile(f'{D}/E_{g}.f32', np.float32).reshape(nx, ny, nz); mg = M.MG(fe); R = {'grid': g, 'taichi': ti.__version__, 'levels': mg.L, 'when': datetime.datetime.now().astimezone().isoformat(timespec='seconds')}
fe.set_E(one); mg.setup(); fe.xs.copy_from(fe.b); fe._x_to_d(); P = []
for q in range(11):
    ti.sync(); t = time.perf_counter()
    for _ in range(200): fe._apply_K()
    ti.sync(); P.append((time.perf_counter() - t) / 200 * 1e3)
R['product_ms'] = P[1:]
def solve(tol=1e-3, maxit=1000):   # the loop of MG.solve, without the copies of the load and of the solution between processor and card
    fe.xs.fill(0.0); fe._x_to_d(); fe._apply_K(); mg._start(); ff = float(mg.s_ff[None]); rel = math.sqrt(float(mg.s_b[None]) / ff); it = 0; mg.vcycle(); mg._rz(); rz = float(mg.s_a[None]); mg._dir(0.0)
    while it < maxit:
        fe._apply_K(); fe._cg_dq(); dq = float(fe.s_dq[None]); mg._update(rz / dq if dq else 0.0); it += 1; rel = math.sqrt(max(float(mg.s_b[None]), 0.0) / ff)
        if rel <= tol: break
        mg.vcycle(); mg._rz(); n = float(mg.s_a[None]); mg._dir(n / rz if rz else 0.0); rz = n
    return it, rel
for name, E in (('solid', one), ('design', des)):
    fe.set_E(E); S = R[name] = {'setup_ms': [], 'solve_ms': []}
    for q in range(11):
        ti.sync(); t = time.perf_counter(); mg.setup(); ti.sync(); s = time.perf_counter() - t; t = time.perf_counter(); it, rel = solve(); ti.sync(); e = time.perf_counter() - t
        if q: S['setup_ms'].append(s * 1e3); S['solve_ms'].append(e * 1e3)
    S.update(iters=it, relres=rel, fu=float((fe.xs.to_numpy().astype(np.float64) * b).sum()))
print(g, 'niveis', mg.L, 'produto %.4f ms |' % md(R['product_ms']), *[f"{n}: montagem {md(R[n]['setup_ms']):.1f} solucao {md(R[n]['solve_ms']):.1f} ms {R[n]['iters']} it {R[n]['fu']:.5f} |" for n in ('solid', 'design')], flush=True)
json.dump(R, open(f'{D}/cuda_{g}.json', 'w'))
