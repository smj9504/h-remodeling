import type { Moment } from './timeline.ts'

/** Messages to the render worker */
export type ToWorker =
  | { type: 'init'; canvas: OffscreenCanvas; w: number; h: number; dpr: number }
  | { type: 'size'; w: number; h: number; dpr: number }
  | { type: 'want'; strips: string[] }
  | { type: 'show'; strip: string; p: number; px: number; py: number }
export type FromWorker = { type: 'ready'; strips: string[] } | { type: 'shown'; strip: string } | { type: 'quit'; why: string }

/** The frames are photographs-from-3D and look more real than anything drawn live, so live 3D is only shown on request: add ?live to the address. */
export function canGoLive(): boolean {
  try { return new URLSearchParams(location.search).has('live') && 'OffscreenCanvas' in window } catch { return false }
}

/** Main-thread side of the live 3D view. The scenes are built and drawn in a worker, so scrolling never stutters. */
export class LiveView {
  private worker: Worker
  private ready = new Set<string>()
  private shown = ''
  private asked = ''
  private mouse: [number, number] = [0, 0]
  private paused = false
  private off = new AbortController()

  constructor(private canvas: HTMLCanvasElement, private wake: () => void, private quit: () => void) {
    this.worker = new Worker(new URL('./live.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'ready') { this.ready = new Set(data.strips); this.asked = ''; this.wake() }
      if (data.type === 'shown') { if (this.shown !== data.strip) { this.shown = data.strip; this.wake() } }
      if (data.type === 'quit') { this.dispose(); this.quit() }
    }
    this.worker.onerror = () => { this.dispose(); this.quit() }
    const offscreen = canvas.transferControlToOffscreen(), r = canvas.getBoundingClientRect()
    this.send({ type: 'init', canvas: offscreen, w: r.width, h: r.height, dpr: Math.min(devicePixelRatio || 1, 1.5) }, [offscreen])
    addEventListener('pointermove', (e) => { this.mouse = [e.clientX / innerWidth - 0.5, 0.5 - e.clientY / innerHeight]; if (this.shown) this.wake() }, { passive: true, signal: this.off.signal })
  }
  private send(m: ToWorker, t: Transferable[] = []) { this.worker.postMessage(m, t) }
  resize(w: number, h: number) { this.asked = ''; this.send({ type: 'size', w, h, dpr: Math.min(devicePixelRatio || 1, 1.5) }) }
  want(strips: string[]) { this.send({ type: 'want', strips }) }
  pause(v: boolean) { this.paused = v }
  /** True when the live picture for this strip is on the canvas. */
  show(m: Moment): boolean {
    if (this.paused || !this.ready.has(m.strip)) { this.shown = this.ready.has(m.strip) ? this.shown : ''; return false }
    const key = `${m.strip}|${m.p.toFixed(4)}|${this.mouse}`
    if (key !== this.asked) { this.asked = key; this.send({ type: 'show', strip: m.strip, p: m.p, px: this.mouse[0], py: this.mouse[1] }) }
    return this.shown === m.strip
  }
  dispose() { this.off.abort(); this.worker.terminate() }
}
