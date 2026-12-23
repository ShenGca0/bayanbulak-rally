// node tools/extract_stage.mjs <startKm> <endKm> [folder]  -> <folder>/stage_raw.json + work/map.png   (negative direction: end before start)
import fs from 'fs';import sharp from 'sharp';
const [a,b]=[+process.argv[2],+process.argv[3]].sort((x,y)=>x-y),DIR=process.argv[4]||'data',BACK=+process.argv[2]>+process.argv[3];
const g=JSON.parse(fs.readFileSync(DIR+'/geo.json')),rad=Math.PI/180,R=6371000,n=2**g.Z;
const els=JSON.parse(fs.readFileSync('data/ru.json')).elements.filter(e=>e.geometry&&(e.tags.ref||'').includes('G217'));
const key=p=>p.lat+','+p.lon;const ws=els.map(e=>e.geometry.map(p=>({lat:p.lat,lon:p.lon,tun:!!e.tags.tunnel,br:!!e.tags.bridge,id:e.id})));
let best=[];while(ws.length){let c=ws.shift(),ch=true;while(ch){ch=false;for(let i=0;i<ws.length;i++){const w=ws[i],k0=key(c[0]),k1=key(c.at(-1));
 if(key(w[0])===k1)c=c.concat(w.slice(1));else if(key(w.at(-1))===k1)c=c.concat(w.slice().reverse().slice(1));else if(key(w.at(-1))===k0)c=w.slice(0,-1).concat(c);else if(key(w[0])===k0)c=w.slice().reverse().slice(0,-1).concat(c);else continue;ws.splice(i,1);ch=true;break}}if(c.length>best.length||true)(best.push(c))}
const len=c=>{let L=0;for(let i=1;i<c.length;i++)L+=Math.hypot((c[i].lon-c[i-1].lon)*Math.cos(c[i].lat*rad),c[i].lat-c[i-1].lat)*rad*R;return L};
best.sort((x,y)=>len(y)-len(x));const c=best[0];
const {data,info}=await sharp(DIR+'/dem.png').removeAlpha().raw().toBuffer({resolveWithObject:true});
const elev=(px,py)=>{const f=(x,y)=>{x=Math.max(0,Math.min(info.width-1,x));y=Math.max(0,Math.min(info.height-1,y));const i=(y*info.width+x)*3;return data[i]*256+data[i+1]+data[i+2]/256-32768};const x=Math.floor(px),y=Math.floor(py),u=px-x,v=py-y;return f(x,y)*(1-u)*(1-v)+f(x+1,y)*u*(1-v)+f(x,y+1)*(1-u)*v+f(x+1,y+1)*u*v};
const px=p=>[((p.lon+180)/360*n-g.x0)*256,((1-Math.log(Math.tan(p.lat*rad)+1/Math.cos(p.lat*rad))/Math.PI)/2*n-g.y0)*256];
let s=0;const out=[];for(let i=0;i<c.length;i++){if(i)s+=len([c[i-1],c[i]]);if(s>=a*1000&&s<=b*1000){const [x,y]=px(c[i]);out.push({s:s-a*1000,lat:c[i].lat,lon:c[i].lon,px:x,py:y,h:elev(x,y),tun:c[i].tun,br:c[i].br})}}
if(BACK){out.reverse();const L=out[0].s;for(const p of out)p.s=L-p.s}
fs.writeFileSync(DIR+'/stage_raw.json',JSON.stringify(out));
const lats=out.map(p=>p.lat),lons=out.map(p=>p.lon);console.log('pts',out.length,'lat',Math.min(...lats),Math.max(...lats),'lon',Math.min(...lons),Math.max(...lons));
for(let k=0;k<=(b-a);k+=.5){const p=out.reduce((q,r)=>Math.abs(r.s-k*1000)<Math.abs(q.s-k*1000)?r:q);process.stdout.write(`${k}km:${p.h.toFixed(0)}m${p.tun?'T':''}${p.br?'B':''}  `)}console.log();
const hs=new Uint8Array(info.width*info.height*3);const sat=await sharp(DIR+'/sat.png').removeAlpha().raw().toBuffer();
for(let y=1;y<info.height-1;y++)for(let x=1;x<info.width-1;x++){const i=y*info.width+x,dx=elev(x+1,y)-elev(x-1,y),dy=elev(x,y+1)-elev(x,y-1),l=Math.max(.25,Math.min(1.7,1+(-dx-dy)/22));for(let k=0;k<3;k++)hs[i*3+k]=Math.min(255,sat[i*3+k]*l)}
const P=out.map(p=>p.px.toFixed(1)+','+p.py.toFixed(1)).join(' ');const marks=[];for(let k=0;k<=(b-a);k++){const p=out.reduce((q,r)=>Math.abs(r.s-k*1000)<Math.abs(q.s-k*1000)?r:q);marks.push(`<circle cx="${p.px}" cy="${p.py}" r="6" fill="red"/><text x="${p.px+8}" y="${p.py}" font-size="26" fill="#fff" stroke="#000" stroke-width=".7">${k}</text>`)}
await sharp(Buffer.from(hs),{raw:{width:info.width,height:info.height,channels:3}}).composite([{input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}"><polyline points="${P}" fill="none" stroke="#ffe600" stroke-width="3"/>${marks.join('')}</svg>`)}]).png().toFile('work/map.png');
