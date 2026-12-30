# Item A of PROTOCOL.md: histories of the observed and guarded runs of TOP3D_XL, against its reference logs and against our runs with negative values set to zero.
import re, json, os, csv
H=os.path.dirname(os.path.abspath(__file__)); REF={}
for r in csv.DictReader(open(f'{H}/../reference_history.csv')): REF.setdefault(r['file'],[]).append((float(r['compliance']),float(r['volume_fraction'])))
obj=lambda f:[(float(a),float(b)) for a,b in re.findall(r'It\.:\s*\d+ Obj\.:\s*(\S+) Vol\.:(\S+)',open(f,errors='replace').read())]
neg=lambda f:[(int(a),int(b),float(c),int(d),float(e),float(s),float(x),int(t),float(u)) for a,b,c,d,e,s,x,t,u in re.findall(r'Neg\.:\s*(\d+) energies (\d+) (\S+) filtered (\d+) (\S+) scale (\S+) density (\S+) tight (\d+) (\S+)',open(f,errors='replace').read())]
out={}
for d in sorted(os.listdir(H+'/xl')):
    f=f'{H}/xl/{d}/run.log'
    if not os.path.exists(f): continue
    kind,i=d.split('_'); h=obj(f); done=os.path.exists(f'{H}/xl/{d}/FIM'); r=out[d]={'steps':len(h),'done':done}
    our=[c[0] for c in json.load(open(f'{H}/../verification/xl/{i}_xl.json'))['hist']]
    if kind=='obs':
        r['same_as_reference']=sum(a[0]==b[0] and a[1]==b[1] for a,b in zip(h,REF[i])); N=neg(f); ev=[n for n in N if n[3]>0 or n[1]>0]; r['events']=len(ev); r['first']=ev[0] if ev else None; r['steps_with']=[n[0] for n in ev][:12]; r['tight_remaining']=sum(n[7]>0 for n in ev)
        first=[k+1 for k,(a,b) in enumerate(zip(h,our)) if abs(a[0]/b-1)>1e-4]; r['first_difference_from_ours']=first[0] if first else None
    else:
        e=[abs(a[0]/b-1) for a,b in zip(h,our)]; k=e.index(max(e)); r['worst_vs_ours_percent']=100*e[k]; r['at_step']=k+1; r['volume']=[min(v for _,v in h),max(v for _,v in h)]
    print(d,r)
json.dump(out,open(H+'/negativos.json','w'),indent=1)
