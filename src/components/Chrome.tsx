import Link from 'next/link'
import { ADDONS, AREAS, BUSINESS, CHAPTERS, VISUAL_NOTE } from '@/content/site'

export function Mark() { return <span className="mark" aria-hidden="true" /> }

export function Header() {
  return (
    <header className="top">
      <Link href="/" className="brand" aria-label="H Remodeling, home"><Mark />H Remodeling</Link>
      <nav aria-label="Services">
        {CHAPTERS.map((c) => <Link key={c.id} href={`/${c.id}`}>{{ basement: 'Basement', kitchen: 'Kitchen', bathroom: 'Bathroom', decking: 'Decks' }[c.id]}</Link>)}
        <Link href="/#services">More</Link>
      </nav>
      <a className="call" href={BUSINESS.phoneHref}>{BUSINESS.phone}</a>
      <Link className="btn" href="/#estimate">See prices</Link>
    </header>
  )
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="foot-cols">
        <div><p className="brand"><Mark />H Remodeling</p><p><a href={BUSINESS.phoneHref}>{BUSINESS.phone}</a><br /><a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a><br /><a href={BUSINESS.instagram} rel="noopener">Instagram</a></p></div>
        <nav aria-label="All services"><h2>Services</h2><ul>{CHAPTERS.map((c) => <li key={c.id}><Link href={`/${c.id}`}>{c.name}</Link></li>)}{ADDONS.map((a) => <li key={a.id}><Link href={`/#${a.id}`}>{a.name}</Link></li>)}</ul></nav>
        <div><h2>Hours</h2><dl>{BUSINESS.hours.map(([d, h]) => <div key={d}><dt>{d}</dt><dd>{h}</dd></div>)}</dl></div>
        <div><h2>Where we work</h2>{AREAS.map((a) => <p key={a.state}>{a.state}</p>)}</div>
      </div>
      <p className="foot-note">{VISUAL_NOTE} Price ranges are for planning and are not quotes.</p>
      <p className="foot-note">© {new Date().getFullYear()} {BUSINESS.name}{BUSINESS.licenses.map((l) => ` · ${l.label} ${l.number}`)}</p>
    </footer>
  )
}
