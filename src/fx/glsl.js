// Shared GLSL for the fx module: lighting seen by particles (sun, sky ambient, the car's lamps), noise, fog, depth fade.
import * as THREE from 'three';

// The sky module (when bundled) patches THREE.ShaderChunk; its terrain sun map and tunnel test are reused
// per particle. Built at material-construction time so the include only appears when the chunk exists.
export const hasSky = () => !!THREE.ShaderChunk.sky_common;
export const lightPars = () => /* glsl */`
${hasSky() ? '#define USE_SKY\n#include <sky_common>\nuniform vec4 uSkyLamp;' : ''}
uniform vec3 uSunDirW;   // towards the dominant celestial light
uniform vec3 uSunRad;    // irradiance / PI (radiance of a white card facing the light)
uniform vec3 uAmbUp;     // ambient radiance from the upper hemisphere (lights in the scene)
uniform vec3 uAmbDn;
uniform float uEnvK;     // weight of the sky PMREM irradiance
uniform float uEnvLod;
#ifdef USE_ENVAMB
uniform samplerCube uEnv;
#endif
uniform vec4 uSpotPos[3];  // xyz position, w range
uniform vec4 uSpotDir[3];  // xyz direction, w decay
uniform vec3 uSpotCol[3];  // colour * intensity
uniform vec2 uSpotCone[3]; // cos outer, cos inner
uniform vec3 uRearPos; uniform vec3 uRearCol; uniform float uRearRange;
uniform float uFlash;

// x = share of direct light reaching p (mountain and cloud shadow), y = how far inside the tunnel p is
vec2 fxSunVis(vec3 p){
  vec2 r=vec2(1.,0.);
  #ifdef USE_SKY
  if(uSkyMapInfo.w>.5){
    vec4 m=textureLod(uSkyMap,p.xz*uSkyMapInfo.x+.5,0.);
    float t=skyTunnel(p).x;
    r=vec2(smoothstep(-5.,9.,p.y-m.r)*m.g*(1.-t),t);
  }
  #endif
  return r;
}
vec3 fxTunnelAmb(float t){
  #ifdef USE_SKY
  return uSkyLamp.rgb*uSkyLamp.w*(t*.3183);
  #else
  return vec3(0.);
  #endif
}
vec3 skyAmbientUp(){
  vec3 a=uAmbUp;
  #ifdef USE_ENVAMB
  a+=textureLod(uEnv,vec3(0.,1.,0.),uEnvLod).rgb*uEnvK;
  #endif
  return a+vec3(.55,.6,.75)*uFlash;
}
vec3 skyAmbientDn(){
  vec3 a=uAmbDn;
  #ifdef USE_ENVAMB
  a+=textureLod(uEnv,vec3(0.,-1.,0.),uEnvLod).rgb*uEnvK;
  #endif
  return a+vec3(.25,.27,.32)*uFlash;
}
// irradiance from the head lamps and the rear lamp at world point p
vec3 lampIrr(vec3 p){
  vec3 E=vec3(0.);
  for(int i=0;i<3;i++){
    vec3 L=p-uSpotPos[i].xyz; float d=length(L); if(d>uSpotPos[i].w) continue;
    float c=dot(L/max(d,1e-3),uSpotDir[i].xyz);
    float cone=smoothstep(uSpotCone[i].x,uSpotCone[i].y,c);
    cone*=cone*cone;
    float w=clamp(1.-pow(d/uSpotPos[i].w,4.),0.,1.);
    E+=uSpotCol[i]*(cone*w*w/max(pow(d,uSpotDir[i].w),12.));
  }
  vec3 R=p-uRearPos; float dr=length(R); float wr=clamp(1.-pow(dr/uRearRange,4.),0.,1.);
  E+=uRearCol*(wr*wr/max(dr*dr,2.));
  return E;
}
`;

export const NOISE = /* glsl */`
float fxHash(float n){return fract(sin(n)*43758.5453123);}
float fxH3(vec3 p){p=fract(p*.3183099+vec3(.1,.17,.13));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float fxN3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(fxH3(i),fxH3(i+vec3(1,0,0)),f.x),mix(fxH3(i+vec3(0,1,0)),fxH3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(fxH3(i+vec3(0,0,1)),fxH3(i+vec3(1,0,1)),f.x),mix(fxH3(i+vec3(0,1,1)),fxH3(i+vec3(1,1,1)),f.x),f.y),f.z);}
// cheap divergence-ish swirl used for particle turbulence
vec3 fxSwirl(vec3 p){
  return vec3(sin(p.y*1.31+p.z*.73)+.5*sin(p.z*2.17+p.y*.41),
              .6*sin(p.z*1.13+p.x*.89)+.3*sin(p.x*2.03),
              sin(p.x*1.07+p.y*.97)+.5*sin(p.y*1.93+p.x*.57));
}
`;

// Soft-particle depth: the sky module's previous-frame linear view depth (metres in r).
export const DEPTH_PARS = /* glsl */`
#ifdef USE_DEPTH
uniform sampler2D uDepth;
uniform vec4 uDepthPrm; // 1/width, 1/height of the target being drawn
float fxSceneZ(){ return texture2D(uDepth,gl_FragCoord.xy*uDepthPrm.xy).r; }
#endif
`;

// Fog through the engine's (possibly overridden) fog chunks. Alpha-blended materials apply it before premultiplying.
export const FOG_OUT = /* glsl */`
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
`;
