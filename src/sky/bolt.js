// Lightning channel: jagged ribbon with a few branches, rebuilt per strike into one reused buffer.
import * as THREE from 'three';
import { rng } from '../core/noise.js';

const MAX = 220;
export class Bolt {
  constructor(scene) {
    this.pos = new Float32Array(MAX * 6 * 3);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const m = this.mesh = new THREE.Mesh(g, this.mat);
    m.frustumCulled = false; m.visible = false; m.name = 'sky.bolt'; scene.add(m);
    this.seed = -1; this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.d = new THREE.Vector3(); this.s = new THREE.Vector3(); this.cam = new THREE.Vector3();
    this.n = 0;
  }
  _seg(a, b, w) {
    if (this.n >= MAX) return;
    this.d.subVectors(b, a); this.s.subVectors(this.cam, a).cross(this.d).normalize().multiplyScalar(w);
    const p = this.pos, o = this.n * 18, s = this.s;
    const set = (i, v, k) => { p[o + i * 3] = v.x + s.x * k; p[o + i * 3 + 1] = v.y + s.y * k; p[o + i * 3 + 2] = v.z + s.z * k; };
    set(0, a, -1); set(1, b, -1); set(2, b, 1); set(3, a, -1); set(4, b, 1); set(5, a, 1);
    this.n++;
  }
  _channel(rnd, x0, y0, z0, x1, y1, z1, segs, jit, w, branch) {
    let px = x0, py = y0, pz = z0, ox = 0, oz = 0;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs, damp = i === segs ? 0 : 1;
      ox = ox * .6 + (rnd() - .5) * jit; oz = oz * .6 + (rnd() - .5) * jit;
      const x = x0 + (x1 - x0) * t + ox * damp, y = y0 + (y1 - y0) * t + (rnd() - .5) * jit * .35 * damp, z = z0 + (z1 - z0) * t + oz * damp;
      this._seg(this.a.set(px, py, pz), this.b.set(x, y, z), w * (1 - t * .45));
      if (branch && rnd() < .2) this._channel(rnd, x, y, z, x + (rnd() - .5) * 420, y - 90 - rnd() * 260, z + (rnd() - .5) * 420, 6, jit * .6, w * .42, false);
      px = x; py = y; pz = z;
    }
  }
  update(bolt, flash, camera) {
    const on = !!bolt && flash > .02;
    this.mesh.visible = on;
    if (!on) return;
    this.mat.color.setRGB(14, 17, 30).multiplyScalar(Math.min(1, flash * 1.4));
    if (bolt.seed === this.seed) return;
    this.seed = bolt.seed; this.n = 0;
    this.cam.setFromMatrixPosition(camera.matrixWorld);
    const d = Math.hypot(bolt.x - this.cam.x, bolt.z - this.cam.z);
    this._channel(rng(bolt.seed), bolt.x + 90, bolt.y0, bolt.z - 60, bolt.x, bolt.y1, bolt.z, 22, 110, Math.max(1.2, d * .0016), true);
    this.geo.setDrawRange(0, this.n * 6);
    this.geo.attributes.position.needsUpdate = true;
  }
}
