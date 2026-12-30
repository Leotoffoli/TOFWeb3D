# Item A: copy of TOP3D_XL.m with one change, the tolerance of the Helmholtz solve in the filter. Usage: python3 tight.py <TOP3D_XL.m> <out dir>
import hashlib, os, sys
src, out = sys.argv[1:3]; raw = open(src, 'rb').read(); assert hashlib.sha256(raw).hexdigest().startswith('ed9c832f'); s = raw.decode()
a = "tar = Solving_PCG(@MatTimesVec_matrixFree_B, PtV, src, tol_/10, maxIT_, [0 0]);"; assert s.count(a) == 1
os.makedirs(out, exist_ok=True); open(out + '/TOP3D_XL.m', 'w', newline='').write(s.replace(a, a.replace('tol_/10', '1e-12')))
