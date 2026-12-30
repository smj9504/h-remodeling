'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { ADDONS, BUSINESS, CHAPTERS, SERVICE_NAMES } from '@/content/site'

/** All pages and services on small screens, where the row of links does not fit. */
export function Menu() {
  const box = useRef<HTMLDetailsElement>(null)
  // Tapping, scrolling or tabbing anywhere else puts the menu away
  useEffect(() => {
    const away = (e: Event) => { if (box.current?.open && !box.current.contains(e.target as Node)) box.current.open = false }
    document.addEventListener('pointerdown', away); document.addEventListener('focusin', away)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('focusin', away) }
  }, [])
  return (
    <details ref={box} className="menu" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) e.currentTarget.open = false }} onKeyDown={(e) => { if (e.key === 'Escape' && e.currentTarget.open) { e.currentTarget.open = false; e.currentTarget.querySelector('summary')!.focus() } }}>
      <summary>Menu</summary>
      <nav aria-label="Menu"><ul>
        {CHAPTERS.map((c) => <li key={c.id}><Link href={`/${c.id}`}>{c.name}</Link></li>)}
        {ADDONS.map((a) => <li key={a.id}><Link href={`/#${a.id}`}>{SERVICE_NAMES[a.service]}</Link></li>)}
      </ul><p><a href={BUSINESS.phoneHref}>{BUSINESS.phone}</a></p></nav>
    </details>
  )
}

/** Pages with a price tool of their own keep the visitor there. */
export function PricesButton() {
  const p = usePathname(), here = p === '/' || CHAPTERS.some((c) => p === `/${c.id}`)
  return here ? <a className="btn" href="#estimate">See prices</a> : <Link className="btn" href="/#estimate">See prices</Link>
}
