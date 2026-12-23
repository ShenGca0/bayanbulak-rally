// Turbo engine, clutch, 6-speed sequential box, centre/front/rear limited slip differentials. Pure: no DOM.
import { WHEEL_I } from './tuning.js';

const RPM = 30 / Math.PI;
const sstep = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

function lookup(c, rpm) {
  if (rpm <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) if (rpm <= c[i][0]) { const [x0, y0] = c[i - 1], [x1, y1] = c[i]; return y0 + (y1 - y0) * (rpm - x0) / (x1 - x0); }
  return c[c.length - 1][1];
}

export function createPowertrain(D, rand) {
  const E = D.spec.engine, sp = D.spec, t = D.t, idle = E.idle / RPM, Ie = E.inertia + 0.02;
  const P = {
    we: idle, gear: 1, nextGear: 1, shiftT: 0, cool: 0, limT: 0, boost: 0, clutch: 0, antiLag: false,
    T: [0, 0, 0, 0] /* drive torque per wheel, Nm */, engTq: 0, bang: 0, spinT: 0, engaged: 0,
  };

  P.ratio = g => g > 0 ? sp.gears[g - 1] * sp.final : g < 0 ? -sp.reverse * sp.final : 0;
  /** engine rpm that road speed v (m/s) implies in gear g */
  P.rpmAt = (v, g) => Math.abs(v / D.R * P.ratio(g)) * RPM;
  P.maxSpeed = g => E.limiter / RPM / P.ratio(g) * D.R;

  P.setGear = (g, instant, emit) => {
    g = clamp(g | 0, -1, sp.gears.length);
    if (g === P.nextGear) return;
    emit?.('gear', { from: P.gear, to: g });
    P.nextGear = g;
    if (instant || P.gear === 0) { P.gear = g; P.shiftT = 0; } else P.shiftT = sp.shiftTime * P.shiftSlow;
    P.cool = 0.28;
  };
  P.shiftSlow = 1;

  P.reset = (gear = 1) => { P.we = idle; P.gear = P.nextGear = gear; P.shiftT = P.cool = P.limT = P.boost = P.spinT = P.engaged = P.liftT = P.thrH = 0; P.brkT = P.sinceUp = 9; P.T.fill(0); P.antiLag = false; };

  /** automatic gearbox: forward gears only; R/N selection belongs to the driver-aid layer */
  P.autoShift = (dt, vfwd, thr, brk, spin, emit) => {
    const braking = brk > (P.brkT === 0 ? 0.12 : 0.25);
    P.liftT = thr < 0.12 ? (P.liftT || 0) + dt : 0; P.thrH = Math.max(thr, (P.thrH || 0) - dt * 1.1); P.brkT = braking ? 0 : (P.brkT ?? 9) + dt; P.sinceUp = (P.sinceUp ?? 9) + dt;
    if (P.gear < 1 || P.shiftT > 0) { P.soon = 0; P.roadWas = undefined; return; }
    const g = P.gear, red = E.redline, road = P.rpmAt(Math.max(0, vfwd), g);
    const up = red * 0.68 + (red * 0.32 + (E.limiter - red) * 0.45) * sstep(0.1, 0.85, P.thrH); // while the foot comes off the shift point stays where it was
    const eng = P.we * RPM;
    if (P.cool > 0) return;
    // on loose ground the engine leads road speed, so engine revs count too unless the wheels are spinning wildly
    P.spinT = eng > E.limiter - 500 ? P.spinT + dt : Math.max(0, P.spinT - dt * 0.5);
    const holdDown = red * (0.38 + 0.21 * sstep(0.2, 0.9, thr)) * 1.03; // never upshift into a gear we would at once leave
    // how soon the next change comes, for the driver's hand: road and engine speed extrapolated to the conditions below
    { const k = Math.min(1, dt * 9), first = P.roadWas === undefined, top = P.rpmAt(Math.max(0, vfwd), g + 1), soon = (gap, rate) => gap <= 0 ? 0 : rate > 120 ? gap / rate : 9;
      P.rate = first ? 0 : P.rate + ((road - P.roadWas) / dt - P.rate) * k; P.rateE = first ? 0 : P.rateE + ((eng - P.engWas) / dt - P.rateE) * k; P.roadWas = road; P.engWas = eng;
      const downAt = P.sinceUp < 0.85 ? red * (braking ? 0.5 : 0.34) : braking ? red * 0.66 : red * (0.38 + 0.21 * sstep(0.2, 0.9, thr));
      let t = 9; if (g < sp.gears.length && !braking) { t = Math.min(soon(up - road, P.rate), Math.max(soon(up - eng, P.rateE), soon(holdDown - top, P.rate * top / Math.max(1, road)))); if (thr <= 0.12) t = Math.max(t, 0.8 - P.liftT); if (P.brkT < 0.6) t = Math.max(t, 0.6 - P.brkT); }
      const d = g > 1 && P.rate < -120 ? Math.max(0, road - downAt) / -P.rate : 9, near = Math.min(t, d);
      const want = near < 0.45 ? (d < t ? -1 : 1) * Math.max(0.05, 1 - near / 0.45) : 0; P.soonT = want ? 0 : (P.soonT || 0) + dt; if (want || P.soonT > 0.12) P.soon = want; }
    // a lift is usually the start of braking or of a corner: keep the gear for a moment instead of going up and straight back down
    const settled = (P.brkT > 0.6 && (thr > 0.12 || P.liftT > 0.8)) || eng > E.limiter - 150;
    if (g < sp.gears.length && !braking && settled && (road > up || ((eng > up || P.spinT > 0.3) && P.rpmAt(Math.max(0, vfwd), g + 1) > holdDown))) { P.spinT = P.sinceUp = 0; P.setGear(g + 1, false, emit); return; }
    if (g > 1) {
      const down = P.sinceUp < 0.85 ? red * (braking ? 0.5 : 0.34) : braking ? red * 0.66 : red * (0.38 + 0.21 * sstep(0.2, 0.9, thr));
      if (road < down && P.rpmAt(vfwd, g - 1) < red * (braking ? 0.9 : 0.93)) { P.setGear(g - 1, false, emit); if (braking) P.cool = 0.13; }
    }
  };

  /**
   * Advance engine by dt and compute drive torques.
   * w: wheel speeds; tau: non-drive torque on each wheel (tyre reaction and brakes), used to lock the clutch implicitly.
   * opt: {throttle, hand, clutchPedal, power, emit, race}
   */
  P.step = (dt, w, tau, opt) => {
    const rpm = P.we * RPM, hand = opt.hand > 0.5;
    if (P.cool > 0) P.cool -= dt;
    let thr = clamp(opt.throttle, 0, 1);
    if (P.shiftT > 0) {
      P.shiftT -= dt;
      if (P.shiftT <= 0) { P.gear = P.nextGear; P.shiftT = 0; }
    }
    const shifting = P.shiftT > 0;
    // rev limiter: hard fuel cut with a short hold gives the bouncing sound
    if (rpm > E.limiter) { if (P.limT <= 0 && rand() < 0.35) opt.emit?.('backfire', { level: 0.5 }); P.limT = 0.045; }
    // two-step: with the clutch held on the start line a flat-out driver sits at launch revs, not on the limiter
    if (opt.launchHold && thr > 0.75 && rpm > t.launch) { if (P.limT <= 0 && rand() < 0.5) opt.emit?.('backfire', { level: 0.6 }); P.limT = 0.03; }
    if (P.limT > 0) P.limT -= dt;
    // turbo
    const spool = sstep(t.spool[0], t.spool[1], rpm);
    let target = thr * spool;
    // launch control: two-step plus anti-lag keeps the turbo spinning while the clutch is still slipping in first gear
    const launching = Math.abs(P.gear) === 1 && thr > 0.75 && P.clutch > 0.02;
    if (launching) target = Math.max(target, (opt.launchHold ? 0.95 : 0.9 * sstep(1600, 3000, rpm)) * thr);
    const lifting = thr < 0.08 && rpm > 3600;
    P.antiLag = lifting && opt.race && P.boost > 0.12;
    if (P.antiLag) {
      target = t.antiLag * spool;
      P.bang -= dt;
      if (P.bang <= 0) { P.bang = 0.07 + rand() * 0.22; if (rand() < 0.6) opt.emit?.('backfire', { level: 0.4 + rand() * 0.6 }); }
    }
    const tau_ = target > P.boost ? E.turboLag * (1.5 - 1.05 * sstep(2500, 6500, rpm)) * (launching ? 0.3 : 1) : E.turboLag * (P.antiLag ? 1.6 : 0.45);
    P.boost += (target - P.boost) * Math.min(1, dt / Math.max(0.02, tau_));
    // engine torque
    const wot = E.peakTq * lookup(E.curve, rpm) * (t.na + (1 - t.na) * P.boost) * opt.power;
    const drag = 20 + rpm * 0.011;
    const fuel = P.limT > 0 || shifting ? 0 : thr;
    let Te = fuel * wot - (1 - fuel) * drag;
    if (P.we < idle) Te += Math.min(E.peakTq * 0.5, (idle - P.we) * 6) + drag;
    // pulling away on part throttle: the engine is helped up to its launch speed, or a big turbo would sit there off boost and never move the car
    if (Math.abs(P.gear) === 1 && !shifting && thr > .06 && !launching && P.engaged < .9) {
      const pd = clamp(opt.pedal ?? thr, 0, 1), goal = (E.idle + 350 + (t.launch - E.idle - 500) * pd) / RPM;
      if (P.we < goal) Te = Math.max(Te, Math.min(E.peakTq * .32, (goal - P.we) * 5) * Math.min(1, pd * 3));
    }
    P.engTq = Te;

    // gearbox input speed and clutch
    const ratio = P.ratio(P.gear), sf = hand ? 1 : sp.split, sr = hand ? 0 : 1 - sp.split;
    const wf = (w[0] + w[1]) * 0.5, wr = (w[2] + w[3]) * 0.5;
    const win = ratio * (sf * wf + sr * wr), inRpm = win * RPM;
    let engage = 0;
    if (ratio !== 0 && !shifting && !opt.clutchPedal) {
      const pedal = clamp(opt.pedal ?? thr, 0, 1); // the driver's pedal, so that TC cuts do not open the clutch
      if (Math.abs(P.gear) === 1 && pedal > 0.06) { // launch: slip to hold the engine near a pedal-dependent launch speed, then lock
        const lr = E.idle + 500 + (t.launch - E.idle - 500) * pedal;
        engage = Math.max(sstep(lr - 2300, lr + 150, rpm), sstep(lr * 0.70, lr * 0.96, inRpm));
      } else engage = sstep(E.idle * 0.95, E.idle * 1.7, inRpm);
      // once rolling the clutch is never opened again by engine bog, only by the pedal or a near stop
      if (inRpm > E.idle * 1.8 && P.engaged > 0.99) engage = 1;
    }
    P.engaged = engage >= P.engaged ? Math.min(engage, P.engaged + dt * 9) : Math.max(engage, P.engaged - dt * 14);
    if (shifting || opt.clutchPedal || ratio === 0) P.engaged = 0;
    else if (P.cool > 0 && inRpm > E.idle * 1.8) P.engaged = Math.max(P.engaged, engage); // sequential box re-engages at once
    engage = P.engaged;
    P.clutch = 1 - engage;
    let Tc = 0;
    const cap = E.peakTq * 1.9 * engage;
    if (cap > 0) {
      const af = (tau[0] + tau[1]) * 0.5 / WHEEL_I, ar = (tau[2] + tau[3]) * 0.5 / WHEEL_I;
      const aIn0 = ratio * (sf * af + sr * ar);
      const compliance = 1 / Ie + ratio * ratio * t.eff * (sf * sf + sr * sr) / (2 * WHEEL_I);
      Tc = clamp((P.we - win + dt * (Te / Ie - aIn0)) / (dt * compliance), -cap, cap);
    }
    P.we += dt * (Te - Tc) / Ie;
    if (shifting && P.nextGear > 0) { // ignition cut / blip rev-matches the next gear
      const tgt = clamp(Math.abs(P.ratio(P.nextGear) * (sf * wf + sr * wr)), idle, E.limiter / RPM);
      P.we += (tgt - P.we) * Math.min(1, dt * 28);
    }
    P.we = clamp(P.we, idle * 0.72, (E.limiter + 350) / RPM);

    // differentials: internal torque transfer from the faster to the slower side
    const Tg = Tc * ratio * t.eff, T = P.T;
    let Tf = Tg * sf, Tr = Tg * sr;
    if (!hand) {
      const max = t.cDiff[0] + t.cDiff[1] * Math.abs(Tg), lk = clamp(t.cDiff[2] * (wf - wr), -max, max);
      Tf -= lk; Tr += lk;
    }
    let max = t.fDiff[0] + t.fDiff[1] * Math.abs(Tf), lk = clamp(t.fDiff[2] * (w[0] - w[1]), -max, max);
    T[0] = Tf / 2 - lk; T[1] = Tf / 2 + lk;
    max = hand ? 0 : t.rDiff[0] + t.rDiff[1] * Math.abs(Tr); lk = clamp(t.rDiff[2] * (w[2] - w[3]), -max, max);
    T[2] = Tr / 2 - lk; T[3] = Tr / 2 + lk;
  };

  Object.defineProperties(P, { rpm: { get: () => P.we * RPM }, shifting: { get: () => P.shiftT > 0 }, limiter: { get: () => P.limT > 0 } });
  return P;
}
