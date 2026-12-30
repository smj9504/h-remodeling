import { CHAPTERS } from '../../content/site.ts'
import tracks from '../../content/note-tracks.json'
import { FramePlayer } from './frames.ts'
import { canGoLive, LiveView } from './live.ts'
import { buildTimeline, momentAt, offsetOf, type Moment, type Segment } from './timeline.ts'

/** Tape labels: where each one sits in every frame, as fractions of the picture (null = hidden). */
type Tracks = Record<string, { text: string; at: ([number, number] | null)[] }[]>
const NOTES = tracks as unknown as Tracks

/** Connects page scroll to the pictures, the copy and the progress rail. No React state changes per frame. */
export class TourPlayer {
  private segments: Segment[]
  private frames: FramePlayer
  private live: LiveView | null = null
  private y = 0
  private goal = 0
  private raf = 0
  private prev = 0
  private h = 1
  /** Height of the site header the stage sticks below */
  private bar = 0
  /** Null until the first drawing, which sets every block of copy to on or off */
  private activeKey: string | null = null
  /** Steps of the phase on screen, and which one is under way */
  private steps: HTMLElement[] = []
  private step: HTMLElement | undefined
  private chapter = ''
  /** Strip and rough position the pictures were last asked for */
  private asked = ''
  private moved = false
  private notes = new Map<string, HTMLElement[]>()
  private off = new AbortController()
  private seen = true
  /** The visitor has jumped: the picture on screen belongs to another place in the house */
  private cut = false

  constructor(private root: HTMLElement, private stage: HTMLElement, frameCanvas: HTMLCanvasElement, private glCanvas: HTMLCanvasElement, private noteLayer: HTMLElement, private chapters: string[], withHouse: boolean) {
    this.segments = buildTimeline(chapters, withHouse).segments
    const upright = () => innerWidth / innerHeight < 0.8, player = () => new FramePlayer(frameCanvas, tall ? 'tall' : 'wide', () => this.wake())
    let tall = upright(); this.frames = player()
    // Below the film: what is at mid-screen, and how far down it. The film changes length with the window, which would push all that away.
    let W = innerWidth, H = innerHeight, held: { el: Element; f: number } | null = null
    const hold = () => {
      if (innerWidth !== W || innerHeight !== H) return
      held = null; if (root.getBoundingClientRect().bottom > H / 2) return
      const el = document.elementsFromPoint(W / 2, H / 2).find((e) => !e.closest('.top')); if (el) { const r = el.getBoundingClientRect(); held = { el, f: (H / 2 - r.top) / (r.height || 1) } }
    }
    const signal = this.off.signal, resize = () => {
      const was = this.h, y = this.y, turned = innerWidth !== W; W = innerWidth; H = innerHeight
      if (tall !== upright()) { tall = !tall; this.frames.dispose(); this.frames = player(); this.asked = ''; this.cut = y > 0.5; if (!this.cut) { stage.dataset.ready = ''; delete stage.dataset.cut } }
      const r = stage.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, tall ? 2 : 1.5); this.h = r.height || 1; this.bar = parseFloat(getComputedStyle(stage).top) || 0
      const w = Math.round(r.width * d), h = Math.round(r.height * d); if (frameCanvas.width !== w || frameCanvas.height !== h) { frameCanvas.width = w; frameCanvas.height = h; this.frames.invalidate() }
      // Turning the phone changes how long the film is on the page: stay at the same moment
      if (held?.el.isConnected) { if (turned || was !== this.h) { const b = held.el.getBoundingClientRect(); scrollTo({ top: scrollY + b.top + held.f * b.height - H / 2, behavior: 'instant' }) } }
      else if (was > 1 && was !== this.h && y > 0 && y <= this.end + 1) { scrollTo({ top: root.getBoundingClientRect().top + scrollY - this.bar + y * this.h, behavior: 'instant' }); this.y = this.read() }
      this.live?.resize(r.width, r.height); this.wake(); if (!turned) hold()
    }
    addEventListener('resize', resize, { signal }); addEventListener('scroll', () => { this.wake(); hold() }, { signal, passive: true }); addEventListener('click', () => setTimeout(hold), { signal }); addEventListener('online', () => { this.asked = ''; this.wake() }, { signal })
    const io = new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; this.live?.pause(!this.seen); this.wake() }, { rootMargin: '20%' }); io.observe(root); signal.addEventListener('abort', () => io.disconnect())
    resize(); this.y = this.read(); this.cut = this.y > 0.5; hold(); this.wake()
    if (!tall && canGoLive()) this.goLive(resize)
  }

  private goLive(resize: () => void) {
    const start = () => { if (this.off.signal.aborted) return; try { this.live = new LiveView(this.glCanvas, () => this.wake(), () => { this.stage.dataset.live = ''; this.live = null; this.frames.invalidate(); this.wake() }); resize(); this.asked = ''; this.wake() } catch { this.live = null } }
    // Let the first frames and the page settle before starting the heavy work
    const idle = (window as Partial<Window>).requestIdleCallback; setTimeout(() => (idle ? idle(start, { timeout: 3000 }) : start()), 1200)
  }

  /** Length of the film in screens */
  private get end() { return this.segments[this.segments.length - 1].end }
  private read() { return Math.max(0, (this.bar - this.root.getBoundingClientRect().top) / this.h) }
  private wake() { if (!this.raf && this.seen && !this.off.signal.aborted) { this.prev = performance.now(); this.raf = requestAnimationFrame(this.tick) } }

  private tick = (now: number) => {
    this.raf = 0; const dt = Math.min(0.05, Math.max(0, now - this.prev) / 1000); this.prev = now
    this.goal = this.read()
    const d = this.goal - this.y; if (Math.abs(d) > 2.5) this.cut = true; this.y = Math.abs(d) > 2.5 || Math.abs(d) < 0.0006 ? this.goal : this.y + d * (1 - Math.exp(-dt * 10))
    const m = momentAt(this.segments, this.y), resting = this.show(m, this.y === this.goal, dt)
    if (this.y !== this.goal || !resting) this.raf = requestAnimationFrame(this.tick)
  }

  /** Returns false while the picture is still easing to a stop */
  private show(m: Moment, still: boolean, dt: number): boolean {
    // Scrolled past: fetch no more pictures, but keep the copy and the rail in step
    const gone = this.goal > this.end + 0.98, ask = `${m.strip}:${Math.floor(m.p * 12)}:${(this.moved ||= this.y > 0.02)}`
    if (gone) { this.frames.stop(); this.asked = '' } else if (ask !== this.asked) { this.asked = ask; const order = this.order(m); this.frames.want(order, m.p, this.moved); this.live?.want(order) }
    const live = !!this.live?.show(m)
    this.stage.dataset.live = live ? 'on' : ''
    const film = !live && !gone, drawn = live || (film && this.frames.draw(m.strip, m.p, still, dt))
    if (drawn) { this.cut = false; this.stage.dataset.ready = 'on' }
    // After a jump, rather a dark moment than the new headline over a picture of another room. Between strips the last picture stays.
    else if (film && this.cut && this.frames.empty(m.strip)) this.stage.dataset.ready = this.stage.dataset.cut = 'wait'
    this.placeNotes(m, film ? this.frames.shown : m.p, drawn && !(film && (this.frames.tall(m.strip) || this.frames.far > 5)))
    // Copy: a link shows the heading of the chapter it leads to
    const s = m.seg, chapter = s.kind === 'phase' ? s.chapter : s.kind === 'link' ? (m.t > 0.45 ? s.to : s.from) : '', key = s.kind === 'opening' ? (m.t < 0.42 ? 'opening' : '') : s.kind === 'link' ? (m.t > 0.45 ? `${s.to}.title` : '') : s.key
    if (key !== this.activeKey) {
      this.activeKey = key
      this.stage.querySelectorAll<HTMLElement>('[data-copy]').forEach((el) => { const on = el.dataset.copy!.split(' ').includes(key); el.toggleAttribute('data-on', on); el.inert = !on })
      this.stage.querySelectorAll<HTMLElement>('[data-step]').forEach((el) => { const on = el.dataset.step === key; el.toggleAttribute('data-on', on); if (on) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current') })
      this.steps = [...this.stage.querySelectorAll<HTMLElement>(`[data-copy="${key}"] [data-at]`)]; this.step = undefined
    }
    const now = this.steps.findLast((el) => m.p >= +el.dataset.at!); if (now !== this.step) { this.steps.forEach((el) => el.toggleAttribute('data-on', el === now)); this.step = now }
    if (chapter !== this.chapter) { this.chapter = chapter; this.stage.dataset.chapter = chapter; this.stage.querySelectorAll<HTMLElement>('[data-jump]').forEach((el) => { if (el.dataset.jump === chapter) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current') }) }
    // The tape stays that of the room being left until its name changes
    this.stage.style.setProperty('--p', s.kind === 'phase' ? m.p.toFixed(4) : s.kind === 'link' && m.t <= 0.45 ? '1' : '0')
    return !film || this.frames.rested
  }
  /** What to load: this strip, the next two, then the previous one. */
  private order(m: Moment) {
    const list = [...new Set(this.segments.map((s) => (s.kind === 'phase' ? s.chapter : s.key)))], i = list.indexOf(m.strip)
    return [list[i], list[i + 1], list[i + 2], list[i - 1]].filter(Boolean)
  }

  /** The labels are placed on the wide pictures only, and never on a picture from another moment */
  private placeNotes(m: Moment, p: number, on: boolean) {
    const list = on && this.root.clientWidth >= 900 ? NOTES[m.strip] : undefined
    for (const [k, els] of this.notes) if (k !== m.strip || !list) els.forEach((e) => (e.hidden = true))
    if (!list) return
    let els = this.notes.get(m.strip)
    if (!els) { els = list.map((n) => { const e = document.createElement('span'); e.className = 'tape'; e.textContent = n.text; e.hidden = true; this.noteLayer.append(e); return e }); this.notes.set(m.strip, els) }
    const W = this.stage.clientWidth, H = this.stage.clientHeight, k = Math.max(W / 16, H / 9), w = 16 * k, h = 9 * k
    // Not behind the headline either
    const head = this.stage.querySelector<HTMLElement>('.story > header[data-on]'), right = head ? head.offsetLeft + head.offsetWidth : 0, top = head ? head.offsetTop - 34 : 0
    list.forEach((n, i) => {
      const f = p * (n.at.length - 1), a = n.at[Math.floor(f)], b = n.at[Math.min(n.at.length - 1, Math.ceil(f))], e = els![i], t = f % 1
      if (!a || !b) { e.hidden = true; return }
      const x = (W - w) / 2 + (a[0] + (b[0] - a[0]) * t) * w, y = (H - h) / 2 + (a[1] + (b[1] - a[1]) * t) * h
      e.hidden = x < 24 || x > W - 150 || (x < right && y > top) || y < 84 || y > H * (m.strip === 'exterior' ? 0.83 : 0.62); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${i % 2 ? 1.6 : -2.2}deg)`
    })
  }

  /** Scroll to a phase, or to the start of a chapter. */
  jump(key: string) {
    const k = key.includes('.') || key === 'exterior' ? key : `${key}.before`, top = this.root.getBoundingClientRect().top + scrollY - this.bar + offsetOf(this.segments, k) * this.h
    scrollTo({ top, behavior: 'instant' }); this.y = this.read(); this.cut = true; this.wake()
  }
  get names() { return this.chapters.map((c) => CHAPTERS.find((q) => q.id === c)!.name) }
  dispose() { this.off.abort(); cancelAnimationFrame(this.raf); this.frames.dispose(); this.live?.dispose(); this.notes.forEach((l) => l.forEach((e) => e.remove())) }
}
