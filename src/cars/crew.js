// Rally crew: a skinned driver and co-driver modelled after real competition kit — open-face helmet with peak and
// intercom cups, balaclava, HANS yoke and tethers, six-point harness, Nomex suit, gauntlet gloves with jointed fingers, boots.
// Everything lives in the car's design frame (x left, y up from the road, z forward); arms and legs are solved with two-bone IK.
import * as THREE from 'three';
import { AW, AH, RECT, FING, mcp, crewAtlas, crewMaterial, buildBody } from './crewbody.js';
import * as cab from './cabin.js';
import { createMotion } from './crewmotion.js';

const V3 = THREE.Vector3, PI = Math.PI, D2R = PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const v3 = (a) => new V3(a[0], a[1], a[2]);
const pw = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);

// ───────────────────────────── skinned geometry builder ─────────────────────────────
class Skin {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.s = []; this.si = []; this.sw = []; this.fb = []; this.ib = []; this.ih = []; this.i = this.ib; }
  vert(p, n, uv, c, s, w, fab) { this.fb.push(...(fab || [p.x + p.z, p.y])); this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(uv[0] / AW, 1 - uv[1] / AH); this.c.push(c[0], c[1], c[2]); this.s.push(...s); let t = 0; const q = w.slice(0, 4); for (const x of q) t += x[1]; for (let k = 0; k < 4; k++) { this.si.push(q[k] ? q[k][0] : 0); this.sw.push(q[k] ? q[k][1] / t : 0); } }
  /** rows of points → smooth surface. o: closed (columns wrap), out: V3|fn(row) inside reference for orientation, w(r,c), uv(r,c) in atlas pixels */
  grid(rows, o) {
    const R = rows.length, C = rows[0].length, base = this.p.length / 3, du = new V3(), dv = new V3(), n = new V3(), N = [];
    let vote = 0; const ref = new V3();
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const cp = o.closed ? (c === 0 ? C - 2 : c - 1) : Math.max(0, c - 1), cn = o.closed ? (c === C - 1 ? 1 : c + 1) : Math.min(C - 1, c + 1);
      du.subVectors(rows[r][cn], rows[r][cp]); dv.subVectors(rows[Math.min(R - 1, r + 1)][c], rows[Math.max(0, r - 1)][c]); n.crossVectors(du, dv);
      if (n.lengthSq() < 1e-16) { const r2 = r === 0 ? 1 : R - 2; dv.subVectors(rows[Math.min(R - 1, r2 + 1)][c], rows[Math.max(0, r2 - 1)][c]); du.subVectors(rows[r2][cn], rows[r2][cp]); n.crossVectors(du, dv); }
      n.normalize(); const q = o.out ? (typeof o.out === 'function' ? o.out(r, c) : o.out) : null; if (q) { ref.subVectors(rows[r][c], q); vote += Math.sign(n.dot(ref)); } N.push(n.clone());
    }
    const flip = (vote < 0) !== !!o.inside, sg = flip ? -1 : 1, col = o.color || [1, 1, 1], sf = o.surf || [.8, 0, 0, .6];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) this.vert(rows[r][c], N[r * C + c].multiplyScalar(sg), o.uv ? o.uv(r / (R - 1), c / (C - 1), r, c) : [1070, 560], typeof col === 'function' ? col(r, c) : col, sf, typeof o.w === 'function' ? o.w(r, c) : [[o.w, 1]], o.fab && o.fab(r / (R - 1), c / (C - 1), r, c));
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) { const a = base + r * C + c, b = a + 1, d = a + C, e = d + 1; flip ? this.i.push(a, d, b, b, d, e) : this.i.push(a, b, d, b, e, d); }
  }
  /** loft of (super)elliptic rings {c,X,Y,rx,ry,w,n} */
  loft(rings, o = {}) {
    const S = this.lite ? Math.min(o.seg || 16, 10) : o.seg || 16, rows = rings.map((g, r) => Array.from({ length: S + 1 }, (_, i) => { const a = i / S * PI * 2, e = 2 / (g.n || 2), k = o.fold ? o.fold(r / (rings.length - 1), a % (PI * 2)) : 1; return new V3().copy(g.c).addScaledVector(g.X, g.rx * pw(Math.cos(a), e) * k).addScaledVector(g.Y, g.ry * pw(Math.sin(a), e) * k); }));
    const U = o.rect ? RECT[o.rect] : null, mir = o.mirror;
    this.grid(rows, { ...o, closed: true, out: (r) => rings[r].c, w: (r) => rings[r].w, uv: U ? (v, u, r) => [U[0] + 2 + (mir ? 1 - u : u) * (U[2] - 4), U[1] + 2 + (rings[r].v ?? v) * (U[3] - 4)] : undefined });
  }
  tube(pts, r, bone, o = {}) { if (this.lite) o = { ...o, n: Math.ceil((o.n || 12) / 2), seg: 5 }; // round tube through points with a per-end weight blend
    const cv = new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : v3(p)), false, 'centripetal'), n = o.n || 12, fr = cv.computeFrenetFrames(n, false);
    this.loft(Array.from({ length: n + 1 }, (_, i) => { const t = i / n, q = typeof r === 'function' ? r(t) : r; return { c: cv.getPointAt(t), X: fr.normals[i], Y: fr.binormals[i], rx: q * (o.fx || 1), ry: q, w: typeof bone === 'function' ? bone(t) : [[bone, 1]] }; }), { seg: 8, ...o });
  }
  /** flat strap following points with normals; front face textured with webbing */
  strap(P, N, W, w, th = .0025, rect = 'web', o = {}) {
    const n = P.length, U = RECT[rect], rows = [], T = new V3(), B = new V3(); let len = 0; const L = P.map((p, i) => i ? (len += p.distanceTo(P[i - 1])) : 0);
    for (let i = 0; i < n; i++) { T.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize(); B.crossVectors(T, N[i]).normalize(); const q = (x, y) => new V3().copy(P[i]).addScaledVector(B, x).addScaledVector(N[i], y); rows.push([q(-w / 2, 0), q(-w / 2, th), q(-w / 6, th * 1.5), q(w / 6, th * 1.5), q(w / 2, th), q(w / 2, 0)]); }
    this.grid(rows, { fab: (v, u, r) => [u * w, L[r]], surf: o.surf || [.70, 0, rect === 'web' ? 4 : 0, .75], color: o.color, w: (r) => W(r / (n - 1)), out: (r) => T.copy(P[r]).addScaledVector(N[r], -.02).clone(), uv: (v, u, r) => [U[0] + 3 + (1 - u) * (U[2] - 6), U[1] + 3 + ((L[r] * (o.ts || 1.9)) % 1) * (U[3] - 6)] });
  }
  geo(g, m, bone, o = {}) { if (this.lite) { g.computeBoundingSphere(); if (g.boundingSphere.radius * m.getMaxScaleOnAxis() < .046) return; } if (g.index) g = g.toNonIndexed(); g.applyMatrix4(m); const P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, U = o.rect ? RECT[o.rect] : null, b = this.p.length / 3, p = new V3(), n = new V3(); for (let i = 0; i < P.count; i++) { this.vert(p.fromBufferAttribute(P, i), n.fromBufferAttribute(N, i), U ? [U[0] + 2 + T.getX(i) * (U[2] - 4), U[1] + 2 + (1 - T.getY(i)) * (U[3] - 4)] : [1070, 560], o.cf ? o.cf(p) : o.color || [1, 1, 1], o.surf || [.6, 0, 0, .6], [[bone, 1]]); this.i.push(b + i); } }
  build() { const g = new THREE.BufferGeometry(), A = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); A('position', this.p, 3); A('normal', this.n, 3); A('uv', this.uv, 2); A('color', this.c, 3); A('surf', this.s, 4); A('skinWeight', this.sw, 4); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); A('fab', this.fb, 2); g.setIndex([...this.ib, ...this.ih]); g.addGroup(0, this.ib.length, 0); g.addGroup(this.ib.length, this.ih.length, 1); g.computeBoundingSphere(); return g; }
}
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new V3(sx, sy, sz));
const basis = (o, X, Y, Z) => new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(o);

// proportions of an adult man in a race seat, relative to the eye point
const UA = .285, FA = .262, TH = .43, SH = .425;
const BIND = [30, 44, 20, 0], GEO = { UA, FA, curl: BIND, footPitch: -.62 };
const POSE = { grip: [52, 80, 34, 0], open: [14, 18, 10, -26], hold: [24, 26, 16, -8], pinch: [46, 48, 30, 6], flick: [30, 34, 18, -4] };

class Person {
  constructor(o) {
    this.o = o; this.names = []; this.bones = []; this.bind = []; this.m = []; this.E = v3(o.eye); this.co = !!o.co;
    const E = this.E, at = (x, y, z) => new V3(E.x + x, E.y + y, E.z + z), I = (x, y, z) => new THREE.Matrix4().setPosition(at(x, y, z)); this.at = at;
    this.pelvis = this.bone('pelvis', I(0, -.62, .04)); this.chest = this.bone('chest', I(0, -.50, -.01)); this.neck = this.bone('neck', I(0, -.17, -.105)); this.head = this.bone('head', I(0, -.075, -.085)); this.lid = this.bone('lid', I(0, -.001, -.0215));
    this.inv = []; this.inv[this.chest] = this.bind[this.chest].clone().invert(); const id = new THREE.Matrix4();
    this.side = [1, -1].map((s, k) => {
      const q = { s, S: at(s * .182, -.232, -.115), ua: this.bone('ua' + k, id), fa: this.bone('fa' + k, id), hand: this.bone('hand' + k, id), f: [] };
      FING.forEach((f, i) => q.f.push([0, 1, 2].map((j) => [this.bone(`f${k}${i}${j}`, id), j ? f[j] : mcp(f)]))); q.th = this.bone('th' + k, id);
      const hip = at(s * .092, -.612, .06), A = v3(o.feet[k]), K = this.knee(hip, A, s); Object.assign(q, { hip, A, K, thigh: this.bone('thigh' + k, this.seg(hip, K)), shin: this.bone('shin' + k, this.seg(K, A)), foot: this.bone('foot' + k, new THREE.Matrix4().setPosition(A)) });
      return q;
    });
    // bound in the working position (hands on the rim / on the notes, fingers half closed): what is seen most is exactly what was modelled
    this.side.forEach((q, k) => { solveArm(this, q, o.hands[k]); poseHand(this, q, BIND); for (const b of [q.ua, q.fa, q.hand, q.th, ...q.f.flat().map(x => x[0])]) if (b !== undefined) this.bind[b].copy(this.m[b]); q.H = this.bind[q.hand].clone(); });
  }
  bone(n, m) { this.names.push(n); this.bind.push(m.clone()); this.m.push(m.clone()); return this.names.length - 1; }
  knee(h, a, s) { const d = new V3().subVectors(a, h), L = Math.min(d.length(), (TH + SH) * .998), t = (TH * TH - SH * SH + L * L) / (2 * L), r = Math.sqrt(Math.max(0, TH * TH - t * t)); d.normalize(); const up = new V3(s * .22, 1, 0); up.addScaledVector(d, -up.dot(d)).normalize(); return h.clone().addScaledVector(d, t).addScaledVector(up, r); }
  seg(a, b, x = new V3(1, 0, 0)) { const Y = new V3().subVectors(b, a).normalize(), X = x.clone().addScaledVector(Y, -x.dot(Y)).normalize(); return basis(a, X, Y, new V3().crossVectors(X, Y)); }

  /** half widths, half depth and centre of the torso at a height below the eye */
  torsoAt(y) {
    const T = [[-.70, .165, .118, .055], [-.62, .172, .128, .04], [-.54, .158, .120, .012], [-.47, .150, .113, -.018], [-.39, .160, .117, -.050], [-.31, .176, .122, -.078], [-.25, .186, .108, -.100], [-.205, .168, .088, -.112], [-.172, .112, .074, -.112], [-.148, .074, .064, -.106], [-.120, .064, .060, -.098], [-.09, .061, .058, -.092]];
    let i = 0; while (i < T.length - 2 && y > T[i + 1][0]) i++; const a = T[i], b = T[i + 1], t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1), g = (k) => { const p = T[Math.max(0, i - 1)][k], n = T[Math.min(T.length - 1, i + 2)][k], m0 = (b[k] - p) / 2, m1 = (n - a[k]) / 2, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[k] + (t3 - t2) * m1; };
    return { rx: g(1), ry: g(2), z: g(3) };
  }
  front(x, y, off = 0) { const t = this.torsoAt(y), n = 2.5, q = Math.min(.985, Math.abs(x) / t.rx); return this.at(x, y, t.z + t.ry * Math.pow(1 - Math.pow(q, n), 1 / n) + off); }
  chestW(y) { const c = ss(-.60, -.42, y), n = ss(-.17, -.11, y); return [[this.pelvis, 1 - c], [this.chest, c * (1 - n) + 1e-4], [this.neck, n]]; }

  build(L, lod = 0) {
    const B = new Skin(); B.lite = !!lod; const rep = buildBody(this, L, B, GEO, lod); if (!lod) this.report = rep; this.hans(B, L); this.harness(B, L); if (!lod) this.extra?.(B); B.i = B.ih; this.helmet(B, L); return B.build();
  }
  hans(B, L) {
    const at = this.at, C = [[this.chest, 1]], cs = [.22, .15, 0, .75];
    for (const s of [1, -1]) { // yoke legs over the shoulders and down the chest
      const P = [], N = []; for (let i = 0; i <= 14; i++) { const t = i / 14; let p, n; if (t < .42) { const k = t / .42; p = at(s * lerp(.060, .083, k), lerp(-.108, -.158, k), lerp(-.178, -.105, k)); n = new V3(s * .15, .8, -.6 * (1 - k) + .1); } else { const k = (t - .42) / .58, y = lerp(-.163, -.352, k); p = this.front(s * lerp(.083, .072, k), y, .006); n = new V3(0, lerp(.8, .12, ss(0, .5, k)), lerp(.5, 1, k)); } P.push(p); N.push(n.normalize()); }
      B.strap(P, N, () => C, .050, .011, 'carbon', { surf: cs, ts: 6 });
      // tether from the collar to the helmet post
      const a = at(s * .073, -.078, -.176), b = at(s * .122, -.012, -.128), T = []; for (let i = 0; i <= 6; i++) T.push(a.clone().lerp(b, i / 6).add(new V3(s * .012 * Math.sin(i / 6 * PI), -.006 * Math.sin(i / 6 * PI), -.004))); B.strap(T, T.map(() => new V3(s, 0, -.6).normalize()), (t) => [[this.chest, 1 - t], [this.head, t]], .018, .002, 'white', { color: [.02, .02, .022] });
    }
    // high collar behind the neck
    const rows = []; for (let r = 0; r <= 7; r++) rows.push(Array.from({ length: 19 }, (_, i) => { const a = lerp(-1.75, 1.75, i / 18), k = r / 7, th = [0, 0, .5, 1, 1, .5, 0, 0][r] * 0, y = lerp(-.150, -.066 - .030 * Math.pow(Math.abs(a) / 1.75, 2), k), R = lerp(.092, .100, k); return at(Math.sin(a) * R * .92, y, -.100 - Math.cos(a) * R + th); }));
    const ctr = at(0, -.11, -.10); B.grid(rows, { surf: cs, w: () => C, out: ctr, uv: (v, u) => [RECT.carbon[0] + 4 + (u * 5 % 1) * 120, RECT.carbon[1] + 4 + (v * 1.6 % 1) * 120] }); B.grid(rows.map(r => r.map(p => p.clone().lerp(new V3(ctr.x, p.y, ctr.z), .10))), { surf: [.85, 0, 0, .4], color: [.02, .02, .022], w: () => C, out: ctr, inside: true });
    B.tube(rows[7].filter((_, i) => i % 2 === 0).map(p => p.clone().lerp(new V3(ctr.x, p.y, ctr.z), .05)), .0058, this.chest, { n: 20, seg: 7, surf: [.6, 0, 0, .7], color: [.02, .02, .022] });
  }
  harness(B, L) {
    const at = this.at, by = -.475, w = (y) => { const c = ss(-.60, -.42, y); return [[this.pelvis, 1 - c + 1e-3], [this.chest, c]]; }, nrm = (p) => new V3(p.x - this.E.x, .06, p.z - this.E.z + .12).normalize().setX((p.x - this.E.x) * .8).normalize();
    for (const s of [1, -1]) {
      const P = [], N = []; for (let i = 0; i <= 20; i++) { const t = i / 20; if (t < .25) { const k = t / .25; P.push(at(s * lerp(.070, .082, k), lerp(-.150, -.146, k) + .012 * Math.sin(k * PI), lerp(-.225, -.100, k))); N.push(new V3(0, 1, lerp(0, .35, k)).normalize()); } else { const k = (t - .25) / .75, y = lerp(-.148, by + .02, k); P.push(this.front(s * lerp(.082, .020, ss(.15, 1, k)), y, .021 - .008 * k)); N.push(new V3(s * .12, lerp(.9, .1, ss(0, .35, k)), lerp(.5, 1, k)).normalize()); } }
      B.strap(P, N, (t) => w(lerp(-.148, by, clamp((t - .25) / .75, 0, 1))), .049, .0026);
      // adjuster buckle on the strap
      const a = this.front(s * .058, -.325, .024); B.geo(new THREE.BoxGeometry(.058, .030, .009), M4(a.x, a.y, a.z, -.18), this.chest, { color: [.24, .245, .25], surf: [.42, 1, 0, .8] }); for (const o of [-.008, .008]) B.geo(new THREE.BoxGeometry(.046, .005, .003), M4(a.x, a.y + o, a.z + .0042, -.18), this.chest, { color: [.01, .01, .01], surf: [.8, 0, 0, .5] });
      const Q = [], M = []; for (let i = 0; i <= 12; i++) { const t = i / 12, x = lerp(.022, .172, t), y = lerp(by - .005, -.585, ss(0, 1, t)); const p = this.front(s * x, y, lerp(.012, .012, t)); Q.push(p); M.push(nrm(p)); } B.strap(Q, M, (t) => w(lerp(by, -.60, t)), .049, .0026);
      const C2 = [], C3 = []; for (let i = 0; i <= 8; i++) { const t = i / 8, p = this.front(s * lerp(.010, .038, t), lerp(by - .02, -.665, t), .012 + .02 * Math.sin(t * PI)); C2.push(p); C3.push(new V3(0, .15, 1).normalize()); } B.strap(C2, C3, () => [[this.pelvis, 1]], .040, .0024);
    }
    const c = this.front(0, by, .026); B.geo(new THREE.CylinderGeometry(.033, .036, .018, 26), M4(c.x, c.y, c.z, PI / 2 - .12), this.pelvis, { color: [.03, .03, .032], surf: [.4, .3, 0, .8] }); B.geo(new THREE.CylinderGeometry(.021, .023, .010, 6), M4(c.x, c.y + .001, c.z + .012, PI / 2 - .12), this.pelvis, { color: L.col.web, surf: [.35, .1, 0, .9] }); B.geo(new THREE.TorusGeometry(.031, .0028, 6, 28), M4(c.x, c.y + .001, c.z + .009, -.12), this.pelvis, { color: [.6, .61, .63], surf: [.22, 1, 0, .9] });
    // chest radio lead and push-to-talk
    B.tube([at(.052, -.17, -.02), this.front(.030, -.24, .012), this.front(.036, -.34, .014), this.front(.115, -.43, .012)], .0032, this.chest, { n: 16, seg: 6, color: [.01, .01, .01], surf: [.6, 0, 0, .6] });
  }
  helmet(B, L) {
    const C = this.at(0, .022, -.088), h = this.head, W = [[h, 1]], R = [.1235, .1345, .1420], cs = [.10, .02, 0, .85], one = () => W;
    const pt = (phi, el, k = 1) => { const ce = Math.cos(el), back = phi > PI / 2 || phi < -PI / 2 ? 1.0 : 1; return new V3(C.x - Math.sin(phi) * ce * R[0] * k * (1 - .05 * Math.max(0, -Math.sin(el))), C.y + Math.sin(el) * R[1] * k, C.z + Math.cos(phi) * ce * R[2] * k * back); };
    const edge = (phi) => { const a = Math.abs(phi) / D2R; return lerp(27, -40, ss(50, 72, a)) * D2R - 9 * D2R * ss(120, 175, a) * -1; };
    const grid = (k, cols = 44, n = 18) => Array.from({ length: n + 1 }, (_, r) => Array.from({ length: cols + 1 }, (_, c) => { const phi = (c / cols * 2 - 1) * PI, el = lerp(PI / 2 - .001, edge(phi), Math.pow(r / n, .95)); return pt(phi, el, k); })), H = RECT.helmet;
    B.grid(grid(1), { closed: true, surf: cs, w: one, out: C, uv: (v, u) => [H[0] + 2 + (1 - u) * (H[2] - 4), H[1] + 2 + v * (H[3] - 4)] });
    B.grid(grid(.735, 32, 10), { closed: true, inside: true, surf: [.95, 0, 2, .5], color: [.030, .030, .034], w: one, out: C });
    // rubber edge trim closes shell and liner
    const lip = [1.004, 1.012, .985, .955, .90, .82, .735].map((k) => Array.from({ length: 73 }, (_, c) => { const phi = (c / 72 * 2 - 1) * PI; return pt(phi, edge(phi) - .012 - (k < .96 ? .05 * Math.sin((.96 - k) / .225 * PI) : 0), k); })); lip.unshift(Array.from({ length: 73 }, (_, c) => { const phi = (c / 72 * 2 - 1) * PI; return pt(phi, edge(phi) + .035, 1.004); })); B.grid(lip, { closed: true, surf: [.85, 0, 2, .6], color: [.024, .024, .027], w: one, out: (r, c) => pt((c / 72 * 2 - 1) * PI, edge((c / 72 * 2 - 1) * PI) + .1, .96) });
    // peak
    const pk = (dy) => Array.from({ length: 6 }, (_, r) => Array.from({ length: 21 }, (_, c) => { const a = (c / 20 * 2 - 1), phi = a * 60 * D2R, p = pt(phi, 30 * D2R, 1.004), t = r / 5, out = .062 * (1 - .55 * a * a) * t; return new V3(p.x * 1 + (p.x - C.x) * .05 * t, p.y + dy - .020 * t - .006 * a * a * t, p.z + out); }));
    B.grid(pk(.0045), { surf: [.35, 0, 0, .8], color: L.col.peak, w: one, out: C.clone().add(new V3(0, -.2, 0)) }); B.grid(pk(0), { surf: [.85, 0, 0, .5], color: [.012, .012, .013], w: one, out: C.clone().add(new V3(0, .4, 0)) }); { const a = pk(.0045)[5], b = pk(0)[5]; B.grid([a, b], { surf: [.5, 0, 0, .7], color: L.col.peak, w: one, out: C }); }
    for (const s of [1, -1]) {
      for (const f of [-52, 52]) { const p = pt(f * D2R, 33 * D2R, 1.01); B.geo(new THREE.CylinderGeometry(.007, .008, .005, 12), M4(p.x, p.y, p.z, 1.15, -f * D2R, 0), h, { color: [.02, .02, .02], surf: [.4, .5, 0, .8] }); }
      // intercom ear cup
      const e = this.at(s * .108, -.018, -.098); B.geo(new THREE.SphereGeometry(1, 20, 14), M4(e.x, e.y, e.z, 0, 0, 0, .030, .046, .041), h, { color: L.col.helmet, surf: cs }); B.geo(new THREE.CylinderGeometry(.023, .026, .006, 22), M4(e.x + s * .028, e.y, e.z, 0, 0, PI / 2), h, { color: [.02, .02, .022], surf: [.4, .2, 0, .8] }); B.geo(new THREE.CylinderGeometry(.011, .012, .004, 16), M4(e.x + s * .032, e.y, e.z, 0, 0, PI / 2), h, { color: L.col.stripe, surf: [.35, .1, 0, .9] });
      // HANS post
      const p = this.at(s * .121, -.010, -.130); B.geo(new THREE.CylinderGeometry(.0085, .0085, .012, 12), M4(p.x, p.y, p.z, 0, 0, PI / 2), h, { color: [.6, .61, .63], surf: [.25, 1, 0, .9] });
      // chin strap
      B.tube([this.at(s * .098, -.055, -.080), this.at(s * .074, -.098, -.052), this.at(s * .030, -.121, -.036), this.at(0, -.124, -.033)], .0062, h, { n: 10, seg: 7, fx: .4, color: [.03, .03, .032], surf: [.8, 0, 0, .6] });
    }
    // boom microphone from the left cup
    B.tube([this.at(.128, -.030, -.085), this.at(.121, -.062, -.040), this.at(.088, -.080, .004), this.at(.040, -.074, .024), this.at(.020, -.071, .026)], .0032, h, { n: 16, seg: 6, color: [.012, .012, .012], surf: [.5, 0, 0, .7] }); { const p = this.at(.012, -.071, .027); B.geo(new THREE.SphereGeometry(1, 12, 9), M4(p.x, p.y, p.z, 0, 0, 0, .015, .0115, .0115), h, { color: [.012, .012, .012], surf: [.98, 0, 0, .5] }); }
    // eyes in the port of the balaclava
    for (const s of [1, -1]) {
      const e = this.at(s * .0315, -.001, -.0215), g = new THREE.SphereGeometry(.0121, 20, 14); g.rotateX(PI / 2);
      B.geo(g, M4(e.x, e.y, e.z, 0, s * .03, 0), h, { cf: (p) => { const a = Math.acos(clamp((p.z - e.z) / .0121, -1, 1)) / D2R; return a < 9 ? [.003, .003, .003] : a < 23 ? [.045, .020, .009] : a < 27 ? [.016, .010, .007] : a < 60 ? [.50, .455, .42] : [.32, .20, .17]; }, surf: [.06, 0, 0, .7] });
      const lidG = (a0, a1) => { const q = new THREE.SphereGeometry(.0131, 18, 6, 0, PI * 2, a0, a1 - a0); return q; };
      B.geo(lidG(.02, 1.18), M4(e.x, e.y, e.z, .16), this.lid, { color: [.27, .130, .078], surf: [.6, 0, 0, .65] }); B.geo(lidG(1.96, 3.12), M4(e.x, e.y, e.z, -.08), h, { color: [.30, .150, .092], surf: [.6, 0, 0, .65] });
      const lash = []; for (let i = 0; i <= 8; i++) { const a = lerp(-1.05, 1.05, i / 8); lash.push(new V3(e.x + Math.sin(a) * .0123, e.y + .0052 - .0022 * a * a, e.z + Math.cos(a) * .0123)); } B.tube(lash, .0007, this.lid, { n: 8, seg: 5, color: [.006, .005, .005], surf: [.8, 0, 0, .6] });
    }
  }
}

// ───────────────────────────── shared solvers ─────────────────────────────
const X = new V3(), Y = new V3(), Z = new V3(), T = new V3(), O = new V3(), P1 = new V3(), P2 = new V3(), W = new V3(), S0 = new V3(), H0 = new V3(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), one = new V3(1, 1, 1);
/** hand frame gripping a bar at p: up = thumb side along the bar, out = side the palm presses from, back = towards the wrist */
  const gripFrame = (s, p, up, out, back, target) => { Z.copy(out).negate(); Z.addScaledVector(up, -Z.dot(up)).normalize(); X.copy(up).multiplyScalar(-s); Y.crossVectors(Z, X).normalize(); if (Y.dot(back) > 0) { Y.negate(); X.negate(); } X.crossVectors(Y, Z); target.p.copy(p).addScaledVector(Y, -.079).addScaledVector(Z, -.0335); mA.makeBasis(X, Y, Z); target.q.setFromRotationMatrix(mA); };
const poseHand = (P, q, ps, idx = 0) => { // finger curls on top of the hand bone
    const H = P.m[q.hand]; for (let i = 0; i < 4; i++) { mA.copy(H); const c = 1 + (i - 1.5) * .05; for (let j = 0; j < 3; j++) { const [b, off] = q.f[i][j], a = (j === 0 && i === 0 ? ps[0] * (1 - idx) + 8 * idx : ps[j] * (j ? 1 - idx * (i === 0 ? .7 : 0) : 1)) * c * D2R; mB.makeRotationX(a); if (j === 0) mB.setPosition(-q.s * FING[i][0], off, 0); else mB.setPosition(0, off, 0); mA.multiply(mB); P.m[b].copy(mA); } }
    mB.makeRotationFromEuler(e1.set(ps[3] * D2R * .6, 0, -q.s * ps[3] * D2R * -.5)); mB.setPosition(-q.s * .030, .020, .010); P.m[q.th].copy(H).multiply(mB);
  };
const poseFingers = (P, q, curl, thumb) => { // degrees per joint of every finger, thumb opening in degrees
    const H = P.m[q.hand]; for (let i = 0; i < 4; i++) { mA.copy(H); for (let j = 0; j < 3; j++) { const [b, off] = q.f[i][j]; mB.makeRotationX(curl[i][j] * D2R); if (j === 0) mB.setPosition(-q.s * FING[i][0], off, 0); else mB.setPosition(0, off, 0); mA.multiply(mB); P.m[b].copy(mA); } }
    mB.makeRotationFromEuler(e1.set(thumb * D2R * .6, 0, -q.s * thumb * D2R * -.5)); mB.setPosition(-q.s * .030, .020, .010); P.m[q.th].copy(H).multiply(mB);
  };
const solveArm = (P, q, t) => {
    S0.copy(q.S).applyMatrix4(mB.copy(P.m[P.chest]).multiply(P.inv[P.chest])); if (q.sh) S0.add(q.sh); W.copy(t.p); T.subVectors(W, S0); let L0 = T.length(), mx = (UA + FA) * .996; if (L0 > mx) { S0.addScaledVector(T, (L0 - mx) / L0); L0 = mx; T.subVectors(W, S0); } T.multiplyScalar(1 / L0); // the shoulder reaches forward when the hand is far
    const a = clamp((UA * UA - FA * FA + L0 * L0) / (2 * L0), -UA, UA), h = Math.sqrt(Math.max(0, UA * UA - a * a)); P2.set(q.s * (.62 + 1.4 * (q.el || 0)), -1, -.30); P2.addScaledVector(T, -P2.dot(T)).normalize(); O.copy(S0).addScaledVector(T, a).addScaledVector(P2, h);
    Y.subVectors(O, S0).normalize(); X.crossVectors(P2, T).normalize(); X.multiplyScalar(-1); X.addScaledVector(Y, -X.dot(Y)).normalize(); Z.crossVectors(X, Y); P.m[q.ua].makeBasis(X, Y, Z).setPosition(S0);
    P1.copy(X); Y.subVectors(W, O).normalize(); H0.set(1, 0, 0).applyQuaternion(t.q); X.addScaledVector(Y, -X.dot(Y)).normalize(); H0.addScaledVector(Y, -H0.dot(Y)).normalize(); if (X.dot(H0) < -.2) X.negate(); X.lerp(H0, .55).normalize(); X.addScaledVector(Y, -X.dot(Y)).normalize(); Z.crossVectors(X, Y); P.m[q.fa].makeBasis(X, Y, Z).setPosition(O);
    // keep the upper sleeve from winding up against the forearm
    P1.copy(X); Y.subVectors(O, S0).normalize(); P1.addScaledVector(Y, -P1.dot(Y)).normalize(); Z.crossVectors(P1, Y); P.m[q.ua].makeBasis(P1, Y, Z).setPosition(S0);
    P.m[q.hand].compose(W, t.q, one);
  };

// ───────────────────────────── crew object ─────────────────────────────
/** cfg: {driver:[x,h,z], co:[x,h,z], wheel:{c,r,tilt}, floor, pedalZ, shift:{base,top,paddle}, hb:{base,top}, look} — see polo.js / kitb.js */
export function createCrew(cfg) {
  const lin = (c) => { const q = new THREE.Color(c); return [q.r, q.g, q.b]; }, k = cfg.look, L = { ...k, col: { cuff: lin(k.cuff), balaclava: lin(k.balaclava), panel: lin(k.panel), stripe: lin(k.stripes[0]), glove: lin(k.glove), helmet: lin(k.helmet), peak: lin(k.peak || k.helmet), web: lin(k.web) } };
  const tex = crewAtlas(L), mats = [crewMaterial(tex, cab), crewMaterial(tex, cab)], headMat = crewMaterial(tex, cab), group = new THREE.Group(); group.name = 'crew';
  const fl = cfg.floor, pz = cfg.pedalZ, dx = cfg.driver[0], px = [dx + .125, dx - .005, dx - .125]; // clutch side rest, brake, throttle
  const wh = cfg.wheel, C0 = v3(wh.c), ax = new V3(-1, 0, 0), ay = new V3(0, Math.cos(wh.tilt), Math.sin(wh.tilt)), az = new V3(0, Math.sin(wh.tilt), -Math.cos(wh.tilt)), up = new V3(), out = new V3(), back = new V3(), pp = new V3();
  const tgt = () => ({ p: new V3(), q: new THREE.Quaternion() }), rimT = [tgt(), tgt()], levT = tgt(), hbT = tgt(), cur = [tgt(), tgt()], coT = [tgt(), tgt()], flipT = tgt(), REST = [PI - .10, .10];
  /** hand i on the rim at wheel angle w, thumbs up at a quarter to three */
  const rimHand = (i, w, lift, target) => { const c = Math.cos(w), s = Math.sin(w); pp.copy(C0).addScaledVector(ax, c * wh.r).addScaledVector(ay, s * wh.r); out.set(0, 0, 0).addScaledVector(ax, c).addScaledVector(ay, s); up.set(0, 0, 0).addScaledVector(ax, -s).addScaledVector(ay, c); if (i === 0) up.negate(); pp.addScaledVector(az, lift * .040).addScaledVector(out, lift * .022); back.copy(az); gripFrame(i ? -1 : 1, pp, up, out, back, target); };
  const bk = cfg.book || [cfg.co[0], cfg.co[1] - .405, cfg.co[2] + .275], bookM = M4(bk[0], bk[1], bk[2], -.62), bx = new V3(), by = new V3(), bz = new V3(), bp = new V3(); // y up out of the page, z towards the top edge
  const hold = (tg, ox, oy, oz, fx, fz, nY) => { Y.copy(bx).multiplyScalar(fx).addScaledVector(bz, fz).normalize(); Z.copy(by).multiplyScalar(nY); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y); mA.makeBasis(X, Y, Z); tg.q.setFromRotationMatrix(mA); tg.p.copy(bp).addScaledVector(bx, ox).addScaledVector(by, oy).addScaledVector(bz, oz); };
  /** left hand carries the notebook from below, right hand rests on the page with the pencil */
  const noteHands = (m) => { m.extractBasis(bx, by, bz); bp.setFromMatrixPosition(m); hold(coT[0], .125, -.030, -.035, -1, .55, 1); hold(coT[1], -.112, .040, -.100, .55, 1, -1); };
  rimHand(0, REST[0], 0, rimT[0]); rimHand(1, REST[1], 0, rimT[1]); noteHands(bookM);
  const drv = new Person({ hands: rimT, eye: cfg.driver, feet: [[px[0], fl + .100, pz - .190], [px[2], fl + .100, pz - .190]] }), co = new Person({ hands: coT, eye: cfg.co, co: true, feet: [[cfg.co[0] + .10, fl + .115, pz - .11], [cfg.co[0] - .10, fl + .115, pz - .11]] });
  drv.L = co.L = L;
  // props the driver works: they ride in the same skinned mesh as extra bones
  const pr = {}; const tr = (p) => new THREE.Matrix4().setPosition(v3(p));
  pr.shift = drv.bone('shift', tr(cfg.shift.base)); pr.hb = drv.bone('hb', tr(cfg.hb.base)); pr.ped = px.map((x, i) => drv.bone('ped' + i, tr([x, fl + .035, pz])));
  pr.book = co.bone('book', bookM); pr.page = co.bone('page', bookM.clone().multiply(M4(0, .006, .105))); pr.pen = co.bone('pen', co.side[1].H);
  const parts = [];
  const props = (B) => {
    const met = { color: [.55, .56, .58], surf: [.24, 1, 0, .75] }, blk = { color: [.014, .014, .015], surf: [.45, .1, 0, .7] };
    for (const [b, q, knob] of [[pr.shift, cfg.shift, 1], [pr.hb, cfg.hb, 0]]) {
      const a = v3(q.base), t = v3(q.top), d = new V3().subVectors(t, a).normalize(); B.tube([a, a.clone().lerp(t, .5), t.clone().addScaledVector(d, knob ? .02 : .055)], .0095, b, { n: 6, seg: 12, ...met });
      if (knob) B.geo(new THREE.SphereGeometry(1, 20, 14), M4(t.x + d.x * .045, t.y + d.y * .045, t.z + d.z * .045, 0, 0, 0, .024, .029, .024), b, blk);
      B.tube([t.clone().addScaledVector(d, -.055), t.clone(), t.clone().addScaledVector(d, .052)], (u) => .0158 - .002 * Math.abs(u - .5), b, { n: 8, seg: 14, color: knob ? [.02, .02, .021] : lin('#b0140f'), surf: [.75, 0, 0, .7] });
      B.geo(new THREE.CylinderGeometry(.017, .019, .008, 16), basis(t.clone().addScaledVector(d, -.060), ...(() => { const X = new V3(1, 0, 0).addScaledVector(d, -d.x).normalize(); return [X, d, new V3().crossVectors(X, d)]; })()), b, met);
      B.geo(new THREE.CylinderGeometry(.030, .042, .055, 20), M4(a.x, a.y + .012, a.z), drv.pelvis, { color: [.012, .012, .013], surf: [.85, 0, 0, .5] });
    }
    px.forEach((x, i) => { const w = [.052, .066, .048][i], b = pr.ped[i], cy = fl + (i === 2 ? .125 : .152), pm = M4(x, cy, pz + .030, -.52); B.tube([[x, fl + .03, pz + .055], [x, fl + .10, pz + .046], [x, fl + .155, pz + .036]], .0085, b, { n: 4, seg: 8, color: [.1, .1, .11], surf: [.4, .9, 0, .5] }); B.geo(new THREE.BoxGeometry(w, i === 2 ? .155 : .082, .008), pm, b, { color: [.42, .43, .45], surf: [.34, 1, 0, .6] }); for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) B.geo(new THREE.CylinderGeometry(.0042, .0042, .005, 8), pm.clone().multiply(M4((c - 1) * w * .3, (r - 2) * (i === 2 ? .030 : .015) * .9, -.0045, PI / 2)), b, { color: [.02, .02, .02], surf: [.9, 0, 0, .4] }); });
  };
  const papers = (B) => {
    const m = bookM, b = pr.book, w = .165, h = .215, put = (g, x, y, z, bn, o) => B.geo(g, m.clone().multiply(M4(x, y, z)), bn, o), sheet = (y, bn, up, rect) => { const rows = Array.from({ length: 9 }, (_, r) => Array.from({ length: 5 }, (_, c) => new V3(lerp(w / 2, -w / 2, c / 4), y + .004 * Math.sin(r / 8 * PI) * (bn === pr.page ? 1.6 : .5), lerp(h / 2, -h / 2, r / 8)).applyMatrix4(m))), U = RECT[rect]; B.grid(rows, { surf: [.88, 0, 0, .8], w: () => [[bn, 1]], out: new V3(0, y - (up ? .1 : -.1), 0).applyMatrix4(m), uv: (v, u) => [U[0] + 2 + u * (U[2] - 4), U[1] + 2 + v * (U[3] - 4)] }); };
    put(new THREE.BoxGeometry(w + .008, .003, h + .008), 0, -.006, 0, b, { color: [.24, .02, .016], surf: [.5, 0, 0, .7] }); put(new THREE.BoxGeometry(w, .008, h), 0, -.0005, 0, b, { color: [.75, .72, .62], surf: [.9, 0, 0, .7] }); sheet(.0042, b, true, 'page'); sheet(.0052, pr.page, true, 'page'); sheet(.0050, pr.page, false, 'page');
    for (let i = 0; i < 15; i++) B.geo(new THREE.TorusGeometry(.0062, .0008, 5, 12), m.clone().multiply(M4((i - 7) * .0108, .001, h / 2 + .002, 0, PI / 2)), b, { color: [.6, .61, .63], surf: [.25, 1, 0, .8] });
    const H = co.side[1].H.clone().multiply(M4(.026, .085, .043, .9, 0, .35)); B.geo(new THREE.CylinderGeometry(.0038, .0038, .125, 10), H.clone().multiply(M4(0, .01, 0)), pr.pen, { color: [.35, .02, .015], surf: [.35, 0, 0, .8] }); B.geo(new THREE.CylinderGeometry(.0038, .0008, .016, 10), H.clone().multiply(M4(0, -.06, 0)), pr.pen, { color: [.02, .02, .02], surf: [.4, .3, 0, .8] });
  };
  drv.extra = props; co.extra = papers;
  const skel = (P) => { const bones = P.bind.map((m, i) => { const b = new THREE.Bone(); b.name = P.names[i]; b.matrixAutoUpdate = false; b.matrixWorld.copy(m); return b; }); P.sk = new THREE.Skeleton(bones, P.bind.map(m => m.clone().invert())); return P.sk; };
  const mesh = (g, sk, name) => { const m = new THREE.SkinnedMesh(g, name === 'driver' ? [mats[0], headMat] : [mats[1], mats[1]]); m.bindMode = THREE.DetachedBindMode; m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.name = name; group.add(m); parts.push(m); return m; };
  const gD = drv.build(L), gC = co.build(L), body = mesh(gD, skel(drv), 'driver'), codrv = mesh(gC, skel(co), 'coDriver'), lite = [mesh(drv.build(L, 1), drv.sk, 'driver'), mesh(co.build(L, 1), co.sk, 'coDriver')], sD = drv.sk, sC = co.sk;

  // ── runtime ──
  const mC = new THREE.Matrix4(), mD = new THREE.Matrix4();
  const leg = (P, q, A, pitch) => { const K = P.knee(q.hip, A, q.s); P.m[q.thigh].copy(P.seg(q.hip, K)); P.m[q.shin].copy(P.seg(K, A)); P.m[q.foot].makeRotationX(pitch).setPosition(A); };
  drv.inv = drv.bind.map(m => m.clone().invert()); co.inv = co.bind.map(m => m.clone().invert());
  const about = (P, b, piv, rx, ry, rz, dy = 0) => { mA.makeTranslation(piv.x, piv.y + dy, piv.z).multiply(mB.makeRotationFromEuler(e1.set(rx, ry, rz))).multiply(mB.makeTranslation(-piv.x, -piv.y, -piv.z)); return mA; };
  const st = { t: 0, coBlink: 2, steer: 0, gear: null, motion: null };
  const hipD = drv.at(0, -.58, .03), hipC = co.at(0, -.58, .03), nkD = drv.at(0, -.13, -.10), nkC = co.at(0, -.13, -.10), PA = new V3(), pose = [0, 0, 0, 0], mix = (a, b, t) => { for (let i = 0; i < 4; i++) pose[i] = lerp(POSE[a][i], POSE[b][i], t); return pose; };

  // what the crew does is decided in crewmotion.js (hands, fingers, shoulders, trunk, feet, notebook); here it is put on the bones
  const motion = st.motion = createMotion({ seed: Math.round(cfg.wheel.c[1] * 1e4), paddle: !!cfg.shift.paddle, rest: REST, wheel: cfg.wheel, shift: cfg.shift, hbar: cfg.hb });
  const qi = { steer: 0, throttle: 0, brake: 0, handbrake: 0, gear: 1, shifting: false, shiftDir: 1, shiftSoon: 0, speed: 0, g: { x: 0, y: 1, z: 0 }, slipAngle: 0, airborne: false, rough: 0, impact: 0, impactDir: [0, 0, 1], turn: { dir: 0, grade: 6, tta: 9 }, nitro: 0, mode: 'free' };
  const gp = new V3(), gd = new V3(), sh = [new V3(), new V3()], dq = new THREE.Quaternion(), dq2 = new THREE.Quaternion(), LX = new V3(1, 0, 0);
  let noteAt = 0;
  /** the next bend from the pace notes: direction (+ = left), grade 0 hairpin … 6, seconds until it starts */
  const nextTurn = (car, notes) => {
    const o = qi.turn; o.dir = 0; o.grade = 6; o.tta = 9; if (!notes || !notes.length) return; const s = car.s || 0, v = Math.max(4, qi.speed);
    if (noteAt >= notes.length || (noteAt && notes[noteAt - 1].s > s)) noteAt = 0; while (noteAt < notes.length && notes[noteAt].s < s) noteAt++;
    for (let i = noteAt; i < Math.min(notes.length, noteAt + 4); i++) { const n = notes[i]; if (!n.dir) continue; const t = (n.s - s) / v; if (t > 6) return; o.dir = Math.sign(n.dir); o.grade = n.hairpin ? 0 : clamp((n.grade || 6) - 1, 1, 6); o.tta = t; return; }
  };
  const read = (car, ctx) => {
    const G = car.gForce; qi.g.x = G ? G.x : 0; qi.g.y = G ? G.y ?? 1 : 1; qi.g.z = G ? G.z : 0;
    qi.throttle = car.throttle || 0; qi.brake = car.brake || 0; qi.handbrake = car.handbrake || 0; qi.speed = Math.abs(car.speed || 0); qi.slipAngle = qi.speed > 3 ? clamp(car.slipAngle || 0, -1, 1) : 0; qi.airborne = !!car.airborne; qi.nitro = car.nitro || 0; qi.mode = ctx?.game?.mode || 'free';
    const g = car.gear ?? 1; if (st.gear !== null && g !== st.gear) qi.shiftDir = g > st.gear ? 1 : -1; else if (car.shiftSoon) qi.shiftDir = car.shiftSoon > 0 ? 1 : -1; st.gear = g; qi.gear = g; qi.shifting = !!car.shifting; qi.shiftSoon = Math.abs(car.shiftSoon || 0); qi.rough = car.rough || 0;
    qi.impact = car.impact || 0; const d = car.impactDir; if (qi.impact && d) { qi.impactDir[0] = d.x; qi.impactDir[1] = d.y; qi.impactDir[2] = d.z; }
    nextTurn(car, ctx?.game?.notes);
  };
  /** turn a hand about the point it holds: r = [pitch, yaw, roll about the wheel axis] */
  const twist = (tg, r, k) => { gd.set(0, .079, .0335).applyQuaternion(tg.q); gp.copy(tg.p).add(gd); dq.setFromAxisAngle(az, r[2] * k).multiply(dq2.setFromAxisAngle(ay, r[1] * k)).multiply(dq2.setFromAxisAngle(LX, r[0] * k)); tg.q.premultiply(dq); tg.p.copy(gp).sub(gd.applyQuaternion(dq)); };

  function update(dt, car, steer, ctx) {
    dt = Math.min(dt || 0, .25); st.t += dt; const t = st.t; read(car, ctx);
    if (dt > 0) { const n = Math.max(1, Math.ceil(dt / .034)), s0 = Math.abs(steer - st.steer) > 2.5 ? steer : st.steer; for (let k = 1; k <= n; k++) { qi.steer = lerp(s0, steer, k / n); motion.update(dt / n, qi); qi.impact = 0; } } // held frames (Pop Space) are caught up in small steps
    st.steer = steer; const o = motion.out, c = o.co;
    // ── trunks and heads
    for (const [P, piv, r] of [[drv, hipD, o.chest], [co, hipC, c.chest]]) { about(P, P.chest, piv, r.rx, r.ry, r.rz, r.dy); P.m[P.chest].copy(mA).multiply(P.bind[P.chest]); P.m[P.pelvis].copy(P.bind[P.pelvis]); }
    const headSet = (P, piv, n, h, nk, lid) => { const ch = mC.copy(P.m[P.chest]).multiply(P.inv[P.chest]); about(P, P.neck, piv, n.rx * nk, n.ry * nk, n.rz * nk); P.m[P.neck].copy(ch).multiply(mA).multiply(P.bind[P.neck]); about(P, P.head, piv, h.rx, h.ry, h.rz); P.m[P.head].copy(ch).multiply(mA).multiply(P.bind[P.head]); P.m[P.lid].copy(P.m[P.head]).multiply(P.inv[P.head]).multiply(P.bind[P.lid]).multiply(mB.makeRotationX(lid)); };
    headSet(drv, nkD, o.neck, o.head, 1, o.blink * .95);
    st.coBlink -= dt; if (st.coBlink < 0) st.coBlink = 2.2 + Math.random() * 3.5; headSet(co, nkC, c.head, c.head, .45, (st.coBlink < .14 ? Math.sin(st.coBlink / .14 * PI) : 0) * .95 + clamp(c.head.rx / .5, 0, 1) * .3);
    // ── lever and handbrake, then the hands on whatever they hold
    for (const [q3, b, ang, tg] of [[cfg.shift, pr.shift, o.lever, levT], [cfg.hb, pr.hb, o.hb, hbT]]) { P1.fromArray(q3.base); drv.m[b].makeRotationX(ang).setPosition(P1); pp.fromArray(q3.top).sub(P1).applyMatrix4(mB.makeRotationX(ang)).add(P1); up.copy(pp).sub(P1).normalize(); out.set(-1, 0, .25); back.set(0, 0, -1); gripFrame(-1, pp, up, out, back, tg); }
    for (let i = 0; i < 2; i++) {
      const q = drv.side[i], h = o.hands[i], tg = cur[i], held = h.lever + h.hb; rimHand(i, h.rimAngle, 0, tg);
      tg.p.addScaledVector(ax, h.off[0]).addScaledVector(ay, h.off[1]).addScaledVector(az, h.off[2]);
      if (held > .0005) { const k2 = held > .999 ? 1 : held, u = h.hb / held; T.copy(levT.p).lerp(hbT.p, u); dq.copy(levT.q).slerp(hbT.q, u); tg.p.lerp(T, k2); tg.q.slerp(dq, k2); }
      twist(tg, h.rot, 1 - .8 * held * held);
      q.sh = sh[i].set(h.shoulder[0], h.shoulder[1], h.shoulder[2]); q.el = h.elbow; solveArm(drv, q, tg); poseFingers(drv, q, h.curl, h.thumb);
    }
    // ── feet: the heel stays down, the sole works the pedal
    { const L1 = drv.side[0], R1 = drv.side[1], fl0 = o.feet[0], fr = o.feet[1], bf = clamp(fl0.x, 0, 1); PA.copy(L1.A); PA.x = lerp(PA.x, px[1] + .012, bf); PA.y += .024 * fl0.lift * (1 - fl0.press) + .014 * bf; PA.z += .018 * fl0.press - .012 * bf; leg(drv, L1, PA, .10 * fl0.press - .07 * fl0.lift); PA.copy(R1.A); PA.z += .010 * fr.press; PA.y += .003 * fr.lift; leg(drv, R1, PA, .20 * fr.press - .16 * fr.lift); [0, fl0.press * .16, fr.press * .20].forEach((a, i) => drv.m[pr.ped[i]].makeRotationX(a).setPosition(px[i], fl + .035, pz)); }
    // ── co-driver: notebook on the lap, held down when it gets rough, right hand rubs up the corner and turns the page
    const bkr = c.book; mC.makeRotationFromEuler(e1.set(bkr.rx, bkr.ry, bkr.rz)).setPosition(-bkr.rz * .12, bkr.dy, 0); T.setFromMatrixPosition(bookM); mD.makeTranslation(T.x, T.y, T.z).multiply(mC).multiply(mB.makeTranslation(-T.x, -T.y, -T.z)).multiply(bookM); co.m[pr.book].copy(mD);
    const ang = clamp(c.page, 0, 1) * 3.0; co.m[pr.page].copy(mD).multiply(mB.makeTranslation(0, .006, .105)).multiply(mB.makeRotationX(ang));
    noteHands(mD);
    if (c.reach > .001) { flipT.q.copy(coT[1].q); flipT.p.copy(bp).addScaledVector(bx, -.092).addScaledVector(by, .022 + Math.sin(ang) * .185).addScaledVector(bz, .105 - Math.cos(ang) * .185); coT[1].p.lerp(flipT.p, c.reach); }
    for (let i = 0; i < 2; i++) { const q = co.side[i]; q.el = .16 * c.brace; solveArm(co, q, coT[i]); if (i) poseFingers(co, q, c.curl, 6 - 12 * c.reach); else { for (let k = 0; k < 4; k++) pose[k] = lerp(POSE.hold[k], POSE.pinch[k], .45 * c.brace); poseHand(co, q, pose); } leg(co, q, q.A, 0); }
    co.m[pr.pen].copy(co.m[co.side[1].hand]);
    for (const [P, sk] of [[drv, sD], [co, sC]]) for (let i = 0; i < P.m.length; i++) sk.bones[i].matrixWorld.copy(P.m[i]);
    if (ctx && ctx.camera && group.parent) { T.copy(ctx.camera.position); group.worldToLocal(T); const d = T.distanceTo(drv.E); headMat.visible = d > .34; const far = d > 2.6; body.visible = codrv.visible = !far; lite[0].visible = lite[1].visible = far; }
  }
  for (const m of lite) m.visible = m.castShadow = false; body.castShadow = codrv.castShadow = false; update(0, { gear: 1 }, 0, null);
  return { group, update, materials: [...mats, headMat], meshes: { body, codrv }, lite, report: { driver: drv.report, coDriver: co.report }, state: st, dispose() { for (const p of parts) { p.geometry.dispose(); } sD.dispose(); sC.dispose(); for (const m of [...mats, headMat]) m.dispose(); tex.dispose(); } };
}
