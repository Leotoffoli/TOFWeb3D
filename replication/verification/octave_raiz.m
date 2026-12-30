% The update of TOP3D_XL (commit 46a631f, lines 5.4) with one slightly negative filtered value among 1000 voxels.
x = 0.2 + 0.4*(0:999)'/999; dv = ones(1000,1); dc = -(1:1000)'/1000; V0 = mean(x); move = 0.2;
for neg = [0 1]
  if neg, dc(1) = 1e-12; end
  fval = mean(x)-V0; l1 = 0; l2 = 1e9;
  while (l2-l1)/(l1+l2) > 1e-6
    lmid = 0.5*(l2+l1); xnew = max(0,max(x-move,min(1,min(x+move,x.*sqrt(-dc./dv/lmid)))));
    gt = fval+sum((dv(:).*(xnew(:)-x(:)))); if gt>0, l1 = lmid; else l2 = lmid; end
  end
  printf('negative values: %d  complex: %d  volume before %.4f after %.4f  voxels reduced by the full move limit: %d of 1000\n', neg, iscomplex(xnew), mean(x), mean(real(xnew)), sum(abs(real(xnew)-(x-move)) < 1e-12));
end
