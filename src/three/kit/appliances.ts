import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, pipe, plane, softBox, tube, type V3 } from './geo'
import { groups, loft, roundRect } from './cabinetry'
import type { Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'

/**
 * Kitchen appliances and plumbing fixtures, new and dated. Wall coordinates: x centred on the appliance,
 * floor at y=0 (fixtures: counter top at y=0), z=0 at the wall, front toward +z. No brand marks.
 */
type Geo = THREE.BufferGeometry
/** One mesh, one material group per finish. */
export const assemble = (s: Stage, parts: [LitMaterial, Geo[]][]): THREE.Mesh => s.mesh(groups(parts.map(([, l]) => merge(l))), parts.map(([m]) => m))
const named = new WeakMap<LitMaterial, Map<string, LitMaterial>>()
/** The same surface under a name of its own: the photo renderer goes by names (tools/look.json, tools/pathtrace.py) */
export function alias(s: Stage, m: LitMaterial, name: string): LitMaterial {
  const l = named.get(m) ?? new Map<string, LitMaterial>(); named.set(m, l); let c = l.get(name); if (!c) { c = s.mats.copy(m); c.name = name; l.set(name, c) } return c
}
/** Stainless with a fine horizontal grain: what it mirrors is drawn out up and down */
export const steel = (s: Stage) => alias(s, s.mats.surface('brushed', { color: '#cdcfd0', rough: 0.85 }), 'steel')
const black = (s: Stage) => s.mats.plain({ color: '#121314', rough: 0.42 })
const glassBlack = (s: Stage) => s.mats.plain({ color: '#070809', rough: 0.06, clearcoat: 1 })
const chrome = (s: Stage) => s.mats.plain({ color: '#d5d8da', rough: 0.12, metal: 1 })
const rail = (len: number, r: number, y: number, z: number, out = 0.05): Geo[] => [at(cyl(r, r, len, 20, 'x', 0.002), 0, y, z + out), ...[-1, 1].map((k) => at(cyl(r * 0.8, r * 0.8, out, 14, 'z'), k * (len / 2 - 0.04), y, z + out / 2))]

/** 36" pro-style gas range: six burners, continuous grates, bullnose control rail. Returns knobs separately coloured. */
export function proRange(s: Stage, accent: LitMaterial, w = 0.912): THREE.Mesh {
  const st: Geo[] = [], bk: Geo[] = [], gl: Geo[] = [], ac: Geo[] = [], d = 0.64, top = 0.918
  st.push(at(box(w, 0.72, d - 0.02, { bevel: 0.002 }), 0, 0.5, (d - 0.02) / 2 + 0.01), at(box(w, 0.012, d + 0.01, { bevel: 0.003 }), 0, top - 0.012, d / 2 + 0.01), at(box(w, 0.055, 0.03, { bevel: 0.003 }), 0, top + 0.018, 0.022))
  // sloped control rail
  const nose = extrude([[0, 0], [0.085, 0.012], [0.1, 0.035], [0.1, 0.05], [0.055, 0.15], [0.04, 0.155], [0, 0.155]], w, { bevel: 0.001 }); nose.rotateY(-Math.PI / 2); st.push(at(nose, 0, top - 0.165, d - 0.035))
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.142, tilt = -0.42; const k = merge([at(cyl(0.023, 0.026, 0.034, 28, 'z', 0.003), 0, 0, 0.022), at(box(0.007, 0.044, 0.012, { bevel: 0.002 }), 0, 0, 0.044)]); ac.push(at(k, x, top - 0.068, d + 0.044, tilt)); st.push(at(cyl(0.031, 0.031, 0.005, 28, 'z'), x, top - 0.068, d + 0.043, tilt)) }
  // oven door, window, handle, kick
  st.push(at(box(w - 0.012, 0.56, 0.045, { bevel: 0.004 }), 0, 0.455, d + 0.01), at(box(w - 0.012, 0.075, 0.03, { bevel: 0.003 }), 0, 0.125, d - 0.02), ...rail(w - 0.1, 0.013, 0.685, d + 0.032, 0.05))
  gl.push(at(box(w * 0.62, 0.27, 0.006, { bevel: 0.002 }), 0, 0.44, d + 0.033))
  for (const x of [-1, 1]) for (const z of [0.09, d - 0.1]) st.push(at(cyl(0.02, 0.016, 0.095, 16), x * (w / 2 - 0.06), 0.047, z))
  // cooktop pan, burners, cast-iron grates in three sections
  bk.push(at(box(w - 0.03, 0.004, d - 0.07, { bevel: 0 }), 0, top - 0.003, d / 2 + 0.005))
  const sec = (w - 0.036) / 3, y = top + 0.03, bar = (x: number, z: number, L: number, a: 'x' | 'z') => bk.push(at(box(a === 'x' ? L : 0.011, 0.016, a === 'x' ? 0.011 : L, { bevel: 0.003 }), x, y, z))
  for (let i = 0; i < 3; i++) {
    const cx = (i - 1) * sec, z0 = 0.075, z1 = d - 0.055, zc = (z0 + z1) / 2, L = z1 - z0, hw = sec / 2 - 0.007
    bar(cx - hw, zc, L, 'z'); bar(cx + hw, zc, L, 'z'); bar(cx, z0 + 0.005, sec - 0.014, 'x'); bar(cx, z1 - 0.005, sec - 0.014, 'x'); bar(cx, zc, sec - 0.014, 'x')
    for (const bz of [zc - L / 4, zc + L / 4]) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) bar(cx + dx * (hw * 0.68), bz + dz * (L / 4 - 0.032), dx ? hw * 0.62 : 0.062, dx ? 'x' : 'z')
      bk.push(at(cyl(0.036, 0.04, 0.012, 28, 'y', 0.003), cx, top + 0.012, bz)); ac.push(at(cyl(0.047, 0.05, 0.008, 28), cx, top + 0.004, bz))
    }
    for (const x of [-hw, hw]) for (const z of [z0 + 0.01, z1 - 0.01]) bk.push(at(box(0.014, 0.026, 0.014, { bevel: 0.002 }), cx + x, top + 0.013, z))
  }
  return assemble(s, [[steel(s), st], [black(s), bk], [glassBlack(s), gl], [accent, ac]])
}

/** Counter-depth French-door refrigerator with bottom freezer. Fills an opening 10 mm wider and 20 mm higher than itself. */
export function fridge(s: Stage, w = 0.94, h = 1.81, d = 0.66): THREE.Mesh {
  const st: Geo[] = [], bk: Geo[] = [], t = 0.06, split = 0.72, dw = w / 2 - 0.0015
  // dark grey body, hinge covers on top of the doors, louvred grille in front of the condenser
  bk.push(at(box(w - 0.004, h - 0.03, d - 0.034, { bevel: 0.002 }), 0, (h - 0.03) / 2 + 0.03, (d - 0.034) / 2), ...[-1, 1].map((q) => at(box(0.075, 0.014, 0.12, { bevel: 0.004 }), q * (w / 2 - 0.045), h + 0.007, d - 0.03)), ...[0, 1, 2, 3].map((i) => at(box(w - 0.012, 0.0075, 0.02, { bevel: 0.002 }), 0, 0.0175 + i * 0.0145, d - 0.006, 0.35)), ...[-1, 1].map((q) => at(box(0.02, 0.062, 0.03, { bevel: 0.002 }), q * (w / 2 - 0.012), 0.04, d - 0.008)))
  for (const k of [-1, 1]) { st.push(at(softBox(dw - 0.002, h - split - 0.002, t, 0.006, 3, 'y'), k * (dw / 2 + 0.0015), (h + split) / 2, d)); st.push(at(cyl(0.011, 0.011, 0.72, 18, 'y', 0.002), k * 0.042, 1.17, d + 0.082), ...[0.85, 1.49].map((y) => at(cyl(0.008, 0.008, 0.05, 12, 'z'), k * 0.042, y, d + 0.055))) }
  for (const [a, b] of [[0.075, 0.385], [0.391, split - 0.004]]) { st.push(at(softBox(w - 0.001, b - a, t, 0.006, 3), 0, (a + b) / 2, d), ...rail(0.76, 0.011, b - 0.055, d + 0.03, 0.05)) }
  return assemble(s, [[steel(s), st], [s.mats.plain({ color: '#3a3835', rough: 0.55 }), bk]])
}

export function dishwasher(s: Stage, w = 0.594): THREE.Mesh {
  const d = 0.6
  return assemble(s, [[steel(s), [at(softBox(w, 0.755, 0.035, 0.006, 3), 0, 0.492, d + 0.006), ...rail(w - 0.1, 0.01, 0.8, d + 0.022, 0.042)]], [s.mats.plain({ color: '#3a3835', rough: 0.55 }), [at(box(w - 0.01, 0.76, d - 0.02, { bevel: 0 }), 0, 0.49, d / 2 - 0.01), at(box(w, 0.09, 0.02, { bevel: 0 }), 0, 0.05, d - 0.075)]]])
}

/** White fireclay apron-front sink; rim at y=0, apron face at z=0, bowl running back toward -z. */
export function apronSink(s: Stage, w = 0.838, h = 0.25, d = 0.47): THREE.Mesh {
  const R = (k: number, y: number, r: number): V3[] => roundRect(w - 2 * k, d - 2 * k, r).map(([x, z]) => [x, y, z] as V3)
  const g = at(loft([R(0.012, -h, 0.012), R(0.001, -h + 0.012, 0.014), R(0, -0.01, 0.014), R(0.004, -0.002, 0.014), R(0.012, 0, 0.014), R(0.02, -0.003, 0.02), R(0.024, -0.012, 0.024), R(0.03, -h + 0.06, 0.04), R(0.05, -h + 0.036, 0.05), R(0.09, -h + 0.03, 0.05), R(d / 2 - 0.03, -h + 0.028, 0.01)], { closed: true, crease: 1.1, caps: true }), 0, 0, -d / 2)
  const o = assemble(s, [[s.mats.plain({ color: '#f6f4ee', rough: 0.12, clearcoat: 0.8 }), [g]], [steel(s), [at(cyl(0.042, 0.042, 0.004, 28), 0, -h + 0.0335, -d / 2)]]])
  return o
}

/** Gooseneck pull-down faucet with side lever, plus a soap pump. Spout reaches toward +z. */
export function faucet(s: Stage, m: LitMaterial, h = 0.4): THREE.Mesh {
  const r = 0.105, arc: V3[] = [[0, 0.05, 0], [0, h - r, 0]]
  for (let i = 1; i <= 12; i++) { const a = Math.PI * (i / 12); arc.push([0, h - r + Math.sin(a) * r, r - Math.cos(a) * r]) }
  arc.push([0, h - r - 0.05, 2 * r])
  return assemble(s, [[m, [
    lathe([[0, 0], [0.027, 0], [0.027, 0.006], [0.021, 0.01], [0.0195, 0.07], [0.0165, 0.075], [0.0165, 0.105], [0.0125, 0.112], [0, 0.112]], 32), tube(arc, 0.0115, { seg: 70, radial: 18, tension: 0.3 }),
    at(lathe([[0, 0], [0.012, 0], [0.0165, 0.012], [0.0165, 0.075], [0.0135, 0.085], [0, 0.085]], 28), 0, h - r - 0.13, 2 * r),
    at(cyl(0.0085, 0.0085, 0.04, 16, 'x'), 0.034, 0.05, 0), at(cyl(0.0045, 0.0062, 0.1, 14, 'y', 0.001), 0.056, 0.095, 0, 0, 0, -0.16),
    at(lathe([[0, 0], [0.02, 0], [0.02, 0.005], [0.014, 0.01], [0.013, 0.05], [0.006, 0.055], [0.006, 0.085], [0, 0.085]], 24), 0.19, 0, 0.005), at(cyl(0.005, 0.005, 0.07, 12, 'z'), 0.19, 0.083, 0.035),
  ]]])
}

/** Articulated wall-mounted pot filler over the range, folded to one side. */
export function potFiller(s: Stage, m: LitMaterial): THREE.Mesh {
  return s.mesh(merge([at(cyl(0.028, 0.028, 0.01, 28, 'z', 0.002), 0, 0, 0.005), at(cyl(0.012, 0.012, 0.06, 16, 'z'), 0, 0, 0.035), at(cyl(0.013, 0.013, 0.05, 18, 'y', 0.002), 0, 0, 0.066), pipe([[0, 0.016, 0.066], [0.24, 0.016, 0.082]], 0.0085), at(cyl(0.013, 0.013, 0.06, 18, 'y', 0.002), 0.24, 0.004, 0.082), pipe([[0.24, -0.012, 0.082], [0.03, -0.012, 0.2], [0.03, -0.09, 0.2]], 0.0085, 0.03), at(cyl(0.012, 0.012, 0.024, 18), 0.03, -0.092, 0.2), at(box(0.05, 0.008, 0.012, { bevel: 0.002 }), 0.2, 0.034, 0.08)]), m)
}

// ---- the old kitchen --------------------------------------------------------------------------------

export const almond = (s: Stage) => s.mats.plain({ color: '#d9ceae', rough: 0.3 })
/** 30" almond electric coil range with a control backguard. */
export function oldRange(s: Stage, w = 0.758): THREE.Mesh {
  const a: Geo[] = [], b: Geo[] = [], c: Geo[] = [], g: Geo[] = [], d = 0.63, top = 0.915
  a.push(at(box(w, 0.8, d, { bevel: 0.004 }), 0, 0.5, d / 2), at(softBox(w, 0.03, d + 0.02, 0.01, 3), 0, top - 0.012, d / 2 + 0.01), at(softBox(w, 0.2, 0.07, 0.015, 3), 0, top + 0.1, 0.045), at(box(w - 0.02, 0.17, 0.02, { bevel: 0.005 }), 0, 0.17, d + 0.01))
  b.push(at(box(w - 0.02, 0.56, 0.025, { bevel: 0.005 }), 0, 0.56, d + 0.012), at(box(w * 0.62, 0.095, 0.004), 0, top + 0.115, 0.082), at(box(w - 0.04, 0.05, d - 0.05, { bevel: 0 }), 0, 0.05, d / 2 - 0.02))
  g.push(at(box(w * 0.6, 0.26, 0.004), 0, 0.53, d + 0.026))
  c.push(...rail(w - 0.12, 0.011, 0.79, d + 0.024, 0.035))
  for (const [x, z, r] of [[-0.19, 0.2, 0.078], [0.19, 0.2, 0.1], [-0.19, 0.46, 0.1], [0.19, 0.46, 0.078]]) {
    c.push(at(lathe([[0.02, -0.006], [r - 0.012, -0.004], [r + 0.004, 0.004], [r + 0.014, 0.004]], 36), x, top + 0.002, z))
    b.push(at(tube(Array.from({ length: 41 }, (_, i) => { const q = i / 40, an = q * Math.PI * 7; return [Math.cos(an) * (0.018 + (r - 0.022) * q), 0, Math.sin(an) * (0.018 + (r - 0.022) * q)] as V3 }), 0.0042, { seg: 130, radial: 7 }), x, top + 0.012, z))
  }
  for (let i = 0; i < 4; i++) a.push(at(cyl(0.017, 0.02, 0.022, 20, 'z', 0.003), [-0.33, -0.27, 0.27, 0.33][i], top + 0.11, 0.09))
  return assemble(s, [[almond(s), a], [black(s), b], [chrome(s), c], [glassBlack(s), g]])
}
/** Top-freezer refrigerator in almond with recessed-look side handles. */
export function oldFridge(s: Stage, w = 0.84, h = 1.7, d = 0.7): THREE.Mesh {
  const a: Geo[] = [], b: Geo[] = [], split = 1.18
  a.push(at(box(w, h - 0.06, d - 0.07, { bevel: 0.006 }), 0, h / 2 + 0.03, (d - 0.07) / 2), at(softBox(w, h - split - 0.004, 0.065, 0.02, 4), 0, (h + split) / 2 + 0.002, d - 0.032), at(softBox(w, split - 0.08, 0.065, 0.02, 4), 0, (split + 0.076) / 2, d - 0.032))
  for (const [y, l] of [[split + 0.17, 0.28], [split - 0.26, 0.42]]) a.push(at(softBox(0.028, l, 0.045, 0.01, 3), w / 2 - 0.05, y, d + 0.022))
  b.push(at(box(w - 0.04, 0.06, 0.04, { bevel: 0 }), 0, 0.045, d - 0.09), at(box(w - 0.02, h - 0.1, 0.01, { bevel: 0 }), 0, h / 2 + 0.03, d - 0.068))
  return assemble(s, [[almond(s), a], [black(s), b]])
}
export function oldDishwasher(s: Stage, w = 0.594): THREE.Mesh {
  const d = 0.6
  return assemble(s, [[almond(s), [at(softBox(w, 0.57, 0.03, 0.008, 3), 0, 0.415, d + 0.008), at(softBox(w, 0.14, 0.035, 0.008, 3), 0, 0.785, d + 0.012), at(cyl(0.028, 0.032, 0.025, 24, 'z', 0.004), 0.2, 0.785, d + 0.04), at(box(w - 0.01, 0.76, d, { bevel: 0 }), 0, 0.49, d / 2)]], [black(s), [at(box(0.26, 0.05, 0.004), -0.11, 0.79, d + 0.031), at(box(w, 0.1, 0.02, { bevel: 0 }), 0, 0.05, d - 0.075), at(box(w - 0.02, 0.035, d - 0.03, { bevel: 0 }), 0, 0.1, d / 2), ...[-1, 1].flatMap((q) => [0.06, d - 0.13].map((zz) => at(cyl(0.014, 0.014, 0.1, 12), q * (w / 2 - 0.05), 0.05, zz)))]]])
}
/** Under-cabinet recirculating hood. Bottom at y=0. */
export function oldHood(s: Stage, w = 0.758): THREE.Mesh {
  const g = extrude([[0, 0], [0.46, 0], [0.46, 0.045], [0.34, 0.135], [0, 0.135]], w, { bevel: 0.002 }); g.rotateY(-Math.PI / 2)
  return assemble(s, [[almond(s), [g]], [black(s), [at(box(0.16, 0.022, 0.004), -w / 2 + 0.14, 0.024, 0.462)]]])
}
/** Drop-in stainless double-bowl sink and chrome faucet. Rim at y=0, centred. */
export function oldSink(s: Stage): THREE.Mesh {
  const parts: Geo[] = [], c: Geo[] = [], R = (w: number, d: number, y: number, r: number, x = 0): V3[] => roundRect(w, d, r).map(([a, b]) => [a + x, y, b] as V3)
  for (const x of [-0.2, 0.2]) parts.push(loft([R(0.4, 0.5, 0.004, 0.02, x), R(0.35, 0.37, 0.004, 0.06, x), R(0.34, 0.36, -0.004, 0.06, x), R(0.32, 0.34, -0.15, 0.07, x), R(0.27, 0.29, -0.17, 0.06, x), R(0.05, 0.05, -0.172, 0.02, x)], { closed: true, crease: 1, caps: false }))
  c.push(at(softBox(0.24, 0.022, 0.05, 0.01, 3), 0, 0.014, -0.215), pipe([[0, 0.02, -0.215], [0, 0.1, -0.215], [0, 0.14, -0.1], [0, 0.115, -0.03]], 0.009, 0.05), ...[-0.095, 0.095].map((x) => at(lathe([[0, 0], [0.018, 0], [0.014, 0.018], [0.02, 0.026], [0.02, 0.044], [0.012, 0.05], [0, 0.05]], 18), x, 0.022, -0.215)))
  return assemble(s, [[steel(s), parts], [chrome(s), c]])
}
export function oldMicrowave(s: Stage): THREE.Mesh {
  return assemble(s, [[almond(s), [at(softBox(0.5, 0.28, 0.36, 0.01, 3), 0, 0.15, 0.2)]], [glassBlack(s), [at(box(0.33, 0.21, 0.006), -0.065, 0.15, 0.382), at(box(0.1, 0.21, 0.006), 0.175, 0.15, 0.382)]], [chrome(s), [at(box(0.012, 0.2, 0.02, { bevel: 0.004 }), 0.11, 0.15, 0.392)]]])
}
/** Fluorescent ceiling box: oak surround, ribbed acrylic lens. Hangs down from y=0. Lens material is private so it can dim. */
export function fluorescentBox(s: Stage, wood: LitMaterial, w = 1.28, d = 0.68): { group: THREE.Mesh; lens: THREE.MeshStandardMaterial } {
  const lens = s.mats.copy(s.mats.plain({ color: '#d9dccb', rough: 0.4, emissive: '#f3f5e6', emissiveIntensity: 1 })), t = 0.05, h = 0.115
  const g = assemble(s, [[wood, [at(box(w, h, t, { bevel: 0.006, grain: 'x' }), 0, -h / 2, d / 2 - t / 2), at(box(w, h, t, { bevel: 0.006, grain: 'x' }), 0, -h / 2, -d / 2 + t / 2), at(box(t, h, d - 2 * t, { bevel: 0.006, grain: 'z' }), w / 2 - t / 2, -h / 2, 0), at(box(t, h, d - 2 * t, { bevel: 0.006, grain: 'z' }), -w / 2 + t / 2, -h / 2, 0)]]])
  const p = plane(w - 2 * t, d - 2 * t, 'y'); p.rotateX(Math.PI); const l = s.mesh(p, lens, [0, -h + 0.022, 0]); l.castShadow = false; g.add(l)
  return { group: g, lens: lens as THREE.MeshStandardMaterial }
}

// ---- plates ------------------------------------------------------------------------------------------

/** Wall plate with rocker switches or tamper-proof ground-fault outlets, one gang per entry. Back at z=0. */
export function plateSet(s: Stage, gangs: ('outlet' | 'switch')[], color = '#f3f1ec'): THREE.Mesh {
  const a: Geo[] = [], b: Geo[] = [], p = 0.046, w = 0.07 + p * (gangs.length - 1), out = (y: number) => [[-0.0063, 0.0085], [0.0063, 0.007]].map(([x, h]) => at(box(0.0022, h, 0.0008, { bevel: 0 }), x, y + 0.004, 0.0084))
  a.push(at(box(w, 0.115, 0.0055, { bevel: 0.0025 }), 0, 0, 0.00275))
  gangs.forEach((g, i) => {
    const x = (i - (gangs.length - 1) / 2) * p, at1 = (l: Geo[]) => l.map((q) => at(q, x))
    b.push(at(box(0.0345, 0.0685, 0.0004, { bevel: 0 }), x, 0, 0.0056))
    if (g === 'switch') { a.push(...at1([at(box(0.0325, 0.0345, 0.004, { bevel: 0.001 }), 0, 0.0163, 0.0068, 0.075), at(box(0.0325, 0.0345, 0.004, { bevel: 0.001 }), 0, -0.0163, 0.0068, -0.03)])); return }
    a.push(...at1([at(box(0.0325, 0.0665, 0.003, { bevel: 0.0008 }), 0, 0, 0.0066), at(box(0.013, 0.0052, 0.0012, { bevel: 0.0004 }), 0, 0.0035, 0.0086), at(box(0.013, 0.0052, 0.0012, { bevel: 0.0004 }), 0, -0.0035, 0.0086)]))
    b.push(...at1([...out(0.0175), ...out(-0.0215), ...[0.0135, -0.0255].map((y) => at(cyl(0.0024, 0.0024, 0.0008, 8, 'z'), 0, y, 0.0084)), at(box(0.0145, 0.0148, 0.0003, { bevel: 0 }), 0, 0, 0.0081)]))
  })
  return assemble(s, [[s.mats.plain({ color, rough: 0.32 }), a], [s.mats.plain({ color: '#2b2927', rough: 0.7 }), b]])
}
