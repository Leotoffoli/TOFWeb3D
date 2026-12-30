#!/bin/bash
# Item AA on the RTX 3060: 27 files, two rounds in opposite orders, one process per file
cd "$(dirname "$0")"; O=rtx3060; mkdir -p $O; st() { echo "$(date '+%F %T') $1 load $(cut -d' ' -f1 /proc/loadavg) card $(nvidia-smi --query-gpu=utilization.gpu,memory.used --format=csv,noheader)" | tee -a $O/state.txt; }
for r in "1 K0,K1" "2 K1,K0"; do set -- $r; st "files r$1"; for f in parts/thingi_*.TopVoxel; do node otimiza.mjs src $O $1 $2 file:$f 2>&1 | grep -v Warning; done; done; st end; echo FIM
