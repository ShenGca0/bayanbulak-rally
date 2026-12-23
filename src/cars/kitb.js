// kitb.js — modelling toolkit of the cars-b builders (Lancia Delta HF Integrale, Subaru Impreza WRC97).
// "Design frame" used while modelling: x = left, h = height above the road, z = forward with 0 at mid wheelbase.
// Everything is shifted into the vehicle frame (origin = centre of gravity) when the geometry bins are merged.
import * as THREE from 'three';
import { popSwap } from './popskin.js';
import {createCrew} from './crew.js';
import {WATER} from './water.js';
import {createCabin,cabUniforms,CAB_PARS,TRIM_GRAIN,BEADS} from './cabin.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const V3=THREE.Vector3;
export const PI=Math.PI,clamp=(x,a,b)=>x<a?a:x>b?b:x,lerp=(a,b,t)=>a+(b-a)*t,smooth=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
export const lin=hex=>{const c=new THREE.Color(hex);return[c.r,c.g,c.b]};

// ───────────────────────────── 1-D profile curves ─────────────────────────────
/** monotone cubic through [[t,v,corner?],…] (t ascending); a truthy 3rd entry breaks the tangent there */
export function curve(pts){const n=pts.length,t=pts.map(p=>p[0]),v=pts.map(p=>p[1]),d=[],mL=[],mR=[];for(let i=0;i<n-1;i++)d.push((v[i+1]-v[i])/(t[i+1]-t[i]));
 for(let i=0;i<n;i++){if(i===0){mL[i]=mR[i]=d[0]||0}else if(i===n-1){mL[i]=mR[i]=d[n-2]}else if(pts[i][2]){mL[i]=d[i-1];mR[i]=d[i]}else{const a=d[i-1],b=d[i];let m=0;if(a*b>0){const h0=t[i]-t[i-1],h1=t[i+1]-t[i],w0=2*h1+h0,w1=h1+2*h0;m=(w0+w1)/(w0/a+w1/b)}mL[i]=mR[i]=m}}
 return x=>{if(x<=t[0])return v[0];if(x>=t[n-1])return v[n-1];let i=0;while(x>t[i+1])i++;const h=t[i+1]-t[i],s=(x-t[i])/h,s2=s*s,s3=s2*s;return v[i]*(2*s3-3*s2+1)+mR[i]*h*(s3-2*s2+s)+v[i+1]*(3*s2-2*s3)+mL[i+1]*h*(s3-s2)}}

// ───────────────────────────── 2-D polygon tools ─────────────────────────────
export const area2=p=>{let a=0;for(let i=0,n=p.length;i<n;i++){const u=p[i],w=p[(i+1)%n];a+=u[0]*w[1]-w[0]*u[1]}return a/2};
function clipLine(poly,ax,ay,bx,by,keepLeft){const out=[],s=keepLeft?1:-1,dx=bx-ax,dy=by-ay;for(let i=0,n=poly.length;i<n;i++){const p=poly[i],q=poly[(i+1)%n];const dp=s*(dx*(p[1]-ay)-dy*(p[0]-ax)),dq=s*(dx*(q[1]-ay)-dy*(q[0]-ax));if(dp>=0)out.push(p);if((dp>0&&dq<0)||(dp<0&&dq>0)){const k=dp/(dp-dq);out.push([p[0]+(q[0]-p[0])*k,p[1]+(q[1]-p[1])*k])}}return out}
const clipRect=(p,u0,u1,v0,v1)=>{p=clipLine(p,u0,0,u0,1,false);p=clipLine(p,u1,0,u1,1,true);p=clipLine(p,0,v0,1,v0,true);p=clipLine(p,0,v1,1,v1,false);return p};
function subtractConvex(pieces,hole){const out=[];for(const p of pieces){let rest=p;for(let i=0,n=hole.length;i<n&&rest.length>2;i++){const a=hole[i],b=hole[(i+1)%n];const o=clipLine(rest,a[0],a[1],b[0],b[1],false);if(o.length>2&&Math.abs(area2(o))>1e-8)out.push(o);rest=clipLine(rest,a[0],a[1],b[0],b[1],true)}}return out}
export const ccw=p=>area2(p)<0?p.slice().reverse():p;
/** rounded polygon: every corner of a convex polygon replaced by a small arc (stays convex) */
export function roundPoly(pts,r,seg=4){const P=ccw(pts),out=[],n=P.length;for(let i=0;i<n;i++){const a=P[(i+n-1)%n],b=P[i],c=P[(i+1)%n];const ax=a[0]-b[0],ay=a[1]-b[1],cx=c[0]-b[0],cy=c[1]-b[1],la=Math.hypot(ax,ay),lc=Math.hypot(cx,cy);const k=Math.min(r,la*.45,lc*.45);const p0=[b[0]+ax/la*k,b[1]+ay/la*k],p1=[b[0]+cx/lc*k,b[1]+cy/lc*k];for(let s=0;s<=seg;s++){const t=s/seg,m=1-t;out.push([m*m*p0[0]+2*m*t*b[0]+t*t*p1[0],m*m*p0[1]+2*m*t*b[1]+t*t*p1[1]])}}return out}
export const ellipsePoly=(cu,cv,ru,rv,n=28)=>Array.from({length:n},(_,i)=>{const a=i/n*2*PI;return[cu+Math.cos(a)*ru,cv+Math.sin(a)*rv]});
export const mirrorU=p=>p.map(q=>[-q[0],q[1]]).reverse();
/** resample a polyline so no segment is longer than step */
export function densify(pts,step,closed=false){const out=[],n=pts.length,m=closed?n:n-1;for(let i=0;i<m;i++){const a=pts[i],b=pts[(i+1)%n],L=Math.hypot(...a.map((v,k)=>b[k]-v)),s=Math.max(1,Math.ceil(L/step));for(let j=0;j<s;j++)out.push(a.map((v,k)=>v+(b[k]-v)*j/s))}if(!closed)out.push(pts[n-1].slice());return out}

// ───────────────────────────── surface patches ─────────────────────────────
/** triangulate a 2-D domain (outline minus convex holes) on a grid and map it onto a surface.
 *  map(u,v) -> [x,h,z];  out(x,h,z) -> rough outward direction (used once per patch to orient it) */
export function patch({outline,holes=[],cell=.035,cellV,map,out,flip=false}){const cu=cell,cv=cellV||cell;let u0=1e9,u1=-1e9,v0=1e9,v1=-1e9;for(const p of outline){u0=Math.min(u0,p[0]);u1=Math.max(u1,p[0]);v0=Math.min(v0,p[1]);v1=Math.max(v1,p[1])}
 const nu=Math.max(1,Math.ceil((u1-u0)/cu)),nv=Math.max(1,Math.ceil((v1-v0)/cv)),du=(u1-u0)/nu,dv=(v1-v0)/nv;const H=holes.map(h=>{h=ccw(h);let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const p of h){a=Math.min(a,p[0]);b=Math.max(b,p[0]);c=Math.min(c,p[1]);d=Math.max(d,p[1])}return{h,a,b,c,d}});
 const ids=new Map(),pos=[],nor=[],dom=[],idx=[];const E=1e-4;
 const vert=(u,v,cx,cy)=>{const key=Math.round(u*2e4)+','+Math.round(v*2e4);let i=ids.get(key);if(i!==undefined)return i;i=dom.length;ids.set(key,i);dom.push([u,v]);const p=map(u,v);pos.push(p[0],p[1],p[2]);
  // normal: central differences, sample point nudged into the piece so creases stay one-sided
  let su=cx-u,sv=cy-v;const L=Math.hypot(su,sv)||1;su=u+su/L*4e-4;sv=v+sv/L*4e-4;const a=map(su+E,sv),b=map(su-E,sv),c=map(su,sv+E),d=map(su,sv-E);const ax=a[0]-b[0],ay=a[1]-b[1],az=a[2]-b[2],bx=c[0]-d[0],by=c[1]-d[1],bz=c[2]-d[2];let x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;const l=Math.hypot(x,y,z);if(l>1e-12){x/=l;y/=l;z/=l}else{x=y=z=0}nor.push(x,y,z);return i};
 for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const a=u0+i*du,b=i===nu-1?u1:u0+(i+1)*du,c=v0+j*dv,d=j===nv-1?v1:v0+(j+1)*dv;let pieces=[clipRect(outline,a,b,c,d)];if(pieces[0].length<3||Math.abs(area2(pieces[0]))<1e-9)continue;
  for(const h of H){if(h.a>=b||h.b<=a||h.c>=d||h.d<=c)continue;pieces=subtractConvex(pieces,h.h)}
  for(let pc of pieces){// drop consecutive duplicates
   const q=[];for(const p of pc){const l=q[q.length-1];if(!l||Math.abs(l[0]-p[0])>2e-5||Math.abs(l[1]-p[1])>2e-5)q.push(p)}if(q.length>1){const f=q[0],l=q[q.length-1];if(Math.abs(f[0]-l[0])<2e-5&&Math.abs(f[1]-l[1])<2e-5)q.pop()}if(q.length<3||Math.abs(area2(q))<1e-9)continue;
   let cx=0,cy=0;for(const p of q){cx+=p[0];cy+=p[1]}cx/=q.length;cy/=q.length;const vi=q.map(p=>vert(p[0],p[1],cx,cy));
   const tris=q.length===3?[[0,1,2]]:q.length===4&&isConvex(q)?[[0,1,2],[0,2,3]]:THREE.ShapeUtils.triangulateShape(q.map(p=>new THREE.Vector2(p[0],p[1])),[]);
   for(const t of tris){const A=vi[t[0]],B=vi[t[1]],C=vi[t[2]];if(A!==B&&B!==C&&A!==C&&A!==undefined&&B!==undefined&&C!==undefined)idx.push(A,B,C)}}}
 // orientation: one decision per patch, by majority over the outward hint
 let vote=0;const m=dom.length;if(out){for(let i=0;i<m;i+=Math.max(1,m>>8)){const d=out(pos[i*3],pos[i*3+1],pos[i*3+2]);vote+=Math.sign(nor[i*3]*d[0]+nor[i*3+1]*d[1]+nor[i*3+2]*d[2])}}
 if((vote<0)!==flip)for(let i=0;i<nor.length;i++)nor[i]=-nor[i];
 // face normals for degenerate vertices, then make winding agree with vertex normals
 const acc=new Float32Array(m*3),bad=[];for(let i=0;i<m;i++)if(!(nor[i*3]||nor[i*3+1]||nor[i*3+2]))bad.push(i);
 const good=[];for(let t=0;t<idx.length;t+=3){const a=idx[t]*3,b=idx[t+1]*3,c=idx[t+2]*3;const ux=pos[b]-pos[a],uy=pos[b+1]-pos[a+1],uz=pos[b+2]-pos[a+2],vx=pos[c]-pos[a],vy=pos[c+1]-pos[a+1],vz=pos[c+2]-pos[a+2];let x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;if(Math.hypot(x,y,z)<1e-10)continue;
  const d=x*(nor[a]+nor[b]+nor[c])+y*(nor[a+1]+nor[b+1]+nor[c+1])+z*(nor[a+2]+nor[b+2]+nor[c+2]);if(d<0){good.push(idx[t],idx[t+2],idx[t+1]);x=-x;y=-y;z=-z}else good.push(idx[t],idx[t+1],idx[t+2]);for(const k of[a,b,c]){acc[k]+=x;acc[k+1]+=y;acc[k+2]+=z}}
 for(const i of bad){const k=i*3,l=Math.hypot(acc[k],acc[k+1],acc[k+2])||1;nor[k]=acc[k]/l;nor[k+1]=acc[k+1]/l;nor[k+2]=acc[k+2]/l}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setIndex(good);g.userData.dom=dom;return g}
function isConvex(q){let s=0;for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length],c=q[(i+2)%q.length];const z=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(Math.abs(z)<1e-12)continue;if(!s)s=Math.sign(z);else if(Math.sign(z)!==s)return false}return true}

/** quad strip between two equally long 3-D polylines, smooth normals, oriented by out(x,h,z) */
export function ribbon(A,B,out,closed=false){const n=A.length,pos=[],idx=[];for(let i=0;i<n;i++)pos.push(...A[i],...B[i]);const m=closed?n:n-1;for(let i=0;i<m;i++){const a=i*2,b=a+1,c=((i+1)%n)*2,d=c+1;idx.push(a,b,d,a,d,c)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
 if(out){const N=g.attributes.normal,P=g.attributes.position;let v=0;for(let i=0;i<N.count;i++){const d=out(P.getX(i),P.getY(i),P.getZ(i));v+=N.getX(i)*d[0]+N.getY(i)*d[1]+N.getZ(i)*d[2]}if(v<0){for(let t=0;t<idx.length;t+=3){const k=idx[t+1];idx[t+1]=idx[t+2];idx[t+2]=k}g.setIndex(idx);for(let i=0;i<N.count;i++)N.setXYZ(i,-N.getX(i),-N.getY(i),-N.getZ(i))}}return g}
/** flat band of given width lying on a surface: pts + normals (arrays of [x,h,z]) */
export function band(pts,nrm,width,lift,closed=false){const n=pts.length,A=[],B=[];for(let i=0;i<n;i++){const p=pts[i],a=pts[closed?(i+n-1)%n:Math.max(0,i-1)],b=pts[closed?(i+1)%n:Math.min(n-1,i+1)];const t=new V3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize(),N=new V3(...nrm[i]).normalize(),s=new V3().crossVectors(N,t).normalize().multiplyScalar(width/2);
  A.push([p[0]+N.x*lift+s.x,p[1]+N.y*lift+s.y,p[2]+N.z*lift+s.z]);B.push([p[0]+N.x*lift-s.x,p[1]+N.y*lift-s.y,p[2]+N.z*lift-s.z])}
 let k=0;const g=ribbon(A,B,()=>{const v=nrm[k>>1]||nrm[0];k++;return v},closed);return g}

/** polyline resampled to n+1 points evenly spaced by length */
export function resample(pts,n){const L=[0];for(let i=1;i<pts.length;i++)L[i]=L[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);const out=[];let j=0;for(let i=0;i<=n;i++){const d=L[L.length-1]*i/n;while(j<pts.length-2&&L[j+1]<d)j++;const t=(d-L[j])/(L[j+1]-L[j]||1);out.push([lerp(pts[j][0],pts[j+1][0],t),lerp(pts[j][1],pts[j+1][1],t)])}return out}
/** structured grid from rows of 3-D points (all rows equally long), smooth normals, oriented by out(x,h,z) */
export function gridSurface(rows,out){const n=rows.length,m=rows[0].length,pos=[],idx=[];for(const r of rows)for(const p of r)pos.push(p[0],p[1],p[2]);for(let i=0;i<n-1;i++)for(let j=0;j<m-1;j++){const a=i*m+j,b=a+m,c=b+1,d=a+1;idx.push(a,b,c,a,c,d)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();const N=g.attributes.normal;let v=0;for(let i=0;i<N.count;i+=7){const d=out(pos[i*3],pos[i*3+1],pos[i*3+2]);v+=N.getX(i)*d[0]+N.getY(i)*d[1]+N.getZ(i)*d[2]}
 if(v<0){for(let t=0;t<idx.length;t+=3){const k=idx[t+1];idx[t+1]=idx[t+2];idx[t+2]=k}g.setIndex(idx);for(let i=0;i<N.count;i++)N.setXYZ(i,-N.getX(i),-N.getY(i),-N.getZ(i))}return g}
/** blistered arch panel: rungs from the outer boundary to the wheel opening, so the shoulder crease follows the grid.
 *  outer and arch are [z,h] polylines running the same way; bulge(d,z,h) = protrusion at distance d from the outer edge */
export function flare(outer,arch,{s,W,bulge,ramp,n=84,rest=4}){const O=resample(outer,n),I=resample(arch,n),rows=[];for(let i=0;i<=n;i++){const o=O[i],q=I[i],L=Math.hypot(q[0]-o[0],q[1]-o[1])||1e-3,tr=Math.min(.85,ramp/L),ts=[0,tr*.18,tr*.4,tr*.65,tr];for(let k=1;k<=rest;k++)ts.push(tr+(1-tr)*k/rest);
  rows.push(ts.map(t=>{const z=lerp(o[0],q[0],t),h=lerp(o[1],q[1],t);return[s*(W(z,h)+bulge(t*L,z,h)),h,z]}))}return gridSurface(rows,()=>[s,.25,0])}

// ───────────────────────────── primitives ─────────────────────────────
const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_e=new THREE.Euler();
export function place(g,x=0,y=0,z=0,rx=0,ry=0,rz=0,sx=1,sy=sx,sz=sx){_e.set(rx,ry,rz);_q.setFromEuler(_e);_m.compose(new V3(x,y,z),_q,new V3(sx,sy,sz));g.applyMatrix4(_m);return g}
export const box=(w,h,d,r=0,s=1)=>r>0&&Math.min(w,h,d)>=.014?new RoundedBoxGeometry(w,h,d,s,Math.min(r,w/2-1e-3,h/2-1e-3,d/2-1e-3)):new THREE.BoxGeometry(w,h,d);
export const cyl=(r0,r1,h,seg=16,open=false)=>new THREE.CylinderGeometry(r0,r1,h,seg,1,open);
export const ball=(r,a=16,b=11,...rest)=>new THREE.SphereGeometry(r,a,b,...rest);
export const torus=(R,r,a=7,b=26,arc)=>new THREE.TorusGeometry(R,r,a,b,arc);
/** surface of revolution around +Z: profile [[radius,z],…] */
export function lathe(prof,seg=32){const g=new THREE.LatheGeometry(prof.map(p=>new THREE.Vector2(p[0],p[1])),seg);g.rotateX(PI/2);return g}
export function tube(pts,r,radial=8,closed=false,step=.04){const c=new THREE.CatmullRomCurve3(pts.map(p=>new V3(...p)),closed,'centripetal');return new THREE.TubeGeometry(c,Math.max(2,Math.round(c.getLength()/step)),r,radial,closed)}
/** straight tube between two points */
export function rod(a,b,r,seg=8){const A=new V3(...a),B=new V3(...b),d=B.clone().sub(A),L=d.length(),g=new THREE.CylinderGeometry(r,r,L,seg,1,false);_q.setFromUnitVectors(new V3(0,1,0),d.normalize());_m.compose(A.addScaledVector(d,L/2),_q,new V3(1,1,1));g.applyMatrix4(_m);return g}
export function mirrorX(g){g=g.clone();const p=g.attributes.position,n=g.attributes.normal;for(let i=0;i<p.count;i++){p.setX(i,-p.getX(i));if(n)n.setX(i,-n.getX(i))}if(g.index){const a=g.index.array;for(let t=0;t<a.length;t+=3){const k=a[t+1];a[t+1]=a[t+2];a[t+2]=k}}else{for(const k in g.attributes){const at=g.attributes[k],s=at.itemSize,a=at.array;for(let t=0;t<at.count;t+=3)for(let c=0;c<s;c++){const i=(t+1)*s+c,j=(t+2)*s+c,v=a[i];a[i]=a[j];a[j]=v}}}return g}

// ───────────────────────────── geometry bins ─────────────────────────────
// each material has one bin; every bin has its own attribute layout with defaults
const LAYOUT={paint:{uv:[0,0],color:[1,1,1],aDmg:[0]},trim:{color:[.02,.02,.022],surf:[.55,0,1,1]},fine:{color:[.02,.02,.022],surf:[.55,0,1,1]},glass:{aux:[0,0,0]},lens:{color:[1,1,1]},glow:{color:[1,1,1],aGrp:[0]},mesh:{uv:[0,0],color:[.03,.03,.035]},gauge:{uv:[0,0]},decal:{uv:[0,0]}};
export class Bins{constructor(){this.b={};this.tags={}}
 /** opts: {tag, uv:fn(x,y,z), <attr>:value|fn(x,y,z,nx,ny,nz,i)} */
 add(key,g,opts={}){const L=LAYOUT[key],P=g.attributes.position,n=P.count;if(!g.attributes.normal)g.computeVertexNormals();const N=g.attributes.normal;const rec={pos:P.array,nor:N.array,idx:g.index?g.index.array:null,n,attr:{},tag:opts.tag||''};
  for(const k in L){const def=L[k],s=def.length,a=new Float32Array(n*s);let o=opts[k];const had=g.attributes[k];if(o===undefined&&had&&had.itemSize===s)a.set(had.array);else{if(o===undefined)o=def;if(typeof o==='function'){for(let i=0;i<n;i++){const v=o(P.getX(i),P.getY(i),P.getZ(i),N.getX(i),N.getY(i),N.getZ(i),i);if(s===1)a[i]=typeof v==='number'?v:v[0];else for(let c=0;c<s;c++)a[i*s+c]=v[c]}}else{if(typeof o==='number')o=[o];for(let i=0;i<n;i++)for(let c=0;c<s;c++)a[i*s+c]=o[c]}}rec.attr[k]=a}
  (this.b[key]||(this.b[key]=[])).push(rec);return g}
 has(k){return!!this.b[k]}
 /** merged BufferGeometry, shifted by (0,dy,dz); ranges = {tag:[[start,count],…]} */
 merge(key,dy=0,dz=0){const list=this.b[key];if(!list)return null;const L=LAYOUT[key];let nv=0,ni=0;for(const r of list){nv+=r.n;ni+=r.idx?r.idx.length:r.n}
  const pos=new Float32Array(nv*3),nor=new Float32Array(nv*3),idx=nv>65535?new Uint32Array(ni):new Uint16Array(ni),attr={},ranges={};for(const k in L)attr[k]=new Float32Array(nv*L[k].length);let v=0,t=0;
  for(const r of list){pos.set(r.pos.subarray?r.pos.subarray(0,r.n*3):r.pos,v*3);nor.set(r.nor.subarray?r.nor.subarray(0,r.n*3):r.nor,v*3);for(let i=0;i<r.n;i++){pos[(v+i)*3+1]+=dy;pos[(v+i)*3+2]+=dz}for(const k in L)attr[k].set(r.attr[k],v*L[k].length);
   if(r.idx)for(let i=0;i<r.idx.length;i++)idx[t++]=r.idx[i]+v;else for(let i=0;i<r.n;i++)idx[t++]=v+i;if(r.tag){(ranges[r.tag]||(ranges[r.tag]=[])).push([v,r.n])}v+=r.n}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('normal',new THREE.BufferAttribute(nor,3));for(const k in L)g.setAttribute(k,new THREE.BufferAttribute(attr[k],L[k].length));g.setIndex(new THREE.BufferAttribute(idx,1));g.computeBoundingSphere();g.userData.ranges=ranges;return g}}

// ───────────────────────────── canvas textures ─────────────────────────────
export function canvasTex(w,h,draw,{srgb=true,repeat=false,aniso=8}={}){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');draw(g,w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;t.anisotropy=aniso;if(repeat)t.wrapS=t.wrapT=THREE.RepeatWrapping;return t}

/** livery atlas with affine charts so graphics are authored in car metres (design frame) */
export class Atlas{
 constructor(scale=1){this.W=2048;this.H=2816;this.k=scale;const c=this.c=document.createElement('canvas');c.width=this.W*scale;c.height=this.H*scale;const g=this.g=c.getContext('2d');const S=this.S=455,F=this.F=550;
  // o = pixel of the car origin, X/H/Z = pixel delta per metre, r = chart rectangle
  this.ch={L:{o:[2.25*S,1.42*S],X:[0,0],H:[0,-S],Z:[-S,0],r:[0,0,2048,600],right:[0,0,-1],down:[0,-1,0]},
   R:{o:[2.25*S,600+1.42*S],X:[0,0],H:[0,-S],Z:[S,0],r:[0,600,2048,600],right:[0,0,1],down:[0,-1,0]},
   T:{o:[2.25*S,1200+.88*S],X:[0,S],H:[0,0],Z:[-S,0],r:[0,1200,2048,800],right:[1,0,0],down:[0,0,1]},
   F:{o:[.93*F,2000+1.16*F],X:[F,0],H:[0,-F],Z:[0,0],r:[0,2000,1024,560],right:[1,0,0],down:[0,-1,0]},
   B:{o:[1024+.93*F,2000+1.16*F],X:[-F,0],H:[0,-F],Z:[0,0],r:[1024,2000,1024,560],right:[-1,0,0],down:[0,-1,0]},
   W:{o:[1.1*S,2688],X:[S,0],H:[0,0],Z:[0,S],r:[0,2560,1024,256],right:[1,0,0],down:[0,0,1]},
   M:{o:[1024,2560],X:[1,0],H:[0,1],Z:[0,0],r:[1024,2560,1024,256],right:[1,0,0],down:[0,1,0]}};
  g.scale(scale,scale)}
 pt(n,x,h,z){const c=this.ch[n];return[c.o[0]+c.X[0]*x+c.H[0]*h+c.Z[0]*z,c.o[1]+c.X[1]*x+c.H[1]*h+c.Z[1]*z]}
 uv(n,x,h,z){const p=this.pt(n,x,h,z);return[p[0]/this.W,1-p[1]/this.H]}
 clip(n,fn){const g=this.g,r=this.ch[n].r;g.save();g.beginPath();g.rect(r[0],r[1],r[2],r[3]);g.clip();fn(g);g.restore()}
 fillChart(n,col){this.clip(n,g=>{g.fillStyle=col;const r=this.ch[n].r;g.fillRect(r[0],r[1],r[2],r[3])})}
 path(n,pts,close=true){const g=this.g;g.beginPath();pts.forEach((p,i)=>{const q=this.pt(n,p[0],p[1],p[2]);i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1])});if(close)g.closePath()}
 poly(n,pts,fill,stroke,lw=.006){this.clip(n,g=>{this.path(n,pts);if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=lw*this.S;g.lineJoin='round';g.stroke()}})}
 line(n,pts,col,w=.008,cap='round'){this.clip(n,g=>{this.path(n,pts,false);g.strokeStyle=col;g.lineWidth=w*(n==='F'||n==='B'?this.F:this.S);g.lineCap=cap;g.lineJoin='round';g.stroke()})}
 /** panel gap: dark core plus a thin catch-light beside it */
 seam(n,pts,w=.0065){const g=this.g,S=n==='F'||n==='B'?this.F:this.S;this.clip(n,()=>{g.lineCap='round';g.lineJoin='round';g.save();g.translate(1.6,1.6);this.path(n,pts,false);g.strokeStyle='rgba(255,255,255,.28)';g.lineWidth=w*S*.7;g.stroke();g.restore();this.path(n,pts,false);g.strokeStyle='rgba(6,7,10,.9)';g.lineWidth=w*S;g.stroke()})}
 /** run fn(g) with a canvas transform where 1 unit = 1 mm on the car, origin at [x,h,z], +u = chart "right", +v = down */
 at(n,p,fn,{rot=0,right,down}={}){const c=this.ch[n];const R=right||c.right,D=down||c.down;const rx=c.X[0]*R[0]+c.H[0]*R[1]+c.Z[0]*R[2],ry=c.X[1]*R[0]+c.H[1]*R[1]+c.Z[1]*R[2],dx=c.X[0]*D[0]+c.H[0]*D[1]+c.Z[0]*D[2],dy=c.X[1]*D[0]+c.H[1]*D[1]+c.Z[1]*D[2];const q=this.pt(n,p[0],p[1],p[2]),k=this.k;
  this.clip(n,g=>{g.setTransform(k*rx/1000,k*ry/1000,k*dx/1000,k*dy/1000,k*q[0],k*q[1]);if(rot)g.rotate(rot);fn(g)})}
 /** text centred at p; size = cap height in metres-ish (font px in mm), width squeezed to maxW metres */
 text(n,str,p,size,{color='#fff',font='"Arial Black","Microsoft YaHei",Arial,sans-serif',weight=900,italic=false,maxW,stroke,sw=.012,rot=0,right,down,align='center'}={}){this.at(n,p,g=>{g.font=`${italic?'italic ':''}${weight} ${size*1000}px ${font}`;g.textAlign=align;g.textBaseline='middle';const w=g.measureText(str).width;if(maxW&&w>maxW*1000)g.scale(maxW*1000/w,1);if(stroke){g.strokeStyle=stroke;g.lineWidth=sw*1000;g.lineJoin='round';g.strokeText(str,0,0)}g.fillStyle=color;g.fillText(str,0,0)},{rot,right,down})}
 /** rounded label box with text, centred at p (w,h metres) */
 label(n,p,w,h,bg,str,color,{font,size,italic=false,r=.008,border}={}){this.at(n,p,g=>{g.beginPath();g.roundRect(-w*500,-h*500,w*1000,h*1000,r*1000);g.fillStyle=bg;g.fill();if(border){g.strokeStyle=border;g.lineWidth=6;g.stroke()}});if(str)this.text(n,str,p,size||h*.66,{color,font,italic,maxW:w*.9})}
 texture(){const t=new THREE.CanvasTexture(this.c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t}}

export const meshTexture=()=>canvasTex(64,64,(g,w,h)=>{g.clearRect(0,0,w,h);g.strokeStyle='#fff';g.lineWidth=11;g.beginPath();for(const[a,b,c,d]of[[0,0,64,64],[64,0,0,64],[-32,32,32,96],[32,-32,96,32],[32,96,96,32],[-32,32,32,-32]]){g.moveTo(a,b);g.lineTo(c,d)}g.stroke()},{repeat:true});

// ───────────────────────────── materials ─────────────────────────────
export const weatherUniforms=cgH=>({uWipPh:{value:0},uDirt:{value:0},uSnowC:{value:0},uWetC:{value:0},uRainC:{value:0},uCrack:{value:0},uCrackP:{value:new THREE.Vector2(.25,.3)},uGeo:{value:new THREE.Vector4(1.1,-1.4,-2,cgH)},uMud:{value:new THREE.Color(0x6a5338)},uGlow:{value:new THREE.Vector4(0,0,0,0)},uGlow2:{value:new THREE.Vector2(0,.6)},uWipeA:{value:new THREE.Vector4(-.3,.03,.12,.5)},uWipeB:{value:new THREE.Vector4(.22,.03,.12,.52)}});
const NOISE=`float kh(vec3 p){p=fract(p*.3183099+vec3(.11,.17,.13));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float kn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(kh(i),kh(i+vec3(1,0,0)),f.x),mix(kh(i+vec3(0,1,0)),kh(i+vec3(1,1,0)),f.x),f.y),mix(mix(kh(i+vec3(0,0,1)),kh(i+vec3(1,0,1)),f.x),mix(kh(i+vec3(0,1,1)),kh(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
// dirt / mud / snow / water layer, evaluated in the car frame
const GRIME=`uniform float uDirt,uSnowC,uWetC;uniform vec4 uGeo;uniform vec3 uMud;varying vec3 vObj;varying vec3 vWn;
float kMud=0.,kSnow=0.;
void grime(inout vec3 col,inout float rough,inout float metal,float amount){
 if(amount<.001)return;
 float h=vObj.y+uGeo.w;
 if(uDirt>.004){
  float n1=kn(vObj*vec3(3.1,4.3,2.3)),n2=kn(vObj*11.7+3.1),n3=kn(vObj*41.+7.),st=kn(vec3(vObj.x*13.,vObj.y*30.,vObj.z*3.4));
  float low=1.-smoothstep(.16,.82,h);
  float dzF=uGeo.x-vObj.z,dzR=uGeo.y-vObj.z;
  float sp=max(smoothstep(.12,.38,dzF)*(1.-smoothstep(.45,1.35,dzF)),smoothstep(.12,.38,dzR)*(1.-smoothstep(.4,.8,dzR)))*(1.-smoothstep(.45,1.02,h))*smoothstep(.45,.75,abs(vObj.x));
  float rear=(1.-smoothstep(uGeo.z+.04,uGeo.z+.5,vObj.z))*(1.-smoothstep(1.05,1.45,h));
  float amt=uDirt*amount*clamp(.12+.78*low+.8*sp+.62*rear,0.,1.5);
  float n=n1*.42+n2*.27+st*.2+n3*.11;
  kMud=smoothstep(1.0-amt*.95,1.22-amt*.85,n+low*.12);
  float dots=step(1.-.2*uDirt*amount*(low+sp*.8+rear*.5+.1),kn(vObj*63.));
  kMud=clamp(max(kMud,dots*.92),0.,1.);
  float film=uDirt*amount*clamp(.25+low*.9+rear*.7,0.,1.)*(.55+.45*n1);
  col=mix(col,uMud*1.55,film*.42*(1.-kMud));
  vec3 mud=uMud*(.62+.62*n2)*(.9+.2*n3);
  col=mix(col,mud,kMud*.95);
  col*=1.-uWetC*kMud*.38;
  rough=mix(rough,mix(.93,.35,uWetC),max(kMud,film*.45));metal*=1.-kMud;
 }
 if(uSnowC>.01){
  float n1=kn(vObj*vec3(5.,3.,5.)+11.),n2=kn(vObj*17.),n3=kn(vObj*63.);
  float up=smoothstep(.5,.9,vWn.y+(n2-.5)*.3);
  kSnow=up*smoothstep(1.05-uSnowC*1.15,1.3-uSnowC*1.15,up*.55+n1*.4+n2*.15);
  float dzF=uGeo.x-vObj.z,dzR=uGeo.y-vObj.z;
  float sp=max(smoothstep(.2,.42,dzF)*(1.-smoothstep(.45,1.0,dzF)),smoothstep(.2,.42,dzR)*(1.-smoothstep(.4,.7,dzR)))*(1.-smoothstep(.25,.7,h))*smoothstep(.55,.78,abs(vObj.x));
  float rear=(1.-smoothstep(uGeo.z+.03,uGeo.z+.2,vObj.z))*(1.-smoothstep(.55,.9,h));
  kSnow=clamp(max(kSnow,smoothstep(.55,.8,n1*.45+n2*.35+n3*.2+uSnowC*.2)*max(sp,rear*.8)*uSnowC),0.,1.)*amount;
  col=mix(col,vec3(.78,.83,.9)*(.92+.16*n3),kSnow);rough=mix(rough,.7,kSnow);metal*=1.-kSnow;
 }
}`;
function inject(mat,key,U,{vHead='',vBody='',fHead='',hooks={}}){mat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,U);
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vObj;varying vec3 vWn;\n'+vHead).replace('#include <begin_vertex>','#include <begin_vertex>\nvObj=position;vWn=normalize(mat3(modelMatrix)*objectNormal);\n'+vBody);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\n'+NOISE+'\n'+fHead);
  for(const k in hooks){const[where,code]=hooks[k];const tag=`#include <${k}>`;sh.fragmentShader=sh.fragmentShader.replace(tag,where==='replace'?code:where==='before'?code+'\n'+tag:tag+'\n'+code)}};
 mat.customProgramCacheKey=()=>'kitb-'+key;return mat}
export function paintMaterial(map,U){const m=new THREE.MeshPhysicalMaterial({map,vertexColors:true,roughness:.40,metalness:.04,specularIntensity:.36,clearcoat:1,clearcoatRoughness:.028,envMapIntensity:1.0});
 return inject(m,'paint',U,{vHead:'attribute float aDmg;varying float vDmg;',vBody:'vDmg=aDmg;',fHead:GRIME+'\nvarying float vDmg;',hooks:{
  metalnessmap_fragment:['after',`grime(diffuseColor.rgb,roughnessFactor,metalnessFactor,1.);
  if(vDmg>.01){vec3 wp=vObj*vec3(11.,16.,7.)+vec3(kn(vObj*6.3)*1.8,kn(vObj*9.1+4.)*1.2,kn(vObj*7.7+8.)*1.5);float sc=kn(vec3(wp.x*1.4,wp.y*3.2+wp.z*.45,wp.z*.65)),ch=kn(vObj*23.+vec3(3.,7.,11.)),fn=kn(vObj*57.+2.);float chip=smoothstep(.64,.82,ch*.7+fn*.3)*smoothstep(.16,.52,vDmg);float streak=smoothstep(.68,.88,sc)*smoothstep(.35,.78,ch)*vDmg*1.25;float scr=clamp(chip*1.1+streak,0.,1.);vec3 dmgCol=mix(vec3(.09,.09,.10),vec3(.54,.55,.57),smoothstep(.45,.78,fn)*step(.5,chip));diffuseColor.rgb=mix(diffuseColor.rgb,dmgCol,scr*.88);roughnessFactor=mix(roughnessFactor,mix(.78,.42,smoothstep(.45,.78,fn)),scr);metalnessFactor=mix(metalnessFactor,mix(.08,.65,smoothstep(.52,.8,fn)),scr);}`],
  clearcoat_normal_fragment_maps:['after',`float kDrop=0.;if(uWetC>.04){vec3 c=vObj*75.;vec3 id=floor(c),f=fract(c)-.5;float r=.16+.26*kh(id);float on=step(kh(id+19.),uWetC*.42);float d=length(f+(vec3(kh(id+3.),kh(id+5.),kh(id+7.))-.5)*.3);kDrop=on*smoothstep(r,r*.55,d);
   vec3 nn=normalize(clearcoatNormal+vec3(f.x,f.y,f.z*.3)*kDrop*1.5);clearcoatNormal=nn;}`],
  lights_physical_fragment:['after',`material.clearcoat*=1.-max(kMud*.92,kSnow);material.clearcoatRoughness=mix(material.clearcoatRoughness,.045,uWetC*(1.-kMud));`]}})}
export function trimMaterial(U){const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:1});
 return inject(m,'trim',{...U,...cabUniforms()},{vHead:'attribute vec4 surf;varying vec4 vSurf;varying vec3 vOn;',vBody:'vSurf=surf;vOn=normal;',fHead:GRIME+'\nvarying vec4 vSurf;varying vec3 vOn;float tIn=0.;vec4 tG=vec4(.5);'+CAB_PARS+TRIM_GRAIN,hooks:{
  metalnessmap_fragment:['after',`roughnessFactor=vSurf.x;metalnessFactor=vSurf.y;if(vSurf.z>.001)grime(diffuseColor.rgb,roughnessFactor,metalnessFactor,vSurf.z);
   else if(vSurf.y<.5&&vSurf.x>.48){tIn=smoothstep(2.6,.7,length(vViewPosition));if(tIn>.01){float fl=smoothstep(.72,.84,vSurf.x);tG=trimGrain(vObj,vOn,mix(9.,15.,fl));diffuseColor.rgb*=mix(1.,.62+.62*tG.b,tIn);tIn*=mix(1.5,2.2,fl);}}`],
  normal_fragment_maps:['after',`if(tIn>.01){vec2 g=(tG.xy-.5)*tIn;vec3 u1=normalize(abs(normal.y)<.9?cross(normal,vec3(0.,1.,0.)):cross(normal,vec3(1.,0.,0.))),u2=cross(normal,u1);normal=normalize(normal-u1*g.x-u2*g.y);}`],
  lights_fragment_end:['after',`if(vSurf.z<.001){reflectedLight.indirectDiffuse=cabAmb(reflectedLight.indirectDiffuse,normal)+diffuseColor.rgb*(1.-metalnessFactor*.6)*cabGlow(-vViewPosition,normal);reflectedLight.indirectSpecular*=.36;if(vSurf.x>.72&&vSurf.y<.2)reflectedLight.directSpecular*=.22;}reflectedLight.indirectDiffuse*=vSurf.w;reflectedLight.indirectSpecular*=vSurf.w;reflectedLight.directSpecular*=mix(.35,1.,vSurf.w);`]}})}
const PREMUL={transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendEquation:THREE.AddEquation};
export function glassMaterial(U){const m=new THREE.MeshPhysicalMaterial({color:0x05080a,roughness:.02,metalness:0,opacity:.2,side:THREE.DoubleSide,envMapIntensity:1.15,specularIntensity:1,...PREMUL});
 return inject(m,'glass',{...U,...cabUniforms()},{vHead:'attribute vec3 aux;varying vec3 vAux;',vBody:'vAux=aux;',fHead:`uniform float uDirt,uSnowC,uWetC,uRainC,uCrack;uniform vec2 uCrackP;uniform vec4 uWipeA,uWipeB;uniform vec3 uMud;varying vec3 vObj;varying vec3 vWn;varying vec3 vAux;float gA=0.;vec3 gBd=vec3(0.);uniform float uWipPh;${BEADS}
  float swept(vec4 w){vec2 d=vAux.xy-w.xy;float r=length(d),a=atan(d.y,d.x);return smoothstep(w.z-.015,w.z,r)*(1.-smoothstep(w.w,w.w+.015,r))*smoothstep(.08,.14,a)*(1.-smoothstep(1.95,2.05,a));}
  // time since the blade last passed this point, 0..1 of a full stroke
  float dry(vec4 w){vec2 d=vAux.xy-w.xy;float f=acos(clamp((1.02-atan(d.y,d.x))/.92,-1.,1.))/6.2831853;return min(fract(uWipPh-f),fract(uWipPh+f));}`,
  hooks:{
  normal_fragment_maps:['after',`gBd=beads(vAux.xy,1.,vAux.z<.5?0.:vAux.z<1.5?1.:.5);`],
  metalnessmap_fragment:['after',`{float kind=vAux.z;float wip=kind>.5&&kind<1.5?max(swept(uWipeA),swept(uWipeB)):0.;
    float n1=kn(vec3(vAux.xy*7.,2.)),n2=kn(vec3(vAux.xy*31.,5.));
    float film=uDirt*(kind>1.5?1.15:kind>.5?.8:.5)*(.35+.75*n1+.3*n2)*(1.-wip*.93);film+=uDirt*(1.-smoothstep(.0,.16,vAux.y))*.5;
    film=clamp(film,0.,.92);diffuseColor.rgb=mix(diffuseColor.rgb,uMud*(.8+.4*n2),film);gA=film*.8;roughnessFactor=mix(roughnessFactor,.8,film);
    float sn=uSnowC*smoothstep(.62,.95,n1*.45+n2*.2+uSnowC*.42+(1.-smoothstep(.0,.14,vAux.y))*.45)*(1.-wip*.95)*smoothstep(.0,.5,vWn.y+.25);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.85,.92),sn);gA=max(gA,sn*.92);roughnessFactor=mix(roughnessFactor,.75,sn);
    if(uCrack>.01&&kind>.5&&kind<1.5){vec2 p=vAux.xy-uCrackP;float r=length(p),a=atan(p.y,p.x);float w=kn(vec3(r*19.,a*3.,1.));
      float spoke=1.-smoothstep(.0,.004+r*.004,abs(fract(a*1.75+w*.35)-.5)*r);float ring=1.-smoothstep(.0,.05,abs(fract(r*17.+w*.8)-.5));
      float cr=clamp((spoke+ring*step(.45,kn(vec3(a*5.,r*30.,3.))))*(1.-smoothstep(uCrack*.25,uCrack*.75,r)),0.,1.);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.75,.78),cr);gA=max(gA,cr*.85);roughnessFactor=mix(roughnessFactor,.5,cr);}
    }`],
  opaque_fragment:['replace',`{float fr=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);float a=clamp(diffuseColor.a+fr*.45,0.,1.);a=max(a,gA);
    float back=gl_FrontFacing?1.:.12;
    gl_FragColor=vec4(totalDiffuse*a+totalSpecular*back*(1.-gA*.6)+totalEmissiveRadiance,a);if(gBd.z>.004){vec4 b=beadCol(gBd);gl_FragColor=gl_FragColor*(1.-b.a)+b;}if(gIce>.02){vec4 b=iceCol(gIce);gl_FragColor=gl_FragColor*(1.-b.a)+b;}}`]}})}
export function lensMaterial(){const m=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.04,metalness:0,opacity:.22,envMapIntensity:1.4,...PREMUL});
 return inject(m,'lens',{},{fHead:'varying vec3 vObj;varying vec3 vWn;',hooks:{
  normal_fragment_maps:['after','normal=normalize(normal+vec3(sin(vObj.x*420.)*.13,sin(vObj.y*140.)*.025,0.));'],
  opaque_fragment:['replace',`{float a=diffuseColor.a;gl_FragColor=vec4(totalDiffuse*a+totalSpecular+totalEmissiveRadiance,a);}`]}})}
export function glowMaterial(U){const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.18,metalness:.15,envMapIntensity:1.2});
 return inject(m,'glow',U,{vHead:'attribute float aGrp;varying float vGrp;',vBody:'vGrp=aGrp;',fHead:'uniform vec4 uGlow;uniform vec2 uGlow2;varying float vGrp;varying vec3 vObj;varying vec3 vWn;',hooks:{
  emissivemap_fragment:['after',`{int g=int(vGrp+.5);float k=g==0?uGlow.x:g==1?max(uGlow.y,uGlow.z):g==2?uGlow.w:g==3?uGlow2.x:g==4?uGlow2.y:g==5?uGlow.y:0.;
    float rib=(g==1||g==2||g==5)?.8+.2*step(.3,fract(vObj.y*90.))*step(.25,fract(vObj.x*90.)):1.;totalEmissiveRadiance+=vColor.rgb*k*rib;diffuseColor.rgb*=g==0?.92:g==4?.7:.55*rib+.12;if(g==0){metalnessFactor=1.;roughnessFactor=.13;}else if(g==1||g==2||g==3){metalnessFactor=.05;}}`]}})}
export function meshMaterial(map){return new THREE.MeshStandardMaterial({map,vertexColors:true,alphaTest:.42,side:THREE.DoubleSide,roughness:.42,metalness:.65})}

/** small self-made environment used only while no sky module provides one (chrome would be black) */
const envCache=new WeakMap();
export function fallbackEnv(renderer){let t=envCache.get(renderer);if(t)return t;const s=new THREE.Scene(),g=new THREE.SphereGeometry(10,48,24),p=g.attributes.position,col=[];const sky=new THREE.Color(0x5f86bd),hor=new THREE.Color(0xc7d3df),gnd=new THREE.Color(0x4a443a),c=new THREE.Color();
 for(let i=0;i<p.count;i++){const y=p.getY(i)/10;if(y>0)c.copy(hor).lerp(sky,Math.pow(y,.55));else c.copy(hor).multiplyScalar(.55).lerp(gnd,smooth(0,.25,-y));col.push(c.r,c.g,c.b)}g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
 s.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));const lm=new THREE.MeshBasicMaterial({color:new THREE.Color(2.2,2.15,2.05)});for(const[x,y,z,w,h]of[[4,6,3,5,2],[-6,4,-2,2,3],[0,3,-8,7,1]]){const q=new THREE.Mesh(new THREE.PlaneGeometry(w,h),lm);q.position.set(x,y,z);q.lookAt(0,0,0);s.add(q)}
 const pm=new THREE.PMREMGenerator(renderer);t=pm.fromScene(s,.03).texture;pm.dispose();g.dispose();envCache.set(renderer,t);return t}

// ───────────────────────────── bodywork ─────────────────────────────
export const OUT=(x,h,z)=>[x*1.6,h-.55,z*.35]; // rough "away from the car" direction
export const ao=(x,h,z)=>{const k=.66+.34*smooth(.16,.5,h);return[k,k,k]};
/** plan outline of nose (dir=+1) or tail (dir=-1): bowed face, Bezier corner, ending tangentially on the side W(z,h) at zC.
 *  u is the "unrolled" lateral coordinate: |u|<=xF on the face, xF..xF+Lc round the corner */
export function endShell({dir,xF,Lc,zC,zf,bow,bowPow=2,W,k1=.62,k2=.62}){
 return(u,h)=>{const a=Math.abs(u),s=u<0?-1:1,z0=zf(h,Math.min(a,xF));if(a<=xF)return[s*a,h,z0-dir*bow*Math.pow(a/xF,bowPow)];
  const t=Math.min(1,(a-xF)/Lc),p0x=xF,p0z=zf(h,xF)-dir*bow,p3x=W(zC,h),p3z=zC,dw=(W(zC+.01,h)-W(zC-.01,h))/.02;
  let t0x=1,t0z=-dir*bow*bowPow/xF,l=Math.hypot(t0x,t0z);t0x/=l;t0z/=l;let t1x=-dir*dw,t1z=-dir;l=Math.hypot(t1x,t1z);t1x/=l;t1z/=l;
  const dx=Math.max(.02,p3x-p0x),dz=Math.max(.02,Math.abs(p0z-p3z));const c1x=p0x+t0x*dx*k1,c1z=p0z+t0z*dx*k1,c2x=p3x-t1x*dz*k2,c2z=p3z-t1z*dz*k2,m=1-t;
  return[s*(m*m*m*p0x+3*m*m*t*c1x+3*m*t*t*c2x+t*t*t*p3x),h,m*m*m*p0z+3*m*m*t*c1z+3*m*t*t*c2z+t*t*t*p3z]}}
/** points over a wheel opening, from the rear end of the bottom line to the front end: [z,h] */
export function archPts(zw,hw,R,sill,n=36){const al=Math.asin(clamp((hw-sill)/R,-1,1)),out=[];for(let i=0;i<=n;i++){const a=PI+al-(PI+2*al)*i/n;out.push([zw+R*Math.cos(a),hw+R*Math.sin(a)])}return out}
function nearestOn(lines,x,z){let bd=1e9,bh=0;for(const L of lines)for(let i=0;i<L.length-1;i++){const a=L[i],b=L[i+1],dx=b[0]-a[0],dz=b[1]-a[1];const t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);const ex=x-a[0]-dx*t,ez=z-a[1]-dz*t,d=ex*ex+ez*ez;if(d<bd){bd=d;bh=a[2]+(b[2]-a[2])*t}}return[Math.sqrt(bd),bh]}
/** height field of a lid (bonnet / boot): crowned surface yC rolled down onto its edge lines [[x,z,h],…] */
export function lidHeight(edges,base,yC,R,Rb){return(x,z)=>{let y=yC(x,z);if(base){const[d,h]=nearestOn(base,x,z);y=lerp(h-.008,y,smooth(0,Rb,d))}const[d,h]=nearestOn(edges,x,z);return d>=R?y:h+(y-h)*Math.sin(d/R*PI/2)}}

/** assemble nose, tail, sides, lids, shoulder ledges and glasshouse of a car. Returns the surface functions. */
export function bodywork(B,A,P){
 const{W,hT,sill,green:G0}=P,cell=P.cell||.034;const nose=endShell({dir:1,zC:P.zCF,W,...P.nose}),tail=endShell({dir:-1,zC:P.zCR,W,...P.tail});const side=(z,h,s=1)=>[s*W(z,h),h,z];
 const paint=(g,chart,opt={})=>{const dom=g.userData.dom;B.add('paint',g,{color:opt.ao||ao,uv:(x,h,z,nx,ny,nz,i)=>{if(chart==='side')return A.uv(x>=0?'L':'R',x,h,z);if(chart==='F'||chart==='B')return A.uv(chart,dom?dom[i][0]:x,h,z);return A.uv(chart,x,h,z)},tag:opt.tag})};
 // ── side walls
 const arches=P.arches.slice().sort((a,b)=>a.z-b.z);const bottom=[];const zs=P.zCR,ze=P.zCF;{let z=zs;bottom.push([z,sill(z)]);for(const a of arches){const pts=archPts(a.z,a.h,a.R,sill(a.z));for(z+=.05;z<pts[0][0]-.01;z+=.05)bottom.push([z,sill(z)]);bottom.push(...pts);z=pts[pts.length-1][0]}for(z+=.05;z<ze-.01;z+=.05)bottom.push([z,sill(z)]);bottom.push([ze,sill(ze)])}
 const top=[];for(let z=ze;z>zs+.01;z-=.05)top.push([z,hT(z)]);top.push([zs,hT(zs)]);const sideOutline=bottom.concat(top);
 for(const s of[1,-1])paint(patch({outline:sideOutline,holes:P.sideHoles||[],cell,map:(z,h)=>side(z,h,s),out:OUT}),'side',{tag:'side'});
 // ── nose & tail walls
 const endPatch=(spec,shell,chart,dir)=>{const U=spec.xF+spec.Lc,pts=[];const n=64;for(let i=0;i<=n;i++){const u=-U+2*U*i/n;pts.push([u,spec.hBot(Math.abs(u))])}for(let i=n;i>=0;i--){const u=-U+2*U*i/n;pts.push([u,spec.hTop(Math.abs(u))])}
  paint(patch({outline:pts,holes:spec.holes||[],cell:spec.cell||cell*.85,map:shell,out:(x,h,z)=>[x,(h-.55)*.3,dir]}),chart,{tag:spec.tag})};
 endPatch(P.nose,nose,'F',1);endPatch(P.tail,tail,'B',-1);
 // ── glasshouse surfaces
 const{xB,hb,tum,curv,hr,roofC,ws,rw,pow=2.6}=G0;const Gx=(z,h)=>{const d=h-hb(z);return xB(z)-d*tum-d*Math.abs(d)*curv};
 const he0=hb(ws.ze0),he1=hr(ws.ze1),rhe0=hb(rw.ze0),rhe1=hr(rw.ze1);
 const screen=(S,a0,a1)=>(u,v)=>{const zE=lerp(S.ze0,S.ze1,v),hE=lerp(a0,a1,v),zC=lerp(S.zc0,S.zc1,v)+(S.bz||0)*Math.sin(PI*v),hC=lerp(S.hc0,S.hc1,v)+(S.bh||0)*Math.sin(PI*v),a=Math.pow(Math.min(1.05,Math.abs(u)),pow);return[u*Gx(zE,hE),lerp(hC,hE,a),lerp(zC,zE,a)]};
 const wsF=screen(ws,he0,he1),rwF=screen(rw,rhe0,rhe1);
 const roof=(u,w)=>{const a=Math.pow(Math.min(1,Math.abs(u)),pow),zf=lerp(ws.zc1,ws.ze1,a),zb=lerp(rw.zc1,rw.ze1,a),z=lerp(zf,zb,w);const base=q=>hr(q)+Math.max(0,roofC(q)-hr(q))*(1-a);let h=base(z);h+=(lerp(ws.hc1,he1,a)-base(zf))*(1-smooth(0,.3,w))+(lerp(rw.hc1,rhe1,a)-base(zb))*smooth(.7,1,w);return[u*Gx(z,hr(z)),h,z]};
 // ── shoulder ledges beside the glass
 const zA=ws.ze0,zD=rw.ze0;for(const s of[1,-1]){const map=(z,t)=>{const x0=W(z,hT(z)),x1=xB(z);return[s*lerp(x0,x1,t),hT(z)+(hb(z)-hT(z))*Math.sin(t*PI/2),z]};
  paint(patch({outline:[[zD,0],[zA,0],[zA,1],[zD,1]],cell:.06,cellV:.25,map,out:()=>[s*.4,1,0]}),'side')}
 // ── bonnet and boot lid
 const lid=(end,shell,dir,zBase,scr,def,tag)=>{const U=end.xF+end.Lc,front=[],n=72;for(let i=0;i<=n;i++){const u=-U+2*U*i/n,h=end.hTop(Math.abs(u)),p=shell(u,h);front.push([p[0],p[2],h])}
  const zc=dir>0?P.zCF:P.zCR,sidePts=[];const m=28;for(let i=0;i<=m;i++){const z=lerp(zc,zBase,i/m);sidePts.push([W(z,hT(z)),z,hT(z)])}
  const base=[];for(let i=0;i<=24;i++){const u=1-i/12,p=scr(u,0);base.push([p[0],p[2]+dir*(def.gap||0),p[1]])}
  const leftSide=sidePts.map(p=>[-p[0],p[1],p[2]]);const outline=[...front,...sidePts.slice(1),...base,...leftSide.slice().reverse().slice(0,-1)].map(p=>[p[0],p[1]]);
  const H=lidHeight([front,sidePts,leftSide],[base],def.yC,def.R,def.baseR||.22);
  paint(patch({outline,holes:def.holes||[],cell:def.cell||cell,map:(x,z)=>[x,H(x,z),z],out:()=>[0,1,0],flip:false}),'T',{tag,ao:()=>[1,1,1]});return{H,base,front,sidePts}};
 const bonnet=lid(P.nose,nose,1,zA,wsF,P.bonnet,'bonnet'),deck=lid(P.tail,tail,-1,zD,rwF,P.deck,'deck');
 return{nose,tail,side,Gx,wsF,rwF,roof,bonnet,deck,he0,he1,rhe0,rhe1,paint,W,hT,hb}}

/** greenhouse side, screens, windows, roof, pillars' seals and the inner lining */
export function glasshouse(B,A,S,P){
 const{Gx,wsF,rwF,roof,he0,he1,rhe0,rhe1,paint,hb}=S,G=P.green,{ws,rw,hr}=G;
 const outline=[];const n=40;for(let i=0;i<=n;i++){const z=lerp(rw.ze0,ws.ze0,i/n);outline.push([z,hb(z)])}outline.push([ws.ze1,he1]);for(let i=1;i<n;i++){const z=lerp(ws.ze1,rw.ze1,i/n);outline.push([z,hr(z)])}outline.push([rw.ze1,rhe1]);
 const wins=P.windows.map(w=>roundPoly(w.pts,w.r??.035));
 for(const s of[1,-1]){const map=(z,h)=>[s*Gx(z,h),h,z];paint(patch({outline,holes:wins,cell:.04,map,out:()=>[s,.3,0]}),'side');
  // glass set slightly inside, rubber seal on the edge
  wins.forEach((w,i)=>{const g=patch({outline:w,cell:.07,map:(z,h)=>[s*(Gx(z,h)-.006),h,z],out:()=>[s,.3,0]});B.add('glass',g,{aux:(x,h,z)=>[z,h-hb(z),0],tag:'win'+(s>0?'L':'R')+i});
   const ring=densify(w,.05,true),pts=ring.map(p=>map(p[0],p[1])),nr=ring.map(p=>{const e=.01,a=map(p[0]+e,p[1]),b=map(p[0]-e,p[1]),c=map(p[0],p[1]+e),d=map(p[0],p[1]-e);const u=new V3(a[0]-b[0],a[1]-b[1],a[2]-b[2]),v=new V3(c[0]-d[0],c[1]-d[1],c[2]-d[2]),m=u.cross(v).normalize();if(m.x*s<0)m.negate();return[m.x,m.y,m.z]});
   B.add('trim',band(pts,nr,P.windows[i].seal||.026,.0025,true),{color:P.windows[i].frame||[.012,.012,.013],surf:[.76,0,1,1]})});
  // lining seen from the cockpit
  B.add('trim',patch({outline,holes:wins,cell:.09,map:(z,h)=>[s*(Gx(z,h)-.024),h-.004,z],out:()=>[-s,0,0]}),{color:[.035,.035,.038],surf:[.85,0,0,.35]});
  // A and C pillar inner trim
  for(const[a,b]of[[[ws.ze0,he0],[ws.ze1,he1]],[[rw.ze0,rhe0],[rw.ze1,rhe1]]])B.add('trim',tube([0,.25,.5,.75,1].map(t=>{const z=lerp(a[0],b[0],t),h=lerp(a[1],b[1],t);return[s*(Gx(z,h)-.03),h-.012,z]}),.02,6),{color:[.03,.03,.033],surf:[.8,0,0,.4]})}
 // ── windscreen (full glass) with seal, and painted rear hatch around the rear screen
 const wsL=Math.hypot(ws.zc0-ws.zc1,ws.hc1-ws.hc0),wsX=Gx(lerp(ws.ze0,ws.ze1,.4),lerp(he0,he1,.4));
 const wsMap=(gx,gy)=>wsF(gx/wsX,gy/wsL);
 {const g=patch({outline:[[-wsX,0],[wsX,0],[wsX,wsL],[-wsX,wsL]],cell:.065,map:wsMap,out:()=>[0,.8,.6]}),dom=g.userData.dom;B.add('glass',g,{aux:(x,h,z,nx,ny,nz,i)=>[dom[i][0],dom[i][1],1],tag:'screen'})}
 const rwL=Math.hypot(rw.zc0-rw.zc1,rw.hc1-rw.hc0),rwX=Gx(lerp(rw.ze0,rw.ze1,.4),lerp(rhe0,rhe1,.4));const rwMap=(gx,gy)=>rwF(gx/rwX,gy/rwL);
 const rg=P.rearGlass,hole=roundPoly([[-rg.u0*rwX,rg.v0*rwL],[rg.u0*rwX,rg.v0*rwL],[rg.u1*rwX,rg.v1*rwL],[-rg.u1*rwX,rg.v1*rwL]],.07);
 paint(patch({outline:[[-rwX,0],[rwX,0],[rwX,rwL],[-rwX,rwL]],holes:[hole],cell:.04,map:rwMap,out:()=>[0,.8,-.6]}),'T',{ao:()=>[1,1,1]});
 B.add('glass',patch({outline:hole,cell:.08,map:(a,b)=>{const p=rwMap(a,b);return[p[0],p[1]-.004,p[2]+.003]},out:()=>[0,.8,-.6]}),{aux:(x,h)=>[x,h,2],tag:'rear'});
 // seals
 const seal=(map,ring,width,out,lift=.003)=>{const pts=ring.map(p=>map(p[0],p[1])),nr=ring.map(p=>{const e=.01,a=map(p[0]+e,p[1]),b=map(p[0]-e,p[1]),c=map(p[0],p[1]+e),d=map(p[0],p[1]-e);const m=new V3(a[0]-b[0],a[1]-b[1],a[2]-b[2]).cross(new V3(c[0]-d[0],c[1]-d[1],c[2]-d[2])).normalize();if(m.y*out[1]+m.z*out[2]<0)m.negate();return[m.x,m.y,m.z]});B.add('trim',band(pts,nr,width,lift,true),{color:[.01,.01,.011],surf:[.78,0,1,1]})};
 seal(wsMap,densify([[-wsX+.012,.012],[wsX-.012,.012],[wsX-.012,wsL-.012],[-wsX+.012,wsL-.012]],.06,true),.040,[0,.8,.6]);
 seal(rwMap,densify(hole,.06,true),.034,[0,.8,-.6]);
 // ── roof
 const rx=Gx(ws.ze1,he1),rl=Math.abs(ws.zc1-rw.zc1),roofMap=(gx,gy)=>roof(gx/rx,gy/rl);
 paint(patch({outline:[[-rx,0],[rx,0],[rx,rl],[-rx,rl]],cell:.055,map:roofMap,out:()=>[0,1,0]}),'T',{ao:()=>[1,1,1]});
 B.add('trim',patch({outline:[[-rx,0],[rx,0],[rx,rl],[-rx,rl]],cell:.11,map:(a,b)=>{const p=roofMap(a,b);return[p[0]*.97,p[1]-.022,p[2]]},out:()=>[0,-1,0]}),{color:[.11,.11,.115],surf:[.9,0,0,.42]});
 // drip rails
 for(const s of[1,-1]){const pts=[];for(let i=0;i<=20;i++){const p=roof(s,i/20);pts.push([p[0]+s*.003,p[1]-.004,p[2]])}B.add('trim',tube(pts,.011,6),{color:P.drip||[.015,.015,.017],surf:[.72,0,1,1]})}
 // wiper tray between bonnet and screen
 for(const[scr,lidDef,dir]of[[wsF,S.bonnet,1],[rwF,S.deck,-1]]){const a=[],b=[];for(let i=0;i<=28;i++){const u=1-i/14,p=scr(u,0),q=lidDef.base[Math.round(i*24/28)];a.push([p[0],p[1]-.004,p[2]-dir*.012]);b.push([q[0],lidDef.H(q[0],q[1])+.002,q[1]+dir*.012])}B.add('trim',ribbon(a,b,()=>[0,1,0]),{color:[.012,.012,.013],surf:[.7,.05,1,1]})}
 return{wsMap,wsX,wsL,rwMap,rwX,rwL,roofMap,rx,rl}}

// ───────────────────────────── lamps & recesses ─────────────────────────────
/** opening in an end shell: side walls + back plate behind the polygon [[u,h],…] */
export function recess(B,shell,dir,poly,depth,color=[.008,.008,.009],tag){const ring=densify(poly,.04,true),A=ring.map(p=>shell(p[0],p[1])),Bk=A.map(p=>[p[0],p[1],p[2]-dir*depth]);let cx=0,ch=0;for(const p of A){cx+=p[0];ch+=p[1]}cx/=A.length;ch/=A.length;
 B.add('trim',ribbon(A,Bk,(x,h)=>[cx-x,ch-h,0],true),{color,surf:[.7,.1,1,.55],tag});
 B.add('trim',patch({outline:poly,cell:.06,map:(u,h)=>{const p=shell(u,h);return[p[0],p[1],p[2]-dir*depth]},out:()=>[0,0,dir]}),{color,surf:[.8,.05,1,.5],tag})}
/** round lamp facing +z (dir=1): chrome bowl, bulb, fluted lens, bezel */
export function roundLamp(B,x,h,z,r,{tag,bezel=true,cover}={}){const at=g=>place(g,x,h,z);const prof=[],N=8;for(let i=N;i>=0;i--){const q=i/N*r;prof.push([Math.max(.001,q),-.055*(1-(q/r)**2)])}
 B.add('glow',at(lathe(prof,28)),{color:[.82,.84,.86],aGrp:0,tag:tag&&tag+'R'});
 B.add('glow',at(place(ball(r*.2,10,8),0,0,-.028)),{color:[1,.93,.74],aGrp:0,tag:tag&&tag+'R'});
 const dome=[];for(let i=N;i>=0;i--){const q=i/N*r;dome.push([Math.max(.001,q),.004+.017*(1-(q/r)**2)])}B.add('lens',at(lathe(dome,28)),{color:cover||[.75,.8,.84],tag:tag&&tag+'L'});
 if(bezel)B.add('trim',at(place(torus(r*1.02,.0075,6,32),0,0,.004)),{color:[.55,.56,.58],surf:[.22,1,1,1]})}
/** auxiliary rally lamp pod: bracket bar plus n round lamps */
export function lampPod(B,xs,h,z,r,shellColor){for(const x of xs){const can=[[.001,-.085],[r*.55,-.08],[r*.9,-.05],[r*1.08,-.012],[r*1.1,.006],[r*1.02,.01]];B.add('trim',place(lathe(can,28),x,h,z),{color:shellColor,surf:[.3,.35,1,1]});roundLamp(B,x,h,z,r,{tag:'pod'})}
 B.add('trim',box((xs[xs.length-1]-xs[0])+.1,.025,.035,.006),{color:[.015,.015,.017],surf:[.5,.4,1,1]});const g=B.b.trim[B.b.trim.length-1];for(let i=0;i<g.n;i++){g.pos[i*3+1]+=h-r-.018;g.pos[i*3+2]+=z-.05}}

// ───────────────────────────── exterior furniture ─────────────────────────────
export const BLACK={color:[.011,.011,.012],surf:[.55,0,1,1]},GLOSSBLK={color:[.008,.008,.009],surf:[.22,.1,1,1]},RUBBER={color:[.01,.01,.01],surf:[.85,0,1,1]},CHROME={color:[.62,.63,.65],surf:[.16,1,1,1]},ALU={color:[.3,.31,.32],surf:[.4,.85,1,1]},DARKMETAL={color:[.055,.058,.062],surf:[.5,.8,1,1]};
export function mirrorPod(B,s,x,h,z,shellColor,base){(B.pods??=[]).push({s,c:[s*x-s*.0082,h,z-.0505],w:.142,h:.088,yaw:s*.16});const g=box(.172,.118,.095,.024,2);B.add('trim',place(g,s*x,h,z,0,s*.16,0),{color:shellColor,surf:[.25,.15,1,1]});
 B.add('trim',place(box(.15,.096,.004,.0015),s*x-s*.0074,h,z-.0465,0,s*.16,0),{color:[.86,.88,.9],surf:[.025,1,0,1]});
 B.add('trim',rod([s*base[0],base[1],base[2]],[s*(x-.06),h-.02,z],.017,8),BLACK);B.add('trim',place(box(.05,.05,.1,.015),s*base[0],base[1],base[2]),BLACK)}
export function mudFlap(B,x,h,z,w,hh,color,tag){const g=box(w,hh,.012,.004);const p=g.attributes.position;for(let i=0;i<p.count;i++){const t=(hh/2-p.getY(i))/hh;p.setZ(i,p.getZ(i)-t*t*.04)}B.add('trim',place(g,x,h,z),{...(tag?{tag}:{}),color,surf:[.75,0,1,1]});
 for(const dx of[-w*.32,w*.32])B.add('trim',place(cyl(.009,.009,.008,8),x+dx,h+hh/2-.02,z-.012,PI/2),tag?{...ALU,tag}:ALU)}
export function exhaust(B,x,h,z0,z1,r){B.add('trim',rod([x,h,z0],[x,h,z1],r,14),DARKMETAL);B.add('trim',place(torus(r,r*.14,8,20),x,h,z1),CHROME);B.add('trim',place(new THREE.CircleGeometry(r*.93,18),x,h,z1-.001,0,PI),{color:[.003,.003,.003],surf:[1,0,0,.1]})}
export function antenna(B,x,h,z,len=.5){B.add('trim',place(cyl(.014,.02,.03,10),x,h+.012,z),BLACK);B.add('trim',rod([x,h+.02,z],[x,h+.02+len*.93,z-len*.37],.0028,5),DARKMETAL);B.add('trim',place(ball(.006,8,6),x,h+.02+len*.93,z-len*.37),BLACK)}
export function towEye(B,x,h,z,color=[.6,.02,.015]){const tag=z>0?'bumperF':'bumperR';B.add('trim',place(torus(.03,.009,8,18),x,h,z,PI/2),{color,surf:[.35,.3,1,1],tag});B.add('trim',place(box(.026,.014,.05,.004),x,h,z-Math.sign(z)*.04),{color,surf:[.35,.3,1,1],tag})}
/** bonnet pins */
export function pins(B,list){for(const[x,h,z]of list){B.add('trim',place(cyl(.022,.022,.006,14),x,h+.004,z),CHROME);B.add('trim',place(cyl(.006,.006,.028,8),x,h+.012,z),CHROME);B.add('trim',place(torus(.012,.0022,5,14),x,h+.024,z,0,PI/2),CHROME)}}
/** louvred vent let into a lid: dark tray + slats that follow the height field H(x,z) */
export function louvres(B,H,x0,x1,z0,z1,n,color){const tray=patch({outline:roundPoly([[x0,z0],[x1,z0],[x1,z1],[x0,z1]],.025),cell:.03,map:(x,z)=>[x,H(x,z)+.0035,z],out:()=>[0,1,0]});B.add('trim',tray,{color:[.004,.004,.005],surf:[.8,0,1,.5]});
 for(let i=0;i<n;i++){const z=z0+(z1-z0)*(i+.62)/n,d=(z1-z0)/n*.55,A=[],Bk=[];for(let k=0;k<=10;k++){const x=x0+.012+(x1-x0-.024)*k/10;A.push([x,H(x,z)+.016,z-d/2]);Bk.push([x,H(x,z+d/2)+.004,z+d/2])}B.add('trim',ribbon(A,Bk,()=>[0,1,0]),{color,surf:[.3,.2,1,1]});
  const C=A.map(p=>[p[0],p[1]-.009,p[2]]);B.add('trim',ribbon(A,C,()=>[0,0,-1]),{color:[.01,.01,.01],surf:[.6,0,1,.6]})}
 const ring=densify(roundPoly([[x0,z0],[x1,z0],[x1,z1],[x0,z1]],.025),.04,true),pts=ring.map(p=>[p[0],H(p[0],p[1]),p[1]]);B.add('trim',band(pts,pts.map(()=>[0,1,0]),.014,.006,true),{color,surf:[.3,.2,1,1]})}
/** arch: rolled lip from the body surface inwards, black wheel-well liner and inner wall */
export function archTrim(B,A,S,{z,h,R},W,sill,{lip=true,paintLip=true,xIn=.4,liner=.075,hem}={}){for(const s of[1,-1]){const pts=archPts(z,h,R,sill(z),36);
  const a=pts.map(p=>[s*W(p[0],p[1]),p[1],p[0]]),shrink=(p,k)=>{const dz=p[0]-z,dh=p[1]-h,l=Math.hypot(dz,dh);return[z+dz*(1-k/l),h+dh*(1-k/l)]};
  if(lip){const b=pts.map(p=>{const q=shrink(p,.013);return[s*(W(p[0],p[1])-.009),q[1],q[0]]}),c=pts.map(p=>{const q=shrink(p,.017);return[s*(W(p[0],p[1])-.05),q[1],q[0]]});
   const g=ribbon(a,b,(x,hh,zz)=>[s,(hh-h)*-.6,(zz-z)*-.6]);if(paintLip){B.add('paint',g,{color:[.92,.92,.92],uv:(x,hh,zz)=>A.uv(s>0?'L':'R',x,hh,zz),tag:'side'})}else B.add('trim',g,{color:hem||[.012,.012,.013],surf:[.5,.1,1,1]});
   B.add('trim',ribbon(b,c,(x,hh,zz)=>[0,h-hh,z-zz]),RUBBER)}
  const inner=pts.map(p=>{const q=shrink(p,-.012);return[s*(W(p[0],p[1])-liner),q[1],q[0]]}),deep=pts.map(p=>{const q=shrink(p,-.012);return[s*xIn,q[1],q[0]]});
  B.add('trim',ribbon(inner,deep,(x,hh,zz)=>[0,h-hh,z-zz]),{color:[.008,.008,.008],surf:[.95,0,1,.4]});
  B.add('trim',ribbon(a.map((p,i)=>[s*(W(pts[i][0],pts[i][1])-.045),(shrink(pts[i],.008))[1],shrink(pts[i],.008)[0]]),inner,(x,hh,zz)=>[0,h-hh,z-zz]),RUBBER);
  const wall=new THREE.Shape(pts.map(p=>new THREE.Vector2(p[0],p[1]))),wg=new THREE.ShapeGeometry(wall);const P=wg.attributes.position;for(let i=0;i<P.count;i++){const zz=P.getX(i),hh=P.getY(i);P.setXYZ(i,s*xIn,hh,zz)}wg.computeVertexNormals();if(wg.attributes.normal.getX(0)*s<0){const ix=wg.index.array;for(let t=0;t<ix.length;t+=3){const k=ix[t+1];ix[t+1]=ix[t+2];ix[t+2]=k}wg.computeVertexNormals()}B.add('trim',wg,{color:[.006,.006,.006],surf:[.95,0,1,.35]});
  // strut, spring and control arm seen through the spokes
  B.add('trim',rod([s*(xIn+.01),h+.02,z],[s*(xIn+.22),h-.06,z],.03,8),DARKMETAL);B.add('trim',rod([s*(xIn+.05),h+.3,z],[s*(xIn+.15),h,z],.024,8),ALU);
  const coil=[];for(let i=0;i<=48;i++){const t=i/48,a2=t*PI*2*5;coil.push([s*(xIn+.06+.09*(1-t)+Math.cos(a2)*.05),h+.07+t*.2,z+Math.sin(a2)*.05])}B.add('trim',tube(coil,.009,4,false,.04),{color:[.45,.25,.01],surf:[.35,.5,1,.6]})}}

// ───────────────────────────── wheels ─────────────────────────────
function tyreGeometry(R,w,rimR,seg=54){const hw=w/2,mid=rimR+(R-rimR)*.5;const half=[[-.8,rimR-.004],[-.92,rimR+.012],[-1.04,rimR+.034],[-1.075,mid],[-1.04,R-.036],[-.95,R-.016],[-.82,R-.003]];
 const tread=[-.72,-.66,-.62,-.56,-.4,-.3,-.26,-.2,-.06,-.03,.03,.06,.2,.26,.3,.4,.56,.62,.66,.72];const groove=x=>{const a=Math.abs(x);return(a>.56&&a<.66)||(a>.2&&a<.3)||a<.04};
 const prof=[...half.map(p=>[p[0],p[1],0]),...tread.map(x=>[x,R,groove(x)?1:2]),...half.slice().reverse().map(p=>[-p[0],p[1],0])];
 const len=[0];for(let i=1;i<prof.length;i++)len[i]=len[i-1]+Math.hypot((prof[i][0]-prof[i-1][0])*hw,prof[i][1]-prof[i-1][1]);const L=len[len.length-1];
 const pos=[],uv=[],idx=[],n=prof.length;const deep=.0105;
 for(let i=0;i<=seg;i++){const th=i/seg*PI*2,c=Math.cos(th),s=Math.sin(th),k=i%seg;for(let j=0;j<n;j++){const[fx,r0,t]=prof[j];let r=r0;const a=Math.abs(fx);
   if(t===1)r-=deep;else if(t===2){if(a>.6){if((k+(fx>0?2:0))%6<2)r-=deep*.95}else if((k+Math.round(a*9)+(fx>0?3:0))%5===0)r-=deep*.85}else if(a>.9&&r0>R-.04&&k%6<2)r-=.004;
   pos.push(fx*hw,r*c,r*s);uv.push(i/seg,len[j]/L)}}
 for(let i=0;i<seg;i++)for(let j=0;j<n-1;j++){const a=i*n+j,b=a+n,c=b+1,d=a+1;idx.push(a,b,d,d,b,c)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
 const N=g.attributes.normal;for(let j=0;j<n;j++){const a=j,b=seg*n+j;const x=N.getX(a)+N.getX(b),y=N.getY(a)+N.getY(b),z=N.getZ(a)+N.getZ(b),l=Math.hypot(x,y,z)||1;N.setXYZ(a,x/l,y/l,z/l);N.setXYZ(b,x/l,y/l,z/l)}
 // sidewall bands in texture space
 g.userData.band=[[len[1]/L,len[5]/L],[len[n-6]/L,len[n-2]/L]];return g}
function tyreTexture(band,brand,size){return canvasTex(2048,256,(g,w,h)=>{g.fillStyle='#131313';g.fillRect(0,0,w,h);for(let i=0;i<9000;i++){const x=(i*7919.3)%w,y=(i*104.71)%h;g.fillStyle=i%2?'rgba(255,255,255,.025)':'rgba(0,0,0,.18)';g.fillRect(x,y,2,2)}
  for(let k=0;k<2;k++){const[a,b]=band[k];const y0=h*(1-b),y1=h*(1-a),mid=(y0+y1)/2,H=y1-y0;g.fillStyle='rgba(255,255,255,.07)';g.fillRect(0,y0+H*.08,w,2);g.fillRect(0,y1-H*.1,w,2);
   for(let r=0;r<2;r++){g.save();g.translate(w*(r/2+.25),mid);g.scale(k?-1:1,k?-1:1);g.textAlign='center';g.textBaseline='middle';g.font=`italic 900 ${H*.46}px "Arial Black",Arial`;g.fillStyle='#d9d9d4';g.fillText(brand,-w*.07,0,w*.2);g.font=`700 ${H*.3}px Arial`;g.fillStyle='#8d8d89';g.fillText(size,w*.1,0,w*.13);g.restore()}}},{aniso:8})}
/** rim in wheel space: axle = x, outer face +x */
function rimGeometry(style,rimR,w){const B=new Bins(),hw=w/2,col=style.color,surf=[style.rough??.32,style.metal??.3,1,1];const c={color:col,surf},dk={color:[.05,.05,.052],surf:[.5,.6,1,.6]};
 const lx=prof=>{const g=new THREE.LatheGeometry(prof.map(p=>new THREE.Vector2(p[0],p[1])),48);g.rotateZ(-PI/2);return g}; // [radius, x]
 const face=hw*(style.face??.62);
 // outer flange and lip (painted), barrel (dark inside)
 B.add('trim',lx([[rimR-.03,face-.004],[rimR-.018,hw*.8],[rimR-.012,hw*.86],[rimR+.008,hw*.88],[rimR+.012,hw*.8],[rimR+.002,hw*.76]].reverse()),c); // faces the axis: the dished lip seen from outside
 B.add('trim',lx([[rimR+.002,hw*.76],[rimR-.012,hw*.5],[rimR-.012,-hw*.5],[rimR+.004,-hw*.8]]),dk);
 B.add('trim',lx([[rimR-.03,-hw*.7],[rimR-.03,face-.004]].reverse()),dk);
 if(style.rings){ // cast multi-slot face: hub disc, two rows of openings, dished towards the middle ring
  const ro=rimR-.014,rm=style.mid*rimR,n=style.spokes,sh=new THREE.Shape();sh.absarc(0,0,ro,0,PI*2,false);
  const slot=(a,r0,r1,h0,h1)=>{const pt=(r,d)=>[r*Math.cos(a)-Math.sin(a)*d,r*Math.sin(a)+Math.cos(a)*d];const q=[[r0,-h0*.5],[r0+.006,-h0],[r1-.007,-h1],[r1,-h1*.5],[r1,h1*.5],[r1-.007,h1],[r0+.006,h0],[r0,h0*.5]].map(([r,d])=>pt(r,d)).reverse(),p=new THREE.Path();q.forEach((v,i)=>i?p.lineTo(v[0],v[1]):p.moveTo(v[0],v[1]));p.closePath();return p};
  const rh=style.hub*rimR;for(let i=0;i<n;i++){const a=i/n*PI*2,w=PI/n;sh.holes.push(slot(a,rm+.008,ro-.012,(rm+.008)*w*.56,(ro-.012)*w*.58));sh.holes.push(slot(a,rh+.01,rm-.008,(rh+.01)*w*.5,(rm-.008)*w*.58))}
  const dish=curve([[0,.012],[rh,.008],[rm,-.022],[ro-.012,-.006],[ro,.002]]);
  const g=new THREE.ExtrudeGeometry(sh,{depth:.016,bevelEnabled:true,bevelSize:.0028,bevelThickness:.0035,bevelSegments:1,curveSegments:22});const p=g.attributes.position;
  // (u,v,e) -> (x=e,y=u,z=v) is a cyclic permutation, so the winding stays outward
  for(let k=0;k<p.count;k++){const u=p.getX(k),v=p.getY(k),e=p.getZ(k);p.setXYZ(k,face-.016+e+dish(Math.hypot(u,v)),u,v)}
  g.computeVertexNormals();B.add('trim',g,c)}
 // spokes
 else{const n=style.spokes,r0=.05,r1=rimR-.016,prof=[[-.5,-.02],[-.5,-.004],[-.44,.0015],[-.3,.005],[0,.0062],[.3,.005],[.44,.0015],[.5,-.004],[.5,-.02]];for(let i=0;i<n;i++){const th=i/n*PI*2,cs=Math.cos(th),sn=Math.sin(th),rows=[];
  // lofted spoke: waisted plan, crowned face, dished towards the hub and flared into the rim
  for(let j=0;j<=12;j++){const q=j/12,r=lerp(r0,r1,q),w=lerp(style.w0,style.w1,q)*(1-(style.waist??.16)*Math.sin(PI*Math.min(1,q*1.05)))+.03*Math.max(0,q-.86)/.14*style.w1*4*(style.flare??.3)+.02*Math.max(0,.16-q);const x0=face-.004+style.dish*(1-q)*(1-q)-style.sag*Math.sin(PI*q);rows.push(prof.map(([u,e])=>{const t=u*w;return[x0+e,r*cs-t*sn,r*sn+t*cs]}))}
  B.add('trim',gridSurface(rows,()=>[1,0,0]),c)}}
 // hub, cap, nuts, ring behind the spokes
 const hx=face+style.dish;B.add('trim',lx([[.001,hx+.004],[.05,hx+.002],[.066,hx-.006],[.07,hx-.03],[.07,face-.05]].reverse()),c);
 B.add('trim',lx([[.001,hx+.016],[.018,hx+.015],[.027,hx+.009],[.029,hx]].reverse()),{color:style.cap,surf:[.25,.8,1,1]});
 for(let i=0;i<5;i++){const a=i/5*PI*2+.3;const g=cyl(.0085,.0095,.02,6);g.rotateZ(PI/2);B.add('trim',place(g,hx+.008,Math.cos(a)*.047,Math.sin(a)*.047),{color:[.45,.45,.47],surf:[.25,1,1,1]})}
 B.add('trim',lx([[rimR-.03,face-.03],[rimR-.018,face-.008],[rimR-.012,face+.004]].reverse()),c);
 if(style.bolts)for(let i=0;i<style.bolts;i++){const a=i/style.bolts*PI*2+.07;const g=cyl(.0055,.0055,.008,6);g.rotateZ(PI/2);B.add('trim',place(g,hw*.87,Math.cos(a)*(rimR-.006),Math.sin(a)*(rimR-.006)),CHROME)}
 // valve stem
 B.add('trim',rod([hw*.62,rimR-.03,.012],[hw*.86,rimR-.012,.012],.0045,6),BLACK);
 return B.merge('trim')}
function discGeometry(r){const B=new Bins();const g=new THREE.LatheGeometry([[r*.42,-.014],[r,-.014],[r,-.005],[r*.5,-.005],[r*.5,.005],[r,.005],[r,.014],[r*.42,.014],[r*.42,.04],[.04,.04]].map(p=>new THREE.Vector2(p[0],p[1])),48).rotateZ(-PI/2);B.add('trim',g,{color:[.11,.11,.115],surf:[.42,.85,1,.75]});
 for(let i=0;i<20;i++){const a=i/20*PI*2;B.add('trim',place(box(.01,r*.42,.008),0,Math.cos(a)*r*.74,Math.sin(a)*r*.74,a+.35),{color:[.03,.03,.03],surf:[.7,.5,1,.6]});if(i%2===0){const h=cyl(.0065,.0065,.03,8);h.rotateZ(PI/2);B.add('trim',place(h,0,Math.cos(a+.1)*r*.82,Math.sin(a+.1)*r*.82),{color:[.004,.004,.004],surf:[.9,0,0,.5]})}}return B.merge('trim')}
function caliperGeometry(r,color){const B=new Bins();const sh=new THREE.Shape();const a0=-.62,a1=.62;sh.absarc(0,0,r+.02,a0,a1,false);sh.absarc(0,0,r*.58,a1,a0,true);const g=new THREE.ExtrudeGeometry(sh,{depth:.06,bevelEnabled:true,bevelSize:.006,bevelThickness:.006,bevelSegments:2,curveSegments:14});
 const p=g.attributes.position;for(let i=0;i<p.count;i++){const u=p.getX(i),v=p.getY(i),e=p.getZ(i);p.setXYZ(i,e-.03,v,-u)}g.computeVertexNormals();B.add('trim',mirrorFix(g),{color,surf:[.3,.45,1,.8]});return B.merge('trim')}
function mirrorFix(g){return g} // extrusion above keeps a right handed frame

// ───────────────────────────── cockpit ─────────────────────────────
const INT=(color,r=.8,m=0,o=.55)=>({color,surf:[r,m,0,o],tag:'int'});
function seat(B,x,h,z,cloth,shell){const rb=(w,hh,d,px,ph,pz,rx=0,r=.035,c=cloth,ry=0)=>B.add('trim',place(box(w,hh,d,r,2),x+px,h+ph,z+pz,rx,ry,0),c);
 rb(.34,.085,.42,0,0,.02,-.1);rb(.085,.12,.44,.185,.035,.02,-.1,.04,shell);rb(.085,.12,.44,-.185,.035,.02,-.1,.04,shell);
 rb(.3,.56,.07,0,.33,-.23,-.2,.03);rb(.085,.5,.14,.19,.3,-.2,-.2,.04,shell);rb(.085,.5,.14,-.19,.3,-.2,-.2,.04,shell);
 rb(.13,.2,.075,.165,.62,-.29,-.16,.035,shell);rb(.13,.2,.075,-.165,.62,-.29,-.16,.035,shell);rb(.24,.11,.06,0,.72,-.325,-.14,.028);
 rb(.42,.58,.05,0,.34,-.285,-.2,.02,shell)}
function crew(B,x,hH,z,suit,helmet,stripe,belt,passenger){
 // torso, hips, legs
 B.add('trim',place(box(.34,.4,.2,.095,2),x,hH-.3,z-.085,-.17),INT(suit,.82,0,.6));B.add('trim',place(box(.4,.14,.17,.07,2),x,hH-.155,z-.105,-.17),INT(suit,.82,0,.62));
 B.add('trim',place(box(.3,.16,.24,.07,2),x,hH-.54,z-.02),INT(suit,.85,0,.45));
 for(const s of[1,-1]){const hip=[x+s*.09,hH-.55,z+.02],knee=[x+s*.11,hH-.47,z+.38],foot=[x+s*.1,hH-.76,z+.66];B.add('trim',rod(hip,knee,.072,10),INT(suit,.85,0,.4));B.add('trim',place(ball(.072,10,8),...knee),INT(suit,.85,0,.4));B.add('trim',rod(knee,foot,.055,10),INT(suit,.85,0,.35));B.add('trim',place(box(.095,.075,.19,.03),foot[0],foot[1]-.02,foot[2]+.04,-.3),INT([.015,.015,.016],.7,0,.35));
  B.add('trim',place(ball(.066,12,9),x+s*.19,hH-.155,z-.105),INT(suit,.82,0,.62))}
 B.add('trim',rod([x,hH-.14,z-.09],[x,hH-.04,z-.055],.05,10),INT([.03,.03,.033],.9));
 // full-face-ish open helmet with visor, HANS posts and boom microphone
 const hz=z-.035;B.add('trim',place(ball(.128,20,13),x,hH+.015,hz,0,0,0,.95,1,1.06),INT(helmet,.18,.1,.75));
 B.add('trim',place(ball(.1295,24,6,PI*.22,PI*.56,PI*.37,PI*.22),x,hH+.015,hz,0,0,0,.955,1,1.065),INT([.012,.016,.022],.06,.7,.8));
 B.add('trim',place(ball(.129,28,3,0,PI*2,PI*.3,PI*.055),x,hH+.015,hz,0,0,0,.955,1,1.066),INT(stripe,.25,.1,.75));
 B.add('trim',place(torus(.098,.014,8,24,PI),x,hH-.052,hz+.012,PI/2),INT(helmet,.2,.1,.7));
 for(const s of[1,-1]){B.add('trim',place(cyl(.022,.022,.012,12),x+s*.121,hH-.005,hz-.005,0,0,PI/2),INT([.35,.36,.38],.3,.9,.7));B.add('trim',tube([[x+s*.075,hH-.15,z-.03],[x+s*.085,hH-.235,z+.02],[x+s*.07,hH-.36,z+.035],[x+s*.045,hH-.5,z+.06]],.019,6),INT(belt,.8,0,.6))}
 B.add('trim',tube([[x+.118,hH-.02,hz+.01],[x+.095,hH-.07,hz+.1],[x+.02,hH-.075,hz+.14]],.006,5),INT([.01,.01,.01],.6))
 if(passenger){ // pace-note book held on the lap
  B.add('trim',place(box(.2,.014,.15,.004),x,hH-.37,z+.24,-.75),INT([.55,.53,.45],.85,0,.6));B.add('trim',place(box(.19,.006,.14,.002),x,hH-.362,z+.236,-.75),INT([.7,.69,.62],.9,0,.65));
  for(let i=0;i<7;i++)B.add('trim',place(box(.14,.0015,.005),x-.01,hH-.358-i*.0128,z+.2+i*.0148,-.75),INT([.02,.03,.12],.9,0,.6));
  for(const s of[1,-1]){const sh=[x+s*.19,hH-.17,z-.1],el=[x+s*.22,hH-.4,z+.02],ha=[x+s*.09,hH-.38,z+.22];B.add('trim',rod(sh,el,.05,8),INT(suit,.83,0,.6));B.add('trim',place(ball(.05,10,8),...el),INT(suit,.83,0,.6));B.add('trim',rod(el,ha,.04,8),INT(suit,.83,0,.6));B.add('trim',place(ball(.038,10,8),...ha),INT([.02,.02,.022],.7))}}}
/** canvas with the instrument faces, mapped on two quads in the binnacle */
function gaugeTexture(o,emit=false){return canvasTex(1024,384,(g,w,h)=>{g.fillStyle=emit?'#000000':o.panel;g.fillRect(0,0,w,h);const dial=(cx,cy,r,max,step,label,red)=>{g.fillStyle=emit?'#040406':'#07080a';g.beginPath();g.arc(cx,cy,r,0,7);g.fill();g.strokeStyle=emit?'#1a1c20':'#6a6e73';g.lineWidth=7;g.stroke();g.strokeStyle=o.ink;g.fillStyle=o.ink;g.textAlign='center';g.textBaseline='middle';
   for(let v=0;v<=max;v+=step/2){const a=PI*.75+PI*1.5*v/max,maj=Math.abs(v%step)<1e-6;g.lineWidth=maj?6:3;g.strokeStyle=red&&v>=red?'#ff3020':o.ink;g.beginPath();g.moveTo(cx+Math.cos(a)*r*.82,cy+Math.sin(a)*r*.82);g.lineTo(cx+Math.cos(a)*r*(maj?.66:.73),cy+Math.sin(a)*r*(maj?.66:.73));g.stroke();if(maj){g.font=`bold ${r*.16}px Arial`;g.fillText(String(v),cx+Math.cos(a)*r*.5,cy+Math.sin(a)*r*.5)}}
   g.font=`bold ${r*.115}px Arial`;g.fillText(label,cx,cy+r*.66)};
  dial(470,192,178,9,1,'x1000 r/min',7.2);dial(160,222,130,240,40,'km/h');dial(745,142,92,3,1,'BOOST bar');dial(885,282,78,130,40,'水温 °C',110);
  g.font='bold 25px "Microsoft YaHei",Arial';g.fillStyle=o.ink;g.textAlign='center';g.fillText('油压',920,70);g.font='bold 19px "Microsoft YaHei",Arial';g.fillText('TIANSHAN CORSE',712,300);for(const[x,c]of[[645,'#1fae52'],[690,'#ff9d00'],[735,'#d8261c'],[780,'#2b7de0']]){g.fillStyle=c;g.beginPath();g.arc(x,345,13,0,7);g.fill()}})}
export function steeringWheel(o){const B=new Bins();const rim={color:[.034,.033,.034],surf:[.82,0,0,.75]},met={color:o.spoke||[.03,.03,.033],surf:[.35,.7,0,.7]};
 B.add('trim',torus(o.r,.0165,12,48),rim);B.add('trim',place(torus(o.r,.0172,10,6,.16),0,0,0,0,0,PI/2-.08),{color:o.mark,surf:[.6,0,0,.8]});
 for(const a of[PI*1.02,-PI*.02,-PI/2]){const g=box(o.r*.88,a===-PI/2?.05:.042,.012,.004);B.add('trim',place(g,Math.cos(a)*o.r*.5,Math.sin(a)*o.r*.5,-.018,0,0,a),met);for(const t of[.42,.68])B.add('trim',place(cyl(.009,.009,.014,10),Math.cos(a)*o.r*t,Math.sin(a)*o.r*t,-.016,PI/2),{color:[.004,.004,.004],surf:[.9,0,0,.5]})}
 B.add('trim',place(cyl(.048,.052,.03,24),0,0,-.02,PI/2),met);B.add('trim',place(cyl(.027,.030,.016,40),0,0,.001,PI/2),{color:[.016,.016,.018],surf:[.34,.3,0,.8]});B.add('trim',place(torus(.0262,.0016,8,40),0,0,.0092),{color:[.62,.62,.64],surf:[.22,1,0,.9]});B.add('trim',place(cyl(.0245,.0245,.002,40),0,0,.0092,PI/2),{color:o.hub,surf:[.3,.55,0,.8]});for(const[x,y,q,c]of[[-.0055,-.003,.0125,[.82,.83,.85]],[.0075,-.005,.0095,o.mark]])B.add('trim',place(cyl(q,q,.0016,3).rotateY(PI),x,y,.0108,PI/2,0,0),{color:c,surf:[.3,.5,0,.9]});B.add('trim',place(box(.032,.0022,.0016),0,-.0125,.0108),{color:[.82,.83,.85],surf:[.3,.5,0,.9]});
 for(let i=0;i<6;i++){const a=i/6*PI*2;B.add('trim',place(cyl(.0042,.0042,.008,8),Math.cos(a)*.038,Math.sin(a)*.038,-.004,PI/2),{color:[.5,.5,.52],surf:[.3,1,0,.8]})}
 B.add('trim',place(box(.018,.018,.012,.004),.085,-.008,-.008),{color:[.6,.03,.02],surf:[.4,.2,0,.8]});B.add('trim',place(cyl(.02,.024,.12,14),0,0,-.095,PI/2),{color:[.03,.03,.032],surf:[.6,.4,0,.5]});
 return B.merge('trim')}

/** furnish the cabin. o: {x,eyeH,eyeZ, floor, wx (half width), fire (firewall z), back (rear bulkhead z), dash:[[z,h],…], wheel:[x,h,z,r,tilt], cage colour, seat colours, crew colours} */
export function cockpit(B,A,o){const{wx,floor,fire,back}=o;const dx=o.x;
 const slab=(w,h,d,x,y,z,mat,r=0,rx=0,ry=0,rz=0)=>B.add('trim',place(box(w,h,d,r),x,y,z,rx,ry,rz),mat);
 slab(wx*2,.02,fire-back,0,floor,(fire+back)/2,INT([.03,.031,.033],.85,.1,.3));slab(.2,.17,fire-back-.55,0,floor+.07,(fire+back)/2+.2,INT([.05,.052,.055],.6,.4,.35),.05);
 slab(wx*2,.6,.02,0,floor+.3,fire,INT([.035,.036,.038],.8,.2,.28));slab(wx*2,.5,.02,0,floor+.25,back,INT([.04,.04,.042],.85,.1,.35));slab(wx*2,.02,.42,0,floor+.5,back-.2,INT([.05,.05,.053],.85,.1,.45));
 // footwell heel plates
 for(const x of[dx,-dx]){slab(.42,.012,.36,x,floor+.017,fire-.33,INT([.2,.2,.19],.45,.8,.45));for(let i=0;i<5;i++)slab(.34,.008,.022,x,floor+.026,fire-.46+i*.065,INT([.02,.02,.02],.9,0,.3))}
 // dashboard: extruded section, dark crinkle paint
 const sh=new THREE.Shape(o.dash.map(p=>new THREE.Vector2(p[0],p[1])));const dg=new THREE.ExtrudeGeometry(sh,{depth:wx*2-.05,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:2,curveSegments:4});
 const p=dg.attributes.position;for(let i=0;i<p.count;i++){const z=p.getX(i),h=p.getY(i),e=p.getZ(i);p.setXYZ(i,wx-.025-e,h,z)}dg.computeVertexNormals();B.add('trim',dg,INT([.016,.016,.018],.86,0,.55));
 const dTop=Math.max(...o.dash.map(q=>q[1])),dRear=Math.min(...o.dash.map(q=>q[0]));
 // demister slots, passenger grab detail, door-side vents
 for(let i=0;i<9;i++)slab(.09,.006,.018,-.5+i*.125,dTop+.008,dRear+.2,INT([.003,.003,.003],.9,0,.2));
 for(const x of[-wx+.14,wx-.09]){B.add('trim',place(torus(.045,.008,8,24),x,dTop-.09,dRear-.012),INT([.04,.04,.043],.5,.3,.6));for(let i=-2;i<=2;i++)slab(.075,.005,.01,x,dTop-.09+i*.015,dRear-.006,INT([.01,.01,.01],.6,.2,.4))}
 // instrument binnacle with hood
 const[gx,gh,gz,gw,ghh]=o.cluster;slab(gw+.05,ghh+.04,.09,gx,gh,gz+.052,INT([.02,.02,.022],.8,0,.6),.02);
 {const hood=[];for(let i=0;i<=16;i++){const t=i/16,x=gx-(gw/2+.035)+t*(gw+.07);hood.push([x,gh+ghh/2+.018+.014*Math.sin(t*PI),gz+.05])}B.add('trim',ribbon(hood,hood.map(q=>[q[0],q[1]+.004,gz-.035]),()=>[0,1,0]),INT([.014,.014,.015],.85,0,.6));B.add('trim',ribbon(hood.map(q=>[q[0],q[1]-.008,q[2]]),hood.map(q=>[q[0],q[1]-.004,gz-.035]),()=>[0,-1,0]),INT([.008,.008,.009],.9,0,.4))}
 {const q=new THREE.PlaneGeometry(gw,ghh);B.add('gauge',place(q,gx,gh,gz,0,PI,0),{tag:'int'})}
 // centre console with switch bank, fuse panel and warning lamps
 slab(.34,.2,.06,-.02,dTop-.17,dRear-.022,INT([.028,.029,.031],.4,.6,.6),.012,.12);
 for(let r=0;r<2;r++)for(let i=0;i<6;i++){const x=-.15+i*.052,y=dTop-.13-r*.065;B.add('trim',place(cyl(.008,.008,.012,10),x,y,dRear-.058,PI/2),INT([.55,.56,.58],.25,1,.7));slab(.007,.026,.007,x,y+.008,dRear-.072,INT([.4,.4,.42],.3,.9,.7),0,.5);slab(.02,.008,.004,x,y-.024,dRear-.054,INT([[.6,.6,.55],[.6,.05,.03],[.65,.4,.02],[.05,.3,.6]][(i+r)%4],.7,0,.7))}
 // fasteners, panel joints, fuse row and the loom under the console
 {const fslab=(w,h,d,x,y,z,mat,r=0,rx=0,ry=0,rz=0)=>B.add('fine',place(box(w,h,d,r),x,y,z,rx,ry,rz),mat),ALU2=INT([.5,.51,.53],.32,.95,.7),GR=INT([.003,.003,.003],.95,0,.3);
  for(const x of[-wx+.05,-wx+.24,-.27,.17,.23,wx-.05])for(const y of[dTop-.05,dTop-.165]){B.add('fine',place(cyl(.007,.007,.004,16),x,y,dRear-.003,PI/2),ALU2);fslab(.009,.0016,.002,x,y,dRear-.0055,GR,0,0,0,x*7)}
  for(const x of[-.225,.2])fslab(.003,.17,.003,x,dTop-.11,dRear-.0015,GR);fslab(wx*2-.04,.003,.003,0,dTop-.035,dRear-.0015,GR);
  for(let i=0;i<8;i++)fslab(.012,.016,.008,-.115+i*.027,dTop-.246,dRear-.054,INT([[.5,.03,.02],[.55,.36,.02],[.03,.14,.5],[.5,.5,.46]][i%4],.45,0,.8),.002);
  const lp=[[-.15,dTop-.27,dRear-.02],[-.06,dTop-.305,dRear-.045],[.06,dTop-.30,dRear-.05],[.19,dTop-.25,dRear-.03]];B.add('fine',tube(lp,.0085,9,false,.02),INT([.012,.012,.013],.8,0,.6));
  for(const[o,c]of[[.010,[.45,.02,.02]],[-.009,[.55,.4,.02]],[.003,[.03,.1,.42]]])B.add('fine',tube(lp.map((p,i)=>[p[0],p[1]-.009+o*Math.sin(i*2.2),p[2]-.007+o*.4]),.0022,5,false,.02),INT(c,.5,0,.7));for(const p of lp.slice(1,3))fslab(.004,.025,.025,p[0],p[1]-.002,p[2],INT([.7,.71,.72],.5,0,.7),.002)}
 // co-driver trip computer and map light on a stalk
 slab(.2,.11,.07,-dx-.02,dTop-.03,dRear-.02,INT([.03,.03,.033],.45,.4,.6),.014);for(let i=0;i<5;i++)slab(.018,.012,.008,-dx-.07+i*.025,dTop-.062,dRear-.057,INT([.5,.5,.48],.6,.2,.7),.003);
 B.add('trim',tube([[-wx+.1,dTop,dRear+.04],[-wx+.16,dTop+.07,dRear-.02],[-wx+.24,dTop+.08,dRear-.09]],.008,6),INT([.03,.03,.03],.5,.4,.6));B.add('trim',place(cyl(.02,.014,.035,12),-wx+.25,dTop+.075,dRear-.1,1.2),INT([.02,.02,.02],.4,.3,.6));
 // steering column, stalks, pedals
 const[wxh,wh,wz]=o.wheel;B.add('trim',rod([wxh,wh-.04,wz+.09],[wxh,wh-.2,wz+.33],.028,10),INT([.03,.03,.033],.6,.3,.45));for(const s of[1,-1])B.add('trim',rod([wxh,wh-.02,wz+.07],[wxh+s*.16,wh+.01,wz+.03],.009,8),INT([.012,.012,.012],.6,0,.55));

 // the lever, handbrake and pedals are worked by the driver and live in crew.js
 const lev=[.075,floor+.15,o.eyeZ+.34];slab(.13,.05,.30,.09,floor+.155,o.eyeZ+.28,INT([.18,.19,.2],.35,.9,.4),.012);
 B.cab={...o,shift:{base:lev,top:[.105,wh+.035,o.eyeZ+.385]},hb:{base:[.115,floor+.15,o.eyeZ+.18],top:[.155,wh-.155,o.eyeZ+.245]},pedalZ:fire-.13};
 // seats and crew
 for(const[x,pas]of[[dx,false],[-dx,true]]){const sh=o.eyeH,z=o.eyeZ-(pas?.08:0),eh=sh-(pas?.03:0);seat(B,x,eh-.725,z-.035,INT(o.seat,.95,0,.5),INT(o.shell,.5,.1,.55))}
 // extinguisher and helmet-net pouches
 B.add('trim',place(cyl(.065,.065,.34,18),-dx,floor+.09,o.eyeZ+.46,0,0,PI/2),INT([.45,.015,.01],.25,.35,.55));for(const s of[1,-1])B.add('trim',place(torus(.068,.008,6,20),-dx+s*.1,floor+.09,o.eyeZ+.46,0,PI/2),INT([.3,.31,.33],.3,1,.5));B.add('trim',place(cyl(.02,.02,.05,10),-dx+.2,floor+.09,o.eyeZ+.46,0,0,PI/2),INT([.05,.05,.05],.4,.6,.5));
 // roll cage
 const c=INT(o.cage,.34,.45,.6),r=.022,T=(pts,rr=r)=>B.add('trim',tube(pts,rr,8,false,.05),c);const k=o.cagePts;
 for(const s of[1,-1]){const M=p=>[s*p[0],p[1],p[2]];T([M(k.aFoot),M(k.aBend),M(k.aTop),M(k.roofMid),M(k.bTop)]);T([M(k.bFoot),M(k.bBend),M(k.bTop)]);T([M(k.bTop),M(k.rear)]);T([M(k.aBend),M(k.bFoot)],.019);T([M(k.aFoot),M(k.bBend)],.019);T([M(k.aBend),M([k.aBend[0]-.015,(k.aBend[1]+k.aTop[1])/2-.06,k.aBend[2]+.04])],.017);
  const low=(p,f)=>[s*(p[0]-.012*f),p[1]-.024*f,p[2]];B.add('trim',tube([M(k.aBend),low(k.aTop,.8),low(k.roofMid,1),low(k.bTop,1)],.0275,12,false,.07),INT([.013,.013,.014],.95,0,.5));
  for(const[p,q]of[[k.aBend,k.aTop],[k.bTop,k.roofMid]]){const a=M(p),b=M(q),l=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),e=a.map((v,i)=>v+(b[i]-v)*.022/l);B.add('trim',rod(a,e,.0335,12),INT([.03,.03,.032],.5,0,.5));B.add('trim',place(ball(.0335,12,8),...a),INT([.03,.03,.032],.5,0,.5))}
  {const o1=(p,f=0)=>[s*(p[0]+.020-.02*f),p[1]-.002-.026*f,p[2]+.018],o2=(p,f=0)=>[s*(p[0]+.004-.01*f),p[1]+.002-.03*f,p[2]+.030];for(const f of[o1,o2])B.add('trim',tube([f(k.aBend),f(k.aTop,1)],.030,8,false,.08),INT([.012,.012,.013],.92,0,.4));B.add('trim',place(ball(.060,10,8),s*(k.aTop[0]+.010),k.aTop[1]-.034,k.aTop[2]+.026),INT([.012,.012,.013],.92,0,.4))}}
 const X=p=>[[p[0],p[1],p[2]],[0,p[1]+.012,p[2]],[-p[0],p[1],p[2]]];T(X(k.aTop));T(X(k.bTop));T([[k.bTop[0],k.bTop[1],k.bTop[2]],[-k.bFoot[0],k.bFoot[1],k.bFoot[2]]]);T([[-k.bBend[0],k.bBend[1],k.bBend[2]],[k.bBend[0],k.bBend[1],k.bBend[2]]]);T([[k.rear[0],k.rear[1],k.rear[2]],[-k.bTop[0],k.bTop[1],k.bTop[2]]],.019);
 // door cards with armrest, pull strap and net
 for(const s of[1,-1]){const x=s*(wx+.012);slab(.025,o.card-floor,o.cardZ0-o.cardZ1,x,(o.card+floor)/2,(o.cardZ0+o.cardZ1)/2,INT([.045,.046,.049],.6,.35,.4),.008);slab(.022,o.card-floor-.08,fire-o.cardZ0+.06,x,(o.card+floor-.08)/2,(fire+o.cardZ0)/2+.01,INT([.014,.014,.015],.92,0,.4),.004);slab(.06,.035,.36,x-s*.03,o.card-.2,(o.cardZ0+o.cardZ1)/2,INT([.012,.012,.012],.9,0,.45),.014);slab(.012,.03,.16,x-s*.022,o.card-.09,o.cardZ0-.3,INT(o.belt,.8,0,.6),.004);
  slab(.035,.04,o.cardZ0-o.cardZ1,x,o.card+.012,(o.cardZ0+o.cardZ1)/2,INT([.012,.012,.013],.8,0,.5),.012)}
 // padding on the tube over the windscreen, and what the live parts of the cabin need to know (cabin.js)
 B.add('trim',tube(X([k.aTop[0],k.aTop[1]+.003,k.aTop[2]]),.0275,12,false,.05),INT([.013,.013,.014],.95,0,.5));for(const q of[-.42,-.14,.14,.42])B.add('trim',place(cyl(.0287,.0287,.012,14),q,k.aTop[1]+.015*(1-Math.abs(q)/.55),k.aTop[2],0,0,PI/2),INT([.03,.03,.032],.5,0,.5));
 B.cab.live={radio:{c:[-.043,dTop-.038,dRear-.066],w:.156,h:.04,rx:-.06,yaw:.34},mirror:{c:[.135,o.mirror[0]-.014,o.mirror[1]-.02],w:.225,h:.057},trip:{c:[-dx-.02,dTop-.014,dRear-.0565],w:.15,h:.056},legend:{c:[-.02,dTop-.17,dRear-.0546],w:.33,h:.19,rx:-.12,cols:6,rows:2,x0:-.13,y0:.0045,dx:.052,dy:.065},glow:{dash:[[o.cluster[0],o.cluster[1],o.cluster[2]-.05],o.dashGlow||'#ffb060',.004],trip:[[-dx-.02,dTop,dRear-.1],'#7dffa8',.002],map:[[-wx+.25,dTop+.06,dRear-.14],'#ffe2b0',.014]}};
}

/** unit sleeve along +Y: tapered towards the cuff, with soft cloth folds */
function sleeveGeometry(){const p=[];for(let i=0;i<=16;i++){const t=i/16,e=Math.min(1,Math.sqrt(Math.max(0,1-((t-.5)/.5)**10)));p.push(new THREE.Vector2(Math.max(.0005,(.5-.13*t)*e*(1+.018*Math.sin(t*37)+.016*Math.sin(t*61+1))),t-.5))}const g=new THREE.LatheGeometry(p,14),P=g.attributes.position;for(let i=0;i<P.count;i++){const a=Math.atan2(P.getZ(i),P.getX(i)),y=P.getY(i),k=1+.03*Math.sin(a*3+y*23);P.setX(i,P.getX(i)*k);P.setZ(i,P.getZ(i)*k)}g.computeVertexNormals();return g}
/** closed fist around the rim: x along the rim, y away from the hub, z towards the driver */
function gloveGeometry(){const B=new Bins(),o={color:[1,1,1]};for(let i=0;i<4;i++){const x=-.033+i*.022,pts=[];for(let j=0;j<=5;j++){const a=1.35-j/5*4.3;pts.push([x+.002*Math.sin(j),Math.cos(a)*.0275,Math.sin(a)*.0275])}B.add('trim',tube(pts,.0112,6,false,.011),o)}
 B.add('trim',place(box(.092,.05,.034,.015,2),0,.03,.03,.5),o);B.add('trim',tube([[-.04,.03,.04],[-.052,.012,.034],[-.046,-.012,.024],[-.03,-.024,.014]],.0118,6,false,.011),o);B.add('trim',place(cyl(.032,.036,.045,14),0,.05,.052,.95),o);return B.merge('trim')}

// ───────────────────────────── CarVisual ─────────────────────────────
const UP=new V3(0,1,0),ZAX=new V3(0,0,1),XAX=new V3(1,0,0),YAX=UP;
/** turn filled bins into the object the game drives. def: see delta.js / impreza.js */
export function assemble(ctx,spec,B,A,def){
 const cg=spec.cgH,zOff=spec.wheelbase*(.5-spec.weightF),R=spec.wheelR,drop=def.drop||0,by=cg+drop,U=weatherUniforms(cg);U.uGeo.value.set(def.axle+zOff,-def.axle+zOff,def.zTail+zOff,by);U.uMud.value.set(def.mud||0x6a5338);
 const root=new THREE.Group();root.name='car-'+spec.id;const textures=[],materials=[],meshes={};const reg=(m,t)=>{materials.push(m);if(t)textures.push(t);return m};
 const atlas=A.texture();textures.push(atlas);const meshTex=meshTexture();textures.push(meshTex);const gaugeTex=gaugeTexture(def.gauge);const gaugeEmitTex=gaugeTexture(def.gauge,true);textures.push(gaugeTex,gaugeEmitTex);
 const mats={paint:reg(paintMaterial(atlas,U)),trim:reg(trimMaterial(U)),glow:reg(glowMaterial(U)),mesh:reg(meshMaterial(meshTex)),lens:reg(lensMaterial()),glass:reg(glassMaterial(U)),
  gauge:reg(new THREE.MeshStandardMaterial({map:gaugeTex,emissive:0xffffff,emissiveMap:gaugeEmitTex,emissiveIntensity:.12,roughness:.42,metalness:0})),
  decal:def.decal?reg(new THREE.MeshPhysicalMaterial({map:def.decal,transparent:false,alphaTest:.45,roughness:.3,clearcoat:1,side:THREE.FrontSide}),def.decal):null};
 for(const[key,cast,order]of[['paint',true,0],['trim',true,0],['glow',false,0],['mesh',false,0],['gauge',false,0],['decal',false,4],['lens',false,2],['glass',false,3]]){const g=B.merge(key,-by,zOff);if(!g||!mats[key])continue;const m=new THREE.Mesh(g,mats[key]);m.name=key;m.castShadow=cast;m.receiveShadow=key!=='glass'&&key!=='lens';m.renderOrder=order;root.add(m);meshes[key]=m}
 const V=(x,h,z)=>new V3(x,h-by,z+zOff),Vw=(x,h,z)=>new V3(x,h-cg,z+zOff);
 // ── wheels (instanced: 4 tyres, rims, discs, calipers)
 const rimR=def.rim.r,tg=tyreGeometry(R,spec.tireW,rimR),tyreTex=tyreTexture(tg.userData.band,def.tyre.brand,def.tyre.size);textures.push(tyreTex);
 const tyreMat=reg(new THREE.MeshStandardMaterial({map:tyreTex,roughness:.82,metalness:0,envMapIntensity:.6}));tyreMat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,U);sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vTy;').replace('#include <begin_vertex>','#include <begin_vertex>\nvTy=position;');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform float uDirt,uSnowC,uWetC;uniform vec3 uMud;varying vec3 vTy;'+NOISE).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
  {float n=kn(vTy*21.),n2=kn(vTy*67.+3.);float rr=length(vTy.yz);float tread=smoothstep(${(R-.04).toFixed(3)},${(R-.005).toFixed(3)},rr);
  float mud=clamp(smoothstep(1.05-uDirt*1.15,1.3-uDirt,n*.6+n2*.4+tread*.22),0.,1.)*step(.01,uDirt);diffuseColor.rgb=mix(diffuseColor.rgb,uMud*(.45+.55*n2),mud*.9);
  float sn=smoothstep(1.0-uSnowC*.8,1.25-uSnowC*.7,n*.5+n2*.5+tread*.1)*step(.01,uSnowC);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.75,.82),sn*.85);
  roughnessFactor=mix(roughnessFactor,.35,uWetC*(1.-mud));diffuseColor.rgb*=1.-uWetC*.3;}`)};tyreMat.customProgramCacheKey=()=>'kitb-tyre'+R;
 const inst=(geo,mat,n=4,name)=>{const m=new THREE.InstancedMesh(geo,mat,n);m.name=name;m.castShadow=m.receiveShadow=true;m.frustumCulled=false;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(m);meshes[name]=m;return m};
 const tyres=inst(tg,tyreMat,4,'tyres'),rims=inst(rimGeometry(def.rim,rimR,spec.tireW),mats.trim,4,'rims');
 const discR=Math.min(def.discR||.15,rimR-.035),dg=discGeometry(discR),glowAttr=new THREE.InstancedBufferAttribute(new Float32Array(4),1);glowAttr.setUsage(THREE.DynamicDrawUsage);dg.setAttribute('aHot',glowAttr);
 const discMat=reg(trimMaterial(U));{const prev=discMat.onBeforeCompile;discMat.onBeforeCompile=(sh,r)=>{prev(sh,r);sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute float aHot;varying float vHot;varying float vRad;').replace('#include <begin_vertex>','#include <begin_vertex>\nvHot=aHot;vRad=length(position.yz);');
   sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying float vHot;varying float vRad;').replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>\n{float ring=smoothstep(${(discR*.45).toFixed(3)},${(discR*.62).toFixed(3)},vRad);totalEmissiveRadiance+=vec3(2.6,.55,.06)*vHot*vHot*ring;}`)};discMat.customProgramCacheKey=()=>'kitb-disc'+discR}
 const discs=inst(dg,discMat,4,'discs'),calipers=inst(caliperGeometry(discR,def.caliper),mats.trim,4,'calipers');
 // ── steering wheel, arms, needles, wipers
 const[sx,sh,sz,sr,tilt]=def.steer.pos;const steerRoot=new THREE.Group();steerRoot.position.copy(V(sx,sh,sz));const ax=new V3(-1,0,0),ay=new V3(0,Math.cos(tilt),Math.sin(tilt)),az=new V3(0,Math.sin(tilt),-Math.cos(tilt));
 steerRoot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax,ay,az));const wheelMesh=new THREE.Mesh(steeringWheel({r:sr,...def.steer}),mats.trim);wheelMesh.name='steering';wheelMesh.receiveShadow=wheelMesh.castShadow=true;steerRoot.add(wheelMesh);root.add(steerRoot);meshes.steering=wheelMesh;
 const unit=(g,color,surf)=>{const n=g.attributes.position.count,c=new Float32Array(n*3),s=new Float32Array(n*4);for(let i=0;i<n;i++){c.set(color,i*3);s.set(surf,i*4)}g.setAttribute('color',new THREE.BufferAttribute(c,3));g.setAttribute('surf',new THREE.BufferAttribute(s,4));return g};

 const ng=box(.007,1,.003);ng.translate(0,.42,0);{const n=ng.attributes.position.count,c=new Float32Array(n*3),a=new Float32Array(n);for(let i=0;i<n;i++){c.set([1,.32,.04],i*3);a[i]=4}ng.setAttribute('color',new THREE.BufferAttribute(c,3));ng.setAttribute('aGrp',new THREE.BufferAttribute(a,1))}
 const needles=inst(ng,mats.glow,2,'needles');needles.castShadow=false;
 const wg=box(1,.011,.01);const wipers=def.wipers?inst(unit(wg,[.012,.012,.013],[.45,.3,1,1]),mats.trim,4,'wipers'):null;
 // ── anchors
 const anchors={exhaust:def.exhaust.map(p=>V(...p)),headlights:def.headlights.map(p=>V(...p)),taillights:def.taillights.map(p=>V(...p)),driver:V(def.eye[0],def.eye[1],def.eye[2]+.02),hood:V(...def.hood),wheelcam:V(spec.trackF/2+.42,R+.2,.15)};
 // ── damage bookkeeping
 const deform=[];for(const k of['paint','trim','glow','mesh','lens','glass','decal']){const m=meshes[k];if(!m)continue;const g=m.geometry,P=g.attributes.position.array,N=g.attributes.normal.array;const mask=new Uint8Array(g.attributes.position.count).fill(1);for(const[s,n]of g.userData.ranges.int||[])mask.fill(0,s,s+n);deform.push({k,g,base:P.slice(),nbase:N.slice(),dent:P.slice(),mask,dirty:false})}
 const state={dmgF:0,dmgR:0,bumpF:0,bumpR:0,broken:new Set(),forced:false,wiper:0,wipeA:.1,glow:[0,0,0,0],lastLampDamage:0};
 const bumperPivot={F:def.bumperF,R:def.bumperR};
 const eachRange=(tag,fn)=>{for(const d of deform){const r=d.g.userData.ranges[tag];if(r)for(const[s,n]of r)fn(d,s,n)}};
 function applyBumper(which){const lvl=which==='F'?state.bumpF:state.bumpR,pv=bumperPivot[which];if(!pv)return;const P=V(...pv.p);const ang=pv.side*(lvl===1?.17:0),c=Math.cos(ang),s=Math.sin(ang);
  eachRange('bumper'+which,(d,st,n)=>{const a=d.g.attributes.position.array;for(let i=st;i<st+n;i++){const j=i*3;if(lvl===0){a[j]=d.dent[j];a[j+1]=d.dent[j+1];a[j+2]=d.dent[j+2]}else if(lvl===1){const x=d.dent[j]-P.x,y=d.dent[j+1]-P.y;a[j]=P.x+x*c-y*s;a[j+1]=P.y+x*s+y*c-.015;a[j+2]=d.dent[j+2]+(which==='F'?.02:-.02)}else{a[j]=P.x;a[j+1]=P.y+.25;a[j+2]=P.z-(which==='F'?.3:-.3)}}d.g.attributes.position.needsUpdate=true})}
 function breakLamp(l){if(state.broken.has(l.id))return;state.broken.add(l.id);eachRange(l.id+'R',(d,s,n)=>{const a=d.g.attributes.aGrp;if(a){a.array.fill(6,s,s+n);a.needsUpdate=true}});eachRange(l.id+'L',(d,s,n)=>{const a=d.g.attributes.position.array;for(let i=s;i<s+n;i++){const j=i*3;d.dent[j]=a[j]=a[s*3];d.dent[j+1]=a[j+1]=a[s*3+1];d.dent[j+2]=a[j+2]=a[s*3+2]}d.g.attributes.position.needsUpdate=true})}
 const lampList=def.lamps.map(l=>({id:l.id,p:V(...l.p)}));
 function damage(localPoint,localDir,energy){if(!localPoint||!(energy>0))return;const sev=energy>50?clamp(Math.sqrt(energy/90000),0,1):clamp(energy,0,1);if(sev<.03)return;
  const px=localPoint.x,py=localPoint.y,pz=localPoint.z;let dx=localDir?localDir.x:-px,dy=localDir?localDir.y:0,dz=localDir?localDir.z:-pz;const dl=Math.hypot(dx,dy,dz)||1;dx/=dl;dy/=dl;dz/=dl;if(dx*px+dz*pz>0){dx=-dx;dz=-dz}
  const rad=.3+.45*sev,depth=.025+.15*sev;
  for(const d of deform){const pos=d.g.attributes.position,a=pos.array,aD=d.g.attributes.aDmg;let hit=false;for(let i=0;i<pos.count;i++){if(!d.mask[i])continue;const j=i*3,bx=d.base[j],by=d.base[j+1],bz=d.base[j+2];const ex=bx-px,ey=by-py,ez=bz-pz,q=ex*ex+ey*ey+ez*ez;if(q>=rad*rad)continue;const f=(1-Math.sqrt(q)/rad)**1.6;
     const sg=bx>0?1:0,c=1-2.2*Math.abs(Math.sin(bx*6.7+by*4.9+1.1+sg)*Math.sin(by*8.3-bz*5.1+bx*2.3+.4)),c2=Math.sin(bx*19+bz*13+by*7)*Math.sin(by*17-bx*9);const pre=Math.hypot(d.dent[j]-bx,d.dent[j+1]-by,d.dent[j+2]-bz);const m=depth*f*(.8+.42*c+.07*c2)*Math.max(.12,1-pre/.17);
     let ox=d.dent[j]-bx+dx*m,oy=d.dent[j+1]-by+dy*m+depth*f*.08*c2,oz=d.dent[j+2]-bz+dz*m;const l=Math.hypot(ox,oy,oz);const cap=Math.abs(dx)>.6?.05:.15;if(l>cap){ox*=cap/l;oy*=cap/l;oz*=cap/l}d.dent[j]=bx+ox;d.dent[j+1]=by+oy;d.dent[j+2]=bz+oz;a[j]=d.dent[j];a[j+1]=d.dent[j+1];a[j+2]=d.dent[j+2];hit=true;if(aD)aD.array[i]=Math.min(1,aD.array[i]+f*Math.min(1,sev*1.6))}
   if(!hit)continue;pos.needsUpdate=true;if(aD)aD.needsUpdate=true;d.g.computeVertexNormals();const n=d.g.attributes.normal.array,nb=d.nbase;for(let i=0;i<pos.count;i++){const j=i*3;const m=Math.abs(d.dent[j]-d.base[j])+Math.abs(d.dent[j+1]-d.base[j+1])+Math.abs(d.dent[j+2]-d.base[j+2]);const w=Math.min(1,m*22);if(w<1){let x=nb[j]*(1-w)+n[j]*w,y=nb[j+1]*(1-w)+n[j+1]*w,z=nb[j+2]*(1-w)+n[j+2]*w;const l=Math.hypot(x,y,z)||1;n[j]=x/l;n[j+1]=y/l;n[j+2]=z/l}}d.g.attributes.normal.needsUpdate=true}
  for(const l of lampList)if(sev>.3&&Math.hypot(l.p.x-px,l.p.y-py,l.p.z-pz)<.2+.45*sev)breakLamp(l);
  const zF=anchors.headlights[0].z,zR=anchors.taillights[0].z;
  if(pz>zF-.55){state.dmgF+=sev;if(sev>.35){U.uCrack.value=Math.max(U.uCrack.value,sev);U.uCrackP.value.set(clamp(px*.8,-.45,.45),.22)}}
  if(Math.abs(pz)<1&&py>.1&&sev>.45){U.uCrack.value=Math.max(U.uCrack.value,sev*.8);U.uCrackP.value.set(Math.sign(px)*.5,.3)}
  if(pz<zR+.55)state.dmgR+=sev;
  const lf=state.dmgF>1.9?2:state.dmgF>.85?1:0,lr=state.dmgR>1.9?2:state.dmgR>.85?1:0;if(bumperPivot.F)bumperPivot.F.side=bumperPivot.F.side||1;
  state.bumpF=lf;state.bumpR=lr;applyBumper('F');applyBumper('R')}
 function repair(){for(const d of deform){const g=d.g;g.attributes.position.array.set(d.base);d.dent.set(d.base);g.attributes.normal.array.set(d.nbase);g.attributes.position.needsUpdate=g.attributes.normal.needsUpdate=true;const a=g.attributes.aDmg;if(a){a.array.fill(0);a.needsUpdate=true}}
  if(meshes.glow){const a=meshes.glow.geometry.attributes.aGrp;a.array.set(glowBase);a.needsUpdate=true}state.broken.clear();state.dmgF=state.dmgR=0;state.bumpF=state.bumpR=0;U.uCrack.value=0}
 const glowBase=meshes.glow?meshes.glow.geometry.attributes.aGrp.array.slice():null;
 // ── per frame
 const inv=new THREE.Quaternion(),lp=new V3(),q=new THREE.Quaternion(),qs=new THREE.Quaternion(),qp=new THREE.Quaternion(),flip=new THREE.Quaternion().setFromAxisAngle(YAX,PI),M=new THREE.Matrix4(),one=new V3(1,1,1),sc=new V3(),va=new V3(),vb=new V3(),vc=new V3(),vd=new V3(),ve=new V3();
 const rest=[0,1,2,3].map(i=>Vw((i%2?-1:1)*(i<2?spec.trackF:spec.trackR)/2,R,(i<2?1:-1)*def.axle));
 const setWheel=(i,p,spin,steer)=>{const right=i%2===1;qs.setFromAxisAngle(YAX,steer);qp.setFromAxisAngle(XAX,spin);q.copy(qs).multiply(qp);if(right)q.multiply(flip);M.compose(p,q,one);tyres.setMatrixAt(i,M);rims.setMatrixAt(i,M);discs.setMatrixAt(i,M);
  q.copy(qs);if(right)q.multiply(flip);if((i<2)!==right){qp.setFromAxisAngle(XAX,0)}else qp.setFromAxisAngle(XAX,0);M.compose(p,q,one);calipers.setMatrixAt(i,M)};
 const bone=(i,a,b,d)=>{vd.subVectors(b,a);const L=vd.length();q.setFromUnitVectors(UP,vd.multiplyScalar(1/(L||1)));ve.addVectors(a,b).multiplyScalar(.5);sc.set(d,L*1.08,d);M.compose(ve,q,sc);limbs.setMatrixAt(i,M)};
 let steerAng=0;
 // the people: skinned crew working the wheel, lever, handbrake and pedals
 const cab=B.cab,crew=createCrew({driver:def.eye,co:[-cab.x,def.eye[1]-.02,def.eye[2]-.10],wheel:{c:[sx,sh,sz],r:sr,tilt},floor:cab.floor+.03,pedalZ:cab.pedalZ,shift:cab.shift,hb:cab.hb,look:def.look});crew.group.position.set(0,-by,zOff);root.add(crew.group);materials.push(...crew.materials);
 const cabin=createCabin({eye:def.eye,sides:B.pods,ink:def.dashInk,...cab.live});cabin.group.position.set(0,-by,zOff);root.add(cabin.group);{const g=B.merge('fine',-by,zOff);if(g){const m=new THREE.Mesh(g,mats.trim);m.name='cabin-fine';m.receiveShadow=true;m.visible=false;root.add(m);meshes.fine=m;cabin.fine.push(m)}cabin.away.push(rims,discs,calipers)}
 const setArms=(dt=0,car={gear:1},c=null)=>{wheelMesh.rotation.z=steerAng;crew.update(dt,car,steerAng,c);cabin.update(dt,car,c)};
 const G=def.gauge,[cx,ch,cz,cw,cht]=def.cluster;
 const dialPos=(px,py)=>V(cx+(.5-px/1024)*cw,ch+(.5-py/384)*cht,cz-.008);const tachP=dialPos(470,192),spdP=dialPos(160,222);
 const needle=(i,p,frac,len)=>{const a=PI*.75+PI*1.5*clamp(frac,0,1),th=Math.atan2(Math.cos(a),-Math.sin(a));q.setFromAxisAngle(ZAX,th);sc.set(1,len,1);M.compose(p,q,sc);needles.setMatrixAt(i,M)};
 // wipers: lines drawn on the screen surface
 const W=def.wipers,glassMap=W&&W.map,pa=new V3(),pb=new V3(),pn=new V3();
 const onScreen=(gx,gy,out)=>{const p=glassMap(gx,gy),e=glassMap(gx+.01,gy),f=glassMap(gx,gy+.01);pn.set(e[0]-p[0],e[1]-p[1],e[2]-p[2]);vd.set(f[0]-p[0],f[1]-p[1],f[2]-p[2]);pn.cross(vd).normalize();if(pn.z<0)pn.negate();return out.set(p[0],p[1]-by,p[2]+zOff).addScaledVector(pn,.014)};
 const link=(i,a,b,th)=>{vd.subVectors(b,a);const L=vd.length();q.setFromUnitVectors(XAX,vd.multiplyScalar(1/(L||1)));ve.addVectors(a,b).multiplyScalar(.5);sc.set(L,th,th);M.compose(ve,q,sc);wipers.setMatrixAt(i,M)};
 const setWipers=a=>{if(!wipers)return;for(let k=0;k<2;k++){const[px,py,len]=W.pivots[k],c=Math.cos(a),s=Math.sin(a);onScreen(px,py,pa);onScreen(px+c*len*.62,py+s*len*.62+.012,pb);link(k*2,pa,pb,1);onScreen(px+c*len*.3,py+s*len*.3,pa);onScreen(px+c*len,py+s*len,pb);link(k*2+1,pa,pb,1.6)}wipers.instanceMatrix.needsUpdate=true};
 if(W){U.uWipeA.value.set(W.pivots[0][0],W.pivots[0][1],W.pivots[0][2]*.28,W.pivots[0][2]);U.uWipeB.value.set(W.pivots[1][0],W.pivots[1][1],W.pivots[1][2]*.28,W.pivots[1][2])}
 const checkEnv=c=>{if(!c||!c.renderer)return;const have=c.scene?.environment||c.mods?.sky?.envMap;const need=!have;const tex=need?fallbackEnv(c.renderer):(c.scene?.environment?null:c.mods.sky.envMap);
  for(const m of materials){if(m.userData.env0===undefined)m.userData.env0=m.envMapIntensity??1;m.envMapIntensity=m.userData.env0*(need?.62:1);if(m.envMap!==tex){m.envMap=tex;m.needsUpdate=true}}};
 const hits=[],hp=new THREE.Vector3(),hq=new THREE.Quaternion(),offHit=ctx&&ctx.bus&&ctx.bus.on('impact',e=>{if(e&&e.pos&&hits.length<4)hits.push(e)});
 let nT=0;function update(dt,car,c=ctx){if(!car)return;if(hits.length){hq.copy(car.quat).invert();for(const e of hits){const v=e.speed||0;if(e.localPoint)hp.copy(e.localPoint);else hp.copy(e.pos).sub(car.pos).applyQuaternion(hq);if(v>2.5&&hp.lengthSq()<16)damage(hp.clone(),e.localDir?e.localDir.clone():hp.clone().setY(0).negate().normalize(),e.energy||650*v*v)}hits.length=0}checkEnv(c);const env=c&&c.env;
  root.position.copy(car.pos);root.quaternion.copy(car.quat);inv.copy(car.quat).invert();
  const ws=car.wheels;let st=0;for(let i=0;i<4;i++){const w=ws&&ws[i];if(w){lp.copy(w.pos).sub(car.pos).applyQuaternion(inv);if(!(Math.abs(lp.x)<3&&Math.abs(lp.y)<2&&Math.abs(lp.z)<4))lp.copy(rest[i]);lp.y=Math.min(lp.y,rest[i].y+(def.bump??.035));setWheel(i,lp,w.spin||0,w.steer||0);if(i<2)st+=w.steer||0;const t=clamp(((w.brakeTemp||0)-320)/430,0,1);if(Math.abs(glowAttr.array[i]-t)>.004){glowAttr.array[i]=t;glowAttr.needsUpdate=true}}else setWheel(i,rest[i],0,0)}
  tyres.instanceMatrix.needsUpdate=rims.instanceMatrix.needsUpdate=discs.instanceMatrix.needsUpdate=calipers.instanceMatrix.needsUpdate=true;
  steerAng=clamp(st*.5*(spec.id==='polo'||spec.id==='impreza'?8.2:10.6),-4.6,4.6);setArms(dt,car,c);
  const nj=Math.max(0,(car.rpm||0)/9000-.35);nT+=dt;needle(0,tachP,(car.rpm||0)/9000+Math.sin(nT*163)*.006*nj+Math.sin(nT*97)*.004*nj,cw>0?.066:.06);needle(1,spdP,Math.abs(car.speed||0)*3.6/240,.048);needles.instanceMatrix.needsUpdate=true;
  const on=!!(car.lights||state.forced),braking=(car.brake||0)>.04;const k=dt>0?Math.min(1,dt*30):1,g=U.uGlow.value;
  g.x+=((on?3.4:.0)-g.x)*k;g.y+=((on?.55:0)-g.y)*k;g.z+=((braking?2.6:0)-g.z)*k;g.w=0;U.uGlow2.value.set(car.gear<0?2:0,on||(env&&env.night>.5)?1.15:.32);mats.gauge.emissiveIntensity=on||(env&&env.night>.5)?.85:.1;
  U.uDirt.value=clamp(car.dirt||0,0,1);U.uSnowC.value=clamp(car.snowOn||0,0,1);U.uWetC.value=clamp(car.wet||0,0,1);const rain=env?Math.max(env.rain||0,(env.snowfall||0)*.6):0;U.uRainC.value=rain;U.uWipPh.value=(state.wiper/(2*PI))%1024;
  if(car.damage&&car.damage.lights>.6&&!state.broken.size&&lampList.length)breakLamp(lampList[0]);
  // wipers sweep in rain and snow, then park
  if(rain>.06&&!(env&&env.inTunnel>.5)){state.wiper+=dt*(2.6+rain*3.2);state.wipeA=1.02-.92*Math.cos(state.wiper)}else if(state.wipeA>.101){state.wiper+=dt*3;const t=1.02-.92*Math.cos(state.wiper);state.wipeA=t<.14?.1:t;}
  else{state.wipeA=.1;state.wiper=0}
  setWipers(state.wipeA);if(W&&c&&car===c.car&&WATER.ws.axes[0].set(1,0,0)&&WATER.ws.axes[1].set(0,.5,-.866))WATER.ws.blades=W.pivots.map(([x,y,l])=>({x,y,r0:l*.28,r1:l,a:state.wipeA}))}
 // first pose so the model is complete before the first update
 for(let i=0;i<4;i++)setWheel(i,rest[i],0,0);setArms();needle(0,tachP,.15,.06);needle(1,spdP,0,.048);setWipers(.1);checkEnv(ctx);
 const skin=popSwap(ctx,def.pop,{paint:mats.paint,decal:mats.decal});
 function dispose(){skin.dispose();typeof offHit==='function'&&offHit();crew.dispose();cabin.dispose();root.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.isInstancedMesh&&o.dispose()}});for(const m of materials)m.dispose();for(const t of textures)t.dispose();root.removeFromParent()}
 return{popPrep:skin.prep,setPop:skin.set,root,anchors,update,crew,cabin,prerender:cabin.prerender,damage,repair,setLights:v=>{state.forced=!!v},dispose,meshes,uniforms:U,state}}
