// Road surface material. Everything is evaluated in road coordinates: d = lateral metres (+ left), s = metres along.
import * as THREE from 'three';
import {U,SSR} from '../core/env.js';
import {SHOW,SHOW_GLSL} from './tunnelShow.js';
import {TU,SUN_PARS,NOISE_PARS,patchSun} from './glsl.js';

export const LAMP_PITCH=8;
/** irradiance from the two rows of tunnel lamps on a point (s, lateral, height) */
export const LAMP_GLSL=/*glsl*/`
float lampLight(float s,float d,float h,vec3 nrm){
  float L=0.0,c=floor(s/${LAMP_PITCH.toFixed(1)});
  for(int i=-1;i<=1;i++){
    float sk=(c+float(i)+0.5)*${LAMP_PITCH.toFixed(1)};
    for(int k=0;k<2;k++){
      float ld=k==0?2.35:-2.35;vec3 r=vec3(ld-d,5.95-h,sk-s);float r2=dot(r,r)+0.6;
      L+=max(0.0,dot(nrm,r)/sqrt(r2))*17.0/(r2+6.0);
    }
  }
  return L;
}
`;

const PARS=/*glsl*/`
uniform sampler2D uSat,uNoise;uniform mediump sampler2DArray uAlb,uNR;uniform vec3 uMean[8];
uniform float uWet,uPuddle,uSnow,uIce,uTime,uRain,uNight,uLights;uniform vec3 uCarPos,uCarFwd;
uniform sampler2D uSsrCol,uSsrDepth;uniform mat4 uSsrVP,uSsrV;uniform vec4 uSsrInfo;
varying vec4 vR;varying vec4 vE;varying vec2 vTg;varying vec3 vW;varying vec3 vNr;
float gRough;vec3 gNormal;vec3 gEmis;float gF90;float gSsrMask;float gShow=0.0;
const vec3 LUMA=vec3(0.2126,0.7152,0.0722);
// exact box-filtered coverage of a band of half width h centred on 0
float cov(float x,float h,float fw){return clamp((min(x+0.5*fw,h)-max(x-0.5*fw,-h))/fw,0.0,1.0);}
float pulseI(float x,float P,float L){return floor(x/P)*L+min(fract(x/P)*P,L);}
float dashCov(float s,float P,float L,float fw){return clamp((pulseI(s+0.5*fw,P,L)-pulseI(s-0.5*fw,P,L))/fw,0.0,1.0);}
float vorEdge(vec2 p){
  vec2 i=floor(p),f=fract(p);float a=8.0,b=8.0;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 o=vec2(th21(i+g),th21(i+g+17.31));vec2 r=g+o-f;float d=dot(r,r);if(d<a){b=a;a=d;}else if(d<b)b=d;}
  return sqrt(b)-sqrt(a);
}
vec2 ripples(vec2 p,float t){
  vec2 acc=vec2(0.0);
  for(int k=0;k<2;k++){
    vec2 q=p*(3.4+float(k)*1.3)+vec2(0.47,0.29)*float(k);vec2 c=floor(q),f=fract(q)-0.5;
    float ph=fract(t*(1.5+float(k)*0.3)+th21(c+float(k)*31.0));
    vec2 r=f-(vec2(th21(c+5.1),th21(c+9.7))-0.5)*0.4;float L=length(r);float x=L-ph*0.5;
    float a=sin(x*55.0)*exp(-abs(x)*24.0)*(1.0-ph)*(1.0-ph);acc+=r/(L+1e-4)*a;
  }
  return acc;
}
float longCrack(float d,float s,float seed,float d0){
  float on=smoothstep(0.50,0.62,tvn(vec2(s/21.0,seed)));if(on<=0.0)return 10.0;
  float wig=(tvn(vec2(s*0.42,seed+3.0))-0.5)*0.5+(tvn(vec2(s*2.1,seed+5.0))-0.5)*0.11+(tvn(vec2(s*9.0,seed+8.0))-0.5)*0.025;
  return d-d0-wig+(1.0-on)*0.04;
}

void roadSurface(inout vec3 outCol){
  float d=vR.x,s=vR.y,hw=vR.z,grv=vR.w,ad=abs(d);
  float camD=length(vW-cameraPosition);
  vec2 uv=vec2(d,s);
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  float fwd=abs(dx.x)+abs(dy.x)+1e-4,fws=abs(dx.y)+abs(dy.y)+1e-4;
  float tunnel=step(0.5,vE.w),open=1.0-tunnel;
  vec3 T=vec3(vTg.x,0.0,vTg.y),Lf=vec3(vTg.y,0.0,-vTg.x);
  vec3 Ng=normalize(vNr);
  float near=1.0-smoothstep(45.0,120.0,camD),mid=1.0-smoothstep(160.0,420.0,camD);

  // ---- wheel paths -------------------------------------------------------
  float lane=(d>0.0?1.0:-1.0)*hw*0.5;
  float a1=(d-lane-0.8)/0.3,a2=(d-lane+0.8)/0.3;
  float wp=exp(-a1*a1)+exp(-a2*a2);

  // ---- asphalt -------------------------------------------------------------
  vec3 tx1=textureGrad(uAlb,vec3(uv/3.1,6.0),dx/3.1,dy/3.1).rgb;
  vec4 nr=textureGrad(uNR,vec3(uv/3.1,6.0),dx/3.1,dy/3.1);
  vec3 tx2=textureGrad(uAlb,vec3(uv.yx/11.7+0.37,6.0),dx.yx/11.7,dy.yx/11.7).rgb;
  float agg=nr.a;
  vec3 col=tx1*mix(vec3(1.0),tx2/uMean[6],0.6)*0.74;
  // surfacing of different ages along the road
  float age=tvn(vec2(s/53.0,0.7))*0.7+tvn(vec2(s/13.0,4.2))*0.3;
  col*=mix(0.72,1.34,age);
  col*=0.9+0.2*tvn(vec2(d*0.8,s*0.17))+0.1*(tvn(vec2(d*3.0,s*1.1))-0.5);
  col*=1.0-0.2*wp*(0.7+0.6*tvn(vec2(d*2.0,s*0.09)));
  float oil=exp(-pow((d-lane)/0.3,2.0))*smoothstep(0.45,0.75,tvn(vec2(s*0.21,d*1.7+9.0)));
  col*=1.0-0.14*oil;
  float rough=0.87-0.055*wp-0.06*oil+(nr.b-0.8)*0.3;
  vec2 tn=(nr.rg*2.0-1.0)*(1.0-0.35*clamp(wp,0.0,1.0));

  // ---- repairs -------------------------------------------------------------
  float seal=0.0,crack=0.0;
  float cell=floor(s/27.0);
  if(th21(vec2(cell,11.0))<0.36){
    float sc=cell*27.0+5.0+17.0*th21(vec2(cell,12.0)),hl=0.9+3.4*th21(vec2(cell,13.0));
    float side=th21(vec2(cell,14.0))>0.5?1.0:-1.0,dc=side*hw*(th21(vec2(cell,15.0))>0.82?0.04:0.5),hd=0.65+1.05*th21(vec2(cell,16.0));
    vec2 q=abs(vec2(d-dc,s-sc))-vec2(hd,hl);float sdf=length(max(q,0.0))+min(max(q.x,q.y),0.0)+(tvn(uv*3.3)-0.5)*0.09;
    float ins=clamp(0.5-sdf/max(fwd,fws),0.0,1.0);float fresh=th21(vec2(cell,17.0));
    col=mix(col,tx1*(fresh>0.4?0.5:1.05)*(0.9+0.2*tvn(uv*1.7)),ins);rough=mix(rough,fresh>0.4?0.76:0.9,ins);
    seal=max(seal,cov(sdf,0.028,max(fwd,fws))*step(0.3,fresh));
  }
  cell=floor(s/14.0);
  if(th21(vec2(cell,21.0))<0.24){
    vec2 c=vec2((th21(vec2(cell,22.0))-0.5)*1.6*hw,cell*14.0+2.0+10.0*th21(vec2(cell,23.0)));
    float rad=0.2+0.36*th21(vec2(cell,24.0));vec2 q=uv-c;q.y*=0.72;
    float sdf=length(q)-rad+(tvn(uv*4.1)-0.5)*0.22;
    float ins=clamp(0.5-sdf/max(fwd,fws),0.0,1.0);
    col=mix(col,tx1*0.46,ins);rough=mix(rough,0.7,ins);tn*=1.0-ins*0.5;
    col*=1.0-0.35*cov(sdf,0.035,max(fwd,fws));
  }

  // ---- cracks and tar seals ------------------------------------------------
  if(mid>0.0){
    cell=floor(s/8.5);
    float r=th21(vec2(cell,1.7));
    if(r<0.66){
      float s0=cell*8.5+1.2+6.1*th21(vec2(cell,3.3));
      float wig=(tvn(vec2(d*1.25,cell*3.1))-0.5)*0.6+(tvn(vec2(d*5.1,cell))-0.5)*0.14+(tvn(vec2(d*17.0,cell+0.5))-0.5)*0.035;
      float x=s-s0-wig;
      float span=r<0.17?smoothstep(-0.2,0.3,d*(r<0.085?1.0:-1.0)):1.0;
      if(th21(vec2(cell,7.1))<0.55)seal=max(seal,cov(x,0.022+0.022*tvn(vec2(d*3.0,cell)),fws)*span);
      else crack=max(crack,cov(x,0.008+0.006*tvn(vec2(d*4.0,cell)),fws)*span);
    }
    float l1=longCrack(d,s,3.0,0.42),l2=longCrack(d,s,13.0,-hw*0.5-0.1),l3=longCrack(d,s,23.0,hw*0.5+0.35),l4=longCrack(d,s,33.0,hw-0.55);
    seal=max(seal,cov(l1,0.022,fwd));
    crack=max(crack,max(cov(l2,0.008,fwd),max(cov(l3,0.008,fwd),cov(l4,0.012,fwd))));
    float am=smoothstep(0.75,0.86,tvn(vec2(s/11.0,d*0.6+17.0)))*clamp(wp+smoothstep(hw-0.9,hw-0.3,ad),0.0,1.0);
    if(am>0.01&&near>0.0){float e=vorEdge(uv*4.6+vec2(tvn(uv*2.0),tvn(uv*2.0+7.0))*0.9);crack=max(crack,(1.0-smoothstep(0.012,0.055+fwd*3.0,e))*am*near*0.85);col*=1.0-0.08*am;}
    seal*=mid;crack*=mid;
  }
  col=mix(col,vec3(0.021,0.021,0.022),seal*0.93);rough=mix(rough,0.96,seal);tn*=1.0-seal*0.8;
  col*=1.0-0.72*crack;rough=mix(rough,0.95,crack);

  // ---- markings --------------------------------------------------------------
  float wear=smoothstep(0.2,0.66,tvn(vec2(d*13.0,s*3.7))*0.42+tvn(vec2(s*0.085,d*0.7+3.0))*0.8+(0.5-agg)*0.35);
  float solid=step(0.5,vE.x);
  float yel=solid>0.5?max(cov(d-0.115,0.062,fwd),cov(d+0.115,0.062,fwd)):cov(d,0.072,fwd)*dashCov(s,10.0,4.0,fws);
  float whi=max(cov(d-(hw-0.24),0.07,fwd),cov(d+(hw-0.24),0.07,fwd));
  float paintW=mix(0.5,1.0,wear);
  vec3 cY=vec3(0.74,0.45,0.022),cW=vec3(0.66,0.66,0.63);
  float dirtP=0.82+0.3*tvn(vec2(s*0.7,d*5.0));
  float pY=yel*paintW,pW=whi*paintW*(1.0-0.25*smoothstep(0.5,0.8,tvn(vec2(s*0.3,d))));
  col=mix(col,cY*dirtP,pY);col=mix(col,cW*dirtP,pW);
  float paint=max(pY,pW);rough=mix(rough,0.56,paint);tn*=1.0-paint*0.55;
  vec3 retroCol=cY*pY+cW*pW;

  // ---- tunnel pavement -------------------------------------------------------
  if(tunnel>0.5){
    vec3 cc=textureGrad(uAlb,vec3(uv/4.0,7.0),dx/4.0,dy/4.0).rgb;
    vec3 base=cc*0.52*(0.85+0.3*tvn(vec2(d*0.7,s*0.08)));
    base*=1.0-0.38*wp-0.2*oil;
    float joint=max(cov(fract(s/5.0+0.5)*5.0-2.5,0.012,fws),cov(d,0.01,fwd));
    base*=1.0-0.55*joint;
    base=mix(base,cY*0.8,pY);base=mix(base,cW*0.8,pW);
    col=base;rough=0.72-0.2*wp;
    tn=vec2(0.0);
  }

  // ---- shoulders, crumbling edge, gravel ------------------------------------
  float side=d>0.0?1.0:-1.0;
  float edgeN=(tvn(vec2(s*1.25,side*7.0))-0.5)*0.26+(tvn(vec2(s*6.5,d*3.0))-0.5)*0.11+(tvn(vec2(s*23.0,d*11.0))-0.5)*0.035*near;
  float off=ad-(hw+0.04+edgeN);
  float shoulder=clamp(0.5+off/max(fwd,0.03),0.0,1.0);
  float chips=smoothstep(0.68,0.74,tvn(uv*9.0))*smoothstep(hw-0.3,hw,ad);
  shoulder=max(shoulder,chips)*open;
  float gm=clamp((grv+(tvn(vec2(d*1.7,s*0.55))-0.5)*0.9+(tvn(uv*5.0)-0.5)*0.45-0.5)*4.0+0.5,0.0,1.0)*step(0.001,grv)*open;gm=max(gm,smoothstep(0.72,0.95,grv)*open);
  float loose=max(shoulder,gm);
  if(loose>0.0){
    vec3 g1=textureGrad(uAlb,vec3(uv/2.3,5.0),dx/2.3,dy/2.3).rgb;
    vec4 gn=textureGrad(uNR,vec3(uv/2.3,5.0),dx/2.3,dy/2.3);
    vec3 g2=textureGrad(uAlb,vec3(uv.yx/7.9+0.19,5.0),dx.yx/7.9,dy.yx/7.9).rgb;
    vec3 gk=g1/uMean[5]*mix(vec3(1.0),g2/uMean[5],0.6);
    vec3 sat=texture(uSat,(vW.xz+5120.0)/10240.0).rgb*0.78;
    vec3 verge=mix(vec3(0.155,0.13,0.1),sat,0.18);
    // shoulder: loose chippings fading into the verge soil
    vec3 sh=mix(mix(vec3(0.15,0.133,0.11),verge,smoothstep(hw+0.3,hw+1.25,ad)),verge,0.3)*gk;
    // gravel carriageway: compacted ruts, loose marbles between them and at the edges
    float rut=clamp(wp,0.0,1.0);
    vec3 gr=vec3(0.19,0.158,0.12)*mix(gk,vec3(1.0)+(gk-1.0)*0.45,rut);
    gr*=mix(1.0,0.74,rut)*(0.84+0.32*tvn(vec2(d*0.9,s*0.12)));
    float marbles=smoothstep(0.62,0.8,tvn(uv*13.0))*(1.0-rut)*(0.4+smoothstep(hw-1.0,hw-0.2,ad)+exp(-d*d*6.0));
    gr*=1.0+0.5*marbles*near;
    float wash=cov(fract(s/0.62)*0.62-0.31,0.11,fws)*smoothstep(0.55,0.75,tvn(vec2(s*0.08,d*0.4)))*rut*near;
    gr*=1.0-0.14*wash;
    vec3 lc=mix(sh,gr,gm);
    col=mix(col,lc,loose);
    rough=mix(rough,0.95-0.1*rut*gm,loose);
    tn=mix(tn,(gn.rg*2.0-1.0)*mix(1.0,0.55,rut*gm),loose);
    agg=mix(agg,gn.a,loose);
    retroCol*=1.0-loose;
    float outer=smoothstep(hw+0.75,hw+1.3,ad)*shoulder;col=mix(col,verge*gk,outer);
  }
  // dirt and grit washed onto the asphalt edge
  float grit=smoothstep(hw-0.75,hw,ad)*smoothstep(0.3,0.75,tvn(uv*vec2(4.0,0.7))+tvn(uv*19.0)*0.25)*(1.0-loose)*open;
  col=mix(col,vec3(0.16,0.135,0.105),grit*0.55);rough=mix(rough,0.95,grit*0.5);

  vec3 N=normalize(Ng+(Lf*tn.x+T*tn.y)*0.9*(1.0-smoothstep(60.0,200.0,camD)*0.7));

  // ---- weather ---------------------------------------------------------------
  float wet=uWet*open;
  float camber=vE.z;
  if(wet>0.001){
    float film=clamp(wet*(1.15-0.3*agg)+wp*wet*0.15,0.0,1.0);
    col*=mix(1.0,mix(0.52,0.7,loose),film);
    float wr=mix(0.42,0.23,clamp(wp,0.0,1.0))+0.12*(agg-0.4)+0.04*tvn(uv*vec2(1.3,0.4));
    rough=mix(rough,mix(wr,0.62,loose),film);
    N=normalize(mix(N,Ng,film*0.45));
  }
  float pud=0.0;
  if(uPuddle*open>0.005){
    float low=tvn(vec2(d*0.85,s*0.21))*0.6+tvn(vec2(d*2.4,s*0.75))*0.28+tvn(uv*7.0)*0.07+wp*(0.20+0.12*gm)+clamp(d*camber*4.0,-0.12,0.2)+smoothstep(hw-1.0,hw-0.1,ad)*0.12;
    float lvl=0.80-uPuddle*0.38;
    pud=smoothstep(lvl,lvl+0.085,low)*smoothstep(0.02,0.14,uPuddle);
    float damp=smoothstep(lvl-0.12,lvl,low)*smoothstep(0.02,0.14,uPuddle);
    col*=1.0-0.25*damp*(1.0-pud);rough=mix(rough,0.09,damp*(1.0-pud)*0.75);
    col=mix(col,mix(col*mix(0.62,0.28,smoothstep(0.35,1.0,pud)),vec3(0.060,0.050,0.036),gm*0.55*smoothstep(0.45,1.0,pud)),pud);col*=1.0+0.55*smoothstep(lvl-0.035,lvl,low)*(1.0-pud)*smoothstep(0.02,0.14,uPuddle)*loose; // pale silt line around each pool
    rough=mix(rough,0.012,pud);
    N=normalize(mix(N,vec3(0.0,1.0,0.0),pud*0.97));
    paint*=1.0-pud*0.4;
  }
  if(uRain*open>0.02&&camD<55.0){
    vec2 rp=ripples(uv,uTime)*uRain*(1.0-smoothstep(25.0,55.0,camD))*(0.12*wet+0.55*pud);
    N=normalize(N+Lf*rp.x+T*rp.y);
  }
  if(uSnow*open>0.001){
    float b1=(d-lane-0.8)/0.21,b2=(d-lane+0.8)/0.21;
    float track=clamp((exp(-b1*b1*b1*b1)+exp(-b2*b2*b2*b2))*(0.8+0.4*tvn(vec2(d*3.0,s*0.6))),0.0,1.0);
    float n=tvn(vec2(d*1.2,s*0.33))*0.45+tvn(vec2(d*5.0,s*3.5))*0.2+tvn(uv*17.0)*0.08;
    float th=n+0.42+smoothstep(hw-0.9,hw+0.2,ad)*0.3+exp(-d*d*9.0)*0.1+shoulder*0.15;
    float c=smoothstep(1.02-uSnow*0.9,1.24-uSnow*0.82,th);
    float compact=smoothstep(0.55,0.9,uSnow);
    float inTrack=track*(1.0-smoothstep(hw-0.5,hw,ad));
    vec3 fresh=vec3(0.76,0.79,0.84)*(0.92+0.16*tvn(uv*6.0));
    vec3 compacted=vec3(0.44,0.45,0.47)*(0.85+0.3*tvn(vec2(d*9.0,s*1.3)));
    float tw_=tvn(vec2(d*2.1,s*0.7))*1.9+tvn(vec2(d*0.7,s*0.13))*3.1;float tread=0.95+0.10*smoothstep(0.35,0.65,fract(s*4.5+abs(fract(d*3.0+tw_*0.2)-0.5)*1.4+tw_))*tvn(vec2(d*6.0,s*1.7));
    float cT=c*mix(0.12,1.0,compact*(0.55+0.45*tvn(vec2(d*4.0,s*0.9))));
    float cov_=mix(c,cT,inTrack);
    vec3 sc=mix(fresh,compacted*mix(1.0,tread,near),inTrack);
    // slush and meltwater at the margins of the bare tracks
    col*=1.0-0.35*inTrack*uSnow*(1.0-cov_);rough=mix(rough,0.2,inTrack*uSnow*(1.0-cov_)*0.8);
    col=mix(col,sc,cov_);rough=mix(rough,mix(0.7,0.38,inTrack),cov_);
    vec2 sb=vec2(tvn(uv*4.0)-0.5,tvn(uv*4.0+9.0)-0.5)*0.35*(1.0-inTrack*0.7);
    float ridge=(exp(-pow((ad-(hw-0.15))/0.22,2.0)))*uSnow;
    vec3 sn=normalize(Ng+Lf*(sb.x+ridge*side*(ad-(hw-0.15))*2.2)+T*sb.y);
    N=normalize(mix(N,sn,cov_));
    retroCol*=1.0-cov_;paint*=1.0-cov_;pud*=1.0-cov_;
  }
  if(uIce*open>0.01){
    float ic=uIce*smoothstep(0.3,0.7,tvn(vec2(d*0.9,s*0.14))+wp*0.25);
    rough=mix(rough,0.07,ic*0.85);col=mix(col,col*vec3(0.9,0.98,1.1)+0.012,ic);N=normalize(mix(N,Ng,ic*0.8));
  }

  // dry chip seal barely reflects at grazing angles; tar is matt; water and ice restore the sheen
  float sheen=mix(0.42,0.6,paint);sheen=mix(sheen,0.06,seal);sheen=mix(sheen,1.0,max(wet*(1.0-loose*0.6),pud));sheen=max(sheen,uIce*open*0.8);
  gF90=sheen;
  gSsrMask=clamp(max(pud,wet*(1.0-loose*0.75)*smoothstep(0.46,0.14,rough)*0.62),0.0,1.0)*(1.0-smoothstep(95.0,190.0,camD))*open;
  // specular anti-aliasing at distance
  rough=max(rough,0.05+0.22*smoothstep(80.0,500.0,camD)*(1.0-pud));
  outCol=col;gRough=rough;gNormal=N;

  // ---- emissive: tunnel lamps and retro-reflective paint ----------------------
  gEmis=vec3(0.0);
  if(tunnel>0.5){
    float L=lampLight(s,d,0.0,vec3(0.0,1.0,0.0));
    vec4 sw=showW(s,d);vec3 fl=showFloor(s,d,uTime,sw);
    gEmis+=(col*vec3(1.0,0.90,0.76)*L*0.6*showLamp(sw)+fl*(col*0.95+0.012))*vE.y;
    float sws=sw.x+sw.y+sw.z+sw.w;gShow=sws;gRough=mix(gRough,0.13+0.10*tvn(vec2(s*0.6,d*0.8)),sws);gF90=mix(gF90,1.0,sws);gSsrMask=max(gSsrMask,0.92*sws*(1.0-smoothstep(95.0,190.0,length(vW-cameraPosition))));
    outCol*=1.0-0.75*sws;
  }
  float dk=max(uNight,vE.y);
  if(dk>0.01&&uLights>0.0){
    vec3 to=vW-uCarPos;float l=length(to.xz);
    float c=dot(to.xz/max(l,0.01),uCarFwd.xz);
    float retro=smoothstep(0.9,0.985,c)*smoothstep(150.0,35.0,l)*smoothstep(3.0,9.0,l);
    gEmis+=retroCol*retro*dk*uLights*0.45;
  }
  terrSun(vW);gSunVis*=1.0-vE.y;
}
// Screen-space reflections of mountains, guardrails, trees, arches and car lights on wet asphalt and puddles
vec4 roadSSR(vec3 wPos,vec3 wN){
  if(uSsrInfo.w<0.5||gSsrMask<0.02)return vec4(0.0);
  vec3 V=normalize(cameraPosition-wPos);
  vec3 R=reflect(-V,wN);
  if(R.y<-0.06)return vec4(0.0);
  float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
  float tPrev=0.0,t=0.42+0.25*jitter;
  vec3 ro=wPos+wN*0.06;
  bool hit=false;vec2 hitUv=vec2(0.0);
  for(int i=0;i<16;i++){
    vec3 p=ro+R*t;
    vec4 cp=uSsrVP*vec4(p,1.0);
    if(cp.w>0.12){
      vec2 uv=cp.xy/cp.w*0.5+0.5;
      if(uv.x<0.004||uv.x>0.996||uv.y<0.004||uv.y>0.996)break;
      float rz=-(uSsrV*vec4(p,1.0)).z;
      float sz=textureLod(uSsrDepth,uv,0.0).r;
      float dz=rz-sz;
      float thick=max(1.25,t*0.50);
      if(dz>0.03&&dz<thick&&sz<12000.0){
        // 3-step binary refinement for crisp guardrail / mountain / lamp silhouettes
        float lo=tPrev,hi=t;
        for(int k=0;k<3;k++){
          float mid=0.5*(lo+hi);
          vec3 pm=ro+R*mid;vec4 cm=uSsrVP*vec4(pm,1.0);
          vec2 uvm=cm.xy/max(cm.w,0.01)*0.5+0.5;
          float rzm=-(uSsrV*vec4(pm,1.0)).z,szm=textureLod(uSsrDepth,uvm,0.0).r;
          if(rzm>szm+0.02)hi=mid;else lo=mid;
        }
        vec3 pf=ro+R*hi;vec4 cf=uSsrVP*vec4(pf,1.0);
        hitUv=cf.xy/max(cf.w,0.01)*0.5+0.5;
        hit=true;break;
      }
    }
    tPrev=t;t*=1.56;
  }
  if(!hit)return vec4(0.0);
  float edge=smoothstep(0.0,0.09,hitUv.x)*smoothstep(1.0,0.91,hitUv.x)*smoothstep(0.0,0.06,hitUv.y)*smoothstep(1.0,0.86,hitUv.y);
  // soft 5-tap blur proportional to surface roughness so damp asphalt looks streaky while puddles are mirror-crisp
  vec2 rad=(0.4+gRough*16.0)/max(uSsrInfo.xy,vec2(1.0));
  vec3 c=textureLod(uSsrCol,hitUv,0.0).rgb*0.40
        +(textureLod(uSsrCol,clamp(hitUv+vec2(rad.x,0.0),vec2(0.004),vec2(0.996)),0.0).rgb
         +textureLod(uSsrCol,clamp(hitUv-vec2(rad.x,0.0),vec2(0.004),vec2(0.996)),0.0).rgb
         +textureLod(uSsrCol,clamp(hitUv+vec2(0.0,rad.y*1.8),vec2(0.004),vec2(0.996)),0.0).rgb
         +textureLod(uSsrCol,clamp(hitUv-vec2(0.0,rad.y*1.8),vec2(0.004),vec2(0.996)),0.0).rgb)*0.15;
  float ndv=clamp(dot(wN,V),0.0,1.0);
  float fres=0.05+0.95*pow(1.0-ndv,4.0);fres=mix(fres,0.22+0.78*fres,gShow);
  return vec4(c,edge*gSsrMask*fres*0.92);
}
`;

export function roadMaterial(maps,layers){
  const ssrDummy=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);ssrDummy.needsUpdate=true;
  const ssrFallback={uSsrCol:{value:ssrDummy},uSsrDepth:{value:ssrDummy},uSsrVP:{value:new THREE.Matrix4()},uSsrV:{value:new THREE.Matrix4()},uSsrInfo:{value:new THREE.Vector4()}};
  const uniforms={uSat:{value:maps.sat},uNoise:{value:maps.noise},uAlb:{value:layers.alb},uNR:{value:layers.nr},uMean:{value:layers.mean},
    uWet:U.uWet,uPuddle:U.uPuddle,uSnow:U.uSnow,uIce:U.uIce,uTime:U.uTime,uRain:U.uRain,uNight:U.uNight,uCarPos:U.uCarPos,uCarFwd:TU.uCarFwd,uLights:TU.uLights};
  const mat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.85,metalness:0});
  mat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,uniforms,SHOW);
    for(const k in ssrFallback)if(!(k in sh.uniforms))sh.uniforms[k]=ssrFallback[k];
    for(const k in SSR){SSR[k].value??=ssrDummy;sh.uniforms[k]=SSR[k]}
    sh.vertexShader=sh.vertexShader
      .replace('#include <common>','#include <common>\nattribute vec4 aRoad;attribute vec4 aExtra;attribute vec2 aTan;varying vec4 vR;varying vec4 vE;varying vec2 vTg;varying vec3 vW;varying vec3 vNr;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvR=aRoad;vE=aExtra;vTg=aTan;vW=position;vNr=normal;');
    sh.fragmentShader=sh.fragmentShader
      .replace('#include <common>','#include <common>\n'+SUN_PARS+NOISE_PARS+LAMP_GLSL+SHOW_GLSL+PARS)
      .replace('#include <map_fragment>','roadSurface(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=gRough;')
      .replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\nmaterial.specularF90=gF90;material.specularColor*=mix(0.6,1.0,gF90);material.specularColorBlended*=mix(0.6,1.0,gF90);')
      .replace('#include <normal_fragment_maps>','normal=normalize((viewMatrix*vec4(gNormal,0.0)).xyz);')
      .replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=gEmis;')
      .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n{reflectedLight.indirectSpecular*=1.0-0.965*vE.y;vec4 ssr=roadSSR(vW,gNormal);if(ssr.a>0.002)reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,ssr.rgb,ssr.a);}')
      .replace('#include <aomap_fragment>','reflectedLight.indirectDiffuse*=1.0-0.965*vE.y;');
    patchSun(sh);
  };
  mat.customProgramCacheKey=()=>'road-v2';
  return mat;
}
