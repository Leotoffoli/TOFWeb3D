# Item J of PROTOCOL.md: summary of the two rounds. Usage: python3 cuda32j.py <dir with r1_*.json, r2_*.json>
import json, sys, statistics as st
D = sys.argv[1]; G = ['64x32x32', '96x48x48', '128x64x64', '160x80x80']; J = lambda p: json.load(open(f'{D}/{p}.json')); md = st.median; out = {'grids': {}}
c = {g: [J(f'r{r}_cuda_{g}') for r in (1, 2)] for g in G}; w = [J(f'r{r}_webgpu')['grids'] for r in (1, 2)]
out['environment'] = {k: c[G[0]][0][k] for k in ('python', 'numpy', 'scipy', 'taichi')}; full, cg, prod = [], [], []
for g in G:
    R = out['grids'][g] = {'coarse_dof': c[g][0]['coarse_dof'], 'product_ms': [md(sum((x['product_ms'] for x in c[g]), [])), md(sum((x[g]['product_ms'] for x in w), []))]}; R['product_ratio'] = R['product_ms'][1] / R['product_ms'][0]; prod.append(R['product_ratio'])
    for n in ('solid', 'design'):
        q = lambda k: [md(sum((x[n][k] for x in c[g]), [])), md(sum((x[g][n][k] for x in w), []))]
        S = R[n] = {'setup_ms': q('setup_ms'), 'solve_ms': q('solve_ms'), 'iters': [c[g][0][n]['iters'], w[0][g][n]['iters']], 'relres': [c[g][0][n]['relres'], w[0][g][n]['relres']], 'fu': [c[g][0][n]['fu'], w[0][g][n]['fu']]}
        S['ratio_complete'] = (S['setup_ms'][1] + S['solve_ms'][1]) / (S['setup_ms'][0] + S['solve_ms'][0]); S['ratio_cg'] = S['solve_ms'][1] / S['solve_ms'][0]; full.append(S['ratio_complete']); cg.append(S['ratio_cg'])
        S['range_setup_cuda'] = [min(sum((x[n]['setup_ms'] for x in c[g]), [])), max(sum((x[n]['setup_ms'] for x in c[g]), []))]
        S['coarse_share'] = md(sum((x[n]['coarse_ms'] for x in c[g]), [])) / md(sum((x[n]['pass_ms'] for x in c[g]), [])); S['fu_rel'] = abs(S['fu'][1] / S['fu'][0] - 1)
        print(f"{g:10s} {n:6s} build {S['setup_ms'][0]:6.1f} {S['setup_ms'][1]:5.1f}  cg {S['solve_ms'][0]:6.1f} {S['solve_ms'][1]:6.1f}  it {S['iters']}  complete {S['ratio_complete']:.2f}  cg only {S['ratio_cg']:.2f}  coarse {100 * S['coarse_share']:.0f}%  fu {S['fu_rel']:.1e}  build range {S['range_setup_cuda'][0]:.0f}-{S['range_setup_cuda'][1]:.0f}")
out['summary'] = {'product': [min(prod), max(prod)], 'complete': [min(full), max(full)], 'cg': [min(cg), max(cg)], 'cuda_faster_complete': sum(r > 1 for r in full), 'cuda_faster_cg': sum(r > 1 for r in cg)}
print(out['environment']); print(out['summary']); json.dump(out, open(f'{D}/summary.json', 'w'), indent=1)
