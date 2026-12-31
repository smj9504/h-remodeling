#!/bin/bash
# newdev.sh: develop every newly rendered basement picture that is not in look/v2 yet
S=/tmp/claude-0/s/929223130551/scratchpad; shopt -s nullglob
for f in $S/film2[m-s]/wide/basement/raw/*.npy; do i=$(basename $f .npy); o=$S/look/v2/$i.jpg; [ -e $o ] && [ $o -nt $f ] && continue; bash $S/lab/rawdev.sh $(dirname $f) $i $o >/dev/null 2>&1 && echo -n "$i "; done; echo
