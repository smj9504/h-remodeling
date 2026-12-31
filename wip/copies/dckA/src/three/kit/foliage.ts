import * as THREE from 'three'
import { merge, metricUV, rng, type V3 } from './geo'
import { clamp01, lerp, smooth, type FieldItem, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'

/**
 * Planting. Leaves, blades and florets are painted once onto small alpha textures and placed as instanced
 * cards whose normals point out of the crown, so a tree shades like a volume and not like paper.
 */
type Kind = 'broad' | 'small' | 'spray' | 'blade' | 'floret'
type Pen = CanvasRenderingContext2D
const TAU = Math.PI * 2

// ---- painted leaf textures ---------------------------------------------------------------------------

const cache = new Map<Kind, THREE.DataTexture>()

/** Paint, then build mip levels by hand so that far foliage keeps its density instead of dissolving. */
function paint(w: number, h: number, bg: V3, draw: (c: Pen) => void): THREE.DataTexture {
  const cv = typeof document === 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
  const c = cv.getContext('2d', { willReadFrequently: true }) as Pen
  draw(c)
  let src = new Uint8Array(c.getImageData(0, 0, w, h).data)
  for (let i = 0; i < src.length; i += 4) if (src[i + 3] < 8) { src[i] = bg[0]; src[i + 1] = bg[1]; src[i + 2] = bg[2] }
  const cover = (d: Uint8Array, k: number) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * k > 110) n++; return n / (d.length / 4) }
  const want = cover(src, 1), mips: { data: Uint8Array; width: number; height: number }[] = [{ data: src, width: w, height: h }]
  while (w > 1 || h > 1) {
    const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), d = new Uint8Array(W * H * 4)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 4; k++) {
      const a = (yy: number, xx: number) => src[(Math.min(h - 1, yy) * w + Math.min(w - 1, xx)) * 4 + k]
      d[(y * W + x) * 4 + k] = (a(y * 2, x * 2) + a(y * 2, x * 2 + 1) + a(y * 2 + 1, x * 2) + a(y * 2 + 1, x * 2 + 1)) / 4
    }
    let lo = 0.5, hi = 6
    for (let i = 0; i < 9; i++) { const k = (lo + hi) / 2; if (cover(d, k) < want) lo = k; else hi = k }
    src = d; w = W; h = H
    const out = d.slice(); for (let i = 3; i < out.length; i += 4) out[i] = Math.min(255, out[i] * hi)
    mips.push({ data: out, width: W, height: H })
  }
  const t = new THREE.DataTexture(mips[0].data, mips[0].width, mips[0].height)
  t.mipmaps = mips as never; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true
  return t
}
const grey = (k: number, g = 1) => `rgb(${(205 * k) | 0},${(222 * k * g) | 0},${(176 * k) | 0})`

function leaf(c: Pen, x: number, y: number, len: number, a: number, k: number, lobed: boolean, wide = 0.42) {
  c.save(); c.translate(x, y); c.rotate(a); c.beginPath()
  if (lobed) for (let i = 0; i <= 44; i++) {
    const t = (i / 44) * TAU - Math.PI, lobe = Math.max(...[[0, 1], [0.95, 0.84], [-0.95, 0.84], [1.95, 0.5], [-1.95, 0.5]].map(([q, m]) => m * Math.exp(-(((t - q) / 0.3) ** 2)))), r = len * 0.62 * (0.34 + 0.66 * lobe) * (1 + 0.05 * Math.sin(t * 23))
    c.lineTo(len * 0.36 + Math.cos(t) * r, Math.sin(t) * r)
  } else { c.moveTo(0, 0); c.bezierCurveTo(len * 0.2, len * wide, len * 0.72, len * wide * 0.85, len, 0); c.bezierCurveTo(len * 0.72, -len * wide * 0.85, len * 0.2, -len * wide, 0, 0) }
  c.closePath()
  const g = c.createLinearGradient(0, -len * wide, 0, len * wide); g.addColorStop(0, grey(k * 0.8)); g.addColorStop(0.49, grey(k * 0.97)); g.addColorStop(0.52, grey(k * 1.04)); g.addColorStop(1, grey(k * 0.9))
  c.fillStyle = g; c.fill()
  c.strokeStyle = grey(Math.min(1.12, k * 1.18), 0.99); c.lineWidth = Math.max(0.8, len * 0.02); c.beginPath(); c.moveTo(-len * 0.12, 0); c.lineTo(len * 0.9, 0)
  for (const s of [1, -1]) for (const q of lobed ? [0.3] : [0.25, 0.42, 0.6]) { c.moveTo(len * q, 0); c.lineTo(len * (q + (lobed ? 0.35 : 0.2)), s * len * wide * (lobed ? 1.1 : 0.62)) }
  c.globalAlpha = 0.55; c.stroke(); c.restore()
}

function leafTexture(kind: Kind): THREE.DataTexture {
  const hit = cache.get(kind); if (hit) return hit
  const r = rng(kind.length * 31 + 7), bg: V3 = [150, 164, 124]
  const t = kind === 'broad' ? paint(1024, 1024, bg, (c) => {
    // four sprigs: two lobed (maple, oak), two plain (hydrangea, dogwood)
    for (let q = 0; q < 4; q++) {
      const ox = (q % 2) * 512 + 256, oy = Math.floor(q / 2) * 512, lobed = q < 2
      c.save(); c.beginPath(); c.rect(ox - 254, oy + 2, 508, 508); c.clip(); c.strokeStyle = 'rgb(116,100,74)'
      const tips: [number, number, number][] = []
      for (let i = 0; i < 7; i++) { const a = Math.PI / 2 + (i - 3) * 0.44 + (r() - 0.5) * 0.2, L = 200 + r() * 150; c.lineWidth = 4; c.beginPath(); c.moveTo(ox, oy + 30); c.quadraticCurveTo(ox + Math.cos(a) * L * 0.4, oy + 60 + Math.sin(a) * L * 0.6, ox + Math.cos(a) * L, oy + 60 + Math.sin(a) * L); c.stroke(); for (let k = 0; k < 6; k++) { const f = 0.3 + k * 0.14; tips.push([ox + Math.cos(a) * L * f, oy + 60 + Math.sin(a) * L * f, a + (k % 2 ? 0.95 : -0.95) * (1.1 - f * 0.7) + (r() - 0.5) * 0.4]) } }
      tips.sort(() => r() - 0.5).forEach(([x, y, a], i) => leaf(c, x, y, (lobed ? 104 : 112) * (0.75 + r() * 0.45), a, 0.62 + 0.36 * (i / tips.length) + r() * 0.08, lobed, 0.36))
      c.restore()
    }
  }) : kind === 'small' ? paint(512, 512, bg, (c) => {
    for (let i = 0; i < 230; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 222; leaf(c, 256 + Math.cos(a) * d, 256 + Math.sin(a) * d, 40 + r() * 22, a + (r() - 0.5) * 2.4, 0.5 + 0.48 * (i / 230) + r() * 0.08, false, 0.3) }
  }) : kind === 'spray' ? paint(512, 512, [128, 150, 112], (c) => {
    const frond = (x: number, y: number, a: number, L: number, d: number, k: number) => { c.strokeStyle = grey(k); c.lineWidth = d ? 6 : 4.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); c.stroke(); if (d < 3) for (let i = 1; i < 9; i++) for (const s of [1, -1]) { const f = i / 9; frond(x + Math.cos(a) * L * f, y + Math.sin(a) * L * f, a + s * 0.62, L * (0.42 - f * 0.26), d + 1.5, k * (0.86 + r() * 0.28)) } }
    for (let i = 0; i < 9; i++) frond(256 + (r() - 0.5) * 60, 20 + r() * 40, Math.PI / 2 + (i - 4) * 0.27, 330 + r() * 110, 0, 0.62 + (i / 9) * 0.34)
  }) : kind === 'blade' ? paint(512, 256, [150, 168, 116], (c) => {
    for (let i = 0; i < 74; i++) { const x = 20 + r() * 472, h = 110 + r() * 138, lean = (r() - 0.5) * 95, w = 5 + r() * 5, k = 0.55 + 0.45 * (i / 74); const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, grey(k * 0.5)); g.addColorStop(0.55, grey(k * 0.95)); g.addColorStop(1, grey(k * 1.1, 0.98)); c.fillStyle = g; c.beginPath(); c.moveTo(x - w, 0); c.quadraticCurveTo(x - w * 0.4 + lean * 0.2, h * 0.6, x + lean, h); c.quadraticCurveTo(x + w * 0.9 + lean * 0.25, h * 0.55, x + w, 0); c.fill() }
  }) : paint(128, 128, [226, 226, 220], (c) => {
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4, g = c.createRadialGradient(64, 64, 4, 64, 64, 60); g.addColorStop(0, 'rgb(196,204,178)'); g.addColorStop(0.3, 'rgb(232,232,228)'); g.addColorStop(1, 'rgb(250,250,250)'); c.fillStyle = g; c.beginPath(); c.ellipse(64 + Math.cos(a) * 30, 64 + Math.sin(a) * 30, 30, 27, a, 0, TAU); c.fill(); c.strokeStyle = 'rgba(150,155,150,.5)'; c.lineWidth = 1.5; c.stroke() }
    c.fillStyle = 'rgb(190,196,150)'; c.beginPath(); c.arc(64, 64, 6, 0, TAU); c.fill()
  })
  cache.set(kind, t); return t
}

/** Leaves let light through and never flip their normal, so both faces of a card shade alike. */
function soften(mesh: THREE.InstancedMesh, through: number) {
  const m = mesh.material as LitMaterial, base = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r)
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : -\s?1\.0/, '1.0'))
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=.3;')
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(/float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);(\s+vec3 irradiance)/, `float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + .4 ) / 1.4 ) * .82 + ${through.toFixed(2)} * pow( saturate( dot( - geometryViewDir, directLight.direction ) ), 3. );$1`)
        .replace('reflectedLight.directSpecular += irradiance * specularBRDF', 'reflectedLight.directSpecular += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * min( specularBRDF, vec3( .6 ) )'))
  }
  m.customProgramCacheKey = () => 'hr1-leaf' + through
}

/** n square cards crossing near the origin; normals lean toward +y, which is aimed out of the crown. */
function cards(n: number, seed: number, cell: number, flat = 0.5): THREE.BufferGeometry {
  const r = rng(seed), P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [], q = new THREE.Quaternion(), v = new THREE.Vector3(), up = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    q.setFromEuler(new THREE.Euler((r() - 0.5) * 2 * flat - Math.PI / 2 * (1 - flat), (i / n) * Math.PI + r() * 0.5, (r() - 0.5) * 0.7, 'YXZ')); const o = [(r() - 0.5) * 0.3, (r() - 0.5) * 0.2, (r() - 0.5) * 0.3], s = P.length / 3
    for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) { v.set(x, y, 0).applyQuaternion(q); P.push(v.x + o[0], v.y + o[1], v.z + o[2]); up.set(v.x * 1.1, 0.62 + v.y * 0.6, v.z * 1.1).normalize(); N.push(up.x, up.y, up.z); U.push((x + 0.5) * cell, (y + 0.5) * cell) }
    I.push(s, s + 1, s + 2, s, s + 2, s + 3)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I)
  return g
}
/** Upright crossed cards rooted at y=0, lit like the ground they stand on. */
function blades(n: number): THREE.BufferGeometry {
  const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = []
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI + 0.3, c = Math.cos(a) / 2, s = Math.sin(a) / 2, k = P.length / 3; for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(x * c, y, x * s); N.push(0, 1, 0); U.push((x + 1) / 2, y * 0.98 + 0.01) } I.push(k, k + 1, k + 2, k, k + 2, k + 3) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I)
  return g
}

/** Tapered, bent limb through points with a radius at each end. */
function limb(pts: THREE.Vector3[], r0: number, r1: number, sides = 7, seg = 6, flare = 0): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(c, seg, 1, sides), p = g.attributes.position as THREE.BufferAttribute, m = new THREE.Vector3()
  for (let i = 0; i <= seg; i++) { const t = i / seg, r = lerp(r0, r1, t ** 0.8) * (1 + flare * Math.exp(-t * 9)); c.getPointAt(t, m); for (let k = 0; k <= sides; k++) { const j = i * (sides + 1) + k; p.setXYZ(j, m.x + (p.getX(j) - m.x) * r, m.y + (p.getY(j) - m.y) * r, m.z + (p.getZ(j) - m.z) * r) } }
  g.computeVertexNormals(); return metricUV(g, 'y')
}

export interface TreeSpec {
  p: V3
  /** Total height and crown radius */
  h: number; r: number
  seed: number
  /** Number of leaf cards at full density, and their size in metres */
  n: number; card: number
  /** Leaf tints; the first is the most common */
  hue: string[]
  trunk?: number
  /** Fraction of the height that is bare trunk */
  clear?: number
  limbs?: number
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0), _t = new THREE.Quaternion()
const aim = (d: THREE.Vector3, twist: number): V3 => { _q.setFromUnitVectors(_up, d); _t.setFromAxisAngle(_up, twist); _e.setFromQuaternion(_q.multiply(_t)); return [_e.x, _e.y, _e.z] }
const tint = (hex: string, k: number) => new THREE.Color(hex).multiplyScalar(k)
/** Painted leaves average about half white: this brings card albedo back to that of real foliage */
const LIT = 1.65
const ball = (r: () => number) => { const z = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - z * z); return new THREE.Vector3(Math.cos(a) * s, z, Math.sin(a) * s) }

export const GREEN = { oak: ['#5a7236', '#4f6830', '#687a3a', '#74773a'], maple: ['#627838', '#567034', '#717f3c', '#85803e', '#8f7a3e'], turning: ['#8a7f3a', '#a27a38', '#75803c', '#a8652f', '#9c5a2c'], far: ['#566c3e', '#4b6238', '#627242', '#6f7142'], box: ['#4b6a30', '#40602c', '#5d7a38'], fir: ['#3f5a38', '#365034', '#4a6640'], leafy: ['#577a36', '#4a6c30', '#688441'] }

/** Collects planting for a lot, then turns it into a handful of draw calls. */
export class Garden {
  private items: Record<Kind, FieldItem[]> = { broad: [], small: [], spray: [], blade: [], floret: [] }
  private wood: THREE.BufferGeometry[] = []
  private cores: THREE.BufferGeometry[] = []
  constructor(readonly stage: Stage, readonly density: number) {}

  /** Broadleaf shade tree: trunk, bent limbs, twigs, and leaf masses that catch light on their outer side. */
  tree(t: TreeSpec) {
    const r = rng(t.seed), base = new THREE.Vector3(...t.p), clear = t.clear ?? 0.26, tr = t.trunk ?? t.h * 0.024, R = t.r, near = t.n > 2500
    const cc = new THREE.Vector3(0, t.h * (clear + (1 - clear) * 0.47), 0), ry = t.h * (1 - clear) * 0.53, local: THREE.BufferGeometry[] = [], V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    const lift = near ? 1 : 0.92, top = V((r() - 0.5) * R * 0.25, t.h * 0.86, (r() - 0.5) * R * 0.25), stem = [V(0, -0.25, 0), V((r() - 0.5) * 0.12, t.h * clear * 0.6, (r() - 0.5) * 0.12), V((r() - 0.5) * R * 0.12, t.h * 0.5, (r() - 0.5) * R * 0.12), top], sc = new THREE.CatmullRomCurve3(stem)
    local.push(limb(stem, tr, tr * 0.16, near ? 14 : 7, near ? 16 : 6, 0.7))
    const puffs: { c: THREE.Vector3; r: number }[] = [{ c: top.clone(), r: R * 0.36 }], nl = t.limbs ?? 10
    for (let i = 0; i < nl; i++) {
      const f = i / (nl - 1), a = i * 2.39996 + r() * 0.5, y0 = clear * 0.86 + f * 0.45, s = sc.getPointAt(Math.min(0.92, y0 / 0.9)), up = lerp(0.12, 0.42, f) * t.h * (0.8 + r() * 0.4) * (1 - clear)
      const reach = R * Math.sqrt(Math.max(0.12, 1 - ((s.y + up - cc.y) / ry) ** 2)) * (0.72 + r() * 0.2), end = V(Math.cos(a) * reach, s.y + up, Math.sin(a) * reach), mid = s.clone().lerp(end, 0.5).add(V(0, -up * 0.12 + (r() - 0.5) * 0.3, 0)), L = [s, mid, end], lc = new THREE.CatmullRomCurve3(L)
      local.push(limb(L, tr * lerp(0.52, 0.3, f), tr * 0.09, near ? 8 : 5, near ? 9 : 4))
      const np = near ? 8 : 4
      for (let k = 0; k < np; k++) {
        const q = lc.getPointAt(0.34 + 0.66 * (k / (np - 1))), d = ball(r), c = q.clone().add(V(d.x * R * 0.36, Math.abs(d.y) * R * 0.24 - R * 0.02, d.z * R * 0.36)), pr = R * (0.19 + r() * 0.16)
        if (near) local.push(limb([q, q.clone().lerp(c, 0.5).add(V(0, 0.08, 0)), c], tr * 0.1, 0.008, 5, 3))
        puffs.push({ c, r: pr })
      }
    }
    // outer masses that close the crown between the limbs
    for (let i = 0; i < (near ? 26 : 14); i++) { const a = i * 2.39996 + 1, e = 1 - 2 * ((i + 0.5) / (near ? 26 : 14)) * 0.82, s = Math.sqrt(1 - e * e), q = 0.66 + r() * 0.2; puffs.push({ c: V(Math.cos(a) * s * R * q, cc.y + e * ry * q * lift, Math.sin(a) * s * R * q), r: R * (0.22 + r() * 0.14) }) }
    const sum = puffs.reduce((a, b) => a + b.r ** 2, 0), n = t.n * this.density, size = t.card / Math.sqrt(Math.max(0.4, this.density)) ** 0.7
    for (const p of puffs) for (let i = Math.round((n * p.r ** 2) / sum), pick = r(); i > 0; i--) {
      const d = ball(r); if (d.y < -0.35) d.y *= -0.6; d.normalize()
      const q = p.c.clone().addScaledVector(d, p.r * (0.45 + 0.6 * Math.sqrt(r()))); q.y -= r() * 0.12 * p.r
      const o = q.clone().sub(cc); o.x /= R; o.z /= R; o.y /= ry; const depth = clamp01(o.length())
      const k = LIT * lerp(0.42, 1, smooth(clamp01((depth - 0.3) / 0.6))) * lerp(0.66, 1.06, (d.y + 1) / 2) * (0.82 + r() * 0.34), h = t.hue[Math.floor(clamp01(pick * 0.6 + r() * 0.4) ** 1.7 * 0.999 * t.hue.length)]
      const dir = d.multiplyScalar(0.55).addScaledVector(o, 0.75).add(V(0, 0.22, 0)).normalize(), v = r() < 0.5 ? 0 : 0.5
      this.items.broad.push({ p: [base.x + q.x, base.y + q.y, base.z + q.z], r: aim(dir, r() * TAU), s: size * (0.75 + r() * 0.5), color: tint(h, k), uv: [v, 0] })
    }
    this.wood.push(merge(local).translate(...t.p))
  }

  /** Clipped evergreen: small-leaf cards over a dark core. `sy` stretches it into an egg or column. */
  boxwood(p: V3, r0: number, sy = 0.95, seed = 1, hue = GREEN.box, loose = 0.05) {
    const r = rng(seed * 77 + 5), n = Math.round(520 * (r0 / 0.42) ** 1.6 * sy * lerp(0.45, 1, this.density)), size = 0.19 * (r0 / 0.42) ** 0.25 / lerp(0.72, 1, this.density)
    const core = new THREE.IcosahedronGeometry(r0 * 0.86, 3); core.scale(1, sy, 1); this.cores.push(metricUV(core).translate(p[0], p[1] + r0 * sy * 0.92, p[2]))
    for (let i = 0; i < n; i++) {
      const d = ball(r); if (d.y < -0.62) continue
      const bump = 1 + loose * Math.sin(d.x * 5 + seed) * Math.cos(d.z * 6 + seed * 2) + (r() - 0.5) * 0.1, k = lerp(0.5, 1.05, clamp01((d.y + 0.6) / 1.3)) * (0.8 + r() * 0.4)
      this.items.small.push({ p: [p[0] + d.x * r0 * bump, p[1] + r0 * sy * (0.92 + d.y * bump), p[2] + d.z * r0 * bump], r: aim(d, r() * TAU), s: size * (0.8 + r() * 0.5), color: tint(hue[Math.floor(r() * hue.length)], k * LIT) })
    }
  }

  /** Mophead hydrangea: broad leaves and domed flower heads built from single florets. */
  hydrangea(p: V3, r0: number, bloom: string, seed: number, heads = 15) {
    const r = rng(seed * 91 + 3), n = Math.round(230 * lerp(0.5, 1, this.density)), sy = 0.85
    const core = new THREE.IcosahedronGeometry(r0 * 0.8, 2); core.scale(1, sy, 1); this.cores.push(metricUV(core).translate(p[0], p[1] + r0 * sy * 0.75, p[2]))
    for (let i = 0; i < n; i++) { const d = ball(r); if (d.y < -0.55) d.y = -d.y; const k = lerp(0.5, 1.05, clamp01((d.y + 0.5) / 1.3)) * (0.8 + r() * 0.35), q = 0.86 + r() * 0.2; this.items.broad.push({ p: [p[0] + d.x * r0 * q, p[1] + r0 * sy * (0.75 + d.y * q), p[2] + d.z * r0 * q], r: aim(d, r() * TAU), s: 0.3 * (0.8 + r() * 0.4), color: tint(GREEN.leafy[Math.floor(r() * 3)], k * LIT), uv: [r() < 0.5 ? 0 : 0.5, 0.5] }) }
    for (let i = 0; i < heads; i++) {
      const a = i * 2.4 + r(), e = Math.sqrt((i + 0.5) / heads), d = new THREE.Vector3(Math.cos(a) * e, Math.sqrt(1 - e * e * 0.92), Math.sin(a) * e).normalize(), c = new THREE.Vector3(p[0] + d.x * r0 * 1.04, p[1] + r0 * sy * (0.75 + d.y * 1.05), p[2] + d.z * r0 * 1.04), hr = 0.088 + r() * 0.035, m = Math.round(46 * lerp(0.5, 1, this.density))
      for (let j = 0; j < m; j++) { const z = 1 - (j + 0.5) / m * 1.7, b = j * 2.39996, s = Math.sqrt(1 - z * z), v = new THREE.Vector3(Math.cos(b) * s, z, Math.sin(b) * s); this.items.floret.push({ p: [c.x + v.x * hr, c.y + v.y * hr * 0.85, c.z + v.z * hr], r: aim(v.clone().add(ball(r).multiplyScalar(0.3)).normalize(), r() * TAU), s: 0.046 + r() * 0.012, color: tint(bloom, lerp(0.62, 1, (z + 0.7) / 1.7) * (0.88 + r() * 0.16)) }) }
    }
  }

  /** Cone-shaped evergreen (holly, arborvitae, distant spruce). */
  conifer(p: V3, h: number, r0: number, n: number, card: number, seed: number, hue = GREEN.fir) {
    const r = rng(seed * 53 + 11), m = Math.round(n * lerp(0.45, 1, this.density)), size = card / lerp(0.72, 1, this.density)
    const core = new THREE.ConeGeometry(r0 * 0.72, h * 0.9, 9, 4); this.cores.push(metricUV(core).translate(p[0], p[1] + h * 0.49, p[2]))
    for (let i = 0; i < m; i++) { const t = 1 - Math.sqrt(1 - r() * 0.985), a = r() * TAU, w = r0 * (1 - t) ** 0.8 * (0.86 + 0.14 * Math.sin(a * 3 + t * 9 + seed)) * Math.min(1, 0.7 + t * 5), d = new THREE.Vector3(Math.cos(a), 0.5, Math.sin(a)).normalize(), k = lerp(0.62, 1.05, t) * (0.72 + r() * 0.5); this.items.spray.push({ p: [p[0] + Math.cos(a) * w, p[1] + 0.06 + t * h, p[2] + Math.sin(a) * w], r: aim(d, r() * TAU), s: size * (0.8 + r() * 0.5) * lerp(1, 0.6, t), color: tint(hue[Math.floor(r() * hue.length)], k * LIT) }) }
  }

  /** Grass. `where` returns ground height, or null where nothing grows. */
  lawn(o: { x: [number, number]; z: [number, number]; n: number; seed: number; where: (x: number, z: number) => number | null; w?: number; h?: number; hue?: string[]; shade?: (x: number, z: number) => number }) {
    const r = rng(o.seed), hue = o.hue ?? ['#74903f', '#688538', '#7f9847', '#8f9650'], w = (o.w ?? 0.2) / Math.sqrt(Math.max(0.35, this.density))
    for (let i = Math.round(o.n * this.density); i > 0; i--) { const x = lerp(...o.x, r()), z = lerp(...o.z, r()), y = o.where(x, z); if (y === null) continue; const s = 0.75 + r() * 0.5; this.items.blade.push({ p: [x, y - 0.004, z], r: [0, r() * TAU, 0], s: [w * s, (o.h ?? 0.062) * (0.7 + r() * 0.6), w * s], color: tint(hue[Math.floor(r() ** 1.4 * hue.length)], (o.shade?.(x, z) ?? 1) * (0.84 + r() * 0.3)) }) }
  }

  /** Strappy clump (liriope, ornamental grass). */
  clump(p: V3, h: number, w: number, seed: number, hue = ['#5b7a36', '#6b8640', '#4e6c30']) { const r = rng(seed * 17 + 1); for (let i = 0; i < 9; i++) { const a = r() * TAU, d = Math.sqrt(r()) * w * 0.4; this.items.blade.push({ p: [p[0] + Math.cos(a) * d, p[1], p[2] + Math.sin(a) * d], r: [(r() - 0.5) * 0.5, a, (r() - 0.5) * 0.5], s: [w * 0.7, h * (0.75 + r() * 0.4), w * 0.7], color: tint(hue[Math.floor(r() * hue.length)], 0.8 + r() * 0.3) }) } }

  /** Loose leaves lying about. */
  fallen(n: number, seed: number, where: (r: () => number) => V3) { const r = rng(seed), hue = ['#b98a45', '#a8642f', '#8c5a33', '#c2a04e', '#93803f']; for (let i = Math.round(n * this.density); i > 0; i--) { const p = where(r); this.fall.push({ p, r: [(r() - 0.5) * 0.7, r() * TAU, (r() - 0.5) * 0.7], s: 0.07 + r() * 0.05, color: tint(hue[Math.floor(r() * hue.length)], 0.8 + r() * 0.3) }) } }
  private fall: FieldItem[] = []
  /** Grass too far away to matter live. Only the path tracer, which plants real blades, gets it. */
  private far: FieldItem[] = []
  meadow(o: { x: [number, number]; z: [number, number]; n: number; seed: number; where: (x: number, z: number) => number | null; size: number; h: number }) {
    const r = rng(o.seed), hue = ['#74903f', '#688538', '#7f9847', '#8f9650']
    for (let i = o.n; i > 0; i--) { const x = lerp(...o.x, r()), z = lerp(...o.z, r()), y = o.where(x, z); if (y !== null) { const s = 0.75 + r() * 0.5; this.far.push({ p: [x, y - 0.004, z], r: [0, r() * TAU, 0], s: [o.size * s, o.h * (0.7 + r() * 0.6), o.size * s], color: tint(hue[Math.floor(r() * hue.length)], LIT * (0.8 + r() * 0.3)) }) } }
  }

  /** Blades or sprigs somebody else has laid out */
  raw(k: Kind, l: FieldItem[]) { for (const i of l) this.items[k].push(i) }

  /** Build the instanced fields. Call once, last. */
  plant() {
    const { stage } = this, M = stage.mats
    const mat = (k: Kind, rough: number, env: number) => { const m = M.adopt(new THREE.MeshStandardMaterial({ map: leafTexture(k), alphaTest: 0.42, side: THREE.DoubleSide, roughness: rough, metalness: 0, envMapIntensity: env })); m.alphaToCoverage = true; m.name = 'leaf-' + k; return m }
    const put = (k: Kind, g: THREE.BufferGeometry, items: FieldItem[], rough: number, env: number, thr: number, cast = true) => { if (!items.length) return; const f = stage.field(g, mat(k, rough, env), items, { castShadow: cast }); soften(f, thr); f.name = 'foliage-' + k; if (k === 'broad' || k === 'small' || k === 'blade') f.userData.scatter = k }
    put('broad', cards(3, 5, 0.5), this.items.broad, 0.55, 0.75, 0.55)
    put('small', cards(2, 9, 1, 0.35), this.items.small, 0.5, 0.7, 0.2)
    put('spray', cards(2, 13, 1, 0.75), this.items.spray, 0.6, 0.7, 0.2)
    put('blade', blades(2), this.items.blade, 0.6, 0.85, 0.35, false)
    const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2); put('floret', flat, this.items.floret, 0.6, 0.9, 0.3)
    if (this.far.length) stage.group.userData.scatter = [{ kind: 'blade', items: this.far }]
    if (this.fall.length) { const l = leafShape(); stage.field(l, M.plain({ color: '#ffffff', rough: 0.7, side: THREE.DoubleSide }), this.fall, { castShadow: false }) }
    if (this.wood.length) stage.add(stage.mesh(merge(this.wood), M.surface('bark')))
    if (this.cores.length) stage.add(stage.mesh(merge(this.cores), M.plain({ color: '#1b2612', rough: 1, envMapIntensity: 0.4 })))
  }
}

/** A curled dry leaf, eight triangles. */
function leafShape(): THREE.BufferGeometry {
  const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.quadraticCurveTo(-0.1, 0.42, 0.5, 0); s.quadraticCurveTo(-0.1, -0.42, -0.5, 0)
  const g = new THREE.ShapeGeometry(s, 3); g.rotateX(-Math.PI / 2); const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, 0.12 + Math.abs(p.getZ(i)) * 0.5 - Math.abs(p.getX(i)) * 0.2); g.computeVertexNormals(); return g
}
