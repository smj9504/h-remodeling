import * as THREE from 'three'
import type { Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { roundRect } from './cabinetry'
import { handTruck } from './basement'
import { fbm, vn } from './finishing'
import { glaze, Parts, pot } from './furniture'
import { decal, print } from './paintgear'
import { scan } from './scans'
import type { Opening } from './envelope'

/**
 * The last weeks of a kitchen: tile set row by row out of a box, grouted and washed, appliances that come with their film on, the papers
 * and little boxes every fitting leaves behind, and what the people who live there put on the counters afterwards.
 */
type V2 = [number, number]
type Geo = THREE.BufferGeometry
type Ctx = CanvasRenderingContext2D
const TAU = Math.PI * 2
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const flat = (o: THREE.Mesh) => { o.castShadow = false; return o }
const fill = (x: Ctx, c: string, a: number, b: number, w: number, h: number) => { x.fillStyle = c; x.fillRect(a, b, w, h) }
const text = (x: Ctx, t: string, a: number, b: number, px: number, c: string, o: { bold?: boolean; align?: CanvasTextAlign; face?: string; gap?: number } = {}) => { x.fillStyle = c; x.font = `${o.bold ? 'bold ' : ''}${px}px ${o.face ?? 'Arial, Helvetica, sans-serif'}`; x.textAlign = o.align ?? 'left'; x.textBaseline = 'middle'; x.fillText(t, a, b) }
/** Grey lines where small print would be */
const lines = (x: Ctx, a: number, b: number, w: number, n: number, step: number, c: string, seed = 1) => { const r = rng(seed); for (let i = 0; i < n; i++) { let q = a; const e = a + w * (i % 5 === 4 ? 0.5 : 0.9 + 0.1 * r()); while (q < e) { const l = step * (0.5 + 2.2 * r()); fill(x, c, q, b + i * step, Math.min(l, e - q), step * 0.42); q += l + step * 0.35 } } }
const bars = (x: Ctx, a: number, b: number, w: number, h: number, seed = 3) => { const r = rng(seed); fill(x, '#ffffff', a - 4, b - 4, w + 8, h + 8); for (let q = a; q < a + w; ) { const k = 1 + Math.floor(r() * 3); if (r() < 0.55) fill(x, '#1b1b1b', q, b, k, h); q += k } }
/** Folds wandering over a crumpled thing: 1 on a rounded crest, 0 between them */
const crease = (x: number, y: number, s: number) => ss(0, 1, 1 - Math.abs(vn(x + s, y - s) - 0.5) * 3.4)
/** Thumbs, dust and rubbed corners */
const worn = (x: Ctx, w: number, h: number, seed: number, dirt = '#6b5a44', n = 70) => { const r = rng(seed); for (let i = 0; i < n; i++) { x.globalAlpha = 0.03 + 0.07 * r(); x.fillStyle = r() < 0.6 ? dirt : '#ffffff'; x.beginPath(); x.ellipse(r() * w, r() * h, 4 + r() * w * 0.05, 2 + r() * h * 0.05, r() * 3, 0, 7); x.fill() } x.globalAlpha = 1 }

// ---- tile on the wall --------------------------------------------------------------------------------

/** What is left of a tile [x0,y0,x1,y1] once the openings are cut out of it: outlines, counter-clockwise. Mostly the whole tile; at the corner of a window an L, cut in one piece as a tile setter does. */
export function cutTile(t: Opening, holes: Opening[]): V2[][] {
  const [x0, y0, x1, y1] = t, hit = holes.filter((h) => h[0] < x1 - 1e-6 && h[2] > x0 + 1e-6 && h[1] < y1 - 1e-6 && h[3] > y0 + 1e-6); if (!hit.length) return [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]
  const cuts = (a: number, b: number, l: number[]) => [...new Set([a, b, ...l.filter((v) => v > a + 1e-6 && v < b - 1e-6)])].sort((p, q) => p - q), X = cuts(x0, x1, hit.flatMap((h) => [h[0], h[2]])), Y = cuts(y0, y1, hit.flatMap((h) => [h[1], h[3]])), edge = new Map<string, V2>(), key = (a: number, b: number) => `${a},${b}`
  const on = (i: number, j: number) => { if (i < 0 || j < 0 || i >= X.length - 1 || j >= Y.length - 1) return false; const x = (X[i] + X[i + 1]) / 2, y = (Y[j] + Y[j + 1]) / 2; return !hit.some((h) => x > h[0] && x < h[2] && y > h[1] && y < h[3]) }
  for (let j = 0; j < Y.length - 1; j++) for (let i = 0; i < X.length - 1; i++) if (on(i, j)) { if (!on(i, j - 1)) edge.set(key(i, j), [i + 1, j]); if (!on(i + 1, j)) edge.set(key(i + 1, j), [i + 1, j + 1]); if (!on(i, j + 1)) edge.set(key(i + 1, j + 1), [i, j + 1]); if (!on(i - 1, j)) edge.set(key(i, j + 1), [i, j]) }
  const out: V2[][] = []; while (edge.size) { const s0 = edge.keys().next().value as string, l: V2[] = []; let k = s0; do { const [i, j] = k.split(',').map(Number), n = edge.get(k); l.push([X[i], Y[j]]); edge.delete(k); if (!n) break; k = key(n[0], n[1]) } while (k !== s0); out.push(l.filter((p, i) => { const a = l[(i + l.length - 1) % l.length], b = l[(i + 1) % l.length]; return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-9 })) }
  return out
}
/** An outline with square corners, drawn in by half a joint all round */
export const inset = (l: V2[], g: number): V2[] => l.map((p, i) => { const a = l[(i + l.length - 1) % l.length], b = l[(i + 1) % l.length], d = (u: V2, v: V2): V2 => { const q = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [(v[0] - u[0]) / q, (v[1] - u[1]) / q] }, e = d(a, p), f = d(p, b); return [p[0] - g * (e[1] + f[1]), p[1] + g * (e[0] + f[0])] })

/**
 * Grout on a tiled wall of w by h metres before it is clean (z = 0 on the tile, facing +z): fresh and thick where the float has just been, wiped
 * in arcs with the sponge where it has begun to dry. `front`: how far along the wall the sponge has come, in metres. Not on the openings.
 */
export function groutHaze(s: Stage, w: number, h: number, holes: Opening[], colour: string, front: number, seed: number): THREE.Mesh {
  const dot = 0.005, nx = Math.round(w / dot), ny = Math.round(h / dot), d = new Uint8Array(nx * ny * 4), r = rng(seed), c = new THREE.Color(colour), arcs = Array.from({ length: Math.round(w * h * 11) }, () => { const R = 0.28 + 0.4 * r(); return { x: r() * w, y: r() * h - R * 0.55, R, a: 0.6 + r() * 1.3, l: 0.5 + 0.6 * r(), q: r() * 40, k: 0.55 + 0.4 * r() } }), wipe = new Float32Array(nx * ny).fill(1)
  for (const q of arcs) for (let i = 0; i < 260; i++) { const a = q.a + (i / 260) * q.l; for (let j = 0; j < 22; j++) { const t = (j / 21 - 0.5) * 0.11, X = q.x + Math.cos(a) * (q.R + t), Y = q.y + Math.sin(a) * (q.R + t), ix = Math.floor(X / dot), iy = Math.floor(Y / dot); if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) continue; const e = 1 - q.k * ss(0.055, 0.035, Math.abs(t)) * (0.35 + 0.75 * vn(t * 210 + q.q, i * 0.02)), v = iy * nx + ix; if (e < wipe[v]) wipe[v] = e; if (Math.abs(t) > 0.046 && Math.abs(t) < 0.052) wipe[v] = Math.min(1, wipe[v] + 0.12) } }
  const b = [c.r, c.g, c.b].map((v) => Math.pow(v, 1 / 2.2) * 255)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = (i + 0.5) * dot, y = (j + 0.5) * dot, k = (j * nx + i) * 4, edge = front + 0.3 * (fbm(y * 1.6, seed) - 0.5) - 0.25 * (y - h / 2), fresh = ss(-0.05, 0.16, x - edge) * ss(0.95, 0.72, (x - edge) / 1.25 + 0.4 * (fbm(x * 2, y * 2.4 + 9) - 0.5)), pull = fbm((x + y) * 3.2 + seed, (x - y) * 26), lap = vn((x + y) * 4.4, (x - y) * 8 + 3)
    let a = (0.4 + 0.42 * fbm(x * 2.6 + seed, y * 2.6)) * wipe[j * nx + i] * (x < edge + 0.1 ? 1 : 0.12); a = Math.max(a, fresh * (0.42 + 1.1 * ss(0.34, 0.72, 0.62 * pull + 0.38 * lap)))
    if (holes.some((q) => x > q[0] - 0.004 && x < q[2] + 0.004 && y > q[1] - 0.004 && y < q[3] + 0.004)) a = 0
    const e = 1 + 0.05 * (vn(x * 60, y * 60) - 0.5); d[k] = Math.min(255, b[0] * e); d[k + 1] = Math.min(255, b[1] * e); d[k + 2] = Math.min(255, b[2] * e); d[k + 3] = Math.max(0, Math.min(236, a * 255))
  }
  const t = new THREE.DataTexture(d, nx, ny); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true
  const m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 0.9 })); m.map = t; m.name = 'haze'; m.transparent = true; m.depthWrite = false; m.alphaTest = 0.004; return flat(s.mesh(at(new THREE.PlaneGeometry(w, h), w / 2, h / 2), m))
}

/** Printed box of wall tile lying on its base, 0.33 by 0.115 by 0.225 m. `open`: flaps up, tiles on edge inside, `left` of them still there. The name on it is invented. */
export function tileCarton(s: Stage, tile: LitMaterial, o: { open?: boolean; left?: number; seed?: number } = {}): THREE.Group {
  const g = new THREE.Group(), r = rng((o.seed ?? 1) * 17), W = 0.33, H = 0.115, D = 0.225, kr = '#b58d5f'
  const pr = print(s, 'tile-carton', 1320, 920, 0.72, (x, w, h) => {
    fill(x, kr, 0, 0, w, h); const q = rng(5); for (let i = 0; i < 4200; i++) { x.globalAlpha = 0.05 + 0.08 * q(); fill(x, q() < 0.5 ? '#8a6740' : '#d6b487', q() * w, q() * h, 3 + 12 * q(), 1) } x.globalAlpha = 1
    // long side, 0..460 from the top; short side below it; lid at the right of that
    text(x, 'MARLOW & PINE', 44, 92, 92, '#2b2723', { bold: true, face: 'Georgia, serif' }); text(x, 'HANDMADE GLAZED WALL TILE', 48, 176, 40, '#2b2723', { bold: true }); fill(x, '#2b2723', 48, 212, 700, 5); text(x, '4 x 4 in.   3/8 in. thick', 48, 262, 38, '#2b2723'); text(x, '54 PCS   5.4 SQ FT   29 LB', 48, 314, 38, '#2b2723'); text(x, 'BLEND PIECES FROM SEVERAL BOXES BEFORE SETTING', 48, 396, 25, '#4a3f33', { bold: true })
    fill(x, '#f3f1ea', 900, 60, 370, 300); text(x, 'SEA SALT', 925, 112, 54, '#1c1c1c', { bold: true }); text(x, 'GLOSS  4x4', 925, 168, 34, '#1c1c1c'); text(x, 'LOT 0417   SHADE C2', 925, 212, 25, '#1c1c1c'); bars(x, 930, 246, 300, 70, 5); text(x, '0 41720 88314 6', 940, 338, 20, '#1c1c1c')
    text(x, 'MARLOW & PINE', 30, 560, 66, '#2b2723', { bold: true, face: 'Georgia, serif' }); for (const a of [40, 160]) { x.strokeStyle = '#2b2723'; x.lineWidth = 9; x.beginPath(); x.moveTo(a + 44, 800); x.lineTo(a + 44, 660); x.moveTo(a + 8, 704); x.lineTo(a + 44, 656); x.lineTo(a + 80, 704); x.stroke() } fill(x, '#2b2723', 40, 818, 208, 8); text(x, 'HEAVY  29 LB', 290, 690, 44, '#2b2723', { bold: true }); text(x, 'STACK 6 HIGH MAX', 290, 760, 32, '#2b2723', { bold: true })
    text(x, 'MARLOW & PINE', 740, 560, 60, '#2b2723', { bold: true, face: 'Georgia, serif' }); text(x, 'inspect before setting', 742, 620, 34, '#2b2723', { face: 'Georgia, serif' }); x.globalAlpha = 0.6; fill(x, '#cbb48f', 700, 690, 620, 120); x.globalAlpha = 1
    worn(x, w, h, 8, '#6d4f2e', 110)
  }), side: Opening = [0, 0.5, 1, 1], end: Opening = [0, 0, 0.5, 0.5], lid: Opening = [0.53, 0, 1, 0.5], kraft = s.mats.plain({ color: '#a98154', rough: 0.88 }), t = 0.004
  // sides bulge a finger's width, corners are knocked soft
  const face = (w: number, h: number, uv: Opening, k: number): Geo => { const q = new THREE.PlaneGeometry(w, h, 16, 8), p = q.attributes.position as THREE.BufferAttribute, u = q.attributes.uv as THREE.BufferAttribute, sd = r() * 30; for (let i = 0; i < p.count; i++) { const a = p.getX(i) / w * 2, b = p.getY(i) / h * 2; p.setZ(i, k * (1 - a ** 4) * (1 - b * b) * (0.5 + vn(a * 2 + sd, b * 2)) - 0.0035 * Math.max(0, Math.abs(a) + Math.abs(b) - 1.55)); u.setXY(i, uv[0] + (uv[2] - uv[0]) * (a / 2 + 0.5), uv[1] + (uv[3] - uv[1]) * (b / 2 + 0.5)) } q.computeVertexNormals(); return q }
  g.add(s.mesh(merge([at(face(W, H, side, 0.004), 0, H / 2, D / 2), at(face(W, H, side, 0.004), 0, H / 2, -D / 2, 0, Math.PI), at(face(D, H, end, 0.003), W / 2, H / 2, 0, 0, Math.PI / 2), at(face(D, H, end, 0.003), -W / 2, H / 2, 0, 0, -Math.PI / 2)]), pr))
  if (!o.open) { g.add(s.mesh(at(face(W, D, lid, 0.003), 0, H, 0, -Math.PI / 2), pr), flat(s.mesh(merge([at(box(W + 0.002, 0.0004, 0.05, { bevel: 0 }), 0, H + 0.0028, 0.003), ...[-1, 1].map((q) => at(box(0.0004, 0.04, 0.05, { bevel: 0 }), q * (W / 2 + 0.0012), H - 0.02, 0.003))]), s.mats.plain({ color: '#c2a274', rough: 0.2 })))); return g }
  g.add(s.mesh(merge([at(box(W - 0.002, t, D - 0.002, { bevel: 0 }), 0, t / 2, 0), ...[-1, 1].flatMap((q) => [at(box(W - 0.006, H - 0.004, t, { bevel: 0 }), 0, H / 2, q * (D / 2 - 0.004)), at(box(t, H - 0.004, D - 0.006, { bevel: 0 }), q * (W / 2 - 0.004), H / 2, 0)])]), kraft))
  const flap = (w: number, d: number, x: number, z: number, ry: number, tilt: number) => { const e = new THREE.Group(); e.position.set(x, H, z); e.rotation.y = ry; const b = s.mesh(at(box(w, 0.0034, d, { bevel: 0.001 }), 0, 0, d / 2), kraft); b.rotation.x = tilt; e.add(b); g.add(e) }; flap(W - 0.01, D / 2 - 0.004, 0, D / 2, 0, 0.55); flap(W - 0.01, D / 2 - 0.004, 0, -D / 2, Math.PI, 0.95); flap(D - 0.012, 0.1, W / 2, 0, Math.PI / 2, 0.75); flap(D - 0.012, 0.1, -W / 2, 0, -Math.PI / 2, 0.3)
  const n = o.left ?? 30; s.field(box(0.0092, 0.0985, 0.0985, { bevel: 0.0014 }), tile, Array.from({ length: n }, (_, i) => { const row = i % 2, k = Math.floor(i / 2), last = k > n / 2 - 3; return { p: [-W / 2 + 0.013 + k * 0.0112 + (last ? 0.01 : 0), t + 0.05, row ? 0.053 : -0.053] as V3, r: [0, (r() - 0.5) * 0.03, last ? -0.12 : (r() - 0.5) * 0.02] as V3, color: ['#f6f2ea', '#efeade', '#f2eee4'][i % 3] } }), { uvJitter: [1, 1] }, g)
  return g
}

/** Spare spacers shaken out of their bag, and a few pieces cut from tiles: everything flat on y = 0 */
export function tileBits(s: Stage, tile: LitMaterial, o: { crosses?: number; r?: number; cut?: [number, number, number, number, number][]; whole?: [number, number, number, number][]; seed?: number }): THREE.Group {
  const g = new THREE.Group(), r = rng((o.seed ?? 1) * 7), R = o.r ?? 0.07
  s.field(merge([box(0.02, 0.0036, 0.0028, { bevel: 0 }), box(0.0036, 0.0036, 0.02, { bevel: 0 })]), s.mats.plain({ color: '#eceeec', rough: 0.45 }), Array.from({ length: o.crosses ?? 60 }, (_, i) => { const a = r() * TAU, d = R * (r() * 0.75 + 0.6 * r() ** 4), h = Math.max(0, 1 - d / (R * 0.55)); return { p: [Math.cos(a) * d, 0.002 + 0.011 * h * r(), Math.sin(a) * d * 0.8] as V3, r: [h * (r() - 0.5) * 1.2, r() * 3, h * (r() - 0.5) * 1.2] as V3 } }), {}, g)
  const stack = (l: [number, number, number, number][]) => { const h = new Map<string, number>(); return l.map(([x, z, ry, n]) => Array.from({ length: n }, (_, i) => { const k = `${x},${z}`, y = h.get(k) ?? 0; h.set(k, y + 0.0092); return { p: [x + (r() - 0.5) * 0.006, 0.0046 + y, z + (r() - 0.5) * 0.006] as V3, r: [-Math.PI / 2, 0, ry + (r() - 0.5) * 0.16] as V3, color: ['#f6f2ea', '#efeade', '#f3efe6'][i % 3] } })).flat() }
  if (o.whole) s.field(box(0.0985, 0.0985, 0.009, { bevel: 0.0016 }), tile, stack(o.whole), { uvJitter: [1, 1] }, g)
  // cut pieces: one edge sawn, the others glazed over; the sawn edge shows the pale body
  for (const [x, z, a, w, d] of o.cut ?? []) { const q = s.mesh(at(extrude([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2 - 0.003 * r()], [-w / 2, d / 2]], 0.009, { bevel: 0.0008 }), 0, 0.0045, 0, -Math.PI / 2), tile, [x, 0, z], [0, a, 0]), e = s.mesh(at(box(w - 0.002, 0.007, 0.0008, { bevel: 0 }), 0, 0.0042, d / 2 + 0.0002), s.mats.plain({ color: '#d9c7ab', rough: 0.95 })); q.add(e); g.add(q) }
  return g
}

/**
 * Bridge saw for tile, 0.78 long, on its folding stand: pan with grey water, cart on two rails, motor and guarded blade hung over it, everything
 * splashed with slurry. Length along x, the setter stands at +z. Feet on y = 0. No maker's name.
 */
export function bridgeSaw(s: Stage, tile: LitMaterial): THREE.Group {
  const g = new THREE.Group(), r = rng(12), p = new Parts(), steel = s.mats.surface('brushed', { color: '#a8aaa9', rough: 1.5 }), black = s.mats.plain({ color: '#26282a', rough: 0.6 }), red = s.mats.plain({ color: '#7d4a2e', rough: 0.62 }), slurry = s.mats.plain({ color: '#918d83', rough: 0.95 }), alu = s.mats.plain({ color: '#a7a9a8', rough: 0.45, metal: 0.45 }), y0 = 0.68, L = 0.78, D = 0.46
  // stand: two crossed frames of round tube, stretchers, rubber feet, a pin where they cross
  for (const k of [-1, 1]) { const x = k * 0.29; p.add(black, tube([[x, 0.012, 0.25], [x, y0 - 0.02, -0.2]], 0.0125, { straight: true, seg: 1, radial: 14 }), tube([[x - k * 0.026, 0.012, -0.25], [x - k * 0.026, y0 - 0.02, 0.2]], 0.0125, { straight: true, seg: 1, radial: 14 }), at(cyl(0.0165, 0.0165, 0.03, 16, 'y', 0.003), x, 0.015, 0.249), at(cyl(0.0165, 0.0165, 0.03, 16, 'y', 0.003), x - k * 0.026, 0.015, -0.249)).add(steel, at(cyl(0.007, 0.007, 0.062, 12, 'x', 0.001), x - k * 0.013, y0 / 2 - 0.001, 0.007)) }
  p.add(black, at(cyl(0.011, 0.011, 0.58, 14, 'x'), 0, 0.12, 0.178), at(cyl(0.011, 0.011, 0.528, 14, 'x'), 0, 0.12, -0.178), at(cyl(0.011, 0.011, 0.62, 14, 'x'), 0, y0 - 0.021, 0.2), at(cyl(0.011, 0.011, 0.62, 14, 'x'), 0, y0 - 0.021, -0.2))
  // pan: moulded plastic with a rolled rim, a drain plug at one corner; water the colour of clay
  const wall = (k: number) => roundRect(L - 2 * k, D - 2 * k, 0.035, 6) as V2[]; p.add(black, at(extrude(wall(0), 0.088, { bevel: 0.004, holes: [wall(0.006)] }), 0, y0 + 0.044, 0, -Math.PI / 2), at(extrude(wall(0.002), 0.006, { bevel: 0.002 }), 0, y0 + 0.003, 0, -Math.PI / 2), at(extrude(roundRect(L + 0.02, D + 0.02, 0.04, 6) as V2[], 0.009, { bevel: 0.003, holes: [wall(0.008)] }), 0, y0 + 0.088, 0, -Math.PI / 2), at(cyl(0.016, 0.016, 0.018, 18, 'z', 0.003), L / 2 - 0.08, y0 + 0.03, D / 2 + 0.008))
  p.add(s.mats.plain({ color: '#9a958a', rough: 0.06 }), at(new THREE.PlaneGeometry(L - 0.02, D - 0.02), 0, y0 + 0.05, 0, -Math.PI / 2))
  // rails and the cart on its rollers: ribbed rubber on aluminium, a stop at the back
  for (const z of [-0.13, 0.13]) p.add(steel, at(box(L + 0.06, 0.018, 0.016, { bevel: 0.002 }), 0, y0 + 0.103, z)); const cx = -0.12, cy = y0 + 0.128
  p.add(alu, at(box(0.4, 0.012, 0.35, { bevel: 0.002 }), cx, cy, 0), at(box(0.4, 0.034, 0.012, { bevel: 0.002 }), cx, cy + 0.022, -0.168)).add(black, ...Array.from({ length: 14 }, (_, i) => at(box(0.39, 0.004, 0.012, { bevel: 0.001 }), cx, cy + 0.0075, -0.145 + i * 0.0245)), ...[-0.17, 0.17].flatMap((x) => [-0.13, 0.13].map((z) => at(cyl(0.011, 0.011, 0.02, 16, 'z', 0.002), cx + x, y0 + 0.117, z))))
  // post, arm, motor with cooling ribs, belt guard over the blade, switch, handle, water hose
  p.add(steel, at(box(0.05, 0.34, 0.05, { bevel: 0.003 }), 0.25, y0 + 0.17, -D / 2 - 0.028), at(box(0.05, 0.045, 0.27, { bevel: 0.003 }), 0.25, y0 + 0.325, -0.12)); const mz = 0.03, my = y0 + 0.275
  p.add(red, at(cyl(0.058, 0.058, 0.17, 36, 'z', 0.006), 0.25, my, mz - 0.075), ...Array.from({ length: 9 }, (_, i) => at(cyl(0.0615, 0.0615, 0.005, 36, 'z', 0.001), 0.25, my, mz - 0.14 + i * 0.013))).add(black, at(cyl(0.05, 0.056, 0.022, 32, 'z', 0.004), 0.25, my, mz - 0.17), at(box(0.055, 0.05, 0.03, { bevel: 0.004 }), 0.25, my + 0.068, mz - 0.08), at(box(0.016, 0.02, 0.012, { bevel: 0.003 }), 0.25, my + 0.096, mz - 0.075))
  const hood: V2[] = Array.from({ length: 25 }, (_, i) => { const a = -0.12 + (i / 24) * (Math.PI + 0.24); return [Math.cos(a) * 0.112, Math.sin(a) * 0.112] }); p.add(red, at(extrude(hood, 0.034, { bevel: 0.004 }), 0.25, my, mz + 0.055), at(extrude([...hood, ...hood.map(([a, b]) => [a * 0.9, b * 0.9] as V2).reverse()], 0.04, { bevel: 0.002 }), 0.25, my, mz + 0.055), at(cyl(0.034, 0.038, 0.01, 30, 'z', 0.003), 0.25, my + 0.012, mz + 0.075)).add(print(s, 'saw', 360, 120, 0.5, (x, w, h) => { fill(x, '#d9d6cc', 0, 0, w, h); text(x, '7 in. WET BLADE', 18, 42, 36, '#26231f', { bold: true }); text(x, '3600 RPM   KEEP PAN FILLED', 18, 86, 19, '#26231f', { bold: true }); worn(x, w, h, 9, '#8a867b', 60) }), at(decal(0.07, 0.023), 0.25, my + 0.07, mz + 0.0726)).add(steel, at(cyl(0.1, 0.1, 0.0022, 60, 'z'), 0.25, my - 0.012, mz + 0.055), at(cyl(0.024, 0.024, 0.012, 24, 'z', 0.002), 0.25, my - 0.004, mz + 0.078), at(cyl(0.009, 0.009, 0.012, 6, 'z'), 0.25, my - 0.004, mz + 0.088)).add(black, tube([[0.25, my + 0.1, mz + 0.055], [0.2, my + 0.15, mz + 0.055], [0.13, my + 0.15, mz + 0.055]], 0.012, { radial: 12, seg: 24 }), tube([[0.33, y0 + 0.055, -0.15], [0.38, y0 + 0.2, -0.16], [0.35, y0 + 0.36, -0.1], [0.27, my + 0.112, mz + 0.03]], 0.0055, { radial: 10, seg: 40 }), tube([[0.25, my + 0.05, mz - 0.17], [0.3, y0 + 0.12, -0.3], [0.33, 0.25, -0.33], [0.32, 0.016, -0.37], [0.1, 0.0095, -0.46], [-0.3, 0.0095, -0.36], [-0.8, 0.0095, -0.42], [-1.4, 0.0095, -0.22], [-2.1, 0.0095, -0.3]], 0.0045, { radial: 9, seg: 140 }))
  g.add(p.group(s))
  // slurry: a crust along the rim and the arm, spatter on the guard, dribbles down the pan
  s.field(metricUV(new THREE.CircleGeometry(1, 9)), slurry, Array.from({ length: 420 }, (_, i) => { const k = 0.0008 + 0.0075 * r() ** 4; if (i < 190) return { p: [(r() - 0.5) * L, y0 + 0.012 + 0.07 * r(), D / 2 + 0.0008] as V3, s: [k * 0.6, k * (0.8 + 3.4 * r() ** 2), 1] as V3 }; if (i < 260) return { p: [cx + (r() - 0.5) * 0.38, cy + 0.0101, (r() - 0.5) * 0.32] as V3, r: [-Math.PI / 2, 0, r() * 6] as V3, s: [k * 1.7, k, 1] as V3 }; if (i < 300) return { p: [(r() - 0.5) * 0.6, y0 - 0.0205 + 0.011, 0.2 + 0.0002] as V3, r: [-0.4, 0, 0] as V3, s: [k * 1.4, k * 0.4, 1] as V3 }; const a = r() ** 0.7 * Math.PI, q = 0.11 * Math.sqrt(r()); return { p: [0.25 + Math.cos(a) * q, my + Math.sin(a) * q * 0.96, mz + 0.0757 - (q < 0.098 ? 0.0032 : 0)] as V3, r: [0, 0, a] as V3, s: [k * 0.7, k * 0.45, 1] as V3 } }), { castShadow: false }, g)
  const cut = s.mesh(at(box(0.0985, 0.009, 0.0985, { bevel: 0.0014 }), 0, 0, 0), tile, [cx + 0.09, cy + 0.0142, -0.113]); g.add(cut); return g
}

// ---- what every fitting leaves behind -------------------------------------------------------------------

/** Fold-out instructions as they lie on a counter: the page curls at one corner. `kind` 0: faucet, 1: hood and range, 2: door hinges. 0.28 by 0.215 m, flat on y = 0. */
export function leaflet(s: Stage, kind: number): THREE.Mesh {
  const m = print(s, `leaflet${kind}`, 896, 688, 0.7, (x, w, h) => {
    fill(x, '#f4f3ee', 0, 0, w, h); const T = ['FAUCET', 'RANGE', 'SOFT-CLOSE HINGE'][kind]; text(x, T, 40, 52, 34, '#1c1c1c', { bold: true }); text(x, 'INSTALLATION INSTRUCTIONS', 40, 90, 20, '#1c1c1c', { bold: true }); fill(x, '#1c1c1c', 40, 110, 380, 3); lines(x, 40, 130, 370, 9, 11, '#8b8a86', kind + 1); x.strokeStyle = '#2a2a2a'; x.lineWidth = 2.4
    // line drawings, step by step, each with its number in a circle
    for (let i = 0; i < 6; i++) { const a = i < 2 ? 40 + i * 195 : 480 + ((i - 2) % 2) * 200, b = i < 2 ? 260 : 40 + Math.floor((i - 2) / 2) * 310, W = 175, H = i < 2 ? 330 : 250; x.strokeRect(a, b, W, H); x.beginPath(); x.arc(a + 20, b + 20, 13, 0, 7); x.stroke(); text(x, String(i + 1), a + 20, b + 21, 17, '#1c1c1c', { bold: true, align: 'center' }); x.beginPath(); if (kind === 0) { x.moveTo(a + 60, b + H - 40); x.lineTo(a + 60, b + 90); x.bezierCurveTo(a + 60, b + 40, a + 125, b + 40, a + 125, b + 100); x.moveTo(a + 30, b + H - 40); x.lineTo(a + 150, b + H - 40); x.moveTo(a + 48, b + H - 40); x.lineTo(a + 48, b + H - 15); x.moveTo(a + 72, b + H - 40); x.lineTo(a + 72, b + H - 15) } else { x.rect(a + 45, b + 60, 95, 95); x.moveTo(a + 45, b + 80); x.lineTo(a + 140, b + 80); x.moveTo(a + 60, b + 155); x.lineTo(a + 60, b + 180); x.moveTo(a + 125, b + 155); x.lineTo(a + 125, b + 180); for (let k = 0; k < 3; k++) { x.moveTo(a + 68 + k * 25, b + 70); x.arc(a + 65 + k * 25, b + 70, 4, 0, 7) } } x.stroke(); lines(x, a + 12, b + H - 12, W - 30, 1, 8, '#8b8a86', i + 9) }
    lines(x, 480, 652, 370, 2, 10, '#8b8a86', 4); worn(x, w, h, 5 + kind, '#a59c88', 24)
  }), g = new THREE.PlaneGeometry(0.28, 0.215, 28, 20), p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = Math.max(0, a / 0.14 * 0.7 + b / 0.1075 * 0.5 - 0.55), f = Math.exp(-((a / 0.012) ** 2)); p.setZ(i, 0.0012 + 0.055 * c * c + 0.004 * (1 - f) * Math.min(1, Math.abs(a) * 12) + 0.0025 * vn(a * 22 + kind, b * 22)) } g.computeVertexNormals(); return s.mesh(at(g, 0, 0, 0, -Math.PI / 2), m)
}
/** Box the bar pulls came in, lid off: a few still in their bags in cardboard cells, the paper drilling jig beside it. 0.24 by 0.055 by 0.17 m. */
export function pullBox(s: Stage, metal: LitMaterial, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 3), kr = s.mats.plain({ color: '#c8c3b7', rough: 0.85 }), W = 0.24, H = 0.05, D = 0.17
  g.add(s.mesh(merge([at(box(W, 0.0022, D, { bevel: 0 }), 0, 0.0012, 0), ...[-1, 1].flatMap((q) => [at(box(W, H, 0.0022, { bevel: 0 }), 0, H / 2, q * D / 2), at(box(0.0022, H, D, { bevel: 0 }), q * W / 2, H / 2, 0)])]), kr)); const lab = print(s, 'pulls', 480, 100, 0.6, (x, w, h) => { fill(x, '#f2f0ea', 0, 0, w, h); text(x, 'BAR PULL 6-5/8 in', 20, 34, 30, '#1d1d1d', { bold: true }); text(x, 'SATIN BRASS   QTY 10   w/ 1 in SCREWS', 20, 72, 18, '#1d1d1d'); bars(x, 380, 20, 80, 58, 7) }); g.add(s.mesh(at(decal(0.16, 0.034), 0, 0.026, D / 2 + 0.0013), lab))
  s.field(merge([cyl(0.006, 0.006, 0.17, 16, 'x', 0.001), ...[-1, 1].map((q) => at(cyl(0.0045, 0.0045, 0.026, 12), q * 0.064, 0.013, 0))]), metal, Array.from({ length: 7 }, (_, i) => ({ p: (i === 6 ? [0.16, 0.007, 0.06] : [(r() - 0.5) * 0.03, 0.009 + (i > 3 ? 0.014 : 0), -0.055 + (i % 4) * 0.034 + (i > 3 ? 0.012 : 0)]) as V3, r: [i === 6 ? 0 : (r() - 0.5) * 1.4 + 1.57, (r() - 0.5) * 0.16 + (i === 6 ? 0.9 : 0), 0] as V3 })), {}, g)
  const bag = s.mats.copy(s.mats.plain({ color: '#e9eef0', rough: 0.16, opacity: 0.34 })); bag.side = THREE.DoubleSide; const b = new THREE.PlaneGeometry(0.2, 0.1, 30, 16), p = b.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setZ(i, 0.014 * vn(p.getX(i) * 32, p.getY(i) * 32 + seed) + 0.006 * vn(p.getX(i) * 90, p.getY(i) * 90)); b.computeVertexNormals(); g.add(flat(s.mesh(at(b, 0.02, 0.034, 0.02, -Math.PI / 2, 0, 0.3), bag))); return g
}
/** Short pieces of blue tape a foreman leaves where something has to be looked at again. `list`: x, y, z on the wall frame, length, turn */
export function tapeMarks(s: Stage, list: [number, number, number, number, number][]): THREE.Mesh {
  const r = rng(list.length * 7); return flat(s.mesh(merge(list.map(([x, y, z, l, a]) => { const g = new THREE.PlaneGeometry(l, 0.024, 12, 3), p = g.attributes.position as THREE.BufferAttribute, q = r() * 9; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / l + 0.5; p.setX(i, p.getX(i) + (u < 0.01 || u > 0.99 ? 0.004 * (vn(p.getY(i) * 400, q) - 0.5) : 0)); p.setZ(i, 0.0006 + 0.007 * Math.max(0, u - 0.8) ** 1.5 * 4) } g.computeVertexNormals(); return at(g, x, y, z, 0, 0, a) })), (() => { const m = s.mats.copy(s.mats.plain({ color: '#3f7ab4', rough: 0.7 })); m.name = 'tape'; m.side = THREE.DoubleSide; return m })()))
}

// ---- appliances as they are delivered --------------------------------------------------------------------

/** Pale blue film over new steel, a hair in front of it (facing +z): faces [x0,y0,x1,y1,z]. `peel`: how much of the upper right corner has been pulled off already, in metres along the edge, rolled over toward the room. It stops a finger short of the edges; air and creases under it. */
export function blueFilm(s: Stage, faces: [number, number, number, number, number, number?][], seed = 1): THREE.Mesh {
  const m = s.mats.copy(s.mats.plain({ color: '#74aae0', rough: 0.2, opacity: 0.38 })); m.side = THREE.DoubleSide; m.name = 'film'
  return flat(s.mesh(merge(faces.map(([x0, y0, x1, y1, z, peel = 0], f) => {
    const w = x1 - x0, h = y1 - y0, g = new THREE.PlaneGeometry(w, h, Math.max(8, Math.round(w / 0.014)), Math.max(8, Math.round(h / 0.014))), p = g.attributes.position as THREE.BufferAttribute, R = 0.026
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i); const ex = 1 - Math.min(0.15, 0.024 * (1 + 1.4 * vn(y * 9 + seed, f + 2)) / w), ey = 1 - Math.min(0.15, 0.02 * (1 + 1.4 * vn(x * 9 + f, seed)) / h); x *= ex; y *= ey; const d = (x - w / 2 + (y - h / 2) + peel) * Math.SQRT1_2 + (peel ? 0.05 * (vn((x - y) * 5 + seed, 2) - 0.5) + 0.012 * (vn((x - y) * 22, seed) - 0.5) : 0), n = 0.0022 * ss(0.5, 0.78, fbm(x * 9 + f * 7 + seed, y * 5)) + 0.0014 * crease(x * 7 + y * 4 + f, y * 3, seed) ** 6 + 0.0005 * vn(x * 60 + seed, y * 60); let Z = 0.0012 + n
      if (peel && d > 0) { const a = Math.min(d / R, 2.7), over = d - a * R, q = R * Math.sin(a) + over * Math.cos(a); x += (q - d) * Math.SQRT1_2; y += (q - d) * Math.SQRT1_2 - 0.05 * ss(0, 0.2, over) * over; Z += R * (1 - Math.cos(a)) + over * (0.25 + Math.sin(a)) + 0.045 * ss(0, 0.12, over) * crease(x * 6, y * 9, seed) + 0.012 * crease(x * 21, y * 17, seed); y -= 0.16 * over * vn(x * 5, 4) }
      p.setXYZ(i, x, y, Z)
    } g.computeVertexNormals(); return at(g, (x0 + x1) / 2, (y0 + y1) / 2, z)
  })), m))
}
/** Thin clear bag a lamp stays in until the dust has settled: gathered over its cap with tape, hanging loose round the glass, open below. About 2 * `r` across and `h` long. Origin: where it is tied. */
export function lampBag(s: Stage, r: number, h: number, seed = 1): THREE.Group {
  const m = s.mats.copy(s.mats.plain({ color: '#eef1f1', rough: 0.15, opacity: 0.26 })), g = new THREE.CylinderGeometry(1, 1, 1, 132, 60, true), p = g.attributes.position as THREE.BufferAttribute; m.side = THREE.DoubleSide; m.name = 'film'
  for (let i = 0; i < p.count; i++) { // folds run down from the knot and open out; lower down the film only buckles
    const a = Math.atan2(p.getZ(i), p.getX(i)), v = 0.5 - p.getY(i), d = v * (h + 0.03) - 0.03, X = Math.cos(a), Y = Math.sin(a), k = d < 0 ? 0.35 + 0.65 * ss(0, -0.03, d) : ss(0.16, 0, d), R = d < 0 ? 0.007 + 0.013 * ss(0, -0.03, d) : 0.007 + (r - 0.007) * ss(0, 0.128, d) - 0.012 * ss(0.17, h, d), f = 0.5 + 0.5 * Math.sin(a * 13 + 3 * vn(X * 2 + seed, Y * 2)), q = R * (1 + 0.22 * k * (f - 0.25)) + (d > 0.03 ? 0.007 * crease(X * 2.6 + d * 5, Y * 2.6 + d * 9, seed) + 0.006 * (vn(X * 3 + seed, Y * 3 + d * 14) - 0.3) : 0)
    p.setXYZ(i, X * q, -d - (d > 0.2 ? 0.02 * (vn(X * 3 + seed, Y * 3) - 0.5) * ss(0.2, h, d) : 0), Y * q)
  }
  g.computeVertexNormals(); const o = new THREE.Group(); o.add(flat(s.mesh(g, m)), flat(s.mesh(cyl(0.0098, 0.0092, 0.017, 20, 'y', 0.001), (() => { const t = s.mats.copy(s.mats.plain({ color: '#3f7ab4', rough: 0.7 })); t.name = 'tape'; return t })()))); return o
}
/** Film pulled off and trodden into a heap, about `r` across, on y = 0 */
export function filmHeap(s: Stage, r0: number, seed = 1): THREE.Mesh {
  const m = s.mats.copy(s.mats.plain({ color: '#6fa6dc', rough: 0.24, opacity: 0.62 })); m.side = THREE.DoubleSide; m.name = 'film'; const g = new THREE.PlaneGeometry(2, 2, 110, 110), p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i), a = Math.atan2(v, u), q = Math.max(Math.abs(u), Math.abs(v)), k = r0 * q * (0.62 + 0.5 * vn(Math.cos(a) * 2.2 + seed, Math.sin(a) * 2.2 + 5)), x = Math.cos(a) * k, y = Math.sin(a) * k, h = 0.42 * crease(x * 9, y * 8, seed) + 0.26 * crease(x * 21, y * 19, seed + 4) + 0.12 * crease(x * 46, y * 52, seed + 9); p.setXYZ(i, x + 0.05 * (vn(x * 14, y * 14 + 7) - 0.5), y + 0.05 * (vn(x * 14 + 5, y * 14) - 0.5), 0.0015 + (1 - q ** 5) * r0 * (0.05 + 0.62 * h)) }
  g.computeVertexNormals(); return s.mesh(at(g, 0, 0, 0, -Math.PI / 2), m)
}
/** Tall truck for appliances: the hand truck with higher rails and a ratchet strap round a load of `w` by `h` by `d` standing on its toe plate, load toward +z */
export function applianceTruck(s: Stage, w: number, h: number, d: number): THREE.Group {
  const g = new THREE.Group(), t = handTruck(s); t.scale.set(1.5, 1.12, 1.15); g.add(t)
  const web = s.mats.plain({ color: '#9a5226', rough: 0.9 }), y = h * 0.66, z0 = 0.02, z1 = z0 + d + 0.012, x = w / 2 + 0.008; g.add(s.mesh(merge([at(box(2 * x, 0.045, 0.0024, { bevel: 0 }), 0, y, z1), ...[-1, 1].map((q) => at(box(0.0024, 0.045, z1 - z0 + 0.03, { bevel: 0 }), q * x, y, (z0 + z1) / 2 - 0.015))]), web), s.mesh(merge([at(box(0.062, 0.05, 0.02, { bevel: 0.004 }), 0.1, y, z0 - 0.06), at(cyl(0.009, 0.009, 0.07, 14, 'x', 0.002), 0.1, y - 0.012, z0 - 0.075)]), s.mats.surface('brushed', { color: '#8e9091', rough: 1.4 }))); return g
}
/** Rag or cloth as it was dropped, about 2 * `a` across: pulled together, thrown into folds, a corner turned over. Lies on y = 0. */
export function dropped(s: Stage, color: string, a: number, seed = 1): THREE.Mesh {
  const g = new THREE.PlaneGeometry(2, 2, 96, 96), p = g.attributes.position as THREE.BufferAttribute, m = s.mats.copy(s.mats.surface('linen', { color })); m.side = THREE.DoubleSide
  for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i), q = Math.max(Math.abs(u), Math.abs(v)), x = a * u * (0.5 + 0.42 * vn(v * 1.9 + seed, 3)) + a * 0.3 * (vn(u * 1.3 + 7, v * 1.6 + seed) - 0.5), y = a * v * (0.46 + 0.46 * vn(u * 2.1 + 9, seed)) + a * 0.3 * (vn(u * 1.7 + seed, v * 1.2) - 0.5), k = 0.6 * crease(x * 13 + y * 5, y * 9, seed) + 0.28 * crease(x * 31, y * 24, seed + 3); p.setXYZ(i, x, y, 0.0015 + a * (0.02 + 0.2 * k * (1 - 0.7 * q ** 6) + 0.08 * (1 - q * q) * vn(u * 2, v * 2 + seed))) }
  g.computeVertexNormals(); return s.mesh(at(metricUV(g), 0, 0, 0, -Math.PI / 2), m)
}
/** Bare roll of shop towels on its end, the last sheet hanging loose */
export function towelRoll(s: Stage): THREE.Group {
  const g = new THREE.Group(), H = 0.276, R = 0.061, paper = s.mats.copy(s.mats.surface('plaster', { color: '#edeae2', scale: 0.12, normal: 0.5 })); paper.side = THREE.DoubleSide
  const f = new THREE.PlaneGeometry(0.075, H - 0.004, 14, 10), p = f.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const u = (p.getX(i) + 0.0375) / 0.075, a = 1.25 - u * 0.75, r = R + 0.0008 + 0.009 * u ** 3 * (0.5 + vn(p.getY(i) * 14, 3)); p.setXYZ(i, Math.cos(a) * r, p.getY(i) + H / 2, Math.sin(a) * r) } f.computeVertexNormals()
  g.add(s.mesh(merge([at(lathe([[0.0225, 0.0005], [R - 0.003, 0], [R, 0.002], [R + 0.0006, H * 0.45], [R - 0.0004, H - 0.003], [R - 0.004, H], [0.0225, H - 0.001]], 56), 0, 0, 0), metricUV(f)]), paper), s.mesh(lathe([[0.0225, 0.001], [0.0225, H + 0.0004], [0.0208, H + 0.0004], [0.0208, 0.001]], 36), s.mats.plain({ color: '#9a7a54', rough: 0.95 }))); return g
}
/** Trigger bottle of cleaner, 0.27 high, and a cloth beside it as it was dropped */
export function cleaning(s: Stage): THREE.Group {
  const g = new THREE.Group(), p = new Parts(), lab = print(s, 'cleaner', 420, 300, 0.4, (x, w, h) => { fill(x, '#eef3f1', 0, 0, w, h); fill(x, '#3d7f78', 0, 30, w, 96); text(x, 'CLEAR DAY', w / 2, 80, 58, '#ffffff', { bold: true, align: 'center' }); text(x, 'STONE & TILE CLEANER', w / 2, 158, 26, '#23413e', { bold: true, align: 'center' }); lines(x, 60, 190, 300, 5, 11, '#8aa09c', 3); text(x, '32 FL OZ', w / 2, 272, 22, '#23413e', { align: 'center' }) })
  p.add(s.mats.plain({ color: '#e8ece9', rough: 0.35 }), at(softBox(0.092, 0.17, 0.058, 0.02, 5, 'y'), 0, 0.085, 0), at(lathe([[0.03, 0], [0.028, 0.012], [0.015, 0.03], [0.0135, 0.034], [0, 0.034]], 28), 0, 0.166, 0)).add(s.mats.plain({ color: '#2f3a3a', rough: 0.5 }), at(cyl(0.0155, 0.0155, 0.02, 22, 'y', 0.002), 0, 0.207, 0), at(softBox(0.03, 0.03, 0.075, 0.009, 3, 'z'), 0, 0.234, 0.008), at(cyl(0.0075, 0.009, 0.018, 16, 'z', 0.002), 0, 0.236, 0.052)).add(s.mats.plain({ color: '#c2452f', rough: 0.45 }), at(extrude([[0, 0], [0.012, -0.004], [0.02, -0.03], [0.034, -0.052], [0.028, -0.056], [0.012, -0.036], [0, -0.012]], 0.015, { bevel: 0.002 }), 0, 0.226, 0.022, 0, -Math.PI / 2)).add(lab, at(decal(0.078, 0.088), 0, 0.078, 0.0294))
  g.add(p.group(s)); const c = dropped(s, '#cfa93c', 0.15, 4); c.position.set(0.23, 0, 0.06); c.rotation.y = 0.5; g.add(c); return g
}

// ---- lived in ------------------------------------------------------------------------------------------

/** Wooden spoon standing on the tip of its handle: a turned stick that widens into a hollowed bowl. `kind` 0 spoon, 1 slotted turner, 2 rice paddle. */
function woodTool(kind: number, l: number): Geo {
  const n = 26, m = 14, P: number[] = [], I: number[] = [], bowl = kind === 0 ? 0.075 : kind === 1 ? 0.095 : 0.085, w = [0.026, 0.03, 0.033][kind]
  for (let i = 0; i <= n; i++) { const v = i / n, y = v * l, t = Math.max(0, (y - (l - bowl)) / bowl), k = kind === 1 ? (t > 0 ? ss(0, 0.22, t) * (0.86 + 0.14 * t) * (t > 0.97 ? 0.96 : 1) : 0) : Math.sin(Math.min(1, Math.max(0, t)) ** 0.75 * Math.PI) ** 0.62 * (t > 0 ? 1 : 0), a = 0.0052 + 0.0012 * Math.sin(v * 5) + (w - 0.0055) * k, b = 0.005 - 0.0012 * ss(0, 0.3, t) - (kind === 1 ? 0.0012 * t : 0); for (let j = 0; j < m; j++) { const q = (j / m) * TAU, x = Math.cos(q) * a, s = Math.sin(q); P.push(x, y, s * b - (kind === 1 ? 0.016 * t * t : (s > 0 ? 0.0075 : 0.004) * Math.sin(Math.min(1, t) * Math.PI) * (1 - (x / Math.max(a, 1e-4)) ** 2) * (t > 0 ? 1 : 0))); if (i < n) { const c = i * m + j, d = i * m + ((j + 1) % m); I.push(c, c + m, d, d, c + m, d + m) } } }
  for (const [o, f] of [[0, 1], [n * m, -1]]) { const c = P.length / 3; P.push(0, o ? l : 0, P[o * 3 + 2]); for (let j = 0; j < m; j++) { const a = o + j, b = o + ((j + 1) % m); I.push(...(f > 0 ? [c, a, b] : [c, b, a])) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g, 'y')
}
/** Balloon whisk, handle down */
const whisk = (l: number): [Geo, Geo] => [at(lathe([[0, 0], [0.007, 0.001], [0.0085, 0.01], [0.007, 0.06], [0.0085, 0.1], [0.006, 0.108], [0, 0.108]], 20), 0, 0, 0), merge(Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * Math.PI, c = Math.cos(a), d = Math.sin(a); return tube([[c * 0.004, 0.1, d * 0.004], [c * 0.012, 0.15, d * 0.012], [c * 0.032, l - 0.045, d * 0.032], [c * 0.02, l - 0.006, d * 0.02], [0, l, 0], [-c * 0.02, l - 0.006, -d * 0.02], [-c * 0.032, l - 0.045, -d * 0.032], [-c * 0.012, 0.15, -d * 0.012], [-c * 0.004, 0.1, -d * 0.004]], 0.0009, { radial: 6, seg: 60 }) }))]
/** Glazed crock with what one cooks with, every handle leaning on the rim another way */
export function utensils(s: Stage, wood: LitMaterial): THREE.Group {
  const g = new THREE.Group(), p = new Parts().add(glaze(s), pot('crock', 0.95, '#e6dfd0', '#a98462', { line: 0.16, seed: 21, speck: 0.03 })), dark = s.mats.surface('walnut'), steel = s.mats.surface('brushed', { color: '#c9cbcb', rough: 0.8 }), lean = (q: Geo, a: number, b: number, spin: number) => at(q, 0, 0, 0, 0, spin).applyMatrix4(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), Math.atan((0.05 - b) / 0.145))).applyMatrix4(new THREE.Matrix4().makeTranslation(Math.cos(a) * b, 0.014, Math.sin(a) * b)) // foot `b` off the middle toward the side it leans to, so that it touches the rim there
  p.add(wood, lean(woodTool(0, 0.3), 0.4, -0.006, 0.6), lean(woodTool(1, 0.31), 2.5, 0.01, 2.2)).add(dark, lean(woodTool(2, 0.285), 4.0, -0.012, 0.9), lean(woodTool(0, 0.262), 5.3, -0.02, 3.4)); const [h, w] = whisk(0.29); p.add(steel, lean(h, 1.45, 0.016, 0), lean(w, 1.45, 0.016, 0)); g.add(p.group(s)); return g
}
/** Green bottle with a clip top and a paper label: oil for the stove. The scan where it is loaded, else by hand. */
export function oilBottle(s: Stage): THREE.Object3D {
  const g = new THREE.Group(), o = scan(s, 'oil-bottle', { size: 0.95 }), lab = print(s, 'oil', 520, 300, 0.7, (x, w, h) => { fill(x, '#efe8d8', 0, 0, w, h); x.strokeStyle = '#4d5a35'; x.lineWidth = 6; x.strokeRect(14, 14, w - 28, h - 28); text(x, 'Colle Verde', w / 2, 96, 66, '#39452a', { align: 'center', face: 'Georgia, serif' }); text(x, 'EXTRA VIRGIN OLIVE OIL', w / 2, 160, 27, '#39452a', { bold: true, align: 'center' }); text(x, 'first cold pressing', w / 2, 200, 24, '#6b6048', { align: 'center', face: 'Georgia, serif' }); text(x, '750 ml', w / 2, 250, 22, '#6b6048', { align: 'center' }); worn(x, w, h, 4, '#a08a4c', 26) })
  if (o) g.add(o); else g.add(s.mesh(lathe([[0, 0], [0.03, 0], [0.034, 0.004], [0.034, 0.16], [0.028, 0.19], [0.0135, 0.235], [0.0125, 0.262], [0.0145, 0.264], [0.0145, 0.272], [0, 0.272]], 36), s.mats.plain({ color: '#3a4a1e', rough: 0.06, clearcoat: 1 })))
  const c = new THREE.CylinderGeometry(0.0351, 0.0351, 0.066, 28, 1, true, -1.0, 2.0); g.add(flat(s.mesh(at(c, 0, 0.082, 0), lab))); return g
}
/** Dish brush with a round head of bristles, handle up, for the cup by the sink */
export const dishBrush = (): [Geo, Geo] => [merge([tube([[0, 0, 0], [0.002, 0.07, 0.002], [0, 0.14, 0], [-0.004, 0.17, 0.004]], 0.0058, { radial: 12, seg: 30 }), at(lathe([[0, 0], [0.019, 0.001], [0.022, 0.006], [0.021, 0.012], [0.01, 0.018], [0, 0.019]], 28), -0.004, 0.172, 0.006, 0.7)]), at(merge([0.017, 0.0135, 0.009, 0.004].map((r, i) => at(cyl(r * 1.18, r, 0.02 - 0.0004 * i, 26, 'y'), 0, -0.0095, 0))), -0.004, 0.172, 0.006, 0.7)]
