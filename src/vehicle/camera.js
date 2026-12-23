// Driving cameras: chase, far chase, bonnet, cockpit, bumper, wheel. Works from the interpolated car pose only.
import { Vector3, Quaternion, Euler, Matrix4 } from 'three';
export const MODES = ['chase', 'chaseFar', 'cockpit', 'bonnet', 'bumper', 'wheel', 'tv'];
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const wrap = a => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
const n1 = t => Math.sin(t * 1.0) * 0.5 + Math.sin(t * 2.17 + 1.3) * 0.3 + Math.sin(t * 4.31 + 4.1) * 0.2;
const ARM = { chase: { dist: 5.35, h: 1.72, look: 0.92, fov: 52, gain: 15 }, chaseFar: { dist: 7.6, h: 2.45, look: 1.0, fov: 50, gain: 14 } };

export function createCameras(ctx, input) {
  const S = { yaw: 0, pitch: 0, dist: 5.4, y: 0, fov: 55, snap: true, t: 0, bump: 0, bumpV: 0, kick: 0, head: new Vector3(), headV: new Vector3(), qs: new Quaternion(), roll: 0, clear: 0 };
  const f = new Vector3(), P = new Vector3(), T = new Vector3(), off = new Vector3(), up = new Vector3(0, 1, 0), left = new Vector3(), cu = new Vector3();
  const q = new Quaternion(), qi = new Quaternion(), e = new Euler(0, 0, 0, 'YXZ'), m = new Matrix4(), n = {}, g = {};
  const FLIP = new Quaternion().setFromAxisAngle(up, Math.PI); // camera looks down −Z, the car faces +Z
  const C = { mode: 'chase', snap() { S.snap = true; } };

  ctx.bus.on('impact', o => { S.kick = Math.min(1, S.kick + o.speed * 0.05); });
  ctx.bus.on('land', o => { S.bumpV -= Math.min(2.2, o.speed * 0.32); });

  C.set = mode => { if (!MODES.includes(mode)) return; C.mode = mode; S.snap = true; ctx.bus.emit('camera', { mode }); };
  C.next = () => C.set(MODES[(MODES.indexOf(C.mode) + 1) % MODES.length]);

  /** ground under a camera: the finished road near the portals, where the mountain height field covers the bore */
  const go = {}, PORT = 22;
  function groundY(x, z, car) {
    const h = ctx.world.heightAt(x, z), Tn = ctx.world.track.tunnel;
    if (Math.abs(car.s - Tn[0]) > 60 && Math.abs(car.s - Tn[1]) > 60) return h;
    const o = ctx.world.nearest(x, z, go, car.s);
    if (o && Math.abs(o.d) < o.hw + 2.2 && o.s > Tn[0] - PORT && o.s < Tn[1] + PORT) return Math.min(h, ctx.world.roadY(o));
    return h;
  }

  /** keep a chase camera out of the hillside and inside the tunnel bore */
  function clearance(p, car) {
    const o = ctx.world.nearest(p.x, p.z, n, car.s);
    if (car.tunnel || (o && o.tunnel && p.y < o.y + 7)) {
      if (!o) return;
      const lim = o.hw - 0.35, over = Math.abs(o.d) - lim;
      if (over > 0) { const k = -Math.sign(o.d) * over; ctx.world.sample(o.s, g); p.x += g.nx * k; p.z += g.nz * k; }
      const arch = 5.4 - 1.5 * clamp(Math.abs(o.d) / o.hw, 0, 1) ** 2;
      p.y = clamp(p.y, o.y + 0.45, o.y + arch - 0.5);
      return;
    }
    let need = groundY(p.x, p.z, car) + 0.55;
    for (let i = 1; i < 4; i++) { const u = i / 4, x = T.x + (p.x - T.x) * u, z = T.z + (p.z - T.z) * u, hy = groundY(x, z, car) + 0.25, at = T.y + (p.y - T.y) * u; if (hy > at) need = Math.max(need, p.y + (hy - at) / u); }
    const lift = Math.min(6, Math.max(0, need - p.y));
    S.clear = lift > S.clear ? Math.min(lift, Math.max(S.clear + C.dt * 9, S.first ? lift : 0, groundY(p.x, p.z, car) + 0.3 - p.y)) : S.clear + (lift - S.clear) * Math.min(1, C.dt * 3);
    p.y += S.clear;
  }

  C.update = (dt, car, sim) => {
    const cam = ctx.camera, set = ctx.game.settings || {}, shakeGain = set.shake ?? set.cameraShake ?? 1;
    C.dt = dt; S.t += dt;
    const v = car.speed, snap = S.snap; S.snap = false; S.first = snap;
    if (C.mode === 'tv') { tv(dt, car, snap); return; }
    f.set(0, 0, 1).applyQuaternion(car.quat); cu.set(0, 1, 0).applyQuaternion(car.quat);
    const yawC = Math.atan2(f.x, f.z), pitchC = Math.asin(clamp(f.y, -1, 1));
    // road texture felt by the camera: loose, broken ground shakes, tarmac hums
    let rough = 0;
    for (const w of car.wheels) if (w.contact) rough += ({ 1: 1, 2: 1.25, 3: 1.35, 4: 1.5, 5: 0.5 }[w.surf] || 0.16) * 0.25;
    S.kick *= Math.exp(-dt * 6);
    const amp = (rough * sstep(3, 38, v) * 0.55 + sstep(35, 62, v) * 0.18 + S.kick * 1.6) * shakeGain, T1 = S.t * 38;
    S.bumpV += (-S.bump * 160 - S.bumpV * 15) * Math.min(dt, 0.02); S.bump += S.bumpV * dt;
    const look = input.look, arm = ARM[C.mode];

    if (arm) {
      const back = look.back;
      const vh = Math.hypot(car.vel.x, car.vel.z), yawV = vh > 1 ? Math.atan2(car.vel.x, car.vel.z) : yawC;
      // in a slide the camera hangs between nose and travel direction, so the car visibly rotates in frame
      const mix = sstep(4, 14, vh) * (car.fwd > 0 ? 0.62 + 0.18 * (sim.controls?.slide || 0) : 0), want = yawC + clamp(sim.yawRate * 0.11, -0.10, 0.10) * mix /* a glance into the bend */ + clamp(wrap(yawV - yawC), -1.1, 1.1) * mix;
      if (snap) { S.yaw = want; S.pitch = pitchC; S.dist = arm.dist; S.clear = 0; S.roll = 0; }
      S.yaw += wrap(want - S.yaw) * (1 - Math.exp(-dt * (4.2 + v * 0.11)));
      S.pitch += (clamp(pitchC, -0.35, 0.35) - S.pitch) * (1 - Math.exp(-dt * 3.2));
      const along = car.accel.x * f.x + car.accel.y * f.y + car.accel.z * f.z;
      S.dist += (arm.dist + clamp(along, -11, 8) * 0.055 + sstep(10, 60, v) * 0.35 - S.dist) * (1 - Math.exp(-dt * 4.5));
      const yaw = S.yaw + (back ? Math.PI : 0) + look.yaw, pit = clamp(S.pitch * 0.85 - look.pitch, -1.2, 0.5);
      const cx = Math.sin(yaw), cz = Math.cos(yaw), cg = car.spec.cgH;
      T.copy(car.pos); T.y += arm.look - cg + S.bump * 0.10;
      P.set(T.x - cx * Math.cos(pit) * S.dist, T.y - Math.sin(pit) * S.dist + (arm.h - arm.look), T.z - cz * Math.cos(pit) * S.dist);
      clearance(P, car);
      cam.position.copy(P);
      T.x += cx * 1.6; T.z += cz * 1.6; T.y += Math.sin(pit) * 1.6;
      m.lookAt(P, T, up); cam.quaternion.setFromRotationMatrix(m);
      S.roll += (clamp(-(car.gForce?.x || 0), -1.4, 1.4) * 0.012 - S.roll) * (1 - Math.exp(-dt * 4));
      e.set(n1(T1) * amp * 0.0042, n1(T1 * 0.83 + 9) * amp * 0.0034, S.roll + n1(T1 * 0.71 + 5) * amp * 0.004); cam.quaternion.multiply(q.setFromEuler(e));
      cam.position.y += n1(T1 * 1.1 + 2) * amp * 0.012;
      fov(arm.fov + sstep(5, 58, v) * arm.gain + (sim.nos || 0) * 9, dt, snap);
      return;
    }

    const A = ctx.visual?.anchors || {}, a = C.mode === 'cockpit' ? A.driver : C.mode === 'bonnet' ? A.hood : C.mode === 'wheel' ? A.wheelcam : null;
    if (a) off.copy(a); else off.set(0, 0.52 - car.spec.cgH, car.spec.L * 0.5 + 0.02);
    const cockpit = C.mode === 'cockpit';
    // the driver's head lags the car: a damped mass on a neck, driven by body-frame acceleration
    const G = car.gForce || S.head;
    if (snap) { S.head.set(0, 0, 0); S.headV.set(0, 0, 0); S.qs.copy(car.quat); }
    const h = Math.min(dt, 0.033), k = cockpit ? 1 : 0.25;
    for (const [ax, gain, lim] of [['x', 0.026, 0.05], ['y', 0.012, 0.03], ['z', 0.034, 0.06]]) {
      const gg = ax === 'y' ? G.y - 1 : G[ax];
      S.headV[ax] += ((clamp(-gg * gain, -lim, lim) * k - S.head[ax]) * 190 - S.headV[ax] * 20) * h; S.head[ax] += S.headV[ax] * h;
    }
    off.add(S.head); off.y += S.bump * 0.05;
    P.copy(off).applyQuaternion(car.quat).add(car.pos);
    P.y += n1(T1 * 1.1 + 2) * amp * (cockpit ? 0.004 : 0.006);
    cam.position.copy(P);
    // eyes keep the horizon steadier than the body
    S.qs.slerp(car.quat, 1 - Math.exp(-dt * 16)); q.copy(car.quat); if (cockpit) q.slerp(S.qs, 0.55);
    let lead = 0;
    if (cockpit) {
      lead = clamp(car.steer * 0.12 + (car.slipAngle || 0) * 0.45, -0.32, 0.32);
      // a driver looks where the car should be in a good second: bearing of that point of the road, seen from the car
      if (Math.abs(car.d ?? 9) < 8 && car.fwd !== undefined) { const L = ctx.world.track.length, o = ctx.world.sample(clamp(car.s + Math.sign(car.fwd || 1) * (9 + v * 1.05), 1, L - 1), S.ap || (S.ap = {})); T.set(o.x, car.pos.y, o.z).sub(car.pos).applyQuaternion(qi.copy(car.quat).invert()); if (T.z > 1) lead = clamp(lead * 0.45 + Math.atan2(T.x, T.z) * 0.42, -0.42, 0.42); }
      lead *= sstep(2, 10, v);
      // the gear change unloads the car for a moment and the head nods with it
      if (S.gear !== undefined && car.gear !== S.gear && v > 3 && car.gear > 0) S.headV.z += car.gear > S.gear ? 0.34 : -0.21;
      S.gear = car.gear;
    }
    S.lead = snap ? lead : (S.lead || 0) + (lead - (S.lead || 0)) * (1 - Math.exp(-dt * 5));
    const wheelcam = C.mode === 'wheel';
    e.set((cockpit ? -0.058 - S.head.z * 0.55 + S.head.y * 0.5 : wheelcam ? -0.10 : -0.03) - look.pitch + n1(T1) * amp * 0.0028, look.yaw + S.lead + (look.back ? Math.PI : 0) + (wheelcam ? 0.10 : 0) + n1(T1 * 0.83 + 9) * amp * 0.002, n1(T1 * 0.71 + 5) * amp * 0.0026 + (cockpit ? S.head.x * 0.42 : 0));
    if (cockpit) { C.helmet = C.helmet || { x: 0, y: 0 }; C.helmet.x = S.head.x * 0.9 + n1(T1 * 1.3) * amp * 0.0016; C.helmet.y = S.head.y * 1.1 + S.head.z * 0.6 + n1(T1 * 1.6 + 3) * amp * 0.0016; }
    // e is written for a camera that looks along +Z: pitch up is negative about X there, so convert through the flip
    cam.quaternion.copy(q).multiply(FLIP).multiply(qi.setFromEuler(e));
    fov((cockpit ? 60 : wheelcam ? 62 : 66) + sstep(5, 58, v) * (cockpit ? 4 : 11) + (sim.nos || 0) * (cockpit ? 5 : 9), dt, snap);
  };
  // ---- trackside television cameras: a new post every ~110 m, on the outside of bends or above the bank
  const TV = { p: new Vector3(), s: -1e9, t: new Vector3(), side: 1, occ: 0, tun: false }, tg = {};
  function clearLine(a, b) { for (let i = 1; i < 14; i++) { const u = i / 14, y = a.y + (b.y - a.y) * u; if (ctx.world.heightAt(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u) > y - 0.15) return false; } return true; }
  function post(car) {
    const W = ctx.world, dir = car.fwd < -2 ? -1 : 1, Tn = W.track.tunnel; let best = -1e9, bestTun = false;
    for (const ah of (car.tunnel ? [76, 98, 56] : [58, 82, 40])) for (const side of [1, -1]) for (const [out, h] of [[2.2, 1.3], [5, 2.6], [9, 5.5]]) {
      const s = clamp(car.s + dir * ah, 4, W.track.length - 4), o = W.sample(s, tg); let sc = -out * 0.12 + (Math.sign(-o.k) === side ? 1.2 : 0) + (side === -TV.side ? 0.5 : 0) - Math.abs(ah - (car.tunnel ? 76 : 58)) * 0.01;
      if (o.tunnel || car.tunnel) {
        if (out > 3) continue;
        const d = side * (o.hw - 0.45);
        // high gantry mount tucked inside the bore vault arch (archY at |d|<=3.8 is >=5.2 m)
        P.set(o.x + o.nx * d, W.roadY(o, d) + (o.tunnel ? 4.25 : 3.4), o.z + o.nz * d);
        if (!car.tunnel) sc -= 5;
        else if (!o.tunnel && Math.min(Math.abs(s - Tn[0]), Math.abs(s - Tn[1])) > 26) sc -= 3;
      } else { const d = side * (o.hw + 0.8 + out); P.set(o.x + o.nx * d, 0, o.z + o.nz * d); const gy = W.heightAt(P.x, P.z), ry = W.roadY(o, 0); P.y = Math.max(gy + h, ry + 0.9); if (Math.min(Math.abs(s - Tn[0]), Math.abs(s - Tn[1])) < 20) sc -= 2; T.copy(car.pos); T.y += 0.5; if (!clearLine(P, T)) sc -= 4; W.sample(clamp(car.s + dir * ah * 0.45, 2, W.track.length - 2), tg); T.set(tg.x, tg.y + 0.8, tg.z); if (!clearLine(P, T)) sc -= 2; if (P.y > ry + 14) sc -= 1; }
      if (sc > best) { best = sc; TV.p.copy(P); TV.s = s; TV.nextSide = side; bestTun = !!(o.tunnel || car.tunnel); }
    }
    TV.side = TV.nextSide; TV.tun = bestTun; TV.occ = 0; TV.age = 0; TV.dir = dir;
  }
  function tv(dt, car, snap) {
    const cam = ctx.camera; TV.age = (TV.age || 0) + dt;
    T.copy(car.pos); T.y += 0.35;
    const passed = (car.s - TV.s) * (TV.dir || 1), dist = TV.p.distanceTo(car.pos);
    TV.occ = !car.tunnel && !clearLine(TV.p, T) ? TV.occ + dt : 0;
    const inTun = !!(car.tunnel || TV.tun);
    // inside the tunnel, cut before the car passes underneath the overhead gantry so pan rate stays smooth
    const cut = snap || dist > 190 || (inTun ? (passed > -11 || dist < 12) && TV.age > 0.85 : (passed > 34 && TV.age > 1)) || (TV.occ > 0.5 && TV.age > 0.7);
    if (cut) { post(car); T.copy(car.pos); T.y += 0.35; TV.t.copy(T); }
    // the operator follows with a little lag and leads the car slightly
    T.addScaledVector(car.vel, 0.05); TV.t.lerp(T, cut ? 1 : 1 - Math.exp(-dt * 11));
    const d = Math.max(3, TV.p.distanceTo(TV.t));
    cam.position.copy(TV.p); m.lookAt(TV.p, TV.t, up); cam.quaternion.setFromRotationMatrix(m);
    e.set(n1(S.t * 1.7) * 0.0022, n1(S.t * 1.3 + 4) * 0.0026, n1(S.t * 0.9 + 8) * 0.0015); cam.quaternion.multiply(q.setFromEuler(e));
    fov(clamp(Math.atan(3.6 / d) * 2 * 57.3, 11, 62), dt, cut);
  }
  function fov(want, dt, snap) {
    const cam = ctx.camera, portrait = cam.aspect < 1.2 ? 1.25 : 1; want = Math.min(100, want * portrait);
    S.fov = snap ? want : S.fov + (want - S.fov) * (1 - Math.exp(-dt * 3));
    if (Math.abs(cam.fov - S.fov) > 0.01) { cam.fov = S.fov; cam.updateProjectionMatrix(); }
  }
  return C;
}
