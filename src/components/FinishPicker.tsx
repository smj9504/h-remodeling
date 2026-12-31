'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { AROUND, type RoomId } from '@/content/finishes'
import { layers, wideLayers } from '@/content/renders'
import { SERVICE_NAMES } from '@/content/site'
import { partsOf, picksIn, stackOf, starting, tellPicks, withPicks, type Finishes, type Picks } from '@/lib/finishes'
import { onAsk, publishFinishes, readAsked, watchSelection } from './estimator/selection'
import { LookAround } from './LookAround'

const NOTHING: Finishes = {}
/** On a phone the picture is as wide as the screen, but its fine pixels gain nothing from the large file, so it asks for a little less */
const SIZES = '(min-width: 1000px) 60vw, 66vw', FADE = 380
/** The screen shows about a fifth of a wide picture at a time */
const WIDE = '(min-width: 1000px) 280vw, 320vw'

/** Pictures being fetched ahead, kept so that the browser does not let go of them */
const ahead = new Map<string, HTMLImageElement>()
function fetchAhead(room: RoomId, name: string, soon = false, wide = false): HTMLImageElement {
  const key = `${room}${wide ? '-around' : ''}/${name}`, had = ahead.get(key); if (had) return had
  const { src, srcSet } = (wide ? wideLayers(room) : layers(room))!.picture(name), im = new Image(); im.fetchPriority = soon ? 'high' : 'low'; im.onerror = () => ahead.delete(key); im.sizes = wide ? WIDE : SIZES; im.srcset = srcSet; im.src = src
  ahead.set(key, im); return im
}

interface Sheet { key: number; id: string; again: number; shown: boolean }
/**
 * The room put together from its pictures (`id`: their names, from the bottom up), and on top of it the next one, which stays out of sight until
 * all of it is here. The old one lies underneath until the new one covers it, so nothing blinks and nothing changes piece by piece.
 */
function Stack({ room, id, again, onSettled }: { room: RoomId; id: string; again: number; onSettled: (id: string, ok: boolean) => void }) {
  const [sheets, setSheets] = useState<Sheet[]>([{ key: 0, id, again, shown: false }]), top = sheets[sheets.length - 1]
  if (top.id !== id || top.again !== again) setSheets([...sheets.filter((s) => s.shown), { key: top.key + 1, id, again, shown: false }])
  const show = async (el: HTMLElement, { key, id }: Sheet) => {
    const ok = (await Promise.all([...el.querySelectorAll('img')].map((im) => im.decode().then(() => true, () => im.complete && im.naturalWidth > 0)))).every(Boolean)
    if (!el.isConnected) return
    onSettled(id, ok); if (!ok) return
    setSheets((all) => all.map((s) => (s.key === key ? { ...s, shown: true } : s)))
    setTimeout(() => setSheets((all) => all.slice(Math.max(0, all.findIndex((s) => s.key === key)))), FADE + 60)
  }
  return <>{sheets.map((s) => <div key={s.key} className={s.shown ? 'fin-stack shown' : 'fin-stack'} ref={(el) => { if (el && !el.dataset.on) { el.dataset.on = '1'; void show(el, s) } }}>
    {s.id.split(' ').map((n, i) => { const p = layers(room)!.picture(n); return <img key={n} data-layer={i ? n : undefined} sizes={SIZES} srcSet={p.srcSet} src={p.src} alt="" decoding="async" /> })}</div>)}</>
}

/** The address keeps the picks. It is read once the page runs, and again when a link or the Back button changes it. */
function FromAddress({ open }: { open: () => void }) { const query = useSearchParams().toString(); useEffect(open, [query, open]); return null }

export function FinishPicker({ rooms, home }: { rooms: RoomId[]; home: boolean }) {
  const [room, setRoom] = useState(rooms[0]), [picked, setPicked] = useState<Finishes>({}), [at, setAt] = useState(0), [copied, setCopied] = useState(false)
  const [read, setRead] = useState(false), [near, setNear] = useState(false), [settled, setSettled] = useState<Partial<Record<RoomId, string>>>({}), [lost, setLost] = useState(false), [again, setAgain] = useState(0)
  const [turning, setTurning] = useState(false), [seen, setSeen] = useState(''), [flatOnly, setFlatOnly] = useState(false) // looking around, and the pictures on show there
  const asked = useSyncExternalStore(watchSelection, readAsked, () => NOTHING) // The shower niche can also be left out in the price tool
  const box = useRef<HTMLDivElement>(null), mine = useRef(picked), set = layers(room)!, parts = partsOf(room), now: Picks = { ...starting(room), ...asked[room], ...picked[room] }, id = stackOf(room, now).join(' ')
  const spot = wideLayers(room) && AROUND[room], around = turning && !!spot && !flatOnly

  const open = useCallback(() => {
    const link = picksIn(location.search), had = mine.current, next = { ...had }; for (const r of rooms) if (link.picked[r]) next[r] = link.picked[r]
    if (withPicks('', next) !== withPicks('', had)) { mine.current = next; setPicked(next) } setRead(true)
    if (link.last && rooms.includes(link.last) && !rooms.some((r) => had[r])) setRoom(link.last)
    // A price link further down the page leaves the picks out of the address: put them back
    if (rooms.some((r) => next[r] && !link.picked[r])) history.replaceState(null, '', `?${withPicks(location.search, next, link.last)}${location.hash}`)
  }, [rooms])
  useEffect(() => { for (const r of rooms) publishFinishes(r, picked[r] ?? null) }, [picked, rooms])
  useEffect(() => () => { for (const r of rooms) publishFinishes(r, null) }, [rooms])
  // The layers wait until the section is about a screen away
  useEffect(() => { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); o.disconnect() } }, { rootMargin: '120% 0px' }); o.observe(box.current!); return () => o.disconnect() }, [])
  // What one more pick can change comes after the picture on show, unless the visitor saves data
  const ready = near && read, here = ready && settled[room] === id
  const next = (part: string, option: string, soon?: boolean) => { for (const n of stackOf(room, { ...now, [part]: option })) { if (around) fetchAhead(room, n, soon, true); fetchAhead(room, n, soon) } }
  useEffect(() => { if (here && (!around || seen === id) && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) for (const p of parts) for (const o of p.options) next(p.id, o.id) }) // names fetched before are skipped at once
  const load = useCallback((name: string) => fetchAhead(room, name, true, true), [room]), onSeen = useCallback((id: string, ok: boolean) => { setSeen(id); if (!ok) setLost(true) }, []), onFlat = useCallback(() => setFlatOnly(true), []), turn = () => { setTurning(!around); setSeen(''); setLost(false) }
  const onSettled = useCallback((id: string, ok: boolean) => { setSettled((s) => ({ ...s, [room]: id })); if (!ok) setLost(true) }, [room])
  const pick = (part: string, id: string) => {
    // From the first pick on the whole room counts: it is what the visitor sees
    const next = { ...mine.current, [room]: { ...now, [part]: id } }; mine.current = next; setPicked(next); setCopied(false); setLost(false)
    history.replaceState(null, '', `?${withPicks(location.search, next, room)}#finishes`)
  }
  useEffect(() => onAsk((r, part, id) => {
    const had = mine.current[r]; if (!rooms.includes(r) || !had) return
    const next = { ...mine.current, [r]: { ...had, [part]: id } }; mine.current = next; setPicked(next); setCopied(false)
    history.replaceState(null, '', `?${withPicks(location.search, next, r)}${location.hash}`)
  }), [rooms])
  const enter = (r: RoomId) => { setRoom(r); setAt(0); setTurning(false); setSeen(''); setLost(false); setCopied(false) }
  const arrows = (e: KeyboardEvent) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!by) return; e.preventDefault(); const r = rooms[(rooms.indexOf(room) + by + rooms.length) % rooms.length]; enter(r); document.getElementById(`finish-tab-${r}`)?.focus() }
  const share = async () => { const url = `${location.origin}${location.pathname}?${withPicks('', { [room]: now })}#finishes`; try { await navigator.clipboard.writeText(url); setCopied(true) } catch { prompt('Copy this link', url) } }
  const base = set.picture('base'), tabs = rooms.length > 1

  return (
    <div className="fin" ref={box}>
      <Suspense><FromAddress open={open} /></Suspense>
      {tabs && <div className="fin-rooms" role="tablist" aria-label="Room" onKeyDown={arrows}>{rooms.map((r) => <button key={r} type="button" role="tab" id={`finish-tab-${r}`} aria-controls="finish-room" aria-selected={r === room} tabIndex={r === room ? 0 : -1} onClick={() => enter(r)}>{SERVICE_NAMES[r]}</button>)}</div>}
      <div className="fin-room" {...(tabs ? { id: 'finish-room', role: 'tabpanel', 'aria-labelledby': `finish-tab-${room}` } : {})}>
        <div className={parts.length > 5 ? 'fin-bar many' : 'fin-bar'}>
          <div className="fin-parts" role="group" aria-label="Part of the room">{parts.map((p, i) => <button key={p.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>{p.name}</button>)}</div>
          {parts.map((p, i) => <fieldset key={`${room}-${p.id}`} data-on={i === at || undefined} style={{ flexGrow: p.options.length }}><legend>{p.name}</legend><div className="swatches">{p.options.map((o) => (
            <label key={o.id} className="swatch" onPointerEnter={() => next(p.id, o.id, true)} onFocus={() => next(p.id, o.id, true)}>
              <input type="radio" autoComplete="off" name={`finish-${room}-${p.id}`} checked={now[p.id] === o.id} onChange={() => pick(p.id, o.id)} /><i style={{ backgroundImage: `url(${set.sample(`${p.id}-${o.id}`)})` }} /><span>{o.name}</span></label>))}</div></fieldset>)}
        </div>
        <div className="fin-view">
          <div className="fin-picture" role="img" aria-label={`${SERVICE_NAMES[room]} with ${tellPicks(room, now)}, 3D rendering`} aria-busy={ready && (around ? seen : settled[room]) !== id} style={{ aspectRatio: `${set.width} / ${set.height}`, backgroundImage: `url(${set.blur})` }}>
            <img key={room} className="shown" sizes={SIZES} srcSet={base.srcSet} src={base.src} width={set.width} height={set.height} alt="" loading="lazy" decoding="async" />
            {ready && <Stack key={room} room={room} id={id} again={again} onSettled={onSettled} />}
          </div>
          {around && <LookAround key={room} spot={spot} id={id} again={again} load={load} onSettled={onSeen} onFail={onFlat} />}
          {ready && spot && !flatOnly && <button type="button" className="fin-look" aria-pressed={around} aria-busy={around && !seen} onClick={turn}>{around ? (seen ? 'Back to still view' : 'Loading…') : 'Look around'}</button>}
        </div>
        <div className="fin-side">
          {lost && <p className="err" role="alert">Part of the picture did not load. <button type="button" className="plain" onClick={() => { setLost(false); setAgain(again + 1) }}>Try again</button></p>}
          <p className="fin-note">3D rendering, not a real project</p>
          <dl>{parts.map((p) => <div key={p.id}><dt>{p.name}</dt><dd>{p.options.find((o) => o.id === now[p.id])!.name}</dd></div>)}</dl>
          <p className="hint">Colors look different on a screen. Check a real sample before you choose.</p>
          <p className="acts"><Link className="btn" href={home ? `/?${withPicks(`service=${room}`, picked, room)}#estimate` : '#estimate'}>See a price range</Link><button type="button" className="btn ghost" onClick={share}>{copied ? 'Link copied' : 'Copy link'}</button></p>
        </div>
      </div>
    </div>
  )
}
