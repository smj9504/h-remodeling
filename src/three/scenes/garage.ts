import * as THREE from 'three'
import { at, box, cyl, merge, plane, rng, softBox, type V3 } from '../kit/geo'
import { ceilingSkin, panel, sheathing, skin, wallFrame, type Opening, type Room6 } from '../kit/envelope'
import * as job from '../kit/jobsite'
import { bicycle, floorGrinder, floorRoller, foliage, fuse, ledWrap, mirror, neighbor, sectionalDoor, skylit, slatWall, steelCabinet, stills, tools, tote, tree, weather, woods, WORLD_NOISE } from '../kit/garage'
import { lerp, seg, type Stage } from '../engine/stage'
import type { LitMaterial, SurfaceOptions } from '../engine/materials'
import type { CamKey } from '../engine/camera-path'
import type { SceneDef } from '../engine/types'

/** Two-car garage, door open on the south side. The camera stands in the back corner and never moves. */
const R: Room6 = [-3.05, 0, -3.35, 3.05, 2.75, 3.35], DOOR: Opening = [0.61, 0, 5.49, 2.13], W = 6.1, D = 6.7
const VIEW = { pos: [2.5, 1.38, -2.95] as V3, look: [-1.25, 0.56, 1.35] as V3, fov: 47, exposure: 1.95, blur: 0.08 }

/** One poured-concrete texture, tinted per use: every further set of maps costs about 80 MB of GPU memory at full size. */
const poured = (s: Stage, color: string, scale = 1) => s.mats.surface('concrete', { cA: '#c9c6bf', cB: '#b6b2aa', cC: '#9d988e', k: [0.35, 0, 0, 0], color, scale })

const FLAKE: Record<string, SurfaceOptions> = {
  grey: { cA: '#85888a', cB: '#383b3e', cC: '#e0ded8' },
  tan: { cA: '#a08d74', cB: '#4c3d2f', cC: '#e6dccb' },
  charcoal: { cA: '#3a3d41', cB: '#141618', cC: '#777c81' },
}

export const garage: SceneDef = {
  id: 'garage',
  room: R,
  build({ mats: m, stage: s, style, density }) {
    const still = stills(s)
    const paint = m.surface('drywall', { color: '#dedbd3' }), white = m.plain({ color: '#f1f0ec', rough: 0.4 })
    s.add(ceilingSkin(s, R, m.surface('drywall', { color: '#f0eee9' })))
    for (const side of ['n', 's', 'e', 'w'] as const) {
      const f = wallFrame(s, R, side), ops = side === 's' ? [DOOR] : []
      sheathing(s, f, m.plain({ color: '#b08f5c', rough: 0.8 }), ops); f.g.add(skin(s, panel(f.w, f.h, ops), paint))
      // Exposed foundation curb: a painted 6 inch strip of concrete, standard in attached garages
      const curb = (a: number, b: number) => f.g.add(s.mesh(box(b - a, 0.15, 0.03, { bevel: 0.004 }), poured(s, '#cfccc5'), [(a + b) / 2, 0.075, 0.013]))
      if (side === 's') { curb(0, DOOR[0] - 0.02); curb(DOOR[2] + 0.02, W); f.g.add(s.mesh(doorLining(), white)) } else curb(0, f.w)
      if (side === 'w') { const g = new THREE.Group(); f.g.add(g); westWall(s, g); fuse(s, g) }
    }
    const door = s.add(sectionalDoor(s, 4.88, 2.13, R[5], R[4])); fuse(s, door)
    for (const [x, z] of [[-1.55, -0.1], [1.5, -0.1], [-1.55, -2.3], [1.5, -2.3]]) { const l = ledWrap(s, 1.22, 7); l.position.set(x, R[4], z); s.add(l) }
    still.flat(floors(s, style), 'y')
    still.flat(outside(s, density), 'y', 2048)
    litter(s)
    crew(s)

    const camera: CamKey[] = [{ p: 0, ...VIEW }, { p: 1, ...VIEW }]
    return {
      camera,
      lamps: () => [
        { pos: [-1.55, 2.66, -0.1], target: [-1.75, 0, -0.1], intensity: 9, angle: 1.25, shadow: true, color: '#fff1de' },
        { pos: [-1.55, 2.66, -2.3], target: [-1.75, 0, -2.0], intensity: 8, angle: 1.25, shadow: true, color: '#fff1de' },
        { pos: [1.5, 2.66, -0.1], target: [1.3, 0, 0], intensity: 8, angle: 1.25, color: '#fff1de' },
        { pos: [1.5, 2.66, -2.3], target: [1.3, 0, -2], intensity: 7, angle: 1.25, color: '#fff1de' },
      ],
      sun: () => ({ dir: [0.3, 0.83, 0.44], day: 0.9, intensity: 14, cloud: 0.4 }),
      gi: [{ id: 'before', p: 0 }, { id: 'after', p: 1 }],
      envSwitch: 0.6,
      stills: { before: { p: 0, ...VIEW }, after: { p: 1, ...VIEW }, card: { p: 1, ...VIEW }, hero: { p: 1, ...VIEW } },
    }
  },
}

/** White jamb and head trim around the big opening, in south-wall coordinates. */
function doorLining() {
  const [x0, , x1, y1] = DOOR, p = [at(box(0.02, y1, 0.16, { bevel: 0.002 }), x0 + 0.01, y1 / 2, -0.07), at(box(0.02, y1, 0.16, { bevel: 0.002 }), x1 - 0.01, y1 / 2, -0.07), at(box(x1 - x0, 0.02, 0.16, { bevel: 0.002 }), (x0 + x1) / 2, y1 - 0.01, -0.07)]
  for (const x of [x0 - 0.045, x1 + 0.045]) p.push(at(box(0.09, y1 + 0.09, 0.02, { bevel: 0.003 }), x, (y1 + 0.09) / 2, 0.01))
  p.push(at(box(x1 - x0, 0.09, 0.02, { bevel: 0.003 }), (x0 + x1) / 2, y1 + 0.045, 0.01))
  return merge(p)
}

// ---- storage wall. Wall x runs from the garage door (0) to the back of the garage (6.7) ----------------

function westWall(s: Stage, g: THREE.Group) {
  const m = s.mats, grey = '#4a4f55', put = (o: THREE.Object3D, p: V3, r: V3 = [0, 0, 0]) => { o.position.set(...p); o.rotation.set(...r); g.add(o); return o }
  // bikes on horizontal wall cradles, near the daylight
  const cradle = (x: number, y: number) => put(s.mesh(merge([at(box(0.05, 0.16, 0.02, { bevel: 0.003 }), 0, 0, 0.012), at(box(0.04, 0.03, 0.3, { bevel: 0.006 }), 0, 0, 0.15), at(box(0.04, 0.06, 0.02, { bevel: 0.005 }), 0, 0.02, 0.3)]), m.plain({ color: '#1f2123', rough: 0.5 })), [x, y, 0.02])
  put(bicycle(s, '#7f1f1c'), [1.35, 1.32, 0.3], [0, Math.PI, 0]); cradle(1.1, 2.0); cradle(1.62, 1.99)
  put(bicycle(s, '#2f5d73'), [1.35, 0.24, 0.3], [0, Math.PI, 0]); cradle(1.1, 0.92); cradle(1.62, 0.91)
  const X0 = 2.62, H0 = 0.94
  put(slatWall(s, 3.45, 1.45, '#cfd0cd'), [X0, H0, 0.002])
  const hang = (o: THREE.Object3D, x: number, y: number, rz = 0) => { put(o, [x, y, 0.036], [0, 0, rz]); put(s.mesh(merge([at(cyl(0.004, 0.004, 0.06, 8, 'z'), 0, 0.012, 0.03), at(box(0.026, 0.07, 0.006, { bevel: 0.001 }), 0, 0.01, 0)]), dark), [x, y + 0.004, 0.022]) }
  const dark = m.plain({ color: '#26282b', rough: 0.5 })
  hang(tools.shovel(s), 2.72, 2.2); hang(tools.rake(s), 2.93, 2.2)
  // shelf with bins and cans, task light under it
  const ys = 1.93
  put(s.mesh(merge([at(box(2.5, 0.022, 0.32, { bevel: 0.003 }), 0, 0, 0.18), at(box(2.5, 0.05, 0.01, { bevel: 0.002 }), 0, 0.012, 0.335), ...[-1.15, -0.38, 0.38, 1.15].map((x) => at(box(0.02, 0.16, 0.26, { bevel: 0.004 }), x, -0.085, 0.15))]), dark), [4.6, ys, 0.02])
  const led = put(s.mesh(box(2.3, 0.012, 0.02, { bevel: 0.002 }), m.plain({ color: '#fff', emissive: '#ffedd6', emissiveIntensity: 16 })), [4.6, ys - 0.02, 0.32]) as THREE.Mesh; led.castShadow = false
  put(tote(s, 0.52, 0.27, 0.32, '#6d7276', '#383b3e'), [3.68, ys + 0.012, 0.19]); put(tote(s, 0.52, 0.27, 0.32, '#6d7276', '#383b3e'), [4.27, ys + 0.012, 0.19], [0, 0.03, 0])
  put(tote(s, 0.4, 0.2, 0.3, '#c9ccc9', '#3f6b8c'), [4.82, ys + 0.012, 0.18]); put(tote(s, 0.4, 0.2, 0.3, '#c9ccc9', '#3f6b8c'), [5.3, ys + 0.012, 0.18], [0, -0.04, 0])
  for (const [i, c] of ['#d9d5ca', '#8c8f92', '#b9bcbe'].entries()) put(paintCan(s, c), [5.6 + i * 0.001, ys + 0.012 + (i > 1 ? 0.19 : 0), 0.12 + (i % 2) * 0.17])
  // hand tools
  const yt = 1.72
  hang(tools.saw(s), 3.3, yt); hang(tools.saw(s), 3.52, yt + 0.02); hang(tools.hammer(s), 3.76, yt); hang(tools.hammer(s), 3.94, yt - 0.01)
  for (let i = 0; i < 7; i++) hang(tools.wrench(s, 0.13 + i * 0.022), 4.09 + i * 0.055, yt)
  for (const [i, c] of ['#c23b22', '#c23b22', '#e0a21a', '#1f5fbf', '#1f5fbf'].entries()) hang(tools.driver(s, c), 4.55 + i * 0.05, yt)
  hang(tools.pliers(s), 4.86, yt - 0.03); hang(tools.pliers(s, '#c23b22'), 4.96, yt - 0.03); hang(tools.pliers(s, '#2a2c2f'), 5.06, yt - 0.03)
  hang(tools.level(s), 5.2, yt); hang(tools.coil(s, '#d8622a'), 5.42, yt); hang(tools.coil(s, '#2a2c2f', 0.11), 5.74, yt)
  // cabinets clear the floor so the coating runs underneath
  put(steelCabinet(s, 0.76, 0.66, 0.56, 'drawers', grey), [3.42, 0.2, 0]); put(steelCabinet(s, 0.8, 0.66, 0.56, 'doors', grey), [4.21, 0.2, 0]); put(steelCabinet(s, 0.76, 0.66, 0.56, 'drawers', grey), [5.0, 0.2, 0]); put(steelCabinet(s, 0.68, 0.66, 0.56, 'doors', grey), [5.73, 0.2, 0])
  const top = 0.9055
  put(s.mesh(merge(Array.from({ length: 14 }, (_, i) => at(box(3.06, 0.045, 0.0437, { bevel: 0.0012, uv: [i * 0.71, i * 0.13] }), 0, 0, 0.022 + i * 0.0443))), m.surface('oakWhite', { rough: 0.8 })), [4.555, 0.883, 0])
  put(toolbox(s), [3.42, top, 0.3], [0, 0.12, 0]); put(vise(s), [4.42, top, 0.45]); put(job.drill(s), [4.02, top, 0.36], [0, 0.7, 0])
  for (let i = 0; i < 4; i++) put(jar(s, i), [4.78 + i * 0.105, top, 0.1 + (i % 2) * 0.03])
  put(paintCan(s, '#e4dfd2'), [5.62, top, 0.2]); put(s.mesh(box(0.36, 0.03, 0.24, { bevel: 0.002 }), m.surface('pine')), [5.15, top + 0.015, 0.36], [0, 0.35, 0])
}

const paintCan = (s: Stage, c: string) => { const g = new THREE.Group(); g.add(s.mesh(cyl(0.083, 0.083, 0.178, 32), s.mats.plain({ color: c, rough: 0.45 }), [0, 0.092, 0]), s.mesh(merge([at(cyl(0.086, 0.086, 0.008, 32, 'y', 0.002), 0, 0.184, 0), at(cyl(0.086, 0.086, 0.008, 32, 'y', 0.002), 0, 0.004, 0), at(cyl(0.066, 0.066, 0.004, 32), 0, 0.189, 0)]), s.mats.surface('galvanized'))); return g }
const jar = (s: Stage, i: number) => { const g = new THREE.Group(); g.add(s.mesh(cyl(0.036, 0.036, 0.09, 24, 'y', 0.006), s.mats.glass({ opacity: 0.25 }), [0, 0.046, 0]), s.mesh(cyl(0.032, 0.032, 0.05 + 0.01 * (i % 3), 20), s.mats.plain({ color: ['#b9a26a', '#8f9396', '#c9c4b8', '#7d6a4b'][i % 4], rough: 0.6, metal: 0.4 }), [0, 0.034, 0]), s.mesh(cyl(0.037, 0.037, 0.016, 24, 'y', 0.002), s.mats.surface('galvanized'), [0, 0.098, 0])); return g }
/** Three-drawer hip-roof steel tool chest. */
function toolbox(s: Stage) {
  const g = new THREE.Group(), red = s.mats.plain({ color: '#8f1d18', rough: 0.3, clearcoat: 0.5 }), al = s.mats.surface('brushed', { color: '#d5d8da' }), p = [at(box(0.52, 0.27, 0.22, { bevel: 0.006 }), 0, 0.135, 0), at(softBox(0.52, 0.1, 0.22, 0.03, 3), 0, 0.29, 0)]
  for (let i = 0; i < 3; i++) p.push(at(box(0.48, 0.074, 0.012, { bevel: 0.003 }), 0, 0.05 + i * 0.082, 0.112))
  g.add(s.mesh(merge(p), red), s.mesh(merge([...[0, 1, 2].map((i) => at(box(0.42, 0.012, 0.014, { bevel: 0.003 }), 0, 0.078 + i * 0.082, 0.12)), at(cyl(0.008, 0.008, 0.22, 12, 'x'), 0, 0.37, 0), ...[-0.1, 0.1].map((x) => at(box(0.012, 0.04, 0.012), x, 0.352, 0))]), al)); return g
}
function vise(s: Stage) {
  const g = new THREE.Group(), body = s.mats.plain({ color: '#3b5566', rough: 0.45, metal: 0.3 })
  g.add(s.mesh(merge([at(cyl(0.06, 0.075, 0.05, 24), 0, 0.025, 0), at(softBox(0.1, 0.075, 0.16, 0.015, 3), 0, 0.09, -0.02), at(box(0.13, 0.05, 0.03, { bevel: 0.004 }), 0, 0.145, 0.03), at(softBox(0.1, 0.09, 0.05, 0.012, 3), 0, 0.1, 0.105), at(box(0.13, 0.05, 0.03, { bevel: 0.004 }), 0, 0.145, 0.085)]), body))
  g.add(s.mesh(merge([at(cyl(0.012, 0.012, 0.12, 12, 'z'), 0, 0.085, 0.17), at(cyl(0.006, 0.006, 0.18, 10), 0.01, 0.085, 0.215, 0, 0, 0.5)]), s.mats.surface('brushed'))); return g
}

// ---- the floor: old slab, ground slab, tinted base coat, broadcast flake, clear coat --------------------

function floors(s: Stage, style?: string) {
  const m = s.mats, flake = FLAKE[style ?? 'grey'] ?? FLAKE.grey, geo = () => plane(W + 0.02, D + 0.16, 'y'), layers: THREE.Mesh[] = []
  const layer = (mat: LitMaterial, y: number, t?: [number, number]) => {
    const f = s.mesh(geo(), m.copy(mat), [0, y, 0.07]); f.castShadow = false
    if (t) s.wipe(f, { dir: [0.18, 0, 0.984], range: [-3.8, 3.95], in: t, rough: 0.05, scale: 1.4 }); else s.add(f)
    layers.push(f); return f
  }
  const old = layer(m.surface('concrete', { cA: '#8d8579', cB: '#6b6358', cC: '#453d34', k: [0.8, 0, 0, 0] }), 0)
  weather(old.material as LitMaterial, OLD_SLAB, WORLD_NOISE)
  layer(poured(s, '#d9d7d4', 1.3), 0.0005, [0.1, 0.36])
  const base = layer(m.plain({ color: flake.cA as string, rough: 0.13 }), 0.001, [0.42, 0.56])
  layer(m.surface('epoxyFlake', { ...flake, rough: 6 }), 0.0015, [0.56, 0.74])
  const top = layer(m.surface('epoxyFlake', { ...flake, normal: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }), 0.002, [0.78, 0.95])
  mirror(s, [top, base], 0.002)
  // a layer stays only until the next one covers it
  s.tween((p) => layers.forEach((f, i) => { if (p > [0.37, 0.57, 0.75, 0.96, 2][i]) f.visible = false; else if (i === 0) f.visible = true }))
  return old
}
/** Twenty years of parked cars: drips under each engine, tyre scuffs, saw-cut joints, settlement cracks, rust rings, dust. */
const OLD_SLAB = /* glsl */ `
vec2 p=W.xz; float fw=length(fwidth(p))*.6; float n1=w2(p,1.2,5,11), n2=w2(p,5.,4,23), n3=w2(p,26.,3,31);
c*=.72+.62*n1; c=mix(c,vec3(.36,.325,.28),ss(.52,.7,w2(p,.7,5,41))*.3);
// settlement stains and damp tide mark by the door
float tide=p.y-2.55+.5*(w2(p,1.5,4,51)-.5); c=mix(c,c*vec3(.62,.58,.52),ss(-.25,.1,tide)*.6); c=mix(c,vec3(.52,.50,.46),line(tide+.2,.02,.05)*.35*n2*2.);
// tyre tracks for two bays
for(int i=0;i<4;i++){ float x0=(i<2?-1.42:1.3)+(i%2==0?-.76:.76); float bend=.10*sin(p.y*.8+float(i)*2.); float q=abs(p.x-x0-bend); float tr=(1.-ss(.075,.12,q))*ss(.38,.62,w2(vec2(p.x*3.,p.y*.7),1.6,4,61+i))*ss(-2.6,-1.2,p.y); float rib=.7+.3*ss(-.2,.5,sin(p.x*190.)); c=mix(c,vec3(.055,.05,.046),tr*rib*.62); }
// oil: pooled cores with a wicked halo and satellite drips
vec4 oil[7]; oil[0]=vec4(-1.35,.35,.27,1.); oil[1]=vec4(-1.62,-.32,.15,.9); oil[2]=vec4(-.98,.86,.10,.8); oil[3]=vec4(1.16,.95,.24,.95); oil[4]=vec4(.92,.32,.11,.85); oil[5]=vec4(-.35,-1.15,.13,.7); oil[6]=vec4(-1.95,1.5,.09,.7);
float slick=0.; for(int i=0;i<7;i++){ float d=length(p-oil[i].xy)/oil[i].z; d*=1.+1.1*(w2(p+float(i),5.,4,71+i)-.5); float halo=1.-ss(.75,1.75,d), core=1.-ss(.35,1.02,d); c=mix(c,c*vec3(.46,.40,.33),halo*.7*oil[i].w); c=mix(c,vec3(.020,.017,.014),core*.9*oil[i].w); slick=max(slick,core*oil[i].w); }
vec3 dr=worley(p/4.+.5,ivec2(26),81); float drop=(1.-ss(.05,.16+.1*n2,dr.x))*step(.72,dr.z)*(ss(1.6,.2,length(p-vec2(-1.3,.2)))+ss(1.3,.2,length(p-vec2(1.1,.7)))); c=mix(c,vec3(.03,.025,.02),drop*.85);
// saw-cut control joints packed with dirt
float jt=max(line(p.x+.02,.0035,fw),line(p.y-.55,.0035,fw)); float ja=max(line(p.x+.02,.0,.05),line(p.y-.55,.0,.05)); c=mix(c,c*.6,ja*.55); c=mix(c,vec3(.028,.024,.02),jt*.95);
// cracks
float ck=0.,ch=0.; { float y=p.y, cx=-2.05+.34*y+.55*(w2(vec2(y,3.),.9,2,91)-.5)+.12*(w2(vec2(y,7.),7.,3,92)-.5); float a=ss(-3.4,-3.,y)*ss(3.0,2.2,y); float w=.0032*ss(.36,.72,w2(vec2(y,1.),2.,4,93)); ck=max(ck,line(p.x-cx,w,fw)*a); ch=max(ch,line(p.x-cx,.0,.045)*a);
 float x=p.x, cy=-.35+.42*x+.5*(w2(vec2(x,13.),1.1,2,94)-.5)+.14*(w2(vec2(x,17.),7.,3,95)-.5); a=ss(-.35,-.15,x)*ss(3.1,2.4,x); w=.0034*ss(.36,.72,w2(vec2(x,2.),2.4,4,96)); ck=max(ck,line(p.y-cy,w,fw)*a); ch=max(ch,line(p.y-cy,.0,.05)*a);
 float cz=1.75-.5*x+.3*(w2(vec2(x,23.),1.3,2,97)-.5)+.1*(w2(vec2(x,27.),8.,3,98)-.5); a=ss(-1.5,-1.2,x)*ss(.4,.1,x); ck=max(ck,line(p.y-cz,.0012,fw)*a); ch=max(ch,line(p.y-cz,.0,.035)*a); }
c=mix(c,c*vec3(.55,.5,.44),ch*.6); c=mix(c,vec3(.03,.026,.022),ck*(.35+.55*n2));
// rust rings from cans, paint drips by the bench
float rr=abs(length(p-vec2(-1.98,-.55))-.088); float r2=abs(length(p-vec2(-1.84,-.72))-.088); c=mix(c,vec3(.23,.095,.035),max(line(rr,.004,.008),line(r2,.003,.008)*.7)*(.35+.6*n2)*.85);
vec3 pw=worley(p/4.+.5,ivec2(60),101); c=mix(c,vec3(.62,.61,.57),(1.-ss(.08,.2,pw.x))*step(.9,pw.z)*ss(1.7,.3,length(p-vec2(-1.7,-1.2)))*.9);
R=1.05-.5*slick;`

/** Dry leaves blown in at the door, swept out before the grinder starts. */
function litter(s: Stage) {
  const r = rng(12)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.035, 0.018, 0.006, 0, 0, 0.002, 0.005, -0.018, 0.007, 0, 0, 0.008, 0.035], 3)); g.setIndex([0, 2, 1, 0, 3, 2, 2, 4, 1, 3, 4, 2]); g.computeVertexNormals()
  s.field(g, s.mats.plain({ color: '#ffffff', rough: 0.8, side: THREE.DoubleSide }), Array.from({ length: 90 }, () => { const e = r() < 0.55; return { p: [e ? -2.95 + r() ** 2 * 0.7 : -2.4 + r() * 4.8, 0.004, e ? 0.2 + r() * 3 : 3.25 - r() ** 2.2 * 1.6] as V3, r: [(r() - 0.5) * 0.5, r() * 6.28, (r() - 0.5) * 0.5] as V3, s: 0.6 + r() * 0.7, color: ['#7a5a30', '#8f6a35', '#5f4526', '#a07a3f'][Math.floor(r() * 4)] } }), { out: [0.03, 0.08], to: [0, 0.05, 0.6] })
}

// ---- driveway, lawn, street and the houses across the road, seen through the open door --------------------

const DRIVE = 'vec2 p=W.xz; float fw=length(fwidth(p))*.6; float q=abs(mod(p.y-.2,2.4)-1.2); float j=max(line(q,.004,fw),line(p.x,.004,fw)); c*=.82+.36*w2(p,.8,4,3); c=mix(c,c*.45,j*.9); c*=1.-.18*(1.-ss(.1,.34,abs(abs(p.x)-1.0)));'

function outside(s: Stage, density: number) {
  const m = s.mats, g = new THREE.Group(), z0 = R[5]; s.add(g)
  const put = (o: THREE.Object3D, p: V3, r = 0) => { o.position.set(...p); o.rotation.y = r; g.add(o); return o }
  // driveway falls gently to the street, a flush rubber seal at the slab edge
  const drive = s.mesh(plane(5.6, 9.6, 'y'), weather(m.copy(poured(s, '#dcd8d0')), DRIVE, WORLD_NOISE)); drive.userData.keep = true; put(drive, [0, -0.115, z0 + 4.95]).rotation.x = 0.021
  put(s.mesh(box(4.88, 0.014, 0.05, { bevel: 0.004 }), m.plain({ color: '#2a2b2c', rough: 0.8 })), [0, -0.004, z0 + 0.12])
  put(s.mesh(plane(90, 11, 'y'), m.surface('grass')), [0, -0.22, z0 + 4.6]); put(s.mesh(plane(90, 40, 'y'), m.surface('grass', { scale: 1.4 })), [0, -0.24, z0 + 38.4])
  put(s.mesh(plane(90, 1.4, 'y'), poured(s, '#ebe8e0')), [0, -0.205, z0 + 10.8]); put(s.mesh(box(90, 0.16, 0.16, { bevel: 0.02 }), poured(s, '#ebe8e0')), [0, -0.28, z0 + 11.6]); put(s.mesh(plane(90, 6.8, 'y'), poured(s, '#6f7076', 1.6)), [0, -0.34, z0 + 15.1])
  put(neighbor(s, 12.5), [-10.5, -0.2, z0 + 31], 0.05); put(neighbor(s, 11.5, '#cfc3b4', '#2e3b33'), [-29, -0.2, z0 + 32], -0.1); put(neighbor(s, 12, '#d8cfc4', '#3a1f1c'), [8.5, -0.2, z0 + 32])
  for (const [x, z, h, c, sd] of [[-4.6, 27, 8.5, 3.1, 3], [-19.5, 28, 10, 3.6, 8], [-15, 47, 14, 5.2, 21], [-2, 48, 15, 5.6, 17], [-27, 49, 14, 5.4, 31], [3.4, 22, 7.4, 2.6, 12], [-40, 44, 15, 6, 19], [4.3, 5.2, 6.4, 2.1, 27]] as const) g.add(tree(s, [x, -0.25, z0 + z], h, c, sd, density, undefined, z > 40 ? 1 : z < 10 ? 0.4 : 0.6))
  // woods behind the houses
  const wr = rng(6); woods(s, Array.from({ length: 13 }, (_, i) => ({ c: [-66 + i * 7.4 + wr() * 2, 3.5 + wr() * 2, z0 + 58 + wr() * 6] as V3, r: [5, 5.6 + wr() * 3, 3] as V3 })), { density: density * 0.6, parent: g })
  const blobs = Array.from({ length: 7 }, (_, i) => ({ c: [-3.5 - (i % 2) * 0.25, 0.16, z0 + 1.1 + i * 0.85] as V3, r: [0.52, 0.5, 0.5] as V3, n: 60 }))
  foliage(s, blobs, 0.2, ['#55752f', '#67883a', '#456227', '#76964a'], { density, parent: g, twigs: true, core: '#1d2a12' })
  fuse(s, g); skylit(g, 1.35, 1.2)
  return drive
}

// ---- crew: grinder and roller travel with the coating front ------------------------------------------------

function crew(s: Stage) {
  const front = (p: number, t: [number, number]) => lerp(-3.8, 3.95, seg(p, ...t))
  const run = (o: THREE.Object3D, t: [number, number], ride: (p: number, z: number) => void) => { s.add(o); s.tween((p) => { o.visible = p > t[0] + 0.004 && p < t[1] - 0.004; if (o.visible) ride(p, front(p, t)) }) }
  const gr = floorGrinder(s), ro = floorRoller(s)
  run(gr, [0.1, 0.36], (p, z) => { const x = -0.4 + 1.5 * Math.sin(p * 90); gr.position.set(x, 0, Math.min(2.9, z - 0.18 * x)); gr.rotation.y = Math.PI + 0.25 * Math.cos(p * 90) })
  run(ro, [0.42, 0.56], (p, z) => { const x = -0.6 + 1.2 * Math.sin(p * 110); ro.position.set(x, 0, Math.min(2.9, z - 0.18 * x)); ro.rotation.y = Math.PI + 0.2 })
}
