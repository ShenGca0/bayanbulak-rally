// Weather state machine: presets, staggered 20-60 s transitions, natural rotation, surface accumulation
// (wetness / puddles / snow / ice / temperature), gusting wind and lightning scheduling.
import { rng, clamp, smoothstep, lerp, vnoise } from '../core/noise.js';

export const PRESETS = {
  //          cloud  strat cirrus rain snow fog dust wind  dT   dark | settled surface state: wet puddle snow ice
  clear:    { cloud: .25, strat: 0, cirrus: .42, rain: 0, snowfall: 0, fog: 0, dust: 0, wind: 3, dT: 0, dark: 0, wet: 0, pud: 0, snow: 0, ice: 0 },
  cloudy:   { cloud: .55, strat: 0, cirrus: .5, rain: 0, snowfall: 0, fog: 0, dust: 0, wind: 5.5, dT: -1.5, dark: 0, wet: 0, pud: 0, snow: 0, ice: 0 },
  overcast: { cloud: .95, strat: .82, cirrus: .1, rain: 0, snowfall: 0, fog: 0, dust: 0, wind: 4.5, dT: -3, dark: .12, wet: .08, pud: 0, snow: 0, ice: 0 },
  rain:     { cloud: 1, strat: .9, cirrus: 0, rain: .65, snowfall: 0, fog: 0, dust: 0, wind: 7, dT: -4.5, dark: .35, wet: 1, pud: .65, snow: 0, ice: 0 },
  storm:    { cloud: 1, strat: .86, cirrus: 0, rain: 1, snowfall: 0, fog: 0, dust: 0, wind: 15, dT: -6, dark: 1, wet: 1, pud: 1, snow: 0, ice: 0 },
  fog:      { cloud: .25, strat: 0, cirrus: .25, rain: 0, snowfall: 0, fog: 1, dust: 0, wind: 1.2, dT: -3, dark: 0, wet: .35, pud: 0, snow: 0, ice: 0 },
  snow:     { cloud: .96, strat: .88, cirrus: 0, rain: 0, snowfall: .55, fog: 0, dust: 0, wind: 3.5, dT: -15, dark: .1, wet: .25, pud: 0, snow: .72, ice: .25 },
  blizzard: { cloud: 1, strat: .95, cirrus: 0, rain: 0, snowfall: 1, fog: 0, dust: 0, wind: 19, dT: -22, dark: .3, wet: .1, pud: 0, snow: 1, ice: .65 },
  dust:     { cloud: .22, strat: 0, cirrus: .15, rain: 0, snowfall: 0, fog: 0, dust: 1, wind: 15, dT: 2, dark: 0, wet: 0, pud: 0, snow: 0, ice: 0 },
};
const NEXT = {
  clear: { cloudy: 2.6, overcast: 3, rain: 2.4, fog: 1, dust: .8 }, cloudy: { clear: 2.5, overcast: 3, rain: 3, dust: .6 }, overcast: { cloudy: 1.6, rain: 4, storm: 1.2, fog: 1, snow: 1.8 },
  rain: { overcast: 3, storm: 2, fog: 1, cloudy: 1.5 }, storm: { rain: 4, overcast: 1 }, fog: { clear: 3, cloudy: 2, overcast: 1 },
  snow: { blizzard: 1.5, overcast: 3, cloudy: 1 }, blizzard: { snow: 4, overcast: 1 }, dust: { clear: 2, cloudy: 2 },
};
// [start, end] of each parameter's ramp inside a transition: rising values, falling values
const RAMP = { cloud: [[0, .6], [.35, 1]], strat: [[0, .65], [.35, 1]], cirrus: [[0, .5], [.4, 1]], rain: [[.45, 1], [0, .45]], snowfall: [[.45, 1], [0, .5]], fog: [[.1, 1], [0, .9]], dust: [[0, .8], [0, 1]], wind: [[0, .7], [.2, 1]], dT: [[0, 1], [0, 1]], dark: [[.15, .9], [.1, .75]] };
const KEYS = Object.keys(RAMP);

export class Weather {
  constructor(env, bus, seed = globalThis.__seed ?? (Date.now() & 0xffffff)) {
    this.env = env; this.bus = bus; this.rnd = rng(seed);
    this.p = { ...PRESETS.clear }; this.from = { ...PRESETS.clear }; this.to = null; this.toName = null;
    this.t = 0; this.dur = 30; this.hold = 60; this.dryTime = 0; this.windT = 0; this.windDir = .35;
    this.flash = 0; this.strikeT = 4; this.pulses = []; this.bolt = null; this.clock = 0;
    this.instantFlag = true;
    this.set(env.weather || 'clear', true);
  }
  baseTemp() { return 8.5 + 6 * Math.cos((this.env.hour - 15) / 24 * Math.PI * 2); }
  set(name, instant = false) {
    const env = this.env;
    if (!PRESETS[name]) return false;
    const from = env.nextWeather || env.weather;
    this.hold = 32 + this.rnd() * 44;
    if (instant) {
      const s = PRESETS[name];
      Object.assign(this.p, s); this.to = null; this.toName = null;
      this.dryTime = (s.rain > .3 || s.snowfall > .3) ? 0 : 0;
      env.weather = name; env.nextWeather = null; env.blend = 1;
      env.wetness = s.wet; env.puddle = s.pud; env.snowCover = s.snow; env.ice = s.ice;
      env.temperature = this.baseTemp() + s.dT;
      this.pulses.length = 0; this.flash = 0; this.strikeT = 2 + this.rnd() * 4; this.bolt = null;
      this.instantFlag = true;
      this._apply();
      this.bus.emit('weather', { from, to: name });
      return true;
    }
    if (name === (this.toName || env.weather)) return true;
    if (this.toName) env.weather = env.blend > .5 ? this.toName : env.weather;
    this.from = { ...this.p }; this.to = PRESETS[name]; this.toName = name;
    this.t = 0; this.dur = 20 + this.rnd() * 16;
    env.nextWeather = name; env.blend = 0;
    this.bus.emit('weather', { from, to: name });
    return true;
  }
  _apply() {
    const env = this.env, p = this.p;
    env.cloud = p.cloud; env.rain = p.rain; env.snowfall = p.snowfall; env.fog = p.fog; env.dust = p.dust;
  }
  _pick() {
    const env = this.env, w = NEXT[env.weather] || NEXT.clear, morning = env.hour > 3 && env.hour < 10, cold = this.baseTemp() < 9;
    // ensure long dry spells transition to real rain (or snow in freezing air) well within a 10-minute stage
    if (this.dryTime > 260) return this.baseTemp() < 2 ? 'snow' : (this.rnd() < .25 ? 'storm' : 'rain');
    const rainBoost = this.dryTime > 120 ? 1 + (this.dryTime - 120) / 35 : 1;
    let sum = 0; const list = [];
    for (const k in w) {
      let v = w[k];
      if (k === 'fog' && morning) v *= 2.2;
      if (k === 'snow' && !cold) v *= .25;
      if (k === 'dust' && env.wetness > .3) v = 0;
      if (k === 'rain' || k === 'storm') v *= rainBoost;
      sum += v; list.push([k, v]);
    }
    let r = this.rnd() * sum;
    for (const [k, v] of list) { r -= v; if (r <= 0) return k; }
    return 'rain';
  }
  strike(camPos, groundAt, cloudY) {
    const a = this.rnd() * Math.PI * 2, d = 500 + this.rnd() * this.rnd() * 3200;
    const x = camPos.x + Math.cos(a) * d, z = camPos.z + Math.sin(a) * d;
    const ground = groundAt(x, z);
    this.bolt = { x, z, y0: Math.max(cloudY, ground + 500), y1: ground, seed: (this.rnd() * 1e9) | 0 };
    const n = 2 + (this.rnd() * 3 | 0); let t = 0;
    this.pulses.length = 0;
    for (let i = 0; i < n; i++) { this.pulses.push({ t, a: i === 0 ? 1 : .35 + this.rnd() * .6 }); t += .06 + this.rnd() * .11; }
    this.clock = 0;
    const pos = { x, y: (this.bolt.y0 + this.bolt.y1) / 2, z };
    this.bus.emit('lightning', { pos, delay: Math.hypot(x - camPos.x, pos.y - camPos.y, z - camPos.z) / 343 });
  }
  update(dt, camPos, sunUp, groundAt, cloudY) {
    const env = this.env, p = this.p;
    if (this.to) {
      this.t += dt;
      const u = clamp(this.t / this.dur, 0, 1);
      for (const k of KEYS) {
        const a = this.from[k], b = this.to[k], w = RAMP[k][b >= a ? 0 : 1];
        p[k] = lerp(a, b, smoothstep(w[0], w[1], u));
      }
      env.blend = u;
      if (u > .58 && env.weather !== this.toName) env.weather = this.toName; // the name follows what is outside, not the end of the ramp
      if (u >= 1) { Object.assign(p, this.to); env.weather = this.toName; env.nextWeather = null; this.to = null; this.toName = null; }
      this._apply();
    } else if (env.autoCycle && dt > 0) {
      this.hold -= dt;
      if (this.hold <= 0) this.set(this._pick(), false);
    }
    if (dt <= 0) return;
    if (p.rain > .3 || p.snowfall > .3) this.dryTime = 0; else this.dryTime += dt;
    // temperature and surfaces integrate over time
    const temp = this.baseTemp() + p.dT;
    env.temperature += clamp(temp - env.temperature, -.45 * dt, .45 * dt);
    const T = env.temperature, sun = sunUp * (1 - p.cloud * .8);
    if (p.rain > .02) {
      env.wetness = Math.min(1, env.wetness + dt * p.rain * .065);
      if (p.rain > .3) env.puddle = Math.min(1, env.puddle + dt * (p.rain - .3) * .032);
      else env.puddle = Math.max(0, env.puddle - dt * .004);
    } else {
      const melting = env.snowCover > .02 && T > 0;
      const dry = .0045 + sun * .009 + Math.min(20, p.wind) * .0004 + p.dust * .02;
      env.wetness = melting ? Math.min(.8, env.wetness + dt * .006) : Math.max(p.fog * .35, env.wetness - dt * dry);
      env.puddle = Math.max(0, env.puddle - dt * dry * .6);
    }
    if (p.snowfall > .02 && T < 2) env.snowCover = Math.min(1, env.snowCover + dt * p.snowfall * .0125);
    else if (T > 0) env.snowCover = Math.max(0, env.snowCover - dt * (T * .0006 + sun * .004 + p.rain * .02));
    if (p.rain > .02 && env.snowCover > 0 && T > -1) env.snowCover = Math.max(0, env.snowCover - dt * p.rain * .02);
    if (T < -1 && (env.wetness > .08 || env.snowCover > .3)) env.ice = Math.min(.8, env.ice + dt * .008);
    else if (T > 0) env.ice = Math.max(0, env.ice - dt * (.01 + sun * .02));
    // wind with gusts, direction wandering
    this.windT += dt;
    const gust = .72 + .56 * vnoise(this.windT * .23, .5, 3) + .22 * vnoise(this.windT * .9, 7.5, 4) - .11;
    const dir = this.windDir + (vnoise(this.windT * .02, 2.5, 5) - .5) * 2.2;
    env.wind.set(Math.cos(dir) * p.wind * gust, Math.sin(dir) * p.wind * gust);
    // lightning
    const stormy = smoothstep(.78, 1, p.rain) * smoothstep(.6, 1, p.dark);
    if (stormy > .3) {
      this.strikeT -= dt * stormy;
      if (this.strikeT <= 0) { this.strikeT = 4 + this.rnd() * 11; this.strike(camPos, groundAt, cloudY); }
    }
    this.clock += dt;
    let f = 0;
    for (const q of this.pulses) if (this.clock >= q.t) f += q.a * Math.exp(-(this.clock - q.t) / .07);
    this.flash = f < .004 ? 0 : Math.min(1.2, f);
    if (this.clock > 1.2) { this.pulses.length = 0; this.bolt = null; }
  }
}
