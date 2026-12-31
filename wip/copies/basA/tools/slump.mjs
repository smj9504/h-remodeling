// node tools/slump.mjs [name …] : lets the insulation blankets of the basement fall off the wall, fold, roll and slump over each other, and writes down how they came to rest (src/three/kit/slumped.ts, read by `blanket` in kit/blanket).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const H = 0.03, T = 0.04, OUT = 'src/three/kit/slumped.ts'
const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const noise = (seed) => { const r = rng(seed * 131 + 7), k = Array.from({ length: 10 }, (_, i) => [(r() - 0.5) * (3 + 1.6 * i), (r() - 0.5) * (3 + 1.6 * i), r() * 6.28, 1 / (1 + 0.45 * i)]); return (x, y) => k.reduce((a, [p, q, o, w]) => a + w * Math.sin(p * x + q * y + o), 0) / 3.2 }
// block walls and the foot of the drain in the corner, in metres of the room
const WALL_X = -4.262, WALL_Z = -3.912, PIPE = [-4.205, -3.67, 0.05]

/** One blanket: `w` across, `l` long. `start(x, y)` is where each point begins, the face (+n) is to the left of x cross y. `hold`: grips [from step, to step, who(x, y), where to (metres moved, by share of the time)] */
function fall(name, o, still) {
  const nu = Math.round(o.w / H), nv = Math.round(o.l / H), n = (nu + 1) * (nv + 1), du = o.w / nu, dv = o.l / nv, P = new Float64Array(n * 3), O = new Float64Array(n * 3), id = (i, j) => j * (nu + 1) + i, N = o.steps ?? 420, r = rng(o.seed * 53 + 1), t0 = o.t ?? T
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = o.start(i * du, j * dv), q = id(i, j) * 3; for (let e = 0; e < 3; e++) P[q + e] = p[e] + (r() - 0.5) * 0.002 } O.set(P)
  const A = [], B = [], D = [], K = [], C = [], link = (a, b, d, k, c) => { A.push(a * 3); B.push(b * 3); D.push(d); K.push(k); C.push(c) }, x = Math.hypot(du, dv), kb = o.bend ?? 1
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    if (i < nu) link(id(i, j), id(i + 1, j), du, 0.5, 0.35); if (j < nv) link(id(i, j), id(i, j + 1), dv, 0.5, 0.35)
    if (i < nu && j < nv) { link(id(i, j), id(i + 1, j + 1), x, 0.2, 0.12); link(id(i + 1, j), id(i, j + 1), x, 0.2, 0.12) }
    for (const [k, s] of [[2, 0.05], [4, 0.025], [7, 0.008]]) { if (i + k <= nu) link(id(i, j), id(i + k, j), du * k, 0.1, Math.min(0.42, s * kb)); if (j + k <= nv) link(id(i, j), id(i, j + k), dv * k, 0.1, Math.min(0.42, s * kb)) }
  }
  const order = A.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] } // no direction is favoured
  const grips = (o.hold ?? []).map(([a, b, who, way]) => { const l = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) if (who(i * du, j * dv)) l.push(id(i, j) * 3); return { a, b, l, way, s: null } })
  const cell = T * 1.05, key = (a, b, c) => ((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) & 32767, head = new Int32Array(32768), next = new Int32Array(n + still.length / 3)
  const hash = () => { head.fill(-1); for (let q = 0; q < n; q++) { const k = key(Math.floor(P[q * 3] / cell), Math.floor(P[q * 3 + 1] / cell), Math.floor(P[q * 3 + 2] / cell)); next[q] = head[k]; head[k] = q } for (let q = 0; q < still.length / 3; q++) { const k = key(Math.floor(still[q * 3] / cell), Math.floor(still[q * 3 + 1] / cell), Math.floor(still[q * 3 + 2] / cell)); next[n + q] = head[k]; head[k] = n + q } }
  for (let t = 0; t < N; t++) {
    const drag = t > N * 0.75 ? 0.9 : 0.975, vmax = 0.011
    for (let q = 0; q < n * 3; q += 3) { let a = (P[q] - O[q]) * drag, b = (P[q + 1] - O[q + 1]) * drag - (o.g ?? 0.0007), c = (P[q + 2] - O[q + 2]) * drag; const l = Math.hypot(a, b, c); if (l > vmax) { a *= vmax / l; b *= vmax / l; c *= vmax / l } O[q] = P[q]; O[q + 1] = P[q + 1]; O[q + 2] = P[q + 2]; P[q] += a; P[q + 1] += b; P[q + 2] += c }
    const held = grips.filter((g) => t >= g.a && t < g.b)
    for (const g of held) { g.s ??= g.l.map((q) => [P[q], P[q + 1], P[q + 2]]); const d = g.way((t - g.a) / (g.b - g.a)); g.l.forEach((q, i) => { for (let e = 0; e < 3; e++) O[q + e] = P[q + e] = g.s[i][e] + d[e] }) }
    for (let k = 0; k < 9; k++) {
      for (const e of order) { const a = A[e], b = B[e], X = P[b] - P[a], Y = P[b + 1] - P[a + 1], Z = P[b + 2] - P[a + 2], l = Math.sqrt(X * X + Y * Y + Z * Z) || 1e-6, w = ((l - D[e]) / l) * (l < D[e] ? C[e] : K[e]); P[a] += X * w; P[a + 1] += Y * w; P[a + 2] += Z * w; P[b] -= X * w; P[b + 1] -= Y * w; P[b + 2] -= Z * w }
      if (k % 3 === 2) {
        // layers keep the thickness of the wool between them and drag on each other
        hash(); for (let q = 0; q < n; q++) { const p = q * 3, ci = Math.floor(P[p] / cell), cj = Math.floor(P[p + 1] / cell), ck = Math.floor(P[p + 2] / cell); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (let m = head[key(ci + a, cj + b, ck + c)]; m >= 0; m = next[m]) {
          if (m < n) { if (m <= q) continue; const di = Math.abs((m % (nu + 1)) - (q % (nu + 1))), dj = Math.abs(Math.floor(m / (nu + 1)) - Math.floor(q / (nu + 1))); if (di <= 1 && dj <= 1) continue; const s = m * 3, X = P[s] - P[p], Y = P[s + 1] - P[p + 1], Z = P[s + 2] - P[p + 2], l2 = X * X + Y * Y + Z * Z; if (l2 >= t0 * t0) continue; const l = Math.sqrt(l2) || 1e-6, f = (t0 - l) / l / 2; P[p] -= X * f; P[p + 1] -= Y * f; P[p + 2] -= Z * f; P[s] += X * f; P[s + 1] += Y * f; P[s + 2] += Z * f; for (let e = 0; e < 3; e++) { const v = (P[p + e] - O[p + e] + P[s + e] - O[s + e]) / 2; O[p + e] += (P[p + e] - v - O[p + e]) * 0.35; O[s + e] += (P[s + e] - v - O[s + e]) * 0.35 } }
          else { const s = (m - n) * 3, X = P[p] - still[s], Y = P[p + 1] - still[s + 1], Z = P[p + 2] - still[s + 2], R = T * 1.02, l2 = X * X + Y * Y + Z * Z; if (l2 >= R * R) continue; const l = Math.sqrt(l2) || 1e-6, f = (R - l) / l; P[p] += X * f; P[p + 1] += Y * f; P[p + 2] += Z * f; for (let e = 0; e < 3; e++) P[p + e] += (O[p + e] - P[p + e]) * 0.3 }
        } }
      }
      for (let q = 0; q < n * 3; q += 3) {
        const h = 0.02; if (P[q] < WALL_X + h) { P[q] = WALL_X + h; const f = o.wall ?? 0.12; P[q + 1] += (O[q + 1] - P[q + 1]) * f; P[q + 2] += (O[q + 2] - P[q + 2]) * f } if (P[q + 2] < WALL_Z + h) { P[q + 2] = WALL_Z + h; O[q] += (P[q] - O[q]) * 0.2 }
        const X = P[q] - PIPE[0], Z = P[q + 2] - PIPE[1], l = Math.hypot(X, Z), R = PIPE[2] + h; if (l < R) { P[q] += (X / l) * (R - l); P[q + 2] += (Z / l) * (R - l) }
        if (P[q + 1] < h) { P[q + 1] = h; const f = o.floor ?? 0.35; P[q] += (O[q] - P[q]) * f; P[q + 2] += (O[q + 2] - P[q + 2]) * f }
      }
    }
  }
  let top = 0, still2 = 0; for (let q = 0; q < n * 3; q += 3) { top = Math.max(top, P[q + 1]); still2 = Math.max(still2, Math.hypot(P[q] - O[q], P[q + 2] - O[q + 2])) } console.log(name, `${nu + 1} x ${nv + 1}`, 'top', top.toFixed(2), 'last step', (still2 * 1000).toFixed(1), 'mm')
  return { nu, nv, w: o.w, l: o.l, P }
}
const PIECES = (await import('./slump-pieces.mjs')).default({ noise, WALL_X, WALL_Z, T })
const old = existsSync(OUT) ? JSON.parse((readFileSync(OUT, 'utf8').match(/SLUMPED = (\{[\s\S]*\}) as/) ?? [])[1] ?? '{}') : {}, only = process.argv.slice(2), done = {}
for (const [k, o] of Object.entries(PIECES)) {
  const still = Float64Array.from((o.on ?? []).flatMap((q) => [...done[q].P]))
  if (only.length && !only.includes(k) && old[k]) { const b = Buffer.from(old[k].at, 'base64'), P = Float64Array.from(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), (v) => v / 5e3); done[k] = { nu: old[k].n[0], nv: old[k].n[1], w: old[k].size[0], l: old[k].size[1], P }; continue }
  done[k] = fall(k, o, still)
}
const text = Object.fromEntries(Object.entries(done).map(([k, q]) => [k, { n: [q.nu, q.nv], size: [q.w, q.l], at: Buffer.from(Int16Array.from(q.P, (v) => Math.round(v * 5e3)).buffer).toString('base64') }]))
writeFileSync(OUT, `/** How each insulation blanket came to rest when it was pulled off the block (tools/slump.mjs): the middle of its thickness as a grid of points in the room, fifths of a millimetre as 16-bit numbers. */\nexport const SLUMPED = ${JSON.stringify(text).replace(/,"(?=\w+":\{)/g, ',\n"')} as Record<string, { n: number[]; size: number[]; at: string }>\n`)
