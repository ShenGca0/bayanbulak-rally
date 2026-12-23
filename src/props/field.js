// Camera-centred toroidal data texture: per 1 m cell  R=drawn ground height, G=plant mask (-1 = not filled yet,
// 0 = portal / wall / ditch), B=distance beyond the road shoulder (clamped).
// Filled incrementally (time-sliced) as the camera moves, so grass never needs CPU work per blade.
import * as THREE from 'three';
import { clamp } from '../core/noise.js';

export class Field {
  constructor(world, road, ground, radius, res = 1) {
    this.world = world; this.road = road; this.ground = ground; this.res = res;
    this.N = Math.ceil(((radius + 14) * 2) / res / 8) * 8;
    const n = this.N * this.N;
    this.data = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) this.data[k * 4 + 1] = -1;
    this.ci = new Int32Array(n).fill(0x7fffffff);
    this.cj = new Int32Array(n).fill(0x7fffffff);
    this.tex = new THREE.DataTexture(this.data, this.N, this.N, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    this.tex.needsUpdate = true;
    this.oi = 1e9; this.oj = 1e9;
    this.queue = new Int32Array(n); this.qh = 0; this.qn = 0;
    this.pend = new Uint8Array(n);
    // centre-out order of window offsets
    const N = this.N, order = new Int32Array(n), dist = new Float32Array(n);
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { order[b * N + a] = b * N + a; dist[b * N + a] = (a - N / 2) ** 2 + (b - N / 2) ** 2; }
    this.order = Array.from(order).sort((p, q) => dist[p] - dist[q]);
  }
  _push(t) {
    if (this.pend[t]) return;
    this.pend[t] = 1;
    this.queue[(this.qh + this.qn) % this.queue.length] = t;
    this.qn++;
  }
  /** move the window so it is centred on (x,z). Returns true if the texture changed. */
  update(x, z, budgetMs = 1.5) {
    const N = this.N, res = this.res;
    const oi = Math.floor(x / res) - N / 2, oj = Math.floor(z / res) - N / 2;
    let jumped = false, changed = false;
    if (oi !== this.oi || oj !== this.oj) {
      const di = oi - this.oi, dj = oj - this.oj;
      jumped = Math.abs(di) > 24 || Math.abs(dj) > 24;
      this.oi = oi; this.oj = oj;
      if (jumped) {
        this.qh = 0; this.qn = 0; this.pend.fill(0);
        for (let k = 0; k < this.order.length; k++) {
          const o = this.order[k], wi = oi + (o % N), wj = oj + ((o / N) | 0);
          const t = (((wj % N) + N) % N) * N + (((wi % N) + N) % N);
          if (this.ci[t] !== wi || this.cj[t] !== wj) { this.data[t * 4 + 1] = -1; this._push(t); changed = true; }
        }
      } else {
        // only the newly entered columns / rows
        const col = (a) => { const wi = oi + a, tx = ((wi % N) + N) % N; for (let b = 0; b < N; b++) { const wj = oj + b, t = (((wj % N) + N) % N) * N + tx; if (this.ci[t] !== wi || this.cj[t] !== wj) { this.data[t * 4 + 1] = -1; this._push(t); changed = true; } } };
        const row = (b) => { const wj = oj + b, tz = ((wj % N) + N) % N; for (let a = 0; a < N; a++) { const wi = oi + a, t = tz * N + (((wi % N) + N) % N); if (this.ci[t] !== wi || this.cj[t] !== wj) { this.data[t * 4 + 1] = -1; this._push(t); changed = true; } } };
        if (di > 0) for (let a = N - di; a < N; a++) col(a); else for (let a = 0; a < -di; a++) col(a);
        if (dj > 0) for (let b = N - dj; b < N; b++) row(b); else for (let b = 0; b < -dj; b++) row(b);
      }
    }
    if (this.qn) {
      const t0 = performance.now(), limit = jumped ? 14 : budgetMs;
      let done = 0;
      while (this.qn) {
        const t = this.queue[this.qh];
        this.qh = (this.qh + 1) % this.queue.length; this.qn--;
        this.pend[t] = 0;
        // world cell that currently maps to this texel
        const tx = t % N, tz = (t / N) | 0;
        const wi = this.oi + ((((tx - this.oi) % N) + N) % N), wj = this.oj + ((((tz - this.oj) % N) + N) % N);
        this._cell(t, wi, wj);
        changed = true;
        if ((++done & 63) === 0 && performance.now() - t0 > limit) break;
      }
    }
    if (changed) this.tex.needsUpdate = true;
    return changed;
  }
  fill(x, z) { this.update(x, z, 1e9); while (this.qn) this.update(x, z, 1e9); }
  _cell(t, i, j) {
    const d = this.data, p = this.ground.probe(i * this.res, j * this.res);
    d[t * 4] = p.y; d[t * 4 + 1] = p.blocked ? 0 : 1; d[t * 4 + 2] = clamp(p.gap, -4, 12); d[t * 4 + 3] = 0;
    this.ci[t] = i; this.cj[t] = j;
  }
}
