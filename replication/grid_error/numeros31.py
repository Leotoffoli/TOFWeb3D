# Numbers of the texts of round 9, from items A to G of PROTOCOL.md and from existing records. Usage: python3 numeros31.py -> numeros31.json, numeros31.txt
import csv, json, math, statistics as st; from pathlib import Path
H = Path(__file__).resolve().parent; O = H.parent; J = lambda f: json.load(open(H/f)); N = {}; note = []; ids = [r['id'] for r in csv.DictReader(open(O/'pairs.csv'))]
up = lambda v, d: f'{math.ceil(v*10**d-1e-9)/10**d:.{d}f}'
# A. files 444375 and 60222 with the square root of TOP3D_XL protected
r = J('raiz31.json'); h = J('raiz31_history.json'); assert all(v['volume'] == [.4, .4] and v['steps'] == 200 for v in h.values()) and all(not c.get('loose') for v in r.values() for c in v['C'].values())
for k, i in (('a', '444375'), ('b', '60222')): N[f'y_R{k}'] = f"{r[i]['R']:.4f}"; N[f'y_J{k}'] = f"{r[i]['J']['own-protected']:.3f}"; N[f'y_h{k}'] = up(h[i]['largest_difference_percent'], 3)
note.append(f"same formulation, overlap {[v['J']['formulation-protected'] for v in r.values()]}"); assert min(v['J']['formulation-protected'] for v in r.values()) >= .999 and r['60222']['voxels'] == 74614
# B. bell crank on finer grids; order and limit of C(m) = C_inf - a m^-q
s = {**J('malha_two.json'), **J('malha_single.json')}; W = ('two', 'single'); M = [m for m in (2, 3, 4) if all(f'{w}_{k}_{m}' in s for w in W for k in ('voxels', 'stl', 'filled', 'cut'))]; assert M == [2, 3, 4], M
v = {(w, k, m): m*s[f'{w}_{k}_{m}']['C64']/s[f'{w}_voxels_1']['C64'] for w in W for k in ('voxels', 'stl', 'filled', 'cut') for m in (1, *M)}; assert max(z['relres64'] for z in s.values()) < 1e-10 and not any(z['loose'] for z in s.values())
rise = {m: [100*(v[w, 'voxels', m]-1) for w in W] for m in M}; eff = lambda k: [100*(v[w, k, m]/v[w, 'voxels', m]-1) for w in W for m in M]; two = lambda a, d=1: ' and '.join(dict.fromkeys(f'{x:.{d}f}' for x in sorted(a)))
for m in M: N[f'y_m{m}'] = two(rise[m])
N['y_surf'] = f"{min(-x for x in eff('stl')):.1f} to {max(-x for x in eff('stl')):.1f}"; N['y_fill'] = f"{min(-x for x in eff('filled')):.1f} to {max(-x for x in eff('filled')):.1f}"; N['y_cut'] = f"{min(eff('cut')):.1f} to {max(eff('cut')):.1f}"; assert max(eff('filled')) < 0 < min(eff('cut'))
vol = [100*(1-s[f'{w}_stl_{m}']['voxels']/s[f'{w}_voxels_{m}']['voxels']) for w in W for m in M]; N['y_vol'] = f'{min(vol):.1f} to {max(vol):.1f}'; both = [100*(v[w, 'stl', m]-1) for w in W for m in M]; N['y_both'] = up(max(map(abs, both)), 2)
def order(c, m):  # three values at three factors: q by bisection, then the limit
    a, b = 1e-3, 6.; f = lambda q: (c[2]-c[1])/(c[1]-c[0])-(m[1]**-q-m[2]**-q)/(m[0]**-q-m[1]**-q)
    for _ in range(200):
        t = (a+b)/2; a, b = (t, b) if f(a)*f(t) > 0 else (a, t)
    q = (a+b)/2; g = (c[1]-c[0])/(m[0]**-q-m[1]**-q); return q, 100*(c[0]+g*m[0]**-q-1)
o = {w: [order([v[w, 'voxels', m] for m in t], t) for t in ((1, 2, 3), (2, 3, 4))] for w in W}; close = all(abs(x[0][0]-x[1][0]) < .3 for x in o.values()); N['y_limok'] = close; lim = [x[1][1] for x in o.values()]; N['y_lim'] = f'{sum(lim)/2:.0f}'
note += [f'rise {rise}', f"surface {eff('stl')} filled {eff('filled')} cut {eff('cut')} volume {vol} both {both}", f'orders and limits {o}, criterion met: {close}']
# C. discretization error of the 27 binary designs
g = {}
for f in 'ab':
    for i, z in J(f'malhas_{f}.json').items():
        if i not in g: g[i] = z
        else: assert all(abs(c['C64']/g[i]['C'][m]['C64']-1) < 1e-9 for m, c in z['C'].items() if m in g[i]['C']); g[i]['C'].update(z['C'])
assert sorted(g) == sorted(ids) and not any(z['detached'] for z in g.values()) and max(c['relres64'] for z in g.values() for c in z['C'].values()) < 1e-9
R = {i: {m: 100*(c['C64']/z['C']['1']['C64']-1) for m, c in z['C'].items() if m != '1'} for i, z in g.items()}; a = [x['2'] for x in R.values()]; b = {i: x['3']/x['2'] for i, x in R.items() if '3' in x}; assert len(a) == 27 and min(a) > 0
N['y_grid'] = f'{st.median(a):.1f}'; N['y_gridlo'] = f'{min(a):.1f}'; N['y_gridhi'] = f'{max(a):.1f}'; N['y_n3'] = str(len(b)); N['y_ratlo'] = f'{min(b.values()):.2f}'; N['y_rathi'] = f'{max(b.values()):.2f}'; N['y_over5'] = str(sum(x > 5 for x in a)); big = sorted(R, key=lambda i: -R[i]['2'])
missing = [i for i in ids if g[i]['design'] <= 90000 and '3' not in R[i]]; assert sorted(missing) == ['39179', '39202']; note.append(f'27 designs {sorted((round(x["2"], 2), i) for i, x in R.items())}; factor 3 {[(i, round(R[i]["3"], 2), round(q, 3)) for i, q in b.items()]}; at most 90,000 voxels and not run {missing}'); assert set(big[:4]) == {'39179', '39202', '39245', '39182'}
# D. exact solution of the filter of TOP3D_XL
d = J('filtro31.json'); n = {i: z['fewest']['negative'] for i, z in d.items()}; pos = sorted(x for x in n.values() if x); assert len(d) == 5 and len(pos) == 4 and all(z['random']['negative'] == 0 for z in d.values()); N['y_neg'] = f'{pos[0]} to {pos[-1]}'; note.append(f'negative sources {n}')
# E. existing records
gap = lambda k: [100*(1-z['solid']['C64']/z['hist'][-1][0]) for z in (J(f'../verification/runs/{i}_{k}.json') for i in ids)]; N['y_gap25'] = f"{max(gap('r25')):.1f}"; assert f"{st.median(gap('r25')):.1f}" == '2.5'
e = J('../check/dell_time.json')['examples']; q = {z['example']: 100*(1-z['checked_compliance']/z['filtered_compliance']) for z in e}; assert len(q) == 7; N['y_exlo'], N['y_exhi'] = f'{min(q.values()):.1f}', f'{max(q.values()):.1f}'; note.append(f'examples {q}')
t = J('../verification/registros.json'); N['y_tfirst'], N['y_tit'], N['y_tfix'] = (f'{100*t[k][0]:.0f}' for k in ('first', 'it', 'fix'))
G = {k: J(f'../check/{k}.json') for k in ('dell', 'refined', 'nv', 'binary', 'chrome', 'dell_chrome', 'stopped', 'beams', 'loose', 'alldirect', 'directbeams')}; S = [(k, i, m, z['ref']['C'], c['check'], c) for k, y in G.items() for i, z in y.items() for m, c in z['sol'].items()]; assert len(S) == 406
C = sorted(x[3] for x in S); near = {t: 1+sum(b/a-1 > t for a, b in zip(C, C[1:])) for t in (1e-10, 1e-9, 1e-8, 1e-7, 1e-6)}  # fields of one problem recorded on two devices differ by rounding only
name = lambda k, i: i.replace('field_', '').replace('_final', '').replace('_full', '') if k in ('dell', 'nv', 'chrome', 'dell_chrome', 'stopped', 'alldirect') and not i.startswith('binary') else i; problems = {name(k, i) for k, i, *_ in S}; assert len(problems) == near[1e-6], (len(problems), near); N['y_sys'] = str(len(problems)); note.append(f'different systems {len(problems)}; distinct reference compliances {near}')
raw = {i: [J(f'../check/dell_page/r/check_{k}_{i}.json')['binary']['ms_check'] for k in (1, 2, 3)] for i in ids}; P = {z['id']: z for z in csv.DictReader(open(O/'pairs.csv'))}; sh = {i: 100*sorted(z)[1]/1e3/float(P[i]['med_site_D']) for i, z in raw.items()}; N['y_share'] = f'{max(sh.values()):.0f}'; note.append(f'share of the check {st.median(sh.values()):.1f}, largest {max(sh, key=sh.get)} {max(sh.values()):.1f}')
w = [z for z in S if z[1] == 'loose_1e-8'][0]; N['y_l1'], N['y_l2'] = (f"{100*(1-w[4][k]/w[3]):.1f}" for k in ('first', 'second'))
# F. several weak layers
L = J('layers.json'); z = [(i, y['ref']['C'], c['check']) for i, y in L.items() for c in y['sol'].values()]; assert len(z) == 8 and all(c['holds'] and c['compliance']*(1-1e-12) <= C_ <= c['high']*(1+1e-12) for _, C_, c in z); N['y_layfu'] = f"{max(abs(100*(c['reported']/C_-1)) for _, C_, c in z):.1f}"; N['y_layrat'] = up(max((C_-c['second'])/(C_-c['first']) for _, C_, c in z), 2); note.append(f"layers: error of f.u up to {N['y_layfu']}, of the value {max(abs(100*(c['compliance']/C_-1)) for _, C_, c in z):.1e}, ratio {N['y_layrat']}")
# G. first solve: load times displacement against energy; one correction
en = lambda c: 100*abs(c['first']/c['reported']-1); D = [(en(c), abs(100*(c['reported']/C_-1))) for k, i, m, C_, c, _ in S if k == 'stopped']; N['y_en'] = up(max(x for x, _ in D), 3); N['y_enerr'] = f'{max(x for _, x in D):.0f}'; assert len(D) == 40
X = [(100*(c['reported']/c['first']-1), 100*(c['reported']/C_-1)) for k, i, m, C_, c, _ in S if m == 'direct' and k in ('dell', 'refined', 'nv', 'alldirect') and c['reported']/C_-1 > 1e-3]; q = [a/b for a, b in X]; N['y_enlo'], N['y_enhi'] = f'{min(q):.2f}', f'{max(q):.2f}'; note.append(f'direct form: {len(X)} solutions with an error above 0.1%, excess of the energy over the work divided by the error {min(q):.3f} to {max(q):.3f}')
N['y_one'] = up(max(100*abs(c['second']/C_-1) for *_, C_, c, _ in S if c['holds']), 3)
json.dump(N, open(H/'numeros31.json', 'w'), indent=1); (H/'numeros31.txt').write_text('\n'.join(note)+'\n'); print(json.dumps(N)); print('\n'.join(note))
