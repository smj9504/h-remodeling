import * as THREE from 'three'
import { box, type V3 } from './geo'
import { seg, smooth, stagger, type FieldItem, type Stage } from '../engine/stage'

export type Box6 = [number, number, number, number, number, number]
export interface BlueprintOptions {
  /** Story window: lines draw in over the first 60%, hold, then fade over the last 20% */
  window: [number, number]
  /** Volumes that will be built, drawn as edge lines: [x0,y0,z0,x1,y1,z1] */
  volumes: Box6[]
  /** Dimension lines: from, to, label such as 12'-6", and where the label floats (default: beside the middle of the line) */
  dims?: { a: V3; b: V3; text: string; at?: V3 }[]
  /** Labels without a line of their own */
  tags?: { at: V3; text: string }[]
  /** Other times for the fade at the end */
  fade?: [number, number]
  thickness?: number
  color?: string
}

/**
 * The design stage: chalk-line drawing of what is about to be built, snapped onto the old room at full scale.
 * Lines are instanced emissive bars that grow from their midpoints.
 */
export function blueprint(stage: Stage, o: BlueprintOptions) {
  const [a, d] = o.window, len = d - a, drawIn: [number, number] = [a, a + len * 0.6], fade: [number, number] = o.fade ?? [a + len * 0.82, d]
  const t = o.thickness ?? 0.006, items: FieldItem[] = [], color = o.color ?? '#6fb6ff'
  const line = (p: V3, q: V3, k: number, s = 1) => {
    const v = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), L = v.length(); if (L < 1e-3) return
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), v.normalize()))
    items.push({ p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], r: [e.x, e.y, e.z], s: [L + t * s, s, s], in: stagger(Math.round(k * 200), 201, drawIn[0], drawIn[1], 0.25), out: fade })
  }
  o.volumes.forEach(([x0, y0, z0, x1, y1, z1], i) => {
    const k = i / Math.max(1, o.volumes.length), c: V3[] = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]
    for (let j = 0; j < 4; j++) { line(c[j], c[(j + 1) % 4], k * 0.8); if (y1 - y0 > 1e-3) { line(c[j], c[j + 4], k * 0.8 + 0.1); line(c[j + 4], c[4 + ((j + 1) % 4)], k * 0.8 + 0.2) } }
  })
  const labels: THREE.Mesh[] = [], tag = (text: string, at: V3 | THREE.Vector3) => { const l = label(text); l.position.set(...(at instanceof THREE.Vector3 ? at.toArray() : at)); labels.push(l); stage.group.add(l) }
  o.dims?.forEach((m, i) => {
    const k = 0.6 + (0.4 * i) / o.dims!.length, v = new THREE.Vector3(m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2]).normalize(), side = Math.abs(v.y) > 0.5 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(-v.z, 0, v.x)
    line(m.a, m.b, k, 0.8)
    for (const e of [m.a, m.b]) { const s = 0.07; line([e[0] - side.x * s, e[1], e[2] - side.z * s], [e[0] + side.x * s, e[1], e[2] + side.z * s], k, 0.8) }
    tag(m.text, m.at ?? new THREE.Vector3((m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2 + 0.05, (m.a[2] + m.b[2]) / 2).addScaledVector(side, 0.13))
  })
  o.tags?.forEach((t) => tag(t.text, t.at))
  const mat = stage.mats.copy(stage.mats.plain({ color: '#000000', rough: 1, emissive: color, emissiveIntensity: 2.2 }))
  stage.field(box(1, t, t, { bevel: 0 }), mat, items, { castShadow: false, receiveShadow: false })
  stage.tween((p) => labels.forEach((l, i) => { const t = a + len * (0.42 + 0.05 * i), k = smooth(seg(p, t, t + len * 0.1)) * (1 - seg(p, ...fade)); l.visible = k > 0.01; l.userData.k = k }))
}

/** Height of a tag: this part of half the picture's height */
const TAG = 0.105
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3()
/** Dark tag that always faces the camera at one size on screen, in front of everything, so it can be read from any distance. */
function label(text: string): THREE.Mesh {
  const w = 130 + text.length * 48, h = 160, c = typeof document === 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d') as CanvasRenderingContext2D
  x.fillStyle = '#0d2238'; x.beginPath(); x.roundRect(6, 6, w - 12, h - 12, 26); x.fill(); x.strokeStyle = '#8cc8ff'; x.lineWidth = 5; x.stroke()
  x.font = '600 100px Archivo Variable, Archivo, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#eaf5ff'; x.fillText(text, w / 2, 86)
  const t = new THREE.CanvasTexture(c as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w / h, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, color: new THREE.Color(0.85, 0.85, 0.85) }))
  m.renderOrder = 6; m.frustumCulled = false; m.userData.overlay = true
  m.onBeforeRender = (_r, _sc, cam) => {
    _p.setFromMatrixPosition(m.matrixWorld)
    // A tag that would be cut off by the edge of the picture fades out before it gets there
    _v.copy(_p).project(cam); const e = cam.projectionMatrix.elements, room = Math.min(1 - Math.abs(_v.x) - ((TAG / 2) * (w / h) * e[0]) / e[5], 1 - Math.abs(_v.y) - TAG / 2)
    m.material.opacity = (m.userData.k ?? 1) * smooth(seg(room, 0, 0.05))
    _q.setFromRotationMatrix(cam.matrixWorld); m.matrixWorld.compose(_p, _q, _s.setScalar((TAG * -_v.copy(_p).applyMatrix4(cam.matrixWorldInverse).z) / cam.projectionMatrix.elements[5]))
  }
  return m
}
