// Post chain: MSAA HDR scene target -> linear depth -> AO -> motion blur (camera + player car) -> bloom ->
// sun shafts -> GPU auto exposure -> composite (lens water/snow/mud, AgX, grade, vignette, grain, sRGB) -> [FXAA].
import * as THREE from 'three';
import { pass, draw, target } from './fsq.js';

export const QUALITY = {
  low: { msaa: 0, ao: 0, mb: 0, bloom: 4, shafts: 0, fxaa: true, sky: .34, steps: 6 },
  medium: { msaa: 2, ao: 6, mb: 6, bloom: 5, shafts: 8, fxaa: true, sky: .5, steps: 14 },
  high: { msaa: 4, ao: 8, mb: 6, bloom: 6, shafts: 18, fxaa: true, sky: .72, steps: 46 },
  ultra: { msaa: 4, ao: 16, mb: 12, bloom: 6, shafts: 28, fxaa: true, sky: 1, steps: 60 },
};

const DEPTH = /* glsl */`
uniform sampler2D tDepth;
uniform vec2 uNF;
void main(){
  float d=texelFetch(tDepth,ivec2(gl_FragCoord.xy)*2,0).r;
  o=vec4(2.*uNF.x*uNF.y/(uNF.y+uNF.x-(d*2.-1.)*(uNF.y-uNF.x)),0,0,1);
}`;

const AO = /* glsl */`
uniform sampler2D tLin;
uniform vec4 uProj;    // P00, P11, P20, P21
uniform vec2 uRes;
void viewAt(vec2 uv,out vec3 p){float z=textureLod(tLin,uv,0.).r;p=vec3((uv*2.-1.+uProj.zw)/uProj.xy*z,-z);}
void main(){
  vec3 P;viewAt(vUv,P);
  float z=-P.z;
  if(z>140.){o=vec4(1);return;}
  vec2 px=1./uRes;
  vec3 a,b,c,d;
  viewAt(vUv+vec2(px.x,0),a);viewAt(vUv-vec2(px.x,0),b);viewAt(vUv+vec2(0,px.y),c);viewAt(vUv-vec2(0,px.y),d);
  vec3 dx=abs(a.z-P.z)<abs(P.z-b.z)?a-P:P-b,dy=abs(c.z-P.z)<abs(P.z-d.z)?c-P:P-d;
  vec3 N=normalize(cross(dx,dy));
  float R=mix(.75,1.8,clamp(z/40.,0.,1.));
  float rad=clamp(R*uProj.y*.5*uRes.y/z,4.,uRes.y*.16);
  float rnd=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float occ=0.;
  for(int i=0;i<SAMPLES;i++){
    float t=(float(i)+.5)/float(SAMPLES),ang=rnd*6.2831853+t*6.2831853*3.0;
    vec3 Q;viewAt(vUv+vec2(cos(ang),sin(ang))*rad*(t*.85+.15)*px,Q);
    vec3 v=Q-P;float l=length(v)+1e-4;
    occ+=clamp(1.-l*l/(R*R),0.,1.)*max(0.,dot(v,N)/l-.06-z*.0006);
  }
  float ao=clamp(1.-occ/float(SAMPLES)*2.3,0.,1.);
  o=vec4(mix(ao,1.,smoothstep(70.,140.,z)),0,0,1);
}`;

const BLUR = /* glsl */`
uniform sampler2D tAO,tLin;
uniform vec2 uDir;
void main(){
  float z=textureLod(tLin,vUv,0.).r,s=0.,w=0.;
  for(int i=-3;i<=3;i++){
    vec2 uv=vUv+uDir*float(i);
    float k=exp(-float(i*i)/8.)*max(0.,1.-abs(textureLod(tLin,uv,0.).r-z)/(.05*z+.05));
    k+=1e-4;s+=textureLod(tAO,uv,0.).r*k;w+=k;
  }
  o=vec4(s/w,0,0,1);
}`;

const AOUP = /* glsl */`
uniform sampler2D tAO,tLin,tDepth;
uniform vec2 uNF,uHalfRes;
float linZ(float d){return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-(d*2.-1.)*(uNF.y-uNF.x));}
float aoUp(vec2 uv,float z){
  if(z>140.)return 1.;
  vec2 st=uv*uHalfRes-.25,b=floor(st),f=st-b;float s=0.,w=0.;
  for(int y=0;y<2;y++)for(int x=0;x<2;x++){
    vec2 q=(b+vec2(x,y)+.5)/uHalfRes;
    float k=(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y)+.02;
    k/=1.+abs(textureLod(tLin,q,0.).r-z)*40./max(z,1.);
    s+=textureLod(tAO,q,0.).r*k;w+=k;
  }
  return s/w;
}
`;

const MB = AOUP + /* glsl */`
uniform sampler2D tScene;
uniform mat4 uReproj,uReprojCar,uToCar;
uniform vec4 uProj,uBox;
uniform vec3 uRes;    // w, h, max blur px
uniform float uShutter,uAO;
void main(){
  float d=texelFetch(tDepth,ivec2(gl_FragCoord.xy),0).r,z=linZ(d);
  vec3 P=vec3((vUv*2.-1.+uProj.zw)/uProj.xy*z,-z);
  vec3 L=(uToCar*vec4(P,1)).xyz;
  bool car=abs(L.x)<uBox.x&&L.y>uBox.y&&L.y<uBox.z&&abs(L.z)<uBox.w;
  vec4 q=(car?uReprojCar:uReproj)*vec4(P,1);
  vec2 v=(vUv-(q.xy/max(q.w,.05)*.5+.5))*uShutter;
  if(q.w<.05)v=vec2(0);
  if(car)v*=.2;
  // keep the point of travel and the road ahead readable
  v*=smoothstep(.05,.5,length((vUv-vec2(.5,.52))*vec2(uRes.x/uRes.y,1.)));
  vec3 c=textureLod(tScene,vUv,0.).rgb;
  float ao=uAO>0.?mix(1.,aoUp(vUv,z),uAO):1.;
  float len=length(v*uRes.xy);
  if(len>uRes.z)v*=uRes.z/len;
  if(len>.75){
    float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec3 s=c;float w=1.;
    for(int i=0;i<SAMPLES;i++){
      vec2 uv=vUv+v*((float(i)+j)/float(SAMPLES)-.5);
      float zs=textureLod(tLin,uv,0.).r;
      float k=(!car&&zs<z*.8-.4)?.04:1.;   // nearer things do not smear backwards
      s+=textureLod(tScene,uv,0.).rgb*k;w+=k;
    }
    c=s/w;
  }
  o=vec4(c*ao,1);
}`;

const DOWN = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uKaris;
vec3 s(vec2 d){return textureLod(tSrc,vUv+d*uTexel,0.).rgb;}
float kw(vec3 c){return mix(1.,1./(1.+dot(c,vec3(.2126,.7152,.0722))),uKaris);}
void main(){
  vec3 a=s(vec2(-2,2)),b=s(vec2(0,2)),c=s(vec2(2,2)),d=s(vec2(-2,0)),e=s(vec2(0,0)),f=s(vec2(2,0)),g=s(vec2(-2,-2)),h=s(vec2(0,-2)),i=s(vec2(2,-2));
  vec3 j=s(vec2(-1,1)),k=s(vec2(1,1)),l=s(vec2(-1,-1)),m=s(vec2(1,-1));
  vec3 q0=(j+k+l+m)*.25,q1=(a+b+d+e)*.25,q2=(b+c+e+f)*.25,q3=(d+e+g+h)*.25,q4=(e+f+h+i)*.25;
  float w0=.5*kw(q0),w1=.125*kw(q1),w2=.125*kw(q2),w3=.125*kw(q3),w4=.125*kw(q4);
  vec3 r=(q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4);
  r=min(max(r,0.),vec3(2000.));
  o=vec4(r,1);
}`;

const UP = /* glsl */`
uniform sampler2D tSrc,tBase;
uniform vec2 uTexel;
uniform float uFirst;
vec3 bpass(vec3 c){float l=dot(c,vec3(.2126,.7152,.0722));const float th=.95,kn=.65;float rq=clamp(l-th+kn,0.,2.*kn);rq=rq*rq/(4.*kn+1e-4);return c*(max(rq,l-th)/max(l,1e-4));}
void main(){
  vec3 r=vec3(0);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 s=textureLod(tSrc,vUv+vec2(x,y)*uTexel*1.25,0.).rgb;if(uFirst>.5)s=bpass(s);r+=s*float((2-abs(x))*(2-abs(y)));}
  o=vec4(bpass(textureLod(tBase,vUv,0.).rgb)+r/16.,1);
}`;

const SHMASK = /* glsl */`
uniform sampler2D tScene,tLin;
uniform vec2 uSun;
uniform float uAspect;
void main(){
  float z=textureLod(tLin,vUv,0.).r;
  vec2 d=(vUv-uSun)*vec2(uAspect,1);
  vec3 c=vec3(0);
  if(z>11000.){c=textureLod(tScene,vUv,0.).rgb;float l=dot(c,vec3(.2126,.7152,.0722));c=c/(1.+l*.16)*smoothstep(.25,.9,l);}
  o=vec4(c*exp(-dot(d,d)*5.5),1);
}`;

const SHBLUR = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uSun;
uniform float uLen;
void main(){
  vec2 step_=(uSun-vUv)*uLen/float(SAMPLES);
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec2 uv=vUv+step_*j;vec3 c=vec3(0);float w=0.,k=1.;
  for(int i=0;i<SAMPLES;i++){c+=textureLod(tSrc,uv,0.).rgb*k;w+=k;k*=.93;uv+=step_;}
  o=vec4(c/w,1);
}`;

const EXPO = /* glsl */`
uniform sampler2D tSrc,tPrev;
uniform float uBase,uKey,uUp,uDown,uReset;
void main(){
  float l=0.,w=0.;
  for(int y=0;y<9;y++)for(int x=0;x<12;x++){
    vec2 uv=(vec2(x,y)+.5)/vec2(12,9);
    float k=1.-1.3*dot(uv-vec2(.5,.45),uv-vec2(.5,.45));
    l+=log(clamp(dot(textureLod(tSrc,uv,0.).rgb,vec3(.2126,.7152,.0722)),1e-4,30.))*k;w+=k;
  }
  float avg=exp(l/w);
  float tgt=uBase*clamp(pow(uKey/max(avg*uBase,1e-4),.55),.66,1.55);
  float prev=texelFetch(tPrev,ivec2(0),0).r;
  if(!(prev>0.&&prev<100.))prev=tgt;
  float a=uReset>.5?1.:(tgt>prev?uUp:uDown);
  o=vec4(mix(prev,tgt,a),avg,0,1);
}`;

const COMP = AOUP + /* glsl */`
uniform sampler2D tLens;
uniform sampler2D tScene,tBloom,tShaft,tExp;
uniform float uAO,uBloom,uShaftOn,uSat,uContrast,uVig,uGrain,uTime,uFlash,uAspect,uRainL,uSnowL,uMudL,uFlow,uFlowT,uLens,uLevels,uExpScale,uHelm;uniform vec2 uHelmO;
uniform vec3 uShaftCol,uTint,uLift;
// comic layer: x pop grade, y impact frame (negative = inverted), z ink outline, w car echoes | x speed lines, y edge dots, z plate misregistration, w broken panel frame
uniform vec4 uCx,uCy,uCz,uCbox;uniform vec3 uCk1,uCk2;uniform mat4 uCcar;uniform vec2 uCdir;uniform float uCin,uCcarZ,uCrate;uniform vec4 uProj;
vec3 h32(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
// Lens water. Each drop is a tiny lens: it shows the scene behind it inverted, with a darker rim and one glint.
// Returns xy = offset from the drop centre in drop radii, z = coverage, w = radius (screen heights).
vec4 dropGrid(vec2 p,float cells,float prob,float rate,float seed,float rmin,float rmax){
  vec2 id=floor(p*cells);
  vec3 h=h32(id+seed);
  float t=(uTime+${(Math.random()*5000).toFixed(1)})*rate*(.6+.8*h.z)+h.x*7.; // other drops in every session
  float cyc=floor(t),life=fract(t);
  vec3 k=h32(id+seed+cyc*13.7);
  vec2 centre=(id+.5+(k.zx-.5)*.86)/cells;
  // keep the middle of the frame (the road ahead) clear
  if(k.y>prob*mix(.12,1.,smoothstep(.18,.66,length(centre*vec2(.75,1.)))))return vec4(0);
  float r=mix(rmin,rmax,k.x*k.x)*(1.-.22*life);
  vec2 d=p-centre;d.y*=.80+.14*k.z;d.x+=d.y*(k.y-.5)*.5; // none is a perfect ball
  float q=length(d)/r;
  float m=(1.-smoothstep(.82,1.04,q))*smoothstep(0.,.03,life)*(1.-smoothstep(.6,1.,life));
  return m>0.?vec4(d/r,m,r):vec4(0);
}
// drops dragged outward by the airflow, each with a short tail
vec4 dropStream(vec2 p,float prob){
  vec2 o0=p-vec2(0.,-.1);
  float rr=length(o0);
  const float N=40.;
  float u=atan(o0.y,o0.x)/6.2831853*N,sector=floor(u);
  vec3 h=h32(vec2(sector,5.3));
  float vr=rr*4.5-uFlowT*(.7+.6*h.x)-h.y*9.;
  vec3 k=h32(vec2(sector,floor(vr)));
  if(k.x>prob*smoothstep(.26,.6,rr))return vec4(0);
  float r=mix(.004,.008,k.y);
  vec2 d=vec2((fract(u)-.5-(k.z-.5)*.4)*6.2831853*rr/N,(fract(vr)-.5-(k.y-.5)*.4)/4.5);
  float along=d.y*(d.y<0.?1./(1.+uFlow*3.5):1.);
  float q=length(vec2(d.x,along))/r;
  float m=(1.-smoothstep(.8,1.05,q))*.9;
  if(m<=0.)return vec4(0);
  vec2 er=o0/max(rr,1e-4),et=vec2(-er.y,er.x);
  return vec4((et*d.x+er*along)/r,m,r);
}
// AgX (Troy Sobotka), fit after iolite / three.js
vec3 agx(vec3 c){
  const mat3 toR=mat3(vec3(.6274,.0691,.0164),vec3(.3293,.9195,.088),vec3(.0433,.0113,.8956));
  const mat3 inset=mat3(vec3(.856627153315983,.137318972929847,.11189821299995),vec3(.0951212405381588,.761241990602591,.0767994186031903),vec3(.0482516061458583,.101439036467562,.811302368396859));
  const mat3 outset=mat3(vec3(1.1271005818144368,-.1413297634984383,-.14132976349843826),vec3(-.11060664309660323,1.157823702216272,-.11060664309660294),vec3(-.016493938717834573,-.016493938717834257,1.2519364065950405));
  const mat3 toS=mat3(vec3(1.6605,-.1246,-.0182),vec3(-.5876,1.1329,-.1006),vec3(-.0728,-.0083,1.1187));
  c=inset*(toR*c);
  c=clamp((log2(max(c,1e-10))+12.47393)/(4.026069+12.47393),0.,1.);
  vec3 x2=c*c,x4=x2*x2;
  c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
  // "punchy" look: deeper toe, richer colour
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=pow(max(c,0.),vec3(uContrast));
  float l2=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l2),c,uSat);
  c=outset*c;
  return clamp(toS*pow(max(c,0.),vec3(2.2)),0.,1.);
}
float cZ(vec2 u){return linZ(texelFetch(tDepth,ivec2(clamp(u,vec2(0),vec2(.9999))*vec2(textureSize(tDepth,0))),0).r);}
float cDots(vec2 px,float ang,float cell,float v){float c=cos(ang),s=sin(ang);vec2 q=mat2(c,-s,s,c)*px/cell;float r=.72*sqrt(clamp(v,0.,1.)),d=length(fract(q)-.5),aa=.9/cell;return v<=.004?0.:smoothstep(r+aa,r-aa,d);}
// inside the car's own box (the ground under it is left out)
float cCar(vec2 u,float z){if(uCcarZ<=0.)return 0.;vec2 n=u*2.-1.;vec3 v=vec3((n.x+uProj.z)*z/uProj.x,(n.y+uProj.w)*z/uProj.y,-z),q=(uCcar*vec4(v,1.)).xyz;return abs(q.x)<uCbox.x&&abs(q.z)<uCbox.w&&q.y>uCbox.y+.16&&q.y<uCbox.z?1.:0.;}
float cEdge(vec2 u,float z){vec2 e=vec2(1.25/900.)/vec2(uAspect,1.);float a=cZ(u+vec2(e.x,0)),b=cZ(u-vec2(e.x,0)),c=cZ(u+vec2(0,e.y)),d=cZ(u-vec2(0,e.y));return smoothstep(.035,.11,(abs(a+b-2.*z)+abs(c+d-2.*z))/z)*smoothstep(220.,40.,z);}
vec3 comic(vec3 c,vec2 uv,vec2 p,float z){
  vec2 px=gl_FragCoord.xy*900./(float(textureSize(tDepth,0).y));
  vec3 ink=vec3(.035,.025,.06),paper=vec3(.985,.955,.87);
  float L=dot(c,vec3(.299,.587,.114)),far=uCin>.5?smoothstep(2.,3.2,z):smoothstep(uCcarZ+1.,uCcarZ+4.,z),own=uCin>.5?1.-step(2.4,z):cCar(uv,z);
  if(uCx.x>0.){ // poster grade: richer, cleaner separation, ink-blue shadows against cream lights
    vec3 g=max(mix(vec3(L),c,1.+.26*uCx.x),0.);vec3 q=pow(g,vec3(.70));g=mix(g,q*q*(3.-2.*q),.55*uCx.x);
    g+=(vec3(-.004,.006,.034)*(1.-L)*(1.-L)+vec3(.030,.016,-.018)*L*L)*uCx.x;c=clamp(g,0.,1.);}
  if(uCz.w>.003){ // rings of dots that rush at you faster than the road really does
    float w=fract(log2(max(z,3.))*1.05+uCrate),b=smoothstep(.0,.05,w)*smoothstep(.30,.10,w)*smoothstep(7.,14.,z)*smoothstep(420.,120.,z)*far;
    float d=cDots(px,.42,8.,b*.62*uCz.w);c=mix(c,mix(uCk1,uCk2,step(.5,fract((log2(max(z,3.))*1.05+uCrate)*.5))),d*.78);}
  if(uCx.w>.003){ // echoes: the car was here a beat ago, and a beat before that
    for(int i=3;i>=1;i--){vec2 u=uv-uCdir*float(i);if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)continue;float m=cCar(u,cZ(u))*(1.-own);vec3 k=i==1?uCk1:i==2?uCk2:vec3(1.,.86,.05);c=mix(c,k,m*uCx.w*cDots(px,.3+float(i)*.5,6.,.92-.24*float(i)));}}
  float ed=(uCx.z>.003||abs(uCx.y)>.01)?cEdge(uv,z):0.;
  c=mix(c,ink,ed*uCx.z*mix(.55,1.,own));
  float hudK=1.;{vec2 u=vec2(p.x,p.y+.5);float A=uAspect*.5;hudK=smoothstep(.14,.21,min(distance(u,vec2(A-.22,.165)),distance(u,vec2(-A+.165,.16))+.01));}
  if(uCy.x>.003){ // hand-inked speed lines, redrawn a dozen times a second
    vec2 q=p-uCz.xy;float r=length(q),a=atan(q.y,q.x)/6.2831853;
    for(int l=0;l<2;l++){float N=l==0?64.:150.,x=a*N+float(l)*.37;vec3 h=h32(vec2(mod(floor(x),N)+3.,uCz.z*3.1+float(l)*41.));
      float on=step(1.-uCy.x*(l==0?.30:.36),h.x),st=mix(.30,.78,h.y)+.16*(1.-uCy.x),w=(.07+.25*h.z)*smoothstep(st,st+.75,r),aa=N*.0002/max(r,.05)*2.,dl=abs(fract(x)-.5)/(w+aa);
      float ln=on*exp(-dl*dl*2.2)*smoothstep(1.9,1.,dl)*smoothstep(st,st+.42,r)*far*hudK;vec3 k=l==0?(h.z>.74?uCk1:h.z>.55?uCk2:ink):paper;c=mix(c,k,ln*(l==0?.80:.62)*smoothstep(0.,.25,uCy.x));}}
  if(uCy.y>.003){float e=smoothstep(.42,1.02,length(p*vec2(.62,1.02)))*uCy.y*far;c=mix(c,mix(uCk2*.55,ink,.35),cDots(px,.785,7.,e*.75)*.72);}
  if(abs(uCx.y)>.01){ // impact frame: three flat tones and a screen of dots
    float t=L*1.35+(h32(floor(px*.5)).x-.5)*.03;if(uCx.y<0.)t=1.-t;
    vec3 q=t<.24?ink:t<.46?mix(uCk1,ink,cDots(px,.785,7.,1.-(t-.24)/.22)):t<.72?mix(uCk1,paper,cDots(px,.785,7.,(t-.46)/.26)):paper;c=mix(c,mix(q,uCx.y<0.?paper:ink,ed),min(1.,abs(uCx.y)));}
  if(uCy.w>.003){ // the picture becomes a panel, and the car drives out of it
    float f=uCy.w;vec2 hb=vec2(.5*uAspect,.5)-mix(-.06,.058,f);float k=max(abs(p.x+p.y*.05)-hb.x,abs(p.y-p.x*.018)-hb.y),aa=.0012;
    vec3 b=mix(ink,mix(ink,uCk1,.5),cDots(px,.785,9.,smoothstep(.01,.17,k)*.62)*hudK);b=mix(paper,b,smoothstep(.0065-aa,.0065+aa,k)); // dark mount, thin cream key line: the white figures of the display stay legible on it
    c=mix(c,b,smoothstep(-.0035-aa,-.0035+aa,k)*(1.-own));}
  return c;
}
void main(){
  vec2 uv=vUv;
  vec2 p=(vUv-.5)*vec2(uAspect,1);
  vec4 drop=vec4(0);
  float snowA=0.,mudA=0.;
  if(uLens>.005){ // the drops of cars/water.js on the front lens
    vec2 q=(p-vec2(-1.2,-.55))/vec2(2.4,1.1),k=vec2(1.2/1536.,1.2/704.);vec2 c=texture(tLens,q).rg;
    vec2 g=vec2(texture(tLens,q+vec2(k.x,0)).r-texture(tLens,q-vec2(k.x,0)).r,texture(tLens,q+vec2(0,k.y)).r-texture(tLens,q-vec2(0,k.y)).r)/(2.*k*vec2(2.4,1.1));
    drop=vec4(clamp(-g/1.1,-1.15,1.15),smoothstep(.00006,.0007,c.r)*uLens,.017);snowA=smoothstep(.05,.8,c.g)*uLens*.8;
  }
  if(uSnowL>.005){
    vec4 a=dropGrid(p,7.,uSnowL*.14,.3,71.,.006,.015),b=dropGrid(p,17.,uSnowL*.1,.5,97.,.003,.0065);
    vec4 f=a.z>b.z?a:b;
    snowA=max(snowA,f.z*(1.-smoothstep(.2,1.,length(f.xy)))*.6);
    // frost creeps in from the corners in a blizzard
    float rim=smoothstep(.62,1.12,length(p*vec2(.92,1.25))+.16*uSnowL-.16);if(rim>.002){vec2 w=p*9.;float fr=0.,am=.55;for(int i=0;i<4;i++){vec2 id=floor(w),ff=fract(w);float a=h32(id+float(i)*7.).x*3.14159;vec2 dq=ff-.5;fr+=am*pow(1.-abs(sin(a+atan(dq.y,dq.x)*3.)),2.)*smoothstep(.75,.1,length(dq));w=mat2(.8,.6,-.6,.8)*w*2.1;am*=.62;}snowA=max(snowA,clamp(rim*(.25+fr)-.22,0.,1.)*uSnowL*.9);}
  }
  if(uMudL>.005){
    vec4 a=dropGrid(p,6.,uMudL*.2,.06,131.,.006,.017),b=dropGrid(p,19.,uMudL*.16,.08,157.,.0025,.006);
    vec4 f=a.z>b.z?a:b;
    mudA=f.z*(.6+.4*h32(floor(p*260.)).x);
  }
  float d=texelFetch(tDepth,ivec2(uv*vec2(textureSize(tDepth,0))),0).r,z=linZ(d);
  vec3 c=textureLod(tScene,uv,0.).rgb;
  if(uCy.z>.0004){vec2 e=p*length(p)*uCy.z/vec2(uAspect,1.);float m=uCin>.5?smoothstep(2.,3.2,z):1.;c.r=mix(c.r,textureLod(tScene,uv+e,0.).r,m);c.b=mix(c.b,textureLod(tScene,uv-e,0.).b,m);} // printing plates slip out of register
  if(uAO>0.)c*=mix(1.,aoUp(uv,z),uAO);
  vec3 bl=textureLod(tBloom,uv,0.).rgb;
  bl/=uLevels;
  c=mix(c,bl,uBloom);
  if(drop.z>0.){
    // inverted image through the drop
    vec2 uvd=clamp(uv-drop.xy*drop.w*2.6/vec2(uAspect,1.),vec2(.001),vec2(.999));
    vec3 cd=mix(textureLod(tScene,uvd,0.).rgb,textureLod(tBloom,uvd,0.).rgb/uLevels,.25);
    cd*=1.-.34*smoothstep(.55,1.02,length(drop.xy));
    float glint=1.-smoothstep(.05,.34,length(drop.xy-vec2(-.34,.42)));
    cd+=(cd*.45+bl*.25)*glint;
    c=mix(c,cd,drop.z*.82);
  }
  if(snowA>0.)c=mix(c,max(c*1.45,vec3(.34,.37,.42))+bl*.6,snowA*.68);
  if(mudA>0.)c=mix(c,vec3(.035,.024,.014)*(1.+dot(bl,vec3(.33))),mudA*.8);
  if(uShaftOn>0.)c+=textureLod(tShaft,vUv,0.).rgb*uShaftCol*(1.-exp(-max(z-1.6,0.)/26.)); // light scattered between the eye and the surface: none on the dashboard
  float ex=texelFetch(tExp,ivec2(0),0).r*uExpScale;
  c*=ex;
  c*=uTint;
  // night vision: dim, desaturated blue shadows
  c=agx(c);
  c=c+uLift*(1.-c)*(1.-c);
  vec2 vq=vUv*2.-1.;
  c*=1.-uVig*smoothstep(.3,1.9,dot(vq,vq));
  if(uHelm>.001){vec2 h=p+uHelmO;float hx=h.x/(.5*max(uAspect,1.5)),top=.512-.055*hx*hx*hx*hx-.030*hx*hx;float e=smoothstep(-.050,.030,h.y-top);e=max(e,smoothstep(.93,1.13,length(vec2(hx,h.y*.62))));c=mix(c,vec3(.0035,.0035,.004),e*uHelm);}
  c=mix(c*12.92,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c));
  c=comic(c,uv,p,z);
  vec3 n=h32(gl_FragCoord.xy+fract(uTime*7.31)*289.);
  c+=(n.x-n.y)*uGrain*(1.-c*.7)+(n.z-.5)/255.;
  o=vec4(c,1);
}`;

const FXAA = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uTexel;
void main(){
  vec3 rM=texture(tSrc,vUv).rgb,L=vec3(.299,.587,.114);
  float nw=dot(texture(tSrc,vUv+vec2(-1,-1)*uTexel*.5).rgb,L),ne=dot(texture(tSrc,vUv+vec2(1,-1)*uTexel*.5).rgb,L),
    sw=dot(texture(tSrc,vUv+vec2(-1,1)*uTexel*.5).rgb,L),se=dot(texture(tSrc,vUv+vec2(1,1)*uTexel*.5).rgb,L),m=dot(rM,L);
  float lo=min(m,min(min(nw,ne),min(sw,se))),hi=max(m,max(max(nw,ne),max(sw,se)));
  vec2 dir=vec2(-((nw+ne)-(sw+se)),(nw+sw)-(ne+se));
  float red=max((nw+ne+sw+se)*.03125,1./128.);
  dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+red),-8.,8.)*uTexel;
  vec3 a=.5*(texture(tSrc,vUv+dir*(1./3.-.5)).rgb+texture(tSrc,vUv+dir*(2./3.-.5)).rgb);
  vec3 b=a*.5+.25*(texture(tSrc,vUv-dir*.5).rgb+texture(tSrc,vUv+dir*.5).rgb);
  float lb=dot(b,L);
  o=vec4(lb<lo||lb>hi?a:b,1);
}`;

const v = (x) => ({ value: x });

export class Post {
  constructor(renderer, quality, timer) {
    this.r = renderer; this.timer = timer;
    this.w = 2; this.h = 2; this.q = null; this.quality = '';
    // shared uniform objects
    this.uNF = v(new THREE.Vector2(.12, 14000)); this.uHalf = v(new THREE.Vector2(1, 1)); this.uProj = v(new THREE.Vector4());
    this.tDepth = v(null);
    this.lin = target(2, 2, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.lin.texture.name = 'sky.linearDepth';
    this.ao = target(2, 2, { type: THREE.UnsignedByteType }); this.ao2 = target(2, 2, { type: THREE.UnsignedByteType });
    this.mbRT = target(2, 2);
    this.down = []; this.up = [];
    for (let i = 0; i < 6; i++) { this.down.push(target(2, 2)); this.up.push(target(2, 2)); }
    this.sh = [target(2, 2), target(2, 2)];
    this.exp = [target(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), target(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })];
    this.expI = 0;
    this.ldr = target(2, 2, { type: THREE.UnsignedByteType });
    this.hdr = null;

    this.mDepth = pass(DEPTH, { tDepth: this.tDepth, uNF: this.uNF });
    this.mBlur = pass(BLUR, { tAO: v(null), tLin: v(this.lin.texture), uDir: v(new THREE.Vector2()) });
    this.mDown = pass(DOWN, { tSrc: v(null), uTexel: v(new THREE.Vector2()), uKaris: v(0) });
    this.mUp = pass(UP, { tSrc: v(null), tBase: v(null), uTexel: v(new THREE.Vector2()), uFirst: v(0) });
    this.mShMask = pass(SHMASK, { tScene: v(null), tLin: v(this.lin.texture), uSun: v(new THREE.Vector2()), uAspect: v(1) });
    this.mExp = pass(EXPO, { tSrc: v(null), tPrev: v(null), uBase: v(1), uKey: v(.16), uUp: v(.02), uDown: v(.05), uReset: v(1) });
    this.cu = {
      tDepth: this.tDepth, uNF: this.uNF, uHalfRes: this.uHalf, tLin: v(this.lin.texture), tAO: v(this.ao.texture),
      tScene: v(null), tBloom: v(null), tShaft: v(this.sh[0].texture), tExp: v(null),
      uAO: v(1), uBloom: v(.05), uShaftOn: v(0), uShaftCol: v(new THREE.Vector3()), uSat: v(1.28), uContrast: v(1.22), uVig: v(.26), uHelm: v(0), uHelmO: v(new THREE.Vector2()), uGrain: v(.012),
      uTime: v(0), uFlash: v(0), uAspect: v(1.78), uRainL: v(0), uSnowL: v(0), uMudL: v(0), uFlow: v(0), uFlowT: v(0), uLens: v(0), tLens: v(null), uLevels: v(6), uExpScale: v(1),
      uTint: v(new THREE.Vector3(1, 1, 1)), uLift: v(new THREE.Vector3()),
      uCx: v(new THREE.Vector4()), uCy: v(new THREE.Vector4()), uCz: v(new THREE.Vector4()), uCbox: v(new THREE.Vector4()), uCk1: v(new THREE.Vector3(0, .7, 1)), uCk2: v(new THREE.Vector3(1, .18, .53)),
      uCcar: v(new THREE.Matrix4()), uCdir: v(new THREE.Vector2()), uCin: v(0), uCcarZ: v(0), uCrate: v(0), uProj: this.uProj,
    };
    this.mComp = pass(COMP, this.cu);
    this.mFxaa = pass(FXAA, { tSrc: v(this.ldr.texture), uTexel: v(new THREE.Vector2()) });
    this.mbU = {
      tDepth: this.tDepth, uNF: this.uNF, uHalfRes: this.uHalf, tLin: v(this.lin.texture), tAO: v(this.ao.texture), tScene: v(null),
      uReproj: v(new THREE.Matrix4()), uReprojCar: v(new THREE.Matrix4()), uToCar: v(new THREE.Matrix4()), uProj: this.uProj, uBox: v(new THREE.Vector4()),
      uRes: v(new THREE.Vector3()), uShutter: v(.5), uAO: v(1),
    };
    // motion history
    this.prevVP = new THREE.Matrix4(); this.prevV = new THREE.Matrix4(); this.curVP = new THREE.Matrix4(); this.prevCar = new THREE.Matrix4(); this.curCar = new THREE.Matrix4(); this._m = new THREE.Matrix4();
    this.prevPos = new THREE.Vector3(1e9, 0, 0); this.prevDir = new THREE.Vector3(); this._p = new THREE.Vector3(); this._d = new THREE.Vector3(); this._s = new THREE.Vector4();
    this.history = false; this.camSpeed = 0;
    this.setQuality(quality);
  }
  setQuality(name) {
    if (name === this.quality) return false;
    this.quality = name; const q = this.q = QUALITY[name] || QUALITY.high;
    this.mAO?.dispose(); this.mMB?.dispose(); this.mShB?.dispose();
    this.mAO = pass(AO, { tLin: v(this.lin.texture), uProj: this.uProj, uRes: this.uHalf }, { defines: { SAMPLES: q.ao || 4 } });
    this.mMB = pass(MB, this.mbU, { defines: { SAMPLES: q.mb || 4 } });
    this.mShB = pass(SHBLUR, { tSrc: v(null), uSun: this.mShMask.uniforms.uSun, uLen: v(1) }, { defines: { SAMPLES: q.shafts || 6 } });
    if (this.hdr) this.setSize(this.w, this.h, true);
    return true;
  }
  setSize(w, h, force) {
    w = Math.max(4, w | 0); h = Math.max(4, h | 0);
    if (!force && w === this.w && h === this.h && this.hdr) return;
    this.w = w; this.h = h; const q = this.q;
    if (this.hdr) { this.hdr.depthTexture.dispose(); this.hdr.dispose(); }
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.hdr = target(w, h, { depthBuffer: true, samples: q.msaa, depthTexture: depth });
    this.hdr.texture.name = 'sky.hdr';
    this.tDepth.value = depth;
    const hw = w >> 1, hh = h >> 1;
    this.uHalf.value.set(hw, hh);
    this.lin.setSize(hw, hh); this.ao.setSize(hw, hh); this.ao2.setSize(hw, hh);
    this.mbRT.setSize(q.mb ? w : 4, q.mb ? h : 4); this.ldr.setSize(q.fxaa ? w : 4, q.fxaa ? h : 4);
    let bw = hw, bh = hh;
    for (let i = 0; i < 6; i++) { this.down[i].setSize(Math.max(1, bw), Math.max(1, bh)); this.up[i].setSize(Math.max(1, bw), Math.max(1, bh)); bw >>= 1; bh >>= 1; }
    for (const s of this.sh) s.setSize(w >> 2, h >> 2);
    this.cu.uAspect.value = w / h;
    this.mFxaa.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.history = false;
  }
  /** call after the scene has been rendered into this.hdr. s = per-frame state from the sky module */
  run(camera, s) {
    const r = this.r, q = this.q, T = this.timer, cu = this.cu;
    this.uNF.value.set(camera.near, camera.far);
    const P = camera.projectionMatrix.elements;
    this.uProj.value.set(P[0], P[5], P[8], P[9]);

    // camera cut detection resets motion and exposure history
    this._p.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(this._d);
    const moved = this._p.distanceTo(this.prevPos), turn = this._d.dot(this.prevDir);
    const cut = s.reset || !this.history || moved > 12 || turn < .8;
    // motion blur drops out on smaller jumps: nothing really travels 150 m/s or turns 14 degrees in one frame
    const mbCut = cut || moved > Math.max(2.5, 150 * s.dt) || turn < .97;
    if (!mbCut && s.dt > 0) this.camSpeed = moved / s.dt;
    this.prevPos.copy(this._p); this.prevDir.copy(this._d);

    T.begin('depth+ao');
    draw(r, this.mDepth, this.lin);
    if (q.ao) {
      draw(r, this.mAO, this.ao2);
      const b = this.mBlur.uniforms;
      b.tAO.value = this.ao2.texture; b.uDir.value.set(1 / this.uHalf.value.x, 0); draw(r, this.mBlur, this.ao);
      b.tAO.value = this.ao.texture; b.uDir.value.set(0, 1 / this.uHalf.value.y); draw(r, this.mBlur, this.ao2);
      cu.tAO.value = this.mbU.tAO.value = this.ao2.texture;
    }
    T.end();

    // motion blur
    this.curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const car = s.car;
    if (car) this.curCar.copy(car.matrixWorld);
    if (mbCut) { this.prevVP.copy(this.curVP); this.prevV.copy(camera.matrixWorldInverse); this.prevCar.copy(this.curCar); this.camSpeed = 0; }
    let scene = this.hdr.texture, aoLeft = q.ao ? .85 : 0;
    const useMB = q.mb > 0 && s.mb > 0 && s.dt > 0 && !mbCut;
    if (useMB) {
      T.begin('motionblur');
      const u = this.mbU;
      u.uReproj.value.multiplyMatrices(this.prevVP, camera.matrixWorld);
      if (car) {
        this._m.copy(this.curCar).invert();
        u.uToCar.value.multiplyMatrices(this._m, camera.matrixWorld);
        u.uReprojCar.value.multiplyMatrices(this.prevVP, this.prevCar).multiply(u.uToCar.value);
        u.uBox.value.set(s.box.x, s.box.y, s.box.z, s.box.w);
      } else u.uBox.value.set(0, 0, 0, 0);
      u.tScene.value = scene; u.uAO.value = aoLeft;
      // blur radius clamp: 1.2 % of the screen height at 100 km/h (length = twice that), less when slower
      const kv = Math.min(1.4, Math.max(.15, Math.max(s.speed, this.camSpeed) / 27.8));
      u.uRes.value.set(this.w, this.h, .024 * this.h * kv * s.mb);
      u.uShutter.value = .3 * s.mb; // shutter angle 108 degrees of whatever this frame actually lasted
      draw(r, this.mMB, this.mbRT);
      scene = this.mbRT.texture; aoLeft = 0;
      T.end();
    }
    if (s.dt > 0 || mbCut) { this.prevVP.copy(this.curVP); this.prevV.copy(camera.matrixWorldInverse); this.prevCar.copy(this.curCar); }
    this.ssrValid = !cut && q.bloom >= 4 && this.down[0] && this.lin;
    this.history = true;

    // bloom
    T.begin('bloom');
    const D = this.mDown.uniforms;
    let src = scene, sw = this.w, sh = this.h;
    const n = q.bloom;
    for (let i = 0; i < n; i++) {
      D.tSrc.value = src; D.uTexel.value.set(1 / sw, 1 / sh); D.uKaris.value = i === 0 ? 1 : 0;
      draw(r, this.mDown, this.down[i]);
      src = this.down[i].texture; sw = this.down[i].width; sh = this.down[i].height;
    }
    const U = this.mUp.uniforms;
    let acc = this.down[n - 1];
    for (let i = n - 2; i >= 0; i--) {
      U.tSrc.value = acc.texture; U.tBase.value = this.down[i].texture; U.uTexel.value.set(1 / acc.width, 1 / acc.height); U.uFirst.value = i === n - 2 ? 1 : 0;
      draw(r, this.mUp, this.up[i]); acc = this.up[i];
    }
    cu.tBloom.value = acc.texture;
    // the accumulated chain holds n levels; normalise inside the mix
    cu.uBloom.value = s.bloom; cu.uLevels.value = n;
    T.end();
    this.bloomLevels = n;

    // sun shafts
    let shafts = false;
    if (q.shafts && s.shaft > .002) {
      const sp = this._s.set(s.sunDir.x * 1000 + this._p.x, s.sunDir.y * 1000 + this._p.y, s.sunDir.z * 1000 + this._p.z, 1).applyMatrix4(this.curVP);
      if (sp.w > 0) {
        const x = sp.x / sp.w * .5 + .5, y = sp.y / sp.w * .5 + .5;
        const off = Math.max(Math.abs(x - .5), Math.abs(y - .5));
        const fade = 1 - Math.min(1, Math.max(0, (off - .6) / .5));
        if (fade > 0) {
          T.begin('shafts');
          shafts = true;
          const m = this.mShMask.uniforms;
          m.tScene.value = scene; m.uSun.value.set(x, y); m.uAspect.value = this.w / this.h;
          draw(r, this.mShMask, this.sh[0]);
          const b = this.mShB.uniforms;
          b.tSrc.value = this.sh[0].texture; b.uLen.value = .85; draw(r, this.mShB, this.sh[1]);
          b.tSrc.value = this.sh[1].texture; b.uLen.value = .85 / (q.shafts * .55); draw(r, this.mShB, this.sh[0]);
          cu.uShaftCol.value.copy(s.shaftColor).multiplyScalar(s.shaft * fade);
          T.end();
        }
      }
    }
    cu.uShaftOn.value = shafts ? 1 : 0;

    // exposure
    T.begin('exposure');
    const E = this.mExp.uniforms, a = this.exp[this.expI], b = this.exp[1 - this.expI];
    E.tSrc.value = this.down[Math.min(3, n - 1)].texture; E.tPrev.value = a.texture; E.uBase.value = s.exposure; E.uKey.value = s.key;
    E.uUp.value = 1 - Math.exp(-s.adaptDt * s.adaptUp); E.uDown.value = 1 - Math.exp(-s.adaptDt * s.adaptDown); E.uReset.value = cut ? 1 : 0;
    draw(r, this.mExp, b);
    this.expI = 1 - this.expI;
    cu.tExp.value = b.texture;
    this.expTarget = b;
    T.end();

    T.begin('composite');
    cu.tScene.value = scene; cu.uAO.value = aoLeft;
    const Z = this.zone, zone = Z && Z.active; // comic world: takes the finished photograph and draws it again
    if (zone) { draw(r, this.mComp, Z.source(this.w, this.h)); Z.run(r, this.w, this.h); } else {
    draw(r, this.mComp, q.fxaa ? this.ldr : null);
    if (q.fxaa) draw(r, this.mFxaa, null); }
    T.end();
    this.sceneTexture = scene;
  }
}
