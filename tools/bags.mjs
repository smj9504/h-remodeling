// node tools/bags.mjs : drapes the film of five contractor bags over what is in them, ties them, lets them slump and writes the points down (src/three/kit/bags.ts, read by `trashBag` in kit/cellar).
import { writeFileSync } from 'node:fs'
const U = 60, V = 46, W = 1.62, L = 1.16, du = W / U, dv = L / V, n = U * (V + 1), id = (i, j) => j * U + ((i % U) + U) % U
const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
// height of the load, how it leans, how wide it sits, how far above it the knot is
const KIND = [[0.55, 0.06, 0.02, 0.9, 0.3], [0.38, -0.13, 0.08, 1.16, 0.34], [0.62, 0.12, 0.1, 0.84, 0.24], [0.46, 0.02, -0.2, 1.02, 0.4], [0.32, 0.22, 0.1, 1.2, 0.3]]
function slump(seed, [h, lx, lz, wide, tail]) {
  const r = rng(seed * 97 + 3), P = new Float64Array(n * 3), O = new Float64Array(n * 3), N = 170
  // wads pressed on top of each other, none of them round; the lowest ring keeps the corners filled
  const balls = Array.from({ length: 19 }, (_, i) => { const low = i < 7, t = low ? 0 : (i - 7) / 11, a = low ? (i / 7) * 6.283 + r() : r() * 6.283, R = low ? 0.085 + 0.04 * r() : (0.15 - 0.05 * t) * (0.75 + 0.5 * r()), q = (low ? 0.15 : 0.12 * (1 - 0.5 * t) * (0.4 + 0.6 * r())) * wide; return [Math.cos(a) * q * 1.12 + lx * t * t, low ? R + 0.004 : Math.max(R, 0.1 + (h - 0.2) * t ** 0.9), Math.sin(a) * q + lz * t * t, R] })
  for (let j = 0; j <= V; j++) for (let i = 0; i < U; i++) { const a = (i / U) * 6.2832, l = j * dv, k = Math.min(1, l / 0.2), c = Math.cos(a), d = Math.sin(a), q = id(i, j) * 3; P[q] = c * (0.2 + k * 0.085) * wide + lx * (l / L) ** 2; P[q + 1] = Math.max(0.005, l - 0.2) + 0.004 * r(); P[q + 2] = d * (0.02 + k * 0.24) * wide + 0.01 * (r() - 0.5) + lz * (l / L) ** 2 } O.set(P)
  const A = [], B = [], D = [], K = [], link = (a, b, d, k) => { A.push(a * 3); B.push(b * 3); D.push(d); K.push(k) }, x = Math.hypot(du, dv)
  for (let j = 0; j <= V; j++) for (let i = 0; i < U; i++) { link(id(i, j), id(i + 1, j), du, 0.5); if (j < V) { link(id(i, j), id(i, j + 1), dv, 0.5); link(id(i, j), id(i + 1, j + 1), x, 0.22); link(id(i + 1, j), id(i, j + 1), x, 0.22) } if (j < V - 1) link(id(i, j), id(i, j + 2), dv * 2, 0.07); link(id(i, j), id(i + 2, j), du * 2, 0.07) }
  for (let i = 1; i < U / 2; i++) link(id(i, 0), id(U - i, 0), 0.001, 0.5)
  const tie = Math.min(V - 5, Math.round((h + tail + 0.05 * r()) / dv))
  for (let t = 0; t < N; t++) {
    for (let q = 0; q < n * 3; q++) { const v = (P[q] - O[q]) * 0.93; O[q] = P[q]; P[q] += v - (q % 3 === 1 ? 0.0011 : 0) }
    const rt = 0.018 + 0.24 * Math.max(0, 1 - t / (N * 0.42)) ** 1.2
    for (let k = 0; k < 7; k++) {
      for (let e = 0; e < A.length; e++) { const a = A[e], b = B[e], X = P[b] - P[a], Y = P[b + 1] - P[a + 1], Z = P[b + 2] - P[a + 2], l = Math.sqrt(X * X + Y * Y + Z * Z) || 1e-6, w = ((l - D[e]) / l) * (l < D[e] && K[e] < 0.2 ? K[e] * 0.6 : K[e]); P[a] += X * w; P[a + 1] += Y * w; P[a + 2] += Z * w; P[b] -= X * w; P[b + 1] -= Y * w; P[b + 2] -= Z * w }
      let cx = 0, cy = 0, cz = 0; for (let i = 0; i < U; i++) { const q = id(i, tie) * 3; cx += P[q] / U; cy += P[q + 1] / U; cz += P[q + 2] / U }
      for (const j of [tie, tie + 1]) for (let i = 0; i < U; i++) { const q = id(i, j) * 3, X = P[q] - cx, Z = P[q + 2] - cz, l = Math.hypot(X, Z), f = Math.min(1, rt / (l || 1)); P[q] = cx + X * f; P[q + 2] = cz + Z * f; P[q + 1] += (cy + (j - tie) * dv - P[q + 1]) * 0.3 * (1 - rt / 0.26) }
      for (let q = 0; q < n * 3; q += 3) {
        const under = q < 6 * U * 3 // the end below the load stays below it
        for (const [a, b, c, R] of balls) { const X = P[q] - a, Y = P[q + 1] - b, Z = P[q + 2] - c, l2 = X * X + Y * Y + Z * Z; if (l2 < R * R && !(under && P[q + 1] < 0.03 && Math.hypot(X, Z) < R * 0.8)) { const l = Math.sqrt(l2) || 1e-6, f = (R - l) / l; P[q] += X * f; P[q + 1] += Y * f; P[q + 2] += Z * f; O[q] += (P[q] - O[q]) * 0.5; O[q + 2] += (P[q + 2] - O[q + 2]) * 0.5 } }
        if (P[q + 1] < 0.004) { P[q + 1] = 0.004; O[q] += (P[q] - O[q]) * 0.6; O[q + 2] += (P[q + 2] - O[q + 2]) * 0.6 }
      }
    }
  }
  return Buffer.from(Int16Array.from(P, (v) => Math.round(v * 1e4)).buffer).toString('base64')
}
writeFileSync('src/three/kit/bags.ts', `/** Film of five filled and tied contractor bags as it came to rest (tools/bags.mjs): ${V + 1} rings of ${U} points from the seam to the mouth, tenths of a millimetre as 16-bit numbers. */\nexport const BAGS = [\n${KIND.map((k, i) => `  '${slump(i + 1, k)}',`).join('\n')}\n]\n`)
