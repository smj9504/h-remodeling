#!/bin/bash
# live.sh <copy: fixA … fixE|rt> <out folder> <indices, comma separated> [w h] : quick browser pictures of basement moments (scene light only, no path tracing). Two at a time on this machine, only while enough memory is free.
S=/tmp/claude-0/s/929223130551/scratchpad; cd $S/$1 || exit 1; mkdir -p "$2"; got=
for i in $(seq 1500); do for k in 3 4; do exec 8>$S/lab/slot$k; flock -n 8 && { got=1; break 2; }; done; sleep 2; done; [ -n "$got" ] || { echo "no free place"; exit 1; }
free_mb() { awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo; }
for i in $(seq 200); do [ $(free_mb) -gt 6200 ] && break; sleep 3; done; [ $(free_mb) -gt 6200 ] || { echo "not enough memory free: $(free_mb) MB, try later"; exit 1; }
setsid node tools/live-some.mjs "$2" ${STRIP:-basement} "$3" ${4:-1440} ${5:-810} & P=$!; m=99999
while kill -0 $P 2>/dev/null; do f=$(free_mb); [ $f -lt $m ] && m=$f; [ $f -lt 1500 ] && { echo "STOPPED: memory nearly full"; kill -TERM -- -$P; break; }; sleep 0.5; done; wait $P 2>/dev/null; echo "lowest free memory $m MB"
