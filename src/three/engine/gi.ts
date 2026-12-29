import * as THREE from 'three'
import { LightProbeGridWebGL } from 'three/examples/jsm/lighting/LightProbeGridWebGL.js'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

/** One baked lighting state of a room, at story progress p. */
export interface GIState { id: string; p: number }

type Grid = LightProbeGridWebGL & { _renderTarget: THREE.WebGL3DRenderTarget; texture: THREE.Texture | null; resolution: THREE.Vector3; boundingBox: THREE.Box3 }

/**
 * Global illumination for one room: a grid of light probes that holds how daylight, lamps and glowing
 * strips bounce between walls, floor and furniture. Baked per story state and blended while scrolling.
 */
export class RoomGI {
  readonly grid: Grid
  private states: { p: number; id: string; tex: THREE.Data3DTexture }[] = []
  private out: THREE.WebGL3DRenderTarget | null = null
  private quad: FullScreenQuad | null = null
  private last = ''
  private dims: [number, number, number]

  constructor(readonly bounds: THREE.Box3, spacing = 0.95) {
    const s = bounds.getSize(new THREE.Vector3()), n = (d: number, min: number) => Math.max(min, Math.round(d / spacing))
    this.dims = [n(s.x, 3), Math.max(3, Math.round(s.y / 0.7)), n(s.z, 3)]
    this.grid = new LightProbeGridWebGL(s.x, s.y, s.z, ...this.dims) as unknown as Grid
    bounds.getCenter(this.grid.position)
    this.grid.updateBoundingBox()
    this.grid.visible = false
  }

  get size() { const [x, y, z] = this.dims; return { w: x, h: y, d: 7 * (z + 2), floats: x * y * 7 * (z + 2) * 4 } }

  /** Render the probes for the scene as it stands now and store the result as a state. */
  bake(renderer: THREE.WebGLRenderer, scene: THREE.Scene, state: GIState, o: { bounces?: number; cube?: number } = {}): Float32Array {
    this.grid.visible = true
    this.grid.bake(renderer, scene, { cubemapSize: o.cube ?? 16, near: 0.03, far: 400, bounces: o.bounces ?? 2 })
    const { w, h, d, floats } = this.size, data = new Float32Array(floats), gl = renderer.getContext() as WebGL2RenderingContext
    const prev = renderer.getRenderTarget(), layer = new Float32Array(w * h * 4)
    for (let z = 0; z < d; z++) { renderer.setRenderTarget(this.grid._renderTarget, z); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, layer); data.set(layer, z * w * h * 4) }
    renderer.setRenderTarget(prev)
    this.setState(state, data)
    return data
  }

  setState(state: GIState, data: Float32Array) {
    const { w, h, d } = this.size, half = new Uint16Array(data.length)
    for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.max(-65000, Math.min(65000, data[i])))
    const tex = new THREE.Data3DTexture(half, w, h, d)
    tex.format = THREE.RGBAFormat; tex.type = THREE.HalfFloatType; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true
    this.states = this.states.filter((s) => s.id !== state.id); this.states.push({ ...state, tex }); this.states.sort((a, b) => a.p - b.p)
    this.last = ''
    this.grid.visible = true
  }

  /** File layout: consecutive half-float atlases in the order of `order`. */
  loadStates(order: GIState[], buf: ArrayBuffer) {
    const n = this.size.floats, all = new Uint16Array(buf)
    if (all.length !== n * order.length) return false
    order.forEach((s, i) => { const f = new Float32Array(n); for (let k = 0; k < n; k++) f[k] = THREE.DataUtils.fromHalfFloat(all[i * n + k]); this.setState(s, f) })
    return true
  }

  get ready() { return this.states.length > 0 }

  /** Select or blend the baked states for progress p. */
  update(renderer: THREE.WebGLRenderer, p: number) {
    const s = this.states
    if (!s.length) return
    let i = 0
    while (i < s.length - 1 && p >= s[i + 1].p) i++
    const a = s[i], b = s[Math.min(i + 1, s.length - 1)]
    let t = a === b ? 0 : Math.min(1, Math.max(0, (p - a.p) / (b.p - a.p)))
    t = Math.round(t * 48) / 48
    const key = `${a.id}|${b.id}|${t}`
    if (key === this.last) return
    this.last = key
    if (t === 0 || t === 1) { this.grid.texture = t ? b.tex : a.tex; return }
    const { w, h, d } = this.size
    if (!this.out) {
      this.out = new THREE.WebGL3DRenderTarget(w, h, d, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })
      this.quad = new FullScreenQuad(new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { a: { value: null }, b: { value: null }, t: { value: 0 }, z: { value: 0 } },
        vertexShader: 'in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader: 'precision highp float; precision highp sampler3D; uniform sampler3D a,b; uniform float t; uniform int z; out vec4 o; void main(){ ivec3 q=ivec3(ivec2(gl_FragCoord.xy),z); o=mix(texelFetch(a,q,0),texelFetch(b,q,0),t); }' }))
    }
    const u = (this.quad!.material as THREE.RawShaderMaterial).uniforms, prev = renderer.getRenderTarget(), auto = renderer.autoClear
    u.a.value = a.tex; u.b.value = b.tex; u.t.value = t
    renderer.autoClear = false
    for (let z = 0; z < d; z++) { u.z.value = z; renderer.setRenderTarget(this.out, z); this.quad!.render(renderer) }
    renderer.setRenderTarget(prev); renderer.autoClear = auto
    this.grid.texture = this.out.texture
  }

  dispose() { this.states.forEach((s) => s.tex.dispose()); this.out?.dispose(); this.quad?.dispose(); (this.grid as unknown as { dispose(): void }).dispose() }
}
