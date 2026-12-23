// Weather and place: wind, rain (open air vs. drumming on the roof), thunder, tunnel-independent alpine life.
import { fin, clamp } from './util.js';
import { rng } from '../core/noise.js';

export class Ambience {
  constructor(kit, out, ctx) {
    const k = kit; this.kit = k; this.out = out; this.ctx = ctx; this.r = rng(0x51ab);
    this.bus = k.gain(1, out); this.windLp = k.filter('lowpass', 14000, .5, this.bus);
    const L = (name, dest, filters, off = 0) => k.loop(name, dest, filters, off);
    this.windMid = L('pink', this.windLp, [['bandpass', 420, .8]], .2);
    this.windRec = L('rWind', this.windLp, [], 3);
    this.windLow = L('brown', this.windLp, [['lowpass', 240, .8]], 1.4);
    this.whistle = L('white', this.windLp, [['bandpass', 1650, 9]], .8);
    this.air = L('pink', this.bus, [['highpass', 180, .5], ['lowpass', 900, .5]], 2.2);   // mountain air bed
    this.rain = L('rainOpen', this.bus, [['highpass', 500, .5]]);
    this.hiss = L('white', this.bus, [['highpass', 2600, .6], ['lowpass', 9000, .5]], 1.1);
    this.roof = null; this.crickets = null; this.heli = null; this.heliG = null;
    this.t = 0; this.nextBird = 2.5; this.nextEagle = 21; this.nextSheep = 9; this.gust = 0;
    this.levels = { wind: 0, rain: 0, roof: 0, crickets: 0, birds: 0, sheep: 0, thunder: 0 };
  }
  thunder(d, env, camPos) {
    const k = this.kit;
    let dist = d?.pos && camPos ? Math.hypot(d.pos.x - camPos.x, d.pos.y - camPos.y, d.pos.z - camPos.z) : NaN;
    const delay = Number.isFinite(d?.delay) ? clamp(d.delay, 0, 30) : clamp(fin(dist, 1500) / 343, 0, 30);
    if (!Number.isFinite(dist)) dist = delay * 343;
    const tunnel = clamp(fin(env.inTunnel)), v = this.levels.thunder++;
    k.shot('thunder' + (dist < 700 ? 2 : v % 2), this.bus, { gain: clamp(1.15 / (1 + dist / 1100), .14, 1) * (1 - .7 * tunnel), lp: tunnel > .5 ? 220 : 220 + 9000 * Math.exp(-dist / 750), when: k.ac.currentTime + delay, rate: .9 + .2 * this.r(), pan: (this.r() - .5) * 1.2, priority: true });
    return { delay, dist };
  }
  cheer() { this.kit.shot('cheer', this.bus, { gain: .5, key: 'cheer', gap: 4 }); }
  update(env, car, camera, dt, roof) {
    const k = this.kit, r = this.r, lv = this.levels; this.t += dt;
    const out = 1 - clamp(fin(env.inTunnel)), v = Math.abs(fin(car?.speed));
    const wx = env.wind ? Math.hypot(fin(env.wind.x), fin(env.wind.y)) : 0, snowf = clamp(fin(env.snowfall)), dust = clamp(fin(env.dust)), rain = clamp(fin(env.rain)), night = clamp(fin(env.night));
    // gusts: deterministic sum of slow sines
    const g = this.gust = .5 + .25 * Math.sin(this.t * .71) + .17 * Math.sin(this.t * 1.93 + 1.7) + .08 * Math.sin(this.t * 4.3 + .4);
    const weatherWind = clamp((wx - 2) / 16 + .55 * snowf ** 2 + .6 * dust) * out;
    const speedWind = clamp(v / 52) ** 2;
    const mid = speedWind * .4 + weatherWind * (.18 + .55 * g);
    k.level(this.windRec, weatherWind * (.35 + .75 * g) + speedWind * .30, .2); k.rate(this.windRec, .85 + .35 * speedWind + .15 * weatherWind * g, .3); // a real gale through real spruce
    k.level(this.windMid, mid * .5, .12); k.rate(this.windMid, .7 + .5 * speedWind + .35 * weatherWind * g, .2);
    k.level(this.windLow, speedWind * .34 + weatherWind * (.25 + .45 * g), .12);
    k.level(this.whistle, Math.max(0, weatherWind - .3) * g * g * .6, .2); k.rate(this.whistle, .75 + .5 * g, .3);
    k.set(this.windLp.frequency, roof >= .9 ? 1100 : 14000, .12);
    lv.wind = mid;
    k.level(this.air, .02 * out * (1 - .5 * night) * (roof >= .9 ? .3 : 1), .3);
    // rain
    const open = rain * out * (roof >= .9 ? .28 : 1);
    k.level(this.rain, open * .55, .2); k.level(this.hiss, open * open * .1 + rain * out * clamp(v / 30) * .05, .2); lv.rain = open * .55;
    const rf = rain * out * roof;
    if (rf > .001 && !this.roof) this.roof = k.loop('rainRoof', this.bus);
    if (this.roof) { k.level(this.roof, rf * (.55 + .25 * clamp(v / 30)), .12); k.rate(this.roof, .9 + .5 * clamp(v / 45) + .1 * rain, .2); }
    lv.roof = rf;
    // night insects (not in cold, rain or snow)
    const temp = fin(env.temperature, 12), cr = night * clamp((temp - 3) / 6) * (1 - clamp(rain * 3)) * (1 - clamp(snowf * 3)) * out;
    if (cr > .01 && !this.crickets) this.crickets = k.loop('crickets', this.bus);
    if (this.crickets) k.level(this.crickets, cr > .01 ? cr * .11 * (roof >= .9 ? .35 : 1) : 0, .8);
    lv.crickets = cr;
    // daytime birds
    const calm = out * (1 - night) * (1 - clamp(rain * 2.5)) * (1 - clamp(snowf * 2.5)) * (1 - dust) * clamp((temp + 2) / 6);
    this.nextBird -= dt;
    if (this.nextBird <= 0) {
      this.nextBird = 1.6 + r() * 5.5;
      if (calm > .3) { k.shot('bird' + (r() * 4 | 0), this.bus, { gain: (.05 + .13 * r()) * calm * (roof >= .9 ? .3 : 1), rate: .88 + .28 * r(), pan: r() * 1.8 - .9, lp: 4000 + 8000 * r(), key: 'bird', gap: .4 }); lv.birds++; }
    }
    this.nextEagle -= dt;
    if (this.nextEagle <= 0) { this.nextEagle = 35 + r() * 60; if (calm > .5) k.shot('eagle', this.bus, { gain: .07, rate: .9 + .2 * r(), pan: r() * 1.6 - .8, lp: 3500 }); }
    // herds: use the props module's animals when it exposes them, otherwise sparse distant bells in the meadows
    this.nextSheep -= dt;
    if (this.nextSheep <= 0) {
      this.nextSheep = 1.4 + r() * 4;
      const herds = this.ctx.mods?.props?.herds; let gain = 0, pan = r() * 1.6 - .8;
      if (Array.isArray(herds) && camera) {
        let best = 1e9, bx = 0, bz = 0;
        for (let i = 0; i < herds.length; i++) { const h = herds[i], x = h?.x ?? h?.pos?.x, z = h?.z ?? h?.pos?.z; const dd = Math.hypot(x - camera.position.x, z - camera.position.z); if (dd < best) { best = dd; bx = x; bz = z; } }
        if (best < 260) { gain = .2 / (1 + best / 45); const e = camera.matrixWorld.elements; pan = clamp(((bx - camera.position.x) * e[0] + (bz - camera.position.z) * e[2]) / Math.max(best, 1), -1, 1) * .8; }
      } else if (fin(camera?.position?.y, 800) < 1150 && r() < .3) gain = .035 + .03 * r();
      gain *= out * (1 - .8 * night) * (roof >= .9 ? .3 : 1) * (1 - clamp(v / 35) * .7);
      if (gain > .004) { const bleat = r() < .22; k.shot(bleat ? 'bleat' + (r() * 2 | 0) : 'bell' + (r() * 2 | 0), this.bus, { gain: gain * (bleat ? 1.3 : 1), rate: .9 + .2 * r(), pan, lp: 3200, key: 'herd', gap: .3 }); lv.sheep++; }
    }
    // helicopter / drone, if the props module has one
    const h = this.ctx.mods?.props?.helicopter, hp = h?.position || h?.pos;
    if (hp && camera) {
      if (!this.heli) { this.heli = k.loop('brown', this.bus, [['lowpass', 620, 1]], .5); this.heliAm = k.gain(0); const o = k.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 21; o.connect(this.heliAm); this.heliAm.connect(this.heli.g.gain); o.start(); }
      // (kept awake: its gain is also driven by the rotor oscillator)
      const dd = Math.hypot(hp.x - camera.position.x, hp.y - camera.position.y, hp.z - camera.position.z), gg = out * clamp(.5 / (1 + dd / 60)) * (roof >= .9 ? .4 : 1);
      k.level(this.heli, gg, .15); k.set(this.heliAm.gain, gg * .9, .15);
    }
  }
}
