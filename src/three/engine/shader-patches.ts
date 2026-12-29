import * as THREE from 'three'

/**
 * One patch for every lit material on the site. It adds, on top of three's physical material:
 *  - per-instance build animation (USE_LIFE): each instance has its own time window for arriving and leaving
 *  - per-instance texture offset, so no two boards or tiles repeat
 *  - a wipe front (uWipe) for paint, drywall, plaster and dirt that spreads across a surface
 *  - box-projected room reflections, and no double-counted ambient where a probe grid already supplies it
 */
export interface PatchUniforms {
  uP: THREE.IUniform<number>
  uWipe: THREE.IUniform<THREE.Vector4>
  uWipeN: THREE.IUniform<THREE.Vector4>
  uBoxMin: THREE.IUniform<THREE.Vector3>
  uBoxMax: THREE.IUniform<THREE.Vector3>
  uBoxPos: THREE.IUniform<THREE.Vector3>
  uIblDiffuse: THREE.IUniform<number>
  /** Brightens everything a room gives off by itself: bounced light, reflections, glowing parts */
  uRoomGain: THREE.IUniform<number>
}

export const LIFE_PARS = /* glsl */ `
#ifdef USE_LIFE
attribute vec4 aLife; attribute vec4 aFrom; attribute vec4 aTo; uniform float uP;
float lifeEase(float t){ return 1.-pow(1.-t,3.); }
vec3 lifeRot(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z); }
void lifeApply(inout vec3 p,out vec3 off){
  float i=clamp((uP-aLife.x)/max(1e-5,aLife.y-aLife.x),0.,1.); float o=clamp((uP-aLife.z)/max(1e-5,aLife.w-aLife.z),0.,1.);
  float e=lifeEase(i); float q=o*o; float on=step(1e-4,i)*(1.-step(.9999,o));
  p=lifeRot(p,(1.-e)*aFrom.w+q*aTo.w)*on*smoothstep(0.,.12,i)*(1.-smoothstep(.8,1.,o)); off=(1.-e)*aFrom.xyz+q*aTo.xyz;
}
#endif`

const PROJECT_LIFE = /* glsl */ `
vec4 mvPosition=vec4(transformed,1.);
#ifdef USE_INSTANCING
mvPosition=instanceMatrix*mvPosition;
#endif
#ifdef USE_LIFE
mvPosition.xyz+=lifeOff;
#endif
mvPosition=modelViewMatrix*mvPosition;
gl_Position=projectionMatrix*mvPosition;`

export function patchVertex(shader: { vertexShader: string }) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${LIFE_PARS}\n#ifdef USE_LIFE_UV\nattribute vec2 aUv;\n#endif\nvarying vec3 vWipePos;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWipePos=(modelMatrix*vec4(position,1.)).xyz;\n#ifdef USE_LIFE\nvec3 lifeOff; lifeApply(transformed,lifeOff);\n#endif`)
    .replace('#include <project_vertex>', PROJECT_LIFE)
    .replace('#include <worldpos_vertex>', /* glsl */ `
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
vec4 worldPosition=vec4(transformed,1.);
#ifdef USE_INSTANCING
worldPosition=instanceMatrix*worldPosition;
#endif
#ifdef USE_LIFE
worldPosition.xyz+=lifeOff;
#endif
worldPosition=modelMatrix*worldPosition;
#endif`)
    .replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_LIFE_UV\n#ifdef USE_MAP\nvMapUv+=aUv;\n#endif\n#ifdef USE_NORMALMAP\nvNormalMapUv+=aUv;\n#endif\n#ifdef USE_ROUGHNESSMAP\nvRoughnessMapUv+=aUv;\n#endif\n#ifdef USE_METALNESSMAP\nvMetalnessMapUv+=aUv;\n#endif\n#ifdef USE_AOMAP\nvAoMapUv+=aUv;\n#endif\n#endif`)
}

/** uWipe: xyz = direction (world), w = front position along it. Negative side of the front is kept. */
export const WIPE_FRAG = /* glsl */ `
#ifdef USE_WIPE
{ float wd=dot(vWipePos,uWipe.xyz)-uWipe.w; vec3 wq=vWipePos*uWipeN.x; float wn=sin(wq.x*3.1+wq.z*2.3+sin(wq.y*2.7)*1.3)*.5+sin(wq.y*7.3+wq.x*5.1+wq.z*6.7)*.25+sin(wq.x*17.+wq.y*13.+wq.z*19.)*.12;
if(wd+wn*uWipeN.y>0.) discard; }
#endif`

export function patchFragment(shader: { fragmentShader: string }) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vWipePos;\n#ifdef USE_WIPE\nuniform vec4 uWipe; uniform vec4 uWipeN;\n#endif\nuniform vec3 uBoxMin,uBoxMax,uBoxPos; uniform float uIblDiffuse,uRoomGain;`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${WIPE_FRAG}`)
    // A room's materials always read the room's own probes, clamped to its box: reveals, wells and wall tops just outside it would turn black otherwise. Outdoor materials live on sky light alone.
    .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/if \( isInsideLightProbeGrid.*;/, `
#ifdef USE_BOXENV
if ( distance( probesMin[ i ], uBoxMin ) < .01 ) probeGrid = UNROLLED_LOOP_INDEX;
#endif`).replace('irradiance += getLightProbeGridIrradiance(', 'irradiance += uRoomGain * getLightProbeGridIrradiance('))
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uRoomGain;')
    .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment
      .replace('return PI * envMapColor.rgb * envMapIntensity;', 'return PI * envMapColor.rgb * envMapIntensity * uIblDiffuse;')
      .replace('vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );', /* glsl */ `
#ifdef USE_BOXENV
{ vec3 wp=cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz; vec3 ra=(uBoxMax-wp)/reflectVec, rb=(uBoxMin-wp)/reflectVec; vec3 rm=max(ra,rb); float t=min(min(rm.x,rm.y),rm.z);
  vec3 inside=step(uBoxMin-.05,wp)*step(wp,uBoxMax+.05); if(inside.x*inside.y*inside.z>.5&&t>0.) reflectVec=normalize(mix(wp+reflectVec*t-uBoxPos,reflectVec,roughness*roughness)); }
#endif
vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) ); envMapColor.rgb *= uRoomGain;`))
}

/** Shadow passes have to run the same instance animation and wipe, or shadows would show parts that are not there. */
export function lifeDepthMaterial(uP: THREE.IUniform<number>): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial()
  m.defines = { USE_LIFE: '' }
  m.onBeforeCompile = (s) => {
    s.uniforms.uP = uP
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${LIFE_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvec3 lifeOff; lifeApply(transformed,lifeOff);`)
      .replace('#include <project_vertex>', PROJECT_LIFE)
  }
  m.customProgramCacheKey = () => 'life-depth'
  return m
}
export function wipeDepthMaterial(u: { uWipe: THREE.IUniform; uWipeN: THREE.IUniform }): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial()
  m.defines = { USE_WIPE: '' }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWipePos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWipePos=(modelMatrix*vec4(position,1.)).xyz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWipePos; uniform vec4 uWipe; uniform vec4 uWipeN;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${WIPE_FRAG}`)
  }
  m.customProgramCacheKey = () => 'wipe-depth'
  return m
}
