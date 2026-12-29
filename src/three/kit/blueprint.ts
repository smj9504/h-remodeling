import * as THREE from 'three'
import { box, type V3 } from './geo'
import { seg, smooth, stagger, type FieldItem, type Stage } from '../engine/stage'

export type Box6 = [number, number, number, number, number, number]
export interface BlueprintOptions {
  /** Story window: lines draw in over the first 60%, hold, then fade over the last 20% */
  window: [number, number]
  /** Volumes that will be built, drawn as edge lines: [x0,y0,z0,x1,y1,z1] */
  volumes: Box6[]
  /** Dimension lines on the floor: from, to, label such as 12'-6" */
  dims?: { a: V3; b: V3; text: string }[]
  thickness?: number
  color?: string
}

/**
 * The design stage: chalk-line drawing of what is about to be built, snapped onto the old room at full scale.
 * Lines are instanced emissive bars that grow from their midpoints.
 */
export function blueprint(stage: Stage, o: BlueprintOptions) {
  const [a, d] = o.window, len = d - a, drawIn: [number, number] = [a, a + len * 0.6], fade: [number, number] = [a + len * 0.82, d]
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
  const labels: THREE.Mesh[] = []
  o.dims?.forEach((m, i) => {
    const k = 0.6 + (0.4 * i) / o.dims!.length, v = new THREE.Vector3(m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2]).normalize(), side = Math.abs(v.y) > 0.5 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(-v.z, 0, v.x)
    line(m.a, m.b, k, 0.8)
    for (const e of [m.a, m.b]) { const s = 0.07; line([e[0] - side.x * s, e[1], e[2] - side.z * s], [e[0] + side.x * s, e[1], e[2] + side.z * s], k, 0.8) }
    const lab = label(m.text, color), mid = new THREE.Vector3((m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2, (m.a[2] + m.b[2]) / 2)
    lab.position.copy(mid).addScaledVector(side, 0.13)
    if (Math.abs(v.y) < 0.5) { lab.rotation.set(-Math.PI / 2, 0, Math.abs(v.z) > 0.7 ? Math.PI / 2 : 0) }
    lab.position.y += 0.004; labels.push(lab); stage.group.add(lab)
  })
  const mat = stage.mats.copy(stage.mats.plain({ color: '#000000', rough: 1, emissive: color, emissiveIntensity: 2.2 }))
  stage.field(box(1, t, t, { bevel: 0 }), mat, items, { castShadow: false, receiveShadow: false })
  stage.tween((p) => labels.forEach((l) => { const k = smooth(seg(p, a + len * 0.45, a + len * 0.65)) * (1 - seg(p, ...fade)); l.visible = k > 0.01; (l.material as THREE.MeshBasicMaterial).opacity = k }))
}

function label(text: string, color: string): THREE.Mesh {
  const c = typeof document === 'undefined' ? new OffscreenCanvas(512, 128) : Object.assign(document.createElement('canvas'), { width: 512, height: 128 }), x = c.getContext('2d') as CanvasRenderingContext2D
  x.font = '600 84px Archivo Variable, Archivo, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color; x.fillText(text, 256, 68)
  const t = new THREE.CanvasTexture(c as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.18), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: new THREE.Color(2.2, 2.2, 2.2), side: THREE.DoubleSide }))
  m.userData.overlay = true
  return m
}
