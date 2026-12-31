import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { AROUND, type RoomId, type Spot } from '../content/finishes.ts'
import { drag, hold, reachOf, spotAt, turnOf } from './around.ts'
import { picturesOf } from './finishes.ts'

const near = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`), RAD = Math.PI / 180
const part: Spot = { pos: [0, 1.5, 3], look: [0, 1.5, 0], fov: 60, left: 80, right: 60 }, whole: Spot = { ...part, look: [0, 1.2, 0], left: 226, right: 134 }

test('every room to look around in has all its wide pictures', () => {
  const { around = {} } = JSON.parse(readFileSync('src/content/render-manifest.json', 'utf8'))
  for (const [room, m] of Object.entries<{ widths: number[]; w: number; h: number }>(around)) {
    const spot = AROUND[room as RoomId]!; assert.ok(spot, room); near(m.w / m.h, ((spot.left + spot.right) * RAD) / (2 * Math.tan((spot.fov / 2) * RAD)), 0.03)
    for (const n of picturesOf(room as RoomId)) for (const w of m.widths) assert.ok(existsSync(`public/renders/finishes/${room}-around/${n}-${w}.webp`), `${room}: ${n} is missing at ${w}`)
  }
})
test('the middle of the window shows what the visitor looks at, and the window never reaches past the top or bottom of the picture', () => {
  const t = turnOf(part), reach = reachOf(t, 4 / 3); near(reach, Math.tan(30 * RAD) * (4 / 3)); const [u, v] = spotAt(t, 0, reach, 0, 0); near(u, 80 / 140); near(v, 0.5)
  for (const s of [part, whole]) for (const x of [-1, 0, 1]) for (const y of [-1, 1]) { const [, v] = spotAt(turnOf(s), 0, reach, x, y); assert.ok(v >= -1e-9 && v <= 1 + 1e-9, `${v}`) }
})
test('what is straight in the room is straight on the screen', () => {
  // A level edge on the wall ahead, 1 m above the eye and 3 m away: at every place along it the cylinder holds the slope 1 / distance
  const t = turnOf(part), reach = reachOf(t, 4 / 3); for (const x of [-0.9, -0.3, 0.5, 1]) { const [, v] = spotAt(t, 0, reach, x, 1 / 3 / Math.tan(30 * RAD)), slope = t.high - v * (t.high - t.low); near(slope, 1 / Math.hypot(3, 3 * x * reach)) }
})
test('the room stays under the finger, stops at the end of a picture, and goes round in a full turn', () => {
  const t = turnOf(part), reach = reachOf(t, 4 / 3), yaw = drag(0.1, -0.5, 0.4, reach); near(spotAt(t, yaw, reach, 0.4, 0)[0], spotAt(t, 0.1, reach, -0.5, 0)[0]); assert.ok(yaw < 0.1)
  near(spotAt(t, hold(t, -9, reach), reach, -1, 0)[0], 0); near(spotAt(t, hold(t, 9, reach), reach, 1, 0)[0], 1); near(hold(t, 0.2, reach), 0.2)
  const w = turnOf(whole); near(hold(w, 9, reach), 9); near(spotAt(w, 0.3 + 2 * Math.PI, reach, 0.2, 0)[0], spotAt(w, 0.3, reach, 0.2, 0)[0]); const [u] = spotAt(w, -5, reach, 0, 0); assert.ok(u >= 0 && u < 1)
})
