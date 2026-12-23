// Chunked quadtree terrain LOD: 32×32-cell chunks from 20 480 m down to 40 m (1.25 m cells), geomorphed against the
// parent grid in the vertex shader, skirted, built a few per frame into the slots of a single BatchedMesh.
import * as THREE from 'three';
import {gravelAt,WORLD_HALF,MAP_HALF,SHOULDER_W,clamp} from './common.js';

const N=40,V=N+1,NV=V*V+N*4,NI=N*N*6+N*4*6,G=N+5;
const ROOT=WORLD_HALF*2;let MAXL=8;
const roadForce=size=>size>=1280?1e9:size>=640?1800:size>=320?450:0;

function template(){
  const idx=new Uint16Array(NI);let p=0;
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=j*V+i,b=a+1,c=a+V,d=c+1;idx[p++]=a;idx[p++]=c;idx[p++]=d;idx[p++]=a;idx[p++]=d;idx[p++]=b}
  const edge=[];for(let i=0;i<N;i++)edge.push(i);for(let j=0;j<N;j++)edge.push(j*V+N);for(let i=N;i>0;i--)edge.push(N*V+i);for(let j=N;j>0;j--)edge.push(j*V);
  for(let k=0;k<edge.length;k++){const a=edge[k],b=edge[(k+1)%edge.length],sa=V*V+k,sb=V*V+((k+1)%edge.length);idx[p++]=a;idx[p++]=b;idx[p++]=sa;idx[p++]=b;idx[p++]=sb;idx[p++]=sa}
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(NV*3),3));
  g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(NV*3),3));
  g.setAttribute('aMorph',new THREE.BufferAttribute(new Float32Array(NV*4),4));
  g.setAttribute('aData',new THREE.BufferAttribute(new Float32Array(NV*2),2));
  g.setIndex(new THREE.BufferAttribute(idx,1));g.boundingSphere=new THREE.Sphere();g.boundingBox=new THREE.Box3();
  return{g,edge:Int32Array.from(edge)};
}

export class TerrainLOD{
  constructor(heights,road,material,depth,quality){
    this.h=heights;this.road=road;MAXL=quality==='low'||quality==='medium'?8:9;
    this.K=quality==='low'?.58:quality==='medium'?.70:quality==='ultra'?1.5:1.18;
    this.budget=quality==='low'?2:quality==='ultra'?6:5;
    this.slots=quality==='low'?200:quality==='ultra'?700:470;this.job=null;
    const t=template();this.scratch=t.g;this.edge=t.edge;
    const mesh=new THREE.BatchedMesh(this.slots,this.slots*NV,this.slots*NI,material);
    mesh.sortObjects=true;mesh.renderOrder=.5;mesh.perObjectFrustumCulled=true;mesh.frustumCulled=false;mesh.castShadow=true;mesh.receiveShadow=true;mesh.customDepthMaterial=depth;mesh.name='terrainChunks';
    this.free=[];for(let s=0;s<this.slots;s++){const g=mesh.addGeometry(this.scratch);const i=mesh.addInstance(g);if(g!==s||i!==s)throw new Error('terrain slot order');mesh.setVisibleAt(i,false);this.free.push(this.slots-1-s)}
    // the same chunks once more, depth only and before everything else: no ground pixel that ends up hidden is ever shaded
    const pre=this.pre=Object.create(mesh);const pm=depth.clone();pm.onBeforeCompile=depth.onBeforeCompile;pm.customProgramCacheKey=depth.customProgramCacheKey;pm.colorWrite=false;pm.polygonOffset=true;pm.polygonOffsetFactor=1;pm.polygonOffsetUnits=2;
    Object.assign(pre,{material:pm,castShadow:false,receiveShadow:false,renderOrder:-10,name:'terrainDepth',children:[],parent:null,uuid:THREE.MathUtils.generateUUID()});Object.defineProperty(pre,'id',{value:mesh.id+.5});Object.defineProperty(pre,'modelViewMatrix',{value:new THREE.Matrix4()});Object.defineProperty(pre,'normalMatrix',{value:new THREE.Matrix3()});
    this.mesh=mesh;this.owner=new Array(this.slots).fill(null);this.vis=new Uint8Array(this.slots);this.stamp=new Int32Array(this.slots);
    this.rawBase=new Float32Array(G*G);this.fine=new Float32Array(G*G);this.coarse=new Float32Array(G*G);this.gap=new Float32Array(G*G);this.grav=new Float32Array(G*G);this.cn=new Float32Array(V*V*2);
    this.frame=0;this.wanted=[];this.missing=[];this.last=new THREE.Vector3(1e9,0,0);this.stats={built:0,ms:0,shown:0,leaves:0,pending:0,maxMs:0};
    this._pyramid();
    this.root=this._node(0,-WORLD_HALF,-WORLD_HALF,null);
  }

  // ---- bounds / road pyramid --------------------------------------------------
  _pyramid(){
    const n=256,cell=ROOT/n,W=this.h.world,H=W.dem,DN=W.N;
    const mn=new Float32Array(n*n),mx=new Float32Array(n*n),rd=new Uint8Array(n*n);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x0=-WORLD_HALF+i*cell,z0=-WORLD_HALF+j*cell;let a=1e9,b=-1e9;
      if(x0>=-MAP_HALF&&z0>=-MAP_HALF&&x0+cell<=MAP_HALF&&z0+cell<=MAP_HALF){
        const i0=(x0+MAP_HALF)/10|0,j0=(z0+MAP_HALF)/10|0;for(let q=j0;q<=Math.min(DN-1,j0+8);q++)for(let p=i0;p<=Math.min(DN-1,i0+8);p++){const v=H[q*DN+p];if(v<a)a=v;if(v>b)b=v}
      }else for(let q=0;q<=2;q++)for(let p=0;p<=2;p++){const v=this.h.outer(x0+p*cell/2,z0+q*cell/2);if(v<a)a=v;if(v>b)b=v}
      mn[j*n+i]=a-14;mx[j*n+i]=b+22;
    }
    const R=this.road;for(let s=0;s<R.n;s+=2){const x=R.x[s],z=R.z[s];for(let dx=-14;dx<=14;dx+=14)for(let dz=-14;dz<=14;dz+=14){const i=Math.floor((x+dx+WORLD_HALF)/cell),j=Math.floor((z+dz+WORLD_HALF)/cell);if(i>=0&&j>=0&&i<n&&j<n)rd[j*n+i]=1}}
    for(const m of this.h.mouths)for(let dx=-60;dx<=60;dx+=20)for(let dz=-60;dz<=60;dz+=20){const i=Math.floor((m.x+dx+WORLD_HALF)/cell),j=Math.floor((m.z+dz+WORLD_HALF)/cell);mx[j*n+i]+=60;mn[j*n+i]-=10;rd[j*n+i]=1}
    this.pyr=[];let cur={n,mn,mx,rd};this.pyr[8]=cur;
    for(let l=7;l>=0;l--){const m=cur.n>>1,a=new Float32Array(m*m),b=new Float32Array(m*m),r=new Uint8Array(m*m);
      for(let j=0;j<m;j++)for(let i=0;i<m;i++){const p=2*j*cur.n+2*i,q=p+cur.n;a[j*m+i]=Math.min(cur.mn[p],cur.mn[p+1],cur.mn[q],cur.mn[q+1]);b[j*m+i]=Math.max(cur.mx[p],cur.mx[p+1],cur.mx[q],cur.mx[q+1]);r[j*m+i]=cur.rd[p]|cur.rd[p+1]|cur.rd[q]|cur.rd[q+1]}
      cur={n:m,mn:a,mx:b,rd:r};this.pyr[l]=cur}
  }
  _node(L,x0,z0,parent){
    const size=ROOT/(1<<L),l=Math.min(L,8),P=this.pyr[l],cs=ROOT/P.n,i=Math.min(P.n-1,Math.floor((x0+WORLD_HALF+.1)/cs)),j=Math.min(P.n-1,Math.floor((z0+WORLD_HALF+.1)/cs));
    let road=P.rd[j*P.n+i];
    if(road&&L>8){road=0;const R=this.road,cx=x0+size/2,cz=z0+size/2;if(R.query(cx,cz,size*.75+12)>0)road=1}
    const morphR=!parent?1e9:Math.max(this.K*parent.size,parent.road?roadForce(parent.size):0);
    return{L,size,x0,z0,minY:P.mn[j*P.n+i],maxY:P.mx[j*P.n+i],road,parent,morphR:Math.min(1e9,morphR),children:null,split:false,slot:-1,used:0,dist:0};
  }

  // ---- selection ---------------------------------------------------------------
  _select(n,cx,cy,cz){
    const s=n.size,dx=cx<n.x0?n.x0-cx:cx>n.x0+s?cx-n.x0-s:0,dz=cz<n.z0?n.z0-cz:cz>n.z0+s?cz-n.z0-s:0,dy=cy<n.minY?n.minY-cy:cy>n.maxY?cy-n.maxY:0;
    const d=Math.sqrt(dx*dx+dy*dy+dz*dz);n.dist=d;n.used=this.frame;
    n.split=n.L<MAXL&&(d<this.K*s||(n.road&&d<roadForce(s)));
    if(n.split){
      if(!n.children){const h=s/2,L=n.L+1;n.children=[this._node(L,n.x0,n.z0,n),this._node(L,n.x0+h,n.z0,n),this._node(L,n.x0,n.z0+h,n),this._node(L,n.x0+h,n.z0+h,n)]}
      for(let i=0;i<4;i++)this._select(n.children[i],cx,cy,cz);
    }else{this.wanted.push(n);if(n.slot<0)this.missing.push(n)}
  }
  _ready(n){if(n.slot>=0)return true;const c=n.children;return !!c&&this._ready(c[0])&&this._ready(c[1])&&this._ready(c[2])&&this._ready(c[3])}
  _showKids(n){const c=n.children;for(let i=0;i<4;i++)this._show(c[i])}
  _display(n){this.stamp[n.slot]=this.frame;n.used=this.frame;this.stats.shown++}
  _show(n){
    n.used=this.frame;
    if(n.split){
      const c=n.children;
      if(this._ready(c[0])&&this._ready(c[1])&&this._ready(c[2])&&this._ready(c[3]))this._showKids(n);
      else if(n.slot>=0)this._display(n);else this._showKids(n);
    }else if(n.slot>=0)this._display(n);
    else if(n.children)this._showKids(n);
  }

  // ---- chunk construction ------------------------------------------------------
  _alloc(){
    if(this.free.length)return this.free.pop();
    let best=-1,age=this.frame;
    for(let s=0;s<this.slots;s++){const o=this.owner[s];if(o&&o.used<age&&!this.vis[s]){age=o.used;best=s}}
    if(best>=0){this.owner[best].slot=-1;this.owner[best]=null}
    return best;
  }
  _build(n){const g=this._make(n);while(!g.next().done);}
  *_make(n){
    let ops=0;
    const h=this.h,R=this.road,c=n.size/N,x0=n.x0,z0=n.z0,raw=this.rawBase,fine=this.fine,coarse=this.coarse,gap=this.gap,grav=this.grav,micro=c<=1.3,near=c<=5.5;
    for(let j=0;j<G;j++){if(j&&!(j&7))yield;const z=z0+(j-2)*c;for(let i=0;i<G;i++)raw[j*G+i]=h.raw(x0+(i-2)*c,z)}
    yield;
    for(let j=0;j<G;j++){if(j&&!(j&7))yield;const z=z0+(j-2)*c;for(let i=0;i<G;i++){
      const x=x0+(i-2)*c,k=j*G+i,edge=i===0||j===0||i===G-1||j===G-1,even=!(i&1)&&!(j&1);
      if(edge&&!even)continue;
      const base=raw[k];let bk=0,bk2=0;
      if(near){const ia=i?k-1:k,ib=i<G-1?k+1:k,ja=j?k-G:k,jb=j<G-1?k+G:k,sl=Math.hypot((raw[ib]-raw[ia])/((ib-ia)*c),(raw[jb]-raw[ja])/((jb-ja)/G*c));if(sl>.5){bk=h.bank(x,z,base,sl,c);if(even)bk2=c*2<=5.5?h.bank(x,z,base,sl,c*2):0}}
      if(even)coarse[k]=h.fix(x,z,base+bk2+h.crag(x,z,c*2),c*2);
      if(!edge){
        const cg=h.crag(x,z,c);fine[k]=h.fix(x,z,(micro?base+h.micro(x,z):base)+bk+cg,c);
        // distance beyond the road shoulder, for verge colouring
        let g=99,gs=0;
        if(h.world.roadDist(x,z)<18){const cnt=R.query(x,z,16),out=R.out;for(let q=0;q<cnt;q++){const s=out[q];if(R.inTunnel(s))continue;const dx=x-R.x[s],dz=z-R.z[s],u=dx*R.tx[s]+dz*R.tz[s];if(u>1.6||u<-1.6)continue;const d=Math.abs(dx*R.tz[s]-dz*R.tx[s])-R.hw[s]-SHOULDER_W;if(d<g){g=d;gs=s}}}
        gap[k]=g;grav[k]=g<30?gravelAt(gs*R.ds):-(cg<-12?0:cg>12?1:cg/24+.5)-.001;
      }
    }}
    yield;const slot=this._alloc();if(slot<0)return;
    const geo=this.scratch,pos=geo.attributes.position.array,nrm=geo.attributes.normal.array,mor=geo.attributes.aMorph.array,dat=geo.attributes.aData.array,cn=this.cn;
    // parent-grid normals at even vertices
    for(let j=0;j<V;j+=2)for(let i=0;i<V;i+=2){const k=(j+2)*G+i+2,nx=(coarse[k-2]-coarse[k+2])/(4*c),nz=(coarse[k-2*G]-coarse[k+2*G])/(4*c),il=1/Math.sqrt(nx*nx+nz*nz+1),q=(j*V+i)*2;cn[q]=nx*il;cn[q+1]=nz*il}
    let lo=1e9,hi=-1e9;
    for(let j=0;j<V;j++)for(let i=0;i<V;i++){
      const v=j*V+i,k=(j+2)*G+i+2,y=fine[k],nx=(fine[k-1]-fine[k+1])/(2*c),nz=(fine[k-G]-fine[k+G])/(2*c),il=1/Math.sqrt(nx*nx+nz*nz+1);
      pos[v*3]=x0+i*c;pos[v*3+1]=y;pos[v*3+2]=z0+j*c;nrm[v*3]=nx*il;nrm[v*3+1]=il;nrm[v*3+2]=nz*il;
      let my,mx,mz;
      const oi=i&1,oj=j&1;
      if(!oi&&!oj){my=coarse[k];mx=cn[v*2];mz=cn[v*2+1]}
      else{const a=oi&&oj?k-G-1:oi?k-1:k-G,b=oi&&oj?k+G+1:oi?k+1:k+G,va=oi&&oj?v-V-1:oi?v-1:v-V,vb=oi&&oj?v+V+1:oi?v+1:v+V;my=(coarse[a]+coarse[b])/2;mx=(cn[va*2]+cn[vb*2])/2;mz=(cn[va*2+1]+cn[vb*2+1])/2}
      mor[v*4]=my;mor[v*4+1]=mx;mor[v*4+2]=mz;mor[v*4+3]=n.morphR;
      dat[v*2]=gap[k];dat[v*2+1]=grav[k];
      if(y<lo)lo=y;if(y>hi)hi=y;if(my<lo)lo=my;if(my>hi)hi=my;
    }
    const depth=Math.min(60,c*1.3+.8),E=this.edge;
    for(let e=0;e<E.length;e++){const s=E[e],d=V*V+e;
      pos[d*3]=pos[s*3];pos[d*3+1]=pos[s*3+1]-depth;pos[d*3+2]=pos[s*3+2];nrm[d*3]=nrm[s*3];nrm[d*3+1]=nrm[s*3+1];nrm[d*3+2]=nrm[s*3+2];
      mor[d*4]=mor[s*4]-depth;mor[d*4+1]=mor[s*4+1];mor[d*4+2]=mor[s*4+2];mor[d*4+3]=mor[s*4+3];dat[d*2]=dat[s*2];dat[d*2+1]=dat[s*2+1]}
    lo-=depth;
    n.minY=lo;n.maxY=hi;
    geo.boundingBox.min.set(x0,lo,z0);geo.boundingBox.max.set(x0+n.size,hi,z0+n.size);
    geo.boundingSphere.center.set(x0+n.size/2,(lo+hi)/2,z0+n.size/2);geo.boundingSphere.radius=Math.sqrt(n.size*n.size*.5+(hi-lo)*(hi-lo)*.25)+2;
    this.mesh.setGeometryAt(slot,geo);
    n.slot=slot;this.owner[slot]=n;this.stats.built++;
  }

  update(cam){
    const p=cam.position;this.frame++;
    const sync=this.last.distanceToSquared(p)>90*90;this.last.copy(p);
    this.wanted.length=0;this.missing.length=0;
    this._select(this.root,p.x,p.y,p.z);
    const t0=performance.now();
    if(this.missing.length){
      const m=this.missing;
      if(sync){this.job=null;for(let i=0;i<m.length;i++){m[i].used=this.frame;this._build(m[i])}}
      else{
        // nearest (relative to size) first, within the frame budget
        let left=m.length;
        while(left){let bi=0,bv=1e18;for(let i=0;i<left;i++){const v=m[i].dist/m[i].size;if(v<bv){bv=v;bi=i}}
          const n=m[bi];if(!this.job||this.job.n!==n){if(this.job&&this.job.n.slot<0&&m.indexOf(this.job.n)>=0&&!this.job.end){}else this.job={n,g:this._make(n)}}
          const J=this.job;while(!(J.end=J.g.next().done)&&performance.now()-t0<this.budget);
          if(J.end){const q=m.indexOf(J.n);if(q>=0&&q<left)m[q]=m[--left];this.job=null}if(performance.now()-t0>this.budget)break}
      }
    }
    const ms=performance.now()-t0;this.stats.ms=ms;if(!sync&&ms>this.stats.maxMs)this.stats.maxMs=ms;
    this.stats.leaves=this.wanted.length;this.stats.pending=0;for(let i=0;i<this.wanted.length;i++)if(this.wanted[i].slot<0)this.stats.pending++;
    this.stats.shown=0;this._show(this.root);
    const mesh=this.mesh;
    for(let s=0;s<this.slots;s++){const on=this.stamp[s]===this.frame?1:0;if(on!==this.vis[s]){this.vis[s]=on;mesh.setVisibleAt(s,!!on)}}
  }
  /** height actually drawn by the finest visible mesh at (x,z) — used by self-tests */
  dispose(){this.mesh.dispose()}
}
