import type { Recipe } from '../engine/recipe-types'

/**
 * Red oak for 2 1/4 inch strip floors. The rings are contour lines of a stretched height field, dense enough that every
 * narrow strip shows its own cathedral or straight grain. k = [grain contrast, roughness, roughness of open pores, pore depth]
 */
const STRIP = /* glsl */ `
float lo=fbm(uv,ivec2(2,9),2,S), mid=fbm(uv,ivec2(5,26),2,S+3); float field=uv.y*22.+(lo-.5)*26.+(mid-.5)*2.4;
float wob=.22*(gnoise(uv*vec2(40.,300.),ivec2(40,300),S+5)-.5); float rf=fract(field+wob); float yr=h3(ivec2(int(floor(field+wob)),7),S).x;
float ring=ss(.0,.62,rf)*(1.-ss(.84,1.,rf))*(.55+.6*yr); float edge=ss(.55,.8,rf)*(1.-ss(.86,.99,rf));
float fib=fbm(uv,ivec2(10,340),3,S+21), dash=ss(.56,.74,fbm(uv,ivec2(46,620),2,S+31))*ss(.12,.75,ring+.12); float broad=fbm(uv,ivec2(2,6),3,S+41); float fleck=ss(.73,.8,fbm(uv,ivec2(34,90),2,S+51));
col=mix(cA,cB,sat(.62*ring+.5*(fib-.5)+.55*(broad-.35))); col=mix(col,cC,sat(edge*.42*(.6+.6*yr)+dash*.62)*k.x); col=mix(col,cA*1.08,fleck*.18); col*=1.+.10*(fib-.5);
h=.6-.55*dash*k.w-.12*edge*k.w+.10*(fib-.5); rough=k.y+k.z*dash+.05*(fib-.5); metal=0.;`

/** Surfaces used only by this scene. Same format as engine/recipes.ts. */
export const addonRecipes = {
  stripRaw: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0005, glsl: STRIP, cA: '#dfc49c', cB: '#cfae82', cC: '#9d7850', k: [0.75, 0.72, 0.1, 1], seed: 201 },
  stripNatural: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.00022, glsl: STRIP, cA: '#d6a970', cB: '#c08f56', cC: '#7d5028', k: [0.9, 0.17, 0.05, 0.8], seed: 201 },
  stripOld: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0006, glsl: STRIP, cA: '#b27a42', cB: '#96602f', cC: '#4a2a14', k: [1, 0.36, 0.15, 1], seed: 201 },
  /** Embossed vinyl lap siding, grain along the course */
  vinyl: { size: [1.2, 0.6], res: [1024, 512], relief: 0.0006, cA: '#ffffff', seed: 211, k: [0.46, 0, 0, 0], glsl: /* glsl */ `
float g=fbm(uv+vec2(0.,.004*sin(uv.x*6.2831853*2.)),ivec2(5,110),4,S), b=fbm(uv,ivec2(3,5),3,S+4); col=cA*(.965+.05*(g-.5)+.03*b); h=g; rough=k.x+.12*(g-.5)+.06*b; metal=0.;` },
  mulchBed: { size: [1, 1], res: [1024, 1024], relief: 0.03, cA: '#5a3a24', cB: '#2f1d12', cC: '#80573a', seed: 213, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(6,6),.08,S); vec3 a=worley(p,ivec2(26,64),S+1),b=worley(p.yx+.37,ivec2(30,70),S+2); float w=step(a.x,b.x); float id=mix(b.z,a.z,w), ed=ss(0.,.22,mix(b.y-b.x,a.y-a.x,w)); col=mix(cB,cA,id); col=mix(col,cC,step(.8,id)*.7); col*=(.35+.65*ed)*(.75+.5*fbm(uv,ivec2(60,60),3,S+4)); h=id*.7*ed+.3*ed; rough=.95; metal=0.;` },
} satisfies Record<string, Recipe>
