'use client'
import { useState, useSyncExternalStore, type FormEvent } from 'react'
import { BUSINESS, SERVICE_NAMES } from '@/content/site'
import { estimate, usd } from '@/lib/estimate'
import { isRoom, ROOMS, tellPicks } from '@/lib/finishes'
import { PRICING } from '@/lib/pricing'
import { readFinishes, readSelection, watchSelection } from './estimator/selection'

const NOTHING: ReturnType<typeof readFinishes> = {}
/** The confirmation is much shorter than the form it replaces, so bring it to the visitor */
const reveal = (el: HTMLDivElement | null) => { el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'center' }) }

export function QuoteForm() {
  const sel = useSyncExternalStore(watchSelection, readSelection, () => null), [attach, setAttach] = useState(true)
  const picked = useSyncExternalStore(watchSelection, readFinishes, () => NOTHING), [show, setShow] = useState(true), rooms = ROOMS.filter((r) => picked[r])
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle'), [error, setError] = useState(''), [fields, setFields] = useState<Record<string, string>>({}), [answers, setAnswers] = useState(0)
  const e = sel && estimate(sel)

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault(); if (state === 'sending') return
    const form = ev.currentTarget, data = Object.fromEntries(new FormData(form)); delete data.attach; delete data.finishes
    // Materials go with the price of the same room; those of another room go by themselves
    const selection = attach && sel ? { ...sel, ...(show && isRoom(sel.service) && picked[sel.service] ? { finishes: picked[sel.service] } : {}) } : undefined, finishes = show ? Object.fromEntries(rooms.filter((r) => r !== selection?.service).map((r) => [r, picked[r]])) : {}
    setState('sending') // What an earlier try said stays until the answer is here, so the button does not move under the finger
    try {
      const r = await fetch('/api/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, selection, ...(Object.keys(finishes).length ? { finishes } : {}) }) }), j = (await r.json()) as { error?: string; fields?: Record<string, string> }
      if (r.ok) { setState('sent'); return }
      setError(j.error ?? 'Your request was not sent.'); setFields(j.fields ?? {}); const first = Object.keys(j.fields ?? {})[0]; if (first) (form.elements.namedItem(first) as HTMLElement | null)?.focus()
    } catch { setFields({}); setError(`Your request was not sent. Check your connection, or call ${BUSINESS.phone}.`) }
    setState('idle'); setAnswers((n) => n + 1) // A new alert each time, so the same message is read out again
  }
  if (state === 'sent') return <div ref={reveal} tabIndex={-1} className="quote-done" role="status"><h3>Your request is on its way.</h3><p>We will get back to you to talk it over and set up a visit. In a hurry? Call <a href={BUSINESS.phoneHref}>{BUSINESS.phone}</a>.</p></div>

  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field">{label}<input name={name} aria-invalid={!!fields[name]} aria-describedby={fields[name] ? `${name}-err` : undefined} {...props} />{fields[name] && <small id={`${name}-err`} className="err">{fields[name]}</small>}</label>)
  return (
    <form className="quote-form" method="post" action="/api/quote" onSubmit={submit} noValidate>
      {field('name', 'Name', { autoComplete: 'name', required: true, maxLength: 100 })}
      <div className="two">{field('phone', 'Phone', { type: 'tel', autoComplete: 'tel', maxLength: 40 })}{field('email', 'Email', { type: 'email', autoComplete: 'email', maxLength: 200 })}</div>
      {field('zip', 'ZIP code of the home', { inputMode: 'numeric', autoComplete: 'postal-code', maxLength: 5 })}
      <label className="field">What would you like done?<textarea name="message" rows={4} maxLength={4000} /></label>
      <label className="hp" aria-hidden="true">Leave this empty<input name="hr_check" tabIndex={-1} autoComplete="off" /></label>
      {sel && e && <label className="attach"><input type="checkbox" name="attach" autoComplete="off" checked={attach} onChange={() => setAttach(!attach)} /><span>Include my price range: {SERVICE_NAMES[sel.service]}, {sel.size.toLocaleString('en-US')} sq ft, {PRICING[sel.service].tiers.find((t) => t.id === sel.tier)?.name.toLowerCase()}, {usd(e.low)} to {usd(e.high)}</span></label>}
      {rooms.length > 0 && <label className="attach"><input type="checkbox" name="finishes" autoComplete="off" checked={show} onChange={() => setShow(!show)} /><span>Include the finishes I picked. {rooms.map((r) => `${SERVICE_NAMES[r]}: ${tellPicks(r, picked[r]!)}`).join('. ')}</span></label>}
      {error && <p key={answers} className="err" role="alert">{error}</p>}
      <button className="btn" aria-disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Request a quote'}</button>
    </form>
  )
}
