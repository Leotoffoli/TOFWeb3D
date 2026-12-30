"""Summary of item W: the runs on the Dell (r/) against those of Chrome on the M4 (m4/, one run of the same page). Usage: python3 resumo33.py -> exemplos.json"""
import glob, json, statistics as st; from pathlib import Path
D = Path(__file__).resolve().parent; J = lambda p: json.loads(Path(p).read_text())
def solid(t): L = t.split('\n'); i = next(k for k, l in enumerate(L) if l.startswith('Solid voxels')); return frozenset(L[i+1:i+1+int(L[i].split(':')[1])])
KEY = {'Cantilever': 'cantilever', 'Viga MBB': 'mbb', 'Viga em L': 'lbeam', 'Ponte': 'ponte', 'Biela': 'biela', 'Suporte': 'suporte', 'Balancim': 'balancim', 'MBB beam': 'mbb', 'L-beam': 'lbeam', 'Bridge': 'ponte', 'Connecting rod': 'biela', 'Bracket': 'suporte', 'Bell crank': 'balancim'}
o = {}
for p in sorted(D.glob('r/ex_*.json'))+sorted(D.glob('r/big_*.json')):
    r = J(p); k = KEY[r['example']]+('_192' if r['large'] else ''); q = solid(J(D/'m4'/(p.stem[:-2 if '_again' not in p.stem else -8]+'_1.json'))['design']); s = solid(r['design']); n = dict(zip(['filtered', 'part', 'check', 'steps', 'change', 'residual', 'voxels', 'time', 'gpu'], r['numbers']))
    e = o.setdefault(k, {'click_to_result_s': [], 'optimization_s': [], 'overlap_m4': [], 'numbers': n, 'notes': r['notes'], 'hidden': [], 'errors': [], 'equal_runs': True}); e['equal_runs'] &= e.setdefault('_d', s) == s and n['filtered'] == e['numbers']['filtered']
    e['click_to_result_s'].append(round(r['seconds'], 2)); e['optimization_s'].append(float(n['time'].split()[0].replace(',', '.'))); e['overlap_m4'].append(len(s & q)/len(s | q)); e['hidden'].append(r['hidden']); e['errors'] += r['errors']; e['same_compliance_m4'] = n['filtered'] == J(D/'m4'/(p.stem.split('_')[0]+'_'+p.stem.split('_')[1]+'_1.json'))['numbers'][0]
for e in o.values(): del e['_d']
(D/'exemplos.json').write_text(json.dumps(o, indent=1, ensure_ascii=False)); print(*(f"{k:13s} {e['click_to_result_s']} otim {e['optimization_s']} J {min(e['overlap_m4']):.4f} iguais {e['equal_runs']} compliance M4 {e['same_compliance_m4']} fora {any(e['hidden'])} erros {len(e['errors'])} {[x.split(':')[0] for x in e['notes']]}" for k, e in o.items()), sep='\n')
print('machine', [J(p) for p in sorted(D.glob('r/machine_*.json'))][-1])
