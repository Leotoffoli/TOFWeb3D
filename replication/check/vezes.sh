#!/bin/bash
# Item F of PROTOCOL.md: after the first series in Chrome, the 27 files in Node.js, in Chrome and in Node.js again, in the same order and with nothing else running.
# Usage, from the root of the repository: vezes.sh <devtools port of Chrome>
set -e; Q=replication/check; L=$(python3 - <<'P'
import json, glob
print(' '.join('parts/'+r['part'] for r in sorted((json.load(open(p)) for p in glob.glob('replication/check/chrome/1_full_thingi_*.json')), key=lambda r: r['when'])))
P
); [ $(echo $L | wc -w) -eq 27 ]
sleep 20; echo "node 1 $(date +%T)"; node test/series.mjs full 1 $Q/node $L > $Q/node1.txt
sleep 20; echo "chrome 2 $(date +%T)"; node web/servidor.mjs 8444 --local --series=$Q/chrome2 > /dev/null 2>&1 & S=$!; sleep 2; (cd $Q; node abre.mjs $1 "http://127.0.0.1:8444/web/series.html?plano=full" > chrome2_abre.txt); kill $S
sleep 20; echo "node 2 $(date +%T)"; node test/series.mjs full 2 $Q/node $L > $Q/node2.txt; echo "FIM $(date +%T)"
