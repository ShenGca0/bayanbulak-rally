// Shared uniforms and GLSL used by terrain, road, tunnel and roadside materials.
import * as THREE from 'three';
import {BORE_W,BORE_WALL,BORE_TOP} from './common.js';

/** the woods seen from above. r: how closed the stand is, g: single crowns. Filled by the trees (src/props/trees.js), read by the ground under them */
export function woodMap(n,data){const t=new THREE.DataTexture(data,n,n,THREE.RGFormat);if(n>1){t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.anisotropy=8}t.unpackAlignment=1;t.needsUpdate=true;return t}
export const TU={ // live uniforms owned by the terrain module
  uSunMask:{value:null},uSunMaskK:{value:0},uViewPos:{value:new THREE.Vector3()},uCarFwd:{value:new THREE.Vector3(0,0,1)},uLights:{value:0},uWoodS:{value:new THREE.Vector2(150,260)},uWood:{value:woodMap(1,new Uint8Array(4))},
  uMouth:{value:[new THREE.Vector4(1e6,0,1e6,0),new THREE.Vector4(1e6,0,1e6,0)]},uMouthT:{value:[new THREE.Vector2(),new THREE.Vector2()]}};

/** mountain shadow: gSunVis scales every directional light */
export const SUN_PARS=/*glsl*/`
uniform sampler2D uSunMask;uniform float uSunMaskK;float gSunVis=1.0;
void terrSun(vec3 wp){
  vec2 uv=(wp.xz+5120.0)/10240.0;
  if(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0){gSunVis=1.0;return;}
  float k=uSunMaskK*smoothstep(70.0,300.0,distance(cameraPosition,wp));
  gSunVis=mix(1.0,textureLod(uSunMask,uv,0.0).r,k);
}
`;
export function patchSun(sh){
  Object.assign(sh.uniforms,{uSunMask:TU.uSunMask,uSunMaskK:TU.uSunMaskK});
  const chunk=THREE.ShaderChunk.lights_fragment_begin
    .split('getDirectionalLightInfo( directionalLight, directLight );').join('getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= gSunVis;')
    .split('getSunLightInfo( sunLight, directLight );').join('getSunLightInfo( sunLight, directLight ); directLight.color *= gSunVis;');
  sh.fragmentShader=sh.fragmentShader.replace('#include <lights_fragment_begin>',chunk);
}

export const NOISE_PARS=/*glsl*/`
float th21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float tvn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(th21(i),th21(i+vec2(1,0)),f.x),mix(th21(i+vec2(0,1)),th21(i+vec2(1,1)),f.x),f.y);}
`;

export const BORE_GLSL=/*glsl*/`
uniform vec4 uMouth[2];uniform vec2 uMouthT[2];
bool inBore(vec3 p){
  for(int i=0;i<2;i++){
    vec2 r=p.xz-uMouth[i].xz;if(dot(r,r)>900.0)continue;
    vec2 t=uMouthT[i];float u=dot(r,t),v=dot(r,vec2(-t.y,t.x)),a=abs(v)/${(BORE_W+.12).toFixed(2)};
    if(u>-7.0&&u<12.0&&a<1.0){float top=${BORE_WALL.toFixed(2)}+${(BORE_TOP-BORE_WALL+.15).toFixed(2)}*sqrt(1.0-a*a);float y=p.y-uMouth[i].y;if(y<top&&y>-4.0)return true;}
  }
  return false;
}
`;
