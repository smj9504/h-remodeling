import * as THREE from 'three'
import { at, box, cyl, lathe, merge, metricUV, pipe, plane, rng, softBox, tube, type V3 } from './geo'
import type { FieldItem, Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { scan } from './scans'
import { Parts } from './furniture'
import { field2 } from './basement'
import { dwv, letters } from './cellar'
import * as gear from './paintgear'

/** Tools and materials that dress the in-progress phases. All origins at floor level. No brand marks. */
const M = (s: Stage) => s.mats

export function ladder(s: Stage, h = 1.8): THREE.Group {
  const g = new THREE.Group(), fg = M(s).plain({ color: '#b9582c', rough: 0.5 }), al = M(s).surface('brushed', { color: '#b9bcbd', rough: 1.3 }), n = Math.round(h / 0.3)
  // rails are channels: a web with two lips turned inwards
  const channel = () => merge([box(0.006, h, 0.076, { bevel: 0.001 }), at(box(0.026, h, 0.005, { bevel: 0.001 }), 0, 0, 0.0355), at(box(0.026, h, 0.005, { bevel: 0.001 }), 0, 0, -0.0355)])
  // where the outside of a rail stands at a height: front legs carry the steps, back legs the braces; all four end inside the cap
  const X0 = 0.285, X1 = 0.168, F = (y: number) => 0.4 - (0.355 * y) / h, K = (y: number) => -0.42 + (0.365 * y) / h, W = (y: number) => X0 + ((X1 - X0) * y) / h, leanX = Math.atan2(X0 - X1, h), leanF = Math.atan2(0.355, h), leanK = Math.atan2(0.365, h)
  const rail = (side: number, back: boolean) => at(at(channel(), side < 0 ? 0.003 : -0.003, 0, 0), side * W(h / 2), h / 2, (back ? K : F)(h / 2), back ? leanK : -leanF, 0, side * leanX)
  g.add(s.mesh(merge([rail(1, false), rail(-1, false), rail(1, true), rail(-1, true)]), fg))
  const st: THREE.BufferGeometry[] = []
  for (let i = 1; i < n; i++) { // treads: a folded tray with ribs along it, riveted to the rails through a bracket, a brace under the lowest
    const y = i * (h / n), w = 2 * W(y) - 0.014, z = F(y); st.push(at(box(w, 0.0025, 0.083, { bevel: 0 }), 0, y, z), at(box(w, 0.03, 0.0025, { bevel: 0 }), 0, y - 0.015, z + 0.041), at(box(w, 0.03, 0.0025, { bevel: 0 }), 0, y - 0.015, z - 0.041), ...Array.from({ length: 9 }, (_, j) => at(box(w - 0.006, 0.0028, 0.0042, { bevel: 0 }), 0, y + 0.0024, z - 0.034 + j * 0.0085)))
    for (const q of [1, -1]) { st.push(at(box(0.003, 0.055, 0.07, { bevel: 0 }), q * (w / 2 - 0.002), y - 0.026, z)); for (const [dy, dz] of [[-0.012, 0.022], [-0.012, -0.022], [-0.042, 0]]) st.push(at(cyl(0.0052, 0.0044, 0.003, 12, 'x'), q * (W(y) + 0.0035), y + dy, z + dz)) }
    if (i === 1) for (const q of [1, -1]) st.push(pipe([[q * (w / 2 - 0.01), y - 0.13, F(y - 0.13)], [q * 0.09, y - 0.018, z]], 0.006, 0.001))
  }
  for (let i = 1; i < 4; i++) { const y = (i * h) / 4; st.push(at(box(2 * W(y) - 0.012, 0.022, 0.018, { bevel: 0.002 }), 0, y, K(y))) }
  // spreaders, folded open halfway up
  for (const q of [1, -1]) { const y = h * 0.46; st.push(at(box(0.004, 0.019, F(y) - K(y), { bevel: 0 }), q * (W(y) - 0.014), y + 0.012, (F(y) + K(y)) / 2)); st.push(at(cyl(0.009, 0.009, 0.012, 14, 'x'), q * (W(y) - 0.014), y + 0.012, (F(y) + K(y)) / 2)) }
  // warning labels and load rating, half worn off; rubber feet
  const tag = (y: number, l: number, side: number, i: number) => at(at(gear.ladderLabel(l, i), 0, 0, 0, 0, (side * Math.PI) / 2), side * (W(y) + 0.0008), y, F(y), -leanF, 0, side * leanX)
  g.add(s.mesh(merge([tag(1.36 * (h / 1.8), 0.15, 1, 0), tag(1.13 * (h / 1.8), 0.11, 1, 2), tag(1.36 * (h / 1.8), 0.13, -1, 3), tag(0.95 * (h / 1.8), 0.14, -1, 1)]), gear.ladderPrint(s)))
  g.add(s.mesh(merge([1, -1].flatMap((q) => [at(box(0.036, 0.055, 0.088, { bevel: 0.004 }), q * (W(0.025) - 0.012), 0.0275, F(0.025)), at(box(0.036, 0.055, 0.088, { bevel: 0.004 }), q * (W(0.025) - 0.012), 0.0275, K(0.025))])), M(s).plain({ color: '#232323', rough: 0.85 })))
  g.add(s.mesh(merge(st), al), s.mesh(merge([at(box(0.385, 0.052, 0.205, { bevel: 0.009 }), 0, h - 0.004, -0.004), at(box(0.3, 0.012, 0.03, { bevel: 0.004 }), 0, h + 0.026, 0.07), at(box(0.3, 0.012, 0.03, { bevel: 0.004 }), 0, h + 0.026, -0.078), ...[-0.12, 0, 0.12].map((q) => at(cyl(0.021, 0.021, 0.004, 20), q, h + 0.0235, -0.004))]), M(s).plain({ color: '#26282b', rough: 0.62 })))
  return g
}
export function bucket(s: Stage, color = '#e8e6df', o: { lid?: boolean; mud?: string } = {}): THREE.Group {
  const g = new THREE.Group()
  g.add(s.mesh(lathe([[0, 0.004], [0.13, 0.004], [0.133, 0], [0.15, 0.3], [0.158, 0.302], [0.158, 0.325], [0.152, 0.33], [0.152, 0.365], [0.146, 0.365], [0.13, 0.02], [0, 0.02]], 40), M(s).plain({ color, rough: 0.42 })))
  g.add(s.mesh(tube([[-0.162, 0.318, 0], [-0.15, 0.25, 0.075], [-0.09, 0.19, 0.142], [0, 0.168, 0.166], [0.09, 0.19, 0.142], [0.15, 0.25, 0.075], [0.162, 0.318, 0]], 0.003, { seg: 40 }), M(s).surface('brushed', { color: '#b9bcbf' })))
  if (o.lid) g.add(s.mesh(cyl(0.16, 0.16, 0.02, 40, 'y', 0.004), M(s).plain({ color, rough: 0.4 }), [0, 0.37, 0]))
  if (o.mud) {
    const r = rng(9), wet = M(s).surface('plaster', { color: o.mud }), runs = Array.from({ length: 7 }, () => { const a = r() * 6.283, l = 0.03 + 0.11 * r(), g = cyl(0.004 + 0.004 * r(), 0.002, l, 8); g.scale(1, 1, 0.35); return at(g, Math.sin(a) * 0.1515, 0.296 - l / 2, Math.cos(a) * 0.1515, 0, a) })
    for (let i = 0; i < 5; i++) { const a = r() * 6.283, g = new THREE.IcosahedronGeometry(1, 2) as THREE.BufferGeometry; g.scale(0.014 + 0.016 * r(), 0.007 + 0.005 * r(), 0.006); runs.push(at(metricUV(g), Math.sin(a) * 0.156, 0.352 + 0.008 * r(), Math.cos(a) * 0.156, 0, a)) }
    g.add(s.mesh(cyl(0.143, 0.143, 0.01, 32), wet, [0, 0.29, 0]), s.mesh(merge(runs), wet))
  }
  return g
}
export function sawhorses(s: Stage, span = 1.7, top: 'plywood' | 'lumber' | null = 'plywood', o: { /** Gypsum dust and dried mud on the bench, 0 to 1 */ dust?: number; mud?: number } = {}): THREE.Group {
  const g = new THREE.Group(), w = M(s).surface('pine'), H = 0.78
  for (const x of [-span / 2, span / 2]) { const h = gear.horse(s, H, x < 0 ? 1 : 2); h.position.x = x; h.rotation.y = x < 0 ? 0.03 : Math.PI - 0.02; g.add(h) }
  if (top === 'plywood') { const b = gear.benchTop(s, span + 0.6, 1.0, o); b.position.y = H; g.add(b) }
  if (top === 'lumber') for (let i = 0; i < 4; i++) g.add(s.mesh(box(span + 0.7, 0.038, 0.089), w, [0.05 * i, H + 0.019, -0.25 + i * 0.13]))
  return g
}
/** Twin work light on a tripod: ribbed aluminium backs, a frame round the glass, brackets with wing knobs, rubber feet */
export function workLight(s: Stage, h = 1.5, on = 1): THREE.Group {
  const g = new THREE.Group(), y = M(s).plain({ color: '#c08f2c', rough: 0.6 }), k = M(s).plain({ color: '#1c1d1f', rough: 0.5 }), foot = [0, 1, 2].map((i) => { const a = (i * 2 * Math.PI) / 3; return [Math.cos(a), Math.sin(a)] })
  g.add(s.mesh(merge([...foot.flatMap(([c, d]) => [tube([[0, 0.55, 0], [c * 0.42, 0.012, d * 0.42]], 0.009, { straight: true, seg: 2, radial: 12 }), tube([[c * 0.012, 0.3, d * 0.012], [c * 0.21, 0.285, d * 0.21]], 0.0045, { straight: true, seg: 1 }), at(cyl(0.014, 0.018, 0.03, 14), c * 0.42, 0.015, d * 0.42)]), at(cyl(0.024, 0.024, 0.06, 18, 'y', 0.003), 0, 0.55, 0), at(cyl(0.02, 0.02, 0.05, 18, 'y', 0.003), 0, 0.3, 0), at(cyl(0.0135, 0.0135, h - 0.62, 14), 0, 0.31 + (h - 0.62) / 2, 0), at(cyl(0.0185, 0.0185, 0.05, 16, 'y', 0.003), 0, h - 0.36, 0), at(cyl(0.007, 0.007, 0.05, 10, 'x'), 0.03, h - 0.36, 0), at(cyl(0.0105, 0.0105, 0.36, 14), 0, h - 0.25, 0), at(box(0.62, 0.022, 0.026, { bevel: 0.002 }), 0, h - 0.13, -0.02)]), k))
  for (const x of [-0.17, 0.17]) {
    const head = new THREE.Group(); head.position.set(x, h, 0); head.rotation.x = 0.25; head.rotation.y = x * 0.5
    head.add(s.mesh(merge([at(softBox(0.25, 0.19, 0.045, 0.012), 0, 0, -0.012), ...Array.from({ length: 9 }, (_, i) => at(box(0.005, 0.165, 0.035, { bevel: 0.001 }), -0.1 + i * 0.025, 0, -0.048))]), y))
    head.add(s.mesh(merge([...[-1, 1].flatMap((q) => [at(box(0.262, 0.014, 0.03, { bevel: 0.002 }), 0, q * 0.096, 0.02), at(box(0.014, 0.2, 0.03, { bevel: 0.002 }), q * 0.124, 0, 0.02), at(box(0.006, 0.12, 0.018, { bevel: 0.001 }), q * 0.136, -0.055, -0.01), at(cyl(0.016, 0.016, 0.022, 12, 'x', 0.002), q * 0.15, 0, -0.01)]), at(box(0.278, 0.006, 0.018, { bevel: 0.001 }), 0, -0.114, -0.01)]), k))
    const l = s.mesh(plane(0.232, 0.176), M(s).plain({ color: '#fff', emissive: '#fff3dd', emissiveIntensity: 22 * on }), [0, 0, 0.0135]); l.castShadow = false; head.add(l); g.add(head)
  }
  return g
}
export function drywallStack(s: Stage, n = 8, len = 2.44): THREE.Group { const g = new THREE.Group(), r = rng(4), p = Array.from({ length: n }, (_, i) => at(box(len, 0.0125, 1.22, { bevel: 0.0008 }), (r() - 0.5) * 0.02, 0.05 + i * 0.013, (r() - 0.5) * 0.016)); g.add(s.mesh(merge(p), M(s).surface('drywallRaw', { scale: 6 })), s.mesh(merge([-0.95, 0, 0.95].map((x, i) => at(box(0.0889, 0.0437, 1.16, { grain: 'z', uv: [i * 0.7, i * 0.3] }), x, 0.02185, 0))), M(s).surface('pine'))); return g }
export function lumberStack(s: Stage, rows = 4, cols = 6, len = 2.44): THREE.Mesh { const r = rng(5), p: THREE.BufferGeometry[] = []; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) p.push(at(box(len, 0.0375, 0.088, { bevel: 0.002, uv: [r() * 2, r() * 0.5] }), (r() - 0.5) * 0.09, 0.02 + y * 0.039, (x - cols / 2) * 0.091, 0, (r() - 0.5) * 0.008)); return s.mesh(merge(p), M(s).surface('pine')) }
/** Protective kraft paper taped to the floor with blue painter's tape, torn off and laid piece by piece. */
export function floorPaper(s: Stage, w: number, d: number): THREE.Group {
  const g = new THREE.Group(), n = Math.max(1, Math.round(w / 0.9)), blue = M(s).plain({ color: '#2f6fc4', rough: 0.75 }), r = rng(7)
  const line = (L: number) => { const p: THREE.BufferGeometry[] = []; let t = -L / 2, k = 0; while (t < L / 2 - 0.02) { const l = Math.min(0.45 + r() * 1.1, L / 2 - t); p.push(at(box(0.048, 0.0008, l + 0.03, { bevel: 0 }), (r() - 0.5) * 0.014, 0.0004 * (k++ % 2), t + l / 2, 0, (r() - 0.5) * 0.02)); t += l } return merge(p) }
  for (let i = 0; i < n; i++) { const p = s.mesh(box(w / n + 0.03, 0.0012, d, { bevel: 0, grain: 'z' }), M(s).surface('kraft'), [-w / 2 + ((i + 0.5) * w) / n, 0.002 + (i % 2) * 0.0008, (r() - 0.5) * 0.02]); p.rotation.y = (r() - 0.5) * 0.012; g.add(p) }
  for (let i = 0; i <= n; i++) g.add(s.mesh(line(d + 0.02), blue, [-w / 2 + (i * w) / n, 0.0042, 0]))
  for (const z of [-d / 2, d / 2]) { const e = s.mesh(line(w + 0.03), blue, [0, 0.0052, z]); e.rotation.y = Math.PI / 2; g.add(e) }
  return g
}
export function tapeStrip(s: Stage, len = 0.18, w = 0.048): THREE.Mesh { return s.mesh(box(len, w, 0.0006, { bevel: 0 }), M(s).plain({ color: '#2f6fc4', rough: 0.75 })) }
/** Cordless drill standing on its battery, bit toward +x */
export function drill(s: Stage): THREE.Group {
  const real = scan(s, 'drill-cordless'); if (real) { const g = new THREE.Group(); real.position.x = 0.036; g.add(real); return g }
  const g = new THREE.Group(), k = M(s).plain({ color: '#24262a', rough: 0.55 }), c = M(s).plain({ color: '#2b3f3c', rough: 0.6 })
  g.add(s.mesh(merge([at(cyl(0.032, 0.034, 0.15, 24, 'x', 0.006), 0, 0.2, 0), at(softBox(0.045, 0.13, 0.04, 0.012), -0.03, 0.11, 0, 0, 0, 0.12)]), c))
  g.add(s.mesh(merge([at(softBox(0.12, 0.055, 0.075, 0.01), -0.035, 0.03, 0), at(cyl(0.012, 0.024, 0.05, 20, 'x'), 0.1, 0.2, 0), at(cyl(0.003, 0.003, 0.08, 8, 'x'), 0.16, 0.2, 0)]), k))
  return g
}
/** Bag of hand tools: open at the top, stiff canvas sides with pockets, steel handle */
export function toolBag(stage: Stage): THREE.Group {
  const m = stage.mats, g = new THREE.Group(), P = (color: string, rough = 0.5, metal = 0) => m.plain({ color, rough, metal }), add = (mat: LitMaterial, ...l: THREE.BufferGeometry[]) => g.add(stage.mesh(merge(l), mat)), W = 0.42, H = 0.235, D = 0.21
  add(P('#4c4a40', 0.95), ...[-1, 1].flatMap((s) => [at(box(W, H, 0.009, { bevel: 0.003 }), 0, H / 2 + 0.01, s * D / 2, s * 0.05), at(box(0.009, H, D, { bevel: 0.003 }), s * W / 2, H / 2 + 0.01, 0, 0, 0, -s * 0.05)]))
  add(P('#3a3932', 0.95), ...[-0.15, -0.052, 0.045, 0.146].flatMap((x, i) => [-1, 1].map((s) => at(softBox(0.088, 0.115 + 0.02 * (i % 2), 0.026, 0.008), x, 0.082, s * (D / 2 + 0.008), s * 0.05))), at(softBox(0.026, 0.12, 0.13, 0.008), W / 2 + 0.008, 0.085, 0), at(box(W - 0.02, 0.006, D - 0.02, { bevel: 0 }), 0, 0.15, 0))
  add(P('#191a1b', 0.8), at(box(W + 0.012, 0.022, D + 0.012, { bevel: 0.005 }), 0, 0.011, 0), ...[-1, 1].flatMap((s) => [at(box(W + 0.02, 0.022, 0.013, { bevel: 0.003 }), 0, H + 0.002, s * (D / 2 + 0.006)), at(box(0.013, 0.022, D + 0.02, { bevel: 0.003 }), s * (W / 2 + 0.006), H + 0.002, 0)]), at(cyl(0.016, 0.016, 0.13, 16, 'x', 0.004), 0, 0.375, 0))
  add(P('#8f9294', 0.4, 0.9), pipe([[-W / 2, 0.16, 0], [-W / 2 + 0.01, 0.375, 0], [W / 2 - 0.01, 0.375, 0], [W / 2, 0.16, 0]], 0.0065, 0.05))
  // hammer, pry bar end, screwdrivers, pliers, tape on its clip, short level
  add(m.surface('pine', { color: '#d9b98a' }), at(cyl(0.012, 0.015, 0.2, 14), -0.12, 0.24, 0.035, 0.12, 0, 0.2)); add(P('#55585a', 0.4, 0.9), at(cyl(0.013, 0.013, 0.05, 14, 'x', 0.003), -0.165, 0.335, 0.046, 0.12, 0, 0.2), at(box(0.055, 0.02, 0.014, { bevel: 0.004 }), -0.11, 0.35, 0.046, 0.12, 0, 0.42), at(box(0.026, 0.13, 0.007, { bevel: 0.002 }), 0.16, 0.245, 0.03, 0.1, 0, -0.14))
  add(P('#c9a227', 0.35), at(cyl(0.012, 0.014, 0.085, 10, 'y', 0.004), -0.048, 0.19, D / 2 + 0.01, 0.05), at(softBox(0.07, 0.066, 0.034, 0.012), 0.146, 0.205, D / 2 + 0.034)); add(P('#1d1e20', 0.45), at(cyl(0.011, 0.012, 0.1, 10, 'y', 0.004), 0.03, 0.205, -D / 2 - 0.008, -0.08), at(cyl(0.0085, 0.0085, 0.09, 10), -0.15, 0.185, -D / 2 - 0.006, -0.05), at(box(0.05, 0.05, 0.002, { bevel: 0 }), 0.146, 0.205, D / 2 + 0.052))
  add(P('#a5301f', 0.5), ...[-1, 1].map((s) => tube([[0.052 + s * 0.006, 0.12, D / 2 + 0.012], [0.052 + s * 0.022, 0.17, D / 2 + 0.014], [0.052 + s * 0.016, 0.225, D / 2 + 0.012]], 0.0062, { radial: 8, seg: 10 }))); add(P('#c7b23c', 0.5), at(box(0.23, 0.044, 0.02, { bevel: 0.003 }), 0.05, 0.235, -0.04, 0, 0, 0.5))
  return g
}
export function broom(s: Stage): THREE.Group { const g = new THREE.Group(); g.add(s.mesh(at(cyl(0.012, 0.012, 1.3, 12), 0, 0.82, 0), M(s).surface('pine')), s.mesh(box(0.36, 0.05, 0.06, { bevel: 0.01 }), M(s).plain({ color: '#333', rough: 0.7 }), [0, 0.15, 0]), s.mesh(box(0.35, 0.13, 0.05, { bevel: 0.004, grain: 'y' }), M(s).surface('kraft', { color: '#8c6f45' }), [0, 0.065, 0])); return g }
export function trashBag(s: Stage, seed = 1): THREE.Mesh {
  const g = new THREE.IcosahedronGeometry(0.3, 12), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = v.clone().normalize(), a = Math.atan2(n.z, n.x); let r = 0.3 * (1 + 0.07 * Math.sin(a * 3 + seed + n.y * 3) + 0.035 * Math.abs(Math.sin(a * 6 + seed * 2 + n.y * 2.5)) + 0.02 * Math.sin(a * 13 + n.y * 7)); if (n.y > 0.75) r *= 1 - (n.y - 0.75) * 2.2; v.copy(n).multiplyScalar(r); v.y = Math.max(-0.2, v.y * 1.1) + 0.2 + Math.max(0, n.y - 0.93) * 2; p.setXYZ(i, v.x, v.y, v.z) }
  g.computeVertexNormals(); return s.mesh(metricUV(g), M(s).plain({ color: '#0e0f10', rough: 0.28 }))
}
/** Pile of broken drywall, lath and splinters. */
export function debris(s: Stage, radius = 0.8, n = 60, seed = 3, kinds: ('drywall' | 'wood' | 'tile')[] = ['drywall', 'wood']): THREE.Group {
  const g = new THREE.Group(), r = rng(seed)
  kinds.forEach((k, q) => {
    const m = k === 'wood' ? M(s).surface('pine', { color: '#cbb79a' }) : k === 'tile' ? M(s).surface('tileOld') : M(s).surface('drywallRaw'), geo = k === 'wood' ? box(0.4, 0.02, 0.045) : box(0.24, 0.0125, 0.18, { bevel: 0.002 })
    s.field(geo, m, Array.from({ length: Math.round(n / kinds.length) }, () => { const a = r() * 6.283, d = Math.sqrt(r()) * radius, y = Math.max(0.01, (1 - d / radius) * radius * 0.32 * r()); return { p: [Math.cos(a) * d, y + 0.01, Math.sin(a) * d] as V3, r: [(r() - 0.5) * 0.9, r() * 6.28, (r() - 0.5) * 0.9 + q * 0.1] as V3, s: [0.4 + r() * 0.9, 1, 0.4 + r() * 0.8] as V3 } }), { uvJitter: [1, 1] }, g)
  })
  return g
}
/** Extension cord lying on the floor through the given points. */
export function cord(s: Stage, pts: V3[], color = '#d8622a'): THREE.Mesh { return s.mesh(tube(pts, 0.005, { radial: 8 }), M(s).plain({ color, rough: 0.6 })) }
export function shopVac(s: Stage): THREE.Group {
  const g = new THREE.Group(), k = M(s).plain({ color: '#2a2c2f', rough: 0.5 }); g.add(s.mesh(at(cyl(0.2, 0.195, 0.056, 36, 'y', 0.008), 0, 0.083, 0), k))
  g.add(s.mesh(cyl(0.19, 0.17, 0.32, 36, 'y', 0.02), M(s).surface('brushed', { color: '#c4c7c9' }), [0, 0.27, 0]), s.mesh(lathe([[0, 0.42], [0.2, 0.42], [0.2, 0.47], [0.17, 0.56], [0.09, 0.61], [0, 0.61]], 36), k), s.mesh(pipe([[0.18, 0.36, 0], [0.34, 0.36, 0], [0.42, 0.06, 0.1], [0.72, 0.03, 0.3]], 0.022, 0.08), k))
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.78; g.add(s.mesh(cyl(0.028, 0.028, 0.022, 16, 'z'), k, [Math.cos(a) * 0.18, 0.03, Math.sin(a) * 0.18])) }
  return g
}

// ---- what the framing weeks bring: foam board, batts, the plumber's old and new pipe ----------------

/** Sheets of foam board as they come off the truck, 4 by 8 ft and half an inch thick, the maker's name on the top one. The pile is used up from the top, so what is left keeps its place. Long side along x, origin on the floor in the middle. */
export function foamStack(s: Stage, n: number, face: LitMaterial, ink: LitMaterial, seed = 5): THREE.Group {
  const g = new THREE.Group(), r = rng(seed), t = 0.0129, clean = s.mats.copy(face), top = 0.0132 + (n - 1) * t; clean.name = 'fresh' // straight from the wrapper: no dust of the job on it yet
  const it = Array.from({ length: n }, (_, i): FieldItem => ({ p: [(r() - 0.5) * 0.024, 0.0068 + i * t, (r() - 0.5) * 0.02], r: [0, (r() - 0.5) * 0.007, 0], color: ['#ffffff', '#f2f6f8', '#fafcfa', '#eaf0f3'][Math.floor(r() * 4)] })), [dx, , dz] = it[n - 1].p
  s.field(box(2.4384, 0.0125, 1.2192, { bevel: 0.0008 }), clean, it, { uvJitter: [1, 1] }, g)
  const rows: THREE.BufferGeometry[] = []; for (let v = 0; v < 4; v++) for (let u = 0; u < 2; u++) { const X = dx + 1.2192 - 0.3 - v * 0.61, Z = dz + 0.6096 - 0.09 - u * 0.61 - (v % 2) * 0.08; rows.push(letters('RIGID FOAM R-2.5', 0.0055, (x, y) => [X - y, top + 0.0003, Z - x])) }
  const wet = s.mats.copy(ink); wet.name = 'fresh'; const print = s.mesh(merge(rows), wet); print.castShadow = false; g.add(print); return g
}

/** Batts without paper, cut to their bays: edges tucked in behind the face of the studs, the middle swelling to just short of it. Each: middle x, bottom, top, width. `front`: z of the face of the studs. */
export function battFill(l: [number, number, number, number][], front: number, seed = 1): THREE.BufferGeometry {
  const f = field2(seed + 5), e = field2(seed + 31), pos: number[] = [], uv: number[] = [], idx: number[] = [], nx = 18
  l.forEach(([x, y0, y1, w], k) => {
    const h = y1 - y0, ny = Math.max(8, Math.round(h / 0.026)), o = k * 7.31 + seed, b = pos.length / 3
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = 0.5 - 0.5 * Math.cos((i / nx) * Math.PI), v = j < 2 ? [0, 0.012 / h][j] : j > ny - 2 ? 1 - [0, 0.012 / h][ny - j] : 0.012 / h + ((j - 1) / (ny - 2)) * (1 - 0.024 / h), X = u * w, Y = v * h, d = Math.min(X, w - X), q = Math.min(Y, h - Y), slack = 0.0012 + 0.011 * Math.max(0, e(Y * 5 + o, i < nx / 2 ? 3 : 9, 2) - 0.56)
      const in0 = (1 - Math.exp(-d / 0.013)) * (1 - 0.92 * Math.exp(-q / 0.011)), swell = 1 - (2 * u - 1) ** 4
      pos.push(x - w / 2 + X + (i < nx / 2 ? 1 : -1) * slack * Math.exp(-d / 0.02), y0 + Y, front - 0.0032 - 0.007 * (1 - swell) - 0.027 * (1 - in0) - 0.011 * Math.max(0, f(X * 5 + o, Y * 2.4 + o, 3) - 0.3) - 0.004 * e(X * 30 + o, Y * 24 + o, 2)); uv.push(Y + o * 0.37, X + o * 0.53)
      if (i < nx && j < ny) { const c = b + j * (nx + 1) + i; idx.push(c, c + 1, c + nx + 2, c, c + nx + 2, c + nx + 1) }
    }
  })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g
}

/** Drain sawn out from under the joists and laid on the floor, dull from its years there. `run`: a length of 3-inch pipe with the elbow still on it; `trap`: the trap of a tub with its arm. Origin: middle of the length, along x. */
export function oldDrain(s: Stage, kind: 'run' | 'trap'): THREE.Group {
  const white = s.mats.copy(s.mats.plain({ color: '#d6d0c1', rough: 0.48 })), M = { pvc: white, primer: s.mats.plain({ color: '#75628c', rough: 0.55 }) }, q = new Parts(), r = kind === 'run' ? 0.041 : 0.027, y = r * 1.2, saw = s.mats.plain({ color: '#e9e5da', rough: 0.7 }); white.side = THREE.DoubleSide
  /** Sawn end: the thickness of the wall shows */
  const mouth = (p: V3, ry: number) => q.add(saw, at(lathe([[r + 0.0004, -0.003], [r + 0.0002, 0.0002], [r - 0.0055, 0], [r - 0.0055, -0.02]], 28), ...p, 0, ry, -Math.PI / 2))
  if (kind === 'run') { dwv(q, M, [[-0.78, y - 0.008, 0], [0.62, y, 0], [0.62, y, -0.3]], r); mouth([-0.78, y - 0.008, 0], Math.PI); mouth([0.62, y, -0.3], Math.PI / 2) }
  else { dwv(q, M, [[-0.36, y, 0.29], [-0.36, y, 0], [-0.15, y, 0], [-0.15, y, 0.126], [0.5, y - 0.005, 0.12]], r); mouth([-0.36, y, 0.29], -Math.PI / 2); mouth([0.5, y - 0.005, 0.12], 0) }
  return q.group(s)
}

/** Small carton of deck screws somebody opened and kicked: tuck lid folded back over its edge, side flaps out, a few screws spilled. */
export function screwBox(s: Stage, seed = 6): THREE.Group {
  const g = new THREE.Group(), r = rng(seed), W = 0.15, H = 0.07, D = 0.1, t = 0.0016, kraft = s.mats.plain({ color: '#b48d60', rough: 0.8 }), fold = (l: number, w: number, y: number, z: number, a: number) => at(box(w, t, l, { bevel: 0 }).translate(0, 0, -l / 2), 0, y, z, a)
  const lid = -0.5, ey = H - Math.sin(-lid) * 0.098, ez = -D / 2 - Math.cos(lid) * 0.098
  g.add(s.mesh(merge([at(box(W, 0.002, D, { bevel: 0 }), 0, 0.002, 0), ...[-1, 1].flatMap((q) => [at(box(W, H, t, { bevel: 0 }), 0, H / 2 + 0.001, (q * D) / 2), at(box(t, H, D, { bevel: 0 }), (q * W) / 2, H / 2 + 0.001, 0)]), fold(0.098, W - 0.002, H, -D / 2, lid), fold(0.016, W - 0.016, ey, ez, -1.25), ...[-1, 1].map((q) => at(at(box(0.05, t, D - 0.006, { bevel: 0 }), 0.025), (q * W) / 2, H, 0, 0, q > 0 ? 0 : Math.PI, q > 0 ? -0.75 : 0.45))]), kraft))
  g.add(s.mesh(merge([-1, 1].map((q) => at(box(0.1, 0.045, 0.0006, { bevel: 0 }), 0, 0.036, q * 0.0511))), s.mats.plain({ color: '#e4e1d8', rough: 0.6 })), s.mesh(merge([-1, 1].map((q) => at(box(0.1, 0.012, 0.0004, { bevel: 0 }), 0, 0.05, q * 0.0516))), s.mats.plain({ color: '#2f5a86', rough: 0.6 })))
  s.field(merge([at(cyl(0.0018, 0.0008, 0.05, 6, 'x'), 0, 0, 0), at(cyl(0.004, 0.0018, 0.004, 8, 'x'), -0.026, 0, 0)]), s.mats.plain({ color: '#b99a4a', rough: 0.35, metal: 0.8 }), Array.from({ length: 74 }, (_, i) => { const out = i > 48; return { p: (out ? [0.15 + 0.13 * r(), 0.004, (r() - 0.5) * 0.24] : [(r() - 0.5) * 0.09, 0.02 + 0.03 * r(), (r() - 0.5) * 0.08]) as V3, r: [0, r() * 6.28, out ? 0 : (r() - 0.5) * 0.7] as V3 } }), {}, g)
  return g
}

/** Pint cans of purple primer and clear cement as a plumber leaves them: rolled rims, a paper label round each, runs down the side, one cap off with its dauber lying beside. Origin: between the two. */
export function primerCans(s: Stage, seed = 3): THREE.Group {
  const g = new THREE.Group(), q = new Parts(), r = rng(seed), P = (c: string, rough = 0.5, metal = 0) => s.mats.plain({ color: c, rough, metal }), tin = P('#b9bbba', 0.38, 0.7), black = P('#1d1e20', 0.55), stain = P('#4a2a72', 0.28), R = 0.0345, H = 0.098
  const body = lathe([[0, 0.002], [R - 0.002, 0.002], [R + 0.0012, 0], [R + 0.0016, 0.0022], [R, 0.0045], [R, H - 0.0045], [R + 0.0016, H - 0.002], [R + 0.0012, H], [R - 0.002, H - 0.001], [R - 0.005, H - 0.004], [0.0165, H + 0.003], [0.0165, H + 0.012], [0.014, H + 0.012], [0.014, H - 0.006], [0, H - 0.006]], 56)
  const print = (t: string, u: number, y: number, a0: number, x0: number) => { const w = t.length * 5 * u; return letters(t, u, (x, v) => { const a = a0 + (x - w / 2) / R; return [x0 + Math.sin(a) * (R + 0.0011), y + v, Math.cos(a) * (R + 0.0011)] }) }
  const can = (x: number, z: number, label: string, ink: string, name: string, turn: number) => { q.add(tin, at(body.clone(), x, 0, z)).add(P(label, 0.6), at(new THREE.CylinderGeometry(R + 0.0007, R + 0.0007, 0.072, 56, 1, true), x, 0.05, z)); q.add(P(ink, 0.6), ...[[name, 0.0022, 0.056, 0], ['FOR PVC PIPE', 0.0011, 0.043, 0], ['DANGER FLAMMABLE', 0.0009, 0.02, 0], ['DIRECTIONS', 0.0011, 0.07, 2.2], ['1 PRIME 2 CEMENT', 0.0009, 0.058, 2.2], ['16 FL OZ', 0.0013, 0.03, -1.7]].map(([t, u, y, a]) => at(print(t as string, u as number, y as number, (a as number) + turn, 0), x, 0, z))) }
  can(-0.048, 0, '#5b3b8c', '#f0ecf4', 'PRIMER', 0.5); can(0.047, 0.03, '#e4e2da', '#2f5a86', 'CEMENT', 0.2)
  const cap = lathe([[0, 0.0005], [0.0185, 0.0005], [0.0195, 0.002], [0.0195, 0.0125], [0.018, 0.0145], [0, 0.0145]], 36), knurl = Array.from({ length: 30 }, (_, i) => { const a = (i / 30) * 6.2832; return at(box(0.0012, 0.0095, 0.0012, { bevel: 0 }), Math.cos(a) * 0.0196, 0.007, Math.sin(a) * 0.0196) }), lid = merge([cap, ...knurl])
  q.add(black, at(lid, 0.047, H + 0.0035, 0.03), at(lid.clone(), 0.04, 0.0205, 0.118, Math.PI / 2, 0, 0.5)).add(tin, tube([[0.04, 0.0205, 0.128], [0.043, 0.014, 0.16], [0.049, 0.0075, 0.19]], 0.0016, { radial: 8 })).add(P('#6d4a93', 0.9), at(softBox(0.017, 0.012, 0.024, 0.005), 0.0515, 0.0068, 0.2, 0, 0.25))
  // runs down the primer can from its open neck, and drops on the concrete
  for (const [a, l, w] of [[0.9, 0.05, 0.0032], [1.25, 0.022, 0.0022], [-0.7, 0.03, 0.0026]]) q.add(stain, tube([[-0.048 + Math.sin(a) * 0.017, H + 0.0085, Math.cos(a) * 0.017], [-0.048 + Math.sin(a) * 0.0315, H - 0.0015, Math.cos(a) * 0.0315], [-0.048 + Math.sin(a) * (R + 0.0008), H - 0.008, Math.cos(a) * (R + 0.0008)], [-0.048 + Math.sin(a + 0.05) * (R + 0.0008), H - 0.008 - l, Math.cos(a + 0.05) * (R + 0.0008)]], w * 0.5, { radial: 7 }))
  q.add(stain, ...Array.from({ length: 9 }, (_, i) => { const d = 0.002 + 0.005 * r() ** 2; return at(cyl(d, d, 0.0007, 14, 'y'), (i < 3 ? 0.05 : -0.05) + (r() - 0.5) * 0.12, 0.0006, (i < 3 ? 0.2 : 0.02) + (r() - 0.5) * 0.1) }))
  return q.group(s)
}
