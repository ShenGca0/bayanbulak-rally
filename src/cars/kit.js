// cars-a shared kit: parametric surfaces, trimmed tessellation, mesh building, materials, parts and the CarVisual runtime.
// Design frame used by the builders: x = +left, y = height above ground, z = forward from mid-wheelbase. assemble() moves it to the car frame.
import * as THREE from 'three';
import { popSwap } from './popskin.js';
import {createCrew} from './crew.js';
import {WATER} from './water.js';
import {createCabin, cabUniforms, CAB_PARS, TRIM_GRAIN, BEADS} from './cabin.js';
import {vnoise} from '../core/noise.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {toCreasedNormals} from 'three/addons/utils/BufferGeometryUtils.js';

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const range = (a, b, n) => Array.from({length: n + 1}, (_, i) => a + (b - a) * i / n);

// ---------------------------------------------------------------- curves and distance fields
/** monotone cubic through [x,y,corner?] knots; corner knots keep a sharp kink */
export function curve(k) {
  if (typeof k === 'number') return () => k;
  const n = k.length, m0 = [], m1 = [], d = [];
  for (let i = 0; i < n - 1; i++) d[i] = (k[i + 1][1] - k[i][1]) / (k[i + 1][0] - k[i][0]);
  for (let i = 0; i < n; i++) {
    const l = i ? d[i - 1] : d[0], r = i < n - 1 ? d[i] : d[n - 2];
    let m;
    if (k[i][2]) { m0[i] = l; m1[i] = r; continue; }
    if (!i) m = r; else if (i === n - 1) m = l; else if (l * r <= 0) m = 0;
    else { const h0 = k[i][0] - k[i - 1][0], h1 = k[i + 1][0] - k[i][0], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m = (w1 + w2) / (w1 / l + w2 / r); }
    m0[i] = m1[i] = m;
  }
  return x => {
    if (x <= k[0][0]) return k[0][1];
    if (x >= k[n - 1][0]) return k[n - 1][1];
    let i = 0; while (x > k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0], t = (x - k[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * m1[i] + (3 * t2 - 2 * t3) * k[i + 1][1] + (t3 - t2) * h * m0[i + 1];
  };
}
/** signed distance to polygon, positive inside */
export function sdPoly(p) {
  return (x, y) => {
    let d = 1e18, s = -1;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const ex = p[j][0] - p[i][0], ey = p[j][1] - p[i][1], wx = x - p[i][0], wy = y - p[i][1];
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), bx = wx - ex * t, by = wy - ey * t;
      d = Math.min(d, bx * bx + by * by);
      const c1 = y >= p[i][1], c2 = y < p[j][1], c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * Math.sqrt(d);
  };
}
export const sdRect = (x0, x1, y0, y1, r = 0) => (x, y) => {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, qx = Math.abs(x - cx) - (x1 - x0) / 2 + r, qy = Math.abs(y - cy) - (y1 - y0) / 2 + r;
  return r - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
};
/** smooth minimum: intersection of fields with rounded corners */
export const smin = (a, b, k = .04) => { const h = clamp(.5 + .5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };

// ---------------------------------------------------------------- lofted body hull
// Cross-section (left half) has 9 keys: 0 floor centre, 1 floor edge, 2 sill top, 3 widest, 4 shoulder, 5 belt, 6 roof rail, 7 roof quarter, 8 top centre.
// s in [0,8] runs along it (integer = key). z runs along the car.
export class Hull {
  constructor({x, y, bulge, fillet, deform, z0, z1}) {
    Object.assign(this, {kx: x.map(curve), ky: y.map(curve), bulge, fillet: fillet || {}, deform, z0, z1});
    this.cache = new Map();
  }
  sec(z) {
    let c = this.cache.get(z);
    if (c) return c;
    const K = new Float64Array(18), C = new Float64Array(32), L = new Float64Array(8);
    for (let k = 0; k < 9; k++) { K[2 * k] = this.kx[k](z); K[2 * k + 1] = this.ky[k](z); }
    for (let i = 0; i < 8; i++) L[i] = Math.hypot(K[2 * i + 2] - K[2 * i], K[2 * i + 3] - K[2 * i + 1]) || 1e-6;
    const dir = i => [(K[2 * i + 2] - K[2 * i]) / L[i], (K[2 * i + 3] - K[2 * i + 1]) / L[i]];
    const tan = (k, seg, atStart) => {
      if (k === 8) return [-1, 0];
      if (k === 0) return [1, 0];
      if (!this.fillet[k]) { const a = dir(k - 1), b = dir(k), x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
      const d = dir(seg), b = (atStart ? 1 : -1) * (this.bulge[seg] || 0), cs = Math.cos(b), sn = Math.sin(b);
      return [d[0] * cs + d[1] * sn, d[1] * cs - d[0] * sn];
    };
    for (let i = 0; i < 8; i++) {
      const a = tan(i, i, true), b = tan(i + 1, i, false), l = L[i] / 3;
      C[4 * i] = K[2 * i] + a[0] * l; C[4 * i + 1] = K[2 * i + 1] + a[1] * l;
      C[4 * i + 2] = K[2 * i + 2] - b[0] * l; C[4 * i + 3] = K[2 * i + 3] - b[1] * l;
    }
    c = {K, C, L};
    if (this.cache.size > 6000) this.cache.clear();
    this.cache.set(z, c);
    return c;
  }
  _seg(c, i, t, out) {
    const {K, C} = c, u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
    out[0] = a * K[2 * i] + b * C[4 * i] + d * C[4 * i + 2] + e * K[2 * i + 2];
    out[1] = a * K[2 * i + 1] + b * C[4 * i + 1] + d * C[4 * i + 3] + e * K[2 * i + 3];
    return out;
  }
  /** undeformed surface point */
  raw(z, s, out) {
    const c = this.sec(z), k = Math.round(s);
    const r = this.fillet[k];
    if (r && k > 0 && k < 8) {
      const da = Math.min(.45, r / c.L[k - 1]), db = Math.min(.45, r / c.L[k]);
      if (s > k - da && s < k + db) {
        const t = (s - (k - da)) / (da + db), u = 1 - t, A = this._seg(c, k - 1, 1 - da, _a), B = this._seg(c, k, db, _b);
        return out.set(u * u * A[0] + 2 * u * t * c.K[2 * k] + t * t * B[0], u * u * A[1] + 2 * u * t * c.K[2 * k + 1] + t * t * B[1], z);
      }
    }
    const i = Math.min(7, Math.max(0, Math.floor(s))), p = this._seg(c, i, clamp(s - i, 0, 1), _a);
    return out.set(p[0], p[1], z);
  }
  /** final surface point (nose/tail rounding applied) */
  pt(z, s, out) { this.raw(z, s, out); if (this.deform) this.deform(out); return out; }
  normal(z, s, out) {
    const e = 2e-3, zc = clamp(z, this.z0 + e, this.z1 - e), sc = clamp(s, .02, 7.98);
    this.pt(zc, sc + .004, _n1); this.pt(zc, sc - .004, _n2); _du.subVectors(_n1, _n2);
    this.pt(zc + e, sc, _n1); this.pt(zc - e, sc, _n2); _dz.subVectors(_n1, _n2);
    out.crossVectors(_du, _dz);
    if (s > 7.999 || s < .001) out.x = 0;
    return out.normalize();
  }
  _solve(z, v, axis, lo, hi) {
    const inc = axis === 1;
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; this.raw(z, m, _s); const c = axis ? _s.y : _s.x; if (inc ? c < v : c > v) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  /** s of the side surface at height y */
  sAtY(z, y, lo = 1, hi = 6) { return this._solve(z, y, 1, lo, hi); }
  /** s of the upper surface at half-width x */
  sAtX(z, x, lo = 5, hi = 8) { return this._solve(z, x, 0, lo, hi); }
  /** body half-width at (z,y) on the side */
  sideX(z, y) { z = clamp(z, this.z0, this.z1); this.raw(z, this.sAtY(z, clamp(y, this.ky[1](z), this.ky[6](z))), _s); return _s.x; }
  /** surface point+normal on the side at side-view position (z,y) */
  onSide(z, y, P = V3(), N = V3()) { const s = this.sAtY(z, y); this.pt(z, s, P); this.normal(z, s, N); return [P, N]; }
  /** surface point+normal on the upper surface at plan position (z,x) */
  onTop(z, x, P = V3(), N = V3()) { const s = this.sAtX(z, Math.abs(x)); this.pt(z, s, P); this.normal(z, s, N); if (x < 0) { P.x = -P.x; N.x = -N.x; } return [P, N]; }
}
const _a = [0, 0], _b = [0, 0], _n1 = new THREE.Vector3(), _n2 = new THREE.Vector3(), _du = new THREE.Vector3(), _dz = new THREE.Vector3(), _s = new THREE.Vector3();

// ---------------------------------------------------------------- trimmed tessellation
/** grid over (us,vs) clipped to field>=0. point/normal/field take (u,v). Returns {P,N,I,UV(param),edges}. */
export function patch({us, vs, point, normal, field}) {
  const nu = us.length, nv = vs.length, P = [], N = [], Q = [], I = [], edges = [];
  const gridId = new Int32Array(nu * nv).fill(-1), F = new Float64Array(nu * nv), cuts = new Map();
  const tp = V3(), tn = V3();
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (!field) { F[j * nu + i] = 1; continue; }
    point(us[i], vs[j], tp); F[j * nu + i] = field(tp, us[i], vs[j]);
  }
  const add = (u, v) => {
    point(u, v, tp); normal(u, v, tn);
    P.push(tp.x, tp.y, tp.z); N.push(tn.x, tn.y, tn.z); Q.push(u, v);
    return Q.length / 2 - 1;
  };
  const vert = g => gridId[g] >= 0 ? gridId[g] : (gridId[g] = add(us[g % nu], vs[(g / nu) | 0]));
  const cut = (a, b) => {
    const key = a < b ? a * 1048576 + b : b * 1048576 + a;
    let id = cuts.get(key);
    if (id !== undefined) return id;
    const [p, q] = F[a] >= 0 ? [a, b] : [b, a];
    let u0 = us[p % nu], v0 = vs[(p / nu) | 0], u1 = us[q % nu], v1 = vs[(q / nu) | 0];
    for (let it = 0; it < 11; it++) {
      const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      point(um, vm, tp);
      if (field(tp, um, vm) >= 0) { u0 = um; v0 = vm; } else { u1 = um; v1 = vm; }
    }
    cuts.set(key, id = add(u0, v0));
    return id;
  };
  const tri = (a, b, c) => {
    const ax = P[3 * a], ay = P[3 * a + 1], az = P[3 * a + 2];
    const e1x = P[3 * b] - ax, e1y = P[3 * b + 1] - ay, e1z = P[3 * b + 2] - az, e2x = P[3 * c] - ax, e2y = P[3 * c + 1] - ay, e2z = P[3 * c + 2] - az;
    const x = e1y * e2z - e1z * e2y, y = e1z * e2x - e1x * e2z, z = e1x * e2y - e1y * e2x;
    if (x * x + y * y + z * z < 1e-13) return;
    const d = x * (N[3 * a] + N[3 * b] + N[3 * c]) + y * (N[3 * a + 1] + N[3 * b + 1] + N[3 * c + 1]) + z * (N[3 * a + 2] + N[3 * b + 2] + N[3 * c + 2]);
    if (d >= 0) I.push(a, b, c); else I.push(a, c, b);
  };
  for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
    const g = [j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i];
    let inside = 0; for (let k = 0; k < 4; k++) if (F[g[k]] >= 0) inside++;
    if (!inside) continue;
    if (inside === 4) { const v = g.map(vert); tri(v[0], v[1], v[2]); tri(v[0], v[2], v[3]); continue; }
    const poly = []; let exit = -1, firstEntry = -1;
    for (let k = 0; k < 4; k++) {
      const a = g[k], b = g[(k + 1) % 4], ia = F[a] >= 0, ib = F[b] >= 0;
      if (ia) poly.push(vert(a));
      if (ia !== ib) {
        const c = cut(a, b); poly.push(c);
        if (ia) exit = c; else if (exit >= 0) { edges.push([exit, c]); exit = -1; } else firstEntry = c;
      }
    }
    if (exit >= 0 && firstEntry >= 0) edges.push([exit, firstEntry]);
    for (let k = 1; k < poly.length - 1; k++) tri(poly[0], poly[k], poly[k + 1]);
  }
  return {P, N, I, Q, edges};
}
/** chain boundary segments of a patch into polylines of vertex ids */
export function loops(pt) {
  const adj = new Map(), used = new Set(), out = [];
  const link = (a, b) => (adj.get(a) || adj.set(a, []).get(a)).push(b);
  for (const [a, b] of pt.edges) { link(a, b); link(b, a); }
  const key = (a, b) => a < b ? a + ':' + b : b + ':' + a;
  const walk = start => {
    const line = [start]; let cur = start;
    for (;;) {
      const nx = (adj.get(cur) || []).find(n => !used.has(key(cur, n)));
      if (nx === undefined) break;
      used.add(key(cur, nx)); line.push(nx); cur = nx;
      if (cur === start) break;
    }
    return line;
  };
  for (const [v, n] of adj) if (n.length === 1) { const l = walk(v); if (l.length > 1) out.push(l); }
  for (const [v] of adj) { const l = walk(v); if (l.length > 1) out.push(l); }
  return out;
}
/** boundary polylines as {p:[Vector3], n:[Vector3], closed} with near-duplicate points removed */
export function outlines(pt, minStep = .013) {
  return loops(pt).map(l => {
    const closed = l.length > 2 && l[0] === l[l.length - 1], p = [], n = [];
    for (const v of l) {
      const q = V3(pt.P[3 * v], pt.P[3 * v + 1], pt.P[3 * v + 2]);
      if (p.length && q.distanceTo(p[p.length - 1]) < minStep) continue;
      p.push(q); n.push(V3(pt.N[3 * v], pt.N[3 * v + 1], pt.N[3 * v + 2]));
    }
    if (closed && p.length > 2 && p[0].distanceTo(p[p.length - 1]) < minStep) { p.pop(); n.pop(); }
    return {p, n, closed};
  }).filter(o => o.p.length > 1);
}

/** smooth surface from rows of points (rows x cols). creaseR/creaseC: sets of hard row/column indices */
export function loft(rows, {creaseR = [], creaseC = [], closeU = false, closeV = false, flip = false} = {}) {
  const nv = rows.length, nu = rows[0].length, cu = closeU ? nu : nu - 1, cv = closeV ? nv : nv - 1;
  const hardR = new Set(creaseR), hardC = new Set(creaseC), FN = [];
  const a = V3(), b = V3(), n = V3();
  for (let j = 0; j < cv; j++) for (let i = 0; i < cu; i++) {
    const p0 = rows[j][i], p1 = rows[j][(i + 1) % nu], p2 = rows[(j + 1) % nv][(i + 1) % nu], p3 = rows[(j + 1) % nv][i];
    n.crossVectors(a.subVectors(p2, p0), b.subVectors(p3, p1));
    if (flip) n.negate();
    FN.push(n.clone());
  }
  const P = [], N = [], I = [], Q = [], ids = new Map();
  const vert = (ci, cj, i, j) => {
    // (ci,cj) corner, (i,j) owning cell
    const sr = hardR.has(cj) ? j : -1, sc = hardC.has(ci) ? i : -1, key = ci + ',' + cj + ',' + sr + ',' + sc;
    let id = ids.get(key);
    if (id !== undefined) return id;
    const sum = V3();
    for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) {
      let x = ci + di, y = cj + dj;
      if (closeU) x = (x + nu) % nu; if (closeV) y = (y + nv) % nv;
      if (x < 0 || y < 0 || x >= cu || y >= cv) continue;
      if (sr >= 0 && y !== sr) continue;
      if (sc >= 0 && x !== sc) continue;
      sum.add(FN[y * cu + x]);
    }
    if (sum.lengthSq() < 1e-20) sum.copy(FN[j * cu + i]);
    sum.normalize();
    const p = rows[cj][ci];
    id = P.length / 3; P.push(p.x, p.y, p.z); N.push(sum.x, sum.y, sum.z); Q.push(ci / cu, cj / cv); ids.set(key, id);
    return id;
  };
  for (let j = 0; j < cv; j++) for (let i = 0; i < cu; i++) {
    const i1 = (i + 1) % nu, j1 = (j + 1) % nv;
    const v0 = vert(i, j, i, j), v1 = vert(i1, j, i, j), v2 = vert(i1, j1, i, j), v3 = vert(i, j1, i, j);
    for (const [x, y, z] of [[v0, v1, v2], [v0, v2, v3]]) {
      a.set(P[3 * y] - P[3 * x], P[3 * y + 1] - P[3 * x + 1], P[3 * y + 2] - P[3 * x + 2]);
      b.set(P[3 * z] - P[3 * x], P[3 * z + 1] - P[3 * x + 1], P[3 * z + 2] - P[3 * x + 2]);
      n.crossVectors(a, b);
      if (n.lengthSq() < 1e-14) continue;
      if (n.dot(FN[j * cu + i]) >= 0) I.push(x, y, z); else I.push(x, z, y);
    }
  }
  return {P, N, I, Q, edges: []};
}

// ---------------------------------------------------------------- mesh accumulator
const _c = new THREE.Color(), _v = V3(), _nn = V3(), _nm = new THREE.Matrix3();
export const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V3(sx, sy, sz));
/** vertex-coloured (uber) or textured geometry accumulator */
export class Mesh3 {
  constructor(kind = 'uber') { this.kind = kind; this.P = []; this.N = []; this.I = []; this.UV = []; this.C = []; this.S = []; this.E = []; }
  get tris() { return this.I.length / 3; }
  get empty() { return !this.I.length; }
  _attr(o, x, y, z, nx, ny, nz, i) {
    if (this.kind === 'uber') {
      _c.set(o.color ?? 0x222222); this.C.push(_c.r, _c.g, _c.b);
      this.S.push(o.rough ?? .6, o.metal ?? 0, o.pat ?? 0); this.E.push(o.emit ?? 0);
    } else { const t = o.uv ? o.uv(x, y, z, nx, ny, nz, i) : [0, 0]; this.UV.push(t[0], t[1]); }
  }
  /** add a patch {P,N,I}. opts: mirror, offset (along normal), depth(i)->extra offset, flip, color/rough/metal/pat/emit or uv() */
  add(pt, o = {}) {
    const base = this.P.length / 3, mx = o.mirror ? -1 : 1, n = pt.P.length / 3, fl = o.flip ? -1 : 1;
    for (let i = 0; i < n; i++) {
      let nx = pt.N[3 * i] * mx, ny = pt.N[3 * i + 1], nz = pt.N[3 * i + 2];
      const off = (o.offset || 0) + (o.depth ? o.depth(i) : 0);
      const x = pt.P[3 * i] * mx + nx * off, y = pt.P[3 * i + 1] + ny * off, z = pt.P[3 * i + 2] + nz * off;
      this.P.push(x, y, z); this.N.push(nx * fl, ny * fl, nz * fl);
      this._attr(o, x, y, z, nx * fl, ny * fl, nz * fl, i);
    }
    const rev = !!o.mirror !== !!o.flip;
    for (let k = 0; k < pt.I.length; k += 3) {
      const a = base + pt.I[k], b = base + pt.I[k + 1], c = base + pt.I[k + 2];
      if (rev) this.I.push(a, c, b); else this.I.push(a, b, c);
    }
    return this;
  }
  /** add both sides */
  both(pt, o = {}) { this.add(pt, o); return this.add(pt, {...o, mirror: true}); }
  /** add a THREE geometry transformed by matrix */
  geo(g, m, o = {}) {
    const p = g.attributes.position, nr = g.attributes.normal, base = this.P.length / 3, det = m.determinant() < 0;
    _nm.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(m); _nn.fromBufferAttribute(nr, i).applyMatrix3(_nm).normalize();
      this.P.push(_v.x, _v.y, _v.z); this.N.push(_nn.x, _nn.y, _nn.z);
      this._attr(o, _v.x, _v.y, _v.z, _nn.x, _nn.y, _nn.z, i);
    }
    const idx = g.index, n = idx ? idx.count : p.count;
    for (let k = 0; k < n; k += 3) {
      const a = base + (idx ? idx.getX(k) : k), b = base + (idx ? idx.getX(k + 1) : k + 1), c = base + (idx ? idx.getX(k + 2) : k + 2);
      if (det) this.I.push(a, c, b); else this.I.push(a, b, c);
    }
    return this;
  }
  box(w, h, d, r, m, o) { return this.geo(rbox(w, h, d, r), m, o); }
  cyl(r0, r1, h, seg, m, o, open = false) { return this.geo(new THREE.CylinderGeometry(r0, r1, h, seg, 1, open), m, o); }
  sphere(r, m, o, ws = 16, hs = 12) { return this.geo(new THREE.SphereGeometry(r, ws, hs), m, o); }
  torus(r, t, m, o, rs = 6, ts = 24, arc = Math.PI * 2) { return this.geo(new THREE.TorusGeometry(r, t, rs, ts, arc), m, o); }
  /** flat ribbon lying on a surface along a polyline */
  ribbon(line, width, offset, o = {}) {
    const {p, n, closed} = line, m = p.length;
    if (m < 2) return this;
    const rows = [[], []];
    const t = V3(), side = V3();
    for (let i = 0; i < m; i++) {
      t.subVectors(p[closed ? (i + 1) % m : Math.min(m - 1, i + 1)], p[closed ? (i + m - 1) % m : Math.max(0, i - 1)]).normalize();
      side.crossVectors(n[i], t).normalize().multiplyScalar(width / 2);
      const c = p[i].clone().addScaledVector(n[i], offset);
      rows[0].push(c.clone().sub(side)); rows[1].push(c.clone().add(side));
    }
    const P = [], N = [], I = [];
    for (let i = 0; i < m; i++) for (let k = 0; k < 2; k++) { const q = rows[k][i]; P.push(q.x, q.y, q.z); N.push(n[i].x, n[i].y, n[i].z); }
    const last = closed ? m : m - 1;
    for (let i = 0; i < last; i++) {
      const a = 2 * i, b = 2 * i + 1, c = 2 * ((i + 1) % m), d = c + 1;
      t.subVectors(rows[0][(i + 1) % m], rows[0][i]); side.subVectors(rows[1][i], rows[0][i]); t.cross(side);
      if (t.dot(n[i]) >= 0) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c);
    }
    return this.add({P, N, I}, o);
  }
  /** wall from a polyline towards -normal*depth (or along dir). faces both ways are not doubled; flip to choose */
  wall(line, depth, o = {}, dir = null) {
    const {p, n, closed} = line, m = p.length;
    if (m < 2) return this;
    const cols = closed ? [...p.keys(), 0] : [...p.keys()];
    const rows = [cols.map(i => p[i]), cols.map(i => p[i].clone().addScaledVector(dir || n[i], dir ? depth : -depth))];
    return this.add(loft(rows, {flip: !!o.inward}), {...o, flip: false});
  }
  tube(path, radius, o = {}, radial = 6, closed = false) { return this.add(tubePatch(path, radius, radial, closed), o); }
  toGeometry(offset) {
    const g = new THREE.BufferGeometry();
    g.setIndex(this.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    if (this.kind === 'uber') {
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
      g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.S, 3));
      g.setAttribute('aEmit', new THREE.Float32BufferAttribute(this.E, 1));
    } else g.setAttribute('uv', new THREE.Float32BufferAttribute(this.UV, 2));
    if (offset) g.translate(offset.x, offset.y, offset.z);
    g.computeBoundingSphere();
    return g;
  }
}
const _box = new Map();
export function rbox(w, h, d, r = 0, seg = 2) {
  const k = [w, h, d, r, seg].join();
  let g = _box.get(k);
  if (!g) { g = r > 0 ? new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)) : new THREE.BoxGeometry(w, h, d); _box.set(k, g); }
  return g;
}
export function tubePatch(path, radius, radial = 6, closed = false) {
  const n = path.length, rows = [], T = V3(), U = V3(), W = V3(), prevU = V3();
  for (let i = 0; i < n; i++) {
    T.subVectors(path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], path[closed ? (i + n - 1) % n : Math.max(0, i - 1)]).normalize();
    if (!i) { U.set(0, 1, 0); if (Math.abs(T.y) > .9) U.set(1, 0, 0); } else U.copy(prevU);
    U.addScaledVector(T, -U.dot(T)).normalize(); prevU.copy(U); W.crossVectors(T, U);
    const r = typeof radius === 'function' ? radius(i / (n - 1)) : radius, row = [];
    for (let k = 0; k < radial; k++) { const a = k / radial * Math.PI * 2; row.push(path[i].clone().addScaledVector(U, Math.cos(a) * r).addScaledVector(W, Math.sin(a) * r)); }
    rows.push(row);
  }
  const pt = loft(rows, {closeU: true, closeV: closed});
  // outward normals
  const q = V3();
  for (let i = 0; i < pt.P.length / 3; i++) {
    const r = Math.round(pt.Q[2 * i + 1] * (closed ? n : n - 1)) % n;
    q.set(pt.P[3 * i] - path[r].x, pt.P[3 * i + 1] - path[r].y, pt.P[3 * i + 2] - path[r].z);
    if (q.x * pt.N[3 * i] + q.y * pt.N[3 * i + 1] + q.z * pt.N[3 * i + 2] < 0) { pt.N[3 * i] *= -1; pt.N[3 * i + 1] *= -1; pt.N[3 * i + 2] *= -1; }
  }
  orient(pt);
  return pt;
}
/** make triangle winding agree with stored normals */
export function orient(pt) {
  const {P, N, I} = pt, a = V3(), b = V3();
  for (let k = 0; k < I.length; k += 3) {
    const x = I[k], y = I[k + 1], z = I[k + 2];
    a.set(P[3 * y] - P[3 * x], P[3 * y + 1] - P[3 * x + 1], P[3 * y + 2] - P[3 * x + 2]);
    b.set(P[3 * z] - P[3 * x], P[3 * z + 1] - P[3 * x + 1], P[3 * z + 2] - P[3 * x + 2]);
    a.cross(b);
    if (a.x * (N[3 * x] + N[3 * y] + N[3 * z]) + a.y * (N[3 * x + 1] + N[3 * y + 1] + N[3 * z + 1]) + a.z * (N[3 * x + 2] + N[3 * y + 2] + N[3 * z + 2]) < 0) { I[k + 1] = z; I[k + 2] = y; }
  }
  return pt;
}
/** flip a patch if most normals point towards the reference point */
export function outward(pt, ref) {
  let s = 0;
  for (let i = 0; i < pt.P.length; i += 3) s += (pt.P[i] - ref.x) * pt.N[i] + (pt.P[i + 1] - ref.y) * pt.N[i + 1] + (pt.P[i + 2] - ref.z) * pt.N[i + 2];
  if (s < 0) { for (let i = 0; i < pt.N.length; i++) pt.N[i] = -pt.N[i]; for (let k = 0; k < pt.I.length; k += 3) { const t = pt.I[k + 1]; pt.I[k + 1] = pt.I[k + 2]; pt.I[k + 2] = t; } }
  return pt;
}
/** smooth polyline through points (Catmull-Rom) */
export function spline(pts, n = 24, closed = false) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => V3(...p)), closed, 'centripetal');
  return Array.from({length: closed ? n : n + 1}, (_, i) => c.getPoint(i / n));
}
/** bent tube: straight runs with small radius bends */
export function bent(pts, r = .06) {
  const P = pts.map(p => V3(...p)), out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1].clone().sub(P[i]), b = P[i + 1].clone().sub(P[i]), la = a.length(), lb = b.length(), k = Math.min(r, la / 2, lb / 2);
    const s = P[i].clone().addScaledVector(a, k / la), e = P[i].clone().addScaledVector(b, k / lb);
    for (let t = 0; t <= 4; t++) { const u = t / 4; out.push(s.clone().multiplyScalar((1 - u) * (1 - u)).addScaledVector(P[i], 2 * u * (1 - u)).addScaledVector(e, u * u)); }
  }
  out.push(P[P.length - 1]);
  return out;
}
/** bevelled extruded plate. axis 'x': outline is (z,y) at x=at; 'y': (x,z) at y=at; 'z': (x,y) at z=at */
export function plate(outline, thick, axis, at, bevel = .004, holes = []) {
  const sh = new THREE.Shape(outline.map(p => new THREE.Vector2(p[0], p[1])));
  for (const h of holes) sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
  const b = Math.min(bevel, thick * .45);
  let g = new THREE.ExtrudeGeometry(sh, {depth: thick - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, steps: 1, curveSegments: 8});
  g.translate(0, 0, b - thick / 2);
  const m = new THREE.Matrix4();
  if (axis === 'x') m.makeBasis(V3(0, 0, 1), V3(0, 1, 0), V3(-1, 0, 0)).setPosition(at, 0, 0);
  else if (axis === 'y') m.makeBasis(V3(1, 0, 0), V3(0, 0, 1), V3(0, -1, 0)).setPosition(0, at, 0);
  else m.makeTranslation(0, 0, at);
  g.applyMatrix4(m);
  g = toCreasedNormals(g, .7);
  return g;
}
export const I4 = new THREE.Matrix4();

// ---------------------------------------------------------------- materials
export function carUniforms() {
  return {uDirt: {value: 0}, uSnowOn: {value: 0}, uWetC: {value: 0}, uSpd: {value: 0}, uFlow: {value: 0}, uCgH: {value: .45}, uZf: {value: 1}, uZr: {value: -1},
    uEmit: {value: new Float32Array(16)}, uCrack: {value: 0},
    uWip: {value: new THREE.Vector4(0, 0, .5, 0)}, uWsO: {value: V3()}, uWsU: {value: V3(1, 0, 0)}, uWsV: {value: V3(0, 1, 0)}, uPiv: {value: new THREE.Vector4()}, uArc: {value: new THREE.Vector2(.1, 1.9)}};
}
const CW_VS = `{ vec3 cp=transformed, cn=objectNormal;
#ifdef USE_INSTANCING
 cp=(instanceMatrix*vec4(cp,1.)).xyz; cn=mat3(instanceMatrix)*cn;
#endif
 vCwP=cp; vCwO=cn; vCwN=normalize(mat3(modelMatrix)*cn); }`;
const CW_PARS = `
uniform float uDirt,uSnowOn,uWetC,uSpd,uFlow,uCgH,uZf,uZr;
varying vec3 vCwP,vCwN,vCwO;
float cwH(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float cwN(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(cwH(i),cwH(i+vec3(1,0,0)),f.x),mix(cwH(i+vec3(0,1,0)),cwH(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(cwH(i+vec3(0,0,1)),cwH(i+vec3(1,0,1)),f.x),mix(cwH(i+vec3(0,1,1)),cwH(i+vec3(1,1,1)),f.x),f.y),f.z);}
float cwDirtM=0.,cwSnowM=0.,cwMudH=0.;
// water beads: returns height (m), cells of size c
float cwBead(vec2 p,float dens){vec2 i=floor(p),f=fract(p)-.5;float r=cwH(vec3(i,1.));if(r>dens)return 0.;
 f-=(vec2(cwH(vec3(i,2.)),cwH(vec3(i,3.)))-.5)*.45;float rad=.13+.2*cwH(vec3(i,4.));float d=dot(f,f)/(rad*rad);return d<1.?sqrt(1.-d)*rad:0.;}
float cwDrops(vec3 P,vec3 n,float dens){vec3 an=abs(n);vec2 q=an.y>.62?P.xz:(an.x>.62?P.zy:P.xy);
 if(an.y>.62)q.y+=uFlow*.35; else if(an.x>.62)q.x+=uFlow*.6;
 vec2 st=vec2(1.,mix(1.,.45,clamp(uSpd/22.,0.,1.)*step(an.y,.62)));
 if(an.x>.62)st=st.yx;
 return (cwBead(q*st*62.,dens*.5)/62.+cwBead(q*st*131.+17.,dens*.6)/131.);}
vec3 cwBump(vec3 sp,vec3 n,float h,float fd){vec3 sx=dFdx(sp),sy=dFdy(sp);vec3 r1=cross(sy,n),r2=cross(n,sx);float det=dot(sx,r1)*fd;
 vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(det)*n-g);}
`;
const CW_DIRT = `
 vec3 cwP=vCwP; float cwHt=cwP.y+uCgH;
 if(uDirt>.001){
  float low=smoothstep(1.02,.2,cwHt);
  float sp=max(exp(-pow((cwP.z-(uZf-.52))*2.5,2.)),exp(-pow((cwP.z-(uZr-.45))*2.3,2.)))*smoothstep(1.12,.28,cwHt);
  float rr=smoothstep(.25,.85,-normalize(vCwO).z)*smoothstep(1.5,.55,cwHt);
  float n1=cwN(cwP*vec3(8.,12.,3.)),n2=cwN(cwP*vec3(29.,37.,13.)),ks=min(1.,uDirt*3.);
  float amt=uDirt*(.16+.85*low+.75*sp+.7*rr);
  float dust=smoothstep(.22,1.02,amt*1.1+((n1-.5)*.55+(n2-.5)*.3)*ks);
  float n3=cwN(cwP*vec3(44.,44.,27.));
  float spl=smoothstep(.0,.07,n3*(.62+.42*n1)-(1.04-amt*.44))*ks;
  cwDirtM=clamp(dust*(.82+.14*n2)+spl,0.,1.); cwMudH=spl*.0035+dust*n2*.0012;
  vec3 dc=mix(vec3(.235,.172,.1),vec3(.068,.047,.029),clamp(uWetC*1.15+spl*.55,0.,1.))*(.72+.56*n2);
  diffuseColor.rgb=mix(diffuseColor.rgb,dc,cwDirtM);
 }
 if(uSnowOn>.001){
  float n=cwN(cwP*6.5)*.62+cwN(cwP*24.)*.38;
  float cv=normalize(vCwN).y*.72+n*.48;
  float s=smoothstep(1.08-uSnowOn*.62,1.16-uSnowOn*.56,cv);
  s=max(s,smoothstep(.52,.7,n)*smoothstep(.58,.18,cwHt)*smoothstep(0.,.5,uSnowOn));
  cwSnowM=s; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.83,.9)*(.9+.14*cwN(cwP*90.)),s); cwMudH+=s*(n*.006);
 }`;
const CW_NORMAL = `
 {
  float wetk=uWetC*(1.-cwDirtM)*(1.-cwSnowM);
  float fade=smoothstep(14.,4.,length(vViewPosition));
  float h=cwMudH;
  if(wetk>.02&&fade>0.) h+=cwDrops(vCwP,normalize(vCwO),wetk*.85)*.55;
  if(h!=0.||wetk>.02||cwDirtM>.0){ normal=cwBump(-vViewPosition,normal,h*fade,faceDirection);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=cwBump(-vViewPosition,clearcoatNormal,h*fade,faceDirection);
  #endif
  }
 }`;

/** install car shader features. o: {paint, uber, wx (weather), inst} */
export function carShader(mat, U, o = {}) {
  const key = 'car' + (o.paint ? 'P' : '') + (o.uber ? 'U' : '') + (o.wx ? 'W' : '') + (o.glass ? 'G' + o.glass : '') + (o.tyre ? 'T' : '') + (o.cab ? 'I' : '');
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    let vs = sh.vertexShader, fs = sh.fragmentShader;
    vs = vs.replace('#include <common>', `#include <common>\nvarying vec3 vCwP,vCwN,vCwO;${o.uber ? '\nattribute vec3 aSurf;attribute float aEmit;varying vec3 vSurf;varying float vEmit;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${CW_VS}${o.uber ? '\nvSurf=aSurf;vEmit=aEmit;' : ''}`);
    let pars = CW_PARS, color = '', rm = '', metal = '', norm = '', phys = '', emis = '';
    if (o.uber) {
      pars += 'varying vec3 vSurf;varying float vEmit;uniform float uEmit[16];';
      color += `
 int pat=int(vSurf.z+.5); vec3 pn=abs(normalize(vCwO));
 vec2 pq=pn.y>.62?vCwP.xz:(pn.x>.62?vCwP.zy:vCwP.xy);
 if(pat==1){vec2 q=pq*190.;float tw=step(2.,mod(floor(q.x)+floor(q.y),4.));float aa=smoothstep(9.,2.,length(vViewPosition));diffuseColor.rgb*=mix(1.,mix(.55,1.75,tw),aa);}
 else if(pat==2){vec2 q=pq*62.;q.x+=.5*mod(floor(q.y),2.);vec2 f=fract(q)-.5;float aa=smoothstep(11.,3.,length(vViewPosition));diffuseColor.rgb*=mix(.62,smoothstep(.27,.36,length(f))*.9+.1,aa);}
 else if(pat==3){diffuseColor.rgb*=.8+.4*cwN(vec3(pq*420.,0.));}
 else if(pat==5){diffuseColor.rgb*=.86+.28*cwN(vec3(pq*160.,0.));}`;
      rm += 'roughnessFactor=vSurf.x; if(int(vSurf.z+.5)==1) roughnessFactor*=.85+.3*cwN(vCwP*40.);';
      metal += 'metalnessFactor=vSurf.y;';
      norm += `if(int(vSurf.z+.5)==4){vec3 fl=vec3(sin(vCwP.x*520.),sin(vCwP.y*260.)*.35,0.);normal=normalize(normal+fl*.16);}`;
      emis += 'int ch=int(vEmit+.5); if(ch>0) totalEmissiveRadiance+=vColor.rgb*uEmit[ch];';
    }
    if (o.cab) {
      pars += 'float tIn=0.;vec4 tG=vec4(.5);' + CAB_PARS + TRIM_GRAIN;
      rm += `
 if(vSurf.y<.5&&vSurf.x>.48&&int(vSurf.z+.5)!=1){tIn=smoothstep(2.6,.7,length(vViewPosition));if(tIn>.01){float fl=smoothstep(.72,.88,vSurf.x);tG=trimGrain(vCwP,vCwO,mix(9.,15.,fl));diffuseColor.rgb*=mix(1.,.62+.62*tG.b,tIn);tIn*=mix(1.5,2.2,fl);}}`;
      norm += `if(tIn>.01){vec2 g=(tG.xy-.5)*tIn;vec3 u1=normalize(abs(normal.y)<.9?cross(normal,vec3(0.,1.,0.)):cross(normal,vec3(1.,0.,0.))),u2=cross(normal,u1);normal=normalize(normal-u1*g.x-u2*g.y);}`;
    }
    if (o.paint) {
      color += `
 float cwSil=1.-smoothstep(.035,.09,distance(diffuseColor.rgb,vec3(.485,.527,.591)));`;
      metal += 'metalnessFactor=mix(metalnessFactor,.75,cwSil);';
      rm += 'roughnessFactor=mix(roughnessFactor,.27,cwSil);';
      norm += `if(cwSil>.01){vec3 q=floor(vCwP*700.);vec3 fk=vec3(cwH(q),cwH(q+7.),cwH(q+13.))-.5;normal=normalize(normal+fk*.22*cwSil*smoothstep(6.,1.5,length(vViewPosition)));}`;
    }
    if (o.wx) {
      color += CW_DIRT + '\n diffuseColor.rgb*=1.-.16*uWetC*(1.-cwSnowM);';
      rm += `\n roughnessFactor=mix(roughnessFactor,mix(.94,.42,uWetC),cwDirtM); roughnessFactor=mix(roughnessFactor,roughnessFactor*.45,uWetC*(1.-cwDirtM)); roughnessFactor=mix(roughnessFactor,.72,cwSnowM);`;
      metal += 'metalnessFactor*=1.-max(cwDirtM,cwSnowM);';
      norm += CW_NORMAL;
      phys += `
#ifdef USE_CLEARCOAT
 material.clearcoat*=1.-max(cwDirtM*(1.-.45*uWetC),cwSnowM);
 material.clearcoatRoughness=mix(material.clearcoatRoughness,.015,uWetC);
#endif`;
    }
    fs = fs.replace('#include <common>', `#include <common>\n${pars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{}\n${color}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${rm}\n${metal}`)
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>\n${norm}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emis}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${phys}`);
    if (o.cab) fs = fs.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse=cabAmb(reflectedLight.indirectDiffuse,normal)+diffuseColor.rgb*(1.-metalnessFactor*.6)*cabGlow(-vViewPosition,normal);reflectedLight.indirectSpecular*=.36;if(vSurf.x>.72&&vSurf.y<.2)reflectedLight.directSpecular*=.22;');
    sh.vertexShader = vs; sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** premultiplied see-through glass: reflections stay bright, dirt/water/snow and wiper sweep on top */
export function glassMaterial(U, {lens = false, tint = 0x0b1216, opacity = .3} = {}) {
  const m = new THREE.MeshPhysicalMaterial({color: tint, roughness: lens ? .02 : .012, metalness: 0, transparent: true, opacity, depthWrite: false, side: lens ? THREE.FrontSide : THREE.DoubleSide, envMapIntensity: 1.25});
  m.forceSinglePass = true;
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, lens ? {} : cabUniforms());
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCwP,vCwN,vCwO;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + CW_VS);
    const body = lens ? `
 { float fl=sin(vCwP.x*430.)*.5+sin(vCwP.x*430.*.31+1.7)*.2; normal=normalize(normal+vec3(fl*.13,0.,0.)); }` : `
 {
  vec3 on=normalize(vCwO),gn=abs(normalize(cross(dFdx(vCwP),dFdy(vCwP)))); wsMask=step(gn.x,.62)*step(0.,vCwP.z)*step(uWsO.y-.05,vCwP.y)*step(uWsO.z-.62,vCwP.z);
  float wiped=1., swept=0.;
  if(wsMask>.5){ vec2 q=vec2(dot(vCwP-uWsO,uWsU),dot(vCwP-uWsO,uWsV));
   for(int k=0;k<2;k++){ vec2 d=q-(k==0?uPiv.xy:uPiv.zw); float r=length(d), a=atan(d.y,d.x);
    if(r>.09&&r<uWip.z&&a>uArc.x&&a<uArc.y){ swept=1.; float ph=acos(clamp(1.-2.*(a-uArc.x)/(uArc.y-uArc.x),-1.,1.))/6.2831853;
     float since=min(fract(uWip.x-ph),fract(uWip.x+ph)); if(uWip.y>.5) wiped=min(wiped,smoothstep(0.,.55,since)); } } }
  vec3 P=vCwP; float ht=P.y+uCgH;
  float n1=cwN(P*vec3(7.,9.,4.)), n2=cwN(P*31.);
  float dirt=uDirt*clamp(smoothstep(1.55,.95,ht)*.5+smoothstep(.2,.8,-on.z)*.75+(n1-.5)*.55+(n2-.5)*.35,0.,1.);
  dirt*=1.-swept*.8;
  float drops=0.; { vec2 pq=wsMask>.5?vec2(-dot(vCwP-uWsO,uWsU),dot(vCwP-uWsO,uWsV)):gn.x<.62?vec2(vCwP.x,vCwP.y):vec2(vCwP.z,vCwP.y); gBd=beads(pq,1.,wsMask>.5?1.:gn.x<.62?.5:0.); }
  float sn=0.; if(uSnowOn>.01) sn=smoothstep(1.05-uSnowOn*.55,1.2-uSnowOn*.5,normalize(vCwN).y*.6+n1*.45+n2*.15)*(1.-swept*.92);
  cwA=clamp(dirt*.85+drops*.15+sn*.95,0.,1.);
  cwCol=mix(mix(vec3(.2,.15,.09),vec3(.06,.042,.026),uWetC),vec3(.55,.66,.75),drops/(drops+dirt+1e-4));
  cwCol=mix(cwCol,vec3(.8,.85,.92),sn);
 }`;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + CW_PARS + 'uniform vec4 uWip,uPiv;uniform vec2 uArc;uniform vec3 uWsO,uWsU,uWsV;uniform float uCrack;float cwA=0.,wsMask=0.;vec3 cwCol=vec3(0.),gBd=vec3(0.);' + (lens ? '' : BEADS))
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + body)
      .replace('#include <opaque_fragment>', lens ? `
 gl_FragColor=vec4(totalDiffuse*diffuseColor.a+totalSpecular*1.15,diffuseColor.a);` : `
 {
  float ck=0.;
  if(uCrack>.01&&wsMask>.5){ vec2 c=vec2(vCwP.x+.16,vCwP.y-uWsO.y-.17); float r=length(c), a=atan(c.y,c.x);
   float ray=smoothstep(.03,.0,abs(fract(a*2.7+cwN(vec3(r*23.,a*3.,0.))*.35)-.5)*r)*step(r,uCrack*(.35+.45*cwH(vec3(floor(a*2.7+.5),1.,2.))));
   float ring=smoothstep(.004,.0,abs(fract(r*17.+cwN(vec3(a*5.,r*9.,3.))*.7)-.5)/17.)*step(r,uCrack*.22);
   ck=max(ray,ring)*.85; }
  float a=clamp(diffuseColor.a+cwA*(1.-diffuseColor.a)+ck,0.,1.);
  vec3 lit=cwCol*min(totalDiffuse/max(diffuseColor.rgb,vec3(.002)),vec3(3.));
  if(gl_FrontFacing) gl_FragColor=vec4(totalDiffuse*diffuseColor.a*(1.-cwA)+lit*cwA+totalSpecular*(1.-cwA*.8)+vec3(.55,.6,.65)*ck,a);
  else { float b=clamp(cwA*.55+ck,0.,1.); gl_FragColor=vec4(lit*b*.6+vec3(.5)*ck,b); }
  if(gBd.z>.004){vec4 b=beadCol(gBd);gl_FragColor=gl_FragColor*(1.-b.a)+b;}
  if(gIce>.02){vec4 b=iceCol(gIce);gl_FragColor=gl_FragColor*(1.-b.a)+b;}
 }`);
  };
  m.customProgramCacheKey = () => lens ? 'carLens' : 'carGlass';
  return m;
}

// ---------------------------------------------------------------- canvases and livery atlas
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export function canvasTex(c, {srgb = true, repeat = false, aniso = 8} = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
export const FONT = '"Arial Narrow","Arial","Microsoft YaHei",sans-serif', CN = '"Microsoft YaHei","SimHei",sans-serif';
/** 2D drawing in metres on one view of the atlas */
class View {
  constructor(g, map, S, rect) { Object.assign(this, {g, map, S, rect}); }
  begin() { const g = this.g; g.save(); g.beginPath(); g.rect(...this.rect); g.clip(); return g; }
  fill(c) { const g = this.begin(); g.fillStyle = c; g.fillRect(...this.rect); g.restore(); return this; }
  poly(pts, c, stroke, sw = .01) {
    const g = this.begin(); g.beginPath();
    pts.forEach((p, i) => { const [x, y] = this.map(p[0], p[1]); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.closePath(); if (c) { g.fillStyle = c; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = sw * this.S; g.lineJoin = 'round'; g.stroke(); }
    g.restore(); return this;
  }
  line(pts, c, w) {
    const g = this.begin(); g.beginPath(); pts.forEach((p, i) => { const [x, y] = this.map(p[0], p[1]); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.strokeStyle = c; g.lineWidth = w * this.S; g.lineCap = 'butt'; g.lineJoin = 'round'; g.stroke(); g.restore(); return this;
  }
  disc(a, b, r, c, stroke, sw = .01) {
    const g = this.begin(), [x, y] = this.map(a, b); g.beginPath(); g.arc(x, y, r * this.S, 0, Math.PI * 2);
    if (c) { g.fillStyle = c; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = sw * this.S; g.stroke(); } g.restore(); return this;
  }
  /** centred text; h = cap height in metres, w = max width in metres */
  text(str, a, b, h, c, {font = FONT, weight = 900, italic = false, w, rot = 0, stroke, sw = .012, box, pad = .025, spacing = 0} = {}) {
    const g = this.begin(), [x, y] = this.map(a, b), px = h * this.S * 1.38;
    g.translate(x, y); g.rotate(rot);
    g.font = `${italic ? 'italic ' : ''}${weight} ${px}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (spacing) g.letterSpacing = spacing * this.S + 'px';
    let sx = 1; const m = g.measureText(str).width; if (w && m > w * this.S) sx = w * this.S / m;
    g.scale(sx, 1);
    if (box) { g.fillStyle = box; const bw = m + pad * 2 * this.S / sx, bh = h * this.S + pad * 2 * this.S; g.fillRect(-bw / 2, -bh / 2, bw, bh); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = sw * this.S * 2; g.lineJoin = 'round'; g.strokeText(str, 0, 0); }
    g.fillStyle = c; g.fillText(str, 0, px * .03); g.restore(); return this;
  }
  /** draw with a local transform in metres centred at (a,b): y up */
  local(a, b, fn, {rot = 0, sx = 1} = {}) { const g = this.begin(), [x, y] = this.map(a, b); g.translate(x, y); g.rotate(rot); g.scale(this.S * sx, -this.S); fn(g); g.restore(); return this; }
}
export class Livery {
  constructor({z0 = -2.25, z1 = 2.25, yTop = 1.45, xMax = .98} = {}) {
    const W = 2048, S = W / (z1 - z0), sh = Math.ceil(yTop * S), th = Math.ceil(2 * xMax * S), fw = Math.ceil(2 * xMax * S);
    const H = 2 * sh + th + sh + 64;
    Object.assign(this, {W, H, S, z0, z1, yTop, xMax, sh, th, fw});
    this.canvas = canvas(W, H); const g = this.g = this.canvas.getContext('2d');
    const mk = (map, rect) => new View(g, map, S, rect);
    this.L = mk((z, y) => [(z1 - z) * S, (yTop - y) * S], [0, 0, W, sh]);
    this.R = mk((z, y) => [(z - z0) * S, sh + (yTop - y) * S], [0, sh, W, sh]);
    this.T = mk((z, x) => [(z - z0) * S, 2 * sh + (xMax - x) * S], [0, 2 * sh, W, th]);
    this.F = mk((x, y) => [(x + xMax) * S, 2 * sh + th + (yTop - y) * S], [0, 2 * sh + th, fw, sh]);
    this.B = mk((x, y) => [1024 + (xMax - x) * S, 2 * sh + th + (yTop - y) * S], [1024, 2 * sh + th, fw, sh]);
    this.sw = new Map();
  }
  sides(fn) { fn(this.L, 1); fn(this.R, -1); return this; }
  /** uv for a car point in design coords for a view key */
  uv(view, x, y, z) {
    const p = view === 'side' ? (x >= 0 ? this.L : this.R).map(z, y) : view === 'top' ? this.T.map(z, x) : view === 'front' ? this.F.map(x, y) : this.B.map(x, y);
    return [p[0] / this.W, 1 - p[1] / this.H];
  }
  /** uv of a flat colour swatch */
  swatch(color) {
    let u = this.sw.get(color);
    if (!u) {
      const i = this.sw.size, x = i * 64, y = this.H - 64; this.g.fillStyle = color; this.g.fillRect(x, y, 64, 64);
      u = [(x + 32) / this.W, 1 - (y + 32) / this.H]; this.sw.set(color, u);
    }
    return u;
  }
}

// ---------------------------------------------------------------- wheels
/** surface of revolution about +x from [x,r] profile */
export function lathe(profile, seg = 48, crease) {
  const rows = profile.map(([x, r]) => Array.from({length: seg}, (_, i) => { const a = i / seg * Math.PI * 2; return V3(x, r * Math.cos(a), r * Math.sin(a)); }));
  const pt = loft(rows, {closeU: true, creaseR: crease ?? profile.map((_, i) => i)});
  return pt;
}
function tyreTexture() {
  const W = 2048, H = 256, col = canvas(W, H), hgt = canvas(W, H), g = col.getContext('2d'), h = hgt.getContext('2d');
  g.fillStyle = '#1b1b1c'; g.fillRect(0, 0, W, H); h.fillStyle = '#808080'; h.fillRect(0, 0, W, H);
  // tread (rows 77..179)
  g.fillStyle = '#131314'; g.fillRect(0, 77, W, 102);
  for (let i = 0; i < 80; i++) {
    const x = i * W / 80;
    for (const c of [g, h]) { c.strokeStyle = c === g ? '#060606' : '#404040'; c.lineWidth = 4; c.beginPath(); c.moveTo(x, 80); c.lineTo(x + 16, 108); c.moveTo(x + 14, 176); c.lineTo(x + 30, 148); c.moveTo(x + 6, 118); c.lineTo(x + 6, 138); c.stroke(); }
  }
  const side = (top, dir) => { // outer: top rows 0..77, inner: 179..256
    for (const [c, ring] of [[g, '#232325'], [h, '#b0b0b0']]) { c.fillStyle = ring; c.fillRect(0, top + (dir > 0 ? 60 : 14), W, 3); c.fillRect(0, top + (dir > 0 ? 8 : 66), W, 2); }
    for (let k = 0; k < 2; k++) {
      const x = k * W / 2;
      for (const c of [g, h]) {
        c.save(); c.translate(x + 240, top + 37); c.scale(1.35, 1); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = c === g ? '#d9d7cf' : '#d0d0d0'; c.font = `900 38px ${FONT}`; c.fillText('TIANSHAN', 0, 0); c.restore();
        c.save(); c.translate(x + 700, top + 37); c.scale(1.3, 1); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = c === g ? '#e3b62a' : '#c8c8c8'; c.font = `italic 900 26px ${FONT}`; c.fillText('YULDUZ RS-R', 0, 0); c.restore();
      }
      g.fillStyle = '#5c5c5e'; g.font = `700 13px ${FONT}`; g.textAlign = 'center'; g.fillText('215/65 R15  M+S  铁力买提', x + 470, top + 52);
    }
  };
  side(0, 1); side(179, -1);
  const d = h.getImageData(0, 0, W, H).data, out = canvas(W, H), o = out.getContext('2d'), img = o.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const at = (a, b) => d[4 * (clamp(b, 0, H - 1) * W + ((a + W) % W))] / 255;
    const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2, dy = (at(x, y - 1) - at(x, y + 1)) * 2.2, l = Math.hypot(dx, dy, 1), p = 4 * (y * W + x);
    img.data[p] = 128 - 127 * dx / l; img.data[p + 1] = 128 - 127 * dy / l; img.data[p + 2] = 128 + 127 / l; img.data[p + 3] = 255;
  }
  o.putImageData(img, 0, 0);
  return {map: canvasTex(col, {repeat: true}), normalMap: canvasTex(out, {srgb: false, repeat: true})};
}
function tyreGeometry(R, w, rimR, seg = 54) {
  const h = w / 2, H = R - rimR, P = [];
  const sideV = r => (r - rimR) / H;
  const inner = [[-.84, rimR - .004], [-.98, rimR + .012], [-1.08, rimR + .4 * H], [-1.075, rimR + .66 * H], [-1.02, R - .024], [-.94, R - .01]];
  for (const [x, r] of inner) P.push([x * h, r, .3 * sideV(r), 0]);
  P.push([-.86 * h, R - .003, .3, 0]);
  const tread = [-.86, -.7, -.52, -.38, -.33, -.28, -.12, 0, .12, .28, .33, .38, .52, .7, .86];
  for (const x of tread) P.push([x * h, R - .004 * x * x, .5 + .2 * x / .86, 1, x]);
  P.push([.86 * h, R - .003, 1, 0]);
  for (let i = inner.length - 1; i >= 0; i--) { const [x, r] = inner[i]; P.push([-x * h, r, .7 + .3 * sideV(r), 0]); }
  const pos = [], uv = [], idx = [], n = P.length, TAU = Math.PI * 2, blocks = 18;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg * TAU;
    for (const [x, r, v, tr, fx] of P) {
      let rr = r;
      if (tr) {
        const ax = Math.abs(fx), ring = ax > .3 && ax < .36 ? 1 : 0;
        const ph = ((i / seg * blocks + ax * .85 + (fx < 0 ? .5 : 0)) % 1);
        const lat = ax > .34 && ph < .2 ? 1 : 0;
        const mid = ax < .2 && ((i / seg * blocks * 2 + ax * 1.5) % 1) < .12 ? .5 : 0;
        rr -= .0085 * Math.max(ring, lat, mid);
      }
      pos.push(x, rr * Math.cos(t), rr * Math.sin(t)); uv.push(2 * 0 + 1 - i / seg, v);
    }
  }
  for (let i = 0; i < seg; i++) for (let k = 0; k < n - 1; k++) {
    const a = i * n + k, b = a + 1, c = a + n, d = c + 1;
    if (Math.abs(P[k][0] - P[k + 1][0]) < 1e-6 && Math.abs(P[k][1] - P[k + 1][1]) < 1e-6) continue;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  // outward check + seam normals
  const nr = g.attributes.normal, mid = Math.floor(n / 2);
  if (nr.getY(mid) < 0) { for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  for (let k = 0; k < n; k++) {
    const a = k, b = seg * n + k, v = V3().fromBufferAttribute(g.attributes.normal, a).add(V3().fromBufferAttribute(g.attributes.normal, b)).normalize();
    g.attributes.normal.setXYZ(a, v.x, v.y, v.z); g.attributes.normal.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}
/** one spoke: rounded trapezoid section swept from hub to rim. prof(t) -> [radius, x, halfWidth, depth] */
function spoke(mesh, ang, prof, o, steps = 8) {
  const rows = [], c = Math.cos(ang), s = Math.sin(ang);
  const q = (r, x, lat) => V3(x, r * c - lat * s, r * s + lat * c);
  for (let i = 0; i <= steps; i++) {
    const [r, x, hw, d] = prof(i / steps);
    rows.push([q(r, x - d, -hw), q(r, x - .004, -hw), q(r, x, -hw * .72), q(r, x + .002, 0), q(r, x, hw * .72), q(r, x - .004, hw), q(r, x - d, hw)]);
  }
  const pt = loft(rows, {closeU: true, creaseC: [0, 6]});
  outward(pt, q(prof(.5)[0], prof(.5)[1] - prof(.5)[3] * .6, 0));
  mesh.add(pt, o);
}
function rimMesh(style, Rr) {
  const m = new Mesh3();
  const paint = style === 'quattro' ? {color: 0xe6e7e2, rough: .32, metal: .05} : {color: 0x34383f, rough: .3, metal: .85};
  const lip = style === 'quattro' ? paint : {color: 0x7c828c, rough: .24, metal: .95};
  const dark = {color: 0x0c0c0d, rough: .7, metal: .2};
  const barrel = lathe([[-.092, Rr - .012], [-.092, Rr + .01], [-.082, Rr + .01], [-.078, Rr - .012], [.07, Rr - .014], [.076, Rr - .002]], 40, [1, 2, 3, 5]);
  m.add(barrel, {...paint, color: style === 'quattro' ? 0xcfd0cc : 0x26292e});
  m.add(lathe([[.072, Rr - .02], [.094, Rr - .008], [.098, Rr + .008], [.09, Rr + .012], [.082, Rr + .002], [.075, Rr - .002]], 40, [1, 3]), lip);
  // inner face of the barrel so the wheel is not see-through
  const inner = lathe([[.072, Rr - .02], [-.085, Rr - .018]], 40, []);
  for (let i = 0; i < inner.N.length; i++) inner.N[i] *= -1; orient(inner);
  m.add(inner, {...dark, color: 0x1a1b1e, rough: .5, metal: .6});
  if (style === 'quattro') {
    for (let k = 0; k < 5; k++) spoke(m, k / 5 * Math.PI * 2, t => [lerp(.052, Rr - .012, t), .036 + .044 * t * t, lerp(.021, .034, t * t) + (t > .9 ? (t - .9) * .16 : 0), .026], paint);
    m.add(lathe([[.052, .001], [.052, .03], [.046, .036], [.046, .07], [.036, .08], [.01, .085]], 40, [1, 2, 3, 4]), paint);
    m.add(lathe([[.0535, .001], [.0535, .022], [.05, .026]], 24, [1]), dark);
    for (let k = 0; k < 5; k++) { const a = (k + .5) / 5 * Math.PI * 2; m.cyl(.0095, .0095, .016, 10, M4(.047, .048 * Math.cos(a), .048 * Math.sin(a), 0, 0, Math.PI / 2), k < 4 ? {color: 0x35363a, rough: .35, metal: .9} : dark); }
  } else {
    for (let k = 0; k < 15; k++) spoke(m, k / 15 * Math.PI * 2, t => [lerp(.058, Rr - .012, t), .044 + .04 * Math.pow(t, 1.6), lerp(.0085, .0092, t) + (t > .86 ? (t - .86) * .045 : 0), .022], paint, 6);
    m.add(lathe([[.05, .026], [.052, .06], [.044, .074], [.015, .08]], 40, [1, 2]), paint);
    m.add(lathe([[.066, .001], [.064, .017], [.052, .027]], 24, []), {color: 0x14161a, rough: .25, metal: .6});
    // maker roundel on the centre cap
    m.torus(.0165, .0022, M4(.0665, 0, 0, 0, Math.PI / 2, 0), {color: 0xd8dde4, rough: .15, metal: 1}, 6, 24);
    for (const [z, y, a, l] of [[-.0065, .005, .42, .012], [.0065, .005, -.42, .012], [-.007, -.005, -.36, .013], [0, -.005, .36, .013], [0, -.005, -.36, .013], [.007, -.005, .36, .013]])
      m.box(.002, l, .0024, 0, M4(.067, y, z, a, 0, 0), {color: 0xd8dde4, rough: .15, metal: 1});
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; m.cyl(.008, .008, .02, 8, M4(.055, .043 * Math.cos(a), .043 * Math.sin(a), 0, 0, Math.PI / 2), {color: 0xb9bdc4, rough: .25, metal: 1}); }
  }
  m.cyl(.006, .006, .03, 8, M4(.09, Rr - .018, 0, 0, 0, Math.PI / 2), dark); // valve
  return m;
}
function discMesh(r) {
  const m = new Mesh3(), o = {color: 0x5d6066, rough: .42, metal: .9};
  for (const x of [-.052, -.03]) m.add(lathe([[x, r * .55], [x, r], [x + .008, r], [x + .008, r * .55], [x, r * .55]], 32), o);
  for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; m.box(.016, r * .4, .006, 0, M4(-.037, r * .76 * Math.cos(a), r * .76 * Math.sin(a), a, 0, 0), {color: 0x2b2c2f, rough: .7, metal: .6}); }
  m.add(lathe([[-.05, r * .56], [-.012, r * .5], [-.006, .06], [.004, .045], [.004, .001]], 32), {color: 0x2f3135, rough: .5, metal: .85});
  m.cyl(.035, .035, .08, 16, M4(-.04, 0, 0, 0, 0, Math.PI / 2), {color: 0x222325, rough: .6, metal: .7});
  return m;
}
function caliperMesh(r, color) {
  const m = new Mesh3(), rows = [];
  for (let i = 0; i <= 10; i++) {
    const a = -.55 + i * .11, c = Math.cos(a), s = Math.sin(a), q = (x, rr) => V3(x, rr * c, rr * s), e = i === 0 || i === 10 ? .012 : 0;
    rows.push([q(-.075 + e, r * .6 + e), q(.006 - e, r * .6 + e), q(.012 - e, r * .72), q(.012 - e, r * 1.08 - e), q(-.004, r * 1.14 - e), q(-.066, r * 1.14 - e), q(-.08 + e, r * 1.06), q(-.08 + e, r * .7)]);
  }
  const pt = loft(rows, {closeU: true, creaseC: [0, 1, 3, 4, 5, 6]});
  outward(pt, V3(-.035, r * .85, 0));
  m.add(pt, {color, rough: .3, metal: .25});
  for (const i of [0, 10]) { const rw = rows[i], P = [], N = [], I = [], n = V3(0, i ? -Math.sin(.55) : -Math.sin(.55), i ? Math.cos(.55) : -Math.cos(.55)); for (const p of rw) { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); } for (let k = 1; k < rw.length - 1; k++) I.push(0, k, k + 1); m.add(orient({P, N, I}), {color, rough: .3, metal: .25}); }
  for (const a of [-.25, .25]) m.cyl(.018, .018, .012, 10, M4(.014, r * .88 * Math.cos(a), r * .88 * Math.sin(a), 0, 0, Math.PI / 2), {color: 0xaaaeb4, rough: .3, metal: 1});
  return m;
}

// ---------------------------------------------------------------- cabin, crew
const BLACK = {color: 0x0d0d0e, rough: .75}, FABRIC = {color: 0x141416, rough: .92, pat: 3};
export function seat(m, x, y, z, accent = 0xb01218) {
  // back shell: lofted U sections along the height
  const sec = (t) => {
    const yy = y + .06 + t * .62, zz = z - .08 - t * .14, w = [.19, .175, .165, .2, .215, .15, .1][Math.round(t * 6)], wing = [.09, .1, .08, .09, .11, .06, .02][Math.round(t * 6)];
    return [V3(x - w, yy, zz + wing), V3(x - w - .035, yy, zz + wing - .02), V3(x - w - .03, yy, zz - .07), V3(x, yy, zz - .085), V3(x + w + .03, yy, zz - .07), V3(x + w + .035, yy, zz + wing - .02), V3(x + w, yy, zz + wing), V3(x + w * .55, yy, zz), V3(x, yy, zz - .012), V3(x - w * .55, yy, zz)];
  };
  const rows = range(0, 1, 6).map(sec), pt = loft(rows, {closeU: true, creaseC: [0, 6]});
  outward(pt, V3(x, y + .35, z - .19)); m.add(pt, FABRIC);
  const cap = sec(1); for (let i = 0; i < cap.length; i++) m.tube([cap[i], cap[(i + 1) % cap.length]], .012, {color: accent, rough: .6}, 5);
  for (const i of [0, 6]) m.tube(rows.map(r => r[i]), .011, {color: accent, rough: .6}, 5);
  // base
  m.box(.36, .09, .42, .04, M4(x, y, z + .1, -.12), FABRIC);
  for (const s of [-1, 1]) m.box(.07, .11, .4, .03, M4(x + s * .19, y + .04, z + .1, -.12), FABRIC);
  m.box(.3, .03, .34, .01, M4(x, y - .06, z + .08), {color: 0x2a2b2e, rough: .4, metal: .8});
}
export function harness(m, x, y, z, color = 0xb3141c) {
  for (const s of [-1, 1]) {
    const line = spline([[x + s * .06, y + .58, z - .2], [x + s * .085, y + .5, z - .02], [x + s * .07, y + .3, z + .065], [x + s * .045, y + .09, z + .08]], 14);
    m.ribbon({p: line, n: line.map(() => V3(0, .25, 1).normalize()), closed: false}, .05, .004, {color, rough: .7, pat: 3});
    m.box(.052, .03, .012, .004, M4(x + s * .075, y + .4, z + .045, -.25), {color: 0xc9ccd2, rough: .25, metal: 1});
  }
  m.box(.085, .07, .025, .012, M4(x, y + .1, z + .095, -.2), {color: 0x9a1016, rough: .3, metal: .6});
}
/** seated torso + legs; head goes into `head` */
export function crewMember(m, head, x, y, z, {suit = 0x1b2c5c, stripe = 0xe8e8e8, helmet = 0xf2f2ee, band = 0x17408c, eye}) {
  const sec = (yy, zz, rx, rz) => Array.from({length: 16}, (_, i) => { const a = i / 16 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), p = e => Math.sign(e) * Math.pow(Math.abs(e), .75); return V3(x + rx * p(c), yy, zz + rz * p(s)); });
  const torso = [sec(y + .06, z + .06, .12, .09), sec(y + .12, z + .03, .15, .11), sec(y + .26, z - .03, .135, .095), sec(y + .4, z - .08, .17, .11), sec(y + .5, z - .115, .2, .1), sec(y + .555, z - .13, .15, .075), sec(y + .59, z - .135, .06, .055), sec(y + .64, z - .135, .05, .05)];
  const pt = loft(torso, {closeU: true}); outward(pt, V3(x, y + .33, z - .05)); m.add(pt, {color: suit, rough: .8, pat: 3});
  for (const s of [-1, 1]) {
    m.tube(spline([[x + s * .085, y + .09, z + .06], [x + s * .12, y + .14, z + .35], [x + s * .13, y + .16, z + .44]], 8), t => .085 - .02 * t, {color: suit, rough: .8, pat: 3}, 10);
    m.tube(spline([[x + s * .13, y + .16, z + .44], [x + s * .11, y + .02, z + .68], [x + s * .09, y - .08, z + .8]], 8), t => .062 - .018 * t, {color: suit, rough: .8, pat: 3}, 8);
    m.box(.09, .07, .17, .03, M4(x + s * .09, y - .09, z + .84), BLACK);
    m.tube(spline([[x + s * .05, y + .6, z - .13], [x + s * .12, y + .545, z - .12], [x + s * .19, y + .5, z - .115]], 8), .014, {color: stripe, rough: .7}, 6);
  }
  // helmet, centred just behind the eye point
  const hx = x, hy = eye ? eye.y - .012 : y + .72, hz = eye ? eye.z - .075 : z - .12;
  const shell = M4(hx, hy + .012, hz, 0, 0, 0, .115, .123, .132);
  head.geo(new THREE.SphereGeometry(1, 24, 16), shell, {color: helmet, rough: .16, metal: .05});
  head.geo(new THREE.SphereGeometry(1, 20, 5, Math.PI / 2 - 1.05, 2.1, Math.PI / 2 - .34, .5), M4(hx, hy + .012, hz, 0, 0, 0, .1168, .125, .1342), {color: 0x0a0d12, rough: .06, metal: .55});
  head.torus(.113, .016, M4(hx, hy - .044, hz + .006, Math.PI / 2 + .12, 0, Math.PI / 2 - 1.15, 1, 1.14, 1.2), {color: helmet, rough: .2}, 6, 20, 2.3);
  head.torus(.1215, .012, M4(hx, hy + .014, hz - .004, 0, Math.PI / 2, 0, 1.02, 1.01, 1), {color: band, rough: .22, metal: .1}, 6, 30, Math.PI);
  for (const s of [-1, 1]) head.cyl(.022, .022, .014, 12, M4(hx + s * .112, hy - .005, hz - .006, 0, 0, Math.PI / 2), {color: 0x1b1d21, rough: .35, metal: .5});
  head.tube([V3(hx + .11, hy - .02, hz), V3(hx + .085, hy - .062, hz + .09), V3(hx + .02, hy - .07, hz + .13)], .005, {color: 0x0c0c0e, rough: .5}, 5);
  head.cyl(.055, .07, .05, 16, M4(hx, hy - .11, hz - .02), {color: 0x111114, rough: .5});
}
export function cage(m, paths, color = 0xd9dadd, r = .021) {
  for (const p of paths) m.tube(bent(p, .09), r, {color, rough: .35, metal: .35}, 8);
}
export function gaugeCanvas() {
  const c = canvas(512, 256), g = c.getContext('2d');
  g.fillStyle = '#08090b'; g.fillRect(0, 0, 512, 256);
  const dial = (cx, cy, R, n, label, red) => {
    g.strokeStyle = '#4a4f57'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
    g.fillStyle = '#eef2f4'; g.font = `700 ${R * .19}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i <= n * 5; i++) {
      const a = Math.PI * (.75 + 1.5 * i / (n * 5)), big = i % 5 === 0;
      g.strokeStyle = red && i / 5 >= red ? '#ff3528' : '#dfe4e8'; g.lineWidth = big ? 4 : 2;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * R * .93, cy + Math.sin(a) * R * .93); g.lineTo(cx + Math.cos(a) * R * (big ? .76 : .84), cy + Math.sin(a) * R * (big ? .76 : .84)); g.stroke();
      if (big) g.fillText(String(i / 5), cx + Math.cos(a) * R * .6, cy + Math.sin(a) * R * .6);
    }
    g.fillStyle = '#8c949c'; g.fillText(label, cx, cy + R * .42);
  };
  dial(150, 128, 112, 9, 'x1000', 8); dial(360, 100, 70, 6, 'BAR'); 
  g.fillStyle = '#0f2a18'; g.fillRect(280, 186, 200, 56); g.fillStyle = '#6dff9a'; g.font = `700 34px Consolas,monospace`; g.textAlign = 'left'; g.fillText('SS 02 G217', 290, 216);
  for (let i = 0; i < 4; i++) { g.fillStyle = ['#ff3b30', '#ffb000', '#2bd46a', '#3aa0ff'][i]; g.beginPath(); g.arc(456, 30 + i * 34, 9, 0, 7); g.fill(); }
  return c;
}
export function meshCanvas(text, {w = 512, h = 192, cell = 9, hex = false, textColor = '#e9edf2'} = {}) {
  const c = canvas(w, h), g = c.getContext('2d');
  g.strokeStyle = '#17181a'; g.lineWidth = hex ? 2.6 : 2.4;
  if (hex) for (let k = -h; k < w + h; k += cell) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + h * .7, h); g.moveTo(k, 0); g.lineTo(k - h * .7, h); g.stroke(); }
  else { for (let x = 0; x <= w; x += cell) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += cell) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }
  if (text) {
    const t = canvas(w, h), tg = t.getContext('2d');
    tg.font = `900 ${h * .46}px ${FONT}`; tg.textAlign = 'center'; tg.textBaseline = 'middle'; tg.fillStyle = textColor; tg.letterSpacing = '8px'; tg.fillText(text, w / 2, h * .5);
    tg.globalCompositeOperation = 'destination-out'; tg.fillStyle = '#000';
    for (let x = 0; x < w; x += cell) tg.fillRect(x, 0, 2, h); for (let y = 0; y < h; y += cell) tg.fillRect(0, y, w, 2);
    g.drawImage(t, 0, 0);
  }
  return c;
}

// ---------------------------------------------------------------- CarVisual runtime
let ENV = null;
/** used only when no sky module provides an environment */
function fallbackEnv(renderer) {
  if (ENV && ENV.renderer === renderer) return ENV.tex;
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 48, 24), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;void main(){vec3 n=normalize(d);float h=n.y;
      vec3 c=h>0.?mix(vec3(.95,1.,1.08),vec3(.2,.38,.72),pow(h,.55)):mix(vec3(.5,.46,.4),vec3(.09,.075,.06),pow(-h,.4));
      c+=vec3(9.,8.,6.5)*pow(max(dot(n,normalize(vec3(.45,.7,.3))),0.),600.);
      c+=vec3(.5)*smoothstep(.0,.04,h)*smoothstep(.16,.08,h)*step(.3,fract(atan(n.z,n.x)*1.9));
      gl_FragColor=vec4(c,1.);}`})));
  const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(scene, .015).texture;
  pm.dispose(); scene.children[0].geometry.dispose(); scene.children[0].material.dispose();
  ENV = {renderer, tex};
  return tex;
}
const _p = V3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _one = V3(1, 1, 1), _d = V3(), _e = V3();
const XA = V3(1, 0, 0), YA = V3(0, 1, 0), ZA = V3(0, 0, 1);

export function assemble(ctx, spec, M) {
  const off = V3(0, -spec.cgH, M.Z0), loc = (a, t = V3()) => t.set(a[0], a[1], a[2]).add(off);
  const U = carUniforms();
  U.uCgH.value = spec.cgH; U.uZf.value = spec.wheelbase * (1 - spec.weightF); U.uZr.value = -spec.wheelbase * spec.weightF;
  const geos = [], mats = [], texs = [];
  const T = t => (texs.push(t), t), MT = m => (mats.push(m), m), G = g => (geos.push(g), g);

  const maxA = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const atlas = T(canvasTex(M.livery.canvas, {aniso: maxA}));
  const paint = MT(carShader(new THREE.MeshPhysicalMaterial({map: atlas, roughness: .40, metalness: 0, specularIntensity: .40, clearcoat: 1, clearcoatRoughness: .028}), U, {paint: true, wx: true}));
  const ext = MT(carShader(new THREE.MeshStandardMaterial({vertexColors: true}), U, {uber: true, wx: true}));
  const int = MT(carShader(new THREE.MeshStandardMaterial({vertexColors: true}), {...U, ...cabUniforms()}, {uber: true, cab: true}));
  const glass = MT(glassMaterial(U));
  const lens = MT(glassMaterial(U, {lens: true, tint: 0xdfe6ea, opacity: .06}));
  const meshTex = T(canvasTex(M.meshCanvas, {aniso: maxA}));
  const grille = MT(carShader(new THREE.MeshStandardMaterial({map: meshTex, alphaTest: .45, side: THREE.DoubleSide, roughness: .42, metalness: .35}), U, {wx: true}));
  const decalTex = T(canvasTex(M.decalCanvas, {aniso: maxA}));
  const decal = MT(carShader(new THREE.MeshPhysicalMaterial({map: decalTex, alphaTest: .4, roughness: .35, clearcoat: .6, clearcoatRoughness: .08, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}), U, {wx: true}));

  const root = new THREE.Group(); root.name = 'car-' + spec.id;
  const groups = {body: new THREE.Group(), bf: new THREE.Group(), br: new THREE.Group()};
  for (const k in groups) root.add(groups[k]);
  const deform = [], glassMeshes = [];
  const addMesh = (parent, m3, mat, {cast = false, receive = true, bend = true, order = 0, name} = {}) => {
    if (!m3 || m3.empty) return null;
    const geo = G(m3.toGeometry(off)), mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.renderOrder = order; mesh.name = name || '';
    parent.add(mesh);
    if (bend) deform.push({geo, rest: geo.attributes.position.array.slice(), nrm: geo.attributes.normal.array.slice(), dirty: false});
    return mesh;
  };
  for (const k of ['body', 'bf', 'br']) {
    addMesh(groups[k], M.paint[k], paint, {cast: true, name: 'paint-' + k});
    addMesh(groups[k], M.ext[k], ext, {cast: true, name: 'trim-' + k});
    addMesh(groups[k], M.grille[k], grille, {name: 'grille-' + k});
  }
  addMesh(groups.body, M.decals, decal, {name: 'decals'});
  { const m = addMesh(groups.body, M.int, int, {bend: !!M.bendTo, name: 'cabin'}); if (m && M.bendTo) deform[deform.length - 1].n = M.bendTo * 3; }
  const head = addMesh(root, M.head, int, {bend: false, name: 'driver-head'});
  addMesh(groups.body, M.lens, lens, {receive: false, order: 2, name: 'lenses'});
  addMesh(groups.body, M.glass, glass, {receive: false, order: 3, name: 'glass'});

  // ---- wheels (instanced)
  const W = M.wheel, tyreT = tyreTexture(); T(tyreT.map); T(tyreT.normalMap);
  const tyreMat = MT(carShader(new THREE.MeshStandardMaterial({map: tyreT.map, normalMap: tyreT.normalMap, roughness: .82, metalness: 0}), U, {wx: true, tyre: true}));
  const inst = (geo, mat, n, name) => {
    const m = new THREE.InstancedMesh(G(geo), mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.name = name; root.add(m); return m;
  };
  const tyres = inst(tyreGeometry(spec.wheelR, spec.tireW, W.rimR), tyreMat, 4, 'tyres');
  const rims = inst(rimMesh(W.style, W.rimR).toGeometry(), ext, 4, 'rims');
  const discGeo = discMesh(W.discR).toGeometry(), glow = new THREE.InstancedBufferAttribute(new Float32Array(4), 1);
  glow.setUsage(THREE.DynamicDrawUsage); discGeo.setAttribute('aGlow', glow);
  const discMat = MT(new THREE.MeshStandardMaterial({vertexColors: true, roughness: .42, metalness: .85}));
  discMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;varying float vGlow;varying float vGr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow=aGlow;vGr=length(position.yz);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;varying float vGr;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float gr=vGlow*smoothstep(.075,.11,vGr); totalEmissiveRadiance+=mix(vec3(.5,.015,0.),vec3(1.,.32,.03),gr)*gr*gr*3.2;`);
  };
  discMat.customProgramCacheKey = () => 'carDisc';
  const discs = inst(discGeo, discMat, 4, 'discs');
  const calipers = inst(caliperMesh(W.discR, W.caliper).toGeometry(), ext, 4, 'calipers');
  discs.castShadow = calipers.castShadow = false;
  const restW = [0, 1, 2, 3].map(i => V3((i % 2 ? -1 : 1) * (i < 2 ? spec.trackF : spec.trackR) / 2, spec.wheelR - spec.cgH, i < 2 ? U.uZf.value : U.uZr.value));

  // ---- steering wheel, gauges, arms
  const st = M.steer, steer = new THREE.Group();
  const stGeo = G(st.mesh.toGeometry()), stMesh = new THREE.Mesh(stGeo, int);
  stMesh.receiveShadow = stMesh.castShadow = true;
  loc(st.pos, steer.position);
  const axis = V3(0, Math.sin(st.tilt), -Math.cos(st.tilt)); // towards the driver
  const stBase = new THREE.Quaternion().setFromUnitVectors(ZA, axis);
  if (axis.z < 0) stBase.setFromAxisAngle(YA, Math.PI).premultiply(_q.setFromAxisAngle(XA, st.tilt));
  steer.quaternion.copy(stBase); steer.add(stMesh); groups.body.add(steer);

  const cabin = createCabin(M.cabin); loc([0, 0, 0], cabin.group.position); groups.body.add(cabin.group); { const m = addMesh(groups.body, M.fine, int, {bend: false, name: 'cabin-fine'}); if (m) { m.visible = false; cabin.fine.push(m); } cabin.away.push(rims, discs, calipers, ...groups.br.children); } const gTex = cabin.dashTexture;
  const gMat = MT(new THREE.MeshPhysicalMaterial({map: gTex, emissiveMap: gTex, emissive: 0xffffff, color: 0x030303, emissiveIntensity: .72, roughness: .38, metalness: 0, envMapIntensity: .14, specularIntensity: .06}));
  const dash = new THREE.Group(); loc(M.gauges.pos, dash.position); dash.rotation.set(-M.gauges.tilt, Math.PI, 0, 'YXZ');
  const gPlane = new THREE.Mesh(G(new THREE.PlaneGeometry(M.gauges.w, M.gauges.w / 2)), gMat); gPlane.receiveShadow = true; dash.add(gPlane);
  const nGeo = G(new THREE.BufferGeometry());
  const R = M.gauges.w / 512 * 112;
  nGeo.setAttribute('position', new THREE.Float32BufferAttribute([-.0022, -R * .16, 0, .0022, -R * .16, 0, .0006, R * .86, 0, -.0006, R * .86, 0], 3)); nGeo.setIndex([0, 1, 2, 0, 2, 3]); nGeo.computeVertexNormals();
  const needle = new THREE.Mesh(nGeo, MT(new THREE.MeshBasicMaterial({color: 0xff4a1c})));
  needle.position.set((150 / 512 - .5) * M.gauges.w, 0, .004); dash.add(needle); groups.body.add(dash);

  const C0 = loc([0, 0, 0]), crew = createCrew(M.crew); crew.group.position.copy(C0); groups.body.add(crew.group); crew.materials.forEach(MT);
  function setArms(angle, dt = 0, car = {gear: 1}, c = null) { crew.update(dt, car, angle, c); cabin.update(dt, car, c); needle.visible = false; }

  // ---- wipers
  const wp = M.wipers, wsO = loc(wp.origin), wsU = V3(...wp.u).normalize(), wsV = V3(...wp.v).normalize(), wsN = V3().crossVectors(wsU, wsV).normalize();
  U.uWsO.value.copy(wsO); U.uWsU.value.copy(wsU); U.uWsV.value.copy(wsV);
  U.uPiv.value.set(wp.pivots[0][0], wp.pivots[0][1], wp.pivots[1][0], wp.pivots[1][1]); U.uArc.value.set(wp.a0, wp.a1); U.uWip.value.z = wp.len + .03;
  const wm = new Mesh3();
  wm.box(wp.len * .72, .016, .014, .004, M4(wp.len * .36, 0, .022), {color: 0x0b0b0c, rough: .5, metal: .4});
  wm.box(wp.len * .66, .012, .012, .003, M4(wp.len * .7, -.004, .012), {color: 0x0b0b0c, rough: .5, metal: .4});
  wm.box(wp.len * .7, .006, .012, 0, M4(wp.len * .7, -.008, .002), {color: 0x050505, rough: .9});
  wm.box(.03, .02, .03, .006, M4(wp.len * .7, -.002, .018), {color: 0x0b0b0c, rough: .5, metal: .4});
  wm.cyl(.018, .022, .03, 10, M4(0, 0, .008, Math.PI / 2), {color: 0x0b0b0c, rough: .45, metal: .5});
  const wipers = new THREE.InstancedMesh(G(wm.toGeometry()), ext, 2); wipers.frustumCulled = false; wipers.instanceMatrix.setUsage(THREE.DynamicDrawUsage); wipers.name = 'wipers'; groups.body.add(wipers);
  const wBasis = new THREE.Matrix4().makeBasis(wsU, wsV, wsN);
  let mine = false;
  function setWipers(ph) {
    const ang = wp.a0 + (wp.a1 - wp.a0) * (.5 - .5 * Math.cos(ph * Math.PI * 2));
    for (let k = 0; k < 2; k++) {
      const [pu, pv] = wp.pivots[k];
      _e.copy(wsO).addScaledVector(wsU, pu).addScaledVector(wsV, pv).addScaledVector(wsN, .004);
      _m.copy(wBasis).setPosition(_e).multiply(_m2.makeRotationZ(ang)); wipers.setMatrixAt(k, _m);
    }
    wipers.instanceMatrix.needsUpdate = true;
    if (mine) { const A = WATER.ws.axes; A[0].copy(U.uWsU.value).negate(); A[1].copy(U.uWsV.value); }
    if (mine) WATER.ws.blades = wp.pivots.map(([pu, pv]) => ({ x: -pu, y: pv, r0: .09, r1: wp.len + .02, a: Math.PI - ang }));
  }

  // ---- anchors
  const A = M.anchors, anchors = {exhaust: A.exhaust.map(a => loc(a)), headlights: A.headlights.map(a => loc(a)), taillights: A.taillights.map(a => loc(a)), driver: loc(M.eye), hood: loc(A.hood), wheelcam: loc(A.wheelcam)};

  // ---- state
  let time = 0, phase = 0, wheelAng = 0, lightsWant = false, lastCarLights = null, envNow = false, fade = 1, dmgF = 0, dmgR = 0, wob = 0, wobV = 0, direct = false, lastTotal = 0, needReset = false;
  const broken = [false, false, false, false], pending = [];
  const offBus = ctx.bus?.on('impact', e => { if (!direct && e && e.pos && pending.length < 4) pending.push({pos: e.pos.clone(), speed: e.speed || 0}); });
  const lit = [paint, ext, int, glass, lens, grille, decal, tyreMat, discMat, gMat, ...crew.materials];
  const baseEnv = lit.map(m => m.envMapIntensity ?? 1);

  function applyDent(c, dir, depth, rad) {
    for (const d of deform) {
      const pos = d.geo.attributes.position.array, rest = d.rest;
      let hit = false;
      for (let i = 0, end = d.n ?? pos.length; i < end; i += 3) {
        const dx = rest[i] - c.x, dy = rest[i + 1] - c.y, dz = rest[i + 2] - c.z, d2 = dx * dx + dy * dy * 1.6 + dz * dz;
        if (d2 >= rad * rad) continue;
        const w = (1 - d2 / (rad * rad)) ** 2, n = 1 - 2 * Math.abs(vnoise(rest[i] * 5.5 + rest[i + 1] * 3 + 9, rest[i + 2] * 5 + rest[i + 1] * 4.5, 3) - .5), n2 = vnoise(rest[i + 2] * 10 + 5, rest[i] * 9 + rest[i + 1] * 8, 7);
        const pre = Math.hypot(pos[i] - rest[i], pos[i + 1] - rest[i + 1], pos[i + 2] - rest[i + 2]), s = depth * w * (.45 + .75 * n) * Math.max(.1, 1 - pre / .17);
        let x = pos[i] + dir.x * s, y = pos[i + 1] + dir.y * s + (n2 - .5) * depth * w * .16, z = pos[i + 2] + dir.z * s;
        const ox = x - rest[i], oy = y - rest[i + 1], oz = z - rest[i + 2], o = Math.hypot(ox, oy, oz);
        if (o > .16) { const k = .16 / o; x = rest[i] + ox * k; y = rest[i + 1] + oy * k; z = rest[i + 2] + oz * k; }
        pos[i] = x; pos[i + 1] = y; pos[i + 2] = z; hit = true;
      }
      if (!hit) continue;
      d.dirty = true;
      d.geo.attributes.position.needsUpdate = true;
      if (!d.n) d.geo.computeVertexNormals();
      const nr = d.geo.attributes.normal.array;
      for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i] - rest[i]) + Math.abs(pos[i + 1] - rest[i + 1]) + Math.abs(pos[i + 2] - rest[i + 2]) < 2e-3) { nr[i] = d.nrm[i]; nr[i + 1] = d.nrm[i + 1]; nr[i + 2] = d.nrm[i + 2]; }
      d.geo.attributes.normal.needsUpdate = true;
    }
  }
  const lampPos = M.lamps.map(l => ({k: l.k, p: loc(l.p)}));
  /** energy in joules (values <= 80 are read as impact speed in m/s) */
  function hurt(point, dir, energy) {
    const E = energy <= 80 ? .5 * spec.mass * energy * energy : energy;
    const depth = clamp((Math.sqrt(E) - 40) / 1100, 0, .2);
    if (!(depth > .006) || !isFinite(point.x + point.y + point.z)) return;
    const c = V3().copy(point), d = V3();
    if (dir && dir.lengthSq() > 1e-8) d.copy(dir).normalize();
    // always push inwards
    const inw = V3(-c.x, 0, -c.z * .5).normalize();
    if (d.lengthSq() < .5) d.copy(inw); else if (d.dot(inw) < 0) d.negate();
    // snap the impact point onto the body envelope
    c.x = clamp(c.x, -spec.W / 2, spec.W / 2); c.y = clamp(c.y, .15 - spec.cgH, spec.H - spec.cgH); c.z = clamp(c.z, M.zRear + off.z, M.zFront + off.z);
    applyDent(c, d, depth, .3 + depth * 2.4);
    for (const l of lampPos) if (l.p.distanceTo(c) < .34 + depth && depth > .025) broken[l.k] = true;
    if (c.z > M.bumperZF + off.z - .25) { dmgF += depth * clamp(1 - (c.y + spec.cgH - .5), 0, 1); wobV += depth * 14; }
    if (c.z < M.bumperZR + off.z + .25) { dmgR += depth * clamp(1 - (c.y + spec.cgH - .5), 0, 1); wobV += depth * 14; }
    if (c.z > .2 && c.y + spec.cgH > .6) U.uCrack.value = Math.min(1, U.uCrack.value + depth * 3.2);
  }
  function repair() {
    for (const d of deform) if (d.dirty) { d.geo.attributes.position.array.set(d.rest); d.geo.attributes.normal.array.set(d.nrm); d.geo.attributes.position.needsUpdate = d.geo.attributes.normal.needsUpdate = true; d.dirty = false; }
    broken.fill(false); dmgF = dmgR = 0; U.uCrack.value = 0; wob = wobV = 0; needReset = false;
    for (const k of ['bf', 'br']) { groups[k].visible = true; groups[k].matrixAutoUpdate = true; groups[k].position.set(0, 0, 0); groups[k].rotation.set(0, 0, 0); groups[k].updateMatrix(); }
  }
  function bumper(g, sev, hinge, sign) {
    if (sev >= .999) { g.visible = false; return; }
    if (sev <= 0) { if (!g.visible || !g.matrixAutoUpdate) { g.visible = true; g.matrixAutoUpdate = true; g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); } return; }
    g.visible = true; g.matrixAutoUpdate = false;
    const a = sign * (.07 + .05 * sev) + wob * .05;
    g.matrix.makeTranslation(hinge.x, hinge.y, hinge.z).multiply(_m2.makeRotationZ(a)).multiply(_m.makeRotationX(wob * .03)).multiply(_m2.makeTranslation(-hinge.x, -hinge.y - .015 * sev, -hinge.z));
    g.matrixWorldNeedsUpdate = true;
  }
  const hingeF = loc(M.hingeF), hingeR = loc(M.hingeR), dashMat = gMat;

  function update(dt, car, c = ctx) {
    time += dt;
    root.position.copy(car.pos); root.quaternion.copy(car.quat);
    _q2.copy(car.quat).invert();
    let steerIn = 0;
    for (let i = 0; i < 4; i++) {
      const w = car.wheels?.[i];
      let spin = 0, sa = 0, temp = 0;
      if (w && w.pos && (w.pos.x || w.pos.y || w.pos.z)) { _p.copy(w.pos).sub(car.pos).applyQuaternion(_q2); spin = w.spin || 0; sa = w.steer || 0; temp = w.brakeTemp || 0; } else _p.copy(restW[i]);
      if (!isFinite(_p.x + _p.y + _p.z) || _p.distanceToSquared(restW[i]) > .25) _p.copy(restW[i]);
      if (i < 2) steerIn += sa / 2;
      const right = i % 2 === 1;
      _q.setFromAxisAngle(YA, sa);
      _q3.copy(_q).multiply(_q2b.setFromAxisAngle(XA, spin % (Math.PI * 2))); if (right) _q3.multiply(_qFlip);
      _m.compose(_p, _q3, _one); tyres.setMatrixAt(i, _m); rims.setMatrixAt(i, _m); discs.setMatrixAt(i, _m);
      _q3.copy(_q).multiply(_q2b.setFromAxisAngle(XA, i < 2 ? -1.75 : -1.35)); if (right) _q3.multiply(_qFlip);
      calipers.setMatrixAt(i, _m.compose(_p, _q3, _one));
      const gl = ss(260, 720, temp);
      if (Math.abs(gl - glow.array[i]) > .01) { glow.array[i] = gl; glow.needsUpdate = true; }
    }
    tyres.instanceMatrix.needsUpdate = rims.instanceMatrix.needsUpdate = discs.instanceMatrix.needsUpdate = calipers.instanceMatrix.needsUpdate = true;
    // steering
    const target = clamp(steerIn * 9, -3.3, 3.3);
    wheelAng += (target - wheelAng) * (dt > 0 ? Math.min(1, dt * 22) : 1);
    steer.quaternion.setFromAxisAngle(axis, wheelAng).multiply(stBase);
    setArms(wheelAng, dt, car, c);
    needle.rotation.z = Math.PI * .75 - clamp((car.rpm || 0) / 9000, 0, 1) * Math.PI * 1.5;
    // lights
    if (car.lights !== lastCarLights) { lightsWant = !!car.lights; lastCarLights = car.lights; }
    const on = lightsWant, E = U.uEmit.value, braking = (car.brake || 0) > .08;
    const d = car.damage || null;
    if (d && d.lights > .6) broken[0] = true; if (d && d.lights > .85) broken[1] = broken[2] = true;
    E[1] = broken[0] ? 0 : on ? 4.2 : .0; E[2] = broken[1] ? 0 : on ? 4.2 : 0;
    E[3] = broken[2] ? 0 : on ? 1.1 : .02; E[4] = broken[3] ? 0 : on ? 1.1 : .02;
    E[5] = broken[2] ? 0 : braking ? 5 : on ? .7 : .0; E[6] = broken[3] ? 0 : braking ? 5 : on ? .7 : .0;
    E[7] = car.gear === -1 || car.gear === 'R' ? 3 : 0;
    E[8] = on && !(broken[0] && broken[1]) ? 4.5 : 0;
    const night = c.env?.night || 0;
    E[9] = on || night > .3 ? .9 : .25;
    const rl = (car.rpm || 0) / spec.engine.redline;
    E[10] = rl > .72 ? 3 : .02; E[11] = rl > .83 ? 3 : .02; E[12] = rl > .93 ? (Math.sin(time * 40) > 0 ? 5 : .2) : .02;
    dashMat.emissiveIntensity = on || night > .3 ? .68 : .74;
    // weather
    const env = c.env || {};
    const tun = env.inTunnel || 0;
    U.uDirt.value = clamp(car.dirt || 0, 0, 1); U.uSnowOn.value = clamp(car.snowOn || 0, 0, 1);
    U.uWetC.value = clamp(Math.max(car.wet || 0, (env.rain || 0) * .8 * (1 - tun)), 0, 1);
    U.uSpd.value = Math.abs(car.speed || 0); U.uFlow.value = (U.uFlow.value + dt * Math.min(30, U.uSpd.value) * .012) % 64;
    // wipers
    const wiping = (env.rain > .04 || env.snowfall > .06) && !car.tunnel || (car.wet || 0) > .65;
    if (wiping) phase = (phase + dt * (env.rain > .5 ? 1.25 : .75)) % 1;
    else if (phase > 0) { phase += dt * .9; if (phase >= 1) phase = 0; }
    U.uWip.value.x = phase; U.uWip.value.y = wiping ? 1 : 0;
    mine = !!ctx && car === ctx.car; setWipers(phase);
    // damage driven by the simulation
    const total = d ? d.total || 0 : 0;
    if (lastTotal > .02 && total <= .001) needReset = true;
    lastTotal = total;
    if (needReset) repair();
    if (pending.length) {
      if (!direct) for (const e of pending) {
        _p.copy(e.pos).sub(car.pos).applyQuaternion(_q2);
        if (_p.lengthSq() < 16 && e.speed > 2.5) hurt(_p, null, .5 * spec.mass * e.speed * e.speed);
      }
      pending.length = 0;
    }
    wobV += (-wob * 90 - wobV * 5 + (car.accel ? clamp(car.accel.y, -20, 20) * .25 : 0) * (dmgF + dmgR > .12 ? 1 : 0)) * Math.min(dt, .033); wob += wobV * Math.min(dt, .033); wob = clamp(wob, -1, 1);
    const body = d ? d.body || 0 : 0;
    bumper(groups.bf, dmgF > .34 || body > .9 ? 1 : dmgF > .15 || body > .6 ? clamp(Math.max(dmgF * 2.6, body), .2, .9) : 0, hingeF, 1);
    bumper(groups.br, dmgR > .34 || body > .95 ? 1 : dmgR > .15 || body > .7 ? clamp(Math.max(dmgR * 2.6, body), .2, .9) : 0, hingeR, -1);
    // driver's head stays out of the cockpit camera
    const cam = c.camera;
    if (head && cam) { _p.copy(cam.position).sub(car.pos).applyQuaternion(_q2); const inside = _p.distanceToSquared(anchors.driver) < .2; head.visible = !inside; }
    // environment reflections (own fallback when there is no sky module)
    const own = c.scene && !c.scene.environment;
    const tex = own ? (c.mods?.sky?.envMap || fallbackEnv(c.renderer)) : null;
    if (tex !== envNow) { envNow = tex; for (const m of lit) if (m.isMeshStandardMaterial) { m.envMap = tex; m.needsUpdate = true; } }
    const f = own ? lerp(.07, .85, 1 - night) * (1 - .8 * tun) : 1;
    if (Math.abs(f - fade) > .005) { fade = f; lit.forEach((m, i) => { m.envMapIntensity = baseEnv[i] * f; }); }
  }

  setArms(0); setWipers(0);
  for (let i = 0; i < 4; i++) { _q3.identity(); if (i % 2) _q3.copy(_qFlip); _m.compose(restW[i], _q3, _one); tyres.setMatrixAt(i, _m); rims.setMatrixAt(i, _m); discs.setMatrixAt(i, _m); calipers.setMatrixAt(i, _m); }

  const skin = popSwap(ctx, M.pop, { paint, decal });
  return {
    popPrep: skin.prep, setPop: skin.set,
    root, anchors, update, crew, cabin, prerender: cabin.prerender,
    damage(localPoint, localDir, energy) { direct = true; hurt(localPoint, localDir, energy); },
    repair,
    setLights(v) { lightsWant = !!v; },
    dispose() {
      skin.dispose(); offBus?.();
      for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); for (const t of texs) t.dispose();
      for (const k of [tyres, rims, discs, calipers, wipers]) k.dispose(); crew.dispose(); cabin.dispose();
    },
    get triangles() { let n = 0; root.traverse(o => { if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); }); return n; },
  };
}
const _q2b = new THREE.Quaternion(), _qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

// ---------------------------------------------------------------- body helpers
const fin = v => (v.hull.deform && v.hull.deform(v.p), v.p);
/** wheel-arch flare with rolled lip. rows run from deep inside the arch out to the body skin. */
export function archFlare(mesh, hull, {zc, yc, th0, th1, n = 48, rin, rout, xo, lip = .075, crown = .006, blend = .04, yMin = .17, thetas}, o) {
  const rows = [[], [], [], [], [], [], []];
  const list = thetas || range(th0, th1, n);
  for (const th of list) {
    const c = Math.cos(th), s = Math.sin(th), a = rin(th), b = rout(th), X = xo(th);
    const P = (r, x, onBody) => {
      const z = zc + r * c, y = Math.max(yMin, yc + r * s), bx = hull.sideX(z, y);
      return fin({hull, p: V3(onBody === 2 ? bx - .006 : onBody ? Math.max(x, bx - .006) : x, y, z)});
    };
    rows[0].push(P(a + .008, X - lip)); rows[1].push(P(a, X - .013)); rows[2].push(P(a + .013, X, 1));
    rows[3].push(P(lerp(a, b, .55), X + crown, 1)); rows[4].push(P(Math.max(a + .02, b - .018), X - .004, 1));
    rows[5].push(P(b, X - .022, 1)); rows[6].push(P(b + blend, 0, 2));
  }
  const pt = loft(rows, {creaseR: [1, 2, 5]});
  outward(pt, V3(0, yc + .05, zc));
  mesh.both(pt, o);
  for (const k of [0, list.length - 1]) {
    const ring = rows.map(r => r[k]), P = [], N = [], I = [];
    const t = k ? list[k] : list[k], dir = k ? 1 : -1, nrm = V3(0, Math.cos(t) * dir, -Math.sin(t) * dir);
    for (const p of ring) { P.push(p.x, p.y, p.z); N.push(nrm.x, nrm.y, nrm.z); }
    for (let i = 1; i < ring.length - 1; i++) I.push(0, i, i + 1);
    mesh.both(orient({P, N, I}), o);
  }
  return {lipLine: rows[2], edgeLine: rows[5]};
}
/** dark liner behind an arch opening */
export function wheelWell(mesh, hull, zc, yc, R, x0, o = {color: 0x0a0a0b, rough: .9}) {
  const rows = [[], []], cap = [];
  for (let i = 0; i <= 24; i++) {
    const th = lerp(-.45, Math.PI + .45, i / 24), z = zc + R * Math.cos(th), y = Math.max(.17, yc + R * Math.sin(th));
    rows[0].push(V3(x0, y, z)); rows[1].push(V3(Math.max(x0 + .02, hull.sideX(z, y) - .008), y, z));
  }
  const pt = loft(rows);
  // liner faces the wheel (inwards)
  let s = 0; for (let i = 0; i < pt.P.length; i += 3) s += (zc - pt.P[i + 2]) * pt.N[i + 2] + (yc - pt.P[i + 1]) * pt.N[i + 1];
  if (s < 0) { for (let i = 0; i < pt.N.length; i++) pt.N[i] *= -1; orient(pt); }
  mesh.both(pt, o);
  const P = [x0, yc, zc], N = [1, 0, 0], I = [];
  for (const p of rows[0]) { P.push(x0, p.y, p.z); N.push(1, 0, 0); }
  for (let i = 1; i < rows[0].length; i++) I.push(0, i, i + 1);
  mesh.both(orient({P, N, I}), o);
}
/** aerofoil element spanning -half..half; at(t) -> {y,z,chord,thick,aoa,camber} with t=x/half in [-1,1] */
export function aerofoil(mesh, half, at, o, n = 20, caps = true) {
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n * 2 - 1, q = at(t), ring = [], m = 8;
    const ca = Math.cos(q.aoa || 0), sa = Math.sin(q.aoa || 0);
    for (let k = 0; k < 2 * m; k++) {
      const up = k <= m, u = up ? k / m : (2 * m - k) / m; // 0 leading .. 1 trailing
      const th = q.thick * (Math.pow(Math.max(u, 0), .5) - u) * 2.6 + (u === 1 ? .002 : 0);
      const cam = (q.camber || 0) * 4 * u * (1 - u);
      const d = u * q.chord - q.chord / 2, h = cam + (up ? th / 2 : -th / 2);
      ring.push(V3(t * half, q.y + d * sa + h * ca, q.z - d * ca + h * sa));
    }
    rows.push(ring);
  }
  const pt = loft(rows, {closeU: true, creaseC: [8]});
  const mid = at(0); // orient away from the section centres
  let s = 0; const c = V3();
  for (let i = 0; i < pt.P.length; i += 3) { const q = at(clamp(pt.P[i] / half, -1, 1)); s += (pt.P[i + 1] - q.y) * pt.N[i + 1] + (pt.P[i + 2] - q.z) * pt.N[i + 2]; }
  if (s < 0) { for (let i = 0; i < pt.N.length; i++) pt.N[i] *= -1; orient(pt); }
  mesh.add(pt, o);
  if (caps) for (const k of [0, n]) {
    const ring = rows[k], P = [], N = [], I = [], nx = k ? 1 : -1;
    for (const p of ring) { P.push(p.x, p.y, p.z); N.push(nx, 0, 0); }
    for (let i = 1; i < ring.length - 1; i++) I.push(0, i, i + 1);
    mesh.add(orient({P, N, I}), o);
  }
  return mid;
}
/** polyline on the body given side-view points [z,y] (side:true) or plan points [z,x] */
export function hullLine(hull, pts, side = true, step = .022) {
  const p = [], n = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(L / step));
    for (let k = i ? 1 : 0; k <= m; k++) {
      const z = lerp(a[0], b[0], k / m), v = lerp(a[1], b[1], k / m), P = V3(), N = V3();
      if (side) hull.onSide(z, v, P, N); else hull.onTop(z, v, P, N);
      p.push(P); n.push(N);
    }
  }
  return {p, n, closed: false};
}
export const mirrorLine = l => ({p: l.p.map(q => V3(-q.x, q.y, q.z)), n: l.n.map(q => V3(-q.x, q.y, q.z)), closed: l.closed});
/** panel gap: dark groove with a thin highlight edge */
export function shutLine(mesh, line, {both = true, w = .0065} = {}) {
  for (const l of both ? [line, mirrorLine(line)] : [line]) mesh.ribbon(l, w, .0016, {color: 0x020203, rough: .85});
}
/** arc length along the cross-section from key k (positive for s>k) */
export function along(hull, z, s, k) {
  const L = hull.sec(z).L; let d = 0;
  if (s >= k) for (let i = k; i < 8 && i < s; i++) d += L[i] * Math.min(1, s - i);
  else for (let i = k - 1; i >= 0 && i + 1 > s; i--) d -= L[i] * Math.min(1, i + 1 - s);
  return d;
}
/** section sample positions: dense around the hard keys */
export function sSamples(a, b, per = 6) {
  const set = new Set([a, b]);
  for (let k = Math.ceil(a); k <= Math.floor(b); k++) for (const d of [-.17, -.07, 0, .07, .17]) if (k + d >= a && k + d <= b) set.add(+(k + d).toFixed(4));
  for (let i = Math.floor(a); i < b; i++) for (let j = 1; j < per; j++) { const s = i + j / per; if (s >= a && s <= b && ![...set].some(v => Math.abs(v - s) < .055)) set.add(+s.toFixed(4)); }
  set.add(a); set.add(b);
  return [...set].sort((x, y) => x - y);
}
/** longitudinal stations: uniform step refined at the listed knots */
export function zSamples(a, b, step, extra = [], fine = []) {
  const v = [a, b];
  for (let z = a; z < b; z += step) v.push(z);
  for (const [lo, hi, st] of fine) for (let z = Math.max(a, lo); z < Math.min(b, hi); z += st) v.push(z);
  for (const e of extra) if (e > a && e < b) v.push(e);
  v.sort((x, y) => x - y);
  const out = [v[0]];
  for (const z of v) if (z - out[out.length - 1] > .007) out.push(z);
  if (b - out[out.length - 1] > 1e-6) out[out.length - 1] = b;
  return out;
}
/** depth of a set of patches at front/rear-view position (x,y): dir=+1 foremost, -1 rearmost */
/** exact depth of the surface at (x, y): the outermost triangle crossed by the line of sight, else the nearest vertex */
export function faceZ(patches, x, y, dir = 1) {
  let best = -1e9, near = 1e9, nz = 0;
  for (const [pt, mirror] of patches) {
    const mx = mirror ? -1 : 1, P = pt.P, I = pt.I;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a] * mx, ay = P[a + 1], bx = P[b] * mx, by = P[b + 1], cx = P[c] * mx, cy = P[c + 1], D = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(D) < 1e-10) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / D, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / D, w = 1 - u - v;
      if (u > -.01 && v > -.01 && w > -.01) { const z = (P[a + 2] * u + P[b + 2] * v + P[c + 2] * w) * dir; if (z > best) best = z; }
    }
    for (let i = 0; i < P.length; i += 3) { const d = Math.hypot(P[i] * mx - x, P[i + 1] - y); if (d < near) { near = d; nz = P[i + 2]; } }
  }
  return best > -1e9 ? best * dir : nz;
}
export function surfZ(patches, x, y, dir = 1) {
  let best = -1e9, near = 1e9, nz = 0;
  for (const [pt, mirror] of patches) {
    const mx = mirror ? -1 : 1;
    for (let i = 0; i < pt.P.length; i += 3) {
      const d = Math.hypot(pt.P[i] * mx - x, pt.P[i + 1] - y);
      if (d < .03 && pt.P[i + 2] * dir > best) best = pt.P[i + 2] * dir;
      if (d < near) { near = d; nz = pt.P[i + 2]; }
    }
  }
  return best > -1e9 ? best * dir : nz;
}
