# Paused on 31 December 2026, continue after 4 January 2027, 16:00 KST

The user started the full render ("전체 렌더 시작") and later asked to go on after the weekly limit resets on 4 January. Everything finished is on `claude/new-site` (last commit 29e87af). This branch holds what was not finished. `S` below is the scratchpad folder; the scripts have the old absolute path of it in their first lines, so change that if it is different.

## What is here
- `copies/<name>/` : files a work copy changed or added, whole files, against the state "bbase". bbase = commit 29e87af of `claude/new-site` + `copies/bbase` (its `models.json` with 308 rows, and five helper tools that must not go to the site's branch).
  - `rt` : integration copy. Holds the new phone framing (see below).
  - `basA`, `basB` : corrections of the basement (demolition to framing; bar and tile).
  - `bthA`, `bthB`, `bthC` : bathroom. `dckA` to `dckD` : deck. All of them were stopped in the middle: type errors and half-done items are possible.
- `models/` : 72 scanned models (glb) that those copies switched on and `claude/new-site` does not have. 111 more rows in the bbase `models.json` have no file here; each has its source address (CC0 or CC BY 4.0) if one is wanted.
- `lab/` : scripts. `live.sh` quick browser pictures, `shot.sh` small path-traced test, `strip.sh` renders any strip in small groups, `rawdev.sh`/`newdev.sh` develop raws, `lsheet.py`/`ksheet.py` contact sheets, `merge6.sh <copy>` three-way merge into rt against bbase, `mjson6.py <copies>` the same for models.json (also copies the glb files).
  - `review-basement2.txt` the 22 findings on the basement (10 worth a new render), `review-bathdeck.txt` the 56 on bathroom and deck. `wf/basement-fix.js`, `wf/bathdeck-fix.js` the task texts the workers had.
- `progress/` : what each worker had said so far, and the task texts of the deck workers.
- `frames/basement-wide/` : the whole basement strip for the desktop, developed but not retouched (`NNN.webp`, lossless, what `film.py --plain` writes), with `NNN.json`, `NNN-over.png` where there is one, and `exposure.txt` (the exposure `film.py` used for each picture, 000 to 126). `frames/kitchen-wide/` : 124 to 126.
- `frames/basement-wide-retouch/` : the retouch of the first part (keys 37 and 0; `film2p` on the old machine). Pictures 000 to 038 have not changed since, so these two keys can be used again.

## Putting it back
1. Clone `claude/new-site`; `npm ci`; `node tools/assets.mjs` (scanned materials and sky, about 8 GB).
2. Two Python environments (uv or venv): one with Python 3.11, `bpy==4.5.3`, `OpenEXR`, `pillow`; one with `numpy scipy opencv-python-headless pillow scikit-image torch (cpu) diffusers transformers accelerate sentencepiece huggingface_hub`. The retouching model: `snapshot_download('black-forest-labs/FLUX.2-klein-4B', revision='e7b7dc27f91deacad38e78976d1f2b499d76a294')`, 15 GB, Apache 2.0.
   `BPY_PYTHON`, `PHOTO_PYTHON`, `KLEIN` point to them.
3. Make the folders bbase (commit + `copies/bbase` + `models/`), rt (bbase + `copies/rt`, own `tools/models`), and the workers' copies (bbase + `copies/<name>`, `tools/models` linked to bbase's).
4. If the raw `.npy` pictures of the basement are gone, `film.py` needs a small change to finish from the developed ones: `polish.py` reads webp already; the last step is only grain and the overlay on top of the retouched picture. Exposure of pictures rendered anew: take the value in `exposure.txt`.

## Limits of the machine
4 cores, 16 GB. At most two path tracings at once (locks `lab/slot1`, `slot2`), two browsers at once (`HR_SLOTS`), previews only with 6.2 GB free. The retouching model needs both places. Background commands stop after 2 hours.

## Remaining work, in order
All 127 basement pictures for the desktop exist now; 24 of them are to be replaced (point 1).

1. **Basement, desktop**: finish basA and basB (faults listed in `review-basement2.txt`), check with pictures, merge into rt, `tsc`, `npm test`, copy to `claude/new-site`, push. Render 040–044, 052, 053, 057–063, 102–111 again (111 becomes a day between two steps of the bar). Then all 127 through the retouch (`film.mjs basement … --polish`, about 25 key pictures, 4–5 min each), look for things the model invented, `npm run manifest`, tests, build, push, show the user. The site still shows the OLD basement pictures.
2. **Phone framing** (in `copies/rt`: `engine.ts` `UPRIGHT`, `standpoint`; `types.ts` `upright`; keys in `scenes/basement.ts`; `tour-world.ts`). First try (width .48, rise .17) was looked at and is much better than before: the room fills the picture and stays clear of the words in the lower third. Now .45/.2 plus turns for the basement: not looked at yet. Then keys for kitchen, bathroom, deck, exterior and moves. Then the basement for phones.
3. **Kitchen**: merged and pushed. True test pictures 044, 055, 066, 088, 105 and the final 126 were looked at: good. Render the strip (wide, then tall) and retouch.
4. **Bathroom and deck**: finish the seven areas, merge, look at the borders between areas and at the exterior story (foliage and house wall are shared), push, render, retouch.
5. The rest of the 18 strips and the 19 stills with the new look, manifest, tests, build, push.

## Rules
main and production untouched; push to `claude/new-site` and this branch only; no pull request; no paid service; no customer photos, names or addresses; vanity handles black, faucets gold; basement starts unfinished; nothing in a picture that the design does not have; no brand names. Tell the user plainly what is weak and never claim more realism than the pictures show. Send new scenes as soon as they are ready. Write to the user in Korean.
