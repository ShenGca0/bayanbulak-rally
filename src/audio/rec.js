// Embedded field recordings (tools/engine_rec.mjs): 32 kHz mono, 4-bit IMA ADPCM. Sources and licences: src/data/credits.js.
import bin from '../assets/snd/rec.bin';
export { CREDITS, LICENCES } from '../data/credits.js';
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8], ST = [7]; while (ST.length < 89) ST.push(Math.min(32767, Math.max(ST[ST.length - 1] + 1, Math.floor(ST[ST.length - 1] * 1.1 + .5))));
export function decodeAdpcm(u8, o, n) {
  const x = new Float32Array(n); let p = 0, ix = 0;
  for (let i = 0; i < n; i++) { const c = i & 1 ? u8[o + (i >> 1)] >> 4 : u8[o + (i >> 1)] & 15, st = ST[ix]; let v = st >> 3; if (c & 4) v += st; if (c & 2) v += st >> 1; if (c & 1) v += st >> 2; p = Math.max(-32768, Math.min(32767, p + (c & 8 ? -v : v))); ix = Math.max(0, Math.min(88, ix + IDX[c & 7])); x[i] = p / 32768; }
  return x;
}
let head = null, base = 0; const done = new Map();
function open() { if (!head) { const l = bin[0] | bin[1] << 8 | bin[2] << 16 | bin[3] << 24; head = JSON.parse(new TextDecoder().decode(bin.subarray(4, 4 + l))); base = 4 + l; } return head; }
const pcm = it => { let x = done.get(it); if (!x) done.set(it, x = decodeAdpcm(bin, base + it.off, it.n)); return x; };
/** recorded pulls and overruns of one car, with the length of every engine cycle in samples */
export const engineRec = id => open().items.filter(i => i.car === id && i.kind !== 'snd').map(i => ({ kind: i.kind, sr: head.sr, mk: i.mk, pcm: pcm(i) }));
export const recSound = name => { const i = open().items.find(q => q.kind === 'snd' && q.car === name); return i ? { sr: head.sr, pcm: pcm(i) } : null; };
