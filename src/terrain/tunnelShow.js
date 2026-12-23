// The light show in the 1.9 km bore, themed on the valley the road comes from:
//   swan lake at night (stars, aurora, snow peaks over water) -> blacklight gallery -> the nine suns over the nine-bend river -> light speed.
// Everything is drawn as light on the lining (straight-line shader code) plus three small meshes: neon arches, a flock of light swans, floor strips.
import * as THREE from 'three';
import {U,env} from '../core/env.js';
import {BORE_W,BORE_WALL,BORE_TOP,smoothstep} from './common.js';

/** gates, metres from the west mouth. One act hands over to the next at a gate: ink dots grow into the new picture within a few metres,
 *  no lit concrete in between */
export const GATES=[240,665,1108,1590,1825];
export const ACTS={swan:[238,242,663,667],uv:[663,667,1106,1110],suns:[1106,1110,1588,1592],warp:[1588,1592,1823,1827]};
export const SHOW={uShowK:{value:1},uShowS:{value:-1e4},uShowT0:{value:0},uTime:U.uTime,uShowB:{value:1},uPaint:{value:1}};

/** weights, lamp dimmer and the coloured light that falls on the road; shared by lining and road */
export const SHOW_GLSL=/*glsl*/`
uniform float uShowK,uShowS,uShowT0,uShowB;
float gFront=0.0;
/** weights at s; p runs across the surface in metres (round the lining, over the road) and shapes the dots of the front */
vec4 showW(float s,float p){
  float u=s-uShowT0,fw=fwidth(s);vec2 g=vec2(s+p,p-s)*1.05,f=fract(g)-0.5;float px=fwidth(g.x)+fwidth(g.y);
  u+=(0.5-length(f)*1.4142)*9.0*(1.0-smoothstep(0.5,1.4,px));float e=0.10+0.6*fw;
  float a=smoothstep(-e,e,u-${GATES[0].toFixed(1)}),b=smoothstep(-e,e,u-${GATES[1].toFixed(1)}),c=smoothstep(-e,e,u-${GATES[2].toFixed(1)}),d=smoothstep(-e,e,u-${GATES[3].toFixed(1)}),z=smoothstep(-e,e,u-${GATES[4].toFixed(1)});
  vec4 q=abs(vec4(u-${GATES[0].toFixed(1)},u-${GATES[1].toFixed(1)},u-${GATES[2].toFixed(1)},u-${GATES[3].toFixed(1)}));float n=min(min(min(q.x,q.y),min(q.z,q.w)),abs(u-${GATES[4].toFixed(1)}));gFront=(exp(-n*2.6)+0.30*exp(-n*0.55))*uShowK;
  return vec4(a-b,b-c,c-d,d-z)*uShowK;}
float showLamp(vec4 w){return 1.0-0.995*w.x-0.96*w.y-0.995*w.z-0.93*w.w;}
vec3 showHue(float x){return 0.5+0.5*cos(6.28318*(x+vec3(0.0,0.33,0.67)));}
vec3 showInk(float x){float k=0.5+0.5*cos(6.28318*x);return mix(mix(vec3(0.03,0.70,1.0),vec3(0.42,0.10,1.0),smoothstep(0.0,0.5,k)),vec3(1.0,0.06,0.55),smoothstep(0.5,1.0,k));}
float showBeat(float x){float f=fract(x);return exp(-f*5.0)+exp(-(1.0-f)*26.0);}
vec3 showFloor(float s,float d,float t,vec4 w){
  float u=s-uShowT0,e=abs(d);
  vec3 swan=vec3(0.05,0.20,0.36)*(0.75+0.35*sin(s*0.05+t*0.4))+vec3(0.04,0.42,0.26)*pow(0.5+0.5*sin(s*0.021+t*0.31+d*0.25),3.0);
  float c1=sin(s*1.3+d*2.1+t*1.1)+sin(d*3.1-s*0.7+t*1.6)+sin(s*0.9-d*1.4-t*0.9);swan+=vec3(0.10,0.38,0.42)*pow(max(0.0,1.0-abs(c1)*0.55),5.0);
  vec3 uv=vec3(0.26,0.05,0.62)*(0.65+0.35*smoothstep(1.0,4.6,e));
  float q=abs(fract((u-20.0)/42.0)-0.5)*42.0;vec3 sun=vec3(0.62,0.24,0.10)*(0.42+1.1*exp(-q*q*0.012));
  vec3 warp=showInk(s*0.012-t*0.45)*(0.05+0.55*showBeat(s/16.0+t*2.4))*uShowB;
  return swan*w.x+uv*w.y+sun*w.z+warp*w.w+vec3(0.72,0.90,1.10)*gFront*0.9;
}
`;

/** light thrown on the lining at (s along, h up, d side, a 0..1 over the section, col = wall colour, paint = graffiti) */
export const SHOW_WALL_GLSL=/*glsl*/`
uniform float uTime;
float showStars(vec2 p,float t){vec2 i=floor(p),f=fract(p)-0.5;float r=th21(i),r2=th21(i+17.3);vec2 o=(vec2(th21(i+3.1),th21(i+9.7))-0.5)*0.6;float l=length(f-o),px=max(fwidth(p.x),fwidth(p.y));
  float sz=mix(0.035,0.11,r2*r2);return smoothstep(sz+px,sz*0.2,l)*step(0.55,r)*(0.55+0.45*sin(t*(1.5+4.0*r2)+r*40.0))*min(1.0,0.10/max(px,0.02));}
vec3 showWall(float s,float h,float d,float a,float t,vec4 w,vec3 col,vec4 paint,float grout){
  float u=s-uShowT0,side=d>0.0?1.0:-1.0,up=smoothstep(1.6,6.2,h);vec3 e=vec3(0.0);
  if(w.x>0.001){
    // --- night over the lake: milky way along the crown, two curtains of aurora, peaks with a lit snow line, water below
    vec3 sky=mix(vec3(0.012,0.055,0.13),vec3(0.006,0.012,0.045),up);
    float mw=exp(-pow((a-0.5+0.05*sin(s*0.03))*7.0,2.0));sky+=vec3(0.10,0.09,0.17)*mw*(0.35+0.9*tvn(vec2(s*0.35,a*22.0)));
    float st=showStars(vec2(s*1.6,a*26.0),t)+0.8*showStars(vec2(s*3.1+7.0,a*50.0),t*1.3)*(0.4+mw);sky+=vec3(1.5,1.7,2.1)*st*smoothstep(2.4,3.6,h);
    float c1=0.36+0.07*sin(s*0.031+t*0.21)+0.03*sin(s*0.11-t*0.5),c2=0.66+0.06*sin(s*0.024-t*0.17)+0.03*sin(s*0.09+t*0.4);
    float r1=0.35+0.65*tvn(vec2(s*0.9+t*0.7,t*0.35)),r2=0.35+0.65*tvn(vec2(s*0.7-t*0.6,9.0+t*0.3));
    float k1=(a-c1),k2=(c2-a);float b1=exp(-max(k1,0.0)*13.0)*exp(-max(-k1,0.0)*70.0)*r1,b2=exp(-max(k2,0.0)*13.0)*exp(-max(-k2,0.0)*70.0)*r2;
    sky+=(mix(vec3(0.05,1.15,0.55),vec3(0.55,0.12,0.95),clamp(k1*7.0,0.0,1.0))*b1+mix(vec3(0.05,0.95,0.85),vec3(0.75,0.10,0.75),clamp(k2*7.0,0.0,1.0))*b2)*0.85*smoothstep(1.9,3.2,h);
    float x=s+side*91.0,n1=1.0-abs(2.0*tvn(vec2(x*0.13,3.0))-1.0),n2=1.0-abs(2.0*tvn(vec2(x*0.41+3.0,7.0))-1.0),n3=tvn(vec2(x*1.6,1.0));float rg=1.35+1.75*n1*n1+0.75*n2*n1+0.22*n3,rg2=1.5+1.9*pow(1.0-abs(2.0*tvn(vec2(x*0.09+40.0,1.0))-1.0),2.0)+0.4*tvn(vec2(x*0.7,4.0)),fw=fwidth(h)+0.012;sky=mix(sky,vec3(0.020,0.070,0.135)+vec3(0.05,0.13,0.18)*smoothstep(rg2-0.5,rg2,h),smoothstep(rg2+fw,rg2-fw,h));
    float mt=smoothstep(rg+fw,rg-fw,h),face=tvn(vec2(x*2.1+h*3.5,h*2.6)),snow=smoothstep(rg-0.95+0.7*face,rg-0.55+0.7*face,h);
    vec3 rock=mix(vec3(0.010,0.026,0.060),vec3(0.13,0.30,0.46)*(0.25+1.1*smoothstep(0.35,0.65,face)),snow);sky=mix(sky,rock,mt);
    float lk=smoothstep(1.12+0.012,1.12-0.012,h),rip=sin(h*46.0+sin(s*1.7+t*1.4)*1.5+t*2.2)*0.5+0.5;
    vec3 wat=vec3(0.012,0.060,0.10)+(vec3(0.03,0.42,0.30)*r1+vec3(0.10,0.20,0.36))*pow(rip,3.0)*(0.25+0.55*tvn(vec2(s*0.6-t*0.5,h*7.0)));sky=mix(sky,wat,lk);
    e+=sky*w.x;
  }
  if(w.y>0.001){
    // --- blacklight: the paint burns, the joints glow, everything else sinks into violet
    float tube=0.22+0.78*exp(-abs(h-2.71)*0.95);vec3 v=col*vec3(0.20,0.025,0.72)*0.62*tube+vec3(0.006,0.0,0.022);
    vec3 pc=paint.rgb/max(paint.a,0.02);float mx=max(pc.r,max(pc.g,pc.b)),mn=min(pc.r,min(pc.g,pc.b));vec3 hot=mix(vec3(mx),pc,1.0+0.75*(mx-mn))*(1.45+0.30*sin(t*2.2+floor(s/12.5)*2.1));
    v=mix(v,max(hot,vec3(0.0)),paint.a);
    v+=vec3(0.04,0.55,0.75)*grout*(1.0-paint.a)*0.16*step(h,2.55);
    // thrown paint, denser towards the vault
    vec2 p=vec2(s*0.55,a*11.0),i=floor(p),f=fract(p)-0.5;float r=th21(i+side),ang=atan(f.y,f.x),rad=0.10+0.22*th21(i+4.0),bl=rad*(0.72+0.28*sin(ang*7.0+r*20.0)*sin(ang*3.0+r*9.0)),px=fwidth(p.x)+0.01;
    float sp=smoothstep(bl+px,bl-px,length(f))*step(0.62,r)*smoothstep(2.9,3.6,h);v+=showHue(r*3.7)*vec3(1.0,0.85,1.0)*sp*0.85;
    float ln=smoothstep(0.05,0.0,abs(h-2.71))+0.5*exp(-abs(h-2.71)*5.0);v+=mix(vec3(1.0,0.08,0.75),vec3(0.05,0.85,1.0),0.5+0.5*sin(s*0.08-t*1.5))*ln*0.75*uShowB;
    e+=v*w.y;
  }
  if(w.z>0.001){
    // --- evening at the nine bends: dusk over the vault, a sun on each wall every 42 m (nine of them), the river carries each of them away
    vec3 dusk=mix(vec3(0.95,0.27,0.04),vec3(0.62,0.06,0.20),smoothstep(1.4,3.6,h));dusk=mix(dusk,vec3(0.10,0.04,0.24),smoothstep(3.2,5.9,h));dusk*=0.34;float ag=min(a,1.0-a)*ARCLEN-0.45;
    float ac=a*ARCLEN,cl=tvn(vec2(s*0.055+t*0.03,ac*1.05))*0.50+tvn(vec2(s*0.15-t*0.02,ac*2.6+4.0))*0.32+tvn(vec2(s*0.42,ac*6.0))*0.18,ce=smoothstep(0.40,0.86,cl);dusk+=mix(vec3(1.0,0.26,0.20),vec3(1.0,0.62,0.30),ce)*ce*smoothstep(1.9,3.6,h)*(0.62-0.30*smoothstep(4.6,6.4,h));
    float qn=(u-20.0)/42.0,q=(fract(qn)-0.5)*42.0,here=step(0.0,side*(mod(floor(qn),2.0)*2.0-1.0));vec2 sp=vec2(q,ag-2.75);float sl=length(sp),px=fwidth(sl)+0.01,ra=atan(sp.y,sp.x);
    dusk+=vec3(1.0,0.48,0.12)*(exp(-sl*0.62)*0.85+0.18*exp(-sl*0.16)*(0.6+0.4*sin(ra*18.0+t*0.7)))*here;
    dusk=mix(dusk,mix(vec3(2.3,0.62,0.10),vec3(2.6,1.35,0.32),smoothstep(-1.0,0.9,sp.y))*(1.0-0.75*smoothstep(0.42,0.5,abs(fract(sp.y*3.2)-0.5))*smoothstep(0.15,-0.9,sp.y)),smoothstep(1.18+px,1.18-px,sl)*here);
    float hill=1.55+0.42*tvn(vec2(s*0.07+side*5.0,2.0))+0.14*tvn(vec2(s*0.35,5.0)),fw=fwidth(h)+0.012;float gr=smoothstep(hill+fw,hill-fw,h);
    dusk=mix(dusk,vec3(0.020,0.012,0.022)+vec3(0.55,0.22,0.05)*smoothstep(hill-0.10,hill,h)*(0.25+0.75*exp(-q*q*0.02)*here),gr);
    float rc=0.86+0.36*sin(s*0.21)+0.13*sin(s*0.47+1.0),rw=0.20+0.07*sin(s*0.33);float rv=smoothstep(rw+fw,rw-fw,abs(h-rc))*gr;
    float gl=pow(0.5+0.5*sin(h*52.0+sin(s*2.3-t*2.0)*1.7),2.0);vec3 riv=vec3(1.0,0.50,0.16)*(0.45+0.55*gl)+vec3(1.9,1.2,0.5)*exp(-q*q*0.35)*gl*here;dusk=mix(dusk,riv,rv);
    e+=dusk*w.z;
  }
  if(w.w>0.001){
    // --- light speed: long streaks run at the driver, halftone rings chase them in ink colours
    float lane=floor(a*64.0),r=th21(vec2(lane,5.0)),r2=th21(vec2(lane,11.0)),sp=26.0+46.0*r2,f=fract((s+t*sp)/(34.0+30.0*r)+r);
    float str=pow(1.0-f,7.0)*step(0.35,r)*smoothstep(0.5,0.12,abs(fract(a*64.0)-0.5));vec3 v=vec3(0.018,0.010,0.050);
    vec3 ink=r<0.55?vec3(0.05,0.85,1.0):r<0.84?vec3(1.0,0.10,0.58):vec3(0.50,0.22,1.0);v+=ink*str*1.7;
    float b=showBeat(s/16.0+t*2.4);vec2 g=vec2(s*2.6,a*44.0)*mat2(0.707,-0.707,0.707,0.707);float dt=length(fract(g)-0.5),px=fwidth(g.x)+fwidth(g.y);
    float dot_=smoothstep(px,-px,dt-0.52*sqrt(clamp(b*0.85,0.0,1.0)));v+=showInk(s*0.012-t*0.45)*mix(dot_,b*0.55,smoothstep(0.35,0.9,px))*0.85;
    e+=v*w.w*(0.35+0.65*uShowB);
  }
  // --- light strips along both kerbs, all the way: a pulse runs ahead of the car
  float sh=smoothstep(0.045,0.02,abs(h-0.52))+0.35*exp(-abs(h-0.52)*9.0),ah=s-uShowS;
  vec3 sc=vec3(1.0,0.50,0.14)*(1.0-w.x-w.y-w.z-w.w)+vec3(0.10,0.80,0.95)*w.x+vec3(1.0,0.10,0.80)*w.y+vec3(1.0,0.42,0.08)*w.z+showInk(s*0.012-t*0.45)*w.w;
  float pl=0.20+1.1*exp(-abs(fract((ah-t*42.0)/60.0)-0.5)*14.0);
  return e+sc*sh*pl*0.95*uShowK*uShowB+vec3(0.72,0.90,1.10)*gFront*1.15;
}
`;

function archGeometry(tube=.045,out=.10){ // neon tube that follows the lining, a hand's breadth inside
  const p=[],W=BORE_W-out,H=BORE_TOP-BORE_WALL-out,N=30;p.push(new THREE.Vector3(W,.5,0),new THREE.Vector3(W,BORE_WALL*.55,0));
  for(let i=0;i<=N;i++){const t=i/N*Math.PI;p.push(new THREE.Vector3(Math.cos(t)*W,BORE_WALL+Math.sin(t)*H,0))}
  p.push(new THREE.Vector3(-W,BORE_WALL*.55,0),new THREE.Vector3(-W,.5,0));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p,false,'catmullrom',.1),84,tube,6,false);
}

const HAZE=/*glsl*/`float hz=exp(-length(vV)*0.0042);`;

export class TunnelShow{
  constructor(ctx,tunnel){
    this.ctx=ctx;this.t=tunnel;this.w=ctx.world;this.o={};this.group=new THREE.Group();this.group.name='tunnelShow';
    SHOW.uShowT0.value=tunnel.t0;this._arches();this._swans();
  }
  /** weights of the four acts at s (same curve as the shader) */
  weights(s){const u=s-this.t.t0,f=a=>smoothstep(a[0],a[1],u)*(1-smoothstep(a[2],a[3],u))*SHOW.uShowK.value;return[f(ACTS.swan),f(ACTS.uv),f(ACTS.suns),f(ACTS.warp)]}
  _arches(){
    const T=this.t,list=[],o=this.o,add=(a,b,step,kind)=>{for(let u=a;u<b;u+=step)list.push([T.t0+u,kind])};
    add(24,225,18,0);add(ACTS.uv[0]+24,ACTS.uv[2]-10,24,1);add(ACTS.warp[0]+10,ACTS.warp[3]-8,8,2);for(const g of GATES)list.push([T.t0+g,3]);
    const mat=new THREE.ShaderMaterial({uniforms:{...SHOW},toneMapped:false,vertexShader:`attribute vec2 aArch;varying vec2 vA;varying vec3 vV;varying float vY;varying float vN;
      void main(){vA=aArch;vY=position.y;vec4 m=viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.0);vV=m.xyz;vN=normalize((modelViewMatrix*instanceMatrix*vec4(normal,0.0)).xyz).z;gl_Position=projectionMatrix*m;}`,
      fragmentShader:`uniform float uTime,uShowK,uShowS,uShowB;varying vec2 vA;varying vec3 vV;varying float vY;varying float vN;
      vec3 hue(float x){float k=0.5+0.5*cos(6.28318*x);return mix(mix(vec3(0.03,0.70,1.0),vec3(0.42,0.10,1.0),smoothstep(0.0,0.5,k)),vec3(1.0,0.06,0.55),smoothstep(0.5,1.0,k));}
      void main(){float s=vA.x,k=vA.y,ah=s-uShowS;
        float wave=exp(-abs(fract((ah-uTime*42.0)/90.0)-0.5)*16.0),pass_=exp(-ah*ah*0.004);
        vec3 c=k<0.5?mix(vec3(1.0,0.55,0.16),vec3(1.0,0.90,0.70),wave)*(0.55+2.2*wave):k<1.5?(mod(floor(s/24.0),2.0)<0.5?vec3(1.0,0.06,0.72):vec3(0.05,0.80,1.0))*(1.5+0.5*sin(uTime*3.0+s)):k<2.5?hue(s*0.012-uTime*0.45)*(0.5+2.6*exp(-fract(s/16.0*0.5+uTime*1.2)*4.0)):vec3(0.75,0.90,1.0)*2.0;
        c+=c*pass_*1.2;c*=uShowB;c=mix(c,vec3(max(c.r,max(c.g,c.b))),0.30*vN*vN);${HAZE}gl_FragColor=vec4(c*uShowK*hz*1.5,1.0);}`});
    const g=archGeometry();g.setAttribute('aArch',new THREE.InstancedBufferAttribute(new Float32Array(list.flat()),2));
    const m=this.arches=new THREE.InstancedMesh(g,mat,list.length);m.frustumCulled=false;m.name='tunnelNeon';
    const M=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),P=new THREE.Vector3(),one=new THREE.Vector3(1,1,1);
    list.forEach(([s],i)=>{const p=T._frame(s,0,0,o);e.set(-Math.atan(o.grade),Math.atan2(o.tx,o.tz),0,'YXZ');M.compose(P.set(...p),q.setFromEuler(e),one);m.setMatrixAt(i,M)});this.group.add(m);
  }
  _swans(){ // solid birds made of light: a swept body and neck, wings in two parts that beat in the vertex shader, feathers cut in the fragment shader
    const pos=[],uv=[],wing=[],nor=[],v=(p,a,b,w,n)=>{pos.push(...p);uv.push(a,b);wing.push(w);nor.push(...n)};
    const rings=[[1.62,.115,.012],[1.50,.13,.045],[1.40,.135,.062],[1.28,.10,.045],[1.05,.03,.045],[.80,-.02,.060],[.55,-.03,.13],[.25,-.03,.21],[-.10,0,.215],[-.42,.03,.14],[-.72,.06,.05],[-1.0,.07,.01]],N=10; // z, y, radius
    const pt=(r,i)=>{const a=i/N*6.2832;return[[Math.cos(a)*r[2],r[1]+Math.sin(a)*r[2]*.85,r[0]],[Math.cos(a),Math.sin(a),0]]};
    for(let k=0;k<rings.length-1;k++)for(let i=0;i<N;i++){const A=pt(rings[k],i),B=pt(rings[k],i+1),C=pt(rings[k+1],i),D=pt(rings[k+1],i+1),h=k<2?2:0;for(const q of[A,C,B,B,C,D])v(q[0],h,0,0,q[1])}
    const prof=[[.08,.34,-.34],[.45,.46,-.44],[.85,.44,-.46],[1.20,.32,-.48],[1.50,.12,-.52],[1.74,-.16,-.58],[1.90,-.42,-.62]]; // x, leading z, trailing z
    const at=x=>{let k=0;while(k<prof.length-2&&x>prof[k+1][0])k++;const a=prof[k],b=prof[k+1],t=(x-a[0])/(b[0]-a[0]);return[a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]},K=16;
    for(const sd of[1,-1])for(let k=0;k<K;k++){const x0=.08+1.82*k/K,x1=.08+1.82*(k+1)/K,a=at(x0),b=at(x1);const q=(x,z,c)=>v([x*sd,.05-.05*c,z],x,c,sd,[0,1,0]);q(x0,a[0],0);q(x0,a[1],1);q(x1,b[0],0);q(x1,b[0],0);q(x0,a[1],1);q(x1,b[1],1)}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('aUv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('aWing',new THREE.Float32BufferAttribute(wing,1));
    const n=this.nSwan=5;g.setAttribute('aSw',new THREE.InstancedBufferAttribute(new Float32Array(n*2),2));
    const mat=new THREE.ShaderMaterial({uniforms:{...SHOW},transparent:true,depthWrite:true,side:THREE.DoubleSide,toneMapped:false,
      vertexShader:`attribute vec2 aUv;attribute float aWing;attribute vec2 aSw;uniform float uTime;varying vec2 vU;varying vec3 vV;varying float vA,vW,vR,vF;
      void main(){vU=aUv;vA=aSw.y;vW=abs(aWing);vF=0.0;vec3 p=position;float x=abs(p.x);if(aWing!=0.0){float f=uTime*4.4+aSw.x*2.3,a=0.40*sin(f)+0.14,b=0.52*sin(f-0.9);float i=min(x,0.75),o=max(x-0.75,0.0);p.x=aWing*(cos(a)*i+cos(a+b)*o);p.y+=sin(a)*i+sin(a+b)*o;vF=a+b*step(0.75,x);}else p.y+=-0.05*sin(uTime*4.4+aSw.x*2.3);
        vec4 m=viewMatrix*modelMatrix*instanceMatrix*vec4(p,1.0);vV=m.xyz;vR=normalize((viewMatrix*modelMatrix*instanceMatrix*vec4(normal,0.0)).xyz).y;gl_Position=projectionMatrix*m;}`,
      fragmentShader:`uniform float uTime,uShowK;varying vec2 vU;varying vec3 vV;varying float vA,vW,vR,vF;
      void main(){vec3 c;float al=1.0;
        if(vW>0.5){float fe=abs(fract(vU.x*7.5)-0.5)*2.0,cut=1.0-0.20*fe*fe*smoothstep(0.1,0.5,vU.x);if(vU.y>cut)discard;
          c=mix(vec3(1.0,1.05,1.10),vec3(0.16,0.62,0.95),smoothstep(0.05,0.95,vU.y));c=mix(c,vec3(0.25,0.95,0.80),0.55*smoothstep(1.1,1.9,vU.x));c*=1.0-0.45*smoothstep(0.80,1.0,fe)*smoothstep(0.30,0.60,vU.y);c*=0.85+0.30*vF;c+=vec3(0.5,0.7,0.8)*smoothstep(0.10,0.0,vU.y);}
        else{c=mix(vec3(0.10,0.34,0.62),vec3(1.05,1.10,1.12),smoothstep(-0.7,0.6,vR));if(vU.x>1.0)c=vec3(1.6,0.55,0.08);}
        ${HAZE}gl_FragColor=vec4(c*1.15*hz,smoothstep(0.0,0.6,vA)*uShowK);}`});
    const m=this.swans=new THREE.InstancedMesh(g,mat,n);m.frustumCulled=false;m.visible=false;m.renderOrder=12;m.name='tunnelSwans';this.lead=0;this.group.add(m);
  }
  update(dt){
    const c=this.ctx.car,T=this.t,k=this.ctx.game?.settings?.tunnelShow==='off'?0:1;SHOW.uShowK.value=k;SHOW.uPaint.value=this.ctx.game?.settings?.mode==='plain'?0:1;const mu=env.music;SHOW.uShowB.value=mu?1+mu.on*(mu.beat*1.25-.42):1;const on=!!c&&k>0&&c.s>T.t0-260&&c.s<T.t1+260;this.arches.visible=k>0&&on;
    if(!on){this.swans.visible=false;return}
    const dir=(c.fwd??1)>=-1?Math.sign((c.vel?.x||0)*this.w.sample(c.s,this.o).tx+(c.vel?.z||0)*this.o.tz)||this.dir||1:this.dir||1;this.dir=dir;SHOW.uShowS.value=c.s;
    // the flock waits over the lake, takes the car along and climbs away into the vault at the far shore
    const a=T.t0+ACTS.swan[0]+30,b=T.t0+ACTS.swan[3]-8,m=this.swans,t=U.uTime.value,M=this.M||(this.M=new THREE.Matrix4()),q=this.q||(this.q=new THREE.Quaternion()),e=this.e||(this.e=new THREE.Euler()),P=this.P||(this.P=new THREE.Vector3()),S=this.S||(this.S=new THREE.Vector3()),sw=m.geometry.attributes.aSw;
    let any=false;for(let i=0;i<this.nSwan;i++){
      const row=Math.ceil(i/2),sd=i%2?1:-1,s=c.s+dir*(15.4-row*3.9+.8*Math.sin(t*.5+i*1.7)),f=smoothstep(a-20,a+30,s)*(1-smoothstep(b-55,b,s));
      const d=i?sd*(row===1?2.35:3.3)+.16*Math.sin(t*.8+i*2.1):.2*Math.sin(t*.7),h=(i?row===1?4.35:2.95:3.55)+.14*Math.sin(t*1.1+i*1.3)+1.1*smoothstep(b-90,b-10,s);
      const p=T._frame(Math.min(T.t1-2,Math.max(T.t0+2,s)),d,h,this.o);e.set(-Math.atan(this.o.grade)*dir-.52-.10*Math.cos(t*1.1+i),Math.atan2(this.o.tx*dir,this.o.tz*dir),.12*Math.sin(t*.8+i*2.1),'YXZ');M.compose(P.set(...p),q.setFromEuler(e),S.setScalar(i?.80:1.05));m.setMatrixAt(i,M);sw.setXY(i,i*.83,f);any=any||f>.01;
    }
    m.visible=any;if(any){m.instanceMatrix.needsUpdate=true;sw.needsUpdate=true}
  }
}
