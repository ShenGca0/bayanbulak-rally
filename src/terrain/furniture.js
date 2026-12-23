// Guardrails, guard blocks, retaining walls, slope lattice, signs, km stones, delineators and mirrors,
// all registered in world.colliders. Signs and posts have finite mass and tumble when hit.
import * as THREE from 'three';
import {weatherize} from '../core/weatherMat.js';
import {U} from '../core/env.js';
import {bus} from '../core/bus.js';
import {TU,SUN_PARS,patchSun} from './glsl.js';
import {Geo,batch,Cells} from './geo.js';
import {signAtlas,CELLS,ATLAS,masonry,lattice} from './canvas.js';
import {smoothstep,SHOULDER_W,clamp} from './common.js';
import {buildSigns} from './layout.js';

const CHUNK=128; // samples (256 m) per static geometry

/** sun mask + world position for roadside materials; retro: emissive gain for headlight-facing colour */
export function roadsideMaterial(mat,{retro=0,key='rs',snowUp=.55}={}){
  mat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,{uCarPos:U.uCarPos,uCarFwd:TU.uCarFwd,uLights:TU.uLights,uNight:U.uNight});
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vFW;')
      .replace('#include <project_vertex>',`#include <project_vertex>
      {vec4 fw=vec4(transformed,1.0);
      #ifdef USE_BATCHING
      fw=batchingMatrix*fw;
      #endif
      vFW=(modelMatrix*fw).xyz;}`);
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vFW;uniform vec3 uCarPos,uCarFwd;uniform float uLights,uNight;\n'+SUN_PARS)
      .replace('#include <lights_physical_fragment>','terrSun(vFW);\n#include <lights_physical_fragment>');
    if(retro)sh.fragmentShader=sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      if(uLights>0.0&&uNight>0.02){vec3 to=vFW-uCarPos;float l=length(to.xz);float c=dot(to.xz/max(l,0.01),uCarFwd.xz);
      float r=smoothstep(0.88,0.975,c)*smoothstep(220.0,50.0,l)*smoothstep(3.0,10.0,l)*uNight*uLights;
      vec3 k=diffuseColor.rgb;${key==='steel'?'k*=step(k.g*1.5,k.r);':''}totalEmissiveRadiance+=k*r*${retro.toFixed(2)};}`);
    patchSun(sh);
  };
  mat.customProgramCacheKey=()=>key+retro;
  return weatherize(mat,{snowUp});
}

const WPROFILE=[[0,.47],[.06,.515],[.014,.57],[.014,.61],[.06,.665],[0,.71]];
const STEEL=[.62,.65,.68],STEEL_D=[.36,.38,.40],AMBER=[1,.42,.02],RED=[.55,.03,.02],WHITE=[.78,.78,.74];

export class Furniture{
  constructor(ctx,road,layout,heights,terrainMaterial){
    this.terrainMaterial=terrainMaterial;
    this.ctx=ctx;this.w=ctx.world;this.road=road;this.layout=layout;this.h=heights;this.group=new THREE.Group();this.group.name='roadside';
    this.colliders=[];this.breakables=[];this.counts={rail:0,block:0,wall:0,sign:0,post:0,lattice:0};
    this._rails();this._blocks();this._walls();this._lattice();this._signs();
    bus.on('prop',e=>this._onProp(e));
    bus.on('race',e=>{if(e&&(e.phase==='countdown'||e.phase==='menu'||e.phase==='free'))this.restore()});
  }
  _col(o){this.colliders.push(o);return o}
  /** world position at sample i, lateral offset d, height above the road edge */
  _pt(i,d,dy,o){const s=Math.min(this.w.track.length-.01,i*2);this.w.sample(s,o);const e=o.hw+SHOULDER_W;return[o.x+o.nx*d,this.w.roadY(o,clamp(d,-e,e))+dy,o.z+o.nz*d]}
  *_runs(arr,type){ // contiguous runs cut at chunk boundaries
    const n=this.w.track.n;let i=0;while(i<n){if(arr[i]!==type){i++;continue}let j=i;while(j<n&&arr[j]===type&&(j===i||j%CHUNK))j++;const first=i===0||arr[i-1]!==type,last=j>=n||arr[j]!==type;yield[i,last?j-1:j,first,last];i=j}
  }

  _rails(){
    const geos=[],w=this.w,o={};
    for(let si=0;si<2;si++){
      const side=si?-1:1;
      for(const[i0,i1,first,last]of this._runs(this.layout.barrier[si],1)){
        if(i1<=i0)continue;
        const G=new Geo(),secs=[],hw=i=>this.road.hw[i];
        // beam: ends ramp down to the ground over 4 m
        for(let i=i0;i<=i1;i++){
          const a=first?i-i0:9,b=last?i1-i:9,end=Math.min(a,b),drop=end===0?.5:end===1?.17:0;
          const d=side*(hw(i)+.93+(end===0?.22:end===1?.07:0)),p=this._pt(i,d,0,o);
          secs.push({p,nx:-o.nx*side,nz:-o.nz*side,drop,s:i*2});
        }
        for(let q=0;q<secs.length-1;q++){
          const A=secs[q],B=secs[q+1];
          for(let k=0;k<WPROFILE.length-1;k++){
            const[o0,h0]=WPROFILE[k],[o1,h1]=WPROFILE[k+1];
            const a0=[A.p[0]+A.nx*o0,A.p[1]+h0-A.drop,A.p[2]+A.nz*o0],a1=[A.p[0]+A.nx*o1,A.p[1]+h1-A.drop,A.p[2]+A.nz*o1],b0=[B.p[0]+B.nx*o0,B.p[1]+h0-B.drop,B.p[2]+B.nz*o0],b1=[B.p[0]+B.nx*o1,B.p[1]+h1-B.drop,B.p[2]+B.nz*o1];
            // front faces the road for either side of the carriageway
            if(side>0)G.quad(a0,b0,b1,a1,null,STEEL);else G.quad(b0,a0,a1,b1,null,STEEL);
          }
        }
        // posts, spacer blocks and reflectors
        for(let i=i0;i<=i1;i++){
          if((first&&i===i0)||(last&&i===i1))continue;
          const d=side*(hw(i)+1.04),p=this._pt(i,d,0,o),tx=o.tx,tz=o.tz,nx=-o.nx*side,nz=-o.nz*side,r=.038,t=.032,top=p[1]+.76,bot=p[1]-.45;
          const c=(a,b,y)=>[p[0]+tx*a+nx*b,y,p[2]+tz*a+nz*b];
          const F=[[c(r,t,bot),c(-r,t,bot),c(-r,t,top),c(r,t,top)],[c(-r,-t,bot),c(r,-t,bot),c(r,-t,top),c(-r,-t,top)],[c(-r,t,bot),c(-r,-t,bot),c(-r,-t,top),c(-r,t,top)],[c(r,-t,bot),c(r,t,bot),c(r,t,top),c(r,-t,top)],[c(-r,t,top),c(-r,-t,top),c(r,-t,top),c(r,t,top)]];
          for(const f of F){if(side>0)G.quad(f[0],f[1],f[2],f[3],null,STEEL_D);else G.quad(f[1],f[0],f[3],f[2],null,STEEL_D)}
          if(i%4===0){const y=p[1]+.79,k=.055;for(const s of[1,-1]){const q=[c(.005*s,-k*s,y-.035),c(.005*s,k*s,y-.035),c(.005*s,k*s,y+.04),c(.005*s,-k*s,y+.04)];G.quad(q[0],q[1],q[2],q[3],null,AMBER)}}
        }
        // rounded terminals
        for(const[idx,need]of[[0,first],[secs.length-1,last]])if(need){const S=secs[idx],y=S.p[1]+.1;G.box(S.p[0]+S.nx*.03,y,S.p[2]+S.nz*.03,.17,.3,.17,STEEL)}
        geos.push(G.build());
        for(let q=0;q<secs.length-1;q+=2){const A=secs[q],B=secs[Math.min(secs.length-1,q+2)],y=Math.min(A.p[1],B.p[1]);this._col(w.colliders.wall(A.p[0],A.p[2],B.p[0],B.p[2],y-1.2,Math.max(A.p[1],B.p[1])+.85,{type:'rail',t:.11}));this.counts.rail++}
      }
    }
    const mat=roadsideMaterial(new THREE.MeshStandardMaterial({vertexColors:true,metalness:.72,roughness:.4,side:THREE.DoubleSide}),{retro:2.2,key:'steel'});
    const m=batch(mat,geos,null,{name:'guardrail'});if(m)this.group.add(m);
  }

  _blocks(){
    const G=new Geo(),L=1.15,segs=5;
    // chamfered concrete block painted with red and white bands
    for(let k=0;k<segs;k++){
      const x0=-L/2+k*L/segs,x1=x0+L/segs,col=k%2?WHITE:RED,a=.19,b=.13,h=.5;
      G.quad([x0,-.3,a],[x1,-.3,a],[x1,h,b],[x0,h,b],null,col);G.quad([x1,-.3,-a],[x0,-.3,-a],[x0,h,-b],[x1,h,-b],null,col);G.quad([x0,h,b],[x1,h,b],[x1,h,-b],[x0,h,-b],null,col);
      if(k===0)G.quad([x0,-.3,-a],[x0,-.3,a],[x0,h,b],[x0,h,-b],null,col);if(k===segs-1)G.quad([x1,-.3,a],[x1,-.3,-a],[x1,h,-b],[x1,h,b],null,col);
    }
    const geo=G.build(),inst=[],w=this.w,o={},m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),one=new THREE.Vector3(1,1,1),P=new THREE.Vector3();
    for(let si=0;si<2;si++){
      const side=si?-1:1,arr=this.layout.barrier[si];let next=0;
      for(let s=0;s<w.track.length-1;s+=.5){
        const i=Math.min(w.track.n-1,Math.round(s/2));if(arr[i]!==2||s<next)continue;next=s+2.7;
        w.sample(s,o);const d=side*(o.hw+.98),y=w.roadY(o,d),x=o.x+o.nx*d,z=o.z+o.nz*d;
        e.set(-Math.atan(o.grade)*0,Math.atan2(-o.tz,o.tx),Math.atan(o.grade),'YZX');q.setFromEuler(e);m.compose(P.set(x,y,z),q,one);inst.push({g:0,m:m.clone()});
        this._col(w.colliders.wall(x-o.tx*.58,z-o.tz*.58,x+o.tx*.58,z+o.tz*.58,y-.8,y+.52,{type:'block',t:.18}));this.counts.block++;
      }
    }
    const mat=roadsideMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78}),{retro:.5,key:'block'});
    if(inst.length){this.blocks=new Cells(geo,mat,inst.map(i=>i.m),{name:'guardBlocks'});this.group.add(this.blocks.group)}
  }

  _walls(){
    const faces=[],caps=[],fills=[],w=this.w,o={};
    for(let si=0;si<2;si++){
      const side=si?-1:1;
      for(const[i0,i1]of this._runs(this.layout.wall[si],1)){
        if(i1<=i0)continue;
        const F=new Geo(),C=new Geo(),B=new Geo(),sec=[];
        for(let i=i0;i<=i1;i++){
          // wall stands at the toe of the cut; backfill runs from the coping back into the natural slope
          const H=Math.max(.8,this.layout.wallH[si][i]),e=this.road.hw[i]+SHOULDER_W,p=this._pt(i,side*(e+.38),0,o),yr=p[1],ox=o.nx*side,oz=o.nz*side,bat=H*.12,yt=yr+H;
          let gm=.38+bat+.4;while(gm<7){const d=side*(e+gm);if(w.heightAt(o.x+o.nx*d,o.z+o.nz*d)>=yt)break;gm+=.3}
          const d=side*(e+gm+1.1),bx=o.x+o.nx*d,bz=o.z+o.nz*d;
          sec.push({x:p[0],z:p[2],yb:yr-.55,yt,ox,oz,bat,s:i*2,gm:gm-.38,bx,bz,by:Math.min(w.heightAt(bx,bz)-.35,yt+.5),mx:o.x+o.nx*side*(e+gm),mz:o.z+o.nz*side*(e+gm)});
        }
        const at=(S,out,y)=>[S.x+S.ox*out,y,S.z+S.oz*out];
        const q=(G,a,b,c,d,uv)=>{if(side>0)G.quad(a,b,c,d,uv);else G.quad(b,a,d,c,uv?[uv[1],uv[0],uv[3],uv[2]]:null)};
        for(let k=0;k<sec.length-1;k++){
          const A=sec[k],Bn=sec[k+1],u0=A.s/3,u1=Bn.s/3;
          q(F,at(A,0,A.yb),at(Bn,0,Bn.yb),at(Bn,Bn.bat,Bn.yt),at(A,A.bat,A.yt),[[u0,0],[u1,0],[u1,(Bn.yt-Bn.yb)/3],[u0,(A.yt-A.yb)/3]]);
          const a0=at(A,A.bat-.07,A.yt-.04),b0=at(Bn,Bn.bat-.07,Bn.yt-.04),a1=at(A,A.bat-.07,A.yt+.14),b1=at(Bn,Bn.bat-.07,Bn.yt+.14),a2=at(A,A.bat+.4,A.yt+.14),b2=at(Bn,Bn.bat+.4,Bn.yt+.14),a3=at(A,A.bat+.4,A.yt-.02),b3=at(Bn,Bn.bat+.4,Bn.yt-.02);
          q(C,a0,b0,b1,a1,[[u0,0],[u1,0],[u1,.1],[u0,.1]]);q(C,a1,b1,b2,a2,[[u0,.1],[u1,.1],[u1,.3],[u0,.3]]);q(C,a2,b2,b3,a3,[[u0,.3],[u1,.3],[u1,.4],[u0,.4]]);
          const am=[A.mx,A.yt+.04,A.mz],bm=[Bn.mx,Bn.yt+.04,Bn.mz];
          q(B,a3,b3,bm,am,[[u0,0],[u1,0],[u1,.5],[u0,.5]]);q(B,am,bm,[Bn.bx,Bn.by,Bn.bz],[A.bx,A.by,A.bz],[[u0,.5],[u1,.5],[u1,1],[u0,1]]);
        }
        for(const[S,front]of[[sec[0],true],[sec[sec.length-1],false]]){
          const a=at(S,0,S.yb),b=at(S,.9,S.yb),c=at(S,S.bat+.5,S.yt+.14),d=at(S,S.bat-.07,S.yt+.14),uv=[[0,0],[.3,0],[.3,(S.yt-S.yb)/3],[0,(S.yt-S.yb)/3]];
          if((side>0)===front)F.quad(b,a,d,c,uv);else F.quad(a,b,c,d,uv);
          const e0=[S.mx,S.yt+.04,S.mz],e1=[S.bx,S.by,S.bz],f0=[S.mx,S.yb,S.mz];
          if((side>0)===front)B.quad(f0,b,c,e0);else B.quad(b,f0,e0,c);
        }
        faces.push(F.build(false));caps.push(C.build(false));fills.push(B.build(false));
        for(let k=0;k<sec.length-1;k+=2){const A=sec[k],Bn=sec[Math.min(sec.length-1,k+2)];this._col(w.colliders.wall(A.x,A.z,Bn.x,Bn.z,Math.min(A.yb,Bn.yb),Math.max(A.yt,Bn.yt)+.2,{type:'wall',t:.22}));this.counts.wall++}
      }
    }
    const tx=masonry();
    const stone=roadsideMaterial(new THREE.MeshStandardMaterial({map:tx.map,normalMap:tx.normalMap,roughness:.92,side:THREE.DoubleSide}),{key:'stone',snowUp:.6});this.stone=stone;
    const conc=roadsideMaterial(new THREE.MeshStandardMaterial({color:0x8f8b81,roughness:.86,side:THREE.DoubleSide,normalMap:tx.normalMap,normalScale:new THREE.Vector2(.25,.25)}),{key:'cope'});
    for(const[mat,g,name]of[[stone,faces,'retainingWall'],[conc,caps,'wallCoping']]){const m=batch(mat,g,null,{name});if(m)this.group.add(m)}
    // backfill uses the terrain material so it is indistinguishable from the slope it joins
    const geos=fills.map(g=>{const n=g.attributes.position.count,P=g.attributes.position.array,N=g.attributes.normal,mor=new Float32Array(n*4),dat=new Float32Array(n*2);
      for(let v=0;v<n;v++){let ny=N.getY(v);if(ny<0){N.setXYZ(v,-N.getX(v),-ny,-N.getZ(v))}mor[v*4]=P[v*3+1];mor[v*4+1]=N.getX(v);mor[v*4+2]=N.getZ(v);mor[v*4+3]=1e9;dat[v*2]=3}
      const out=new THREE.BufferGeometry();out.setAttribute('position',g.attributes.position);out.setAttribute('normal',N);out.setAttribute('aMorph',new THREE.BufferAttribute(mor,4));out.setAttribute('aData',new THREE.BufferAttribute(dat,2));out.setIndex(g.index);out.computeBoundingBox();out.computeBoundingSphere();return out});
    const tm=this.terrainMaterial.clone();tm.side=THREE.DoubleSide;tm.onBeforeCompile=this.terrainMaterial.onBeforeCompile;tm.customProgramCacheKey=()=>'terrain-v1-fill';
    const m=batch(tm,geos,null,{name:'wallBackfill',cast:false});if(m)this.group.add(m);
  }

  _lattice(){
    const geos=[],toes=[],w=this.w,o={},COLS=17;w.flat=this.layout.wall;
    // the ribs stand proud of the drawn ground: highest point of the terrain mesh around each vertex
    const top=(x,z)=>{let h=-1e9;for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)h=Math.max(h,this.h.raw(x+i*.45,z+j*.45));return Math.min(h,this.h.raw(x,z)+.55)+.12};
    for(let si=0;si<2;si++){
      const side=si?-1:1;
      for(const[i0,i1]of this._runs(this.layout.wall[si],2)){
        if(i1<=i0+1)continue;
        const G=new Geo(),rows=i1-i0+1,P=[];
        const TOE=1.22,wide=[],T=new Geo();let lastC=null;
        for(let r=0;r<rows;r++){ // how far out the slope must run to reach the target height
          const i=i0+r;w.sample(Math.min(w.track.length-.01,i*2),o);const e=o.hw+SHOULDER_W,yr=w.roadY(o,side*e),Htop=this.layout.wallH[si][i];
          let g=2;while(g<9){const d=side*(e+g);if(w.heightAt(o.x+o.nx*d,o.z+o.nz*d)-yr>=Htop)break;g+=.2}wide.push(g);
        }
        for(let r=0;r<rows;r++){ // an even crest line that steps down to the toe at both ends
          const i=i0+r;w.sample(Math.min(w.track.length-.01,i*2),o);const e=o.hw+SHOULDER_W;let gm=0,n=0;for(let k=-5;k<=5;k++){const q=wide[r+k];if(q!==undefined){const t=6-Math.abs(k);gm+=q*t;n+=t}}
          const end=Math.min(r,rows-1-r),gmax=TOE+.5+(gm/n-TOE-.5)*smoothstep(0,7,end);
          { // mortared toe wall behind the drain
            const yr=w.roadY(o,side*e),at=(g,y)=>{const d=side*(e+g);return[o.x+o.nx*d,y,o.z+o.nz*d]},f=at(TOE,0),yt=Math.max(yr+.35,top(f[0],f[2])+.06),u=(i-i0)*2/3,h=(yt-yr+.4)/3,
              pts=[[at(.82,yr-.4),0],[at(.92,yt),h],[at(.86,yt),h],[at(.86,yt+.12),h+.04],[at(TOE+.25,yt+.12),h+.2]],nn=[[-side,.05],[-side,.05],[-side,0],[0,1],[0,1]],b=pts.map(([q,v],k)=>T.v(...q,o.nx*nn[k][0]*(nn[k][1]===1?0:1),nn[k][1],o.nz*nn[k][0]*(nn[k][1]===1?0:1),u,v));
            const cx=at(.60,0);if(r%2===0||r===rows-1){if(lastC)this._col(w.colliders.wall(lastC[0],lastC[2],cx[0],cx[2],Math.min(yr,lastC[1])-.5,Math.max(yt,lastC[3])+.3,{type:'wall',t:.22}));lastC=[cx[0],yr,cx[2],yt]}
            if(r)for(let k=0;k<pts.length-1;k++){const a=b[k]-pts.length,d=b[k];if(side>0){T.tri(a,d,a+1);T.tri(a+1,d,d+1)}else{T.tri(a,a+1,d);T.tri(a+1,d+1,d)}}}
          let len=0,px,py,pz;
          for(let c=0;c<COLS;c++){const g=TOE+(gmax-TOE)*c/(COLS-1),d=side*(e+g),x=o.x+o.nx*d,z=o.z+o.nz*d,y=top(x,z);if(c)len+=Math.hypot(x-px,y-py,z-pz);px=x;py=y;pz=z;P.push([x,y,z,(i-i0)*2/4.4,len/4])}
        }
        for(let it=0;it<3;it++){const Y=P.map(q=>q[1]);for(let r=0;r<rows;r++)for(let c=0;c<COLS;c++){const k=r*COLS+c,q=P[k],ra=Math.max(0,r-1)*COLS+c,rb=Math.min(rows-1,r+1)*COLS+c,ca=r*COLS+Math.max(0,c-1),cb=r*COLS+Math.min(COLS-1,c+1);q[1]=Math.max(Y[k]*.4+(Y[ra]+Y[rb]+Y[ca]+Y[cb])*.15,this.h.raw(q[0],q[2])+.05)}} // cast ribs run in smooth lines over the rough cut
        for(const[r0,sg]of[[0,1],[rows-1,-1]]){const n5=5,b0=r0?T.count-n5:0,q=[];if(T.count>=n5)for(let k=0;k<n5;k++)q.push(b0+k);if(q.length){T.tri(q[0],q[1],q[4]);T.tri(q[0],q[4],q[1])}}
        for(let r=0;r<rows;r++)for(let c=0;c<COLS;c++){
          const k=r*COLS+c,p=P[k],a=P[Math.max(0,r-1)*COLS+c],b=P[Math.min(rows-1,r+1)*COLS+c],d0=P[r*COLS+Math.max(0,c-1)],d1=P[r*COLS+Math.min(COLS-1,c+1)];
          let nx=(b[1]-a[1])*(d1[2]-d0[2])-(b[2]-a[2])*(d1[1]-d0[1]),ny=(b[2]-a[2])*(d1[0]-d0[0])-(b[0]-a[0])*(d1[2]-d0[2]),nz=(b[0]-a[0])*(d1[1]-d0[1])-(b[1]-a[1])*(d1[0]-d0[0]);
          if(ny<0){nx=-nx;ny=-ny;nz=-nz}const l=Math.hypot(nx,ny,nz)||1;G.v(p[0],p[1],p[2],nx/l,ny/l,nz/l,p[3],p[4]);
        }
        for(let r=0;r<rows-1;r++)for(let c=0;c<COLS-1;c++){const a=r*COLS+c,b=a+COLS;if(side>0){G.tri(a,b,a+1);G.tri(a+1,b,b+1)}else{G.tri(a,a+1,b);G.tri(a+1,b+1,b)}}
        // solid concrete beams close the frame along the toe and the crest
        for(const[c0,c1]of[[0,1],[COLS-2,COLS-1]]){let prev=-1;for(let r=0;r<rows;r++){const A=P[r*COLS+c0],Q=P[r*COLS+c1],L=Math.hypot(Q[0]-A[0],Q[1]-A[1],Q[2]-A[2])||1,t0=c0?1-.42/L:0,t1=c0?1:.42/L,at=(t,lift)=>[A[0]+(Q[0]-A[0])*t,A[1]+(Q[1]-A[1])*t+lift,A[2]+(Q[2]-A[2])*t],q=[at(t0,c0?-.25:-.5),at(t0,.07),at(t1,.07),at(t1,c0?-1.1:-.25)],b=G.v(...q[0],0,.5,0,0,r*.45);for(let k=1;k<4;k++)G.v(...q[k],0,1,0,.004*k,r*.45);if(prev>=0)for(let k=0;k<3;k++){const a=prev+k,d=b+k;if(side>0){G.tri(a,d,a+1);G.tri(a+1,d,d+1)}else{G.tri(a,a+1,d);G.tri(a+1,d+1,d)}}prev=b}}
        for(const[r0,r1]of[[0,1],[rows-1,rows-2]]){let prev=-1;for(let c=0;c<COLS;c++){const A=P[r0*COLS+c],Q=P[r1*COLS+c],L=Math.hypot(Q[0]-A[0],Q[1]-A[1],Q[2]-A[2])||1,t=.42/L,q=[[A[0],A[1]-1.1,A[2]],[A[0],A[1]+.07,A[2]],[A[0]+(Q[0]-A[0])*t,A[1]+(Q[1]-A[1])*t+.07,A[2]+(Q[2]-A[2])*t]],b=G.v(...q[0],0,.5,0,0,c*.2);for(let k=1;k<3;k++)G.v(...q[k],0,1,0,.004*k,c*.2);if(prev>=0)for(let k=0;k<2;k++){const a=prev+k,d=b+k;G.tri(a,a+1,d);G.tri(a+1,d+1,d)}prev=b}}
        geos.push(G.build(false));toes.push(T.build(false));this.counts.lattice++;
      }
    }
    const mat=roadsideMaterial(new THREE.MeshStandardMaterial({map:lattice(),alphaTest:.5,roughness:.9,side:THREE.DoubleSide}),{key:'lattice'});
    const m=batch(mat,geos,null,{name:'slopeLattice',cast:false});if(m)this.group.add(m);
    if(toes.length){const t=this.stone,k=batch(t,toes,null,{name:'toeWall',cast:false});if(k)this.group.add(k)}
  }

  _signGeo(type){
    const G=new Geo(),uvOf=n=>{const[x,y,w,h]=CELLS[n];return{x,y,w,h}},grey=[(304)/ATLAS,1-816/ATLAS],
      UV=(n,u0=0,v0=0,u1=1,v1=1)=>{const c=uvOf(n),a=(c.x+c.w*u0+.5)/ATLAS,b=(c.x+c.w*u1-.5)/ATLAS,t=1-(c.y+c.h*v0+.5)/ATLAS,d=1-(c.y+c.h*v1-.5)/ATLAS;return[[a,d],[b,d],[b,t],[a,t]]},
      pt=n=>{const c=uvOf(n);return[(c.x+c.w/2)/ATLAS,1-(c.y+c.h/2)/ATLAS]},
      post=(x,h,r=.045)=>G.box(x,(h-.4)/2,-.05,r*2,h+.4,r*2,null,grey),
      panel=(name,cx,cy,w,h,both=false,v0=0,v1=1)=>{const x0=cx-w/2,x1=cx+w/2,y0=cy-h/2,y1=cy+h/2,uv=UV(name,0,v0,1,v1);
        G.quad([x0,y0,.012],[x1,y0,.012],[x1,y1,.012],[x0,y1,.012],uv);
        if(both)G.quad([x1,y0,-.012],[x0,y0,-.012],[x0,y1,-.012],[x1,y1,-.012],[uv[1],uv[0],uv[3],uv[2]]);else{G.quad([x1,y0,-.012],[x0,y0,-.012],[x0,y1,-.012],[x1,y1,-.012],[grey,grey,grey,grey]);if(w>.8){const dk=pt('dark');for(const yy of h>1.2?[.18,.5,.82]:[.28,.72]){G.box(cx,y0+h*yy,-.04,w*.94,.07,.055,null,grey);G.box(cx,y0+h*yy-.043,-.02,w*.94,.018,.02,null,dk)}for(const s of[-1,1])G.box(cx+s*(w/2-.034),cy,-.018,.014,h-.06,.016,null,dk);for(const s of[-1,1]){G.box(cx+s*(w/2-.012),cy,-.02,.024,h,.05,null,grey);G.box(cx,cy+s*(h/2-.012),-.02,w,.024,.05,null,grey)}}}};
    let mass=16,radius=.08,height=2;
    if(type==='chevL'||type==='chevR'){post(0,1.5);panel(type,0,1.35,.62,.82,true);height=1.8}
    else if(type==='bendL'||type==='bendR'||type==='descent'||type==='rocks'||type==='slow'){
      post(0,1.75);
      // triangular head cut to shape, plate below
      const c=uvOf(type),U=(px,py)=>[(c.x+px)/ATLAS,1-(c.y+py)/ATLAS],w=1.0,h=.875,y0=1.62,k=G.count;
      G.v(-w/2,y0,.012,0,0,1,...U(4,220));G.v(w/2,y0,.012,0,0,1,...U(252,220));G.v(0,y0+h,.012,0,0,1,...U(128,4));G.tri(k,k+1,k+2);
      G.v(w/2,y0,-.012,0,0,-1,...grey);G.v(-w/2,y0,-.012,0,0,-1,...grey);G.v(0,y0+h,-.012,0,0,-1,...grey);G.tri(k+3,k+4,k+5);
      panel(type,0,1.33,.94,.5,false,240/384,376/384);height=2.5}
    else if(type==='limit'){post(0,1.8);const c=uvOf(type),k=G.count,N=20,r=.45,cy=2.05;G.v(0,cy,.012,0,0,1,(c.x+128)/ATLAS,1-(c.y+128)/ATLAS);
      for(let i=0;i<=N;i++){const a=i/N*Math.PI*2;G.v(Math.cos(a)*r,cy+Math.sin(a)*r,.012,0,0,1,(c.x+128+Math.cos(a)*122)/ATLAS,1-(c.y+128-Math.sin(a)*122)/ATLAS)}for(let i=0;i<N;i++)G.tri(k,k+1+i,k+2+i);
      const k2=G.count;G.v(0,cy,-.012,0,0,-1,...grey);for(let i=0;i<=N;i++){const a=i/N*Math.PI*2;G.v(Math.cos(a)*r,cy+Math.sin(a)*r,-.012,0,0,-1,...grey)}for(let i=0;i<N;i++)G.tri(k2,k2+2+i,k2+1+i);
      panel(type,0,1.34,.9,.46,false,240/384,376/384);height=2.5}
    else if(type==='lights'){post(0,1.6);panel(type,0,1.85,.95,.95);height=2.35;mass=18}
    else if(type==='tunnel'||type==='pass'||type==='guide'||type==='guideN'){post(-.95,2.4,.065);post(.95,2.4,.065);panel(type,0,2.35,2.6,1.95);mass=90;radius=.1;height=3.4}
    else if(type.startsWith('km')){const grayW=pt('white'),red=pt('red');G.box(0,.2,0,.38,.8,.17,null,grayW);G.box(0,.64,0,.4,.1,.19,null,red);const uv=UV(type);G.quad([-.18,.04,.087],[.18,.04,.087],[.18,.58,.087],[-.18,.58,.087],uv);G.quad([.18,.04,-.087],[-.18,.04,-.087],[-.18,.58,-.087],[.18,.58,-.087],uv);mass=Infinity;radius=.18;height=.7}
    else if(type.startsWith('hm')){const grayW=pt('white');G.box(0,.12,0,.16,.6,.12,null,grayW);const uv=UV(type);G.quad([-.075,.14,.062],[.075,.14,.062],[.075,.4,.062],[-.075,.4,.062],uv);mass=8;radius=.09;height=.45}
    else if(type==='post'){const white=pt('white'),red=pt('red'),dark=pt('dark');G.box(0,.2,0,.11,.95,.09,null,white);G.box(0,.6,0,.115,.17,.095,null,dark);G.box(0,.6,.049,.07,.11,.004,null,red);G.box(0,.6,-.049,.07,.11,.004,null,white);mass=4;radius=.06;height=.75}
    return{geo:G.build(false),mass,radius,height};
  }

  _signs(){
    const w=this.w,o={},list=buildSigns(w,this.layout),types=[],geos=[],info=[],inst=[];
    const m=new THREE.Matrix4(),q=new THREE.Quaternion(),P=new THREE.Vector3(),one=new THREE.Vector3(1,1,1),Y=new THREE.Vector3(0,1,0);
    const mirrors=[];
    for(const it of list){
      w.sample(it.s,o);const d=it.d,e=o.hw+SHOULDER_W;let x=o.x+o.nx*d,z=o.z+o.nz*d,y=Math.abs(d)<=e?w.roadY(o,d):w.heightAt(x,z);
      // never stand on another leg of the road
      const near=w.nearest(x,z,{});if(near&&Math.abs(near.s-it.s)>40&&Math.abs(near.d)<near.hw+1)continue;
      let nx,nz;
      if(it.face==='road'){const sg=d>0?-1:1;nx=o.nx*sg-o.tx*.28;nz=o.nz*sg-o.tz*.28}
      else if(it.face==='km'||it.face===1){nx=-o.tx;nz=-o.tz}else{nx=o.tx;nz=o.tz}
      const yaw=Math.atan2(nx,nz);
      if(it.type==='mirror'){mirrors.push({x,y,z,yaw});continue}
      let g=types.indexOf(it.type);if(g<0){g=types.length;types.push(it.type);const sg=this._signGeo(it.type);geos.push(sg.geo);info.push(sg)}
      q.setFromAxisAngle(Y,yaw);m.compose(P.set(x,y,z),q,one);
      const rec={g,m:m.clone()};inst.push(rec);
      const I=info[g],wide=it.type==='tunnel'||it.type==='pass'||it.type==='guide'||it.type==='guideN',offs=wide?[-.95,.95]:[0];
      for(const off of offs){
        const cx=x+Math.cos(yaw)*off,cz=z-Math.sin(yaw)*off;
        const col=this._col(w.colliders.circle(cx,cz,I.radius,y-.6,y+I.height,{type:I.mass===Infinity?'block':'sign',mass:I.mass}));
        if(I.mass!==Infinity){this.breakables.push({rec,col,x:cx,y,z:cz,h:I.height,state:0,px:x,py:y,pz:z,q0:q.clone(),q:q.clone(),p:new THREE.Vector3(x,y,z),v:new THREE.Vector3(),axis:new THREE.Vector3(1,0,0),spin:0});this.counts[it.type==='post'?'post':'sign']++}
      }
    }
    const atlas=signAtlas();
    const mat=roadsideMaterial(new THREE.MeshStandardMaterial({map:atlas,roughness:.55,metalness:.08}),{retro:1.25,key:'sign',snowUp:.75});
    this.signMesh=batch(mat,geos,inst,{name:'signs'});if(this.signMesh)this.group.add(this.signMesh);
    this._mirrors(mirrors);this.signCount=inst.length;this.signRecs=inst;
  }

  _mirrors(list){
    if(!list.length)return;
    const post=new THREE.CylinderGeometry(.05,.06,2.4,8);post.translate(0,1.0,-.06);
    const hood=new THREE.TorusGeometry(.47,.055,8,28);hood.translate(0,2.3,0);
    const cap=new THREE.SphereGeometry(.85,24,10,0,Math.PI*2,0,.56);cap.rotateX(Math.PI/2);cap.translate(0,2.3,-.72);
    const make=(geo,mat)=>{const m=new THREE.InstancedMesh(geo,mat,list.length);const M=new THREE.Matrix4(),q=new THREE.Quaternion(),Y=new THREE.Vector3(0,1,0),one=new THREE.Vector3(1,1,1),P=new THREE.Vector3();
      list.forEach((it,i)=>{M.compose(P.set(it.x,it.y,it.z),q.setFromAxisAngle(Y,it.yaw),one);m.setMatrixAt(i,M)});m.castShadow=true;m.computeBoundingSphere();this.group.add(m)};
    const std=o=>weatherize(new THREE.MeshStandardMaterial(o));
    make(post,std({color:0xb9bcc0,metalness:.5,roughness:.5}));make(hood,std({color:0xe8631a,roughness:.55}));make(cap,std({color:0xdfe4ea,metalness:1,roughness:.03}));
    for(const it of list)this._col(this.w.colliders.circle(it.x,it.z,.12,it.y-.5,it.y+2.8,{type:'sign',mass:45}));
  }

  _onProp(e){
    if(!e||!e.pos)return;let best=null,bd=6.25;
    for(const b of this.breakables){if(b.state)continue;const d=(b.x-e.pos.x)**2+(b.z-e.pos.z)**2;if(d<bd){bd=d;best=b}}
    if(best)this._break(best,e.vel);
  }
  _break(b,vel){
    b.state=1;b.col.dead=true;
    for(const o of this.breakables)if(o!==b&&o.rec===b.rec){o.state=3;o.col.dead=true}
    const sp=vel?Math.hypot(vel.x,vel.z):8,vx=vel?vel.x:b.q.x,vz=vel?vel.z:1;
    b.v.set(vx*.65,2.2+Math.min(4,sp*.12),vz*.65);const l=Math.hypot(vx,vz)||1;b.axis.set(vz/l,0,-vx/l);b.spin=4+Math.min(9,sp*.35);b.p.set(b.px,b.py,b.pz);
  }
  restore(){
    for(const b of this.breakables){if(!b.state&&!b.col.dead)continue;b.state=0;b.col.dead=false;b.q.copy(b.q0);b.p.set(b.px,b.py,b.pz);this.signMesh.setMatrixAt(b.rec.id,b.rec.m)}
  }
  update(dt){
    const cam=this.ctx.camera.position;if(this.signMesh&&((this._sx??=1e9)-cam.x)**2+((this._sz??=1e9)-cam.z)**2>400){this._sx=cam.x;this._sz=cam.z;for(const r of this.signRecs){const e=r.m.elements,on=(e[12]-cam.x)**2+(e[14]-cam.z)**2<422500;if(on!==r.on){r.on=on;this.signMesh.setVisibleAt(r.id,on)}}}
    const car=this.ctx.car;this.blocks?.update(this.ctx.camera.position);
    for(let i=0;i<this.breakables.length;i++){
      const b=this.breakables[i];
      if(b.state===0){if(b.col.dead&&car)this._break(b,car.vel);continue}
      if(b.state!==1||dt<=0)continue;
      b.v.y-=9.81*dt;b.p.addScaledVector(b.v,dt);
      _q.setFromAxisAngle(b.axis,b.spin*dt);b.q.premultiply(_q);
      const gy=this.w.heightAt(b.p.x,b.p.z),r=this.w.nearest(b.p.x,b.p.z,_n),ground=r&&Math.abs(r.d)<r.hw+SHOULDER_W?this.w.roadY(r):gy;
      if(b.p.y<ground+.08){
        b.p.y=ground+.08;
        if(Math.abs(b.v.y)<1.6&&Math.hypot(b.v.x,b.v.z)<1.5){b.state=2;_q.setFromAxisAngle(b.axis,Math.PI/2);b.q.copy(_q).multiply(b.q0)}
        else{b.v.y=Math.abs(b.v.y)*.32;b.v.x*=.55;b.v.z*=.55;b.spin*=.6}
      }
      _m.compose(b.p,b.q,_one);this.signMesh.setMatrixAt(b.rec.id,_m);
    }
  }
}
const _q=new THREE.Quaternion(),_m=new THREE.Matrix4(),_one=new THREE.Vector3(1,1,1),_n={};
