/** Browser side of the headless studio: builds scenes and renders stills on request. */
import { Engine, QUALITY, type Quality, type Room } from '../src/three/engine/engine'
import { SCENES } from '../src/three/scenes/index'
import { placeOf } from '../src/three/scenes/house-plan'
import type { SceneId } from '../src/three/engine/types'
import type { V3 } from '../src/three/kit/geo'
import { exportScene } from './export'
import { scenesFor, showStrip } from '../src/three/tour-world'
import { Vector3 } from 'three'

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
  /** Freeze the scene as a still camera sees it and download it for tools/pathtrace.py */
  async export(o: { id: SceneId; still?: string; p?: number }) {
    const room = engine.rooms.get(o.id) as Room, st = o.still ? room.inst.stills?.[o.still] : undefined, p = st?.p ?? o.p ?? 1, base = room.path.at(p)
    const cam = st ? { ...base, ...st, focus: st.focus ?? Math.hypot(st.pos[0] - st.look[0], st.pos[1] - st.look[1], st.pos[2] - st.look[2]), blur: st.blur ?? 0, exposure: st.exposure ?? base.exposure } : base
    engine.view({ room, p, cam }); engine.render()
    const a = document.createElement('a'); a.href = URL.createObjectURL(await exportScene(engine, room, p, cam)); a.download = 'scene.bin'; a.click()
  },
  engine: () => engine,
}
export type Studio = typeof api
;(window as never as { studio: Studio }).studio = api
