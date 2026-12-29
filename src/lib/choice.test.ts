import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CHAPTERS } from '../content/site.ts'
import { fromSelection, opening, pickStyle, selected, stylesOf } from './choice.ts'
import { estimate } from './estimate.ts'
import { PRICING } from './pricing.ts'

test('every picture names the layout it shows, and has a price of its own whatever was clicked before it', () => {
  for (const { id } of CHAPTERS) for (const s of stylesOf(id)) {
    assert.ok(PRICING[id].layouts.some((l) => l.id === s.layout), `${id}.${s.id} has no layout`)
    const fresh = selected(pickStyle(opening(id), s))
    for (const other of stylesOf(id)) assert.deepEqual(selected(pickStyle(pickStyle(opening(id), other), s)), fresh, `${id}.${s.id} after ${other.id}`)
    assert.deepEqual(Object.keys(fresh.extras).sort(), Object.keys(s.extras ?? {}).sort(), `${id}.${s.id} asks for an option that does not exist`)
  }
})

test("the visitor's own answers survive another picture and a look at another finish level", () => {
  const [, classic, navy] = stylesOf('kitchen'), mine = { ...pickStyle(opening('kitchen'), classic), extras: { appliances: 1, gas: 1 }, own: { layout: 'u', size: 250 } }
  const after = selected(pickStyle(mine, navy)); assert.deepEqual([after.layout, after.size, after.extras], ['u', 250, { gas: 1, appliances: 1 }])
  const high = { ...mine, tier: 'best' as const }; assert.deepEqual(selected(high).extras, { gas: 1 }); assert.deepEqual(selected({ ...high, tier: 'better' }).extras, { gas: 1, appliances: 1 })
  const s = selected(mine); assert.deepEqual(selected(fromSelection(s)), s)
  assert.ok(estimate(s).low > 0)
})
