import data from './render-manifest.json'

/** Written by tools/manifest.mjs. Frames are cached forever, so `v` changes with every render. */
interface Layered { v: string; w: number; h: number; widths: number[]; blur: string; samples: Record<string, string> }
interface Manifest { v?: string; frames: Record<string, number>; images: Record<string, { w: number; h: number; blur: string }>; rooms?: Record<string, Layered> }
export const RENDERS = data as Manifest
const q = RENDERS.v ? `?v=${RENDERS.v}` : ''
export type FrameSet = 'wide' | 'tall'
export const frameUrl = (set: FrameSet, seg: string, i: number) => `/frames/${set}/${seg}/${String(i).padStart(3, '0')}.webp${q}`
/** How the camera moves from each frame of a strip to the next (tools/moves.py) */
export const movesUrl = (set: FrameSet, seg: string) => `/frames/${set}/${seg}/moves.json${q}`
/** The frame of a strip at story progress p, for posters and for the version of the page without motion */
export const frameAt = (set: FrameSet, strip: string, p: number) => { const n = RENDERS.frames[`${set}/${strip}`]; return n ? frameUrl(set, strip, Math.round(p * (n - 1))) : undefined }
/** A rendered still such as "kitchen-warm" or "garage-before". Undefined until it has been rendered. */
export function image(name: string) { const m = RENDERS.images[name]; return m && { src: `/renders/${name}.webp`, width: m.w, height: m.h, blurDataURL: m.blur } }
/** The base picture of "Try your finishes" and its see-through layers ("cabinets-navy"), all the same size. Undefined until the room has been rendered. */
export function layers(room: string) {
  const m = RENDERS.rooms?.[room]; if (!m) return
  const url = (name: string, w: number) => `/renders/finishes/${room}/${name}-${w}.webp?v=${m.v}`
  return { width: m.w, height: m.h, blur: m.blur, sample: (name: string) => m.samples[name], picture: (name: string) => ({ src: url(name, m.widths[0]), srcSet: m.widths.map((w) => `${url(name, w)} ${w}w`).join(', ') }) }
}
