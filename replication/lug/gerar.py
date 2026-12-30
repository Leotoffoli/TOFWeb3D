import numpy as np
from scipy import ndimage as nd
nx,ny,nz=112,80,64
x,y,z=np.ogrid[-55.5:56.,.5:80.,-31.5:32.]
bolt=np.hypot(abs(x)-43,abs(z)-20)
eye=np.hypot(x-10,y-61)
base=(y<9)&(np.hypot(np.maximum(abs(x)-46,0),np.maximum(abs(z)-22,0))<10)
t=np.clip((y-9)/52,0,1)
body=(abs(x-10*t)<53-34*t)&(abs(z)<29-14*t)&((y<61)|(eye<19))
solid=(base|body)&(eye>=10)&(bolt>=5)&((y<9)|(bolt>=10.5))
pas=solid&(((bolt<10)&(y<9))|((eye<15)&(abs(z)<15)))
def nodes(m):
 a=np.zeros((nx+1,ny+1,nz+1),bool)
 for i,j,k in np.ndindex(2,2,2):a[i:i+nx,j:j+ny,k:k+nz]|=m
 return a
X,Y,Z=np.ogrid[-56:57,0:81,-32:33]
B=np.hypot(abs(X)-43,abs(Z)-20)
fixed=nodes(pas)&(Y==0)&(B>=5)&(B<=9)
inner=nodes(pas)&nodes(np.broadcast_to(eye<10,solid.shape))&(abs(Z)<15)
# Unit oblique resultant in the plane of the eye, tapered over the bearing surface.
import sys; dx,dy=map(float,sys.argv[1:3])
w=np.maximum(0,(X-10)*dx+(Y-61)*dy)*inner
w/=w.sum()
def elems(a):
 i,j,k=np.nonzero(a)
 return sorted(ny-j+ny*(i+nx*k))
def node(i,j,k):return ny+1-j+(ny+1)*(i+(nx+1)*k)
assert nd.label(solid)[1]==1 and nd.label(fixed)[1]==4 and np.isfinite(w).all()
with open(sys.argv[3],'w') as f:
 print('#Voxel Model for four-bolt lug demonstration\nVersion: 1.0\nResolution:',nx,ny,nz,file=f)
 print('Density values: 0',file=f)
 for name,a in [('Solid voxels',solid),('Passive elements',pas)]:
  print(name+':',a.sum(),file=f)
  f.write(''.join(f'{e}\n' for e in elems(a)))
 print('Fixations:',fixed.sum(),file=f)
 for i,j,k in zip(*np.nonzero(fixed)):print(node(i,j,k),1,1,1,file=f)
 print('Loads:',np.count_nonzero(w),file=f)
 for i,j,k in zip(*np.nonzero(w)):print(node(i,j,k),dx*w[i,j,k],dy*w[i,j,k],0,file=f)
print(solid.sum(),pas.sum(),fixed.sum(),np.count_nonzero(w),w.sum())
