// Precipitation and air-borne grit: world-space particles wrapped into a box that travels with the camera.
// Streaks follow the velocity of the particle relative to the camera. Nothing is drawn inside the tunnel,
// under its portals or inside the car. Plus rain splashes / ripple rings spawned on the road.
import * as THREE from 'three';
import {Ring, quadGeo, fogShader, PREMULTIPLIED} from './ring.js';
import {lightPars, FOG_OUT} from './glsl.js';
import {rng} from '../core/noise.js';

export const TUN_SEGS = 8;

const vert = () => /* glsl */`
attribute vec4 aSeed;
uniform float uTime,uPix,uExposure,uSize,uOpacity,uFlutter,uBright,uKeep,uLampK;
uniform vec3 uBox,uCentre,uScrollA,uScrollB,uFall,uCamVel,uColor;
uniform vec4 uTun[${TUN_SEGS}]; uniform float uTunY[${TUN_SEGS}]; uniform int uTunN; uniform float uTunR;
uniform vec3 uCarPos,uCarF,uCarL,uCarU; uniform vec4 uCabin; uniform float uCarSpeed,uWake;
uniform vec4 uGround; // y at car, slope x, slope z, hug (0 = fill the box, >0 = stay within that height of the ground)
varying vec2 vQ; varying float vA,vLen; varying vec3 vCol; varying vec2 vFl; uniform float uFlake;
#include <common>
#include <fog_pars_vertex>
${lightPars()}
void cull(){gl_Position=vec4(2.,2.,2.,1.);}
void main(){
  bool fast=aSeed.w>.5;
  vec3 scroll=fast?uScrollB:uScrollA;
  vec3 lo=uCentre-uBox*.5;
  vec3 p=mod(aSeed.xyz*uBox+scroll-lo,uBox)+lo;
  float ph=aSeed.w*97.;
  if(uFlutter>0.) p+=vec3(sin(uTime*1.9+ph),sin(uTime*1.3+ph*2.1)*.35,cos(uTime*1.6+ph*1.4))*uFlutter;
  if(uGround.w>0.){
    float gy=uGround.x+uGround.y*(p.x-uCarPos.x)+uGround.z*(p.z-uCarPos.z);
    float h=fract(aSeed.y*7.3+aSeed.x*3.1);
    p.y=gy+.03+h*h*uGround.w+sin(uTime*3.+ph+p.x*.6)*.12;
  }
  vec3 vel=uFall*(fast?1.14:.86);
  // vortex pair and suction in the wake of the car
  if(uWake>0.&&uCarSpeed>2.){
    vec3 r=p-uCarPos; float lx=dot(r,uCarL), ly=dot(r,uCarU), lz=dot(r,uCarF);
    if(lz<1.&&lz>-16.&&abs(lx)<4.&&ly<3.5&&ly>-1.){
      float s=min(uCarSpeed/30.,1.2)*uWake*smoothstep(1.,-1.5,lz)*exp(lz*.14);
      for(int i=0;i<2;i++){
        float side=i==0?1.:-1.;
        vec2 c=vec2(side*1.05,.35), q=vec2(lx,ly)-c;
        float d2=dot(q,q);
        float ang=side*s*(3.2+1.2*sin(uTime*7.+ph))*exp(-d2*.7)+side*s*sin(uTime*2.3+lz*.7)*.3*exp(-d2*.2);
        float cs=cos(ang), sn=sin(ang);
        vec2 q2=mat2(cs,sn,-sn,cs)*q;
        lx=c.x+q2.x; ly=c.y+q2.y;
      }
      p=uCarPos+uCarL*lx+uCarU*ly+uCarF*lz;
      vel+=uCarF*uCarSpeed*.45*s*exp(-(lx*lx+ly*ly)*.3);
    }
  }
  for(int i=0;i<${TUN_SEGS};i++){
    if(i>=uTunN) break;
    vec2 a=uTun[i].xy, b=uTun[i].zw, ab=b-a;
    float h=clamp(dot(p.xz-a,ab)/max(dot(ab,ab),1e-4),0.,1.);
    if(distance(p.xz,a+ab*h)<uTunR && p.y<uTunY[i]+9.){cull();return;}
  }
  { vec3 r=p-uCarPos; float lx=dot(r,uCarL), ly=dot(r,uCarU), lz=dot(r,uCarF);
    if(abs(lx)<uCabin.x&&abs(lz)<uCabin.y&&ly<uCabin.w&&ly>uCabin.z){cull();return;} }
  vec4 mv=viewMatrix*vec4(p,1.);
  float dist=-mv.z;
  if(dist<.15){cull();return;}
  vec3 ed=abs(p-uCentre)/(uBox*.5);
  float edge=1.-smoothstep(.72,1.,max(ed.x,max(ed.y*.9,ed.z)));
  float size=uSize*(.7+.6*fract(aSeed.x*13.7));
  if(uFlake>0.)size*=.55+1.5*pow(fract(aSeed.y*31.7),3.);
  float coc=uFlake>0.?.0105*max(0.,1.-dist/5.5)*uFlake:0.; // out of focus close to the lens
  float w=max(size+coc,dist*uPix*.95);
  float cover=clamp(size/w,.30,1.); if(uFlake>0.)cover=pow(clamp(size/w,0.,1.),1.15);
  vFl=vec2(coc/(size+coc),aSeed.w*57.+uTime*(1.+2.*aSeed.x)*(aSeed.z>.5?1.:-1.));
  vec3 d=mat3(viewMatrix)*(vel-uCamVel)*uExposure;
  if(mv.z-d.z>-.25) d*=max(0.,(-.25-mv.z)/max(-d.z,1e-4));
  vec3 tail=mv.xyz-d;
  vec2 ax=mv.xy/dist-tail.xy/max(-tail.z,.05);
  float al=length(ax);
  vec2 dir=al>1e-5?ax/al:vec2(0.,1.);
  float len=min(al*dist,6.);
  vec3 pos=mv.xyz; pos.xy+=dir*(position.y*(len+w))-dir*len*.5+vec2(-dir.y,dir.x)*position.x*w;
  vec4 mvPosition=vec4(pos,1.);
  gl_Position=projectionMatrix*mvPosition;
  vec3 transformed=p;
  vQ=position.xy*2.; vLen=len/w;
  float inCab=1.-smoothstep(1.2,2.8,length(cameraPosition-uCarPos));
  float nearFade=mix(smoothstep(.9,3.2,dist),smoothstep(1.6,4.6,dist),inCab);
  if(uFlake>0.)nearFade=smoothstep(.35,.9,dist);
  vA=uOpacity*edge*cover*nearFade*mix(1.,uKeep,smoothstep(0.,.9,len));
  vec3 V=normalize(cameraPosition-p);
  float mu=max(dot(-V,uSunDirW),0.);
  vec2 sv=fxSunVis(p);
  // softly roll off intense headlight glare on close rain streaks so the wet road remains clearly readable at night
  vec3 li=lampIrr(p)*uLampK;
  li=li/(1.+li*mix(.45,1.65,inCab))*mix(1.,.42,inCab);
  vCol=uColor*uBright*(mix(skyAmbientDn(),skyAmbientUp(),.62)*1.05+uSunRad*sv.x*(.3+1.6*mu*mu*mu*mu)+li);
  if(uFlake>0.)vCol*=.86+.3*sin(vFl.y*1.7)+.9*pow(max(0.,sin(vFl.y*2.3+ph)),24.)*step(.5,sv.x);
  #include <fog_vertex>
}`;

const frag = /* glsl */`
varying vec2 vQ; varying float vA,vLen; varying vec3 vCol; varying vec2 vFl; uniform float uFlake;
#include <common>
#include <fog_pars_fragment>
void main(){
  float yy=vQ.y*.5*(vLen+1.);
  float d=length(vec2(vQ.x,max(abs(yy)-vLen*.5,0.)*2.));
  float a=(1.-smoothstep(.35,1.,d))*vA*(1.-.35*smoothstep(.0,1.,abs(yy)/(vLen*.5+1.)));
  if(uFlake>0.){ // a loose clump of crystals, tumbling; a soft disc with a brighter rim when out of focus
    vec2 q=vec2(vQ.x,sign(yy)*max(abs(yy)-vLen*.5,0.)*2.); float an=atan(q.y,q.x)+vFl.y, r=length(q);
    float sh=r*(1.12+.24*cos(an*6.)+.18*sin(an*3.+vFl.y*.2)), crisp=1.-smoothstep(.35,1.,sh), disc=(1.-smoothstep(.72,1.,r))*(.72+.45*smoothstep(.35,.85,r));
    a=mix(mix(crisp,1.-smoothstep(.2,1.,r),clamp(vLen*.6,0.,1.)),disc,smoothstep(.25,.7,vFl.x))*vA*(1.-.35*smoothstep(0.,1.,abs(yy)/(vLen*.5+1.)));
  }
  if(a<.006) discard;
  gl_FragColor=vec4(vCol,a);
  ${FOG_OUT}
  gl_FragColor.rgb*=gl_FragColor.a;
}`;

export class Precip {
  constructor(n, lit, shared, {seed, box, size, color, opacity, exposure, flutter = 0, wake = 0, bright = 1, keep = .3, lamp = .34, flake = 0, name}) {
    this.n = n; this.box = new THREE.Vector3(...box);
    const g = new THREE.InstancedBufferGeometry(), q = quadGeo();
    g.index = q.index; g.setAttribute('position', q.getAttribute('position'));
    const R = rng(seed), s = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) s[i] = R();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4));
    g.instanceCount = 0;
    this.u = {
      uTime: {value: 0}, uPix: {value: .001}, uExposure: {value: exposure}, uSize: {value: size}, uOpacity: {value: opacity},
      uFlutter: {value: flutter}, uFlake: {value: flake}, uBox: {value: this.box}, uCentre: {value: new THREE.Vector3()},
      uScrollA: {value: new THREE.Vector3()}, uScrollB: {value: new THREE.Vector3()},
      uFall: {value: new THREE.Vector3(0, -9, 0)}, uColor: {value: new THREE.Color(color)},
      uBright: {value: bright}, uKeep: {value: keep}, uLampK: {value: lamp}, uWake: {value: wake}, uGround: {value: new THREE.Vector4(0, 0, 0, 0)},
    };
    this.mat = fogShader({vertexShader: vert(), fragmentShader: frag, ...PREMULTIPLIED, name, side: THREE.DoubleSide},
      {...this.u, ...shared, ...lit.u});
    // fog uniforms are copied by the helper; keep handles to the live uniform objects
    Object.assign(this.mat.uniforms, this.u, shared);
    this.mat.forceSinglePass = true;
    lit.register(this.mat);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 22; this.mesh.name = name; this.mesh.visible = false;
    this.geo = g;
  }

  /** amount 0..1 of the particle budget; vel = world velocity of the particles */
  update(dt, amount, vel, centre) {
    const n = Math.round(this.n * Math.max(0, Math.min(1, amount)));
    this.mesh.visible = n > 0;
    this.geo.instanceCount = n;
    if (!n) return;
    this.u.uFall.value.copy(vel);
    const b = this.box;
    for (let k = 0; k < 2; k++) {
      const s = k ? this.u.uScrollB.value : this.u.uScrollA.value, f = (k ? 1.14 : .86) * dt;
      s.x = (s.x + vel.x * f) % b.x; s.y = (s.y + vel.y * f) % b.y; s.z = (s.z + vel.z * f) % b.z;
    }
    this.u.uCentre.value.copy(centre);
  }
}

// ---------------------------------------------------------------- splashes and ripple rings
const sVert = () => /* glsl */`
attribute vec4 aP0,aV0,aS;
uniform float uTime,uPix;
varying vec2 vQ; varying float vT,vA,vKind,vSeed; varying vec3 vCol;
#include <common>
#include <fog_pars_vertex>
${lightPars()}
void main(){
  float age=uTime-aP0.w, life=aV0.w;
  if(life<=0.||age<0.||age>=life){gl_Position=vec4(2.,2.,2.,1.);return;}
  float t=age/life; vKind=aS.y; vSeed=aS.z; vT=t;
  vec3 p=aP0.xyz; vec3 transformed;
  if(aS.y<.5){ // crown
    vec3 camR=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
    float s=aS.x*(.55+.45*sqrt(t));
    float dist=max(-(viewMatrix*vec4(p,1.)).z,.1);
    s=max(s,dist*uPix*2.2);
    transformed=p+camR*position.x*s+vec3(0.,1.,0.)*(position.y+.42)*s;
    vQ=vec2(position.x*2.,position.y+.5);
  }else{ // ring lying on the surface
    vec3 n=normalize(aV0.xyz);
    vec3 tx=normalize(cross(n,vec3(0.,0.,1.))), tz=cross(tx,n);
    float s=aS.x*(.25+.75*t);
    transformed=p+(tx*position.x+tz*position.y)*s*2.+n*.008;
    vQ=position.xy*2.;
  }
  vec4 mvPosition=viewMatrix*vec4(transformed,1.);
  gl_Position=projectionMatrix*mvPosition;
  vA=aS.w*(1.-t)*smoothstep(.3,1.2,-mvPosition.z)*(1.-smoothstep(28.,55.,-mvPosition.z));
  vec3 V=normalize(cameraPosition-p);
  float mu=max(dot(-V,uSunDirW),0.);
  vec2 sv=fxSunVis(p+vec3(0.,.1,0.));
  vCol=skyAmbientUp()*1.6*(1.-.92*sv.y)+uSunRad*sv.x*(.45+1.6*mu*mu*mu)+lampIrr(transformed+vec3(0.,.05,0.))*.3;
  #include <fog_vertex>
}`;

const sFrag = /* glsl */`
varying vec2 vQ; varying float vT,vA,vKind,vSeed; varying vec3 vCol;
#include <common>
#include <fog_pars_fragment>
void main(){
  float a;
  if(vKind<.5){
    // a tiny soft fleck: flash at the impact point and a couple of blurred droplets hopping off it
    float x=vQ.x, y=vQ.y;
    a=exp(-x*x*14.-(y-.08)*(y-.08)*110.)*.9;
    for(int i=0;i<3;i++){
      float k=float(i)+vSeed*13.;
      float dx=(fract(sin(k*12.9898)*43758.5453)-.5)*1.5, up=.55+.9*fract(sin(k*78.233)*24634.6345);
      vec2 d=vec2(x-dx*vT,(y-.08-(up*vT-.95*vT*vT))*.75);
      a+=exp(-dot(d,d)*110.)*.55;
    }
  }else{
    // faint ripple with a slightly irregular outline, fading as it spreads
    float th=atan(vQ.y,vQ.x);
    float r=length(vQ)*(1.+.05*sin(th*3.+vSeed*40.)+.035*sin(th*5.+vSeed*77.));
    float w=.07+.09*vT;
    a=exp(-pow((r-.8)/w,2.))*(.75+.25*sin(th*2.+vSeed*23.));
    a+=.35*exp(-pow((r-.42)/w,2.))*step(vSeed,.4);
  }
  a=clamp(a,0.,1.)*vA;
  if(a<.01) discard;
  gl_FragColor=vec4(vCol,a);
  ${FOG_OUT}
  gl_FragColor.rgb*=gl_FragColor.a;
}`;

export class Splashes {
  constructor(n, lit, shared) {
    this.ring = new Ring(n, [['aP0', 4], ['aV0', 4], ['aS', 4]], quadGeo());
    this.mat = fogShader({
      vertexShader: sVert(), fragmentShader: sFrag, ...PREMULTIPLIED, name: 'fx-splash', side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    }, {uTime: {value: 0}, uPix: shared.uPix, ...lit.u});
    this.mat.uniforms.uPix = shared.uPix;
    this.mat.forceSinglePass = true;
    lit.register(this.mat);
    this.mesh = new THREE.Mesh(this.ring.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.name = 'fx-splash'; this.mesh.visible = false;
    this.time = 0;
  }

  spawn(x, y, z, nx, ny, nz, life, size, kind, seed, alpha) {
    const born = this.time, i = this.ring.next(born + life), a = this.ring.a, j = i * 4;
    a.aP0[j] = x; a.aP0[j + 1] = y; a.aP0[j + 2] = z; a.aP0[j + 3] = born;
    a.aV0[j] = nx; a.aV0[j + 1] = ny; a.aV0[j + 2] = nz; a.aV0[j + 3] = life;
    a.aS[j] = size; a.aS[j + 1] = kind; a.aS[j + 2] = seed; a.aS[j + 3] = alpha;
  }

  update(time) {
    this.time = time;
    this.mat.uniforms.uTime.value = time;
    this.mesh.visible = this.ring.flush(time);
  }
}
