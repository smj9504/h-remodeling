# lane.sh <slot 1|2> <lot> "<indices>": one lot of basement pictures from the merged copy (at most 24)
S=/tmp/claude-0/s/929223130551/scratchpad; cd ${COPY:-$S/run3}; export BPY_PYTHON=$S/bl/venv/bin/python PHOTO_PYTHON=$S/ai/venv/bin/python KLEIN=$S/ai/klein; exec 9>$S/lab/slot$1; flock 9
node tools/film.mjs basement --work $S/film2$2 --out $S/film2$2/look --quality 90 --lot 24 --only "$3"
