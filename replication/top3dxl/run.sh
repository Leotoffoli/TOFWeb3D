#!/bin/bash
# One run: run.sh <obs|guard> <file id>. Same call as in the reference runs.
N=$HOME/tofweb3d_3060_20261215; H=$N/painel28; export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
D=$H/$1_$2; mkdir -p $D; cd $D; octave --no-gui --quiet --eval "addpath('$N/top3dxl/compat'); addpath('$H/$1'); TOP3D_XL('$N/thingi/teste_thingi/thingi_$2.TopVoxel', 'GLOBAL', 0.40, 200, sqrt(3));" > run.log 2>&1; date '+%F %T' > FIM
