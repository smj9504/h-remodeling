import * as THREE from 'three'
import type { FieldItem, PartTiming, Stage } from '../engine/stage'
import { at, box, merge, rng, tube, type V3 } from './geo'

/** What years without a broom leave in a cellar: webs heavy with dust, and grit, leaves and lint that gather along the walls and round whatever stands there. */

type P2 = [number, number]
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** One thread, hanging a little, thicker where dust has gathered on it */
function thread(a: V3, b: V3, sag: number, r: number, R: () => number): THREE.BufferGeometry {
  const L = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), n = 5
  const g = tube(Array.from({ length: n }, (_, i): V3 => { const t = i / (n - 1), q = mix(a, b, t); return [q[0] + (R() - 0.5) * 0.012 * L * (i % (n - 1) ? 1 : 0), q[1] - sag * L * 4 * t * (1 - t), q[2] + (R() - 0.5) * 0.012 * L * (i % (n - 1) ? 1 : 0)] }), r, { seg: 10, radial: 3 }), p = g.attributes.position
  // beads of dust: every ring of the thread gets its own thickness
  for (let k = 0; k < p.count; k += 4) { const s = 0.5 + 1.9 * R() ** 3; let x = 0, y = 0, z = 0; for (let j = 0; j < 3; j++) { x += p.getX(k + j) / 3; y += p.getY(k + j) / 3; z += p.getZ(k + j) / 3 } for (let j = 0; j < 4 && k + j < p.count; j++) p.setXYZ(k + j, x + (p.getX(k + j) - x) * s, y + (p.getY(k + j) - y) * s, z + (p.getZ(k + j) - z) * s) }
  return g
}
/** An old web in a corner: `o` is the corner, `a` and `b` the ends of the two edges it is hung between; `c` gives it depth */
export function web(o: V3, a: V3, b: V3, seed: number, n = 26, r = 0.00055): THREE.BufferGeometry {
  const R = rng(seed), out: THREE.BufferGeometry[] = [], ends: [V3, V3][] = []
  for (let i = 0; i < n; i++) { const t = 0.12 + 0.88 * R() ** 0.8, u = Math.min(1, Math.max(0.08, t + (R() - 0.5) * 0.5)), p = mix(o, a, t), q = mix(o, b, u); ends.push([p, q]); out.push(thread(p, q, 0.05 + 0.13 * R(), r * (0.6 + 1.1 * R()), R)) }
  for (let i = 0; i < n * 0.8; i++) { const p = ends[Math.floor(R() * n)], q = ends[Math.floor(R() * n)], t = 0.15 + 0.7 * R(), e = mix(p[0], p[1], t), f = mix(q[0], q[1], t + (R() - 0.5) * 0.25); e[1] -= 0.03 * R(); f[1] -= 0.03 * R(); if (Math.hypot(e[0] - f[0], e[1] - f[1], e[2] - f[2]) > 0.02) out.push(thread(e, f, 0.08 * R(), r * 0.7, R)) }
  // torn ends hang straight down
  for (let i = 0; i < 4; i++) { const p = ends[Math.floor(R() * n)], e = mix(p[0], p[1], 0.3 + 0.4 * R()); out.push(thread(e, [e[0] + 0.01 * R(), e[1] - 0.04 - 0.12 * R(), e[2] + 0.01 * R()], 0, r * 1.3, R)) }
  return merge(out)
}
/** Single strands from one thing to the next, the kind a face walks into */
export const strands = (list: [V3, V3, number?][], seed: number, r = 0.0007) => { const R = rng(seed); return merge(list.flatMap(([a, b, sag = 0.06]) => Array.from({ length: 1 + Math.floor(R() * 3) }, () => thread(a.map((v) => v + (R() - 0.5) * 0.03) as V3, b.map((v) => v + (R() - 0.5) * 0.05) as V3, sag * (0.6 + R()), r * (0.6 + 0.9 * R()), R)))) }
export const dustyWeb = (stage: Stage) => stage.mats.plain({ color: '#8d867a', rough: 1 })

/** Loose dirt on a floor. `walls`: runs [x0, z0, x1, z1] with the side it lies on; `things`: round spots [x, z, radius] something stands on; `spill`: [x, z, spread, how much, kind] */
export function floorDirt(stage: Stage, o: { room: [number, number, number, number]; walls: [number, number, number, number, number, number][]; things: [number, number, number][]; spill?: [number, number, number, number, 'grit' | 'saw' | 'leaf'][]; free?: (x: number, z: number) => boolean; seed?: number }, t: PartTiming): THREE.Group {
  const R = rng(o.seed ?? 5), g = new THREE.Group(), grit: FieldItem[] = [], crumbs: FieldItem[] = [], leaves: FieldItem[] = [], shav: FieldItem[] = [], lint: FieldItem[] = [], ok = (x: number, z: number) => x > o.room[0] && x < o.room[2] && z > o.room[1] && z < o.room[3] && (!o.free || o.free(x, z)), exp = (k: number) => -Math.log(1 - R() * 0.999) * k
  const TONE = ['#8c8479', '#6d655b', '#a59d90', '#574d42', '#c3bcae', '#75593f', '#4a433b'], spin = (): V3 => [R() * 6.3, R() * 6.3, R() * 6.3], one = (x: number, z: number, big: number) => {
    if (!ok(x, z)) return; const s = big * (0.16 + 0.84 * R() ** 4); (s > 0.0042 ? crumbs : grit).push({ p: [x, s * 0.3, z], r: spin(), s: [s, s * (0.5 + 0.5 * R()), s * (0.6 + 0.5 * R())], color: TONE[Math.floor(R() * 7)] })
  }
  for (const [x0, z0, x1, z1, nx, nz] of o.walls) {
    const L = Math.hypot(x1 - x0, z1 - z0); let along = R()
    // thicker here, nearly none there: drafts and feet decide
    for (let i = 0; i < L * 190; i++) { along += (R() - 0.5) * 0.06; if (R() < 0.012) along = R(); const q = ((along % 1) + 1) % 1, d = 0.004 + exp(0.055); one(x0 + (x1 - x0) * q + nx * d, z0 + (z1 - z0) * q + nz * d, 0.0095) }
    for (let i = 0; i < L * 2.2; i++) { const q = R(), d = 0.02 + exp(0.05), x = x0 + (x1 - x0) * q + nx * d, z = z0 + (z1 - z0) * q + nz * d; if (ok(x, z)) lint.push({ p: [x, 0.004, z], r: [0, R() * 6.3, 0], s: 0.7 + 1.6 * R(), color: ['#7d766c', '#968f84', '#645d54'][i % 3] }) }
  }
  for (const [x, z, r] of o.things) for (let i = 0; i < 26 + r * 130; i++) { const a = R() * 6.283, d = r + exp(0.05) - 0.02; one(x + d * Math.cos(a), z + d * Math.sin(a), 0.007) }
  for (let i = 0; i < 1900; i++) one(o.room[0] + (o.room[2] - o.room[0]) * R(), o.room[1] + (o.room[3] - o.room[1]) * R(), 0.0075)
  for (const [x, z, w, n, kind] of o.spill ?? []) for (let i = 0; i < n; i++) {
    const a = R() * 6.283, d = w * R() ** 0.8, X = x + d * Math.cos(a), Z = z + d * Math.sin(a) * 0.7; if (!ok(X, Z)) continue
    if (kind === 'grit') one(X, Z, 0.013); else if (kind === 'saw') shav.push({ p: [X, 0.002 + 0.004 * R(), Z], r: [R() - 0.5, R() * 6.3, R() - 0.5], s: 0.4 + R(), color: ['#c9a87a', '#b08c5e', '#d9bf97'][i % 3] }); else leaves.push({ p: [X, 0.004 + 0.012 * R(), Z], r: [(R() - 0.5) * 0.7, R() * 6.3, (R() - 0.5) * 0.7], s: 0.55 + 0.8 * R(), color: ['#7a5636', '#5d4229', '#96703f', '#8a5a33', '#4e3a28'][Math.floor(R() * 5)] })
  }
  const stone = new THREE.IcosahedronGeometry(1, 0), p = stone.attributes.position; for (let i = 0; i < p.count; i++) { const h = 1 + 0.35 * Math.sin(p.getX(i) * 7.1 + p.getY(i) * 5.3 + p.getZ(i) * 9.7); p.setXYZ(i, p.getX(i) * h, p.getY(i) * h, p.getZ(i) * h) } stone.computeVertexNormals()
  const soil = stage.mats.surface('soil', { rough: 1, normal: 0.4, scale: 0.2, cA: '#ffffff', cB: '#c9c5bf' }), put = (geo: THREE.BufferGeometry, m: ReturnType<Stage['mats']['plain']>, l: FieldItem[], shadow: boolean) => { if (l.length) stage.field(geo, m, l.map((q) => ({ ...q, ...t })), { castShadow: shadow }, g) }
  put(stone, soil, crumbs, true); put(stone, soil, grit, false)
  // a dry leaf, rolled up along its middle with a wavy edge and a stem
  const lf = new THREE.PlaneGeometry(0.062, 0.042, 8, 6), q = lf.attributes.position; for (let i = 0; i < q.count; i++) { const u = q.getX(i) / 0.031, v = q.getY(i) / 0.021, w = Math.max(0, 1 - u * u) ** 0.7 * (0.8 + 0.3 * Math.sin(u * 9)); q.setXYZ(i, q.getX(i), v * w * 0.019 * (1 - 0.25 * Math.abs(v)), 0.013 * v * v + 0.008 * u * u + 0.002 * Math.sin(u * 8 + v * 5)) } lf.rotateX(-Math.PI / 2); lf.computeVertexNormals()
  put(merge([lf, at(tube([[0.03, 0.002, 0], [0.043, 0.006, 0.002], [0.056, 0.004, 0.006]], 0.0007, { seg: 5, radial: 4 }), 0, 0, 0)]), stage.mats.surface('kraft', { side: THREE.DoubleSide, color: '#ffffff' }), leaves, true)
  put(tube(Array.from({ length: 9 }, (_, i): V3 => [0.004 * Math.cos(i * 0.9), 0.0016 * i - 0.006, 0.004 * Math.sin(i * 0.9)]), 0.0011, { seg: 16, radial: 3 }), stage.mats.surface('pine', { color: '#ffffff' }), shav, false)
  // balls of lint: a few loops of fluff
  put(merge(Array.from({ length: 7 }, (_, k) => tube(Array.from({ length: 7 }, (): V3 => [(R() - 0.5) * 0.034, 0.012 * R(), (R() - 0.5) * 0.026]), 0.0009 + 0.0004 * (k % 3), { seg: 18, radial: 3 }))), stage.mats.plain({ color: '#ffffff', rough: 1 }), lint, false)
  stage.add(g); return g
}
