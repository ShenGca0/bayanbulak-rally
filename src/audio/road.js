// Tyres and surfaces: rolling beds per surface, stones in the arches, stick-slip squeal (dry asphalt/concrete only),
// loose-surface scrub, water spray, scraping bodywork and suspension knocks. Everything is driven by the wheels.
import { fin, clamp, sstep } from './util.js';

const SURF = { ASPHALT: 0, GRAVEL: 1, SHOULDER: 2, GRASS: 3, ROCK: 4, SNOW: 5, CONCRETE: 6 };

export class Road {
  constructor(kit, out) {
    const k = kit, ac = k.ac; this.kit = k; this.out = out;
    this.bus = k.gain(1); this.lp = k.filter('lowpass', 16000, .5, out); this.bus.connect(this.lp);
    const L = (name, filters, off = 0) => k.loop(name, this.bus, filters, off);
    this.asphalt = L('pink', [['highpass', 140, .7], ['lowpass', 1500, .6]]);
    this.hum = L('brown', [['bandpass', 180, 3.5]], 1.3);
    this.gravel = L('gravel', [['highpass', 170, .7], ['lowpass', 6500, .6]]);
    this.stones = L('stones', [['highpass', 260, .7]], 2.1);
    this.grass = L('grass', [['lowpass', 4200, .6]]);
    this.snow = L('snow', [['highpass', 220, .7], ['lowpass', 3800, .7]]);
    this.rumble = L('brown', [['lowpass', 130, .9]], 2.6);
    this.water = L('white', [['highpass', 1500, .6], ['lowpass', 7500, .5]], .4);
    this.scrub = L('pink', [['bandpass', 1050, .8]], 1.9);
    this.scrubGrit = L('gravel', [['highpass', 500, .7]], 1.1);
    // squeal: three narrow resonances of the tread + a wobbling tonal core
    this.sq = k.sleeper(k.gain(0), this.bus); const sqSrc = ac.createBufferSource(); sqSrc.buffer = k.buffers.get('white'); sqSrc.loop = true; sqSrc.start();
    this.sqF = [[742, 26, 1.0], [1118, 32, .7], [1710, 24, .34]].map(([f, q, g]) => { const bp = k.filter('bandpass', f, q), gg = k.gain(g * 11, this.sq.g); sqSrc.connect(bp); bp.connect(gg); return { bp, f }; });
    this.sqOsc = ac.createOscillator(); this.sqOsc.type = 'sawtooth'; this.sqOsc.frequency.value = 735;
    const sb = k.filter('bandpass', 1350, 2.2), sg = k.gain(.42, this.sq.g); this.sqOsc.connect(sb); sb.connect(sg); this.sqOsc.start();
    // body / barrier scrape
    this.scrapeS = k.sleeper(k.gain(0), out); const sc = ac.createBufferSource(); sc.buffer = k.buffers.get('white'); sc.loop = true; sc.start(0, .9);
    this.scF = [[2350, 4, 1.4], [610, 9, 2.2], [176, 5, 1.6]].map(([f, q, g]) => { const bp = k.filter('bandpass', f, q), gg = k.gain(g, this.scrapeS.g); sc.connect(bp); bp.connect(gg); return { bp, f }; });
    this.t = 0;
    this.prevC = new Float32Array(4); this.cRange = .15; this.airT = 0; this.first = true;
    this.w = new Float32Array(7); this.levels = { asphalt: 0, gravel: 0, grass: 0, snow: 0, squeal: 0, scrub: 0, water: 0 };
    this.scrape = 0; this.scrapeMetal = 1;
  }
  onScrape(speed, metal) { this.scrape = Math.max(this.scrape, clamp(fin(speed) / 20, .18, 1)); this.scrapeMetal = metal ? 1 : .25; }
  update(car, env, dt, cockpit) {
    const k = this.kit, v = Math.abs(fin(car?.speed)), W = this.w, wheels = car?.wheels;
    W.fill(0); let snow = 0, squeal = 0, scrub = 0, water = 0, contact = 0;
    const wet = clamp(fin(env.wetness)), cover = car?.tunnel ? 0 : sstep(.3, .75, fin(env.snowCover)), ice = car?.tunnel ? 0 : clamp(fin(env.ice));
    if (wheels) for (let i = 0; i < wheels.length; i++) {
      const q = wheels[i];
      if (q.contact !== false) {
        contact++;
        const lf = clamp(fin(q.load, 3000) / 3000, .2, 1.8), surf = q.surf | 0, sn = surf === SURF.SNOW ? 1 : Math.max(cover, clamp(fin(q.snow)) * .6);
        W[surf < 7 ? surf : 0] += (1 - sn) * lf * .25; snow += sn * lf * .25;
        const sr = clamp(fin(q.slipRatio), -3, 3), sa = clamp(fin(q.slipAngle), -1.4, 1.4);
        const sig = Math.hypot(sr / .12, sa / .14), vs = Math.hypot(sr * Math.max(v, 4), Math.sin(sa) * v);
        const hard = surf === SURF.ASPHALT || surf === SURF.CONCRETE;
        if (hard) squeal += clamp(1 - wet * 2.2) * (1 - sn) * (1 - ice) * sstep(.95, 2.1, sig) * sstep(.8, 4.5, vs) * Math.sqrt(lf) * .25;
        scrub += (hard && sn < .5 ? .3 : 1) * sstep(.55, 2.3, sig) * sstep(.5, 6, vs) * lf * .25;
        water = Math.max(water, clamp(fin(q.water)));
      }
      // suspension knock from compression velocity (units-agnostic: scaled by the travel range seen so far)
      const c = fin(q.compression), rate = (c - this.prevC[i]) / Math.max(dt, 1e-3); this.prevC[i] = c; this.cRange = Math.max(this.cRange, Math.abs(c));
      const hit = rate / this.cRange;
      if (!this.first && dt > 0 && dt < .1 && hit > 3.2 && v > 2) k.shot('clunk', this.out, { gain: clamp((hit - 2.6) / 9) * (cockpit ? .75 : .45), rate: .8 + .1 * i + .25 * clamp(hit / 14), pan: (i & 1 ? .35 : -.35), key: 'susp' + i, gap: .11 });
    }
    this.first = false;
    const roll = clamp(v / 4), s = clamp(v / 48), loose = W[1] + W[2] + W[4];
    const hardW = W[0] + W[6], wetRoad = clamp(wet + water);
    const a = hardW * roll * (.05 + .34 * Math.pow(s, 1.15));
    k.level(this.asphalt, a); k.rate(this.asphalt, .75 + .6 * s, .1);
    k.level(this.hum, hardW * roll * (.05 + .5 * s)); k.rate(this.hum, .55 + 1.5 * s, .1);
    const g = (W[1] + .75 * W[2] + .4 * W[4]) * clamp(v / 6) * (.24 + .42 * s);
    k.level(this.gravel, g); k.rate(this.gravel, (.55 + .85 * s + .1 * scrub) * (W[4] > .5 ? .6 : 1), .08);
    const st = (W[1] + .8 * W[2] + .7 * W[4]) * clamp(v / 12) * (.2 + .5 * s) + loose * scrub * .4;
    k.level(this.stones, st * (cockpit ? 1.2 : 1)); k.rate(this.stones, .6 + .95 * s, .08);
    const gr = (W[3] + .35 * W[2]) * clamp(v / 5) * (.42 + .62 * s);
    k.level(this.grass, gr); k.rate(this.grass, .6 + .8 * s, .1);
    const sn = snow * clamp(v / 4) * (.32 + .42 * s);
    k.level(this.snow, sn); k.rate(this.snow, .62 + .75 * s, .08);
    k.level(this.rumble, (.26 * W[0] + .55 * W[1] + .6 * W[2] + .65 * W[3] + .85 * W[4] + .24 * snow + .22 * W[6]) * clamp(v / 3) * (.18 + .7 * s));
    const wa = wetRoad * contact * .25 * Math.pow(s, 1.1) * .5;
    k.level(this.water, wa); k.rate(this.water, .8 + .4 * s, .1);
    k.level(this.sq, clamp(squeal * 1.15) * .33, squeal > .02 ? .035 : .07);
    // stick-slip wander: deterministic, updated once a frame (cheap, unlike audio-rate filter modulation)
    const t = (this.t += dt), wobA = Math.sin(t * 37.1) * .6 + Math.sin(t * 91.7 + 1) * .4, wobB = Math.sin(t * 53.3 + 2) * .6 + Math.sin(t * 23.9) * .4;
    const pitch = .92 + .16 * clamp(v / 40) + .08 * clamp(squeal);
    if (this.sq.on) { for (let i = 0; i < 3; i++) { const f = this.sqF[i]; k.set(f.bp.frequency, f.f * pitch * (1 + .03 * (i & 1 ? wobB : wobA)), .02); } k.set(this.sqOsc.frequency, 735 * pitch * (1 + .05 * wobA + .03 * wobB), .015); }
    k.level(this.scrub, clamp(scrub) * (.2 + .25 * loose), .035);
    k.level(this.scrubGrit, clamp(scrub) * (loose + .5 * snow) * .3, .035); k.rate(this.scrubGrit, 1.05 + .35 * s, .1);
    this.scrape *= Math.exp(-dt / .09); if (this.scrape < .004) this.scrape = 0;
    k.level(this.scrapeS, this.scrape * 1.25 * this.scrapeMetal + this.scrape * .22, .018);
    if (this.scrapeS.on) for (let i = 0; i < 3; i++) { const f = this.scF[i]; k.set(f.bp.frequency, f.f * (1 + .12 * (i & 1 ? wobB : wobA)), .02); }
    k.set(this.lp.frequency, cockpit ? 2600 : 16000, .12);
    const lv = this.levels; lv.asphalt = a; lv.gravel = g; lv.grass = gr; lv.snow = sn; lv.squeal = this.sq.g.gain._v || 0; lv.scrub = clamp(scrub); lv.water = wa;
  }
}
