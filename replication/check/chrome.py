# Items E and F of PROTOCOL.md: records of the browser against the references and the runs of Node.js -> g/chrome.json (as the sets of item G) and browser_time.json
import json; from pathlib import Path
H = Path(__file__).resolve().parent; J = lambda p: json.load(open(p)); B, F = J(H/'binary.json'), J(H/'field.json'); out = {}; cost = {}
for p in sorted((H/'browser/r').glob('1_check_*.json')):
    r = J(p); i = r['id']; b, f = B['binary_'+i], F['field_'+i]; sol = lambda q: dict(rec=q['analysis'].get('relres'), cg=q['analysis'].get('cg'), check=q['check'], ms=q['ms_check'], ms_solve=q['ms_solve'], hidden=r['hidden'])
    out['binary_'+i] = dict(n=r['nAct'], ref=b['ref'], sol=dict(binary=sol(r['binary']))); out['field_'+i] = dict(n=r['nAct'], ref=f['ref'], sol=dict(field=sol(r['field'])))
json.dump(out, open(H/'chrome.json', 'w'), indent=1)
# item F: two series in each environment, measured in turn on the same day; article = median of the three earlier runs in Node.js
for p in sorted((H/'chrome').glob('1_full_thingi_*.json')):
    r = J(p); i = r['part'][7:-9]; m = [H/f'chrome2/1_full_thingi_{i}.json', H/f'node/1_full_thingi_{i}.json', H/f'node/2_full_thingi_{i}.json']
    if not all(q.exists() for q in m): continue
    c2, n1, n2 = map(J, m); old = sorted(J(H/f'../series/m4/{k}_full_thingi_{i}.json')['seconds'] for k in (1, 2, 3))[1]; ch, no = [r['seconds'], c2['seconds']], [n1['seconds'], n2['seconds']]; C = [q['hist'][-1][1] for q in (r, c2, n1, n2)]
    cost[i] = dict(browser=ch, node=no, article=old, ratio=sum(ch)/sum(no), day=sum(no)/2/old, same=len(set(C)) == 1, C=C, cg=[q['cg'] for q in (r, c2, n1, n2)], misses=[q['misses'] for q in (r, c2, n1, n2)])
if cost: json.dump(cost, open(H/'browser_time.json', 'w'), indent=1)
print(len(out), 'check records;', len(cost), 'timed files')
