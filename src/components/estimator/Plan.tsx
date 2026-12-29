import type { ReactNode } from 'react'
import type { ServiceId } from '@/lib/pricing'

/**
 * Measured drawing of the chosen layout at the chosen size, in feet, so people can compare it with their own home.
 * Fixtures keep their real size while the room grows around them.
 */
const ft = (v: number) => { const f = Math.floor(v + 0.04), i = Math.round((v - f) * 12); return i > 0 && i < 12 ? `${f}′ ${i}″` : `${f}′` }
const R = (x: number, y: number, w: number, h: number, c = 'fx', r = 0) => <rect key={`${x.toFixed(2)},${y.toFixed(2)},${w.toFixed(2)},${h.toFixed(2)},${c}`} x={x} y={y} width={Math.max(0, w)} height={Math.max(0, h)} rx={r} className={c} />
const L = (d: string, c = 'ln') => <path key={d} d={d} className={c} />
const T = (x: number, y: number, s: string, size = 1) => <text key={`${x.toFixed(1)}${y.toFixed(1)}${s}`} x={x} y={y} style={{ fontSize: size }} className="tx">{s}</text>
/** Door leaf and swing. Hinge at x,y; opens by `a` quadrant. */
const door = (x: number, y: number, w: number, sx: 1 | -1, sy: 1 | -1) => <g key={`d${x}${y}`}>{L(`M${x} ${y}v${sy * w}`, 'dr')}{L(`M${x} ${y + sy * w}A${w} ${w} 0 0 ${sx * sy > 0 ? 0 : 1} ${x + sx * w} ${y}`, 'ln thin')}</g>
const sofa = (x: number, y: number, w: number, d = 3) => <g key={`s${x}${y}`}>{R(x, y, w, d, 'fx', 0.4)}{R(x + 0.6, y + 0.9, w - 1.2, d - 1.1, 'fx', 0.25)}</g>
const toilet = (x: number, y: number) => <g key={`t${x}${y}`}>{R(x, y, 1.6, 0.7, 'fx', 0.1)}<ellipse cx={x + 0.8} cy={y + 1.6} rx={0.68} ry={0.95} className="fx" /></g>
const basin = (x: number, y: number, w: number, n = 1) => <g key={`b${x}${y}`}>{R(x, y, w, 1.8, 'fx hi')}{Array.from({ length: n }, (_, i) => <ellipse key={i} cx={x + (w * (i + 0.5)) / n} cy={y + 0.95} rx={0.72} ry={0.5} className="fx" />)}</g>
const round = (x: number, y: number, r: number, c = 'fx') => <circle key={`c${x}${y}`} cx={x} cy={y} r={r} className={c} />

function rooms(service: ServiceId, layout: string | undefined, size: number): { w: number; h: number; body: ReactNode[]; note: string; open?: boolean } {
  const side = (ratio: number): [number, number] => { const h = Math.sqrt(size / ratio); return [h * ratio, h] }
  const b: ReactNode[] = []
  if (service === 'basement') {
    const [w, h] = side(1.35), c = w * 0.62
    b.push(R(w * 0.46, 0, 3.2, Math.min(9, h * 0.38), 'fx'), ...Array.from({ length: 8 }, (_, i) => L(`M${w * 0.46} ${((i + 1) * Math.min(9, h * 0.38)) / 9}h3.2`, 'ln thin')))
    b.push(sofa(w * 0.12, h * 0.56, 7.5), R(w * 0.12 + 1.5, h * 0.56 - 3, 4.5, 2, 'fx'), R(w * 0.12, 0.05, 7.5, 1.2, 'fx hi'), R(w * 0.12 - 3, h * 0.56 - 2.6, 2.6, 2.6, 'fx', 0.4))
    if (layout === 'open') b.push(R(w * 0.68, h * 0.56, 9, 5, 'fx hi', 0.3), T(w * 0.68 + 4.5, h * 0.56 + 2.9, 'Pool table'), R(w - 3.2, h * 0.1, 2.8, 6, 'fx', 0.3), T(w - 7.5, h * 0.1 + 3.4, 'Treadmill'))
    if (layout !== 'open') b.push(L(`M${c} ${h}V${h * 0.5}H${w}`, 'wl in'), door(c + 1, h * 0.5, 2.6, 1, 1), R(w - 7.2, h - 6.2, 5, 6.1, 'fx', 0.2), R(w - 7, h - 1.3, 2.2, 1, 'fx', 0.2), R(w - 4.6, h - 1.3, 2.2, 1, 'fx', 0.2), T((c + w) / 2, h * 0.5 + 2.2, 'Bedroom'), L(`M${w} ${h * 0.68}v3`, 'wn'))
    if (layout === 'suite') b.push(L(`M${c + (w - c) * 0.42} 0V${h * 0.3}H${w}`, 'wl in'), toilet(w - 2, 0.1), basin(w - 6, 0.1, 3.2), R(c + (w - c) * 0.42 + 0.2, h * 0.3 - 3, Math.min(5, (w - c) * 0.5), 2.8, 'fx'), R(0.05, h - 2.1, 8.5, 2, 'fx hi'), R(0.05, h - 6, 8.5, 1.6, 'fx'), ...[1.4, 4.1, 6.8].map((x) => round(x, h - 6.7, 0.55)), T(4.2, h - 2.9, 'Bar'))
    b.push(L(`M${w * 0.14} 0h6`, 'wn'))
    return { w, h, body: b, note: 'Furniture and stairs are drawn at real size.' }
  }
  if (service === 'bathroom') {
    const [w, h] = side(layout === 'primary' ? 1.3 : 1.6), d = Math.min(2.5, w * 0.35)
    if (layout === 'powder') b.push(toilet(w - 2.4, 0.1), basin(0.3, 0.1, Math.min(3, w - 3)))
    if (layout === 'hall') b.push(R(w - 2.6, 0.05, 2.55, Math.min(5, h - 0.1), 'fx', 0.2), R(w - 2.3, 0.35, 1.95, Math.min(5, h - 0.1) - 0.6, 'fx', 0.8), toilet(w - 5, 0.1), basin(0.3, 0.1, Math.min(4, Math.max(2.2, w - 5.8))))
    if (layout === 'walkin') b.push(R(w - 3.4, 0.05, 3.35, h - 0.1, 'fx tile'), L(`M${w - 3.4} 0v${h * 0.62}`, 'gl'), round(w - 1.7, 1, 0.42), toilet(w - 6, 0.1), basin(0.3, 0.1, Math.min(5, Math.max(2.2, w - 6.8)), w > 11 ? 2 : 1))
    if (layout === 'primary') b.push(R(0.05, 0.05, Math.min(5, w * 0.45), Math.min(4.2, h * 0.46), 'fx tile'), L(`M0 ${Math.min(4.2, h * 0.46)}h${Math.min(5, w * 0.45) * 0.6}`, 'gl'), round(1, 1, 0.42), <rect key="tub" x={w - 5.9} y={0.6} width={5.4} height={2.6} rx={1.2} className="fx hi" />, <rect key="tub2" x={w - 5.6} y={0.9} width={4.8} height={2} rx={0.95} className="fx" />, <g key="v" transform={`translate(${w} ${h - Math.min(6, h * 0.55) - 0.3}) rotate(90)`}>{basin(0, 0.05, Math.min(6, h * 0.55), 2)}</g>, <g key="wc" transform={`translate(0 ${h - 0.3}) rotate(-90)`}>{toilet(0, 0.1)}</g>)
    b.push(door(w * 0.3, h, d, 1, -1))
    return { w, h, body: b, note: 'A standard tub is 5 ft long.' }
  }
  if (service === 'kitchen') {
    const [w, h] = side(1.25), run = (x: number, y: number, l: number, v = false) => R(x, y, v ? 2 : l, v ? l : 2, 'fx hi'), burners = (x: number, y: number) => <g key={`h${x}${y}`}>{R(x, y, 2.5, 2, 'fx')}{[0.7, 1.8].flatMap((a) => [0.6, 1.4].map((q) => <circle key={`${a}${q}`} cx={x + a} cy={y + q} r={0.3} className="fx" />))}</g>
    const top = Math.max(6, w - 0.1); b.push(run(0.05, 0.05, layout === 'open' ? w * 0.86 : top), burners(w * 0.52, 0.05), R(w * 0.24, 0.3, 2.6, 1.4, 'fx', 0.2), R(0.05, 0.05, 2.9, 2.5, 'fx'))
    if (layout === 'l' || layout === 'u' || layout === 'open') b.push(run(w - (layout === 'open' ? w * 0.14 : 0) - 2.05, 2.05, h * 0.5, true))
    if (layout === 'u') b.push(run(0.05, 2.6, h * 0.5, true))
    if (layout === 'open') { const iw = Math.min(8, w * 0.48), ix = (w * 0.86 - 2 - iw) / 2 + 0.5, iy = Math.min(h - 5, 5.6); b.push(R(ix, iy, iw, 3.2, 'fx hi'), ...[0.2, 0.5, 0.8].map((k) => round(ix + iw * k, iy + 4, 0.6)), T(ix + iw / 2, iy + 1.9, 'Island'), L(`M0.2 ${h}H${w - 0.2}`, 'dash')) } else { const r = Math.min(1.8, w * 0.13); if (w * h > 95) b.push(round(w * 0.45, h * 0.68, r), ...[0, 1, 2, 3].map((i) => round(w * 0.45 + Math.cos((i * Math.PI) / 2 + 0.78) * (r + 0.7), h * 0.68 + Math.sin((i * Math.PI) / 2 + 0.78) * (r + 0.7), 0.6))); b.push(door(w * 0.7, h, 2.7, 1, -1)) }
    return { w, h, body: b, open: layout === 'open', note: 'Counters are 2 ft deep.' }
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

function House({ layout = 'two' }: { layout?: string }) {
  const n = { one: 1, two: 2, three: 3, town: 3 }[layout] ?? 2, w = layout === 'town' ? 20 : 40, H = n * 9.5, x = (48 - w) / 2, top = 42 - H, bays = layout === 'town' ? 2 : 5
  return (
    <svg viewBox="0 0 48 46" className="plan" role="img" aria-label={`Front view of a ${n}-storey ${layout === 'town' ? 'townhouse' : 'house'}`}>
      <path d="M1 42H47" className="ln" /><rect x={x} y={top} width={w} height={H} className="room hi" />
      <path d={layout === 'town' ? `M${x - 0.8} ${top}h${w + 1.6}v-1.6h-${w + 1.6}z` : `M${x - 1.6} ${top}L${x + 3} ${top - 7}H${x + w - 3}L${x + w + 1.6} ${top}z`} className="fx" />
      {Array.from({ length: Math.floor(H / 1.1) }, (_, i) => <path key={i} d={`M${x} ${top + (i + 1) * 1.1}h${w}`} className="ln faint" />)}
      {Array.from({ length: n * bays }, (_, i) => { const c = i % bays, r = Math.floor(i / bays), cx = x + (w * (c + 0.5)) / bays, y = top + r * 9.5 + 2.4, isDoor = r === n - 1 && c === (layout === 'town' ? 0 : 2); return isDoor ? <rect key={i} x={cx - 1.7} y={42 - 7} width={3.4} height={7} className="fx dk" /> : <g key={i}><rect x={cx - 1.5} y={y} width={3} height={4.8} className="fx" /><path d={`M${cx} ${y}v4.8M${cx - 1.5} ${y + 2.4}h3`} className="ln thin" /></g> })}
    </svg>
  )
}

export function Plan({ service, layout, size, dims = true }: { service: ServiceId; layout?: string; size: number; dims?: boolean }) {
  if (service === 'powerwash') return <House layout={layout} />
  const { w, h, body, open } = rooms(service, layout, size), stairs = service === 'decking' ? (layout === 'raised' ? 11 : 3) : 0
  const m = Math.max(w, h) * 0.03 + 0.5, fs = Math.max(w + stairs, h) * 0.052, pad = dims ? fs * 2.1 : m, vb = `${-m - (dims ? pad * 0.75 : 0)} ${-m} ${w + stairs + m * 2 + (dims ? pad * 0.75 : 0)} ${h + m * 2 + (dims ? pad * 0.85 : 0)}`
  return (
    <svg viewBox={vb} className="plan" role="img" aria-label={`Plan drawing, about ${ft(w)} by ${ft(h)}`} style={{ '--sw': Math.max(w, h) / 260 } as React.CSSProperties}>
      <rect x={0} y={0} width={w} height={h} className="room" />{body}
      <path d={service === 'decking' ? `M${-m * 0.4} 0H${w + m * 0.4}` : open ? `M0 ${h}V0H${w}V${h}` : `M0 0H${w}V${h}H0z`} className="wl" />
      {service === 'decking' && <path d={`M0 0V${h}H${w}V0`} className="ln" />}
      {dims && <g className="dim"><path d={`M0 ${h + fs * 0.9}H${w}M0 ${h + fs * 0.5}v${fs * 0.8}M${w} ${h + fs * 0.5}v${fs * 0.8}M${-fs * 0.9} 0V${h}M${-fs * 1.3} 0h${fs * 0.8}M${-fs * 1.3} ${h}h${fs * 0.8}`} /><text x={w / 2} y={h + fs * 2.05} style={{ fontSize: fs }}>{ft(w)}</text><text transform={`translate(${-fs * 1.25} ${h / 2}) rotate(-90)`} style={{ fontSize: fs }}>{ft(h)}</text></g>}
    </svg>
  )
}
export const planNote = (service: ServiceId, layout: string | undefined, size: number) => (service === 'powerwash' ? '' : rooms(service, layout, size).note)
