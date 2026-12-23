// Tiny mesh builder used to model animals, people, yurts, arches, helicopter … in code.
import * as THREE from 'three';

const _c = new THREE.Color(), _v = new THREE.Vector3(), _nm = new THREE.Matrix3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

/** matrix from position / euler(xyz) / scale */
export function mat(p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  return new THREE.Matrix4().compose(_p.set(...p), _q.setFromEuler(_e.set(...r)), _s.set(...(typeof s === 'number' ? [s, s, s] : s)));
}

export class Builder {
  constructor(extra = {}) {
    this.pos = []; this.nor = []; this.col = []; this.uv = []; this.idx = [];
    this.extra = extra;
    this.ex = {};
    for (const k in extra) this.ex[k] = [];
    this.useUv = false;
  }
  get count() { return this.pos.length / 3; }
  _attrs(n, attrs) {
    for (const k in this.extra) {
      const size = this.extra[k], v = attrs && attrs[k] !== undefined ? attrs[k] : 0;
      for (let i = 0; i < n; i++) {
        const val = typeof v === 'function' ? v(i) : v;
        if (size === 1) this.ex[k].push(val);
        else for (let c = 0; c < size; c++) this.ex[k].push(Array.isArray(val) ? val[c] : val);
      }
    }
  }
  /** append a three geometry. o: {m: Matrix4, c: hex | (p,n)=>hex|Color, attrs, uv: [u,v] constant or true to keep} */
  add(geo, o = {}) {
    const P = geo.attributes.position, N = geo.attributes.normal, UV = geo.attributes.uv, base = this.count, m = o.m;
    if (m) _nm.getNormalMatrix(m);
    const flip = m ? m.determinant() < 0 : false;
    const c = o.c ?? 0xffffff;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i);
      if (m) _v.applyMatrix4(m);
      const px = _v.x, py = _v.y, pz = _v.z;
      this.pos.push(px, py, pz);
      _v.fromBufferAttribute(N, i);
      if (m) _v.applyMatrix3(_nm).normalize();
      this.nor.push(_v.x, _v.y, _v.z);
      let col = c;
      if (typeof c === 'function') col = c(px, py, pz, _v.x, _v.y, _v.z);
      if (col && col.isColor) _c.copy(col); else _c.set(col);
      this.col.push(_c.r, _c.g, _c.b);
      if (o.uv === true && UV) { this.uv.push(UV.getX(i), UV.getY(i)); this.useUv = true; }
      else if (Array.isArray(o.uv)) { this.uv.push(o.uv[0], o.uv[1]); this.useUv = true; }
      else if (typeof o.uv === 'function') { const t = o.uv(px, py, pz, UV ? UV.getX(i) : 0, UV ? UV.getY(i) : 0); this.uv.push(t[0], t[1]); this.useUv = true; }
      else this.uv.push(0, 0);
    }
    this._attrs(P.count, o.attrs);
    const I = geo.index;
    const n = I ? I.count : P.count;
    for (let i = 0; i < n; i += 3) {
      const a = base + (I ? I.getX(i) : i), b = base + (I ? I.getX(i + 1) : i + 1), d = base + (I ? I.getX(i + 2) : i + 2);
      if (flip) this.idx.push(a, d, b); else this.idx.push(a, b, d);
    }
    return this;
  }
  /** smooth tube through cross sections. rings: [{p:[x,y,z], rx, ry, c?}] ; section plane is perpendicular to the path, rx along "side" */
  loft(rings, seg = 8, o = {}) {
    if (this.q < 1) { const s0 = seg; seg = Math.max(3, Math.round(seg * this.q)); if (o.attrs) { const A = {}, B = o.attrs; for (const k in B) A[k] = typeof B[k] === 'function' ? (i, ...r) => B[k](Math.floor(i / seg) * s0, ...r) : B[k]; o = { ...o, attrs: A }; } }
    const verts = [], idx = [], cols = [];
    const n = rings.length, t = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    const sideRef = o.side ? new THREE.Vector3(...o.side) : new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < n; i++) {
      const r = rings[i];
      a.set(...rings[Math.max(0, i - 1)].p); b.set(...rings[Math.min(n - 1, i + 1)].p);
      t.subVectors(b, a).normalize();
      side.copy(sideRef).addScaledVector(t, -sideRef.dot(t));
      if (side.lengthSq() < 1e-4) side.set(0, 0, 1).addScaledVector(t, -t.z);
      side.normalize();
      up.crossVectors(t, side).normalize();
      for (let k = 0; k < seg; k++) {
        const an = (k / seg) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an);
        const bump = o.bump ? 1 + o.bump(i, k, an) : 1;
        verts.push(r.p[0] + (side.x * ca * r.rx + up.x * sa * r.ry) * bump, r.p[1] + (side.y * ca * r.rx + up.y * sa * r.ry) * bump, r.p[2] + (side.z * ca * r.rx + up.z * sa * r.ry) * bump);
        cols.push(r.c ?? o.c ?? 0xffffff);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < seg; k++) {
        const p0 = i * seg + k, p1 = i * seg + ((k + 1) % seg), p2 = p0 + seg, p3 = p1 + seg;
        idx.push(p0, p1, p2, p1, p3, p2);
      }
    // caps
    for (const end of [0, 1]) {
      if (end === 0 && o.capStart === false) continue;
      if (end === 1 && o.capEnd === false) continue;
      const r = rings[end ? n - 1 : 0], ci = verts.length / 3;
      verts.push(...r.p); cols.push(r.c ?? o.c ?? 0xffffff);
      const off = end ? (n - 1) * seg : 0;
      for (let k = 0; k < seg; k++) {
        const p0 = off + k, p1 = off + ((k + 1) % seg);
        if (end) idx.push(ci, p0, p1); else idx.push(ci, p1, p0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    let vi = 0;
    const colorFn = o.cf;
    this.add(g, { m: o.m, attrs: o.attrs, uv: o.uv, c: (x, y, z, nx, ny, nz) => { const c = cols[vi++]; return colorFn ? colorFn(x, y, z, c, nx, ny, nz) : c; } });
    g.dispose();
    return this;
  }
  box(w, h, d, p, r, o = {}) { const g = new THREE.BoxGeometry(w, h, d); this.add(g, { ...o, m: mat(p, r) }); g.dispose(); return this; }
  /** q < 1 builds the same shape as a coarse model: fewer sides, tiny parts left out */
  cyl(rt, rb, h, seg, p, r, o = {}) { if (this.q < 1) seg = Math.max(3, Math.round(seg * this.q)); const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!o.open); this.add(g, { ...o, m: mat(p, r) }); g.dispose(); return this; }
  sphere(rad, ws, hs, p, s, o = {}) { if (this.q < 1) { if (rad * (s ? Math.max(...s) : 1) < 0.03) return this; ws = Math.max(5, Math.round(ws * this.q)); hs = Math.max(3, Math.round(hs * this.q)); } const g = new THREE.SphereGeometry(rad, ws, hs); this.add(g, { ...o, m: mat(p, o.r || [0, 0, 0], s || [1, 1, 1]) }); g.dispose(); return this; }
  /** cylinder between two points */
  rod(a, b, r0, r1, seg, o = {}) { if (this.q < 1) seg = 3;
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, !!o.open);
    _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    _m.compose(va.add(vb).multiplyScalar(0.5), _q, new THREE.Vector3(1, 1, 1));
    this.add(g, { ...o, m: o.m ? o.m.clone().multiply(_m) : _m.clone() });
    g.dispose();
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.useUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    for (const k in this.extra) g.setAttribute(k, new THREE.Float32BufferAttribute(this.ex[k], this.extra[k]));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
