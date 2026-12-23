// Roadside layout derived from the real cross slope: barriers on drop sides, walls / slope protection on cuts, signs.
// side index 0 = left of travel (d>0), 1 = right (d<0).
import {hash2} from '../core/noise.js';
import {SHOULDER_W,gravelAt,clamp} from './common.js';

/** fill holes shorter than gap, then drop runs shorter than min */
function tidy(a,gap,min){
  const n=a.length;let i=0;
  while(i<n){if(a[i]){i++;continue}let j=i;while(j<n&&!a[j])j++;if(i>0&&j<n&&j-i<=gap)a.fill(1,i,j);i=j}
  i=0;while(i<n){if(!a[i]){i++;continue}let j=i;while(j<n&&a[j])j++;if(j-i<min)a.fill(0,i,j);i=j}
}

export function hairpins(world){
  const T=world.track,list=[];let acc=0,sg=0,st=0,peak=0,apex=0;
  for(let i=0;i<T.n;i++){
    const k=T.k[i],s=i*T.ds;
    if(Math.abs(k)>1/45&&(sg===0||Math.sign(k)===sg)){if(!sg){st=s;peak=0}sg=Math.sign(k);acc+=Math.abs(k)*T.ds;if(Math.abs(k)>peak){peak=Math.abs(k);apex=s}}
    else{if(acc>1.55)list.push({s0:st,s1:s,apex,turn:acc*57.3,dir:sg});acc=0;sg=0}
  }
  return list;
}

export function buildLayout(world,road){
  const T=world.track,n=T.n,o={},[t0,t1]=T.tunnel;
  const barrier=[new Uint8Array(n),new Uint8Array(n)],wall=[new Uint8Array(n),new Uint8Array(n)],wallH=[new Float32Array(n),new Float32Array(n)];
  const need=[new Uint8Array(n),new Uint8Array(n)],cut=[new Uint8Array(n),new Uint8Array(n)],open=[new Uint8Array(n),new Uint8Array(n)];
  const otherLeg=(x,z,i)=>{const c=road.query(x,z,9),out=road.out;for(let q=0;q<c;q++){const j=out[q];if(Math.abs(j-i)>35&&Math.hypot(road.x[j]-x,road.z[j]-z)<road.hw[j]+2.6)return true}return false};
  for(let i=0;i<n;i++){
    const s=i*T.ds;world.sample(s,o);const e=o.hw+SHOULDER_W;
    if(s>t0-17&&s<t1+17)continue;
    for(let si=0;si<2;si++){
      const side=si?-1:1,yR=world.roadY(o,side*e),H=g=>world.heightAt(o.x+o.nx*side*(e+g),o.z+o.nz*side*(e+g));
      if(otherLeg(o.x+o.nx*side*(e+2.2),o.z+o.nz*side*(e+2.2),i)){open[si][i]=1;continue}
      const d4=yR-H(4),d10=yR-H(10),outside=Math.abs(o.k)>1/70&&Math.sign(o.k)!==side;
      if(d4>1.45||d10>3.6||(outside&&(d10>1.0||Math.abs(o.k)>1/28)))need[si][i]=1;
      if(H(3.6)-yR>1.9&&H(9)-yR>3.4)cut[si][i]=1;
    }
  }
  for(let si=0;si<2;si++){
    tidy(need[si],7,9);tidy(cut[si],6,14);
    const side=si?-1:1;
    for(let i=0;i<n;i++){
      const s=i*T.ds;if(open[si][i]||(s>t0-17&&s<t1+17))continue;
      world.sample(s,o);const e=o.hw+SHOULDER_W,g=gravelAt(s);
      if(need[si][i]){
        const z=Math.floor(i/130),h=hash2(z,si,5),strong=Math.abs(o.k)>1/55&&g<.5;
        barrier[si][i]=strong?1:g>.5?(h<.78?2:1):(h<.66?1:2);
      }else if(cut[si][i]){
        const z=Math.floor(i/85),h=hash2(z,si,9);
        const type=g>.5?(h<.22?1:0):h<.4?1:h<.68?2:0;
        if(type){wall[si][i]=type;const yR=world.roadY(o,side*e),top=world.heightAt(o.x+o.nx*side*(e+4.2),o.z+o.nz*side*(e+4.2))-yR;wallH[si][i]=type===1?clamp(top*.62,1.0,2.3)+(hash2(z,si,11)-.5)*.3:clamp(world.heightAt(o.x+o.nx*side*(e+7),o.z+o.nz*side*(e+7))-yR,2.4,5.2)}
      }
    }
    // no barrier run shorter than 16 m and no abrupt type flicker
    const b=barrier[si];let i=0;while(i<n){if(!b[i]){i++;continue}let j=i;while(j<n&&b[j]===b[i])j++;if(j-i<10){const rep=(i>0&&b[i-1])||(j<n&&b[j])||0;if(rep)b.fill(rep,i,j);else if(j-i<7)b.fill(0,i,j)}i=Math.max(j,i+1)}
    // wall runs: remove stubs, smooth the coping line, taper the ends
    const w=wall[si],H=wallH[si];i=0;while(i<n){if(!w[i]){i++;continue}let j=i;while(j<n&&w[j]===w[i])j++;
      if(j-i<10){w.fill(0,i,j)}else{const src=Float32Array.from(H.subarray(i,j));for(let q=i;q<j;q++){let a=0,c=0;for(let r=-5;r<=5;r++){const p=q-i+r;if(p>=0&&p<src.length){a+=src[p];c++}}const end=Math.min(q-i,j-1-q);H[q]=(a/c)*(end<5?.45+.11*end:1)}}
      i=j}
  }
  return{barrier,wall,wallH,hairpins:hairpins(world)};
}

/** signs, km stones, mirrors and delineators: {type,s,d,face,...}; face=+1 reads for travel toward +s */
export function buildSigns(world,layout){
  const T=world.track,[t0,t1]=T.tunnel,o={},list=[],L=T.length;
  const at=(s,side,off)=>{world.sample(s,o);return side*(o.hw+off)};
  const inTun=s=>s>t0-14&&s<t1+14;
  const add=(type,s,side,off,extra={})=>{if(s<8||s>L-8||inTun(s))return;list.push({type,s,d:at(s,side,off),side,...extra})};
  for(const h of layout.hairpins){
    const outer=-h.dir;
    for(let s=h.s0+3;s<h.s1-2;s+=6.5)add(h.dir>0?'chevL':'chevR',s,outer,1.75,{face:'road'});
    add(h.dir>0?'bendL':'bendR',h.s0-52,-1,1.55,{face:1});
    add(h.dir>0?'bendR':'bendL',h.s1+52,1,1.55,{face:-1});
    if(h.turn>158)add('mirror',h.apex+5,outer,1.85,{face:'road'});
  }
  // tighter bends that are not hairpins also get a few chevrons
  for(let i=20;i<T.n-20;i++){const k=T.k[i],s=i*2;if(Math.abs(k)>1/34&&Math.abs(k)>=Math.abs(T.k[i-1])&&Math.abs(k)>Math.abs(T.k[i+1])&&!layout.hairpins.some(h=>s>h.s0-40&&s<h.s1+40)){for(let q=-7;q<=7;q+=7)add(k>0?'chevL':'chevR',s+q,-Math.sign(k),1.75,{face:'road'})}}
  const S=world.map.signs;for(const s of S.descent)add('descent',s,-1,1.6,{face:1});
  for(const s of S.ascent)add('descent',s,1,1.6,{face:-1});
  let last=-1e9;for(let i=30;i<T.n-30;i+=8){const s=i*2;if(s-last<1350)continue;for(let si=0;si<2;si++)if(layout.wall[si][i]===2||(layout.wall[si][i]===1&&layout.wallH[si][i]>2.2)){add('rocks',s-45,-1,1.55,{face:1});add('rocks',s+75,1,1.55,{face:-1});last=s;break}}
  for(const s of S.limit)add('limit',s,-1,1.55,{face:1});
  for(const s of S.limitBack)add('limit',s,1,1.55,{face:-1});
  add('tunnel',t0-130,-1,2.0,{face:1});add('tunnel',t1+130,1,2.0,{face:-1});
  add('lights',t0-60,-1,1.6,{face:1});add('lights',t1+60,1,1.6,{face:-1});
  add('pass',t1+42,-1,2.3,{face:1});
  add('guide',190,-1,2.1,{face:1});add('guideN',L-260,1,2.1,{face:-1});
  for(const s of S.slow)add('slow',s,-1,1.55,{face:1});
  for(let k=1;k*1000<L;k++)add('km'+Math.min(k,19),k*1000,-1,1.22,{face:'km'});
  for(let s=100;s<L-20;s+=100)if(s%1000)add('hm'+(s%1000)/100,s,-1,1.22,{face:'km'});
  for(let s=14;s<L-14;s+=24)for(let si=0;si<2;si++){const i=Math.round(s/2);if(!layout.barrier[si][i]&&!layout.wall[si][i])add('post',s,si?-1:1,1.12,{face:1})}
  return list;
}
