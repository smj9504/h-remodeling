import type { V3 } from '../kit/geo'

export interface CamKey {
  p: number
  pos: V3
  look: V3
  fov?: number
  /** Focus distance in metres. Omit: focus on `look`. */
  focus?: number
  /** 0 = everything sharp, 1 = strong shallow focus */
  blur?: number
  exposure?: number
}
export interface CamState { pos: V3; look: V3; fov: number; focus: number; blur: number; exposure: number }

/** Monotone cubic interpolation per channel: smooth between keys, never overshoots through a wall. */
export class CameraPath {
  private xs: number[]; private ys: number[][]; private ms: number[][]
  constructor(keys: CamKey[]) {
    const k = [...keys].sort((a, b) => a.p - b.p)
    this.xs = k.map((q) => q.p)
    let fov = 45, blur = 0.2, ex = 1
    const rows = k.map((q) => {
      fov = q.fov ?? fov; blur = q.blur ?? blur; ex = q.exposure ?? ex
      return [...q.pos, ...q.look, fov, q.focus ?? Math.hypot(q.pos[0] - q.look[0], q.pos[1] - q.look[1], q.pos[2] - q.look[2]), blur, ex]
    })
    this.ys = rows[0].map((_, c) => rows.map((r) => r[c]))
    this.ms = this.ys.map((y) => {
      const n = y.length, d: number[] = [], m = new Array<number>(n).fill(0)
      for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / Math.max(1e-6, this.xs[i + 1] - this.xs[i]))
      for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const h0 = this.xs[i] - this.xs[i - 1], h1 = this.xs[i + 1] - this.xs[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]) }
      return m
    })
  }
  at(p: number): CamState {
    const xs = this.xs, n = xs.length
    let i = 0
    while (i < n - 2 && p > xs[i + 1]) i++
    const h = Math.max(1e-6, (xs[i + 1] ?? xs[i] + 1) - xs[i]), t = Math.min(1, Math.max(0, (p - xs[i]) / h)), t2 = t * t, t3 = t2 * t
    const v = this.ys.map((y, c) => n === 1 ? y[0] : (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * this.ms[c][i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * this.ms[c][i + 1])
    return { pos: [v[0], v[1], v[2]], look: [v[3], v[4], v[5]], fov: v[6], focus: v[7], blur: v[8], exposure: v[9] }
  }
}
