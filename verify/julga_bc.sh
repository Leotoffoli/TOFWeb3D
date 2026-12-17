#!/bin/bash
# Compliance of every binary design under <dir> with the unmodified TOP3D_XL (zero optimization steps).
# Usage: TOP3D_XL_DIR=/path/to/folder/with/TOP3D_XL.m verify/julga_bc.sh <dir>     (P = parallel runs, default 4)
# Each <dir>/<part>/<arm>.TopVoxel gets a folder <arm>_av whose out/RunLog.log holds
# "Compliance of Fully Solid Domain", the compliance of the design.
T=${TOP3D_XL_DIR:?set TOP3D_XL_DIR to the folder of TOP3D_XL.m}
C=$(cd "$(dirname "$0")/octave_compat" && pwd)
JZ=$1
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
ls $JZ/*/*.TopVoxel | while read F; do D=${F%.TopVoxel}_av; [ -f $D/out/RunLog.log ] && grep -q "Compliance of Fully Solid" $D/out/RunLog.log && continue; echo "$D $F"; done | \
  xargs -P ${P:-4} -n 2 bash -c 'mkdir -p $0; cd $0; octave --no-gui --quiet --eval "addpath(\"'$C'\"); addpath(\"'$T'\"); TOP3D_XL(\"$1\", \"GLOBAL\", 0.40, 0, sqrt(3));" > run.log 2>&1'
