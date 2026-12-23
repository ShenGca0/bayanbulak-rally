// Ballistic bits drawn as motion-blurred streaks: stones, water drops, mud clods, snow chunks, chips, grass,
// and (additive instance of the same shader) sparks.
import * as THREE from 'three';
import {Ring, quadGeo, fogShader, PREMULTIPLIED, ADDITIVE} from './ring.js';
import {lightPars, FOG_OUT} from './glsl.js';

export const BIT = {STONE: 0, DROP: 1, MUD: 2, SNOW: 3, CHIP: 4, GRASS: 5, SPARK: 6, GLASS: 7};
// drag 1/s, gravity, wind factor, dies on ground (1) or bounces with restitution (<1)
const TYPES = [
  [.25, 9.81, 0, .38], [1.1, 9.81, .7, 1], [.5, 9.81, .1, .12], [1.2, 9.81, .5, .15],
  [.7, 9.81, .2, .35], [2.6, 7.0, .9, .1], [.55, 9.81, .15, .5], [.4, 9.81, 0, .3],
];

const vert = () => /* glsl */`
attribute vec4 aP0,aV0,aS,aG,aC;
uniform float uTime,uPix; uniform vec2 uWind; uniform vec3 uCamVel; uniform vec4 uTA[8];
varying vec2 vQ; varying float vA,vT,vTy,vLen; varying vec3 vAlb,vLit;
#include <common>
#include <fog_pars_vertex>
${lightPars()}
void main(){
  float age=uTime-aP0.w, life=aV0.w;
  if(life<=0.||age<0.||age>=life){gl_Position=vec4(2.,2.,2.,1.);return;}
  int ty=int(aG.w+.5); vec4 A=uTA[ty];
  float k=A.x, ex=exp(-k*age);
  vec3 vt=vec3(uWind.x,0.,uWind.y)*A.z+vec3(0.,-A.y/k,0.);
  vec3 p=aP0.xyz+vt*age+(aV0.xyz-vt)*((1.-ex)/k);
  vec3 vel=vt+(aV0.xyz-vt)*ex;
  float size=aS.x;
  float ny=sqrt(max(.3,1.-aG.y*aG.y-aG.z*aG.z));
  float gy=aG.x-(aG.y*(p.x-aP0.x)+aG.z*(p.z-aP0.z))/ny+size*.5;
  float still=0.;
  if(p.y<gy){
    if(A.w>.99){gl_Position=vec4(2.,2.,2.,1.);return;}
    float below=gy-p.y;
    p.y=gy+below*A.w*exp(-below*1.5);
    vel.y=-vel.y*A.w; vel.xz*=.55; still=clamp(below,0.,1.);
    vel*=1.-still;
  }
  vec4 mv=viewMatrix*vec4(p,1.);
  float dist=max(-mv.z,.05);
  float w=max(size,dist*uPix*1.15);
  float cover=clamp(size/w,.35,1.);
  vec3 rel=mat3(viewMatrix)*(vel-uCamVel*(1.-still));
  vec3 d=rel*aS.y;
  if(mv.z-d.z>-.3) d*=max(0.,(-.3-mv.z)/max(-d.z,1e-4));
  vec3 tail=mv.xyz-d;
  // screen space axis of the streak
  vec2 ax=mv.xy/dist-tail.xy/max(-tail.z,.05);
  float al=length(ax);
  vec2 dir=al>1e-5?ax/al:vec2(0.,1.);
  vec2 side=vec2(-dir.y,dir.x);
  float len=al*dist;
  vec3 pos=position.y>0.?mv.xyz:tail;
  pos.xy+=dir*position.y*w+side*position.x*w;
  vec4 mvPosition=vec4(pos,1.);
  gl_Position=projectionMatrix*mvPosition;
  vec3 transformed=p;
  vQ=vec2(position.x*2.,position.y+.5); vLen=len/w;
  vT=age/life; vTy=aG.w;
  vA=aC.a*cover*(1.-smoothstep(.75,1.,vT))*smoothstep(.15,.6,dist)*clamp(w/(w+len*.35),.3,1.);
  vAlb=aC.rgb;
  #ifndef ADDITIVE_BITS
  vec3 V=normalize(cameraPosition-p);
  float mu=max(dot(-V,uSunDirW),0.);
  float fwd=(ty==1||ty==7)?6.*pow(mu,8.):1.2*mu*mu*mu;
  vec2 sv=fxSunVis(p);
  vLit=uSunRad*sv.x*(.62+fwd)+mix(skyAmbientDn(),skyAmbientUp(),.6)*(1.-.92*sv.y)+fxTunnelAmb(sv.y)+lampIrr(p)*.3;
  #else
  vLit=vec3(1.);
  #endif
  #include <fog_vertex>
}`;

const frag = /* glsl */`
varying vec2 vQ; varying float vA,vT,vTy,vLen; varying vec3 vAlb,vLit;
#include <common>
#include <fog_pars_fragment>
#ifdef ADDITIVE_BITS
vec3 fxFog(vec3 c){ gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  return gl_FragColor.rgb; }
#endif
void main(){
  // capsule along the streak
  float yy=(vQ.y-.5)*(vLen+1.);
  float d=length(vec2(vQ.x,max(abs(yy)-vLen*.5,0.)*2.));
  float a=(1.-smoothstep(.55,1.,d))*vA;
  if(a<.01) discard;
  #ifdef ADDITIVE_BITS
  float heat=(1.-vT)*(.65+.35*vQ.y);
  vec3 col=mix(vec3(1.3,.18,.02),vec3(9.,5.6,2.4),heat*heat)*vAlb*a;
  gl_FragColor=vec4(max(fxFog(col)-fxFog(vec3(0.)),0.),a);
  #else
  float rim=1.-vQ.x*vQ.x;
  vec3 col=vAlb*vLit*(.55+.65*rim);
  if(vTy>.5&&vTy<1.5) col+=vLit*.08*smoothstep(.6,0.,abs(vQ.x+.3));
  gl_FragColor=vec4(col,a);
  ${FOG_OUT}
  gl_FragColor.rgb*=gl_FragColor.a;
  #endif
}`;

export class Streaks {
  constructor(n, lit, {additive = false} = {}) {
    this.time = 0;
    this.ring = new Ring(n, [['aP0', 4], ['aV0', 4], ['aS', 4], ['aG', 4], ['aC', 4]], quadGeo());
    this.mat = fogShader({
      vertexShader: vert(), fragmentShader: frag, ...(additive ? ADDITIVE : PREMULTIPLIED),
      defines: additive ? {ADDITIVE_BITS: ''} : {}, name: additive ? 'fx-sparks' : 'fx-debris', side: THREE.DoubleSide,
    }, {
      uTime: {value: 0}, uPix: {value: .001}, uWind: {value: null}, uCamVel: {value: new THREE.Vector3()},
      uTA: {value: TYPES.map(t => new THREE.Vector4(...t))}, ...lit.u,
    });
    this.mat.forceSinglePass = true;
    lit.register(this.mat);
    this.mesh = new THREE.Mesh(this.ring.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 24 : 18;
    this.mesh.name = this.mat.name; this.mesh.visible = false;
  }

  spawn(type, x, y, z, vx, vy, vz, life, size, stretch, col, alpha, gy, nx, nz, back = 0) {
    const born = this.time - back, i = this.ring.next(born + life), a = this.ring.a, j = i * 4;
    a.aP0[j] = x; a.aP0[j + 1] = y; a.aP0[j + 2] = z; a.aP0[j + 3] = born;
    a.aV0[j] = vx; a.aV0[j + 1] = vy; a.aV0[j + 2] = vz; a.aV0[j + 3] = life;
    a.aS[j] = size; a.aS[j + 1] = stretch;
    a.aG[j] = gy; a.aG[j + 1] = nx; a.aG[j + 2] = nz; a.aG[j + 3] = type;
    a.aC[j] = col.r; a.aC[j + 1] = col.g; a.aC[j + 2] = col.b; a.aC[j + 3] = alpha;
  }

  update(time) {
    this.time = time;
    this.mat.uniforms.uTime.value = time;
    this.mesh.visible = this.ring.flush(time);
  }
}
