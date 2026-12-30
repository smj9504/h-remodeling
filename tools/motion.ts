/**
 * Where was this pixel at another moment? For every pixel of the picture at one moment of a strip, the exact place the same
 * piece of the scene had in two other moments, from the 3D scene itself: moving parts, camera and all. tools/tween.py uses
 * it to lay path-traced pictures onto the moments between them.
 */
import * as THREE from 'three'
import type { Engine } from '../src/three/engine/engine'
import { LIFE_PARS, WIPE_FRAG } from '../src/three/engine/shader-patches'

interface Snapshot { vp: THREE.Matrix4; at: Map<THREE.Object3D, { m: THREE.Matrix4; on: boolean; p: number }> }
const roomP = (engine: Engine, o: THREE.Object3D | null): number => { for (; o; o = o.parent) for (const q of engine.rooms.values()) if (q.stage.group === o) return q.p; return 1 }

/** Remember where everything is right now */
export function snapshot(engine: Engine): Snapshot {
  const at: Snapshot['at'] = new Map(); engine.scene.updateMatrixWorld(true)
  const walk = (o: THREE.Object3D, on: boolean) => { on = on && o.visible; if ((o as THREE.Mesh).isMesh) at.set(o, { m: o.matrixWorld.clone(), on, p: roomP(engine, o) }); o.children.forEach((c) => walk(c, on)) }
  walk(engine.scene, true)
  return { vp: engine.camera.projectionMatrix.clone().multiply(engine.camera.matrixWorldInverse), at }
}

const VERT = /* glsl */ `
${LIFE_PARS.replace('uniform float uP;', '').replace('void lifeApply(inout vec3 p,out vec3 off){', 'float lifeApply(inout vec3 p,out vec3 off,float uP){').replace('off=(1.-e)*aFrom.xyz+q*aTo.xyz;', 'off=(1.-e)*aFrom.xyz+q*aTo.xyz; return on;')}
uniform mat4 m0,m1,vp0,vp1; uniform float pNow,p0,p1; out vec4 vA,vB; out float vOn0,vOn1; out vec3 vWipePos;
#ifdef CUT
uniform mat3 cutT; out vec2 vCut;
#ifdef USE_LIFE_UV
attribute vec2 aUv;
#endif
#endif
vec4 put(mat4 m,float p,out float on){
  vec3 t=position,off=vec3(0.); on=1.;
#ifdef USE_LIFE
  on=lifeApply(t,off,p);
#endif
  vec4 w=vec4(t,1.);
#ifdef USE_INSTANCING
  w=instanceMatrix*w;
#endif
  w.xyz+=off; return m*w;
}
void main(){
  float on; gl_Position=projectionMatrix*viewMatrix*put(modelMatrix,pNow,on);
  vA=vp0*put(m0,p0,vOn0); vB=vp1*put(m1,p1,vOn1); vWipePos=(modelMatrix*vec4(position,1.)).xyz;
#ifdef CUT
  vCut=(cutT*vec3(uv,1.)).xy;
#ifdef USE_LIFE_UV
  vCut+=aUv;
#endif
#endif
}`
const FRAG = /* glsl */ `
precision highp float; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; in vec4 vA,vB; in float vOn0,vOn1; in vec3 vWipePos; uniform float there0,there1,shine; uniform vec4 uWipe,uWipeN;
#ifdef CUT
uniform sampler2D cut; uniform float cutAt; in vec2 vCut;
#endif
void main(){
${WIPE_FRAG}
#ifdef CUT
  if(texture(cut,vCut).a<cutAt) discard;
  float soft=1.;
#else
  float soft=0.;
#endif
  oA=vec4(vA.xy/vA.w*.5+.5, there0*step(.5,vOn0)*step(.02,vA.w)>.5?vA.w:-1., 1.+soft+2.*shine); oB=vec4(vB.xy/vB.w*.5+.5, there1*step(.5,vOn1)*step(.02,vB.w)>.5?vB.w:-1., 1./gl_FragCoord.w);
}`

const mats = new WeakMap<THREE.Object3D, THREE.ShaderMaterial>()

/**
 * Compare the current moment with two snapshots. Returns, top row first: u16 x,y in picture 0 and in picture 1 (0..65535 = -0.25..1.25),
 * f32 distance expected in picture 0, in picture 1 (-1: was not there) and now (0: open sky), u8 flags: 1 leaf, 2 seen through glass or in a mirror (with `glass`).
 */
export function motion(engine: Engine, a: Snapshot, b: Snapshot, w: number, h: number, skip: string[], glass = false): Blob {
  const r = engine.renderer, put: { o: THREE.Mesh; m: THREE.Material | THREE.Material[] }[] = [], off: THREE.Object3D[] = [], panes: THREE.Object3D[] = []; engine.scene.updateMatrixWorld(true)
  engine.scene.traverseVisible((q) => {
    const o = q as THREE.InstancedMesh; if ((q as THREE.Points).isPoints || (q as THREE.Line).isLine) { off.push(q); return } if (!o.isMesh) return
    const s = [o.material].flat()[0] as THREE.MeshStandardMaterial
    const pane = glass && s.userData.glass && o.name !== 'sky'
    if (o.name === 'sky' || o.userData.overlay || o.userData.shadowOnly || (s.userData.glass && !pane) || (!pane && (s.transparent || !s.isMeshStandardMaterial || skip.includes(s.name)))) { off.push(o); return }
    let m = mats.get(o)
    if (!m) {
      const cut = !!s.map && s.alphaTest > 0, wipe = o.userData.wipe as { uWipe: THREE.IUniform; uWipeN: THREE.IUniform } | undefined, uv = !!o.geometry.attributes.aUv
      m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: s.side, blending: THREE.NoBlending, defines: { ...(o.userData.life ? { USE_LIFE: '' } : {}), ...(cut ? { CUT: '' } : {}), ...(cut && uv ? { USE_LIFE_UV: '' } : {}), ...(wipe ? { USE_WIPE: '' } : {}) },
        uniforms: { m0: { value: new THREE.Matrix4() }, m1: { value: new THREE.Matrix4() }, vp0: { value: null }, vp1: { value: null }, pNow: { value: 0 }, p0: { value: 0 }, p1: { value: 0 }, there0: { value: 0 }, there1: { value: 0 }, shine: { value: 0 }, uWipe: wipe?.uWipe ?? { value: new THREE.Vector4() }, uWipeN: wipe?.uWipeN ?? { value: new THREE.Vector4() }, cut: { value: s.map }, cutAt: { value: s.alphaTest }, cutT: { value: s.map ? (s.map.updateMatrix(), s.map.matrix) : new THREE.Matrix3() } } })
      mats.set(o, m)
    }
    const u = m.uniforms, x = a.at.get(o), y = b.at.get(o); u.vp0.value = a.vp; u.vp1.value = b.vp; u.pNow.value = roomP(engine, o)
    u.there0.value = x?.on ? 1 : 0; u.there1.value = y?.on ? 1 : 0; u.m0.value = x?.m ?? o.matrixWorld; u.m1.value = y?.m ?? o.matrixWorld; u.p0.value = x?.p ?? 0; u.p1.value = y?.p ?? 0
    u.shine.value = pane || (s.metalness > 0.9 && s.roughness < 0.13) ? 1 : 0; if (pane) panes.push(o); put.push({ o, m: o.material })
  })
  off.forEach((o) => (o.visible = false)); put.forEach(({ o, m }) => { const q = mats.get(o)!; o.material = Array.isArray(m) ? m.map(() => q) : q })
  const rt = new THREE.WebGLRenderTarget(w, h, { count: 2, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(), sh = r.shadowMap.autoUpdate
  r.shadowMap.autoUpdate = false; r.setClearColor(0, 0); r.setRenderTarget(rt); panes.forEach((o) => (o.visible = false)); r.clear(); r.render(engine.scene, engine.camera)
  const A = new Float32Array(w * h * 4), B = new Float32Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, A, undefined, 0); r.readRenderTargetPixels(rt, 0, 0, w, h, B, undefined, 1)
  // The panes again, over the same depths: which pixels have glass in front of them
  const C = panes.length ? new Float32Array(w * h * 4) : null
  if (C) {
    const auto = r.autoClear, own = new Set(panes.map((o) => mats.get(o))); panes.forEach((o) => { o.visible = true; mats.get(o)!.depthWrite = false }); put.forEach(({ o }) => { const q = mats.get(o)!; if (!own.has(q)) q.colorWrite = false })
    r.autoClear = false; r.render(engine.scene, engine.camera); r.readRenderTargetPixels(rt, 0, 0, w, h, C, undefined, 0); r.autoClear = auto; put.forEach(({ o }) => (mats.get(o)!.colorWrite = true))
  }
  r.setRenderTarget(null); r.setClearColor(col, al); r.shadowMap.autoUpdate = sh; rt.dispose()
  off.forEach((o) => (o.visible = true)); put.forEach(({ o, m }) => (o.material = m))
  const n = w * h, uv = new Uint16Array(n * 4), z = new Float32Array(n * 3), leaf = new Uint8Array(n), q16 = (v: number) => Math.max(0, Math.min(65535, Math.round(((v + 0.25) / 1.5) * 65535)))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const f = ((h - 1 - y) * w + x) * 4, t = y * w + x; if (!A[f + 3]) continue; uv[t * 4] = q16(A[f]); uv[t * 4 + 1] = q16(1 - A[f + 1]); uv[t * 4 + 2] = q16(B[f]); uv[t * 4 + 3] = q16(1 - B[f + 1]); z[t * 3] = A[f + 2]; z[t * 3 + 1] = B[f + 2]; z[t * 3 + 2] = B[f + 3]; const s = Math.round(A[f + 3]) - 1; leaf[t] = (s & 1) | (s > 1 || (C && C[f + 3] > 2.5) ? 2 : 0) }
  return new Blob([uv, z, leaf])
}
