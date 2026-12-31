#!/bin/bash
# strip.sh <copy> <slot 1|2> <strip> <wide|tall> <lot> "<a,b,c>" "<d,e,f>" … : small groups of pictures of any strip, one group after another; between them the place is free for a moment, so test pictures of others get their turn.
# Raw pictures land in strips/<strip>-<set>-<lot>/<set>/<strip>/raw
S=/tmp/claude-0/s/929223130551/scratchpad; copy=$1; slot=$2; strip=$3; set=$4; lot=$5; shift 5; W=$S/strips/$strip-$set-$lot; mkdir -p $W; cd $S/$copy || exit 1
export BPY_PYTHON=$S/bl/venv/bin/python PHOTO_PYTHON=$S/ai/venv/bin/python KLEIN=$S/ai/klein
for g in "$@"; do exec 9>$S/lab/slot$slot; flock 9; node tools/film.mjs $strip --set $set --work $W --out $W/look --quality 90 --lot 24 --only "$g" || echo "group $g failed"; flock -u 9; sleep 25; done
