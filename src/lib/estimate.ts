import { CHAPTERS } from '../content/site.ts'
import { cleanPicks, describePicks, isRoom, readPicks, writePicks, type Picks } from './finishes.ts'
import { PRICING, type Extra, type Layout, type Pair, type ServiceId, type Tier, type TierId } from './pricing.ts'

/** Everything a visitor can choose. `extras` maps an option id to its count (1 for plain yes/no options, 0 for one left out of a finish level that includes it). `finishes` are the materials picked in "Try your finishes": they travel with the price and do not change it. */
export interface Selection { service: ServiceId; style?: string; tier: TierId; layout?: string; size: number; extras: Record<string, number>; finishes?: Picks }

export const isService = (v: unknown): v is ServiceId => typeof v === 'string' && Object.hasOwn(PRICING, v)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

type Asked = Pick<Selection, 'tier' | 'layout'>
const fits = (x: Extra, { layout = '' }: Asked) => (!x.onlyLayouts || x.onlyLayouts.includes(layout)) && !x.notLayouts?.includes(layout)
export const available = (x: Extra, s: Asked): boolean => (!x.tiers || x.tiers.includes(s.tier)) && fits(x, s)
/** The finish level brings it along, so it costs nothing on top */
export const included = (x: Extra, s: Asked): boolean => !!x.includedIn?.includes(s.tier) && fits(x, s)

export function defaults(service: ServiceId): Selection {
  const m = PRICING[service]
  return { service, tier: 'better', layout: m.layouts.find((l) => (l.factor ?? 1) === 1)?.id, size: m.size.start, extras: {} }
}

/** Turn anything (a URL, a form post) into a valid selection. Unknown or unavailable choices are dropped. */
export function normalize(raw: { service: ServiceId } & Partial<Record<keyof Selection, unknown>>): Selection {
  const m = PRICING[raw.service], d = defaults(raw.service), size = Number(raw.size)
  const s: Selection = {
    service: raw.service, tier: m.tiers.find((t) => t.id === raw.tier)?.id ?? d.tier, layout: m.layouts.find((l) => l.id === raw.layout)?.id ?? d.layout,
    size: Number.isFinite(size) && size > 0 ? clamp(Math.round(size), m.size.min, m.size.max) : d.size, extras: {},
  }
  if (typeof raw.style === 'string' && /^[a-z]{1,20}$/.test(raw.style)) s.style = raw.style
  const picked = raw.extras && typeof raw.extras === 'object' ? (raw.extras as Record<string, unknown>) : {}
  for (const x of m.extras) {
    if (!Object.hasOwn(picked, x.id)) continue
    if (x.optional && included(x, s) && picked[x.id] === 0) s.extras[x.id] = 0
    if (!available(x, s)) continue
    const n = Number(picked[x.id]); if (!(n > 0)) continue
    s.extras[x.id] = x.count ? clamp(Math.round(n), x.count.min, x.count.max) : 1
  }
  const finishes = isRoom(raw.service) ? cleanPicks(raw.service, raw.finishes) : undefined; if (finishes) s.finishes = finishes
  return s
}

export interface Line { label: string; range: Pair }
export interface Estimate { low: number; high: number; /** Before rounding */ exact: Pair; lines: Line[]; tier: Tier; layout?: Layout }

export function estimate(input: Selection): Estimate {
  const s = normalize(input), m = PRICING[s.service], tier = m.tiers.find((t) => t.id === s.tier)!, layout = m.layouts.find((l) => l.id === s.layout)
  const chosen = m.extras.filter((x) => s.extras[x.id]), lines: Line[] = []
  let factor = layout?.factor ?? 1
  for (const x of chosen) if (x.per === 'factor') factor *= x.price[0]
  const total = [0, 1].map((i) => (tier.base[i] + tier.rate[i] * s.size) * factor) as [number, number]
  // An option that scales the whole job has no price of its own, so it is named with the work it applies to
  lines.push({ label: [tier.name, ...chosen.filter((x) => x.per === 'factor').map((x) => x.name.toLowerCase())].join(', with '), range: [...total] })
  const add = (label: string, r: Pair) => { total[0] += r[0]; total[1] += r[1]; lines.push({ label, range: r }) }
  const la = layout?.add?.[s.tier]; if (layout && la) add(layout.name, la)
  for (const x of chosen) { if (x.per === 'factor') continue; const k = x.per === 'sqft' ? s.size : x.per === 'count' ? s.extras[x.id] : 1, price = x.at?.[s.tier] ?? x.price; add(x.name, [price[0] * k, price[1] * k]) }
  for (const x of m.extras) if (s.extras[x.id] === 0) add(`No ${x.name.toLowerCase()}`, [-x.price[0], -x.price[1]])
  const r = (v: number) => Math.round(v / m.round) * m.round
  return { low: r(total[0]), high: r(total[1]), exact: total, lines, tier, layout }
}

export const usd = (n: number) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US')

/** Selection <-> query string, so an estimate can be shared and handed to the quote form. */
export function toQuery(s: Selection): string {
  const q = new URLSearchParams({ service: s.service, tier: s.tier, size: String(s.size) })
  if (s.layout) q.set('layout', s.layout)
  if (s.style) q.set('style', s.style)
  const x = Object.entries(s.extras).map(([k, n]) => (n === 1 ? k : `${k}.${n}`)); if (x.length) q.set('extras', x.join('_'))
  if (s.finishes) q.set(s.service, writePicks(s.finishes))
  return q.toString()
}
export function fromQuery(q: URLSearchParams): Selection | null {
  const service = q.get('service'); if (!isService(service)) return null
  const extras = Object.fromEntries((q.get('extras') ?? '').split('_').filter(Boolean).map((e) => { const [k, n] = e.split('.'); return [k, n === undefined ? 1 : Number(n)] }))
  return normalize({ service, tier: q.get('tier'), layout: q.get('layout'), style: q.get('style') ?? undefined, size: q.get('size') ?? undefined, extras, finishes: isRoom(service) ? readPicks(service, q.get(service)) : undefined })
}

/** Plain-text summary for the quote request e-mail. */
export function describe(s: Selection): string[] {
  const n = normalize(s), m = PRICING[n.service], e = estimate(n), picture = CHAPTERS.find((c) => c.id === n.service)?.styles.find((x) => x.id === n.style)?.name
  return [
    `Range shown: ${usd(e.low)} - ${usd(e.high)}`, `Finish level: ${e.tier.name}`, ...(picture ? [`Picture: ${picture}`] : []), ...(e.layout ? [`Layout: ${e.layout.name}`] : []), `${m.size.what}: ${n.size.toLocaleString('en-US')} sq ft`,
    ...m.extras.filter((x) => n.extras[x.id]).map((x) => `Extra: ${x.name}${x.count ? ` (${n.extras[x.id]} ${x.count.unit})` : ''}`),
    ...m.extras.filter((x) => n.extras[x.id] === 0).map((x) => `Left out: ${x.name}`),
    ...(n.finishes && isRoom(n.service) ? ['Finishes picked:', ...describePicks(n.service, n.finishes).map((l) => `- ${l}`)] : []),
  ]
}
