// node tools/build_data.mjs [folder] [out] [lat,lon of the middle]    <folder>/*.png + stage_raw.json -> <out>/{stage.json,height.bin,sat.jpg}
import fs from 'fs';import sharp from 'sharp';import zlib from 'zlib';
const DIR=process.argv[2]||'data',OUT=process.argv[3]||'src/data',MID=(process.argv[4]||'').split(',').map(Number);fs.mkdirSync(OUT,{recursive:true});
const g=JSON.parse(fs.readFileSync(DIR+'/geo.json')),raw=JSON.parse(fs.readFileSync(DIR+'/stage_raw.json'));
const N=1024,CELL=10,ELEV0=2500,LAT0=MID.length>1?MID[0]:42.482,CX=MID.length>1?Math.round(((MID[1]+180)/360*2**g.Z-g.x0)*256):843,CY=MID.length>1?Math.round(((1-Math.log(Math.tan(LAT0*Math.PI/180)+1/Math.cos(LAT0*Math.PI/180))/Math.PI)/2*2**g.Z-g.y0)*256):820,RES=40075016.7*Math.cos(LAT0*Math.PI/180)/(256*2**g.Z);
const {data,info}=await sharp(DIR+'/dem.png').removeAlpha().raw().toBuffer({resolveWithObject:true});const W=info.width,H=info.height;
let D=new Float32Array(W*H);for(let i=0;i<W*H;i++)D[i]=data[i*3]*256+data[i*3+1]+data[i*3+2]/256-32768;
// 5x5 binomial de-stair
const K=[1,4,6,4,1];for(const [sx,sy] of [[1,0],[0,1]]){const o=new Float32Array(W*H);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let v=0;for(let k=-2;k<=2;k++){const X=Math.max(0,Math.min(W-1,x+k*sx)),Y=Math.max(0,Math.min(H-1,y+k*sy));v+=D[Y*W+X]*K[k+2]}o[y*W+x]=v/16}D=o}
const sm=(px,py)=>{px=Math.max(0,Math.min(W-1.001,px));py=Math.max(0,Math.min(H-1.001,py));const x=px|0,y=py|0,u=px-x,v=py-y;return D[y*W+x]*(1-u)*(1-v)+D[y*W+x+1]*u*(1-v)+D[(y+1)*W+x]*(1-u)*v+D[(y+1)*W+x+1]*u*v};
const w2p=(x,z)=>[x/RES+CX,z/RES+CY];
const HT=new Uint16Array(N*N);let mn=1e9,mx=-1e9;for(let j=0;j<N;j++)for(let i=0;i<N;i++){const h=sm(...w2p((i-N/2)*CELL,(j-N/2)*CELL))-ELEV0;mn=Math.min(mn,h);mx=Math.max(mx,h);HT[j*N+i]=Math.round((h+1000)*8)}
// 2D delta (paeth-less: left+up-upleft) then split hi/lo planes
const lo=Buffer.alloc(N*N),hi=Buffer.alloc(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=i?HT[j*N+i-1]:0,b=j?HT[(j-1)*N+i]:0,c=i&&j?HT[(j-1)*N+i-1]:0;let d=HT[j*N+i]-(i&&j?a+b-c:i?a:b);d=((d<<1)^(d>>31))&0xffff;lo[j*N+i]=d&255;hi[j*N+i]=d>>8}
const bin=zlib.deflateRawSync(Buffer.concat([lo,hi]),{level:9});fs.writeFileSync(OUT+'/height.bin',bin);
// centreline: centripetal catmull-rom -> 2 m resample -> smooth
const P=raw.map(p=>({x:(p.px-CX)*RES,z:(p.py-CY)*RES,tun:p.tun}));const Q=[];
for(let i=0;i<P.length-1;i++){const p0=P[Math.max(0,i-1)],p1=P[i],p2=P[i+1],p3=P[Math.min(P.length-1,i+2)];const L=Math.hypot(p2.x-p1.x,p2.z-p1.z);if(L<.01)continue;const m=Math.max(1,Math.ceil(L));const dt=(a,b)=>Math.max(1e-3,Math.hypot(a.x-b.x,a.z-b.z)**.5);const t0=0,t1=dt(p0,p1),t2=t1+dt(p1,p2),t3=t2+dt(p2,p3);
 for(let k=0;k<m;k++){const t=t1+(t2-t1)*k/m;const r={};for(const c of ['x','z']){const A=(a,b,ta,tb)=>a*(tb-t)/(tb-ta)+b*(t-ta)/(tb-ta);const a1=i?A(p0[c],p1[c],t0,t1):p1[c],a2=A(p1[c],p2[c],t1,t2),a3=i<P.length-2?A(p2[c],p3[c],t2,t3):p2[c];const b1=A(a1,a2,t0,t2),b2=A(a2,a3,t1,t3);r[c]=A(b1,b2,t1,t2)}r.tun=(p1.tun||p2.tun)&&L>800;Q.push(r)}}
const resample=(q,ds)=>{const o=[q[0]];let acc=0;for(let i=1;i<q.length;i++){let a=q[i-1],b=q[i],l=Math.hypot(b.x-a.x,b.z-a.z);while(acc+l>=ds){const t=(ds-acc)/l;a={x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,tun:b.tun};o.push(a);l=Math.hypot(b.x-a.x,b.z-a.z);acc=0}acc+=l}return o};
const gauss=(arr,s)=>{const r=Math.ceil(s*3),w=[];for(let k=-r;k<=r;k++)w.push(Math.exp(-k*k/2/s/s));return arr.map((_,i)=>{let v=0,t=0;const rr=Math.min(r,i,arr.length-1-i);for(let k=-rr;k<=rr;k++){v+=arr[i+k]*w[k+r];t+=w[k+r]}return v/t})};
let S=resample(Q,2);const DS=2;
for(let it=0;it<2;it++){const xs=gauss(S.map(p=>p.x),2.6),zs=gauss(S.map(p=>p.z),2.6);S=resample(S.map((p,i)=>({x:xs[i],z:zs[i],tun:p.tun})),DS)}
const curv=()=>S.map((p,i)=>{const a=S[Math.max(0,i-3)],b=S[Math.min(S.length-1,i+3)];const h1=Math.atan2(p.z-a.z,p.x-a.x),h2=Math.atan2(b.z-p.z,b.x-p.x);let d=h2-h1;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return i<3||i>S.length-4?0:d/(3*DS)});
// relax curvature tighter than R=11 m
for(let it=0;it<400;it++){const k=curv();let any=0;const nx=S.map(p=>p.x),nz=S.map(p=>p.z);for(let i=3;i<S.length-3;i++){let m=0;for(let q=-2;q<=2;q++)m=Math.max(m,Math.abs(k[i+q]||0));if(m>1/11){any++;nx[i]=(S[i-2].x+S[i-1].x+S[i].x+S[i+1].x+S[i+2].x)/5;nz[i]=(S[i-2].z+S[i-1].z+S[i].z+S[i+1].z+S[i+2].z)/5}}if(!any)break;S.forEach((p,i)=>{p.x=nx[i];p.z=nz[i]});if(it%8==7)S=resample(S,DS)}
S=resample(S,DS);const k=curv();
let h=S.map(p=>sm(...w2p(p.x,p.z))-ELEV0);const n=S.length;
let ta=S.findIndex(p=>p.tun),tb=n-1-S.slice().reverse().findIndex(p=>p.tun);console.log('tunnel m',ta*DS,tb*DS);
const seg=(i,j)=>{const m=[];for(let q=i;q<=j;q++)m.push(h[q]);m.sort((a,b)=>a-b);return m[Math.floor(m.length*.35)]};
if(ta>=0){const ha=seg(ta-25,ta-5),hb=seg(tb+5,tb+25);for(let i=ta-5;i<=tb+5;i++){const t=(i-ta+5)/(tb-ta+10);h[i]=ha+(hb-ha)*t}}else ta=tb=n+9999; // no tunnel: far beyond the end
h=gauss(h,45);for(let it=0;it<3000;it++){let c=0;for(let i=1;i<n;i++){const d=h[i]-h[i-1],m=.092*DS;if(Math.abs(d)>m){const e=(Math.abs(d)-m)/2*Math.sign(d);h[i]-=e;h[i-1]+=e;c++}}if(!c)break}h=gauss(h,14);
let minR=1e9,hp=0,maxg=0,turn=0;for(let i=0;i<n;i++){minR=Math.min(minR,1/Math.max(1e-6,Math.abs(k[i])));turn+=Math.abs(k[i])*DS;if(i)maxg=Math.max(maxg,Math.abs(h[i]-h[i-1])/DS)}
let acc=0,sg=0;for(let i=0;i<n;i++){if(Math.abs(k[i])>1/45&&(sg===0||Math.sign(k[i])===sg)){sg=Math.sign(k[i]);acc+=Math.abs(k[i])*DS}else{if(acc>2.0)hp++;acc=0;sg=0}}
// proximity between non-adjacent pieces
let close=0,minSep=1e9,at=0;const grid=new Map();S.forEach((p,i)=>{const q=(p.x>>5)+','+(p.z>>5);(grid.get(q)||grid.set(q,[]).get(q)).push(i)});S.forEach((p,i)=>{for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const j of grid.get(((p.x>>5)+a)+','+((p.z>>5)+b))||[])if(j-i>40){const d=Math.hypot(S[j].x-p.x,S[j].z-p.z);if(d<minSep){minSep=d;at=i}if(d<18)close++}});
const dev=S.map((p,i)=>i>ta-10&&i<tb+10?0:Math.abs(h[i]-(sm(...w2p(p.x,p.z))-ELEV0)));
const r2=v=>Math.round(v*100)/100;
fs.writeFileSync(OUT+'/stage.json',JSON.stringify({ds:DS,n,elev0:ELEV0,cell:CELL,size:N,lat0:LAT0,res:RES,tunnel:[ta*DS,tb*DS],x:S.map(p=>r2(p.x)),z:S.map(p=>r2(p.z)),h:h.map(r2)}));
const lx=Math.round(CX-N/2*CELL/RES),ly=Math.round(CY-N/2*CELL/RES),lw=Math.round(N*CELL/RES);
await sharp(DIR+'/sat.png').extract({left:lx,top:ly,width:lw,height:lw}).resize(1024,1024).jpeg({quality:88}).toFile(OUT+'/sat.jpg');
console.log({len:(n-1)*DS,minR:minR.toFixed(1),hairpins:hp,turnDeg:(turn*57.3)|0,maxGrade:maxg.toFixed(3),minSep:minSep.toFixed(1),minSepAt:at*DS,close,elev:[mn+ELEV0,mx+ELEV0].map(v=>v|0),devMax:Math.max(...dev).toFixed(1),devMean:(dev.reduce((a,b)=>a+b)/n).toFixed(1),binKB:bin.length>>10,x:[Math.min(...S.map(p=>p.x))|0,Math.max(...S.map(p=>p.x))|0],z:[Math.min(...S.map(p=>p.z))|0,Math.max(...S.map(p=>p.z))|0]});
