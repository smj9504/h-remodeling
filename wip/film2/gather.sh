#!/bin/bash
# gather.sh : film3 = the whole basement strip for the desktop: 000-038 and 043-046 from the earlier render, the rest from the newest lot that has it (hard links, nothing is copied; with the drawn plan lines NNN-over.png). Once 043 and 044 are rendered again, take them out of the exception
S=/tmp/claude-0/s/929223130551/scratchpad; D=$S/film3/wide/basement/raw; mkdir -p $D; miss=
for i in $(seq -f %03g 0 126); do src=$S/film2/wide/basement/raw
  if [ $((10#$i)) -ge 39 ]; then case $i in 043|044|045|046) ;; *) f=$(ls -t $S/film2[m-z]/wide/basement/raw/$i.npy 2>/dev/null | head -1); [ -n "$f" ] || { miss="$miss $i"; continue; }; src=$(dirname $f);; esac; fi
  for e in npy json; do ln -f $src/$i.$e $D/$i.$e; done; [ -e $src/$i-over.png ] && ln -f $src/$i-over.png $D/$i-over.png; done; echo "there: $(ls $D/*.npy | wc -l), missing:$miss"
