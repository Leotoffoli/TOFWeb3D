# Item I of PROTOCOL.md: records of the Dell -> dell_chrome.json (as the sets of item G) and dell_time.json (times and examples). Usage: python3 dell_page/dell29.py
import json, statistics as st; from pathlib import Path
Q = Path(__file__).resolve().parent.parent; J = lambda p: json.load(open(p)); R = Q/'dell_page/r'; B, F = J(Q/'binary.json'), J(Q/'field.json'); num = lambda t: float(t.replace('.', '').replace(',', '.')) if ',' in t else float(t)
out = {}; files = {}; hidden = []
for p in sorted(R.glob('check_1_*.json')):
    r = J(p); i = r['id']; more = [J(R/f'check_{k}_{i}.json') for k in (2, 3) if (R/f'check_{k}_{i}.json').exists()]; hidden += [q['id'] for q in (r, *more) if q['hidden']]
    for n, ref in (('binary', B), ('field', F)): q = r[n]; out[f'{n}_{i}'] = dict(n=r['nAct'], ref=ref[f'{n}_{i}']['ref'], sol={n: dict(rec=q['analysis'].get('relres'), cg=q['analysis'].get('cg'), check=q['check'], ms=q['ms_check'], ms_solve=q['ms_solve'], ms_product=q['ms_product'], hidden=r['hidden'])})
    b = [r['binary'], *(q['binary'] for q in more)]; assert len({q['check']['compliance'] for q in b}) == 1, 'rounds differ: '+i
    files[i] = dict(n=r['nAct'], rounds=len(b), check=st.median(q['ms_check'] for q in b), solve=st.median(q['ms_solve'] for q in b), product=st.median(q['ms_product'] for q in b), all=[[q['ms_check'], q['ms_solve'], q['ms_product']] for q in b])
json.dump(out, open(Q/'dell_chrome.json', 'w'), indent=1)
old = {(r['example'], r['run']): r for r in J(Q/'../page/dell_examples.json')['runs']}; names = list(dict.fromkeys(k[0] for k in old)); ex = []
for p in sorted(R.glob('ex_*.json')):
    r = J(p); o = old[(names[r['index']], r['run'])]; assert r['material'] == o['material'] and r['layers'] == o['preserved_layers']; hidden += [p.stem] if r['hidden'] else []
    ex.append(dict(example=names[r['index']], run=r['run'], when=r['when'], material=r['material'], preserved_layers=r['layers'], voxels_longest_side=o['voxels_longest_side'], seconds=r['seconds'], seconds_without_check=o['seconds'], filtered_compliance=num(r['numbers'][0]), filtered_compliance_M4=o['filtered_compliance_M4'], checked_compliance=num(r['numbers'][1]), distance=r['numbers'][2], alerts=[n for n in r['notes'] if n.startswith('bad')]))
m = [J(p) for p in sorted(R.glob('machine_*.json'))]; json.dump(dict(device=m[-1] if m else None, note='Chrome on the Dell, 27 December 2026; page with the check included; seconds from the click to the result; milliseconds in files', examples=ex, files=files), open(Q/'dell_time.json', 'w'), indent=1)
print(len(ex), 'example runs;', len(files), 'files, rounds', sorted({f['rounds'] for f in files.values()}), '; window left the foreground in', hidden)
for n in names: print(n, [(round(r['seconds'], 1), round(r['seconds_without_check'], 1)) for r in ex if r['example'] == n], {(r['filtered_compliance'] == r['filtered_compliance_M4']) for r in ex if r['example'] == n}, {(r['checked_compliance'], r['distance']) for r in ex if r['example'] == n})
