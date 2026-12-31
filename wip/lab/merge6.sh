#!/bin/bash
# merge6.sh <copy> : takes a worker's changes (against bbase) into rt, file by file; models.json is left to mjson6.py
S=/tmp/claude-0/s/929223130551/scratchpad; W=$S/$1
{ diff -rq $W/src $S/bbase/src; diff -rq --no-dereference $W/tools $S/bbase/tools; } | grep -v "pycache\|tools: models\|tools/models\|content/models.json" | while read -r l; do
  if [[ $l == Files* ]]; then f=$(echo "$l" | awk '{print $2}'); r=${f#$W/}; case $r in *.jpg|*.png|*.bin) cp "$f" "$S/rt/$r"; echo "copied $r";; *) cp "$S/rt/$r" "$S/lab/merged.tmp"; if git merge-file -q "$S/lab/merged.tmp" "$S/bbase/$r" "$f"; then echo "ok $r"; else echo "CONFLICT $r ($(grep -c '^<<<<<<<' $S/lab/merged.tmp))"; fi; cp "$S/lab/merged.tmp" "$S/rt/$r";; esac
  else d=$(echo "$l" | sed -E 's/^Only in ([^:]*): (.*)$/\1\/\2/'); [[ $d == $W/* ]] && { r=${d#$W/}; [ -e "$S/rt/$r" ] && echo "EXISTS already in rt: $r"; cp -r "$d" "$S/rt/$(dirname $r)/"; echo "new $r"; }; fi; done
