import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, plane, rng, softBox, tube, type V3 } from '../kit/geo'
import { doorSlab, windowUnit, type Opening } from '../kit/envelope'
import { foliage, fuse, stills, tree, weather, woods, WORLD_NOISE } from '../kit/garage'
import { lerp, seg, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import type { SceneDef } from '../engine/types'

/**
 * Side entrance of a vinyl-sided colonial with a concrete patio. The wall is the plane z = 0 facing +z, patio surface y = 0.
 * Dirt and its removal live in one shader per surface, driven by two wash fronts, so nothing can drift out of register.
 */
const WALL = { x0: -8.4, x1: 3.75, base: 0.58, top: 6.05 }, DOORX = -2.55, FLOOR = 0.54, PATIO = { x0: -5.92, x1: 4.75, z0: 0.95, z1: 6.9 }
const WIN: Opening[] = [[-0.35, 1.42, 0.62, 2.98], [1.95, 1.42, 2.92, 2.98], [-6.6, 1.42, -5.63, 2.98], [-0.35, 4.2, 0.62, 5.68], [1.95, 4.2, 2.92, 5.68]]
const DOOR: Opening = [DOORX - 0.46, FLOOR + 0.02, DOORX + 0.46, FLOOR + 2.07]
const VIEW = { pos: [4.05, 1.6, 5.35] as V3, look: [-1.65, 1.02, 0.35] as V3, fov: 47, exposure: 1.08, blur: 0.05 }
const SIDING: Record<string, string> = { white: '#efece2', blue: '#a9bccb', sage: '#b9c2ae', cream: '#eadfbd' }

export const powerwash: SceneDef = {
  id: 'powerwash',
  build({ mats: m, stage: s, style, density }) {
    const still = stills(s), wash = { uWall: { value: -20 }, uSlab: { value: -20 }, uDry: { value: 0 } }
    s.tween((p) => { wash.uWall.value = lerp(-9.2, 5.2, seg(p, 0.08, 0.5)); wash.uSlab.value = lerp(-1.4, 11.6, seg(p, 0.5, 0.9)); wash.uDry.value = seg(p, 0.86, 1) })
    const dirty = (mat: LitMaterial, glsl: string) => weather(m.copy(mat), glsl, PARS, wash)
    const barePaint = m.plain({ color: '#f3f1ea', rough: 0.4 }), bareBrick = m.surface('brick', { cA: '#96503d', cB: '#7a3b2d', cC: '#c4bbae' }), paint = dirty(barePaint, TRIM), vinyl = dirty(m.surface('vinyl', { color: SIDING[style ?? 'white'] ?? SIDING.white }), VINYL), brick = dirty(bareBrick, BRICK)
    const slabs = dirty(m.surface('concrete', { cA: '#bdb8ad', cB: '#aba69b', cC: '#938d82', k: [0.35, 0.15, 0, 0] }), SLAB)
    house(s, vinyl, paint, brick); steps(s, brick); still.flat(patio(s, slabs), 'y')
    s.group.traverse((o) => { const q = o as THREE.Mesh; if (q.material === vinyl) still.flat(q, 'z', 3584); if (q.material === brick) still.tinted(q, bareBrick, '#8b7a70'); if (q.material === paint) still.tinted(q, barePaint, '#f3f1ea') })
    yard(s, density); planting(s, density); moss(s, density); crew(s, wash)
    return {
      camera: [{ p: 0, ...VIEW }, { p: 1, ...VIEW }],
      lamps: () => [],
      sun: () => ({ dir: [0.72, 0.7, 0.36], day: 0.9, intensity: 12, cloud: 0.9 }),
      stills: { before: { p: 0, ...VIEW }, after: { p: 1, ...VIEW }, card: { p: 1, ...VIEW }, hero: { p: 1, ...VIEW } },
    }
  },
}

// ---- dirt. D = how dirty this point still is, wet = water film just behind the front ----------------------

const PARS = `${WORLD_NOISE}
uniform float uWall,uSlab,uDry;
vec2 front(float d){ return vec2(ss(-.12,.03,d), ss(-3.6,-.2,d)*(1.-ss(-.1,.06,d))); }`
const ON_WALL = 'vec2 f=front(W.x+.10*W.y-uWall+.16*(w2(W.xy,2.2,3,3)-.5)); float D=f.x, wet=f.y;'
const ON_SLAB = 'vec2 f=front(W.z+.18*W.x-uSlab+.16*(w2(W.xz,2.2,3,3)-.5)); float D=f.x, wet=f.y;'

const VINYL = /* glsl */ `${ON_WALL}
vec2 q=W.xy; float lap=fract((q.y-.6)/.1016), lf=min(.45,fwidth(q.y)/.1016); c*=1.-.50*ss(.80-lf,.93,lap)*(1.-lf*1.2); vec3 clean=c; float big=w2(q,.45,4,11), run=w2(vec2(q.x*3.2,q.y*.35),2.2,5,13), run2=w2(vec2(q.x*7.,q.y*.5),3.,4,17), fine=w2(q,30.,3,19);
float low=1.-ss(.55,2.6,q.y+.9*(big-.5)); float eave=ss(3.6,5.4,q.y); float algae=ss(.27,.70,.52*low+.56*run+.46*(big-.35)+.24*(run2-.5)+.12*eave);
// streaks that start under sills, and the splash band above the foundation
float sill=0.; for(int i=0;i<3;i++){ float x0=i==0?.135:(i==1?2.435:-6.115); float dx=abs(q.x-x0); float d=ss(.75,.35,dx)*step(q.y,1.36)*ss(.25,1.36,q.y); sill=max(sill,d*(.35+.9*ss(.4,.65,run2))); }
algae=clamp(max(algae,sill*.95),0.,1.); algae*=.70+.30*ss(1.,.15,lap); algae*=.80+.42*fine;
vec3 gr=mix(vec3(.215,.255,.070),vec3(.070,.105,.028),ss(.45,.95,algae+.3*(run2-.5))); vec3 film=c*mix(vec3(.80,.78,.66),vec3(.68,.67,.55),big); c=mix(film,gr,clamp(algae,0.,1.)*.93);
vec3 sp=worley(q/8.+.5,ivec2(300),23); c=mix(c,vec3(.05,.052,.04),(1.-ss(.08,.2,sp.x))*step(.80,sp.z)*ss(3.4,1.,q.y)*.6);
c*=1.-.28*ss(.10,.0,lap); c=mix(clean,c,D); c*=1.-.10*wet; R=mix(1.,1.35,D)*mix(1.,.55,wet);`
const TRIM = /* glsl */ `${ON_WALL}
vec3 clean=c; float n=w2(W.xy+W.zz,2.5,4,31), v=w2(vec2((W.x+W.z)*9.,W.y*.8),2.,4,33); float a=clamp(ss(.35,.8,.5*(1.-ss(.5,2.8,W.y))+.6*v+.25*(n-.4)),0.,1.); c=mix(c*vec3(.80,.79,.70),vec3(.16,.19,.075),a*.72); c=mix(clean,c,D); R=mix(1.,.6,wet);`
const BRICK = /* glsl */ `${ON_WALL}
vec3 clean=c*1.05; vec2 q=vec2(W.x+W.z*.7,W.y); float n=w2(q,1.4,5,41), v=w2(q,7.,4,43); float a=ss(.36,.72,.45*n+.5*v+.32*(1.-ss(.0,.5,W.y))-.02); c=mix(c*vec3(.62,.60,.55),vec3(.058,.072,.030),a*.88); c=mix(c,vec3(.50,.49,.45),ss(.62,.75,w2(q+9.,3.,4,47))*.35*(1.-a)); c=mix(clean,c,D); c*=1.-.32*wet; R=mix(1.,.5,wet);`
/** Black biofilm, darker in the shade and along joints, worn paler where people walk; clean concrete dries in patches. */
const SLAB = /* glsl */ `${ON_SLAB}
vec2 p=W.xz; vec3 clean=c*(.90+.20*w2(p,.6,4,51))*(.90+.20*w2(p,70.,2,81))*(.93+.14*w2(vec2(p.x*1.5,p.y*55.),2.,3,83)); c=clean; float n1=w2(p,.9,5,53), n2=w2(p,4.5,4,55), n3=w2(p,22.,3,57); vec2 cell=vec2(p.x-4.75,p.y-.95)/1.525; vec2 e=min(fract(cell),1.-fract(cell))*1.525; float jd=min(e.x,e.y); vec3 id=h3(ivec2(floor(cell)),7);
float shade=1.-ss(.9,3.4,p.y); float walk=1.-ss(.25,1.1,abs(p.x+2.35-.28*(p.y-1.8)+.5*(n1-.5)));
float g=clamp(.72+.85*(n1-.5)+.55*(n2-.5)+.30*(id.x-.5)+.30*shade-.34*walk+.32*ss(.22,.0,jd),0.,1.); vec3 black=mix(vec3(.105,.100,.080),vec3(.030,.032,.026),ss(.45,.9,g+.4*(n3-.5))); c=mix(c*vec3(.60,.57,.49),black,ss(.22,.78,g+.35*(n3-.5))*.92);
float gn=ss(.55,.85,.6*shade+.5*n1+.35*(n2-.5)+.35*ss(.12,.0,jd)-.3*walk); gn*=.35+.9*ss(.35,.65,n3*.6+n2*.4); c=mix(c,mix(vec3(.085,.115,.035),vec3(.045,.060,.022),n3),clamp(gn,0.,1.)*.62);
vec3 lf=worley(p/8.+.5,ivec2(26),61); c=mix(c,vec3(.055,.038,.022),(1.-ss(.10,.17,lf.x*(1.+.5*n2)))*step(.70,lf.z)*.6);
// damp patches left after the rinse
float damp=max(wet,(1.-.3*uDry)*ss(.49,.60,w2(p,.75,5,71)+.14*ss(.25,.0,jd)+.10*(1.-ss(1.,2.6,p.y))-.03*uDry)*(1.-D)); damp*=(1.-D); vec3 k=mix(clean,clean*vec3(.56,.545,.53),damp); c=mix(k,c,D); R=mix(mix(1.,.36,damp),1.15,D);`

// ---- house -------------------------------------------------------------------------------------------------

function house(s: Stage, vinyl: LitMaterial, paint: LitMaterial, brick: LitMaterial) {
  const m = s.mats, g = new THREE.Group(); s.add(g)
  const cut = [...WIN.map((o) => [o[0] - 0.05, o[1] - 0.025, o[2] + 0.05, o[3] + 0.05] as Opening), [DOOR[0] - 0.16, 0, DOOR[2] + 0.16, DOOR[3] + 0.3] as Opening]
  g.add(s.mesh(lapSiding(cut), vinyl))
  g.add(s.mesh(at(plane(WALL.x1 - WALL.x0, WALL.base, 'z'), (WALL.x0 + WALL.x1) / 2, WALL.base / 2, 0.012), brick), s.mesh(at(box(WALL.x1 - WALL.x0, 0.03, 0.05, { bevel: 0.004 }), (WALL.x0 + WALL.x1) / 2, WALL.base + 0.006, 0.012), paint))
  // gable-side return so the corner has depth and casts a shadow
  // the soffit is lit from below by the sunny patio, which the sky model takes for lawn
  g.add(s.mesh(box(0.02, WALL.top, 7, { bevel: 0 }), m.plain({ color: '#d9d6cc' }), [WALL.x1 - 0.03, WALL.top / 2, -3.52]), s.mesh(box(WALL.x1 - WALL.x0 + 0.5, 0.05, 0.62, { bevel: 0.004 }), m.plain({ color: '#efd9e4', rough: 0.5, emissive: '#c9c2bb', emissiveIntensity: 0.12 }), [(WALL.x0 + WALL.x1) / 2, WALL.top, 0.28]))
  const gut = extrude([[0, 0], [0.09, 0], [0.13, 0.05], [0.125, 0.085], [0.14, 0.12], [0.128, 0.12], [0, 0.12]], WALL.x1 - WALL.x0 + 0.5); gut.rotateY(-Math.PI / 2); g.add(s.mesh(at(gut, (WALL.x0 + WALL.x1) / 2, WALL.top - 0.01, 0.59), paint))
  const p: THREE.BufferGeometry[] = [], add = (b: THREE.BufferGeometry, x: number, y: number, z: number, rz = 0) => p.push(at(b, x, y, z, 0, 0, rz))
  add(box(0.13, WALL.top - WALL.base, 0.045, { bevel: 0.004 }), WALL.x1 - 0.045, (WALL.top + WALL.base) / 2, 0.022)
  const shut: THREE.BufferGeometry[] = []
  for (const o of WIN) {
    const [x0, y0, x1, y1] = o, w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    for (const x of [x0 - 0.045, x1 + 0.045]) add(box(0.095, h + 0.02, 0.045, { bevel: 0.004 }), x, cy, 0.022)
    add(box(w + 0.24, 0.12, 0.05, { bevel: 0.004 }), cx, y1 + 0.055, 0.025); add(box(w + 0.28, 0.025, 0.075, { bevel: 0.006 }), cx, y1 + 0.127, 0.036); add(box(w + 0.24, 0.05, 0.09, { bevel: 0.008 }), cx, y0 - 0.02, 0.04)
    const u = windowUnit(s, [x0, y0, x1, y1], { cols: 3, rows: 2, depth: 0.02 }); fuse(s, u); u.traverse((q) => { const k = q as THREE.Mesh; if (k.isMesh && (k.material as THREE.Material).userData.glass) k.material = m.glass({ tint: '#26323a', opacity: 0.5, rough: 0.03 }) }); g.add(u)
    g.add(s.mesh(plane(w, h), m.plain({ color: '#57534b', rough: 0.9 }), [cx, cy, -0.24])); const cloth = m.surface('linen', { color: '#c9c3b6' })
    for (const k of [-1, 1]) { const c = new THREE.PlaneGeometry(w * 0.27, h, 28, 1), q = c.attributes.position; for (let i = 0; i < q.count; i++) q.setZ(i, Math.sin(q.getX(i) * 95) * 0.018); c.computeVertexNormals(); g.add(s.mesh(metricUV(c, 'y'), cloth, [cx + k * w * 0.36, cy, -0.13])) }
    for (const k of [-1, 1]) shut.push(at(shutter(0.4, h + 0.05), cx + k * (w / 2 + 0.31), y0 - 0.02, 0.018))
  }
  // entry: pilasters, frieze and pediment, panelled door, lantern
  const [a, b, c, d] = DOOR, dx = (a + c) / 2
  for (const k of [-1, 1]) { const x = dx + k * 0.55; add(box(0.16, d - b, 0.07, { bevel: 0.005 }), x, (b + d) / 2, 0.035); add(box(0.2, 0.17, 0.1, { bevel: 0.006 }), x, b + 0.085, 0.045); add(box(0.2, 0.06, 0.1, { bevel: 0.01 }), x, d - 0.02, 0.045); for (let i = 0; i < 4; i++) add(box(0.014, d - b - 0.45, 0.01, { bevel: 0.004 }), x + (i - 1.5) * 0.03, (b + d) / 2 + 0.03, 0.074) }
  add(box(1.32, 0.2, 0.08, { bevel: 0.005 }), dx, d + 0.11, 0.04); add(box(1.46, 0.045, 0.17, { bevel: 0.012 }), dx, d + 0.225, 0.075)
  const ped = extrude([[-0.72, 0], [0.72, 0], [0, 0.36]], 0.08, { bevel: 0.004 }); p.push(at(ped, dx, d + 0.245, 0.04)); for (const k of [-1, 1]) add(box(0.84, 0.05, 0.17, { bevel: 0.01 }), dx + k * 0.37, d + 0.45, 0.075, -k * 0.464)
  add(box(0.92, 0.04, 0.2, { bevel: 0.006 }), dx, b - 0.02, 0.0)
  g.add(s.mesh(merge(p), paint), s.mesh(merge(shut), m.plain({ color: '#1f2b33', rough: 0.42 })))
  g.add(s.mesh(plane(1.3, 2.4, 'z'), m.plain({ color: '#1a1a1a', rough: 1 }), [dx, b + 1.05, -0.06]))
  g.add(s.mesh(doorSlab(c - a, d - b, 0.045), m.plain({ color: '#4f1618', rough: 0.28, clearcoat: 0.5 }), [a, b, -0.03]))
  const brass = m.surface('brushed', { color: '#c39a55', rough: 0.7 })
  g.add(s.mesh(merge([at(cyl(0.028, 0.028, 0.006, 24, 'z'), c - 0.075, b + 0.92, 0.0), at(new THREE.SphereGeometry(0.028, 24, 16), c - 0.075, b + 0.92, 0.045), at(cyl(0.01, 0.01, 0.045, 12, 'z'), c - 0.075, b + 0.92, 0.02), at(cyl(0.026, 0.026, 0.012, 24, 'z'), c - 0.075, b + 1.1, 0.0), at(box(0.8, 0.2, 0.005, { bevel: 0.002 }), dx, b + 0.12, -0.004)]), brass))
  lantern(s, g, [c + 0.34, FLOOR + 1.62, 0.02])
  // downspout, spigot and coiled hose
  g.add(s.mesh(merge([at(box(0.075, 4.9, 0.055, { bevel: 0.012 }), 3.5, 3.12, 0.062), at(box(0.075, 0.3, 0.055, { bevel: 0.012 }), 3.5, 0.55, 0.12, -0.5), at(box(0.075, 0.055, 0.45, { bevel: 0.012 }), 3.5, 0.32, 0.36, 0.25), ...[1.1, 3].map((y) => at(box(0.12, 0.03, 0.07, { bevel: 0.002 }), 3.5, y, 0.058))]), paint))
  const HX = -1.3, HY = 1.12, turns = 5, hose: V3[] = Array.from({ length: turns * 20 + 1 }, (_, i) => { const a = (i / 20) * 6.2831853, q = 0.155 + 0.012 * Math.sin(a * 0.37 + 1), k = i / (turns * 20); return [HX + Math.cos(a) * q * 0.92, HY + Math.sin(a) * q * 1.08 - 0.03, 0.06 + 0.075 * Math.abs(((k * 2.5) % 2) - 1)] }); hose.push([HX + 0.13, HY - 0.3, 0.12], [HX + 0.05, 0.62, 0.1], [HX - 0.02, 0.3, 0.12])
  g.add(s.mesh(tube(hose, 0.0095, { seg: turns * 34, radial: 8 }), m.plain({ color: '#2f5a3a', rough: 0.42 })), s.mesh(merge([at(cyl(0.105, 0.105, 0.13, 28, 'z', 0.01), HX, HY, 0.075), at(cyl(0.135, 0.135, 0.012, 32, 'z', 0.003), HX, HY + 0.02, 0.15), at(box(0.12, 0.26, 0.012, { bevel: 0.003 }), HX, HY + 0.02, 0.018)]), m.plain({ color: '#2b2e30', rough: 0.5 })))
  fuse(s, g)
}

/** Four inch clapboard courses as real overlapping faces, stopped at the openings, butt-jointed every 12 feet or so. */
function lapSiding(cut: Opening[]): THREE.BufferGeometry {
  const h = 0.1016, P: number[] = [], N: number[] = [], U: number[] = []
  const quad = (v: V3[], n: V3) => { for (const i of [0, 1, 2, 0, 2, 3]) { P.push(...v[i]); N.push(...n); U.push(v[i][0], v[i][1]) } }
  const rows = Math.ceil((WALL.top - WALL.base - 0.02) / h), L = Math.hypot(h, 0.012), nf: V3 = [0, 0.012 / L, h / L]
  for (let r = 0; r < rows; r++) {
    const y = WALL.base + 0.02 + r * h, zAt = (q: number) => 0.024 - (0.012 * (q - y)) / h, joint = WALL.x0 + ((r * 1.37) % 3.6)
    // one piece of a course between heights a..b, split at the staggered butt joints
    const piece = (x: number, end: number, a: number, b: number) => { while (x < end - 0.01) { const stop = Math.min(end, joint + Math.ceil((x - joint + 0.02) / 3.6) * 3.6), e = stop; quad([[x, a, zAt(a)], [e, a, zAt(a)], [e, b, zAt(b)], [x, b, zAt(b)]], nf); if (a === y) quad([[x, y, 0.008], [e, y, 0.008], [e, y, 0.024], [x, y, 0.024]], [0, -1, 0]); x = stop } }
    let x = WALL.x0
    for (const c of cut.filter((c) => c[3] > y && c[1] < y + h).sort((a, b) => a[0] - b[0])) { piece(x, c[0], y, y + h + 0.004); if (c[1] > y) piece(c[0], c[2], y, c[1]); if (c[3] < y + h) piece(c[0], c[2], c[3], y + h + 0.004); x = c[2] }
    piece(x, WALL.x1 - 0.1, y, y + h + 0.004)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); return g
}
/** Louvred shutter, origin at the bottom centre. */
function shutter(w: number, h: number): THREE.BufferGeometry {
  const p = [at(box(w, h, 0.012, { bevel: 0 }), 0, h / 2, 0.006)], st = 0.05
  for (const k of [-1, 1]) p.push(at(box(st, h, 0.03, { bevel: 0.003 }), (k * (w - st)) / 2, h / 2, 0.018)); for (const y of [0.035, h * 0.45, h - 0.035]) p.push(at(box(w - st, 0.07, 0.03, { bevel: 0.003 }), 0, y, 0.018))
  for (let y = 0.095; y < h - 0.08; y += 0.034) if (Math.abs(y - h * 0.45) > 0.045) p.push(at(box(w - 2 * st, 0.032, 0.006, { bevel: 0 }), 0, y, 0.02, 0.6))
  return merge(p)
}
function lantern(s: Stage, g: THREE.Group, at0: V3) {
  const k = s.mats.plain({ color: '#1b1c1d', rough: 0.45, metal: 0.4 }), o = new THREE.Group(); o.position.set(...at0); g.add(o)
  const bars = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => at(box(0.009, 0.24, 0.009, { bevel: 0.001 }), a * 0.055, -0.02, 0.13 + b * 0.055))
  o.add(s.mesh(merge([...bars, at(box(0.075, 0.2, 0.014, { bevel: 0.004 }), 0, 0.06, 0.007), pipe([[0, 0.1, 0.01], [0, 0.2, 0.05], [0, 0.2, 0.13], [0, 0.13, 0.13]], 0.007, 0.05, 8), at(lathe([[0, 0.06], [0.02, 0.055], [0.035, 0.03], [0.085, 0.0], [0.085, -0.008], [0, -0.008]], 4, 0.2), 0, 0.105, 0.13, 0, Math.PI / 4, 0), at(box(0.13, 0.012, 0.13, { bevel: 0.003 }), 0, -0.145, 0.13), at(cyl(0.012, 0.004, 0.03, 12), 0, -0.165, 0.13)]), k))
  o.add(s.mesh(box(0.108, 0.235, 0.108, { bevel: 0 }), s.mats.glass({ opacity: 0.2 }), [0, -0.02, 0.13]), s.mesh(cyl(0.014, 0.014, 0.09, 14), s.mats.plain({ color: '#efe7d6', rough: 0.5 }), [0, -0.09, 0.13]))
}

/** Three brick risers with rowlock nosings and an iron handrail. Every visible brick on a tread is its own piece. */
/** Lay the brick texture level on every upright face. */
function coursed(g: THREE.BufferGeometry) {
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv
  for (let i = 0; i < P.count; i++) if (Math.abs(N.getY(i)) < 0.5) U.setXY(i, Math.abs(N.getX(i)) > 0.5 ? P.getZ(i) : P.getX(i), P.getY(i))
  return g
}

function steps(s: Stage, brick: LitMaterial) {
  const g = new THREE.Group(), r = rng(31), W2 = 1.75, x0 = DOORX - W2 / 2, body: THREE.BufferGeometry[] = [], loose: THREE.BufferGeometry[] = []; s.add(g)
  const tiers = [{ y: 0.54, z: 1.05 }, { y: 0.36, z: 1.38 }, { y: 0.18, z: 1.71 }]
  tiers.forEach((t, i) => {
    const y0 = i < 2 ? tiers[i + 1].y - 0.057 : 0, y1 = t.y - 0.057; body.push(coursed(at(box(W2 - 0.03, y1 - y0, t.z - 0.03, { bevel: 0 }), DOORX, (y0 + y1) / 2, (t.z - 0.03) / 2)))
    const n = 25, bw = W2 / n; for (let k = 0; k < n; k++) loose.push(at(box(bw - 0.009, 0.06, 0.2, { bevel: 0.004, grain: 'z', uv: [r() * 1.6, 0.012 + Math.floor(r() * 20) * 0.0667] }), x0 + (k + 0.5) * bw, t.y - 0.03 + (r() - 0.5) * 0.002, t.z - 0.1 + (r() - 0.5) * 0.003))
    const back = i === 0 ? 0.03 : tiers[i - 1].z - 0.02; for (let z = t.z - 0.205, q = 0; z > back; z -= 0.1035, q++) for (let k = -1; k < 9; k++) { const a = Math.max(x0, x0 + (k + (q % 2) * 0.5) * 0.206), b = Math.min(x0 + W2, x0 + (k + 1 + (q % 2) * 0.5) * 0.206); if (b - a > 0.03) loose.push(at(box(b - a - 0.009, 0.056, 0.094, { bevel: 0.0035, uv: [r() * 1.6, 0.012 + Math.floor(r() * 20) * 0.0667] }), (a + b) / 2, t.y - 0.031, z - 0.05)) }
    body.push(at(box(W2 - 0.012, 0.045, t.z - 0.012, { bevel: 0 }), DOORX, t.y - 0.033, (t.z - 0.012) / 2))
  })
  g.add(s.mesh(merge(loose), brick), s.mesh(merge(body), brick))
  const x = x0 + 0.1, rail = [pipe([[x, 1.42, 0.06], [x, 1.42, 0.98], [x, 1.02, 1.72], [x, 0.93, 1.78]], 0.017, 0.12, 12)], post = (z: number, y0: number, y1: number, rr = 0.011) => rail.push(at(cyl(rr, rr, y1 - y0, 12), x, (y0 + y1) / 2, z))
  post(0.98, 0.54, 1.42, 0.015); post(1.62, 0.18, 1.06, 0.015); for (let z = 0.16; z < 0.95; z += 0.115) post(z, 0.62, 1.42, 0.0065); post(1.14, 0.45, 1.3, 0.0065); post(1.26, 0.4, 1.25, 0.0065); post(1.38, 0.35, 1.18, 0.0065); post(1.5, 0.3, 1.11, 0.0065)
  rail.push(at(box(0.014, 0.014, 0.92, { bevel: 0 }), x, 0.63, 0.52), at(box(0.014, 0.014, 0.76, { bevel: 0 }), x, 0.44, 1.3, 0.49))
  g.add(s.mesh(merge(rail), s.mats.plain({ color: '#17181a', rough: 0.4, metal: 0.4 })))
}

// ---- ground ------------------------------------------------------------------------------------------------

const JOINT = 1.525
/** Broom-finished slab with tooled joints: each panel is its own bevelled piece. */
function patio(s: Stage, mat: LitMaterial) {
  const p: THREE.BufferGeometry[] = []
  for (let x = PATIO.x1; x > PATIO.x0 + 0.1; x -= JOINT) for (let z = PATIO.z0; z < PATIO.z1; z += JOINT) p.push(at(box(JOINT - 0.009, 0.1, JOINT - 0.009, { bevel: 0.006, grain: 'x', uv: [x * 1.7, z * 0.9] }), x - JOINT / 2, -0.05, z + JOINT / 2))
  // apron under the steps, between the wall and the first joint
  p.push(at(box(-1.62 - PATIO.x0, 0.1, PATIO.z0 - 0.01, { bevel: 0.004 }), (PATIO.x0 - 1.62) / 2, -0.05, (PATIO.z0 - 0.01) / 2))
  s.add(s.mesh(plane(PATIO.x1 - PATIO.x0, PATIO.z1, 'y'), s.mats.plain({ color: '#2a2620', rough: 1 }), [(PATIO.x0 + PATIO.x1) / 2, -0.014, PATIO.z1 / 2]))
  return s.add(s.mesh(merge(p), mat))
}

/** Moss cushions and weeds in the joints; each clump leaves as the wash front reaches it. */
function moss(s: Stage, density: number) {
  const r = rng(17), items = [], tuft = [], at0 = (x: number, z: number): [number, number] => { const t = 0.5 + 0.4 * ((z + 0.18 * x + 1.4) / 13); return [t, t + 0.012] }
  const n = Math.round(2600 * density), g = new THREE.IcosahedronGeometry(1, 0), greens = ['#3d4d1f', '#4a5b26', '#2f3d18', '#566629']
  for (let i = 0; i < n; i++) {
    const along = r() < 0.55, k = Math.floor(r() * (along ? 9 : 5)), x = along ? PATIO.x1 - k * JOINT + (r() - 0.5) * 0.02 : lerp(-6, PATIO.x1, r()), z = along ? lerp(PATIO.z0, 7, r()) : PATIO.z0 + k * JOINT + (r() - 0.5) * 0.02
    if (Math.sin(x * 2.1 + k) * Math.sin(z * 2.7 + k * 3) < -0.25) continue
    const c = 0.006 + 0.014 * r() ** 2; items.push({ p: [x, 0.0, z] as V3, s: [c * 1.5, c * 0.75, c * 1.5] as V3, r: [0, r() * 6, 0] as V3, color: greens[Math.floor(r() * 4)], out: at0(x, z) })
    if (i % 26 === 0) for (let b = 0; b < 9; b++) tuft.push({ p: [x + (r() - 0.5) * 0.03, 0, z + (r() - 0.5) * 0.03] as V3, r: [(r() - 0.5) * 1.1, r() * 6.28, (r() - 0.5) * 1.1] as V3, s: 0.6 + r() * 0.9, color: ['#56702c', '#6b7f3a', '#465e23'][b % 3], out: at0(x, z) })
  }
  s.field(g, s.mats.plain({ color: '#ffffff', rough: 0.95 }), items, { to: [0, 0.02, 0.15] }); s.field(blade(0.075, 0.004), s.mats.plain({ color: '#ffffff', rough: 0.7, side: THREE.DoubleSide }), tuft, { to: [0, 0.05, 0.3] })
}
function blade(h: number, w: number): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, -w * 0.7, h * 0.55, h * 0.06, w * 0.7, h * 0.55, h * 0.06, 0, h, h * 0.24], 3)); g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]); g.computeVertexNormals(); return g }

function yard(s: Stage, density: number) {
  const m = s.mats, g = new THREE.Group(); s.add(g)
  g.add(s.mesh(plane(90, 90, 'y'), m.surface('grass'), [-12, -0.06, -4]))
  const r = rng(23), items = Array.from({ length: Math.round(9000 * density) }, () => ({ p: [PATIO.x0 - 0.01 - r() ** 1.7 * 9, -0.055, 6.5 - r() * 12] as V3, r: [(r() - 0.5) * 0.7, r() * 6.28, (r() - 0.5) * 0.7] as V3, s: 0.7 + r() * 0.9, color: ['#5f7f34', '#6f8f3e', '#4f6d2a', '#8b9a52'][Math.floor(r() * 4)] }))
  s.field(blade(0.08, 0.0042), m.plain({ color: '#ffffff', rough: 0.7, side: THREE.DoubleSide }), items, { castShadow: false }, g)
  // cedar board fence closing the side yard, shrubs in front of it, neighbours' trees behind
  const f: THREE.BufferGeometry[] = []; for (let i = 0; i < 124; i++) f.push(at(box(0.018, 1.78, 0.138, { bevel: 0, grain: 'y', uv: [r() * 2, r()] }), -15, 0.85 + (r() - 0.5) * 0.012, -9 + i * 0.146)); for (let i = 0; i < 9; i++) f.push(at(box(0.1, 1.98, 0.1, { bevel: 0.006, grain: 'y' }), -14.94, 0.96, -9 + i * 2.25)); f.push(at(box(0.09, 0.035, 18.1, { bevel: 0.004 }), -14.99, 1.76, 0.02))
  g.add(s.mesh(merge(f), m.surface('cedar', { cA: '#a08a74', cB: '#857059', cC: '#58483a' })))
  foliage(s, [[-13.9, -2.2, 0.95], [-13.7, -0.4, 0.8], [-14, 1.3, 1.05], [-13.8, 3.2, 0.85], [-13.9, 5, 0.95]].map(([x, z, k]) => ({ c: [x, k * 0.75, z] as V3, r: [k * 0.85, k * 0.95, k] as V3, n: 95 })), 0.2, ['#4d6b2c', '#5d7d33', '#3f5a24', '#6a8a3e'], { density, parent: g, seed: 15, twigs: true, core: '#1d2a12' })
  for (const [x, z, h, c, sd] of [[-19, -3.5, 9.5, 3.6, 3], [-21, 3.4, 10.5, 4, 7], [-26, -9, 12, 4.8, 12], [-18.4, 9, 8.6, 3.4, 15]] as const) g.add(tree(s, [x, -0.1, z], h, c, sd, 1.3 * density, undefined, 0.6))
  const wr = rng(6); woods(s, Array.from({ length: 8 }, (_, i) => ({ c: [-42 - wr() * 4, 3.4 + wr() * 2, -30 + i * 6] as V3, r: [3.4, 5.4 + wr() * 3, 4.4] as V3 })), { density: density * 0.8, parent: g })
  g.add(tree(s, [6.3, -0.1, 4.4], 7.6, 2, 27, 0.8 * density, undefined, 0.42))
  fuse(s, g)
}

function planting(s: Stage, density: number) {
  const m = s.mats, g = new THREE.Group(), r = rng(41); s.add(g)
  const bx = [-1.6, 3.6]; g.add(s.mesh(box(bx[1] - bx[0], 0.1, 0.9, { bevel: 0.03, grain: 'x' }), m.surface('mulchBed'), [(bx[0] + bx[1]) / 2, -0.005, 0.47]))
  s.field(box(0.05, 0.007, 0.016, { bevel: 0 }), m.surface('mulchBed', { scale: 2 }), Array.from({ length: Math.round(900 * density) }, () => ({ p: [lerp(bx[0] + 0.02, bx[1] - 0.02, r()), 0.05, 0.06 + r() * 0.83] as V3, r: [(r() - 0.5) * 0.7, r() * 6.28, (r() - 0.5) * 0.7] as V3, s: 0.6 + r() * 0.9 })), { castShadow: false, uvJitter: [1, 1] }, g)
  const box1 = ['#3f5a26', '#4d6b2c', '#5a7a34', '#35501f']
  foliage(s, [{ c: [-1.12, 0.34, 0.5], r: [0.37, 0.36, 0.35] }, { c: [1.28, 0.33, 0.48], r: [0.36, 0.35, 0.34] }, { c: [3.1, 0.36, 0.5], r: [0.38, 0.38, 0.36] }], 0.12, box1, { density: density * 1.15, parent: g, seed: 3, twigs: true, core: '#1a2610' })
  const hy: V3[] = [[0.12, 0.38, 0.48], [2.2, 0.38, 0.5]]
  foliage(s, hy.map((c) => ({ c, r: [0.46, 0.38, 0.36] as V3, n: 560 })), 0.085, ['#55753a', '#668746', '#47642e'], { density, parent: g, seed: 5, narrow: 0.36, droop: 0.4, core: '#1f2e14' })
  const heads: V3[] = []; for (const c of hy) for (let i = 0; i < 11; i++) { const a = r() * 6.283, y = 0.25 + 0.7 * r(), q = Math.sqrt(1 - y * y); heads.push([c[0] + Math.cos(a) * q * 0.43, c[1] + y * 0.36, c[2] + Math.abs(Math.sin(a)) * q * 0.36]) }
  foliage(s, heads.map((c) => ({ c, r: [0.075, 0.062, 0.075] as V3, n: 5200 })), 0.02, ['#d5dcee', '#c2cde9', '#e9ecf4', '#b3c0e2'], { density, parent: g, seed: 9, narrow: 0.48 })
  // liriope edging
  const tufts = []; for (let i = 0; i < 15; i++) { const cx = -1.45 + i * 0.35, cz = 0.79 + (r() - 0.5) * 0.05; for (let b = 0; b < 34 * density; b++) tufts.push({ p: [cx + (r() - 0.5) * 0.07, 0.04, cz + (r() - 0.5) * 0.06] as V3, r: [(r() - 0.5) * 1.7, r() * 6.28, (r() - 0.5) * 1.7] as V3, s: 0.7 + r() * 0.6, color: ['#4d6e33', '#5f8040', '#79954f'][b % 3] }) }
  s.field(blade(0.26, 0.004), m.plain({ color: '#ffffff', rough: 0.55, side: THREE.DoubleSide }), tufts, {}, g)
  // potted boxwood on the landing
  const x = DOORX + 0.66, pot = lathe([[0, 0], [0.105, 0], [0.12, 0.02], [0.15, 0.25], [0.168, 0.255], [0.168, 0.3], [0.15, 0.3], [0.145, 0.27], [0, 0.27]], 44)
  g.add(s.mesh(pot, m.surface('plaster', { color: '#a9603f' }), [x, FLOOR, 0.72])); foliage(s, [{ c: [x, FLOOR + 0.46, 0.72], r: [0.2, 0.2, 0.2] }], 0.09, box1, { density: density * 1.7, parent: g, seed: 12, twigs: true, core: '#1a2610' })
}

// ---- crew ---------------------------------------------------------------------------------------------------

type Wash = { uWall: { value: number }; uSlab: { value: number } }
function crew(s: Stage, w: Wash) {
  const m = s.mats, k = m.plain({ color: '#1c1d1f', rough: 0.5 }), al = m.surface('brushed', { color: '#c4c8ca' }), y = m.plain({ color: '#d8a11c', rough: 0.4 })
  // machine parked on the lawn at the far edge
  const mc = new THREE.Group(); mc.position.set(-6.7, -0.05, 2.75); mc.rotation.y = 0.9
  mc.add(s.mesh(merge([pipe([[-0.24, 0.16, 0.3], [-0.24, 0.16, -0.3], [-0.24, 0.95, -0.42], [0.24, 0.95, -0.42], [0.24, 0.16, -0.3], [0.24, 0.16, 0.3]], 0.016, 0.06, 10), at(box(0.46, 0.02, 0.56, { bevel: 0.004 }), 0, 0.17, 0), at(cyl(0.13, 0.13, 0.07, 28, 'x', 0.02), 0.3, 0.13, -0.22), at(cyl(0.13, 0.13, 0.07, 28, 'x', 0.02), -0.3, 0.13, -0.22), at(softBox(0.2, 0.13, 0.16, 0.02), 0, 0.26, 0.2)]), k), s.mesh(merge([at(softBox(0.36, 0.22, 0.32, 0.05), 0, 0.33, -0.06), at(softBox(0.24, 0.12, 0.26, 0.04), 0, 0.5, -0.06)]), y), s.mesh(merge([at(cyl(0.07, 0.07, 0.06, 24, 'z', 0.01), 0, 0.33, 0.12), at(cyl(0.025, 0.025, 0.05, 16), 0.08, 0.58, -0.02)]), al)); fuse(s, mc)
  s.add(mc, { in: [0.03, 0.07], out: [0.92, 0.96], from: [0, 0.4, 0], to: [0, 0.4, 0] })
  // extension wand with a flat fan of water for the siding, rotary surface cleaner for the slab. Wand: nozzle at the origin, grip along +z
  const wand = new THREE.Group(), LEN = 2.1, water = m.plain({ color: '#ffffff', rough: 0.3, opacity: 0.3, side: THREE.DoubleSide })
  wand.add(s.mesh(merge([at(cyl(0.011, 0.011, LEN, 12, 'z'), 0, 0, LEN / 2), at(cyl(0.02, 0.02, 0.34, 14, 'z', 0.004), 0, 0, LEN - 0.45), at(cyl(0.02, 0.02, 0.2, 14, 'z', 0.004), 0, 0, LEN), at(softBox(0.036, 0.17, 0.055, 0.012), 0, -0.08, LEN + 0.02, 0.3), at(cyl(0.015, 0.015, 0.06, 12, 'z'), 0, 0, -0.02)]), k)); s.add(wand)
  const fan = s.mesh(extrude([[0, 0], [0.3, -0.5], [0.24, -0.54], [-0.24, -0.54], [-0.3, -0.5]], 0.03).rotateX(Math.PI / 2), water); fan.castShadow = false; s.add(fan)
  const hose = s.mesh(tube([[0, -0.1, 0.03], [-0.02, -0.5, 0.16], [-0.1, -0.93, 0.24], [-0.4, -0.99, 0.42], [-1, -0.99, 0.3], [-1.7, -0.99, 0.75], [-2.6, -0.99, 0.55]], 0.008), k); s.add(hose)
  const disc = new THREE.Group(); disc.add(s.mesh(merge([at(cyl(0.24, 0.255, 0.07, 48, 'y', 0.02), 0, 0.055, 0), at(cyl(0.05, 0.05, 0.05, 24, 'y', 0.008), 0, 0.11, 0)]), y), s.mesh(merge([pipe([[0, 0.12, 0], [0, 0.3, 0.16], [0, 0.95, 0.72]], 0.013, 0.1, 10), at(cyl(0.014, 0.014, 0.42, 12, 'x'), 0, 0.95, 0.72), tube([[0, 0.95, 0.72], [0.12, 0.4, 0.95], [0.35, 0.012, 1.3], [0.9, 0.012, 1.2], [1.3, 0.012, 0.7]], 0.009)]), k)); fuse(s, disc); s.add(disc)
  s.tween((p) => {
    // the grip stays at hand height while the nozzle sweeps up and down
    const a = 1.95 + 0.95 * Math.sin(p * 150), x0 = Math.min(w.uWall.value - 0.1 * a - 0.2, WALL.x1 - 0.2), dy = 1 - a; wand.visible = fan.visible = hose.visible = p > 0.085 && p < 0.495
    wand.position.set(x0, a, 0.52); wand.rotation.set(-Math.asin(dy / LEN), 0, 0); fan.position.copy(wand.position); hose.position.set(x0, 1, 0.52 + Math.sqrt(LEN * LEN - dy * dy))
    disc.visible = p > 0.505 && p < 0.86; const x = -0.4 + 2.9 * Math.sin(p * 85); disc.position.set(x, 0, Math.max(1.95, w.uSlab.value - 0.18 * x - 0.12)); disc.rotation.y = 0.5 * Math.cos(p * 85)
  })
}
