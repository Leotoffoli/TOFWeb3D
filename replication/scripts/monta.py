"""Fills the article template from the records. Usage: python3 monta.py <output .tex>   (run tabela.py first)"""
import csv, glob, json, re, statistics as st, sys
from pathlib import Path
import numpy as np
A = Path(__file__).resolve().parent; H = A.parent; R = list(csv.DictReader(open(H/'pairs.csv'))); F = lambda f: json.load(open(f)); T = {}
g = lambda k: np.array([float(r[k]) for r in R if r[k] != '']); t = {(d, m): g(f'med_{m}_{d}') for d in 'DM' for m in ('full', 'site')}
rounds = {d: int(g(f'n_full_{d}').min()) for d in 'DM'}; print('voltas completas:', rounds, 'site', int(g('n_site_D').min()))
for d in 'DM':
    for m in ('full', 'site'):
        v, k = t[d, m], f'{d.lower()}_{m}'; T |= {k+'_med': '%.1f' % np.median(v), k+'_sum': f'{v.sum():,.0f}', k+'_min': '%.1f' % v.min(), k+'_max': '%.1f' % v.max(), k+'_min0': '%.0f' % v.min(), k+'_max0': '%.0f' % v.max(), k+'_med0': '%.0f' % np.median(v)}
    q = []
    for r in R:
        for m in ('full', 'site'):
            z = [F(f)['seconds'] for f in glob.glob(str(H/{'D': 'dell', 'M': 'mac'}[d]/f'[123]_{m}_thingi_{r["id"]}.json'))]
            if len(z) > 1: q.append(100*(max(z)/min(z)-1))
    T |= {f'var_{d}': '%.1f' % st.median(q) if q else '??', f'varmax_{d}': '%.1f' % max(q) if q else '??'}
    x, y, n = np.log(g(f'CG_full_{d}')), np.log(t[d, 'full']), np.log(g('n')); T |= {f'cor_n_{d}': '%.2f' % np.corrcoef(n, y)[0, 1], f'cor_nc_{d}': '%.2f' % np.corrcoef(n+x, y)[0, 1]}
    assert all(r[f'same_{m}_{d}'] == 'True' for r in R for m in ('full', 'site')), 'voltas diferentes'
u = t['D', 'full']/t['D', 'site']; T |= {'gain_min': '%.1f' % u.min(), 'gain_max': '%.1f' % u.max(), 'gain_med': '%.1f' % np.median(u), 'ratio_DM': '%.1f' % np.median(t['D', 'full']/t['M', 'full'])}
first = [(F(f)['hist'][0][5]/1e3, F(f)['seconds']) for f in glob.glob(str(H/'dell/[123]_full_*.json'))]; assert len(first) == 81; T['first_share'] = '%.0f' % (100*st.median(a/b for a, b in first)); first = [a for a, _ in first]; T |= {'first_min': '%.1f' % min(first), 'first_max': '%.1f' % max(first)}
at = lambda i, k: next(float(r[k]) for r in R if r['id'] == i); T |= {'t43149': '%.1f' % at('43149', 'med_full_D'), 't37772': '%.1f' % at('37772', 'med_full_D')}
loss = {r['id']: 100*(float(r['CXL_site_D'])/float(r['CXL_full_D'])-1) for r in R}; big = [loss[i] for i in ('39182', '39202', '39245')]; T |= {'loss_lo': '%.1f' % min(big), 'loss_hi': '%.1f' % max(big)}
vf = []
for r in R:
    a = F(H/f'dell/1_full_thingi_{r["id"]}.json'); vf.append(np.fromfile(H/f'dell/1_full_thingi_{r["id"]}.f32', '<f4').astype(float).sum()/a['nAct'])
BN = F(H/'../checks/binario.json'); gap = [100*(1-BN[r['id']+'_full']['C64']/F(H/f'dell/1_full_thingi_{r["id"]}.json')['hist'][-1][1]) for r in R]; assert len(gap) == 27; gs = [100*(1-BN[r['id']+'_site']['C64']/F(H/f'dell/1_site_thingi_{r["id"]}.json')['hist'][-1][1]) for r in R]; assert min(gap+gs) > 0 and sorted(r['id'] for r, x in zip(R, gap) if x > 7) == ['39182', '39202', '39245'] and max(zip(gap, [r['id'] for r in R]))[1] == '39202'; T |= {'gap_med': '%.1f' % st.median(gap), 'gap_max': '%.1f' % max(gap), 'gap_n5': str(sum(x < 5 for x in gap)), 'gaps_med': '%.1f' % st.median(gs), 'gaps_max': '%.1f' % max(gs)}; print('sólido x campo: mediana %.2f, de %.2f a %.2f' % (st.median(gap), min(gap), max(gap)), 'maior em', max(zip(gap, [r['id'] for r in R]))); T |= dict(zip(('cant_bc', 'cant_a', 'cant_fall'), open(H/'../cantilever/viga60.txt').read().split()))
T |= {'vf_min': '%.4f' % min(vf), 'vf_max': '%.4f' % max(vf)}
# assertions behind fixed sentences
assert (g('CG_full_D').sum(), g('CG_full_M').sum()) == (16248, 16250) and g('CG_full_D')[[r['id'] for r in R].index('43149')] == 1292
assert all(int(r[f'misses_{m}_{d}']) == 0 for r in R for m in ('full', 'site') for d in 'DM') and g('worst_full_D').max() <= 1e-3 and g('worst_full_M').max() <= 1e-3
for f in glob.glob(str(H/'dell/*_site_*.json'))+[f for f in glob.glob(str(H/'mac/*_site_thingi_*.json')) if '_x' not in Path(f).name]: assert all(h[4] <= 1e-3 for h in F(f)['hist'][-5:]) and len(F(f)['hist']) == 70, f
for f in glob.glob(str(H/'dell/[123]_*.json')): a = F(f); assert not a['hidden'] and a['charging'], f
assert '%.4f' % np.median(g('r_full_D')) == '0.9985' and '%.4f' % np.median(g('r_site_D')) == '1.0022' and len(g('r_full_D')) == 26 and sum(v < 1 for v in loss.values()) == 23 and min(loss.values()) > 0
mark = {'60222': 'd', **{i: 'a' for i in ('39202', '39179', '39245', '39247', '39182')}, **{i: 'b' for i in ('37972', '37968')}, **{i: 'c' for i in ('100035', '100037')}}
L = []
for k, r in enumerate(R):
    if k in (9, 18): L.append('\\addlinespace[2pt]')
    f = lambda q, n: '%.*f' % (n, float(r[q])) if r[q] != '' else '--'; i = r['id']
    L.append(' & '.join([i+('$^{\\rm %s}$' % mark[i] if i in mark else ''), f'{int(r["n"]):,}', '%.3f' % (int(r['box'])/1e6), f'{int(r["CG_full_D"]):,}', f'{int(r["CG_site_D"]):,}', f('med_full_D', 1), f('med_site_D', 1), f('med_full_M', 1), f('med_site_M', 1), f('XL', 4), f('r_full_D', 4), f('r_site_D', 4), f('J_full_D', 3), f('J_site_D', 3)])+' \\\\')
m = lambda q, n: '%.*f' % (n, np.median(g(q)))
L += ['\\midrule', ' & '.join(['Median', f"{np.median(g('n')):,.0f}", '%.3f' % (np.median(g('box'))/1e6), m('CG_full_D', 0), m('CG_site_D', 0)]+[m(q, 1) for q in ('med_full_D', 'med_site_D', 'med_full_M', 'med_site_M')]+[m('XL', 4), m('r_full_D', 4), m('r_site_D', 4), m('J_full_D', 3), m('J_site_D', 3)])+' \\\\']; T['TAB_PAIRS'] = '\n'.join(L)
sg = lambda v, n: ('$-$' if round(v, n) < 0 else '')+'%.*f' % (n, abs(v)); L = []
for k, i in enumerate(('100035', '138557', '39245', '43149', '100037')):
    if k: L.append('\\addlinespace[2pt]')
    for s in ('1', '30', '60', '70'):
        d = F(H/f'../precision/fields/{i}_{"site" if s == "70" else "full"}/analise.json')['steps'][s]
        L.append(' & '.join([i if s == '1' else '', s, '%.2f' % (1e3*d['logged']['relres_logged']), '%.1f' % (1e3*d['prod']['relres_true']), sg(100*d['prod']['C_rel'], 4), sg(100*d['c_logged_rel'], 4), '%.3f' % (100*d['prod']['err_energy']), '%.4f' % (100*d['sens_relL2']), sg(100*d['colddiff']['C_rel'], 4), '%.2f' % (100*d['colddirect']['C_rel'])])+' \\\\')
T['TAB_PREC'] = '\n'.join(L)
J = {tuple(l.split()[:2]): float(l.split()[2]) for f in ('judge.txt', 'judge_fat.txt') for l in open(H/f)}; L = []; P = ('100035', '138557', '39245', '43149')
W = H/'../checks'; BD = F(W/'bin_direta.json')   # file 100037: run and double-precision analysis of the panel (26 December)
for lab, m, k in (('Direct form, Eq.~\\eqref{eq:matvec}', 'direct', 'direct'), *((f'$E_{{\\min}}/E_0=10^{{-{e}}}$', f'emin1e-{e}', c) for e, c in ((3, 'eminc'), (5, 'emine'), (6, 'eming')))):
    Q = P+('100037',) if m == 'direct' else P; B = {p: F(H/f'mac/1_full_thingi_{p}.json') for p in Q}; V = {p: F((W/'direta' if p == '100037' else H/'mac')/f'1_{m}_thingi_{p}.json') for p in Q}; rg = lambda q, n: '%.*f--%.*f' % (n, min(q), n, max(q))
    cx = [BD['100037_direct']['C64']/BD['100037_full']['C64'] if p == '100037' else J['thingi_'+p, k]/J['thingi_'+p, 'fullmac'] for p in Q]
    pr = {q: st.median(F(z)['seconds'] for z in (W/'direta_tempo').glob(f'[123]_{q}_*.json')) for q in ('full', 'direct')}   # alternating rounds of the two forms
    tm = [pr['direct']/pr['full'] if p == '100037' else V[p]['seconds']/at(p, 'med_full_M') for p in Q]
    L.append(' & '.join([lab, str(len(Q)), rg([V[p]['hist'][-1][1]/B[p]['hist'][-1][1] for p in Q], 4), rg(cx, 4), rg([V[p]['cg']/B[p]['cg'] for p in Q], 2), rg(tm, 2), str(sum(V[p]['misses'] for p in Q)), f'{len(Q)}/{len(Q)}'])+' \\\\')
T['TAB_FAT'] = '\n'.join(L); T['dir_t'] = '%.2f' % (pr['direct']/pr['full']); assert '%.2f' % (F(W/'direta/1_direct_thingi_100037.json')['seconds']/at('100037', 'med_full_M')) == '2.15'
# precision on the refined grids
PR = {(q.stem.split('_x')[0], q.stem.split('_x')[1]): F(q) for q in (W/'refino').glob('*_x[23].json')}; L = []; last = ''; fr = []
for i, f in sorted(PR, key=lambda k: (('138557', '60745', '100035', '43149', '39245', '64444').index(k[0]), k[1])):
    d = PR[i, f]
    if last and last != i: L.append('\\addlinespace[2pt]')
    for s in ('1', '60'):
        v = d['steps'][s]; o = F(H/f'../precision/fields/{i}_full/analise.json')['steps'][s] if (H/f'../precision/fields/{i}_full/analise.json').exists() else None; fr.append((i, f, s, v, o))
        L.append(' & '.join([i if s == '1' and i != last else '', f if s == '1' else '', '%.3f' % (d['nAct']/1e6) if s == '1' else '', s, '%.2f' % (1e3*v['relres_logged']), '%.1f' % (1e3*v['prod']['relres_true']), sg(100*v['prod']['C_rel'], 4), '%.2f' % (100*v['colddirect']['C_rel'])])+' \\\\')
    last = i
L9 = []
for l in L: # the same table with the error of the filtered compliance (round 7)
    if '&' not in l: L9.append(l); continue
    k = len([q for q in L9 if '&' in q]); v = fr[k][3]; c = l.split(' & '); c.insert(-1, sg(100*v['c_logged_rel'], 4)); L9.append(' & '.join(c))
T['TAB_PREF9'] = '\n'.join(L9)
T |= {'TAB_PREF': '\n'.join(L), 'pref_nmax': '%.1f' % (max(d['nAct'] for d in PR.values())/1e6)}
x = [100*abs(v['prod']['C_rel']) for *_, v, _ in fr]; c = [100*abs(v['colddiff']['C_rel']) for *_, v, _ in fr]; q = [100*v['colddirect']['C_rel'] for *_, v, _ in fr]; w = [v['prod']['relres_true'] for *_, v, _ in fr]; rr = [v['prod']['relres_true']/v['relres_logged'] for *_, v, _ in fr]
print('refinadas: %d campos | corrida max %.4f%% | C_opt max %.4f%% | partida do zero max %.5f%% | direta %.2f a %.2f%% | residuo verdadeiro %.4f a %.4f, razao %.1f a %.1f | sens max %.4f%% | res64 max %.1e' % (len(fr), max(x), max(100*abs(v['c_logged_rel']) for *_, v, _ in fr), max(c), min(q), max(q), min(w), max(w), min(rr), max(rr), max(100*v['sens_relL2'] for *_, v, _ in fr), max(v['relres64'] for *_, v, _ in fr)))
for i, f, s, v, o in fr: print(' ', i, f, s, 'direta %.2f%%' % (100*v['colddirect']['C_rel']), 'original %.2f%%, razao %.2f' % (100*o['colddirect']['C_rel'], v['colddirect']['C_rel']/o['colddirect']['C_rel']) if o else '')
gr = [v['colddirect']['C_rel']/o['colddirect']['C_rel'] for i, f, s, v, o in fr if o and f == '2']; up = lambda v, n: '%.*f' % (n, np.ceil(v*10**n-1e-9)/10**n); T |= {
 'PREF_TEXT': rf"""On eight refined grids of up to {T['pref_nmax']} million active voxels, the compliance of the run stayed within {up(max(x), 2)}\% of the double-precision value and the filtered compliance within @@pref_copt@@\%, although the true residual reached {max(w):.2f} and was {min(rr):.1f} to {max(rr):.0f} times the recorded one. On the same fields the direct form overestimated the compliance by {min(q):.2f} to {max(q):.0f}\%.

The error of the direct form grew as the voxels became smaller. In the four files present in both studies, halving the voxel size multiplied its error by {min(gr):.1f} to {max(gr):.1f}.""",
 'CONC_PREF': rf"""On eight refined grids of up to {T['pref_nmax']} million active voxels, the compliance stayed within {up(max(x), 2)}\% and the filtered compliance within @@pref_copt@@\%.""", 'pref_fac': '%.0f' % max(rr), 'pref_dmax': '%.0f' % max(q)}
assert len(gr) == 8 or len(PR) < 8
# slopes of the fits of Fig. 5c, loss of stiffness of the direct form under refinement
for d in 'DM': T['slope_'+d] = '%.2f' % np.polyfit(np.log(g(f'CG_full_{d}')*g('n')), np.log(t[d, 'full']), 1)[0]
x1 = lambda e: e/(1+e); sf = [x1(v['colddirect']['C_rel'])/x1(o['colddirect']['C_rel']) for i, f, s, v, o in fr if o and f == '2']; T |= {'sf_min': '%.1f' % min(sf), 'sf_max': '%.1f' % max(sf)}; T['pref_copt'] = up(max(100*abs(v['c_logged_rel']) for *_, v, _ in fr), 2)
# comparisons with the reference (26 files)
rf, rs = g('r_full_D'), g('r_site_D'); T |= {'rf_min': '%.4f' % rf.min(), 'rf_max': '%.4f' % rf.max(), 'rf_in': str((abs(rf-1) <= .01).sum()), 'rs_in': str((abs(rs-1) <= .01).sum()), 'rs_min': '%.4f' % rs.min(), 'rs_max': '%.4f' % rs.max(), 'rs_med': '%.4f' % np.median(rs), 'jf_med': '%.3f' % np.median(g('J_full_D')), 'js_med': '%.3f' % np.median(g('J_site_D')), 'gall_J': '%.3f' % at('43149', 'J_full_D')}
assert sorted(r['id'] for r in R if r['XL'] and abs(float(r['r_full_D'])-1) > .01) == ['39182', '39202', '39245'] and sorted(r['id'] for r in R if r['XL'] and float(r['J_full_D']) < .8) == ['39182', '39202', '39245', '39247']
assert '%.1f' % (100*abs(at('39247', 'r_full_D')-1)) == '0.2' and '%.3f' % at('39247', 'J_full_D') == '0.781' and '%.1f' % (100*(1-at('39202', 'r_full_D'))) == '3.7'
# runs continued to 200 design steps, floor of the residual in 32 bits
Z = F(W/'p200/resume.json'); V = [w for w in Z if w['id'] != '60222']; c = [abs(w['c']) for w in Z]; assert len(Z) == 27 and all(w['misses'] == 0 for w in Z), len(Z)
T |= {'p2_c': up(max(c), 2), 'p2_cmed': '%.2f' % st.median(c), 'p2_J': '%.3f' % (np.floor(1000*min(w['J'] for w in Z))/1000), 'p2_Jmed': '%.3f' % st.median(w['J'] for w in Z), 'p2_dx0': '%.3f' % min(w['dx200'] for w in Z), 'p2_dx1': '%.3f' % max(w['dx200'] for w in Z), 'p2_j60': '%.3f' % st.median(w['J60'] for w in V), 'p2_j200': '%.3f' % st.median(w['J200'] for w in V), 'p2_in': str(sum(abs(w['r200']-1) <= .01 for w in V)), 'p2_r': '%.4f' % st.median(w['r200'] for w in V)}
q = F(W/'piso32.json')['fields']; v = [w['stored'] for w in q.values()]; assert len(q) == 20; T |= {'ps_min': '%.2f' % (1e3*min(v)), 'ps_max': '%.0f' % (1e3*max(v)), 'ps_n': str(sum(x > 1e-3 for x in v)), 'ps_s0': '%.0f' % (100*min(w['stored']/w['run'] for w in q.values())), 'ps_s1': '%.0f' % (100*max(w['stored']/w['run'] for w in q.values()))}
json.dump({k: v for k, v in T.items() if not k.startswith('TAB')}, open(A/'faixa.json', 'w'))
if (A/'extra.json').exists(): T |= F(A/'extra.json')
s = open(A/'main.tpl.tex').read(); s = re.sub('@@(\\w+)@@', lambda k: T[k[1]] if '@@' in T.get(k[1], '') else k[0], s); miss = sorted({k for k in re.findall('@@(\\w+)@@', s) if k not in T}); s = re.sub('@@(\\w+)@@', lambda k: T.get(k[1], '\\textbf{[PENDENTE: %s]}' % k[1].replace('_', ' ')+(' \\\\' if k[1].startswith('TAB') else '')), s)
open(sys.argv[1], 'w').write(s); print('pendentes:', miss); print({k: v for k, v in T.items() if not k.startswith('TAB')})
