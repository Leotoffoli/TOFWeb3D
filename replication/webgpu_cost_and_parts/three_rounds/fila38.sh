#!/bin/bash
# M4, item AB of PROTOCOL.md: three rounds of the structural parts in the measurement page and of the bell crank in the page; nothing else on the GPU
cd "${REPO:?root of the working copy}"; Q=out/painel38; S="${TMP_DIR:?folder for the profile of Chrome}"
rm -rf $S/perfilchrome38; node out/painel29/local.mjs $Q/site_t/dist 8793 > /dev/null 2>&1 & A=$!
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --remote-debugging-port=9379 --user-data-dir=$S/perfilchrome38 --no-first-run --no-default-browser-check --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --window-size=1100,800 about:blank > /dev/null 2>&1 & C=$!; caffeinate -dims -w $C & sleep 5; echo "pids local $A chrome $C"
F="crank lug cantilever mbb lbeam bridge bracket lug:3"; J=""; for n in $F; do case $n in *:*) k="$n:";; *) k="$n::";; esac; J="$J $k:two $k:one"; done
R=$(echo $J | tr ' ' '\n' | tail -r | tr '\n' ' ')
parts() { echo "round $1 parts, load $(uptime | sed 's/.*averages*: //') $(date +%T)"; node out/painel33/serve32.mjs $Q/r$1 8352 > /dev/null 2>&1 & V=$!; sleep 1; j=$(echo $2 | tr ' ' ','); node out/painel29/abre.mjs 9379 "http://127.0.0.1:8352/$Q/familia.html?pause=20&jobs=$j"; kill $V; }
page() { sleep 20; echo "round $1 page, load $(uptime | sed 's/.*averages*: //') $(date +%T)"; node $Q/pagina38.mjs 9379 $Q/p$1 2>&1 | cut -c1-600; }
parts 1 "$J"; page 1; page 2; parts 2 "$R"; parts 3 "$J"; page 3
kill $C $A; echo "FIM $(date +%T)"
