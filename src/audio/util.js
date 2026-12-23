// Shared plumbing: click-free parameter writes, node construction and one-shot voice accounting.
export const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const MAX_VOICES = 40;
const LONG = new Set(['thunder0', 'thunder1', 'thunder2', 'cheer', 'rainOpen', 'gravel', 'snow', 'grass']);

export class Kit {
  constructor(ac, buffers) { this.ac = ac; this.buffers = buffers; this.active = 0; this.created = 0; this.ended = 0; this.peakActive = 0; this.dropped = 0; this.cooldown = new Map(); }
  /** smooth automation; skips writes that would not change anything (keeps the automation timeline short) */
  set(param, v, tc = .045) {
    if (!Number.isFinite(v)) return;
    if (v > param.maxValue) v = param.maxValue; else if (v < param.minValue) v = param.minValue;  // e.g. low-rate devices
    const last = param._v;
    if (last !== undefined && Math.abs(v - last) <= Math.abs(last) * .006 + 2e-5 && !(v === 0 && last !== 0)) return;
    param._v = v; param.setTargetAtTime(v, this.ac.currentTime, tc);
  }
  gain(v, dest) { const g = this.ac.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; }
  filter(type, f, q = .7, dest, db = 0) { const n = this.ac.createBiquadFilter(); n.type = type; n.frequency.value = Math.min(f, this.ac.sampleRate * .49); n.Q.value = q; n.gain.value = db; if (dest) n.connect(dest); return n; }
  /** looping bed: source -> filters... -> g -> dest. The source is attached once its buffer has been built. */
  loop(name, dest, filters = [], offset = 0) {
    const g = this.gain(0), L = { src: null, g, rate: 1, dest, on: false, zeroAt: 0 };
    let head = g; for (let i = filters.length - 1; i >= 0; i--) { const [type, f, q, db] = filters[i]; head = this.filter(type, f, q, head, db); }
    this.buffers.request(name, buf => {
      const src = this.ac.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = L.rate;
      src.connect(head); src.start(0, offset % buf.duration); L.src = src;
    });
    return L;
  }
  /** wrap an existing gain node so that it can sleep like a loop */
  sleeper(g, dest) { return { g, dest, on: false, zeroAt: 0 }; }
  /** set a layer's level. A layer silent for a while is disconnected, so the browser stops processing it. */
  level(L, v, tc = .045) {
    if (!Number.isFinite(v)) return;
    if (v > 1e-4) { if (!L.on) { L.g.connect(L.dest); L.on = true; } L.zeroAt = -1; } else v = 0;
    this.set(L.g.gain, v, tc);
    if (v === 0 && L.on) {
      const now = this.ac.currentTime;
      if (L.zeroAt < 0) L.zeroAt = now + Math.max(.4, tc * 9); else if (now > L.zeroAt) { L.g.disconnect(); L.on = false; }
    }
  }
  /** playback rate of a loop (remembered until the source exists) */
  rate(L, v, tc) { if (!Number.isFinite(v)) return; L.rate = v; if (L.src) this.set(L.src.playbackRate, v, tc); }
  /** fire-and-forget voice; all nodes are disconnected when it ends. key+gap rate-limits repeats. */
  shot(name, dest, { gain = 1, rate = 1, pan = 0, when = 0, lp = 0, key, gap = 0, priority = false } = {}) {
    const ac = this.ac, now = ac.currentTime;
    if (!(gain > .002) || !Number.isFinite(rate)) return null;
    if (key) { const t = this.cooldown.get(key); if (t !== undefined && now - t < gap) return null; this.cooldown.set(key, now); }
    if (this.active >= (priority ? MAX_VOICES + 12 : MAX_VOICES)) { this.dropped++; return null; }
    if (LONG.has(name) && !this.buffers.has(name)) { // never stall a frame for a long buffer: play it when built
      const due = Math.max(now, when || now);
      this.buffers.request(name, () => this.shot(name, dest, { gain, rate, pan, when: due, lp, priority })); return null;
    }
    const src = ac.createBufferSource(); src.buffer = this.buffers.get(name); src.playbackRate.value = clamp(rate, .2, 4);
    const chain = [src];
    if (lp) chain.push(this.filter('lowpass', clamp(lp, 60, ac.sampleRate * .45), .5));
    const g = this.gain(Math.min(2, gain)); chain.push(g);
    if (pan) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); chain.push(p); }
    for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);
    chain[chain.length - 1].connect(dest);
    this.track(src, chain);
    src.start(Math.max(now, when || now));
    return src;
  }
  /** register any scheduled source so its nodes are released and counted */
  track(src, chain) {
    this.active++; this.created++; if (this.active > this.peakActive) this.peakActive = this.active;
    src.onended = () => { this.active--; this.ended++; for (const n of chain) n.disconnect(); };
  }
}
