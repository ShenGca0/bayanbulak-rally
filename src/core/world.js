// WORLD: single source of truth for terrain height, road geometry and collision.
import {MAP} from './maps.js';
import {fbm,ridged,clamp,smoothstep,lerp,hash2} from './noise.js';
export const SURF={ASPHALT:0,GRAVEL:1,SHOULDER:2,GRASS:3,ROCK:4,SNOW:5,CONCRETE:6};
export const ELEV0=MAP.stage.elev0,SHOULDER_W=1.3,HALF_W=3.9;
const TILE=64,CS=2.5,TS=TILE*CS,REACH=46;
// road surface zones [fromMetre, surface]
export const ZONES=MAP.zones;
export const STAGES=MAP.stages;
async function inflate(u8){const s=new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));return new Uint8Array(await new Response(s).arrayBuffer())}

export class Colliders{ // static 2D colliders in a 16 m hash. kinds: circle {x,z,r,y0,y1} | wall {ax,az,bx,bz,t,y0,y1}
  constructor(){this.g=new Map();this.items=[];this.q=0}
  _put(o,x0,z0,x1,z1){o._q=0;this.items.push(o);for(let i=Math.floor(x0/16);i<=Math.floor(x1/16);i++)for(let j=Math.floor(z0/16);j<=Math.floor(z1/16);j++){const k=i*65536+j;let a=this.g.get(k);if(!a)this.g.set(k,a=[]);a.push(o)}return o}
  circle(x,z,r,y0,y1,p={}){return this._put({kind:'circle',x,z,r,y0,y1,type:'rock',mass:Infinity,...p},x-r,z-r,x+r,z+r)}
  wall(ax,az,bx,bz,y0,y1,p={}){const t=p.t??.15;return this._put({kind:'wall',ax,az,bx,bz,t,y0,y1,type:'rail',mass:Infinity,...p},Math.min(ax,bx)-t,Math.min(az,bz)-t,Math.max(ax,bx)+t,Math.max(az,bz)+t)}
  remove(o){o.dead=true}
  query(x,z,r,out=[]){out.length=0;const q=++this.q;for(let i=Math.floor((x-r)/16);i<=Math.floor((x+r)/16);i++)for(let j=Math.floor((z-r)/16);j<=Math.floor((z+r)/16);j++){const a=this.g.get(i*65536+j);if(a)for(const o of a)if(o._q!==q&&!o.dead){o._q=q;out.push(o)}}return out}
}

export class World{
  constructor(map=MAP){this.map=map;this.zones=map.zones;this.tiles=new Map()}
  static async create(){const w=await World.preview(MAP);w._corridor();return w}
  /** road and relief only, for the maps in the menu: no corridor is cut into the ground */
  static async preview(map){const w=new World(map);w._decode(await inflate(map.height));w._track();return w}
  _decode(b){const stage=this.map.stage,N=this.N=stage.size,n=N*N,H=new Uint16Array(n);for(let j=0;j<N;j++)for(let i=0;i<N;i++){const p=j*N+i;let d=b[p]|b[n+p]<<8;d=(d>>>1)^-(d&1);const pr=i&&j?H[p-1]+H[p-N]-H[p-N-1]:i?H[p-1]:j?H[p-N]:0;H[p]=pr+d}this.dem=new Float32Array(n);for(let i=0;i<n;i++)this.dem[i]=H[i]/8-1000;this.cell=stage.cell;this.half=N/2*this.cell;this.colliders=new Colliders()}
  _track(){const {x,z,h,n,ds,tunnel}=this.map.stage;const T=this.track={n,ds,length:(n-1)*ds,x:Float32Array.from(x),z:Float32Array.from(z),y:Float32Array.from(h),k:new Float32Array(n),camber:new Float32Array(n),hw:new Float32Array(n),tunnel};
    const th=i=>{const a=Math.max(0,i-2),b=Math.min(n-1,i+2);return Math.atan2(z[b]-z[a],x[b]-x[a])};const raw=new Float32Array(n);for(let i=2;i<n-2;i++){let d=th(i+1)-th(i-1);d=((d+Math.PI*3)%(Math.PI*2))-Math.PI;raw[i]=-d/(2*ds)}
    for(let i=0;i<n;i++){let s=0,w=0,m=0;for(let j=Math.max(0,i-8);j<=Math.min(n-1,i+8);j++){const g=Math.exp(-((j-i)**2)/18);s+=raw[j]*g;w+=g;m=Math.max(m,Math.abs(raw[j]))}T.k[i]=s/w;T.camber[i]=clamp(s/w*1.5,-.065,.065);T.hw[i]=HALF_W+smoothstep(1/40,1/14,m)*1.9}
    for(let it=0;it<6;it++)for(let i=1;i<n-1;i++)T.hw[i]=(T.hw[i-1]+T.hw[i]*2+T.hw[i+1])/4}
  // --- road -----------------------------------------------------------------
  /** Road frame at distance s (m). left=(nx,nz). k>0 turns left. */
  sample(s,o={}){const T=this.track;s=clamp(s,0,T.length-.001);const f=s/T.ds,i=Math.min(T.n-2,f|0),t=f-i,i0=Math.max(0,i-1),i3=Math.min(T.n-1,i+2);
    const cr=a=>{const p0=a[i0],p1=a[i],p2=a[i+1],p3=a[i3];return p1+.5*t*(p2-p0+t*(2*p0-5*p1+4*p2-p3+t*(3*(p1-p2)+p3-p0)))},dr=a=>{const p0=a[i0],p1=a[i],p2=a[i+1],p3=a[i3];return .5*(p2-p0+t*(2*(2*p0-5*p1+4*p2-p3)+3*t*(3*(p1-p2)+p3-p0)))/T.ds};
    o.s=s;o.x=cr(T.x);o.z=cr(T.z);o.y=cr(T.y);let tx=dr(T.x),tz=dr(T.z);const l=Math.hypot(tx,tz)||1;o.tx=tx/l;o.tz=tz/l;o.nx=o.tz;o.nz=-o.tx;o.grade=dr(T.y)/l;o.k=lerp(T.k[i],T.k[i+1],t);o.camber=lerp(T.camber[i],T.camber[i+1],t);o.hw=lerp(T.hw[i],T.hw[i+1],t);o.tunnel=s>T.tunnel[0]&&s<T.tunnel[1];return o}
  /** false on maps without one: their stage.tunnel lies far beyond the end of the road */
  get hasTunnel(){return this.track.tunnel[0]<this.track.length}
  roadSurface(s){let r=0;for(const z of this.zones)if(s>=z[0])r=z[1];const t=this.track.tunnel;return s>t[0]&&s<t[1]?SURF.CONCRETE:r}
  /** nearest road point. returns null when farther than ~46 m. d = signed lateral offset, + = left */
  nearest(x,z,o={},hintS=-1){const T=this.track;let i;if(hintS>=0)i=clamp(Math.round(hintS/T.ds),0,T.n-1);else{const c=this._cell(x,z);if(!c||c.t.s1[c.i]<0)return null;i=c.t.s1[c.i]}
    let b=1e18,bi=i;for(let r=hintS>=0?30:6,j=Math.max(0,i-r);j<=Math.min(T.n-1,i+r);j++){const d=(T.x[j]-x)**2+(T.z[j]-z)**2;if(d<b){b=d;bi=j}}
    let s=bi*T.ds;for(let it=0;it<3;it++){this.sample(s,o);s=clamp(s+(x-o.x)*o.tx+(z-o.z)*o.tz,0,T.length)}this.sample(s,o);o.d=(x-o.x)*o.nx+(z-o.z)*o.nz;o.dist=Math.hypot(x-o.x,z-o.z);return o}
  /** finished road surface height at lateral offset d */
  roadY(o,d=o.d){return o.y-o.camber*clamp(d,-o.hw-SHOULDER_W,o.hw+SHOULDER_W)-Math.max(0,Math.abs(d)-o.hw)*.045}
  /** height of a temporary deck over the road at this place */
  deckY(o,d=o.d){const D=this.decks&&this.deckAt(this.decks,o.s,d,o.hw);return D?D.h+.03:0}
  // --- terrain --------------------------------------------------------------
  demHeight(x,z){const N=this.N,H=this.dem;const fx=clamp((x+this.half)/this.cell,1,N-3.001),fz=clamp((z+this.half)/this.cell,1,N-3.001),i=fx|0,j=fz|0,u=fx-i,v=fz-j;
    const c=(a,b,c2,d,t)=>b+.5*t*(c2-a+t*(2*a-5*b+4*c2-d+t*(3*(b-c2)+d-a)));const r=q=>c(H[q-1],H[q],H[q+1],H[q+2],u),p=j*N+i;return c(r(p-N),r(p),r(p+N),r(p+2*N),v)}
  demSlope(x,z){const c=this.cell;return Math.hypot(this.demHeight(x+c,z)-this.demHeight(x-c,z),this.demHeight(x,z+c)-this.demHeight(x,z-c))/(2*c)}
  _base(x,z,quiet=0){const sl=this.demSlope(x,z),st=smoothstep(.45,1.1,sl);const rough=(fbm(x/23,z/23,3,5)-.5)*(1.2+3*st)+(ridged(x/41,z/41,3,9)-.45)*st*7+(fbm(x/6,z/6,2,3)-.5)*(.35+.9*st);return this.demHeight(x,z)+rough*(1-quiet)}
  _corridor(){const T=this.track;this.tiles=new Map();const get=(i,j)=>{const k=i*65536+j;let t=this.tiles.get(k);if(!t){const m=(TILE+1)**2;this.tiles.set(k,t={i,j,h:new Float32Array(m),d1:new Float32Array(m).fill(1e9),d2:new Float32Array(m).fill(1e9),s1:new Int32Array(m).fill(-1),s2:new Int32Array(m).fill(-1)})}return t};
    for(let q=0;q<T.n;q++){const X=T.x[q],Z=T.z[q],i0=Math.floor((X-REACH)/TS),i1=Math.floor((X+REACH)/TS),j0=Math.floor((Z-REACH)/TS),j1=Math.floor((Z+REACH)/TS);
      for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const t=get(i,j),ox=i*TS,oz=j*TS;const a0=Math.max(0,Math.ceil((X-REACH-ox)/CS)),a1=Math.min(TILE,Math.floor((X+REACH-ox)/CS)),b0=Math.max(0,Math.ceil((Z-REACH-oz)/CS)),b1=Math.min(TILE,Math.floor((Z+REACH-oz)/CS));
        for(let b=b0;b<=b1;b++)for(let a=a0;a<=a1;a++){const p=b*(TILE+1)+a,d=(ox+a*CS-X)**2+(oz+b*CS-Z)**2;if(d>REACH*REACH)continue;
          if(t.s1[p]>=0&&Math.abs(q-t.s1[p])<25){if(d<t.d1[p]){t.d1[p]=d;t.s1[p]=q}}
          else if(d<t.d1[p]){t.d2[p]=t.d1[p];t.s2[p]=t.s1[p];t.d1[p]=d;t.s1[p]=q}
          else if(d<t.d2[p]){t.d2[p]=d;t.s2[p]=q}}}}
    const o={};for(const t of this.tiles.values())for(let b=0;b<=TILE;b++)for(let a=0;a<=TILE;a++){const p=b*(TILE+1)+a,x=t.i*TS+a*CS,z=t.j*TS+b*CS;if(t.s1[p]<0){t.h[p]=this._base(x,z);t.d1[p]=1e3;continue}t.h[p]=this._carve(x,z,t.s1[p],t.s2[p]>=0&&Math.abs(t.s2[p]-t.s1[p])>=25?t.s2[p]:-1,o);t.d1[p]=Math.sqrt(t.d1[p])}
    for(const t of this.tiles.values()){t.d2=t.s2=null}}
  _carve(x,z,i1,i2,o){const T=this.track,g=[],Y=[],tun=[];let dmin=1e9;for(const i of [i1,i2]){if(i<0)continue;this.nearest(x,z,o,i*T.ds);const s=o.s;const inT=s>T.tunnel[0]&&s<T.tunnel[1];if(inT)continue;const e=o.hw+SHOULDER_W;g.push(Math.max(0,o.dist-e));Y.push(this.roadY(o,clamp(o.d,-e,e)));dmin=Math.min(dmin,o.dist-e)}
    const fade=1-smoothstep(2,26,dmin);let h=this._base(x,z,fade*.8);if(!g.length)return h;let lo=-1e9,hi=1e9;for(let q=0;q<g.length;q++){const u=Math.max(0,g[q]-10)**2*.07;lo=Math.max(lo,Y[q]-g[q]*.72-u);hi=Math.min(hi,Y[q]+g[q]*1.05+u)}
    if(lo<=hi)h=clamp(h,lo,hi);else h=g.length>1?lerp(Y[0],Y[1],g[0]/(g[0]+g[1]+1e-6)):Y[0];
    const gm=g[0];if(gm>0&&gm<2.4&&h>Y[0]-.1)h-=.32*Math.sin(Math.PI*gm/2.4);return h}
  _cell(x,z){const i=Math.floor(x/TS),j=Math.floor(z/TS),t=this.tiles.get(i*65536+j);if(!t)return null;const a=Math.round((x-i*TS)/CS),b=Math.round((z-j*TS)/CS);return{t,i:b*(TILE+1)+a}}
  /** terrain height (mountain surface, road corridor carved in). Ignores the tunnel interior. */
  heightAt(x,z){const i=Math.floor(x/TS),j=Math.floor(z/TS),t=this.tiles.get(i*65536+j);if(!t)return this._base(x,z);const fx=(x-i*TS)/CS,fz=(z-j*TS)/CS,a=Math.min(TILE-1,fx|0),b=Math.min(TILE-1,fz|0),u=fx-a,v=fz-b,p=b*(TILE+1)+a,h=t.h;return h[p]*(1-u)*(1-v)+h[p+1]*u*(1-v)+h[p+TILE+1]*(1-u)*v+h[p+TILE+2]*u*v}
  /** approx distance to road centre, 1000 when far. Cheap; use for scattering/splatting. */
  roadDist(x,z){const c=this._cell(x,z);return c?c.t.d1[c.i]:1000}
  /** roadDist without the 2.5 m steps of its grid */
  roadDistS(x,z){const i=Math.floor(x/TS),j=Math.floor(z/TS),t=this.tiles.get(i*65536+j);if(!t)return 1000;const fx=(x-i*TS)/CS,fz=(z-j*TS)/CS,a=Math.min(TILE-1,fx|0),b=Math.min(TILE-1,fz|0),u=fx-a,v=fz-b,p=b*(TILE+1)+a,h=t.d1;return h[p]*(1-u)*(1-v)+h[p+1]*u*(1-v)+h[p+TILE+1]*(1-u)*v+h[p+TILE+2]*u*v}
  /** natural ground cover ignoring weather */
  coverAt(x,z,h=this.heightAt(x,z)){const e=1.5,sl=Math.hypot(this.heightAt(x+e,z)-this.heightAt(x-e,z),this.heightAt(x,z+e)-this.heightAt(x,z-e))/(2*e),el=h+ELEV0,n=fbm(x/70,z/70,3,21);if(el>3750+n*260-sl*200&&sl<1.1)return SURF.SNOW;if(sl>.78+n*.25)return SURF.ROCK;if(el>3350+n*300)return SURF.ROCK;return SURF.GRASS}
  /** PHYSICS ground query. y = probe height (disambiguates tunnel). out:{h,nx,ny,nz,surf,s,d,onRoad,tunnel} */
  groundAt(x,z,y,out={},hintS=-1){const o=out._o||(out._o={});let r=this.nearest(x,z,o,-1);if(!r&&hintS>=0){r=this.nearest(x,z,o,hintS);if(r&&r.dist>46)r=null}
    out.s=r?o.s:-1;out.d=r?o.d:1e3;out.tunnel=false;out.onRoad=false;out.deck=false;
    if(r&&Math.abs(o.d)<o.hw+SHOULDER_W&&(!o.tunnel||y<o.y+7.5)){const ad=Math.abs(o.d);out.onRoad=ad<=o.hw;out.tunnel=o.tunnel;out.surf=ad<=o.hw?this.roadSurface(o.s):o.tunnel?SURF.CONCRETE:SURF.SHOULDER;out.h=this.roadY(o)+this.roughness(x,z,out.surf);
      const c=ad<o.hw?o.camber:o.camber+Math.sign(o.d)*.045;let nx=c*o.nx-o.grade*o.tx,nz=c*o.nz-o.grade*o.tz;
      if(this.decks){const D=this.deckAt(this.decks,o.s,o.d,o.hw);if(D){out.h=this.roadY(o)+D.h+.03;out.deck=true;nx-=D.hd*o.nx+D.hs*o.tx;nz-=D.hd*o.nz+D.hs*o.tz}} // ramps and banked boards of the pop zone
      const l=1/Math.hypot(nx,1,nz);out.nx=nx*l;out.ny=l;out.nz=nz*l;return out}
    // drain and foot of the toe walls: level with the shoulder, so a wheel against the wall is not lifted by the bank behind it
    if(r&&this.flat&&!o.tunnel){const ad=Math.abs(o.d),sg=Math.sign(o.d),E=o.hw+SHOULDER_W;if(ad-E<2.4&&this.flat[sg>0?0:1][Math.round(o.s/2)]>0){const c=o.camber+sg*.045,hx=c*o.nx-o.grade*o.tx,hz=c*o.nz-o.grade*o.tz,q=1/Math.hypot(hx,1,hz);out.h=this.roadY(o,sg*E)+this.roughness(x,z,SURF.SHOULDER);out.nx=hx*q;out.ny=q;out.nz=hz*q;out.surf=SURF.SHOULDER;return out}}
    const e=.6,h=this.heightAt(x,z);let nx=this.heightAt(x-e,z)-this.heightAt(x+e,z),nz=this.heightAt(x,z-e)-this.heightAt(x,z+e);const l=1/Math.hypot(nx,2*e,nz);out.h=h+this.roughness(x,z,SURF.GRASS);out.nx=nx*l;out.ny=2*e*l;out.nz=nz*l;out.surf=this.coverAt(x,z,h);return out}
  /** micro bumps (m) felt by the suspension */
  roughness(x,z,surf){switch(surf){case 0:return(fbm(x/3.1,z/3.1,2,77)-.5)*.014;case 6:return(fbm(x/4,z/4,2,77)-.5)*.008;case 1:return(fbm(x/1.7,z/1.7,3,78)-.5)*.055;case 2:return(fbm(x/1.5,z/1.5,3,79)-.5)*.07;default:return(fbm(x/1.9,z/1.9,3,80)-.5)*.17}}
}
