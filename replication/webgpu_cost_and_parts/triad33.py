# Items R1 (Taichi, CUDA) and R2 (TOF3D, parts of one iteration) of PROTOCOL.md. Usage: python triad33.py <tof3d dir> <dir with E_*.f32> <out.json> [triad|parts]
import sys, os, json, time, math, datetime; sys.path.insert(0, sys.argv[1]); os.environ.setdefault('TI_LOG_LEVEL', 'warn')
import numpy as np, scipy, taichi as ti, tof3d_core as C
assert (sys.version_info[:2], np.__version__, scipy.__version__, ti.__version__) == ((3, 12), '2.3.5', '1.16.3', (1, 7, 4)), 'not the published environment'
C.init('cuda', mem_gb=1.0); md = lambda v: sorted(v)[len(v) // 2]; R = {'when': datetime.datetime.now().astimezone().isoformat(timespec='seconds')}
if sys.argv[4] == 'triad':
    R['n'] = {}
    @ti.kernel
    def triad(a: ti.template(), b: ti.template(), c: ti.template(), s: ti.f32):
        for i in a: a[i] = b[i] + s * c[i]
    for n in (3188646, 50000000):
        a, b, c = (ti.field(ti.f32, shape=n) for _ in range(3)); v = (np.arange(n) % 97 / 97).astype(np.float32); b.from_numpy(v); c.from_numpy(v); t = []
        for r in range(11):
            ti.sync(); t0 = time.perf_counter()
            for _ in range(200): triad(a, b, c, 3.0)
            ti.sync(); t.append((time.perf_counter() - t0) / 200 * 1e3)
        t = t[1:]; R['n'][n] = {'ms': t, 'last': float(a[n - 1]), 'expected': 4 * ((n - 1) % 97) / 97}; print('CUDA', n, '%.4f ms %.0f GB/s' % (md(t), 12 * n / md(t) / 1e6), R['n'][n]['last'], R['n'][n]['expected'], flush=True)
else:
    import tof3d_mg as M; nx, ny, nz = 160, 80, 80; fe = C.FE(nx, ny, nz); free = np.ones((nx + 1, ny + 1, nz + 1, 3)); free[0] = 0; fe.set_bc(free); b = np.zeros_like(free); b[nx, :, :, 2] = -1 / ((ny + 1) * (nz + 1)); fe.b.from_numpy(b.astype(C.NPR)); mg = M.MG(fe)
    fe.set_E(np.fromfile(f'{sys.argv[2]}/E_160x80x80.f32', np.float32).reshape(nx, ny, nz)); mg.setup(); T, N = {}, {}
    def lap(key, f, *a, **k):
        t = time.perf_counter(); y = f(*a, **k); ti.sync(); T[key] = T.get(key, 0) + time.perf_counter() - t; N[key] = N.get(key, 0) + 1; return y
    def cyc(l=0):   # MG.vcycle with a synchronization after each part
        z = 'fine' if l == 0 else 'level %d' % l
        if l == mg.L - 1:
            rhs = lap('coarsest: to processor', lambda: mg.r[l].to_numpy().astype(np.float64).reshape(-1)); sol = lap('coarsest: solution', M.sla.cho_solve, mg.chol, rhs, check_finite=False); lap('coarsest: to card', lambda: mg.e[l].from_numpy(sol.reshape(mg.e[l].shape + (3,)).astype(C.NPR))); return
        r, e, t, D = mg._level(l)
        for s in range(mg.nu):
            if s == 0: lap(z + ' smoother', mg.smooth_first, D, r, e)
            else: lap(z + ' product', mg.apply, l, e, t); lap(z + ' smoother', mg.smooth, D, r, t, e)
        lap(z + ' product', mg.apply, l, e, t); lap(z + ' smoother', mg.residual_inplace, r, t); lap('transfer from ' + z, mg.restrict, t, mg.r[l + 1]); cyc(l + 1); lap('transfer from ' + z, mg.prolong, mg.e[l + 1], e, 1 if l == 0 else 2)
        for _ in range(mg.nu): lap(z + ' product', mg.apply, l, e, t); lap(z + ' smoother', mg.smooth, D, r, t, e)
    def solve(prof):
        v = cyc if prof else mg.vcycle; L = lap if prof else (lambda k, f, *a: f(*a)); fe.xs.fill(0.0); fe._x_to_d(); fe._apply_K(); mg._start(); ff = float(mg.s_ff[None]); v(); mg._rz(); rz = float(mg.s_a[None]); mg._dir(0.0); it = 0
        while it < 1000:
            L('fine product', fe._apply_K); L('inner products and vectors', fe._cg_dq); dq = L('reading scalars', lambda: float(fe.s_dq[None])); L('inner products and vectors', mg._update, rz / dq); it += 1; rel = math.sqrt(max(L('reading scalars', lambda: float(mg.s_b[None])), 0) / ff)
            if rel <= 1e-3: break
            v(); L('inner products and vectors', mg._rz); n = L('reading scalars', lambda: float(mg.s_a[None])); L('inner products and vectors', mg._dir, n / rz); rz = n
        return it
    solve(False); plain = []
    for _ in range(10): ti.sync(); t = time.perf_counter(); it = solve(False); ti.sync(); plain.append((time.perf_counter() - t) * 1e3)
    solve(True); T.clear(); N.clear(); prof = []
    for _ in range(10): ti.sync(); t = time.perf_counter(); solve(True); ti.sync(); prof.append((time.perf_counter() - t) * 1e3)
    R.update(levels=mg.L, iterations=it, plain_ms=plain, profiled_ms=prof, per_iteration_ms={k: v / 10 / it * 1e3 for k, v in T.items()}, calls_per_iteration={k: v / 10 / it for k, v in N.items()})
    print('iterations', it, 'solve %.1f ms, with synchronizations %.1f ms, per iteration %.2f' % (md(plain), md(prof), md(plain) / it)); [print('%-32s %8.3f ms %6.2f calls' % (k, v, R['calls_per_iteration'][k])) for k, v in sorted(R['per_iteration_ms'].items(), key=lambda q: -q[1])]
json.dump(R, open(sys.argv[3], 'w'))
