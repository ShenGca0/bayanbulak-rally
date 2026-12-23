// Real engine recordings -> src/assets/snd/rec.bin. Every 720-degree engine cycle of a pull or an overrun is marked, so the
// worklet can replay the recording locked to the simulated crankshaft. Input: work/dl/pcm/*.f32 (32 kHz mono).
import fs from 'fs';
const SR=32000,load=k=>new Float32Array(fs.readFileSync(`work/dl/pcm/${k}.f32`).buffer.slice(0));
// a: anchors [seconds, firing frequency Hz]; cyl: firings per cycle; ord: engine orders (multiples of the cycle frequency) that carry the note
const SEG=[
 {car:'quattro',kind:'on',src:'quattro',cyl:5,hp:70,ord:[5,10,15],a:[[4.38,133],[5,168],[6,183],[7.1,188],[8.3,200],[9.0,216],[9.4,233],[9.9,284],[10.25,308]]},
 {car:'impreza',kind:'on',src:'wrx',cyl:4,hp:40,ord:[2,3,4,5,6,8],a:[[105.15,114],[105.8,133],[106.2,184],[106.32,190]]},
 {car:'impreza',kind:'on',src:'wrx',cyl:4,hp:40,ord:[2,3,4,5,6,8],a:[[102.42,107],[103,144],[103.35,181]]},
 {car:'impreza',kind:'off',src:'wrx',cyl:4,hp:40,ord:[2,3,4,5,6,8],a:[[17.55,180],[18.5,128],[19.5,81],[19.9,66]]},
 {car:'delta',kind:'on',src:'delta',cyl:4,hp:75,ord:[4,8,12],a:[[8.45,100],[8.6,105],[9.3,152],[9.8,202],[9.9,204]]},
 {car:'delta',kind:'on',src:'delta',cyl:4,hp:75,ord:[4,8,12],a:[[12.75,148],[12.9,154],[13.6,204]]},
 {car:'delta',kind:'off',src:'delta',cyl:4,hp:75,ord:[2,4,8,12],a:[[5.85,109],[6.0,106],[6.4,97],[6.6,96]]},
 {car:'polo',kind:'on',src:'bov',cyl:4,hp:45,ord:[4,8,12,16],a:[[39.9,79],[40,80],[41.2,109.5],[41.62,125.5]]},
 {car:'polo',kind:'off',src:'s1',cyl:4,hp:45,ord:[4,8,12],a:[[11.95,119],[12.6,92],[13.3,66]]},
];
const interp=(a,t)=>{let i=0;while(i<a.length-2&&t>a[i+1][0])i++;const[p,q]=[a[i],a[i+1]];return p[1]+(q[1]-p[1])*(t-p[0])/(q[0]-p[0])};
const biq=(x,f,type)=>{const w=2*Math.PI*f/SR,al=Math.sin(w)/1.414,c=Math.cos(w),a0=1+al,b=type==='hp'?[(1+c)/2/a0,-(1+c)/a0,(1+c)/2/a0]:[(1-c)/2/a0,(1-c)/a0,(1-c)/2/a0],a1=-2*c/a0,a2=(1-al)/a0;let z1=0,z2=0;const y=new Float32Array(x.length);for(let i=0;i<x.length;i++){const v=b[0]*x[i]+z1;z1=b[1]*x[i]-a1*v+z2;z2=b[2]*x[i]-a2*v;y[i]=v}return y};
/** energy of a linear chirp of the given orders at time t: matched filter on +-win seconds */
function comb(x,o,fc,sl,ord,W){let s=0;for(const h of ord){let r=0,m=0,n=0;for(let i=-W;i<=W;i+=2){const u=i/SR,ph=2*Math.PI*h*(fc*u+.5*sl*u*u),w=.5+.5*Math.cos(Math.PI*i/W),v=(x[o+i]||0)*w;r+=v*Math.cos(ph);m+=v*Math.sin(ph);n+=w*Math.abs(x[o+i]||0)}s+=Math.hypot(r,m)/(n+1e-6)}return s}
const out=[];
for(const g of SEG){
 const raw=load(g.src),pad=.35,i0=(g.a[0][0]-pad)*SR|0,i1=(g.a.at(-1)[0]+pad)*SR|0;let x=biq(biq(raw.slice(i0,i1),g.hp,'hp'),g.hp,'hp');const T=t=>(t-i0/SR)*SR|0;
 // --- crank speed every 10 ms: best of +-7 % round the anchors, smoothed by dynamic programming
 const hop=.01,ts=[];for(let t=g.a[0][0];t<=g.a.at(-1)[0];t+=hop)ts.push(t);const K=57,rel=k=>1+(k-28)*.0025,sc=ts.map(t=>{const f=interp(g.a,t)/g.cyl,sl=(interp(g.a,t+.02)-interp(g.a,t-.02))/.04/g.cyl,W=Math.min(1800,1.6/f*SR)|0;return Array.from({length:K},(_,k)=>comb(x,T(t),f*rel(k),sl,g.ord,W))});
 const D=[sc[0].slice()],P=[];for(let i=1;i<ts.length;i++){const d=[],p=[];for(let k=0;k<K;k++){let b=-1e9,bi=0;for(let q=Math.max(0,k-3);q<=Math.min(K-1,k+3);q++){const v=D[i-1][q]-.03*(q-k)**2;if(v>b){b=v;bi=q}}d.push(b+sc[i][k]);p.push(bi)}D.push(d);P.push(p)}
 let k=D.at(-1).indexOf(Math.max(...D.at(-1)));const f=new Float64Array(ts.length);for(let i=ts.length-1;i>=0;i--){f[i]=interp(g.a,ts[i])/g.cyl*rel(k);if(i)k=P[i-1][k]}
 for(let r=0;r<3;r++)for(let i=1;i<f.length-1;i++)f[i]=(f[i-1]+2*f[i]+f[i+1])/4;
 const fAt=o=>{const u=((o+i0)/SR-ts[0])/hop,i=Math.max(0,Math.min(f.length-2,u|0)),q=Math.max(0,Math.min(1,u-i));return f[i]+(f[i+1]-f[i])*q};
 // --- cycle marks: predicted from speed, then nudged so that consecutive cycles line up best
 const y=biq(x,1400,'lp'),end=T(g.a.at(-1)[0]),m=[T(g.a[0][0])];const cyc=(p,L,n=160)=>{const o=new Float64Array(n);let mean=0;for(let i=0;i<n;i++){const s=p+i/n*L,a=s|0,q=s-a;o[i]=(y[a]||0)*(1-q)+(y[a+1]||0)*q;mean+=o[i]/n}let e=0;for(let i=0;i<n;i++){o[i]-=mean;e+=o[i]*o[i]}e=Math.sqrt(e)||1;for(let i=0;i<n;i++)o[i]/=e;return o};
 let ref=null,cor=[],drift=0;for(;;){const p=m.at(-1),L=SR/fAt(p),here=cyc(p,L);if(!ref)ref=here.slice();else for(let i=0;i<160;i++)ref[i]=.72*ref[i]+.28*here[i];const pn=p+L;if(pn>end)break;let b=-9,bo=0;for(let d=-.05;d<=.0501;d+=.004){const c=cyc(pn+d*L,SR/fAt(pn));let s=0;for(let i=0;i<160;i++)s+=c[i]*ref[i];s-=6*d*d;if(s>b){b=s;bo=d}}m.push(pn+bo*L);cor.push(b);drift+=Math.abs(bo)}
 // level: every cycle to the same loudness, slowly varying
 const rms=m.slice(0,-1).map((p,i)=>{let s=0,n=0;for(let q=p|0;q<m[i+1];q++){s+=x[q]**2;n++}return Math.sqrt(s/n)}),sm=rms.map((_,i)=>{let s=0,n=0;for(let d=-4;d<=4;d++)if(rms[i+d]){s+=rms[i+d];n++}return s/n});
 const a=(m[0]|0)-64,b=(m.at(-1)|0)+64,pcm=x.slice(a,b),mk=m.map(p=>p-a);let j=0;for(let i=0;i<pcm.length;i++){while(j<mk.length-2&&i>mk[j+1])j++;const u=Math.max(0,Math.min(1,(i-mk[j])/(mk[j+1]-mk[j]))),g0=sm[j],g1=sm[Math.min(sm.length-1,j+1)];pcm[i]=Math.tanh(pcm[i]/(g0+(g1-g0)*u)*.17*1.0)}
 const mean=cor.reduce((s,v)=>s+v,0)/cor.length;out.push({...g,pcm,mk});console.log(g.car.padEnd(8),g.kind.padEnd(3),(pcm.length/SR).toFixed(2)+'s',mk.length+' cycles','rpm',(f[0]*120|0)+'->'+(f.at(-1)*120|0),'similarity',mean.toFixed(2),'nudge',(drift/cor.length*100).toFixed(1)+'%');
}
// --- plain sounds: loops and hits
export const SOUNDS=[];
const cut=(src,t0,t1,{hp=0,rate=1,loop=0,fade=.004,peak=.8}={})=>{let x=load(src).slice(t0*SR|0,(t1+loop)*SR|0);if(hp)x=biq(x,hp,'hp');if(loop){const n=(t1-t0)*SR|0,c=loop*SR|0,y=x.slice(0,n);for(let i=0;i<c&&n+i<x.length;i++){const u=i/c;y[i]=x[i]*Math.sqrt(u)+x[n+i]*Math.sqrt(1-u)}x=y}else{const c=fade*SR|0,e=.06*SR|0;for(let i=0;i<c;i++)x[i]*=i/c;for(let i=0;i<e;i++)x[x.length-1-i]*=i/e}let pk=0;for(const v of x)pk=Math.max(pk,Math.abs(v));for(let i=0;i<x.length;i++)x[i]*=peak/pk;return x};
const CUTS=fs.existsSync('tools/engine_cuts.json')?JSON.parse(fs.readFileSync('tools/engine_cuts.json')):[];for(const c of CUTS){const pcm=cut(c.src,c.t0,c.t1,c);out.push({car:c.name,kind:'snd',pcm,mk:[]});console.log(c.name,(pcm.length/SR).toFixed(2)+'s')}
// --- IMA ADPCM, 4 bits a sample
const IDX=[-1,-1,-1,-1,2,4,6,8],ST=[7];while(ST.length<89)ST.push(Math.min(32767,Math.max(ST.at(-1)+1,Math.floor(ST.at(-1)*1.1+.5))));
function enc(x){const o=new Uint8Array((x.length+1)>>1);let p=0,ix=0;for(let i=0;i<x.length;i++){const s=Math.max(-32768,Math.min(32767,x[i]*32767|0)),st=ST[ix];let d=s-p,c=0;if(d<0){c=8;d=-d}let v=st>>3;if(d>=st){c|=4;d-=st;v+=st}if(d>=st>>1){c|=2;d-=st>>1;v+=st>>1}if(d>=st>>2){c|=1;v+=st>>2}p=Math.max(-32768,Math.min(32767,p+(c&8?-v:v)));ix=Math.max(0,Math.min(88,ix+IDX[c&7]));o[i>>1]|=i&1?c<<4:c}return o}
const head={sr:SR,items:[]},parts=[];let off=0;for(const g of out){const d=enc(g.pcm);head.items.push({car:g.car,kind:g.kind,n:g.pcm.length,off,mk:g.mk.map((p,i)=>+(i?p-g.mk[i-1]:p).toFixed(1))});parts.push(d);off+=d.length}
const h=Buffer.from(JSON.stringify(head)),L=Buffer.alloc(4);L.writeUInt32LE(h.length);fs.writeFileSync('src/assets/snd/rec.bin',Buffer.concat([L,h,...parts]));console.log('rec.bin',(fs.statSync('src/assets/snd/rec.bin').size/1024|0)+' KB');
