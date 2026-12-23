// Surface layer texture arrays (albedo + packed normal/roughness/height) and a tileable noise map.
// Uses the baked PBR sets from src/assets/tex when present, otherwise generates tileable procedural ones.
import * as THREE from 'three';
import {rng,hash2} from '../core/noise.js';

export const LAYERS=['grass','dirt','rock','scree','snow','gravel','asphalt','concrete','turf'];
export const LAYER={grass:0,dirt:1,rock:2,scree:3,snow:4,gravel:5,asphalt:6,concrete:7};
export const LAYER_SIZE=[3,3,8,5,5,3,4,4,15];

const lin=v=>v<=10.31475?v/3294.6:Math.pow((v/255+.055)/1.055,2.4);
// periodic value noise / fbm, u,v in [0,1)
function pnoise(u,v,p,seed){const x=u*p,y=v*p,ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,a=ix%p,b=iy%p,c=(ix+1)%p,d=(iy+1)%p,sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);
  const h0=hash2(a,b,seed),h1=hash2(c,b,seed),h2=hash2(a,d,seed),h3=hash2(c,d,seed);return h0+(h1-h0)*sx+(h2-h0)*sy+(h0-h1-h2+h3)*sx*sy}
export function pfbm(u,v,p,oct,seed){let s=0,a=.5,t=0;for(let o=0;o<oct;o++){s+=a*pnoise(u,v,p<<o,seed+o*13);t+=a;a*=.5}return s/t}
// periodic cellular noise: returns [F1,F2,cellHash]
const W3=new Float32Array(3);
function worley(u,v,g,seed){const x=u*g,y=v*g,ix=Math.floor(x),iy=Math.floor(y);let f1=9,f2=9,id=0;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const cx=ix+i,cy=iy+j,wx=((cx%g)+g)%g,wy=((cy%g)+g)%g,px=cx+.15+.7*hash2(wx,wy,seed),py=cy+.15+.7*hash2(wx,wy,seed+7),d=Math.hypot(x-px,y-py);if(d<f1){f2=f1;f1=d;id=hash2(wx,wy,seed+19)}else if(d<f2)f2=d}
  W3[0]=f1;W3[1]=f2;W3[2]=id;return W3}
const mixc=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const sat=x=>x<0?0:x>1?1:x;

/** procedural fallback: returns {rgb Float32 sRGB 0..255, h Float32 0..1, rough Float32 0..1} at S² */
function generate(name,S){
  const n=S*S,rgb=new Float32Array(n*3),h=new Float32Array(n),rough=new Float32Array(n);
  const put=(p,c,hh,r)=>{rgb[p*3]=c[0];rgb[p*3+1]=c[1];rgb[p*3+2]=c[2];h[p]=sat(hh);rough[p]=r};
  if(name==='grass'){
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){const u=x/S,v=y/S,a=pfbm(u,v,8,4,3),b=pfbm(u,v,48,2,5);put(y*S+x,mixc(mixc([74,66,40],[96,88,46],a),[58,72,30],sat(b*2-.6)),.18+a*.25+b*.1,.93)}
    const R=rng(991);for(let k=0;k<S*S/62;k++){let x=R()*S,y=R()*S;const ang=-Math.PI/2+(R()-.5)*2.6,len=S*(.008+R()*.026),dx=Math.cos(ang),dy=Math.sin(ang),t=R(),col=t<.5?mixc([78,100,34],[124,132,52],R()):t<.8?mixc([128,118,56],[168,150,86],R()):mixc([52,68,24],[88,106,40],R()),top=.5+R()*.5;
      for(let l=0;l<len;l++){const q=l/len,px=((Math.round(x+dx*l)%S)+S)%S,py=((Math.round(y+dy*l)%S)+S)%S,p=py*S+px,hh=.3+q*top*.7;if(hh>h[p])put(p,mixc(col,[col[0]*1.25,col[1]*1.22,col[2]*1.15],q),hh,.9)}}
  }else if(name==='dirt'){
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){const u=x/S,v=y/S,a=pfbm(u,v,6,5,11),b=pfbm(u,v,64,3,12),w=worley(u,v,38,13),st=sat((.34-w[0])*9)*(w[2]>.55?1:0);
      let c=mixc([104,82,58],[146,120,88],a);c=mixc(c,[c[0]*.8,c[1]*.8,c[2]*.8],sat(1.3-b*2.4));if(st>0)c=mixc(c,mixc([132,120,104],[170,156,134],w[2]),st);put(y*S+x,c,.3+a*.25+b*.2+st*.3,.92)}
  }else if(name==='rock'){
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){const u=x/S,v=y/S,wu=u+(pfbm(u,v,7,3,21)-.5)*.14,wv=v+(pfbm(u,v,7,3,22)-.5)*.14,w=worley((wu+1)%1,(wv+1)%1,6,23),edge=w[1]-w[0],id=w[2],w2=worley((wu+1)%1,(wv*2+1)%1,13,27),e2=w2[1]-w2[0],a=pfbm(u,v,4,5,24),b=pfbm(u,v,40,3,25);
      const rid=1-Math.abs(pfbm(u,v,10,4,26)*2-1);let c=mixc([112,106,98],[158,149,134],a*.7+id*.3);c=mixc(c,[140,116,92],sat((pfbm(u,v,3,3,28)-.52)*5)*.6);const crack=sat(1-edge*16)*.8+sat(1-e2*14)*.35;c=mixc(c,[52,47,42],sat(crack));c=mixc(c,[c[0]*1.18,c[1]*1.18,c[2]*1.16],sat((b-.55)*4));
      put(y*S+x,c,.25+id*.22+w2[2]*.14+rid*.3+b*.14-crack*.35,.86)}
  }else if(name==='scree'||name==='gravel'){
    const scree=name==='scree',g=scree?22:44;
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){const u=x/S,v=y/S,wu=(u+(pfbm(u,v,24,2,31)-.5)*.03+1)%1,wv=(v+(pfbm(u,v,24,2,32)-.5)*.03+1)%1;
      const w=worley(wu,wv,g,33),f1=w[0],edge=w[1]-w[0],id=w[2],w2=worley(wu,wv,g*3,37),e2=w2[1]-w2[0],id2=w2[2],b=pfbm(u,v,96,2,35);
      const stone=sat(edge*5)*(id>(scree?.18:.34)?1:0);
      let fine=mixc(scree?[92,84,74]:[118,100,78],scree?[132,122,108]:[160,142,116],id2);fine=mixc(fine,[62,54,44],sat(1-e2*6)*.55);
      let c=fine;if(stone>0){let sc=mixc(scree?[104,98,90]:[128,116,100],scree?[176,166,150]:[188,172,148],(id*7.31)%1);if((id*13.7)%1<.18)sc=mixc(sc,[138,104,80],.6);sc=mixc(sc,[sc[0]*.7,sc[1]*.7,sc[2]*.7],sat(f1*1.5-.35));c=mixc(fine,sc,stone)}
      put(y*S+x,[c[0]+(b-.5)*30,c[1]+(b-.5)*29,c[2]+(b-.5)*27],.15+sat(e2*2)*.12+stone*(.3+(.75-f1)*.45)+b*.08,.9)}
  }else if(name==='snow'){
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){const u=x/S,v=y/S,a=pfbm(u,v,5,5,41),b=pfbm(u,v,128,2,42);put(y*S+x,[226+a*18,231+a*16,240+a*12],a*.75+b*.25,.6+b*.25)}
  }else if(name==='asphalt'){
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){const u=x/S,v=y/S,w=worley(u,v,170,51),a=pfbm(u,v,6,4,52),b=pfbm(u,v,256,1,53),stone=sat((w[1]-w[0])*4),g=68+w[2]*62+(b-.5)*40;let c=mixc([58,57,56],[g,g-1,g-3],stone);c=mixc(c,[c[0]*1.1,c[1]*1.1,c[2]*1.1],a-.5);put(y*S+x,c,.3+stone*.45+w[2]*.2,.82-stone*.06)}
  }else{ // concrete
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){const u=x/S,v=y/S,a=pfbm(u,v,5,5,61),b=pfbm(u,v,160,2,62),w=worley(u,v,90,63),pore=w[2]>.82?sat((.22-w[0])*9):0,g=142+a*44+(b-.5)*34-pore*60;put(y*S+x,[g,g-2,g-6],.5+a*.2+b*.2-pore*.5,.84)}
  }
  return{rgb,h,rough};
}

function loadImg(url){return new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>r(null);i.src=url})}
function arrayTex(data,size,depth,srgb,aniso){
  const t=new THREE.DataArrayTexture(data,size,size,depth);t.format=THREE.RGBAFormat;t.type=THREE.UnsignedByteType;t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=aniso;t.needsUpdate=true;return t;
}

/** builds the two layer arrays. Returns {alb,nr,mean:Vector3[] (linear), used:string[] names taken from assets} */
export async function buildLayers(ctx,size){
  const n=LAYERS.length,alb=new Uint8Array(size*size*4*n),nr=new Uint8Array(size*size*4*n),mean=[],used=[];
  const cv=document.createElement('canvas');cv.width=cv.height=size;const g=cv.getContext('2d',{willReadFrequently:true});
  const pix=img=>{g.clearRect(0,0,size,size);g.drawImage(img,0,0,size,size);return g.getImageData(0,0,size,size).data};
  const A=ctx.assets;
  const imgs=await Promise.all(LAYERS.map(nm=>Promise.all(['albedo','normal','orh'].map(k=>A.has(nm+'_'+k)?loadImg(A.url(nm+'_'+k)):null))));
  for(let l=0;l<n;l++){
    const off=l*size*size*4,[ia,inr,io]=imgs[l],name=LAYERS[l];
    let gen=null;
    if(!ia){gen=generate(name==='turf'?'grass':name,512)}
    if(ia){
      used.push(name);
      const a=pix(ia);for(let p=0;p<size*size*4;p+=4){alb[off+p]=a[p];alb[off+p+1]=a[p+1];alb[off+p+2]=a[p+2];alb[off+p+3]=255}
    }else{
      const S=512,f=size/S;for(let y=0;y<size;y++){const sy=(y/f)|0;for(let x=0;x<size;x++){const q=sy*S+((x/f)|0),p=off+(y*size+x)*4;alb[p]=gen.rgb[q*3];alb[p+1]=gen.rgb[q*3+1];alb[p+2]=gen.rgb[q*3+2];alb[p+3]=255}}
    }
    if(inr&&io){
      const nn=pix(inr).slice(),o=pix(io);
      for(let p=0;p<size*size*4;p+=4){nr[off+p]=nn[p];nr[off+p+1]=255-nn[p+1];nr[off+p+2]=o[p+1];nr[off+p+3]=o[p+2];
        const ao=.3+.7*o[p]/255;alb[off+p]*=ao;alb[off+p+1]*=ao;alb[off+p+2]*=ao}
    }else{
      if(!gen)gen=generate(name==='turf'?'grass':name,512);
      const S=512,f=size/S,h=gen.h,k={grass:2.2,dirt:2.6,rock:5,scree:4.5,snow:1.6,gravel:4,asphalt:2.2,concrete:1.5}[name];
      for(let y=0;y<size;y++){const sy=(y/f)|0;for(let x=0;x<size;x++){const sx=(x/f)|0,q=sy*S+sx,p=off+(y*size+x)*4;
        const dx=(h[sy*S+((sx+1)&511)]-h[sy*S+((sx+511)&511)])*k,dy=(h[((sy+1)&511)*S+sx]-h[((sy+511)&511)*S+sx])*k,il=1/Math.sqrt(dx*dx+dy*dy+1);
        nr[p]=(-dx*il*.5+.5)*255;nr[p+1]=(-dy*il*.5+.5)*255;nr[p+2]=gen.rough[q]*255;nr[p+3]=h[q]*255}}
    }
    let r=0,gr=0,b=0,c=0;for(let p=0;p<size*size*4;p+=4*97){r+=lin(alb[off+p]);gr+=lin(alb[off+p+1]);b+=lin(alb[off+p+2]);c++}
    mean.push(new THREE.Vector3(r/c,gr/c,b/c));
    await new Promise(res=>setTimeout(res,0));
  }
  const aniso=Math.min(ctx.quality==='low'?2:8,ctx.assets.maxAniso);
  return{alb:arrayTex(alb,size,n,true,aniso),nr:arrayTex(nr,size,n,false,aniso),mean,used};
}

/** 256² RGBA tileable fbm, four independent channels, each stretched to full range */
export function noiseTexture(){
  const S=256,d=new Uint8Array(S*S*4),f=new Float32Array(S*S);
  for(let c=0;c<4;c++){let mn=1,mx=0;for(let y=0;y<S;y++)for(let x=0;x<S;x++){const v=pfbm(x/S,y/S,c===3?8:4,c===3?6:5,101+c*31);f[y*S+x]=v;if(v<mn)mn=v;if(v>mx)mx=v}
    for(let p=0;p<S*S;p++)d[p*4+c]=(f[p]-mn)/(mx-mn)*255}
  const t=new THREE.DataTexture(d,S,S,THREE.RGBAFormat,THREE.UnsignedByteType);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
}
