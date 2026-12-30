import assert from 'node:assert/strict'
import { test } from 'node:test'
import { available, defaults, describe, estimate, fromQuery, included, normalize, toQuery, usd, type Selection } from './estimate.ts'
import { PRICING, type ServiceId, type TierId } from './pricing.ts'

const IDS = Object.keys(PRICING) as ServiceId[]
const pick = (service: ServiceId, tier: TierId, size: number, layout?: string, extras = {}): Selection => ({ ...defaults(service), tier, size, ...(layout ? { layout } : {}), extras })
const near = (a: readonly number[], b: number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1, `${a} vs ${b}`))

test('matches the worked examples from the price research', () => {
  near(estimate(pick('basement', 'better', 600, 'open')).exact, [46400, 65600])
  near(estimate(pick('basement', 'good', 1000, 'suite')).exact, [78000, 114000])
  near(estimate(pick('bathroom', 'good', 35, 'hall')).exact, [18425, 26525])
  near(estimate(pick('bathroom', 'better', 25, 'powder')).exact, [16625, 24675])
  near(estimate(pick('kitchen', 'better', 80, 'l')).exact, [46000, 68200])
  near(estimate(pick('decking', 'better', 240, 'raised')).exact, [26060.8, 38144])
  near(estimate(pick('sanding', 'good', 500)).exact, [1725, 2500])
  near(estimate(pick('powerwash', 'good', 2250, 'two')).exact, [397.5, 591.25])
  near(estimate(pick('epoxy', 'better', 450)).exact, [3465, 4990])
})

test('low is below high, and a better finish or a bigger space never costs less', () => {
  for (const id of IDS) {
    const m = PRICING[id]
    for (const layout of m.layouts.length ? m.layouts.map((l) => l.id) : [undefined]) for (let size = m.size.min; size <= m.size.max; size += m.size.step) {
      let last = [0, 0]
      for (const t of m.tiers) {
        const e = estimate(pick(id, t.id, size, layout)), up = estimate(pick(id, t.id, Math.min(m.size.max, size + m.size.step), layout))
        assert.ok(e.low > 0 && e.low < e.high, `${id} ${t.id} ${layout} ${size}: ${e.low}-${e.high}`)
        assert.ok(e.exact[0] > last[0] && e.exact[1] > last[1], `${id} ${layout} ${size}: ${t.id} is not above the tier before it`)
        assert.ok(up.exact[0] >= e.exact[0] && up.exact[1] >= e.exact[1]); assert.equal(e.low % m.round, 0); last = [...e.exact]
      }
    }
  }
})

test('extras: flat, per square foot, counted and multiplier', () => {
  const base = estimate(pick('decking', 'good', 300, 'ground')).exact
  near(estimate(pick('decking', 'good', 300, 'ground', { remove: 1 })).exact, [base[0] + 2000, base[1] + 5000])
  near(estimate(pick('decking', 'good', 300, 'ground', { cedar: 1 })).exact, [base[0] + 2400, base[1] + 4500])
  const c = estimate(pick('decking', 'better', 300, 'ground')).exact
  near(estimate(pick('decking', 'better', 300, 'ground', { cable: 40 })).exact, [c[0] + 3200, c[1] + 4800])
  const w = estimate(pick('powerwash', 'good', 2000, 'two')).exact
  near(estimate(pick('powerwash', 'good', 2000, 'two', { heavy: 1 })).exact, [w[0] * 1.35, w[1] * 1.35])
})

test('choices that do not apply are dropped, not charged', () => {
  const open = pick('kitchen', 'best', 200, 'open', { island: 1, appliances: 1, gas: 1 })
  assert.deepEqual(normalize(open).extras, { gas: 1 })
  assert.deepEqual(estimate(open).exact, estimate({ ...open, extras: { gas: 1 } }).exact)
  for (const id of IDS) for (const x of PRICING[id].extras) assert.ok(PRICING[id].tiers.some((t) => [undefined, ...PRICING[id].layouts.map((l) => l.id)].some((l) => available(x, { tier: t.id, layout: l }))), `${id}.${x.id} can never be chosen`)
})

test('a shared link restores the same estimate, and bad links are safe', () => {
  const s = normalize({ ...pick('bathroom', 'better', 95, 'primary', { heated: 1, plumbing: 3 }), style: 'woodland' })
  assert.deepEqual(fromQuery(new URLSearchParams(toQuery(s))), s)
  assert.equal(fromQuery(new URLSearchParams('service=pool')), null)
  assert.equal(fromQuery(new URLSearchParams('service=__proto__')), null)
  const odd = fromQuery(new URLSearchParams('service=kitchen&tier=gold&layout=zzz&size=1e9&style=<b>&extras=gas.-4_toString_plumbing.NaN'))!
  assert.deepEqual(odd, { service: 'kitchen', tier: 'better', layout: 'l', size: 350, extras: {} })
  assert.equal(fromQuery(new URLSearchParams('service=epoxy&size='))!.size, 450)
})

test('what a finish level brings along is shown as included and never charged on top', () => {
  const of = (tier: TierId, layout: string) => PRICING.bathroom.extras.filter((x) => included(x, { tier, layout })).map((x) => x.id)
  assert.deepEqual(of('best', 'primary'), ['heated', 'niche', 'glass']); assert.deepEqual(of('best', 'powder'), ['heated']); assert.deepEqual(of('better', 'primary'), [])
  for (const id of IDS) for (const x of PRICING[id].extras) for (const t of x.includedIn ?? []) assert.ok(x.tiers && !x.tiers.includes(t), `${id}.${x.id} is included in ${t} and sold on top of it`)
  assert.deepEqual(estimate(pick('bathroom', 'best', 100, 'primary', { heated: 1 })).exact, estimate(pick('bathroom', 'best', 100, 'primary')).exact)
})

test('the shower niche has its price, and comes off where it is included', () => {
  const at = (tier: TierId, extras: Record<string, number> = {}, layout = 'primary') => estimate(pick('bathroom', tier, 100, layout, extras)).exact, [low, high] = PRICING.bathroom.extras.find((x) => x.id === 'niche')!.price
  const plus = (a: readonly number[], n: number) => [a[0] + low * n, a[1] + high * n]
  assert.deepEqual(at('better', { niche: 1 }), plus(at('better'), 1)); assert.deepEqual(at('better', { niche: 0 }), at('better'))
  assert.deepEqual(at('best', { niche: 0 }), plus(at('best'), -1)); assert.deepEqual(at('best', { niche: 1 }), at('best'))
  assert.deepEqual(at('best', { niche: 0 }, 'powder'), at('best', {}, 'powder')); assert.deepEqual(at('best', { heated: 0 }), at('best')) // only what can be left out
  const s = normalize(pick('bathroom', 'best', 100, 'primary', { niche: 0 })); assert.deepEqual(fromQuery(new URLSearchParams(toQuery(s))), s)
  assert.ok(describe(s).includes('Left out: Shower niche')); assert.deepEqual(estimate(s).lines.at(-1), { label: 'No shower niche', range: [-low, -high] }); assert.equal(usd(-low), `-${usd(low)}`)
})

test('every layout charges for every tier it offers', () => {
  for (const id of IDS) for (const l of PRICING[id].layouts) if (l.add) for (const t of PRICING[id].tiers) assert.ok(l.add[t.id], `${id}.${l.id} has no price for ${t.id}`)
  assert.match(describe(pick('sanding', 'good', 500, undefined, { stairs: 13 })).join('\n'), /Stairs \(13 steps\)/)
})

test('a full basement suite never costs less than its rooms added one by one', () => {
  for (const { id } of PRICING.basement.tiers) for (const size of [400, 1000, 2000]) {
    const suite = estimate(pick('basement', id, size, 'suite')).exact, parts = estimate(pick('basement', id, size, 'bedroom', { fullbath: 1, bar: 1 })).exact
    assert.ok(suite[0] >= parts[0] && suite[1] >= parts[1], `${id} ${size}: ${suite} vs ${parts}`)
  }
})

test('a bath with tub and shower room never costs less than a smaller layout with the tub added', () => {
  for (const { id } of PRICING.bathroom.tiers) for (let size = 20; size <= 180; size += 5) for (const layout of ['walkin', 'hall']) {
    const both = estimate(pick('bathroom', id, size, 'primary')).exact, parts = estimate(pick('bathroom', id, size, layout, { tub: 1 })).exact
    assert.ok(both[0] >= parts[0] && both[1] >= parts[1], `${id} ${size}: ${both} vs ${layout} ${parts}`)
  }
})

test('washing the whole exterior never costs more than its parts', () => {
  const m = PRICING.powerwash
  for (const { id } of m.layouts) for (let size = m.size.min; size <= m.size.max; size += m.size.step) for (const heavy of [0, 1]) for (const part of ['patio', 'deck']) {
    const all = estimate(pick('powerwash', 'best', size, id, { heavy })), parts = estimate(pick('powerwash', 'better', size, id, { heavy, [part]: 1 }))
    assert.ok(all.low <= parts.low && all.high <= parts.high, `${id} ${size} ${part}: ${all.low}-${all.high} vs ${parts.low}-${parts.high}`)
  }
})

test('the quote mail names the picture as the site does, and drops made-up ones', () => {
  assert.match(describe({ ...pick('decking', 'good', 320, 'raised'), style: 'classic' }).join('\n'), /Picture: Pressure-treated/)
  assert.doesNotMatch(describe({ ...pick('decking', 'good', 320, 'raised'), style: 'nosuch' }).join('\n'), /Picture/)
})

test('picked finishes travel with the price, and never change it', () => {
  const plain = pick('kitchen', 'better', 120, 'l'), s = normalize({ ...plain, finishes: { cabinets: 'navy', floor: 'walnut', countertop: 'gold', roof: 'tin' } })
  assert.deepEqual(s.finishes, { cabinets: 'navy', floor: 'walnut' }); assert.deepEqual(fromQuery(new URLSearchParams(toQuery(s))), s); assert.deepEqual(estimate(s).exact, estimate(plain).exact)
  assert.deepEqual(describe(s).slice(-3), ['Finishes picked:', '- Cabinets: Navy', '- Floor: Walnut'])
  assert.equal('finishes' in normalize({ ...plain, finishes: { cabinets: 'pink' } }), false); assert.equal('finishes' in normalize(plain), false); assert.ok(!describe(plain).join().includes('Finishes'))
  assert.equal('finishes' in normalize({ ...pick('basement', 'better', 600, 'open'), finishes: { cabinets: 'navy' } }), false)
})
