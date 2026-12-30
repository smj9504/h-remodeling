import * as THREE from 'three'
import type { RecipeName } from './recipes'
import type { SurfaceOverrides, TextureBaker } from './textures'
import { patchFragment, patchVertex, type PatchUniforms } from './shader-patches'

export interface SurfaceOptions extends SurfaceOverrides {
  /** Part of the room this surface belongs to (content/finishes.ts): its pixels can be cut out of a rendered picture */
  slot?: string
  /** Multiplies the baked albedo */
  color?: THREE.ColorRepresentation
  /** Multiplies the baked roughness */
  rough?: number
  /** Texture repeat scale: 2 = pattern twice as large */
  scale?: number
  normal?: number
  metal?: number
  clearcoat?: number
  clearcoatRoughness?: number
  sheen?: number
  sheenColor?: THREE.ColorRepresentation
  side?: THREE.Side
  /** Rotate the texture 90 degrees (grain along v) */
  turn?: boolean
  vertexColors?: boolean
  envMapIntensity?: number
}

export interface PlainOptions {
  color?: THREE.ColorRepresentation
  rough?: number
  metal?: number
  emissive?: THREE.ColorRepresentation
  emissiveIntensity?: number
  clearcoat?: number
  side?: THREE.Side
  opacity?: number
  envMapIntensity?: number
  /** Same as for surfaces */
  slot?: string
}

export type LitMaterial = THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial

/**
 * A set of materials that share one room: the same reflection cube, the same box projection,
 * and the same build-progress uniform. Every room owns one; the baked textures are shared.
 */
export class MaterialSet {
  readonly uniforms: PatchUniforms = {
    uP: { value: 0 }, uWipe: { value: new THREE.Vector4() }, uWipeN: { value: new THREE.Vector4() },
    uBoxMin: { value: new THREE.Vector3(-1e4, -1e4, -1e4) }, uBoxMax: { value: new THREE.Vector3(1e4, 1e4, 1e4) }, uBoxPos: { value: new THREE.Vector3() }, uIblDiffuse: { value: 1 }, uRoomGain: { value: 1 },
  }
  readonly all = new Set<LitMaterial>()
  private cache = new Map<string, LitMaterial>()
  boxEnv = false
  private env: THREE.Texture | null = null

  constructor(readonly baker: TextureBaker) {}

  /** A procedural surface from the recipe book. */
  surface(name: RecipeName, o: SurfaceOptions = {}): LitMaterial {
    const key = 's:' + name + JSON.stringify(o)
    const hit = this.cache.get(key)
    if (hit) return hit
    const { cA, cB, cC, k, seed } = o
    const over: SurfaceOverrides = {}
    if (cA) over.cA = cA; if (cB) over.cB = cB; if (cC) over.cC = cC; if (k) over.k = k; if (seed !== undefined) over.seed = seed
    const t = this.baker.get(name, over, this)
    const s = o.scale ?? 1
    const fit = (tex: THREE.Texture) => this.baker.view(tex, [1 / (t.size[0] * s), 1 / (t.size[1] * s)], o.turn)
    const map = fit(t.map), normalMap = fit(t.normalMap), orm = fit(t.orm)
    const physical = o.clearcoat !== undefined || o.sheen !== undefined
    const p: THREE.MeshPhysicalMaterialParameters = {
      map, normalMap, roughnessMap: orm, metalnessMap: orm, aoMap: orm, roughness: o.rough ?? 1, metalness: o.metal ?? 1,
      color: o.color ?? '#ffffff', normalScale: new THREE.Vector2(o.normal ?? 1, o.normal ?? 1), side: o.side ?? THREE.FrontSide, vertexColors: o.vertexColors ?? false, envMapIntensity: o.envMapIntensity ?? 1,
    }
    if (physical) Object.assign(p, { clearcoat: o.clearcoat ?? 0, clearcoatRoughness: o.clearcoatRoughness ?? 0.1, sheen: o.sheen ?? 0, sheenRoughness: 0.6, sheenColor: o.sheenColor ?? '#ffffff' })
    const m = physical ? new THREE.MeshPhysicalMaterial(p) : new THREE.MeshStandardMaterial(p as THREE.MeshStandardMaterialParameters)
    m.name = name
    if (o.slot) m.userData.slot = o.slot
    return this.keep(key, m)
  }

  /** Untextured material: painted metal, porcelain, plastic, lamp bodies, glowing parts. */
  plain(o: PlainOptions = {}): LitMaterial {
    const key = 'p:' + JSON.stringify(o)
    const hit = this.cache.get(key)
    if (hit) return hit
    const p = { color: o.color ?? '#ffffff', roughness: o.rough ?? 0.5, metalness: o.metal ?? 0, emissive: o.emissive ?? '#000000', emissiveIntensity: o.emissiveIntensity ?? 1, side: o.side ?? THREE.FrontSide, transparent: o.opacity !== undefined, opacity: o.opacity ?? 1, envMapIntensity: o.envMapIntensity ?? 1 }
    const m = o.clearcoat !== undefined ? new THREE.MeshPhysicalMaterial({ ...p, clearcoat: o.clearcoat, clearcoatRoughness: 0.05 }) : new THREE.MeshStandardMaterial(p)
    m.name = 'plain'
    if (o.slot) m.userData.slot = o.slot
    return this.keep(key, m)
  }

  /** Thin glass: reflective film blended over the scene. Far cheaper than transmission and fine for panes. */
  glass(o: { tint?: THREE.ColorRepresentation; opacity?: number; rough?: number } = {}): LitMaterial {
    const key = 'g:' + JSON.stringify(o)
    const hit = this.cache.get(key)
    if (hit) return hit
    const m = new THREE.MeshPhysicalMaterial({ color: o.tint ?? '#dfeae6', roughness: o.rough ?? 0.02, metalness: 0, transparent: true, opacity: o.opacity ?? 0.12, side: THREE.DoubleSide, depthWrite: false, specularIntensity: 1, ior: 1.5, envMapIntensity: 1 })
    m.name = 'glass'
    m.userData.glass = true
    return this.keep(key, m)
  }

  /** A private copy, for wipes or per-object animation. Joins the same room. */
  copy<T extends LitMaterial>(m: T): T {
    const c = m.clone() as T
    this.adopt(c)
    return c
  }

  private keep(key: string, m: LitMaterial) { this.cache.set(key, m); this.adopt(m); return m }

  /** Wire any standard/physical material into this room. */
  adopt(m: LitMaterial, extra: Partial<PatchUniforms> = {}) {
    this.all.add(m)
    m.envMap = this.env
    // Cast from the lit face: walls that only touch at a corner would otherwise leak a line of sun.
    if (m.side === THREE.FrontSide && m.shadowSide === null) m.shadowSide = THREE.FrontSide
    if (this.boxEnv) m.defines = { ...m.defines, USE_BOXENV: '' }
    const u = { ...this.uniforms, ...extra }
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); patchVertex(s); patchFragment(s) }
    m.customProgramCacheKey = () => 'hr1'
    return m
  }

  setEnvironment(tex: THREE.Texture | null) {
    if (this.env === tex) return
    const compile = !this.env !== !tex
    this.env = tex
    this.all.forEach((m) => { m.envMap = tex; if (compile) m.needsUpdate = true })
  }

  enableBoxProjection(min: THREE.Vector3, max: THREE.Vector3, from: THREE.Vector3) {
    this.boxEnv = true
    this.uniforms.uBoxMin.value.copy(min); this.uniforms.uBoxMax.value.copy(max); this.uniforms.uBoxPos.value.copy(from)
    this.all.forEach((m) => { m.defines = { ...m.defines, USE_BOXENV: '' }; m.needsUpdate = true })
  }

  dispose() { this.all.forEach((m) => m.dispose()); this.all.clear(); this.cache.clear(); this.baker.release(this) }
}
