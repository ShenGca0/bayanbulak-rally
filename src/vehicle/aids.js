// Driver aids between raw input (keys / sticks) and the simulation controls: steering by target slip angle with yaw damping
// and caster-like self-steer (own code; the idea follows the MIT-licensed Advanced Gamepad Assist by Adam D.), pedal ramps, automatic reverse, auto-hold. Pure: no DOM.
const G = 9.81;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const toward = (v, t, r) => v < t ? Math.min(t, v + r) : Math.max(t, v - r);

export const rawInput = () => ({ throttle: 0, brake: 0, steer: 0, handbrake: 0, digital: true, clutch: 0, shiftUp: false, shiftDown: false });

export function createDriverAids(sim) {
  const A = { sens: 1, help: 1, rate: 0, last: 0, play: 0, mu: 1, ta: .13, loose: 0, lim: .5, steer: 0, throttle: 0, brake: 0, revT: 0, counter: 0, range: 0.6,
    drift: 0, on: false, dir: 0, amp: 0, ang: 0, held: 0, calm: 0, over: 0, bT: 0, ease: 0, air: 0 };

  A.reset = () => { A.rate = A.steer = A.throttle = A.brake = A.revT = A.counter = 0; A.drift = A.dir = A.amp = A.ang = A.held = A.calm = A.over = A.bT = 0; A.on = false; };

  /** largest useful front wheel angle at this speed on this surface */
  A.steerRange = v => {
    const D = sim.D, w0 = sim.wheels[0], w1 = sim.wheels[1];
    const p0 = sim.grip.table[w0.p], p1 = sim.grip.table[w1.p];
    const mu = (p0.mu + p1.mu) / 2, ta = (p0.ta + p1.ta) / 2, loose = (p0.loose + p1.loose) / 2;
    return Math.min(D.lock, Math.atan(D.wb * mu * G * 1.1 / Math.max(v * v, 1)) + Math.atan(ta) * (1.05 + loose * 0.25));
  };

  A.update = (dt, raw) => {
    const pt = sim.pt, D = sim.D, assists = sim.assists, fwd = sim.fwd, v = Math.abs(fwd), digital = raw.digital !== false;
    let thr = clamp(raw.throttle || 0, 0, 1), brk = clamp(raw.brake || 0, 0, 1);
    const hand = clamp(raw.handbrake || 0, 0, 1), target = clamp(raw.steer || 0, -1, 1);

    // --- gears ---
    if (raw.shiftUp) pt.setGear(pt.nextGear + 1, false, sim.emit);
    if (raw.shiftDown) {
      const g = pt.nextGear - 1;
      if (g >= 1 ? pt.rpmAt(fwd, g) < D.spec.engine.limiter : v < 2) pt.setGear(g, false, sim.emit);
    }
    let pedalT = thr, pedalB = brk;
    if (assists.auto) {
      if (pt.gear === 0 && pt.shiftT <= 0 && thr > 0.1 && !sim.hold) pt.setGear(1, true, sim.emit);
      if (pt.gear >= 1) {
        A.revT = !sim.hold && v < 0.7 && brk > 0.5 && thr < 0.1 && hand < 0.5 ? A.revT + dt : 0;
        if (A.revT > 0.35) { pt.setGear(-1, true, sim.emit); A.revT = 0; }
      } else if (pt.gear === -1) {
        if (thr > 0.3 && fwd > -0.7) pt.setGear(1, true, sim.emit);
        else { pedalT = brk; pedalB = thr; } // in reverse the brake key drives backwards
      }
    }

    // --- pedals (keys ramp, analogue passes through) ---
    A.throttle = digital ? toward(A.throttle, pedalT, dt * (pedalT > A.throttle ? 6 : 14)) : pedalT;
    A.brake = digital ? toward(A.brake, pedalB, dt * (pedalB > A.brake ? 7 : 16)) : pedalB;

    // Full power and full lock pushes the nose wide, on every surface: the right foot eases off until the car is round, and comes back with the wheel.
    const firm = clamp(A.loose, 0, 1) * sstep(0.56, 0.70, A.mu); // gravel keeps its punch out of slow bends, snow does not have any to give
    A.ease += ((digital && !A.on ? sstep(0.55 - 0.2 * clamp(A.loose, 0, 1), 0.95 - 0.1 * clamp(A.loose, 0, 1), Math.abs(A.steer)) * sstep(8 + 3 * firm, 15 + 5 * firm, v) : 0) - A.ease) * Math.min(1, dt * 5);

    // --- steering ---
    // The hands: a tap is a small correction, a held key winds on to full lock; slower at speed, quick to unwind and quickest towards the other side.
    const w0 = sim.wheels[0], w1 = sim.wheels[1], p0 = sim.grip.table[w0.p], p1 = sim.grip.table[w1.p], sm = 1 - Math.exp(-dt * 9), sens = A.sens;
    A.mu += ((p0.mu + p1.mu) / 2 - A.mu) * sm; A.ta += ((p0.ta + p1.ta) / 2 - A.ta) * sm; A.loose += ((p0.loose + p1.loose) / 2 - A.loose) * sm;
    // Cornering help: on the road a turning car gets more side grip than the bare tyre would give, most where the ground is loose.
    const TK = 1 + (assists.steerAid ? A.help * (0.24 + 0.08 * clamp(A.loose, 0, 1)) * (1 - 0.6 * A.drift) : 0), mu = A.mu * TK; sim.turnK += (TK - sim.turnK) * Math.min(1, dt * 6);
    const fast = sstep(8, 36, v), flick = target * A.steer < -0.001, back = !flick && Math.abs(target) < Math.abs(A.steer) - 0.001;
    if (digital) {
      const top = flick ? 10 - 2 * fast : back ? 7.5 - 1.5 * fast : 7.2 - 2.6 * fast;
      A.rate = flick || back ? top : target === A.steer ? 0 : Math.min(top, Math.max(A.rate, top * 0.5) + dt * top * 6);
      if (target !== A.last) { A.last = target; if (!flick && !back) A.rate = top * 0.5; }
      A.steer = toward(A.steer, target, dt * A.rate * sens);
    } else A.steer += (target - A.steer) * (1 - Math.exp(-dt * (26 - 10 * fast) * sens));
    const st = A.steer, sg = Math.sign(st), vx = Math.max(fwd, 4), roll = sstep(3, 8, fwd);

    // The wheel: full input asks for the slip angle at which these tyres grip best, measured from where the front axle is really travelling.
    // In a clean bend that adds lock as the car turns in; when the tail steps out it takes lock off, down to a trailing wheel.
    const vlat = vx * Math.tan(clamp(sim.beta, -1.3, 1.3)), r = sim.yawRate;
    const betaR = Math.atan2(vlat - r * D.b, vx), betaF = Math.atan2(vlat + r * D.a, vx), peak = Math.atan(A.ta);
    const slipT = peak * (0.94 + 0.16 * A.loose) * (0.85 + 0.15 * sens), slide = 0.10 * A.loose; // on loose ground a held key keeps a slide going up to a few degrees more
    const inward = betaF * sg, lim = slipT + (inward > 0 ? inward : Math.min(0, inward + slide));
    A.lim += (clamp(lim, 0, D.lock) - A.lim) * Math.min(1, dt * 14);
    const geo = A.range = Math.min(D.lock, Math.atan(D.wb * mu * G * 1.1 / Math.max(v * v, 1)) + slipT * 1.1);
    // On loose ground a driver who keeps the power on, or has just used the lever, wants the tail out: the reference opens up and the wheel meddles less.
    A.play += ((hand > 0.3 || sim.handOff < 1.2 ? 1 : 0.75 * sstep(0.55, 0.95, A.throttle)) - A.play) * Math.min(1, dt * 6);
    // Reference: the yaw rate this grip can hold. The wheel gets the lock that rate needs plus a share of the error, like a driver who eases off when the nose is in.
    const rTop = Math.min(vx * Math.tan(D.lock) / D.wb, mu * G * (1.0 + A.loose * (0.16 + 0.51 * A.play)) / vx), ask = st * rTop, late = clamp((ask - r) * sg / Math.max(rTop, 0.05), 0, 1); // late: how much of the asked turn is still missing
    const need = Math.atan(D.wb * ask / vx) + st * Math.abs(st) * slipT * (0.27 - 0.07 * A.loose) + (ask - r) * (0.24 + 0.16 * A.loose) * (1 - 0.85 * A.play * A.loose) * (1 - hand);
    const top = Math.min(geo * (1 + 0.5 * late), A.lim + slipT * 0.45 * late), aim = sg >= 0 ? clamp(need, -slipT * 0.5, top) : clamp(need, -top, slipT * 0.5);
    let delta = st * geo + ((st === 0 ? 0 : aim) - st * geo) * roll;

    let cs = 0;
    if (assists.steerAid && fwd > 3) {
      const free = (1 - hand) * sstep(0.1, 0.6, sim.handOff);
      // released: what is left of the yaw is steered against
      const ez = 1 - sstep(0.02, 0.3, Math.abs(st)); cs -= clamp(r * 0.10, -0.12, 0.12) * ez * free * roll;
      // caster: with the hands off, the wheels trail along the direction of travel and the slide straightens itself
      const hands = 1 - sstep(0.05, 0.45, Math.abs(target)), out = sstep(peak * 0.45, peak * 1.3, Math.abs(betaR));
      cs += (betaF * 0.92 * hands + Math.sign(betaR) * Math.max(0, Math.abs(betaR) - peak * 0.9) * (betaR * target > 0 ? 0.95 : 0.35) * (1 - hands)) * out * free * sstep(4, 9, v);
    }
    A.counter += (cs - A.counter) * Math.min(1, dt * 20);
    delta = clamp(delta + A.counter, -D.lock, D.lock);

    const turnIn = assists.steerAid && fwd > 5 && hand < 0.3 ? A.help * Math.abs(st) * late : 0;
    delta = A.slide(dt, delta, target, hand, vx, betaF, peak, digital);

    const c = sim.controls;
    if (!(c.yawK > 0) && turnIn > 0) { c.yawT = ask; c.yawK = 0.45 * Math.min(1, turnIn * 3); } // the nose is helped into the bend, never beyond what was asked
    // In the air the car cannot answer, so the wheel must not wind on: the front wheels point where the car is flying and the lock comes back over the first moments on the ground.
    A.air = sim.airTime > 0.03 && v > 8 && assists.steerAid ? Math.min(1, A.air + dt * 12) : Math.max(0, A.air - dt * 3); c.air = assists.steerAid && !A.on ? 1 : 0;
    if (A.air > 0 && !A.on) { const land = clamp(clamp(sim.beta, -0.5, 0.5) + st * peak * 0.45, -D.lock, D.lock); delta += (land - delta) * A.air; c.yawK *= 1 - A.air; }
    c.delta = delta; c.throttle = A.throttle * (1 - (assists.stability > 0 ? 0.52 + 0.25 * clamp(A.loose, 0, 1) : 0) * A.ease); c.brake = A.brake * (1 - (digital && assists.steerAid && v > 6 ? (0.38 + 0.2 * clamp(A.loose, 0, 1)) * sstep(0.3, 0.9, Math.abs(st)) : 0)); // braking into the bend leaves the front tyres something to steer with
    c.handbrake = hand; c.clutch = raw.clutch || 0;
    // auto-hold: a stopped car with no pedal does not roll away on the pass
    if (assists.auto && !sim.hold && sim.speed < 0.45 && thr < 0.02 && brk < 0.02 && !raw.clutch) c.brake = 0.45;
  };
  /**
   * The slide. Once the tail has been thrown out on purpose the keys no longer mean "how much lock" but "what angle": towards the bend holds
   * it open, let go and it closes by itself, the other way catches it and, held on, swings the car over. The power keeps it alive, lifting ends it.
   * The front wheels follow the direction of travel and trim around it, as a rally driver's hands do; the simulation helps with a little yaw moment.
   */
  A.slide = (dt, delta, target, hand, vx, betaF, peak, digital) => {
    const c = sim.controls, st = A.steer, sg = Math.sign(st), b = -sim.beta, r = sim.yawRate, v = sim.speed, loose = clamp(A.loose, 0, 1), acc = sim.accel, vel = sim.body.vel;
    c.yawK = 0; c.slide = 0;
    if (!sim.assists.steerAid || sim.fwd < 4.5 || sim.airTime > 0.25 || sim.pt.gear < 0) { A.on = false; A.drift = toward(A.drift, 0, dt * 6); return delta; }
    // --- how a slide begins: the lever, or a tail that is already well out with the power on and the key still held into the bend.
    // Plain driving on gravel or snow with the power on is not a slide: there the keys keep meaning "follow the road".
    const thr = A.throttle, power = sstep(0.35, 0.85, thr);
    A.held = Math.abs(target) > 0.6 && Math.sign(target) === sg ? A.held + dt : 0;
    const ask = Math.abs(target) > 0.15 ? Math.sign(target) : Math.abs(st) > 0.15 ? sg : 0;
    if (hand > 0.3 && ask && (A.on || Math.abs(st) > 0.15)) { A.on = true; A.dir = ask; A.amp = 1; A.calm = 0; } // the lever always means: tail out for the side the key asks for
    else if (!A.on) {
      if (Math.abs(b) > 0.19 + 0.34 * loose && b * r > 0 && thr > 0.5 && A.held > 0.2 + 0.3 * loose && b * st >= 0) { A.on = true; A.dir = Math.sign(b); A.amp = 0.8; A.calm = 0; }
    }
    if (A.on) {
      const dir = A.dir, q = st * dir, bd = b * dir, big = (0.56 + 0.06 * loose) * (1 - 0.42 * sstep(26, 48, v)) * A.amp * (0.45 + 0.55 * sstep(5, 10, v));
      let want;
      if (hand > 0.3) want = Math.max(big, 0.66 * (1 - 0.3 * sstep(24, 42, v)));
      else if (q > 0.02 || target * dir > 0.5) want = big * (digital ? 0.55 + 0.45 * Math.max(0, q) : 0.25 + 0.75 * Math.max(0, q)) * (0.30 + 0.70 * power);
      else if (q > -0.1 && target * dir >= 0) want = Math.max(0, bd - 0.03) * (0.15 + 0.15 * power);
      else { // caught: the car comes straight. Only a key that is held on, or the lever, throws it over to the other side: a short correction must never start a pendulum
        want = -0.03;
        if (A.held > 0.7 && bd < 0.12 && power > 0.5) { A.dir = -dir; A.over = 0; A.amp = Math.max(A.amp * 0.92, 0.62); }
      }
      // hands and body have mass: the asked angle moves at a finite rate
      const wT = want * dir; A.bT = toward(A.bT, wT, dt * (hand > 0.3 ? (A.bT * wT < 0 ? 8 : 4) : want > 0.12 && want < A.bT * dir ? 0.55 : 2.6)); // from the lever to the power without a dip
      A.calm = hand < 0.3 && bd < 0.07 && want < 0.1 ? A.calm + dt : 0;
      if (A.calm > (target * dir < -0.5 && A.held > 0.35 ? 0.4 : 0.08) || v < 5) A.on = false;
    } else A.bT = b;
    A.drift = toward(A.drift, A.on ? 1 : 0, dt * (A.on ? 9 : 5));
    if (A.drift <= 0) return delta;
    // --- the yaw rate that brings the car to that angle: the turning of its path plus a share of what is missing
    const path = v > 3 ? clamp((vel.z * acc.x - vel.x * acc.z) / (v * v), -1.4, 1.4) : 0, bT = A.on ? A.bT : 0;
    const rT = clamp(path + clamp((bT - b) * 4.2, -1.9 - 0.5 * hand, 1.9 + 0.5 * hand), -2.3 - 0.4 * hand, 2.3 + 0.4 * hand);
    const trim = clamp(0.55 * Math.sign(path) * sstep(0.05, 0.25, Math.abs(path)) + (rT - r) * 2.4, -1.15, 1.15);
    const spin = clamp((Math.abs(sim.wheels[0].kappa) + Math.abs(sim.wheels[1].kappa)) / 2 / 0.16, 0, 3); // spinning front wheels have little side force left: they need more angle for the same help
    const lock = clamp(betaF + trim * peak * (1 + 0.45 * spin), -D().lock, D().lock);
    c.yawT = rT; c.yawK = A.drift; c.slide = A.drift;
    return delta + (lock - delta) * A.drift;
  };
  const D = () => sim.D;
  return A;
}
