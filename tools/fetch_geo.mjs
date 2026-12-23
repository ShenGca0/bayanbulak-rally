// node tools/fetch_geo.mjs [w,s,e,n] [folder]   elevation (AWS terrain tiles) and satellite colour (EOX Sentinel-2 cloudless) -> <folder>/dem.png, sat.png, geo.json
import fs from 'fs';import sharp from 'sharp';
const [bw,bs,be,bn]=(process.argv[2]||'83.355,42.425,83.485,42.525').split(',').map(Number),DIR=process.argv[3]||'data',B={w:bw,e:be,s:bs,n:bn};fs.mkdirSync(DIR,{recursive:true});const Z=14,n=2**Z,rad=Math.PI/180;
const tx=l=>(l+180)/360*n,ty=a=>(1-Math.log(Math.tan(a*rad)+1/Math.cos(a*rad))/Math.PI)/2*n;
const x0=Math.floor(tx(B.w)),x1=Math.floor(tx(B.e)),y0=Math.floor(ty(B.n)),y1=Math.floor(ty(B.s));
const W=(x1-x0+1)*256,H=(y1-y0+1)*256;const jobs=[];
for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){jobs.push(['dem',x,y,`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`]);jobs.push(['sat',x,y,`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${Z}/${y}/${x}.jpg`])}
const parts={dem:[],sat:[]};let bad=0;
const one=async([k,x,y,u])=>{for(let t=0;t<3;t++){try{const r=await fetch(u,{headers:{'user-agent':'rally-game-builder/1.0'},signal:AbortSignal.timeout(15000)});if(!r.ok)throw r.status;const b=Buffer.from(await r.arrayBuffer());parts[k].push({input:b,left:(x-x0)*256,top:(y-y0)*256});return}catch(e){if(t==2){bad++;console.log(k,x,y,String(e))}}}};
let i=0;await Promise.all(Array.from({length:8},async()=>{while(i<jobs.length)await one(jobs[i++])}));
for(const k of ['dem','sat'])if(parts[k].length)await sharp({create:{width:W,height:H,channels:3,background:'#000'}}).composite(parts[k]).png().toFile(`${DIR}/${k}.png`);
fs.writeFileSync(DIR+'/geo.json',JSON.stringify({Z,x0,y0,W,H,B}));console.log({W,H,bad,dem:parts.dem.length,sat:parts.sat.length});
