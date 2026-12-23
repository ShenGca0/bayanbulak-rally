// Canvas helpers shared by HUD and menus: palette, plates, co-driver glyphs, weather icons.
import * as pop from './popui.js';
export const C = {
  accent: '#ffb21a', accentDim: 'rgba(255,178,26,.35)', ink: '#0a0d12', paper: '#f7f4ee', mute: '#a3acb8',
  plate: 'rgba(9,12,17,.66)', plateSolid: 'rgba(9,12,17,.86)', line: 'rgba(255,255,255,.14)',
  good: '#47e08a', bad: '#ff5a4d', ghost: '#8fe3ff'
};
const PHOTO = { ...C }, PRINT = { accent: '#ffe500', accentDim: 'rgba(255,229,0,.4)', ink: '#0b0618', paper: '#fffaf0', mute: '#ffc4e2', plate: 'rgba(23,9,58,.96)', plateSolid: '#17093a', line: 'rgba(255,250,240,.4)', good: '#3dffa2', bad: '#ff3b5c', ghost: '#5ff0ff', edge: '#fffaf0', pop: true };
/** swaps the palette of every canvas on the display; true when something changed */
export function popSkin(on) { if (!!C.pop === !!on) return false; for (const k in C) delete C[k]; Object.assign(C, on ? PRINT : PHOTO); return true; }
export const NUMF = '"Bahnschrift","DIN Alternate","Segoe UI","Microsoft YaHei",sans-serif';
export const CNF = '"Microsoft YaHei","PingFang SC","Noto Sans CJK SC","Segoe UI",sans-serif';
export const num = (px, w = 700) => C.pop ? `italic 400 ${px * 1.12}px ${pop.IMP}` : `${w} ${px}px ${NUMF}`;
/** large slanted figures */
export const numI = px => C.pop ? `italic 400 ${px * 1.08}px ${pop.IMP}` : `italic 700 ${px}px "Bahnschrift","Segoe UI",sans-serif`;
export const cn = (px, w = 700) => C.pop ? `italic 900 ${px}px ${CNF}` : `${w} ${px}px ${CNF}`;

export const WEATHER_NAMES = { clear: '晴朗', cloudy: '多云', overcast: '阴天', rain: '小雨', storm: '雷暴', fog: '大雾', snow: '降雪', blizzard: '暴风雪', dust: '沙尘' };
export const SURF_NAMES = ['沥青', '砂石', '路肩', '草地', '岩石', '积雪', '水泥'];

/** colour of a corner by severity */
export const gradeColor = g => C.pop ? ['#ff2f4e', '#ff2f4e', '#ff6a1f', '#ffb000', '#ffe500', '#8dff3c', '#2fe6c8'][g] ?? '#2fe6c8' : g === 0 || g === 1 ? '#ff4d3d' : g === 2 ? '#ff7a2e' : g === 3 ? '#ffb21a' : g === 4 ? '#f2e04a' : g === 5 ? '#9fe05a' : '#5fe0a0';

/** slanted plate: the house shape of the interface */
export function plate(g, x, y, w, h, fill = C.plate, slant = 10) {
  g.beginPath();
  g.moveTo(x + slant, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w - slant, y + h);
  g.lineTo(x, y + h);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (C.pop && w > 60) { g.save(); g.clip(); g.lineWidth = 7; g.strokeStyle = C.edge; g.stroke(); g.fillStyle = 'rgba(255,47,142,.42)'; for (let i = 0; i * 7 < w; i++) for (let j = 0; j * 7 < h; j++) { const r = Math.max(0, (i * 7 / w + j * 7 / h) - 1.05) * 3.4; if (r > .3) { g.beginPath(); g.arc(x + i * 7 + (j % 2) * 3.5, y + j * 7, r, 0, 7); g.fill(); } } g.restore(); }
}

/** text with a one-pixel drop so it survives snow and glare */
export function text(g, str, x, y, color = C.paper, shadow = 'rgba(0,0,0,.65)') {
  if (C.pop) { const m = /([\d.]+)px/.exec(g.font); pop.inkText(g, str, x, y, color, m ? +m[1] : 14); return; }
  g.fillStyle = shadow;
  g.fillText(str, x + 1.2, y + 1.6);
  g.fillStyle = color;
  g.fillText(str, x, y);
}

const SWEEP = [178, 140, 108, 86, 66, 46, 28]; // drawn turn angle: hairpin, 1..6
const RAD = [.55, .5, .62, .8, 1.02, 1.35, 1.9];

/** Turn arrow for a corner. dir +1 = left. Drawn inside a size×size box at (x,y). */
export function turnGlyph(g, x, y, size, dir, grade, color = gradeColor(grade), width = size * .13) {
  const sweep = SWEEP[grade] * Math.PI / 180, r = RAD[grade];
  const pts = [[0, 0], [0, .9]];
  const cx = -dir * r, cy = .9;
  const n = 18;
  for (let i = 1; i <= n; i++) {
    const a = sweep * i / n;
    pts.push([cx + dir * r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  const last = pts[pts.length - 1], tx = -dir * Math.sin(sweep), ty = Math.cos(sweep);
  const tail = grade === 0 ? .75 : .45;
  const tip = [last[0] + tx * tail, last[1] + ty * tail];
  pts.push(tip);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  const head = .42;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  x0 -= head * .6; x1 += head * .6; y0 -= head * .25; y1 += head * .6;
  const s = size / Math.max(x1 - x0, y1 - y0), ox = x + size / 2 - (x0 + x1) / 2 * s, oy = y + size / 2 + (y0 + y1) / 2 * s;
  const P = p => [ox + p[0] * s, oy - p[1] * s];
  g.lineCap = 'round'; g.lineJoin = 'round';
  const stroke = (col, w) => {
    g.strokeStyle = col; g.lineWidth = w;
    g.beginPath();
    pts.forEach((p, i) => { const q = P(p); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); });
    g.stroke();
    const t = P([tip[0] + tx * .12, tip[1] + ty * .12]);
    const l = P([tip[0] - tx * head * .55 - ty * head * .55, tip[1] - ty * head * .55 + tx * head * .55]);
    const rr = P([tip[0] - tx * head * .55 + ty * head * .55, tip[1] - ty * head * .55 - tx * head * .55]);
    g.beginPath(); g.moveTo(l[0], l[1]); g.lineTo(t[0], t[1]); g.lineTo(rr[0], rr[1]); g.stroke();
  };
  if (C.pop) { const w = width * 1.35; g.save(); g.translate(size * .045, size * .055); stroke('#ff2f8e', w + size * .11); g.restore(); stroke(C.ink, w + size * .11); stroke(color, w); g.setLineDash([.1, w * .62]); stroke('rgba(255,255,255,.75)', w * .30); g.setLineDash([]); return; }
  stroke('rgba(0,0,0,.6)', width + size * .06);
  stroke(color, width);
}

/** Pictogram for non-corner calls */
export function eventGlyph(g, x, y, size, kind, color = C.paper, fat = 0) {
  if (C.pop && !fat) { eventGlyph(g, x + size * .05, y + size * .06, size, kind, '#ff2f8e', 6.4); eventGlyph(g, x, y, size, kind, C.ink, 6.4); fat = 2.8; }
  const u = size / 24;
  g.save();
  g.translate(x, y);
  g.scale(u, u);
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = fat || 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  if (kind === 'tunnel' || kind === 'tunnelOut') {
    g.moveTo(3, 21); g.lineTo(3, 12); g.arc(12, 12, 9, Math.PI, 0); g.lineTo(21, 21);
    g.moveTo(8, 21); g.lineTo(8, 13); g.arc(12, 13, 4, Math.PI, 0); g.lineTo(16, 21);
    g.stroke();
    if (kind === 'tunnelOut') { g.beginPath(); g.moveTo(12, 21); g.lineTo(12, 16); g.stroke(); }
  } else if (kind === 'gravel') {
    for (const [px, py, r] of [[5, 17, 2.6], [12, 19, 2], [18, 16, 3], [9, 11, 2], [15, 9, 1.6], [6, 6, 1.4], [19, 7, 1.8]]) { g.moveTo(px + r, py); g.arc(px, py, r, 0, 7); }
    g.fill(); if (fat > 5) g.stroke();
  } else if (kind === 'asphalt') {
    g.moveTo(6, 22); g.lineTo(9, 3); g.moveTo(18, 22); g.lineTo(15, 3); g.stroke();
    g.beginPath(); g.setLineDash([4, 3]); g.moveTo(12, 22); g.lineTo(12, 3); g.stroke(); g.setLineDash([]);
  } else if (kind === 'crest') {
    g.moveTo(2, 18); g.bezierCurveTo(8, 18, 8, 7, 12, 7); g.bezierCurveTo(16, 7, 16, 18, 22, 18); g.stroke();
    g.beginPath(); g.moveTo(12, 2); g.lineTo(12, 3); g.stroke();
  } else { // finish: chequered flag
    g.moveTo(4, 22); g.lineTo(4, 3); g.stroke();
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) g.fillRect(5 + i * 4, 3 + j * 4, 4, 4);
    g.lineWidth = 1; g.strokeRect(5, 3, 16, 12);
  }
  g.restore();
}

/** Line-art weather icon in a size×size box. night swaps the sun for a moon. */
export function weatherIcon(g, x, y, size, name, color = C.paper, night = false) {
  const u = size / 24;
  g.save();
  g.translate(x, y);
  g.scale(u, u);
  if (C.pop) { pop.weather(g, name, night); g.restore(); return; }
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 1.8; g.lineCap = 'round'; g.lineJoin = 'round';
  const sun = (cx, cy, r) => {
    if (night) { g.beginPath(); g.arc(cx, cy, r * 1.25, .35, 5.0); g.arc(cx + r * .75, cy - r * .55, r * 1.0, 4.45, 1.0, true); g.closePath(); g.stroke(); return; }
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.moveTo(cx + Math.cos(a) * (r + 2), cy + Math.sin(a) * (r + 2)); g.lineTo(cx + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4)); }
    g.stroke();
  };
  const cloud = (dx, dy, s = 1) => {
    g.save(); g.translate(dx, dy); g.scale(s, s);
    g.beginPath();
    g.moveTo(6, 16); g.bezierCurveTo(2, 16, 2, 10.5, 6.5, 10.5); g.bezierCurveTo(6.5, 5, 15, 4, 16, 9.5); g.bezierCurveTo(21.5, 9, 22, 16, 17.5, 16); g.closePath();
    g.stroke(); g.restore();
  };
  const flake = (cx, cy, r) => { g.beginPath(); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; g.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.stroke(); };
  switch (name) {
    case 'clear': sun(12, 12, 4.6); break;
    case 'cloudy': sun(9, 8, 3.2); cloud(2.5, 4, .92); break;
    case 'overcast': cloud(-2, -2, .8); cloud(3, 4, .95); break;
    case 'rain': cloud(0, -2); g.beginPath(); for (const px of [8, 12.5, 17]) { g.moveTo(px, 17); g.lineTo(px - 1.6, 21.5); } g.stroke(); break;
    case 'storm': cloud(0, -3); g.beginPath(); g.moveTo(13, 14); g.lineTo(9.5, 19); g.lineTo(13, 19); g.lineTo(11, 23.5); g.stroke(); g.beginPath(); g.moveTo(17, 15); g.lineTo(15.6, 18.5); g.moveTo(7, 15); g.lineTo(5.6, 18.5); g.stroke(); break;
    case 'fog': g.beginPath(); for (const [a, b, py] of [[4, 20, 6], [2, 17, 10.5], [6, 22, 15], [4, 18, 19.5]]) { g.moveTo(a, py); g.lineTo(b, py); } g.stroke(); break;
    case 'snow': cloud(0, -3); flake(8, 18.5, 2); flake(16, 18.5, 2); flake(12, 21.5, 2); break;
    case 'blizzard': flake(7, 7, 3.4); flake(17, 11, 2.6); flake(9, 17, 2.4); g.beginPath(); g.moveTo(11, 4); g.lineTo(21, 4); g.moveTo(13, 19); g.lineTo(22, 19); g.moveTo(2, 12.5); g.lineTo(12, 12.5); g.stroke(); break;
    case 'dust': g.beginPath(); g.moveTo(3, 8); g.lineTo(14, 8); g.arc(14, 5.5, 2.5, Math.PI / 2, -Math.PI * .8, true); g.moveTo(3, 12.5); g.lineTo(18, 12.5); g.arc(18, 15, 2.5, -Math.PI / 2, Math.PI * .8); g.moveTo(3, 17); g.lineTo(10, 17); g.stroke(); g.beginPath(); for (const [px, py] of [[5, 20.5], [11, 21.5], [20, 8], [21, 21]]) { g.moveTo(px + 1, py); g.arc(px, py, 1, 0, 7); } g.fill(); break;
  }
  g.restore();
}
