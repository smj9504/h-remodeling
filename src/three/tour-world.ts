import { CameraPath, type CamState } from './engine/camera-path'
import type { Engine, Room } from './engine/engine'
import { SCENES } from './scenes/index'
import { HOUSE, placeOf } from './scenes/house-plan'
import type { SceneId } from './engine/types'

/**
 * The whole house as one world: which scenes a strip needs, what state each one is in, and where the camera is.
 * Used by the live view and by the tool that renders the frame strips, so both show exactly the same thing.
 * Strips: "exterior" (opening), a chapter id, or "from-to" (the move between two of them).
 */
const parse = (strip: string) => { const [a, b] = strip.split('-') as [SceneId, SceneId?]; return { a, b } }

/** Interiors are drawn alone; the deck needs the house and the kitchen behind it; moves need everything they pass. */
export function scenesFor(strip: string, order: string[]): SceneId[] {
  const { a, b } = parse(strip)
  if (b) return [...new Set<SceneId>(['exterior', ...(order.filter((c) => c !== 'exterior') as SceneId[])])]
  if (a === 'decking') return ['decking', 'exterior', 'kitchen']
  return [a]
}

export async function loadScene(engine: Engine, id: SceneId, gi?: ArrayBuffer | null): Promise<Room> {
  const def = await SCENES[id](), room = engine.add(def, { origin: placeOf(id) })
  engine.prepare(room, { data: gi }); return room
}

const world = (c: CamState, r: Room): CamState => ({ ...c, pos: [c.pos[0] + r.origin.x, c.pos[1] + r.origin.y, c.pos[2] + r.origin.z], look: [c.look[0] + r.origin.x, c.look[1] + r.origin.y, c.look[2] + r.origin.z] })

/** Out through the open gable, across the section of the house, and into the next space. */
function linkPath(A: Room, B: Room): CameraPath {
  const a = world(A.path.at(1), A), b = world(B.path.at(0), B), ex = 1.05
  const out = (r: Room, near: CamState) => (r.def.room ? { pos: [HOUSE.x[1] + 2.2, r.origin.y + 1.45, r.origin.z + (near.pos[2] - r.origin.z) * 0.4] as [number, number, number], look: [r.origin.x, r.origin.y + 1.2, r.origin.z] as [number, number, number] } : null)
  const oa = out(A, a), ob = out(B, b), key = (p: number, c: CamState) => ({ p, pos: c.pos, look: c.look, fov: c.fov, blur: 0, exposure: c.exposure })
  const midY = (a.pos[1] + b.pos[1]) / 2 + 0.6, midZ = -2.2
  const yard = !B.def.room ? { pos: [13, b.pos[1] + 1.4, -9] as [number, number, number], look: [3, -0.5, -5.5] as [number, number, number] } : null
  return new CameraPath([
    key(0, a), ...(oa ? [{ p: 0.26, ...oa, fov: 46, blur: 0, exposure: (a.exposure + ex) / 2 }] : []),
    { p: 0.5, pos: [15.5, midY, midZ], look: [3.4, midY - 0.4, midZ + 0.2], fov: 40, blur: 0, exposure: ex + 0.25 },
    ...(ob ? [{ p: 0.74, ...ob, fov: 46, blur: 0, exposure: (b.exposure + ex) / 2 }] : yard ? [{ p: 0.76, ...yard, fov: 46, blur: 0, exposure: ex }] : []), key(1, b),
  ])
}

/** Set every loaded scene for a strip at progress p and point the camera. Scenes earlier in the walk are finished, later ones untouched. */
export function showStrip(engine: Engine, strip: string, p: number, order: string[], parallax?: [number, number]) {
  const { a, b } = parse(strip), need = new Set<string>(scenesFor(strip, order)), at = order.indexOf(b ?? a)
  for (const [id, r] of engine.rooms) {
    const on = need.has(id); r.stage.group.visible = on; if (r.gi) r.gi.grid.visible = on; if (!on) continue
    if (id === 'exterior') { if (a !== 'exterior' || b) engine.progress(r, a === 'decking' && !b ? 0 : 1); continue }
    if (id !== a && id !== b) engine.progress(r, order.indexOf(id) < at ? 1 : 0)
  }
  const A = engine.rooms.get(a)!, B = b && engine.rooms.get(b)
  if (!B) { engine.view({ room: A, p, parallax }); return }
  engine.progress(A, 1); engine.progress(B, 0)
  // Light the space the camera is closest to
  const first = p < 0.5
  engine.view({ room: first ? A : B, p: first ? 1 : 0, worldCam: linkPath(A, B).at(p), sun: engine.rooms.get('exterior')!.inst.sun(1) })
}
