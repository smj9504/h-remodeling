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

/**
 * First stop for the keyboard. It moves the focus itself: a plain #main link would leave an entry in the
 * browser history that the router does not know, and Back would then keep the wrong page on screen.
 */
export function SkipLink() {
  return <a className="skip" href="#main" onClick={(e) => { const m = document.getElementById('main'); if (m) { e.preventDefault(); m.focus({ preventScroll: true }); m.scrollIntoView() } }}>Skip to content</a>
}

/** Once the visitor has left the place the address names (/#estimate), the address stops naming it. Otherwise a reload can throw them back there. */
export function TidyAddress() {
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout>
    const look = () => { const el = location.hash && document.getElementById(location.hash.slice(1)); if (el && Math.abs(el.getBoundingClientRect().top) > innerHeight * 1.2) history.replaceState(null, '', location.pathname + location.search) }
    const later = () => { clearTimeout(wait); wait = setTimeout(look, 400) }
    addEventListener('scroll', later, { passive: true }); return () => { clearTimeout(wait); removeEventListener('scroll', later) }
  }, [])
  return null
}

/** Pages with a price tool of their own keep the visitor there. */
export function PricesButton() {
  const p = usePathname(), here = p === '/' || CHAPTERS.some((c) => p === `/${c.id}`)
  return here ? <Link className="btn" href="#estimate">See prices</Link> : <Link className="btn" href="/#estimate">See prices</Link>
}
