import fs from 'fs';
const els=JSON.parse(fs.readFileSync(process.argv[2])).elements.filter(e=>e.geometry);
const R=6371000,rad=Math.PI/180;
const xy=(p,o)=>[(p.lon-o.lon)*rad*R*Math.cos(o.lat*rad),(p.lat-o.lat)*rad*R];
const by={};for(const e of els){const k=(e.tags.ref||'-')+'|'+e.tags.highway;by[k]=(by[k]||0)+1}
console.log(by);
// chain ways by ref
const ref=process.argv[3]||'G217';let ws=els.filter(e=>(e.tags.ref||'').includes(ref)).map(e=>({id:e.id,g:e.geometry,n:e.geometry.map(p=>p.lat+','+p.lon),t:e.tags}));
const chains=[];while(ws.length){let c=ws.shift();let g=c.g.slice(),n=c.n.slice(),ids=[c.id],ch=true;while(ch){ch=false;for(let i=0;i<ws.length;i++){const w=ws[i];
 if(w.n[0]===n.at(-1)){g=g.concat(w.g.slice(1));n=n.concat(w.n.slice(1))}
 else if(w.n.at(-1)===n.at(-1)){g=g.concat(w.g.slice().reverse().slice(1));n=n.concat(w.n.slice().reverse().slice(1))}
 else if(w.n.at(-1)===n[0]){g=w.g.slice(0,-1).concat(g);n=w.n.slice(0,-1).concat(n)}
 else if(w.n[0]===n[0]){g=w.g.slice().reverse().slice(0,-1).concat(g);n=w.n.slice().reverse().slice(0,-1).concat(n)}
 else continue; ids.push(w.id);ws.splice(i,1);ch=true;break}}chains.push({g,ids})}
const out=[];
for(const c of chains){const o=c.g[0],P=c.g.map(p=>xy(p,o));const S=[0];for(let i=1;i<P.length;i++)S.push(S[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));
 const L=S.at(-1);if(L<3000)continue;console.log('chain',(L/1000).toFixed(1)+'km',c.g[0].lat.toFixed(3),c.g[0].lon.toFixed(3),'->',c.g.at(-1).lat.toFixed(3),c.g.at(-1).lon.toFixed(3));
 // resample 15m
 const q=[];let j=0;for(let s=0;s<=L;s+=15){while(S[j+1]<s)j++;const t=(s-S[j])/(S[j+1]-S[j]||1);q.push([P[j][0]+t*(P[j+1][0]-P[j][0]),P[j][1]+t*(P[j+1][1]-P[j][1]),c.g[j].lat,c.g[j].lon])}
 const h=q.map((p,i)=>i<q.length-1?Math.atan2(q[i+1][1]-p[1],q[i+1][0]-p[0]):0);const d=h.map((a,i)=>{if(!i||i>h.length-2)return 0;let x=a-h[i-1];while(x>Math.PI)x-=2*Math.PI;while(x<-Math.PI)x+=2*Math.PI;return x});
 const W=Math.round(9000/15);let a=0;const abs=d.map(Math.abs);for(let i=0;i<abs.length;i++){a+=abs[i];if(i>=W)a-=abs[i-W];if(i>=W&&i%40==0){let hp=0;for(let k=i-W+8;k<i;k+=1){let t=0;for(let m=k-8;m<k;m++)t+=d[m];if(Math.abs(t)>2.1){hp++;k+=8}}out.push({turn:a/rad,hp,s:(i-W)*15/1000,A:q[i-W].slice(2).map(x=>+x.toFixed(4)),B:q[i].slice(2).map(x=>+x.toFixed(4)),c:c.ids[0]})}}}
out.sort((a,b)=>b.turn-a.turn);const pick=[];for(const x of out){if(pick.every(p=>p.c!==x.c||Math.abs(p.s-x.s)>7))pick.push(x);if(pick.length>9)break}
console.table(pick.map(x=>({turn:x.turn|0,hairpins:x.hp,startKm:x.s.toFixed(1),A:x.A.join(),B:x.B.join()})));
