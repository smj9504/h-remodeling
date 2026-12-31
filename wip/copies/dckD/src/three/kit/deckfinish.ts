import * as THREE from 'three'
import type { LitMaterial } from '../engine/materials'
import { lerp, smooth, type FieldItem, type PartTiming, type Stage } from '../engine/stage'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { dug as loose, grit, settled, spread } from './cellar'
import { Parts } from './furniture'
import { scan } from './scans'
import { outletCover } from './bench'
import { letters } from './cellar'
import { mallet } from './fitout'
import { print } from './paintgear'
import type { RailLook } from './outdoor'

/**
 * Last weeks of a deck: guard rails that go in section by section, bluestone laid on crushed stone and sand under it,
 * sod by the strip, the outlet by the door, clean-up and the furniture. Metres; the lawn is at GROUND.
 */
type Geo = THREE.BufferGeometry
type V2 = [number, number]
const GROUND = -2.8, SLAB = -2.862
/** Moment from which picture `n` shows a change, as in the scene */
const F = (n: number) => (n - 0.5) / 126
const from = (a: number, b?: number): PartTiming => ({ ...(a ? { in: [F(a), F(a)] as V2 } : {}), ...(b ? { out: [F(b), F(b)] as V2 } : {}) })
const clamp = (t: number) => Math.min(1, Math.max(0, t)), ss = (a: number, b: number, x: number) => smooth(clamp((x - a) / (b - a)))
const vn = (x: number, z: number, s = 0) => { const h = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + s * 7.13) * 43758.5453; return q - Math.floor(q) }, i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j); return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v) }
const fbm = (x: number, z: number, s: number) => 0.55 * vn(x, z, s) + 0.28 * vn(x * 2.7, z * 2.7, s + 1) + 0.17 * vn(x * 7.1, z * 7.1, s + 2)
const steps = (a: number, b: number, st: number, on: number[] = []) => { const k = [a, ...on.filter((q) => q > a + 1e-4 && q < b - 1e-4).sort((x, y) => x - y), b], out = [a]; for (let i = 1; i < k.length; i++) { const n = Math.max(1, Math.round((k[i] - k[i - 1]) / st)); for (let j = 1; j <= n; j++) out.push(k[i - 1] + ((k[i] - k[i - 1]) * j) / n) } return out }
/** Surface over a grid of x and z, seen from above: height and colour at every crossing; `keep` drops single cells */
function sheet(xs: number[], zs: number[], f: (x: number, z: number) => { y: number; c?: V3 }, keep?: (x: number, z: number) => boolean): Geo {
  const P: number[] = [], C: number[] = [], U: number[] = [], I: number[] = [], n = xs.length
  for (const z of zs) for (const x of xs) { const q = f(x, z); P.push(x, q.y, z); C.push(...(q.c ?? [1, 1, 1])); U.push(x, z) }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < n - 1; i++) { if (keep && !keep((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) continue; const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g
}
/** One mesh of many parts that keep a colour each: `merge` would drop it */
function tinted(list: [Geo, THREE.ColorRepresentation][]): Geo {
  const c = new THREE.Color(), P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = []
  for (const [g0, k] of list) { const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; c.set(k); for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); U.push(u.getX(i), u.getY(i)); C.push(c.r, c.g, c.b) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g
}
const flat = <T extends THREE.Object3D>(o: T): T => { o.traverse((q) => { q.castShadow = false }); return o }

// ---- guard rail ------------------------------------------------------------------------------------------

/** Post cap of white vinyl, seated on a sleeve `w` wide: skirt over the sleeve, a lip that throws the light down, a low pyramid. Second part: the frosted band under the lip that glows. y = 0 is the end of the sleeve. */
function cap(w: number): [Geo, Geo] {
  const q = (r: number, y: number): V2 => [r * Math.SQRT2, y], e = w / 2, roof = lathe([[0, 0.019], q(e + 0.013, 0.019), q(e + 0.017, 0.022), q(e + 0.017, 0.03), q(e + 0.013, 0.034), q(e - 0.002, 0.038), q(0.007, 0.061), [0, 0.0625]], 4, 0.3).rotateY(Math.PI / 4)
  return [merge([metricUV(roof), at(box(w + 0.011, 0.03, w + 0.011, { bevel: 0.0025 }), 0, -0.011, 0), at(box(w + 0.018, 0.007, w + 0.018, { bevel: 0.002 }), 0, -0.0255, 0)]), at(box(w + 0.006, 0.016, w + 0.006, { bevel: 0.0015 }), 0, 0.0115, 0)]
}
/** Hollow top rail and bottom rail as they come out of the die, (across, up) from the middle of the rail's underside */
const HALF_TOP: V2[] = [[0, -0.056], [0.0175, -0.056], [0.0195, -0.054], [0.0195, -0.036], [0.0255, -0.033], [0.0255, -0.007], [0.028, -0.004], [0.041, -0.004], [0.0445, 0], [0.0445, 0.012], [0.042, 0.02], [0.034, 0.0275], [0.02, 0.0325], [0, 0.0345]]
const HALF_LOW: V2[] = [[0, -0.0235], [0.0205, -0.0235], [0.0235, -0.0205], [0.0235, 0.018], [0.0205, 0.0225], [0.0165, 0.0245], [0.0165, 0.0275], [0, 0.0275]]
const both = (h: V2[]): V2[] => [...h, ...h.slice(1, -1).reverse().map(([a, b]): V2 => [-a, b])]
/** A length of it from post face to post face. On a stair the ends are cut plumb, so the rail is sheared, not turned. */
function length(outline: V2[], L: number, slope: number): Geo {
  const k = Math.hypot(1, slope), g = extrude(outline.map(([a, b]): V2 => [a, b * k]), L, { bevel: 0 }).rotateY(Math.PI / 2), p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + p.getX(i) * slope)
  g.computeVertexNormals(); return metricUV(g, 'x', [0.31, 0.17])
}
export interface GuardPost { p: V3; h: number; /** Picture in which its sleeve goes over the steel mount */ a: number }
/** Section between two posts: pictures in which its bottom rail with the balusters, and its top rail go in. `line`: rails follow the noses of a stair from height y0 at the first post to y1 at the other. `ahead`: its top rail lies ready on the deck from this picture on, at x, z, turned by */
export interface GuardBay { a: number; b: number; low: number; bal: number; top: number; line?: [number, number]; ahead?: [number, number, number, number] }
const TOP = 0.93, LOW = 0.095
export function guard(s: Stage, look: RailLook, posts: GuardPost[], bays: GuardBay[], capped: number, deck: number) {
  const w = 0.114, m = look.post, [lid, lens] = cap(w), at0 = (q: GuardPost, y = 0): V3 => [q.p[0], q.p[1] + y, q.p[2]], steel = s.mats.surface('brushed', { color: '#c9cbcb', rough: 1.2 })
  for (const q of posts) s.add(s.mesh(at(box(w, q.h, w, { bevel: 0.005, grain: 'y', uv: [q.p[0], q.p[2]] }), 0, q.h / 2, 0), m, q.p), from(q.a))
  s.field(merge([at(box(w + 0.034, 0.028, w + 0.034, { bevel: 0.006 }), 0, 0.014, 0), at(box(w + 0.02, 0.018, w + 0.02, { bevel: 0.006 }), 0, 0.036, 0)]), m, posts.map((q) => ({ p: q.p, ...from(q.a) })))
  s.field(lid, m, posts.map((q) => ({ p: at0(q, q.h) })), from(capped)); if (look.lamp) s.field(lens, look.lamp, posts.map((q) => ({ p: at0(q, q.h) })), { ...from(capped), castShadow: false }).name = 'caplight'
  const collars: FieldItem[] = [], screws: FieldItem[] = [], blocks: FieldItem[] = [], bal: FieldItem[] = [], byPic = new Map<number, Geo[]>(), add = (n: number, g: Geo) => byPic.set(n, [...(byPic.get(n) ?? []), g])
  for (const q of bays) {
    const A = posts[q.a].p, B = posts[q.b].p, dx = B[0] - A[0], dz = B[2] - A[2], D = Math.hypot(dx, dz), L = D - w, yaw = -Math.atan2(dz, dx), [y0, y1] = q.line ?? [A[1], B[1]], slope = (y1 - y0) / D, mid = (y: number): V3 => [(A[0] + B[0]) / 2, (y0 + y1) / 2 + y, (A[2] + B[2]) / 2], k = Math.hypot(1, slope), ux = dx / D, uz = dz / D
    add(q.low, at(length(both(HALF_LOW), L - 0.004, slope), ...mid(LOW), 0, yaw)); add(q.top, at(length(both(HALF_TOP), L - 0.004, slope), ...mid(TOP), 0, yaw))
    if (q.ahead && q.ahead[0] < q.top) s.add(s.mesh(at(length(both(HALF_TOP), L + 0.06, 0), 0, 0.0445, 0, Math.PI / 2), m, [q.ahead[1], deck, q.ahead[2]], [0, q.ahead[3], 0]), from(q.ahead[0], q.top))
    // every end sits in a bracket screwed to the post
    for (const e of [-1, 1]) for (const [y, h, d, t] of [[TOP - 0.012, 0.1, 0.1, q.top], [LOW + 0.002, 0.062, 0.059, q.low]] as const) {
      const c = mid(y), l = e * (L / 2 - 0.0065); collars.push({ p: [c[0] + ux * l, c[1] + slope * l, c[2] + uz * l], r: [0, yaw, 0], s: [0.013, h * k, d], ...from(t) })
      for (const v of [-1, 1]) for (const f of [-1, 1]) { const l1 = l - e * 0.0005, o = f * (d / 2 + 0.0003); screws.push({ p: [c[0] + ux * l1 - uz * o, c[1] + slope * l1 + v * h * 0.33, c[2] + uz * l1 + ux * o], r: [0, yaw, 0], ...from(t) }) }
    }
    // a block under the middle keeps the bottom rail from sagging
    if (!q.line) blocks.push({ p: [...mid(0)].map((v, i) => (i === 1 ? v + 0.036 : v)) as V3, r: [0, yaw, 0], ...from(q.low) })
    const n = Math.round(L / 0.1165), st = L / n; for (let i = 0; i < n; i++) { const l = -L / 2 + (i + 0.5) * st, c = mid((TOP - 0.05 + LOW + 0.02) / 2); bal.push({ p: [c[0] + ux * l, c[1] + slope * l, c[2] + uz * l], r: [0, yaw, 0], ...from(q.bal) }) }
  }
  byPic.forEach((g, n) => s.add(s.mesh(merge(g), m), from(n)))
  s.field(box(0.032, TOP - LOW - 0.05, 0.032, { bevel: 0.0022, grain: 'y' }), look.infill, bal, { uvJitter: [1.6, 0.4] }); s.field(box(1, 1, 1, { bevel: 0 }), m, collars); s.field(cyl(0.0035, 0.0035, 0.0012, 10, 'z'), steel, screws, { castShadow: false }); s.field(box(0.045, 0.075, 0.045, { bevel: 0.003, grain: 'y' }), m, blocks)
}
/**
 * Round rail to hold on to along a flight that goes down toward -x: 1-1/2 in, black, a hand's breadth clear of the guard, on brackets at its posts.
 * `line`: height over the noses as a function of x. Its upper end turns into the post, the lower one runs on past the last nose and comes back in a loop.
 */
export function handrail(s: Stage, black: LitMaterial, o: { z: number; post: number; xs: number[]; foot: number; line: (x: number) => number; h: number; a: number; brackets: number }) {
  const { z, post, xs, line, h, foot } = o, x0 = xs[0], x1 = xs[xs.length - 1], Y = (x: number) => line(x) + h, R = 0.019, e = Math.sign(post - z)
  s.add(s.mesh(pipe([[x0, Y(x0 - 0.05), post], [x0, Y(x0 - 0.05), z], [x0 - 0.12, Y(x0 - 0.12), z], [foot + 0.02, Y(foot + 0.02), z], [foot - 0.1, Y(foot + 0.02) - 0.03, z], [foot - 0.1, Y(foot + 0.02) - 0.21, z], [x1, Y(foot + 0.02) - 0.21, z], [x1, Y(foot + 0.02) - 0.21, post]], R, 0.055, 18), black), from(o.a))
  s.add(s.mesh(merge([[x0, Y(x0 - 0.05)], [x1, Y(foot + 0.02) - 0.21]].map(([x, y]) => at(cyl(0.034, 0.034, 0.007, 26, 'z', 0.002), x, y, post - e * 0.0035))), black), from(o.a))
  // bracket: plate on the post, an arm that comes out and up, a saddle under the rail
  const arm = (x: number) => { const y = Y(x), f = post - e * 0.004; return [at(box(0.036, 0.075, 0.007, { bevel: 0.002 }), x, y - 0.075, f), pipe([[x, y - 0.075, f], [x, y - 0.075, z], [x, y - 0.018, z]], 0.0065, 0.02, 10), at(box(0.055, 0.004, 0.022, { bevel: 0.001 }), x, y - R - 0.001, z, 0, 0, Math.atan((line(x + 0.1) - line(x)) / 0.1)), ...[-1, 1].map((v) => at(cyl(0.005, 0.005, 0.004, 6, 'z'), x, y - 0.075 + v * 0.026, f - e * 0.005))] }
  s.add(s.mesh(merge(xs.slice(1, -1).flatMap(arm)), black), from(o.brackets))
}

type Ctx = CanvasRenderingContext2D
/** Long printed carton a rail section comes in, w by h by d, lying on y = 0: sides bulged and rubbed, corners knocked in, tape over the ends, a label. The name on it is invented. */
export function railCarton(s: Stage, w = 2.3, h = 0.14, d = 0.32, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 37), PX = 2048 / 2.3, H = 512
  const pr = print(s, 'rail-carton', 2048, H, 0.8, (x: Ctx) => {
    const q = rng(9), fill = (c: string, a: number, b: number, k: number, l: number) => { x.fillStyle = c; x.fillRect(a, b, k, l) }, text = (t: string, a: number, b: number, px: number, bold = true) => { x.fillStyle = '#39322b'; x.font = `${bold ? 'bold ' : ''}${px}px Arial, Helvetica, sans-serif`; x.textBaseline = 'middle'; x.fillText(t, a, b) }
    fill('#ad8558', 0, 0, 2048, H); for (let i = 0; i < 5000; i++) { x.globalAlpha = 0.04 + 0.07 * q(); fill(q() < 0.5 ? '#85633d' : '#cfae80', q() * 2048, q() * H, 4 + 26 * q(), 1) } x.globalAlpha = 1
    // side: 0 to 125 from the top, lid: 125 to 410, end: at the right below
    text('LAUREL FORK', 90, 46, 50); text('VINYL RAIL KIT   36 in x 8 ft   WHITE   LEVEL', 90, 92, 27); text('KEEP FLAT    DO NOT DROP ON END', 1050, 60, 30, false); for (const a of [1760, 1840]) { fill('#39322b', a + 18, 40, 9, 50); x.beginPath(); x.moveTo(a, 46); x.lineTo(a + 22, 18); x.lineTo(a + 45, 46); x.fill() }
    text('LAUREL FORK', 640, 240, 96); text('RAIL SYSTEMS', 645, 322, 48, false); fill('#efece2', 1530, 180, 250, 170); x.fillStyle = '#222'; x.font = 'bold 34px Arial'; x.fillText('T-RAIL 96 WHT', 1542, 210, 226); x.font = '22px Arial'; x.fillText('QTY 1 SET   41 LB', 1542, 246); for (let a = 1545; a < 1760; ) { const k = 1 + Math.floor(q() * 4); if (q() < 0.55) fill('#222', a, 270, k, 56); a += k }
    text('LAUREL FORK', 24, 446, 36); text('36 in x 8 ft WHITE', 24, 484, 22)
    for (let i = 0; i < 150; i++) { x.globalAlpha = 0.03 + 0.08 * q(); x.fillStyle = q() < 0.7 ? '#5f4a33' : '#e8dcc4'; x.beginPath(); x.ellipse(q() * 2048, q() * H, 6 + q() * 90, 2 + q() * 12, q() * 0.6 - 0.3, 0, 7); x.fill() }
    // scuffs from being dragged out of the truck
    for (let i = 0; i < 60; i++) { x.globalAlpha = 0.12 + 0.2 * q(); x.strokeStyle = q() < 0.5 ? '#6b5236' : '#d9c39c'; x.lineWidth = 1 + q() * 2; const a = q() * 2048, b = q() * H; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (q() - 0.3) * 160, b + (q() - 0.5) * 14); x.stroke() } x.globalAlpha = 1
  })
  const face = (l: number, k: number, u0: number, v0: number, u1: number, v1: number, bow: number): Geo => {
    const nu = Math.max(6, Math.round(l / 0.05)), q = new THREE.PlaneGeometry(l, k, nu, 8), p = q.attributes.position as THREE.BufferAttribute, u = q.attributes.uv as THREE.BufferAttribute, e = r() * 30
    for (let i = 0; i < p.count; i++) { const a = p.getX(i) / l * 2, b = p.getY(i) / k * 2, far = (1 - Math.abs(a)) * l / 2 + (1 - Math.abs(b)) * k / 2; p.setZ(i, bow * (1 - a ** 8) * (1 - b * b) * (2 * vn(a * l * 1.6 + e, b, 41) - 0.55) - 0.012 * clamp(1 - far / 0.035)); u.setXY(i, (u0 + (u1 - u0) * (a / 2 + 0.5)) / 2048, 1 - (v1 + (v0 - v1) * (b / 2 + 0.5)) / H) } q.computeVertexNormals(); return q
  }
  const W = w * PX, end = d * PX
  g.add(s.mesh(merge([at(face(w, h, W, 0, 0, 125, 0.006), 0, h / 2, -d / 2, 0, Math.PI), at(face(w, h, 0, 0, W, 125, 0.006), 0, h / 2, d / 2), at(face(w, d, 0, 125, W, 410, 0.009), 0, h, 0, -Math.PI / 2, 0, Math.PI), at(face(d, h, 0, 412, end, 512, 0.004), w / 2, h / 2, 0, 0, Math.PI / 2), at(face(d, h, 0, 412, end, 512, 0.004), -w / 2, h / 2, 0, 0, -Math.PI / 2)]), pr))
  g.add(s.mesh(at(box(w - 0.02, h - 0.02, d - 0.02, { bevel: 0 }), 0, h / 2 - 0.004, 0), s.mats.surface('kraft')))
  const tape = s.mats.plain({ color: '#bd9b6a', rough: 0.22 }); g.add(flat(s.mesh(merge([-1, 1].flatMap((q) => [at(box(0.05, 0.0006, d + 0.004, { bevel: 0 }), q * (w / 2 - 0.09), h + 0.0072, 0), at(box(0.05, 0.05, 0.0006, { bevel: 0 }), q * (w / 2 - 0.09), h - 0.022, -d / 2 - 0.0062), at(box(0.05, 0.05, 0.0006, { bevel: 0 }), q * (w / 2 - 0.09), h - 0.022, d / 2 + 0.0062)])), tape))); return g
}

// ---- paving ----------------------------------------------------------------------------------------------

/** Paving under the deck, the landing it meets at the basement door, the piers that stand in it */
const PAVE = { x0: 0.5, x1: 6.95, z0: -9.2, z1: -4.83 }, LAND = { x0: 3.42, x1: 5.78, z0: -6.38 }, PIERS: V3[] = [[0.98, -8.42, 0.153], [3.75, -8.42, 0.153], [6.52, -8.42, 0.153]]
/** Edge of the ground this scene takes from the lawn from picture 95 on: x0, x1, z0 */
export const OPEN = { x0: 0, x1: 7.5, z0: -10 }
export const opened = (x: number, z: number) => x > OPEN.x0 && x < OPEN.x1 && z > OPEN.z0 && z < -4.76
/** Top of the stones: flush with the landing, beyond it falling away from the house, one in 120 */
export const paved = (z: number) => SLAB - 0.003 - Math.max(0, LAND.z0 - z) / 120
const beside = (x: number, z: number, m = 0) => Math.hypot(Math.max(PAVE.x0 - m - x, x - PAVE.x1 - m, 0), Math.max(PAVE.z0 - m - z, 0)), onLand = (x: number, z: number) => Math.min(x - LAND.x0, LAND.x1 - x, z - LAND.z0)
/** Finished ground over the level of the lawn: it comes down to the paving in a gentle bank */
export const dip = (x: number, z: number) => { const d = beside(x, z), e = paved(Math.max(z, PAVE.z0)) - GROUND; return d <= 0 ? e : lerp(e - 0.012, 0, smooth(clamp(d / 0.46))) }
/** Bare earth in picture n (95 on): h is what lay there before. Cut out with a spade first, raked to its final fall when the stones are in. */
export function grade(x: number, z: number, n: number, h: number): number {
  if (!opened(x, z)) return n >= 101 ? Math.min(h, 0.006 + 0.1 * Math.max(0, h - 0.006)) : h
  const b = beside(x, z, 0.12), cut = b <= 0 ? -1 : b - 0.03 * vn(x * 5, z * 5, 21), pit = paved(z) - GROUND - 0.178 + 0.02 * (fbm(x * 5, z * 5, 22) - 0.5)
  const trench = n < 97 && Math.abs(x - 7.27 - 0.03 * Math.sin(z * 2)) < 0.12 && z > -9.95
  if (n >= 101 && beside(x, z) > 0.02) return dip(x, z) - 0.012 + 0.02 * (fbm(x * 4, z * 4, 23) - 0.4)
  return cut <= 0 ? pit : trench ? -0.24 + 0.03 * vn(x * 9, z * 9, 24) : h
}
const STONE = 0.045, BED = 0.026, TAKEN = (z: number) => paved(z) - STONE - BED
/** The stones as they were cut: a pattern of squares and rectangles on a grid of half a foot, no joint running on for long. Whoever meets the landing is cut to it. */
interface Slab { x0: number; x1: number; z0: number; z1: number; a: number }
/** Stones reach this far out in picture n, the sand a little further */
const LAID: [number, number][] = [[97, -5.6], [98, -6.55], [99, -7.4], [100, -8.15], [101, -8.75], [102, -9.5]], SAND: [number, number][] = [[97, -6.75], [98, -7.75], [99, -8.45], [100, -9.2], [101, -9.2]]
const slabs = ((): Slab[] => {
  const r = rng(61), gx = [...steps(PAVE.x0, LAND.x0, 0.153), ...steps(LAND.x0, LAND.x1, 0.153).slice(1), ...steps(LAND.x1, PAVE.x1, 0.153).slice(1)], gz = [...steps(-PAVE.z1, -LAND.z0, 0.153), ...steps(-LAND.z0, -PAVE.z0, 0.153).slice(1)].map((v) => -v), nx = gx.length - 1, nz = gz.length - 1, used = new Uint8Array(nx * nz), out: Slab[] = []
  const free = (i: number, j: number) => i < nx && j < nz && !used[j * nx + i] && onLand((gx[i] + gx[i + 1]) / 2, (gz[j] + gz[j + 1]) / 2) < 0, SIZE: V2[] = [[4, 4], [4, 6], [6, 4], [3, 4], [4, 3], [3, 3], [2, 3], [4, 2], [2, 2], [3, 2], [2, 4]]
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (!free(i, j)) continue; const fits = (w: number, d: number) => { for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) if (!free(i + a, j + b)) return false; return true }
    const bag = SIZE.map((q, k) => ({ q, k: r() * [1, 1.15, 1.15, 0.9, 0.9, 0.6, 0.55, 0.7, 0.35, 0.4, 0.6][k] })).sort((a, b) => b.k - a.k).map((q) => q.q); let [w, d] = bag.find(([a, b]) => fits(a, b)) ?? [1, 1]
    // no slivers left over beside it
    while (!free(i + w + 1, j) && free(i + w, j) && w < 6 && fits(w + 1, d)) w++; while (j + d === nz - 1 && fits(w, d + 1)) d++
    for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) used[(j + b) * nx + i + a] = 1; const z1 = gz[j], z0 = gz[j + d]; out.push({ x0: gx[i], x1: gx[i + w], z0, z1, a: LAID.find(([, q]) => (z0 + z1) / 2 + 0.16 * Math.sin(gx[i] * 2.1) + 0.1 * (r() - 0.5) > q)?.[0] ?? 102 })
  }
  return out
})()
/** From crushed stone to swept joints. `stone` left out: the crushed stone itself is what one walks on. */
export function patio(s: Stage, o: { stone?: LitMaterial; zinc: LitMaterial; wood: LitMaterial }) {
  const E = { x0: PAVE.x0 - 0.12, x1: PAVE.x1 + 0.12, z0: PAVE.z0 - 0.12, z1: -4.806 }, dry = (x: number, z: number) => onLand(x, z) < 0.01, crushed = loose(s, 'crushedStone', { vertexColors: true, color: '#d9dadb' }), bare = !o.stone
  // concrete of the foundation and of the landing goes on below the ground that was dug away
  s.add(s.mesh(merge([at(box(7.2, 0.5, 0.02, { bevel: 0 }), 3.75, GROUND - 0.2, -4.803), at(box(LAND.x1 - LAND.x0 - 0.004, 0.3, LAND.z0 * -1 - 4.8, { bevel: 0.004 }), (LAND.x0 + LAND.x1) / 2, SLAB - 0.152, (LAND.z0 - 4.8) / 2)]), s.mats.surface('concrete', { color: '#b9b2a6', k: [0.3, 0.2, 0, 0] })), from(95))
  // ---- the base: tipped by the barrow, raked out, run over with the plate until nothing gives any more
  const tip: [number, number, number, number, number][] = [[1.5, -5.75, 0.27, 0.62, 95], [2.55, -6.35, 0.22, 0.55, 95], [6.3, -6.5, 0.25, 0.58, 95], [2.0, -7.35, 0.24, 0.6, 95], [5.3, -8.5, 0.26, 0.62, 96], [3.0, -8.75, 0.25, 0.6, 96]]
  const heap = (x: number, z: number, n: number) => { let h = -1; for (const [a, b, H, R, w] of tip) if (n === w || (n === 95 && w === 95)) { const d = Math.hypot(x - a, z - b) / (R * (0.85 + 0.35 * vn(Math.atan2(z - b, x - a) * 1.4 + 5, a, 31))); if (d < 1.25) h = Math.max(h, H * (1 - d) * (1.1 - 0.35 * (1 - d)) + 0.02 * (fbm(x * 9, z * 9, 32) - 0.5)) } return h }
  const level = (z: number) => (bare ? paved(z) - 0.004 : TAKEN(z)), full = 0.1, front96 = (x: number) => -7.75 + 0.35 * Math.sin(x * 1.3) + 0.2 * (vn(x * 4, 2, 33) - 0.5)
  const rock = (x: number, z: number, n: number): { y: number; c: V3 } => {
    const B = level(z), bed = B - full; let y = bed - 0.03, k = 0.9 + 0.2 * fbm(x * 2.2, z * 2.2, 34)
    if (n === 95) y = Math.max(y, bed + heap(x, z, 95))
    // raked: furrows of the rake across, the edge of what has been spread running out
    if (n === 96) { const e = z - front96(x), spreadOut = B + 0.018 + 0.012 * Math.sin((x * 0.94 + z * 0.34 + 0.2 * vn(x * 2, z * 2, 35)) * 74) * vn(x * 1.6, z * 1.6, 36) + 0.02 * (fbm(x * 3, z * 3, 37) - 0.5); y = Math.max(e > 0 ? lerp(bed - 0.01, spreadOut, ss(0, 0.32, e + 0.05 * (vn(x * 13, z * 13, 38) - 0.5))) : bed - 0.03, bed + heap(x, z, 96)); if (x > 3.0 && x < 6.9 && z > -6.35 && x > LAND.x1) y = Math.min(y, B + 0.004) }
    if (n >= 97) { const lane = ((z + 4.8) / 0.46) % 1; y = B + 0.0035 * Math.exp(-((((lane + 1) % 1 - 0.5) / 0.07) ** 2)) + 0.004 * (fbm(x * 6, z * 6, 39) - 0.5); k *= 1.04 + 0.08 * Math.sin(Math.floor((z + 4.8) / 0.46) * 2.4) }
    return { y, c: [k, k * 0.985, k * 0.955] }
  }
  const xs = steps(E.x0, E.x1, 0.05, [LAND.x0, LAND.x1]), zs = steps(E.z0, E.z1, 0.05, [LAND.z0])
  for (const [n, b] of [[95, 96], [96, 97], [97, undefined]] as [number, number?][]) {
    s.add(s.mesh(sheet(xs, zs, (x, z) => rock(x, z, n), (x, z) => dry(x, z) && rock(x, z, n).y > level(z) - full - 0.02), crushed), from(n, b))
    // loose stones on it, and strayed over the earth beside it
    const r = rng(300 + n), S: { p: V3; k: number }[] = []; for (let i = 0; i < (n === 96 ? 2600 : 1500); i++) { const x = lerp(E.x0, E.x1, r()), z = lerp(E.z0, E.z1, r()), k = spread(r, 0.005, 0.017, 1.5), y = rock(x, z, n).y; if (!dry(x, z) || (n >= 97 && r() < 0.6)) continue; S.push({ p: [x, Math.max(y, level(z) - full - 0.006) - (n >= 97 ? 0.8 : 0.35) * k, z], k }) }
    // what rolled off the heaps lies round their feet, thinning out
    if (n < 97) for (const [a, b1, , R, w] of tip) if (w === n) for (let i = 0; i < 420; i++) { const t = r() * 6.283, d = R * (0.78 + 0.75 * r() ** 2.2), x = a + Math.cos(t) * d, z = b1 + Math.sin(t) * d, k = spread(r, 0.008, 0.019, 1.2); if (x < E.x0 || x > E.x1 || z < E.z0 || !dry(x, z)) continue; S.push({ p: [x, Math.max(rock(x, z, n).y, level(z) - full - 0.004) - 0.25 * k, z], k }) }
    const G = new THREE.Group(); G.add(...grit(s, S, ['#8f8d89', '#a5a29b', '#77767a', '#b7b1a6', '#6d6b69'], n)); s.add(G, from(n, b))
  }
  if (!o.stone) return
  // ---- bedding sand, an inch, drawn off over two pipes
  const grain = s.mats.surface('plaster', { color: '#c9b48e', scale: 0.35, vertexColors: true, rough: 1 }), sx = steps(PAVE.x0 - 0.05, PAVE.x1 + 0.05, 0.05, [LAND.x0, LAND.x1])
  const sandy = (x: number, z: number, end: number) => { const e = z - end - 0.1 * Math.sin(x * 1.9) - 0.16 * (vn(x * 5, end, 41) - 0.5), y = paved(z) - STONE + 0.0015 * Math.sin(x * 9 + 2 * vn(x, z * 3, 42)) + 0.003 * (vn(x * 14, z * 14, 43) - 0.5), k = 0.93 + 0.16 * fbm(x * 5, z * 5, 44) - 0.12 * ss(0.62, 0.8, vn(x * 0.9, z * 0.9, 45)); return { y: e > 0.12 ? y : lerp(paved(z) - STONE - BED - 0.012, y, ss(-0.02, 0.12, e)), c: [k, k * 0.985, k * 0.95] as V3 } }
  SAND.forEach(([n, end], i) => { const next = SAND[i + 1]?.[0], back = Math.max(LAID[i][1] + 0.55, end + 0.2), last = i === SAND.length - 1; s.add(flat(s.mesh(sheet(sx, steps(Math.max(end - 0.25, PAVE.z0 - 0.05), Math.min(-4.81, back), 0.045, [LAND.z0]), (x, z) => sandy(x, z, last ? -99 : end), dry), grain)), from(n, next)) })
  // under the stones that are down it stays as it was
  const dark = s.mats.surface('plaster', { color: '#a8946f', scale: 0.35, rough: 1 }); LAID.forEach(([n, z], i) => { const a = i ? LAID[i - 1][1] : -4.81; s.add(flat(s.mesh(sheet([PAVE.x0, LAND.x0, LAND.x1, PAVE.x1], [Math.max(z, PAVE.z0), ...(LAND.z0 < a && LAND.z0 > z ? [LAND.z0] : []), a], (_, q) => ({ y: paved(q) - STONE + 0.0045 }), dry), dark)), from(n)) })
  const pipes = (n: number, b: number, z: number) => { const y = paved(z) - STONE - 0.0105; for (const [x, l, t] of [[0.95, 1.9, 0.02], [2.62, 1.9, -0.015], [6.1, 1.5, 0.03]] as const) s.add(s.mesh(merge([at(cyl(0.0135, 0.0135, l, 20, 'z'), 0, 0, 0), at(cyl(0.0085, 0.0085, l + 0.001, 14, 'z'), 0, 0, 0)]), o.zinc, [x, y, z], [-1 / 120, t, 0]), from(n, b)); const m = new THREE.Group(); m.add(s.mesh(at(box(2.3, 0.089, 0.038, { bevel: 0.002, uv: [0.4, 0.3] }), 0, 0.0445, 0), o.wood)); m.position.set(1.85, paved(z) - STONE + 0.003, z - 0.42); m.rotation.set(0.06, 0.05, 0); s.add(m, from(n, b))
    // what the board pushes along in front of it
    const g = sheet(steps(0.75, 2.95, 0.03), steps(z - 0.66, z - 0.4, 0.02), (x, q) => { const u = (q - z + 0.445) / 0.17, h = 0.05 * Math.max(0, 1 - u * u) * (0.55 + 0.7 * vn(x * 4, n, 46)) * ss(0.75, 1.0, x) * ss(2.95, 2.7, x), k = 0.9 + 0.2 * vn(x * 20, q * 20, 47); return { y: paved(q) - STONE - 0.004 + h + 0.004 * vn(x * 30, q * 30, 48) * (h > 0.004 ? 1 : 0), c: [k, k * 0.98, k * 0.94] } }); s.add(s.mesh(g, grain), from(n, b)) }
  pipes(97, 98, -6.05); pipes(98, 99, -7.05); pipes(99, 100, -7.8)
  // ---- the stones
  const r = rng(62), tone = ['#ffffff', '#eceeec', '#dfe3e4', '#f3ece0', '#d9dfe3', '#e6e4dc', '#efe3d0', '#cfd6da'], sets = new Map<number, [Geo, string][]>()
  for (const q of slabs) {
    const j = 0.0045 + 0.0015 * r(), w = q.x1 - q.x0 - 2 * j, d = q.z1 - q.z0 - 2 * j, cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, e = () => (r() - 0.5) * 0.004, W = w / 2, D = d / 2, b = 0.003
    // sawn to size and thermalled: straight but not perfect, the arris a little ragged, corners nicked here and there
    const edge = (a: V2, c: V2): V2[] => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.max(1, Math.round(l / 0.07)), out: V2[] = [a]; for (let i = 1; i < n; i++) { const t = i / n, k = 0.0016 * (r() - 0.5) * 2 - (r() < 0.06 ? 0.004 * r() : 0); out.push([lerp(a[0], c[0], t) - ((c[1] - a[1]) / l) * k * -1, lerp(a[1], c[1], t) - ((c[0] - a[0]) / l) * k]) } return out }, C: V2[] = [[-W + e(), -D + e()], [W + e(), -D + e()], [W + e(), D + e()], [-W + e(), D + e()]]
    const g = extrude([...edge(C[0], C[1]), ...edge(C[1], C[2]), ...edge(C[2], C[3]), ...edge(C[3], C[0])], STONE, { bevel: b }).rotateX(-Math.PI / 2); metricUV(g, r() < 0.5 ? 'x' : 'z', [r() * 1.8, r() * 1.8]); at(g, cx, paved(cz) - STONE / 2 + (r() - 0.5) * 0.0016, cz, -1 / 120 * (cz < LAND.z0 ? 1 : 0) + (r() - 0.5) * 0.003, 0, (r() - 0.5) * 0.003); const c = new THREE.Color(tone[Math.floor(r() * tone.length)]).multiplyScalar(0.86 + 0.2 * r()); sets.set(q.a, [...(sets.get(q.a) ?? []), [g, `#${c.getHexString()}`]])
  }
  const face = s.mats.copy(o.stone); face.vertexColors = true; sets.forEach((l, n) => s.add(s.mesh(tinted(l), face), from(n)))
  // cut round the piers, the gap filled
  s.add(flat(s.mesh(merge(PIERS.map(([x, z, R]) => at(metricUV(new THREE.RingGeometry(R - 0.004, R + 0.013, 48).rotateX(-Math.PI / 2)), x, paved(z) + 0.0012, z))), dark)), from(102))
  // ---- joints swept full, a last skin of it still on the stones for a day
  s.add(flat(s.mesh(sheet(steps(PAVE.x0, PAVE.x1, 0.6, [LAND.x0, LAND.x1]), steps(PAVE.z0, PAVE.z1, 0.6, [LAND.z0]), (_, z) => ({ y: paved(z) - 0.0045 }), dry), s.mats.surface('plaster', { color: '#b3a68c', scale: 0.3, rough: 1 }))), from(102))
  { const X = 7.3, N = 560, D = new Uint8Array(N * N * 4), T = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i / N) * X, z = (j / N) * X, u = x * 0.8 + z * 0.6 + 0.35 * Math.sin(x * 1.4 + z), v = z * 0.8 - x * 0.6, k = ss(0.48, 0.86, 0.62 * vn(u * 1.3, v * 9, 51) + 0.38 * fbm(x * 3, z * 3, 52)) * (0.5 + 0.8 * vn(x * 34, z * 34, 53)); D.set([196, 180, 148, 255 * 0.62 * Math.min(1, k)], (j * N + i) * 4) } T.colorSpace = THREE.SRGBColorSpace; T.needsUpdate = true; T.magFilter = THREE.LinearFilter; T.wrapS = T.wrapT = THREE.RepeatWrapping
    const m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 1 })); m.map = T; m.name = 'haze'; m.transparent = true; m.depthWrite = false; m.alphaTest = 0.004; const g = sheet(steps(PAVE.x0, PAVE.x1, 1, [LAND.x0, LAND.x1]), steps(PAVE.z0, PAVE.z1, 1, [LAND.z0]), (_, z) => ({ y: paved(z) + 0.0022 }), dry), U = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) / X, (U.getY(i) + 10) / X); s.add(flat(s.mesh(g, m)), from(102, 103)) }
  // black strip that holds the outer row, spiked down every foot; the lawn covers it
  const rim = s.mats.plain({ color: '#1c1d1e', rough: 0.75 }), my = (paved(PAVE.z0) + paved(PAVE.z1)) / 2, run: Geo[] = [], spikes: V3[] = [], tilt = Math.atan((paved(PAVE.z1) - paved(PAVE.z0)) / (PAVE.z1 - PAVE.z0)), lz = PAVE.z1 - PAVE.z0
  run.push(at(box(PAVE.x1 - PAVE.x0 + 0.02, 0.04, 0.005, { bevel: 0.001 }), (PAVE.x0 + PAVE.x1) / 2, paved(PAVE.z0) - 0.033, PAVE.z0 - 0.004), at(box(PAVE.x1 - PAVE.x0 + 0.02, 0.004, 0.06, { bevel: 0.001 }), (PAVE.x0 + PAVE.x1) / 2, paved(PAVE.z0) - 0.051, PAVE.z0 - 0.034)); for (const [x, e] of [[PAVE.x0, -1], [PAVE.x1, 1]] as const) run.push(at(box(0.005, 0.04, lz, { bevel: 0.001 }), x + e * 0.004, my - 0.034, (PAVE.z0 + PAVE.z1) / 2, -tilt), at(box(0.06, 0.004, lz, { bevel: 0.001 }), x + e * 0.034, my - 0.052, (PAVE.z0 + PAVE.z1) / 2, -tilt))
  for (let x = PAVE.x0 + 0.1; x < PAVE.x1; x += 0.305) spikes.push([x, paved(PAVE.z0) - 0.045, PAVE.z0 - 0.036]); for (let z = PAVE.z0 + 0.15; z < PAVE.z1; z += 0.305) for (const x of [PAVE.x0 - 0.036, PAVE.x1 + 0.036]) spikes.push([x, paved(z) - 0.044, z]); s.add(s.mesh(merge(run), rim), from(102)); s.field(cyl(0.009, 0.007, 0.008, 12), o.zinc, spikes.map((p) => ({ p })), from(102))
}
/** What lies about while the stones go down: line, mallet, level, pads to kneel on, stones carried up and stood ready, the sand in its bags */
export function paving(s: Stage, o: { stone: LitMaterial; level: () => THREE.Object3D; pail: () => THREE.Object3D; zinc: LitMaterial }) {
  const line = s.mats.plain({ color: '#ff5a24', rough: 0.6, emissive: '#ff4a10', emissiveIntensity: 0.12 }), lay = (q: THREE.Object3D, x: number, y: number, z: number, r: number | V3, a: number, b: number) => { q.position.set(x, y, z); if (typeof r === 'number') q.rotation.y = r; else q.rotation.set(...r); s.add(q, from(a, b)) }
  const row = rng(71); LAID.slice(0, 5).forEach(([n, z0], i) => {
    const z = z0 - 0.34, y = paved(z) + 0.006, b = LAID[i + 1][0], a: V3 = [0.36, y, z], c: V3 = [7.1, y, z]
    s.add(s.mesh(merge([tube([a, [3.7, y - 0.004, z], c], 0.0022, { radial: 5, seg: 8 }), ...[a, c].map((p) => tube([p, [p[0] + 0.012, p[1] + 0.012, p[2]], [p[0], p[1] - 0.02, p[2] + 0.012], [p[0] - 0.01, p[1] - 0.05, p[2] + 0.004]], 0.002, { radial: 5, seg: 10 }))]), line), from(n, b)); s.add(s.mesh(merge([a, c].map((p) => at(cyl(0.008, 0.008, 0.34, 10), p[0], p[1] - 0.09, p[2], 0.03, 0, p[0] > 1 ? -0.05 : 0.05))), o.zinc), from(n, b))
    // one block of stones brought up on the finished part, leaning on nothing: flat, on two battens
    const w = 0.46 + 0.15 * row(), d = 0.46, X = [5.95, 2.2, 5.6, 2.55, 5.0][i], Z = z0 + [0.42, 0.55, 0.6, 0.62, 0.55][i], N = [3, 4, 3, 3, 2][i], g: [Geo, string][] = Array.from({ length: N }, (_, k) => [metricUV(at(box(w, 0.043, d, { bevel: 0.003 }), 0.02 * (row() - 0.5), 0.0385 + k * 0.0445, 0.02 * (row() - 0.5), 0, 0.09 * (row() - 0.5)), 'x', [row(), row()]), ['#eceeec', '#dfe3e4', '#f3ece0', '#d9dfe3'][k]]); const face = s.mats.copy(o.stone); face.vertexColors = true; const G = new THREE.Group(); G.add(s.mesh(tinted(g), face), s.mesh(merge([-0.14, 0.14].map((q) => at(box(0.038, 0.017, 0.5, { bevel: 0.001 }), q, 0.0085, 0))), s.mats.surface('pineOld'))); lay(G, X, paved(Z) + 0.001, Z, 0.2 * (row() - 0.5), n, b)
    const M = mallet(s), V = o.level(), mx = [2.7, 4.3, 3.0, 4.4, 3.2][i], mz = z0 + 0.22; lay(M, mx, paved(mz) + 0.001, mz, 0.6 + i * 0.9, n, b); lay(V, mx + (i % 2 ? 1.15 : -1.1), paved(mz) + 0.001, mz + 0.2, 0.12 - 0.3 * i, n, b)
    const pads = scan(s, 'knee-pads', { tint: '#6f8a86', rough: 1.4 }); if (pads) lay(pads, mx + 0.5, paved(mz) + 0.001, mz + 0.42, 1.2 + i, n, b)
  })
  lay(o.pail(), 1.35, paved(-6.2) + 0.001, -6.2, 0.4, 99, 101)
  // sand for the joints
  for (const [x, z, q, k, b] of [[1.25, -7.0, 0.25, 0, 103], [1.31, -7.03, 0.42, 1, 103], [2.05, -7.55, 1.35, 0, 103]] as const) lay(sandBag(s, 2 + k), x, paved(z) + 0.001 + k * 0.088, z, q, 102, b)
}
/** Bag of joint sand lying on its side, half a hundredweight, printed */
export function sandBag(s: Stage, seed = 1): THREE.Group {
  const g = new THREE.Group(), q = softBox(0.56, 0.095, 0.34, 0.042, 7), p = q.attributes.position as THREE.BufferAttribute, H = (x: number, z: number) => 1 - 0.32 * Math.abs(x / 0.28) ** 5 + 0.14 * (vn(x * 8 + seed, z * 8, 3) - 0.5)
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + 0.006 * (vn(z * 20, y * 20 + seed, 4) - 0.5), y > 0 ? y * H(x, z) + 0.004 * (vn(x * 40, z * 26 + seed, 5) - 0.5) : y, z * (1 - 0.05 * Math.abs(x / 0.28) ** 6)) } q.computeVertexNormals()
  const top = (x: number, z: number) => 0.0478 + 0.0475 * H(x, z) + 0.0012, ink = s.mats.plain({ color: '#1f4c6b', rough: 0.6 })
  g.add(s.mesh(at(q, 0, 0.0475, 0), s.mats.plain({ color: '#d9cfae', rough: 0.55 })), flat(s.mesh(merge([letters('JOINT SAND', 0.0072, (x, y) => [x - 0.19, top(x - 0.19, -y + 0.03), -y + 0.03]), letters('POLYMERIC  TAN  50 LB', 0.0032, (x, y) => [x - 0.17, top(x - 0.17, -y + 0.085), -y + 0.085])]), ink))); return g
}
/** Vibrating plate: cast sole turned up at both ends, engine with its shroud and tank, belt guard, water tank, looped handle toward -x */
export function compactor(s: Stage): THREE.Group { return settled(s, plate(s), 0.8, 3, '#8d8272') }
function plate(s: Stage): THREE.Group {
  const g = new THREE.Group(), m = s.mats, steel = m.surface('brushed', { color: '#7f7c76', rough: 1.7 }), paint = m.plain({ color: '#9a7a2c', rough: 0.72 }), dark = m.plain({ color: '#1f2123', rough: 0.6 }), grey = m.plain({ color: '#8b8d8e', rough: 0.5, metal: 0.4 }), red = m.plain({ color: '#6f2a22', rough: 0.6 })
  const sole: V2[] = [[-0.3, 0.075], [-0.25, 0.02], [-0.22, 0], [0.2, 0], [0.25, 0.02], [0.32, 0.09]]; g.add(s.mesh(extrude([...sole, ...sole.slice().reverse().map(([a, b]): V2 => [a * 0.985, b + 0.016])], 0.46, { bevel: 0.002 }), steel))
  g.add(s.mesh(merge([at(box(0.4, 0.045, 0.25, { bevel: 0.006 }), -0.02, 0.045, 0), at(cyl(0.062, 0.062, 0.3, 26, 'z', 0.006), 0.13, 0.085, 0), at(box(0.42, 0.012, 0.28, { bevel: 0.003 }), -0.05, 0.165, 0), ...[-1, 1].flatMap((q) => [-0.21, 0.12].map((x) => at(cyl(0.02, 0.02, 0.09, 14), x, 0.115, q * 0.11)))]), paint))
  // engine: finned block, recoil shroud toward -z, tank on top, muffler, air cleaner
  g.add(s.mesh(merge([...Array.from({ length: 8 }, (_, i) => at(box(0.15, 0.005, 0.15, { bevel: 0.001 }), 0.02, 0.235 + i * 0.011, 0.0)), at(box(0.13, 0.13, 0.13, { bevel: 0.01 }), 0.02, 0.24, 0), at(box(0.17, 0.05, 0.17, { bevel: 0.008 }), -0.04, 0.195, 0)]), grey), s.mesh(merge([at(cyl(0.095, 0.1, 0.06, 32, 'z', 0.01), -0.04, 0.265, -0.115), at(softBox(0.26, 0.095, 0.2, 0.03), -0.05, 0.375, -0.01)]), red))
  g.add(s.mesh(merge([at(cyl(0.028, 0.028, 0.02, 20, 'y', 0.004), -0.09, 0.43, -0.01), ...Array.from({ length: 5 }, (_, i) => at(new THREE.TorusGeometry(0.026 + i * 0.012, 0.0022, 6, 30), -0.04, 0.265, -0.148)), at(softBox(0.1, 0.09, 0.08, 0.014), 0.12, 0.33, 0.07), at(box(0.3, 0.13, 0.028, { bevel: 0.012 }), 0.05, 0.14, 0.165), at(box(0.05, 0.016, 0.012, { bevel: 0.004 }), 0.06, 0.29, -0.13)]), dark), s.mesh(at(softBox(0.12, 0.07, 0.08, 0.014), 0.12, 0.27, -0.07), m.plain({ color: '#5d5149', rough: 0.8, metal: 0.5 })))
  // water tank over the front, handle folded back
  g.add(s.mesh(at(softBox(0.13, 0.19, 0.36, 0.03), 0.245, 0.37, 0), m.plain({ color: '#a9a593', rough: 0.6 })), s.mesh(at(cyl(0.024, 0.024, 0.016, 18, 'y', 0.003), 0.245, 0.472, 0.08), dark), s.mesh(tube([[0.24, 0.28, -0.1], [0.27, 0.2, -0.1], [0.29, 0.13, -0.05]], 0.006, { radial: 8 }), dark), s.mesh(pipe([[0.3, 0.115, -0.2], [0.3, 0.115, 0.2]], 0.009), dark))
  g.add(s.mesh(merge([pipe([[-0.2, 0.17, -0.17], [-0.32, 0.38, -0.18], [-0.78, 0.92, -0.18], [-0.86, 0.95, -0.18], [-0.86, 0.95, 0.18], [-0.78, 0.92, 0.18], [-0.32, 0.38, 0.18], [-0.2, 0.17, 0.17]], 0.0135, 0.05, 14), at(cyl(0.011, 0.011, 0.35, 12, 'z'), -0.5, 0.592, 0)]), paint), s.mesh(merge([at(cyl(0.0175, 0.0175, 0.24, 16, 'z', 0.004), -0.86, 0.95, 0), at(box(0.05, 0.012, 0.012, { bevel: 0.002 }), -0.76, 0.93, 0.18)]), dark)); return g
}
/** Landscape rake lying teeth down: wide aluminium head, long handle toward +x */
export function rake(s: Stage, wood: LitMaterial, zinc: LitMaterial): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(at(cyl(0.0145, 0.0125, 1.62, 16, 'x'), 0.86, 0.105, 0, 0, 0, -0.045), wood), s.mesh(merge([at(box(0.02, 0.028, 0.91, { bevel: 0.003 }), 0, 0.085, 0), ...Array.from({ length: 30 }, (_, i) => at(cyl(0.0035, 0.0022, 0.078, 8), -0.002, 0.04, -0.435 + i * 0.03)), at(cyl(0.017, 0.017, 0.12, 14, 'x'), 0.08, 0.137, 0, 0, 0, -0.045), ...[-1, 1].map((q) => tube([[0.13, 0.135, 0], [0.06, 0.11, q * 0.12], [0.005, 0.095, q * 0.24]], 0.004, { radial: 8 }))]), zinc)); return g
}

// ---- where the roof's water goes ------------------------------------------------------------------------------

/** The downspout ends over a grate in the paving; from there a pipe under ground leads past it to a pop-up in the lawn */
export function drain(s: Stage, x: number, z: number) {
  const black = s.mats.plain({ color: '#1a1b1c', rough: 0.7 }), green = s.mats.plain({ color: '#3f5a35', rough: 0.65 }), y = paved(z), w = 0.225
  const ribs = (pts: V3[], r0: number) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), L = c.getLength(), n = Math.round(L / 0.008), g = new THREE.TubeGeometry(c, n, r0, 14), p = g.attributes.position as THREE.BufferAttribute, N = g.attributes.normal; for (let i = 0; i < p.count; i++) { const k = 0.0035 * Math.cos(Math.floor(i / 15) * Math.PI * 0.5); p.setXYZ(i, p.getX(i) + N.getX(i) * k, p.getY(i) + N.getY(i) * k, p.getZ(i) + N.getZ(i) * k) } g.computeVertexNormals(); return metricUV(g) }
  s.add(s.mesh(ribs([[x + 0.08, y - 0.13, z - 0.02], [7.1, y - 0.14, z - 0.15], [7.27, GROUND - 0.175, z - 0.6], [7.3, GROUND - 0.18, -6.4], [7.24, GROUND - 0.185, -8], [7.27, GROUND - 0.19, -9.8]], 0.056), black), from(95, 97))
  s.add(s.mesh(at(box(w - 0.01, 0.2, w - 0.01, { bevel: 0.004 }), x, y - 0.106, z), black), from(95))
  const bar = (n: number, r: number) => Array.from({ length: n }, (_, i) => at(box(w - 0.03, 0.006, r, { bevel: 0.001 }), 0, 0.001, -w / 2 + 0.028 + (i * (w - 0.056)) / (n - 1))); s.add(s.mesh(at(merge([...bar(9, 0.009), ...[-1, 1].flatMap((q) => [at(box(w, 0.012, 0.017, { bevel: 0.002 }), 0, 0, q * (w / 2 - 0.0085)), at(box(0.017, 0.012, w, { bevel: 0.002 }), q * (w / 2 - 0.0085), 0, 0)]), at(box(0.01, 0.007, w - 0.02, { bevel: 0.001 }), 0, -0.001, 0)]), x, y - 0.001, z), black), from(95))
  s.add(s.mesh(at(lathe([[0, -0.03], [0.092, -0.03], [0.092, -0.004], [0.086, 0.004], [0.05, 0.012], [0, 0.014]], 40), 7.27, GROUND + 0.006, -9.9), green), from(97))
}

// ---- lawn made good ---------------------------------------------------------------------------------------------

interface Strip { x0: number; x1: number; z: number; a: number; q: number }
const SW = 0.406, SL = 1.37
/** Strips of sod in running bond, along the house: where the ground is `bare`, row after row away from the paving, picture by picture */
export function sodStrips(bare: (x: number, z: number) => number): Strip[] {
  const out: Strip[] = [], ok = (x: number, z: number) => beside(x, z) > 0.012 && !(x < 7 && z > PAVE.z0 && x > PAVE.x0) && z < -4.84 && !(x > -4.8 && x < -2.96 && z > -9.25 && z < -7.36) && !(x > -2.98 && x < 0.44 && z > -9.95 && z < -7.45), open = (x: number, z: number) => bare(x, z) > -0.04
  for (let j = 0, z = PAVE.z0 - 0.012 - SW / 2; z > -10.5; z -= SW, j++) strew(z, j); for (let j = 1, z = PAVE.z0 - 0.012 + SW / 2; z < -4.8; z += SW, j++) strew(z, j + 40)
  function strew(z: number, j: number) { for (let x = 8.75 + SL - (j < 40 ? (j * 0.37) % 1 : j % 2 ? 0 : 0.56) * SL; x > -5; x -= SL) {
    // cut with a knife where something is in the way
    let a = -1; const n = 28; for (let i = 0; i <= n; i++) { const u = x - SL + (i / n) * SL, free = i < n && u < 8.85 && [-0.4, 0, 0.4].every((d) => ok(u + SL / n / 2, z + d * SW)) && [-0.4, 0, 0.4].some((d) => open(u + SL / n / 2, z + d * SW)); if (free && a < 0) a = i; if (!free && a >= 0) { if (i - a > 3) out.push({ x0: x - SL + (a / n) * SL + 0.003, x1: x - SL + (i / n) * SL - 0.003, z, a: 106, q: (j * 7 + i) % 13 }); a = -1 } } } }
  // the corner by the drive first, the far end last
  const far = (t: Strip) => (t.x0 + t.x1 > 6 ? 0 : 20) + (t.z < PAVE.z0 ? (PAVE.z0 - t.z) * 3 : (PAVE.z0 - t.z) * 0.35) - (t.x0 + t.x1) * 0.12; out.sort((p, q) => far(p) - far(q)); const right = out.filter((t) => t.x0 + t.x1 > 6), left = out.filter((t) => t.x0 + t.x1 <= 6); right.forEach((t, i) => { const k = i / right.length; t.a = k < 0.28 ? 102 : k < 0.62 ? 103 : k < 0.94 ? 104 : 105 }); left.forEach((t, i) => { t.a = i < left.length * 0.55 ? 105 : 106 }); for (const t of out) if (t.x1 > 7.4 && t.z > -9.2 && t.z < -7.5) t.a = 106 /* where the pallet stands */; return out
}
/** How much of the grass stands on what lies there in picture n: nothing on bare earth, short at the seams */
export function sodded(strips: Strip[], x: number, z: number, n: number): number { for (const t of strips) if (n >= t.a && x > t.x0 && x < t.x1 && Math.abs(z - t.z) < SW / 2) return lerp(0.42, 0.8, ss(0.006, 0.05, Math.min(x - t.x0, t.x1 - x, SW / 2 - Math.abs(z - t.z)))); return 0 }
/** A strip rolled up, `turns` around its own soil: what is grass and what is earth. Axis along z, lying on y = 0; `free` metres of it still flat toward -x */
function roll(): [Geo, Geo] {
  const T = 0.027, r0 = 0.018, N = 150, a1 = 25.6, at0 = (a: number, o: number): V2 => { const r = r0 + (T * a) / 6.2832 + o + 0.0022 * Math.sin(a * 2.3); return [Math.cos(a) * r, Math.sin(a) * r * 0.95] }, band = (lo: number, hi: number, w: number) => { const l: V2[] = [], u: V2[] = []; for (let i = 0; i <= N; i++) { const a = (i / N) * a1; l.push(at0(a, lo)); u.push(at0(a, hi)) } return extrude([...u, ...l.reverse()], w, { bevel: 0 }) }
  const R = r0 + (T * a1) / 6.2832 + 0.012; return [at(metricUV(band(0.0085, 0.0215, SW)), 0, R * 0.95, 0), at(metricUV(band(0.001, 0.0095, SW + 0.004)), 0, R * 0.95, 0)]
}
export function sod(s: Stage, strips: Strip[], o: { pallet: () => THREE.Object3D; soil: LitMaterial; at: V3; ry: number }) {
  const turf = s.mats.surface('turf', { vertexColors: true }), earth = loose(s, 'earth', { cA: '#5a4632', cB: '#3a2c1f', cC: '#6d5a45' }), H = (x: number, z: number) => GROUND + Math.max(dip(x, z), -0.075) + 0.02
  const by = new Map<number, Strip[]>(); for (const t of strips) by.set(t.a, [...(by.get(t.a) ?? []), t])
  by.forEach((l, n) => {
    const tops: Geo[] = [], sides: Geo[] = []
    for (const t of l) { const e = 0.02 * (t.q / 13 - 0.5), xs = steps(t.x0, t.x1, 0.09), zs = steps(t.z - SW / 2 + 0.003, t.z + SW / 2 - 0.003, 0.08), lift = 0.004 * (t.q % 3), k = 0.92 + 0.012 * t.q, top = (x: number, z: number) => H(x, z) + lift + 0.006 * (vn(x * 5, z * 5, 61) - 0.5) - 0.006 * Math.exp(-Math.min(x - t.x0, t.x1 - x, SW / 2 - Math.abs(z - t.z)) / 0.02); void e
      tops.push(sheet(xs, zs, (x, z) => { const c = k * (0.94 + 0.12 * vn(x * 3, z * 3, 62)); return { y: top(x, z), c: [c * (1 + 0.04 * (t.q % 4 === 1 ? 1 : 0)), c, c * 0.95] } }))
      // cut edge: roots and black soil
      const loop: V2[] = [...xs.map((x): V2 => [x, zs[0]]), ...zs.map((z): V2 => [t.x1, z]), ...xs.slice().reverse().map((x): V2 => [x, zs[zs.length - 1]]), ...zs.slice().reverse().map((z): V2 => [t.x0, z])], P: number[] = [], I: number[] = []; loop.forEach(([x, z], i) => { const y = top(x, z), q = 0.004 * (vn(x * 30, z * 30, 63) - 0.5), cx = (t.x0 + t.x1) / 2; P.push(x, y - 0.001, z, x + Math.sign(x - cx) * q, y - 0.042, z + q); if (i) { const a = i * 2; I.push(a - 2, a, a - 1, a, a + 1, a - 1) } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); sides.push(metricUV(g)) }
    s.add(flat(s.mesh(join(tops), turf)), from(n, 107)); const side = s.mats.copy(earth); side.side = THREE.DoubleSide; s.add(flat(s.mesh(merge(sides), side)), from(n, 107))
  })
  // the pallet, three layers of rolls, taken off from the top; a few carried out to where the row ends
  const [green, brown] = roll(), G = new THREE.Group(); G.position.set(...o.at); G.rotation.y = o.ry; s.add(o.pallet(), from(101, 106), G); s.group.add(G)
  const items: FieldItem[] = []; [[5, 0], [5, 1], [4, 2]].forEach(([n, y]) => { for (const z of [-0.23, 0.23]) for (let i = 0; i < n; i++) { const k = items.length; items.push({ p: [(i - (n - 1) / 2) * 0.232, 0.136 + y * 0.197, z + 0.02 * Math.sin(k * 3)], r: [0, 0.05 * Math.sin(k * 5), 0], color: ['#ffffff', '#ece7da', '#f7f4ea', '#dfd8c8'][k % 4], ...from(101, y === 2 ? 102 : y === 1 ? (z > 0 ? 103 : 104) : z > 0 ? 105 : 106) }) } })
  const mg = s.mats.surface('turf'), out: FieldItem[] = ([[7.75, -9.95, 0.5, 102, 103], [7.2, -10.12, 1.9, 102, 104], [5.4, -10.05, 0.2, 103, 104], [4.4, -9.95, 1.2, 103, 105], [3.4, -9.9, 0.1, 104, 105]] as const).map(([x, z, q, a, b]) => ({ p: [x, GROUND + 0.012, z] as V3, r: [0, q, 0] as V3, ...from(a, b) }))
  for (const [l, p] of [[items, G], [out, s.group]] as [FieldItem[], THREE.Object3D][]) { s.field(green, mg, l, { uvJitter: [1, 1] }, p); s.field(brown, earth, l, { uvJitter: [1, 1] }, p) }
}
const join = (l: Geo[]): Geo => { const g = new THREE.BufferGeometry(), I: number[] = []; let c = 0; for (const q of l) { for (const i of q.index!.array) I.push(i + c); c += q.attributes.position.count } for (const [k, w] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) { const a = new Float32Array(c * w); let o = 0; for (const q of l) { a.set(q.attributes[k].array as Float32Array, o); o += q.attributes[k].array.length } g.setAttribute(k, new THREE.BufferAttribute(a, w)) } g.setIndex(I); return g }
/** The turf round the paving once everything is grown in: the lawn's own colours, brought down to the edge of the stones */
export function bank(s: Stage, tone: (x: number, z: number) => V3) {
  const xs = steps(OPEN.x0, OPEN.x1, 0.1, [PAVE.x0, PAVE.x1]), zs = steps(OPEN.z0, -4.76, 0.1, [PAVE.z0]); s.add(flat(s.mesh(sheet(xs, zs, (x, z) => ({ y: GROUND + dip(x, z), c: tone(x, z) }), (x, z) => beside(x, z) > 0.001), s.mats.surface('turf', { vertexColors: true }))), from(107))
}

// ---- power --------------------------------------------------------------------------------------------------------

/** Outlet for outdoors on a wall at z = 0: block on the siding, box, GFCI, clear cover that shuts over a plug, with a cord leaving through its lower lip if `cord` */
export function gfci(s: Stage, white: LitMaterial, cord?: THREE.Object3D): THREE.Group {
  const g = new THREE.Group(), m = s.mats, clear = m.glass({ tint: '#eef2f2', opacity: 0.26 }), grey = m.plain({ color: '#c9cac8', rough: 0.5 })
  g.add(s.mesh(merge([at(box(0.15, 0.2, 0.02, { bevel: 0.005 }), 0, 0, 0.01), at(box(0.13, 0.18, 0.006, { bevel: 0.002 }), 0, 0, 0.022)]), white)); const face = outletCover(s, { gfci: true }).group(s); face.position.z = 0.026; g.add(face)
  g.add(s.mesh(merge([at(box(0.092, 0.012, 0.024, { bevel: 0.002 }), 0, 0.066, 0.037), at(box(0.092, 0.012, 0.024, { bevel: 0.002 }), 0, -0.066, 0.037), ...[-1, 1].map((q) => at(box(0.01, 0.144, 0.024, { bevel: 0.002 }), q * 0.046, 0, 0.037)), at(cyl(0.004, 0.004, 0.1, 12, 'x'), 0, 0.077, 0.049)]), grey))
  // the hood: four walls and a front, hollow, a latch at the bottom
  g.add(s.mesh(merge([at(softBox(0.104, 0.15, 0.003, 0.0014), 0, 0, 0.112), ...[-1, 1].map((q) => at(box(0.0024, 0.148, 0.062, { bevel: 0.0008 }), q * 0.051, 0, 0.081)), at(box(0.1, 0.0024, 0.062, { bevel: 0.0008 }), 0, 0.0735, 0.081), ...[-1, 1].map((q) => at(box(0.032, 0.0024, 0.062, { bevel: 0.0008 }), q * 0.034, -0.0735, 0.081))]), clear), s.mesh(at(box(0.026, 0.012, 0.006, { bevel: 0.002 }), 0, -0.069, 0.115), grey))
  if (cord) g.add(cord); return g
}
/** Low-voltage transformer for the lights in caps and stairs, on a wall at z = 0: steel box with a photo eye, its lead to an outlet, grey conduit up to `up` */
export function transformer(s: Stage, up: number): THREE.Group {
  const g = new THREE.Group(), m = s.mats, box0 = m.plain({ color: '#2b2d2f', rough: 0.55, metal: 0.3 }), pvc = m.plain({ color: '#8d9194', rough: 0.55 }), ink = m.plain({ color: '#c9c7c0', rough: 0.6 })
  g.add(s.mesh(merge([at(box(0.17, 0.27, 0.115, { bevel: 0.006 }), 0, 0, 0.072), at(box(0.176, 0.012, 0.128, { bevel: 0.003 }), 0, 0.138, 0.074), at(box(0.05, 0.36, 0.004, { bevel: 0.001 }), 0, 0, 0.006), at(cyl(0.008, 0.008, 0.012, 14, 'z', 0.002), 0.055, 0.0, 0.134)]), box0), flat(s.mesh(merge([letters('LOW VOLTAGE LIGHTING', 0.0011, (x, y) => [x - 0.066, y + 0.07, 0.1302]), letters('120 W  12 V', 0.0011, (x, y) => [x - 0.066, y + 0.052, 0.1302])]), ink)))
  g.add(s.mesh(merge([at(cyl(0.0107, 0.0107, up - 0.17, 16), -0.05, (up + 0.17) / 2 - 0.02, 0.03), at(cyl(0.0145, 0.0145, 0.035, 16), -0.05, 0.158, 0.03), ...Array.from({ length: Math.max(1, Math.round((up - 0.2) / 0.55)) }, (_, i) => [at(box(0.055, 0.016, 0.0025, { bevel: 0.0008 }), -0.05, 0.36 + i * 0.55, 0.002), at(cyl(0.0125, 0.0125, 0.016, 16), -0.05, 0.36 + i * 0.55, 0.03)]).flat()]), pvc)); return g
}

/** Clear bag a rail came in, `l` long, pulled off: flat, thrown into long folds, one end twisted over */
export function polySleeve(s: Stage, l: number, seed = 0): THREE.Mesh {
  const m = s.mats.copy(s.mats.plain({ color: '#e6ebec', rough: 0.16, opacity: 0.36 })); m.side = THREE.DoubleSide; m.name = 'film'; const nx = Math.round(l / 0.016), nz = 40, P: number[] = [], U: number[] = [], I: number[] = [], w = 0.19
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const u = i / nx, v = j / nz - 0.5, x = (u - 0.5) * l, pinch = 0.45 + 0.75 * vn(u * 5 + seed * 3, 1, 81), wave = 0.09 * Math.sin(u * 5 + seed * 2) + 0.05 * (vn(u * 9, seed, 82) - 0.5), fold = Math.abs(vn(x * 3 + seed, v * 7, 83) - 0.5) * 2, fine = Math.abs(vn(x * 13 + v * 9, v * 16 + seed, 84) - 0.5) * 2, k = 0.5 + v
    P.push(x + 0.03 * (vn(v * 6, u * 12, 85) - 0.5), 0.001 + 0.03 * (1 - fold) ** 3 * Math.min(1, 6 * k * (1 - k)) + 0.012 * (1 - fine) ** 2 * vn(x * 2, seed, 86), v * w * 2 * pinch + wave); U.push(x, v); if (i && j) { const d = i * (nz + 1) + j; I.push(d - nz - 2, d - 1, d - nz - 1, d - nz - 1, d - 1, d) }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return flat(s.mesh(g, m))
}

// ---- what people bring ----------------------------------------------------------------------------------------------

/** Mat for under the grill: dark, a rolled rim, scuffed and spattered with fat */
export function grillMat(s: Stage, w: number, d: number): THREE.Mesh {
  const g = sheet(steps(-w / 2, w / 2, 0.02), steps(-d / 2, d / 2, 0.02), (x, z) => { const e = Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)), k = 0.86 + 0.3 * fbm(x * 5, z * 5, 71) + 0.5 * ss(0.8, 0.95, vn(x * 38, z * 38, 72)) * ss(0.3, 0.1, Math.abs(z - 0.05)); return { y: 0.0045 + 0.0022 * ss(0.03, 0.012, e) - 0.004 * ss(0.006, 0, e), c: [k, k * 0.98, k * 0.95] } }); return s.mesh(g, s.mats.surface('felt', { color: '#3a3a3a', vertexColors: true }))
}
/** Tongs and a spatula hung on hooks in a row, handles up: spread along x, hanging from y = 0, wall behind at z = 0 */
export function grillTools(s: Stage): Parts {
  const p = new Parts(), steel = s.mats.surface('brushed', { color: '#c9cbcb', rough: 1.1 }), grip = s.mats.plain({ color: '#1d1c1b', rough: 0.6 })
  p.add(steel, tube([[0, 0.012, 0.006], [0, -0.012, 0.012], [0, -0.004, 0.024]], 0.002, { radial: 8 }), at(box(0.018, 0.24, 0.002, { bevel: 0.0005 }), 0, -0.25, 0.016), at(box(0.082, 0.1, 0.0016, { bevel: 0.0005 }), 0, -0.41, 0.019, 0.06)); p.add(grip, at(softBox(0.022, 0.13, 0.013, 0.005), 0, -0.078, 0.016))
  p.add(steel, tube([[0.12, 0.012, 0.006], [0.12, -0.012, 0.012], [0.12, -0.004, 0.024]], 0.002, { radial: 8 }), ...[-1, 1].map((q) => at(box(0.015, 0.36, 0.0018, { bevel: 0.0005 }), 0.12 + q * 0.012, -0.2, 0.017, 0, q * 0.5, q * 0.03)), ...[-1, 1].map((q) => at(softBox(0.026, 0.05, 0.006, 0.0025), 0.12 + q * 0.018, -0.395, 0.018, 0, q * 0.4, 0))); return p
}
/** Dish towel thrown over a bar that runs along x at y = 0: two halves of unlike length, soft folds down them */
export function towel(s: Stage, color: string, w = 0.3, l0 = 0.34, l1 = 0.22): THREE.Mesh {
  const P: number[] = [], U: number[] = [], I: number[] = [], n = 40, L = l0 + l1 + 0.05, k = 70; for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) { const u = (i / n - 0.5) * w, v = (j / k) * L, f = Math.sin(u * 46 + 1) * 0.6 + Math.sin(u * 21 + 2) * 0.7, hang = v < l0 ? l0 - v : Math.max(0, v - l0 - 0.05), front = v < l0, a = v >= l0 && v <= l0 + 0.05 ? ((v - l0) / 0.05) * Math.PI : 0, b = 0.008 * f * ss(0.02, 0.2, hang), y = a ? 0.012 * Math.sin(a) : -hang, z = a ? 0.014 * Math.cos(a) : front ? 0.014 + b : -0.014 - 0.6 * b; P.push(u * (1 - 0.1 * ss(0, 0.3, hang)), y, z); U.push(u, v); if (i && j) { const d = j * (n + 1) + i; I.push(d - n - 2, d - n - 1, d - 1, d - 1, d - n - 1, d) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = s.mats.copy(s.mats.surface('linen', { color })); m.side = THREE.DoubleSide; return s.mesh(g, m)
}
/** Base of a market umbrella: round cast plate with a raised rim, tube with its two thumb screws */
export function umbrellaBase(s: Stage): THREE.Mesh {
  return s.mesh(merge([lathe([[0, 0], [0.225, 0], [0.235, 0.006], [0.235, 0.022], [0.225, 0.03], [0.2, 0.034], [0.09, 0.046], [0.045, 0.062], [0.034, 0.075], [0, 0.075]], 56, 0.35), at(cyl(0.0285, 0.0285, 0.34, 26, 'y', 0.003), 0, 0.22, 0), at(cyl(0.032, 0.032, 0.03, 26, 'y', 0.003), 0, 0.375, 0), ...[0.17, 0.33].flatMap((y) => [at(cyl(0.005, 0.005, 0.04, 12, 'x'), 0.045, y, 0), at(cyl(0.017, 0.017, 0.014, 8, 'x', 0.003), 0.066, y, 0)])]), s.mats.plain({ color: '#26282a', rough: 0.62, metal: 0.35 }))
}
