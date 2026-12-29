import * as THREE from 'three'
import { NOISE } from './noise.glsl'

export interface SkyState { sunDir: THREE.Vector3; /** 0 = golden hour, 1 = high day */ day: number; /** 0..1, 1 = after sunset */ dusk: number; cloud: number }

/** Procedural sky dome with sun glow, soft clouds and a hazy Mid-Atlantic tree line. Also lights the scene. */
export class Sky {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  constructor(radius = 260) {
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 40), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { sunDir: { value: new THREE.Vector3(0.4, 0.5, 0.5) }, day: { value: 1 }, dusk: { value: 0 }, cloud: { value: 0.5 }, trees: { value: 1 } },
      vertexShader: `varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: /* glsl */ `varying vec3 vD; uniform vec3 sunDir; uniform float day,dusk,cloud,trees; ${NOISE}
      void main(){ vec3 d=normalize(vD); float y=d.y; float mu=max(dot(d,sunDir),0.);
        vec3 zen=mix(vec3(.16,.27,.50),vec3(.105,.235,.56),day), hor=mix(vec3(1.05,.68,.42),vec3(.62,.76,.92),day);
        zen=mix(zen,vec3(.018,.032,.085),dusk); hor=mix(hor,vec3(.34,.20,.22),dusk);
        float h=1.-exp(-max(y,0.)*3.4); vec3 c=mix(hor,zen,h)*1.15; vec3 sunC=mix(vec3(1.,.55,.25),vec3(1.,.93,.82),day);
        c+=sunC*(pow(mu,6.)*.22+pow(mu,48.)*.55+pow(mu,900.)*7.)*(1.-.85*dusk);
        if(y>.015){ vec2 q=d.xz/(y+.16)*.11+.5; float n=fbm(fract(q*.5),ivec2(5,5),6,3); float n2=fbm(fract(q*.5+.21),ivec2(9,9),5,17); float k=ss(.50-.1*cloud,.74,n*.72+n2*.32)*cloud*ss(.015,.2,y);
          vec3 cc=mix(mix(hor,vec3(1.)*1.35,.6*day+.25),hor*1.25,ss(.55,.85,n)*.55)*(1.-.8*dusk); c=mix(c,cc+sunC*pow(mu,8.)*.35*(1.-dusk),k*.86); }
        float a=atan(d.z,d.x)/6.2831853+.5; float r1=.040+.05*fbm(vec2(a,.2),ivec2(26,1),5,7), r2=.026+.034*fbm(vec2(a,.6),ivec2(48,1),5,27);
        vec3 far=mix(vec3(.17,.22,.17),hor,.42)*mix(1.,.16,dusk), near=mix(vec3(.050,.075,.028),vec3(.11,.085,.03),ss(.45,.7,fbm(vec2(a,y*3.),ivec2(60,6),3,9)))*mix(1.,.14,dusk);
        near*=.55+.9*fbm(vec2(a,y*2.+.1),ivec2(260,26),4,11);
        c=mix(c,far,ss(.002,-.002,y-r1)*trees); c=mix(c,near*1.5,ss(.0015,-.0015,y-r2)*trees);
        // Distant lawns and fields: muted, patchy, and hazy towards the horizon. This is also the light that comes up from below, so it has to stay close to neutral.
        if(y<0.){ float n=fbm(vec2(a,-y*2.2),ivec2(34,9),4,31), m=fbm(vec2(a,-y*1.3+.4),ivec2(9,4),3,37);
          vec3 g=mix(mix(vec3(.092,.099,.052),vec3(.132,.123,.078),ss(.35,.7,m)),vec3(.062,.070,.036),ss(.52,.75,n)*.6)*mix(1.,.13,dusk)*(.55+.45*day);
          g=mix(g,near*1.2+vec3(.05),exp(y*16.)*.55); c=mix(c,g+hor*.012,ss(0.,-.012,y)); }
        gl_FragColor=vec4(c,1.); }`,
    }))
    this.mesh.name = 'sky'; this.mesh.frustumCulled = false; this.mesh.renderOrder = -10
  }
  set(s: SkyState) {
    const u = this.mesh.material.uniforms
    u.sunDir.value.copy(s.sunDir).normalize(); u.day.value = s.day; u.dusk.value = s.dusk; u.cloud.value = s.cloud
  }
}
