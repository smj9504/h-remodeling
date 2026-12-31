import * as THREE from 'three'
import type { Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { skin, type Opening } from './envelope'
import { CELL, fbm, finish, flat, flex, lightHole, vn, type Board, type Finish } from './finishing'
import { decal, print } from './paintgear'
import { at, box, cyl, lathe, merge, metricUV, pipe, plane, rng, tube, type V3 } from './geo'

/**
 * Kitchen, from the open wall to the painted one: device boxes with their wires, hood duct, pot filler, new patio door in its rough opening,
 * insulation with paper facing, the ceiling patched where beam and duct went in, sheets of board on the floor and what is left of them.
 * Wall coordinates as everywhere: x along the wall, y up, z into the room, 0 = finished face, framing behind -0.0127.
 */
type Geo = THREE.BufferGeometry
type V2 = [number, number]
type Ctx = CanvasRenderingContext2D
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const two = (s: Stage, m: LitMaterial) => { const c = s.mats.copy(m); c.side = THREE.DoubleSide; return c }
const still = <O extends THREE.Object3D>(o: O) => { o.traverse((q) => { q.castShadow = false }); return o }
const say = (x: Ctx, t: string, a: number, b: number, px: number, c: string, o: { bold?: boolean; align?: CanvasTextAlign; face?: string } = {}) => { x.fillStyle = c; x.font = `${o.bold ? 'bold ' : ''}${px}px ${o.face ?? 'Arial, Helvetica, sans-serif'}`; x.textAlign = o.align ?? 'left'; x.textBaseline = 'middle'; x.fillText(t, a, b) }
const rect = (x: Ctx, c: string, a: number, b: number, w: number, h: number) => { x.fillStyle = c; x.fillRect(a, b, w, h) }
/** What somebody wrote with a ballpoint or a marker */
const scrawl = (x: Ctx, a: number, b: number, w: number, h: number, c: string, seed: number, thick = 3) => { const r = rng(seed); x.strokeStyle = c; x.lineWidth = thick; x.lineCap = 'round'; x.beginPath(); x.moveTo(a, b); for (let q = 0; q < 1; q += 0.09 + 0.05 * r()) x.quadraticCurveTo(a + w * (q + 0.02), b + (r() - 0.8) * h, a + w * (q + 0.08), b + (r() - 0.45) * h * 0.6); x.stroke() }
/** Surface from a grid of points and picture coordinates; `keep` leaves cells out by their middle */
function sheet(us: number[], vs: number[], f: (u: number, v: number) => [V3, V2], keep?: (u: number, v: number) => boolean): Geo {
  const P: number[] = [], U: number[] = [], I: number[] = [], n = us.length
  vs.forEach((v, j) => us.forEach((u, i) => { const [p, t] = f(u, v); P.push(...p); U.push(...t); if (i && j && (!keep || keep((u + us[i - 1]) / 2, (v + vs[j - 1]) / 2))) { const d = j * n + i, c = d - 1, b = d - n, a = b - 1; I.push(a, b, c, b, d, c) } }))
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g
}
const range = (a: number, b: number, st: number, also: number[] = []) => { const n = Math.max(1, Math.round((b - a) / st)), l = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n).filter((x, i) => i === 0 || i === n || !also.some((q) => Math.abs(q - x) < st * 0.3)); return [...l, ...also.filter((q) => q > a + 1e-6 && q < b - 1e-6)].sort((p, q) => p - q) }

// ---- electrician ---------------------------------------------------------------------------------------

/** Outside of a plastic device box: one or two gangs, 9.5 cm high */
export const gangW = (gangs: number) => (gangs > 1 ? 0.103 : 0.058)
/** What has to be cut out of board, batt and paint for the box at x, y: a finger's breadth of nothing around it */
export const boxCut = ([x, y]: V2, gangs = 1): Opening => [x - gangW(gangs) / 2 - 0.0025, y - 0.05, x + gangW(gangs) / 2 + 0.0025, y + 0.05]
/** Blue nail-on box, open to the room: dark inside, cable clamped in at the top, jackets stripped, wires folded back like an accordion. Origin: centre of its open face, flush with the board that comes later. `flat`: only a finger-nail deep, to lie in front of a wall that has no hole. `nut`: colour of the wire nut on conductors that are joined in the box. */
export function deviceBox(s: Stage, gangs = 1, seed = 1, side: 1 | -1 = -1, flat = false, nut = ''): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 41 + 5), W = gangW(gangs), H = 0.095, D = 0.071, t = 0.0024, blue = s.mats.plain({ color: '#2a62ae', rough: 0.55 }), deep = s.mats.plain({ color: '#16335c', rough: 0.8 }), steel = s.mats.surface('galvanized')
  const shell: Geo[] = [-1, 1].flatMap((q) => [at(box(t, H, D, { bevel: 0.0006 }), (q * (W - t)) / 2, 0, -D / 2), at(box(W, t, D, { bevel: 0.0006 }), 0, (q * (H - t)) / 2, -D / 2)])
  // ribs outside, the two bosses for the device screws, the lugs its nails go through
  for (const q of [-1, 1]) for (let i = 0; i < gangs; i++) shell.push(at(box(0.012, 0.008, 0.026, { bevel: 0.0012 }), (i - (gangs - 1) / 2) * 0.046, q * (H / 2 - 0.0062), -0.0145))
  for (const q of [-1, 1]) for (const e of [-1, 1]) shell.push(at(box(0.009, 0.013, 0.012, { bevel: 0.001 }), e * (W / 2 - 0.008), q * (H / 2 + 0.006), -0.04)); for (const z of [-0.02, -0.045]) shell.push(at(box(W + 0.002, 0.0016, 0.0016, { bevel: 0 }), 0, H / 2 + 0.0006, z), at(box(W + 0.002, 0.0016, 0.0016, { bevel: 0 }), 0, -H / 2 - 0.0006, z))
  g.add(s.mesh(merge(shell), blue), s.mesh(merge([at(box(W, H, t, { bevel: 0 }), 0, 0, -D + t / 2), ...[-1, 1].flatMap((q) => [at(box(0.0004, H - 2 * t, D - 0.016, { bevel: 0 }), q * (W / 2 - t - 0.0003), 0, -D / 2 - 0.007), at(box(W - 2 * t, 0.0004, D - 0.016, { bevel: 0 }), 0, q * (H / 2 - t - 0.0003), -D / 2 - 0.007)])]), deep))
  g.add(s.mesh(merge([-1, 1].flatMap((q) => [at(cyl(0.0017, 0.0017, W + 0.034, 8, 'x'), side * 0.013, q * (H / 2 + 0.007), -0.04), at(cyl(0.0042, 0.0042, 0.0012, 12, 'x'), side * (0.013 - W / 2 - 0.017), q * (H / 2 + 0.007), -0.04)])), steel))
  // two cables a gang: a finger of yellow jacket under the clamp, then black, white and bare, each folded twice
  const jacket: Geo[] = [], col: Record<string, Geo[]> = { k: [], w: [], c: [] }, B = D - 0.014
  for (let i = 0; i < gangs + 1; i++) {
    const x = (i - gangs / 2) * (W * 0.34) + 0.004 * (r() - 0.5), y0 = H / 2 - 0.003; jacket.push(flex([[x, H / 2 + 0.03, -B + 0.006], [x, y0, -B + 0.004], [x + 0.001, y0 - 0.013, -B + 0.006]], 0.0105, 0.0052, { seg: 10 }))
    ;(['k', 'w', 'c'] as const).forEach((c, j) => { const u = x + (j - 1) * 0.0045, a = -0.012 - 0.022 * r(), b = 0.018 + 0.016 * r(), q = (r() - 0.5) * W * 0.42, z = -0.014 - 0.01 * r() - 0.004 * j; col[c].push(tube([[u, y0 - 0.012, -B + 0.006], [u + q * 0.3, 0.02, -B + 0.008], [u + q * 0.6, -0.028 - 0.006 * r(), -B + 0.012], [u + q, -0.03, z - 0.008], [u + q * 0.8, a, z], [u + q * 0.1, b, z - 0.006], [u - q * 0.4, b - 0.004, z - 0.022], [u - q * 0.5, a + 0.008, z - 0.018]], c === 'c' ? 0.0009 : 0.0015, { radial: 7, seg: 60 })) })
  }
  g.add(s.mesh(merge(jacket), s.mats.plain({ color: gangs > 1 ? '#e6e3d9' : '#d9b233', rough: 0.5 })), s.mesh(merge(col.k), s.mats.plain({ color: '#1c1c1e', rough: 0.45 })), s.mesh(merge(col.w), s.mats.plain({ color: '#e9e6dd', rough: 0.45 })), s.mesh(merge(col.c), s.mats.plain({ color: '#b1693a', rough: 0.35, metal: 0.9 })))
  if (nut) { // three of one colour twisted together under a nut, folded in last and so in front
    const X = (r() - 0.5) * W * 0.36, Y = 0.004 - 0.024 * r(), Z = -0.017 - 0.005 * r(), a = (r() - 0.5) * 1.2, black = r() < 0.6
    g.add(s.mesh(merge([-1, 0, 1].map((k) => tube([[X, Y - 0.002, Z + 0.002], [X + k * 0.002 + 0.006 * Math.sin(a), Y + 0.008, Z - 0.009], [X + k * 0.005, Y + 0.018, -B + 0.02], [X * 0.4 + k * 0.007, H / 2 - 0.014, -B + 0.007]], 0.0015, { radial: 7, seg: 30 }))), s.mats.plain({ color: black ? '#1c1c1e' : '#e9e6dd', rough: 0.45 })))
    g.add(s.mesh(at(merge([lathe([[0, 0], [0.0054, 0], [0.0057, 0.003], [0.0046, 0.011], [0.0034, 0.0165], [0.0016, 0.018], [0, 0.018]], 18, 0.5), at(box(0.015, 0.006, 0.0022, { bevel: 0.0006 }), 0, 0.0045, 0)]), X, Y, Z, 2.4, 0, a), s.mats.plain({ color: nut, rough: 0.4 })))
  }
  if (flat) { g.scale.z = 0.045; still(g) } return g
}
/** Fan-rated round box for a pendant, its rim flush with the board: cross bar, ground screw, cable folded up into it. Origin: centre of its open face, z into the room. */
function panBox(s: Stage, seed: number): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 13 + 1), R = 0.052, D = 0.054, blue = two(s, s.mats.plain({ color: '#2a62ae', rough: 0.55 })), wall = new THREE.CylinderGeometry(R, R, D, 40, 1, true)
  g.add(s.mesh(at(wall, 0, 0, -D / 2 + 0.001, Math.PI / 2), blue), s.mesh(at(new THREE.CircleGeometry(R, 40) as Geo, 0, 0, -D), s.mats.plain({ color: '#1b3f70', rough: 0.8 })), s.mesh(merge([0, 1].map((i) => at(cyl(0.0075, 0.0075, 0.03, 14, 'z', 0.001), (i ? 1 : -1) * 0.041, 0, -0.016))), blue), s.mesh(merge([0, 1].map((i) => at(cyl(0.0032, 0.0032, 0.003, 10, 'z'), (i ? 1 : -1) * 0.041, 0, 0.0005))), s.mats.plain({ color: '#b9bcbd', rough: 0.35, metal: 0.9 })))
  const a = r() * 6.3, c = Math.cos(a), d = Math.sin(a), P = (x: number, y: number, z: number): V3 => [x * c - y * d, x * d + y * c, z]
  g.add(s.mesh(flex([P(0.03, 0, -D + 0.001), P(0.024, 0.003, -0.034), P(0.012, 0.006, -0.02)], 0.0105, 0.005, { seg: 12 }), s.mats.plain({ color: '#e6e3d9', rough: 0.5 })))
  ;(['#1c1c1e', '#e9e6dd', '#b1693a'] as const).forEach((q, i) => g.add(s.mesh(tube([P(0.013, 0.006, -0.021), P(-0.004, 0.012 - 0.01 * i, -0.012), P(-0.026, 0.004 - 0.008 * i, -0.014 - 0.003 * i), P(-0.02, -0.018 - 0.004 * i, -0.02), P(0.004, -0.02 + 0.006 * i, -0.012), P(0.012, -0.008 + 0.01 * i, 0.004 + 0.006 * i)], i === 2 ? 0.0009 : 0.0015, { radial: 7, seg: 40 }), s.mats.plain({ color: q, rough: i === 2 ? 0.35 : 0.45, metal: i === 2 ? 0.9 : 0 }))))
  return still(g)
}

// ---- hood and pot filler ---------------------------------------------------------------------------------

const DUCT = 0.1016
/** Eight-inch galvanized pipe along -z from the origin, `l` long: a bead at each joint, foil tape wrapped over it, wrinkled, and three screws. `joints`: how far from the origin. */
function roundDuct(s: Stage, l: number, joints: number[]): THREE.Group {
  const g = new THREE.Group(), foil = s.mats.plain({ color: '#d9dcdd', rough: 0.28, metal: 0.95 }), n = 48, tin = two(s, s.mats.surface('galvanized'))
  g.add(s.mesh(at(metricUV(new THREE.CylinderGeometry(DUCT, DUCT, l, n, 1, true) as Geo, 'y'), 0, 0, -l / 2, Math.PI / 2), tin), s.mesh(merge([...joints.map((z) => at(new THREE.TorusGeometry(DUCT + 0.001, 0.0026, 6, n) as Geo, 0, 0, -z - 0.045)), at(box(0.012, 0.003, l, { bevel: 0 }), 0, DUCT + 0.0008, -l / 2)]), tin))
  for (const [i, z] of joints.entries()) g.add(s.mesh(sheet(range(0, 6.2832, 0.09), range(-0.036, 0.036, 0.009), (a, v) => { const q = DUCT + 0.0012 + 0.0022 * vn(a * 9 + i * 5, v * 130) * vn(a * 3, i + v * 40); return [[Math.cos(a) * q, Math.sin(a) * q, -z + v + 0.004 * (vn(a * 1.3, i * 7) - 0.5)], [a * 0.1, v]] }), two(s, foil)))
  return g
}
/** Two-piece elbow turned to a right angle: from the origin down (+z) round to -y… five gores with a bead between them */
function elbow(s: Stage): THREE.Group {
  const g = new THREE.Group(), R = 0.125, n = 40, P: number[] = [], I: number[] = [], bead: Geo[] = []
  const ring = (a: number) => { const c = Math.cos(a), d = Math.sin(a); return Array.from({ length: n + 1 }, (_, i) => { const w = (i / n) * 6.2832, x = Math.cos(w) * DUCT, u = Math.sin(w) * DUCT; return [x, -R + (R + u) * c, -(R + u) * d] as V3 }) }
  for (let k = 0; k < 5; k++) { const b = P.length / 3; for (const a of [k, k + 1]) for (const p of ring((a / 5) * Math.PI * 0.5)) P.push(...p); for (let i = 0; i < n; i++) I.push(b + i, b + i + 1, b + n + 1 + i, b + i + 1, b + n + 2 + i, b + n + 1 + i); if (k) { const t = tube(ring((k / 5) * Math.PI * 0.5).slice(0, -1), 0.0022, { closed: true, radial: 5, seg: 60 }); bead.push(t) } }
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeVertexNormals(); g.add(s.mesh(metricUV(q), two(s, s.mats.surface('galvanized'))), s.mesh(merge(bead), s.mats.surface('galvanized'))); return g
}
/** Half-inch line for the pot filler: up the bay in blue tube, held to a block between the studs by a brass ear, capped until the faucet goes on. x, y: where it leaves the wall; `x0`, `x1`: faces of the two studs. */
export function potFiller(s: Stage, x: number, y: number, x0: number, x1: number): { rough: THREE.Group; stub: THREE.Group } {
  const rough = new THREE.Group(), stub = new THREE.Group(), blue = s.mats.plain({ color: '#2a63b5', rough: 0.4 }), brass = s.mats.plain({ color: '#b08a45', rough: 0.38, metal: 0.9 }), z = -0.036, riser = x0 + 0.075
  rough.add(s.mesh(at(box(x1 - x0, 0.14, 0.038, { bevel: 0.0015, grain: 'x' }), (x0 + x1) / 2, y - 0.004, -0.0825), s.mats.surface('pine')), s.mesh(pipe([[riser, -0.02, -0.052], [riser, y - 0.2, -0.052], [riser + 0.012, y - 0.11, -0.05], [x, y - 0.09, z], [x, y - 0.026, z]], 0.008, 0.05, 14), blue))
  rough.add(s.mesh(merge([at(cyl(0.0125, 0.0125, 0.03, 20, 'y', 0.001), x, y - 0.012, z), at(cyl(0.0132, 0.0132, 0.04, 20, 'z', 0.001), x, y, z + 0.004), at(box(0.062, 0.018, 0.005, { bevel: 0.002 }), x, y, -0.059), at(box(0.03, 0.03, 0.022, { bevel: 0.004 }), x, y, -0.05)]), brass), s.mesh(merge([-0.025, 0.025].map((q) => at(cyl(0.0042, 0.0042, 0.003, 10, 'z'), x + q, y, -0.0555))), s.mats.plain({ color: '#9c9fa1', rough: 0.4, metal: 0.8 })))
  rough.add(s.mesh(at(cyl(0.0112, 0.0112, 0.013, 20, 'y'), x, y - 0.036, z), s.mats.plain({ color: '#2a2c2e', rough: 0.4, metal: 0.6 })), s.mesh(merge([0.45, 0.95].map((q) => at(box(0.034, 0.012, 0.02, { bevel: 0.002 }), riser, q, -0.058))), s.mats.plain({ color: '#e8e6df', rough: 0.5 })))
  stub.add(s.mesh(at(cyl(0.0107, 0.0107, 0.075, 20, 'z', 0.0008), x, y, 0.015), brass), s.mesh(merge([at(cyl(0.0145, 0.0145, 0.02, 8, 'z', 0.0015), x, y, 0.053), at(box(0.006, 0.02, 0.012, { bevel: 0.001 }), x, y, 0.067)]), s.mats.plain({ color: '#b9372c', rough: 0.5 }))); return { rough, stub }
}

// ---- new door in the old opening ---------------------------------------------------------------------------

/** How much wider and higher than the unit the rough opening is */
export const PLAY = 0.013
/**
 * The hole the old slider left, until the new unit stands in it. `ply`: half-inch plywood screwed over it for the night, with its stamp; `sill`: flashing tape over the sill and up both sides, a bead of sealant;
 * `shims`: pairs of cedar wedges between frame and studs, still long; `foam`: beads of low-expansion foam round frame and window; `glass`: labels and film the glazier left. Wall coordinates.
 */
export function doorWork(s: Stage, [x0, , x1, h]: Opening, win: Opening) {
  const w = x1 - x0, ply = new THREE.Group(), sill = new THREE.Group(), shims = new THREE.Group(), foam = new THREE.Group(), glass = new THREE.Group(), r = rng(12)
  const cut = x0 + 1.2192 - 0.09, board = (a: number, b: number) => at(box(b - a - 0.003, h + 0.06, 0.0125, { bevel: 0.0008, grain: 'y', uv: [a, 0.3] }), (a + b) / 2, h / 2 + 0.032, -0.122)
  ply.add(s.mesh(merge([board(x0 - 0.05, cut), board(cut, x1 + 0.05)]), s.mats.surface('subfloor')), still(s.mesh(at(decal(0.52, 0.2), cut - 0.55, 1.34, -0.1154), print(s, 'ply-stamp', 520, 200, 0.95, (x) => { rect(x, '#c9a877', 0, 0, 520, 200); say(x, 'PANEL GRADE', 260, 34, 30, '#5b3420', { bold: true, align: 'center' }); say(x, 'SHEATHING 1/2 CAT', 260, 78, 34, '#5b3420', { bold: true, align: 'center' }); say(x, '32/16   EXPOSURE 1   MILL 418', 260, 122, 25, '#5b3420', { align: 'center' }); x.strokeStyle = '#5b3420'; x.lineWidth = 4; x.strokeRect(20, 8, 480, 150) }))))
  // tape over the sill, turned up six inches at either end, creased where it bends; the framing of the opening stays bare above it
  const film = s.mats.plain({ color: '#3b3f43', rough: 0.35 }), wave = (u: number, v: number, k: number) => 0.0012 * vn(u * 21 + k, v * 24) + 0.0014 * ss(0.55, 0.9, vn(u * 5 + k, v * 31))
  sill.add(s.mesh(sheet(range(x0 - PLAY, x1 + PLAY, 0.02), range(-0.135, 0.004, 0.012), (x, z) => [[x, 0.0016 + wave(x, z, 1), z], [x, z]]).rotateX(0), two(s, film)))
  for (const q of [-1, 1]) sill.add(s.mesh(sheet(range(-0.135, -0.012, 0.012), range(0, 0.17, 0.012), (z, y) => [[q < 0 ? x0 - PLAY + 0.001 + wave(z, y, 4) : x1 + PLAY - 0.001 - wave(z, y, 7), y + 0.01 * (vn(z * 40, q) - 0.5) * ss(0.12, 0.17, y), z], [z, y]]), two(s, film)))
  sill.add(s.mesh(tube(Array.from({ length: 40 }, (_, i) => [x0 + 0.02 + ((w - 0.04) * i) / 39, 0.0062, -0.05 + 0.006 * Math.sin(i * 0.9) + 0.004 * r()] as V3), 0.0048, { radial: 7, seg: 160 }), s.mats.plain({ color: '#e9e8e2', rough: 0.45 })))
  // wedges driven in from the room, two against each other
  const wedge = (l: number) => { const g = new THREE.BufferGeometry(), a = 0.0009, b = 0.0068, W = 0.019, p: V3[] = [[0, -W, 0], [a, -W, 0], [a, W, 0], [0, W, 0], [0, -W, l], [b, -W, l], [b, W, l], [0, W, l]], f = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [1, 2, 6, 5], [0, 4, 7, 3]]; g.setAttribute('position', new THREE.Float32BufferAttribute(f.flatMap(([i, j, k, l2]) => [i, j, k, i, k, l2].flatMap((q) => p[q])), 3)); g.computeVertexNormals(); return metricUV(g, 'z') }, W2: Geo[] = []
  for (const y of [0.2, 0.72, 1.12, 1.6, 1.96]) for (const q of [-1, 1]) { const X = q < 0 ? x0 - PLAY + 0.0004 : x1 + 0.0004, out = 0.028 + 0.03 * r(), l = 0.13; W2.push(at(wedge(l), X, y + 0.004 * r(), out - l), at(wedge(l), X + 0.0124, y + 0.004 * r(), -0.128, 0, Math.PI, 0)) } shims.add(s.mesh(merge(W2), s.mats.surface('pine', { color: '#c99c6a' })))
  // foam: a lumpy bead that skinned over; where it swelled past the framing it was cut off
  const bead = (a: V3, b: V3, R: number, k: number) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), up = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]); return sheet(range(0, 6.2832, 0.42), range(0, L, 0.016), (u, v) => { const q = R * (0.72 + 0.6 * fbm(v * 13 + k, u * 1.1) + 0.32 * (vn(v * 44, u * 3 + k) - 0.5)), e = q * Math.cos(u), z = Math.min(-0.0125, a[2] + 1.5 * q * Math.sin(u)), t = v / L, X = a[0] + (b[0] - a[0]) * t, Y = a[1] + (b[1] - a[1]) * t; return [up ? [X + Math.max(-0.0064, Math.min(0.0064, e)) * (R > 0.0095 ? 1 : 1.4), Y, z] : [X, Y + Math.max(-0.0064, Math.min(0.0064, e)) * (R > 0.0095 ? 1 : 1.4), z], [v, u * R]] }) }
  const F: Geo[] = [bead([x0 - PLAY / 2, 0.16, -0.028], [x0 - PLAY / 2, h + PLAY / 2, -0.028], 0.0115, 1), bead([x1 + PLAY / 2, 0.16, -0.028], [x1 + PLAY / 2, h + PLAY / 2, -0.028], 0.0115, 2), bead([x0, h + PLAY / 2, -0.028], [x1, h + PLAY / 2, -0.028], 0.0115, 3)], [a, b, c, d] = win, z = -0.056
  F.push(bead([a + 0.006, b, z], [a + 0.006, d, z], 0.009, 4), bead([c - 0.006, b, z], [c - 0.006, d, z], 0.009, 5), bead([a, d - 0.006, z], [c, d - 0.006, z], 0.009, 6), bead([a, b + 0.006, z], [c, b + 0.006, z], 0.009, 7)); foam.add(s.mesh(merge(F), two(s, s.mats.surface('plaster', { color: '#e8d9a6', normal: 0.8 }))))
  // white rating label and the maker's strip on the panes, holes bored for the lever and its bolt
  const lab = print(s, 'glass-label', 360, 480, 0.5, (x) => { rect(x, '#f3f2ec', 0, 0, 360, 480); rect(x, '#24507a', 0, 0, 360, 82); say(x, 'ENERGY RATING', 180, 30, 30, '#ffffff', { bold: true, align: 'center' }); say(x, 'Patio door, wood clad, 2 panel', 180, 62, 17, '#dfe7ee', { align: 'center' }); say(x, 'U-FACTOR', 20, 116, 20, '#222'); say(x, 'SOLAR HEAT GAIN', 185, 116, 17, '#222'); say(x, '0.28', 20, 170, 62, '#111', { bold: true }); say(x, '0.24', 200, 170, 62, '#111', { bold: true }); rect(x, '#111', 12, 212, 336, 3); say(x, 'VISIBLE LIGHT', 20, 240, 17, '#222'); say(x, 'AIR LEAKAGE', 185, 240, 17, '#222'); say(x, '0.44', 20, 288, 50, '#111', { bold: true }); say(x, '0.2', 200, 288, 50, '#111', { bold: true }); const q = rng(4); for (let i = 0; i < 9; i++) rect(x, '#77787a', 20, 338 + i * 9, 180 + 130 * q(), 3); for (let i = 0; i < 60; i++) if (q() < 0.55) rect(x, '#111', 40 + i * 4.6, 430, 3, 34) })
  for (const q of [0, 1]) glass.add(still(s.mesh(at(decal(0.105, 0.14), x0 + w * (q ? 0.73 : 0.22), 1.5 + 0.02 * q, -0.0575, 0, 0, q ? 0.03 : -0.02), lab)))
  glass.add(still(s.mesh(merge([-1, 1].flatMap((q) => [at(new THREE.CircleGeometry(0.027, 28) as Geo, (x0 + x1) / 2 + q * 0.0545, 1.0, -0.0376), at(new THREE.CircleGeometry(0.0075, 16) as Geo, (x0 + x1) / 2 + q * 0.0545, 1.14, -0.0376)])), s.mats.plain({ color: '#241c14', rough: 1 }))))
  return { ply, sill, shims, foam, glass }
}

// ---- insulation -------------------------------------------------------------------------------------------

const BW = 640, BH = 3072, TALL = 2.56
/** Kraft paper of a batt: rib of the machine, pale creases, print of the maker every eighteen inches up both sides, a nailing line along each flange */
const kraft = (s: Stage) => print(s, 'kraft-r13', BW, BH, 0.86, (x) => {
  const im = x.createImageData(BW, BH), d = im.data; for (let j = 0; j < BH; j++) for (let i = 0; i < BW; i++) { const u = i / 1500, v = j / 1200, q = 0.93 + 0.13 * (fbm(u * 6, v * 2.2) - 0.5) + 0.05 * (vn(u * 420, v * 14) - 0.5) + 0.035 * (vn(u * 900, v * 900) - 0.5) + 0.05 * ss(0.05, 0, Math.abs(fbm(u * 5 + 9, v * 4) - 0.5)) * ss(0.45, 0.8, vn(u * 3, v * 3 + 4)), k = (j * BW + i) * 4; d[k] = Math.min(255, 168 * q); d[k + 1] = Math.min(255, 143 * q); d[k + 2] = Math.min(255, 109 * q); d[k + 3] = 255 } x.putImageData(im, 0, 0)
  x.globalAlpha = 0.78; for (let j = 0; j < 7; j++) { x.save(); x.translate(150, BH - 220 - j * 470); x.rotate(-Math.PI / 2); say(x, 'R-13', 0, 0, 74, '#3a2a1c', { bold: true }); say(x, 'KRAFT FACED  3-1/2 x 15 IN', 190, -18, 25, '#3a2a1c', { bold: true }); say(x, 'APPLY THIS SIDE TOWARD LIVING SPACE', 190, 16, 19, '#3a2a1c'); x.restore(); x.save(); x.translate(510, BH - 380 - j * 470); x.rotate(-Math.PI / 2); say(x, 'THIS FACING IS FLAMMABLE. DO NOT LEAVE EXPOSED.', 0, 0, 19, '#5a2a1c', { bold: true }); x.restore() } x.globalAlpha = 1
})
export interface Batt { x: number; y0: number; y1: number; w: number; /** Things the paper is cut round */ cuts?: Opening[]; /** Pushed back behind pipes, by metres */ deep?: number }
/** Paper-faced batts, stapled to the faces of the studs: flat flange, the paper drawn in beside the stud, the middle filling out to just short of the board. */
export function facedBatts(s: Stage, l: Batt[], seed = 1): THREE.Group {
  const g = new THREE.Group(), paper: Geo[] = [], tins: { p: V3; r: V3 }[] = [], r = rng(seed * 77), wool: Geo[] = []
  l.forEach(({ x, y0, y1, w, cuts = [], deep = 0 }, k) => {
    const o = seed * 3.7 + k * 5.31, fl = deep ? 0 : 0.0165, W = w / 2 + fl, h = y1 - y0, hole = cuts.map(([a, b, c, d]): Opening => [a - x, b, c - x, d]), at0 = r() * Math.max(0, TALL - h) * 0.9, sag = 0.004 + 0.006 * r()
    const us = range(-W, W, 0.0135, [-w / 2, w / 2, -w / 2 + 0.006, w / 2 - 0.006, ...hole.flatMap((q) => [q[0], q[2]])]), vs = range(y0, y1, 0.02, hole.flatMap((q) => [q[1], q[3]]))
    paper.push(sheet(us, vs, (X, Y) => {
      const e = w / 2 - Math.abs(X), q = Math.min(Y - y0, y1 - Y), side = X < 0 ? 1 : 9, belly = 1 - ((2 * X) / w) ** 4, slack = 0.5 + vn(Y * 5 + o, side), fold = 0.0035 * ss(0.62, 0.86, vn(X * 7 + o, Y * 9)) - 0.0045 * ss(0.05, 0, Math.abs(((Y * 2.2 + 0.12 * X * (side - 5) + o) % 1) - 0.5)) * ss(0.12, 0.02, e)
      const z = e <= 0 ? -0.0121 + 0.0006 * vn(Y * 16 + o, side) : deep ? -deep - 0.01 * (1 - belly) + fold : -0.0127 - 0.021 * ss(0, 0.012, e) * slack + ss(0.006, 0.085, e) * (0.0195 * slack - 0.002 - sag * (1 - belly)) - 0.012 * fbm(X * 3 + o, Y * 1.7 + o) * ss(0.02, 0.09, e) + 1.6 * fold * ss(0, 0.02, e)
      return [[x + X, Y, Math.min(-0.0116, z) - (deep ? 0 : 0.006 * ss(0.02, 0, q) * ss(0, 0.02, e))], [0.5 + X / 0.427, (at0 + Y - y0) / TALL]]
    }, (X, Y) => !hole.some((q) => X > q[0] && X < q[2] && Y > q[1] && Y < q[3])))
    // the wool shows at the cut ends and round what the knife went round
    for (const [a, b, c, d] of hole) wool.push(at(box(c - a + 0.03, d - b + 0.03, 0.02, { bevel: 0.004 }), x + (a + c) / 2, (b + d) / 2, -0.093))
    wool.push(at(box(w - 0.004, 0.012, 0.05, { bevel: 0.004 }), x, y1 - 0.002, -0.052)); if (!deep) for (const q of [-1, 1]) for (let y = y0 + 0.05 + 0.08 * r(); y < y1 - 0.02; y += 0.17 + 0.08 * r()) tins.push({ p: [x + q * (w / 2 + 0.008 + 0.004 * r()), y, -0.0109], r: [0, 0, 1.57 + (r() - 0.5) * 0.7] })
  })
  g.add(s.mesh(merge(paper), kraft(s)), s.mesh(merge(wool), s.mats.surface('fiberglass', { cA: '#f0c0c4', cB: '#dd9fa8', scale: 0.6 }))); s.field(box(0.011, 0.0012, 0.0011, { bevel: 0 }), s.mats.plain({ color: '#b5b8ba', rough: 0.35, metal: 0.9 }), tins, { castShadow: false }, g); return g
}

// ---- inspector ---------------------------------------------------------------------------------------------

/** Green card stapled to a stud: rough-in approved, date and initials by hand */
export const permit = (s: Stage): THREE.Mesh => still(s.mesh(sheet(range(-0.07, 0.07, 0.01), range(-0.095, 0.095, 0.01), (u, v) => [[u, v, 0.0006 + 0.006 * ss(0.03, 0.09, -v) * ss(-0.02, 0.07, u) + 0.0008 * vn(u * 30, v * 30)], [u / 0.14 + 0.5, v / 0.19 + 0.5]]), print(s, 'permit', 560, 760, 0.8, (x) => {
  rect(x, '#8fca6a', 0, 0, 560, 760); say(x, 'BUILDING INSPECTIONS', 280, 58, 36, '#17301a', { bold: true, align: 'center' }); rect(x, '#17301a', 30, 92, 500, 4); rect(x, '#f2f3ea', 34, 120, 492, 170); say(x, 'ROUGH-IN', 280, 170, 74, '#17301a', { bold: true, align: 'center' }); say(x, 'APPROVED', 280, 245, 74, '#17301a', { bold: true, align: 'center' })
  ;['ELECTRICAL', 'PLUMBING', 'MECHANICAL', 'FRAMING'].forEach((t, i) => { const a = 40 + (i % 2) * 250, b = 345 + Math.floor(i / 2) * 56; x.strokeStyle = '#17301a'; x.lineWidth = 4; x.strokeRect(a, b - 16, 32, 32); say(x, t, a + 44, b, 27, '#17301a', { bold: true }); x.strokeStyle = '#1c2a6b'; x.lineWidth = 6; x.beginPath(); x.moveTo(a + 4, b - 2); x.lineTo(a + 13, b + 11); x.lineTo(a + 38, b - 26); x.stroke() })
  for (const [i, t] of ['DATE', 'PERMIT NO.', 'INSPECTOR'].entries()) { say(x, t, 40, 485 + i * 68, 25, '#17301a', { bold: true }); rect(x, '#17301a', 200, 500 + i * 68, 320, 3); scrawl(x, 210, 488 + i * 68, 200 + 60 * (i % 2), 40, '#1c2a6b', i + 4, 5) } say(x, 'DO NOT COVER OR REMOVE THIS CARD', 280, 712, 23, '#17301a', { align: 'center' })
})))

// ---- ceiling -------------------------------------------------------------------------------------------------

export interface Overhead {
  /** West wall is x = 0, north wall y = 0, z into the room */ g: THREE.Object3D; w: number; h: number; /** Whole length of the ceiling, dining room and all */ far: number
  /** Opened for the beam: from and to */ strip: V2; /** Lights in the old ceiling, then those that fall into the strip */ cans: V2[]; pendants: V2[]; /** Middle of the hood's pipe, and the joists either side of it */ duct: V2; bay: V2; joists: number[]
  /** Never painted: under the old soffit, under the old light */ bare: Opening[]; /** Where the old light was wired */ feed: V2; old: LitMaterial; oldTone: string; bareTone: string; done: LitMaterial; paint: string; /** Moment of a picture */ F: (i: number) => number; /** When every light is in, when each of them goes in (cans, pendants), when the hood is hung */ lamps: number; lit: number[]; hung: number
}
/** Kitchen ceiling from the rough-in to the last coat: slot for the hood's pipe, new board in the slot and over the beam, tape, three coats, primer and paint over old and new alike. */
export function overhead(s: Stage, o: Overhead) {
  const { g, w, h, F } = o, [ya, yb] = o.strip, slot: Opening = [0, 0, o.bay[1], o.duct[1] + 0.29], put = (q: THREE.Object3D, a: number, b: number, parent = g) => { parent.add(q); s.show(q, a, b); return q }, rgb = (c: string): V3 => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as V3
  const early = o.cans.filter((q) => q[1] < ya), late = o.cans.filter((q) => q[1] >= ya), R = 0.076, rounds = (all: boolean): [number, number, number][] => [...early.map((q): [number, number, number] => [...q, R]), ...o.pendants.map((q): [number, number, number] => [...q, 0.0555]), ...(all ? late.map((q): [number, number, number] => [...q, R]) : [])]
  // the pipe needs a larger piece round it than a light: its own square with a round hole
  const Q = 0.16, sq: Opening = [Math.max(0, o.duct[0] - Q), o.duct[1] - Q, o.duct[0] + Q, o.duct[1] + Q], ring = (z: number) => { const p = new THREE.Shape([[sq[0], sq[1]], [sq[2], sq[1]], [sq[2], sq[3]], [sq[0], sq[3]]].map(([a, b]) => new THREE.Vector2(a, b))); p.holes.push(new THREE.Path(Array.from({ length: 40 }, (_, i) => { const a = -(i / 40) * 6.2832, q = DUCT + 0.007 + 0.004 * (vn(i * 0.7, 3) - 0.5); return new THREE.Vector2(o.duct[0] + Math.cos(a) * q, o.duct[1] + Math.sin(a) * q) }))); const q = new THREE.ShapeGeometry(p).toNonIndexed(); q.translate(0, 0, z); return q }
  const geo = (ops: Opening[], all: boolean) => (z: number) => { if (ops.includes(slot)) return flat(w, h, ops, z, rounds(all)); const a = flat(w, h, [...ops, sq], z, rounds(all)), b = ring(z), q = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]] as const) q.setAttribute(k, new THREE.Float32BufferAttribute([...a.attributes[k].array, ...b.attributes[k].array], n)); return q }
  // past the edges of the room the old ceiling lies over the plates of the walls, or daylight comes in over them
  const lap = 0.2, edge = (a: number, b: number, c: number, d: number) => at(plane(c - a, d - b, 'z'), (a + c) / 2, (b + d) / 2, 0.0006), rim = [edge(-lap, -lap, 0, o.far + lap), edge(w, -lap, w + lap, o.far + lap), edge(0, -lap, w, 0)]
  put(skin(s, merge(rim), o.old), F(60), o.lamps); put(skin(s, edge(-0.001, h, w, o.far + lap), o.old), F(60), F(78)); put(skin(s, edge(-0.001, h, w, o.far + lap), o.done), F(78), o.lamps)
  // floor of the room above and the band round it: pictures of mud and paint cast no shadow, so this keeps the sun out
  const shell = skin(s, merge([at(plane(w + 0.5, o.far + 0.5, 'z'), w / 2, o.far / 2, 0), ...[-0.105, o.far + 0.105].map((y) => at(plane(w + 0.4, 0.26, 'z'), w / 2, y, 0.13, Math.PI / 2)), ...[-0.105, w + 0.105].map((x) => at(plane(0.26, o.far + 0.4, 'z'), x, o.far / 2, 0.13, 0, Math.PI / 2))]), s.mats.surface('osb'), [0, 0, -0.262]); (shell.material as LitMaterial).side = THREE.DoubleSide; put(shell, F(60), 9)
  // new board: grey paper where it is; everything else keeps its old paint, and the strips nobody ever painted
  const fix: Opening = [o.feed[0] - 0.13, o.feed[1] - 0.11, o.feed[0] + 0.13, o.feed[1] + 0.11], tone = rgb(o.oldTone), raw = rgb(o.bareTone), inside = (x: number, y: number, q: Opening) => x > q[0] && x < q[2] && y > q[1] && y < q[3]
  const base = (patched: boolean) => (x: number, y: number): V3 | undefined => { if (patched && ((y > ya && y < yb) || inside(x, y, slot) || inside(x, y, fix))) return undefined; const c = o.bare.some((q) => inside(x + 0.004 * (vn(y * 9, 3) - 0.5), y + 0.004 * (vn(x * 9, 7) - 0.5), q)) ? raw : tone, q = 0.985 + 0.05 * (fbm(x * 0.9 + 4, y * 0.9) - 0.5) + 0.012 * (vn(x * 150, y * 150) - 0.5); return [c[0] * q, c[1] * q, c[2] * (q - 0.004)] }
  const rip = ya + 1.2192, screws: V2[] = o.joists.flatMap((x) => [0.03, 0.31, 0.6, 0.9, 1.19, 1.25, yb - ya - 0.03].map((y, i): V2 => [x + 0.004 * Math.sin(x * 31 + i * 3), ya + y + 0.008 * Math.sin(x * 17 + i * 5)])); for (let y = 0.06; y < slot[3]; y += 0.3) screws.push([0.035, y], [o.bay[1] - 0.016, y + 0.02]); screws.push([fix[0] + 0.02, fix[1] + 0.03], [fix[2] - 0.02, fix[1] + 0.03], [fix[0] + 0.02, fix[3] - 0.03], [fix[2] - 0.02, fix[3] - 0.03])
  const clear = (q: V2) => ![...o.cans, ...o.pendants].some(([x, y]) => Math.hypot(q[0] - x, q[1] - y) < 0.1) && Math.hypot(q[0] - o.duct[0], q[1] - o.duct[1]) > 0.13
  /** `taped`: the hole of the old light is small, all its joints vanish under one broad patch of mud */
  const board = (patched: boolean, whole = true, taped = false): Board => ({ g, w, h, seed: 9, dot: 0.0042, base: base(patched), ops: [], rows: patched ? [[ya, 0, w], [rip, 0, whole ? w : 3.6576], [yb, 0, w], [slot[3], 0, slot[2]], ...(taped ? [] : [[fix[1], fix[0], fix[2]], [fix[3], fix[0], fix[2]]] as [number, number, number][])] : [], butts: patched ? [[3.6576, ya, rip], [2.54, rip, yb], [slot[2], 0, slot[3]], ...[fix[0], fix[2]].map((x): [number, number, number] => [x, fix[1] - (taped ? 0.13 : 0), fix[3] + (taped ? 0.12 : 0)])] : [], corners: patched ? [[[0, 0], [w, 0]], [[0, 0], [0, h]]] : [], screws: patched ? screws.filter(clear) : [] })
  const strip: Opening = [0, ya, w, yb], c = { paint: o.paint }, done: Finish = { coat: 4, prime: 1 }
  finish(s, board(false), c, [[F(60), {}]], F(66), geo([strip, slot], false)); finish(s, board(true, false), c, [[F(66), {}]], F(67), geo([[3.6576, ya, w, yb]], false))
  finish(s, board(true), c, [[F(67), {}]], F(70), geo([], true)); finish(s, board(true, true, true), c, [[F(70), { tape: 2 }], [F(71), { tape: 3 }], [F(72), { coat: 2 }], [F(73), { coat: 3 }], [F(74), { coat: 4 }], [F(75), { coat: 4, prime: 0.46 }], [F(76), { ...done }], [F(77), { ...done, paint: 1 }]], F(78), geo([], true))
  put(skin(s, geo([], true)(0.0012), o.done), F(78), o.lamps)
  o.cans.forEach((q, i) => { const k = q[1] < ya ? early.indexOf(q) : early.length + o.pendants.length + late.indexOf(q); lightHole(s, g, q, R, { seed: k, t: q[1] < ya ? F(60) : F(67), until: o.lit[i], joist: i % 3 === 0, bare: o.old }) })
  o.pendants.forEach((q, i) => { const b = panBox(s, i + 1); b.position.set(q[0], q[1], 0.0012); put(b, F(60), o.lit[o.cans.length + i]) })
  // slot: two joists it was opened to, dust and all, the floor above, the pipe on its strap, the elbow, the collar through the board
  const J = 0.235, top = -0.0127 - J / 2, wood = s.mats.surface('pineOld'), end = o.duct[1]
  put(s.mesh(merge(o.bay.map((x, i) => at(box(0.038, slot[3] + 0.3, J, { bevel: 0.0015, grain: 'y', uv: [i * 0.7, 0.2 * i] }), x, slot[3] / 2 - 0.05, top))), wood), F(60), F(66)); put(skin(s, at(plane(slot[2] + 0.3, slot[3] + 0.5, 'z'), slot[2] / 2, slot[3] / 2, -0.0127 - J), s.mats.surface('osb')), F(60), F(66)); put(s.mesh(at(box(o.bay[1] - o.bay[0] - 0.038, J, 0.012, { bevel: 0 }), (o.bay[0] + o.bay[1]) / 2, slot[3] + 0.02, top, Math.PI / 2), wood), F(60), F(66))
  const run = roundDuct(s, end - 0.125 + 0.1, [0.02, 0.78, 1.54]), up = -0.0127 - 0.118, el = elbow(s); run.rotation.x = -Math.PI / 2; run.position.set(o.duct[0], end - 0.125, up); put(run, F(60), F(66))
  el.position.set(o.duct[0], end, up + 0.125); put(el, F(60), F(66))
  const collar = roundDuct(s, 0.121, [0.085]); collar.position.set(o.duct[0], end, 0.115); put(collar, F(60), o.hung)
  put(s.mesh(at(new THREE.CircleGeometry(DUCT, 32) as Geo, o.duct[0], end, -0.0052), s.mats.plain({ color: '#0f0f10', rough: 1 })), F(60), o.hung)
  put(s.mesh(merge([0.55, 1.45].map((q) => at(new THREE.TorusGeometry(DUCT + 0.003, 0.0012, 4, 30, Math.PI) as Geo, o.duct[0], end - 0.125 - q, up, Math.PI / 2, 0, Math.PI))), s.mats.surface('galvanized')), F(60), F(66))
}

// ---- board on the floor ----------------------------------------------------------------------------------------

/** Half-inch board, twelve feet by four, in pairs face to face with the printed paper strip still over their ends; corners knocked in, sheets a little out of line. Lies along x, underside at y = 0. */
export function sheetStack(s: Stage, n: number, o: { l?: number; seed?: number; w?: number } = {}): THREE.Group {
  const g = new THREE.Group(), L = o.l ?? 3.6576, D = o.w ?? 1.2192, T = 0.0127, face: Geo[] = [], back: Geo[] = [], long: Geo[] = [], core: Geo[] = [], tape: Geo[] = []
  for (let i = 0; i < n; i++) {
    const pair = Math.floor(i / 2), r = rng(pair * 19 + (o.seed ?? 3)), q = rng(i * 7 + 2 + (o.seed ?? 3)), dx = 0.026 * (r() - 0.5), dz = 0.022 * (r() - 0.5), a = 0.009 * (r() - 0.5), y = i * (T + 0.0003), up = i % 2 === 1 // of a pair the upper one lies face down
    const hurt = [0, 1, 2, 3].map(() => (q() < 0.4 ? 0.01 + 0.03 * q() : 0.0015)), bow = 0.0012 * (q() - 0.5)
    const P = (u: number, v: number, w: number): V3 => { const X = u * L * 0.5, Z = w * D * 0.5, k = (u > 0 ? 1 : 0) + (w > 0 ? 2 : 0), e = Math.hypot(L / 2 - Math.abs(X), D / 2 - Math.abs(Z)), c = hurt[k] * Math.exp(-((e / 0.035) ** 2)), taper = 0.0014 * ss(0.05, 0, D / 2 - Math.abs(Z)); const x = X - Math.sign(X) * c * 0.8, z = Z - Math.sign(Z) * c * 0.55, h = v > 0 ? T - (up ? 0 : taper) - c * 0.12 : (up ? taper : 0); return [x * Math.cos(a) + z * Math.sin(a) + dx, y + h + bow * Math.cos(u * 3) , z * Math.cos(a) - x * Math.sin(a) + dz] }
    const near = [0, 0.012, 0.03, 0.06], us = [...near.map((e) => -1 + (2 * e) / L), ...range(-0.94, 0.94, 0.2), ...near.map((e) => 1 - (2 * e) / L).reverse()], ws = [...near.map((e) => -1 + (2 * e) / D), ...range(-0.86, 0.86, 0.3), ...near.map((e) => 1 - (2 * e) / D).reverse()], uv = (p: V3): V2 => [p[0] + i * 0.31, p[2] + i * 0.17]
    const top = sheet(us, [...ws].reverse(), (u, w) => { const p = P(u, 1, w); return [p, uv(p)] }), under = sheet(us, ws, (u, w) => { const p = P(u, -1, w); return [p, uv(p)] }); (up ? back : face).push(top); if (!i || i === n - 1) (up ? face : back).push(under)
    for (const w of [-1, 1]) long.push(sheet(w < 0 ? [...us].reverse() : us, [-1, 1], (u, v) => { const p = P(u, v, w); return [p, [p[0], p[1]]] }))
    for (const u of [-1, 1]) core.push(sheet(u > 0 ? [...ws].reverse() : ws, [-1, 1], (w, v) => { const p = P(u, v, w); return [p, [p[2], p[1]]] }))
    if (up) for (const u of [-1, 1]) { // the strip that holds a pair together, folded over by an inch
      const e = u * (1 + 0.0012), f = (w: number, v: number): V3 => { const p = P(e, v < 0 ? -1 : 1, w); return v < 0 ? [p[0], p[1] - T - 0.0003, p[2]] : p }, W = ws.filter((_, j) => j > 0 && j < ws.length - 1), dir = u > 0 ? [...W].reverse() : W; if (q() < 0.12) continue
      tape.push(sheet(dir, [-1, 1], (w, v) => { const p = f(w, v); return [p, [u > 0 ? 0.5 - w / 2 : 0.5 + w / 2, 0.02 + (v > 0 ? 0.5 : 0)]] })); tape.push(sheet(dir, [0, 1], (w, v) => { const p = P(e - (u * v * 0.05) / L, 1, w); return [[p[0], p[1] + 0.0005, p[2]], [u > 0 ? 0.5 - w / 2 : 0.5 + w / 2, 0.52 + v * 0.46]] }))
    }
  }
  const strip = print(s, 'board-end', 2048, 96, 0.8, (x) => { rect(x, '#dfe3e2', 0, 0, 2048, 96); rect(x, '#b9502f', 0, 44, 2048, 8); for (let i = 0; i < 3; i++) { say(x, 'TIDEWATER GYPSUM   1/2 IN x 4 x 12 FT   REGULAR', 40 + i * 700, 74, 26, '#28405c', { bold: true }); say(x, 'LIGHTWEIGHT BOARD   ASTM C1396', 60 + i * 700, 22, 22, '#28405c', { bold: true }) } })
  const paper = (c: string) => s.mats.surface('drywall', { color: c, normal: 0.35 }); if (face.length) g.add(s.mesh(merge(face), paper('#cfcbc0'))); if (back.length) g.add(s.mesh(merge(back), paper('#b3aa99'))); g.add(s.mesh(merge(long), paper('#c6c1b4')), s.mesh(merge(core), s.mats.surface('plaster', { color: '#d9d7d1', normal: 1 }))); if (tape.length) g.add(s.mesh(merge(tape), strip)); return g
}

/** Offcuts of board as they were dropped: strips, corners, the piece out of a window, the half-moon of a light; no two alike. Each: x, z, length, width, turn, face up?, lifted onto something at one end. */
export function offcuts(s: Stage, l: [number, number, number, number, number, boolean, number?][], seed = 5): THREE.Group {
  const g = new THREE.Group(), T = 0.0127, face: Geo[] = [], back: Geo[] = [], core: Geo[] = []
  l.forEach(([x, z, L, D, turn, up, lift = 0], k) => {
    const r = rng(seed * 31 + k * 7), n = 9, broken = r() < 0.6 ? 1 : 0, P2: V2[] = []
    // outline: three knife cuts, and often one side that was snapped and torn
    P2.push([-L / 2, -D / 2]); if (r() < 0.3 && D > 0.18) { const a = L * (0.25 + 0.3 * r()), b = D * (0.35 + 0.25 * r()); P2.push([L / 2 - a, -D / 2], [L / 2 - a, -D / 2 + b], [L / 2, -D / 2 + b]) } else P2.push([L / 2, -D / 2 + 0.05 * (r() - 0.5) * D]); if (broken) for (let i = 1; i < n; i++) P2.push([L / 2 + 0.028 * (vn(i * 1.3, k * 3) - 0.5) * 2 * Math.min(1, L * 3), -D / 4 + (D * 0.72 * i) / n]); P2.push([L / 2 - 0.02 * r(), D / 2], [-L / 2 + 0.03 * r() * L, D / 2])
    const sh = new THREE.Shape(P2.map(([a, b]) => new THREE.Vector2(a, b))), m = new THREE.Matrix4().makeTranslation(x, T / 2 + 0.0008 + lift / 2, z).multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(new THREE.Matrix4().makeRotationZ(Math.asin(Math.min(0.6, lift / L)))), flatTop = (y: number, flip: boolean) => { const q = new THREE.ShapeGeometry(sh) as Geo; q.rotateX(flip ? Math.PI / 2 : -Math.PI / 2); if (!flip) { q.scale(1, 1, -1); const i = q.index!; for (let j = 0; j < i.count; j += 3) { const a = i.getX(j); i.setX(j, i.getX(j + 2)); i.setX(j + 2, a) } } q.translate(0, y, 0); q.computeVertexNormals(); return metricUV(q.applyMatrix4(m), 'x', [k * 0.4, k * 0.23]) }
    ;(up ? face : back).push(flatTop(T / 2, false)); (up ? back : face).push(flatTop(-T / 2, true))
    const pos: number[] = []; P2.forEach(([a, b], i) => { const [c, d] = P2[(i + 1) % P2.length]; pos.push(a, -T / 2, b, a, T / 2, b, c, T / 2, d, a, -T / 2, b, c, T / 2, d, c, -T / 2, d) }); const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); e.computeVertexNormals(); core.push(metricUV(e.applyMatrix4(m)))
  })
  const paper = (c: string) => two(s, s.mats.surface('drywall', { color: c, normal: 0.35 })); g.add(s.mesh(merge(face), paper('#cfcbc0')), s.mesh(merge(back), paper('#aba292')), s.mesh(merge(core), two(s, s.mats.surface('plaster', { color: '#dedcd6', normal: 1.2 })))); return g
}

// ---- pipe, rag, tape --------------------------------------------------------------------------------------------

/** Coil of half-inch tube as it comes from the box: printed every foot, three ties, the loops never quite over each other. Lies flat, axis up. */
export function tubeCoil(s: Stage, color: string, R: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 9 + 1), rr = 0.008, turns = 7, pts: V3[] = [], off = Array.from({ length: turns + 2 }, () => [(r() - 0.5) * 0.03, (r() - 0.5) * 0.03]), N = 30
  for (let i = 0; i <= turns * N; i++) { const t = i / N, k = Math.floor(t), f = t - k, a = t * 6.2832, lay = Math.floor(t / 3.5), ox = off[k][0] * (1 - f) + off[k + 1][0] * f, oz = off[k][1] * (1 - f) + off[k + 1][1] * f, q = R + ((t % 3.5) - 1.6) * 0.0175; pts.push([Math.cos(a) * q + ox * 0.4, rr + 0.0005 + lay * 0.0155 + 0.004 * Math.max(0, Math.sin(a * 1.5 + k)), Math.sin(a) * q + oz * 0.4]) }
  const end = pts[pts.length - 1]; pts.push([end[0] + 0.03, 0.024, end[2] + 0.09], [end[0] + 0.02, 0.0125, end[2] + 0.2], [end[0] - 0.05, 0.0085, end[2] + 0.3])
  const hose = tube(pts, rr, { radial: 12, seg: 420 }), uv = hose.attributes.uv as THREE.BufferAttribute; { let hi = 0, wide = 0; for (let i = 0; i < uv.count; i++) { hi = Math.max(hi, uv.getX(i)); wide = Math.max(wide, uv.getY(i)) } const len = 6.2832 * R * turns; for (let i = 0; i < uv.count; i++) uv.setXY(i, ((uv.getX(i) / hi) * len) / 0.9, uv.getY(i) / wide) }
  const ink = print(s, `tube-${color}`, 1800, 100, 0.36, (x) => { rect(x, color, 0, 0, 1800, 100); say(x, '1/2 CTS SDR9  PEX TUBING  POTABLE WATER  100 PSI 180F  160 PSI 73F', 30, 50, 11, '#f2efe8', { bold: true }); rect(x, '#f2efe8', 940, 49, 40, 2); say(x, '118 FT', 1000, 50, 11, '#f2efe8', { bold: true }) }); if (ink.map) ink.map.wrapS = ink.map.wrapT = THREE.RepeatWrapping
  g.add(s.mesh(hose, ink)); const ties: Geo[] = []; for (const a of [0.6, 2.75, 4.7]) { const q = at(new THREE.TorusGeometry(0.031, 0.0017, 5, 26) as Geo, 0, 0, 0); q.scale(1, 0.62, 1); ties.push(at(q, Math.cos(a) * (R + 0.004), 0.021, Math.sin(a) * (R + 0.004), 0, -a, 0)) } g.add(s.mesh(merge(ties), s.mats.plain({ color: '#e9e7e0', rough: 0.4 }))); return g
}
/** Flat house cable that comes up through a drilled hole in the subfloor and lies there in a coil, taped, until the thing it feeds stands over it. Origin: the hole; the coil lies towards +x. */
export function cableCoil(s: Stage, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 7 + 3), R = 0.125, C = 0.2, turns = 4, N = 14, pts: V3[] = [[0, -0.05, 0], [0.001, 0.02, 0], [0.004, 0.075, -0.006], [-0.004, 0.115, -0.03], [-0.002, 0.108, -0.075], [0.03, 0.062, -0.105]]
  for (let i = 0; i <= turns * N; i++) { const t = i / N, a = 3.75 + t * 6.2832, k = Math.floor(t), q = R + 0.011 * Math.sin(k * 2.1 + 0.6) + 0.007 * Math.sin(a * 0.5 + k * 1.9), up = Math.max(0, 1 - t / 0.35); pts.push([C + Math.cos(a) * q + 0.006 * (k % 2), 0.0062 + 0.0075 * t * 0.9 + 0.03 * up * up + 0.006 * Math.max(0, Math.sin(a * 1.5 + k * 1.3)), Math.sin(a) * q + 0.007 * ((k * 0.7) % 1)]) }
  const e = pts[pts.length - 1]; pts.push([e[0] - 0.02, 0.04, e[2] - 0.05], [e[0] + 0.015, 0.018, e[2] - 0.13], [e[0] + 0.075, 0.007, e[2] - 0.18 - 0.02 * r()])
  g.add(s.mesh(flex(pts, 0.0115, 0.0058, { seg: 420, radial: 10, from: 1.5708 }), s.mats.plain({ color: '#d2a52a', rough: 0.5 })))
  // two turns of black tape hold the loops together; splinters round the hole
  g.add(s.mesh(merge([0.9, 3.0].map((a) => { const q = new THREE.TorusGeometry(0.021, 0.0045, 6, 26) as Geo; q.scale(1, 0.85, 4.5); return at(q, C + Math.cos(a) * (R + 0.002), 0.021, Math.sin(a) * (R + 0.002), 0, -a, 0) })), s.mats.plain({ color: '#1d1d1e', rough: 0.42 })))
  g.add(s.mesh(at(new THREE.CircleGeometry(0.0125, 22) as Geo, 0, 0.0008, 0, -Math.PI / 2), s.mats.plain({ color: '#1a120b', rough: 1 }))); return g
}
/** Shop towel dropped on the floor: one corner folded over, damp with purple stain where it wiped a joint */
export function shopRag(s: Stage, seed = 2): THREE.Mesh {
  const m = print(s, 'shop-rag', 400, 400, 0.95, (x) => { rect(x, '#c4bfb2', 0, 0, 400, 400); const r = rng(5); for (let i = 0; i < 200; i++) { x.globalAlpha = 0.16; rect(x, i % 2 ? '#a9a497' : '#d8d4c8', 0, i * 2, 400, 1) } for (let i = 0; i < 26; i++) { x.globalAlpha = 0.12 + 0.2 * r(); x.fillStyle = i < 9 ? '#5b3a86' : '#6f665a'; x.beginPath(); x.ellipse(120 + r() * 190, 110 + r() * 200, 8 + 34 * r(), 6 + 20 * r(), r() * 3, 0, 7); x.fill() } x.globalAlpha = 0.5; for (const a of [14, 386]) { rect(x, '#8f3a34', a, 0, 3, 400); rect(x, '#8f3a34', 0, a, 400, 3) } x.globalAlpha = 1 })
  return s.mesh(sheet(range(0, 1, 0.022), range(0, 1, 0.022), (u, v) => { let x = (u - 0.5) * 0.36, z = (v - 0.5) * 0.33, y = 0.0016 + 0.034 * ss(0.42, 0.75, fbm(u * 2.6 + seed, v * 2.1)) + 0.02 * ss(0.05, 0, Math.abs(fbm(u * 2 + 7, v * 2 + seed) - 0.5)); const t = x + z * 0.7 - 0.09; if (t > 0) { const k = Math.min(1, t / 0.03); x -= 1.35 * t * k; z -= 0.9 * t * k; y += 0.011 * k + 0.004 } x += 0.03 * (fbm(v * 3 + seed, u) - 0.5); z += 0.03 * (fbm(u * 3, v + 4) - 0.5); return [[x, y, z], [u, v]] }).scale(1, 1, 1), m)
}
export { CELL }
/** Clear bays of a framed wall between plates, studs, headers and sills, as `studs` in kit/envelope sets them: from x, to x, from y, to y */
export function wallBays(w: number, h: number, ops: Opening[]): [number, number, number, number][] {
  const tw = 0.038, grid: number[] = [], out: [number, number, number, number][] = [], top = h - 2 * tw; for (let q = tw / 2; q < w - tw / 2; q += 0.4064) grid.push(q); grid.push(w - tw / 2)
  const hit = (q: number) => ops.find((p) => q > p[0] - tw && q < p[2] + tw), gaps = (xs: number[], y0: number, y1: number, skip = (_: number) => false) => { const l = [...xs].sort((a, b) => a - b); for (let i = 1; i < l.length; i++) if (l[i] - l[i - 1] - tw > 0.03 && y1 - y0 > 0.08 && !skip((l[i] + l[i - 1]) / 2)) out.push([l[i - 1] + tw / 2, l[i] - tw / 2, y0, y1]) }
  gaps([...grid.filter((q) => !hit(q)), ...ops.flatMap((p) => [p[0] - tw / 2, p[2] + tw / 2])], tw, top, (c) => ops.some((p) => c > p[0] && c < p[2]))
  for (const p of ops) { const xs = [...grid.filter((q) => hit(q) === p && q > p[0] && q < p[2]), p[0] - tw / 2, p[2] + tw / 2]; gaps(xs, p[3] + 0.07 + 1.8 * tw, top); if (p[1] > 0.05) gaps(xs, tw, p[1] - tw) }
  return out
}
