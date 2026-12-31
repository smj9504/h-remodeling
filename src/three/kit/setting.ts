import * as THREE from 'three'
import type { FieldItem, Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, extrude, lathe, merge, metricUV, rng, softBox, tube, type V3 } from './geo'
import { field2 } from './basement'
import { letters, prints, walk, type Mark } from './cellar'
import { openBox } from './install'
import { decal, print } from './paintgear'
import type { V2 } from './cabinetry'

/**
 * Floor and cabinet days: what stands about while an oak floor is nailed down and a kitchen is set on it. Cartons as they come off
 * the truck, one cut open with its cabinet still in the tray, the cable that waits for the island, a floor nailer on its shoe,
 * boards racked out ahead of the row, board over the finished floor that gets dirtier by the day. Metres, everything stands on y = 0.
 */
type Geo = THREE.BufferGeometry
type Ctx = CanvasRenderingContext2D
type Rect = [number, number, number, number] // x0, z0, x1, z1
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }, clamp = (x: number) => Math.min(1, Math.max(0, x))
/** Lines of a grid from a to b, never wider than st, with a line on every one of `on` */
const lines = (a: number, b: number, st: number, on: number[] = []) => { const k = [a, ...on.filter((q) => q > a + 1e-4 && q < b - 1e-4).sort((x, y) => x - y), b], out: number[] = [a]; for (let i = 1; i < k.length; i++) { const d = k[i] - k[i - 1]; if (d < 1e-4) continue; const n = Math.max(1, Math.round(d / st)); for (let j = 1; j <= n; j++) out.push(k[i - 1] + (d * j) / n) } return out }
/** Bent sheet over a grid: place, picture coordinates and colour of every crossing; `keep` drops single cells */
function skin(us: number[], vs: number[], f: (u: number, v: number) => { p: V3; t?: V2; c?: V3 }, keep?: (u: number, v: number) => boolean, flip = false): Geo {
  const P: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [], n = us.length
  for (const v of vs) for (const u of us) { const q = f(u, v); P.push(...q.p); U.push(...(q.t ?? [u, v])); C.push(...(q.c ?? [1, 1, 1])) }
  for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < n - 1; i++) { if (keep && !keep((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)) continue; const a = j * n + i, b = a + 1, c = a + n; I.push(...(flip ? [a, c, b, b, c, c + 1] : [a, b, c, b, c + 1, c])) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g
}
const flat = <T extends THREE.Object3D>(o: T): T => { o.castShadow = false; return o }

// ---- printed board ------------------------------------------------------------------------------------

const fill = (x: Ctx, c: string, a: number, b: number, w: number, h: number) => { x.fillStyle = c; x.fillRect(a, b, w, h) }
const word = (x: Ctx, t: string, a: number, b: number, px: number, c: string, o: { bold?: boolean; align?: CanvasTextAlign; max?: number } = {}) => { x.fillStyle = c; x.font = `${o.bold === false ? '' : 'bold '}${px}px Arial, Helvetica, sans-serif`; x.textAlign = o.align ?? 'center'; x.textBaseline = 'middle'; x.fillText(t, a, b, o.max) }
const bars = (x: Ctx, a: number, b: number, w: number, h: number, seed: number) => { const r = rng(seed); for (let q = a; q < a + w; ) { const k = 1 + Math.floor(r() * 3); if (r() < 0.55) fill(x, '#1b1b1b', q, b, k, h); q += k } }
/** Marks every freight carton carries: this way up, a cracked glass, an umbrella. Centre at a, b; s: height. */
const upMark = (x: Ctx, a: number, b: number, s: number, c: string) => { x.fillStyle = c; for (const q of [-0.27, 0.27]) { x.beginPath(); x.moveTo(a + q * s, b - s * 0.5); x.lineTo(a + (q + 0.2) * s, b - s * 0.18); x.lineTo(a + (q + 0.075) * s, b - s * 0.18); x.lineTo(a + (q + 0.075) * s, b + s * 0.34); x.lineTo(a + (q - 0.075) * s, b + s * 0.34); x.lineTo(a + (q - 0.075) * s, b - s * 0.18); x.lineTo(a + (q - 0.2) * s, b - s * 0.18); x.fill() } x.fillRect(a - 0.52 * s, b + 0.42 * s, 1.04 * s, 0.07 * s) }
const glassMark = (x: Ctx, a: number, b: number, s: number, c: string) => { x.fillStyle = c; x.beginPath(); x.moveTo(a - 0.26 * s, b - 0.5 * s); x.lineTo(a + 0.26 * s, b - 0.5 * s); x.quadraticCurveTo(a + 0.24 * s, b + 0.02 * s, a + 0.045 * s, b + 0.08 * s); x.lineTo(a + 0.045 * s, b + 0.4 * s); x.lineTo(a + 0.2 * s, b + 0.5 * s); x.lineTo(a - 0.2 * s, b + 0.5 * s); x.lineTo(a - 0.045 * s, b + 0.4 * s); x.lineTo(a - 0.045 * s, b + 0.08 * s); x.quadraticCurveTo(a - 0.24 * s, b + 0.02 * s, a - 0.26 * s, b - 0.5 * s); x.fill(); x.strokeStyle = '#b48b5e'; x.lineWidth = s * 0.035; x.beginPath(); x.moveTo(a + 0.06 * s, b - 0.5 * s); x.lineTo(a - 0.03 * s, b - 0.32 * s); x.lineTo(a + 0.07 * s, b - 0.24 * s); x.lineTo(a, b - 0.08 * s); x.stroke() }
const rainMark = (x: Ctx, a: number, b: number, s: number, c: string) => { x.fillStyle = x.strokeStyle = c; x.beginPath(); x.arc(a, b, 0.4 * s, Math.PI, 0); x.fill(); x.lineWidth = 0.055 * s; x.beginPath(); x.moveTo(a, b); x.lineTo(a, b + 0.42 * s); x.arc(a + 0.07 * s, b + 0.42 * s, 0.07 * s, Math.PI, 0, true); x.stroke(); for (const q of [-0.24, 0, 0.24]) { x.beginPath(); x.moveTo(a + q * s + 0.03 * s, b - 0.66 * s); x.lineTo(a + q * s - 0.02 * s, b - 0.52 * s); x.stroke() } }
/** Board as it looks after a truck, a warehouse and a porch: flutes showing through, patches of handling, scratches, rubbed edges, a dirty foot. w, h in pixels, K pixels to the metre */
function board(x: Ctx, a: number, b: number, w: number, h: number, K: number, seed: number, foot = true) {
  const r = rng(seed); x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); fill(x, ['#b58c5e', '#b98f60', '#ae8558', '#bd9566'][seed % 4], a, b, w, h)
  for (let i = 0; i < 46; i++) { x.globalAlpha = 0.025 + 0.05 * r(); x.fillStyle = r() < 0.55 ? '#7b5733' : '#e0bd8f'; x.beginPath(); x.ellipse(a + r() * w, b + r() * h, w * (0.06 + 0.2 * r()), h * (0.04 + 0.16 * r()), r() * 3, 0, 7); x.fill() }
  // the paper dips a little between the flutes
  const f = 0.0075 * K; x.globalAlpha = 0.075; x.fillStyle = '#5c3f22'; for (let q = a; q < a + w; q += f) x.fillRect(q, b, f * 0.42, h); x.globalAlpha = 0.05; x.fillStyle = '#f3d9b2'; for (let q = a + f * 0.5; q < a + w; q += f) x.fillRect(q, b, f * 0.3, h)
  for (let i = 0; i < 900; i++) { x.globalAlpha = 0.1 + 0.2 * r(); x.fillStyle = r() < 0.6 ? '#6b4a2a' : '#ecd2a9'; x.fillRect(a + r() * w, b + r() * h, 1 + 3 * r(), 1) }
  for (let i = 0; i < 9; i++) { x.globalAlpha = 0.2 + 0.25 * r(); x.strokeStyle = r() < 0.6 ? '#dcbd92' : '#76542f'; x.lineWidth = 0.8 + 1.4 * r(); const p = a + r() * w, q = b + r() * h; x.beginPath(); x.moveTo(p, q); x.quadraticCurveTo(p + (r() - 0.5) * 60, q + (r() - 0.5) * 60, p + (r() - 0.5) * 0.3 * w, q + (r() - 0.5) * 0.3 * h); x.stroke() }
  for (const [p, q, u, v] of [[a, b, w, 0.012 * K], [a, b + h - 0.012 * K, w, 0.012 * K], [a, b, 0.01 * K, h], [a + w - 0.01 * K, b, 0.01 * K, h]]) for (let i = 0; i < 26; i++) { x.globalAlpha = 0.1 + 0.18 * r(); x.fillStyle = r() < 0.5 ? '#dfc198' : '#7c5a36'; x.fillRect(p + r() * u, q + r() * v, u > v ? 0.07 * K * r() : u, u > v ? v : 0.07 * K * r()) }
  if (foot) for (let i = 0; i < 26; i++) { x.globalAlpha = 0.05 + 0.07 * r(); x.fillStyle = '#4a3b2b'; const q = 0.09 * K * r() ** 1.6; x.fillRect(a + r() * w, b + h - q, w * (0.05 + 0.25 * r()), q) }
  x.restore(); x.globalAlpha = 1
}
/** The ink lies thin and misses the hollows: specks of bare board all through it */
const thin = (x: Ctx, a: number, b: number, w: number, h: number, seed: number, c = '#b48b5e') => { const r = rng(seed); for (let i = 0; i < (w * h) / 260; i++) { x.globalAlpha = 0.25 + 0.4 * r(); x.fillStyle = c; x.fillRect(a + r() * w, b + r() * h, 1 + 2 * r(), 1 + r()) } x.globalAlpha = 1 }

export interface CartonOptions {
  /** Cabinet code as printed: W3048, DB24, B21 */ code: string; name: string; w: number; h: number; d: number; seed: number
  /** Cut round with a knife at this height, only the lower part left */ tray?: number
  /** Two bands pulled tight, with board under them at the edges */ straps?: boolean
}
const INK = '#33271d'
/** Cabinet carton, front toward +z. Panels bulge, corners are crushed, flaps meet under a strip of tape; codes, arrows and a shipping label are printed on every side. */
export function cabCarton(s: Stage, o: CartonOptions): THREE.Group {
  const { w, h, d, seed } = o, g = new THREE.Group(), r = rng(seed * 53 + 7), K = Math.min(820, 2040 / Math.max(w + d, h + d)), W = Math.round((w + d) * K), Hh = Math.round((h + d) * K), n = field2(seed + 60)
  const art = print(s, `carton-${o.code}-${seed}`, W, Hh, 0.86, (x) => {
    const fw = w * K, fd = d * K, fh = h * K, no = 2 + (seed * 5) % 12; board(x, 0, 0, fw, fh, K, seed); board(x, fw, 0, fd, fh, K, seed + 1); board(x, 0, fh, fw, fd, K, seed + 2, false)
    x.globalAlpha = 0.86
    word(x, 'KITCHEN CABINET', fw / 2, fh * 0.13, 0.052 * K, INK, { max: fw * 0.86 }); word(x, o.name, fw / 2, fh * 0.13 + 0.052 * K, 0.027 * K, INK, { max: fw * 0.8 }); fill(x, INK, fw * 0.16, fh * 0.13 + 0.083 * K, fw * 0.68, 0.004 * K)
    word(x, o.code, fw * 0.5, fh * 0.45, Math.min(0.15 * K, (fw * 0.8) / o.code.length / 0.68), INK); { const y = fh - 0.13 * K; upMark(x, fw * 0.2, y, 0.085 * K, INK); glassMark(x, fw * 0.5, y, 0.085 * K, INK); rainMark(x, fw * 0.8, y, 0.085 * K, INK) }
    word(x, `CTN ${no} OF 14`, fw * 0.5, fh - 0.045 * K, 0.021 * K, INK)
    const c = fw + fd / 2; upMark(x, c, fh * 0.15, 0.12 * K, INK); word(x, 'THIS SIDE UP', c, fh * 0.15 + 0.1 * K, 0.04 * K, INK, { max: fd * 0.8 }); word(x, o.code, c, fh * 0.5, Math.min(0.13 * K, (fd * 0.8) / o.code.length / 0.68), INK); word(x, 'HANDLE WITH CARE', c, fh - 0.15 * K, 0.032 * K, INK, { max: fd * 0.8 }); word(x, 'DO NOT DROP   KEEP DRY', c, fh - 0.11 * K, 0.018 * K, INK, { max: fd * 0.8 })
    x.globalAlpha = 1; thin(x, 0, 0, fw + fd, fh, seed + 9)
    // the label of the shop, put on by hand and never straight
    const label = (a: number, b: number, t: number, q: number) => { x.save(); x.translate(a, b); x.rotate(t); const lw = 0.155 * K, lh = 0.1 * K; x.shadowColor = 'rgba(40,25,10,.5)'; x.shadowBlur = 5; fill(x, '#efeee9', 0, 0, lw, lh); x.shadowBlur = 0; word(x, o.code, lw * 0.05, lh * 0.17, lh * 0.24, '#161616', { align: 'left' }); word(x, `${q} OF 14`, lw * 0.95, lh * 0.17, lh * 0.13, '#161616', { align: 'right' }); fill(x, '#161616', lw * 0.04, lh * 0.31, lw * 0.92, 1.2); word(x, o.name, lw * 0.05, lh * 0.41, lh * 0.11, '#161616', { align: 'left', max: lw * 0.9 }); word(x, 'PAINTED MAPLE   SOFT CLOSE', lw * 0.05, lh * 0.53, lh * 0.09, '#161616', { align: 'left', bold: false }); bars(x, lw * 0.05, lh * 0.62, lw * 0.6, lh * 0.24, seed + q); word(x, 'JOB 2217  KITCHEN', lw * 0.05, lh * 0.93, lh * 0.085, '#161616', { align: 'left', bold: false }); word(x, 'QTY 1', lw * 0.95, lh * 0.76, lh * 0.16, '#161616', { align: 'right' }); x.restore() }
    label(fw * (0.52 + 0.08 * r()), fh * 0.2, 0.05 * (r() - 0.5), no); label(fw + fd * 0.3, fh * 0.62, -0.06 * r(), no)
    // where the flaps meet
    fill(x, '#2b1d10', 0, fh + fd / 2 - 1.5, fw, 3); x.globalAlpha = 0.8; word(x, 'OPEN THIS END', fw * 0.5, fh + fd * 0.77, 0.03 * K, INK); x.globalAlpha = 1
  })
  // shape: every panel a little hollow or full, corners and edges knocked in
  const full = [0, 1, 2, 3].map(() => (r() - 0.35) * 0.013), knock = Array.from({ length: 8 }, () => (r() < 0.45 ? 0.01 + 0.022 * r() : 0.003)), dents = Array.from({ length: 6 }, () => ({ a: r() * 4 | 0, u: (r() - 0.5) * 0.9, y: r() * h, q: 0.025 + 0.05 * r(), k: 0.004 + 0.009 * r() })), top = o.tray ?? h
  const rip = (u: number) => (o.tray ? o.tray + 0.016 * (n(u * 3, 1, 3) - 0.5) + 0.05 * ss(0.62, 0.8, n(u * 2.1, 9, 2)) : h)
  const bend = (x: number, y: number, z: number, k: number): V3 => {
    const cx = Math.sign(x) || 1, cz = Math.sign(z) || 1, ux = x / (w / 2), uz = z / (d / 2), uy = (y / h) * 2 - 1; let X = x, Y = y, Z = z
    const e = Math.hypot(w / 2 - Math.abs(x), d / 2 - Math.abs(z)), ey = y > h / 2 ? h - y : y, c = knock[(cx > 0 ? 1 : 0) + (cz > 0 ? 2 : 0) + (y > h / 2 ? 4 : 0)], q = c * Math.exp(-((Math.hypot(e, ey) / 0.05) ** 2)) + 0.0035 * Math.exp(-((e / 0.006) ** 2)) * (0.6 + n(y * 9, seed, 2)); X -= cx * q; Z -= cz * q; Y -= y > h / 2 ? c * 0.8 * Math.exp(-((Math.hypot(e, ey) / 0.05) ** 2)) : 0
    const b = (u: number, v: number) => Math.cos((u * Math.PI) / 2) * Math.cos((v * Math.PI) / 2); if (k === 0) Z += full[0] * b(ux, uy); if (k === 1) X += full[1] * b(uz, uy); if (k === 2) Z -= full[2] * b(ux, uy); if (k === 3) X -= full[3] * b(uz, uy); if (k === 4) Y += -0.007 * b(ux, uz) + 0.0025 * Math.exp(-((z / 0.012) ** 2)) - 0.0035 * Math.exp(-(((d / 2 - Math.abs(z)) / 0.006) ** 2))
    if (k < 4) { const u = k % 2 ? uz : ux; for (const t of dents) if (t.a === k) { const f = t.k * Math.exp(-((Math.hypot((u - t.u) * 0.35, y - t.y) / t.q) ** 2)); if (k === 0) Z -= f; if (k === 1) X -= f; if (k === 2) Z += f; if (k === 3) X += f } const v = 0.0022 * (n(u * 3 + k * 7, y * 4, 3) - 0.5); if (k % 2) X += v; else Z += v }
    return [X, Math.max(0, Y), Z]
  }
  const U = (a: number, b: number): V2 => [(a * K) / W, 1 - (b * K) / Hh], rows = lines(0, top, 0.03), edge = (l: number) => [-l / 2, -l / 2 + 0.005, ...lines(-l / 2 + 0.03, l / 2 - 0.03, 0.03), l / 2 - 0.005, l / 2]
  const side = (k: number, l: number, f: (u: number, y: number) => V3, a: number) => skin(edge(l), rows, (u, v) => { const y = o.tray ? (v / top) * rip(u + k * 2) : v; return { p: bend(...f(u, y), k), t: U(a + u + l / 2, h - y) } })
  const walls = [side(0, w, (u, y) => [u, y, d / 2], 0), side(1, d, (u, y) => [w / 2, y, -u], w), side(2, w, (u, y) => [-u, y, -d / 2], 0), side(3, d, (u, y) => [-w / 2, y, u], w)]
  if (o.tray) {
    // inside of the board, plain, and the cut with its flutes
    const plain = s.mats.surface('kraft', { color: '#e9dcc6' }), t = 0.005, inner = (k: number, l: number, f: (u: number, y: number) => V3) => skin(edge(l), rows, (u, v) => { const y = (v / top) * rip(u + k * 2), p = bend(...f(u, y), k); return { p: [p[0] - (k === 1 ? t : k === 3 ? -t : 0), p[1], p[2] - (k === 0 ? t : k === 2 ? -t : 0)] } }, undefined, true)
    g.add(s.mesh(merge4([inner(0, w, (u, y) => [u, y, d / 2]), inner(1, d, (u, y) => [w / 2, y, -u]), inner(2, w, (u, y) => [-u, y, -d / 2]), inner(3, d, (u, y) => [-w / 2, y, u]), at(box(w - 0.01, 0.004, d - 0.01, { bevel: 0 }), 0, 0.004, 0)]), plain))
    const rim = (k: number, l: number, f: (u: number) => [V3, V3]) => skin(edge(l), [0, 1], (u, v) => ({ p: f(u)[v] })), R = (k: number, u: number, f: (u: number, y: number) => V3): [V3, V3] => { const p = bend(...f(u, rip(u + k * 2)), k); return [p, [p[0] - (k === 1 ? t : k === 3 ? -t : 0), p[1], p[2] - (k === 0 ? t : k === 2 ? -t : 0)]] }
    g.add(s.mesh(merge4([rim(0, w, (u) => R(0, u, (a, y) => [a, y, d / 2])), rim(1, d, (u) => R(1, u, (a, y) => [w / 2, y, -a])), rim(2, w, (u) => R(2, u, (a, y) => [-a, y, -d / 2])), rim(3, d, (u) => R(3, u, (a, y) => [-w / 2, y, a]))]), s.mats.plain({ color: '#a8845a', rough: 0.95 })))
    g.add(s.mesh(merge4(walls), art)); return g
  }
  walls.push(skin(edge(w), [-d / 2, -d / 2 + 0.005, ...lines(-d / 2 + 0.03, -0.012, 0.03), 0, ...lines(0.012, d / 2 - 0.03, 0.03), d / 2 - 0.005, d / 2], (u, v) => ({ p: bend(u, h, v, 4), t: U(u + w / 2, h + v + d / 2) }), undefined, true)); g.add(s.mesh(merge4(walls), art))
  // tape over the seam and down both ends, not quite straight, bubbled where it was slapped on
  const tw = 0.05, off = 0.012 * (r() - 0.5), sk = 0.012 * (r() - 0.5), end = 0.07 + 0.03 * r(), tape = s.mats.copy(s.mats.plain({ color: '#c2a273', rough: 0.3 })), on = (u: number) => { const a = Math.min(Math.max(u, -w / 2), w / 2), over = Math.abs(u) - w / 2; return { a, over: Math.max(0, over) } }
  g.add(flat(s.mesh(skin([...lines(-w / 2 - end, -w / 2, 0.02), ...lines(-w / 2, w / 2, 0.02).slice(1), ...lines(w / 2, w / 2 + end, 0.02).slice(1)], lines(-tw / 2, tw / 2, 0.0125), (u, v) => { const { a, over } = on(u), z = v + off + (sk * u) / w, wr = 0.0007 * ss(0.5, 0.8, n(u * 22, v * 30, 2)); if (over > 0) { const p = bend(Math.sign(u) * (w / 2), h - over, z, u > 0 ? 1 : 3); return { p: [p[0] + Math.sign(u) * (0.0008 + wr), p[1], p[2]] } } const p = bend(a, h, z, 4); return { p: [p[0] + Math.sign(u) * (Math.abs(u) > w / 2 - 1e-4 ? 0.0008 : 0), p[1] + 0.0009 + wr, p[2]] } }, undefined, true), tape)))
  // staples down the joint of the carton, on the edge beside the printed front
  s.field(box(0.0014, 0.017, 0.0016, { bevel: 0 }), s.mats.plain({ color: '#a97f52', rough: 0.35, metal: 0.8 }), Array.from({ length: Math.floor(h / 0.075) }, (_, i) => { const y = 0.05 + i * 0.075, p = bend(w / 2, y, d / 2 - 0.02 - 0.004 * r(), 1); return { p: [p[0] + 0.0006, y, p[2]] as V3, r: [0.5 + 0.2 * r(), 0, 0] as V3 } }), { castShadow: false }, g)
  if (o.straps) {
    const band: Geo[] = [], pads: Geo[] = []; for (const x0 of [-0.27, 0.25]) { const x = x0 * w, strip = (pts: V3[]) => { for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[1] - a[1], b[2] - a[2]); band.push(at(box(0.0125, 0.0008, l + 0.001, { bevel: 0 }), x, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, -Math.atan2(b[1] - a[1], b[2] - a[2]))) } }
      const f = (k: number, y: number, q: number) => bend(x, y, (q * d) / 2, k); strip([[x, 0.001, d / 2 + 0.002], ...lines(0.05, h - 0.05, 0.12).map((y): V3 => { const p = f(0, y, 1); return [x, y, p[2] + 0.0014] }), [x, h - 0.012, d / 2 + 0.005], [x, h + 0.005, d / 2 - 0.006], ...lines(-d / 2 + 0.06, d / 2 - 0.06, 0.09).reverse().map((z): V3 => [x, bend(x, h, z, 4)[1] + 0.0016, z]), [x, h + 0.005, -d / 2 + 0.006], [x, h - 0.012, -d / 2 - 0.005], [x, 0.001, -d / 2 - 0.004]])
      for (const q of [1, -1]) pads.push(at(box(0.07, 0.0032, 0.05, { bevel: 0.0005 }), x, h + 0.0012, q * (d / 2 - 0.024)), at(box(0.07, 0.05, 0.0032, { bevel: 0.0005 }), x, h - 0.025, q * (d / 2 + 0.0012))) }
    g.add(s.mesh(merge(band), s.mats.plain({ color: '#e4e4df', rough: 0.4 })), s.mesh(merge(pads), s.mats.surface('kraft', { color: '#efe6d6' })))
  }
  return g
}
/** `merge` keeps place, normal and picture only and wants the same buffers everywhere: here all have an index */
function merge4(l: Geo[]): Geo {
  const P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], I: number[] = []; let b = 0
  for (const q of l) { const p = q.attributes.position, c = q.attributes.color; P.push(...Array.from(p.array)); N.push(...Array.from(q.attributes.normal.array)); U.push(...Array.from(q.attributes.uv.array)); C.push(...(c ? Array.from(c.array) : new Array(p.count * 3).fill(1))); if (q.index) for (const i of Array.from(q.index.array)) I.push(i + b); else for (let i = 0; i < p.count; i++) I.push(i + b); b += p.count }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g
}
/** Foam sheet a finger thin, hanging over the top edge of something: `d` lies on top, `drop` hangs down in front, its sides a little wavy. Top edge of the thing at y = 0, z = 0 */
export function foamSheet(s: Stage, w: number, d: number, drop: number, seed: number): THREE.Mesh {
  const n = field2(seed + 90), L = d + drop, R = 0.02, f = (u: number, v: number): V3 => { const t = v, wav = n(u * 5, v * 4, 3) - 0.5 + 0.55 * (Math.abs(((u * 2.3 + v * 3.1 + 0.6 * n(u * 3, v * 3, 2)) % 0.5) - 0.25) * 4 - 0.5) + 0.2 * (n(u * 24, v * 24, 2) - 0.5), lap = 0.02 * ss(0.3, 0.5, Math.abs(u) / w) * n(v * 7, u > 0 ? 3 : 8, 2); if (t < d) return [u, 0.004 + 0.012 * Math.max(0, wav) - lap * 0.2, -d + t]; const q = t - d, a = Math.min(1, q / (R * 1.57)) * 1.57, y = -R * (1 - Math.cos(a)) - Math.max(0, q - R * 1.57), z = R * Math.sin(a) + 0.03 * ss(0, drop, q) * (0.4 + n(u * 7, 2, 2)) + 0.03 * wav * ss(0.02, 0.15, q); return [u * (1 - 0.05 * ss(0, drop, q)), 0.004 + y + 0.16 * (n(u * 3.4, 5, 2) - 0.45 - u * 0.25) * ss(drop * 0.3, drop, q), z] }
  const m = s.mats.copy(s.mats.plain({ color: '#e9ebe6', rough: 0.82 })); m.side = THREE.DoubleSide; return s.mesh(skin(lines(-w / 2, w / 2, 0.02), lines(0, L, 0.016), (u, v) => ({ p: f(u, v) }), undefined, true), m)
}
/** Base cabinet just freed: the carton cut round and lifted off, the box still in its tray, foam pulled half off, corners of foam lying in the tray */
export function unpacked(s: Stage, o: CartonOptions & { paint: LitMaterial; drawers?: number; toe?: number }): THREE.Group {
  const g = new THREE.Group(), cw = o.w - 0.05, cd = o.d - 0.06, ch = o.h - 0.035, [frame, inside] = openBox({ w: cw, y0: 0, y1: ch, d: cd, toe: o.toe ?? 0.1, drawers: o.drawers ?? 0, mid: false, shelves: 1 }), c = new THREE.Group(), birch = s.mats.surface('birch')
  c.add(s.mesh(frame, o.paint), s.mesh(merge([inside, ...toeSides(cw, cd, o.toe ?? 0.1)]), birch)); c.position.set(-cw / 2, 0.009, -cd / 2 + 0.004); g.add(cabCarton(s, { ...o, tray: o.tray ?? 0.24 }), c)
  const f = foamSheet(s, cw + 0.05, cd * 0.7, 0.34, o.seed); f.position.set(0.012, 0.009 + ch, cd / 2 + 0.006); f.rotation.y = 0.03; g.add(f); return g
}
/** Cabinet sides stand on the floor: under the box they run on down, cut back at the front for the toes (3 in deep, as high as the toe space) */
export const toeSides = (w: number, d: number, toe: number): Geo[] => [0.009, w - 0.009].map((x) => at(box(0.018, toe + 0.002, d - 0.075, { bevel: 0, grain: 'y' }), x, toe / 2, (d - 0.075) / 2))

// ---- cable ----------------------------------------------------------------------------------------------

/** Cable for the island's outlet: comes up through a bored hole in a grey sleeve, folded over into a flat coil on the floor, held with tape, its end taped shut until the island stands over it */
export function islandCable(s: Stage): THREE.Group {
  const g = new THREE.Group(), r = rng(77), P: V3[] = [[0, -0.03, 0], [0, 0.05, 0], [0.004, 0.115, 0.002], [0.03, 0.15, 0.012], [0.075, 0.125, 0.03], [0.115, 0.055, 0.05]], cx = 0.2, cz = -0.06, N = 3.3
  for (let i = 0; i <= 44; i++) { const t = i / 44, a = 1.95 - t * N * 6.283, l = Math.floor(t * N + 0.3), q = 0.128 + 0.009 * Math.sin(l * 2.3) + 0.006 * Math.sin(a * 2 + l); P.push([cx + Math.cos(a) * q, 0.0065 + 0.0105 * Math.min(2, l) + 0.004 * Math.max(0, Math.sin(a * 1.5 + l * 2)) + 0.03 * Math.exp(-((t * 8) ** 2)), cz + Math.sin(a) * q * 0.93]) }
  const e = P[P.length - 1]; P.push([e[0] + 0.05, 0.012, e[2] - 0.045], [e[0] + 0.1, 0.0065, e[2] - 0.06])
  g.add(s.mesh(tube(P, 0.0056, { radial: 9, seg: 300, tension: 0.5 }), s.mats.plain({ color: '#d9b02c', rough: 0.5 })))
  // sleeve through the floor, a ring of dust and splinters round the bored hole, black tape on the end
  g.add(s.mesh(merge([at(lathe([[0.0106, 0], [0.0134, 0], [0.0134, 0.076], [0.0128, 0.078], [0.0106, 0.078], [0.0106, 0]], 24), 0, 0, 0), at(lathe([[0.0134, 0.03], [0.0168, 0.03], [0.0168, 0.062], [0.0134, 0.062]], 24), 0, 0, 0)]), s.mats.plain({ color: '#9b9ea0', rough: 0.5 })))
  g.add(flat(s.mesh(at(cyl(0.0185, 0.0185, 0.0006, 24), 0, 0.0004, 0), s.mats.plain({ color: '#1c130c', rough: 1 }))))
  { const a = P[P.length - 2], b = P[P.length - 1], y = -Math.atan2(b[2] - a[2], b[0] - a[0]); g.add(s.mesh(at(cyl(0.0072, 0.0076, 0.05, 12, 'x', 0.001), b[0] - 0.008 * Math.cos(y), 0.0075, b[2] + 0.008 * Math.sin(y), 0, y), s.mats.plain({ color: '#1a1b1c', rough: 0.35 }))) }
  // blue tape round the bundle in three places
  g.add(s.mesh(merge([0.5, 2.6, 4.75].map((a, i) => { const q = 0.128, w = 0.026 + 0.004 * r(), o = tube(Array.from({ length: 12 }, (_, j): V3 => { const t = (j / 12) * 6.283; return [Math.cos(t) * 0.0235, 0.0165 + Math.max(-0.0158, Math.sin(t) * 0.0178), 0] }), 0.0009, { closed: true, radial: 4, seg: 40 }); return at(at(o.scale(1, 1, w / 0.0018), 0, 0, 0), cx + Math.cos(a) * q, 0, cz + Math.sin(a) * q * 0.93, 0, -a + 0.1 * (i - 1)) })), s.mats.plain({ color: '#3f77b8', rough: 0.75 })))
  return g
}

// ---- nailing the floor ----------------------------------------------------------------------------------

/** Pneumatic cleat nailer for strip floors, standing on its shoe: the shoe lies on the board behind the edge (z < 0), the driver leans out over the edge (+z) under the cap the mallet hits, the magazine runs back below the handle. */
export function cleatNailer(s: Stage): THREE.Group {
  const g = new THREE.Group(), cast = s.mats.surface('galvanized', { color: '#aeb1b0', rough: 1.15 }), red = s.mats.plain({ color: '#8e2a21', rough: 0.42 }), dark = s.mats.plain({ color: '#1d1f21', rough: 0.72 }), steel = s.mats.surface('brushed', { color: '#c0c3c4' }), brass = s.mats.plain({ color: '#b08a46', rough: 0.35, metal: 1 }), S = Math.SQRT1_2
  // along the driver: l metres from the nose, 45 degrees up and out
  const A = (q: Geo, l: number, u = 0) => at(q, 0, 0.02 + l * S + u * S, 0.004 + l * S - u * S, Math.PI / 4)
  g.add(s.mesh(merge([at(box(0.062, 0.011, 0.235, { bevel: 0.002 }), 0, 0.0085, -0.112), at(box(0.062, 0.017, 0.012, { bevel: 0.002 }), 0, 0.011, 0.0085), at(extrude([[-0.018, 0], [0.018, 0], [0.012, 0.05], [-0.012, 0.05]], 0.09, { bevel: 0.002 }), 0, 0.012, -0.035), A(softBox(0.044, 0.1, 0.05, 0.008), 0.05), at(box(0.018, 0.035, 0.05, { bevel: 0.002 }), 0, 0.03, -0.195)]), cast)) // shoe, nose, rear post
  g.add(s.mesh(merge([-0.022, 0.022].map((x) => at(box(0.012, 0.003, 0.225, { bevel: 0.0008 }), x, 0.0017, -0.11))), s.mats.plain({ color: '#dcdad2', rough: 0.5 }))) // plastic runners, so it never marks the board
  g.add(s.mesh(merge([A(cyl(0.037, 0.034, 0.15, 36, 'y', 0.004), 0.165), A(cyl(0.041, 0.041, 0.024, 36, 'y', 0.004), 0.235), at(softBox(0.036, 0.05, 0.11, 0.014), 0, 0.172, 0.048, 0.1), ...[-1, 1].map((q) => A(at(softBox(0.012, 0.12, 0.034, 0.005), q * 0.034, 0, 0), 0.155))]), red))
  g.add(s.mesh(merge([A(cyl(0.0425, 0.0425, 0.03, 36, 'y', 0.005), 0.262), A(cyl(0.017, 0.02, 0.03, 24, 'y', 0.002), 0.288), ...[0, 1, 2, 3].map((i) => A(at(cyl(0.0042, 0.0042, 0.008, 6), Math.cos(0.8 + i * 1.571) * 0.034, 0, Math.sin(0.8 + i * 1.571) * 0.034), 0.281))]), cast), s.mesh(merge([A(cyl(0.031, 0.029, 0.026, 28, 'y', 0.006), 0.314)]), dark)) // cylinder head with its bolts, cap
  // handle back over the shoe, in ribbed rubber; brass coupler at its end
  g.add(s.mesh(merge([at(cyl(0.0185, 0.02, 0.24, 24, 'z', 0.004), 0, 0.176, -0.11, 0.05), at(softBox(0.045, 0.05, 0.032, 0.01), 0, 0.182, -0.235)]), red), s.mesh(merge([at(cyl(0.0215, 0.0225, 0.15, 24, 'z', 0.004), 0, 0.177, -0.125, 0.05), ...Array.from({ length: 11 }, (_, i) => at(cyl(0.0232, 0.0232, 0.0045, 24, 'z', 0.001), 0, 0.1735 + i * 0.0006, -0.062 - i * 0.0125, 0.05))]), dark))
  g.add(s.mesh(merge([at(cyl(0.0085, 0.0085, 0.022, 6, 'z', 0.001), 0, 0.186, -0.26), at(cyl(0.0105, 0.0105, 0.03, 20, 'z', 0.002), 0, 0.186, -0.284), at(cyl(0.0075, 0.0075, 0.02, 16, 'z'), 0, 0.186, -0.308)]), brass))
  // magazine: open channel from the nose back up to the end of the handle, a strip of cleats in it, spring follower
  const M = (q: Geo) => at(q, 0, 0.094, -0.118, 0.51); g.add(s.mesh(merge([M(at(box(0.003, 0.046, 0.255, { bevel: 0.0006 }), -0.0105, 0, 0)), M(at(box(0.003, 0.046, 0.255, { bevel: 0.0006 }), 0.0105, 0, 0)), M(at(box(0.024, 0.003, 0.255, { bevel: 0.0006 }), 0, -0.022, 0))]), steel), s.mesh(M(at(box(0.0028, 0.038, 0.11, { bevel: 0 }), 0, 0.004, 0.06)), s.mats.surface('galvanized', { color: '#8f9391' })), s.mesh(merge([M(at(softBox(0.017, 0.03, 0.03, 0.004), 0, 0.006, -0.014)), M(at(box(0.034, 0.008, 0.014, { bevel: 0.002 }), 0, 0.026, -0.014))]), dark))
  g.add(flat(s.mesh(merge([-1, 1].map((q) => at(decal(0.1, 0.022), q * 0.0405, 0.02 + 0.155 * S, 0.004 + 0.155 * S, 0, (q * Math.PI) / 2, 0))), print(s, 'cleat', 256, 56, 0.4, (x, w, h) => { fill(x, '#f0ede4', 0, 0, w, h); fill(x, '#1d1f21', 0, 0, 74, h); word(x, '16 GA', 37, h / 2, 21, '#f0ede4'); word(x, 'FLOOR CLEAT', 164, 20, 22, '#1d1f21'); word(x, '70-110 PSI', 164, 42, 14, '#1d1f21') }))))
  return g
}
/** Air hose over the floor: `y` tells the height under each point */
export const hose = (s: Stage, pts: V3[], color = '#a5271d', r = 0.0072): THREE.Mesh => s.mesh(tube(pts, r, { radial: 9, seg: Math.max(60, pts.length * 14) }), s.mats.plain({ color, rough: 0.55 }))
/** Box of floor cleats, lid torn back, strips lying in it and one beside it */
export function cleatBox(s: Stage): THREE.Group {
  const g = new THREE.Group(), kr = s.mats.surface('kraft', { color: '#efe4d0' }), lab = print(s, 'cleatbox', 512, 224, 0.7, (x, w, h) => { board(x, 0, 0, w, h, 2000, 5, false); fill(x, '#efeee8', 20, 26, w - 40, h - 52); fill(x, '#8e2a21', 20, 26, w - 40, 62); word(x, 'FLOORING CLEATS', w / 2, 58, 40, '#f3f1ea'); word(x, '16 GA   L-HEAD   2 in', w / 2, 118, 34, '#1d1f21'); word(x, '1000 PCS   GLUE COLLATED', w / 2, 158, 24, '#1d1f21'); bars(x, w - 150, 168, 110, 24, 4) })
  g.add(s.mesh(merge([at(box(0.2, 0.002, 0.11, { bevel: 0 }), 0, 0.001, 0), at(box(0.002, 0.075, 0.11, { bevel: 0 }), 0.1, 0.0375, 0), at(box(0.002, 0.075, 0.11, { bevel: 0 }), -0.1, 0.0375, 0), at(box(0.2, 0.002, 0.055, { bevel: 0 }), 0, 0.09, -0.076, -0.62), at(box(0.196, 0.002, 0.05, { bevel: 0 }), 0, 0.067, 0.078, 0.72)]), kr), s.mesh(merge([at(decal(0.2, 0.075), 0, 0.0375, 0.0552), at(decal(0.2, 0.075), 0, 0.0375, -0.0552, 0, Math.PI)]), lab))
  const st = s.mats.surface('galvanized', { color: '#a3a5a1' }), strip = merge(Array.from({ length: 34 }, (_, i) => at(box(0.0016, 0.05, 0.0026, { bevel: 0 }), 0, 0, (i - 17) * 0.0029))); s.field(strip, st, [...Array.from({ length: 9 }, (_, i) => ({ p: [-0.08 + i * 0.0195, 0.028 + 0.002 * (i % 3), 0.001 * (i % 2)] as V3, r: [0, 0.03 * (i % 3), 0.05 * ((i % 4) - 1.5)] as V3 })), { p: [0.19, 0.0015, 0.05] as V3, r: [0, 0.6, Math.PI / 2] as V3 }, { p: [0.215, 0.003, 0.01] as V3, r: [0, -0.5, Math.PI / 2] as V3 }], {}, g); return g
}
/** Next rows laid out loose ahead of the last one, joints already staggered, a finger of black felt between them. `rows`: from the row to nail next. `clear`: where tools and cartons stand. */
export function racked(s: Stage, items: FieldItem[], geo: Geo, mat: LitMaterial, o: { z: number; pitch: number; from: number; n: number; clear: Rect[]; seed: number }): THREE.InstancedMesh {
  const r = rng(o.seed), gap = Array.from({ length: o.n }, (_, k) => 0.05 + k * 0.013 + 0.008 * r()), shift = Array.from({ length: o.n }, () => 0.05 * (r() - 0.5))
  const l = items.flatMap((q) => { const j = Math.round((q.p[2] - o.z) / o.pitch - 0.5), k = j - o.from; if (k < 0 || k >= o.n) return []; const half = (q.s as V3)[0], x = q.p[0] + shift[k] + (q.p[0] > 0 ? 0.012 : 0), z = q.p[2] + gap[k]; if (r() < 0.12 * Math.max(0, k - 2) || o.clear.some((c) => x + half > c[0] && x - half < c[2] && z + o.pitch / 2 > c[1] && z - o.pitch / 2 < c[3])) return []; return [{ p: [x, q.p[1] + 0.0004, z] as V3, r: [0, 0.006 * (r() - 0.5), 0] as V3, s: q.s, uv: q.uv, color: q.color }] })
  return s.field(geo, mat, l)
}
/** Roll of flooring felt lying along z, wound on a paper tube: the ends show the turns, a little telescoped, the outer edge nicked. Centre at the origin. */
export function feltRoll(s: Stage, R: number, l: number, felt: LitMaterial): THREE.Group {
  const g = new THREE.Group(), r = rng(Math.round(R * 900)), end: [number, number][] = [], N = Math.round((R - 0.027) / 0.0032); for (let i = 0; i <= N; i++) { const q = R - (i * (R - 0.027)) / N, h = l / 2 - 0.0035 * r() - 0.004 * Math.sin((i / N) * 2.6); end.push([q, h], [q - 0.0024, h], [q - 0.0026, h - 0.0045]) }
  const prof = [...end.slice().reverse().map(([a, b]): [number, number] => [a, -b]), ...end]; g.add(s.mesh(metricUV(lathe(prof, 56, 0.6).rotateX(Math.PI / 2), 'z'), felt)); g.add(s.mesh(merge([-1, 1].map((q) => at(lathe([[0.0205, 0], [0.0262, 0], [0.0262, 0.03], [0.0205, 0.03], [0.0205, 0]], 32), 0, 0, q * (l / 2 - 0.018) - 0.015, Math.PI / 2))), s.mats.surface('kraft', { color: '#d8c6a8' })), s.mesh(merge([-1, 1].map((q) => at(cyl(0.0204, 0.0204, 0.001, 24, 'z'), 0, 0, q * (l / 2 - 0.04)))), s.mats.plain({ color: '#0c0a08', rough: 1 }))); return g
}
/** Reel of blue chalk, its string pulled out along the floor with the hook at the far end, a snapped line under it */
export function chalkLine(s: Stage, l: number): THREE.Group {
  const g = new THREE.Group(), r = rng(4); g.add(s.mesh(merge([at(softBox(0.07, 0.03, 0.095, 0.012), 0, 0.0155, 0), at(cyl(0.021, 0.021, 0.034, 24), 0, 0.017, 0.012), at(softBox(0.012, 0.008, 0.05, 0.003), 0.012, 0.037, 0.022, 0, 0.7)]), s.mats.plain({ color: '#b9bdbd', rough: 0.4, metal: 0.7 })), s.mesh(at(softBox(0.05, 0.0305, 0.03, 0.006), 0, 0.0162, -0.042), s.mats.plain({ color: '#2a5da0', rough: 0.55 })))
  const pts: V3[] = [[0, 0.012, -0.056], [0.004, 0.002, -0.1]]; for (let i = 1; i <= 12; i++) pts.push([0.003 * Math.sin(i * 1.3) * (r() + 0.4), 0.0014, -0.1 - (i * l) / 12]); g.add(flat(s.mesh(tube(pts, 0.0008, { radial: 5, seg: 90 }), s.mats.plain({ color: '#7fa3d6', rough: 0.95 })))); return g
}
/** Bundle of cedar shims, some pulled out and lying beside it */
export function shims(s: Stage, n = 5, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 11), wedge = metricUV(extrude([[-0.15, 0], [0.15, 0], [0.15, 0.0075], [-0.15, 0.0009]], 0.038, { bevel: 0 })), m = s.mats.surface('pine', { color: '#ead3b4' }); s.field(wedge, m, [...Array.from({ length: 12 }, (_, i) => ({ p: [0.004 * (r() - 0.5), 0.0043 * i + (i % 2 ? 0.0002 : 0), (r() - 0.5) * 0.004 - 0.019] as V3, s: [i % 2 ? -1 : 1, 1, 1] as V3 })).map((q, i) => (i % 2 ? { p: [q.p[0], q.p[1], 0.019] as V3, r: [0, Math.PI, 0] as V3 } : { p: q.p })), ...Array.from({ length: n }, (_, i) => ({ p: [0.12 + 0.2 * (r() - 0.3), 0.0002 + 0.0001 * i, 0.09 + 0.055 * i] as V3, r: [0, r() * 3, 0] as V3 }))], { uvJitter: [1, 0.5] }, g)
  g.add(s.mesh(merge([-0.06, 0.07].map((x) => at(merge([at(box(0.006, 0.0008, 0.079, { bevel: 0 }), 0, 0.0555, 0), at(box(0.006, 0.055, 0.0008, { bevel: 0 }), 0, 0.0278, 0.0393), at(box(0.006, 0.055, 0.0008, { bevel: 0 }), 0, 0.0278, -0.0393)]), x))), s.mats.plain({ color: '#c3352b', rough: 0.7 }))); return g
}

// ---- floor protection -----------------------------------------------------------------------------------

export interface CoverOptions {
  /** Floor to cover, and what is cut out of it round the cabinets */ area: Rect; holes: Rect[]
  /** 0 just rolled out, 1 a month of trades */ dirt: number
  /** Only the runs before this one are down; that one is rolled out as far as x */ until?: [number, number]
  /** Around these places board dust and mortar fall: x, z, reach */ dust?: V3[]; mortar?: V3[]
  /** Ways the men take over it */ ways?: { by: V3; pts: V2[]; seed: number; from: number; to: number }[]
}
const RUN = 0.965, LAP = 0.05
/** Grey-brown building board in 38-inch runs over the finished floor, lapped and taped, cut round the cabinets, printed, trodden, patched. Runs lie along x. The same `area` always gives the same sheets, so days of dirt can follow each other. */
export function floorCover(s: Stage, o: CoverOptions): THREE.Group {
  const [x0, z0, x1, z1] = o.area, g = new THREE.Group(), n = field2(41), r = rng(83), D = o.dirt, pitch = RUN - LAP, runs = Math.ceil((z1 - z0) / pitch), inHole = (x: number, z: number, m = 0) => o.holes.some((h) => x > h[0] - m && x < h[2] + m && z > h[1] - m && z < h[3] + m)
  const waves = Array.from({ length: 14 }, () => [x0 + r() * (x1 - x0), z0 + r() * (z1 - z0), (r() - 0.5) * 0.5 + 1.57, 0.25 + 0.4 * r(), 0.0012 + 0.002 * r()])
  // hardly ever flat: it was rolled up tight, so it lifts between the tapes, and creases where knees and feet folded it
  const raw = (x: number, z: number) => { const t = ((z - z0) % pitch) / pitch, hold = ss(0, 0.12, Math.min(t, 1 - t)); let y = 0.0022 + 0.0034 * hold * ss(0.42, 0.8, n(x * 1.1, z * 2.6, 3)); for (const [a, b, q, l, h] of waves) { const c = Math.cos(q), d = Math.sin(q), u = (x - a) * c + (z - b) * d, v = -(x - a) * d + (z - b) * c; y += h * Math.exp(-((v / 0.011) ** 2)) * ss(l, l * 0.5, Math.abs(u)) * (0.3 + 0.7 * hold) } return y }
  // everything that lies on the board follows its facets, or print and tape would sink into it here and there
  const G = 0.0275, seen = new Map<number, number>(), node = (i: number, j: number) => { const k = i * 4096 + j; let v = seen.get(k); if (v === undefined) seen.set(k, (v = raw(x0 + i * G, z0 + j * G))); return v }, lift = (x: number, z: number) => { const a = (x - x0) / G, b = (z - z0) / G, i = Math.max(0, Math.floor(a)), j = Math.max(0, Math.floor(b)), u = a - i, v = b - j; return (node(i, j) * (1 - u) + node(i + 1, j) * u) * (1 - v) + (node(i, j + 1) * (1 - u) + node(i + 1, j + 1) * u) * v }
  const mesh = (a: number, b: number, o0: number, on: number[]) => { const l = [a, b, ...on.filter((q) => q > a && q < b)]; for (let i = Math.ceil((a - o0) / G); o0 + i * G < b; i++) l.push(o0 + i * G); l.sort((p, q) => p - q); return l.filter((q, i) => !i || q - l[i - 1] > 1e-4) }
  const crease = (x: number, z: number) => { let k = 0; for (const [a, b, q, l] of waves) { const c = Math.cos(q), d = Math.sin(q), u = (x - a) * c + (z - b) * d, v = -(x - a) * d + (z - b) * c; k = Math.max(k, 0.1 * Math.exp(-(((v - 0.008) / 0.009) ** 2)) * ss(l, l * 0.5, Math.abs(u))) } return k }
  const near = (l: V3[] | undefined, x: number, z: number) => (l ?? []).reduce((k, [a, b, q]) => Math.max(k, Math.exp(-(((x - a) ** 2 + (z - b) ** 2) / (q * q)))), 0)
  const tone = (x: number, z: number): V3 => {
    const a = n(x * 0.9 + 3, z * 0.9, 4), b = n(x * 5, z * 5 + 9, 3), c = n(x * 2.3 + 20, z * 2.3, 4), f = n(x * 26, z * 26, 2), i = Math.floor((z - z0) / pitch), v = 0.96 + 0.05 * ((i * 37) % 5) / 5 + 0.05 * (b - 0.5) - crease(x, z) // each roll of its own shade
    const foot = D * ss(0.62 - 0.22 * D, 0.86 - 0.2 * D, a + 0.12 * (f - 0.5)), pale = clamp(D * 0.75 * ss(0.5, 0.8, c) + 0.9 * near(o.dust, x, z) * ss(0.25, 0.7, b)) * 0.55, wet = near(o.mortar, x, z) * ss(0.3, 0.7, b) * 0.5, spot = D * 0.35 * ss(0.8 - 0.1 * D, 0.92, n(x * 9 + 7, z * 9, 2))
    return [0, 1, 2].map((k) => { let q = v * (1 - foot * [0.3, 0.32, 0.33][k]); q += (([1.16, 1.24, 1.4][k]) - q) * pale; q += ([0.8, 0.92, 1.12][k] - q) * wet; return q * (1 - spot) * [1.2, 1.3, 1.44][k] }) as V3
  }
  const mat = s.mats.surface('kraft', { vertexColors: true, color: '#dadcdc' }), tape: Geo[] = [], ink: Geo[] = [], hx = o.holes.flatMap((h) => [h[0], h[2]]), hz = o.holes.flatMap((h) => [h[1], h[3]])
  const reach = (i: number) => (o.until && i === o.until[0] ? o.until[1] : x1), down = o.until ? o.until[0] + 1 : runs
  for (let i = 0; i < down; i++) {
    const a = z0 + i * pitch, b = Math.min(z1, a + RUN), e = reach(i), sk = 0.006 * (r() - 0.5), up = (i % 2) * 0.0007
    g.add(s.mesh(skin(mesh(x0, e, x0, hx), mesh(a, b, z0, hz), (x, z) => ({ p: [x, lift(x, z) + up, z + sk * (x / 3) * (z > z0 + 0.02 && z < z1 - 0.02 && !hz.some((q) => Math.abs(q - z) < 0.001) ? 1 : 0)], t: [x, z], c: tone(x, z) }), (x, z) => !inHole(x, z), true), mat))
    // the maker's line, once every yard and a half
    for (let x = x0 + 0.35 + 0.5 * (i % 2); x < e - 1.2; x += 1.9) { const zz = a + 0.52, l = letters('FLOOR PROTECTION', 0.0072, (u, v) => { const X = x + u * 1.25, Z = zz - v; return [X, lift(X, Z) + up + 0.0009, Z] }), p = l.attributes.position; let ok = true; for (let q = 0; q < p.count && ok; q += 7) if (inHole(p.getX(q), p.getZ(q), 0.01)) ok = false; if (ok) ink.push(l) }
  }
  const strip = (p: V2, q: V2, w: number, h: number) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.03) return; const ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, ph = r() * 9; tape.push(skin(lines(0, L, 0.025), [-w / 2, -w / 6, w / 6, w / 2], (u, v) => { const x = p[0] + ux * u - uz * v, z = p[1] + uz * u + ux * v, X = Math.min(x1 - 0.001, Math.max(x0 + 0.001, x)), Z = Math.min(z1, Math.max(z0, z)); return { p: [x, lift(X, Z) + h + 0.0012 * ss(0.62, 0.86, n(x * 13 + ph, z * 13, 2)), z] } }, undefined, true)) }
  /** Torn off by hand an arm's length at a time: pieces lap, wander a little, and here and there one is missing */
  const lay = (p: V2, q: V2, w: number) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L; let t = 0, k = 0; while (t < L - 0.04) { const e = Math.min(L, t + 0.6 + 1.3 * r()), a = 0.02 * (r() - 0.5), b = 0.02 * (r() - 0.5), P = (d: number, c: number): V2 => [p[0] + ux * d - uz * c, p[1] + uz * d + ux * c]; const cut = [t]; for (let d = t; d < e; d += 0.03) { const m = P(d, 0), h = inHole(m[0], m[1], -0.01); if (h !== (cut.length % 2 === 0)) cut.push(d) } if (cut.length % 2) cut.push(e); for (let c = 0; c + 1 < cut.length; c += 2) strip(P(cut[c] - (cut[c] === t ? 0.02 : 0), a), P(Math.min(L, cut[c + 1] + (cut[c + 1] === e ? 0.02 : 0)), b), w, 0.0021 + 0.0005 * (k % 2)); k++; t = e } }
  for (let i = 1; i < down; i++) lay([x0, z0 + i * pitch + LAP / 2], [Math.min(reach(i), reach(i - 1)), z0 + i * pitch + LAP / 2], 0.072)
  const T = s.mesh(merge4(tape), s.mats.plain({ color: '#cdb389', rough: 0.62 })); g.add(flat(T)); if (ink.length) g.add(flat(s.mesh(merge(ink), s.mats.plain({ color: '#6a573f', rough: 0.95 }))))
  // edges round the cabinets held with a few pieces of painter's tape
  { const B: Geo[] = [], old = tape.splice(0); for (const h of o.holes) for (const [p, q] of [[[h[0], h[3]], [h[2], h[3]]], [[h[2], h[1]], [h[2], h[3]]]] as [V2, V2][]) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), v: V2 = q[0] !== p[0] ? [0, 0.012] : [0.012, 0]; for (let t = 0.12 + 0.2 * r(); t < L - 0.12; t += 0.35 + 0.5 * r()) { const k = t / L, e = Math.min(1, (t + 0.16 + 0.14 * r()) / L), at0 = (f: number): V2 => [p[0] + (q[0] - p[0]) * f + v[0], p[1] + (q[1] - p[1]) * f + v[1]], m = at0((k + e) / 2); if (m[0] < x0 + 0.03 || m[0] > x1 - 0.03 || m[1] > z1 - 0.03 || inHole(m[0] + v[0] * 2, m[1] + v[1] * 2)) continue; if (!o.until) strip(at0(k), at0(e), 0.036, 0.0016) } } B.push(...tape.splice(0)); tape.push(...old); if (B.length) g.add(flat(s.mesh(merge4(B), s.mats.plain({ color: '#4677b0', rough: 0.8 })))) }
  // a tear under the foot of a ladder, patched with a piece of the same board
  if (D > 0.3) { const [px, pz] = [-1.82, 0.12]; const c = [1.28, 1.4, 1.54] as V3; g.add(s.mesh(skin(lines(-0.17, 0.17, 0.025), lines(-0.12, 0.12, 0.025), (u, v) => { const x = px + u * 0.97 - v * 0.24, z = pz + u * 0.24 + v * 0.97; return { p: [x, lift(x, z) + 0.0016, z], t: [z, x], c } }, undefined, true), mat)); const e = tape.length, R = (u: number, v: number): V2 => [px + u * 0.97 - v * 0.24, pz + u * 0.24 + v * 0.97]; strip(R(-0.21, -0.12), R(0.2, -0.125), 0.05, 0.0024); strip(R(-0.2, 0.12), R(0.21, 0.115), 0.05, 0.0024); strip(R(-0.17, -0.15), R(-0.165, 0.16), 0.05, 0.003); strip(R(0.17, -0.16), R(0.17, 0.15), 0.05, 0.003); g.add(flat(s.mesh(merge4(tape.slice(e)), s.mats.plain({ color: '#d5d3ca', rough: 0.6 })))) }
  // soles: dust carried in from the other rooms, mud from the porch
  const marks: Mark[] = (o.ways ?? []).flatMap((q) => walk(q.pts, q.by, q.seed, q.from, q.to)).filter((q) => !inHole(q.x, q.z, 0.16) && q.x > x0 + 0.2 && q.x < x1 - 0.2 && q.z > z0 + 0.2 && q.z < z1 - 0.2)
  if (marks.length) { const p = prints(s, marks, tone, mat), v = p.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < v.count; i++) { const z = v.getZ(i); v.setY(i, lift(v.getX(i), z) + v.getY(i) - 0.0004) } p.geometry.computeVertexNormals(); g.add(p) }
  // drops: glue and paint early on, thinset later; crumbs of board and sawdust
  if (o.mortar) for (let j = 0; j < 4; j++) { const q = rng(61 + j); s.field(drop(0.004 + j * 0.0046, 0.0012 + 0.0009 * j, j + 1), s.mats.surface('plaster', { color: ['#a39d92', '#99958d', '#aaa69e', '#9c988f'][j] }), Array.from({ length: [80, 30, 12, 4][j] }, () => { const [a, b, l] = o.mortar![Math.floor(q() * o.mortar!.length)], x = a + (q() + q() - 1) * l, z = b + (q() + q() - 1) * l; return { p: [x, lift(x, z) + 0.0006, z] as V3, r: [0, q() * 6, 0] as V3, s: [0.6 + q() * 0.8, 1, 0.5 + q() * 0.7] as V3 } }).filter((q0) => !inHole(q0.p[0], q0.p[2], 0.02)), { castShadow: false }, g) }
  if (o.dust) { const q = rng(29); s.field(metricUV(new THREE.TetrahedronGeometry(1, 0)), s.mats.surface('plaster', { color: '#d9bd8d' }), Array.from({ length: 700 }, () => { const [a, b, l] = o.dust![Math.floor(q() * o.dust!.length)], x = a + (q() + q() + q() - 1.5) * l, z = b + (q() + q() + q() - 1.5) * l, k = 0.0009 + 0.0032 * q() ** 3; return { p: [x, lift(x, z) + 0.0012 + k * 0.4, z] as V3, r: [q() * 6, q() * 6, 0] as V3, s: [k * (1 + q()), k * 0.6, k] as V3, color: q() < 0.4 ? '#c9a574' : '#ffffff' } }).filter((q0) => !inHole(q0.p[0], q0.p[2], -0.02)), { castShadow: false }, g) }
  g.userData.lift = lift; return g
}
/** Flat ragged splash, thicker in the middle */
function drop(q: number, h: number, seed: number): Geo { const r = rng(seed * 31 + 7), n = 20, k = Array.from({ length: n }, () => 0.72 + 0.5 * r()), P: number[] = [0, h, 0], I: number[] = []; for (const [f, y] of [[0.6, 0.85], [1, 0]]) for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; P.push(Math.cos(a) * q * f * k[i], h * y, Math.sin(a) * q * f * k[i]) } for (let i = 0; i < n; i++) { const a = 1 + i, b = 1 + ((i + 1) % n); I.push(0, b, a, a, b, a + n, b, b + n, a + n) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g) }

/** Doors and drawer fronts waiting for the last day: laid flat face to face on a scrap of carton, a sheet of foam between every two. `door(w, h)` is the front of this kitchen. */
export function doorStack(s: Stage, door: (w: number, h: number) => Geo, paint: LitMaterial, n: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 19), foam: Geo[] = [], N = field2(seed + 8); let y = 0.004
  g.add(s.mesh(at(box(0.95, 0.005, 0.66, { bevel: 0, uv: [0.3, 0.2] }), 0, 0.0028, 0, 0, 0.06), s.mats.surface('kraft', { color: '#ecdfca' })))
  for (let i = 0; i < n; i++) { const w = i > n - 3 ? 0.36 : [0.42, 0.375, 0.4][i % 3], h = i > n - 3 ? 0.56 : 0.76 - 0.02 * (i % 2), t = 0.03 * (r() - 0.5), x = 0.02 * (r() - 0.5), z = 0.02 * (r() - 0.5), fw = 0.46, fl = 0.84
    // the sheet sticks out and droops at its ends
    const y1 = y; foam.push(skin(lines(-fl / 2, fl / 2, 0.03), lines(-fw / 2, fw / 2, 0.03), (u, v) => { const e = Math.max(Math.abs(u) - h / 2, Math.abs(v) - w / 2, 0); return { p: [u + x, Math.max(0.006, y1 + 0.001 + 0.0015 * N(u * 9 + i, v * 9, 2) - e * (0.35 + 0.5 * N(u * 4, v * 4 + i, 2))), v + z] } }, undefined, true)); y += 0.0035
    g.add(s.mesh(at(door(h, w), x, y + 0.01, z, -Math.PI / 2, 0, t), paint)); y += 0.0205 }
  const m = s.mats.copy(s.mats.plain({ color: '#eceeea', rough: 0.85 })); m.side = THREE.DoubleSide; g.add(s.mesh(merge4(foam), m)); return g
}
/** Outlet box still open: a hole in the panel, blue box behind it, stripped wires folded into it. Faces +z. */
export function openOutlet(s: Stage): THREE.Group {
  const g = new THREE.Group(), blue = s.mats.plain({ color: '#2c69b8', rough: 0.6 }); g.add(flat(s.mesh(at(box(0.052, 0.09, 0.0006, { bevel: 0 }), 0, 0, 0.0006), s.mats.plain({ color: '#10151b', rough: 0.95 }))), s.mesh(merge([-1, 1].flatMap((q) => [at(box(0.004, 0.096, 0.004, { bevel: 0 }), q * 0.027, 0, 0.001), at(box(0.058, 0.004, 0.004, { bevel: 0 }), 0, q * 0.046, 0.001)])), blue))
  for (const [c, p] of [['#e9e7e0', [[-0.012, 0.034, 0], [-0.016, 0.004, 0.016], [0.002, -0.022, 0.012], [0.014, 0, 0.008]]], ['#1c1d1f', [[0.01, 0.035, 0], [0.017, 0.006, 0.014], [-0.004, -0.028, 0.016]]], ['#b8773c', [[0, 0.036, 0], [0.002, 0.01, 0.02], [0.012, -0.018, 0.018]]]] as [string, V3[]][]) g.add(s.mesh(tube(p, 0.0016, { radial: 6 }), s.mats.plain({ color: c, rough: 0.5 }))); return g
}
/** Carton of oak flooring with one end torn open and some of the boards pulled out over the rows; its lid lies folded back. Boards run along x, open end toward +x. */
export function openPlanks(s: Stage, wood: LitMaterial, o: { L?: number; n?: number; seed?: number } = {}): THREE.Group {
  const g = new THREE.Group(), L = o.L ?? 1.98, H = 0.094, D = 0.212, r = rng((o.seed ?? 1) * 31), n = field2((o.seed ?? 1) + 12), K = 520, W = Math.round(L * K), art = print(s, 'oakcarton', W, Math.round((H + D) * K), 0.86, (x) => {
    const h = H * K, d = D * K; board(x, 0, 0, W, h, K, 6); board(x, 0, h, W, d, K, 3, false); x.globalAlpha = 0.88; for (const q of [0.03, 0.53]) { fill(x, '#2f4a3a', W * q, h * 0.2, W * 0.13, h * 0.6); word(x, 'WHITE OAK', W * (q + 0.065), h * 0.5, 20, '#ecdcbc'); word(x, '3/4 x 7-1/2   SELECT   PREFINISHED', W * (q + 0.145), h * 0.36, 15, INK, { align: 'left' }); word(x, 'NAIL DOWN   LET STAND 72 HOURS BEFORE LAYING', W * (q + 0.145), h * 0.68, 10, INK, { align: 'left' }) }
    word(x, 'WHITE OAK FLOORING', W * 0.3, h + d * 0.42, 40, INK); word(x, '3/4 x 7-1/2 in   23.3 SQ FT', W * 0.3, h + d * 0.74, 20, INK); glassMark(x, W * 0.62, h + d * 0.5, 46, INK); rainMark(x, W * 0.67, h + d * 0.55, 46, INK); upMark(x, W * 0.72, h + d * 0.5, 46, INK); x.globalAlpha = 1; thin(x, 0, 0, W, h + d, 8); x.save(); x.translate(W * 0.8, h + 12); x.rotate(0.03); fill(x, '#efeee9', 0, 0, 120, 70); word(x, 'OAK NATURAL', 60, 16, 14, '#161616'); bars(x, 14, 28, 92, 18, 4); word(x, 'LOT 0418-C', 60, 58, 10, '#161616'); x.restore() })
  const uv = (u: number, v: number): V2 => [(u + L / 2) / L, 1 - v / (H + D)], X = lines(-L / 2, L / 2, 0.04), wall = (q: 1 | -1) => skin(X, lines(0, H, 0.02), (u, v) => { const bow = 0.004 * Math.cos((u / L) * 3.1) * (v / H) + 0.003 * (n(u * 4, v * 6 + q, 2) - 0.5), rag = u > L / 2 - 0.02 ? 0 : 0; return { p: [u + rag, v, q * (D / 2 + bow)], t: uv(q > 0 ? u : -u, H - v) } }, undefined, q < 0)
  // the lid is slit along the middle and turned back to both sides
  const lid = (q: 1 | -1, tilt: number) => skin(X, lines(0, D / 2, 0.018), (u, v) => { const a = tilt + 0.25 * (n(u * 1.6, q, 2) - 0.5), cr = 0.006 * (n(u * 5, v * 9, 2) - 0.5); return { p: [u, H + v * Math.sin(a) + cr, q * (D / 2 + v * Math.cos(a))], t: uv(u, H + (q > 0 ? D / 2 - v : D / 2 + v)) } }, undefined, q > 0)
  g.add(s.mesh(merge4([wall(1), wall(-1), lid(1, 0.55), lid(-1, -0.18)]), art), s.mesh(merge([at(box(L, 0.004, D, { bevel: 0 }), 0, 0.002, 0), at(box(0.004, H - 0.004, D, { bevel: 0 }), -L / 2, H / 2, 0)]), s.mats.surface('kraft', { color: '#e9dcc6' })))
  const N = o.n ?? 3; s.field(box(2, 0.019, 0.189, { bevel: 0.0011, grain: 'x' }), wood, Array.from({ length: N }, (_, i) => { const l = i === N - 1 ? 1.42 : 1.9 - 0.05 * (i % 2); return { p: [i === N - 1 ? 0.36 : 0.02 * r(), 0.0142 + i * 0.0194 + (i === N - 1 ? 0.002 : 0), 0.004 * (r() - 0.5)] as V3, r: [0, i === N - 1 ? 0.02 : 0.004 * (r() - 0.5), 0] as V3, s: [l / 2, 1, 1] as V3, uv: [r() * 2.4, 0.1 + 0.2 * i] as V2, color: ['#f3e9da', '#ffffff', '#eadcc6'][i % 3] } }), {}, g)
  return g
}
/** What a broom brings together before the felt goes down: old felt and staples, plaster dust, splinters. Reach r */
export function sweepings(s: Stage, q0: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 17), n = field2(seed + 33), H = (x: number, z: number) => { const d = (Math.hypot(x, z * 1.35) / q0) * (0.62 + 0.85 * n(x * 8 + 3, z * 8, 3) + 0.35 * (n(x * 45, z * 45, 2) - 0.5)); return 0.034 * Math.max(0, 1 - d * d) ** 1.5 * (0.55 + 0.9 * n(x * 14, z * 14, 3)) }
  const pile = skin(lines(-q0 * 1.3, q0 * 1.3, 0.008), lines(-q0 * 1.1, q0 * 1.1, 0.008), (x, z) => { const k = 0.82 + 0.3 * (n(x * 40, z * 40, 2) - 0.5); return { p: [x, H(x, z) - 0.0012, z], c: [k, k * 0.98, k * 0.95] } }, undefined, true), m = s.mats.surface('plaster', { color: '#a08f76', vertexColors: true }); g.add(s.mesh(pile, m))
  const spread = (k: number): V3 => { const a = r() * 6.283, d = q0 * k * Math.sqrt(-Math.log(1 - 0.92 * r())) * 0.62, x = Math.cos(a) * d, z = Math.sin(a) * d * 0.8; return [x, Math.max(0, H(x, z) - 0.001), z] }
  s.field(metricUV(new THREE.TetrahedronGeometry(1, 0)), s.mats.surface('plaster', { color: '#cbbfae' }), Array.from({ length: 900 }, () => { const p = spread(1.5), k = 0.0012 + 0.005 * r() ** 3; return { p: [p[0], p[1] + k * 0.4, p[2]] as V3, r: [r() * 6, r() * 6, 0] as V3, s: [k * (1 + r()), k * 0.7, k] as V3, color: ['#ffffff', '#a98f6c', '#8f8576', '#d8c9b0'][Math.floor(r() * 4)] } }), { castShadow: false }, g)
  s.field(box(0.06, 0.0022, 0.006, { bevel: 0 }), s.mats.surface('pine'), Array.from({ length: 34 }, () => { const p = spread(1.2); return { p: [p[0], p[1] + 0.004, p[2]] as V3, r: [0.2 * (r() - 0.5), r() * 6, 0.25 * (r() - 0.5)] as V3, s: [0.4 + r(), 1, 0.5 + r()] as V3 } }), { uvJitter: [2, 0.6] }, g)
  s.field(box(0.03, 0.001, 0.022, { bevel: 0 }), s.mats.surface('felt'), Array.from({ length: 22 }, () => { const p = spread(1.1); return { p: [p[0], p[1] + 0.004, p[2]] as V3, r: [0.4 * (r() - 0.5), r() * 6, 0.4 * (r() - 0.5)] as V3, s: [0.5 + r(), 1, 0.5 + r()] as V3 } }), {}, g)
  s.field(box(0.013, 0.001, 0.001, { bevel: 0 }), s.mats.plain({ color: '#8f8a80', rough: 0.5, metal: 0.8 }), Array.from({ length: 70 }, () => { const p = spread(1.4); return { p: [p[0], p[1] + 0.0015, p[2]] as V3, r: [0, r() * 6, 0] as V3 } }), { castShadow: false }, g); return g
}
/** Tripod-free shorthand for the scene: scanned thing first, handmade one where scans are not loaded */
export { scan } from './scans'
/** Scrap of plywood laid over an open cabinet to work on: pencil lines, screw holes, a coffee ring */
export function plyScrap(s: Stage, w: number, d: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 41), dark = s.mats.plain({ color: '#5d4b38', rough: 0.95 }), ring = lathe([[0.034, 0], [0.0365, 0], [0.0365, 0.0003], [0.034, 0.0003]], 30)
  g.add(s.mesh(at(box(w, 0.0183, d, { bevel: 0.0006, uv: [seed * 0.37, seed * 0.21] }), 0, 0.00915, 0), s.mats.surface('subfloor', { color: '#f1e6d2' }))); g.add(flat(s.mesh(merge([at(ring, w * 0.31, 0.0183, -d * 0.28), ...Array.from({ length: 7 }, () => at(cyl(0.0022, 0.0022, 0.0004, 8), (r() - 0.5) * w * 0.9, 0.0185, (r() - 0.5) * d * 0.9)), at(box(w * 0.7, 0.0002, 0.0009, { bevel: 0 }), 0, 0.0185, d * 0.17, 0, 0.012), at(box(0.0009, 0.0002, d * 0.6, { bevel: 0 }), -w * 0.2, 0.0185, 0, 0, 0.02)]), dark))); return g
}
export { scraper, screwBox } from './paintgear'
export { mallet, trodPaper } from './fitout'
