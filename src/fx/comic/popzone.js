// The pop zone: a torn hole hangs over the road somewhere in a race. Drive through it and the next 800 to 1300 m are a printed comic,
// until a second hole shows the real world again:
// flat inks, hatching, halftone, plates out of register, murals on the cliffs. The picture is held on 24 drawings a second and the
// car, crew, crowd, wind and weather move on twos (12 a second). Physics, steering, timing and the display never drop a frame.
import * as THREE from 'three';
import { pass, draw, target } from '../../sky/fsq.js';
import { planZones } from '../../core/zones.js';
import { makeStunts } from './stunts.js';

const hex = h => { const n = parseInt(h.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
// shadow | meadow dark, light | rock dark, light | sky low, high | accent
const WORLDS = [
  ['#1b0d45', '#00a08a', '#c9f23c', '#d3145f', '#ff9340', '#ff6aa8', '#2438f0', '#ffe500'],
  ['#07234a', '#f26a00', '#ffd21c', '#0a57e0', '#22dcf5', '#ffcf1f', '#f0304a', '#ff2f9e'],
  ['#2b0640', '#6a2cf0', '#ff62cd', '#008f86', '#d9f53f', '#fff0b8', '#00b9d8', '#ff421f'],
].map(p => p.map(hex));

/** mural sheet, 4 x 2 pieces. Red and green are two plate colours picked later, blue is paper, black is ink. */
function murals() {
  const S = 512, cv = document.createElement('canvas'); cv.width = S * 4; cv.height = S * 2; const g = cv.getContext('2d'); g.lineJoin = g.lineCap = 'round';
  const F = px => `900 italic ${px}px "Arial Black","Impact",sans-serif`, R = (s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; })(77), A = '#f00', K = '#0f0', P = '#00f', I = '#000';
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect(i % 4 * S, (i >> 2) * S, S, S); g.clip(); g.translate(i % 4 * S + S / 2, (i >> 2) * S + S / 2); f(); g.restore(); };
  const drips = (y, n, c) => { for (let i = 0; i < n; i++) { const x = (R() - .5) * 360, l = 30 + R() * 110; g.strokeStyle = c; g.lineWidth = 5 + R() * 7; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + l); g.stroke(); } };
  const spray = (n, c) => { g.fillStyle = c; for (let i = 0; i < n; i++) { const a = R() * 6.3, r = 120 + R() * 120; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r * .8, 1.5 + R() * 5, 0, 7); g.fill(); } };
  const word = (t, px, c1, c2, rot, dy = 0) => { g.save(); g.rotate(rot); g.font = F(px); g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(t).width; if (w > 420) g.scale(420 / w, 420 / w * 1.25); for (const [lw, c, d] of [[74, I, 16], [58, c2, 0], [30, I, 0]]) { g.lineWidth = lw; g.strokeStyle = c; g.strokeText(t, d, dy + d); } g.fillStyle = c1; g.fillText(t, 0, dy); g.save(); g.beginPath(); g.rect(-900, dy - px, 1800, px * .92); g.clip(); g.fillStyle = P; g.fillText(t, 0, dy); g.restore(); g.lineWidth = 5; g.strokeStyle = I; g.strokeText(t, 0, dy); g.restore(); };
  const star = (n, a, b, c, lw = 0) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? b * (.85 + R() * .3) : a * (.85 + R() * .3), q = i / n * Math.PI - Math.PI / 2; g.lineTo(Math.cos(q) * r, Math.sin(q) * r); } g.closePath(); g.fillStyle = c; g.fill(); if (lw) { g.lineWidth = lw; g.strokeStyle = I; g.stroke(); } };
  cell(0, () => { spray(60, A); drips(60, 9, K); word('RALLY', 190, A, K, -.10); });
  cell(1, () => { star(13, 235, 150, K, 16); star(13, 185, 120, P, 6); word('POW!', 170, A, P, -.12); });
  cell(2, () => { g.lineWidth = 60; g.strokeStyle = I; const bolt = () => { g.beginPath(); for (const [x, y] of [[40, -220], [-110, 20], [-10, 20], [-60, 220], [120, -50], [20, -50], [90, -220]]) g.lineTo(x, y); g.closePath(); }; bolt(); g.stroke(); g.lineWidth = 32; g.strokeStyle = P; g.stroke(); g.fillStyle = A; g.fill(); g.lineWidth = 10; g.strokeStyle = I; g.stroke(); spray(50, K); });
  cell(3, () => { spray(70, K); drips(70, 8, A); word('217', 260, K, A, .08); });
  cell(4, () => { for (const [y, c] of [[-70, A], [40, K], [150, A]]) { g.beginPath(); for (const [x, q] of [[-190, y + 50], [0, y - 70], [190, y + 50], [190, y - 20], [0, y - 140], [-190, y - 20]]) g.lineTo(x, q); g.closePath(); g.fillStyle = c; g.fill(); g.lineWidth = 16; g.strokeStyle = I; g.stroke(); } drips(130, 6, K); });
  cell(5, () => { g.beginPath(); g.moveTo(-180, 110); for (const [x, y] of [[-205, -90], [-95, 10], [0, -160], [95, 10], [205, -90], [180, 110]]) g.lineTo(x, y); g.closePath(); g.lineWidth = 52; g.strokeStyle = I; g.stroke(); g.lineWidth = 28; g.strokeStyle = K; g.stroke(); g.fillStyle = A; g.fill(); g.lineWidth = 11; g.strokeStyle = I; g.stroke(); g.fillStyle = P; g.fillRect(-150, 58, 300, 24); drips(110, 7, A); spray(40, P); });
  cell(6, () => { drips(50, 8, A); word('ZOOM', 200, K, P, -.16); g.lineWidth = 12; g.strokeStyle = A; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-230, 120 + i * 24); g.lineTo(60 - i * 50, 95 + i * 24); g.stroke(); } });
  cell(7, () => { g.lineWidth = 20; g.strokeStyle = I; for (const [r, c] of [[215, A], [165, P], [115, K], [62, A]]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = c; g.fill(); g.stroke(); } star(5, 74, 32, P, 9); spray(40, K); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.flipY = true; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

const FRAG = /* glsl */`
uniform sampler2D tSrc,tDepth,tGraf;uniform vec2 uNF,uRes;uniform vec4 uProj,uCbox,uPort;uniform vec3 uPortN,uPal[8],uCamP,uSun;uniform mat4 uCamM,uCcar;uniform float uFront,uTick,uT,uCin,uCcarZ,uNight,uGl,uPortK,uSpd,uTun,uInv;uniform vec4 uPat,uEch;uniform vec3 uPos;uniform vec2 uPatD;uniform vec2 uVp;uniform vec4 uRd[40];uniform float uRs[40];uniform vec4 uDk[8],uBx[4];
/** a ramp or a banked board standing on the road keeps its own paint */
float deck(vec3 q){vec4 y=vec4(q.y),x=vec4(-q.x),a=step(uDk[0],y)*step(y,uDk[1])*max(step(uDk[3],vec4(1.5)),step(vec4(-.30),x*uDk[2])),b=step(uDk[4],y)*step(y,uDk[5])*max(step(uDk[7],vec4(1.5)),step(vec4(-.30),x*uDk[6]));return min(1.,dot(a+b,vec4(1.)));}
/** road under a point: x distance from the centre line in half widths, y metres along the stage, z half width; x = 9 when it is not road */
vec3 road(vec3 w){vec3 r=vec3(9.,0.,4.);float b=1e9;for(int i=0;i<39;i++){vec4 a=uRd[i],c=uRd[i+1];vec2 e=c.xz-a.xz,q=w.xz-a.xz;float l=dot(e,e);if(l<.01)continue;float t=clamp(dot(q,e)/l,0.,1.),y=mix(a.y,c.y,t);vec2 h=q-e*t;float dd=dot(h,h);if(dd<b&&abs(w.y-y)<1.5){b=dd;float hw=mix(a.w,c.w,t);r=vec3(sign(e.x*q.y-e.y*q.x)*sqrt(dd)/hw,mix(uRs[i],uRs[i+1],t),hw);}}return r;}
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float rawD(vec2 u){return texelFetch(tDepth,ivec2(clamp(u,vec2(0.),vec2(.9999))*vec2(textureSize(tDepth,0))),0).r;}
float lz(float d){return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-(d*2.-1.)*(uNF.y-uNF.x));}
vec3 vpos(vec2 u,float z){vec2 n=u*2.-1.;return vec3((n+uProj.zw)/uProj.xy*z,-z);}
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
float dots(vec2 px,float a,float cell,float v){float c=cos(a),s=sin(a);vec2 q=mat2(c,-s,s,c)*px/cell;float r=.72*sqrt(clamp(v,0.,1.)),d=length(fract(q)-.5),aa=.85/cell;return v<=.01?0.:smoothstep(r+aa,r-aa,d);}
float carBox(vec3 v){if(uCcarZ<=0.)return 0.;vec3 q=(uCcar*vec4(v,1.)).xyz;return abs(q.x)<uCbox.x&&abs(q.z)<uCbox.w&&q.y>uCbox.y+.14&&q.y<uCbox.z?1.:0.;}
/** strokes along direction u, spacing chosen so that a line keeps its width on the page; two scales cross-fade */
float hatch(float u,float v,float z,float dens){float f=log2(max(z,.6)*.0105),k=floor(f),m=f-k;float r=0.;for(int i=0;i<2;i++){float s=exp2(k+float(i)),x=u/s+.35*(vn(vec2(v/s*.35,u/s*.11))-.5),n=vn(vec2(floor(x)*3.7,v/s*.18));float w=dens*(.55+.8*n);r+=(i==0?1.-m:m)*smoothstep(w+.10,w-.10,abs(fract(x)-.5)*2.);}return r;}
vec3 sat(vec3 c,float k){float l=lum(c);return clamp(l+(c-l)*k,0.,1.);}
void main(){
  vec2 px=gl_FragCoord.xy*900./uRes.y,pix=1./uRes,uv=vUv;float asp=uRes.x/uRes.y;vec2 p=(uv-.5)*vec2(asp,1.);
  const vec3 INK=vec3(.045,.025,.085),PAPER=vec3(.99,.96,.87);
  vec3 src=texture(tSrc,uv).rgb;float d0=rawD(uv),z0=lz(d0);bool sky0=d0>.999998;vec3 V0=vpos(uv,z0);vec3 W0=(uCamM*vec4(V0,1.)).xyz;
  // ---- where the comic has already taken over: everything nearer than the front, or whatever is seen through the hole
  float inz=0.,rim=0.;vec3 rd=normalize(mat3(uCamM)*vpos(uv,1.));
  if(uFront>0.){float far=sky0?9000.:z0,n=vn(W0.xz*.05/(1.+far*.002)+uTick*.13)*.7+vn(uv*vec2(asp,1.)*26.+uTick)*.3;float q=log2(uFront/max(far,.5))*2.2+(n-.5)*1.5;inz=smoothstep(-.02,.02,q);rim=uFront<20000.?q:9.;}
  else if(uPortK>0.){float t=dot(uPort.xyz-uCamP,uPortN)/dot(rd,uPortN);if(t>.2&&(sky0||t<length(V0))){vec3 h=uCamP+rd*t-uPort.xyz;vec3 X=normalize(cross(vec3(0,1,0),uPortN));vec2 q=vec2(dot(h,X),h.y);float a=atan(q.y,q.x),r=length(q*vec2(.82,1.))/(uPort.w*uPortK);
      float e=1.+.20*abs(fract(a*2.864+.35*sin(uTick*1.7))-.5)*2.+.10*(vn(vec2(a*6.,uTick*.7))-.5)-.1;float k=(e-r)*uPort.w*1.6;inz=step(0.,k);rim=k;}else rim=-9.;}
  // ---- nitrous: only the ground under the car is a drawing, a torn blot that runs along with it
  else if(uPat.w>0.){rim=-9.;if(!sky0&&z0<70.&&(uCin<.5||z0>2.4)&&carBox(V0)<.5){vec3 q=W0-uPat.xyz;if(abs(q.y)<1.5){vec2 g=vec2(dot(q.xz,uPatD),dot(q.xz,vec2(-uPatD.y,uPatD.x)));float a=atan(g.y,g.x*.55),r=length(g*vec2(.55,1.));
    float e=1.+.26*abs(fract(a*2.228+.3*sin(uTick*1.7))-.5)*2.+.34*(vn(vec2(a*4.+9.,uTick*.6))-.5)-.13;float k=(uPat.w*e-r)*1.9;inz=step(0.,k);rim=k;}}}
  if(uInv>.5){inz=1.-inz;rim=-rim;} // the way out: the hole, and then the growing front, hold the real picture
  if(uFront<=0.&&uPortK<=0.&&uPat.w<=0.||inz<.5&&rim<-1.1){o=vec4(src,1.);return;}
  // ---- glitch: the car slips into neighbouring drawings for a moment
  if(uGl>.01){float b=floor(uv.y*42.),r=h1(b+uTick*13.);if(r<uGl*.5){uv.x+=(h1(b*3.+uTick)-.5)*.07*uGl;}}
  // ---- line work trembles from drawing to drawing
  vec2 wob=(vec2(vn(px*.035+uTick*7.1),vn(px*.035+uTick*5.3+90.))-.5)*pix*uRes.y/900.*(2.6+5.*uPos.x);uv+=wob;
  float d=rawD(uv),z=lz(d);bool sky=d>.999998;vec3 V=vpos(uv,z),W=(uCamM*vec4(V,1.)).xyz;
  float own=uCin>.5?1.-step(2.4,z):carBox(V);if(uCin>.5&&z<2.4)own=1.;
  float th=mix(2.5,1.0,smoothstep(8.,160.,z))*(own>.5?1.15+1.25*uPos.x:1.+.5*uPos.x)*uRes.y/900.;vec2 e=pix*th;
  float zl=lz(rawD(uv-vec2(e.x,0))),zr=lz(rawD(uv+vec2(e.x,0))),zu=lz(rawD(uv+vec2(0,e.y))),zd=lz(rawD(uv-vec2(0,e.y)));
  float mn=min(min(zl,zr),min(zu,zd)),mx=max(max(zl,zr),max(zu,zd));
  float sil=smoothstep(.05,.10,(z-mn)/max(mn,.1)-.012*z/60.),fold=smoothstep(.018,.05,max(abs(zl+zr-2.*z),abs(zu+zd-2.*z))/z);
  // surface direction from the smoother side of each pair
  vec3 px1=vpos(uv+vec2(e.x,0),zr)-V,px0=V-vpos(uv-vec2(e.x,0),zl),py1=vpos(uv+vec2(0,e.y),zu)-V,py0=V-vpos(uv-vec2(0,e.y),zd);
  vec3 N=normalize(mat3(uCamM)*cross(abs(px1.z)<abs(px0.z)?px1:px0,abs(py1.z)<abs(py0.z)?py1:py0));
  // ---- colour plate: painted flat (Kuwahara), and printed a little off the line work, more so in the distance
  vec2 off=vec2(1.7,-1.2)*pix*uRes.y/900.*(own>.5?.35:1.+2.2*smoothstep(25.,400.,z));vec2 cu=uv+off;float R=(own>.5?1.35:1.9)*uRes.y/900.;
  vec3 m[4];float v[4];for(int k=0;k<4;k++){vec2 sg=vec2(k%2==0?-1.:1.,k<2?-1.:1.);vec3 a=vec3(0.),b=vec3(0.);for(int i=0;i<3;i++)for(int j=0;j<3;j++){vec3 c=textureLod(tSrc,cu+sg*vec2(float(i),float(j))*R*pix,0.).rgb;a+=c;b+=c*c;}m[k]=a/9.;vec3 q=b/9.-m[k]*m[k];v[k]=q.x+q.y+q.z;}
  vec3 c=m[0];float bv=v[0];for(int k=1;k<4;k++)if(v[k]<bv){bv=v[k];c=m[k];}
  float gx=lum(m[1]+m[3]-m[0]-m[2]),gy=lum(m[2]+m[3]-m[0]-m[1]);float tex=length(vec2(gx,gy));
  // ---- tone: night is lifted, a neon page rather than a black one
  float L=lum(c);if(own<.5&&!sky)L=mix(L,lum(textureLod(tSrc,cu,3.4).rgb),.78);L=mix(L,pow(L,.52),uNight);L=clamp((L-.05)*1.22,0.,1.);float hi=max(c.r,max(c.g,c.b)),lo=min(c.r,min(c.g,c.b)),S=(hi-lo)/max(hi,.04);
  float grain=(vn(px*.55)-.5)*.05+(vn(px*.06+uTick)-.5)*.05;float lv=L+grain;
  vec3 col;float line=0.;
  if(sky){
    // bands of flat colour, a slow wheel of rays, clouds as cut paper
    float el=rd.y,cl=smoothstep(.22,.05,S)*smoothstep(.42,.56,L),b=el*3.4+(vn(vec2(atan(rd.z,rd.x)*5.,el*3.+uTick*.02))-.5)*.32;float bk=clamp(floor(b*5.)/4.,0.,1.);
    col=mix(uPal[5],uPal[6],bk);vec2 q=p-uVp;float ray=step(.5,fract(atan(q.y,q.x)*2.55+uT*.025));col=mix(col,mix(col,PAPER,.30),ray*smoothstep(.05,.5,length(q)));
    col=mix(col,mix(uPal[6],uPal[0],.35),dots(px,.4,11.,smoothstep(.05,.65,b)*.55));
    float cw=dot(texture(tSrc,cu+vec2(0,9.)*pix).rgb-c,vec3(.333));vec3 cp=mix(PAPER,uPal[5],dots(px,.785,8.,smoothstep(.02,-.10,-cw)*.9+smoothstep(.78,.5,L)*.7));col=mix(col,cp,cl);line=max(line,smoothstep(.10,.18,tex)*.7*step(.05,cl+.05*step(.35,L)));
    col=mix(col,mix(col,uPal[0],.45),uNight*.8);if(uNight>.4){float s=h2(floor(px/22.));vec2 f=fract(px/22.)-.5;col=mix(col,PAPER,step(.93,s)*step(abs(f.x)*abs(f.y),.006*step(length(f),.42))*(1.-cl));}
  }else{
    vec3 warm=c/max(hi,.04);vec3 cw=mix(c,textureLod(tSrc,cu,3.).rgb,.6);float hw=max(cw.r,max(cw.g,cw.b))+.001;float green=smoothstep(-.035,.03,(cw.g-cw.r*.965)/hw)*smoothstep(.10,.24,(cw.g-cw.b)/hw)*(1.-own);float vivid=smoothstep(.52,.72,S)*(1.-green);vec3 rq=own<.5&&z<900.?road(W):vec3(9.);float bd=rq.x<1.4?deck(rq):0.;if(bd>.5)rq.x=9.;float rw=(rq.x>8.?1e3:abs(rq.x)),ra=max(.012,z*.0016/4.),grey=smoothstep(1.+ra,1.-ra,rw);green*=1.-grey;vivid*=1.-grey*.75;float white=smoothstep(.20,.08,S)*smoothstep(.55,.70,L)*(1.-grey*.7);
    // what it is made of decides its two inks; strongly coloured things keep their own
    vec3 A=mix(uPal[3],uPal[1],green),B=mix(uPal[4],uPal[2],green);vec3 roadA=mix(uPal[0],uPal[6],.22),roadB=mix(uPal[0],mix(uPal[6],PAPER,.25),.55);A=mix(A,roadA,grey);B=mix(B,roadB,grey);A=mix(A,mix(uPal[6],PAPER,.55),white);B=mix(B,PAPER,white);
    vec3 self=sat(pow(clamp(c/max(hi,.05),0.,1.),vec3(1.5)),1.25);float keep=max(max(vivid,own*.94),bd*.97);A=mix(A,mix(uPal[0],self,.62),keep);B=mix(B,mix(self,vec3(1.),smoothstep(.65,.95,L)*.6*(1.-S)),keep);
    float t0=own>.5?.16:.20,t1=own>.5?.42:.42,t2=.70;
    // four tones: solid shadow, hatched, screened, clean, and paper where the light hits
    float hu=N.y>.75?dot(W.xz,vec2(.86,.5)):W.y+dot(W.xz,vec2(.22,-.16)),hv=N.y>.75?dot(W.xz,vec2(-.5,.86)):dot(W.xz,vec2(.7,.7));if(own>.5){hu=(px.x+px.y)*.012*z;hv=(px.x-px.y)*.012*z;}
    col=mix(A,B,smoothstep(t1-.012,t1+.012,lv));float sh=smoothstep(t0+.012,t0-.012,lv);
    float band=clamp((lv-t0)/(t1-t0),0.,1.);float hd=hatch(hu,hv,z*1.5,.06+.40*(1.-band))*step(t0-.02,lv)*step(lv,t1)*(own>.5?.45:.72)*(1.-grey*.85);vec3 dk=mix(uPal[0],A,.12);
    col=mix(col,dk,hd*(1.-white*.7));col=mix(col,dk,sh);if(sh>.5)col=mix(col,mix(uPal[0],A,.62),dots(px,.785,7.,smoothstep(t0*.25,t0,lv)*.5));
    float scr=clamp((t2-lv)/(t2-t1),0.,1.);col=mix(col,A,step(t1,lv)*dots(px,.42,8.,scr*.55)*(1.-grey*.6));
    col=mix(col,mix(PAPER,B,.18),smoothstep(.80,.83,lv)*(1.-grey*.4)*(1.-.9*keep*smoothstep(.22,.42,S)));
    // murals on whatever stands up, and tags of paint on the open slopes
    if(own<.5&&z>5.&&z<520.){float st=smoothstep(.66,.52,N.y)*(1.-bd);if(st>.01){float G=27.;vec2 q=(abs(N.x)>abs(N.z)?W.zy*vec2(N.x>0.?-1.:1.,1.):W.xy*vec2(N.z>0.?1.:-1.,1.))/vec2(G,G*.8);q.x+=h1(floor(q.y))*.5;vec2 id=floor(q),f=fract(q);float rr=h2(id+7.);if(rr<.62){float n=floor(h2(id+31.)*8.);vec2 a=(vec2(mod(n,4.),1.-floor(n/4.))+clamp(f,.01,.99))/vec2(4.,2.);float lod=log2(max(1.,z*uProj.x*0.+z*1100./(uProj.y*uRes.y*G)));vec4 g=textureLod(tGraf,a,max(lod-.5,0.));vec3 k1=h2(id+3.)<.5?uPal[7]:uPal[2],k2=h2(id+5.)<.5?uPal[6]:uPal[3];
        vec3 gc=INK*(1.-min(1.,g.r+g.g+g.b))+k1*g.r+k2*g.g+PAPER*g.b;float lit=mix(.55,1.,smoothstep(t0,t1,lv));col=mix(col,gc*lit,smoothstep(.35,.6,g.a)*st*.94*smoothstep(520.,380.,z));}}
      else if(grey<.4&&z<260.){vec2 q=W.xz/34.;vec2 id=floor(q);float rr=h2(id+3.);if(rr<.30){vec2 f=fract(q)-.5+(vec2(h2(id+1.),h2(id+2.))-.5)*.3;float r=length(f)*3.4,a=atan(f.y,f.x),k=.55+.32*vn(vec2(a*3.2+rr*40.,3.))+.35*pow(vn(vec2(a*9.,rr*90.)),4.);float s=smoothstep(k+.02,k-.02,r);vec3 k1=rr<.10?uPal[7]:rr<.2?uPal[4]:uPal[6];col=mix(col,mix(k1,uPal[0],hd*.8+sh*.6),s*.9);line=max(line,s*smoothstep(k-.10,k-.04,r)*.8);}}}
    if(grey>.0){ // the road is laid out like a drawing of a road: worn wheel tracks, arrows that run at you, a bright kerb line either side
      float a=abs(rq.x),tr=smoothstep(.16,.06,abs(a-.42));col=mix(col,mix(col,uPal[0],.45),tr*grey*.55);
      float ar=fract((rq.y+abs(rq.x)*rq.z*.9)/46.);float cv=step(ar,.05)+step(.09,ar)*step(ar,.14)+step(.18,ar)*step(ar,.23);col=mix(col,mix(uPal[6],uPal[7],.75),cv*step(a,.60)*smoothstep(170.,60.,z)*grey*.62*step(.25,vn(W.xz*3.1)));
      float kw=max(.05,z*.0011);float kb=smoothstep(.90-kw,.90-kw+ra,a)*grey;col=mix(col,step(.5,fract(rq.y/7.))>.5?uPal[7]:PAPER,kb);line=max(line,smoothstep(ra*1.6,ra*.4,abs(a-.985))+smoothstep(ra*1.3,ra*.3,abs(a-.90+kw)));}
    line=max(line,max(sil,fold*(own>.5?.95:.75)*smoothstep(260.,60.,z)));line=max(line,smoothstep(own>.5?.17:.17,own>.5?.27:.30,tex)*smoothstep(150.,30.,z)*(1.-grey*.8)*.85);
    // air: the distance pales into the sky colour through a coarse screen
    float hz=smoothstep(500.,7000.,z);col=mix(col,mix(uPal[5],uPal[6],.18),hz*.55);col=mix(col,uPal[5],dots(px,.785,9.,hz*.55));
  }
  col=mix(col,INK,line);
  // plates out of register: a cyan and a magenta ghost on either side of every tonal edge
  float ga=lum(texture(tSrc,uv+off*3.2).rgb)-lum(texture(tSrc,uv-off*3.2).rgb);float gk=(1.-line)*(own>.5?.35:.75)+uGl*.6;col=mix(col,uPal[7],smoothstep(.10,.22,ga)*gk*dots(px,.2,5.,.7));col=mix(col,vec3(.0,.72,.95),smoothstep(.10,.22,-ga)*gk*dots(px,1.1,5.,.7));
  // Kirby crackle gathers at the edge of the page as the speed goes up
  float ed=smoothstep(.44,1.0,length(p*vec2(.62,1.)))*uSpd*(1.-own);if(ed>.01){vec2 q=px/34.;float m1=0.;vec2 id=floor(q);for(int i=0;i<9;i++){vec2 n=id+vec2(float(i%3-1),float(i/3-1)),j=vec2(h2(n+uTick*1.3),h2(n+9.+uTick*1.3));m1=max(m1,step(length(q-n-j),(.18+.5*h2(n+21.))*ed));}col=mix(col,INK,m1);}
  // the poses the car has just left stay on the page for a moment, in one ink each
  vec2 g1=uv-uEch.xy,g2=uv-uEch.zw;float gh=uPos.z*(1.-own)*(sky?1.:smoothstep(uCcarZ-3.,uCcarZ-1.,z)),o1=carBox(vpos(g1,lz(rawD(g1))))*gh,o2=carBox(vpos(g2,lz(rawD(g2))))*gh;
  col=mix(col,vec3(.0,.72,.95),o2*(1.-o1)*(.30+.62*dots(px,1.1,7.,.42)));col=mix(col,uPal[7],o1*(.38+.60*dots(px,.35,7.,.50)));
  // a key drawing slips in: pencil, blue construction lines, nothing coloured yet
  vec3 kd=mix(mix(PAPER,uPal[5],.22),mix(uPal[0],uPal[6],.35),max(line,smoothstep(.55,.95,1.-L)*dots(px,.785,6.,.45)*.8));kd=mix(kd,vec3(.10,.52,.95),smoothstep(.0022,.0008,min(abs(p.x-uVp.x),abs(p.y-uVp.y)))*.7*(1.-own));col=mix(col,kd,uPos.y);
  // nitrous boxes are printed things already: they go onto the page as they are, brighter than anything around them
  if(!sky&&z<175.){float bx=0.;for(int i=0;i<4;i++){vec3 q=W-uBx[i].xyz;bx=max(bx,uBx[i].w*step(length(q.xz),1.5)*step(.10,q.y)*step(q.y,2.9)*(1.-own));}if(bx>.5)col=sat(texture(tSrc,vUv+wob*.5).rgb,1.3);}
  // paper
  col*=1.-.07*vn(px*vec2(.9,.35))-.05*vn(px*.11);
  // the tearing edge between the two worlds
  float pt=uFront<=0.&&uPortK<=0.?step(.001,uPat.w):0.; // the patch lies in a real scene: it takes the light of that scene and its edge breaks up into dots
  vec2 pg=vec2(dot(W.xz-uPat.xz,uPatD),dot(W.xz-uPat.xz,vec2(-uPatD.y,uPatD.x))),pf=fract(mat2(.8,-.6,.6,.8)*pg/.46)-.5;float pr=length(pg*vec2(.55,1.))/max(uPat.w,.1),pw=max(fwidth(length(pg))*1.2/.46,.03),ry=step(.5,fract(atan(pg.y,pg.x)*2.228+.18*sin(uTick*1.3)));
  vec3 pc=mix(mix(uPal[0],uPal[6],.55),mix(uPal[3],uPal[0],.25),ry);pc=mix(pc,mix(uPal[7],PAPER,ry*.6),smoothstep(pw,-pw,length(pf)-.50*smoothstep(.35,1.05,pr)));pc=mix(pc,INK,line*.8);col=mix(col,pc,pt*.86);
  col*=mix(1.,clamp(.42+1.5*lum(textureLod(tSrc,uv,3.).rgb),0.,1.),pt);
  if(rim<1.1){float a=rim*(rim>0.?1.+1.6*pt:1.);vec3 b=a<.10?INK:a<.38?uPal[7]:a<.46?INK:a<.74?PAPER:a<.82?INK:col;if(a<.74&&a>.46&&dots(px,.785,8.,.45)>.5)b=uPal[3];col=b;if(a<0.){float s=smoothstep(-1.1,0.,a);col=mix(src,mix(mix(INK,uPal[7],step(.6,h2(floor(px/7.)+uTick))),mix(uPal[0],src*.35,.55),pt),dots(px,.785,mix(9.,8.,pt),s*s*mix(.8,.62,pt)));}}
  o=vec4(col,1.);
}`;

export function makePopZone(ctx, shared, ink) {
  let zones = [], turnS = 0; // the planned stretches of this race that are still ahead; where the next set of inks comes
  const v = x => ({ value: x }), post = ctx.mods.sky.post, cu = post.cu, { camera, bus, env, U } = ctx;
  const u = { uBx: v(Array.from({ length: 4 }, () => new THREE.Vector4(1e6, 0, 1e6, 0))), tSrc: v(null), tDepth: post.tDepth, tGraf: v(null), uNF: post.uNF, uRes: v(new THREE.Vector2(1, 1)), uProj: post.uProj, uCbox: cu.uCbox, uPort: v(new THREE.Vector4()), uPortN: v(new THREE.Vector3(0, 0, 1)), uPortK: v(0), uPal: v(WORLDS[0].map(c => c.clone())), uCamP: v(new THREE.Vector3()), uSun: v(env.sunDir), uCamM: v(camera.matrixWorld), uCcar: cu.uCcar, uFront: v(0), uTick: v(0), uT: v(0), uCin: cu.uCin, uCcarZ: cu.uCcarZ, uNight: v(0), uGl: v(0), uSpd: v(0), uTun: v(0), uInv: v(0), uPat: v(new THREE.Vector4()), uPatD: v(new THREE.Vector2(0, 1)), uEch: v(new THREE.Vector4()), uPos: v(new THREE.Vector3()), uVp: v(new THREE.Vector2()), uRd: v(Array.from({ length: 40 }, () => new THREE.Vector4())), uRs: v(new Float32Array(40)), uDk: v(Array.from({ length: 8 }, () => new THREE.Vector4())) };
  const stunts = makeStunts(ctx, u.uDk);
  let mat = null, buf = null, state = 'off', front = 0, portS = -1, endS = -1, inT = 0, tw = 0, warm = 0, poseN = 0, beatN = 0, poseB = -1, keyB = -9, keyT = 0, airT = 0, slowT = 0, t = 0, held = -1, acc = 0, step12 = -1, carAcc = 0, world = 0, blend = 1, glT = 4, glK = 0, uiEl = null, wordS = 0, hold = false;
  const qy = new THREE.Quaternion(), qh = new THREE.Quaternion(), qi = new THREE.Quaternion(), E = new THREE.Euler(), Y = new THREE.Vector3(0, 1, 0), smp = {}, yaw = q => { E.setFromQuaternion(q, 'YXZ'); return E.y; }; let have = false;
  const prep = () => { if (!mat) { u.tGraf.value = murals(); mat = pass(FRAG, u); } };
  const skin = on => { uiEl ||= document.getElementById('bbr'); uiEl?.classList.toggle('popzone', on); };
  function setWorld(i, snap) { world = ((i % WORLDS.length) + WORLDS.length) % WORLDS.length; blend = snap ? 1 : 0; if (snap) WORLDS[world].forEach((c, k) => u.uPal.value[k].copy(c)); else glK = 1; }
  function plan(st) {
    portS = -1; zones = []; if (!st || (ctx.game.settings?.popZone === 'off' && !ctx.params.get('pop')) || (ctx.game.settings?.comic ?? 'std') === 'off') return;
    zones = planZones(st, ctx.world.track.tunnel); portS = zones[0].a;
    if (portS >= 0) { prep(); ctx.visual?.popPrep?.(); }
  }
  /** the next planned stretch; a car that was put down inside one gets its hole a little further on */
  function nextZone(s) { const d = way(); portS = -1; while (zones.length) { const z = zones[0]; if ((z.a - s) * d > -25) { portS = z.a; return; } if ((z.b - s) * d > 500) { portS = s + d * 160; return; } zones.shift(); } }
  /** a new drawing of the car: contours jump, the last two poses stay behind it as flat prints */
  function pose(car, fly) {
    poseN++; poseB = beatN; const k = Math.min(1, Math.abs(car.slipAngle || 0) * 1.6 + (fly ? .75 : 0) + Math.max(0, car.speed - 22) * .012), side = Math.abs(car.angVel.y) > .12 ? Math.sign(car.angVel.y) : poseN % 2 ? 1 : -1, a = .008 + .026 * k, lift = fly ? -.030 : .006 * (poseN % 3 - 1), r = 1 + .25 * Math.sin(poseN * 2.4);
    u.uEch.value.set(side * a * r, lift, side * a * 2.05, lift * 1.9 + .004 * Math.sin(poseN * 1.7)); u.uPos.value.z = .42 + .5 * k;
  }
  /** one uncoloured key drawing, at most every 3 s and never on the light setting */
  const key = () => { if (state !== 'in' || t - keyT < 3 || !/std|max/.test(ctx.game.settings?.comic ?? 'std')) return; keyT = t; keyB = beatN; };
  bus.on('land', e => { if (e.speed > 2.4) key(); }); bus.on('impact', e => { if (e.speed > 4) key(); });
  const way = () => { const st = ctx.game.stage; return st && st.to < st.from ? -1 : 1; };
  /** where the comic ends: 800 to 1300 m on, outside the tunnel and well before the finish */
  function exitFor(s) {
    const st = ctx.game.stage, dir = way(), T = ctx.world.track.tunnel, last = st && ctx.game.mode === 'race' ? st.to - dir * 260 : dir > 0 ? ctx.world.track.length - 120 : 120;
    if (ctx.game.mode === 'race' && zones.length && (zones[0].b - s) * dir > 200) return zones[0].b;
    let e = s + dir * (800 + Math.random() * 500); if ((last - e) * dir < 0) e = last;
    if (e > T[0] - 120 && e < T[1] + 120) e = (T[0] - 120 - s) * dir > 350 && dir > 0 ? T[0] - 120 : dir > 0 ? T[1] + 120 : T[0] - 120;
    return e;
  }
  /** open the hole at s; returns how far the car still has to go */
  function hang(s, car) {
    const left = (s - car.s) * way();
    if (left < 230 && left > -30) { ctx.world.sample(s, smp); u.uPort.value.set(smp.x, smp.y + 3.4, smp.z, 6.6); u.uPortN.value.set(smp.tx, 0, smp.tz).normalize(); u.uPortK.value = Math.min(1, Math.max(0, (230 - left) / 60)) ** .5; } else u.uPortK.value = 0;
    return left;
  }
  const api = {
    get on() { return state === 'in'; }, get state() { return state; }, get portal() { return portS; }, get exitS() { return endS; }, set exitS(s) { endS = s; }, u, plan, get zones() { return zones; },
    /** nitrous: a patch of drawn ground at p, radius r, along the direction (x, z) */
    patch(p, r, x, z) { if (r > 0) { prep(); if (state !== 'off') r = 0; else { u.uPat.value.set(p.x, p.y, p.z, r); u.uPatD.value.set(x, z).normalize(); glK = 0; } } if (!(r > 0)) u.uPat.value.w = 0; },
    /** compile ahead, during the countdown */
    warm() { prep(); stunts.warm(); warm = 2; if (!api.done) api.due = true; },
    due: false, done: false, extra: null, get material() { prep(); return mat; },
    /** dress rehearsal: one complete comic frame with a ramp, a board and a word is drawn and painted over at once, so that nothing has to be compiled when the car goes through the hole */
    rehearse(draw) {
      api.due = false; if (state !== 'off') return; api.done = true; const z = zones, p = portS, s = ctx.car.s, d = way(), dust = [];
      try {
        ctx.visual?.setPop?.(true); state = 'in'; front = 1e6; endS = s + d * 5000; turnS = s + d * 9000; portS = -1; setWorld(0, true); stunts.sample(s + d * 9, d); stunts.group.traverse(m => { m.frustumCulled = false; });
        ctx.scene.traverse(m => { if (/^fx-/.test(m.name) && !m.visible) { m.visible = true; dust.push(m); } }); draw(); api.extra?.();
      } finally {
        for (const m of dust) m.visible = false; ctx.visual?.setPop?.(false); stunts.clear(); u.uPos.value.set(0, 0, 0); state = 'off'; front = 0; endS = -1; zones = z; portS = p; u.uPortK.value = 0; u.uInv.value = 0; glK = 0; hold = have = false;
      }
    },
    stunts, key,
    /** put a portal at s (tests, or a scripted event) */
    place(s) { prep(); portS = s; state = 'off'; front = 0; },
    enter(snap) { prep(); ctx.visual?.setPop?.(true); state = 'in'; inT = 0; keyT = t; keyB = poseB = -9; airT = 0; u.uPos.value.set(0, 0, 0); u.uInv.value = 0; endS = exitFor(ctx.car.s); if (!/^off$/.test(ctx.params.get('stunts') || '')) stunts.raise(ctx.car.s, endS, way(), +(ctx.params.get('stunts') || .62)); front = snap ? 1e6 : 6; portS = -1; turnS = ctx.car.s + way() * (900 + Math.random() * 500); have = false; setWorld(Math.random() * 3 | 0, true); wordS = ctx.car.s + 120; skin(true); bus.emit('popzone', { on: true, snap: !!snap }); if (!snap) glK = 1; },
    /** through the second hole: the car, the display and the motion are real at once, the scenery follows outwards */
    exit() { if (state !== 'in') return; ctx.visual?.setPop?.(false); state = 'out'; front = 6; stunts.clear(); u.uPos.value.set(0, 0, 0); endS = portS = -1; zones.shift(); glK = 1; hold = have = false; u.uPortK.value = 0; u.uInv.value = 1; skin(false); bus.emit('popzone', { on: false, exit: true }); },
    leave() { u.uInv.value = 0; endS = -1; ctx.visual?.setPop?.(false); const was = state === 'in'; state = 'off'; stunts.clear(); u.uPos.value.set(0, 0, 0); if (was) bus.emit('popzone', { on: false }); front = 0; portS = -1; u.uPortK.value = 0; skin(false); hold = false; },
    world: setWorld,
    /** true when this frame shows the previous drawing again */
    get hold() { return hold; },
    /** called first in the frame; returns the time the picture has to catch up with, or 0 when it is held */
    beat(dt) { acc += dt; if (state !== 'in') { hold = false; const a = acc; acc = 0; return a; } t += dt; const f = Math.floor(t * 24); if (f === held && dt > 0) { hold = true; return 0; } held = f; hold = false; beatN++; u.uPos.value.x = beatN - poseB <= 1 ? 1 : 0; u.uPos.value.y = beatN - keyB <= 2 ? 1 : 0; const a = acc; acc = 0; return a; },
    /** the body, wheels and crew are posed on twos; only the place on the road follows the simulation */
    poseCar(vis, dt, car) {
      const nos = ctx.popWave && ctx.popWave.state !== 'off'; if (state !== 'in' && !nos || dt <= 0) { have = false; carAcc = 0; vis.update(dt, car, ctx); return; }
      const fly = state === 'in' && airT > .1; airT = car.airborne || car.wheels.every(w => !w.contact) ? airT + dt : 0; carAcc += dt; tw += dt * (fly ? 7 / 12 : 1); const f = Math.floor(tw * 12); const cock = /cockpit|bonnet|bumper/.test(ctx.mods.vehicle.cameraMode || '');
      if (f !== step12 || !have) { if (have && state === 'in') pose(car, fly); step12 = f; vis.update(carAcc, car, ctx); carAcc = 0; have = true; qy.setFromAxisAngle(Y, -yaw(car.quat)); qh.copy(qy).multiply(car.quat); }
      vis.root.position.copy(car.pos); if (cock) vis.root.quaternion.copy(car.quat); else vis.root.quaternion.setFromAxisAngle(Y, yaw(car.quat)).multiply(qh);
    },
    /** clock for wind, crowd, grass and weather */
    clock() { if (state === 'in') { const r = U.uTime.value; U.uTime.value = Math.floor(r * 12) / 12; U.uTime.real = r; } },
    unclock() { if (U.uTime.real !== undefined) { U.uTime.value = U.uTime.real; U.uTime.real = undefined; } },
    update(dt, car, mode) {
      const spd = car.speed; if (state === 'off') {
        if (portS < 0) { u.uPortK.value = 0; return; } const left = hang(portS, car); if (left > -30 && left < 1.2 + spd * .03) api.enter(false); else if (left <= -30) nextZone(car.s);
        return;
      }
      if (state === 'out') { front *= Math.exp(dt * 4.1); glK = Math.max(0, glK - dt * 4.2); if (front > 6e4) { front = 0; state = 'off'; u.uInv.value = 0; nextZone(car.s); } return; }
      if (mode === 'race' || mode === 'free') inT += dt; stunts.update(car.s);
      if ((car.s - turnS) * way() > 0 && (endS < 0 || (endS - car.s) * way() > 350)) { turnS = car.s + way() * (900 + Math.random() * 500); setWorld(world + 1); } // a long stretch changes its inks on the way
      if (endS >= 0 && front >= 1e6) { const left = hang(endS, car); u.uInv.value = u.uPortK.value > 0 ? 1 : 0; if (left < 1.2 + spd * .03 || !zones.length && inT > 100 || (car.s - endS) * way() > 40) { api.exit(); return; } } else
      u.uPortK.value = 0; if (front < 1e6) { front *= Math.exp(dt * 4.1); if (front > 6e4) front = 1e6; }
      if (blend < 1) { blend = Math.min(1, blend + dt * 2.5); if (blend > .4) WORLDS[world].forEach((c, k) => u.uPal.value[k].copy(c)); }
      if (mode === 'race' || mode === 'free') { glT -= dt; if (glT < 0) { glT = 3.5 + Math.random() * 6; glK = .55 + Math.random() * .4; } }
      glK = Math.max(0, glK - dt * 4.2);
    },
    /** the last pass of the post chain */
    get active() { return mat && (warm > 0 || u.uPat.value.w > 0 || state !== 'off' || u.uPortK.value > 0); },
    source(w, h) { if (!buf) buf = target(w, h, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); else if (buf.width !== w || buf.height !== h) buf.setSize(w, h); return buf; },
    run(r, w, h) {
      // centre line around the car, dense near and sparse far
      const s0 = ctx.car.s; for (let i = 0; i < 40; i++) { const k = i - 6, s = s0 + (k < 0 ? k * 7 : k * 6 + k * k * .55); ctx.world.sample(s, smp); u.uRd.value[i].set(smp.x, smp.y, smp.z, smp.hw); u.uRs.value[i] = s; }
      if (warm > 0) { warm--; if (state === 'off' && !(u.uPortK.value > 0)) u.uPortK.value = 0; } const tk = Math.floor((state !== 'off' ? t : ctx.time) * 12); u.tSrc.value = buf.texture; u.uRes.value.set(w, h); u.uCamP.value.setFromMatrixPosition(camera.matrixWorld); u.uFront.value = state === 'in' && u.uInv.value > .5 ? 0 : front; u.uTick.value = tk % 311; u.uT.value = tk / 12 % 600; u.uNight.value = Math.max(env.night, env.inTunnel * .5); u.uGl.value = glK; u.uSpd.value = Math.min(1, Math.max(0, (ctx.car.speed - 14) / 34)) * .85; u.uVp.value.set(cu.uCz.value.x, cu.uCz.value.y);
      draw(r, mat, null);
    },
    /** words sprayed on the road ahead */
    get wordS() { return wordS; }, set wordS(x) { wordS = x; },
  };
  return api;
}
