// node tools/voice_pack.mjs [work/voice/v.f32]  — cuts the pace-note recording (Freesound 833028, CC BY 4.0) into words → src/assets/snd/voice_en.bin
// input: 24 kHz mono float from tools/voice_decode.mjs; tools/voice_cuts.json = [start,end] seconds of the 94 calls, in the order of the author's own time table
import fs from 'fs';
const b = fs.readFileSync(process.argv[2] || 'work/voice/v.f32'), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), sr = 24000, S = JSON.parse(fs.readFileSync('tools/voice_cuts.json'));
const id = {}, tri = (i, n) => { id[n] = i; id['into-' + n] = i + 1; id['and-' + n] = i + 2; };
['c5', 'c4', 'c3', 'c2', 'c1', 'go'].forEach((n, i) => { id[n] = i; });
for (let g = 1; g <= 5; g++) { tri(7 + (g - 1) * 6, g + '-left'); tri(10 + (g - 1) * 6, g + '-right'); }
Object.assign(id, { opens: 37, tightens: 38, overcrest: 45, care: 50, caution: 51, dcaution: 52, dontcut: 54, dirt: 73, tarmac: 76 }); tri(41, 'crest');
for (let k = 0; k < 17; k++) id['n' + (40 + k * 10)] = 55 + k;
tri(81, 'hairpin-left'); tri(84, 'hairpin-right'); tri(87, 'square-left'); tri(90, 'square-right');
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8], ST = [7]; while (ST.length < 89) ST.push(Math.min(32767, Math.max(ST[ST.length - 1] + 1, Math.floor(ST[ST.length - 1] * 1.1 + .5))));
const enc = s => { const o = new Uint8Array(s.length + 1 >> 1); let p = 0, ix = 0; for (let i = 0; i < s.length; i++) { const st = ST[ix]; let d = Math.max(-32768, Math.min(32767, Math.round(s[i] * 32767))) - p, c = 0; if (d < 0) { c = 8; d = -d; } let v = st >> 3; if (d >= st) { c |= 4; d -= st; v += st; } if (d >= st >> 1) { c |= 2; d -= st >> 1; v += st >> 1; } if (d >= st >> 2) { c |= 1; v += st >> 2; } p = Math.max(-32768, Math.min(32767, p + (c & 8 ? -v : v))); ix = Math.max(0, Math.min(88, ix + IDX[c & 7])); o[i >> 1] |= i & 1 ? c << 4 : c; } return o; };
const clips = {}, parts = []; let off = 0, sec = 0;
for (const [name, i] of Object.entries(id)) {
  const a = Math.round((S[i][0] - .012) * sr), z = Math.round((S[i][1] + .03) * sr), s = Float32Array.from(x.subarray(a, z)); let e = 0, pk = 0; for (const v of s) { e += v * v; pk = Math.max(pk, Math.abs(v)); }
  const g = Math.min(.92 / pk, .20 / Math.sqrt(e / s.length)); for (let k = 0; k < s.length; k++) s[k] *= g * Math.min(1, k / 120, (s.length - 1 - k) / 600);
  const u = enc(s); clips[name] = { off, n: s.length }; parts.push(u); off += u.length; sec += s.length / sr;
}
const h = Buffer.from(JSON.stringify({ sr, clips })), l = Buffer.alloc(4); l.writeUInt32LE(h.length); fs.writeFileSync('src/assets/snd/voice_en.bin', Buffer.concat([l, h, ...parts]));
console.log(Object.keys(clips).length, 'clips', sec.toFixed(1) + ' s', ((off + h.length) / 1024).toFixed(0) + ' KB');
