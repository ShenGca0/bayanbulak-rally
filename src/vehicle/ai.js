// AI rally driver: minimum-curvature racing line, weather-aware speed plan with braking pass, pursuit steering.
// Pure: no DOM. Used for the attract mode (ui), the ai=1 URL switch, the finish roll-out and the tests.
import { createGripTable, TUNNEL } from './tyre.js';

const G = 9.81, DS = 4, AIR = 0.98;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const wrap = a => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
const lines = new WeakMap();

/** racing line over the whole stage: lateral offset, position and curvature every 4 m (cached per world) */
export function racingLine(world) {
  let L = lines.get(world);
  if (L) return L;
  const N = Math.floor(world.track.length / DS), o = {};
  const cx = new Float64Array(N), cz = new Float64Array(N), nx = new Float64Array(N), nz = new Float64Array(N), lim = new Float64Array(N), d = new Float64Array(N);
  const x = new Float64Array(N), z = new Float64Array(N), k = new Float32Array(N), y = new Float32Array(N), surf = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    world.sample(i * DS, o);
    cx[i] = x[i] = o.x; cz[i] = z[i] = o.z; nx[i] = o.nx; nz[i] = o.nz; y[i] = o.y;
    lim[i] = o.tunnel ? 0.6 : Math.max(0, o.hw - 1.95);
    surf[i] = o.tunnel ? TUNNEL : world.roadSurface(i * DS);
  }
  for (const [step, iters] of [[10, 260], [6, 220], [3, 180], [2, 120], [1, 80]]) {
    for (let it = 0; it < iters; it++) {
      for (let i = 2 * step; i < N - 2 * step; i++) {
        const a = i - 2 * step, b = i - step, c = i + step, e = i + 2 * step;
        const tx = (4 * (x[b] + x[c]) - x[a] - x[e]) / 6, tz = (4 * (z[b] + z[c]) - z[a] - z[e]) / 6;
        const want = clamp((tx - cx[i]) * nx[i] + (tz - cz[i]) * nz[i], -lim[i], lim[i]);
        d[i] = clamp(d[i] + (want - d[i]) * 1.0, -lim[i], lim[i]);
        x[i] = cx[i] + nx[i] * d[i]; z[i] = cz[i] + nz[i] * d[i];
      }
    }
  }
  const raw = new Float32Array(N);
  for (let i = 2; i < N - 2; i++) {
    const a1 = Math.atan2(x[i] - x[i - 2], z[i] - z[i - 2]), a2 = Math.atan2(x[i + 2] - x[i], z[i + 2] - z[i]);
    const len = (Math.hypot(x[i] - x[i - 2], z[i] - z[i - 2]) + Math.hypot(x[i + 2] - x[i], z[i + 2] - z[i])) / 2;
    raw[i] = wrap(a2 - a1) / Math.max(len, 1);
  }
  for (let i = 1; i < N - 1; i++) k[i] = (raw[i - 1] + 2 * raw[i] + raw[i + 1]) / 4;
  L = { N, DS, x, z, d, k, y, surf, lim };
  lines.set(world, L);
  return L;
}

export function createAIDriver(world, { env = null, skill = 1 } = {}) {
  const line = racingLine(world), grip = createGripTable();
  const v = new Float32Array(line.N);
  let planKey = '', planT = 0, stuckT = 0, revT = 0, lostT = 0;
  const ai = { line, speed: v, skill, stats: { resets: 0, reversals: 0 } };

  const key = (sim) => `${sim.D.spec.id}|${Math.round((env?.wetness || 0) * 8)}|${Math.round((env?.snowCover || 0) * 10)}|${Math.round((env?.ice || 0) * 10)}|${ai.skill}|${sim.damage.total > 0.3 ? 1 : 0}`;

  ai.plan = sim => {
    grip.update(env);
    const D = sim.D, N = line.N, t = D.t;
    const aero = 0.5 * AIR * D.spec.clA / D.m;
    for (let i = 0; i < N; i++) {
      const p = grip.table[line.surf[i]];
      const loose = p.loose, mu = p.mu * t.mu;
      const vtop = (mu < 0.3 ? 30 : mu < 0.5 ? 40 : mu < 0.75 ? 50 : 57) * Math.min(1, ai.skill);
      const f = (loose > 0.5 ? 0.74 : 0.80) * ai.skill * (mu < 0.5 ? 0.86 : 1);
      // worst curvature around the sample (the car has width and the controller lags)
      const kk = Math.max(Math.abs(line.k[i]), Math.abs(line.k[Math.max(0, i - 1)]), Math.abs(line.k[Math.min(N - 1, i + 1)]));
      const den = kk - f * mu * aero;
      v[i] = Math.min(vtop, den > 1e-4 ? Math.sqrt(f * mu * G / den) : vtop);
      if (i > 0 && line.y[i] - line.y[i - 1] < -0.3 && loose > 0.5) v[i] *= 0.95; // steep loose descents
    }
    v[N - 1] = v[N - 2] = 8;
    for (let i = N - 3; i >= 0; i--) {
      const p = grip.table[line.surf[i]], mu = p.mu * t.mu;
      const ay = v[i] * v[i] * Math.abs(line.k[i]), amax = mu * (G + aero * v[i] * v[i]);
      const circ = Math.sqrt(Math.max(0.12, 1 - Math.min(1, ay / amax) ** 2));
      const grade = (line.y[i + 1] - line.y[i]) / DS;
      const dec = Math.max(0.45, mu * G * (p.loose > 0.5 ? (mu < 0.5 ? 0.42 : 0.60) : 0.66) * ai.skill * circ + G * grade * (mu < 0.5 ? 1.15 : 1));
      v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * dec * DS));
    }
    planKey = key(sim);
  };

  ai.reset = () => { stuckT = revT = lostT = 0; };

  const at = (arr, s) => { const f = clamp(s / DS, 0, line.N - 1.001), i = f | 0; return arr[i] + (arr[i + 1] - arr[i]) * (f - i); };

  /** write sim.controls for one step of dt seconds. opt.stopAt: roll to a halt; opt.speedCap m/s */
  ai.drive = (sim, dt, opt = {}) => {
    planT -= dt;
    if (planT <= 0 || !planKey) { planT = 1; if (key(sim) !== planKey) ai.plan(sim); }
    const b = sim.body, D = sim.D, c = sim.controls;
    const q = b.quat;
    // forward vector of the car in the ground plane
    const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const psi = Math.atan2(fx, fz), s = sim.s, spd = sim.fwd;
    const fl = Math.hypot(fx, fz) || 1;
    const rx = b.pos.x - fx / fl * D.b, rz = b.pos.z - fz / fl * D.b; // rear axle
    const p0 = sim.grip.table[sim.wheels[0].p], slick = clamp((0.95 - p0.mu) / 0.6, 0, 1);
    const Ld = clamp((4.2 + 0.36 * Math.abs(spd)) * (1 + slick * 0.55), 6, 32);
    const tx = at(line.x, s + Ld), tz = at(line.z, s + Ld);
    const dx = tx - rx, dz = tz - rz, dist = Math.hypot(dx, dz) || 1;
    const eta = wrap(Math.atan2(dx, dz) - psi);
    const kappa = 2 * Math.sin(eta) / dist;
    // lateral error to the line at the car
    const i = clamp(Math.round(s / DS), 1, line.N - 2);
    const lxn = line.z[i + 1] - line.z[i - 1], lzn = -(line.x[i + 1] - line.x[i - 1]), ll = Math.hypot(lxn, lzn) || 1;
    const err = ((b.pos.x - line.x[i]) * lxn + (b.pos.z - line.z[i]) * lzn) / ll; // + = car left of the line
    const ay = spd * spd * kappa;
    const loose = sim.grip.table[sim.wheels[0].p].loose;
    const vlat = Math.max(spd, 4) * Math.tan(clamp(sim.beta, -1.2, 1.2));
    const betaR = Math.atan2(vlat - sim.yawRate * D.b, Math.max(spd, 4));
    const sliding = spd > 5 ? clamp((Math.abs(betaR) - 0.06) / 0.14, 0, 1) : 0;
    let delta = Math.atan(D.wb * kappa) + ay * (0.0026 + loose * 0.0045) * (1 - sliding) + (spd * kappa - sim.yawRate) * (0.07 + loose * 0.05 + sliding * 0.12) - Math.atan((0.55 - slick * 0.3) * err / (Math.abs(spd) + 5)) * (1 - sliding);
    // counter-steer when the rear steps out
    if (sliding > 0) delta += Math.sign(betaR) * (Math.abs(betaR) - 0.06) * 1.1;

    if (spd > 7) {
      const betaF = Math.atan2(vlat + sim.yawRate * D.a, Math.max(spd, 4)), peak = Math.atan(p0.ta);
      // on a slick road heading and course differ widely: command the front slip angle relative to where the axle is going
      const course = Math.atan2(b.vel.x, b.vel.z), cx = at(line.x, s + Ld * 1.15) - b.pos.x, cz = at(line.z, s + Ld * 1.15) - b.pos.z;
      const kc = 2 * Math.sin(wrap(Math.atan2(cx, cz) - course)) / (Math.hypot(cx, cz) || 1);
      const want = betaF + peak * clamp(spd * spd * kc / (p0.mu * G * 0.75), -1.1, 1.1) - (sim.yawRate - spd * kc) * 0.12;
      delta += (want - delta) * slick * 0.8;
      // never turn the front wheels far past the grip peak: that only ploughs
      delta = clamp(delta, betaF - peak * 1.2, betaF + peak * 1.2);
    }

    // speed
    let vt = Math.min(at(v, s + Math.max(0, spd) * 0.16), at(v, s + Math.max(0, spd) * 0.5 + 2) + 1.5);
    if (opt.speedCap !== undefined) vt = Math.min(vt, opt.speedCap);
    if (Math.abs(err) > 1.1) vt *= clamp(1 - (Math.abs(err) - 1.1) * 0.22, 0.55, 1);
    if (Math.abs(eta) > 0.5) vt = Math.min(vt, 9);
    const e = vt - spd;
    let thr = 0, brk = 0;
    if (e >= 0) thr = clamp(0.16 + e * 0.42, 0, 1);
    else if (e > -0.6) thr = 0.08;
    else brk = clamp(-(e + 0.6) * 0.34, 0, 1);
    if (Math.abs(betaR) > 0.2) thr *= clamp(1 - (Math.abs(betaR) - 0.2) * 3, 0.15, 1);
    if (spd > 8) brk *= clamp(1 - (Math.abs(betaR) - 0.07) * 4, 0.2, 1); // hard braking while sideways only makes it worse
    if (spd > 8) brk *= clamp(1 - (Math.abs(err) - 1.0) * slick * 0.35, 0.35, 1); // leave the fronts something to steer with
    // running wide (away from the inside of the bend): feed the power in later
    const bend = at(line.k, s);
    if (Math.abs(err) > 0.45 && err * bend < 0) thr *= clamp(1 - (Math.abs(err) - 0.45) * 0.9, 0.15, 1);
    if (Math.abs(eta) > 0.25 && spd < 14) thr = Math.min(thr, 0.55);

    // recovery: reverse out if stuck, reset if hopelessly off
    if (sim.pt.gear <= 0 && revT <= 0) sim.pt.setGear(1, true);
    stuckT = Math.abs(spd) < 0.8 && vt > 3 && !sim.hold ? stuckT + dt : 0;
    if (stuckT > 2.2 && revT <= 0) { revT = 1.6; stuckT = 0; ai.stats.reversals++; sim.pt.setGear(-1, true); }
    if (revT > 0) {
      revT -= dt; thr = 0.6; brk = 0; delta = -delta;
      if (revT <= 0) sim.pt.setGear(1, true);
    }
    lostT = sim.lostTime > 0.5 || sim.upsideTime > 1.5 || (Math.abs(spd) < 1 && vt > 3) ? lostT + dt : 0;
    if (lostT > 6 || sim.lostTime > 3 || sim.upsideTime > 3) { sim.place(sim.s); ai.stats.resets++; lostT = 0; revT = 0; }

    c.delta = clamp(delta, -D.lock, D.lock);
    c.throttle = thr; c.brake = brk; c.handbrake = 0; c.clutch = 0;
    ai.target = vt; ai.error = err;
  };

  return ai;
}
