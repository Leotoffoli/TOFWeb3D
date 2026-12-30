#!/bin/bash
# Item G of PROTOCOL.md on the M4. Usage: fila.sh <a|b>   Two halves that run side by side.
cd "$(dirname "$0")"; run() { s=$1; shift; node provas.mjs $s $s.json "$@" >> $s.txt 2>&1 || echo "FAILED $s $*" >> $s.txt; }
keys() { python3 -c "import json,sys; print(*dict.fromkeys(k.split('_')[0] if sys.argv[2]=='a' else k.rsplit('_',1)[0] for k in json.load(open(sys.argv[1]))))" $1 $2; }
if [ "$1" = a ]; then run beams; run directbeams; for i in $(keys ../verification/teste_dell.json a); do run dell $i; done; for i in $(ls ../../parts/*.TopVoxel | sed 's/.*thingi_//;s/.TopVoxel//'); do run binary $i; done; fi
if [ "$1" = b ]; then for i in 100035 138557 39245 43149 100037; do run stopped $i; run alldirect $i; done; for i in $(keys ../verification/refinado.json b); do run refined $i; done; fi
echo "FIM $1 $(date +%T)"
