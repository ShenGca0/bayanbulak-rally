// The crew's body: ONE closed quad cage (torso, sleeves, gloves with five extruded fingers, trousers, boots, collar, neck, head)
// refined with Catmull-Clark subdivision, so there is no seam, open section or stacked tube anywhere on the person.
// Cloth, suede, knit and webbing are baked here too: fold/seam relief in an atlas plus tiling weave relief per material.
import * as THREE from 'three';

const V3 = THREE.Vector3, PI = Math.PI, D2R = PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const AW = 2048, AH = 1024;
export const RECT = { torso: [0, 0, 1024, 640], sleeve: [1024, 0, 512, 512], leg: [1536, 0, 512, 512], helmet: [0, 640, 768, 384], head: [768, 640, 640, 384], glove: [1408, 512, 384, 256], finger: [1408, 768, 256, 256], page: [1664, 768, 256, 256], carbon: [1792, 512, 128, 128], boot: [1792, 640, 128, 128], web: [1920, 512, 128, 512], white: [1040, 530, 60, 60] };
// size in metres of each cloth island (around, along): relief slopes and thread size come from it
const SIZE = { torso: [1.0, .55], sleeve: [.36, .547], leg: [.46, .86], head: [.36, .22], glove: [.225, .163], finger: [.066 * 1.3, .084], boot: [.27, .30], web: [.049, .52] };
const FONT = '"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",Arial,sans-serif';
// atlas column of an angle on the head: twice the resolution across the face
const headU = (phi) => { const a = Math.abs(phi), f = a < 60 ? a / 60 * .8 : .8 + (a - 60) / 120 * .2; return .5 - .5 * Math.sign(phi) * f; };
const EL0 = 50, EL1 = -65, headV = (el) => clamp((EL0 - el) / (EL0 - EL1), 0, 1), fingerX = (u) => (u + .15) / 1.3;

// ───────────────────────────── cloth folds (metres, shared by every suit) ─────────────────────────────
let FOLDS = null;
function folds() {
  if (FOLDS) return FOLDS; const H = new Float32Array(AW * AH); let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, rr = (a, b) => a + (b - a) * R();
  /** one crease: a tapering ridge along a bent line with a trough beside it; w and amp in metres */
  const fold = (reg, u0, v0, u1, v1, bend, w, amp) => {
    const [rx, ry, rw, rh] = RECT[reg], [mu, mv] = SIZE[reg], X0 = u0 * mu, Y0 = v0 * mv, X1 = u1 * mu, Y1 = v1 * mv, dx = X1 - X0, dy = Y1 - Y0, L = Math.hypot(dx, dy) || 1e-6, tx = dx / L, ty = dy / L, sx = mu / rw, sy = mv / rh, pad = w * 3.4 + Math.abs(bend) * L, stiff = rr(1.25, 1.9);
    const x0 = Math.floor((Math.min(X0, X1) - pad) / sx), x1 = Math.ceil((Math.max(X0, X1) + pad) / sx), y0 = Math.max(0, Math.floor((Math.min(Y0, Y1) - pad) / sy)), y1 = Math.min(rh - 1, Math.ceil((Math.max(Y0, Y1) + pad) / sy));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x * sx - X0, py = y * sy - Y0, t = (px * tx + py * ty) / L; if (t < -.1 || t > 1.1) continue; let d = -px * ty + py * tx - bend * L * 4 * t * (1 - t); d = d > 0 ? d * stiff : d; const q = d / w; if (q > 3.4 || q < -3.4) continue;
      const k = ss(-.1, .28, t) * ss(1.1, .62, t); H[(ry + y) * AW + rx + ((x % rw) + rw) % rw] += (reg === 'sleeve' ? 2.6 : 1.9) * amp * k * (Math.exp(-q * q * 1.5) - .42 * Math.exp(-(q * q) * .38));
    }
  };
  // sleeve: u .5 is the crook of the elbow, .2/.8 the outside of the arm, v .52 the elbow
  for (let i = 0; i < 9; i++) { const v = .445 + i * .0185, h = .10 + .055 * R(), o = rr(-.03, .03); fold('sleeve', .5 - h + o, v + rr(-.02, .02), .5 + h + o, v + rr(-.02, .02), rr(-.10, .10), rr(.0045, .0075), rr(.0018, .0034)); }
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const up = i % 2 ? 1 : -1, a = rr(.05, .14); fold('sleeve', .5 + s * a, .52 + up * rr(.01, .05), .5 + s * (a + rr(.14, .30)), .52 + up * rr(.10, .24), s * up * rr(.02, .10), rr(.007, .012), rr(.0014, .0028)); }
  for (let i = 0; i < 11; i++) { const u = rr(0, 1), l = rr(.16, .36); fold('sleeve', u, .80 + i * .0145, u + l, .80 + i * .0145 + rr(-.022, .022), rr(-.06, .06), rr(.0045, .0075), rr(.0014, .0028)); }
  for (let i = 0; i < 9; i++) { const u = rr(0, 1); fold('sleeve', u, rr(.0, .05), u + rr(-.16, .16), rr(.14, .30), rr(-.08, .08), rr(.007, .013), rr(.0012, .0024)); }
  for (let i = 0; i < 16; i++) { const u = rr(0, 1), v = i < 8 ? rr(.06, .42) : rr(.58, .80); fold('sleeve', u, v, u + rr(-.13, .13), v + rr(.05, .13), rr(-.14, .14), rr(.0035, .0055), rr(.0009, .0017)); }
  for (let i = 0; i < 6; i++) { const u = rr(0, 1); fold('sleeve', u, rr(.60, .68), u + rr(-.14, .14), rr(.76, .84), rr(-.07, .07), rr(.007, .011), rr(.0010, .0018)); }
  // jacket: compression across the lap, pulls from the armpits, soft drape under the harness
  for (let i = 0; i < 12; i++) { const c = .5 + rr(-.10, .10), h = rr(.05, .13), v = .42 + i * .040; fold('torso', c - h, v + rr(-.02, .02), c + h, v + rr(-.02, .02), rr(-.09, .09), rr(.008, .014), rr(.0018, .0038)); }
  for (const s of [-1, 1]) { for (let i = 0; i < 7; i++) fold('torso', .5 + s * rr(.17, .23), rr(.26, .38), .5 + s * rr(.05, .15), rr(.44, .72), s * rr(-.08, .08), rr(.009, .015), rr(.0016, .0032)); for (let i = 0; i < 6; i++) fold('torso', .5 + s * rr(.19, .32), .50 + i * .075, .5 + s * rr(.10, .22), .52 + i * .075 + rr(-.03, .03), rr(-.08, .08), rr(.008, .013), rr(.0018, .0034)); for (let i = 0; i < 4; i++) fold('torso', .5 + s * rr(.16, .20), rr(.05, .14), .5 + s * rr(.06, .10), rr(.18, .36), s * rr(-.06, .06), rr(.010, .016), rr(.0010, .0022)); }
  for (let i = 0; i < 10; i++) { const u = rr(-.2, .2); fold('torso', u, rr(.05, .5), u + rr(-.08, .08), rr(.4, .9), rr(-.05, .05), rr(.012, .02), rr(.0010, .0022)); }
  // trousers: u .5 top of the thigh and knee cap, 0/1 underneath; v .5 the knee
  for (let i = 0; i < 9; i++) { const c = .5 + rr(-.10, .10), h = rr(.09, .20), v = .02 + i * .017; fold('leg', c - h, v + rr(-.02, .02), c + h, v + rr(-.02, .03), rr(-.10, .10), rr(.007, .013), rr(.0020, .0040)); }
  for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) fold('leg', .5 + s * rr(.02, .16), rr(.08, .16), .5 + s * rr(.18, .34), rr(.20, .40), s * rr(-.06, .06), rr(.010, .016), rr(.0014, .0030)); for (let i = 0; i < 6; i++) fold('leg', .5 + s * rr(.28, .46), rr(.46, .54), .5 + s * rr(.10, .22), .5 + rr(-.13, .13), rr(-.07, .07), rr(.007, .012), rr(.0018, .0032)); }
  for (let i = 0; i < 9; i++) fold('leg', rr(-.14, -.05), .44 + i * .014, rr(.05, .14), .44 + i * .014 + rr(-.012, .012), rr(-.08, .08), rr(.005, .008), rr(.0020, .0034));
  for (let i = 0; i < 8; i++) { const u = rr(0, 1); fold('leg', u, rr(.56, .66), u + rr(-.12, .12), rr(.74, .86), rr(-.05, .05), rr(.009, .014), rr(.0012, .0024)); }
  for (let i = 0; i < 10; i++) { const u = rr(0, 1); fold('leg', u, .875 + i * .0095, u + rr(.18, .4), .875 + i * .0095 + rr(-.015, .015), rr(-.05, .05), rr(.0055, .009), rr(.0018, .0032)); }
  // gloves: stretch lines over the back of the hand and wrist, flexion creases at both finger joints
  for (const c of [.35, .65]) for (let i = 0; i < 4; i++) fold('glove', c + rr(-.05, .05), rr(.34, .42), c + rr(-.09, .09), rr(.6, .8), rr(-.06, .06), rr(.004, .006), rr(.0004, .0008));
  for (let i = 0; i < 6; i++) { const u = rr(0, 1); fold('glove', u, .345 + i * .012, u + rr(.12, .3), .345 + i * .012, rr(-.06, .06), rr(.0018, .003), rr(.0006, .0011)); }
  for (const s of [.02, .98]) for (let i = 0; i < 4; i++) fold('glove', s - .12, .55 + i * .12, s + .12, .57 + i * .11, rr(-.1, .1), rr(.0025, .004), rr(.0006, .0012));
  const F = (u0, v0, u1, v1, b, w, a) => fold('finger', fingerX(u0), v0, fingerX(u1), v1, b, w, a);
  for (const j of [.37, .70]) { for (let i = -2; i <= 2; i++) F(.30, j + i * .036 + rr(-.006, .006), .70, j + i * .036 + rr(-.006, .006), rr(-.06, .06), .00125, .00075 - Math.abs(i) * .00012); for (const c of [0, 1]) for (const i of [-.045, .045]) F(c - .2, j + i, c + .2, j + i, rr(-.05, .05), .0032, .0013); }
  for (let i = 0; i < 9; i++) { const u = rr(.1, .9), v = rr(.06, .9); F(u, v, u + rr(-.12, .12), v + rr(.05, .14), rr(-.1, .1), rr(.0012, .002), rr(.0002, .0005)); }
  // boots flex across the instep
  for (let i = 0; i < 5; i++) fold('boot', .36 + rr(-.04, .04), .34 + i * .075, .64 + rr(-.04, .04), .34 + i * .075 + rr(-.02, .02), rr(-.08, .08), rr(.004, .006), rr(.0010, .0018));
  // gentle unevenness of real cloth
  const gn = Array.from({ length: 4096 }, R), n2 = (x, y) => { const a = Math.floor(x), b = Math.floor(y), f = ss(0, 1, x - a), g = ss(0, 1, y - b), h = (i, j) => gn[((i & 63) + ((j & 63) << 6))]; return lerp(lerp(h(a, b), h(a + 1, b), f), lerp(h(a, b + 1), h(a + 1, b + 1), f), g); };
  for (const reg of ['torso', 'sleeve', 'leg']) { const [rx, ry, rw, rh] = RECT[reg], ax = Math.round(rw / 24), sx = ax / rw, sy = 1 / 24; for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) { const q = n2(x * sx, y * sy) - .5, k = (ry + y) * AW + rx + x, v = H[k] + q * .0019; H[k] = v > 0 ? .0080 * Math.tanh(v / .0080) : .0042 * Math.tanh(v / .0042); } }
  return FOLDS = H;
}
const foldAt = (reg, u, v) => { const r = RECT[reg], x = clamp(Math.round(r[0] + (reg === 'finger' ? fingerX(u) : u) * r[2]), r[0], r[0] + r[2] - 1), y = clamp(Math.round(r[1] + v * r[3]), r[1], r[1] + r[3] - 1); return FOLDS[y * AW + x]; };

// ───────────────────────────── tiling weave relief: 1 twill, 2 suede, 3 rib knit, 4 webbing ─────────────────────────────
let FAB = null;
export function fabric() {
  if (FAB) return FAB; const N = 256, D = new Uint8Array(N * N * 4 * 5), h = new Float32Array(N * N), al = new Float32Array(N * N), gr = Array.from({ length: 65536 }, () => Math.random()), pn = (x, y, p) => { const s = N / p, a = Math.floor(x / s), b = Math.floor(y / s), f = ss(0, 1, x / s - a), g = ss(0, 1, y / s - b), q = (i, j) => gr[((i % p) + (j % p) * p + p * 131) & 65535]; return lerp(lerp(q(a, b), q(a + 1, b), f), lerp(q(a, b + 1), q(a + 1, b + 1), f), g); };
  for (let L = 0; L < 5; L++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x; let z = 0, a = 1;
      if (L === 1) { const w = Math.sin(2 * PI * (x + y) / 8), t = Math.sin(2 * PI * y / 4); z = .000060 * w + .000020 * t * (.5 + .5 * w) + .00005 * pn(x, y, 32); a = .90 + .10 * w + .05 * (gr[k & 65535] - .5); }
      if (L === 2) { const a1 = pn(x, y, 128), a2 = pn(x, y, 43), a3 = pn(x, y, 14); z = .00010 * a1 + .00016 * a2 + .0002 * a3; a = .80 + .20 * a1 + .14 * a2 + .08 * a3; }
      if (L === 3) { const m = x % 16, c = Math.abs(m - 8) / 8, v = Math.sin(2 * PI * (y + m * (m < 8 ? 1 : -1) * .5) / 8); z = .00030 * (1 - c * c) + .00007 * v; a = .80 + .20 * (1 - c * c) + .06 * v; }
      if (L === 4) { const col = Math.floor(x / 16), dir = col % 2 ? 1 : -1, w = Math.sin(2 * PI * (y + dir * x) / 16), c = Math.abs(x % 16 - 8) / 8; z = .00016 * w + .00012 * (1 - c * c); a = .86 + .14 * w; }
      h[k] = z; al[k] = a; }
    const px = .032 / N; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x, sx = (h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N]) / (2 * px), sy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) / (2 * px), o = (L * N * N + k) * 4; D[o] = clamp(127.5 + sx * 100, 0, 255); D[o + 1] = clamp(127.5 + sy * 100, 0, 255); D[o + 2] = clamp(al[k] * 200, 0, 255); D[o + 3] = 255; }
  }
  const t = new THREE.DataArrayTexture(D, N, N, 5); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return FAB = t;
}

// ───────────────────────────── painted atlas: colour, relief, gloss ─────────────────────────────
export function crewAtlas(L) {
  const mk = () => { const c = document.createElement('canvas'); c.width = AW; c.height = AH; return c; }, c = mk(), cb = mk(), g = c.getContext('2d'), b = cb.getContext('2d', { willReadFrequently: true });
  // relief canvas: red = height (64 is flush, one step .02 mm), green = gloss
  const Z = (mm, gl = 0) => `rgb(${Math.round(clamp(64 + mm * 50, 0, 255))},${Math.round(gl * 255)},0)`;
  const both = (fn) => { fn(g, 0); fn(b, 1); }, at = (r, fn) => { both((x) => { x.save(); x.beginPath(); x.rect(...r); x.clip(); x.translate(r[0], r[1]); }); fn(r[2], r[3]); both((x) => x.restore()); };
  const text = (t, x, y, px, col, o = {}) => both((q, rel) => { if (rel && o.flat) return; q.save(); q.translate(x, y); if (o.r) q.rotate(o.r); q.font = `${o.i ? 'italic ' : ''}${o.w || 900} ${px}px ${FONT}`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = rel ? Z(o.z ?? .35, .15) : col; q.fillText(t, 0, 0, o.max); q.restore(); });
  const poly = (pts, col, z) => both((q, rel) => { q.fillStyle = rel ? Z(z || 0) : col; if (rel && z === undefined) return; q.beginPath(); pts.forEach((p, i) => i ? q.lineTo(...p) : q.moveTo(...p)); q.closePath(); q.fill(); });
  const box = (x, y, w, h, col, z, gl) => { g.fillStyle = col; g.fillRect(x, y, w, h); if (z !== undefined) { b.fillStyle = Z(z, gl); b.fillRect(x, y, w, h); } };
  const path = (q, pts) => { q.beginPath(); pts.forEach((p, i) => i ? q.lineTo(...p) : q.moveTo(...p)); q.stroke(); };
  /** felled seam: raised band with a groove down the middle and a row of thread either side */
  const seam = (pts, o = {}) => { const w = o.w || 9; g.save(); b.save(); g.lineJoin = b.lineJoin = 'round'; b.strokeStyle = Z(.55); b.lineWidth = w; path(b, pts); g.strokeStyle = 'rgba(0,0,0,.10)'; g.lineWidth = w + 2; path(g, pts); b.strokeStyle = Z(-.35); b.lineWidth = 1.6; path(b, pts); g.strokeStyle = 'rgba(0,0,0,.34)'; g.lineWidth = 1.3; path(g, pts);
    const [p, q] = [pts[0], pts[pts.length - 1]], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l; for (const s of [-1, 1]) { const P = pts.map((a) => [a[0] + nx * s * w * .34, a[1] + ny * s * w * .34]); g.setLineDash([3.4, 2.2]); b.setLineDash([3.4, 2.2]); b.strokeStyle = Z(.15); b.lineWidth = 1.5; path(b, P); g.strokeStyle = o.thread || 'rgba(255,255,255,.34)'; g.lineWidth = 1.2; path(g, P); } g.restore(); b.restore(); };
  /** embroidered patch with a satin-stitched border */
  const patch = (x, y, w, h, bg, t, fg, r = 0) => { both((q, rel) => { q.save(); q.translate(x, y); q.rotate(r); q.beginPath(); q.roundRect(-w / 2, -h / 2, w, h, 4); q.fillStyle = rel ? Z(.45, .1) : bg; q.fill(); q.strokeStyle = rel ? Z(.95, .15) : 'rgba(0,0,0,.28)'; q.lineWidth = 3; q.stroke(); if (!rel) { q.globalAlpha = .10; q.strokeStyle = '#000'; q.lineWidth = 1; for (let i = -w / 2; i < w / 2; i += 2.5) { q.beginPath(); q.moveTo(i, -h / 2); q.lineTo(i + 3, h / 2); q.stroke(); } } q.restore(); }); text(t, x, y + 1, h * .56, fg, { max: w * .86, r, z: .8 }); };
  const wear = (w, h, a = .05, n = 260) => { for (let i = 0; i < n; i++) { const x = Math.random() * w, y = Math.random() * h, r = 14 + Math.random() * 60, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${Math.random() < .62 ? '30,24,16' : '255,255,255'},${a * Math.random()})`); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); } };
  g.fillStyle = '#fff'; g.fillRect(0, 0, AW, AH); b.fillStyle = Z(0); b.fillRect(0, 0, AW, AH);
  const S1 = L.stripes[0], S2 = L.stripes[1] || S1;
  at(RECT.torso, (w, h) => { // u: 0 back, .5 breastbone; v: collar to lap
    box(0, 0, w, h, L.suit); box(0, 0, w, 118, L.panel);
    for (const s of [1, -1]) { const X = (x) => 512 + s * x; poly([[X(205), 0], [X(305), 0], [X(290), h], [X(238), h]], L.panel); L.stripes.forEach((k, i) => { g.strokeStyle = k; g.lineWidth = 9; path(g, [[X(196 - i * 13), 118], [X(230 - i * 13), h]]); }); seam([[X(205), 60], [X(238), h]]); seam([[X(305), 60], [X(290), h]]); seam([[X(60), 6], [X(200), 44]]);
      // slanted hip pocket
      seam([[X(96), 470], [X(168), 410]], { w: 7 }); }
    box(0, 114, w, 9, S1); box(0, 126, w, 6, S2); seam([[0, 110], [w, 110]]);
    box(497, 0, 30, h, 'rgba(0,0,0,.08)', .7); seam([[497, 0], [497, h]], { w: 7 }); seam([[527, 0], [527, h]], { w: 7 }); // zip placket
    box(0, 500, w, 46, L.belt || L.panel, 1.1); seam([[0, 502], [w, 502]], { w: 7 }); seam([[0, 544], [w, 544]], { w: 7 }); box(462, 506, 100, 34, L.cuff, 1.7); // elastic waistband with velcro tab
    b.strokeStyle = Z(.6); b.lineWidth = 2; for (let x = 0; x < w; x += 9) if (x < 455 || x > 566) path(b, [[x, 506], [x, 540]]);
    text(L.team, 606, 178, 32, L.ink, { max: 146, i: 1 }); patch(416, 176, 122, 34, L.logoBg, L.logo, L.logoFg);
    box(560, 214, 34, 23, '#de2910', .5); g.fillStyle = '#ffde00'; g.beginPath(); g.arc(568, 221, 4.5, 0, 7); g.fill(); text(L.names[0], 640, 226, 21, L.ink, { max: 88, w: 700 });
    patch(416, 224, 122, 30, '#f4f4f0', 'TIANSHAN', '#15161a'); patch(416, 266, 122, 28, S1, '天鹅湖', '#fff'); text('O+', 612, 262, 18, L.ink, { w: 700 });
    text(L.team, 5, 215, 74, L.ink, { i: 1, max: 330 }); text(L.team, w + 5, 215, 74, L.ink, { i: 1, max: 330 }); wear(w, h);
  });
  at(RECT.sleeve, (w, h) => { // u .5 crook of the elbow, .2 and .8 outside of the arm; v shoulder to cuff
    box(0, 0, w, h, L.suit); for (const s of [1, -1]) { const X = (x) => 256 + s * x; box(Math.min(X(108), X(200)), 0, 92, h, L.panel); L.stripes.forEach((k, i) => box(X(102 - i * 13) - 4, 0, 8, h, k)); seam([[X(108), 0], [X(108), h]]); seam([[X(200), 0], [X(200), h]]);
      patch(X(154), 66, 84, 32, L.logoBg, L.logo, L.logoFg); text(L.team, X(154), 112, 22, L.ink2, { max: 84, i: 1 }); patch(X(154), 152, 84, 26, '#f4f4f0', '巴音布鲁克', '#15161a'); text('TIANSHAN', X(154), 360, 36, L.ink2, { r: PI / 2, max: 170 }); }
    seam([[0, 12], [w, 12]], { w: 12 }); wear(w, h); box(0, h - 26, w, 26, L.cuff, .5); b.strokeStyle = Z(1.1); b.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; for (let x = 0; x < w; x += 7) { path(b, [[x, h - 24], [x, h]]); path(g, [[x + 3, h - 24], [x + 3, h]]); }
  });
  at(RECT.leg, (w, h) => { // u .5 top of the thigh, .3/.7 outside; v hip to hem
    box(0, 0, w, h, L.suit); for (const s of [1, -1]) { const X = (x) => 256 + s * x; box(Math.min(X(64), X(142)), 0, 78, h, L.panel); L.stripes.forEach((k, i) => box(X(58 - i * 12) - 4, 0, 8, h, k)); seam([[X(64), 0], [X(64), h]]); seam([[X(142), 0], [X(142), h]]); text(L.logo, X(103), 150, 40, L.ink2, { r: s * -PI / 2, max: 170 }); seam([[X(150), 40], [X(205), 74]], { w: 7 }); }
    // ribbed stretch panel over the knee
    b.strokeStyle = Z(1.0); b.lineWidth = 3.4; g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 1.8; for (let y = 214; y < 300; y += 9) { path(b, [[208, y], [304, y]]); path(g, [[208, y + 4], [304, y + 4]]); } seam([[204, 208], [308, 208]], { w: 7 }); seam([[204, 304], [308, 304]], { w: 7 });
    wear(w, h, .07); box(0, h - 20, w, 20, L.cuff, .8);
  });
  at(RECT.helmet, (w, h) => { // u .5 front, v crown to rim
    box(0, 0, w, h, L.helmet); const H = L.hStripes;
    H.forEach((k, i) => { g.fillStyle = k; const y = 118 + i * 24; g.beginPath(); g.moveTo(0, y + 46); g.bezierCurveTo(w * .22, y + 60, w * .34, y - 26, w * .5, y - 26); g.bezierCurveTo(w * .66, y - 26, w * .78, y + 60, w, y + 46); g.lineTo(w, y + 64); g.bezierCurveTo(w * .78, y + 78, w * .66, y - 8, w * .5, y - 8); g.bezierCurveTo(w * .34, y - 8, w * .22, y + 78, 0, y + 64); g.fill(); });
    box(w / 2 - 26, 0, 52, 78, H[0]); box(w / 2 - 14, 0, 28, 74, H[1] || L.helmet);
    for (const x of [w * .2, w * .8]) { text(L.team, x, 262, 32, L.hInk, { i: 1, max: 150, flat: 1 }); text('TIANSHAN', x, 296, 20, L.hInk, { max: 120, flat: 1 }); } text('G217', 6, 236, 30, L.hInk, { i: 1, flat: 1 }); text('G217', w + 6, 236, 30, L.hInk, { i: 1, flat: 1 });
    for (const x of [w * .34, w * .66]) { box(x - 15, 214, 30, 20, '#de2910'); box(x - 11, 217, 6, 6, '#ffde00'); }
  });
  at(RECT.glove, (w, h) => { // u .5 back of the hand, 0/1 palm; v gauntlet lip to finger roots
    box(0, 0, w, h, L.glove); for (const s of [1, -1]) { const X = (x) => 192 + s * x; seam([[X(104), 78], [X(98), h]], { w: 6, thread: S1 }); }
    poly([[112, 92], [272, 92], [282, 236], [102, 236]], L.gloveBack, .5); seam([[112, 92], [102, 236]], { w: 5 }); seam([[272, 92], [282, 236]], { w: 5 }); text(L.logo, 192, 140, 30, L.gloveInk, { max: 120, z: .9 });
    box(0, 0, w, 14, S1, 1.0); box(0, 14, w, 44, L.gloveBack, .3); text(L.team, 192, 38, 24, L.gloveInk, { max: 150, i: 1, z: .7 }); seam([[0, 15], [w, 15]], { w: 5 }); seam([[0, 58], [w, 58]], { w: 5 });
    box(0, 64, w, 22, '#101012', 1.0); box(150, 60, 104, 30, '#17171a', 1.9, .12); seam([[156, 64], [156, 86]], { w: 4 }); text('TS', 226, 75, 17, '#d8d8d4', { z: 2.3 }); // velcro wrist strap
    for (let i = 0; i < 4; i++) { const x = (.35 + i * .1) * w; both((q, rel) => { for (let j = 0; j < 4; j++) { q.fillStyle = rel ? Z(1.5 + .5 * Math.sin((j + .5) / 4 * PI), .35) : '#0c0c0e'; q.beginPath(); q.roundRect(x - 14, 182 + j * 12, 28, 9.5, 4); q.fill(); } }); }
    for (let y = 100; y < h; y += 10) for (let x = 0; x < w; x += 10) { const X = x + (y / 10 % 2) * 5; if (X > 74 && X < w - 74) continue; both((q, rel) => { q.fillStyle = rel ? Z(.5, .75) : 'rgba(120,126,134,.55)'; q.beginPath(); q.arc(X, y, 2.7, 0, 7); q.fill(); }); }
  });
  at(RECT.finger, (w, h) => { // u .5 back of the finger, 0/1 finger pad; v root to tip
    const X = (u) => fingerX(u) * w; box(0, 0, w, h, L.glove); box(X(.30), 0, X(.70) - X(.30), 86, L.gloveBack, .25); seam([[X(.30), 86], [X(.70), 86]], { w: 4 });
    for (const u of [.25, .75]) seam([[X(u), 0], [X(u), h]], { w: 5, thread: S1 }); box(X(.36), 118, X(.64) - X(.36), 44, S1, .5); for (let i = 0; i < 3; i++) box(X(.40), 126 + i * 11, X(.60) - X(.40), 5, L.glove, 1.0);
    for (let y = 16; y < h; y += 9) for (let u = -.15; u < 1.15; u += .062) { const q0 = u + (y / 9 % 2) * .031, d = Math.min(Math.abs(q0), Math.abs(q0 - 1)); if (d > .155 || Math.abs(y - .37 * h) < 9 || Math.abs(y - .70 * h) < 9) continue; both((q, rel) => { q.fillStyle = rel ? Z(.4, .75) : 'rgba(120,126,134,.55)'; q.beginPath(); q.ellipse(X(q0), y, 3.4, 2.6, 0, 0, 7); q.fill(); }); }
  });
  at(RECT.head, (w, h) => { // balaclava with one eye port
    const X = (d) => headU(-d) * w, Y = (e) => headV(e) * h; box(0, 0, w, h, L.balaclava); const port = (q) => { q.beginPath(); q.moveTo(X(-45), Y(3)); q.bezierCurveTo(X(-46), Y(23), X(-25), Y(25), X(0), Y(24)); q.bezierCurveTo(X(25), Y(25), X(46), Y(23), X(45), Y(3)); q.bezierCurveTo(X(40), Y(-13), X(17), Y(-15), X(0), Y(-14)); q.bezierCurveTo(X(-17), Y(-15), X(-40), Y(-13), X(-45), Y(3)); q.closePath(); };
    port(b); b.strokeStyle = Z(1.6); b.lineWidth = 15; b.stroke(); b.strokeStyle = Z(1.0); b.lineWidth = 2; b.setLineDash([4, 3]); b.stroke(); b.setLineDash([]); port(g); g.lineWidth = 15; g.strokeStyle = 'rgba(0,0,0,.10)'; g.stroke(); g.setLineDash([4, 3]); g.lineWidth = 1.6; g.strokeStyle = 'rgba(0,0,0,.4)'; g.stroke(); g.setLineDash([]); seam([[X(0), Y(-22)], [X(0), Y(-64)]], { w: 5 });
    g.save(); b.save(); port(g); g.clip(); port(b); b.clip(); b.fillStyle = Z(-.6, .22); b.fillRect(0, 0, w, h); g.fillStyle = '#b98662'; g.fillRect(0, 0, w, h);
    const blob = (d, e, rx, ry, col) => { g.save(); g.translate(X(d), Y(e)); g.scale(rx, ry); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore(); };
    blob(0, 30, 260, 70, 'rgba(90,52,34,.55)'); blob(0, -4, 34, 60, 'rgba(214,150,116,.55)'); for (const s of [-1, 1]) { blob(s * 21, 4, 78, 44, 'rgba(104,58,42,.55)'); blob(s * 21, 11, 60, 16, 'rgba(70,36,26,.35)'); blob(s * 31, -10, 70, 36, 'rgba(206,122,98,.45)'); blob(s * 9, 0, 22, 38, 'rgba(96,52,38,.5)'); blob(s * 21, -7, 62, 13, 'rgba(120,68,52,.45)'); }
    for (let i = 0; i < 5200; i++) { const x = X(-46) + Math.random() * (X(46) - X(-46)), y = Y(26) + Math.random() * (Y(-15) - Y(26)), a = Math.random(); g.fillStyle = a < .55 ? 'rgba(96,48,34,.13)' : 'rgba(255,214,184,.09)'; g.fillRect(x, y, 1.6, 1.6); if (i % 2) { b.fillStyle = Z(-.6 - .10 * Math.random(), .22); b.fillRect(x, y, 2, 2); } }
    g.lineCap = 'round'; for (const s of [-1, 1]) for (let i = 0; i < 150; i++) { const t = Math.random(), d = s * lerp(9.5, 34, t), th = 2.3 * Math.sin(Math.min(1, t * 1.25 + .16) * PI) + .3, e = 14.2 + 2.6 * Math.sin(t * 2.3) - t * 2.2 + (Math.random() - .5) * th * 1.5; g.strokeStyle = `rgba(${24 + Math.random() * 22},${15 + Math.random() * 14},${10 + Math.random() * 10},.72)`; g.lineWidth = 1 + Math.random() * .7; g.beginPath(); g.moveTo(X(d), Y(e)); g.lineTo(X(d + s * 2.6), Y(e + 1.5 - t * 1.9)); g.stroke(); }
    g.restore(); b.restore();
  });
  at(RECT.web, (w, h) => { box(0, 0, w, h, L.web, 0, .10); g.fillStyle = 'rgba(0,0,0,.14)'; for (const x of [0, w - 9]) { g.fillRect(x, 0, 9, h); b.fillStyle = Z(.7, .10); b.fillRect(x, 0, 9, h); } g.fillStyle = 'rgba(255,255,255,.13)'; for (const x of [22, w - 26]) g.fillRect(x, 0, 4, h); for (const y of [120, 376]) { box(24, y - 34, w - 48, 68, '#f2f2ee', .5); seam([[26, y - 31], [w - 26, y - 31]], { w: 3 }); seam([[26, y + 31], [w - 26, y + 31]], { w: 3 }); text('TS', w / 2, y - 12, 26, '#111', { flat: 1 }); text('FIA 8853', w / 2, y + 14, 15, '#111', { w: 700, flat: 1 }); } });
  at(RECT.carbon, (w, h) => { for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { g.fillStyle = ((x + y) / 8 % 4) < 2 ? '#24262a' : '#101113'; g.fillRect(x, y, 8, 8); } });
  at(RECT.page, (w, h) => { box(0, 0, w, h, '#f1ecd9'); g.strokeStyle = 'rgba(60,90,160,.35)'; g.lineWidth = 1; for (let y = 40; y < h; y += 23) path(g, [[8, y], [w - 8, y]]); box(0, 0, w, 20, '#b3241c'); text('SS2 铁力买提', w / 2, 11, 14, '#fff', { flat: 1 }); ['左3 长 70', '右5 接 左6', '100 右4 收', '左发卡 !', '砂石 50', '右2 紧接 左4', '150 坡顶', '左5 切 40', '右发卡 长'].forEach((t, i) => text(t, w / 2 - 14 + (i % 3) * 8, 32 + i * 23, 19, i % 4 === 3 ? '#b3241c' : '#1b2a63', { w: 700, i: 1, flat: 1 })); });
  at(RECT.boot, (w, h) => { // u .5 instep, 0/1 sole; v shaft to toe
    box(0, 0, w, h, L.boot); box(0, 0, w, 12, L.cuff, 1.2); box(46, 14, 36, 62, L.cuff, .3); for (let i = 0; i < 6; i++) box(44, 18 + i * 9, 40, 4, S1, 1.5); for (const s of [1, -1]) { seam([[64 + s * 20, 12], [64 + s * 22, 92]], { w: 3 }); box(64 + s * 34 - 4, 14, 8, 60, S2, .4); } seam([[30, 92], [98, 92]], { w: 3 }); for (const x of [0, w - 20]) box(x, 34, 20, h, '#0b0b0c', 2.2); });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  // relief → slopes (metres per metre) + cavity + gloss
  const F = folds(), px = b.getImageData(0, 0, AW, AH).data, H = new Float32Array(AW * AH), out = new Uint8Array(AW * AH * 4); for (let i = 0; i < H.length; i++) { H[i] = F[i] + (px[i * 4] - 64) * .00002; out[i * 4] = out[i * 4 + 1] = 128; out[i * 4 + 2] = 255; out[i * 4 + 3] = px[i * 4 + 1]; }
  for (const reg in SIZE) { const [rx, ry, rw, rh] = RECT[reg], ku = 1 / (2 * SIZE[reg][0] / rw), kv = 1 / (2 * SIZE[reg][1] / rh); for (let y = 0; y < rh; y++) { const yu = (ry + Math.max(0, y - 1)) * AW + rx, yd = (ry + Math.min(rh - 1, y + 1)) * AW + rx, y0 = (ry + y) * AW + rx; for (let x = 0; x < rw; x++) { const o = (y0 + x) * 4, sx = (H[y0 + (x + 1) % rw] - H[y0 + (x + rw - 1) % rw]) * ku, sy = (H[yd + x] - H[yu + x]) * kv; out[o] = clamp(127.5 + sx * 85, 0, 255); out[o + 1] = clamp(127.5 + sy * 85, 0, 255); out[o + 2] = clamp(232 + F[y0 + x] * (F[y0 + x] < 0 ? 42000 : 5000), 0, 255); } } }
  const nrm = new THREE.DataTexture(out, AW, AH, THREE.RGBAFormat); nrm.flipY = false; nrm.minFilter = THREE.LinearMipmapLinearFilter; nrm.magFilter = THREE.LinearFilter; nrm.generateMipmaps = true; nrm.anisotropy = 8; nrm.needsUpdate = true;
  return { map, nrm, dispose() { map.dispose(); nrm.dispose(); } };
}

export function crewMaterial(tex, cab) {
  const m = new THREE.MeshStandardMaterial({ map: tex.map, vertexColors: true, roughness: 1, metalness: 1 }), un = { uNrm: { value: tex.nrm }, uFab: { value: fabric() }, uCabV: cab.CAB.uCabV, uCabC: cab.CAB.uCabC };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, un);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 surf;attribute vec2 fab;varying vec4 vSf;varying vec2 vFab;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSf=surf;vFab=fab;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uNrm;uniform highp sampler2DArray uFab;varying vec4 vSf;varying vec2 vFab;float cTy=0.;vec4 cN=vec4(.5,.5,1.,0.),cF=vec4(.5,.5,.784,1.);${cab.CAB_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      cTy=floor(vSf.z+.5);cN=texture2D(uNrm,vec2(vMapUv.x,1.-vMapUv.y));
      if(cTy>.5){cF=texture(uFab,vec3(vFab*22.,cTy));diffuseColor.rgb*=cF.b*1.275*mix(.62,1.,smoothstep(.25,.92,cN.b));}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      roughnessFactor=mix(vSf.x,.30,cTy>.5?cN.a:0.);metalnessFactor=vSf.y;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {vec2 a=dFdx(vFab),b=dFdy(vFab);float dt=a.x*b.y-a.y*b.x;
       if(cTy>.5&&abs(dt)>1e-14){vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),T=(px*b.y-py*a.y)/dt,B=(py*a.x-px*b.x)/dt;T=normalize(T-normal*dot(T,normal));B=normalize(B-normal*dot(B,normal));
        vec2 s=(cN.xy-.5)*3.+(cF.xy-.5)*2.55;normal=normalize(normal-T*s.x-B*s.y);}}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse=cabAmb(reflectedLight.indirectDiffuse,normal);reflectedLight.indirectDiffuse+=diffuseColor.rgb*cabGlow(-vViewPosition,normal);{float occ=vSf.w*mix(.45,1.,smoothstep(.2,.92,cN.b));reflectedLight.indirectDiffuse*=occ;reflectedLight.indirectSpecular*=occ;
       // loose fibres catch light at grazing angles
       if(cTy>.5){float fr=1.-saturate(dot(normal,normalize(vViewPosition)));fr*=fr*fr;float k=cTy<1.5?.7:cTy<2.5?1.1:.9;reflectedLight.indirectDiffuse*=1.+fr*k;reflectedLight.directDiffuse*=1.+fr*k*.6;reflectedLight.directSpecular*=.55;}}`);
  };
  m.customProgramCacheKey = () => 'rally-crew2'; return m;
}

// ───────────────────────────── cage and subdivision ─────────────────────────────
class Cage {
  constructor(nb) { this.nb = nb; this.S = 3 + nb; this.P = []; this.F = []; this.R = []; this.T = []; }
  v(p, w) { const a = new Array(this.S).fill(0); a[0] = p.x; a[1] = p.y; a[2] = p.z; let t = 0; for (const x of w) t += Math.max(0, x[1]); for (const x of w) a[3 + x[0]] += Math.max(0, x[1]) / t; this.P.push(a); return this.P.length - 1; }
  face(a, b, c, d, reg, t) { this.F.push(a, b, c, d); this.R.push(reg); this.T.push(...t); }
  /** quads between two equal loops; shift rotates B against A; uv(k, side) gives the corner */
  bridge(A, B, reg, uv, shift = 0) { const n = A.length; for (let k = 0; k < n; k++) { const j = (k + 1) % n; this.face(A[k], A[j], B[(j + shift) % n], B[(k + shift) % n], reg, [...uv(k, 0, k), ...uv(k + 1, 0, j), ...uv(k + 1, 1, (j + shift) % n), ...uv(k, 1, (k + shift) % n)]); } }
  cap(A, reg, uv) { const n = A.length; for (let k = 0; k < n / 2 - 1; k++) { const q = [k, k + 1, n - 2 - k, n - 1 - k]; this.face(...q.map(i => A[i]), reg, q.flatMap(i => uv(i))); } }
  /** consistent outward winding; returns the number of open or non-manifold edges (must be 0) */
  close() {
    const nf = this.R.length, E = new Map(), F = this.F; for (let f = 0; f < nf; f++) for (let i = 0; i < 4; i++) { const a = F[f * 4 + i], b = F[f * 4 + (i + 1) % 4], k = Math.min(a, b) * 65536 + Math.max(a, b); let e = E.get(k); if (!e) E.set(k, e = []); e.push([f, a < b]); }
    let bad = 0; for (const e of E.values()) if (e.length !== 2) bad++; const adj = Array.from({ length: nf }, () => []); for (const e of E.values()) if (e.length === 2) { const same = e[0][1] === e[1][1]; adj[e[0][0]].push([e[1][0], same]); adj[e[1][0]].push([e[0][0], same]); }
    const st = new Int8Array(nf), Q = [0]; st[0] = 1; while (Q.length) { const f = Q.pop(); for (const [g, same] of adj[f]) if (!st[g]) { st[g] = same ? -st[f] : st[f]; Q.push(g); } }
    let vol = 0; const P = this.P, tri = (a, b, c) => { const A = P[a], B = P[b], C = P[c]; return A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0]); }; for (let f = 0; f < nf; f++) { const o = f * 4; vol += st[f] * (tri(F[o], F[o + 1], F[o + 2]) + tri(F[o], F[o + 2], F[o + 3])); }
    for (let f = 0; f < nf; f++) if (st[f] * vol < 0) { const o = f * 4, q = f * 8, T = this.T; [F[o + 1], F[o + 3]] = [F[o + 3], F[o + 1]];[T[q + 2], T[q + 6]] = [T[q + 6], T[q + 2]];[T[q + 3], T[q + 7]] = [T[q + 7], T[q + 3]]; }
    let parts = 0; for (let f = 0; f < nf; f++) if (!st[f]) parts++; return bad + parts;
  }
  mesh() { const S = this.S, P = new Float32Array(this.P.length * S); this.P.forEach((a, i) => P.set(a, i * S)); return { S, P, F: Int32Array.from(this.F), R: this.R.slice(), T: Float32Array.from(this.T) }; }
}
function subdivide({ S, P, F, R, T }) {
  const nv = P.length / S, nf = R.length, E = new Map(), ed = [], fe = new Int32Array(nf * 4); for (let f = 0; f < nf; f++) for (let i = 0; i < 4; i++) { const a = F[f * 4 + i], b = F[f * 4 + (i + 1) % 4], k = Math.min(a, b) * 65536 + Math.max(a, b); let e = E.get(k); if (e === undefined) { e = ed.length; E.set(k, e); ed.push([a, b, f, -1]); } else ed[e][3] = f; fe[f * 4 + i] = e; }
  const ne = ed.length, Q = new Float32Array((nv + ne + nf) * S), val = new Int32Array(nv), fo = (nv + ne) * S;
  for (let f = 0; f < nf; f++) for (let s = 0; s < S; s++) Q[fo + f * S + s] = (P[F[f * 4] * S + s] + P[F[f * 4 + 1] * S + s] + P[F[f * 4 + 2] * S + s] + P[F[f * 4 + 3] * S + s]) / 4;
  for (let e = 0; e < ne; e++) { const [a, b, f, g] = ed[e]; for (let s = 0; s < S; s++) { const pa = P[a * S + s], pb = P[b * S + s]; Q[(nv + e) * S + s] = g < 0 ? (pa + pb) / 2 : (pa + pb + Q[fo + f * S + s] + Q[fo + g * S + s]) / 4; Q[a * S + s] += (pa + pb); Q[b * S + s] += (pa + pb); } val[a]++; val[b]++; }
  // vertex rule (F + 2R + (n-3)P) / n: edge midpoints are in already, now the faces
  const Fv = new Float32Array(nv * S); for (let f = 0; f < nf; f++) for (let i = 0; i < 4; i++) { const v = F[f * 4 + i]; for (let s = 0; s < S; s++) Fv[v * S + s] += Q[fo + f * S + s]; }
  for (let v = 0; v < nv; v++) { const n = val[v]; if (!n) continue; for (let s = 0; s < S; s++) Q[v * S + s] = (Fv[v * S + s] / n + Q[v * S + s] / n + (n - 3) * P[v * S + s]) / n; }
  const F2 = new Int32Array(nf * 16), T2 = new Float32Array(nf * 32), R2 = new Array(nf * 4); for (let f = 0; f < nf; f++) { const t = (i, k) => T[f * 8 + i * 2 + k], cu = (t(0, 0) + t(1, 0) + t(2, 0) + t(3, 0)) / 4, cv = (t(0, 1) + t(1, 1) + t(2, 1) + t(3, 1)) / 4; for (let i = 0; i < 4; i++) { const n = (i + 1) % 4, p = (i + 3) % 4, o = (f * 4 + i); F2.set([F[f * 4 + i], nv + fe[f * 4 + i], nv + ne + f, nv + fe[f * 4 + p]], o * 4); T2.set([t(i, 0), t(i, 1), (t(i, 0) + t(n, 0)) / 2, (t(i, 1) + t(n, 1)) / 2, cu, cv, (t(i, 0) + t(p, 0)) / 2, (t(i, 1) + t(p, 1)) / 2], o * 8); R2[o] = R[f]; } }
  return { S, P: Q, F: F2, R: R2, T: T2 };
}

// ───────────────────────────── the person ─────────────────────────────
const SH = (n) => 3 / (2 + Math.cos(2 * PI / n)); // Catmull-Clark pulls an n-gon ring inwards by this factor
const pw = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e), G = (x, s) => Math.exp(-((x / s) ** 2));
export const FING = [[.0345, .044, .028, .024, .0100], [.0115, .048, .031, .025, .0104], [-.0115, .045, .029, .024, .0100], [-.0345, .037, .022, .020, .0090]]; // x, phalanges, radius
export const mcp = (f) => .088 - Math.abs(f[0] - .008) * .14;

/** builds the closed body of P (see crew.js for bones) into the skin builder B; returns the open-edge count */
export function buildBody(P, L, B, geo, lod = 0) {
  const { UA, FA } = geo, C = new Cage(P.names.length), at = P.at, N = 16, ang = (c) => c / N * 2 * PI, flips = {};
  // ── torso rings, bottom to top: [y at the front, y at the back]
  const rows = [[-.560, -.712], [-.520, -.625], [-.474, -.530], [-.420, -.440], [-.365, -.365], [-.310, -.310], [-.255, -.255], [-.206, -.206], [-.176, -.172]], tv = (y) => clamp((-.15 - y) / .55, 0, 1);
  const tor = rows.map(([yf, yb], r) => Array.from({ length: N }, (_, c) => { if (r > 4 && r < 7 && (c === 4 || c === 12)) return -1; const a = ang(c), y = lerp(yf, yb, (1 + Math.cos(a)) / 2), t = P.torsoAt(r < 4 ? (yf + yb) / 2 : y), e = .8, k = SH(N) * .995; return C.v(at(-t.rx * k * pw(Math.sin(a), e), y, t.z - t.ry * k * pw(Math.cos(a), e)), P.chestW(y)); }));
  const uvT = (r) => (k, side, idx) => { const [yf, yb] = rows[r + side]; return [k / N, tv(lerp(yf, yb, (1 + Math.cos(ang(k))) / 2))]; };
  for (let r = 0; r < rows.length - 1; r++) { const hole = r >= 4 && r < 7; for (let k = 0; k < N; k++) { if (hole && [3, 4, 11, 12].includes(k)) continue; const j = (k + 1) % N, u = uvT(r); C.face(tor[r][k], tor[r][j], tor[r + 1][j], tor[r + 1][k], 'torso', [...u(k, 0), ...u(k + 1, 0), ...u(k + 1, 1), ...u(k, 1)]); } }
  // ── stand-up collar that turns over and runs down inside to the neck, then neck and head
  const ring16 = (y, z, rx, ry, w) => Array.from({ length: N }, (_, c) => { const a = ang(c), k = SH(N); return C.v(at(-rx * k * Math.sin(a), y, z - ry * k * Math.cos(a)), w); });
  let prev = tor[rows.length - 1]; const col = [[-.156, 1.10], [-.148, 1.20], [-.132, 1.21], [-.116, 1.20], [-.110, 1.16], [-.110, 1.08], [-.116, 1.02], [-.124, .98]].map(([y, k], i) => { const t = P.torsoAt(Math.max(y, -.150)); return [ring16(y, t.z, t.rx * k, t.ry * k, P.chestW(y - .03)), y, i]; });
  col.forEach(([R, y, i]) => { C.bridge(prev, R, i === 0 ? 'torso' : 'collar', (k, side) => [k / N, i === 0 ? side ? 0 : .03 : (i - 1 + side) * .1]); prev = R; });
  const nk = [[-.118, .0605, -.104], [-.104, .0600, -.103], [-.092, .0600, -.101]].map(([y, r, z], i) => ring16(y, z, r, r * .98, [[P.neck, 1 - i * .3], [P.head, i * .3 + .001]])); nk.forEach((R, i) => { C.bridge(prev, R, 'neck', (k, side) => [k / N, 1 - .01 * i]); prev = R; });
  const fc = at(0, -.012, -.094), PH = [180, 160, 138, 112, 80, 47, 29, 14, 0, -14, -29, -47, -80, -112, -138, -160], EF = [-57, -47, -37, -27.5, -19, -11, -3, 5, 13, 22, 33, 48, 66], EB = [-27, -20, -13, -6, 1, 8, 15, 22, 29, 37, 46, 58, 71], HR = [.0775, .110, .0935];
  EF.forEach((ef, r) => { const R = PH.map((ph) => { const f = ph * D2R, el = lerp(ef, EB[r], (1 - Math.cos(f)) / 2) * D2R, ce = Math.cos(el), k = 1.012; return C.v(new V3(fc.x - Math.sin(f) * ce * HR[0] * k, fc.y + Math.sin(el) * HR[1], fc.z + Math.cos(f) * ce * HR[2] * k), [[P.head, 1]]); }); const p = (k) => k === N ? -180 : PH[k]; C.bridge(prev, R, 'head', (k) => [p(k), 0]); prev = R; }); C.cap(prev, 'head', (i) => [PH[i], 0]);
  // ── arms and gloves
  for (const q of P.side) {
    const s = q.s, cc = (c) => s < 0 ? c : (N - c) % N, T = (r, c) => tor[r][cc(c)], M = P.bind, S = q.S, O = new V3().setFromMatrixPosition(M[q.fa]), W = new V3().setFromMatrixPosition(M[q.hand]), d1 = O.clone().sub(S).normalize(), d2 = W.clone().sub(O).normalize();
    const X1 = new V3(s, 0, 0).addScaledVector(d1, -s * d1.x).normalize(), Z1 = new V3().crossVectors(d1, X1); if (Z1.dot(new V3(0, .5, 1)) < 0) Z1.negate(); const rot = new THREE.Quaternion().setFromUnitVectors(d1, d2), X2 = X1.clone().applyQuaternion(rot), Z2 = Z1.clone().applyQuaternion(rot), Xe = X1.clone().add(X2).normalize(), Ze = Z1.clone().add(Z2).normalize(), K = SH(10), LL = UA + FA;
    const ring = (c, X, Z, rx, rz, w) => Array.from({ length: 10 }, (_, k) => { const a = k * PI / 5; return C.v(c.clone().addScaledVector(X, Math.cos(a) * rx * K).addScaledVector(Z, Math.sin(a) * rz * K), w); }), wA = (l) => { const c = (1 - ss(-.02, .10, l)) * .8, e = ss(UA - .05, UA + .05, l); return [[P.chest, c], [q.ua, (1 - c) * (1 - e)], [q.fa, e]]; };
    let A = [T(7, 4), T(7, 5), T(6, 5), T(5, 5), T(4, 5), T(4, 4), T(4, 3), T(5, 3), T(6, 3), T(7, 3)], va = 0; const uvA = (v0, v1) => (k, side) => [((k - 3 + 10) % 10 + (k >= 8 ? 0 : 0)) / 10, side ? v1 : v0];
    const flip = s > 0, us = (k) => { let u = k <= 8 ? k / 10 + .2 : k / 10 - .8; return flip ? 1 - u : u; };
    const put = (R, v, reg = 'sleeve', shift = 0) => { const v0 = va; C.bridge(A, R, reg, (k, side, idx) => [0, side ? v : v0], shift); const n = 10, b0 = C.T.length - n * 8; for (let k = 0; k < n; k++) { const u0 = k < 8 ? k / 10 + .2 : k / 10 - .8, u1 = u0 + .1, o = b0 + k * 8; C.T[o] = C.T[o + 6] = flip ? 1 - u0 : u0; C.T[o + 2] = C.T[o + 4] = flip ? 1 - u1 : u1; } A = R; va = v; };
    for (const [a, x, l, rx, rz] of [[42, .020, .042, .073, .066], [72, .008, .092, .068, .067]]) { const f = a * D2R, X = X1.clone().multiplyScalar(Math.sin(f)).addScaledVector(d1, -Math.cos(f)); put(ring(S.clone().addScaledVector(X1, x).addScaledVector(d1, l), X, Z1, rx, rz, wA(l)), l / LL); }
    for (const [l, r] of [[.145, .0625], [.200, .0575], [.246, .0550]]) put(ring(S.clone().addScaledVector(d1, l), X1, Z1, r, r * 1.02, wA(l)), l / LL);
    put(ring(O.clone().addScaledVector(d1.clone().sub(d2).normalize(), .004), Xe, Ze, .0555, .0565, wA(UA)), UA / LL);
    for (const [m, r] of [[.036, .0560], [.086, .0545], [.136, .0495], [.178, .0455], [.199, .0440]]) put(ring(O.clone().addScaledVector(d2, m), X2, Z2, r, r, wA(UA + m)), (UA + m) / LL);
    // glove rings are indexed in hand order: 0-4 across the back (index to little finger), 5-9 across the palm
    const HM = M[q.hand], hx = new V3().setFromMatrixColumn(HM, 0), Xh = hx.addScaledVector(d2, -hx.dot(d2)).normalize(), FM = new THREE.Matrix4().makeBasis(Xh, d2, new V3().crossVectors(Xh, d2)).setPosition(W), AN = [-38, -66, -90, -114, -142, 142, 114, 90, 66, 38].map(a => a * D2R), h1 = (x, y, z, Mx = HM) => new V3(-s * x, y, z).applyMatrix4(Mx);
    const wH = (y) => { const h = ss(-.034, .014, y); return [[q.fa, 1 - h], [q.hand, h]]; }, vg = (y) => clamp((y + .061) / .163, 0, 1);
    const hring = (y, rx, rz) => AN.map((a) => { const x = Math.cos(a) * rx * 1.05, z = Math.sin(a) * rz * 1.05, p = h1(x, y, z, FM), t = ss(-.03, .012, y); if (t > 0) p.lerp(h1(x, y, z), t); return C.v(p, wH(y)); });
    const hu = (k) => k <= 7 ? k / 10 + .3 : k / 10 - .7, gput = (R, v, reg = 'glove', skip = -1) => { for (let k = 0; k < 10; k++) { if (k === skip) continue; const j = (k + 1) % 10, u0 = k < 7 ? k / 10 + .3 : k / 10 - .7, u1 = u0 + .1; const [a0, a1] = s < 0 ? [1 - u0, 1 - u1] : [u0, u1]; C.face(A[k], A[j], R[j], R[k], reg, [a0, va, a1, va, a1, v, a0, v]); } A = R; va = v; };
    const first = hring(-.0610, .0440, .0430); { // the sleeve disappears into the gauntlet: pick the rotation with the least twist
      let best = 0, bd = 1e9; const dist = (i, j) => { const a = C.P[i], b = C.P[j]; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }, rev = (R) => [R[0], ...R.slice(1).reverse()]; let use = first, Rv = null; for (const R of [first, rev(first)]) for (let sh = 0; sh < 10; sh++) { let t = 0; for (let k = 0; k < 10; k++) t += dist(A[k], R[(k + sh) % 10]); if (t < bd) { bd = t; best = sh; use = R; } }
      put(use, .985, 'sleeve', best); A = first; va = 0; }
    gput(hring(-.0625, .0478, .0468), .004); gput(hring(-.0600, .0496, .0486), .015); gput(hring(-.0530, .0490, .0478), vg(-.053)); gput(hring(-.0300, .0430, .0395), vg(-.030)); gput(hring(-.0140, .0372, .0312), vg(-.014)); gput(hring(-.0020, .0362, .0268), vg(-.002));
    const XB = [.0500, .0245, .0000, -.0245, -.0490], palm = (y, sx, zb, zp, off = () => 0) => Array.from({ length: 10 }, (_, k) => { const i = k < 5 ? k : 9 - k, bk = k < 5; return C.v(h1(XB[i] * sx, y + off(i), bk ? -zb[i] : zp[i]), wH(y)); });
    const R1 = palm(.022, .86, [.0150, .0200, .0212, .0195, .0140], [.0205, .0255, .0180, .0215, .0190]), R2 = palm(.052, .97, [.0125, .0175, .0190, .0172, .0122], [.0200, .0205, .0150, .0180, .0175]);
    gput(R1, vg(.022)); const base = [R1[0], null, null, R1[9]]; gput(R2, vg(.052), 'glove', 9); base[1] = R2[0]; base[2] = R2[9];
    const yk = (i) => [-.006, -.001, 0, -.004, -.012][i]; gput(palm(.082, 1.0, [.0118, .0178, .0186, .0170, .0110], [.0135, .0165, .0158, .0155, .0125], yk), vg(.082));
    // finger roots: half carried by the hand, half by the proximal phalanx, so the web folds properly
    const web = Array.from({ length: 10 }, (_, k) => { const i = k < 5 ? k : 9 - k, bk = k < 5, fs = [i - 1, i].filter(a => a >= 0 && a < 4), p = new V3(), w = [[q.hand, .5]]; for (const a of fs) { const f = FING[a], x = XB[i] * .985, y = (bk ? .012 : .019) + mcp(f); const pa = h1(x, y, bk ? -.0108 : .0118), M1 = M[q.f[a][0][0]], pb = new V3(-s * (x - f[0]), y - mcp(f), bk ? -.0108 : .0118).applyMatrix4(M1); p.add(pa.lerp(pb, .5)); w.push([q.f[a][0][0], .5 / fs.length]); } return C.v(p.multiplyScalar(1 / fs.length), w); }); gput(web, 1);
    const seg4 = (A4, B4, v0, v1) => { for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; let u0 = k / 4 + .375, u1 = u0 + .25; if (u0 > 1) { u0--; u1--; } if (s < 0) { u0 = 1 - u0; u1 = 1 - u1; } C.face(A4[k], A4[j], B4[j], B4[k], 'finger', [u0, v0, u1, v0, u1, v1, u0, v1]); } }, tip4 = (A4) => C.face(...A4, 'finger', [.375, 1, .625, 1, .875, 1, 1.125, 1].map((x, i) => i % 2 || s > 0 ? x : 1 - x));
    FING.forEach((f, i) => {
      const b = q.f[i].map(x => x[0]), a = f[4] / .915, [, l0, l1, l2] = f; let A4 = [web[i], web[i + 1], web[8 - i], web[9 - i]], v = 0;
      const r4 = (Mx, y, x, zb, zp, w, nv) => { const R = [[1, -1], [-1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => C.v(new V3(-s * sx * x * a, y, sz < 0 ? -zb * a : zp * a).applyMatrix4(Mx), w)); seg4(A4, R, v, nv); A4 = R; v = nv; }, joint = (j) => { const m = M[b[j]].clone(), r = new THREE.Matrix4().makeRotationX(-geo.curl[j] * D2R * .5); return m.multiply(r); };
      r4(M[b[0]], .024, .98, .98, 1.12, [[b[0], 1]], .11); r4(M[b[0]], l0 - .010, .94, .93, 1.02, [[b[0], 1]], .27); r4(joint(1), .001, 1.02, 1.08, .84, [[b[0], .5], [b[1], .5]], .37); r4(M[b[1]], .010, .95, .94, 1.04, [[b[1], 1]], .49); r4(joint(2), .001, .97, 1.0, .82, [[b[1], .5], [b[2], .5]], .70); r4(M[b[2]], .0095, .97, .90, 1.06, [[b[2], 1]], .82); r4(M[b[2]], l2 - .004, .84, .66, .86, [[b[2], 1]], .94); r4(M[b[2]], l2 + .0035, .46, .30, .42, [[b[2], 1]], .99); tip4(A4);
    });
    { // thumb grows out of the side of the palm and closes round the wrist side of the rim
      const pt = [[.0560, .0425, .0150], [.0585, .0450, .0275], [.0585, .0480, .0400], [.0560, .0535, .0520], [.0525, .0615, .0610], [.0490, .0700, .0655], [.0470, .0745, .0672]].map(p => new V3(...p)), rad = [.0150, .0134, .0128, .0122, .0124, .0100, .0052], fz = [1, 1, 1.06, .98, .94, .84, .8]; let A4 = base, v = 0;
      pt.forEach((p, i) => { const t = new V3().subVectors(pt[Math.min(i + 1, pt.length - 1)], pt[Math.max(0, i - 1)]).normalize(), Ay = new V3(0, 1, 0).addScaledVector(t, -t.y).normalize(), Bz = new V3().crossVectors(t, Ay), r = rad[i] / .915, w = i ? [[q.th, 1]] : [[q.hand, .45], [q.th, .55]]; const R = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([y, z]) => { const l = p.clone().addScaledVector(Ay, y * r).addScaledVector(Bz, z * r * fz[i]); return C.v(h1(l.x, l.y, l.z), w); }); const nv = [.12, .28, .40, .60, .80, .95, .99][i]; seg4(A4, R, v, nv); A4 = R; v = nv; }); tip4(A4);
    }
  }
  // ── legs and boots: each hip loop is half the pelvis ring closed over the crotch
  const crotch = C.v(at(0, -.690, .075), [[P.pelvis, 1]]);
  for (const q of P.side) {
    const s = q.s, cc = (c) => tor[0][s < 0 ? c : (N - c) % N], K = SH(10), flip = s > 0; let A = [cc(4), cc(5), cc(6), cc(7), cc(8), crotch, cc(0), cc(1), cc(2), cc(3)], va = 0; const { hip, K: kn, A: ank } = q, dT = kn.clone().sub(hip), LT = dT.length(); dT.normalize(); const dS = ank.clone().sub(kn), LS = dS.length(); dS.normalize(); const Xo = new V3(s, 0, 0);
    const fr = (d) => { const X = Xo.clone().addScaledVector(d, -Xo.dot(d)).normalize(), U = new V3().crossVectors(d, X); if (U.dot(new V3(0, 1, .4)) < 0) U.negate(); return [X, U]; }, ring = (c, X, U, rx, ru, w, fl) => Array.from({ length: 10 }, (_, k) => { const a = k * PI / 5, p = c.clone().addScaledVector(X, Math.cos(a) * rx * K).addScaledVector(U, Math.sin(a) * ru * K); if (fl) fl(p); return C.v(p, w); });
    const put = (R, v, reg = 'leg') => { for (let k = 0; k < 10; k++) { const j = (k + 1) % 10; let u0 = k < 7 ? k / 10 + .3 : k / 10 - .7, u1 = u0 + .1; if (flip) { u0 = 1 - u0; u1 = 1 - u1; } C.face(A[k], A[j], R[j], R[k], reg, [u0, va, u1, va, u1, v, u0, v]); } A = R; va = v; };
    const [Xt, Ut] = fr(dT), [Xs, Us] = fr(dS), wT = (l) => { const h = (1 - ss(.0, .15, l)) * .85; return [[P.pelvis, h], [q.thigh, 1 - h]]; }, LL = LT + LS;
    for (const [l, rx, ru] of [[.095, .096, .090], [.165, .092, .088], [.240, .084, .082], [.315, .076, .076], [LT - .050, .070, .071]]) put(ring(hip.clone().addScaledVector(dT, l), Xt, Ut, rx, ru, wT(l)), l / LL);
    put(ring(kn.clone().addScaledVector(dT.clone().sub(dS).normalize(), .006), Xt.clone().add(Xs).normalize(), Ut.clone().add(Us).normalize(), .068, .072, [[q.thigh, .5], [q.shin, .5]]), .5);
    const vs = (m) => .5 + m / LS * .5; for (const [m, r, ru] of [[.055, .068, .070], [.125, .067, .070], [.205, .062, .064], [.280, .057, .058], [LS - .095, .0545, .055]]) put(ring(kn.clone().addScaledVector(dS, m), Xs, Us, r, ru, [[q.shin, 1]]), vs(m));
    const F = new THREE.Matrix4().setPosition(ank).multiply(new THREE.Matrix4().makeRotationX(geo.footPitch)), fv = (x, y, z) => new V3(x, y, z).transformDirection(F), bx = fv(s, 0, 0), sole = fv(0, 1, 0), o = ank.clone(), flat = (p) => { const h = p.clone().sub(o).dot(sole); if (h < -.084) p.addScaledVector(sole, -.084 - h); };
    const br = (y, z, rx, ry, f, w, fl) => { const a = f * D2R; return ring(new V3(0, y, z).applyMatrix4(F), bx, fv(0, Math.sin(a), Math.cos(a)), rx, ry, w, fl ? flat : null); }, hemC = kn.clone().addScaledVector(dS, LS - .072);
    put(ring(hemC, Xs, Us, .0560, .0575, [[q.shin, 1]]), .985); put(ring(hemC.clone().addScaledVector(dS, .003), Xs, Us, .0545, .056, [[q.shin, 1]]), 1); { const c2 = hemC.clone().addScaledVector(dS, .001), R = ring(c2, Xs, Us, .0475, .0495, [[q.shin, 1]]); put(R, 1, 'collar'); } va = 0;
    [[.048, -.010, .0445, .0500, 2, .12, .7], [.022, -.011, .0425, .0510, 8, .24, .35], [-.006, -.011, .0420, .0600, 28, .36, .05], [-.034, -.010, .0410, .0690, 52, .47, 0], [-.043, .034, .0385, .0440, 82, .60, 0], [-.051, .082, .0455, .0350, 90, .74, 0], [-.056, .128, .0465, .0300, 90, .87, 0], [-.060, .160, .0370, .0240, 90, .96, 0], [-.063, .176, .0200, .0140, 90, 1, 0]].forEach(([y, z, rx, ry, f, v, sh], i) => put(br(y, z, rx, ry, f, [[q.shin, sh], [q.foot, 1 - sh]], i > 2), v, 'boot')); C.cap(A, 'boot', () => [.5, 1]);
  }
  const open = C.close(); let m = subdivide(C.mesh()); if (!lod) m = subdivide(m); const { S: ST, P: Q, F, R, T } = m, nv = Q.length / ST, nf = R.length;
  const normals = () => { const n = new Float32Array(nv * 3); for (let f = 0; f < nf; f++) { const [a, b, c, d] = [0, 1, 2, 3].map(i => F[f * 4 + i] * ST), ux = Q[c] - Q[a], uy = Q[c + 1] - Q[a + 1], uz = Q[c + 2] - Q[a + 2], vx = Q[d] - Q[b], vy = Q[d + 1] - Q[b + 1], vz = Q[d + 2] - Q[b + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (let i = 0; i < 4; i++) { const k = F[f * 4 + i] * 3; n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; } } for (let i = 0; i < nv; i++) { const l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1; n[i * 3] /= l; n[i * 3 + 1] /= l; n[i * 3 + 2] /= l; } return n; };
  // features of the face are carved into the same surface
  const seen = new Uint8Array(nv), EL = new Float32Array(nv); for (let f = 0; f < nf; f++) if (R[f] === 'head') for (let i = 0; i < 4; i++) { const v = F[f * 4 + i], o = v * ST; if (seen[v]) continue; seen[v] = 1; const x = (Q[o] - fc.x) / HR[0], y = (Q[o + 1] - fc.y) / HR[1], z = (Q[o + 2] - fc.z) / HR[2], l = Math.hypot(x, y, z), el = Math.asin(clamp(y / l, -1, 1)) / D2R, p = Math.atan2(-x, z) / D2R, a = Math.abs(p); EL[v] = el; let k = .0225 * G(p, 9.2 + (el < -2 ? 2 : -1.6)) * (el > -14 ? ss(14, -11, el) : G(el + 13, 5)); k += .0050 * G(el - 17, 6) * G(a - 17, 20) - .0085 * G(a - 20, 11) * G(el - 6.5, 8.5) + .0050 * G(a - 38, 15) * G(el + 12, 11) + .0065 * G(p, 20) * G(el + 34, 9) - .0040 * G(p, 14) * G(el + 25, 4) + .0085 * G(p, 16) * G(el + 52, 9) - .0030 * G(a - 62, 14) * G(el + 22, 14); Q[o] += x / l * k * .75; Q[o + 2] += z / l * k; }
  const nr = normals(); folds();
  // folds also move the silhouette; the relief map shades them, so the normals stay those of the smooth body
  const done = new Uint8Array(nv); for (let f = 0; f < nf; f++) { const reg = R[f]; if (!SIZE[reg] || reg === 'head' || reg === 'web') continue; for (let i = 0; i < 4; i++) { const v = F[f * 4 + i]; if (done[v]) continue; done[v] = 1; const h = foldAt(reg, T[(f * 4 + i) * 2], T[(f * 4 + i) * 2 + 1]) * .9, o = v * ST; for (let c = 0; c < 3; c++) Q[o + c] += nr[v * 3 + c] * h; } }
  const W = [1, 1, 1], ST2 = { torso: [W, [.88, 0, 1, .66]], sleeve: [W, [.88, 0, 1, .70]], leg: [W, [.88, 0, 1, .62]], glove: [W, [.80, 0, 2, .70]], finger: [W, [.80, 0, 2, .66]], boot: [W, [.72, 0, 2, .6]], collar: [L.col.cuff, [.92, 0, 3, .55]], neck: [L.col.balaclava, [.92, 0, 3, .42]], head: [W, [.90, 0, 3, .72]] }, SZ = { ...SIZE, collar: [.44, .14], neck: [.38, 2] };
  const list = new Array(nv), p = new V3(), n = new V3(), idx = (v, reg, u, w) => { const L0 = list[v] || (list[v] = []); for (const e of L0) if (e[0] === reg && Math.abs(e[1] - u) < 1e-5 && Math.abs(e[2] - w) < 1e-5) return e[3]; const o = v * ST, r = RECT[reg], sz = SZ[reg], [cl, sf] = ST2[reg]; p.set(Q[o], Q[o + 1], Q[o + 2]); n.set(nr[v * 3], nr[v * 3 + 1], nr[v * 3 + 2]);
    let U = u, V = w, surf = sf, uv = [1070, 560], fab = [u * sz[0], w * sz[1]]; if (reg === 'head') { U = headU(u); V = headV(EL[v]); fab = [-u * D2R * .088, -EL[v] * D2R * .105]; if (Math.abs(u) < 44 && EL[v] < 24 && EL[v] > -14) surf = [.62, 0, 0, .75]; } if (reg === 'finger') { U = fingerX(u); fab[0] = U * sz[0]; } if (r) uv = [r[0] + 1 + U * (r[2] - 2), r[1] + 1 + V * (r[3] - 2)];
    const ws = []; for (let b = 0; b < ST - 3; b++) { const x = Q[o + 3 + b]; if (x > .004) ws.push([b, x]); } ws.sort((a, b) => b[1] - a[1]); const k = B.p.length / 3; B.vert(p, n, uv, cl, surf, ws, fab); L0.push([reg, u, w, k]); return k; };
  let bodyT = 0, headT = 0; for (let f = 0; f < nf; f++) { const q = [0, 1, 2, 3].map(i => idx(F[f * 4 + i], R[f], T[(f * 4 + i) * 2], T[(f * 4 + i) * 2 + 1])), hd = R[f] === 'head' || R[f] === 'neck', I = hd ? B.ih : B.ib, D = (a, b) => { const x = F[f * 4 + a] * ST, y = F[f * 4 + b] * ST; return (Q[x] - Q[y]) ** 2 + (Q[x + 1] - Q[y + 1]) ** 2 + (Q[x + 2] - Q[y + 2]) ** 2; }; D(0, 2) < D(1, 3) ? I.push(q[0], q[1], q[2], q[0], q[2], q[3]) : I.push(q[0], q[1], q[3], q[1], q[2], q[3]); hd ? headT += 2 : bodyT += 2; }
  return { open, tris: bodyT + headT, verts: nv };
}
