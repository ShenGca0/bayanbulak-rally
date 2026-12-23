// Generative festival-style menu music (D major, 104 BPM) and the interface / race sounds.
import { rng } from '../core/noise.js';

const mtof = m => 440 * 2 ** ((m - 69) / 12);
// eight-bar progression: [bass note, pad voicing]
const PROG = [
  [38, [54, 57, 61, 64]],  // Dmaj9
  [37, [52, 57, 61, 64]],  // A/C#
  [35, [54, 57, 62, 64]],  // Bm11
  [31, [54, 59, 62, 66]],  // Gmaj7
  [38, [54, 61, 64, 69]],
  [42, [54, 57, 61, 64]],  // F#m7
  [31, [55, 59, 62, 69]],  // Gmaj9
  [33, [57, 62, 64, 69]],  // Asus4
];
const SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81];  // D major pentatonic

class Voices {
  constructor(ac) { this.ac = ac; this.active = 0; this.created = 0; this.ended = 0; }
  /** one enveloped oscillator note; nodes are released when it ends */
  note(dest, f, t, dur, peak, type = 'triangle', attack = .006, release = .12, detune = 0, f2 = 0) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur); if (detune) o.detune.value = detune;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.setTargetAtTime(0, t + Math.max(attack, dur), release / 3);
    o.connect(g); g.connect(dest); this.run(o, [o, g], t, t + Math.max(attack, dur) + release * 2);
    return g;  // the enveloped output: extra sends tap this and are released with it
  }
  noise(buffer, dest, t, dur, peak, type, freq, q = .8) {
    const ac = this.ac, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = buffer; fl.type = type; fl.frequency.value = freq; fl.Q.value = q;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + .002); g.gain.exponentialRampToValueAtTime(.0008, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .01);
    s.connect(fl); fl.connect(g); g.connect(dest); this.run(s, [s, fl, g], t, t + dur + .03, (t * 7.3) % 1);
  }
  run(src, chain, t0, t1, offset) {
    this.active++; this.created++;
    src.onended = () => { this.active--; this.ended++; for (const n of chain) n.disconnect(); };
    if (offset === undefined) src.start(t0); else src.start(t0, offset);
    src.stop(t1);
  }
}

export class Music {
  constructor(kit, out) {
    const ac = kit.ac; this.kit = kit; this.v = new Voices(ac);
    this.master = kit.gain(0); this.out = out; this.awake = false;
    this.pad = kit.filter('lowpass', 1500, .8, this.master);
    this.dry = kit.gain(1, this.master);
    // ping-pong delay for plucks and lead
    this.send = kit.gain(.34);
    const dl = ac.createDelay(1), dr = ac.createDelay(1); dl.delayTime.value = dr.delayTime.value = 60 / 104 * .75;
    const fl = kit.filter('lowpass', 2600, .5), fr = kit.filter('lowpass', 2600, .5), fbL = kit.gain(.42), fbR = kit.gain(.42);
    const pl = ac.createStereoPanner(), pr = ac.createStereoPanner(); pl.pan.value = -.7; pr.pan.value = .7;
    this.send.connect(dl); dl.connect(fl); fl.connect(pl); pl.connect(this.master); fl.connect(fbL); fbL.connect(dr); dr.connect(fr); fr.connect(pr); pr.connect(this.master); fr.connect(fbR); fbR.connect(dl);
    this.step = 0; this.next = 0; this.playing = false; this.offT = 0; this.r = rng(1904); this.lead = [];
    this.level = 0;
  }
  update(on, dt) {
    const ac = this.kit.ac, k = this.kit;
    if (on) { this.offT = 0; if (!this.playing) { this.playing = true; this.step = 0; this.next = ac.currentTime + .08; this.r = rng(1904); } }
    else this.offT += dt;
    if (on && !this.awake) { this.master.connect(this.out); this.awake = true; }
    else if (this.awake && this.offT > 4) { this.master.disconnect(); this.awake = false; }  // lets the echo tail finish
    k.set(this.master.gain, on ? .9 : 0, on ? .5 : .3); this.level = on ? .9 : 0;
    if (!this.playing) return;
    if (!on && this.offT > 1.6) { this.playing = false; return; }
    const s16 = 60 / 104 / 4;
    if (this.next < ac.currentTime) this.next = ac.currentTime + .03;  // stalled frame: skip, never burst
    while (this.next < ac.currentTime + .45) { this.schedule(this.step, this.next, s16); this.step++; this.next += s16; }
  }
  schedule(step, t, s16) {
    const v = this.v, r = this.r, k = this.kit, s = step % 16, bar = (step / 16) | 0, section = (bar / 8) | 0;
    const [bass, chord] = PROG[bar % 8];
    // form: intro, groove, lead, groove, breakdown, groove, lead ...
    const kind = section === 0 ? 'intro' : ['groove', 'lead', 'groove', 'break'][(section - 1) % 4];
    const drums = kind === 'groove' || kind === 'lead';
    if (s === 0) {
      for (let i = 0; i < chord.length; i++) { const f = mtof(chord[i]); v.note(this.pad, f, t, s16 * 15.5, .022, 'sawtooth', .42, .9, -7); v.note(this.pad, f, t, s16 * 15.5, .042, 'triangle', .5, .9, 8); }
      this.pad.frequency.setTargetAtTime(kind === 'break' || kind === 'intro' ? 650 + 70 * (bar % 8) : 1100 + 350 * Math.sin(bar * .8), t, .6);
    }
    // arpeggio
    if (kind !== 'intro' ? s % 2 === 0 || (s % 8 === 7) : s % 4 === 0) {
      const up = [0, 1, 2, 3, 2, 1, 3, 2], idx = up[((s >> 1) + bar) % 8], n = chord[idx % chord.length] + (s >= 8 ? 24 : 12);
      v.note(this.dry, mtof(n), t, .03, (s % 4 === 0 ? .12 : .08) * (kind === 'lead' ? .6 : 1), 'triangle', .004, .22).connect(this.send);
    }
    if (drums || kind === 'break') {
      if (s === 0 || s === 6 || s === 10) v.note(this.dry, mtof(bass + 12), t, s16 * (s === 0 ? 4.5 : 3), drums ? .07 : .045, 'triangle', .012, .09);
      if (s === 0) v.note(this.dry, mtof(bass), t, s16 * 14, .036, 'sine', .03, .25);
    }
    if (drums) {
      const white = k.buffers.get('white');
      if (s % 4 === 0) v.note(this.dry, 128, t, .1, .21, 'sine', .002, .08, 0, 47);
      if (s % 4 === 2) v.noise(white, this.dry, t, .05, .08, 'highpass', 7500);
      else if (s % 2 === 1) v.noise(white, this.dry, t, .028, .032, 'highpass', 8500);
      if (s === 4 || s === 12) { v.noise(white, this.dry, t, .17, .13, 'bandpass', 1800, .9); v.noise(white, this.send, t, .1, .05, 'bandpass', 2200, 1.2); }
    }
    if (kind === 'lead') {
      if (s === 0 && bar % 2 === 0) { // new two-bar phrase: stepwise walk over the pentatonic, resting often
        let i = 2 + (r() * 4 | 0); this.lead.length = 0;
        for (let q = 0; q < 32; q += 2 + (r() * 3 | 0) * 2) { i = Math.max(0, Math.min(SCALE.length - 1, i + (r() * 5 | 0) - 2)); if (r() < .78) this.lead.push(q, SCALE[i]); }
      }
      const q = step % 32;
      for (let i = 0; i < this.lead.length; i += 2) if (this.lead[i] === q) { const f = mtof(this.lead[i + 1]); v.note(this.dry, f, t, s16 * 2.6, .095, 'triangle', .02, .2).connect(this.send); v.note(this.send, f * 2, t, s16 * 1.5, .012, 'sine', .02, .15); v.note(this.dry, f, t, s16 * 2.6, .014, 'square', .03, .15, 6); }
    }
  }
}

export class UiSounds {
  constructor(kit, out) { this.kit = kit; this.v = new Voices(kit.ac); this.out = out; this.lastGo = -9; this.lastMove = -9; }
  ui(kind) {
    const v = this.v, o = this.out, t = this.kit.ac.currentTime + .005;
    if (kind === 'select' || kind === 'confirm' || kind === 'start') { v.note(o, 659, t, .05, .16, 'triangle', .004, .08); v.note(o, 988, t + .06, .08, .18, 'triangle', .004, .16); v.note(o, 1976, t + .06, .03, .04, 'sine', .004, .12); }
    else if (kind === 'back' || kind === 'cancel') { v.note(o, 784, t, .04, .14, 'triangle', .004, .07); v.note(o, 494, t + .055, .08, .15, 'triangle', .004, .14); }
    else if (kind === 'error') { v.note(o, 196, t, .09, .14, 'square', .004, .06); v.note(o, 185, t + .12, .12, .14, 'square', .004, .08); }
    else { if (t - this.lastMove < .035) return; this.lastMove = t; v.note(o, 1180, t, .018, .09, 'sine', .003, .04, 0, 1420); }
  }
  count(n) { if (n === 0) return this.go(); const t = this.kit.ac.currentTime + .005; this.v.note(this.out, 740, t, .16, .22, 'triangle', .005, .1); this.v.note(this.out, 1480, t, .16, .05, 'sine', .005, .1); }
  go() { const t = this.kit.ac.currentTime + .005; if (t - this.lastGo < .6) return; this.lastGo = t; this.v.note(this.out, 1480, t, .5, .22, 'triangle', .005, .25); this.v.note(this.out, 740, t, .5, .12, 'square', .005, .2); }
  split() { const t = this.kit.ac.currentTime + .005; this.v.note(this.out, 988, t, .05, .12, 'sine', .004, .3); this.v.note(this.out, 1319, t + .08, .08, .12, 'sine', .004, .45); }
  finish() { const t = this.kit.ac.currentTime + .02; [62, 66, 69, 74, 78, 81].forEach((m, i) => { this.v.note(this.out, mtof(m), t + i * .1, i === 5 ? .7 : .12, .14, 'triangle', .006, .5); this.v.note(this.out, mtof(m - 12), t + i * .1, .1, .06, 'sawtooth', .01, .2); }); }
}
