/**
 * Hands a scene, frozen at one moment of its story, to a path tracer: merged geometry per material,
 * baked textures, lamps, sun, sky and camera. Read by tools/pathtrace.py.
 * File layout: uint32 header length, JSON header, then raw buffers at the offsets the header lists.
 */
import * as THREE from 'three'
import type { Engine, Room } from '../src/three/engine/engine'
import type { V3 } from '../src/three/kit/geo'

type Buf = { off: number; len: number }
interface Group { material: number; count: number; pos: Buf; nrm: Buf; uv: Buf; col?: Buf; idx: Buf; shadowOnly?: boolean; noShadow?: boolean }

const outCubic = (t: number) => 1 - (1 - t) ** 3, clamp = (v: number) => Math.min(1, Math.max(0, v))

export async function exportScene(engine: Engine, room: Room, p: number, camera: { pos: V3; look: V3; fov: number; blur: number; focus: number; exposure: number }): Promise<Blob> {
  const gl = engine.renderer.getContext() as WebGL2RenderingContext, parts: BlobPart[] = []; let size = 0
  const put = (a: ArrayBufferView): Buf => { const b = { off: size, len: a.byteLength }; parts.push(a as unknown as BlobPart); size += a.byteLength; const pad = (4 - (size % 4)) % 4; if (pad) { parts.push(new Uint8Array(pad)); size += pad } return b }
  const materials: Record<string, unknown>[] = [], matIndex = new Map<string, number>(), textures: (Buf & { w: number; h: number })[] = [], texIndex = new Map<WebGLTexture, number>()
  const props = engine.renderer.properties as unknown as { get(o: object): Record<string, unknown> }

  const texture = (t: THREE.Texture | null): number => {
    const h = t && (props.get(t).__webglTexture as WebGLTexture | undefined); if (!t || !h) return -1
    let i = texIndex.get(h); if (i !== undefined) return i
    const img = t.image as { width: number; height: number }, w = img.width, hh = img.height, px = new Uint8Array(w * hh * 4), fb = gl.createFramebuffer()
    engine.renderer.setRenderTarget(null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, h, 0); gl.readPixels(0, 0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, px); if (!px[3]) console.warn(`texture ${w}x${hh} came back empty: status ${gl.checkFramebufferStatus(gl.FRAMEBUFFER)}, error ${gl.getError()}, alive ${gl.isTexture(h)}`); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); engine.renderer.resetState()
    i = textures.length; textures.push({ ...put(px), w, h: hh }); texIndex.set(h, i); return i
  }
  const material = (m: THREE.MeshPhysicalMaterial): number => {
    const e = m.emissive ?? new THREE.Color(0), d = {
      name: m.name, color: m.color?.toArray() ?? [1, 1, 1], map: texture(m.map ?? null), normalMap: texture(m.normalMap ?? null), orm: texture(m.roughnessMap ?? null), rough: m.roughness ?? 1, metal: m.metalness ?? 0, normal: m.normalScale?.x ?? 1,
      emissive: e.toArray().map((v) => v * (m.emissiveIntensity ?? 1)), coat: m.clearcoat ?? 0, coatRough: m.clearcoatRoughness ?? 0, sheen: m.sheen ?? 0, sheenColor: m.sheenColor?.toArray(), glass: !!m.userData.glass, opacity: m.transparent ? m.opacity : 1, tile: m.map ? [1 / m.map.repeat.x, 1 / m.map.repeat.y] : null, doubleSided: m.side === THREE.DoubleSide,
    }, key = JSON.stringify(d); let i = matIndex.get(key); if (i === undefined) { i = materials.length; materials.push(d); matIndex.set(key, i) } return i
  }

  const bins = new Map<string, { g: Omit<Group, 'pos' | 'nrm' | 'uv' | 'idx' | 'col' | 'count'>; list: { geo: THREE.BufferGeometry; m: THREE.Matrix4; uvm: THREE.Matrix3 | null; stretch?: number[]; shift: [number, number]; col: number[] }[] }>()
  const portions = new Map<string, THREE.BufferGeometry>(), portion = (g: THREE.BufferGeometry, start: number, count: number) => {
    const key = `${g.id}|${start}`; let q = portions.get(key); if (q) return q
    q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k])
    q.setIndex(Array.from({ length: count }, (_, i) => (g.index ? g.index.getX(start + i) : start + i))); portions.set(key, q); return q
  }
  engine.scene.updateMatrixWorld(true)
  engine.scene.traverseVisible((o) => {
    const mesh = o as THREE.InstancedMesh; if (!mesh.isMesh || o.name === 'sky' || o.userData.overlay || !mesh.geometry.attributes.normal) return
    // A mesh with several finishes is exported finish by finish
    if (Array.isArray(mesh.material) && mesh.geometry.groups.length) for (const q of mesh.geometry.groups) one(mesh, mesh.material[q.materialIndex ?? 0], portion(mesh.geometry, q.start, q.count))
    else one(mesh, Array.isArray(mesh.material) ? mesh.material[0] : mesh.material, mesh.geometry)
  })
  function one(mesh: THREE.InstancedMesh, any: THREE.Material, geo: THREE.BufferGeometry) {
    const o = mesh as THREE.Object3D, mat = any as THREE.MeshPhysicalMaterial, shadowOnly = !!o.userData.shadowOnly
    if (!shadowOnly && !(mat as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial) return
    const key = shadowOnly ? 'shadow' : `${material(mat)}|${mesh.castShadow || mat.userData.glass ? '' : 'n'}`
    let bin = bins.get(key); if (!bin) bins.set(key, (bin = { g: { material: shadowOnly ? -1 : +key.split('|')[0], shadowOnly, noShadow: key.endsWith('n') }, list: [] }))
    const uvm = mat.map ? (mat.map.updateMatrix(), mat.map.matrix) : null
    if (!mesh.isInstancedMesh) { bin.list.push({ geo, m: mesh.matrixWorld, uvm, shift: [0, 0], col: [1, 1, 1] }); return }
    const life = mesh.userData.life as { life: Float32Array; from: Float32Array; to: Float32Array } | null, shift = mesh.userData.uvShift as Float32Array, I = new THREE.Matrix4(), c = new THREE.Color(), axes = mesh.userData.uvScale as number[] | undefined, v = new THREE.Vector3()
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, I); const m = I.clone()
      if (life) {
        const L = life.life, a = clamp((p - L[i * 4]) / Math.max(1e-5, L[i * 4 + 1] - L[i * 4])), q = clamp((p - L[i * 4 + 2]) / Math.max(1e-5, L[i * 4 + 3] - L[i * 4 + 2])); if (a < 1e-4 || q > 0.9999) continue
        const e = 1 - outCubic(a), f = q * q, F = life.from, T = life.to
        m.multiply(new THREE.Matrix4().makeRotationY(e * F[i * 4 + 3] + f * T[i * 4 + 3])); for (let k = 0; k < 3; k++) m.elements[12 + k] += e * F[i * 4 + k] + f * T[i * 4 + k]
      }
      if (mesh.instanceColor) mesh.getColorAt(i, c); else c.setRGB(1, 1, 1)
      bin.list.push({ geo, m: m.premultiply(mesh.matrixWorld), uvm, stretch: axes ? axes.map((k) => (k < 0 ? 1 : v.setFromMatrixColumn(I, k).length())) : undefined, shift: shift ? [shift[i * 2], shift[i * 2 + 1]] : [0, 0], col: c.toArray() })
    }
  }

  // Faces that lie exactly on top of each other shadow one another black in a path tracer. Lift every loose piece by its own hair's breadth (under 0.12 mm).
  const pieces = new Map<THREE.BufferGeometry, Uint32Array>(), piece = (geo: THREE.BufferGeometry) => {
    let r = pieces.get(geo); if (r) return r
    r = new Uint32Array(geo.attributes.position.count).map((_, i) => i); const R = r, find = (i: number) => { while (R[i] !== i) i = R[i] = R[R[i]]; return i }, x = geo.index, n = x ? x.count : R.length
    for (let i = 0; i < n; i += 3) { const a = find(x ? x.getX(i) : i), b = find(x ? x.getX(i + 1) : i + 1); R[Math.max(a, b)] = Math.min(a, b); const c = find(x ? x.getX(i + 2) : i + 2), d = Math.min(a, b); R[Math.max(c, d)] = Math.min(c, d) }
    for (let i = 0; i < R.length; i++) R[i] = find(i)
    pieces.set(geo, R); return R
  }
  const groups: Group[] = [], v = new THREE.Vector3(), N = new THREE.Matrix3(), t2 = new THREE.Vector2()
  for (const { g, list } of bins.values()) {
    let nv = 0, ni = 0; for (const q of list) { const n = q.geo.attributes.position.count; nv += n; ni += q.geo.index?.count ?? n }
    if (!nv) continue
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni), col = new Float32Array(nv * 3); let a = 0, b = 0, tinted = false
    for (const [qi, q] of list.entries()) {
      const lift = piece(q.geo), P = q.geo.attributes.position, Q = q.geo.attributes.normal, U = q.geo.attributes.uv, C = q.geo.attributes.color, n = P.count, x = q.geo.index, flip = q.m.determinant() < 0; N.getNormalMatrix(q.m)
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(q.m).toArray(pos, (a + i) * 3); v.fromBufferAttribute(Q, i).applyMatrix3(N).normalize().toArray(nrm, (a + i) * 3)
        const h = Math.sin((lift[i] + 1) * 12.9898 + (qi + groups.length * 131) * 78.233) * 43758.5453, up = (h - Math.floor(h)) * 1.2e-4; for (let k = 0; k < 3; k++) pos[(a + i) * 3 + k] += nrm[(a + i) * 3 + k] * up
        if (U) { t2.fromBufferAttribute(U as THREE.BufferAttribute, i); if (q.stretch) t2.set(t2.x * q.stretch[0], t2.y * q.stretch[1]); if (q.uvm) t2.applyMatrix3(q.uvm); uv[(a + i) * 2] = t2.x + q.shift[0]; uv[(a + i) * 2 + 1] = t2.y + q.shift[1] }
        for (let k = 0; k < 3; k++) { const w = q.col[k] * (C ? C.getComponent(i, k) : 1); col[(a + i) * 3 + k] = w; if (w !== 1) tinted = true }
      }
      const m = x ? x.count : n; for (let i = 0; i < m; i++) { const k = flip ? i - (i % 3) + (2 - (i % 3)) : i; idx[b + i] = a + (x ? x.getX(k) : k) }
      a += n; b += m
    }
    groups.push({ ...g, count: ni / 3, pos: put(pos), nrm: put(nrm), uv: put(uv), idx: put(idx), ...(tinted ? { col: put(col) } : {}) })
  }

  // Sky as an equirect picture in the path tracer's axes (x east, y = -z, z up)
  const sm = engine.sky.mesh.material, W = 1024, H = 512, rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false }), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: sm.uniforms, depthTest: false, vertexShader: 'varying vec2 vq; void main(){ vq=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: sm.fragmentShader.replace('varying vec3 vD;', 'varying vec2 vq; vec3 vD;').replace('void main(){', 'void main(){ float ph=-(vq.x-.5)*6.2831853, th=(vq.y-.5)*3.14159265; vD=vec3(cos(th)*cos(ph),sin(th),-cos(th)*sin(ph));') })); quad.frustumCulled = false
  const S = new THREE.Scene(); S.add(quad); engine.renderer.setRenderTarget(rt); engine.renderer.render(S, new THREE.Camera()); const sky = new Float32Array(W * H * 4); engine.renderer.readRenderTargetPixels(rt, 0, 0, W, H, sky); engine.renderer.setRenderTarget(null)

  const o = room.origin, sun = engine.sun, header = {
    camera: { ...camera, pos: [camera.pos[0] + o.x, camera.pos[1] + o.y, camera.pos[2] + o.z], look: [camera.look[0] + o.x, camera.look[1] + o.y, camera.look[2] + o.z] }, materials, textures, groups, sky: { ...put(sky), w: W, h: H },
    sun: { dir: sun.position.clone().sub(sun.target.position).normalize().toArray(), color: sun.color.toArray().map((c) => c * sun.intensity) },
    strips: ((room.stage.group.userData.strips ?? []) as { a: V3; b: V3; color: THREE.ColorRepresentation; power: number; face?: V3; on: (p: number) => number }[]).map((q) => ({ a: q.a.map((c, i) => c + o.getComponent(i)), b: q.b.map((c, i) => c + o.getComponent(i)), face: q.face, color: new THREE.Color(q.color).multiplyScalar(q.power * q.on(p)).toArray() })).filter((q) => Math.max(...q.color) > 1e-4),
    lamps: room.inst.lamps(p).filter((l) => l.intensity > 0).map((l) => ({ pos: l.pos.map((c, i) => c + o.getComponent(i)), target: l.target.map((c, i) => c + o.getComponent(i)), color: new THREE.Color(l.color ?? '#ffe8cf').toArray().map((c) => c * l.intensity), angle: l.angle ?? 0.85, penumbra: l.penumbra ?? 0.8 })),
  }
  let json = new TextEncoder().encode(JSON.stringify(header)); json = new Uint8Array([...json, ...new Uint8Array((4 - (json.length % 4)) % 4).fill(32)])
  return new Blob([new Uint32Array([json.length]), json, ...parts])
}
