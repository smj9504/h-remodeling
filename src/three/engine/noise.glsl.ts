/** Tileable noise. Every function takes an integer period so textures repeat without seams. */
export const NOISE = /* glsl */ `
precision highp float;
precision highp int;
uvec3 pcg3(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 h3(ivec2 p,int s){ return vec3(pcg3(uvec3(ivec3(p,s)+ivec3(7919))))*(1.0/4294967295.0); }
ivec2 pmod(ivec2 p,ivec2 m){ return ((p%m)+m)%m; }
float vnoise(vec2 p,ivec2 per,int s){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  float a=h3(pmod(i,per),s).x,b=h3(pmod(i+ivec2(1,0),per),s).x,c=h3(pmod(i+ivec2(0,1),per),s).x,d=h3(pmod(i+ivec2(1,1),per),s).x;
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float gdot(ivec2 i,vec2 f,ivec2 per,int s){ float a=h3(pmod(i,per),s).x*6.2831853; return dot(vec2(cos(a),sin(a)),f); }
float gnoise(vec2 p,ivec2 per,int s){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); vec2 u=f*f*f*(f*(f*6.-15.)+10.);
  return .5+.7*mix(mix(gdot(i,f,per,s),gdot(i+ivec2(1,0),f-vec2(1,0),per,s),u.x),mix(gdot(i+ivec2(0,1),f-vec2(0,1),per,s),gdot(i+ivec2(1,1),f-vec2(1,1),per,s),u.x),u.y); }
/* uv in 0..1, per = base cells per tile */
float fbm(vec2 uv,ivec2 per,int oct,int s){ float a=.5,r=0.,n=0.; for(int i=0;i<oct;i++){ r+=a*gnoise(uv*vec2(per),per,s+i*17); n+=a; a*=.5; per*=2; } return r/n; }
float ridged(vec2 uv,ivec2 per,int oct,int s){ float a=.5,r=0.,n=0.; for(int i=0;i<oct;i++){ float g=1.-abs(gnoise(uv*vec2(per),per,s+i*17)*2.-1.); r+=a*g*g; n+=a; a*=.5; per*=2; } return r/n; }
/* x=F1, y=F2, z=cell random */
vec3 worley(vec2 uv,ivec2 per,int s){ vec2 p=uv*vec2(per); ivec2 i=ivec2(floor(p)); vec2 f=fract(p); float d1=9.,d2=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 o=ivec2(x,y); vec3 h=h3(pmod(i+o,per),s); vec2 r=vec2(o)+h.xy-f; float d=dot(r,r); if(d<d1){d2=d1;d1=d;id=h.z;}else if(d<d2)d2=d; }
  return vec3(sqrt(d1),sqrt(d2),id); }
vec2 warp(vec2 uv,ivec2 per,float amt,int s){ return uv+amt*(vec2(fbm(uv,per,4,s),fbm(uv,per,4,s+91))-.5); }
float sat(float x){return clamp(x,0.,1.);} 
float ss(float a,float b,float x){return smoothstep(a,b,x);} 
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
`
