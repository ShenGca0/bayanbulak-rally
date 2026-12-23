// Everything the weather puts in the air or on the ground: rain, snow, grit, splashes, ripples,
// dust-storm and blowing-snow sheets, powder swirling in the car's wake, cold exhaust vapour.
import * as THREE from 'three';
import {rng, clamp, smoothstep} from '../core/noise.js';
import {Precip, Splashes, TUN_SEGS} from './precip.js';
import {PUFF} from './puffs.js';
import {COL} from './emit.js';

const UP = new THREE.Vector3(0, 1, 0);

export function makeWeather(ctx, lit, puffs, emitter, qk) {
  const {env, world, scene} = ctx;
  const R = rng(90217);
  const rr = (a, b) => a + (b - a) * R(), sym = a => (R() - .5) * 2 * a;
  const shared = {
    uTime: {value: 0}, uPix: {value: .001}, uCamVel: {value: new THREE.Vector3()},
    uTun: {value: Array.from({length: TUN_SEGS}, () => new THREE.Vector4())}, uTunY: {value: new Float32Array(TUN_SEGS)},
    uTunN: {value: 0}, uTunR: {value: 7.2},
    uCarPos: {value: new THREE.Vector3()}, uCarF: {value: new THREE.Vector3(0, 0, 1)}, uCarL: {value: new THREE.Vector3(1, 0, 0)}, uCarU: {value: new THREE.Vector3(0, 1, 0)},
    uCabin: {value: new THREE.Vector4(.95, 2.1, -.5, .95)}, uCarSpeed: {value: 0},
  };
  const n = c => Math.round(c * qk);
  // rain in two layers: distinct streaks close to the lens and a denser veil further out
  const rain = new Precip(n(5200), lit, shared, {seed: 11, box: [15, 11, 15], size: .0012, color: 0xdbe4f0, opacity: .34, exposure: 1 / 170, wake: .35, bright: 1.45, keep: .52, lamp: .055, name: 'fx-rain'});
  const rainFar = new Precip(n(9500), lit, shared, {seed: 57, box: [52, 24, 52], size: .0030, color: 0xd0dae8, opacity: .25, exposure: 1 / 120, bright: 1.45, keep: .52, lamp: .042, name: 'fx-rain-far'});
  const snow = new Precip(n(12000), lit, shared, {seed: 23, box: [30, 17, 30], size: .021, color: 0xf2f5fb, opacity: .95, exposure: 1 / 190, flutter: .24, wake: 1, keep: .6, flake: 1, name: 'fx-snow'});
  // a veil far out gives the fall its depth, a few big soft flakes pass right in front of the lens
  const snowFar = new Precip(n(15000), lit, shared, {seed: 71, box: [92, 40, 92], size: .034, color: 0xeef2fa, opacity: .7, exposure: 1 / 170, flutter: .3, keep: .7, flake: .01, name: 'fx-snow-far'});
  const snowNear = new Precip(n(900), lit, shared, {seed: 83, box: [8, 5, 8], size: .011, color: 0xf6f8fc, opacity: .85, exposure: 1 / 240, flutter: .16, wake: .6, keep: .6, flake: 1.7, name: 'fx-snow-near'});
  const grit = new Precip(n(7000), lit, shared, {seed: 37, box: [34, 8, 34], size: .011, color: 0xc7a374, opacity: .34, exposure: 1 / 90, flutter: .08, wake: .8, lamp: .05, name: 'fx-grit'});
  const splashes = new Splashes(n(2600), lit, shared);
  scene.add(rain.mesh, rainFar.mesh, snow.mesh, snowFar.mesh, snowNear.mesh, grit.mesh, splashes.mesh);

  const vel = new THREE.Vector3(), centre = new THREE.Vector3(), camFwd = new THREE.Vector3(), prevCam = new THREE.Vector3(), raw = new THREE.Vector3();
  const snowCol = new THREE.Color(), gritCol = new THREE.Color();
  const near = {}, o = {};
  let havePrev = false, camS = 0, splashAcc = 0, ringAcc = 0, stormAcc = 0, driftAcc = 0, wakeAcc = 0, vapAcc = 0, snowWakeHint = 0;

  function tunnelSegments(carS) {
    const T = world.track.tunnel;
    const s = camS >= 0 ? camS : carS;
    if (s < T[0] - 110 || s > T[1] + 110) { shared.uTunN.value = 0; return; }
    const a = Math.max(T[0] - 4, s - 70), b = Math.min(T[1] + 4, s + 70);
    if (b <= a) { shared.uTunN.value = 0; return; }
    let px = 0, pz = 0;
    for (let i = 0; i <= TUN_SEGS; i++) {
      world.sample(a + (b - a) * i / TUN_SEGS, o);
      if (i) { shared.uTun.value[i - 1].set(px, pz, o.x, o.z); shared.uTunY.value[i - 1] = o.y; }
      px = o.x; pz = o.z;
    }
    shared.uTunN.value = TUN_SEGS;
  }

  const inTunnelS = s => s > world.track.tunnel[0] - 4 && s < world.track.tunnel[1] + 4;

  function splash(dt, camera) {
    const rain = env.rain;
    if (rain > .03) splashAcc += rain * 1700 * qk * dt;
    // ripples only where water actually stands
    const pool = clamp(Math.max(env.puddle * 1.4, (env.wetness - .55) * 1.6), 0, 1);
    if (rain > .03 && pool > 0) ringAcc += rain * pool * 260 * qk * dt;
    let m = Math.min(splashAcc | 0, 100); splashAcc -= splashAcc | 0;
    for (let i = 0; i < m; i++) {
      if (R() < .76) {
        const u = R(), s = camS - 4 + u * u * 36;
        if (s < 0 || s > world.track.length || inTunnelS(s)) continue;
        world.sample(s, o);
        const d = sym(o.hw + 1.2);
        splashes.spawn(o.x + o.nx * d, world.roadY(o, d) + .01, o.z + o.nz * d, 0, 1, 0, rr(.1, .2), rr(.045, .11), 0, R(), rr(.35, .75) * Math.min(1, rain + .35) * (1 - .62 * smoothstep(10, 32, shared.uCarSpeed.value)));
      } else {
        const x = camera.position.x + sym(14) + camFwd.x * 9, z = camera.position.z + sym(14) + camFwd.z * 9;
        splashes.spawn(x, world.heightAt(x, z) + .05, z, 0, 1, 0, rr(.1, .2), rr(.04, .09), 0, R(), rr(.2, .4));
      }
    }
    m = Math.min(ringAcc | 0, 30); ringAcc -= ringAcc | 0;
    for (let i = 0; i < m; i++) {
      const s = camS + rr(-5, 22);
      if (s < 0 || s > world.track.length || inTunnelS(s)) continue;
      world.sample(s, o);
      const d = sym(o.hw - .2);
      splashes.spawn(o.x + o.nx * d, world.roadY(o, d) + .007, o.z + o.nz * d, -o.tx * o.grade - o.nx * o.camber, 1, -o.tz * o.grade - o.nz * o.camber,
        rr(.35, .7), rr(.05, .13), 1, R(), rr(.1, .24) * (.5 + .5 * pool));
    }
  }

  // large soft sheets carried by the wind around the camera
  function sheets(dt, camera, car) {
    const wx = env.wind.x, wz = env.wind.y, wl = Math.hypot(wx, wz) || 1;
    const dust = env.dust;
    if (dust > .12) stormAcc += dust * 16 * qk * dt;
    const drift = Math.max(clamp((env.snowfall - .45) * 2, 0, 1), env.snowCover * smoothstep(3.5, 11, wl));
    if (drift > .05) driftAcc += drift * 36 * qk * dt;
    for (const kind of [0, 1]) {
      let acc = kind ? driftAcc : stormAcc, m = Math.min(acc | 0, 8);
      if (kind) driftAcc -= driftAcc | 0; else stormAcc -= stormAcc | 0;
      for (let i = 0; i < m; i++) {
        const ahead = rr(-4, kind ? 34 : 60), side = sym(kind ? 14 : 34);
        let x = camera.position.x + camFwd.x * ahead - camFwd.z * side - wx / wl * 8;
        let z = camera.position.z + camFwd.z * ahead + camFwd.x * side - wz / wl * 8;
        const h = world.heightAt(x, z), rd = world.roadDist(x, z);
        let gy = h;
        const s = camS + ahead;
        if (rd < 6 && s > 0 && s < world.track.length) { if (inTunnelS(s)) continue; world.sample(s, o); gy = o.y; }
        const boost = wl < 8 ? 8 / wl : 1;
        if (!kind) puffs.spawn(PUFF.STORM, x, gy + rr(.4, 7), z, wx * boost * rr(.8, 1.5), rr(-.3, .5), wz * boost * rr(.8, 1.5),
          rr(4, 8), rr(3, 6), rr(8, 16), (.07 + .12 * dust) * rr(.6, 1.2), COL.gravelDust, gy, 0, 0, R(), rr(0, 1.2));
        else puffs.spawn(PUFF.DRIFT, x, gy + rr(.1, .7), z, wx * boost * rr(.9, 1.7), rr(0, .3), wz * boost * rr(.9, 1.7),
          rr(1.4, 3.2), rr(.6, 1.4), rr(2.2, 5.5), (.1 + .1 * drift) * rr(.6, 1.2), COL.snow, gy, 0, 0, R(), rr(0, .4));
      }
    }
  }

  // powder / spray hanging in the low-pressure wake behind the car
  const fwd = new THREE.Vector3(), left = new THREE.Vector3(), pa = new THREE.Vector3();
  function wake(dt, car) {
    const v = car.speed, snowF = car.tunnel ? 0 : clamp(env.snowCover, 0, 1);
    if (snowF > .15 && v > 6) wakeAcc += snowF * smoothstep(6, 32, v) * 26 * qk * dt;
    let m = Math.min(wakeAcc | 0, 6); wakeAcc -= wakeAcc | 0;
    const L = car.spec?.L ?? 4;
    for (let i = 0; i < m; i++) {
      const side = R() < .5 ? -1 : 1;
      pa.copy(car.pos).addScaledVector(fwd, -L * .55 - rr(0, 1.2)).addScaledVector(left, side * rr(.3, 1));
      const gy = car.wheels[side > 0 ? 2 : 3].contactPos.y;
      const sw = rr(1.5, 3.5) * side;
      puffs.spawn(PUFF.POWDER, pa.x, gy + rr(.3, 1.2), pa.z, car.vel.x * rr(.45, .65) - left.x * sw, rr(.8, 2.6), car.vel.z * rr(.45, .65) - left.z * sw,
        rr(1, 2.4), .5, rr(2.5, 5), (.1 + .12 * snowF) * rr(.7, 1.1), COL.snow, gy, 0, 0, R(), rr(0, dt));
    }
  }

  // white vapour from the exhaust in freezing air
  function vapour(dt, car, anchors) {
    const cold = clamp((5 - env.temperature) / 12, 0, 1);
    if (cold > 0 && car.ignition !== false && car.speed < 25) vapAcc += cold * (7 + car.throttle * 14 + car.rpm / 900) * qk * dt;
    let m = Math.min(vapAcc | 0, 3); vapAcc -= vapAcc | 0;
    for (let i = 0; i < m; i++) for (const ex of anchors.exhaust) {
      pa.copy(ex).applyQuaternion(car.quat).add(car.pos);
      puffs.spawn(PUFF.EXHAUST, pa.x, pa.y, pa.z, car.vel.x * .8 - fwd.x * rr(1, 2.5), rr(.05, .4), car.vel.z * .8 - fwd.z * rr(1, 2.5),
        rr(.7, 1.5), .08, rr(.5, 1.1), (.08 + .14 * cold) * rr(.7, 1.2), COL.vapour, car.wheels[2].contactPos.y, 0, 0, R(), rr(0, dt));
    }
  }

  return {
    shared, rain, rainFar, snow, grit, splashes,
    get camS() { return camS; },
    reset() { havePrev = false; splashAcc = ringAcc = stormAcc = driftAcc = wakeAcc = 0; },
    update(dt, time, car, camera, anchors, pix) {
      camera.getWorldDirection(camFwd); camFwd.y = 0; camFwd.normalize();
      fwd.set(0, 0, 1).applyQuaternion(car.quat); left.set(1, 0, 0).applyQuaternion(car.quat);
      if (dt > 0) {
        if (havePrev) {
          raw.subVectors(camera.position, prevCam);
          if (raw.length() > 6) raw.set(0, 0, 0); else raw.divideScalar(dt);
          shared.uCamVel.value.lerp(raw, Math.min(1, dt * 14));
        } else shared.uCamVel.value.copy(car.vel);
        havePrev = true; prevCam.copy(camera.position);
      }
      const nr = world.nearest(camera.position.x, camera.position.z, near, car.s);
      camS = nr && nr.dist < 60 ? nr.s : car.s;
      shared.uTime.value = time; shared.uPix.value = pix;
      shared.uCarPos.value.copy(car.pos); shared.uCarF.value.copy(fwd); shared.uCarL.value.copy(left); shared.uCarU.value.set(0, 1, 0).applyQuaternion(car.quat);
      const sp = car.spec;
      if (sp) shared.uCabin.value.set(sp.W * .5 + .03, sp.L * .5 + .03, -sp.cgH, sp.H - sp.cgH + .06);
      shared.uCarSpeed.value = car.speed;
      tunnelSegments(car.s);

      const deep = env.inTunnel > .97 && camS > world.track.tunnel[0] + 90 && camS < world.track.tunnel[1] - 90;
      const wx = env.wind.x, wz = env.wind.y, wl = Math.hypot(wx, wz) || 1;
      const horiz = (box) => centre.set(camera.position.x + camFwd.x * box * .28, camera.position.y + 1.5, camera.position.z + camFwd.z * box * .28);

      vel.set(wx * .8, -9.2, wz * .8);
      const rainAmt = deep || env.rain <= .02 ? 0 : .22 + .78 * env.rain;
      rain.update(dt, rainAmt, vel, horiz(15));
      rainFar.update(dt, rainAmt, vel, horiz(52));
      vel.set(wx * .8, -1.15 - env.snowfall * .35, wz * .8);
      const snowAmt = deep || env.snowfall <= .02 ? 0 : .12 + .88 * env.snowfall ** 1.3;
      snow.update(dt, snowAmt, vel, horiz(30)); snowFar.update(dt, snowAmt, vel, horiz(92)); snowNear.update(dt, snowAmt, vel, horiz(8));
      // grit: dust storm (brown) or ground blizzard (white), streaming along the ground
      const drift = Math.max(clamp((env.snowfall - .5) * 2, 0, 1), env.snowCover * smoothstep(4, 12, wl));
      const amount = deep ? 0 : Math.max(env.dust, drift);
      const boost = Math.max(11, wl * 2.2) / wl;
      vel.set(wx * boost, -.2, wz * boost);
      if (amount > .05) {
        const snowy = drift > env.dust;
        grit.u.uColor.value.copy(snowy ? snowCol.setRGB(.86, .9, .96) : gritCol.setRGB(.55, .4, .23));
        let y = 0; for (const w of car.wheels) y += w.contactPos.y * .25;
        const nm = car.wheels[0].contactNormal;
        grit.u.uGround.value.set(y, -nm.x / Math.max(nm.y, .5), -nm.z / Math.max(nm.y, .5), snowy ? 1.5 : 5.5);
      }
      grit.update(dt, amount > .05 ? amount : 0, vel, horiz(34));

      if (dt > 0) {
        if (!deep) splash(dt, camera);
        sheets(dt, camera, car);
        wake(dt, car);
        vapour(dt, car, anchors);
      }
      splashes.update(time);
    },
  };
}
