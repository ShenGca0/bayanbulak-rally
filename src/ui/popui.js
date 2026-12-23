// The printed display: every instrument drawn again as comic art — fat ink, two flat colours, halftone, lettering that bounces.
// Layout and meaning stay exactly where the photographic display has them; only the drawing changes.
const INK = '#0b0618', CREAM = '#fffaf0', YEL = '#ffe500', PINK = '#ff2f8e', CYAN = '#22d3ff', PLUM = '#17093a', GREEN = '#3dffa2', RED = '#ff3b5c', ORG = '#ff7a1a';
export const IMP = 'Impact,"Arial Black","Microsoft YaHei",sans-serif';

/** lettering: hard shadow, ink, colour */
export function inkText(g, s, x, y, col, px, shadow = PINK) {
  g.save(); g.lineJoin = 'round'; g.miterLimit = 2; const w = Math.max(2.4, px * .17); if (px >= 18) { g.fillStyle = g.strokeStyle = shadow; g.lineWidth = w; g.strokeText(s, x + px * .075, y + px * .085); }
  g.strokeStyle = INK; g.lineWidth = w; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); g.restore();
}
/** big figures, each one set by hand: they lean, hop and carry a halftone foot */
export function bounce(g, s, x, y, px, col, align = 'left', foot = ORG) {
  g.save(); g.font = `italic 400 ${px * 1.1}px ${IMP}`; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.lineJoin = 'round'; const gap = px * .025, W = [...s].map(c => g.measureText(c).width + gap), sum = W.reduce((a, b) => a + b, 0); let cx = align === 'center' ? x - sum / 2 : align === 'right' ? x - sum : x;
  const each = f => { let q = cx; [...s].forEach((c, i) => { const n = c.charCodeAt(0) * 7 + i * 3; g.save(); g.translate(q + W[i] / 2, y + ((n % 3) - 1) * px * .03); g.rotate(((n % 5) - 2) * .022); g.translate(-W[i] / 2 + gap / 2, 0); f(c); g.restore(); q += W[i]; }); };
  each(c => { g.lineWidth = px * .22; g.strokeStyle = PINK; g.strokeText(c, px * .07, px * .08); }); each(c => { g.lineWidth = px * .20; g.strokeStyle = INK; g.strokeText(c, 0, 0); });
  each(c => { const h = g.createLinearGradient(0, -px * .85, 0, 0); h.addColorStop(0, col === YEL ? '#fff9b0' : '#ffffff'); h.addColorStop(.42, col === YEL ? '#fff9b0' : '#ffffff'); h.addColorStop(.44, col); h.addColorStop(.78, col); h.addColorStop(.80, foot); g.fillStyle = h; g.fillText(c, 0, 0); });
  g.restore();
}
const burst = (g, cx, cy, n, a, b, rot = 0) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const q = i / n * Math.PI + rot, r = i % 2 ? b : a * (.95 + ((i * 37) % 11) * .009); g.lineTo(cx + Math.cos(q) * r, cy + Math.sin(q) * r); } g.closePath(); };
export function dotField(g, x, y, w, h, col, f, c = 7) { g.fillStyle = col; for (let j = 0; j * c < h + c; j++) for (let i = 0; i * c < w + c; i++) { const X = x + i * c + (j & 1) * c / 2, Y = y + j * c, r = f((X - x) / w, (Y - y) / h) * c * .5; if (r > .35) { g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); } } }
/** zigzag that stands in for the thin accent bars */
export function zig(g, x, y, w, col) { g.save(); g.lineJoin = 'miter'; g.beginPath(); for (let i = 0; i * 7 <= w; i++) g.lineTo(x + i * 7, y + (i % 2 ? 7 : 1)); g.lineWidth = 6; g.strokeStyle = INK; g.stroke(); g.lineWidth = 2.6; g.strokeStyle = col; g.stroke(); g.restore(); }

const ang = (A0, A1, f) => A0 + (A1 - A0) * f;
export function tachFace(g, cx, cy, R, A0, A1, top, red) {
  burst(g, cx + 4, cy + 5, 26, R + 25, R + 10, .06); g.fillStyle = PINK; g.fill(); burst(g, cx, cy, 26, R + 24, R + 9, .06); g.fillStyle = YEL; g.fill(); g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.arc(cx, cy, R + 6, 0, 7); g.fillStyle = PLUM; g.fill(); g.save(); g.clip(); dotField(g, cx - R, cy - R, R * 2, R * 2.1, 'rgba(255,47,142,.6)', (u, v) => Math.max(0, v - .42) * 1.5, 8); g.restore(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
  g.lineCap = 'butt'; g.lineWidth = 20; g.strokeStyle = INK; g.beginPath(); g.arc(cx, cy, R - 7, A0 - .02, A1 + .02); g.stroke(); g.lineWidth = 14; g.strokeStyle = '#3b2370'; g.beginPath(); g.arc(cx, cy, R - 7, A0, A1); g.stroke(); g.strokeStyle = '#8a1040'; g.beginPath(); g.arc(cx, cy, R - 7, ang(A0, A1, red / top), A1); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let r = 0; r <= top; r += 500) { const a = ang(A0, A1, r / top), M = r % 1000 === 0, hot = r >= red; g.save(); g.translate(cx, cy); g.rotate(a); g.beginPath(); g.moveTo(R - 17, M ? -3.4 : -1.8); g.lineTo(R - 17, M ? 3.4 : 1.8); g.lineTo(R - (M ? 29 : 24), 0); g.closePath(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); g.fillStyle = hot ? RED : M ? CREAM : CYAN; g.fill(); g.restore(); if (M) { g.font = `italic 400 19px ${IMP}`; inkText(g, String(r / 1000), cx + Math.cos(a) * (R - 40), cy + Math.sin(a) * (R - 40), hot ? '#ff7d95' : CREAM, 15); } }
  g.font = `italic 400 11px ${IMP}`; inkText(g, '×1000', cx, cy - 47, CYAN, 9); g.lineWidth = 13; g.strokeStyle = INK; g.beginPath(); g.arc(cx, cy, R + 33, Math.PI * .73, Math.PI * 1.10); g.stroke(); g.lineWidth = 7; g.strokeStyle = '#3b2370'; g.beginPath(); g.arc(cx, cy, R + 33, Math.PI * .735, Math.PI * 1.095); g.stroke();
}
export function tachLive(g, cx, cy, R, A0, A1, o) {
  const f = o.frac, n = Math.ceil(f * 34), over = o.over; g.lineCap = 'butt';
  for (let i = 0; i < n; i++) { const a = ang(A0, A1, i / 34), b = ang(A0, A1, Math.min(f, (i + .80) / 34)); if (b <= a) continue; const q = i / 34 / o.redF; g.strokeStyle = over ? (o.flash === 1 ? CREAM : RED) : q < .55 ? CYAN : q < .8 ? YEL : q < .96 ? ORG : RED; g.lineWidth = 12; g.beginPath(); g.arc(cx, cy, R - 7, a, b); g.stroke(); }
  // needle: a cut-out arrow
  const a = ang(A0, A1, f); g.save(); g.translate(cx, cy); g.rotate(a); g.beginPath(); g.moveTo(R + 13, 0); g.lineTo(R - 20, -9); g.lineTo(R - 16, -3.6); g.lineTo(R - 46, -2.2); g.lineTo(R - 46, 2.2); g.lineTo(R - 16, 3.6); g.lineTo(R - 20, 9); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = INK; g.stroke(); g.fillStyle = over ? CREAM : PINK; g.fill(); g.restore();
  if (o.boost > .01) { const k = Math.ceil(o.boost / 2 * 9); for (let i = 0; i < k; i++) { g.lineWidth = 6; g.strokeStyle = i < 5 ? CYAN : i < 7 ? YEL : PINK; g.beginPath(); g.arc(cx, cy, R + 33, Math.PI * (.738 + i * .04), Math.PI * (.738 + i * .04 + .03)); g.stroke(); } }
  g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.font = `italic 400 16px ${IMP}`; inkText(g, o.boost.toFixed(1) + ' BAR', 68, 254, CYAN, 13);
  bounce(g, o.gear, cx - 2, cy + 10, 62, over ? RED : YEL, 'center', over ? '#a00030' : ORG); bounce(g, o.speed, cx + 1, cy + 66, 47, CREAM, 'center', CYAN); g.textAlign = 'center'; g.font = `italic 400 14px ${IMP}`; inkText(g, o.unit, cx, cy + 87, '#ffc4e2', 11);
  for (let i = 0; i < 11; i++) { const on = o.flash ? o.flash === 1 : o.lights * 11 > i, x = cx - 80 + i * 16; g.beginPath(); g.arc(x, 11, 6.6, 0, 7); g.fillStyle = on ? (o.flash ? CREAM : i < 5 ? GREEN : i < 8 ? YEL : RED) : '#3b2370'; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); if (on) { g.fillStyle = CREAM; g.beginPath(); g.arc(x - 2, 9, 1.8, 0, 7); g.fill(); } }
  if (o.flash === 1) { g.save(); g.translate(cx + 84, 46); g.rotate(.14); burst(g, 0, 0, 11, 40, 27); g.fillStyle = RED; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke(); g.font = `italic 400 22px ${IMP}`; g.textBaseline = 'middle'; inkText(g, 'SHIFT!', 0, 1, YEL, 17, INK); g.restore(); }
}
export function lampTag(g, x, y, label, on, col, font) { g.save(); g.translate(x + 21, y + 9); g.rotate(-.05); g.beginPath(); g.moveTo(-20, -9); g.lineTo(23, -10); g.lineTo(20, 9); g.lineTo(-23, 9); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = INK; g.stroke(); g.fillStyle = on ? col : PLUM; g.fill(); g.lineWidth = 1.4; g.strokeStyle = on ? INK : CREAM; g.stroke(); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = on ? INK : '#ffc4e2'; g.fillText(label, 0, 1); g.restore(); }

export function car(g, d, s) {
  const c = v => v > .55 ? RED : v > .18 ? YEL : GREEN, ink = w => { g.lineWidth = w; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke(); };
  for (let i = 0; i < 4; i++) { g.beginPath(); g.roundRect(i % 2 ? 57 : 18, i < 2 ? 20 : 67, 14, 22, 3); g.fillStyle = c(s[i]); g.fill(); ink(3); }
  g.beginPath(); g.moveTo(34, 10); g.quadraticCurveTo(45, 4, 56, 10); g.lineTo(60, 26); g.lineTo(60, 86); g.quadraticCurveTo(59, 97, 50, 97); g.lineTo(39, 97); g.quadraticCurveTo(30, 97, 29, 86); g.lineTo(29, 26); g.closePath(); g.fillStyle = PINK; g.fillRect; g.save(); g.translate(3, 3); g.fillStyle = PINK; g.fill(); g.restore(); g.fillStyle = c(d.body || 0) === GREEN ? CREAM : c(d.body || 0); g.fill(); ink(3.4);
  g.beginPath(); g.moveTo(34, 41); g.lineTo(56, 41); g.lineTo(53, 52); g.lineTo(37, 52); g.closePath(); g.fillStyle = CYAN; g.fill(); ink(2.2); g.beginPath(); g.moveTo(37, 80); g.lineTo(53, 80); g.lineTo(55, 88); g.lineTo(35, 88); g.closePath(); g.fill(); ink(2.2);
  g.beginPath(); g.roundRect(37, 17, 16, 17, 2); g.fillStyle = c(d.engine || 0); g.fill(); ink(2.4); g.beginPath(); g.roundRect(41, 57, 8, 18, 2); g.fillStyle = c(d.gearbox || 0); g.fill(); ink(2.4);
  for (const x of [33, 57]) { g.beginPath(); g.arc(x, 12, 3.6, 0, 7); g.fillStyle = (d.lights || 0) > .18 ? RED : YEL; g.fill(); ink(2); }
}

/** weather as stickers, 24-unit box */
export function weather(g, name, night) {
  const put = (path, col, lw = 2.2) => { g.beginPath(); path(); g.lineWidth = lw + 2.6; g.strokeStyle = INK; g.lineJoin = g.lineCap = 'round'; g.stroke(); g.fillStyle = col; g.fill(); };
  const sun = (x, y, r) => night ? put(() => { g.arc(x, y, r * 1.35, .5, 5.0); g.arc(x + r * .8, y - r * .6, r * 1.05, 4.3, 1.15, true); g.closePath(); }, YEL) : (put(() => { for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832, q = i % 2 ? r * 1.15 : r * 1.95; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); }, ORG), g.beginPath(), g.arc(x, y, r, 0, 7), g.fillStyle = YEL, g.fill(), g.lineWidth = 1.4, g.strokeStyle = INK, g.stroke());
  const cloud = (dx, dy, k, col = CREAM) => { g.save(); g.translate(dx, dy); g.scale(k, k); put(() => { g.moveTo(6, 16); g.bezierCurveTo(2, 16, 2, 10.5, 6.5, 10.5); g.bezierCurveTo(6.5, 5, 15, 4, 16, 9.5); g.bezierCurveTo(21.5, 9, 22, 16, 17.5, 16); g.closePath(); }, col); g.restore(); };
  const drop = (x, y, c = CYAN) => put(() => { g.moveTo(x, y - 3); g.quadraticCurveTo(x + 3, y + 2, x, y + 2.4); g.quadraticCurveTo(x - 3, y + 2, x, y - 3); }, c, 1), flake = (x, y, r) => { for (const [w, c] of [[4, INK], [1.7, CREAM]]) { g.lineWidth = w; g.strokeStyle = c; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + .3; g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.stroke(); } }, bar = (x0, x1, y, c) => { for (const [w, q] of [[5, INK], [2.4, c]]) { g.lineWidth = w; g.strokeStyle = q; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); } };
  if (name === 'clear') sun(12, 12, 5); else if (name === 'cloudy') { sun(9, 8, 3.8); cloud(2.5, 5, .95); } else if (name === 'overcast') { cloud(-2, -2, .85, '#b9a8e6'); cloud(3, 4, .98); } else if (name === 'rain') { cloud(0, -3, 1); drop(8, 19); drop(13, 21); drop(18, 19); }
  else if (name === 'storm') { cloud(0, -4, 1, '#b9a8e6'); put(() => { for (const [x, y] of [[14, 11], [8, 18], [12, 18], [9, 25], [18, 16], [13.5, 16], [17, 11]]) g.lineTo(x, y); g.closePath(); }, YEL, 1.6); } else if (name === 'fog') { bar(4, 20, 6, CREAM); bar(2, 17, 11, CYAN); bar(6, 22, 16, CREAM); bar(4, 18, 21, CYAN); }
  else if (name === 'snow') { cloud(0, -4, 1); flake(7, 19, 2.6); flake(17, 19, 2.6); flake(12, 22, 2.4); } else if (name === 'blizzard') { bar(12, 22, 4, CYAN); bar(2, 11, 13, CYAN); bar(13, 22, 20, CYAN); flake(7, 6, 3.6); flake(17, 12, 3); flake(8, 19, 2.8); } else { bar(3, 16, 7, ORG); bar(2, 21, 12.5, YEL); bar(5, 17, 18, ORG); }
}
