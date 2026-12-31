# H Remodeling website

Next.js site for a home remodeler in Virginia and Maryland. The home page is a scroll-driven walk through a house: basement, kitchen, bathroom and deck, each from "before" through design, demolition and construction to finished. Then a price-range tool, add-on services and a quote form.

```
npm install
npm run dev          # http://localhost:3000
npm test             # price model, timeline and form rules
npm run build && npm run e2e
```

## Where to change things

| What | File |
|---|---|
| Prices, finish levels and options | `src/lib/pricing.ts` (the only file with numbers; the formula is explained at the top) |
| Phone, email, hours, license numbers, towns, text of the four rooms and the add-ons | `src/content/site.ts` |
| Home headline, section headings, home search description | `src/app/page.tsx`, `src/components/Sections.tsx`, `src/app/layout.tsx` |
| Materials in "Try your finishes" | `src/content/finishes.ts` (the list: swatches, links, form and pictures all follow it), then see Pictures below |
| Rooms and finishes in 3D | `src/three/scenes/*` (read `src/three/README.md` first) |

The quote form sends mail through Gmail. Set `GMAIL_USER` and `GMAIL_APP_PASSWORD` in the Vercel project settings, or in `.env.local` on your own computer (see `.env.example`). Use a separate Gmail account for sending: when it is the same as the inbox that receives the requests, Reply goes back to yourself. Without the password the form tells visitors to call instead.

## Publishing

Vercel builds the site from the `main` branch: merging to `main` puts it online. Every other branch gets a preview address. A company site needs a paid (Pro) plan there, because the free one is for personal use only. A full walk through the home page loads about 750 files, 33 MB on a phone and 45 MB on a computer.

The addresses of the previous site are forwarded in `next.config.ts`. Its Sanity project, `/studio` and the `NEXT_PUBLIC_SANITY_*` variables are no longer used.

## Pictures

Nothing on the site is a photo of a real job. Every picture is made from the 3D scenes in this repository, and the site says so next to the pictures and in the footer.

1. **Scroll frames** (`public/frames`): `node tools/film.mjs kitchen` makes one strip. Quick live pictures first tell which moments need a real render; those go to a path tracer (Blender Cycles), which follows light the way a camera sees it. The calm moments between them are laid out from their rendered neighbours, using the exact movement of every point in the 3D scene. From the design phase to the finished room every moment is rendered, because parts appear there and lamps and glass pass close by. At the end `tools/moves.py` measures how the camera moves from picture to picture, so the site can glide between them instead of dissolving. Add `--set tall` for phones. A strip takes about 40 minutes on four cores, and a stopped run picks up where it left off.
2. **Stills** (`public/renders`) for the price tool and add-ons: `node tools/stills.mjs`, also path traced.
3. **Try your finishes** (`public/renders/finishes`): `node tools/stills.mjs finishes kitchen`. Not one picture per combination, but a base picture and a see-through layer per material, all from the same camera and with the exposure and (in the kitchen) the white balance of the base picture, so white cabinets look white under warm lamps; the browser lays them on top of each other. Before they are cut into layers, `tools/detail.py` adds the last bit of reality: a free image model retouches each picture as if it had been photographed, and only the fine detail it added is kept, so colour, brightness and every edge stay those of the render (the idea of `tools/polish.py`). It is told in words what the picture shows; never name a thing that is not in it, or the model builds one. What it makes up all the same is left out, and the log says so: look at those pictures. A new material needs an entry in `src/content/finishes.ts`, its look in `PICKS` in the scene file, a few words in `tools/finishes.json`, this command and `npm run manifest`. `--check` also renders a dark, a light and a mixed room in one go and puts each next to the same room made of layers, in `.shots/finishes`. Add `--w 800 --spp 32` for a quick try, and `--no-detail` to leave the image model out. Each layer is lit by a room in which everything else has its first material, so light that one new material throws on another is not in the picture. In the **bathroom** things change their shape (tub, vanity, shower glass, niche, partition), so its pictures start from a bare room and every thing is a layer with its own shadow and reflections (`STACKS` in `src/content/finishes.ts`, cut by `tools/shapes.py`). The shower niche is also an option of the price tool (`priced`): picture and price always give the same answer. Metal is rendered once, in chrome; gold and black are worked out from it. The built-in tub with a tiled surround follows the wall tile, so it has a picture for each (`also`). White tubs and vanities lose the tint of the bare room, or they would look beige on a white floor. Every picture is made with and without the LED strips. **Looking around**: `--around` makes the same base and layers as pictures that go all the way round one standing spot (`AROUND` in `src/content/finishes.ts`), in a folder of their own (`kitchen-around`); the page wraps them around the visitor and lays the part they look at out flat (`src/components/LookAround.tsx`, WebGL). A room gets the button "Look around" as soon as those pictures are there and `npm run manifest` has run. Their brightness is set by what is seen first, not by the whole turn. The spot needs a finished room on every side it reaches; its two ends should meet on a bare wall.
4. **Live 3D** for a quick look at a scene in the browser: add `?live` to the address. Bounce light is pre-baked with `npm run bake`.

Set `BPY_PYTHON` to a Python that has the `bpy` package and `PHOTO_PYTHON` to one with numpy, scipy, opencv and Pillow. The scanned materials and the sky are fetched with `node tools/assets.mjs`; how they are used is in `tools/look.json`.

How a picture is developed: light and surfaces come out of the path tracer separately (`--layers`), noise is taken out of the light only (`tools/clean.py`), then `tools/film.py` sets exposure and tone. `rooms` in `tools/look.json` holds the settings of each room; `site` is mixed in while a room is torn apart, by the amount of dust on the job (`DUST` in `tools/studio.ts`). The stone slabs in `tools/stone` were drawn for this site.

The image model is FLUX.2 klein 4B (Apache 2.0). It runs on the CPU, a picture takes about 10 minutes on four cores at 800 pixels and needs about 10 GB of memory; for it `PHOTO_PYTHON` also needs torch, diffusers, transformers and accelerate (`tools/photo.py` also scikit-image), and `KLEIN` can name a folder with the model. `tools/photo.py` redraws a single still with it, `tools/polish.py` and `tools/detail.py` only take fine detail from it, for scroll frames and for the layers of "Try your finishes".

After rendering or replacing a picture run `npm run manifest`.

To use a photo of a real job in the price tool, replace the file of the same name in `public/renders`, run `npm run manifest`, and change the words that call the pictures 3D renderings: `VISUAL_NOTE` in `src/content/site.ts`, and the notes in `src/components/estimator/Estimator.tsx`, `src/components/Sections.tsx` and `src/app/[service]/page.tsx`. "Try your finishes" is always a rendering.
