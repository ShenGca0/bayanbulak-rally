// Check tool: lights the baked maps (albedo, normal, AO) with a low sun. Left one tile at 1:1, right 3x3 tiled.
// node tools/blender/relight.mjs <name> [azimuthDeg=150] [elevationDeg=22]
import sharp from 'sharp';
sharp.cache(false);
const [name, azd = '150', eld = '22'] = process.argv.slice(2);
const load = async k => (await sharp(`src/assets/tex/${name}_${k}.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }));
const A = await load('albedo'), N = await load('normal'), O = await load('orh'), w = A.info.width;
const lin = Float32Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
const srgb = x => 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(Math.min(1, x), 1 / 2.4) - 0.055);
const az = +azd * Math.PI / 180, el = +eld * Math.PI / 180, L = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
const out = Buffer.alloc(w * w * 3);
const gain = name === 'snow' ? 0.75 : 1;
for (let i = 0; i < w * w; i++) {
  let nx = N.data[i * 3] / 127.5 - 1, ny = N.data[i * 3 + 1] / 127.5 - 1, nz = N.data[i * 3 + 2] / 127.5 - 1;
  const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
  const d = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]), ao = O.data[i * 3] / 255;
  for (let c = 0; c < 3; c++) out[i * 3 + c] = srgb(lin[A.data[i * 3 + c]] * gain * (0.4 * ao * (c === 2 ? 1.15 : 1) + d * 2.3 * (c === 2 ? 0.9 : 1)));
}
const one = await sharp(out, { raw: { width: w, height: w, channels: 3 } }).png().toBuffer();
const small = await sharp(one).resize(341, 341).png().toBuffer();
const tiled = await sharp({ create: { width: 1023, height: 1023, channels: 3, background: '#000' } })
  .composite([0, 1, 2].flatMap(j => [0, 1, 2].map(i => ({ input: small, left: i * 341, top: j * 341 })))).png().toBuffer();
await sharp({ create: { width: 2057, height: 1024, channels: 3, background: '#f0f' } })
  .composite([{ input: one, left: 0, top: 0 }, { input: tiled, left: 1034, top: 0 }]).jpeg({ quality: 90 }).toFile(`work/render/preview/${name}_lit.jpg`);
