import type { Recipe } from '../engine/recipe-types'
import { WOOD } from '../engine/wood.glsl'

/** Surfaces used only by this scene. Same format as engine/recipes.ts. */
export const deckingRecipes = {
  /** Twenty-five years of sun: silver-grey pressure-treated pine with red-brown deck paint flaking off along the grain. k.x of paint is baked in. */
  deckPainted: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0016, cA: '#a19c92', cB: '#7c776d', cC: '#403b34', k: [8, 0.07, 0.7, 1], seed: 301, glsl: WOOD + /* glsl */ `
float grain=fbm(vec2(uv.x,uv.y+bend*k.y),ivec2(5,90),4,S+60); float crack=ss(.66,.76,fbm(vec2(uv.x,uv.y+bend*k.y),ivec2(3,64),3,S+61));
float big=fbm(uv,ivec2(3,4),4,S+62), chip=fbm(uv,ivec2(26,60),4,S+63); float keep=ss(.505,.565,big*.62+chip*.26+grain*.16);
float edge=ss(.45,.565,big*.62+chip*.26+grain*.16)-keep; col*=.86+.28*fib2;
vec3 pt=mix(vec3(.150,.040,.026),vec3(.215,.075,.050),fbm(uv,ivec2(9,14),4,S+64)); pt=mix(pt,vec3(.25,.17,.14),ss(.5,.8,fbm(uv,ivec2(40,60),3,S+65))*.35);
col=mix(col,pt,keep*.95); col=mix(col,vec3(.30,.24,.20),edge*.25);
float moss=ss(.58,.78,fbm(uv,ivec2(6,5),5,S+71)); col=mix(col,vec3(.060,.075,.030),moss*.5); col=mix(col,vec3(.016,.012,.009),crack*.85);
h=.45+.2*(grain-.5)-.45*crack+.28*keep; rough=mix(.92,.62,keep*(1.-moss)); ` },
  /** The same boards where feet have worn the last paint off: bare silver grey, checked, a little green */
  deckGrey: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0015, cA: '#a29d93', cB: '#817b70', cC: '#46413a', k: [8, 0.07, 0.7, 1], seed: 307, glsl: WOOD + /* glsl */ `
float grain=fbm(vec2(uv.x,uv.y+bend*k.y),ivec2(5,90),4,S+60); float crack=ss(.68,.77,fbm(vec2(uv.x,uv.y+bend*k.y),ivec2(3,64),3,S+61)); float big=fbm(uv,ivec2(3,4),4,S+62); col*=(.84+.3*fib2)*(.82+.34*big);
float moss=ss(.62,.8,fbm(uv,ivec2(6,5),5,S+71)); col=mix(col,vec3(.070,.080,.040),moss*.4); col=mix(col,vec3(.018,.014,.010),crack*.85); h=.5+.25*(grain-.5)-.45*crack; rough=.92;` },
  /** Fresh pressure-treated southern pine: greenish tan, knots, mill stamp stains. */
  ptLumber: { size: [2.4, 0.6], res: [1024, 512], relief: 0.0006, cA: '#b9a878', cB: '#a08e5c', cC: '#75663c', k: [7, 0.05, 0.7, 1], seed: 311, glsl: WOOD + /* glsl */ `
vec3 w=worley(uv,ivec2(4,3),S+77); float kn=1.-ss(.05,.12,w.x*(.8+.5*fbm(uv,ivec2(9,9),2,S))); if(w.z>.5) col=mix(col,vec3(.13,.075,.035),kn*.8);
float wet=ss(.45,.8,fbm(uv,ivec2(3,2),4,S+80)); col*=1.-.22*wet; col=mix(col,col*vec3(.82,1.,.78),.55); rough=.8;` },
  /** Capped composite: embossed cathedral grain and long streaks of two or three tones. cA/cB the streaks, cC the dark grain. */
  capstock: { size: [3.6, 0.6], res: [2048, 1024], relief: 0.0006, cA: '#8c7562', cB: '#645144', cC: '#3b2f27', k: [6, 0.06, 0.8, 1], seed: 321, glsl: WOOD + /* glsl */ `
float st=fbm(vec2(uv.x,uv.y+bend*.5),ivec2(1,16),4,S+66), st2=fbm(vec2(uv.x,uv.y+bend*.5),ivec2(2,60),3,S+67); float lines=ss(.35,1.,ring*dens); col=mix(cA,cB,sat((st-.5)*2.6+.5)); col=mix(col,cA*1.18,ss(.58,.8,st2)*.35);
col=mix(col,cC,sat(lines*.42+pore*.34)); col*=.94+.12*fib2; h=.6-.35*lines-.4*pore; rough=.50+.16*fib+.08*lines;` },
  /** Oiled western red cedar boards: strong colour change from sapwood to heartwood, tight knots. */
  cedarDeck: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0007, cA: '#c17b4a', cB: '#98532c', cC: '#5a2c17', k: [8, 0.06, 0.8, 1], seed: 331, glsl: WOOD + /* glsl */ `
float tone=fbm(vec2(uv.x,uv.y+bend),ivec2(1,7),4,S+50); col=mix(col,col*vec3(.70,.60,.54),ss(.45,.75,tone)); col=mix(col,col*vec3(1.18,1.14,1.05),ss(.45,.2,tone)*.8);
vec3 w=worley(uv,ivec2(5,4),S+77); float kn=1.-ss(.035,.085,w.x*(.8+.5*fbm(uv,ivec2(9,9),2,S))); if(w.z>.55) col=mix(col,vec3(.10,.035,.018),kn*.85); rough=.42+.18*fib;` },
  /** Flat resin or rope weave, 12 mm strands. White: colour comes from the material. */
  weave: { size: [0.192, 0.192], res: [512, 512], relief: 0.004, cA: '#ffffff', seed: 341, glsl: /* glsl */ `
vec2 p=uv*16.; vec2 c=floor(p), f=fract(p)-.5; float over=mod(c.x+c.y,2.); vec2 q=over>.5?f.yx:f; float strand=sqrt(max(0.,1.-4.6*q.x*q.x)); float bow=cos(q.y*3.1416); vec3 r=h3(pmod(ivec2(c),ivec2(16)),S); float fibre=fbm(over>.5?uv.yx:uv,ivec2(120,8),3,S+3);
h=strand*(.45+.55*bow); col=cA*(.28+.72*strand*(.55+.45*bow))*(.86+.2*r.x)*(.9+.2*fibre); rough=.62; metal=0.;` },
  /** Flat-woven outdoor rug: ivory ground, slate lattice of broken diamonds, ribbed weft. */
  flatweave: { size: [1.4, 1.15], res: [1024, 1024], relief: 0.0016, cA: '#d9d1c0', cB: '#4f5f68', seed: 345, glsl: /* glsl */ `
vec2 w=vec2(floor(uv.x*170.)/170.,floor(uv.y*140.)/140.); vec2 p=w*vec2(5.,5.); vec2 f=abs(fract(p)-.5); float d=f.x+f.y; float ln=ss(.055,.035,abs(d-.36))+ss(.05,.03,abs(d-.13)); float bar=ss(.03,.02,abs(fract(w.y*5.)-.5))*ss(.12,.2,f.x); float t=sat(ln+bar*0.); float fade=ss(.3,.62,fbm(uv,ivec2(5,40),4,S));
vec2 q=fract(uv*vec2(170.,140.))-.5; float rib=1.-1.6*q.y*q.y-.5*q.x*q.x; col=mix(cA,cB,t*(.72+.28*fade))*(.7+.3*rib)*(.92+.16*fbm(uv,ivec2(90,90),3,S+3)); h=rib; rough=.95; metal=0.;` },
  /** Black porcelain enamel that has been left out in the rain. */
  rustEnamel: { size: [0.8, 0.8], res: [512, 512], relief: 0.0012, cA: '#17181a', cB: '#6b2f16', cC: '#a3582a', seed: 351, glsl: /* glsl */ `
float a=fbm(warp(uv,ivec2(5,5),.12,S),ivec2(5,7),6,S+1), f=fbm(uv,ivec2(60,60),4,S+3); float rs=ss(.50,.60,a*.8+f*.22); col=mix(cA*(.9+.3*f),mix(cB,cC,f),rs); h=.5+.3*rs*f; rough=mix(.26+.2*f,.94,rs); metal=0.;` },
  /** Cast concrete tops and planters: fine sand, a few pinholes. */
  castStone: { size: [1.2, 1.2], res: [1024, 1024], relief: 0.0008, cA: '#b7b2a8', cB: '#9b968c', seed: 361, glsl: /* glsl */ `
float a=fbm(warp(uv,ivec2(3,3),.15,S),ivec2(3,4),5,S+1), f=fbm(uv,ivec2(160,160),3,S+3), pit=ss(.80,.88,fbm(uv,ivec2(120,120),2,S+5)); col=mix(cB,cA,ss(.25,.75,a))*(.9+.2*f)*(1.-.35*pit); h=.6*f+.3*a-.5*pit; rough=.78; metal=0.;` },
  /** Under a lawn: dead stalks lying every way, moss, crumbs of earth between them. */
  thatch: { size: [2.2, 2.2], res: [2048, 2048], relief: 0.006, cA: '#8b7d55', cB: '#3b3020', cC: '#566032', seed: 373, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(16,16),.03,S); vec3 a=worley(p,ivec2(430,52),S+1), b=worley(p+.4,ivec2(56,410),S+2), d=worley(vec2(p.x+p.y,p.y-p.x),ivec2(300,38),S+3); float ta=ss(.05,.4,a.y-a.x), tb=ss(.05,.4,b.y-b.x), td=ss(.05,.4,d.y-d.x); float t=ta, id=a.z; if(b.z>id){ t=tb; id=b.z; } if(d.z>id){ t=td; id=d.z; } float c=fbm(uv,ivec2(6,6),5,S+4), f=fbm(uv,ivec2(120,120),3,S+6), q=fract(id*37.);
float cover=ss(.32,.62,c*.75+id*.42); vec3 dead=mix(cA,cC,step(.52,q)*.8)*(.5+.75*fract(id*91.)); col=mix(cB*(.55+.9*f),dead,t*cover); h=mix(.25*f,.35+.65*t*id,cover); rough=.97; metal=0.;` },
} satisfies Record<string, Recipe>
