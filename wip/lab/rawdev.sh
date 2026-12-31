#!/bin/bash
# rawdev.sh <raw folder> <index> <out.jpg> : develops one raw moment of a strip
S=/tmp/claude-0/s/929223130551/scratchpad; t=$S/lab/rawtmp; mkdir -p $t; for e in json npy; do cp $1/$2.$e $t/x.$( [ $e = npy ] && echo png.npy || echo json); done; rm -f $S/lab/rawtmp/x-over.png; [ -f $1/$2-over.png ] && cp $1/$2-over.png $t/x-over.png; $S/ai/venv/bin/python $S/lab/shotdev.py ${COPY:-$S/run6} $t/x $3
