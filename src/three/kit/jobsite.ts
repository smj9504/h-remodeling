import * as THREE from 'three'
import { at, box, cyl, lathe, merge, metricUV, pipe, plane, rng, softBox, tube, type V3 } from './geo'
import type { Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'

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
  const tag = (y: number, l: number, side: number) => at(box(0.0008, l, 0.058, { bevel: 0 }), side * (W(y) + 0.0006), y, F(y), -leanF, 0, side * leanX)
  g.add(s.mesh(merge([tag(1.32 * (h / 1.8), 0.16, 1), tag(0.96 * (h / 1.8), 0.1, -1)]), M(s).plain({ color: '#d9d6cb', rough: 0.6 })), s.mesh(merge([tag(1.12 * (h / 1.8), 0.09, 1), tag(1.36 * (h / 1.8), 0.07, -1)]), M(s).plain({ color: '#c9a227', rough: 0.6 })))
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
export function sawhorses(s: Stage, span = 1.7, top: 'plywood' | 'lumber' | null = 'plywood'): THREE.Group {
  const g = new THREE.Group(), w = M(s).surface('pine'), p: THREE.BufferGeometry[] = [], H = 0.78, r = rng(12), uv = (): [number, number] => [r() * 2.4, r() * 0.6]
  for (const x of [-span / 2, span / 2]) { p.push(at(box(0.09, 0.04, 0.95, { grain: 'z', uv: uv() }), x, H - 0.02, 0)); for (const sx of [1, -1]) for (const z of [0.38, -0.38]) p.push(at(box(0.038, H - 0.04, 0.085, { grain: 'y', uv: uv() }), x + sx * 0.14, (H - 0.04) / 2, z, 0, 0, sx * 0.3)) }
  g.add(s.mesh(merge(p), w))
  if (top === 'plywood') g.add(s.mesh(box(span + 0.6, 0.018, 1.0, { bevel: 0.001 }), M(s).surface('subfloor'), [0, H + 0.009, 0]))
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
export function drill(s: Stage): THREE.Group {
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
