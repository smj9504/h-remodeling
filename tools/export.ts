/**
 * Hands a scene, frozen at one moment of its story, to a path tracer: merged geometry per material,
 * baked textures, lamps, sun, sky and camera. Read by tools/pathtrace.py.
 * File layout: uint32 header length, JSON header, then raw buffers at the offsets the header lists.
 */
import * as THREE from 'three'
import type { Engine } from '../src/three/engine/engine'
import type { V3 } from '../src/three/kit/geo'

type Buf = { off: number; len: number }
/** What a run has written out already. Parts not seen for a few moments are dropped on both sides (`drop`), so memory stays small. */
export class Kept {
  private known = new Map<string, { id: number; last: number }>(); private next = 0; private now = 0
  /** The number of these parts, and whether they are new */
  see(mark: string): { id: number; old: boolean } { const k = this.known.get(mark); if (k) { k.last = this.now; return { id: k.id, old: true } } this.known.set(mark, { id: this.next, last: this.now }); return { id: this.next++, old: false } }
  /** Close this moment; returns what can be forgotten */
  drop(): number[] { const out: number[] = []; for (const [k, v] of this.known) if (v.last < this.now - 2) { out.push(v.id); this.known.delete(k) } this.now++; return out }
}
const hash = (u: Uint32Array, a = 2166136261, b = 5381): [number, number] => { for (const x of u) { a = Math.imul(a ^ x, 16777619); b = (Math.imul(b, 33) + x) | 0 } return [a, b] }

interface Group { material: number; count: number; pos: Buf; nrm: Buf; uv: Buf; col?: Buf; idx: Buf; shadowOnly?: boolean; noShadow?: boolean }

const outCubic = (t: number) => 1 - (1 - t) ** 3, clamp = (v: number) => Math.min(1, Math.max(0, v))

/** Writes out the picture the engine shows right now. `sent` and `kept`: textures and groups of parts an earlier file of the same run already holds; they are only referred to by number. */
export async function exportScene(engine: Engine, sent = new Map<WebGLTexture, number>(), kept = new Kept(), places: [string, number][] = [], dusty: number | null = null, aged = 0, floor = 0): Promise<Blob> {
  const gl = engine.renderer.getContext() as WebGL2RenderingContext, parts: BlobPart[] = []; let size = 0
  const put = (a: ArrayBufferView): Buf => { const b = { off: size, len: a.byteLength }; parts.push(a as unknown as BlobPart); size += a.byteLength; const pad = (4 - (size % 4)) % 4; if (pad) { parts.push(new Uint8Array(pad)); size += pad } return b }
  const materials: Record<string, unknown>[] = [], matIndex = new Map<string, number>(), textures: (Partial<Buf> & { id: number; w: number; h: number })[] = [], used = new Set<number>()
  /** Where in its story the scene an object belongs to stands */
  const roomOf = (o: THREE.Object3D | null): string => { for (; o; o = o.parent) for (const [id, q] of engine.rooms) if (q.stage.group === o) return id; return '' }, cans: { room: string; pos: number[]; color: number[]; angle: number }[] = []
  const at = (o: THREE.Object3D | null): number => { for (; o; o = o.parent) for (const q of engine.rooms.values()) if (q.stage.group === o) return q.p; return 1 }
  const props = engine.renderer.properties as unknown as { get(o: object): Record<string, unknown> }

  const texture = (t: THREE.Texture | null): number => {
    const h = t && (props.get(t).__webglTexture as WebGLTexture | undefined); if (!t || !h) return -1
    const img = t.image as { width: number; height: number }, w = img.width, hh = img.height; let i = sent.get(h); if (i !== undefined) { if (!used.has(i)) { used.add(i); textures.push({ id: i, w, h: hh }) } return i }
    const px = new Uint8Array(w * hh * 4), fb = gl.createFramebuffer()
    engine.renderer.setRenderTarget(null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, h, 0); gl.readPixels(0, 0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, px); if (!px.some((v) => v)) console.warn(`texture ${w}x${hh} came back empty: status ${gl.checkFramebufferStatus(gl.FRAMEBUFFER)}, error ${gl.getError()}, alive ${gl.isTexture(h)}`); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); engine.renderer.resetState()
    i = sent.size; sent.set(h, i); used.add(i); textures.push({ id: i, ...put(px), w, h: hh }); return i
  }
  const material = (m: THREE.MeshPhysicalMaterial, wipe?: number[]): number => {
    const e = m.emissive ?? new THREE.Color(0), d = {
      name: m.name, color: m.color?.toArray() ?? [1, 1, 1], map: texture(m.map ?? null), normalMap: texture(m.normalMap ?? null), orm: texture(m.roughnessMap ?? null), rough: m.roughness ?? 1, metal: m.metalness ?? 0, normal: m.normalScale?.x ?? 1,
      emissive: e.toArray().map((v) => v * (m.emissiveIntensity ?? 1)), coat: m.clearcoat ?? 0, coatRough: m.clearcoatRoughness ?? 0, sheen: m.sheen ?? 0, sheenColor: m.sheenColor?.toArray(), glass: !!m.userData.glass, wipe, cut: m.map && m.alphaTest ? m.alphaTest : undefined, opacity: m.transparent ? m.opacity : 1, tile: m.map ? [1 / m.map.repeat.x, 1 / m.map.repeat.y] : null, doubleSided: m.side === THREE.DoubleSide,
    }, key = JSON.stringify(d); let i = matIndex.get(key); if (i === undefined) { i = materials.length; materials.push(d); matIndex.set(key, i) } return i
  }

  const bins = new Map<string, { g: Omit<Group, 'pos' | 'nrm' | 'uv' | 'idx' | 'col' | 'count'>; list: { geo: THREE.BufferGeometry; m: THREE.Matrix4; uvm: THREE.Matrix3 | null; stretch?: number[]; shift: [number, number]; col: number[] }[] }>()
  const portions = new Map<string, THREE.BufferGeometry>(), portion = (g: THREE.BufferGeometry, start: number, count: number) => {
    const key = `${g.id}|${start}`; let q = portions.get(key); if (q) return q
    q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k])
    q.setIndex(Array.from({ length: count }, (_, i) => (g.index ? g.index.getX(start + i) : start + i))); portions.set(key, q); return q
  }
  /** Leaves and grass are cards live. The path tracer grows real ones in the same places: position, turn, size, tint. */
  const plants = new Map<string, number[]>(), qp = new THREE.Vector3(), qr = new THREE.Quaternion(), qs = new THREE.Vector3(), plant = (kind: string, m: THREE.Matrix4, c: THREE.Color, plain = false) => {
    m.decompose(qp, qr, qs); const k = kind === 'broad' ? (plain ? 'broad' : 'lobed') + (qs.x > 0.65 ? '-far' : '') : kind; let a = plants.get(k); if (!a) plants.set(k, (a = [])); a.push(qp.x, qp.y, qp.z, qr.w, qr.x, qr.y, qr.z, qs.x, qs.y, qs.z, c.r, c.g, c.b)
  }
  engine.scene.updateMatrixWorld(true)
  for (const q of engine.rooms.values()) if (q.stage.group.visible) for (const f of (q.stage.group.userData.scatter ?? []) as { kind: string; items: { p: V3; r: V3; s: V3; color: THREE.Color }[] }[]) for (const i of f.items) plant(f.kind, new THREE.Matrix4().compose(new THREE.Vector3(...i.p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...i.r)), new THREE.Vector3(...i.s)).premultiply(q.stage.group.matrixWorld), i.color)
  engine.scene.traverseVisible((o) => {
    const mesh = o as THREE.InstancedMesh; if (!mesh.isMesh || o.name === 'sky' || (o.userData.overlay && !o.userData.wash) || !mesh.geometry.attributes.normal) return
    // A mesh with several finishes is exported finish by finish
    if (Array.isArray(mesh.material) && mesh.geometry.groups.length) for (const q of mesh.geometry.groups) one(mesh, mesh.material[q.materialIndex ?? 0], portion(mesh.geometry, q.start, q.count))
    else one(mesh, Array.isArray(mesh.material) ? mesh.material[0] : mesh.material, mesh.geometry)
  })
  function one(mesh: THREE.InstancedMesh, any: THREE.Material, geo: THREE.BufferGeometry) {
    const o = mesh as THREE.Object3D, mat = any as THREE.MeshPhysicalMaterial, shadowOnly = !!o.userData.shadowOnly
    if (!shadowOnly && !o.userData.wash && !o.userData.flame && !(mat as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial) return
    if (mesh.userData.scatter && mesh.isInstancedMesh) {
      const I = new THREE.Matrix4(), c = new THREE.Color(), uv = mesh.userData.uvShift as Float32Array
      for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, I); if (Math.abs(I.determinant()) < 1e-12) continue; if (mesh.instanceColor) mesh.getColorAt(i, c); plant(mesh.userData.scatter, I.premultiply(mesh.matrixWorld), c, uv[i * 2 + 1] > 0.25) }
      return
    }
    const wu = mesh.userData.wipe as { uWipe: { value: THREE.Vector4 }; uWipeN: { value: THREE.Vector4 } } | undefined, w = wu && wu.uWipe.value.w < 1e4 ? [...wu.uWipe.value.toArray(), wu.uWipeN.value.x, wu.uWipeN.value.y] : undefined
    const key = shadowOnly ? 'shadow' : `${material(mat, w)}|${mesh.castShadow || mat.userData.glass ? '' : 'n'}`
    let bin = bins.get(key); if (!bin) bins.set(key, (bin = { g: { material: shadowOnly ? -1 : +key.split('|')[0], shadowOnly, noShadow: key.endsWith('n') }, list: [] }))
    const uvm = mat.map ? (mat.map.updateMatrix(), mat.map.matrix) : null
    // Lenses of recessed lights: each one gives light of its own
    const can = mesh.userData.can as { power: number; color: string; angle?: number } | undefined, shine = (m: THREE.Matrix4) => { if (can && can.power > 0) cans.push({ room: roomOf(mesh), pos: [m.elements[12], m.elements[13], m.elements[14]], color: new THREE.Color(can.color).toArray().map((v) => v * can.power), angle: can.angle ?? 1.3 }) }
    if (!mesh.isInstancedMesh) { shine(mesh.matrixWorld); bin.list.push({ geo, m: mesh.matrixWorld, uvm, shift: [0, 0], col: [1, 1, 1] }); return }
    const life = mesh.userData.life as { life: Float32Array; from: Float32Array; to: Float32Array } | null, shift = mesh.userData.uvShift as Float32Array, I = new THREE.Matrix4(), c = new THREE.Color(), axes = mesh.userData.uvScale as number[] | undefined, v = new THREE.Vector3()
    const here = life ? at(mesh) : 1
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, I); const m = I.clone(), p = here
      if (life) {
        const L = life.life, a = clamp((p - L[i * 4]) / Math.max(1e-5, L[i * 4 + 1] - L[i * 4])), q = clamp((p - L[i * 4 + 2]) / Math.max(1e-5, L[i * 4 + 3] - L[i * 4 + 2])); if (a < 1e-4 || q > 0.9999) continue
        const e = 1 - outCubic(a), f = q * q, F = life.from, T = life.to
        const ss = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t) }, size = ss(a / 0.12) * (1 - ss((q - 0.8) / 0.2)); if (size < 1e-3) continue; m.scale(v.setScalar(size))
        m.multiply(new THREE.Matrix4().makeRotationY(e * F[i * 4 + 3] + f * T[i * 4 + 3])); for (let k = 0; k < 3; k++) m.elements[12 + k] += e * F[i * 4 + k] + f * T[i * 4 + k]
      }
      if (mesh.instanceColor) mesh.getColorAt(i, c); else c.setRGB(1, 1, 1)
      shine(m.clone().premultiply(mesh.matrixWorld)); bin.list.push({ geo, m: m.premultiply(mesh.matrixWorld), uvm, stretch: axes ? axes.map((k) => (k < 0 ? 1 : v.setFromMatrixColumn(I, k).length())) : undefined, shift: shift ? [shift[i * 2], shift[i * 2 + 1]] : [0, 0], col: c.toArray() })
    }
  }

  // Faces that lie exactly on top of each other shadow one another black in a path tracer. Lift every loose piece by its own hair's breadth (under 0.12 mm).
  // Corners at one spot move together, along the mean of their normals, or a crack would open along every hard edge and let light through.
  const pieces = new Map<THREE.BufferGeometry, { R: Uint32Array; way: Float32Array }>(), piece = (geo: THREE.BufferGeometry) => {
    const had = pieces.get(geo); if (had) return had
    const P = geo.attributes.position, Q = geo.attributes.normal, n = P.count, R = new Uint32Array(n), way = new Float32Array(n * 3), first = new Uint32Array(n), find = (i: number) => { while (R[i] !== i) i = R[i] = R[R[i]]; return i }
    let size = 16; while (size < n * 2) size *= 2
    const slot = new Int32Array(size).fill(-1), K = new Int32Array(n * 3), sum = new Float32Array(n * 3), many = new Uint16Array(n)
    for (let i = 0; i < n; i++) {
      const a = (K[i * 3] = Math.round(P.getX(i) * 5e4)), b = (K[i * 3 + 1] = Math.round(P.getY(i) * 5e4)), c = (K[i * 3 + 2] = Math.round(P.getZ(i) * 5e4)); let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & (size - 1)
      for (; slot[h] >= 0; h = (h + 1) & (size - 1)) { const o = slot[h] * 3; if (K[o] === a && K[o + 1] === b && K[o + 2] === c) break }
      if (slot[h] < 0) slot[h] = i
      const o = (R[i] = first[i] = slot[h]); sum[o * 3] += Q.getX(i); sum[o * 3 + 1] += Q.getY(i); sum[o * 3 + 2] += Q.getZ(i); many[o]++
    }
    const x = geo.index, m = x ? x.count : n
    for (let i = 0; i < m; i += 3) { const a = find(x ? x.getX(i) : i), b = find(x ? x.getX(i + 1) : i + 1); R[Math.max(a, b)] = Math.min(a, b); const c = find(x ? x.getX(i + 2) : i + 2), d = Math.min(a, b); R[Math.max(c, d)] = Math.min(c, d) }
    for (let i = 0; i < n; i++) {
      R[i] = find(i); const o = first[i] * 3, l = Math.hypot(sum[o], sum[o + 1], sum[o + 2]), own = l < 0.2 * many[first[i]]  // the two faces of a sheet part, each its own way
      way[i * 3] = own ? Q.getX(i) : sum[o] / l; way[i * 3 + 1] = own ? Q.getY(i) : sum[o + 1] / l; way[i * 3 + 2] = own ? Q.getZ(i) : sum[o + 2] / l
    }
    const r = { R, way }; pieces.set(geo, r); return r
  }
  const f32 = new Float32Array(23), u32 = new Uint32Array(f32.buffer), stamp = (key: string, list: { geo: THREE.BufferGeometry; m: THREE.Matrix4; uvm: THREE.Matrix3 | null; stretch?: number[]; shift: [number, number]; col: number[] }[]) => {
    let h = hash(new Uint32Array(0)); for (const q of list) { f32.set(q.m.elements); f32[16] = q.shift[0]; f32[17] = q.shift[1]; f32[18] = q.col[0]; f32[19] = q.col[1]; f32[20] = q.col[2]; f32[21] = q.geo.id; f32[22] = q.uvm ? q.uvm.elements[0] + q.uvm.elements[6] * 7 + q.uvm.elements[7] * 13 : -1; h = hash(u32, ...h) }
    return `${key}|${list.length}|${h}`
  }
  const groups: (Group | (Omit<Group, 'pos' | 'nrm' | 'uv' | 'idx' | 'col' | 'count'> & { id: number }))[] = [], v = new THREE.Vector3(), N = new THREE.Matrix3(), t2 = new THREE.Vector2()
  for (const [bk, { g, list }] of bins) {
    if (!list.length) continue
    let nv = 0, ni = 0; for (const q of list) { const n = q.geo.attributes.position.count; nv += n; ni += q.geo.index?.count ?? n }
    if (!nv) continue
    const { id: gid, old } = kept.see(stamp(g.material < 0 ? bk : JSON.stringify(materials[g.material]) + g.noShadow, list)); if (old) { groups.push({ ...g, id: gid }); continue }
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni), col = new Float32Array(nv * 3); let a = 0, b = 0, tinted = false
    for (const [qi, q] of list.entries()) {
      const { R: lift, way } = piece(q.geo), P = q.geo.attributes.position, Q = q.geo.attributes.normal, U = q.geo.attributes.uv, C = q.geo.attributes.color, n = P.count, x = q.geo.index, flip = q.m.determinant() < 0; N.getNormalMatrix(q.m)
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(q.m).toArray(pos, (a + i) * 3); v.fromBufferAttribute(Q, i).applyMatrix3(N).normalize().toArray(nrm, (a + i) * 3)
        const h = Math.sin((lift[i] + 1) * 12.9898 + (qi + (gid % 97) * 131) * 78.233) * 43758.5453, up = (h - Math.floor(h)) * 1.2e-4; v.fromArray(way, i * 3).applyMatrix3(N).normalize(); pos[(a + i) * 3] += v.x * up; pos[(a + i) * 3 + 1] += v.y * up; pos[(a + i) * 3 + 2] += v.z * up
        if (U) { t2.fromBufferAttribute(U as THREE.BufferAttribute, i); if (q.stretch) t2.set(t2.x * q.stretch[0], t2.y * q.stretch[1]); if (q.uvm) t2.applyMatrix3(q.uvm); uv[(a + i) * 2] = t2.x + q.shift[0]; uv[(a + i) * 2 + 1] = t2.y + q.shift[1] }
        for (let k = 0; k < 3; k++) { const w = q.col[k] * (C ? C.getComponent(i, k) : 1); col[(a + i) * 3 + k] = w; if (w !== 1) tinted = true }
      }
      const m = x ? x.count : n; for (let i = 0; i < m; i++) { const k = flip ? i - (i % 3) + (2 - (i % 3)) : i; idx[b + i] = a + (x ? x.getX(k) : k) }
      a += n; b += m
    }
    groups.push({ ...g, id: gid, count: ni / 3, pos: put(pos), nrm: put(nrm), uv: put(uv), idx: put(idx), ...(tinted ? { col: put(col) } : {}) })
  }

  // Sky as an equirect picture in the path tracer's axes (x east, y = -z, z up)
  const sm = engine.sky.mesh.material, W = 1024, H = 512, rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false }), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: sm.uniforms, depthTest: false, vertexShader: 'varying vec2 vq; void main(){ vq=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: sm.fragmentShader.replace('varying vec3 vD;', 'varying vec2 vq; vec3 vD;').replace('void main(){', 'void main(){ float ph=-(vq.x-.5)*6.2831853, th=(vq.y-.5)*3.14159265; vD=vec3(cos(th)*cos(ph),sin(th),-cos(th)*sin(ph));') })); quad.frustumCulled = false
  const S = new THREE.Scene(); S.add(quad); engine.renderer.setRenderTarget(rt); engine.renderer.render(S, new THREE.Camera()); const sky = new Float32Array(W * H * 4); engine.renderer.readRenderTargetPixels(rt, 0, 0, W, H, sky); engine.renderer.setRenderTarget(null)

  const sun = engine.sun, cam = engine.shot!, rooms = [...engine.rooms.values()].filter((q) => q.stage.group.visible), rgb = (c: THREE.ColorRepresentation, k: number) => new THREE.Color(c).toArray().map((x) => x * k), header = {
    places, dusty, aged, floor, camera: { ...cam, fov: engine.camera.fov }, view: engine.camera.matrixWorldInverse.toArray(), proj: engine.camera.projectionMatrix.toArray(), plants: [...plants].map(([kind, a]) => { const f = new Float32Array(a), { id, old } = kept.see(`${kind}|${f.length}|${hash(new Uint32Array(f.buffer))}`); return { kind, n: a.length / 13, id, ...(old ? {} : put(f)) } }), drop: kept.drop(), materials, textures, groups, sky: { ...put(sky), w: W, h: H },
    sun: { dir: sun.position.clone().sub(sun.target.position).normalize().toArray(), view: sun.userData.view as V3 | undefined, color: sun.color.toArray().map((c) => c * sun.intensity) },
    strips: rooms.flatMap((q) => ((q.stage.group.userData.strips ?? []) as { a: V3; b: V3; color: THREE.ColorRepresentation; power: number; face?: V3; on: (p: number) => number }[]).map((l) => { const o = q.origin; return { a: [l.a[0] + o.x, l.a[1] + o.y, l.a[2] + o.z], b: [l.b[0] + o.x, l.b[1] + o.y, l.b[2] + o.z], face: l.face, room: q.def.id, color: rgb(l.color, l.power * l.on(q.p)) } })).filter((l) => Math.max(...l.color) > 1e-4),
    cans, lamps: engine.lit.map((l) => ({ ...l, color: rgb(l.color, l.power) })),
  }
  let json = new TextEncoder().encode(JSON.stringify(header)); json = new Uint8Array([...json, ...new Uint8Array((4 - (json.length % 4)) % 4).fill(32)])
  return new Blob([new Uint32Array([json.length]), json, ...parts])
}
