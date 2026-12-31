import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, mergeGeometries, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { cushion, curved, Parts, pillow, soft } from './furniture'
import { circle } from './envelope'
import { lerp, seg, smooth, type FieldItem, type PartTiming, type Stage } from '../engine/stage'
import type { LitMaterial, MaterialSet } from '../engine/materials'

/** Decks and what stands on them. Furniture has its origin at floor level and faces +z. */
type G = THREE.BufferGeometry
type Win = [number, number]
const TAU = Math.PI * 2

/** The same stage, but everything added through it gets this timing unless it brings its own. */
export const during = (s: Stage, t: PartTiming): Stage => Object.assign(Object.create(s) as Stage, {
  add: <T extends THREE.Object3D>(o: T, q: PartTiming = {}, parent?: THREE.Object3D) => s.add(o, { ...t, ...q }, parent),
  field: (g: G, m: LitMaterial, i: FieldItem[], o = {}, parent?: THREE.Object3D) => s.field(g, m, i, { ...t, ...o }, parent),
})

// ---- daylight ---------------------------------------------------------------------------------------

/** A platform that takes the sky away from what is below it: x0, x1, outer z, height, and how closed it is at p. */
export interface Roof { x0: number; x1: number; z0: number; y: number; k: (p: number) => number }
const SKY = /* glsl */ `uniform vec4 uRoof[2]; uniform vec2 uRoofK[2];
float openSky(vec3 w){ float f=1.; for(int i=0;i<2;i++){ float h=uRoofK[i].x-w.y; if(h<.015) continue; vec3 d=vec3(w.x-uRoof[i].x,uRoof[i].y-w.x,w.z-uRoof[i].z); vec3 v=.5-.5*d/sqrt(d*d+h*h); f*=mix(1.,clamp(v.x+v.y+v.z,.10,1.),uRoofK[i].y); } return f; }`

/** Emissive materials marked with userData.glow = [power, start, end] come up over that window. Call after everything is built: fields own copies. */
export function lamplight(stage: Stage) {
  const all = new Set<LitMaterial>(); stage.group.traverse((o) => { const m = (o as THREE.Mesh).material as LitMaterial | undefined; if (m && !Array.isArray(m) && m.userData.glow) all.add(m) })
  stage.tween((p) => all.forEach((m) => { const [k, a, b] = m.userData.glow as number[]; m.emissiveIntensity = k * smooth(seg(p, a, b)) }))
}

/**
 * Outdoor ambient light. The sky dome is lawn-green below the horizon, which would tint every white rail, and nothing
 * but close-range AO knows that a deck shades the wall and ground under it. This neutralises the first and adds the
 * second: to this scene's own materials directly, to the house and lawn with multiply-blended sheets.
 */
export function daylight(stage: Stage, roofs: [Roof, Roof], wallZ: number, ground: number) {
  const u = { uRoof: { value: roofs.map((r) => new THREE.Vector4(r.x0, r.x1, r.z0, 0)) }, uRoofK: { value: roofs.map((r) => new THREE.Vector2(r.y, 0)) } }
  stage.tween((p) => roofs.forEach((r, i) => { u.uRoofK.value[i].y = r.k(p) }))
  const seen = new Set<THREE.Material>()
  stage.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as LitMaterial | undefined; if (!m || Array.isArray(m) || seen.has(m) || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return
    seen.add(m); const base = m.onBeforeCompile, key = m.customProgramCacheKey.call(m), leaf = m.name.startsWith('leaf')
    m.onBeforeCompile = (s, r) => {
      base.call(m, s, r); Object.assign(s.uniforms, u)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${SKY}`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{ vec3 c=reflectedLight.indirectDiffuse; float open_=openSky(cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz); open_=max(open_,.55*max(0.,-inverseTransformDirection(normal,viewMatrix).y));
${leaf ? '' : 'float g=max(0.,c.g-max(c.r,c.b))/max(c.g,1e-4); c=mix(c,dot(c,vec3(.3,.55,.15))*vec3(1.05,1.,.95),clamp(g*5.,0.,1.));'} reflectedLight.indirectDiffuse=c*open_; reflectedLight.indirectSpecular*=open_; }`)
    }
    m.customProgramCacheKey = () => key + '|day' + leaf; m.needsUpdate = true
  })
  const sheet = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 vW; ${SKY} void main(){ gl_FragColor=vec4(vec3(openSky(vW)),1.); }`,
  })
  const [x0, x1, z0, y] = [Math.min(...roofs.map((r) => r.x0)) - 3, Math.max(...roofs.map((r) => r.x1)), Math.min(...roofs.map((r) => r.z0)) - 3, Math.max(...roofs.map((r) => r.y))]
  for (const wall of [true, false]) {
    const g = wall ? new THREE.PlaneGeometry(x1 + 0.1 - x0, y - ground) : new THREE.PlaneGeometry(x1 + 3 - x0, wallZ - z0)
    if (wall) g.rotateY(Math.PI); else g.rotateX(-Math.PI / 2)
    const o = new THREE.Mesh(g, sheet); o.position.set((x0 + x1 + (wall ? 0.1 : 3)) / 2, wall ? (y + ground) / 2 : ground, wall ? wallZ : (z0 + wallZ) / 2); o.userData.overlay = true; o.renderOrder = 2; stage.group.add(o)
  }
}

// ---- railings ---------------------------------------------------------------------------------------

export interface RailLook {
  kind: 'vinyl' | 'cedar' | 'cable' | 'wood'
  post: LitMaterial; rail: LitMaterial; infill: LitMaterial
  /** Glowing lens under the cap */
  lamp?: LitMaterial
}
/** Post foot on the deck surface */
export interface RailPost { p: V3; h?: number; in: Win; /** When the cap (and its lamp) goes on, if later than the post */ capIn?: Win }
/** Rail between two post feet; the ends may be at different heights (stairs) */
export interface RailRun { a: V3; b: V3; in: Win; infillIn: Win; lift?: number }

const RAIL_H = 0.93
export function railing(stage: Stage, look: RailLook, posts: RailPost[], runs: RailRun[]) {
  const { kind } = look, wood = kind === 'wood', w = { vinyl: 0.114, cedar: 0.092, cable: 0.064, wood: 0.089 }[kind], drop: V3 = [0, 0.5, 0], one = (g: G, m: LitMaterial, items: FieldItem[], from: V3 = drop) => { if (items.length) stage.field(g, m, items, { from, uvJitter: [1.6, 0.4] }) }
  // posts with skirts and caps
  const H = kind === 'cable' ? 0.96 : 1.02, foot = (q: RailPost, dy = 0): FieldItem => ({ p: [q.p[0], q.p[1] + dy, q.p[2]], in: q.in }), std = posts.filter((q) => !q.h), tall = posts.filter((q) => q.h)
  one(at(box(w, H, w, { bevel: kind === 'cable' ? 0.003 : 0.005, grain: 'y' }), 0, H / 2, 0), look.post, std.map((q) => foot(q)))
  tall.forEach((q) => stage.add(stage.mesh(at(box(w, q.h!, w, { bevel: 0.005, grain: 'y' }), 0, q.h! / 2, 0), look.post, q.p), { in: q.in, from: drop }))
  const cap = (q: RailPost, dy = 0): FieldItem => ({ ...foot(q, (q.h ?? H) + dy), in: q.capIn ?? q.in })
  if (kind === 'vinyl' || kind === 'cedar') {
    const c = w / 2 + 0.014, pyramid = lathe([[0, 0.052], [c * 1.414, 0.024], [c * 1.414, 0.004], [(c - 0.008) * 1.414, 0], [0, 0]], 4, 0.3); pyramid.rotateY(Math.PI / 4)
    one(merge([at(metricUV(pyramid), 0, 0.022, 0), at(box(w - 0.006, 0.03, w - 0.006, { bevel: 0 }), 0, 0.008, 0)]), look.post, posts.map((q) => cap(q)))
    if (look.lamp) { const l = stage.field(box(w + 0.002, 0.014, w + 0.002, { bevel: 0.002 }), look.lamp, posts.map((q) => cap(q, 0.012)), { from: drop, castShadow: false }); l.name = 'caplight' }
  } else one(box(w + (wood ? 0.02 : 0.006), wood ? 0.03 : 0.008, w + (wood ? 0.02 : 0.006), { bevel: 0.003 }), look.post, posts.map((q) => cap(q)))
  if (kind === 'vinyl') one(merge([at(box(w + 0.034, 0.03, w + 0.034, { bevel: 0.006 }), 0, 0.015, 0), at(box(w + 0.018, 0.024, w + 0.018, { bevel: 0.006 }), 0, 0.04, 0)]), look.post, posts.map((q) => foot(q)))
  if (kind === 'cable') one(box(0.12, 0.012, 0.12, { bevel: 0.002 }), look.post, posts.map((q) => foot(q, 0.006)))
  // rails are unit lengths stretched between post centres
  const top: FieldItem[] = [], low: FieldItem[] = [], fill: FieldItem[] = []
  for (const r of runs) {
    const dx = r.b[0] - r.a[0], dy = r.b[1] - r.a[1], dz = r.b[2] - r.a[2], flat = Math.hypot(dx, dz), L = Math.hypot(flat, dy), rot: V3 = [0, -Math.atan2(dz, dx), Math.atan2(dy, flat)], mid = (y: number): V3 => [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2 + y, (r.a[2] + r.b[2]) / 2], lift = r.lift ?? 0
    top.push({ p: mid(RAIL_H + lift), r: rot, s: [L, 1, 1], in: r.in })
    if (kind !== 'cable') low.push({ p: mid(0.095 + lift), r: rot, s: [L, 1, 1], in: r.in })
    if (kind === 'cable') { for (let i = 0; i < 10; i++) fill.push({ p: mid(0.09 + i * 0.082 + lift), r: rot, s: [L, 1, 1], in: [lerp(...r.infillIn, i / 14), r.infillIn[1]] }); const n = Math.round(flat / 1.1); for (let i = 1; i < n; i++) { const t = i / n; low.push({ p: [lerp(r.a[0], r.b[0], t), lerp(r.a[1], r.b[1], t) + 0.47 + lift, lerp(r.a[2], r.b[2], t)], in: r.in }) } continue }
    const gap = kind === 'wood' ? 0.13 : 0.118, n = Math.round((flat - w) / gap), step = (flat - w) / n
    for (let i = 0; i < n; i++) { const t = (w / 2 + (i + 0.5) * step) / flat, k = i / n; fill.push({ p: [r.a[0] + dx * t, r.a[1] + dy * t + 0.5 + lift, r.a[2] + dz * t], r: [0, rot[1], 0], in: [lerp(...r.infillIn, k * 0.75), lerp(...r.infillIn, k * 0.75 + 0.25)] }) }
  }
  const U = (h: number, d: number, y: number, b: number) => at(box(1, h, d, { bevel: b }), 0, y, 0)
  if (kind === 'vinyl') { one(merge([U(0.034, 0.088, 0.018, 0.011), U(0.03, 0.05, -0.012, 0.004), U(0.03, 0.036, -0.04, 0.003)]), look.rail, top); one(merge([U(0.045, 0.045, 0, 0.004), U(0.012, 0.032, 0.026, 0.004)]), look.rail, low) }
  if (kind === 'cedar') { one(merge([U(0.036, 0.138, 0.018, 0.005), U(0.064, 0.036, -0.032, 0.003)]), look.rail, top); one(U(0.064, 0.036, 0, 0.003), look.rail, low) }
  if (kind === 'wood') { one(merge([U(0.036, 0.138, 0.018, 0.004), at(U(0.086, 0.036, 0, 0.003), 0, -0.045, 0)]), look.rail, top); one(U(0.086, 0.036, 0, 0.003), look.rail, low) }
  if (kind === 'cable') { one(merge([U(0.012, 0.07, 0.006, 0.003), U(0.03, 0.045, -0.015, 0.003)]), look.rail, top); one(box(0.02, 0.9, 0.008, { bevel: 0.001 }), look.rail, low) }
  const bal: G = kind === 'vinyl' ? box(0.032, 0.82, 0.032, { bevel: 0.0025, grain: 'y' }) : kind === 'wood' ? at(box(0.036, 0.94, 0.036, { bevel: 0.002, grain: 'y' }), 0, -0.02, 0.036) : kind === 'cedar' ? cyl(0.0095, 0.0095, 0.82, 12) : cyl(0.0028, 0.0028, 1, 6, 'x')
  one(bal, look.infill, fill, [0, 0.35, 0])
  if (kind === 'cedar') one(merge([at(cyl(0.017, 0.017, 0.03, 12), 0, 0.36, 0), at(cyl(0.017, 0.017, 0.03, 12), 0, -0.36, 0)]), look.infill, fill, [0, 0.35, 0])
}

// ---- stairs -----------------------------------------------------------------------------------------

export interface StairSpec {
  /** Nose of the platform: x of its edge, top surface, and z range. Stairs go down toward -x. */
  x: number; y: number; z: [number, number]; n: number; rise: number; run: number
  tread: LitMaterial; riser: LitMaterial | null; skirt: LitMaterial; frame: LitMaterial; led?: LitMaterial; /** Stringers made elsewhere, in place of the three plain ones */ strings?: THREE.Object3D
  /** Windows: stringers, risers and treads, skirts */
  t: [Win, Win, Win]
}
/** Saw-tooth side of a stair in (distance out, height) coordinates, from the platform edge down to the ground */
export function stringer(n: number, rise: number, run: number, throat: number, t = 0.0254): [number, number][] {
  const o: [number, number][] = [[0, -rise - t]], k = rise / run, y0 = -(rise + t + throat * Math.hypot(1, k)), end = -n * rise
  for (let i = 1; i < n; i++) { o.push([i * run, -i * rise - t]); if (i < n - 1) o.push([i * run, -(i + 1) * rise - t]) }
  o.push([(n - 1) * run, end], [(y0 - end) / k, end], [0, y0])
  return o
}
export function stairs(stage: Stage, o: StairSpec) {
  const { x, y, n, rise, run } = o, [z0, z1] = o.z, W = z1 - z0, zc = (z0 + z1) / 2, side = (throat: number, t: number, z: number) => { const g = extrude(stringer(n, rise, run, throat), t, { grain: 'x' }); g.rotateY(Math.PI); return at(g, x, y, z) }
  stage.add(o.strings ?? stage.mesh(merge([z0 + 0.05, zc, z1 - 0.05].map((z) => side(0.13, 0.038, z))), o.frame), { in: o.t[0], from: [-0.3, 0.6, -0.6] })
  const tr: FieldItem[] = [], rs: FieldItem[] = [], led: FieldItem[] = [], [a, b] = o.t[1]
  for (let i = 1; i <= n; i++) {
    const t: Win = [lerp(a, b, ((n - i) / n) * 0.7), lerp(a, b, ((n - i) / n) * 0.7 + 0.3)], top = y - (i - 1) * rise, nose = x - (i - 1) * run
    if (o.riser) rs.push({ p: [nose - 0.007, top - 0.0254 - (rise - 0.0254) / 2, zc], in: t })
    if (o.led && i > 1) led.push({ p: [nose - 0.019, top - 0.0254 - 0.006, zc], in: [t[1], t[1] + 0.01] })
    if (i < n) for (const q of [0, 1]) tr.push({ p: [nose - 0.02 - 0.075 - q * 0.147 + 0.03 - 0.014, top - rise - 0.0127, zc], r: [0, Math.PI / 2, 0], in: t })
  }
  stage.field(box(W + 0.05, 0.0254, 0.143, { bevel: 0.004 }), o.tread, tr, { from: [0, 0.5, 0], uvJitter: [3.6, 0.6] })
  if (o.riser) stage.field(box(0.0127, rise - 0.0254, W, { bevel: 0.001, grain: 'z' }), o.riser, rs, { from: [-0.4, 0.1, 0], uvJitter: [2, 0.6] })
  if (o.led) stage.field(box(0.008, 0.007, W - 0.12, { bevel: 0 }), o.led, led, { castShadow: false })
  stage.add(stage.mesh(merge([side(0.17, 0.02, z0 - 0.0105), side(0.17, 0.02, z1 + 0.0105)]), o.skirt), { in: o.t[2], from: [0, 0, -0.5] })
}

// ---- seating ----------------------------------------------------------------------------------------

export interface PatioLook { frame: LitMaterial; wood: LitMaterial; fabric: LitMaterial; accent: LitMaterial; accent2: LitMaterial; weave: LitMaterial }

/** Deep-seating sectional: slim metal frame, slatted sides, loose cushions. Runs along +x with its back at z=0; a wing reaches `ret` out at the far end. */
export function patioSectional(o: PatioLook, len: number, ret: number): Parts {
  const p = new Parts(), D = 0.86, y0 = 0.29, t = 0.045, B = (x0: number, y: number, z0: number, x1: number, yy: number, z1: number, m = o.frame, b = 0.004) => p.add(m, at(box(x1 - x0, yy - y, z1 - z0, { bevel: b }), (x0 + x1) / 2, (y + yy) / 2, (z0 + z1) / 2))
  // seat decks, legs
  B(0, y0 - 0.055, 0.02, len, y0, 0.02 + t); B(0, y0 - 0.055, D - t, len - D + t, y0, D); B(0, y0 - 0.055, 0.02, t, y0, D); B(len - t, y0 - 0.055, 0.02, len, y0, ret); B(len - D, y0 - 0.055, D - t, len - D + t, y0, ret); B(len - D, y0 - 0.055, ret - t, len, y0, ret)
  for (const [x, z] of [[0, 0.02], [0, D - t], [len - D, D - t], [len - t, 0.02], [len - D, ret - t], [len - t, ret - t], [len * 0.42, D - t], [len * 0.42, 0.02]]) B(x, 0, z, x + t, y0 - 0.05, z + t)
  for (let i = 0; i < 8; i++) { const z = 0.08 + i * 0.1; B(t, y0 - 0.02, z, len - t, y0 - 0.004, z + 0.06, o.wood, 0.002) }
  for (let i = 0; i < 6; i++) { const x = len - D + 0.07 + i * 0.13; B(x, y0 - 0.02, D, x + 0.08, y0 - 0.004, ret - t, o.wood, 0.002) }
  // backs and arms: frames filled with teak slats
  const fence = (x0: number, z0: number, x1: number, z1: number, h: number) => { const w = Math.abs(x1 - x0), alongX = w > 0.1, L = alongX ? w : Math.abs(z1 - z0); for (const q of [0, 1]) { const x = lerp(x0, x1, q), z = lerp(z0, z1, q); B(x - (q && alongX ? t : 0), y0, z - (q && !alongX ? t : 0), x + (q && alongX ? 0 : t), h, z + (q && !alongX ? 0 : t)) } for (let i = 0; i < Math.floor((h - y0) / 0.075); i++) { const y = y0 + 0.03 + i * 0.075; if (alongX) B(x0 + t, y, z0 + 0.01, x0 + L - t, y + 0.05, z0 + 0.03, o.wood, 0.003); else B(x0 + 0.01, y, z0 + t, x0 + 0.03, y + 0.05, z0 + L - t, o.wood, 0.003) } if (alongX) B(x0, h - 0.02, z0 - 0.005, x1, h, z0 + t + 0.005, o.frame); else B(x0 - 0.005, h - 0.02, z0, x0 + t + 0.005, h, z1, o.frame) }
  fence(0, 0.02, len, 0.02, 0.7); fence(len - t, 0.02, len - t, ret, 0.7); fence(0, 0.02, 0, D, 0.6)
  // cushions
  const n = Math.max(1, Math.round((len - D - t) / 0.72)), w = (len - D - t) / n, seat = (x: number, z: number, a: number, b: number, k: number) => p.add(o.fabric, at(cushion(a - 0.006, 0.155, b - 0.006, k, 0.022), x, y0 + 0.08, z))
  const back = (x: number, z: number, a: number, ry: number, k: number) => { const g = cushion(a - 0.01, 0.17, 0.46, k, 0.04); g.rotateX(Math.PI / 2 - 0.22); p.add(o.fabric, at(g, x, y0 + 0.39, z, 0, ry, 0)) }
  for (let i = 0; i < n; i++) { seat(t + (i + 0.5) * w, (D + t) / 2 + 0.02, w, D - t - 0.02, i + 2); back(t + (i + 0.5) * w, 0.2, w, 0, i + 3) }
  const wx = len - D / 2 - 0.02, m = Math.max(1, Math.round((ret - D) / 0.72)), wl = (ret - D) / m
  seat(wx, (D + t) / 2 + 0.02, D - 0.05, D - t - 0.02, 11); back(wx - 0.05, 0.2, D - 0.2, 0, 13)
  for (let i = 0; i < m; i++) { const z = D + (i + 0.5) * wl; seat(wx, z, D - 0.05, wl, i + 15); back(len - 0.2, z, wl, -Math.PI / 2, i + 21) }
  const pil = (mat: LitMaterial, x: number, z: number, ry: number, k: number, s = 0.46) => p.add(mat, at(pillow(s, s, 0.15, k), x, y0 + 0.36, z, -0.35, ry, 0.06 * (k % 3) - 0.06))
  pil(o.accent, 0.36, 0.36, 0.25, 1); pil(o.accent2, 0.72, 0.38, -0.1, 2, 0.4); pil(o.accent, len - 0.42, 0.4, -0.75, 3, 0.48); pil(o.accent2, len - 0.38, ret - 0.4, -1.75, 4, 0.42); pil(o.accent2, len - D - 0.35, 0.37, 0.1, 5, 0.4)
  return p
}

/** Lounge chair to match */
export function patioChair(o: PatioLook): Parts {
  const p = new Parts(), w = 0.76, t = 0.04
  for (const s of [-1, 1]) { const x = s * (w / 2 - t / 2); p.add(o.frame, pipe([[x, 0.01, 0.36], [x, 0.58, 0.36], [x, 0.6, -0.36], [x, 0.01, -0.4]], 0.016, 0.06, 10)); p.add(o.wood, at(box(0.06, 0.022, 0.62, { bevel: 0.006, grain: 'z' }), x, 0.617, 0)) }
  p.add(o.frame, at(box(w - t, 0.03, 0.03), 0, 0.27, 0.34), at(box(w - t, 0.03, 0.03), 0, 0.27, -0.34)); for (let i = 0; i < 5; i++) p.add(o.wood, at(box(w - 0.07, 0.014, 0.09, { bevel: 0.002 }), 0, 0.285, -0.28 + i * 0.14))
  for (let i = 0; i < 6; i++) p.add(o.wood, at(box(0.07, 0.5, 0.014, { bevel: 0.002, grain: 'y' }), -0.28 + i * 0.112, 0.56, -0.37, -0.2))
  p.add(o.fabric, at(cushion(w - 0.1, 0.15, 0.68, 4, 0.025), 0, 0.37, 0.01)); const b = cushion(w - 0.12, 0.16, 0.5, 6, 0.04); b.rotateX(Math.PI / 2 - 0.24); p.add(o.fabric, at(b, 0, 0.66, -0.24)); p.add(o.accent, at(pillow(0.44, 0.3, 0.13, 8), 0.02, 0.58, -0.08, -0.32))
  return p
}

/** Burning gas: adds light, thickest where you look through the middle of a tongue, hot at the root and thin at the tip */
export function flameMaterial(mats: MaterialSet, color: string, power: number, opacity: number, h: number): LitMaterial {
  const f = mats.copy(mats.plain({ color: '#000000', rough: 1, emissive: color, emissiveIntensity: power, opacity, side: THREE.DoubleSide, envMapIntensity: 0 })), base = f.onBeforeCompile
  f.depthWrite = false; f.blending = THREE.AdditiveBlending; f.defines = { ...f.defines, USE_UV: '' }
  f.onBeforeCompile = (s, r) => { base.call(f, s, r); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float hot=clamp(vUv.x/${h.toFixed(3)},0.,1.); outgoingLight*=mix(vec3(1.25,1.1,.8),vec3(1.,.55,.32),hot); diffuseColor.a*=pow(abs(dot(normalize(vNormal),normalize(vViewPosition))),1.7)*(1.-.75*hot*hot);\n#include <opaque_fragment>`) }
  f.customProgramCacheKey = () => 'hr1|flame' + h; return f
}
/** Tongues of flame, origin at the burner. `core` gives the short bright inner ones. */
export function flames(len: number, n: number, h: number, seed = 3, core = false): G {
  const r = rng(seed), out: G[] = []
  for (let i = 0; i < n; i++) {
    const k = 0.3 + 0.75 * r() ** 1.5, w = (0.6 + r() * 0.8) * (core ? 0.5 : 1), g = lathe([[0.004, 0], [0.024 * w, h * 0.05], [0.031 * w, h * 0.2 * k], [0.022 * w, h * 0.5 * k], [0.009 * w, h * 0.8 * k], [0, h * k]], 10, 3), p = g.attributes.position as THREE.BufferAttribute, ph = r() * 6, tw = r() * 3
    for (let j = 0; j < p.count; j++) { const y = p.getY(j) / h, a = tw + y * 4, x = p.getX(j), z = p.getZ(j) * 0.55; p.setXYZ(j, x * Math.cos(a) - z * Math.sin(a) + 0.045 * Math.sin(y * 5 + ph) * y, p.getY(j), x * Math.sin(a) + z * Math.cos(a) + 0.03 * Math.sin(y * 6.5 + ph * 2) * y) }
    out.push(at(g, ((i + r()) / n - 0.5) * len, 0, (r() - 0.5) * 0.06))
  }
  return merge(out)
}
const fire = (stage: Stage, m: [LitMaterial, LitMaterial], outer: G, inner: G, y: number, to: THREE.Object3D) => [outer, inner].forEach((g, i) => { const f = stage.mesh(g, m[i], [0, y, 0]); f.castShadow = false; to.add(f) })
/** Rectangular cast fire table with a burner trough */
export function fireTable(stage: Stage, o: { stone: LitMaterial; dark: LitMaterial; rock: LitMaterial; fire: [LitMaterial, LitMaterial] }, w = 1.35, d = 0.76, h = 0.4): THREE.Group {
  const p = new Parts(), a = 0.86, b = 0.17
  p.add(o.dark, at(box(w - 0.2, 0.06, d - 0.2), 0, 0.03, 0), at(box(a + 0.01, 0.02, b + 0.01), 0, h - 0.055, 0)); p.add(o.stone, at(box(w - 0.06, h - 0.13, d - 0.06, { bevel: 0.01 }), 0, 0.055 + (h - 0.13) / 2, 0))
  const top = extrude([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], 0.075, { bevel: 0.006, holes: [[[-a / 2, -b / 2], [-a / 2, b / 2], [a / 2, b / 2], [a / 2, -b / 2]]] }); top.rotateX(Math.PI / 2); p.add(o.stone, at(metricUV(top), 0, h - 0.0375, 0))
  for (const s of [-1, 1]) p.add(o.dark, at(box(a, 0.012, 0.012), 0, h + 0.002, s * (b / 2 - 0.004)), at(box(0.012, 0.012, b), s * (a / 2 - 0.004), h + 0.002, 0))
  const g = p.group(stage), r = rng(5); stage.field(new THREE.IcosahedronGeometry(0.02, 0), o.rock, Array.from({ length: 190 }, () => ({ p: [(r() - 0.5) * (a - 0.05), h - 0.035 + r() * 0.016, (r() - 0.5) * (b - 0.04)] as V3, r: [r() * 6, r() * 6, r() * 6] as V3, s: 0.7 + r() * 0.7 })), {}, g)
  fire(stage, o.fire, flames(a * 0.82, 24, 0.25), flames(a * 0.8, 22, 0.13, 8, true), h - 0.03, g)
  return g
}

/** Lean-to pergola off a wall: two posts, double beam, rafters that run out past it, thin slats on top. z = [beam line, wall] */
export function pergola(stage: Stage, o: { x: [number, number]; z: [number, number]; y: number; h: number }, frame: LitMaterial, wood: LitMaterial, w: Win) {
  const { x: [x0, x1], z: [zb, zw], y, h } = o, L = x1 - x0 + 0.6, xc = (x0 + x1) / 2, D = zw - zb + 0.4, part = (i: number): Win => [lerp(...w, i * 0.18), lerp(...w, i * 0.18 + 0.4)]
  stage.field(merge([at(box(0.14, h + 0.12, 0.14, { bevel: 0.004, grain: 'y' }), 0, (h + 0.12) / 2, 0), at(box(0.19, 0.03, 0.19, { bevel: 0.004 }), 0, 0.015, 0)]), frame, [x0, x1].map((x) => ({ p: [x, y, zb] as V3 })), { in: part(0), from: [0, 0.6, 0] })
  stage.add(stage.mesh(merge([at(box(L, 0.2, 0.045, { bevel: 0.003 }), xc, y + h, zb - 0.093), at(box(L, 0.2, 0.045, { bevel: 0.003 }), xc, y + h, zb + 0.093), at(box(L, 0.2, 0.045, { bevel: 0.003 }), xc, y + h, zw - 0.023)]), frame), { in: part(1), from: [0, 0.5, 0] })
  const nr = 7; stage.field(box(0.045, 0.15, D, { bevel: 0.004, grain: 'z' }), wood, Array.from({ length: nr }, (_, i) => ({ p: [x0 - 0.2 + (i * (x1 - x0 + 0.4)) / (nr - 1), y + h + 0.175, zw - D / 2] as V3 })), { in: part(2), from: [0, 0.5, 0], uvJitter: [2, 0.6] })
  const ns = Math.round(D / 0.17); stage.field(box(L, 0.028, 0.048, { bevel: 0.003 }), wood, Array.from({ length: ns }, (_, i) => ({ p: [xc, y + h + 0.264, zw - 0.05 - (i * (D - 0.08)) / (ns - 1)] as V3 })), { in: part(3), from: [0, 0.4, 0], uvJitter: [2, 0.6] })
}

// ---- dining -----------------------------------------------------------------------------------------

/** Teak slat table */
export function patioTable(o: PatioLook, w = 1.9, d = 0.96, h = 0.745): Parts {
  const p = new Parts(), n = 9, sw = (d - 0.1) / n
  for (let i = 0; i < n; i++) p.add(o.wood, at(box(w - 0.17, 0.026, sw - 0.006, { bevel: 0.003, uv: [i * 0.37, i * 0.21] }), 0, h - 0.013, -d / 2 + 0.05 + (i + 0.5) * sw))
  for (const s of [-1, 1]) { p.add(o.wood, at(box(0.082, 0.028, d, { bevel: 0.004, grain: 'z' }), s * (w / 2 - 0.041), h - 0.013, 0), at(box(w - 0.17, 0.027, 0.046, { bevel: 0.003 }), 0, h - 0.013, s * (d / 2 - 0.024))); p.add(o.frame, at(box(w - 0.16, 0.06, 0.03), 0, h - 0.06, s * (d / 2 - 0.09)), at(box(0.03, 0.06, d - 0.18), s * (w / 2 - 0.1), h - 0.06, 0)); for (const z of [-1, 1]) p.add(o.frame, at(box(0.055, h - 0.03, 0.055, { bevel: 0.004 }), s * (w / 2 - 0.1), (h - 0.03) / 2, z * (d / 2 - 0.09))) }
  return p
}
/** Rope-back dining chair with a seat pad */
export function patioDiningChair(o: PatioLook): Parts {
  const p = new Parts(), r = 0.011
  for (const s of [-1, 1]) p.add(o.frame, tube([[s * 0.25, 0.005, 0.24], [s * 0.235, 0.4, 0.215], [s * 0.262, 0.6, 0.17], [s * 0.272, 0.66, 0.02], [s * 0.255, 0.69, -0.14]], r, { seg: 26, radial: 8 }), tube([[s * 0.215, 0.005, -0.27], [s * 0.21, 0.42, -0.21], [s * 0.2, 0.7, -0.235]], r, { seg: 14, radial: 8 }), tube([[s * 0.235, 0.41, 0.215], [s * 0.21, 0.415, -0.21]], r, { seg: 4, radial: 8 }))
  p.add(o.frame, tube([[-0.235, 0.41, 0.215], [0.235, 0.41, 0.215]], r, { seg: 2, radial: 8 }), tube([[-0.21, 0.415, -0.21], [0.21, 0.415, -0.21]], r, { seg: 2, radial: 8 }))
  p.add(o.weave, at(box(0.44, 0.016, 0.42, { bevel: 0.004 }), 0, 0.418, 0), at(curved(0.285, 1.0, 0.27, 0.02, { r: 0.008, dip: 0.05, mid: 18 }), 0, 0.665, 0.02)); p.add(o.fabric, at(cushion(0.43, 0.045, 0.42, 5, 0.012), 0, 0.449, 0.005))
  return p
}
/** Market umbrella: eight panels that sag between the ribs, vent cap, pole and base */
export function umbrella(o: { cloth: LitMaterial; pole: LitMaterial; base: LitMaterial }, R = 1.38, y0 = 2.08, y1 = 2.62): Parts {
  const p = new Parts(), P: number[] = [], U: number[] = [], I: number[] = [], M = 6, K = 48
  const canopy = (r0: number, r1: number, lo: number, hi: number, sag: number, flap: number) => {
    const base = P.length / 3
    for (let j = 0; j <= M; j++) for (let i = 0; i <= K; i++) { const a = (i / K) * TAU, f = (i / K) * 8 % 1, w = 4 * f * (1 - f), t = j / M, q = lerp(r0, r1, t), e = q * (1 - 0.055 * w * t); P.push(Math.cos(a) * e, lerp(hi, lo, t ** 1.18) - sag * w * Math.sin(t * 2.4) * t, Math.sin(a) * e); U.push(a * 0.7, q) }
    for (let i = 0; i <= K; i++) { const q = (base + M * (K + 1) + i) * 3; P.push(P[q] * 1.004, P[q + 1] - flap, P[q + 2] * 1.004); U.push((i / K) * 4.4, r1 + flap) }
    for (let j = 0; j <= M; j++) for (let i = 0; i < K; i++) { const a = base + j * (K + 1) + i, b = a + K + 1; I.push(a, a + 1, b + 1, a, b + 1, b) }
  }
  canopy(0.16, R, y0, y1 - 0.06, 0.05, 0.055); canopy(0.02, 0.27, y1 - 0.045, y1 + 0.03, 0.01, 0.018)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); p.add(o.cloth, g)
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, c = Math.cos(a), s = Math.sin(a); p.add(o.pole, tube([[c * 0.03, y1 - 0.06, s * 0.03], [c * R * 0.55, lerp(y1 - 0.06, y0, 0.5) - 0.012, s * R * 0.55], [c * (R - 0.02), y0 - 0.008, s * (R - 0.02)]], 0.008, { seg: 6, radial: 6 }), tube([[c * 0.03, y0 - 0.12, s * 0.03], [c * R * 0.5, lerp(y1 - 0.06, y0, 0.44) - 0.02, s * R * 0.5]], 0.006, { straight: true, seg: 1, radial: 6 })) }
  p.add(o.pole, at(cyl(0.02, 0.02, y1 - 0.05, 20), 0, (y1 + 0.05) / 2, 0), at(cyl(0.034, 0.034, 0.07, 20, 'y', 0.006), 0, y0 - 0.12, 0), at(lathe([[0, 0.09], [0.012, 0.07], [0.02, 0.045], [0.012, 0.02], [0.03, 0], [0, 0]], 16), 0, y1 + 0.02, 0), at(cyl(0.032, 0.036, 0.26, 20), 0, 0.17, 0)); p.add(o.base, at(cyl(0.24, 0.26, 0.055, 44, 'y', 0.012), 0, 0.03, 0))
  return p
}
/** Plates, glasses and napkins for a chair side at (x, z), diner facing `ry` */
export function setting(o: { china: LitMaterial; cloth: LitMaterial; steel: LitMaterial }): Parts {
  const p = new Parts(); p.add(o.cloth, at(box(0.42, 0.003, 0.3, { bevel: 0.001 }), 0, 0.002, 0), at(softBox(0.09, 0.014, 0.17, 0.006, 2), -0.17, 0.01, 0, 0, 0.12)); p.add(o.china, at(lathe([[0, 0.004], [0.08, 0.004], [0.128, 0.018], [0.13, 0.021], [0.08, 0.009], [0, 0.009]], 36), 0, 0.004, 0), at(lathe([[0, 0.004], [0.06, 0.004], [0.094, 0.016], [0.096, 0.019], [0.06, 0.009], [0, 0.009]], 32), 0, 0.012, 0))
  p.add(o.steel, at(box(0.014, 0.003, 0.19), 0.155, 0.007, 0), at(box(0.014, 0.003, 0.19), 0.18, 0.007, 0)); return p
}

// ---- cooking and heating ----------------------------------------------------------------------------

/** Stainless gas grill on a cabinet, 1.5 m with side shelves. Faces +z. */
export function gasGrill(o: { steel: LitMaterial; dark: LitMaterial; knob: LitMaterial }): Parts {
  const p = new Parts(), W = 0.84, S = (g: G, m = o.steel) => p.add(m, g)
  S(at(box(W, 0.6, 0.52, { bevel: 0.006, grain: 'x' }), 0, 0.42, -0.02)); S(at(box(W - 0.02, 0.09, 0.5), 0, 0.09, -0.02), o.dark)
  for (const s of [-1, 1]) { S(at(box(W / 2 - 0.02, 0.5, 0.02, { bevel: 0.004, grain: 'x' }), (s * W) / 4, 0.41, 0.25)); S(pipe([[s * 0.05, 0.52, 0.26], [s * 0.05, 0.52, 0.295], [s * 0.05, 0.3, 0.295], [s * 0.05, 0.3, 0.26]], 0.007, 0.012, 8)); S(at(box(0.33, 0.035, 0.46, { bevel: 0.006, grain: 'x' }), s * (W / 2 + 0.165), 0.88, -0.01)); S(at(box(0.33, 0.09, 0.03, { bevel: 0.005 }), s * (W / 2 + 0.165), 0.84, 0.22)); for (const z of [-0.2, 0.2]) S(at(cyl(0.035, 0.035, 0.03, 20, 'x', 0.004), s * (W / 2 - 0.08), 0.036, z), o.dark) }
  S(at(box(W, 0.13, 0.05, { bevel: 0.008 }), 0, 0.79, 0.26, -0.22)); for (let i = 0; i < 5; i++) { S(at(cyl(0.026, 0.029, 0.03, 24, 'z', 0.004), -0.31 + i * 0.155, 0.79, 0.3, -0.22), o.knob); S(at(cyl(0.034, 0.034, 0.006, 24, 'z'), -0.31 + i * 0.155, 0.787, 0.286, -0.22)) }
  const hood: [number, number][] = [[-0.27, 0]]; for (let i = 0; i <= 14; i++) { const a = Math.PI * (1 - i / 14) * 0.94 + 0.05; hood.push([Math.cos(a) * 0.268 + 0.005, 0.06 + Math.sin(a) * 0.25]) } hood.push([0.275, 0]); const lid = extrude(hood, W - 0.05, { bevel: 0.004, grain: 'z' }); lid.rotateY(Math.PI / 2); lid.scale(1, 1, -1); const ix = lid.index ? null : lid.attributes.position.count; if (ix) flipFaces(lid); S(at(metricUV(lid, 'x'), 0, 0.89, -0.01))
  for (const s of [-1, 1]) S(at(box(0.04, 0.31, 0.53, { bevel: 0.01 }), s * (W / 2 - 0.02), 1.03, -0.01), o.dark)
  S(pipe([[-0.32, 1.06, 0.245], [-0.32, 1.06, 0.3], [0.32, 1.06, 0.3], [0.32, 1.06, 0.245]], 0.012, 0.02, 12)); S(at(cyl(0.035, 0.035, 0.012, 28, 'z', 0.002), 0, 1.13, 0.225, -0.75)); S(at(box(W, 0.02, 0.5), 0, 0.885, -0.01), o.dark)
  return p
}
/** Mirror a geometry's winding after a negative scale */
function flipFaces(g: G) { for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k] as THREE.BufferAttribute; if (!a) continue; const s = a.itemSize, d = a.array as Float32Array; for (let i = 0; i < a.count; i += 3) for (let c = 0; c < s; c++) { const t = d[(i + 1) * s + c]; d[(i + 1) * s + c] = d[(i + 2) * s + c]; d[(i + 2) * s + c] = t } } }

/** Round stacked-stone fire pit with a cap, burner and flames */
export function stonePit(stage: Stage, o: { stone: LitMaterial; cap: LitMaterial; dark: LitMaterial; rock: LitMaterial; fire: [LitMaterial, LitMaterial] }, R = 0.62, H = 0.42): THREE.Group {
  const g = new THREE.Group(), r = rng(17), items: FieldItem[] = [], tint = ['#ffffff', '#d9d2c6', '#c5bfb6', '#efe2cc', '#b3aca4']
  for (let c = 0, y = 0; c < 4; c++) { const h = (H - 0.05) / 4; let a = r(); const end = a + TAU; while (a < end - 0.05) { const w = Math.min(0.16 + r() * 0.16, (end - a) * R), da = w / R, m = a + da / 2; items.push({ p: [Math.cos(m) * (R - 0.07), y + h / 2, Math.sin(m) * (R - 0.07)], r: [0, -m + Math.PI / 2, (r() - 0.5) * 0.02], s: [(w - 0.008) / 0.24, (h - 0.006) / 0.1, 1 + r() * 0.12], color: tint[Math.floor(r() * 5)] }); a += da } y += h }
  stage.field(box(0.24, 0.1, 0.14, { bevel: 0.012 }), o.stone, items, { uvJitter: [1.6, 1.6] }, g)
  const caps: FieldItem[] = Array.from({ length: 12 }, (_, i) => { const a = ((i + 0.5) / 12) * TAU; return { p: [Math.cos(a) * (R - 0.09), H - 0.022, Math.sin(a) * (R - 0.09)], r: [0, -a + Math.PI / 2, 0] } })
  const q = extrude([[-0.158, 0.12], [0.158, 0.12], [0.092, -0.12], [-0.092, -0.12]].map(([a, b]) => [a, b]) as [number, number][], 0.05, { bevel: 0.006 }); q.rotateX(Math.PI / 2); stage.field(metricUV(q), o.cap, caps, { uvJitter: [1.6, 1.6] }, g)
  g.add(stage.mesh(cyl(R - 0.17, R - 0.17, 0.02, 40), o.dark, [0, H - 0.12, 0])); stage.field(new THREE.IcosahedronGeometry(0.03, 0), o.rock, Array.from({ length: 170 }, () => { const a = r() * TAU, d = Math.sqrt(r()) * (R - 0.21); return { p: [Math.cos(a) * d, H - 0.095 + r() * 0.02, Math.sin(a) * d] as V3, r: [r() * 6, r() * 6, 0] as V3, s: 0.7 + r() * 0.7 } }), {}, g)
  const cross = (n: number, h: number, core: boolean) => merge([0, 1, 2].map((i) => at(flames(0.4, n, h, 4 + i, core), 0, 0, 0, 0, i * 1.05))); fire(stage, o.fire, cross(9, 0.38, false), cross(8, 0.2, true), H - 0.09, g)
  return g
}

// ---- small things -----------------------------------------------------------------------------------

/** Adirondack chair, facing +z */
export function adirondack(m: LitMaterial): Parts {
  const p = new Parts(), A = (g: G) => p.add(m, g)
  for (const s of [-1, 1]) { const g = extrude([[-0.5, 0], [-0.42, 0], [0.34, 0.3], [0.38, 0.38], [0.3, 0.4], [-0.5, 0.09]].map(([a, b]) => [a, b]) as [number, number][], 0.024, { bevel: 0.002 }); g.rotateY(-Math.PI / 2); A(at(g, s * 0.265, 0, 0)); A(at(box(0.024, 0.53, 0.11, { grain: 'y', bevel: 0.003 }), s * 0.292, 0.265, 0.31)); A(at(box(0.14, 0.022, 0.72, { grain: 'z', bevel: 0.006 }), s * 0.33, 0.545, 0.04)); A(at(box(0.024, 0.34, 0.09, { grain: 'y' }), s * 0.292, 0.38, -0.24)) }
  for (let i = 0; i < 6; i++) A(at(box(0.53, 0.02, 0.078, { bevel: 0.004 }), 0, 0.385 - i * 0.034, 0.3 - i * 0.086, 0.38))
  for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.078, h = 0.86 - 0.02 * (i - 3) ** 2; A(at(box(0.07, h, 0.019, { bevel: 0.005, grain: 'y' }), x * 1.02, 0.17 + (h / 2) * 0.93, -0.2 - (h / 2) * 0.4, -0.4, 0, -(i - 3) * 0.018)) }
  A(at(box(0.62, 0.07, 0.022), 0, 0.53, -0.36, -0.4)); A(at(box(0.52, 0.07, 0.022), 0, 0.88, -0.51, -0.4)); return p
}
/** Tapered planter, square or round */
export function planter(m: LitMaterial, soil: LitMaterial, w: number, h: number, round = false): Parts {
  const p = new Parts(), seg = round ? 44 : 4, k = round ? 1 : Math.SQRT2, g = lathe([[0, 0], [w * 0.36 * k, 0], [w * 0.37 * k, 0.012], [w * 0.5 * k, h - 0.01], [w * 0.49 * k, h], [w * 0.44 * k, h], [w * 0.42 * k, h - 0.06]], seg, 0.4); if (!round) g.rotateY(Math.PI / 4)
  p.add(m, metricUV(g, 'x')); const s = cyl(w * 0.42 * k, w * 0.42 * k, 0.01, seg); if (!round) s.rotateY(Math.PI / 4); p.add(soil, at(s, 0, h - 0.055, 0)); return p
}
/** Cafe lights sagging between hooks: cord, sockets, and globes as a field */
export function stringLights(stage: Stage, spans: [V3, V3][], o: { cord: LitMaterial; bulb: LitMaterial; glass?: LitMaterial }, sag = 0.28, pitch = 0.42) {
  const cords: G[] = [], items: FieldItem[] = []
  for (const [a, b] of spans) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(3, Math.round(L / pitch)), f = (t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)]
    cords.push(tube(Array.from({ length: 13 }, (_, i) => f(i / 12)), 0.004, { seg: 26, radial: 5 })); for (let i = 0; i < n; i++) items.push({ p: f((i + 0.5) / n) })
  }
  const hang = stage; hang.add(stage.mesh(merge(cords), o.cord))
  hang.field(merge([at(cyl(0.012, 0.014, 0.045, 10), 0, -0.028, 0), at(cyl(0.017, 0.013, 0.012, 10), 0, -0.052, 0)]), o.cord, items)
  hang.field(lathe([[0, -0.118], [0.018, -0.112], [0.027, -0.094], [0.026, -0.078], [0.013, -0.056], [0, -0.055]], 14, 3), o.bulb, items, { castShadow: false })
}
/** Coach light for a wall that faces +z */
export function wallLantern(o: { iron: LitMaterial; glow: LitMaterial; glass: LitMaterial }): Parts {
  const p = new Parts(), w = 0.075, h = 0.24, z = 0.15, I = (g: G) => p.add(o.iron, g)
  I(at(box(0.11, 0.2, 0.018, { bevel: 0.004 }), 0, 0.03, 0.009)); I(pipe([[0, 0.05, 0.01], [0, 0.05, 0.08], [0, 0.2, 0.08], [0, 0.2, z], [0, 0.15, z]], 0.008, 0.04, 8)); const roof = lathe([[0, 0.075], [0.03, 0.06], [(w + 0.022) * 1.414, 0.008], [(w + 0.022) * 1.414, 0], [0, 0]], 4, 0.2); roof.rotateY(Math.PI / 4); I(at(metricUV(roof), 0, 0.08, z)); I(at(box(w * 1.7, 0.012, w * 1.7), 0, 0.08 - h, z))
  for (const [x, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) I(tube([[x * w * 0.85, 0.08 - h, z + q * w * 0.85], [x * w, 0.08, z + q * w]], 0.0055, { straight: true, seg: 1, radial: 5 }))
  p.add(o.glow, at(lathe([[0, -0.03], [0.02, -0.022], [0.026, 0.005], [0.015, 0.034], [0, 0.036]], 16, 3), 0, -0.02, z)); p.add(o.glass, at(box(w * 1.8, h - 0.01, w * 1.8, { bevel: 0 }), 0, 0.08 - h / 2, z)); return p
}

// ---- what the old deck had on it ------------------------------------------------------------------------

/** Stackable white resin chair, facing +z */
export function resinChair(m: LitMaterial): Parts {
  const p = new Parts(), A = (g: G) => p.add(m, g), leg = (x: number, z: number, h: number, dx: number, dz: number) => { const g = lathe([[0, 0], [0.02, 0], [0.034, h], [0, h]], 6, 1); g.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, -dx / h, 0, -dz / h, 0)); return at(metricUV(g, 'y'), x, 0, z) }
  A(leg(0.27, 0.24, 0.62, 0.02, 0.02)); A(leg(-0.27, 0.24, 0.62, -0.02, 0.02)); A(leg(0.24, -0.27, 0.42, 0.03, -0.06)); A(leg(-0.24, -0.27, 0.42, -0.03, -0.06))
  A(at(soft(0.5, 0.03, 0.46, { r: 0.012, mid: [6, 1, 6], shape: (q, u) => { q.y -= 0.022 * (1 - u.x * u.x) * (1 - u.z * u.z); if (u.z > 0.6) q.y -= (u.z - 0.6) * 0.05 } }), 0, 0.42, 0.01)); for (const s of [-1, 1]) A(tube([[s * 0.28, 0.625, 0.27], [s * 0.295, 0.655, 0.12], [s * 0.285, 0.655, -0.12], [s * 0.23, 0.68, -0.27]], 0.024, { seg: 14, radial: 7 }))
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.074, g = soft(0.052, 0.4, 0.012, { r: 0.005, mid: [1, 6, 1], shape: (q, u) => { q.z -= 0.03 * u.y; q.x *= 1 + 0.14 * u.y } }); A(at(g, x * 1.05, 0.64, -0.265 + 0.03 * (Math.abs(i - 2.5) / 2.5) ** 2)) }
  A(at(curved(0.62, 0.52, 0.075, 0.022, { r: 0.009, mid: 12 }), 0, 0.86, 0.325)); A(at(curved(0.62, 0.48, 0.04, 0.016, { r: 0.007, mid: 12 }), 0, 0.45, 0.355)); return p
}
/** Charcoal kettle grill on three legs */
export function kettleGrill(o: { enamel: LitMaterial; steel: LitMaterial; dark: LitMaterial }): Parts {
  const p = new Parts(), arc = (from: number, to: number, r: number): [number, number][] => Array.from({ length: 11 }, (_, i) => { const a = lerp(from, to, i / 10); return [Math.max(0, Math.cos(a) * r), Math.sin(a) * r * 0.82] })
  p.add(o.enamel, at(lathe([...arc(-Math.PI / 2, 0, 0.285), [0.292, 0.002], [0.28, 0.004]], 44, 1.2), 0, 0.72, 0), at(lathe([[0.292, 0], [0.292, 0.014], ...arc(0.04, Math.PI / 2, 0.285)], 44, 1.2), 0.012, 0.728, 0, 0.05, 0, -0.04))
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; p.add(o.steel, tube([[Math.cos(a) * 0.17, 0.52, Math.sin(a) * 0.17], [Math.cos(a) * 0.31, i ? 0.07 : 0.005, Math.sin(a) * 0.31]], 0.011, { straight: true, seg: 1, radial: 8 })); if (i) p.add(o.dark, at(cyl(0.07, 0.07, 0.035, 24, 'z', 0.006), Math.cos(a) * 0.32, 0.07, Math.sin(a) * 0.32, 0, -a - Math.PI / 2, 0)) }
  p.add(o.steel, at(lathe([[0, 0], [0.13, 0.012], [0.15, 0.03], [0.146, 0.03], [0, 0.008]], 28), 0, 0.3, 0)); p.add(o.dark, pipe([[-0.06, 0.955, 0], [-0.06, 1.0, 0], [0.06, 1.0, 0], [0.06, 0.955, 0]], 0.011, 0.02, 8), pipe([[-0.05, 0.7, 0.28], [-0.05, 0.7, 0.34], [0.05, 0.7, 0.34], [0.05, 0.7, 0.28]], 0.01, 0.02, 8)); return p
}
/** Contractor's wheelbarrow, nose toward +x */
export function wheelbarrow(o: { tray: LitMaterial; wood: LitMaterial; dark: LitMaterial; load?: LitMaterial }): Parts {
  const p = new Parts(), ring = (x0: number, x1: number, w: number, y: number): V3[] => [[x0, y, -w], [x1, y, -w * 0.8], [x1, y, w * 0.8], [x0, y, w]], a = ring(-0.42, 0.62, 0.34, 0.66), b = ring(-0.24, 0.3, 0.2, 0.34), P: number[] = []
  const quad = (...v: V3[]) => { for (const i of [0, 1, 2, 0, 2, 3]) P.push(...v[i]) }
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(a[i], a[j], b[j], b[i]) } quad(b[0], b[1], b[2], b[3])
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); p.add(o.tray, metricUV(g), tube([...a, a[0]], 0.011, { straight: true, seg: 40, radial: 7 }))
  for (const s of [-1, 1]) { p.add(o.wood, at(box(1.62, 0.036, 0.036), -0.2, 0.36, s * 0.24, 0, s * 0.11, 0.085)); p.add(o.dark, tube([[-0.36, 0.34, s * 0.26], [-0.4, 0.02, s * 0.28], [-0.12, 0.02, s * 0.26], [-0.08, 0.36, s * 0.24]], 0.011, { straight: true, seg: 12, radial: 7 }), at(cyl(0.02, 0.02, 0.13, 12, 'x'), -1.0, 0.29, s * 0.33, 0, s * 0.11, 0.085)) }
  p.add(o.dark, at(new THREE.TorusGeometry(0.155, 0.045, 10, 30), 0.62, 0.2, 0), at(cyl(0.1, 0.1, 0.05, 20, 'z'), 0.62, 0.2, 0)); if (o.load) { const s = new THREE.SphereGeometry(1, 20, 8, 0, TAU, 0, Math.PI / 2); s.scale(0.42, 0.2, 0.25); p.add(o.load, metricUV(at(s, 0.08, 0.56, 0))) }
  return p
}
/** Two-handled clamshell digger standing upright, blades at the origin */
export function holeDigger(o: { wood: LitMaterial; steel: LitMaterial }): Parts {
  const p = new Parts(); for (const s of [-1, 1]) { p.add(o.wood, tube([[s * 0.035, 0.28, 0], [s * 0.05, 0.7, 0], [s * 0.11, 1.5, 0]], 0.019, { seg: 8, radial: 9 })); const g = new THREE.CylinderGeometry(0.085, 0.07, 0.3, 14, 1, true, s > 0 ? 0.25 : Math.PI + 0.25, Math.PI - 0.5); p.add(o.steel, metricUV(at(g, 0, 0.15, 0))) } return p
}
/** Sloppy heap of dug earth */
export function mound(r0: number, h: number, seed = 1): G {
  const g = new THREE.SphereGeometry(1, 30, 12, 0, TAU, 0, Math.PI / 2), p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.12 * Math.sin(a * 3 + seed) + 0.07 * Math.sin(a * 7 + seed * 2), q = Math.hypot(x, z); p.setXYZ(i, x * r0 * k, h * Math.max(0, 1 - q) ** 0.8 * (1 + 0.2 * Math.sin(x * 9 + seed) * Math.cos(z * 8)) - 0.01, z * r0 * k) }
  g.computeVertexNormals(); return metricUV(g)
}
export const disc = (r: number, h: number, n = 40) => { const g = extrude(circle(r, n), h); g.rotateX(-Math.PI / 2); return metricUV(g) }
export { mergeGeometries }
