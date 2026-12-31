import * as THREE from 'three'
import type { FieldItem, Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, extrude, lathe, merge, metricUV, plane, rng, softBox, tube, type V3 } from './geo'
import type { Opening } from './envelope'
import { field2 } from './basement'
import { letters } from './cellar'
import { scan } from './scans'

/**
 * The weeks between paint and handover, close up: planks going down row by row, the paper laid over them, big stone set on the
 * chimney, a bar framed, sheathed and measured for its top. What lies about is used: smeared, trodden on, taped twice.
 */
type V2 = [number, number]
type Geo = THREE.BufferGeometry
const M = (s: Stage) => s.mats
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** A sheet over the floor: `f` gives the height and, if wanted, the colour at a spot. Texture runs with x and z, as on `prints` */
function sheet(xs: V2, zs: V2, st: number, f: (x: number, z: number) => { y: number; c?: V3 }, turn = 0, o: V2 = [0, 0]): Geo {
  const nx = Math.max(1, Math.round((xs[1] - xs[0]) / st)), nz = Math.max(1, Math.round((zs[1] - zs[0]) / st)), P: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [], c = Math.cos(turn), d = Math.sin(turn)
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const u = xs[0] + ((xs[1] - xs[0]) * i) / nx, v = zs[0] + ((zs[1] - zs[0]) * j) / nz, x = o[0] + u * c + v * d, z = o[1] - u * d + v * c, q = f(x, z); P.push(x, q.y, z); U.push(x, z); C.push(...(q.c ?? [1, 1, 1])) }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, e = a + nx + 1; I.push(a, e, b, b, e, e + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g
}
/** Drops and smears of mortar: flat, ragged, thicker in the middle */
function splat(r: number, h: number, seed: number): Geo { const q = rng(seed * 31 + 7), n = 22, k = Array.from({ length: n }, () => 0.72 + 0.5 * q()), P: number[] = [0, h, 0], I: number[] = []; for (const [f, y] of [[0.62, h * 0.85], [1, 0]]) for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, w = r * f * (0.55 * k[i] + 0.45 * k[(i + 1) % n]); P.push(Math.cos(a) * w, y, Math.sin(a) * w) } for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(0, 1 + j, 1 + i, 1 + i, 1 + j, 1 + n + i, 1 + j, 1 + n + j, 1 + n + i) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g) }

/** Lettering with a fat marker: capitals of a few strokes, no two quite alike. `h` letter height, `w` width of the stroke; reads along +x, faces +z. */
const HAND: Record<string, string> = { A: '0,0 .28,1 .58,0/.1,.38 .5,.4', B: '0,0 .02,1 .4,.98 .5,.8 .38,.55 .02,.52/.38,.55 .56,.3 .42,.02 0,0', C: '.55,.84 .34,1 .1,.84 0,.5 .1,.12 .34,0 .56,.14', D: '0,0 .02,1 .36,.94 .56,.6 .5,.24 .3,.03 0,0', E: '.5,1 .02,.98 0,0 .52,.03/.02,.52 .4,.54', F: '.5,1 .02,.98 0,0/.02,.52 .4,.54', G: '.55,.84 .3,1 .06,.76 0,.4 .14,.06 .4,0 .56,.2 .55,.45 .32,.44', H: '.02,1 0,0/.52,1 .5,0/0,.5 .5,.53', I: '.06,1 .04,0', K: '.02,1 0,0/.5,1 .02,.42/.15,.56 .54,0', L: '.02,1 0,.02 .48,.03', M: '0,0 .06,1 .3,.38 .54,1 .62,0', N: '0,0 .03,1 .48,0 .52,1', O: '.3,1 .08,.86 0,.5 .08,.12 .3,0 .5,.14 .58,.5 .5,.88 .27,1', P: '0,0 .02,1 .4,.97 .52,.78 .38,.52 .02,.47', R: '0,0 .02,1 .4,.97 .5,.78 .38,.54 .02,.5/.2,.51 .54,0', S: '.5,.88 .3,1 .06,.85 .12,.6 .42,.44 .5,.2 .28,0 .02,.12', T: '0,1 .56,.98/.28,1 .27,0', U: '.02,1 .02,.25 .24,0 .48,.22 .52,1', V: '0,1 .28,0 .56,1', W: '0,1 .14,0 .32,.66 .5,0 .66,1', '0': '.25,1 .04,.8 0,.4 .1,.05 .28,0 .46,.2 .5,.62 .4,.94 .22,1', '1': '.02,.8 .2,1 .18,0', '2': '.02,.8 .2,1 .44,.86 .4,.56 0,.02 .5,.03', '7': '0,.98 .48,1 .18,0', '-': '.04,.46 .4,.48', '/': '0,-.05 .4,1.05' }
export function marker(text: string, h: number, w = h * 0.13, seed = 1): Geo {
  const r = rng(seed * 11 + text.length), P: number[] = [], I: number[] = []; let x = 0
  for (const c of text) { const q = HAND[c]; if (!q) { x += 0.5 * h; continue } const k = 0.92 + 0.16 * r(), dy = (r() - 0.5) * 0.08 * h, sl = 0.06 + (r() - 0.5) * 0.1; let far = 0
    for (const s of q.split('/')) { const p = s.split(' ').map((v) => { const [a, b] = v.split(',').map(Number); far = Math.max(far, a); return [x + (a * k + b * sl + (r() - 0.5) * 0.03) * h, dy + (b * k + (r() - 0.5) * 0.03) * h] as V2 }); for (let i = 1; i < p.length; i++) { const [a, b] = p[i - 1], [d, e] = p[i], l = Math.hypot(d - a, e - b) || 1, u = ((d - a) / l) * w * 0.5, v = ((e - b) / l) * w * 0.5, j = P.length / 3, z = i * 1e-5; P.push(a - u * 0.8 + v, b - v * 0.8 - u, z, d + u * 0.8 + v, e + v * 0.8 - u, z, d + u * 0.8 - v, e + v * 0.8 + u, z, a - u * 0.8 - v, b - v * 0.8 + u, z); I.push(j, j + 1, j + 2, j, j + 2, j + 3) } } x += (far + 0.2) * h * k }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g)
}

// ---- floor --------------------------------------------------------------------------------------------

/** Where a board is cut from the oak picture (centre in metres, course counted from the bottom): long quiet grain, now and then a knot. Short pieces used to be squeezed, which drew the grain up into rings. */
const CLEAR: V2[] = [[3.12, 9], [2.76, 9], [3.02, 3], [3.28, 3], [2.5, 3], [2.62, 0], [1.84, 0], [3.28, 0], [3.41, 5], [0.92, 2], [2.62, 6], [1.31, 8]], KNOTTY: V2[] = [[2.1, 9], [1.1, 6], [2.1, 2], [1.9, 3]]
export interface Plank { x0: number; x1: number; z: number; t: number; color: string }
/** One board, face up, eased along its long edges only: the ends butt tight. */
const planed = (l: number, w: number, h: number, b = 0.0011) => metricUV(extrude([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2 - b], [w / 2 - b, h / 2], [-w / 2 + b, h / 2], [-w / 2, h / 2 - b]], l, { bevel: 0 }).rotateY(Math.PI / 2), 'x')
/** A plank floor laid piece by piece, `y` the middle of the boards. The tongue of every board shows as the dark ground of the joints. `holes`: posts the boards are cut round, a rough finger's width off. */
export function boards(s: Stage, wood: LitMaterial, l: Plank[], w: number, y: number, holes: Opening[] = []) {
  const r = rng(77), by = new Map<number, FieldItem[]>(), tongue: FieldItem[] = [], pick = (): V2 => { const [u, k] = r() < 0.12 ? KNOTTY[Math.floor(r() * KNOTTY.length)] : CLEAR[Math.floor(r() * CLEAR.length)]; return [u + (r() - 0.5) * 0.16, 0.1 + 0.2 * k] }
  for (const q of l) {
    const L = q.x1 - q.x0, c = (q.x0 + q.x1) / 2, z0 = q.z - w / 2, z1 = q.z + w / 2, uv = pick(), hit = holes.find((h) => h[0] < q.x1 && h[2] > q.x0 && h[1] < z1 && h[3] > z0)
    if (hit) { // sawn by hand: straight enough, never quite square
      const n = (v: number) => v + (r() - 0.5) * 0.004, e = 0.0006, A = z0 + e, B = z1 - e, x0 = q.x0 + 0.0004, x1 = q.x1 - 0.0004, out: V2[][] = [], a = n(hit[0]), b = n(hit[2])
      if (hit[1] <= A && hit[3] >= B) { if (a > x0 + 0.02) out.push([[x0, A], [a, A], [a + 0.003, B], [x0, B]]); if (b < x1 - 0.02) out.push([[b, A], [x1, A], [x1, B], [b - 0.002, B]]) }
      else if (hit[1] <= A) out.push([[x0, A], [a, A], [a, n(hit[3])], [b, n(hit[3])], [b, A], [x1, A], [x1, B], [x0, B]]); else out.push([[x0, A], [x1, A], [x1, B], [b, B], [b, n(hit[1])], [a, n(hit[1])], [a, B], [x0, B]])
      for (const p of out) s.field(metricUV(extrude(p.map(([x, z]) => [x - c, z - q.z] as V2), 0.008, { bevel: 0 }).rotateX(Math.PI / 2), 'x'), wood, [{ p: [c, y, q.z], in: [q.t, q.t], color: q.color, uv }], { castShadow: false }); continue
    }
    const k = Math.max(0.06, Math.round(L / 0.08) * 0.08), g = by.get(k) ?? []; g.push({ p: [c, y, q.z], s: [(L - 0.0008) / k, 1, 1], r: [0, r() < 0.5 ? Math.PI : 0, 0], in: [q.t, q.t], color: q.color, uv }); by.set(k, g)
    tongue.push({ p: [c + 0.002, y - 0.0012, q.z + 0.003], s: [(L + 0.003) / 1.52, 1, 1], in: [q.t, q.t] })
  }
  by.forEach((g, k) => s.field(planed(k, w - 0.0011, 0.008), wood, g, { castShadow: false })); s.field(box(1.52, 0.0045, w + 0.004, { bevel: 0 }), M(s).surface('pineOld', { color: '#6f553b' }), tongue, { castShadow: false })
}
/** Boards from the carton set down beside the row, flat on the film: `at` = [x, layer, z, heading]. Oak face, pale core with its tongue on one long side. */
export function looseBoards(s: Stage, wood: LitMaterial, l: V3[] | [number, number, number, number][], w = 0.181, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 17), tone = ['#ffffff', '#e2d3bf', '#f1e6d6', '#d3c0a8', '#f7efe4'], it: FieldItem[] = l.map((q, i) => ({ p: [q[0], 0.0048 + q[1] * 0.0096, q[2]] as V3, r: [0, (q[3] ?? 0), 0] as V3, color: tone[(i * 2 + seed) % 5], uv: [CLEAR[Math.floor(r() * CLEAR.length)][0], 0.1 + 0.2 * CLEAR[Math.floor(r() * CLEAR.length)][1]] as V2 }))
  s.field(at(planed(1.52, w - 0.001, 0.0032), 0, 0.0032, 0), wood, it, {}, g); s.field(merge([box(1.52, 0.0064, w - 0.0016, { bevel: 0 }), at(box(1.516, 0.0022, 0.012, { bevel: 0 }), 0, 0.0004, w / 2 + 0.001)]).translate(0, -0.0016, 0), M(s).surface('birch', { color: '#c9a77c' }), it.map((q) => ({ p: q.p, r: q.r })), {}, g); return g
}
/** Rubber mallet put down: it lies on its head and the end of its handle. Head at the origin, handle toward +x. */
export function mallet(s: Stage): THREE.Group {
  const g = new THREE.Group(), q = new THREE.Group(), head = lathe([[0, -0.053], [0.026, -0.053], [0.031, -0.049], [0.0335, -0.03], [0.034, 0], [0.0335, 0.03], [0.031, 0.049], [0.026, 0.053], [0, 0.053]], 36).rotateX(Math.PI / 2), grip = metricUV(lathe([[0, 0], [0.0105, 0.0008], [0.0142, 0.005], [0.0158, 0.02], [0.0152, 0.07], [0.0128, 0.17], [0.0118, 0.25], [0.0122, 0.36], [0, 0.361]], 22).rotateZ(Math.PI / 2).translate(0.324, 0, 0), 'x')
  q.add(s.mesh(head, M(s).plain({ color: '#2b2b2a', rough: 0.88 })), s.mesh(merge([-1, 1].map((k) => at(cyl(0.0235, 0.0235, 0.0006, 26, 'z'), 0, 0, k * 0.0532))), M(s).plain({ color: '#6a665f', rough: 0.95 })), s.mesh(grip, M(s).surface('pine', { color: '#c9a271', rough: 1.1 })))
  q.position.y = 0.034; q.rotation.z = -Math.asin((0.034 - 0.0155) / 0.318); g.add(q); return g
}
/** End of a 2x4 used as a tapping block, dented where the mallet lands, with half of the mill's stamp still on it. */
export function tapBlock(s: Stage): THREE.Group {
  const g = new THREE.Group(), r = rng(3), ink = letters('S-DRY 2', 0.0034).rotateX(-Math.PI / 2); g.add(s.mesh(at(box(0.31, 0.038, 0.089, { bevel: 0.0035, grain: 'x', uv: [0.3, 0.2] }), 0, 0.019, 0), M(s).surface('pine', { color: '#d9bf97' })), s.mesh(at(ink, -0.12, 0.0383, 0.012), M(s).plain({ color: '#3b3a44', rough: 0.9 })))
  s.field(cyl(0.012, 0.012, 0.0006, 14, 'z'), M(s).surface('pine', { color: '#a98d62' }), Array.from({ length: 7 }, () => ({ p: [(r() + r() - 1) * 0.11, 0.019 + (r() - 0.5) * 0.012, 0.0447] as V3, s: [0.4 + r() * 0.7, 0.3 + r() * 0.5, 1] as V3 })), { castShadow: false }, g); return g
}
/** Pull bar for the last board of a row: a flat steel bar with a lip down at one end and a striking lip up at the other, lying a little askew on that lip. */
export function pullBar(s: Stage): THREE.Group { const g = new THREE.Group(), b = s.mesh(merge([box(0.5, 0.004, 0.045, { bevel: 0.0008 }), at(box(0.005, 0.02, 0.045, { bevel: 0.0008 }), -0.25, -0.009, 0), at(box(0.007, 0.034, 0.045, { bevel: 0.001 }), 0.25, 0.016, 0)]), M(s).surface('brushed', { color: '#86898b', rough: 1.4 })); b.position.y = 0.0115; b.rotation.z = -0.035; g.add(b); return g }
/** Underlayment, one roll wide, cut round a post: a neat slit from the edge so that it could be slid in place, taped shut again. Lies at y = 0, centred. */
export function film(s: Stage, w: number, d: number, mat: LitMaterial, holes: Opening[] = []): THREE.Mesh {
  let l: Opening[] = [[-w / 2, -d / 2, w / 2, d / 2]]; for (const h of holes) l = l.flatMap(([a, b, c, e]) => { if (h[0] >= c || h[2] <= a || h[1] >= e || h[3] <= b) return [[a, b, c, e] as Opening]; const y0 = Math.max(b, h[1]), y1 = Math.min(e, h[3]); return ([[a, b, c, h[1]], [a, h[3], c, e], [a, y0, h[0], y1], [h[2], y0, c, y1]] as Opening[]).filter((q) => q[2] - q[0] > 0.002 && q[3] - q[1] > 0.002) })
  const m = s.mesh(metricUV(merge(l.map(([a, b, c, e]) => at(plane(c - a, e - b, 'y'), (a + c) / 2, 0, (b + e) / 2))), 'x', [w / 2, d / 2]), mat); m.castShadow = false; return m
}
/** Seam tape in arm-long pieces, laid by hand along x: they overlap, wander a little and hold a wrinkle here and there. The first end has come loose. */
export function seamTape(s: Stage, L: number, seed = 1, o: { w?: number; color?: string } = {}): THREE.Mesh {
  const r = rng(seed * 13), k = field2(seed + 4), w = o.w ?? 0.06, p: Geo[] = []; let x = -L / 2, i = 0; while (x < L / 2 - 0.05) { const l = Math.min(1.1 + r() * 1.3, L / 2 - x), y = 0.0004 + 0.0004 * (i % 2), a = (r() - 0.5) * 0.011, dz = (r() - 0.5) * 0.012, x0 = x, up = i % 3 === 1 ? 0.004 + 0.002 * r() : 0; p.push(sheet([x0 - 0.02, x0 + l + 0.03], [-w / 2, w / 2], 0.012, (u, v) => ({ y: y + 0.0016 * ss(0.62, 0.9, k(u * 9, v * 26, 2)) + up * ss(0.07, 0, u - x0 + 0.02 + 0.5 * (v + w / 2)) }), a, [0, dz])); x += l; i++ }
  const m = s.mesh(merge(p), M(s).plain({ color: o.color ?? '#d3dadb', rough: 0.42 })); m.castShadow = false; return m
}

/** Heavy brown paper over a finished floor, edges and laps held with painter's tape: creased from the roll, trodden on, dusty, one corner up, one tear patched. Same size and place as `floorPaper`. `wet`: where mortar drips, as [x, z, reach]. */
export function trodPaper(s: Stage, w: number, d: number, o: { wet?: V3 } = {}): THREE.Group {
  const g = new THREE.Group(), n = Math.max(1, Math.round(w / 0.9)), r = rng(19), k = field2(12), sw = w / n, folds = Array.from({ length: 9 }, () => [(r() - 0.5) * w, (r() - 0.5) * d, (r() - 0.5) * 0.7 + (r() < 0.4 ? 1.57 : 0), 0.3 + r() * 0.7, 0.0012 + 0.0016 * r()])
  const lift = (x: number, z: number) => {
    const e = Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)), t = ((x + w / 2) % sw) / sw, hold = ss(0, 0.16, e) * ss(0, 0.1, Math.min(t, 1 - t) * sw); let y = 0.0028 * hold * ss(0.45, 0.8, k(x * 1.7, z * 2.9, 3))
    for (const [fx, fz, a, l, h] of folds) { const c = Math.cos(a), q = Math.sin(a), u = (x - fx) * c + (z - fz) * q, v = -(x - fx) * q + (z - fz) * c; y += h * ss(0.02, 0, Math.abs(v)) * ss(l, l * 0.6, Math.abs(u)) * (0.3 + 0.7 * hold) }
    const cx = w / 2 - x, cz = d / 2 - z, q = 0.17 - (cx + cz) * 0.6; return y + 0.0022 + (q > 0 ? 1.5 * q * q : 0)
  }
  const crease = (x: number, z: number) => { let q = 0; for (const [fx, fz, a, l] of folds) { const c = Math.cos(a), n1 = Math.sin(a), u = (x - fx) * c + (z - fz) * n1, v = -(x - fx) * n1 + (z - fz) * c; q = Math.max(q, 0.13 * ss(0.017, 0.004, Math.abs(v)) * ss(l, l * 0.6, Math.abs(u))) } return q }
  const tone = (x: number, z: number): V3 => { const a = k(x * 1.3 + 4, z * 1.3, 4), b = k(x * 7, z * 7 + 3, 3), way = ss(0.75, 0.1, Math.abs(z - 0.25 - 0.35 * Math.sin(x * 1.1))), t = 0.62 * ss(0.38, 0.68, a) * way + 0.16 * (b - 0.5), v = 0.88 + 0.12 * a - crease(x, z); return [v + t * 0.16, v + t * 0.28, v + t * 0.44] }
  const kraft = M(s).surface('kraft', { vertexColors: true }), blue = M(s).plain({ color: '#3d6fb2', rough: 0.8 })
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * sw, dz = (r() - 0.5) * 0.03, a = (r() - 0.5) * 0.01, p = s.mesh(sheet([-sw / 2 - 0.02, sw / 2 + 0.02], [-d / 2, d / 2], 0.016, (u, v) => ({ y: lift(u, v) + (i % 2) * 0.0006, c: tone(u, v) }), a, [x, dz]), kraft); g.add(p) }
  const over = (pts: [V2, V2], l: Geo[], wd = 0.048, h = 0.0011) => { const [[x0, z0], [x1, z1]] = pts, L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0), ph = r() * 9; l.push(sheet([-L / 2, L / 2], [-wd / 2, wd / 2], 0.016, (x, z) => ({ y: lift(Math.max(-w / 2, Math.min(w / 2, x)), Math.max(-d / 2, Math.min(d / 2, z))) + h + 0.0011 * ss(0.6, 0.85, k(x * 14 + ph, z * 14, 2)) }), -a, [(x0 + x1) / 2, (z0 + z1) / 2])) }
  // pieces an arm long, torn by hand: they lap, run a little off the line and stop short here and there
  const run = ([x0, z0]: V2, [x1, z1]: V2, l: Geo[]) => { const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L; let t = -0.02 - 0.03 * r(), i = 0; while (t < L - 0.03) { const e = Math.min(L + 0.03 * r(), t + 0.4 + r() * 1.0), a = (r() - 0.5) * 0.022, b = (r() - 0.5) * 0.022; over([[x0 + ux * t - uz * a, z0 + uz * t + ux * a], [x0 + ux * (e + 0.025) - uz * b, z0 + uz * (e + 0.025) + ux * b]], l, 0.048, 0.0011 + 0.0004 * (i++ % 2)); t = e + (r() < 0.12 ? 0.06 : 0) } }
  const T: Geo[] = []; for (let i = 0; i <= n; i++) { const x = -w / 2 + i * sw; run([x, -d / 2], [x, d / 2 - (i === n ? 0.16 : 0)], T) } for (const z of [-d / 2, d / 2]) run([-w / 2, z], [w / 2 - (z > 0 ? 0.16 : 0), z], T)
  // a tear, patched with a scrap of the same paper
  const px = w * 0.19, pz = d * 0.13; g.add(s.mesh(sheet([-0.16, 0.16], [-0.12, 0.12], 0.02, (x, z) => ({ y: lift(x, z) + 0.0014, c: [1.08, 1.08, 1.06] }), 0.23, [px, pz]), kraft)); over([[px - 0.2, pz + 0.17], [px + 0.15, pz + 0.085]], T); over([[px - 0.15, pz - 0.075], [px + 0.19, pz - 0.16]], T, 0.048, 0.0016); over([[px - 0.175, pz - 0.09], [px - 0.125, pz + 0.17]], T, 0.048, 0.0021); over([[px + 0.12, pz - 0.17], [px + 0.175, pz + 0.1]], T, 0.048, 0.0021)
  const tape = s.mesh(merge(T), blue); tape.castShadow = false; g.add(tape)
  // the maker's line, faint, once on every other width
  const ink: Geo[] = []; for (let i = 0; i < n; i += 2) for (const z0 of [-0.95, 0.35]) { const x0 = -w / 2 + (i + 0.62) * sw; ink.push(letters('FLOOR PROTECTION', 0.0062, (a, b) => { const x = x0 - b, z = z0 + a * 1.3; return [x, lift(x, z) + 0.0009, z] })) } const pr = s.mesh(merge(ink), M(s).plain({ color: '#80603f', rough: 0.9 })); pr.castShadow = false; g.add(pr)
  if (o.wet) { const [wx, wz, reach] = o.wet, q = rng(5); const at0 = Array.from({ length: 7 }, (): V2 => [wx + q() ** 1.6 * reach, wz + (q() + q() - 1) * 0.8]); for (let j = 0; j < 4; j++) s.field(splat(0.0045 + j * 0.0048, 0.0012 + 0.0009 * j, j + 1), M(s).surface('plaster', { color: ['#a39d92', '#99958d', '#aaa69e', '#9c988f'][j] }), Array.from({ length: [90, 26, 9, 3][j] }, (_, i) => { const c = at0[Math.floor(q() * 7)], near = i % 5 ? 0.16 : 0.6, x = c[0] + (q() + q() - 1) * near, z = c[1] + (q() + q() - 1) * near; return { p: [x, lift(x, z) + 0.0004, z] as V3, r: [0, q() * 6.28, 0] as V3, s: [0.6 + q() * 0.8, 1, 0.5 + q() * 0.7] as V3 } }), { castShadow: false }, g) }
  g.userData.lift = lift; g.userData.tone = tone; g.userData.paper = kraft; return g
}

// ---- stone --------------------------------------------------------------------------------------------

/** Used five-gallon pail with mortar in it: the level uneven where the trowel went in, the wall smeared above it. */
export function mudPail(s: Stage, o: { color?: string; level?: number; seed?: number } = {}): THREE.Group {
  const g = new THREE.Group(), real = scan(s, 'pail-used'), y0 = o.level ?? 0.24, R = 0.124 + 0.034 * (y0 / 0.37), k = field2(o.seed ?? 3), mud = M(s).surface('plaster', { color: o.color ?? '#a9a7a1', normal: 1.6 })
  g.add(real ?? s.mesh(lathe([[0, 0], [0.13, 0], [0.133, 0.004], [0.15, 0.34], [0.154, 0.345], [0.154, 0.37], [0.146, 0.37], [0.126, 0.01], [0, 0.01]], 44), M(s).plain({ color: '#cfcdc6', rough: 0.55 })))
  const n = 40, P: number[] = [], I: number[] = [], rings = 9; for (let j = 0; j <= rings; j++) for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, q = (j / rings) * R, x = Math.cos(a) * q, z = Math.sin(a) * q; P.push(x, y0 + 0.05 * (k(x * 9 + 2, z * 9, 3) - 0.5) + 0.022 * ss(0.6, 1, j / rings) * k(a * 2, 3, 2), z) } for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); I.push(a, b, a + n, b, b + n, a + n) }
  const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); f.setIndex(I); f.computeVertexNormals(); g.add(s.mesh(metricUV(f), mud)); return g
}
/** Mixing paddle: a steel rod with a ribbon at the foot, stood in the pail to drain. Foot at the origin. */
export function paddle(s: Stage, mud = '#a9a7a1'): THREE.Group {
  const g = new THREE.Group(), ribbon = [0, 1].map((k) => tube(Array.from({ length: 22 }, (_, i): V3 => { const t = i / 21, a = t * 5.6 + k * Math.PI; return [Math.cos(a) * 0.046 * Math.sin(Math.PI * (0.12 + 0.76 * t)), 0.01 + t * 0.16, Math.sin(a) * 0.046 * Math.sin(Math.PI * (0.12 + 0.76 * t))] }), 0.004, { radial: 6 })), steel = M(s).surface('brushed', { color: '#8d8f8f', rough: 1.4 })
  g.add(s.mesh(merge([at(cyl(0.0048, 0.0048, 0.6, 12), 0, 0.3, 0), at(cyl(0.0062, 0.0062, 0.03, 6), 0, 0.605, 0)]), steel), s.mesh(merge([...ribbon, at(cyl(0.0068, 0.0058, 0.16, 12), 0, 0.2, 0)]), M(s).surface('plaster', { color: mud }))); return g
}
/** Twin-cup vacuum lifter as glaziers and stone setters use it, cups on the plane z = 0, handle toward +z. */
export function cupLifter(s: Stage): THREE.Group {
  const g = new THREE.Group(), cup = lathe([[0, 0], [0.056, 0], [0.059, 0.003], [0.055, 0.009], [0.043, 0.014], [0.036, 0.02], [0.034, 0.028], [0, 0.029]], 36)
  g.add(s.mesh(merge([-1, 1].map((q) => at(cup, q * 0.085, 0, 0, Math.PI / 2))), M(s).plain({ color: '#262627', rough: 0.72 })), s.mesh(merge([at(softBox(0.24, 0.036, 0.016, 0.006), 0, 0, 0.034), ...[-1, 1].map((q) => at(softBox(0.018, 0.034, 0.05, 0.006), q * 0.105, 0, 0.058)), at(cyl(0.0145, 0.0145, 0.21, 20, 'x', 0.003), 0, 0, 0.083)]), M(s).plain({ color: '#b9531f', rough: 0.5 })), s.mesh(merge([-1, 1].map((q) => at(softBox(0.022, 0.062, 0.008, 0.003), q * 0.085, 0.022, 0.046, 0.18))), M(s).plain({ color: '#2f3132', rough: 0.5 }))); return g
}
/** Stone panels waiting against the wall, face out, on strips of foam: origin at the foot of the wall, z into the room. `cups`: the lifter is still on the front one. */
export function leaningSlabs(s: Stage, stone: LitMaterial, w: number, h: number, l: V2[], o: { cups?: boolean } = {}): THREE.Group {
  const g = new THREE.Group(), n = l.length, foam = 0.038, t = 0.02, lean = 0.2; l.forEach((uv, i) => { const q = new THREE.Group(), k = i + 0.5, ang = lean; q.add(s.mesh(at(box(w - 0.003, h, t, { bevel: 0.0015, grain: 'x', uv }), 0, h / 2, 0), stone)); q.position.set((i % 2) * 0.026 - 0.013, foam + 0.003, 0.012 + h * Math.sin(ang) + k * (t + 0.003) / Math.cos(ang)); q.rotation.set(-ang, 0, (i % 3 - 1) * 0.002); if (o.cups && i === n - 1) { const c = cupLifter(s); c.position.set(-0.06, h * 0.66, t / 2); c.rotation.z = 0.06; q.add(c) } g.add(q) })
  const z = 0.012 + h * Math.sin(lean) + (n * (t + 0.003)) / 2; for (const x of [-0.34, 0.33]) g.add(s.mesh(at(box(0.11, foam, 0.16 + n * 0.02, { bevel: 0.0015, grain: 'z' }), x, foam / 2, z, 0, x * 0.12), M(s).surface('plaster', { color: '#d99aa0' }))); return g
}
/** Carton board cut to the opening of the fire and taped in, so that no mortar gets on the glass. Centre at the origin, facing +z. */
export function fireCover(s: Stage, w: number, h: number): THREE.Group {
  const g = new THREE.Group(), board = M(s).surface('drywall', { color: '#a9855a', rough: 1 }), r = rng(8); g.add(s.mesh(merge([at(box(w * 0.61, h, 0.004, { bevel: 0.0008 }), -w * 0.195, 0, 0, 0, 0, 0.002), at(box(w * 0.42, h - 0.006, 0.004, { bevel: 0.0008, uv: [2, 1] }), w * 0.29, -0.001, 0.0045, 0, 0, -0.003)]), board))
  g.add(s.mesh(merge([...[-0.42, -0.14, 0.2, 0.44].flatMap((x) => [-1, 1].map((q) => at(box(0.048, 0.085 + 0.03 * r(), 0.0006, { bevel: 0 }), x * w + (r() - 0.5) * 0.04, q * (h / 2 - 0.016), 0.0062, 0, 0, (r() - 0.5) * 0.2))), at(box(0.048, h - 0.03, 0.0006, { bevel: 0 }), w * 0.09, 0, 0.0072, 0, 0, 0.012)]), M(s).plain({ color: '#3d6fb2', rough: 0.8 }))); g.add(s.mesh(at(marker('KEEP COVERED', 0.078, 0.0085, 4), -w * 0.4, -0.045, 0.0024, 0, 0, 0.035), M(s).plain({ color: '#2a2826', rough: 0.85 }))); return g
}

// ---- built-ins and bar --------------------------------------------------------------------------------

/** What shows between the slats: board painted flat black with a roller, two sheets with a joint, nailed, the slat positions struck on it in white pencil. Centre at the origin, facing +z, 14 mm thick. `n`: slats across. */
export function slatBack(s: Stage, w: number, h: number, n: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 29), y0 = h / 2 - 1.2192, t = 0.014, rag = () => (r() - 0.5) * 0.004, sheets: V2[][] = [[[-w / 2, y0 + 0.001], [w / 2, y0 + 0.001], [w / 2, h / 2], [-w / 2, h / 2]], [[-w / 2, -h / 2 + 0.003 + rag()], [-w * 0.1, -h / 2 + 0.004 + rag()], [w / 2, -h / 2 + 0.005 + rag()], [w / 2, y0 - 0.0012], [-w / 2, y0 - 0.0008]]]
  sheets.forEach((p, i) => g.add(s.mesh(metricUV(extrude(p, t, { bevel: 0 }), 'y', [i * 1.3 + seed, i]), M(s).surface('drywall', { color: i ? '#545049' : '#4e4a46', rough: 0.94, normal: 1.5 })))); g.add(s.mesh(at(box(w - 0.01, 0.03, 0.009, { bevel: 0 }), 0, y0, -0.002), M(s).plain({ color: '#1b1a19', rough: 0.95 })))
  const lines: Geo[] = [], L = (x: number, y: number, a: number, b: number) => at(box(a, b, 0.0004, { bevel: 0 }), x, y, t / 2 + 0.0002, 0, 0, (r() - 0.5) * 0.003); for (let i = 3; i < n; i += 4) lines.push(L(-w / 2 + 0.013 + (i * (w - 0.026)) / n, 0, 0.0021, h * (0.985 - 0.03 * r()))); lines.push(L(0, -h / 2 + 0.11, w * 0.98, 0.0019)); const ink = s.mesh(merge(lines), M(s).plain({ color: '#6b6761', rough: 0.9 })); ink.castShadow = false; g.add(ink)
  s.field(cyl(0.0034, 0.0034, 0.0008, 10, 'z'), M(s).plain({ color: '#6f6c67', rough: 0.55, metal: 0.4 }), [-w / 2 + 0.03, -w * 0.12, w * 0.24, w / 2 - 0.03].flatMap((x) => [-h / 2 + 0.03, -h / 2 + 0.19, y0 - 0.02, y0 + 0.02, y0 + 0.32, y0 + 0.62, y0 + 0.92, h / 2 - 0.02].map((y) => ({ p: [x + (r() - 0.5) * 0.016, y + (r() - 0.5) * 0.02, t / 2 + 0.0002] as V3 }))), { castShadow: false }, g); return g
}
/** Sheet of plywood with its layers at the edges, faces in the XY plane, centred. Returned as two sets: outer and middle layers, the dark ones between them. */
export function plyGeo(w: number, h: number, t: number, uv: V2 = [0, 0], grain: 'x' | 'y' = 'x'): [Geo, Geo] {
  const a = t * 0.12, b = (t - 2 * a) / 3, L = (d: number, z: number, i: number, k = 0) => at(box(w - k, h - k, d, { bevel: 0, grain, uv: [uv[0] + i * 0.7, uv[1]] }), 0, 0, z); return [merge([L(a, t / 2 - a / 2, 0), L(b, 0, 1, 0.0004), L(a, -t / 2 + a / 2, 2)]), merge([L(b, b, 3, 0.0008), L(b, -b, 4, 0.0008)])]
}
/** Fir plywood, sanded face: pale, broad grain, small patches */
export const PLY = (color = '#ffffff') => ({ color, cA: '#e3cda5', cB: '#c5a473', cC: '#94703f', scale: 0.92 })
/** One piece of sheathing, screwed off along the studs, facing -z: `studs` in its own x. With stamp, pencil and the odd overdriven screw. */
export function sheathed(s: Stage, w: number, h: number, studs: number[], o: { uv?: V2; color?: string; stamp?: V2; seed?: number; marks?: boolean } = {}): THREE.Group {
  const g = new THREE.Group(), r = rng((o.seed ?? 1) * 41), t = 0.0127, [f, d] = plyGeo(w, h, t, o.uv), face = new THREE.Group(); g.add(s.mesh(f, M(s).surface('subfloor', PLY(o.color))), s.mesh(d, M(s).surface('pineOld', { color: '#9a7a54' }))); face.position.z = -t / 2 - 0.0003; face.rotation.y = Math.PI; g.add(face)
  const it: FieldItem[] = studs.flatMap((x) => { const edge = Math.abs(x) > w / 2 - 0.05, n = Math.round((h - 0.05) / (edge ? 0.152 : 0.27)); return Array.from({ length: n + 1 }, (_, i) => ({ p: [-x + (r() - 0.5) * 0.008, -h / 2 + 0.025 + ((h - 0.05) * i) / n + (r() - 0.5) * 0.018, 0] as V3, s: 0.9 + 0.35 * r() })) }).concat(Array.from({ length: Math.round(w / 0.3) }, (_, i) => ({ p: [-w / 2 + 0.16 + i * 0.3, h / 2 - 0.02, 0] as V3, s: 1 })))
  s.field(cyl(0.0058, 0.0058, 0.0006, 14, 'z'), M(s).surface('pineOld', { color: '#7c5f3f' }), it, { castShadow: false }, face); s.field(cyl(0.0042, 0.0042, 0.0012, 12, 'z'), M(s).plain({ color: '#4b4538', rough: 0.45, metal: 0.6 }), it, { castShadow: false }, face)
  if (o.stamp) { const u = 0.0036, k = [letters('PS 1-19  B-C', u), at(letters('15/32 CAT EXT', u), 0, -0.05, 0), at(letters('MILL 417', u), 0, -0.1, 0), ...[0.052, -0.114].map((y) => at(box(0.262, 0.002, 0.0002, { bevel: 0 }), 0.119, y, 0)), ...[-0.012, 0.25].map((x) => at(box(0.002, 0.166, 0.0002, { bevel: 0 }), x, -0.031, 0))]; const q = s.mesh(merge(k), M(s).plain({ color: '#5a4b41', rough: 0.95 })); q.position.set(-o.stamp[0], o.stamp[1], 0.0002); q.rotation.z = 0.025; q.castShadow = false; face.add(q) }
  if (o.marks) { const q = s.mesh(merge([at(box(w * 0.98, 0.0016, 0.0002, { bevel: 0 }), 0, -h / 2 + 0.092, 0, 0, 0, 0.0012), ...studs.map((x) => at(box(0.0014, 0.075, 0.0002, { bevel: 0 }), -x + 0.004, h / 2 - 0.045, 0, 0, 0, 0.02)), ...[[0.02, 0.6], [-0.02, -0.6]].map(([, a]) => at(box(0.0022, 0.05, 0.0002, { bevel: 0 }), w * 0.22, h * 0.24, 0, 0, 0, a)), ...(o.stamp ? [] : [at(marker('BAR', 0.07, 0.0052, o.seed), w * 0.22 - 0.24, h * 0.2, 0, 0, 0, 0.07)])]), M(s).plain({ color: '#6b6259', rough: 0.95 })); q.castShadow = false; face.add(q) } return g
}
/** Pattern for a stone top as the fabricator makes it on site: strips of thin luan, lapped and hot-glued along the outline, braces across so that it keeps its shape, notes in marker. `runs`: rectangles x0, z0, x1, z1. Lies on y = 0. */
export function stickPattern(s: Stage, [a, b, c, d]: Opening, o: { notes?: [string, number, number, number?, number?][]; seed?: number } = {}): THREE.Group {
  const g = new THREE.Group(), r = rng((o.seed ?? 1) * 23), w = 0.062, t = 0.0034, L = c - a, D = d - b, tone: Geo[][] = [[], [], []], glue: FieldItem[] = [], strip = (x0: number, z0: number, x1: number, z1: number, lv: number, wd = w) => { const l = Math.hypot(x1 - x0, z1 - z0); tone[Math.floor(r() * 3)].push(at(box(l, t, wd * (0.92 + 0.14 * r()), { bevel: 0, grain: 'x', uv: [r() * 2, r()] }), (x0 + x1) / 2, t / 2 + lv * (t + 0.0003), (z0 + z1) / 2, 0, -Math.atan2(z1 - z0, x1 - x0))) }, dab = (x: number, z: number, lv: number, k = 1) => { for (let i = 0; i < 3 * k; i++) glue.push({ p: [x + (r() - 0.5) * w * 1.15, lv * (t + 0.0003) + 0.0004, z + (r() - 0.5) * w * 1.15], s: [0.6 + r(), 0.6 + 0.8 * r(), 0.6 + r()] }) }
  // front and back in two lengths each, lapped; the ends lie across them
  for (const [z, k] of [[b + w / 2, 0.56], [d - w / 2, 0.42]]) { const m = a + L * k; strip(a, z, m + 0.11, z + 0.002, 0); strip(m - 0.11, z + 0.004, c, z, 1); strip(a + 0.02, z, a + 0.03, z, 0); dab(m, z, 1.6, 2) }
  for (const x of [a + w / 2, c - w / 2]) { const lv = x < (a + c) / 2 ? 1 : 2; strip(x, b + 0.002, x + 0.003 * (r() - 0.5), d - 0.002, lv); dab(x, b + w / 2, lv, 1.4); dab(x, d - w / 2, lv, 1.4) }
  const n = Math.max(1, Math.round(L / 0.75)); for (let i = 1; i < n; i++) { const x = a + (L * i) / n + (r() - 0.5) * 0.09, k = (r() - 0.5) * 0.05; strip(x - k, b + 0.012, x + k, d - 0.01, 2, 0.05); dab(x - k, b + w / 2, 2); dab(x + k, d - w / 2, 2) }
  for (const [x, q] of [[a, 1], [c, -1]]) { strip(x + q * 0.03, b + D * 0.72, x + q * D * 0.78, b + 0.03, 3, 0.045); dab(x + q * 0.05, b + D * 0.7, 3); dab(x + q * D * 0.74, b + 0.04, 3) }
  tone.forEach((l, i) => l.length && g.add(s.mesh(merge(l), M(s).surface('birch', { color: ['#d2ac86', '#c49a72', '#dcbb95'][i], normal: 2 })))); s.field(softBox(0.013, 0.006, 0.011, 0.0028), M(s).plain({ color: '#d9cda6', rough: 0.25, opacity: 0.75 }), glue, {}, g)
  if (o.notes) { const k = s.mesh(merge(o.notes.map(([q, x, z, y = 1, turn = 0]) => at(marker(q, 0.034, 0.0036, x * 9).rotateX(-Math.PI / 2), x, (y + 1) * (t + 0.0003) + 0.0004, z, 0, turn + (r() - 0.5) * 0.05))), M(s).plain({ color: '#25262c', rough: 0.85 })); k.castShadow = false; g.add(k) } return g
}
/** Flat steel that carries the overhang of a stone top, let in flush. Bar along z, top at y = 0, centred. */
export const flatBracket = (l = 0.46) => merge([at(box(0.0635, 0.0095, l, { bevel: 0.0008, grain: 'z' }), 0, -0.00475, 0)])
/** Duct boot in a ceiling, waiting for its grille: bent flange, dark inside, the far cheek still catching light. Faces -y, centred on y = 0, long side along x. */
export function ductBoot(s: Stage, w = 0.27, d = 0.115): THREE.Group {
  const g = new THREE.Group(), zinc = M(s).surface('galvanized', { color: '#b9bcbc' }), r = rng(6), lip = (x: number, z: number, a: number, c: number) => at(box(a, 0.0012, c, { bevel: 0 }), x, -0.0006, z); g.add(s.mesh(merge([lip(0, -d / 2 - 0.007, w + 0.03, 0.015), lip(0, d / 2 + 0.007, w + 0.03, 0.013), lip(-w / 2 - 0.007, 0, 0.014, d), lip(w / 2 + 0.007, 0, 0.015, d)]), zinc), s.mesh(at(box(w, 0.0008, d, { bevel: 0 }), 0, -0.0004, 0), M(s).plain({ color: '#191816', rough: 0.9 })), s.mesh(merge([at(box(0.05, 0.0004, d, { bevel: 0 }), -w / 2 + 0.025, -0.001, 0), at(box(w, 0.0004, 0.022, { bevel: 0 }), 0, -0.00105, -d / 2 + 0.011)]), M(s).surface('galvanized', { color: '#5e5f5d' })))
  s.field(cyl(0.004, 0.004, 0.0012, 10), M(s).plain({ color: '#3a3936', rough: 0.5, metal: 0.5 }), [[-w / 2 - 0.007, 0.03], [w / 2 + 0.007, -0.03], [w * 0.2, d / 2 + 0.007], [-w * 0.25, -d / 2 - 0.007]].map(([x, z]) => ({ p: [x + 0.01 * r(), -0.0016, z] as V3 })), { castShadow: false }, g); return g
}
/** Nut, washer and the end of the anchor at the four corners of a base plate. Plate top at y = 0, `c` = distance of the bolts from the middle. */
export function anchorNuts(c = 0.07): Geo { const r = rng(4); return merge([[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([x, z]) => { const e = 0.019 + 0.01 * r(); return [at(cyl(0.0175, 0.0175, 0.0028, 26, 'y', 0.0004), x * c, 0.0014, z * c), at(cyl(0.0137, 0.0137, 0.0125, 6, 'y', 0.0012), x * c, 0.009, z * c, 0, r() * 2), at(cyl(0.0078, 0.0078, e, 16, 'y', 0.001), x * c, e / 2, z * c)] })) }
