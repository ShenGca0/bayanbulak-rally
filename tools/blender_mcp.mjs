// Client for the locally running "MCP for Blender" add-on (127.0.0.1:9876).
// CLI: node tools/blender_mcp.mjs script.py [timeoutSec]   |   import {blender} from './blender_mcp.mjs'
import net from 'net';import fs from 'fs';import {pathToFileURL} from 'url';
export function blender(type,params={},timeout=300){return new Promise((ok,no)=>{const s=net.connect(9876,'127.0.0.1');let b='';
 const t=setTimeout(()=>{s.destroy();no(new Error('timeout'))},timeout*1000);
 s.on('connect',()=>s.write(JSON.stringify({type,params})));s.on('error',e=>{clearTimeout(t);no(e)});
 s.on('data',d=>{b+=d;try{const r=JSON.parse(b);clearTimeout(t);s.end();r.status==='error'?no(new Error(r.message)):ok(r.result)}catch(e){if(!(e instanceof SyntaxError))throw e}})})}
if(import.meta.url===pathToFileURL(process.argv[1]).href){const r=await blender('execute_code',{code:fs.readFileSync(process.argv[2],'utf8')},+(process.argv[3]||300)).catch(e=>{console.error(e.message);process.exit(1)});console.log(r.result??r)}
