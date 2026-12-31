import * as THREE from 'three'
import type { Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, extrude, lathe, merge, mergeGeometries, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { decal, print } from './paintgear'
import { moulded, mound } from './basement'
import { scan } from './scans'
import type { Stick } from './teardown'
import { fbm, film, vn } from './finishing'

/**
 * Building the deck: pressure-treated pine that differs from board to board, form tubes and concrete by the bag, the steel that holds a frame together,
 * and what a crew leaves lying about meanwhile. Wood is drawn dot by dot into one picture (rings, knots, checks, stamps, dirt). All names on things are invented.
 */
type Geo = THREE.BufferGeometry
type V2 = [number, number]
type RGB = [number, number, number]
type Ctx = CanvasRenderingContext2D
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const mix = (c: number[], r: number, g: number, b: number, k: number) => { c[0] += (r - c[0]) * k; c[1] += (g - c[1]) * k; c[2] += (b - c[2]) * k }
const dim = (c: number[], k: number) => { c[0] *= k; c[1] *= k; c[2] *= k }
const dots = (x: Ctx, x0: number, y0: number, w: number, h: number, f: (i: number, j: number, c: number[]) => void) => { const d = x.createImageData(w, h), p = d.data, c = [0, 0, 0, 255]; for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k += 4) { c[3] = 255; f(i, j, c); p[k] = c[0]; p[k + 1] = c[1]; p[k + 2] = c[2]; p[k + 3] = c[3] } x.putImageData(d, x0, y0) }
const ink = (x: Ctx, t: string, a: number, b: number, px: number, c: string, align: CanvasTextAlign = 'left', weight = 'bold') => { x.fillStyle = c; x.font = `${weight} ${px}px Arial, Helvetica, sans-serif`; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(t, a, b) }
/** `merge` of kit/geo drops the colours of the corners; this one keeps them */
const tinted = (l: Geo[]): Geo => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)))!

// ---- treated pine --------------------------------------------------------------------------------------

/** Twelve feet of board fill the width of the picture; six wide faces (2x10), eight narrow ones, and sawn ends */
const LONG = 3.66, PW = 2048, PH = 1536, WIDE = 0.235, FACE = 188, EDGE = 31, NF = 6, NE = 8, EY = NF * FACE + NE * EDGE, SQ = 112
const PINE: RGB[] = [[204, 186, 144], [184, 166, 122], [198, 177, 132], [173, 157, 115], [208, 189, 152], [189, 168, 120]]
/** Where in the log a board was: middle of the log above or below its own middle, how deep behind the face, how that runs out along it, width of a ring; knots: along, across, radius, how drawn out */
interface Log { y0: number; z0: number; tilt: number; ring: number; sd: number; knots: V4[] }
type V4 = [number, number, number, number]
const LOGS: Log[] = (() => { const r = rng(511); return PINE.map((_, k) => ({ y0: (r() - 0.5) * 0.09, z0: 0.03 + 0.05 * r(), tilt: (r() < 0.5 ? -1 : 1) * (0.005 + 0.02 * r()), ring: 0.0046 + 0.0028 * r(), sd: k * 9.1 + 3, knots: Array.from({ length: [2, 4, 1, 5, 2, 3][k] }, (_q, i): V4 => [((i + 0.15 + 0.7 * r()) / [2, 4, 1, 5, 2, 3][k]) * LONG, (r() - 0.5) * 0.21, 0.005 + 0.019 * r() ** 1.4, 1 + 0.9 * r()]) })) })()
/** How dark the late wood is at x along and y across, 0 to 1. Rings part round the knots; q[0]: how deep inside a knot, 0 at its rim, below 0 next to it; q[1]: which knot */
const grain = (o: Log, x: number, y: number, q: number[]) => {
  let s = y; q[0] = -1
  o.knots.forEach(([kx, ky, a, long], i) => { const dx = (x - kx) / long; if (Math.abs(dx) > a * 9) return; const dy = s - ky, g = a * 1.5 * Math.exp(-((dx / (a * 2.8)) ** 2)), e = Math.hypot(dx, dy) / a + 0.22 * (vn(Math.atan2(dy, dx) * 2.2 + 9, kx * 37 + 50) - 0.5); if (1 - e > q[0]) { q[0] = 1 - e; q[1] = i } s = ky + (dy < 0 ? -1 : 1) * Math.sqrt(Math.max(0, dy * dy - g * g)) })
  const z = o.z0 + o.tilt * x + 0.03 * (fbm(x * 0.7 + o.sd, o.sd) - 0.5), v = s - o.y0 + 0.012 * (vn(x * 1.1 + o.sd * 3, 5.5) - 0.5), r = Math.hypot(v, z) / o.ring + 0.5 * (vn(x * 2.6 + o.sd, s * 20 + 40) - 0.5), n = Math.floor(r), f = r - n
  return ss(0.3, 0.86, f) * ss(1, 0.95, f) * (0.5 + 0.75 * vn(n * 1.7 + 3, o.sd))
}
/** One dot of a board: `k` which one, u along and v across from its middle, metres; `wide` how broad the face is */
const pineDot = (c: number[], k: number, u: number, v: number, wide: number, log: Log, q: number[], edge = false) => {
  const [a, b, d] = PINE[k % NF], g = grain(log, u, v, q), s = k * 13.7 + (edge ? 200 : 0), h = v + wide / 2
  // early wood takes the green of the treatment, late wood stays amber
  c[0] = a; c[1] = b; c[2] = d; mix(c, a * 0.7, b * 0.57, d * 0.38, g * 0.74); dim(c, 0.93 + 0.1 * fbm(u * 1.7 + s, v * 30) + 0.05 * (vn(u * 11, v * 620 + s) - 0.5))
  // drying cracks: hair lines along the grain, open in the middle
  for (let i = 0; i < 4; i++) { const x0 = ((i + 0.2 + 0.6 * vn(i * 7, s)) / 4) * LONG, l = 0.05 + 0.2 * vn(i * 5, s + 3) ** 2, y0 = wide * 0.7 * (vn(i * 3, s + 9) - 0.5), e = Math.abs(v - y0 - 0.004 * (vn(u * 7, i + s) - 0.5)), t = 1 - Math.abs(u - x0) / l; if (t > 0 && e < 0.0011 * Math.sqrt(t) && vn(i, s + 20) > 0.4) dim(c, 0.42) }
  // still wet from the tank in places; run-off, and paler bars where the stickers lay
  const wet = ss(0.5, 0.72, fbm(u * 0.62 + s, v * 3 + 4) + (k === 3 || k === 1 ? 0.09 : 0)); mix(c, c[0] * 0.74, c[1] * 0.76, c[2] * 0.68, wet * 0.85); mix(c, 128, 134, 84, 0.2 * ss(0.55, 0.8, fbm(u * 0.9 + s + 31, v * 6)))
  if (k % 3 !== 2) { const p = (((u + k * 0.13) % 0.61) + 0.61) % 0.61, bar = ss(0.024, 0.017, Math.abs(p - 0.305 - 0.006 * (vn(v * 20, s) - 0.5))); mix(c, 218, 203, 166, bar * 0.62 * Math.max(0, vn(Math.floor((u + k * 0.13) / 0.61) * 3 + 1, s) - 0.45) * (0.35 + 1.1 * fbm(u * 22, v * 14 + s))) }
  // knots: dark rim, reddish heart, a crack across
  const w = q[0]; if (w > -0.45) { if (w < 0) { const t = 1 + w / 0.45; mix(c, 128, 82, 42, 0.62 * t * t) } else { const [kx, ky] = log.knots[q[1]], loose = (q[1] + k) % 3 === 0, y = v - ky, x = u - kx, m = 0.86 + 0.16 * Math.sin(w * 22) * (1 - w) + 0.12 * (vn(x * 700, y * 700) - 0.5), turn = q[1] * 2.1 + k, along = x * Math.cos(turn) + y * Math.sin(turn); mix(c, (loose ? 98 : 142) * m, (loose ? 60 : 90) * m, (loose ? 36 : 50) * m, 0.94); mix(c, 54, 34, 22, ss(0.26, 0.04, w) * (loose ? 0.95 : 0.6)); if (along > -0.002 && Math.abs(y * Math.cos(turn) - x * Math.sin(turn) + 0.0028 * (vn(along * 260, q[1]) - 0.5)) < 0.00075 * w) dim(c, 0.5) } }
  // hands, boots, mud and the forks of the lumber yard's truck
  const dirt = ss(0.6, 0.76, fbm(u * 2.6 + s + 60, v * 9 + 60)); mix(c, 112, 92, 68, 0.36 * dirt * (0.5 + 0.7 * vn(u * 90, v * 90))); if (vn(u * 210 + s, v * 330) > 0.972) dim(c, 0.8)
  const e = Math.min(h, wide - h); if (e < 0.0035) dim(c, 0.84 + 0.16 * (e / 0.0035))
  // wane: a strip of the bark side left on an edge
  if (!edge && (k === 1 || k === 4)) { const wn = 0.022 * ss(0.56, 0.74, fbm(u * 1.1 + k * 3, 3)) - 0.003 + 0.004 * vn(u * 50, k), l = wide - h; if (l < wn) { const t = 0.72 + 0.5 * vn(u * 80, v * 420); c[0] = 122 * t; c[1] = 92 * t; c[2] = 60 * t; if (wn - l < 0.0015) dim(c, 0.68) } }
}
/** Pressure-treated southern pine as it comes off one lift at the yard. No two faces alike. */
export const treated = (s: Stage): LitMaterial => {
  const m = print(s, 'treated-pine', PW, PH, 0.84, (x) => {
    const q = [0, 0], r = rng(29); for (let k = 0; k < NF; k++) dots(x, 0, k * FACE, PW, FACE, (i, j, c) => pineDot(c, k, ((i + 0.5) / PW) * LONG, (0.5 - (j + 0.5) / FACE) * WIDE, WIDE, LOGS[k], q))
    for (let k = 0; k < NE; k++) { const o = LOGS[(k + 2) % NF], log = { ...o, y0: 0.05 + 0.03 * (k % 3), z0: 0.02, tilt: 0.002, sd: k + 50, knots: o.knots.slice(0, 2).map(([a, , b, d]): V4 => [(a + 0.4 * k) % LONG, 0.006, Math.min(0.011, b * 0.8), d]) }; dots(x, 0, NF * FACE + k * EDGE, PW, EDGE, (i, j, c) => pineDot(c, k, ((i + 0.5) / PW) * LONG, (0.5 - (j + 0.5) / EDGE) * 0.038, 0.038, log, q, true)) }
    // sawn ends: rings, marks of the blade; heart wood the treatment did not reach is paler
    const end = (x0: number, y0: number, w: number, h: number, W: number, H: number, k: number) => dots(x, x0, y0, w, h, (i, j, c) => { const [a, b, d] = PINE[k % NF], o = LOGS[k % NF], u = ((i + 0.5) / w - 0.5) * W, v = ((j + 0.5) / h - 0.5) * H, R = Math.hypot(u - o.y0, v + o.z0 * 0.7) / 0.0052, f = R - Math.floor(R), core = ss(0.05, 0.018, Math.min(W / 2 - Math.abs(u), 9) < 0 ? 9 : Math.hypot(u * 0.4, v - 0.004)); c[0] = a * 0.8; c[1] = b * 0.79; c[2] = d * 0.7; mix(c, a * 0.95, b * 0.85, d * 0.72, core * 0.4); dim(c, 1 - 0.3 * ss(0.4, 0.9, f)); dim(c, 0.94 + 0.09 * Math.sin((u * 0.5 + v) * 1500 + 3 * vn(u * 60, v * 60))); if (vn(u * 60 + k * 9, v * 14) > 0.86) dim(c, 0.6); if (k % 2) mix(c, 104, 132, 92, 0.32 * ss(0.3, 0.6, fbm(u * 30, v * 30 + k))) })
    for (let k = 0; k < 8; k++) end(k * (FACE + 6), EY + 2, FACE, EDGE, WIDE, 0.038, k); for (let k = 0; k < 6; k++) end(k * (SQ + 6), EY + EDGE + 8, SQ, SQ, 0.14, 0.14, k + 1)
    // the grader's stamp, once or twice on a board and seldom straight, thin where the wheel skipped; the lumber crayon of the yard
    for (let k = 0; k < NF; k++) for (const u of [[0.5, 2.5], [1.55], [0.95, 3.05], [2.2], [0.35, 1.9], [2.75]][k]) {
      x.save(); x.translate((u / LONG) * PW, (k + 0.5) * FACE + (r() - 0.5) * 60); x.scale(PW / LONG / 800, 1); x.rotate((r() < 0.5 ? Math.PI : 0) + (r() - 0.5) * 0.07); x.globalAlpha = 0.42 + 0.24 * r(); const c = '#2d2933'; x.strokeStyle = c; x.lineWidth = 3; x.beginPath(); x.ellipse(-112, 0, 25, 21, 0, 0, 6.3); x.stroke(); ink(x, 'TVG', -112, 0, 18, c, 'center'); ink(x, ['No.2', 'No.2 PRIME', 'No.1'][k % 3], -78, -15, 25, c); ink(x, 'SYP  KD19', -78, 11, 21, c); ink(x, `MILL ${318 + 41 * k}`, 66, 11, 18, c)
      x.globalCompositeOperation = 'destination-over'; x.restore()
    }
    for (const [k, u, t] of [[1, 2.9, '16'], [3, 0.5, 'X'], [5, 1.2, '12']] as [number, number, string][]) { x.save(); x.translate((u / LONG) * PW, (k + 0.5) * FACE + 10); x.rotate(-0.12); x.globalAlpha = 0.6; ink(x, t, 0, 0, 74, '#2f58a8', 'center', 'italic'); x.restore() }
  }); m.vertexColors = true; return m
}

export interface Timber {
  l: number; /** Height across and thickness; a 2x10 unless told otherwise */ w?: number; t?: number
  /** Its middle, and how it is turned: along x, wide face toward z */ p: V3; r?: V3; /** Turned by a matrix instead */ m?: THREE.Matrix4
  /** Which board of the picture, and where along it this piece was cut */ k: number; u?: number; tone?: string
  /** Crown (up in the middle), crook and twist, metres and radians: how straight it is not */ bow?: number; crook?: number; twist?: number
}
/** One length of lumber: edges eased by the planer, a little out of true, ends sawn */
function timber(o: Timber): Geo {
  const { l, w = WIDE, t = 0.038, k, bow = 0, crook = 0, twist = 0 } = o, r = rng(k * 131 + Math.round(l * 1000) + Math.round((o.p[0] + o.p[2]) * 100)), u0 = o.u ?? r() * LONG, pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], C = new THREE.Color(o.tone ?? '#ffffff'), c = Math.min(0.0034, t * 0.09), h = Math.SQRT1_2
  // stations: often enough to bend, and one where the picture is folded back on itself
  const X = Array.from({ length: Math.max(2, Math.ceil(l / 0.4) + 1) }, (_, i, a = Math.max(1, Math.ceil(l / 0.4))) => (i / a) * l); for (let f = LONG; f < u0 + l; f += LONG) if (f > u0 + 0.01 && f < u0 + l - 0.01) X.push(f - u0); X.sort((a, b) => a - b)
  const U = (x: number) => { const q = ((u0 + x) / LONG) % 2; return q > 1 ? 2 - q : q }, put = (x: number, y: number, z: number, n: V3, a: number, b: number) => { const e = x / l, q = 4 * e * (1 - e), g = twist * (e - 0.5), cg = Math.cos(g), sg = Math.sin(g); pos.push(x - l / 2, y * cg - z * sg + bow * q, z * cg + y * sg + crook * q); nor.push(...n); uv.push(a, b); col.push(C.r, C.g, C.b); return pos.length / 3 - 1 }
  for (const [ny, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as V2[]) {
    const wide = nz !== 0, across = wide ? w : t, half = across / 2, out = (wide ? t : w) / 2, face = across > 0.06, K = face ? (k + (nz < 0 ? 3 : ny > 0 ? 1 : ny < 0 ? 4 : 0)) % NF : (k * 3 + (ny > 0 ? 1 : 6)) % NE, y0 = face ? K * FACE : NF * FACE + K * EDGE, hh = face ? FACE : EDGE, share = Math.min(1, across / (face ? WIDE : 0.038)), slip = face ? (1 - share) * r() : 0, V = (e: number) => 1 - (y0 + 1 + (hh - 2) * (slip + share * Math.min(1, Math.max(0, 0.5 - e / across)))) / PH
    const n0 = pos.length / 3, P = [[-half + c * 0.3, out - c * 0.7, -1], [-half + c, out, 0], [half - c, out, 0], [half - c * 0.3, out - c * 0.7, 1]]
    for (const x of X) for (const [e, d, tilt] of P) { const y = wide ? e : ny * d, z = wide ? nz * d : e * ny, n: V3 = tilt ? (wide ? [0, tilt * h, nz * h] : [0, ny * h, tilt * ny * h]) : [0, ny, nz]; put(x, y, z, n, U(x), V(e)) }
    for (let j = 0; j < X.length - 1; j++) for (let e = 0; e < 3; e++) { const a = n0 + j * 4 + e, b = a + 4; if (nz > 0) idx.push(a, b, b + 1, a, b + 1, a + 1); else idx.push(a, b + 1, b, a, a + 1, b + 1) }
  }
  for (const q of [0, 1]) { const n0 = pos.length / 3, sq = t > 0.06, K = (k + q * 2) % (sq ? 6 : 8), x0 = K * ((sq ? SQ : FACE) + 6), y0 = sq ? EY + EDGE + 8 : EY + 2, pw = sq ? SQ : FACE * Math.min(1, w / WIDE), ph = sq ? SQ : EDGE; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(q * l, a * (w / 2 - c * 0.3), b * (t / 2 - c * 0.3), [q ? 1 : -1, 0, 0], (x0 + 2 + ((a + 1) / 2) * (pw - 4)) / PW, 1 - (y0 + 2 + ((b + 1) / 2) * (ph - 4)) / PH); idx.push(...(q ? [n0, n0 + 1, n0 + 2, n0, n0 + 2, n0 + 3] : [n0, n0 + 2, n0 + 1, n0, n0 + 3, n0 + 2])) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx)
  return o.m ? g.applyMatrix4(o.m) : at(g, ...o.p, ...(o.r ?? [0, 0, 0]))
}
/** Any number of boards, all in one piece of geometry */
export const lumber = (s: Stage, l: Timber[]): THREE.Mesh => s.mesh(tinted(l.map(timber)), treated(s))
/** A board between two points, wide face upright */
export const between = (a: V3, b: V3, o: Omit<Timber, 'l' | 'p'>): Timber => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), x = d.clone().normalize(), z = new THREE.Vector3().crossVectors(x, new THREE.Vector3(0, 1, 0)).normalize(), y = new THREE.Vector3().crossVectors(z, x); return { ...o, l: d.length(), p: [0, 0, 0], m: new THREE.Matrix4().makeBasis(x, y, z).setPosition(A.addScaledVector(d, 0.5)) } }
/** The same for framing lumber of kit/teardown (white, untreated: props, stakes and braces that go back on the truck). `flat`: lies on its wide face */
export const spf = (a: V3, b: V3, k: number, o: Partial<Stick> & { flat?: boolean } = {}): Stick => { const { flat, ...rest } = o, A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), x = d.clone().normalize(), up = Math.abs(x.y) > 0.98 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), h = new THREE.Vector3().crossVectors(x, up).normalize(), v = new THREE.Vector3().crossVectors(h, x), m = flat ? new THREE.Matrix4().makeBasis(x, v, h) : new THREE.Matrix4().makeBasis(x, h.clone().negate(), v), e = new THREE.Euler().setFromRotationMatrix(m), c = A.addScaledVector(d, 0.5); return { l: d.length(), p: [c.x, c.y, c.z], r: [e.x, e.y, e.z], k, ...rest } }

// ---- concrete by the bag -------------------------------------------------------------------------------

/** Spiral-wound cardboard: a seam every foot, ink of the maker wound round with it, wax inside */
const cardboard = (s: Stage) => print(s, 'form-tube', 1024, 1024, 0.94, (x) => {
  dots(x, 0, 0, 1024, 720, (i, j, c) => { const u = i / 1024, v = (j / 720) * 1.3, q = v / 0.32 + u, n = Math.floor(q), f = q - n; c[0] = 171; c[1] = 139; c[2] = 101; dim(c, 0.9 + 0.13 * vn(n * 3.3 + 1, 5) + 0.09 * (vn(i * 0.9 + j * 0.16, j * 0.9 - i * 0.16) - 0.5) + 0.1 * (fbm(u * 14, v * 11) - 0.5)); if (f < 0.012) dim(c, 0.55); else if (f < 0.05) dim(c, 1.07); else if (f > 0.975) dim(c, 0.86); mix(c, 132, 102, 72, 0.3 * ss(0.45, 0.85, fbm(u * 5 + 7, v * 4))); const wet = ss(0.24, 0.02, v + 0.16 * fbm(u * 9, 3)); mix(c, 98, 72, 50, 0.6 * wet); mix(c, 120, 88, 60, 0.45 * ss(0.62, 0.86, fbm(u * 17, v * 9 + 5)) * (0.4 + vn(u * 90, v * 60))) })
  const word = (dx: number, v: number, t: string, px: number) => { for (const o of [-1024, 0, 1024]) { x.save(); x.translate(dx + o, (v / 1.3) * 720); x.rotate(-Math.atan2(0.32 / 1.3 * 720, 1024)); x.globalAlpha = 0.72; ink(x, t, 0, 0, px, '#2b4436'); x.restore() } }
  for (let n = 0; n < 6; n++) { const v = 0.32 * n + 0.17 - 0.32 * 0.1; word(90, v, 'BUILDER\u2019S FORM TUBE', 38); word(640, v - 0.155, `${n % 2 ? 'KEEP DRY' : 'BRACE BEFORE POURING'}  \u00b7  4 FT`, 22) }
  dots(x, 0, 724, 1024, 236, (i, j, c) => { const u = i / 1024, v = (j / 236) * 1.3, q = v / 0.26 + u + 0.3, f = q - Math.floor(q); c[0] = 146; c[1] = 116; c[2] = 82; dim(c, 0.88 + 0.16 * fbm(u * 16, v * 12)); if (f < 0.02) dim(c, 0.62) })
  dots(x, 0, 964, 1024, 60, (i, j, c) => { c[0] = 196; c[1] = 164; c[2] = 124; dim(c, 0.72 + 0.4 * vn(i * 0.12, j * 0.55) + 0.1 * vn(i * 0.9, j)) })
})
/** Form tube standing on y = 0, open at both ends, the edges as rough as a hand saw leaves cardboard. `rag`: how uneven the top is, metres; `sag`: how far it has gone oval lying down */
export function formTube(s: Stage, R: number, l: number, o: { seed?: number; rag?: number; sag?: number } = {}): THREE.Mesh {
  const { seed = 1, rag = 0.0035, sag = 0 } = o, N = 80, J = 6, T = 0.0065, pos: number[] = [], uv: number[] = [], idx: number[] = [], edge = (a: number, e: number) => 2 * rag * (0.6 * vn(Math.cos(a) * 3 + seed, Math.sin(a) * 3 + e) + 0.4 * vn(a * 9 + e, seed) - 0.5)
  const band = (r: number, vt: number, vb: number, out: boolean) => { const n0 = pos.length / 3; for (let j = 0; j <= J; j++) for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, y = (j / J) * l + (j === J ? edge(a, 5) : j ? 0 : edge(a, 9)); pos.push(Math.cos(a) * r * (1 + sag), y, Math.sin(a) * r * (1 - sag)); uv.push(1 - i / N + seed * 0.37, vb + ((vt - vb) * Math.min(1.3, y + 0.05)) / 1.3) } for (let j = 0; j < J; j++) for (let i = 0; i < N; i++) { const a = n0 + j * (N + 1) + i, b = a + N + 1; if (out) idx.push(a, b, b + 1, a, b + 1, a + 1); else idx.push(a, b + 1, b, a, a + 1, b + 1) } }
  band(R, 1, 1 - 716 / 1024, true); band(R - T, 1 - 726 / 1024, 1 - 958 / 1024, false)
  for (const top of [true, false]) { const n0 = pos.length / 3; for (let i = 0; i <= N; i++) for (const q of [0, 1]) { const a = (i / N) * Math.PI * 2, r = R - q * T; pos.push(Math.cos(a) * r * (1 + sag), (top ? l : 0) + edge(a, top ? 5 : 9), Math.sin(a) * r * (1 - sag)); uv.push(i / N, 1 - (968 + 48 * q) / 1024) } for (let i = 0; i < N; i++) { const a = n0 + i * 2; if (top) idx.push(a, a + 1, a + 3, a, a + 3, a + 2); else idx.push(a, a + 3, a + 1, a, a + 2, a + 3) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = cardboard(s); if (m.map) m.map.wrapS = THREE.RepeatWrapping; return s.mesh(g, m)
}
/** Footing after the tube has been stripped: floated top with stones showing through, seams of the tube in its side, clay smeared on. Top at y = 0. */
export function pier(s: Stage, R: number, l: number, seed = 1): THREE.Mesh {
  const m = print(s, 'pier', 768, 1024, 0.93, (x) => {
    dots(x, 0, 0, 768, 768, (i, j, c) => { const u = i / 384 - 1, v = j / 384 - 1, d = Math.hypot(u, v), a = Math.atan2(v - 0.1, u + 0.15); c[0] = 141; c[1] = 137; c[2] = 127; dim(c, 0.86 + 0.22 * fbm(u * 3 + 5, v * 3 + 5) + 0.1 * (vn(i * 0.45, j * 0.45) - 0.5) + 0.06 * (vn(Math.hypot(u + 0.15, v - 0.1) * 60, a * 1.6 + 9) - 0.5)); mix(c, 178, 174, 163, 0.4 * ss(0.45, 0.8, fbm(u * 4 + 30, v * 4))); const g = vn(u * 26 + 60, v * 26 + 60); if (g > 0.86) mix(c, 116, 106, 94, ss(0.86, 0.92, g) * 0.75); if (vn(u * 70 + 90, v * 70) > 0.93) dim(c, 0.52); mix(c, 126, 92, 64, 0.55 * ss(0.42, 0.85, fbm(u * 5 + 70, v * 5 + 3) + 0.22 * ss(0.6, 1, d)) * (0.5 + 0.7 * vn(u * 40, v * 40))); if (d > 0.965) dim(c, 0.86) })
    dots(x, 0, 772, 768, 252, (i, j, c) => { const u = i / 768, h = j / 252, q = h * 1.4 + u, f = q - Math.floor(q); c[0] = 137; c[1] = 133; c[2] = 123; dim(c, 0.86 + 0.2 * fbm(u * 12, h * 5) + 0.08 * (vn(i * 0.4, j * 0.4) - 0.5)); if (f < 0.02) dim(c, 1.12); if (vn(u * 110, h * 34) > 0.9) dim(c, 0.5); mix(c, 122, 82, 54, 0.85 * ss(0.32, 0.95, h * 1.2 + 0.5 * (fbm(u * 18, h * 4) - 0.5))) })
  })
  const N = 72, prof: [number, number, number][] = [[R, -l, 0], [R, -0.05, 0], [R + 0.0006, -0.012, 0], [R - 0.004, -0.002, 0]], pos: number[] = [], uv: number[] = [], idx: number[] = []
  prof.forEach(([r, y]) => { for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, k = 1 + 0.004 * (vn(Math.cos(a) * 9 + seed, y * 30 + Math.sin(a) * 9) - 0.5); pos.push(Math.cos(a) * r * k, y - (y > -0.003 ? 0.007 * ss(0.8, 0.9, vn(a * 6, seed)) : 0), Math.sin(a) * r * k); uv.push((i / N) * 0.999, 1 - (776 + 244 * Math.min(1, -y / 0.16)) / 1024) } })
  for (let j = 0; j < 3; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, b + 1, a, b + 1, a + 1) }
  const n0 = pos.length / 3, K = 9; for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, r = (R - 0.004) * (1 - k / K), x = Math.cos(a) * r, z = Math.sin(a) * r, e = 0.006 * (vn(x * 13 + seed * 5, z * 13 + 20) - 0.5) + 0.003 * (vn(x * 60 + 40, z * 60 + seed) - 0.5); pos.push(x, -0.002 + (k ? e : -0.007 * ss(0.8, 0.9, vn(a * 6, seed))), z); uv.push(0.5 + (x / R) * 0.49, 1 - (384 + (z / R) * 376) / 1024) }
  for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const a = n0 + k * (N + 1) + i, b = a + N + 1; idx.push(a, b, b + 1, a, b + 1, a + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return s.mesh(g, m)
}
/** `left` of the thirty-five 80 lb bags that come on a 48 x 40 pallet: five to a course, every other course turned round so the stack ties itself. Null without the scan. */
export function bagLoad(s: Stage, left: number, seed = 1): THREE.Group | null {
  const r = rng(seed * 17), g = new THREE.Group(), H = 0.128, TINT = ['#ece5da', '#d8cfc1', '#e4dccf', '#cec5b7', '#f0eadf', '#dcd4c7']
  const kind = TINT.map((tint, i) => { const o = scan(s, 'bag-concrete', { tint, size: [0.985, 0.9, 0.985] }); if (!o) return null; const a = i * 3.7; return [0, 1].map((top) => moulded(s, o, 0.03, ([x, y, z]) => { const t = Math.min(1, y / 0.13), u = Math.abs(z) / 0.3, w = Math.abs(x) / 0.2; return [x * (1 + 0.05 * t * (1 - t) * 4 * vn(z * 6 + a, 3)), Math.max(0.0008, y + t * (0.02 * (vn(x * 5 + a, z * 5) - 0.5) + 0.004 * (1 - Math.abs(2 * vn(x * 16 + a, z * 9 + a) - 1)) ** 3) - (top ? 0 : 0.012 * t * (1 - w * w) * (1 - u * u)) - 0.012 * (u ** 3 + 0.4 * w ** 3)), z + 0.012 * t * (vn(x * 6 + 4, a) - 0.5)] })) })
  if (!kind[0]) return null
  for (let i = 0; i < left; i++) { const l = Math.floor(i / 5), e = i % 5, f = l % 2 ? -1 : 1, long = e > 2, o = kind[Math.floor(r() * 6)]![i + 5 >= left ? 1 : 0].clone(); o.position.set((long ? (e - 3.5) * 0.605 : (e - 1) * 0.402) + 0.016 * (r() - 0.5), l * H, f * (long ? 0.3 : -0.2) + 0.018 * (r() - 0.5)); o.rotation.y = (long ? Math.PI / 2 : 0) + (r() < 0.5 ? Math.PI : 0) + 0.07 * (r() - 0.5); g.add(o) } return g
}
/** The bag being used: slit across, folded back, grey powder run out of its mouth. Lies along z, mouth at +z. Null without the scan. */
export function openBag(s: Stage, powder: LitMaterial, seed = 1): THREE.Group | null {
  const o = scan(s, 'bag-concrete', { tint: '#ddd5c8' }); if (!o) return null; const g = new THREE.Group()
  g.add(moulded(s, o, 0.016, ([x, y, z]) => { const t = Math.min(1, y / 0.15), e = ss(-0.05, 0.24, z), full = 1 - 0.74 * e, f = (1 - Math.abs(2 * vn(x * 22 + seed, z * 15) - 1)) ** 3; return [x * (1 + 0.14 * e), Math.max(0.001, y * full + t * (0.02 * e * vn(x * 18, z * 14 + seed) + 0.012 * f * (0.4 + e))), z] }, { both: true, drop: ([x, y, z]) => z > 0.215 + 0.024 * (vn(x * 26, y * 30 + seed) - 0.5) }))
  const h = mound(s, 0.13, 0.12, 0.05, powder, { seed: seed + 4, clods: 60, size: 0.005 }); h.position.set(0.01, 0.002, 0.25); g.add(h); return g
}
/** Concrete slopped on the ground: flat pats with a ragged edge, small ones flung further. `h` is the height of the ground (below -90: none there), `list` x, z, reach, how many. */
export function spatter(s: Stage, m: LitMaterial, h: (x: number, z: number) => number, list: [number, number, number, number][], seed = 1, o: { skirt?: number; size?: number } = {}): THREE.Mesh {
  const r = rng(seed * 7 + 1), P: number[] = [], I: number[] = [], pat = (x: number, z: number, R: number, t: number) => { const N = 40, a0 = r() * 9, n0 = P.length / 3, st = 1 + r() * 0.7, w = r() * 6.28, c = Math.cos(w), d = Math.sin(w); if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([u, v]) => h(x + u * R * 1.6, z + v * R * 1.6) < -90)) return; for (const [k, up] of [[0, 1], [0.45, 1], [0.8, 0.8], [0.97, 0.3], [1.02, -1]]) for (let i = 0; i < N; i++) { const a = (i / N) * 6.2832, q = R * k * (0.7 + 0.42 * vn(Math.cos(a) * 1.3 + a0, Math.sin(a) * 1.3 + 7) + 0.3 * (vn(Math.cos(a) * 3.1 + a0, Math.sin(a) * 3.1 + 9) - 0.5)), u = q * Math.cos(a) * st, v = q * Math.sin(a), X = x + u * c - v * d, Z = z + u * d + v * c; P.push(X, h(X, Z) + (up < 0 ? -(o.skirt ?? 0.012) : 0.0022 + t * up * (0.7 + 0.6 * vn(X * 40, Z * 40))), Z) } for (let k = 0; k < 4; k++) for (let i = 0; i < N; i++) { const a = n0 + k * N + i, b = n0 + k * N + ((i + 1) % N); I.push(a, b, a + N, b, b + N, a + N) } }
  for (const [x, z, R, n] of list) for (let i = 0; i < n; i++) { const a = r() * 6.28, d = R * r() ** 0.7, k = 1 - 0.75 * (d / R); pat(x + Math.cos(a) * d, z + Math.sin(a) * d, (0.006 + 0.075 * r() ** 4) * k * (o.size ?? 1), (0.0015 + 0.007 * r() * k) * (o.size ?? 1)) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return s.mesh(metricUV(g), m)
}
/** Scanned steel barrow with fresh concrete in it and slopped over its rim, and the mixing hoe left lying in it. Wheel at +x. Null without the scan. */
export function mixBarrow(s: Stage, wet: LitMaterial, pebble: (pts: V3[], size: number, g: THREE.Object3D) => void): THREE.Group | null {
  const o = scan(s, 'wheelbarrow-used', { tint: '#cfc9bf' }); if (!o) return null; const g = new THREE.Group(), r = rng(77), P: number[] = [], I: number[] = [], pts: V3[] = [], K = 22, N = 72; g.add(o)
  // the pan at this height, corners rounded; heaped toward the wheel where the mixer dropped it
  const Y = (x: number, z: number) => 0.402 + 0.03 * Math.exp(-(((x - 0.3) / 0.2) ** 2 + (z / 0.17) ** 2)) + 0.034 * (fbm(x * 9 + 4, z * 9 + 4) - 0.5) + 0.012 * (vn(x * 42, z * 42) - 0.5) - 0.02 * Math.exp(-(((x + 0.02) / 0.07) ** 2 + ((z - 0.04) / 0.1) ** 2))
  for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) { const a = (i / N) * 6.2832, c = Math.cos(a), d = Math.sin(a), q = (k / K) / (Math.abs(c) ** 6 + Math.abs(d) ** 6) ** (1 / 6), x = 0.215 + 0.342 * c * q, z = 0.268 * d * q; P.push(x, Y(x, z), z); if (k > 1 && k < K - 1 && r() < 0.16) pts.push([x, Y(x, z), z]) }
  for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const a = k * (N + 1) + i, b = a + N + 1; I.push(a, a + 1, b, b, a + 1, b + 1) }
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeVertexNormals(); g.add(s.mesh(metricUV(q), wet)); pebble(pts, 0.012, g)
  const h = hoe(s, wet); h.position.set(0.24, 0.417, 0.06); h.rotation.set(0, 0.08, -0.075); g.add(h); return g
}
/** Mortar hoe: long ash handle gone grey, blade with two holes, caked. Blade at the origin, handle along -x and a little up. */
export function hoe(s: Stage, wet: LitMaterial): THREE.Group {
  const g = new THREE.Group(), blade = extrude([[-0.125, -0.075], [0.125, -0.075], [0.12, 0.05], [0.07, 0.075], [-0.07, 0.075], [-0.12, 0.05]], 0.002, { holes: [-0.052, 0.052].map((c) => Array.from({ length: 20 }, (_, i): V2 => [c + 0.026 * Math.cos(-i * 0.314), -0.012 + 0.026 * Math.sin(-i * 0.314)])) }); blade.rotateY(Math.PI / 2).rotateZ(-0.35)
  g.add(s.mesh(at(cyl(0.0145, 0.0165, 1.42, 16, 'x'), -0.76, 0.062, 0), s.mats.surface('pineOld', { color: '#cbbda6' })), s.mesh(merge([blade, tube([[0.02, 0.05, 0], [-0.03, 0.072, 0], [-0.09, 0.062, 0]], 0.0075, { radial: 10 }), at(cyl(0.0195, 0.0195, 0.11, 16, 'x'), -0.1, 0.062, 0)]), s.mats.plain({ color: '#5c5a56', rough: 0.55, metal: 0.7 }))); const c = softBox(0.03, 0.09, 0.2, 0.014), p = c.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + 0.012 * (vn(p.getY(i) * 40, p.getZ(i) * 40) - 0.5), p.getY(i) + 0.03 * (vn(p.getZ(i) * 22, 4) - 0.5), p.getZ(i)); c.computeVertexNormals(); g.add(s.mesh(at(metricUV(c), 0.004, -0.02, 0, 0, 0, -0.35), wet)); return g
}
/** Magnesium hand float with a wooden grip, cement dried on both */
export function magFloat(s: Stage, wet: LitMaterial): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(merge([at(softBox(0.4, 0.009, 0.082, 0.004), 0, 0.0045, 0), at(box(0.37, 0.006, 0.006), 0, 0.012, 0.026), at(box(0.37, 0.006, 0.006), 0, 0.012, -0.026), ...[-0.065, 0.065].map((x) => at(cyl(0.0055, 0.008, 0.036, 12), x, 0.027, 0))]), s.mats.plain({ color: '#8f908c', rough: 0.62, metal: 0.55 })), s.mesh(at(softBox(0.17, 0.026, 0.03, 0.012), 0, 0.055, 0), s.mats.surface('pineOld', { color: '#c9a478' })))
  g.add(spatter(s, wet, (x, z) => (Math.abs(x) < 0.195 && Math.abs(z) < 0.04 ? 0.0088 : -99), [[0.08, 0, 0.1, 40], [-0.12, 0.01, 0.07, 26]], 12, { skirt: 0.0005, size: 0.42 })); return g
}

// ---- steel -----------------------------------------------------------------------------------------------

type Ax = 'x' | 'y' | 'z'
/** Head of a connector nail, a little domed; of a hex bolt with its washer */
const nail = (x: number, y: number, z: number, d: Ax, r = 0.0044): Geo => at(cyl(r * 0.72, r, 0.0022, 10), x, y, z, d === 'z' ? Math.PI / 2 : 0, 0, d === 'x' ? Math.PI / 2 : 0)
const hexHead = (x: number, y: number, z: number, d: Ax, r = 0.0115): Geo[] => [at(cyl(r * 1.75, r * 1.75, 0.0025, 22, d), x, y, z), at(cyl(r, r, 0.017, 6, d), x, y, z)]
/** Post base for a post of width `w`, y = 0 on the concrete: two straps up its sides, a folded seat that holds the end grain an inch clear, one bolt right through, nails */
export function postBase(w: number): Geo {
  const h = w > 0.12 ? 0.165 : 0.14, d = w * 0.88, x = w / 2 + 0.0016, l: Geo[] = [at(box(w, 0.003, d, { bevel: 0.0006 }), 0, 0.0015, 0), at(box(w - 0.002, 0.0028, d * 0.92, { bevel: 0.0005 }), 0, 0.0262, 0), ...[-1, 1].map((q) => at(box(0.0028, 0.024, d * 0.92, { bevel: 0.0004 }), q * (w / 2 - 0.012), 0.0135, 0)), ...hexHead(0, 0.0105, 0, 'y', 0.0145)]
  const strap = extrude([[-d / 2, 0], [d / 2, 0], [d / 2, h * 0.6], [d / 2 - 0.012, h - 0.004], [d / 2 - 0.02, h], [-d / 2 + 0.02, h], [-d / 2 + 0.012, h - 0.004], [-d / 2, h * 0.6]], 0.003).rotateY(Math.PI / 2)
  for (const q of [-1, 1]) { l.push(at(strap.clone(), q * x, 0, 0), ...hexHead(q * (x + 0.002), 0.07, 0, 'x')); for (const [z, y] of [[-0.36, 0.052], [0.36, 0.052], [-0.36, 0.092], [0.36, 0.092], [-0.2, 0.125], [0.2, 0.125], [0, 0.112]]) l.push(nail(q * (x + 0.0024), y * (h / 0.165) + 0.008, z * d, 'x')) }
  return metricUV(merge(l), 'y')
}
/** Cap that ties a triple 2x10 to a 6x6, y = 0 on the bearing: below, straps on the post; a fold inward to the narrower beam; straps up its faces */
export function postCap(): Geo {
  const l: Geo[] = []; for (const q of [-1, 1]) {
    l.push(at(box(0.132, 0.108, 0.003, { bevel: 0.0008 }), 0, -0.053, q * 0.0717), at(box(0.186, 0.003, 0.0165, { bevel: 0.0006 }), 0, 0.0005, q * 0.0655), at(box(0.186, 0.124, 0.003, { bevel: 0.0008 }), 0, 0.062, q * 0.0588))
    for (const x of [-0.045, 0, 0.045]) for (const y of [-0.03, -0.082]) l.push(nail(x + (y < -0.05 ? 0.012 : 0), y, q * 0.0742, 'z')); for (const x of [-0.075, -0.028, 0.028, 0.075]) for (const y of [0.026, 0.058, 0.096]) if (Math.abs(x) > 0.05 || y > 0.04) l.push(nail(x, y + 0.004 * Math.sign(x), q * 0.0613, 'z')); l.push(...hexHead(0, 0.028, q * 0.061, 'z', 0.009))
  } return metricUV(merge(l), 'x')
}
/** Face-mount joist hanger with every nail in it. Origin: middle of the joist's side, 28 mm out from the ledger; ledger at +z. */
export function joistHanger(): Geo {
  const l: Geo[] = [at(box(0.0448, 0.0022, 0.05), 0, -0.0962, 0)]; for (const q of [-1, 1]) {
    l.push(at(box(0.002, 0.188, 0.05), q * 0.0211, -0.003, 0), at(box(0.031, 0.176, 0.002), q * 0.036, -0.003, 0.0262), at(cyl(0.0042, 0.0042, 0.176, 10), q * 0.0215, -0.003, 0.0238)); for (const [x, y] of [[0.04, 0.074], [0.034, 0.042], [0.042, 0.012], [0.034, -0.02], [0.041, -0.052], [0.034, -0.08]]) l.push(nail(q * x, y, 0.0246, 'z')); for (const y of [0.05, 0.005, -0.045]) l.push(at(cyl(0.0032, 0.0044, 0.0045, 10), q * 0.0233, y, -0.006 + 0.01 * (y > 0 ? 1 : -1), 0, q * 0.6, Math.PI / 2))
  } return metricUV(merge(l), 'y')
}
/** Hurricane tie. Origin: middle of the joist, top edge of the beam at its face; `s`: on which side of the joist, `f`: which way the face of the beam looks along z */
export function windTie(s: 1 | -1, f: 1 | -1): Geo {
  const X = s * 0.0204, l: Geo[] = [at(box(0.0016, 0.096, 0.036), X, 0.05, -f * 0.018), at(box(0.0016, 0.022, 0.03), X, 0.006, -f * 0.012), at(box(0.042, 0.088, 0.0016), X + s * 0.021, -0.046, f * 0.0012), at(box(0.018, 0.02, 0.0016), X + s * 0.009, -0.004, f * 0.0012)]
  for (const [y, z] of [[0.084, 0.01], [0.07, 0.026], [0.046, 0.01], [0.03, 0.026], [0.02, 0.01]]) l.push(nail(X + s * 0.0014, y, -f * z, 'x')); for (const [x, y] of [[0.012, -0.026], [0.03, -0.034], [0.012, -0.052], [0.03, -0.062], [0.018, -0.08]]) l.push(nail(X + s * x, y, f * 0.0026, 'z')); return metricUV(merge(l), 'y')
}
/** Tension tie: holds a joist to the house so that the deck cannot be pulled off. Origin on the joist's side at the ledger's face, +z into the house. */
export function tensionTie(s: 1 | -1): Geo {
  return metricUV(merge([at(box(0.003, 0.042, 0.175), s * 0.0018, 0, -0.095), at(box(0.04, 0.042, 0.004), s * 0.021, 0, -0.16), at(box(0.04, 0.003, 0.05), s * 0.02, -0.02, -0.14), at(cyl(0.0063, 0.0063, 0.19, 12, 'z'), s * 0.024, 0, -0.085), ...hexHead(s * 0.024, 0, -0.17, 'z', 0.0105), ...[-0.03, -0.05, -0.07, -0.09, -0.11, -0.13].map((z, i) => at(cyl(0.0055, 0.0055, 0.006, 6, 'x'), s * 0.005, i % 2 ? 0.01 : -0.01, z))]), 'z')
}
/** Sloped hanger for a stair stringer: stands on the face of the header at x = 0 (steps go down toward -x), `y` = 0 at the stringer's lower edge there, `a` its slope */
export function stringerHanger(a: number): Geo {
  const l: Geo[] = [at(box(0.082, 0.0026, 0.0425), -0.041 * Math.cos(a), -0.041 * Math.sin(a) - 0.0016, 0, 0, 0, a)]; for (const q of [-1, 1]) {
    const web = extrude([[0, -0.002], [0, 0.128], [-0.03, 0.118], [-0.079 * Math.cos(a), -0.079 * Math.sin(a) + 0.052], [-0.082 * Math.cos(a), -0.082 * Math.sin(a) - 0.002]], 0.0022); l.push(at(web, 0, 0, q * 0.0206), at(box(0.0022, 0.134, 0.032), -0.0013, 0.061, q * 0.0372)); for (const [y, z] of [[0.012, 0.043], [0.038, 0.034], [0.064, 0.044], [0.09, 0.034], [0.114, 0.043]]) l.push(nail(-0.0036, y, q * z, 'x')); for (const [x, y] of [[-0.018, 0.09], [-0.024, 0.045], [-0.05, 0.02]]) l.push(nail(x, y - 0.6 * Math.max(0, -x - 0.03), q * 0.0225, 'z'))
  } return metricUV(merge(l), 'y')
}
/** Heads of structural screws: a washer cast on, a star in the middle, turned in until the wood gives a little */
export const lagHead = (): Geo => merge([at(cyl(0.0132, 0.0142, 0.0022, 24, 'z'), 0, 0, 0.0012), at(cyl(0.0072, 0.0088, 0.0036, 20, 'z'), 0, 0, 0.003), at(cyl(0.0038, 0.0038, 0.0005, 6, 'z'), 0, 0, 0.0051)])

// ---- lumber as it lies about ------------------------------------------------------------------------------

/** Tags the treating plant staples to the ends: colour, bar code, small print. Facing +z, middle at the origin. */
const TAGS = [['#e9e7df', '#2d6b3c', 'GROUND CONTACT'], ['#e6cf45', '#1d1d1b', 'ABOVE GROUND'], ['#e9e7df', '#a13227', 'GROUND CONTACT']]
const tagSheet = (s: Stage) => print(s, 'end-tags', 768, 320, 0.5, (x) => TAGS.forEach(([paper, head, word], k) => { const a = k * 256, r = rng(k + 3); x.fillStyle = paper; x.fillRect(a, 0, 256, 320); x.fillStyle = head; x.fillRect(a, 0, 256, 74); ink(x, word, a + 128, 26, 24, '#f4f2ea', 'center'); ink(x, 'TREATED TO UC4A', a + 128, 54, 18, '#f4f2ea', 'center'); ink(x, '2x10x14', a + 14, 102, 36, '#1f1f1d'); ink(x, 'SYP #2 PRIME', a + 14, 136, 20, '#1f1f1d'); for (let q = a + 16; q < a + 236; ) { const w = 2 + Math.floor(r() * 5); if (r() < 0.55) { x.fillStyle = '#191919'; x.fillRect(q, 160, w, 92) } q += w } for (let i = 0; i < 3; i++) ink(x, 'Wear a dust mask and gloves when cutting. Do not burn.', a + 14, 268 + i * 15, 9, '#3a3a38', 'left', ''); dots(x, a, 306, 256, 14, (_i, _j, c) => { c[0] = 150; c[1] = 140; c[2] = 120 }) }))
export const endTags = (s: Stage, list: { p: V3; r?: V3; k: number }[]): THREE.Mesh => s.mesh(merge(list.map(({ p, r = [0, 0, 0], k }) => { const g = new THREE.PlaneGeometry(0.052, 0.034, 6, 2), P = g.attributes.position as THREE.BufferAttribute, U = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) { P.setZ(i, 0.0015 + 0.007 * Math.max(0, Math.abs(P.getX(i)) / 0.026 - 0.35) ** 2 * (1 + (k % 3))); const u = U.getX(i), v = U.getY(i); U.setXY(i, ((k % 3) + 0.01 + 0.98 * (1 - v)) / 3, 0.05 + 0.95 * (1 - u)) } g.computeVertexNormals(); return at(g, ...p, ...r) })), tagSheet(s))
/** A lift of treated boards lying on y = 0, along x, in courses. `gone(k)`: the picture in which the k-th board from the top is taken. Returns what goes together. */
export function lift(s: Stage, o: { l: number; w: number; t: number; cols: number; rows: number; seed?: number; loose?: number }, gone: (k: number) => number): [number, THREE.Object3D][] {
  const r = rng((o.seed ?? 1) * 91), n = o.cols * o.rows, by = new Map<number, { b: Timber[]; t: { p: V3; r: V3; k: number }[] }>()
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / o.cols), g = gone(n - i), q = by.get(g) ?? { b: [], t: [] }, x = 0.09 * (r() - 0.5), y = (row + 0.5) * (o.t + 0.0008), z = ((i % o.cols) - (o.cols - 1) / 2) * (o.w + 0.004) + 0.004 * (r() - 0.5), top = i >= n - o.cols, yaw = (r() - 0.5) * (top ? 0.03 : 0.006), k = Math.floor(r() * 6)
    q.b.push({ l: o.l + 0.012 * r(), w: o.w, t: o.t, p: [x, y, z], r: [Math.PI / 2, yaw, 0], k, tone: ['#ffffff', '#f3eee4', '#e9e2d2', '#dcd8c6'][Math.floor(r() * 4)], bow: 0, crook: top && i % 3 === 1 ? -0.02 : 0 }); if (r() < 0.6) for (const e of [-1, 1]) if (r() < 0.75) q.t.push({ p: [x + e * (o.l / 2 + 0.007), y, z + 0.4 * o.w * (r() - 0.5)], r: [0, (e * Math.PI) / 2, 0], k: Math.floor(r() * 3) }); by.set(g, q)
  }
  return [...by].map(([g, q]) => { const m = new THREE.Group(); m.add(lumber(s, q.b)); if (q.t.length && o.t < 0.05) m.add(endTags(s, q.t)); return [g, m] })
}

/** A piece sawn to a shape out of one wide board: `pts` in metres in its own plane (x, y), `t` thick, middle of the thickness at z = 0. `a`: how far the grain is turned from x. The flat sides show the board, sawn edges its inside. */
export function sawn(pts: V2[], t: number, k: number, a = 0, u0 = 0.2): Geo {
  const S = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), g = new THREE.ExtrudeGeometry(S, { depth: t - 0.002, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.0012, bevelOffset: -0.0012, bevelSegments: 1 }).translate(0, 0, -t / 2 + 0.001), q = g.index ? g.toNonIndexed() : g, P = q.attributes.position as THREE.BufferAttribute, N = q.attributes.normal as THREE.BufferAttribute, c = Math.cos(a), s = Math.sin(a), uv: number[] = [], col: number[] = []
  const v0 = Math.min(...pts.map(([x, y]) => y * c - x * s)), v1 = Math.max(...pts.map(([x, y]) => y * c - x * s)), W = Math.max(WIDE, v1 - v0 + 0.004), fold = (u: number) => { const f = ((((u + u0) / LONG) % 2) + 2) % 2; return f > 1 ? 2 - f : f }
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), u = x * c + y * s, v = y * c - x * s; if (Math.abs(N.getZ(i)) > 0.5) uv.push(fold(u), 1 - (((k + (N.getZ(i) < 0 ? 3 : 0)) % NF) * FACE + 2 + (FACE - 4) * (1 - (v - v0) / W)) / PH); else uv.push(fold(u + 0.7 * v), 1 - (NF * FACE + ((k * 3 + 2) % NE) * EDGE + 2 + (EDGE - 4) * Math.max(0, Math.min(1, 0.5 - z / Math.max(t, 0.04)))) / PH); col.push(1, 1, 1) }
  q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return q
}
/** Shapes and boards of treated pine in one mesh */
export const carved = (s: Stage, l: Geo[]): THREE.Mesh => s.mesh(tinted(l), treated(s))
/** Crayon and pencil on wood or steel: strokes as thin strips on a face looking along z (`f`: 1 or -1). x0, y0, x1, y1, z. */
export const strokes = (s: Stage, l: [number, number, number, number, number][], f: 1 | -1, color = '#3b3a3d', w = 0.0022): THREE.Mesh => { const m = s.mesh(merge(l.map(([a, b, c, d, z]) => at(box(Math.hypot(c - a, d - b), w, 0.0003, { bevel: 0 }), (a + c) / 2, (b + d) / 2, z + f * 0.0003, 0, 0, Math.atan2(d - b, c - a)))), s.mats.plain({ color, rough: 1 })); m.castShadow = false; return m }

/** Three-quarter inch sheet the crew keeps for walking on open joists: grey with boots, corners knocked off, plies showing. Lies along x, top at y = `t`. */
export function walkSheet(s: Stage, l = 2.42, w = 0.605, seed = 1, t = 0.0183): THREE.Mesh {
  const m = print(s, `walk-sheet-${seed}`, 1536, 420, 0.9, (x) => {
    const soles = Array.from({ length: 17 }, (_, i) => { const r = rng(seed * 50 + i); return [r() * l, 0.08 + r() * (w - 0.16), (i % 2 ? 0.2 : Math.PI - 0.2) + (r() - 0.5) * 0.9, 0.35 + 0.5 * r()] })
    dots(x, 0, 0, 1536, 384, (i, j, c) => { const u = (i / 1536) * l, v = (j / 384) * w, pith = 0.24 * w * Math.sin(u * 0.8 + seed) + w * 0.5, d = (v - pith) * 26 + 1.6 * fbm(u * 1.5 + seed, v * 7), q = Math.abs(d) ** 0.9 + 2.2 * vn(u * 0.9 + 3, seed), f = q - Math.floor(q); c[0] = 190; c[1] = 156; c[2] = 110; mix(c, 146, 104, 62, 0.55 * ss(0.35, 0.9, f)); dim(c, 0.86 + 0.2 * fbm(u * 3, v * 40)); mix(c, 150, 144, 132, 0.3 + 0.3 * fbm(u * 3 + 9, v * 5)); for (const [kx, ky, kr] of [[0.5, 0.17, 0.016], [1.62, 0.4, 0.021], [2.05, 0.12, 0.012]]) { const e = Math.hypot((u - kx) / 1.5, v - ky) / kr; if (e < 1.25) mix(c, 92, 58, 34, ss(1.25, 0.7, e) * 0.85) }
      const boat = Math.hypot((u - 1.2) / 0.045, (v - 0.2) / 0.021); if (boat < 1) { c[0] = 176; c[1] = 136; c[2] = 92; if (boat > 0.93) dim(c, 0.5) }
      mix(c, 116, 88, 62, 0.5 * ss(0.56, 0.75, fbm(u * 4 + 40, v * 6))); for (const [a, b, w_, k] of soles) { const cs = Math.cos(w_), sn = Math.sin(w_), L = (u - a) * cs + (v - b) * sn, D = (v - b) * cs - (u - a) * sn; if (Math.abs(L) < 0.15 && Math.abs(L + 0.035) > 0.012) { const e = ss(1, 0.75, Math.abs(D) / (L > 0 ? 0.052 : 0.04)) * ss(0.15, 0.13, Math.abs(L)); if (e > 0) mix(c, 104, 74, 50, e * k * (vn(L * 120, 3) > 0.42 ? 0.85 : 0.3) * (0.4 + 0.9 * vn(u * 30, v * 30))) } }
      if (vn(u * 130, v * 130) > 0.95) dim(c, 0.66); const e = Math.min(u, l - u, v, w - v); if (e < 0.012) mix(c, 142, 108, 72, 0.6 * vn(u * 60, v * 60)) })
    x.save(); x.translate(1010, 300); x.rotate(-0.02); x.globalAlpha = 0.5; ink(x, 'APV  RATED SHEATHING  23/32  48/24', 0, 0, 22, '#26262b', 'center'); ink(x, 'EXPOSURE 1   MILL 207   PS 1-19', 0, 24, 17, '#26262b', 'center'); x.restore()
    dots(x, 0, 386, 1536, 34, (i, j, c) => { const p = Math.floor(j / 4.9), a = p % 2; c[0] = a ? 132 : 184; c[1] = a ? 94 : 146; c[2] = a ? 62 : 100; dim(c, 0.78 + 0.34 * vn(i * (a ? 0.4 : 0.06), p * 3 + seed)); if (vn(i * 0.045, p * 7) > 0.88) dim(c, 0.35) })
  })
  const r = rng(seed + 70), N = 60, out: V2[] = [], side = (a: V2, b: V2) => { for (let i = 0; i < N; i++) { const q = i / N, c = Math.min(q, 1 - q) * Math.hypot(b[0] - a[0], b[1] - a[1]), chip = 0.0045 * ss(0.7, 0.92, vn(q * 23 + r() * 0.2, seed + a[0] * 7)) + 0.014 * Math.exp(-c / 0.008); const n: V2 = [-(b[1] - a[1]), b[0] - a[0]], L = Math.hypot(...n); out.push([a[0] + (b[0] - a[0]) * q + (n[0] / L) * chip, a[1] + (b[1] - a[1]) * q + (n[1] / L) * chip]) } }
  const X = l / 2, Z = w / 2; side([-X, -Z], [X, -Z]); side([X, -Z], [X, Z]); side([X, Z], [-X, Z]); side([-X, Z], [-X, -Z])
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], M = out.length, face = (y: number, flip: boolean) => { const n0 = pos.length / 3; for (const [a, b] of out) { pos.push(a, y, b); uv.push(a / l + 0.5, 1 - ((b / w + 0.5) * 382 + 1) / 420) } pos.push(0, y, 0); uv.push(0.5, 1 - 192 / 420); for (let i = 0; i < M; i++) { const j = (i + 1) % M; idx.push(...(flip ? [n0 + i, n0 + j, n0 + M] : [n0 + j, n0 + i, n0 + M])) } }
  face(t, false); face(0, true); const n0 = pos.length / 3; let d = 0; for (let i = 0; i <= M; i++) { const [a, b] = out[i % M], [c, e] = out[(i + 1) % M]; for (const y of [t, 0]) { pos.push(a, y, b); uv.push((d / 1.6) % 4, 1 - (387 + (y ? 0 : 32)) / 420) } d += Math.hypot(c - a, e - b) } for (let i = 0; i < M; i++) { const a = n0 + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); if (m.map) m.map.wrapS = THREE.RepeatWrapping; return s.mesh(g, m)
}

// ---- tools -------------------------------------------------------------------------------------------------

/** Box-beam level the way framers own one: hand holes, three vials behind windows, a rule printed along both edges, paint worn to the metal on the corners. Lies along x on its narrow edge. */
export function boxLevel(s: Stage, l = 1.22): THREE.Group {
  const H = 0.061, T = 0.026, key = Math.round(l * 100), g = new THREE.Group(), slot = (x: number, w: number, h: number): V2[] => { const o: V2[] = []; for (let i = 0; i < 24; i++) { const a = -(i / 24) * Math.PI * 2 + Math.PI / 2, r = h / 2; o.push([x + Math.sign(Math.cos(a) || 1) * (w / 2 - r) + Math.cos(a) * r, Math.sin(a) * r]) } return o }
  const holes = [slot(-l * 0.27, 0.1, 0.033), slot(l * 0.27, 0.1, 0.033), slot(0, 0.062, 0.03), ...[-1, 1].map((q) => slot(q * (l / 2 - 0.085), 0.036, 0.036))]
  const face = print(s, `box-level-${key}`, 2048, 104, 0.5, (x) => {
    dots(x, 0, 0, 2048, 104, (i, j, c) => { const u = i / 2048, v = j / 104, e = Math.min(v, 1 - v, u * l * 16, (1 - u) * l * 16); c[0] = 214; c[1] = 172; c[2] = 38; dim(c, 0.93 + 0.09 * fbm(u * 40, v * 3)); mix(c, 164, 160, 150, 0.85 * ss(0.05, 0.015, e + 0.05 * (vn(u * 160, v * 4) - 0.35))); const d = ss(0.57, 0.72, fbm(u * 26 + 3, v * 2.4 + 8)); mix(c, 128, 104, 72, d * 0.42); if (vn(u * 900, v * 9) > 0.965 || Math.abs(v - 0.3 - 0.5 * vn(Math.floor(u * 34), 5) - (u * 34 - Math.floor(u * 34) - 0.5) * 0.5) < 0.006 * +(vn(Math.floor(u * 34), 9) > 0.6)) mix(c, 176, 172, 160, 0.7) })
    x.fillStyle = '#23231f'; for (let n = 0; n <= Math.floor(l / 0.0254); n++) { const a = (n * 0.0254 * 2048) / l; x.fillRect(a, 0, 1.6, n % 12 ? (n % 6 ? 9 : 13) : 18); if (n && n % 4 === 0 && n % 12) ink(x, `${n}`, a + 3, 14, 11, '#23231f'); if (n && n % 12 === 0) ink(x, `${n / 12}F`, a + 3, 17, 14, '#a32a20') }
    ink(x, 'PLUMBLINE', 2048 * 0.375, 56, 38, '#23231f', 'center', 'italic bold'); ink(x, 'PROFESSIONAL', 2048 * 0.375, 84, 13, '#23231f', 'center'); x.globalAlpha = 0.75; ink(x, 'R + D', 2048 * 0.64, 62, 34, '#22221f', 'center', 'italic'); x.globalAlpha = 1
  })
  const skin = extrude([[-l / 2, -H / 2], [l / 2, -H / 2], [l / 2, H / 2], [-l / 2, H / 2]], T, { bevel: 0.0012, holes }), P = skin.attributes.position as THREE.BufferAttribute, U = skin.attributes.uv as THREE.BufferAttribute, N = skin.attributes.normal as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) { const u = P.getX(i) / l + 0.5; U.setXY(i, N.getZ(i) < -0.5 ? 1 - u : u, Math.abs(N.getZ(i)) > 0.5 ? P.getY(i) / H + 0.5 : 0.35 + P.getZ(i) * 4) }
  g.add(s.mesh(at(skin, 0, H / 2, 0), face)); const lime = s.mats.plain({ color: '#c9d94e', rough: 0.12 }), black = s.mats.plain({ color: '#1f201f', rough: 0.72 }), ring = (x: number, up: boolean): Geo[] => [-0.0105, 0.0105].map((d) => at(cyl(0.0079, 0.0079, 0.0012, 18, up ? 'y' : 'x'), x + (up ? 0 : d), H / 2 + (up ? d : 0), 0))
  g.add(s.mesh(merge([at(cyl(0.0074, 0.0074, 0.056, 18, 'x'), 0, H / 2, 0), ...[-1, 1].map((q) => at(cyl(0.0074, 0.0074, 0.034, 18), q * (l / 2 - 0.085), H / 2, 0))]), lime), s.mesh(merge([...ring(0, false), ...ring(l / 2 - 0.085, true), ...ring(-l / 2 + 0.085, true), ...[-1, 1].map((q) => at(softBox(0.014, H + 0.004, T + 0.004, 0.003), q * (l / 2 + 0.002), H / 2, 0))]), black), s.mesh(merge([at(softBox(0.013, 0.0045, 0.006, 0.002), 0.003, H / 2 + 0.0052, 0), ...[-1, 1].map((q) => at(softBox(0.006, 0.01, 0.006, 0.002), q * (l / 2 - 0.085), H / 2 + 0.003, 0))]), s.mats.plain({ color: '#eef2c0', rough: 0.2 })))
  return g
}
/** Rafter square, 7 in: cast aluminium gone dull, a lip along one leg, cut-out, degrees stamped in. Lies flat on y = 0. */
export function speedSquare(s: Stage): THREE.Group {
  const a = 0.181, g = new THREE.Group(), m = print(s, 'speed-square', 512, 512, 0.6, (x) => { dots(x, 0, 0, 512, 512, (i, j, c) => { c[0] = 158; c[1] = 158; c[2] = 154; dim(c, 0.86 + 0.18 * fbm(i * 0.02, j * 0.02) + 0.06 * (vn(i * 0.8, j * 0.05) - 0.5)); mix(c, 118, 100, 78, 0.35 * ss(0.55, 0.75, fbm(i * 0.03 + 9, j * 0.03))) }); x.fillStyle = '#2a2a2a'; for (let n = 0; n < 57; n++) { const t = (n / 57) * 500; x.fillRect(t, 494 - (n % 8 ? (n % 4 ? 10 : 16) : 26), 1.5, n % 8 ? (n % 4 ? 10 : 16) : 26); if (n % 8 === 0 && n) ink(x, `${n / 8}`, t + 4, 456, 20, '#2a2a2a') } for (let n = 0; n <= 45; n++) { const t = n / 45, u = 40 + t * 460, v = 30 + t * 460; x.save(); x.translate(u, v); x.rotate(-Math.PI / 4); x.fillRect(0, 0, 1.5, n % 5 ? 10 : 20); if (n % 10 === 0) ink(x, `${n * 2}`, 4, 28, 15, '#2a2a2a'); x.restore() } })
  const o = extrude([[0, 0], [a, 0], [0, a]], 0.0045, { bevel: 0.0008, holes: [[[0.03, 0.03], [0.03, 0.075], [0.055, 0.075], [0.09, 0.04], [0.09, 0.03]]] }), P = o.attributes.position, U = o.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) U.setXY(i, P.getX(i) / a, P.getY(i) / a); g.add(s.mesh(at(o, 0, 0.0113, 0, -Math.PI / 2), m)); const lip = box(0.01, 0.0225, a, { bevel: 0.0012 }); g.add(s.mesh(at(lip, -0.004, 0.0113, -a / 2), s.mats.plain({ color: '#9a9a96', rough: 0.55, metal: 0.6 }))); return g
}
/** Way of an air hose or a cord over open joists: rests on each, hangs a little between them. `tops`: x of the joists, from a to b in plan, `y` the top of the wood. */
export const overJoists = (way: V2[], tops: number[], y: number, r: number, from = 0): V3[] => { const c = new THREE.CatmullRomCurve3(way.map(([x, z]) => new THREE.Vector3(x, 0, z))), n = Math.round(c.getLength() / 0.035); return c.getSpacedPoints(n).slice(from).map((q): V3 => { const d = Math.min(...tops.map((t) => Math.abs(q.x - t))); return [q.x, y + r + 0.0004 - 0.02 * ss(0.03, 0.14, d), q.z] }) }

// ---- decking ------------------------------------------------------------------------------------------------

/** Composite board along x, middle at the origin: shoulders rounded, a groove down both sides for the clips, so the joint between two reads as a dark line */
export function deckBoard(l: number, t: number, w: number): Geo {
  const h = t / 2, W = w / 2, R = 0.0034, arc = (c: number, d: number, a0: number): V2[] => [0, 1, 2, 3].map((i): V2 => { const a = a0 + (i / 3) * (Math.PI / 2); return [c + R * Math.cos(a), d + R * Math.sin(a)] }), side = (q: 1 | -1): V2[] => [[q * W, -h + 0.0058], [q * (W - 0.0085), -h + 0.0066], [q * (W - 0.0085), -h + 0.0114], [q * W, -h + 0.0122]]
  const o: V2[] = [[-W + 0.001, -h], [W - 0.001, -h], [W, -h + 0.001], ...side(1), ...arc(W - R, h - R, 0), ...arc(-W + R, h - R, Math.PI / 2), ...side(-1).reverse(), [-W, -h + 0.001]], pos: number[] = [], nor: number[] = [], n = o.length
  for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nz = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, round = (p: V2): V2 => { const z = Math.abs(p[0]) - W + R, y = p[1] - h + R; return z > -1e-6 && y > -1e-6 && (z > 1e-6 || y > 1e-6) ? [Math.sign(p[0]) * z, y].map((v) => v / R) as V2 : [nz, ny] }; const A = L < 0.003 ? round(a) : [nz, ny], B = L < 0.003 ? round(b) : [nz, ny]; for (const [p, m, x] of [[a, A, -1], [a, A, 1], [b, B, 1], [a, A, -1], [b, B, 1], [b, B, -1]] as [V2, V2, number][]) { pos.push((x * l) / 2, p[1], p[0]); nor.push(0, m[1], m[0]) } }
  const cap = THREE.ShapeUtils.triangulateShape(o.map(([a, b]) => new THREE.Vector2(a, b)), []); for (const q of [-1, 1]) for (const f of cap) for (const i of q > 0 ? [f[0], f[2], f[1]] : f) { pos.push((q * l) / 2, o[i][1], o[i][0]); nor.push(q, 0, 0) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return metricUV(g, 'x')
}
/** What work leaves on new boards: pale dust of the composite where it was cut, clay off boots, soles. Never over the open joints. `z`: middles of the rows; `cuts`: x, z, reach, how much; `soles`: x, z, heading. */
export function deckDust(s: Stage, area: [number, number, number, number], y: number, from: number, until: number, o: { rows: number[]; w: number; seams?: [number, number][]; /** Between these x a board lies the other way */ across?: [number, number]; cuts?: [number, number, number, number][]; lines?: [number, number, number][]; soles?: [number, number, number][]; k?: number; seed?: number }) {
  const [X, Z] = area, sd = o.seed ?? 3, kind = (x: number, z: number) => vn(x * 0.9 + sd, z * 0.9 + 4)
  film(s, area, y, 0.005, from, until, (S) => {
    const A = S.cover(), rows = o.rows.map((z) => z - Z); for (let j = 0; j < S.ny; j++) { const z = (j + 0.5) * S.c, row = rows.find((q) => Math.abs(q - z) < o.w / 2 - 0.003), off = row === undefined ? 0 : Math.abs(z - row) / (o.w / 2), id = Math.round((row ?? 0) * 97); for (let i = 0; i < S.nx; i++) { const x = (i + 0.5) * S.c, wx = x + X, wz = z + Z; if (o.seams?.some(([a, b]) => wx > a && wx < b) || (row === undefined && !(o.across && wx > o.across[0] && wx < o.across[1]))) continue
      let q = (o.k ?? 0.5) * (0.1 + 0.42 * ss(0.4, 0.74, fbm(wx * 1.3 + sd, wz * 1.3)) * (0.5 + 0.8 * vn(wx * 7, id)) + 0.16 * vn(wx * 3, wz * 60 + id)) * (0.75 + 0.5 * vn(id, 3)); for (const [a, b, r, k] of o.cuts ?? []) { const d = Math.hypot(wx - a, (wz - b) * 1.15) / r; if (d < 1.4) q += k * ss(1.35, 0.05, d + 0.8 * (fbm(wx * 6, wz * 6) - 0.5)) * (0.45 + 0.9 * vn(wx * 60, wz * 60)) } for (const [a, r, k] of o.lines ?? []) { const d = Math.abs(wx - a) / r; if (d < 1.3) q += k * ss(1.25, 0, d + 0.9 * (fbm(wx * 9, wz * 5) - 0.5)) * (0.4 + 0.9 * vn(wx * 70, wz * 70)) }
      if (vn(wx * 90, wz * 90) > 0.93) q += 0.3 * vn(wx * 5, wz * 5); A[j * S.nx + i] = Math.min(0.88, q * (0.8 + 0.4 * vn(x * 95, z * 95)) * (off > 0.94 ? 0.6 : 1)) } }
    for (const [x, z, a] of o.soles ?? []) { const c = Math.cos(a), d = Math.sin(a), cx = x - X, cz = z - Z; for (let j = Math.max(0, Math.floor((cz - 0.17) / S.c)); j <= Math.min(S.ny - 1, (cz + 0.17) / S.c); j++) for (let i = Math.max(0, Math.floor((cx - 0.17) / S.c)); i <= Math.min(S.nx - 1, (cx + 0.17) / S.c); i++) { const p = (i + 0.5) * S.c - cx, q = (j + 0.5) * S.c - cz, u = p * c + q * d, v = -p * d + q * c, w = u > -0.02 ? 0.05 * Math.sqrt(Math.max(0, 1 - ((u - 0.05) / 0.103) ** 2)) : 0.037 * Math.sqrt(Math.max(0, 1 - ((u + 0.098) / 0.052) ** 2)), e = w - Math.abs(v); if (e <= 0 || Math.abs(u + 0.036) < 0.008) continue; const k = j * S.nx + i, lug = Math.abs(((u / 0.026 + 40) % 1) - 0.5) > 0.17 || e < 0.009 ? 1 : 0.25; if (rows.some((r) => Math.abs(r - (j + 0.5) * S.c) < o.w / 2 - 0.003)) A[k] = Math.min(0.9, A[k] + 0.5 * lug * ss(0, 0.006, e) * (0.25 + 0.95 * vn(u * 34 + x * 9, v * 34 + z))) } }
    return A
  }, (x, z, a) => { const q = 0.03 * (vn(x * 60, z * 60) - 0.5), t = ss(0.42, 0.6, kind(x, z)); return [0.74 - 0.12 * t + q, 0.66 - 0.17 * t + q, 0.56 - 0.21 * t + q].map((v) => Math.min(1, v + (a > 0.6 ? 0.03 : 0))) as RGB })
}

/** The nail gun of the scan without its own coil of hose (which would hang over nothing on open joists). Middle at the origin, air fitting at AIR. Null without the scan. */
export const AIR: V3 = [-0.038, 0.041, -0.172]
export function nailGun(s: Stage): THREE.Object3D | null {
  const o = scan(s, 'nailer', { tint: '#ddd6cb' }); if (!o) return null; const off: THREE.Object3D[] = [], b = new THREE.Box3(); o.updateMatrixWorld(true); o.traverse((q) => { if ((q as THREE.Mesh).isMesh && b.setFromObject(q).min.x < -0.2) off.push(q) }); off.forEach((q) => q.removeFromParent()); o.position.set(-0.328, 0, -0.2); const g = new THREE.Group(); g.add(o); return g
}
/** Open carton of hidden fasteners, flaps every which way, black clips and their screws inside. Name invented. */
export function clipBox(s: Stage, seed = 1): THREE.Group {
  const W = 0.27, H = 0.13, D = 0.19, g = new THREE.Group(), r = rng(seed), m = print(s, 'clip-box', 1024, 512, 0.9, (x) => {
    dots(x, 0, 0, 1024, 512, (i, j, c) => { c[0] = 176; c[1] = 142; c[2] = 102; dim(c, 0.92 + 0.1 * fbm(i * 0.02, j * 0.02) + 0.05 * (vn(i * 0.12, j * 0.9) - 0.5)); mix(c, 126, 98, 68, 0.5 * ss(0.58, 0.76, fbm(i * 0.012 + 7, j * 0.016))) })
    x.fillStyle = '#22392c'; x.fillRect(0, 60, 620, 118); ink(x, 'HIDDEN DECK CLIPS', 28, 104, 52, '#e8dfca'); ink(x, 'for grooved boards  \u00b7  3/16 in gap', 30, 152, 26, '#e8dfca', 'left', ''); ink(x, '450 CT  WITH SCREWS', 30, 226, 38, '#23261f'); ink(x, 'T-15 BIT ENCLOSED', 30, 268, 24, '#23261f', 'left', ''); for (let q = 410, z = rng(5); q < 590; ) { const w = 2 + Math.floor(z() * 4); if (z() < 0.55) { x.fillStyle = '#1d1c1a'; x.fillRect(q, 204, w, 70) } q += w }
  }), wall = (w: number, h: number, u0: number, u1: number, v0: number, v1: number) => decal(w, h, [u0, v0, u1, v1])
  const l: Geo[] = [], both = (o: Geo, x: number, y: number, z: number, ry: number) => l.push(at(o, x, y, z, 0, ry, 0)); both(wall(W, H, 0, 0.605, 0.42, 1), 0, H / 2, D / 2, 0); both(wall(W, H, 0, 0.605, 0.42, 1), 0, H / 2, -D / 2, Math.PI); both(wall(D, H, 0.62, 1, 0.42, 1), W / 2, H / 2, 0, Math.PI / 2); both(wall(D, H, 0.62, 1, 0.42, 1), -W / 2, H / 2, 0, -Math.PI / 2); l.push(at(wall(W, D, 0.1, 0.6, 0, 0.35), 0, 0.001, 0, -Math.PI / 2))
  for (const [w, x, z, ry, tilt] of [[W, 0, D / 2, 0, 1.9], [W, 0, -D / 2, Math.PI, 2.3], [D, W / 2, 0, Math.PI / 2, 2.05], [D, -W / 2, 0, -Math.PI / 2, 1.35]]) { const f = at(wall(w, 0.09, 0.05, 0.55, 0, 0.3), 0, 0.045, 0); f.rotateX(tilt - Math.PI / 2 + 0.2); l.push(at(f, x, H, z, 0, ry, 0)) } g.add(s.mesh(merge(l), m))
  const heap = Array.from({ length: 150 }, () => ({ p: [(r() - 0.5) * (W - 0.05), 0.052 + 0.02 * r() + 0.014 * Math.sin(r() * 6), (r() - 0.5) * (D - 0.04)] as V3, r: [r() * 6, r() * 6, r() * 6] as V3 })); s.field(deckClip(), s.mats.plain({ color: '#1c1d1f', rough: 0.5 }), heap, {}, g); return g
}
/** One hidden fastener: a wing for the groove either side, a leg to the joist, its screw */
export const deckClip = (): Geo => merge([box(0.034, 0.003, 0.02, { bevel: 0.0008 }), at(box(0.034, 0.012, 0.004, { bevel: 0.0008 }), 0, -0.005, 0.002), at(cyl(0.004, 0.004, 0.003, 10), 0, 0.003, -0.002)])
/** Trim-head screws lying where they were dropped: x, z, spread, how many, on y = 0 */
export function dropped(s: Stage, list: [number, number, number, number][], seed = 1): THREE.Group {
  const r = rng(seed * 3), g = new THREE.Group(), spots = (k: number, h: number, flat: boolean) => list.flatMap(([x, z, w, n]) => Array.from({ length: Math.round(n * k) }, () => ({ p: [x + (r() + r() - 1) * w, h, z + (r() + r() - 1) * w] as V3, r: (flat ? [0, r() * 6.28, 0] : [r() < 0.5 ? 0 : Math.PI / 2, 0, 0]) as V3 })))
  s.field(merge([at(cyl(0.0021, 0.0021, 0.048, 8, 'x'), 0, 0, 0), at(cyl(0.0024, 0.0042, 0.005, 10, 'x'), 0.026, 0, 0), at(cyl(0.0021, 0.0003, 0.007, 8, 'x'), -0.0275, 0, 0)]), s.mats.plain({ color: '#8b7f63', rough: 0.4, metal: 0.7 }), spots(0.6, 0.0036, true), {}, g); s.field(at(deckClip(), 0, 0.0108, 0), s.mats.plain({ color: '#1c1d1f', rough: 0.5 }), spots(0.4, 0, true), {}, g); return g
}
