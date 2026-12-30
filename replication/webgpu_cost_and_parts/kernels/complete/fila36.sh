#!/bin/bash
# Item AA on the M4: 27 files and seven parts, two rounds in opposite orders, one process per file or part
cd "$(dirname "$0")/../.."; Q=out/painel36; O=$Q/m4; mkdir -p $O; st() { echo "$(date '+%F %T') $1 load $(uptime | sed 's/.*averages*: //')" | tee -a $O/state.txt; }
for r in "1 K0,K1" "2 K1,K0"; do set -- $r; st "files r$1"; for f in parts/thingi_*.TopVoxel; do node $Q/otimiza.mjs src $O $1 $2 file:$f 2>&1 | grep -v Warning; done; done
for r in "1 K0,K1" "2 K1,K0"; do set -- $r; st "parts r$1"; for p in cantilever:4:0.3 mbb:4:0.35 lbeam:4:0.35 bridge:4:0.3 bracket:4:0.3 lug:2:0.5 crank:384:0.5; do node $Q/otimiza.mjs src $O $1 $2 part:$p 2>&1 | grep -v Warning; done; done
st end; echo FIM
