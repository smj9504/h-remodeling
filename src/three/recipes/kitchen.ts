import type { Recipe } from '../engine/recipe-types'

/**
 * Plain-sawn oak in boards: every 0.2 m strip of the tile is its own board, with cathedral arches running
 * along u, open pores in the early wood and faint ray fleck. k = [boards per tile, ring density, contrast, pore strength]
 */
const OAK = /* glsl */ `
float gy=uv.y*k.x, row=floor(gy), v=fract(gy)-.5; vec3 r=h3(ivec2(int(row),7),S);
float wob=(fbm(uv,ivec2(3,int(k.x)*2),4,S+3)-.5); float c=r.z>.55?(r.x>.5?.95:-.95):(r.x-.5)*.7; float d=v-c+wob*.30;
float n=(3.+floor(r.y*6.))*(r.x>.3?1.:-1.); float ph=n*uv.x+k.y*d*d+(fbm(uv,ivec2(5,int(k.x)*9),4,S+9)-.5)*1.5;
float rf=fract(ph), early=ss(0.,.14,rf)*(1.-ss(.22,.80,rf)); float str=.55+.45*vnoise(vec2(floor(ph)*.73+.5,row+.5),ivec2(97,int(k.x)),S+15);
float fib=fbm(vec2(uv.x,uv.y+wob*.01),ivec2(10,420),4,S+21); float fine=fbm(uv,ivec2(44,900),2,S+31); float broad=fbm(uv,ivec2(2,int(k.x)*3),4,S+5);
float pore=ss(.55,.74,fbm(uv,ivec2(58,760),2,S+41))*(.22+.78*early*str); float ray=ss(.70,.82,fbm(uv,ivec2(70,150),2,S+51))*(1.-early);
col=mix(cA,cB,sat(.30*broad+early*str*.50*k.z+(fib-.5)*.55+.06)); col=mix(col,cC,sat(pore*k.w)); col*=1.+.10*(fine-.5)+.05*ray;
h=.6+.16*(fine-.5)-.5*pore; rough=.50+.16*(fib-.5)+.16*pore-.06*ray; metal=0.;
`

/** Scattered sprays of roses with leaves. Expects `cells`, writes rose/leaf/stem masks. */
const ROSES = /* glsl */ `
float rose=0.,leaf=0.,shade=.5; { vec2 p=uv*cells; ivec2 q=ivec2(floor(p)); vec2 f=fract(p);
for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 o=ivec2(x,y); vec3 g=h3(pmod(q+o,ivec2(cells)),S+3); if(g.z<skip) continue; vec2 d=f-vec2(o)-.25-.5*g.xy; float a0=g.z*37.; d=mat2(cos(a0),sin(a0),-sin(a0),cos(a0))*d;
  for(int j=0;j<3;j++){ float fj=float(j); vec2 e=d-vec2(cos(fj*2.3+a0),sin(fj*2.3+a0))*(.10+.05*fj)*step(.5,fj); float R=.105-.022*fj, l=length(e), a=atan(e.y,e.x); float m=1.-ss(R*.9,R,l-.012*cos(a*5.+fj)); if(m>rose){ rose=m; shade=.5+.5*sin(l*95.+a*2.+fj*2.); } }
  for(int j=0;j<7;j++){ float aj=float(j)*.9+a0; vec2 e=d-vec2(cos(aj),sin(aj))*(.20+.05*sin(float(j)*4.)); e=mat2(cos(aj),sin(aj),-sin(aj),cos(aj))*e; e=vec2(e.x/.066,e.y/.030); float m=1.-ss(.85,1.,length(e)+.18*e.x); leaf=max(leaf,m*(.6+.4*step(0.,e.y))); }
}}`

/** Surfaces used only by this scene. Same format as engine/recipes.ts. */
export const kitchenRecipes = {
  /** Site-finished white oak, matte */
  oakPlank: { size: [2.4, 1], res: [2048, 1024], relief: 0.00035, glsl: OAK, cA: '#d0b896', cB: '#b19270', cC: '#7d6245', k: [5, 26, 0.85, 0.42], seed: 4 },
  /** Rift-cut white oak veneer for the island and shelves: tighter, straighter */
  oakVeneer: { size: [2.4, 1], res: [2048, 1024], relief: 0.00025, glsl: OAK, cA: '#cfb088', cB: '#b18d62', cC: '#7d5d3b', k: [4, 34, 0.7, 0.35], seed: 12 },
  /** The orange 1990s builder oak: strong open grain under yellowed varnish */
  oakBuilder: { size: [2.4, 1], res: [2048, 1024], relief: 0.0005, glsl: OAK, cA: '#bb7f42', cB: '#96602b', cC: '#4d2a10', k: [5, 24, 1.15, 0.72], seed: 31 },
  /** White quartz with bold, branching marble veins: grey-taupe with a trace of gold */
  quartzVein: { size: [3.2, 3.2], res: [2048, 2048], relief: 0.00004, cA: '#f2efe9', cB: '#8b8379', cC: '#b48a55', k: [1, 1, 0, 0], seed: 61, glsl: /* glsl */ `
vec2 w=vec2(fbm(uv,ivec2(2,2),5,S),fbm(uv,ivec2(2,2),5,S+31))-.5; vec2 w2=vec2(fbm(uv,ivec2(5,5),5,S+7),fbm(uv,ivec2(5,5),5,S+37))-.5;
vec2 p=uv+w*.42+w2*.05; float cl=fbm(uv,ivec2(3,3),5,S+4), fi=fbm(uv,ivec2(24,24),4,S+6);
float t1=abs(fract(p.x+p.y*2.)-.5), wd=mix(.0025,.0095,ss(.42,.68,fbm(uv,ivec2(6,6),4,S+9))); float v1=1.-ss(wd*.25,wd,t1); float halo=(1.-ss(0.,.07,t1))*ss(.35,.65,cl);
vec2 p2=uv+w*.55+w2*.12+.3; float t2=abs(fract(p2.x*2.-p2.y+.2)-.5), m2=ss(.44,.58,fbm(uv,ivec2(3,3),3,S+19)); float v2=(1.-ss(.001,.010,t2))*m2;
float t3=abs(fract(p2.x*3.+p2.y*4.)-.5), m3=ss(.52,.66,fbm(uv+.4,ivec2(4,4),3,S+29)); float v3=(1.-ss(.0,.012,t3))*m3;
col=cA*(.965+.05*cl); col=mix(col,cB*1.35,halo*.12*k.x); col=mix(col,mix(cB,cC,ss(.45,.7,fi)*k.y*.7),sat(v1*(.55+.4*fi)*k.x)); col=mix(col,mix(cB,cC,.55*k.y),v2*.5*k.x); col=mix(col,cB,v3*.32*k.x);
h=.5; rough=.13+.03*cl; metal=0.;` },
  /** Hand-pressed glazed tile: pooled colour, wavy face, small pits. The wobble in the reflections is the point. */
  zellige: { size: [0.6, 0.6], res: [1024, 1024], relief: 0.0042, cA: '#f4f0e6', cB: '#e3dccb', cC: '#a99a82', seed: 67, glsl: /* glsl */ `
float a=fbm(uv,ivec2(6,6),3,S), b=fbm(uv,ivec2(22,22),4,S+3), pit=ss(.77,.86,fbm(uv,ivec2(80,80),2,S+5));
col=mix(cA,cB,ss(.35,.72,a*.55+b*.45)); col=mix(col,cC,pit*.5); h=.62*a+.12*b-.10*pit; rough=.08+.10*b+.5*pit; metal=0.;` },
  /** Faded floral chintz for the old valance */
  chintz: { size: [0.5, 0.5], res: [1024, 1024], relief: 0.0002, cA: '#cdb98e', cB: '#a5503f', cC: '#5d6640', seed: 73, glsl: /* glsl */ `
float cells=3., skip=.0; ${ROSES}
float wv=fbm(uv,ivec2(170,170),2,S+9), old=fbm(uv,ivec2(2,2),4,S+11); col=cA*(.88+.2*old); col=mix(col,cC*(.8+.5*wv),leaf*.8); col=mix(col,mix(cB,cA*1.05,shade*.65),rose*.9); col*=.88+.24*wv; h=wv; rough=.95; metal=0.;` },
  /** Pasted wallpaper border: floral band between two stripes. One tile = one repeat. */
  wallBorder: { size: [0.54, 0.18], res: [1024, 512], relief: 0.0001, cA: '#d9cba6', cB: '#9c4538', cC: '#56643f', seed: 79, glsl: /* glsl */ `
float cells=3., skip=.0; vec2 uv0=uv; uv=vec2(uv.x,uv.y/3.+.34); ${ROSES} uv=uv0;
float vine=1.-ss(.012,.022,abs(uv.y-.5-.16*sin(uv.x*12.566))); float e=min(uv.y,1.-uv.y), band=1.-ss(.10,.105,e), line=(1.-ss(.012,.018,abs(e-.13)));
col=cA*(.9+.15*fbm(uv,ivec2(3,2),4,S)); col=mix(col,cC,max(vine*.7,leaf*.8)); col=mix(col,mix(cB,cA,shade*.55),rose*.9); col=mix(col,cC*.62,band); col=mix(col,cB*.8,line); h=.5; rough=.7; metal=0.;` },
  /** Linen tea towel with woven stripes across v */
  teaTowel: { size: [0.48, 0.7], res: [512, 1024], relief: 0.0007, cA: '#ece6d8', cB: '#7d8a86', seed: 83, glsl: /* glsl */ `
vec2 p=uv*vec2(200.,290.); vec2 f=abs(fract(p)-.5); float t=mix(1.-f.x*1.6,1.-f.y*1.6,mod(floor(p.x)+floor(p.y),2.)); float s=0.; for(int i=0;i<4;i++){ float y=.10+.045*float(i); s=max(s,1.-ss(.009,.012,abs(uv.y-y))); } s=max(s,1.-ss(.018,.021,abs(uv.y-.33)));
col=mix(cA,cB,s*.85)*(.72+.32*t); h=t; rough=.95; metal=0.;` },
  /** Worn vintage runner; the tile is exactly one rug */
  runner: { size: [0.8, 2.6], res: [1024, 2048], relief: 0.0022, cA: '#b9a78e', cB: '#7c4f3e', cC: '#47535a', seed: 89, glsl: /* glsl */ `
vec2 m=vec2(.8,2.6), c=(uv-.5)*m; float ex=min(uv.x,1.-uv.x)*m.x, ey=min(uv.y,1.-uv.y)*m.y, e=min(ex,ey);
float wear=fbm(uv,ivec2(4,9),6,S), kn=fbm(uv,ivec2(190,600),2,S+3), abr=fbm(uv,ivec2(3,160),3,S+5);
vec2 q=vec2(abs(c.x),abs(mod(c.y+.26,.52)-.26)); float dm=q.x*1.15+q.y, ring=min(abs(dm-.25),min(abs(dm-.19),abs(dm-.09))); float fig=1.-ss(.006,.010,ring);
vec2 g=fract(c*vec2(18.,18.))-.5; float dots=1.-ss(.16,.22,abs(g.x)+abs(g.y)); float inner=step(dm,.19);
vec3 f=mix(cB,cC,inner); f=mix(f,cA,fig*.85); f=mix(f,cA,dots*.35*(1.-inner)); vec2 b=fract(vec2(uv.y*m.y,uv.x*m.x)*11.)-.5; float bo=1.-ss(.20,.27,length(b)); vec3 bd=mix(cC*.85,cA,bo*.7);
col=mix(f,bd,1.-step(.125,e)); col=mix(col,cA,(1.-ss(.004,.007,abs(e-.125)))*.9); col=mix(col,cA,(1.-ss(.004,.007,abs(e-.03)))*.8);
col=mix(col,cA*1.08,ss(.40,.72,wear*.6+abr*.4)*.72); col*=.72+.5*kn; h=.6*kn+.4*abr; rough=1.; metal=0.;` },
  /** Quiet abstract landscape for the dining-room canvas; the tile is one picture */
  canvasArt: { size: [1.2, 0.9], res: [512, 512], relief: 0.0006, cA: '#e8e1d3', cB: '#8c9a97', cC: '#a87e4f', seed: 97, glsl: /* glsl */ `
float n=fbm(uv,ivec2(2,3),6,S), l=uv.y+.16*(n-.5), br=fbm(uv,ivec2(6,60),4,S+3); col=mix(cC*.9,cB,ss(.22,.30,l)); col=mix(col,cA,ss(.40,.56,l+.1*(br-.5))); col=mix(col,cB*.55,(1.-ss(.0,.03,abs(l-.30)))*.55); col*=.9+.2*br; h=br; rough=.85; metal=0.;` },
  /** What the windows look out on: a wooded back yard, already out of focus. Alpha sits in the metalness channel. */
  yardView: { size: [46, 12], res: [2048, 512], relief: 0.0001, cA: '#a9bd62', cB: '#3f5a26', cC: '#4a3b2c', seed: 101, glsl: /* glsl */ `
float edge=.60+.34*(fbm(vec2(uv.x,.3),ivec2(7,1),3,S)-.35)+.10*(fbm(uv,ivec2(60,16),3,S+3)-.5); float big=fbm(uv,ivec2(11,4),4,S+5), mid=fbm(uv,ivec2(42,12),3,S+7); vec3 bk=worley(uv,ivec2(230,60),S+9), bk2=worley(uv+.3,ivec2(150,40),S+11);
float lit=sat(ss(.36,.68,big*.6+mid*.4)); float disc=(1.-ss(.28,.42,bk.x))*step(.55,bk.z)+(1.-ss(.30,.44,bk2.x))*step(.6,bk2.z);
col=mix(cB*.55,cA*.75,lit); col=mix(col,mix(cA*1.15,vec3(.93,.95,.62),bk.z*.4),sat(disc)*(.10+.34*lit)); float gaps=ss(.60,.72,fbm(uv,ivec2(70,20),2,S+13))*ss(.30,.62,uv.y); col=mix(col,vec3(.90,.95,1.),gaps*.75);
float tr=0.; for(int i=0;i<3;i++){ float n=11.+float(i)*6.; float x=uv.x*n+.12*(vnoise(vec2(uv.x*n,uv.y*3.),ivec2(int(n),3),S+40+i)-.5); float id=h3(pmod(ivec2(int(floor(x)),i),ivec2(int(n),9)),S+15).x; float w=(.012+.022*id)*n/11.; tr=max(tr,(1.-ss(w*.6,w,abs(fract(x)-.3-.4*id)))*step(.35,id)); } col=mix(col,cC*(.7+.6*mid),tr*ss(.17,.2,uv.y)*(1.-ss(.42,.60,uv.y+.2*(mid-.5)))*.85);
float lawn=1.-ss(.185,.215,uv.y+.02*(big-.5)); vec3 gr=mix(vec3(.20,.29,.09),vec3(.42,.50,.18),ss(.4,.62,fbm(uv,ivec2(9,26),4,S+17))); col=mix(col,gr,lawn);
h=.5; rough=1.; metal=ss(edge+.03,edge-.05,uv.y)*ss(0.,.06,uv.y);` },
  /** Asphalt felt under a wood floor: matt, slightly wrinkled, with the chalk line along each edge that shows the lap */
  felt: { size: [0.9144, 0.9144], res: [512, 512], relief: 0.0006, cA: '#3a3835', cB: '#2a2926', seed: 97, glsl: /* glsl */ `
float f=fbm(uv,ivec2(60,60),4,S); float b=fbm(uv,ivec2(3,5),4,S+3); col=mix(cA,cB,b); col*=.8+.4*f; float l=min(abs(uv.y-.1),abs(uv.y-.9)); col=mix(col,vec3(.6,.59,.55),(1.-ss(.001,.0035,l))*(.45+.4*f)); h=.5+.5*(b-.5)+.12*(f-.5); rough=.93; metal=0.;` },
} satisfies Record<string, Recipe>
