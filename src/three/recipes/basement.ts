import type { Recipe } from '../engine/recipe-types'

/** Surfaces used only by this scene. Same format as engine/recipes.ts. */
export const basementRecipes = {
  /** Forty-year-old slab: tide marks, efflorescence, oil, paint drips, hairline cracks. k: how strong the marks and the open cracks are, and repair mortar pressed into the cracks */
  slabOld: { size: [4.2, 4.2], res: [2048, 2048], relief: 0.0016, cA: '#98938a', cB: '#757067', cC: '#474139', seed: 201, glsl: /* glsl */ `
float c=fbm(warp(uv,ivec2(3,3),.12,S),ivec2(3,3),6,S+1); float f=fbm(uv,ivec2(80,80),4,S+7); float tr=fbm(warp(uv,ivec2(2,2),.35,S+80),ivec2(6,30),3,S+81);
float w=fbm(warp(uv,ivec2(4,4),.18,S+4),ivec2(2,3),5,S+13); float wet=ss(.55,.60,w)*k.x; float rim=ss(.525,.553,w)*(1.-ss(.556,.60,w))*k.x; float inner=ss(.62,.68,w)*(1.-ss(.69,.75,w))*k.x;
vec3 cw=worley(warp(uv,ivec2(8,8),.07,S+44),ivec2(2,2),S+45); float cm=ss(.42,.55,fbm(uv,ivec2(2,2),3,S+46)); float cr=(1.-ss(.0,.0042,cw.y-cw.x))*cm*k.y;
float oil=ss(.66,.76,fbm(warp(uv,ivec2(9,9),.08,S+61),ivec2(6,6),4,S+62))*(.35+.65*k.x); vec3 dr=worley(uv,ivec2(22,22),S+70); float drip=(1.-ss(.05,.09,dr.x*(.8+.5*f)))*step(.86,dr.z); float pit=ss(.79,.88,fbm(uv,ivec2(230,230),2,S+23));
col=mix(cB,cA,ss(.25,.75,c)); col*=.86+.28*f; col*=.94+.12*tr; col=mix(col,col*vec3(.70,.66,.60),wet); col=mix(col,cC*.75,rim*.5+inner*.22); col=mix(col,vec3(.52,.50,.46),rim*ss(.5,.8,f)*.55);
col=mix(col,vec3(.055,.045,.035),oil*.55); col=mix(col,vec3(.62,.61,.57),drip*.75); col=mix(col,vec3(.05,.045,.04),cr*.8); col*=1.-.3*pit;
float fx=fbm(uv,ivec2(34,34),4,S+90); float fill=(1.-ss(.004,.0135,cw.y-cw.x+.014*(fx-.5)))*cm*k.z; col=mix(col,vec3(.50,.493,.472)*(.9+.2*fx),fill*.88);
h=.55+.2*(f-.5)-.3*pit*(1.-fill)-.6*cr+.12*tr+.1*drip+.12*fill; rough=.82+.1*f-.24*wet*(1.-oil)-.2*oil+.05*tr; metal=0.;`, k: [1, 1, 0, 0] },
  /** Concrete just floated by hand: overlapping arcs of the trowel, fine grit, no cracks */
  concreteNew: { size: [2.4, 2.4], res: [1024, 1024], relief: 0.0022, cA: '#a3a29d', cB: '#8f8e8a', seed: 235, glsl: /* glsl */ `
float c=fbm(warp(uv,ivec2(4,4),.1,S),ivec2(4,4),5,S+1); float f=fbm(uv,ivec2(90,90),4,S+7); float arc=.5, top=-1., rim=0.; vec2 p=uv*6.; ivec2 b=ivec2(floor(p));
for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 q=b+ivec2(i,j); vec3 r=h3(pmod(q,ivec2(6)),S+11); vec2 d=p-vec2(q)-r.xy; float l=length(d); if(l<1.05&&r.z>top){ top=r.z; arc=.5+.5*sin(l*34.+5.*r.x+2.*(c-.5)); rim=ss(.93,1.03,l); } }
col=mix(cB,cA,ss(.3,.7,c)); col*=.95+.1*f; col*=.965+.05*arc; col*=1.-.07*rim; h=.5+.16*(arc-.5)+.12*(f-.5)+.18*rim; rough=.86+.1*f-.12*arc; metal=0.;` },
  /** Foil-faced vinyl insulation blanket: creases fan out from the fastener lines */
  foilBlanket: { size: [1.22, 1.3], res: [1024, 1024], relief: 0.02, cA: '#dfe0df', cB: '#a9abaa', seed: 205, glsl: /* glsl */ `
vec2 q=warp(uv,ivec2(5,5),.035,S); float e=min(uv.x,1.-uv.x); vec2 pin=vec2(min(uv.x,1.-uv.x)*1.22,(fract(uv.y*3.)-.5)*.433); float ang=atan(pin.y,pin.x+.02); float rr=length(pin);
float fan=(.5+.5*sin(ang*15.+gnoise(vec2(ang*4.,uv.y*3.),ivec2(64,3),S+3)*7.))*(1.-ss(.05,.62,rr)); float cr=ridged(q,ivec2(5,6),5,S+7); float cr2=ridged(warp(uv,ivec2(9,9),.03,S+9),ivec2(15,13),4,S+11); float big=fbm(uv,ivec2(3,3),4,S+13);
float seam=1.-ss(.012,.02,e); h=.4*fan+.42*cr*cr+.16*cr2+.25*big; col=mix(cB,cA,ss(.25,.8,h))*(.9+.12*cr2); col=mix(col,vec3(.5,.5,.49),seam*.6); rough=.24+.18*cr2+.25*seam; metal=.92;` },
  /** Used as an emissive map: tongues of flame on black, base at v=0 */
  flame: { size: [1.6, 0.34], res: [1024, 512], relief: 0.0001, cA: '#ffd58a', cB: '#ff7a1c', cC: '#5a7dff', seed: 209, glsl: /* glsl */ `
float y=uv.y; vec2 w=vec2(uv.x+(gnoise(vec2(uv.x*9.,y*3.),ivec2(9,64),S)-.5)*.10*y,y); float ht=.22+.72*pow(vnoise(vec2(uv.x*13.,1.),ivec2(13,8),S+2),1.3)*(.55+.6*vnoise(vec2(uv.x*4.,3.),ivec2(4,8),S+3));
float t=fbm(vec2(w.x,y*.22),ivec2(26,2),4,S+5); float body=1.-ss(ht*.45,ht,y+(t-.5)*.42); float str=.45+.9*ss(.35,.7,fbm(vec2(w.x,y*.3),ivec2(44,2),3,S+9)); float core=1.-ss(0.,ht*.72,y+(t-.5)*.25);
vec3 c=mix(cB,cA,core*str); c=mix(c,cC*.35,(1.-ss(.0,.05,y))*.5); col=c*body*str*(.35+.85*core)*ss(-.01,.03,y)*(1.-ss(.86,1.,y)); h=.5; rough=1.; metal=0.;` },
  /** Hand-knotted wool: ivory ground, wandering charcoal trellis */
  rugTrellis: { size: [0.95, 1.4], res: [1024, 1536], relief: 0.008, cA: '#e6dfd1', cB: '#cfc5b3', cC: '#5b534a', seed: 213, glsl: /* glsl */ `
vec2 q=warp(uv,ivec2(7,7),.022,S); vec2 p=vec2(q.x+q.y,q.x-q.y); float l=min(abs(fract(p.x*1.)-.5),abs(fract(p.y*1.)-.5)); float th=.020+.012*vnoise(uv*vec2(22.),ivec2(22),S+1); float ln=1.-ss(th*.7,th,l);
float kn=ridged(warp(uv,ivec2(40,40),.01,S+3),ivec2(90,130),3,S+4); float fi=fbm(uv,ivec2(190,280),3,S+5); float tone=fbm(uv,ivec2(4,5),5,S+7);
col=mix(cB,cA,ss(.25,.7,tone*.6+kn*.4)); col=mix(col,cC*(.8+.5*tone),ln*.86); col*=.62+.42*kn+.22*(fi-.5); h=.55*kn+.3*fi+.15*tone; rough=1.; metal=0.;` },
  /** Soft colour-field painting on canvas */
  artField: { size: [1, 1.3], res: [768, 1024], relief: 0.0008, cA: '#e9e2d3', cB: '#b7794a', cC: '#2f3d3f', seed: 217, glsl: /* glsl */ `
vec2 q=warp(uv,ivec2(3,3),.10,S); float n=fbm(uv,ivec2(40,9),4,S+2); float hz=q.y+.10*(fbm(uv,ivec2(5,4),4,S+4)-.5); float br=fbm(vec2(uv.x,uv.y*4.),ivec2(3,24),4,S+6);
col=cA*(.93+.1*n); col=mix(col,cB,ss(.30,.36,hz)*(1.-ss(.45,.52,hz))*(.72+.4*br)); col=mix(col,cC,(1.-ss(.20,.30,hz+.05*n))*(.82+.25*br)); float r=length((q-vec2(.62,.70))*vec2(1.,1.3)); col=mix(col,mix(cB,vec3(.62,.38,.17),.5),(1.-ss(.125,.135,r))*.88);
col=mix(col,cC,(1.-ss(.002,.005,abs(q.y-.585-.05*sin(q.x*4.))))*.7); h=.5*n+.5*br; rough=.8; metal=0.;` },
  /** Ledgestone veneer: long split-face courses with deep joints */
  ledgestone: { size: [1.6, 0.96], res: [2048, 1024], relief: 0.022, cA: '#a09688', cB: '#6b635a', cC: '#c3b49c', seed: 221, glsl: /* glsl */ `
float rows=16.; float y=uv.y*rows; float row=floor(y); float n0=h3(ivec2(int(row),5),S).x; float cols=4.+floor(h3(ivec2(int(row),9),S).y*3.); float x=uv.x*cols+n0; float cell=floor(x); vec3 r=h3(ivec2(int(mod(cell,cols)),int(row)),S+3);
vec2 f=vec2(fract(x),fract(y)); float ex=min(f.x,1.-f.x)*1.6/cols, ey=min(f.y,1.-f.y)*.06; float j=ss(.0008,.0045,min(ex,ey)+.0016*(fbm(uv,ivec2(60,60),3,S+5)-.5)); float sp=fbm(warp(uv,ivec2(9,9),.05,S+7),ivec2(16,34),5,S+9); float fine=fbm(uv,ivec2(140,110),3,S+11);
col=mix(cA,cB,r.x); col=mix(col,cC,step(.68,r.y)*.75); col*=.62+.62*sp; col*=.84+.32*fine; col*=.18+.82*j; h=j*(.35+.45*r.z+.3*(sp-.5))+.08*fine; rough=.9; metal=0.;` },
  /** Rolled rubber gym floor with colour flecks */
  rubberFleck: { size: [0.7, 0.7], res: [1024, 1024], relief: 0.0008, cA: '#1c1d1f', cB: '#8e959a', cC: '#55616b', seed: 225, glsl: /* glsl */ `
vec3 a=worley(warp(uv,ivec2(40,40),.012,S),ivec2(70,70),S),b=worley(uv+.31,ivec2(100,100),S+3); float f=fbm(uv,ivec2(150,150),3,S+5); col=cA*(.8+.4*f); col=mix(col,cB,step(.91,a.z)*(1.-ss(.28,.4,a.x))); col=mix(col,cC,step(.88,b.z)*(1.-ss(.25,.36,b.x))); h=.5+.4*f; rough=.86; metal=0.;` },
  /** Hand-glazed 4x4 tile: every face tilts and pools glaze a little differently */
  barTile: { size: [0.8, 0.8], res: [1024, 1024], relief: 0.0035, cA: '#e9e6dc', cB: '#c9c3b3', cC: '#96907f', seed: 229, glsl: /* glsl */ `
vec2 p=uv*8.; vec2 c=floor(p),f=fract(p); vec3 r=h3(pmod(ivec2(c),ivec2(8)),S),r2=h3(pmod(ivec2(c),ivec2(8)),S+9); vec2 e=min(f,1.-f)*.1; float wob=.0006*(gnoise(uv*70.,ivec2(70),S+2)-.5); float m=ss(.0008,.0030,min(e.x,e.y)+wob); float n=fbm(uv,ivec2(20,20),4,S+4); float pool=fbm(uv,ivec2(42,42),3,S+6);
col=mix(cA,cB,r.x*.75+.35*(n-.5)); col=mix(col,cB*.82,ss(.66,.8,pool)*.4); col=mix(cC*.8,col,m); h=m*.55+.35*(f.x-.5)*(r.y-.5)+.35*(f.y-.5)*(r2.y-.5)+.16*(n-.5); rough=mix(.85,.10+.10*n,m); metal=0.;` },
  /** Taped foam-and-film moisture barrier, one roll wide */
  underlay: { size: [3.2, 1.1], res: [1024, 512], relief: 0.0035, cA: '#9fb7c4', cB: '#86a1b0', cC: '#dfe6e8', seed: 233, glsl: /* glsl */ `
float e=min(uv.y,1.-uv.y)*1.1; float tape=1.-ss(.028,.031,e); float cr=ridged(warp(uv,ivec2(4,3),.05,S),ivec2(6,3),4,S+2); float f=fbm(uv,ivec2(120,40),3,S+4); float ln=1.-ss(.0015,.003,abs(fract(uv.x*21.)-.5)*.152); col=mix(cB,cA,f*.7+.3*cr); col=mix(col,cC,ln*.35); col=mix(col,cC,tape*.85); h=.4*cr+.1*f+.2*tape; rough=.32+.2*f; metal=0.;` },
} satisfies Record<string, Recipe>
