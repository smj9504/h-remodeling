import type { Recipe } from '../engine/recipe-types'

/** Surfaces used only by this scene. Same format as engine/recipes.ts. */
export const basementRecipes = {
  /** Forty-year-old slab: long arcs of the trowel, dull and cloudy, faint damp, popped grains. What belongs to a place in the room (dirt at the walls, rust, cracks) is laid over it by kit/cellar. k: how strong the damp is */
  slabOld: { size: [4.2, 4.2], res: [2048, 2048], relief: 0.0013, cA: '#a19c93', cB: '#88837b', cC: '#5a544b', seed: 201, glsl: /* glsl */ `
float c=fbm(warp(uv,ivec2(3,3),.12,S),ivec2(3,3),6,S+1); float f=fbm(uv,ivec2(80,80),4,S+7); float g=fbm(uv,ivec2(300,300),2,S+9); float arc=.5,top=-1.; vec2 p=uv*7.; ivec2 b=ivec2(floor(p));
for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 q=b+ivec2(i,j); vec3 r=h3(pmod(q,ivec2(7)),S+11); vec2 d=p-vec2(q)-r.xy; float l=length(d); if(l<1.15&&r.z>top){ top=r.z; arc=.5+.5*sin(l*26.+5.*r.x+5.*(c-.5))*(1.-ss(.85,1.15,l)); } }
float sw=fbm(warp(uv,ivec2(2,2),.35,S+80),ivec2(5,22),4,S+81); float wet=ss(.50,.72,fbm(warp(uv,ivec2(4,4),.12,S+4),ivec2(3,3),5,S+13))*k.x; float pit=ss(.79,.88,fbm(uv,ivec2(230,230),2,S+23));
col=mix(cB,cA,ss(.22,.78,c)); col*=.90+.20*f; col*=.95+.10*g; col*=.965+.05*arc*sw*2.; col*=.96+.08*sw; col=mix(col,col*vec3(.80,.785,.755),wet); col*=1.-.28*pit;
h=.55+.18*(f-.5)-.28*pit+.10*(arc-.5)+.12*(sw-.5); rough=.80+.12*f-.14*wet-.06*(arc-.5); metal=0.;`, k: [0.8, 0, 0, 0] },
  /** Concrete snapped through: grey paste with the stones of the mix standing in it, tan, grey and nearly black */
  concreteBroken: { size: [0.5, 0.5], res: [1024, 1024], relief: 0.006, cA: '#a8a49b', cB: '#8c887f', cC: '#c3b7a2', seed: 239, glsl: /* glsl */ `
vec2 q=warp(uv,ivec2(14,14),.02,S); vec3 a=worley(q,ivec2(24,24),S+1),b=worley(q+.31,ivec2(52,52),S+5); float f=fbm(uv,ivec2(110,110),3,S+7),c=fbm(uv,ivec2(6,6),5,S+9); float sa=(1.-ss(.30,.36,a.x))*step(.42,a.z), sb=(1.-ss(.30,.38,b.x))*step(.5,b.z);
col=mix(cB,cA,ss(.3,.7,c))*(.80+.36*f); vec3 st=mix(cC,vec3(.20,.19,.18),step(.78,fract(a.z*7.3))); st=mix(st,vec3(.36,.33,.30),step(.6,fract(a.z*13.7))); col=mix(col,st*(.86+.25*f),sa*.8); col=mix(col,mix(cC,vec3(.24,.23,.22),step(.6,fract(b.z*9.1))),sb*.62);
h=.40+.30*(c-.5)+.24*(f-.5)+.26*sa*(1.-a.x)+.14*sb*(1.-b.x); rough=.94; metal=0.;` },
  /** Crushed stone as it lies under a slab: broken faces of every size over and between each other, fines in the gaps */
  crushedStone: { size: [0.62, 0.62], res: [2048, 2048], relief: 0.011, cA: '#969188', cB: '#6b665f', cC: '#a3947b', seed: 251, glsl: /* glsl */ `
float f=fbm(uv,ivec2(120,120),3,S+1),g=fbm(uv,ivec2(5,5),4,S+2); h=.10+.16*f+.10*g; col=mix(cB*.62,cA*.86,ss(.3,.75,f))*(.82+.3*g);
for(int l=0;l<7;l++){ int n=l<1?19:l<2?27:l<4?39:l<6?58:88; vec2 p=(uv+.1731*float(l))*float(n); ivec2 b=ivec2(floor(p));
for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 q=b+ivec2(i,j),w=pmod(q,ivec2(n)); vec3 r=h3(w,S+l*13+3),t=h3(w,S+l*13+8); if(t.z>(l<1?.34:.6)) continue; vec2 d=p-vec2(q)-.5-.7*(r.xy-.5); float z=.36+.26*r.z,a=t.x*6.283,m=0.; d=vec2(d.x*cos(a)+d.y*sin(a),d.y*cos(a)-d.x*sin(a))*vec2(1.,1.+.7*t.y)/z;
for(int e=0;e<6;e++){ float k=float(e)*1.0472+.8*(fract(r.x*17.3+float(e)*.37)-.5); m=max(m,dot(d,vec2(cos(k),sin(k)))/(.62+.38*fract(r.y*23.1+float(e)*.618))); } if(m>1.) continue;
float R=z*30./float(n),y=.12+.42*t.y*sqrt(R)+R*(.55*min(1.,(1.-m)*(2.2+5.*r.z))+.42*d.x*(t.x-.5)+.42*d.y*(r.y-.5)); if(y>h){ h=y; float u=fract(t.y*9.7+r.x*3.1); vec3 c=u<.46?cA:u<.68?cB:u<.86?cC:u<.94?vec3(.52,.50,.46):vec3(.13,.13,.135); col=c*(.74+.5*fract(r.z*31.))*(.86+.28*fbm(uv,ivec2(210,210),2,S+30))*(.55+.45*ss(0.,.22,1.-m)); } } }
col*=.42+.58*ss(.12,.46,h); rough=.94; metal=0.;` },
  /** Dug subsoil close up: crumbs on crumbs, damp and dark in between, here and there a grain of stone */
  earth: { size: [0.9, 0.9], res: [2048, 2048], relief: 0.009, cA: '#6b5f53', cB: '#3f372f', cC: '#8f887c', seed: 257, glsl: /* glsl */ `
float f=fbm(uv,ivec2(150,150),4,S+1),g=fbm(uv,ivec2(6,6),5,S+2),d2=fbm(uv,ivec2(30,30),4,S+3); h=.14*f+.2*d2; float v=.35+.4*d2; vec3 hue=vec3(1.); float grain=0.;
for(int l=0;l<5;l++){ int n=l<1?42:l<2?66:l<3?96:l<4?96:140; vec2 p=(warp(uv,ivec2(50,50),.006,S+60)+.137*float(l))*float(n); ivec2 b=ivec2(floor(p));
for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 q=b+ivec2(i,j),w=pmod(q,ivec2(n)); vec3 r=h3(w,S+l*13+3),t=h3(w,S+l*13+8); if(t.z>(l<1?.3:.66)) continue; vec2 e=p-vec2(q)-.5-.7*(r.xy-.5); float z=.34+.3*r.z,a=t.x*6.283,m=0.; e=vec2(e.x*cos(a)+e.y*sin(a),e.y*cos(a)-e.x*sin(a))*vec2(1.,1.+.5*t.y)/z;
m=.55*length(e); for(int k=0;k<5;k++){ float o=float(k)*1.2566+.8*(fract(r.x*17.3+float(k)*.37)-.5); m=max(m,dot(e,vec2(cos(o),sin(o)))/(.7+.3*fract(r.y*23.1+float(k)*.618))); } if(m>1.) continue;
float R=z*60./float(n),y=.1+.3*t.y*sqrt(R)+R*(.6*min(1.,(1.-m)*2.6)+.2*e.x*(t.x-.5))+.12*(f-.5); if(y>h){ h=y; v=.42+.5*fract(r.z*31.)*(.55+.45*ss(0.,.3,1.-m)); grain=l>1?step(.955,fract(t.y*13.3+r.z*7.)):0.; } } }
col=mix(cB,cA,sat(v*(.72+.56*f)))*(.80+.42*g); col=mix(col,cC*(.8+.4*f),grain*.85); col*=.34+.66*ss(.06,.4,h); rough=.97; metal=0.;` },
  /** Concrete just floated by hand: overlapping arcs of the trowel, fine grit, no cracks */
  concreteNew: { size: [2.4, 2.4], res: [1024, 1024], relief: 0.0022, cA: '#a3a29d', cB: '#8f8e8a', seed: 235, glsl: /* glsl */ `
float c=fbm(warp(uv,ivec2(4,4),.1,S),ivec2(4,4),5,S+1); float f=fbm(uv,ivec2(90,90),4,S+7); float arc=.5, top=-1., rim=0.; vec2 p=uv*6.; ivec2 b=ivec2(floor(p));
for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 q=b+ivec2(i,j); vec3 r=h3(pmod(q,ivec2(6)),S+11); vec2 d=p-vec2(q)-r.xy; float l=length(d); if(l<1.05&&r.z>top){ top=r.z; arc=.5+.5*sin(l*34.+5.*r.x+2.*(c-.5)); rim=ss(.93,1.03,l); } }
col=mix(cB,cA,ss(.3,.7,c)); col*=.95+.1*f; col*=.965+.05*arc; col*=1.-.07*rim; h=.5+.16*(arc-.5)+.12*(f-.5)+.18*rim; rough=.86+.1*f-.12*arc; metal=0.;` },
  /** White vinyl facing of an insulation blanket: fine creases from the roll, a little yellowed and dusty. The folds are in the shape itself */
  foilBlanket: { size: [1.3, 1.3], res: [1024, 1024], relief: 0.0022, cA: '#dcdad3', cB: '#cbc8bf', seed: 205, glsl: /* glsl */ `
vec2 q=warp(uv,ivec2(5,5),.05,S); float cr=ridged(vec2(q.x,q.y*.5),ivec2(7,4),4,S+7),cr2=ridged(warp(uv,ivec2(9,9),.03,S+9),ivec2(19,13),3,S+11),n=fbm(uv,ivec2(3,2),5,S+13),d=fbm(uv,ivec2(60,60),3,S+15);
col=mix(cB,cA,ss(.25,.7,n))*(.965+.05*d); col*=1.-.05*ss(.6,.9,cr); h=.5+.30*cr*cr+.12*cr2; rough=.42+.12*n+.06*d; metal=0.;` },
  /** Used as an emissive map: overcast daylight coming down a window well, soft green and grey of the garden low in it */
  wellLight: { size: [1.4, 1.15], res: [256, 256], relief: 0.0001, cA: '#ffffff', cB: '#8fa08f', cC: '#c9d6d4', seed: 243, glsl: /* glsl */ `
float n=fbm(uv,ivec2(3,3),4,S),y=fract(uv.y+.5),b=fbm(uv,ivec2(9,8),3,S+3); col=mix(cB*(.7+.5*b),cC,ss(.12,.34,y+.22*(n-.5))); col=mix(col,cA,ss(.3,.6,y+.3*(n-.5))); h=.5; rough=1.; metal=0.;` },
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
  /** Foam-and-film moisture barrier, one roll wide: printed cut lines and rows of small type, a stripe along the lap, soft ripples across the roll, heel scuffs */
  underlay: { size: [3.2, 1.1], res: [2048, 1024], relief: 0.0045, cA: '#a3b6bf', cB: '#8ba1ad', cC: '#dfe6e8', seed: 233, glsl: /* glsl */ `
vec2 m=uv*vec2(3.2,1.1); float cr=ridged(warp(uv,ivec2(4,3),.06,S),ivec2(9,2),4,S+2); float cr2=ridged(warp(uv,ivec2(5,4),.09,S+8),ivec2(5,7),3,S+9); float f=fbm(uv,ivec2(120,40),3,S+4); float b=fbm(uv,ivec2(5,3),5,S+6); col=mix(cB,cA,f*.4+.3*cr+.45*b);
float wob=.0012*sin(m.x*9.)+.001*sin(m.y*13.); float gx=abs(fract((m.x+wob)/.2)-.5)*.2; float gy=abs(fract((m.y+wob)/.1571)-.5)*.1571; float dash=step(.35,fract(m.x/.025)); float ln=max(1.-ss(.0009,.0019,.1-gx),(1.-ss(.0009,.0019,.07855-gy))*dash); float worn=ss(.15,.5,fbm(uv,ivec2(18,7),4,S+11)); vec3 ink=vec3(.12,.22,.33); col=mix(col,ink,ln*.62*worn);
vec2 t=vec2(mod(m.x+.4*floor(m.y/.3143),.8),mod(m.y,.3143)); float box=step(.09,t.x)*step(t.x,.47)*step(.088,t.y)*step(t.y,.112); vec2 ch=vec2(t.x/.0135,(t.y-.088)/.024); float ci=floor(ch.x); float gap=step(.09,fract(sin(ci*7.7)*31.)); vec2 cc=vec2(fract(ch.x),ch.y); float a=step(.12,cc.x)*step(cc.x,.3); float h1=step(.55,fract(sin(ci*3.1)*77.)); float bar=max(a,max(step(.3,cc.x)*step(cc.x,.78)*step(abs(cc.y-(h1>.5?.92:.5)),.09),step(.62,cc.x)*step(cc.x,.8)*step(.5,fract(cc.y*.5+fract(sin(ci*5.3)*19.)))));
col=mix(col,ink,box*gap*bar*.8*worn); float edge=min(uv.y,1.-uv.y)*1.1; col=mix(col,cC,(1.-ss(.006,.0075,abs(edge-.066)))*.5*worn); float sc=ss(.62,.8,fbm(warp(uv,ivec2(6,3),.05,S+3),ivec2(16,8),4,S+13)); col=mix(col,vec3(.55,.54,.51),sc*.35+.12*ss(.5,.8,b)); h=.45*cr+.3*cr2*b+.05*f; rough=.36+.2*f+.25*sc; metal=0.;` },
} satisfies Record<string, Recipe>
