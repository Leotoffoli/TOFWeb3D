#!/bin/bash
# Ablation of the article (60 iterations): direct-form operator, rediscretized multigrid, E_min.
# Needs the ladder (tools/make_ladder.sh). Results in out/ablation.
cd "$(dirname "$0")/.."
O=out/ablation; mkdir -p $O
for p in thingi_100035 thingi_138557 thingi_43149 thingi_39245; do
  f=ladder/${p}_x1.TopVoxel
  for v in base direct redisc emin1e-3 emin1e-5 emin1e-6; do
    o=$O/${p}_$v; [ -f $o.TopVoxel ] && continue
    case $v in
      base) env=() ;; direct) env=(DIRETA=1) ;; redisc) env=(MG=redisc) ;;
      emin1e-3) env=(EMIN=1e-3) ;; emin1e-5) env=(EMIN=1e-5) ;; emin1e-6) env=(EMIN=1e-6) ;;
    esac
    env "${env[@]}" node test/run_simp.mjs $f 60 $o > $o.log 2>&1
    echo "$p $v rc=$? $(grep -E '^total|FAILED' $o.log | head -1)"
  done
done
