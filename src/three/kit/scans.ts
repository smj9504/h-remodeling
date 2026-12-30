import * as THREE from 'three'
import type { Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'

/**
 * Real, scanned things: cartons, a bicycle, tools (listed with their makers in src/content/models.json).
 * Only the studio that makes the pictures loads them. Without them, as in the live view, the hand-made stand-in is shown.
 */
const held = new Map<string, THREE.Object3D>(), size = new Map<string, THREE.Vector3>()
export const holdScan = (name: string, o: THREE.Object3D) => { held.set(name, o); size.set(name, new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3())) }
export const hasScan = (name: string) => held.has(name)
/** Height in metres, 0 when it is not loaded */
export const scanHeight = (name: string) => size.get(name)?.y ?? 0

/** A scanned thing in this room's light, standing on y = 0 with its front toward +z. `tint` darkens or colours it, `rough` dulls it. */
export function scan(stage: Stage, name: string, o: { tint?: THREE.ColorRepresentation; rough?: number; size?: number | [number, number, number] } = {}): THREE.Object3D | null {
  const src = held.get(name); if (!src) return null
  const g = new THREE.Group(), own = new Map<THREE.Material, LitMaterial>(), s = o.size ?? 1; g.name = name; src.updateMatrixWorld(true)
  src.traverse((q) => {
    const f = q as THREE.Mesh; if (!f.isMesh) return; const from = f.material as THREE.MeshStandardMaterial; let m = own.get(from)
    if (!m) { m = from.clone() as LitMaterial; m.name = 'scan'; if (m.emissive) { m.emissive.setScalar(0); m.emissiveMap = null } m.metalness = m.metalnessMap ? m.metalness : Math.min(m.metalness, 0.4); if (o.tint) m.color.multiply(new THREE.Color(o.tint)); if (o.rough) m.roughness = Math.min(1, m.roughness * o.rough); stage.mats.adopt(m); own.set(from, m) }
    const c = stage.mesh(f.geometry, m); c.applyMatrix4(f.matrixWorld); g.add(c)
  })
  if (typeof s === 'number') g.scale.setScalar(s); else g.scale.set(...s)
  const out = new THREE.Group(); out.add(g); return out
}
