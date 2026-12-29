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

Nothing is photographed. Every picture is generated from the 3D scenes in this repository.

1. **Scroll frames** (`public/frames`), played by everyone: `npm run frames -- kitchen`, `npm run frames -- kitchen --set tall`
2. **Live 3D**, on fast desktop computers only: the same scenes run in a web worker and replace the frames once ready. Add `?live` to a URL to force it, `?frames` to turn it off. Bounce light is pre-baked with `npm run bake`.
3. **Stills** (`public/renders`) for the price tool and add-ons, path-traced: `node tools/export.mjs kitchen --still card --style warm --out scene.bin`, then `python tools/pathtrace.py scene.bin out.png` (needs the `bpy` package)

After rendering anything run `npm run manifest`.
