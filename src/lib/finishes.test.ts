import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { FINISHES } from '../content/finishes.ts'
import { cleanPicks, describePicks, partsOf, picksIn, picturesOf, readPicks, ROOMS, stackOf, starting, tellPicks, withoutPicks, withPicks, writePicks } from './finishes.ts'

test('names in the list are safe in an address and in a file name, and used once', () => {
  for (const r of ROOMS) { const parts = partsOf(r); assert.equal(new Set(parts.map((p) => p.id)).size, parts.length); for (const p of parts) { assert.ok(p.options.length > 1); assert.equal(new Set(p.options.map((o) => o.id)).size, p.options.length); for (const id of [p.id, ...p.options.map((o) => o.id)]) assert.match(id, /^[a-z]+$/) } }
})
test('every material on the list has its pictures', () => {
  const rooms = JSON.parse(readFileSync('src/content/render-manifest.json', 'utf8')).rooms ?? {}
  for (const r of ROOMS) for (const p of partsOf(r)) for (const o of p.options) assert.ok(rooms[r]?.samples[`${p.id}-${o.id}`], `${r}: no swatch for ${p.id} ${o.id}`)
  for (const r of Object.keys(rooms) as (keyof typeof FINISHES)[]) for (const n of picturesOf(r)) {
    for (const w of rooms[r].widths) assert.ok(existsSync(`public/renders/finishes/${r}/${n}-${w}.webp`), `${r}: ${n} is missing at ${w}`)
  }
})
test('every surface on the list has its words for the photographic detail', () => {
  const { rooms } = JSON.parse(readFileSync('tools/finishes.json', 'utf8'))
  for (const r of ROOMS) {
    const { room, of = {}, ...words } = rooms[r]; assert.ok(room.includes('…'), r); for (const id of Object.entries<string>(of).flat()) assert.ok(partsOf(r).some((q) => q.id === id), `${r}: there is no part ${id}`)
    for (const [id, list] of Object.entries<Record<string, string>>(words)) { const p = partsOf(r).find((q) => q.id === id); assert.ok(p, `${r}: there is no part ${id}`); for (const o of p.options) assert.ok(list[o.id] || o.bare && ['screen', 'shower'].includes(id), `${r}: tools/finishes.json says nothing about ${id}.${o.id}`) }
  }
})
test('picks survive the address, next to a price and in either order', () => {
  const picks = { ...starting('kitchen'), cabinets: 'navy', floor: 'walnut' }
  assert.deepEqual(readPicks('kitchen', writePicks(picks)), picks)
  const q = withPicks('service=kitchen&size=120', { kitchen: picks }, 'kitchen'); assert.deepEqual(picksIn(q), { picked: { kitchen: picks }, last: 'kitchen' }); assert.equal(withoutPicks(q), 'service=kitchen&size=120')
  assert.equal(withPicks('a=1', {}), 'a=1'); assert.deepEqual(picksIn('service=kitchen'), { picked: {}, last: undefined })
})
test('what is not on the list is dropped', () => {
  assert.deepEqual(readPicks('kitchen', 'cabinets.pink_floor.walnut_roof.tin_floor'), { floor: 'walnut' })
  for (const bad of ['', 'cabinets.pink', 'cabinets', '__proto__.white', 'constructor.name', '<b>.1']) assert.equal(readPicks('kitchen', bad), undefined, bad)
  for (const bad of [null, 7, 'cabinets', [], {}, { cabinets: ['navy'] }, { cabinets: 1 }]) assert.equal(cleanPicks('kitchen', bad), undefined)
  assert.deepEqual(picksIn('kitchen=cabinets.pink&garage=floor.gold&__proto__=a.b').picked, {})
})
test('the picks can be read out', () => {
  assert.deepEqual(describePicks('kitchen', { cabinets: 'green', countertop: 'dark' }), ['Cabinets: Deep green', 'Countertop: Dark stone look']); assert.equal(tellPicks('kitchen', { cabinets: 'green' }), 'deep green cabinets')
})
test('a room is put together from the pictures its picks need', () => {
  assert.deepEqual(stackOf('kitchen', { ...starting('kitchen'), cabinets: 'navy' }), ['base', 'floor-oak', 'backsplash-zellige', 'countertop-veined', 'cabinets-navy'])
  const go = (picks: Record<string, string>) => stackOf('bathroom', { ...starting('bathroom'), ...picks })
  assert.deepEqual(go({}), ['room', 'trim-gold', 'screen-slats', 'shower-panel-gold', 'vanity-standing-oak-gold', 'tub-slipper-gold'])
  // What the bare room shows by itself has no layer, metal changes on everything that has some, and the light changes every picture
  assert.deepEqual(go({ screen: 'tile', shower: 'open', trim: 'chrome', floor: 'hex', light: 'ceiling' }), ['room', 'floor-hex', 'vanity-standing-oak-chrome', 'tub-slipper-chrome'].map((n) => n + '-dim'))
  const all = new Set(picturesOf('bathroom')); for (const p of partsOf('bathroom')) for (const o of p.options) for (const n of go({ [p.id]: o.id })) assert.ok(all.has(n), n); for (const n of go({ walls: 'charcoal', vanity: 'floating', wood: 'walnut', trim: 'black', light: 'ceiling' })) assert.ok(all.has(n), n)
})
