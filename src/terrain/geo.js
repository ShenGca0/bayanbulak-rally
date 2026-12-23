// Tiny geometry builder (position, normal, uv, colour) and BatchedMesh helpers for static roadside pieces.
import * as THREE from 'three';

export class Geo{
  constructor(){this.p=[];this.n=[];this.u=[];this.c=[];this.i=[]}
  get count(){return this.p.length/3}
  v(x,y,z,nx,ny,nz,u=0,v=0,r=1,g=1,b=1){this.p.push(x,y,z);this.n.push(nx,ny,nz);this.u.push(u,v);this.c.push(r,g,b);return this.p.length/3-1}
  tri(a,b,c){this.i.push(a,b,c)}
  /** quad a,b,c,d counter-clockwise seen from the front; uv per corner, colour per quad */
  quad(a,b,c,d,uv,col){
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;
    const k=this.count,cr=col?col[0]:1,cg=col?col[1]:1,cb=col?col[2]:1,q=[a,b,c,d];let U=uv||[[0,0],[1,0],[1,1],[0,1]];
    // coordinates that run with the kilometres of the road come back near zero, or the slopes of the relief fray into combs
    const u0=Math.floor(Math.min(U[0][0],U[1][0],U[2][0],U[3][0])),v0=Math.floor(Math.min(U[0][1],U[1][1],U[2][1],U[3][1]));if(u0||v0)U=U.map(t=>[t[0]-u0,t[1]-v0]);
    for(let j=0;j<4;j++)this.v(q[j][0],q[j][1],q[j][2],nx,ny,nz,U[j][0],U[j][1],cr,cg,cb);
    this.i.push(k,k+1,k+2,k,k+2,k+3);
  }
  /** axis box centred at (cx,cy,cz), optionally with a uv point for all faces */
  box(cx,cy,cz,w,h,d,col,uvp){
    const x0=cx-w/2,x1=cx+w/2,y0=cy-h/2,y1=cy+h/2,z0=cz-d/2,z1=cz+d/2,U=uvp?[uvp,uvp,uvp,uvp]:null;
    this.quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],U,col);this.quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],U,col);
    this.quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],U,col);this.quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],U,col);
    this.quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],U,col);this.quad([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],U,col);
  }
  build(withColor=true){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(this.u,2));
    if(withColor)g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
    g.setIndex(this.i);g.computeBoundingBox();g.computeBoundingSphere();return g;
  }
}

/** one BatchedMesh from unique geometries; instances = [{g:index, m?:Matrix4}] (default one per geometry) */
export function batch(material,geos,instances,{cast=true,receive=true,name=''}={}){
  if(!geos.length)return null;
  let nv=0,ni=0;for(const g of geos){nv+=g.attributes.position.count;ni+=g.index.count}
  const inst=instances||geos.map((_,g)=>({g}));
  const mesh=new THREE.BatchedMesh(Math.max(1,inst.length),nv,ni,material);mesh.sortObjects=false;mesh.frustumCulled=false;mesh.castShadow=cast;mesh.receiveShadow=receive;mesh.name=name;
  const ids=geos.map(g=>mesh.addGeometry(g));
  for(const it of inst){it.id=mesh.addInstance(ids[it.g]);if(it.m)mesh.setMatrixAt(it.id,it.m)}
  return mesh;
}

/** instances of one geometry in map cells: each cell is culled, hidden past `range`, and casts shadows only within the shadow distance */
export class Cells{
  constructor(geo,mat,mats,{name='',cell=280,range=1100,shadow=430}={}){
    this.group=new THREE.Group();this.group.name=name;this.range=range;this.shadow=shadow;this.at=[];const g=new Map(),P=new THREE.Vector3();
    mats.forEach((m,i)=>{P.setFromMatrixPosition(m);const k=Math.floor(P.x/cell)+','+Math.floor(P.z/cell);let a=g.get(k);if(!a)g.set(k,a=[]);a.push(i)});
    for(const a of g.values()){const me=new THREE.InstancedMesh(geo,mat,a.length);a.forEach((i,j)=>{me.setMatrixAt(j,mats[i]);this.at[i]=[me,j]});me.computeBoundingSphere();me.boundingSphere.radius+=6;me.name=name;me.receiveShadow=true;me.matrixAutoUpdate=false;this.group.add(me)}
  }
  setMatrixAt(i,m){const[a,j]=this.at[i];a.setMatrixAt(j,m);a.instanceMatrix.needsUpdate=true}
  update(c){for(const m of this.group.children){const b=m.boundingSphere,d=Math.hypot(b.center.x-c.x,b.center.y-c.y,b.center.z-c.z)-b.radius;m.visible=d<this.range;m.castShadow=d<this.shadow}}
}
