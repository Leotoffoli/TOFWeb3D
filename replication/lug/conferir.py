from scipy import ndimage as nd
import numpy as np,json
from pathlib import Path
def read(name):
 lines=Path(name+'.TopVoxel').read_text().splitlines()
 def block(key):
  i=next(i for i,l in enumerate(lines) if l.startswith(key+':'))
  return lines[i+1:i+1+int(lines[i].split(':')[1])]
 def arr(key):
  a=np.zeros(64*112*80,bool); idx=np.array(block(key),int)-1
  a[idx]=True
  assert a.sum()==len(idx)
  return a.reshape(64,112,80).transpose(1,2,0)[:,::-1,:]
 return arr('Solid voxels'),arr('Passive elements'),np.loadtxt(block('Fixations')),np.loadtxt(block('Loads'))
a,p,f,l=read('olhal')
b,q,g,m=read('otimizado')
assert np.array_equal(p,q) and np.array_equal(f,g) and np.array_equal(l,m) and not (b&~a).any() and not (p&~b).any()
c,n=nd.label(b)
counts=np.bincount(c.ravel())[1:]
main=c==(counts.argmax()+1)
def linked(mask,rows):
 nodes=np.zeros((113,81,65),bool)
 for i,j,k in np.ndindex(2,2,2):nodes[i:i+112,j:j+80,k:k+64]|=mask
 return nodes[:,::-1,:].transpose(2,0,1).flatten()[rows[:,0].astype(int)-1].sum()
h=json.loads(Path('otimizado_hist.json').read_text())
r=h['hist']
x=np.fromfile('otimizado_xphys.bin','<f4').reshape(a.shape)
assert np.all(np.isfinite(x)) and np.all(x[p]==1) and np.all(x[~a]==0)
print('Volume inicial, binário, passivo, fração binária, fração filtrada',a.sum(),b.sum(),p.sum(),b.sum()/a.sum(),x.sum(dtype=float)/a.sum())
print('Componentes 6-conexos',n,sorted(counts.tolist(),reverse=True)[:15])
print('Nós ligados ao maior componente, apoios e carga',linked(main,f),len(f),linked(main,l),len(l),'resultante',l[:,1:].sum(axis=0))
print('Tempo, passos, CG total, pior resíduo, C inicial, C final, variação final',h['total_s'],len(r),sum(t['cg'] for t in r),max(t['relres'] for t in r),r[0]['c'],r[-1]['c'],r[-1]['change'])
for name,v in [('antes',a),('depois',b)]:
 Path(name+'.bits').write_bytes(np.packbits(v).tobytes())
