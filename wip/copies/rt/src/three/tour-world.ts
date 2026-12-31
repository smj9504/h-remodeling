import { Color } from 'three'
import { CameraPath, type CamState } from './engine/camera-path'
import type { Engine, Room } from './engine/engine'
import { SCENES } from './scenes/index'
import { HOUSE, placeOf } from './scenes/house-plan'
import type { SceneId, SunState } from './engine/types'
import { lerp, seg, smooth } from './engine/stage'

/**
 * The whole house as one world: which scenes a strip needs, what state each one is in, and where the camera is.
 * Used by the live view and by the tool that renders the frame strips, so both show exactly the same thing.
 * Strips: "exterior" (opening), a chapter id, or "from-to" (the move between two of them).
 */
const parse = (strip: string) => { const [a, b] = strip.split('-') as [SceneId, SceneId?]; return { a, b } }

/** From here on the opening looks into the house: the first gable panel lifts off. */
export const GABLE_OPENS = 0.54

/**
 * Interiors are drawn alone; the deck needs the house and the kitchen behind it; the opening and the moves need everything they pass.
 * `order` lists the scenes of the walk. The live view passes none, so its opening stays one scene and is only complete up to GABLE_OPENS.
 */
export function scenesFor(strip: string, order: string[]): SceneId[] {
  const { a, b } = parse(strip)
  if (b || a === 'exterior') return [...new Set<SceneId>(['exterior', ...(order.filter((c) => c !== 'exterior') as SceneId[])])]
  if (a === 'decking') return ['decking', 'exterior', 'kitchen']
  return [a]
}

export async function loadScene(engine: Engine, id: SceneId, gi?: ArrayBuffer | null): Promise<Room> {
  const def = await SCENES[id](), room = engine.add(def, { origin: placeOf(id) })
  engine.prepare(room, { data: gi }); return room
}

const world = (c: CamState, r: Room): CamState => ({ ...c, pos: [c.pos[0] + r.origin.x, c.pos[1] + r.origin.y, c.pos[2] + r.origin.z], look: [c.look[0] + r.origin.x, c.look[1] + r.origin.y, c.look[2] + r.origin.z] })

/** Out through the open gable, across the section of the house, and into the next space. */
function linkPath(engine: Engine, A: Room, B: Room): CameraPath {
  const a = world(engine.standpoint(A, 1), A), b = world(engine.standpoint(B, 0), B), ex = 1.05
  const out = (r: Room, near: CamState) => (r.def.room ? { pos: [HOUSE.x[1] + 2.2, r.origin.y + 1.45, r.origin.z + (near.pos[2] - r.origin.z) * 0.4] as [number, number, number], look: [r.origin.x, r.origin.y + 1.2, r.origin.z] as [number, number, number] } : null)
  const oa = out(A, a), ob = out(B, b), key = (p: number, c: CamState) => ({ p, ...c })
  const midY = (a.pos[1] + b.pos[1]) / 2 + 0.6, midZ = -2.2
  const yard = !B.def.room ? { pos: [13, b.pos[1] + 1.4, -9] as [number, number, number], look: [3, -0.5, -5.5] as [number, number, number] } : null
  return new CameraPath([
    key(0, a), ...(oa ? [{ p: 0.26, ...oa, fov: 46, blur: 0, exposure: (a.exposure + ex) / 2 }] : []),
    { p: 0.5, pos: [15.5, midY, midZ], look: [3.4, midY - 0.4, midZ + 0.2], fov: 40, blur: 0, exposure: ex + 0.1 },
    ...(ob ? [{ p: 0.74, ...ob, fov: 46, blur: 0, exposure: (b.exposure + ex) / 2 }] : yard ? [{ p: 0.76, ...yard, fov: 46, blur: 0, exposure: ex }] : []), key(1, b),
  ])
}

const mix = (a: SunState, b: SunState, t: number): SunState => {
  const n = (k: 'day' | 'dusk' | 'cloud' | 'intensity', d: number) => lerp(a[k] ?? d, b[k] ?? d, t), day = n('day', 1), light = (s: SunState) => new Color(s.color ?? ((s.day ?? 1) > 0.6 ? '#fff1dc' : '#ffcf9a'))
  return { dir: a.dir.map((v, i) => lerp(v, b.dir[i], t)) as SunState['dir'], day, dusk: n('dusk', 0), cloud: n('cloud', 0.5), intensity: n('intensity', 13), color: `#${light(a).lerp(light(b), t).getHexString()}` }
}

/**
 * Set every loaded scene for a strip at progress p and point the camera. Scenes earlier in the walk are finished, later ones untouched.
 * `alone`: seen from a move's camera, but only the room it leaves ("a") or enters ("b"), with the sun and the garden of its own chapter. The film tool fades between the two.
 */
export function showStrip(engine: Engine, strip: string, p: number, order: string[], parallax?: [number, number], alone?: 'a' | 'b') {
  const { a, b } = parse(strip)
  // A move starts and ends on exactly the picture its neighbours show
  if (b && p <= 0) return showStrip(engine, a, 1, order, parallax)
  if (b && p >= 1) return showStrip(engine, b, 0, order, parallax)
  const need = new Set<string>(scenesFor(strip, order)), at = order.indexOf(b ?? a)
  for (const [id, r] of engine.rooms) {
    const on = need.has(id) && !(a === 'exterior' && !b && p < GABLE_OPENS && r.def.room); r.stage.group.visible = on; if (r.gi) r.gi.grid.visible = on; if (!on) continue
    if (id === 'exterior') { if (a !== 'exterior' || b) engine.progress(r, a === 'decking' && !b ? 0 : 1); continue }
    if (id !== a && id !== b) engine.progress(r, order.indexOf(id) < at ? 1 : 0)
  }
  const A = engine.rooms.get(a)!, B = b && engine.rooms.get(b)
  // The opening and the moves look into rooms from the daylight outside; each one keeps the exposure of its own chapter
  const lift = (cam: CamState, k = 1) => (r: Room) => (r.def.room ? lerp(1, Math.min(3.2, Math.max(1, r.path.at(r.p).exposure / cam.exposure)), k) : 1)
  const rooms = [...engine.rooms.values()].filter((r) => r.def.room && r.stage.group.visible)
  if (!B) { engine.view(a === 'exterior' ? { room: A, p, parallax, lamps: rooms.map((r) => [r, 1]), gain: lift(A.path.at(p)) } : { room: A, p, parallax }); return }
  engine.progress(A, 1); engine.progress(B, 0)
  // The deck chapter shows only the kitchen behind its windows. Once the open gable is out of view, so does the way to it, or the lights below would go out on arrival
  if (b === 'decking' && p > 0.85) for (const r of engine.rooms.values()) if (r.def.room && r.def.id !== 'kitchen') { r.stage.group.visible = false; if (r.gi) r.gi.grid.visible = false }
  if (alone) {
    const r = alone === 'a' ? A : B, c = linkPath(engine, A, B).at(p), own = (v: number[]) => [v[0] - r.origin.x, v[1] - r.origin.y, v[2] - r.origin.z] as [number, number, number]
    for (const q of engine.rooms.values()) { q.stage.group.visible = q === r; if (q.gi) q.gi.grid.visible = q === r }
    engine.view({ room: r, p: alone === 'a' ? 1 : 0, cam: { ...c, pos: own(c.pos), look: own(c.look) } }); return
  }
  // Light the space the camera is closest to; the sun travels from where one chapter has it to where the next one does
  const first = p < 0.5, worldCam = linkPath(engine, A, B).at(p), out = 1 - smooth(seg(p, 0.25, 0.5)), lamps = (first ? (a === 'exterior' ? rooms : [A]) : [B]).map((r): [Room, number] => [r, first ? (r === B ? 1 : out) : a === 'exterior' ? 1 : smooth(seg(p, 0.5, 0.75))])
  engine.view({ room: first ? A : B, p: first ? 1 : 0, worldCam, lamps, gain: lift(worldCam, B.def.room ? 1 : 1 - smooth(p)), sun: mix(A.inst.sun(1), B.inst.sun(0), smooth(p)) })
}
