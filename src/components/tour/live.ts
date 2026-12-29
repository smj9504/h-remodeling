import type { Moment } from './timeline.ts'

/** Messages to the render worker */
export type ToWorker =
  | { type: 'init'; canvas: OffscreenCanvas; w: number; h: number; dpr: number }
  | { type: 'size'; w: number; h: number; dpr: number }
  | { type: 'want'; strips: string[] }
  | { type: 'show'; strip: string; p: number; px: number; py: number }
export type FromWorker = { type: 'ready'; strips: string[] } | { type: 'shown'; strip: string } | { type: 'quit'; why: string }

/** Real-time 3D is only for machines that will clearly run it well. Everyone else keeps the pre-rendered frames. */
export function canGoLive(): boolean {
  try {
    const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
    if (new URLSearchParams(location.search).has('frames')) return false
    if (new URLSearchParams(location.search).has('live')) return 'OffscreenCanvas' in window
    if (!('OffscreenCanvas' in window) || n.connection?.saveData || !matchMedia('(pointer: fine) and (min-width: 1024px)').matches || innerWidth / innerHeight < 1.2) return false
    if ((n.deviceMemory ?? 8) < 8 || (n.hardwareConcurrency ?? 8) < 8) return false
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); if (!gl) return false
    const info = gl.getExtension('WEBGL_debug_renderer_info'), name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return !/swiftshader|llvmpipe|software|basic render|mali|adreno|powervr|intel.*(hd|uhd)/i.test(name)
  } catch { return false }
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
