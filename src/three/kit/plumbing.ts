import * as THREE from 'three'
import { at, box, cyl, lathe, merge, metricUV, pipe, softBox, tube, type V3 } from './geo'
import type { Stage } from '../engine/stage'

/**
 * What a plumber leaves on site between the rough-in and the inspection: test gauge and caps, gas cock, supply box for the
 * ice maker, primer and cement, clips along the joists. Wall parts have their origin where the pipe leaves the wall, z into the room.
 */
type Geo = THREE.BufferGeometry
const BRASS = { color: '#b98d46', rough: 0.35, metal: 1 }

/** Water pressure gauge on a brass tee: the lines stay under pressure until the inspector has read it */
export function gauge(s: Stage, r = 0.042): THREE.Group {
  const g = new THREE.Group(), ticks: Geo[] = []
  g.add(s.mesh(merge([at(cyl(0.0115, 0.0115, 0.075, 16), 0, -0.01, 0.035), at(cyl(0.0145, 0.0145, 0.02, 6), 0, 0.03, 0.035), at(cyl(0.0105, 0.0105, 0.06, 16, 'z'), 0, -0.02, 0.012), at(cyl(0.005, 0.005, 0.03, 12, 'x'), 0.025, -0.02, 0.035)]), s.mats.plain(BRASS)))
  const y = 0.042 + r, z = 0.035
  g.add(s.mesh(merge([at(cyl(r, r, 0.024, 40, 'z', 0.002), 0, y, z), at(lathe([[r - 0.004, 0], [r + 0.002, 0], [r + 0.002, 0.006], [r - 0.004, 0.006]], 40), 0, y, z + 0.011, Math.PI / 2)]), s.mats.plain({ color: '#22252a', rough: 0.35, metal: 0.5 })))
  g.add(s.mesh(at(cyl(r - 0.004, r - 0.004, 0.001, 40, 'z'), 0, y, z + 0.0135), s.mats.plain({ color: '#f5f4ef', rough: 0.5 })))
  for (let i = 0; i <= 20; i++) { const a = -2.35 + (4.7 * i) / 20, l = i % 5 ? 0.004 : 0.008, q = r - 0.007 - l / 2; ticks.push(at(box(0.0009, l, 0.0004, { bevel: 0 }), Math.sin(a) * q, y + Math.cos(a) * q, z + 0.0142, 0, 0, -a)) }
  g.add(s.mesh(merge(ticks), s.mats.plain({ color: '#1b1c1e', rough: 0.6 })))
  const a = 0.5; g.add(s.mesh(merge([at(box(0.0022, r * 0.72, 0.0006, { bevel: 0 }), Math.sin(a) * r * 0.28, y + Math.cos(a) * r * 0.28, z + 0.0152, 0, 0, -a), at(cyl(0.004, 0.004, 0.002, 14, 'z'), 0, y, z + 0.0155)]), s.mats.plain({ color: '#c3281f', rough: 0.45 })))
  return g
}

/** Black iron gas stub with a brass cock, yellow lever turned across the pipe (closed) and a cap */
export function gasCock(s: Stage): THREE.Group {
  const g = new THREE.Group()
  g.add(s.mesh(merge([at(cyl(0.0135, 0.0135, 0.1, 18, 'z'), 0, 0, 0.03), at(cyl(0.0175, 0.0175, 0.022, 18, 'z', 0.002), 0, 0, 0.068), at(cyl(0.0175, 0.0165, 0.03, 18, 'z', 0.003), 0, 0, 0.158)]), s.mats.plain({ color: '#26282a', rough: 0.55, metal: 0.6 })))
  g.add(s.mesh(merge([at(cyl(0.0185, 0.0185, 0.03, 8, 'z'), 0, 0, 0.094), at(softBox(0.038, 0.038, 0.034, 0.01), 0, 0, 0.115), at(cyl(0.0175, 0.0175, 0.02, 8, 'z'), 0, 0, 0.138), at(cyl(0.007, 0.007, 0.022, 12), 0, 0.028, 0.115)]), s.mats.plain(BRASS)))
  g.add(s.mesh(merge([at(softBox(0.082, 0.007, 0.018, 0.003), 0.026, 0.042, 0.115)]), s.mats.plain({ color: '#e2b412', rough: 0.42 }))); return g
}

/** Air admittance valve in its wall box: lets air into the sink drain where a window leaves no way up for a vent. Origin on top of the riser. */
export function airValve(s: Stage): THREE.Group {
  const g = new THREE.Group(), w = 0.112, y0 = -0.018, h = 0.13, d = 0.078, slots = Array.from({ length: 12 }, (_, i) => at(box(0.004, 0.014, 0.003), Math.cos(i * 0.5236) * 0.0268, 0.046, Math.sin(i * 0.5236) * 0.0268, 0, -i * 0.5236))
  g.add(s.mesh(merge([at(cyl(0.027, 0.0245, 0.034, 28, 'y', 0.002), 0, 0.017, 0), at(cyl(0.024, 0.024, 0.026, 28), 0, 0.044, 0), at(cyl(0.031, 0.029, 0.018, 28, 'y', 0.005), 0, 0.064, 0)]), s.mats.plain({ color: '#f0efe9', rough: 0.35 })), s.mesh(merge(slots), s.mats.plain({ color: '#2a2b2d', rough: 0.7 })))
  g.add(s.mesh(merge([at(box(w, h, 0.002, { bevel: 0 }), 0, y0 + h / 2, -0.031), ...[-1, 1].flatMap((q) => [at(box(0.003, h, d, { bevel: 0 }), (q * w) / 2, y0 + h / 2, d / 2 - 0.031), at(box(w, 0.003, d, { bevel: 0 }), 0, y0 + h / 2 + (q * h) / 2, d / 2 - 0.031)])]), s.mats.plain({ color: '#dfe2e4', rough: 0.45 }))); return g
}
/** Louvred plate over that box once the wall is painted */
export const airGrille = (s: Stage): THREE.Mesh => s.mesh(merge([box(0.128, 0.15, 0.003, { bevel: 0.001 }), ...Array.from({ length: 7 }, (_, i) => at(box(0.092, 0.008, 0.005, { bevel: 0.001 }), 0, -0.048 + i * 0.016, 0.003, 0.5))]), s.mats.plain({ color: '#ecebe5', rough: 0.4 }))

/** Shallow plastic box with one small valve, for the fridge */
export function supplyBox(s: Stage): THREE.Group {
  const g = new THREE.Group(), w = 0.15, d = 0.024
  g.add(s.mesh(merge([at(box(w, w, 0.002, { bevel: 0 }), 0, 0, 0.0012), ...[-1, 1].flatMap((q) => [at(box(0.004, w, d, { bevel: 0 }), (q * w) / 2, 0, d / 2), at(box(w + 0.004, 0.004, d, { bevel: 0 }), 0, (q * w) / 2, d / 2)])]), s.mats.plain({ color: '#e9e8e2', rough: 0.4 })))
  g.add(s.mesh(merge([at(cyl(0.008, 0.008, 0.06, 14), 0, -0.043, 0.013), at(cyl(0.011, 0.011, 0.026, 14, 'z', 0.002), 0, -0.012, 0.016)]), s.mats.plain(BRASS)), s.mesh(at(softBox(0.036, 0.01, 0.014, 0.003), 0, -0.012, 0.034), s.mats.plain({ color: '#2a63b5', rough: 0.45 }))); return g
}

/** Plastic half clips that hold water pipe to the side of a joist or stud */
export const clips = (pts: V3[], turn = 0): Geo => merge(pts.flatMap(([x, y, z]) => [at(box(0.022, 0.026, 0.012, { bevel: 0.002 }), x, y, z, 0, turn), at(cyl(0.0035, 0.0035, 0.004, 10, turn ? 'z' : 'x'), x + (turn ? 0 : 0.012), y + 0.009, z)]))
/** Dark ring around a pipe where it passes a hole bored through a joist. Axis along x. */
export const boreRing = (r: number, x: number, y: number, z: number, t = 0.019): Geo => merge([-1, 1].map((q) => at(cyl(r, r, 0.0006, 28, 'x'), x + q * (t + 0.0002), y, z)))

/** Purple primer and cement for PVC: two small cans with daubers in their lids, one of them open */
export function glueCans(s: Stage): THREE.Group {
  const g = new THREE.Group(), can = lathe([[0, 0], [0.036, 0], [0.0365, 0.003], [0.036, 0.086], [0.03, 0.094], [0.018, 0.096], [0.018, 0.104], [0, 0.104]], 28), lid = at(lathe([[0, 0], [0.0205, 0], [0.0205, 0.014], [0, 0.016]], 24), 0, 0.1, 0)
  g.add(s.mesh(can, s.mats.plain({ color: '#5a3a86', rough: 0.35 })), s.mesh(at(can.clone(), 0.095, 0, 0.02), s.mats.plain({ color: '#d9d6cc', rough: 0.35 })), s.mesh(merge([lid, at(lid.clone(), 0.17, -0.099, 0.05)]), s.mats.plain({ color: '#1e1f22', rough: 0.5 })))
  g.add(s.mesh(merge([at(cyl(0.002, 0.002, 0.07, 8, 'x'), 0.21, 0.012, 0.05), at(cyl(0.007, 0.007, 0.02, 12, 'x'), 0.25, 0.012, 0.05)]), s.mats.plain({ color: '#b9b2a2', rough: 0.7 }))); return g
}

/** Circular saw standing on its shoe, with its cord */
export function circularSaw(s: Stage): THREE.Group {
  const g = new THREE.Group(), guard = new THREE.CylinderGeometry(0.099, 0.099, 0.045, 40, 1, false, 0, Math.PI).rotateX(Math.PI / 2) as Geo
  g.add(s.mesh(merge([at(metricUV(guard), 0, 0.055, 0, 0, 0, Math.PI / 2), at(softBox(0.12, 0.09, 0.11, 0.025), -0.02, 0.1, -0.075)]), s.mats.plain({ color: '#b3271f', rough: 0.4 })))
  g.add(s.mesh(merge([at(softBox(0.17, 0.035, 0.036, 0.014), -0.12, 0.165, -0.03, 0, 0, 0.35), at(softBox(0.035, 0.09, 0.034, 0.012), -0.18, 0.1, -0.03, 0, 0, 0.2), at(softBox(0.09, 0.03, 0.03, 0.01), 0.07, 0.155, -0.02, 0, 0, -0.5), at(cyl(0.045, 0.045, 0.05, 26, 'z', 0.006), -0.02, 0.1, -0.15)]), s.mats.plain({ color: '#1d1f22', rough: 0.55 })))
  g.add(s.mesh(merge([at(box(0.3, 0.003, 0.14), 0, 0.0015, -0.03), at(cyl(0.092, 0.092, 0.002, 40, 'z'), 0, 0.055, 0.004)]), s.mats.surface('brushed', { color: '#b9bcbe' })))
  g.add(s.mesh(tube([[-0.2, 0.09, -0.03], [-0.34, 0.03, -0.02], [-0.5, 0.006, 0.12], [-0.75, 0.006, 0.05], [-0.95, 0.006, 0.3], [-1.3, 0.006, 0.22], [-1.45, 0.006, 0.8], [-1.2, 0.006, 1.7], [-0.9, 0.006, 2.8]], 0.0042, { radial: 8 }), s.mats.plain({ color: '#d8622a', rough: 0.6 }))); return g
}

/** Long-handled floor scraper lying down, blade toward +x */
export function scraper(s: Stage): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(at(cyl(0.014, 0.014, 1.25, 16, 'x'), -0.66, 0.0155, 0), s.mats.surface('pine', { color: '#d9b98a' })), s.mesh(merge([at(box(0.07, 0.002, 0.2, { bevel: 0 }), 0.045, 0.004, 0, 0, 0, -0.06), at(cyl(0.018, 0.016, 0.12, 14, 'x'), -0.03, 0.014, 0)]), s.mats.surface('brushed', { color: '#a9adb0' }))); return g
}

/** Trap and supplies under a sink. Origin: the drain stub on the wall; the basin outlet is `out` in front of it and `up` above. */
export function sinkHookup(s: Stage, o: { out: number; up: number; hoses: [number, number][] }): THREE.Group {
  const g = new THREE.Group(), r = 0.0195, low = -0.09, t = 0.09, white = s.mats.plain({ color: '#efeee9', rough: 0.32 }), nuts = [[o.out, 0.04], [t, low + 0.07], [o.out, low + 0.05]].map(([z, y]) => at(cyl(0.027, 0.027, 0.022, 10, 'y', 0.002), 0, y, z))
  g.add(s.mesh(merge([pipe([[0, o.up, o.out], [0, low, o.out], [0, low, t], [0, 0, t], [0, 0, 0]], r, 0.034, 22), ...nuts, at(cyl(0.027, 0.027, 0.02, 10, 'z', 0.002), 0, 0, 0.03)]), white))
  g.add(s.mesh(at(cyl(0.045, 0.045, 0.012, 30, 'y', 0.002), 0, o.up - 0.004, o.out), s.mats.plain({ color: '#c9cbcc', rough: 0.2, metal: 1 })))
  g.add(s.mesh(merge(o.hoses.map(([x, y], i) => tube([[x, y, 0.07], [x, y + 0.06, 0.08], [x * 1.5, y + 0.14, 0.12], [x * 0.7, o.up + 0.06, 0.07 + 0.01 * i], [x * 0.25, o.up + 0.2, 0.05]], 0.0058, { radial: 10, seg: 44 }))), s.mats.surface('brushed', { color: '#b4b8ba', rough: 1.4, scale: 0.05 }))); return g
}
