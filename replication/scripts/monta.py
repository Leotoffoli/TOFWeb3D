"""Fills the article template from the records. Usage: python3 monta.py <output .tex>   (run tabela.py first)"""
import csv, glob, json, re, statistics as st, sys
from pathlib import Path
import numpy as np
A = Path(__file__).resolve().parent; H = A.parent; R = list(csv.DictReader(open(H/'pairs.csv'))); F = lambda f: json.load(open(f)); T = {}
g = lambda k: np.array([float(r[k]) for r in R]); t = {(d, m): g(f'med_{m}_{d}') for d in 'DM' for m in ('full', 'site')}
rounds = {d: int(g(f'n_full_{d}').min()) for d in 'DM'}; print('voltas completas:', rounds, 'site', int(g('n_site_D').min()))
for d in 'DM':
    for m in ('full', 'site'):
        v, k = t[d, m], f'{d.lower()}_{m}'; T |= {k+'_med': '%.1f' % np.median(v), k+'_sum': f'{v.sum():,.0f}', k+'_min': '%.1f' % v.min(), k+'_max': '%.1f' % v.max(), k+'_min0': '%.0f' % v.min(), k+'_max0': '%.0f' % v.max()}
    q = []
    for r in R:
        for m in ('full', 'site'):
            z = [F(f)['seconds'] for f in glob.glob(str(H/{'D': 'dell', 'M': 'mac'}[d]/f'[123]_{m}_thingi_{r["id"]}.json'))]
            if len(z) > 1: q.append(100*(max(z)/min(z)-1))
    T |= {f'var_{d}': '%.1f' % st.median(q) if q else '??', f'varmax_{d}': '%.0f' % max(q) if q else '??'}
    x, y, n = np.log(g(f'CG_full_{d}')), np.log(t[d, 'full']), np.log(g('n')); T |= {f'cor_n_{d}': '%.2f' % np.corrcoef(n, y)[0, 1], f'cor_nc_{d}': '%.2f' % np.corrcoef(n+x, y)[0, 1]}
    assert all(r[f'same_{m}_{d}'] == 'True' for r in R for m in ('full', 'site')), 'voltas diferentes'
u = t['D', 'full']/t['D', 'site']; T |= {'gain_min': '%.1f' % u.min(), 'gain_max': '%.1f' % u.max(), 'gain_med': '%.1f' % np.median(u), 'ratio_DM': '%.1f' % np.median(t['D', 'full']/t['M', 'full'])}
first = [F(f)['hist'][0][5]/1e3 for f in glob.glob(str(H/'dell/1_full_*.json'))]; T |= {'first_min': '%.1f' % min(first), 'first_max': '%.1f' % max(first)}
at = lambda i, k: next(float(r[k]) for r in R if r['id'] == i); T |= {'t43149': '%.1f' % at('43149', 'med_full_D'), 't37772': '%.1f' % at('37772', 'med_full_D')}
loss = {r['id']: 100*(float(r['CXL_site_D'])/float(r['CXL_full_D'])-1) for r in R}; big = [loss[i] for i in ('39182', '39202', '39245')]; T |= {'loss_lo': '%.1f' % min(big), 'loss_hi': '%.1f' % max(big)}
vf = []
for r in R:
    a = F(H/f'dell/1_full_thingi_{r["id"]}.json'); vf.append(np.fromfile(H/f'dell/1_full_thingi_{r["id"]}.f32', '<f4').astype(float).sum()/a['nAct'])
T |= {'vf_min': '%.4f' % min(vf), 'vf_max': '%.4f' % max(vf)}
# assertions behind fixed sentences
assert (g('CG_full_D').sum(), g('CG_full_M').sum()) == (16248, 16250) and g('CG_full_D')[[r['id'] for r in R].index('43149')] == 1292
assert all(int(r[f'misses_{m}_{d}']) == 0 for r in R for m in ('full', 'site') for d in 'DM') and g('worst_full_D').max() <= 1e-3 and g('worst_full_M').max() <= 1e-3
for f in glob.glob(str(H/'dell/*_site_*.json'))+[f for f in glob.glob(str(H/'mac/*_site_thingi_*.json')) if '_x' not in Path(f).name]: assert all(h[4] <= 1e-3 for h in F(f)['hist'][-5:]) and len(F(f)['hist']) == 70, f
for f in glob.glob(str(H/'dell/[123]_*.json')): a = F(f); assert not a['hidden'] and a['charging'], f
assert '%.4f' % np.median(g('r_full_D')) == '0.9985' and '%.4f' % np.median(g('r_site_D')) == '1.0020' and sum(v < 1 for v in loss.values()) == 23 and min(loss.values()) > 0
mark = {**{i: 'a' for i in ('39202', '39179', '39245', '39247', '39182')}, **{i: 'b' for i in ('37972', '37968')}, **{i: 'c' for i in ('100035', '100037')}}
L = []
for k, r in enumerate(R):
    if k in (9, 18): L.append('\\addlinespace[2pt]')
    f = lambda q, n: '%.*f' % (n, float(r[q])); i = r['id']
    L.append(' & '.join([i+('$^{\\rm %s}$' % mark[i] if i in mark else ''), r['n'], '%.3f' % (int(r['box'])/1e6), r['CG_full_D'], r['CG_site_D'], f('med_full_D', 1), f('med_site_D', 1), f('med_full_M', 1), f('med_site_M', 1), f('XL', 4), f('r_full_D', 4), f('r_site_D', 4), f('J_full_D', 3), f('J_site_D', 3)])+' \\\\')
m = lambda q, n: '%.*f' % (n, np.median(g(q)))
L += ['\\midrule', ' & '.join(['Median', m('n', 0), '%.3f' % (np.median(g('box'))/1e6), m('CG_full_D', 0), m('CG_site_D', 0)]+[m(q, 1) for q in ('med_full_D', 'med_site_D', 'med_full_M', 'med_site_M')]+[m('XL', 4), m('r_full_D', 4), m('r_site_D', 4), m('J_full_D', 3), m('J_site_D', 3)])+' \\\\']; T['TAB_PAIRS'] = '\n'.join(L)
sg = lambda v, n: ('$-$' if round(v, n) < 0 else '')+'%.*f' % (n, abs(v)); L = []
for k, i in enumerate(('100035', '138557', '39245', '43149', '100037')):
    if k: L.append('\\addlinespace[2pt]')
    for s in ('1', '30', '60', '70'):
        d = F(H/f'../precisao/{i}_{"site" if s == "70" else "full"}/analise.json')['steps'][s]
        L.append(' & '.join([i if s == '1' else '', s, '%.2f' % (1e3*d['logged']['relres_logged']), '%.1f' % (1e3*d['prod']['relres_true']), sg(100*d['prod']['C_rel'], 4), sg(100*d['c_logged_rel'], 4), '%.3f' % (100*d['prod']['err_energy']), '%.4f' % (100*d['sens_relL2']), sg(100*d['colddiff']['C_rel'], 4), '%.2f' % (100*d['colddirect']['C_rel'])])+' \\\\')
T['TAB_PREC'] = '\n'.join(L)
J = {tuple(l.split()[:2]): float(l.split()[2]) for f in ('judge.txt', 'judge_fat.txt') for l in open(H/f)}; L = []; P = ('100035', '138557', '39245', '43149')
for lab, m, k in (('Direct form, Eq.~\\eqref{eq:matvec}', 'direct', 'direct'), *((f'$E_{{\\min}}/E_0=10^{{-{e}}}$', f'emin1e-{e}', c) for e, c in ((3, 'eminc'), (5, 'emine'), (6, 'eming')))):
    B = {p: F(H/f'mac/1_full_thingi_{p}.json') for p in P}; V = {p: F(H/f'mac/1_{m}_thingi_{p}.json') for p in P}; rg = lambda q, n: '%.*f--%.*f' % (n, min(q), n, max(q))
    L.append(' & '.join([lab, rg([V[p]['hist'][-1][1]/B[p]['hist'][-1][1] for p in P], 4), rg([J['thingi_'+p, k]/J['thingi_'+p, 'fullmac'] for p in P], 4), rg([V[p]['cg']/B[p]['cg'] for p in P], 2), rg([V[p]['seconds']/at(p, 'med_full_M') for p in P], 2), str(sum(V[p]['misses'] for p in P)), '4/4'])+' \\\\')
T['TAB_FAT'] = '\n'.join(L)
if (A/'extra.json').exists(): T |= F(A/'extra.json')
s = open(A/'main.tpl.tex').read(); miss = sorted({k for k in re.findall('@@(\\w+)@@', s) if k not in T}); s = re.sub('@@(\\w+)@@', lambda k: T.get(k[1], '\\textbf{[PENDENTE: %s]}' % k[1].replace('_', ' ')+(' \\\\' if k[1].startswith('TAB') else '')), s)
open(sys.argv[1], 'w').write(s); print('pendentes:', miss); print({k: v for k, v in T.items() if not k.startswith('TAB')})
