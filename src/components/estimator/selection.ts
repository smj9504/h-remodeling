import type { RoomId } from '@/content/finishes'
import type { Selection } from '@/lib/estimate'
import type { Finishes, Picks } from '@/lib/finishes'

/** What the visitor chose in the estimator and in "Try your finishes", shared with the quote form further down the page. Empty until they have chosen. */
let current: Selection | null = null, picked: Finishes = {}, asked: Finishes = {}
const listeners = new Set<() => void>(), tell = () => listeners.forEach((f) => f())
export function publishSelection(s: Selection | null) { current = s; tell() }
export const readSelection = () => current
export function publishFinishes(room: RoomId, picks: Picks | null) { const { [room]: _, ...rest } = picked; picked = picks ? { ...rest, [room]: picks } : rest; tell() }
export const readFinishes = () => picked
/** What the price tool says about the picture (the shower niche), for rooms the visitor has not picked anything in */
export function publishAsked(f: Finishes) { asked = f; tell() }
export const readAsked = () => asked
/** The visitor changes such a part in the price tool. "Try your finishes" takes it over if they have picked that room. */
type Ask = (room: RoomId, part: string, option: string) => void
const pickers = new Set<Ask>()
export const askPicker: Ask = (...a) => pickers.forEach((f) => f(...a))
export const onAsk = (f: Ask) => { pickers.add(f); return () => { pickers.delete(f) } }
export const watchSelection = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
