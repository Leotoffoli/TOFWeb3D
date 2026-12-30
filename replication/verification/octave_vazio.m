% The update of TOP3D_XL (commit 46a631f, lines 145-152) with empty, dense and intermediate voxels and one slightly negative filtered value in an empty voxel.
rand('seed',1); n = 1000; x = [1e-18*ones(500,1); rand(200,1); ones(300,1)]; dv = ones(n,1); dc = -[1e-33*ones(500,1); 0.5+rand(500,1)]; V0 = mean(x); move = 0.2;
for neg = [0 1]
  if neg, dc(7) = 2.6e-33; end
  fval = 0; l1 = 0; l2 = 1e9; it = 0;
  while (l2-l1)/(l1+l2) > 1e-6
    lmid = 0.5*(l2+l1); xnew = max(0,max(x-move,min(1,min(x+move,x.*sqrt(-dc./dv/lmid)))));
    gt = fval+sum((dv(:).*(xnew(:)-x(:)))); if gt>0, l1 = lmid; else l2 = lmid; end; it++;
  end
  printf('negative values: %d  complex: %d  volume %.6f -> %.6f  min %.3g max %.3g  voxels below zero: %d  empty voxels at 0.2: %d  iterations %d  l %g\n', neg, iscomplex(xnew), mean(x), mean(real(xnew)), min(real(xnew)), max(real(xnew)), sum(real(xnew) < -1e-9), sum(abs(real(xnew(1:500))-0.2)<1e-9), it, lmid);
  y{neg+1} = xnew;
end
printf('largest change against the run without a negative value: %.3g, voxels changed: %d\n', max(abs(y{1}-y{2})), sum(abs(y{1}-y{2})>1e-9)); version
