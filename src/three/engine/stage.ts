import * as THREE from 'three'
import { lifeDepthMaterial, wipeDepthMaterial } from './shader-patches'
import type { LitMaterial, MaterialSet } from './materials'
import type { V3 } from '../kit/geo'

export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Progress of p through [a,b], clamped */
export const seg = (p: number, a: number, b: number) => clamp01((p - a) / Math.max(1e-6, b - a))
export const smooth = (t: number) => t * t * (3 - 2 * t)
export const outCubic = (t: number) => 1 - (1 - t) ** 3
export const inCubic = (t: number) => t * t * t
export const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

export interface PartTiming {
  /** Window in story progress when the part arrives. Omit: present from the start. */
  in?: [number, number]
  /** Window when it leaves. Omit: stays. */
  out?: [number, number]
  /** Offset it arrives from (metres) */
  from?: V3
  /** Offset it leaves to */
  to?: V3
  /** Extra rotation (radians, XYZ) at the far end of arriving / leaving */
  fromRot?: V3
  toRot?: V3
  /** Grow from this scale while arriving */
  grow?: number
}

export interface FieldItem {
  p: V3
  /** Euler rotation */
  r?: V3
  s?: V3 | number
  /** Overrides the timing of the field for this instance */
  in?: [number, number]
  out?: [number, number]
  from?: V3
  to?: V3
  spin?: number
  toSpin?: number
  color?: THREE.ColorRepresentation
  uv?: [number, number]
}

export interface FieldOptions extends Omit<PartTiming, 'fromRot' | 'toRot' | 'grow'> {
  spin?: number
  toSpin?: number
  castShadow?: boolean
  receiveShadow?: boolean
  /** Shift every instance's texture by a repeatable random amount (metres) */
  uvJitter?: [number, number]
}

const NEVER: [number, number] = [9, 10]
const ALWAYS: [number, number] = [-2, -1]

/**
 * The build timeline of one room. Everything registered here is a pure function of story
 * progress p (0 = before, 1 = finished), so scrolling backwards un-builds the room exactly.
 */
export class Stage {
  readonly group = new THREE.Group()
  /** The scene's own stand-in garden, for when it is shown alone. The engine hides it while the real one (the exterior scene) is in view. */
  readonly yard = new THREE.Group()
  /** Placeholders this scene keeps where another scene belongs, by its id. The engine hides them while that scene is in view. */
  readonly standIns = new Map<string, THREE.Group>()
  /** True while the scene is being written out for the path tracer, so heavy stand-ins can take over */
  exporting = false
  /**
   * Work on site is a time-lapse: every part is either not there yet or in its place, never on its way through the air.
   * Only the cutaway of the house (exterior scene) moves parts, because that is a drawing device and not work.
   */
  lapse = true
  private updates: ((p: number) => void)[] = []

  constructor(readonly mats: MaterialSet, private uP = mats.uniforms.uP) { this.yard.name = 'own-yard'; this.group.add(this.yard) }

  standIn(id: string): THREE.Group {
    let g = this.standIns.get(id)
    if (!g) { g = new THREE.Group(); g.name = 'stand-in-' + id; this.standIns.set(id, g); this.group.add(g) }
    return g
  }

  /** Shorthand: make a mesh that casts and receives shadows. Not yet on the timeline. */
  mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): THREE.Mesh {
    const o = new THREE.Mesh(g, m)
    o.position.set(...pos); o.rotation.set(...rot)
    const see = (x: THREE.Material) => !(x.userData.glass)
    o.castShadow = Array.isArray(m) ? m.every(see) : see(m); o.receiveShadow = true
    return o
  }

  /** Put an object on the timeline. The current transform is its resting place. */
  add<T extends THREE.Object3D>(o: T, t: PartTiming = {}, parent: THREE.Object3D = this.group): T {
    if (o.parent !== parent) parent.add(o)
    if (!t.in && !t.out) return o
    if (this.lapse) { this.show(o, t.in ? (t.in[0] + t.in[1]) / 2 : -9, t.out ? (t.out[0] + t.out[1]) / 2 : 9); return o }
    const P = o.position.clone(), R = o.rotation.clone(), S = o.scale.clone()
    const { from = [0, 0, 0], to = [0, 0, 0], fromRot = [0, 0, 0], toRot = [0, 0, 0], grow } = t
    const [a, b] = t.in ?? ALWAYS, [c, d] = t.out ?? NEVER
    this.updates.push((p) => {
      const i = seg(p, a, b), q = seg(p, c, d)
      o.visible = i > 0 && q < 1
      if (!o.visible) return
      const e = 1 - outCubic(i), f = q * q
      o.position.set(P.x + e * from[0] + f * to[0], P.y + e * from[1] + f * to[1], P.z + e * from[2] + f * to[2])
      o.rotation.set(R.x + e * fromRot[0] + f * toRot[0], R.y + e * fromRot[1] + f * toRot[1], R.z + e * fromRot[2] + f * toRot[2])
      const k = (grow !== undefined ? lerp(grow, 1, outCubic(i)) : 1) * (q > 0.85 ? 1 - (q - 0.85) / 0.15 : 1)
      o.scale.set(S.x * k, S.y * k, S.z * k)
    })
    return o
  }

  /**
   * GPU-instanced field: tiles, boards, studs, bricks, leaves. One draw call, and the build
   * animation of every piece runs in the vertex shader.
   */
  field(g: THREE.BufferGeometry, material: LitMaterial, items: FieldItem[], o: FieldOptions = {}, parent: THREE.Object3D = this.group): THREE.InstancedMesh {
    const n = items.length
    const geo = g.clone()
    const timed = !!(o.in || o.out || items.some((i) => i.in || i.out))
    const life = new Float32Array(n * 4), from = new Float32Array(n * 4), to = new Float32Array(n * 4), uv = new Float32Array(n * 2)
    const mat = this.mats.copy(material)
    mat.defines = { ...mat.defines, ...(timed ? { USE_LIFE: '' } : {}), USE_LIFE_UV: '' }
    const mesh = new THREE.InstancedMesh(geo, mat, n)
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color()
    const colored = items.some((i) => i.color !== undefined)
    const cut = ([a, b]: [number, number]): [number, number] => (this.lapse && b > -1 && a < 9 ? [(a + b) / 2, (a + b) / 2 + 1e-5] : [a, b]), still: V3 = [0, 0, 0]
    items.forEach((it, i) => {
      E.set(...(it.r ?? [0, 0, 0])); const s = it.s ?? 1
      M.compose(P.set(...it.p), Q.setFromEuler(E), typeof s === 'number' ? S.setScalar(s) : S.set(...s))
      mesh.setMatrixAt(i, M)
      life.set([...cut(it.in ?? o.in ?? ALWAYS), ...cut(it.out ?? o.out ?? NEVER)], i * 4)
      if (!this.lapse) { from.set([...(it.from ?? o.from ?? still), it.spin ?? o.spin ?? 0], i * 4); to.set([...(it.to ?? o.to ?? still), it.toSpin ?? o.toSpin ?? 0], i * 4) }
      const h = Math.sin(i * 127.1 + 11.7) * 43758.5453, h2 = Math.sin(i * 269.5 + 3.1) * 24634.6345
      const [jx, jy] = o.uvJitter ?? [0, 0]
      const w = it.uv ?? [(h - Math.floor(h)) * jx, (h2 - Math.floor(h2)) * jy]
      const map = mat.map
      uv.set(map ? [w[0] * map.repeat.x, w[1] * map.repeat.y] : [0, 0], i * 2)
      if (colored) mesh.setColorAt(i, C.set(it.color ?? '#ffffff'))
    })
    if (timed) {
      geo.setAttribute('aLife', new THREE.InstancedBufferAttribute(life, 4)); geo.setAttribute('aFrom', new THREE.InstancedBufferAttribute(from, 4)); geo.setAttribute('aTo', new THREE.InstancedBufferAttribute(to, 4))
      mesh.customDepthMaterial = lifeDepthMaterial(this.uP)
    }
    geo.setAttribute('aUv', new THREE.InstancedBufferAttribute(uv, 2))
    mesh.castShadow = o.castShadow ?? true; mesh.receiveShadow = o.receiveShadow ?? true
    mesh.userData.life = timed ? { life, from, to } : null
    mesh.userData.uvShift = uv
    mesh.frustumCulled = false
    parent.add(mesh)
    if (timed) {
      let lo = Infinity, hi = -Infinity
      for (let i = 0; i < n; i++) { lo = Math.min(lo, life[i * 4]); hi = Math.max(hi, life[i * 4 + 3]) }
      this.updates.push((p) => { mesh.visible = p >= lo && p <= hi })
    }
    return mesh
  }

  /**
   * Spread a finish across a surface: paint, drywall, plaster, dirt being washed off.
   * The mesh gets its own material copy and is revealed along `dir` between `range` metres (room coordinates).
   */
  wipe(mesh: THREE.Mesh, o: { dir: V3; range: [number, number]; in?: [number, number]; out?: [number, number]; rough?: number; scale?: number }, parent: THREE.Object3D = this.group): THREE.Mesh {
    const src = mesh.material as LitMaterial
    const mat = src.clone() as LitMaterial
    const uWipe = { value: new THREE.Vector4(...o.dir, 0) }, uWipeN = { value: new THREE.Vector4(o.scale ?? 2.2, o.rough ?? 0.06, 0, 0) }
    mat.defines = { ...mat.defines, USE_WIPE: '' }
    this.mats.adopt(mat, { uWipe, uWipeN })
    mesh.material = mat
    mesh.customDepthMaterial = wipeDepthMaterial({ uWipe, uWipeN })
    mesh.userData.wipe = { uWipe, uWipeN }
    if (mesh.parent !== parent) parent.add(mesh)
    const shift = this.group.position.dot(new THREE.Vector3(...o.dir))
    const pad = (o.rough ?? 0.06) * 1.2, [r0, r1] = o.range
    this.updates.push((p) => {
      const i = o.in ? seg(p, ...o.in) : 1, q = o.out ? seg(p, ...o.out) : 0
      mesh.visible = i > 0 && q < 1
      const k = o.out && q > 0 ? 1 - q : i
      uWipe.value.w = shift + lerp(r0 - pad, r1 + pad, k)
      if (k >= 1) uWipe.value.w = 1e5
    })
    return mesh
  }

  /** Any other animation. Must depend only on p. */
  tween(fn: (p: number) => void) { this.updates.push(fn) }

  show(o: THREE.Object3D, from: number, to = 2) { this.updates.push((p) => { o.visible = p >= from && p < to }) }

  update(p: number) { this.uP.value = p; for (const u of this.updates) u(p) }
}

/** Spread n arrival windows across [a,b]; each lasts `len` of the whole. */
export function stagger(i: number, n: number, a: number, b: number, len = 0.35): [number, number] {
  const d = (b - a) * len, s = a + (n <= 1 ? 0 : (i / (n - 1)) * (b - a - d))
  return [s, s + d]
}
