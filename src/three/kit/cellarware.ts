import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, pipe, rng, softBox, tube, type V3 } from './geo'
import { Parts } from './furniture'
import { smooth, type Stage } from '../engine/stage'
import type { LitMaterial, MaterialSet } from '../engine/materials'

/**
 * The machines in the corner of an American cellar of the nineties: gas water heater, furnace, breaker panel, dehumidifier.
 * Their sheet metal is bent, pressed, dented and screwed together; paint, print, rust and dust are drawn on one sheet per machine
 * (a colour picture and a gloss picture), in millimetres. Fronts face +z unless it says otherwise.
 */
type G = THREE.BufferGeometry
type V2 = [number, number]
type Ctx = CanvasRenderingContext2D
type Metals = Record<'zinc' | 'brass' | 'copper' | 'iron' | 'steel' | 'void' | 'pvc' | 'black', LitMaterial>
const TAU = Math.PI * 2, P2 = Math.PI / 2
const ss = (a: number, b: number, x: number) => smooth(Math.max(0, Math.min(1, (x - a) / (b - a))))

// ---- paint and age ----------------------------------------------------------------------------------

const CN = 1024
let clouds: Float32Array | undefined
/** Cloudy field, 0 to 1, about four large blots to the unit, finest grain 1/64; it repeats only every four units */
function cloud(x: number, y: number): number {
  if (!clouds) {
    const c = (clouds = new Float32Array(CN * CN)), r = rng(5)
    for (const [f, k] of [[16, 0.4], [32, 0.27], [64, 0.17], [128, 0.1], [256, 0.06]]) {
      const l = Float32Array.from({ length: f * f }, r), n = CN / f, w = Float32Array.from({ length: n }, (_, i) => smooth(i / n))
      for (let j = 0; j < CN; j++) { const b = Math.floor(j / n), q = w[j % n], o = b * f, m = ((b + 1) % f) * f; for (let i = 0; i < CN; i++) { const a = Math.floor(i / n), d = (a + 1) % f, p = w[i % n]; c[j * CN + i] += k * ((l[o + a] * (1 - p) + l[o + d] * p) * (1 - q) + (l[m + a] * (1 - p) + l[m + d] * p) * q) } }
    }
    for (let i = 0; i < c.length; i++) c[i] = Math.max(0, Math.min(1, 0.5 + 1.45 * (c[i] - 0.49)))
  }
  const u = (x / 4 - Math.floor(x / 4)) * CN, v = (y / 4 - Math.floor(y / 4)) * CN, a = Math.floor(u), b = Math.floor(v), i = a % CN, o = (b % CN) * CN, m = (i + 1) % CN, n = ((b + 1) % CN) * CN, p = u - a, q = v - b
  return (clouds[o + i] * (1 - p) + clouds[o + m] * p) * (1 - q) + (clouds[n + i] * (1 - p) + clouds[n + m] * p) * q
}
/** Colour and gloss of one point while it grows old */
class Coat {
  c: V3 = [0, 0, 0]; rough = 0.5; metal = 0
  to(col: V3, t: number, rough?: number) { if (t <= 0) return this; t = Math.min(1, t); for (let k = 0; k < 3; k++) this.c[k] += (col[k] - this.c[k]) * t; if (rough !== undefined) this.rough += (rough - this.rough) * t; return this }
  by(k: number) { for (let i = 0; i < 3; i++) this.c[i] *= k; return this }
}
const RUST: V3 = [124, 70, 38], CRUST: V3 = [66, 40, 28], DUST: V3 = [146, 138, 124], GRIME: V3 = [78, 68, 55], SOOT: V3 = [38, 34, 31], LIME: V3 = [205, 201, 188], TEA: V3 = [176, 146, 92]

/** `at`: left, top, width, height on the sheet in mm. `age` gets metres from the lower left corner. */
interface Cell { at: [number, number, number, number]; base: string; rough?: number; art?: (x: Ctx, w: number, h: number) => void; age?: (u: number, v: number, c: Coat) => void }
interface Sheet { mat: LitMaterial; /** Texture place of a point of a cell, in metres from its lower left corner */ uv: (cell: string, u: number, v: number) => V2 }
const SHEETS = new WeakMap<MaterialSet, Map<string, Sheet>>()
/** Draws all cells of a machine, ages them point by point and makes one material of it. `k` is pixels per millimetre. */
function painted(s: Stage, name: string, W: number, H: number, k: number, make: () => Record<string, Cell>): Sheet {
  let own = SHEETS.get(s.mats); if (!own) SHEETS.set(s.mats, (own = new Map()))
  const hit = own.get(name); if (hit) return hit
  const cells = make(), pw = Math.round(W * k), ph = Math.round(H * k), canvas = () => (typeof document === 'undefined' ? new OffscreenCanvas(pw, ph) : Object.assign(document.createElement('canvas'), { width: pw, height: ph })), a = canvas(), b = canvas(), x = a.getContext('2d', { willReadFrequently: true }) as Ctx, y = b.getContext('2d') as Ctx, c = new Coat()
  for (const q of Object.values(cells)) {
    const [l, t, w, h] = q.at; x.save(); x.scale(k, k); x.beginPath(); x.rect(l - 3, t - 3, w + 6, h + 6); x.clip(); x.fillStyle = q.base; x.fillRect(l - 3, t - 3, w + 6, h + 6); x.translate(l, t); q.art?.(x, w, h); x.restore()
    const X = Math.max(0, Math.floor((l - 3) * k)), Y = Math.max(0, Math.floor((t - 3) * k)), I = x.getImageData(X, Y, Math.min(pw - X, Math.ceil((w + 6) * k)), Math.min(ph - Y, Math.ceil((h + 6) * k))), O = y.createImageData(I.width, I.height), d = I.data, o = O.data
    for (let j = 0, i = 0; j < I.height; j++) for (let m = 0; m < I.width; m++, i += 4) { c.c[0] = d[i]; c.c[1] = d[i + 1]; c.c[2] = d[i + 2]; c.rough = q.rough ?? 0.45; c.metal = 0; q.age?.(((X + m + 0.5) / k - l) / 1000, (h + t - (Y + j + 0.5) / k) / 1000, c); d[i] = c.c[0]; d[i + 1] = c.c[1]; d[i + 2] = c.c[2]; o[i] = o[i + 3] = 255; o[i + 1] = c.rough * 255; o[i + 2] = c.metal * 255 }
    x.putImageData(I, X, Y); y.putImageData(O, X, Y)
  }
  const map = new THREE.CanvasTexture(a as HTMLCanvasElement), orm = new THREE.CanvasTexture(b as HTMLCanvasElement), mat = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 1, metal: 1 })); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = orm.anisotropy = 4; mat.map = map; mat.roughnessMap = mat.metalnessMap = orm; mat.name = 'ware'
  const out: Sheet = { mat, uv: (n, u, v) => { const [l, t, w, h] = cells[n].at, keep = (q: number, m: number) => Math.max(0.6, Math.min(m - 0.6, q * 1000)); return [(l + keep(u, w)) / W, 1 - (t + h - keep(v, h)) / H] } }; own.set(name, out); return out
}
/** Run down from a spot: one narrow, wavering line that thins out. 0 to 1 */
const run = (u: number, v: number, x: number, top: number, long: number, wide: number, seed = 0) => { const d = (top - v) / long; if (d < -0.01 || d > 1) return 0; const m = x + wide * 1.6 * (cloud(seed * 0.37 + 0.1, v * 1.3) - 0.5); const e = Math.abs(u - m) / (wide * (1 - 0.6 * d)); return (0.35 * ss(1.2, 0, e) + 0.65 * ss(0.5, 0.1, e)) * ss(1, 0.3, d) * ss(-0.01, 0.01, d) * (0.25 + cloud(seed * 0.61, v * 4.3)) }
/** Bare spots and flakes where paint has come off: `edge` 0 to 1 says how likely */
const chipped = (c: Coat, u: number, v: number, edge: number, seed = 0) => { const n = 0.72 * cloud(u * 5.1 + seed, v * 5.1) + 0.28 * cloud(u * 21 + seed, v * 21), t = 1 - 0.62 * edge; c.to(TEA, 0.45 * ss(t - 0.12, t, n), 0.7); c.to(RUST, ss(t - 0.025, t + 0.01, n), 0.92); c.to(CRUST, 0.75 * ss(t + 0.03, t + 0.12, n), 0.95) }
/** Settled dust: `t` how much, patchy, thinner where something was wiped or stood */
const dusty = (c: Coat, u: number, v: number, t: number) => c.to(DUST, t * (0.35 + 0.95 * cloud(u * 1.7 + 0.3, v * 1.7)) + 0.16 * t * (cloud(u * 24, v * 24) - 0.5), 0.94)
/** The film every painted thing in a cellar gets: cloudy yellowing, dull patches, dark near the floor and where hands go */
const film = (c: Coat, u: number, v: number, o: { foot?: number; hands?: [number, number, number][]; yellow?: number } = {}) => {
  c.by(0.93 + 0.12 * cloud(u * 1.1, v * 0.9 + 0.2)); c.to(TEA, (o.yellow ?? 0.12) * cloud(u * 0.7 + 0.5, v * 0.6)); c.rough += 0.28 * (cloud(u * 2.1 + 0.7, v * 2.1) - 0.45) + 0.12 * (cloud(u * 9, v * 9) - 0.5)
  c.to(GRIME, 0.2 * ss(0.4, 0.95, cloud(u * 2.7 + 0.2, v * 0.9)) * (0.3 + 0.8 * cloud(u * 9, v * 5)) + 0.05 * (cloud(u * 26, v * 19) - 0.4), 0.7)
  if (o.foot) c.to(GRIME, ss(o.foot, 0, v) * (0.12 + 0.5 * cloud(u * 3.1, v * 3)), 0.85)
  for (const [x, y, r] of o.hands ?? []) { const e = Math.hypot(u - x, (v - y) * 0.75) / r; if (e < 1.3) c.to([66, 57, 47], 0.3 * ss(1, 0.1, e + 0.7 * (cloud(u * 4 + x, v * 3) - 0.5)) * (0.15 + cloud(u * 15 + x, v * 11)), 0.55) }
}

// ---- print ------------------------------------------------------------------------------------------

const SANS = 'Helvetica, Arial, sans-serif'
/** Draw round a point `cx` from the left and `cy` from the bottom of a cell (mm), turned a little */
const spot = (x: Ctx, H: number, cx: number, cy: number, deg: number, f: () => void) => { x.save(); x.translate(cx, H - cy); x.rotate((deg * Math.PI) / 180); f(); x.restore() }
const fill = (x: Ctx, c: string, l: number, t: number, w: number, h: number) => { x.fillStyle = c; x.fillRect(l, t, w, h) }
const word = (x: Ctx, t: string, a: number, b: number, px: number, c: string, o: { bold?: boolean; align?: CanvasTextAlign; wide?: number } = {}) => { x.fillStyle = c; x.font = `${o.bold ? '700 ' : ''}${px}px ${SANS}`; x.textAlign = o.align ?? 'center'; x.textBaseline = 'middle'; x.fillText(t, a, b, o.wide) }
const WORDS = 'installation must conform with local codes or in the absence of these with the national code turn off all power and gas before service keep the area clear do not store fuel vapors near this unit see manual for clearance to walls inlet pressure model serial input rate parts label'.split(' ')
/** Lines of small print, a little too small to read */
function lines(x: Ctx, l: number, t: number, w: number, h: number, size: number, ink: string, seed = 1) { const r = rng(seed); x.fillStyle = ink; x.font = `${size * 1.2}px ${SANS}`; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; for (let y = t + size; y <= t + h; y += size * 1.45) { let u = l; const end = l + w * (r() < 0.2 ? 0.35 + 0.4 * r() : 0.9 + 0.08 * r()), big = r() < 0.15; while (u < end) { const s = WORDS[Math.floor(r() * WORDS.length)], o = big ? s.toUpperCase() : s, q = x.measureText(o).width; if (u + q > l + w) break; x.fillText(o, u, y); u += q + size * 0.34 } } }
/** Strokes of figures written by hand, on a field 1 wide and 2 high, y up */
const INK: Record<string, V2[][]> = { '0': [[[0.6, 1.95], [0.1, 1.3], [0.2, 0.2], [0.7, 0.05], [0.95, 0.9], [0.75, 1.8], [0.45, 1.9]]], '1': [[[0.3, 1.6], [0.6, 2], [0.5, 0]]], '2': [[[0.1, 1.6], [0.5, 2], [0.85, 1.5], [0.1, 0.1], [0.95, 0.15]]], '3': [[[0.15, 1.8], [0.7, 1.9], [0.7, 1.3], [0.35, 1.1], [0.9, 0.8], [0.6, 0.05], [0.05, 0.2]]], '4': [[[0.35, 1.95], [0.1, 0.9], [0.95, 1]], [[0.75, 1.7], [0.65, 0]]], '5': [[[0.8, 1.95], [0.25, 1.9], [0.2, 1.2], [0.8, 1.1], [0.8, 0.3], [0.1, 0.1]]], '6': [[[0.75, 1.95], [0.2, 1.1], [0.2, 0.2], [0.75, 0.15], [0.75, 0.9], [0.2, 0.75]]], '9': [[[0.85, 1.7], [0.3, 1.9], [0.2, 1.2], [0.8, 1.2], [0.85, 1.7], [0.6, 0]]], '-': [[[0.1, 0.9], [0.75, 1]]], x: [[[0.15, 1.1], [0.8, 0.1]], [[0.8, 1.1], [0.1, 0.05]]], '/': [[[0.8, 2.1], [0.1, -0.2]]] }
/** A hand with a marker: figures as given, `~` a word that looks like writing */
function scrawl(x: Ctx, s: string, l: number, t: number, size: number, ink: string, seed: number, thick = size * 0.09) {
  const r = rng(seed); x.strokeStyle = ink; x.lineWidth = thick; x.lineCap = x.lineJoin = 'round'; let u = l; const k = size / 2, w = () => (r() - 0.5) * 0.16, curve = (p: V2[]) => { x.beginPath(); x.moveTo(...p[0]); for (let i = 1; i < p.length - 1; i++) x.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); x.lineTo(...p[p.length - 1]); x.stroke() }
  for (const c of s) {
    if (INK[c]) { for (const q of INK[c]) curve(q.map(([a, b]): V2 => [u + (a + b * 0.12 + w()) * k * 0.95, t - (b + w()) * k])); u += k * 1.12 }
    else if (c === '~') { const p: V2[] = [[u, t - k * r()]], n = 3 + Math.floor(r() * 4); if (r() < 0.6) p.push([u + k * 0.1, t - k * 2], [u + k * 0.5, t - k * 2.1], [u + k * 0.35, t]); for (let i = 0; i < n; i++) { const q = p[p.length - 1][0], h = r(); p.push([q + k * 0.25, t - k * (h < 0.2 ? 2.1 : 0.85 + 0.35 * r())], [q + k * (0.3 + 0.25 * r()), t - k * (h > 0.86 ? -0.8 : 0.1 * r())], [q + k * 0.55, t - k * 0.35 * r()]) } curve(p); u = p[p.length - 1][0] + k * 0.5 }
    else u += k * 0.7
  }
}
/** The yellow label every appliance had to carry */
function energy(x: Ctx, w: number, h: number, n: string) { const l = -w / 2, t = -h / 2; fill(x, '#e3c02c', l, t, w, h); fill(x, '#25221c', l + w * 0.06, t + h * 0.05, w * 0.88, h * 0.012); word(x, 'ENERGY GUIDE', 0, t + h * 0.125, h * 0.082, '#1f1c17', { bold: true, wide: w * 0.86 }); lines(x, l + w * 0.1, t + h * 0.2, w * 0.8, h * 0.1, h * 0.02, '#2a261d', 3); word(x, n, 0, t + h * 0.42, h * 0.13, '#1f1c17', { bold: true }); fill(x, '#25221c', l + w * 0.1, t + h * 0.55, w * 0.8, h * 0.014); for (let i = 0; i < 9; i++) fill(x, '#25221c', l + w * (0.1 + i * 0.098), t + h * 0.535, w * 0.01, h * 0.045); x.beginPath(); x.moveTo(-w * 0.12, t + h * 0.545); x.lineTo(-w * 0.18, t + h * 0.5); x.lineTo(-w * 0.06, t + h * 0.5); x.fill(); lines(x, l + w * 0.1, t + h * 0.62, w * 0.8, h * 0.31, h * 0.021, '#2a261d', 8) }
/** White warning sheet: coloured head, two little pictures, a lot of text */
function warning(x: Ctx, w: number, h: number, head: string, col: string, seed: number) { const l = -w / 2, t = -h / 2; fill(x, '#e9e6dc', l, t, w, h); fill(x, col, l, t, w, h * 0.13); word(x, head, 0, t + h * 0.068, h * 0.085, '#f4f0e6', { bold: true, wide: w * 0.8 }); x.strokeStyle = '#2c2825'; x.lineWidth = w * 0.008; x.strokeRect(l + w * 0.04, t + h * 0.17, w * 0.26, h * 0.22); for (const [m, k] of [[0.13, 1], [0.215, 0.72]]) { x.fillStyle = '#2c2825'; x.beginPath(); x.moveTo(l + w * m, t + h * (0.365 - 0.17 * k)); x.bezierCurveTo(l + w * (m + 0.02), t + h * (0.365 - 0.1 * k), l + w * (m + 0.075 * k), t + h * (0.365 - 0.06 * k), l + w * (m + 0.02), t + h * 0.37); x.bezierCurveTo(l + w * (m - 0.08 * k), t + h * 0.36, l + w * (m - 0.04 * k), t + h * (0.365 - 0.09 * k), l + w * m, t + h * (0.365 - 0.17 * k)); x.fill() } lines(x, l + w * 0.35, t + h * 0.18, w * 0.6, h * 0.2, h * 0.026, '#2c2825', seed); lines(x, l + w * 0.05, t + h * 0.43, w * 0.9, h * 0.34, h * 0.022, '#3a3530', seed + 1); fill(x, col, l + w * 0.05, t + h * 0.79, w * 0.9, h * 0.008); lines(x, l + w * 0.05, t + h * 0.82, w * 0.9, h * 0.13, h * 0.022, '#3a3530', seed + 2) }
/** Rating plate: ruled table with typed numbers and a bar code */
function rating(x: Ctx, w: number, h: number, seed: number, ground = '#c9c8c0') { const l = -w / 2, t = -h / 2, r = rng(seed); fill(x, ground, l, t, w, h); x.strokeStyle = '#3a3936'; x.lineWidth = h * 0.009; x.strokeRect(l + w * 0.02, t + h * 0.03, w * 0.96, h * 0.94); for (const q of [0.24, 0.42, 0.6, 0.78]) { x.beginPath(); x.moveTo(l + w * 0.02, t + h * q); x.lineTo(l + w * 0.98, t + h * q); x.stroke() } for (const q of [0.35, 0.68]) { x.beginPath(); x.moveTo(l + w * q, t + h * 0.24); x.lineTo(l + w * q, t + h * 0.78); x.stroke() } lines(x, l + w * 0.12, t + h * 0.08, w * 0.76, h * 0.12, h * 0.055, '#33312e', seed); for (let i = 0; i < 9; i++) { const a = l + w * [0.05, 0.38, 0.71][i % 3], b = t + h * (0.26 + 0.18 * Math.floor(i / 3)); lines(x, a, b, w * 0.18, h * 0.03, h * 0.028, '#4a4844', seed + i); word(x, String(Math.floor(100 + r() * 89900)), a, b + h * 0.105, h * 0.075, '#2b2a28', { align: 'left' }) } let u = l + w * 0.5; while (u < l + w * 0.94) { const q = w * (0.003 + 0.007 * r()); fill(x, '#2b2a28', u, t + h * 0.81, q, h * 0.12); u += q + w * (0.003 + 0.006 * r()) } }
/** What stays of a label that was pulled off: grey glue and a torn strip of paper */
function torn(x: Ctx, w: number, h: number, col: string, seed: number) { const r = rng(seed); x.globalAlpha = 0.35; fill(x, '#8d8371', -w / 2, -h / 2, w, h); x.globalAlpha = 1; x.fillStyle = col; x.beginPath(); x.moveTo(-w / 2, -h / 2); x.lineTo(w * 0.36, -h / 2); for (let i = 0; i <= 14; i++) x.lineTo(w * (0.36 - 0.86 * (i / 14)) + (r() - 0.5) * w * 0.07, -h * 0.5 + h * (0.42 + 0.4 * Math.sin(i * 0.23) * r() + 0.1 * r())); x.closePath(); x.fill(); x.save(); x.clip(); lines(x, -w * 0.45, -h * 0.42, w * 0.8, h * 0.7, h * 0.05, '#4d463c', seed); x.restore() }
/** Thin scratches, most of them light, all over an area */
function scratches(x: Ctx, w: number, h: number, n: number, seed: number, col = 'rgba(70,60,48,.35)') { const r = rng(seed); x.strokeStyle = col; for (let i = 0; i < n; i++) { const a = r() * w, b = r() * h, l = 8 + 70 * r() ** 3, q = r() * TAU; x.lineWidth = 0.35 + 0.8 * r() ** 2; x.globalAlpha = 0.3 + 0.6 * r(); x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + Math.cos(q) * l * 0.5 + 3 * r(), b + Math.sin(q) * l * 0.5, a + Math.cos(q) * l, b + Math.sin(q) * l + 3 * r()); x.stroke() } x.globalAlpha = 1 }

// ---- sheet metal ------------------------------------------------------------------------------------

const steps = (a: number, b: number, d: number, extra: number[] = []) => { const n = Math.max(1, Math.ceil((b - a) / d)), l = [...Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n), ...extra.filter((q) => q > a && q < b)].sort((p, q) => p - q); return l.filter((q, i) => !i || q - l[i - 1] > 1e-5) }
/** Surface over a grid of lines; `f` gives the point and its texture place. Seen from the side where u runs right and v runs up. */
function weave(us: number[], vs: number[], f: (u: number, v: number) => [V3, V2], flip = false): G {
  const n = us.length, pos: number[] = [], uv: number[] = [], idx: number[] = []
  vs.forEach((v, j) => us.forEach((u, i) => { const [p, t] = f(u, v); pos.push(...p); uv.push(...t); if (i && j) { const d = j * n + i, c = d - 1, b = d - n, a = b - 1; idx.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c])) } }))
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g
}
/** Put a ready-made shape on the sheet: `f` turns a point into metres on the cell */
const lay = (g: G, S: Sheet, cell: string, f: (x: number, y: number, z: number) => V2): G => { const p = g.attributes.position, t = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) t.set(S.uv(cell, ...f(p.getX(i), p.getY(i), p.getZ(i))), i * 2); g.setAttribute('uv', new THREE.BufferAttribute(t, 2)); return g }
interface Press { /** Depth of the returned edge */ deep?: number; /** Radius of the bend */ round?: number; /** Fields pressed out (+) or in (-): x0, y0, x1, y1, height, width of the slope, corner radius */ marks?: [number, number, number, number, number, number, number][]; /** How far the middle stands out */ bow?: number; /** x, y, size, depth */ dents?: [number, number, number, number][]; step?: number }
/** Pressed steel panel with its edges bent back, centred on x and y, face at z = 0 */
function press(w: number, h: number, uv: (x: number, y: number) => V2, o: Press = {}): G {
  const r = o.round ?? 0.0025, D = o.deep ?? 0.012, a = w / 2, b = h / 2, near = [0, 0.3, 0.7, 1.2].map((q) => q * r), M = o.marks ?? [], cut = (i: 0 | 1) => [...near.flatMap((q) => [-(i ? b : a) + q, (i ? b : a) - q]), ...M.flatMap((m) => [m[i], m[i + 2]].flatMap((q) => [-1, -0.5, 0, 0.5, 1].map((e) => q + e * m[5]))), ...(o.dents ?? []).flatMap((d) => [-1.5, -1, -0.6, -0.3, 0, 0.3, 0.6, 1, 1.5].map((e) => d[i] + e * d[2]))]
  const z = (x: number, y: number) => {
    const e = Math.min(a - Math.abs(x), b - Math.abs(y)); let q = e < r ? -(r - Math.sqrt(Math.max(0, r * r - (r - e) ** 2))) : 0
    q += (o.bow ?? 0) * (1 - (x / a) ** 2) * (1 - (y / b) ** 2)
    for (const [x0, y0, x1, y1, t, s, k] of M) { const dx = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + k, dy = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + k, d = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - k; q += t * ss(s, -s, d) }
    for (const [dx, dy, s, t] of o.dents ?? []) q -= t * Math.exp(-(((x - dx) / s) ** 2) - ((y - dy) / (s * 0.7)) ** 2)
    return q
  }
  const xs = steps(-a, a, o.step ?? 0.05, cut(0)), ys = steps(-b, b, o.step ?? 0.05, cut(1)), side = (l: number[], f: (t: number, q: number) => V3, turn: boolean) => weave(l, [0, 1], (t, q) => { const p = f(t, q); return [p, uv(p[0], p[1])] }, turn)
  return merge([weave(xs, ys, (x, y) => [[x, y, z(x, y)], uv(x, y)]), side(xs, (t, q) => [t, -b, q ? z(t, -b) : -D], false), side(xs, (t, q) => [t, b, q ? z(t, b) : -D], true), side(ys, (t, q) => [-a, t, q ? z(-a, t) : -D], true), side(ys, (t, q) => [a, t, q ? z(a, t) : -D], false)])
}
/** One louvre lanced out of a panel: a hood that opens downward, with the slot under it. Upper edge on the sheet. */
function louvre(w: number, h: number, d: number, uv: (x: number, y: number) => V2): { hood: G; slot: G } {
  const us = [-1, -0.97, -0.93, -0.88, -0.5, 0, 0.5, 0.88, 0.93, 0.97, 1].map((q) => (q * w) / 2), out = (x: number, t: number) => d * Math.sin(Math.min(1, t) * 1.45) * Math.sqrt(ss(1, 0.86, Math.abs((2 * x) / w)))
  return { hood: weave(us, [0, 0.25, 0.55, 0.8, 1].map((q) => -h / 2 + q * h), (x, y) => [[x, y, out(x, 0.5 - y / h)], uv(x, y)]), slot: weave(us, [0, 1], (x, q) => [[x, -h / 2 + 0.0005, q * out(x, 1) * 0.92], [x, q * 0.01]], false) }
}
/** Hex-head sheet metal screws at points on a face looking along +z */
const screws = (pts: V3[], r = 0.0042): G => merge(pts.flatMap((p, i) => [at(cyl(r * 1.5, r * 1.6, 0.0012, 14, 'z'), p[0], p[1], p[2] + 0.0006), at(cyl(r, r, 0.0036, 6, 'z'), p[0], p[1], p[2] + 0.0028, 0, 0, i * 1.3)]))
const UP = new THREE.Vector3(0, 1, 0)
/** Turn something that stands along y so that it runs along `d`, at `p` */
const along = (g: G, p: THREE.Vector3 | V3, d: THREE.Vector3): G => { const q = p instanceof THREE.Vector3 ? p : new THREE.Vector3(...p); return g.applyMatrix4(new THREE.Matrix4().compose(q, new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()), new THREE.Vector3(1, 1, 1))) }

/** Single-wall vent pipe: two-foot lengths pushed into one another and screwed, elbows of four gores. `skip`: metres at the start without a joint. */
export function flue(M: Pick<Metals, 'zinc' | 'steel'>, pts: V3[], r = 0.052, o: { bend?: number; skip?: number } = {}): Parts {
  const q = new Parts(), v = pts.map((p) => new THREE.Vector3(...p)), B = o.bend ?? r * 2.1, line: THREE.Vector3[] = [v[0]], gore: number[] = []
  for (let i = 1; i < v.length - 1; i++) {
    const a = v[i].clone().sub(v[i - 1]).normalize(), b = v[i + 1].clone().sub(v[i]).normalize(), w = a.angleTo(b); if (w < 0.12) { line.push(v[i]); continue }
    const n = b.clone().addScaledVector(a, -Math.cos(w)).divideScalar(Math.sin(w)), c = v[i].clone().addScaledVector(a, -B * Math.tan(w / 2)).addScaledVector(n, B), m = Math.max(2, Math.round(w / 0.4))
    for (let k = 0; k <= m; k++) { const t = (w * k) / m; gore.push(line.length); line.push(c.clone().addScaledVector(n, -B * Math.cos(t)).addScaledVector(a, B * Math.sin(t))) }
  }
  line.push(v[v.length - 1]); const e = new THREE.Vector3(1, 0, 0); let far = 0
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], d = b.clone().sub(a), L = d.length(); d.normalize(); e.addScaledVector(d, -e.dot(d)); if (e.lengthSq() < 0.01) e.set(d.y, d.z, d.x).addScaledVector(d, -(d.y * d.x + d.z * d.y + d.x * d.z)); e.normalize(); const f = d.clone().cross(e)
    const cutA = i > 1 ? d.clone().add(a.clone().sub(line[i - 2]).normalize()).normalize() : d, cutB = i < line.length - 1 ? d.clone().add(line[i + 1].clone().sub(b).normalize()).normalize() : d, base = far
    // every length keeps its own hard ends, so the elbow shows its folds
    const g = weave(Array.from({ length: 33 }, (_, k) => (k / 32) * TAU), [0, 1], (t, k) => { const u = e.clone().multiplyScalar(Math.cos(t) * r).addScaledVector(f, Math.sin(t) * r), m = k ? cutB : cutA, p = (k ? b : a).clone().add(u).addScaledVector(d, -u.dot(m) / d.dot(m)); return [p.toArray() as V3, [base + k * L, t * r]] })
    const N = g.attributes.normal; for (let k = 0; k < N.count; k++) { const t = ((k % 33) / 32) * TAU; N.setXYZ(k, e.x * Math.cos(t) + f.x * Math.sin(t), e.y * Math.cos(t) + f.y * Math.sin(t), e.z * Math.cos(t) + f.z * Math.sin(t)) }
    q.add(M.zinc, g); far += L
    if (L > 0.2) for (let t = (o.skip ?? 0.03) + 0.02, k = 0; t < L; t += 0.58, k++) { if (i > 1 && !k) t = 0.02; const p = a.clone().addScaledVector(d, t); q.add(M.zinc, along(cyl(r + 0.0014, r + 0.0022, 0.034, 32), p, d)); for (const w of [0.4, 2.5, 4.6]) { const u = e.clone().multiplyScalar(Math.cos(w)).addScaledVector(f, Math.sin(w)); q.add(M.steel, along(cyl(0.0034, 0.0042, 0.005, 6), p.clone().addScaledVector(u, r + 0.004), u)) } }
  }
  for (const i of gore) { const d = line[Math.min(i + 1, line.length - 1)].clone().sub(line[Math.max(0, i - 1)]).normalize(); q.add(M.zinc, along(lathe([[r - 0.001, -0.004], [r + 0.0022, -0.002], [r + 0.0026, 0], [r + 0.0022, 0.002], [r - 0.001, 0.004]], 32, 1.5), line[i], d)) }
  return q
}

// ---- water heater -----------------------------------------------------------------------------------

const WR = 0.254, WC = TAU * WR, W0 = 0.095, W1 = 1.45
/** Which way the front of the tank looks, and where the relief valve sits on it: straight to the east, over the pipe that comes down there */
const WTURN = 2.763, WRELIEF = P2 - WTURN
function heaterSheet(s: Stage): Sheet {
  const U = (a: number) => (a / TAU + 0.5) * WC, mm = (a: number) => U(a) * 1000, rel = U(WRELIEF), brown = '#6b4a3b'
  return painted(s, 'heater', 2140, 1520, 0.85, () => ({
    jacket: {
      at: [0, 0, WC * 1000, (W1 - W0) * 1000], base: '#d3cbb7', rough: 0.36,
      art: (x, w, h) => {
        scratches(x, w, h, 90, 3); const on = (a: number, y: number, deg: number, f: () => void) => spot(x, h, mm(a), (y - W0) * 1000, deg, f)
        on(-0.3, 1.31, -0.6, () => { fill(x, '#26231f', -62, -29, 124, 58); x.strokeStyle = '#a8905a'; x.lineWidth = 1.6; x.strokeRect(-58, -25, 116, 50); word(x, 'GAS WATER HEATER', 0, -9, 10.5, '#c9b27a', { bold: true, wide: 104 }); word(x, '40 GALLON  GLASS LINED', 0, 9, 6.4, '#b7a372', { wide: 98 }) })
        on(-0.72, 1.02, 2.6, () => energy(x, 132, 188, '262')); on(-0.13, 0.8, -1.1, () => warning(x, 118, 168, 'WARNING', '#b04a2a', 12)); on(-0.42, 0.6, 0.7, () => rating(x, 156, 92, 21))
        on(0.62, 0.95, 0.4, () => warning(x, 104, 150, 'DANGER', '#a8322b', 33)); on(-0.95, 0.74, -3.2, () => torn(x, 92, 62, '#d8893a', 5))
        // the plumber wrote down when he put it in
        on(-0.36, 1.17, -4, () => scrawl(x, '~ ~ 6-94', -62, 0, 19, 'rgba(40,42,52,.72)', 18))
      },
      age: (u, v, c) => {
        film(c, u, v, { foot: 0.32, yellow: 0.2, hands: [[U(0.06), 0.29, 0.17], [U(-0.5), 0.72, 0.2], [rel, 1.2, 0.12]] })
        // hot fumes that roll out of the burner door
        const a = u - U(0.02); c.to(SOOT, 0.62 * ss(0.17, 0, Math.abs(a) + 0.03 * cloud(u * 3, v * 3)) * ss(0.42, 0.17, v) * ss(0.16, 0.2, v) * (0.35 + 0.8 * cloud(u * 4, v * 2)), 0.85)
        // the relief valve has wept for years
        c.to(RUST, 0.75 * run(u, v, rel + 0.004, 1.2, 0.86, 0.017, 1), 0.85); c.to(LIME, 0.75 * run(u, v, rel - 0.012, 1.2, 0.42, 0.013, 2), 0.9); c.to(RUST, 0.5 * run(u, v, rel + 0.03, 1.18, 0.3, 0.008, 3), 0.85); c.to(CRUST, 0.75 * ss(0.036, 0.024, Math.hypot(u - rel, v - 1.235) + 0.012 * cloud(u * 9, v * 9)), 0.9)
        // rust that runs over the rim from the lid
        for (const [t, l, k, b] of [[-0.93, 0.3, 0.45, 0.009], [-0.88, 0.12, 0.5, 0.006], [-0.17, 0.62, 0.35, 0.007], [0.42, 0.17, 0.5, 0.01], [0.47, 0.42, 0.4, 0.006], [1.05, 0.3, 0.5, 0.009], [-1.7, 0.6, 0.6, 0.011], [2.2, 0.5, 0.6, 0.012]]) c.to(t > 0.3 ? RUST : TEA, k * 1.3 * run(u, v, U(t), 1.357, l, b, t * 7 + 9), 0.8)
        chipped(c, u, v, 0.95 * ss(0.085, 0, v) + 0.36 * ss(0.035, 0, 1.355 - v) + 0.3 * ss(0.05, 0.02, Math.hypot(u - U(-0.78), (v - 0.5) * 1.4)), 0.3); c.to([88, 76, 60], 0.7 * ss(0.012, 0.0, v) + 0.6 * ss(0.007, 0, 1.355 - v))
      },
    },
    lid: {
      at: [1608, 0, 522, 522], base: brown, rough: 0.5, art: (x) => spot(x, 522, 390, 120, 24, () => { fill(x, '#cfcabb', -34, -19, 68, 38); lines(x, -30, -14, 60, 28, 3.4, '#403a33', 4) }),
      age: (u, v, c) => { const x = u - 0.261, y = v - 0.261, r = Math.hypot(x, y); film(c, u, v); dusty(c, u, v, 0.86 * ss(0.05, 0.11, r)); c.to(DUST, 0.3 * ss(0.23, 0.25, r)); const n = cloud(u * 3 + 0.2, v * 3); c.to(RUST, ss(0.17, 0.075, r + 0.1 * (n - 0.4)), 0.95); c.to(CRUST, 0.8 * ss(0.12, 0.06, r + 0.06 * (n - 0.4)), 0.95); for (const [a, b] of [[0.09, 0.0], [-0.09, 0.0]]) { const px = a * Math.cos(-WTURN), py = -a * Math.sin(-WTURN) + b, d = Math.hypot(x - px, y + py) + 0.05 * (cloud(u * 5, v * 5) - 0.5); c.to(LIME, 0.75 * ss(0.062, 0.035, d), 0.95); c.to([92, 128, 112], 0.5 * ss(0.034, 0.022, d)) } },
    },
    rim: { at: [0, 1364, WC * 1000, 62], base: brown, rough: 0.42, art: (x, w, h) => scratches(x, w, h, 40, 9, 'rgba(190,170,150,.4)'), age: (u, v, c) => { film(c, u, v); c.to([150, 122, 104], 0.4 * ss(0.045, 0.056, v)); chipped(c, u, v, 0.35 + 0.45 * ss(0.014, 0, v) + 0.4 * ss(0.04, 0.05, v), 0.7); dusty(c, u, v, 0.45 * ss(0.03, 0.06, v)) } },
    foot: { at: [0, 1434, WC * 1000, 78], base: brown, rough: 0.5, art: (x, w, h) => scratches(x, w, h, 70, 11, 'rgba(190,170,150,.45)'), age: (u, v, c) => { film(c, u, v, { foot: 0.07 }); chipped(c, u, v, 0.55 + 0.5 * ss(0.05, 0, v), 0.15); dusty(c, u, v, 0.35 * ss(0.06, 0.07, v)) } },
    door: { at: [1608, 530, 360, 250], base: brown, rough: 0.45, art: (x, w, h) => { scratches(x, w, h, 45, 13, 'rgba(196,176,156,.5)'); spot(x, h, 92, 172, 0.8, () => { fill(x, '#d5d0c2', -44, -22, 88, 44); word(x, 'CAUTION', 0, -15, 8, '#8f2f26', { bold: true }); lines(x, -39, -8, 78, 28, 3, '#3a3530', 7) }) }, age: (u, v, c) => { film(c, u, v, { foot: 0.09, hands: [[0.18, 0.2, 0.09]] }); c.to(SOOT, 0.7 * ss(0.1, 0.02, Math.abs(u - 0.18) + 0.03 * cloud(u * 5, v * 5)) * ss(0.12, 0.2, v), 0.9); chipped(c, u, v, 0.3 + 0.6 * ss(0.03, 0, v) + 0.35 * ss(0.012, 0, Math.min(u, 0.36 - u, 0.25 - v)), 0.5) } },
    cast: { at: [1608, 790, 260, 170], base: '#a9a79f', rough: 0.55, art: (x, _w, h) => spot(x, h, 60, 60, 0, () => lines(x, -30, -12, 60, 24, 3.4, '#4a4844', 3)), age: (u, v, c) => { c.by(0.86 + 0.22 * cloud(u * 5, v * 5)); c.to(GRIME, 0.7 * ss(0.4, 0.75, cloud(u * 4 + 0.4, v * 4)), 0.8) } },
    flap: { at: [1608, 970, 100, 80], base: '#dcd3b9', rough: 0.75, art: (x, _w, h) => spot(x, h, 50, 40, 0, () => { fill(x, '#c98a35', -50, -40, 100, 22); word(x, 'SERVICE', 0, -29, 13, '#3a2c1c', { bold: true }); lines(x, -44, -12, 40, 48, 5, '#5a5042', 2); scrawl(x, '~ 6-97', 2, 2, 10, '#33405e', 6); scrawl(x, '~ ~', 2, 20, 10, '#33405e', 9) }), age: (u, v, c) => { c.by(0.9 + 0.14 * cloud(u * 6, v * 6)); c.to(TEA, 0.35 * cloud(u * 4, v * 3)); c.to(GRIME, 0.5 * ss(0.012, 0, Math.min(u, 0.1 - u, v, 0.08 - v)) * cloud(u * 9, v * 9)) } },
  }))
}
/**
 * Forty-gallon gas water heater, about 0.5 m across and 1.5 m high, standing on y = 0 in the axes of the room: hot and cold go up at x = +-0.09 from y = 1.5
 * (cold at -0.09), the vent from y = 1.62 in the middle, the relief pipe stands at x = 0.315 and the gas comes in at [0.045, 0.32, -0.312] along x.
 */
export function waterHeater(s: Stage, M: Metals): Parts {
  const S = heaterSheet(s), q = new Parts(), out = new Parts(), plain = s.mats.plain.bind(s.mats), U = (a: number) => (a / TAU + 0.5) * WC, wrap = (y0: number) => (x: number, y: number, z: number): V2 => [U(Math.atan2(x, z)), y - y0]
  // dents: angle, height, half width, half height, depth
  const DENT = [[-0.98, 0.52, 0.2, 0.075, 0.011], [-0.8, 0.44, 0.1, 0.03, 0.006], [-0.24, 0.24, 0.12, 0.05, 0.005], [0.5, 1.2, 0.2, 0.1, 0.007], [-1.35, 1.0, 0.24, 0.13, 0.005], [-0.55, 1.4, 0.09, 0.028, 0.0045], [2, 0.8, 0.3, 0.16, 0.01]]
  const skin = (a: number, y: number) => { let d = WR + 0.0011 * Math.sin(a * 3 + 1.3) * Math.sin(y * 4.1 + 0.6) + 0.0006 * Math.sin(a * 11 + y * 3); for (const [b, h, w, t, k] of DENT) d -= k * Math.exp(-(((a - b) / w) ** 2) - ((y - h) / t) ** 2); return d }
  q.add(S.mat, weave(steps(-Math.PI, Math.PI, 0.052), steps(W0, W1, 0.026, [0.5, 0.54, 1.39, 1.41]), (a, y) => { const d = skin(a, y); return [[d * Math.sin(a), y, d * Math.cos(a)], S.uv('jacket', U(a), y - W0)] }))
  // the lap where the jacket was closed, with its screws
  q.add(S.mat, weave([-1.62, -1.615, -1.56, -1.555], steps(W0, W1, 0.08), (a, y) => { const d = skin(a, y) + (a > -1.62 && a < -1.555 ? 0.0016 : -0.0005); return [[d * Math.sin(a), y, d * Math.cos(a)], S.uv('jacket', U(a), y - W0)] })); for (let i = 0; i < 8; i++) { const a = -1.587, d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)); q.add(M.steel, along(cyl(0.003, 0.0044, 0.004, 8), d.clone().multiplyScalar(WR + 0.003).setY(0.16 + i * 0.175), d)) }
  // pans at the top and at the foot, both with a rolled edge, pushed over the jacket and screwed
  const ring = (n: string, y0: number, p: V2[]) => lay(lathe(p, 72, 0.7), S, n, wrap(y0))
  q.add(S.mat, ring('rim', 1.44, [[WR - 0.003, 1.444], [WR + 0.004, 1.443], [WR + 0.0062, 1.4455], [WR + 0.005, 1.4485], [WR + 0.0034, 1.45], [WR + 0.0034, 1.484], [WR + 0.0008, 1.4925], [WR - 0.006, 1.4965], [WR - 0.0095, 1.4965]]), ring('foot', 0.028, [[WR - 0.05, 0.03], [WR - 0.004, 0.028], [WR + 0.0035, 0.032], [WR + 0.0042, 0.082], [WR + 0.0066, 0.0855], [WR + 0.0066, 0.0885], [WR + 0.004, 0.091], [WR - 0.003, 0.0905]]))
  q.add(S.mat, lay(lathe([[WR - 0.0085, 1.4965], [WR - 0.02, 1.4925], [WR - 0.05, 1.493], [0.13, 1.4962], [0.055, 1.4975], [0.0, 1.4975]], 64, 0.4), S, 'lid', (x, _y, z) => [0.261 + x, 0.261 - z]))
  for (let i = 0; i < 9; i++) { const a = -2.6 + i * 0.7, d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)); q.add(M.steel, along(cyl(0.0032, 0.0046, 0.0042, 8), d.clone().multiplyScalar(WR + 0.005).setY(1.466), d), along(cyl(0.0032, 0.0046, 0.0042, 8), d.clone().multiplyScalar(WR + 0.0055).setY(0.06), d)) }
  for (const a of [0.6, 2.7, 4.8]) q.add(M.iron, at(box(0.05, 0.03, 0.034, { bevel: 0.002 }), Math.sin(a) * 0.215, 0.015, Math.cos(a) * 0.215, 0, a))
  q.add(M.void, at(cyl(0.2, 0.2, 0.02, 32), 0, 0.04, 0))
  // burner door: a bent cover standing off the jacket, a slot to look at the pilot, a tab to lift it by
  const da = 0.62, dy0 = 0.036, dy1 = 0.272, dr = WR + 0.0155, D = (a: number, y: number): V2 => [0.18 + a * WR, y - dy0 + 0.007], face = (a: number, y: number) => dr + 0.0016 * Math.sin(a * 5) - 0.006 * ss(0.05, 0, da - Math.abs(a)) - 0.0035 * Math.exp(-(((a - 0.3) / 0.12) ** 2) - ((y - 0.09) / 0.04) ** 2), P = (a: number, y: number, r: number): V3 => [r * Math.sin(a), y, r * Math.cos(a)]
  const as = steps(-da, da, 0.05, [-da + 0.02, da - 0.02, -0.07, 0.07]), ys = steps(dy0, dy1, 0.03); q.add(S.mat, weave(as, ys, (a, y) => [P(a, y, face(a, y)), S.uv('door', ...D(a, y))]), weave(as, [0, 1], (a, t) => [P(a, dy1, WR + t * (face(a, dy1) - WR)), S.uv('door', ...D(a, dy1))], true), ...[-1, 1].map((k) => weave(ys, [0, 1], (y, t) => [P(k * da, y, WR + t * (face(k * da, y) - WR)), S.uv('door', ...D(k * da, y))], k < 0)))
  q.add(M.void, weave(steps(-0.075, 0.075, 0.03), [0.075, 0.2], (a, y) => [P(a, y, face(a, y) + 0.0004), [a, y]])); q.add(S.mat, lay(at(box(0.052, 0.0016, 0.02, { bevel: 0 }), 0, 0.206, dr + 0.009, 0.12), S, 'door', (x, y) => [0.18 + x, y - 0.03]), ...[-1, 1].map((k) => lay(at(box(0.006, 0.13, 0.0022, { bevel: 0.0005 }), k * 0.0225, 0.137, dr + 0.0012), S, 'door', (x, y) => [0.18 + x * 1.2, y - 0.03]))); q.add(M.steel, ...[-0.52, 0.52].flatMap((a) => [0.07, 0.235].map((y) => { const d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)); return along(cyl(0.003, 0.0044, 0.004, 8), d.clone().multiplyScalar(dr + 0.0005).setY(y), d) })))
  // gas valve: cast body, red dial with a pointer, cream cock and small red button on top, the three thin pipes to the burner
  const vy = 0.348, vz = WR + 0.058, body = (g: G) => lay(g, S, 'cast', (x, y, z) => [0.13 + x + (z - vz) * 0.4, 0.085 + y - vy]), cream = plain({ color: '#cfc6b0', rough: 0.45 }), red = plain({ color: '#8f2a22', rough: 0.42 })
  q.add(S.mat, body(at(softBox(0.098, 0.082, 0.072, 0.009), 0, vy, vz)), body(at(softBox(0.074, 0.036, 0.06, 0.008), 0.004, vy - 0.053, vz + 0.002)), body(at(cyl(0.026, 0.03, 0.05, 20, 'z', 0.002), 0, vy, WR + 0.012)), body(at(cyl(0.0225, 0.0235, 0.03, 8, 'x'), 0.058, vy - 0.026, vz - 0.004)), body(at(cyl(0.017, 0.019, 0.02, 20, 'y', 0.002), -0.024, vy + 0.046, vz)))
  const gear = (r: number, n: number, h: number) => extrude(Array.from({ length: n * 2 }, (_, i): V2 => { const a = (i / n) * Math.PI, k = i % 2 ? r : r * 0.93; return [Math.cos(a) * k, Math.sin(a) * k] }), h, { bevel: 0.0012 })
  q.add(red, at(gear(0.0335, 26, 0.017), 0, vy + 0.004, vz + 0.046), at(cyl(0.0075, 0.0085, 0.013, 16), 0.026, vy + 0.05, vz + 0.004)).add(cream, at(cyl(0.021, 0.0215, 0.0014, 28, 'z'), 0, vy + 0.004, vz + 0.0553), at(box(0.0034, 0.012, 0.0008, { bevel: 0 }), 0.012, vy + 0.029, vz + 0.0548, 0, 0, -0.42), at(gear(0.019, 14, 0.018), -0.024, vy + 0.064, vz, -P2)).add(plain({ color: '#2e2a26', rough: 0.6 }), ...[0, 1, 2, 3, 4, 5].map((i) => { const a = -2 + i * 0.62; return at(box(0.0022, 0.006, 0.0006, { bevel: 0 }), Math.sin(a) * 0.0165, vy + 0.004 + Math.cos(a) * 0.0165, vz + 0.0562, 0, 0, -a) }))
  q.add(M.steel, pipe([[-0.018, vy - 0.068, vz], [-0.018, vy - 0.092, vz + 0.004], [-0.012, 0.21, dr + 0.02], [-0.004, 0.18, dr - 0.006]], 0.0058, 0.02, 10), pipe([[0.022, vy - 0.066, vz + 0.01], [0.026, vy - 0.1, vz + 0.014], [0.017, 0.2, dr + 0.018], [0.01, 0.175, dr - 0.006]], 0.0032, 0.02, 8)).add(M.copper, tube([[0.006, vy - 0.068, vz + 0.016], [0.044, vy - 0.13, vz + 0.034], [0.05, 0.175, dr + 0.04], [0.02, 0.16, dr + 0.02], [0.012, 0.18, dr - 0.004]], 0.0019, { radial: 6, seg: 30 }))
  // drain cock beside the door
  { const a = -0.86, d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), p = (k: number, y = 0.15) => d.clone().multiplyScalar(WR + k).setY(y); q.add(M.brass, along(cyl(0.0125, 0.0125, 0.045, 14), p(0.022), d), along(cyl(0.017, 0.017, 0.02, 6), p(0.03), d), along(cyl(0.0105, 0.0135, 0.036, 14), p(0.046, 0.138), new THREE.Vector3(d.x * 0.6, -0.8, d.z * 0.6))).add(plain({ color: '#3a3c3b', rough: 0.6 }), along(gear(0.018, 8, 0.008).rotateX(P2), p(0.058, 0.158), new THREE.Vector3(d.x, 0.35, d.z))).add(plain({ color: '#d2cbb8', rough: 0.5 }), along(cyl(0.027, 0.028, 0.003, 24), p(0.0025), d)) }
  // service sticker that has let go on one side
  { const a0 = 0.27, L = S.uv; q.add(S.mat, weave(steps(0, 1, 0.12), steps(0, 1, 0.1), (i, j) => { const u = i * 0.1, lift = 0.026 * ss(0.35, 1, i) ** 1.6 * (0.6 + 0.4 * j) + 0.0008, a = a0 + (u - lift * 0.35) / WR; return [P(a, 1.12 + j * 0.08 + 0.004 * i - lift * 0.3, WR + lift), L('flap', u, j * 0.08)] })); const back = weave(steps(0, 1, 0.12), steps(0, 1, 0.1), (i, j) => { const u = i * 0.1, lift = 0.026 * ss(0.35, 1, i) ** 1.6 * (0.6 + 0.4 * j) + 0.0004, a = a0 + (u - lift * 0.35) / WR; return [P(a, 1.12 + j * 0.08 + 0.004 * i - lift * 0.3, WR + lift), L('flap', 0.094, 0.01 + j * 0.02)] }, true); q.add(S.mat, back) }
  out.put(q, [0, 0, 0], WTURN)
  // ---- from here on in the axes of the room
  // flue collar and draft hood on three legs
  out.add(plain({ color: '#5a3a28', rough: 0.95 }), at(lathe([[0.056, 0], [0.053, 0.004], [0.051, 0.024], [0.047, 0.024], [0.047, 0.0]], 36), 0, 1.496, 0)).add(M.void, at(cyl(0.047, 0.047, 0.002, 28), 0, 1.505, 0)).add(M.zinc, at(lathe([[0.085, 0.0], [0.0862, 0.0], [0.0868, 0.006], [0.082, 0.018], [0.066, 0.036], [0.0545, 0.05], [0.0525, 0.056], [0.0525, 0.086], [0.05, 0.086], [0.05, 0.052], [0.08, 0.016], [0.085, 0.0]], 44, 0.6), 0, 1.54, 0), ...[0.5, 2.6, 4.7].flatMap((a) => [at(box(0.015, 0.058, 0.0014, { bevel: 0 }), 0.0872 * Math.sin(a), 1.527, 0.0872 * Math.cos(a), 0, a), at(box(0.015, 0.0014, 0.02, { bevel: 0 }), 0.095 * Math.sin(a), 1.499, 0.095 * Math.cos(a), 0, a)]))
  // hot and cold: plastic collars, steel nipples, unions; a gate valve in the cold line that has bled green
  const green = plain({ color: '#6f8a78', rough: 0.9 })
  for (const k of [1, -1]) out.add(plain({ color: k > 0 ? '#7e3630' : '#4a6076', rough: 0.7 }), at(lathe([[0.0345, 0], [0.034, 0.0015], [0.028, 0.0045], [0.0145, 0.006]], 28), k * 0.09, 1.497, 0)).add(M.zinc, at(cyl(0.0135, 0.0135, 0.075, 16), k * 0.09, 1.532, 0)).add(M.brass, at(cyl(0.0205, 0.0205, 0.02, 6), k * 0.09, 1.576, 0), at(cyl(0.0225, 0.0225, 0.024, 6), k * 0.09, 1.6, 0, 0, 0.4), at(cyl(0.0165, 0.0175, 0.02, 16), k * 0.09, 1.622, 0)).add(green, at(cyl(0.0171, 0.0171, 0.005, 16), k * 0.09, 1.6335, 0))
  { const y = 1.84, z = -0.034; out.add(M.brass, at(cyl(0.0185, 0.0185, 0.018, 6), -0.09, y - 0.03, 0), at(cyl(0.0185, 0.0185, 0.018, 6), -0.09, y + 0.03, 0), at(cyl(0.0175, 0.0175, 0.05, 18), -0.09, y, 0), at(cyl(0.013, 0.017, 0.03, 14, 'z'), -0.09, y, z + 0.012), at(cyl(0.012, 0.012, 0.014, 6, 'z'), -0.09, y, z - 0.008), at(cyl(0.004, 0.004, 0.03, 8, 'z'), -0.09, y, z - 0.022)).add(green, at(cyl(0.0176, 0.018, 0.007, 16), -0.09, y - 0.0425, 0), at(cyl(0.0125, 0.0125, 0.003, 14, 'z'), -0.09, y, z - 0.001)).add(red, at(new THREE.TorusGeometry(0.0235, 0.0038, 8, 28) as G, -0.09, y, z - 0.034), at(cyl(0.0075, 0.0075, 0.007, 12, 'z'), -0.09, y, z - 0.034), ...[0, 1, 2].map((i) => at(box(0.045, 0.006, 0.0035, { bevel: 0.001 }), -0.09, y, z - 0.034, 0, 0, (i * Math.PI) / 3 + 0.2))) }
  // foam sleeve over the hot line, split and taped where it would not stay shut
  const foam = plain({ color: '#2b2c2d', rough: 0.95 }), tape = plain({ color: '#8b8d8c', rough: 0.5, metal: 0.3 }); out.add(foam, at(cyl(0.0215, 0.0215, 0.36, 18), 0.0905, 1.86, 0.001), at(cyl(0.0212, 0.0212, 0.275, 18), 0.0895, 2.185, -0.001)).add(M.void, at(box(0.0015, 0.36, 0.003, { bevel: 0 }), 0.109, 1.86, -0.0105, 0, 0.5), at(box(0.002, 0.275, 0.003, { bevel: 0 }), 0.1075, 2.185, -0.0105, 0, 0.6)).add(tape, at(cyl(0.0222, 0.0222, 0.045, 18), 0.0905, 1.735, 0.001), at(cyl(0.0221, 0.0221, 0.048, 18), 0.09, 2.03, 0, 0.03, 0, 0.02))
  // relief valve, its lever, a paper tag on a wire, and the pipe that ends a hand's width over the floor
  out.add(M.brass, at(cyl(0.0135, 0.0135, 0.05, 16, 'x'), 0.278, 1.33, 0), at(cyl(0.0185, 0.0185, 0.012, 6, 'x'), 0.288, 1.33, 0), at(cyl(0.0175, 0.022, 0.04, 16), 0.315, 1.338, 0), at(cyl(0.013, 0.0175, 0.024, 16), 0.315, 1.37, 0), at(cyl(0.022, 0.022, 0.018, 6), 0.315, 1.31, 0), at(cyl(0.0155, 0.0155, 0.014, 16), 0.315, 1.294, 0)).add(M.steel, at(box(0.056, 0.003, 0.012, { bevel: 0.0008 }), 0.33, 1.387, 0, 0, 0, -0.22), at(cyl(0.004, 0.004, 0.02, 8, 'z'), 0.313, 1.386, 0)).add(M.copper, pipe([[0.315, 1.3, 0], [0.3155, 0.8, 0.001], [0.314, 0.14, -0.001]], 0.0111, 0.03, 14)).add(green, at(cyl(0.0158, 0.0162, 0.006, 16), 0.315, 1.2865, 0), at(cyl(0.0114, 0.0116, 0.05, 14), 0.314, 0.167, -0.001)).add(M.steel, tube([[0.336, 1.384, 0.004], [0.345, 1.35, 0.012], [0.342, 1.318, 0.012]], 0.0006, { radial: 4, seg: 10 }))
  out.add(S.mat, lay(at(box(0.042, 0.072, 0.0006, { bevel: 0 }), 0, 0, 0), S, 'flap', (x, y) => [0.05 + x * 0.9, 0.034 + y * 0.8]).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(0.345, 1.283, 0.008), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 1.15, 0.12)), new THREE.Vector3(1, 1, 1))))
  return out
}

// ---- furnace ----------------------------------------------------------------------------------------

const FW = 0.57, FD = 0.72, FH = 1.45
const LOUVRES = [-0.138, 0.138].flatMap((x) => [...Array.from({ length: 10 }, (_, i) => [x, 1.345 - i * 0.0255]), ...[0, 1].map((i) => [x, 0.808 - i * 0.0255])]) as V2[]
function furnaceSheet(s: Stage): Sheet {
  const coat = '#b1a996', X = FW * 500
  return painted(s, 'furnace', 1890, 1600, 0.95, () => ({
    front: {
      at: [0, 0, FW * 1000, FH * 1000], base: coat, rough: 0.42,
      art: (x, w, h) => {
        scratches(x, w, h, 70, 5, 'rgba(84,76,64,.45)'); const on = (a: number, y: number, deg: number, f: () => void) => spot(x, h, X + a * 1000, y * 1000, deg, f)
        // dirt that collects under every louvre
        for (const [a, y] of LOUVRES) on(a, y - 0.0105, 0, () => { fill(x, 'rgba(24,21,18,.92)', -92, 0, 184, 3); fill(x, 'rgba(40,35,29,.45)', -88, 3, 176, 3.4) })
        on(0, 1.03, 0, () => { fill(x, '#2b2a28', -70, -17, 140, 34); x.strokeStyle = '#b8b2a2'; x.lineWidth = 1.4; x.strokeRect(-67, -14, 134, 28); word(x, 'GAS FURNACE', 0, 0, 14, '#cfc8b4', { bold: true, wide: 112 }) })
        on(-0.142, 0.915, 0.5, () => warning(x, 126, 104, 'FOR YOUR SAFETY', '#9c3a28', 41)); on(0.118, 0.905, -0.6, () => rating(x, 128, 84, 52, '#d4d0c2'))
        on(0.02, 0.47, 0.7, () => { warning(x, 176, 214, 'WARNING', '#aa3a2a', 61) }); on(0.185, 0.555, -5, () => energy(x, 92, 132, '78.0')); on(-0.182, 0.35, 0, () => torn(x, 78, 96, '#d9d4c4', 8))
        // the service man's sticker with his dates, one under the other
        on(-0.165, 0.565, 2.4, () => { fill(x, '#d9d9cf', -44, -58, 88, 116); fill(x, '#3f5a7e', -44, -58, 88, 24); word(x, 'HEATING  &  AIR', 0, -46, 9.4, '#e4e2d6', { bold: true, wide: 80 }); for (let i = 0; i < 5; i++) { fill(x, '#8a8a82', -40, -18 + i * 16, 80, 0.7); if (i < 4) scrawl(x, ['11-94 ~', '10-96 ~', '9-99 ~', '10-02 ~'][i], -38, -20 + i * 16, 10, 'rgba(36,44,84,.85)', 70 + i) } })
      },
      age: (u, v, c) => { film(c, u, v, { foot: 0.26, yellow: 0.16, hands: [[X / 1000, 0.7, 0.13], [X / 1000, 0.78, 0.12], [0.06, 1.38, 0.09], [0.51, 1.38, 0.08]] }); c.to(SOOT, 0.4 * ss(1.24, 1.42, v) * ss(0.35, 0.75, cloud(u * 2.4, v * 1.7)), 0.8); chipped(c, u, v, 0.62 * ss(0.07, 0, v) + 0.32 * ss(0.012, 0, Math.min(u, FW - u)) + 0.42 * ss(0.012, 0.002, Math.abs(v - 0.7275)), 0.9); c.to(GRIME, 0.75 * ss(0.012, 0.004, Math.abs(v - 0.7275)) + 0.5 * ss(0.012, 0, v)); for (const [a, t, l] of [[0.1, 1.33, 0.4], [0.44, 0.71, 0.5], [0.31, 0.3, 0.25]]) c.to(TEA, 0.6 * run(u, v, a, t, l, 0.008, a * 9), 0.75) },
    },
    side: {
      at: [580, 0, FD * 1000, FH * 1000], base: coat, rough: 0.42, art: (x, w, h) => { scratches(x, w, h, 90, 15, 'rgba(84,76,64,.45)'); spot(x, h, 345, 980, -2, () => { scrawl(x, '~ ~', -90, 0, 34, 'rgba(38,36,34,.8)', 27, 3.2); scrawl(x, '16x25x1', -84, 46, 34, 'rgba(38,36,34,.8)', 28, 3.2) }); for (const [a, b, r] of [[160, 976, 22], [120, 1290, 11], [580, 1290, 11], [110, 300, 40]]) { x.strokeStyle = 'rgba(48,42,35,.75)'; x.lineWidth = 1.6; x.beginPath(); x.arc(a, h - b, r, 0.25, 5.9); x.stroke() } },
      age: (u, v, c) => { film(c, u, v, { foot: 0.3, yellow: 0.14, hands: [[0.2, 1.2, 0.16]] }); chipped(c, u, v, 0.72 * ss(0.08, 0, v) + 0.35 * ss(0.012, 0, Math.min(u, FD - u)), 0.4); c.to(TEA, 0.6 * run(u, v, 0.12, 1.0, 0.7, 0.012, 4) + 0.5 * run(u, v, 0.41, 1.44, 0.9, 0.01, 5), 0.8); dusty(c, u, v, 0.22 * ss(1.38, 1.45, v)) },
    },
    top: { at: [1310, 0, FW * 1000, FD * 1000], base: coat, rough: 0.5, age: (u, v, c) => { film(c, u, v); dusty(c, u, v, 0.95); c.to(RUST, 0.8 * ss(0.12, 0.05, Math.hypot(u - 0.165, v - 0.075) + 0.05 * (cloud(u * 4, v * 4) - 0.4)), 0.95) } },
    coil: { at: [1310, 730, 440, 370], base: '#a9a8a2', rough: 0.45, art: (x, w, h) => { scratches(x, w, h, 40, 25); spot(x, h, 120, 280, 1.5, () => rating(x, 120, 76, 81)); spot(x, h, 325, 250, -1, () => warning(x, 84, 108, 'CAUTION', '#a8622a', 91)) }, age: (u, v, c) => { film(c, u, v, { hands: [[0.22, 0.05, 0.1]] }); chipped(c, u, v, 0.4 * ss(0.03, 0, v), 0.2); c.to(RUST, 0.7 * run(u, v, 0.08, 0.09, 0.09, 0.02, 7), 0.9) } },
    filter: { at: [1310, 1110, 40, 460], base: '#c9bfa6', rough: 0.85, art: (x, _w, h) => { x.save(); x.translate(20, h / 2); x.rotate(-P2); fill(x, '#5d7f93', -200, -20, 120, 40); word(x, '16x25x1', 40, 0, 22, '#4c5a62', { bold: true }); x.restore() }, age: (u, v, c) => { c.by(0.8 + 0.25 * cloud(u * 4, v * 4)); c.to(GRIME, 0.6 * cloud(u * 2, v * 6), 0.9) } },
  }))
}
/**
 * Upflow gas furnace, 0.57 wide, 0.72 deep, 1.45 high, on two concrete blocks: the steel stands from y = 0.045 to 1.495. Middle at the origin, doors toward +z.
 * The vent leaves the top at [-0.12, 1.5, 0.285]; on the +x side come gas (at y = 1.02, z = 0.2) and power (switch box at y = 1.25, z = 0.02).
 */
export function furnace(s: Stage, M: Metals): Parts {
  const S = furnaceSheet(s), q = new Parts(), Y = 0.045, a = FW / 2, b = FD / 2, front = (cy: number, cx = 0) => (x: number, y: number) => S.uv('front', a + cx + x, cy + y), plain = s.mats.plain.bind(s.mats)
  q.add(s.mats.surface('concrete', { color: '#b9b2a6' }), ...[-0.24, 0.25].map((z, i) => at(box(0.6, 0.045, 0.19, { bevel: 0.004, uv: [i, 0.3] }), 0.01 - i * 0.02, 0.0225, z, 0, i * 0.03 - 0.02)))
  // jacket: two bowed sides, the back, a dusty lid with a rim; the face is a frame of bent flanges, dark behind
  const wall = () => press(FD, FH, (x, y) => S.uv('side', b + x, FH / 2 + y), { deep: 0.02, round: 0.004, bow: 0.0035, marks: [[-0.3, -0.62, 0.3, -0.05, 0.0025, 0.008, 0.03], [-0.3, 0.03, 0.3, 0.64, 0.0025, 0.008, 0.03]], dents: [[0.2, -0.45, 0.05, 0.004]] })
  q.add(S.mat, at(wall(), a, Y + FH / 2, 0, 0, P2), at(wall(), -a, Y + FH / 2, 0, 0, -P2), at(press(FW - 0.006, FH, (x, y) => S.uv('side', b + x, FH / 2 + y), { bow: 0.003 }), 0, Y + FH / 2, -b, 0, Math.PI), at(press(FW, FD, (x, y) => S.uv('top', a + x, b + y), { deep: 0.01, round: 0.003, bow: -0.002 }), 0, Y + FH, 0, -P2))
  const flange = (w: number, h: number, x: number, y: number) => at(press(w, h, front(y, x), { deep: 0.03, round: 0.002, step: 0.2 }), x, Y + y, b); q.add(S.mat, flange(0.026, FH - 0.002, -a + 0.0125, FH / 2), flange(0.026, FH - 0.002, a - 0.0125, FH / 2), flange(FW - 0.05, 0.022, 0, FH - 0.011), flange(FW - 0.05, 0.026, 0, 0.7275), flange(FW - 0.05, 0.03, 0, 0.015)); q.add(M.void, at(box(FW - 0.02, FH - 0.03, 0.004, { bevel: 0 }), 0, Y + FH / 2, b - 0.02))
  // two lift-off doors that never sit quite straight
  const door = new Parts(), low = new Parts(), H = 0.688, W = 0.532, up = 1.084, dn = 0.366
  door.add(S.mat, press(W, H, front(up), { deep: 0.016, round: 0.0035, bow: 0.0028, marks: [[-0.245, 0.02, 0.245, 0.295, 0.0022, 0.006, 0.02], [-0.06, -H / 2 + 0.012, 0.06, -H / 2 + 0.04, -0.011, 0.005, 0.012]], dents: [[0.17, -0.12, 0.035, 0.0035]] }))
  low.add(S.mat, press(W, H, front(dn), { deep: 0.016, round: 0.0035, bow: 0.0045, marks: [[-0.24, -0.31, 0.24, 0.27, 0.0026, 0.007, 0.025], [-0.06, H / 2 - 0.04, 0.06, H / 2 - 0.012, -0.011, 0.005, 0.012]], dents: [[-0.1, -0.2, 0.07, 0.008], [0.19, -0.26, 0.03, 0.004]] }))
  for (const [x, y] of LOUVRES) { const l = louvre(0.186, 0.02, 0.0085, (u, v) => S.uv('front', a + x + u, y + v)), z = 0.0012 + (y > 1 ? 0.0038 : 0.0004); door.add(S.mat, at(l.hood, x, y - up, z)).add(M.void, at(l.slot, x, y - up, z)) }
  door.add(M.steel, screws([[-0.252, 0.33, 0], [0.252, 0.33, 0], [-0.063, 1.03 - up, 0.0025], [0.063, 1.03 - up, 0.0025]], 0.0036)).add(M.black, at(cyl(0.011, 0.012, 0.004, 20, 'z'), 0.0, 0.905 - up, 0.004)).add(M.steel, at(cyl(0.0145, 0.0145, 0.002, 20, 'z'), 0, 0.905 - up, 0.0035)); low.add(M.black, ...[-0.225, 0.225].flatMap((x) => [at(cyl(0.0115, 0.0125, 0.009, 18, 'z', 0.0015), x, 0.316, 0.0045), at(box(0.019, 0.004, 0.004, { bevel: 0.001 }), x, 0.316, 0.0105, 0, 0, x * 5)]))
  const lean = (p: Parts, x: number, y: number, z: number, r: number, t: number) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, Y + y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(t, 0, r)), new THREE.Vector3(1, 1, 1)); p.m.forEach((g, k) => q.add(k, ...g.map((e) => e.applyMatrix4(m)))) }
  lean(door, 0.001, up, b + 0.013, 0.0016, 0.003); lean(low, -0.0015, dn - 0.002, b + 0.0125, -0.0028, -0.004)
  // vent collar on the lid, power: a steel box with an ivory switch and its armoured whip, the thermostat cable
  q.add(M.zinc, at(lathe([[0.07, 0], [0.07, 0.0015], [0.0545, 0.003], [0.0545, 0.04]], 36), -0.12, Y + FH, b - 0.075)).add(M.steel, at(screws([[-0.062, 0, 0], [0.062, 0, 0]], 0.003), -0.12, Y + FH + 0.0015, b - 0.075, -P2))
  q.add(M.zinc, at(box(0.044, 0.105, 0.058, { bevel: 0.002 }), a + 0.026, 1.25, 0.02), at(box(0.003, 0.112, 0.066, { bevel: 0.0008 }), a + 0.0495, 1.25, 0.02)).add(plain({ color: '#c8bfa4', rough: 0.4 }), at(box(0.012, 0.012, 0.0055, { bevel: 0.001 }), a + 0.055, 1.253, 0.02, 0, 0, 0.5)).add(M.steel, at(screws([[-0.0, 0.04, 0], [0, -0.04, 0]], 0.0026), a + 0.0505, 1.25, 0.02, 0, P2)).add(plain({ color: '#9b9c98', rough: 0.45, metal: 0.4 }), tube([[a + 0.026, 1.2, 0.02], [a + 0.028, 1.13, 0.03], [a + 0.03, 1.07, 0.09], [a + 0.012, 1.1, 0.15], [a - 0.01, 1.115, 0.16]], 0.0082, { radial: 10, seg: 26 }), at(cyl(0.0125, 0.0125, 0.012, 12), a + 0.026, 1.192, 0.02), at(cyl(0.0135, 0.0135, 0.01, 12, 'x'), a + 0.006, 1.114, 0.158)).add(plain({ color: '#6e4a34', rough: 0.6 }), tube([[a + 0.004, 1.3, 0.2], [a + 0.012, 1.4, 0.19], [a + 0.006, 1.52, 0.17], [a + 0.008, 2.0, 0.16], [a + 0.004, 2.46, 0.15]], 0.0028, { radial: 6, seg: 40 }))
  // where the gas goes in: grommet in the side
  q.add(M.black, at(cyl(0.022, 0.024, 0.009, 20, 'x'), a + 0.004, 1.02, 0.2)); return q
}
/** Filter rack between the furnace and the return drop: the edge of a cardboard filter looks out of its slot. 0.03 wide, front at +z. */
export function filterRack(s: Stage, M: Metals): Parts { const S = furnaceSheet(s); return new Parts().add(M.zinc, at(box(0.034, 0.5, 0.52, { bevel: 0.001 }), 0, 0, -0.01), ...[-1, 1].map((k) => at(box(0.003, 0.5, 0.03, { bevel: 0 }), k * 0.0155, 0, 0.262))).add(S.mat, lay(at(box(0.024, 0.455, 0.004, { bevel: 0 }), 0.001, -0.012, 0.262, 0, 0.05), S, 'filter', (x, y) => [0.02 + x * 1.5, 0.242 + y])) }
/** Access cover of the cooling coil, 0.42 x 0.34, screwed to the front of the plenum: the sleeved suction line, the liquid line and the drain come out of it. Face toward +z. */
export function coilCover(s: Stage, M: Metals): Parts {
  const S = furnaceSheet(s), dark = s.mats.plain({ color: '#26282a', rough: 0.95 })
  return new Parts().add(S.mat, press(0.42, 0.34, (x, y) => S.uv('coil', 0.22 + x, 0.185 + y), { deep: 0.008, round: 0.002, bow: 0.003, marks: [[-0.19, -0.15, 0.19, 0.15, 0.002, 0.005, 0.012]] })).add(M.steel, screws([-0.2, 0, 0.2].flatMap((x) => [-0.158, 0.158].map((y): V3 => [x, y, 0])))).add(dark, at(cyl(0.026, 0.026, 0.006, 24, 'z'), 0.152, 0.075, 0.004)).add(M.copper, at(cyl(0.0085, 0.0085, 0.01, 12, 'z'), 0.152, -0.01, 0.006)).add(M.pvc, at(cyl(0.0185, 0.0185, 0.03, 18, 'z', 0.001), 0.15, -0.115, 0.014))
}

// ---- breaker panel ----------------------------------------------------------------------------------

function breakerSheet(s: Stage): Sheet {
  const grey = '#7c8284'
  return painted(s, 'breaker', 620, 800, 1.7, () => ({
    cover: { at: [0, 0, 364, 784], base: grey, rough: 0.4, art: (x, w, h) => { scratches(x, w, h, 50, 7, 'rgba(196,198,194,.4)'); spot(x, h, 178, 486, -1.2, () => { fill(x, '#d8d4c6', -34, -19, 68, 38); lines(x, -30, -15, 60, 30, 3.2, '#3c3a36', 5) }); spot(x, h, 150, 600, 0.8, () => { fill(x, '#d9d5c7', -42, -9, 84, 18); scrawl(x, '~ 6-94', -36, 6, 12, '#2c3040', 14) }); spot(x, h, 182, 262, 0.6, () => warning(x, 70, 48, 'DANGER', '#a83a2c', 17)); spot(x, h, 182, 62, 0, () => { fill(x, '#a9aaa4', -36, -10, 72, 20); lines(x, -32, -7, 64, 14, 2.6, '#3c3a36', 9) }) }, age: (u, v, c) => { film(c, u, v, { yellow: 0.1, hands: [[0.29, 0.4, 0.1], [0.27, 0.6, 0.07]] }); c.to([172, 174, 170], 0.14 * ss(0.5, 0.95, cloud(u * 3, v * 3 + 0.4)), 0.6); chipped(c, u, v, 0.34 * ss(0.01, 0, Math.min(u, 0.364 - u, v, 0.784 - v)), 0.6); dusty(c, u, v, 0.35 * ss(0.77, 0.784, v)) } },
    can: { at: [372, 0, 110, 784], base: '#767c7e', rough: 0.42, art: (x, _w, h) => { for (let i = 0; i < 7; i++) { x.strokeStyle = 'rgba(40,42,42,.8)'; x.lineWidth = 1; x.beginPath(); x.arc(55, h - 60 - i * 110, i % 3 ? 11 : 17, 0.2, 5.9); x.stroke() } }, age: (u, v, c) => { film(c, u, v); dusty(c, u, v, 0.6 * ss(0.74, 0.784, v)) } },
    note: { at: [490, 0, 120, 90], base: '#d9d3bd', rough: 0.8, art: (x, w) => { for (let i = 0; i < 6; i++) { fill(x, 'rgba(110,130,150,.6)', 0, 20 + i * 12, w, 0.6); scrawl(x, `${i + 1}${i * 2 + 1 > 9 ? 0 : i + 2}  ~${i % 2 ? ' ~' : ''}${i % 3 ? '' : ' ~'}`.replace(/[78]/g, '9'), 8, 19 + i * 12, 9, '#2f3548', 40 + i) } fill(x, 'rgba(210,205,185,.7)', w / 2 - 16, 0, 32, 12) }, age: (u, v, c) => { c.to(TEA, 0.3 * cloud(u * 4, v * 4)); c.by(0.9 + 0.12 * cloud(u * 8, v * 8)) } },
  }))
}
/** Load centre with its door shut, 0.36 x 0.78, back at z = -0.05. Middle at the origin. `cables`: x of the clamps on its top. */
export function breakerPanel(s: Stage, M: Metals, cables: number[]): Parts {
  const S = breakerSheet(s), q = new Parts(), can = (w: number, u: number) => (x: number, y: number): V2 => S.uv('can', u + x * w, 0.392 + y)
  q.add(S.mat, at(press(0.096, 0.76, can(1, 0.055), { deep: 0.01, round: 0.002, step: 0.2 }), 0.171, 0, -0.002, 0, P2), at(press(0.096, 0.76, can(1, 0.055), { deep: 0.01, round: 0.002, step: 0.2 }), -0.171, 0, -0.002, 0, -P2), at(press(0.342, 0.096, (x, y) => S.uv('can', 0.055 + y, 0.77 + x * 0.05), { deep: 0.01, round: 0.002, step: 0.2 }), 0, 0.38, -0.002, -P2), at(press(0.342, 0.096, (x, y) => S.uv('can', 0.055 + y, 0.03 + x * 0.05), { deep: 0.01, round: 0.002, step: 0.2 }), 0, -0.38, -0.002, P2))
  // cover pressed in two steps round the door, door set in with a thin gap, latch and hinge knuckles, one screw missing
  const uv = (x: number, y: number) => S.uv('cover', 0.182 + x, 0.392 + y), dy = -0.015
  q.add(S.mat, at(press(0.364, 0.784, uv, { deep: 0.009, round: 0.003, bow: 0.0015, marks: [[-0.158, -0.33, 0.158, 0.33, 0.0045, 0.004, 0.014], [-0.129, -0.268 + dy, 0.129, 0.268 + dy, -0.0032, 0.0025, 0.008]] }), 0, 0, 0.05)).add(M.void, at(box(0.2525, 0.5305, 0.001, { bevel: 0 }), 0, dy, 0.0524)).add(S.mat, at(press(0.248, 0.526, (x, y) => uv(x, y + dy), { deep: 0.0036, round: 0.0016, bow: 0.0012, marks: [[-0.105, -0.244, 0.105, 0.244, 0.0012, 0.003, 0.01], [0.092, -0.02, 0.114, 0.022, -0.0018, 0.0015, 0.003]] }), 0.0004, dy, 0.0562, 0, 0, 0.0016))
  q.add(M.black, at(box(0.013, 0.026, 0.005, { bevel: 0.0014 }), 0.103, dy + 0.002, 0.0572)).add(M.steel, ...[-0.18, 0.18].map((y) => at(cyl(0.0032, 0.0032, 0.034, 10), -0.1262, dy + y, 0.0562)), screws([[-0.17, 0.36, 0.05], [0.17, 0.36, 0.05], [-0.17, -0.36, 0.05], [0.17, 0, 0.05], [-0.17, 0.0, 0.05]], 0.0045)).add(M.void, at(cyl(0.0034, 0.0034, 0.001, 12, 'z'), 0.17, -0.36, 0.0504))
  // two-screw clamps, lock nuts, and one knockout nobody closed again
  for (const x of cables) q.add(M.zinc, at(cyl(0.0135, 0.0135, 0.004, 8), x, 0.383, -0.01), at(cyl(0.0105, 0.0105, 0.02, 14), x, 0.392, -0.01), at(box(0.02, 0.01, 0.012, { bevel: 0.001 }), x, 0.401, -0.004)).add(M.steel, at(cyl(0.0022, 0.0022, 0.014, 6, 'z'), x - 0.006, 0.401, 0.004), at(cyl(0.0022, 0.0022, 0.014, 6, 'z'), x + 0.006, 0.401, 0.004)); q.add(M.void, at(cyl(0.011, 0.011, 0.0008, 18), 0.135, 0.3808, -0.015))
  // the list of circuits somebody pinned beside it
  q.add(S.mat, weave([0, 0.3, 0.6, 0.85, 1], [0, 0.4, 0.8, 1], (i, j) => [[0.232 + i * 0.12, 0.06 + j * 0.09, -0.0508 + 0.012 * ss(0.5, 1, i) * (1 - j * 0.7)], S.uv('note', i * 0.12, j * 0.09)])).add(M.brass, at(cyl(0.004, 0.0045, 0.003, 12, 'z'), 0.292, 0.141, -0.0495)); return q
}

// ---- dehumidifier -----------------------------------------------------------------------------------

function dryerSheet(s: Stage): Sheet {
  const old = '#d0c4a4'
  return painted(s, 'dryer', 1170, 880, 1.6, () => ({
    front: {
      at: [0, 0, 380, 610], base: old, rough: 0.42,
      art: (x, w, h) => {
        fill(x, '#d3cab2', 0, h - 224, w, 224); scratches(x, w, h, 40, 31, 'rgba(110,94,64,.4)'); const on = (a: number, y: number, deg: number, f: () => void) => spot(x, h, a, y, deg, f)
        on(190, 548, 0, () => { fill(x, '#3a332b', -152, -27, 304, 54); x.strokeStyle = '#b9a676'; x.lineWidth = 1; x.strokeRect(-148, -23, 296, 46); word(x, 'DEHUMIDIFIER', -138, -9, 12, '#cdbd92', { bold: true, align: 'left', wide: 104 }); word(x, '40 PINT  AUTOMATIC', -138, 8, 6.4, '#b5a67f', { align: 'left' }); for (const [cx, t] of [[46, 'HUMIDITY'], [112, 'FAN']] as [number, string][]) { word(x, t, cx, -18.5, 5.2, '#cdbd92'); for (let i = 0; i < 11; i++) { const a = -2.3 + i * 0.46; x.strokeStyle = '#cdbd92'; x.lineWidth = i % 5 ? 0.7 : 1.3; x.beginPath(); x.moveTo(cx + Math.sin(a) * 18.5, 3 - Math.cos(a) * 18.5); x.lineTo(cx + Math.sin(a) * 21.5, 3 - Math.cos(a) * 21.5); x.stroke() } } word(x, 'FULL', 2, 13, 5, '#cdbd92') })
        on(70, 170, -1.5, () => { fill(x, '#dcd8ca', -38, -20, 76, 40); fill(x, '#a8462f', -38, -20, 76, 9); lines(x, -34, -8, 68, 25, 3, '#4a4438', 6) })
      },
      age: (u, v, c) => { const h = v; film(c, u, v, { yellow: h > 0.224 ? 0.34 : 0.16, foot: 0.1, hands: [[0.19, 0.2, 0.09], [0.24, 0.52, 0.06], [0.33, 0.3, 0.06]] }); c.to([150, 112, 56], 0.2 * ss(0.3, 0.6, v) * cloud(u * 1.5, v * 1.5)); c.to(GRIME, 0.2 * ss(0.23, 0.245, v) * ss(0.485, 0.47, v) * (0.3 + cloud(u * 5, v * 3)), 0.8); c.to(GRIME, 0.75 * ss(0.006, 0.0, Math.abs(v - 0.226)) + 0.6 * ss(0.004, 0, Math.abs(v - 0.488))); for (const [a, t, l] of [[0.06, 0.225, 0.14], [0.3, 0.225, 0.2], [0.22, 0.1, 0.09]]) c.to(TEA, 0.7 * run(u, v, a, t, l, 0.007, a * 11), 0.7); dusty(c, u, v, 0.5 * ss(0.588, 0.6, v)) },
    },
    top: { at: [390, 0, 380, 310], base: '#c6bda6', rough: 0.45, art: (x, w, h) => { scratches(x, w, h, 26, 37); spot(x, h, 250, 120, 0, () => { x.strokeStyle = 'rgba(96,78,52,.55)'; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 44, 0.4, 5.7); x.stroke() }) }, age: (u, v, c) => { film(c, u, v, { yellow: 0.3 }); const d = Math.hypot(u - 0.25, v - 0.12); dusty(c, u, v, 0.92 * (0.35 + 0.65 * ss(0.036, 0.046, d)) * (1 - 0.6 * ss(0.55, 0.78, cloud(u * 1.3 + 0.1, v * 2.1)))) } },
    side: { at: [390, 318, 310, 556], base: '#c6bda6', rough: 0.42, art: (x, w, h) => scratches(x, w, h, 46, 43), age: (u, v, c) => { film(c, u, v, { foot: 0.16, yellow: 0.26, hands: [[0.16, 0.43, 0.1]] }); chipped(c, u, v, 0.66 * ss(0.05, 0, v) + 0.25 * ss(0.01, 0, Math.min(u, 0.31 - u)), 0.35); c.to(TEA, 0.5 * run(u, v, 0.22, 0.4, 0.36, 0.01, 5), 0.8); dusty(c, u, v, 0.4 * ss(0.52, 0.556, v)) } },
    lint: { at: [780, 0, 340, 260], base: '#3a3833', rough: 0.95, art: (x, w, h) => { x.strokeStyle = 'rgba(12,12,11,.8)'; x.lineWidth = 1; for (let i = 0; i < w; i += 5) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke() } for (let i = 0; i < h; i += 5) { x.beginPath(); x.moveTo(0, i); x.lineTo(w, i); x.stroke() } }, age: (u, v, c) => c.to([116, 110, 99], 0.75 * ss(0.35, 0.8, cloud(u * 2.6, v * 2.6)) * (0.5 + 0.6 * cloud(u * 20, v * 20)), 1) },
  }))
}
/**
 * Portable dehumidifier, 0.38 x 0.6 x 0.32, on castors, controls and grille toward +z. The hose leaves the back at [0, 0.12, -0.16].
 */
export function dehumidifier(s: Stage, M: Metals): Parts {
  const S = dryerSheet(s), q = new Parts(), y0 = 0.042, H = 0.558, w = 0.187, zb = -0.158, zf = 0.128, R = 0.018, f = (x: number, y: number) => S.uv('front', 0.19 + x, y - y0 + 0.022), plain = s.mats.plain.bind(s.mats)
  // steel wrapper bent over the corners: left, right and top each up to the middle of the bend
  const zs = steps(zb, zf, 0.05), arc = [0, 0.2, 0.4, 0.6, 0.785], top = y0 + H, bulge = (y: number, z: number) => 0.0022 * Math.sin(((y - y0) / H) * Math.PI) * Math.sin(((z - zb) / (zf - zb)) * Math.PI)
  for (const k of [1, -1]) { const l = [...steps(0, H - R, 0.05).map((t) => [t, -1]), ...arc.slice(1).map((e) => [H - R, e])]; q.add(S.mat, weave(zs, l.map((_, i) => i), (z, i) => { const [t, e] = l[i], y = y0 + t + (e < 0 ? 0 : R * Math.sin(e)), x = e < 0 ? w + bulge(y, z) - (Math.abs(z + 0.02) < 0.06 && t > 0.1 && t < 0.2 ? 0.002 : 0) : w - R + R * Math.cos(e); return [[k * x, y, z], S.uv('side', z - zb + 0.01, y - y0)] }, k > 0)) }
  const xs = [...[...arc].reverse().map((e) => [-1, e]), ...steps(-w + R, w - R, 0.05).slice(1, -1).map((x) => [0, x]), ...arc.map((e) => [1, e])]; q.add(S.mat, weave(xs.map((_, i) => i), zs, (i, z) => { const [k, e] = xs[i], x = k ? k * (w - R + R * Math.sin(e)) : e, y = k ? top - R + R * Math.cos(e) : top - 0.0012 * (1 - (e / w) ** 2); return [[x, y, z], S.uv('top', 0.19 + x, zf - z + 0.012)] }, true))
  // moulded front: one frame with the grille opening, the control strip above, the bucket below in its own gap
  const rr = (x0: number, a0: number, x1: number, a1: number, r: number): V2[] => ([[x1 - r, a0 + r, -P2], [x1 - r, a1 - r, 0], [x0 + r, a1 - r, P2], [x0 + r, a0 + r, Math.PI]] as V3[]).flatMap(([cx, cy, t]) => [0, 0.25, 0.5, 0.75, 1].map((e): V2 => [cx + r * Math.cos(t + e * P2), cy + r * Math.sin(t + e * P2)]))
  const G0 = 0.268, G1 = 0.505, gx = 0.158, frame = extrude(rr(-w - 0.002, 0.246, w + 0.002, top + 0.002, 0.018), 0.034, { bevel: 0.0035, holes: [rr(-gx, G0, gx, G1, 0.006).reverse()] }); q.add(S.mat, lay(at(frame, 0, 0, zf + 0.015), S, 'front', (x, y) => [0.19 + x, y - 0.02]))
  q.add(S.mat, at(weave([-gx, gx], [G0, G1], (x, y) => [[x, y, 0], S.uv('lint', 0.17 + x, y - G0 + 0.01)]), 0, 0, zf + 0.002)); const r = rng(8)
  for (let i = 0; i < 19; i++) { const y = G0 + 0.0068 + i * 0.0124; if (i === 12) continue; q.add(S.mat, lay(at(box(gx * 2, 0.0034, 0.0115, { bevel: 0.0008 }), 0, y + (r() - 0.5) * 0.0006, zf + 0.0255, 0.5 + (r() - 0.5) * 0.05, 0, (r() - 0.5) * 0.003), S, 'front', (x, b) => [0.19 + x, b - 0.02])) }
  // one slat came out years ago: half of it still sits in its slot
  q.add(S.mat, lay(at(box(0.12, 0.0034, 0.0115, { bevel: 0.0008 }), -0.098, G0 + 0.0068 + 12 * 0.0124, zf + 0.0255, 0.5, 0, -0.012), S, 'front', (x, b) => [0.19 + x, b - 0.02]), ...[-0.053, 0.053].map((x) => lay(at(box(0.0045, G1 - G0, 0.009, { bevel: 0.0008 }), x, (G0 + G1) / 2, zf + 0.0125), S, 'front', (a, b) => [0.19 + a, b - 0.02])))
  const F = zf + 0.0325, ch = 0.568, skirt = plain({ color: '#1f1d1a', rough: 0.45 }), pin = plain({ color: '#cbbf9c', rough: 0.5 })
  for (const [x, t] of [[0.046, 0.7], [0.112, -1.1]]) q.add(skirt, at(cyl(0.0155, 0.017, 0.004, 28, 'z'), x, ch - 0.0245 + 0.0215, F + 0.002), at(cyl(0.0125, 0.0135, 0.015, 28, 'z', 0.0012), x, ch - 0.003, F + 0.0105), at(box(0.0055, 0.026, 0.017, { bevel: 0.0012 }), x, ch - 0.003, F + 0.0115, 0, 0, t)).add(pin, at(box(0.0014, 0.0085, 0.0006, { bevel: 0 }), x - Math.sin(t) * 0.0085, ch - 0.003 + Math.cos(t) * 0.0085, F + 0.0203, 0, 0, t)); q.add(plain({ color: '#7a1f18', rough: 0.25 }), at(cyl(0.0035, 0.004, 0.003, 14, 'z'), 0.002, ch + 0.002, F + 0.0015))
  // bucket: pulled out a finger's width on one side, a grip pressed in, a smoked window for the level
  q.add(M.void, at(box(w * 2 - 0.006, 0.206, 0.004, { bevel: 0 }), 0, 0.145, zf)); q.add(S.mat, at(press(w * 2 - 0.002, 0.196, (x, y) => f(x, y + 0.1445), { deep: 0.028, round: 0.006, bow: 0.002, step: 0.03, marks: [[-0.075, 0.052, 0.075, 0.082, -0.014, 0.004, 0.012], [0.118, -0.07, 0.14, 0.05, -0.0016, 0.0016, 0.004]] }), 0.001, 0.1435, F + 0.002, 0.006, 0.014, 0)); const win = plain({ color: '#3b382f', rough: 0.14 }); q.add(win, at(box(0.0185, 0.116, 0.0016, { bevel: 0.0004 }), 0.13, 0.1335, F + 0.0007, 0.006, 0.014, 0)).add(pin, ...[0, 1, 2, 3].map((i) => at(box(i % 3 ? 0.005 : 0.008, 0.0009, 0.0005, { bevel: 0 }), 0.1255, 0.09 + i * 0.03, F + 0.0019, 0.006, 0.014, 0)))
  // back: guard over the fan, base pan, castors that stand every way
  q.add(M.void, at(box(w * 2 - 0.004, H - 0.01, 0.003, { bevel: 0 }), 0, y0 + H / 2, zb + 0.004)); for (let i = 0; i < 16; i++) q.add(skirt, at(box(w * 2 - 0.03, 0.004, 0.006, { bevel: 0.001 }), 0, 0.26 + i * 0.019, zb)); q.add(skirt, at(box(w * 2 - 0.01, 0.012, 0.28, { bevel: 0.002 }), 0, y0 - 0.002, -0.015))
  for (const [x, z, t] of [[0.15, 0.115, 0.4], [-0.15, 0.115, -0.9], [0.15, -0.125, 1.3], [-0.15, -0.125, 0.1]]) { const c = new Parts().add(skirt, ...[-1, 1].map((k) => at(cyl(0.0165, 0.0165, 0.009, 20, 'x', 0.0015), k * 0.0085, 0.0165, -0.009))).add(M.steel, at(cyl(0.004, 0.004, 0.02, 8), 0, 0.032, 0), at(box(0.007, 0.012, 0.022, { bevel: 0.002 }), 0, 0.026, -0.004)); q.put(c, [x, 0, z], t) }
  return q
}
export { cloud, Coat, painted, run, dusty, film, spot, fill, word, lines, scrawl, scratches, steps, weave, lay, press, ss, type Cell, type Sheet }
