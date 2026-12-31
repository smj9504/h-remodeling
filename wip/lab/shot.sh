#!/bin/bash
# shot.sh <work folder name> [strip:index[:set]] ... : export, path-trace (small) and develop moments of the stories from one work folder.
# Pictures land in <work folder>/shots/<strip>-<index>.jpg . At most two run on this machine at once (it waits for a free place). SIZE=full for 1440x810.
S=/tmp/claude-0/s/929223130551/scratchpad; D=$S/$1; shift; mkdir -p $D/shots/tmp; cd $D || exit 1
for q in "$@"; do IFS=: read s i set <<< "$q"; set=${set:-wide}; n=$(printf %03d $((10#$i))); W=960; H=540; P=6; [ "$set" = tall ] && { W=540; H=960; }; [ "$SIZE" = full ] && { W=1440; H=810; P=8; }
  while :; do for k in 1 2; do exec 9>$S/lab/slot$k; flock -n 9 && break 2; done; sleep 2; done
  t=$(date +%s); node tools/grab.mjs $D/shots/tmp $s:$i:$set > $D/shots/tmp/$s-$n.log 2>&1; b=$D/shots/tmp/$s-$set-$n
  if [ ! -s $b.bin ]; then echo "$s:$i export FAILED"; grep -v '^$' $D/shots/tmp/$s-$n.log | grep -i "error" | head -5; tail -3 $D/shots/tmp/$s-$n.log | cut -c1-300; flock -u 9; continue; fi
  $S/bl/venv/bin/python tools/pathtrace.py $b.bin $b.png --w $W --h $H --spp $P --look tools/look.json --assets .assets --fast --layers --save --threads 3 >> $D/shots/tmp/$s-$n.log 2>&1 || { echo "$s:$i render FAILED"; tail -5 $D/shots/tmp/$s-$n.log | cut -c1-300; }
  [ -z "$KEEP" ] && rm -f $b.bin; $S/ai/venv/bin/python $S/lab/shotdev.py $D $b $D/shots/$s-$n.jpg; flock -u 9; echo "$s:$i $(( $(date +%s) - t ))s -> $D/shots/$s-$n.jpg"
done
