import type { Recipe } from '../engine/recipe-types'

/** Surfaces used only by this scene. Same format as engine/recipes.ts. */
export const bathroomRecipes = {
  /** Polished greige stone-look porcelain: soft clouds, feathery pale brushing in two directions, sparse rust veins. k.x = gloss, k.y = vein amount */
  porcelain: { size: [2.4, 2.4], res: [2048, 2048], relief: 0.00004, cA: '#c6bcae', cB: '#a2978a', cC: '#ebe5dc', k: [0.085, 1, 0, 0], seed: 301, glsl: /* glsl */ `
vec2 r=vec2(uv.x+uv.y,uv.y*2.-uv.x),t=vec2(uv.x*2.-uv.y,uv.x+uv.y); float cloud=fbm(warp(uv,ivec2(3,3),.16,S),ivec2(3,4),6,S+2),mot=fbm(warp(uv,ivec2(8,8),.05,S+3),ivec2(13,11),5,S+4);
float f1=fbm(warp(r,ivec2(6,6),.13,S+5),ivec2(6,36),5,S+8),f2=fbm(warp(t,ivec2(5,5),.15,S+15),ivec2(6,30),5,S+18); float pa=ss(.42,.66,fbm(uv,ivec2(5,5),4,S+22)),pb=ss(.40,.64,fbm(uv,ivec2(4,6),4,S+25));
float br=ss(.51,.78,f1*.8+mot*.2)*pa+ss(.51,.78,f2*.8+mot*.2)*pb; float dk=ss(.55,.8,1.-f2)*pa*.6+ss(.58,.8,1.-f1)*pb*.5;
float v=pow(ridged(warp(r,ivec2(4,4),.17,S+31),ivec2(2,5),5,S+33),11.)*ss(.46,.62,fbm(uv,ivec2(3,3),3,S+36)); float hv=pow(ridged(warp(t,ivec2(5,5),.13,S+41),ivec2(3,8),4,S+43),18.)*ss(.45,.6,fbm(uv,ivec2(4,3),3,S+46));
col=mix(cB,cA,sat(.02+ss(.28,.70,cloud*.7+mot*.3))); col=mix(col,cC,sat(br*.40)); col*=1.-.20*sat(dk); col=mix(col,cC*1.02,sat(hv*.22)*k.y); col=mix(col,vec3(.20,.125,.075),sat(v*.8)*k.y); col*=.97+.06*fbm(uv,ivec2(180,180),2,S+50);
h=.5; rough=k.x+.03*mot; metal=0.;` },
  /** Combed thinset */
  thinset: { size: [1.2, 1.2], res: [512, 512], relief: 0.006, cA: '#a9a49b', cB: '#8b867d', seed: 321, glsl: /* glsl */ `
float b=fbm(uv,ivec2(3,2),2,S); float l=uv.y*46.+uv.x*4.+3.4*sin(6.28318*(uv.x+b*.5))+1.2*sin(6.28318*(uv.x*3.+uv.y*2.)); float rg=ss(.1,.55,abs(fract(l)-.5)*2.); float n=fbm(uv,ivec2(70,70),3,S+3); float bare=ss(.60,.72,fbm(uv,ivec2(5,5),4,S+7));
col=mix(cB,cA,rg)*(.84+.28*n); h=rg*(1.-.6*bare)*.8+.2*n; rough=.93; metal=0.;` },
  /** Cement backer board with taped, thinset-filled seams (3x5 ft sheets on the short side) */
  cementBoard: { size: [1.524, 0.9144], res: [1024, 512], relief: 0.0012, cA: '#9b9a95', cB: '#86857f', cC: '#b9b6ae', seed: 323, glsl: /* glsl */ `
float n=fbm(uv,ivec2(5,4),5,S)-.5,f=fbm(uv,ivec2(150,90),3,S+3); vec2 e=min(uv,1.-uv)*vec2(1.524,.9144); float sm=1.-ss(.03,.042,min(e.x,e.y)+n*.02); vec2 g=fract(uv*vec2(5.,3.)+.5)-.5; float sc=1.-ss(.012,.016,length(g*vec2(.305,.305)));
vec2 m=abs(fract(uv*vec2(280.,168.))-.5); float mesh=ss(.36,.46,max(m.x,m.y)); col=mix(cB,cA,ss(.3,.7,n+.5))*(.88+.24*f); col*=1.-.04*mesh*(1.-sm); col=mix(col,cC*(.92+.14*f),sm*.55); col=mix(col,vec3(.12),sc*(1.-sm)*.8); h=.5+.2*sm+.18*f-.05*mesh; rough=.94; metal=0.;` },
  /** Roller-applied liquid waterproofing */
  membrane: { size: [1.2, 1.2], res: [512, 512], relief: 0.0012, cA: '#3f8f8b', cB: '#2f7472', seed: 325, glsl: /* glsl */ `
float o=fbm(uv,ivec2(75,60),3,S); float st=fbm(vec2(uv.x,uv.y),ivec2(9,2),3,S+4); float n=fbm(uv,ivec2(5,5),5,S+6); col=mix(cB,cA,sat(st*.7+n*.6-.1))*(.86+.26*o); h=o*.8+.2*st; rough=.36+.18*o; metal=0.;` },
  /** Terry toweling */
  terry: { size: [0.24, 0.24], res: [512, 512], relief: 0.0015, cA: '#ffffff', seed: 327, glsl: /* glsl */ `
vec2 p=warp(uv,ivec2(30,30),.008,S); vec3 a=worley(p,ivec2(92,70),S+1); float lp=1.-ss(.05,.85,a.x); float b=fbm(uv,ivec2(7,7),4,S+3),f=fbm(uv,ivec2(230,230),2,S+5); col=cA*(.74+.26*lp)*(.90+.14*b)*(.93+.14*f); h=lp*.8+.2*b; rough=1.; metal=0.;` },
  /** Swirled cast polymer: old vanity tops, shower pans and surrounds */
  castMarble: { size: [1.6, 1.6], res: [512, 512], relief: 0.0001, cA: '#ece2cf', cB: '#dccbae', cC: '#f4eee2', seed: 329, glsl: /* glsl */ `
vec2 p=warp(warp(uv,ivec2(2,3),.35,S),ivec2(5,5),.12,S+3); float a=ridged(p,ivec2(3,2),4,S+5),c=fbm(p,ivec2(3,3),5,S+7); col=mix(cA,cB,pow(a,5.)*.7*k.x); col=mix(col,cC,ss(.55,.8,c)*.6); float st=ss(.6,.85,fbm(uv,ivec2(3,4),5,S+9)); col=mix(col,col*vec3(.93,.86,.70),st*k.y); h=.5; rough=.2+.12*st; metal=0.;`, k: [1, 0.3, 0, 0] },
  /** 2 in honed marble hexagon mosaic */
  hexMarble: { size: [0.4064, 0.35195], res: [1024, 1024], relief: 0.0012, cA: '#efedea', cB: '#c4c3c3', cC: '#b9b6b0', seed: 331, glsl: /* glsl */ `
vec2 q=vec2(uv.x*8.,uv.y*4.*1.7320508),s=vec2(1.,1.7320508); vec4 c=floor(vec4(q,q-vec2(.5,.8660254))/s.xyxy)+.5; vec4 d=vec4(q-c.xy*s,q-(c.zw+.5)*s); bool b=dot(d.xy,d.xy)<dot(d.zw,d.zw); vec2 f=b?d.xy:d.zw,id=b?c.xy:c.zw+.5;
float e=.5-max(abs(f.x),dot(abs(f),vec2(.5,.8660254))); float m=ss(.016,.034,e); vec3 rn=h3(pmod(ivec2(floor(id*2.)),ivec2(16,8)),S); vec2 u=fract(uv+rn.xy); float v=pow(ridged(warp(u,ivec2(3,3),.2,S+2),ivec2(3,3),4,S+4),7.),cl=fbm(u,ivec2(6,6),4,S+6);
col=mix(cA*(.90+.12*rn.z),cB,sat(v*.75+cl*.22)); col=mix(cC*.86,col,m); h=m*.8+.1*ss(.03,.1,e); rough=mix(.9,.22,m); metal=0.;` },
  /** Hand-glazed 3x6 subway, running bond */
  subway: { size: [0.6096, 0.6096], res: [1024, 1024], relief: 0.0022, cA: '#f4f2ec', cB: '#e6e3da', cC: '#d9d5cb', seed: 333, glsl: /* glsl */ `
vec2 p=uv*vec2(4.,8.); float row=floor(p.y); p.x+=.5*mod(row,2.); vec2 c=floor(p),f=fract(p); vec3 r=h3(pmod(ivec2(c),ivec2(4,8)),S); vec2 e=min(f,1.-f)*vec2(.1524,.0762); float d=min(e.x,e.y),m=ss(.0008,.0016,d),bv=ss(.0012,.0055,d); float w=fbm(uv,ivec2(16,20),3,S+3);
col=mix(cC,mix(cA,cB,r.x*.7+.3*w),m); h=.2*m+.5*bv+.05*w+.05*(r.y-.5)*(f.x-.5)*2.; rough=mix(.85,.09,m); metal=0.;` },
  /** Snake plant leaf: +u runs up the blade */
  bladeLeaf: { size: [0.7, 0.07], res: [512, 128], relief: 0.0006, cA: '#5f7a4a', cB: '#2f4a2c', cC: '#b9b25e', seed: 335, glsl: /* glsl */ `
float b=fbm(warp(uv,ivec2(8,3),.05,S),ivec2(26,3),4,S+2); float f=fbm(uv,ivec2(6,60),3,S+4); col=mix(cB,cA,ss(.42,.62,b))*(.85+.3*f); float ed=min(uv.y,1.-uv.y); col=mix(cC,col,ss(.07,.13,ed+.02*(b-.5))); h=.5+.3*f; rough=.42+.1*f; metal=0.;` },
} satisfies Record<string, Recipe>
