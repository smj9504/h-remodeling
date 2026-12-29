'use client'
import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { image } from '@/content/renders'
import { CHAPTERS, PHASE_IDS, type ChapterId } from '@/content/site'
import { TourPlayer } from './player'
import { buildTimeline, offsetOf } from './timeline'

/**
 * The scroll story. Without motion (or without JavaScript) the same markup reads as an ordinary page:
 * each phase is a picture with its text. With motion on, CSS pins the stage and TourPlayer drives it.
 */
export function Tour({ chapters, house = false, opening }: { chapters: ChapterId[]; house?: boolean; opening?: ReactNode }) {
  const root = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), frames = useRef<HTMLCanvasElement>(null), gl = useRef<HTMLDivElement>(null), notes = useRef<HTMLDivElement>(null), player = useRef<TourPlayer>(null)
  const { segments, length } = buildTimeline(chapters, house), poster = image(house ? 'exterior-hero' : `${chapters[0]}-before`), key = chapters.join()

  useEffect(() => {
    if (document.documentElement.dataset.motion !== 'on') return
    // A canvas handed to a worker cannot be reused, so each run gets its own
    const c = document.createElement('canvas'); c.className = 'gl'; gl.current!.append(c)
    const p = (player.current = new TourPlayer(root.current!, stage.current!, frames.current!, c, notes.current!, key.split(','), house))
    const hash = location.hash.slice(1); if (hash && key.split(',').includes(hash)) p.jump(hash)
    const onHash = () => { const h = location.hash.slice(1); if (key.split(',').includes(h)) p.jump(h) }
    addEventListener('hashchange', onHash)
    return () => { removeEventListener('hashchange', onHash); p.dispose(); c.remove(); player.current = null }
  }, [key, house])

  const jump = (k: string) => (e: React.MouseEvent) => { if (player.current) { e.preventDefault(); player.current.jump(k) } }
  return (
    <section ref={root} className="tour" style={{ '--len': length } as CSSProperties} aria-label="How a remodel goes, step by step">
      <div ref={stage} className="tour-stage">
        <div className="tour-picture" aria-hidden="true">
          {poster && <Image src={poster.src} alt="" fill sizes="100vw" priority placeholder="blur" blurDataURL={poster.blurDataURL} />}
          <canvas ref={frames} className="frames" /><div ref={gl} /><div ref={notes} className="notes" />
        </div>
        {opening && <div className="opening" data-copy="opening" data-on="">{opening}</div>}
        {chapters.map((id, i) => {
          const c = CHAPTERS.find((q) => q.id === id)!, Title = house ? 'h2' : 'h1'
          return (
            <article key={id} className="story">
              <header data-copy={`${id}.title ${id}.before`} {...(!house && i === 0 ? { 'data-on': '' } : {})}><Title>{c.title}</Title><p>{c.name}</p></header>
              {PHASE_IDS.map((ph) => {
                const still = image(`${id}-${ph}`)
                return (
                  <div key={ph} className="phase" data-copy={`${id}.${ph}`} {...(!house && i === 0 && ph === 'before' ? { 'data-on': '' } : {})}>
                    {still && <Image className="still" src={still.src} alt={`${c.name}: ${c.phases[ph].label.toLowerCase()} (3D visualization)`} width={still.width} height={still.height} sizes="(min-width: 900px) 60vw, 100vw" />}
                    <h3>{c.phases[ph].label}</h3><p>{c.phases[ph].text}</p>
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
