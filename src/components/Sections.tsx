import Link from 'next/link'
import { AREAS, ADDONS, BUSINESS, SERVICE_NAMES } from '@/content/site'
import type { RoomId } from '@/content/finishes'
import { layers } from '@/content/renders'
import { ROOMS } from '@/lib/finishes'
import type { ServiceId } from '@/lib/pricing'
import { Estimator } from './estimator/Estimator'
import { FinishPicker } from './FinishPicker'
import { QuoteForm } from './QuoteForm'
import { Wipe } from './Wipe'

/** Rooms whose pictures have not been rendered yet are left out */
export function FinishSection({ only }: { only?: RoomId }) {
  const rooms = ROOMS.filter((r) => (!only || r === only) && layers(r)); if (!rooms.length) return null
  return <section className="finishes" id="finishes"><header><h2>Try your finishes</h2><p>Pick a color or a material, and the room changes with it.</p></header><FinishPicker rooms={rooms} home={!only} /></section>
}
export function EstimateSection({ only }: { only?: ServiceId }) {
  return <section className="estimate" id="estimate"><header><h2>What would yours cost?</h2><p>Pick the picture you like, the layout you want and the size of your space. The range updates as you go, and we do not ask for an email to show it.</p></header><Estimator only={only} /></section>
}
export function AddOns() {
  return (
    <section className="addons" id="services"><header><h2>Smaller jobs, same crew</h2><p>Drag across each picture to see what the work changes. These are 3D renderings, not photos of our jobs.</p></header>
      {ADDONS.map((a) => <article key={a.id} id={a.id}><Wipe scene={a.scene} before={a.before} after={a.after} label={`Show ${a.name.toLowerCase()} result`} /><div><h3>{a.name}</h3><p><strong>{a.title}.</strong> {a.text}</p><Link className="btn ghost" href={`/?service=${a.service}#estimate`}>{SERVICE_NAMES[a.service]} prices</Link></div></article>)}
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
