import Link from 'next/link'
import { ADDONS, AREAS, BUSINESS, CHAPTERS, VISUAL_NOTE } from '@/content/site'
import { Menu, PricesButton } from './Menu'

export function Mark() { return <span className="mark" aria-hidden="true" /> }

export function Header() {
  return (
    <header className="top">
      <Link href="/" className="brand" aria-label="H Remodeling, home"><Mark />H Remodeling</Link>
      <nav aria-label="Services">
        {CHAPTERS.map((c) => <Link key={c.id} href={`/${c.id}`}>{{ basement: 'Basement', kitchen: 'Kitchen', bathroom: 'Bathroom', decking: 'Decks' }[c.id]}</Link>)}
        <Link href="/#services">More</Link>
      </nav>
      <a className="call" href={BUSINESS.phoneHref} aria-label={`Call ${BUSINESS.phone}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3 10 8 7.6 10.2a13 13 0 0 0 6.2 6.2L16 14l5 3v3.2a1 1 0 0 1-1.1 1A17.5 17.5 0 0 1 2.8 4.1 1 1 0 0 1 3.8 3z" /></svg><span>{BUSINESS.phone}</span></a>
      <PricesButton />
      <Menu />
    </header>
  )
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="foot-cols">
        <div><p className="brand"><Mark />H Remodeling</p><p><a href={BUSINESS.phoneHref}>{BUSINESS.phone}</a><br /><a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a><br /><a href={BUSINESS.instagram} rel="noopener">Instagram</a><br /><a href={BUSINESS.facebook} rel="noopener">Facebook</a></p></div>
        <nav aria-label="All services"><h2>Services</h2><ul>{CHAPTERS.map((c) => <li key={c.id}><Link href={`/${c.id}`}>{c.name}</Link></li>)}{ADDONS.map((a) => <li key={a.id}><Link href={`/#${a.id}`}>{a.name}</Link></li>)}</ul></nav>
        <div><h2>Hours</h2><dl>{BUSINESS.hours.map(([d, h]) => <div key={d}><dt>{d}</dt><dd>{h}</dd></div>)}</dl></div>
        <div><h2>Where we work</h2>{AREAS.map((a) => <p key={a.state}>{a.state}</p>)}</div>
      </div>
      <p className="foot-note">{VISUAL_NOTE} Price ranges are for planning and are not quotes. <Link href="/credits">Picture credits</Link></p>
      <p className="foot-note">© {new Date().getFullYear()} {BUSINESS.name}{BUSINESS.licenses.map((l) => ` · ${l.label} ${l.number}`)}</p>
    </footer>
  )
}
