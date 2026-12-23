// Water and snow on glass, simulated drop by drop: rain hits a pane, sits, grows, meets its neighbours, lets go, is dragged by
// gravity and by the wind of driving, leaves a wet trail with beads in it, and is really pushed away by the wiper blades.
// Three panes: windscreen, side windows (shared), and the front of the outside camera.
// Each pane keeps one picture: R = height of the water in metres, G = how white with snow.
import * as THREE from 'three';
import { rng } from '../core/noise.js';
import { target } from '../sky/fsq.js';

const MAXI = 5120, HEAD = 'precision highp float;\nprecision highp sampler2D;\n';
const VS = HEAD + `in vec3 position;in vec4 a0,a1,a2;uniform vec4 uMap;out vec2 vD;flat out vec4 vK;
void main(){vec2 q=position.xy*2.;vD=q;vK=vec4(a1.zw,a2.xy);vec2 e=q*a0.zw,p=a0.xy+vec2(a1.x*e.x-a1.y*e.y,a1.y*e.x+a1.x*e.y);gl_Position=vec4((p-uMap.xy)/uMap.zw*2.-1.,0.,1.);}`;
// vK: x height, y snow, z shape (0 drop, 1 ribbon, 2 flake, 3 blade), w seed
const FS = HEAD + `in vec2 vD;flat in vec4 vK;out vec4 o;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
void main(){float d=dot(vD,vD);
#ifdef ERASE
 float m=vK.z>2.5?smoothstep(1.,.85,abs(vD.x))*step(abs(vD.y),1.):smoothstep(1.,.6,abs(vD.x))*smoothstep(1.,.96,abs(vD.y));o=vec4(m*vK.x);
#else
 if(vK.z<.5){if(d>=1.)discard;o=vec4(vK.x*(1.-d),vK.y,0.,1.);}
 else if(vK.z<1.5){float a=1.-vD.x*vD.x;o=vec4(vK.x*a*smoothstep(1.,.7,abs(vD.y))*(.7+.6*vn(vec2(vK.w*91.,vD.y*3.+vK.w*17.))),0.,0.,1.);}
 else{float a=atan(vD.y,vD.x),r=sqrt(d)*(1.12+.30*cos(a*6.+vK.w*6.)*(1.-.4*sqrt(d))+.55*(vn(vD*2.6+vK.w*50.)-.5)),m=1.-smoothstep(.45,1.,r);if(m<=.01)discard;o=vec4(vK.x*m,vK.y*m*(.72+.4*vn(vD*7.+vK.w*31.)),0.,1.);}
#endif
}`;
const quad = new THREE.BufferAttribute(new Float32Array([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0]), 3);
const DRY = HEAD + 'uniform vec3 uD;out vec4 o;void main(){o=vec4(uD.y,uD.z,0.,uD.x);}', FULL = HEAD + 'in vec3 position;out vec2 vUv;void main(){vUv=position.xy+.5;gl_Position=vec4(position.xy*2.,0.,1.);}';
const COPY = HEAD + 'uniform sampler2D tT;in vec2 vUv;out vec4 o;void main(){o=max(texture(tT,vUv),0.);}';
const raw = (vertexShader, fragmentShader, uniforms, x) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, ...x });
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

class Pane {
  /** px: picture size; box: [x, y, w, h] of the pane in its own units; u: size of things relative to a windscreen in metres */
  constructor(px, box, u, flow, o = {}) {
    this.box = box; this.u = u; this.flow = flow; this.o = { big: 90, fine: 2300, cap: 850, clear: null, dry: .12, ...o }; this.px = px; this.D = []; this.R = rng(px[0] + px[1] * 7 + Math.round(u * 100)); this.blades = null; this.prev = null; this.dirs = [0, 0]; this.accB = this.accF = this.accS = 0; this.empty = true; this.t = 0;
    this.G = new Map(); this.rt = null; this.axes = this.o.axes;
  }
  _init() {
    const m = { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: this.o.wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, wrapT: this.o.wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping };
    this.fine = target(...this.px, m); this.rt = target(...this.px, { ...m, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', quad); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = [0, 1, 2].map((i) => { const at = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('a' + i, at); return at; });
    const f = this.full = new THREE.BufferGeometry(); f.setAttribute('position', quad); f.setIndex([0, 1, 2, 0, 2, 3]);
    const U = { uMap: { value: new THREE.Vector4(...this.box) } }; this.uD = { value: new THREE.Vector3(1, 0, 0) };
    this.mStamp = raw(VS, FS, U, { blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.mErase = raw(VS, FS, U, { defines: { ERASE: 1 }, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor });
    this.mDry = raw(FULL, DRY, { uD: this.uD }, { blendEquation: THREE.ReverseSubtractEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor });
    this.mCopy = raw(FULL, COPY, { tT: { value: this.fine.texture } }, { blending: THREE.NoBlending });
    this.mesh = new THREE.Mesh(g, this.mStamp); this.mesh.frustumCulled = false; this.fmesh = new THREE.Mesh(f, this.mDry); this.fmesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.mesh, this.fmesh); this.fresh = true;
  }
  _put(list, x, y, rx, ry, c, s, h, snow, kind) { const n = list.length / 12; if (n >= MAXI) return; list.push(x, y, rx, ry, c, s, h, snow, kind, this.R(), 0, 0); }
  _draw(r, list, mat, rt) { const n = list.length / 12; if (!n) return; for (let k = 0; k < 3; k++) { const a = this.a[k].array; for (let i = 0; i < n; i++) { const p = i * 12 + k * 4; a[i * 4] = list[p]; a[i * 4 + 1] = list[p + 1]; a[i * 4 + 2] = list[p + 2]; a[i * 4 + 3] = list[p + 3]; } this.a[k].clearUpdateRanges(); this.a[k].addUpdateRange(0, n * 4); this.a[k].needsUpdate = true; } this.geo.instanceCount = n; this.mesh.material = mat; this.mesh.visible = true; this.fmesh.visible = false; r.setRenderTarget(rt); r.render(this.scene, cam); }
  _full(r, mat, rt) { this.fmesh.material = mat; this.fmesh.visible = true; this.mesh.visible = false; r.setRenderTarget(rt); r.render(this.scene, cam); }
  spot() { const [x, y, w, h] = this.box, R = this.R; for (let k = 0; k < 6; k++) { const a = x + w * R(), b = y + h * R(); if (!this.o.clear || R() < this.o.clear(a, b)) return [a, b]; } return null; }
  /** env: rain, snow 0..1, speed m/s, warm 0..1 (melts snow) */
  step(renderer, dt, e) {
    if (e.rain < .02 && e.snow < .02 && this.empty) return false;
    if (!this.rt) this._init();
    const R = this.R, u = this.u, D = this.D, erase = [], stamp = [], top = [], [bx, by, bw, bh] = this.box, H = .55; this.t += dt;
    // ---- arrivals
    this.accF = Math.min(this.accF + e.rain * this.o.fine * dt, 900); this.accB = Math.min(this.accB + e.rain * this.o.big * dt, 90); this.accS = Math.min(this.accS + e.snow * (this.o.flakes ?? 420) * dt, 300);
    for (; this.accF >= 1; this.accF--) { const p = this.spot(); if (!p) continue; const r = (.00080 + .00140 * R() ** 2.2) * u; this._put(stamp, p[0], p[1], r * (.8 + .4 * R()), r, 1, 0, H * r, 0, 0); }
    for (; this.accB >= 1; this.accB--) { const p = this.spot(); if (!p || D.length >= this.o.cap) continue; const r = (.00100 + .0022 * R() ** 2.2) * u; D.push({ x: p[0], y: p[1], r, vx: 0, vy: 0, s: R(), a: 0, d: 0 });
      for (let k = 0; k < 3; k++) { const a = R() * 6.283, q = r * (1.6 + 2.6 * R()), t = r * (.14 + .2 * R()); this._put(stamp, p[0] + Math.cos(a) * q, p[1] + Math.sin(a) * q, t, t, 1, 0, H * t, 0, 0); } }
    for (; this.accS >= 1; this.accS--) { let p = this.spot(); if (!p) continue; if (this.o.pile && R() < .45) p = [p[0], by + bh * (.165 - Math.log(1 - R() * .98) * .07)]; const r = (.0016 + .0042 * R() ** 2) * u, a = R() * 6.283; this._put(stamp, p[0], p[1], r, r * (.8 + .3 * R()), Math.cos(a), Math.sin(a), r * .05, .42 + .55 * R(), 2); if (R() < .10 * e.warm && D.length < this.o.cap) D.push({ x: p[0], y: p[1], r: r * .45, vx: 0, vy: 0, s: R(), a: 0, d: 0 }); }
    // ---- blades: everything between where a blade was and where it is now goes with it
    const B = this.blades, old = this.prev; let sweep = null;
    if (B && old && B.length === old.length) for (let k = 0; k < B.length; k++) { const b = B[k], a0 = old[k].a, da = b.a - a0; if (Math.abs(da) < 1e-5) continue; (sweep ??= []).push([b, Math.min(a0, b.a) - .012, Math.max(a0, b.a) + .012]);
      const n = Math.min(24, Math.ceil(Math.abs(da) / .03) + 1), L = (b.r1 - b.r0) / 2, m = (b.r1 + b.r0) / 2, w = b.r1 * Math.abs(da) / n * .5 + .004; for (let i = 0; i <= n; i++) { const a = a0 + da * i / n; this._put(erase, b.x + Math.cos(a) * m, b.y + Math.sin(a) * m, w, L, Math.cos(a - Math.PI / 2), Math.sin(a - Math.PI / 2), 1, 0, 3); }
      const wet = Math.min(1, e.rain * 1.4 + e.snow * .5); if (wet > .05) for (let i = 0; i < 5; i++) { const q = b.r0 + (b.r1 - b.r0) * ((i * .213 + k * .37 + .09) % 1), a = a0 + da / 2; this._put(stamp, b.x + Math.cos(a) * q, b.y + Math.sin(a) * q, .0011 + .0012 * R(), q * Math.abs(da) * .62, Math.cos(a), Math.sin(a), .00016 * wet, 0, 1); } // a worn lip leaves fine arcs
      const dir = Math.sign(da); if (this.dirs[k] && dir !== this.dirs[k] && wet > .05) for (let i = 0; i < 16 * wet; i++) { const q = b.r0 + (b.r1 - b.r0) * R(), a = a0 - dir * -.02, r = (.0010 + .0016 * R()) * u; if (D.length < this.o.cap) D.push({ x: b.x + Math.cos(a) * q, y: b.y + Math.sin(a) * q, r, vx: 0, vy: 0, s: R(), a: 1, d: 0 }); }
      this.dirs[k] = dir; }
    this.prev = B ? B.map((b) => ({ ...b })) : null;
    // ---- drops
    const cell = .006 * u, G = this.G; G.clear(); for (const p of D) { const k = Math.floor(p.x / cell) * 8192 + Math.floor(p.y / cell); const a = G.get(k); if (a) a.push(p); else G.set(k, [p]); }
    const f = [0, 0], X = this.axes[0], Y = this.axes[1], fg = e.f, gx = fg ? fg.x * X.x + fg.y * X.y + fg.z * X.z : 0, gy = fg ? fg.x * Y.x + fg.y * Y.y + fg.z * Y.z : -5;
    for (const p of D) {
      if (p.dead) continue; p.a += dt;
      if (sweep) for (const [b, lo, hi] of sweep) { const dx = p.x - b.x, dy = p.y - b.y, q = Math.hypot(dx, dy); if (q > b.r0 && q < b.r1) { const a = Math.atan2(dy, dx); if (a > lo && a < hi) { p.dead = true; break; } } } if (p.dead) continue;
      this.flow(p.x, p.y, e.speed, f); f[0] += gx + (R() - .5) * e.vib * 14; f[1] += gy + (R() - .5) * e.vib * 20; const F = Math.hypot(f[0], f[1]), rc = .0023 * u * Math.sqrt(5 / Math.max(F, .5)) * (.55 + .6 * p.s) / (1 + 1.6 * e.vib), x0 = p.x, y0 = p.y;
      let tv = p.r > rc ? Math.min(.75, .020 * F * (p.r / rc - .75)) * u : 0; if (tv && Math.sin(p.x * 310 / u + p.y * 170 / u + p.s * 40) > .72) tv *= .25; // it hesitates where the glass is greasy
      const wob = Math.sin(p.y * 120 / u + p.x * 60 / u + p.s * 30) * .34, c = Math.cos(wob), s = Math.sin(wob), ux = F ? (f[0] * c - f[1] * s) / F : 0, uy = F ? (f[0] * s + f[1] * c) / F : 0, k = Math.min(1, dt * (tv > 0 ? 9 : 22)); p.vx += (ux * tv - p.vx) * k; p.vy += (uy * tv - p.vy) * k; p.x += p.vx * dt; p.y += p.vy * dt;
      const L = Math.hypot(p.x - x0, p.y - y0), v = L / Math.max(dt, 1e-4);
      if (L > 2e-5 * u) {
        const cx = (p.x - x0) / L, cy = (p.y - y0) / L, C = cy, S = -cx; // local y runs along the motion
        this._put(erase, (p.x + x0) / 2, (p.y + y0) / 2, p.r * .8, L / 2 + p.r * .4, C, S, 1, 0, 1); this._put(stamp, (p.x + x0) / 2 - cx * p.r * .6, (p.y + y0) / 2 - cy * p.r * .6, p.r * .52, L / 2 + p.r * .7, C, S, p.r * .11, 0, 1);
        p.d += L; if (p.d > p.r * (3 + 8 * p.s)) { p.d = 0; const r = p.r * (.16 + .26 * R()); this._put(stamp, x0 - cx * p.r + (R() - .5) * p.r * .5, y0 - cy * p.r + (R() - .5) * p.r * .5, r * .85, r * 1.15, C, S, H * r, 0, 0); p.s = (p.s * 7.13 + .37) % 1; }
        p.r = Math.max(p.r - L * .0030 * (1 - .75 * e.rain), .0004 * u);
      }
      if (e.rain < .05) p.r -= dt * .00005 * u;
      // meets another drop: one drop
      const gi = Math.floor(p.x / cell), gj = Math.floor(p.y / cell); if (L > 0 || p.a < dt * 2) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = G.get((gi + i) * 8192 + gj + j); if (a) for (const q of a) if (q !== p && !q.dead && q.r <= p.r && Math.hypot(q.x - p.x, q.y - p.y) < (q.r + p.r) * .82) { q.dead = true; p.r = Math.min(.0052 * u, Math.cbrt(p.r ** 3 + q.r ** 3)); } }
      if (p.r < .0005 * u || p.x < bx - .01 || p.x > bx + bw + .01 || p.y < by - .01 || p.y > by + bh + .01) { if (p.r >= .0005 * u || p.a < 1) p.dead = true; else { p.dead = true; this._put(stamp, p.x, p.y, p.r, p.r, 1, 0, H * p.r, 0, 0); } continue; }
      const st = Math.min(1.3, v / u * 7), hit = p.a < .07 ? 1 + 1.1 * (1 - p.a / .07) : 1, il = v > 1e-4 ? 1 / v : 0, C = v > 1e-4 ? p.vy * il : 1, S = v > 1e-4 ? -p.vx * il : 0; this._put(top, p.x, p.y, p.r * hit * (1 - .12 * st) * (.92 + .16 * p.s), p.r * hit * (1 + .35 * st), C, S, H * p.r / hit, 0, 0);
      if (st > .1) this._put(top, p.x + S * p.r * .95 * st, p.y - C * p.r * .95 * st, p.r * .62, p.r * (.7 + .9 * st), C, S, H * p.r * .62, 0, 0);
    }
    if (D.some((p) => p.dead)) this.D = D.filter((p) => !p.dead);
    // ---- draw
    const ac = renderer.autoClear, rt0 = renderer.getRenderTarget(), al = renderer.getClearAlpha(); renderer.autoClear = false;
    if (this.fresh) { this.fresh = false; renderer.getClearColor(this._c ??= new THREE.Color()); renderer.setClearColor(0, 0); for (const t of [this.fine, this.rt]) { renderer.setRenderTarget(t); renderer.clear(true, false, false); } renderer.setClearColor(this._c, al); }
    const rate = this.o.dry * (e.rain > .05 ? 1 : 2.2); this.uD.value.set(Math.exp(-dt * rate), 5e-5 * u * dt * (e.rain > .05 ? 1 : .6), dt * (.004 + .032 * e.warm)); this._full(renderer, this.mDry, this.fine);
    this._draw(renderer, erase, this.mErase, this.fine); this._draw(renderer, stamp, this.mStamp, this.fine); this._full(renderer, this.mCopy, this.rt); this._draw(renderer, top, this.mStamp, this.rt);
    renderer.setRenderTarget(rt0); renderer.autoClear = ac;
    this.quiet = e.rain > .02 || e.snow > .02 || this.D.length ? 0 : (this.quiet || 0) + dt; this.empty = this.quiet > 45; return true;
  }
  wipeAll() { this.D.length = 0; this.fresh = true; this.empty = true; this.prev = null; }
}

const air = (v) => Math.min(34, (v / 17) ** 2 * 6);
export const WATER = {
  ws: new Pane([2048, 1024], [-.85, -.13, 1.7, .85], 2.3, (x, y, v, o) => { const A = air(v); o[0] = x * .75 * A; o[1] = A; }, { pile: true, fine: 2600, big: 380, cap: 1500, flakes: 1000, axes: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, .5, -.866)] }),
  side: new Pane([1536, 768], [-.85, .02, 1.7, .85], 2.2, (x, y, v, o) => { const A = air(v); o[0] = -A * .9; o[1] = A * .10; }, { big: 210, fine: 1700, cap: 900, flakes: 420, wrap: true, axes: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)] }),
  rear: new Pane([1024, 512], [-.85, .02, 1.7, .85], 2.2, (x, y, v, o) => { const A = air(v); o[0] = x * .12 * A; o[1] = A * .10; }, { big: 90, fine: 700, cap: 420, flakes: 420, wrap: true, axes: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, .8, .6)] }),
  lens: new Pane([1536, 704], [-1.2, -.55, 2.4, 1.1], 4.2, (x, y, v, o) => { const A = air(v) * .8, l = Math.hypot(x, y) + .05; o[0] = x / l * A; o[1] = (y + .08) / l * A; }, { axes: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)], big: 15, fine: 62, flakes: 26, cap: 170, dry: .45, clear: (x, y) => { const q = Math.min(1, Math.max(0, (Math.hypot(x * .8, y) - .16) / .5)); return .06 + .94 * q * q * (3 - 2 * q); } }),
  uniforms: { tWs: { value: null }, tSd: { value: null }, tRr: { value: null }, uWater: { value: 0 } },
  /** weather arrives at once (a new race, a test): let the glass look as if it had been raining for a while */
  _warm(p, r, e) { const dt = e.snow > e.rain ? .16 : .06; for (let i = 0; i < 46; i++) p.step(r, dt, e); },
  vib: 0, fWorld: new THREE.Vector3(0, -9.8, 0), fCar: new THREE.Vector3(0, -9.8, 0), fCam: new THREE.Vector3(0, -9.8, 0), _a: new THREE.Vector3(), _q: new THREE.Quaternion(),
  /** gravity minus the car's own acceleration: braking throws the water forward, a left-hander throws it right, a bump shakes it loose */
  feel(dt, car) { if (!(dt > 0) || !car.accel) return; const a = this._a.copy(car.accel).clampLength(0, 45).multiplyScalar(-1.35); a.y -= 9.8; const d = a.distanceTo(this.fWorld); this.fWorld.lerp(a, 1 - Math.exp(-dt * 13)); this.vib += (Math.min(1, Math.max(0, d - 2.5) / 14) - this.vib) * (1 - Math.exp(-dt * (d > 6 ? 20 : 5))); this.fCar.copy(this.fWorld).applyQuaternion(this._q.copy(car.quat).invert()); },
  cabin(renderer, dt, ctx) {
    const { env, car } = ctx; if (!car) return; const tun = env.inTunnel || 0, e = { rain: (env.rain || 0) * (1 - tun), snow: (env.snowfall || 0) * (1 - tun), speed: Math.abs(car.speed || 0), warm: Math.min(1, Math.max(0, ((env.temperature ?? 5) + 7) / 9)), vib: this.vib, f: this.fCar };
    const on = e.rain > .02 || e.snow > .02, first = on && this.ws.empty; dt = Math.min(dt, .05); this.feel(dt, car);
    if (first) { const b = this.ws.blades; this.ws.blades = null; this._warm(this.ws, renderer, e); this._warm(this.side, renderer, e); this._warm(this.rear, renderer, e); this.ws.blades = b; }
    if (dt > 0) { this.ws.step(renderer, dt, e); if ((this.n = (this.n | 0) + 1) & 1) this.side.step(renderer, dt + (this.held || dt), e); else this.rear.step(renderer, dt + (this.held || dt), e); this.held = dt; }
    const U = this.uniforms; if (this.ws.rt) { U.tWs.value = this.ws.rt.texture; U.tSd.value = this.side.rt.texture; U.tRr.value = this.rear.rt.texture; } U.uWater.value = this.ws.rt && !this.ws.empty ? 1 : 0;
  },
};
{ const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; WATER.uniforms.tWs.value = WATER.uniforms.tSd.value = WATER.uniforms.tRr.value = t; }

/** p in metres on the pane (y up).  beads(): xy = slope in drop radii, z = cover; gIce = snow stuck there */
export const BEADS = `uniform sampler2D uScr,tWs,tSd,tRr;uniform vec4 uScrP;uniform float uWater;float gIce=0.,gWh=0.;
vec3 beads(vec2 p,float wet,float run){if(uWater<.5)return vec3(0.);bool ws=run>.75,rr=run>.25;vec4 m=ws?vec4(-.85,-.13,1.7,.85):vec4(-.85,.02,1.7,.85);vec2 uv=(p-m.xy)/m.zw,dx=dFdx(uv),dy=dFdy(uv);if(ws&&(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.))return vec3(0.);
 float px=ws?1./2048.:rr?1./1024.:1./1536.,e=max(px,.5*max(length(dx),length(dy)));vec2 k=vec2(e,e*2.);
 #define WT(q) (ws?textureGrad(tWs,q,dx,dy).rg:rr?textureGrad(tRr,q,dx,dy).rg:textureGrad(tSd,q,dx,dy).rg)
 vec2 c=WT(uv);gIce=clamp(c.g,0.,1.);gWh=c.r;float a=WT(uv+vec2(k.x,0.)).r-WT(uv-vec2(k.x,0.)).r,b=WT(uv+vec2(0.,k.y)).r-WT(uv-vec2(0.,k.y)).r;vec2 g=vec2(a/(2.*k.x*m.z),b/(2.*k.y*m.w));return vec3(clamp(-g/1.1,-1.15,1.15),smoothstep(.00002,.00016,c.r));}
/** premultiplied colour of the water: every drop shows last frame's picture upside down, dark towards its rim, with the sky in its top */
vec4 beadCol(vec3 b){vec2 u=gl_FragCoord.xy*uScrP.xy;float l=length(b.xy);vec3 c=texture2D(uScr,clamp(vec2(u.x-b.x*.15,.69+(u.y-.69)*.35-b.y*.17),.004,.996)).rgb,e=texture2D(uScr,clamp(u+vec2(b.x*.03,.17),.004,.996)).rgb;
 c=mix(c,e,.12*smoothstep(-.3,.8,b.y));c*=mix(1.12,.40,smoothstep(.45,1.,l));c+=e*.9*smoothstep(.34,.08,length(b.xy-vec2(-.32,.46)));float a=b.z*mix(mix(.07,.68,smoothstep(.0003,.0010,gWh)),.95,smoothstep(.06,.34,l));return vec4(c*a,a);}
/** snow on the pane, lit from behind by the sky */
vec4 iceCol(float s){vec2 u=gl_FragCoord.xy*uScrP.xy;vec3 e=texture2D(uScr,clamp(u+vec2(.03,.12),.004,.996)).rgb+texture2D(uScr,clamp(u+vec2(-.05,.05),.004,.996)).rgb+texture2D(uScr,clamp(vec2(.5,.80),.004,.996)).rgb;float L=dot(e,vec3(.0709,.2384,.0241));float a=smoothstep(.05,.45,s)*.95;return vec4(mix(e*.333,vec3(L)*vec3(.95,1.,1.07),.7)*mix(.74,.40,smoothstep(.2,.9,s))*a,a);}`;
if (typeof location !== "undefined" && /[?&]dbg/.test(location.search)) globalThis.WATER = WATER;
