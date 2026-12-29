import type { Selection } from '@/lib/estimate'

/** The estimator's current choice, shared with the quote form further down the page. */
let current: Selection | null = null
const listeners = new Set<() => void>()
export function publishSelection(s: Selection) { current = s; listeners.forEach((f) => f()) }
export const readSelection = () => current
export const watchSelection = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
