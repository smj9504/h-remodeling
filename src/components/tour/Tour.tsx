'use client'
import Link from 'next/link'
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { frameAt } from '@/content/renders'
import { CHAPTERS, PHASE_IDS, type ChapterId, type PhaseId } from '@/content/site'
import { TourPlayer } from './player'
import { buildTimeline, offsetOf } from './timeline'

/** The moment that says the most about each phase */
const MOMENT = { before: 0.04, design: 0.25, demolition: 0.4, construction: 0.62, finished: 0.97 }

/**
 * The scroll story. Without motion (or without JavaScript) the same markup reads as an ordinary page:
 * each phase is a picture with its text. With motion on, CSS pins the stage and TourPlayer drives it.
 */
export function Tour({ chapters, house = false, opening }: { chapters: ChapterId[]; house?: boolean; opening?: ReactNode }) {
  const root = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), frames = useRef<HTMLCanvasElement>(null), gl = useRef<HTMLDivElement>(null), notes = useRef<HTMLDivElement>(null), status = useRef<HTMLParagraphElement>(null), player = useRef<TourPlayer>(null)
  const { segments, length } = buildTimeline(chapters, house), first = house ? 'exterior' : chapters[0], poster = frameAt('wide', first, 0), key = chapters.join()

  useEffect(() => {
    if (document.documentElement.dataset.motion !== 'on') { const i = key.split(',').indexOf(location.hash.slice(1)); const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined; if (i >= 0 && nav?.type !== 'reload' && nav?.type !== 'back_forward') root.current!.querySelectorAll('.story')[i].scrollIntoView(); return }
    // A canvas handed to a worker cannot be reused, so each run gets its own
    const c = document.createElement('canvas'); c.className = 'gl'; gl.current!.append(c)
    const p = (player.current = new TourPlayer(root.current!, stage.current!, frames.current!, c, notes.current!, key.split(','), house))
    // A room in the address is found by its anchor, and a reload keeps the visitor where they were
    const onHash = () => { const h = location.hash.slice(1); if (key.split(',').includes(h)) p.jump(h) }
    addEventListener('hashchange', onHash)
    return () => { removeEventListener('hashchange', onHash); p.dispose(); c.remove(); player.current = null }
  }, [key, house])

  const jump = (k: string) => (e: React.MouseEvent) => {
    if (!player.current) return
    e.preventDefault(); player.current.jump(k)
    // Read the new step out; plain scrolling stays quiet
    const [id, ph = 'before'] = k.split('.'), c = CHAPTERS.find((q) => q.id === id)!, p = c.phases[ph as PhaseId]; status.current!.textContent = `${c.name}. ${p.label}. ${p.text}`
  }
  return (
    <section ref={root} className="tour" style={{ '--len': length } as CSSProperties} aria-label="How a remodel goes, step by step">
      <div ref={stage} className="tour-stage">
        <div className="tour-picture" aria-hidden="true">
          {poster && <picture><source media="(max-aspect-ratio: 4/5)" srcSet={frameAt('tall', first, 0)} /><img src={poster} alt="" width={1440} height={810} fetchPriority="high" /></picture>}
          <canvas ref={frames} className="frames" /><div ref={gl} /><div ref={notes} className="notes" />
        </div>
        <p className="tour-label">3D rendering, not a real project</p><p ref={status} className="vh" role="status" />
        {opening && <div className="opening" data-copy="opening" data-on="">{opening}</div>}
        {chapters.map((id, i) => {
          const c = CHAPTERS.find((q) => q.id === id)!, [Title, Phase] = house ? ['h2', 'h3'] as const : ['h1', 'h2'] as const
          return (
            <article key={id} className="story">
              <header data-copy={`${id}.title ${id}.before`} {...(!house && i === 0 ? { 'data-on': '' } : {})}><Title>{c.title} <small>{c.name}{house ? '' : <span className="where"> in Virginia and Maryland</span>}</small></Title></header>
              {PHASE_IDS.map((ph) => {
                const still = frameAt('wide', id, MOMENT[ph])
                return (
                  <div key={ph} className="phase" data-copy={`${id}.${ph}`} {...(!house && i === 0 && ph === 'before' ? { 'data-on': '' } : {})}>
                    {still && <img className="still" src={still} alt={`${c.name}: ${c.phases[ph].label.toLowerCase()} (computer visualization)`} width={1440} height={810} loading="lazy" />}
                    <Phase className="tag">{c.phases[ph].label}</Phase>{c.phases[ph].steps && <ol className="steps">{c.phases[ph].steps.map(([at, what], n) => <li key={at} data-at={at} {...(n ? {} : { 'data-on': '' })}>{what}</li>)}</ol>}<p>{c.phases[ph].text}</p>
                    {ph === 'finished' && <p className="acts"><Link className="btn" href={house ? `/?service=${id}#estimate` : '#estimate'}>See a price range</Link>{house && <Link className="btn ghost" href={`/${id}`}>More about {id === 'decking' ? 'decks' : id === 'basement' ? 'basements' : id + 's'}</Link>}</p>}
                  </div>
                )
              })}
            </article>
          )
        })}
        <nav className="rail" aria-label="Jump to a step">
          {chapters.length > 1 && <ul className="rail-rooms">{chapters.map((id) => <li key={id}><a href={`#${id}`} data-jump={id} onClick={jump(id)}>{{ basement: 'Basement', kitchen: 'Kitchen', bathroom: 'Bathroom', decking: 'Deck' }[id]}</a></li>)}</ul>}
          {chapters.map((id) => { const c = CHAPTERS.find((q) => q.id === id)!; return (
            <ol key={id} className="rail-tape" data-room={id}>{PHASE_IDS.map((ph) => <li key={ph}><button type="button" data-step={`${id}.${ph}`} onClick={jump(`${id}.${ph}`)}>{c.phases[ph].label}</button></li>)}<i className="rail-mark" aria-hidden="true" /></ol>
          ) })}
        </nav>
      </div>
      {chapters.map((id) => <i key={id} id={id} className="anchor" style={{ '--at': offsetOf(segments, `${id}.before`) } as CSSProperties} />)}
    </section>
  )
}
