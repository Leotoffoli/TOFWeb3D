"""Separation of the two codes on grid A, with and without the average over the mirror plane in z. Usage: python3 sym.py -> sym.json"""
import json, numpy as np, os
C=os.path.dirname(os.path.abspath(__file__))+'/'; r=np.load(C+'refA_sum_tight.npz'); a=[q[0] for q in json.load(open(C+'w/A_1e-9.json'))['hist']]; b=[q[0] for q in json.load(open(C+'w/A_1e-9_sym.json'))['hist']]; A=100*np.abs(np.array(a)/r['c']-1); B=100*np.abs(np.array(b)/r['c']-1); o={'plain_%':{}, 'sym_%':{}, 'fields':{}}
for s in (1,2,5,10,12,14,16,18,20,25,30,40,60,100,150,200): o['plain_%'][s]=float(A[s-1]); o['sym_%'][s]=float(B[s-1]); print(s,'%.4f%%  sym %.4f%%'%(A[s-1],B[s-1]))
print('máx nos 60 primeiros: %.4f  sym %.4f; nos 200: %.4f sym %.4f'%(A[:60].max(),B[:60].max(),A.max(),B.max())); o['max60']=[float(A[:60].max()),float(B[:60].max())]; o['max200']=[float(A.max()),float(B.max())]; o['last_step_below_0.01']=[int(np.argmax(A>.01)),int(np.argmax(B>.01))]
top=lambda f:set(np.argsort(-f.ravel(),kind='stable')[:1440])
for s in (30,60,200): f=np.transpose(r['field'][s-1],(1,2,0)); w=np.fromfile(C+f'w/A_1e-9_sym_{s}.f32','<f4').reshape(60,20,4); P,Q=top(f),top(w); o['fields'][s]=[len(P&Q)/len(P|Q),float(np.abs(f-w).max())]; print(s,'J sym %.4f'%o['fields'][s][0],'max dif %.5f'%o['fields'][s][1],'assimetria ref %.2g'%np.abs(f-f[:,:,::-1]).max())
h=json.load(open(C+'w/A_1e-9.json'))['asym']; f=r['field']; R=np.abs(f-np.flip(f,1)).max(axis=(1,2,3)); o['asymmetry_web']={k:v for k,v in h}; o['asymmetry_ref']={i+1:float(v) for i,v in enumerate(R)}; o['first_step_above_0.1']=[next(k for k,v in h if v>.1),int(np.argmax(R>.1))+1]; print('assimetria acima de 0,1 no passo',o['first_step_above_0.1'])
json.dump(o,open(C+'sym.json','w'),indent=1); print(o['last_step_below_0.01'])
