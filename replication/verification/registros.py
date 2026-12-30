# Item H of PROTOCOL.md: counts taken from the existing records of the 27 files and of the refined grids.
import json,glob,statistics as st,sys
from pathlib import Path
import numpy as np
R=Path(sys.argv[1]) if len(sys.argv)>1 else Path('..'); out={}
# time per design step on the Dell, single grid: constant + slope x CG iterations, least squares over steps 2 to 60 of the three runs
sh=[]
for f in sorted((R/'series/dell').glob('1_full_*.json')):
    T=[];first=[];tot=[]
    for k in (1,2,3):
        d=json.load(open(str(f).replace('/1_full',f'/{k}_full'))); h=np.array(d['hist'],float); T.append(h[1:,[3,5]]); first.append(h[0,5]); tot.append(h[:,5].sum())
    T=np.vstack(T); A=np.c_[np.ones(len(T)),T[:,0]]; (a,b),*_=np.linalg.lstsq(A,T[:,1],rcond=None); r2=1-((T[:,1]-A@[a,b])**2).sum()/((T[:,1]-T[:,1].mean())**2).sum() if T[:,1].std() else 0
    n=d['nAct']; m=np.mean(tot); sh.append(dict(id=f.stem.split('_')[-1],n=n,a=a,b=b,r2=r2,first=np.mean(first)/m,it=b*T[:,0].sum()/3/m,fix=59*a/m))
for k in ('first','it','fix'): v=[s[k] for s in sh]; print(k,'median %.1f%%, from %.1f to %.1f%%'%(100*st.median(v),100*min(v),100*max(v))); out[k]=[st.median(v),min(v),max(v)]
print('ms per iteration and million active voxels: median %.1f'%st.median(s['b']/s['n']*1e6 for s in sh),'; constant ms per step and million: %.1f'%st.median(s['a']/s['n']*1e6 for s in sh))
# design steps that needed no iteration, and spread between the devices over all steps
for m in ('full','site'):
    z=t=0; dev=0; wh=None
    for f in sorted((R/'series/dell').glob(f'1_{m}_*.json')):
        a=json.load(open(f))['hist']; b=json.load(open(R/'series/m4'/f.name))['hist']; z+=sum(h[3]==0 for h in a); t+=len(a)
        for i,(x,y) in enumerate(zip(a,b)):
            e=abs(x[1]/y[1]-1)
            if e>dev: dev,wh=e,(f.stem,i+1)
    print(m,'steps without iteration',z,'of',t,'; Dell x M4, all steps: at most %.4f%% %s'%(100*dev,wh)); out['zero_'+m]=[z,t]; out['dev_'+m]=dev
g=[]
for f in sorted((R/'checks/refined').glob('*.json')):
    d=json.load(open(f)); g+=[(k,s.get('err_g') or s.get('g') or s.get('dc')) for k,s in d.items() if isinstance(s,dict)]
print('refined records, keys:',list(json.load(open(f)).keys())[:6]); json.dump(out,open('replication/verification/registros.json','w'),indent=1)
