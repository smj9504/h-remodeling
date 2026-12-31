import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, plane, rng, softBox, tube, type V3 } from './geo'
import { type Opening } from './envelope'
import type { LitMaterial } from '../engine/materials'
import type { FieldItem, Stage } from '../engine/stage'

/** Bathroom fixtures and finishes. Wall-hung pieces use wall coordinates (x along the wall, y up, z out); floor pieces stand on y=0. */
type Mat = LitMaterial
type G = THREE.BufferGeometry
type Ring = V3[]

/** Collects geometry by material, so a whole fixture costs one mesh per material. */
export class Parts {
  private m = new Map<Mat, G[]>()
  constructor(readonly s: Stage) {}
  put(mat: Mat, g: G, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const l = this.m.get(mat) ?? []; l.push(at(g, x, y, z, rx, ry, rz)); this.m.set(mat, l); return this }
  group(pos: V3 = [0, 0, 0], ry = 0) {
    const g = new THREE.Group(); g.position.set(...pos); g.rotation.y = ry
    this.m.forEach((l, mat) => { const o = this.s.mesh(merge(l), mat); if (mat.emissive.getHex()) o.castShadow = false; g.add(o) })
    return g
  }
}

// ---- shader extensions ---------------------------------------------------------------------------

function extend(m: Mat, key: string, fn: (s: THREE.WebGLProgramParametersWithUniforms) => void) {
  const base = m.onBeforeCompile, k = m.customProgramCacheKey()
  m.onBeforeCompile = (s, r) => { base.call(m, s, r); fn(s) }
  m.customProgramCacheKey = () => k + key
}

/** Makes texture coordinates of an instanced unit tile follow its size, so cut tiles are cut and not squeezed. */
export function metricInstances(mesh: THREE.InstancedMesh) {
  mesh.userData.uvScale = [0, 1] // instance axes that stretch u and v, for exporters
  extend(mesh.material as Mat, '|tile', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', 'vec2 uvT=uv*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));\n#define uv uvT\n#include <uv_vertex>\n#undef uv')
  })
  return mesh
}

/** Same idea for unit-height battens: the grain runs up the piece. */
export function metricLength(mesh: THREE.InstancedMesh) {
  mesh.userData.uvScale = [1, -1]
  extend(mesh.material as Mat, '|len', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', 'vec2 uvT=uv*vec2(length(instanceMatrix[1].xyz),1.);\n#define uv uvT\n#include <uv_vertex>\n#undef uv')
  })
  return mesh
}

export interface Strip { a: V3; b: V3; color: THREE.ColorRepresentation; power: number; /** Side the tape faces; omit for a bare glowing line */ face?: V3; on: (p: number) => number }
const NS = 10
/**
 * LED tape as real line lights: exact irradiance of a glowing segment, added to every surface of the room.
 * This is what gives niches, slat edges and the mirror their soft gradient.
 */
export function ledStrips(stage: Stage, strips: Strip[]) {
  stage.group.userData.strips = strips // for the still exporter
  const o = stage.group.position, v = (p: V3) => new THREE.Vector3(...p), pad = <T>(l: T[], f: () => T) => [...l, ...Array.from({ length: NS - l.length }, f)]
  const col = strips.map((s) => new THREE.Color(s.color).multiplyScalar(s.power)), zero = () => new THREE.Vector3()
  const u = {
    sA: { value: pad(strips.map((s) => v(s.a).add(o)), zero) }, sB: { value: pad(strips.map((s) => v(s.b).add(o)), () => new THREE.Vector3(0, 1, 0)) },
    sN: { value: pad(strips.map((s) => v(s.face ?? [0, 0, 0])), zero) }, sC: { value: pad(col.map((c) => c.clone()), () => new THREE.Color(0)) },
  }
  stage.tween((p) => strips.forEach((s, i) => u.sC.value[i].copy(col[i]).multiplyScalar(s.on(p))))
  stage.mats.all.forEach((m) => {
    if (m.userData.glass) return
    extend(m, '|led', (s) => {
      Object.assign(s.uniforms, u)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 sA[${NS}],sB[${NS}],sC[${NS}],sN[${NS}];
vec3 ledLight(vec3 p,vec3 n){ vec3 e=vec3(0.); for(int i=0;i<${NS};i++){ if(sC[i].r<=1e-5) continue; vec3 a=sA[i]-p,b=sB[i]-p,t=normalize(sB[i]-sA[i]); float ta=dot(a,t),tb=dot(b,t); vec3 h=a-t*ta; float h2=max(dot(h,h),3e-4),la=sqrt(ta*ta+h2),lb=sqrt(tb*tb+h2);
vec3 f=h/h2*(tb/lb-ta/la)+t*(1./la-1./lb); float l=length(sN[i]); e+=sC[i]*max(dot(f,n),0.)*(1.-l+max(0.,dot(-normalize(f),sN[i]))); } return e; }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{ vec3 wp=cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz; reflectedLight.indirectDiffuse+=ledLight(wp,inverseTransformDirection(normal,viewMatrix))*BRDF_Lambert(material.diffuseColor); }`)
    })
  })
}

let nested = false
/**
 * True planar reflection. `mirror` replaces the surface; `floor` adds the grazing-angle sheen of polished stone on top of it.
 * Only redrawn when the camera or the story moved, and skipped while light probes are being baked.
 */
export class PlanarReflection extends THREE.Mesh<G, THREE.ShaderMaterial> {
  private rt: THREE.WebGLRenderTarget
  private cam = new THREE.PerspectiveCamera()
  private key = ''
  constructor(g: G, readonly stage: Stage, o: { floor?: boolean; res?: number; tint?: THREE.ColorRepresentation; soft?: number }) {
    super(g, new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, M: { value: new THREE.Matrix4() }, on: { value: 0 }, k: { value: 1 }, tint: { value: new THREE.Color(o.tint ?? '#ffffff') }, soft: { value: o.soft ?? 0 } },
      vertexShader: 'uniform mat4 M; varying vec4 q; varying vec3 w; void main(){ q=M*vec4(position,1.); w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D t; uniform float on,k,soft; uniform vec3 tint; varying vec4 q; varying vec3 w; void main(){ vec2 c=q.xy/q.w; vec3 r=mix(vec3(.35),texture2D(t,c,soft).rgb,on);
${o.floor ? 'float n=clamp(normalize(cameraPosition-w).y,0.,1.); gl_FragColor=vec4(min(r,vec3(12.))*tint*on*k*(.045+.955*pow(1.-n,5.)),1.);' : 'gl_FragColor=vec4(r*tint,1.);'} }`,
      ...(o.floor ? { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } : {}),
    }))
    const n = o.res ?? 1024
    this.rt = new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 })
    this.material.uniforms.t.value = this.rt.texture
    this.userData.overlay = true
    this.addEventListener('dispose', () => this.rt.dispose())
  }
  override onBeforeRender = (r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => {
    const u = this.material.uniforms, main = camera as THREE.PerspectiveCamera
    // Cube-face cameras belong to the light and reflection bakes
    if (nested || !main.isPerspectiveCamera || Math.abs(main.fov) === 90) { u.on.value = 0; return }
    u.on.value = 1
    const N = new THREE.Vector3(0, 0, 1).transformDirection(this.matrixWorld), P = new THREE.Vector3().setFromMatrixPosition(this.matrixWorld), eye = new THREE.Vector3().setFromMatrixPosition(main.matrixWorld)
    if (eye.clone().sub(P).dot(N) < 0) return
    const key = [...main.matrixWorld.elements, main.projectionMatrix.elements[0], main.projectionMatrix.elements[5], this.stage.mats.uniforms.uP.value].map((x) => x.toFixed(4)).join()
    if (key === this.key) return
    this.key = key
    const c = this.cam, plane3 = new THREE.Plane().setFromNormalAndCoplanarPoint(N, P), flip = new THREE.Matrix4(), { x, y, z } = N, d = plane3.constant
    flip.set(1 - 2 * x * x, -2 * x * y, -2 * x * z, -2 * d * x, -2 * x * y, 1 - 2 * y * y, -2 * y * z, -2 * d * y, -2 * x * z, -2 * y * z, 1 - 2 * z * z, -2 * d * z, 0, 0, 0, 1)
    // A reflected camera is left-handed; mirror its x axis back so triangle winding stays valid, and flip u in the lookup instead
    c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false
    c.matrixWorld.multiplyMatrices(flip, main.matrixWorld).multiply(new THREE.Matrix4().makeScale(-1, 1, 1)); c.matrix.copy(c.matrixWorld); c.matrixWorldInverse.copy(c.matrixWorld).invert()
    c.position.setFromMatrixPosition(c.matrixWorld)
    c.projectionMatrix.copy(main.projectionMatrix); c.far = main.far
    c.projectionMatrix.elements[8] *= -1
    u.M.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse).multiply(this.matrixWorld)
    // Oblique near plane: nothing behind the mirror is drawn
    const pl = plane3.clone().applyMatrix4(c.matrixWorldInverse), e = c.projectionMatrix.elements, v4 = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant)
    const q = new THREE.Vector4((Math.sign(v4.x) + e[8]) / e[0], (Math.sign(v4.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); v4.multiplyScalar(2 / v4.dot(q))
    e[2] = v4.x; e[6] = v4.y; e[10] = v4.z + 1 - 0.0005; e[14] = v4.w
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    const rt = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, clear = r.autoClear
    nested = true; this.visible = false; r.shadowMap.autoUpdate = false; r.autoClear = true
    r.setRenderTarget(this.rt); r.state.buffers.depth.setMask(true); r.clear(); r.render(scene, c)
    r.setRenderTarget(rt); r.shadowMap.autoUpdate = auto; r.autoClear = clear; this.visible = true; nested = false
  }
}

// ---- tiles -----------------------------------------------------------------------------------------

export interface TileArea {
  /** Lower-left corner of the area and its orientation: x along the row, y up the rows, z out of the surface */
  o: V3; r: V3; w: number; h: number
  tw: number; th: number; gap?: number
  /** Shift of every other row, as a fraction of the tile */
  shift?: number; x0?: number; y0?: number
  holes?: Opening[]
  /** Arrival and departure of a tile whose centre is (cx,cy), as window */
  in?: (cx: number, cy: number) => [number, number]; out?: (cx: number, cy: number) => [number, number]
  from?: V3; to?: V3; toSpin?: number; lift?: number; seed?: number; tint?: string[]
  /** Metres covered by the picture of the stone: every tile is then cut from a different place inside it, never across its edge */
  face?: [number, number]
  /** Continue the pattern of the texture across tiles instead of giving every tile its own print */
  continuous?: boolean
}
export interface TileSet { items: FieldItem[]; clips: { p: V3; r: V3; cx: number; cy: number }[] }

/** Lays tiles over an area, cutting them around openings. */
export function layTiles(a: TileArea): TileSet {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...a.r)), O = new THREE.Vector3(...a.o), items: FieldItem[] = [], clips: TileSet['clips'] = [], rnd = rng(a.seed ?? 7), gap = a.gap ?? 0.0022
  const put = (x: number, y: number, z: number): V3 => { const v = new THREE.Vector3(x, y, z).applyQuaternion(q).add(O); return [v.x, v.y, v.z] }
  const dir = (v?: V3): V3 | undefined => { if (!v) return v; const d = new THREE.Vector3(...v).applyQuaternion(q); return [d.x, d.y, d.z] }
  const from = dir(a.from), to = dir(a.to), lift = a.lift ?? 0
  for (let row = 0, y = -(a.y0 ?? 0); y < a.h - 1e-3; row++, y += a.th) {
    for (let x = -(a.x0 ?? 0) - (row % 2 ? (a.shift ?? 0) * a.tw : 0); x < a.w - 1e-3; x += a.tw) {
      const cx = x + a.tw / 2, cy = y + a.th / 2, uv0 = (a.continuous ? [0, 0] : a.face ? a.face.map((f, i) => { const q = rnd() * 2, t = i ? a.th : a.tw; return Math.floor(q) * f + (t < f ? t / 2 + (q % 1) * (f - t) : f / 2) }) : [rnd() * 7, rnd() * 5]) as [number, number], color = a.tint?.[Math.floor(rnd() * a.tint.length)]
      let rects: Opening[] = [[Math.max(0, x), Math.max(0, y), Math.min(a.w, x + a.tw), Math.min(a.h, y + a.th)]]
      for (const h of a.holes ?? []) rects = rects.flatMap((r) => {
        if (h[0] >= r[2] - 1e-4 || h[2] <= r[0] + 1e-4 || h[1] >= r[3] - 1e-4 || h[3] <= r[1] + 1e-4) return [r]
        const m0 = Math.max(r[1], h[1]), m1 = Math.min(r[3], h[3])
        return ([[r[0], r[1], r[2], m0], [r[0], m1, r[2], r[3]], [r[0], m0, h[0], m1], [h[2], m0, r[2], m1]] as Opening[]).filter((s) => s[2] - s[0] > 1e-3 && s[3] - s[1] > 1e-3)
      })
      for (const [x0, y0, x1, y1] of rects) {
        if (x1 - x0 < 0.012 || y1 - y0 < 0.012) continue
        // Joints only where a real tile edge is; pieces cut from one tile butt together
        const g0 = x0 <= x + 1e-4 ? gap / 2 : 0, g1 = x1 >= x + a.tw - 1e-4 ? gap / 2 : 0, h0 = y0 <= y + 1e-4 ? gap / 2 : 0, h1 = y1 >= y + a.th - 1e-4 ? gap / 2 : 0
        const mx = (x0 + g0 + x1 - g1) / 2, my = (y0 + h0 + y1 - h1) / 2
        items.push({ p: put(mx, my, lift), r: a.r, s: [x1 - x0 - g0 - g1, y1 - y0 - h0 - h1, 1], in: a.in?.(cx, cy), out: a.out?.(cx, cy), from, to, toSpin: a.toSpin && a.toSpin * (rnd() - 0.5) * 2, color, uv: a.continuous ? [mx, my] : [uv0[0] + mx - cx, uv0[1] + my - cy] })
      }
      const free = (u: number, v: number) => u > 0.03 && u < a.w - 0.03 && v > 0.03 && v < a.h - 0.03 && !(a.holes ?? []).some((h) => u > h[0] - 0.02 && u < h[2] + 0.02 && v > h[1] - 0.02 && v < h[3] + 0.02)
      if (a.tw > 0.5) {
        for (const k of [0.07, 0.36, 0.66, 0.93]) if (free(x + a.tw * k, y)) clips.push({ p: put(x + a.tw * k, y, lift), r: a.r, cx, cy })
        for (const k of [0.14, 0.52, 0.86]) if (free(x, y + a.th * k)) clips.push({ p: put(x, y + a.th * k, lift), r: [a.r[0], a.r[1], a.r[2] + Math.PI / 2], cx, cy })
      }
    }
  }
  return { items, clips }
}
export const tileGeo = (t = 0.009, bevel = 0.0007) => box(1, 1, t, { bevel, grain: 'x' })
/** Tile levelling clip across a horizontal joint: white strap and red wedge */
export const clipWedge = () => at(extrude([[0, 0], [0.062, 0], [0.062, 0.017], [0.052, 0.017], [0, 0.004]], 0.015, { bevel: 0.0008 }), 0, -0.031, 0.006, Math.PI / 2, 0, Math.PI / 2)
export const clipStrap = () => merge([box(0.021, 0.0035, 0.034, { bevel: 0.0005 }), at(box(0.026, 0.03, 0.0016, { bevel: 0 }), 0, 0, 0.0065)])

// ---- lofted porcelain ------------------------------------------------------------------------------

/** Skin a stack of closed rings into one smooth surface. Rings run upward outside, downward inside. */
export function loft(rings: Ring[], o: { cap0?: boolean; cap1?: boolean } = {}): G {
  const n = rings[0].length, P: number[] = [], I: number[] = []
  rings.forEach((r) => r.forEach((q) => P.push(...q)))
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n; I.push(a, c, b, b, c, d) }
  const cap = (r: Ring, up: boolean) => {
    const s = P.length / 3, m = r.reduce((t, q) => [t[0] + q[0] / n, t[1] + q[1] / n, t[2] + q[2] / n] as V3, [0, 0, 0] as V3)
    r.forEach((q) => P.push(...q)); P.push(...m)
    for (let i = 0; i < n; i++) I.push(...(up ? [s + n, s + ((i + 1) % n), s + i] : [s + n, s + i, s + ((i + 1) % n)]))
  }
  if (o.cap0) cap(rings[0], false)
  if (o.cap1) cap(rings[rings.length - 1], true)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals()
  return metricUV(g, 'x')
}
type Two = number | [number, number]
/** Super-ellipse ring in the XZ plane; pairs give a different length or squareness to the -x and +x half */
export function oval(a: Two, b: number, n: Two, y: number | ((c: number) => number), o: { seg?: number; cx?: number; cz?: number; turn?: boolean } = {}): Ring {
  const seg = o.seg ?? 56, pick = (v: Two, i: number) => (typeof v === 'number' ? v : v[i])
  return Array.from({ length: seg }, (_, i) => {
    const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), h = c >= 0 ? 1 : 0, e = 2 / pick(n, h), x = pick(a, h) * Math.sign(c) * Math.abs(c) ** e, z = b * Math.sign(s) * Math.abs(s) ** e, yy = typeof y === 'number' ? y : y(c)
    // turn: length runs along z (out from the wall)
    return (o.turn ? [(o.cx ?? 0) - z, yy, (o.cz ?? 0) + x] : [(o.cx ?? 0) + x, yy, (o.cz ?? 0) + z]) as V3
  })
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Freestanding double-slipper tub, 1.70 x 0.78 m, length along x */
export function slipperTub(s: Stage, white: Mat, metal: Mat): THREE.Group {
  const H = (c: number) => 0.575 + 0.165 * Math.abs(c) ** 2.3 + (c > 0 ? 0.015 * c : 0), r: Ring[] = [], S = { seg: 88 }
  for (const t of [0, 0.02, 0.07, 0.16, 0.3, 0.46, 0.62, 0.78, 0.9, 0.97]) { const f = t < 0.02 ? 0 : 0.05 + 0.95 * t ** 0.8; r.push(oval(mix(0.575, 0.846, f), mix(0.245, 0.386, f), 2.25, (c) => 0.006 + (H(c) - 0.006) * t, S)) }
  for (const [d, y] of [[0.85, -0.012], [0.853, -0.005], [0.850, 0.001], [0.843, 0.0035], [0.834, 0.003], [0.827, -0.003], [0.823, -0.012]]) r.push(oval(d, d - 0.46, 2.25, (c) => H(c) + y, S))
  for (const [t, a, b] of [[0.15, 0.802, 0.347], [0.35, 0.765, 0.327], [0.55, 0.718, 0.305], [0.72, 0.665, 0.283], [0.84, 0.612, 0.262], [0.92, 0.56, 0.238], [0.965, 0.50, 0.205], [0.988, 0.42, 0.165], [1, 0.28, 0.10], [1.004, 0.1, 0.04]]) r.push(oval(a, b, 2.2, (c) => mix(H(c) - 0.012, 0.135, t), S))
  const p = new Parts(s).put(white, loft(r, { cap0: true, cap1: true }))
  p.put(metal, cyl(0.032, 0.034, 0.006, 28, 'y', 0.002), 0.1, 0.139, 0).put(metal, cyl(0.02, 0.02, 0.006, 24, 'y', 0.002), 0.1, 0.143, 0)
  p.put(metal, softBox(0.07, 0.016, 0.006, 0.003, 2), 0, 0.5, -0.349, -0.12)
  return p.group()
}

/** Rolled rim, inside and bottom of a freestanding tub whose rim stands at H; `outer` are the rings of its outside, from the floor up */
function tubBody(s: Stage, white: Mat, metal: Mat, outer: Ring[], A: number, B: number, n: number, H: number, floor: number): Parts {
  const S = { seg: 88 }, r = [...outer]
  for (const [d, y] of [[0.004, -0.012], [0.007, -0.005], [0.004, 0.001], [-0.004, 0.0035], [-0.014, 0.003], [-0.021, -0.003], [-0.025, -0.012]]) r.push(oval(A + d, B + d, n, H + y, S))
  for (const [t, k] of [[0.15, 0.055], [0.4, 0.085], [0.65, 0.12], [0.82, 0.165], [0.92, 0.215], [0.97, 0.27], [1, 0.36]]) r.push(oval(A - k, B - k * 0.78, n, H - 0.012 + (floor - H + 0.012) * t, S))
  return new Parts(s).put(white, loft(r, { cap0: true, cap1: true })).put(metal, cyl(0.032, 0.034, 0.006, 28, 'y', 0.002), 0.1, floor + 0.004, 0).put(metal, softBox(0.07, 0.016, 0.006, 0.003, 2), 0, H - 0.09, -B + 0.045, -0.12)
}
/** Straight-rimmed modern tub, 1.70 x 0.80 m */
export function ovalTub(s: Stage, white: Mat, metal: Mat): THREE.Group {
  const H = 0.58, S = { seg: 88 }; return tubBody(s, white, metal, [[0, 0.735, 0.31], [0.015, 0.75, 0.322], [0.12, 0.772, 0.338], [0.35, 0.812, 0.366], [0.6, 0.835, 0.384], [0.97, 0.85, 0.398]].map(([t, a, b]) => oval(a, b, 2.5, 0.004 + (H - 0.004) * t, S)), 0.85, 0.4, 2.5, H, 0.13).group()
}
/** Rectangular tub built in against the wall: panelled front, flat deck, filler on the ledge. Origin on the wall, left end, floor. */
export function builtinTub(s: Stage, white: Mat, metal: Mat, W = 1.78, D = 0.86, H = 0.56): THREE.Group {
  const p = new Parts(s), t = 0.035, y1 = H - t, bowl = { x: W / 2, z: D / 2 + 0.045, a: W / 2 - 0.09, b: D / 2 - 0.115, n: 11, depth: 0.42 }, b = basinTop(W + 0.02, D + 0.01, t, [bowl])
  p.put(white, box(W, y1, 0.02, { bevel: 0.0015 }), W / 2, y1 / 2, D - 0.01); for (const x of [0.01, W - 0.01]) p.put(white, box(0.02, y1, D - 0.02, { bevel: 0.0015, grain: 'y' }), x, y1 / 2, (D - 0.02) / 2)
  p.put(white, b.slab, -0.01, y1, 0).put(white, b.bowls, -0.01, y1, 0).put(metal, cyl(0.032, 0.034, 0.006, 28, 'y', 0.002), W * 0.72, H - 0.42, bowl.z).put(metal, softBox(0.016, 0.055, 0.055, 0.006, 2), W - 0.11, H - 0.1, bowl.z)
  const f = faucet().scale(1.25, 1.1, 1.35); p.put(metal, f, W * 0.36, H, 0.075); for (const k of [-0.13, 0.13]) p.put(metal, merge([at(cyl(0.021, 0.023, 0.05, 24, 'y', 0.002), 0, 0.025, 0), at(softBox(0.012, 0.012, 0.075, 0.003, 2), 0, 0.056, 0.02)]), W * 0.36 + k, H, 0.075)
  return p.group()
}

/** A tub set under a deck of tile: only the white basin and its metal. `open` is the cut-out in the deck [x0, z0, x1, z1]; deck and apron come with the tile of the room. Origin as `builtinTub`. */
export function undermountTub(s: Stage, white: Mat, metal: Mat, W = 1.78, D = 0.86, H = 0.56): { group: THREE.Group; open: [number, number, number, number] } {
  const p = new Parts(s), t = 0.03, y1 = H - 0.012 - t, e = 0.02, x = W / 2, z = D / 2 + 0.02, a = W / 2 - 0.13, c = D / 2 - 0.135, b = basinTop(W - 2 * e, D - 2 * e, t, [{ x: x - e, z: z - e, a, b: c, n: 11, depth: 0.41 }]), g = 0.009
  p.put(white, b.slab, e, y1, e).put(white, b.bowls, e, y1, e).put(metal, cyl(0.032, 0.034, 0.006, 28, 'y', 0.002), W * 0.72, H - 0.42, z).put(metal, softBox(0.016, 0.055, 0.055, 0.006, 2), x + a - 0.02, H - 0.12, z)
  const f = faucet().scale(1.25, 1.1, 1.35); p.put(metal, f, W * 0.36, H, 0.08); for (const k of [-0.13, 0.13]) p.put(metal, merge([at(cyl(0.021, 0.023, 0.05, 24, 'y', 0.002), 0, 0.025, 0), at(softBox(0.012, 0.012, 0.075, 0.003, 2), 0, 0.056, 0.02)]), W * 0.36 + k, H, 0.08)
  return { group: p.group(), open: [x - a - g, z - c - g, x + a + g, z + c + g] }
}

/** Tankless skirted smart toilet with a black glass deck. Back at z=0, 0.69 m deep. */
export function smartToilet(s: Stage, white: Mat, black: Mat, metal: Mat): THREE.Group {
  const o = { seg: 64, turn: true, cz: 0.30 }, B: Two = [0.30, 0.39], N: Two = [7, 2.3], k = (f: number): [number, number] => [0.30 * Math.min(1, f + 0.02), 0.39 * f]
  const p = new Parts(s)
  p.put(white, loft([oval(k(0.80), 0.150, N, 0.0, o), oval(k(0.81), 0.153, N, 0.02, o), oval(k(0.845), 0.163, N, 0.12, o), oval(k(0.90), 0.177, N, 0.24, o), oval(k(0.965), 0.191, N, 0.34, o), oval(k(0.995), 0.197, N, 0.395, o), oval(k(0.99), 0.196, N, 0.405, o)], { cap1: true }))
  p.put(white, loft([oval(k(0.985), 0.195, N, 0.411, o), oval(B, 0.199, N, 0.417, o), oval(B, 0.2, N, 0.438, o), oval(k(0.985), 0.194, N, 0.449, o), oval(k(0.9), 0.176, N, 0.455, o)], { cap0: true, cap1: true }))
  p.put(black, loft([oval([0.302, -0.075], 0.201, [7, 40], 0.4375, o), oval([0.302, -0.075], 0.201, [7, 40], 0.4600, o), oval([0.297, -0.08], 0.196, [7, 40], 0.4650, o)], { cap1: true }))
  p.put(metal, cyl(0.012, 0.012, 0.012, 20, 'x', 0.002), 0.203, 0.36, 0.16)
  return p.group()
}

/** Two-piece builder-grade toilet */
export function oldToilet(s: Stage, white: Mat, chrome: Mat): THREE.Group {
  const o = { seg: 48, turn: true, cz: 0.42 }, p = new Parts(s), N: Two = [2.6, 2.1]
  p.put(white, loft([oval([0.27, 0.17], 0.118, [4, 2.6], 0, o), oval([0.265, 0.165], 0.113, [4, 2.6], 0.05, o), oval([0.25, 0.13], 0.092, [4, 2.4], 0.14, o), oval([0.24, 0.15], 0.10, [4, 2.3], 0.21, o), oval([0.23, 0.23], 0.155, N, 0.3, o), oval([0.225, 0.275], 0.178, N, 0.36, o), oval([0.222, 0.28], 0.18, N, 0.385, o)], { cap1: true }))
  p.put(white, loft([oval([0.215, 0.285], 0.184, N, 0.392, o), oval([0.218, 0.29], 0.188, N, 0.40, o), oval([0.217, 0.288], 0.187, N, 0.425, o), oval([0.205, 0.27], 0.174, N, 0.436, o)], { cap0: true, cap1: true }))
  p.put(white, softBox(0.47, 0.35, 0.185, 0.035, 5), 0, 0.565, 0.115).put(white, softBox(0.50, 0.035, 0.215, 0.015, 4), 0, 0.752, 0.118).put(white, softBox(0.2, 0.06, 0.2, 0.02, 3), 0, 0.385, 0.14)
  p.put(chrome, softBox(0.075, 0.012, 0.012, 0.005, 2), -0.17, 0.68, 0.215).put(chrome, cyl(0.012, 0.012, 0.014, 16, 'z'), -0.2, 0.68, 0.212)
  return p.group()
}

// ---- vanity ----------------------------------------------------------------------------------------

/** Counter slab with undermount or moulded rectangular / oval bowls. Origin: back-left corner at the underside, z out. */
export function basinTop(w: number, d: number, t: number, bowls: { x: number; z: number; a: number; b: number; n: number; depth: number }[], o: { splash?: number } = {}): { slab: G; bowls: G } {
  const ring = (b: (typeof bowls)[0], k: number, y: number) => oval(b.a * k, b.b * (1 - (1 - k) * (b.a / b.b)), b.n, y, { seg: 48, cx: b.x, cz: b.z })
  const slab = extrude([[0, 0], [w, 0], [w, d], [0, d]], t, { bevel: 0.003, grain: 'x', holes: bowls.map((b) => ring(b, 1, 0).map((q) => [q[0], q[2]] as [number, number])) })
  // Extruded along z in plan coordinates; stand it up so plan y becomes z out of the wall
  slab.rotateX(Math.PI / 2); slab.translate(0, t / 2, 0)
  const parts = [metricUV(slab, 'x')]
  if (o.splash) parts.push(at(box(w, o.splash, 0.016, { bevel: 0.003 }), w / 2, t + o.splash / 2, 0.008))
  const bw = bowls.map((b) => loft([ring(b, 1.004, t), ring(b, 0.995, t - 0.006), ring(b, 0.975, t - b.depth * 0.45), ring(b, 0.93, t - b.depth * 0.8), ring(b, 0.84, t - b.depth * 0.95), ring(b, 0.6, t - b.depth), ring(b, 0.52, t - b.depth * 1.02)], { cap1: true }))
  return { slab: merge(parts), bowls: merge(bw) }
}
const pullBar = (len: number, vertical = false) => { const g = merge([cyl(0.0055, 0.0055, len, 14, 'x'), ...[-0.36, 0.36].flatMap((k) => [at(cyl(0.005, 0.006, 0.03, 12, 'z'), k * len, 0, -0.015), at(cyl(0.0085, 0.0085, 0.008, 14, 'x', 0.001), k * len, 0, 0)])]); if (vertical) g.rotateZ(Math.PI / 2); return g }

export interface VanityLook { wood: Mat; top: Mat; pull: Mat; metal: Mat; shaker?: boolean; topT?: number; dark?: Mat }
/** 72 in furniture vanity: doors, two drawer stacks, doors. Origin on the wall, left end, floor. */
export function vanity(s: Stage, L: VanityLook, W = 1.83, D = 0.53, H = 0.86): THREE.Group {
  const p = new Parts(s), tt = L.topT ?? 0.085, y0 = 0.1, y1 = H - tt, st = 0.028, dark = L.dark ?? s.mats.plain({ color: '#15110d', rough: 0.9 }), f = D - 0.02
  p.put(L.wood, box(0.02, y1 - y0, f, { grain: 'y' }), 0.01, (y0 + y1) / 2, f / 2).put(L.wood, box(0.02, y1 - y0, f, { grain: 'y' }), W - 0.01, (y0 + y1) / 2, f / 2)
  p.put(L.wood, box(W, 0.02, f), W / 2, y0 + 0.01, f / 2).put(dark, box(W - 0.05, y1 - y0 - 0.02, 0.01), W / 2, (y0 + y1) / 2, f - 0.03).put(L.wood, box(W - 0.06, y0, 0.02), W / 2, y0 / 2, f - 0.07)
  const front = (x0: number, yy0: number, x1: number, yy1: number, grain: 'x' | 'y') => {
    const w = x1 - x0 - 0.004, h = yy1 - yy0 - 0.004, cx = (x0 + x1) / 2, cy = (yy0 + yy1) / 2, r = L.shaker ? 0.055 : 0.014, z = f
    p.put(L.wood, box(w - 0.002, h - 0.002, 0.012, { grain, uv: [x0 * 3.1, yy0 * 2.3] }), cx, cy, z)
    for (const k of [-1, 1]) p.put(L.wood, box(r, h, 0.02, { grain: 'y', bevel: 0.0012, uv: [x0 + k, 0] }), cx + (k * (w - r)) / 2, cy, z + 0.002).put(L.wood, box(w - 2 * r, r, 0.02, { grain: 'x', bevel: 0.0012, uv: [0, k] }), cx, cy + (k * (h - r)) / 2, z + 0.002)
  }
  const cols = [0, 0.275, 0.5, 0.725, 1].map((k) => st + k * (W - 2 * st)), a = y0 + st, b = y1 - st * 0.6, third = (b - a) / 3, pz = f + 0.042
  for (const x of cols) p.put(L.wood, box(st, y1 - y0, 0.022, { grain: 'y', bevel: 0.001 }), Math.min(W - st / 2, Math.max(st / 2, x)), (y0 + y1) / 2, f)
  for (const y of [y0 + st / 2, y1 - st * 0.3]) p.put(L.wood, box(W - 2 * st, st, 0.021, { grain: 'x', bevel: 0.001 }), W / 2, y, f)
  cols.slice(0, 4).forEach((x, i) => {
    const l = x + (i ? st / 2 : 0), r = cols[i + 1] - (i < 3 ? st / 2 : 0), m = (l + r) / 2
    if (i === 1 || i === 2) for (let k = 0; k < 3; k++) { front(l, a + k * third, r, a + (k + 1) * third, 'x'); p.put(L.pull, pullBar(0.16), m, a + (k + 0.5) * third, pz) }
    else {
      front(l, a, r, a + third, 'x'); p.put(L.pull, pullBar(0.2), m, a + third / 2, pz)
      front(l, a + third, m, b, 'y'); front(m, a + third, r, b, 'y')
      for (const k of [-1, 1]) p.put(L.pull, pullBar(0.17, true), m + k * 0.04, a + third + (b - a - third) * 0.62, pz)
    }
  })
  const bw = [0.25, 0.75].map((k) => ({ x: k * W, z: 0.285, a: 0.27, b: 0.155, n: 9, depth: Math.min(0.12, tt + 0.045) })), t = basinTop(W + 0.012, D + 0.012, tt, bw)
  p.put(L.top, t.slab, -0.006, y1, 0).put(L.top, t.bowls, -0.006, y1, 0)
  for (const q of bw) { p.put(L.metal, cyl(0.021, 0.021, 0.004, 24, 'y', 0.001), q.x - 0.006, H - q.depth - 0.001, q.z); p.put(L.metal, softBox(0.055, 0.011, 0.004, 0.002, 2), q.x - 0.006, H - 0.032, q.z - 0.151) }
  return p.group()
}
/** The same width and height hung on the wall: two rows of flat drawers with a finger groove instead of pulls, open floor below. */
export function floatingVanity(s: Stage, L: VanityLook, W = 1.83, D = 0.53, H = 0.86, y0 = 0.36): THREE.Group {
  const p = new Parts(s), tt = L.topT ?? 0.085, y1 = H - tt, f = D - 0.02, dark = L.dark ?? s.mats.plain({ color: '#15110d', rough: 0.9 }), g = 0.02, h = (y1 - y0 - 2 * g) / 2
  for (const x of [0.01, W - 0.01]) p.put(L.wood, box(0.02, y1 - y0, f + 0.01, { grain: 'y' }), x, (y0 + y1) / 2, (f + 0.01) / 2)
  p.put(L.wood, box(W - 0.04, 0.02, f), W / 2, y0 + 0.01, f / 2).put(dark, box(W - 0.05, y1 - y0 - 0.01, 0.01), W / 2, (y0 + y1) / 2, f - 0.035)
  for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) p.put(L.wood, box((W - 0.04) / 2 - 0.004, h, 0.02, { grain: 'x', bevel: 0.0012, uv: [i * 1.7, k * 0.6] }), 0.02 + ((i + 0.5) * (W - 0.04)) / 2, y0 + h / 2 + k * (h + g), f)
  const bw = [0.25, 0.75].map((k) => ({ x: k * W, z: 0.285, a: 0.27, b: 0.155, n: 9, depth: Math.min(0.12, tt + 0.045) })), t = basinTop(W + 0.012, D + 0.012, tt, bw)
  p.put(L.top, t.slab, -0.006, y1, 0).put(L.top, t.bowls, -0.006, y1, 0); for (const q of bw) p.put(L.metal, cyl(0.021, 0.021, 0.004, 24, 'y', 0.001), q.x - 0.006, H - q.depth - 0.001, q.z)
  return p.group()
}
/** Square single-hole faucet, spout toward +z */
export const faucet = () => merge([
  at(cyl(0.024, 0.026, 0.006, 28, 'y', 0.001), 0, 0.003, 0), at(softBox(0.034, 0.19, 0.034, 0.004, 2), 0, 0.098, 0), at(softBox(0.032, 0.014, 0.15, 0.003, 2), 0, 0.182, 0.06, -0.05),
  at(cyl(0.008, 0.008, 0.012, 16), 0, 0.171, 0.122), at(softBox(0.026, 0.007, 0.075, 0.002, 2), 0, 0.2, -0.008, 0.18),
])
/** Centerset faucet with cross handles, late-century chrome */
export function oldFaucet(p: Parts, chrome: Mat, white: Mat, x: number, y: number, z: number) {
  p.put(chrome, softBox(0.16, 0.016, 0.05, 0.008, 3), x, y + 0.008, z).put(chrome, pipe([[0, 0, 0], [0, 0.06, 0.005], [0, 0.075, 0.07], [0, 0.045, 0.11]], 0.011, 0.03), x, y, z)
  for (const k of [-1, 1]) p.put(chrome, lathe([[0, 0], [0.02, 0], [0.014, 0.02], [0.01, 0.045], [0, 0.048]], 20), x + k * 0.055, y + 0.012, z).put(white, softBox(0.055, 0.012, 0.012, 0.005, 2), x + k * 0.075, y + 0.056, z, 0, k * 0.3)
}
/** Raised-panel painted cabinet with a cast-marble double-bowl top */
export function oldVanity(s: Stage, cab: Mat, top: Mat, chrome: Mat, white: Mat, W = 1.68): THREE.Group {
  const p = new Parts(s), D = 0.54, H = 0.8, f = D - 0.03, bay = W / 4
  p.put(cab, box(W, H - 0.12, f), W / 2, 0.1 + (H - 0.12) / 2, f / 2).put(s.mats.plain({ color: '#3b352c', rough: 0.9 }), box(W - 0.04, 0.1, 0.02), W / 2, 0.05, f - 0.07)
  const panel = (x: number, y: number, w: number, h: number) => { p.put(cab, box(w, h, 0.018, { bevel: 0.004 }), x, y, f + 0.009); if (h > 0.2) p.put(cab, box(w - 0.09, h - 0.09, 0.012, { bevel: 0.0115 }), x, y, f + 0.02) }
  for (let i = 0; i < 4; i++) { panel((i + 0.5) * bay, 0.685, bay - 0.035, 0.12); panel((i + 0.5) * bay, 0.36, bay - 0.035, 0.47); for (const y of [0.18, 0.54]) p.put(chrome, box(0.008, 0.04, 0.012), (i + (i % 2 ? 0.96 : 0.04)) * bay, y, f + 0.018) }
  const bowls = [0.26, 0.74].map((k) => ({ x: k * W, z: 0.3, a: 0.215, b: 0.16, n: 2, depth: 0.13 })), t = basinTop(W + 0.02, D + 0.01, 0.024, bowls, { splash: 0.1 })
  p.put(top, t.slab, -0.01, H - 0.02, 0).put(top, t.bowls, -0.01, H - 0.02, 0)
  for (const b of bowls) { oldFaucet(p, chrome, white, b.x - 0.01, H + 0.004, 0.085); p.put(chrome, cyl(0.022, 0.022, 0.004, 20), b.x - 0.01, H - 0.124, b.z) }
  return p.group()
}
/** Chrome vanity bar with bare globe bulbs, centred */
export function globeBar(s: Stage, chrome: Mat, bulb: Mat, n = 4, pitch = 0.155): THREE.Group {
  const p = new Parts(s).put(chrome, softBox(n * pitch + 0.02, 0.11, 0.035, 0.012, 3), 0, 0, 0.018)
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * pitch; p.put(chrome, cyl(0.022, 0.026, 0.025, 20, 'z'), x, 0, 0.045).put(bulb, new THREE.SphereGeometry(0.044, 24, 16), x, 0, 0.098) }
  return p.group()
}

// ---- metalwork -------------------------------------------------------------------------------------

const outline = (w: number, h: number, t: number, d: number, bevel = 0.0008) => merge([at(box(w, t, d, { bevel }), 0, (h - t) / 2, 0), at(box(w, t, d, { bevel }), 0, -(h - t) / 2, 0), at(box(t, h - 2 * t, d, { bevel }), (w - t) / 2, 0, 0), at(box(t, h - 2 * t, d, { bevel }), -(w - t) / 2, 0, 0)])
export { outline as frame }

/** Square rain head on a wall arm; origin at the middle of the arm's flange */
export function rainHead(p: Parts, metal: Mat, dark: Mat, x: number, y: number, z: number, arm = 0.4, size = 0.3) {
  // flange on the tile, arm rising 3 in. and bent down into the swivel joint on the plate, which hangs 4 in. below the flange
  p.put(metal, box(0.066, 0.066, 0.009, { bevel: 0.002 }), x, y, z + 0.0045).put(metal, cyl(0.0165, 0.0175, 0.014, 20, 'z'), x, y, z + 0.015).put(metal, pipe([[x, y, z + 0.004], [x, y, z + 0.09], [x, y + 0.076, z + 0.2], [x, y + 0.076, z + arm], [x, y - 0.075, z + arm]], 0.011, 0.05, 16))
  p.put(metal, cyl(0.0165, 0.0165, 0.02, 20, 'y'), x, y - 0.071, z + arm).put(metal, lathe([[0.0002, 0.028], [0.011, 0.026], [0.0145, 0.018], [0.024, 0.009], [0.033, 0.005], [0.034, 0.002], [0.0002, 0.002]], 28), x, y - 0.105, z + arm).put(metal, box(size, 0.009, size, { bevel: 0.003 }), x, y - 0.1065, z + arm)
  const dots: G[] = []; for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) dots.push(at(cyl(0.0045, 0.0035, 0.003, 6), x + (i - 4) * size * 0.105, y - 0.112, z + arm + (j - 4) * size * 0.105)); p.put(dark, merge(dots))
}
export function valveTrim(p: Parts, metal: Mat, x: number, y: number, z: number) {
  p.put(metal, box(0.12, 0.165, 0.006, { bevel: 0.0015 }), x, y, z + 0.003).put(metal, box(0.046, 0.046, 0.034, { bevel: 0.002 }), x, y - 0.022, z + 0.02).put(metal, box(0.026, 0.092, 0.016, { bevel: 0.002 }), x, y - 0.052, z + 0.045, 0.14).put(metal, box(0.03, 0.03, 0.026, { bevel: 0.002 }), x, y + 0.045, z + 0.018)
}
export function handShower(p: Parts, metal: Mat, x: number, y: number, z: number) {
  p.put(metal, box(0.05, 0.05, 0.03, { bevel: 0.002 }), x, y, z + 0.015).put(metal, box(0.034, 0.034, 0.04, { bevel: 0.002 }), x, y, z + 0.048)
  p.put(metal, box(0.026, 0.25, 0.022, { bevel: 0.003 }), x, y + 0.085, z + 0.062, 0.07)
  p.put(metal, tube([[x, y - 0.045, z + 0.055], [x + 0.004, y - 0.2, z + 0.05], [x - 0.012, y - 0.44, z + 0.045], [x - 0.05, y - 0.545, z + 0.04], [x - 0.085, y - 0.44, z + 0.035], [x - 0.052, y - 0.2, z + 0.025], [x - 0.012, y - 0.03, z + 0.024]], 0.0068, { seg: 72, radial: 10 }))
}
/** Floor-mounted tub filler, spout toward +z */
export function tubFiller(s: Stage, metal: Mat): THREE.Group {
  const p = new Parts(s).put(metal, box(0.14, 0.008, 0.1, { bevel: 0.002 }), 0, 0.004, 0).put(metal, box(0.062, 0.96, 0.042, { bevel: 0.003 }), 0, 0.485, 0)
  p.put(metal, box(0.05, 0.022, 0.23, { bevel: 0.003 }), 0, 0.93, 0.105).put(metal, box(0.036, 0.012, 0.026, { bevel: 0.002 }), 0, 0.915, 0.195)
  p.put(metal, cyl(0.017, 0.017, 0.04, 20, 'x', 0.002), 0.05, 0.82, 0).put(metal, box(0.012, 0.09, 0.016, { bevel: 0.002 }), 0.072, 0.845, 0)
  p.put(metal, box(0.024, 0.22, 0.02, { bevel: 0.003 }), -0.06, 0.72, 0.012).put(metal, box(0.04, 0.03, 0.03, { bevel: 0.002 }), -0.045, 0.70, 0.008)
  p.put(metal, tube([[-0.06, 0.61, 0.012], [-0.075, 0.42, 0.03], [-0.10, 0.2, 0.04], [-0.085, 0.13, 0.03], [-0.045, 0.2, 0.012], [-0.03, 0.3, 0.0]], 0.0065, { seg: 60, radial: 8 }))
  return p.group()
}
/** Flat-bar ladder towel warmer, centred on x, bottom at y=0 */
export function towelWarmer(s: Stage, metal: Mat, w = 0.5, h = 0.72): THREE.Group {
  const p = new Parts(s), z = 0.085, bars: number[] = [0.04, 0.095, 0.15, 0.29, 0.345, 0.4, 0.54, 0.595, 0.65].map((k) => k * (h / 0.7))
  for (const k of [-1, 1]) { p.put(metal, box(0.028, h, 0.028, { bevel: 0.002 }), k * w / 2, h / 2, z); for (const y of [0.07, h - 0.07]) p.put(metal, cyl(0.009, 0.009, z, 14, 'z'), k * w / 2, y, z / 2).put(metal, cyl(0.022, 0.022, 0.006, 20, 'z'), k * w / 2, y, 0.003) }
  for (const y of bars) p.put(metal, box(w - 0.02, 0.022, 0.012, { bevel: 0.002 }), 0, y, z)
  return p.group()
}
/** Metal-lined recess centred on the opening: back, returns and a thin face trim. d is the depth behind the wall face. `bare`: only the trim and the shelves, for a recess that is tiled inside. */
export function linedNiche(p: Parts, metal: Mat, op: Opening, d: number, shelves: number[] = [], bare = false, face = 0.011) {
  const [x0, y0, x1, y1] = op, w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, t = 0.003, D = d + face
  if (!bare) {
    p.put(metal, box(w, h, t, { bevel: 0 }), cx, cy, -d + t / 2)
    for (const k of [-1, 1]) p.put(metal, box(t, h, D, { bevel: 0, grain: 'y' }), cx + (k * (w - t)) / 2, cy, -d + D / 2).put(metal, box(w, t, D, { bevel: 0, grain: 'x' }), cx, cy + (k * (h - t)) / 2, -d + D / 2)
  }
  p.put(metal, outline(w + 0.012, h + 0.012, 0.012, 0.004), cx, cy, face + 0.001)
  for (const y of shelves) p.put(metal, box(w - 0.006, 0.008, D - 0.008), cx, y0 + y, -d + D / 2 - 0.002)
}

/** Plantation shutters: two hinged panels with a divider rail and tilted louvers, filling the opening at z */
export function shutters(s: Stage, white: Mat, op: Opening, tilt = 0.5): THREE.Group {
  const [x0, y0, x1, y1] = op, p = new Parts(s), W = (x1 - x0) / 2, H = y1 - y0, st = 0.048, lens: [number, number][] = []
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832; lens.push([Math.cos(a) * 0.032, Math.sin(a) * 0.0048 * (1 + 0.35 * Math.cos(2 * a))]) }
  p.put(white, outline(x1 - x0 + 0.02, H + 0.02, 0.022, 0.05, 0.002), W, H / 2, 0)
  for (const k of [0, 1]) {
    const cx = (k + 0.5) * W, w = W - 0.012
    for (const e of [-1, 1]) p.put(white, box(st, H - 0.02, 0.026, { bevel: 0.003 }), cx + (e * (w - st)) / 2, H / 2, 0.012)
    for (const [y, hh] of [[0.055, 0.09], [H * 0.5, 0.07], [H - 0.055, 0.09]]) p.put(white, box(w - 2 * st, hh, 0.024, { bevel: 0.003 }), cx, y, 0.012)
    for (const [a, b] of [[0.1, H * 0.5 - 0.035], [H * 0.5 + 0.035, H - 0.1]]) {
      const n = Math.round((b - a) / 0.056)
      for (let i = 0; i < n; i++) { const g = extrude(lens, w - 2 * st - 0.004, { grain: 'z' }); g.rotateY(Math.PI / 2); p.put(white, g, cx, a + ((i + 0.5) * (b - a)) / n, 0.012, tilt) }
      p.put(white, box(0.009, b - a - 0.04, 0.007), cx, (a + b) / 2 + 0.01, 0.012 + 0.036)
    }
    p.put(white, cyl(0.008, 0.006, 0.014, 14, 'z', 0.001), cx + (k ? -1 : 1) * (w / 2 - 0.02), H * 0.5, 0.03)
  }
  const g = p.group(); g.position.set(x0, y0, 0); return g
}
/** Aluminium mini blind, partly lowered */
export function miniBlind(s: Stage, m: Mat, op: Opening, drop = 0.72): THREE.Group {
  const [x0, y0, x1, y1] = op, w = x1 - x0 - 0.05, H = (y1 - y0) * drop, n = Math.round(H / 0.021), p = new Parts(s).put(m, box(w, 0.03, 0.03), w / 2, -0.03, 0).put(m, box(w, 0.016, 0.022), w / 2, -0.05 - n * 0.021, 0)
  for (let i = 0; i < n; i++) p.put(m, box(w, 0.0012, 0.025, { bevel: 0 }), w / 2, -0.05 - i * 0.021, 0, 0.45 + 0.05 * Math.sin(i * 2.3))
  p.put(m, cyl(0.003, 0.003, H * 0.8, 6), 0.06, -0.05 - H * 0.4, 0.02)
  const g = p.group(); g.position.set(x0 + 0.025, y1 - 0.02, -0.045); return g
}

// ---- old fixtures ----------------------------------------------------------------------------------

/** Outline of the corner-tub platform: right angle at the origin (room corner), clipped front corner. */
const cornerPoly = (L: number, clip: number, k = 1): [number, number][] => { const c = L * 0.40; return ([[0, 0], [L, 0], [L, L - clip], [L - clip, L], [0, L]] as [number, number][]).map(([x, z]) => [c + (x - c) * k, c + (z - c) * k]) }
/** Rounded version of a polygon with a fixed number of points, usable as a loft ring */
function roundRing(poly: [number, number][], r: number, y: number, seg = 60): Ring {
  const n = poly.length, per = seg / n, out: Ring = []
  for (let i = 0; i < n; i++) {
    const A = poly[(i + n - 1) % n], B = poly[i], C = poly[(i + 1) % n], la = Math.hypot(A[0] - B[0], A[1] - B[1]), lc = Math.hypot(C[0] - B[0], C[1] - B[1]), q = Math.min(r, la / 2.05, lc / 2.05)
    const a = [B[0] + ((A[0] - B[0]) * q) / la, B[1] + ((A[1] - B[1]) * q) / la], c = [B[0] + ((C[0] - B[0]) * q) / lc, B[1] + ((C[1] - B[1]) * q) / lc]
    for (let k = 0; k < per; k++) { const t = k / (per - 1); out.push([a[0] * (1 - t) ** 2 + 2 * B[0] * t * (1 - t) + c[0] * t * t, y, a[1] * (1 - t) ** 2 + 2 * B[1] * t * (1 - t) + c[1] * t * t]) }
  }
  return out
}
export const CORNER = { L: 1.5, clip: 0.72, H: 0.5 }
/** Drop-in corner soaking tub. Room corner at the origin, extends to +x and +z. */
export function cornerTub(s: Stage, white: Mat, chrome: Mat): THREE.Group {
  const { L, clip, H } = CORNER, R = (k: number, r: number, y: number) => roundRing(cornerPoly(L, clip, k), r, H + y), p = new Parts(s)
  p.put(white, loft([R(0.80, 0.12, 0.004), R(0.805, 0.12, 0.012), R(0.80, 0.12, 0.024), R(0.785, 0.12, 0.03), R(0.70, 0.16, 0.029), R(0.68, 0.18, 0.024), R(0.665, 0.2, 0.008), R(0.63, 0.22, -0.12), R(0.60, 0.24, -0.24), R(0.57, 0.24, -0.33), R(0.52, 0.24, -0.38), R(0.42, 0.22, -0.40), R(0.2, 0.1, -0.402)], { cap1: true }))
  p.put(chrome, cyl(0.03, 0.03, 0.004, 24), 0.55, H - 0.398, 0.5).put(chrome, pipe([[0, 0, 0], [0, 0.09, 0], [0.12, 0.10, 0.12], [0.16, 0.06, 0.16]], 0.016, 0.05), 0.14, H + 0.02, 0.14)
  for (const [x, z] of [[0.27, 0.12], [0.12, 0.27]]) p.put(chrome, lathe([[0, 0], [0.026, 0], [0.018, 0.02], [0.024, 0.04], [0.02, 0.055], [0, 0.058]], 20), x, H + 0.02, z)
  return p.group()
}
/** Platform faces for tiling: [origin, yaw, width] of the three visible front faces */
export function deckFaces(): { o: V3; ry: number; w: number }[] {
  const { L, clip } = CORNER, d = L - clip
  return [{ o: [L, 0, d], ry: Math.PI / 2, w: d }, { o: [d, 0, L], ry: Math.PI / 4, w: Math.SQRT2 * clip }, { o: [0, 0, L], ry: 0, w: d }]
}
export function deckTop(k = 0.76): G { const { L, clip, H } = CORNER, hole = roundRing(cornerPoly(L, clip, k), 0.12, 0).map((q) => [q[0], q[2]] as [number, number]); const g = extrude(cornerPoly(L, clip), 0.012, { holes: [hole], grain: 'x' }); g.rotateX(Math.PI / 2); g.translate(0, H - 0.005, 0); return metricUV(g, 'x') }

/** Metal-framed shower stall for a room corner: walls behind at -x and +z, 0.95 m square. Returns pan + surround, and the framed glass separately. */
export function framedStall(s: Stage, pan: Mat, chrome: Mat, glass: Mat, dark: Mat): { base: THREE.Group; cage: THREE.Group } {
  const S = 0.95, H = 1.82, b = new Parts(s), c = new Parts(s), y0 = 0.11
  b.put(pan, merge([at(box(S, 0.10, 0.07, { bevel: 0.012 }), S / 2, 0.05, 0.035), at(box(0.07, 0.10, S, { bevel: 0.012 }), S - 0.035, 0.05, S / 2), at(box(S, 0.045, S, { bevel: 0.01 }), S / 2, 0.022, S / 2)]))
  b.put(pan, box(0.012, 1.95, S, { bevel: 0.004 }), 0.007, 1.04, S / 2).put(pan, box(S, 1.95, 0.012, { bevel: 0.004 }), S / 2, 1.04, S - 0.007).put(pan, softBox(0.16, 0.05, 0.09, 0.02, 3), 0.06, 1.22, S - 0.16)
  b.put(dark, cyl(0.05, 0.05, 0.004, 28), S / 2, 0.047, S / 2)
  b.put(chrome, pipe([[0.02, 1.98, S * 0.55], [0.14, 2.0, S * 0.55], [0.2, 1.93, S * 0.55]], 0.009, 0.05)).put(chrome, lathe([[0, 0.05], [0.015, 0.05], [0.02, 0.03], [0.045, 0.01], [0.045, 0], [0, 0]], 24), 0.21, 1.88, S * 0.55, 0, 0, 0.5).put(chrome, lathe([[0, 0], [0.075, 0], [0.07, 0.008], [0.03, 0.014], [0.02, 0.05], [0, 0.052]], 28), 0.014, 1.08, S * 0.55, 0, 0, -Math.PI / 2)
  const f = 0.026
  for (const [x, z] of [[S - 0.035, 0.035], [0.03, 0.035], [S - 0.035, S - 0.03], [S - 0.42, 0.035]]) c.put(chrome, box(f, H, f, { bevel: 0.003, grain: 'y' }), x, y0 + H / 2, z)
  for (const y of [y0 + 0.012, y0 + H]) c.put(chrome, box(S - 0.06, 0.034, f, { bevel: 0.003 }), S / 2, y, 0.035).put(chrome, box(f, 0.034, S - 0.06, { bevel: 0.003 }), S - 0.035, y, S / 2)
  c.put(glass, plane(S - 0.1, H - 0.05, 'z'), S / 2, y0 + H / 2, 0.035).put(glass, plane(S - 0.1, H - 0.05, 'x'), S - 0.035, y0 + H / 2, S / 2)
  c.put(chrome, softBox(0.03, 0.22, 0.018, 0.006, 2), S - 0.46, 1.05, 0.005)
  return { base: b.group(), cage: c.group() }
}

// ---- styling ---------------------------------------------------------------------------------------

/** Neatly folded towels: each is three soft layers with a rolled front fold */
/** Cloth of some thickness. Every ring runs along one face and back along the other; the two ends are closed edge to edge. */
function cloth(rings: Ring[]): G {
  const n = rings[0].length, ends = [rings[0], rings[rings.length - 1]].map((r, e) => {
    const P: number[] = [], g = new THREE.BufferGeometry(); for (let i = 0; i < n / 2 - 1; i++) { const a = r[i], b = r[i + 1], c = r[n - 1 - i], d = r[n - 2 - i]; for (const v of e ? [a, d, b, a, c, d] : [a, b, d, a, d, c]) P.push(...v) }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return metricUV(g, 'x')
  })
  return merge([loft(rings), ...ends])
}
/** Offsets a line (z, y) to both faces of a cloth of thickness t */
const faces = (path: [number, number][], t: number): [number, number][] => { const side = (k: number) => path.map(([z, y], i): [number, number] => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [z + ((b[1] - a[1]) / l) * k * t / 2, y - ((b[0] - a[0]) / l) * k * t / 2] }); return [...side(1), ...side(-1).reverse()] }
/** Stack of towels, each folded in three: one fat fold to the front, the loose edge tucked inside, the layers to be seen at the sides */
export function foldedTowels(p: Parts, mats: Mat[], w = 0.34, d = 0.24, x = 0, y = 0, z = 0, ry = 0, seed = 2) {
  const r = rng(seed), g = new THREE.Matrix4().makeRotationY(ry); let h = 0
  mats.forEach((m) => {
    const t = 0.0165 + r() * 0.003, a = (r() - 0.5) * 0.07, ox = (r() - 0.5) * 0.014, oz = (r() - 0.5) * 0.01, s = r() * 9, zf = d / 2 - 1.5 * t, zb = -d / 2 + t, L: [number, number][] = [], run = (z0: number, z1: number, yy: number, n = 9) => { for (let i = 0; i <= n; i++) L.push([mix(z0, z1, i / n), yy]) }, turn = (cz: number, cy: number, q: number, b0: number, n: number) => { for (let i = 1; i < n; i++) { const b = b0 + (i / n) * Math.PI; L.push([cz + Math.cos(b) * q, cy + Math.sin(b) * q]) } }
    run(-d / 2, zf, 0.5 * t); turn(zf, 1.5 * t, t, -Math.PI / 2, 9); run(zf, zb, 2.5 * t); turn(zb, 2 * t, t * 0.5, Math.PI / 2, 6); run(zb, zf - 0.45 * t, 1.5 * t)
    const N = 18, rings: Ring[] = Array.from({ length: N + 1 }, (_, i) => {
      const u = i / N, xx = (u - 0.5) * w, e = Math.abs(2 * u - 1), k = i === 0 || i === N ? 0.62 : 0.93
      return faces(L, t * k).map(([zz, yy]): V3 => { const q = yy / (3 * t), f = Math.min(1, Math.max(0, (d / 2 - Math.abs(zz)) / 0.05)); return [ox + xx * (1 + 0.012 * Math.sin(zz * 30 + s + q * 5)), h + yy * (1 - 0.13 * e ** 5) + q * (0.0022 * Math.sin(xx * 26 + s) + 0.0016 * Math.sin(zz * 38 + xx * 15 + s * 2)) * (0.4 + 0.6 * f), oz + zz + (zz > 0 ? 0.0045 * Math.sin(xx * 19 + s * 1.7) + 0.002 * Math.sin(xx * 47 + s + q * 2) : 0) * (0.3 + 0.7 * q)] })
    })
    p.put(m, at(cloth(rings).applyMatrix4(new THREE.Matrix4().makeRotationY(a)).applyMatrix4(g), x, y, z)); h += t * 3 - 0.0005
  })
}
/** Towel hanging over a bar at (0,0,0) running along x; front and back drops in metres. Its weight pulls it into long soft folds that open toward the hem. */
export function drapedTowel(w: number, front: number, back: number, t = 0.011, bar = 0.012, seed = 1): G {
  const path: [number, number][] = [], n = 18, R = bar + t / 2, S = 34
  for (let i = 0; i <= n; i++) path.push([R, -front * (1 - i / n)])
  for (let i = 1; i < 8; i++) { const a = (i / 8) * Math.PI; path.push([Math.cos(a) * R, Math.sin(a) * R]) }
  for (let i = 0; i <= n; i++) path.push([-R, (-back * i) / n])
  return cloth(Array.from({ length: S + 1 }, (_, i): Ring => {
    const u = i / S - 0.5, x = u * w
    return faces(path, t * (i === 0 || i === S ? 0.6 : 1)).map(([z, y]): V3 => { const sag = Math.min(1, Math.max(0, -y / 0.3)) ** 0.8, f = 0.011 * (1 + Math.sin(u * 15 + seed + y * 2.2)) + 0.004 * (1 + Math.sin(u * 34 + seed * 3 - y * 4)); return [x * (1 - 0.09 * sag) + 0.006 * sag * Math.sin(seed + y * 7), y + 0.008 * sag * Math.sin(u * 5 + seed) * (z > 0 ? 1 : 0), z + sag * f * (z > 0 ? 1 : -0.45)] })
  }))
}
/** Pump bottle; returns [body, pump] */
export function pumpBottle(h = 0.16, r = 0.032): [G, G] {
  return [lathe([[0, 0], [r - 0.004, 0], [r, 0.004], [r, h * 0.78], [r * 0.9, h * 0.86], [r * 0.45, h * 0.92], [r * 0.45, h], [0, h]], 32), merge([at(cyl(r * 0.52, r * 0.52, 0.018, 24, 'y', 0.002), 0, h + 0.009, 0), at(cyl(0.004, 0.004, 0.03, 10), 0, h + 0.03, 0), at(softBox(0.018, 0.01, 0.05, 0.004, 2), 0, h + 0.048, 0.012)])]
}
/** Round wooden stool with a dished seat and splayed legs */
export function stool(h = 0.44, r = 0.165): G {
  const legs = [0, 1, 2].map((i) => { const a = (i / 3) * 6.2832 + 0.4; return tube([[Math.cos(a) * r * 0.62, h - 0.03, Math.sin(a) * r * 0.62], [Math.cos(a) * r * 0.98, 0, Math.sin(a) * r * 0.98]], 0.014, { straight: true, seg: 2, radial: 14 }) })
  return merge([lathe([[0, h - 0.034], [r - 0.02, h - 0.034], [r, h - 0.02], [r, h - 0.006], [r - 0.008, h], [r * 0.7, h - 0.004], [0, h - 0.008]], 48), at(new THREE.TorusGeometry(r * 0.78, 0.008, 10, 40), 0, h * 0.42, 0, Math.PI / 2), ...legs])
}
/** Snake plant blades; +u of the texture runs up the leaf */
export function bladeGeo(L = 0.7, w = 0.07): G {
  const nx = 4, ny = 12, P: number[] = [], U: number[] = [], I: number[] = []
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const t = j / ny, u = i / nx - 0.5, ww = w * (0.55 + 1.25 * t * (1 - t) + 0.2 * (1 - t)) * (1 - Math.max(0, t - 0.7) ** 1.6 * 6.6), a = t * 0.9; const x = u * ww, z = u * u * 0.06 + 0.10 * t * t; P.push(x * Math.cos(a) - z * Math.sin(a) * 0.4, t * L, z + x * Math.sin(a) * 0.5); U.push(t * L, (u + 0.5) * w) }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1; I.push(a, b, c, b, c + 1, c) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g
}
export function snakePlant(n = 18, seed = 4): FieldItem[] { const r = rng(seed); return Array.from({ length: n }, (_, i) => { const a = i * 2.39996, d = 0.02 + 0.055 * Math.sqrt(i / n), k = 0.55 + 0.5 * (1 - i / n) + r() * 0.15; return { p: [Math.cos(a) * d, 0, Math.sin(a) * d] as V3, r: [0.10 + 0.22 * (i / n), Math.PI / 2 - a, 0] as V3, s: [0.9 + r() * 0.3, k, 1] as V3, color: ['#ffffff', '#e6efd8', '#cfdcc0'][i % 3] } }) }
/** Eucalyptus-like sprigs for a vase: stems and coin leaves */
export function sprigs(stems: number, H: number, seed = 6): { stem: G; leaves: FieldItem[] } {
  const r = rng(seed), st: G[] = [], leaves: FieldItem[] = []
  for (let i = 0; i < stems; i++) {
    const a = (i / stems) * 6.2832 + r(), lean = 0.12 + r() * 0.2, h = H * (0.72 + r() * 0.4), pt = (t: number): V3 => [Math.cos(a) * lean * t * t, h * t, Math.sin(a) * lean * t * t]
    st.push(tube([pt(0), pt(0.33), pt(0.66), pt(1)], 0.0018, { seg: 12, radial: 5 }))
    for (let k = 4; k < 20; k++) { const t = k / 19.5, q = pt(t), b = a + k * 1.9, sz = 0.75 + 0.5 * (1 - t) * r() + 0.2; leaves.push({ p: [q[0] + Math.cos(b) * 0.016, q[1], q[2] + Math.sin(b) * 0.016], r: [-0.9 + r() * 0.9, -b + r() * 0.5, r() * 0.6], s: sz, color: ['#8fa389', '#7b9178', '#a3b39a', '#6f8a72'][Math.floor(r() * 4)] }) }
  }
  return { stem: merge(st), leaves }
}
export const coinLeaf = (r = 0.021) => { const g = new THREE.CircleGeometry(r, 10); const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setZ(i, (p.getX(i) ** 2 + p.getY(i) ** 2) * 9); g.translate(0, r, 0); g.computeVertexNormals(); return metricUV(g) }
