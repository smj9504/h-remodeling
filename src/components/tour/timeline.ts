import { PHASE_IDS, type PhaseId } from '../../content/site.ts'

/** The story clock, shared with the 3D scenes (see PHASES in three/engine/types.ts). */
const CLOCK: Record<PhaseId, [number, number]> = { before: [0, 0.14], design: [0.14, 0.3], demolition: [0.3, 0.44], construction: [0.44, 0.84], finished: [0.84, 1] }
/** Scroll length of each phase, in screens */
const LENGTH: Record<PhaseId, number> = { before: 0.9, design: 0.9, demolition: 1.2, construction: 2.6, finished: 1.1 }
const OPENING = 2.4, LINK = 0.9

export type Segment =
  | { kind: 'opening'; key: string; start: number; end: number }
  | { kind: 'link'; key: string; from: string; to: string; start: number; end: number }
  | { kind: 'phase'; key: string; chapter: string; phase: PhaseId; start: number; end: number }

/** start/end are in screens from the top of the tour. */
export function buildTimeline(chapters: string[], withHouse: boolean): { segments: Segment[]; length: number } {
  const segments: Segment[] = []; let t = 0
  const push = (len: number, s: Record<string, unknown>) => { segments.push({ ...s, start: t, end: t + len } as Segment); t += len }
  if (withHouse) push(OPENING, { kind: 'opening', key: 'exterior' })
  let prev = withHouse ? 'exterior' : ''
  for (const c of chapters) {
    if (prev) push(LINK, { kind: 'link', key: `${prev}-${c}`, from: prev, to: c })
    for (const phase of PHASE_IDS) push(LENGTH[phase], { kind: 'phase', key: `${c}.${phase}`, chapter: c, phase })
    prev = c
  }
  return { segments, length: t }
}

export interface Moment { seg: Segment; /** 0..1 inside the segment */ t: number; /** Which frame strip shows this, and how far along it (0..1) */ strip: string; p: number }
export function momentAt(segments: Segment[], y: number): Moment {
  const last = segments[segments.length - 1], seg = segments.find((s) => y < s.end) ?? last
  const t = Math.min(1, Math.max(0, (y - seg.start) / (seg.end - seg.start)))
  if (seg.kind !== 'phase') return { seg, t, strip: seg.key, p: t }
  const [a, b] = CLOCK[seg.phase]
  return { seg, t, strip: seg.chapter, p: a + (b - a) * t }
}
/** Where a click on a phase lands (0..1 of the phase): the first moment that shows what its name says. A phase begins with the picture of the one before it. */
const LAND: Record<PhaseId, number> = { before: 0, design: 0.81, demolition: 0.19, construction: 0.07, finished: 0.92 }
/** Screen offset of a segment, slightly inside so that it is active */
export const offsetOf = (segments: Segment[], key: string) => { const s = segments.find((q) => q.key === key); return !s ? 0 : s.start + Math.max(0.02, s.kind === 'phase' ? LAND[s.phase] * (s.end - s.start) : 0) }
