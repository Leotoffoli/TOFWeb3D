# Numbers of the texts of round 8, from existing records and from items A and B of PROTOCOL.md. Usage: python3 numeros30.py -> numeros30.json, numeros30.txt
import csv, json, math, statistics as st, numpy as np; from pathlib import Path
H = Path(__file__).resolve().parent; O = H.parent; J = lambda f: json.load(open(H/f)); N = {}; note = []
up = lambda v, d: f'{math.ceil(v*10**d-1e-9)/10**d:.{d}f}'; ids = [r['id'] for r in csv.DictReader(open(O/'pairs.csv'))]; P = {r['id']: r for r in csv.DictReader(open(O/'pairs.csv'))}
# A. grey layer
c = J('cinza30.json'); assert len(c) == 27; a, b = ([100*v[k] for v in c.values()] for k in ('inner', 'inner_voxels')); t = [100*v['touch'] for v in c.values()]; assert st.median(a) > 75 and st.median(t) > 75
N['z_grey'] = '%.0f' % st.median(a); N['z_greymin'] = '%.0f' % min(a); N['z_greyvox'] = '%.0f' % st.median(b); note.append(f'grey, all faces {st.median(t):.1f} ({min(t):.1f} to {max(t):.1f}); faces inside the domain {st.median(a):.1f} ({min(a):.1f} to {max(a):.1f}) in {st.median(b):.1f} of the voxels')
# B and C. bell crank: finer grids, smoothed surface
s = J('../verification/superficie.json'); e = J('superficie30.json'); mesh, surf, both = {}, {}, {}
for w in ('two', 'single'):
    C1 = s[f'{w}_voxels_1']['C64']
    for m in (2, 3):
        v, q = s[f'{w}_voxels_{m}']['C64'], s[f'{w}_stl_{m}']['C64']; assert abs(e[f'{w}_{m}']['C64']/v-1) < 1e-9; mesh[w, m], surf[w, m], both[w, m] = 100*(m*v/C1-1), 100*(q/v-1), 100*(m*q/C1-1)
N['z_m2'] = f'{mesh["two", 2]:.1f}'; N['z_m3'] = f'{min(mesh["two", 3], mesh["single", 3]):.1f} and {max(mesh["two", 3], mesh["single", 3]):.1f}'; assert f'{mesh["single", 2]:.1f}' == N['z_m2']
N['z_meshlo'], N['z_meshhi'] = f'{min(mesh.values()):.1f}', f'{max(mesh.values()):.1f}'; N['z_surflo'], N['z_surfhi'] = f'{-max(surf.values()):.1f}', f'{-min(surf.values()):.1f}'; N['z_both'] = up(max(abs(x) for x in both.values()), 2); note.append(f'mesh {mesh} surface {surf} both {both}')
r = [100*e[k]['removed'] for k in e]; ad = [100*e[k]['added'] for k in e]; en = [100*e[k]['energy_removed'] for k in e]; assert max(en) < min(r); N['z_rem'] = f'{min(r):.1f} to {max(r):.1f}'; N['z_add'] = f'{min(ad):.1f} to {max(ad):.1f}'; N['z_enrem'] = f'{min(en):.1f} to {max(en):.1f}'
# C. sign of the gap without penalization
B = J('../checks/binario.json'); al = {**J('../verification/teste_dell.json'), **J('../verification/dell5.json')}; v = J('../check/viga_p1.json'); L = []; pos = 0; sg = lambda x, d=1: ('$-$' if round(x, d) < 0 else '')+f'{abs(x):.{d}f}'
G = {m: [(100*(1-B[k]['C64']/z['C64']), 100*(1-B[k]['C64']/z['p1']['C64'])) for k, z in al.items() if k.endswith(m)] for m in ('full', 'site')}; K = [(-z['solid_vs_p3'], 100*(1-z['solid']/z['p1'])) for z in v.values()]; assert (len(G['full']), len(G['site']), len(K)) == (27, 27, 13)
for name, S in (('27 files, single grid', G['full']), ('27 files, two grids', G['site']), ('Cantilevers', K)):
    p, q = [x[0] for x in S], [x[1] for x in S]; assert min(p) > -1e-9; far = max(q, key=abs); L.append(f'{name} & {len(S)} & {st.median(p):.1f} & {max(p):.1f} & {sg(st.median(q))} & {sg(far)} \\\\'); note.append(f'{name}: p3 {min(p):.3f} to {max(p):.3f}, p1 {min(q):.3f} to {max(q):.3f}, positive {sum(x > 0 for x in q)}')
N['z_solid'] = '\n'.join(L); assert max(x[1] for x in G['full']+G['site']+K) < .02 and max(x[1] for x in K) < 0
# C. failures of the check and the criterion that exposed them; accepted values
g = {k: J(f'../check/{k}.json') for k in ('dell', 'refined', 'nv', 'binary', 'chrome', 'dell_chrome', 'stopped', 'beams', 'loose', 'alldirect', 'directbeams')}; S = [(k, i, m, z['ref']['C'], q['check']) for k, d in g.items() for i, z in d.items() for m, q in z['sol'].items()]; assert len(S) == 406
F = [(i, x) for *_, i, _, C, x in S if not x['holds']]; third = [i for i, x in F if x['compliance'] > x['high']]; tol = [i for i, x in F if not x['met']]; assert len(F) == 4 and third == ['loose_1e-8'] and sorted(tol) == ['beam_320', 'beam_480', 'beam_640']; note.append('exposed by the third bound '+str(third)+', by the tolerance '+str(tol))
rat = [(x['compliance']-x['second'])/(x['second']-x['first']) for *_, C, x in S if x['holds'] and x['second']-x['first'] > 1e-11*C]; note.append(f'second gain over first gain, accepted solutions: largest {max(rat):.3f}')
D = [(100*(x['reported']/C-1), k, i) for k, i, m, C, x in S if m == 'direct' and k == 'dell']; note.append(f'direct form, final fields of the main set at the original resolution: {max(D)}')
P5 = [(100*json.load(open(O/f'precision/{i}_{"site" if t == "70" else "full"}_analise.json'))['steps'][t]['colddirect']['C_rel'], i, t) for i in ('100035', '138557', '39245', '43149', '100037') for t in ('60', '70')]; R6 = [(100*json.load(open(f))['steps']['60']['colddirect']['C_rel'], f.stem) for f in (O/'checks/refined').glob('*_x[23].json')]; assert len(R6) == 8
N['z_dfin'] = f'{max(max(P5)[0], max(D)[0]):.1f}'; N['z_dref'] = f'{max(R6)[0]:.0f}'; note.append(f'direct form on final fields: {max(P5)} and refined {max(R6)}')
sp = [-100*(x['reported']/C-1) for k, i, m, C, x in S if k == 'stopped' and m == 'stop2']; bm = [-100*(x['compliance']/C-1) for k, i, m, C, x in S if k == 'directbeams' and not x['holds']]; N['z_stop'] = f'{min(sp):.0f} to {max(sp):.0f}'; N['z_dbeam'] = f'{min(bm):.0f} to {max(bm):.0f}'
# C. TOP3D_XL with its square root protected
Q = J('../top3dxl/solidos_guard.json'); X = J('../top3dxl/solidos_xl.json'); gd = {i: Q[i]['J']['own32-ref'] for i in ('39202', '150242', '100037', '60745')}; un = {i: float(P[i]['J_full_D']) for i in gd}; note.append(f'overlap with TOP3D_XL protected {gd}, as published {un}'); assert all(gd[i] < un[i]+5e-4 for i in gd)
N['z_g39202'] = f"{gd['39202']:.3f}"; N['z_gmax'] = up(max(gd[i]-un[i] for i in gd), 3); ng = J('../top3dxl/negativos.json'); N['z_stops'] = str(sorted(ng[f'obs_{i}']['steps'] for i in ng['obs_39202'] and ('39202', '100037', '150242', '60222'))); note.append('steps of the runs with added output '+str({k: v['steps'] for k, v in ng.items() if k.startswith('obs')}))
alJ = sorted(gd.get(i, float(P[i]['J_full_D'])) for i in ids if i != '60222'); note.append(f'median overlap with the four protected designs {st.median(alJ):.4f}')
# C. design change
h = lambda i, m: json.load(open(O/f'series/dell/1_{m}_thingi_{i}.json'))['hist']; two = [h(i, 'site')[-1][2] for i in ids]; full = [h(i, 'full')[-1][2] for i in ids]; d2 = [json.load(open(O/f'checks/steps200/{i}.json'))['hist'][199][1] for i in ids]; N['z_dx200'] = str(sum(x > .05 for x in d2)); N['z_dx60'] = str(sum(x > .05 for x in full)); assert min(two) > .05; note.append(f'change above 0.05: two-grid {sum(x > .05 for x in two)}, step 60 {N["z_dx60"]}, step 200 {N["z_dx200"]}, largest {max(d2):.3f}')
z = {i: sum(q[3] == 0 for q in h(i, 'full')) for i in ids}; assert {k: v for k, v in z.items() if v} == {'1179043': 4, '37972': 44}
# C. rounded element matrix and rigid rotation; cantilever
E = J('elemento30.json'); N['z_rotlo'], N['z_rothi'] = (f'{-x*1e8:.1f}' for x in E['element_energy'][::-1]); note.append('rotation '+str(E))
for f, k in (('refA_sum_tight', 'z_cant'),): c = [float(q['compliance']) for q in csv.DictReader(open(O/f'cantilever/{f}_compliance.csv'))]; N[k+'1'], N[k+'60'] = f'{c[0]:,.2f}', f'{c[59]:,.2f}'
# Table 7 with one rounding rule: two significant digits; below 1e-4 the power of ten above the value, down to 1e-9; the distance keeps its sign
import contextlib, io; g = {'__file__': str(H/'../check/numeros29.py'), '__name__': 'x'}
with contextlib.redirect_stdout(io.StringIO()): exec(compile(open(H/'../check/numeros29.py').read().split('json.dump(N')[0], 'n29', 'exec'), g)
def two(v, sign=False):  # v in per cent
    a = abs(v)
    if a < 1e-4: return '$<10^{%d}$' % max(-9, math.ceil(math.log10(a)))
    d = 1-math.floor(math.log10(a)); a = round(a, d); d = 1-math.floor(math.log10(a)); t = f'{a:,.0f}' if d <= 0 else f'{a:.{d}f}'; return ('$-$' if sign and v < 0 else '')+t
big = lambda v: max(v, key=abs); L = []; tot = []
for name, S, n in g['sets']:
    assert len(S) == n; D = [100*g['dist'](q) for q in S]; tot += S; L.append(' & '.join([name.replace('Binary designs, as in the page', 'Binary designs, as in the page, in Node.js'), str(n), two(big([100*g['first'](q) for q in S])), two(big([100*g['err'](q) for q in S])), two(big(D), True), str(sum(map(g['within'], S))), str(sum(map(g['warn'], S)))])+r' \\')
    if len(S) > 1: assert min(D) > 0, name
assert len(tot) == 406 and sum(map(g['within'], tot)) == 402 and sum(map(g['warn'], tot)) == 4; N['z_check'] = '\n'.join(L); note.append(N['z_check'])
# least share of the error removed by the first correction in the accepted solutions; largest gap without a filter
N['z_removed'] = '%.0f' % math.floor(100*(1-max(g['ratio'](q) for q in tot if not g['warn'](q))))
json.dump(N, open(H/'numeros30.json', 'w'), indent=1); (H/'numeros30.txt').write_text('\n'.join(note)+'\n'); print('\n'.join(note)); [print(k, '=', v) for k, v in N.items()]
