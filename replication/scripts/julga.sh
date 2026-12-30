#!/bin/bash
# Reanalysis of the binary designs in double precision (TOP3D_XL, zero design steps). Usage: julga.sh <local dir>
set -e; L=$1; P=tofweb3d_3060_20261215/thingi; N=motor2_20261225
rsync -a -e "ssh -o BatchMode=yes" "$L"/ $HOST:$P/jz_$N/
ssh -o BatchMode=yes $HOST "cd $P && python3 juiz_bc_thingi.py jz_$N jzbc_$N > jzbc_$N.bc.log 2>&1; P=6 bash julga_bc.sh \$PWD/jzbc_$N; grep -H 'Compliance of Fully' jzbc_$N/*/*_av/out/RunLog.log | sed -E 's|.*/(thingi_[0-9]+)/([a-z]+)_av.*: *|\1 \2 |'"
rsync -a -e "ssh -o BatchMode=yes" $HOST:$P/jzbc_$N/bc.json "$L"/../bc.json
