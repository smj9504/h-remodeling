import data from './render-manifest.json'

/** Written by tools/frames.mjs and tools/stills.mjs. Files are cached forever, so `v` changes with every render. */
interface Manifest { v?: string; frames: Record<string, number>; images: Record<string, { w: number; h: number; blur: string }> }
export const RENDERS = data as Manifest
const q = RENDERS.v ? `?v=${RENDERS.v}` : ''
export type FrameSet = 'wide' | 'tall'
export const frameUrl = (set: FrameSet, seg: string, i: number) => `/frames/${set}/${seg}/${String(i).padStart(3, '0')}.webp${q}`
/** The frame of a strip at story progress p, for posters and for the version of the page without motion */
export const frameAt = (set: FrameSet, strip: string, p: number) => { const n = RENDERS.frames[`${set}/${strip}`]; return n ? frameUrl(set, strip, Math.round(p * (n - 1))) : undefined }
/** A rendered still such as "kitchen-warm" or "garage-before". Undefined until it has been rendered. */
export function image(name: string) { const m = RENDERS.images[name]; return m && { src: `/renders/${name}.webp`, width: m.w, height: m.h, blurDataURL: m.blur } }
