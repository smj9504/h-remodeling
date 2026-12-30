import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CHAPTERS } from '../content/site.ts'
import { asked, asPicked, fromSelection, opening, pickStyle, readSaved, resume, selected, stylesOf, type Saved } from './choice.ts'
import { estimate, fromQuery, toQuery } from './estimate.ts'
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

test('an unticked picture option stays unticked, and a link repeats it', () => {
  const lounge = opening('basement'), off = { ...lounge, extras: { bar: 0 } }
  assert.deepEqual(selected(lounge).extras, { bar: 1 }); assert.deepEqual(selected(off).extras, {}); assert.deepEqual(selected(fromSelection(selected(off))).extras, {})
})

test('somebody opening a link can still switch pictures and get the size and layout of the new one', () => {
  const [first, , other] = stylesOf('decking'), link = fromSelection(selected(opening('decking'))); assert.deepEqual(link.own, {})
  assert.deepEqual(selected(pickStyle(link, other)), selected(pickStyle(opening('decking'), other))); assert.notEqual(first.layout, other.layout)
})

test('the niche of a picked room and the niche in the price are the same one', () => {
  const [stone, classic] = stylesOf('bathroom').map((s) => pickStyle(opening('bathroom'), s)), niche = (c: Parameters<typeof selected>[0]) => selected(c).extras.niche
  assert.equal(niche(stone), undefined); assert.equal(niche(asPicked(stone, { niche: 'none' })), 0); assert.equal(niche(classic), 1); assert.equal(niche(asPicked(classic, { niche: 'none' })), undefined)
  assert.equal(niche(asPicked({ ...classic, extras: { niche: 0 } }, { niche: 'with' })), 1); assert.deepEqual(asPicked(classic, { walls: 'charcoal' }), classic); assert.deepEqual(asPicked(classic), classic)
  assert.deepEqual(asked(stone), {}); assert.deepEqual(asked({ ...stone, extras: { niche: 0 } }), { bathroom: { niche: 'none' } }); assert.deepEqual(asked({ ...stone, extras: { niche: 1, heated: 1 } }), { bathroom: { niche: 'with' } }); assert.deepEqual(asked(opening('basement')), {})
  const left = selected({ ...stone, extras: { niche: 0 } }); assert.deepEqual(selected(fromSelection(left)), left)
})

test('answers come back for the address they were given under, and only then', () => {
  const now = opening('basement'), mine = { ...opening('kitchen'), tier: 'good' as const, untouched: false }, saved: Saved = { query: 'service=kitchen', now: 'kitchen', all: { kitchen: mine } }
  const at = (q: string, c = now, v: Saved | null = saved) => resume(q, fromQuery(new URLSearchParams(q)), c, v)
  assert.equal(at('service=kitchen'), mine); assert.equal(at('service=decking').untouched, true); assert.equal(at('service=decking').service, 'decking')
  assert.equal(at(''), mine); assert.equal(at('', now, null), now); assert.equal(at('', { ...now, untouched: false }).service, 'basement'); assert.equal(at('service=kitchen', mine, null), mine)
  const link = toQuery(selected(opening('epoxy'))); assert.equal(at(link).service, 'epoxy'); assert.ok(!at(link).untouched)
  const changed = { ...at(link), tier: 'good' as const }; assert.equal(at(link, now, { query: '', now: 'kitchen', all: { ...saved.all, epoxy: changed } }), changed)
  assert.deepEqual(readSaved(JSON.stringify(saved)), saved); for (const bad of [null, '', '{}', '[]', '{"query":"","now":"pool","all":{}}', '{"query":"","now":"kitchen","all":{"kitchen":{"service":"pool"}}}']) assert.equal(readSaved(bad), null)
})
