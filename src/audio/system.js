// The whole mix on any BaseAudioContext (live or offline):
//   engine(3 stems) ─ camera EQ/pan/distance ─ engine vol ┐
//   road + impacts ───────────────────────────── sfx vol ─┼─ world (pause fade) ─┐
//   wind/rain/thunder/life ─────────────────── ambient vol ┘      ^ tunnel reverb │
//   music vol, ui vol ────────────────────────────────────────────────────────────┴─ master ─ DC cut ─ limiter
import { workletMain } from './worklet.js';
import { profileFor } from './profiles.js';
import { Buffers } from './buffers.js';
import { engineRec } from './rec.js';
import { Kit, fin, clamp } from './util.js';
import { WorkletEngine, NodeEngine } from './engine.js';
import { Road } from './road.js';
import { Ambience } from './ambience.js';
import { Music, UiSounds } from './music.js';

export async function loadWorklet(ac) {
  if (!ac.audioWorklet || typeof AudioWorkletNode === 'undefined') return false;
  const code = '(' + workletMain.toString() + ')()';
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try { await ac.audioWorklet.addModule(url); return true; }
  catch { try { await ac.audioWorklet.addModule('data:text/javascript;charset=utf-8,' + encodeURIComponent(code)); return true; } catch { return false; } }
  finally { URL.revokeObjectURL(url); }
}

// ex/in/wh: exhaust, intake, gearbox levels; exLp/inLp: body muffling; boom: cabin resonance dB; roof: rain on roof
const CAMS = {
  chase: { ex: 1, in: .42, wh: .3, exLp: 19000, inLp: 14000, boom: 0, road: 1, roof: .07, refl: 0, amb: 1 },
  far: { ex: .9, in: .25, wh: .18, exLp: 14000, inLp: 9000, boom: 0, road: .8, roof: .03, refl: 0, amb: 1.1 },
  bonnet: { ex: .8, in: 1.0, wh: .6, exLp: 9000, inLp: 16000, boom: 1.5, road: 1, roof: .35, refl: 0, amb: 1 },
  cockpit: { ex: .58, in: 1.0, wh: 1.15, exLp: 1500, inLp: 6000, boom: 4.5, road: .72, roof: 1, refl: .28, amb: .65 },
  wheel: { ex: .65, in: .35, wh: .8, exLp: 9000, inLp: 8000, boom: 0, road: 1.7, roof: .05, refl: 0, amb: .9 },
  tv: { ex: 1.05, in: .22, wh: .18, exLp: 16000, inLp: 8000, boom: 0, road: .75, roof: 0, refl: 0, amb: 1 },
};
export function camKind(mode) {
  const m = String(mode ?? '').toLowerCase();
  if (/cock|interior|driver|inside|in[-_ ]?car|helmet/.test(m)) return 'cockpit';
  if (/bonnet|hood|bumper/.test(m)) return 'bonnet';
  if (/wheel/.test(m)) return 'wheel';
  if (/tv|cine|track|heli|drone|replay|orbit/.test(m)) return 'tv';
  return /far/.test(m) ? 'far' : 'chase';
}
const VOLUME_KINDS = { master: 'master', engine: 'engine', sfx: 'sfx', effects: 'sfx', fx: 'sfx', tyres: 'sfx', tires: 'sfx', ambient: 'ambient', ambience: 'ambient', env: 'ambient', environment: 'ambient', music: 'music', ui: 'ui', menu: 'ui' };
export const DEFAULT_VOLUME = { master: .9, engine: 1, sfx: 1, ambient: 1, music: .7, ui: .8 };

export class AudioSystem {
  constructor(ac, ctx, worklet) {
    this.ac = ac; this.ctx = ctx; this.worklet = worklet;
    this.buffers = new Buffers(ac); const k = this.kit = new Kit(ac, this.buffers);
    this.vol = { ...DEFAULT_VOLUME }; this.limiterMin = 1;
    // ---- master
    let limIn;
    if (worklet) {
      this.limiter = new AudioWorkletNode(ac, 'rally-limiter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
      this.limiter.port.onmessage = e => { this.limiterMin = Math.min(this.limiterMin, e.data); };
      this.limiter.connect(ac.destination); limIn = this.limiter;
    } else {
      const clip = ac.createWaveShaper(), n = 2048, c = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a < .7 ? a : .7 + .19 * Math.tanh((a - .7) / .19)); }
      clip.curve = c; clip.connect(ac.destination);
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -9; comp.knee.value = 4; comp.ratio.value = 14; comp.attack.value = .002; comp.release.value = .15; comp.connect(clip);
      limIn = k.gain(.57, comp);  // cancels the compressor's built-in make-up gain
    }
    this.hp = k.filter('highpass', 18, .6, limIn);
    this.fadeG = k.gain(1, this.hp);
    this.master = k.gain(this.vol.master, this.fadeG);
    this.world = k.gain(1, this.master);
    this.engineVol = k.gain(this.vol.engine, this.world); this.sfxVol = k.gain(this.vol.sfx, this.world); this.ambVol = k.gain(this.vol.ambient, this.world);
    this.musicVol = k.gain(this.vol.music, this.master); this.uiVol = k.gain(this.vol.ui, this.master);
    // ---- car stems
    this.carGain = k.gain(.74, this.engineVol);
    this.carLp = k.filter('lowpass', 19000, .5, this.carGain);
    this.pan = ac.createStereoPanner(); this.pan.connect(this.carLp);
    this.exG = k.gain(1, this.pan); this.exBoom = k.filter('peaking', 105, 1.3, this.exG, 0); this.exLp = k.filter('lowpass', 19000, .8, this.exBoom);
    this.inG = k.gain(.42, this.pan); this.inLp = k.filter('lowpass', 14000, .6, this.inG);
    this.whG = k.gain(.3, this.pan);
    this.refl = ac.createDelay(.05); this.refl.delayTime.value = .0067; this.reflG = k.gain(0, this.pan); this.exBoom.connect(this.refl); this.refl.connect(this.reflG);
    this.roadG = k.gain(1, this.sfxVol); this.hitG = k.gain(1, this.sfxVol);
    // ---- tunnel reverb (connected only while it can be heard)
    this.tunSend = k.gain(0); this.conv = ac.createConvolver(); this.conv.buffer = this.buffers.get('tunnelIR'); this.tunWet = k.gain(1.7, this.world); this.conv.connect(this.tunWet);
    this.engineVol.connect(this.tunSend); this.sfxVol.connect(this.tunSend); this.tunOn = false; this.tunIdle = 0; this.tun = 0;
    // ---- voices
    const car = ctx.car; this.carId = car?.id || 'polo'; this.prof = this._voice(this.carId, car?.spec);
    const outs = { exhaust: this.exLp, intake: this.inLp, whine: this.whG };
    this.engine = worklet ? new WorkletEngine(k, outs, this.prof) : new NodeEngine(k, outs, this.prof);
    this.road = new Road(k, this.roadG);
    this.amb = new Ambience(k, this.ambVol, ctx);
    this.music = new Music(k, this.musicVol);
    this.ui = new UiSounds(k, this.uiVol);
    this.cam = 'chase'; this.cutT = 0; this.bangIn = -1; this.duckT = 0; this.boostPeak = 1; this.dist = 6; this.vr = 0; this.impactT = -1; this.impactE = 0; this.frames = 0;
    this.s = { rpm: 1200, throttle: 0, load: 0, boost: 0, speed: 0, gear: 1, limiter: false, cut: false, doppler: 1, damage: 0, run: 1, dt: 0 };
    // rare sounds, built in slices after the beds
    for (const n of ['thud0', 'thud1', 'crunch', 'metal0', 'metal1', 'wood', 'thunder0', 'thunder1', 'thunder2', 'splash', 'rainRoof', 'crickets', 'bird0', 'eagle', 'bleat0', 'bleat1', 'cheer']) this.buffers.request(n);
  }
  /** voicing plus, for the worklet engine, the real recordings of that car */
  _voice(id, spec) { const p = profileFor(id, spec); if (this.worklet) try { p.rec = engineRec(id); } catch (e) { console.warn('[audio] recordings', e.message); } return p; }
  setVolume(kind, v) {
    const key = VOLUME_KINDS[String(kind).toLowerCase()]; if (!key || !Number.isFinite(+v)) return false;
    const x = clamp(+v > 2 ? +v / 100 : +v, 0, 1.5); this.vol[key] = x;
    const node = { master: this.master, engine: this.engineVol, sfx: this.sfxVol, ambient: this.ambVol, music: this.musicVol, ui: this.uiVol }[key];
    node.gain._v = undefined; this.kit.set(node.gain, x, .05); return true;
  }
  fade(v, tc = .08) { this.fadeG.gain.setTargetAtTime(v, this.ac.currentTime, tc); }
  get cockpit() { return this.cam === 'cockpit'; }

  frame(dt) {
    const ctx = this.ctx, k = this.kit, car = ctx.car, env = ctx.env, game = ctx.game, camera = ctx.camera, s = this.s, ac = this.ac;
    dt = clamp(fin(dt), 0, .1); this.frames++;
    const mode = game?.mode || 'free';
    const paused = mode === 'pause' || mode === 'photo', menu = mode === 'menu';
    const vm = ctx.mods?.vehicle?.cameraMode; if (vm !== undefined && vm !== this.vm) { this.vm = vm; if (typeof vm === 'string') this.cam = camKind(vm); }
    const C = CAMS[this.cam];
    this.duckT = Math.max(0, this.duckT - dt);
    k.set(this.world.gain, paused ? 0 : 1, paused ? .07 : .18);
    this.music.update((menu || mode === 'finish') && !this.ctx.mods?.audio?.radio?.audible, dt);
    // ---- car change
    if (car?.id && car.id !== this.carId) { this.carId = car.id; this.prof = this._voice(car.id, car.spec); this.engine.setProfile(this.prof); this.boostPeak = 1; }
    const p = this.prof;
    // ---- engine state
    const thr = clamp(fin(car?.throttle)), rawBoost = Math.max(0, fin(car?.boost));
    this.boostPeak = Math.max(1, rawBoost, this.boostPeak);  // accepts boost in 0..1 or in bar
    this.cutT = Math.max(0, this.cutT - dt);
    if (this.bangIn >= 0) { this.bangIn -= dt; if (this.bangIn < 0 && thr > .5) this.engine.bang(p.shiftBang * (.45 + .35 * this.amb.r())); }
    s.dt = dt; s.rpm = clamp(fin(car?.rpm, p.idle), 0, 12000); s.throttle = thr;
    s.cut = !!car?.shifting || this.cutT > 0;
    s.load = s.cut ? 0 : thr; s.boost = rawBoost / this.boostPeak;
    s.speed = Math.min(120, Math.abs(fin(car?.speed))); s.gear = clamp(fin(car?.gear, 1), -1, 8) || 1;
    if (s.gear < 0) s.gear = 1;
    s.limiter = !!car?.limiter; s.damage = clamp(fin(car?.damage?.engine));
    s.run = car && car.ignition !== false && !paused ? 1 : 0;
    // ---- where is the listener
    let dist = 6, pan = 0;
    if (camera && car?.pos) {
      const e = camera.matrixWorld.elements, dx = car.pos.x - camera.position.x, dy = car.pos.y - camera.position.y, dz = car.pos.z - camera.position.z;
      dist = fin(Math.hypot(dx, dy, dz), 6); pan = clamp(fin((dx * e[0] + dy * e[1] + dz * e[2]) / Math.max(dist, 3)), -1, 1) * .7;
    }
    if (dt > 0) { const d = dist - this.dist; this.vr += ((Math.abs(d) > 8 ? 0 : d / dt) - this.vr) * Math.min(1, dt * 8); }
    this.dist = dist;
    s.doppler = dist > 14 ? clamp(343 / (343 + this.vr), .84, 1.2) : 1;
    this.engine.update(s);
    // a real dump valve on the lift
    this.liftHi = Math.max(thr, (this.liftHi || 0) - dt * 3.2);
    if (this.liftHi > .55 && thr < .2) { if (p.lift === 'bov' && s.boost > .3 && !s.cut) k.shot('rBov' + (this.amb.r() * 3 | 0), this.inG, { gain: (.35 + .5 * s.boost) * p.turbo.level * 1.3, rate: .94 + .14 * this.amb.r(), key: 'rbov', gap: .35 }); this.liftHi = 0; }
    const att = clamp(15 / (dist + 8), .05, 1), duck = this.duckT > 0 ? .7 : 1;
    k.set(this.carGain.gain, (menu ? .32 : .74) * att * duck, .1);
    k.set(this.carLp.frequency, clamp(26000 * Math.exp(-dist / 90), 900, 19000), .1);
    k.set(this.pan.pan, this.cam === 'cockpit' ? 0 : pan, .08);
    k.set(this.exG.gain, C.ex, .1); k.set(this.inG.gain, C.in, .1); k.set(this.whG.gain, C.wh, .1);
    k.set(this.exLp.frequency, C.exLp, .1); k.set(this.inLp.frequency, C.inLp, .1); k.set(this.exBoom.gain, C.boom, .1); k.set(this.reflG.gain, C.refl, .1);
    // ---- road, weather, place
    this.road.update(car, env, dt, this.cockpit);
    k.set(this.roadG.gain, (menu ? 0 : C.road) * att ** .5 * duck, .1);
    k.set(this.hitG.gain, att ** .5 * (this.cockpit ? .9 : 1), .1);
    this.amb.update(env, car, camera, dt, C.roof);
    k.set(this.amb.bus.gain, C.amb * duck, .15);
    // ---- tunnel reverb
    const tun = clamp(fin(env.inTunnel)); this.tun = tun;
    if (tun > .001) { this.tunIdle = 0; if (!this.tunOn) { this.tunSend.connect(this.conv); this.tunOn = true; } }
    else if (this.tunOn && (this.tunIdle += dt) > 3.5) { this.tunSend.disconnect(); this.tunOn = false; }
    k.set(this.tunSend.gain, tun, .12);
    this.buffers.pump(3);
  }

  on(name, d) {
    const k = this.kit, car = this.ctx.car, env = this.ctx.env, camera = this.ctx.camera;
    if (name === 'camera') { this.cam = camKind(d?.mode); return; }
    if (name === 'ui') { this.ui.ui(d?.kind ?? d?.type); return; }
    if (name === 'count') { this.ui.count(d?.n); return; }
    if (name === 'race') {
      const ph = d?.phase; if (ph === 'go') this.ui.go(); else if (ph === 'split') this.ui.split(); else if (ph === 'finish') { this.ui.finish(); this.amb.cheer(); }
      return;
    }
    const mode = this.ctx.game?.mode; if (mode === 'pause' || mode === 'photo') return;
    const hit = (buf, o) => k.shot(buf, this.hitG, o);
    const panOf = pos => { if (!pos || !camera) return 0; const e = camera.matrixWorld.elements, dx = pos.x - camera.position.x, dz = pos.z - camera.position.z; return clamp(fin((dx * e[0] + dz * e[2]) / Math.max(Math.hypot(dx, dz), 3)), -1, 1) * .7; };
    const r = this.amb.r;
    switch (name) {
      case 'popzone': if (d?.snap) break; if (d?.on) { hit('whoosh', { gain: .95, rate: .62, key: 'pz' }); hit('whoosh', { gain: .6, rate: 1.5, key: 'pz2', when: this.ac.currentTime + .12 }); this.ui.go(); this.amb.cheer(); } else if (d?.exit) { hit('whoosh', { gain: .85, rate: .8, key: 'pz' }); hit('whoosh', { gain: .45, rate: 1.9, key: 'pz2', when: this.ac.currentTime + .1 }); } else hit('whoosh', { gain: .3, rate: 1.1, key: 'pz' }); break;
      case 'nitrobox': [1, 1.26, 1.5, 2].forEach((k, i) => hit('tick2', { gain: .55, rate: 1.5 * k, key: 'nb' + i, when: this.ac.currentTime + i * .055 })); hit('plastic', { gain: .8, rate: .8, key: 'nb5' }); hit('soft', { gain: .6, rate: 1.4, key: 'nb6' }); hit('whoosh', { gain: .55, rate: 1.7, key: 'nb7', when: this.ac.currentTime + .08 }); break;
      case 'nitroempty': hit('tick2', { gain: .5, rate: .6, key: 'ne', gap: .2 }); break;
      case 'nitro': this.nosOn = !!d?.on; if (d?.on) { hit('whoosh', { gain: .85, rate: .8, key: 'n1', gap: .2 }); hit('whoosh', { gain: .5, rate: 2.1, key: 'n2', gap: .2 }); hit('tick2', { gain: .4, rate: .8, key: 'n3', gap: .2 }); } else { hit('whoosh', { gain: .34, rate: 1.7, key: 'n4', gap: .2 }); this.engine.bang(.9); } break;
      case 'backfire': this.engine.bang(clamp(fin(d?.level, 1), .15, 2)); break;
      case 'gear': {
        const up = fin(d?.to) > fin(d?.from), st = clamp(fin(car?.spec?.shiftTime, .1), .045, .2);
        this.cutT = st; if (up && this.s.throttle > .5) this.bangIn = st;
        hit('clunk', { gain: this.cockpit ? .3 : .09, rate: 1.35 + .1 * r(), key: 'shift', gap: .06 });
        hit('tick2', { gain: this.cockpit ? .22 : .06, rate: 1.1, when: this.ac.currentTime + st, key: 'shift2', gap: .06 });
        break;
      }
      case 'impact': {
        const v = Math.abs(fin(d?.speed)); if (v < .6) break;
        const g = clamp((v - .4) / 15, .04, 1) ** .75, type = String(d?.type || ''), now = this.ac.currentTime;
        if (now - this.impactT < .07 && g <= this.impactE * 1.25) break;  // one crash = one crash
        this.impactT = now; this.impactE = g;
        const pan = panOf(d?.pos), rate = 1.12 - .24 * g + .1 * (r() - .5);
        if (/rail|guard|sign|fence|metal|barrier/.test(type)) { hit('rClang' + (r() * 5 | 0), { gain: g * 1.1, rate: rate * (.72 + .2 * r()), pan, priority: true }); hit('metal' + (r() * 2 | 0), { gain: g * .4, rate, pan }); hit('thud0', { gain: g * .5, rate, pan }); }
        else if (/post|tree|wood|pole|stake|spruce/.test(type)) { hit('wood', { gain: g, rate: rate * .8, pan, priority: true }); hit('thud0', { gain: g * .8, rate, pan }); }
        else if (/tape|bale|spectator|tyre|tire|bush|shrub|soft|yurt|banner|sheep|cow|horse/.test(type)) hit('soft', { gain: g * .9, rate, pan, priority: true });
        else { hit('thud' + (r() * 2 | 0), { gain: g, rate, pan, priority: true }); hit('crunch', { gain: g * .7, rate: .85 + .3 * r(), pan }); }
        if (g > .4) hit('crunch', { gain: (g - .25) * .8, rate: .7 + .2 * r(), pan, when: now + .02 });
        if (g > .65) hit('glass', { gain: (g - .55) * .9, rate: .9 + .2 * r(), pan, when: now + .04 });
        break;
      }
      case 'scrape': this.road.onScrape(d?.speed, !/rock|terrain|ground|dirt|grass|snow/.test(String(d?.type || ''))); break;
      case 'land': {
        const g = clamp((Math.abs(fin(d?.speed)) - .6) / 6.5, 0, 1); if (g <= 0) break;
        hit('thud1', { gain: .25 + .65 * g, rate: 1.05 - .2 * g, key: 'land', gap: .12, priority: true });
        hit('clunk', { gain: .2 + .55 * g, rate: .72, key: 'land2', gap: .12 });
        const surf = car?.wheels?.[0]?.surf; if (surf === 1 || surf === 2 || surf === 4) hit('crunch', { gain: g * .7, rate: 1.3, when: this.ac.currentTime + .025 });
        break;
      }
      case 'splash': {
        const g = clamp(Math.abs(fin(d?.speed)) / 28) * clamp(.5 + fin(d?.depth, .1) * 3); if (g < .04) break;
        hit('splash', { gain: g * .85, rate: 1.2 - .35 * g + .1 * r(), pan: panOf(d?.pos), lp: this.cockpit ? 2200 : 0, key: 'splash', gap: .18 });
        break;
      }
      case 'prop': {
        const type = String(d?.type || ''), vel = d?.vel, v = typeof vel === 'number' ? Math.abs(vel) : vel ? Math.hypot(fin(vel.x), fin(vel.y), fin(vel.z)) : 8;
        const g = clamp(v / 22, .15, .9), pan = panOf(d?.pos), rate = .85 + .35 * r();
        if (/sheep|goat|lamb/.test(type)) { hit('soft', { gain: g, rate, pan }); hit('bleat' + (r() * 2 | 0), { gain: .5, rate: 1.15, pan, key: 'bleat', gap: .8 }); }
        else if (/sign|metal|rail|pole/.test(type)) hit('rClang' + (r() * 5 | 0), { gain: g * .6, rate: rate * 1.2, pan, key: 'prop', gap: .05 });
        else if (/tape|banner|flag|bush|shrub|grass|bale/.test(type)) hit('soft', { gain: g * .7, rate: rate * 1.4, pan, key: 'prop', gap: .05 });
        else if (/cone|plastic|marker|delineator|bollard/.test(type)) hit('plastic', { gain: g, rate, pan, key: 'prop', gap: .05 });
        else hit('wood', { gain: g * .75, rate, pan, key: 'prop', gap: .05 });
        break;
      }
      case 'reset': hit('whoosh', { gain: .35, key: 'reset', gap: .5 }); this.road.scrape = 0; this.road.first = true; this.vr = 0; break;
      case 'lightning': this.amb.thunder(d, env, camera?.position); break;
      case 'note': { const t = String(d?.text || d?.call || ''); this.duckT = clamp(.5 + t.length * .17, .8, 3); break; }
    }
  }

  stats() {
    const k = this.kit;
    return { worklet: this.worklet, voices: { active: k.active, created: k.created, ended: k.ended, peak: k.peakActive, dropped: k.dropped }, music: { active: this.music.v.active, created: this.music.v.created, ended: this.music.v.ended }, ui: { active: this.ui.v.active, created: this.ui.v.created, ended: this.ui.v.ended }, limiterMin: this.limiterMin, cam: this.cam, car: this.carId };
  }
}

export async function createSystem(ac, ctx, { noWorklet = false } = {}) {
  const worklet = noWorklet ? false : await loadWorklet(ac);
  return new AudioSystem(ac, ctx, worklet);
}
