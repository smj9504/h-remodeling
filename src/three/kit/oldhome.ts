import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, rng, softBox, tube, type V3 } from './geo'
import { cloud, dusty, fill, film, lay, lines, painted, press, run, scratches, scrawl, spot, ss, steps, weave, word, type Coat, type Sheet } from './cellarware'
import { scan, scanHeight } from './scans'
import * as app from './appliances'
import type { Stage } from '../engine/stage'
import type { LitMaterial, MaterialSet } from '../engine/materials'

/**
 * The lived-in kitchen before the work: almond appliances of about 1990 with thirty years of hands on them, papers on the
 * refrigerator, cords that end in outlets, worn floor and greasy cabinet doors, and the cartons it is all packed into.
 * Fronts face +z, things stand on y = 0. Names on them are invented.
 */
type G = THREE.BufferGeometry
type V2 = [number, number]
type Ctx = CanvasRenderingContext2D
type RGBA = [number, number, number, number]
const GREASE: V3 = [96, 74, 42], SOOTY: V3 = [44, 38, 31], TEA: V3 = [176, 146, 92], LINT: V3 = [138, 130, 116]
const own = <T>() => { const all = new WeakMap<MaterialSet, Map<string, T>>(); return (s: Stage, key: string, make: () => T) => { let l = all.get(s.mats); if (!l) all.set(s.mats, (l = new Map())); let v = l.get(key); if (v === undefined) l.set(key, (v = make())); return v } }
const mats = own<LitMaterial>()
const plain = (s: Stage, color: string, rough: number, metal = 0) => mats(s, `${color}${rough}${metal}`, () => s.mats.plain({ color, rough, metal }))
const two = (s: Stage, color: string, rough: number) => mats(s, `two${color}${rough}`, () => { const m = s.mats.copy(s.mats.plain({ color, rough })); m.side = THREE.DoubleSide; return m })
const chrome = (s: Stage) => plain(s, '#c9ccce', 0.16, 1)
const flat = (l: V2[], t: number, bevel = 0) => extrude(l, t, { bevel })

// ---- dirt as a film ----------------------------------------------------------------------------------

/** A sheet of dirt a hair in front of what it lies on, lower left corner at the origin, facing +z. `f` gives colour (0..255) and how much of it (0..1) at metres from that corner; it thins out to nothing, so it never ends in a line. */
export function grime(s: Stage, key: string, w: number, h: number, dot: number, f: (u: number, v: number) => RGBA, rough = 0.9): THREE.Mesh {
  const m = mats(s, `grime-${key}`, () => {
    const nx = Math.max(4, Math.round(w / dot)), ny = Math.max(4, Math.round(h / dot)), d = new Uint8Array(nx * ny * 4)
    for (let j = 0, i = 0; j < ny; j++) for (let k = 0; k < nx; k++, i += 4) { const c = f(((k + 0.5) / nx) * w, ((j + 0.5) / ny) * h); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = Math.max(0, Math.min(1, c[3])) * 255 }
    const t = new THREE.DataTexture(d, nx, ny); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
    const q = s.mats.copy(s.mats.plain({ color: '#ffffff', rough })); q.map = t; q.name = 'haze'; q.transparent = true; q.depthWrite = false; q.alphaTest = 0.004; return q
  })
  const o = s.mesh(new THREE.PlaneGeometry(w, h).translate(w / 2, h / 2, 0), m); o.castShadow = false; return o
}
/** The same lying on a floor or counter: `f` gets x and z from the back left corner */
export function spill(s: Stage, key: string, w: number, d: number, dot: number, f: (x: number, z: number) => RGBA, rough = 0.9): THREE.Mesh { const o = grime(s, key, w, d, dot, (u, v) => f(u, d - v), rough); o.geometry.translate(0, -d, 0).rotateX(-Math.PI / 2); return o }
/** Several layers of dirt in one spot: the strongest gives the colour */
const heap = (...l: [V3, number][]): RGBA => { let a = 0, r = 0, g = 0, b = 0; for (const [c, t] of l) { const k = Math.max(0, Math.min(1, t)) * (1 - a); a += k; r += c[0] * k; g += c[1] * k; b += c[2] * k } return a > 0.001 ? [r / a, g / a, b / a, a] : [120, 104, 80, 0] }
const segment = (x: number, z: number, [ax, az]: V2, [bx, bz]: V2) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * t, z - az - dz * t) }

/** Vinyl after thirty years, over the whole kitchen floor (from x0, z0): dull and grey where people walk between sink, range, refrigerator and door, a dark line under the cabinets where the mop never got, heel marks and drag marks of the chairs. */
export function floorWear(s: Stage, x0: number, z0: number, w: number, d: number, walk: V2[], toe: V2[][], chairs: V2[]): THREE.Mesh {
  return spill(s, 'floor', w, d, 0.0085, (u, v) => {
    const x = x0 + u, z = z0 + v, n = cloud(x * 0.9, z * 0.9), fine = cloud(x * 7, z * 7); let near = 9, edge = 9, seat = 9
    for (let i = 1; i < walk.length; i++) near = Math.min(near, segment(x, z, walk[i - 1], walk[i]) + 0.16 * (n - 0.5))
    for (const l of toe) for (let i = 1; i < l.length; i++) edge = Math.min(edge, segment(x, z, l[i - 1], l[i]))
    for (const c of chairs) seat = Math.min(seat, Math.hypot(x - c[0], z - c[1]))
    const path = ss(0.62, 0.1, near), streak = ss(0.77, 0.9, cloud(x * 2.3 + z * 9, z * 0.8 - x * 3.1)) * 0.5 + ss(0.8, 0.92, cloud(x * 11 - z * 1.7, z * 1.3 + 0.4)) * 0.5
    const heel = ss(0.86, 0.93, cloud(x * 6.1 + 0.3, z * 13.7)) * ss(0.45, 0.7, n + 0.25 * path)
    return heap([SOOTY, heel * 0.42], [GREASE, ss(0.07 + 0.06 * fine, 0.004, edge) * (0.45 + 0.45 * n)], [[98, 84, 62], path * (0.3 + 0.32 * fine) + ss(0.45, 0.1, seat) * streak * 0.7 + streak * 0.16], [[128, 108, 74], 0.1 + 0.2 * ss(0.4, 0.85, n) + 0.12 * (fine - 0.35)])
  }, 0.72)
}
/** What hands and steam leave on the front of one cabinet (width, height, knobs from its lower left corner): dark skin round the knobs, varnish gone brown, no two alike */
export function doorWear(s: Stage, key: string, w: number, h: number, knobs: V2[], greasy = 0): THREE.Mesh {
  const r = rng(key.length * 7 + Math.round(w * 977 + h * 131)), a = r() * 9, b = r() * 9, tone = 0.04 + 0.3 * r()
  return grime(s, `door-${key}`, w, h, 0.0045, (u, v) => {
    let hand = 0; for (const [x, y] of knobs) { const e = Math.hypot((u - x) * 1.15, (v - y) * (v < y ? 0.5 : 0.8)) / 0.1; hand = Math.max(hand, ss(1, 0.12, e + 0.5 * (cloud(u * 6 + a, v * 5 + b) - 0.5)) * (0.7 + 0.45 * cloud(u * 21 + a, v * 17))) }
    const drip = greasy * (0.35 * ss(0.5, 0.95, cloud(u * 3.4 + a, v * 0.4)) + 0.25 * ss(h * 0.5, 0, v)), edge = ss(0.03, 0, Math.min(u, w - u, v, h - v)) * 0.16
    return heap([[62, 38, 18], hand * 0.42], [[82, 50, 20], drip * 0.34 * (0.6 + 0.6 * cloud(u * 13, v * 2.2 + b)) + edge], [[104, 62, 24], tone * (0.6 + 0.8 * cloud(u * 1.3 + a, v * 1.1 + b))])
  }, 0.55)
}

// ---- appliances --------------------------------------------------------------------------------------

/** Cloudy yellowing of old almond enamel, finger marks at `hands`, dirt in the edges of a panel of w by h */
const enamel = (w: number, h: number, hands: [number, number, number][] = [], foot = 0) => (u: number, v: number, c: Coat) => { const e = Math.min(u, w - u, v, h - v); const was: V3 = [...c.c]; film(c, u, v, { yellow: 0.42, hands, foot }); for (let i = 0; i < 3; i++) c.c[i] += (was[i] * 0.97 - c.c[i]) * 0.45; c.to(GREASE, ss(0.012, 0, e) * (0.1 + 0.42 * cloud(u * 5, v * 5)), 0.7); c.to([120, 76, 40], ss(0.02, 0.002, e) * ss(0.74, 0.86, cloud(u * 9 + w, v * 9)) * 0.8, 0.9) }
const ALMOND = '#ded1b0'
/** Raised name plate */
const badge = (x: Ctx, H: number, cx: number, cy: number, w: number, name: string) => spot(x, H, cx, cy, 0, () => { fill(x, '#8f8a7e', -w / 2 - 0.6, -w * 0.11 - 0.6, w + 1.2, w * 0.22 + 1.2); fill(x, '#4a4238', -w / 2, -w * 0.11, w, w * 0.22); word(x, name, 0, w * 0.006, w * 0.15, '#ddd8c8', { bold: true, wide: w * 0.88 }) })
/** Side view (out, along) of a long pull that stands off the door on two feet; runs up from y = 0 */
const grip = (l: number, w: number): G => { const g = extrude([[0, 0], [0.036, 0.004], [0.048, 0.02], [0.05, 0.045], [0.05, l - 0.12], [0.044, l - 0.05], [0.022, l - 0.012], [0, l], [0, l - 0.05], [0.018, l - 0.075], [0.03, l - 0.13], [0.032, 0.075], [0.026, 0.056], [0, 0.05]], w, { bevel: 0.004 }); g.rotateY(-Math.PI / 2); return g }

/** Top-freezer refrigerator of about 1990, hinges on the left: doors with rolled edges, gasket, hinge covers, long grips, kick grille; dented and yellowed. */
export function oldFridge(s: Stage, w = 0.83, h = 1.69): THREE.Object3D {
  const zc = 0.63, zd = 0.705, split = 1.18, lo = 0.092, hf = h - split - 0.004, hd = split - 0.004 - lo, W = w * 1000
  const S = painted(s, 'fridge', 2340, 1660, 0.8, () => ({
    fz: { at: [5, 5, W, hf * 1000], base: ALMOND, rough: 0.36, art: (x, a, b) => { scratches(x, a, b, 26, 3); badge(x, b, 118, b - 52, 92, 'FAIRMOOR') }, age: enamel(w, hf, [[w - 0.06, 0.12, 0.13], [w - 0.14, 0.22, 0.12], [w - 0.03, 0.34, 0.1]]) },
    fd: { at: [5, 530, W, hd * 1000], base: ALMOND, rough: 0.36, art: (x, a, b) => { scratches(x, a, b, 60, 8); x.strokeStyle = 'rgba(58,48,38,.4)'; x.lineWidth = 1.6; for (const [l, t, m] of [[150, 890, 120], [420, 985, 190], [300, 1010, 80]]) { x.beginPath(); x.moveTo(l, t); x.quadraticCurveTo(l + m * 0.5, t + 9, l + m, t - 3); x.stroke() } }, age: enamel(w, hd, [[w - 0.07, hd - 0.16, 0.16], [w - 0.13, hd - 0.34, 0.15], [w - 0.03, hd - 0.05, 0.1], [w - 0.2, hd - 0.52, 0.14]], 0.3) },
    side: { at: [850, 5, zc * 1000, 1600], base: '#e2d6b6', rough: 0.5, art: (x, a, b) => scratches(x, a, b, 44, 21), age: (u, v, c) => { enamel(zc, 1.6, [], 0.35)(u, v, c); c.to(GREASE, 0.3 * ss(0.12, 0, u) * cloud(u * 3, v * 2), 0.8) } },
    top: { at: [1490, 5, W, 700], base: '#d3c6a4', rough: 0.6, age: (u, v, c) => { film(c, u, v, { yellow: 0.5 }); dusty(c, u, v, 0.55); c.to(GREASE, 0.35 * cloud(u * 4, v * 4), 0.8) } },
    grip: { at: [1490, 720, 120, 520], base: '#d8cba8', rough: 0.42, art: (x, a) => fill(x, '#5a3f26', a / 2 - 8, 60, 16, 370), age: (u, v, c) => { film(c, u, v, { yellow: 0.5 }); c.to(GREASE, 0.42 * cloud(u * 9, v * 5), 0.55) } },
  }))
  const l: G[] = [], put = (g: G, x: number, y: number, z: number, ry = 0) => l.push(at(g, x, y, z, 0, ry))
  put(press(w, hf, (x, y) => S.uv('fz', x + w / 2, y + hf / 2), { deep: 0.052, round: 0.013, bow: 0.002, dents: [[-0.16, -0.09, 0.028, 0.0022], [0.1, 0.13, 0.02, 0.0012]] }), 0, split + 0.004 + hf / 2, zd)
  put(press(w, hd, (x, y) => S.uv('fd', x + w / 2, y + hd / 2), { deep: 0.052, round: 0.013, bow: 0.002, dents: [[0.12, -0.3, 0.036, 0.003], [-0.22, -0.42, 0.024, 0.002], [-0.05, 0.08, 0.02, 0.001]] }), 0, lo + hd / 2, zd)
  for (const q of [-1, 1]) put(press(zc, 1.6, (x, y) => S.uv('side', q < 0 ? zc / 2 - x : zc / 2 + x, y + 0.8), { round: 0.006, dents: [[0.1, -0.35, 0.05, 0.003]] }), q * (w / 2 - 0.004), 0.07 + 0.8, zc / 2, (q * Math.PI) / 2)
  l.push(at(press(w - 0.008, zc, (x, y) => S.uv('top', x + w / 2, y + zc / 2)), 0, h - 0.014, zc / 2, -Math.PI / 2))
  const pull = (g: G) => lay(g, S, 'grip', (x, y) => [0.06 + x, y + 0.02])
  l.push(at(pull(grip(0.34, 0.03)), w / 2 - 0.045, split + 0.02, zd - 0.002), at(pull(grip(0.46, 0.03)), w / 2 - 0.045, split - 0.03, zd - 0.002, 0, 0, Math.PI))
  const hinge = lay(merge([at(softBox(0.09, 0.02, 0.07, 0.008, 3), -w / 2 + 0.055, h - 0.002, zc + 0.03), at(softBox(0.05, 0.014, 0.04, 0.006, 3), w / 2 - 0.05, h - 0.006, zc + 0.03)]), S, 'top', (x, y, z) => [x + w / 2, z])
  const dark = plain(s, '#3a322a', 0.75), slot: G[] = [at(box(w - 0.03, 0.062, 0.02, { bevel: 0 }), 0, 0.047, zc - 0.03), at(box(w - 0.05, 1.6, zc - 0.06, { bevel: 0 }), 0, 0.86, zc / 2 - 0.01)]; for (let i = 0; i < 26; i++) slot.push(at(box(0.012, 0.044, 0.008, { bevel: 0.002 }), -w / 2 + 0.05 + (i * (w - 0.1)) / 25, 0.05, zc - 0.015, -0.25))
  // the magnetic gasket shows as a grey-brown line all round, blackened with mildew at the hinge side
  const rim = (y0: number, y1: number) => [-1, 1].map((q) => at(box(0.014, y1 - y0, 0.024, { bevel: 0.003 }), q * (w / 2 - 0.018), (y0 + y1) / 2, zc + 0.011)).concat([y0 + 0.012, y1 - 0.012].map((y) => at(box(w - 0.03, 0.014, 0.024, { bevel: 0.003 }), 0, y, zc + 0.011)))
  const feet = [-1, 1].flatMap((q) => [0.08, zc - 0.08].map((z) => at(cyl(0.018, 0.018, 0.026, 18, 'x'), q * (w / 2 - 0.06), 0.018, z)))
  const g = new THREE.Group(); g.add(s.mesh(merge([...l, hinge]), S.mat), s.mesh(merge([...slot, ...feet]), dark), s.mesh(merge([...rim(split + 0.006, h - 0.01), ...rim(lo + 0.004, split - 0.006)]), plain(s, '#8d816a', 0.7)), s.mesh(at(box(0.055, 0.007, 0.05, { bevel: 0.002 }), -w / 2 + 0.04, split, zd - 0.026), chrome(s))); return g
}

/** Built-in dishwasher: brown control strip with a row of buttons, latch and timer dial, all printed; door in a chrome trim frame. */
export function oldDishwasher(s: Stage, w = 0.594): THREE.Object3D {
  const d = 0.6, W = w * 1000, ph = 0.135, dh = 0.555, lh = 0.09, inside = (t: number, l: number) => Math.min(l - 0.009, Math.max(0.009, t)) // the folded edge takes its colour from just inside the rim, not from the chips on it
  const S = painted(s, 'washer', 1220, 720, 1.4, () => ({
    panel: { at: [5, 5, W, ph * 1000], base: '#3b3029', rough: 0.34, art: (x, a, b) => {
      fill(x, '#a39c8c', 0, 0, a, 2.2); fill(x, '#a39c8c', 0, b - 2.2, a, 2.2); const ink = '#d8ceb4'; badge(x, b, 60, 112, 62, 'FAIRMOOR')
      'NORMAL,HEAVY,RINSE HOLD,ENERGY SAVER,HEATED DRY,CANCEL'.split(',').forEach((t, i) => { word(x, t, 126 + i * 42, 32, 5.6, ink, { wide: 37 }); fill(x, '#1d1713', 109 + i * 42, 43, 34, 24) })
      word(x, 'CYCLE', 236, 86, 6, ink); fill(x, ink, 126, 85.6, 92, 0.9); fill(x, ink, 254, 85.6, 92, 0.9)
      spot(x, b, W - 92, 62, 0, () => { x.strokeStyle = ink; for (let i = 0; i < 48; i++) { const q = (i / 48) * 6.2832, long = i % 6 ? 3 : 7; x.lineWidth = i % 6 ? 0.8 : 1.4; x.beginPath(); x.moveTo(Math.cos(q) * 40, Math.sin(q) * 40); x.lineTo(Math.cos(q) * (40 + long), Math.sin(q) * (40 + long)); x.stroke() } word(x, 'OFF', 0, -53, 7, ink, { bold: true }); word(x, 'WASH', 60, -30, 6, ink); word(x, 'RINSE', 60, 34, 6, ink); word(x, 'DRY', -58, 32, 6, ink) })
    }, age: (u, v, c) => { film(c, u, v, { hands: [[0.3, 0.07, 0.12], [w - 0.09, 0.07, 0.1]] }); c.to([190, 178, 150], 0.16 * ss(0.5, 0.9, cloud(u * 7, v * 7)), 0.7) } },
    door: { at: [5, 150, W, dh * 1000], base: ALMOND, rough: 0.34, art: (x, a, b) => { scratches(x, a, b, 34, 5) }, age: (u, v, c) => { enamel(w, dh, [[w / 2, dh, 0.16]], 0.12)(u, v, c); for (const [m, q] of [[0.12, 0.16], [0.33, 0.28], [0.41, 0.12]]) c.to(GREASE, 0.4 * run(u, v, m, dh, q, 0.006, m * 9), 0.6) } },
    low: { at: [610, 5, W, lh * 1000], base: '#d4c7a5', rough: 0.45, art: (x, a, b) => scratches(x, a, b, 24, 9), age: enamel(w, lh, [], 0.09) },
    side: { at: [610, 110, 600, 600], base: '#8f8c83', rough: 0.6, age: (u, v, c) => { film(c, u, v, { foot: 0.3 }); dusty(c, u, v, 0.5); c.to([96, 82, 60], 0.16 * ss(0.45, 0.9, cloud(u * 2, v * 1.4)), 0.9) } },
  }))
  const l: G[] = [at(press(w, ph, (x, y) => S.uv('panel', x + w / 2, y + ph / 2), { deep: 0.034, round: 0.004 }), 0, 0.786, d + 0.032), at(press(w, dh, (x, y) => S.uv('door', inside(x + w / 2, w), inside(y + dh / 2, dh)), { deep: 0.03, round: 0.003, marks: [[-w / 2 + 0.016, -dh / 2 + 0.016, w / 2 - 0.016, dh / 2 - 0.016, -0.0035, 0.004, 0.004]], dents: [[0.1, -0.12, 0.03, 0.002]] }), 0, 0.438, d + 0.026), at(press(w, lh, (x, y) => S.uv('low', inside(x + w / 2, w), inside(y + lh / 2, lh)), { round: 0.004 }), 0, 0.112, d + 0.008)]
  for (const q of [-1, 1]) l.push(at(press(d, 0.76, (x, y) => S.uv('side', x + d / 2, ((y + 0.38) * 0.6) / 0.76), { round: 0.004 }), q * (w / 2 - 0.004), 0.47, d / 2, 0, (q * Math.PI) / 2))
  l.push(at(press(w - 0.008, d, (x, y) => S.uv('side', x + d / 2, y + d / 2)), 0, 0.849, d / 2, -Math.PI / 2))
  const x = w / 2 - 0.092, y = 0.786 - ph / 2 + 0.062, z = d + 0.032, key: G[] = []; for (let i = 0; i < 6; i++) key.push(at(softBox(0.03, 0.02, i === 3 ? 0.006 : 0.012, 0.002, 2), -w / 2 + 0.126 + i * 0.042, 0.786 + ph / 2 - 0.055, z + 0.002))
  const knob = [at(lathe([[0, 0], [0.034, 0], [0.034, 0.004], [0.027, 0.008], [0.0255, 0.022], [0.022, 0.026], [0, 0.026]], 40), x, y, z, Math.PI / 2), at(softBox(0.009, 0.05, 0.012, 0.003, 2), x, y, z + 0.028, 0, 0, 0.6)]
  const black = plain(s, '#1b1815', 0.6), g = new THREE.Group(), pull = at(extrude([[0, 0], [0.024, 0.004], [0.026, 0.016], [0.012, 0.022], [0, 0.022]], 0.2, { bevel: 0.002 }), 0, 0.786 - ph / 2 - 0.004, z - 0.002, 0, -Math.PI / 2)
  g.add(s.mesh(merge(l), S.mat), s.mesh(merge([...key, ...knob, pull]), plain(s, '#c9bb96', 0.42)), s.mesh(merge([at(box(w - 0.02, 0.08, 0.02, { bevel: 0 }), 0, 0.045, d - 0.075), at(box(w - 0.03, 0.72, d - 0.05, { bevel: 0 }), 0, 0.47, d / 2 - 0.01), ...[-1, 1].flatMap((q) => [0.06, d - 0.13].map((zz) => at(cyl(0.012, 0.014, 0.1, 12), q * (w / 2 - 0.05), 0.05, zz)))]), black))
  return g
}

/** 30" electric coil range with what years of cooking left on it. Back at z = 0. */
export function oldRange(s: Stage): THREE.Object3D {
  const q = scan(s, 'range-coil', { tint: '#ece0bd', rough: 1.15 }); if (!q) return app.oldRange(s)
  const g = new THREE.Group(), up = 0.026, zc = 0.352; q.position.set(0, up, zc); g.add(q, s.mesh(merge([...[-1, 1].flatMap((a) => [0.07, 0.56].map((z) => at(cyl(0.014, 0.018, up + 0.01, 14), a * 0.32, up / 2, z))), at(box(0.7, 0.02, 0.5, { bevel: 0 }), 0, up + 0.012, 0.3)]), plain(s, '#2b2723', 0.8)))
  // boiled-over rings round the coils, runs down the front edge and grease on the door glass
  const rings: [number, number, number][] = [[-0.19, 0.297, 0.115], [0.213, 0.272, 0.083], [-0.216, 0.516, 0.083], [0.188, 0.494, 0.115]]
  const top = spill(s, 'cooktop', 0.744, 0.5, 0.004, (x, z) => { let a = 0; for (const [bx, bz, r] of rings) { const dx = x - 0.372 - bx, dz = z + 0.13 - bz, e = Math.hypot(dx, dz) - r; if (e > 0.002) a = Math.max(a, ss(0.05, 0, e + 0.045 * (cloud(dx * 6 + r * 31, dz * 6) - 0.35)) * (0.35 + 0.75 * cloud(x * 14, z * 14))) } return heap([[70, 42, 22], a * 0.75], [GREASE, 0.1 + 0.3 * ss(0.5, 0.9, cloud(x * 5, z * 5))]) }, 0.5); top.position.set(-0.372, up + 0.8835, 0.13)
  const door = grime(s, 'oven', 0.72, 0.5, 0.005, (u, v) => heap([[120, 98, 66], 0.34 * run(u, v, 0.2, 0.5, 0.34, 0.012, 1) + 0.3 * run(u, v, 0.47, 0.5, 0.22, 0.01, 4) + 0.22 * run(u, v, 0.58, 0.5, 0.4, 0.014, 7)], [[150, 138, 116], 0.05 + 0.13 * ss(0.4, 0.9, cloud(u * 3, v * 3)) + 0.1 * (cloud(u * 17, v * 15) - 0.4)]), 0.55); door.position.set(-0.36, 0.225 + up, zc + 0.3035)
  g.add(top, door); return g
}
/** Range hood under the short cabinet, bottom at y = 0, back at z = 0: greasy lip, dust stuck on the slope */
export function oldHood(s: Stage): THREE.Object3D {
  const q = scan(s, 'range-hood', { tint: '#e6d9b4', rough: 1.2, size: [0.995, 0.735, 0.92] }); if (!q) return app.oldHood(s)
  const g = new THREE.Group(), z = 0.266 * 0.92; q.position.set(0, 0, z + 0.002); g.add(q)
  const face = grime(s, 'hoodface', 0.7, 0.05, 0.004, (u, v) => heap([[92, 66, 32], 0.5 * ss(0.03, 0, v) * (0.3 + cloud(u * 8, v * 9)) + 0.4 * run(u, v, 0.18, 0.05, 0.05, 0.004, 2) + 0.4 * run(u, v, 0.5, 0.05, 0.045, 0.004, 5)], [TEA, 0.3 * cloud(u * 3, v * 4)]), 0.5); face.position.set(-0.35, 0.001, 2 * z + 0.004); g.add(face)
  return g
}

// ---- what hangs on the refrigerator --------------------------------------------------------------------

/** Papers held by magnets, on the plane z = 0, x from the middle of the door and y in the room. A child's picture, the school calendar, a takeout menu, snapshots (only coloured shapes), a list, a dentist's card. */
export function fridgePapers(s: Stage): { early: THREE.Object3D; late: THREE.Object3D } {
  const S = painted(s, 'papers', 900, 620, 1.7, () => ({
    kid: { at: [5, 5, 279, 216], base: '#e9e5d8', rough: 0.9, art: (x, w, h) => {
      const r = rng(4), wax = (c: string, t: number, l: V2[]) => { x.strokeStyle = c; x.lineWidth = t; x.lineCap = x.lineJoin = 'round'; for (let k = 0; k < 2; k++) { x.beginPath(); l.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a + (r() - 0.5) * 3, b + (r() - 0.5) * 3)); x.stroke() } }
      for (let i = 0; i < 46; i++) wax('#4f9147', 3.4, [[4 + i * 6, 205 - 9 * r()], [9 + i * 6, 178 + 8 * r()]]); for (let i = 0; i < 22; i++) wax('#5f97cf', 3.6, [[i * 13, 8 + 8 * r()], [i * 13 + 14, 14 + 16 * r()]])
      wax('#c23b2e', 4, [[92, 178], [92, 112], [176, 110], [177, 178], [92, 178]]); for (let i = 0; i < 12; i++) wax('#d85a45', 3.4, [[96 + i * 6.6, 116], [94 + i * 6.8, 174]]); wax('#7a4a2c', 5, [[84, 114], [134, 66], [186, 112], [84, 114]]); wax('#f1ead9', 6, [[108, 134], [124, 134], [124, 150], [108, 150], [108, 134]]); wax('#53351f', 5, [[144, 176], [144, 144], [160, 144], [160, 176]])
      for (let i = 0; i < 9; i++) wax('#efb52b', 4, [[238, 42], [238 + 30 * Math.cos(i * 0.7), 42 + 30 * Math.sin(i * 0.7)]]); for (const [a, c, k] of [[34, '#8b3f8f', 1], [58, '#2f5da8', 0.72], [212, '#d9742c', 0.8]] as [number, string, number][]) { wax(c, 6 * k, [[a, 178], [a, 178 - 34 * k], [a - 12 * k, 178 - 18 * k], [a, 178 - 32 * k], [a + 13 * k, 178 - 20 * k]]); wax('#40332b', 3, [[a - 7 * k, 178 - 44 * k], [a, 178 - 52 * k], [a + 7 * k, 178 - 44 * k], [a, 178 - 37 * k], [a - 7 * k, 178 - 44 * k]]) }
    } },
    school: { at: [290, 5, 216, 279], base: '#ebe8dd', rough: 0.85, art: (x, w) => { fill(x, '#2f4f86', 8, 8, w - 16, 26); word(x, 'SCHOOL CALENDAR', w / 2, 22, 13, '#f3efe2', { bold: true }); word(x, 'OAK RUN ELEMENTARY', w / 2, 42, 7, '#2d2a26'); 'SEP OCT NOV DEC JAN FEB MAR APR MAY JUN JUL AUG'.split(' ').forEach((m, i) => { const l = 10 + (i % 3) * 67, t = 52 + Math.floor(i / 3) * 55; fill(x, '#c9d3e4', l, t, 62, 9); word(x, m, l + 31, t + 5, 7, '#24324c', { bold: true }); for (let k = 0; k < 31; k++) { const a = l + 5 + (k % 7) * 8.7, b = t + 15 + Math.floor(k / 7) * 7.4; if ((k * 7 + i * 5) % 23 === 0) fill(x, '#e9c44a', a - 4, b - 3, 8, 6); word(x, String(k + 1), a, b, 4.4, '#38342e') } }); x.strokeStyle = '#c0392f'; x.lineWidth = 1.6; x.beginPath(); x.ellipse(108, 142, 9, 7, 0.2, 0, 7); x.stroke() } },
    menu: { at: [515, 5, 108, 279], base: '#e8d9b0', rough: 0.55, art: (x, w, h) => { fill(x, '#a8271f', 0, 0, w, 58); word(x, 'GARDEN', w / 2, 20, 17, '#f0cf6a', { bold: true }); word(x, 'CHINESE FOOD', w / 2, 40, 10, '#f3e6c4', { bold: true, wide: 96 }); word(x, 'CARRY OUT', w / 2, 68, 9, '#a8271f', { bold: true }); for (let k = 0; k < 4; k++) { fill(x, '#a8271f', 8, 80 + k * 46, w - 16, 7); for (let i = 0; i < 6; i++) { fill(x, '#4b3a28', 8, 91 + k * 46 + i * 5.6, 44 + ((i * 17 + k * 11) % 24), 1.8); fill(x, '#4b3a28', w - 20, 91 + k * 46 + i * 5.6, 12, 1.8) } } word(x, 'WE DELIVER', w / 2, h - 9, 9, '#a8271f', { bold: true }) } },
    snapA: { at: [635, 5, 152, 102], base: '#e9e6dd', rough: 0.24, art: (x, w, h) => { const g = x.createLinearGradient(0, 5, 0, h); g.addColorStop(0, '#8fb3d4'); g.addColorStop(0.55, '#c8d6d4'); g.addColorStop(0.56, '#c9b283'); g.addColorStop(1, '#a88d5c'); x.fillStyle = g; x.fillRect(5, 5, w - 10, h - 10); for (const [a, b, c, k] of [[52, 58, '#b9433a', 1], [82, 60, '#3d6aa0', 1.1], [106, 66, '#e2b84a', 0.7]] as [number, number, string, number][]) { x.fillStyle = c; x.beginPath(); x.ellipse(a, b + 16, 13 * k, 20 * k, 0, 0, 7); x.fill(); x.fillStyle = '#c99c7a'; x.beginPath(); x.ellipse(a, b - 10 * k, 7 * k, 8 * k, 0, 0, 7); x.fill() } } },
    snapB: { at: [635, 115, 102, 152], base: '#e6e2d6', rough: 0.24, art: (x, w, h) => { fill(x, '#46603c', 5, 5, w - 10, h - 10); for (let i = 0; i < 40; i++) { x.fillStyle = ['#5d7a48', '#38502f', '#7f9460'][i % 3]; x.beginPath(); x.ellipse(8 + ((i * 37) % 86), 8 + ((i * 23) % 80), 9, 7, 0, 0, 7); x.fill() } x.fillStyle = '#b88a54'; x.beginPath(); x.ellipse(50, 106, 27, 21, 0, 0, 7); x.ellipse(70, 78, 13, 14, 0, 0, 7); x.fill() } },
    list: { at: [745, 115, 100, 150], base: '#ead978', rough: 0.9, art: (x, w, h) => { x.strokeStyle = 'rgba(96,130,170,.6)'; x.lineWidth = 0.6; for (let y = 26; y < h; y += 9) { x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke() } for (let i = 0; i < 9; i++) scrawl(x, i % 3 ? '~' : '~ ~', 9, 34 + i * 13, 9, '#26386b', 30 + i, 0.9) } },
    card: { at: [800, 5, 89, 51], base: '#dfe8ea', rough: 0.6, art: (x, w) => { fill(x, '#3f8b95', 0, 0, w, 13); word(x, 'FAMILY DENTAL', w / 2, 7, 7.4, '#f2f5f3', { bold: true }); lines(x, 6, 18, 60, 14, 4, '#3a4a4d', 5); scrawl(x, '3/14  2-30', 10, 46, 9, '#233c86', 4, 0.9) } },
    sun: { at: [5, 300, 300, 300], base: '#d9c9a0' },
  }))
  /** Sheet of paper by its cell, held at `pin` (0..1 from the lower left); it stands off the door the more the farther from there, corners curl */
  const sheet = (cell: string, w: number, h: number, pins: V2[], curl: number): G => weave(steps(0, w, w / 9), steps(0, h, h / 9), (u, v) => { let d = 9; for (const p of pins) d = Math.min(d, Math.hypot((u - p[0] * w) / w, ((v - p[1] * h) / h) * 1.1)); const c = Math.min(u, w - u) / w, e = ss(0.25, 1.1, d); return [[u - w / 2, v - h / 2, 0.0012 + curl * e * (0.35 + 0.9 * ss(0.3, 0, c)) + 0.0015 * d * cloud(u * 9, v * 9)], S.uv(cell, u, v)] })
  const make = (l: [string, number, number, number, number, number, number, V2[]][]) => { const o: G[] = []; for (const [cell, w, h, x, y, tilt, curl, pins] of l) o.push(at(sheet(cell, w, h, pins, curl), x, y, 0, 0, 0, tilt)); const m = s.mesh(merge(o), S.mat); m.material = mats(s, 'papers', () => { const q = s.mats.copy(S.mat); q.side = THREE.DoubleSide; return q }); return m }
  const dot = (x: number, y: number, r: number, c: string) => s.mesh(at(lathe([[0, 0.0022], [r, 0.0022], [r, 0.005], [r * 0.82, 0.0082], [0, 0.0092]], 26), x, y, 0, Math.PI / 2), plain(s, c, 0.35))
  const early = new THREE.Group(), late = new THREE.Group()
  early.add(make([['kid', 0.279, 0.216, -0.13, 0.98, 0.035, 0.016, [[0.5, 0.95], [0.06, 0.1]]], ['snapA', 0.152, 0.102, 0.02, 1.47, -0.07, 0.007, [[0.5, 0.9]]], ['list', 0.1, 0.15, 0.115, 0.885, -0.05, 0.02, [[0.5, 0.95]]], ['card', 0.089, 0.051, -0.3, 1.365, 0.05, 0.003, [[0.5, 0.8]]]]), dot(-0.133, 1.077, 0.014, '#b5352b'), dot(-0.25, 0.888, 0.011, '#e0b23a'), dot(0.017, 1.511, 0.012, '#3c6fa8'), dot(0.111, 0.952, 0.016, '#e8e4d6'), dot(-0.302, 1.381, 0.009, '#4d8a53'))
  late.add(make([['school', 0.216, 0.279, -0.2, 1.505, -0.02, 0.014, [[0.08, 0.96], [0.92, 0.96]]], ['menu', 0.108, 0.279, 0.105, 1.045, 0.03, 0.022, [[0.5, 0.93]]], ['snapB', 0.102, 0.152, -0.31, 0.79, -0.04, 0.008, [[0.5, 0.92]]]]), dot(-0.288, 1.631, 0.012, '#d9742c'), dot(-0.112, 1.628, 0.01, '#3b3936'), dot(0.096, 1.166, 0.015, '#3f8b95'), dot(-0.305, 0.857, 0.012, '#b5352b'))
  return { early, late }
}

// ---- walls --------------------------------------------------------------------------------------------

/** Almond wiring device with its cover, wall at z = 0: two outlets, a switch, or a switch over one outlet in a single box. The cover can come off by itself. */
export function wallPlate(s: Stage, kind: 'duplex' | 'switch' | 'combo'): { device: THREE.Object3D; cover: THREE.Object3D } {
  const ivory = plain(s, '#cdbd94', 0.42), dark = plain(s, '#2a241d', 0.8), hole = kind === 'duplex' ? [0.0195, -0.0195] : kind === 'combo' ? [-0.0195] : [], a: G[] = [], b: G[] = [], cover: G[] = [], c = 0.0055
  // cover plate: rolled edge, dirt in the corners is drawn; screw in the middle
  cover.push(at(softBox(0.0705, 0.115, 0.009, 0.0035, 3), 0, 0, 0.0012), at(lathe([[0, 0], [0.0034, 0], [0.003, 0.0012], [0, 0.0016]], 14), 0, 0, c, Math.PI / 2))
  for (const y of hole) { a.push(at(extrude(Array.from({ length: 28 }, (_, i) => { const q = (i / 28) * 6.2832; return [0.0168 * Math.cos(q), Math.max(-0.0137, Math.min(0.0137, 0.0168 * Math.sin(q)))] as V2 }), 0.008, { bevel: 0.0008 }), 0, y, 0.0035)); b.push(at(box(0.0022, 0.0085, 0.001, { bevel: 0 }), -0.0063, y + 0.0035, 0.0079), at(box(0.0022, 0.007, 0.001, { bevel: 0 }), 0.0063, y + 0.0035, 0.0079), at(cyl(0.0026, 0.0026, 0.001, 10, 'z'), 0, y - 0.0065, 0.0079)) }
  if (kind !== 'duplex') { const y = kind === 'combo' ? 0.0195 : 0; b.push(at(box(0.0105, 0.024, 0.001, { bevel: 0 }), 0, y, c + 0.0004)); a.push(at(softBox(0.0088, 0.011, 0.018, 0.002, 2), 0, y + 0.004, 0.012, -0.5)) }
  a.push(at(box(0.034, 0.07, 0.004, { bevel: 0.001 }), 0, 0, -0.0015)); b.push(at(box(0.052, 0.078, 0.004, { bevel: 0 }), 0, 0, -0.005))
  const smear = grime(s, 'plate', 0.0705, 0.115, 0.003, (u, v) => heap([GREASE, 0.5 * ss(0.012, 0, Math.min(u, 0.0705 - u, v, 0.115 - v)) * cloud(u * 40, v * 40) + 0.25 * cloud(u * 22, v * 22)]), 0.7); smear.position.set(-0.03525, -0.0575, c + 0.0004)
  const device = new THREE.Group(), front = new THREE.Group(); device.add(s.mesh(merge(a), ivory), s.mesh(merge(b), dark)); front.add(s.mesh(merge(cover), plain(s, '#d6c8a2', 0.4)), smear); return { device, cover: front }
}
/** Cord from a machine to an outlet: `end` is the point on the wall, the plug sticks out along `out` */
export function plugged(s: Stage, end: V3, out: V3, way: V3[], color = '#2b2825', r = 0.0032): THREE.Mesh {
  const [x, y, z] = end, [a, b, c] = out, turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(a, b, c)), p = (d: number, dy = 0): V3 => [x + a * d, y + b * d + dy, z + c * d]
  const body = merge([at(softBox(0.026, 0.024, 0.026, 0.005, 3), 0, 0, 0.018), at(lathe([[0.0075, 0], [0.006, 0.014], [0.0042, 0.018], [0, 0.018]], 14), 0, 0, 0.03, Math.PI / 2)]); body.applyQuaternion(turn); body.translate(x, y, z)
  return s.mesh(merge([body, tube([p(0.044), p(0.062, -0.006), ...way], r, { radial: 8, seg: 60 })]), plain(s, color, 0.55))
}
/** Coiled handset cord from a to b, hanging in a loop */
export function coilCord(s: Stage, a: V3, b: V3, drop: number, color = '#2c2824'): THREE.Mesh {
  const mid: V3 = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - drop, (a[2] + b[2]) / 2 + 0.02], c = new THREE.CatmullRomCurve3([a, [a[0] * 0.8 + mid[0] * 0.2, (a[1] + mid[1]) / 2, a[2]], mid, [b[0] * 0.8 + mid[0] * 0.2, (b[1] + mid[1]) / 2, b[2]], b].map((q) => new THREE.Vector3(...(q as V3)))), n = 1500, turns = 128, pts: V3[] = []
  for (let i = 0; i <= n; i++) { const t = i / n, q = c.getPointAt(t), d = c.getTangentAt(t), e = new THREE.Vector3(0, 0, 1).cross(d).normalize(), f = d.clone().cross(e), w = t * turns * 6.2832, r = 0.0064 * ss(0, 0.03, t) * ss(1, 0.97, t); q.addScaledVector(e, Math.cos(w) * r).addScaledVector(f, Math.sin(w) * r); pts.push(q.toArray() as V3) }
  return s.mesh(tube(pts, 0.0019, { radial: 4, seg: n }), plain(s, color, 0.5))
}
/** Vinyl vertical blinds on a real head rail with carriers, valance with returns, bead chain below, wand; mostly pushed to the left. `x0`..`x1` and `top` of the door opening, wall at z = 0. */
export function verticalBlinds(s: Stage, x0: number, x1: number, top: number): THREE.Object3D {
  const g = new THREE.Group(), rail = top - 0.02, z = 0.082, a0 = x0 - 0.06, a1 = x1 + 0.06, w = a1 - a0, xm = (a0 + a1) / 2, len = rail - 0.055 - 0.022
  const S = painted(s, 'vanes', 380, 700, 1.1, () => Object.fromEntries([0, 1, 2, 3].map((i) => [`v${i}`, { at: [5 + i * 94, 5, 89, 690], base: ['#cfc4a6', '#cabf9f', '#d3c8ab', '#c6b995'][i], rough: 0.55, age: (u: number, v: number, c: Coat) => { film(c, u * 2 + i, v, { yellow: 0.3 }); c.to([112, 100, 78], 0.5 * ss(0.1, 0, v) * (0.3 + cloud(u * 9 + i, v * 4)) + 0.16 * ss(0.5, 0.9, cloud(u * 22 + i * 3, v * 0.6)), 0.8) } }])))
  const skin = mats(s, 'vanes', () => { const q = s.mats.copy(S.mat); q.side = THREE.DoubleSide; return q }), l: G[] = [], pin: G[] = [], bead: V3[] = []
  for (let i = 0; i < 20; i++) {
    const x = x0 + 0.05 + (i < 14 ? i * 0.029 : 13 * 0.029 + (i - 13) * 0.058), odd = i === 16 ? -0.55 : i === 9 ? 0.16 : 0, turn = 1.3 - (i % 3) * 0.06 - (i > 13 ? 0.18 : 0) + odd, lean = i === 16 ? 0.012 : 0.002 * ((i * 7) % 5 - 2)
    // each vane is slightly hollow; the neck at the top hooks into its carrier
    const v = weave([-1, -0.6, -0.2, 0.2, 0.6, 1].map((q) => q * 0.0445), [0, 0.25, 0.5, 0.75, 1], (u, q) => [[u, q * len, 0.0055 * (1 - (u / 0.0445) ** 2) + 0.003 * Math.sin(q * 3 + i)], S.uv(`v${i % 4}`, u + 0.0445, q * 0.69)]); l.push(at(v, x, 0.055, z, 0, turn, lean)); bead.push([x - lean * 0.2, 0.066, z])
    pin.push(at(box(0.012, 0.03, 0.003, { bevel: 0 }), x - lean * len, rail - 0.012, z, 0, turn), at(softBox(0.016, 0.01, 0.022, 0.002, 2), x, rail + 0.003, z))
  }
  const cream = plain(s, '#cbbf9d', 0.5), chain: G[] = [tube(bead.flatMap((p, i) => { const n = bead[i + 1]; return n ? [p, [(p[0] + n[0]) / 2, p[1] - 0.012, z + 0.03 * (i % 2 ? 1 : -1)] as V3] : [p] }), 0.0014, { radial: 5, seg: 120 }), tube([[a1 - 0.06, rail, z + 0.022], [a1 - 0.062, 1.4, z + 0.02], [a1 - 0.052, 0.86, z + 0.02], [a1 - 0.044, 1.4, z + 0.022], [a1 - 0.046, rail, z + 0.022]], 0.0019, { radial: 6, seg: 60 })]
  g.add(s.mesh(merge(l), skin), s.mesh(merge([...pin, ...chain]), plain(s, '#d9d3c0', 0.4)), s.mesh(merge([at(box(w - 0.02, 0.022, 0.04, { bevel: 0.002 }), xm, rail + 0.019, z), ...[0.12, 0.5, 0.88].map((q) => at(box(0.03, 0.004, z - 0.01, { bevel: 0 }), a0 + w * q, rail + 0.032, z / 2 + 0.004))]), plain(s, '#a9a08a', 0.4, 0.6)))
  // the valance clips on in front and hides rail and carriers
  g.add(s.mesh(merge([at(box(w, 0.095, 0.005, { bevel: 0.002 }), xm, rail + 0.006, z + 0.046), ...[a0, a1].map((x) => at(box(0.005, 0.095, z + 0.03, { bevel: 0.0015 }), x, rail + 0.006, (z + 0.046) / 2 + 0.008)), at(box(w, 0.005, 0.02, { bevel: 0.0015 }), xm, rail + 0.055, z + 0.037)]), cream)); return g
}
/** Aluminium mini blind pulled up unevenly, `x0`..`x1` wide, hung from `top` down to about `low`; head rail, strings, wand, one bent slat */
export function miniBlind(s: Stage, x0: number, x1: number, top: number, low: number, z: number): THREE.Object3D {
  const w = x1 - x0, xm = (x0 + x1) / 2, l: G[] = [], skew = 0.011, slat = (y: number, tilt: number, bent = false) => { const g = weave(steps(-w / 2, w / 2, 0.08), [-1, -0.5, 0, 0.5, 1].map((q) => q * 0.0125), (u, v) => [[u, 0.0016 * (1 - (v / 0.0125) ** 2) - (bent ? 0.02 * Math.exp(-(((u - w * 0.22) / 0.05) ** 2)) : 0), v], [u, v]]); return at(g, xm, y, z, tilt, 0, (y - top) * skew) }
  const rail = low + 0.012, stack = 12, y0 = rail + 0.012 + stack * 0.0036, n = Math.floor((top - 0.03 - y0) / 0.0205)
  for (let i = 0; i < n; i++) l.push(slat(top - 0.034 - i * 0.0205, 0.62 + 0.05 * Math.sin(i * 2.1), i === n - 3)); for (let i = 0; i < stack; i++) l.push(slat(y0 - 0.004 - i * 0.0036, 0.05))
  const cream = two(s, '#d9d0b8', 0.45), g = new THREE.Group(), turn = (low - top) * skew
  g.add(s.mesh(merge(l), cream), s.mesh(merge([at(box(w, 0.026, 0.027, { bevel: 0.002 }), xm, top - 0.013, z), at(box(w - 0.004, 0.011, 0.02, { bevel: 0.003 }), xm, rail, z, 0, 0, turn), ...[-0.4, 0, 0.4].flatMap((q) => [-0.0115, 0.0115].map((d) => at(box(0.0016, top - rail, 0.0012, { bevel: 0 }), xm + q * w, (top + rail) / 2, z + d))), at(cyl(0.0035, 0.0035, 0.52, 6), x0 + 0.08, top - 0.29, z + 0.024, 0.03, 0, 0.02)]), plain(s, '#d3c9af', 0.45))); return g
}
/** Painted wood that lines the window opening back to the sash, and the deep sill board with rounded nose that belongs to an old casing */
export const windowLining = ([x0, y0, x1, y1]: [number, number, number, number], back = 0.064): G[] => { const t = 0.016, h = y1 - y0; return [at(box(t, h, back, { bevel: 0.001, grain: 'y' }), x0 + t / 2, (y0 + y1) / 2, -back / 2), at(box(t, h, back, { bevel: 0.001, grain: 'y' }), x1 - t / 2, (y0 + y1) / 2, -back / 2), at(box(x1 - x0, t, back, { bevel: 0.001 }), (x0 + x1) / 2, y1 - t / 2, -back / 2), at(softBox(x1 - x0 + 0.2, 0.021, 0.09, 0.008, 3), (x0 + x1) / 2, y0 - 0.0045, 0.04), at(box(x1 - x0, 0.02, back + 0.01, { bevel: 0.001 }), (x0 + x1) / 2, y0 - 0.004, -back / 2 + 0.005)] }

// ---- small things ------------------------------------------------------------------------------------

/** Set of printed tin canisters, largest first, on the counter; one stands a little askew */
export function canisters(s: Stage, which = [0, 1, 2, 3]): THREE.Object3D {
  const size: V2[] = [[0.066, 0.196], [0.059, 0.17], [0.052, 0.146], [0.046, 0.122]], name = ['FLOUR', 'SUGAR', 'COFFEE', 'TEA'], X = [0, 0.137, 0.262, 0.376]
  const S = painted(s, 'tins', 1000, 460, 1.7, () => Object.fromEntries(name.flatMap((t, i): [string, never][] => { const [r, h] = size[i], W = r * 6283, H = h * 1000, L = [5, 430, 5, 340][i], T = [5, 5, 215, 215][i]; return [[t, { at: [L, T, W, H], base: '#dccfa9', rough: 0.4, art: (x: Ctx, w: number, b: number) => {
    fill(x, '#8c4a24', 0, b - 16, w, 7); fill(x, '#c58a35', 0, b - 27, w, 6); fill(x, '#8c4a24', 0, 7, w, 4)
    for (let k = 0; k < 2; k++) { const c = w * (0.25 + k * 0.5); word(x, t, c, b * 0.44, b * 0.13, '#5b3318', { bold: true, wide: w * 0.36 }); for (const [dx, k2, col] of [[-0.09, 1, '#b8662c'], [0.02, 1.35, '#a04a22'], [0.12, 0.8, '#cf9a45']] as [number, number, string][]) { const a = c + dx * w, y = b * 0.76, q = b * 0.075 * k2; fill(x, '#e9dcb8', a - q * 0.26, y - q * 0.3, q * 0.52, q * 1.3); x.fillStyle = col; x.beginPath(); x.ellipse(a, y - q * 0.2, q, q * 0.85, 0, Math.PI, 0); x.fill() } }
  }, age: (u: number, v: number, c: Coat) => { film(c, u, v, { yellow: 0.35 }); c.to([122, 74, 40], ss(0.006, 0, Math.min(v, h - v)) * ss(0.4, 0.7, cloud(u * 7 + i, v * 5)), 0.9); c.to(GREASE, 0.3 * ss(0.55, 0.85, cloud(u * 5 + i, v * 4)), 0.6) } } as never], [`${t}lid`, { at: [850, 5 + i * 112, 110, 104], base: '#a1602c', rough: 0.42, art: (x: Ctx, w: number, b: number) => scratches(x, w, b, 12, i + 2), age: (u: number, v: number, c: Coat) => { film(c, u, v, { yellow: 0.2 }); dusty(c, u, v, 0.4) } } as never]] })))
  const l: G[] = [], knob: G[] = []
  for (const i of which) {
    const [r, h] = size[i], t = name[i], N = 40, wall = weave(Array.from({ length: N + 1 }, (_, k) => k / N), [0, 0.02, 0.98, 1], (u, v) => { const q = -u * 6.28318 - 0.4 - i, e = v === 0 || v === 1 ? r - 0.0015 : r; return [[Math.sin(-q) * e, v * h, Math.cos(-q) * e], S.uv(t, u * r * 6.28318, v * h)] })
    const lid = lay(lathe([[r + 0.0012, h - 0.018], [r + 0.0022, h - 0.017], [r + 0.0022, h - 0.002], [r - 0.002, h + 0.002], [r - 0.008, h + 0.001], [r - 0.012, h + 0.005], [0.01, h + 0.008], [0, h + 0.008]], 44), S, `${t}lid`, (x, y, z) => [0.055 + (x * 0.05) / r, 0.052 + (z * 0.05) / r])
    const p: V3 = [X[i], 0, [0, 0.012, 0.004, 0.03][i]]; l.push(at(wall, ...p), at(lid, ...p)); knob.push(at(lathe([[0, h + 0.006], [0.006, h + 0.007], [0.005, h + 0.013], [0.011, h + 0.019], [0.01, h + 0.026], [0, h + 0.029]], 20), ...p))
  }
  const g = new THREE.Group(); g.add(s.mesh(merge(l), S.mat), s.mesh(merge(knob), plain(s, '#6b3d1c', 0.4))); return g
}
/** Mail that has piled up: a catalogue, windowed bills and a flyer, corners not in line; `keys` lie beside it */
export function mail(s: Stage): THREE.Object3D {
  const S = painted(s, 'mail', 760, 560, 1.9, () => ({
    cat: { at: [5, 5, 200, 265], base: '#c9b48c', rough: 0.3, art: (x, w, h) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#7f9a6b'); g.addColorStop(0.6, '#c2b27e'); g.addColorStop(1, '#8d6a44'); x.fillStyle = g; x.fillRect(0, 0, w, h); word(x, 'HOME & YARD', w / 2, 28, 25, '#f3ecd6', { bold: true, wide: 180 }); word(x, 'SPRING SALE', w / 2, 52, 11, '#f3ecd6'); fill(x, '#e3d7b8', 24, 86, 152, 96); fill(x, '#a65a3a', 36, 128, 60, 54); fill(x, '#5a7a4d', 108, 104, 56, 78); fill(x, '#efe9da', 118, 226, 72, 28); lines(x, 122, 229, 62, 20, 5, '#2f2b26', 4) } },
    bill: { at: [215, 5, 241, 105], base: '#e8e4d8', rough: 0.85, art: (x, w, h) => { word(x, 'COUNTY WATER DEPT', 12, 14, 7, '#2f4c7d', { bold: true, align: 'left' }); lines(x, 12, 20, 60, 10, 4.4, '#48443c', 2); fill(x, '#cfd6d6', 24, 52, 98, 30); lines(x, 29, 56, 80, 20, 5.4, '#2b2925', 7); x.strokeStyle = '#6a665c'; x.lineWidth = 1; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(170, 12 + i * 4); x.bezierCurveTo(185, 8 + i * 4, 195, 17 + i * 4, 212, 12 + i * 4); x.stroke() } word(x, 'PRESORTED', 222, 14, 5, '#3a362f'); fill(x, '#b0463a', 150, 60, 70, 9); word(x, 'PAYMENT DUE', 185, 65, 6.4, '#f2ead8', { bold: true }) } },
    white: { at: [215, 120, 241, 105], base: '#e3dccb', rough: 0.85, art: (x) => { scrawl(x, '~ ~', 90, 50, 14, '#26386b', 4, 1); scrawl(x, '142  ~  ~', 90, 66, 14, '#26386b', 9, 1); scrawl(x, '~  22100', 90, 82, 14, '#26386b', 12, 1); fill(x, '#6f8a5a', 208, 8, 24, 28); x.strokeStyle = '#e3dccb'; x.lineWidth = 1.4; x.strokeRect(209, 9, 22, 26) } },
    flyer: { at: [470, 5, 216, 279], base: '#e7c93f', rough: 0.5, art: (x, w) => { word(x, 'PIZZA', w / 2, 40, 52, '#b3261d', { bold: true }); fill(x, '#b3261d', 0, 74, w, 26); word(x, '2 LARGE  $15.99', w / 2, 87, 17, '#f5ecd0', { bold: true }); for (let i = 0; i < 6; i++) { const l = 8 + (i % 2) * 104, t = 112 + Math.floor(i / 2) * 54; x.setLineDash([4, 3]); x.strokeStyle = '#2b2620'; x.lineWidth = 1; x.strokeRect(l, t, 96, 46); word(x, `$${2 + i} OFF`, l + 48, t + 18, 17, '#b3261d', { bold: true }); lines(x, l + 10, t + 30, 76, 10, 4, '#3b352c', i) } } },
    edge: { at: [470, 300, 260, 24], base: '#d8d0bc', rough: 0.9, art: (x, w, h) => { for (let i = 0; i < h; i += 1.2) fill(x, i % 2.4 < 1.2 ? '#c5bba4' : '#e4ddcb', 0, i, w, 0.7) } },
  }))
  const l: G[] = [], sheet = (cell: string, w: number, h: number, t: number, x: number, y: number, z: number, turn: number, lift = 0) => { const f = (u: number, v: number) => y + t + 0.0015 * cloud(u * 7 + w, v * 7) + lift * ss(0.55, 1, u / w) * ss(0.4, 1, v / h); const o = [weave(steps(0, w, w / 7), steps(0, h, h / 7), (u, v) => [[u - w / 2, f(u, v), h / 2 - v], S.uv(cell, u, v)])]; for (const q of [0, 1]) o.push(weave(steps(0, w, w / 7), [0, 1], (u, e) => [[u - w / 2, e ? f(u, q * h) : y, h / 2 - q * h], S.uv('edge', u, e * 0.02)], !!q), weave(steps(0, h, h / 7), [0, 1], (v, e) => [[q * w - w / 2, e ? f(q * w, v) : y, h / 2 - v], S.uv('edge', v, e * 0.02)], !q)); l.push(...o.map((g) => at(g, x, 0, z, 0, turn))) }
  sheet('cat', 0.2, 0.265, 0.005, 0, 0, 0, 0.12); sheet('flyer', 0.216, 0.279, 0.0012, 0.05, 0.0062, 0.02, -0.28, 0.012); sheet('bill', 0.241, 0.105, 0.0025, -0.01, 0.0085, -0.03, 0.42, 0.006); sheet('white', 0.241, 0.105, 0.0022, 0.035, 0.0128, 0.045, -0.1)
  const m = mats(s, 'mail', () => { const q = s.mats.copy(S.mat); q.side = THREE.DoubleSide; return q }), g = new THREE.Group(); g.add(s.mesh(merge(l), m)); return g
}
/** Morning paper folded over twice, two sections, read and put down again */
export function newspaper(s: Stage): THREE.Object3D {
  const w = 0.3, d = 0.28, S = painted(s, 'paper', 640, 320, 2, () => ({ front: { at: [5, 5, 300, 280], base: '#d3ccb9', rough: 0.95, art: (x, a) => {
    word(x, 'THE COUNTY DISPATCH', a / 2, 22, 21, '#2a2824', { bold: true, wide: 270 }); fill(x, '#3a3732', 12, 36, a - 24, 0.9); word(x, 'SUNDAY EDITION', a / 2, 42, 6, '#3a3732'); fill(x, '#3a3732', 12, 48, a - 24, 0.6)
    word(x, 'SCHOOL BOARD VOTES ON NEW ROOF', a / 2, 62, 14, '#26241f', { bold: true, wide: 272 }); const g = x.createLinearGradient(0, 74, 0, 160); g.addColorStop(0, '#a7b1b4'); g.addColorStop(0.5, '#8a8f86'); g.addColorStop(1, '#5d6152'); x.fillStyle = g; x.fillRect(82, 76, 138, 86); fill(x, '#6e4f3c', 104, 112, 86, 42); fill(x, '#4a4d50', 98, 98, 98, 16); for (let i = 0; i < 5; i++) fill(x, '#c7cbc4', 111 + i * 16, 122, 8, 12); lines(x, 82, 165, 138, 8, 3.4, '#4b4841', 3)
    for (const [l, t, ww, hh, q] of [[12, 76, 62, 200, 1], [228, 76, 60, 200, 2], [82, 178, 64, 98, 3], [154, 178, 66, 98, 4]]) lines(x, l, t, ww, hh, 4, '#4b4841', q)
  }, age: (u, v, c) => { c.by(0.93 + 0.12 * cloud(u * 3, v * 3)); c.to(TEA, 0.2 * ss(0.02, 0, Math.min(u, w - u, v, d - v)), 0.95) } }, ad: { at: [315, 5, 300, 280], base: '#d5cebb', rough: 0.95, art: (x) => { fill(x, '#a94a3a', 10, 12, 280, 34); word(x, 'APPLIANCE CLEARANCE', 150, 30, 20, '#efe6cf', { bold: true, wide: 260 }); for (let i = 0; i < 6; i++) { const l = 12 + (i % 3) * 94, t = 58 + Math.floor(i / 3) * 108; fill(x, ['#8b958f', '#b7a98a', '#77706a'][i % 3], l + 16, t, 54, 62); word(x, `$${199 + i * 70}`, l + 43, t + 74, 15, '#a94a3a', { bold: true }); lines(x, l, t + 84, 86, 14, 3.6, '#4b4841', i) } } }, edge: { at: [315, 290, 300, 20], base: '#c9c1ac', rough: 0.95, art: (x, a, b) => { for (let i = 0; i < b; i += 1.1) fill(x, i % 2.2 < 1.1 ? '#b0a78f' : '#dad3c0', 0, i, a, 0.6) } } }))
  const l: G[] = [], part = (cell: string, x: number, y: number, z: number, turn: number, t: number, puff: number) => {
    // loose pages rise toward the fold (front edge) and droop at the open corners
    const f = (u: number, v: number) => y + t * (0.72 + 0.28 * ss(0.12, 0, v)) + puff * ss(0.13, 0.02, v) * ss(0, 0.02, v + 0.004) + 0.0035 * cloud(u * 6 + x * 9, v * 6) * ss(0, 0.03, Math.min(u, w - u)) - 0.0012 * ss(0.05, 0, d - v), us = steps(0, w, 0.02), vs = steps(0, d, 0.02, [0.004, 0.009, 0.014]), o = [weave(us, vs, (u, v) => [[u - w / 2, f(u, v), d / 2 - v], S.uv(cell, u, v)])]
    for (const q of [0, 1]) o.push(weave(us, [0, 1], (u, e) => [[u - w / 2, e ? f(u, q * d) : y, d / 2 - q * d + (q ? 0 : 0.002 * Math.sin(e * 3.14))], S.uv('edge', u, e * 0.016)], !!q), weave(vs, [0, 1], (v, e) => [[q * w - w / 2, e ? f(q * w, v) : y, d / 2 - v], S.uv('edge', v, e * 0.016)], !q)); l.push(...o.map((g) => at(g, x, 0, z, 0, turn))) }
  part('ad', 0.03, 0, -0.03, 0.2, 0.004, 0.002); part('front', -0.01, 0.0072, 0.008, -0.04, 0.0075, 0.004)
  const m = mats(s, 'paper', () => { const q = s.mats.copy(S.mat); q.side = THREE.DoubleSide; return q }); return s.mesh(merge(l), m)
}
/** Ring of house and car keys lying on a table */
export function keys(s: Stage): THREE.Object3D {
  const g = new THREE.Group(), ring = tube(Array.from({ length: 24 }, (_, i) => [0.015 * Math.cos((i / 24) * 6.2832), 0.002 + 0.001 * Math.sin((i / 24) * 6.2832), 0.015 * Math.sin((i / 24) * 6.2832)] as V3), 0.0009, { closed: true, radial: 6, seg: 40 }), key = (l: number) => { const o: V2[] = []; for (let i = 0; i <= 14; i++) { const q = 0.5 + (i / 14) * 5.28; o.push([-0.0115 * Math.cos(q) - 0.002, 0.0115 * Math.sin(q)]) } o.push([l, 0.0034], [l + 0.004, 0], [l, -0.0036]); for (let i = 5; i > 0; i--) o.push([0.011 + (i * (l - 0.012)) / 5.6, -0.0036 + (i % 2) * 0.0018]); const e = flat(o.reverse(), 0.0018, 0.0002); e.rotateX(-Math.PI / 2); return e }
  g.add(s.mesh(merge([ring, at(key(0.03), 0.03, 0.0035, 0.004, 0, -0.2, 0.02)]), chrome(s)), s.mesh(merge([at(key(0.029), 0.016, 0.002, 0.026, 0, -0.95), at(key(0.027), -0.004, 0.0022, 0.03, 0, -1.6)]), plain(s, '#a98a48', 0.35, 1)), s.mesh(at(softBox(0.032, 0.007, 0.05, 0.0035, 3), -0.036, 0.0036, -0.012, 0, 0.9), plain(s, '#2a5a8a', 0.4))); return g
}
/** Quilted cloth place mat, faded, edge bound */
export function placeMat(s: Stage): THREE.Object3D {
  const w = 0.43, d = 0.3, S = painted(s, 'mat', 440, 310, 1.8, () => ({ mat: { at: [5, 5, 430, 300], base: '#7d8b6a', rough: 0.95, art: (x, a, b) => { for (let i = 0; i < 44; i++) for (let j = 0; j < 31; j++) { x.fillStyle = (i + j) % 2 ? 'rgba(222,212,182,.34)' : 'rgba(64,78,52,.2)'; x.fillRect(i * 10, j * 10, 10, 10) } x.strokeStyle = 'rgba(48,56,38,.5)'; x.lineWidth = 0.9; for (let i = -300; i < 440; i += 34) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 300, 300); x.moveTo(i + 300, 0); x.lineTo(i, 300); x.stroke() } x.strokeStyle = '#4f5c40'; x.lineWidth = 13; x.strokeRect(5, 5, a - 10, b - 10) }, age: (u, v, c) => { c.by(0.9 + 0.2 * cloud(u * 3, v * 3)); c.to(TEA, 0.55 * ss(0.62, 0.8, cloud(u * 4 + 0.6, v * 4)), 0.95) } } }))
  const e = (u: number, v: number) => Math.min(u, w - u, v, d - v), g = weave(steps(0, w, 0.017, [0.004]), steps(0, d, 0.017, [0.004]), (u, v) => [[u - w / 2, Math.min(0.0034, 0.0008 + e(u, v) * 0.7) + 0.0011 * Math.abs(Math.sin((u + v) * 92.4) * Math.sin((u - v) * 92.4)) + 0.0014 * cloud(u * 4, v * 4), d / 2 - v], S.uv('mat', u, v)]); return s.mesh(g, S.mat)
}
/** Table top after years of meals: white water rings, worn varnish at the places, a sticky shine; centred, radius `r` */
export function tableWear(s: Stage, r: number): THREE.Object3D {
  const o = spill(s, 'table', 2 * r, 2 * r, 0.004, (a, b) => { const x = a - r, z = b - r, e = Math.hypot(x, z), ring = Math.max(...([[0.02, 0.3, 0.041], [0.1, 0.13, 0.046], [-0.3, -0.08, 0.041], [0.05, -0.02, 0.09]] as V3[]).map(([c, d, q], i) => ss(0.005, 0.001, Math.abs(Math.hypot(x - c, z - d) - q)) * ss(0.3, 0.62, cloud(x * 8 + i, z * 8))))
    return heap([[214, 190, 150], ring * 0.42], [[70, 40, 16], ss(0.05, 0.004, r - e) * (0.2 + 0.5 * cloud(x * 6, z * 6)) * ss(r, r - 0.006, e)], [[96, 58, 24], ss(r, r - 0.01, e) * (0.04 + 0.3 * ss(0.5, 0.9, cloud(x * 2.6 + 0.7, z * 2.6)) + 0.4 * ss(0.84, 0.92, cloud(x * 21 + z * 6, z * 3)))]) }, 0.42); o.position.set(-r, 0, -r); const g = new THREE.Group(); g.add(o); return g
}
/** Striped kitchen towel thrown over a bar that runs along x: bar centre at the origin, radius `r`, door behind it */
export function hungTowel(s: Stage, r = 0.012, w = 0.3, front = 0.36, back = 0.24): THREE.Object3D {
  const L = back + front + Math.PI * r, S = painted(s, 'towel', 320, 660, 1.7, () => ({ t: { at: [5, 5, w * 1000, L * 1000], base: '#ddd6c4', rough: 0.98, art: (x, a, b) => { for (const m of [24, 30, 36, 60, 66]) for (const q of [m, b - m]) fill(x, m > 50 ? '#b8564a' : '#8f3a30', 0, q, a, 3.6); for (const m of [18, a - 21]) fill(x, 'rgba(143,58,48,.6)', m, 0, 2.6, b); for (let y = 0; y < b; y += 3) fill(x, 'rgba(120,108,84,.12)', 0, y, a, 1.2) }, age: (u, v, c) => { c.by(0.88 + 0.2 * cloud(u * 4, v * 4)); c.to(TEA, 0.6 * ss(0.66, 0.82, cloud(u * 5 + 0.3, v * 5 + 0.2)), 0.98); c.to([92, 72, 50], 0.35 * ss(0.8, 0.9, cloud(u * 9, v * 8 + 0.4)), 0.98) } } }))
  const g = weave(steps(0, w, 0.012), steps(0, L, 0.014), (u, v) => {
    const x = u - w / 2, a = v < back ? 0 : v > back + Math.PI * r ? Math.PI : (v - back) / r, down = v < back ? back - v : Math.max(0, v - back - Math.PI * r), side = v < back ? -1 : 1, k = ss(0, 0.16, down), fold = Math.sin(x * 41 + 1.3 * side + 0.8 * Math.sin(down * 6)) * 0.5 + 0.5, q = r + 0.0025
    // gathered a little on the bar, it opens downward and falls in three soft folds; the back half stays flat against the door
    return [[x * (0.86 + 0.14 * k) + 0.012 * k * Math.sin(down * 5), -down + q * Math.sin(a) - 0.012 * k * cloud(u * 6, 0.3) * side, a > 0 && a < Math.PI ? -q * Math.cos(a) : side > 0 ? q + 0.003 + k * 0.021 * fold + 0.004 * cloud(u * 8, v * 5) : -q + k * 0.003 * fold], S.uv('t', u, v)]
  })
  const m = mats(s, 'towel', () => { const q = s.mats.copy(S.mat); q.side = THREE.DoubleSide; return q }); return s.mesh(g, m)
}

// ---- behind the machines, on the floor -----------------------------------------------------------------

/** What lies where a machine of w by d stood (its back left corner at the origin, floor at y = 0): sticky dark outline, grey lint, wheel tracks out into the room, crumbs */
export function floorGhost(s: Stage, key: string, w: number, d: number, greasy: number): THREE.Object3D {
  const g = new THREE.Group(), m = 0.09, seed = key.length * 1.7, film2 = spill(s, `ghost-${key}`, w + 2 * m, d + 0.42, 0.005, (a, b) => {
    const x = a - m, z = b, n = cloud(a * 3.1 + seed, b * 3.1), f = cloud(a * 13 + seed, b * 13), e = Math.min(x, w - x, d - z), wob = 0.018 * (n - 0.5), rim = ss(0.032, 0.004, Math.abs(e + wob)) * (0.45 + 0.75 * f), inside = ss(-0.004, 0.02, e + wob), wall = ss(0.09, 0, z) * inside, track = Math.max(...[0.07, w - 0.07].map((q) => ss(0.016, 0.004, Math.abs(x - q - 0.02 * (z - d))))) * ss(0.42, 0.02, z - d) * ss(0.05, 0.12, z)
    return heap([greasy > 0.5 ? [40, 28, 17] : SOOTY, rim * (0.72 + 0.2 * greasy) + track * 0.4 * f], [[72, 52, 28], greasy * inside * ss(0.42, 0.75, n) * (0.5 + 0.4 * f)], [LINT, (inside * (0.26 + 0.5 * ss(0.35, 0.8, f * 0.6 + n * 0.5)) + 0.5 * wall)], [[186, 156, 96], inside * 0.35])
  }, 0.85); film2.position.set(-m, 0, 0); g.add(film2)
  // lint gathers into soft rolls along the wall; crumbs everywhere
  const r = rng(Math.round(seed * 100)), roll: G[] = [], crumb: G[] = []
  for (let i = 0; i < 15; i++) { const l = 0.012 + 0.03 * r() ** 2, q = new THREE.IcosahedronGeometry(1, 3), p = q.attributes.position as THREE.BufferAttribute, k = r() * 9; for (let j = 0; j < p.count; j++) { const a = p.getX(j), b = p.getY(j), c = p.getZ(j), t = 0.55 + 0.9 * cloud(a * 0.8 + k, c * 0.8 + b * 0.5); p.setXYZ(j, a * l * t, Math.max(0, (b * 0.32 + 0.24) * l * t), c * l * 0.7 * t) } q.computeVertexNormals(); roll.push(at(q, w * r(), 0.0002, r() < 0.65 ? 0.02 + 0.06 * r() : d * r(), 0, r() * 3)) }
  for (let i = 0; i < 70; i++) { const t = 0.0015 + 0.0032 * r() ** 2; crumb.push(at(new THREE.IcosahedronGeometry(t, 0), w * r(), t * 0.5, d * r(), r() * 3, r() * 3)) }
  g.add(s.mesh(merge(roll.map((q) => { q.setAttribute('uv', q.attributes.uv ?? new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); return q })), plain(s, '#8a8274', 1)), s.mesh(merge(crumb), plain(s, '#8a6236', 0.95))); return g
}
/** Shade on the wall where a machine stood: paint kept lighter behind it, dust drawn along its edges by the warm air, grease beside the range. Lower left corner of the machine at the origin. */
export function wallGhost(s: Stage, key: string, w: number, h: number, greasy: number, top = 0.12): THREE.Object3D {
  const m = 0.012, seed = key.length * 2.3, o = grime(s, `wall-${key}`, w + 2 * m, h + top, 0.006, (a, b) => {
    const x = a - m, n = cloud(a * 2 + seed, b * 2), f = cloud(a * 9 + seed, b * 6), e = Math.min(x, w - x), up = ss(0.05, 0, Math.abs(b - h + 0.02 * n)), drip = greasy * Math.max(...[0.06, 0.13, w - 0.1, w - 0.05, w * 0.4].map((q, i) => run(a, b, q, h + 0.03, 0.35 + 0.4 * ((i * 0.37) % 1), 0.009, i * 3 + seed)))
    const soft = b > h - 0.12 ? ss(0, 0.13, e + 0.05 * (n - 0.5)) : 1, all = heap([greasy > 0.5 ? [98, 66, 28] : [66, 58, 48], drip * 0.6 + 0.5 * ss(0.05, 0, e) * (0.3 + 0.8 * f) * ss(h, h - 0.12, b) + up * (greasy > 0.5 ? 0 : 0.55) * (0.3 + f)], [[112, 98, 74], (0.15 + 0.14 * n + 0.26 * ss(0.3, 0, b)) * ss(h + top, h - 0.05, b)], [[150, 118, 62], greasy * 0.35 * ss(h + top, h * 0.7, b)]); all[3] *= soft; return all
  }, 0.75); o.position.set(-m, 0, 0); return o
}
/** Things that rolled under a machine and were given up for lost, scattered over w by d */
export function lost(s: Stage, w: number, d: number, kind: 0 | 1): THREE.Object3D {
  const g = new THREE.Group(), cap = (x: number, z: number, up: boolean, c: string) => { const q = lathe([[0, 0.006], [0.011, 0.006], [0.013, 0.0045], [0.0152, 0], [0.0142, 0], [0.012, 0.004], [0, 0.0052]], 21); if (up) q.rotateX(Math.PI).translate(0, 0.006, 0); g.add(s.mesh(at(q, x, 0.0004, z), plain(s, c, 0.38, 0.5))) }
  const pasta = (x: number, z: number, t: number) => at(tube(Array.from({ length: 9 }, (_, i) => { const q = (i / 8) * 2.6; return [0.0075 * Math.cos(q), 0.0032, 0.0075 * Math.sin(q)] as V3 }), 0.0029, { radial: 8, seg: 16 }), x, 0, z, 0, t)
  if (kind === 0) {
    cap(w * 0.24, d * 0.62, true, '#9c2f26'); cap(w * 0.66, d * 0.3, false, '#3b5f8f'); cap(w * 0.71, d * 0.36, true, '#b9b3a4')
    g.add(s.mesh(at(cyl(0.0036, 0.0036, 0.15, 6, 'x'), w * 0.45, 0.0038, d * 0.74, 0, 0.5), plain(s, '#d39a2a', 0.45)), s.mesh(at(cyl(0.0037, 0.0037, 0.012, 10, 'x'), w * 0.45 - 0.071, 0.0038, d * 0.74 + 0.0388, 0, 0.5), plain(s, '#c27a78', 0.8)))
    // a letter magnet and a toy car
    g.add(s.mesh(at(flat([[-0.014, 0], [-0.007, 0], [-0.004, 0.009], [0.004, 0.009], [0.007, 0], [0.014, 0], [0.004, 0.034], [-0.004, 0.034]], 0.007, 0.0012), w * 0.8, 0.0042, d * 0.66, -Math.PI / 2, 0, 0.7), plain(s, '#2f7a52', 0.35)))
    const car = new THREE.Group(), body = extrude([[-0.036, 0.006], [0.036, 0.006], [0.038, 0.013], [0.022, 0.0165], [0.013, 0.0255], [-0.014, 0.0255], [-0.024, 0.0165], [-0.037, 0.015]], 0.028, { bevel: 0.002 }); car.add(s.mesh(body, plain(s, '#a8862c', 0.35)), s.mesh(merge([-0.022, 0.022].flatMap((x) => [-1, 1].map((q) => at(cyl(0.0062, 0.0062, 0.005, 16, 'z'), x, 0.0062, q * 0.013)))), plain(s, '#26231f', 0.7))); car.position.set(w * 0.36, 0, d * 0.22); car.rotation.y = 0.9; g.add(car)
  } else { const r = rng(9), l: G[] = []; for (let i = 0; i < 11; i++) l.push(pasta(w * (0.1 + 0.8 * r()), d * (0.08 + 0.75 * r()), r() * 6)); g.add(s.mesh(merge(l), plain(s, '#cfa352', 0.6))); cap(w * 0.3, d * 0.2, false, '#8f8a7c'); g.add(s.mesh(at(softBox(0.012, 0.006, 0.17, 0.003, 2), w * 0.72, 0.0032, d * 0.5, 0, 1.1), plain(s, '#7b5230', 0.8))) }
  return g
}
/** Surface-mounted 240 V range receptacle, 50 A, and its flat grey cord if `way` is given; back at z = 0 */
export function rangeOutlet(s: Stage, way?: V3[]): THREE.Object3D {
  const g = new THREE.Group(), slot = (x: number, y: number, t: number, h = 0.017) => at(box(0.0034, h, 0.002, { bevel: 0 }), x, y, 0.0445, 0, 0, t)
  g.add(s.mesh(merge([at(softBox(0.074, 0.104, 0.04, 0.006, 3), 0, 0, 0.02), at(cyl(0.029, 0.03, 0.006, 32, 'z', 0.001), 0, 0, 0.041), at(cyl(0.004, 0.004, 0.003, 12, 'z'), 0, 0.043, 0.04)]), plain(s, '#4b3a2c', 0.5)), s.mesh(merge([slot(-0.012, 0.004, 0), slot(0.012, 0.004, 0), slot(0, -0.014, 0.75, 0.014), slot(0.004, -0.0125, -0.75, 0.01)]), plain(s, '#15110d', 0.9)), s.mesh(tube([[0, -0.05, 0.02], [0, -0.07, 0.019], [0.002, -0.12, 0.018]], 0.0095, { radial: 10 }), plain(s, '#8e9294', 0.5, 0.7)))
  if (way) { const c = new THREE.CatmullRomCurve3(way.map((p) => new THREE.Vector3(...p))); g.add(s.mesh(at(softBox(0.062, 0.05, 0.034, 0.008, 3), 0, 0, 0.062), plain(s, '#8b8a84', 0.6)), s.mesh(merge([-0.0075, 0, 0.0075].map((q) => { const l: V3[] = Array.from({ length: 30 }, (_, i) => { const p = c.getPointAt(i / 29); return [p.x + q * 0.4, p.y + q, p.z] }); return tube(l, 0.0052, { radial: 8, seg: 60 }) })), plain(s, '#8b8a84', 0.6))) }
  return g
}

// ---- counters ----------------------------------------------------------------------------------------

/** Film on a laminate counter from its back left corner: crumbs, coffee rings, a yellowed caulk line along the back, and cleaner patches (`stood`: x, z, w, d) that show once the things are gone */
export function counterFilm(s: Stage, key: string, w: number, d: number, stood: [number, number, number, number][], rings: V2[] = [], sink?: [number, number, number, number]): THREE.Mesh {
  const seed = key.length * 3.1; return spill(s, `counter-${key}`, w, d, 0.0055, (x, z) => {
    if (sink && x > sink[0] && x < sink[2] && z > sink[1] && z < sink[3]) return [120, 104, 80, 0]
    let e = 9; for (const [a, b, c, f] of stood) { const dx = Math.abs(x - a) - c / 2, dz = Math.abs(z - b) - f / 2; e = Math.min(e, Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(0, Math.max(dx, dz))) }
    let ring = 0; for (const [a, b] of rings) ring = Math.max(ring, ss(0.0065, 0.001, Math.abs(Math.hypot(x - a, z - b) - 0.036)) * (0.2 + cloud(x * 17, z * 17)))
    const n = cloud(x * 2.3 + seed, z * 2.3), out = ss(-0.004, 0.012, e), crumb = ss(0.88, 0.93, cloud(x * 31 + seed, z * 31)) * ss(0.35, 0.02, e)
    return heap([[150, 108, 58], crumb * 0.8], [[74, 48, 26], ring * 0.7 + ss(0.012, 0.001, Math.abs(e)) * (0.25 + 0.4 * n)], [[158, 132, 78], ss(0.03, 0.02, z) * 0.75 + ss(0.06, 0.02, z) * 0.3 * n], [[128, 112, 84], out * (0.1 + 0.24 * ss(0.35, 0.8, n)) * ss(0, 0.05, d - z)])
  }, 0.6)
}
/** Front edge of the counter, 38 mm: laminate knocked off at corners and seams so that the brown board shows, dirt along the lower lip */
export function chippedEdge(s: Stage, key: string, w: number, h: number, chips: [number, number, number][]): THREE.Mesh { const seed = key.length * 1.9; return grime(s, `edge-${key}`, w, h, 0.0028, (u, v) => { let c = 0, rim = 0; for (const [x, l, y] of chips) { const e = Math.hypot((u - x) / l, (v - y) / (h * 0.7)) + 0.9 * (cloud(u * 24 + seed, v * 24) - 0.5); c = Math.max(c, ss(0.9, 0.82, e)); rim = Math.max(rim, ss(1.1, 1.02, e)) } return heap([[142, 108, 70], c * (0.75 + 0.25 * cloud(u * 60, v * 60))], [[46, 36, 28], rim * 0.85], [[62, 48, 34], 0.5 * ss(0.012, 0, v) * (0.3 + cloud(u * 9, v * 9)) + 0.16 * cloud(u * 5 + seed, v * 5)]) }, 0.85) }

// ---- packing -----------------------------------------------------------------------------------------

/** Open carton on the floor. `full`: 0 empty, 1 with kitchen things and crumpled newspaper sticking out. Falls back to nothing without the scans. */
export function carton(s: Stage, big: boolean, full: 0 | 1): THREE.Object3D {
  const g = new THREE.Group(), q = scan(s, big ? 'box-open-worn' : 'box-open', { rough: 1 }); if (!q) return g; g.add(q); if (!full) return g
  const [w, d, y, cx, cz] = big ? [0.5, 0.34, 0.3, 0.005, 0.012] : [0.3, 0.4, 0.2, 0.015, -0.025], put = (name: string, p: V3, r: V3 = [0, 0, 0], size = 1) => { const o = scan(s, name, { size }); if (o) { o.position.set(...p); o.rotation.set(...r); g.add(o) } }
  // crushed newsprint fills the gaps
  const paper = new THREE.PlaneGeometry(w, d, 46, 40), p = paper.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getY(i), a = Math.abs(cloud(x * 5 + (big ? 3 : 0), z * 5) - 0.5), b = Math.abs(cloud(x * 13, z * 13 + 2) - 0.5); p.setXYZ(i, x, y - 0.03 + 0.17 * a + 0.07 * b, -z) } paper.computeVertexNormals()
  const S = painted(s, 'news', 400, 400, 1.6, () => ({ n: { at: [5, 5, 390, 390], base: '#c9c2ae', rough: 0.95, art: (x) => { for (let c = 0; c < 6; c++) for (let k = 0; k < 5; k++) { if ((c + k) % 4 === 1) fill(x, '#8b867a', 6 + c * 64, 8 + k * 76, 56, 44); else { word(x, 'LOCAL NEWS TODAY', 34 + c * 64, 12 + k * 76, 7, '#3c3933', { bold: true, wide: 56 }); lines(x, 6 + c * 64, 18 + k * 76, 56, 54, 3.2, '#5b574e', c * 7 + k) } } } } }))
  const u = paper.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < u.count; i++) u.setXY(i, ...S.uv('n', u.getX(i) * 0.39, u.getY(i) * 0.36)); g.add(s.mesh(paper, S.mat, [cx, 0, cz]))
  if (big) { put('pot-aluminum', [-0.1, y - 0.02, 0.03], [0.25, 0.6, 0.12]); put('paper-towels', [0.13, y + 0.03, -0.06], [0, 0.3, 1.35], 0.9); put('cookbooks', [0.12, y - 0.01, 0.1], [0.1, 0.4, 0.06], 0.75) } else { for (const [i, x, z, up, a, b] of [[0, -0.055, 0.075, -0.09, 0.1, 0.05], [1, 0.095, 0.1, -0.075, -0.08, -0.14], [3, 0.115, -0.03, -0.04, 0.1, -0.1]]) { const tin = canisters(s, [i]), q = new THREE.Group(); tin.position.x = -[0, 0.137, 0.262, 0.376][i]; q.add(tin); q.position.set(x, y + up, z); q.rotation.set(a, 0.4, b); g.add(q) } put('cutting-board', [0.02, y + 0.02, -0.19], [1.45, 0, 1.4]); put('thermos', [-0.075, y - 0.07, -0.1], [0.12, 0.6, 0.1], 0.85) }
  return g
}
/** Some scans paint their glass as see-through spots in one picture. The picture maker needs such panes as real glass, or the dial of the clock and the coffee in the pot vanish behind a grey sheet. Splits them off, triangle by triangle */
function panes(s: Stage, o: THREE.Object3D) {
  const all: THREE.Mesh[] = []; o.traverse((q) => { if ((q as THREE.Mesh).isMesh) all.push(q as THREE.Mesh) })
  for (const f of all) {
    const m = f.material as THREE.MeshPhysicalMaterial, src = m.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined
    if (!src) { if (m.transmission > 0.9) f.material = s.mats.glass({ tint: '#' + m.color.clone().multiplyScalar(0.3).getHexString(), opacity: 0.72, rough: 0.03 }); continue }
    const W = 512, x = Object.assign(document.createElement('canvas'), { width: W, height: W }).getContext('2d', { willReadFrequently: true })!; x.drawImage(src, 0, 0, W, W); const d = x.getImageData(0, 0, W, W).data
    const g = f.geometry, uv = g.attributes.uv as THREE.BufferAttribute, ix = g.index, n = ix ? ix.count : uv.count, at = (i: number) => (ix ? ix.getX(i) : i), full: number[] = [], thin: number[] = [], v = new THREE.Vector2(), cell = (t: number) => Math.min(W - 1, Math.floor((t - Math.floor(t)) * W)); m.map!.updateMatrix()
    for (let i = 0; i < n; i += 3) { const t = [at(i), at(i + 1), at(i + 2)]; v.set((uv.getX(t[0]) + uv.getX(t[1]) + uv.getX(t[2])) / 3, (uv.getY(t[0]) + uv.getY(t[1]) + uv.getY(t[2])) / 3).applyMatrix3(m.map!.matrix); (d[(cell(v.y) * W + cell(v.x)) * 4 + 3] < 140 ? thin : full).push(...t) }
    if (!thin.length) continue; const part = (l: number[]) => { const q = g.clone(); q.setIndex(l); return q }
    const pane = s.mesh(part(thin), s.mats.glass({ tint: '#dfe6e0', opacity: 0.1, rough: 0.03 })); pane.applyMatrix4(f.matrix); pane.castShadow = false; f.parent!.add(pane); f.geometry = part(full); m.transparent = false; m.transmission = 0; m.depthWrite = true
  }
  return o
}
/** Scan by name on the floor or a counter, else the hand-made shape */
export const real = (s: Stage, name: string, other: () => THREE.Object3D, o: Parameters<typeof scan>[2] = {}): THREE.Object3D => { const q = scan(s, name, o); return !q ? other() : ['clock-wood', 'coffee-maker', 'oil-bottle'].includes(name) ? panes(s, q) : q }
export { scanHeight }
