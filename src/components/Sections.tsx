import Link from 'next/link'
import { AREAS, ADDONS, BUSINESS } from '@/content/site'
import type { ServiceId } from '@/lib/pricing'
import { Estimator } from './estimator/Estimator'
import { QuoteForm } from './QuoteForm'
import { Wipe } from './Wipe'

export function EstimateSection({ only }: { only?: ServiceId }) {
  return <section className="estimate" id="estimate"><header><h2>What would yours cost?</h2><p>Pick the picture you like and the layout closest to your home. The range updates as you go, and we do not ask for an email to show it.</p></header><Estimator only={only} /></section>
}
export function AddOns() {
  return (
    <section className="addons" id="services"><header><h2>Smaller jobs, same crew</h2><p>Drag across each picture to see the work done.</p></header>
      {ADDONS.map((a) => <article key={a.id} id={a.id}><Wipe scene={a.scene} before={a.before} after={a.after} label={`Show ${a.name.toLowerCase()} result`} /><div><h3>{a.title}</h3><p>{a.text}</p><Link className="btn ghost" href={`/?service=${a.service}#estimate`} data-estimate={a.service}>{a.name} prices</Link></div></article>)}
    </section>
  )
}
export function QuoteSection() {
  return (
    <section className="quote" id="quote"><div><h2>Tell us about your house</h2><p>We come out, measure, and give you a written quote. No charge for the visit.</p>
      <p className="big"><a href={BUSINESS.phoneHref}>{BUSINESS.phone}</a><br /><a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a></p>
      <dl className="areas">{AREAS.map((a) => <div key={a.state}><dt>{a.state}</dt><dd>{a.places.join(', ')} and nearby</dd></div>)}</dl></div>
      <QuoteForm /></section>
  )
}
