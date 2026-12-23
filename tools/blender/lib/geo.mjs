// three.js geometry helpers + the binary hand-off format read by tools/blender/bake_lib.py.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import fs from 'fs';
import path from 'path';
import { rng, fbm3, clamp } from './noise.mjs';

/** growable vertex/triangle soup with per-vertex colour, roughness, grain-coords, grain amplitude, custom normal */
export class Soup {
  constructor({ customNormal = false } = {}) { this.v = []; this.f = []; this.c = []; this.r = []; this.lp = []; this.g = []; this.cn = customNormal ? [] : null; }
  get count() { return this.v.length / 3; }
  vert(p, c, r = 0.9, lp = p, g = 0, cn = null) {
    this.v.push(p[0], p[1], p[2]); this.c.push(c[0], c[1], c[2]); this.r.push(r); this.lp.push(lp[0], lp[1], lp[2]); this.g.push(g);
    if (this.cn) this.cn.push(cn[0], cn[1], cn[2]);
    return this.v.length / 3 - 1;
  }
  tri(a, b, c) { this.f.push(a, b, c); }
  quad(a, b, c, d) { this.f.push(a, b, c, a, c, d); }
}

/** write groups = [{soup, inst?: Float32Array (n*16: 9 rot*scale row-major, 3 translation, 3 tint, 1 rough offset), flat}] */
export function writeGeo(file, meta, groups) {
  const chunks = []; let off = 0;
  const put = (arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); chunks.push(b); const r = [off, arr.length]; off += b.length; return r; };
  const gs = groups.map(g => {
    const s = g.soup;
    const o = { flat: !!g.flat, v: put(Float32Array.from(s.v)), f: put(Uint32Array.from(s.f)), c: put(Float32Array.from(s.c)), r: put(Float32Array.from(s.r)), lp: put(Float32Array.from(s.lp)), g: put(Float32Array.from(s.g)) };
    if (s.cn) o.cn = put(Float32Array.from(s.cn));
    if (g.inst) o.inst = put(g.inst);
    return o;
  });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.bin', Buffer.concat(chunks));
  fs.writeFileSync(file + '.json', JSON.stringify({ ...meta, groups: gs }));
}

/** angular / rounded stone prototype built from a three.js icosphere: plane cuts give facets, noise gives relief. radius ~1 */
export function stoneProto(seed, { detail = 2, cuts = 9, cutMin = 0.55, cutMax = 0.9, rough = 0.12, sy = 0.8, sz = 0.6 } = {}) {
  const r = rng(seed);
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4);
  const pos = g.attributes.position, idx = g.index.array, v = new THREE.Vector3(), n = new THREE.Vector3();
  const planes = [];
  for (let i = 0; i < cuts; i++) { n.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize(); planes.push([n.x, n.y, n.z, cutMin + r() * (cutMax - cutMin)]); }
  const verts = [];
  const off = r() * 100;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const d = 1 + rough * fbm3(v.x * 1.7 + off, v.y * 1.7, v.z * 1.7, 3, seed);
    v.multiplyScalar(d);
    for (let k = 0; k < 2; k++) for (const p of planes) { const t = v.x * p[0] + v.y * p[1] + v.z * p[2] - p[3]; if (t > 0) { v.x -= p[0] * t; v.y -= p[1] * t; v.z -= p[2] * t; } }
    v.x += rough * 0.25 * fbm3(v.x * 5, v.y * 5 + off, v.z * 5, 2, seed + 1);
    v.z += rough * 0.25 * fbm3(v.x * 5, v.y * 5, v.z * 5 + off, 2, seed + 2);
    verts.push([v.x, v.y * sy, v.z * sz]);
  }
  let m = 0; for (const p of verts) m = Math.max(m, Math.hypot(p[0], p[1]));
  for (const p of verts) { p[0] /= m; p[1] /= m; p[2] /= m; }
  let zmin = 1e9, zmax = -1e9; for (const p of verts) { zmin = Math.min(zmin, p[2]); zmax = Math.max(zmax, p[2]); }
  return { verts, idx: Array.from(idx), zmin, zmax };
}

/** turn a stone prototype into a Soup with mottled greyscale colour (instances multiply their tint on top) */
export function stoneSoup(proto, seed, { mottle = 0.22, speck = 0.0, lichen = 0, rough = 0.9, grain = 0.5, grainFreq = 14 } = {}) {
  const s = new Soup(), r = rng(seed + 99), o = r() * 50;
  const lich = r() < 0.6 ? [1.45, 1.05, 0.45] : [1.25, 1.35, 0.8];
  for (const p of proto.verts) {
    let k = 1 + mottle * fbm3(p[0] * 2.3 + o, p[1] * 2.3, p[2] * 2.3, 3, seed + 3) * 1.8;
    if (speck && r() < speck) k *= r() < 0.5 ? 1.7 : 0.55;
    let c = [k, k, k];
    if (lichen) { const l = clamp((fbm3(p[0] * 3.1 - o, p[1] * 3.1, p[2] * 3.1, 3, seed + 8) - (1 - lichen)) * 6, 0, 1); c = [k * (1 + (lich[0] - 1) * l), k * (1 + (lich[1] - 1) * l), k * (1 + (lich[2] - 1) * l)]; }
    s.vert(p, c, rough, [p[0] * grainFreq + o, p[1] * grainFreq, p[2] * grainFreq], grain);
  }
  for (let i = 0; i < proto.idx.length; i += 3) s.tri(proto.idx[i], proto.idx[i + 1], proto.idx[i + 2]);
  return s;
}

/** periodic height field used to let scattered stones rest on each other */
export class Settle {
  constructor(L, n, base) { this.L = L; this.n = n; this.h = new Float32Array(n * n); if (base) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.h[j * n + i] = base((i + 0.5) / n * L - L / 2, (j + 0.5) / n * L - L / 2); }
  _cells(x, y, rad, fn) {
    const n = this.n, s = this.L / n, ci = (x + this.L / 2) / s - 0.5, cj = (y + this.L / 2) / s - 0.5, rr = rad / s;
    const i0 = Math.floor(ci - rr), i1 = Math.ceil(ci + rr), j0 = Math.floor(cj - rr), j1 = Math.ceil(cj + rr);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d2 = ((i - ci) ** 2 + (j - cj) ** 2) / (rr * rr || 1);
      if (d2 <= 1) fn((((j % n) + n) % n) * n + (((i % n) + n) % n), d2);
    }
  }
  /** returns centre z for a stone of footprint radius rad, half-height hz; embed = fraction of 2*hz sunk below the support */
  place(x, y, rad, hz, embed) {
    let sum = 0, cnt = 0, max = -1e9;
    this._cells(x, y, rad * 0.75, k => { sum += this.h[k]; cnt++; max = Math.max(max, this.h[k]); });
    if (!cnt) { const n = this.n, i = Math.floor((x / this.L + 0.5) * n), j = Math.floor((y / this.L + 0.5) * n); max = sum = this.h[(((j % n) + n) % n) * n + (((i % n) + n) % n)]; cnt = 1; }
    const support = sum / cnt * 0.55 + max * 0.45;
    const z = support + hz - embed * 2 * hz;
    this._cells(x, y, rad * 0.9, (k, d2) => { this.h[k] = Math.max(this.h[k], z + hz * Math.sqrt(1 - d2 * 0.75)); });
    return z;
  }
}

/** instance list with periodic wrap copies so that the tile edges match exactly */
export class Instances {
  constructor(L, margin = 0.02) { this.L = L; this.m = margin; this.a = []; }
  /** m9: row-major rotation*scale, t: [x,y,z], tint: rgb, rad: footprint radius */
  add(m9, t, tint, rough, rad) {
    const L = this.L, e = L / 2 - rad - this.m;
    const xs = [0], ys = [0];
    if (t[0] > e) xs.push(-L); if (t[0] < -e) xs.push(L);
    if (t[1] > e) ys.push(-L); if (t[1] < -e) ys.push(L);
    for (const dx of xs) for (const dy of ys) this.a.push(...m9, t[0] + dx, t[1] + dy, t[2], ...tint, rough);
  }
  data() { return Float32Array.from(this.a); }
  get count() { return this.a.length / 16; }
}

const _m = new THREE.Matrix4(), _e = new THREE.Euler();
export function rot9(yaw, tx, ty, sx, sy = sx, sz = sx) {
  _e.set(tx, ty, yaw, 'ZYX'); _m.makeRotationFromEuler(_e); const e = _m.elements;
  return [e[0] * sx, e[4] * sy, e[8] * sz, e[1] * sx, e[5] * sy, e[9] * sz, e[2] * sx, e[6] * sy, e[10] * sz];
}

/** displaced grid over [-L/2-m, L/2+m]; fn(u,v,x,y) -> {h, c:[r,g,b], r, g} with u,v wrapped to [0,1) */
export function gridSoup(L, n, fn, { grainFreq = 0 } = {}) {
  const s = new Soup(), pad = Math.ceil(n * 0.008), N = n + pad * 2, step = L / n, cache = new Array(n * n);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const wi = (((i - pad) % n) + n) % n, wj = (((j - pad) % n) + n) % n;
    let q = cache[wj * n + wi];
    if (!q) q = cache[wj * n + wi] = fn(wi / n, wj / n, wi * step - L / 2, wj * step - L / 2);
    const x = (i - pad) * step - L / 2, y = (j - pad) * step - L / 2;
    s.vert([x, y, q.h], q.c, q.r, [wi * step * grainFreq, wj * step * grainFreq, 0], q.g || 0);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; s.quad(a, a + 1, a + N + 2, a + N + 1); }
  return s;
}
