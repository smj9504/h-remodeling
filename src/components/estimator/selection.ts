import type { Selection } from '@/lib/estimate'

/** What the visitor chose in the estimator, shared with the quote form further down the page. Null until they have chosen. */
let current: Selection | null = null
const listeners = new Set<() => void>()
export function publishSelection(s: Selection | null) { current = s; listeners.forEach((f) => f()) }
export const readSelection = () => current
export const watchSelection = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
