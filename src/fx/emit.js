// Turns the physical state of each wheel (slip velocity, load, speed, surface, wetness, snow, water)
// into particles and tyre marks, and reacts to vehicle events.
import * as THREE from 'three';
import {SURF} from '../core/world.js';
import {rng, clamp, smoothstep} from '../core/noise.js';
import {PUFF} from './puffs.js';
import {BIT} from './streaks.js';
import {MARK} from './marks.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
export const COL = {
  smoke: C(.74, .74, .76), gravelDust: C(.46, .405, .325), shoulderDust: C(.41, .355, .28), soilDust: C(.33, .275, .205),
  roadDust: C(.34, .31, .27), snow: C(.93, .95, .99), mist: C(.74, .77, .82), water: C(.78, .82, .88),
  mud: C(.075, .052, .03), stone: C(.17, .15, .12), grass: C(.14, .19, .045), chip: C(.18, .17, .16),
  spark: C(1, 1, 1), glass: C(.8, .9, .95), vapour: C(.62, .63, .66), soot: C(.16, .15, .15),
  wood: C(.36, .2, .08), orange: C(.85, .22, .02), red: C(.6, .03, .02), white: C(.8, .8, .8), rubber: C(.02, .02, .02),
};

const UP = new THREE.Vector3(0, 1, 0);
const K = {DUST: 0, SMOKE: 1, STONE: 2, MUD: 3, DROP: 4, MIST: 5, SHEET: 6, POWDER: 7, CHUNK: 8, GRASS: 9, HAZE: 10, VAPOUR: 11, BRAKE: 12, WAKE: 13, N: 14};

export function makeEmitter(ctx, sys) {
  const {env, world} = ctx;
  const {puffs, bits, sparks, marks} = sys;
  const R = rng(48611);
  const rr = (a, b) => a + (b - a) * R();
  const sym = a => (R() - .5) * 2 * a;
  const wheels = [0, 1, 2, 3].map(() => ({prev: new THREE.Vector3(), has: false, acc: new Float32Array(K.N), slip: 0}));
  const acc = new Float32Array(K.N);
  const near = {}, road = {};
  const fwd = new THREE.Vector3(), left = new THREE.Vector3(), up = new THREE.Vector3();
  const wf = new THREE.Vector3(), wl = new THREE.Vector3(), vc = new THREE.Vector3(), arm = new THREE.Vector3();
  const cur = new THREE.Vector3(), seg = new THREE.Vector3(), mp = new THREE.Vector3(), mn = new THREE.Vector3();
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const info = {dustNear: 0, wet: 0, snow: 0};
  let qk = 1, override = null;

  // ---- road surface for marks / spawns (falls back to the terrain height field)
  let hintS = 0;
  function surfaceY(x, z, yHint) {
    const n = world.nearest(x, z, near, hintS);
    if (n && n.dist < n.hw + 1.45 && Math.abs(yHint - n.y) < 3.5) return world.roadY(n) + world.deckY(n) + .014;
    const h = world.heightAt(x, z);
    return Math.abs(h - yHint) < .6 ? h + .035 : yHint + .02;
  }
  marks.surfaceY = surfaceY;

  function take(a, i, rate, dt) {
    a[i] += rate * dt * qk;
    let n = a[i] | 0;
    a[i] -= n;
    return n > 24 ? 24 : n;
  }
  // stratified position along the path the contact patch travelled this frame (k of m); returns the age offset,
  // so a fast car leaves an unbroken trail instead of one clump per frame
  function along(dt, k, m) {
    const f = (k + R()) / m;
    mp.copy(cur).addScaledVector(seg, -(1 - f));
    return (1 - f) * dt;
  }

  function puff(type, x, y, z, vx, vy, vz, life, s0, s1, op, col, gy, n, back) {
    puffs.spawn(type, x, y, z, vx, vy, vz, life, s0, s1, op, col, gy, n.x, n.z, R(), back);
  }
  function bit(type, x, y, z, vx, vy, vz, life, size, stretch, col, alpha, gy, n, back) {
    bits.spawn(type, x, y, z, vx, vy, vz, life, size, stretch, col, alpha, gy, n.x, n.z, back);
  }
  function spark(x, y, z, vx, vy, vz, life, size, gy, n, back = 0) {
    sparks.spawn(BIT.SPARK, x, y, z, vx, vy, vz, life, size, .022, COL.spark, 1, gy, n.x, n.z, back);
  }

  function wheel(i, car, dt) {
    const w = car.wheels[i], st = wheels[i], spec = car.spec;
    const o = override;
    const contact = o?.contact ?? w.contact;
    if (!contact) { st.has = false; marks.break(i); st.slip = 0; return; }
    cur.copy(w.contactPos);
    if (!st.has || st.prev.distanceToSquared(cur) > 16) { st.prev.copy(cur); st.has = true; marks.break(i); return; }
    seg.subVectors(cur, st.prev); st.prev.copy(cur);
    if (dt <= 0) return;

    const rear = i >= 2, radius = spec.wheelR, width = spec.tireW;
    const steer = w.steer || 0, cs = Math.cos(steer), sn = Math.sin(steer);
    wf.copy(fwd).multiplyScalar(cs).addScaledVector(left, sn);
    wl.copy(left).multiplyScalar(cs).addScaledVector(fwd, -sn);
    arm.subVectors(w.pos, car.pos);
    vc.copy(car.angVel).cross(arm).add(car.vel);
    if (o?.speed !== undefined) vc.copy(fwd).multiplyScalar(o.speed);
    const v = Math.hypot(vc.x, vc.z);
    const vLong = vc.dot(wf), vLat = vc.dot(wl);
    const sr = o?.slipRatio ?? w.slipRatio ?? 0, sa = o?.slipAngle ?? w.slipAngle ?? 0;
    const spin = (o?.angVel ?? w.angVel) * radius - vLong;
    const slipLong = Math.abs(spin) > Math.abs(sr) * v ? spin : Math.sign(sr || spin || 1) * Math.min(Math.abs(sr), 3) * v;
    const slipLat = Math.max(Math.min(Math.abs(vLat), v), v * Math.abs(Math.sin(sa))) ;
    let slip = o || w.slipSpeed === undefined ? Math.hypot(slipLong, slipLat) : w.slipSpeed;
    if (v < 1 && Math.abs(spin) < 1) slip = 0;
    st.slip += (slip - st.slip) * Math.min(1, dt * 18);
    slip = st.slip;

    const load = clamp((o?.load ?? w.load) / (spec.mass * 9.81 / 4), 0, 2.2);
    const lf = Math.min(1.5, .25 + .75 * load);
    const surf = o?.surf ?? w.surf;
    const tun = car.tunnel || surf === SURF.CONCRETE;
    const wet = tun ? Math.min(env.wetness, .08) : clamp(env.wetness, 0, 1);
    let snow = o?.snow ?? Math.max(w.snow || 0, tun ? 0 : env.snowCover);
    snow = clamp(snow, 0, 1);
    const water = o?.water ?? w.water ?? 0;
    const puddle = clamp(water, 0, 1); // 0..1, the vehicle's puddle depth under this tyre
    const dry = clamp(1 - wet * 1.3, 0, 1) ** 2 * (1 - smoothstep(.05, .45, snow)) * (1 - puddle);
    const gravel = surf === SURF.GRAVEL || surf === SURF.SHOULDER;
    const hard = surf === SURF.ASPHALT || surf === SURF.CONCRETE;
    const snowy = snow > .12;
    const n = w.contactNormal, gy = cur.y;
    const outward = i % 2 ? -1 : 1; // left wheels throw to +left
    const throwBack = Math.max(0, slipLong);
    const A = st.acc;
    let k, back, m;
    const bx = -wf.x, bz = -wf.z;

    info.wet = Math.max(info.wet, wet); info.snow = Math.max(info.snow, snow);

    // ------------------------------------------------ dry dust
    let dustRate = 0, dustCol = COL.gravelDust, dustOp = .42;
    if (dry > .01 && !snowy) {
      if (gravel) {
        dustRate = (smoothstep(1.5, 16, v) * 44 + Math.min(slip, 18) * 3.4) * (rear ? 1 : .45) * lf * (surf === SURF.SHOULDER ? 1.15 : 1);
        dustCol = surf === SURF.SHOULDER ? COL.shoulderDust : COL.gravelDust;
      } else if (surf === SURF.GRASS) {
        dustRate = (smoothstep(5, 22, v) * 12 + Math.min(slip, 15) * 2) * (rear ? 1 : .5) * lf;
        dustCol = COL.soilDust; dustOp = .17;
      } else if (surf === SURF.ROCK) { dustRate = smoothstep(6, 25, v) * 8 * lf; dustCol = COL.roadDust; dustOp = .15; }
      else if (hard && !tun) { dustRate = smoothstep(22, 45, v) * (rear ? 5 : 0); dustCol = COL.roadDust; dustOp = .05; }
      dustRate *= .25 + .75 * dry;
    }
    m = take(A, K.DUST, dustRate, dt);
    for (k = 0; k < m; k++) {
      back = along(dt, k, m);
      const big = .6 + .4 * dry, t = R(), sp = .55 + .45 * smoothstep(4, 26, v);
      const vx = vc.x * .16 + bx * throwBack * .25 + wl.x * (vLat * .14 + sym(1.6)), vz = vc.z * .16 + bz * throwBack * .25 + wl.z * (vLat * .14 + sym(1.6));
      puff(PUFF.DUST, mp.x + bx * .35 + sym(.3), mp.y + .25 + t * .25, mp.z + bz * .35 + sym(.3),
        vx, rr(.1, 1.0) + t * t * t * (1.4 + v * .06), vz,
        rr(4.5, 8.5) * big, rr(.8, 1.25), rr(4.2, 7.8) * big * sp, dustOp * dry ** .5 * rr(.7, 1.15), dustCol, gy, n, back);
      info.dustNear += dustOp * .02;
    }
    // billowing core of the plume between and behind the rear wheels
    if (rear && gravel && dry > .05 && !snowy) {
      m = take(A, K.WAKE, smoothstep(7, 28, v) * 13 * dry, dt);
      for (k = 0; k < m; k++) {
        back = along(dt, k, m);
        puff(PUFF.DUST, mp.x - fwd.x * rr(.8, 2) - left.x * outward * rr(.2, .9), mp.y + rr(.4, 1.1), mp.z - fwd.z * rr(.8, 2) - left.z * outward * rr(.2, .9),
          vc.x * .2 + sym(2), rr(.6, 2.6), vc.z * .2 + sym(2), rr(6, 9.5) * dry, 1.6, rr(6, 9.5), .32 * dry ** .5, dustCol, gy, n, back);
      }
    }

    // ------------------------------------------------ tyre smoke (dry asphalt / concrete, real slip only)
    if (hard && wet < .3 && !snowy) {
      const excess = slip - 3.4;
      const rate = excess > 0 ? Math.min(excess, 14) * 7.5 * lf * (1 - wet * 3) : 0;
      m = take(A, K.SMOKE, rate, dt);
      for (k = 0; k < m; k++) {
        back = along(dt, k, m);
        const dense = smoothstep(3.4, 12, slip);
        puff(PUFF.SMOKE, mp.x + bx * .15 + sym(width * .6), mp.y + .14, mp.z + bz * .15 + sym(width * .6),
          vc.x * .22 + bx * throwBack * .12 + sym(.9), rr(.35, 1.2), vc.z * .22 + bz * throwBack * .12 + sym(.9),
          rr(1.4, 2.6) + dense * 1.5, .4, rr(2, 3.4) + dense * 1.2, (.13 + .3 * dense) * rr(.8, 1.1), COL.smoke, gy, n, back);
      }
    }

    // ------------------------------------------------ stones, mud, grass
    if (gravel && snow < .5 && water <= 0) {
      const rate = (slip > 1 ? Math.min(slip, 15) * 5 : 0) + smoothstep(8, 30, v) * 9;
      m = take(A, K.STONE, rate * lf * (rear ? 1 : .45) * (1 - snow), dt);
      for (k = 0; k < m; k++) {
        back = along(dt, k, m);
        const s = throwBack * .42 + rr(.5, 3.5);
        bit(BIT.STONE, mp.x + bx * .25, mp.y + .08, mp.z + bz * .25,
          vc.x * .45 + bx * s + sym(1.8) + wl.x * vLat * .2, rr(.6, 3.2) + Math.min(v, 30) * .05, vc.z * .45 + bz * s + sym(1.8) + wl.z * vLat * .2,
          rr(.55, 1.2), rr(.012, .036), .009, COL.stone, 1, gy, n, back);
      }
    }
    if ((gravel || surf === SURF.GRASS) && wet > .3 && snow < .4) {
      const mud = smoothstep(.3, .85, wet);
      m = take(A, K.MUD, mud * (Math.min(slip, 14) * 6 + smoothstep(4, 28, v) * 22) * lf * (rear ? 1 : .5), dt);
      for (k = 0; k < m; k++) {
        back = along(dt, k, m);
        const s = throwBack * .4 + rr(.5, 2.5);
        bit(BIT.MUD, mp.x + bx * .28 + sym(.1), mp.y + .18, mp.z + bz * .28 + sym(.1),
          vc.x * .5 + bx * s + wl.x * outward * rr(-.5, 2.2), rr(.8, 3.8) + v * .05, vc.z * .5 + bz * s + wl.z * outward * rr(-.5, 2.2),
          rr(.6, 1.3), rr(.02, .06), .012, COL.mud, rr(.8, 1), gy, n, back);
      }
    }
    if (surf === SURF.GRASS && !snowy) {
      m = take(A, K.GRASS, (Math.min(slip, 15) * 4 + smoothstep(5, 25, v) * 8) * (rear ? 1 : .6), dt);
      for (k = 0; k < m; k++) {
        back = along(dt, k, m);
        bit(BIT.GRASS, mp.x + sym(.2), mp.y + .1, mp.z + sym(.2), vc.x * .35 + sym(2), rr(1, 3.5), vc.z * .35 + sym(2),
          rr(.6, 1.4), rr(.012, .024), .012, COL.grass, 1, gy, n, back);
      }
    }

    // ------------------------------------------------ water: spray, water curtains, fine droplets & airy mist
    if (!snowy && (wet > .15 || puddle > .05) && !gravel) {
      const film = smoothstep(.15, .9, wet);
      const sp = smoothstep(4, 34, v);
      // fine sparkling water droplets arcing off the tyres in a tight rooster-tail fan
      m = take(A, K.DROP, (film * 540 + puddle * 320) * sp * (rear ? 1.1 : .65) * lf, dt);
      for (k = 0; k < m; k++) {
        back = along(dt, k, m);
        const f = rr(.35, .66), fan = outward * (rr(.08, .95) + R() * v * .055);
        bit(BIT.DROP, mp.x + bx * rr(.20, .44) + wl.x * sym(width * .48), mp.y + .07 + R() * .13, mp.z + bz * rr(.20, .44) + wl.z * sym(width * .48),
          vc.x * f + wl.x * (sym(.55) + fan), v * rr(.05, .17) + rr(.25, 1.35), vc.z * f + wl.z * (sym(.55) + fan),
          rr(.24, .65), rr(.0032, .0088), .010, COL.water, rr(.30, .55), gy, n, back);
      }
      // directional water sheets / rooster-tail fans on wet asphalt at speed (stronger in puddles)
      const sheetK = Math.max(film * smoothstep(6, 24, v) * .85, puddle * smoothstep(2.5, 20, v));
      if (sheetK > .04) {
        m = take(A, K.SHEET, sheetK * (rear ? 175 : 105), dt);
        for (k = 0; k < m; k++) {
          back = along(dt, k, m);
          const side = R() < (i < 2 ? .85 : .68) ? outward : -outward;
          const lat = v * rr(.06, .20) + rr(.2, 1.1), f = rr(.40, .66), upv = v * rr(.07, .21) + rr(.45, 1.55);
          puff(PUFF.SHEET, mp.x + bx * .24 + wl.x * side * width * .48, mp.y + .08, mp.z + bz * .24 + wl.z * side * width * .48,
            vc.x * f + wl.x * side * lat, upv, vc.z * f + wl.z * side * lat,
            rr(.30, .66), .16, rr(.65, 1.40) * (.5 + .5 * sp), (.36 + .28 * puddle) * sheetK * rr(.75, 1.15), COL.water, gy, n, back);
          if (puddle > .1) {
            for (let j = 0; j < 4; j++) {
              const l2 = lat * rr(.65, 1.45);
              bit(BIT.DROP, mp.x + wl.x * side * width * .55, mp.y + .12, mp.z + wl.z * side * width * .55,
                vc.x * f + wl.x * side * l2 + sym(.9), upv * rr(.7, 1.5), vc.z * f + wl.z * side * l2 + sym(.9),
                rr(.3, .75), rr(.004, .0105), .011, COL.water, rr(.34, .60), gy, n, back);
            }
          }
        }
      }
      // fine translucent spray mist (subtle airy wake, never opaque grey smoke balls)
      m = take(A, K.MIST, Math.max(film, puddle) * smoothstep(6, 32, v) * (rear ? 32 : 16), dt);
      for (k = 0; k < m; k++) {
        back = along(dt, k, m);
        const out = outward * rr(.22, 1.35) * (rear ? .75 : 1.15);
        puff(PUFF.MIST, mp.x + bx * .42 + sym(.16), mp.y + .20, mp.z + bz * .42 + sym(.16),
          vc.x * rr(.32, .54) + wl.x * out + sym(.55), rr(.28, .95) + v * .024, vc.z * rr(.32, .54) + wl.z * out + sym(.55),
          rr(.48, .85) + v * .014, .24, (1.15 + v * .045) * rr(.75, 1.15) * (rear ? 1 : .75), (.085 + .115 * smoothstep(8, 32, v)) * film * rr(.75, 1.15), COL.water, gy, n, back);
      }
    }

    // ------------------------------------------------ snow powder and chunks
    if (snowy) {
      const sp = smoothstep(1.5, 28, v);
      m = take(A, K.POWDER, snow * (sp * 30 + Math.min(slip, 14) * 3) * (rear ? 1 : .55) * lf, dt);
      for (k = 0; k < m; k++) {
        back = along(dt, k, m);
        const t = R();
        puff(PUFF.POWDER, mp.x + bx * .3 + sym(.18), mp.y + .15, mp.z + bz * .3 + sym(.18),
          vc.x * rr(.22, .45) + bx * throwBack * .2 + wl.x * (sym(1.4) + outward * t), rr(.6, 2.2) + v * .05 * t, vc.z * rr(.22, .45) + bz * throwBack * .2 + wl.z * (sym(1.4) + outward * t),
          rr(1.3, 3.2), .3, rr(1.6, 4.2) * (.6 + .4 * sp), (.22 + .2 * snow) * rr(.7, 1.1), COL.snow, gy, n, back);
      }
      m = take(A, K.CHUNK, snow * (Math.min(slip, 14) * 5 + sp * 26) * (rear ? 1 : .5), dt);
      for (k = 0; k < m; k++) {
        back = along(dt, k, m);
        const s = throwBack * .35 + rr(.3, 2.5);
        bit(BIT.SNOW, mp.x + bx * .28, mp.y + .15, mp.z + bz * .28,
          vc.x * .5 + bx * s + sym(1.8), rr(.8, 3.6) + v * .06, vc.z * .5 + bz * s + sym(1.8),
          rr(.5, 1.2), rr(.012, .042), .011, COL.snow, rr(.6, .95), gy, n, back);
      }
    }

    // ------------------------------------------------ hot brakes smoke
    if (w.brakeTemp > 560 && v > 2) {
      m = take(A, K.BRAKE, (w.brakeTemp - 560) / 25, dt);
      for (k = 0; k < m; k++) {
        back = along(dt, k, m);
        puff(PUFF.EXHAUST, w.pos.x + wl.x * outward * .15, w.pos.y + .1, w.pos.z + wl.z * outward * .15, vc.x * .5, rr(.5, 1.2), vc.z * .5,
          rr(.6, 1.3), .15, rr(.7, 1.3), .13, COL.vapour, gy - 1, n, back);
      }
    }

    // ------------------------------------------------ tyre marks
    let strength = 0, type = MARK.RUBBER, mw = width;
    const rolling = smoothstep(.4, 3, v + Math.abs(spin));
    if (snowy) { type = MARK.SNOW; strength = rolling * (.55 + .45 * smoothstep(.1, .5, snow)); mw = width + .05; }
    else if (hard) {
      if (wet > .35) { type = MARK.WET; strength = smoothstep(1, 6, v) * .8 + smoothstep(3, 9, slip) * .2; }
      else {
        const lock = smoothstep(.3, .75, -sr) * smoothstep(2, 8, v);
        strength = Math.max(smoothstep(2.6, 8.5, slip), lock) * Math.min(1, .35 + .65 * load) * (1 - wet * 2);
        strength = Math.min(1, strength);
      }
    } else if (gravel) {
      type = wet > .6 ? MARK.DIRT : MARK.GRAVEL;
      strength = rolling * clamp(.42 + .2 * load + .45 * smoothstep(1, 9, slip), 0, 1); mw = width + .07;
    } else if (surf === SURF.ROCK) { type = MARK.RUBBER; strength = smoothstep(3, 10, slip) * .4; }
    else { type = MARK.DIRT; strength = rolling * clamp(.34 + .15 * load + .5 * smoothstep(1, 8, slip), 0, .95); mw = width + .03; }
    // a sliding tyre sweeps a wider track
    if (v > 2) mw = mw * (1 - .0) + clamp(slipLat / v, 0, 1) * .14;
    mn.copy(n);
    tmp.copy(cur).addScaledVector(seg, -.0);
    marks.feed(i, tmp, mn, strength, type, mw);
  }

  // --------------------------------------------------------------- events
  const nrm = new THREE.Vector3(0, 1, 0);
  function groundUnder(p) {
    const n = world.nearest(p.x, p.z, road, hintS);
    if (n && n.dist < n.hw + 2 && Math.abs(p.y - n.y) < 6) return world.roadY(n) + world.deckY(n);
    const h = world.heightAt(p.x, p.z);
    return Math.abs(h - p.y) < 3 ? h : p.y - .6;
  }

  function sparkBurst(p, n, baseV, count, spread, gy) {
    const m = Math.min(90, Math.round(count * qk));
    for (let i = 0; i < m; i++) {
      const s = rr(.35, .95);
      spark(p.x + sym(.08), p.y + sym(.08), p.z + sym(.08),
        baseV.x * s + n.x * rr(1, 5) + sym(spread), baseV.y * s + n.y * rr(1, 5) + rr(0, spread), baseV.z * s + n.z * rr(1, 5) + sym(spread),
        rr(.2, .75), rr(.008, .018), gy, UP, R() * .02);
    }
  }
  function chips(p, n, baseV, count, col, size, gy) {
    const m = Math.min(60, Math.round(count * qk));
    for (let i = 0; i < m; i++) bit(BIT.CHIP, p.x + sym(.2), p.y + sym(.2), p.z + sym(.2),
      baseV.x * rr(.2, .7) + n.x * rr(0, 3) + sym(3), rr(1, 5), baseV.z * rr(.2, .7) + n.z * rr(0, 3) + sym(3),
      rr(.6, 1.5), size * rr(.5, 1.5), .012, col, 1, gy, UP, 0);
  }
  function burst(p, baseV, count, col, s1, op, gy, type = PUFF.BURST) {
    const m = Math.min(40, Math.round(count * qk));
    for (let i = 0; i < m; i++) puff(type, p.x + sym(.3), p.y + rr(-.1, .3), p.z + sym(.3),
      baseV.x * rr(.1, .45) + sym(2.5), rr(.3, 2.5), baseV.z * rr(.1, .45) + sym(2.5),
      rr(.9, 2.4), .3, s1 * rr(.6, 1.3), op * rr(.6, 1.1), col, gy, UP, R() * .03);
  }

  function dustColourAt(p) {
    const n = world.nearest(p.x, p.z, road, hintS);
    const surf = n && n.dist < n.hw + 1.3 ? world.roadSurface(n.s) : SURF.GRASS;
    return surf === SURF.GRAVEL || surf === SURF.SHOULDER ? COL.gravelDust : surf === SURF.GRASS ? COL.soilDust : COL.roadDust;
  }

  let scrapeAcc = 0;
  const events = {
    scrape(e, car) {
      const speed = e.speed || 0; if (speed < 1.5) return;
      const gy = groundUnder(e.pos), type = e.type || 'rail';
      const n = e.normal || UP;
      const metal = !/grass|soil|snow|water|gravel|dirt/.test(type);
      if (metal) sparkBurst(e.pos, n, car.vel, Math.min(speed, 30) * .28 + 1, 1.8, gy);
      scrapeAcc += Math.min(speed, 30) * .02;
      if (scrapeAcc > 1) {
        scrapeAcc -= 1;
        const snowy = env.snowCover > .3;
        if (!/rail/.test(type)) burst(e.pos, car.vel, 1, snowy ? COL.snow : dustColourAt(e.pos), 2, .26, gy);
        if (/rock|block|wall|concrete/.test(type)) chips(e.pos, n, car.vel, 2, COL.stone, .025, gy);
      }
    },
    impact(e, car) {
      const speed = e.speed || 0; if (speed < 1) return;
      const k = Math.min(speed, 30), p = e.pos, n = e.normal || UP, type = e.type || '', gy = groundUnder(p);
      const snowy = env.snowCover > .3;
      const soft = /grass|soil|snow|ground|terrain|tree|spruce|shrub|animal|sheep|cow/.test(type);
      if (!soft) sparkBurst(p, n, car.vel, k * 2.2, 3.5, gy);
      burst(p, car.vel, 3 + k * .5, snowy ? COL.snow : /rail|sign|car/.test(type) ? COL.roadDust : dustColourAt(p), 1.5 + k * .12, .35, gy);
      chips(p, n, car.vel, k * .9, /tree|spruce|post|fence|wood/.test(type) ? COL.wood : snowy ? COL.snow : /block|wall/.test(type) ? COL.white : COL.chip, .035, gy);
      if (k > 9 && /rail|block|wall|rock|sign|car/.test(type)) {
        const m = Math.round(k * 1.2 * qk);
        for (let i = 0; i < m; i++) bit(BIT.GLASS, p.x + sym(.2), p.y + sym(.2), p.z + sym(.2), car.vel.x * rr(.3, .8) + sym(3), rr(1, 4), car.vel.z * rr(.3, .8) + sym(3), rr(.6, 1.4), rr(.006, .016), .012, COL.glass, .9, gy, UP, 0);
      }
    },
    land(e, car) {
      const k = Math.min(e.speed || 0, 12); if (k < 1.2) return;
      for (let i = 0; i < 4; i++) {
        const w = car.wheels[i], p = w.contactPos, gy = p.y;
        const snowy = (w.snow || env.snowCover) > .25, wet = env.wetness > .5 && !car.tunnel;
        const gravel = w.surf === SURF.GRAVEL || w.surf === SURF.SHOULDER || w.surf === SURF.GRASS;
        if (snowy) burst(p, car.vel, k * .9, COL.snow, 2.6, .4, gy, PUFF.POWDER);
        else if (wet) burst(p, car.vel, k * .8, COL.mist, 2.4, .3, gy, PUFF.MIST);
        else if (gravel) { burst(p, car.vel, k * .9, w.surf === SURF.GRASS ? COL.soilDust : COL.gravelDust, 3.4, .45, gy); chips(p, UP, car.vel, k, COL.stone, .022, gy); }
        else { burst(p, car.vel, k * .25, COL.roadDust, 1.6, .2, gy); if (k > 4) sparkBurst(tmp2.copy(p).addScaledVector(up, .06), UP, car.vel, k * 2, 1.2, gy); }
      }
    },
    splash(e, car) {
      const p = e.pos, speed = e.speed ?? car.speed, depth = e.depth ?? .08, gy = groundUnder(p);
      const k = clamp(speed / 25, .1, 1.4) * clamp(depth * 12, .4, 1.6);
      const m = Math.round(26 * k * qk);
      for (let i = 0; i < m; i++) {
        const a = R() * Math.PI * 2, r = rr(1, 5) * k;
        puff(PUFF.SHEET, p.x + sym(.4), p.y + .1, p.z + sym(.4), car.vel.x * rr(.2, .65) + Math.cos(a) * r, rr(1.5, 6) * k, car.vel.z * rr(.2, .65) + Math.sin(a) * r,
          rr(.5, 1.1), .25, rr(1, 2.6) * k, .42, COL.water, gy, UP, 0);
        for (let j = 0; j < 4; j++) bit(BIT.DROP, p.x + sym(.6), p.y + .1, p.z + sym(.6), car.vel.x * rr(.2, .8) + Math.cos(a) * r * 1.4 + sym(2), rr(2, 8) * k, car.vel.z * rr(.2, .8) + Math.sin(a) * r * 1.4 + sym(2),
          rr(.5, 1.4), rr(.015, .045), .018, COL.water, .65, gy, UP, 0);
      }
      burst(p, car.vel, 8 * k, COL.mist, 4, .22, gy, PUFF.MIST);
    },
    prop(e) {
      const p = e.pos, v = e.vel || nrm.set(0, 0, 0), gy = groundUnder(p), t = String(e.type || '');
      const col = /cone|marker/.test(t) ? COL.orange : /tape|banner|flag/.test(t) ? COL.red : /wood|post|fence|crate|barrel|bale|hay|tree|shrub/.test(t) ? COL.wood : /sheep|cow|horse/.test(t) ? COL.white : COL.chip;
      chips(p, UP, v, 14, col, .04, gy);
      if (/tape|banner|cone|sign/.test(t)) chips(p, UP, v, 6, COL.white, .035, gy);
      burst(p, v, 4, env.snowCover > .3 ? COL.snow : dustColourAt(p), 2, .28, gy);
    },
  };

  return {
    wheels, info, events,
    surfaceY, groundUnder,
    set quality(v) { qk = v; },
    set override(v) { override = v; },
    get override() { return override; },
    reset() { for (const w of wheels) { w.has = false; w.slip = 0; w.acc.fill(0); } marks.breakAll(); acc.fill(0); },
    update(dt, car) {
      hintS = car.s;
      info.dustNear = Math.max(0, info.dustNear - info.dustNear * dt * .7);
      info.wet = 0; info.snow = 0;
      fwd.set(0, 0, 1).applyQuaternion(car.quat); left.set(1, 0, 0).applyQuaternion(car.quat); up.set(0, 1, 0).applyQuaternion(car.quat);
      for (let i = 0; i < 4; i++) wheel(i, car, dt);
    },
    // one-off bursts used by the debug set
    sparkBurst, chips, burst, puff, bit, rr, sym, R,
  };
}
