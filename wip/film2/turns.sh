#!/bin/bash
# turns.sh <slot> <lot letter> "<a,b,c>" "<d,e,f>" … : several small lots one after another; the slot is free for a moment between them, so that test pictures of others get their turn
S=/tmp/claude-0/s/929223130551/scratchpad; slot=$1; lot=$2; shift 2
for g in "$@"; do COPY=$S/run6 bash $S/film2/lane3.sh $slot $lot "$g" || echo "lot $g failed"; sleep 25; done
