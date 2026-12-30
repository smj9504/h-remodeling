/** Browser side of the headless studio: builds scenes and renders stills on request. */
import { Engine, QUALITY, type Quality, type Room } from '../src/three/engine/engine'
import { SCENES } from '../src/three/scenes/index'
import { placeOf } from '../src/three/scenes/house-plan'
import type { SceneId } from '../src/three/engine/types'
import type { V3 } from '../src/three/kit/geo'
import { exportScene, Kept } from './export'
import { motion, snapshot } from './motion'
import { scenesFor, showStrip } from '../src/three/tour-world'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { hasScan, holdScan } from '../src/three/kit/scans'
import * as THREE from 'three'
const { Vector3 } = THREE

let engine: Engine
/** Textures already written out in this run */
const sent = new Map<WebGLTexture, number>(), kept = new Kept()
const canvas = document.querySelector('canvas')!
const save = (b: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000) }
/** Which places a moment of a strip shows, for the photographic settings that go with each (tools/look.json): a move leaves one room, passes through daylight and enters the next */
const ease = (a: number, b: number, p: number) => { const t = Math.min(1, Math.max(0, (p - a) / (b - a))); return t * t * (3 - 2 * t) }
const placesOf = (strip: string, p: number, alone?: 'a' | 'b'): [string, number][] => {
  // `/work`: a room that is not finished yet is not lit and exposed like a picture for a listing. A move leaves a finished room and enters one as it was.
  const [a, b] = strip.split('-'), old = (q: string) => (q === 'exterior' || q === 'decking' ? q : q + '/work'); if (!b) { const d = ease(0.815, 0.86, p); return ([[a, d], [old(a), 1 - d]] as [string, number][]).filter((q) => q[1] > 0) } if (alone) return [[alone === 'a' ? a : old(b), 1]]
  const inA = 1 - ease(0.08, 0.3, p), inB = ease(0.7, 0.92, p); return ([[a, inA], ['exterior', 1 - inA - inB], [old(b), inB]] as [string, number][]).filter((q) => q[1] > 0)
}
/** Dust of the building site at a moment of a story: none in a home lived in, thick after the tear-out, less after every clean-up, gone at the end. Null where there never is any. */
const DUST: Record<string, [number, number][]> = {
  kitchen: [[0.305, 0], [0.335, 0.45], [0.385, 0.95], [0.424, 1], [0.446, 0.8], [0.5, 0.6], [0.7, 0.5], [0.79, 0.35], [0.835, 0]],
  bathroom: [[0.32, 0], [0.35, 0.5], [0.385, 0.95], [0.42, 1], [0.455, 0.75], [0.52, 0.55], [0.7, 0.4], [0.79, 0.25], [0.835, 0]],
  basement: [[0, 0.42], [0.34, 0.42], [0.4, 0.8], [0.44, 0.65], [0.6, 0.5], [0.7, 0.6], [0.79, 0.3], [0.835, 0]],
}
/** Years of neglect: dirt in every corner and along the foot of the walls, until the room is scrubbed and closed in */
const AGED: Record<string, [number, number][]> = { basement: [[0, 1], [0.35, 1], [0.44, 0.55], [0.6, 0.35], [0.7, 0]] }
const curve = (k: [number, number][] | undefined, p: number): number | null => { if (!k) return null; if (p <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (p < k[i][0]) { const [a, u] = k[i - 1], [b, v] = k[i]; return Math.round((u + ((v - u) * (p - a)) / (b - a)) * 50) / 50 } return k[k.length - 1][1] }
/** Height of each room's floor in the house: the cellar's is not at nought */
const floors = new Map<string, number>()
const dustOf = (strip: string, p: number) => curve(DUST[strip], p)
/** Scanned things a scene uses (src/content/models.json). Those that are not on this machine are left out; the scene then shows its stand-ins. */
async function scans(id: string) {
  const list = (await (await fetch('/models.json')).json()) as { name: string; in: string[]; px?: number }[], px = 1024
  await Promise.all(list.filter((q) => q.in.includes(id) && !hasScan(q.name)).map(async (q) => {
    const r = await fetch(`/models/${q.name}.glb`); if (!r.ok) { console.warn('no scan of ' + q.name); return }
    const g = (await new GLTFLoader().parseAsync(await r.arrayBuffer(), '')).scene, seen = new Set<THREE.Texture>()
    g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap]) if (t) seen.add(t) })
    // stored with whole numbers to save room; the export wants plain ones
    g.traverse((o) => { const y = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined; if (y) for (const [k, v] of Object.entries(y.attributes)) if (!(v.array instanceof Float32Array) || (v as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) { const n = v.itemSize, w = new Float32Array(v.count * n); for (let i = 0; i < v.count; i++) for (let c = 0; c < n; c++) w[i * n + c] = v.getComponent(i, c); y.setAttribute(k, new THREE.BufferAttribute(w, n)) } })
    // small things do not need big pictures
    for (const t of seen) { const im = t.image as ImageBitmap, k = Math.min(1, (q.px ?? px) / Math.max(im.width, im.height)); if (k < 1) { t.image = await createImageBitmap(im, { resizeWidth: Math.round(im.width * k), resizeHeight: Math.round(im.height * k), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); t.needsUpdate = true } }
    holdScan(q.name, g)
  }))
}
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
    await scans(id); const origin = o.origin ?? (o.place ? placeOf(id) : undefined), room = engine.add(await load(), { style: o.style, origin }); floors.set(id, origin?.[1] ?? 0)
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
  frame(o: { strip: string; p: number; order: string[]; quality: number; alone?: 'a' | 'b' }) {
    showStrip(engine, o.strip, o.p, o.order, undefined, o.alone); engine.render(0.016); engine.render(0.016); engine.renderer.getContext().finish()
    const room = o.strip.includes('-') ? null : engine.rooms.get(o.strip), v = new Vector3()
    const notes = (room?.inst.notes ?? []).map((n) => { if (o.p < n.p[0] || o.p > n.p[1]) return null; v.set(...n.at).add(room!.origin).project(engine.camera); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? [+(v.x / 2 + 0.5).toFixed(4), +(0.5 - v.y / 2).toFixed(4)] : null })
    return { url: canvas.toDataURL('image/png'), notes, texts: (room?.inst.notes ?? []).map((n) => n.text) }
  },
  /** Freeze the scene as a still camera sees it and download it for tools/pathtrace.py */
  async export(o: { id: SceneId; still?: string; p?: number }) {
    const room = engine.rooms.get(o.id) as Room, st = o.still ? room.inst.stills?.[o.still] : undefined, p = st?.p ?? o.p ?? 1, base = room.path.at(p)
    const cam = st ? { ...base, ...st, focus: st.focus ?? Math.hypot(st.pos[0] - st.look[0], st.pos[1] - st.look[1], st.pos[2] - st.look[2]), blur: st.blur ?? 0, exposure: st.exposure ?? base.exposure } : base
    room.stage.exporting = true; engine.view({ room, p, cam }); engine.render()
    const a = document.createElement('a'); a.href = URL.createObjectURL(await exportScene(engine, undefined, undefined, [[o.id, 1]])); a.download = 'scene.bin'; a.click()
  },
  /** One frame of a scroll strip for the path tracer: the scene as a file, plus what the path tracer does not draw (labels, flames) as a see-through picture and how bright the live frame is */
  async exportStrip(o: { strip: string; p: number; order: string[]; w: number; h: number; scene?: boolean; alone?: 'a' | 'b'; from?: number }) {
    const f = api.frame({ ...o, quality: 1 }), own = o.from !== undefined && engine.rooms.get(o.strip); if (own) { engine.view({ room: own, p: o.p, cam: own.path.at(o.from!) }); engine.render(0.016) } // `from`: seen from where the camera stands at another moment
    engine.rooms.forEach((r) => { r.stage.exporting = true; r.stage.update(r.p) })
    const small = new OffscreenCanvas(64, 64), x = small.getContext('2d', { willReadFrequently: true })!; x.drawImage(canvas, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; let live = 0; for (let i = 0; i < d.length; i += 4) live += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255 / 4096
    const dust = dustOf(o.strip, o.p), places = placesOf(o.strip, o.p, o.alone); if (dust) places.push(['site', dust]); if (o.scene !== false) save(await exportScene(engine, sent, kept, places, dust, curve(AGED[o.strip], o.p) ?? 0, floors.get(o.strip) ?? 0), 'scene.bin')
    return { places, live, notes: f.notes, texts: f.texts, overlay: api.overlay(o.w, o.h), exposure: engine.shot!.exposure, focus: engine.shot!.focus, blur: engine.shot!.blur }
  },
  /** How the moment `p` relates to pairs of other moments of the strip (see motion.ts): one table per pair, in one file. `live` adds a quick picture of the moment. Returns the cameras. */
  motion(o: { strip: string; p: number; pairs: [number, number][]; order: string[]; w: number; h: number; skip: string[]; live?: boolean; glass?: boolean }) {
    const go = (p: number) => { showStrip(engine, o.strip, p, o.order); engine.rooms.forEach((r) => { r.stage.exporting = !o.live; r.stage.update(r.p) }); return { view: engine.camera.matrixWorldInverse.toArray(), proj: engine.camera.projectionMatrix.toArray() } }
    const at = new Map([...new Set(o.pairs.flat())].map((p) => { const cam = go(p); return [p, { cam, shot: snapshot(engine) }] })), now = go(o.p), out = o.pairs.map(([a, b]) => motion(engine, at.get(a)!.shot, at.get(b)!.shot, o.w, o.h, o.skip, o.glass))
    if (o.live) {
      const hid: THREE.Object3D[] = []; engine.scene.traverseVisible((q) => { if (q.userData.overlay) hid.push(q) }); hid.forEach((q) => (q.visible = false)); engine.render(0.016); hid.forEach((q) => (q.visible = true))
      const c = new OffscreenCanvas(o.w, o.h), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(canvas, 0, 0, o.w, o.h); out.push(new Blob([x.getImageData(0, 0, o.w, o.h).data]))
    }
    save(new Blob(out), 'motion.bin'); return { floor: floors.get(o.strip) ?? null, now, cams: o.pairs.map((q) => q.map((p) => at.get(p)!.cam)) }
  },
  /** Only the drawn-on things, cut off where the scene hides them */
  overlay(w: number, h: number): string | null {
    const r = engine.renderer, on: THREE.Object3D[] = [], off: THREE.Object3D[] = [], was = new Map<THREE.Material, boolean>()
    engine.scene.traverseVisible((o) => { const m = o as THREE.Mesh; if (!m.isMesh && !(o as THREE.Points).isPoints) return; if (o.userData.overlay && !o.userData.wash) on.push(o); else if (o.name === 'sky') off.push(o); else for (const q of [m.material].flat()) if (!was.has(q)) { if (q.transparent) off.push(o); else { was.set(q, q.colorWrite); q.colorWrite = false } } })
    if (!on.length) { was.forEach((v, m) => (m.colorWrite = v)); return null }
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, colorSpace: THREE.SRGBColorSpace }), a = r.getClearAlpha(); off.forEach((o) => (o.visible = false)); r.setClearAlpha(0); r.setRenderTarget(rt); r.clear(); r.render(engine.scene, engine.camera)
    const px = new Uint8Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, px); r.setRenderTarget(null); r.setClearAlpha(a); rt.dispose(); off.forEach((o) => (o.visible = true)); was.forEach((v, m) => (m.colorWrite = v))
    let any = false; const out = new ImageData(w, h)
    for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const f = ((h - 1 - y) * w + q) * 4, t = (y * w + q) * 4, al = px[f + 3]; if (!al) continue; any = true; const k = (al / 255) ** (-1 / 2.2); for (let c = 0; c < 3; c++) out.data[t + c] = px[f + c] * k; out.data[t + 3] = al }
    if (!any) return null
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.putImageData(out, 0, 0); return c.toDataURL('image/png')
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
