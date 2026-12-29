import { CHAPTERS, type Style } from '../content/site.ts'
import { normalize, type Selection } from './estimate.ts'
import { PRICING, type ServiceId, type TierId } from './pricing.ts'

/**
 * What the visitor has done in the price tool. A picture brings a finish level, a layout and a size with it,
 * but only until the visitor answers for themselves: those answers are kept in `own` and always win.
 */
export interface Choice { service: ServiceId; style?: string; tier: TierId; /** As ticked, including options the current finish level does not offer */ extras: Record<string, number>; own: { layout?: string; size?: number } }

export const stylesOf = (id: ServiceId): Style[] => CHAPTERS.find((c) => c.id === id)?.styles ?? []
const styleOf = (c: Choice) => stylesOf(c.service).find((s) => s.id === c.style)

/** The tool as it opens for a service, with the first picture picked. */
export function opening(service: ServiceId): Choice {
  const s = stylesOf(service)[0]
  return { service, style: s?.id, tier: s?.tier ?? 'better', extras: { ...s?.extras }, own: {} }
}
export function pickStyle(c: Choice, s: Style): Choice {
  const extras = { ...c.extras }; for (const k of Object.keys(styleOf(c)?.extras ?? {})) delete extras[k]
  return { ...c, style: s.id, tier: s.tier, extras: { ...extras, ...s.extras } }
}
/** A shared link carries finished answers. */
export const fromSelection = ({ service, style, tier, extras, layout, size }: Selection): Choice => ({ service, style, tier, extras, own: { layout, size } })

/** The valid selection behind a choice: what gets priced, linked and sent. */
export function selected(c: Choice): Selection {
  const m = PRICING[c.service], layout = c.own.layout ?? styleOf(c)?.layout
  return normalize({ service: c.service, style: c.style, tier: c.tier, extras: c.extras, layout, size: c.own.size ?? m.layouts.find((l) => l.id === layout)?.typical ?? m.size.start })
}
