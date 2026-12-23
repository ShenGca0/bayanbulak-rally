// Terrain surface material: MeshStandardMaterial + splatting. Also the matching shadow-depth material (same geomorph).
import * as THREE from 'three';
import {U} from '../core/env.js';
import {TU,SUN_PARS,NOISE_PARS,BORE_GLSL,patchSun} from './glsl.js';

const MORPH_PARS=/*glsl*/`
attribute vec4 aMorph;attribute vec2 aData;uniform vec3 uViewPos;
float gMorph;
`;
const MORPH_K=/*glsl*/`gMorph=smoothstep(aMorph.w*0.66,aMorph.w*0.97,distance(uViewPos,position));`;

/** ground colour for the coarse distant mesh, worked out once per vertex from height, slope, relief and the surveyed ground tint */
const FAR_VS=/*glsl*/`
uniform sampler2D uSat,uMapN,uNoise;uniform float uWet,uSnow;varying vec3 vFC;varying vec4 vFX;varying vec3 vFS;
void farPaint(vec3 p,vec3 N){
  float rel=aData.y<0.0?clamp(-aData.y*2.0-1.0,-1.0,1.0):0.0;
  float cd=distance(uViewPos,p),c=cd/62.0;vec2 uvW=(p.xz+5120.0)/10240.0;float inMap=step(0.0,uvW.x)*step(uvW.x,1.0)*step(0.0,uvW.y)*step(uvW.y,1.0);
  #define FN(k) textureLod(uNoise,p.xz/(k),log2(max(1.0,c*256.0/(k)/3.0)))
  vec4 mn=textureLod(uMapN,uvW,log2(max(1.0,c/10.0))),n1=FN(431.0),n2=FN(67.0),n4=FN(170.0),n5=textureLod(uNoise,p.xz/29.0,0.0);vec3 sat=textureLod(uSat,uvW,1.0+log2(max(1.0,c/10.0))).rgb*0.78;
  float curv=(mn.a-0.5)*inMap,ny=N.y,slope=1.0-ny,el=p.y+2500.0+(n1.r-0.5)*190.0+(n2.r-0.5)*50.0,slum=dot(sat,vec3(0.2126,0.7152,0.0722)),green=(sat.g-0.5*(sat.r+sat.b))/(slum+0.02);
  float rock=smoothstep(0.15,0.28,slope+(n2.g-0.5)*0.14+smoothstep(3280.0,3700.0,el)*0.07-curv*0.35+rel*0.16),high=smoothstep(3020.0,3380.0,el);
  float scree=max(smoothstep(0.05,0.15,slope+(n2.a-0.5)*0.15)*high,smoothstep(0.56,0.72,n1.g)*smoothstep(0.07,0.17,slope));scree=max(scree,smoothstep(3320.0,3560.0,el+(n2.b-0.5)*260.0)*0.9);
  scree=max(scree,max(smoothstep(0.0,-0.10,curv),smoothstep(-0.05,-0.42,rel))*smoothstep(0.07,0.24,slope)*0.85)*(1.0-rock);
  float veg=smoothstep(3460.0,3180.0,el)*(1.0-smoothstep(0.13,0.29,slope))*smoothstep(-0.28,0.22,(n1.b-0.5)*1.3+(n2.a-0.5)*0.9+green*2.2+smoothstep(3300.0,2850.0,el)*0.18+curv*1.2+0.08);
  float grass=veg*(1.0-rock)*(1.0-scree*0.75);scree*=1.0-grass;float dirt=max(0.0,1.0-rock-scree-grass),lush=smoothstep(3380.0,2900.0,el);
  vec3 meadow=mix(vec3(0.105,0.108,0.036),vec3(0.048,0.088,0.019),clamp((n1.a-0.3)*1.8+green*1.6,0.0,1.0)*lush);meadow=mix(meadow,vec3(0.17,0.135,0.055),smoothstep(0.55,0.75,n2.b)*0.65);
  float southRed=smoothstep(2950.0,2620.0,el)*smoothstep(0.45,0.65,n1.g);vec3 warm=mix(vec3(1.0),vec3(1.18,0.9,0.75),southRed);
  float by=p.y*0.11+(n1.a-0.5)*3.5+p.x*0.0055+p.z*0.0022,band=0.5+0.5*sin(by*1.8+1.4*sin(by*0.58)),bk=1.0-smoothstep(0.25,1.1,c*0.135*sqrt(max(0.0,1.0-ny*ny)));
  vec3 strata=mix(vec3(1.0),mix(vec3(0.87,0.88,0.90),vec3(1.12,1.04,0.92),smoothstep(0.3,0.7,band)),bk)*mix(vec3(1.0),vec3(1.16,0.98,0.78),smoothstep(0.55,0.75,n2.b)*0.6);
  vec3 cRock=mix(vec3(0.155,0.142,0.126),sat*0.9,0.42)*strata*(0.84+n2.a*0.32)*warm,cScree=mix(vec3(0.165,0.148,0.128),sat,0.42)*(0.88+n4.r*0.24),cDirt=mix(sat,vec3(0.17,0.12,0.072),0.3)*(0.85+n2.r*0.3)*warm,cGrass=mix(meadow,sat*vec3(0.78,0.98,0.68),0.32)*(0.86+n2.g*0.28);
  vec3 col=cRock*rock+cScree*scree+cDirt*dirt+cGrass*grass;col*=1.0+(n5.r-0.5)*(0.12+0.24*(1.0-grass));col=mix(col,col*vec3(1.12,0.98,0.82),(n5.b-0.4)*0.7*(1.0-grass));col*=(1.0+clamp(curv*1.0,-0.22,0.24))*(1.0+rel*0.28);
  col*=mix(1.0,0.6,uWet);
  vFC=col;vFX=vec4(mix(1.0,mn.b,inMap)*(1.0+min(rel,0.0)*0.40),rock,0.93-uWet*0.3,1.0-grass);vFS=vec3(el,curv,grass);
}
`;

const SURFACE=/*glsl*/`
uniform sampler2D uSat,uMapN,uNoise;uniform mediump sampler2DArray uAlb,uNR;uniform vec3 uMean[9];
uniform float uWet,uPuddle,uSnow,uIce,uTime,uRain,uDetailFar;
uniform vec2 uFar;varying vec3 vFC;varying vec4 vFX;varying vec3 vFS;
float gRough;vec3 gNormal;float gAO;float gSeep=0.0,gLedge=0.0,gCrack=0.0,gFace=1.0;
const vec3 LUMA=vec3(0.2126,0.7152,0.0722);

float gQ15=1.0; // the 15 m hillside scan is only used where its repeats cannot line up into a grid
void planar(float L,float size,vec2 p,vec2 dx,vec2 dy,float mk,out vec3 col,out vec4 nr){
  vec2 uv=p/size,ux=dx/size,uy=dy/size;
  vec3 c1=textureGrad(uAlb,vec3(uv,L),ux,uy).rgb;nr=textureGrad(uNR,vec3(uv,L),ux,uy);
  const mat2 R=mat2(0.8,-0.6,0.6,0.8);
  vec3 c2=textureGrad(uAlb,vec3(R*uv*0.31+vec2(0.37,0.19),L),R*ux*0.31,R*uy*0.31).rgb;
  vec3 m=uMean[int(L)];
  // meadow and soil: the second scale is a scanned hillside (15 m), with its own relief
  if(L<1.5){vec2 q=p/15.0;vec4 tf=textureGrad(uNR,vec3(q,8.0),dx/15.0,dy/15.0);c2=textureGrad(uAlb,vec3(q,8.0),dx/15.0,dy/15.0).rgb/uMean[8]*m;c2=mix(m,mix(c2,c2*c2/m,0.35),gQ15);nr.rg+=(tf.rg-0.5)*0.75*gQ15;nr.a=mix(nr.a,tf.a,0.35*gQ15);}
  col=c1*mix(vec3(1.0),c2/m,0.55)*mix(1.0,dot(c2,LUMA)/dot(m,LUMA),mk*0.35);
}

// far meadow and scree: two turned cuts of the scan in irregular patches
void macroLayer(float L,vec2 p,vec2 dx,vec2 dy,out vec3 c,out vec4 o){
  const mat2 R=mat2(0.755,-0.656,0.656,0.755),Q=mat2(-0.292,0.956,-0.956,-0.292);
  float pb=smoothstep(0.42,0.58,textureGrad(uNoise,p/173.0,dx/173.0,dy/173.0).b);
  vec2 u=R*p/53.0,v=Q*p/87.0+vec2(0.31,0.67);
  vec3 a=textureGrad(uAlb,vec3(u,L),R*dx/53.0,R*dy/53.0).rgb,b=textureGrad(uAlb,vec3(v,L),Q*dx/87.0,Q*dy/87.0).rgb;
  vec4 na=textureGrad(uNR,vec3(u,L),R*dx/53.0,R*dy/53.0),nb=textureGrad(uNR,vec3(v,L),Q*dx/87.0,Q*dy/87.0);
  na.rg=((na.rg*2.0-1.0)*R)*0.5+0.5;nb.rg=((nb.rg*2.0-1.0)*Q)*0.5+0.5;c=mix(a,b,pb);o=mix(na,nb,pb);
}

// one projection of the cliff: broad slabs, then cracks and grain that only exist up close
void rockFace(vec2 q,vec2 dx,vec2 dy,float SZ,float nearK,out vec3 c,out vec4 o){
  const mat2 Rr=mat2(0.8,-0.6,0.6,0.8);
  vec4 r=textureGrad(uNR,vec3(q/SZ,2.0),dx/SZ,dy/SZ);vec3 a1=textureGrad(uAlb,vec3(q/SZ,2.0),dx/SZ,dy/SZ).rgb;
  // a second cut of the same scan, turned and larger, takes over in patches so that no block repeats across the wall
  float pb=smoothstep(0.40,0.60,textureGrad(uNoise,q/41.0,dx/41.0,dy/41.0).b+(r.a-0.5)*0.22);
  if(pb>0.003){const mat2 Rb=mat2(-0.454,-0.891,0.891,-0.454);float sb=SZ*1.43;vec2 qb=Rb*q/sb+vec2(0.23,0.61),bx=Rb*dx/sb,by=Rb*dy/sb;vec4 rb=textureGrad(uNR,vec3(qb,2.0),bx,by);vec2 tb=(rb.rg*2.0-1.0)*Rb;r=mix(r,vec4(tb*0.5+0.5,rb.ba),pb);a1=mix(a1,textureGrad(uAlb,vec3(qb,2.0),bx,by).rgb,pb);}
  vec2 u2=Rr*q/SZ*0.37+vec2(0.41,0.17);vec3 a2=textureGrad(uAlb,vec3(u2,3.0),Rr*dx/SZ*0.37,Rr*dy/SZ*0.37).rgb;
  c=mix(a1,a1*(a2/uMean[3]),0.42);vec2 t=r.rg*2.0-1.0;float h=r.a;
  if(nearK>0.0){
    vec2 m=Rr*q,mx=Rr*dx,my=Rr*dy;
    vec4 d1=textureGrad(uNR,vec3(m/1.9,2.0),mx/1.9,my/1.9),d2=textureGrad(uNR,vec3(q/0.83+0.3,3.0),dx/0.83,dy/0.83);
    vec3 e1=textureGrad(uAlb,vec3(m/1.9,2.0),mx/1.9,my/1.9).rgb/uMean[2],e2=textureGrad(uAlb,vec3(q/0.83+0.3,3.0),dx/0.83,dy/0.83).rgb/uMean[3];
    vec2 t1=d1.rg*2.0-1.0;t1=vec2(0.8*t1.x+0.6*t1.y,-0.6*t1.x+0.8*t1.y);t+=(t1*0.85+(d2.rg*2.0-1.0)*0.45)*nearK;
    c*=mix(vec3(1.0),e1*mix(vec3(1.0),e2,0.45),nearK*0.85);h=mix(h,h*0.5+d1.a*0.35+d2.a*0.15,nearK);
  }
  o=vec4(t,r.b,h);
}

// the 7.5 m cut near, a 52 m cut far away: a wall across the valley shows buttresses, not a weave
void rockCut(vec2 q,vec2 dx,vec2 dy,float SZ,float nearK,float farK,out vec3 c,out vec4 o){
  if(farK<0.995)rockFace(q,dx,dy,SZ,nearK,c,o);
  if(farK>0.005){vec3 c2;vec4 o2;const mat2 R=mat2(0.921,-0.390,0.390,0.921);rockFace(R*q,R*dx,R*dy,52.0,0.0,c2,o2);o2.xy=o2.xy*R*1.15;if(farK<0.995){c=mix(c,c2,farK);o=mix(o,o2,farK);}else{c=c2;o=o2;}}
}

float fh21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float fvn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(fh21(i),fh21(i+vec2(1,0)),f.x),mix(fh21(i+vec2(0,1)),fh21(i+vec2(1,1)),f.x),f.y);} // same patches as props/shaders.js pvn
vec4 vnd(vec3 p);
vec3 th33(vec3 q){q=fract(q*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yxx)*q.zyx);}
/** broken blocks: the cell a point belongs to (random numbers) and how far it is from the joint to the next one */
vec4 blocks(vec3 q){
  vec3 i=floor(q-0.5),f=q-i;float d1=9.0,d2=9.0;vec3 id=vec3(0.0);
  for(int k=0;k<8;k++){vec3 o=vec3(float(k&1),float((k>>1)&1),float(k>>2)),h=th33(i+o),r=o+0.5+(h-0.5)*0.72-f;float d=dot(r,r);if(d<d1){d2=d1;d1=d;id=h;}else if(d<d2)d2=d;}
  return vec4(id,sqrt(d2)-sqrt(d1));
}
/** the structure of a cliff at every size the picture can hold: beds that dip, split into blocks, split again. Worked out in space, so nothing repeats.
 *  Every block faces its own way. cr = joints 0..1, tv = tone */
void cliff(vec3 p,float fp,inout vec3 n,out float cr,out float tv){
  vec4 w0=vnd(p/23.0),w1=vnd(p/5.3+7.0);cr=0.0;tv=(w0.x-0.5)*0.45;
  vec3 q=p+(w0.x-0.5)*vec3(7.0,5.0,-7.0)+(w1.x-0.5)*vec3(1.3,0.9,-1.3);q=vec3(q.x*0.94+q.y*0.34,q.y*0.94-q.x*0.30+q.z*0.13,q.z);
  vec3 T=vec3(0.0);float L=9.0,A=0.62;
  for(int i=0;i<4;i++){
    float w=1.0-smoothstep(0.10,0.34,fp/L);if(w<=0.0)break;
    vec4 b=blocks(q*vec3(1.0,2.15-float(i)*0.25,1.0)/L+float(i)*19.7);
    T+=(b.xyz-0.5)*vec3(1.0,1.25,1.0)*A*w;float jw=0.035+0.9*fp/L;
    cr=max(cr,(1.0-smoothstep(jw*0.35,jw,b.w))*w*(0.95-float(i)*0.13)*smoothstep(0.18,0.55,b.y+w1.x*0.5));
    tv+=(b.z-0.5)*w*(0.40-float(i)*0.05);q=q.zxy*vec3(1.0,1.0,-1.0)+(w1.yzw)*0.05*L;if(i==0)q=q.yzx;L*=0.36;A*=0.86;
  }
  n=normalize(n+(T-dot(T,n)*n)+(w1.yzw-dot(w1.yzw,n)*n)*-0.10);
}
void nearSurface(inout vec3 albedo,vec3 p,float cd,vec3 dpx,vec3 dpy){
  vec2 uvW=(p.xz+5120.0)/10240.0;
  float inMap=step(0.0,uvW.x)*step(uvW.x,1.0)*step(0.0,uvW.y)*step(uvW.y,1.0);
  vec3 Ng=normalize(vTN);
  vec4 mn=textureGrad(uMapN,uvW,dpx.xz/10240.0,dpy.xz/10240.0);
  vec3 farN=vec3(mn.r*2.0-1.0,0.0,mn.g*2.0-1.0);farN.y=sqrt(max(0.05,1.0-dot(farN.xz,farN.xz)));
  float farW=smoothstep(90.0,520.0,cd)*inMap;
  Ng=normalize(mix(Ng,farN,farW*0.8));
  float curv=(mn.a-0.5)*inMap;
  vec4 n1=textureGrad(uNoise,p.xz/431.0,dpx.xz/431.0,dpy.xz/431.0),n2=textureGrad(uNoise,p.xz/67.0,dpx.xz/67.0,dpy.xz/67.0),n3=textureGrad(uNoise,p.xz/11.3,dpx.xz/11.3,dpy.xz/11.3);

  // diagonal erosional chutes and ribs on steep ground (organic, warped — avoids vertical striping)
  float sx=abs(Ng.x),sz=abs(Ng.z),sw=max(sx+sz,0.001);
  float wOff=(n2.r-0.5)*1.35+(n1.b-0.5)*0.8;
  vec2 cUvA=vec2((p.z+p.y*0.28)/54.0+wOff*0.35,(p.y-p.z*0.18)/175.0+p.x/600.0);
  vec2 cUvB=vec2((p.x-p.y*0.26)/54.0-wOff*0.35,(p.y+p.x*0.18)/175.0+p.z/600.0);
  float chA=textureGrad(uNoise,cUvA,vec2(dpx.z/54.0,dpx.y/175.0),vec2(dpy.z/54.0,dpy.y/175.0)).r;
  float chB=textureGrad(uNoise,cUvB,vec2(dpx.x/54.0,dpx.y/175.0),vec2(dpy.x/54.0,dpy.y/175.0)).r;
  float chA2=textureGrad(uNoise,vec2((p.z-p.y*0.32)/26.0+0.31+wOff*0.4,(p.y+p.z*0.22)/68.0),vec2(dpx.z/26.0,dpx.y/68.0),vec2(dpy.z/26.0,dpy.y/68.0)).g;
  float chB2=textureGrad(uNoise,vec2((p.x+p.y*0.32)/26.0+0.73-wOff*0.4,(p.y-p.x*0.22)/68.0),vec2(dpx.x/26.0,dpx.y/68.0),vec2(dpy.x/26.0,dpy.y/68.0)).g;
  float chute=((chA*sx+chB*sz)/sw)*0.65+((chA2*sx+chB2*sz)/sw)*0.35;
  float steep=smoothstep(0.08,0.26,1.0-Ng.y);

  float ny=Ng.y,slope=1.0-ny;
  float el=p.y+2500.0+(n1.r-0.5)*240.0+(n2.r-0.5)*70.0;
  vec3 sat=textureGrad(uSat,uvW,dpx.xz/10240.0,dpy.xz/10240.0).rgb*0.78;
  float slum=dot(sat,LUMA);
  float green=(sat.g-0.5*(sat.r+sat.b))/(slum+0.02);
  float gap=vTD.x,gravelZone=clamp(vTD.y,0.0,1.0),gutter=step(1.5,vTD.y);

  float rock=smoothstep(0.17,0.29,slope+(n2.g-0.5)*0.13+(n3.r-0.5)*0.09+smoothstep(3280.0,3700.0,el)*0.07+(chute-0.5)*0.22*steep-curv*0.35);
  float high=smoothstep(3020.0,3380.0,el);
  float scree=max(smoothstep(0.05,0.15,slope+(n2.a-0.5)*0.16)*high,smoothstep(0.56,0.72,n1.g)*smoothstep(0.07,0.17,slope));
  scree=max(scree,smoothstep(3320.0,3560.0,el+(n2.b-0.5)*300.0)*0.9);
  scree=max(scree,smoothstep(0.55,0.38,chute)*steep*0.9);
  scree*=1.0-rock;
  float vegN=(n1.b-0.5)*1.3+(n2.a-0.5)*0.9+(n3.g-0.5)*0.5;
  float veg=smoothstep(3460.0,3180.0,el)*(1.0-smoothstep(0.13,0.27,slope))*smoothstep(-0.28,0.22,vegN+green*2.2+smoothstep(3300.0,2850.0,el)*0.18+curv*1.2+0.08);
  float grass=veg*(1.0-rock)*(1.0-scree*0.75);
  scree*=1.0-grass;
  float dirt=max(0.0,1.0-rock-scree-grass);
  // road verge: bare gravelly soil, ragged outer edge
  float verge=smoothstep(3.6,0.5,gap+(n3.a-0.5)*2.6+(n2.g-0.5)*1.5);
  grass*=1.0-verge;scree*=1.0-verge;rock*=1.0-verge*smoothstep(0.3,0.12,slope);
  float gravelW=verge*(1.0-rock);dirt*=1.0-verge;

  // macro colour per material
  float lush=smoothstep(3380.0,2900.0,el);
  vec3 meadow=mix(vec3(0.105,0.108,0.036),vec3(0.048,0.088,0.019),clamp((n1.a-0.3)*1.8+green*1.6,0.0,1.0)*lush);
  meadow=mix(meadow,vec3(0.17,0.135,0.055),smoothstep(0.55,0.75,n2.b)*0.65);
  vec3 cGrass=mix(meadow,sat*vec3(0.78,0.98,0.68),0.32)*(0.82+n3.b*0.36);
  vec3 cDirt=mix(sat,vec3(0.17,0.12,0.072),0.3)*(0.85+n2.r*0.3);
  float southRed=smoothstep(2950.0,2620.0,el)*smoothstep(0.45,0.65,n1.g);
  cDirt=mix(cDirt,cDirt*vec3(1.16,0.9,0.76),southRed);
  vec3 cScree=mix(vec3(0.165,0.148,0.128),sat,0.42)*(0.82+chute*0.36);
  vec3 cVerge=mix(vec3(0.155,0.13,0.1),sat,0.18)*mix(1.0,1.12,gravelZone)*(0.86+n3.r*0.28);

  float detailK=1.0-smoothstep(uDetailFar*0.35,uDetailFar,cd);
  vec3 N=Ng;float rough=0.93;float hgt=0.5;
  float mk=smoothstep(0.35,0.65,n3.g);
  vec3 col=vec3(0.0);
  // two strongest flat-ground materials
  float i1=0.0,w1=grass,i2=1.0,w2=dirt;if(w2>w1){i1=1.0;w1=dirt;i2=0.0;w2=grass;}
  if(scree>w1){i2=i1;w2=w1;i1=3.0;w1=scree;}else if(scree>w2){i2=3.0;w2=scree;}
  if(gravelW>w1){i2=i1;w2=w1;i1=5.0;w1=gravelW;}else if(gravelW>w2){i2=5.0;w2=gravelW;}
  vec3 m1=i1<0.5?cGrass:i1<1.5?cDirt:i1<3.5?cScree:cVerge;
  vec3 m2=i2<0.5?cGrass:i2<1.5?cDirt:i2<3.5?cScree:cVerge;
  float flatW=w1+w2;
  gQ15=1.0-smoothstep(45.0,190.0,cd);
  if(detailK>0.0&&flatW>0.004){
    float s1=i1==3.0?4.2:i1==5.0?2.2:2.7,s2=i2==3.0?4.2:i2==5.0?2.2:2.7;
    vec3 c1,c2;vec4 r1,r2;
    planar(i1,s1,p.xz,dpx.xz,dpy.xz,mk,c1,r1);
    if(w2>0.03){planar(i2,s2,p.xz,dpx.xz,dpy.xz,mk,c2,r2);}else{c2=c1;r2=r1;i2=i1;m2=m1;}
    float a=w1+(r1.a-0.5)*0.55*min(w1*3.0,1.0),b=w2+(r2.a-0.5)*0.55*min(w2*3.0,1.0),m=max(a,b)-0.16;a=max(a-m,0.0);b=max(b-m,0.0);float t=b/max(a+b,1e-4);
    vec3 k1=mix(vec3(1.0),c1/uMean[int(i1)],detailK),k2=mix(vec3(1.0),c2/uMean[int(i2)],detailK);
    col=mix(m1*k1,m2*k2,t);
    vec4 r=mix(r1,r2,t);rough=r.b;hgt=r.a;
    vec2 tn=r.rg*2.0-1.0;N=normalize(Ng+vec3(tn.x,0.0,tn.y)*1.25*detailK);
  }else col=(m1*w1+m2*w2)/max(flatW,1e-4);

  // meadow and scree keep a coarse grain out to the far slopes
  float macK=smoothstep(110.0,380.0,cd)*(1.0-smoothstep(1500.0,2900.0,cd));
  if(macK>0.0&&flatW>0.004){vec3 c3;vec4 r3;macroLayer(i1,p.xz,dpx.xz,dpy.xz,c3,r3);vec3 k3=c3/uMean[int(i1)];col*=mix(vec3(1.0),mix(vec3(dot(k3,vec3(0.333))),k3,0.5)*mix(0.80,1.18,r3.a),macK*0.80);vec2 t3=r3.rg*2.0-1.0;N=normalize(N+vec3(t3.x,0.0,t3.y)*0.85*macK);hgt=mix(hgt,r3.a,macK);}

  // bedrock: triplanar with tilted strata
  if(rock>0.004){
    float by=p.y*0.135+(n1.a-0.5)*4.0+(n2.r-0.5)*0.8+p.x*0.006+p.z*0.0025;
    float band=tvn(vec2(by*1.3,0.5)),thin=tvn(vec2(by*6.0,3.5));
    float aa=clamp(1.0-((abs(dpx.y)+abs(dpy.y))*0.135)*5.0,0.0,1.0);
    vec3 strata=mix(vec3(0.88,0.88,0.9),vec3(1.14,1.04,0.9),smoothstep(0.34,0.7,band))*(1.0-0.17*smoothstep(0.6,0.85,thin)*aa);
    // iron staining and pale weathered faces
    strata*=mix(vec3(1.0),vec3(1.2,0.98,0.76),smoothstep(0.55,0.75,n2.b)*0.7)*(1.0+0.3*smoothstep(0.62,0.8,n3.b+n2.a*0.3-0.15));
    vec3 cRock=mix(vec3(0.155,0.142,0.126),sat*0.9,0.30)*strata*(0.87+chute*0.26);
    cRock=mix(cRock,cRock*vec3(1.2,0.9,0.74),southRed*0.8);
    vec3 tw=pow(abs(Ng),vec3(5.0));tw/=tw.x+tw.y+tw.z;
    vec3 tex=vec3(0.0),bump=vec3(0.0);float rh=0.0,rr=0.0;
    float detR=1.0-smoothstep(uDetailFar*3.0,uDetailFar*7.0,cd),farK=smoothstep(130.0,470.0,cd);
    if(detR>0.0){
      const float SZ=7.5;
      float nearK=1.0-smoothstep(18.0,70.0,cd);
      vec3 ax;vec4 ar;
      if(tw.x>0.02){rockCut(p.zy,dpx.zy,dpy.zy,SZ,nearK,farK,ax,ar);tex+=ax*tw.x;bump+=vec3(0.0,ar.y,ar.x)*tw.x;rh+=ar.w*tw.x;rr+=ar.z*tw.x;}else{tex+=uMean[2]*tw.x;rh+=0.5*tw.x;rr+=0.9*tw.x;}
      if(tw.y>0.02){rockCut(p.xz,dpx.xz,dpy.xz,SZ,nearK,farK,ax,ar);tex+=ax*tw.y;bump+=vec3(ar.x,0.0,ar.y)*tw.y;rh+=ar.w*tw.y;rr+=ar.z*tw.y;}else{tex+=uMean[2]*tw.y;rh+=0.5*tw.y;rr+=0.9*tw.y;}
      if(tw.z>0.02){rockCut(p.xy,dpx.xy,dpy.xy,SZ,nearK,farK,ax,ar);tex+=ax*tw.z;bump+=vec3(ar.x,ar.y,0.0)*tw.z;rh+=ar.w*tw.z;rr+=ar.z*tw.z;}else{tex+=uMean[2]*tw.z;rh+=0.5*tw.z;rr+=0.9*tw.z;}
      // subtle broad fracture variation without giant mud-crack net lines
      vec2 buv=(tw.x>tw.z?p.zy:p.xy)/33.0;float bm=textureGrad(uNoise,buv,(tw.x>tw.z?dpx.zy:dpx.xy)/33.0,(tw.x>tw.z?dpy.zy:dpy.xy)/33.0).b;
      vec3 rt=mix(vec3(1.0),tex/uMean[2],0.92)*(0.86+bm*0.28)*mix(0.40,1.24,smoothstep(0.16,0.72,rh));
      cRock*=mix(vec3(1.0),rt,detR);
    }else rh=0.5,rr=0.9;
    vec3 rn=normalize(Ng+bump*1.08*detR);
    float crk=0.0,ctv=0.0;cliff(p,max(length(dpx),length(dpy)),rn,crk,ctv);
    float up=smoothstep(0.60,0.86,rn.y),pit=1.0-smoothstep(0.10,0.42,rh);
    cRock*=(1.0+ctv*0.62)*mix(1.0,0.30,crk*0.85)*(1.0-0.22*pit);
    // fresh breaks are pale, old faces carry a dark varnish that runs down from the ledges, some beds are rusty
    float axm=smoothstep(0.35,0.65,abs(Ng.x)/(abs(Ng.x)+abs(Ng.z)+1e-4));
    #define FACE(k,ky,o) mix(tvn(vec2(p.x*(k),p.y*(ky)+(o))),tvn(vec2(p.z*(k)+37.0,p.y*(ky)+(o))),axm)
    float run=mix(tvn(vec2(p.x*0.55+n2.r*3.0,p.y*0.055)),tvn(vec2(p.z*0.55+n2.r*3.0,p.y*0.055)),axm)*0.6+FACE(2.3,0.16,4.0)*0.4;
    float vertical=smoothstep(0.80,0.45,rn.y),streak=smoothstep(0.56,0.78,run)*vertical;
    cRock*=mix(1.0,0.56,streak*0.8);cRock=mix(cRock,cRock*vec3(1.34,1.0,0.70),smoothstep(0.60,0.85,tvn(vec2(by*2.1+9.0,(p.x+p.z)*0.02))+ctv*0.35)*0.55);
    cRock=mix(cRock,vec3(dot(cRock,LUMA))*vec3(1.42,1.36,1.26),smoothstep(0.30,0.62,ctv+n3.r*0.30)*0.34);
    // lichen in rosettes on the weathered faces
    float lic=1.0-smoothstep(40.0,120.0,cd);if(lic>0.0){float l1=smoothstep(0.66,0.74,FACE(2.6,2.6,0.0)*0.55+FACE(9.0,9.0,0.0)*0.45)*(1.0-streak);cRock=mix(cRock,mix(vec3(0.30,0.31,0.24),vec3(0.30,0.20,0.07),smoothstep(0.52,0.72,n3.g)),l1*lic*0.42);}
    // soil and turf hold on where a ledge is flat enough
    float ledge=up*smoothstep(3420.0,3080.0,el)*smoothstep(0.34,0.56,n3.b*0.55+n2.a*0.45+0.06)*(1.0-crk*0.5);
    cRock=mix(cRock,mix(cDirt,cGrass*1.12,smoothstep(0.35,0.6,n3.g+lush*0.25))*(0.72+0.55*rh),ledge*0.92);rr=mix(rr,0.95,ledge);
    gSeep=streak*smoothstep(0.45,0.62,n2.b+0.1)+streak*uWet*0.7;gLedge=up;
    float t=clamp((rock-0.5)*2.2+(rh-hgt)*1.1+0.5,0.0,1.0)*step(0.004,rock);gSeep*=t;gLedge*=t;gCrack=crk*t;gFace=mix(1.0,rn.y,t);
    if(rock>0.985)t=1.0;
    col=mix(col,cRock,t);N=normalize(mix(N,rn,t));rough=mix(rough,max(0.76,rr),t);hgt=mix(hgt,rh,t);
  }

  // far-field relief so distant slopes are not smooth
  float farR=smoothstep(140.0,600.0,cd);
  if(farR>0.0){
    const float E=9.0;
    float h0=textureGrad(uNoise,p.xz/165.0,dpx.xz/165.0,dpy.xz/165.0).g,hx=textureGrad(uNoise,(p.xz+vec2(E,0.0))/165.0,dpx.xz/165.0,dpy.xz/165.0).g,hz=textureGrad(uNoise,(p.xz+vec2(0.0,E))/165.0,dpx.xz/165.0,dpy.xz/165.0).g;
    vec3 gd=vec3(h0-hx,0.0,h0-hz)*(7.5/E)*(0.25+steep*0.75);
    N=normalize(N+gd*farR);
    col*=mix(1.0,0.91+chute*0.18,farR*steep);
    col*=1.0+clamp(curv*0.50,-0.15,0.18)*farR;
  }

  // flower carpets of the high pasture: the same patches the real flowers grow in, still a haze of colour on the next hillside
  if(grass>0.05){
    float fp=smoothstep(0.40,0.62,fvn(p.xz*0.13+vec2(31.7,5.1))*0.6+fvn(p.xz*0.021+3.7)*0.55)*grass*smoothstep(3380.0,3080.0,el)*(1.0-uSnow),pick=fvn(p.xz*0.043+71.3)+(n3.g-0.5)*0.2;
    vec3 pet=pick<0.36?vec3(0.58,0.58,0.50):pick<0.47?vec3(0.80,0.52,0.02):pick<0.58?vec3(0.30,0.13,0.55):pick<0.70?vec3(0.62,0.15,0.32):vec3(0.72,0.36,0.52);
    float grain=mix(smoothstep(0.52,0.82,tvn(p.xz*5.1)*0.5+tvn(p.xz*13.0)*0.5)*1.6,0.42,smoothstep(12.0,70.0,cd));
    col=mix(col,pet*(0.55+0.5*slum*3.0),clamp(fp*grain*0.30*smoothstep(8.0,45.0,cd),0.0,0.45));
  }

  // drainage gutter: poured concrete channel beside walled cuts
  if(gutter>0.0&&vTD.x<1.75&&vTD.x>0.12){
    vec3 cc=textureGrad(uAlb,vec3(p.xz/3.0,7.0),dpx.xz/3.0,dpy.xz/3.0).rgb;
    float joint=smoothstep(0.02,0.05,abs(fract((p.x+p.z)/2.4)-0.5));
    col=cc*0.85*mix(0.55,1.0,joint)*(0.75+n3.g*0.4);N=Ng;rough=0.85;
  }

  // permanent snow and ice fields high up
  float perm=smoothstep(3800.0,3900.0,el+(n2.b-0.5)*230.0+(n3.a-0.5)*170.0+curv*600.0-slope*420.0+(chute-0.5)*-260.0)*smoothstep(0.54,0.68,ny+(n3.b-0.5)*0.2);
  perm=max(perm,smoothstep(3640.0,3760.0,el+curv*900.0)*smoothstep(0.64,0.86,n2.a+curv+(n3.r-0.5)*0.34+(n3.a-0.5)*0.30+(hgt-0.5)*0.30)*smoothstep(0.58,0.72,ny)*0.80);
  float ao=mix(1.0,mn.b,inMap)*mix(1.0,0.72+0.28*hgt,detailK)*(1.0-0.55*gCrack);

  // weather
  {float gx=max(0.0,col.g-max(col.r,col.b*1.25));col.g-=gx*0.38;col.r+=gx*0.10;} // high pasture is olive, not lawn green
  float wet=uWet;
  if(wet>0.001){
    col*=mix(1.0,0.6,wet);rough=mix(rough,0.5,wet*0.7);rough=mix(rough,0.24,gLedge*wet*0.5);
    float pud=smoothstep(0.64,0.74,n3.r*0.6+n2.a*0.4)*smoothstep(0.965,0.99,ny)*smoothstep(9.0,3.0,gap)*smoothstep(0.05,0.5,uPuddle)*(1.0-gutter);
    pud=max(pud,gutter*smoothstep(1.6,1.1,vTD.x)*smoothstep(0.2,0.45,vTD.x)*smoothstep(0.1,0.6,uPuddle));
    col*=mix(1.0,0.55,pud);rough=mix(rough,0.04,pud);N=normalize(mix(N,vec3(0.0,1.0,0.0),pud));
  }
  if(gSeep>0.001){col*=1.0-0.30*gSeep;rough=mix(rough,mix(0.55,0.24,wet),min(1.0,gSeep));} // water that runs down the face after every shower
  float snowW=0.0;
  if(uSnow>0.001){
    float th=ny*0.78+n2.g*0.24+n3.b*0.16-0.13+curv*0.5+smoothstep(2700.0,3500.0,el)*0.12+(hgt-0.5)*0.2-grass*0.04;
    snowW=smoothstep(1.02-uSnow*0.98,1.2-uSnow*0.88,th)*smoothstep(0.40,0.70,ny+(n3.b-0.5)*0.24+(hgt-0.5)*0.2);
    snowW=max(snowW,gLedge*smoothstep(0.12,0.5,uSnow)*0.97); // every ledge carries its strip of snow
    snowW*=smoothstep(0.30,0.66,gFace+(hgt-0.5)*0.35+(n3.g-0.5)*0.25); // blocks that face outward stay bare
    snowW=max(snowW,smoothstep(0.62,0.9,n3.a+hgt*0.35-0.2)*smoothstep(0.25,0.75,uSnow)*smoothstep(0.3,0.6,ny)*0.7);
  }
  float snowT=max(perm,snowW);
  if(snowT>0.001){
    vec3 sc=vec3(0.76,0.79,0.84)*(0.93+n3.r*0.12);
    col=mix(col,sc,snowT);rough=mix(rough,0.82,snowT);
    vec2 sb=vec2(n3.g-0.5,n3.a-0.5)*0.22;N=normalize(mix(N,normalize(Ng+vec3(sb.x,0.0,sb.y)),snowT*0.8));
    ao=mix(ao,mix(1.0,ao,0.45),snowT);
  }
  if(uIce>0.01){float ic=uIce*smoothstep(0.93,0.99,ny)*smoothstep(0.55,0.7,n2.r);rough=mix(rough,0.18,ic);col=mix(col,col*vec3(0.9,0.97,1.08),ic);}

  albedo=col;gRough=clamp(rough,0.04,1.0);gNormal=N;gAO=ao;
}
// 3-D value noise with its slope: x value, yzw derivative
float th31(vec3 q){q=fract(q*.1031);q+=dot(q,q.zyx+31.32);return fract((q.x+q.y)*q.z);}
vec4 vnd(vec3 p){vec3 i=floor(p),f=p-i,u=f*f*(3.0-2.0*f),du=6.0*f*(1.0-f);const vec2 e=vec2(1,0);
  float a=th31(i),b=th31(i+e.xyy),c=th31(i+e.yxy),d=th31(i+e.xxy),g=th31(i+e.yyx),h=th31(i+e.xyx),k=th31(i+e.yxx),l=th31(i+e.xxx);
  float k1=b-a,k2=c-a,k3=g-a,k4=a-b-c+d,k5=a-c-g+k,k6=a-b-g+h,k7=-a+b+c-d+g-h-k+l;
  return vec4(a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z,du*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z,k2+k5*u.z+k4*u.x+k7*u.z*u.x,k3+k6*u.x+k5*u.y+k7*u.x*u.y));}
/** distant rock & alpine snow: procedural geological strata, couloirs, and crisp fragment-level snowfields (no image textures) */
void farRelief(vec3 p,float fp,float bare,float rockW,inout vec3 n,inout vec3 col,inout float rough){
  // clean alpine fBm + subtle eroded ribs with proper octave decay (crisp rock ridges without scaly folds)
  vec4 w0=vnd(p/140.0);
  vec3 q=p+5.0*(w0.yzw-0.0),G=vec3(0.0);float t=0.0,gully=0.0,L=96.0,A=0.072;
  for(int i=0;i<5;i++){
    float w=1.0-smoothstep(0.12,0.42,fp/L);if(w<=0.0)break;
    vec3 k=vec3(1.0,0.44+0.14*float(i),1.0);
    vec4 v=vnd(q*k/L+vec3(float(i)*13.7,float(i)*5.3,float(i)*9.1));
    float f=v.x-0.5;
    G+=v.yzw*k*A*w;
    t+=f*w*0.28*pow(0.66,float(i));
    if(i<4){float e=2.0*v.x-1.0;G-=sign(e)*v.yzw*k*A*w*smoothstep(0.0,0.10,abs(e))*1.15*max(rockW,bare*0.7);} // ravine lines
    if(i<2){float r=1.0-abs(2.0*v.x-1.0);gully+=(r*r-0.38)*w*(i==0?0.65:0.35);}
    q+=vec3(41.0,17.0,63.0);L*=0.48;A*=0.64;
  }
  // crisp dipping rock bedding layers on steep exposed rock
  float ws=1.0-smoothstep(0.12,0.42,fp/16.0);
  if(ws>0.0&&rockW>0.05){
    float dip=p.x*0.042-p.z*0.032;
    vec4 bd=vnd(vec3(p.x/280.0,(p.y+dip+9.0*w0.x)/15.0,p.z/280.0));
    G.y+=bd.z*0.065*ws*rockW;
    t+=(bd.x-0.5)*0.22*ws*rockW;
  }
  float slope=1.0-n.y;
  float reliefK=bare*(0.45+0.55*smoothstep(0.04,0.24,slope));
  vec3 Gp=G*reliefK;
  n=normalize(n-(Gp-dot(Gp,n)*n));
  col*=(1.0+t*(0.30+0.95*reliefK))*(1.0-0.30*clamp(gully,-0.5,1.0)*reliefK);
  float bed=smoothstep(0.42,0.62,w0.x+t*0.8);col=mix(col,mix(vec3(dot(col,LUMA)),col,0.65)*vec3(0.95,0.955,0.965),bed*max(rockW,bare*0.4)*0.45); // grey bedrock between the brown scree
  // fragment-level alpine permanent snow & weather snow (replaces coarse per-vertex blobs)
  float ny=n.y,el=vFS.x,curv=vFS.y,grass=vFS.z;
  float snN=vnd(p/42.0+vec3(4.1,1.7,8.3)).x*0.65+vnd(p/15.0+vec3(9.2,3.4,2.1)).x*0.35;
  float hold=curv*650.0-gully*160.0+(snN-0.5)*220.0-(1.0-ny)*520.0;
  float perm=smoothstep(3740.0,3920.0,el+hold)*smoothstep(0.50,0.68,ny+(snN-0.5)*0.22);
  perm=max(perm,smoothstep(3560.0,3740.0,el+curv*820.0-gully*210.0)*smoothstep(0.58,0.74,snN+curv*0.9)*smoothstep(0.56,0.74,ny)*0.88);
  float th=ny*0.78+snN*0.32-0.13+curv*0.48-gully*0.10+smoothstep(2700.0,3500.0,el)*0.12-grass*0.04;
  float wSn=step(0.001,uSnow)*smoothstep(1.02-uSnow*0.98,1.20-uSnow*0.88,th)*smoothstep(0.38,0.68,ny+(snN-0.5)*0.24);
  float sn=clamp(max(perm,wSn),0.0,1.0);
  if(sn>0.001){
    vec3 sCol=vec3(0.76,0.79,0.84)*(0.94+snN*0.10);
    col=mix(col,sCol,sn);
    rough=mix(rough,0.82,sn);
    n=normalize(mix(n,normalize(vTN),sn*0.45));
  }
}
uniform sampler2D uWood;uniform vec3 uSunDir;uniform vec2 uWoodS;
/** needle litter, shade and the shadows of trees too far away for the shadow maps: this is what plants a distant wood on its slope */
void woodFloor(inout vec3 c,vec3 p,vec3 dpx,vec3 dpy,float cd){
  vec2 uv=(p.xz+5120.0)/10240.0,gx=dpx.xz/10240.0,gy=dpy.xz/10240.0;if(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0)return;
  vec2 w=textureGrad(uWood,uv,gx,gy).rg;if(w.r+w.g<0.004)return;float bare=1.0-0.75*uSnow,k=mix(0.45,1.0,smoothstep(40.0,240.0,cd));
  float stand=smoothstep(0.03,0.58,w.r+(tvn(p.xz/6.0)-0.5)*0.22*step(0.01,w.r));
  c=mix(c,mix(c*vec3(0.50,0.56,0.46),vec3(0.040,0.047,0.024),0.55),stand*0.88*k*bare);gAO*=1.0-(0.40*stand+0.35*w.g)*k;
  float sk=smoothstep(uWoodS.x,uWoodS.y,cd);
  if(sk>0.0&&uSunDir.y>0.03){vec2 d=uSunDir.xz/max(uSunDir.y,0.16)/10240.0;float s=0.0; // up the sun ray through the crowns: 2, 5, 9 and 13 m above the ground
    s=max(s,textureGrad(uWood,uv+d*2.0,gx,gy).g);s=max(s,textureGrad(uWood,uv+d*5.0,gx,gy).g*0.95);s=max(s,textureGrad(uWood,uv+d*9.0,gx,gy).g*0.75);s=max(s,textureGrad(uWood,uv+d*13.0,gx,gy).g*0.45);
    gSunVis*=1.0-sk*min(0.92,s*1.25);}
}
void terrainSurface(inout vec3 albedo){
  vec3 p=vTW,dpx=dFdx(p),dpy=dFdy(p);float cd=distance(p,cameraPosition),k=smoothstep(uFar.x,uFar.y,cd);
  // use smooth interpolated vertex normals so far steep ridges rely on procedural farRelief rather than low-poly triangle facets
  vec3 fN=normalize(vTN);
  vec3 fC=vFC;float fR=vFX.z;
  if(k>0.0)farRelief(p,max(length(dpx),length(dpy)),vFX.w,vFX.y,fN,fC,fR);
  if(k<1.0){nearSurface(albedo,p,cd,dpx,dpy);albedo=mix(albedo,fC,k);gRough=mix(gRough,fR,k);gAO=mix(gAO,vFX.x,k);gNormal=normalize(mix(gNormal,fN,k));}
  else{albedo=fC;gRough=fR;gAO=vFX.x;gNormal=fN;}
  terrSun(p);woodFloor(albedo,p,dpx,dpy,cd);
}
`;

export function terrainMaterial(maps,layers,quality){
  const uniforms={uViewPos:TU.uViewPos,uSat:{value:maps.sat},uMapN:{value:maps.normal},uNoise:{value:maps.noise},uAlb:{value:layers.alb},uNR:{value:layers.nr},uMean:{value:layers.mean},
    uMouth:TU.uMouth,uMouthT:TU.uMouthT,uWood:TU.uWood,uSunDir:U.uSunDir,uWoodS:TU.uWoodS,uWet:U.uWet,uPuddle:U.uPuddle,uSnow:U.uSnow,uIce:U.uIce,uTime:U.uTime,uRain:U.uRain,
    uFar:{value:quality==='low'?new THREE.Vector2(120,200):quality==='medium'?new THREE.Vector2(700,1100):quality==='ultra'?new THREE.Vector2(2600,3600):new THREE.Vector2(1800,2600)},
    uDetailFar:{value:quality==='low'?90:quality==='medium'?200:quality==='ultra'?620:460}};
  const mat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.92,metalness:0});
  mat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,uniforms);
    sh.vertexShader=sh.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vTW;varying vec3 vTN;varying vec2 vTD;'+MORPH_PARS+FAR_VS)
      .replace('#include <beginnormal_vertex>',MORPH_K+`
        vec3 objectNormal=normalize(mix(normal,vec3(aMorph.y,sqrt(max(0.0,1.0-aMorph.y*aMorph.y-aMorph.z*aMorph.z)),aMorph.z),gMorph));`)
      .replace('#include <begin_vertex>','vec3 transformed=vec3(position.x,mix(position.y,aMorph.x,gMorph),position.z);vTW=transformed;vTN=objectNormal;vTD=aData;farPaint(transformed,normalize(objectNormal));');
    sh.fragmentShader=sh.fragmentShader
      .replace('#include <common>','#include <common>\nvarying vec3 vTW;varying vec3 vTN;varying vec2 vTD;\n'+SUN_PARS+NOISE_PARS+BORE_GLSL+SURFACE)
      .replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(inBore(vTW))discard;')
      .replace('#include <map_fragment>','terrainSurface(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=gRough;')
      .replace('#include <normal_fragment_maps>','normal=normalize((viewMatrix*vec4(gNormal,0.0)).xyz);')
      .replace('#include <aomap_fragment>','reflectedLight.indirectDiffuse*=gAO;reflectedLight.indirectSpecular*=gAO*gAO;');
    patchSun(sh);
  };
  mat.userData.uFar=uniforms.uFar;mat.customProgramCacheKey=()=>'terrain-v7';
  const depth=new THREE.MeshDepthMaterial();
  depth.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,{uViewPos:TU.uViewPos,uMouth:TU.uMouth,uMouthT:TU.uMouthT});
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vTW;'+MORPH_PARS)
      .replace('#include <begin_vertex>',MORPH_K+'vec3 transformed=vec3(position.x,mix(position.y,aMorph.x,gMorph),position.z);vTW=transformed;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vTW;\n'+BORE_GLSL)
      .replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(inBore(vTW))discard;');
  };
  depth.customProgramCacheKey=()=>'terrain-depth-v1';
  return{mat,depth};
}
