#!/bin/bash
# Resolution ladder of the article: six parts refined by 1, 2 and 3 (tools/refina_topvoxel.py).
# Usage: tools/make_ladder.sh   -> ladder/<part>_x<f>.TopVoxel
cd "$(dirname "$0")/.."; mkdir -p ladder
for p in thingi_138557 thingi_60745 thingi_100035 thingi_43149 thingi_39245 thingi_64444; do
  cp parts/$p.TopVoxel ladder/${p}_x1.TopVoxel   # refinement 1 is the original part
  for f in 2 3; do python3 tools/refina_topvoxel.py parts/$p.TopVoxel ladder/${p}_x$f.TopVoxel $f; done
done
