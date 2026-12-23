// Fixed-step rally car simulation: rigid body + 4 suspended wheels + tyres + driveline. Pure: no DOM, no renderer.
// Body frame: +X left, +Y up, +Z forward, origin at CG.
import { Vector3, Quaternion, Matrix4 } from 'three';
import { derive, WHEEL_I, BUMP, DROOP } from './tuning.js';
import { createGripTable, curve, TUNNEL } from './tyre.js';
import { createPowertrain } from './powertrain.js';
import { createCollision } from './collision.js';

export const STEP = 1 / 400;
const G = 9.81, AIR = 0.98 /* kg/m3, thin air at altitude */, RPM = 30 / Math.PI;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function vn2(x, z) { const h = (i, j) => { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; }; const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j; return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; }

/** puddle depth (m) on a road at x,z for a given env.puddle amount */
export function puddleDepth(x, z, puddle) {
  if (puddle <= 0.01) return 0;
  const n = vn2(x / 5.5, z / 5.5) * 0.7 + vn2(x / 1.7 + 31, z / 1.7 - 17) * 0.3;
  return puddle * (0.0007 + Math.max(0, n - 0.60) * 0.045);
}

export function createSim({ world, env, bus, spec, seed = 7 }) {
  const rand = mulberry(seed);
  const grip = createGripTable();
  const emit = (t, d) => bus?.emit(t, d);

  const body = { pos: new Vector3(), quat: new Quaternion(), quatInv: new Quaternion(), vel: new Vector3(), angVel: new Vector3(), D: derive(spec), hintS: -1 };
  const prev = { pos: new Vector3(), quat: new Quaternion() };
  const assists = { abs: true, tc: true, stability: 0.55, steerAid: true, auto: true, damage: true };
  const controls = { throttle: 0, brake: 0, delta: 0, handbrake: 0, clutch: 0, yawT: 0, yawK: 0, slide: 0, air: 0 };
  const damage = { total: 0, engine: 0, gearbox: 0, susp: [0, 0, 0, 0], body: 0, lights: 0 };

  const mkWheel = i => ({
    i, q: 0, qPrev: 0, qShown: 0, contact: false, load: 0, Fs: 0, angVel: 0, spin: 0, spinPrev: 0, ux: 0, uy: 0, kappa: 0, alpha: 0, rho: 0, slip: 0, slipSpeed: 0,
    Fx: 0, Fy: 0, vx: 0, vy: 0, surf: 0, steer: 0, brakeTemp: 40, tireTemp: 55, water: 0, snow: 0, dig: 0, abs: 1, p: TUNNEL,
    cp: new Vector3(), cn: new Vector3(0, 1, 0), mount: new Vector3(), f: new Vector3(), l: new Vector3(), v: new Vector3(), g: {}, ga: {}, gb: {}, Kx: 0, mu: 1,
  });
  const wheels = [0, 1, 2, 3].map(mkWheel);

  let pt = createPowertrain(body.D, rand);
  const col = createCollision(body, world);

  const sim = {
    body, wheels, controls, assists, damage, grip, STEP,
    get pt() { return pt; }, get D() { return body.D; }, prev,
    s: 0, d: 0, roadO: {}, tunnel: false, onRoad: true, airTime: 0, airborne: false, upsideTime: 0, stuckTime: 0, lostTime: 0,
    accel: new Vector3(), gForce: new Vector3(), speed: 0, fwd: 0, beta: 0, yawRate: 0,
    dirt: 0, snowOn: 0, wet: 0, tcCut: 1, tcOn: false, absOn: false, escOn: false, handOff: 9, abuse: 0,
    hold: false, time: 0, power: 1, turnK: 1 /* cornering help: side grip factor, 1 = the bare tyre */,
  };

  const F = new Vector3(), Tq = new Vector3(), fwdW = new Vector3(), upW = new Vector3(), leftW = new Vector3();
  const tmp = new Vector3(), tmp2 = new Vector3(), r = new Vector3(), P = new Vector3(), n = new Vector3(), va = new Vector3(), vPrev = new Vector3(), wb = new Vector3(), dq = new Quaternion();
  const tau = [0, 0, 0, 0], wv = [0, 0, 0, 0], brakeT = [0, 0, 0, 0];
  const ev = { impactT: 0, scrapeT: 0, splashT: 0, landV: 0 };
  const nearO = {};

  const basis = () => { fwdW.set(0, 0, 1).applyQuaternion(body.quat); upW.set(0, 1, 0).applyQuaternion(body.quat); leftW.set(1, 0, 0).applyQuaternion(body.quat); };

  sim.setSpec = sp => {
    body.D = derive(sp);
    pt = createPowertrain(body.D, rand);
    sim.resetState();
  };

  sim.repair = () => { damage.total = damage.engine = damage.gearbox = damage.body = damage.lights = 0; damage.susp.fill(0); sim.power = 1; pt.shiftSlow = 1; };

  sim.resetState = () => {
    body.vel.set(0, 0, 0); body.angVel.set(0, 0, 0); sim.accel.set(0, 0, 0); sim.gForce.set(0, 0, 0); vPrev.set(0, 0, 0);
    for (const w of wheels) { w.q = w.qPrev = w.qShown = 0; w.angVel = w.ux = w.uy = w.kappa = w.alpha = w.rho = w.slip = w.slipSpeed = w.Fx = w.Fy = w.dig = 0; w.abs = 1; w.contact = true; w.load = body.D.wheels[w.i].F0; }
    pt.reset(1);
    controls.throttle = controls.brake = controls.delta = controls.handbrake = 0;
    sim.airTime = sim.upsideTime = sim.stuckTime = sim.lostTime = 0; sim.airborne = false; sim.tcCut = 1; sim.handOff = 9; sim.speed = sim.fwd = sim.beta = sim.yawRate = 0;
    prev.pos.copy(body.pos); prev.quat.copy(body.quat); body.quatInv.copy(body.quat).invert();
    col.reset();
  };

  /** place at road distance s (static ride height, at rest unless opt.speed) */
  sim.place = (s, opt = {}) => {
    const o = world.sample(s, sim.roadO);
    const d = opt.d || 0;
    const fx = o.tx, fz = o.tz, grade = o.grade || 0, camber = o.camber || 0, lx = o.nx, lz = o.nz;
    const f = new Vector3(fx, grade, fz).normalize(), l = new Vector3(lx, -camber, lz).normalize(), u = new Vector3().crossVectors(f, l).normalize();
    l.crossVectors(u, f).normalize();
    body.quat.setFromRotationMatrix(new Matrix4().makeBasis(l, u, f));
    const x = o.x + lx * d, z = o.z + lz * d;
    const g = world.groundAt(x, z, o.y + 1, {}, o.s);
    body.pos.set(x, g.h, z).addScaledVector(u, body.D.h + 0.005);
    body.hintS = sim.s = o.s; sim.d = d; sim.tunnel = !!o.tunnel;
    sim.resetState();
    if (opt.speed) sim.setSpeed(opt.speed);
  };

  /** place at an arbitrary pose (tests): x,y,z = ground point, yaw about world up (0 = facing +Z) */
  sim.placeAt = (x, y, z, yaw = 0, speed = 0, pitch = 0) => {
    body.quat.setFromAxisAngle(tmp.set(0, 1, 0), yaw);
    if (pitch) body.quat.multiply(dq.setFromAxisAngle(tmp.set(1, 0, 0), -pitch));
    upW.set(0, 1, 0).applyQuaternion(body.quat);
    body.pos.set(x, y, z).addScaledVector(upW, body.D.h + 0.005);
    body.hintS = -1;
    sim.resetState();
    if (speed) sim.setSpeed(speed);
  };

  sim.setSpeed = v => {
    basis();
    body.vel.copy(fwdW).multiplyScalar(v); vPrev.copy(body.vel);
    for (const w of wheels) w.angVel = v / body.D.R;
    let g = 1;
    while (g < body.D.spec.gears.length && pt.rpmAt(v, g) > body.D.spec.engine.redline * 0.86) g++;
    pt.reset(v < -0.5 ? -1 : g);
    pt.we = Math.max(pt.we, pt.rpmAt(v, pt.gear) / RPM);
  };

  // --------------------------------------------------------------------------------------------
  function wheelContact(w, h) {
    const D = body.D, wd = D.wheels[w.i], R = D.R;
    r.set(wd.x, -D.h, wd.z).applyQuaternion(body.quat);
    P.copy(body.pos).add(r);
    const py = body.pos.y + 0.4;
    const g = world.groundAt(P.x, P.z, py, w.g, body.hintS);
    n.set(g.nx, g.ny, g.nz);
    // contact patch: two extra samples ahead/behind form the envelope of the tyre over bumps and edges
    let gh = g.h;
    const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
    let hx = fwdW.x * cs + leftW.x * sn, hz = fwdW.z * cs + leftW.z * sn;
    const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
    const off = R * 0.55, drop = R - Math.sqrt(R * R - off * off);
    for (let k = -1; k <= 1; k += 2) {
      const dx = hx * off * k, dz = hz * off * k;
      const e = world.groundAt(P.x + dx, P.z + dz, py, k < 0 ? w.gb : w.ga, body.hintS);
      const excess = e.h - (g.h - (g.nx * dx + g.nz * dz) / g.ny) - drop;
      if (excess > 0 && excess < 0.6 && gh < g.h + excess) gh = g.h + excess;
    }
    const und = upW.dot(n);
    w.surf = g.surf;
    w.p = g.tunnel || g.deck ? TUNNEL : g.surf;
    let q = und > 0.3 ? -((P.y - gh) * n.y) / und : -DROOP - 1;
    if (q <= -DROOP) { w.contact = false; q = -DROOP; }
    else w.contact = true;
    q = Math.min(q, BUMP + 0.07);
    w.q = q;
    w.cn.copy(n);
    w.cp.copy(P).addScaledVector(upW, q);
  }

  function step(h) {
    const D = body.D, t = D.t;
    prev.pos.copy(body.pos); prev.quat.copy(body.quat);
    sim.time += h;
    body.quatInv.copy(body.quat).invert();
    basis();
    const vfwd = body.vel.dot(fwdW), speed = body.vel.length();
    sim.fwd = vfwd; sim.speed = speed;
    const hb = clamp(controls.handbrake, 0, 1);
    sim.handOff = hb > 0.3 ? 0 : sim.handOff + h;

    // --- road coordinates ---
    let o = world.nearest ? world.nearest(body.pos.x, body.pos.z, nearO, -1) : null;
    if (world.nearest && (!o || (body.hintS >= 0 && Math.abs(o.s - body.hintS) > 60))) {
      const c = body.hintS >= 0 ? world.nearest(body.pos.x, body.pos.z, nearO, body.hintS) : null;
      o = c && c.dist < 46 ? c : world.nearest(body.pos.x, body.pos.z, nearO, -1);
    }
    if (o) {
      body.hintS = sim.s = o.s; sim.d = o.d;
      sim.tunnel = !!o.tunnel && body.pos.y < o.y + 7.5;
      sim.onRoad = Math.abs(o.d) <= o.hw + 0.3;
      sim.lostTime = Math.abs(o.d) > o.hw + 12 || body.pos.y < o.y - 12 ? sim.lostTime + h : 0;
    } else if (world.nearest) { sim.onRoad = false; sim.tunnel = false; sim.lostTime += h; }

    if (sim.hold) { // menu / countdown: the body is frozen, the engine is free to rev
      for (let i = 0; i < 4; i++) { wv[i] = 0; tau[i] = 0; const w = wheels[i]; w.angVel = 0; w.spinPrev = w.spin; w.qPrev = w.q; w.slip = w.slipSpeed = w.kappa = w.alpha = 0; }
      body.vel.set(0, 0, 0); body.angVel.set(0, 0, 0); sim.accel.set(0, 0, 0); sim.gForce.set(0, 1, 0); vPrev.set(0, 0, 0); sim.speed = sim.fwd = 0;
      pt.step(h, wv, tau, { throttle: controls.throttle, clutchPedal: true, launchHold: true, power: sim.power, emit, race: false });
      return;
    }

    // --- assists that act on the driveline ---
    F.set(0, -G * D.m, 0);
    Tq.set(0, 0, 0);

    // --- aero ---
    const wind = env?.wind;
    va.copy(body.vel); if (wind && !sim.tunnel) { va.x -= wind.x * 0.6; va.z -= wind.y * 0.6; }
    const vl = va.length();
    F.addScaledVector(va, -0.5 * AIR * t.cdA * vl * (1 + damage.body * 0.12));
    const vf = va.dot(fwdW), down = 0.5 * AIR * D.spec.clA * vf * Math.abs(vf) * (vf > 0 ? 1 : -0.3) * (1 - damage.body * 0.3);
    for (let e = 0; e < 2; e++) {
      const share = e ? 1 - t.aeroF : t.aeroF;
      tmp.copy(upW).multiplyScalar(-down * share); F.add(tmp);
      tmp2.copy(fwdW).multiplyScalar(e ? -D.b : D.a).cross(tmp); Tq.add(tmp2);
    }

    // --- steering geometry ---
    const delta = clamp(controls.delta, -D.lock, D.lock);
    const tanD = Math.tan(delta), half = D.spec.trackF / 2;
    wheels[0].steer = Math.atan(D.wb * tanD / (D.wb - half * tanD * 0.7)) + damage.susp[0] * 0.035;
    wheels[1].steer = Math.atan(D.wb * tanD / (D.wb + half * tanD * 0.7)) - damage.susp[1] * 0.035;
    wheels[2].steer = damage.susp[2] * 0.02; wheels[3].steer = -damage.susp[3] * 0.02;

    // --- suspension ---
    for (let i = 0; i < 4; i++) { const w = wheels[i]; w.qPrev = w.q; wheelContact(w, h); }
    let anyContact = false, downV = 0;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], wd = D.wheels[i], o2 = wheels[i ^ 1];
      let Fs = 0;
      if (w.contact) {
        anyContact = true;
        const qd = clamp((w.q - w.qPrev) / h, -4, 4);
        let c = qd > 0 ? wd.cb : wd.cr;
        c *= 1 - damage.susp[i] * 0.55;
        const aq = Math.abs(qd), damp = c * (aq < 0.35 ? qd : Math.sign(qd) * (0.35 + (aq - 0.35) * 0.45));
        const over = w.q - BUMP * 0.65;
        Fs = wd.F0 + wd.k * w.q + damp + wd.arb * (w.q - o2.q) + (over > 0 ? over * wd.k * 2 + over * over * 2.2e6 : 0);
        if (Fs < 0) Fs = 0;
        downV = Math.min(downV, body.vel.dot(w.cn));
      }
      w.Fs = Fs; w.load = Fs;
    }

    // nitrous: most of the shove goes straight into the body so that it is felt on gravel and snow too, less where the car is already flying
    if (sim.nos > 0) { let on = 0; for (let i = 0; i < 4; i++) if (wheels[i].contact) on += 0.25; F.addScaledVector(fwdW, D.m * 3.3 * sim.nos * on * (1 - 0.75 * sstep(48, 74, vfwd))); }

    // --- tyres ---
    const sc = env?.snowCover || 0, puddle = env?.puddle || 0;
    let slipMax = 0;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], wd = D.wheels[i];
      const p = grip.table[w.p];
      w.spinPrev = w.spin;
      if (!w.contact) { w.ux *= 1 - Math.min(1, h * 20); w.uy *= 1 - Math.min(1, h * 20); w.Fx = w.Fy = 0; w.kappa = w.alpha = w.rho = w.slip = w.slipSpeed = w.Kx = 0; w.water = 0; continue; }
      const nn = w.cn;
      // wheel frame in the contact plane
      const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
      w.f.set(fwdW.x * cs + leftW.x * sn, fwdW.y * cs + leftW.y * sn, fwdW.z * cs + leftW.z * sn);
      w.f.addScaledVector(nn, -w.f.dot(nn)).normalize();
      w.l.crossVectors(nn, w.f);
      r.copy(w.cp).sub(body.pos);
      w.v.copy(body.angVel).cross(r).add(body.vel);
      const vx = w.v.dot(w.f), vy = w.v.dot(w.l), vsx = w.angVel * D.R - vx;
      w.vx = vx; w.vy = vy;
      const avx = Math.abs(vx), td = 0.011 * (1 - sstep(1, 7, avx));
      const uxN = clamp((w.ux + h * vsx) / (1 + h * avx / p.sigX), -p.sigX * 5 * p.kp / 0.1, p.sigX * 5 * p.kp / 0.1);
      const uyN = clamp((w.uy - h * vy) / (1 + h * avx / p.sigY), -p.sigY * p.ta * 7, p.sigY * p.ta * 7);
      const kx = (uxN + td * (uxN - w.ux) / h) / p.sigX, ty = (uyN + td * (uyN - w.uy) / h) / p.sigY;
      w.ux = uxN; w.uy = uyN;
      // grip
      let water = 0;
      if ((puddle > 0.01) && !sim.tunnel && (w.surf === 0 || w.surf === 1 || w.surf === 2) && sc < 0.5) water = puddleDepth(w.cp.x, w.cp.z, puddle);
      w.water = clamp(water / 0.012, 0, 1);
      const temp = w.tireTemp, tg = 0.955 + 0.045 * sstep(15, 70, temp) - 0.09 * sstep(120, 190, temp);
      const ls = clamp(1 - t.ls * (w.load / D.Fz0 - 1), 0.72, 1.1);
      const aqua = 1 - w.water * sstep(19, 45, speed) * 0.55;
      const mu = p.mu * t.mu * (i > 1 ? t.muR : 1) * ls * tg * aqua;
      w.mu = mu;
      const sx = kx / p.kp, sy = ty / p.ta, rho = Math.hypot(sx, sy);
      let Fx = 0, Fy = 0;
      if (rho > 1e-6) {
        const f = curve(p, rho) * mu * w.load / rho;
        Fx = f * sx * p.lx * (1 + (t.lx - 1) * (1 - p.loose)); Fy = f * sy * (i < 2 ? sim.turnK : 1 + (sim.turnK - 1) * 0.92);
      }
      // camber: static negative camber plus gain with bump; thrust towards the side the wheel top leans
      const camber = (wd.front ? 0.028 : 0.018) + w.q * 0.22, side = i % 2 ? -1 : 1;
      const lean = (upW.x - leftW.x * side * camber) * w.l.x + (upW.y - leftW.y * side * camber) * w.l.y + (upW.z - leftW.z * side * camber) * w.l.z;
      Fy += w.load * (1 - p.loose * 0.5) * 0.45 * lean * Math.min(1, avx / 4);
      w.Fx = Fx; w.Fy = Fy;
      w.Kx = mu * w.load * p.B * p.C / (p.kp * p.sigX) * clamp(1.25 - rho, 0.05, 1) * (h + td) / (1 + h * avx / p.sigX);
      // telemetry
      w.kappa = clamp(vsx / Math.max(avx, 3), -1.5, 3);
      w.alpha = Math.atan2(vy, Math.max(avx, 1.5));
      w.rho = rho;
      w.slipSpeed = Math.hypot(vsx, vy);
      w.slip = sstep(0.75, 2.4, rho) * sstep(0.6, 3, w.slipSpeed);
      if (speed > 2) slipMax = Math.max(slipMax, w.slip);
    }

    // --- TC / ABS ---
    const thrIn = clamp(controls.throttle, 0, 1), brkIn = clamp(controls.brake, 0, 1);
    sim.tcOn = false;
    if (assists.tc && pt.gear !== 0 && hb < 0.5 && thrIn > 0.05) {
      let slip = 0, loose = 0, cnt = 0;
      for (let i = 0; i < 4; i++) { const w = wheels[i]; if (!w.contact) continue; slip += w.kappa * Math.sign(pt.gear); loose += grip.table[w.p].loose; cnt++; }
      if (cnt) { slip /= cnt; loose /= cnt; }
      const limit = 0.11 + loose * 0.24 + 0.40 * (controls.slide || 0);
      const want = slip > limit ? clamp(1 - (slip - limit) * (loose > 0.5 ? 1.6 : 5), loose > 0.5 ? 0.45 : 0.25, 1) : 1;
      sim.tcCut += (want - sim.tcCut) * Math.min(1, h * (want < sim.tcCut ? 40 : 9));
      sim.tcOn = sim.tcCut < 0.92;
    } else sim.tcCut = 1;

    const fade = i => 1 - 0.45 * sstep(620, 950, wheels[i].brakeTemp);
    sim.absOn = false;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], p = grip.table[w.p];
      if (assists.abs && brkIn > 0.05 && w.contact && speed > 3 && hb < 0.3) {
        const k = w.vx >= 0 ? -w.kappa : w.kappa;
        const target = p.kp * (i < 2 ? 1.05 + p.loose * 0.9 : 0.85 + p.loose * 0.3); // rears are kept nearer peak: stable under braking
        if (k > target) { w.abs = Math.max(0.08, w.abs - h * 22 * Math.min(1, (k - target) / p.kp + 0.3)); sim.absOn = true; }
        else w.abs = Math.min(1, w.abs + h * 11);
      } else w.abs = 1;
      brakeT[i] = D.spec.brakeTq * brkIn * (i < 2 ? t.bias : 1 - t.bias) / 2 * w.abs * fade(i);
      if (i > 1) brakeT[i] += hb * 2100;
    }

    // --- driveline and wheel spin ---
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], p = grip.table[w.p];
      wv[i] = w.angVel;
      const rr = w.contact ? (p.rr + w.dig * 0.09 + w.water * 0.02) * w.load * D.R : 0;
      tau[i] = -w.Fx * D.R - Math.sign(w.angVel) * Math.min(Math.abs(w.angVel) * WHEEL_I / h, brakeT[i] + rr);
      brakeT[i] += rr;
    }
    sim.power = 1 - damage.engine * 0.35;
    pt.shiftSlow = 1 + damage.gearbox * 1.8;
    if (assists.auto) pt.autoShift(h, vfwd, thrIn, brkIn, slipMax, emit);
    pt.step(h, wv, tau, { throttle: thrIn * sim.tcCut, pedal: thrIn, hand: hb, clutchPedal: controls.clutch > 0.5, power: sim.power * (1 + 0.22 * (sim.nos || 0)), emit, race: true });
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      const Ie = WHEEL_I + D.R * D.R * w.Kx * h;
      w.angVel += h * (pt.T[i] - w.Fx * D.R) / Ie;
      const bk = h * brakeT[i] / Ie;
      if (Math.abs(w.angVel) <= bk) w.angVel = 0; else w.angVel -= Math.sign(w.angVel) * bk;
      w.angVel = clamp(w.angVel, -350, 350);
      w.spin += w.angVel * h;
    }

    // --- forces on the body ---
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      if (!w.contact) continue;
      const p = grip.table[w.p];
      r.copy(w.cp).sub(body.pos);
      tmp.copy(w.cn).multiplyScalar(w.Fs); F.add(tmp);
      tmp2.copy(r).cross(tmp); Tq.add(tmp2);
      // lateral force acts through the roll centre, longitudinal a little above the road (anti-dive / anti-squat)
      tmp.copy(w.l).multiplyScalar(w.Fy); F.add(tmp);
      tmp2.copy(r).addScaledVector(w.cn, t.hRoll[i < 2 ? 0 : 1]).cross(tmp); Tq.add(tmp2);
      tmp.copy(w.f).multiplyScalar(w.Fx); F.add(tmp);
      tmp2.copy(r).addScaledVector(w.cn, 0.07).cross(tmp); Tq.add(tmp2);
      // ploughing drag of loose ground and water
      const vh = w.v.length();
      if (vh > 0.3) {
        const drag = w.load * (w.dig * 0.14 + p.snow * 0.012) + w.water * 9 * vh * vh * 0.2;
        tmp.copy(w.v).multiplyScalar(-drag / vh * Math.min(1, vh / 2)); F.add(tmp); tmp2.copy(r).cross(tmp); Tq.add(tmp2);
      }
      const digT = p.loose * sstep(1.3, 4, w.rho) * (1 - sstep(4, 18, speed));
      w.dig += (digT - w.dig) * Math.min(1, h * (digT > w.dig ? 1.4 : 2.5));
    }

    // --- stability assist: damps excess yaw only (acts like braking one side; never adds energy) ---
    sim.escOn = false;
    wb.copy(body.angVel).applyQuaternion(body.quatInv);
    sim.yawRate = wb.y;
    const vlat = body.vel.dot(leftW);
    sim.beta = speed > 1.5 ? Math.atan2(vlat, Math.abs(vfwd)) : 0;
    if (controls.yawK > 0 && anyContact && speed > 4) { // a slide the driver asked for: differentials and brakes help it towards the angle he holds
      let mu = 0; for (let i = 0; i < 4; i++) if (wheels[i].contact) mu += grip.table[wheels[i].p].mu / 4;
      const lim = mu * D.m * G * (0.34 + 0.14 * sstep(1.0, 0.5, mu)); Tq.addScaledVector(upW, clamp((controls.yawT - wb.y) * D.I[1] * 9, -lim, lim) * controls.yawK);
    }
    if (controls.air && !anyContact && speed > 8 && vfwd > 0) Tq.addScaledVector(upW, clamp((clamp(sim.beta * 3, -0.7, 0.7) - wb.y) * D.I[1] * 5, -D.I[1] * 2.5, D.I[1] * 2.5)); // in flight the nose is eased towards the line of travel, so the car lands straight
    if (assists.stability > 0 && anyContact && speed > 6 && vfwd > 0 && !(controls.yawK > 0.5)) {
      let mu = 0, loose = 0; for (let i = 0; i < 4; i++) { mu += grip.table[wheels[i].p].mu / 4; loose += grip.table[wheels[i].p].loose / 4; }
      // with the lever up (or just released) the car may rotate freely, but on tarmac only so far that it can still be caught
      const ab = Math.abs(sim.beta), hard = 1 - Math.min(1, loose * 1.6);
      const looseSpin = (1 - hard) * sstep(19, 25, speed) * sstep(0.85, 1.25, ab) * sstep(0.25, 0.75, sim.handOff);
      const gate = hb >= 0.3
        ? hard * (0.2 + 0.8 * sstep(16, 21, speed)) * sstep(0.35, 0.75, ab)
        : Math.max(sim.handOff > 1.1 ? 1 : 0, hard * Math.max(sstep(0.1, 0.6, sim.handOff), sstep(0.35, 0.75, ab)), looseSpin);
      const rMax = mu * sim.turnK * G * 1.15 / speed, rRef = clamp(vfwd * delta / (D.wb * (1 + vfwd * vfwd / 1100)), -rMax, rMax);
      const dead = (0.07 + loose * 0.24) * clamp(22 / speed, 0.4, 1); // tighter at speed: slides build slowly to fix there
      let err = 0;
      if (wb.y > Math.max(rRef, 0) + dead) err = wb.y - Math.max(rRef, 0) - dead;
      else if (wb.y < Math.min(rRef, 0) - dead) err = wb.y - Math.min(rRef, 0) + dead;
      // large slides: resist further rotation so a keyboard driver can hold and recover them
      const bMax = 0.20 + loose * 0.42;
      if (Math.abs(sim.beta) > bMax && sim.beta * wb.y < 0) err += wb.y * Math.min(1, (Math.abs(sim.beta) - bMax) * 3);
      if (err !== 0 && gate > 0) {
        const lim = mu * D.m * G * (gate < 1 || sim.handOff < 1.6 ? 0.36 + 0.5 * hard : 0.36);
        const M = clamp(-err * D.I[1] * 7 * assists.stability, -lim, lim) * gate;
        Tq.addScaledVector(upW, M);
        sim.escOn = Math.abs(M) > 250;
      }
    }

    // --- integrate ---
    body.vel.addScaledVector(F, h / D.m);
    tmp.copy(Tq).applyQuaternion(body.quatInv);
    const I = D.I;
    const gx = wb.y * wb.z * (I[2] - I[1]), gy = wb.z * wb.x * (I[0] - I[2]), gz = wb.x * wb.y * (I[1] - I[0]);
    wb.x += h * (tmp.x - gx) / I[0]; wb.y += h * (tmp.y - gy) / I[1]; wb.z += h * (tmp.z - gz) / I[2];
    if (!anyContact) wb.multiplyScalar(1 - h * 0.15);
    const wl = wb.length(); if (wl > 14) wb.multiplyScalar(14 / wl);
    body.pos.addScaledVector(body.vel, h);
    const a = wb.length() * h;
    if (a > 1e-9) { dq.setFromAxisAngle(tmp.copy(wb).normalize(), a); body.quat.multiply(dq).normalize(); }
    body.quatInv.copy(body.quat).invert();
    body.angVel.copy(wb).applyQuaternion(body.quat);
    col.step(prev.pos); // contacts on the new pose, then the swept wall guard against the previous one

    // complete rest: remove the residual creep of the spring-damper tyre
    if (brkIn > 0.3 || hb > 0.5) {
      if (thrIn < 0.05 && body.vel.lengthSq() < 0.012 && body.angVel.lengthSq() < 0.004 && anyContact && upW.y > 0.8) { body.vel.multiplyScalar(0.9); body.angVel.multiplyScalar(0.9); }
    }

    afterStep(h, anyContact, downV, thrIn);
  }

  function addDamage(worldPos, speed, dirN) {
    if (!assists.damage) return 0;
    const x = Math.max(0, speed - 3.2);
    if (x <= 0) return 0;
    const inc = Math.min(0.45 + Math.max(0, x - 13) * 0.02, x * x * 0.0022);
    const lp = tmp.copy(worldPos).sub(body.pos).applyQuaternion(body.quatInv);
    const D = body.D;
    damage.body = Math.min(1, damage.body + inc * 0.8);
    if (lp.z > D.a * 0.9) { damage.engine = Math.min(1, damage.engine + inc * 0.55); damage.lights = Math.min(1, damage.lights + inc * 1.4); }
    else if (lp.z < -D.b * 0.9) { damage.gearbox = Math.min(1, damage.gearbox + inc * 0.4); damage.lights = Math.min(1, damage.lights + inc * 0.7); }
    for (let i = 0; i < 4; i++) {
      const wd = D.wheels[i];
      const near = clamp((1.75 - Math.hypot(lp.x - wd.x, lp.z - wd.z)) / 0.95, 0, 1); // fades with distance: a harder square hit can no longer do less than a softer one
      if (near > 0) damage.susp[i] = Math.min(1, damage.susp[i] + inc * 0.9 * near);
    }
    damage.total = Math.min(1, damage.body * 0.5 + damage.engine * 0.3 + damage.gearbox * 0.1 + (damage.susp[0] + damage.susp[1] + damage.susp[2] + damage.susp[3]) * 0.06);
    return inc;
  }

  function afterStep(h, anyContact, downV, thrIn) {
    const D = body.D;
    ev.impactT -= h; ev.scrapeT -= h; ev.splashT -= h;
    // accelerations for camera / audio
    tmp.copy(body.vel).sub(vPrev).multiplyScalar(1 / h); vPrev.copy(body.vel);
    sim.accel.lerp(tmp, Math.min(1, h * 25));
    sim.gForce.copy(sim.accel).applyQuaternion(body.quatInv).multiplyScalar(1 / G);
    // airtime and landing
    if (!anyContact) { sim.airTime += h; ev.landV = Math.min(ev.landV, body.vel.y); }
    else {
      if (sim.airTime > 0.22) {
        const v = Math.max(-downV, 0);
        if (v > 1.2) { emit('land', { speed: v }); if (v > 4.5 && assists.damage) for (let i = 0; i < 4; i++) damage.susp[i] = Math.min(1, damage.susp[i] + (v - 4.5) * 0.06); }
      }
      sim.airTime = 0; ev.landV = 0;
    }
    sim.airborne = sim.airTime > 0.08;
    // impacts
    let worst = null;
    for (let i = 0; i < col.nHits; i++) if (!worst || col.hits[i].speed > worst.speed) worst = col.hits[i];
    if (worst && worst.speed > 1.4 && ev.impactT <= 0) {
      ev.impactT = 0.16;
      addDamage(worst.pos, worst.speed, worst.normal);
      emit('impact', { pos: worst.pos.clone(), normal: worst.normal.clone(), speed: worst.speed, type: worst.type, localPoint: worst.pos.clone().sub(body.pos).applyQuaternion(body.quatInv), localDir: worst.normal.clone().applyQuaternion(body.quatInv), energy: 0.5 * D.m * worst.speed * worst.speed });
    }
    if (worst && col.scrapeSpeed > 2.5 && ev.scrapeT <= 0) {
      ev.scrapeT = 0.05;
      emit('scrape', { pos: worst.pos.clone(), normal: worst.normal.clone(), speed: col.scrapeSpeed, type: worst.type });
    }
    for (const b of col.broke) emit('prop', b);
    // water
    let water = 0, wi = -1;
    for (let i = 0; i < 4; i++) if (wheels[i].contact && wheels[i].water > water) { water = wheels[i].water; wi = i; }
    if (water > 0.45 && sim.speed > 7 && ev.splashT <= 0) { ev.splashT = 0.22; emit('splash', { pos: wheels[wi].cp.clone(), speed: sim.speed, depth: water * 0.012 }); }
    // heat
    const amb = env?.temperature ?? 12;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      const bt = D.spec.brakeTq * clamp(controls.brake, 0, 1) * (i < 2 ? D.t.bias : 1 - D.t.bias) / 2 * w.abs;
      w.brakeTemp += h * (bt * Math.abs(w.angVel) / 5200 - (w.brakeTemp - amb) * (0.035 + sim.speed * 0.0035));
      const heat = w.contact ? Math.hypot(w.Fx, w.Fy) * Math.min(25, w.slipSpeed) : 0;
      w.tireTemp += h * (heat / 14000 + sim.speed * 0.02 * (w.contact ? 1 : 0) - (w.tireTemp - amb) * (0.02 + sim.speed * 0.0006));
    }
    // dirt, snow, wetness on the body
    const k = h * Math.min(1, sim.speed / 20);
    let loose = 0, onSnow = 0;
    for (let i = 0; i < 4; i++) { const w = wheels[i]; if (!w.contact) continue; if (w.surf === 1 || w.surf === 2 || w.surf === 3) loose += 0.25; if (w.surf === 5) onSnow += 0.25; w.snow = w.p === TUNNEL ? 0 : w.surf === 5 ? 1 : env?.snowCover || 0; }
    sim.dirt = clamp(sim.dirt + k * (loose * (0.011 + (env?.wetness || 0) * 0.025) + (env?.wetness || 0) * 0.002) - h * (env?.rain || 0) * 0.003, 0, 1);
    sim.snowOn = clamp(sim.snowOn + h * ((env?.snowfall || 0) * 0.02 * (sim.tunnel ? 0 : 1) + k * onSnow * 0.01) - h * (amb > 2 ? 0.01 : 0) - h * sim.speed * 0.00008, 0, 1);
    sim.wet = clamp(sim.wet + h * (sim.tunnel ? -0.02 : (env?.rain || 0) * 0.12 + water * k * 3 - (env?.rain > 0.02 ? 0 : 0.01)), 0, 1);
    // upside down / stuck
    upW.set(0, 1, 0).applyQuaternion(body.quat);
    sim.upsideTime = upW.y < 0.25 && sim.speed < 3 ? sim.upsideTime + h : 0;
    sim.stuckTime = thrIn > 0.5 && sim.speed < 0.6 && pt.gear !== 0 ? sim.stuckTime + h : 0;
    if (!Number.isFinite(body.pos.x + body.pos.y + body.pos.z + body.vel.x + body.quat.w)) { // never let a NaN survive
      console.warn('[vehicle] unstable state, resetting');
      body.angVel.set(0, 0, 0); body.vel.set(0, 0, 0); body.quat.identity(); body.pos.copy(prev.pos);
      if (world.sample) sim.place(sim.s);
    }
  }

  sim.step = (h = STEP) => step(h);
  sim.collision = col;
  return sim;
}
