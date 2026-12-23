// Comic panels that cut into the picture for a beat: the driver's eyes, the fist on the lever, the tyre biting, the needle in the red, the co-driver shouting.
// All drawn with the 2D canvas, redrawn twelve times a second like limited animation.
const INK = '#09060f', PAPER = '#fff8e2';
const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const ease = t => 1 - (1 - t) ** 4, cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const FONT = (px) => `900 italic ${px}px "Arial Black","Impact","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif`;

/** screen of dots over a region; f(x,y) gives 0..1 coverage */
function dots(g, x0, y0, x1, y1, cell, col, f) {
  g.fillStyle = col; g.beginPath(); let row = 0;
  for (let y = y0; y < y1; y += cell * .7071, row++) for (let x = x0 + (row & 1 ? cell * .5 : 0); x < x1; x += cell) { const v = f(x, y); if (v <= .03) continue; const r = cell * .56 * Math.sqrt(Math.min(1, v)); g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); }
  g.fill();
}
/** brush stroke with pressure: a filled sliver between two offset curves */
function stroke(g, pts, w, col = INK) {
  const n = 22, q = t => { const m = pts.length - 1, u = t * m, i = Math.min(m - 1, u | 0), f = u - i, a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(m, i + 2)], h = k => .5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f); return [h(0), h(1)]; };
  const L = [], R = []; for (let i = 0; i <= n; i++) { const t = i / n, p = q(t), p2 = q(Math.min(1, t + .01)), p1 = q(Math.max(0, t - .01)), dx = p2[0] - p1[0], dy = p2[1] - p1[1], l = Math.hypot(dx, dy) || 1, k = w * .5 * Math.sin(Math.PI * Math.min(1, .06 + t * .94)) ** .7; L.push([p[0] - dy / l * k, p[1] + dx / l * k]); R.push([p[0] + dy / l * k, p[1] - dx / l * k]); }
  g.fillStyle = col; g.beginPath(); for (const p of L) g.lineTo(p[0], p[1]); for (const p of R.reverse()) g.lineTo(p[0], p[1]); g.closePath(); g.fill();
}
const poly = (g, pts, col) => { g.beginPath(); for (const p of pts) g.lineTo(p[0], p[1]); g.closePath(); if (col) { g.fillStyle = col; g.fill(); } };
function rays(g, cx, cy, r0, r1, n, seed, cols) { for (let i = 0; i < n; i++) { const a = (i + hash(seed + i) * .8) / n * 6.2832, w = .008 + hash(seed * 3 + i) * .03, s = r0 * (.8 + hash(seed * 7 + i) * .6); poly(g, [[cx + Math.cos(a) * s, cy + Math.sin(a) * s], [cx + Math.cos(a - w) * r1, cy + Math.sin(a - w) * r1], [cx + Math.cos(a + w) * r1, cy + Math.sin(a + w) * r1]], cols[i % cols.length]); } }

/* ---------------------------------------------------------------------------- the eyes. Local frame: 1000 x 330, centre 0,0 */
const IRIS = { polo: ['#1fb6d9', '#0a4a78'], quattro: ['#c98a2b', '#5b2d0c'], delta: ['#5fae5a', '#1d4a2b'], impreza: ['#8a5a34', '#3a1d10'] };
function eye(g, s, st) { // s: +1 the driver's left eye (right on the page), -1 the other
  const open = st.open * (st.wince && s < 0 ? .16 : 1), X = 236 * s, w = 158, up = 76 * open + 4, dn = 50 * open + 3;
  g.save(); g.translate(X, 22); g.scale(s, 1); // inner corner at -w, outer at +w
  const lid = (k = 0) => { g.moveTo(-w, 20); g.bezierCurveTo(-w * .62, -up * .82 - k, w * .28, -up * 1.42 - k, w, -14); }, low = () => { g.bezierCurveTo(w * .62, dn * .86, -w * .40, dn * 1.32, -w, 20); };
  // socket shadow, then the ball
  g.fillStyle = st.shade; g.beginPath(); g.moveTo(-w - 34, 26); g.bezierCurveTo(-w * .7, -up * 1.2 - 58, w * .5, -up * 1.6 - 46, w + 40, -26); g.bezierCurveTo(w * .8, dn + 30, -w * .5, dn * 1.6 + 26, -w - 34, 26); g.fill();
  g.beginPath(); lid(); low(); g.closePath(); g.fillStyle = PAPER; g.fill(); g.save(); g.clip();
  g.fillStyle = '#b9c4e6'; g.beginPath(); lid(); g.lineTo(w, -14 + 30); g.bezierCurveTo(w * .28, -up * 1.42 + 58, -w * .62, -up * .82 + 52, -w, 40); g.fill();
  if (st.red) { g.strokeStyle = '#e0223b'; g.lineWidth = 3; for (let i = 0; i < 9; i++) { const y = -26 + i * 9, L = i % 2 ? 1 : -1; g.beginPath(); g.moveTo(L * w, y); g.lineTo(L * w * .74, y + 8 * (hash(i) - .5)); g.lineTo(L * w * .52, y + 26 * (hash(i + 4) - .5)); g.stroke(); } }
  const ix = st.look * 48 * s + 6, iy = -10 + st.lookY * 18, R = 66, P = 28 * st.pupil;
  g.fillStyle = INK; g.beginPath(); g.arc(ix, iy, R, 0, 7); g.fill(); g.fillStyle = st.iris[1]; g.beginPath(); g.arc(ix, iy, R - 8, 0, 7); g.fill(); g.fillStyle = st.iris[0]; g.beginPath(); g.ellipse(ix, iy + 9, R - 17, R - 21, 0, 0, 7); g.fill();
  g.strokeStyle = PAPER; g.globalAlpha = .75; for (let i = 0; i < 30; i++) { const a = i / 30 * 6.2832 + hash(i) * .1; g.lineWidth = 1.5 + hash(i + 3) * 3; g.beginPath(); g.moveTo(ix + Math.cos(a) * (P + 5), iy + Math.sin(a) * (P + 5)); g.lineTo(ix + Math.cos(a) * (P + 12 + hash(i + 9) * 16), iy + Math.sin(a) * (P + 12 + hash(i + 9) * 16)); g.stroke(); } g.globalAlpha = 1;
  g.fillStyle = INK; g.beginPath(); g.arc(ix, iy, P, 0, 7); g.fill();
  // the road, mirrored in the iris: it bends the way the corner does
  g.save(); g.beginPath(); g.arc(ix, iy, R - 9, 0, 7); g.clip(); g.scale(s, 1); const rx = ix * s, b = st.turn * 34; g.globalAlpha = .92; g.fillStyle = PAPER; g.beginPath(); g.moveTo(rx - 30, iy + 62); g.quadraticCurveTo(rx - 9, iy + 26, rx + b - 3, iy + 7); g.lineTo(rx + b + 5, iy + 7); g.quadraticCurveTo(rx + 13, iy + 26, rx + 30, iy + 62); g.fill(); g.fillStyle = INK; g.beginPath(); g.moveTo(rx - 3, iy + 60); g.quadraticCurveTo(rx, iy + 30, rx + b, iy + 9); g.lineTo(rx + b + 2, iy + 9); g.quadraticCurveTo(rx + 5, iy + 30, rx + 5, iy + 60); g.fill(); g.restore();
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ix - 22 * s, iy - 27, 16, 11, -.5 * s, 0, 7); g.fill(); g.beginPath(); g.arc(ix + 25 * s, iy + 16, 5, 0, 7); g.fill();
  g.restore();
  // lids: heavy ink above, light below, lashes swept outward
  g.fillStyle = INK; g.beginPath(); g.moveTo(-w - 12, 30); g.bezierCurveTo(-w * .62, -up * .82 - 4, w * .28, -up * 1.42 - 6, w + 6, -18); g.lineTo(w + 34, -40); g.lineTo(w + 14, -28); g.bezierCurveTo(w * .30, -up * 1.42 - 27, -w * .64, -up * .82 - 22, -w - 12, 30); g.fill();
  for (let i = 0; i < 6; i++) { const t = i / 5, x = w * (.36 + .58 * t), y = -up * (1.12 - .72 * t) - 12; poly(g, [[x - 6, y + 4], [x + 24 + 16 * t, y - 24 + 5 * t], [x + 8, y + 7]], INK); }
  stroke(g, [[-w + 8, 24], [-w * .3, dn * 1.0 + 6], [w * .45, dn * .72 + 5], [w - 4, -6]], 8); stroke(g, [[-w + 40, dn + 20], [-w * .1, dn + 34], [w * .5, dn + 20]], 6);
  stroke(g, [[-w * .85, -up * .5 - 22], [-w * .1, -up * 1.1 - 40], [w * .7, -up * .82 - 34]], 9);
  // brow
  const f = st.brow, by = -up * 1.05 - 58 + (1 - open) * 26, B = [[-w - 20, by + 52 * f + 26], [-w * .5, by + 18 * f - 2], [w * .35, by - 12 - 9 * f], [w + 40, by + 6 - 22 * f]], at = u => { const v = 1 - u, c = k => v * v * v * B[0][k] + 3 * v * v * u * B[1][k] + 3 * v * u * u * B[2][k] + u * u * u * B[3][k]; return [c(0), c(1)]; };
  for (let k = 0; k < 17; k++) { const u = k / 17, p = at(u), q = at(Math.min(1, u + .20 + .05 * hash(k))), th = 30 * (1 - .62 * u) * (.8 + .4 * hash(k + 2)), lift = (22 - 16 * u) * (hash(k + 7) - .25); stroke(g, [[p[0] - 4, p[1] + th * .42], [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - lift * .3], [q[0] + 6, q[1] - th * .30 - lift * .35]], th * .92); }
  for (let k = 0; k < 5; k++) { const p = at(.12 + k * .17); stroke(g, [[p[0] - 4, p[1] + 6], [p[0] + 14, p[1] - 6], [p[0] + 34, p[1] - 13]], 3.2, st.shade); }
  // cheek and lid hatching follows the ball of the eye
  for (let k = 0; k < 7; k++) { const u = k / 6, x = -w * .55 + u * w * 1.35; stroke(g, [[x, dn + 26 + 10 * Math.sin(u * 3)], [x + 12, dn + 44], [x + 16, dn + 58 - 14 * u]], 4.4 - 2 * u); }
  g.restore();
}
function eyes(g, o, t, tick) {
  const T = t, snap = cl((T - .05) / .10), J = (o.shake || 0) * 7, jx = (hash(tick) - .5) * J, jy = (hash(tick + 5) - .5) * J;
  const blink = o.wince ? .9 : 1, st = { open: snap * blink * (o.wide ? 1.16 : .92) * (.96 + .05 * hash(tick + 2)), pupil: o.wide ? .52 : 1.05 - .35 * cl(T * 2.2), look: (o.turn || 0) * ease(cl((T - .22) / .14)), lookY: .15, turn: o.turn || 0, brow: o.wide ? -.35 : .75, wince: o.wince, red: o.wince, iris: IRIS[o.car] || IRIS.polo, skin: '#f4b98c', shade: o.wince ? '#e0574b' : '#d9825a' };
  g.save(); g.translate(jx, jy);
  g.fillStyle = st.skin; g.fillRect(-620, -260, 1240, 520);
  dots(g, -600, -200, 600, 220, 15, o.c2, (x, y) => cl((Math.abs(x) - 330) / 330) * .8 + cl((y - 70) / 150) * .55);
  // balaclava opening and the helmet rim above it
  g.fillStyle = '#17151f'; g.beginPath(); g.rect(-620, -260, 1240, 520); g.moveTo(-500, 0); g.bezierCurveTo(-470, 150, -200, 172, 0, 128); g.bezierCurveTo(200, 172, 470, 150, 500, 0); g.bezierCurveTo(470, -170, 190, -182, 0, -164); g.bezierCurveTo(-190, -182, -470, -170, -500, 0); g.fill('evenodd');
  g.strokeStyle = '#4c4860'; g.lineWidth = 3; g.setLineDash([13, 9]); g.beginPath(); g.moveTo(-512, 8); g.bezierCurveTo(-480, 166, -200, 190, 0, 145); g.bezierCurveTo(200, 190, 480, 166, 512, 8); g.stroke(); g.setLineDash([]);
  poly(g, [[-620, -260], [620, -260], [620, -150], [300, -176], [0, -182], [-300, -176], [-620, -150]], o.c1); poly(g, [[-620, -166], [-300, -192], [0, -198], [300, -192], [620, -166], [620, -148], [300, -174], [0, -180], [-300, -174], [-620, -148]], INK); poly(g, [[-620, -206], [0, -226], [620, -206], [620, -192], [0, -212], [-620, -192]], PAPER);
  // bridge of the nose: light from the right, the far flank is a run of strokes that dies out towards the tip
  { const sh = [[-52, -66]]; for (let i = 0; i <= 9; i++) { const u = i / 9, x = -46 + 12 * Math.sin(u * 2.6) - u * 8, y = -66 + u * 190; sh.push([x + 30 * Math.sin(Math.PI * Math.min(1, u * .8 + .12)) + (i & 1 ? 7 : 0), y]); } sh.push([-60, 132]); for (let i = 9; i >= 0; i--) { const u = i / 9; sh.push([-46 + 12 * Math.sin(u * 2.6) - u * 8, -66 + u * 190]); } poly(g, sh, st.shade); for (let i = 0; i < 6; i++) { const u = .30 + i * .11, y = -66 + u * 190, x = -44 + 12 * Math.sin(u * 2.6) - u * 8; stroke(g, [[x + 2, y], [x + 13, y + 6], [x + 27 - i * 2, y + 15]], 3.4); } }
  stroke(g, [[-54, -78], [-38, 6], [-52, 96], [-60, 132]], 9); stroke(g, [[46, -86], [35, -24], [44, 28]], 5); stroke(g, [[-30, 118], [0, 130], [30, 120]], 4.5);
  if (st.brow > .3) { stroke(g, [[-20, -120], [-12, -86], [-20, -56]], 8); stroke(g, [[18, -122], [12, -90], [18, -62]], 8); }
  eye(g, 1, st); eye(g, -1, st);
  if (o.sweat !== false) { const y = -96 + 150 * ease(cl((T - .15) / 1.1)), x = 376; g.fillStyle = INK; g.beginPath(); g.moveTo(x, y - 34); g.bezierCurveTo(x + 22, y, x + 16, y + 22, x, y + 22); g.bezierCurveTo(x - 16, y + 22, x - 22, y, x, y - 34); g.fill(); g.fillStyle = '#7fdcff'; g.beginPath(); g.moveTo(x, y - 24); g.bezierCurveTo(x + 15, y, x + 11, y + 16, x, y + 16); g.bezierCurveTo(x - 11, y + 16, x - 15, y, x, y - 24); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x - 5, y + 4, 3, 7, .2, 0, 7); g.fill(); }
  g.restore();
}

/* ---------------------------------------------------------------------------- fist on the sequential lever */
function fist(g, o, t, tick) {
  g.fillStyle = o.c1; g.fillRect(-620, -300, 1240, 600); rays(g, -10, 20, 210, 900, 38, tick, [PAPER, INK, o.c2]);
  const pull = ease(cl((t - .10) / .10)), G1 = '#262333', G2 = '#3d3950', HI = '#8f8ab0'; g.save(); g.translate(-6 + pull * 22, -34 + pull * 46 + (hash(tick) - .5) * 5); g.rotate(-.10 + pull * .14);
  const shape = (f, fill, lw = 13) => { g.beginPath(); f(); g.closePath(); g.lineJoin = 'round'; g.lineWidth = lw; g.strokeStyle = INK; g.stroke(); g.fillStyle = fill; g.fill(); };
  // lever, forearm and cuff behind the hand
  shape(() => { g.moveTo(-26, 70); g.lineTo(22, 70); g.lineTo(44, 460); g.lineTo(-22, 460); }, '#c9d2de'); poly(g, [[4, 70], [22, 70], [44, 460], [18, 460]], '#77819a');
  shape(() => { g.moveTo(70, -58); g.lineTo(560, -330); g.lineTo(690, -120); g.lineTo(150, 82); }, o.suit || '#f3f0ea'); poly(g, [[132, 34], [660, -166], [690, -120], [150, 82]], '#cfc7bd'); for (let i = 0; i < 7; i++) stroke(g, [[214 + i * 44, -118 - i * 25], [232 + i * 42, -84 - i * 22], [236 + i * 42, -40 - i * 21]], 7 - i * .5); poly(g, [[300, -180], [336, -200], [420, -28], [384, -14]], o.c2);
  shape(() => { g.moveTo(66, -84); g.bezierCurveTo(96, -116, 140, -132, 178, -132); g.bezierCurveTo(212, -80, 226, -20, 214, 44); g.bezierCurveTo(186, 74, 150, 92, 116, 96); }, o.c2); for (let i = 0; i < 4; i++) stroke(g, [[98 + i * 25, -98 - i * 8], [124 + i * 25, -20 - i * 6], [120 + i * 25, 74 - i * 9]], 5);
  // back of the hand rolls away over the knuckles
  shape(() => { g.moveTo(-150, -52); g.bezierCurveTo(-148, -108, -90, -146, -20, -150); g.bezierCurveTo(50, -152, 104, -124, 126, -78); g.bezierCurveTo(146, -20, 142, 44, 120, 92); g.lineTo(-110, 92); }, G1);
  dots(g, -140, -150, 130, -40, 11, G2, (x, y) => (x / 150) ** 2 + ((y + 40) / 108) ** 2 > .84 ? 0 : cl((-y - 30) / 110)); poly(g, [[-58, -136], [44, -140], [84, -108], [58, -92], [-46, -92], [-82, -106]], o.c1); stroke(g, [[-82, -106], [-46, -92], [58, -92], [84, -108]], 6); stroke(g, [[-58, -136], [0, -146], [44, -140]], 5);
  // four fingers, curled towards the reader: knuckle, middle phalanx, the tip tucked under
  const W = [58, 64, 63, 55], X = [-124, -64, 0, 60], Y = [-54, -72, -70, -50], H = [118, 138, 136, 116];
  for (const k of [3, 0, 2, 1]) { const w = W[k], h = H[k]; g.save(); g.translate(X[k], Y[k]); g.rotate((k - 1.5) * .035);
    shape(() => { g.moveTo(-w * .46, 26); g.bezierCurveTo(-w * .54, -16, -w * .30, -30, 0, -30); g.bezierCurveTo(w * .30, -30, w * .54, -16, w * .46, 26); g.lineTo(w * .43, h * .72); g.bezierCurveTo(w * .42, h * .98, w * .18, h, 0, h); g.bezierCurveTo(-w * .18, h, -w * .42, h * .98, -w * .43, h * .72); }, G1, 11);
    g.save(); g.beginPath(); g.moveTo(-w * .40, 26); g.bezierCurveTo(-w * .44, -10, -w * .2, -22, 0, -22); g.lineTo(-w * .06, h * .60); g.lineTo(-w * .36, h * .66); g.closePath(); g.fillStyle = G2; g.fill(); g.restore();
    g.beginPath(); g.roundRect(-w * .30, -20, w * .60, 34, 13); g.lineWidth = 6; g.strokeStyle = INK; g.stroke(); g.fillStyle = G2; g.fill(); stroke(g, [[-w * .20, -12], [0, -16], [w * .18, -11]], 4.5, HI); for (const d of [-.10, .04]) stroke(g, [[w * (d - .08), 8], [w * d, -4], [w * (d + .14), 8]], 3.6);
    stroke(g, [[-w * .40, h * .50], [0, h * .56], [w * .40, h * .49]], 5); stroke(g, [[-w * .34, h * .55], [-w * .05, h * .60], [w * .22, h * .56]], 3, HI); for (let i = 0; i < 3; i++) stroke(g, [[w * .40, h * (.18 + i * .09)], [w * .22, h * (.21 + i * .09)], [w * .10, h * (.20 + i * .09)]], 3.6); stroke(g, [[-w * .30, 34], [-w * .33, h * .30], [-w * .30, h * .44]], 4.5, HI); g.restore(); }
  // thumb comes round from the palm and locks across the two middle fingers
  shape(() => { g.moveTo(128, 6); g.bezierCurveTo(150, 60, 120, 112, 66, 118); g.bezierCurveTo(20, 124, -30, 116, -62, 98); g.bezierCurveTo(-90, 82, -84, 44, -54, 40); g.bezierCurveTo(-16, 38, 24, 52, 58, 42); g.bezierCurveTo(84, 34, 92, 10, 100, -14); }, G2, 12);
  g.beginPath(); g.moveTo(-74, 70); g.bezierCurveTo(-76, 50, -56, 46, -34, 50); g.lineTo(-38, 88); g.bezierCurveTo(-56, 88, -72, 84, -74, 70); g.closePath(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke(); g.fillStyle = G1; g.fill(); stroke(g, [[-22, 46], [-14, 76], [-22, 108]], 5); stroke(g, [[52, 48], [66, 78], [60, 112]], 5.5); stroke(g, [[-12, 54], [22, 64], [50, 58]], 5, HI); for (let i = 0; i < 5; i++) stroke(g, [[78 + i * 9, 104 - i * 9], [88 + i * 8, 84 - i * 9], [92 + i * 7, 62 - i * 9]], 4);
  g.restore(); for (const d of [-1, 1]) for (let i = 0; i < 4; i++) stroke(g, [[d * (205 + i * 30), -150 + i * 26], [d * (232 + i * 32), -20 + i * 20], [d * (210 + i * 30), 104 + i * 8]], 10 - i * 2);
}

/* ---------------------------------------------------------------------------- tyre biting into the road */
function tyre(g, o, t, tick) {
  g.fillStyle = o.c2; g.fillRect(-620, -300, 1240, 600); dots(g, -600, -260, 600, 260, 19, o.c1, (x, y) => cl((y + 260) / 520)); rays(g, 70, 30, 270, 1000, 26, tick, [PAPER, INK]);
  poly(g, [[-620, 168], [620, 130], [620, 320], [-620, 320]], '#34313d'); for (let i = 0; i < 16; i++) stroke(g, [[-600 + i * 80 - (tick * 47 % 80), 190 + hash(i) * 90], [-490 + i * 80 - (tick * 47 % 80), 186 + hash(i) * 90]], 7, i % 3 ? INK : PAPER);
  g.save(); g.translate(70, -20 + (hash(tick) - .5) * 9); g.rotate(-.05); g.scale(.86, 1);
  g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 214, 0, 7); g.fill(); const sp = t * 21; for (let i = 0; i < 30; i++) { const a = i / 30 * 6.2832 + sp; g.save(); g.rotate(a); g.fillStyle = INK; g.fillRect(200, -13, 24, 25); g.fillStyle = '#4a4658'; g.fillRect(186, -10, 26, 19); g.restore(); }
  g.fillStyle = '#211f2a'; g.beginPath(); g.arc(0, 0, 184, 0, 7); g.fill(); g.strokeStyle = PAPER; g.lineWidth = 9; g.setLineDash([120, 60, 40, 60]); g.lineDashOffset = -sp * 160; g.beginPath(); g.arc(0, 0, 164, 0, 7); g.stroke(); g.setLineDash([]); g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 142, 0, 7); g.fill();
  for (let i = 0; i < 8; i++) { g.save(); g.rotate(i / 8 * 6.2832 + sp); poly(g, [[18, -17], [130, -28], [138, 0], [130, 28], [18, 17]], INK); poly(g, [[20, -10], [126, -20], [126, 20], [20, 10]], PAPER); poly(g, [[20, 1], [126, 3], [126, 20], [20, 10]], o.c1); g.restore(); } g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 32, 0, 7); g.fill(); g.fillStyle = o.c1; g.beginPath(); g.arc(0, 0, 22, 0, 7); g.fill(); g.restore();
  const puffs = []; for (let i = 0; i < 9; i++) { const k = (t * 1.9 + i / 9) % 1; puffs.push([-90 - k * 480, 168 - k * 120 - hash(i) * 40, 30 + k * 105]); } for (const [x, y, r] of puffs) { g.fillStyle = INK; g.beginPath(); g.arc(x, y, r + 8, 0, 7); g.fill(); } for (const [x, y, r] of puffs) { g.fillStyle = PAPER; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.save(); g.beginPath(); for (const [x, y, r] of puffs) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } g.clip(); dots(g, -620, -120, 40, 260, 14, o.c1, (x, y) => cl((y - 20) / 190) * .85); g.restore();
  for (let i = 0; i < 9; i++) { const a = Math.PI + .1 + hash(tick * 3 + i) * .9, r = 150 + hash(tick + i * 7) * 260; const cx = 30 + Math.cos(a) * 90, cy = 176; poly(g, [[cx, cy - 6], [cx + Math.cos(a) * r, cy + Math.sin(a) * r * .55], [cx + 8, cy + 6]], i % 2 ? '#ffd60a' : PAPER); }
}

/* ---------------------------------------------------------------------------- needle in the red */
function tacho(g, o, t, tick) {
  const K = o.tall ? .365 : .80, CY = o.tall ? 8 : 128; g.fillStyle = o.c2; g.fillRect(-620, -300, 1240, 600); rays(g, 0, CY, 300 * K, 1000, 34, tick, [INK, o.c1, PAPER]);
  g.save(); g.translate((hash(tick) - .5) * 5, CY + (hash(tick + 3) - .5) * 5); g.scale(K, K); const a0 = Math.PI * .86, a1 = Math.PI * 2.14, at = k => a0 + (a1 - a0) * k;
  g.beginPath(); g.arc(12, 14, 352, 0, 7); g.fillStyle = INK; g.fill(); g.beginPath(); g.arc(0, 0, 340, 0, 7); g.fillStyle = PAPER; g.fill(); g.lineWidth = 16; g.strokeStyle = INK; g.stroke(); g.beginPath(); g.arc(0, 0, 306, 0, 7); g.fillStyle = '#17121f'; g.fill(); g.save(); g.clip(); dots(g, -310, -310, 310, 310, 24, o.c1, (x, y) => cl((y + 40) / 330) * .6); g.restore(); g.lineWidth = 10; g.stroke();
  g.lineCap = 'butt'; g.lineWidth = 40; g.strokeStyle = '#ff2b3f'; g.beginPath(); g.arc(0, 0, 276, at(.79), at(1)); g.stroke(); for (let i = 0; i <= 18; i++) { const a = at(i / 18), M = !(i & 1); g.save(); g.rotate(a); poly(g, [[298, M ? -8 : -4], [298, M ? 8 : 4], [M ? 246 : 266, 0]], i > 14 ? INK : PAPER); g.restore(); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; for (let i = 0; i <= 9; i++) { const a = at(i / 9); g.font = FONT(56); g.lineWidth = 14; g.strokeStyle = INK; g.strokeText(i, Math.cos(a) * 204, Math.sin(a) * 204); g.fillStyle = i > 7 ? '#ff5a6a' : PAPER; g.fillText(i, Math.cos(a) * 204, Math.sin(a) * 204); }
  const k = .55 + .42 * ease(cl(t / .22)) + (hash(tick) - .5) * .05; for (const [q, al] of [[.10, .25], [.05, .5]]) { g.save(); g.globalAlpha = al; g.rotate(at(k - q)); poly(g, [[0, -10], [292, -3], [292, 3], [0, 10]], '#ffd60a'); g.restore(); } g.save(); g.rotate(at(k)); poly(g, [[-70, -24], [306, -9], [322, 0], [306, 9], [-70, 24]], INK); poly(g, [[-60, -14], [300, -3], [300, 3], [-60, 14]], '#ffd60a'); g.restore(); g.beginPath(); g.arc(0, 0, 52, 0, 7); g.fillStyle = INK; g.fill(); g.beginPath(); g.arc(0, 0, 38, 0, 7); g.fillStyle = o.c1; g.fill(); g.beginPath(); g.ellipse(-12, -14, 12, 7, -.6, 0, 7); g.fillStyle = PAPER; g.fill(); g.restore();
  const X = o.tall ? 0 : -372, Yy = o.tall ? 168 : -84, F = o.tall ? 46 : 104; g.save(); g.translate(X, Yy); g.rotate(.10); g.scale(1 + .06 * (hash(tick) - .5), 1); g.font = FONT(F); g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = F * .22; g.strokeStyle = INK; g.strokeText('REDLINE'.slice(0, o.tall ? 7 : 3) + (o.tall ? '' : '!'), 0, 0); g.fillStyle = '#ffd60a'; g.fillText('REDLINE'.slice(0, o.tall ? 7 : 3) + (o.tall ? '' : '!'), 0, 0); g.restore();
}

/* ---------------------------------------------------------------------------- co-driver shouting the note */
function shout(g, o, t, tick) {
  g.fillStyle = o.c1; g.fillRect(-620, -300, 1240, 600); rays(g, 300, 40, 150, 1000, 34, tick, [PAPER, o.c2, INK]); const op = .55 + .45 * Math.abs(Math.sin(t * 17)), J = (hash(tick) - .5) * 6; g.save(); g.translate(330 + J, 30); g.rotate(-.06);
  g.fillStyle = INK; g.beginPath(); g.ellipse(0, 0, 226, 250, 0, 0, 7); g.fill(); g.fillStyle = '#17151f'; g.beginPath(); g.ellipse(0, 0, 214, 238, 0, 0, 7); g.fill(); g.fillStyle = INK; g.beginPath(); g.ellipse(0, 0, 160, 140, 0, 0, 7); g.fill(); g.fillStyle = '#f4b98c'; g.beginPath(); g.ellipse(0, 0, 150, 130, 0, 0, 7); g.fill(); g.save(); g.clip(); dots(g, -160, -140, 160, 140, 13, '#d9825a', (x, y) => cl((x + 30) / 200) + cl((y - 50) / 120) * .5); g.restore();
  const h = 78 * op; g.fillStyle = INK; g.beginPath(); g.moveTo(-104, -10); g.bezierCurveTo(-60, -h - 24, -20, -h - 8, 0, -h + 2); g.bezierCurveTo(20, -h - 8, 60, -h - 24, 104, -10); g.bezierCurveTo(78, h + 30, -78, h + 30, -104, -10); g.fill(); g.fillStyle = '#c8233a'; g.beginPath(); g.moveTo(-94, -9); g.bezierCurveTo(-58, -h - 14, -20, -h + 2, 0, -h + 12); g.bezierCurveTo(20, -h + 2, 58, -h - 14, 94, -9); g.bezierCurveTo(70, h + 20, -70, h + 20, -94, -9); g.fill();
  g.save(); g.beginPath(); g.moveTo(-78, -6); g.bezierCurveTo(-44, -h, 44, -h, 78, -6); g.bezierCurveTo(56, h, -56, h, -78, -6); g.fillStyle = INK; g.fill(); g.clip(); g.fillStyle = PAPER; g.fillRect(-70, -h, 140, 27); g.fillRect(-52, h * .72 - 8, 104, 30); g.fillStyle = '#ff5a6e'; g.beginPath(); g.ellipse(0, h * .62, 50, 24, 0, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 3; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * 20, -h); g.lineTo(i * 20, -h + 27); g.stroke(); } g.restore();
  stroke(g, [[-250, 30], [-170, 92], [-96, 70]], 22); g.fillStyle = INK; g.beginPath(); g.ellipse(-92, 62, 34, 25, -.3, 0, 7); g.fill(); g.fillStyle = '#4c4860'; g.beginPath(); g.ellipse(-95, 59, 22, 14, -.3, 0, 7); g.fill(); g.restore();
  balloon(g, o, t, tick);
}
function balloon(g, o, t, tick) {
  // balloon
  const s = ease(cl((t - .06) / .12)), tx = o.text || '!!'; g.save(); g.translate(-205, -16); g.scale(s, s * (1 + .03 * (hash(tick) - .5))); g.beginPath(); for (let i = 0; i < 34; i++) { const a = i / 34 * 6.2832, k = i % 2 ? .80 : 1 + hash(i) * .10; g.lineTo(Math.cos(a) * 350 * k, Math.sin(a) * 172 * k); } g.closePath(); g.lineJoin = 'round'; g.lineWidth = 17; g.strokeStyle = INK; g.stroke(); g.fillStyle = PAPER; g.fill(); poly(g, [[245, 26], [410, 40], [250, 74]], INK); poly(g, [[228, 30], [384, 41], [234, 64]], PAPER);
  let fs = 190; g.font = FONT(fs); const w = g.measureText(tx).width; if (w > 500) fs *= 500 / w; g.font = FONT(fs); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = o.c2; g.fillText(tx, 8, 14); g.fillStyle = INK; g.fillText(tx, 0, 6); g.restore();
}
/** supplied artwork: slow push-in, a hand-held shake, dots in the shadows of the panel edge */
function picture(g, im, o, t, tick, tall) {
  const k = (tall ? Math.max(430 / im.width, 436 / im.height) : Math.max(1120 / im.width, 400 / im.height)) * (1.03 + .07 * cl(t)), J = (o.shake || .4) * 6, w = im.width * k, h = im.height * k; g.drawImage(im, -w / 2 + (hash(tick) - .5) * J, -h / 2 + (hash(tick + 5) - .5) * J, w, h);
  dots(g, -600, -220, 600, 220, 15, o.c2, (x, y) => cl((Math.abs(x) - 400) / 260) * .8 + cl((y - 110) / 120) * .5);
}
const DRAW = { eyes, fist, tyre, tacho, shout };

export function makePanels(assets) {
  const imgs = {}; for (const n of assets?.names?.() || []) if (/^comic_/.test(n)) { const im = new Image(); im.src = assets.url(n); imgs[n.slice(6)] = im; }
  // supplied art: comic_<what>[_<car>][_tall][_<n>]; numbered files are key drawings of one action, played once and held on the last
  const bases = (kind, o) => kind === 'eyes' ? ['eyes_' + (o.wince ? 'wince' : o.wide ? 'wide' : 'focus')] : kind === 'fist' && o.car === 'polo' ? ['paddle', 'fist'] : [kind], fit = im => im?.complete && im.naturalWidth;
  const find = (kind, o) => { const L = []; for (const b of bases(kind, o)) { if (o.tall) L.push([b + '_' + o.car + '_tall', 1], [b + '_tall', 1]); L.push([b + '_' + o.car, 0], [b, 0]); } for (const [n, tall] of L) { if (fit(imgs[n])) return { f: [imgs[n]], tall }; const f = []; for (let i = 1; i < 9; i++) if (fit(imgs[n + '_' + i])) f.push(imgs[n + '_' + i]); if (f.length) return { f, tall }; } return null; };
  const art = q => { const a = find(q.kind, q.o); if (!a) return null; const n = a.f.length, k = Math.min(1, q.t / Math.max(.3, q.T * .55)); return { im: a.f[Math.min(n - 1, Math.floor(k * n))], tall: a.tall }; };
  const cv = document.createElement('canvas'); cv.id = 'bbr-comic'; cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9;pointer-events:none;display:none'; document.body.appendChild(cv);
  const g = cv.getContext('2d'); let list = [], lastTick = -1, shown = false;
  /** where: left | right (beside the road, never on it) | wide (whole width, only when nothing has to be steered) | tri (one of three stacked shards) */
  let compact = false; const slot = (w, i) => compact && (w === 'left' || w === 'right') ? { x: w === 'right' ? .872 : .128, y: .245, w: .235, h: .15, a: w === 'right' ? .04 : -.04 } : w === 'wide' ? { x: .5, y: .47, w: 1.10, h: .29, a: -.045 } : w === 'tri' ? [{ x: .17, y: .5, w: .38, h: .80, a: 0 }, { x: .5, y: .5, w: .30, h: .80, a: 0 }, { x: .83, y: .5, w: .38, h: .80, a: 0 }][i] : w === 'right' ? { x: .835, y: .375, w: .37, h: .235, a: .05 } : { x: .165, y: .375, w: .37, h: .235, a: -.05 };
  function draw(tick) {
    const W = Math.min(1600, innerWidth), H = Math.round(W * innerHeight / innerWidth); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    for (const q of list) {
      const s = slot(q.where, q.i || 0), inn = ease(cl(q.t / .13)), out = cl((q.t - q.T + .16) / .16), dir = s.x < .5 ? -1 : s.x > .5 ? 1 : (q.i || 0) % 2 ? 1 : -1, w = s.w * W, h = s.h * H, sk = q.where === 'tri' ? h * .09 : h * .24, tall = q.where === 'tri';
      g.save(); g.translate(s.x * W + dir * (1 - inn) * W * .55, s.y * H + (tall ? (1 - inn) * -dir * H * .4 : 0)); g.rotate(s.a); g.scale(1, Math.max(.001, (1 - out) * (1 + .22 * (1 - inn)))); const sh = (k, dx = 0, dy = 0) => { g.beginPath(); g.moveTo(-w / 2 + sk / 2 - k + dx, -h / 2 - k + dy); g.lineTo(w / 2 + sk / 2 + k + dx, -h / 2 - k + dy); g.lineTo(w / 2 - sk / 2 + k + dx, h / 2 + k + dy); g.lineTo(-w / 2 - sk / 2 - k + dx, h / 2 + k + dy); g.closePath(); }, u = W / 1600;
      sh(9 * u, 14 * u, 16 * u); g.fillStyle = q.o.c2; g.fill(); sh(15 * u); g.fillStyle = INK; g.fill(); sh(11 * u); g.fillStyle = PAPER; g.fill(); sh(4 * u); g.fillStyle = INK; g.fill(); sh(0); g.save(); g.clip();
      const fit = tall ? h / 420 : Math.max((w + sk) / 1090, h / 370) * (1 + .16 * (1 - inn) + .05 * cl(q.t / q.T)); g.scale(fit, fit); const pic = art(q); if (tall && q.kind === 'eyes' && !pic?.tall) g.translate(-236, 0); if (pic) { picture(g, pic.im, q.o, q.t, tick, pic.tall); if (q.kind === 'shout') balloon(g, q.o, q.t, tick); } else DRAW[q.kind](g, q.o, q.t, tick);
      if (q.t < .09) { g.fillStyle = PAPER; g.globalAlpha = 1 - q.t / .09; g.fillRect(-900, -600, 1800, 1200); } g.restore(); g.restore();
    }
  }
  return {
    /** is there supplied art for this? (some actions have no drawn version) */
    has: (kind, o) => !!find(kind, o), draws: kind => !!DRAW[kind],
    show(kind, where, T, o, i) { if (!DRAW[kind] && !find(kind, o)) return; if (where === 'tri') o = { ...o, tall: true }; if (where !== 'tri') list = list.filter(q => q.where !== where && q.where !== 'tri' && (where !== 'wide')); list.push({ kind, where, T, o, i, t: 0 }); lastTick = -1; },
    set compact(v) { compact = v; }, get compact() { return compact; },
    get busy() { return list.length > 0; },
    clear() { list = []; },
    update(dt, tick) { for (const q of list) q.t += dt; list = list.filter(q => q.t < q.T); if (list.length !== 0 !== shown) { shown = list.length !== 0; cv.style.display = shown ? 'block' : 'none'; } if (!shown) return; const settle = list.some(q => q.t < .2 || q.T - q.t < .2); if (settle || tick !== lastTick) { lastTick = tick; draw(tick); } },
  };
}
