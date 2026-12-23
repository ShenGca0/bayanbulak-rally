// weatherize(mat,{snow:1,wet:1,snowUp:.55}) — makes any MeshStandard/PhysicalMaterial darken+gloss when wet and collect snow on up-facing surfaces. Chainable with existing onBeforeCompile.
import {U} from './env.js';
export function weatherize(mat,{snow=1,wet=1,snowUp=.55,mask=''}={}){const prev=mat.onBeforeCompile,pk=mat.customProgramCacheKey?.bind(mat);
 mat.onBeforeCompile=function(sh,r){prev?.call(this,sh,r);Object.assign(sh.uniforms,{uWet:U.uWet,uSnow:U.uSnow,uTunnel:U.uTunnel});
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWxW;varying vec3 vWxN;').replace('#include <project_vertex>',`#include <project_vertex>
   {vec4 wp=vec4(transformed,1.);vec3 wn=objectNormal;
   #ifdef USE_INSTANCING
   wp=instanceMatrix*wp;wn=mat3(instanceMatrix)*wn;
   #endif
   vWxW=(modelMatrix*wp).xyz;vWxN=normalize(mat3(modelMatrix)*wn);}`);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 vWxW;varying vec3 vWxN;uniform float uWet,uSnow;float wxH(vec2 p){p=fract(p*vec2(.1031,.103));p+=dot(p,p.yx+33.33);return fract(p.x*p.y);}float wxN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wxH(i),wxH(i+vec2(1,0)),f.x),mix(wxH(i+vec2(0,1)),wxH(i+vec2(1,1)),f.x),f.y);}float wxS;`)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   {float w=uWet*${wet.toFixed(2)};diffuseColor.rgb*=mix(1.,.62,w);roughnessFactor=mix(roughnessFactor,min(roughnessFactor,.28),w*.8);
   float n=wxN(vWxW.xz*2.3)*.6+wxN(vWxW.xz*9.)*.4;wxS=${snow.toFixed(2)}*smoothstep(1.-uSnow*1.05,1.25-uSnow,smoothstep(${snowUp.toFixed(2)}-.25,${snowUp.toFixed(2)}+.3,normalize(vWxN).y)*.75+n*.35)*step(.01,uSnow)${mask?`*(${mask})`:''};
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.9,.96),wxS);roughnessFactor=mix(roughnessFactor,.85,wxS);}`)};
 mat.customProgramCacheKey=()=>(pk?pk():'')+`wx${snow}${wet}${snowUp}${mask.length}`;return mat}
