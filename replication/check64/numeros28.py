# Numbers of the texts of round 6, from the records of this folder. A missing record leaves the number out, and edita10.py reports it.
import json, math, statistics as st; from pathlib import Path
H = Path(__file__).resolve().parent; J = lambda f: json.load(open(H/f)) if (H/f).exists() else {}; N = {}; note = []
up = lambda v, d: f'{math.ceil(v*10**d-1e-9)/10**d:.{d}f}'
def pc(v):  # percentage, rounded up; a power of ten below 0.0001
    v = 100*abs(v)
    if v < 1e-4: return '$10^{%d}$' % math.ceil(math.log10(v))
    d = 4 if v < .001 else 3 if v < .1 else 2 if v < 1 else 1 if v < 10 else 0; return up(v, d)
def sols(d, form=None): return [dict(k=k, n=n, C=r['ref']['C'], rr=r['ref']['relres'], nA=r['n'], **s) for k, r in d.items() for n, s in r['sol'].items() if form in (None, n)]
err = lambda s: s['check']['compliance']/s['C']-1; first = lambda s: s['check']['reported']/s['C']-1; dist = lambda s: s['check']['high']/s['check']['compliance']-1
strict = lambda s: s['check']['compliance'] <= s['C'] <= s['check']['high']; within = lambda s: s['check']['compliance']*(1-1e-12) <= s['C'] <= s['check']['high']*(1+1e-12)
dell, ref, bi, sp, ad, bm, lo, nv = (J(f+'.json') for f in ('dell', 'refined', 'binary', 'stopped', 'alldirect', 'beams', 'loose', 'nv28'))
main = sols(dell)+sols(ref); hard = sols(sp)+sols(ad)+sols(bm)+sols(lo); every = main+sols(bi)+hard+sols(nv)
sets = [('Final and refined fields, difference form', [s for s in main if s['n'] == 'difference'], 60), ('Final and refined fields, direct form', [s for s in main if s['n'] == 'direct'], 60), ('Final fields on the RTX 3060, both forms$^{\\rm a}$', sols(nv), 76), ('Binary designs, as in the page', sols(bi), 27), ('Solves stopped after 2 to 20 iterations', sols(sp), 40), ('Direct form in both solves', sols(ad), 10), ('Beams of length 80 to 640, difference form', sols(bm, 'difference'), 5), ('Beams of length 80 to 640, direct form', sols(bm, 'direct'), 5), ('Blocks joined by a weak layer', sols(lo), 3)]
rows = []
for name, S, n in sets:
    if len(S) != n: note.append(f'INCOMPLETE {name}: {len(S)} of {n}'); continue
    assert all(within(s) for s in S), name; f = lambda g: max(abs(g(s)) for s in S); e1 = 100*f(first)
    rows.append(f"{name} & {n} & {pc(f(first)) if e1 < 1000 else f'{e1:,.0f}'} & {pc(f(err))} & {pc(f(dist))} & {n} \\\\"); note.append(f"{name}: strict {sum(map(strict, S))}, within rounding {sum(map(within, S))} of {n}; second solve above the tolerance {sum(not s['check']['met'] for s in S)}; worst reference residual {max(s['rr'] for s in S):.1e}; check error {f(err):.2e}")
if len(rows) == len(sets):
    N['v_rows'] = '\n'.join(rows); N['v_errall'] = pc(max(abs(err(s)) for s in every)); N['v_strict'] = f'{sum(map(strict, every))} of the {len(every)}'; note.append('strict %d of %d, largest excess %.1e' % (sum(map(strict, every)), len(every), max(err(s) for s in every)))
    assert all(s['check']['met'] for s in every if s['k'] not in lo and s['k'] not in bm)
if len(main) == 120:
    N['v_err'] = pc(max(abs(err(s)) for s in main)); N['v_cg'] = '%.0f' % st.median(s['check']['iters'] for s in main); note.append(f"median CG: first {st.median(s['cg'] for s in main)}, second {N['v_cg']}"); d = {f: max(dist(s) for s in main if s['n'] == f) for f in ('difference', 'direct')}; N['v_wdif'] = pc(d['difference']); N['v_wdir'] = pc(d['direct'])
    b = [(s['single']['L2']/s['C']-1, s['single']['U']/s['C']-1) for s in main]; N['v_err32'] = up(100*max(abs(x) for x, _ in b), 4); N['v_in32'] = str(sum(x <= 0 <= y for x, y in b)); note.append('largest direct error %.1f%%' % (100*max(first(s) for s in main)))
if len(sols(lo)) == 3: w = [s for s in sols(lo) if s['k'] == 'loose_0.000001'][0]; N['v_loose32'] = '%.2f' % (100*abs(w['single']['L2']/w['C']-1)); assert not w['single']['L2'] <= w['C'] <= w['single']['U']
if len(sols(sp)) == 40 and len(sols(ad)) == 10 and len(sols(bm)) == 10:
    s2 = [s for s in sols(sp) if s['n'] == 'stop2']; a = max(sols(ad), key=lambda s: abs(err(s))); B = sols(bm, 'direct'); long = [s for s in B if s['k'] != 'beam_80']; assert a['k'] == '100037_uniform' and min(abs(first(s)) for s in long) > .47 and sum(s['check']['reported'] < 0 for s in B) == 2, [first(s) for s in B]; D = sols(bm, 'difference')
    R = J('rotacao_vigas.json'); assert all(r['predicted'] > 0 for r in R.values()) and {r['solve'] > 0 for r in R.values()} == {True, False} == {first(s) > 0 for s in D}; rot = 100*max(r['predicted'] for r in R.values())
    N['v_hard_text'] = rf"""Stopping the first solve early only widened the range. After two iterations its compliance was {100*min(-first(s) for s in s2):.0f} to {math.ceil(100*max(-first(s) for s in s2))}\% too low, and the checked value still erred by at most {pc(max(abs(err(s)) for s in s2))}\%. The check also held when the direct form was used in both solves, because the products in JavaScript alone decide the limits. Its largest error in this test, {pc(err(a))}\%, occurred on the uniform field of file 100037, where the first solve had erred by {100*first(a):.0f}\%, and a distance of {pc(dist(a))}\% between the limits revealed it.

Slender beams were the hardest case. From a length of 160 voxels on, the direct form gave compliances that were wrong by {100*min(abs(first(s)) for s in long):.0f}\% or more, two of them negative, yet the checked value erred by at most {pc(max(abs(err(s)) for s in B))}\%. The distance between the limits then approached the compliance itself, which shows that the first solution was useless. The difference form erred by up to {pc(max(abs(first(s)) for s in D))}\%, with both signs. The energy that the rounded matrix assigns to rotations (Section~\ref{{sec:operator}}) predicts up to {rot:.3f}\%, always positive, so it accounts for only part of this error."""
p = J('perfil.json')
if p: N['v_cost_text'] = rf"""The check costs more than the solve that it verifies. On the M4, it took {min(r['check'] for r in p.values())/1e3:.1f} to {max(r['check'] for r in p.values())/1e3:.1f}~s on the five files of the precision study, against {min(r['solve'] for r in p.values())/1e3:.1f} to {max(r['solve'] for r in p.values())/1e3:.1f}~s for one solve from zero. One product in JavaScript took {min(r['product'] for r in p.values()):.0f} to {max(r['product'] for r in p.values()):.0f}~ms, acceptable twice at the end of a run but not at every CG iteration."""
if len(rows) == len(sets):
    h = sorted({(s['k'], s['rr']) for s in every if s['rr'] > 1e-10}, key=lambda t: t[1]); note.append('reference above 1e-10: '+str(h)); a = sum(not k.startswith(('beam', 'loose')) for k, _ in h); beams = sum(k.startswith('beam') for k, _ in h); N['v_refnote'] = f"{['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'][len(h)]} references, among them those of the {['', 'one', 'two', 'three', 'four'][beams]} longest beams, stalled at residuals of up to $4\\times10^{{-8}}$."; assert h[-1][1] < 4e-8 and a < 5
g = J('negativos.json'); sl = J('solidos_guard.json'); s0 = J('../verification/solidos.json')
if g:
    a = [g['obs_'+i] for i in ('60745', '150242', '100037', '39202')]; c = sorted(r['first'][3] for r in a); assert c == [1, 1, 2, 3] and all(r['first'][0]+1 == r['first_difference_from_ours'] and r['first'][1] == 0 and r['tight_remaining'] == 0 and r['same_as_reference'] == r['steps'] for r in a); N['v_negcount'] = 'one to three'
    f = g['obs_60222']; assert f['first'][1] == 889 and f['first'][3] == 845 and f['same_as_reference'] == f['steps']; N['v_60222n'] = '889'; h = g['guard_60222']; assert h['steps'] == 200 and h['volume'] == [.4, .4]; N['v_60222e'] = up(h['worst_vs_ours_percent'], 3)
    q = [g['guard_'+i] for i in ('60745', '150242', '100037', '39202')]
    if all(r['done'] and r['steps'] == 200 for r in q) and len(sl) == 5:
        e = up(max(r['worst_vs_ours_percent'] for r in q), 3); jg = [sl[i]['J']['ref-xl'] for i in ('60745', '150242', '100037', '39202')]; note.append('guard x ours, J '+str(jg)); N['v_guard_text'] = rf"""With the square root protected, the history of \XL{{}} stayed within {e}\% of that of the present solver during the 200 steps of the four files, and the final designs overlapped by at least {math.floor(1000*min(jg))/1000:.3f}."""
        N['v_concl_guard'] = rf"""In the remaining files the tolerance of the filter of \XL{{}} had left sensitivities of the wrong sign, and the agreement returned, within {e}\%, when the square root of its update was protected."""
        x = J('solidos_xl.json'); o = [x[i]['J_guard_reference'] for i in ('60745', '150242', '100037', '39202')]; dc = [100*abs(s0[i]['C']['ref']['C64']/sl[i]['C']['ref']['C64']-1) for i in ('60745', '150242', '100037', '39202')]; note.append(f'reference x guard: J {o}, C {dc}')
        N['v_effect_text'] = rf"""In the four files, the designs of \XL{{}} with and without the protection overlapped by {min(o):.3f} to {max(o):.3f}, although their compliances differed by at most {up(max(dc), 2)}\%."""
x = J('exemplos.json')
if x:
    assert all(r['check']['met'] and abs(r['check']['compliance']/r['C64']-1) < 1e-12 for r in x.values()); L, K = x['lug_full'], x['crank_two']
    assert f"{L['check']['compliance']:.4f}" == '0.2286'; N['v_crank_text'] = rf"""The check gave a compliance of {K['check']['compliance']:.5f} for the binary design, with its limits less than $10^{{-6}}$\% apart."""; assert all(100*dist({'check': r['check']}) < 1e-6 for r in (L, K))
json.dump(N, open(H/'numeros28.json', 'w'), indent=1, ensure_ascii=False); (H/'numeros28.txt').write_text('\n'.join(note)+'\n'); print('\n'.join(note)); print(len(N), 'numbers'); [print(k, '=', v[:700]) for k, v in N.items()]
