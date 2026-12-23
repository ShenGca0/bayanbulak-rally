// Visual terrain height: world.heightAt plus (a) procedural mountains beyond the DEM, (b) reshaped tunnel mouths,
// (c) off-road micro relief matching physics, (d) a clamp that keeps the mesh under the road ribbon at any cell size,
// (e) the bench behind retaining walls. Physics is untouched; everything that differs from heightAt is behind a collider.
import {fbm,ridged,vnoise,clamp,smoothstep,lerp} from '../core/noise.js';
import {SURF,SHOULDER_W,PORTAL_H,WORLD_HALF,mouths} from './common.js';

const EDGE=5090;
export class Heights{
  constructor(world,road){
    this.world=world;this.road=road;
    this.mouths=mouths(world);
    for(const m of this.mouths){ // wing wall top profile per side, limited by the natural cut beside the approach
      m.wing=[new Float32Array(16),new Float32Array(16)];
      for(let side=0;side<2;side++)for(let u=0;u<16;u++){const v=(side?-1:1)*13.5,x=m.x+m.nx*v-m.tx*u,z=m.z+m.nz*v-m.tz*u;
        m.wing[side][u]=clamp(world.heightAt(x-(u<1.6?m.tx*1.6:0),z-(u<1.6?m.tz*1.6:0))-m.y,1.6,lerp(8.6,2.4,smoothstep(1,13,u)))}
    }
  }
  wingH(m,side,u){const a=m.wing[side],i=Math.min(14,Math.max(0,u|0)),t=clamp(u-i,0,1);return lerp(a[i],a[i+1],t)}
  /** true when (x,z) lies behind a portal face (must not be clamped to road level) */
  behindPortal(x,z){for(const m of this.mouths){const rx=x-m.x,rz=z-m.z;if(rx*rx+rz*rz>3600)continue;const u=rx*m.tx+rz*m.tz,v=rx*m.nx+rz*m.nz;if(u>-.2&&u<45&&Math.abs(v)<45)return true}return false}
  nearMouth(x,z,r){for(const m of this.mouths)if((x-m.x)**2+(z-m.z)**2<r*r)return true;return false}
  outer(x,z){
    const cx=clamp(x,-EDGE,EDGE),cz=clamp(z,-EDGE,EDGE),e=this.world.heightAt(cx,cz),d=Math.hypot(x-cx,z-cz);if(d<=0)return e;
    const r=ridged(x/2100,z/2100,5,41),r2=ridged(x/640,z/640,4,43),f=fbm(x/520,z/520,4,17);
    const far=430+(r-.42)*1900+(r2-.45)*360+(f-.5)*300,w=smoothstep(0,1700,d);
    return e*(1-w)+(far*.72+e*.28)*w+(r2-.45)*170*smoothstep(0,350,d)*(1-w);
  }
  /** steep, roadless ground gets modelled ribs, gullies and ledges; c = mesh cell size, so a coarse mesh only takes what it can carry */
  crag(x,z,c){
    const W0=this.world;let k=.7;
    if(x<EDGE&&x>-EDGE&&z<EDGE&&z>-EDGE){const N=1024,S=this.steep||this._steep(),fx=clamp((x+5120)/10,0,N-1.01),fz=clamp((z+5120)/10,0,N-1.01),i=fx|0,j=fz|0,u=fx-i,v=fz-j,p=j*N+i;k=((S[p]*(1-u)+S[p+1]*u)*(1-v)+(S[p+N]*(1-u)+S[p+N+1]*u)*v)/255}
    // ridge noise on a warped domain: sharp ribs with gullies between them, three sizes, each dropped when the mesh gets too coarse for it
    const a=1-smoothstep(30,95,c),b=1-smoothstep(10,28,c),d=1-smoothstep(3,9,c);
    // broken ground at the size of the mesh itself, so every coarse triangle catches the light on its own
    const j=c<4||W0.roadDist(x,z)<90?0:(vnoise(x/(c*2.3)+c,z/(c*2.3),77)-.5)*c*(.10+.62*k);if(a<=0||k<.01)return j;
    const wx=x+(vnoise(x/85,z/85,63)-.5)*46,wz=z+(vnoise(x/85+9,z/85,64)-.5)*46;
    let h=(ridged(wx/150,wz/150,2,61)-.44)*30*a;const g=.55+.9*vnoise(x/260,z/260,65);
    if(b>0)h+=(ridged(wx/47+3,wz/47,2,67)-.44)*12*b*g;if(d>0)h+=(ridged(x/14.5,z/14.5+7,2,71)-.44)*3.4*d*g;
    return h*k+j;
  }
  /** broken rock on the steep banks along the road, where crag() stays away: ribs and gullies, bedding ledges, loose blocks.
   *  h = smooth height there, sl = its slope (rise/run), c = mesh cell size. The first metres beside the road keep the shape the physics knows. */
  bank(x,z,h,sl,c=1){
    if(sl<.5||c>5.5||x>EDGE||x<-EDGE||z>EDGE||z<-EDGE)return 0;
    const W=this.world,d=W.roadDistS(x,z);if(d<11.5)return 0;
    const S=this.steep||this._steep(),k0=1-S[Math.min(1023,Math.max(0,Math.round((z+5120)/10)))*1024+Math.min(1023,Math.max(0,Math.round((x+5120)/10)))]/255;
    let k=smoothstep(.5,1,sl)*smoothstep(11.5,21,d)*(.3+.7*k0);if(k<.01||this.nearMouth(x,z,75))return 0;
    const wx=x+(vnoise(x/31,z/31,83)-.5)*17,wz=z+(vnoise(x/31+5,z/31,84)-.5)*17,big=vnoise(x/70,z/70,86);
    const rv=vnoise(wx/24,wz/24,81)*2-1,r2=vnoise(wx/11,wz/11,82)*2-1;let o=(.62-Math.sqrt(rv*rv+.035)-.32*Math.sqrt(r2*r2+.05))*(7+4.5*big); // ribs with gullies between them
    // beds of rock weather back in steps; the beds dip and wander, and die out in places
    const L=4.4+4.2*big,t=(h+x*.05-z*.036+(vnoise(x/17,z/17,85)-.5)*6)/L,f=t-Math.floor(t),e=f<.5?f*.12:f<.86?.06+(f-.5)*2.5:.96+(f-.86)*.286;
    o+=(e-f)*L*1.25*smoothstep(.22,.5,vnoise(x/38+3,z/38,87))*(1-smoothstep(2.2,5,c));
    if(c<2.6){const b=vnoise(x/3.1,z/3.1,88),q=vnoise(x/1.45,z/1.45,89);o+=((b>.5?1:-1)*Math.min(.5,Math.abs(b-.5)*3.2)*1.9+(q-.5)*.8)*(1-smoothstep(1.3,2.6,c)*.6)}
    // no higher than the ground can carry: keeps crests from growing needles
    const m=2.2+3.2*k0;o=o>0?m*o/(m+o):o;
    return o*k;
  }
  _slope(x,z){const W=this.world,e=2;return Math.hypot(W.heightAt(x+e,z)-W.heightAt(x-e,z),W.heightAt(x,z+e)-W.heightAt(x,z-e))/(2*e)}
  /** height with the bank relief, for things that stand on it */
  rawTop(x,z){const h=this.raw(x,z);return h+this.bank(x,z,h,this._slope(x,z),1)}
  _steep(){
    const W=this.world,H=W.dem,N=1024,S=this.steep=new Uint8Array(N*N);
    for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){const p=j*N+i,sl=Math.hypot(H[p+1]-H[p-1],H[p+N]-H[p-N])/20;let k=smoothstep(.42,.95,sl);if(k>0){const d=W.roadDist(i*10-5120,j*10-5120);k*=smoothstep(62,125,d)}S[p]=k*255}
    return S;
  }
  /** unclamped visual height */
  raw(x,z){
    const W=this.world;
    if(x>EDGE||x<-EDGE||z>EDGE||z<-EDGE)return this.outer(x,z);
    let h=W.heightAt(x,z);
    for(let i=0;i<this.mouths.length;i++){
      const m=this.mouths[i],rx=x-m.x,rz=z-m.z;if(rx*rx+rz*rz>4900)continue;
      const u=rx*m.tx+rz*m.tz,v=rx*m.nx+rz*m.nz,av=Math.abs(v);
      if(u<=-18||u>=30||av>=52)continue;
      if(u<.6){
        // in front of the face: keep the carved outside profile right up to the headwall
        if(u>-1.6)h=W.heightAt(x-m.tx*(u+1.6),z-m.tz*(u+1.6));
        if(u>-14.5&&av>9.4&&av<15){const hw=m.y+this.wingH(m,v>0?0:1,-u)-.25;if(h<hw)h=lerp(h,hw,smoothstep(9.4,10.2,av)*(1-smoothstep(13.4,15,av)))}
      }else{
        const out=W.heightAt(m.x+m.nx*v-m.tx*1.6,m.z+m.nz*v-m.tz*1.6);
        const top=Math.max(out,m.y+(PORTAL_H-.3)*(1-smoothstep(12.5,19,av)));
        const inside=Math.max(W._base(x,z),top),t=smoothstep(.8,21,u);
        let h2=lerp(top,inside,t*.55+smoothstep(2,26,u)*.45);
        h2+=(ridged(x/11,z/11,3,57)-.45)*7*smoothstep(1.2,6,u)*(1-smoothstep(14,28,u));
        h2=Math.max(h2,top);
        h=lerp(h,h2,(1-smoothstep(38,52,av))*(1-smoothstep(24,30,u)));
      }
    }
    return h;
  }
  /** keep the mesh below the road for a mesh of cell size c */
  fix(x,z,h,c){
    const W=this.world,R=this.road;
    const margin=c<=2.6?c*1.45:Math.min(c*1.15,16);
    if(W.roadDist(x,z)>14+margin&&margin<30)return h;
    if(this.behindPortal(x,z))return h;
    const n=R.query(x,z,9.3+margin),WL=this.layout?.wall,out=R.out,drop=.26+(c>1.5?Math.min(.55,(c-1.25)*.07):0);
    for(let q=0;q<n;q++){
      const i=out[q];if(R.inTunnel(i))continue;
      const dx=x-R.x[i],dz=z-R.z[i],tx=R.tx[i],tz=R.tz[i],u=dx*tx+dz*tz,d=dx*tz-dz*tx,au=Math.abs(u),hw=R.hw[i],e=hw+SHOULDER_W+(WL&&WL[d>0?0:1][i]===2?1.1:0);
      const ex=au>1.1?au-1.1:0,dist=ex?Math.sqrt(d*d+ex*ex):Math.abs(d);
      if(dist<e+margin){
        const uc=clamp(u,-1.3,1.3),dc=clamp(d,-e,e),ad=Math.abs(d),yr=R.y[i]+R.grade[i]*uc-R.camber[i]*dc-(ad>hw?(Math.min(ad,hw+SHOULDER_W)-hw)*.045:0);
        if(h>yr-drop)h=yr-drop;
      }
    }
    return h;
  }
  /** off-road micro relief: identical to the physics roughness so wheels sit on what is drawn */
  micro(x,z){const d=this.world.roadDist(x,z);if(d<8)return 0;return (this.world.roughness(x,z,SURF.GRASS))*smoothstep(8,11,d)}
}
export {WORLD_HALF};
