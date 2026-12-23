// All "samples" are computed here, deterministically. Loops are seamless (grains wrap around, noise beds are
// cross-faded at the seam); one-shots end in silence. Expensive painters are generators that yield often, so the
// system can build them a few milliseconds per frame instead of hitching.
import { recSound } from './rec.js';
import { rng } from '../core/noise.js';

const TAU = Math.PI * 2;
const seedOf = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** damped sinusoid added at `at`, wrapping around the buffer when wrap=true */
function mode(d, sr, at, f, tau, amp, ph = 0, wrap = false) {
  const n = Math.min(d.length, Math.ceil(tau * 6.5 * sr)), k = Math.exp(-1 / (tau * sr)), w = TAU * f / sr;
  let e = amp; const c = 2 * Math.cos(w); let s1 = Math.sin(ph - w), s2 = Math.sin(ph - 2 * w);
  for (let i = 0; i < n; i++) {
    const s = c * s1 - s2; s2 = s1; s1 = s;
    let j = at + i; if (j >= d.length) { if (!wrap) break; j -= d.length; }
    d[j] += s * e * Math.min(1, i / 24); e *= k;
  }
}
/** band-limited noise burst: one-pole high/low pass, exponential decay */
function burst(d, sr, at, dur, lo, hi, amp, r, wrap = false, attack = .0008) {
  const n = Math.min(d.length, Math.ceil(dur * sr)), kl = 1 - Math.exp(-TAU * hi / sr), kh = 1 - Math.exp(-TAU * lo / sr), na = Math.max(1, attack * sr);
  let a = 0, b = 0;
  for (let i = 0; i < n; i++) {
    a += kl * (r() * 2 - 1 - a); b += kh * (a - b);
    let j = at + i; if (j >= d.length) { if (!wrap) break; j -= d.length; }
    const x = i / n; d[j] += (a - b) * amp * Math.min(1, i / na) * Math.exp(-x * 4.5) * (1 - x);
  }
}
function normalize(chs, peak) {
  let m = 0; for (const d of chs) for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
  if (m > 0) for (const d of chs) for (let i = 0; i < d.length; i++) d[i] *= peak / m;
}
function removeDC(d) { let s = 0; for (let i = 0; i < d.length; i++) s += d[i]; s /= d.length; for (let i = 0; i < d.length; i++) d[i] -= s; }
function seamless(gen, n, fade) {
  const x = gen(n + fade), d = x.subarray(0, n);
  for (let i = 0; i < fade; i++) { const u = i / fade; d[i] = x[i] * Math.sin(u * Math.PI / 2) + x[n + i] * Math.cos(u * Math.PI / 2); }
  return d;
}

const noiseGen = {
  white: r => n => { const d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = r() * 2 - 1; return d; },
  pink: r => n => { const d = new Float32Array(n); let a = 0, b = 0, c = 0, e = 0, f = 0, g = 0, h = 0; for (let i = 0; i < n; i++) { const w = r() * 2 - 1; a = .99886 * a + w * .0555179; b = .99332 * b + w * .0750759; c = .969 * c + w * .153852; e = .8665 * e + w * .3104856; f = .55 * f + w * .5329522; g = -.7616 * g - w * .016898; d[i] = a + b + c + e + f + g + h + w * .5362; h = w * .115926; } return d; },
  brown: r => n => { const d = new Float32Array(n); let v = 0; for (let i = 0; i < n; i++) { v = v * .996 + (r() * 2 - 1) * .09; d[i] = v; } return d; },
};

// name -> [seconds, channels, peak, painter(chs, sr, r, n)]
const RECIPES = {
  // --- continuous surface / weather loops ------------------------------------------------
  gravel: [3.7, 1, .9, function* ([d], sr, r) { // dense crunch: thousands of small stones
    for (let i = 0; i < 5200; i++) { if (!(i & 63)) yield; burst(d, sr, r() * d.length | 0, .0015 + r() * r() * .012, 250 + r() * 900, 1800 + r() * 6000, .08 + r() * r() * r() * .9, r, true, .0002); }
    for (let i = 0; i < 90; i++) mode(d, sr, r() * d.length | 0, 140 + r() * 380, .006 + r() * .012, .12 + r() * .2, r() * TAU, true);
  }],
  stones: [5.3, 1, .9, ([d], sr, r) => { // stones thrown into the wheel arches / floor pan
    let t = 0;
    while (t < 5.3) {
      t += -Math.log(1 - r() * .999) * .075; const at = (t * sr | 0) % d.length, a = .12 + Math.pow(r(), 3);
      const f = 420 + r() * r() * 3600; mode(d, sr, at, f, .004 + r() * .016, a * .6, 0, true); mode(d, sr, at, f * (1.6 + r()), .003 + r() * .006, a * .3, 1, true);
      burst(d, sr, at, .004 + r() * .008, 900, 7000, a * .7, r, true, .0001);
    }
  }],
  snow: [3.3, 1, .85, function* ([d], sr, r) { // compacting snow: grainy crunch with short creaks
    for (let i = 0; i < 2600; i++) { if (!(i & 31)) yield; burst(d, sr, r() * d.length | 0, .006 + r() * .02, 600 + r() * 500, 2000 + r() * 2200, .15 + r() * r() * .6, r, true, .002); }
    for (let i = 0; i < 70; i++) { const at = r() * d.length | 0; let f = 500 + r() * 500; for (let k = 0; k < 5; k++) { mode(d, sr, at + k * 220, f, .006, .12, 0, true); f *= 1.05; } }
  }],
  grass: [3.9, 1, .8, function* ([d], sr, r) {
    for (let i = 0; i < 900; i++) { if (!(i & 15)) yield; burst(d, sr, r() * d.length | 0, .02 + r() * .06, 900 + r() * 900, 3500 + r() * 3000, .2 + r() * .4, r, true, .008); }
    for (let i = 0; i < 45; i++) mode(d, sr, r() * d.length | 0, 55 + r() * 80, .02 + r() * .03, .25 + r() * .5, 0, true);
  }],
  rainOpen: [4.1, 2, .8, function* (chs, sr, r) {
    for (const d of chs) {
      for (let i = 0; i < 3800; i++) { if (!(i & 127)) yield; burst(d, sr, r() * d.length | 0, .001 + r() * .006, 1500 + r() * 2000, 5000 + r() * 7000, .06 + r() * r() * r() * .8, r, true, .0001); }
      for (let i = 0; i < 160; i++) mode(d, sr, r() * d.length | 0, 1600 + r() * 3000, .002 + r() * .004, .05 + r() * .14, 0, true);
    }
  }],
  rainRoof: [4.3, 2, .85, function* (chs, sr, r) { // drops drumming on the roof panel and windscreen
    for (const d of chs) for (let i = 0; i < 620; i++) {
      if (!(i & 31)) yield;
      const at = r() * d.length | 0, a = .05 + Math.pow(r(), 3) * .7, f = 170 + r() * r() * 900;
      mode(d, sr, at, f, .005 + r() * .014, a * .55, 0, true); mode(d, sr, at, f * 2.76, .003 + r() * .005, a * .3, 0, true);
      burst(d, sr, at, .002 + r() * .004, 2000, 6500, a * .45, r, true, .0001);
    }
  }],
  crickets: [4.6, 2, .7, function* (chs, sr, r) {
    for (let c = 0; c < 2; c++) for (let v = 0; v < 3; v++) {
      yield;
      const f = 3900 + r() * 1500, period = .42 + r() * .5, a = .25 + r() * .7;
      for (let t = r() * period; t < 4.6 - .1; t += period * (.92 + r() * .16))
        for (let k = 0; k < 4; k++) { const at = (t + k * .021) * sr | 0, n = .012 * sr | 0; for (let i = 0; i < n && at + i < chs[c].length; i++) chs[c][at + i] += Math.sin(TAU * f * i / sr) * a * Math.sin(Math.PI * i / n) ** 2; }
    }
  }],
  // --- impacts ---------------------------------------------------------------------------
  metal0: [1.1, 1, .95, ([d], sr, r) => { burst(d, sr, 0, .05, 300, 7000, 1.1, r); for (const [f, t, a] of [[212, .22, .7], [437, .3, .55], [683, .17, .5], [1131, .12, .42], [1873, .09, .3], [2790, .05, .2]]) mode(d, sr, 0, f * (.97 + r() * .06), t, a, r()); mode(d, sr, 0, 62, .07, .9); }],
  metal1: [.9, 1, .95, ([d], sr, r) => { burst(d, sr, 0, .04, 500, 8000, 1.1, r); for (const [f, t, a] of [[318, .16, .7], [575, .2, .6], [941, .11, .5], [1520, .08, .4], [2410, .05, .26]]) mode(d, sr, 0, f * (.97 + r() * .06), t, a, r()); mode(d, sr, 0, 74, .06, .8); }],
  thud0: [.7, 1, .95, ([d], sr, r) => { mode(d, sr, 0, 52, .11, 1); mode(d, sr, 0, 87, .07, .6); burst(d, sr, 0, .22, 60, 700, 1.3, r); burst(d, sr, 0, .03, 800, 4000, .5, r); for (let i = 0; i < 40; i++) burst(d, sr, (r() * r() * .4 * sr) | 0, .004 + r() * .01, 700, 5000, .25 * r(), r); }],
  thud1: [.8, 1, .95, ([d], sr, r) => { mode(d, sr, 0, 41, .13, 1); mode(d, sr, 0, 118, .05, .45); burst(d, sr, 0, .3, 50, 450, 1.5, r); burst(d, sr, 60, .06, 500, 2500, .6, r); }],
  crunch: [.55, 1, .9, ([d], sr, r) => { for (let i = 0; i < 70; i++) { const at = (r() * r() * .32 * sr) | 0; burst(d, sr, at, .003 + r() * .018, 400 + r() * 1200, 2500 + r() * 6000, .2 + r() * .8 * (1 - at / (.5 * sr)), r, false, .0002); if (i % 5 === 0) mode(d, sr, at, 300 + r() * 1500, .012 + r() * .02, .2, 0); } }],
  glass: [.9, 1, .8, ([d], sr, r) => { burst(d, sr, 0, .06, 3000, 11000, .8, r); for (let i = 0; i < 46; i++) mode(d, sr, (r() * r() * .45 * sr) | 0, 2600 + r() * 6800, .012 + r() * .05, .1 + r() * .35, 0); }],
  wood: [.5, 1, .9, ([d], sr, r) => { burst(d, sr, 0, .02, 400, 5000, 1, r); mode(d, sr, 0, 247, .045, .8); mode(d, sr, 0, 612, .03, .6); mode(d, sr, 0, 1090, .016, .35); for (let i = 0; i < 9; i++) burst(d, sr, (r() * .14 * sr) | 0, .008, 600, 4500, r() * .5, r); }],
  plastic: [.3, 1, .8, ([d], sr, r) => { burst(d, sr, 0, .012, 1200, 7000, 1, r); mode(d, sr, 0, 480, .018, .5); mode(d, sr, 0, 1310, .011, .4); }],
  soft: [.45, 1, .85, ([d], sr, r) => { mode(d, sr, 0, 66, .08, .8); burst(d, sr, 0, .2, 90, 900, 1, r, false, .006); }],
  clunk: [.35, 1, .85, ([d], sr, r) => { mode(d, sr, 0, 78, .045, .9); mode(d, sr, 0, 236, .022, .5); mode(d, sr, 40, 870, .008, .25); burst(d, sr, 0, .03, 200, 2600, .6, r); }],
  tick0: [.09, 1, .8, ([d], sr, r) => { mode(d, sr, 0, 1500, .007, .8); burst(d, sr, 0, .01, 1500, 8000, .8, r, false, .0001); }],
  tick1: [.11, 1, .8, ([d], sr, r) => { mode(d, sr, 0, 820, .012, .8); mode(d, sr, 0, 2210, .006, .4); burst(d, sr, 0, .008, 900, 6000, .6, r, false, .0001); }],
  tick2: [.14, 1, .8, ([d], sr, r) => { mode(d, sr, 0, 390, .018, .9); burst(d, sr, 0, .014, 500, 4000, .7, r, false, .0001); }],
  splash: [1.2, 2, .9, (chs, sr, r) => { for (const d of chs) { burst(d, sr, 0, .9, 500, 6500, .9, r, false, .02); burst(d, sr, 0, .25, 80, 900, 1, r); for (let i = 0; i < 220; i++) burst(d, sr, ((.05 + r() * r() * .9) * sr) | 0, .002 + r() * .01, 1800, 9000, r() * .25, r); } }],
  whoosh: [.7, 2, .6, (chs, sr, r) => { for (const d of chs) { const n = d.length; let a = 0, b = 0; for (let i = 0; i < n; i++) { const u = i / n, k = .02 + .2 * Math.sin(Math.PI * u) ** 2; a += k * (r() * 2 - 1 - a); b += k * .25 * (a - b); d[i] = (a - b) * Math.sin(Math.PI * u) ** 2; } } }],
  // --- thunder: a crack followed by overlapping rolling rumbles --------------------------
  thunder0: [6.5, 2, .95, (c, sr, r) => thunder(c, sr, r, .9, 9)],  // generator
  thunder1: [7.5, 2, .95, (c, sr, r) => thunder(c, sr, r, .4, 13)],
  thunder2: [5.5, 2, .95, (c, sr, r) => thunder(c, sr, r, 1.2, 7)],
  // --- wildlife ----------------------------------------------------------------------------
  bird0: [1.6, 1, .6, ([d], sr, r) => { let t = 0; for (let i = 0; i < 14; i++) { const dur = .03 + r() * .06; chirp(d, sr, t, dur, 3200 + r() * 2200, 2600 + r() * 3000, .4 + r() * .6); t += dur + .012 + r() * .05; } }],  // skylark trill
  bird1: [.8, 1, .6, ([d], sr) => { chirp(d, sr, 0, .14, 4200, 3100, 1); chirp(d, sr, .2, .1, 3500, 4600, .8); chirp(d, sr, .36, .2, 4600, 2900, .9); }],
  bird2: [.9, 1, .55, ([d], sr) => { for (let i = 0; i < 6; i++) chirp(d, sr, i * .11, .055, 5200 - i * 120, 4300 - i * 90, 1 - i * .1); }],
  bird3: [1.1, 1, .55, ([d], sr) => { chirp(d, sr, 0, .28, 2300, 2250, .9); chirp(d, sr, .36, .42, 1850, 1780, 1); }],
  eagle: [1.6, 1, .6, ([d], sr, r) => { const n = d.length; let ph = 0, a = 0; for (let i = 0; i < n * .8; i++) { const u = i / (n * .8), f = 2900 - 1100 * u * u + 90 * Math.sin(u * 60); ph += f / sr; a += .2 * (r() * 2 - 1 - a); d[i] = (Math.sin(TAU * ph) + .35 * Math.sin(2 * TAU * ph) + a * .5) * Math.min(1, u * 14) * (1 - u) ** 1.3; } }],
  bell0: [1.4, 1, .7, ([d], sr) => { mode(d, sr, 0, 1040, .34, .8); mode(d, sr, 0, 1567, .2, .5); mode(d, sr, 0, 2793, .1, .3); mode(d, sr, 6000, 1040, .25, .4); }],
  bell1: [1.2, 1, .7, ([d], sr) => { mode(d, sr, 0, 842, .3, .8); mode(d, sr, 0, 1318, .17, .55); mode(d, sr, 0, 2240, .08, .3); }],
  bleat0: [1.0, 1, .7, ([d], sr, r) => bleat(d, sr, r, 330, .8)],
  bleat1: [.8, 1, .7, ([d], sr, r) => bleat(d, sr, r, 415, .55)],
  cheer: [3.8, 2, .8, function* (chs, sr, r) { // crowd: formant voices + claps
    for (const d of chs) {
      for (let v = 0; v < 26; v++) { yield; const at = (r() * 1.1 * sr) | 0, len = ((.8 + r() * 1.6) * sr) | 0, f0 = 180 + r() * 260, fm = 700 + r() * 900; let ph = r(), z1 = 0, z2 = 0, vib = 0, dv = .00012 + r() * .0001; const w = TAU * fm / sr, R = .985, c1 = 2 * R * Math.cos(w), c2 = -R * R;
        for (let i = 0; i < len && at + i < d.length; i++) { vib += dv; if (vib > 1 || vib < -1) dv = -dv; ph += f0 * (1 + .03 * vib) / sr; if (ph > 1) ph -= 1; const y = (ph - .5) + c1 * z1 + c2 * z2; z2 = z1; z1 = y; const u = i / len; d[at + i] += y * .11 * u * (1 - u); } }
      for (let i = 0; i < 600; i++) { if (!(i & 63)) yield; burst(d, sr, (r() * 3.2 * sr) | 0, .012, 900, 3800, .12 + r() * .3, r, false, .0003); }
      const n = d.length; for (let i = 0; i < n; i++) d[i] *= Math.min(1, i / (.35 * sr)) * Math.min(1, (n - i) / (1.6 * sr));
    }
  }],
  // --- impulse responses ---------------------------------------------------------------
  tunnelIR: [2.7, 2, .9, (chs, sr, r) => {
    for (const d of chs) {
      let a = 0; const n = d.length;
      for (let i = (.012 * sr) | 0; i < n; i++) { const t = i / sr; a += (.55 * Math.exp(-t * 1.2) + .08) * (r() * 2 - 1 - a); d[i] = a * Math.exp(-t * 2.55) * .34; }
      // wall and roof slap-backs of a ~9 m wide bore
      for (const [t, g] of [[.017, .8], [.026, .62], [.043, .5], [.052, .44], [.069, .34], [.095, .27], [.131, .2]]) d[((t + r() * .003) * sr) | 0] += g * (r() > .5 ? 1 : -1);
    }
  }],
};
function* thunder(chs, sr, r, crack, rolls) {
  for (const d of chs) {
    burst(d, sr, 0, .25, 200, 5000, crack, r, false, .002);
    burst(d, sr, (.05 * sr) | 0, .4, 90, 2200, crack * .8, r, false, .004);
    for (let i = 0; i < rolls; i++) yield, burst(d, sr, (Math.pow(r(), 1.3) * d.length * .55) | 0, .9 + r() * 2.2, 18, 90 + r() * 300, 1.5 * (1 - i / (rolls * 1.6)), r, false, .05 + r() * .2);
    const n = d.length; for (let i = 0; i < n; i++) d[i] *= Math.min(1, (n - i) / (sr * 1.2));
  }
}
function chirp(d, sr, t0, dur, f0, f1, amp) {
  const at = (t0 * sr) | 0, n = (dur * sr) | 0; let ph = 0;
  for (let i = 0; i < n && at + i < d.length; i++) { const u = i / n; ph += (f0 + (f1 - f0) * u) / sr; d[at + i] += (Math.sin(TAU * ph) + .12 * Math.sin(2 * TAU * ph)) * amp * Math.sin(Math.PI * u) ** 2; }
}
function bleat(d, sr, r, f0, dur) {
  const n = (dur * sr) | 0; let ph = 0; const z = [0, 0, 0, 0];
  const form = [[760, .975], [1650, .97]];
  for (let i = 0; i < n; i++) {
    const t = i / sr, u = i / n; ph += f0 * (1 - .12 * u + .02 * Math.sin(TAU * 7.5 * t)) / sr; if (ph > 1) ph -= 1;
    const x = (ph - .5) + (r() - .5) * .12; let y = 0;
    for (let k = 0; k < 2; k++) { const [f, R] = form[k], v = x + 2 * R * Math.cos(TAU * f / sr) * z[2 * k] - R * R * z[2 * k + 1]; z[2 * k + 1] = z[2 * k]; z[2 * k] = v; y += v * (k ? .5 : 1); }
    d[i] = y * Math.min(1, u * 12) * Math.min(1, (1 - u) * 5) * (.62 + .38 * Math.sin(TAU * 11 * t));
  }
}

export class Buffers {
  constructor(ac) { this.ac = ac; this.cache = new Map(); this.queue = []; this.jobs = new Map(); this.cur = null; this.maxSliceMs = 0; }
  has(name) { return this.cache.has(name); }
  /** build synchronously (cheap sounds, or when something cannot wait) */
  get(name) {
    let b = this.cache.get(name); if (b) return b;
    const j = this._job(name); while (!j.gen.next().done);
    return this._finish(j);
  }
  /** build in the background; cb(buffer) runs when ready (immediately if cached) */
  request(name, cb) {
    const b = this.cache.get(name); if (b) { cb?.(b); return; }
    const j = this._job(name); if (cb) j.cbs.push(cb);
    if (!j.queued) { j.queued = true; this.queue.push(j); }
  }
  /** advance queued jobs for at most `budget` milliseconds */
  pump(budget = 3) {
    if (!this.queue.length) return;
    const t0 = performance.now(); let t = t0;
    while (this.queue.length) {
      const j = this.queue[0];
      if (this.cache.has(j.name)) { this.queue.shift(); continue; }
      const done = j.gen.next().done;
      if (done) { this.queue.shift(); this._finish(j); }
      t = performance.now(); if (t - t0 >= budget) break;
    }
    this.maxSliceMs = Math.max(this.maxSliceMs, t - t0);
  }
  flush() { while (this.queue.length) { const j = this.queue.shift(); if (!this.cache.has(j.name)) { while (!j.gen.next().done); this._finish(j); } } }
  _job(name) {
    let j = this.jobs.get(name); if (j) return j;
    j = { name, cbs: [], queued: false, buffer: null, gen: null }; j.gen = this._paint(j); this.jobs.set(name, j); return j;
  }
  _finish(j) {
    this.cache.set(j.name, j.buffer); this.jobs.delete(j.name);
    for (const cb of j.cbs) cb(j.buffer);
    return j.buffer;
  }
  *_paint(job) {
    const name = job.name; let b;
    const sr = this.ac.sampleRate, r = rng(seedOf(name));
    const real = recSound(name);
    if (real) { b = this.ac.createBuffer(1, real.pcm.length, real.sr); b.copyToChannel(real.pcm, 0); }
    else if (noiseGen[name]) {
      const n = sr * (name === 'white' ? 2 : 4), d = seamless(noiseGen[name](r), n, sr >> 3); removeDC(d); normalize([d], .9);
      b = this.ac.createBuffer(1, n, sr); b.copyToChannel(d, 0);
    } else {
      const [sec, ch, peak, paint] = RECIPES[name]; const n = Math.round(sec * sr); b = this.ac.createBuffer(ch, n, sr);
      const chs = []; for (let c = 0; c < ch; c++) chs.push(b.getChannelData(c));
      const work = paint(chs, sr, r, n); if (work && work.next) yield* work;
      if (name !== 'tunnelIR') { for (const d of chs) removeDC(d); } yield; normalize(chs, peak);
    }
    job.buffer = b;
  }
}
