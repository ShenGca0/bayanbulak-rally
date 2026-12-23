// Supervisor watch: prints one line per meaningful change. Used by the director only. Read-only on src/ and work/.
import fs from 'fs';import path from 'path';import net from 'net';import os from 'os';import esbuild from 'esbuild';
const M={terrain:['src/terrain','work/terrain'],sky:['src/sky','work/sky'],vehicle:['src/vehicle','work/vehicle'],'cars-a':['src/cars/index.js','src/cars/kit.js','src/cars/polo.js','src/cars/quattro.js','work/cars-a'],'cars-b':['src/cars/delta.js','src/cars/impreza.js','src/cars/kitb.js','work/cars-b'],props:['src/props','work/props'],fx:['src/fx','work/fx'],ui:['src/ui','work/ui'],audio:['src/audio','work/audio'],render:['src/assets/tex','tools/blender','work/render']};
const walk=(p,o=[])=>{try{const s=fs.statSync(p);if(s.isDirectory())for(const f of fs.readdirSync(p))walk(path.join(p,f),o);else o.push([p,s.mtimeMs,s.size])}catch{}return o};
const core=()=>walk('src/core').concat(walk('src/main.js'),walk('src/stubs'),walk('src/data'),walk('tools/build.mjs'),walk('tools/shot.mjs'),walk('docs')).map(f=>f[0]+f[1]).join();
const st={};for(const k in M)st[k]={src:0,img:new Set(),last:Date.now(),stall:0,err:'',seen:false};let c0=core(),low=0,bl=true,first=true;
const say=(...a)=>console.log(new Date().toTimeString().slice(0,5),...a);
const syntax=async f=>{try{await esbuild.transform(fs.readFileSync(f,'utf8'),{loader:'js',logLevel:'silent'});return''}catch(e){return path.basename(f)+': '+(e.errors?.[0]?.text||e.message).slice(0,120)}};
const tick=async()=>{const out=[];for(const k in M){const fs_=M[k].flatMap(p=>walk(p)),s=st[k];const m=fs_.reduce((a,f)=>Math.max(a,f[1]),0);if(m>s.last){s.last=m;s.stall=0}
  const src=fs_.filter(f=>f[0].startsWith('src')),lines=src.filter(f=>f[0].endsWith('.js')).reduce((a,f)=>a+fs.readFileSync(f[0],'utf8').split('\n').length,0);const kb=Math.round(src.reduce((a,f)=>a+f[2],0)/1024);
  const imgs=fs_.filter(f=>/\.(jpg|png|webp)$/.test(f[0])&&Date.now()-f[1]>3000).map(f=>f[0].replaceAll('\\','/')+'@'+Math.round(f[1])),fresh=imgs.filter(i=>!s.img.has(i));fresh.forEach(i=>s.img.add(i));
  const d=kb-s.src;if(!first&&(Math.abs(d)>=Math.max(6,s.src*.12)||fresh.length>=4||(fresh.length&&!s.seen))){s.src=kb;if(fresh.length)s.seen=true;out.push(`${k}: ${src.length} files ${kb}KB ${lines}L${fresh.length?` +${fresh.length} img e.g. ${fresh.at(-1).split('@')[0]}`:''}`)}else if(first)s.src=kb;
  const idle=(Date.now()-s.last)/60000;if(idle>14&&!s.stall){s.stall=1;out.push(`ALERT ${k} no file activity for ${idle|0} min`)}
  if(idle>4){let e='';for(const f of src)if(f[0].endsWith('.js')){e=await syntax(f[0]);if(e)break}if(e&&e!==s.err)out.push(`ALERT ${k} syntax ${e}`);s.err=e}}
 const c=core();if(c!==c0){c0=c;out.push('ALERT core/main/tools/docs changed by someone')}
 const g=os.freemem()/2**30;if(g<2&&!low){low=1;out.push(`ALERT free RAM ${g.toFixed(1)}GB`)}if(g>3.5)low=0;
 const ok=await new Promise(r=>{const s=net.connect(9876,'127.0.0.1');s.on('connect',()=>{s.destroy();r(true)});s.on('error',()=>r(false));setTimeout(()=>{s.destroy();r(true)},1500)});if(ok!==bl){bl=ok;out.push(ok?'blender back':'ALERT blender port down')}
 first=false;if(out.length)say(out.join(' | '))};
const once=process.argv.includes('--once');if(once){first=false;await tick();process.exit()}
await tick();say('watch started');setInterval(()=>tick().catch(e=>say('watch error',e.message)),120000);
