/** Browser side of the headless studio: builds scenes and renders stills on request. */
import { Engine, QUALITY, type Quality, type Room } from '../src/three/engine/engine'
import { SCENES } from '../src/three/scenes/index'
import { placeOf } from '../src/three/scenes/house-plan'
import type { SceneId } from '../src/three/engine/types'
import type { V3 } from '../src/three/kit/geo'
import { exportScene } from './export'
import { scenesFor, showStrip } from '../src/three/tour-world'
import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
const { Vector3 } = THREE

let engine: Engine
const canvas = document.querySelector('canvas')!
const api = {
  async init(o: { w: number; h: number; quality: Quality['name']; tex?: number; msaa?: number }) {
    const q = { ...QUALITY[o.quality], dpr: 1 }
    if (o.tex) q.texture = o.tex
    if (o.msaa !== undefined) q.msaa = o.msaa
    engine = new Engine(canvas, q); engine.resize(o.w, o.h, 1)
  },
  async load(id: SceneId, o: { style?: string; origin?: V3; gi?: number[] | null; bounces?: number; cube?: number; bake?: boolean; place?: boolean } = {}) {
    const t0 = performance.now(), load = SCENES[id]
    if (!load) throw new Error('unknown scene ' + id)
    const room = engine.add(await load(), { style: o.style, origin: o.origin ?? (o.place ? placeOf(id) : undefined) })
    const t1 = performance.now()
    let gi: Float32Array[] = []
    if (o.bake !== false) gi = engine.prepare(room, { data: o.gi ? new Uint8Array(o.gi).buffer : null, bounces: o.bounces, cube: o.cube })
    return { build: t1 - t0, bake: performance.now() - t1, states: gi.map((g) => Array.from(g)), info: api.info() }
  },
  hold(id: SceneId, p: number) { engine.progress(engine.rooms.get(id) as Room, p) },
  info() { const i = engine.renderer.info; let tris = 0, draws = 0; engine.scene.traverse((m) => { const o = m as never as { isMesh?: boolean; isInstancedMesh?: boolean; count: number; visible: boolean; geometry: { index: { count: number } | null; attributes: { position: { count: number } } } }; if (o.isMesh) { const n = (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; tris += n * (o.isInstancedMesh ? o.count : 1); draws++ } }); return { tris: Math.round(tris), meshes: draws, textures: i.memory.textures, programs: i.programs?.length } },
  shot(o: { id: SceneId; p: number; still?: string; cam?: { pos: V3; look: V3; fov: number; exposure?: number; blur?: number; focus?: number } }) {
    const room = engine.rooms.get(o.id) as Room, st = o.still ? room.inst.stills?.[o.still] : undefined
    const p = st?.p ?? o.p, base = room.path.at(p), c = st ?? o.cam
    const cam = c ? { ...base, ...c, focus: c.focus ?? Math.hypot(c.pos[0] - c.look[0], c.pos[1] - c.look[1], c.pos[2] - c.look[2]), blur: c.blur ?? 0, exposure: c.exposure ?? base.exposure } : base
    engine.view({ room, p, cam }); engine.render(0.016); engine.render(0.016)
    engine.renderer.getContext().finish()
    return canvas.toDataURL('image/png')
  },
  scenesFor,
  /** One frame of a scroll strip, plus where each tape label sits in it (0..1, null = hidden) */
  frame(o: { strip: string; p: number; order: string[]; quality: number }) {
    showStrip(engine, o.strip, o.p, o.order); engine.render(0.016); engine.render(0.016); engine.renderer.getContext().finish()
    const room = o.strip.includes('-') ? null : engine.rooms.get(o.strip), v = new Vector3()
    const notes = (room?.inst.notes ?? []).map((n) => { if (o.p < n.p[0] || o.p > n.p[1]) return null; v.set(...n.at).add(room!.origin).project(engine.camera); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? [+(v.x / 2 + 0.5).toFixed(4), +(0.5 - v.y / 2).toFixed(4)] : null })
    return { url: canvas.toDataURL('image/png'), notes, texts: (room?.inst.notes ?? []).map((n) => n.text) }
  },
  /** Distance along the view axis for every pixel of the last frame (float32, top row first) and the camera, so a picture can be laid back onto the 3D scene */
  depth(w: number, h: number) {
    const r = engine.renderer, rt = new THREE.WebGLRenderTarget(w, h, { depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) }), out = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType }), c = engine.camera, hide: THREE.Object3D[] = []
    engine.scene.traverseVisible((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m) && (m.userData.glass || m.transparent)) hide.push(o) }); hide.forEach((o) => (o.visible = false))
    r.setRenderTarget(rt); r.clear(); r.render(engine.scene, c); hide.forEach((o) => (o.visible = true))
    const q = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { d: { value: rt.depthTexture }, n: { value: c.near }, f: { value: c.far } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 u;uniform sampler2D d;uniform float n,f;void main(){float z=texture2D(d,u).r*2.-1.;gl_FragColor=vec4(2.*n*f/(f+n-z*(f-n)));}' }))
    r.setRenderTarget(out); q.render(r); const px = new Float32Array(w * h * 4); r.readRenderTargetPixels(out, 0, 0, w, h, px); r.setRenderTarget(null)
    const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = px[((h - 1 - y) * w + x) * 4]
    rt.dispose(); out.dispose(); const b = new Uint8Array(o.buffer); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768))
    return { depth: btoa(t), view: c.matrixWorldInverse.toArray(), proj: c.projectionMatrix.toArray() }
  },
  /** Freeze the scene as a still camera sees it and download it for tools/pathtrace.py */
  async export(o: { id: SceneId; still?: string; p?: number }) {
    const room = engine.rooms.get(o.id) as Room, st = o.still ? room.inst.stills?.[o.still] : undefined, p = st?.p ?? o.p ?? 1, base = room.path.at(p)
    const cam = st ? { ...base, ...st, focus: st.focus ?? Math.hypot(st.pos[0] - st.look[0], st.pos[1] - st.look[1], st.pos[2] - st.look[2]), blur: st.blur ?? 0, exposure: st.exposure ?? base.exposure } : base
    room.stage.exporting = true; engine.view({ room, p, cam }); engine.render()
    const a = document.createElement('a'); a.href = URL.createObjectURL(await exportScene(engine, room, p, cam)); a.download = 'scene.bin'; a.click()
  },
  /** What is drawn at a point of the last frame (0..1 from the top left): distance, scene, nearest name, material colour */
  pick(x: number, y: number) {
    const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), engine.camera)
    const seen = (o: THREE.Object3D | null): boolean => !o || (o.visible && seen(o.parent)), name = (o: THREE.Object3D | null): string => (o ? `${name(o.parent)}/${o.name}` : '')
    return rc.intersectObjects(engine.scene.children, true).filter((h) => seen(h.object)).slice(0, 4).map((h) => { const o = h.object as THREE.Mesh, m = o.material as THREE.MeshStandardMaterial; return `${h.distance.toFixed(2)}m ${name(o)} ${m.name || m.type} #${m.color?.getHexString()} at ${h.point.toArray().map((v) => v.toFixed(2))}` })
  },
  engine: () => engine,
}
export type Studio = typeof api
;(window as never as { studio: Studio }).studio = api
