import * as THREE from 'three'
import { BlendFunction, Effect } from 'postprocessing'

/** AgX tone curve (same constants three.js and Blender use) with a light print look, vignette and fine grain. */
export const FILM_GLSL = /* glsl */ `
const mat3 R20=mat3(vec3(.6274,.0691,.0164),vec3(.3293,.9195,.0880),vec3(.0433,.0113,.8956));
const mat3 R20i=mat3(vec3(1.6605,-.1246,-.0182),vec3(-.5876,1.1329,-.1006),vec3(-.0728,-.0083,1.1187));
const mat3 AI=mat3(vec3(.856627153315983,.137318972929847,.11189821299995),vec3(.0951212405381588,.761241990602591,.0767994186031903),vec3(.0482516061458583,.101439036467562,.811302368396859));
const mat3 AO_=mat3(vec3(1.1271005818144368,-.1413297634984383,-.14132976349843826),vec3(-.11060664309660323,1.157823702216272,-.11060664309660294),vec3(-.016493938717834573,-.016493938717834257,1.2519364065950405));
vec3 agxCurve(vec3 x){ vec3 x2=x*x,x4=x2*x2; return 15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232; }
vec3 film(vec3 c,float exposure,float contrast,float sat_){
  c=max(R20*(c*exposure*vec3(.955,1.,1.085)),0.); c=AI*c; c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.,1.); c=agxCurve(c);
  c=pow(max(c,0.),vec3(contrast)); float l=dot(c,vec3(.2126,.7152,.0722)); c=l+(c-l)*sat_;
  c=AO_*c; c=pow(max(c,0.),vec3(2.2)); return clamp(R20i*c,0.,1.); }`

export class FilmEffect extends Effect {
  constructor() {
    super('FilmEffect', /* glsl */ `uniform float exposure,contrast,satur,vig,grain,fade; uniform vec3 fadeColor; ${FILM_GLSL}
      float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
        vec2 q=(uv-.5)*vec2(min(aspect,1.8)/1.6,1.); float v=1.-vig*smoothstep(.25,.95,length(q)*1.25);
        vec3 c=film(inputColor.rgb*v,exposure,contrast,satur);
        c+=(hash12(gl_FragCoord.xy)-.5)*grain*(1.-abs(2.*dot(c,vec3(.333))-1.)*.6);
        outputColor=vec4(mix(clamp(c,0.,1.),fadeColor,fade),1.); }`, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, THREE.Uniform>([
        ['exposure', new THREE.Uniform(1)], ['contrast', new THREE.Uniform(1.16)], ['satur', new THREE.Uniform(1.1)], ['vig', new THREE.Uniform(0.26)], ['grain', new THREE.Uniform(0.012)],
        ['fade', new THREE.Uniform(0)], ['fadeColor', new THREE.Uniform(new THREE.Color(0, 0, 0))],
      ]),
    })
  }
  set exposure(v: number) { this.uniforms.get('exposure')!.value = v }
  set fade(v: number) { this.uniforms.get('fade')!.value = v }
}
