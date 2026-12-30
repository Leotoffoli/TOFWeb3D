"""Numbers and sentences of item AA of PROTOCOL.md, from the records. Usage: python3 resumo36.py   (writes numeros36.json and resumo36.txt beside it)"""
import json, statistics as st; from pathlib import Path
Q = Path(__file__).parent; J = lambda f: json.loads(Path(f).read_text()); med = st.median; log = []; say = lambda *a: (print(*a), log.append(' '.join(map(str, a)))); N = {}
NAME = {'cantilever': 'Cantilever', 'mbb': 'MBB beam', 'lbeam': 'L-shaped beam', 'bridge': 'Bridge', 'bracket': 'Bracket', 'lug': 'Lug', 'crank': 'Bell crank'}
def load(dev, files):
    R = {}
    for q in (Q/dev).glob('*_r[12].json'):
        r = J(q)
        if r['name'].startswith('thingi_') == files: R[r['name'], r['mode'], r['kernel'], r['round']] = r
    names = sorted({k[0] for k in R}); full = [n for n in names if all((n, m, k, i) in R for m in ('one', 'two') for k in ('K0', 'K1') for i in (1, 2))]; return R, names, full
S = {}
for dev, files in (('m4', True), ('rtx3060', True), ('m4', False)):
    if not (Q/dev).exists(): continue
    R, names, full = load(dev, files); fail = sorted({q.name.split('_')[2] for q in (Q/dev).glob('failed_*')}) if files else []; key = dev+('' if files else ' parts'); s = S[key] = {'n': len(full), 'failed': fail, 'not complete': [n for n in names if n not in full]}
    for m in ('one', 'two'):
        t = {n: [(R[n, m, k, 1]['seconds']+R[n, m, k, 2]['seconds'])/2 for k in ('K0', 'K1')] for n in full}; q = {n: b/a for n, (a, b) in t.items()}; v = list(q.values())
        cg = {n: [sum(h[3] for h in R[n, m, k, 1]['hist']) for k in ('K0', 'K1')] for n in full}; C = [abs(R[n, m, 'K1', 1]['C']/R[n, m, 'K0', 1]['C']-1) for n in full]; same = all(R[n, m, k, 1]['C'] == R[n, m, k, 2]['C'] for n in full for k in ('K0', 'K1'))
        big = [x for n, x in q.items() if R[n, m, 'K0', 1]['nAct'] >= 2.5e5]; small = [x for n, x in q.items() if R[n, m, 'K0', 1]['nAct'] < 2.5e5]
        s[m] = {'ratio': [min(v), med(v), max(v)], 't': t, 'q': q, 'cg': max((abs(b-a) for a, b in cg.values()), default=0), 'dC': max(C), 'rounds equal': same, 'misses': sum(r['misses'] for (n, mm, k, i), r in R.items() if mm == m), 'medians': [med(a for a, b in t.values()), med(b for a, b in t.values())], 'slower': sum(x > 1 for x in v), 'from 0.25 million': [len(big), med(big) if big else None], 'smaller': [len(small), med(small) if small else None]}
        say(key, m, 'n', len(full), 'ratio', [round(x, 3) for x in s[m]['ratio']], 'median times', [round(x, 2) for x in s[m]['medians']], 'slower in', s[m]['slower'], 'largest difference of iterations', s[m]['cg'], 'largest relative difference of C', f"{s[m]['dC']:.1e}", 'two rounds equal', same, 'misses', s[m]['misses'], 'big/small', s[m]['from 0.25 million'], s[m]['smaller'])
    say(key, 'failed', fail, 'not complete', s['not complete'])
for key, f in (('m4', 'julga_m4.json'), ('rtx3060', 'julga_rtx3060.json'), ('m4 parts', 'julga_parts.json')):
    P_ = [Q/f] if (Q/f).exists() else sorted(Q.glob(f.replace('.json', '_[0-9].json')))
    if not P_: continue
    G = {}; [G.update(J(x)) for x in P_]; e = {k: [abs(v['error']) for n, v in G.items() if n.endswith(f'_{k}_r1') and 'error' in v] for k in ('K0', 'K1')}; o = [v for v in G.values() if 'overlap' in v]; S[key]['error'] = {k: max(v) for k, v in e.items() if v}; S[key]['overlap'] = min(v['overlap'] for v in o); S[key]['dbin'] = max(abs(v['ratio']-1) for v in o)
    say(key, 'fields', {k: len(v) for k, v in e.items()}, 'largest error (%)', S[key]['error'], 'residuals', max((v.get('relres64', 0) for v in G.values()), default=0), 'least overlap', S[key]['overlap'], 'largest change of the binary compliance', S[key]['dbin'], 'checks', all(v.get(k, True) for v in G.values() for k in ('binaryMet', 'binaryHolds', 'filteredMet', 'filteredHolds')))
(Q/'resumo36.txt').write_text('\n'.join(log)+'\n'); (Q/'dados36.json').write_text(json.dumps(S, indent=1, default=str))
if (Q/'textos36.py').exists(): exec((Q/'textos36.py').read_text())
