// Volkswagen Polo R WRC (2015). Design frame: x left, y above ground, z forward from mid-wheelbase.
import * as THREE from 'three';
import * as K from './kit.js';
import { ART, mute, speak } from './popskin.js';
const {V3, M4, curve, clamp, lerp, ss, range, sdPoly, smin} = K;

const ZN = 2.045, ZT = -1.89, AF = 1.24, AR = -1.24, WY = .325;
const planF = x => .205 * Math.pow(Math.min(1, Math.abs(x) / .87), 3.4), planR = x => .12 * Math.pow(Math.min(1, Math.abs(x) / .85), 3.6);
const profF = curve([[.1, -.015], [.2, -.022], [.3, -.006], [.46, 0], [.56, .016], [.63, .032], [.72, .078], [.85, .11]]);
const profR = curve([[.2, .06], [.32, .012], [.42, 0], [.56, 0], [.68, .028], [.94, .062], [1.2, .065]]);
function deform(p) {
  const wf = ss(1.42, ZN, p.z), wr = ss(-1.42, ZT, p.z);
  if (wf > 0) p.z -= (planF(p.x) + profF(p.y)) * wf;
  if (wr > 0) p.z += (planR(p.x) + profR(p.y)) * wr;
}

function makeHull() {
  const yF = [[ZT, .3], [-1.62, .215], [-1, .17], [1.5, .17], [ZN, .18]];
  return new K.Hull({
    z0: ZT, z1: ZN, deform,
    x: [0, [[ZT, .64], [-1.3, .74], [1.3, .77], [ZN, .76]], [[ZT, .74], [-1.55, .795], [-.9, .815], [.9, .815], [1.6, .835], [ZN, .825]],
      [[ZT, .765], [-1.6, .825], [-1.24, .842], [-.55, .822], [.45, .822], [1.24, .838], [1.68, .852], [ZN, .845]],
      [[ZT, .74], [-1.55, .80], [-1, .815], [0, .805], [.8, .812], [1.3, .815], [1.75, .815], [ZN, .80]],
      [[ZT, .62], [-1.65, .70], [-1.3, .752], [-.6, .775], [.6, .775], [1.02, .765], [1.5, .75], [ZN, .72]],
      [[ZT, .57], [-1.75, .60], [-1.5, .577], [-1.05, .60], [-.35, .615], [.27, .598], [1.02, .70], [1.35, .668], [1.8, .625], [ZN, .59]],
      [[ZT, .40], [-1.45, .42], [-.35, .452], [.27, .432], [1.02, .47], [1.5, .43], [ZN, .37]], 0],
    y: [yF, yF, [[ZT, .36], [-1.5, .31], [-1, .285], [1, .285], [ZN, .29]], [[ZT, .58], [-1, .55], [1, .53], [ZN, .47]],
      [[ZT, .85], [-1.35, .838], [-.5, .797], [.5, .775], [1.1, .765], [1.6, .728], [ZN, .60]],
      [[ZT, .91], [-1.755, .975], [-1.45, 1.012], [-1.05, .986], [-.4, .95], [.5, .926], [1.02, .915], [1.35, .877], [1.75, .80], [ZN, .684]],
      [[ZT, .93], [-1.755, .99, 1], [-1.50, 1.215, 1], [-1.05, 1.252], [-.35, 1.278], [.27, 1.253, 1], [1.02, .93, 1], [1.35, .892], [1.75, .812], [ZN, .695]],
      [[ZT, .94], [-1.755, 1.0, 1], [-1.50, 1.262, 1], [-1.0, 1.316], [-.35, 1.334], [.27, 1.30, 1], [1.02, .943, 1], [1.35, .913], [1.75, .835], [ZN, .707]],
      [[ZT, .945], [-1.755, 1.008, 1], [-1.50, 1.285, 1], [-1.0, 1.345], [-.4, 1.356], [0, 1.35], [.27, 1.322, 1], [.65, 1.15], [1.02, .945, 1], [1.35, .926], [1.75, .848], [ZN, .713]]],
    bulge: [0, .5, .09, .13, .5, .06, .28, .06],
    fillet: {1: .035, 2: .022, 4: .018, 5: .011, 6: .034},
  });
}

// ---------------- features (design coords of the deformed surface)
const unF = p => Math.abs(p.x) + Math.max(0, ZN - p.z) * .55, unR = p => Math.abs(p.x) + Math.max(0, p.z - ZT) * .5;
const lampPoly = [[.372, .598], [.366, .652], [.54, .690], [.73, .722], [.93, .752], [.975, .733], [.88, .662], [.73, .607], [.52, .590]];
const sdLamp = sdPoly(lampPoly);
const lampF = p => p.z > 1.45 ? sdLamp(unF(p), p.y) : -1;
const sdTail = sdPoly([[.585, .828], [.612, .962], [.76, .985], [.90, .968], [.902, .888], [.815, .818], [.69, .805]]);
const tailF = p => p.z < -1.45 ? sdTail(unR(p), p.y) : -1;
const sdIntake = sdPoly([[-.505, .245], [.505, .245], [.452, .478], [-.452, .478]]);
const sdSide = sdPoly([[.575, .252], [.77, .27], [.752, .435], [.60, .43]]);
const grilleSd = K.sdRect(-.362, .362, .598, .670, .012), slotSd = K.sdRect(-.34, .34, .518, .548, .012);
const frontHoles = p => p.z < 1.4 ? -1 : Math.max(sdIntake(p.x, p.y), sdSide(Math.abs(p.x), p.y), grilleSd(p.x, p.y), slotSd(p.x, p.y));
const arch = p => Math.abs(p.x) < .45 || p.y > .9 ? 1 : Math.min(Math.hypot(p.z - AF, p.y - WY), Math.hypot(p.z - AR, p.y - WY)) - .405;
const bumperTopF = p => .575 - p.y;
const bfF = p => Math.min(p.z - 1.55, bumperTopF(p));
const brF = p => Math.min(-1.52 - p.z, .575 - p.y);
const hoodVent = p => { if (p.z > 1.5 || p.z < 1.05 || p.y < .8) return -1; return sdPoly([[1.08, .40], [1.40, .43], [1.43, .56], [1.10, .575]])(p.z, Math.abs(p.x)); };

function glassField(hull) {
  return (p, z, s) => {
    let f = -1;
    if (s > 4.9 && s < 6.05) {
      const d5 = K.along(hull, z, s, 5) - .02, d6 = -K.along(hull, z, s, 6) - .034;
      const zB = -.335 - (p.y - .95) * .07;
      const fw = smin(smin(d5, d6, .03), smin(z - zB, .80 - z, .03), .045);
      const zC = -1.16 + (p.y - 1.0) * .78;
      const rq = smin(smin(d5, d6, .03), smin(-.445 - (p.y - .95) * .06 - z, z - zC, .05), .05);
      f = Math.max(f, fw, rq);
    }
    if (s > 5.95) {
      const d6 = K.along(hull, z, s, 6);
      if (z > .3 && z < 1.02) f = Math.max(f, smin(smin(z - .402, .99 - z, .05), d6 - .04, .06));
      if (z < -1.45 && z > -1.78) f = Math.max(f, smin(smin(z + 1.735, -1.522 - z, .05), d6 - .065, .07));
    }
    return f;
  };
}

// ---------------- livery
const NAVY = '#121f4e', BLUE = '#1c55b9', SKY = '#35a3e4', WHITE = '#edeff2', SILVER = '#b9c0ca', GOLD = '#f2bd00', RED = '#d51f2c', BLACK = '#090a0f';
function swan(g, color, line) {
  // leaping swan emblem, about .62 x .44 m, centred on the origin (y up)
  const path = () => {
    g.beginPath();
    g.moveTo(.31, .05); g.lineTo(.255, .085); g.bezierCurveTo(.24, .15, .15, .16, .135, .09); g.bezierCurveTo(.125, .03, .17, .0, .12, -.03);
    g.bezierCurveTo(.08, .0, .05, .02, .02, .03); g.bezierCurveTo(-.01, .14, -.09, .22, -.27, .24); g.lineTo(-.2, .185); g.lineTo(-.3, .17); g.lineTo(-.21, .13);
    g.lineTo(-.31, .095); g.lineTo(-.19, .075); g.lineTo(-.27, .03); g.lineTo(-.11, .025); g.bezierCurveTo(-.16, -.02, -.22, -.03, -.31, -.02); g.lineTo(-.23, -.07); g.lineTo(-.3, -.12);
    g.bezierCurveTo(-.17, -.1, -.1, -.14, .0, -.14); g.bezierCurveTo(.12, -.14, .2, -.08, .19, .02); g.bezierCurveTo(.185, .06, .16, .09, .19, .1); g.bezierCurveTo(.21, .11, .23, .09, .24, .055); g.closePath();
  };
  path(); g.lineJoin = 'round'; g.strokeStyle = line; g.lineWidth = .028; g.stroke(); g.fillStyle = color; g.fill();
  g.beginPath(); g.moveTo(.255, .085); g.lineTo(.345, .045); g.lineTo(.268, .05); g.closePath(); g.fillStyle = GOLD; g.fill();
  g.beginPath(); g.moveTo(-.12, -.165); g.bezierCurveTo(.0, -.2, .15, -.18, .24, -.12); g.strokeStyle = line; g.lineWidth = .018; g.stroke();
}
function vwLogo(view, z, y, r, ring = WHITE, bg = NAVY) {
  view.disc(z, y, r, ring).disc(z, y, r * .86, bg).disc(z, y, r * .77, null, ring, r * .045);
  view.local(z, y, g => {
    g.strokeStyle = ring; g.lineWidth = r * .14; g.lineJoin = 'miter'; g.miterLimit = 6;
    g.beginPath(); g.moveTo(-r * .3, r * .74); g.lineTo(0, r * .12); g.lineTo(r * .3, r * .74); g.stroke();
    g.beginPath(); g.moveTo(-r * .71, r * .34); g.lineTo(-r * .3, -r * .7); g.lineTo(0, -r * .1); g.lineTo(r * .3, -r * .7); g.lineTo(r * .71, r * .34); g.stroke();
  });
}
function popLivery() {
  const L = paintLivery(true), S = (view, a, b, art, w, h, t, x = '#ffe500', y = '#ff2f8e', rot = 0) => view.local(a, b, g => { g.scale(.001, -.001); ART[art](g, w * 1000, h * 1000, t, x, y); }, {rot}); speak(L.g);
  L.sides((v, s) => {
    S(v, .17, .56, 'num', .72, .56, '1', '#ff2f8e', '#ffe500'); S(v, -.62, .66, 'smile', .40, .40, '', '#ffe500'); S(v, 1.18, .86, 'word', .54, .21, 'ZOOM!', '#ff2f8e', '#ffe500'); S(v, -1.30, .88, 'word', .56, .26, 'SPLASH!', '#ffe500', '#ff2f8e'); S(v, -1.80, .56, 'bolt', .22, .32, '', '#ff7a1a', '#ffe500');
  });
  const T = L.T, f = -Math.PI / 2; S(T, 1.45, 0, 'word', 1.06, .66, 'POP!', '#ff2f8e', '#ffe500', f); S(T, 1.86, 0, 'eye', .40, .20, '', '#19c3ff', 0, f); S(T, .325, 0, 'tag', .90, .125, 'POLO POWER!', '#ff2f8e', '#ffe500', f); S(T, -.32, 0, 'num', .88, .76, '1', '#ff7a1a', '#ffe500', Math.PI / 2);
  S(L.F, .63, .535, 'tag', .32, .10, 'BAM!', '#ff2f8e', '#ffe500'); S(L.F, -.63, .535, 'tag', .32, .10, 'BAM!', '#ff2f8e', '#ffe500'); for (const s of [1, -1]) S(L.F, s * .245, .575, 'star', .11, .11, '', '#ffe500', '#ff2f8e');
  S(L.B, 0, .80, 'word', .70, .30, 'POLO!', '#ff2f8e', '#ffe500'); S(L.B, .56, .46, 'smile', .20, .20, '', '#ffe500'); S(L.B, -.56, .46, 'target', .20, .20, '', '#ff2f8e', '#19c3ff'); S(L.B, 0, .615, 'tag', .46, .06, 'TOO SLOW!', '#17093a', '#ff2f8e');
  return L.canvas;
}
function popDecals() {
  const c = K.canvas(1024, 512), g = c.getContext('2d'), at = (x, y, fn) => { g.save(); g.translate(x, y); fn(); g.restore(); };
  at(230, 48, () => ART.tag(g, 380, 58, 'LIN Y.', '#ff2f8e', '#ffe500')); at(230, 128, () => ART.tag(g, 380, 58, 'ZHOU L.', '#ff7a1a', '#ffe500')); at(768, 64, () => ART.plate(g, 470, 96, 'POP-01', '#ff2f8e')); at(512, 256, () => ART.tag(g, 900, 92, 'FASTER! FASTER!', '#ff2f8e', '#ffe500')); at(256, 384, () => ART.tag(g, 430, 88, 'WOO-HOO!', '#ff7a1a', '#ffe500'));
  return c;
}
function paintLivery(plain) {
  const L = new K.Livery({z0: -2.2, z1: 2.25, yTop: 1.45, xMax: .98}); if (plain) mute(L.g);
  L.g.fillStyle = NAVY; L.g.fillRect(0, 0, L.W, L.H);
  L.sides((v, side) => {
    v.fill(NAVY);
    // silver / white rear with sharp shards sweeping back
    v.poly([[-2.2, 0], [-1.6, 0], [-1.6, .5], [-2.2, .5]], WHITE);
    v.poly([[-2.2, 0], [-1.02, 0], [-.86, .3], [-1.2, .5], [-.96, .56], [-1.38, .74], [-1.14, .80], [-1.56, .98], [-1.36, 1.02], [-1.9, 1.2], [-2.2, 1.2]], WHITE);
    v.poly([[-.56, .17], [-.88, .17], [-1.56, .60], [-1.04, .46]], SILVER);
    v.poly([[-.36, .52], [-.62, .50], [-1.42, .92], [-1.08, .86]], SKY);
    v.poly([[-.52, .70], [-.70, .69], [-1.36, 1.06], [-1.12, 1.03]], WHITE);
    v.poly([[-.88, .29], [-1.02, .29], [-1.50, .53], [-1.30, .50]], BLUE);
    v.poly([[-1.30, .62], [-1.46, .60], [-2.02, .88], [-1.82, .88]], BLUE);
    v.poly([[-1.50, .46], [-1.62, .45], [-2.1, .66], [-1.95, .66]], SKY);
    v.poly([[-1.46, .86], [-1.6, .85], [-2.1, 1.08], [-1.9, 1.08]], NAVY);
    v.poly([[-.20, .97], [-.36, .96], [-.98, 1.40], [-.74, 1.40]], SKY);
    v.poly([[-.60, 1.05], [-.70, 1.05], [-1.22, 1.42], [-1.06, 1.42]], WHITE);
    v.poly([[-1.12, 1.01], [-1.22, 1.01], [-1.66, 1.36], [-1.52, 1.36]], WHITE);
    // gold blade behind the front wheel with blue keyline
    v.poly([[.92, .17], [.99, .55], [.86, .97], [.60, .99], [.70, .60], [.48, .17]], GOLD);
    v.poly([[.48, .17], [.70, .60], [.60, .99], [.53, .99], [.62, .60], [.38, .17]], SKY);
    v.poly([[.38, .17], [.62, .60], [.53, .99], [.50, .99], [.58, .60], [.34, .17]], WHITE);
    // front fender accents
    v.poly([[1.95, .80], [1.56, .84], [.90, .93], [.90, .975], [1.60, .885], [1.96, .83]], WHITE);
    v.poly([[1.9, .755], [1.40, .80], [1.02, .86], [1.02, .89], [1.45, .84], [1.92, .79]], SKY);
    // flare and sill accents
    v.poly([[1.75, .17], [.6, .17], [.6, .235], [1.75, .235]], BLACK);
    v.poly([[.6, .17], [-1.0, .17], [-1.0, .245], [.6, .245]], '#1a2760');
    // swan emblem on the door
    v.local(.20, .57, g => swan(g, RED, WHITE), {sx: side, rot: 0});
    v.text('天鹅湖 SWAN LAKE', .17, .342, .042, WHITE, {font: K.CN, w: .56});
    // maker roundel
    vwLogo(v, -.62, .66, .19);
    // number board
    v.poly([[.585, .80], [.03, .815], [.03, .932], [.585, .917]], BLACK, WHITE, .006);
    v.text('1', .49, .866, .082, WHITE);
    v.text('巴音布鲁克', .24, .892, .03, WHITE, {font: K.CN, w: .3});
    v.text('WRC RALLY', .24, .843, .036, GOLD, {w: .3, italic: true});
    // sponsors (invented)
    v.text('YULDUZ 雅尔都斯', 1.30, .878, .034, WHITE, {font: K.CN, italic: true, w: .46});
    v.text('天山轮胎 TIANSHAN', -.12, .252, .036, WHITE, {font: K.CN, w: .6, stroke: NAVY});
    v.text('KAIDU OIL', -1.27, .875, .045, NAVY, {italic: true, box: WHITE, pad: .012});
    v.text('R', -1.68, .47, .13, NAVY, {italic: true});
    v.text('www.bayanbulak-rally.cn', .66, 1.11, .016, WHITE, {rot: side > 0 ? -.44 : .44, w: .45});
    // B pillar and window surrounds painted black
    v.poly([[-.315, .94], [-.445, .94], [-.47, 1.30], [-.34, 1.30]], BLACK);
  });
  const T = L.T;
  T.fill(NAVY);
  // hood: white speed stripes along both edges
  for (const s of [1, -1]) {
    T.poly([[2.1, s * .60], [1.70, s * .66], [1.0, s * .78], [1.0, s * .70], [1.72, s * .53], [2.1, s * .47]], WHITE);
    T.poly([[2.1, s * .47], [1.72, s * .53], [1.0, s * .70], [1.0, s * .66], [1.72, s * .47], [2.1, s * .40]], SKY);
    T.poly([[1.0, s * .64], [.30, s * .62], [.30, s * .56], [1.0, s * .60]], '#1a2a6a');
    // roof edges
    T.poly([[.25, s * .70], [-.75, s * .70], [-1.3, s * .42], [-.55, s * .52], [.1, s * .60]], WHITE);
    T.poly([[-.10, s * .56], [-.62, s * .50], [-1.35, s * .24], [-.98, s * .44]], SKY);
  }
  T.poly([[-.55, .40], [-1.55, .10], [-1.55, -.10], [-.55, -.40], [-.85, -.12], [-.85, .12]], WHITE);
  T.poly([[-.95, .30], [-1.6, .05], [-1.6, -.05], [-.95, -.30], [-1.2, 0]], BLUE);
  T.poly([[-1.74, .8], [-2.2, .8], [-2.2, -.8], [-1.74, -.8]], WHITE);
  // hood emblem: sun over two peaks (reads from the front)
  const face = (str, z, x, h, c, o = {}) => T.text(str, z, x, h, c, {...o, rot: -Math.PI / 2});
  T.disc(1.50, 0, .235, GOLD);
  T.local(1.50, 0, g => swan(g, RED, WHITE), {rot: -Math.PI / 2});
  face('YULDUZ', 1.82, 0, .115, WHITE, {stroke: RED, w: .82, italic: true});
  face('雅尔都斯拉力队', 1.93, 0, .045, WHITE, {font: K.CN, w: .6});
  face('POLO R WRC', 1.17, 0, .05, WHITE, {italic: true, w: .5});
  // windscreen sunstrip
  T.poly([[.245, .485], [.402, .53], [.402, -.53], [.245, -.485]], BLACK);
  face('Volkswagen', .352, 0, .056, WHITE, {w: .72});
  face('FIA WORLD RALLY CHAMPIONSHIP', .297, 0, .014, WHITE, {w: .66});
  // roof
  T.poly([[.0, .24], [-.42, .24], [-.42, -.24], [.0, -.24]], WHITE);
  T.text('1', -.14, 0, .2, BLACK, {rot: -Math.PI / 2});
  face('巴音布鲁克 RALLY', -.33, 0, .04, NAVY, {font: K.CN, w: .42});
  face('天山拉力', -.82, 0, .07, NAVY, {font: K.CN});
  T.text('BAYANBULAK', -.25, .41, .04, WHITE, {italic: true, w: .5});
  T.text('BAYANBULAK', -.25, -.41, .04, WHITE, {italic: true, w: .5, rot: Math.PI});
  const F = L.F;
  F.fill(NAVY);
  for (const s of [1, -1]) {
    F.poly([[s * .84, .44], [s * .52, .465], [s * .50, .50], [s * .86, .475]], WHITE);
    F.poly([[s * .98, .2], [s * .80, .2], [s * .76, .245], [s * .98, .27]], WHITE);
    F.poly([[s * .86, .72], [s * .98, .8], [s * .98, .55], [s * .84, .6]], WHITE);
    F.text('天山轮胎', s * .245, .575, .022, NAVY, {font: K.CN, box: WHITE, pad: .004});
  }
  F.text('KAIDU OIL', .63, .535, .036, WHITE, {italic: true});
  F.text('KAIDU OIL', -.63, .535, .036, WHITE, {italic: true});
  const B = L.B;
  B.fill(NAVY);
  B.poly([[-.98, .36], [.98, .36], [.98, 1.2], [-.98, 1.2]], WHITE);
  B.poly([[-.55, .576], [.55, .576], [.55, .582], [-.55, .582]], NAVY);
  for (const s of [1, -1]) {
    B.poly([[s * .98, .86], [s * .66, .66], [s * .5, .66], [s * .98, 1.0]], BLUE);
    B.poly([[s * .98, .70], [s * .78, .58], [s * .64, .58], [s * .98, .80]], SKY);
    B.local(s * .55, .485, g => { g.scale(.3, .3); swan(g, RED, WHITE); }, {sx: s});
    B.text('天鹅湖', s * .55, .412, .032, NAVY, {font: K.CN});
  }
  B.text('POLO', 0, .735, .09, BLACK, {w: .46, spacing: .01});
  vwLogo(B, 0, .862, .062, '#2a3550', WHITE);
  B.text('POLO R WRC', 0, .63, .028, NAVY, {italic: true});
  return L;
}
function decalSheet() {
  const c = K.canvas(1024, 512), g = c.getContext('2d');
  const flag = (x, y) => { g.fillStyle = '#d8231b'; g.fillRect(x, y, 46, 31); g.fillStyle = '#ffde00'; g.font = '22px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText('★', x + 3, y + 1); g.font = '9px sans-serif'; g.fillText('★', x + 24, y + 3); g.fillText('★', x + 28, y + 13); };
  // crew names (0,0,512,192)
  flag(16, 30); flag(16, 110);
  g.fillStyle = '#f4f5f7'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `700 58px ${K.CN}`; g.fillText('林 野  LIN Y.', 76, 48); g.fillText('周 岚  ZHOU L.', 76, 128);
  // blue number plate (512,0,512,128)
  g.fillStyle = '#1450b4'; g.beginPath(); g.roundRect(516, 4, 504, 120, 14); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.roundRect(524, 12, 488, 104, 10); g.stroke();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `700 76px ${K.CN}`; g.fillText('新M·WRC15', 768, 68);
  // wing lettering (0,192,1024,128)
  g.fillStyle = '#eef0f4'; g.font = `italic 900 70px ${K.FONT}`; g.fillText('BAYANBULAK RALLY  巴音布鲁克', 512, 258, 1000);
  // antlers: tailgate script (0,320,512,128)
  g.font = `900 64px ${K.FONT}`; g.fillText('天山拉力 TIANSHAN', 256, 384, 500);
  return c;
}
const DC = (x, y, w, h) => (u, v) => [(x + u * w) / 1024, 1 - (y + (1 - v) * h) / 512];
/** quad in design space with decal-sheet uv; corners bl, br, tr, tl */
function quad(mesh, c, rect) {
  const n = V3().subVectors(c[1], c[0]).cross(V3().subVectors(c[3], c[0])).normalize(), uv = [rect(0, 0), rect(1, 0), rect(1, 1), rect(0, 1)];
  const P = [], N = []; for (const p of c) { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); }
  mesh.add({P, N, I: [0, 1, 2, 0, 2, 3]}, {uv: (x, y, z, a, b, d, i) => uv[i]});
}

// ---------------- build
export function build(ctx, spec) {
  const hull = makeHull(), L = paintLivery();
  const paint = {body: new K.Mesh3('tex'), bf: new K.Mesh3('tex'), br: new K.Mesh3('tex')};
  const ext = {body: new K.Mesh3(), bf: new K.Mesh3(), br: new K.Mesh3()};
  const grille = {body: new K.Mesh3('tex'), bf: new K.Mesh3('tex'), br: new K.Mesh3('tex')};
  const int = new K.Mesh3(), fine = new K.Mesh3(), head = new K.Mesh3(), glass = new K.Mesh3('tex'), lens = new K.Mesh3('tex'), decals = new K.Mesh3('tex');
  const uvAs = view => ({uv: (x, y, z) => L.uv(view, x, y, z)}), SIDE = uvAs('side'), TOP = uvAs('top'), FRONT = uvAs('front'), REAR = uvAs('rear');
  const black = {color: 0x0b0c0e, rough: .62}, gloss = {color: 0x0a0b0d, rough: .18, metal: .1}, carbon = {color: 0x17191d, rough: .34, metal: .25, pat: 1}, chrome = {color: 0xd5d9de, rough: .12, metal: 1};
  const gf = glassField(hull), norm = (z, s, o) => hull.normal(z, s, o), pt = (z, s, o) => hull.pt(z, s, o);

  const zs = K.zSamples(ZT, ZN, .062, [-1.755, -1.73, -1.50, -1.45, .27, .30, .45, 1.02, .99, -.335, -.445, .80, 1.55, -1.52], [[1.5, ZN, .03], [.72, 1.02, .032], [-1.8, -1.45, .032], [-1.55, -1.0, .045], [1.0, 1.5, .042]]);
  // half body: paint regions
  const open = p => arch(p);
  const bodyF = (p, z, s) => Math.min(open(p), -gf(p, z, s), -lampF(p), -tailF(p), -bfF(p), -brF(p), -hoodVent(p), -frontHoles(p));
  const hp = (s0, s1, per, field, zz = zs) => K.patch({us: zz, vs: K.sSamples(s0, s1, per), point: pt, normal: norm, field});
  const cabin = z => Math.min(z + 1.75, 1.02 - z);
  paint.body.both(hp(1, 5, 5, bodyF), SIDE);
  paint.body.both(hp(5, 6, 7, (p, z, s) => Math.min(bodyF(p, z, s), cabin(z))), SIDE);
  paint.body.both(hp(5, 6, 6, (p, z, s) => Math.min(bodyF(p, z, s), -cabin(z))), TOP);
  paint.body.both(hp(6, 8, 6, bodyF), TOP);
  paint.bf.both(hp(1, 5, 5, (p, z, s) => Math.min(open(p), bfF(p), -frontHoles(p), -lampF(p))), SIDE);
  paint.br.both(hp(1, 5, 5, (p, z, s) => Math.min(open(p), brF(p), -tailF(p))), SIDE);
  ext.body.both(hp(0, 1, 3, p => open(p)), black);

  // nose and tail faces (full width)
  const cap = (zEnd, s0, s1, rows) => {
    const ks = range(-1, 1, 60), vs = rows || K.sSamples(s0, s1, 7);
    const point = (k, s, o) => { hull.raw(zEnd, s, o); o.x *= k; deform(o); return o; };
    const a = V3(), b = V3(), c = V3();
    const normal = (k, s, o) => {
      const sc = clamp(s, 1.02, 7.9), kc = clamp(k, -.999, .999);
      point(kc + .001, sc, a); point(kc - .001, sc, b); a.sub(b); point(kc, sc + .004, b); point(kc, sc - .004, c); b.sub(c);
      o.crossVectors(a, b).normalize(); if (o.z * Math.sign(zEnd) < 0) o.negate(); return o;
    };
    return field => K.patch({us: ks, vs, point, normal, field});
  };
  const nose = cap(ZN, 1, 8), tail = cap(ZT, 1, 8);
  const noseBody = nose((p) => Math.min(-frontHoles(p), -lampF(p), -bfF(p)));
  paint.body.add(noseBody, FRONT);
  paint.bf.add(nose(p => Math.min(-frontHoles(p), -lampF(p), bfF(p))), FRONT);
  const diffF = p => .352 - p.y + Math.max(0, Math.abs(p.x) - .5) * -.3;
  const plateR = p => -1;
  paint.body.add(tail(p => Math.min(-tailF(p), -brF(p), -gf(p, ZT, 8))), REAR);
  paint.br.add(tail(p => Math.min(-tailF(p), brF(p), -diffF(p))), REAR);
  ext.br.add(tail(p => Math.min(brF(p), diffF(p))), carbon);

  // ---- lamps: lens flush with the body, reflector recessed behind it
  const lampUnit = (patches, field, {depth, color, ch, tint}) => {
    for (const [pc, mirror] of patches) {
      const dep = i => -(.004 + clamp(field(V3(pc.P[3 * i], pc.P[3 * i + 1], pc.P[3 * i + 2])) * 2.2, 0, depth));
      ext.body.add(pc, {...color, depth: dep, mirror});
      lens.add(pc, {offset: .0015, mirror, uv: () => [0, 0]});
      for (const o of K.outlines(pc)) { const l = mirror ? K.mirrorLine(o) : o; ext.body.ribbon(l, .017, .002, gloss); ext.body.wall(l, depth * .5, gloss); }
    }
  };
  const lampHull = hp(1, 8, 6, p => Math.min(lampF(p), arch(p)), zs.filter(z => z > 1.45)), lampCap = nose(p => lampF(p));
  lampUnit([[lampHull, false], [lampHull, true], [lampCap, false]], lampF, {depth: .05, color: {color: 0x343a44, rough: .14, metal: 1}});
  const tailHull = hp(3, 8, 6, p => tailF(p), zs.filter(z => z < -1.45)), tailCap = tail(p => tailF(p));
  for (const [pc, mirror] of [[tailHull, false], [tailHull, true], [tailCap, false]]) {
    lens.add(pc, {offset: .0015, mirror, uv: () => [0, 0]});
    ext.body.add(pc, {color: 0x480305, rough: .16, metal: .3, mirror, offset: -.010}); // dark ruby reflector behind clear lens
    for (const o of K.outlines(pc)) { const l = mirror ? K.mirrorLine(o) : o; ext.body.ribbon(l, .014, .003, gloss); }
  }
  // projector eyes, daytime strip and indicator
  const onLamp = (x, y, back) => V3(x, y, K.surfZ([[lampHull, false], [lampCap, false]], x, y, 1) - back);
  for (const side of [1, -1]) {
    const ch = side > 0 ? 1 : 2;
    for (const [x, y, r] of [[.53, .642, .033], [.665, .673, .028]]) {
      const c = onLamp(x, y, .006); c.x *= side;
      ext.body.cyl(r * 1.3, r * 1.3, .03, 18, M4(c.x, c.y, c.z - .016, Math.PI / 2), {color: 0x0c0d10, rough: .25, metal: .4}, true);
      ext.body.sphere(r, M4(c.x, c.y, c.z - .02, 0, 0, 0, 1, 1, .72), {color: 0xdfe8ff, rough: .03, metal: .85, emit: ch});
      ext.body.torus(r * 1.12, .0045, M4(c.x, c.y, c.z), chrome, 5, 24);
    }
    const drl = K.spline([[.42, .606, 0], [.55, .606, 0], [.68, .624, 0], [.765, .655, 0]], 10).map(p => { const q = onLamp(p.x, p.y, .012); q.x *= side; return q; });
    ext.body.tube(drl, .0055, {color: 0xe8f0ff, rough: .15, metal: .2, emit: ch});
    const brow = K.spline([[.39, .640, 0], [.55, .668, 0], [.68, .690, 0], [.775, .706, 0]], 12).map(v => { const q = onLamp(v.x, v.y, .004); q.x *= side; return q; });
    ext.body.tube(brow, .0045, chrome, 5);
    const ind = onLamp(.79, .686, .006); ext.body.box(.07, .018, .01, .004, M4(side * ind.x, ind.y, ind.z, 0, side * .5, side * .25), {color: 0xd87a10, rough: .2, metal: .4});
    // tail lamp: light-guide ring, brake block, reverse lamp — recessed cleanly inside the lamp face on both sides
    const tz = (x, y) => K.faceZ([[tailHull, false], [tailCap, false]], x, y, -1);
    const tch = side > 0 ? 3 : 4, bch = side > 0 ? 5 : 6;
    const lay = (path, r, mat) => ext.body.tube(K.spline(path.map(([x, y]) => [x, y, 0]), 26).map(v => V3(side * v.x, v.y, tz(v.x, v.y) + .0045)), r, mat, 6);
    lay([[.634, .848], [.638, .902], [.656, .926], [.692, .930]], .0038, {color: 0xc80c08, rough: .12, emit: tch});
    for (let i = 0; i < 4; i++) lay([[.660, .880 + i * .0080], [.678, .880 + i * .0080], [.695, .880 + i * .0080]], .0034, {color: 0x99080a, rough: .08, metal: .3, emit: bch});
    for (let i = 0; i < 2; i++) lay([[.662, .848 + i * .0082], [.678, .848 + i * .0082], [.692, .848 + i * .0082]], .0036, {color: 0xaab0b8, rough: .1, metal: .7, emit: 7});
  }

  // ---- grille openings: recessed cavity, mesh, walls
  const frontCut = (field, mesh, depth, uvRect, inset, uvMap) => {
    const pc = nose(p => field(p));
    const host = mesh;
    ext[host].add(pc, {color: 0x040405, rough: .95, offset: -depth, uv: null});
    for (const o of K.outlines(pc)) { ext[host].wall(o, depth, {color: 0x0d0e10, rough: .6}); ext[host].ribbon(o, .014, .0015, gloss); }
    if (uvRect) grille[host].add(pc, {offset: -inset, uv: (x, y) => uvMap(x, y)});
  };
  const meshUv = (x0, x1, y0, y1, top) => (x, y) => { const u = (x - x0) / (x1 - x0), v = (y - y0) / (y1 - y0); return [u, top ? .5 + v * .5 : v * .5]; };
  frontCut(p => sdIntake(p.x, p.y), 'bf', .09, true, .012, meshUv(-.505, .505, .235, .48, true));
  frontCut(p => sdSide(Math.abs(p.x), p.y), 'bf', .07, true, .012, (x, y) => [(Math.abs(x) - .55) / .5, (y - .2) / .26 * .5]);
  frontCut(p => slotSd(p.x, p.y), 'bf', .035, true, .008, meshUv(-.6, .6, .4, .7, false));
  frontCut(p => grilleSd(p.x, p.y), 'body', .05, true, .02, meshUv(-.45, .45, .55, .72, false));
  const noseZ = (x, y) => ZN - planF(x) - profF(y);
  // grille bars + maker badge
  for (const y of [.618, .652]) ext.body.tube(range(-.36, .36, 14).map(x => V3(x, y, noseZ(x, y) - .006)), .0065, chrome, 6);
  const bz = noseZ(0, .634) + .004;
  ext.body.cyl(.062, .062, .02, 32, M4(0, .634, bz - .012, Math.PI / 2), {color: 0x10151f, rough: .2, metal: .5});
  ext.body.torus(.056, .0065, M4(0, .634, bz), chrome, 6, 36);
  const bar = (x0, y0, x1, y1) => ext.body.box(Math.hypot(x1 - x0, y1 - y0) + .006, .0085, .006, .002, M4((x0 + x1) / 2, .634 + (y0 + y1) / 2, bz + .001, 0, 0, Math.atan2(y1 - y0, x1 - x0)), chrome);
  { const r = .054; bar(-r * .3, r * .9, 0, r * .12); bar(0, r * .12, r * .3, r * .9); bar(-r * .83, r * .42, -r * .34, -r * .82); bar(-r * .34, -r * .82, 0, -r * .05); bar(0, -r * .05, r * .34, -r * .82); bar(r * .34, -r * .82, r * .83, r * .42); }
  // intercooler and crash beam behind the intake (seen when the bumper is gone)
  ext.body.box(.82, .2, .06, .008, M4(0, .36, ZN - .2), {color: 0x6b7078, rough: .45, metal: .9});
  for (let i = -20; i <= 20; i++) ext.body.box(.003, .19, .066, 0, M4(i * .0198, .36, ZN - .2), {color: 0x2b2e33, rough: .5, metal: .8});
  for (const s of [-1, 1]) ext.body.box(.09, .24, .09, .02, M4(s * .45, .36, ZN - .2), {color: 0x2c2f33, rough: .5, metal: .7});
  ext.body.box(1.16, .07, .07, .012, M4(0, .5, ZN - .24), {color: 0x55595f, rough: .4, metal: .85});
  ext.body.box(1.2, .07, .07, .012, M4(0, .44, ZT + .16), {color: 0x55595f, rough: .4, metal: .85});
  // splitter with support rods
  const lipPts = []; for (const x of range(-.83, .83, 24)) lipPts.push([x, noseZ(x, .17) + .024]);
  ext.bf.geo(K.plate([...lipPts, [.86, 1.66], [.5, 1.72], [-.5, 1.72], [-.86, 1.66]], .028, 'y', .163, .006), K.I4, carbon);
  for (const s of [-1, 1]) {
    ext.bf.geo(K.plate([[1.66, .17], [1.90, .17], [1.86, .30], [1.72, .27]], .012, 'x', s * .862, .003), K.I4, carbon);
    // canard on the bumper corner, root buried in the body side
    {
      const x = z => hull.sideX(z, .455);
      ext.bf.geo(K.plate([[s * (x(1.82) - .03), 1.84], [s * (x(1.78) + .045), 1.77], [s * (x(1.70) + .05), 1.70], [s * (x(1.69) - .03), 1.69]], .009, 'y', .455, .002), K.I4, carbon);
    }
  }
  // diffuser fins, exhaust, reflectors
  for (const x of [-.56, -.36, .10, .36, .56]) ext.br.geo(K.plate([[ZT + .03, .215], [ZT + .34, .185], [ZT + .34, .30], [ZT + .05, .34]], .012, 'x', x, .003), K.I4, carbon);
  const ex = -.2;
  ext.br.tube([V3(ex, .27, ZT + .5), V3(ex, .27, ZT - .005)], .052, {color: 0x83868c, rough: .35, metal: .95}, 16);
  ext.br.torus(.052, .006, M4(ex, .27, ZT - .005), {color: 0x9c9ea4, rough: .3, metal: 1}, 6, 24);
  ext.br.cyl(.046, .046, .01, 20, M4(ex, .27, ZT + .01, Math.PI / 2), {color: 0x020202, rough: 1});
  for (const s of [-1, 1]) ext.br.box(.14, .028, .012, .006, M4(s * .6, .385, ZT + planR(.6) + profR(.385) - .004, 0, s * .22, 0), {color: 0x9c0a0a, rough: .12, metal: .4});
  // tow hooks
  ext.bf.torus(.032, .008, M4(.3, .215, noseZ(.3, .215) + .026, Math.PI / 2), {color: 0xd8161c, rough: .35, metal: .3}, 6, 20);
  ext.br.torus(.032, .008, M4(.42, .30, ZT - .012), {color: 0xd8161c, rough: .35, metal: .3}, 6, 20);
  // plates
  const plate = DC(512, 0, 512, 128);
  { const y = .50, z = ZT - .004; quad(decals, [V3(.25, y - .058, z), V3(-.25, y - .058, z), V3(-.25, y + .058, z), V3(.25, y + .058, z)], plate); }
  { const y = .552, z = noseZ(0, y) + .006; quad(decals, [V3(-.15, y - .033, z - .001), V3(.15, y - .033, z - .001), V3(.15, y + .033, z - .004), V3(-.15, y + .033, z - .004)], plate); }
  // crew names on the rear quarter windows
  for (const s of [1, -1]) {
    const q = (z, y) => { const [P, N] = hull.onSide(z, y); P.addScaledVector(N, .006); P.x *= s; return P; };
    const z0 = s > 0 ? -.52 : -.90, z1 = s > 0 ? -.90 : -.52;
    quad(decals, [q(z0, 1.085), q(z1, 1.085), q(z1, 1.20), q(z0, 1.20)], DC(0, 0, 512, 192));
  }

  // ---- glass, seals, frames
  const glassHull = hp(5, 8, 7, (p, z, s) => gf(p, z, s), zs);
  for (const mirror of [false, true]) glass.add(glassHull, {offset: -.004, mirror, uv: () => [0, 0]});
  for (const o of K.outlines(glassHull)) {
    for (const l of [o, K.mirrorLine(o)]) {
      ext.body.ribbon(l, .022, .0016, {color: 0x060607, rough: .35});
      int.wall(l, .03, {color: 0x141518, rough: .8});
    }
  }

  // ---- shut lines
  const sl = (pts, side = true, o) => K.shutLine(ext.body, K.hullLine(hull, pts, side), o);
  sl([[.80, .29], [.815, .50], [.835, .72], [.86, .86], [.87, .912]]);                       // door front
  sl([[-.40, .29], [-.415, .60], [-.40, .80], [-.385, .945]]);                             // door rear
  sl([[.80, .29], [.4, .278], [-.05, .278], [-.40, .29]]);                                  // door bottom
  sl([[1.02, .615], [1.35, .60], [1.70, .555], [1.93, .50]], false);                         // bonnet sides
  sl([[1.02, .615], [1.03, .0]], false, {both: true});                                       // bonnet rear
  sl([[1.95, .50], [1.955, 0]], false, {both: true});                                        // bonnet front
  for (const s of [1, -1]) {
    const capZ = (x, y) => ZT + planR(x) + profR(y);
    const tg = [[.548, .93], [.54, .84], [.52, .70], [.49, .60], [.43, .578], [.2, .576], [0, .576]].map(([x, y]) => [s * x, y, capZ(x, y)]);
    const pts = K.spline(tg, 30);
    ext.body.ribbon({p: pts, n: pts.map(() => V3(0, .1, -1).normalize()), closed: false}, .0065, .0022, {color: 0x040405, rough: .8});
    // bumper split
    const bl = K.hullLine(hull, [[1.70, .575], [1.82, .575], [1.90, .575]], true);
    K.shutLine(ext.body, bl);
  }
  // door handles, fuel cap, bonnet pins
  for (const s of [1, -1]) {
    const [P, N] = hull.onSide(-.22, .835);
    ext.body.box(.012, .036, .15, .006, M4(s * (P.x + .004), P.y - .002, P.z, 0, 0, 0), {color: 0x080809, rough: .3});
    paint.body.box(.016, .024, .13, .007, M4(s * (P.x + .012), P.y, P.z), {uv: () => L.swatch(WHITE)});
    const [A, AN] = hull.onTop(1.86, s * .40);
    ext.body.cyl(.018, .018, .008, 14, M4(A.x, A.y + .004, A.z, .22), chrome);
    ext.body.torus(.014, .0028, M4(A.x, A.y + .012, A.z, .22, .6, 0), chrome, 5, 14);
  }
  { const [P] = hull.onSide(-1.52, .90); ext.body.cyl(.048, .048, .01, 24, M4(P.x + .003, P.y, P.z, 0, 0, Math.PI / 2), {color: 0xaeb3bb, rough: .28, metal: 1}); }

  // ---- hood vents: recessed with louvres
  const vent = hp(5, 8, 10, p => hoodVent(p), zs.filter(z => z > 1.0 && z < 1.5));
  for (const mirror of [false, true]) ext.body.add(vent, {color: 0x050506, rough: .9, offset: -.035, mirror});
  for (const o of K.outlines(vent)) for (const l of [o, K.mirrorLine(o)]) { ext.body.wall(l, .035, black); ext.body.ribbon(l, .016, .002, carbon); }
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) {
    const z = 1.13 + i * .047;
    const l = K.hullLine(hull, [[z, .415 + i * .002], [z + .012, .555]], false);
    ext.body.ribbon(s > 0 ? l : K.mirrorLine(l), .016, -.008, {color: 0x2a2d32, rough: .4, metal: .6});
  }

  // ---- flares
  const sq = (th, a, b, p = 3.4) => Math.pow(Math.pow(Math.abs(Math.cos(th)) / a, p) + Math.pow(Math.abs(Math.sin(th)) / b, p), -1 / p);
  const D = Math.PI / 180;
  const fOut = curve([[-30 * D, .50], [0, .505], [45 * D, .50], [90 * D, .478], [135 * D, .50], [180 * D, .535], [212 * D, .52]]);
  const fX = curve([[-30 * D, .835], [0, .875], [30 * D, .910], [90 * D, .918], [145 * D, .912], [180 * D, .885], [212 * D, .835]]);
  const rOut = curve([[-32 * D, .52], [0, .575], [35 * D, .545], [90 * D, .492], [140 * D, .50], [180 * D, .49], [208 * D, .47]]);
  const rX = curve([[-32 * D, .845], [0, .902], [30 * D, .922], [90 * D, .920], [145 * D, .905], [180 * D, .862], [208 * D, .80]]);
  const fa = {zc: AF, yc: WY, th0: -27 * D, th1: 205 * D, n: 56, rin: th => .385 * (1 + .025 * Math.pow(Math.sin(2 * th), 2)), rout: fOut, xo: fX};
  const ra = {zc: AR, yc: WY, th0: -28 * D, th1: 203 * D, n: 56, rin: fa.rin, rout: rOut, xo: rX};
  const flF = K.archFlare(paint.body, hull, fa, SIDE), flR = K.archFlare(paint.body, hull, ra, SIDE);
  K.wheelWell(ext.body, hull, AF, WY, .43, .42); K.wheelWell(ext.body, hull, AR, WY, .425, .48);
  for (const s of [1, -1]) {
    for (const fl of [flF, flR]) {
      const lp = fl.lipLine.map(p => V3(s * (p.x + .001), p.y, p.z));
      ext.body.tube(lp, .006, black, 5);
    }
    // outlet behind the front wheel and intake ahead of the rear wheel, lying on the body
    for (const [pts, w] of [[[[.725, .33], [.73, .46], [.72, .57]], .046]]) {
      const l = K.hullLine(hull, pts, true, .04), m = s > 0 ? l : K.mirrorLine(l);
      ext.body.ribbon(m, w + .018, .002, {color: 0x1b1d22, rough: .3, metal: .5});
      ext.body.ribbon(m, w, .004, {color: 0x0a0b0c, rough: .6, metal: .3, pat: 2});
    }
    // side skirt
    ext.body.geo(K.plate([[-.70, .15], [.72, .15], [.74, .185], [.70, .235], [-.68, .235], [-.72, .19]], .05, 'x', s * .822, .012), K.I4, carbon);
    // mud flaps
    for (const [z, x, y1] of [[AF - .43, .80, .42], [AR - .44, .80, .46]]) {
      ext.body.box(.24, y1 - .085, .012, .004, M4(s * x, (y1 + .085) / 2, z, .06), {color: 0x0d0d0f, rough: .85});
      ext.body.box(.25, .03, .018, .004, M4(s * x, y1 - .02, z + .006, .06), {color: 0x777b80, rough: .35, metal: .9});
      decals && quad(decals, [V3(s * x + .1, .14, z - .014), V3(s * x - .1, .14, z - .014), V3(s * x - .1, .19, z - .011), V3(s * x + .1, .19, z - .011)], DC(0, 320, 512, 128));
    }
  }

  // ---- roof vent, antennas
  {
    const rows = [], inner = [];
    for (const [z, w, h] of [[.19, .14, .062], [.13, .152, .072], [.02, .15, .068], [-.12, .132, .045], [-.27, .11, .016], [-.36, .09, .002]]) {
      const base = hull.onTop(z, .05)[0].y - .006, ring = [];
      for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12; ring.push(V3(Math.cos(a) * w * Math.pow(Math.abs(Math.sin(a)) + .25, .1), base + Math.pow(Math.sin(a), .55) * h, z)); }
      rows.push(ring);
    }
    const sc = K.loft(rows); K.outward(sc, V3(0, 1.2, -.05)); paint.body.add(sc, TOP);
    const r = rows[0], P = [], N = [], I = [];
    for (const p of r) { P.push(p.x * .9, p.y - .006, p.z - .012); N.push(0, 0, 1); }
    for (let i = 1; i < r.length - 1; i++) I.push(0, i, i + 1);
    ext.body.add(K.orient({P, N, I}), {color: 0x030304, rough: .95});
    ext.body.tube(r, .007, gloss, 6);
  }
  for (const [x, z, h] of [[.17, -.62, .30], [-.22, -.95, .22]]) {
    const b = hull.onTop(z, x)[0];
    ext.body.cyl(.012, .018, .03, 10, M4(b.x, b.y + .012, b.z), black);
    ext.body.tube([V3(b.x, b.y + .02, b.z), V3(b.x, b.y + .02 + h, b.z - h * .4)], .0035, black, 5);
  }
  // hatch roof spoiler + big rear wing with end plates
  const wingAt = t => ({y: 1.325 - .02 * t * t, z: -1.70 + .015 * t * t, chord: .27, thick: .034, aoa: .17, camber: .012});
  K.aerofoil(ext.body, .775, wingAt, carbon, 22);
  K.aerofoil(ext.body, .77, t => ({y: 1.178 - .012 * t * t, z: -1.775 + .012 * t * t, chord: .135, thick: .018, aoa: .24, camber: .008}), carbon, 18);
  ext.body.tube(range(-.775, .775, 20).map(x => { const q = wingAt(x / .775); return V3(x, q.y + .033, q.z - .128); }), .0055, carbon, 5);
  K.aerofoil(paint.body, .56, t => ({y: 1.29 - .03 * t * t, z: -1.475, chord: .12, thick: .022, aoa: .03}), {uv: () => L.swatch(NAVY)}, 14);
  for (const s of [1, -1]) {
    const g = K.plate(K.spline([[-1.34, 1.222, 0], [-1.47, 1.30, 0], [-1.62, 1.35, 0], [-1.80, 1.374, 0], [-1.868, 1.35, 0], [-1.852, 1.25, 0], [-1.84, 1.18, 0], [-1.875, 1.125, 0], [-1.83, 1.09, 0], [-1.76, 1.03, 0], [-1.68, .995, 0], [-1.61, 1.05, 0], [-1.54, 1.135, 0], [-1.44, 1.18, 0]], 56, true).map(v => [v.x, v.y]), .024, 'x', s * .782, .007);
    const a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) - s * Math.max(0, 1.27 - a.getY(i)) * .5);
    g.computeVertexNormals();
    ext.body.geo(g, K.I4, carbon);
    ext.body.box(.03, .19, .06, .008, M4(s * .34, 1.23, -1.70, -.35), carbon);
  }
  { // lettering on the wing's lower face, readable from behind
    const q = wingAt(0), z = q.z - .142, y = q.y - .012;
    quad(decals, [V3(.52, y - .038, z + .004), V3(-.52, y - .038, z + .004), V3(-.52, y + .03, z - .004), V3(.52, y + .03, z - .004)], DC(0, 192, 1024, 128));
  }
  // third brake lamp
  ext.body.box(.2, .022, .016, .006, M4(0, 1.268, -1.545), {color: 0xd0100c, rough: .2, emit: 5});

  // ---- mirrors
  for (const s of [1, -1]) {
    const rows = [];
    for (const [x, zc, yc, d, h] of [[.84, .735, .985, .03, .035], [.89, .73, .99, .072, .075], [.955, .722, .998, .085, .118], [1.015, .708, 1.005, .07, .108], [1.035, .70, 1.008, .02, .06]]) {
      rows.push(range(0, Math.PI * 2 * 15 / 16, 15).map(a => V3(s * x, yc + Math.sin(a) * h / 2, zc + (Math.cos(a) > 0 ? Math.pow(Math.cos(a), .7) * d : -Math.pow(-Math.cos(a), .25) * d * .45))));
    }
    const pod = K.loft(rows, {closeU: true}); K.outward(pod, V3(s * .945, .995, .72));
    paint.body.add(pod, {uv: (x, y) => L.swatch(y > .985 ? SKY : NAVY)});
    const face = rows[2].map(p => V3(p.x, .998 + (p.y - .998) * .82, Math.min(p.z, .70) - .008));
    ext.body.box(.12, .082, .006, .02, M4(s * .955, .998, .676), {color: 0x9fb4c8, rough: .03, metal: 1});
    ext.body.box(.09, .022, .055, .008, M4(s * .815, .968, .735, 0, 0, s * .22), black);
  }

  // ---- cabin
  const trim = {color: 0x191a1d, rough: .86, pat: 5};
  const shell = K.patch({us: K.zSamples(-1.76, 1.0, .09, [-.335, -.445, .45, .8]), vs: K.sSamples(1, 8, 3), point: pt, normal: norm, field: (p, z, s) => Math.min(arch(p) - .04, -gf(p, z, s) - .006, -tailF(p))});
  int.add(shell, {...trim, offset: -.026, flip: true}); int.add(shell, {...trim, offset: -.026, flip: true, mirror: true});
  const floor = K.patch({us: K.zSamples(-1.76, 1.0, .12), vs: [0, 1], point: pt, normal: norm, field: p => arch(p)});
  int.add(floor, {color: 0x55585d, rough: .55, metal: .5, offset: -.03, flip: true}); int.add(floor, {color: 0x55585d, rough: .55, metal: .5, offset: -.03, flip: true, mirror: true});
  int.box(1.5, .72, .02, 0, M4(0, .53, 1.0), {color: 0x131416, rough: .9});
  for (const s of [1, -1]) int.box(.02, .68, .48, 0, M4(s * .72, .52, .78), {color: 0x131416, rough: .9});
  int.box(1.16, .62, .02, 0, M4(0, .5, -1.58, -.2), {color: 0x17181b, rough: .9});
  int.box(1.24, .02, .34, .004, M4(0, .83, -1.46), {color: 0x17181b, rough: .9});
  const bendTo = int.P.length / 3; // these panels follow the dents of the skin outside them
  // dashboard
  {
    const prof = [[.985, .902], [.80, .938], [.545, .934], [.475, .912], [.468, .872], [.50, .74], [.54, .66], [.62, .56]];
    const rows = prof.map(([z, y]) => range(-.70, .70, 16).map(x => V3(x, y - .02 * Math.pow(Math.abs(x) / .7, 4), z + .05 * Math.pow(Math.abs(x) / .7, 3))));
    const d = K.loft(rows, {creaseR: [3, 4]}); K.outward(d, V3(0, .5, .9)); int.add(d, {color: 0x141517, rough: .92, pat: 5});
    const hood = [[.60, .075], [.50, .098], [.425, .09]].map(([z, h]) => range(0, Math.PI, 12).map(a => V3(.36 + Math.cos(a) * .165, .918 + Math.sin(a) * h, z)));
    const hd = K.loft(hood); K.outward(hd, V3(.36, .9, .5)); int.add(hd, {color: 0x101113, rough: .9, pat: 5});
    const hd2 = K.loft(hood.map(r => r.map(p => V3(.36 + (p.x - .36) * .95, p.y - .008, p.z)))); K.outward(hd2, V3(.36, .9, .5)); for (let i = 0; i < hd2.N.length; i++) hd2.N[i] *= -1; K.orient(hd2); int.add(hd2, {color: 0x08080a, rough: .95});
    int.tube(hood[2], .006, {color: 0x222327, rough: .6}, 5);
    // vents, switch panel, rally computer, fire extinguisher
    for (const x of [-.6, -.06, .62]) { int.cyl(.042, .042, .018, 18, M4(x, .85, .49, Math.PI / 2), {color: 0x2b2d31, rough: .4, metal: .7}); int.cyl(.032, .032, .022, 18, M4(x, .85, .488, Math.PI / 2), {color: 0x050506, rough: .8}); for (let i = -2; i <= 2; i++) int.box(.058, .003, .004, 0, M4(x, .85 + i * .011, .475), {color: 0x3a3d42, rough: .4, metal: .7}); }
    int.box(.26, .17, .03, .008, M4(.02, .765, .49, .2), {color: 0x2a2c30, rough: .35, metal: .75, pat: 1});
    for (let i = 0; i < 12; i++) fine.torus(.0105, .002, M4(-.07 + (i % 6) * .036, .80 - Math.floor(i / 6) * .06, .4755, .2), {color: 0x9a9da2, rough: .3, metal: .9}, 4, 14);
    for (let i = 0; i < 12; i++) int.cyl(.009, .009, .022, 14, M4(-.07 + (i % 6) * .036, .80 - Math.floor(i / 6) * .06, .472, Math.PI / 2 + .2), {color: [0xd61f26, 0xe8b100, 0x1c9a48, 0xc9ccd0][i % 4], rough: .35, metal: .4});
    int.box(.2, .10, .04, .01, M4(-.34, .93, .55, -.3), {color: 0x0c0d0f, rough: .5});
    for (let i = 0; i < 0; i++) int.sphere(.0085, M4(.36 + (i - 1) * .026, 1.0, .445), {color: [0x30e060, 0xffc020, 0xff2a18][i], rough: .25, emit: 10 + i}, 10, 8);
    { // what a works dashboard is held together with: panel joints, quarter-turn fasteners, loom, main switch, plates
      const dz = (x, y) => (y > .872 ? .468 + (y - .872) * .175 : .468 + (.872 - y) * .242) + .05 * Math.pow(Math.abs(x) / .7, 3), dy = x => -.02 * Math.pow(Math.abs(x) / .7, 4), groove = {color: 0x030304, rough: .95}, alu = {color: 0xa8abb0, rough: .32, metal: .95};
      for (const y of [.868, .70]) fine.tube(range(-.67, .67, 14).map(x => V3(x, y + dy(x), dz(x, y) - .0006)), .0022, groove, 5);
      for (const x of [-.215, .205, .515, -.515]) fine.tube([.868, .80, .74, .70].map(y => V3(x, y + dy(x), dz(x, y) - .0006)), .0022, groove, 5);
      for (const x of [-.63, -.48, -.25, -.18, .17, .24, .55, .64]) for (const y of [.886, .715]) { fine.cyl(.0075, .0075, .003, 10, M4(x, y + dy(x), dz(x, y) - .0012, Math.PI / 2), alu); fine.box(.010, .0018, .002, 0, M4(x, y + dy(x), dz(x, y) - .0032, 0, 0, x * 9), groove); }
      for (let i = 0; i < 9; i++) fine.box(.095, .004, .016, .0015, M4(-.52 + i * .13, .9405, .80), {color: 0x040405, rough: .95});
      fine.box(.115, .036, .0025, .001, M4(-.365, .80, dz(-.365, .80) - .002, .22), {color: 0xb9bcc0, rough: .4, metal: .7}); for (let i = 0; i < 3; i++) fine.box(.09 - i * .018, .003, .001, 0, M4(-.365 - i * .009, .81 - i * .009, dz(-.365, .81 - i * .009) - .0036, .22), {color: 0x15161a, rough: .8});
      fine.cyl(.021, .021, .008, 24, M4(.262, .79, dz(.262, .79) - .003, Math.PI / 2 + .2), {color: 0xe8b100, rough: .5}); fine.cyl(.012, .013, .016, 20, M4(.262, .79, dz(.262, .79) - .012, Math.PI / 2 + .2), {color: 0xc4141a, rough: .35}); fine.box(.034, .009, .010, .003, M4(.262, .79, dz(.262, .79) - .024, .2, 0, .5), {color: 0xc4141a, rough: .35});
      const loom = [V3(-.12, .695, .505), V3(-.05, .655, .49), V3(.08, .635, .47), V3(.22, .655, .455), V3(.33, .70, .45)]; fine.tube(K.spline(loom.map(p => [p.x, p.y, p.z]), 18), .0085, {color: 0x0c0c0e, rough: .8, pat: 3}, 9);
      for (const [o, c] of [[.012, 0xb01418], [-.011, 0xd6a400], [.004, 0x1b4fa0]]) fine.tube(K.spline(loom.map((p, i) => [p.x, p.y + .010 + o * Math.sin(i * 2.1), p.z - .006 + o * .4]), 18), .0022, {color: c, rough: .5}, 5);
      for (let i = 1; i < 4; i++) { const p = loom[i]; fine.box(.004, .026, .026, .002, M4(p.x, p.y + .003, p.z - .002), {color: 0xdadcdf, rough: .5}); }
    }
    // tunnel and controls
    int.box(.2, .17, 1.15, .05, M4(0, .26, -.02), {color: 0x1c1d20, rough: .6, metal: .4});
    int.box(.19, .2, .34, .03, M4(0, .45, .30), {color: 0x202226, rough: .5, metal: .5});
    int.cyl(.062, .062, .34, 18, M4(-.36, .30, .34, 0, 0, Math.PI / 2), {color: 0xc0161a, rough: .3, metal: .4});
    int.cyl(.026, .026, .05, 10, M4(-.17, .30, .34, 0, 0, Math.PI / 2), {color: 0x999ca2, rough: .3, metal: 1});
    // steering column
    int.tube([V3(.36, .775, .20), V3(.36, .71, .46)], .025, black, 10);
    for (const s of [-1, 1]) int.box(.09, .028, .02, .008, M4(.36 + s * .075, .775, .245, .34), {color: 0x25272b, rough: .35, metal: .6});
    // spare wheel and tool bag in the boot
    int.torus(.215, .095, M4(0, .50, -1.30, Math.PI / 2 - .12), {color: 0x141415, rough: .85}, 10, 28);
    int.cyl(.15, .15, .12, 20, M4(0, .50, -1.30, -.12), {color: 0x34383f, rough: .35, metal: .8});
  }
  K.seat(int, .36, .33, -.32); K.seat(int, -.36, .31, -.44);
  // roll cage
  const half = [
    [[.64, .24, -.56], [.66, .9, -.58], [.53, 1.212, -.60], [0, 1.245, -.60]],
    [[.69, .24, .80], [.70, .86, .78], [.648, .945, .69], [.537, 1.228, .23], [.515, 1.248, -.58]],
    [[.42, 1.22, -.61], [.42, .72, -1.42]],
    [[.66, .36, .76], [.67, .72, -.54]], [[.66, .70, .77], [.67, .36, -.54]],
  ];
  K.cage(int, [...half, ...half.map(p => p.map(([x, y, z]) => [-x, y, z]))]);
  K.cage(int, [[[-.537, 1.228, .23], [.537, 1.228, .23]], [[.53, 1.232, .21], [-.50, 1.245, -.58]], [[.64, .3, -.57], [-.50, 1.2, -.6]], [[-.66, .83, .66], [.66, .83, .66]], [[-.64, .8, -.585], [.64, .8, -.585]]]);

  int.tube([V3(-.537, 1.231, .23), V3(0, 1.232, .23), V3(.537, 1.231, .23)], .0275, {color: 0x0c0c0d, rough: .95, pat: 3}, 14);

  // ---- steering wheel (local: x driver's right, y up, z towards driver)
  const st = new K.Mesh3();
  st.torus(.163, .0165, K.I4, {color: 0x323135, rough: .93, pat: 3}, 10, 48);
  st.torus(.163, .0178, M4(0, 0, 0, 0, 0, Math.PI / 2 - .09), {color: 0xf2bd00, rough: .8}, 10, 6, .18);
  for (const a of [Math.PI + .05, -.05, -Math.PI / 2]) st.box(.125, .03, .012, .005, M4(Math.cos(a) * .09, Math.sin(a) * .09, -.008, 0, 0, a), {color: 0x2a2c31, rough: .35, metal: .8, pat: 1});
  st.box(.11, .085, .035, .015, M4(0, -.005, -.01), {color: 0x17181b, rough: .5});
  st.cyl(.028, .028, .012, 20, M4(0, -.005, .012, Math.PI / 2), {color: 0x0c1a44, rough: .3, metal: .4});
  st.torus(.021, .0025, M4(0, -.005, .019), chrome, 5, 24);
  for (let i = 0; i < 4; i++) st.cyl(.008, .008, .012, 10, M4((i % 2 ? 1 : -1) * .042, i < 2 ? .022 : -.032, .012, Math.PI / 2), {color: [0xd61f26, 0x1c9a48, 0xe8b100, 0x2a6ad8][i], rough: .3, metal: .3});
  st.cyl(.022, .022, .07, 14, M4(0, -.005, -.055, Math.PI / 2), {color: 0x9ea2a9, rough: .3, metal: 1});

  return K.assemble(ctx, spec, {
    Z0: spec.wheelbase * (.5 - spec.weightF), zFront: 2.07, zRear: ZT, bumperZF: 1.9, bumperZR: -1.75,
    pop: () => ({ paint: popLivery(), decal: popDecals() }),
    livery: L, decalCanvas: decalSheet(), meshCanvas: meshes(),
    paint, ext, grille, int, fine, bendTo, head, glass, lens, decals,
    wheel: {rimR: .232, style: 'polo', discR: .172, caliper: 0xc8151c},
    steer: {pos: [.36, .775, .19], tilt: .34, r: .163, mesh: st},
    gauges: {pos: [.36, .945, .455], w: .25, tilt: .3},
    cabin: {eye: [.36, 1.068, -.16], tft: true, mirror: {c: [.135, 1.176, .24], w: .225, h: .055}, sides: [1, -1].map(s => ({s, c: [s * .955, .998, .6715], w: .114, h: .076})), trip: {c: [-.34, .936, .513], w: .168, h: .07, rx: -.3},
      legend: {c: [.02, .7682, .4738], w: .26, h: .17, rx: -.2, cols: 6, rows: 2, x0: -.09, y0: .0165, dx: .036, dy: .06},
      glow: {dash: [[.36, .95, .40], '#bfe0ff', .0035], trip: [[-.34, .95, .48], '#8dffb0', .002], map: [[-.52, 1.0, .30], '#ffe2b0', .014]}},
    crew: {driver: [.36, 1.068, -.16], co: [-.36, 1.045, -.32], wheel: {c: [.36, .775, .19], r: .163, tilt: .34}, floor: .245, pedalZ: .80, shift: {base: [.075, .40, .22], top: [.10, .74, .20], paddle: true}, hb: {base: [.11, .36, .02], top: [.15, .67, .06]},
      look: {team: 'POLO WRC', names: ['沈峻', '林越'], logo: '天鹅湖', logoBg: '#d8232a', logoFg: '#ffffff', suit: '#16265e', panel: '#0d1738', ink: '#ffffff', ink2: '#ffffff', stripes: ['#5cc0ea', '#f1f2f0', '#d8232a'], belt: '#0d1738', cuff: '#0b1022', glove: '#141518', gloveBack: '#e9e9e4', gloveInk: '#16265e', helmet: '#f0f1ee', hStripes: ['#16265e', '#5cc0ea', '#d8232a'], hInk: '#16265e', peak: '#16265e', balaclava: '#eceae4', web: '#a8141c', boot: '#e4e4e0'}},
    wipers: {origin: [0, .952, .985], u: [1, 0, 0], v: [0, .449, -.894], pivots: [[-.50, .03], [.05, .025]], len: .50, a0: .09, a1: 1.82},
    eye: [.36, 1.042, -.16],
    anchors: {exhaust: [[-.2, .27, ZT - .03]], headlights: [[.62, .65, 1.99], [-.62, .65, 1.99]], taillights: [[.70, .89, ZT], [-.70, .89, ZT]], hood: [0, 1.17, .86], wheelcam: [1.28, .52, .42]},
    lamps: [{k: 0, p: [.62, .66, 1.96]}, {k: 1, p: [-.62, .66, 1.96]}, {k: 2, p: [.7, .89, -1.86]}, {k: 3, p: [-.7, .89, -1.86]}],
    hingeF: [.8, .56, 1.75], hingeR: [-.8, .56, -1.72],
  });
}
function meshes() {
  const c = K.canvas(1024, 512), g = c.getContext('2d');
  g.drawImage(K.meshCanvas('POLO', {w: 1024, h: 256, cell: 11, hex: false}), 0, 0);
  g.drawImage(K.meshCanvas(null, {w: 1024, h: 256, cell: 14, hex: true}), 0, 256);
  return c;
}
