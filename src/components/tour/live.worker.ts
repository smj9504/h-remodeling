import { Engine, QUALITY } from '../../three/engine/engine'
import { loadScene, scenesFor, showStrip } from '../../three/tour-world'
import type { SceneId } from '../../three/engine/types'
import type { FromWorker, ToWorker } from './live'

/** Builds and draws the scenes off the main thread. Only as many scenes as needed stay in memory. */
const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m)
let engine: Engine | null = null, wanted: string[] = [], loading = false, next: Extract<ToWorker, { type: 'show' }> | null = null, drawing = false
let size = { w: 1, h: 1, dpr: 1 }, slow = 0, scale = 1
const order: string[] = []

const usable = () => wanted.filter((s) => scenesFor(s, order).every((id) => engine!.rooms.has(id)))
/** Moves between rooms stay on the pre-rendered frames: they would need the whole house in memory. */
const live = (s: string) => !s.includes('-')

async function load() {
  if (loading || !engine) return
  loading = true
  try {
    for (;;) {
      const strips = wanted.filter(live).slice(0, 2), need = [...new Set(strips.flatMap((s) => scenesFor(s, order)))]
      for (const id of [...engine.rooms.keys()]) if (!need.includes(id as SceneId)) engine.remove(id)
      const id = need.find((q) => !engine!.rooms.has(q)); if (!id) break
      const file = await fetch(`/gi/${id}.bin`).then((r) => (r.ok ? r.arrayBuffer() : null), () => null)
      const room = await loadScene(engine, id, file); room.stage.group.visible = false
      await engine.renderer.compileAsync(engine.scene, engine.camera)
      post({ type: 'ready', strips: usable() })
    }
    post({ type: 'ready', strips: usable() })
  } catch (e) { post({ type: 'quit', why: String(e) }) } finally { loading = false }
}

function draw() {
  drawing = false
  const s = next; if (!s || !engine || !usable().includes(s.strip)) return
  const t = performance.now(), gl = engine.renderer.getContext()
  showStrip(engine, s.strip, s.p, order, [s.px, s.py]); engine.render(); gl.finish()
  const ms = performance.now() - t
  // Step the resolution down while it is slow; if that does not help, hand back to the frames
  slow = ms > 26 ? slow + 1 : Math.max(0, slow - 0.25)
  if (slow > 14) { slow = 0; if (scale > 0.6) { scale -= 0.2; engine.resize(size.w, size.h, size.dpr * scale) } else { post({ type: 'quit', why: 'slow' }); return } }
  post({ type: 'shown', strip: s.strip })
}

self.onmessage = ({ data: m }: MessageEvent<ToWorker>) => {
  try {
    if (m.type === 'init') { size = m; engine = new Engine(m.canvas, { ...QUALITY.high, texture: 0.5, shadow: 2048, aoHalf: true, dpr: 2 }); engine.resize(m.w, m.h, m.dpr); (m.canvas as unknown as EventTarget).addEventListener('webglcontextlost', () => post({ type: 'quit', why: 'context lost' })) }
    if (m.type === 'size') { size = m; engine?.resize(m.w, m.h, m.dpr * scale) }
    if (m.type === 'want') { wanted = m.strips; void load() }
    if (m.type === 'show') { next = m; if (!drawing) { drawing = true; setTimeout(draw, 0) } }
  } catch (e) { post({ type: 'quit', why: String(e) }) }
}
