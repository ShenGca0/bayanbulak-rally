// Race rules: countdown, start, progress, splits, penalties, finish, ghost samples.
// Pure logic (tested in Node, work/ui/race_test.mjs). The UI feeds it the car each frame and reacts to events.

import { MAPS } from '../core/maps.js';

export const COUNTDOWN = 5;
export const PENALTY = { jump: 10, reset: 10, cut: 15, offroad: 10 };
export const PENALTY_NAME = { jump: '抢跑', reset: '复位', cut: '抄近道', offroad: '冲出赛道' };

// split points (metres along the road) with the landmark the co-driver would name
export const SPLITS = Object.assign({}, ...Object.values(MAPS).map(m => m.splits));

const SHOULDER = 1.3;
const GHOST_DT = .2;

export class Race {
  constructor(world) {
    this.world = world;
    this.events = [];
    this.near = {};
    this.glob = {};
    this.state = 'idle';
    this.splits = [];
    this.samples = [];
  }

  begin(stage, { countdown = true, best = null } = {}) {
    this.stage = stage;
    this.state = countdown ? 'countdown' : 'race';
    this.count = countdown ? COUNTDOWN : 0;
    this.clock = 0; // countdown clock
    this.time = 0;
    this.penalty = 0;
    this.penalties = [];
    this.prog = stage.from;
    this.localS = stage.from;
    this.travel = 0;
    this.lastX = null;
    this.offT = 0; this.wrongT = 0; this.stuckT = 0; this.flipT = 0; this.grace = 0;
    this.warning = ''; this.warnLeft = 0;
    this.jumped = false; this.hbHeld = false; this.goAt = -1; this.launched = false;
    this.splits = (SPLITS[stage.id] || []).filter(p => p[0] > stage.from + 100 && p[0] < stage.to - 100)
      .map(([s, name]) => ({ s, name, time: null, delta: null }));
    this.splits.push({ s: stage.to, name: '终点', time: null, delta: null });
    this.nextSplit = 0;
    this.best = best;
    this.samples = [];
    this.sampleT = 0;
    this.events.length = 0;
    this.pendingFirst = true;
    return this;
  }

  get total() { return this.time + this.penalty; }
  /** fraction of the stage completed, 0..1 */
  get fraction() { return this.stage ? Math.min(1, Math.max(0, (this.prog - this.stage.from) / (this.stage.to - this.stage.from))) : 0; }

  addPenalty(kind, sec = PENALTY[kind]) {
    this.penalty += sec;
    this.penalties.push({ kind, sec, at: this.time, s: this.prog });
    this.events.push({ type: 'penalty', kind, sec, name: PENALTY_NAME[kind] });
  }

  /** the car was reset by someone other than us (R key, vehicle auto-recovery) */
  onReset(s) {
    if (this.state !== 'race') return;
    this.addPenalty('reset');
    this.lastX = null;
    this.offT = 0; this.stuckT = 0; this.flipT = 0; this.warning = '';
    if (s > this.prog + 40) { this._sendBack(); return; } // a reset must never move the crew forward
    this.localS = s;
    this.travel = 0;
  }

  _sendBack() {
    this.grace = 1.5; // never stack penalties while the car is being carried back
    this.localS = this.prog;
    this.travel = 0;
    this.lastX = null;
    this.events.push({ type: 'return', s: Math.max(this.stage.from, this.prog - 2) });
  }

  /**
   * @param dt      simulation step (0 while paused)
   * @param car     {pos:{x,y,z}, speed, fwd, throttle, handbrake, quat}
   * @param keys    {throttle:boolean, handbrake:boolean}  raw key state, in case the vehicle zeroes inputs on the line
   * @returns events since the last call
   */
  update(dt, car, keys) {
    const ev = this.events;
    if (this.state === 'idle' || this.state === 'finished') return this._drain();
    const x = car.pos.x, z = car.pos.z;
    const throttle = Math.max(car.throttle || 0, keys && keys.throttle ? 1 : 0);
    const hb = (car.handbrake || 0) > .5 || !!(keys && keys.handbrake);
    if (this.pendingFirst) { this.pendingFirst = false; this.startX = x; this.startZ = z; if (this.state === 'countdown') ev.push({ type: 'count', n: this.count }); }
    if (dt <= 0) return this._drain();

    if (this.state === 'countdown') {
      this.clock += dt;
      const n = Math.max(0, Math.ceil(COUNTDOWN - this.clock - 1e-6));
      // jump start: the car is held on the handbrake with revs on; letting go early is a false start
      if (!this.jumped && ((this.hbHeld && !hb && throttle > .3) || Math.hypot(x - this.startX, z - this.startZ) > 2)) {
        this.jumped = true;
        this.addPenalty('jump');
        ev.push({ type: 'jump' });
      }
      this.hbHeld = hb && throttle > .3;
      if (n !== this.count) {
        this.count = n;
        if (n > 0) ev.push({ type: 'count', n });
      }
      if (this.clock >= COUNTDOWN - 1e-6) {
        this.state = 'race';
        this.goAt = 0;
        this.launchArmed = this.hbHeld && !this.jumped;
        ev.push({ type: 'count', n: 0 }, { type: 'go' });
      }
      return this._drain();
    }

    // ---------------- racing ----------------
    this.time += dt;
    if (this.launchArmed && !hb) {
      this.launchArmed = false;
      if (this.time < .4 && throttle > .5) ev.push({ type: 'perfect' });
    }

    if (this.lastX !== null) this.travel += Math.hypot(x - this.lastX, z - this.lastZ);
    this.lastX = x; this.lastZ = z;

    const w = this.world;
    let o = w.nearest(x, z, this.near, this.localS);
    let dist = o ? o.dist : 1e3;
    // far from the stretch we were on: are we standing on some other part of the road?
    if (dist > 12) {
      const g = w.nearest(x, z, this.glob, -1);
      if (g && Math.abs(g.d) < g.hw + SHOULDER + 1.5 && Math.abs(g.s - this.localS) > 70) { o = g; dist = g.dist; }
    }
    const lat = o ? Math.abs(o.d) : 1e3;
    const onRoad = !!o && lat < o.hw + SHOULDER + 1 && dist < o.hw + SHOULDER + 2;
    const near = !!o && dist < o.hw + 6;
    if (near) this.localS = o.s;

    this.grace = Math.max(0, this.grace - dt);
    if (onRoad) {
      const adv = o.s - this.prog;
      if (adv > 0) {
        if (adv <= this.travel * 1.35 + 28) { this.prog = o.s; this.travel = 0; }
        else if (this.grace <= 0) { this.addPenalty('cut'); this._sendBack(); return this._drain(); }
      } else if (adv > -15) this.travel = 0;
    }

    // splits and finish
    while (this.nextSplit < this.splits.length && this.prog >= this.splits[this.nextSplit].s - .5) {
      const sp = this.splits[this.nextSplit];
      sp.time = this.total;
      const b = this.best && this.best.splits && this.best.splits[this.nextSplit];
      sp.delta = b != null ? sp.time - b : null;
      const last = this.nextSplit === this.splits.length - 1;
      ev.push({ type: 'split', i: this.nextSplit, split: sp, last });
      this.nextSplit++;
      if (last) {
        this.state = 'finished';
        this._sample(car, true);
        ev.push({ type: 'finish', time: this.time, penalty: this.penalty, total: this.total });
        this.warning = '';
        return this._drain();
      }
    }

    // ghost trace
    this.sampleT -= dt;
    if (this.sampleT <= 0) { this.sampleT += GHOST_DT; this._sample(car); }

    // off the road for too long -> marshals put the car back
    const off = !o || lat > o.hw + 4.5;
    this.offT = off ? this.offT + dt : Math.max(0, this.offT - dt * 3);
    if (this.offT > 8) { this.offT = 0; this.addPenalty('offroad'); this._sendBack(); return this._drain(); }

    // driving the wrong way
    const tanSpeed = o && car.vel ? car.vel.x * o.tx + car.vel.z * o.tz : 0;
    this.wrongT = tanSpeed < -3 ? this.wrongT + dt : 0;
    this.stuckT = (car.speed || 0) < 1.2 && Math.abs(car.speed || 0) < 1.2 && throttle > .4 ? this.stuckT + dt : 0;
    const q = car.quat, upY = q ? 1 - 2 * (q.x * q.x + q.z * q.z) : 1;
    this.flipT = upY < .25 ? this.flipT + dt : 0;

    let warn = '';
    if (this.flipT > 1.2) warn = 'flipped';
    else if (this.wrongT > 1.2) warn = 'wrongway';
    else if (this.offT > 2.5) warn = 'offroad';
    else if (this.stuckT > 3.5) warn = 'stuck';
    this.warning = warn;
    this.warnLeft = warn === 'offroad' ? Math.max(0, 8 - this.offT) : 0;
    return this._drain();
  }

  _sample(car, force) {
    const q = car.quat;
    const yaw = q ? Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)) : 0;
    this.samples.push([+this.total.toFixed(2), +car.pos.x.toFixed(2), +car.pos.y.toFixed(2), +car.pos.z.toFixed(2), +yaw.toFixed(3), +this.prog.toFixed(1)]);
    if (this.samples.length > 9000) this.samples.shift();
  }

  _drain() {
    if (!this.events.length) return EMPTY;
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }
}
const EMPTY = Object.freeze([]);

/** Playback of a stored run. */
export class GhostTrack {
  constructor(samples) { this.a = samples || []; this.i = 0; this.j = 0; this.out = { x: 0, y: 0, z: 0, yaw: 0, s: 0, done: false }; }
  get valid() { return this.a.length > 1; }
  at(t) {
    const a = this.a;
    if (a.length < 2) return null;
    let i = this.i;
    if (i >= a.length - 1 || a[i][0] > t) i = 0;
    while (i < a.length - 2 && a[i + 1][0] <= t) i++;
    this.i = i;
    const p = a[i], n = a[i + 1], u = n[0] > p[0] ? Math.min(1, Math.max(0, (t - p[0]) / (n[0] - p[0]))) : 1, o = this.out;
    // a jump of the recorded car (reset) is shown as a jump, not a glide through the mountain
    const k = Math.hypot(n[1] - p[1], n[3] - p[3]) > 40 ? (u < .5 ? 0 : 1) : u;
    o.x = p[1] + (n[1] - p[1]) * k;
    o.y = p[2] + (n[2] - p[2]) * k;
    o.z = p[3] + (n[3] - p[3]) * k;
    let d = n[4] - p[4];
    d = Math.atan2(Math.sin(d), Math.cos(d));
    o.yaw = p[4] + d * u;
    o.s = p[5] + (n[5] - p[5]) * u;
    o.done = t > a[a.length - 1][0];
    return o;
  }
  /** time at which the stored run reached distance s */
  timeAt(s) {
    const a = this.a;
    if (a.length < 2) return null;
    let j = this.j;
    if (j >= a.length - 1 || a[j][5] > s) j = 0;
    while (j < a.length - 2 && a[j + 1][5] < s) j++;
    this.j = j;
    const p = a[j], n = a[j + 1];
    if (s > a[a.length - 1][5] + 5) return null;
    const u = n[5] > p[5] ? Math.min(1, Math.max(0, (s - p[5]) / (n[5] - p[5]))) : 1;
    return p[0] + (n[0] - p[0]) * u;
  }
}
