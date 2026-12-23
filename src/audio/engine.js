// Main-thread side of the engine: an AudioWorklet voice, or (if addModule is unavailable) a node-only voice that
// rebuilds the same firing-order spectrum with a PeriodicWave.
import { clamp } from './util.js';

export class WorkletEngine {
  constructor(kit, outs, profile) {
    this.kit = kit;
    this.node = new AudioWorkletNode(kit.ac, 'rally-engine', { numberOfInputs: 0, numberOfOutputs: 3, outputChannelCount: [2, 1, 1], processorOptions: { profile } });
    this.node.connect(outs.exhaust, 0); this.node.connect(outs.intake, 1); this.node.connect(outs.whine, 2);
    this.p = {}; for (const [k, v] of this.node.parameters) this.p[k] = v;
    this.bangs = 0; this.profile = profile;
  }
  setProfile(p) { this.profile = p; this.node.port.postMessage({ profile: p }); }
  update(s) {
    const k = this.kit, p = this.p;
    k.set(p.rpm, s.rpm, .007); k.set(p.throttle, s.throttle, .015); k.set(p.load, s.load, .018); k.set(p.boost, s.boost, .03);
    k.set(p.speed, s.speed, .03); k.set(p.gear, s.gear, .001); k.set(p.limiter, s.limiter ? 1 : 0, .001); k.set(p.cut, s.cut ? 1 : 0, .004);
    k.set(p.doppler, s.doppler, .06); k.set(p.damage, s.damage, .1); k.set(p.run, s.run, .08);
  }
  bang(level) { this.bangs = (this.bangs + 1) % 50000; this.p.bang.setValueAtTime(this.bangs * 10 + clamp(level, .05, 2), this.kit.ac.currentTime); }
  dispose() { this.node.port.postMessage({ stop: true }); this.node.disconnect(); }
}

/** Fourier series of the firing-pulse train over one 720 degree cycle: the exact order content of the worklet voice. */
export function cycleSpectrum(p, rpm = 4200, count = 96) {
  const re = new Float32Array(count), im = new Float32Array(count), fc = rpm / 120, lp = 90, hp = 750;
  for (let h = 1; h < count; h++) {
    let a = 0, b = 0;
    for (let c = 0; c < p.cyl; c++) {
      const slot = p.order.indexOf(c + 1) / p.cyl, ph = 2 * Math.PI * h * (slot + p.lag[c] * .001 * fc);
      a += p.amp[c] * Math.cos(ph); b += p.amp[c] * Math.sin(ph);
    }
    const f = h * fc; let g = .55; for (const [f0, q, gain] of p.formants) g += gain / Math.hypot(1, q * (f / f0 - f0 / f));
    g *= 1 / Math.hypot(1, f / lp) / Math.hypot(1, f / hp) * Math.min(1, f / 45);
    re[h] = a * g; im[h] = b * g;
  }
  return { re, im };
}

export class NodeEngine {
  constructor(kit, outs, profile) {
    const ac = kit.ac; this.kit = kit; this.outs = outs; this.profile = profile; this.spool = 0; this.liftThr = 0; this.pending = null; this.swapT = 0;
    this.osc = ac.createOscillator(); this.out = kit.gain(0, outs.exhaust); this.tone = kit.filter('lowpass', 2000, .6, this.out);
    this.shaper = ac.createWaveShaper(); const n = 1024, curve = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); } this.shaper.curve = curve; this.shaper.connect(this.tone);
    this.pre = kit.gain(.7, this.shaper); this.osc.connect(this.pre);
    // turbulence: noise amplitude-modulated by the pulse train itself
    this.turb = kit.loop('pink', this.pre, [['bandpass', 1100, .7]]); this.turbAm = kit.gain(0); this.osc.connect(this.turbAm); this.turbAm.connect(this.turb.g.gain);
    this.intake = kit.loop('pink', outs.intake, [['bandpass', 500, 1.6]]);
    this.tosc = ac.createOscillator(); this.tg = kit.gain(0, outs.intake); this.tosc.connect(this.tg); this.tosc.start();
    this.w1 = ac.createOscillator(); this.w2 = ac.createOscillator(); this.wg = kit.gain(0, outs.whine); this.w2g = kit.gain(.35, this.wg); this.w1.connect(this.wg); this.w2.connect(this.w2g);
    this.wave(profile); this.osc.start(); this.w1.start(); this.w2.start();
  }
  wave(p) { const { re, im } = cycleSpectrum(p); this.osc.setPeriodicWave(this.kit.ac.createPeriodicWave(re, im)); }
  setProfile(p) { this.pending = p; this.swapT = 0; }
  update(s) {
    if (this.pending) { // fade out, swap the waveform, fade back
      if ((this.swapT += s.dt) > .09) { this.profile = this.pending; this.pending = null; this.wave(this.profile); }
      else s = { ...s, run: 0 };
    }
    const k = this.kit, p = this.profile, rpm = Math.max(300, s.rpm) * s.doppler, cut = s.cut ? .15 : 1, lim = s.limiter && (Math.floor(k.ac.currentTime * 17) & 1) ? .15 : 1;
    k.set(this.osc.frequency, rpm / 120, .015);
    k.set(this.out.gain, s.run * (.22 + .34 * s.load) * p.level * cut * lim, .02);
    k.set(this.tone.frequency, p.tone[0] + p.tone[1] * clamp(.12 + .7 * s.load + .3 * (rpm / p.redline) ** 2), .03);
    k.set(this.pre.gain, .45 + .55 * s.load, .03);
    k.set(this.turbAm.gain, p.turb * (.15 + .5 * s.load), .03);
    k.set(this.intake.g.gain, s.run * p.intake * (.02 + .3 * s.throttle ** 1.4), .03);
    const tu = p.turbo, flow = clamp((rpm - tu.rpmLo) / (tu.rpmHi - tu.rpmLo)), target = s.boost * flow;
    this.spool += (target - this.spool) * clamp(s.dt / (target > this.spool ? tu.up : tu.down));
    k.set(this.tosc.frequency, tu.base + tu.span * this.spool, .05); k.set(this.tg.gain, s.run * tu.level * this.spool ** 2 * .04, .05);
    const f1 = s.speed / (2 * Math.PI * p.wheelR) * p.final * p.whine.teeth, wG = p.whine.level * clamp(s.speed / 9) * (.55 + .45 * s.load) * .07;
    k.set(this.w1.frequency, Math.max(20, f1), .03); k.set(this.w2.frequency, Math.max(20, rpm / 60 * p.whine.gearTeeth[clamp(s.gear - 1, 0, 5) | 0]), .02);
    k.set(this.wg.gain, s.run * (f1 > 25 ? wG : 0), .05);
    if (this.liftThr > .55 && s.throttle < .2 && this.spool > .3) this.kit.shot('whoosh', this.outs.intake, { gain: .35 * this.spool * tu.level, rate: 2.2, key: 'bov', gap: .4 });
    this.liftThr = Math.max(s.throttle, this.liftThr - s.dt * 3);
  }
  bang(level) { const g = clamp(level, 0, 1.5); this.kit.shot('thud1', this.outs.exhaust, { gain: .5 * g, rate: 1.5, key: 'bang', gap: .04 }); this.kit.shot('tick2', this.outs.exhaust, { gain: .8 * g, rate: .9, key: 'bang2', gap: .04 }); }
  dispose() { for (const n of [this.osc, this.tosc, this.w1, this.w2, this.turb.src, this.intake.src]) { n.stop(); n.disconnect(); } this.out.disconnect(); this.tg.disconnect(); this.wg.disconnect(); this.intake.g.disconnect(); }
}
