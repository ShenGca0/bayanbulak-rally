// Road ribbon (asphalt / gravel + shoulders) and the verge strip beside it, in 128 m segments with two detail levels.
import * as THREE from 'three';
import {SHOULDER_W,SURF,gravelAt,smoothstep,clamp} from './common.js';

const SEG=128;
const GAPS_NEAR=[0,.35,.9,1.3,1.9,2.6,3.4],GAPS_FAR=[0,.9,1.9,3.4];

function columns(hw,near){
  const k=hw/3.9,e=hw+SHOULDER_W;
  return near?[-e,-hw-.7,-hw,-hw+.34,-2.73*k,-1.95*k,-1.17*k,-.45*k,0,.45*k,1.17*k,1.95*k,2.73*k,hw-.34,hw,hw+.7,e]:[-e,-hw,0,hw,e];
}
function gridIndex(rows,cols,idx,base){for(let r=0;r<rows-1;r++)for(let c=0;c<cols-1;c++){const a=base+r*cols+c,b=a+cols,d=a+1,f=b+1;idx.push(a,b,d,d,b,f)}}
function gridNormals(pos,rows,cols,base,out){
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    const p=(base+r*cols+c)*3,r0=(base+Math.max(0,r-1)*cols+c)*3,r1=(base+Math.min(rows-1,r+1)*cols+c)*3,c0=(base+r*cols+Math.max(0,c-1))*3,c1=(base+r*cols+Math.min(cols-1,c+1))*3;
    const ax=pos[r1]-pos[r0],ay=pos[r1+1]-pos[r0+1],az=pos[r1+2]-pos[r0+2],bx=pos[c1]-pos[c0],by=pos[c1+1]-pos[c0+1],bz=pos[c1+2]-pos[c0+2];
    let nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;const l=Math.hypot(nx,ny,nz);if(l<1e-6||ny<0){nx=0;ny=1;nz=0}else{nx/=l;ny/=l;nz/=l}
    out[p]=nx;out[p+1]=ny;out[p+2]=nz;
  }
}
const attr=(a,n)=>new THREE.BufferAttribute(a,n);
function finish(g){g.computeBoundingBox();g.computeBoundingSphere();return g}

export class Road{
  constructor(world,road,heights,layout,roadMaterial,terrainMaterial){
    this.w=world;this.road=road;this.h=heights;this.layout=layout;
    const L=world.track.length,n=Math.ceil(L/SEG),T=world.track.tunnel;
    // solid (no overtaking) centre line near bends and in the tunnel, 2 m resolution
    const m=world.track.n,solid=new Uint8Array(m);
    for(let i=0;i<m;i++)if(Math.abs(world.track.k[i])>1/75){for(let j=Math.max(0,i-22);j<=Math.min(m-1,i+22);j++)solid[j]=1}
    for(let i=0;i<m;i++){const s=i*2;if(s>T[0]-60&&s<T[1]+60)solid[i]=1}
    this.solid=solid;
    const geos=[],agNear=[];
    for(let s=0;s<n;s++){const a=s*SEG,b=Math.min(L-.01,a+SEG);geos.push({a,b,near:this._ribbon(a,b,1,true),far:this._ribbon(a,b,4,false),an:this._apron(a,b,1,true),af:this._apron(a,b,4,false)})}
    const batch=(mat,list)=>{
      let nv=0,ni=0;for(const g of list){nv+=g.attributes.position.count;ni+=g.index.count}
      const mesh=new THREE.BatchedMesh(n,nv,ni,mat);mesh.sortObjects=false;mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.castShadow=false;return mesh;
    };
    const roadList=[],apronList=[];for(const g of geos){roadList.push(g.near,g.far);if(g.an)apronList.push(g.an,g.af)}
    this.mesh=batch(roadMaterial,roadList);this.apron=batch(terrainMaterial,apronList);this.mesh.name='road';this.apron.name='verge';this.mesh.renderOrder=.4;this.apron.renderOrder=.45;
    this.segs=geos.map((g,i)=>{
      const gn=this.mesh.addGeometry(g.near),gf=this.mesh.addGeometry(g.far),inst=this.mesh.addInstance(gn);
      let an=-1,af=-1,ai=-1;if(g.an){an=this.apron.addGeometry(g.an);af=this.apron.addGeometry(g.af);ai=this.apron.addInstance(an)}
      const c=g.near.boundingSphere;return{x:c.center.x,y:c.center.y,z:c.center.z,r:c.radius,gn,gf,inst,an,af,ai,near:true};
    });
  }

  _ribbon(a,b,step,near){
    const w=this.w,rows=Math.ceil((b-a)/step-.001)+1,cols=near?17:5,nv=rows*cols,o={},T=w.track.tunnel;
    const pos=new Float32Array(nv*3),nrm=new Float32Array(nv*3),road=new Float32Array(nv*4),ext=new Float32Array(nv*4),tan=new Float32Array(nv*2),idx=[];
    for(let r=0;r<rows;r++){
      const s=Math.min(b,a+r*step);w.sample(s,o);
      const cl=columns(o.hw,near),g=gravelAt(s),inT=s>T[0]&&s<T[1],depth=inT?smoothstep(0,38,Math.min(s-T[0],T[1]-s)):0,sol=this.solid[Math.min(this.solid.length-1,Math.round(s/2))];
      for(let c=0;c<cols;c++){
        const d=cl[c],ad=Math.abs(d),v=r*cols+c,x=o.x+o.nx*d,z=o.z+o.nz*d;let y=w.roadY(o,d);
        if(!near)y+=.035;
        if(g>0&&ad<o.hw+SHOULDER_W-.01){
          // loose surface: the same bumps the suspension feels, shallow ruts and a soft berm
          let rut=0;const lane=Math.sign(d||1)*o.hw*.5;rut=-.022*(Math.exp(-(((d-lane-.78)/.3)**2))+Math.exp(-(((d-lane+.78)/.3)**2)));
          const berm=.045*Math.exp(-(((ad-o.hw+.15)/.3)**2))+.012*Math.exp(-((d/.4)**2));
          if(near)y+=g*(w.roughness(x,z,SURF.GRAVEL)+rut+berm);
        }else if(near&&ad>o.hw+.05&&ad<o.hw+SHOULDER_W-.01&&!inT)y+=w.roughness(x,z,SURF.SHOULDER)*.8;
        pos[v*3]=x;pos[v*3+1]=y;pos[v*3+2]=z;
        road[v*4]=d;road[v*4+1]=s;road[v*4+2]=o.hw;road[v*4+3]=g;
        ext[v*4]=sol;ext[v*4+1]=depth;ext[v*4+2]=o.camber;ext[v*4+3]=inT?1:0;
        tan[v*2]=o.tx;tan[v*2+1]=o.tz;
      }
    }
    gridIndex(rows,cols,idx,0);gridNormals(pos,rows,cols,0,nrm);
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',attr(pos,3));geo.setAttribute('normal',attr(nrm,3));geo.setAttribute('aRoad',attr(road,4));geo.setAttribute('aExtra',attr(ext,4));geo.setAttribute('aTan',attr(tan,2));geo.setIndex(idx);return finish(geo);
  }

  _apron(a,b,step,near){
    const w=this.w,T=w.track.tunnel,o={},gaps=near?GAPS_NEAR:GAPS_FAR,cols=gaps.length;
    // parts of the segment outside the tunnel
    const spans=[];if(b<=T[0]||a>=T[1])spans.push([a,b]);else{if(a<T[0])spans.push([a,T[0]]);if(b>T[1])spans.push([T[1],b])}
    if(!spans.length)return null;
    const pos=[],dat=[],idx=[],grids=[];
    for(const [sa,sb] of spans){
      const rows=Math.ceil((sb-sa)/step-.001)+1;
      for(const side of [-1,1]){
        const base=pos.length/3,si=side>0?0:1;
        for(let r=0;r<rows;r++){
          const s=Math.min(sb,sa+r*step);w.sample(s,o);const i=Math.min(this.road.n-1,Math.round(s/2)),e=o.hw+SHOULDER_W,edge=w.roadY(o,side*e),g=gravelAt(s),wall=this.layout.wall[si][i];
          for(let q=0;q<cols;q++){
            const c=side>0?q:cols-1-q,gp=gaps[c],d=side*(e+gp),x=o.x+o.nx*d,z=o.z+o.nz*d;
            let y=gp===0?edge:this.h.raw(x,z),flag=g;
            if(gp>0){
              if(wall===2&&gp<=1.05){y=Math.min(y,edge-(gp>.3&&gp<.95?.12:.015));flag=2}
              else if(wall===1)y=Math.min(y,edge-.02);
              y=this._underOtherLegs(x,z,y,i);
              if(c===cols-1)y-=.45;else y+=.012;
            }
            pos.push(x,y,z);dat.push(gp,flag);
          }
        }
        gridIndex(rows,cols,idx,base);grids.push([rows,cols,base]);
      }
    }
    const P=Float32Array.from(pos),nv=P.length/3,nrm=new Float32Array(nv*3),mor=new Float32Array(nv*4);
    for(const [r,c,base] of grids)gridNormals(P,r,c,base,nrm);
    for(let v=0;v<nv;v++){mor[v*4]=P[v*3+1];mor[v*4+1]=nrm[v*3];mor[v*4+2]=nrm[v*3+2];mor[v*4+3]=1e9}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',attr(P,3));geo.setAttribute('normal',attr(nrm,3));geo.setAttribute('aMorph',attr(mor,4));geo.setAttribute('aData',attr(Float32Array.from(dat),2));geo.setIndex(idx);return finish(geo);
  }
  _underOtherLegs(x,z,y,i){
    const R=this.road,n=R.query(x,z,9),out=R.out;
    for(let q=0;q<n;q++){const j=out[q];if(Math.abs(j-i)<30||R.inTunnel(j))continue;const dx=x-R.x[j],dz=z-R.z[j],u=dx*R.tx[j]+dz*R.tz[j];if(u>1.4||u<-1.4)continue;const d=dx*R.tz[j]-dz*R.tx[j],e=R.hw[j]+SHOULDER_W;if(Math.abs(d)<e+.6)y=Math.min(y,R.y[j]+R.grade[j]*u-R.camber[j]*clamp(d,-e,e)-.09)}
    return y;
  }

  update(cam){
    const p=cam.position;
    for(let i=0;i<this.segs.length;i++){
      const s=this.segs[i],d=Math.hypot(p.x-s.x,p.y-s.y,p.z-s.z)-s.r,near=s.near?d<240:d<200;
      if(near!==s.near){s.near=near;this.mesh.setGeometryIdAt(s.inst,near?s.gn:s.gf);if(s.ai>=0)this.apron.setGeometryIdAt(s.ai,near?s.an:s.af)}
    }
  }
}
