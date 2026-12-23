// Sticker sheets for the comic world. Fine badges, plates and sponsor names turn to mush once the picture is printed in flat ink,
// so the livery is painted a second time without any lettering and covered with big die-cut stickers: white rim, fat ink, two colours.
// Every sticker is drawn in millimetres, x right, y down, centred on its spot on the car.
import * as THREE from 'three';
const INK = '#0b0618', RIM = '#fffaf0', F = '"Arial Black","Impact",sans-serif';
const rnd = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const burst = (g, n, rx, ry, k, seed) => { const R = rnd(seed); g.beginPath(); for (let i = 0; i < n * 2; i++) { const q = i / n * Math.PI - Math.PI / 2, r = (i % 2 ? k : 1) * (.9 + R() * .16); g.lineTo(Math.cos(q) * rx * r, Math.sin(q) * ry * r); } g.closePath(); };
/** die-cut: hard shadow, white rim, ink line, colour */
function cut(g, path, fill, u) { g.lineJoin = 'round'; g.save(); g.translate(u * .9, u * 1.1); path(); g.lineWidth = u * 3; g.strokeStyle = g.fillStyle = INK; g.stroke(); g.fill(); g.restore(); path(); g.lineWidth = u * 3.2; g.strokeStyle = INK; g.stroke(); g.lineWidth = u * 2.1; g.strokeStyle = RIM; g.stroke(); g.fillStyle = fill; g.fill(); g.lineWidth = u * .55; g.strokeStyle = INK; g.stroke(); }
function dots(g, path, w, h, col, dir = 1) { g.save(); path(); g.clip(); g.fillStyle = col; const c = Math.max(14, h * .075); for (let j = -Math.ceil(h / c / 1.6); j * c < h * .62; j++) for (let i = -Math.ceil(w / c / 1.6); i * c < w * .62; i++) { const r = c * .52 * Math.max(0, .5 + dir * j * c / h); if (r > 1.5) { g.beginPath(); g.arc((i + (j & 1) * .5) * c, j * c, r, 0, 7); g.fill(); } } g.restore(); }
function letters(g, t, w, h, fill, edge = INK, rot = -.06) { g.save(); g.rotate(rot); g.font = `italic 900 200px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const m = g.measureText(t).width, k = Math.min(w / m, h / 150); g.scale(k * Math.min(1.25, w / m / k), k); g.lineJoin = 'round'; g.lineWidth = 46; g.strokeStyle = edge; g.save(); g.translate(10, 12); g.strokeText(t, 0, 8); g.restore(); g.strokeText(t, 0, 8); g.fillStyle = fill; g.fillText(t, 0, 8); g.restore(); }
export const ART = {
  num(g, w, h, t, a, b) { const p = () => burst(g, 13, w / 2, h / 2, .74, 7), u = h * .035; cut(g, p, a, u); dots(g, p, w, h, b); letters(g, t, w * .42, h * .56, RIM); },
  word(g, w, h, t, a, b) { const p = () => burst(g, 17, w / 2, h / 2, .80, 11), u = Math.min(w, h) * .045; cut(g, p, a, u); dots(g, p, w, h, b, -1); letters(g, t, w * .74, h * .46, RIM); },
  tag(g, w, h, t, a, b) { const s = h * .22, p = () => { g.beginPath(); g.moveTo(-w / 2 + s, -h / 2); g.lineTo(w / 2 + s * .5, -h / 2); g.lineTo(w / 2 - s, h / 2); g.lineTo(-w / 2 - s * .5, h / 2); g.closePath(); }; cut(g, p, a, h * .055); dots(g, p, w, h, b); letters(g, t, w * .84, h * .62, RIM, INK, 0); },
  plate(g, w, h, t, a) { const p = () => { g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, h * .16); }; cut(g, p, RIM, h * .06); g.fillStyle = a; g.fillRect(-w / 2 + h * .06, -h / 2 + h * .06, w * .16, h * .88); g.save(); g.translate(w * .07, 0); g.font = `900 200px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const m = g.measureText(t).width, k = Math.min(w * .74 / m, h * .78 / 150); g.scale(k, k); g.fillStyle = INK; g.fillText(t, 0, 8); g.restore(); },
  bolt(g, w, h, t, a, b) { const p = () => { g.beginPath(); for (const [x, y] of [[.12, -.5], [-.42, .06], [-.06, .06], [-.22, .5], [.42, -.10], [.08, -.10], [.34, -.5]]) g.lineTo(x * w, y * h); g.closePath(); }; cut(g, p, a, h * .04); dots(g, p, w, h, b); },
  star(g, w, h, t, a, b) { const p = () => burst(g, 5, w / 2, h / 2, .46, 3); cut(g, p, a, h * .04); dots(g, p, w, h, b); },
  smile(g, w, h, t, a) { const r = h / 2, p = () => { g.beginPath(); g.arc(0, 0, r, 0, 7); }; cut(g, p, a, h * .045); g.fillStyle = INK; for (const s of [-1, 1]) { g.save(); g.translate(s * r * .34, -r * .24); g.rotate(s * .25); g.fillRect(-r * .20, -r * .07, r * .40, r * .15); g.restore(); } g.beginPath(); g.moveTo(-r * .62, r * .10); g.quadraticCurveTo(0, r * .30, r * .62, r * .10); g.quadraticCurveTo(r * .45, r * .78, 0, r * .78); g.quadraticCurveTo(-r * .45, r * .78, -r * .62, r * .10); g.fill(); g.fillStyle = RIM; g.beginPath(); g.moveTo(-r * .5, r * .22); g.quadraticCurveTo(0, r * .38, r * .5, r * .22); g.lineTo(r * .42, r * .42); g.quadraticCurveTo(0, r * .54, -r * .42, r * .42); g.closePath(); g.fill(); },
  target(g, w, h, t, a, b) { const p = () => { g.beginPath(); g.arc(0, 0, h / 2, 0, 7); }; cut(g, p, a, h * .045); for (const [k, c] of [[.72, RIM], [.48, b], [.22, RIM]]) { g.beginPath(); g.arc(0, 0, h / 2 * k, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = h * .025; g.strokeStyle = INK; g.stroke(); } },
  eye(g, w, h, t, a, b) { const p = () => { g.beginPath(); g.moveTo(-w / 2, 0); g.quadraticCurveTo(0, -h * .92, w / 2, 0); g.quadraticCurveTo(0, h * .92, -w / 2, 0); g.closePath(); }; cut(g, p, RIM, h * .05); g.save(); p(); g.clip(); for (const [r, c] of [[.40, a], [.22, INK]]) { g.beginPath(); g.arc(0, 0, h * r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = h * .035; g.strokeStyle = INK; g.stroke(); } g.fillStyle = RIM; g.beginPath(); g.arc(-h * .11, -h * .13, h * .09, 0, 7); g.fill(); g.restore(); g.lineCap = 'round'; g.lineWidth = h * .06; g.strokeStyle = INK; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * w * .15, -h * (.44 - Math.abs(i) * .07)); g.lineTo(i * w * .20, -h * (.66 - Math.abs(i) * .08)); g.stroke(); } },
  crown(g, w, h, t, a, b) { const p = () => { g.beginPath(); for (const [x, y] of [[-.42, .42], [-.5, -.32], [-.22, .02], [0, -.5], [.22, .02], [.5, -.32], [.42, .42]]) g.lineTo(x * w, y * h); g.closePath(); }; cut(g, p, a, h * .05); dots(g, p, w, h, b); g.fillStyle = RIM; g.fillRect(-w * .36, h * .20, w * .72, h * .10); },
};
/** quiet every letter a livery painter would put on its canvas */
export function mute(g) { g.fillText = g.strokeText = () => {}; }
export function speak(g) { delete g.fillText; delete g.strokeText; }
const BACK = { right: [-1, 0, 0], down: [0, 0, -1] };

/** sheet for the three cars built on the metric atlas; at = {num, icons, …} in car metres */
export function skinAtlas(A, paint, o) {
  mute(A.g); A.text = A.label = () => {}; paint(A); speak(A.g);
  const [a, b, c] = o.col, put = (n, p, art, w, h, t, x = a, y = b, q = {}) => A.at(n, p, g => ART[art](g, w * 1000, h * 1000, t, x, y), q);
  for (const n of ['L', 'R']) { const s = n === 'L' ? 1 : -1; for (const [z, h, art, w, hh, t, x, y, rot = 0] of o.side) put(n, [0, h, z], art, w, hh, t, x ?? a, y ?? b, { rot: rot * s }); }
  for (const [x, z, art, w, h, t, p, q, back] of o.top) put('T', [x, 0, z], art, w, h, t, p ?? a, q ?? b, back ? BACK : {});
  for (const [x, h, art, w, hh, t, p, q] of o.tail) put('B', [x, h, 0], art, w, hh, t, p ?? a, q ?? b);
  for (const [x, h, art, w, hh, t, p, q] of o.nose) put('F', [x, h, 0], art, w, hh, t, p ?? a, q ?? b);
  for (const row of [0, 1]) { const g = A.g; g.save(); g.setTransform(A.k, 0, 0, A.k, 0, 0); g.beginPath(); g.rect(0, 2560 + row * 128, 1024, 128); g.clip(); g.fillStyle = row ? b : a; g.fillRect(0, 2560 + row * 128, 1024, 128); g.translate(512, 2560 + row * 128 + 66); g.fillStyle = row ? a : b; for (let i = -9; i < 10; i++) { g.beginPath(); g.moveTo(i * 60, -70); g.lineTo(i * 60 + 26, -70); g.lineTo(i * 60 - 14, 70); g.lineTo(i * 60 - 40, 70); g.closePath(); g.fill(); } letters(g, row ? 'VROOM!' : o.wing, 820, 92, RIM, INK, 0); g.restore(); }
  return A.c;
}
/** windscreen banner, crew names, nose badge: same places on the sheet as the photographic one */
export function skinDecals(o) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), [a, b] = o.col;
  g.fillStyle = a; g.fillRect(0, 0, 1024, 104); g.fillStyle = b; for (let y = 0; y < 8; y++) for (let x = 0; x < 80; x++) { const r = y * .95; g.beginPath(); g.arc(x * 13 + (y & 1) * 6.5, 8 + y * 13, r, 0, 7); g.fill(); } g.save(); g.translate(512, 54); letters(g, o.banner, 900, 78, RIM, INK, 0); g.restore();
  o.names.forEach((t, i) => { g.save(); g.translate(190, 150 + i * 74); g.beginPath(); g.rect(-190, -35, 380, 70); g.clip(); ART.tag(g, 330, 52, t, i ? b : a, i ? a : b); g.restore(); });
  g.save(); g.translate(640, 256); ART.smile(g, 200, 200, '', b); g.restore(); g.save(); g.translate(890, 268); ART.word(g, 236, 160, 'GO!', a, b); g.restore(); return c;
}
/** swaps the photographic sheets for the sticker ones; prep() paints and uploads them ahead of time so that the switch itself costs nothing */
export function popSwap(ctx, make, mats) {
  let alt = null, on = false; const own = {}; for (const k in mats) if (mats[k]) { own[k] = mats[k].map; mats[k].userData.popMap = { value: mats[k].map }; }
  const prep = () => { if (alt || !make) return; const s = make(); alt = {}; for (const k in own) if (s[k]) { const t = alt[k] = new THREE.CanvasTexture(s[k]); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = own[k].anisotropy; ctx.renderer?.initTexture(t); mats[k].userData.popMap.value = t; } };
  return { prep, set(v) { if (v === on) return; if (v) prep(); on = v; for (const k in own) if (alt?.[k]) mats[k].map = v ? alt[k] : own[k]; }, dispose() { if (alt) for (const k in alt) alt[k].dispose(); alt = null; } };
}
