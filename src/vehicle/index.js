// Vehicle module: input -> driver aids -> fixed-step simulation -> interpolated public state (ctx.car) + driving cameras.
import { createNitro } from './nitro.js';
import { Vector3, Quaternion } from 'three';
import { createSim, STEP } from './sim.js';
import { createDriverAids } from './aids.js';
import { createAIDriver } from './ai.js';
import { makeCarState } from './state.js';
import { createInput } from './input.js';
import { createCameras } from './camera.js';
import { BUMP, DROOP } from './tuning.js';
const RPM = 30 / Math.PI, clamp = (x, a, b) => x < a ? a : x > b ? b : x;

export async function create(ctx) {
  const { world, env, bus, CARS } = ctx;
  const car = makeCarState(), sim = createSim({ world, env, bus, spec: CARS.polo }), aids = createDriverAids(sim);
  const input = createInput(ctx), cams = createCameras(ctx, input);
  const nitro = createNitro(bus); bus.on('race', e => { if (e.phase === 'countdown' || e.phase === 'free') nitro.reset(true); });
  let ai = null, acc = 0, wrongT = 0, resetCool = 0, autopilot = ctx.params.get('ai') === '1', finishS = 0, wasMode = '', cpu = 0;
  const shown = [0, 0, 0, 0], dp = new Vector3(), qa = new Quaternion(), F = new Vector3(), off = new Vector3();
  let hitV = 0; const hitD = new Vector3(0, 0, 1); bus.on('impact', o => { const k = Math.min(1, (o.speed - 1.2) / 9); if (k > hitV) { hitV = k; if (o.localDir) hitD.copy(o.localDir); } });
  const driver = () => ai || (ai = createAIDriver(world, { env, skill: +(ctx.params.get('skill') || 0.97) }));
  car.spec = CARS.polo; car.id = 'polo';

  /** copy the simulation into ctx.car at the render instant (alpha between the last two physics states) */
  function publish(alpha, dt) {
    const b = sim.body, pt = sim.pt, D = sim.D;
    car.pos.lerpVectors(sim.prev.pos, b.pos, alpha); car.quat.slerpQuaternions(sim.prev.quat, b.quat, alpha);
    car.vel.copy(b.vel); car.angVel.copy(b.angVel); car.accel.copy(sim.accel); car.gForce.copy(sim.gForce);
    car.speed = sim.speed; car.fwd = sim.fwd; car.slipAngle = sim.beta;
    car.rpm = pt.we * RPM; car.gear = pt.shiftT > 0 ? pt.nextGear : pt.gear; car.shifting = pt.shiftT > 0; car.shiftSoon = sim.assists.auto && pt.shiftT <= 0 ? pt.soon || 0 : 0; car.limiter = pt.limT > 0; car.clutch = 1 - (pt.engaged || 0);
    car.boost = clamp(pt.boost, 0, 1); car.boostBar = car.boost * (D.t.boostBar || 1.8); car.antiLag = !!pt.antiLag;
    car.nitro = nitro.k; car.nitroTank = nitro.tank; car.nitroOn = nitro.on;
    car.throttle = sim.controls.throttle; car.brake = sim.controls.brake; car.handbrake = sim.controls.handbrake; car.steer = clamp(sim.controls.delta / D.lock, -1, 1);
    car.s = sim.s; car.d = sim.d; car.tunnel = sim.tunnel; car.onRoad = sim.onRoad; car.airborne = sim.airborne; car.upsideDown = sim.upsideTime > 0.4;
    car.dirt = sim.dirt; car.snowOn = sim.snowOn; car.wet = sim.wet; car.abs = sim.absOn; car.tc = sim.tcOn; car.esc = sim.escOn; car.horn = input.horn;
    const d = car.damage, sd = sim.damage; d.total = sd.total; d.engine = sd.engine; d.gearbox = sd.gearbox; d.body = sd.body; d.lights = sd.lights; for (let i = 0; i < 4; i++) d.susp[i] = sd.susp[i];
    dp.subVectors(car.pos, b.pos);
    for (let i = 0; i < 4; i++) {
      const w = sim.wheels[i], o = car.wheels[i], wd = D.wheels[i];
      const q = w.qPrev + (w.q - w.qPrev) * alpha; // a wheel that leaves the ground drops at a finite rate
      shown[i] = dt <= 0 ? q : q < shown[i] ? Math.max(q, shown[i] - 2.4 * dt) : q;
      off.set(wd.x, D.R - D.h + shown[i], wd.z).applyQuaternion(car.quat); o.pos.copy(car.pos).add(off);
      o.contact = w.contact; o.contactPos.copy(w.cp).add(dp); o.contactNormal.copy(w.cn); o.surf = w.surf;
      o.slipRatio = w.kappa; o.slipAngle = w.alpha; o.slip = w.slip; o.slipSpeed = w.slipSpeed; o.load = w.load; o.angVel = w.angVel;
      o.spin = w.spinPrev + (w.spin - w.spinPrev) * alpha; o.steer = w.steer; o.travel = shown[i]; o.compression = clamp((shown[i] + DROOP) / (BUMP + DROOP), 0, 1);
      o.brakeTemp = w.brakeTemp; o.tireTemp = w.tireTemp; o.water = w.water; o.snow = w.snow;
    }
    // driving the stage backwards
    if (sim.roadO && sim.speed > 4) {
      world.sample(sim.s, sim.roadO); F.set(0, 0, 1).applyQuaternion(car.quat);
      wrongT = F.x * sim.roadO.tx + F.z * sim.roadO.tz < -0.35 && sim.fwd > 3 ? wrongT + dt : 0;
    } else wrongT = 0;
    let rg = 0; for (const w of car.wheels) if (w.contact) rg += ({ 1: 1, 2: 1.25, 3: 1.35, 4: 1.5, 5: .5 }[w.surf] || .16) * .17; car.rough = Math.min(1, rg);
    if (dt > 0) { car.impact = hitV; if (hitV) car.impactDir.copy(hitD); hitV = 0; }
    car.wrongWay = wrongT > 1.2;
  }

  function reset(s, opt = {}) {
    sim.place(clamp(s, 5, world.track.length - 5), opt);
    if (opt.repair !== false && ctx.game.mode !== 'race') sim.repair();
    nitro.reset(false); aids.reset(); ai?.reset(); acc = 0; resetCool = 1.2; shown.fill(0); wrongT = 0;
    sim.grip.update(env); publish(1, 0); cams.snap();
    bus.emit('reset', { s: sim.s });
  }

  const api = {
    car, sim, input, cams, nitro,
    get helmet() { return cams.helmet; }, get cameraMode() { return cams.mode; }, set cameraMode(m) { cams.set(m); },
    get autopilot() { return autopilot; }, set autopilot(v) { autopilot = !!v; if (v) { driver().reset(); sim.pt.setGear(Math.max(1, sim.pt.gear), true); } },
    get cpuMs() { return cpu; },
    setSpec(spec) { const s = sim.s, d = sim.d; car.spec = spec; car.id = spec.id; sim.setSpec(spec); sim.repair(); sim.dirt = sim.snowOn = sim.wet = 0; sim.place(s || 120, { d: clamp(d, -2, 2) }); aids.reset(); shown.fill(0); publish(1, 0); cams.snap(); },
    setSpeed(v) { sim.setSpeed(v); sim.prev.pos.copy(sim.body.pos); sim.prev.quat.copy(sim.body.quat); publish(1, 0); },
    setAssists({ sens, ...o }) { if (sens) aids.sens = sens; Object.assign(sim.assists, o); },
    reset, repair: sim.repair,
    update(dt) {
      const mode = ctx.game.mode, t0 = performance.now();
      const raw = input.poll(dt);
      if (dt <= 0) { publish(1, 0); return; }
      sim.hold = mode === 'menu' || mode === 'countdown';
      sim.grip.update(env);
      if (mode !== wasMode) { if (mode === 'finish') { finishS = sim.s; driver().reset(); } wasMode = mode; }
      if (input.take('camera')) cams.next();
      if (input.take('lights')) car.lights = !car.lights;
      const drivable = mode === 'race' || mode === 'free';
      resetCool -= dt;
      if (drivable && resetCool <= 0 && input.take('reset')) reset(sim.s); // a press during the cool-down stays latched
      const robot = (autopilot && drivable) || mode === 'finish';
      acc = Math.min(acc + dt, 0.1);
      let first = true;
      while (acc >= STEP) {
        if (robot) ai_step(mode);
        else {
          if (!first) raw.shiftUp = raw.shiftDown = false;
          if (sim.hold) { if (mode === 'menu') { sim.controls.throttle = 0; sim.controls.brake = sim.controls.handbrake = 0; sim.controls.delta *= 0.98; } else aids.update(STEP, raw); }
          else aids.update(STEP, raw);
        }
        sim.step(STEP); acc -= STEP; first = false;
      }
      nitro.auto = ctx.game.settings?.mode === 'plain'; nitro.update(dt, raw.nitro, sim, drivable); publish(acc / STEP, dt);
      // recover a car that cannot continue: on its roof, wedged, or down the mountainside
      if (drivable && resetCool <= 0 && (sim.upsideTime > 2.2 || sim.lostTime > 7 || (sim.lostTime > 2.5 && sim.speed < 2) || car.pos.y < sim.roadO.y - 45)) reset(sim.s);
      const w = car.wheels; let slip = 0, rough = 0; for (let i = 0; i < 4; i++) { slip += w[i].slip * 0.25; if (w[i].surf >= 1 && w[i].surf <= 4) rough += 0.25; }
      input.rumble(rough * Math.min(1, car.speed / 25) * 0.35 + (car.abs ? 0.25 : 0), slip * 0.45 + (car.limiter ? 0.3 : 0) + car.nitro * 0.35, dt);
      cpu += (performance.now() - t0 - cpu) * 0.05;
    },
    updateCamera(dt) { cams.update(dt, car, sim); },
  };
  const ai_step = mode => (sim.controls.yawK = sim.controls.slide = 0, sim.turnK = 1, driver()).drive(sim, STEP, mode === 'finish' ? { speedCap: Math.max(0, 16 - Math.max(0, sim.s - finishS) * 0.12) } : undefined);
  bus.on('impact', o => { if (o.speed > 2) input.rumble(Math.min(1, o.speed / 12), 0.6, 1); });
  const cm = ctx.params.get('cam'); if (cm) cams.set(cm);
  return api;
}
