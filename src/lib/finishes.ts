import { FINISHES, STACKS, type Part, type RoomId, type Stack } from '../content/finishes.ts'

/** What a visitor picked for a room: part id -> material id */
export type Picks = Record<string, string>
/** Rooms the visitor has picked something for */
export type Finishes = Partial<Record<RoomId, Picks>>
export const ROOMS = Object.keys(FINISHES) as RoomId[]
export const isRoom = (v: unknown): v is RoomId => typeof v === 'string' && Object.hasOwn(FINISHES, v)
export const partsOf = (room: RoomId): readonly Part[] => FINISHES[room]

/** The room as it opens: the first material of every part */
export const starting = (room: RoomId): Picks => Object.fromEntries(partsOf(room).map((p) => [p.id, p.options[0].id]))
/** The parts whose materials decide which picture of a layer is shown */
export const partsBehind = (l: Stack['layers'][number], picks: Picks): string[] => { const [first, ...rest] = l.by, more = l.also?.[picks[first]]; return [first, ...(more ? [more] : []), ...rest] }
/** The pictures that make up the room with these materials, from the bottom up */
export function stackOf(room: RoomId, picks: Picks): string[] {
  const parts = partsOf(room), S = STACKS[room]; if (!S) return ['base', ...[...parts].reverse().map((p) => `${p.id}-${picks[p.id]}`)]
  const bare = (id: string) => !!parts.find((p) => p.id === id)!.options.find((o) => o.id === picks[id])?.bare, end = picks[S.dim] === parts.find((p) => p.id === S.dim)!.options[0].id ? '' : '-dim'
  return ['room', ...S.layers.filter((l) => !bare(l.by[0])).map((l) => [l.id, ...partsBehind(l, picks).map((b) => picks[b])].join('-'))].map((n) => n + end)
}
/** Every picture a room needs. `base` is the room as it opens, all in one. */
export function picturesOf(room: RoomId): string[] {
  const parts = partsOf(room), S = STACKS[room], out = new Set(['base']), start = starting(room); if (!S) { for (const p of parts) for (const o of p.options) out.add(`${p.id}-${o.id}`); return [...out] }
  for (const l of S.layers) { let all: Picks[] = [start]; for (const b of new Set([...l.by, ...Object.values(l.also ?? {}), S.dim])) all = all.flatMap((q) => parts.find((p) => p.id === b)!.options.map((o) => ({ ...q, [b]: o.id }))); for (const q of all) for (const n of stackOf(room, q)) out.add(n) }
  return [...out]
}
/** Keep what is on the list and drop the rest. Undefined when nothing is left. */
export function cleanPicks(room: RoomId, raw: unknown): Picks | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const v = raw as Record<string, unknown>, out = partsOf(room).filter((p) => Object.hasOwn(v, p.id) && p.options.some((o) => o.id === v[p.id])).map((p) => [p.id, v[p.id] as string])
  return out.length ? Object.fromEntries(out) : undefined
}
const chosen = (room: RoomId, picks: Picks) => partsOf(room).flatMap((p) => { const o = p.options.find((q) => q.id === picks[p.id]); return o ? [{ part: p.name, material: o.name }] : [] })
/** One line per part, for the mail */
export const describePicks = (room: RoomId, picks: Picks): string[] => chosen(room, picks).map((c) => `${c.part}: ${c.material}`)
/** In running text: "navy cabinets, veined quartz countertop" */
export const tellPicks = (room: RoomId, picks: Picks): string => chosen(room, picks).map((c) => `${c.material} ${c.part}`.toLowerCase()).join(', ')

/**
 * In the address every room has a key of its own, so one link can carry both rooms next to a price:
 * ?kitchen=cabinets.navy_floor.walnut&bathroom=...
 */
export const writePicks = (picks: Picks) => Object.entries(picks).map(([p, o]) => `${p}.${o}`).join('_')
export const readPicks = (room: RoomId, text: string | null): Picks | undefined => cleanPicks(room, Object.fromEntries((text ?? '').split('_').map((e) => e.split('.')).filter((e) => e.length === 2)))
/** The address with the picks of these rooms in it. The room changed last comes last, which is the one a link opens with. */
export function withPicks(search: string, picked: Finishes, last?: RoomId): string {
  const q = new URLSearchParams(search)
  for (const r of [...ROOMS].sort((a, b) => +(a === last) - +(b === last))) if (picked[r]) { q.delete(r); q.set(r, writePicks(picked[r])) }
  return q.toString()
}
/** The rest of the address: what the price tool goes by */
export function withoutPicks(search: string): string { const q = new URLSearchParams(search); for (const r of ROOMS) q.delete(r); return q.toString() }
/** The picks in an address, and the room they were last changed in */
export function picksIn(search: string): { picked: Finishes; last?: RoomId } {
  const q = new URLSearchParams(search), picked: Finishes = {}; let last: RoomId | undefined
  for (const k of q.keys()) if (isRoom(k)) { const v = readPicks(k, q.get(k)); if (v) { picked[k] = v; last = k } }
  return { picked, last }
}
