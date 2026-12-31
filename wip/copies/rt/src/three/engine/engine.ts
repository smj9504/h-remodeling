import * as THREE from 'three'
import { BloomEffect, DepthOfFieldEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset } from 'postprocessing'
import { N8AOPostPass } from 'n8ao'
import { CameraPath, type CamState } from './camera-path'
import { FilmEffect } from './film'
import { RoomGI } from './gi'
import { MaterialSet } from './materials'
import { Sky } from './sky'
import { Stage, lerp } from './stage'
import { TextureBaker } from './textures'
import type { Lamp, SceneDef, SceneInstance, SunState } from './types'
import type { V3 } from '../kit/geo'

export interface Quality {
  name: 'high' | 'medium' | 'low'
  dpr: number
  texture: number
  shadow: number
  spotShadow: number
  shadowLamps: number
  lamps: number
  msaa: number
  ao: boolean
  aoHalf: boolean
  dof: boolean
  bloom: boolean
  density: number
  envSize: number
}
export const QUALITY: Record<Quality['name'], Quality> = {
  high: { name: 'high', dpr: 2, texture: 1, shadow: 4096, spotShadow: 1024, shadowLamps: 3, lamps: 5, msaa: 4, ao: true, aoHalf: false, dof: true, bloom: true, density: 1, envSize: 256 },
  medium: { name: 'medium', dpr: 1.5, texture: 0.5, shadow: 2048, spotShadow: 512, shadowLamps: 2, lamps: 4, msaa: 0, ao: true, aoHalf: true, dof: true, bloom: true, density: 0.7, envSize: 256 },
  low: { name: 'low', dpr: 1.25, texture: 0.5, shadow: 1024, spotShadow: 512, shadowLamps: 1, lamps: 3, msaa: 0, ao: false, aoHalf: true, dof: false, bloom: false, density: 0.4, envSize: 256 },
}

export interface Room {
  def: SceneDef
  inst: SceneInstance
  stage: Stage
  mats: MaterialSet
  origin: THREE.Vector3
  path: CameraPath
  /** What the upright picture adds to the path */
  turn?: CameraPath
  gi: RoomGI | null
  envs: { before: THREE.Texture; after: THREE.Texture } | null
  p: number
}

export interface View {
  room: Room
  p: number
  cam?: CamState
  /** World-space camera (used between rooms) */
  worldCam?: CamState
  sun?: SunState
  /** Rooms whose lamps burn, and how brightly (0..1). The viewed room alone when left out. */
  lamps?: [Room, number][]
  /** How much brighter than life a room is drawn. Seen from the daylight outside, rooms get the exposure of their own picture, as in a composite photograph. */
  gain?: (r: Room) => number
  parallax?: [number, number]
  fade?: number
}

const _v = new THREE.Vector3(), _d = new THREE.Vector3()

/** Workers have no Image element, so decode the antialiasing lookup tables by hand. */
async function smaaTables(e: SMAAEffect) {
  const S = SMAAEffect as unknown as { searchImageDataURL: string; areaImageDataURL: string }
  const load = async (url: string, flip: boolean, filter: THREE.MagnificationTextureFilter) => {
    const bytes = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0)), bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { imageOrientation: flip ? 'flipY' : 'from-image', colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
    const t = new THREE.Texture(bmp as never); t.magFilter = filter; t.minFilter = filter; t.generateMipmaps = false; t.flipY = false; t.needsUpdate = true; return t
  }
  const [search, area] = await Promise.all([load(S.searchImageDataURL, true, THREE.NearestFilter), load(S.areaImageDataURL, false, THREE.LinearFilter)])
  e.weightsMaterial.searchTexture = search; e.weightsMaterial.areaTexture = area
}

/** An upright picture: how much of the wide picture's angle it keeps across, and how far the subject is lifted above the middle, clear of the words (1 = half the height) */
const UPRIGHT = { width: 0.45, rise: 0.2 }

export class Engine {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.05, 420)
  readonly baker: TextureBaker
  readonly rooms = new Map<string, Room>()
  readonly sky = new Sky()
  readonly sun = new THREE.DirectionalLight('#fff', 5)
  private composer: EffectComposer
  private film = new FilmEffect()
  private dof: DepthOfFieldEffect | null = null
  private bloom: BloomEffect | null = null
  private pmrem: THREE.PMREMGenerator
  private shadowLamps: THREE.SpotLight[] = []
  private plainLamps: THREE.SpotLight[] = []
  private skyKey = ''
  private shadowKey = ''
  private skyEnv: THREE.WebGLCubeRenderTarget | THREE.WebGLRenderTarget | null = null
  private outdoor = new Set<MaterialSet>()

  constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas, readonly q: Quality = QUALITY.high) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, powerPreference: 'high-performance' }))
    r.toneMapping = THREE.NoToneMapping
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false
    this.baker = new TextureBaker(r, q.texture)
    this.pmrem = new THREE.PMREMGenerator(r)
    this.scene.add(this.sky.mesh, this.sun, this.sun.target)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.setScalar(q.shadow); this.sun.shadow.bias = -0.00025; this.sun.shadow.normalBias = 0.018; this.sun.shadow.radius = 2.4
    for (let i = 0; i < q.shadowLamps + q.lamps; i++) {
      const l = new THREE.SpotLight('#fff', 0, 9, 0.8, 0.7, 2), shadow = i < q.shadowLamps
      if (shadow) { l.castShadow = true; l.shadow.mapSize.setScalar(q.spotShadow); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.012; l.shadow.radius = 4; l.shadow.camera.near = 0.08 }
      this.scene.add(l, l.target); (shadow ? this.shadowLamps : this.plainLamps).push(l)
    }
    this.composer = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: q.msaa })
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    if (q.ao) {
      const ao = new N8AOPostPass(this.scene, this.camera, 16, 16)
      Object.assign(ao.configuration, { aoRadius: 0.55, distanceFalloff: 0.6, intensity: 2.6, halfRes: q.aoHalf, gammaCorrection: false, aoSamples: q.aoHalf ? 12 : 16, denoiseSamples: 8, denoiseRadius: 10 })
      this.composer.addPass(ao as never)
    }
    if (q.dof) { this.dof = new DepthOfFieldEffect(this.camera, { bokehScale: 3, resolutionScale: q.name === 'high' ? 0.75 : 0.5 }); this.composer.addPass(new EffectPass(this.camera, this.dof)) }
    if (q.bloom) { this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.2, luminanceSmoothing: 0.6, intensity: 0.35, radius: 0.72 }); this.composer.addPass(new EffectPass(this.camera, this.bloom, this.film)) } else this.composer.addPass(new EffectPass(this.camera, this.film))
    const smaa = new SMAAEffect({ preset: q.name === 'low' ? SMAAPreset.LOW : SMAAPreset.HIGH })
    if (typeof Image === 'undefined') void smaaTables(smaa)
    this.composer.addPass(new EffectPass(this.camera, smaa))
  }

  /** Build a scene and place it in the world. */
  add(def: SceneDef, o: { origin?: V3; style?: string } = {}): Room {
    const mats = new MaterialSet(this.baker), stage = new Stage(mats), origin = new THREE.Vector3(...(o.origin ?? [0, 0, 0]))
    stage.group.position.copy(origin); stage.group.name = def.id
    this.scene.add(stage.group)
    stage.group.updateMatrixWorld(true)
    const inst = def.build({ mats, stage, style: o.style, density: this.q.density })
    this.baker.finish()
    let gi: RoomGI | null = null
    if (def.room) {
      const [x0, y0, z0, x1, y1, z1] = def.room
      const b = new THREE.Box3(new THREE.Vector3(x0, y0, z0).add(origin), new THREE.Vector3(x1, y1, z1).add(origin))
      gi = new RoomGI(b); this.scene.add(gi.grid)
      mats.uniforms.uIblDiffuse.value = 0
      mats.enableBoxProjection(b.min, b.max, b.getCenter(new THREE.Vector3()))
    } else this.outdoor.add(mats)
    const room: Room = { def, inst, stage, mats, origin, path: new CameraPath(inst.camera), turn: inst.upright && new CameraPath(inst.upright.map((k) => ({ pos: [0, 0, 0], look: [0, 0, 0], ...k, fov: k.fov ?? 0 }))), gi, envs: null, p: -1 }
    this.rooms.set(def.id, room); this.skyKey = ''
    this.progress(room, 0)
    return room
  }

  /** Take a scene out of the world and free everything only it was using. */
  remove(id: string) {
    const r = this.rooms.get(id); if (!r) return
    this.rooms.delete(id); this.scene.remove(r.stage.group); this.outdoor.delete(r.mats)
    r.stage.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) { m.geometry.dispose(); if (m.isInstancedMesh) m.dispose() } })
    if (r.gi) { this.scene.remove(r.gi.grid); r.gi.dispose() }
    r.mats.dispose(); r.envs?.before.dispose(); r.envs?.after.dispose(); this.shadowKey = ''
  }

  progress(room: Room, p: number) {
    if (room.p === p) return
    room.p = p
    room.stage.update(p)
  }

  /** Placeholders step aside for the real thing: a room's own garden for the exterior, the exterior's closed-off rooms for the rooms. */
  private stepAside() {
    const seen = (id: string) => !!this.rooms.get(id)?.stage.group.visible, out = seen('exterior')
    for (const { stage } of this.rooms.values()) { stage.yard.visible = !out; stage.standIns.forEach((g, id) => (g.visible = !seen(id))) }
  }

  /** Bake (or load) reflections and indirect light. `data` is a pre-baked probe file. */
  prepare(room: Room, o: { data?: ArrayBuffer | null; bounces?: number; cube?: number } = {}): Float32Array[] {
    const out: Float32Array[] = []
    if (!room.gi || !room.def.room) return out
    this.stepAside()
    const states = room.inst.gi ?? [{ id: 'before', p: 0 }, { id: 'after', p: 1 }]
    const loaded = !!o.data && room.gi.loadStates(states, o.data)
    const centre = room.gi.bounds.getCenter(new THREE.Vector3()), sw = room.inst.envSwitch ?? 0.7
    const capture = (p: number) => {
      this.progress(room, p); this.setSun(room.inst.sun(p), room); this.setLamps([[room, 1]]); room.gi!.update(this.renderer, p)
      this.renderer.shadowMap.needsUpdate = true
      const glass = [...room.mats.all].filter((m) => m.userData.glass); glass.forEach((m) => (m.visible = false))
      const rt = this.pmrem.fromScene(this.scene, 0, 0.05, 400, { size: this.q.envSize, position: centre } as never)
      glass.forEach((m) => (m.visible = true))
      return rt.texture
    }
    if (!loaded) for (const s of states) {
      this.progress(room, s.p); this.setSun(room.inst.sun(s.p), room); this.setLamps([[room, 1]])
      const glass = [...room.mats.all].filter((m) => m.userData.glass); glass.forEach((m) => (m.visible = false))
      out.push(room.gi.bake(this.renderer, this.scene, s, { bounces: o.bounces ?? 2, cube: o.cube }))
      glass.forEach((m) => (m.visible = true))
    }
    const first = states[0].p, before = capture(first), after = capture(states[states.length - 1].p)
    room.envs = { before, after }
    room.inst.envSwitch = sw
    this.shadowKey = ''
    return out
  }

  /** `whole`: shadows for the whole lot instead of one room */
  private setSun(s: SunState, room: Room, whole = !room.def.room) {
    const dir = _d.set(...s.dir).normalize(), day = s.day ?? 1, dusk = s.dusk ?? 0
    const key = [dir.x, dir.y, dir.z, day, dusk, s.cloud].map((n) => (n ?? 0).toFixed(3)).join()
    this.sun.userData.view = s.view; this.sun.color.set(s.color ?? (day > 0.6 ? '#fff1dc' : '#ffcf9a')); this.sun.intensity = (s.intensity ?? 13) * (1 - dusk)
    const R = whole ? 17 : 8.5
    if (!whole) room.gi!.bounds.getCenter(_v); else if (room.def.room) _v.set(0, 0, 0); else _v.copy(room.origin)
    this.sun.target.position.copy(_v); this.sun.position.copy(_v).addScaledVector(dir, 70)
    const c = this.sun.shadow.camera
    if (c.right !== R) { c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = 20; c.far = 120; c.updateProjectionMatrix() }
    this.sun.target.updateMatrixWorld()
    if (key !== this.skyKey) {
      this.skyKey = key
      this.sky.set({ sunDir: dir, day, dusk, cloud: s.cloud ?? 0.5 })
      const only = new THREE.Scene(); const parent = this.sky.mesh.parent; only.add(this.sky.mesh)
      const next = this.pmrem.fromScene(only, 0, 1, 500)
      parent?.add(this.sky.mesh)
      this.outdoor.forEach((m) => m.setEnvironment(next.texture))
      this.skyEnv?.dispose(); this.skyEnv = next as never
    }
  }

  /** Lamps and camera of the current picture in world coordinates, for the path tracer */
  lit: { room: string; pos: [number, number, number]; target: [number, number, number]; color: THREE.ColorRepresentation; power: number; angle: number; penumbra: number; stand?: boolean }[] = []
  shot: CamState | null = null

  private setLamps(rooms: [Room, number][], gain = (_: Room) => 1) {
    const list = rooms.flatMap(([r, k]) => r.inst.lamps(r.p).map((l) => ({ ...l, r, power: l.intensity * k * gain(r) }))).filter((l) => l.power > 0), sh = list.filter((l) => l.shadow), pl = list.filter((l) => !l.shadow)
    this.lit = list.map((l) => { const o = l.r.origin; return { room: l.r.def.id, pos: [l.pos[0] + o.x, l.pos[1] + o.y, l.pos[2] + o.z], target: [l.target[0] + o.x, l.target[1] + o.y, l.target[2] + o.z], color: l.color ?? '#ffe8cf', power: l.power, angle: l.angle ?? 0.85, penumbra: l.penumbra ?? 0.8, stand: l.stand } })
    pl.unshift(...sh.splice(this.shadowLamps.length))
    const put = (s: THREE.SpotLight, l?: (typeof list)[number]) => {
      if (!l) { s.intensity = 0; return }
      s.position.set(...l.pos).add(l.r.origin); s.target.position.set(...l.target).add(l.r.origin); s.target.updateMatrixWorld()
      s.color.set(l.color ?? '#ffe8cf'); s.intensity = l.power; s.angle = l.angle ?? 0.85; s.penumbra = l.penumbra ?? 0.8; s.distance = l.distance ?? 8
    }
    this.shadowLamps.forEach((s, i) => put(s, sh[i])); this.plainLamps.forEach((s, i) => put(s, pl[i]))
  }

  /** Put the world in the given state. Call render() afterwards. */
  view(v: View) {
    const { room, p } = v
    this.progress(room, p); this.stepAside()
    const s = v.sun ?? room.inst.sun(p)
    this.setSun(s, room, !!v.worldCam || !room.def.room); this.setLamps(v.lamps ?? [[room, 1]], v.gain)
    for (const r of this.rooms.values()) {
      r.mats.uniforms.uRoomGain.value = v.gain?.(r) ?? 1
      if (r.gi?.ready) r.gi.update(this.renderer, r.p)
      if (r.envs) r.mats.setEnvironment(r.p < (r.inst.envSwitch ?? 0.7) ? r.envs.before : r.envs.after)
    }
    let c = v.worldCam
    if (!c) { const l = v.cam ?? this.standpoint(room, p), o = room.origin; c = { ...l, pos: [l.pos[0] + o.x, l.pos[1] + o.y, l.pos[2] + o.z], look: [l.look[0] + o.x, l.look[1] + o.y, l.look[2] + o.z] } }
    this.shot = c; this.setCamera(c, v.parallax)
    this.film.exposure = c.exposure; this.film.fade = v.fade ?? 0
    if (this.bloom) this.bloom.luminanceMaterial.threshold = 1.6 / Math.max(0.05, c.exposure)
    if (this.dof) {
      this.dof.cocMaterial.worldFocusDistance = c.focus
      this.dof.cocMaterial.worldFocusRange = Math.max(0.35, c.focus * lerp(3.2, 0.55, c.blur))
      this.dof.bokehScale = lerp(0, 5.5, c.blur) * (this.canvas.height / 1080)
    }
    const key = `${room.def.id}|${p.toFixed(4)}|${this.skyKey}|${!!v.worldCam}|${[...this.rooms.values()].filter((r) => r.stage.group.visible).map((r) => r.def.id)}`
    if (key !== this.shadowKey) { this.shadowKey = key; this.renderer.shadowMap.needsUpdate = true }
  }

  /** Phones held upright */
  get tall() { return this.camera.aspect < 0.8 }

  /** Where the story stands at p, in the room's own coordinates */
  standpoint(room: Room, p: number): CamState {
    const c = room.path.at(p); if (!this.tall || !room.turn) return c
    const t = room.turn.at(p), pos = c.pos.map((v, i) => v + t.pos[i]) as CamState['pos'], look = c.look.map((v, i) => v + t.look[i]) as CamState['look']
    return { ...c, pos, look, fov: c.fov + t.fov, focus: c.focus + Math.hypot(...pos.map((v, i) => v - look[i])) - Math.hypot(...c.pos.map((v, i) => v - c.look[i])) }
  }

  private setCamera(c: CamState, par?: [number, number]) {
    const cam = this.camera
    // Keep enough of the room in frame on tall phones
    const base = THREE.MathUtils.degToRad(c.fov), want = 2 * Math.atan(Math.tan(base / 2) * (16 / 9)) * (this.tall ? UPRIGHT.width : 0.62), have = 2 * Math.atan(Math.tan(base / 2) * cam.aspect)
    let fov = have >= want ? c.fov : Math.min(82, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(want / 2) / cam.aspect)))
    // Wider than 16:9: crop like a photo instead of widening the shot, so it matches the pre-rendered frames
    if (cam.aspect > 16 / 9) fov = THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(base / 2) * (16 / 9)) / cam.aspect))
    cam.fov = fov; cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(_v.set(...c.look))
    if (par) { cam.translateX(par[0] * 0.05); cam.translateY(par[1] * 0.03); cam.lookAt(_v) }
    // Photographs of rooms keep upright lines upright: the camera stands level and the lens is shifted instead. Only when it clearly looks down (or up) does it tilt.
    const d = cam.getWorldDirection(_d), pitch = Math.asin(d.y), t = THREE.MathUtils.smoothstep(Math.abs(pitch), 0.17, 0.36), level = pitch * t, flat = Math.hypot(d.x, d.z)
    if (level !== pitch) cam.lookAt(_v.set(cam.position.x + (d.x / flat) * Math.cos(level), cam.position.y + Math.sin(level), cam.position.z + (d.z / flat) * Math.cos(level)))
    cam.updateProjectionMatrix(); cam.projectionMatrix.elements[9] = cam.projectionMatrix.elements[5] * Math.tan(pitch - level) - (this.tall ? UPRIGHT.rise : 0); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld()
  }

  resize(w: number, h: number, dpr = Math.min(this.q.dpr, globalThis.devicePixelRatio || 1)) {
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); this.composer.setSize(w, h, false)
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix()
  }

  render(dt = 0.016) { this.composer.render(dt) }

  dispose() {
    this.rooms.forEach((r) => { r.mats.dispose(); r.gi?.dispose() }); this.baker.dispose(); this.composer.dispose(); this.pmrem.dispose(); this.skyEnv?.dispose(); this.renderer.dispose()
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
  }
}
