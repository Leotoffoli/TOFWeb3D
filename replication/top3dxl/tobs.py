# Tight filter in the update, plus the counting statements of the observed copy. Usage: python3 tobs.py <observed copy> <out dir>
import os, sys
s=open(sys.argv[1],newline='').read(); a="tar = Solving_PCG(@MatTimesVec_matrixFree_B, PtV, src, tol_/10, maxIT_, [0 0]);"; assert s.count(a)==1; os.makedirs(sys.argv[2],exist_ok=True); open(sys.argv[2]+'/TOP3D_XL.m','w',newline='').write(s.replace(a,a.replace('tol_/10','1e-12')))
