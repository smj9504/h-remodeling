# 3D scenes

The site's visuals are real-time three.js scenes that scroll scrubs through. Everything is procedural: geometry,
textures and lighting are generated in code, nothing is downloaded or photographed.

## How a scene works

`SceneDef.build({ mats, stage, style, density })` adds objects to `stage` and returns cameras, lamps and sun.
Story progress `p` runs 0..1 and **every visual state is a pure function of p** (scrolling back un-builds the room).
No time-based animation, no `Math.random()` (use `rng(seed)` from `kit/geo`).

Shared clock, `PHASES` in `engine/types.ts`:

| phase | p | what the visitor sees |
|---|---|---|
| before | 0 - .14 | the tired, dated space, honest wide shot |
| design | .14 - .30 | `blueprint()` lines of the new layout drawn at full scale inside the old room |
| demolition | .30 - .44 | old finishes and fixtures leave, structure exposed, debris |
| construction | .44 - .84 | framing, rough-in plumbing/electrical, insulation, drywall, then finishes in real trade order |
| finished | .84 - 1 | lamps fade up, slow glamour move, shallow focus on a detail, end on the hero wide shot |

## Rules

- Units are metres. Interiors: local origin = centre of the room's floor; dimensions and exterior openings come from `scenes/house-plan.ts`. Do not change them.
- **The east (+x) side is the open side.** The camera enters and leaves the house through the east gable. Compose looking west / north-west / south-west. The east wall still exists (it blocks sun and bounces light) but, like every envelope skin, it is one-sided and invisible from outside.
- Build walls, floors, ceilings from `kit/envelope.ts` (`wallFrame`, `sheathing`, `studs`, `batts`, `drywallSheets`, `panel`+`skin`, `trimRun`, `casing`, `jamb`, `windowUnit`, `doorSlab`, `canLight`, `plate`). Anything on a wall goes in the wall's frame group: x = along wall left to right seen from inside, y = up, z = out into the room.
- Everything repeated (tiles, boards, studs, slats, leaves, balusters, pulls) is a `stage.field()` (GPU instancing; the arrival animation runs in the vertex shader). Everything else: `stage.add(mesh, { in, out, from, to })`. Finishes that spread (paint, drywall mud, plaster, wash): `stage.wipe()`.
- Materials only through `mats.surface(recipe, opts)`, `mats.plain(opts)`, `mats.glass(opts)`. Texture coordinates are metres; use the `kit/geo` builders (they write metric UVs; `grain` sets the direction wood grain runs). New surfaces go in `recipes/<scene>.ts` (GLSL; copy an entry from `engine/recipes.ts`; `WOOD` is reusable).
- Light the finished room with several believable sources: `lamps(p)` (max 3 shadowed + 5 plain are active, the rest are ignored), emissive strips/lenses/shades (they light the room through the baked probes), and sun through the windows. `gi` lists the progress values where bounce light is baked: at least before / a mid state / after.
- Exposure works like a camera: finished interiors usually want 1.8-3, exteriors about 0.8-1.1. Aim for bright, neutral-warm, real-estate-photo light in the finished phase. The "before" is flatter and duller, never black.
- **Work on site is a time-lapse.** `stage.lapse` is on for every room: a part is either not there yet or in its final place, and nothing travels through the air. `in: [a, b]` puts it there halfway between a and b; `from` and `to` are ignored (only the cutaway in `exterior.ts` still moves parts). Stagger the items of a field so work advances piece by piece, in the direction a crew would work.
- **Every frame of demolition and construction must be a believable site photo**, in the real order of trades. Torn drywall, old pipes, rubble, dust and tools come from `kit/demolition.ts`; mud coats, paint rolled on in lanes, mortar, spacers, clamps, open cabinet boxes, saws and cartons from `kit/install.ts`; ladders and lights from `kit/jobsite.ts`. Whatever stands on the floor has to stand on the floor of that moment.
- A light wash from a hidden strip is a `wash()` in a `glowLayer` (`kit/furniture.ts`). The path tracer adds it to the surface behind.
- Realism comes from: real dimensions, bevelled edges, gaps and reveals, thickness, slight variation between instances, contact (nothing floats or intersects visibly), and lived-in objects. No text or brand marks on objects.
- Budget per scene: under 700k triangles, under 260 meshes, under 40 surface recipes. Merge static parts that share a material with `merge()`.
- `stills.card` (about 4:3 framing, fov 40-50, eye height) and `stills.hero` are required: they are rendered for the estimator and the posters.
- Materials a visitor can change in "Try your finishes" carry `slot: '<part id>'` in their options (`mats.surface(recipe, { slot: 'floor' })`). The exporter passes it on and the path tracer cuts the layer of that part along it, so give the slot to everything that changes with the part (grout, gaps, end panels) and to nothing else. A material shared with something that must not change needs a second one of its own. `build` gets the picked materials in `finishes`; the scene looks them up in its `PICKS`. In the bathroom (`picked`) a thing that can be swapped is built only when it is picked, and `mark()` gives all of it one slot; metal has the slot `trim` and glowing strips `leds`.
- `notes`: up to 6 short tape labels (max 3 words) anchored to real points, shown while p is in range.

## Looking at your work

```
node tools/shot.mjs kitchen --p 0,0.22,0.38,0.5,0.6,0.72,0.84,1 --sheet        # story contact sheet
node tools/shot.mjs kitchen --p 1 --w 1280 --h 720 --bounces 2                   # one good frame
node tools/shot.mjs kitchen --p 0.6 --nogi --tex 0.25                            # fast geometry check (flat light)
node tools/shot.mjs kitchen --p 1 --cam "2.6,1.5,2,-1,1,-1,50,2.2"               # free camera: position, look-at, fov, exposure
node tools/shot.mjs kitchen --style navy --still card
node tools/shot.mjs decking --with exterior:1 --p 1                              # with other scenes, placed in the house
```
Rendering here is on the CPU: keep to 960x540 or less while iterating and ask for several `--p` values in one call.
