// Physically based atmosphere (after Hillaire 2020): transmittance LUT, multiple-scattering LUT, sky-view LUT
// with sun + moon, a tiny GPU "probe" that hands sky radiance / irradiance back to the CPU, and CPU transmittance
// for the colour of the direct light. Units: km.
import * as THREE from 'three';
import { pass, draw, target } from './fsq.js';

const RG = 6360, RT = 6460;
const BR = [5.802e-3, 13.558e-3, 33.1e-3], BO = [.65e-3, 1.881e-3, .085e-3], MS = 3.996e-3, MA = 4.4e-3;

/** CPU transmittance from altitude h (km above sea level) toward elevation sine mu. */
export function transmittance(h, mu, turb, out = [0, 0, 0]) {
  const r = RG + Math.max(h, .05);
  const toTop = -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT));
  let od0 = 0, od1 = 0, od2 = 0; const N = 48; let prev = 0;
  for (let i = 1; i <= N; i++) {
    const t = toTop * (i / N) ** 2, dt = t - prev, m = (t + prev) / 2; prev = t;
    const q = Math.sqrt(r * r + m * m + 2 * r * mu * m) - RG, a = Math.max(q, 0);
    const dR = Math.exp(-a / 8), dM = Math.exp(-a / 1.2) * (MS + MA) * turb, dO = Math.max(0, 1 - Math.abs(a - 25) / 15);
    od0 += (BR[0] * dR + dM + BO[0] * dO) * dt; od1 += (BR[1] * dR + dM + BO[1] * dO) * dt; od2 += (BR[2] * dR + dM + BO[2] * dO) * dt;
    if (q < -.5) { od0 += 50; od1 += 50; od2 += 50; break; } // blocked by the planet
  }
  out[0] = Math.exp(-od0); out[1] = Math.exp(-od1); out[2] = Math.exp(-od2); return out;
}

export const ATMO_GLSL = /* glsl */`
const float RG=6360.,RT=6460.,PI=3.14159265;
uniform float uTurb;
void medium(float h,out vec3 sR,out float sM,out vec3 ext){
  float a=max(h,0.),dR=exp(-a/8.),dM=exp(-a/1.2),dO=max(0.,1.-abs(a-25.)/15.);
  sR=vec3(5.802e-3,13.558e-3,33.1e-3)*dR;sM=3.996e-3*uTurb*dM;
  ext=sR+vec3((3.996e-3+4.4e-3)*uTurb*dM)+vec3(.65e-3,1.881e-3,.085e-3)*dO;
}
float hitSphere(float r,float mu,float R){ // nearest positive distance from radius r along zenith cosine mu, -1 if none
  float b=r*mu,c=r*r-R*R,d=b*b-c;if(d<0.)return -1.;d=sqrt(d);
  if(-b-d>0.)return -b-d;if(-b+d>0.)return -b+d;return -1.;
}
vec2 transUv(float r,float mu){
  float H=sqrt(RT*RT-RG*RG),rho=sqrt(max(0.,r*r-RG*RG));
  float d=max(0.,-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+RT*RT)));
  float dmin=RT-r,dmax=rho+H;
  return vec2((d-dmin)/(dmax-dmin),rho/H)*vec2(255./256.,63./64.)+vec2(.5/256.,.5/64.);
}
`;

const TRANS = ATMO_GLSL + /* glsl */`
void main(){
  vec2 uv=(gl_FragCoord.xy-.5)/vec2(255.,63.);
  float H=sqrt(RT*RT-RG*RG),rho=H*uv.y,r=sqrt(rho*rho+RG*RG),dmin=RT-r,dmax=rho+H,d=dmin+uv.x*(dmax-dmin);
  float mu=d==0.?1.:clamp((H*H-rho*rho-d*d)/(2.*r*d),-1.,1.);
  float tt=max(0.,-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+RT*RT)));
  vec3 od=vec3(0);float dt=tt/48.;
  for(int i=0;i<48;i++){float t=(float(i)+.5)*dt;vec3 sR,e;float sM;medium(sqrt(r*r+t*t+2.*r*mu*t)-RG,sR,sM,e);od+=e*dt;}
  o=vec4(exp(-od),1);
}`;

const MULTI = ATMO_GLSL + /* glsl */`
uniform sampler2D tT;
void main(){
  vec2 uv=(gl_FragCoord.xy-.5)/31.;
  float muS=uv.x*2.-1.,r=RG+max(.01,uv.y*(RT-RG)-.0);
  vec3 sun=vec3(sqrt(max(0.,1.-muS*muS)),muS,0.),L=vec3(0),F=vec3(0),P=vec3(0,r,0);
  for(int i=0;i<8;i++)for(int j=0;j<8;j++){
    float th=2.*PI*(float(i)+.5)/8.,ct=1.-2.*(float(j)+.5)/8.,st=sqrt(1.-ct*ct);
    vec3 dir=vec3(cos(th)*st,ct,sin(th)*st);
    float g=hitSphere(r,dir.y,RG),tm=g>0.?g:hitSphere(r,dir.y,RT),dt=tm/20.;
    vec3 T=vec3(1),l=vec3(0),f=vec3(0);
    for(int k=0;k<20;k++){
      vec3 p=P+dir*(float(k)+.5)*dt;float pr=length(p),mu=dot(p,sun)/pr;vec3 sR,e;float sM;medium(pr-RG,sR,sM,e);
      vec3 sc=sR+sM,step_=exp(-e*dt),Ts=textureLod(tT,transUv(pr,mu),0.).rgb*step(hitSphere(pr,mu,RG),0.);
      vec3 S=sc*Ts/(4.*PI);
      l+=T*(S-S*step_)/max(e,vec3(1e-7));
      f+=T*(sc-sc*step_)/max(e,vec3(1e-7));
      T*=step_;
    }
    if(g>0.){vec3 p=P+dir*g;float mu=dot(normalize(p),sun);l+=T*textureLod(tT,transUv(RG,mu),0.).rgb*max(mu,0.)*.25/PI;}
    L+=l;F+=f;
  }
  L/=64.;F/=64.;
  o=vec4(L/(1.-F),1);
}`;

export const SKYVIEW_W = 256, SKYVIEW_H = 160;
export const SKYVIEW_GLSL = /* glsl */`
uniform sampler2D tSkyView;
vec2 skyViewUv(vec3 d){
  float az=atan(d.z,d.x)/(2.*3.14159265)+.5,el=asin(clamp(d.y,-1.,1.));
  return vec2(az,.5+.5*sign(el)*sqrt(abs(el)/1.57079633));
}
vec3 skyView(vec3 d){return textureLod(tSkyView,skyViewUv(d),0.).rgb;}
`;

const VIEW = ATMO_GLSL + /* glsl */`
uniform sampler2D tT,tM;
uniform vec3 uSunDir,uMoonDir,uSunE,uMoonE;
uniform float uAlt;
void main(){
  vec2 uv=gl_FragCoord.xy/vec2(${SKYVIEW_W}.,${SKYVIEW_H}.);
  float az=(uv.x-.5)*2.*PI,v=uv.y*2.-1.,el=sign(v)*v*v*1.57079633;
  vec3 dir=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az));
  float r=RG+uAlt;vec3 P=vec3(0,r,0);
  float g=hitSphere(r,dir.y,RG),tm=g>0.?g:hitSphere(r,dir.y,RT);
  vec3 T=vec3(1),L=vec3(0);float prev=0.;
  const int N=32;
  float muS=dot(dir,uSunDir),muM=dot(dir,uMoonDir);
  float phRs=3./(16.*PI)*(1.+muS*muS),phRm=3./(16.*PI)*(1.+muM*muM);
  const float g1=.76;
  float kM=3./(8.*PI)*(1.-g1*g1)/(2.+g1*g1);
  float phMs=kM*(1.+muS*muS)/pow(1.+g1*g1-2.*g1*muS,1.5),phMm=kM*(1.+muM*muM)/pow(1.+g1*g1-2.*g1*muM,1.5);
  for(int i=0;i<N;i++){
    float x=(float(i)+1.)/float(N),t=tm*x*x,dt=t-prev,mid=prev+dt*.5;prev=t;
    vec3 p=P+dir*mid;float pr=length(p);vec3 up=p/pr,sR,e;float sM;medium(pr-RG,sR,sM,e);
    float ms=dot(up,uSunDir),mm=dot(up,uMoonDir);
    vec3 Ts=textureLod(tT,transUv(pr,ms),0.).rgb*step(hitSphere(pr,ms,RG),0.);
    vec3 Tm=textureLod(tT,transUv(pr,mm),0.).rgb*step(hitSphere(pr,mm,RG),0.);
    float h01=clamp((pr-RG)/(RT-RG),0.,1.);
    vec2 msuvS=vec2(ms*.5+.5,h01)*(31./32.)+.5/32.,msuvM=vec2(mm*.5+.5,h01)*(31./32.)+.5/32.;
    vec3 S=uSunE*((sR*phRs+sM*phMs)*Ts+(sR+sM)*textureLod(tM,msuvS,0.).rgb)
          +uMoonE*((sR*phRm+sM*phMm)*Tm+(sR+sM)*textureLod(tM,msuvM,0.).rgb);
    vec3 st=exp(-e*dt);
    L+=T*(S-S*st)/max(e,vec3(1e-7));
    T*=st;
  }
  if(g>0.){vec3 n=normalize(P+dir*g);float ms=dot(n,uSunDir);L+=T*uSunE*textureLod(tT,transUv(RG+.02,ms),0.).rgb*max(ms,0.)*.18/PI;}
  o=vec4(L,1);
}`;

// pixel 0 zenith, 1 horizon toward sun, 2 horizon away, 3 horizon side, 4 hemisphere irradiance on a flat surface
const PROBE = SKYVIEW_GLSL + /* glsl */`
uniform vec3 uSunDir;
void main(){
  int i=int(gl_FragCoord.x);
  vec2 s=normalize(uSunDir.xz+vec2(1e-5,0.));
  vec3 c=vec3(0);
  if(i==4){
    for(int a=0;a<16;a++)for(int b=0;b<8;b++){
      float ph=6.2831853*(float(a)+.5)/16.,u=(float(b)+.5)/8.,st=sqrt(u),ct=sqrt(1.-u);
      c+=skyView(vec3(cos(ph)*st,ct,sin(ph)*st));
    }
    c*=3.14159265/128.;
  }else{
    float el=i==0?1.5:.05;
    vec2 h=i==1?s:i==2?-s:vec2(-s.y,s.x);
    vec3 d=vec3(h.x*cos(el),sin(el),h.y*cos(el));
    c=skyView(d);
    if(i>0){vec3 d2=vec3(h.x*cos(.16),sin(.16),h.y*cos(.16));c=(c+skyView(d2))*.5;}
  }
  o=vec4(c,1);
}`;

export class Atmosphere {
  constructor(renderer) {
    this.r = renderer;
    const U = this.u = {
      uTurb: { value: 1 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
      uSunE: { value: new THREE.Vector3(6, 6, 6) }, uMoonE: { value: new THREE.Vector3() }, uAlt: { value: 2.8 },
    };
    this.tRT = target(256, 64);
    this.mRT = target(32, 32);
    this.vRT = target(SKYVIEW_W, SKYVIEW_H, { wrapS: THREE.RepeatWrapping });
    this.pRT = target(5, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.mT = pass(TRANS, { uTurb: U.uTurb });
    this.mM = pass(MULTI, { uTurb: U.uTurb, tT: { value: this.tRT.texture } });
    this.mV = pass(VIEW, { ...U, tT: { value: this.tRT.texture }, tM: { value: this.mRT.texture } });
    this.mP = pass(PROBE, { tSkyView: { value: this.vRT.texture }, uSunDir: U.uSunDir });
    this.turbBuilt = -1;
    this.key = [];
    this.buf = new Float32Array(20); this.pending = false;
    this.probe = { zenith: new THREE.Vector3(.1, .2, .4), sun: new THREE.Vector3(.4, .45, .55), anti: new THREE.Vector3(.3, .38, .55), side: new THREE.Vector3(.32, .4, .55), irr: new THREE.Vector3(.4, .6, 1) };
  }
  get texture() { return this.vRT.texture; }
  _read(buf) {
    const P = this.probe, v = [P.zenith, P.sun, P.anti, P.side, P.irr];
    for (let i = 0; i < 5; i++) { const a = buf[i * 4], b = buf[i * 4 + 1], c = buf[i * 4 + 2]; if (a === a && b === b && c === c) v[i].set(a, b, c); }
  }
  /** re-renders what is stale. sync = read the probe immediately (instant weather/time changes) */
  update(sync) {
    const U = this.u, r = this.r;
    if (Math.abs(U.uTurb.value - this.turbBuilt) > .04 * U.uTurb.value) {
      this.turbBuilt = U.uTurb.value; draw(r, this.mT, this.tRT); draw(r, this.mM, this.mRT); this.key.length = 0;
    }
    const s = U.uSunDir.value, m = U.uMoonDir.value, e = U.uSunE.value, me = U.uMoonE.value;
    const k = this.key, now = [s.x, s.y, s.z, m.x, m.y, m.z, e.x, me.x, U.uAlt.value];
    const tol = [.002, .002, .002, .004, .004, .004, .03, .004, .03];
    if (!sync && k.length && !now.some((v, i) => Math.abs(v - k[i]) > tol[i])) return false;
    this.key = now;
    draw(r, this.mV, this.vRT);
    draw(r, this.mP, this.pRT);
    if (sync) { r.readRenderTargetPixels(this.pRT, 0, 0, 5, 1, this.buf); this._read(this.buf); }
    else if (!this.pending) {
      this.pending = true;
      r.readRenderTargetPixelsAsync(this.pRT, 0, 0, 5, 1, this.buf).then(() => { this._read(this.buf); this.pending = false; }, () => { this.pending = false; });
    }
    return true;
  }
}
