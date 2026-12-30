"""Item A of PROTOCOL.md: summary of the runs at five volume fractions. Usage: python3 volume32.py -> volume.json"""
import json, glob, statistics as st, csv, os
Q='replication/webgpu_cost_and_parts/'; R={}
for f in glob.glob(Q+'volume/*.json'):
    d=json.load(open(f)); R[(d['id'],d['V'])]=d
ids=sorted({k[0] for k in R},key=lambda i:R[(i,.4)]['nAct']); Vs=[.2,.3,.4,.5,.6]; out={'n':len(ids),'by':{}}
main={}
for f in glob.glob('replication/series/m4/1_full_thingi_*.json'):
    d=json.load(open(f)); main[os.path.basename(f)[14:-5]]=d
def last(d): return d['hist'][-1][0] if isinstance(d['hist'][-1],list) else None
ctl=[]
for i in ids:
    m=main[i]; c=m['hist'][-1][m['columns'].index('c')]
    ctl.append((abs(last(R[(i,.4)])/c-1)*100,i))
print('controle: maior diferença %.5f%% em %s'%max(ctl)); out['control_max_percent']=max(ctl)[0]
for V in Vs:
    g=[];k=[];loose=[];kf=[]
    for i in ids:
        d=R[(i,V)]; C=last(d); S=R[(i,.4)]['solid']['C64']; B=d['binary'].get('C64')
        if B is None: loose.append((i,d['binary']['loose'])); continue
        g.append((100*(1-B/C),i)); k.append((S/B,i)); kf.append(S/C)
    g.sort(); k.sort(); out['by'][V]=dict(n=len(g),loose=loose,gap_median=st.median(x for x,_ in g),gap_min=g[0],gap_max=g[-1],kept_median=st.median(x for x,_ in k),kept_min=k[0],kept_max=k[-1],over7=[i for x,i in g if x>7],misses=sum(R[(i,V)]['misses'] for i in ids))
    o=out['by'][V]; print(V,'n',o['n'],'soltas',loose,'lacuna med %.2f min %.2f %s max %.2f %s'%(o['gap_median'],*o['gap_min'],*o['gap_max']),'rigidez med %.3f min %.3f %s max %.3f'%(o['kept_median'],*o['kept_min'],o['kept_max'][0]),'falhas de tolerância',o['misses'])
out['files']={i:{str(V):[last(R[(i,V)]),R[(i,V)]['binary'].get('C64'),R[(i,.4)]['solid']['C64']] for V in Vs} for i in ids}
mono=[i for i in ids if any((R[(i,a)]['binary'].get('C64') or 9e9)<(R[(i,b)]['binary'].get('C64') or 0) for a,b in zip(Vs,Vs[1:]))]; print('não monotônicas:',mono); json.dump(out,open(Q+'volume.json','w'),indent=1)
