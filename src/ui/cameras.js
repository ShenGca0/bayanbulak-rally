// Cameras the interface owns: menu turntable, countdown sweep, finish orbit and photo mode.
// apply() runs right after vehicle.updateCamera, so ctx.camera already holds the chase pose.
import * as THREE from 'three';

// turntable framing per screen: radius, height above ground, fov, screen shift of the car (NDC), orbit speed
const SHOTS = {
  title: { r: 7.6, h: 1.25, fov: 36, sx: .36, sy: -.1, spin: .06 },
  car: { r: 9.4, h: 1.7, fov: 30, sx: .2, sy: .1, spin: .2 },
  cond: { r: 8.2, h: 1.5, fov: 38, sx: .42, sy: -.02, spin: .05 },
  full: { r: 7.6, h: 1.4, fov: 36, sx: .3, sy: -.06, spin: .06 }
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Cameras {
  constructor(ctx) {
    this.ctx = ctx;
    this.mode = null; // null | 'menu' | 'count' | 'finish' | 'photo'
    this.shot = 'title';
    this.cur = { ...SHOTS.title };
    this.angle = .72;
    this.t = 0;
    this.savedFov = null;
    this.drive = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 60 };
    this.photo = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 50, roll: 0 };
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._p = new THREE.Vector3(); this._t = new THREE.Vector3(); this._l = new THREE.Vector3(); this._r = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0); this._n = {};
  }

  setShot(name, snap) {
    this.shot = SHOTS[name] ? name : 'title';
    if (snap) { this.cur = { ...SHOTS[this.shot] }; }
  }

  heading() {
    const q = this.ctx.car.quat;
    return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
  }

  /** orbit pose around the car; writes this._p (camera) and this._l (look point) */
  orbit(angle, r, h, fov, sx, sy) {
    const { car, camera, world } = this.ctx;
    const cg = car.spec ? car.spec.cgH : .45;
    const T = this._t.copy(car.pos); T.y += .12;
    const a = this.heading() + angle;
    const P = this._p.set(T.x + Math.sin(a) * r, car.pos.y - cg + h, T.z + Math.cos(a) * r);
    // stay out of the mountain: the camera and the line to the car must clear the ground
    if (!car.tunnel) {
      let lift = Math.max(0, world.heightAt(P.x, P.z) + .5 - P.y);
      for (let i = 1; i < 5; i++) {
        const u = i / 5, x = T.x + (P.x - T.x) * u, z = T.z + (P.z - T.z) * u;
        const need = (world.heightAt(x, z) + .12 - T.y) / u + T.y - P.y;
        lift = Math.max(lift, need);
      }
      P.y += Math.min(lift, 7);
    }
    const fx = T.x - P.x, fz = T.z - P.z, d = Math.hypot(fx, T.y - P.y, fz);
    const R = this._r.set(-fz, 0, fx).normalize();
    const tv = Math.tan(fov * Math.PI / 360), th = tv * camera.aspect;
    this._l.copy(T).addScaledVector(R, -sx * th * d);
    this._l.y -= sy * tv * d;
    return d;
  }

  _quatLookAt(pos, look, out) {
    this._m.lookAt(pos, look, this._up);
    return out.setFromRotationMatrix(this._m);
  }

  _fov(f) {
    const c = this.ctx.camera;
    if (Math.abs(c.fov - f) > .01) { c.fov = f; c.updateProjectionMatrix(); }
  }

  /** release the camera back to the car (restores the lens it had) */
  release() {
    if (this.mode === null) return;
    this.mode = null;
    const c = this.ctx.camera;
    c.up.set(0, 1, 0);
    if (this.savedFov != null) this._fov(this.savedFov);
    this.savedFov = null;
  }

  start(mode) {
    if (this.mode === null) this.savedFov = this.ctx.camera.fov;
    this.mode = mode;
    this.t = 0;
    if (mode === 'finish') this.angle = .25;
  }

  /**
   * @param dt     real frame time
   * @param clock  countdown clock (s) for the start sweep
   */
  apply(dt, clock = 0) {
    const { camera: cam, car } = this.ctx;
    if (!this.mode || !car) return;
    this.t += dt;
    if (this.mode === 'menu') {
      const S = SHOTS[this.shot], c = this.cur, k = 1 - Math.exp(-dt * 4);
      for (const key in S) c[key] += (S[key] - c[key]) * k;
      this.angle += c.spin * dt;
      this.orbit(this.angle, c.r, c.h, c.fov, c.sx, c.sy);
      cam.position.copy(this._p);
      this._quatLookAt(this._p, this._l, cam.quaternion);
      this._fov(c.fov);
    } else if (this.mode === 'count') {
      // sweep from the front-left quarter round to the tail, then hand over to the chase camera
      const w = 1 - smooth(3.3, 4.85, clock);
      if (w <= 0) return;
      const ang = .55 + (2.75 - .55) * smooth(.2, 4.4, clock), r = 6.4 - .6 * smooth(0, 4, clock), h = .55 + 1.45 * smooth(1.5, 4.4, clock);
      const fov = 38 + 8 * smooth(2.5, 4.6, clock);
      const chaseFov = this.savedFov ?? cam.fov;
      this.orbit(ang, r, h, fov, 0, -.06);
      this._quatLookAt(this._p, this._l, this._q);
      cam.position.lerp(this._p, w);
      cam.quaternion.slerp(this._q, w);
      this._fov(chaseFov + (fov - chaseFov) * w);
    } else if (this.mode === 'finish') {
      const w = smooth(0, 1.6, this.t);
      this.angle += dt * .22;
      this.orbit(this.angle, 7.4, 1.6, 42, .34 * smooth(2.5, 3.6, this.t), -.04);
      this._quatLookAt(this._p, this._l, this._q);
      cam.position.lerp(this._p, w);
      cam.quaternion.slerp(this._q, w);
      this._fov((this.savedFov ?? 60) * (1 - w) + 42 * w);
    } else if (this.mode === 'photo') {
      const p = this.photo;
      cam.position.copy(p.pos);
      this._e.set(p.pitch, p.yaw, p.roll * Math.PI / 180, 'YXZ');
      cam.quaternion.setFromEuler(this._e);
      this._fov(p.fov);
    }
    cam.updateMatrixWorld();
  }

  initPhoto() {
    const cam = this.ctx.camera, p = this.photo;
    p.pos.copy(cam.position);
    this._e.setFromQuaternion(cam.quaternion, 'YXZ');
    p.yaw = this._e.y; p.pitch = this._e.x; p.roll = 0;
    p.fov = Math.round(cam.fov);
    this.start('photo');
    this._clampPhoto();
  }

  look(dx, dy) {
    const p = this.photo;
    p.yaw -= dx;
    p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch - dy));
  }

  /** fly the photo camera: f forward, s right, u up (each −1..1) */
  movePhoto(dt, f, s, u, fast) {
    const p = this.photo, v = (fast ? 18 : 5) * dt;
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
    p.pos.x += (-sy * cp * f + cy * s) * v;
    p.pos.y += (sp * f + u) * v;
    p.pos.z += (-cy * cp * f - sy * s) * v;
    this._clampPhoto();
  }

  _clampPhoto() {
    const { car, world } = this.ctx, p = this.photo.pos;
    this._t.subVectors(p, car.pos);
    const d = this._t.length();
    if (d > 220) p.copy(car.pos).addScaledVector(this._t, 220 / d);
    if (car.tunnel) { // keep inside the bore
      const o = world.nearest(p.x, p.z, this._n, car.s);
      if (o) {
        const lat = Math.max(-o.hw + .5, Math.min(o.hw - .5, o.d));
        p.x += o.nx * (lat - o.d); p.z += o.nz * (lat - o.d);
        p.y = Math.max(o.y + .25, Math.min(o.y + 4.2, p.y));
      }
    } else p.y = Math.max(p.y, world.heightAt(p.x, p.z) + .25);
  }
}
