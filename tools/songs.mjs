// Prepares a folder of songs for the local edition: copies them next to the game and measures each one once, so the
// spectrum and the tunnel lights can follow the music even from file:// pages (where the browser hides audio samples).
//   node tools/songs.mjs "<folder with songs>" dist/music        -> dist/music/*.mp3 + src/assets/songs.local.json (never committed)
import puppeteer from 'puppeteer-core';import fs from 'fs';import path from 'path';import http from 'http';
const [src,dst]=process.argv.slice(2),OUT='src/assets/songs.local.json';fs.mkdirSync(dst,{recursive:true});
const files=fs.readdirSync(src).filter(f=>/\.(mp3|m4a|ogg|opus|flac|wav)$/i.test(f)).sort((a,b)=>a.localeCompare(b));
const old=fs.existsSync(OUT)?JSON.parse(fs.readFileSync(OUT,'utf8')):[],have=new Map(old.map(o=>[o.file+o.bytes,o])),todo=[],done=[];
for(const f of files){const p=path.join(src,f),bytes=fs.statSync(p).size,q=path.join(dst,f);if(!fs.existsSync(q)||fs.statSync(q).size!==bytes)fs.copyFileSync(p,q);const o=have.get(f+bytes);o?done.push(o):todo.push({f,p,bytes})}
if(todo.length){
  const srv=http.createServer((q,r)=>{const i=+q.url.slice(1);if(q.url==='/'){r.setHeader('content-type','text/html');return r.end('<p>')}if(!todo[i])return r.writeHead(404).end();fs.createReadStream(todo[i].p).pipe(r)}).listen(0,'127.0.0.1');await new Promise(r=>srv.on('listening',r));
  const b=await puppeteer.launch({executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1255/chrome-win64/chrome.exe',headless:true});
  const kill=setTimeout(()=>{console.log('TIMEOUT');b.close().finally(()=>process.exit(2))},100e3);
  const page=await b.newPage();await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  const one=async i=>{const r=await page.evaluate(async i=>{ // 8 bands, 15 frames a second, 8 bit
    const buf=await(await fetch('/'+i)).arrayBuffer(),SR=22050,oc=new OfflineAudioContext(1,1,SR),a=await oc.decodeAudioData(buf),n=a.length,L=a.getChannelData(0),R=a.numberOfChannels>1?a.getChannelData(1):L;
    const N=1024,hop=SR/15,F=Math.floor((n-N)/hop),E=[40,110,230,450,900,1800,3600,6500,10500],re=new Float32Array(N),im=new Float32Array(N),win=Float32Array.from({length:N},(_,k)=>.5-.5*Math.cos(2*Math.PI*k/N)),out=new Float32Array(F*8),rms=[];
    const fft=()=>{for(let i=1,j=0;i<N;i++){let b=N>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}for(let len=2;len<=N;len<<=1){const an=-2*Math.PI/len,wr=Math.cos(an),wi=Math.sin(an);for(let i=0;i<N;i+=len){let cr=1,ci=0;for(let k=0;k<len/2;k++){const p=i+k,q=p+len/2,xr=re[q]*cr-im[q]*ci,xi=re[q]*ci+im[q]*cr;re[q]=re[p]-xr;im[q]=im[p]-xi;re[p]+=xr;im[p]+=xi;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t}}}};
    for(let f=0;f<F;f++){const o=Math.floor(f*hop);let s=0;for(let k=0;k<N;k++){const v=(L[o+k]+R[o+k])*.5;re[k]=v*win[k];im[k]=0;s+=v*v}rms.push(s/N);fft();for(let b=0;b<8;b++){let p=0,c=0;for(let k=Math.max(1,Math.floor(E[b]*N/SR));k<=E[b+1]*N/SR&&k<N/2;k++){p+=re[k]*re[k]+im[k]*im[k];c++}out[f*8+b]=Math.sqrt(p/Math.max(1,c))}}
    const u=new Uint8Array(F*8);for(let b=0;b<8;b++){const s=[];for(let f=0;f<F;f++)s.push(out[f*8+b]);s.sort((x,y)=>x-y);const hi=s[Math.floor(F*.985)]||1;for(let f=0;f<F;f++)u[f*8+b]=Math.min(255,Math.round(255*Math.sqrt(out[f*8+b]/hi)))}
    const gate=rms.reduce((a,b)=>a+b,0)/rms.length*.1,g=rms.filter(x=>x>gate),db=10*Math.log10(g.reduce((a,b)=>a+b,0)/g.length);let t='';for(let i=0;i<u.length;i+=8192)t+=String.fromCharCode(...u.subarray(i,i+8192));return{dur:+a.duration.toFixed(2),db:+db.toFixed(1),env:btoa(t)}},i);
    const t=todo[i],m=t.f.replace(/\.\w+$/,'').match(/^(.*?) - (.*)$/);done.push({file:t.f,bytes:t.bytes,title:m?m[2].trim():t.f,artist:m?m[1].split('_').join(' / '):'',...r});console.log(t.f,r.dur+'s',r.db+'dB')};
  const q=todo.map((_,i)=>i);await Promise.all([0,1,2].map(async()=>{while(q.length)await one(q.shift())}));clearTimeout(kill);await b.close();srv.close();
}
done.sort((a,b)=>a.file.localeCompare(b.file));fs.writeFileSync(OUT,JSON.stringify(done));console.log(done.length,'songs',(fs.statSync(OUT).size/1024|0)+' KB');
