import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, metricUV, molding, pipe, plane, rng, softBox, tube, type V3 } from '../kit/geo'
import { casing, ceilingSkin, jamb, panel, plate, PROFILES, sheathing, skin, trimRun, wallFrame, windowUnit, type Opening, type Room6 } from '../kit/envelope'
import { foliage, fuse, glow, mirror, skylit, stills, tree, weather, woods, WORLD_NOISE } from '../kit/garage'
import { inOut, lerp, seg, type Stage } from '../engine/stage'
import type { LitMaterial, SurfaceOptions } from '../engine/materials'
import type { RecipeName } from '../engine/recipes'
import type { SceneDef } from '../engine/types'

/** Colonial living room corner: two tall windows on the west wall, fireplace on the north wall, oak strips running north. */
const R: Room6 = [-2.6, 0, -2.9, 2.6, 2.6, 2.9], WIN: Opening[] = [[1.85, 0.52, 2.85, 2.24], [3.85, 0.52, 4.85, 2.24]]
const VIEW = { pos: [1.8, 1.32, 2.62] as V3, look: [-0.8, 0.36, -1.0] as V3, fov: 47, exposure: 2.35, blur: 0.08 }
const HEARTH = { x: 0.55, w: 1.95, d: 0.32 }

const FINISH: Record<string, SurfaceOptions> = {
  natural: {},
  honey: { cA: '#c07f3c', cB: '#a5652a', cC: '#5d3212' },
  walnut: { cA: '#7a5236', cB: '#5f3d27', cC: '#2c190e' },
  grey: { cA: '#a59885', cB: '#8c7f6d', cC: '#544a3e' },
}

export const hardwood: SceneDef = {
  id: 'hardwood',
  room: R,
  build({ mats: m, stage: s, style, density }) {
    stills(s)
    const wallPaint = m.surface('drywall', { color: '#dcd4c5' }), trim = m.plain({ color: '#f3f1eb', rough: 0.32 }), panelPaint = m.plain({ color: '#efece5', rough: 0.45 })
    s.add(ceilingSkin(s, R, m.surface('drywall', { color: '#f2f0ea' })))
    for (const side of ['n', 's', 'e', 'w'] as const) {
      const f = wallFrame(s, R, side), ops = side === 'w' ? WIN : [], fixed = new THREE.Group(); f.g.add(fixed)
      const hole: Opening[] = side === 'n' ? [[HEARTH.x - R[0] - 0.62, 0, HEARTH.x - R[0] + 0.62, 1.05]] : [], cuts = [...ops, ...hole]
      sheathing(s, f, m.plain({ color: '#b08f5c', rough: 0.8 }), cuts); f.g.add(skin(s, panel(f.w, f.h, cuts), wallPaint))
      const p = [trimRun(f.w, PROFILES.base, 0, hole), at(trimRun(f.w, PROFILES.crown, 0), 0, f.h, 0), wainscot(f.w, side === 'w' ? WIN : side === 'n' ? [[HEARTH.x - R[0] - 0.9, 0, HEARTH.x - R[0] + 0.9, 1]] : [])]
      for (const o of ops) { p.push(casing(o, 0.095, 0.02), jamb(o, 0.13)); const w = windowUnit(s, o, { cols: 3, rows: 2 }); f.g.add(w); fuse(s, w) }
      // painted wainscot field: strips between and below the openings
      const field: THREE.BufferGeometry[] = [], face = (a: number, b: number, h: number) => { if (b - a > 0.01) field.push(at(plane(b - a, h, 'z'), (a + b) / 2, h / 2, 0.003)) }; let x = 0
      for (const o of cuts) { face(x, o[0], 0.76); if (o[1] > 0.1) face(o[0], o[2], o[1]); x = o[2] } face(x, f.w, 0.76)
      fixed.add(s.mesh(merge(p), trim), s.mesh(merge(field), panelPaint))
      fixed.add(s.mesh(at(trimRun(f.w, [[0, 0], [0.013, 0], [0.012, 0.008], [0.008, 0.013], [0, 0.018]], 0, hole), 0, 0.002, 0.015), m.surface('oakHoney', { rough: 0.8 })))
      if (side === 'w') windowsDress(s, fixed)
      if (side === 'n') fireplace(s, fixed, trim)
      fuse(s, fixed)
    }
    furniture(s)
    floors(s, style)
    garden(s, density)
    crew(s)
    return {
      camera: [{ p: 0, ...VIEW }, { p: 1, ...VIEW }],
      lamps: () => [
        { pos: [1.2, 2.55, 1.2], target: [0.6, 0, 0.4], intensity: 5, angle: 1.2, shadow: true, color: '#ffe9d2' },
        { pos: [0.5, 2.55, -1.4], target: [0.5, 0.9, -2.6], intensity: 5, angle: 1.1, shadow: true, color: '#ffe3c4' },
      ],
      sun: () => ({ dir: [-0.76, 0.56, 0.3], day: 0.75, intensity: 17, cloud: 0.45 }),
      gi: [{ id: 'before', p: 0 }, { id: 'after', p: 1 }],
      envSwitch: 0.5,
      stills: { before: { p: 0, ...VIEW }, after: { p: 1, ...VIEW }, card: { p: 1, ...VIEW }, hero: { p: 1, ...VIEW } },
    }
  },
}

/** Chair rail with picture-frame mouldings below it, broken around the tall windows. */
function wainscot(w: number, ops: Opening[]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], rail: [number, number][] = [[0, 0], [0.012, 0], [0.016, 0.012], [0.02, 0.03], [0.034, 0.042], [0.036, 0.056], [0, 0.062]], bead: [number, number][] = [[0, 0], [0.012, 0.002], [0.014, 0.01], [0.006, 0.022], [0, 0.024]]
  const cuts = ops.map((o) => [o[0] - 0.1, o[2] + 0.1]); let x = 0
  const run = (prof: [number, number][], len: number) => molding(prof.map(([a, b]) => [-a, b] as [number, number]).reverse(), len, 'x')
  for (const [a, b] of [...cuts, [w, w]]) {
    if (a - x > 0.05) {
      parts.push(at(run(rail, a - x), x, 0.76, 0))
      const n = Math.max(1, Math.round((a - x) / 0.85)), pw = (a - x - 0.1 * (n + 1)) / n
      for (let i = 0; i < n; i++) frame(x + 0.1 + i * (pw + 0.1), 0.22, pw, 0.46)
    }
    if (b > a && ops[0][1] > 0.1) frame(a + 0.1, 0.19, b - a - 0.2, 0.2)
    x = b
  }
  function frame(fx: number, fy: number, fw: number, fh: number) { parts.push(at(run(bead, fw), fx, fy, 0), at(run(bead, fw), fx, fy + fh, 0), at(run(bead, fh), fx + 0.024, fy, 0, 0, 0, Math.PI / 2), at(run(bead, fh), fx + fw, fy, 0, 0, 0, Math.PI / 2)) }
  return merge(parts)
}

/** Pinch-pleat linen panels on brass rods, stopping just above the floor. */
function windowsDress(s: Stage, g: THREE.Group) {
  const linen = glow(s.mats.copy(s.mats.surface('linen', { color: '#f3eee3', side: THREE.DoubleSide })), 0.36), brass = s.mats.surface('brushed', { color: '#b08a4a', rough: 1 })
  const drape = (x: number, w: number, seed: number) => {
    const c = new THREE.PlaneGeometry(w, 2.3, 90, 24), p = c.attributes.position, folds = 6
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w + 0.5, v = p.getY(i) / 2.3 + 0.5, t = u * folds * 6.2831853 + Math.sin(u * 9 + seed) * 0.8 * (1 - v), a = 0.036 + 0.014 * Math.sin(u * 13 + seed); p.setZ(i, a * Math.sin(t) + 0.01 * Math.sin(t * 2.3 + v * 3)); p.setX(i, p.getX(i) * (1 - 0.1 * Math.sin(Math.min(1, v * 1.02) * Math.PI)) + 0.008 * Math.sin(v * 6 + seed)) }
    c.computeVertexNormals(); g.add(s.mesh(metricUV(c, 'y'), linen, [x, 1.17, 0.11]))
  }
  for (const [i, o] of WIN.entries()) {
    drape(o[0] - 0.16, 0.36, i * 3); drape(o[2] + 0.16, 0.36, i * 3 + 1)
    const c = (o[0] + o[2]) / 2, L = 1.75, p = [at(cyl(0.011, 0.011, L, 14, 'x'), c, 2.36, 0.11)]
    for (const k of [-1, 1]) p.push(at(new THREE.SphereGeometry(0.024, 18, 12), c + (k * L) / 2, 2.36, 0.11), at(cyl(0.007, 0.007, 0.11, 10, 'z'), c + k * 0.8, 2.36, 0.055), at(cyl(0.022, 0.022, 0.008, 18, 'z'), c + k * 0.8, 2.36, 0.004))
    for (const k of [-1, 1]) for (let q = 0; q < 6; q++) p.push(at(new THREE.TorusGeometry(0.018, 0.0022, 6, 18), c + k * (0.66 - 0.36 / 2 + 0.03 + q * 0.06), 2.352, 0.11, 0, Math.PI / 2, 0))
    g.add(s.mesh(merge(p), brass))
  }
  // floor register and outlet
  g.add(s.mesh(plate('outlet'), s.mats.plain({ color: '#ece6d6', rough: 0.4 }), [3.35, 0.33, 0.005]))
}

/** Chimney breast with a painted colonial mantel, honed slate slips, brick firebox and hearth. North wall coordinates. */
function fireplace(s: Stage, g: THREE.Group, trim: LitMaterial) {
  const m = s.mats, { d, w } = HEARTH, cx = HEARTH.x - R[0], p: THREE.BufferGeometry[] = [], add = (a: THREE.BufferGeometry, x: number, y: number, z: number) => p.push(at(a, cx + x, y, z))
  const fw = 0.92, fh = 0.76, H = R[4]
  // breast: painted faces around the firebox
  const wallM = m.surface('drywall', { color: '#dcd4c5' }), face = [at(panel(w, H, [[(w - fw) / 2, 0, (w + fw) / 2, fh]]), cx - w / 2, 0, d)]
  for (const k of [-1, 1]) face.push(at(box(0.02, H, d, { bevel: 0 }), cx + (k * (w - 0.02)) / 2, H / 2, d / 2))
  g.add(s.mesh(merge(face), wallM))
  const crown = molding(PROFILES.crown.map(([a, b]) => [-a, b] as [number, number]).reverse(), w + 0.16, 'x'); p.push(at(crown, cx - w / 2 - 0.08, H, d))
  for (const k of [-1, 1]) p.push(at(box(0.06, 0.09, d, { bevel: 0.01 }), cx + k * (w / 2 + 0.028), H - 0.05, d / 2), at(box(0.015, 0.13, d, { bevel: 0.003 }), cx + k * (w / 2 + 0.007), 0.065, d / 2))
  // mantel: plinths, fluted pilasters, frieze with a centre tablet, dentils, stacked shelf
  const z = d, open = fw / 2 + 0.17
  for (const k of [-1, 1]) {
    const x = k * (open + 0.09)
    add(box(0.2, 0.16, 0.07, { bevel: 0.004 }), x, 0.08, z + 0.03); add(box(0.17, 0.86, 0.045, { bevel: 0.003 }), x, 0.58, z + 0.0225); add(box(0.2, 0.035, 0.065, { bevel: 0.006 }), x, 1.02, z + 0.03)
    for (let i = 0; i < 5; i++) add(box(0.016, 0.74, 0.01, { bevel: 0.005 }), x + (i - 2) * 0.029, 0.6, z + 0.047)
    add(box(0.2, 0.18, 0.055, { bevel: 0.004 }), x, 1.13, z + 0.028)
  }
  add(box(open * 2, 0.27, 0.03, { bevel: 0.002 }), 0, 1.085, z + 0.015); add(box(0.46, 0.15, 0.02, { bevel: 0.005 }), 0, 1.12, z + 0.035)
  const W2 = open * 2 + 0.38
  add(box(W2, 0.03, 0.075, { bevel: 0.008 }), 0, 1.235, z + 0.037); for (let i = 0; i < 44; i++) add(box(0.02, 0.028, 0.018, { bevel: 0.0015 }), (i - 21.5) * (W2 / 44), 1.262, z + 0.08)
  add(box(W2 + 0.03, 0.022, 0.12, { bevel: 0.008 }), 0, 1.288, z + 0.06); add(box(W2 + 0.1, 0.034, 0.2, { bevel: 0.007 }), 0, 1.316, z + 0.1)
  g.add(s.mesh(merge(p), trim))
  // slate slips and hearth
  const slate = m.surface('concrete', { cA: '#3d4244', cB: '#2f3436', cC: '#22262a', k: [0.5, 0, 0, 0], rough: 0.62 })
  g.add(s.mesh(merge([at(box(0.182, fh + 0.17, 0.012, { bevel: 0.0015 }), cx - fw / 2 - 0.079, (fh + 0.17) / 2, z + 0.004), at(box(0.182, fh + 0.17, 0.012, { bevel: 0.0015 }), cx + fw / 2 + 0.079, (fh + 0.17) / 2, z + 0.004), at(box(fw - 0.024, 0.182, 0.012, { bevel: 0.0015 }), cx, fh + 0.079, z + 0.004), at(box(1.72, 0.03, 0.46, { bevel: 0.003 }), cx, 0.0, z + 0.23)]), slate))
  // firebox: splayed brick sides, sloping back, soot
  const fb = merge([at(plane(0.66, 0.9, 'z'), cx, 0.45, -0.18), at(plane(0.56, 0.9, 'z'), cx - 0.4, 0.45, 0.07, 0, 1.19, 0), at(plane(0.56, 0.9, 'z'), cx + 0.4, 0.45, 0.07, 0, -1.19, 0), at(plane(1, 0.55, 'y'), cx, 0.012, 0.07), at(plane(1, 0.6, 'z'), cx, 0.95, 0.0, 1.2, 0, 0)])
  fb.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: fb.attributes.position.count }, (_, i) => (fb.attributes.position.getY(i) < 0.1 ? 0.42 : 0.1)).flatMap((k) => [k, k, k]), 3))
  g.add(s.mesh(fb, m.surface('brick', { color: '#8d8078', vertexColors: true })))
  const iron = m.plain({ color: '#17181a', rough: 0.6, metal: 0.5 }), brass = m.surface('brushed', { color: '#b98f4b', rough: 0.7 })
  const r = rng(4), logs = [[-0.02, 0.17, 0.08, 0.05, 0.62], [0.03, 0.17, -0.05, 0.055, 0.6], [0.0, 0.265, 0.02, 0.05, 0.56], [0.04, 0.345, 0.0, 0.036, 0.5]].map(([x, y, zz, rr, L]) => { const l = cyl(rr, rr * 1.06, L, 18, 'x', 0.004), q = l.attributes.position; for (let i = 0; i < q.count; i++) { const k = 1 + 0.07 * Math.sin(q.getX(i) * 21 + q.getY(i) * 40) + 0.03 * r(); q.setY(i, q.getY(i) * k); q.setZ(i, q.getZ(i) * k) } return at(l, cx + x, y, zz + 0.05, 0, (r() - 0.5) * 0.24, (r() - 0.5) * 0.1) })
  g.add(s.mesh(merge(logs), m.surface('bark', { scale: 0.5, color: '#b9a894' })))
  const dogs: THREE.BufferGeometry[] = []
  for (const k of [-1, 1]) { const x = cx + k * 0.22; dogs.push(at(lathe([[0, 0], [0.03, 0], [0.03, 0.012], [0.012, 0.03], [0.011, 0.12], [0.022, 0.14], [0.012, 0.16], [0.012, 0.22], [0.03, 0.255], [0.032, 0.285], [0.018, 0.315], [0.006, 0.325], [0.009, 0.34], [0, 0.35]], 24), x, 0.04, 0.28), at(tube([[-0.055, 0.0, 0.03], [-0.03, 0.05, 0.01], [0, 0.045, 0], [0.03, 0.05, 0.01], [0.055, 0, 0.03]], 0.009), x, 0.018, 0.28)) }
  g.add(s.mesh(merge(dogs), brass), s.mesh(merge([-1, 1].map((k) => at(box(0.018, 0.022, 0.4, { bevel: 0.002 }), cx + k * 0.22, 0.1, 0.08))), iron))
  mantelDress(s, g, cx, z, brass)
}

function mantelDress(s: Stage, g: THREE.Group, cx: number, z: number, brass: LitMaterial) {
  const m = s.mats, y = 1.333, put = (o: THREE.Object3D, x: number, yy: number, zz: number, ry = 0) => { o.position.set(cx + x, yy, zz); o.rotation.y = ry; g.add(o) }
  // framed landscape leaning on the mantel
  const art = new THREE.Group(), aw = 0.98, ah = 0.72, fr = (len: number) => molding(([[0, 0], [0.028, 0], [0.034, 0.012], [0.024, 0.03], [0.014, 0.05], [0, 0.055]] as [number, number][]).map(([a, b]) => [-a, b] as [number, number]).reverse(), len, 'x')
  art.add(s.mesh(merge([at(fr(aw), -aw / 2, -ah / 2, 0), at(fr(aw), aw / 2, ah / 2, 0, 0, 0, Math.PI), at(fr(ah), aw / 2, -ah / 2, 0, 0, 0, Math.PI / 2), at(fr(ah), -aw / 2, ah / 2, 0, 0, 0, -Math.PI / 2)]), m.surface('brushed', { color: '#9c7a42', rough: 1.5 })))
  const cv = s.mesh(plane(aw - 0.06, ah - 0.06), m.copy(m.surface('linen', { color: '#ffffff', scale: 0.5 })), [0, 0, 0.012]); stills(s).flat(cv, 'z', 1024)
  weather(cv.material as LitMaterial, `vec2 q=vec2(W.x*1.0,W.y); float h0=1.68+.03*(w2(q*vec2(.6,.1),2.,3,3)-.5); float t1=1.70+.16*w2(vec2(q.x,2.),2.2,5,5), t2=1.64+.12*w2(vec2(q.x,5.),3.,5,6); float cl=w2(q*vec2(1.,2.6),2.4,5,7); vec3 sky=mix(vec3(.62,.60,.52),vec3(.30,.40,.48),ss(1.7,2.1,q.y)); sky=mix(sky,vec3(.78,.72,.62),ss(.48,.68,cl)*.8); vec3 land=mix(vec3(.24,.21,.10),vec3(.40,.33,.15),ss(.35,.65,w2(q*vec2(1.,4.),3.,5,8))); land=mix(land,vec3(.42,.46,.46),ss(.012,.0,abs(q.y-1.555-.02*sin(q.x*5.)))*.9); vec3 far=vec3(.20,.24,.22), near=vec3(.075,.085,.045)*(.7+.9*w2(q,14.,3,9)); vec3 a=q.y<h0?land:sky; a=mix(a,far,ss(t1+.004,t1-.004,q.y)*step(h0,q.y)); a=mix(a,near,ss(t2+.004,t2-.004,q.y)*step(1.62,q.y)*step(.47,w2(vec2(q.x,9.),1.6,2,10))); c=c*a*1.5; R=.6;`, WORLD_NOISE)
  art.add(cv); art.rotation.x = -0.07; put(art, 0.02, y + ah / 2 + 0.008, z + 0.055)
  const stick = (h: number) => { const q = new THREE.Group(); q.add(s.mesh(lathe([[0, 0], [0.05, 0], [0.052, 0.008], [0.03, 0.02], [0.012, 0.035], [0.011, h * 0.35], [0.02, h * 0.42], [0.011, h * 0.5], [0.01, h * 0.86], [0.024, h * 0.94], [0.024, h], [0, h]], 32), brass), s.mesh(cyl(0.0105, 0.0115, 0.19, 16, 'y', 0.002), m.plain({ color: '#f3ecdc', rough: 0.5 }), [0, h + 0.095, 0])); return q }
  put(stick(0.27), -0.68, y, z + 0.11); put(stick(0.21), -0.8, y, z + 0.08)
  const vase = s.mesh(lathe([[0, 0], [0.05, 0], [0.085, 0.05], [0.095, 0.1], [0.075, 0.16], [0.034, 0.2], [0.032, 0.225], [0.042, 0.24], [0.036, 0.24], [0.027, 0.22], [0, 0.2]], 44), m.plain({ color: '#3f5a66', rough: 0.22, clearcoat: 0.7 })); put(vase, 0.74, y, z + 0.1)
  const r = rng(9), twigs: THREE.BufferGeometry[] = [], tips: V3[] = []
  for (let i = 0; i < 8; i++) { const a = r() * 6.28, l = 0.22 + r() * 0.2, e: V3 = [Math.cos(a) * l * 0.62, 0.22 + l, Math.sin(a) * l * 0.28 + 0.02]; twigs.push(tube([[0, 0.18, 0], [e[0] * 0.35, 0.2 + l * 0.55, e[2] * 0.4], e], 0.0022, { radial: 5 })); tips.push(e, [e[0] * 0.6, 0.2 + l * 0.72, e[2] * 0.7]) }
  const tw = s.mesh(merge(twigs), m.surface('bark')); put(tw, 0.74, y, z + 0.1)
  foliage(s, tips.map((t) => ({ c: [cx + 0.74 + t[0], y + t[1], z + 0.1 + t[2]] as V3, r: [0.07, 0.075, 0.05] as V3, n: 1100 })), 0.045, ['#6e7f55', '#7d8c62', '#5d6e47'], { seed: 7, parent: g, narrow: 0.22 })
}

// ---- furniture that stays put against the walls ---------------------------------------------------------

function furniture(s: Stage) {
  const chair = wingChair(s); chair.position.set(-1.72, 0, -2.02); chair.rotation.y = 0.62
  fuse(s, chair)
  // carried out for the work and brought back
  s.add(chair); s.tween((p) => { const k = p < 0.5 ? inOut(seg(p, 0.03, 0.09)) : 1 - inOut(seg(p, 0.93, 0.985)); chair.visible = k < 0.995; chair.position.y = k * 0.5; const q = 1 - Math.max(0, k - 0.8) * 5; chair.scale.setScalar(Math.max(0.001, q)) })
}

/** Upholstered wing chair on tapered oak legs, seat front toward +z. */
function wingChair(s: Stage): THREE.Group {
  const g = new THREE.Group(), cloth = s.mats.surface('linen', { color: '#8b9a94', sheen: 0.3 }), wood = s.mats.surface('walnut', { rough: 0.8 })
  const B = (w: number, h: number, d: number, r: number, p: V3, rot: V3 = [0, 0, 0]) => g.add(s.mesh(softBox(w, h, d, r, 5), cloth, p, rot))
  B(0.66, 0.2, 0.66, 0.045, [0, 0.29, 0]); B(0.54, 0.15, 0.6, 0.06, [0, 0.42, 0.05]); B(0.56, 0.78, 0.15, 0.065, [0, 0.78, -0.29], [-0.16, 0, 0])
  for (const k of [-1, 1]) {
    B(0.1, 0.36, 0.6, 0.045, [k * 0.32, 0.42, 0.02]); const arm = s.mesh(cyl(0.062, 0.062, 0.58, 24, 'z', 0.02), cloth, [k * 0.335, 0.61, 0.03]); g.add(arm)
    const wing = extrude([[-0.05, 0], [0.24, 0], [0.27, 0.12], [0.22, 0.36], [0.1, 0.5], [-0.1, 0.52]], 0.085, { bevel: 0.03 }); wing.rotateY(-Math.PI / 2); wing.rotateX(-0.12); g.add(s.mesh(wing, cloth, [k * 0.31, 0.64, -0.24], [0, k * 0.12, 0]))
    for (const [z, t] of [[0.26, 0], [-0.26, 0.18]]) { const leg = cyl(0.026, 0.014, 0.2, 14); g.add(s.mesh(leg, wood, [k * 0.27, 0.1, z - t * 0.1], [t, 0, 0])) }
  }
  const pil = softBox(0.4, 0.4, 0.13, 0.062, 6), q = pil.attributes.position; for (let i = 0; i < q.count; i++) { const e = Math.hypot(q.getX(i), q.getY(i)) / 0.28; q.setZ(i, q.getZ(i) * (1.25 - 0.75 * e * e * 0.5)) } pil.computeVertexNormals()
  g.add(s.mesh(pil, s.mats.surface('linen', { color: '#d9c9a8' }), [0.02, 0.66, -0.13], [-0.3, 0.1, 0.12]))
  return g
}

// ---- floor -----------------------------------------------------------------------------------------------

/**
 * Every 2 1/4 inch strip as its own board: random lengths, own piece of grain, own tone, a hair of tilt so reflections break
 * from board to board. Vertex alpha is the distance to the nearest end joint; the seams are drawn by SEAMS below.
 */
function strips(tone: number): THREE.BufferGeometry {
  const w = 0.0572, r = rng(77), P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], n = Math.ceil((R[3] - R[0]) / w)
  for (let i = 0; i < n; i++) {
    const x0 = R[0] + i * w - 0.0003, x1 = x0 + w + 0.0006; let z = R[2] - r() * 0.9
    while (z < R[5]) {
      const L = 0.32 + r() ** 1.3 * 1.15, z1 = z + L, zm = z + L / 2, v = 1 + (r() - 0.5) * tone, warm = (r() - 0.5) * tone * 0.35, k = [v * (1 + warm * 0.4), v, v * (1 - warm)], u = r() * 2.4, q = r() * 0.6, dir = r() < 0.5 ? 1 : -1, tx = (r() - 0.5) * 0.012, tz = (r() - 0.5) * 0.004
      for (const [a, b, da, db] of [[z, zm, 0, L / 2], [zm, z1, L / 2, 0]]) if (b > R[2]) for (const [x, zz, d] of [[x0, b, db], [x1, b, db], [x1, a, da], [x0, b, db], [x1, a, da], [x0, a, da]]) { P.push(x, 0, zz); N.push(tx, 1, tz); U.push(zz * dir + u, x + q); C.push(...k, d) }
      z = z1
    }
  }
  const g = new THREE.BufferGeometry(); for (const [k, d, c] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 4]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(d, c))
  return g
}
/** Joints between boards: lines that fade below a pixel instead of breaking into dots. */
const SEAMS = (width: number, dark: number) => `{ float u=abs(fract((W.x+2.6)/.0572+.5)-.5)*.0572, sm=max(hair(u,${width}),hair(vColor.a,${(width * 1.2).toFixed(5)})*.9); c*=mix(1.,${dark},sm); R*=1.+.6*sm; }`

function floors(s: Stage, style?: string) {
  const m = s.mats, layer = (name: RecipeName, o: SurfaceOptions, y: number, tone: number) => { const f = s.mesh(strips(tone), m.copy(m.surface(name, { ...o, vertexColors: true })), [0, y, 0]); f.castShadow = false; return f }
  const wear = (f: THREE.Mesh, glsl: string) => { weather(f.material as LitMaterial, glsl, WORLD_NOISE); return f }
  const old = wear(s.add(layer('stripOld', {}, 0, 0.34)), WORN + SEAMS(0.0008, 0.22))
  const raw = wear(s.wipe(layer('stripRaw', {}, 0.001, 0.26), { dir: [1, 0, 0], range: [-2.62, 2.62], in: [0.1, 0.52], rough: 0.004 }), SEAMS(0.0005, 0.5))
  const fin = wear(s.wipe(layer('stripNatural', FINISH[style ?? 'natural'] ?? {}, 0.002, 0.3), { dir: [0, 0, 1], range: [-2.92, 2.92], in: [0.6, 0.88], rough: 0.02, scale: 3 }), SEAMS(0.0005, 0.42))
  mirror(s, [fin], 0.002)
  // felt under the boards: a hairline crack between two of them must not show daylight
  s.add(s.mesh(plane(5.3, 5.9, 'y'), m.plain({ color: '#3a2a1c', rough: 1 }), [0, -0.004, 0]))
  stills(s).flat(old, 'y'); stills(s).flat(fin, 'y')
  const fm = fin.material as LitMaterial
  // freshly rolled finish is wet and glossy, then cures to satin
  s.tween((p) => { fm.roughness = lerp(0.5, 1, seg(p, 0.88, 0.96)); old.visible = p < 0.525; if (p > 0.885) raw.visible = false })
}

/** Two generations of traffic: a grey track from the camera side to the hearth, a rug's ghost, dog scratches, a planter's water stain. */
const WORN = /* glsl */ `
vec2 p=W.xz; float l=luma(c); float n1=w2(p,1.6,5,11), n2=w2(p*vec2(3.2,.8),4.,4,23), n3=w2(p*vec2(6.,.6),9.,3,31);
vec2 bd=vec2(floor((p.x+2.6)/.0572),0.); bd.y=floor((p.y+h3(ivec2(int(bd.x),1),S).x*.8)/.8); float bv=h3(ivec2(bd),S).y-.5;
float base=ss(.42,.66,w2(p,.7,4,41)+.10*bv); c=mix(c,c*vec3(1.16,1.12,1.06)+vec3(.018,.014,.008),base*.6);
// unfaded rectangle where a rug used to lie
vec2 rp=abs(p-vec2(-.62,-.62))-vec2(1.15,.85); float rug=1.-ss(-.02,.03,max(rp.x,rp.y)); c=mix(c*vec3(1.08,1.07,1.05),c*vec3(.78,.72,.68),rug*.6);
// traffic
float cx=.62+.55*sin(p.y*.62+.5); float path=1.-ss(.10,1.05,abs(p.x-cx)+.65*(n1-.5)); path=max(path,(1.-ss(.2,1.15,length((p-vec2(.3,-2.0))*vec2(.62,1.25))+.6*(n1-.5)))*.95); path=max(path,(1.-ss(.1,1.,length((p-vec2(-1.75,1.25))*vec2(1.2,.8))+.6*(n1-.5)))*.85); path=max(path,.55*(1.-ss(.0,.9,p.x+2.7+.5*(n1-.5))));
float bare=ss(.34,.92,path+.45*(n2-.5)+.4*(n3-.5)+.30*bv); vec3 grey=vec3(l*1.75+.045)*vec3(1.,.90,.77); c=mix(c,grey,bare*.86); c=mix(c,c*vec3(.58,.55,.52),bare*ss(.48,.78,n3+.3*bv)*.6);
// finish lifting at the edge of the track
float edge=ss(.12,.4,path)*(1.-ss(.5,.85,path)); c=mix(c,vec3(l*1.45+.045)*vec3(1.05,.88,.68),edge*ss(.55,.63,n3+.25*(n2-.5))*.65);
// scratches and dog tracks
float sc=0.; for(int i=0;i<44;i++){ vec3 h=h3(ivec2(i,3),9), g=h3(ivec2(i,5),9); vec2 o=vec2(mix(-2.3,2.3,h.x),mix(-2.4,2.7,h.y)); float a=1.5708+(g.x-.5)*(i<26?1.1:1.9), L=.08+.4*g.y*g.y; vec2 d=vec2(cos(a),sin(a)), q=p-o; float t=dot(q,d), u=dot(q,vec2(-d.y,d.x))-.05*sin(t*4.+h.z*6.)*(g.z-.3); float s1=hair(u,.0005+.0009*g.z)*ss(L,L*.6,abs(t)); if(i%3==0) s1=max(s1,max(hair(u-.008-.02*g.x+.03*t,.0006)*ss(L*.7,L*.4,abs(t-.05)),hair(u+.013-.02*t,.0005)*.7*ss(L*.5,L*.2,abs(t+.06)))); sc=max(sc,s1*(.45+.55*h.z)); }
c=mix(c,vec3(l*1.7+.12)*vec3(1.,.88,.72),sc*.8);
vec3 dn=worley(p/8.+.5,ivec2(88),61); c=mix(c,c*.35,(1.-ss(.05,.12,dn.x))*step(.86,dn.z)*.8);
// planter water stain: black iron-oak reaction with a tide line
vec2 wp=(p-vec2(-1.30,.95))*vec2(1.,.80); float wd=length(wp)+.20*(w2(p,2.6,4,71)-.5)+.03*(n3-.5)+.02*bv; float blot=1.-ss(.14,.32,wd); c=mix(c,vec3(.052,.040,.032)*(.6+1.1*l/.2),blot*.9); c=mix(c,vec3(.035,.026,.020),line(wd-.245,.004,.022)*.7); c=mix(c,grey*1.15,line(wd-.335,.02,.05)*.4);
wd=length((p-vec2(-.52,1.02))*vec2(1.,.9))+.06*(n1-.5); c=mix(c,vec3(.06,.045,.035),line(wd-.11,.005,.014)*.9*ss(.3,.6,n1));
Ra=clamp(.38+.46*bare+.2*base*(1.-bare)+.3*blot+.14*(n2-.5),.24,.95); Ra=mix(Ra,.32,rug*(1.-bare)*.6);`

// ---- crew ---------------------------------------------------------------------------------------------------

/** Drum floor sander: cast housing, belt guard, motor, bail handle and cloth dust bag. Drum at the origin, operator toward +z. */
function drumSander(s: Stage): THREE.Group {
  const g = new THREE.Group(), al = s.mats.surface('brushed', { color: '#b4b8ba', rough: 1.7 }), red = s.mats.plain({ color: '#a8261d', rough: 0.35, clearcoat: 0.5 }), k = s.mats.plain({ color: '#1c1d1f', rough: 0.6 })
  const hood = extrude([[-0.2, 0.03], [0.2, 0.03], [0.2, 0.12], [0.16, 0.24], [0.06, 0.29], [-0.08, 0.27], [-0.17, 0.18], [-0.2, 0.1]], 0.3, { bevel: 0.014 }); hood.rotateY(Math.PI / 2)
  g.add(s.mesh(merge([hood, at(cyl(0.1, 0.1, 0.05, 32, 'x', 0.012), 0.17, 0.13, 0.05), at(cyl(0.075, 0.075, 0.05, 28, 'x', 0.012), 0.17, 0.3, 0.05), at(box(0.045, 0.2, 0.13, { bevel: 0.012 }), 0.17, 0.21, 0.05), at(cyl(0.085, 0.085, 0.26, 32, 'x', 0.014), 0.01, 0.34, 0.03)]), al))
  g.add(s.mesh(merge([at(softBox(0.13, 0.09, 0.12, 0.02), 0, 0.45, 0.03), pipe([[0, 0.2, 0.2], [0, 0.42, 0.27], [0, 0.86, 0.36], [0, 0.98, 0.3], [0, 0.9, 0.22]], 0.031, 0.09, 16), at(cyl(0.035, 0.035, 0.04, 20), 0, 0.88, 0.36)]), red))
  g.add(s.mesh(merge([at(cyl(0.07, 0.07, 0.035, 24, 'x', 0.006), 0.12, 0.07, 0.28), at(cyl(0.07, 0.07, 0.035, 24, 'x', 0.006), -0.12, 0.07, 0.28), at(cyl(0.012, 0.012, 0.3, 10, 'x'), 0, 0.07, 0.28), at(cyl(0.014, 0.014, 0.42, 14, 'x'), 0, 0.92, 0.42), at(box(0.3, 0.05, 0.03, { bevel: 0.008 }), 0, 0.06, -0.2), at(box(0.05, 0.05, 0.06, { bevel: 0.005 }), 0, 0.92, 0.4)]), k))
  const bag = lathe([[0, 0], [0.07, 0.015], [0.12, 0.09], [0.125, 0.24], [0.1, 0.4], [0.055, 0.52], [0.034, 0.56], [0.036, 0.6]], 40), q = bag.attributes.position
  for (let i = 0; i < q.count; i++) { const a = Math.atan2(q.getZ(i), q.getX(i)), y = q.getY(i), f = 1 + 0.06 * Math.sin(a * 5 + y * 6) * (y / 0.6) + 0.03 * Math.sin(a * 9 - y * 14); q.setX(i, q.getX(i) * f); q.setZ(i, q.getZ(i) * f * 0.82) } bag.computeVertexNormals()
  g.add(s.mesh(bag, s.mats.surface('linen', { color: '#cdbd98' }), [-0.13, 0.3, 0.33], [0.05, 0, -0.16]))
  g.add(s.mesh(tube([[0, 0.9, 0.4], [0.06, 0.55, 0.52], [0.1, 0.06, 0.7], [0.0, 0.008, 1.0], [0.25, 0.008, 1.45], [0.15, 0.008, 1.9]], 0.007), k))
  return g
}
/** Lambswool T-bar for finish. */
function tBar(s: Stage): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(softBox(0.46, 0.045, 0.09, 0.02), s.mats.surface('boucle', { color: '#efe9da', scale: 0.4 }), [0, 0.024, 0]), s.mesh(box(0.45, 0.02, 0.05, { bevel: 0.004 }), s.mats.plain({ color: '#2d5f8b', rough: 0.45 }), [0, 0.053, 0]), s.mesh(at(cyl(0.012, 0.012, 1.45, 14), 0, 0.72, 0.36, 0.5), s.mats.surface('pine')))
  return g
}
function crew(s: Stage) {
  const sander = drumSander(s), bar = tBar(s); fuse(s, sander); fuse(s, bar); s.add(sander); s.add(bar)
  s.tween((p) => {
    // up and down the strips, stepping east with the sanded edge
    sander.visible = p > 0.105 && p < 0.515; const k = seg(p, 0.1, 0.52), x = lerp(-2.62, 2.62, k)
    sander.position.set(Math.min(2.38, Math.max(-2.4, x - 0.14)), 0, -0.35 - 1.35 * Math.cos(k * 34)); sander.rotation.y = 0.05 * Math.sin(k * 34)
    bar.visible = p > 0.605 && p < 0.875; const q = seg(p, 0.6, 0.88); bar.position.set(lerp(-0.1, -1.75, q) + lerp(1.8, 0.6, q) * Math.sin(q * 26), 0, lerp(-2.9, 2.92, q)); bar.rotation.y = 0.25 * Math.cos(q * 26)
  })
}

/** What the windows look at: a side yard with a hedge and old trees. */
function garden(s: Stage, density: number) {
  const g = new THREE.Group(); s.add(g)
  g.add(s.mesh(plane(60, 60, 'y'), s.mats.surface('grass'), [-33, -0.6, 0]))
  for (const [x, z, h, c, sd] of [[-11, -5, 8, 3, 3], [-13.5, 1.8, 9, 3.4, 5], [-18, -9, 11, 4.4, 9], [-20, 8, 11, 4.6, 14], [-9.5, 6, 6.5, 2.4, 22]] as const) g.add(tree(s, [x, -0.6, z], h, c, sd, density, undefined, 0.42))
  woods(s, Array.from({ length: 11 }, (_, i) => ({ c: [-27 - (i % 3) * 2, 2 + (i % 4) * 0.6, -26 + i * 4.8] as V3, r: [2.6, 4.4 + (i % 3), 3.2] as V3 })), { density, parent: g })
  foliage(s, Array.from({ length: 6 }, (_, i) => ({ c: [-6.4, 0.0, -4.4 + i * 1.5] as V3, r: [0.75, 0.85, 0.9] as V3, n: 80 })), 0.22, ['#4d6b2c', '#5d7d33', '#3f5a24'], { density, parent: g, twigs: true, core: '#1d2a12' })
  fuse(s, g); skylit(g, 1.6, 3.4)
}
