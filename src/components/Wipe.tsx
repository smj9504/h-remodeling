'use client'
import Image from 'next/image'
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { image } from '@/content/renders'

/** Drag across to treat the surface: before on the right, after on the left. A range input keeps it keyboard-friendly. */
export function Wipe({ scene, before, after, label }: { scene: string; before: string; after: string; label: string }) {
  const [x, setX] = useState(46), from = useRef(0), start = useRef(x), on = useRef(false), a = image(`${scene}-before`), b = image(`${scene}-after`)
  if (!a || !b) return null
  // On iPhones a range input only follows a finger that starts on its handle. Follow any sideways swipe; up and down still scrolls the page, and then the picture goes back to where it was.
  const swipe = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || !e.isPrimary || (!on.current && Math.abs(e.clientX - from.current) < 8)) return
    on.current = true; const r = e.currentTarget.getBoundingClientRect(); setX(Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))))
  }
  return (
    <div className="wipe" style={{ '--x': `${x}%` } as CSSProperties} onPointerDown={(e) => { from.current = e.clientX; start.current = x; on.current = false }} onPointerMove={swipe} onPointerCancel={() => setX(start.current)}>
      <Image src={a.src} width={a.width} height={a.height} alt={`${before} (computer visualization)`} sizes="(min-width: 1000px) 62vw, 100vw" placeholder="blur" blurDataURL={a.blurDataURL} />
      <Image className="wipe-after" src={b.src} width={b.width} height={b.height} alt={`${after} (computer visualization)`} sizes="(min-width: 1000px) 62vw, 100vw" />
      <span className="wipe-tag left" aria-hidden="true" hidden={x < 20}>After</span><span className="wipe-tag right" aria-hidden="true" hidden={x > 77}>Before</span><i className="wipe-bar" aria-hidden="true" />
      <input type="range" autoComplete="off" min={0} max={100} value={x} step={1} aria-label={label} aria-valuetext={`${x}% done`} onChange={(e) => setX(+e.target.value)} />
    </div>
  )
}
