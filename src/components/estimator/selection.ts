import type { RoomId } from '@/content/finishes'
import type { Selection } from '@/lib/estimate'
import type { Finishes, Picks } from '@/lib/finishes'

/** What the visitor chose in the estimator and in "Try your finishes", shared with the quote form further down the page. Empty until they have chosen. */
let current: Selection | null = null, picked: Finishes = {}
const listeners = new Set<() => void>(), tell = () => listeners.forEach((f) => f())
export function publishSelection(s: Selection | null) { current = s; tell() }
export const readSelection = () => current
export function publishFinishes(room: RoomId, picks: Picks | null) { const { [room]: _, ...rest } = picked; picked = picks ? { ...rest, [room]: picks } : rest; tell() }
export const readFinishes = () => picked
export const watchSelection = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
