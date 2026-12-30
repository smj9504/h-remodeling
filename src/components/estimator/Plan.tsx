import type { ReactElement, ReactNode } from 'react'
import type { ServiceId } from '@/lib/pricing'

/**
 * Measured drawing of the chosen layout at the chosen size, in feet, so people can compare it with their own home.
 * Fixtures keep their real size while the room grows around them. What does not fit is left out, and the note says so.
 */
const ft = (v: number) => { const f = Math.floor(v + 0.04), i = Math.round((v - f) * 12); return i > 0 && i < 12 ? `${f}′ ${i}″` : `${f}′` }
const R = (x: number, y: number, w: number, h: number, c = 'fx', r = 0) => <rect key={`${x.toFixed(2)},${y.toFixed(2)},${w.toFixed(2)},${h.toFixed(2)},${c}`} x={x} y={y} width={Math.max(0, w)} height={Math.max(0, h)} rx={r} className={c} />
const L = (d: string, c = 'ln') => <path key={d} d={d} className={c} />
const T = (x: number, y: number, s: string) => <text key={`${x.toFixed(1)}${y.toFixed(1)}${s}`} x={x} y={y} className="tx">{s}</text>
/** Door leaf and swing. Hinge at x,y; opens by `a` quadrant. */
const door = (x: number, y: number, w: number, sx: 1 | -1, sy: 1 | -1) => <g key={`d${x}${y}`}>{L(`M${x} ${y}v${sy * w}`, 'dr')}{L(`M${x} ${y + sy * w}A${w} ${w} 0 0 ${sx * sy > 0 ? 0 : 1} ${x + sx * w} ${y}`, 'ln thin')}</g>
const sofa = (x: number, y: number, w: number, d = 3) => <g key={`s${x}${y}`}>{R(x, y, w, d, 'fx', 0.4)}{R(x + 0.6, y + 0.9, w - 1.2, d - 1.1, 'fx', 0.25)}</g>
const toilet = (x: number, y: number) => <g key={`t${x}${y}`}>{R(x, y, 1.6, 0.7, 'fx', 0.1)}<ellipse cx={x + 0.8} cy={y + 1.6} rx={0.68} ry={0.95} className="fx" /></g>
const basin = (x: number, y: number, w: number, n = 1) => <g key={`b${x}${y}`}>{R(x, y, w, 1.8, 'fx hi')}{Array.from({ length: n }, (_, i) => <ellipse key={i} cx={x + (w * (i + 0.5)) / n} cy={y + 0.95} rx={Math.min(0.72, w * 0.38)} ry={0.5} className="fx" />)}</g>
const round = (x: number, y: number, r: number, c = 'fx') => <circle key={`c${x}${y}`} cx={x} cy={y} r={r} className={c} />

function rooms(service: ServiceId, layout: string | undefined, size: number): { w: number; h: number; body: ReactNode[]; note: string; open?: boolean } {
  const side = (ratio: number): [number, number] => { const h = Math.sqrt(size / ratio); return [h * ratio, h] }
  const b: ReactNode[] = []
  if (service === 'basement') {
    const [w, h] = side(1.35), c = w * 0.62, sy = layout === 'suite' ? Math.min(h * 0.56, h - 10.6) : h * 0.56, bx = c + (w - c) * 0.42
    b.push(R(w * 0.46, 0, 3.2, Math.min(9, h * 0.38), 'fx'), ...Array.from({ length: 8 }, (_, i) => L(`M${w * 0.46} ${((i + 1) * Math.min(9, h * 0.38)) / 9}h3.2`, 'ln thin')))
    b.push(sofa(w * 0.12, sy, 7.5), R(w * 0.12 + 1.5, sy - 3, 4.5, 2, 'fx'), R(w * 0.12, 0.05, 7.5, 1.2, 'fx hi'), R(Math.max(0.1, w * 0.12 - 3), sy - 2.6, 2.6, 2.6, 'fx', 0.4))
    if (layout === 'open') b.push(R(w - 3.2, h * 0.1, 2.8, 6, 'fx', 0.3), ...(w > 26.5 ? [T(w * 0.89 - 3.6, h * 0.1 + 3.4, 'Treadmill')] : []), ...(w * 0.32 >= 9.2 ? [R(w * 0.68, h * 0.56, 9, 5, 'fx hi', 0.3), T(w * 0.68 + 4.5, h * 0.56 + 3, 'Pool table')] : []))
    if (layout !== 'open') b.push(L(`M${c} ${h}V${h * 0.5}H${w}`, 'wl in'), door(c + 1, h * 0.5, 2.6, 1, 1), R(w - 7.2, h - 6.2, 5, 6.1, 'fx', 0.2), R(w - 7, h - 1.3, 2.2, 1, 'fx', 0.2), R(w - 4.6, h - 1.3, 2.2, 1, 'fx', 0.2), T((c + w) / 2, h * 0.5 + 2.2, 'Bedroom'), L(`M${w} ${h * 0.68}v3`, 'wn'))
    if (layout === 'suite') b.push(L(`M${bx} 0V${h * 0.3}H${w}`, 'wl in'), L(`M${w - 2.2} ${h * 0.3}h2`, 'op'), toilet(w - 1.8, 0.1), basin(bx + 0.2, 0.1, Math.min(3.2, w - bx - 2.4)), R(bx + 0.2, h * 0.3 - 3, Math.min(5, w - bx - 2.2), 2.8, 'fx tile'), R(0.05, h - 2.1, 8.5, 2, 'fx hi'), R(0.05, h - 6, 8.5, 1.6, 'fx'), ...[1.4, 4.1, 6.8].map((x) => round(x, h - 6.7, 0.55)), T(4.2, h - 2.7, 'Bar'))
    b.push(L(`M${w * 0.14} 0h6`, 'wn'))
    return { w, h, body: b, note: 'Furniture and stairs are drawn at real size.' }
  }
  if (service === 'bathroom') {
    let [w, h] = side(layout === 'primary' ? 1.3 : 1.6), note = ''
    // A 5 ft tub sets the depth of a hall bath: 40 sq ft is the classic 5 × 8
    if (layout === 'hall') { if (h < 5.05) { h = 5.05; w = size / h } note = size < 30 ? 'Too small for a tub, a toilet and a sink. Most hall baths are 35 to 50 sq ft.' : 'A standard tub is 5 ft long.' }
    const d = Math.min(2.5, w * 0.35); let hinge = w * 0.3
    /** Along the back wall from the left: sink, toilet, then the tub or shower that starts at x */
    const row = (x: number, bowls = 1) => { const tx = x - 1.9, v = Math.min(5, tx - 0.5); if (tx > 0) b.push(toilet(tx, 0.1)); if (v > 1.1) b.push(basin(0.25, 0.1, v, v > 4.2 ? bowls : 1)) }
    if (layout === 'powder') { row(w - 0.4); note = `The door is drawn ${Math.round(d * 12)} in wide.` }
    if (layout === 'hall') { hinge = Math.max(0.3, Math.min(hinge, w - 2.7 - d)); b.push(R(w - 2.6, 0.05, 2.55, 5, 'fx', 0.2), R(w - 2.3, 0.35, 1.95, 4.4, 'fx', 0.8)); row(w - 2.6) }
    if (layout === 'walkin') {
      const s = Math.min(3.4, Math.max(2.6, w * 0.38)); b.push(R(w - s, 0.05, s - 0.05, h - 0.1, 'fx tile'), L(`M${w - s} 0v${h * 0.62}`, 'gl'), round(w - s / 2, 1, 0.42)); row(w - s, 2)
      note = size < 30 ? 'Too small for a shower, a toilet and a sink with room to move. Most start at 35 sq ft.' : `The shower is ${ft(s)} wide.`
    }
    if (layout === 'primary') {
      const apart = w >= 9.1, sw = Math.min(5, w * 0.45, w - 6.2), sh = Math.min(4.2, h * 0.46), tub = Math.min(5.4, w - 0.4), tx = w - tub - (apart ? 0.5 : 0.2), low = h - 3.3
      // Below about 65 sq ft the tub stands inside the shower area, as in a real wet room
      if (apart) b.push(R(0.05, 0.05, sw, sh, 'fx tile'), L(`M0 ${sh}h${sw * 0.6}`, 'gl')); else b.push(R(0.05, 0.05, w - 0.1, 2.95, 'fx tile'), L(`M${w * 0.4} 3H${w}`, 'gl'))
      b.push(round(1, 1, 0.42), <rect key="tub" x={tx} y={apart ? 0.6 : 0.2} width={tub} height={2.6} rx={1.2} className="fx hi" />, <rect key="tub2" x={tx + 0.3} y={apart ? 0.9 : 0.5} width={tub - 0.6} height={2} rx={0.95} className="fx" />)
      const v = Math.min(6, low - 0.4); if (v > 1.4) b.push(<g key="v" transform={`translate(${w} ${h - v - 0.3}) rotate(90)`}>{basin(0, 0.05, v, v > 4 ? 2 : 1)}</g>)
      if (low > 1.7) b.push(<g key="wc" transform={`translate(0 ${h - 0.3}) rotate(-90)`}>{toilet(0, 0.1)}</g>)
      hinge = Math.max(hinge, 2.75); note = apart ? 'The tub is 5 ft 5 in long.' : size < 40 ? 'Too small for this layout. A tub and a separate shower need about 65 sq ft.' : 'Under about 65 sq ft the tub and shower share one wet area.'
    }
    // Where a door would swing into the fixtures, a pocket door slides into the wall
    b.push(h - d < 2.8 ? L(`M${hinge} ${h}h${d}`, 'op') : door(hinge, h, Math.min(d, w - hinge - 2), 1, -1))
    return { w, h, body: b, note }
  }
  if (service === 'kitchen') {
    const [w, h] = side(1.25), run = (x: number, y: number, l: number, v = false) => R(x, y, v ? 2 : l, v ? l : 2, 'fx hi'), burners = (x: number, y: number) => <g key={`h${x}${y}`}>{R(x, y, 2.5, 2, 'fx')}{[0.7, 1.8].flatMap((a) => [0.6, 1.4].map((q) => <circle key={`${a}${q}`} cx={x + a} cy={y + q} r={0.3} className="fx" />))}</g>
    const sink = Math.max(3.05, w * 0.24), hob = Math.max(4.85, Math.min(w - 2.6, Math.max(sink + 2.7, w * 0.52))), side2 = Math.max(1.6, Math.min(h * 0.5, h - 4.95))
    b.push(run(0.05, 0.05, w - 0.1), burners(hob, 0.05), R(sink, 0.3, Math.min(2.6, hob - sink - 0.15), 1.4, 'fx', 0.2), R(0.05, 0.05, 2.9, 2.5, 'fx'))
    if (layout === 'l' || layout === 'u' || layout === 'open') b.push(run(w - 2.05, 2.05, layout === 'open' ? h * 0.5 : side2, true))
    if (layout === 'u') b.push(run(0.05, 2.6, h * 0.5, true))
    let note = 'Counters are 2 ft deep.'
    if (layout === 'open') {
      // The island keeps 3 ft clear of the counters, and gets smaller or goes when the room does
      const right = w - 5.05, iw = Math.min(8, w * 0.48, right - 0.4), iy = Math.max(5, Math.min(h - 5, 5.6)), stools = h - iy >= 3.9, id = Math.min(3.2, h - iy - (stools ? 1.8 : 0.4))
      if (iw >= 2.6 && id >= 1.9) b.push(R(right - iw, iy, iw, id, 'fx hi'), ...(stools ? (iw > 5 ? [0.2, 0.5, 0.8] : [0.28, 0.72]).map((k) => round(right - iw + iw * k, iy + id + 0.8, 0.6)) : []), T(right - iw / 2, iy + id / 2 + 0.35, 'Island'))
      else note = 'Too small for an island with 3 ft to walk around it. Most open kitchens start at 80 sq ft.'
      b.push(L(`M0.2 ${h}H${w - 0.2}`, 'dash'))
    } else { const r = Math.min(1.8, w * 0.13); if (w * h > 95) b.push(round(w * 0.45, h * 0.68, r), ...[0, 1, 2, 3].map((i) => round(w * 0.45 + Math.cos((i * Math.PI) / 2 + 0.78) * (r + 0.7), h * 0.68 + Math.sin((i * Math.PI) / 2 + 0.78) * (r + 0.7), 0.6))); b.push(door(Math.min(w * 0.7, w - 2.8), h, 2.7, 1, -1)) }
    return { w, h, body: b, open: layout === 'open', note }
  }
  if (service === 'decking') {
    const [w, h] = side(1.25), n = Math.floor(h / 0.46); b.push(...Array.from({ length: n }, (_, i) => L(`M0 ${(i + 1) * 0.46}h${w}`, 'ln faint')))
    if (layout === 'multi') b.push(R(0, h * 0.58, w, h * 0.42, 'fx level'), T(w * 0.5, h * 0.8, 'Lower level'), L(`M0 ${h * 0.58}h${w}`, 'ln'), L(`M0 ${h * 0.58 + 0.9}h${w}`, 'ln'))
    const steps = layout === 'raised' ? 12 : 3; b.push(...Array.from({ length: steps }, (_, i) => R(w + i * 0.9, h * 0.6, 0.9, 3.6, 'fx')))
    const r = 1.7; b.push(round(w * 0.26, h * 0.3, r), ...[0, 1, 2, 3].map((i) => round(w * 0.26 + Math.cos((i * Math.PI) / 2 + 0.78) * 2.4, h * 0.3 + Math.sin((i * Math.PI) / 2 + 0.78) * 2.4, 0.65))); if (size > 220) b.push(sofa(w * 0.55, h * 0.12, Math.min(6.5, w * 0.36)), R(w * 0.55 + 1, h * 0.12 + 3.8, 3.4, 1.8, 'fx'))
    return { w: w, h, body: b, open: true, note: 'The heavy line is the house. The table seats four.' }
  }
  if (service === 'epoxy') {
    const [w, h] = side(size > 600 ? 1.45 : size > 330 ? 1.05 : 0.62), cars = Math.max(1, Math.round(w / 11)); for (let i = 0; i < cars; i++) { const x = (w * (i + 0.5)) / cars - 3.1, y = Math.max(0.6, (h - 15.4) / 2); b.push(R(x, y, 6.2, 15.4, 'fx', 1.4), R(x + 0.7, y + 4, 4.8, 2.6, 'fx', 0.6), R(x + 0.7, y + 11, 4.8, 1.8, 'fx', 0.6)) }
    b.push(...Array.from({ length: cars }, (_, i) => L(`M${(w * i) / cars + 0.9} ${h}h${w / cars - 1.8}`, 'wn')))
    return { w, h, body: b, note: 'Cars are drawn at 15 ft long.' }
  }
  const [w, h] = side(1.4), n = Math.floor(h / 0.75); for (let i = 0; i < n; i++) { b.push(L(`M0 ${(i + 1) * 0.75}h${w}`, 'ln faint')); for (let q = 0; q * 6 < w; q++) b.push(L(`M${Math.min(w, q * 6 + ((i * 2.4) % 6))} ${i * 0.75}v.75`, 'ln faint')) }
  b.push(sofa(w * 0.1, h * 0.12, 7), R(w * 0.1 + 1.2, h * 0.12 + 3.8, 4.6, 2.2, 'fx'), round(w * 0.74, h * 0.6, 2.4), ...[0, 1, 2, 3, 4, 5].map((i) => round(w * 0.74 + Math.cos(i * 1.047) * 3.2, h * 0.6 + Math.sin(i * 1.047) * 3.2, 0.7)))
  return { w, h, body: b, note: 'The sofa is 7 ft long.' }
}

/** On a card the drawing sits next to its name, so only the large one speaks for itself */
const said = (dims: boolean, label: string) => (dims ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })

function House({ layout = 'two', dims }: { layout?: string; dims: boolean }) {
  const n = { one: 1, two: 2, three: 3, town: 3 }[layout] ?? 2, w = layout === 'town' ? 20 : 40, H = n * 9.5, x = (48 - w) / 2, top = 42 - H, bays = layout === 'town' ? 2 : 5
  return (
    <svg viewBox="0 0 48 46" className="plan" {...said(dims, `Front view of a ${n}-story ${layout === 'town' ? 'townhouse' : 'house'}`)}>
      <path d="M1 42H47" className="ln" /><rect x={x} y={top} width={w} height={H} className="room hi" />
      <path d={layout === 'town' ? `M${x - 0.8} ${top}h${w + 1.6}v-1.6h-${w + 1.6}z` : `M${x - 1.6} ${top}L${x + 3} ${top - 7}H${x + w - 3}L${x + w + 1.6} ${top}z`} className="fx" />
      {Array.from({ length: Math.floor(H / 1.1) }, (_, i) => <path key={i} d={`M${x} ${top + (i + 1) * 1.1}h${w}`} className="ln faint" />)}
      {Array.from({ length: n * bays }, (_, i) => { const c = i % bays, r = Math.floor(i / bays), cx = x + (w * (c + 0.5)) / bays, y = top + r * 9.5 + 2.4, isDoor = r === n - 1 && c === (layout === 'town' ? 0 : 2); return isDoor ? <rect key={i} x={cx - 1.7} y={42 - 7} width={3.4} height={7} className="fx dk" /> : <g key={i}><rect x={cx - 1.5} y={y} width={3} height={4.8} className="fx" /><path d={`M${cx} ${y}v4.8M${cx - 1.5} ${y + 2.4}h3`} className="ln thin" /></g> })}
    </svg>
  )
}

/** Windows and doors cut into the wall line, so they are drawn after it */
const opening = (q: ReactNode) => ['wn', 'op'].includes((q as ReactElement<{ className?: string }>).props.className ?? '')

export function Plan({ service, layout, size, dims = true }: { service: ServiceId; layout?: string; size: number; dims?: boolean }) {
  if (service === 'powerwash') return <House layout={layout} dims={dims} />
  const { w, h, body, open } = rooms(service, layout, size), stairs = service === 'decking' ? (layout === 'raised' ? 11 : 3) : 0
  const m = Math.max(w, h) * 0.03 + 0.5, fs = Math.max(w + stairs, h) * 0.052, pad = dims ? fs * 2.1 : m, vb = `${-m - (dims ? pad * 0.75 : 0)} ${-m} ${w + stairs + m * 2 + (dims ? pad * 0.75 : 0)} ${h + m * 2 + (dims ? pad * 0.85 : 0)}`
  return (
    <svg viewBox={vb} className={dims ? 'plan' : 'plan small'} {...said(dims, `Plan drawing, about ${ft(w)} by ${ft(h)}`)} style={{ '--fs': `${fs * 0.8}px` } as React.CSSProperties}>
      <rect x={0} y={0} width={w} height={h} className="room" />{body.filter((q) => !opening(q))}
      <path d={service === 'decking' ? `M${-m * 0.4} 0H${w + m * 0.4}` : open ? `M0 ${h}V0H${w}V${h}` : `M0 0H${w}V${h}H0z`} className="wl" />
      {body.filter(opening)}
      {service === 'decking' && <path d={`M0 0V${h}H${w}V0`} className="ln" />}
      {dims && <g className="dim"><path d={`M0 ${h + fs * 0.9}H${w}M0 ${h + fs * 0.5}v${fs * 0.8}M${w} ${h + fs * 0.5}v${fs * 0.8}M${-fs * 0.9} 0V${h}M${-fs * 1.3} 0h${fs * 0.8}M${-fs * 1.3} ${h}h${fs * 0.8}`} /><text x={w / 2} y={h + fs * 2.05} style={{ fontSize: fs }}>{ft(w)}</text><text transform={`translate(${-fs * 1.25} ${h / 2}) rotate(-90)`} style={{ fontSize: fs }}>{ft(h)}</text></g>}
    </svg>
  )
}
export const planNote = (service: ServiceId, layout: string | undefined, size: number) => (service === 'powerwash' ? '' : rooms(service, layout, size).note)
