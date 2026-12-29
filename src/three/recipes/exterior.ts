import type { Recipe } from '../engine/recipe-types'

/** Surfaces used only by this scene. Same format as engine/recipes.ts. */
export const exteriorRecipes = {
  /** Running-bond face brick, 8" x 2 1/4" plus 3/8" joints. 16 x 48 bricks per tile so a whole facade shows no repeat. */
  brickFace: { size: [3.248, 3.2], res: [2048, 2048], relief: 0.006, cA: '#7f4335', cB: '#683128', cC: '#a59a8b', seed: 201, glsl: /* glsl */ `
vec2 g=vec2(16.,48.); vec2 w=uv+.00042*(vec2(gnoise(uv*200.,ivec2(200),S),gnoise(uv*200.,ivec2(200),S+1))-.5); vec2 p=w*g; float row=floor(p.y); p.x+=.5*mod(row,2.); vec2 c=floor(p),f=fract(p);
vec3 r=h3(pmod(ivec2(c),ivec2(g)),S+2), q=h3(pmod(ivec2(c),ivec2(g)),S+9); vec2 e=min(f,1.-f)*vec2(.203,.06667)-abs(r.xy-.5)*.0016; float m=ss(.0036,.0068,min(e.x,e.y));
float f1=fbm(uv,ivec2(240,240),4,S+3), f2=fbm(uv,ivec2(50,90),4,S+8), big=fbm(uv,ivec2(3,3),4,S+12);
vec3 b=mix(cA,cB,r.x); b=mix(b,vec3(.085,.036,.032),step(.88,r.y)*.6); b=mix(b,vec3(.31,.135,.085),step(.86,r.z)*.45); b=mix(b,vec3(.19,.09,.075),step(.75,q.x)*.6); b*=.72+.56*f1; b=mix(b,vec3(.48,.36,.30),ss(.62,.82,f2)*.22); b*=.86+.28*big;
vec3 mo=cC*(.74+.34*f1)*(.88+.24*big); col=mix(mo,b,m); h=mix(.22,.76+.14*(q.y-.5),m)+.2*(f1-.5); rough=mix(.95,.86,m); metal=0.;` },
  /** One brick, no joints: lintels, sills, steps and caps are real instanced bricks. */
  brickUnit: { size: [0.8, 0.8], res: [512, 512], relief: 0.002, cA: '#7b4133', cB: '#643027', seed: 203, glsl: /* glsl */ `
float f=fbm(uv,ivec2(60,60),4,S), c=fbm(uv,ivec2(7,7),4,S+3), l=fbm(uv,ivec2(14,30),3,S+5); col=mix(cB,cA,c)*(.7+.6*f); col=mix(col,vec3(.46,.35,.29),ss(.62,.8,l)*.25); h=f; rough=.9; metal=0.;` },
  /** Vinyl lap siding skin: faint embossed grain and a little weathering. Laps are geometry. */
  vinylLap: { size: [3.6, 1.8], res: [1024, 1024], relief: 0.00035, cA: '#ffffff', cB: '#d9d3c4', seed: 205, glsl: /* glsl */ `
float g=fbm(vec2(uv.x+.01*gnoise(uv*vec2(9.,30.),ivec2(9,30),S),uv.y),ivec2(20,260),3,S+1); float b=fbm(uv,ivec2(4,7),4,S+3), st=fbm(uv,ivec2(60,3),4,S+6); col=mix(cA,cB,.35*ss(.4,.8,b)+.22*ss(.5,.8,st)); col*=.965+.06*g; h=g; rough=.46+.12*g; metal=0.;` },
  /** Mineral granules on asphalt shingles; courses and laminated tabs are geometry. */
  granules: { size: [0.9, 0.9], res: [1024, 1024], relief: 0.0014, cA: '#a9a39b', cB: '#5d5955', cC: '#c9bfae', seed: 207, glsl: /* glsl */ `
vec3 a=worley(uv,ivec2(210,210),S); float b=fbm(uv,ivec2(5,5),5,S+3), f=fbm(uv,ivec2(300,300),2,S+5); col=mix(cB,cA,ss(.15,.75,a.z*.7+b*.35)); col=mix(col,cC,step(.87,a.z)*.7); col*=.72+.5*f; h=.6*(1.-a.x)+.4*f; rough=.96; metal=0.;` },
  /** Sawn end of a stud, plate or joist flange. */
  endGrain: { size: [0.3, 0.3], res: [512, 512], relief: 0.0006, cA: '#d8b984', cB: '#ad7f49', seed: 209, glsl: /* glsl */ `
vec2 p=(uv-vec2(.5,-.12)); float r=length(p*vec2(1.,1.1))+.03*fbm(uv,ivec2(4,4),3,S); float a=fract(r*22.); float k=ss(.1,.85,a)*(1.-ss(.9,1.,a)); float f=fbm(uv,ivec2(120,120),3,S+4); col=mix(cA,cB,k*.75)*(.82+.32*f); h=.5+.3*k; rough=.85; metal=0.;` },
  /** Quarried fieldstone face for retaining walls; every stone is its own piece. */
  fieldstone: { size: [1.6, 1.6], res: [1024, 1024], relief: 0.02, cA: '#a59c8d', cB: '#75706a', cC: '#8d755a', seed: 211, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(6,6),.05,S); float a=fbm(p,ivec2(5,8),6,S+1), b=ridged(p,ivec2(9,12),4,S+4), f=fbm(uv,ivec2(130,130),3,S+6), i=ss(.55,.75,fbm(uv,ivec2(5,4),4,S+9)); col=mix(cB,cA,ss(.25,.75,a)); col=mix(col,cC,i*.55); col*=.7+.55*f; col*=.86+.2*b; h=.6*a+.25*b+.15*f; rough=.93; metal=0.;` },
  /** Thermal-finish bluestone paving and treads. */
  bluestone: { size: [1.8, 1.8], res: [1024, 1024], relief: 0.002, cA: '#8b9093', cB: '#6c7376', cC: '#8f8778', seed: 213, glsl: /* glsl */ `
float a=fbm(warp(uv,ivec2(4,4),.1,S),ivec2(4,6),5,S+1), f=fbm(uv,ivec2(180,180),3,S+3), st=ss(.55,.78,fbm(uv,ivec2(5,5),5,S+5)); col=mix(cB,cA,ss(.25,.75,a)); col=mix(col,cC,st*.5); col*=.8+.38*f; h=.4*a+.6*f; rough=.86; metal=0.;` },
  /** Shredded hardwood mulch. */
  mulch: { size: [1.2, 1.2], res: [1024, 1024], relief: 0.028, cA: '#5a3b28', cB: '#2a1b13', cC: '#8a6547', seed: 215, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(9,9),.05,S); vec3 a=worley(p,ivec2(60,18),S+1), b=worley(p+.4,ivec2(17,56),S+2), c=worley(p+.7,ivec2(40,34),S+3); float ta=ss(.0,.35,a.y-a.x), tb=ss(.0,.35,b.y-b.x), tc=ss(0.,.3,c.y-c.x); float w=step(b.x,a.x); float t=mix(ta,tb,w), id=mix(a.z,b.z,w); id=mix(id,c.z,step(.7,c.z)*.6); col=mix(cB,cA,id); col=mix(col,cC,step(.86,id)*.6); col*=(.3+.8*t)*(.75+.5*fbm(uv,ivec2(90,90),3,S+6)); h=t*(.4+.6*id)*mix(1.,tc,.4); rough=1.; metal=0.;` },
  asphalt: { size: [3, 3], res: [1024, 1024], relief: 0.004, cA: '#6b6a69', cB: '#454546', cC: '#8c8881', seed: 217, glsl: /* glsl */ `
vec3 a=worley(uv,ivec2(230,230),S); float b=fbm(uv,ivec2(3,3),5,S+3), f=fbm(uv,ivec2(150,150),3,S+5); col=mix(cB,cA,ss(.2,.8,b*.6+a.z*.4)); col=mix(col,cC,step(.88,a.z)*.6); col*=.75+.45*f; h=.6*(1.-a.x)+.4*f; rough=.95; metal=0.;` },
  /** Thatch and soil between the modelled grass blades. */
  turf: { size: [2.2, 2.2], res: [2048, 2048], relief: 0.012, cA: '#566c33', cB: '#2f3f1e', cC: '#6e6a42', seed: 219, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(20,20),.02,S); vec3 a=worley(p,ivec2(150,34),S+1), b=worley(p+.4,ivec2(36,144),S+2), d=worley(vec2(p.x+p.y,p.y-p.x),ivec2(110,30),S+3); float ta=ss(.0,.5,a.y-a.x), tb=ss(.0,.5,b.y-b.x), td=ss(.0,.5,d.y-d.x); float t=ta, id=a.z; if(b.z>id){ t=tb; id=b.z; } if(d.z>id){ t=td; id=d.z; } float c=fbm(uv,ivec2(5,5),5,S+4); col=mix(cB,cA,id*id*t*(.6+.6*c)); col=mix(col,cC,step(.9,fract(id*17.))*.45*t); h=t*id; rough=.97; metal=0.;` },
  /** Old-fashioned drawn window glass: a mirror film with a slow ripple. */
  paneGlass: { size: [2.2, 2.2], res: [512, 512], relief: 0.0022, cA: '#ffffff', seed: 221, glsl: /* glsl */ `
float a=fbm(uv,ivec2(3,4),2,S), b=fbm(uv,ivec2(7,6),2,S+3); col=cA; h=.75*a+.25*b; rough=.05; metal=1.;` },
} satisfies Record<string, Recipe>
