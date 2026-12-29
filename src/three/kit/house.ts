import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, mergeGeometries, metricUV, molding, pipe, plane, rng, tube, wall, type V3 } from './geo'
import { doorSlab, type Opening } from './envelope'
import { lerp, type FieldItem, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { HOUSE, PLAN, SKYLIGHT } from '../scenes/house-plan'

/**
 * The house shell in world coordinates: brick front, lapped vinyl on the other three sides, shingled gable roof,
 * and an east gable that comes apart. Walls are drawn in face frames: u along the wall (left to right seen from
 * outside), y up in world height, w out of the wall.
 */
const [WX, EX] = HOUSE.x, [NZ, SZ] = HOUSE.z
export const PITCH = (HOUSE.ridge - 5.95) / SZ
export const roofY = (z: number) => HOUSE.ridge - PITCH * Math.abs(z)
const TH = Math.atan(PITCH), EAVE = 5.22, EAVE_Y = roofY(EAVE), RAKE = 0.27, LAP = 0.1016, LAP0 = -0.01
/** Joints of the removable gable panels, on siding course lines: kitchen/basement, bath/kitchen, top of bath */
const Y1 = LAP0, Y2 = LAP0 + 30 * LAP, Y3 = LAP0 + 57 * LAP

export type Side = 'n' | 's' | 'e' | 'w'
const M4 = (p: V3, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(...p)
const FACE: Record<Side, THREE.Matrix4> = { s: M4([0, 0, SZ]), n: M4([0, 0, NZ], Math.PI), e: M4([EX, 0, 0], Math.PI / 2), w: M4([WX, 0, 0], -Math.PI / 2) }
/** Opening given along the wall in world x (n, s) or world z (e, w), to face coordinates */
const local = (s: Side, [a, y0, b, y1]: Opening): Opening => (s === 'n' || s === 'e' ? [-b, y0, -a, y1] : [a, y0, b, y1])
/** Openings of the three remodeled rooms on the rear wall, world x */
const plan = (id: keyof typeof PLAN) => { const { origin: o, room, north } = PLAN[id], f = (q: Opening): Opening => [o[0] + room[0] + q[0], o[1] + q[1], o[0] + room[0] + q[2], o[1] + q[3]]; return { windows: north.windows.map(f), doors: north.doors.map(f) } }

// ---- materials -----------------------------------------------------------------------------------------

/** Add to a lit material's fragment shader after three has gathered all light. Vertex colours are clamped: MSAA extrapolates them on edge-on slivers. */
function relight(m: LitMaterial, key: string, body: string, pars = '') {
  const base = m.onBeforeCompile, was = m.customProgramCacheKey.call(m)
  m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=clamp(diffuseColor.rgb,0.,1.);').replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${pars}`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${body}`) }
  m.customProgramCacheKey = () => was + key
  return m
}
/** The sky dome is all lawn below the horizon; paving, brick and mulch near the house make the real bounce light neutral. */
const NEUTRAL = '{ vec3 c=reflectedLight.indirectDiffuse; float g=max(0.,c.g-max(c.r,c.b))/max(c.g,1e-4); reflectedLight.indirectDiffuse=mix(c,dot(c,vec3(.3,.55,.15))*vec3(1.05,1.,.95),clamp(g*5.,0.,1.)); }'
/** Window panes mirror the trees and gardens across the street instead of an even horizon. */
const PANE_PARS = `float pH(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float pN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(pH(i),pH(i+vec2(1.,0.)),f.x),mix(pH(i+vec2(0.,1.)),pH(i+1.),f.x),f.y); }`
const PANE = `
#ifdef USE_ENVMAP
{ vec3 rw=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix), up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz; float az=atan(rw.x,rw.z)*7.+(vWipePos.x+vWipePos.z)*.22;
float day=dot(getIBLRadiance(up,up,1.),vec3(.33)), y=rw.y+vWipePos.y*.012; vec2 q=vec2(az,y*8.); float n=pN(q*1.6)*.45+pN(q*4.1+3.)*.3+pN(q*9.7+7.)*.25;
float top=.05+.42*pN(vec2(az*.55,3.))*pN(vec2(az*1.7,9.))+.1*pN(vec2(az*2.9,5.)), t=smoothstep(.03,-.03,y-top-(n-.5)*.2);
vec3 leaf=mix(vec3(.05,.058,.04),vec3(.30,.31,.17),smoothstep(.42,.78,n)); vec3 lawn=mix(vec3(.20,.22,.12),vec3(.30,.31,.24),pN(vec2(az*.8,y*22.))); leaf=mix(leaf,lawn,smoothstep(-.03,-.07,y+(n-.5)*.03));
reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,leaf*day*material.specularColorBlended,t); }
#endif
`

export type Mats = ReturnType<typeof houseMats>
export function houseMats(stage: Stage) {
  const m = stage.mats
  const film = m.copy(m.surface('paneGlass', { color: '#8e9599' })); Object.assign(film, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); film.userData.glass = true; relight(film, 'pane', PANE, PANE_PARS)
  const nook = m.adopt(new THREE.MeshStandardMaterial({ color: '#3a342c', roughness: 0.95, metalness: 0, emissive: '#ffa95c', emissiveMap: glowMap(), emissiveIntensity: 0, envMapIntensity: 0.35 }))
  const drape = m.adopt(new THREE.MeshStandardMaterial({ color: '#b9b2a4', roughness: 0.95, metalness: 0, side: THREE.DoubleSide, emissive: '#ffc48a', emissiveIntensity: 0, envMapIntensity: 0.5 }))
  const bulb = m.copy(m.plain({ color: '#efe6d2', rough: 0.4, emissive: '#ffb765', emissiveIntensity: 0 }))
  const shell = m.adopt(new THREE.MeshStandardMaterial({ color: '#c9c3b8', roughness: 0.95, metalness: 0, emissive: '#d8cfc2', emissiveIntensity: 0.16, envMapIntensity: 0.4 }))
  nook.name = 'nook'; drape.name = 'drape'; bulb.name = 'bulb'; shell.name = 'shell'
  return {
    white: relight(m.plain({ color: '#efeee9', rough: 0.42 }), 'neutral', NEUTRAL), sash: m.plain({ color: '#eceae4', rough: 0.36 }), siding: relight(m.surface('vinylLap', { color: '#e5dfd0', vertexColors: true }), 'neutral', NEUTRAL),
    brick: m.surface('brickFace'), unit: m.surface('brickUnit'), mortar: m.plain({ color: '#a99d8e', rough: 0.95 }), shutter: m.plain({ color: '#141917', rough: 0.4 }), iron: m.plain({ color: '#141516', rough: 0.45, metal: 0.4 }),
    door: m.plain({ color: '#0f1413', rough: 0.24, clearcoat: 0.7 }), brass: m.surface('brushed', { color: '#c8a35a', rough: 0.8 }), concrete: m.surface('concrete', { k: [0.15, 0.08, 0, 0] }),
    roof: relight(m.surface('granules', { color: '#77716c', vertexColors: true }), 'clamp', ''), tab: m.surface('granules'), stone: m.surface('bluestone'), osb: m.surface('osb'), bronze: m.plain({ color: '#2e2b28', rough: 0.45, metal: 0.5 }),
    ceiling: relight(m.plain({ color: '#c3dbe0', rough: 0.5 }), 'neutral', NEUTRAL), clay: m.plain({ color: '#a4583b', rough: 0.85 }), film, nook, drape, bulb, shell,
  }
}
/** Warm room seen through a window at night: four variations side by side, brighter around a lamp. */
let _glow: THREE.DataTexture | null = null
function glowMap() {
  if (_glow) return _glow
  const n = 32, d = new Uint8Array(n * 4 * n * 4), r = rng(4), v = [0, 1, 2, 3].map(() => [0.25 + r() * 0.5, 0.55 + r() * 0.25, 0.25 + r() * 0.2, 0.2 + r() * 0.5])
  for (let y = 0; y < n; y++) for (let x = 0; x < n * 4; x++) { const q = v[x >> 5], u = (x % n) / n, t = y / n; let k = 0.3 + 0.3 * t + 0.75 * Math.exp(-((u - q[0]) ** 2 * 14 + (t - q[1]) ** 2 * 16)); if (t < q[2] && u > q[3] - 0.2 && u < q[3] + 0.45) k *= 0.35; if (t < 0.1) k *= 0.5; const i = (y * n * 4 + x) * 4; d[i] = Math.min(255, k * 235); d[i + 1] = Math.min(255, k * 215); d[i + 2] = Math.min(255, k * 185); d[i + 3] = 255 }
  _glow = new THREE.DataTexture(d, n * 4, n); _glow.colorSpace = THREE.SRGBColorSpace; _glow.magFilter = _glow.minFilter = THREE.LinearFilter; _glow.needsUpdate = true
  return _glow
}
const WARM = new THREE.Color('#ffb878')
/** Evening lights of the exterior scene: 0 = daytime, 1 = lamps on and rooms lit. Works on any group that holds the house. */
export function setHouseGlow(root: THREE.Object3D, k: number) {
  const base: Record<string, number> = { nook: 1.35, drape: 0.42, bulb: 16, shell: 0.3 }
  root.traverse((o) => { const m = (o as THREE.Mesh).material as LitMaterial | undefined; if (m && !Array.isArray(m) && m.name in base) { m.emissiveIntensity = m.name === 'shell' ? lerp(0.16, base.shell, k) : base[m.name] * k; if (m.name === 'shell') m.emissive.set('#d8cfc2').lerp(WARM, k) } })
}

// ---- collecting geometry ---------------------------------------------------------------------------------

/** Gathers geometry per material, so a whole house is a dozen draw calls. */
export class Kit {
  private parts = new Map<LitMaterial, THREE.BufferGeometry[]>()
  private lapped = new Map<LitMaterial, THREE.BufferGeometry[]>()
  units: FieldItem[] = []
  constructor(readonly stage: Stage, readonly m: Mats, readonly base = new THREE.Matrix4()) {}
  add(mat: LitMaterial, g: THREE.BufferGeometry, f?: THREE.Matrix4) { if (f) g.applyMatrix4(f); g.applyMatrix4(this.base); const l = this.parts.get(mat); if (l) l.push(g); else this.parts.set(mat, [g]); return this }
  /** Geometry with vertex colours (laps) */
  laps(mat: LitMaterial, g: THREE.BufferGeometry, f?: THREE.Matrix4) { if (f) g.applyMatrix4(f); g.applyMatrix4(this.base); const l = this.lapped.get(mat); if (l) l.push(g); else this.lapped.set(mat, [g]); return this }
  /** One loose brick, face coordinates */
  brick(f: THREE.Matrix4, p: V3, s: V3 = [1, 1, 1], rz = 0, rx = 0) { const m = new THREE.Matrix4().copy(this.base).multiply(f).multiply(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(1, 1, 1))), q = new THREE.Vector3().setFromMatrixPosition(m), e = new THREE.Euler().setFromRotationMatrix(m), i = this.units.length; this.units.push({ p: [q.x, q.y, q.z], r: [e.x, e.y, e.z], s, color: ['#ffffff', '#e2cfc6', '#c9aba0', '#f4d9c8', '#a98a82'][(i * 7 + (i >> 2)) % 5] }) }
  build(parent: THREE.Object3D = this.stage.group) {
    const out: THREE.Mesh[] = [], put = (g: THREE.BufferGeometry, m: LitMaterial) => { const o = this.stage.mesh(g, m); if (m.name === 'bulb' || m.name === 'nook') o.castShadow = false; parent.add(o); out.push(o) }
    this.parts.forEach((l, m) => put(merge(l), m)); this.lapped.forEach((l, m) => put(mergeGeometries(l)!, m))
    if (this.units.length) this.stage.field(box(0.0635, 0.194, 0.1, { bevel: 0.0035 }), this.m.unit, this.units, { uvJitter: [0.8, 0.8] }, parent)
    return out
  }
}

/** Box given by its two corners */
const slab = (a: V3, b: V3, bevel = 0.002) => at(box(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]), { bevel }), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
/** Trim profile [out, up] running along u */
const run = (profile: [number, number][], u0: number, u1: number, y: number, w = 0) => at(molding(profile.map(([a, b]) => [-a, b] as [number, number]).reverse(), u1 - u0, 'x'), u0, y, w)
const CROWN: [number, number][] = [[0, 0], [0.018, 0], [0.024, 0.018], [0.05, 0.04], [0.078, 0.075], [0.088, 0.08], [0.088, 0.1], [0, 0.1]]

export interface LapOptions {
  /** Left and right limit at height y */
  u: (y: number) => [number, number]
  y: [number, number]
  /** Height of any course line, exposure, and how far the butt edge stands out */
  grid?: number; e?: number; lip?: number
  cut?: Opening[]
  /** Length of the panels; adds the thin overlap line where two meet */
  seam?: number
  shade?: number
}
/** Overlapping courses: vinyl or wood siding, shingle layers. Real wedges, with the shadow under each butt in vertex colour. */
export function laps(o: LapOptions): THREE.BufferGeometry {
  const { grid = LAP0, e = LAP, lip = 0.015, shade = 0.36 } = o, [y0, y1] = o.y, P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [], nl = Math.hypot(lip, e), n: V3 = [0, lip / nl, e / nl]
  const quad = (v: [number, number, number, number][], nn: V3) => { const s = P.length / 3; for (const [a, b, c, k] of v) { P.push(a, b, c); N.push(...nn); U.push(a, b - c); C.push(k, k, k) } I.push(s, s + 1, s + 2, s, s + 2, s + 3) }
  for (let i = Math.floor((y0 - grid) / e + 1e-6); grid + i * e < y1 - 1e-5; i++) {
    const b = grid + i * e, lo = Math.max(b, y0), hi = Math.min(b + e, y1); if (hi - lo < 1e-4) continue
    const w = (y: number) => lip * (1 - (y - b) / e) + 0.001, sh = (y: number) => { const f = (y - b) / e; return f < 0.8 ? 1 : lerp(1, shade, ((f - 0.8) / 0.2) ** 1.5) }
    const cuts = (o.cut ?? []).filter((c) => c[3] > lo && c[1] < hi), ys = [...new Set([lo, hi, b + 0.8 * e, b + 0.92 * e, ...cuts.flatMap((c) => [c[1], c[3]])])].filter((y) => y >= lo && y <= hi).sort((p, q) => p - q)
    const j = Math.floor(i / 2), off = (Math.sin(j * 91.7) * 0.5 + 0.5) * (o.seam ?? 1)
    for (let k = 1; k < ys.length; k++) {
      const a = ys[k - 1], c = ys[k]; if (c - a < 1e-5) continue
      const [l0, r0] = o.u(a), [l1, r1] = o.u(c); if (r0 - l0 < 1e-3) continue
      let spans: [number, number, number, number][] = [[l0, r0, l1, Math.max(l1, r1)]]
      for (const q of cuts) if (q[1] < (a + c) / 2 && q[3] > (a + c) / 2) spans = spans.flatMap((s) => { const out: typeof spans = []; if (q[0] > s[0]) out.push([s[0], Math.min(s[1], q[0]), s[2], Math.min(s[3], q[0])]); if (q[2] < s[1]) out.push([Math.max(s[0], q[2]), s[1], Math.max(s[2], q[2]), s[3]]); if (q[0] <= s[0] && q[2] >= s[1]) return []; return out })
      const under = a === lo ? w(lo) : 0
      const put = (s: [number, number, number, number], d = 1) => { quad([[s[0], a, w(a), sh(a) * d], [s[1], a, w(a), sh(a) * d], [s[3], c, w(c), sh(c) * d], [s[2], c, w(c), sh(c) * d]], n); if (under) quad([[s[0], a, 0, 0.44], [s[1], a, 0, 0.44], [s[1], a, under, 0.44], [s[0], a, under, 0.44]], n) /* lit like the face: a sub-pixel dark lip would alias into dashes */ }
      for (const s of spans) {
        if (s[1] - s[0] < 1e-3) continue
        let x = Math.max(s[0], s[2]); const end = Math.min(s[1], s[3])
        if (o.seam) for (let q = Math.ceil((x - off) / o.seam) * o.seam + off; q < end - 0.15; q += o.seam) { if (q - x < 0.15) continue; put([x === Math.max(s[0], s[2]) ? s[0] : x, q - 0.0012, x === Math.max(s[0], s[2]) ? s[2] : x, q - 0.0012]); put([q - 0.0012, q + 0.0012, q - 0.0012, q + 0.0012], 0.62); x = q + 0.0012 }
        put(x === Math.max(s[0], s[2]) ? s : [x, s[1], x, s[3]])
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I)
  return g
}

// ---- windows ----------------------------------------------------------------------------------------------

export interface WinOptions { brick?: boolean; shutters?: number; cover?: 'drape' | 'blind' | 'none'; cols?: number; rows?: number; seed?: number; nook?: number | false; sash?: boolean; /** No casing: only the unit */ bare?: boolean; simple?: boolean; single?: boolean }
/** Double-hung window in a face frame: casing or brickmould, sashes with real muntins, glass, and something behind it. */
export function win(k: Kit, f: THREE.Matrix4, op: Opening, o: WinOptions = {}) {
  const { m } = k, [u0, y0, u1, y1] = op, W = u1 - u0, H = y1 - y0, cx = (u0 + u1) / 2, cols = o.cols ?? 3, rows = o.rows ?? 2, bv = o.simple ? 0 : 0.003, seed = o.seed ?? 0, A = (g: THREE.BufferGeometry, mat: LitMaterial = m.white) => k.add(mat, g, f)
  if (o.brick) { // brickmould inside the masonry opening, soldier lintel, sloped rowlock sill
    for (const x of [u0 + 0.025, u1 - 0.025]) A(slab([x - 0.025, y0, -0.09], [x + 0.025, y1, -0.012], 0.006))
    A(slab([u0, y1 - 0.05, -0.09], [u1, y1, -0.012], 0.006)); A(slab([u0, y0, -0.1], [u1, y0 + 0.035, 0.004], 0.004))
    const n = Math.round((W + 0.02) / 0.0735), d = (W + 0.02) / n
    for (let i = 0; i < n; i++) k.brick(f, [u0 - 0.01 + (i + 0.5) * d, y0 - 0.052, -0.008], [d / 0.0735, 0.47, 1.15], 0, 0.16)
    A(slab([u0 - 0.01, y0 - 0.098, -0.05], [u1 + 0.01, y0 - 0.008, 0.032], 0), m.mortar)
  } else if (!o.bare) { // flat casing over the siding with sill and drip cap
    const c = 0.09, t = 0.034
    for (const x of [u0 - c / 2, u1 + c / 2]) A(slab([x - c / 2, y0, 0], [x + c / 2, y1, t], bv))
    A(slab([u0 - c, y1, 0], [u1 + c, y1 + 0.105, t + 0.004], bv)); A(slab([u0 - c - 0.02, y1 + 0.105, 0], [u1 + c + 0.02, y1 + 0.127, t + 0.026], bv))
    if (y0 > HOUSE.floor.basement + 0.1 && Math.abs(y0) > 0.02) A(slab([u0 - c - 0.015, y0 - 0.045, 0], [u1 + c + 0.015, y0, t + 0.03], bv + 0.002))
  }
  if (o.sash === false) { for (const x of [u0 + 0.008, u1 - 0.008]) A(slab([x - 0.008, y0, -0.08], [x + 0.008, y1, 0.03], 0)); A(slab([u0, y1 - 0.016, -0.08], [u1, y1, 0.03], 0)); if (y0 > -2.8 && y0 !== 0) A(slab([u0, y0, -0.08], [u1, y0 + 0.016, 0.03], 0)); return }
  const a = u0 + (o.brick ? 0.048 : 0.012), b = u1 - (o.brick ? 0.048 : 0.012), q0 = y0 + (o.brick ? 0.035 : 0.012), q1 = y1 - (o.brick ? 0.048 : 0.012), mid = (q0 + q1) / 2, w0 = o.brick ? -0.062 : -0.03
  if (!o.brick) { for (const x of [u0 + 0.007, u1 - 0.007]) A(slab([x - 0.007, y0, -0.12], [x + 0.007, y1, 0.02], 0)); A(slab([u0, y0, -0.12], [u1, y0 + 0.014, 0.02], 0)); A(slab([u0, y1 - 0.014, -0.12], [u1, y1, 0.02], 0)) }
  const sash = (ya: number, yb: number, w: number, foot: number) => {
    const s = 0.042, B = (p: V3, q: V3, bb = bv) => A(slab(p, q, bb), m.sash)
    B([a, ya, w - 0.034], [a + s, yb, w]); B([b - s, ya, w - 0.034], [b, yb, w]); B([a + s, ya, w - 0.034], [b - s, ya + foot, w]); B([a + s, yb - 0.036, w - 0.034], [b - s, yb, w])
    const gx0 = a + s, gx1 = b - s, gy0 = ya + foot, gy1 = yb - 0.036
    for (let i = 1; i < cols; i++) { const x = lerp(gx0, gx1, i / cols); B([x - 0.0095, gy0, w - 0.024], [x + 0.0095, gy1, w - 0.004], o.simple ? 0 : 0.004) }
    for (let i = 1; i < rows; i++) { const y = lerp(gy0, gy1, i / rows); B([gx0, y - 0.0095, w - 0.0235], [gx1, y + 0.0095, w - 0.0045], o.simple ? 0 : 0.004) }
    k.add(m.film, metricUV(at(new THREE.PlaneGeometry(gx1 - gx0, gy1 - gy0), cx + seed * 0.0001, (gy0 + gy1) / 2, w - 0.014, (Math.sin(seed * 9.1 + ya) * 0.004), Math.sin(seed * 5.3 + yb) * 0.005), 'x', [seed * 0.37, seed * 0.21]), f)
  }
  if (o.single) sash(q0, q1, w0, 0.05); else { sash(mid - 0.018, q1, w0, 0.034); sash(q0, mid + 0.018, w0 - 0.036, 0.062) }
  if (o.nook === false) return
  // a shallow room: back wall with the glow picture, plus reveals
  const D = o.nook ?? 1.1, e = 0.25, v = (seed * 3) % 4, P = (g: THREE.BufferGeometry, uu: [number, number], vv: [number, number]) => { const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, (v + lerp(...uu, uv.getX(i))) / 4, lerp(...vv, uv.getY(i))); k.add(m.nook, g, f) }
  P(at(new THREE.PlaneGeometry(W + 2 * e, H + 2 * e), cx, (y0 + y1) / 2, -D), [0.03, 0.97], [0.03, 0.97])
  P(at(new THREE.PlaneGeometry(D, H + 2 * e), u0 - e, (y0 + y1) / 2, -D / 2 - 0.08, 0, Math.PI / 2), [0.03, 0.06], [0.03, 0.97]); P(at(new THREE.PlaneGeometry(D, H + 2 * e), u1 + e, (y0 + y1) / 2, -D / 2 - 0.08, 0, -Math.PI / 2), [0.94, 0.97], [0.03, 0.97])
  P(at(new THREE.PlaneGeometry(W + 2 * e, D), cx, y1 + e, -D / 2 - 0.08, Math.PI / 2), [0.1, 0.9], [0.9, 0.95]); P(at(new THREE.PlaneGeometry(W + 2 * e, D), cx, y0 - e, -D / 2 - 0.08, -Math.PI / 2), [0.1, 0.9], [0.03, 0.08])
  if (o.cover === 'drape') for (const s of [0, 1]) {
    const cw = W * (0.24 + 0.05 * Math.sin(seed * 3.3 + s)), g = new THREE.PlaneGeometry(cw, H + 0.1, 28, 1), p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) { const t = p.getX(i) / cw; p.setZ(i, Math.sin(t * 34 + seed) * 0.022 + Math.sin(t * 13 + seed * 2) * 0.01) }
    g.computeVertexNormals(); k.add(m.drape, at(g, s ? u1 - cw / 2 - 0.01 : u0 + cw / 2 + 0.01, (y0 + y1) / 2, -0.21), f)
  }
  if (o.cover === 'blind') { const drop = H * (0.32 + 0.34 * Math.abs(Math.sin(seed * 7.7))), n = Math.round(drop / 0.045); for (let i = 0; i < n; i++) k.add(m.drape, at(plane(W - 0.1, 0.05, 'z'), cx, y1 - 0.05 - i * 0.045, -0.19, -0.5), f) }
}

/** Louvered shutter, lower-left corner at the origin. */
function shutter(w: number, h: number): THREE.BufferGeometry {
  const p: THREE.BufferGeometry[] = [], s = 0.052, t = 0.03, mid = h * 0.44, R = (y0: number, y1: number) => p.push(slab([s, y0, 0.006], [w - s, y1, t], 0.002))
  p.push(slab([0, 0, 0.006], [s, h, t], 0.003), slab([w - s, 0, 0.006], [w, h, t], 0.003)); R(0, 0.085); R(h - 0.07, h); R(mid - 0.04, mid + 0.04)
  for (const [a, b] of [[0.085, mid - 0.04], [mid + 0.04, h - 0.07]]) { const n = Math.round((b - a) / 0.042); for (let i = 0; i < n; i++) p.push(at(box(w - 2 * s, 0.05, 0.007, { bevel: 0 }), w / 2, a + ((i + 0.5) * (b - a)) / n, 0.018, -0.62)) }
  return merge(p)
}

// ---- roof ---------------------------------------------------------------------------------------------------

const frame = (o: V3, x: V3, y: V3) => { const X = new THREE.Vector3(...x).normalize(), Y = new THREE.Vector3(...y).normalize(), Z = X.clone().cross(Y); return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(...o) }
const SHADES = ['#8b847c', '#6f6a66', '#a0968a', '#5c5855', '#7d766f', '#938a80']
/** Laminated architectural shingles on one roof plane: lapped base layer plus random-width tabs. u along the eave, y up the slope. */
export function shingles(k: Kit, f: THREE.Matrix4, u: [number, number], len: number, o: { holes?: Opening[]; tabs?: boolean; seed?: number; sheath?: number } = {}) {
  const e = 0.143, holes = o.holes ?? [], r = rng(o.seed ?? 3)
  k.add(k.m.osb, at(wall(u[1] - u[0] - 0.02, len - 0.01, 0.03, holes.map((h) => [h[0] - u[0] - 0.01, h[1], h[2] - u[0] - 0.01, h[3]] as Opening)), u[0] + 0.01, 0.005, -0.02), f)
  k.laps(k.m.roof, laps({ u: () => u, y: [-0.02, len], grid: -0.02, e, lip: 0.009, cut: holes, shade: 0.45 }), f)
  k.add(k.m.bronze, slab([u[0], -0.022, -0.04], [u[1], -0.012, 0.008], 0), f); for (const x of u) k.add(k.m.bronze, slab([x - 0.004, 0, -0.045], [x + 0.004, len, 0.007], 0), f)
  if (o.tabs === false) return
  const items: FieldItem[] = []
  for (let i = 0; i * e < len - 0.05; i++) for (let x = u[0] + r() * 0.25; x < u[1] - 0.06;) {
    const w = Math.min(u[1] - x, 0.12 + r() * 0.2), y = -0.02 + (i + 0.5) * e
    if (!holes.some((h) => x + w > h[0] - 0.05 && x < h[2] + 0.05 && y > h[1] - 0.07 && y < h[3] + 0.07)) items.push({ p: [x + w / 2, y, 0.0085], r: [-0.063, 0, 0], s: [w / 0.2, 1, 1], color: SHADES[Math.floor(r() * SHADES.length)] })
    x += w + 0.06 + r() * 0.24
  }
  const g = new THREE.Group(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(k.base, f)); k.stage.group.add(g)
  const tab = box(0.2, e + 0.002, 0.0052, { bevel: 0 }), nn = tab.attributes.normal as THREE.BufferAttribute; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 0, 1) // butt edges shaded like the face, or they sparkle in the distance
  k.stage.field(tab, k.m.tab, items, { uvJitter: [0.9, 0.9], castShadow: false }, g)
}
/** Folded caps along a ridge from a to b */
export function ridgeCaps(k: Kit, a: V3, b: V3, slope: number) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(), n = Math.floor(L / 0.143), s = Math.tan(slope), h = 0.15, items: FieldItem[] = [], ry = Math.atan2(d.x, d.z)
  const g = extrude([[-h, -h * s + 0.006], [0, 0.006], [h, -h * s + 0.006], [h, -h * s + 0.013], [0, 0.016], [-h, -h * s + 0.013]], 0.3)
  const B = new THREE.Vector3()
  for (let i = 0; i <= n; i++) { const t = (i + 0.4) / (n + 1); B.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t) + 0.014, lerp(a[2], b[2], t)).applyMatrix4(k.base); items.push({ p: [B.x, B.y, B.z], r: [0.022, ry + new THREE.Euler().setFromRotationMatrix(k.base).y, 0], color: SHADES[(i * 5 + (i >> 2)) % SHADES.length] }) }
  k.stage.field(g, k.m.tab, items, { uvJitter: [0.9, 0.9] })
}

// ---- the house ------------------------------------------------------------------------------------------------

const BAY = [-5.2, -2.62, 2.62, 5.2], WINW = 0.96
/** Closed-off sections of the three remodeled rooms on the east gable, face coordinates [u0, y0, u1, y1] (u = -z) */
const PANELS: Opening[] = [[0.85, Y2, 4.8, Y3], [-0.75, Y1, 4.8, Y2], [-3.15, -2.97, 4.8, Y1]]
/** The same rectangles in world [z0, y0, z1, y1], the visible part above ground */
export const PANEL_RECTS: Opening[] = PANELS.map(([a, b, c, d]) => [-c, Math.max(b, -2.56), -a, Math.min(d, 5.62)])
const underRake = (y: number) => (HOUSE.ridge - 0.29 - y) / PITCH

export interface House { mats: Mats; /** bath, kitchen, basement */ panels: THREE.Group[]; section: THREE.Group }

export function buildHouse(stage: Stage): House {
  const m = houseMats(stage), k = new Kit(stage, m)
  front(k); rear(k); gable(k, 'e'); gable(k, 'w'); roof(k); portico(k); chimney(k)
  k.build()
  standIns(stage, m)
  return { mats: m, panels: panels(stage, m), section: section(stage, m) }
}

function front(k: Kit) {
  const { m } = k, f = FACE.s, y0 = -14 / 15, top = 5.6, r1: Opening[] = BAY.map((x) => [x - WINW / 2, 2 / 3, x + WINW / 2, 2.4]), r2: Opening[] = [...BAY.slice(0, 2), 0, ...BAY.slice(2)].map((x) => [x - (x ? WINW / 2 : 0.42), 56 / 15, x + (x ? WINW / 2 : 0.42), 5.2]), door: Opening = [-0.9, -1 / 30, 0.9, 2.4]
  const rel = (o: Opening): Opening => [o[0] + 7, o[1] - y0, o[2] + 7, o[3] - y0]
  k.add(m.brick, at(wall(14, top - y0, 0.11, [...r1, ...r2, door].map(rel)), -7, y0, -0.055), f)
  k.add(m.osb, at(wall(13.8, top - y0, 0.02, [...r1, ...r2, door].map((o) => { const q = rel(o); return [q[0] - 0.1, q[1], q[2] - 0.1, q[3]] as Opening })), -6.9, y0, -0.125), f)
  r1.forEach((o, i) => win(k, f, o, { brick: true, cover: i % 3 === 1 ? 'blind' : 'drape', seed: i + 1 })); r2.forEach((o, i) => win(k, f, o, { brick: true, cover: i % 2 ? 'drape' : 'blind', seed: i + 6 }))
  for (const o of r1) { const n = Math.round((WINW + 0.22) / 0.0735), d = (WINW + 0.22) / n; for (let i = 0; i < n; i++) k.brick(f, [o[0] - 0.11 + (i + 0.5) * d, o[3] + 0.1, -0.041], [d / 0.0735, 1, 1]); k.add(m.mortar, slab([o[0] - 0.11, o[3], -0.05], [o[2] + 0.11, o[3] + 0.2, 0.0035], 0), f) }
  // projecting soldier water table over the foundation
  for (let i = 0, n = 190; i < n; i++) { const u = -7 + (i + 0.5) * (14 / n); if (Math.abs(u) > 1.5) k.brick(f, [u, -0.1, -0.026], [1, 1, 1]) }
  for (const s of [-1, 1]) k.add(m.mortar, slab([s * 1.5, -0.2, -0.05], [s * 7, 0, 0.012], 0), f)
  for (const o of [...r1, ...r2]) { const w = o[2] - o[0] > 0.9 ? 0.44 : 0; if (w) for (const s of [0, 1]) { k.add(m.shutter, at(shutter(w, o[3] - o[1] - 0.01), s ? o[2] + 0.012 : o[0] - w - 0.012, o[1], 0.004), f); for (const y of [o[1] + 0.16, o[3] - 0.18]) k.add(m.iron, slab([s ? o[2] - 0.004 : o[0] - 0.05, y, 0.03], [s ? o[2] + 0.05 : o[0] + 0.004, y + 0.028, 0.038], 0), f) } }
  eave(k, 's', true)
  for (const u of [-6.86, 6.86]) downspout(k, 's', u, -0.5)
  entry(k, door)
}

/** Frieze, soffit, fascia and gutter along a long wall */
function eave(k: Kit, s: Side, dentil: boolean) {
  const { m } = k, f = FACE[s], A = (g: THREE.BufferGeometry, mat = m.white) => k.add(mat, g, f), S = 5.5, fr = dentil ? 5.23 : 5.35
  A(slab([-7.03, fr, 0], [7.03, S, 0.03], 0.003)); A(run(CROWN, -7.05, 7.05, S - 0.1, 0.03))
  if (dentil) { A(slab([-7.04, S - 0.165, 0], [7.04, S - 0.1, 0.042], 0)); for (let i = 0, n = 150; i < n; i++) { const u = -6.98 + (i + 0.5) * (13.96 / n); A(slab([u - 0.024, S - 0.16, 0.04], [u + 0.024, S - 0.105, 0.075], 0)) } A(slab([-7.04, fr, 0.03], [7.04, fr + 0.022, 0.04], 0.003)) }
  A(slab([-7 - RAKE, S, 0], [7 + RAKE, S + 0.014, EAVE - SZ], 0)); A(slab([-7 - RAKE, S - 0.012, EAVE - SZ - 0.024], [7 + RAKE, EAVE_Y - 0.03, EAVE - SZ - 0.002], 0.002))
  const G: [number, number][] = [[0, 0], [0.074, 0], [0.084, 0.016], [0.1, 0.05], [0.102, 0.086], [0.112, 0.1], [0.104, 0.104], [0.092, 0.088], [0.09, 0.052], [0.076, 0.022], [0.068, 0.008], [0.006, 0.008], [0.006, 0.104], [0, 0.104]]
  A(run(G, -7 - RAKE, 7 + RAKE, EAVE_Y - 0.135, EAVE - SZ)); for (const u of [-7 - RAKE, 7 + RAKE]) A(slab([u - 0.002, EAVE_Y - 0.135, EAVE - SZ], [u + 0.002, EAVE_Y - 0.035, EAVE - SZ + 0.1], 0))
}
function downspout(k: Kit, s: Side, u: number, foot: number) {
  const f = FACE[s], w = 0.052, d = 0.075, p = (y: number, z: number): V3 => [u, y, z], B = (a: V3, b: V3) => { const L = Math.hypot(b[1] - a[1], b[2] - a[2]); k.add(k.m.white, at(box(d, L + 0.03, w, { bevel: 0.008, grain: 'y' }), u, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(b[2] - a[2], b[1] - a[1])), f) }
  B(p(EAVE_Y - 0.13, EAVE - SZ + 0.05), p(5.44, EAVE - SZ + 0.05)); B(p(5.44, EAVE - SZ + 0.05), p(5.12, 0.07)); B(p(5.12, 0.07), p(foot + 0.16, 0.07)); B(p(foot + 0.16, 0.07), p(foot + 0.05, 0.26))
  for (const y of [4.7, 2.6, 0.5, ...(foot < -2 ? [-1.4] : [])]) k.add(k.m.white, slab([u - 0.062, y, 0], [u + 0.062, y + 0.024, 0.101], 0), f)
  k.add(k.m.concrete, slab([u - 0.13, foot - 0.03, 0.12], [u + 0.13, foot + 0.035, 0.72], 0.012), f)
}

/** Front door with sidelights and transom */
function entry(k: Kit, op: Opening) {
  const { m } = k, f = FACE.s, A = (g: THREE.BufferGeometry, mat: LitMaterial = m.white) => k.add(mat, g, f), w = -0.06, y0 = op[1]
  A(slab([-0.9, y0, -0.12], [0.9, y0 + 0.035, 0.03], 0.006), m.bronze)
  for (const [a, b] of [[-0.9, -0.84], [-0.52, -0.462], [0.462, 0.52], [0.84, 0.9]]) A(slab([a, y0, -0.12], [b, 2.4, -0.02], 0.004))
  A(slab([-0.9, 2.055, -0.12], [0.9, 2.115, -0.018], 0.004)); A(slab([-0.9, 2.35, -0.12], [0.9, 2.4, -0.02], 0.004))
  A(at(doorSlab(0.918, 2.03, 0.045), -0.459, 0.012, w - 0.02), m.door)
  for (const s of [-1, 1]) { // sidelight: glass over a raised panel
    const a = s < 0 ? -0.84 : 0.52, b = a + 0.32
    A(slab([a, 0, w - 0.03], [b, 0.62, w], 0.003)); A(slab([a + 0.05, 0.1, w - 0.01], [b - 0.05, 0.54, w + 0.012], 0.008)); for (const x of [a + 0.02, b - 0.02]) A(slab([x - 0.02, 0.62, w - 0.03], [x + 0.02, 2.055, w], 0.003)); A(slab([a, 2.02, w - 0.03], [b, 2.06, w], 0.003))
    for (let i = 1; i < 4; i++) A(slab([a + 0.04, 0.62 + i * 0.35 - 0.009, w - 0.024], [b - 0.04, 0.62 + i * 0.35 + 0.009, w - 0.004], 0.003)); A(metricUV(at(new THREE.PlaneGeometry(0.25, 1.4), (a + b) / 2, 1.32, w - 0.014, 0, s * 0.004), 'x', [s, 0.4]), m.film)
  }
  for (let i = 1; i < 6; i++) { const x = lerp(-0.84, 0.84, i / 6); A(slab([x - 0.009, 2.115, w - 0.024], [x + 0.009, 2.35, w - 0.002], 0.003)) }
  A(metricUV(at(new THREE.PlaneGeometry(1.68, 0.24), 0, 2.232, w - 0.014, 0.004), 'x', [0.7, 1.3]), m.film)
  const back = at(new THREE.PlaneGeometry(2.3, 2.9), 0, 1.25, -1.3), uv = back.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setX(i, (2 + lerp(0.03, 0.97, uv.getX(i))) / 4); k.add(m.nook, back, f)
  // surround: fluted pilasters, frieze and cap
  for (const s of [-1, 1]) { A(slab([s * 0.9, y0, 0], [s * 1.06, 2.42, 0.05], 0.004)); for (const q of [0.945, 0.98, 1.015]) A(slab([s * (q - 0.008), 0.3, 0.05], [s * (q + 0.008), 2.24, 0.058], 0.003)); A(slab([s * 0.885, y0, 0], [s * 1.075, 0.2, 0.066], 0.005)); A(slab([s * 0.885, 2.32, 0], [s * 1.075, 2.4, 0.066], 0.006)) }
  A(slab([-1.09, 2.4, 0], [1.09, 2.6, 0.06], 0.004)); A(run(CROWN, -1.12, 1.12, 2.58, 0.05))
  // hardware: kick plate, handle set, knocker, bell
  A(slab([-0.4, 0.03, w + 0.004], [0.4, 0.2, w + 0.0065], 0), m.brass); A(slab([-0.425, 0.9, w + 0.004], [-0.37, 1.17, w + 0.013], 0.004), m.brass); A(at(cyl(0.026, 0.026, 0.02, 24, 'z', 0.004), -0.398, 1.25, w + 0.014), m.brass)
  A(tube([[-0.398, 0.93, w + 0.012], [-0.398, 0.95, w + 0.06], [-0.398, 1.05, w + 0.066], [-0.398, 1.12, w + 0.012]], 0.007), m.brass); A(at(cyl(0.02, 0.026, 0.02, 20, 'z', 0.004), 0, 1.52, w + 0.014), m.brass); A(tube([[-0.035, 1.5, w + 0.028], [-0.04, 1.44, w + 0.026], [0, 1.41, w + 0.024], [0.04, 1.44, w + 0.026], [0.035, 1.5, w + 0.028]], 0.006), m.brass)
  A(slab([1.13, 1.15, 0.0], [1.17, 1.24, 0.016], 0.004), m.brass)
}

function portico(k: Kit) {
  const { m } = k, A = (g: THREE.BufferGeometry, mat: LitMaterial = m.white) => k.add(mat, g), zf = 6.22, hx = 1.22, top = 2.52
  // stoop and two steps: brick risers, bluestone treads
  const lv: [number, number, number][] = [[-0.03, 6.52, 1.52], [-0.203, 6.86, 1.52], [-0.377, 7.2, 1.52]]
  lv.forEach(([y, z, x], i) => { A(slab([-x, -1, SZ - (i ? -1.6 : 0)], [x, y - 0.045, z], 0), m.brick); const z0 = i ? lv[i - 1][1] - 0.03 : SZ; for (let q = 0; q < (i ? 2 : 6); q++) { const c = i ? 2 : 3, x0 = -x - 0.03 + ((q % c) * (2 * x + 0.06)) / c, wz = (z + 0.03 - z0) / (i ? 1 : 2), a = z0 + Math.floor(q / c) * wz; A(slab([x0 + 0.002, y - 0.045, a + 0.002], [x0 + (2 * x + 0.06) / c - 0.002, y, a + wz - 0.002], 0.006), m.stone) } })
  // Tuscan columns and wall pilasters
  const H = top + 0.03, col = lathe([[0, 0.055], [0.142, 0.055], [0.15, 0.075], [0.142, 0.097], [0.122, 0.1], [0.12, 0.112], [0.113, 0.125], [0.114, H * 0.33], [0.108, H * 0.62], [0.096, H - 0.19], [0.104, H - 0.182], [0.104, H - 0.166], [0.096, H - 0.158], [0.097, H - 0.09], [0.11, H - 0.075], [0.13, H - 0.052], [0.13, H - 0.045], [0, H - 0.045]], 40)
  for (const x of [-hx, hx]) { A(at(col.clone(), x, -0.03, zf)); A(slab([x - 0.155, -0.03, zf - 0.155], [x + 0.155, 0.027, zf + 0.155], 0.004)); A(slab([x - 0.145, top - 0.046, zf - 0.145], [x + 0.145, top, zf + 0.145], 0.004)) }
  // entablature on three sides, ceiling, pediment
  const E = (a: V3, b: V3, bv = 0.004) => A(slab(a, b, bv)), o = 0.13
  E([-hx - o, top, zf - o], [hx + o, top + 0.24, zf + o]); for (const s of [-1, 1]) E([s * (hx - o), top, SZ], [s * (hx + o), top + 0.24, zf - o]); E([-hx - o - 0.012, top + 0.095, SZ], [hx + o + 0.012, top + 0.115, zf + o + 0.012])
  A(slab([-hx, top + 0.1, SZ], [hx, top + 0.115, zf], 0), m.ceiling); for (let i = 1; i < 24; i++) A(slab([-hx + (i * 2 * hx) / 24 - 0.002, top + 0.097, SZ], [-hx + (i * 2 * hx) / 24 + 0.002, top + 0.101, zf], 0), m.iron)
  const cy = top + 0.24, ex = hx + o + 0.13, zz = zf + o + 0.13, sl = 0.49, ph = ex * sl
  A(slab([-ex, cy, SZ], [ex, cy + 0.05, zz], 0.004)); A(at(run(CROWN, -hx - o, hx + o, cy - 0.1, 0), 0, 0, zf + o)); for (const s of [-1, 1]) A(run(CROWN, 0, zf + o - SZ, cy - 0.1, 0).applyMatrix4(new THREE.Matrix4().makeRotationY((s * Math.PI) / 2).setPosition(s * (hx + o), 0, s > 0 ? zf + o : SZ)))
  for (let i = 0, n = 26; i < n; i++) { const x = -hx - o + ((i + 0.5) * 2 * (hx + o)) / n; A(slab([x - 0.021, cy - 0.105, zf + o], [x + 0.021, cy - 0.055, zf + o + 0.03], 0)) }
  A(at(extrude([[-ex + 0.12, 0], [ex - 0.12, 0], [0, ph - 0.06]], 0.04), 0, cy + 0.05, zf + o - 0.02))
  const ang = Math.atan(sl), L = ex / Math.cos(ang)
  for (const s of [-1, 1]) {
    const c = (d: number): V3 => [s * (ex / 2 - Math.sin(ang) * d), cy + 0.05 + ph / 2 - Math.cos(ang) * d, 0], put = (h: number, dd: number, z0: number, z1: number) => { const q = c(dd); A(at(box(L + 0.03, h, z1 - z0, { bevel: 0.003, grain: 'x' }), q[0], q[1], (z0 + z1) / 2, 0, 0, -s * ang)) }
    put(0.085, 0.06, zz - 0.03, zz); put(0.05, 0.075, zz - 0.1, zz - 0.03); put(0.012, 0.02, SZ, zz - 0.01)
    shingles(k, s > 0 ? frame([ex, cy + 0.055, (SZ + zz) / 2], [0, 0, -1], [-1, sl, 0]) : frame([-ex, cy + 0.055, (SZ + zz) / 2], [0, 0, 1], [1, sl, 0]), [-(zz - SZ) / 2, (zz - SZ) / 2 + 0.02], L, { seed: 9 + s })
  }
  ridgeCaps(k, [0, cy + 0.055 + ph, SZ + 0.02], [0, cy + 0.055 + ph, zz], ang)
  for (const s of [-1, 1]) A(at(box((ex / Math.cos(ang)) * 1.02, 0.09, 0.006, { bevel: 0 }), (s * ex) / 2, cy + 0.1 + ph / 2, SZ + 0.005, 0, 0, -s * ang), m.bronze)
  lantern(k, [0, 2.06, 5.62], 0.11, 0.3); A(at(cyl(0.004, 0.004, 0.24, 8), 0, 2.5, 5.62), m.iron); A(at(cyl(0.05, 0.05, 0.02, 24, 'y', 0.004), 0, top + 0.09, 5.62), m.iron)
  // wrought-iron handrails
  for (const s of [-1, 1]) { const x = s * 1.36; A(pipe([[x, -0.03, 6.42], [x, 0.82, 6.42], [x, 0.82, 6.5], [x, 0.36, 7.3], [x, 0.36, 7.42]], 0.016, 0.05, 10), m.iron); A(pipe([[x, 0.36, 7.34], [x, -0.58, 7.34]], 0.013, 0.01, 8), m.iron); for (let i = 0; i < 7; i++) { const z = 6.54 + i * 0.112, y1 = 0.8 - ((z - 6.5) / 0.8) * 0.46, y0 = z < 6.55 ? -0.03 : z < 6.89 ? -0.203 : z < 7.23 ? -0.377 : -0.55; A(at(box(0.012, y1 - y0, 0.012, { bevel: 0 }), x, (y0 + y1) / 2, z), m.iron) } }
}

/** Square colonial lantern, origin at its base */
export function lantern(k: Kit, p: V3, w = 0.1, h = 0.3, f?: THREE.Matrix4) {
  const { m } = k, A = (g: THREE.BufferGeometry, mat: LitMaterial = m.iron) => k.add(mat, at(g, ...p), f), t = w * 0.82
  A(slab([-t, -0.012, -t], [t, 0.008, t], 0.003)); A(slab([-w - 0.012, h, -w - 0.012], [w + 0.012, h + 0.014, w + 0.012], 0.003)); const cap = new THREE.CylinderGeometry(0.028, w * 1.42, h * 0.3, 4); cap.rotateY(Math.PI / 4); A(metricUV(at(cap.toNonIndexed(), 0, h + 0.014 + h * 0.15, 0))); A(at(cyl(0.012, 0.024, 0.05, 12), 0, h * 1.32 + 0.03, 0))
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) A(tube([[x * t, 0, z * t], [x * w, h, z * w]], 0.0065, { straight: true, seg: 1, radial: 4 }))
  for (const y of [0.33, 0.67]) for (const a of [0, 1]) for (const s of [-1, 1]) { const q = lerp(t, w, y); A(a ? slab([-q, h * y, s * q - 0.003], [q, h * y + 0.005, s * q + 0.003], 0) : slab([s * q - 0.003, h * y, -q], [s * q + 0.003, h * y + 0.005, q], 0)) }
  for (const a of [0, 1, 2]) { const x = Math.cos(a * 2.1) * w * 0.3, z = Math.sin(a * 2.1) * w * 0.3; A(at(cyl(0.009, 0.009, h * 0.34, 10), x, h * 0.19, z), m.white); A(at(lathe([[0, 0], [0.013, 0.012], [0.012, 0.03], [0.004, 0.056], [0, 0.06]], 12), x, h * 0.37, z), m.bulb) }
}

function rear(k: Kit) {
  const { m } = k, f = FACE.n, r = [plan('kitchen'), plan('bathroom'), plan('basement')], own = r.flatMap((q) => [...q.windows, ...q.doors]).map((o) => local('n', o))
  const plain: Opening[] = ([[-5.9, 0.7, -4.96, 2.2], [-4.76, 0.7, -3.82, 2.2], [-2.5, 0.7, -1.56, 2.2], [-5.7, 3.75, -4.8, 5.17], [-3.0, 3.75, -2.1, 5.17], [0.35, 3.75, 1.25, 5.17], [-5.4, -1.85, -4.4, -0.95], [-3.6, -1.85, -2.6, -0.95]] as Opening[]).map((o) => local('n', o))
  const all = [...own, ...plain], y0 = -3.1, rel = (o: Opening): Opening => [o[0] + 6.93, Math.max(0, o[1] - y0), o[2] + 6.93, o[3] - y0]
  // drywall-coloured slab doubles as the inner face of the closed rooms
  k.add(m.shell, at(wall(13.86, 5.75 - y0, 0.065, all.map((o) => (o[1] < -2.8 ? [o[0] + 6.93, 0.25, o[2] + 6.93, o[3] - y0] as Opening : rel(o)))), -6.93, y0, -0.0475), f)
  const doorsLow = own.filter((o) => o[1] < -2.8)
  k.laps(m.siding, laps({ u: () => [-6.9, 6.9], y: [-2.56, 5.45], cut: all, seam: 3.66 }), f)
  let u = -7; for (const d of [...doorsLow, [7, 0, 7, 0] as Opening]) { k.add(m.concrete, slab([u, -3.3, -0.1], [d[0], -2.56, 0.004], 0), f); u = d[2] }
  for (const d of doorsLow) k.add(m.concrete, slab([d[0], -3.3, -0.1], [d[2], -2.862, 0.03], 0.004), f)
  k.add(m.white, slab([-7, -2.575, 0], [doorsLow[0][0] - 0.09, -2.545, 0.026], 0.003), f); k.add(m.white, slab([doorsLow[0][2] + 0.09, -2.575, 0], [7, -2.545, 0.026], 0.003), f)
  own.forEach((o) => win(k, f, o, { sash: false })); plain.forEach((o, i) => win(k, f, o, { cover: i % 2 ? 'blind' : 'drape', seed: i + 12, nook: 0.9 }))
  corner(k, 'n', -7, 1); corner(k, 'n', 7, -1)
  eave(k, 'n', false); downspout(k, 'n', -6.8, -2.8); downspout(k, 'n', 6.8, -2.8)
}
function corner(k: Kit, s: Side, u: number, dir: number, y0 = -2.56, y1 = 5.5) { k.add(k.m.white, slab([u, y0, -0.02], [u + dir * 0.115, y1, 0.026], 0.004), FACE[s]) }

/** East and west gable ends. The east one leaves the three room sections out: panels() fills them. */
function gable(k: Kit, s: 'e' | 'w') {
  const { m } = k, f = FACE[s], east = s === 'e', A = (g: THREE.BufferGeometry, mat: LitMaterial = m.white) => k.add(mat, g, f), D = east ? -1 : 1 // direction of the street along u
  const wins: Opening[] = (east ? [[2.35, 2 / 3, 3.25, 2.3], [2.35, 3.75, 3.25, 5.17], [-0.38, 6.5, 0.38, 7.55]] : [[2.35, 2 / 3, 3.25, 2.3], [2.35, 3.75, 3.25, 5.17], [-3.4, 2 / 3, -2.5, 2.3], [-3.4, 3.75, -2.5, 5.17]] as Opening[]).map((o) => local(s, o as Opening))
  const lim = (y: number): [number, number] => { const r = (HOUSE.ridge - 0.06 - y) / PITCH, st = SZ - 0.13; return D < 0 ? [Math.max(-st, -r), Math.min(4.8, r)] : [Math.max(-4.8, -r), Math.min(st, r)] }
  // structure behind the siding, with the staircase-shaped opening on the east side
  const step: [number, number][] = east ? [[-4.68, -3.1], [-3.15, -3.1], [-3.15, Y1], [-0.75, Y1], [-0.75, Y2], [0.85, Y2], [0.85, Y3], [4.78, Y3]] : [[-4.78, -3.1], [4.68, -3.1]]
  A(at(extrude([...step, [east ? 4.78 : 4.68, roofY(4.7) - 0.05], [0, HOUSE.ridge - 0.05], [east ? -4.68 : -4.78, roofY(4.7) - 0.05]], 0.065, { holes: wins.map(([a, b, c, d]) => [[a, b], [a, d], [c, d], [c, b]]) }), 0, 0, -0.0475), m.osb)
  const grade: Opening = east ? [-4.8, -3.2, -3.3, -0.33] : [1.2, -3.2, 4.8, -0.33], grade2: Opening = [-1.4, -3.2, 1.2, -1.45]
  k.laps(m.siding, laps({ u: lim, y: [-2.56, 8.8], cut: [...wins, grade, ...(east ? PANELS : [grade2])], seam: 3.66 }), f)
  // foundation follows the ground
  if (east) A(slab([-4.7, -3.3, -0.1], [-3.15, -0.33, 0.004], 0), m.concrete); else { A(slab([1.2, -3.3, -0.1], [4.7, -0.33, 0.004], 0), m.concrete); A(slab([-1.4, -3.3, -0.1], [1.2, -1.45, 0.004], 0), m.concrete); A(slab([-4.8, -3.3, -0.1], [-1.4, -2.56, 0.004], 0), m.concrete) }
  A(slab([D * 4.62, -0.33, -0.02], [D * 4.692, 5.5, 0.03], 0.004)); if (east) { corner(k, 'e', 4.8, -1, Y3, 5.9) } else corner(k, 'w', -4.8, 1)
  wins.forEach((o, i) => win(k, f, o, { cover: i === 2 && east ? 'none' : i % 2 ? 'drape' : 'blind', seed: i + (east ? 21 : 27), nook: 0.8 }))
  // rake: frieze on the wall, soffit, barge board, crown
  const L = Math.hypot(EAVE, HOUSE.ridge - EAVE_Y)
  for (const q of [-1, 1]) {
    const B = (d: number, h: number, w0: number, w1: number, cut = 0) => A(at(box(L - cut, h, w1 - w0, { bevel: 0.003, grain: 'x' }), q * (EAVE / 2 - Math.sin(TH) * d - (Math.cos(TH) * cut) / 2), (EAVE_Y + HOUSE.ridge) / 2 - Math.cos(TH) * d + (Math.sin(TH) * cut) / 2, (w0 + w1) / 2, 0, 0, -q * TH))
    B(0.155, 0.2, 0, 0.03, 0.4); B(0.045, 0.012, 0, RAKE - 0.02); B(0.1, 0.14, RAKE - 0.024, RAKE - 0.002); B(0.055, 0.05, RAKE - 0.002, RAKE + 0.016); B(0.08, 0.05, 0.03, 0.06, 0.4)
  }
  // boxed eave ends; the street side gets a full cornice return
  for (const q of [-1, 1]) { const st = q === D; A(slab([q * (st ? 4.28 : 4.79), 5.5, 0], [q * (EAVE - 0.002), 5.5 + 0.13, RAKE], 0.003)); if (st) { A(run(CROWN, Math.min(q * 4.28, q * EAVE), Math.max(q * 4.28, q * EAVE), 5.53, RAKE - 0.02)); A(at(box(0.98, 0.012, RAKE + 0.1, { bevel: 0.002 }), q * 4.76, 5.69, RAKE / 2 + 0.02, 0.35), m.bronze); A(slab([q * 4.28, 5.36, 0.02], [q * 4.8, 5.5, 0.05], 0.003)) } A(at(extrude([[0, 0], [q * (EAVE - 4.8), 0], [0, (EAVE - 4.8) * PITCH * 0.7]], RAKE - 0.01), q * 4.8, 5.62, RAKE / 2)) }
}

function roof(k: Kit) {
  const L = EAVE / Math.cos(TH), o = PLAN.bathroom.origin, [x0, z0, x1, z1] = [o[0] + SKYLIGHT[0], o[2] + SKYLIGHT[1], o[0] + SKYLIGHT[2], o[2] + SKYLIGHT[3]], v = (z: number) => (EAVE - Math.abs(z)) / Math.cos(TH), { m } = k
  const south = frame([0, EAVE_Y, EAVE], [1, 0, 0], [0, PITCH, -1]), north = frame([0, EAVE_Y, -EAVE], [-1, 0, 0], [0, PITCH, 1]), hole: Opening = [-x1, v(z0), -x0, v(z1)]
  shingles(k, south, [-7 - RAKE, 7 + RAKE], L, { seed: 5 }); shingles(k, north, [-7 - RAKE, 7 + RAKE], L, { seed: 6, holes: [hole] })
  ridgeCaps(k, [-7 - RAKE, HOUSE.ridge, 0], [7 + RAKE, HOUSE.ridge, 0], TH)
  // skylight curb, cladding and step flashing
  const [a, b, c, d] = hole, B = (p: V3, q: V3, mat = m.bronze, bv = 0.003) => k.add(mat, slab(p, q, bv), north), t = 0.05
  for (const [p, q] of [[[a - t, b - t], [a, d + t]], [[c, b - t], [c + t, d + t]], [[a, b - t], [c, b]], [[a, d], [c, d + t]]]) { B([p[0], p[1], -0.04], [q[0], q[1], 0.11]); B([p[0] - 0.012, p[1] - 0.012, 0.11], [q[0] + 0.012, q[1] + 0.012, 0.135]) }
  B([a - 0.2, b - 0.24, 0.012], [c + 0.2, b - t, 0.016], m.bronze, 0); for (const s of [0, 1]) for (let i = 0; i < 10; i++) B([s ? c + t : a - 0.13, b - 0.02 + i * 0.143, 0.01 + i * 0.0001], [s ? c + 0.13 : a - t, b + 0.12 + i * 0.143, 0.014 + i * 0.0001], m.bronze, 0)
  // plumbing vents and an attic fan on the back slope
  for (const [x, z] of [[1.6, -3.1], [-2.2, -2.2]]) { k.add(m.white, at(cyl(0.045, 0.045, 0.36, 20), x, roofY(z) + 0.13, z)); k.add(m.iron, at(cyl(0.055, 0.1, 0.07, 20), x, roofY(z) + 0.03, z)) }
}

function chimney(k: Kit) {
  const { m } = k, f = FACE.w, A = (g: THREE.BufferGeometry, mat: LitMaterial = m.brick) => k.add(mat, g, f), top = 10.2
  A(at(extrude([[-0.95, -3], [0.95, -3], [0.95, 3.55], [0.52, 4.35], [0.52, top], [-0.52, top], [-0.52, 4.35], [-0.95, 3.55]], 0.74, { grain: 'x' }), 0, 0, 0.36))
  for (const [y, h, o] of [[top - 0.33, 0.067, 0.03], [top - 0.1, 0.067, 0.03], [top - 0.033, 0.067, 0.055], [top + 0.034, 0.067, 0.03]]) A(slab([-0.52 - o, y, -0.01 - o], [0.52 + o, y + h, 0.73 + o], 0.002))
  A(slab([-0.5, top + 0.1, 0.01], [0.5, top + 0.15, 0.71], 0.02), m.concrete); for (const x of [-0.24, 0.24]) A(at(lathe([[0.1, 0], [0.13, 0], [0.125, 0.3], [0.14, 0.31], [0.14, 0.35], [0.11, 0.35], [0.105, 0.05]], 24), x, top + 0.14, 0.36), m.clay)
  for (const s of [-1, 1]) A(at(box(0.96, 0.05, 0.8, { bevel: 0.006 }), s * 0.75, 3.97, 0.37, 0, 0, -s * Math.atan(0.8 / 0.43)), m.stone)
}

// ---- opening the gable ------------------------------------------------------------------------------------------

/** The three lift-off siding panels: bath, kitchen, basement. */
function panels(stage: Stage, m: Mats): THREE.Group[] {
  return PANELS.map(([a, b, c, d], i) => {
    const g = new THREE.Group(), k = new Kit(stage, m), f = FACE.e, right = (y: number) => (i ? c : Math.min(c, underRake(y)))
    k.laps(m.siding, laps({ u: (y) => [a, right(y)], y: [Math.max(b, -2.56), d], seam: 3.66 }), f)
    k.add(m.osb, slab([a + 0.002, b + 0.002, -0.05], [c - 0.21, d - 0.002, 0.001], 0), f)
    k.add(m.white, slab([4.8, Math.max(b, -2.56), -0.02], [4.685, i ? d : 5.66, 0.026], 0.0), f)
    if (i === 2) k.add(m.concrete, slab([a, -2.97, -0.05], [c, -2.56, 0.004], 0), f)
    k.build(g); stage.group.add(g); g.name = ['panel-bath', 'panel-kitchen', 'panel-basement'][i]
    return g
  })
}

/** What the saw would show: layers of wall, joists and foundation, drawn like a section model. */
function section(stage: Stage, m: Mats): THREE.Group {
  const g = new THREE.Group(), k = new Kit(stage, m), M = stage.mats, f = FACE.e, F = -0.014
  const drywall = M.plain({ color: '#e9e6df', rough: 0.9 }), end = M.surface('endGrain'), pink = M.surface('fiberglass', { scale: 0.6, cA: '#f3cdcb', cB: '#dfa9a8' }), ink = M.plain({ color: '#0c0d0e', rough: 0.9, envMapIntensity: 0.3 }), cmu = m.concrete, gravel = M.surface('gravel', { scale: 0.5 }), soil = M.surface('soil'), conc = M.surface('concrete', { k: [0.15, 0.08, 0, 0] }), lvl = M.surface('pine', { color: '#d9b98d' }), oak = M.surface('oakNatural')
  const S = (mat: LitMaterial, u0: number, y0: number, u1: number, y1: number, back = 0.16, fr = F) => { if (u1 - u0 > 1e-4 && y1 - y0 > 1e-4) k.add(mat, slab([u0, y0, fr - back], [u1, y1, fr], 0), f) }
  /** Outside wall, cut across: drywall, insulated 2x6 bay with plates, sheathing, siding */
  const outer = (y0: number, y1: number) => { S(drywall, 4.6, y0, 4.6127, y1); S(end, 4.6127, y0, 4.752, y0 + 0.038); S(end, 4.6127, y1 - 0.076, 4.752, y1 - 0.039); S(end, 4.6127, y1 - 0.037, 4.752, y1); S(pink, 4.6127, y0 + 0.038, 4.752, y1 - 0.076, 0.14, F - 0.012); S(m.osb, 4.752, y0, 4.766, y1); S(m.white, 4.768, y0, 4.8, y1, 0.16, F + 0.006) }
  /** Partition at u, room on its right side */
  const inner = (u: number, y0: number, y1: number) => { S(drywall, u - 0.0127, y0, u, y1); S(end, u - 0.1017, y0, u - 0.0127, y0 + 0.038); S(end, u - 0.1017, y1 - 0.038, u - 0.0127, y1); S(lvl, u - 0.1017, y0 + 0.038, u - 0.0127, y1 - 0.038, 0.12, F - 0.01); S(drywall, u - 0.1144, y0, u - 0.1017, y1) }
  /** Floor between storeys: drywall, I-joists with batts between, subfloor, finish floor */
  const floor = (u0: number, u1: number, c: number, top: number) => {
    const j0 = c + 0.0127, j1 = top - 0.034
    S(drywall, u0, c, u1, j0); S(m.osb, u0, j1, u1, top - 0.014); S(oak, u0, top - 0.014, u1, top); S(ink, u0, j0, u1, j1, 0.03, F - 0.13)
    S(lvl, u1 - 0.048, j0, u1 - 0.014, j1); S(m.osb, u1 - 0.014, j0, u1, j1)
    for (let u = u1 - 0.36; u > u0 + 0.05; u -= 0.4064) { S(end, u - 0.032, j0, u + 0.032, j0 + 0.038); S(end, u - 0.032, j1 - 0.038, u + 0.032, j1); S(m.osb, u - 0.006, j0 + 0.038, u + 0.006, j1 - 0.038) }
    for (let u = u1 - 0.36 - 0.4064; u > u0 - 0.35; u -= 0.4064) S(pink, Math.max(u0, u + 0.008), j0 + 0.002, u + 0.398, j0 + (j1 - j0) * 0.62, 0.1, F - 0.03)
    S(pink, u1 - 0.352, j0 + 0.002, u1 - 0.05, j0 + (j1 - j0) * 0.62, 0.1, F - 0.03)
  }
  floor(0.85, 4.766, 2.74, 3.1); floor(-0.75, 0.85, 2.74, Y2 + 0.034); floor(-3.15, 4.766, -0.39, 0)
  S(m.white, 4.768, 2.74, 4.8, 3.1, 0.16, F + 0.006); S(m.white, 4.768, -0.39, 4.8, 0, 0.16, F + 0.006)
  outer(3.1, 5.7); outer(0, 2.74); outer(-2.86, -0.39); inner(1.0, 3.1, 5.7); inner(-0.6, 0, 2.74)
  // ceiling over the bath: drywall, joist feet, blown insulation
  S(drywall, 0.85, 5.7, 4.6, 5.7127); for (let u = 1.1; u < 4.5; u += 0.4064) S(end, u - 0.019, 5.7127, u + 0.019, 5.9); S(pink, 0.85, 5.7127, 4.72, 5.86, 0.08, F - 0.02)
  // below grade: block wall, slab, gravel, footings, soil
  S(drywall, -3.0127, -2.86, -3.0, -0.39); S(cmu, -3.15, -2.95, -3.0127, -0.39); S(conc, -3.0127, -2.95, 4.752, -2.858); S(ink, -3.0127, -2.957, 4.752, -2.95); S(gravel, -3.0127, -3.06, 4.752, -2.957); S(conc, 4.32, -3.24, 4.8, -2.958, 0.17, F + 0.006); S(conc, -3.15, -3.24, -2.75, -2.958, 0.17, F + 0.006); S(soil, -3.2, -3.9, 4.8, -3.06, 0.15, F - 0.004)
  // ink line round every cut
  const T = 0.011, E = (u0: number, y0: number, u1: number, y1: number) => S(ink, u0, y0, u1, y1, 0.07, -0.002)
  for (const [a, b, c, d] of [[-3.15, -2.97, 4.8, Y1], [-0.75, Y1, 4.8, Y2], [0.85, Y2, 4.7, Y3]]) { E(a, b, a + T, d); if (a === 0.85) E(a, d - T, c, d) } E(-3.15, Y1 - T, -0.75, Y1); E(-0.75, Y2 - T, 0.85, Y2)
  const R = (u0: number, y0: number, u1: number, y1: number, t = 0.006) => { S(ink, u0 - t, y0 - t, u0, y1 + t, 0.02, F + 0.002); S(ink, u1, y0 - t, u1 + t, y1 + t, 0.02, F + 0.002); S(ink, u0, y0 - t, u1, y0, 0.02, F + 0.002); S(ink, u0, y1, u1, y1 + t, 0.02, F + 0.002) }
  R(1.0, 3.1, 4.6, 5.7); R(-0.6, 0, 4.6, 2.74); R(-3.0, -2.85, 4.6, -0.39)
  k.build(g)
  // closed-off surroundings: plain drywall just outside each room, hidden by the room's own finishes once it is loaded
  const shell = (x0: number, y0: number, z0: number, y1: number, z1: number, fl: LitMaterial) => { const x1 = 6.79, w = x1 - x0, d = z1 - z0, h = y1 - y0, p = [at(new THREE.PlaneGeometry(d, h), x0, y0 + h / 2, z0 + d / 2, 0, Math.PI / 2), at(new THREE.PlaneGeometry(w, h), x0 + w / 2, y0 + h / 2, z1, 0, Math.PI), at(new THREE.PlaneGeometry(w, d), x0 + w / 2, y1, z0 + d / 2, Math.PI / 2)]; for (const o of [stage.mesh(merge(p.map((q) => metricUV(q))), m.shell), stage.mesh(metricUV(at(new THREE.PlaneGeometry(w, d), x0 + w / 2, y0, z0 + d / 2, -Math.PI / 2)), fl)]) { o.castShadow = false; g.add(o) } }
  shell(0.47, -0.07, -4.73, 2.85, 0.73, M.surface('pine', { color: '#a9a196', scale: 0.5 })); shell(2.47, 3.04, -4.73, 5.83, -0.87, m.concrete); shell(-1.63, -2.93, -4.73, -0.27, 3.13, M.plain({ color: '#a7a399', rough: 0.8 }))
  stage.group.add(g); g.name = 'section'
  return g
}

/** Windows and doors for the remodeled rooms when the house is shown on its own. They step aside for the real rooms. */
function standIns(stage: Stage, m: Mats) {
  const ids = ['kitchen', 'bathroom', 'basement'] as const, groups = ids.map((id) => {
    const g = new THREE.Group(), k = new Kit(stage, m), f = FACE.n, q = plan(id); g.name = 'stand-in-' + id
    for (const o of q.windows) win(k, f, local('n', o), { nook: false, bare: true, seed: 31 })
    for (const o of q.doors) { const [a, b, c, d] = local('n', o), mid = (a + c) / 2; for (const [p, r] of [[a, mid], [mid, c]]) win(k, f, [p, b, r, d], { nook: false, bare: true, single: true, cols: 3, rows: 5, seed: 33 + p }) }
    if (id === 'bathroom') { // light shaft and glazing
      const o = PLAN.bathroom.origin, [x0, z0, x1, z1] = [o[0] + SKYLIGHT[0], o[2] + SKYLIGHT[1], o[0] + SKYLIGHT[2], o[2] + SKYLIGHT[3]], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
      for (const [[ax, az], [bx, bz]] of [[[x0, z1], [x0, z0]], [[x1, z0], [x1, z1]], [[x0, z0], [x1, z0]], [[x1, z1], [x0, z1]]]) { const g = new THREE.PlaneGeometry(1, 1), q = g.attributes.position as THREE.BufferAttribute; [[ax, az, 1], [bx, bz, 1], [ax, az, 0], [bx, bz, 0]].forEach(([x, z, up], i) => q.setXYZ(i, x, up ? roofY(z) + 0.03 : 5.84, z)); g.computeVertexNormals(); k.add(m.shell, metricUV(g)) }
      k.add(m.film, metricUV(at(new THREE.PlaneGeometry(x1 - x0 + 0.06, (z1 - z0 + 0.06) / Math.cos(TH)), cx, roofY(cz) + 0.1, cz, -Math.PI / 2 - TH))); k.add(m.shell, metricUV(at(new THREE.PlaneGeometry(x1 - x0, z1 - z0), cx, 5.85, cz, -Math.PI / 2)))
    }
    k.build(g); stage.group.add(g); return g
  })
  // rooms can be added at any time, so look for them whenever the house is drawn
  const probe = stage.mesh(box(0.02, 0.02, 0.02, { bevel: 0 }), m.osb, [-3, 4, 0]); probe.frustumCulled = false; stage.group.add(probe)
  probe.onBeforeRender = () => { const all = stage.group.parent?.children ?? []; groups.forEach((g, i) => { g.visible = !all.some((o) => o.visible && o.name === ids[i]) }) }
}
