// Volumetric-looking billboards: tyre smoke, dust, snow powder, water mist and sheets, storm sheets.
// Motion (drag, buoyancy/gravity, wind, swirl, ground), lighting and growth are all evaluated on the GPU.
import {Ring, quadGeo, fogShader, PREMULTIPLIED} from './ring.js';
import {lightPars, NOISE, DEPTH_PARS, FOG_OUT} from './glsl.js';
import * as THREE from 'three';

export const PUFF = {SMOKE: 0, DUST: 1, POWDER: 2, MIST: 3, EXHAUST: 4, SHEET: 5, STORM: 6, DRIFT: 7, BURST: 8};
// [drag 1/s, gravity m/s2 (negative rises), swirl m, wind factor] [fade-in s, fade power, forward scatter, spin] [growth 1/s, erosion, ground AO, -]
const TYPES = [
  [[1.7, -.34, .42, .8], [.05, 1.3, 1.1, .7], [2.6, .34, .18]],    // smoke
  [[1.8, -.025, .34, 1.0], [.05, 1.15, .9, .16], [4.6, .22, .34]], // dust: bursts open, then hangs and drifts
  [[2.1, .5, .4, .9], [.03, 1.1, .8, .4], [4.0, .34, .12]],        // snow powder
  [[2.3, .35, .22, .9], [.05, 1.25, 1.5, .3], [3.0, .26, .1]],     // water mist
  [[2.6, -.55, .3, 1.0], [.03, 1.5, .6, .9], [2.5, .45, 0]],       // exhaust vapour
  [[.45, 8.6, .07, .2], [.012, .7, 1.8, .5], [5.0, .45, 0]],       // water sheet
  [[1.0, 0, 1.3, 1.0], [1.3, 1.0, .9, .08], [.35, .1, .2]],        // dust-storm sheet
  [[1.0, .08, .5, 1.0], [.45, 1.0, .9, .2], [.9, .22, 0]],         // blowing snow
  [[3.2, .25, .4, .9], [.02, 1.3, .9, .4], [6.0, .3, .3]],         // impact burst
];

const vert = () => /* glsl */`
attribute vec4 aP0,aV0,aS,aG,aC;
uniform float uTime; uniform vec2 uWind; uniform vec4 uTA[9],uTB[9],uTC[9]; uniform vec2 uFlip;
uniform vec3 uCarMid;
varying vec2 vUv,vCorner; varying vec4 vF; varying float vA,vBlend,vViewZ,vH,vSize,vErode;
varying vec3 vAlb,vSun,vAmb,vLamp,vSunV,vUpV;
#include <common>
#include <fog_pars_vertex>
${lightPars()}
${NOISE}
void main(){
  float age=uTime-aP0.w, life=aV0.w;
  if(life<=0.||age<0.||age>=life){gl_Position=vec4(2.,2.,2.,1.);return;}
  int ty=int(aG.w+.5); vec4 A=uTA[ty],B=uTB[ty],C=uTC[ty];
  float t=age/life, k=A.x, seed=aS.w;
  vec3 vt=vec3(uWind.x,0.,uWind.y)*A.w+vec3(0.,-A.y/k,0.);
  vec3 p=aP0.xyz+vt*age+(aV0.xyz-vt)*((1.-exp(-k*age))/k);
  p+=fxSwirl(aP0.xyz*.21+seed*37.+vec3(age*.7,age*.45,age*.9))*(A.z*min(age,3.5)*.55);
  float size=mix(aS.x,aS.y,.62*(1.-exp(-C.x*age))+.38*t);
  float ny=sqrt(max(.3,1.-aG.y*aG.y-aG.z*aG.z));
  float gy=aG.x-(aG.y*(p.x-aP0.x)+aG.z*(p.z-aP0.z))/ny;
  p.y=max(p.y,gy+size*.2);
  vec4 mvc=viewMatrix*vec4(p,1.); float dist=-mvc.z;
  float nf=smoothstep(.35,2.4,dist-size*.2)*(1.-.8*smoothstep(1.3,2.8,size/max(dist,.1)));
  // thin whatever sits on the line of sight between the camera and the car
  vec3 toC=uCarMid-cameraPosition, toP=p-cameraPosition; float dc=length(toC), dp=max(length(toP),.1);
  if(dp<dc+.6){
    float ang=length(toP/dp-toC/max(dc,.1)), rc=1.3/max(dc,1.), rp=size*.32/dp;
    nf*=1.-(ty==5?.25:.68)*(1.-smoothstep(rc*.5,rc+rp,ang))*smoothstep(dc+.6,dc-1.2,dp);
  }
  float a=aS.z*smoothstep(0.,B.x,age)*pow(1.-t,B.y)*nf;
  if(a<.004){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 camR=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  vec3 camU=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vec3 transformed;
  if(ty==5){ // water sheet: stretched sharply along its flight trajectory like a liquid splash fan rather than a round smoke puff
    vec3 velNow=vt+(aV0.xyz-vt)*exp(-k*age);
    vec2 pv=vec2(dot(velNow,camR),dot(velNow,camU));
    float pl=length(pv);
    vec2 dir=pl>.2?pv/pl:vec2(0.,1.);
    vec3 ax=camR*dir.x+camU*dir.y, perp=camR*(-dir.y)+camU*dir.x;
    transformed=p+(ax*(position.y*1.95)+perp*(position.x*.68))*size;
  } else {
    transformed=p+(camR*position.x+camU*position.y)*size;
  }
  vec4 mvPosition=viewMatrix*vec4(transformed,1.);
  gl_Position=projectionMatrix*mvPosition;
  vH=transformed.y-(aG.x-(aG.y*(transformed.x-aP0.x)+aG.z*(transformed.z-aP0.z))/ny);
  vViewZ=-mvPosition.z; vSize=size; vA=a; vErode=C.y*t;
  float ang=seed*6.2832+age*B.w*(fract(seed*7.31)-.5)*3.;
  float cs=cos(ang), sn=sin(ang);
  vUv=mat2(cs,sn,-sn,cs)*position.xy+.5; vCorner=position.xy*2.;
  float N=uFlip.x*uFlip.y, ff=clamp(t*.78+fract(seed*3.17)*.22,0.,.999)*(N-1.);
  float f0=floor(ff), f1=min(f0+1.,N-1.); vBlend=ff-f0;
  vF=vec4(mod(f0,uFlip.x),uFlip.y-1.-floor(f0/uFlip.x),mod(f1,uFlip.x),uFlip.y-1.-floor(f1/uFlip.x));
  // lighting at the particle centre
  vec3 V=normalize(cameraPosition-p);
  float mu=max(dot(-V,uSunDirW),0.);
  vec2 sv=fxSunVis(p+vec3(0.,size*.25,0.));
  vSun=uSunRad*sv.x*(1.+B.z*2.2*mu*mu*mu*mu*mu);
  float ao=1.-C.z*clamp(1.-(p.y-gy)/(size*.8+.05),0.,1.);
  vAmb=(mix(skyAmbientDn(),skyAmbientUp(),.72)*(1.-.92*sv.y)+fxTunnelAmb(sv.y))*ao;
  vLamp=lampIrr(p)*.2;vLamp/=1.+.8*max(vLamp.r,max(vLamp.g,vLamp.b));
  vAlb=aC.rgb;
  vSunV=normalize(mat3(viewMatrix)*uSunDirW);
  vUpV=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
  #include <fog_vertex>
}`;

const frag = /* glsl */`
uniform sampler2D uTex; uniform vec2 uFlip;
varying vec2 vUv,vCorner; varying vec4 vF; varying float vA,vBlend,vViewZ,vH,vSize,vErode;
varying vec3 vAlb,vSun,vAmb,vLamp,vSunV,vUpV;
#include <common>
#include <fog_pars_fragment>
${DEPTH_PARS}
void main(){
  vec2 uv=clamp(vUv,.004,.996);
  vec4 tx=mix(texture2D(uTex,(uv+vF.xy)/uFlip),texture2D(uTex,(uv+vF.zw)/uFlip),vBlend);
  // feathered density that erodes from the thin parts as the puff ages
  float a=vA*clamp((tx.a-vErode*.5)/(1.-vErode*.5),0.,1.);
  a*=smoothstep(0.,vSize*.3,vH);
  #ifdef USE_DEPTH
  a*=clamp((fxSceneZ()-vViewZ)/(vSize*.28+.08),0.,1.);
  #endif
  if(a<.004) discard;
  float r2=min(dot(vCorner,vCorner),1.);
  vec3 n=normalize(vec3(vCorner,sqrt(1.-r2)+.3));
  float ndl=clamp((dot(n,vSunV)+.65)/1.65,0.,1.);
  vec3 col=vAlb*(vSun*(ndl*.8+.12)+vAmb*(.86+.2*dot(n,vUpV))+vLamp)*(.5+.72*tx.r);
  gl_FragColor=vec4(col,a);
  ${FOG_OUT}
  gl_FragColor.rgb*=gl_FragColor.a;
}`;

export class Puffs {
  constructor(n, lit, tex) {
    this.time = 0;
    this.ring = new Ring(n, [['aP0', 4], ['aV0', 4], ['aS', 4], ['aG', 4], ['aC', 4]], quadGeo());
    const v4 = (i, j) => TYPES.map(t => new THREE.Vector4(t[i][0], t[i][1], t[i][2], t[i][j] ?? 0));
    this.mat = fogShader({vertexShader: vert(), fragmentShader: frag, ...PREMULTIPLIED, name: 'fx-puffs'}, {
      uTime: {value: 0}, uWind: {value: null}, uCarMid: {value: new THREE.Vector3(0, -1e5, 0)}, uTex: {value: tex.map}, uFlip: {value: new THREE.Vector2(tex.cols, tex.rows)},
      uTA: {value: v4(0, 3)}, uTB: {value: v4(1, 3)}, uTC: {value: v4(2, 3)},
      uDepth: {value: null}, uDepthPrm: {value: new THREE.Vector4()},
      ...lit.u,
    });
    lit.register(this.mat);
    this.mesh = new THREE.Mesh(this.ring.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.name = 'fx-puffs'; this.mesh.visible = false;
  }

  /** g = ground {y,nx,nz} under the spawn point; back = seconds already elapsed since birth */
  spawn(type, x, y, z, vx, vy, vz, life, s0, s1, opacity, col, gy, nx, nz, seed, back = 0) {
    const born = this.time - back, i = this.ring.next(born + life), a = this.ring.a, j = i * 4;
    a.aP0[j] = x; a.aP0[j + 1] = y; a.aP0[j + 2] = z; a.aP0[j + 3] = born;
    a.aV0[j] = vx; a.aV0[j + 1] = vy; a.aV0[j + 2] = vz; a.aV0[j + 3] = life;
    a.aS[j] = s0; a.aS[j + 1] = s1; a.aS[j + 2] = opacity; a.aS[j + 3] = seed;
    a.aG[j] = gy; a.aG[j + 1] = nx; a.aG[j + 2] = nz; a.aG[j + 3] = type;
    a.aC[j] = col.r; a.aC[j + 1] = col.g; a.aC[j + 2] = col.b; a.aC[j + 3] = 1;
  }

  update(time) {
    this.time = time;
    this.mat.uniforms.uTime.value = time;
    this.mesh.visible = this.ring.flush(time);
  }
}
