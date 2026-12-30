# Summary of items E4 and E5 from the records. Usage: python3 resumo_outros.py <dir> -> <dir>/resumo.json
import json, pathlib, statistics as st, sys
D = pathlib.Path(sys.argv[1]); J = lambda f: json.loads(f.read_text()); med = st.median; out = {'E4': [], 'E5': []}
runs = lambda pre: [J(f) for r in (1, 2, 3) if (f := D/f'{pre}_{r}.json').exists()]
def row(pre):
    R = runs(pre); ok = [r for r in R if not r.get('error')]
    if not ok: return {'runs': len(R), 'error': [r.get('error') for r in R]}
    c = [J(f) for r in (1, 2, 3) if (f := D/f'{pre}_{r}.c64.json').exists()]; h = [r['hist'] for r in ok]
    o = {'runs': len(ok), 's': med(r['seconds'] for r in ok), 'all_s': [round(r['seconds'], 3) for r in ok], 'steps': ok[0]['steps'], 'per_step': med(r['seconds']/r['steps'] for r in ok), 'binary': [q['binary'] for q in c], 'solids': [q['solids'] for q in c], 'detached': [q['design']['detached'] for q in c], 'loose': [q['design']['loose'] for q in c], 'grey': [round(q['grey'], 4) for q in c], 'volume': [round(q['volume'], 5) for q in c]}
    if 'cg' in ok[0]: o |= {'cg': ok[0]['cg'], 'worst': max(r['worst'] for r in ok)}
    if c and 'field' in c[0]: o |= {'field': [q['field'] for q in c], 'shown': [q.get('shownUnit', q['shown']) for q in c], 'residual': [q.get('residual') for q in c]}
    if 'engine' in ok[0]: o |= {'engine': [r['engine'] for r in ok], 'change': ok[0]['hist'][-1][3]}
    return o
for q in (1, 2, 4): out['E4'].append({'grid': [64*q, 32*q, 32*q], 'parts': row(f'parts_{q}'), 'tof': row(f'tof4_{q}'), 'tof_fine': row(f'tof4f_{q}')})
for g in ([64, 32, 32], [200, 60, 25], [128, 64, 64], [256, 128, 128]): out['E5'].append({'grid': g, 'fea': row(f'fea_{g[0]}'), 'tof': row(f'tof5_{g[0]}')})
(D/'resumo.json').write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=None))
