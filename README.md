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
| Prices | `src/lib/pricing.ts` (the only file with numbers; the formula is explained at the top) |
| Phone, email, hours, license numbers, towns, all page copy | `src/content/site.ts` |
| Rooms and finishes in 3D | `src/three/scenes/*` (read `src/three/README.md` first) |

The quote form sends mail through Gmail. Set `GMAIL_USER` and `GMAIL_APP_PASSWORD` (see `.env.example`). Without them the form tells visitors to call instead.

## Pictures

Nothing on the site is a photo of a real job. Every picture starts from the 3D scenes in this repository, and a free image model (FLUX.2 klein 4B, Apache 2.0, runs on this computer) then redraws it as a photograph. The site says so in the footer.

1. **Scroll frames** (`public/frames`): render the strip with depth (`node tools/frames.mjs kitchen --depth`), then `python tools/relay.py kitchen` redraws a few key frames and lays them back onto the 3D scene for all frames in between.
2. **Stills** (`public/renders`) for the price tool and add-ons: `node tools/stills.mjs --png --out .assets/stills`, then `python tools/photo.py`.
3. **Live 3D** for a quick look at a scene in the browser: add `?live` to the address. Bounce light is pre-baked with `npm run bake`.

What the image model is told about each picture is in `tools/photo.json`. Path tracing needs Python with the `bpy` package. The scanned materials are fetched with `node tools/assets.mjs`.

After rendering anything run `npm run manifest`.
