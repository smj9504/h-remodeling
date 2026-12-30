import type { Part } from '../content/finishes.ts'
import { CHAPTERS, type Style } from '../content/site.ts'
import { available, defaults, isService, normalize, type Selection } from './estimate.ts'
import { isRoom, partsOf, type Finishes, type Picks } from './finishes.ts'
import { PRICING, type ServiceId, type TierId } from './pricing.ts'

/**
 * What the visitor has done in the price tool. A picture brings a finish level, a layout, a size and options with it,
 * but only until the visitor answers for themselves: those answers are kept in `own` and `extras` and always win.
 */
export interface Choice {
  service: ServiceId; style?: string; tier: TierId
  /** Options the visitor ticked (their count) or unticked (0), including ones the current finish level does not offer */
  extras: Record<string, number>
  own: { layout?: string; size?: number }
  /** The shared link these answers started from */
  from?: string
  /** Nothing has been picked yet: this is only how the tool opens */
  untouched?: boolean
}

export const stylesOf = (id: ServiceId): Style[] => CHAPTERS.find((c) => c.id === id)?.styles ?? []
const styleOf = (c: { service: ServiceId; style?: string }) => stylesOf(c.service).find((s) => s.id === c.style)
const layoutOf = (c: { service: ServiceId; style?: string }) => styleOf(c)?.layout ?? defaults(c.service).layout
const sizeOf = (service: ServiceId, layout?: string) => PRICING[service].layouts.find((l) => l.id === layout)?.typical ?? PRICING[service].size.start

/** The tool as it opens for a service, with the first picture picked. */
export function opening(service: ServiceId): Choice {
  const s = stylesOf(service)[0]
  return { service, style: s?.id, tier: s?.tier ?? 'better', extras: {}, own: {}, untouched: true }
}
export const pickStyle = (c: Choice, s: Style): Choice => ({ ...c, style: s.id, tier: s.tier, untouched: false })

/** A shared link carries finished answers. Only what differs from the picture counts as somebody's own answer. */
export function fromSelection(s: Selection): Choice {
  const own = { ...(s.layout !== layoutOf(s) ? { layout: s.layout } : {}), ...(s.size !== sizeOf(s.service, s.layout) ? { size: s.size } : {}) }
  return { service: s.service, style: s.style, tier: s.tier, own, extras: { ...Object.fromEntries(PRICING[s.service].extras.filter((x) => styleOf(s)?.extras?.[x.id] && available(x, s)).map((x) => [x.id, 0])), ...s.extras } }
}

/** The valid selection behind a choice: what gets priced, linked and sent. */
export function selected(c: Choice): Selection {
  const layout = c.own.layout ?? layoutOf(c)
  return normalize({ service: c.service, style: c.style, tier: c.tier, extras: { ...styleOf(c)?.extras, ...c.extras }, layout, size: c.own.size ?? sizeOf(c.service, layout) })
}

/** Parts of "Try your finishes" that are options here too, like the shower niche. Once the visitor has picked a room, the picture and the price give the same answer. */
export const pricedParts = (service: ServiceId): readonly Part[] => (isRoom(service) ? partsOf(service).filter((p) => p.priced) : [])
export const materialFor = (p: Part, on: boolean): string => p.options.find((o) => (o.id !== 'none') === on)!.id
export const asPicked = (c: Choice, picks: Picks = {}): Choice => ({ ...c, extras: { ...c.extras, ...Object.fromEntries(pricedParts(c.service).filter((p) => picks[p.id]).map((p) => [p.id, picks[p.id] === 'none' ? 0 : 1])) } })
/** The other way round: what the answers here mean for a room nobody has picked anything for yet */
export function asked(c: Choice): Finishes {
  const own = pricedParts(c.service).filter((p) => c.extras[p.id] !== undefined).map((p) => [p.id, materialFor(p, c.extras[p.id] > 0)])
  return own.length ? { [c.service]: Object.fromEntries(own) } : {}
}

/** Answers survive a reload, the back button and a look at another service, for as long as the tab is open. */
export interface Saved { /** The address they were given under */ query: string; now: ServiceId; all: Partial<Record<ServiceId, Choice>> }
export function readSaved(text: string | null): Saved | null {
  try {
    const v = JSON.parse(text ?? '') as Saved, all: Saved['all'] = {}
    for (const [k, c] of Object.entries(v.all)) if (isService(k) && c.service === k && typeof c.extras === 'object' && c.extras && typeof c.own === 'object' && c.own) all[k] = c
    return isService(v.now) && all[v.now] ? { query: String(v.query), now: v.now, all } : null
  } catch { return null }
}
/** What to show for an address: the answers given there before, the ones a shared link carries, or the last ones for the service it names. */
export function resume(query: string, link: Selection | null, now: Choice, saved: Saved | null): Choice {
  if (saved && saved.query === query) return saved.all[saved.now]!
  if (!link) return now.untouched && saved ? saved.all[saved.now]! : now
  const had = saved?.all[link.service]
  if (new URLSearchParams(query).has('tier')) return had?.from === query ? had : { ...fromSelection(link), from: query }
  return now.service === link.service && !now.untouched ? now : had ?? opening(link.service)
}
