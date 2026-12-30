# Item A of PROTOCOL.md: writes the observed and the guarded copy of TOP3D_XL.m. Usage: python3 instrument.py <TOP3D_XL.m> <out dir>
import hashlib, os, sys
src, out = sys.argv[1:3]; raw = open(src, 'rb').read(); assert hashlib.sha256(raw).hexdigest().startswith('ed9c832f'); s = raw.decode()
def edit(s, a, b, k=1): assert s.count(a) >= 1, a; i = s.index(a); return s[:i] + b + s[i + len(a):]
filt = "dc(:) = TopOpti_ConductPDEFiltering_matrixFree(x(:).*dc(:), PDEkernal4Filtering, diagPrecond4Filtering)./max(1e-3,x(:));"
upd = "xnew = max(0,max(x-move,min(1,min(x+move,x.*sqrt(-dc./dv/lmid)))));"
nl = '\r\n' if '\r\n' in s else '\n'
# observed: count and print only
o = edit(s, filt, nl.join(["raw_ = x(:).*dc(:); nce_ = sum(ceList(:)<0); mce_ = min(ceList(:));", filt,
  "neg_ = dc(:)>0; tight_ = TopOpti_ConductPDEFiltering_tight(raw_, PDEkernal4Filtering, diagPrecond4Filtering); cpx_ = 0;",
  "fprintf(' Neg.:%4i energies %i %.3e filtered %i %.3e scale %.3e density %.3e tight %i %.3e\\n', loop, nce_, mce_, sum(neg_), max([0;dc(neg_)]), max(abs(dc(:))), max([0;x(neg_)]), sum(tight_>0), max([0;tight_(tight_>0)]));"]))
o = edit(o, upd, upd + " cpx_ = cpx_ + iscomplex(xnew);")
o = edit(o, "change = max(abs(xnew(:)-x(:)));", "fprintf(' Cpx.:%4i passes %i final %i\\n', loop, cpx_, iscomplex(xnew)); change = max(abs(xnew(:)-x(:)));")
i = s.index("function tar = TopOpti_ConductPDEFiltering_matrixFree("); j = s.index("\nfunction ", i + 10); f = s[i:j]
f = edit(edit(f, "TopOpti_ConductPDEFiltering_matrixFree(", "TopOpti_ConductPDEFiltering_tight("), "tol_/10", "1e-12"); o = o.rstrip() + nl + nl + f + nl
# guarded: one change
g = edit(s, upd, "xnew = max(0,max(x-move,min(1,min(x+move,x.*sqrt(max(0,-dc./dv/lmid))))));")
for n, t in (('obs', o), ('guard', g)): os.makedirs(f'{out}/{n}', exist_ok=True); open(f'{out}/{n}/TOP3D_XL.m', 'w', newline='').write(t)
