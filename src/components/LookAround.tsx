'use client'
import { useEffect, useRef, useState } from 'react'
import type { Spot } from '@/content/finishes'
import { drag, hold, reachOf, turnOf, type Turn } from '@/lib/around'

const FADE = 380, STEP = Math.PI / 6
const VERTEX = `#version 300 es
in vec2 p; out vec2 q; void main() { q = p; gl_Position = vec4(p, 0., 1.); }`
/** The pictures are wrapped around the visitor like a cylinder. This lays the part they look at out flat, so what is straight in the room is straight on the screen. */
const FRAGMENT = `#version 300 es
precision highp float; uniform sampler2D now, next; uniform float fade, yaw, reach; uniform vec4 turn; in vec2 q; out vec4 color;
void main() {
  float x = q.x * reach, y = mix(turn.z, turn.w, q.y * .5 + .5); vec2 at = vec2((yaw + atan(x) + turn.x) / turn.y, (turn.w - y / sqrt(1. + x * x)) / (turn.w - turn.z));
  color = vec4(mix(texture(now, at).rgb, texture(next, at).rgb, fade), 1.);
}`

/** Draws only while something moves */
class View {
  private gl: WebGL2RenderingContext; private at: Record<string, WebGLUniformLocation | null> = {}; private tex: WebGLTexture[]; private frame = 0; private watch: ResizeObserver
  private yaw = 0; private reach = 1; private fadeFrom = -1; private waiting?: TexImageSource; private speed = 0; private last = 0; private move?: { from: number; to: number; t0: number; ms: number }; private any = false; private gone = false
  private held?: { id: number; x: number; trail: [number, number][] }; private off = new AbortController()
  constructor(private canvas: HTMLCanvasElement, private turn: Turn, private still: boolean, private onTouched: () => void) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false }); if (!gl) throw new Error('no WebGL'); this.gl = gl
    const prog = gl.createProgram()!; for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(prog, s) }
    gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('no shader'); gl.useProgram(prog); for (const n of ['now', 'next', 'fade', 'yaw', 'reach', 'turn']) this.at[n] = gl.getUniformLocation(prog, n)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
    this.tex = [0, 1].map(() => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3)); const set = (k: number, v: number) => gl.texParameteri(gl.TEXTURE_2D, k, v); set(gl.TEXTURE_MIN_FILTER, gl.LINEAR); set(gl.TEXTURE_MAG_FILTER, gl.LINEAR); set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); set(gl.TEXTURE_WRAP_S, turn.full ? gl.REPEAT : gl.CLAMP_TO_EDGE); return t })
    gl.uniform4f(this.at.turn, turn.left, turn.span, turn.low, turn.high); gl.uniform1i(this.at.now, 0); gl.uniform1i(this.at.next, 1)
    this.watch = new ResizeObserver(() => { const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d); if (!w || !h) return; canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); this.reach = reachOf(turn, w / h); this.draw(performance.now()) }); this.watch.observe(canvas)
    const x = (e: PointerEvent) => { const b = canvas.getBoundingClientRect(); return ((e.clientX - b.left) / b.width) * 2 - 1 }
    const down = (e: PointerEvent) => { if (e.button || this.held) return; canvas.setPointerCapture(e.pointerId); this.held = { id: e.pointerId, x: x(e), trail: [] }; this.move = undefined; this.speed = 0; canvas.dataset.held = '' }
    const slide = (e: PointerEvent) => { const h = this.held; if (h?.id !== e.pointerId) return; const to = x(e); if (to === h.x) return; this.yaw = hold(turn, drag(this.yaw, h.x, to, this.reach), this.reach); h.x = to; h.trail = [...h.trail.filter(([t]) => e.timeStamp - t < 90), [e.timeStamp, this.yaw]]; this.onTouched(); this.go() }
    const up = (e: PointerEvent) => { const h = this.held; if (h?.id !== e.pointerId) return; this.held = undefined; delete canvas.dataset.held; const [a] = h.trail, b = h.trail[h.trail.length - 1]; if (!this.still && e.type === 'pointerup' && a && b[0] > a[0] && e.timeStamp - b[0] < 60) { this.speed = Math.max(-4, Math.min(4, ((b[1] - a[1]) / (b[0] - a[0])) * 1000)); this.go() } }
    const { signal } = this.off; canvas.addEventListener('pointerdown', down, { signal }); canvas.addEventListener('pointermove', slide, { signal }); canvas.addEventListener('pointerup', up, { signal }); canvas.addEventListener('pointercancel', up, { signal })
  }
  /** The next picture of the room. It fades in over the one on show; one that comes meanwhile waits its turn. */
  show(im: TexImageSource) {
    if (this.fadeFrom >= 0) { this.waiting = im; return }
    this.put(this.any ? 1 : 0, im); if (!this.any) { this.any = true; if (!this.still) { this.yaw = hold(this.turn, -0.45, this.reach); this.to(0, 1500) } } else this.fadeFrom = performance.now() - (this.still ? FADE : 0)
    this.draw(performance.now())
  }
  /** A step to the left (-1) or to the right (1) */
  step(by: number) { this.speed = 0; const from = this.move?.to ?? this.yaw; this.to(hold(this.turn, from + by * STEP, this.reach), this.still ? 0 : 520) }
  private to(to: number, ms: number) { this.move = { from: this.yaw, to, t0: performance.now(), ms }; this.go() }
  private put(i: number, im: TexImageSource) { const { gl } = this; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im) }
  private go() { if (!this.frame && !this.gone) { this.last = performance.now(); this.frame = requestAnimationFrame((t) => this.draw(t)) } }
  private draw(now: number) {
    cancelAnimationFrame(this.frame); this.frame = 0; if (this.gone || !this.any) return
    const { gl, move } = this, dt = Math.min(0.05, Math.max(0, now - this.last) / 1000); this.last = now
    if (move) { const k = move.ms ? Math.min(1, Math.max(0, now - move.t0) / move.ms) : 1; this.yaw = hold(this.turn, move.from + (move.to - move.from) * (1 - (1 - k) ** 3), this.reach); if (k === 1) this.move = undefined }
    if (this.speed) { this.yaw = hold(this.turn, this.yaw + this.speed * dt, this.reach); this.speed *= Math.exp(-dt / 0.32); if (Math.abs(this.speed) < 0.02) this.speed = 0 }
    let fade = this.fadeFrom < 0 ? 0 : Math.min(1, Math.max(0, now - this.fadeFrom) / FADE); if (fade === 1) { this.tex.reverse(); for (const i of [0, 1]) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]) } this.fadeFrom = -1; fade = 0; const w = this.waiting; if (w) { this.waiting = undefined; this.show(w); return } }
    gl.uniform1f(this.at.fade, fade); gl.uniform1f(this.at.reach, this.reach); gl.uniform1f(this.at.yaw, this.turn.full ? this.yaw % (2 * Math.PI) : this.yaw); gl.drawArrays(gl.TRIANGLES, 0, 3); this.canvas.dataset.yaw = String(Math.round((this.yaw * 180) / Math.PI))
    if (this.move || this.speed || this.fadeFrom >= 0) this.go()
  }
  end() { this.gone = true; cancelAnimationFrame(this.frame); this.watch.disconnect(); this.off.abort(); this.gl.getExtension('WEBGL_lose_context')?.loseContext() }
  get widest(): number { return this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) }
}

/**
 * The room to turn around in. `id`: the names of its pictures, from the bottom up; `load` fetches one of them. The new ones are put on top of each other out of sight and then shown at once.
 * `onSettled` as in FinishPicker; `onFail` when this browser cannot draw it.
 */
export function LookAround({ spot, id, again, load, onSettled, onFail }: { spot: Spot; id: string; again: number; load: (name: string) => HTMLImageElement; onSettled: (id: string, ok: boolean) => void; onFail: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<View>(null), [shown, setShown] = useState(''), [touched, setTouched] = useState(false)
  useEffect(() => {
    const el = canvas.current!, lost = (e: Event) => { e.preventDefault(); if (view.current) onFail() }
    try { view.current = new View(el, turnOf(spot), matchMedia('(prefers-reduced-motion: reduce)').matches, () => setTouched(true)) } catch { onFail(); return }
    el.addEventListener('webglcontextlost', lost); return () => { const v = view.current; view.current = null; el.removeEventListener('webglcontextlost', lost); v?.end() }
  }, [spot, onFail])
  useEffect(() => {
    let here = true; const all = id.split(' ').map(load)
    void Promise.all(all.map((im) => im.decode().then(() => true, () => im.complete && im.naturalWidth > 0))).then((ok) => {
      const v = view.current; if (!here || !v) return; if (!ok.every(Boolean)) { onSettled(id, false); return }
      const k = Math.min(1, v.widest / all[0].naturalWidth), sheet = document.createElement('canvas'); sheet.width = Math.round(all[0].naturalWidth * k); sheet.height = Math.round(all[0].naturalHeight * k); const x = sheet.getContext('2d', { alpha: false })!; for (const im of all) x.drawImage(im, 0, 0, sheet.width, sheet.height)
      v.show(sheet); setShown(id); onSettled(id, true)
    }); return () => { here = false }
  }, [id, again, load, onSettled])
  const step = (by: number) => { setTouched(true); view.current?.step(by) }
  return (
    <div className="around" data-on={shown ? '' : undefined} onKeyDown={(e) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); step(by) } }}>
      <canvas ref={canvas} data-shown={shown} aria-hidden="true" />
      {shown && <><button type="button" aria-label="Turn left" onClick={() => step(-1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button><button type="button" aria-label="Turn right" onClick={() => step(1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>{!touched && <p>Drag to look around</p>}</>}
    </div>
  )
}
