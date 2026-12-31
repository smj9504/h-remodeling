import data from './render-manifest.json'

/** Written by tools/manifest.mjs. Frames are cached forever, so `v` changes with every render. */
interface Pictures { v: string; w: number; h: number; widths: number[]; blur: string }
interface Layered extends Pictures { samples: Record<string, string> }
interface Manifest { v?: string; frames: Record<string, number>; images: Record<string, { w: number; h: number; blur: string }>; rooms?: Record<string, Layered>; /** the wide pictures of rooms to look around in */ around?: Record<string, Pictures> }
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
  return { width: m.w, height: m.h, blur: m.blur, sample: (name: string) => m.samples[name], picture: files(room, m) }
}
const files = (dir: string, m: Pictures) => (name: string) => { const url = (w: number) => `/renders/finishes/${dir}/${name}-${w}.webp?v=${m.v}`; return { src: url(m.widths[0]), srcSet: m.widths.map((w) => `${url(w)} ${w}w`).join(', ') } }
/** The same pictures and layers, wide enough to look around in (AROUND in finishes.ts). Undefined for a room without them. */
export function wideLayers(room: string) { const m = RENDERS.around?.[room]; return m && { width: m.w, height: m.h, picture: files(`${room}-around`, m) } }
