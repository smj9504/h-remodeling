'use client'
import Image from 'next/image'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import { image } from '@/content/renders'
import { ADDONS, SERVICE_NAMES as NAMES } from '@/content/site'
import { asked, asPicked, materialFor, opening, pickStyle, pricedParts, readSaved, resume, selected, stylesOf, type Choice, type Saved } from '@/lib/choice'
import { available, estimate, fromQuery, included, toQuery, usd, type Selection } from '@/lib/estimate'
import { isRoom, withoutPicks, withPicks, type Finishes } from '@/lib/finishes'
import { PRICING, type Extra, type ServiceId } from '@/lib/pricing'
import { Plan, planNote } from './Plan'
import { askPicker, publishAsked, publishSelection, readFinishes, watchSelection } from './selection'

const NOTHING: Finishes = {}
const ORDER = Object.keys(NAMES) as ServiceId[]
const sceneOf = (id: ServiceId) => ADDONS.find((a) => a.service === id)?.scene
const picture = (s: Selection) => image(sceneOf(s.service) ? `${sceneOf(s.service)}-after` : `${s.service}-${s.style}`)

/** Each page with the tool keeps its own answers. Storage can be switched off, and the tool works without it. */
const saved = {
  read: (page: string) => readSaved(saved.raw(page)),
  write: (page: string, v: Saved) => saved.put(page, JSON.stringify(v)),
  raw: (page: string) => { try { return sessionStorage.getItem('prices ' + page) } catch { return null } },
  put: (page: string, text: string | null) => { try { if (text === null) sessionStorage.removeItem('prices ' + page); else sessionStorage.setItem('prices ' + page, text) } catch { /* private mode */ } },
}
/** Shared links and the "See a price range" buttons carry a selection in the address. */
function FromAddress({ only, open }: { only?: ServiceId; open: Dispatch<SetStateAction<Choice>> }) {
  const query = withoutPicks(useSearchParams().toString()) // Trying another finish changes the address too, but not the price
  useEffect(() => { const v = fromQuery(new URLSearchParams(query)), was = saved.read(only ?? 'home'); open((now) => resume(query, v && (!only || v.service === only) ? v : null, now, was)) }, [query, only, open])
  return null
}

export function Estimator({ only, initial }: { only?: ServiceId; initial?: ServiceId }) {
  const [c, setC] = useState(() => opening(only ?? initial ?? 'basement')), [copied, setCopied] = useState(false), picked = useSyncExternalStore(watchSelection, readFinishes, () => NOTHING), room = isRoom(c.service) ? picked[c.service] : undefined
  const s = useMemo(() => selected(asPicked(c, room)), [c, room]), says = JSON.stringify(asked(c)), page = only ?? 'home', held = useRef({ c, text: null as string | null })
  // Until the visitor has chosen something there is nothing to send with the quote form
  useEffect(() => publishSelection(c.untouched ? null : s), [c, s])
  useEffect(() => { if (!c.untouched) saved.write(page, { query: withoutPicks(location.search), now: c.service, all: { ...saved.read(page)?.all, [c.service]: c } }) }, [c, page])
  useEffect(() => publishAsked(JSON.parse(says)), [says])
  useEffect(() => () => { publishSelection(null); publishAsked(NOTHING) }, [])

  const change = (p: Partial<Omit<Choice, 'own'>> & { own?: Choice['own'] }) => { setCopied(false); setC((q) => ({ ...q, ...p, own: { ...q.own, ...p.own }, untouched: false })) }
  const tick = (x: Extra, n: number) => {
    const p = pricedParts(s.service).find((p) => p.id === x.id); if (p && isRoom(s.service)) askPicker(s.service, p.id, materialFor(p, n > 0))
    change({ extras: { ...c.extras, [x.id]: n } })
  }
  // The address follows the button, so a price link further up the page opens its service again when it is used twice
  const service = (id: ServiceId) => { setCopied(false); setC(saved.read('home')?.all[id] ?? opening(id)); history.replaceState(null, '', `?${withPicks(`service=${id}`, readFinishes())}#estimate`) }
  const m = PRICING[s.service], e = useMemo(() => estimate(s), [s]), styles = stylesOf(s.service), pic = picture(s)
  const mark = m.size.marks.reduce((a, b) => (Math.abs(b.size - s.size) < Math.abs(a.size - s.size) ? b : a)), style = styles.find((q) => q.id === s.style)
  const rough = (v: number) => { const by = Math.max(5, m.round / 10); return Math.round(v / by) * by }
  let n = 0; const step = (text: string) => <legend><b>{++n}</b>{text}</legend>
  const share = async () => { const url = `${location.origin}${location.pathname}?${toQuery({ ...s, finishes: isRoom(s.service) ? readFinishes()[s.service] : undefined })}#estimate`; try { await navigator.clipboard.writeText(url); setCopied(true) } catch { prompt('Copy this link', url) } }

  return (
    <div className="est">
      <Suspense><FromAddress only={only} open={setC} /></Suspense>
      {!only && <div className="est-services" role="group" aria-label="Project">{ORDER.map((id) => <button key={id} type="button" aria-pressed={id === s.service} onClick={() => service(id)}>{NAMES[id]}</button>)}</div>}
      <div className="est-body">
        <div className="est-steps">
          {styles.length > 0 && <fieldset>{step('Which picture is closest to what you want?')}
            <div className="cards pics" data-n={styles.length}>{styles.map((q) => { const im = image(`${s.service}-${q.id}`); return (
              <label key={q.id} className="card"><input type="radio" autoComplete="off" name="style" checked={q.id === s.style} onChange={() => { setCopied(false); setC(pickStyle(c, q)) }} />{im ? <Image src={im.src} width={im.width} height={im.height} alt="" sizes="(min-width: 1000px) 22vw, 50vw" placeholder="blur" blurDataURL={im.blurDataURL} /> : <span className="ph" />}<strong>{q.name}</strong><small>{q.about}</small></label>) })}</div><p className="hint">These are 3D renderings, not photos of our jobs.</p></fieldset>}
          {m.layouts.length > 0 && <fieldset>{step(s.service === 'powerwash' ? 'What does your home look like?' : s.service === 'decking' ? 'What kind of deck do you want?' : 'Which layout do you want?')}
            <div className="cards plans" data-n={m.layouts.length}>{m.layouts.map((l) => <label key={l.id} className="card"><input type="radio" autoComplete="off" name="layout" checked={l.id === s.layout} onChange={() => change({ own: { layout: l.id } })} /><Plan service={s.service} layout={l.id} size={l.typical ?? m.size.start} dims={false} /><strong>{l.name}</strong><small>{l.about}</small></label>)}</div></fieldset>}
          <fieldset className="size">{step('About how big is it?')}
            <div className="size-row"><div className="size-plan"><Plan service={s.service} layout={s.layout} size={s.size} /></div>
              <div><p className="size-now"><output>{s.size.toLocaleString('en-US')}</output> sq ft<small>{mark.label}{Math.abs(mark.size - s.size) > (/\d/.test(mark.label) ? 0 : m.size.step * 2) ? (s.size > mark.size ? ', or larger' : ', or smaller') : ''}</small></p>
                <input type="range" autoComplete="off" aria-label={m.size.what} min={m.size.min} max={m.size.max} step={m.size.step} value={s.size} aria-valuetext={`${s.size} square feet`} onPointerDown={() => { held.current = { c, text: saved.raw(page) } }} onPointerCancel={() => { setC(held.current.c); saved.put(page, held.current.text) }} onChange={(ev) => change({ own: { size: +ev.target.value } })} />
                <div className="marks">{m.size.marks.map((q) => <button key={q.size} type="button" aria-pressed={q.size === s.size} onClick={() => change({ own: { size: q.size } })}>{q.label}<small>{q.size.toLocaleString('en-US')} sq ft</small></button>)}</div>
                <p className="hint">{planNote(s.service, s.layout, s.size)}</p></div></div></fieldset>
          <fieldset>{step(sceneOf(s.service) ? 'What should it include?' : 'What level of finish?')}
            <div className="tiers">{m.tiers.map((t) => <label key={t.id} className="tier"><input type="radio" autoComplete="off" name="tier" checked={t.id === s.tier} onChange={() => change({ tier: t.id })} /><strong>{t.name}{style?.tier === t.id && <em>Finish in your picture</em>}</strong><span>{t.includes}</span></label>)}</div></fieldset>
          <fieldset>{step('Anything else?')}
            <div className="extras">{m.extras.filter((x) => available(x, s) || included(x, s)).map((x) => { const has = included(x, s), on = has ? s.extras[x.id] !== 0 : !!s.extras[x.id]; return has ? (
              <div key={x.id} className="extra"><label><input type="checkbox" autoComplete="off" checked={on} disabled={!x.optional} onChange={() => tick(x, on ? 0 : 1)} /><span>{x.name}<small>{on ? 'Included in' : 'Left out of'} {e.tier.name}</small></span></label></div>) : (
              <div key={x.id} className="extra"><label><input type="checkbox" autoComplete="off" checked={on} onChange={() => tick(x, on ? 0 : x.count?.start ?? 1)} /><span>{x.name}</span></label>
                {on && x.count && <label className="count"><input type="number" autoComplete="off" inputMode="numeric" aria-label={`${x.name}: ${x.count.unit}`} min={x.count.min} max={x.count.max} step={x.count.step ?? 1} defaultValue={s.extras[x.id]} onChange={(ev) => { if (+ev.target.value > 0) change({ extras: { ...c.extras, [x.id]: +ev.target.value } }) }} onBlur={(ev) => { ev.target.value = String(s.extras[x.id]) }} />{x.count.unit}, {x.count.min} to {x.count.max}</label>}</div>) })}</div></fieldset>
        </div>
        <aside className="est-result">
          {pic && <Image key={pic.src} src={pic.src} width={pic.width} height={pic.height} alt="" sizes="(min-width: 1000px) 34vw, 100vw" placeholder="blur" blurDataURL={pic.blurDataURL} />}
          {pic && <p className="est-note">3D rendering, not a real project</p>}
          <div className="est-price"><p className="est-range" aria-live="polite"><small>Planning range</small>{usd(e.low)} <i>to</i> {usd(e.high)}</p><Link className="btn" href="#quote" onClick={() => publishSelection(s)}>Ask for a real quote</Link></div>
          <div className="est-more"><p className="est-what">{[style?.name, e.layout?.name, `${s.size.toLocaleString('en-US')} sq ft`].filter(Boolean).join(', ')}</p>
            {e.lines.length > 1 && <div className="est-lines"><p>Roughly made up of</p><ul>{e.lines.map((l) => <li key={l.label}><span>{l.label}</span><span>{usd(rough(l.range[0]))} to {usd(rough(l.range[1]))}</span></li>)}</ul></div>}
            {style?.apart && <p>{style.apart}</p>}
            <p className="hint">Based on published local prices. Your quote depends on what we find on site.</p>
            <button type="button" className="btn ghost" onClick={share}>{copied ? 'Link copied' : 'Copy link'}</button></div>
        </aside>
      </div>
    </div>
  )
}
