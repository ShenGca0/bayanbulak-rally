// Tiling noise textures, generated once on the GPU. 2D (cloud weather map, fog wisps) and 3D (cloud erosion).
import * as THREE from 'three';
import { pass, draw, target } from './fsq.js';

const COMMON = /* glsl */`
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.103,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn(vec3 p,float per){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  vec3 a=mod(i,per),b=mod(i+1.,per);
  return mix(mix(mix(h13(a),h13(vec3(b.x,a.y,a.z)),f.x),mix(h13(vec3(a.x,b.y,a.z)),h13(vec3(b.x,b.y,a.z)),f.x),f.y),
             mix(mix(h13(vec3(a.x,a.y,b.z)),h13(vec3(b.x,a.y,b.z)),f.x),mix(h13(vec3(a.x,b.y,b.z)),h13(b),f.x),f.y),f.z);}
float worley(vec3 p,float per){vec3 i=floor(p),f=fract(p);float d=1.;
  for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 g=vec3(x,y,z),o2=h33(mod(i+g,per));vec3 r=g+o2-f;d=min(d,dot(r,r));}
  return 1.-sqrt(d);}
`;

const F2 = COMMON + /* glsl */`
float fbm(vec2 uv,float f,int n,float z){float s=0.,a=.5,t=0.;for(int i=0;i<8;i++){if(i>=n)break;s+=a*vn(vec3(uv*f,z),f);t+=a;a*=.55;f*=2.;}return s/t;}
void main(){
  vec2 u=vUv;
  float r=fbm(u,6.,6,.5);
  float w=worley(vec3(u*9.,.5),9.)*.62+worley(vec3(u*19.,1.5),19.)*.26+worley(vec3(u*39.,2.5),39.)*.12;
  float b=fbm(u,17.,5,3.5);
  vec2 q=u+vec2(fbm(u,4.,4,7.5),fbm(u,4.,4,9.5))*.14;
  float st=fbm(vec2(q.x,q.y),10.,6,11.5);
  o=vec4(clamp((r-.5)*1.9+.5,0.,1.),clamp((w-.45)*1.7+.5,0.,1.),clamp((b-.5)*1.9+.5,0.,1.),clamp((st-.5)*2.2+.5,0.,1.));
}`;

const F3 = COMMON + /* glsl */`
uniform float uZ;
void main(){
  vec3 p=vec3(vUv,uZ);
  float w=worley(p*4.,4.)*.62+worley(p*8.,8.)*.26+worley(p*16.,16.)*.12;
  float n=vn(p*8.,8.)*.55+vn(p*16.,16.)*.3+vn(p*32.,32.)*.15;
  o=vec4(clamp((w-.45)*1.8+.5,0.,1.),n,0,1);
}`;

export function makeNoise(renderer) {
  const n2 = target(512, 512, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
  const m2 = pass(F2); draw(renderer, m2, n2); m2.dispose();
  const n3 = new THREE.WebGL3DRenderTarget(48, 48, 48, { depthBuffer: false });
  const t = n3.texture; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  const m3 = pass(F3, { uZ: { value: 0 } });
  for (let i = 0; i < 48; i++) { m3.uniforms.uZ.value = (i + .5) / 48; draw(renderer, m3, n3, i); }
  m3.dispose();
  return { n2: n2.texture, n3: n3.texture, rt2: n2, rt3: n3 };
}
