/**
 * Flat-sawn wood: growth rings are the contour lines of a stretched height field, which gives cathedral
 * arches; between them run fine fibres and dark open pores. k = [ring count, waviness, arch strength, contrast]
 */
export const WOOD = /* glsl */ `
vec2 q=uv; float bend=(fbm(uv,ivec2(2,2),3,S+3)-.5)*k.y;
float v=uv.y+bend; float con=k.w>0.?k.w:1.;
float field=v*floor(k.x)+(fbm(vec2(uv.x,uv.y+bend*.6),ivec2(1,4),3,S+9)-.5)*k.z*4.+(gnoise(vec2(uv.x*7.,uv.y*60.),ivec2(7,60),S+12)-.5)*.10;
float wob=.35*gnoise(vec2(field*.7,uv.x*2.),ivec2(64,2),S+14); float rf=fract(field+wob);
float ring=ss(0.,.62,rf)*(1.-ss(.86,1.,rf)); float dens=.35+.65*vnoise(vec2(field*.9+3.,uv.x*3.),ivec2(64,3),S+15);
float broad=fbm(vec2(uv.x,v),ivec2(1,5),4,S+5);
float fib=fbm(vec2(uv.x,uv.y+bend),ivec2(7,300),4,S+21);
float fib2=fbm(vec2(uv.x,uv.y+bend),ivec2(22,820),2,S+31);
float pore=ss(.60,.80,fbm(vec2(uv.x,uv.y+bend),ivec2(26,560),2,S+41))*ss(.15,.9,ring*dens+.18);
float t=.42*broad+.30*ring*dens*con+.34*(fib-.5)+.12;
col=mix(cA,cB,sat(t*1.2-.05)); col=mix(col,cC,sat(pore*.42+ring*ring*dens*.20)*con);
col*=1.+.14*(fib2-.5)+.08*(broad-.5);
h=.55+.25*(fib2-.5)-.45*pore; rough=mix(.44,.60,fib)+.10*pore; metal=0.;
`
