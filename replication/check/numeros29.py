# Numbers of the texts of round 7, from the records of this folder. A missing record leaves the number out, and edita11.py reports it.
import json, math, re, statistics as st; from pathlib import Path
H = Path(__file__).resolve().parent; J = lambda f: json.load(open(H/f)) if (H/f).exists() else {}; N = {}; note = []
up = lambda v, d: f'{math.ceil(v*10**d-1e-9)/10**d:.{d}f}'
def pc(v):  # percentage, rounded up; a power of ten below 0.0001
    v = 100*abs(v)
    if v < 1e-9: return '$<10^{-9}$'
    if v < 1e-4: return '$10^{%d}$' % math.ceil(math.log10(v)-1e-9)
    if v >= 1000: return f'{v:,.0f}'
    d = 4 if v < .001 else 3 if v < .1 else 2 if v < 1 else 1 if v < 10 else 0; return up(v, d)
def sols(d, form=None): return [dict(k=k, n=n, C=r['ref']['C'], rr=r['ref']['relres'], nA=r['n'], **s) for k, r in d.items() for n, s in r['sol'].items() if form in (None, n)]
c = lambda s: s['check']; err = lambda s: c(s)['compliance']/s['C']-1; first = lambda s: c(s)['reported']/s['C']-1; dist = lambda s: c(s)['high']/c(s)['compliance']-1
strict = lambda s: c(s)['compliance'] <= s['C'] <= c(s)['high']; within = lambda s: c(s)['compliance']*(1-1e-12) <= s['C'] <= c(s)['high']*(1+1e-12); warn = lambda s: not c(s)['holds']
ratio = lambda s: (s['C']-c(s)['second'])/(s['C']-c(s)['first']) if s['C']-c(s)['first'] > 1e-11*s['C'] else 0
g = lambda n: J(f'{n}.json'); dell, ref, bi, sp, ad, bm, db, lo, nv = map(g, ('dell', 'refined', 'binary', 'stopped', 'alldirect', 'beams', 'directbeams', 'loose', 'nv')); ch = J('chrome.json'); dl = J('dell_chrome.json')
main = sols(dell)+sols(ref); f35 = lambda s: s['k'].startswith('beam035'); B = sols(bm)
sets = [('Final and refined fields, difference form', [s for s in main if s['n'] == 'difference'], 60), ('Final and refined fields, direct form in the first solve', [s for s in main if s['n'] == 'direct'], 60),
  ('Final fields on the RTX 3060, both forms$^{\\rm a}$', sols(nv), 76), ('Binary designs, as in the page', sols(bi), 27), ('Binary designs and final fields, in Chrome on the M4', sols(ch), 54), ('Binary designs and final fields, in Chrome on the Dell', sols(dl), 54), ('First solve stopped after 2 to 20 iterations', sols(sp), 40),
  ("Beams, Poisson's ratio 0.3 and 0.35, difference form", [s for s in B if s['n'] == 'difference'], 10), ("Beams, Poisson's ratio 0.3, direct form in the first solve", [s for s in B if s['n'] == 'direct'], 5),
  ('Weak layer with a modulus of $10^{-2}$ to $10^{-7}$', [s for s in sols(lo) if s['k'] != 'loose_1e-8'], 4), ('Weak layer with a modulus of $10^{-8}$', [s for s in sols(lo) if s['k'] == 'loose_1e-8'], 1),
  ('Fields, direct form in every solve', sols(ad), 10), ('Beams, direct form in every solve', sols(db), 5)]
rows = []; every = []
for name, S, n in sets:
    if len(S) != n: note.append(f'INCOMPLETE {name}: {len(S)} of {n}'); continue
    every += S; f = lambda q: max(abs(q(s)) for s in S); rows.append(f"{name} & {n} & {pc(f(first))} & {pc(f(err))} & {pc(f(dist))} & {sum(map(within, S))} & {sum(map(warn, S))} \\\\")
    note.append(f"{name}: strict {sum(map(strict, S))}, within rounding {sum(map(within, S))} of {n}; warnings {sum(map(warn, S))}; missed failures {sum(not within(s) and not warn(s) for s in S)}; false alarms {sum(within(s) and warn(s) for s in S)}; corrections above the tolerance {sum(not c(s)['met'] for s in S)}; worst reference residual {max(s['rr'] for s in S):.1e}; error {f(err):.2e}; distance {f(dist):.2e}; ratio {max(ratio(s) for s in S if not warn(s)) if any(not warn(s) for s in S) else None}")
if len(rows) == len(sets):
    ok = [s for s in every if not warn(s)]; bad = [s for s in every if warn(s)]; assert all(within(s) for s in ok) and not any(within(s) for s in bad), 'missed failure or false alarm'
    N['w_rows'] = '\n'.join(rows); N['w_n'] = str(len(every)); N['w_in'] = str(len(ok)); N['w_bad'] = {4: 'four'}[len(bad)]; N['w_strict'] = str(sum(map(strict, ok))); N['w_ratio'] = up(max(map(ratio, ok)), 2); a = max(ok, key=lambda s: abs(err(s))); N['w_errall'] = pc(err(a)); note.append(f"largest error without a warning: {a['k']} {a['n']} {err(a):.3e}, distance {dist(a):.3e}; largest ratio {max(ok, key=ratio)['k']} {max(map(ratio, ok)):.3f}")
    q = [s for s in every if s['rr'] > 1e-10]; assert all('beam' in s['k'] or 'loose' in s['k'] for s in q); m = max(s['rr'] for s in q); e = math.floor(math.log10(m)); N['w_refres'] = f'${math.ceil(m/10**e)}\\times10^{{{e}}}$'
    r = sorted({(s['k'], s['rr']) for s in every if s['rr'] > 1e-10}, key=lambda t: t[1]); note.append('reference residual above 1e-10: '+str(r))
if len(main) == 120:
    N['w_err'] = pc(max(abs(err(s)) for s in main)); N['w_cg1'] = '%.0f' % st.median(s['cg'] for s in main); N['w_cg2'] = '%.0f' % st.median(c(s)['iters'][0] for s in main); N['w_cg3'] = '%.0f' % st.median(c(s)['iters'][1] for s in main)
    for f, k in (('difference', 'w_wdif'), ('direct', 'w_wdir')): N[k] = pc(max(dist(s) for s in main if s['n'] == f))
    N['w_first'] = '%.0f' % (100*max(first(s) for s in main)); N['w_firstdif'] = pc(max(abs(first(s)) for s in main if s['n'] == 'difference'))
if len(sols(sp)) == 40: s2 = [s for s in sols(sp) if s['n'] == 'stop2']; N['w_stop'] = f'{100*min(-first(s) for s in s2):.0f} to {up(100*max(-first(s) for s in s2), 0)}'; N['w_stoperr'] = pc(max(abs(err(s)) for s in sols(sp)))
if len(B) == 15:
    D = [s for s in B if s['n'] == 'direct']; e3 = [s for s in B if s['n'] == 'difference' and not f35(s)]; e35 = [s for s in B if f35(s)]; N['w_beam3'] = pc(max(abs(first(s)) for s in e3)); N['w_beam35'] = pc(max(abs(first(s)) for s in e35)); N['w_beamerr'] = pc(max(abs(err(s)) for s in e3+e35)); N['w_beamdir'] = pc(max(abs(err(s)) for s in D))
    assert {first(s) > 0 for s in e3} == {True, False}; cap = {s['k']: s['rec'] for s in D if s['cg'] >= 300}; assert sorted(cap) == ['beam_320', 'beam_480', 'beam_640']; N['w_beamres'] = f'{math.floor(min(cap.values()))}'; note.append('beams at the cap '+str(cap)+' first '+str([(s['k'], 100*first(s)) for s in D])+' v35 '+str([(s['k'], 100*first(s)) for s in e35]))
if len(B) == 15 and len(sols(lo)) == 5: N['w_softerr'] = pc(max(abs(err(s)) for s in [s for s in B if s['n'] == 'difference']+[s for s in sols(lo) if not warn(s)]))
if len(sols(db)) == 5: f = [s for s in sols(db) if warn(s)]; assert sorted(s['k'] for s in f) == ['beam_320', 'beam_480', 'beam_640'] and all(max(c(s)['iters']) == 300 and not c(s)['met'] for s in f); N['w_dbeam'] = f'{-100*max(err(s) for s in f):.0f} to {math.ceil(-100*min(err(s) for s in f)):.0f}'
if len(sols(lo)) == 5: w = [s for s in sols(lo) if s['k'] == 'loose_1e-8'][0]; assert c(w)['met'] and not c(w)['holds'] and c(w)['compliance'] > c(w)['high']; N['w_l2'] = '%.1f' % (100*(1-c(w)['second']/w['C'])); N['w_l2dist'] = '%.2f' % (100*(c(w)['high']/c(w)['second']-1)); N['w_l3'] = up(100*(1-c(w)['compliance']/w['C']), 2); N['w_lratio'] = '%.0f' % (100*(1-ratio(w))); l6 = [s for s in sols(lo) if s['k'] == 'loose_0.000001'][0]; N['w_l6'] = up(100*abs(first(l6)), 2); note.append('weak layer, first errors '+str([(s['k'], 100*first(s)) for s in sols(lo)]))
# item A
t = J('../top3dxl/tight.json')
if t: q = [t[i]['worst_vs_ours_percent'] for i in ('39202', '60745', '150242')]; assert all(t[i]['steps'] == 200 for i in ('39202', '60745', '150242', '100037')) and max(q) < .01 and t['100037']['first_step_above_0.01_vs_ours'] == 9 and t['60222']['volume'][0] < 0; N['w_tight'] = up(max(q), 3); N['w_t100037'] = '%.2f' % t['100037']['worst_vs_ours_percent']
# gap between the filtered compliance and that of the binary design, with and without penalization (double precision)
b = json.load(open(H/'../checks/binario.json')); al = {**J('../verification/teste_dell.json'), **J('../verification/dell5.json')}; G = {'full': [], 'site': []}
for k, r in al.items(): i, m = k.split('_'); G[m].append((100*(1-b[k]['C64']/r['C64']), 100*(1-b[k]['C64']/r['p1']['C64']), i))
v = J('viga_p1.json'); cant = [(-r['solid_vs_p3'], 100*(1-r['solid']/r['p1'])) for r in v.values()]; assert len(G['full']) == len(G['site']) == 27 and len(cant) == 13; L = []
for name, S in (('27 files, single grid', G['full']), ('27 files, two grids', G['site']), ('Cantilevers', cant)): p, q = [x[0] for x in S], [x[1] for x in S]; L.append(f"{name} & {len(S)} & {st.median(p):.1f} & {max(p):.1f} & {st.median(map(abs, q)):.1f} & {max(map(abs, q)):.1f} \\\\"); note.append(f'gap {name}: p3 {min(p):.2f} to {max(p):.2f}, p1 {min(q):.2f} to {max(q):.2f}')
N['w_solid'] = '\n'.join(L); N['w_cantlo'], N['w_canthi'] = '%.0f' % min(x[0] for x in cant), '%.0f' % max(x[0] for x in cant)
d = [100*abs(r['ref']['C']/b[k.split('_')[1]+'_full']['C64']-1) for k, r in J('../check64/binary.json').items()]; assert len(d) == 27; N['w_void'] = '%.2f' % max(d)
k = J('../bellcrank/runs.json')
if k: f = lambda m: [v['click_to_result_s'] for v in k if v['mode'] == m]; assert len(k) == 12 and all(v['sameDesign'] and not v['errors'] and '0.30517' in v['numbers'][1] for v in k if v['mode'] == 'two'); N['w_ct2'], N['w_ct1'] = (f"{min(f(m)):.1f}--{max(f(m)):.1f}" for m in ('two', 'single'))
import csv; P = {r['id']: r for r in csv.DictReader(open(H/'../pairs.csv'))}; N['w_gall'] = f"{float(P['237738']['J_full_D']):.3f}"
# cost of the check and of the browser
p = J('perfil.json')
if p: N['w_cost'] = f"{min(r['check'] for r in p.values())/1e3:.1f} to {max(r['check'] for r in p.values())/1e3:.1f}"; N['w_costsolve'] = f"{min(r['solve'] for r in p.values())/1e3:.1f} to {max(r['solve'] for r in p.values())/1e3:.1f}"; N['w_costprod'] = f"{min(r['product'] for r in p.values()):.0f} to {max(r['product'] for r in p.values()):.0f}"
if len(sols(ch)) == 54: tb = [s['ms'] for s in sols(ch) if s['n'] == 'binary']; N['w_chtime'] = f'{min(tb)/1e3:.1f} to {max(tb)/1e3:.1f}'; N['w_chmed'] = f'{st.median(tb)/1e3:.1f}'; N['w_cherr'] = pc(max(abs(err(s)) for s in sols(ch)))
f = J('browser_time.json')
if f: r = [x['ratio'] for x in f.values()]; assert len(r) == 27; N['w_brmed'] = '%.2f' % st.median(r); N['w_brlo'], N['w_brhi'] = '%.2f' % min(r), '%.2f' % max(r); N['w_brsame'] = str(sum(x['same'] for x in f.values())); note.append('browser: '+str(sorted(r))); d = [x['day'] for x in f.values()]; N['w_brday'] = f'{min(d):.2f} to {max(d):.2f}'; note.append('Node.js on the day of the browser, over the medians of the article: '+str(sorted(d))+f' median {st.median(d):.3f}')
if len(sols(ch)) == 54:
    S = sols(ch); same = sum(within(s) and not warn(s) for s in S); assert same == 54
    N['w_chrome_text'] = rf'''The browser returned the same result: in Chrome on the M4 and on the Dell, the 27 binary designs and the 27 final fields were all confirmed, with errors of at most {N['w_cherr'].replace('<', '')}\%.'''
    N['w_chcost_text'] = rf'''In Chrome, the check of a binary design took {N['w_chtime']}~s, with a median of {N['w_chmed']}~s over the 27 files.'''
z = J('dell_time.json')
if z and len(z['files']) == 27 and len(z['examples']) == 21 and len(sols(dl)) == 54:
    F = list(z['files'].values()); q = lambda k: sorted(f[k]/1e3 for f in F); assert all(f['rounds'] == 3 for f in F) and all(within(s) and not warn(s) for s in sols(dl)) and max(abs(err(s)) for s in sols(dl)) < 1e-11
    s2 = {k: st.median(q(k)) for k in ('check', 'solve', 'product')}; N['w_dltime'] = f"{q('check')[0]:.1f} to {q('check')[-1]:.1f}"; N['w_dlmed'] = f"{s2['check']:.1f}"; N['w_dlsolve'] = f"{s2['solve']:.1f}"; N['w_dlprod'] = f"{s2['product']:.2f}"
    X = z['examples']; a, b = ([r['seconds'] for r in X if (r['run'] == 1) == k] for k in (True, False)); N['w_ex1'] = f'{min(a):.1f}--{max(a):.1f}'; N['w_ex2'] = f'{min(b):.1f}--{max(b):.1f}'; assert all(r['filtered_compliance'] == r['filtered_compliance_M4'] and not r['alerts'] for r in X)
    import csv; PP = {r['id']: float(r['med_site_D']) for r in csv.DictReader(open(H/'../pairs.csv'))}; sh = sorted(100*f['check']/1e3/PP[i] for i, f in z['files'].items()); N['w_dlshlo'], N['w_dlshhi'], N['w_dlsh'] = (f'{v:.0f}' for v in (sh[0], sh[-1], st.median(sh)))
    more = [r['seconds']-r['seconds_without_check'] for r in X if r['run'] > 1]; note.append('Dell: check '+str(q('check'))+' solve '+str(q('solve'))+' product '+str(q('product'))+'; examples, runs 2 and 3, seconds more than without the check '+str(sorted(more))+f' median {st.median(more):.2f}')
    N['w_dell_text'] = rf'''On the Dell it took {N['w_dltime']}~s, with a median of {N['w_dlmed']}~s, against medians of {N['w_dlsolve']}~s for one solve from zero and {N['w_dlprod']}~s for one product. The check of a file took {N['w_dlshlo']} to {N['w_dlshhi']}\% of the time of its two-grid run, with a median of {N['w_dlsh']}\%.'''
if f:
    lo = float(N['w_brmed']); head = 'The browser added no cost on the M4' if lo <= 1 else 'The browser itself cost little on the M4'; assert lo < 1.15
    N['w_browser_text'] = rf'''{head}: measured in turn, the single-grid runs in Chrome took {N['w_brlo']} to {N['w_brhi']} times as long as in Node.js, with a median of {N['w_brmed']}, and {'all' if N['w_brsame'] == '27' else N['w_brsame'] + ' of the'} 27 files ended at the same filtered compliance.''' + rf''' The times of this computer, which has no fan, also vary from day to day: these Node.js runs took {N['w_brday']} times the medians of Table~\ref{{tab:pairs}}.'''
for k in list(N):
    if k != 'w_rows' and N[k].startswith('$<'): N[k] = '$'+N[k][2:]   # 'within 10^-9' in a sentence
json.dump(N, open(H/'numeros29.json', 'w'), indent=1, ensure_ascii=False); (H/'numeros29.txt').write_text('\n'.join(note)+'\n'); print('\n'.join(note)); print(len(N), 'numbers'); [print(k, '=', v[:900]) for k, v in N.items()]
