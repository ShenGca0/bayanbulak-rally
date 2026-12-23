// Shared constants and the road spatial index used by the terrain, road and roadside builders.
import {HALF_W,SHOULDER_W,SURF,ZONES} from '../core/world.js';
import {clamp,smoothstep} from '../core/noise.js';
export {HALF_W,SHOULDER_W,SURF,ZONES,clamp,smoothstep};
export const MAP_HALF=5120;          // extent of the DEM / satellite image
export const WORLD_HALF=10240;       // extent of the rendered terrain (outer ring is procedural)
export const PORTAL_H=9.8;           // headwall top above road
export const BORE_W=5.15;            // tunnel half width
export const BORE_WALL=2.4;          // vertical wall height inside the bore
export const BORE_TOP=6.6;           // crown height

/** height of the tunnel arch above road level at lateral offset v */
export function archY(v){const a=Math.min(1,Math.abs(v)/BORE_W);return BORE_WALL+(BORE_TOP-BORE_WALL)*Math.sqrt(Math.max(0,1-a*a))}

/** 2 m road samples with frames and a 16 m hash, so vertex loops can find nearby road quickly. */
export class RoadIndex{
  constructor(world){
    const T=world.track,n=this.n=T.n;this.ds=T.ds;this.x=T.x;this.z=T.z;this.y=T.y;this.hw=T.hw;this.camber=T.camber;this.k=T.k;
    this.tx=new Float32Array(n);this.tz=new Float32Array(n);this.grade=new Float32Array(n);
    for(let i=0;i<n;i++){const a=Math.max(0,i-1),b=Math.min(n-1,i+1);const dx=T.x[b]-T.x[a],dz=T.z[b]-T.z[a],l=Math.hypot(dx,dz)||1;this.tx[i]=dx/l;this.tz[i]=dz/l;this.grade[i]=(T.y[b]-T.y[a])/l}
    this.tun0=T.tunnel[0];this.tun1=T.tunnel[1];
    const g=new Map();for(let i=0;i<n;i++){const k=Math.floor(T.x[i]/16)*65536+Math.floor(T.z[i]/16);let a=g.get(k);if(!a)g.set(k,a=[]);a.push(i)}
    this.g=new Map();for(const [k,a] of g)this.g.set(k,Int32Array.from(a));
    this.out=new Int32Array(512);
  }
  inTunnel(i){const s=i*this.ds;return s>this.tun0&&s<this.tun1}
  /** indices of samples within r of (x,z) into this.out, returns count */
  query(x,z,r){
    let c=0;const out=this.out,i0=Math.floor((x-r)/16),i1=Math.floor((x+r)/16),j0=Math.floor((z-r)/16),j1=Math.floor((z+r)/16),r2=r*r;
    for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const a=this.g.get(i*65536+j);if(!a)continue;
      for(let q=0;q<a.length;q++){const s=a[q],dx=this.x[s]-x,dz=this.z[s]-z;if(dx*dx+dz*dz<=r2&&c<out.length)out[c++]=s}}
    return c;
  }
}

/** gravel weight 0..1 along the stage (soft transitions, matches world.ZONES) */
export function gravelAt(s){
  let g=0;for(let i=0;i<ZONES.length;i++){const [from,surf]=ZONES[i];const to=i+1<ZONES.length?ZONES[i+1][0]:1e9;if(surf===SURF.GRAVEL)g=Math.max(g,smoothstep(from-7,from+7,s)*(1-smoothstep(to-7,to+7,s)))}
  return g;
}

/** tunnel mouth frames; tx,tz point into the mountain */
export function mouths(world){
  const T=world.track;if(!world.hasTunnel)return[];return T.tunnel.map((s,i)=>{const o=world.sample(s,{});const sg=i?-1:1;return{s,x:o.x,y:o.y,z:o.z,tx:o.tx*sg,tz:o.tz*sg,nx:o.nx,nz:o.nz,dir:sg}});
}
