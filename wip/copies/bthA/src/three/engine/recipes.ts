import { addonRecipes } from '../recipes/addons'
import { basementRecipes } from '../recipes/basement'
import { bathroomRecipes } from '../recipes/bathroom'
import { deckingRecipes } from '../recipes/decking'
import { exteriorRecipes } from '../recipes/exterior'
import { kitchenRecipes } from '../recipes/kitchen'
import type { Recipe } from './recipe-types'
export type { Recipe }
import { WOOD } from './wood.glsl'
export { WOOD }

const BASE = {
  oakNatural: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0004, glsl: WOOD, cA: '#c9a679', cB: '#b08a5b', cC: '#7d5c38', k: [7, 0.05, 0.55, 0.8] },
  oakWhite: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0004, glsl: WOOD, cA: '#cdb491', cB: '#b99c76', cC: '#8e7350', k: [7, 0.05, 0.5, 0.75], seed: 4 },
  oakHoney: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0005, glsl: WOOD, cA: '#b97f45', cB: '#99622f', cC: '#5f3a1c', k: [8, 0.07, 0.8, 1], seed: 9 },
  walnut: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0004, glsl: WOOD, cA: '#7d5d45', cB: '#5c432f', cC: '#302117', k: [8, 0.06, 0.7, 1], seed: 14 },
  pine: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0005, cA: '#dcbf8e', cB: '#cda668', cC: '#a97a42', k: [7, 0.05, 0.6, 1], seed: 21, glsl: WOOD + /* glsl */ `
vec3 w=worley(uv+vec2(0.,.0),ivec2(4,2),S+77); vec2 kd=vec2(w.x,w.x); float kn=1.-ss(.05,.11,w.x*(.8+.5*fbm(uv,ivec2(9,9),2,S))); if(w.z>.45){ col=mix(col,vec3(.16,.07,.03),kn*.85); h-=.1*kn; }
rough=mix(rough,.78,.8);` },
  cedar: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0006, glsl: WOOD, cA: '#b57f57', cB: '#94603d', cC: '#5e3822', k: [9, 0.06, 0.7, 1], seed: 27 },
  deckWeathered: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0014, cA: '#8d8578', cB: '#6b6357', cC: '#3a342d', k: [8, 0.07, 0.7, 1], seed: 33, glsl: WOOD + /* glsl */ `
float crack=ss(.7,.78,fbm(vec2(uv.x,uv.y+bend*k.y),ivec2(3,70),3,S+61)); float moss=ss(.55,.8,fbm(uv,ivec2(7,4),5,S+71));
float flakePaint=ss(.5,.56,fbm(uv,ivec2(14,8),6,S+81)); col=mix(col,vec3(.13,.028,.02)*(.75+.5*fib),flakePaint*.8);
col=mix(col,vec3(.055,.07,.03),moss*.42); col=mix(col,vec3(.018,.014,.01),crack*.8); h=h-.7*crack+flakePaint*.2; rough=.86+.1*fib;` },
  composite: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0008, cA: '#8a7360', cB: '#6d5847', cC: '#4b3b2f', k: [7, 0.05, 0.6, 0.8], seed: 39, glsl: WOOD + /* glsl */ `
float st=fbm(vec2(uv.x,uv.y),ivec2(1,24),3,S+66); col=mix(cA,cB,sat(st*1.3-.15)); col=mix(col,cC,sat(pore*.3+ss(.6,1.,ring)*.28)); h=.6-.6*pore-.25*ss(.6,1.,ring); rough=.62+.12*fib;` },
  lvpOak: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0004, glsl: WOOD, cA: '#c9a679', cB: '#b08a5b', cC: '#7d5c38', k: [7, 0.05, 0.55, 0.8], seed: 46 },
  lvpGreige: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0004, glsl: WOOD, cA: '#a8977f', cB: '#8b7862', cC: '#5e4f40', k: [8, 0.06, 0.7, 1], seed: 45 },
  marbleGreige: { size: [2.4, 2.4], res: [2048, 2048], relief: 0.0001, cA: '#d3cabd', cB: '#bcb0a0', cC: '#f3eee6', seed: 51, glsl: /* glsl */ `
vec2 r=vec2(uv.x+uv.y,uv.y*2.-uv.x); vec2 p=warp(uv,ivec2(3,3),.12,S); float cloud=fbm(p,ivec2(4,5),6,S+2); float fine=fbm(warp(uv,ivec2(9,9),.05,S+6),ivec2(26,30),4,S+8);
float v1=pow(ridged(warp(r,ivec2(4,4),.20,S+5),ivec2(2,5),5,S+11),9.)*ss(.38,.62,fbm(uv,ivec2(3,3),3,S+12)); float v2=pow(ridged(warp(r,ivec2(7,7),.10,S+15),ivec2(4,11),4,S+21),14.);
col=mix(cB,cA,ss(.22,.72,cloud*.75+fine*.25)); col*=.95+.10*fine; col=mix(col,cC,sat(v1*.95)); col=mix(col,cC,sat(v2*.4)); col=mix(col,cB*.78,pow(sat(1.-cloud),5.)*.8);
h=.5; rough=.14+.05*fine; metal=0.;` },
  quartzWhite: { size: [3.2, 3.2], res: [2048, 2048], relief: 0.00005, cA: '#f1eeea', cB: '#a59c90', cC: '#c3a77c', seed: 57, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(2,2),.34,S); float r1=ridged(p,ivec2(2,1),4,S+3); float a=pow(r1,16.)*ss(.42,.62,fbm(uv,ivec2(3,3),3,S+9));
float r2=pow(ridged(warp(uv,ivec2(3,3),.26,S+31),ivec2(4,3),4,S+33),22.)*ss(.5,.66,fbm(uv,ivec2(2,3),3,S+39));
float hal=pow(r1,5.)*.12; float cl=fbm(uv,ivec2(4,4),5,S+4); col=cA*(.965+.05*cl); col=mix(col,cB,sat(a*.85+hal)); col=mix(col,mix(cB,cC,.55),sat(r2*.6));
h=.5; rough=.12+.03*cl; metal=0.;` },
  graniteOld: { size: [0.8, 0.8], res: [1024, 1024], relief: 0.0001, cA: '#6f6457', cB: '#2d2723', cC: '#b3a48d', seed: 63, glsl: /* glsl */ `
vec3 a=worley(uv,ivec2(46,46),S),b=worley(uv,ivec2(88,88),S+5); float c=fbm(uv,ivec2(5,5),4,S+7);
col=mix(cA,cB,step(.62,a.z)); col=mix(col,cC,step(.74,b.z)); col=mix(col,vec3(.24,.09,.05),step(.93,b.z)*.6); col*=.8+.45*c; h=.5; rough=.2+.12*b.z; metal=0.;` },
  concrete: { size: [3, 3], res: [2048, 2048], relief: 0.002, cA: '#8f8c86', cB: '#716e69', cC: '#4d4a46', seed: 69, glsl: /* glsl */ `
float c=fbm(warp(uv,ivec2(3,3),.1,S),ivec2(3,3),6,S+1); float f=fbm(uv,ivec2(60,60),4,S+7); float st=ss(.56,.74,fbm(warp(uv,ivec2(5,5),.2,S+4),ivec2(4,3),6,S+13));
vec3 cw=worley(warp(uv,ivec2(7,7),.09,S+44),ivec2(2,2),S+45); float cr=(1.-ss(.0,.0055,cw.y-cw.x))*ss(.46,.6,fbm(uv,ivec2(2,2),3,S+46)); float pit=ss(.8,.9,fbm(uv,ivec2(190,190),2,S+23));
float trowel=fbm(warp(uv,ivec2(2,2),.4,S+80),ivec2(5,28),3,S+81);
col=mix(cB,cA,ss(.25,.75,c)); col*=.9+.2*f; col=mix(col,cC,st*k.x); col=mix(col,cC*.4,cr*.75*k.y); col*=1.-.25*pit; h=.55+.18*(f-.5)-.3*pit-.55*cr*k.y+.12*trowel; rough=.8+.12*f-.2*st*k.x+.05*trowel; metal=0.;`, k: [0.7, 1, 0, 0] },
  cmu: { size: [1.6256, 1.6256], res: [2048, 2048], relief: 0.007, cA: '#99958d', cB: '#87837b', cC: '#918d85', seed: 75, glsl: /* glsl */ `
vec2 g=vec2(4.,8.); vec2 p=uv*g; float row=floor(p.y); p.x+=.5*mod(row,2.); vec2 c=floor(p); vec2 f=fract(p); vec3 r=h3(pmod(ivec2(c),ivec2(g)),S);
vec2 e=min(f,1.-f)*vec2(.4064,.2032); float m=ss(.0035,.0085,min(e.x,e.y)); float f1=fbm(uv,ivec2(120,120),4,S+3); float big=fbm(uv,ivec2(5,5),4,S+6); float pit=ss(.62,.8,fbm(uv,ivec2(230,230),2,S+9));
col=mix(cC*.86,mix(cA,cB,r.x*.75+.3*big),m); col*=.84+.34*f1; col*=1.-.35*pit*m; float eff=ss(.62,.8,fbm(uv+.3,ivec2(3,2),5,S+19)); col=mix(col,vec3(.52,.50,.47),eff*.12); h=mix(.2,.72,m)+.2*(f1-.5)-.22*pit*m; rough=.93; metal=0.;` },
  drywall: { size: [1.2, 1.2], res: [512, 512], relief: 0.0006, cA: '#ffffff', seed: 81, glsl: /* glsl */ `
float a=fbm(uv,ivec2(70,70),4,S); float b=fbm(uv,ivec2(6,6),4,S+3); col=cA*(.975+.03*b); h=a; rough=.88+.06*a; metal=0.;` },
  drywallRaw: { size: [2.44, 2.44], res: [1024, 1024], relief: 0.0006, cA: '#c9c6bd', cB: '#ece9e2', seed: 82, glsl: /* glsl */ `
float n=fbm(uv,ivec2(5,5),5,S)-.5; float seam=1.-ss(.05,.075,abs(uv.y-.5)+n*.03); float sv=1.-ss(.05,.075,min(uv.x,1.-uv.x)+n*.03);
vec2 g=fract(vec2(uv.x*6.,uv.y*8.)+.5)-.5; float scr=1.-ss(.05,.075,length(g*vec2(.4066,.305))+n*.012);
float mud=max(max(seam,sv),scr); float fine=fbm(uv,ivec2(160,160),3,S+5); col=mix(cA,cB,mud*.92)*(.96+.06*fine); h=.45+.12*mud+.08*fine; rough=.92; metal=0.;` },
  /** Framing that has been in a wall for forty years: darker, water-marked, dusty */
  /** Clear birch plywood: the inside of a cabinet box. Pale, even, no knots */
  birch: { size: [2.4, 1.2], res: [1024, 1024], relief: 0.0002, glsl: WOOD, cA: '#e9d6b2', cB: '#dfc79c', cC: '#cbad7e', k: [3, 0.04, 0.35, 0.8], seed: 33 },
  pineOld: { size: [2.4, 0.6], res: [2048, 1024], relief: 0.0007, cA: '#c2a37c', cB: '#aa895f', cC: '#7c5c3b', k: [6, 0.06, 0.7, 1], seed: 23, glsl: WOOD + /* glsl */ `
float d=fbm(uv,ivec2(6,2),5,S+50); col*=mix(vec3(1.),vec3(.56,.5,.43),ss(.42,.7,d)); col=mix(col,vec3(.09,.06,.04),ss(.64,.76,fbm(uv,ivec2(3,8),5,S+51))*.5);
col=mix(col,vec3(.56,.53,.48),ss(.5,.82,fbm(uv,ivec2(36,9),5,S+52))*.4); h-=.25*ss(.6,.75,fbm(uv,ivec2(5,60),3,S+53)); rough=.88;` },
  /** Plywood subfloor after the old finish is scraped off: seams, glue swirls, water stains, trodden plaster dust */
  subfloorOld: { size: [4.88, 4.88], res: [2048, 2048], relief: 0.0016, cA: '#b3946a', cB: '#93734a', cC: '#5f4327', seed: 91, k: [5, 0.08, 0.9, 1], glsl: `vec2 w0=uv; vec2 sh=vec2(uv.x*2.+.5*mod(floor(uv.y*4.),2.),uv.y*4.); uv=fract(sh);` + WOOD + /* glsl */ `
uv=w0; vec2 id=mod(floor(sh),vec2(2.,4.)); col*=.82+.3*h3(ivec2(id),S+70).x; vec2 q2=fract(sh); float e=min(min(q2.x,1.-q2.x)*2.44,min(q2.y,1.-q2.y)*1.22); col*=.2+.8*ss(.0012,.005,e); h*=ss(.0,.006,e);
vec2 nl=vec2(fract(q2.y*1.22/.15)-.5,(fract(q2.x*2.44/.4064)-.5)*2.7); float nail=1.-ss(.03,.045,length(nl)); col=mix(col,vec3(.08,.07,.065),nail*.8);
vec2 g=warp(uv,ivec2(6,6),.05,S+20)*9.; float arc=abs(fract(length(fract(g)-vec2(.5,1.15))*17.)-.5)*2.; float glue=ss(.5,.6,fbm(uv,ivec2(5,5),5,S+21)); col=mix(col,vec3(.21,.145,.07),glue*ss(.25,.75,arc)*.85); h+=glue*ss(.25,.75,arc)*.5; rough=mix(.85,.6,glue*arc);
vec3 wl=worley(warp(uv,ivec2(5,5),.05,S+25),ivec2(3,3),S+26); float st=step(.5,wl.z), rim=ss(.2,.27,wl.x)*(1.-ss(.27,.31,wl.x)); col*=1.-st*(.45*(1.-ss(.2,.3,wl.x))+.3*rim);
float du=fbm(uv,ivec2(4,4),6,S+30)+.3*(fbm(uv,ivec2(70,70),3,S+31)-.5); col=mix(col,vec3(.6,.57,.52),ss(.44,.72,du)*.72); rough=mix(rough,.95,ss(.44,.72,du));` },
  /** Combed mortar bed left on floor or wall after the tile is chiselled off, with the print of every tile */
  thinset: { size: [1.624, 1.624], res: [2048, 2048], relief: 0.005, cA: '#a9a59c', cB: '#7f7a70', cC: '#c9c3b6', seed: 95, k: [8, 0, 0, 0], glsl: /* glsl */ `
vec2 t=uv*floor(k.x); ivec2 c=ivec2(floor(t)); vec2 f=fract(t); vec3 rn=h3(c,S); float an=rn.x*3.14; float n=fbm(uv,ivec2(9,9),6,S+2), f2=fbm(uv,ivec2(110,110),3,S+3);
float comb=abs(fract(dot(uv,vec2(cos(an),sin(an)))*120.+n*1.6)-.5)*2.; float keepb=ss(.36,.5,fbm(uv,ivec2(7,7),5,S+4)+rn.y*.16-.04); float joint=min(min(f.x,1.-f.x),min(f.y,1.-f.y)); float ridge=1.-ss(.02,.045,joint+n*.02);
h=.25+keepb*(.3+.35*ss(.2,.8,comb))+.4*ridge*ss(.45,.55,n+.05)+.12*(f2-.5); col=mix(cB,cA,ss(.2,.8,h)); col=mix(col,cC,ridge*.5); col=mix(vec3(.2,.15,.1),col,ss(.18,.34,h+.1*n)); col*=.8+.4*f2; col=mix(col,vec3(.62,.6,.56),ss(.55,.8,fbm(uv,ivec2(5,5),5,S+7))*.5); rough=.93; metal=0.;` },
  /** Mortar left behind by 4-inch tile (16 to the sheet): combed in arm-long arcs over many tiles, pressed flat where the tile sat, a ridge where the joints were, and bare spots with torn board paper where it came off with the tile */
  thinsetOld: { size: [1.6256, 1.6256], res: [2048, 2048], relief: 0.004, cA: '#b9b4a8', cB: '#918b80', cC: '#8f7350', seed: 96, k: [16, 0, 0, 0], glsl: /* glsl */ `
vec2 t=uv*k.x; vec2 f=fract(t); vec3 rn=h3(pmod(ivec2(floor(t)),ivec2(16)),S); float n=fbm(uv,ivec2(7,7),6,S+2), fine=fbm(uv,ivec2(150,150),3,S+3), mid=fbm(uv,ivec2(34,34),4,S+5);
vec3 sw=worley(warp(uv,ivec2(3,3),.07,S+1),ivec2(2,2),S+4); float a=6.2832; vec2 u2=uv+vec2(.5*fract(sw.z*7.3),.5*fract(sw.z*3.1)); float ph=sw.z<.5?uv.y*122.+uv.x*20.+7.*sin(a*u2.x):sw.z<.84?uv.y*120.-uv.x*24.-8.*sin(a*u2.x):uv.x*117.+uv.y*38.+8.*sin(a*u2.y); ph+=3.*(n-.5);
float comb=ss(.25,.7,abs(fract(ph)-.5)*2.); float press=ss(.34,.62,fbm(uv,ivec2(9,9),4,S+6)*.95+rn.x*.2-.06); float bare=ss(.6,.635,fbm(uv,ivec2(6,6),6,S+8)*.82+rn.y*.3-.02+.1*(mid-.5));
float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y))*.1016; float joint=(1.-ss(.0012,.0042,e+.004*(mid-.5)))*ss(.36,.5,fbm(uv,ivec2(22,22),4,S+9)); float lip=(1.-ss(.003,.009,e))*(1.-joint);
float bed=mix(.2+.55*comb,.44+.1*comb+.05*mid,press*(1.-.35*lip)); bed*=.9+.2*(mid-.5); h=mix(bed,.03+.03*fine,bare); h=max(h,joint*(.62+.3*mid)); h+=.05*(fine-.5);
col=mix(cB,cA,ss(.12,.62,h)); col*=.86+.28*fine; col=mix(col,vec3(.60,.575,.53),.35*press*(1.-bare)+.3*joint); float rag=ss(.44,.56,fbm(vec2(uv.x,uv.y),ivec2(40,13),4,S+10)); vec3 torn=mix(cC,vec3(.63,.59,.52),rag*.75)*(.8+.4*fbm(uv,ivec2(220,60),3,S+11)); col=mix(col,torn,bare*(1.-joint));
col=mix(col,vec3(.72,.70,.66),ss(.6,.8,fbm(uv,ivec2(5,5),5,S+7))*.4); rough=.94; metal=0.;` },
  /** Strand board: thin overlapping flakes, whichever lies on top hides the others */
  osb: { size: [1.22, 1.22], res: [2048, 2048], relief: 0.0008, cA: '#c8a874', cB: '#b08c58', cC: '#d9bf91', seed: 87, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(7,7),.012,S); vec3 best=vec3(1.); float top=-1.,ed=0.,along=0.;
for(int k=0;k<4;k++){ ivec2 g=k==0?ivec2(52,12):k==1?ivec2(13,46):k==2?ivec2(38,17):ivec2(18,58); vec3 w=worley(p+.23*float(k),g,S+k*3); float r=fract(w.z*17.31+float(k)*.37); if(r>top){ top=r; best=w; ed=w.y-w.x; along=(k==0||k==2)?0.:1.; } }
float gr=fbm(along<.5?uv:uv.yx,ivec2(260,14),4,S+14); float t=fract(best.z*9.7); col=mix(cA,t<.5?cB:cC,abs(t-.5)*1.5); col*=.86+.26*gr; col*=.8+.2*ss(0.,.09,ed); col=mix(col,cB*.55,ss(.93,.99,fract(best.z*31.))*.5); h=top*.7+.2*gr*ss(0.,.1,ed); rough=.84; metal=0.;` },
  subfloor: { size: [2.44, 1.22], res: [1024, 512], relief: 0.0007, cA: '#c8a877', cB: '#a98656', cC: '#7a5c36', seed: 90, k: [5, 0.08, 0.9, 1], glsl: WOOD + /* glsl */ `
float dirt=ss(.5,.8,fbm(uv,ivec2(5,3),6,S+12)); col=mix(col,vec3(.26,.22,.17),dirt*.45); float e=min(min(uv.x,1.-uv.x)*2.44,min(uv.y,1.-uv.y)*1.22); col*=.25+.75*ss(.0008,.003,e); h*=ss(.0,.004,e); rough=.86;` },
  /** Fresh thinset combed with a notched trowel in arm-length sweeps */
  mortarComb: { size: [1.22, 1.22], res: [2048, 2048], relief: 0.0042, cA: '#d9d6cd', cB: '#bdb9af', cC: '#c9c3b6', seed: 96, glsl: /* glsl */ `
vec3 w=worley(warp(uv,ivec2(3,3),.05,S),ivec2(3,4),S+1); float an=(w.z-.5)*1.5; vec2 q=uv+.004*(vec2(fbm(uv,ivec2(7,7),3,S+2),fbm(uv,ivec2(7,7),3,S+3))-.5); float x=dot(q,vec2(cos(an),sin(an)))*108.+sin(dot(q,vec2(-sin(an),cos(an)))*7.)*1.3;
float t=abs(fract(x)-.5)*2.; h=ss(.28,.72,t)*.8+.1*fbm(uv,ivec2(90,90),3,S+4); float seam=1.-ss(0.,.05,w.y-w.x); h=mix(h,.55,seam*.5); col=mix(cB,cA,ss(.1,.8,h)); col*=.93+.1*fbm(uv,ivec2(60,60),3,S+5); rough=.62; metal=0.;` },
  brick: { size: [1.624, 1.6], res: [2048, 2048], relief: 0.006, cA: '#8c4433', cB: '#6d2f25', cC: '#b9ada0', seed: 93, glsl: /* glsl */ `
vec2 g=vec2(8.,24.); vec2 w=uv+.0009*(vec2(gnoise(uv*90.,ivec2(90),S),gnoise(uv*90.,ivec2(90),S+1))-.5); vec2 p=w*g; float row=floor(p.y); p.x+=.5*mod(row,2.); vec2 c=floor(p),f=fract(p); vec3 r=h3(pmod(ivec2(c),ivec2(g)),S+2);
vec2 e=min(f,1.-f)*vec2(1.624/8.,1.6/24.); float m=ss(.0035,.0075,min(e.x,e.y)); float f1=fbm(uv,ivec2(110,110),4,S+3); float f2=fbm(uv,ivec2(24,24),4,S+8);
vec3 b=mix(cA,cB,r.x); b=mix(b,vec3(.16,.055,.045),step(.82,r.y)*.7); b=mix(b,vec3(.42,.19,.12),step(.86,r.z)*.6); b*=.72+.5*f1; b=mix(b,vec3(.5,.42,.37),ss(.62,.8,f2)*.2);
col=mix(cC*(.78+.3*f1),b,m); h=mix(.25,.75+.12*(r.x-.5),m)+.22*(f1-.5); rough=.9; metal=0.;` },
  shingle: { size: [2, 1.7], res: [2048, 2048], relief: 0.006, cA: '#4a4744', cB: '#332f2d', cC: '#6a625a', seed: 99, glsl: /* glsl */ `
vec2 g=vec2(12.,12.); vec2 p=uv*g; float row=floor(p.y); float off=h3(ivec2(int(row),3),S).x; float x=uv.x*g.x+off*7.; float cell=floor(x); vec3 r=h3(pmod(ivec2(int(cell),int(row)),ivec2(g)),S+1);
float fx=fract(x); float fy=fract(p.y); float slot=ss(.0,.05,min(fx,1.-fx)); float tab=step(.45,r.y); float gr=fbm(uv,ivec2(260,220),2,S+4); float big=fbm(uv,ivec2(4,4),4,S+7);
col=mix(cA,cB,r.x); col=mix(col,cC,step(.72,r.z)*.6); col*=.6+.8*gr; col*=.85+.3*big; col*=mix(.55,1.,ss(0.,.12,fy)); col*=mix(1.,.62+.38*slot,tab); h=(1.-fy)*.55+tab*.22*slot+.18*gr; rough=.95; metal=0.;` },
  plaster: { size: [2, 2], res: [1024, 1024], relief: 0.0012, cA: '#ffffff', seed: 105, glsl: /* glsl */ `
float a=fbm(warp(uv,ivec2(4,4),.15,S),ivec2(6,9),6,S+2); float f=fbm(uv,ivec2(110,110),3,S+5); col=cA*(.95+.08*a); h=.7*a+.3*f; rough=.86; metal=0.;` },
  brushed: { size: [0.6, 0.6], res: [1024, 1024], relief: 0.00004, cA: '#ffffff', seed: 111, glsl: /* glsl */ `
float s=fbm(uv,ivec2(3,420),3,S); float s2=fbm(uv,ivec2(9,900),2,S+3); float sm=fbm(uv,ivec2(5,5),4,S+7); col=cA*(.94+.08*s); h=.5*s+.5*s2; rough=k.x+.16*(s-.5)+.08*(sm-.5); metal=1.;`, k: [0.3, 0, 0, 0] },
  // hot-dipped sheet: small crystals a few per cent apart, a dull bloom over them
  galvanized: { size: [0.8, 0.8], res: [1024, 1024], relief: 0.00002, cA: '#c6c9ca', cB: '#a9adaf', seed: 113, glsl: /* glsl */ `
vec3 w=worley(warp(uv,ivec2(12,12),.02,S),ivec2(58,58),S),v=worley(uv+.37,ivec2(37,37),S+5); float z=w.z*.6+v.z*.4-.5,n=fbm(uv,ivec2(3,3),4,S+8)-.5; col=mix(cA,cB,sat(.42+.34*z+.5*n)); h=.5+.1*z; rough=.40+.07*z+.10*n; metal=.8;` },
  linen: { size: [0.25, 0.25], res: [1024, 1024], relief: 0.0008, cA: '#ffffff', seed: 117, glsl: /* glsl */ `
vec2 p=uv*vec2(96.); vec2 j=vec2(gnoise(uv*vec2(12,96),ivec2(12,96),S),gnoise(uv*vec2(96,12),ivec2(96,12),S+3)); float ox=mod(floor(p.x)+floor(p.y),2.); vec2 f=fract(p)-.5;
float wa=cos(f.x*3.1416)*(.7+.6*j.x),we=cos(f.y*3.1416)*(.7+.6*j.y); float t=mix(wa,we,ox); float mel=fbm(uv,ivec2(6,6),4,S+9); float th=mix(j.y,j.x,ox); col=cA*(.62+.36*t)*(.86+.28*th)*(.94+.12*mel); h=t; rough=.95; metal=0.;` },
  boucle: { size: [0.4, 0.4], res: [1024, 1024], relief: 0.006, cA: '#ffffff', seed: 119, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(20,20),.02,S); vec3 a=worley(p,ivec2(38,38),S),b=worley(p+.5,ivec2(56,56),S+3); float lp=max(1.-a.x*1.25,(1.-b.x*1.3)*.85); float f=fbm(uv,ivec2(150,150),3,S+5); col=cA*(.5+.5*sat(lp))*(.88+.24*f); h=lp*.85+.15*f; rough=.98; metal=0.;` },
  rug: { size: [0.6, 0.6], res: [1024, 1024], relief: 0.004, cA: '#d8cfc0', cB: '#b8ab97', seed: 121, glsl: /* glsl */ `
vec2 p=uv*vec2(60.,84.); p.x+=.5*mod(floor(p.y),2.); vec2 f=fract(p)-.5; float t=1.-dot(f,f)*2.6; float n=fbm(uv,ivec2(9,9),5,S); float fi=fbm(uv,ivec2(200,200),2,S+3); col=mix(cA,cB,ss(.35,.65,n)*.6+.3*h3(pmod(ivec2(floor(p)),ivec2(60,84)),S).x)*(.55+.5*t)*(.85+.3*fi); h=t*.8+.2*fi; rough=1.; metal=0.;` },
  leather: { size: [0.5, 0.5], res: [1024, 1024], relief: 0.0008, cA: '#8a5a35', cB: '#6b4125', seed: 123, glsl: /* glsl */ `
vec3 w=worley(warp(uv,ivec2(10,10),.02,S),ivec2(110,110),S); float c=fbm(uv,ivec2(5,5),5,S+3); float cr=ss(.0,.22,w.y-w.x); col=mix(cB,cA,c)*(.8+.2*cr); h=cr; rough=.42+.18*c+.1*(1.-cr); metal=0.;` },
  vinylSheet: { size: [0.915, 0.915], res: [1024, 1024], relief: 0.0004, cA: '#c9bfa6', cB: '#a89a7c', cC: '#7b6d52', seed: 125, glsl: /* glsl */ `
vec2 p=uv*3.; vec2 f=fract(p); vec2 e=min(f,1.-f); float m=ss(.012,.024,min(e.x,e.y)); float d=abs(f.x-.5)+abs(f.y-.5); float dia=1.-ss(.135,.15,d); float ring=(1.-ss(.0,.012,abs(d-.34))); float n=fbm(uv,ivec2(40,40),4,S); float wear=ss(.5,.8,fbm(uv,ivec2(2,2),5,S+7));
col=mix(cA,cB,dia*.9+ring*.6); col*=.85+.25*n; col=mix(cC,col,m); col=mix(col,cC*.9,wear*.4); h=.5+.3*m; rough=.38+.25*wear+.1*n; metal=0.;` },
  tileOld: { size: [0.6096, 0.6096], res: [1024, 1024], relief: 0.0022, cA: '#ddd3bf', cB: '#cdbfa5', cC: '#96876c', seed: 127, glsl: /* glsl */ `
vec2 p=uv*4.; vec2 c=floor(p),f=fract(p); vec2 e=min(f,1.-f)*.1524; float m=ss(.0014,.0042,min(e.x,e.y)); vec3 r=h3(pmod(ivec2(c),ivec2(4)),S); float n=fbm(uv,ivec2(18,18),5,S+3); float gr=fbm(uv,ivec2(7,7),4,S+9); col=mix(cA,cB,r.x*.4+n*.5); col=mix(cC*(.55+.6*gr),col,m); h=m*.8+.06*n; rough=mix(.95,.2+.1*n,m); metal=0.;` },
  carpetOld: { size: [0.6, 0.6], res: [1024, 1024], relief: 0.005, cA: '#8d7f6b', cB: '#6f634f', seed: 129, glsl: /* glsl */ `
float f=fbm(uv,ivec2(150,150),4,S); float f2=fbm(uv,ivec2(60,60),3,S+3); float c=fbm(uv,ivec2(3,3),5,S+7); col=mix(cA,cB,ss(.3,.7,c))*(.45+.95*f); h=.6*f+.4*f2; rough=1.; metal=0.;` },
  fiberglass: { size: [0.8, 0.8], res: [1024, 1024], relief: 0.02, cA: '#e8a7b0', cB: '#c97f8c', seed: 131, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(8,8),.08,S); float a=ridged(p,ivec2(14,20),5,S+1); float b=fbm(p,ivec2(5,5),5,S+4); col=mix(cB,cA,ss(.25,.75,b))*(.62+.5*a); h=.55*b+.45*a; rough=1.; metal=0.;` },
  kraft: { size: [1, 1], res: [512, 512], relief: 0.0005, cA: '#b58d5d', cB: '#9a7446', seed: 133, glsl: /* glsl */ `
float f=fbm(uv,ivec2(8,120),4,S); float c=fbm(uv,ivec2(4,4),5,S+3); col=mix(cA,cB,f*.6+c*.4); h=.5+.3*(c-.5); rough=.8; metal=0.;` },
  soil: { size: [2, 2], res: [1024, 1024], relief: 0.02, cA: '#6b5138', cB: '#46331f', cC: '#8d7a62', seed: 135, glsl: /* glsl */ `
float a=fbm(uv,ivec2(6,6),6,S); vec3 w=worley(uv,ivec2(40,40),S+2); float p=1.-ss(.1,.3,w.x); col=mix(cB,cA,a); col=mix(col,cC,p*step(.72,w.z)); col*=.65+.6*fbm(uv,ivec2(90,90),3,S+5); h=.6*a+.4*p*step(.72,w.z); rough=1.; metal=0.;` },
  grass: { size: [3, 3], res: [2048, 2048], relief: 0.03, cA: '#5d7a36', cB: '#3d5a22', cC: '#8c8b4c', seed: 137, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(30,30),.012,S); float a=fbm(p,ivec2(150,150),3,S+1); float b=ridged(warp(uv,ivec2(60,60),.01,S+9),ivec2(120,120),3,S+2); float c=fbm(uv,ivec2(4,4),5,S+3); float d=ss(.58,.75,fbm(uv,ivec2(9,9),5,S+5));
col=mix(cB,cA,ss(.3,.7,c)); col=mix(col,cC,d*.35); col*=.35+1.05*b*(.6+.7*a); h=.7*b+.3*a; rough=.95; metal=0.;` },
  gravel: { size: [1, 1], res: [1024, 1024], relief: 0.02, cA: '#a7a198', cB: '#6f6a63', cC: '#c9c3b8', seed: 139, glsl: /* glsl */ `
vec3 a=worley(uv,ivec2(34,34),S); vec3 b=worley(uv+.3,ivec2(60,60),S+4); float t=ss(.0,.3,a.y-a.x); col=mix(cB,mix(cA,cC,a.z),t); col*=.7+.4*fbm(uv,ivec2(80,80),3,S+6); col*=.45+.55*t; h=t*(.5+.5*a.z)+.1*b.x; rough=.95; metal=0.;` },
  bark: { size: [0.8, 0.8], res: [1024, 1024], relief: 0.02, cA: '#6f6355', cB: '#3a322a', seed: 141, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(5,5),.09,S); float a=ridged(p,ivec2(5,22),5,S+2); float f=fbm(uv,ivec2(40,90),4,S+5); col=mix(cA,cB,ss(.35,.8,a))*(.7+.5*f); h=1.-a*.8+.2*f; rough=.98; metal=0.;` },
  epoxyFlake: { size: [0.9, 0.9], res: [2048, 2048], relief: 0.0003, cA: '#8f9294', cB: '#3a3d40', cC: '#e4e2dc', seed: 143, glsl: /* glsl */ `
col=cA; float hh=.4; for(int i=0;i<4;i++){ vec3 w=worley(warp(uv+.13*float(i),ivec2(90),.006,S+i),ivec2(110+i*26),S+i*7); float on=step(.35,fract(w.z*7.3+float(i)*.37)); float e=ss(.02,.09,w.y-w.x)*on; vec3 c=w.z<.34?cB:(w.z<.68?cC:mix(cA,vec3(.36,.29,.22),step(.88,w.z))); col=mix(col,c,e*.92); hh=mix(hh,.45+.1*float(i),e);} h=hh; rough=.08+.03*fbm(uv,ivec2(5,5),3,S); metal=0.;` },
  acousticOld: { size: [0.61, 0.61], res: [1024, 1024], relief: 0.003, cA: '#e2ddd0', cB: '#b9b19f', seed: 147, glsl: /* glsl */ `
float f=fbm(uv,ivec2(30,30),4,S); float p=ss(.62,.72,fbm(uv,ivec2(70,70),3,S+3)); float st=ss(.62,.8,fbm(uv,ivec2(2,2),5,S+5)); col=mix(cA,cB,st*.8)*(.93+.1*f); col*=1.-.55*p; h=.7-.6*p+.1*f; rough=.95; metal=0.;` },
  wallpaperOld: { size: [0.53, 0.53], res: [1024, 1024], relief: 0.0002, cA: '#dcd3bb', cB: '#b7a67f', cC: '#8f9a78', seed: 149, glsl: /* glsl */ `
float st=ss(.44,.46,abs(fract(uv.x*6.)-.5)); vec2 p=uv*vec2(3.,3.); p.y+=.5*mod(floor(p.x),2.); vec2 f=fract(p)-.5; float a=atan(f.y,f.x),r=length(f); float fl=1.-ss(.0,.015,r-.13*(.7+.3*cos(a*5.))); float lf=1.-ss(0.,.012,length(vec2(abs(f.x)-.17,(f.y+.17)*1.9))-.07);
float age=fbm(uv,ivec2(3,3),5,S); col=cA*(.92+.1*age); col=mix(col,cB,st*.45); col=mix(col,vec3(.42,.2,.16),fl*.6); col=mix(col,cC*.7,lf*.55); h=.5; rough=.8; metal=0.;` },
  plain: { size: [1, 1], res: [256, 256], relief: 0.0001, cA: '#ffffff', seed: 151, glsl: /* glsl */ `float f=fbm(uv,ivec2(30,30),3,S); col=cA; h=f; rough=k.x+.06*(f-.5); metal=0.;`, k: [0.5, 0, 0, 0] },
} satisfies Record<string, Recipe>

/** The old plywood once it has been scraped flat and vacuumed, ready for new boards: little glue and hardly any dust left */
const subfloorSwept: Recipe = { ...BASE.subfloorOld, cA: '#b99b70', glsl: BASE.subfloorOld.glsl.replace('ss(.25,.75,arc)*.85', 'ss(.25,.75,arc)*.3').replace('ss(.44,.72,du)*.72', 'ss(.44,.72,du)*.1') }
export const RECIPES = { ...BASE, subfloorSwept, ...basementRecipes, ...bathroomRecipes, ...kitchenRecipes, ...deckingRecipes, ...exteriorRecipes, ...addonRecipes }
export type RecipeName = keyof typeof RECIPES
