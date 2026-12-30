# Numbers of the new texts, from the records of this folder. A missing record leaves the number out, and edita9.py reports it.
import json, statistics as st, math, sys
from pathlib import Path
H = Path(__file__).resolve().parent; D = H/'..'; N = {}; note = []
J = lambda f: json.load(open(H/f)) if (H/f).exists() else {}
up = lambda v, d: f'{math.ceil(v*10**d-1e-9)/10**d:.{d}f}'; dn = lambda v, d: f'{math.floor(v*10**d+1e-9)/10**d:.{d}f}'
ORD = '1179043 237738 60222 138557 80908 79828 85116 37972 60745 100035 39202 498714 39179 43149 238421 48131 37968 311321 39245 82257 100037 150242 39247 64444 39182 86849 37772'.split()
cal = {**J('calib3_a.json'), **J('calib3_b.json')}; te = J('teste_dell.json'); rf = J('refinado.json'); d5 = J('dell5.json'); ctl = J('controle.json')
T = [(k, n, r['C64'], x['s'], x) for d in (te, rf) for k, r in d.items() for n, x in r['sol'].items()]; note.append(f'test solutions {len(T)} (44x2 + 16x2 = 120)')
if len(T) == 120:
    M = 1e-4; inside = sum(s['L2']*(1-M) <= C <= s['U']*(1+M) for _, _, C, s, _ in T); N['chk_n'] = '120'; note.append(f'inside {inside}'); assert inside == 120
    N['chk_L2'] = up(100*max(abs(s['L2']/C-1) for _, _, C, s, _ in T), 4); N['chk_dir'] = '%.0f' % (100*max(s['fu']/C-1 for *_, C, s, _ in T)); N['chk_cg'] = '%.0f' % st.median(s['cg'] for *_, s, _ in T); assert N['chk_cg'] == '%.0f' % st.median(x['cg'] for *_, x in T)
    w = lambda form: 100*max(s['U']/s['L2']-1 for _, n, C, s, _ in T if n == form); N['chk_wdif'] = up(w('colddiff'), 4); N['chk_wdir'] = '%.1f' % w('colddirect')
    a = [abs(x['g']['res']/x['d']['res']-1) for *_, x in T]+[abs(x['g']['res']/x['d']['res']-1) for r in cal.values() for x in r['sol'].values()]; N['res32'] = up(100*max(a), 3); note.append(f'explicit residual, {len(a)} solutions')
if ctl: N['ctl_max'] = '%.0f' % (100*max(r['L2']/r['C64']-1 for r in ctl.values()))
N['sens_ref'] = up(100*max(s['sens_relL2'] for f in (D/'checks/refined').glob('*.json') for s in json.load(open(f))['steps'].values()), 3)
al = {**te, **d5}
if len(al) == 54:
    e = [100*abs(r['err_rec']) for r in al.values()]; N['dell_max'] = up(max(e), 3); N['dell_med'] = '%.4f' % st.median(e)
    # cause of the gap: p = 1 against the binary solid (double precision, binario.json of the earlier study)
    b = json.load(open(H/'../checks/binario.json')); g = {}
    for k, r in al.items():
        i, m = k.split('_'); q = b.get(f'thingi_{i}/{m}') or b.get(f'{i}_{m}') or b.get(f'{i}/{m}')
        if q is None: continue
        C = q['C64'] if isinstance(q, dict) else q; g[k] = (r['p1']['C64']/C-1, 1-C/r['C64'])
    note.append(f'p=1 pairs {len(g)}'); 
    if len(g) == 54: N['p1_max'] = up(100*max(abs(a) for a, _ in g.values()), 1); note.append('criterion C1: '+str(all(abs(a) < .02 and (gap < .01 or abs(a) < gap/2) for a, gap in g.values()))+' worst '+str(sorted(((abs(a)/max(gap, 1e-9), k, a, gap) for k, (a, gap) in g.items() if gap > .01), reverse=True)[:3]))
R = {}
for v in ('r10', 'r15', 'base', 'r25', 'sweeps'): R[v] = {i: J(f'corridas/{i}_{v}.json') for i in ORD if (H/f'corridas/{i}_{v}.json').exists()}
note.append('radius runs '+str({k: len(v) for k, v in R.items()}))
gap = lambda d: 100*(1-d['solid']['C64']/d['hist'][-1][0])
for v, n in (('r10', 'r10'), ('r15', 'r15'), ('base', 'r17'), ('r25', 'r25')):
    if len(R[v]) == 27: ok = [d for d in R[v].values() if d['solid'].get('C64')]; q = [gap(d) for d in ok]; N['gap_'+n] = '%.1f' % abs(st.median(q)); N['gapm_'+n] = '%.1f' % abs(max(q)); note.append(f'{v}: {len(ok)} solids with their loads, min gap {min(q):.2f}')
import numpy as np
def rank(i, v):
    x = np.fromfile(H/f'corridas/{i}_{v}.f32', '<f4'); d = R[v][i]; n = round(.4*d['nAct']); o = np.argsort(-x, kind='stable')[:n]; return set(o.tolist()) # voxels outside the part have density zero and rank last
if len(R['sweeps']) == 27 and len(R['base']) == 27:
    js = []; cs = []
    for i in ORD: a, b = rank(i, 'sweeps'), rank(i, 'base'); js.append(len(a & b)/len(a | b)); cs.append(100*abs(R['sweeps'][i]['solid']['C64']/R['base'][i]['solid']['C64']-1))
    N['sw_J'] = dn(min(js), 4); N['sw_C'] = up(max(cs), 3); note.append(f'sweeps J min {min(js)} median {st.median(js)}, C max {max(cs)}')
for v in ('r10', 'r15', 'r25'):
    if len(R[v]) == 27 and len(R['base']) == 27: c = [100*(R[v][i]['solid']['C64']/R['base'][i]['solid']['C64']-1) for i in ORD if R[v][i]['solid'].get('C64')]; note.append(f'solid {v} x base: median {st.median(c):.3f}% min {min(c):.2f} max {max(c):.2f}; J median {st.median(len(rank(i,v)&rank(i,"base"))/len(rank(i,v)|rank(i,"base")) for i in ORD):.3f}')
# table of environments: error of the reported compliance against double precision, and overlap with the designs of the M4 in Node.js
TV = {}
def bits(path, i): # binary design of a final field given on the padded grid
    if i not in TV:
        t = open(H/f'../../parts/thingi_{i}.TopVoxel').read().split('\n'); TV[i] = t
    return np.fromfile(path, '<f4')
def order(i, x): n = round(.4*al_n[i]); return set(np.argsort(-x, kind='stable')[:n].tolist())
al_n = {i: json.load(open(H/f'../series/m4/1_full_thingi_{i}.json'))['nAct'] for i in ORD}
def design(path, i): return order(i, np.fromfile(path, '<f4'))
rows = []; dmax = []
pr = {r['id']: r for r in __import__('csv').DictReader(open(H/'../pairs.csv'))}
def line(name, e, js, total=54):
    e = [100*abs(v) for v in e]; dmax.append(max(e)); rows.append(f"{name} & {len(e)} & {st.median(e):.4f} & {max(e):.4f} & {'--' if js is None else dn(min(js), 3)} \\\\"); note.append(f'{name}: {len(e)} of {total} fields, overlap {None if js is None else min(js)}')
m4 = J('m4check.json'); nv = J('nvcheck.json'); sf = J('safaricheck.json')
if m4: line('M4, Node.js', [r['err_rec'] for r in m4.values()], None)
if len(al) == 54: line('Dell, Chrome', [r['err_rec'] for r in al.values()], [float(pr[i]['JDM_'+m]) for i in ORD for m in ('full', 'site')])
def jac(a, b): return len(a & b)/len(a | b)
for nm, c, d, pre in (('M4, Safari', sf, 'safari/dados', ''), ('RTX 3060, Node.js', nv, 'nv', 'nv_')):
    if c: line(nm, [r['err_rec'] for r in c.values()], [jac(design(H/f'{d}/{pre}{m}_thingi_{i}.f32', i), design(H/f'../fields/m4/1_{m}_thingi_{i}.f32', i)) for i, m in (k.split('_') for k in c) if (H/f'{d}/{pre}{m}_thingi_{i}.f32').exists()] or [0])
if len(rows) == 4 and len(m4) == 54 and len(sf) == 54 and len(nv) >= 53: N['dev_rows'] = '\n'.join(rows); N['dev_max'] = up(max(dmax), 3)
ck = [r for c in (nv, sf, m4) for r in c.values()]
if ck: note.append('page check, %d fields: largest error %.5f%%' % (len(ck), max(100*abs(r['check']['compliance']/r['C64']-1) for r in ck))+f", inside {sum(r['check']['compliance']*(1-1e-4) <= r['C64'] <= r['check']['high']*(1+1e-4) for r in ck)}")
if all(len(R[v]) == 27 for v in ('r10', 'r15', 'base', 'r25')):
    cc = {v: [100*(R[v][i]['solid']['C64']/R['base'][i]['solid']['C64']-1) for i in ORD] for v in ('r10', 'r15', 'r25')}; lo, hi = max(abs(st.median(c)) for c in cc.values()), max(abs(a) for c in cc.values() for a in c)
    N['solid_r_text'] = f"The solids themselves changed less: relative to the default radius, their compliance moved by a median of at most {up(lo, 2)}\\% and never by more than {up(hi, 1)}\\%. The filter cannot simply be removed, since it prevents checkerboard patterns \\citep{{Bourdin2001}}."
sp = J('superficie.json'); ms = sorted(int(k.split('_')[2]) for k in sp if k.startswith('two_stl_') and int(k.split('_')[2]) > 1); ss = sorted(int(k.split('_')[2]) for k in sp if k.startswith('single_stl_') and int(k.split('_')[2]) > 1)
if ms and ss: note.append('surface '+str({(w, m): (round(100*(sp[f'{w}_stl_{m}']['C64']/sp[f'{w}_voxels_{m}']['C64']-1), 2), round(100*(sp[f'{w}_stl_{m}']['volume']/sp[f'{w}_voxels_{m}']['volume']-1), 2)) for w, q in (('two', ms), ('single', ss)) for m in q}))
if ms == [2, 3] and ss == [2, 3]:
    d = [100*(sp[f'{w}_stl_{m}']['C64']/sp[f'{w}_voxels_{m}']['C64']-1) for w in ('two', 'single') for m in (2, 3)]; v = [100*(sp[f'{w}_stl_{m}']['volume']/sp[f'{w}_voxels_{m}']['volume']-1) for w in ('two', 'single') for m in (2, 3)]; N['stl_factors'] = 'two and three'
    if max(d) < 0: N['stl_text'] = f"For the two designs of the bell crank and both refinements, the solid enclosed by the STL surface was {min(-a for a in d):.1f} to {max(-a for a in d):.1f}\\% less compliant than the binary voxels analysed on the same grid, with {min(-a for a in v):.1f} to {max(-a for a in v):.1f}\\% less volume. The smoothing removes protruding corners, which carry little load, and fills re-entrant ones, which probably explains this gain."
rr = {(q, v): J(f'corridas_ref/138557_x{q}_{v}.json') for q in (2, 3) for v in ('base', 'direct') if (H/f'corridas_ref/138557_x{q}_{v}.json').exists()}
def rk(q, v): x = np.fromfile(H/f'corridas_ref/138557_x{q}_{v}.f32', '<f4'); return set(np.argsort(-x, kind='stable')[:round(.4*rr[q, v]['nAct'])].tolist())
if len(rr) == 4:
    F = {q: 100*(rr[q, 'direct']['hist'][-1][0]/rr[q, 'base']['hist'][-1][0]-1) for q in (2, 3)}; G = {q: 100*(rr[q, 'direct']['solid']['C64']/rr[q, 'base']['solid']['C64']-1) for q in (2, 3)}; Q = {q: jac(rk(q, 'direct'), rk(q, 'base')) for q in (2, 3)}; note.append(f'direct form, refined: {F} {G} {Q}')
    N['dirref_text'] = f"In file 138557 refined two and three times, it raised the filtered compliance by {F[2]:.0f} and {F[3]:.0f}\\%, whereas that of the binary design changed by {abs(G[2]):.2f} and {abs(G[3]):.2f}\\%, with overlaps of {Q[2]:.3f} and {Q[3]:.3f}. " + ("The effect on the design therefore grows with the grid but remains far below the error of the reported value." if abs(G[3]) > abs(G[2]) > .05 and F[3] > 10*abs(G[3]) else "@@TEXT")
so = J('solidos.json'); e1 = {i: J(f'e1/{i}_own.json') for i in ORD if (H/f'e1/{i}_own.json').exists()}; note.append(f'e1 {len(e1)}')
def own32(i): return [h[1] for h in json.load(open(H/f'../series/m4/1_full_thingi_{i}.json'))['hist']]
if e1: q = {i: max(abs(a/b[0]-1) for a, b in zip(own32(i), d['hist'])) for i, d in e1.items()}; note.append('own trajectory, worst '+str(sorted(((100*v, i) for i, v in q.items()), reverse=True)[:4]))
if len(e1) == 27: N['own_traj'] = up(100*max(q.values()), 3)
o = {i: r for i, r in so.items() if 'own64' in r['C']}
if o: jj = {i: r['J'].get('own32-own64') for i, r in o.items()}; cc = {i: 100*abs(r['C']['own32']['C64']/r['C']['own64']['C64']-1) for i, r in o.items()}; note.append(f'own J {len(jj)}: '+str(sorted((v, i) for i, v in jj.items())[:4])+' C '+str(sorted(((v, i) for i, v in cc.items()), reverse=True)[:3]))
if len(o) == 27: N['own_J'] = dn(min(jj.values()), 3); N['own_C'] = up(max(cc.values()), 3)
import csv
hist = {}
for r in csv.DictReader(open(D/'reference_history.csv')): hist.setdefault(r['file'], {})[int(r['step'])] = float(r['compliance'])
traj = lambda d, i: max((abs(d['hist'][k-1][0]/c-1), k) for k, c in hist[i].items() if k <= len(d['hist']))
e2 = {i: J(f'e2/{i}_xl.json') for i in ORD if (H/f'e2/{i}_xl.json').exists()}; tr = {i: traj(d, i) for i, d in e2.items() if i != '60222'}; dev = [i for i, (v, _) in tr.items() if v > 1e-4]
ec = {i: J(f'e2c/{i}_xlc.json') for i in ORD if i != '60222' and (H/f'e2c/{i}_xlc.json').exists()}; e1c = {i: J(f'e2c_one/{i}_xlc.json') for i in ('100037', '39202') if (H/f'e2c_one/{i}_xlc.json').exists()}; tc = {i: traj(d, i) for i, d in {**ec, **e1c}.items()}
note.append(f'e2 {len(e2)}, separated {dev}, worst of the others '+str(max((100*v, i) for i, (v, _) in tr.items() if i not in dev))+' | rule of Octave '+str({i: (round(100*v, 5), k) for i, (v, k) in tc.items()})+' steps '+str({i: (len(d['hist']), max(hist[i])) for i, d in e2.items() if len(d['hist']) != max(hist[i])}))
x = {i: r for i, r in so.items() if 'xl' in r['C'] and 'ref' in r['C'] and i != '60222'}
if x: jx = {i: r['J']['ref-xl'] for i, r in x.items()}; note.append(f'xl J {len(jx)}: '+str(sorted((v, i) for i, v in jx.items())[:7])+f' identical {sum(v == 1 for v in jx.values())}')
if len(e2) == 27 and len(x) == 26 and len(e1c) == 2 and all(i in tc and ('xl1' if i in e1c else 'xlc') in so[i]['C'] for i in dev):
    assert sorted(dev) == ['100037', '150242', '39202', '60745'] and all(tc[i][0] < 1e-4 for i in dev if i != '39202'), 'a file does not follow the rule of Octave'; good = [i for i in x if i not in dev]; jc = {i: so[i]['J']['ref-xl1' if i in e1c else 'ref-xlc'] for i in dev}; D = [100*tr[i][0] for i in dev]; th = [i for i in dev if i != '39202']
    N.update(xl_traj=up(100*max(tr[i][0] for i in good), 3), xl_n=str(len(good)), xl_J=dn(min(jx[i] for i in good), 3), xl_dev='four', xl_lo='%.1f' % min(D), xl_hi='%.1f' % max(D), xlc_traj=up(100*max(tc[i][0] for i in th), 3), xlc_J=dn(min(jc[i] for i in th), 4), xl_all=up(100*max([tr[i][0] for i in good]+[tc[i][0] for i in th]), 3), x39_c='%.1f' % (100*tc['39202'][0]), x39_J='%.3f' % jc['39202'], j39_clean='%.3f' % so['39202']['J']['own32-xl'])
    note.append('J ref-xlc '+str(jc)+' | own32 x ref and own32 x xl in the separated files '+str({i: (round(so[i]['J']['own32-ref'], 3), round(so[i]['J']['own32-xl'], 3)) for i in dev})+' | median overlap with the reference and with the clean run %.3f %.3f' % (st.median(r['J']['own32-ref'] for r in x.values()), st.median(r['J']['own32-xl'] for r in x.values())))
json.dump(N, open(H/'numeros27.json', 'w'), indent=1); print('\n'.join(note)); print(len(N), N)
