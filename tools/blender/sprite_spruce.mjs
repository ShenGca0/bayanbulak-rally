import path from 'path';import sharp from 'sharp';
import { branchGeo, treeGeo } from './geo_spruce.mjs';
import { writeAtomic, OUT, payload } from './encode.mjs';
export async function run({ py, stages, ROOT }) {
  const g = n => path.join(ROOT, 'work/render/geo', n);
  if (stages.has('geo')) console.log('needles', branchGeo(g('spruce_branch')), treeGeo(g('spruce_a'), 11, 1), treeGeo(g('spruce_b'), 23, 0.78));
  if (stages.has('render')) { await py(`import sprites; importlib.reload(sprites)\nsprites.branch(ROOT, 'spruce_branch')`); await py(`import sprites; importlib.reload(sprites)\nsprites.impostors(ROOT, ['spruce_a','spruce_b'])`); }
  if (stages.has('encode')) { for (const [n, q] of [['spruce_branch', 86], ['spruce_imp_albedo', 86], ['spruce_imp_normal', 80]]) { const p = sharp(`${OUT}/${n}.png`); console.log(n, await writeAtomic(n, p.webp({ quality: q, alphaQuality: 92, smartSubsample: true, effort: 5 }))); } console.log(payload()); }
}
