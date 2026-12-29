'use client'
import Image from 'next/image'
import { useState, type CSSProperties } from 'react'
import { image } from '@/content/renders'

/** Drag across to treat the surface: before on the right, after on the left. A range input keeps it keyboard-friendly. */
export function Wipe({ scene, before, after, label }: { scene: string; before: string; after: string; label: string }) {
  const [x, setX] = useState(46), a = image(`${scene}-before`), b = image(`${scene}-after`)
  if (!a || !b) return null
  return (
    <div className="wipe" style={{ '--x': `${x}%` } as CSSProperties}>
      <Image src={a.src} width={a.width} height={a.height} alt={`${before} (computer visualization)`} sizes="(min-width: 1000px) 62vw, 100vw" placeholder="blur" blurDataURL={a.blurDataURL} />
      <Image className="wipe-after" src={b.src} width={b.width} height={b.height} alt={`${after} (computer visualization)`} sizes="(min-width: 1000px) 62vw, 100vw" />
      <span className="wipe-tag left" aria-hidden="true">After</span><span className="wipe-tag right" aria-hidden="true">Before</span><i className="wipe-bar" aria-hidden="true" />
      <input type="range" min={0} max={100} value={x} step={1} aria-label={label} aria-valuetext={`${x}% done`} onChange={(e) => setX(+e.target.value)} />
    </div>
  )
}
