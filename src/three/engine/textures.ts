import * as THREE from 'three'
import { NOISE } from './noise.glsl'
import { RECIPES, type Recipe, type RecipeName } from './recipes'

export interface SurfaceMaps {
  map: THREE.Texture
  normalMap: THREE.Texture
  /** R = cavity AO, G = roughness, B = metalness (glTF packing) */
  orm: THREE.Texture
  size: [number, number]
}

export interface SurfaceOverrides { cA?: string; cB?: string; cC?: string; k?: [number, number, number, number]; seed?: number }

const VERT = /* glsl */ `out vec2 vUvT; void main(){ vUvT=uv; gl_Position=vec4(position.xy,0.,1.); }`

/**
 * Bakes the GLSL surface recipes to tileable PBR maps on the GPU. Nothing is downloaded:
 * every wood, stone, brick and fabric on the site is generated on the visitor's device.
 */
export class TextureBaker {
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private cache = new Map<string, SurfaceMaps>()
  private targets: THREE.WebGLRenderTarget[] = []
  private owned = new Map<string, { targets: THREE.WebGLRenderTarget[]; users: Set<object> }>()
  private aniso: number

  constructor(private renderer: THREE.WebGLRenderer, public scale = 1) {
    this.scene.add(this.quad)
    this.quad.frustumCulled = false
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  }

  private readonly probe = new Uint8Array(4)
  /** One half-float work surface, reused by bakes of the same size: a queue of them exhausts slow devices. */
  private scratch: THREE.WebGLRenderTarget | null = null
  private workspace(w: number, h: number) {
    if (this.scratch && (this.scratch.width !== w || this.scratch.height !== h)) this.finish()
    return (this.scratch ??= new THREE.WebGLRenderTarget(w, h, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }))
  }
  /** Free the work surface and wait until the device has caught up. Call between large groups of surfaces. */
  finish() { this.scratch?.dispose(); this.scratch = null; this.renderer.getContext().finish() }
  /** `user` is whoever keeps the maps alive; see release(). */
  get(name: RecipeName, o: SurfaceOverrides = {}, user: object = this): SurfaceMaps {
    const key = name + JSON.stringify(o)
    let m = this.cache.get(key)
    if (!m) { const from = this.targets.length; this.cache.set(key, (m = this.bake(RECIPES[name] as Recipe, o))); this.owned.set(key, { targets: this.targets.slice(from), users: new Set() }) }
    this.owned.get(key)!.users.add(user)
    return m
  }
  /** Free every texture that only `user` was still using. */
  release(user: object) {
    for (const [key, { targets, users }] of this.owned) if (users.delete(user) && !users.size) { targets.forEach((t) => t.dispose()); this.targets = this.targets.filter((t) => !targets.includes(t)); this.owned.delete(key); this.cache.delete(key) }
  }

  private bake(r: Recipe, o: SurfaceOverrides): SurfaceMaps {
    const w = Math.max(128, r.res[0] * this.scale), h = Math.max(128, r.res[1] * this.scale)
    const col = (c?: string) => new THREE.Color(c ?? '#808080')
    const uniforms = {
      cA: { value: col(o.cA ?? r.cA) }, cB: { value: col(o.cB ?? r.cB) }, cC: { value: col(o.cC ?? r.cC) },
      k: { value: new THREE.Vector4(...(o.k ?? r.k ?? [0, 0, 0, 0])) },
    }
    const seed = Math.trunc((o.seed ?? r.seed ?? 1) * 101)
    const map = this.target(w, h, THREE.SRGBColorSpace)
    const nrm = this.target(w, h, THREE.NoColorSpace)
    const orm = this.target(w, h, THREE.NoColorSpace)
    // Slow devices silently drop work when dozens of large textures are queued, and those materials turn black. So wait for each picture (alpha is 1 all the way through) and draw a lost one again.
    for (let i = 0; ; i++) {
      const raw = this.workspace(w, h)
      this.pass(raw, /* glsl */ `
        layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; in vec2 vUvT; uniform vec3 cA,cB,cC; uniform vec4 k;
        const int S=${seed}; ${NOISE}
        void surface(vec2 uv,out vec3 col,out float h,out float rough,out float metal){ ${r.glsl} }
        void main(){ vec3 c; float h,ro,me; surface(vUvT,c,h,ro,me); o0=vec4(max(c,0.),1.); o1=vec4(h,clamp(ro,.04,1.),me,1.); }`, uniforms)
      this.pass(map, /* glsl */ `out vec4 o; in vec2 vUvT; uniform sampler2D a; void main(){ o=texture(a,vUvT); }`, { a: { value: raw.textures[0] } })
      this.pass(nrm, /* glsl */ `out vec4 o; in vec2 vUvT; uniform sampler2D a; uniform vec2 px; uniform vec2 m;
        float H(vec2 d){ return texture(a,vUvT+d*px).x; }
        void main(){ float l=H(vec2(-1,0)),r=H(vec2(1,0)),b=H(vec2(0,-1)),t=H(vec2(0,1)),bl=H(vec2(-1)),br=H(vec2(1,-1)),tl=H(vec2(-1,1)),tr=H(vec2(1));
          vec2 g=vec2((2.*r+br+tr)-(2.*l+bl+tl),(2.*t+tl+tr)-(2.*b+bl+br))/8.; vec3 n=normalize(vec3(-g*m,1.)); o=vec4(n*.5+.5,texture(a,vUvT).w); }`,
        { a: { value: raw.textures[1] }, px: { value: new THREE.Vector2(1 / w, 1 / h) }, m: { value: new THREE.Vector2(r.relief / (r.size[0] / w), r.relief / (r.size[1] / h)) } })
      this.pass(orm, /* glsl */ `out vec4 o; in vec2 vUvT; uniform sampler2D a; uniform vec2 px; uniform float cav;
        void main(){ vec4 d=texture(a,vUvT); float s=0.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++) s+=texture(a,vUvT+vec2(x,y)*2.5*px).x; float ao=clamp(1.-max(0.,s/25.-d.x)*cav,.35,1.); o=vec4(ao,d.y,d.z,d.w); }`,
        { a: { value: raw.textures[1] }, px: { value: new THREE.Vector2(1 / w, 1 / h) }, cav: { value: Math.min(2.2, r.relief * 900) } })
      if ([map, nrm, orm].every((x) => { this.renderer.readRenderTargetPixels(x, 0, 0, 1, 1, this.probe); return this.probe[3] > 0 })) break
      if (i === 3) { console.warn('A surface texture came back empty'); break }
      this.finish()
    }
    return { map: map.texture, normalMap: nrm.texture, orm: orm.texture, size: r.size }
  }

  /** A second view of a baked texture with its own repeat/rotation, sharing the same GPU memory. */
  view(t: THREE.Texture, repeat: [number, number], turn = false): THREE.Texture {
    const c = t.clone()
    c.isRenderTargetTexture = true
    c.repeat.set(...repeat); if (turn) c.rotation = Math.PI / 2
    const props = this.renderer.properties as unknown as { get(o: object): Record<string, unknown> }
    const from = props.get(t), to = props.get(c)
    to.__webglTexture = from.__webglTexture; to.__webglInit = true; to.__version = c.version
    return c
  }

  private target(w: number, h: number, colorSpace: THREE.ColorSpace) {
    const t = new THREE.WebGLRenderTarget(w, h, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: this.aniso, colorSpace,
    })
    this.targets.push(t)
    return t
  }

  private pass(target: THREE.WebGLRenderTarget, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
    const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: `precision highp float; in vec3 position; in vec2 uv; ${VERT}`, fragmentShader: `precision highp float; ${fragmentShader}`, uniforms, depthTest: false, depthWrite: false })
    this.quad.material = mat
    const prev = this.renderer.getRenderTarget()
    const tone = this.renderer.toneMapping
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.setRenderTarget(target)
    this.renderer.render(this.scene, this.cam)
    this.renderer.setRenderTarget(prev)
    this.renderer.toneMapping = tone
    mat.dispose()
  }

  dispose() { this.scratch?.dispose(); this.targets.forEach((t) => t.dispose()); this.cache.clear(); this.quad.geometry.dispose() }
}
