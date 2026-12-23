// node tools/voice_decode.mjs <in.mp3> <out.f32> [rate]  — the browser decodes, nothing leaves the machine
import puppeteer from 'puppeteer-core';import fs from 'fs';
const [,,inp,out,rate='24000']=process.argv;
const b=await puppeteer.launch({executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1255/chrome-win64/chrome.exe',headless:true,args:['--no-first-run']});
try{const p=await b.newPage();const r=await p.evaluate(async(s,sr)=>{const u=Uint8Array.from(atob(s),c=>c.charCodeAt(0));const a=await new OfflineAudioContext(1,1,sr).decodeAudioData(u.buffer);const o=new OfflineAudioContext(1,a.length,sr),n=o.createBufferSource();n.buffer=a;n.connect(o.destination);n.start();const x=(await o.startRendering()).getChannelData(0),y=new Uint8Array(x.buffer);let q='';for(let i=0;i<y.length;i+=32768)q+=String.fromCharCode.apply(null,y.subarray(i,i+32768));return[a.numberOfChannels,a.duration,btoa(q)]},fs.readFileSync(inp).toString('base64'),+rate);
fs.writeFileSync(out,Buffer.from(r[2],'base64'));console.log('channels',r[0],'sec',r[1].toFixed(2));}finally{await b.close()}
