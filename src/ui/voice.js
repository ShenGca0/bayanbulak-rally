// The co-driver: a pace note becomes a row of words, each word a clip from a recorded pack, and the row is the subtitle.
// Pack file (tools/voice_pack.mjs): u32 header length, JSON {sr, clips:{id:{off,n}}}, then 4-bit IMA ADPCM, mono.
import packs from 'virtual:voice';
import { decodeAdpcm } from '../audio/rec.js';
import { Speech } from './speech.js';
import { callText, speechSeconds } from './notes.js';

const NW = { 10: 'Ten', 20: 'Twenty', 30: 'Thirty', 40: 'Forty', 50: 'Fifty', 60: 'Sixty', 70: 'Seventy', 80: 'Eighty', 90: 'Ninety', 100: 'One hundred', 200: 'Two hundred' };
const numEN = n => NW[n] || (n < 1000 ? NW[Math.floor(n / 100) * 100] || ['', '', '', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][Math.floor(n / 100)] + ' hundred' : 'One thousand') + (n % 100 && n < 1000 ? ' ' + (NW[n % 100] || '').toLowerCase() : '');
const EVENT = { tunnel: ['', 'Tunnel'], tunnelOut: ['', 'Out of tunnel'], gravel: ['dirt', 'Onto gravel'], asphalt: ['tarmac', 'Onto tarmac'], crest: ['crest', 'Crest'] };
const CLASS = ['hairpin', 'square', '1', '2', '3', '4', '5'], CLASS_TXT = ['Hairpin', 'Square', 'One', 'Two', 'Three', 'Four', 'Five'];

/** words of one note: [{id, t}]  in the order a co-driver reads them; id '' is shown but has no recording */
export function wordsEN(n, link = '') {
  const w = [], add = (id, t) => w.push({ id, t });
  if (n.type === 'event') { const e = EVENT[n.event]; if (e) add(e[0] && link && n.event === 'crest' ? link + '-' + e[0] : e[0], e[1]); return w; }
  const side = n.dir > 0 ? 'left' : 'right', hot = n.hazard === '临崖';
  if (n.caution) add(hot && n.hairpin ? 'dcaution' : 'caution', hot && n.hairpin ? 'Double caution' : 'Caution'); else if (hot) add('care', 'Care');
  add((link ? link + '-' : '') + CLASS[n.grade] + '-' + side, (link ? (link === 'into' ? 'Into ' : 'And ') : '') + (link ? CLASS_TXT[n.grade].toLowerCase() : CLASS_TXT[n.grade]) + ' ' + side);
  if (n.long) add('', 'long'); if (n.short) add('', 'short');
  if (n.tighten) add('tightens', 'tightens'); if (n.open) add('opens', 'opens');
  if (n.hazard === '勿切') add('dontcut', "don't cut");
  if (n.crest) add('overcrest', 'over crest');
  if (n.event && EVENT[n.event]) add(...EVENT[n.event]);
  return w;
}
export function callWords(notes, tail) {
  const w = []; let link = '';
  for (const n of notes) { w.push(...wordsEN(n, link)); link = n.link === '紧接' ? 'into' : n.link === '接' ? 'and' : ''; }
  const l = notes[notes.length - 1];
  if (tail && l.dist >= 40) { const d = l.dist, t = numEN(d).toLowerCase(), r = d % 100; if (d > 200 && d < 300 && r >= 40) w.push({ id: 'n200', t: 'two hundred' }, { id: 'n' + r, t: numEN(r).toLowerCase() }); else w.push({ id: 'n' + d, t }); }
  return w;
}

export class Voice {
  constructor(ctx) {
    this.ctx = ctx; this.tts = new Speech(); this.volume = 1; this.line = null; this.queue = null; this.live = []; this.bufs = new Map(); this.id = 0;
    this.pack = null; const bin = packs.en;
    if (bin) { const l = bin[0] | bin[1] << 8 | bin[2] << 16 | bin[3] << 24, h = JSON.parse(new TextDecoder().decode(bin.subarray(4, 4 + l))); this.pack = { bin, base: 4 + l, sr: h.sr, clips: h.clips }; }
  }
  get recorded() { return !!this.pack; }
  get available() { return !!this.pack || this.tts.available; }
  sec(id) { const c = id && this.pack?.clips[id]; return c ? c.n / this.pack.sr : 0; }
  /** seconds needed to read these notes */
  measure(notes, tail, rate) {
    if (!this.pack) return speechSeconds(notes.map(callText).join(''), rate) + (tail ? .4 : 0);
    let t = .1; for (const w of callWords(notes, tail)) t += this.sec(w.id); return t;
  }
  _buf(ac, id) {
    let b = this.bufs.get(id); if (b) return b;
    const p = this.pack, c = p.clips[id]; if (!c) return null;
    b = ac.createBuffer(1, c.n, p.sr); b.copyToChannel(decodeAdpcm(p.bin, p.base + c.off, c.n), 0); this.bufs.set(id, b); return b;
  }
  /** call: {notes, tail, text, rate, urgent} from CoDriver.update; sound=false shows the subtitle only */
  call(call, sound = true) {
    const words = callWords(call.notes, call.tail); let t = 0;
    const cues = words.map(w => { const d = this.sec(w.id), c = { ...w, a: t, b: t + d }; t += d; return c; });
    const L = { id: ++this.id, cues, zh: call.text, sound, t: 0, len: this.pack && sound ? t : Math.max(1, speechSeconds(call.text, call.rate)), text: call.text, rate: call.rate };
    if (!(this.pack && sound)) { const tot = words.reduce((a, w) => a + w.t.length, 0) || 1; let p = 0; for (const c of cues) { c.a = p / tot * L.len; p += c.t.length; c.b = p / tot * L.len; } }
    if (this.line && this.line.t < this.line.len && !call.urgent) { this.queue = L; return; }
    if (this.line) this._cut();
    this._start(L);
  }
  _start(L) {
    this.line = L; if (!L.sound || this.volume <= 0) return;
    if (this.pack) this._play(L.cues.map(c => [c.id, c.a])); else this.tts.say(L.text, { rate: L.rate, urgent: true });
  }
  _play(list) {
    const A = this.ctx.mods.audio, ac = A?.context, sys = A?.system; if (!ac || !sys || ac.state !== 'running') return;
    const t0 = ac.currentTime + .02, g = ac.createGain(); g.gain.value = this.volume * 1.15; g.connect(sys.world2 || sys.fadeG);
    const src = []; for (const [id, at] of list) { const b = this._buf(ac, id); if (!b) continue; const s = ac.createBufferSource(); s.buffer = b; s.connect(g); s.start(t0 + at); src.push(s); }
    const item = { g, src }; this.live.push(item); if (src.length) src[src.length - 1].onended = () => { g.disconnect(); this.live = this.live.filter(x => x !== item); };
    return src.length;
  }
  _cut() {
    const ac = this.ctx.mods.audio?.context; for (const l of this.live) { try { l.g.gain.setTargetAtTime(0, ac.currentTime, .015); for (const s of l.src) s.stop(ac.currentTime + .08); } catch { /* already over */ } } this.live = []; this.tts.stop();
  }
  /** a single recorded word (countdown); without a pack the system voice reads `text` */
  word(id, text, rate = 1.2) { if (this.volume <= 0) return; if (this.pack) this._play([[id, 0]]); else this.tts.say(text, { rate, urgent: true }); }
  update(dt) {
    this.tts.update(dt); const L = this.line; if (!L) return;
    L.t += dt; if (L.t >= L.len && this.queue) { const q = this.queue; this.queue = null; this._start(q); }
    else if (L.t > L.len + 1.1) this.line = null;
  }
  stop() { this._cut(); this.line = this.queue = null; }
  pause() { this._cut(); this.queue = null; }
  resume() {}
}

/** two lines at the foot of the screen; each English word lights up while it is being read */
export class Subtitles {
  constructor(parent) { this.el = document.createElement('div'); this.el.className = 'subs'; parent.appendChild(this.el); this.key = ''; }
  /** the whole call at once, in one language */
  update(line, mode, show) {
    if (mode === 'both') mode = 'zh'; // saved by an earlier build
    const on = show && line && mode !== 'off', key = on ? line.id + mode : '';
    if (key === this.key) return;
    this.key = key; this.el.replaceChildren(); this.el.classList.toggle('on', !!on); if (!on) return;
    const p = document.createElement('p'); p.className = mode; p.lang = mode; p.textContent = mode === 'zh' ? line.zh : line.cues.map((c, k) => k ? c.t.toLowerCase() : c.t).join(' ');
    const box = document.createElement('div'); box.append(p); this.el.append(box);
  }
}
