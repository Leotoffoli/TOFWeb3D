"""Item Y of PROTOCOL.md: ratios of the kernels to CUDA. Usage: python3 nucleos.py <dir of the runs>"""
import json, statistics as st, sys; from pathlib import Path
D = Path(sys.argv[1]); J = lambda f: json.loads((D/f).read_text()); W = [J(f'r{r}_webgpu.json') for r in (1, 2)]; out = {'device': W[0]['device'], 'grids': {}}
for g in ('64x32x32', '96x48x48', '128x64x64', '160x80x80'):
    C = [J(f'r{r}_cuda_{g}.json') for r in (1, 2)]; o = out['grids'][g] = {}
    med = lambda f, src: st.median(v for s in src for v in f(s))
    keys = {'product': lambda c: c['product_ms'], **{k: (lambda c, k=k: c[k]['solve_ms']) for k in ('solid', 'design')}}
    for k in keys:
        cu = med(keys[k], C); o[k] = {'cuda_ms': cu}
        for v in ('K0', 'K1', 'K2'):
            w = med((lambda s: s['grids'][g][v]['product_ms']) if k == 'product' else (lambda s: s['grids'][g][v][k]['solve_ms']), W); o[k][v] = {'ms': w, 'ratio': w/cu}
            if k != 'product': o[k][v]['iters'] = [s['grids'][g][v][k]['iters'] for s in W]; o[k][v]['fu'] = [s['grids'][g][v][k]['fu'] for s in W]
        if k != 'product': o[k]['cuda_iters'] = [c[k]['iters'] for c in C]; o[k]['cuda_c'] = [c[k]['fu'] for c in C]
    o['error'] = {v: [s['grids'][g][v]['error'] for s in W][0] for v in ('K0', 'K1', 'K2')}; o['accepted'] = {v: all(s['grids'][g][v]['error']['max'] <= 2*s['grids'][g]['K0']['error']['max'] for s in W) for v in ('K1', 'K2')}
    print(g, 'accepted', o['accepted'], *(f"\n   {k:8s} CUDA {o[k]['cuda_ms']:.4f}  "+'  '.join(f"{v} {o[k][v]['ms']:.4f} ({o[k][v]['ratio']:.3f}; {o[k][v]['ms']/o[k]['K0']['ms']:.3f} of K0)" for v in ('K0', 'K1', 'K2')) for k in keys))
(D/'summary.json').write_text(json.dumps(out, indent=1))
