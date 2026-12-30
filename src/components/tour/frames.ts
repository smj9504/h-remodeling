import { frameUrl, movesUrl, RENDERS, type FrameSet } from '../../content/renders.ts'

interface Strip { set: FrameSet; n: number; blobs: (Blob | null)[]; asked: Uint8Array; moves: Affine[]; movesAsked: boolean }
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
/** How much of an upright picture's surplus height goes at the top: the first 13 % all of it, for there is ceiling or sky and at the bottom the text needs the room, and half of the rest. The first picture does the same in globals.css (.tour-picture img). */
const topCut = (spare: number) => Math.min(spare, 0.13) + Math.max(0, spare - 0.13) / 2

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
  /** How far, in pictures, the film stands from where the scroll puts it: at rest it comes to stop on a whole picture */
  private lean = 0
  /** Where the film was last drawn (0..1), and whether it has come to rest there */
  shown = 0
  rested = true
  /** How many pictures away the drawn one is from the right one, while that is still loading */
  far = 0
  private spare: HTMLCanvasElement | null = null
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
      s = { set, n, blobs: new Array(n).fill(null), asked: new Uint8Array(n), moves: [], movesAsked: false }; this.strips.set(key, s)
    }
    return s
  }
  /** How the camera moves in a strip. Without it the pictures simply dissolve into each other, so a failed request is made again later. */
  private getMoves(key: string, s: Strip) {
    if (s.movesAsked) return
    s.movesAsked = true
    fetch(movesUrl(s.set, key)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((m) => { if (Array.isArray(m) && m.length === s.n - 1) { s.moves = m; this.last = ''; this.changed() } }, () => { s.movesAsked = false })
  }
  /** Nothing of this strip has arrived yet */
  empty(key: string) { return !this.strips.get(key)?.blobs.some(Boolean) }
  /** This strip has pictures made for upright screens */
  tall(key: string) { return this.strips.get(key)?.set === 'tall' }

  /**
   * Strips in order of need: the one on screen, the next two, the one before. Until the visitor scrolls (`moved`) a few
   * pictures of the first are enough. After that the next one gets a coarse set before this one is filled in, so the
   * film does not stop at the seam on a slow line.
   */
  want(keys: string[], p: number, moved: boolean) {
    this.asking = [keys, p, moved]; clearTimeout(this.again); this.again = undefined
    const q: typeof this.queue = []
    const add = (rank: number, step: number, before?: number, after = 0) => {
      const key = keys[rank], s = key ? this.strip(key) : null; if (!s) return
      this.getMoves(key, s)
      const at = Math.round(p * (s.n - 1)), L: number[] = []; for (let i = before === undefined ? 0 : Math.max(0, at - before); i <= (before === undefined ? s.n - 1 : Math.min(at + after, s.n - 1)); i += step) if (!s.asked[i]) L.push(i)
      if (!rank) L.sort((a, b) => Math.abs(a / s.n - p) - Math.abs(b / s.n - p))
      L.forEach((i) => q.push({ key, i }))
    }
    add(0, 8)
    if (moved) { add(1, 8); add(0, 3); if (!this.light) { add(0, 1, 10, 30); add(1, 3) } add(2, 8); add(3, 8) }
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
    if (best >= 0) { const b = this.bitmap(key, best); if (b) { this.far = Math.abs(best - f); return b } }
    let near: ImageBitmap | null = null, dist = 1e9
    for (const [k, v] of this.decoded) { const c = k.lastIndexOf(':'); if (k.slice(0, c) !== key) continue; const d = Math.abs(+k.slice(c + 1) - f); if (d < dist) { dist = d; near = v } }
    this.far = dist; return near
  }

  /**
   * Draw the strip at p. Between two pictures both follow the camera, so one glides into the other instead of
   * doubling up; once scrolling stops (`still`) the film eases onto the nearest whole picture. `dt` is the time since
   * the last drawing. Returns false when nothing is ready yet.
   */
  draw(key: string, p: number, still: boolean, dt: number): boolean {
    this.shown = p; this.rested = true
    const s = this.strip(key), x = this.ctx; if (!s || !x) return false
    const at = p * (s.n - 1), goal = still ? Math.round(at) - at : 0
    this.lean += (goal - this.lean) * (1 - Math.exp(-dt * 7)); if (Math.abs(goal - this.lean) < 0.003) this.lean = goal; else this.rested = !still
    let f = Math.min(s.n - 1, Math.max(0, at + this.lean)); if (Math.abs(f - Math.round(f)) < 0.003) f = Math.round(f)
    this.shown = f / (s.n - 1)
    const i = Math.floor(f), t = f - i, mix = Math.min(1, Math.max(0, (t - 0.44) / 0.12)) /* short, because what stands close to the camera shows twice while both are visible */, two = t > 0
    const id = `${key}|${f.toFixed(3)}|${this.canvas.width}x${this.canvas.height}`; if (id === this.last) return true
    this.far = 0; const a = s.blobs[i] && this.bitmap(key, i), b = two && s.blobs[i + 1] ? this.bitmap(key, i + 1) : null
    if (a && b) {
      const m = s.moves[i] ?? STILL, now = part(m, t), next = after(now, m)
      // The edge one picture leaves bare as it moves is filled by the other, and the seam between them is soft
      this.put(a); this.put(a, 1, now); this.lay(b, 1, next); if (mix < 1) this.lay(a, 1 - mix, now)
    } else { const base = a || b || this.nearest(key, f); if (!base) return false; this.put(base) }
    if (a && (b || !two || !s.blobs[i + 1])) this.last = id
    // Get the next pictures in the direction of travel ready
    const go = f >= this.before ? 1 : -1; this.before = f; for (const j of [i + go * 2, i + go * 3]) if (s.blobs[j]) this.bitmap(key, j)
    return true
  }
  private put(b: ImageBitmap, alpha = 1, m = STILL, x = this.ctx!) {
    x.globalAlpha = alpha; this.space(b, m, x); x.drawImage(b, 0, 0, 1, 1); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1
  }
  /** Draw in fractions of the moved picture, which covers the canvas when it has not moved. */
  private space(b: ImageBitmap, m: Affine, x: CanvasRenderingContext2D) {
    const { width: W, height: H } = this.canvas, k = Math.max(W / b.width, H / b.height), w = b.width * k, h = b.height * k
    x.setTransform(m[0] * w, m[1] * h, m[2] * w, m[3] * h, (W - w) / 2 + m[4] * w, (b.height > b.width ? -h * topCut(1 - H / h) : (H - h) / 2) + m[5] * h)
  }
  /** Like `put`, but a side of the picture that ends inside the canvas fades out, over more of it the further in it ends */
  private lay(b: ImageBitmap, alpha: number, m: Affine) {
    const { width: W, height: H } = this.canvas, k = Math.max(W / b.width, H / b.height), u = (1 - W / (b.width * k)) / 2, spare = 1 - H / (b.height * k), v = b.height > b.width ? topCut(spare) : spare / 2, v1 = v + 1 - spare
    // The corners of the canvas in the moved picture: beyond 0..1 there is nothing to show
    const back = after(STILL, m), C = [[u, v], [1 - u, v], [u, v1], [1 - u, v1]].map(([x, y]) => [back[0] * x + back[2] * y + back[4], back[1] * x + back[3] * y + back[5]])
    const X = C.map((c) => c[0]), Y = C.map((c) => c[1]), bare = [-Math.min(...X), Math.max(...X) - 1, -Math.min(...Y), Math.max(...Y) - 1]
    if (Math.max(...bare) < 0.0005) return this.put(b, alpha, m)
    const c = (this.spare ??= document.createElement('canvas')); if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
    const x = c.getContext('2d'); if (!x) return this.put(b, alpha, m)
    x.clearRect(0, 0, W, H); this.put(b, 1, m, x); this.space(b, m, x); x.globalCompositeOperation = 'destination-out'
    bare.forEach((g, side) => {
      if (g <= 0) return
      const w = Math.min(0.2, g * 4), g0 = side % 2 ? 1 : 0, g1 = side % 2 ? 1 - w : w, fade = side < 2 ? x.createLinearGradient(g0, 0, g1, 0) : x.createLinearGradient(0, g0, 0, g1)
      fade.addColorStop(0, '#000'); fade.addColorStop(0.5, 'rgba(0,0,0,.5)'); fade.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = fade
      if (side < 2) x.fillRect(side ? g1 : -0.01, -0.01, w + 0.01, 1.02); else x.fillRect(-0.01, side === 3 ? g1 : -0.01, 1.02, w + 0.01)
    })
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'
    const o = this.ctx!; o.globalAlpha = alpha; o.drawImage(c, 0, 0); o.globalAlpha = 1
  }
  invalidate() { this.last = '' }
  dispose() { this.dead = true; this.stop(); this.decoded.forEach((b) => b.close()); this.decoded.clear(); this.strips.clear() }
}
