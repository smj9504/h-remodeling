import * as THREE from 'three'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'
import { NOISE } from '../engine/noise.glsl'
import type { Stage, FieldItem } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, extrude, merge, pipe, rng, softBox, tube, type V3 } from './geo'
import { circle } from './envelope'

// ---- shader layers used by the three add-on scenes ---------------------------------------------------

type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }

/** Chain one more edit onto a room material. Call it on the final material: copies made later lose it. */
function patch(m: LitMaterial, key: string, edit: (s: Shader) => void) {
  const before = m.onBeforeCompile, k = m.customProgramCacheKey()
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); edit(s as unknown as Shader) }
  m.customProgramCacheKey = () => k + '|' + key
  m.needsUpdate = true
  return m
}

/** What weather() writes: 0 the shaded picture, 1 albedo, 2 roughness and metal, 3 normal. Only Stills.flat changes it. */
const BAKE = { value: 0 }
const WEAR = new WeakMap<THREE.Material, { glsl: string; pars: string; uniforms: Record<string, THREE.IUniform> }>()
const squareCam = (c: THREE.PerspectiveCamera) => Math.abs(Math.abs(c.fov) - 90) < 1e-3 && Math.abs(c.aspect - 1) < 1e-3

/**
 * Room-scale wear painted over a tiling surface: traffic paths, stains, cracks, algae. `glsl` sees
 * W (world position), c (albedo) and R (roughness multiplier, or absolute when Ra >= 0) and edits them.
 */
export function weather(m: LitMaterial, glsl: string, pars = '', uniforms: Record<string, THREE.IUniform> = {}): LitMaterial {
  WEAR.set(m, { glsl, pars, uniforms })
  return patch(m, 'w' + glsl + pars, (s) => {
    Object.assign(s.uniforms, uniforms, { uBake: BAKE })
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `${NOISE.replace(/precision[^;]+;/g, '')}\nconst int S=5; uniform int uBake;\n${pars}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat wearR=1.,wearRa=-1.;\n{ vec3 W=vWipePos; vec3 c=diffuseColor.rgb; float R=1.,Ra=-1.; ${glsl}\n diffuseColor.rgb=max(c,0.); wearR=R; wearRa=Ra; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(wearRa>=0.?wearRa:roughnessFactor*wearR,.04,1.);')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif(uBake==1) gl_FragColor=vec4(diffuseColor.rgb,1.); if(uBake==2) gl_FragColor=vec4(1.,roughnessFactor,metalnessFactor,1.); if(uBake==3) gl_FragColor=vec4(normalize(normal-nonPerturbedNormal+vec3(0.,0.,1.))*.5+.5,1.);')
  })
}

/** cells-per-metre noise for weather() layers: w2(world xz, frequency, octaves, seed) */
export const WORLD_NOISE = /* glsl */ `
float w2(vec2 p,float f,int o,int s){ return fbm(p/64.+.5,ivec2(int(64.*f)),o,s); }
float line(float d,float w,float fw){ return 1.-ss(w,w+max(fw,.0008),abs(d)); }
/* hairline that fades instead of swelling once it is thinner than a pixel */
float hair(float d,float w){ float f=fwidth(d); return (1.-ss(w,w+f,abs(d)))*min(1.,(2.*w+.25*f)/max(f,1e-5)); }`

/**
 * Sky fill for things outside an interior set. Interior materials take their ambient light from the room's
 * probes, which know nothing about the open sky, so yard objects get a simple hemisphere instead. `gain` brightens the
 * whole yard, because daylight outside is many stops above a room and should burn out a little through the windows.
 */
export function skylit(o: THREE.Object3D, k = 1, gain = 1): void {
  o.traverse((q) => {
    const mesh = q as THREE.Mesh; if (!mesh.isMesh) return
    const m = mesh.material as LitMaterial
    const fill = (s: Shader) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n{ vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz); reflectedLight.indirectDiffuse=diffuseColor.rgb*mix(vec3(.30,.31,.25),vec3(.62,.74,.95),.5+.5*wn.y)*${(k * gain).toFixed(2)}; reflectedLight.directDiffuse*=${gain.toFixed(2)}; }`) }
    if (m.userData.skylit) return
    const c = (mesh as THREE.InstancedMesh).isInstancedMesh ? m : m.clone() as LitMaterial
    if (c !== m) { c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; mesh.material = c }
    c.userData = { ...c.userData, skylit: [k, gain] }; patch(c, `sky${k},${gain}`, fill)
  })
}

/** Daylight coming through thin cloth: curtains, shades. */
export function glow(m: LitMaterial, k: number): LitMaterial {
  return patch(m, 'glow' + k, (s) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.95,.86)*${k.toFixed(3)};`) })
}

const MIRROR_PARS = /* glsl */ `
uniform sampler2D uMir,uMirZ; uniform mat4 uMirVP,uMirInv; uniform vec2 uMirK;
vec3 mirrorRadiance(vec3 env,vec3 n,float rough){
  if(uMirK.x<.5) return env;
  vec3 wp=cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz, V=normalize(wp-cameraPosition), N=normalize((vec4(n,0.)*viewMatrix).xyz);
  vec4 q=uMirVP*vec4(wp,1.); vec2 uv=q.xy/q.w*.5+.5; float z=textureLod(uMirZ,uv,0.).x; vec4 h=uMirInv*vec4(vec3(uv,z)*2.-1.,1.);
  float d=clamp(length(h.xyz/h.w-wp),.02,60.), D=length(wp-cameraPosition), a=rough*rough;
  float foot=uMirK.y*d/(d+D); vec3 sum=vec3(0.); float ws=0.;
  float rot=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  for(int i=0;i<14;i++){ float u=(float(i)+.5)/15.2, r=a*sqrt(u/(1.-u)), t=float(i)*2.3999632+rot;
    vec3 H=normalize(N+vec3(cos(t),0.,sin(t))*r), Rv=reflect(V,H); Rv.y=abs(Rv.y);
    vec4 c=uMirVP*vec4(wp+Rv*d,1.); if(c.w<=0.) continue; vec2 s=clamp(c.xy/c.w*.5+.5,.002,.998);
    vec3 l=min(textureLod(uMir,s,log2(1.+(a*.45+r*.5)*foot)).rgb,vec3(16.)); float w=1./(1.+.06*dot(l,vec3(.33))); sum+=l*w; ws+=w; }
  return ws>0.?mix(sum/ws,env,smoothstep(.45,.8,rough)):env;
}`

/**
 * True reflections for a polished horizontal floor: the room is drawn once more from below the floor and
 * sampled with the surface's own roughness, so furniture legs mirror sharply at the contact and soften with distance.
 * Room reflection cubes cannot do this (they only know the walls). Light-probe bakes keep using the cube.
 */
export function mirror(stage: Stage, floors: THREE.Mesh[], y = 0, scale = 0.75): void {
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthTexture: new THREE.DepthTexture(16, 16, THREE.UnsignedIntType) })
  const u = { uMir: { value: rt.texture }, uMirZ: { value: rt.depthTexture }, uMirVP: { value: new THREE.Matrix4() }, uMirInv: { value: new THREE.Matrix4() }, uMirK: { value: new THREE.Vector2() } }
  const cam = new THREE.PerspectiveCamera(), size = new THREE.Vector2(), clip = new THREE.Plane(), pl = new THREE.Vector4(), q = new THREE.Vector4(), F = new THREE.Matrix4()
  let done = -1
  const draw = (r: THREE.WebGLRenderer, scene: THREE.Scene, main: THREE.Camera) => {
    const c = main as THREE.PerspectiveCamera
    if (c === cam) return
    // Probe and cube captures use square 90 degree cameras
    if (squareCam(c)) { u.uMirK.value.x = 0; return }
    if (r.info.render.frame === done) return
    const target = r.getRenderTarget(); if (target) size.set(target.width, target.height); else r.getDrawingBufferSize(size)
    const w = Math.max(16, Math.round(size.x * scale)), h = Math.max(16, Math.round(size.y * scale))
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h)
    const Y = stage.group.position.y + y
    // Camera reflected in the plane y = Y (keeps handedness by flipping its own x axis)
    F.makeScale(1, -1, 1).setPosition(0, 2 * Y, 0)
    cam.matrixAutoUpdate = false
    cam.matrixWorld.multiplyMatrices(F, c.matrixWorld).multiply(new THREE.Matrix4().makeScale(-1, 1, 1))
    cam.matrix.copy(cam.matrixWorld); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); cam.matrixWorldNeedsUpdate = false
    cam.near = c.near; cam.far = c.far; cam.projectionMatrix.copy(c.projectionMatrix); cam.projectionMatrix.elements[8] *= -1
    // Oblique near plane at the floor, so nothing below it is drawn
    clip.set(new THREE.Vector3(0, 1, 0), -Y - 0.001).applyMatrix4(cam.matrixWorldInverse); pl.set(clip.normal.x, clip.normal.y, clip.normal.z, clip.constant)
    const e = cam.projectionMatrix.elements
    q.set((Math.sign(pl.x) + e[8]) / e[0], (Math.sign(pl.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); pl.multiplyScalar(2 / pl.dot(q))
    e[2] = pl.x; e[6] = pl.y; e[10] = pl.z + 1; e[14] = pl.w
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    u.uMirVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); u.uMirInv.value.copy(u.uMirVP.value).invert()
    u.uMirK.value.set(1, (h * c.projectionMatrix.elements[5]) / 2)
    const seen = floors.map((f) => f.visible), auto = r.shadowMap.autoUpdate, clear = r.autoClear
    floors.forEach((f) => (f.visible = false)); r.shadowMap.autoUpdate = false; r.autoClear = true
    r.setRenderTarget(rt); r.state.buffers.depth.setMask(true); r.render(scene, cam)
    r.setRenderTarget(target); r.shadowMap.autoUpdate = auto; r.autoClear = clear; floors.forEach((f, i) => (f.visible = seen[i]))
    done = r.info.render.frame
  }
  const join = (f: THREE.Mesh) => {
    const next = f.onBeforeRender; f.userData.polish = (twin: THREE.Mesh) => { floors.push(twin); join(twin) }
    f.onBeforeRender = (r, s, c, g, m, q) => { draw(r, s as THREE.Scene, c); next.call(f, r, s, c, g, m, q) }
    patch(f.material as LitMaterial, 'mirror', (s) => {
      Object.assign(s.uniforms, u)
      s.fragmentShader = s.fragmentShader
        .replace('vec3 getIBLRadiance( const in vec3 viewDir', `${MIRROR_PARS}\nvec3 getIBLRadiance( const in vec3 viewDir`)
        .replace('return envMapColor.rgb * envMapIntensity;', 'return mirrorRadiance(envMapColor.rgb * envMapIntensity, normal, roughness);')
    })
  }
  floors.slice().forEach(join)
}

// ---- stills --------------------------------------------------------------------------------------------

/**
 * At p = 0 and p = 1 a scene may be frozen for tools/pathtrace.py, which reads plain geometry and textures and knows nothing
 * of shader edits. So when the main camera looks at a resting scene, every mesh registered here gives way to a twin that looks
 * the same but is made the ordinary way: baked maps, vertex colours, real leaves. While p moves, the light live version is used.
 */
class Stills {
  private p = 0
  private list: { live: THREE.Mesh; make: (r: THREE.WebGLRenderer) => THREE.Mesh; twins: Map<number, THREE.Mesh>; on: boolean }[] = []
  constructor(private stage: Stage) {
    // Created before any other animation, so wipes and tweens keep the last word on what is visible
    stage.tween((p) => { this.p = p; for (const q of this.list) if (q.on) { q.on = false; q.live.visible = true; q.twins.forEach((t) => (t.visible = false)) } })
  }

  add(live: THREE.Mesh, make: (r: THREE.WebGLRenderer) => THREE.Mesh) {
    const next = live.onBeforeRender; live.userData.keep = true; this.list.push({ live, make, twins: new Map(), on: false })
    live.onBeforeRender = (r, s, c, g, m, q) => { next.call(live, r, s, c, g, m, q); if (this.stage.exporting && this.p % 1 === 0 && !squareCam(c as THREE.PerspectiveCamera)) this.swap(r) }
  }
  private swap(r: THREE.WebGLRenderer) {
    for (const q of this.list) {
      if (q.on || !q.live.visible) continue
      let t = q.twins.get(this.p); q.on = true
      if (!t) {
        t = q.make(r); q.twins.set(this.p, t); t.castShadow = q.live.castShadow; const sky = (q.live.material as LitMaterial).userData.skylit as [number, number] | undefined; if (sky) skylit(t, ...sky)
        if (!(t as THREE.InstancedMesh).isInstancedMesh) { t.position.copy(q.live.position); t.quaternion.copy(q.live.quaternion); t.scale.copy(q.live.scale); q.live.parent!.add(t); t.updateWorldMatrix(true, false) }
        ;(q.live.userData.polish as ((m: THREE.Mesh) => void) | undefined)?.(t)
      }
      t.visible = true; q.live.visible = false
    }
  }

  /** Flat weathered surfaces: photograph the material square-on (from above or from the front) into one set of maps. */
  flat(live: THREE.Mesh, axis: 'y' | 'z', px = 4096): void {
    this.add(live, (r) => {
      const box = new THREE.Box3().setFromObject(live), c = box.getCenter(new THREE.Vector3()), d = box.getSize(new THREE.Vector3()), w = d.x, h = axis === 'y' ? d.z : d.y, k = (px * this.stage.mats.baker.scale) / Math.max(w, h)
      const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0.1, 3 + d[axis]); cam.position.copy(c); cam.position[axis] = box.max[axis] + 1; if (axis === 'y') cam.rotation.x = -Math.PI / 2
      const scene = new THREE.Scene(), probe = new THREE.Mesh(live.geometry, live.material); probe.matrixAutoUpdate = false; probe.matrix.copy(live.matrixWorld); scene.add(probe)
      const prev = r.getRenderTarget(), clear = r.autoClear; r.autoClear = true
      const [map, orm, normalMap] = [1, 2, 3].map((pass) => {
        const rt = new THREE.WebGLRenderTarget(Math.round(w * k), Math.round(h * k), { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, colorSpace: pass === 1 ? THREE.SRGBColorSpace : THREE.NoColorSpace })
        BAKE.value = pass; scene.background = new THREE.Color().setRGB(...(pass === 1 ? [0.05, 0.045, 0.036] : pass === 2 ? [1, 0.9, 0] : [0.5, 0.5, 1]) as V3); r.setRenderTarget(rt); r.state.buffers.depth.setMask(true); r.render(scene, cam); return rt.texture
      })
      BAKE.value = 0; r.setRenderTarget(prev); r.autoClear = clear
      const g = live.geometry.clone(), P = g.attributes.position, uv = new Float32Array(P.count * 2), v = new THREE.Vector3(); g.deleteAttribute('color')
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(live.matrixWorld); uv[i * 2] = (v.x - box.min.x) / w; uv[i * 2 + 1] = axis === 'y' ? (box.max.z - v.z) / h : (v.y - box.min.y) / h }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      const m = this.stage.mats.adopt(new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 })); m.name = 'baked'
      return this.stage.mesh(g, m)
    })
  }

  /** Weathered things with depth (steps, trim): keep the tiling texture and carry the dirt in vertex colours, `edge` metres apart. */
  tinted(live: THREE.Mesh, base: LitMaterial, mean: THREE.ColorRepresentation, edge = 0.05): void {
    const wear = WEAR.get(live.material as THREE.Material)!, c = new THREE.Color(mean), fine = new TessellateModifier(edge, 8).modify(live.geometry), n = fine.attributes.position.count, w = 1024, h = Math.ceil(n / w)
    this.add(live, (r) => {
      const g = fine.clone(), dots = new THREE.Points(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, uniforms: { ...wear.uniforms, uC: { value: c }, uM: { value: live.matrixWorld } },
        vertexShader: `precision highp float; precision highp int; in vec3 position; uniform mat4 uM; out vec3 W; void main(){ W=(uM*vec4(position,1.)).xyz; gl_PointSize=1.; gl_Position=vec4((vec2(gl_VertexID%${w},gl_VertexID/${w})+.5)/vec2(${w},${h})*2.-1.,0.,1.); }`,
        fragmentShader: `precision highp float; precision highp int; in vec3 W; out vec4 o; uniform vec3 uC; ${NOISE}\nconst int S=5;\n${wear.pars}\nvoid main(){ vec3 c=uC; float R=1.,Ra=-1.; ${wear.glsl}\n o=vec4(max(c,0.)/uC,R); }` })), scene = new THREE.Scene()
      dots.frustumCulled = false; scene.add(dots)
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), prev = r.getRenderTarget(), px = new Float32Array(w * h * 4), col = new Float32Array(n * 3)
      r.setRenderTarget(rt); r.render(scene, new THREE.Camera()); r.readRenderTargetPixels(rt, 0, 0, w, h, px); r.setRenderTarget(prev); rt.dispose(); dots.material.dispose()
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) col[i * 3 + k] = px[i * 4 + k]
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const m = this.stage.mats.copy(base); m.vertexColors = true
      return this.stage.mesh(g, m)
    })
  }
}
const all = new WeakMap<Stage, Stills>()
/** The one Stills of a stage. Call it first thing in build(). */
export const stills = (s: Stage): Stills => { let q = all.get(s); if (!q) all.set(s, (q = new Stills(s))); return q }

/** Collapse a finished, static group to one mesh per material. Keeps instanced fields and glass as they are. */
export function fuse(s: Stage, root: THREE.Object3D): void {
  root.updateMatrixWorld(true)
  const inv = root.matrixWorld.clone().invert(), by = new Map<THREE.Material, { g: THREE.BufferGeometry[]; cast: boolean }>(), gone: THREE.Mesh[] = []
  root.traverse((o) => {
    const q = o as THREE.Mesh; if (!q.isMesh || (q as THREE.InstancedMesh).isInstancedMesh || Array.isArray(q.material) || q.userData.wipe || q.userData.keep) return
    const e = by.get(q.material) ?? { g: [], cast: q.castShadow }; by.set(q.material, e)
    e.g.push(q.geometry.clone().applyMatrix4(inv.clone().multiply(q.matrixWorld))); gone.push(q)
  })
  gone.forEach((q) => q.removeFromParent())
  by.forEach((e, m) => { const q = s.mesh(merge(e.g), m); q.castShadow = e.cast; root.add(q) })
}

// ---- planting -----------------------------------------------------------------------------------------

/** Turns a square card into a twig with a dozen leaves, cut out and tinted in the shader, so far foliage costs two triangles per twig. */
function twig(m: THREE.Material, size: number, lit: boolean) {
  const cut = /* glsl */ `
float lf=0.,rib=1.; { vec2 q=vSprig.xy; float id=vSprig.z*61.; for(int i=0;i<13;i++){ float t=float(i)/12., k=mod(float(i),2.)*2.-1., h=fract(sin(id+float(i)*12.99)*437.58); vec2 b=vec2(.16*sin(t*3.+id),mix(-.92,.62,t)); float a=k*mix(1.25,.25,t)+(h-.5)*.9; vec2 d=vec2(sin(a),cos(a)), v=q-b; float y=dot(v,d)/(.44+.16*h), x=dot(v,vec2(d.y,-d.x)); float w=.62*y*(1.-y)*(1.15-.4*y); if(y>0.&&y<1.&&abs(x)<w){ lf=.35+.65*h; rib=ss2(abs(x)); } } if(lf<=0.&&!(abs(q.x-.16*sin((q.y+.92)/1.54*3.+id))<.012&&q.y<.6)) discard; }`
  const edit = (s: Shader) => {
    s.vertexShader = s.vertexShader.replace('void main() {', `varying vec3 vSprig;\nvoid main() {\nvSprig=vec3(position.xy*${(2 / size).toFixed(4)},0.);\n#ifdef USE_INSTANCING\nvSprig.z=fract(dot(instanceMatrix[3].xyz,vec3(1.298,7.823,3.771)));\n#endif`)
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vSprig;\nfloat ss2(float x){ return .72+.28*smoothstep(.0,.05,x); }\nvoid main() {${cut}`)
    if (lit) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=rib*(.45+.85*lf);').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+.9*vec3(sin(lf*91.),sin(lf*57.),0.));')
  }
  if (lit) patch(m as LitMaterial, 'twig' + size, edit)
  else { m.onBeforeCompile = (s) => edit(s as unknown as Shader); m.customProgramCacheKey = () => 'twig' + size }
  return m
}

/** The same twig as real leaves, for stills. Near ones (small cards) get rounder leaves. */
function twigLeaves(size: number): THREE.BufferGeometry {
  const r = rng(5), P: number[] = [], C: number[] = [], I: number[] = [], H = size / 2, v = new THREE.Vector3(), e = new THREE.Euler(), fine = size < 0.25
  const rim: [number, number, number][] = fine ? [[0, 0, 0], [0.26, 0.115, 0.05], [0.64, 0.12, 0.05], [1, 0, -0.06], [0.64, -0.12, 0.05], [0.26, -0.115, 0.05]] : [[0, 0, 0], [0.44, 0.15, 0.05], [1, 0, -0.06], [0.44, -0.15, 0.05]]
  for (let i = 0; i < 13; i++) {
    const t = i / 12, h = r(), a = (i % 2 ? 1 : -1) * lerpN(1.25, 0.25, t) + (h - 0.5) * 0.9, L = 0.44 + 0.16 * h, at0 = P.length / 3, tone = 0.45 + 0.85 * (0.35 + 0.65 * r()); e.set((r() - 0.5) * 1.1, (r() - 0.5) * 1.1, -a)
    for (const [y, x, z] of rim) { v.set(x, y * L, z).applyEuler(e); P.push((v.x + 0.16 * Math.sin(t * 3)) * H, (v.y + lerpN(-0.92, 0.62, t)) * H, v.z * H); C.push(tone, tone, tone) }
    if (fine) I.push(at0, at0 + 2, at0 + 1, at0, at0 + 3, at0 + 2, at0, at0 + 4, at0 + 3, at0, at0 + 5, at0 + 4); else I.push(at0, at0 + 2, at0 + 1, at0, at0 + 3, at0 + 2)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2)); g.setIndex(I); g.computeVertexNormals(); return g
}
const lerpN = THREE.MathUtils.lerp

export interface Blob { c: V3; r: V3; /** leaves (or twigs) per square metre of shell */ n?: number }
interface FoliageOptions {
  seed?: number; density?: number; droop?: number; parent?: THREE.Object3D; shadow?: boolean; narrow?: number
  /** dark inner mass so dense shrubs are not see-through */ core?: string
  /** `leaf` becomes the size of a twig card with a dozen leaves: hedges, trees, anything a few metres off */ twigs?: boolean
}
/** Leaf shell over ellipsoids: shrubs, hedges, tree crowns. `leaf` is the leaf length in metres. */
export function foliage(s: Stage, blobs: Blob[], leaf: number, colors: string[], o: FoliageOptions = {}): THREE.InstancedMesh {
  const r = rng(o.seed ?? 1), items: FieldItem[] = [], w = leaf * (o.narrow ?? 0.3), n = new THREE.Vector3(), e = new THREE.Euler(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), up = new THREE.Vector3(0, 0, 1)
  const L = leaf; let g: THREE.BufferGeometry = new THREE.PlaneGeometry(L, L)
  // folded, slightly arched leaf: 4 triangles
  if (!o.twigs) { g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -L / 2, 0, w, 0, 0.12 * L, 0, 0.02 * L, 0, -w, 0, 0.12 * L, 0, L / 2, -0.12 * L], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 2, 1, 4, 3, 2, 4]); g.computeVertexNormals() }
  if (o.core) { const c = s.mesh(merge(blobs.map((b) => { const q = new THREE.IcosahedronGeometry(1, 3); q.scale(b.r[0] * 0.7, b.r[1] * 0.7, b.r[2] * 0.7); return at(q, ...b.c) })), s.mats.plain({ color: o.core, rough: 1 })); c.castShadow = o.shadow ?? true; (o.parent ?? s.group).add(c) }
  for (const b of blobs) {
    const area = 4 * Math.PI * ((b.r[0] * b.r[1] + b.r[1] * b.r[2] + b.r[0] * b.r[2]) / 3), count = Math.round(area * (b.n ?? 400) * (o.density ?? 1))
    for (let i = 0; i < count; i++) {
      const y = 1 - 1.75 * r(), a = r() * 6.2831853, q = Math.sqrt(Math.max(0, 1 - y * y))
      const lump = 1 + 0.1 * Math.sin(a * 5 + b.c[0] * 9) * Math.sin(y * 7 + b.c[2] * 5) + 0.05 * Math.sin(a * 11 + y * 13), k = lump * (1 - 0.32 * r() ** 2)
      n.set(q * Math.cos(a), y, q * Math.sin(a))
      const p: V3 = [b.c[0] + n.x * b.r[0] * k, b.c[1] + n.y * b.r[1] * k, b.c[2] + n.z * b.r[2] * k]
      if (p[1] < 0.02) continue
      const jig = o.twigs ? 1.15 : 1.5
      n.y += 0.25; n.normalize(); qa.setFromUnitVectors(up, n); qb.setFromEuler(e.set((r() - 0.5) * jig + (o.droop ?? 0), (r() - 0.5) * jig, r() * 6.28)); qa.multiply(qb); e.setFromQuaternion(qa)
      const shade = 0.62 + 0.38 * Math.min(1, (k - 0.66) / 0.4)
      items.push({ p, r: [e.x, e.y, e.z], s: 0.7 + r() * 0.6, color: new THREE.Color(colors[Math.floor(r() * colors.length)]).multiplyScalar(shade) })
    }
  }
  const f = s.field(g, s.mats.plain({ color: '#ffffff', rough: 0.55, side: THREE.DoubleSide }), items, { castShadow: o.shadow ?? true }, o.parent)
  const cull = (q: THREE.InstancedMesh) => { q.computeBoundingSphere(); q.frustumCulled = true; return q }
  if (o.twigs) {
    twig(f.material as LitMaterial, L, true); f.customDepthMaterial = twig(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), L, false)
    stills(s).add(f, () => { const m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 0.55, side: THREE.DoubleSide })); m.vertexColors = true; return cull(s.field(twigLeaves(L), m, items, {}, f.parent!)) })
  }
  return cull(f)
}

/** Woods in the distance: dark masses behind a loose shell of twigs. */
export function woods(s: Stage, crowns: Blob[], o: { seed?: number; density?: number; parent?: THREE.Object3D } = {}): void {
  const lobes = crowns.flatMap((b, i) => [0, 1, 2, 3, 4].map((k): Blob => { const a = k * 2.5 + i, u = k / 4; return { c: [b.c[0] + Math.cos(a) * b.r[0] * 0.42, b.c[1] + (u - 0.42) * b.r[1] * 1.15, b.c[2] + Math.sin(a) * b.r[2] * 0.42], r: [b.r[0] * (0.72 - 0.25 * u), b.r[1] * 0.42, b.r[2] * (0.72 - 0.25 * u)], n: 3.4 } }))
  foliage(s, lobes, 1, ['#5c7a36', '#4b682b', '#6d8a42', '#3f5a26'], { seed: o.seed ?? 2, density: o.density, parent: o.parent, shadow: false, twigs: true, core: '#222f16' })
}

/** Deciduous yard tree, crown made of overlapping shells of twig cards of size `card`. */
export function tree(s: Stage, pos: V3, h: number, crown: number, seed: number, density = 1, colors = ['#5d7d33', '#4c6b2a', '#6f8c3d', '#3f5a24'], card = 0.55) {
  const r = rng(seed), g = new THREE.Group(); g.position.set(...pos); s.add(g)
  const trunk = [tube([[0, -0.1, 0], [0.05, h * 0.25, 0.03], [-0.03, h * 0.55, 0], [0.02, h * 0.8, 0.04]], h * 0.018, { radial: 9 })], blobs: Blob[] = []
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4 + r(), y = h * (0.42 + 0.5 * (i / 8)), d = crown * (0.62 - 0.45 * (i / 8)) * (0.7 + 0.5 * r()), k = crown * (0.52 + 0.2 * r()) * (1 - 0.25 * (i / 8))
    trunk.push(tube([[0, y * 0.72, 0], [Math.cos(a) * d * 0.5, y * 0.9, Math.sin(a) * d * 0.5], [Math.cos(a) * d, y, Math.sin(a) * d]], h * 0.007, { radial: 6 }))
    blobs.push({ c: [Math.cos(a) * d, y, Math.sin(a) * d], r: [k, k * 0.72, k], n: 1.5 / (card * card) })
  }
  g.add(s.mesh(merge(trunk), s.mats.plain({ color: '#5d5146', rough: 0.95 })))
  foliage(s, blobs, card, colors, { seed: seed + 5, density, parent: g, twigs: true })
  return g
}

/** Brick-front colonial across the street: only ever seen small and bright. Front faces -z, origin at grade centre. */
export function neighbor(s: Stage, w = 12.5, brick = '#ffffff', shutter = '#26313a'): THREE.Group {
  const g = new THREE.Group(), h = 5.7, d = 8, trim: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [], shut: THREE.BufferGeometry[] = []
  g.add(s.mesh(box(w, h, d, { bevel: 0 }), s.mats.surface('brick', { color: brick }), [0, h / 2, 0]))
  const roof = extrude([[-d / 2 - 0.4, h - 0.1], [d / 2 + 0.4, h - 0.1], [0, h + 3]], w + 0.7); roof.rotateY(Math.PI / 2)
  g.add(s.mesh(roof, s.mats.plain({ color: '#504c49', rough: 0.95 })))
  const z = -d / 2
  trim.push(at(box(w + 0.6, 0.28, 0.5, { bevel: 0.02 }), 0, h - 0.08, z - 0.1))
  for (let i = 0; i < 5; i++) for (const y of [1.65, 4.35]) {
    const x = (i - 2) * (w / 5.4); if (i === 2 && y < 2) continue
    trim.push(at(box(1.12, 1.72, 0.08, { bevel: 0 }), x, y, z - 0.02)); glass.push(at(box(0.92, 1.5, 0.02, { bevel: 0 }), x, y, z - 0.07))
    trim.push(at(box(0.92, 0.05, 0.03, { bevel: 0 }), x, y, z - 0.08)); for (const q of [-0.16, 0.16]) trim.push(at(box(0.025, 1.5, 0.02, { bevel: 0 }), x + q, y, z - 0.085))
    for (const q of [-0.8, 0.8]) shut.push(at(box(0.4, 1.72, 0.05, { bevel: 0 }), x + q, y, z - 0.03))
  }
  trim.push(at(box(1.9, 2.75, 0.12, { bevel: 0 }), 0, 1.4, z - 0.02), at(box(2.6, 0.35, 1.3, { bevel: 0.02 }), 0, 2.95, z - 0.6)); for (const q of [-1.05, 1.05]) trim.push(at(cyl(0.1, 0.12, 2.75, 16), q, 1.4, z - 1.1))
  shut.push(at(box(0.95, 2.1, 0.06, { bevel: 0.01 }), 0, 1.15, z - 0.07))
  g.add(s.mesh(merge(trim), s.mats.plain({ color: '#efede6', rough: 0.5 })), s.mesh(merge(glass), s.mats.plain({ color: '#1f2a33', rough: 0.08 })), s.mesh(merge(shut), s.mats.plain({ color: shutter, rough: 0.5 })))
  return g
}

// ---- garage dressing: every origin is on the floor (or on the wall for hung things), no brand marks -----

const steel = (s: Stage, c = '#c6cacd', r = 1.2) => s.mats.surface('brushed', { color: c, rough: r })

/** Raised sectional door lying in its tracks, with springs and opener. Opening of width w and height h in the wall z = zw. */
export function sectionalDoor(s: Stage, w: number, h: number, zw: number, ceil: number): THREE.Group {
  const g = new THREE.Group(), white = s.mats.plain({ color: '#eceae4', rough: 0.42 }), zinc = s.mats.surface('galvanized'), black = s.mats.plain({ color: '#1d1f21', rough: 0.45 })
  const sec = 0.533, n = 4, y = h + 0.26, z0 = zw - 0.42, slab: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = []
  for (let i = 0; i < n; i++) {
    const z = z0 - (i + 0.5) * sec, tilt = i === 0 ? 0.045 : 0, yy = y - (i === 0 ? 0.012 : 0)
    slab.push(at(box(w - 0.02, 0.045, sec - 0.006, { bevel: 0.006 }), 0, yy, z, tilt))
    // pressed back-panel ribs and end stiles seen from below
    for (const q of [-0.17, 0, 0.17]) slab.push(at(box(w - 0.3, 0.006, 0.1, { bevel: 0.004 }), 0, yy - 0.024, z + q, tilt))
    for (const x of [-w / 2 + 0.07, -w / 4, 0, w / 4, w / 2 - 0.07]) metal.push(at(box(0.07, 0.012, sec - 0.02, { bevel: 0.002 }), x, yy - 0.029, z, tilt))
    if (i) for (const x of [-w / 2 + 0.07, -w / 4, 0, w / 4, w / 2 - 0.07]) metal.push(at(box(0.06, 0.012, 0.11, { bevel: 0.003 }), x, yy - 0.04, z + sec / 2), at(cyl(0.007, 0.007, 0.065, 10, 'x'), x, yy - 0.05, z + sec / 2))
  }
  for (const i of [0, 1, 3]) { const z = z0 - (i + 0.5) * sec + 0.08; metal.push(at(box(w - 0.08, 0.045, 0.004, { bevel: 0 }), 0, y - 0.05, z - 0.03), at(box(w - 0.08, 0.045, 0.004, { bevel: 0 }), 0, y - 0.05, z + 0.03), at(box(w - 0.08, 0.004, 0.09, { bevel: 0 }), 0, y - 0.072, z)) }
  g.add(s.mesh(merge(slab), white))
  // tracks: vertical, quarter bend, horizontal, plus perforated hangers
  for (const x of [-w / 2 - 0.07, w / 2 + 0.07]) {
    const path: V3[] = [[x, 0.04, zw - 0.09], [x, h - 0.12, zw - 0.09], [x, y, zw - 0.42], [x, y, z0 - n * sec - 0.25]]
    metal.push(pipe(path, 0.024, 0.32, 6))
    metal.push(at(box(0.03, 0.05, n * sec + 0.3, { bevel: 0.002 }), x + Math.sign(x) * 0.02, y + 0.03, z0 - (n * sec) / 2 - 0.05))
    for (const z of [z0 - 0.5, z0 - n * sec - 0.15]) metal.push(at(box(0.03, ceil - y, 0.003, { bevel: 0 }), x + Math.sign(x) * 0.03, (ceil + y) / 2, z), at(box(0.003, ceil - y, 0.03, { bevel: 0 }), x + Math.sign(x) * 0.045, (ceil + y) / 2, z))
    for (let i = 0; i < 5; i++) metal.push(at(cyl(0.022, 0.022, 0.03, 14, 'x'), x - Math.sign(x) * 0.02, y, z0 - i * sec))
  }
  // torsion shaft, drums and springs over the opening
  const ys = ceil - 0.17, zs = zw - 0.12
  metal.push(at(cyl(0.0125, 0.0125, w + 0.3, 12, 'x'), 0, ys, zs))
  for (const x of [-w / 2 - 0.05, w / 2 + 0.05]) metal.push(at(cyl(0.055, 0.055, 0.06, 24, 'x', 0.006), x, ys, zs))
  metal.push(at(box(0.05, 0.16, 0.05, { bevel: 0.004 }), 0, ys, zs + 0.03))
  g.add(s.mesh(merge(metal), zinc))
  const coil = (x0: number) => tube(Array.from({ length: 34 * 8 + 1 }, (_, i) => [x0 + (i / 8) * 0.018, ys + Math.cos((i * Math.PI) / 4) * 0.028, zs + Math.sin((i * Math.PI) / 4) * 0.028] as V3), 0.0055, { seg: 34 * 8, radial: 5 })
  g.add(s.mesh(merge([coil(-0.72), coil(0.1)]), s.mats.plain({ color: '#3a3b3d', rough: 0.5, metal: 0.6 })))
  // opener: rail, motor head, lens, release cord
  const zm = z0 - n * sec - 0.72, yr = ceil - 0.28
  g.add(s.mesh(merge([at(box(0.035, 0.045, zw - 0.15 - zm, { bevel: 0.003 }), 0, yr, (zw - 0.15 + zm) / 2), at(box(0.04, 0.02, 0.5, { bevel: 0.002 }), 0, yr - 0.1, z0 - 0.35, 0.35), at(box(0.03, ceil - yr, 0.003, { bevel: 0 }), 0.13, (ceil + yr) / 2, zm - 0.12), at(box(0.03, ceil - yr, 0.003, { bevel: 0 }), -0.13, (ceil + yr) / 2, zm - 0.12)]), zinc))
  g.add(s.mesh(softBox(0.3, 0.16, 0.4, 0.035), s.mats.plain({ color: '#d9d9d6', rough: 0.4 }), [0, yr, zm - 0.12]), s.mesh(softBox(0.24, 0.06, 0.12, 0.02), s.mats.plain({ color: '#f4f2ea', rough: 0.25 }), [0, yr - 0.07, zm - 0.27]))
  const red = s.mats.plain({ color: '#b3261c', rough: 0.55 })
  g.add(s.mesh(merge([tube([[0, yr, z0 - 0.7], [0.004, yr - 0.45, z0 - 0.7]], 0.0025, { straight: true, seg: 2, radial: 5 }), at(cyl(0.007, 0.007, 0.09, 10, 'x'), 0.004, yr - 0.46, z0 - 0.7)]), red))
  g.add(s.mesh(box(w, 0.03, 0.02, { bevel: 0.004 }), black, [0, y + 0.01, z0 - n * sec - 0.004]))
  return g
}

/** Flat powder-coated steel cabinet with an aluminium edge pull. Origin at the back, bottom centre; front faces +z. */
export function steelCabinet(s: Stage, w: number, h: number, d: number, layout: 'doors' | 'drawers' | 'tall', color: string): THREE.Group {
  const g = new THREE.Group(), body = s.mats.plain({ color, rough: 0.4 }), al = steel(s, '#d5d8da', 1), t = 0.02, f: THREE.BufferGeometry[] = [], p: THREE.BufferGeometry[] = [], gap = 0.003
  g.add(s.mesh(box(w, h, d - t, { bevel: 0.002 }), s.mats.plain({ color: '#2b2d30', rough: 0.55 }), [0, h / 2, (d - t) / 2]))
  const front = (x: number, y: number, fw: number, fh: number, pull: 'l' | 'r' | 't') => {
    f.push(at(box(fw - gap, fh - gap, t, { bevel: 0.0025 }), x, y, d - t / 2 + 0.001))
    if (pull === 't') p.push(at(box(fw - 0.04, 0.02, 0.022, { bevel: 0.003 }), x, y + fh / 2 - 0.016, d + 0.011)); else p.push(at(box(0.02, Math.min(0.42, fh - 0.08), 0.022, { bevel: 0.003 }), x + (pull === 'l' ? -1 : 1) * (fw / 2 - 0.018), y + (layout === 'tall' ? -0.05 : fh / 2 - Math.min(0.42, fh - 0.08) / 2 - 0.05), d + 0.011))
  }
  if (layout === 'drawers') { const r = [0.42, 0.24, 0.19, 0.15]; let y = 0; for (const k of r) { front(0, y + (h * k) / 2, w, h * k, 't'); y += h * k } } else { front(-w / 4, h / 2, w / 2, h, 'r'); front(w / 4, h / 2, w / 2, h, 'l') }
  g.add(s.mesh(merge(f), body), s.mesh(merge(p), al))
  return g
}

/** Horizontal slat-wall panel from (0,0) to (w,h), 3 inch pitch, standing 18 mm off the wall. */
export function slatWall(s: Stage, w: number, h: number, color: string): THREE.Group {
  const g = new THREE.Group(), pitch = 0.0762, n = Math.floor(h / pitch), H = n * pitch
  g.add(s.mesh(box(w, H, 0.006, { bevel: 0 }), s.mats.plain({ color: '#77787a', rough: 0.7 }), [w / 2, H / 2, 0.004]))
  const prof: [number, number][] = [[0.006, 0], [0.014, 0], [0.016, 0.002], [0.016, 0.062], [0.014, 0.065], [0.0085, 0.066], [0.006, 0.066]]
  const slat = at(extrude(prof.map(([a, b]) => [-a, b] as [number, number]), 1), 0, 0, 0, 0, Math.PI / 2, 0)
  s.field(slat, s.mats.plain({ color, rough: 0.5 }), Array.from({ length: n }, (_, i) => ({ p: [w / 2, i * pitch + 0.005, 0] as V3, s: [w, 1, 1] as V3 })), {}, g)
  const rim = s.mats.plain({ color: '#c9cbcc', rough: 0.4 })
  g.add(s.mesh(merge([at(box(0.014, H + 0.02, 0.024, { bevel: 0.002 }), -0.007, H / 2, 0.012), at(box(0.014, H + 0.02, 0.024, { bevel: 0.002 }), w + 0.007, H / 2, 0.012), at(box(w + 0.03, 0.014, 0.024, { bevel: 0.002 }), w / 2, H + 0.007, 0.012), at(box(w + 0.03, 0.014, 0.024, { bevel: 0.002 }), w / 2, -0.007, 0.012)]), rim))
  return g
}

/** Adult bicycle seen side-on: wheels in the XY plane, front wheel toward +x, bottom of the tyres at y=0. */
export function bicycle(s: Stage, color: string): THREE.Group {
  const g = new THREE.Group(), R = 0.345, rub = s.mats.plain({ color: '#17181a', rough: 0.75 }), al = steel(s, '#c9cdd0', 0.9), dark = s.mats.plain({ color: '#202225', rough: 0.4 }), fr = s.mats.plain({ color, rough: 0.28, clearcoat: 0.8 })
  const A: V3 = [-0.51, R, 0], F: V3 = [0.53, R, 0], BB: V3 = [-0.08, 0.29, 0], S1: V3 = [-0.25, 0.83, 0], H0: V3 = [0.355, 0.69, 0], H1: V3 = [0.31, 0.83, 0]
  const rod = (a: V3, b: V3, r: number, r2 = r, seg = 12) => { const u = new THREE.Vector3(...a), v = new THREE.Vector3(...b), d = v.clone().sub(u), c = cyl(r2, r, d.length(), seg); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return at(c, (u.x + v.x) / 2, (u.y + v.y) / 2, (u.z + v.z) / 2) }
  const tyre: THREE.BufferGeometry[] = [], rim: THREE.BufferGeometry[] = []
  for (const [x, y] of [A, F]) {
    tyre.push(at(new THREE.TorusGeometry(R - 0.021, 0.021, 10, 56), x, y, 0)); rim.push(at(new THREE.TorusGeometry(R - 0.05, 0.011, 8, 56), x, y, 0), at(cyl(0.022, 0.022, 0.07, 16, 'z', 0.004), x, y, 0))
    for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.2831853, b = a + (i % 2 ? 0.35 : -0.35), z = i % 4 < 2 ? 0.026 : -0.026; rim.push(rod([x + Math.cos(b) * 0.02, y + Math.sin(b) * 0.02, z], [x + Math.cos(a) * (R - 0.05), y + Math.sin(a) * (R - 0.05), 0], 0.0013, 0.0013, 4)) }
  }
  g.add(s.mesh(merge(tyre), rub), s.mesh(merge(rim), al))
  const tubes = [rod(BB, S1, 0.016), rod(BB, H0, 0.02), rod(S1, H1, 0.0165), rod(H0, H1, 0.021)]
  for (const z of [0.055, -0.055]) tubes.push(rod([BB[0], BB[1], z * 0.6], [A[0], A[1], z], 0.0095), rod([S1[0], S1[1] - 0.03, z * 0.3], [A[0], A[1], z], 0.008), pipe([[H0[0] + 0.012, H0[1] - 0.02, z * 0.7], [0.45, 0.47, z * 0.95], [F[0], F[1], z]], 0.0105, 0.12, 8))
  g.add(s.mesh(merge(tubes), fr))
  const bits = [rod(S1, [-0.285, 0.95, 0], 0.0135), rod(H1, [0.29, 0.9, 0], 0.014), rod([0.29, 0.9, 0], [0.38, 0.935, 0], 0.014), tube([[0.36, 0.95, 0.31], [0.385, 0.945, 0.16], [0.385, 0.935, 0], [0.385, 0.945, -0.16], [0.36, 0.95, -0.31]], 0.0115, { radial: 8 })]
  g.add(s.mesh(merge(bits), al))
  const seat = softBox(0.27, 0.05, 0.14, 0.024), sp = seat.attributes.position; for (let i = 0; i < sp.count; i++) { const k = Math.max(0.28, 1 - Math.max(0, sp.getX(i) + 0.02) * 5); sp.setZ(i, sp.getZ(i) * k) } seat.computeVertexNormals()
  const grips = [0.27, -0.27].map((z) => rod([0.363, 0.95, z * 1.17], [0.374, 0.948, z * 0.78], 0.0165))
  g.add(s.mesh(merge([at(seat, -0.29, 0.975, 0), ...grips, at(new THREE.TorusGeometry(0.09, 0.006, 6, 36), BB[0], BB[1], 0.05), rod([BB[0], BB[1], 0.06], [BB[0] + 0.14, BB[1] - 0.09, 0.07], 0.009), rod([BB[0], BB[1], -0.06], [BB[0] - 0.14, BB[1] + 0.09, -0.07], 0.009), at(box(0.09, 0.02, 0.08, { bevel: 0.005 }), BB[0] + 0.14, BB[1] - 0.09, 0.115), at(box(0.09, 0.02, 0.08, { bevel: 0.005 }), BB[0] - 0.14, BB[1] + 0.09, -0.115), rod([BB[0], BB[1] + 0.09, 0.05], [A[0], A[1] + 0.035, 0.05], 0.004, 0.004, 5), rod([BB[0], BB[1] - 0.09, 0.05], [A[0], A[1] - 0.035, 0.05], 0.004, 0.004, 5), at(cyl(0.038, 0.045, 0.025, 20, 'z'), A[0], A[1], 0.045)]), dark))
  return g
}

/** Storage tote with a snap lid. */
export function tote(s: Stage, w: number, h: number, d: number, color: string, lid: string): THREE.Group {
  const g = new THREE.Group(), body = softBox(w, h, d, 0.03, 3), p = body.attributes.position
  for (let i = 0; i < p.count; i++) { const k = 0.93 + 0.07 * (p.getY(i) / h + 0.5); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k) }
  g.add(s.mesh(body, s.mats.plain({ color, rough: 0.45 }), [0, h / 2, 0]), s.mesh(merge([at(softBox(w + 0.03, 0.03, d + 0.03, 0.012, 3), 0, h, 0), at(softBox(w - 0.06, 0.02, d - 0.06, 0.008, 3), 0, h + 0.018, 0), ...[-1, 1].map((k) => at(box(0.02, 0.05, 0.12, { bevel: 0.005 }), (k * (w + 0.03)) / 2, h - 0.02, 0))]), s.mats.plain({ color: lid, rough: 0.45 })))
  return g
}

/** Hand and garden tools as flat wall silhouettes with real thickness; y=0 is the hook, tools hang below, z out from the wall. */
export const tools = {
  hammer: (s: Stage) => group(s, [[merge([at(cyl(0.013, 0.016, 0.27, 12), 0, -0.13, 0.02)]), s.mats.surface('pine', { color: '#d9a877' })], [merge([at(softBox(0.12, 0.028, 0.028, 0.008, 2), 0, 0.012, 0.02), at(extrude([[-0.05, -0.012], [-0.1, -0.045], [-0.106, -0.04], [-0.05, 0.014]], 0.02), 0, 0.012, 0.02), at(cyl(0.017, 0.017, 0.03, 16, 'x'), 0.058, 0.012, 0.02)]), steel(s)]]),
  saw: (s: Stage) => group(s, [[extrude([[-0.03, 0.02], [0.05, 0.02], [0.09, -0.02], [0.09, -0.12], [-0.05, -0.12], [-0.07, -0.04]], 0.024, { bevel: 0.003, holes: [[[-0.02, -0.01], [-0.035, -0.09], [0.045, -0.09], [0.05, -0.02]]] }), s.mats.surface('pine', { color: '#d9a877' })], [at(extrude([[-0.05, -0.115], [0.09, -0.115], [0.075, -0.52], [0.02, -0.52]], 0.0015), 0, 0, 0.003), steel(s, '#dfe2e4', 0.8)]], 0.016),
  wrench: (s: Stage, L = 0.2) => group(s, [[merge([extrude([[-0.007, 0], [0.007, 0], [0.009, -L], [-0.009, -L]], 0.007), at(extrude(circle(0.013, 16), 0.009, { holes: [circle(0.007, 6)] }), 0, 0.008, 0), at(extrude([[-0.009, 0], [0.009, 0], [0.018, -0.016], [0.013, -0.036], [0.006, -0.02], [-0.006, -0.02], [-0.013, -0.036], [-0.018, -0.016]], 0.009), 0, -L + 0.004, 0)]), steel(s, '#d7dadc', 0.7)]], 0.012),
  level: (s: Stage) => group(s, [[box(0.055, 0.6, 0.024, { bevel: 0.002 }), s.mats.plain({ color: '#b8362a', rough: 0.4 })], [merge([0.2, 0, -0.2].map((y) => at(box(0.03, 0.05, 0.027, { bevel: 0.002 }), 0, y, 0))), s.mats.plain({ color: '#d3e07a', rough: 0.2 })]], 0.018, -0.28),
  driver: (s: Stage, c = '#c23b22') => group(s, [[at(cyl(0.013, 0.015, 0.1, 12, 'y', 0.003), 0, -0.02, 0), s.mats.plain({ color: c, rough: 0.35 })], [at(cyl(0.003, 0.003, 0.13, 8), 0, -0.13, 0), steel(s)]], 0.03),
  pliers: (s: Stage, c = '#1f5fbf') => group(s, [[merge([tube([[-0.006, -0.05, 0], [-0.03, -0.1, 0], [-0.022, -0.18, 0]], 0.0075), tube([[0.006, -0.05, 0], [0.03, -0.1, 0], [0.022, -0.18, 0]], 0.0075)]), s.mats.plain({ color: c, rough: 0.5 })], [extrude([[-0.014, -0.05], [0.014, -0.05], [0.014, -0.02], [0.005, 0.03], [-0.005, 0.03], [-0.014, -0.02]], 0.01, { bevel: 0.002 }), steel(s, '#8f9396')]], 0.014),
  shovel: (s: Stage) => group(s, [[merge([at(cyl(0.014, 0.014, 1.0, 12), 0, -0.55, 0), at(extrude([[-0.05, 0.02], [0.05, 0.02], [0.06, -0.06], [0.045, -0.06], [0.036, 0.0], [-0.036, 0.0], [-0.045, -0.06], [-0.06, -0.06]], 0.024, { bevel: 0.004 }), 0, 0.03, 0)]), s.mats.surface('pine', { color: '#e8c9a2' })], [bend(extrude([[-0.1, 0], [-0.03, 0.02], [0.03, 0.02], [0.1, 0], [0.105, -0.17], [0.06, -0.26], [0, -0.3], [-0.06, -0.26], [-0.105, -0.17]], 0.003), -1.04), s.mats.plain({ color: '#4a4f53', rough: 0.45, metal: 0.7 })]], 0.03),
  rake: (s: Stage) => group(s, [[at(cyl(0.012, 0.012, 1.3, 12), 0, -0.6, 0), s.mats.surface('pine', { color: '#e8c9a2' })], [merge([...Array.from({ length: 17 }, (_, i) => { const k = (i - 8) / 8; return tube([[k * 0.02, -1.24, 0], [k * 0.13, -1.45, 0.005], [k * 0.23, -1.66 + Math.abs(k) * 0.05, 0.012], [k * 0.235, -1.68 + Math.abs(k) * 0.05, 0.05]], 0.0028, { seg: 6, radial: 5 }) }), at(box(0.3, 0.012, 0.012), 0, -1.5, 0.006)]), s.mats.plain({ color: '#2f6b46', rough: 0.45 })]], 0.03),
  coil: (s: Stage, c = '#d8622a', R = 0.13) => { const r = rng(4), pts: V3[] = Array.from({ length: 9 * 16 + 1 }, (_, i) => { const a = (i / 16) * 6.2831853, q = R + Math.sin(a * 0.31) * 0.012 + (r() - 0.5) * 0.004; return [Math.cos(a) * q * 0.86, Math.sin(a) * q * 1.12 - R, 0.03 + ((i / 16) % 3) * 0.013 + (r() - 0.5) * 0.003] }); return group(s, [[tube(pts, 0.0048, { seg: 9 * 18, radial: 6 }), s.mats.plain({ color: c, rough: 0.55 })]]) },
}
function bend(g: THREE.BufferGeometry, y: number) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + 0.03 * Math.cos(p.getX(i) * 14) - 0.02); g.translate(0, y, 0); g.computeVertexNormals(); return g }
function group(s: Stage, parts: [THREE.BufferGeometry, THREE.Material][], z = 0, y = 0): THREE.Group { const g = new THREE.Group(); for (const [geo, m] of parts) g.add(s.mesh(geo, m, [0, y, z])); return g }

/** Linear LED wrap light, long axis along x, hanging from y=0. */
export function ledWrap(s: Stage, len = 1.2, glow = 9): THREE.Group {
  const g = new THREE.Group(), lens = s.mesh(softBox(len, 0.05, 0.12, 0.024, 4), s.mats.plain({ color: '#ffffff', emissive: '#fff4e4', emissiveIntensity: glow, rough: 0.5 }), [0, -0.035, 0])
  lens.castShadow = false
  g.add(lens, s.mesh(merge([at(box(len - 0.01, 0.016, 0.135, { bevel: 0.003 }), 0, -0.008, 0), at(box(0.016, 0.058, 0.13, { bevel: 0.005 }), -len / 2, -0.034, 0), at(box(0.016, 0.058, 0.13, { bevel: 0.005 }), len / 2, -0.034, 0)]), s.mats.plain({ color: '#f1f0ec', rough: 0.4 })))
  return g
}

/** Walk-behind planetary grinder with its dust hose, handle toward +z. */
export function floorGrinder(s: Stage): THREE.Group {
  const g = new THREE.Group(), y = s.mats.plain({ color: '#d99b1c', rough: 0.4, clearcoat: 0.3 }), k = s.mats.plain({ color: '#1f2123', rough: 0.55 })
  g.add(s.mesh(merge([at(cyl(0.25, 0.27, 0.13, 44, 'y', 0.02), 0, 0.1, 0), at(softBox(0.3, 0.12, 0.34, 0.04), 0, 0.21, 0.08)]), y))
  g.add(s.mesh(merge([at(cyl(0.12, 0.12, 0.26, 32, 'y', 0.015), 0, 0.36, -0.02), at(cyl(0.262, 0.272, 0.035, 44), 0, 0.03, 0), at(cyl(0.11, 0.11, 0.05, 26, 'x', 0.01), 0.2, 0.11, 0.36), at(cyl(0.11, 0.11, 0.05, 26, 'x', 0.01), -0.2, 0.11, 0.36), at(box(0.2, 0.16, 0.09, { bevel: 0.01 }), 0, 0.85, 0.62, -0.5), pipe([[0.12, 0.16, 0.2], [0.2, 0.3, 0.5], [0.24, 0.2, 0.9], [0.1, 0.05, 1.3], [-0.4, 0.03, 1.5]], 0.028, 0.1, 10)]), k))
  g.add(s.mesh(merge([pipe([[-0.14, 0.12, 0.3], [-0.14, 0.95, 0.72], [0.14, 0.95, 0.72], [0.14, 0.12, 0.3]], 0.016, 0.05, 10), at(cyl(0.012, 0.012, 0.36, 10, 'x'), 0, 0.11, 0.36)]), steel(s, '#9da1a4')))
  return g
}

/** 18 inch nap roller on a pole, frame at the origin, pole rising toward +z. */
export function floorRoller(s: Stage, nap = '#e9e6dc'): THREE.Group {
  const g = new THREE.Group()
  g.add(s.mesh(cyl(0.032, 0.032, 0.45, 24, 'x', 0.006), s.mats.plain({ color: nap, rough: 1 }), [0, 0.034, 0]))
  g.add(s.mesh(merge([pipe([[-0.24, 0.034, 0], [-0.25, 0.09, 0.04], [0, 0.11, 0.06], [0.25, 0.09, 0.04], [0.24, 0.034, 0]], 0.005, 0.02, 8), at(cyl(0.013, 0.013, 0.12, 12), 0, 0.15, 0.09, 0.62)]), steel(s, '#b7babd')))
  g.add(s.mesh(at(cyl(0.0125, 0.0125, 1.5, 12), 0, 0.78, 0.52, 0.62), s.mats.surface('pine')))
  return g
}
