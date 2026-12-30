# Item A: histories of TOP3D_XL with only the tolerance of the filter changed, against the reference log and our run (negative values set to zero)
import re, json, csv; from pathlib import Path
H=Path(__file__).resolve().parent; R={}; out={}
for r in csv.DictReader(open(H/'../reference_history.csv')): R.setdefault(r['file'],[]).append(float(r['compliance']))
for i in ('39202','60745','100037','150242','60222'):
    t=open(H/f'xl/tight_{i}.log',errors='replace').read(); h=[(float(a),float(b)) for a,b in re.findall(r'It\.:\s*\d+ Obj\.:\s*(\S+) Vol\.:\s*(\S+)',t)]
    our=[c[0] for c in json.load(open(H/f'../verification/xl/{i}_xl.json'))['hist']]; n=min(len(h),len(our)); e=[100*abs(h[k][0]/our[k]-1) for k in range(n)]; f=[100*abs(h[k][0]/R[i][k]-1) for k in range(min(n,len(R[i])))]
    first=next((k+1 for k,v in enumerate(e) if v>.01),None); firstr=next((k+1 for k,v in enumerate(f) if v>.01),None)
    out[i]={'steps':len(h),'worst_vs_ours_percent':max(e),'at_step':e.index(max(e))+1,'first_step_above_0.01_vs_ours':first,'worst_vs_reference_percent':max(f),'first_step_above_0.01_vs_reference':firstr,'volume':[min(v for _,v in h),max(v for _,v in h)]}; print(i,out[i])
json.dump(out,open(H/'tight.json','w'),indent=1)
