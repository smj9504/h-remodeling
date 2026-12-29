import { frameUrl, movesUrl, RENDERS, type FrameSet } from '../../content/renders.ts'

interface Strip { set: FrameSet; n: number; blobs: (Blob | null)[]; asked: Uint8Array; moves: Affine[] }
/** x' = a x + c y + e, y' = b x + d y + f, in fractions of the picture */
type Affine = [number, number, number, number, number, number]
const STILL: Affine = [1, 0, 0, 1, 0, 0]
const part = (m: Affine, t: number) => m.map((v, i) => STILL[i] + (v - STILL[i]) * t) as Affine
/** First the inverse of n, then m */
const after = (m: Affine, n: Affine): Affine => {
  const k = 1 / (n[0] * n[3] - n[1] * n[2]), a = n[3] * k, b = -n[1] * k, c = -n[2] * k, d = n[0] * k, e = -(a * n[4] + c * n[5]), f = -(b * n[4] + d * n[5])
  return [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]
}
const KEEP = 14

/**
 * Plays pre-rendered frame strips on a 2D canvas, scrubbed by scroll. Compressed frames stay in memory;
 * only the few around the playhead are decoded. Loads coarse first, so a strip is usable after a few files.
 */
export class FramePlayer {
  private strips = new Map<string, Strip>()
  private decoded = new Map<string, ImageBitmap>()
  private decoding = new Set<string>()
  private queue: { key: string; i: number }[] = []
  private busy = 0
  private dead = false
  private ctx: CanvasRenderingContext2D | null
  private last = ''
  private before = 0
  /** The last request, repeated after a failed download */
  private asking: [keys: string[], p: number, moved: boolean] = [[], 0, false]
  private again: ReturnType<typeof setTimeout> | undefined
  private tries = 0
  /** On a metered or slow line every third picture is enough */
  private light = (() => { const c = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection; return !!c && (!!c.saveData || /2g|3g/.test(c.effectiveType ?? '')) })()

  constructor(private canvas: HTMLCanvasElement, private set: FrameSet, private changed: () => void) { this.ctx = canvas.getContext('2d', { alpha: false }) }

  private strip(key: string): Strip | null {
    // A phone shows the middle of the wide picture for a strip that has no tall one
    const set = RENDERS.frames[`${this.set}/${key}`] ? this.set : 'wide', n = RENDERS.frames[`${set}/${key}`]; if (!n) return null
    let s = this.strips.get(key)
    if (!s) {
      const fresh: Strip = (s = { set, n, blobs: new Array(n).fill(null), asked: new Uint8Array(n), moves: [] }); this.strips.set(key, s)
      // Without this file the pictures simply dissolve into each other
      fetch(movesUrl(set, key)).then((r) => (r.ok ? r.json() : [])).then((m) => { if (Array.isArray(m) && m.length === n - 1) { fresh.moves = m; this.last = ''; this.changed() } }, () => {})
    }
    return s
  }

  /**
   * Strips in order of need. Until the visitor scrolls (`moved`) a few pictures of the first one are enough. After that
   * it is loaded coarsely, then fully around the playhead, and the strips that follow get a coarse set.
   */
  want(keys: string[], p: number, moved: boolean) {
    this.asking = [keys, p, moved]; clearTimeout(this.again); this.again = undefined
    const q: typeof this.queue = []
    keys.forEach((key, rank) => {
      const s = rank && !moved ? null : this.strip(key); if (!s) return
      const at = Math.round(p * (s.n - 1)), add = (step: number, from = 0, to = s.n - 1) => { const L: number[] = []; for (let i = Math.max(0, from); i <= Math.min(to, s.n - 1); i += step) if (!s.asked[i]) L.push(i); if (!rank) L.sort((a, b) => Math.abs(a / s.n - p) - Math.abs(b / s.n - p)); L.forEach((i) => q.push({ key, i })) }
      add(8); if (!moved) return
      if (!rank) { add(3); if (!this.light) add(1, at - 10, at + 30) } else if (rank === 1 && !this.light) add(3)
    })
    const seen = new Set<string>(); this.queue = q.filter((e) => { const k = e.key + e.i; if (seen.has(k)) return false; seen.add(k); return true })
    this.pump()
  }
  /** The film is out of sight: finish what is under way and fetch nothing more */
  stop() { this.queue = []; clearTimeout(this.again); this.again = undefined }
  private pump() {
    while (!this.dead && this.busy < 6 && this.queue.length) {
      const { key, i } = this.queue.shift()!, s = this.strips.get(key)!; if (s.asked[i]) continue
      s.asked[i] = 1; this.busy++
      fetch(frameUrl(s.set, key, i)).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then((b) => { s.blobs[i] = b; this.tries = 0; this.last = ''; this.changed() }, () => { s.asked[i] = 0; if (!this.dead && !this.again && this.tries++ < 20) this.again = setTimeout(() => this.want(...this.asking), 3000) }).finally(() => { this.busy--; this.pump() })
    }
  }

  private bitmap(key: string, i: number): ImageBitmap | null {
    const id = key + ':' + i, hit = this.decoded.get(id)
    if (hit) { this.decoded.delete(id); this.decoded.set(id, hit); return hit }
    const blob = this.strips.get(key)?.blobs[i]
    if (blob && !this.decoding.has(id)) {
      this.decoding.add(id)
      createImageBitmap(blob).then((b) => {
        if (this.dead) return b.close()
        this.decoded.set(id, b); while (this.decoded.size > KEEP) { const [k, v] = this.decoded.entries().next().value!; v.close(); this.decoded.delete(k) }
        this.last = ''; this.changed()
      }, () => {}).finally(() => this.decoding.delete(id))
    }
    return null
  }
  private nearest(key: string, f: number): ImageBitmap | null {
    const s = this.strips.get(key); if (!s) return null
    let best = -1; for (let d = 0; d < s.n && best < 0; d++) for (const i of [Math.round(f) - d, Math.round(f) + d]) if (s.blobs[i]) { best = i; break }
    if (best >= 0) { const b = this.bitmap(key, best); if (b) return b }
    let near: ImageBitmap | null = null, dist = 1e9
    for (const [k, v] of this.decoded) { const c = k.lastIndexOf(':'); if (k.slice(0, c) !== key) continue; const d = Math.abs(+k.slice(c + 1) - f); if (d < dist) { dist = d; near = v } }
    return near
  }

  /**
   * Draw the strip at p. Between two pictures both follow the camera, so one glides into the other instead of
   * doubling up; once scrolling stops (`still`) only the nearer one is left. Returns false when nothing is ready yet.
   */
  draw(key: string, p: number, still = false): boolean {
    const s = this.strip(key), x = this.ctx; if (!s || !x) return false
    const f = p * (s.n - 1), i = Math.min(s.n - 1, Math.floor(f)), t = f - i, mix = still ? Math.round(t) : Math.min(1, Math.max(0, (t - 0.3) / 0.4)), two = i + 1 < s.n && t > 0.004
    const id = `${key}|${f.toFixed(3)}|${mix.toFixed(2)}|${this.canvas.width}x${this.canvas.height}`; if (id === this.last) return true
    const a = s.blobs[i] && this.bitmap(key, i), b = two && s.blobs[i + 1] ? this.bitmap(key, i + 1) : null
    if (a && b) {
      const m = s.moves[i] ?? STILL, now = part(m, t), next = after(now, m)
      // The edge one picture leaves bare as it moves is filled by the other
      this.put(a); this.put(b, 1, next); if (mix < 1) this.put(a, 1 - mix, now)
    } else { const base = a || b || this.nearest(key, f); if (!base) return false; this.put(base) }
    if (a && (b || !two || !s.blobs[i + 1])) this.last = id
    // Get the next pictures in the direction of travel ready
    const go = f >= this.before ? 1 : -1; this.before = f; for (const j of [i + go * 2, i + go * 3]) if (s.blobs[j]) this.bitmap(key, j)
    return true
  }
  private put(b: ImageBitmap, alpha = 1, m = STILL) {
    const x = this.ctx!, { width: W, height: H } = this.canvas, k = Math.max(W / b.width, H / b.height), w = b.width * k, h = b.height * k
    x.globalAlpha = alpha; x.setTransform(m[0] * w, m[1] * h, m[2] * w, m[3] * h, (W - w) / 2 + m[4] * w, (H - h) / 2 + m[5] * h); x.drawImage(b, 0, 0, 1, 1); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1
  }
  invalidate() { this.last = '' }
  dispose() { this.dead = true; this.stop(); this.decoded.forEach((b) => b.close()); this.decoded.clear(); this.strips.clear() }
}
