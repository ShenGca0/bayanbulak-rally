// Re-renders the textures in src/assets/tex.   node tools/blender/render.mjs <name...> [--stage=geo,render,post,encode]
//   materials: asphalt gravel rock scree grass dirt snow concrete
//   sprites:   grass_atlas spruce_branch spruce_imp      volume: smoke_flip
// Geometry is modelled with three.js (geo_*.mjs), rendered in Blender through the MCP add-on (bake_lib.py / *.py),
// encoded to WebP with sharp. Needs Blender running with the add-on on 127.0.0.1:9876.
//
// Conventions of the outputs
//   <mat>_albedo  sRGB.  <mat>_normal  tangent space, OpenGL (+X right, +Y up = green), for flipY textures.
//   <mat>_orh     linear. R = ambient occlusion, G = roughness, B = height (0..1 over the range printed by the bake).
import fs from 'fs';
import path from 'path';
import { blender } from '../blender_mcp.mjs';
import { MATERIALS } from './geo_materials.mjs';
import { encodeMaterial } from './encode.mjs';

const ROOT = process.cwd().replace(/\\/g, '/');
const args = process.argv.slice(2);
const names = args.filter(a => !a.startsWith('--'));
const stages = new Set((args.find(a => a.startsWith('--stage='))?.slice(8) || 'geo,render,post,encode').split(','));

export async function py(body, timeout = 600) {
  const code = `import sys, importlib
p = ${JSON.stringify(ROOT + '/tools/blender')}
if p not in sys.path: sys.path.insert(0, p)
sys.dont_write_bytecode = True
import bake_lib; importlib.reload(bake_lib)
ROOT = ${JSON.stringify(ROOT)}
${body}
`;
  const r = await blender('execute_code', { code }, timeout);
  const out = (r.result ?? JSON.stringify(r)).toString().trim();
  if (out) console.log(out);
  return out;
}
const pyLit = o => `__import__('json').loads(${JSON.stringify(JSON.stringify(o))})`;

async function material(name) {
  const def = MATERIALS[name];
  if (stages.has('geo')) { const t = Date.now(); def.build(path.join(ROOT, 'work/render/geo', name)); console.log(name, 'geo', ((Date.now() - t) / 1000).toFixed(1) + 's'); }
  if (stages.has('render')) {
    const o = pyLit(def.bake || {}), n = JSON.stringify(name);
    await py(`bake_lib.bake_load(${n}, ROOT, ${def.L}, ${o})`);
    for (let k = 0; k < 3; k++) await py(`bake_lib.bake_pass(${n}, ROOT, ${k}, ${o})`);
    await py('bake_lib.bake_done()');
  }
  if (stages.has('post')) {
    const out = await py(`bake_lib.post_material(${JSON.stringify(name)}, ROOT, ${def.L}, ${pyLit(def.post || {})})`);
    fs.mkdirSync('work/render/stats', { recursive: true });
    fs.writeFileSync(`work/render/stats/${name}.json`, out.split('\n').filter(l => l.startsWith('{')).pop() || '{}');
  }
  if (stages.has('encode')) await encodeMaterial(name, def.webp || {});
}

for (const n of names) {
  if (MATERIALS[n]) await material(n);
  else {
    const m = await import(`./sprite_${n}.mjs`);
    await m.run({ py, pyLit, stages, ROOT });
  }
}
