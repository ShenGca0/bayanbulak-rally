// Baked world-space maps: de-lit satellite colour, far-field normal + ambient occlusion, and a GPU mountain-shadow mask.
import * as THREE from 'three';
import { MAP } from '../core/maps.js';

const loadImg=url=>new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=url});
const L2S=new Uint8Array(4097);for(let i=0;i<=4096;i++){const v=i/4096;L2S[i]=Math.round(255*(v<=.0031308?v*12.92:1.055*Math.pow(v,1/2.4)-.055))}
const S2L=new Float32Array(256);for(let i=0;i<256;i++){const v=i/255;S2L[i]=v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)}

/** satellite colour with its baked low-sun shading divided out (fitted: azimuth 155°, elevation 20°) */
export async function satTexture(world,aniso){
  const img=await loadImg(MAP.sat),N=1024,cv=document.createElement('canvas');cv.width=cv.height=N;const g=cv.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0,N,N);
  const d=g.getImageData(0,0,N,N).data,out=new Uint8Array(N*N*4),H=world.dem;
  const a=155*Math.PI/180,e=20*Math.PI/180,lx=Math.sin(a)*Math.cos(e),ly=Math.sin(e),lz=-Math.cos(a)*Math.cos(e);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const p=j*N+i,i0=i>1?i-2:i,i1=i<N-2?i+2:i,j0=j>1?j-2:j,j1=j<N-2?j+2:j;
    const nx=(H[j*N+i0]-H[j*N+i1])/40,nz=(H[j0*N+i]-H[j1*N+i])/40,il=1/Math.sqrt(nx*nx+nz*nz+1),ndl=Math.max(0,(nx*lx+ly+nz*lz)*il);
    let f=.208/(.0865+.354*ndl);f=f<.62?.62:f>1.85?1.85:f;f=1+(f-1)*.88;
    let r=S2L[d[p*4]]*f,gg=S2L[d[p*4+1]]*f,b=S2L[d[p*4+2]]*f;
    // tame glare-bright patches (thin snow/bare limestone) and lift deep cast shadows toward the local hue
    const l=r*.21+gg*.72+b*.07,k=l>.42?(.42+(l-.42)*.35)/l:l<.045?(.045-(.045-l)*.4)/Math.max(l,.004):1;r*=k;gg*=k;b*=k;
    out[p*4]=L2S[Math.min(4096,r*4096)|0];out[p*4+1]=L2S[Math.min(4096,gg*4096)|0];out[p*4+2]=L2S[Math.min(4096,b*4096)|0];out[p*4+3]=255;
  }
  const t=new THREE.DataTexture(out,N,N,THREE.RGBAFormat,THREE.UnsignedByteType);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.MirroredRepeatWrapping;
  t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=aniso;t.needsUpdate=true;return t;
}

/** RG = world normal xz, B = large-scale ambient occlusion, A = convexity (0.5 = flat) */
export function normalMap(world){
  const N=1024,H=world.dem,out=new Uint8Array(N*N*4);
  // summed-area table for box averages
  const S=new Float64Array((N+1)*(N+1));for(let j=0;j<N;j++){let row=0;for(let i=0;i<N;i++){row+=H[j*N+i];S[(j+1)*(N+1)+i+1]=S[j*(N+1)+i+1]+row}}
  const box=(i,j,r)=>{const a=i-r<0?0:i-r,b=i+r+1>N?N:i+r+1,c=j-r<0?0:j-r,d=j+r+1>N?N:j+r+1;return(S[d*(N+1)+b]-S[c*(N+1)+b]-S[d*(N+1)+a]+S[c*(N+1)+a])/((b-a)*(d-c))};
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const p=j*N+i,h=H[p],i0=i?i-1:i,i1=i<N-1?i+1:i,j0=j?j-1:j,j1=j<N-1?j+1:j;
    const nx=(H[j*N+i0]-H[j*N+i1])/20,nz=(H[j0*N+i]-H[j1*N+i])/20,il=1/Math.sqrt(nx*nx+nz*nz+1);
    const a3=box(i,j,4),a12=box(i,j,16),a40=box(i,j,44);
    let ao=1-Math.max(0,a3-h)/26-Math.max(0,a12-h)/150-Math.max(0,a40-h)/620;ao=ao<.42?.42:ao;
    out[p*4]=(nx*il*.5+.5)*255;out[p*4+1]=(nz*il*.5+.5)*255;out[p*4+2]=ao*255;out[p*4+3]=Math.max(0,Math.min(255,128+(h-a3)*14));
  }
  const t=new THREE.DataTexture(out,N,N,THREE.RGBAFormat,THREE.UnsignedByteType);t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
}

/** soft shadows cast by the mountains themselves (beyond what cascaded shadow maps cover), ray-marched on the GPU
 *  whenever the sun has moved. R = sun visibility, 1024² over the ±5120 m map. */
export class SunMask{
  constructor(renderer,world){
    this.renderer=renderer;
    const N=world.N,hf=new Float32Array(N*N);hf.set(world.dem);
    const ht=new THREE.DataTexture(hf,N,N,THREE.RedFormat,THREE.FloatType);ht.magFilter=ht.minFilter=THREE.LinearFilter;ht.needsUpdate=true;this.height=ht;
    this.rt=new THREE.WebGLRenderTarget(1024,1024,{depthBuffer:false,stencilBuffer:false,type:THREE.UnsignedByteType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false});
    this.mat=new THREE.ShaderMaterial({uniforms:{uH:{value:ht},uSun:{value:new THREE.Vector3(0,1,0)}},depthTest:false,depthWrite:false,fog:false,
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`uniform sampler2D uH;uniform vec3 uSun;
      void main(){
        vec2 uv0=gl_FragCoord.xy/1024.0;vec2 p=uv0*10240.0-5120.0;
        float hl=max(length(uSun.xz),1e-4);vec2 dir=uSun.xz/hl;float te=uSun.y/hl;
        float h0=texture(uH,uv0).r;float vis=1.0;float t=16.0;
        for(int i=0;i<64;i++){
          vec2 uv=(p+dir*t+5120.0)/10240.0;
          if(uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0)break;
          float ray=h0+3.0+t*te;
          vis=min(vis,clamp(0.62+(ray-textureLod(uH,uv,0.0).r)/(t*0.028+7.0),0.0,1.0));
          if(vis<=0.0||ray>2100.0)break;
          t+=9.0+t*0.048;
        }
        gl_FragColor=vec4(vis,vis,vis,1.0);
      }`});
    this.scene=new THREE.Scene();const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
    const m=new THREE.Mesh(g,this.mat);m.frustumCulled=false;this.scene.add(m);this.cam=new THREE.Camera();
    this.last=new THREE.Vector3(0,-9,0);this.band=4;this.pending=new THREE.Vector3();
  }
  get texture(){return this.rt.texture}
  _render(band,count){
    const r=this.renderer,prev=r.getRenderTarget(),h=1024/count;this.rt.scissorTest=count>1;this.rt.scissor.set(0,band*h,1024,h);
    r.setRenderTarget(this.rt);r.render(this.scene,this.cam);r.setRenderTarget(prev);this.rt.scissorTest=false;
  }
  update(sunDir){
    if(sunDir.y<=.005)return;
    const moved=this.last.angleTo(sunDir);
    if(this.band<4){this._render(this.band++,4);return}
    if(moved<.006)return;
    this.mat.uniforms.uSun.value.copy(sunDir);this.last.copy(sunDir);
    if(moved>.05){this._render(0,1)}else{this.band=0;this._render(this.band++,4)}
  }
}
