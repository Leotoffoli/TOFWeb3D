"""Item AB: medians and ranges of the three rounds. Usage: python3 out/painel38/resumo38.py  (writes out/painel38/num38.json)"""
import glob, json, os, statistics as st; from pathlib import Path
Q = 'out/painel38/'; J = lambda f: json.loads(Path(f).read_text()); old = 'out/painel33/familia_chrome/'; P = {}
ORDER = ['cantilever', 'mbb', 'lbeam', 'bridge', 'bracket', 'lug', 'crank']
for f in sorted(glob.glob(old+'*.json')):
    i = os.path.basename(f)[:-5]; o = J(f); r = [J(f'{Q}r{k}/{i}.json') for k in (1, 2, 3) if os.path.exists(f'{Q}r{k}/{i}.json')]; good = [x for x in r if not x.get('error') and not x['hidden']]
    same = all(open(f'{Q}r{k}/{i}.occ', 'rb').read() == open(old+i+'.occ', 'rb').read() for k in (1, 2, 3) if os.path.exists(f'{Q}r{k}/{i}.occ')); eq = all([h[:5] for h in x['hist']] == [h[:5] for h in o['hist']] and x['binary']['C'] == o['binary']['C'] for x in good)
    s, c = [x['seconds'] for x in good], [x['checkSeconds'] for x in good]
    P[i] = dict(name=o['name'], q=o['q'], mode=o['mode'], n=len(good), failed=len(r)-len(good), times=s, median=st.median(s), low=min(s), high=max(s), spread=(max(s)-min(s))/st.median(s), check=st.median(c), checks=c, earlier=o['seconds'], earlier_check=o['checkSeconds'], same_design=same, same_history=eq)
g = [json.loads(Path(f'{Q}p{k}/runs.json').read_text())[0] for k in (1, 2, 3) if os.path.exists(f'{Q}p{k}/runs.json')]; ck = lambda k: [r['clocks'][k]/1000 for r in g]
tv = [Path(f'{Q}p{k}/two_design.TopVoxel').read_bytes() for k in (1, 2, 3)]; q0 = [p for p in glob.glob('out/painel33/pagina33/d384/*.TopVoxel')]
page = dict(click=[r['click_to_result_s'] for r in g], voxel=ck('before'), design=ck('design'), drawing=ck('preview'), draws=[r['clocks']['draws'] for r in g], surface=ck('surface'), check=ck('check'), same=len(set(tv)) == 1, same_as_item_Q=[Path(p).read_bytes() == tv[0] for p in q0], shown=[next(x for x in r['numbers'] if x.startswith('Time')) for r in g], errors=[r['errors'] for r in g])
page['rest'] = [t-a-b-c-d for t, a, b, c, d in zip(page['click'], page['voxel'], page['design'], page['surface'], page['check'])]; page['median'] = {k: st.median(page[k]) for k in ('click', 'voxel', 'design', 'drawing', 'surface', 'check', 'rest')}
pairs = sorted({k.rsplit('_', 1)[0] for k in P}); speed = {k: P[k+'_one']['median']/P[k+'_two']['median'] for k in pairs}
Path(Q+'num38.json').write_text(json.dumps(dict(parts=P, page=page, speed=speed), indent=1))
for k, v in P.items(): print(f"{k:26s} n {v['n']} {[round(x, 1) for x in v['times']]} median {v['median']:.1f} spread {100*v['spread']:.0f}% earlier {v['earlier']:.1f} check {v['check']:.1f} design {v['same_design']} history {v['same_history']}")
print(json.dumps(page, indent=0)); print({k: round(v, 2) for k, v in speed.items()})
