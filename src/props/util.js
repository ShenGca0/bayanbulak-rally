// Shared helpers for the props module: exact road clearance, satellite sampling, ground queries, seeded RNG.
import * as THREE from 'three';
import { SHOULDER_W } from '../core/world.js';
import { rng, hash2, clamp, smoothstep } from '../core/noise.js';
import { MAP } from '../core/maps.js';
import { delight } from './ground.js';

export const WORLD_HALF = 5120;
export const cellRng = (i, j, seed) => rng((hash2(i, j, seed) * 4294967296) >>> 0);

/** Exact distance to the road centreline (segment based). Robust where hairpin legs run close together. */
export class RoadIndex {
  constructor(world) {
    this.world = world;
    const T = (this.T = world.track);
    this.C = 16;
    this.N = Math.ceil((WORLD_HALF * 2) / this.C);
    this.head = new Int32Array(this.N * this.N).fill(-1);
    this.next = new Int32Array(T.n).fill(-1);
    for (let i = 0; i < T.n; i++) {
      const c = this._cell(T.x[i], T.z[i]);
      this.next[i] = this.head[c];
      this.head[c] = i;
    }
    this.out = { d: 1e3, edge: 1e3, i: -1, s: -1, side: 1, y: 0, hw: 3.9, tunnel: false };
  }
  _cell(x, z) {
    const i = clamp(((x + WORLD_HALF) / this.C) | 0, 0, this.N - 1);
    const j = clamp(((z + WORLD_HALF) / this.C) | 0, 0, this.N - 1);
    return j * this.N + i;
  }
  /** Nearest road point within maxR. Returns shared object, or null. groundY (optional) lets the mountain above the tunnel ignore the road below. */
  query(x, z, maxR = 40, groundY = null) {
    const { C, N, T, head, next } = this;
    const i0 = Math.max(0, Math.floor((x - maxR + WORLD_HALF) / C)), i1 = Math.min(N - 1, Math.floor((x + maxR + WORLD_HALF) / C));
    const j0 = Math.max(0, Math.floor((z - maxR + WORLD_HALF) / C)), j1 = Math.min(N - 1, Math.floor((z + maxR + WORLD_HALF) / C));
    let best = maxR * maxR, bi = -1, bt = 0;
    const t0 = T.tunnel[0], t1 = T.tunnel[1];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        for (let p = head[j * N + i]; p >= 0; p = next[p]) {
          if (groundY !== null) {
            const s = p * T.ds;
            if (s > t0 + 6 && s < t1 - 6 && groundY > T.y[p] + 6) continue;
          }
          // test both adjacent segments of this sample
          for (let k = 0; k < 2; k++) {
            const a = k ? p : p - 1;
            if (a < 0 || a >= T.n - 1) continue;
            const ax = T.x[a], az = T.z[a], dx = T.x[a + 1] - ax, dz = T.z[a + 1] - az;
            const u = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
            const ex = x - ax - dx * u, ez = z - az - dz * u, d2 = ex * ex + ez * ez;
            if (d2 < best) { best = d2; bi = a; bt = u; }
          }
        }
    if (bi < 0) return null;
    const o = this.out;
    o.d = Math.sqrt(best);
    o.i = bi;
    o.s = (bi + bt) * T.ds;
    o.hw = T.hw[bi] * (1 - bt) + T.hw[bi + 1] * bt;
    o.y = T.y[bi] * (1 - bt) + T.y[bi + 1] * bt;
    const dx = T.x[bi + 1] - T.x[bi], dz = T.z[bi + 1] - T.z[bi];
    // left normal is (tz,-tx)
    o.side = (x - T.x[bi]) * dz - (z - T.z[bi]) * dx >= 0 ? 1 : -1;
    o.edge = o.d - o.hw - SHOULDER_W;
    o.tunnel = o.s > t0 && o.s < t1;
    return o;
  }
  /** metres of clearance beyond road + shoulder (1000 if nothing within range) */
  clearance(x, z, groundY = null, maxR = 40) {
    const o = this.query(x, z, maxR, groundY);
    return o ? o.edge : 1000;
  }
}

/** Sentinel-2 colour, de-lit exactly like the terrain's: CPU lookup + GPU texture (uv = (xz + 5120) / 10240). */
export class Sat {
  static async create(world) {
    const s = new Sat();
    const im = new Image();
    im.src = MAP.sat;
    await im.decode();
    const c = document.createElement('canvas');
    c.width = c.height = im.width;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0);
    const id = g.getImageData(0, 0, c.width, c.height);
    delight(id.data, c.width, world);
    g.putImageData(id, 0, 0);
    s.canvas = c;
    s.w = c.width;
    s.data = id.data;
    s.rgb = [0, 0, 0];
    return s;
  }
  texture() {
    if (!this.tex) {
      const t = (this.tex = new THREE.Texture(this.canvas));
      t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    }
    return this.tex;
  }
  sample(x, z) {
    const w = this.w, d = this.data;
    const fx = clamp(((x + WORLD_HALF) / (2 * WORLD_HALF)) * w - 0.5, 0, w - 1.001);
    const fz = clamp(((z + WORLD_HALF) / (2 * WORLD_HALF)) * w - 0.5, 0, w - 1.001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
    const p = (j * w + i) * 4, q = p + w * 4, o = this.rgb;
    for (let c = 0; c < 3; c++) o[c] = (d[p + c] * (1 - u) + d[p + 4 + c] * u) * (1 - v) + (d[q + c] * (1 - u) + d[q + 4 + c] * u) * v;
    return o;
  }
  /** 0..1 how green (lush) the ground is */
  green(x, z) {
    const c = this.sample(x, z), lum = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
    return smoothstep(0.04, 0.27, (c[1] - (c[0] + c[2]) * 0.5) / (lum + 1));
  }
  lum(x, z) {
    const c = this.sample(x, z);
    return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  }
}

/** terrain slope (rise/run) and unit normal at (x,z) */
export function groundNormal(world, x, z, out, e = 0.7) {
  const hx = world.heightAt(x + e, z) - world.heightAt(x - e, z), hz = world.heightAt(x, z + e) - world.heightAt(x, z - e);
  const nx = -hx / (2 * e), nz = -hz / (2 * e), l = 1 / Math.hypot(nx, 1, nz);
  out.set(nx * l, l, nz * l);
  return out;
}
export function slopeAt(world, x, z, e = 1.5) {
  return Math.hypot(world.heightAt(x + e, z) - world.heightAt(x - e, z), world.heightAt(x, z + e) - world.heightAt(x, z - e)) / (2 * e);
}

const _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3();
/** compose a matrix sitting on the ground: position, yaw, optional tilt to terrain normal (0..1) */
export function groundMatrix(out, x, y, z, yaw, sx, sy, sz, normal = null, tilt = 1) {
  _q.setFromAxisAngle(_up, yaw);
  if (normal) {
    _n.copy(_up).lerp(normal, tilt).normalize();
    _q2.setFromUnitVectors(_up, _n);
    _q.premultiply(_q2);
  }
  return out.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

export const QUALITY = {
  low: { grass: 0.45, grassR: [22, 48, 130], scatter: 0.55, dist: 0.6, people: 0.55, animals: 0.6, trees: 0.6, shadows: false },
  medium: { grass: 0.75, grassR: [28, 66, 210], scatter: 0.8, dist: 0.8, people: 0.8, animals: 0.8, trees: 0.8, shadows: true },
  high: { grass: 1.2, grassR: [40, 118, 320], scatter: 1.0, dist: 1.0, people: 1.0, animals: 1.0, trees: 1.0, shadows: true },
  ultra: { grass: 1.6, grassR: [48, 140, 360], scatter: 1.2, dist: 1.3, people: 1.0, animals: 1.0, trees: 1.0, shadows: true },
};
