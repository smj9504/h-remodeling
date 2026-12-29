'use client'
import Image from 'next/image'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { image } from '@/content/renders'
import { ADDONS, CHAPTERS, type Style } from '@/content/site'
import { available, defaults, estimate, fromQuery, normalize, toQuery, usd, type Selection } from '@/lib/estimate'
import { PRICING, type ServiceId } from '@/lib/pricing'
import { Plan, planNote } from './Plan'
import { publishSelection } from './selection'

const NAMES: Record<ServiceId, string> = { basement: 'Basement', bathroom: 'Bathroom', kitchen: 'Kitchen', decking: 'Deck', sanding: 'Floor sanding', powerwash: 'Power washing', epoxy: 'Garage epoxy' }
const ORDER = Object.keys(NAMES) as ServiceId[]
const stylesOf = (id: ServiceId): Style[] => CHAPTERS.find((c) => c.id === id)?.styles ?? []
const sceneOf = (id: ServiceId) => ADDONS.find((a) => a.service === id)?.scene
const picture = (s: Selection) => image(sceneOf(s.service) ? `${sceneOf(s.service)}-after` : `${s.service}-${s.style}`)

function start(service: ServiceId): Selection {
  const first = stylesOf(service)[0], d = defaults(service)
  return first ? applyStyle(d, first) : d
}
/** Picking a picture also picks the finish level (and layout) it shows. Both can be changed afterwards. */
function applyStyle(s: Selection, st: Style): Selection {
  const layout = st.layout ?? s.layout, l = PRICING[s.service].layouts.find((q) => q.id === layout)
  return normalize({ ...s, style: st.id, tier: st.tier, layout, extras: st.extras ?? {}, size: l?.typical ?? s.size })
}

/** Shared links and the "See a price range" buttons carry a selection in the address. */
function FromAddress({ only, open }: { only?: ServiceId; open(s: Selection): void }) {
  const query = useSearchParams().toString()
  useEffect(() => { const q = new URLSearchParams(query), v = fromQuery(q); if (v && (!only || v.service === only)) open(q.has('tier') ? v : start(v.service)) }, [query, only, open])
  return null
}

export function Estimator({ only, initial }: { only?: ServiceId; initial?: ServiceId }) {
  const [s, setS] = useState<Selection>(() => start(only ?? initial ?? 'basement')), [copied, setCopied] = useState(false)
  useEffect(() => publishSelection(s), [s])

  const m = PRICING[s.service], e = useMemo(() => estimate(s), [s]), styles = stylesOf(s.service), pic = picture(s), set = (p: Partial<Selection>) => { setCopied(false); setS((q) => normalize({ ...q, ...p })) }
  const mark = m.size.marks.reduce((a, b) => (Math.abs(b.size - s.size) < Math.abs(a.size - s.size) ? b : a)), style = styles.find((q) => q.id === s.style)
  let n = 0; const Step = ({ children }: { children: string }) => <legend><b>{++n}</b>{children}</legend>
  const share = async () => { const url = `${location.origin}${location.pathname}?${toQuery(s)}#estimate`; try { await navigator.clipboard.writeText(url); setCopied(true) } catch { prompt('Copy this link', url) } }

  return (
    <div className="est">
      <Suspense><FromAddress only={only} open={setS} /></Suspense>
      {!only && <div className="est-services" role="group" aria-label="Project">{ORDER.map((id) => <button key={id} type="button" aria-pressed={id === s.service} onClick={() => { setCopied(false); setS(start(id)) }}>{NAMES[id]}</button>)}</div>}
      <div className="est-body">
        <div className="est-steps">
          {styles.length > 0 && <fieldset><Step>Which picture is closest to what you want?</Step>
            <div className="cards pics" data-n={styles.length}>{styles.map((q) => { const im = image(`${s.service}-${q.id}`); return (
              <label key={q.id} className="card"><input type="radio" name="style" checked={q.id === s.style} onChange={() => { setCopied(false); setS(applyStyle(s, q)) }} />{im ? <Image src={im.src} width={im.width} height={im.height} alt={`${q.name} ${NAMES[s.service].toLowerCase()} (3D visualization)`} sizes="(min-width: 1000px) 22vw, 50vw" placeholder="blur" blurDataURL={im.blurDataURL} /> : <span className="ph" />}<strong>{q.name}</strong><small>{q.about}</small></label>) })}</div></fieldset>}
          {m.layouts.length > 0 && <fieldset><Step>{s.service === 'powerwash' ? 'What does your home look like?' : 'Which layout is closest to yours?'}</Step>
            <div className="cards plans" data-n={m.layouts.length}>{m.layouts.map((l) => <label key={l.id} className="card"><input type="radio" name="layout" checked={l.id === s.layout} onChange={() => set({ layout: l.id, ...(l.typical ? { size: l.typical } : {}) })} /><Plan service={s.service} layout={l.id} size={l.typical ?? m.size.start} dims={false} /><strong>{l.name}</strong><small>{l.about}</small></label>)}</div></fieldset>}
          <fieldset className="size"><Step>About how big is it?</Step>
            <div className="size-row"><div className="size-plan"><Plan service={s.service} layout={s.layout} size={s.size} /></div>
              <div><p className="size-now"><output>{s.size.toLocaleString('en-US')}</output> sq ft<small>{mark.label}{Math.abs(mark.size - s.size) > m.size.step * 2 ? (s.size > mark.size ? ', or a bit larger' : ', or a bit smaller') : ''}</small></p>
                <input type="range" aria-label={m.size.what} min={m.size.min} max={m.size.max} step={m.size.step} value={s.size} aria-valuetext={`${s.size} square feet`} onChange={(ev) => set({ size: +ev.target.value })} />
                <div className="marks">{m.size.marks.map((q) => <button key={q.size} type="button" aria-pressed={q.size === s.size} onClick={() => set({ size: q.size })}>{q.label}<small>{q.size.toLocaleString('en-US')} sq ft</small></button>)}</div>
                <p className="hint">{planNote(s.service, s.layout, s.size)}</p></div></div></fieldset>
          <fieldset><Step>{sceneOf(s.service) ? 'What should it include?' : 'What level of finish?'}</Step>
            <div className="tiers">{m.tiers.map((t) => <label key={t.id} className="tier"><input type="radio" name="tier" checked={t.id === s.tier} onChange={() => set({ tier: t.id })} /><strong>{t.name}{style?.tier === t.id && <em>As pictured</em>}</strong><span>{t.includes}</span></label>)}</div></fieldset>
          <fieldset><Step>Anything else?</Step>
            <div className="extras">{m.extras.filter((x) => available(x, s)).map((x) => { const on = !!s.extras[x.id]; return (
              <div key={x.id} className="extra"><label><input type="checkbox" checked={on} onChange={() => { const q = { ...s.extras }; if (on) delete q[x.id]; else q[x.id] = x.count?.start ?? 1; set({ extras: q }) }} /><span>{x.name}</span></label>
                {on && x.count && <label className="count"><input type="number" inputMode="numeric" aria-label={`${x.name}: ${x.count.unit}`} min={x.count.min} max={x.count.max} step={x.count.step ?? 1} defaultValue={s.extras[x.id]} onChange={(ev) => { if (+ev.target.value >= x.count!.min) set({ extras: { ...s.extras, [x.id]: +ev.target.value } }) }} />{x.count.unit}</label>}</div>) })}</div></fieldset>
        </div>
        <aside className="est-result">
          {pic && <Image key={pic.src} src={pic.src} width={pic.width} height={pic.height} alt="" sizes="(min-width: 1000px) 34vw, 100vw" placeholder="blur" blurDataURL={pic.blurDataURL} />}
          <div className="est-price"><p className="est-what">{[style?.name, e.layout?.name, `${s.size.toLocaleString('en-US')} sq ft`].filter(Boolean).join(', ')}</p>
            <p className="est-range" aria-live="polite">{usd(e.low)} <i>to</i> {usd(e.high)}</p>
            {e.lines.length > 1 && <ul>{e.lines.map((l) => <li key={l.label}><span>{l.label}</span><span>{usd(l.range[0])} to {usd(l.range[1])}</span></li>)}</ul>}
            <p className="hint">A planning range based on published local prices. Your quote depends on what we find on site.</p>
            <p className="acts"><a className="btn" href="#quote">Ask for a real quote</a><button type="button" className="btn ghost" onClick={share}>{copied ? 'Link copied' : 'Copy link'}</button></p></div>
        </aside>
      </div>
    </div>
  )
}
