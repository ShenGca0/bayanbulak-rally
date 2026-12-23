// PNG (work/render/out) -> WebP, written atomically into src/assets/tex; also a 3x3 tiled preview.
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

export const TEX = 'src/assets/tex';
export const OUT = 'work/render/out';
sharp.cache(false);

export async function writeAtomic(name, pipeline) {
  fs.mkdirSync('work/render/webp', { recursive: true });
  fs.mkdirSync(TEX, { recursive: true });
  const tmp = `work/render/webp/${name}.webp`;
  await pipeline.toFile(tmp);
  const dst = `${TEX}/${name}.webp`;
  for (let i = 0; ; i++) {
    try { fs.copyFileSync(tmp, dst + '.tmp'); fs.renameSync(dst + '.tmp', dst); break; } catch (e) { if (i > 20) throw e; await new Promise(r => setTimeout(r, 250)); }
  }
  return fs.statSync(dst).size;
}

/** mean absolute error per channel (0-255) of the encoded file against its source */
export async function codecError(src, webp) {
  const a = await sharp(src).raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
  const ch = a.info.channels, e = new Array(ch).fill(0), n = a.info.width * a.info.height;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) e[c] += Math.abs(a.data[i * ch + c] - b.data[i * b.info.channels + c]);
  return e.map(v => +(v / n).toFixed(2));
}

export async function encodeMaterial(name, q = {}) {
  const opt = {
    albedo: { quality: q.albedo ?? 84, smartSubsample: true, effort: 6 },
    // normals: lossy WebP is always 4:2:0 and damages X/Y, so use near-lossless
    normal: { nearLossless: true, quality: q.normal ?? 20, effort: 5 },
    orh: { quality: q.orh ?? 84, smartSubsample: true, effort: 6 },
  };
  const rep = [];
  for (const k of ['albedo', 'normal', 'orh']) {
    const src = `${OUT}/${name}_${k}.png`;
    const bytes = await writeAtomic(`${name}_${k}`, sharp(src).removeAlpha().webp(opt[k]));
    rep.push(`${k} ${(bytes / 1024).toFixed(0)}KB err ${(await codecError(src, `${TEX}/${name}_${k}.webp`)).join('/')}`);
  }
  console.log(name, rep.join(' | '), '| payload so far', JSON.stringify(payload()));
  await preview(name);
}

export function payload() {
  const fsize = f => fs.statSync(`${TEX}/${f}`).size;
  const list = fs.readdirSync(TEX).filter(f => /\.(webp|png|jpg)$/.test(f));
  return { files: list.length, MB: +(list.reduce((a, f) => a + fsize(f), 0) / 1e6).toFixed(2) };
}

export async function preview(name) {
  fs.mkdirSync('work/render/preview', { recursive: true });
  const rows = [];
  for (const k of ['albedo', 'normal', 'orh']) {
    const f = `${TEX}/${name}_${k}.webp`;
    const small = await sharp(f).resize(256, 256).png().toBuffer();
    const tiled = await sharp({ create: { width: 768, height: 768, channels: 3, background: '#000' } })
      .composite([0, 1, 2].flatMap(j => [0, 1, 2].map(i => ({ input: small, left: i * 256, top: j * 256 })))).png().toBuffer();
    rows.push(tiled);
  }
  await sharp({ create: { width: 768 * 3 + 16, height: 768, channels: 3, background: '#f0f' } })
    .composite(rows.map((input, i) => ({ input, left: i * 776, top: 0 }))).jpeg({ quality: 90 }).toFile(`work/render/preview/${name}_tiled.jpg`);
  // 1:1 crop across the wrap corner (seam check) + full-res centre crop
  const big = await sharp(`${TEX}/${name}_albedo.webp`).png().toBuffer();
  const tile4 = await sharp({ create: { width: 2048, height: 2048, channels: 3, background: '#000' } })
    .composite([[0, 0], [1024, 0], [0, 1024], [1024, 1024]].map(([left, top]) => ({ input: big, left, top }))).png().toBuffer();
  const seam = await sharp(tile4).extract({ left: 768, top: 768, width: 512, height: 512 }).png().toBuffer();
  const nb = await sharp(`${TEX}/${name}_normal.webp`).extract({ left: 256, top: 256, width: 512, height: 512 }).png().toBuffer();
  await sharp({ create: { width: 2064, height: 1024, channels: 3, background: '#f0f' } })
    .composite([{ input: await sharp(seam).resize(1024, 1024, { kernel: 'nearest' }).png().toBuffer(), left: 0, top: 0 },
      { input: await sharp(nb).resize(1024, 1024, { kernel: 'nearest' }).png().toBuffer(), left: 1040, top: 0 }])
    .jpeg({ quality: 90 }).toFile(`work/render/preview/${name}_crop.jpg`);
}
