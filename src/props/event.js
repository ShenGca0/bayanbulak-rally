// Rally dressing: arches, sponsor boards, taped spectator zones, marshals, yurt camps with smoke, camera helicopter, eagles.
import { MAP } from '../core/maps.js';
import * as THREE from 'three';
import { Cells } from '../terrain/geo.js';
import { U } from '../core/env.js';
import { rng, clamp, lerp, smoothstep } from '../core/noise.js';
import { weatherize } from '../core/weatherMat.js';
import { Builder, mat } from './builder.js';
import { patch, rep } from './shaders.js';
import { cellRng } from './util.js';
import { Stream } from './stream.js';

const M = new THREE.Matrix4(), P = new THREE.Vector3(), Qt = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0), FONT = '"Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
const std = (o, w) => weatherize(new THREE.MeshStandardMaterial(o), w);

function person(kind, q = 1) {
  const b = new Builder({ aB: 4 }), J = 0xffffff, skin = 0xc28a68, _q = (b.q = q), at = (part, tint, px = 0, py = 0) => ({ aB: () => [part, tint, px, py] });
  const sh = (x, y, z, c, nx, ny) => new THREE.Color(c).multiplyScalar(0.76 + 0.24 * ny + 0.05 * Math.sin(y * 46 + x * 24 + z * 18));
  // relaxed natural stance (slightly staggered feet & knees, full hiking trousers & boots)
  const zSt = kind === 3 ? 0.05 : kind === 1 ? -0.04 : 0.035;
  for (const s of [1, -1]) {
    const fz = s * zSt;
    b.loft([
      { p: [s * 0.078, 0.90, -0.005], rx: 0.094, ry: 0.112 },
      { p: [s * 0.090, 0.74, 0.006 + fz * 0.25], rx: 0.086, ry: 0.098 },
      { p: [s * 0.102, 0.54, 0.020 + fz * 0.6], rx: 0.070, ry: 0.078 },
      { p: [s * 0.108, 0.46, 0.026 + fz * 0.8], rx: 0.064, ry: 0.071 },
      { p: [s * 0.134, 0.30, 0.005 + fz * 0.9], rx: 0.070, ry: 0.078 },
      { p: [s * 0.142, 0.16, -0.006 + fz], rx: 0.062, ry: 0.068 },
      { p: [s * 0.146, 0.08, 0.0 + fz], rx: 0.066, ry: 0.074 }
    ], 10, { c: J, cf: sh, attrs: at(0, 2) });
    // sturdy outdoor boots, slightly turned out
    b.loft([
      { p: [s * 0.142, 0.058, -0.078 + fz], rx: 0.048, ry: 0.052 },
      { p: [s * 0.148, 0.062, 0.025 + fz], rx: 0.055, ry: 0.056 },
      { p: [s * 0.162, 0.044, 0.118 + fz], rx: 0.056, ry: 0.042 },
      { p: [s * 0.170, 0.030, 0.192 + fz], rx: 0.042, ry: 0.026 }
    ], 9, { c: 0x26221f, attrs: at(0, 0) });
    // organic sculpted shoulders, sleeves with elbow volume, natural cupped hand / outdoor glove
    const sx = s * 0.196, sy = 1.368, part = s > 0 ? 1 : 2, a = (t) => at(part, t, sx, sy);
    b.sphere(1, 10, 8, [sx - s * 0.026, sy - 0.004, -0.005], [0.062, 0.056, 0.062], { c: J, cf: sh, attrs: a(1) });
    b.loft([
      { p: [sx - s * 0.018, sy + 0.004, -0.004], rx: 0.056, ry: 0.060 },
      { p: [sx + s * 0.018, sy - 0.10, -0.008], rx: 0.055, ry: 0.060 },
      { p: [sx + s * 0.034, sy - 0.20, -0.004], rx: 0.050, ry: 0.054 },
      { p: [sx + s * 0.040, sy - 0.275, 0.004], rx: 0.050, ry: 0.054 },
      { p: [sx + s * 0.040, sy - 0.405, 0.056], rx: 0.043, ry: 0.045 },
      { p: [sx + s * 0.036, sy - 0.50, 0.099], rx: 0.038, ry: 0.040 },
      { p: [sx + s * 0.036, sy - 0.522, 0.108], rx: 0.034, ry: 0.036 }
    ], 9, { c: J, cf: sh, attrs: a(1) });
    // cuff + sculpted hand (smooth organic mitten/cupped hand — no rigid stick fingers)
    b.loft([
      { p: [sx + s * 0.035, sy - 0.512, 0.108], rx: 0.027, ry: 0.029 },
      { p: [sx + s * 0.033, sy - 0.562, 0.128], rx: 0.022, ry: 0.038 },
      { p: [sx + s * 0.029, sy - 0.618, 0.142], rx: 0.022, ry: 0.040 },
      { p: [sx + s * 0.020, sy - 0.654, 0.145], rx: 0.015, ry: 0.026 }
    ], 8, { c: kind === 3 ? 0x24262a : skin, attrs: a(0) });
    b.loft([
      { p: [sx + s * 0.024, sy - 0.556, 0.136], rx: 0.012, ry: 0.013 },
      { p: [sx + s * 0.008, sy - 0.594, 0.164], rx: 0.010, ry: 0.011 },
      { p: [sx + s * 0.002, sy - 0.616, 0.172], rx: 0.007, ry: 0.008 }
    ], 6, { c: kind === 3 ? 0x24262a : skin, attrs: a(0) });
  }
  // anatomically tapered alpine jacket torso (hips -> tapered waist -> broad chest/shoulders -> collar/hood)
  b.loft([
    { p: [0, 0.775, -0.004], rx: 0.172, ry: 0.122 },
    { p: [0, 0.80, -0.004], rx: 0.182, ry: 0.130 },
    { p: [0, 0.90, 0.000], rx: 0.174, ry: 0.126 },
    { p: [0, 1.00, 0.004], rx: 0.164, ry: 0.120 },
    { p: [0, 1.12, 0.010], rx: 0.170, ry: 0.124 },
    { p: [0, 1.25, 0.012], rx: 0.182, ry: 0.128 },
    { p: [0, 1.34, 0.004], rx: 0.184, ry: 0.116 },
    { p: [0, 1.40, -0.006], rx: 0.158, ry: 0.098 },
    { p: [0, 1.445, -0.010], rx: 0.112, ry: 0.084 },
    { p: [0, 1.475, -0.012], rx: 0.086, ry: 0.078 },
    { p: [0, 1.505, -0.014], rx: 0.082, ry: 0.076 }
  ], 16, {
    c: J, attrs: at(0, 1),
    cf: (x, y, z, c, nx, ny) => {
      const zip = Math.abs(x) < 0.009 && z > 0.06 && y > 0.80 && y < 1.47;
      const seam = Math.abs(y - 1.235) < 0.007 || Math.abs(y - 0.80) < 0.012, pocket = z > 0.05 && y > 0.90 && y < 0.975 && Math.abs(Math.abs(x) - 0.095) < 0.004;
      const fold = 0.07 * Math.sin(y * 31 + x * 9) * Math.sin(x * 21 - y * 13) + 0.03 * Math.sin(y * 12 + x * 7), yoke = y > 1.235 ? 1.0 : 0.88;
      return new THREE.Color(zip ? 0x26282c : c).multiplyScalar((0.80 + 0.20 * ny + fold) * yoke * (seam || pocket ? 0.62 : 1));
    }
  });
  // collar / folded hood at nape
  b.loft([
    { p: [0, 1.455, -0.055], rx: 0.115, ry: 0.078 },
    { p: [0, 1.495, -0.065], rx: 0.102, ry: 0.072 },
    { p: [0, 1.525, -0.048], rx: 0.082, ry: 0.052 }
  ], 10, { c: 0x2a2e35, attrs: at(0, 1) });
  // neck + sculpted oval head with jaw/chin/brow contour (not a raw ball with pasted shapes)
  b.cyl(0.052, 0.060, 0.11, 8, [0, 1.515, -0.004], [0.06, 0, 0], { c: skin, attrs: at(0, 0) });
  b.loft([
    { p: [0, 1.542, 0.032], rx: 0.036, ry: 0.036 },
    { p: [0, 1.568, 0.026], rx: 0.060, ry: 0.072 },
    { p: [0, 1.608, 0.014], rx: 0.074, ry: 0.088 },
    { p: [0, 1.652, 0.006], rx: 0.078, ry: 0.094 },
    { p: [0, 1.696, -0.002], rx: 0.072, ry: 0.088 },
    { p: [0, 1.728, -0.008], rx: 0.046, ry: 0.056 }
  ], 14, {
    attrs: at(3, 0),
    c: (x, y, z) => {
      if (y > 1.676 || (z < -0.010 && y > 1.575)) return 0x1a1512; // hair cap & back hair
      if (z > 0.065 && y > 1.632 && y < 1.650 && Math.abs(x) > 0.015 && Math.abs(x) < 0.048) return 0x3b2a20; // subtle shaded eye-brow socket
      if (z > 0.070 && y > 1.572 && y < 1.584 && Math.abs(x) < 0.019) return 0x8f5948; // soft natural lip tone
      return skin;
    }
  });
  // sculpted nose ridge + ears
  b.loft([{ p: [0, 1.644, 0.092], rx: 0.009, ry: 0.009 }, { p: [0, 1.616, 0.106], rx: 0.013, ry: 0.013 }, { p: [0, 1.604, 0.096], rx: 0.011, ry: 0.009 }], 6, { c: skin, attrs: at(3, 0) });
  for (const s of [1, -1]) b.sphere(1, 6, 5, [s * 0.077, 1.622, 0.002], [0.012, 0.024, 0.016], { c: skin, attrs: at(3, 0) });
  // backpacks, sunglasses, hats, camera, marshal gear
  if (kind < 3) {
    if (kind !== 1) {
      b.loft([{ p: [0, 0.96, -0.165], rx: 0.112, ry: 0.055 }, { p: [0, 1.04, -0.185], rx: 0.142, ry: 0.088 }, { p: [0, 1.21, -0.188], rx: 0.140, ry: 0.088 }, { p: [0, 1.37, -0.162], rx: 0.118, ry: 0.060 }, { p: [0, 1.43, -0.135], rx: 0.078, ry: 0.032 }], 12, { c: 0x222e38, attrs: at(0, 0) });
      for (const s of [1, -1]) b.loft([{ p: [s * 0.098, 1.445, -0.04], rx: 0.020, ry: 0.007 }, { p: [s * 0.104, 1.418, 0.066], rx: 0.020, ry: 0.007 }, { p: [s * 0.110, 1.33, 0.112], rx: 0.019, ry: 0.006 }, { p: [s * 0.122, 1.20, 0.118], rx: 0.016, ry: 0.006 }, { p: [s * 0.146, 1.10, 0.080], rx: 0.012, ry: 0.006 }], 6, { c: 0x3a4650, attrs: at(0, 0) });
    }
    // knit beanie on kind 0
    if (kind === 0) { b.sphere(1, 12, 7, [0, 1.682, -0.008], [0.084, 0.072, 0.098], { c: 0x2e3a46, attrs: at(3, 0) }); }
  }
  if (kind === 1) {
    // rally baseball cap + alpine sunglasses
    b.sphere(1, 12, 7, [0, 1.676, 0.002], [0.086, 0.068, 0.100], { c: 0xb03024, attrs: at(3, 0) });
    b.loft([{ p: [0, 1.672, 0.068], rx: 0.074, ry: 0.008 }, { p: [0, 1.662, 0.145], rx: 0.062, ry: 0.006 }], 10, { c: 0xb03024, attrs: at(3, 0) });
    b.box(0.115, 0.026, 0.016, [0, 1.638, 0.094], [0, 0, 0], { c: 0x16181c, attrs: at(3, 0) });
  }
  if (kind === 2) {
    // photographer/spectator holding phone/camera + knit cap
    b.box(0.088, 0.145, 0.014, [-0.18, 0.78, 0.16], [0, 0, 0], { c: 0x12151a, attrs: at(2, 0, -0.196, 1.368) });
    b.sphere(1, 12, 7, [0, 1.680, -0.005], [0.086, 0.076, 0.098], { c: 0x3b4856, attrs: at(3, 0) });
  }
  if (kind === 3) {
    // rally marshal: proper hi-vis safety vest wrapped cleanly outside the jacket torso, safety cap, angled fluttering flag
    b.loft([[0.85, 0.208, 0.148], [0.95, 0.184, 0.136], [1.01, 0.184, 0.138], [1.11, 0.194, 0.148], [1.17, 0.204, 0.156], [1.26, 0.214, 0.158], [1.35, 0.232, 0.148], [1.42, 0.196, 0.118]].map(([y, rx, ry]) => ({ p: [0, y, 0.008], rx, ry })), 16, { c: 0xee6210, attrs: at(0, 0), cf: (x, y, z, c, nx, ny) => new THREE.Color(((y > 1.11 && y < 1.165) || (y > 0.945 && y < 1.005)) ? 0xe4e8d8 : c).multiplyScalar(0.84 + 0.16 * ny), capStart: false, capEnd: false });
    b.sphere(1, 12, 7, [0, 1.678, 0.002], [0.086, 0.070, 0.100], { c: 0x1c2530, attrs: at(3, 0) });
    b.loft([{ p: [0, 1.674, 0.068], rx: 0.074, ry: 0.008 }, { p: [0, 1.664, 0.145], rx: 0.060, ry: 0.006 }], 10, { c: 0x1c2530, attrs: at(3, 0) });
    // angled flagpole gripped in right hand (part=2, pivot [-0.196, 1.368]): rises forward-up from hand so arm swings naturally
    const hx = -0.242, hy = 0.775, hz = 0.145;
    b.rod([hx, hy - 0.08, hz - 0.04], [hx - 0.04, hy - 0.78, hz + 0.36], 0.011, 0.009, 6, { c: 0xd8d2c6, attrs: at(2, 0, -0.196, 1.368) });
    // naturally draped & rippling yellow safety flag (vertices offset in wave)
    const fg = new THREE.PlaneGeometry(0.48, 0.36, 7, 4), fp = fg.attributes.position;
    for (let i = 0; i < fp.count; i++) { const u = (fp.getX(i) + 0.24) / 0.48, v = fp.getY(i); fp.setZ(i, Math.sin(u * 4.5 + v * 2.5) * 0.045 * u); fp.setY(i, v - u * u * 0.055); }
    fg.computeVertexNormals();
    b.add(fg, { m: mat([hx - 0.27, hy - 0.56, hz + 0.27], [0.38, 0.12, 0.08]), c: 0xf0be18, attrs: at(2, 3, -0.196, 1.368) });
    b.add(fg, { m: mat([hx - 0.27, hy - 0.56, hz + 0.264], [0.38, Math.PI + 0.12, -0.08]), c: 0xf0be18, attrs: at(2, 3, -0.196, 1.368) });
  }
  return b.build();
}
const personVert = (sh) => {
  sh.uniforms.uTime = U.uTime; sh.uniforms.uCarPos = U.uCarPos;
  sh.vertexShader = rep(sh.vertexShader, '#include <common>', '#include <common>\nattribute vec4 aB;uniform float uTime;uniform vec3 uCarPos;');
  sh.vertexShader = rep(sh.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
   {vec3 o=instanceMatrix[3].xyz;float sd=fract(sin(dot(floor(o.xz*10.),vec2(12.989,78.233)))*43758.5453),sd2=fract(sd*19.37),dc=distance(o,uCarPos),ex=smoothstep(95.,24.,dc),t=uTime*(4.6+sd*2.6)+sd*50.;
    float idle=sin(uTime*(.65+sd*.55)+sd*30.);
    // individual torso lean & subtle yaw twist so neighbouring spectators never look cloned
    float lean=(sd2-.5)*.09*max(0.,transformed.y-.82);
    transformed.z+=lean;
    float twist=(sd-.5)*.34*smoothstep(.82,1.38,transformed.y);
    if(aB.x>2.5){twist*=1.4;twist+=.16*sin(uTime*.8+sd*25.);} // head looks around naturally
    {float ct=cos(twist),st=sin(twist);transformed.xz=vec2(transformed.x*ct+transformed.z*st,-transformed.x*st+transformed.z*ct);}
    if(aB.x>.5&&aB.x<2.5){float s=aB.x<1.5?1.:-1.;vec2 pv=aB.zw;float ps=fract(sd*7.31),bend=.26,inw=.05,raise=.05;
     float sidePick=sd2>.5?1.:-1.; // half wave with left hand, half with right!
     if(ps<.20){raise=mix(.10,.46,ex);bend=mix(.45,1.65,ex);inw=mix(.12,.52+.14*sin(t*2.5),ex);}                  // applauds
     else if(ps<.36){raise=mix(.08,2.45+.28*sin(t+s*1.2),ex);bend=mix(.28,.45,ex);inw=-.22*ex;}                  // both arms cheering
     else if(ps<.56){bool act=s*sidePick>0.;raise=act?mix(.12,2.35+.32*sin(t*1.35),ex):.08;bend=act?.55:.42;inw=act?-.16*ex:.12;} // one-arm wave (varied hand)
     else if(ps<.78){raise=.14;bend=1.68;inw=.58;}                                                                // arms folded comfortably
     else if(ps<.90){raise=-.10;bend=.68;inw=.22;}                                                                // hands in pockets / on hips
     else{bool act=s*sidePick>0.;raise=act?mix(.18,1.38,ex):.06;bend=act?.24:.85;inw=act?-.18*ex:.42;}            // pointing / tracking car
     raise+=.04*idle;
     ${'#ifdef PHONE'}
     bool ph=s<0.;raise=ph?mix(.42,1.26,ex):mix(.12,1.08,ex*step(.45,ps));bend=ph?1.15:mix(.42,1.12,ex*step(.45,ps));inw=ph?.36:.34*step(.45,ps);
     ${'#endif'}
     ${'#ifdef FLAG'}
     raise=s<0.?mix(1.75,2.25+.34*sin(uTime*5.2+sd*8.),ex):.08;bend=s<0.?0.28:.42;inw=s<0.?-.12:.14;
     ${'#endif'}
     {float ey=transformed.y-pv.y+.28;if(ey<0.){float eb=bend*smoothstep(0.,-.05,ey),cb=cos(eb),sb=sin(eb);vec2 f=vec2(ey,transformed.z-.004);transformed.y=pv.y-.28+f.x*cb+f.y*sb;transformed.z=.004-f.x*sb+f.y*cb;}}
     float ca=cos(-raise),sa=sin(-raise);vec3 q=transformed-vec3(pv.x,pv.y,0.);q.yz=vec2(q.y*ca-q.z*sa,q.y*sa+q.z*ca);{float sp=-s*inw*(ps<.20||ps>=.56?1.:0.),lift=ps>=.20&&ps<.56?-s*inw:0.;q.xz=vec2(q.x*cos(sp)+q.z*sin(sp),-q.x*sin(sp)+q.z*cos(sp));q.xy=vec2(q.x*cos(lift)-q.y*sin(lift),q.x*sin(lift)+q.y*cos(lift));}transformed=vec3(pv.x,pv.y,0.)+q;}
    if(aB.y>2.5)transformed.z+=.07*sin(uTime*9.5+position.x*15.+position.y*6.);
    transformed.y+=ex*step(.60,sd)*abs(sin(t*.72))*.08;
    transformed.x+=idle*.014*transformed.y;transformed.z+=.018*sin(uTime*.9+sd*20.)*transformed.y;
    transformed.z-=clamp(8.-dc,0.,3.2)+.10*ex; /* step back from the car */
    if(dc<2.3)transformed=vec3(0.,-99.,0.);}`);
};

function tex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const BOARDS = [['#0d3b8c', '#ffffff', '巴音布鲁克拉力赛', 'BAYANBULAK RALLY'], ['#f4f4f0', '#c9211e', '天鹅湖', 'SWAN LAKE TYRES'], ['#c9211e', '#ffffff', '独库公路 G217', MAP.board], ['#101418', '#ffb020', '开都河石油', 'KAIDU OIL'], ['#0e7a5a', '#ffffff', '雪岭云杉', 'SPRUCE SUSPENSION'], ['#ffb81c', '#14181e', '天山电台', 'TIANSHAN FM 101.7'], ['#ffffff', '#0d3b8c', '巴音布鲁克拉力赛', 'BAYANBULAK RALLY'], ['#23344a', '#8fd0ff', '冰川之水', 'GLACIER SPRING WATER']];

export class EventDressing {
  constructor(ctx, road, sat, ground, Q) {
    this.ctx = ctx; this.group = new THREE.Group(); this.group.name = 'event'; this.ground = ground;
    const W = ctx.world, T = W.track, o = {}, people = [], posts = [], boards = [], tapes = [];
    // ---- where the crowds stand: outside of the tightest bends, both ends of every stage
    const spots = []; const ds = T.ds, inTun = (s) => s > T.tunnel[0] - 40 && s < T.tunnel[1] + 40;
    const cand = []; for (let i = 20; i < T.n - 20; i++) { const k = Math.abs(T.k[i]); if (k > MAP.crowdK && k >= Math.abs(T.k[i - 1]) && k > Math.abs(T.k[i + 1]) && !inTun(i * ds)) cand.push([k, i * ds]); }
    cand.sort((a, b) => b[0] - a[0]); for (const [k, s] of cand) if (spots.length < 24 && !spots.some((q) => Math.abs(q.s - s) < 170)) spots.push({ s, n: 22 + Math.round(k * 260), len: 46 });
    const ends = [...new Set(ctx.STAGES.flatMap((g) => [g.from, g.to]))]; for (const s of ends) if (!inTun(s)) spots.push({ s: clamp(s, 30, T.length - 30), n: 56, len: 70, both: true });
    const col = [0xb8231c, 0x1c4fa8, 0xe2a21a, 0x1f6b48, 0x20242c, 0xd8d6cf, 0x5a2f7a, 0xd4571b, 0x2f8fb0, 0x6d2b2b]
      .map((c) => { const q = new THREE.Color(c), l = q.r * .3 + q.g * .55 + q.b * .15; return q.lerp(new THREE.Color(l, l, l), .30).multiplyScalar(.82); }); // washed outdoor cloth, not toy plastic
    for (const sp of spots) {
      const R = cellRng(Math.round(sp.s), 5, 811); W.sample(sp.s, o); const out = -Math.sign(o.k) || 1;
      for (const side of sp.both ? [1, -1] : [out]) {
        const rows = []; // taped line
        for (let a = -sp.len / 2; a <= sp.len / 2; a += 4) { W.sample(sp.s + a, o); const e = o.hw + 1.15 + 1.5, x = o.x + o.nx * side * e, z = o.z + o.nz * side * e, p = ground.probe(x, z); rows.push(p.blocked || Math.abs(p.y - o.y) > 1.6 || road.clearance(x, z, p.y, 20) < 1.1 ? null : { x, z, y: p.y, yaw: Math.atan2(-o.nx * side, -o.nz * side) }); }
        for (let i = 0; i < rows.length; i++) { const p = rows[i]; if (!p) continue; p.id = posts.length; posts.push(p); const q = rows[i - 1]; if (q) tapes.push({ a: q.id, b: p.id }); }
        const n = Math.round(sp.n * Q.people * (sp.both ? 0.6 : 1));
        for (let i = 0; i < n * 3 && people.length < 1500 && rows.placed !== n; i++) {
          const a = (R() + R() - 1) * sp.len * 0.52; W.sample(sp.s + a, o); const d = o.hw + 1.15 + 2.6 + Math.pow(R(), 2.1) * 7, x = o.x + o.nx * side * d, z = o.z + o.nz * side * d, p = ground.probe(x, z);
          if (p.blocked || p.gap < 2.4 || ground.slope(x, z, 0.8) > 0.85) continue; if (people.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 0.4)) continue;
          people.push({ x, z, y: p.y - 0.02, yaw: Math.atan2(-o.nx * side, -o.nz * side) + (R() - 0.5) * 1.15, s: 0.90 + R() * 0.13, w: 0.86 + R() * 0.24, k: R() < 0.42 ? 0 : R() < 0.5 ? 1 : 2, color: col[(R() * col.length) | 0], r: 230 * Q.dist }); rows.placed = (rows.placed || 0) + 1;
        }
        // marshal and boards
        W.sample(sp.s - sp.len / 2 - 6, o); let d = o.hw + 1.15 + 2.2, x = o.x + o.nx * side * d, z = o.z + o.nz * side * d, p = ground.probe(x, z);
        if (!p.blocked && Math.abs(p.y - o.y) < 2.5) people.push({ x, z, y: p.y - 0.02, yaw: Math.atan2(-o.nx * side, -o.nz * side) - side * 0.5, s: 1.02, k: 3, color: new THREE.Color(0x2a2f38), r: 260 * Q.dist });
        const nb = sp.both ? 9 : 5; for (let i = 0; i < nb; i++) { W.sample(sp.s + (i - (nb - 1) / 2) * 3.25 + (sp.both ? 0 : 0), o); d = o.hw + 1.15 + 1.9; x = o.x + o.nx * side * d; z = o.z + o.nz * side * d; p = ground.probe(x, z); if (p.blocked || Math.abs(p.y - o.y) > 1.3) continue; if (W.colliders.query(x, z, 0.4).some((c) => c.type !== 'tree' && c.type !== 'tape' && c.kind === 'circle')) continue; boards.push({ x, z, y: p.y, yaw: Math.atan2(-o.nx * side, -o.nz * side), c: (i + Math.round(sp.s)) % BOARDS.length }); }
      }
    }
    this._people(people, Q); this._fence(posts, tapes); this._boards(boards);
    this.stats = { people: people.length, posts: posts.length, boards: boards.length };
    for (const g of ctx.STAGES) for (const [s, fin] of [[g.from + 9, 0], [g.to, 1]]) if (!(this.arches ||= []).some((a) => Math.abs(a - s) < 25) && !inTun(s)) { this.arches.push(s); this._arch(s, fin); }
    this._camps(sat, road); this._heli(); this._eagles();
  }
  _people(list, Q) {
    const mats = [0, 1, 2, 3].map((k) => { const d = k === 2 ? { PHONE: '' } : k === 3 ? { FLAG: '' } : {}, m = std({ vertexColors: true, roughness: 0.86, envMapIntensity: 0.8 }, { snow: 0.5, wet: 0.5, snowUp: 0.8 }), dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.defines = { ...m.defines, ...d }; dm.defines = { ...dm.defines, ...d };
      patch(m, 'person', (sh) => { personVert(sh); sh.vertexShader = rep(sh.vertexShader, '#include <color_vertex>', `vColor=vec4(color,1.);{float sd=fract(sin(dot(instanceMatrix[3].xz,vec2(3.1,7.7)))*437.5);if(aB.y>.5&&aB.y<1.5)vColor.rgb*=instanceColor;else if(aB.y>1.5&&aB.y<2.5)vColor.rgb*=mix(vec3(.022,.03,.055),vec3(.13,.11,.085),sd);}`).replace('vColor=vec4(color,1.);', 'vColor=vec4(color.rgb,1.);\n'); }); patch(dm, 'personD', personVert); return [m, dm]; });
    this.crowd = [0, 1, 2, 3].map((k) => { const s = new Stream(list.filter((p) => p.k === k).map((p) => ({ ...p, k: 0, f: 150 })), [person(k)], mats[k][0], { max: 170, step: 10, cell: 64, farGeos: [person(k, 0.5)] }); s.meshes.forEach((m, i) => { m.customDepthMaterial = mats[k][1]; m.castShadow = Q.shadows && !i; m.receiveShadow = true; this.group.add(m); }); return s; });
  }
  _fence(posts, tapes) {
    const W = this.ctx.world, g = new Builder(); g.cyl(0.022, 0.03, 1.15, 6, [0, 0.5, 0], [0, 0, 0], { c: 0xcfc6b0 }); g.cyl(0.025, 0.025, 0.12, 6, [0, 1.0, 0], [0, 0, 0], { c: 0xc9211e });
    this.posts = this._tumble(posts, g.build(), std({ vertexColors: true, roughness: 0.8 }), 'tape', 6, 0.05, 1.05);
    const t = tex(128, 16, (c, w, h) => { c.fillStyle = '#f4f2ec'; c.fillRect(0, 0, w, h); c.fillStyle = '#d01f1b'; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 + 16, 0); c.lineTo(i * 32 + 24, h); c.lineTo(i * 32 + 8, h); c.fill(); } }); t.wrapS = THREE.RepeatWrapping;
    const n = 6, N = tapes.length, pos = new Float32Array(N * (n + 1) * 6), uv = new Float32Array(N * (n + 1) * 4), idx = []; tapes.forEach((q, k) => { const a = posts[q.a], b = posts[q.b], L = Math.hypot(a.x - b.x, a.z - b.z); for (let i = 0; i <= n; i++) { const u = i / n, sag = 0.22 * 4 * u * (1 - u), v = k * (n + 1) * 2 + i * 2; for (const h of [0, 1]) { pos.set([lerp(a.x, b.x, u), lerp(a.y, b.y, u) + 1.0 - sag + h * 0.07, lerp(a.z, b.z, u)], (v + h) * 3); uv.set([u * L * 1.4, h], (v + h) * 2); } if (i < n) idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); } });
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); tg.setIndex(idx); tg.computeVertexNormals();
    const tm = std({ map: t, side: THREE.DoubleSide, roughness: 0.5 }); patch(tm, 'tape', (sh) => { sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind; sh.vertexShader = rep(sh.vertexShader, '#include <common>', '#include <common>\nuniform float uTime;uniform vec2 uWind;'); sh.vertexShader = rep(sh.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\n{float w=min(length(uWind)*.012,.12),e=sin(uv.x*.56*3.14159);transformed.xz+=w*vec2(sin(uTime*7.+position.x*3.),cos(uTime*6.+position.z*3.));}'); });
    const tapeMesh = new THREE.Mesh(tg, tm); tapeMesh.frustumCulled = false; tapeMesh.receiveShadow = true; this.group.add(tapeMesh);
    this.posts.onBreak = (i) => { tapes.forEach((q, k) => { if (q.a === i || q.b === i) { const v = k * (n + 1) * 6; for (let j = 0; j < (n + 1) * 2; j++) pos[v + j * 3 + 1] = posts[q.a].y + 0.03 + (j & 1) * 0.02; } }); tg.attributes.position.needsUpdate = true; };
  }
  _boards(list) {
    const t = tex(1024, 1024, (c, w, h) => BOARDS.forEach(([bg, fg, a, b], i) => { const x = (i % 2) * 512, y = (i >> 1) * 256; c.fillStyle = bg; c.fillRect(x, y, 512, 256); c.fillStyle = fg; c.textAlign = 'center'; c.font = `900 ${a.length > 6 ? 56 : 84}px ${FONT}`; c.fillText(a, x + 256, y + 128, 480); c.font = `700 34px ${FONT}`; c.fillText(b, x + 256, y + 196, 470); c.globalAlpha = 0.9; c.fillRect(x + 16, y + 222, 480, 6); c.globalAlpha = 1; }));
    const b = new Builder({ aF: 1 }); const pl = new THREE.PlaneGeometry(3, 0.92, 8, 2); b.add(pl, { m: mat([0, 0.6, 0.02], [-0.06, 0, 0]), uv: true, attrs: { aF: 1 } }); b.add(pl, { m: mat([0, 0.6, 0.012], [-0.06, Math.PI, 0]), uv: true, attrs: { aF: 1 } }); for (const s of [-1, 1]) b.rod([s * 1.48, -0.1, 0], [s * 1.48, 1.08, -0.02], 0.018, 0.018, 6, { c: 0x9a9da0, attrs: { aF: 0 } }); b.rod([-1.48, 1.07, -0.02], [1.48, 1.07, -0.02], 0.014, 0.014, 6, { c: 0x9a9da0, attrs: { aF: 0 } });
    const g = b.build(); const cell = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, list.length)), 1); list.forEach((q, i) => cell.setX(i, q.c)); g.setAttribute('iC', cell);
    const m = std({ map: t, vertexColors: true, roughness: 0.6 }); patch(m, 'boards', (sh) => { sh.vertexShader = rep(sh.vertexShader, '#include <common>', '#include <common>\nattribute float iC,aF;varying float vF;'); sh.vertexShader = rep(sh.vertexShader, '#include <uv_vertex>', '#include <uv_vertex>\nvF=aF;vMapUv=vec2((uv.x+mod(iC,2.))*.5,1.-(floor(iC*.5)+1.-uv.y)*.25);'); sh.fragmentShader = rep(sh.fragmentShader, '#include <common>', '#include <common>\nvarying float vF;'); sh.fragmentShader = rep(sh.fragmentShader, '#include <map_fragment>', '{vec4 tc=texture2D(map,vMapUv);if(vF>.5)diffuseColor.rgb*=tc.rgb;}'); });
    this.boards = this._tumble(list, g, m, 'banner', 30, 0.2, 1.1, 1.45);
  }
  /** instanced breakable set: collider(s) + simple rigid tumble */
  _tumble(list, geo, mat, type, mass, r, h, half = 0) {
    const W = this.ctx.world, mesh = new Cells(geo, mat, list.map((q) => new THREE.Matrix4().makeTranslation(q.x, q.y, q.z)), { name: type, range: 900 }); mesh.instanceMatrix = {}; this.group.add(mesh.group); (this.cells ||= []).push(mesh);
    const T = { list, mesh, act: [], onBreak: null };
    list.forEach((q, i) => { q.q0 = new THREE.Quaternion().setFromAxisAngle(Y, q.yaw); mesh.setMatrixAt(i, M.compose(P.set(q.x, q.y, q.z), q.q0, S1)); const cx = Math.cos(q.yaw) * half, cz = -Math.sin(q.yaw) * half; q.col = half ? W.colliders.wall(q.x - cx, q.z - cz, q.x + cx, q.z + cz, q.y - 0.4, q.y + h, { type, mass, t: 0.05 }) : W.colliders.circle(q.x, q.z, r, q.y - 0.4, q.y + h, { type, mass }); q.col.ref = [T, i]; });
    (this.sets ||= []).push(T); return T;
  }
  break_(T, i, vel) { const q = T.list[i]; if (q.broken) return; q.broken = true; const sp = Math.hypot(vel.x, vel.z); T.act.push({ i, p: new THREE.Vector3(q.x, q.y, q.z), q: q.q0.clone(), v: new THREE.Vector3(vel.x * 0.7, 2 + Math.min(4, sp * 0.13), vel.z * 0.7), ax: new THREE.Vector3(vel.z, 0, -vel.x).normalize(), w: 3 + Math.min(9, sp * 0.3), t: 0 }); T.onBreak?.(i); }
  restore() { for (const T of this.sets) for (let i = 0; i < T.list.length; i++) { const q = T.list[i]; if (q.broken) { q.broken = false; q.col.dead = false; T.mesh.setMatrixAt(i, M.compose(P.set(q.x, q.y, q.z), q.q0, S1)); T.mesh.instanceMatrix.needsUpdate = true; T.act.length = 0; } } }
  _arch(s, fin) {
    const W = this.ctx.world, o = W.sample(s, {}), half = o.hw + 2.1, H = 6.1, g = new Builder(), ring = [], r = 0.62; const y0 = (x) => this.ground.y(o.x + o.nx * x, o.z + o.nz * x) - o.y, yl = y0(-half), yr = y0(half), cA = fin ? 0xc9211e : 0x0d3b8c;
    ring.push([-half, yl - 0.2, 0]); for (let i = 1; i <= 3; i++) ring.push([-half, lerp(yl, H - 1.7, i / 3), 0]); for (let i = 1; i <= 5; i++) { const a = i / 5 * Math.PI / 2; ring.push([-half + 1.7 * (1 - Math.cos(a)), H - 1.7 + 1.7 * Math.sin(a), 0]); } for (let i = 1; i < 6; i++) ring.push([lerp(-half + 1.7, half - 1.7, i / 6), H, 0]); for (let i = 5; i >= 1; i--) { const a = i / 5 * Math.PI / 2; ring.push([half - 1.7 * (1 - Math.cos(a)), H - 1.7 + 1.7 * Math.sin(a), 0]); } for (let i = 3; i >= 1; i--) ring.push([half, lerp(yr, H - 1.7, i / 3), 0]); ring.push([half, yr - 0.2, 0]);
    g.loft(ring.map((p) => ({ p, rx: r, ry: r })), 18, { side: [0, 0, 1], c: cA });
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(o.nx, 0, o.nz), Y, new THREE.Vector3(o.tx, 0, o.tz)); if (basis.determinant() < 0) basis.makeBasis(new THREE.Vector3(o.nx, 0, o.nz), Y, new THREE.Vector3(-o.tx, 0, -o.tz)); basis.setPosition(o.x, o.y, o.z);
    const mesh = new THREE.Mesh(g.build(), std({ vertexColors: true, roughness: 0.42, envMapIntensity: 1 })); mesh.applyMatrix4(basis); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh);
    const bw = half * 2 - 3.2, bt = tex(1024, 160, (c, w, h) => { c.fillStyle = fin ? '#c9211e' : '#0d3b8c'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 96px ${FONT}`; c.fillText(fin ? '终点  FINISH' : '发车  START', w / 2, 62); c.font = `700 34px ${FONT}`; c.fillText('巴音布鲁克拉力赛  BAYANBULAK RALLY · G217', w / 2, 134, w - 60); if (fin) for (let i = 0; i < 40; i++) for (let j = 0; j < 4; j++) if ((i + j) & 1) for (const e of [0, 1]) c.fillRect(e ? w - 90 + (i % 4) * 22 : (i % 4) * 22, j * 22 + 30, 22, 22); });
    for (const f of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(bw, 1.35), std({ map: bt, roughness: 0.55 })); m.position.set(0, H - 1.02, f * 0.32); if (f < 0) m.rotation.y = Math.PI; m.updateMatrix(); m.matrix.premultiply(basis); m.matrix.decompose(m.position, m.quaternion, m.scale); m.castShadow = true; this.group.add(m); }
    for (const x of [-half, half]) W.colliders.circle(o.x + o.nx * x, o.z + o.nz * x, r, o.y - 2, o.y + 5, { type: 'block' });
  }
  _camps(sat, road) {
    const W = this.ctx.world, T = W.track, o = {}, sites = []; let last = -900;
    for (let s = 500; s < T.length - 300 && sites.length < 5; s += 60) { if (s - last < 1500 || (s > T.tunnel[0] - 200 && s < T.tunnel[1] + 200)) continue; W.sample(s, o); for (const side of [1, -1]) for (const d of [26, 38, 54]) { const x = o.x + o.nx * side * d, z = o.z + o.nz * side * d; if (s - last < 1500 || this.ground.slope(x, z, 7) > 0.2 || road.clearance(x, z, null, 40) < 14) continue; const near = Math.abs(W.heightAt(x, z) - o.y); if (near > 14) continue; sites.push([x, z, side]); last = s; } }
    const b = new Builder(), felt = 0xe9e4d6; const wall = 1.55, R0 = 2.7; b.loft([{ p: [0, -0.4, 0], rx: R0, ry: R0 }, { p: [0, 0.02, 0], rx: R0, ry: R0 }, { p: [0, 1.2, 0], rx: R0 * 1.004, ry: R0 * 1.004 }, { p: [0, 1.24, 0], rx: R0 * 1.012, ry: R0 * 1.012 }, { p: [0, 1.5, 0], rx: R0 * 1.012, ry: R0 * 1.012 }, { p: [0, wall, 0], rx: R0 * 1.01, ry: R0 * 1.01 }, { p: [0, wall + 0.05, 0], rx: R0 * 1.05, ry: R0 * 1.05 }, { p: [0, 2.3, 0], rx: 1.75, ry: 1.75 }, { p: [0, 2.75, 0], rx: 0.95, ry: 0.95 }, { p: [0, 2.95, 0], rx: 0.5, ry: 0.5 }], 120, { side: [1, 0, 0], c: felt, cf: (x, y, z, c) => { const a = Math.atan2(z, x), band = (y > 1.22 && y < 1.52) ? (Math.sin(a * 15) > 0 ? 0x2b5fa8 : 0xe9e4d6) : c; return new THREE.Color(band).multiplyScalar(0.86 + 0.1 * Math.sin(a * 36) * (y < wall ? 0.4 : 0.15) - (y < 0.25 ? 0.18 : 0)); } });
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, c = Math.cos(a), s = Math.sin(a); b.rod([c * 0.52, 2.96, s * 0.52], [c * R0 * 1.06, wall + 0.04, s * R0 * 1.06], 0.014, 0.014, 4, { c: 0x8c6a3c }); } for (const y of [0.45, 0.95]) b.add(new THREE.TorusGeometry(R0 * 1.012, 0.018, 5, 40), { m: mat([0, y, 0], [Math.PI / 2, 0, 0]), c: 0x8c6a3c });
    b.box(0.95, 1.5, 0.14, [0, 0.76, R0 * 0.985], [0, 0, 0], { c: 0xa8401c }); b.box(0.78, 1.32, 0.05, [0, 0.74, R0 * 0.985 + 0.07], [0, 0, 0], { c: (x, y) => (Math.abs(x) < 0.02 ? 0x3a1408 : 0xd8762c) }); b.cyl(0.07, 0.07, 1.1, 8, [0.35, 3.2, 0.1], [0, 0, 0], { c: 0x2c2a28 });
    const geo = b.build(), list = [], smoke = [];
    for (const [x, z, side] of sites) { const R = cellRng(Math.round(x), Math.round(z), 66), n = 2 + ((R() * 3) | 0); for (let i = 0; i < n; i++) { const a = R() * 6.28, d = i ? 7 + R() * 7 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (road.clearance(px, pz, null, 30) < 9 || list.some((q) => Math.hypot(q[0] - px, q[1] - pz) < 7) || this.ground.slope(px, pz, 3) > 0.3) continue; const y = Math.min(this.ground.y(px, pz), this.ground.y(px + 2.5, pz), this.ground.y(px - 2.5, pz), this.ground.y(px, pz + 2.5), this.ground.y(px, pz - 2.5)) + 0.12; list.push([px, pz, y, R() * 6.28]); W.colliders.circle(px, pz, R0 + 0.05, y - 1, y + 3, { type: 'block' }); if (i < 2) smoke.push(new THREE.Vector3(px + 0.35, y + 3.8, pz)); } }
    const m = new Cells(geo, std({ vertexColors: true, roughness: 0.95 }), list.map(([x, z, y, yaw]) => new THREE.Matrix4().compose(P.set(x, y, z), Qt.setFromAxisAngle(Y, yaw), S1)), { name: 'yurts', range: 2600, shadow: 260 }); this.group.add(m.group); (this.cells ||= []).push(m); this.stats.yurts = list.length;
    // stove smoke: soft rising puffs
    const N = 14, pg = new THREE.InstancedBufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); pg.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(Math.max(1, smoke.length * N) * 4); smoke.forEach((p, i) => { for (let j = 0; j < N; j++) a.set([p.x, p.y, p.z, j / N + i * 0.31], (i * N + j) * 4); }); pg.setAttribute('iS', new THREE.InstancedBufferAttribute(a, 4)); pg.instanceCount = smoke.length * N;
    const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: U.uTime, uWind: U.uWind, uSunColor: U.uSunColor, uK: { value: 1 } }, vertexShader: `attribute vec4 iS;uniform float uTime;uniform vec2 uWind;varying vec2 vQ;varying float vA;\n#include <fog_pars_vertex>\nvoid main(){float t=fract(uTime*.075+iS.w);vec3 c=iS.xyz+vec3(uWind.x*.55*t*t*9.,t*7.5,uWind.y*.55*t*t*9.);c.xz+=.35*t*vec2(sin(iS.w*40.+t*6.),cos(iS.w*31.+t*5.));vQ=position.xy;vA=smoothstep(0.,.08,t)*pow(1.-t,1.6);vec4 mvPosition=viewMatrix*vec4(c,1.);mvPosition.xy+=position.xy*(.16+t*1.5);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`, fragmentShader: `varying vec2 vQ;varying float vA;uniform float uK;\n#include <common>\n#include <fog_pars_fragment>\nvoid main(){float r=length(vQ);float a=vA*.34*pow(max(0.,1.-r),1.4);gl_FragColor=vec4(vec3(.62,.64,.68)*uK,a);\n#include <fog_fragment>\n}` });
    this.smoke = sm; const sp = new THREE.Mesh(pg, sm); sp.frustumCulled = false; sp.renderOrder = 5; if (smoke.length) this.group.add(sp);
  }
  _heli() {
    const b = new Builder(), c1 = 0xd8dde2, c2 = 0xc9211e; b.loft([{ p: [0, -0.1, 2.15], rx: 0.18, ry: 0.16 }, { p: [0, 0, 1.75], rx: 0.6, ry: 0.55 }, { p: [0, 0.12, 0.9], rx: 0.82, ry: 0.85 }, { p: [0, 0.16, -0.2], rx: 0.8, ry: 0.86 }, { p: [0, 0.34, -1.1], rx: 0.5, ry: 0.52 }, { p: [0, 0.5, -1.9], rx: 0.2, ry: 0.22 }, { p: [0, 0.66, -5.1], rx: 0.1, ry: 0.11 }], 16, { side: [1, 0, 0], c: c1, cf: (x, y, z, c) => (z > 0.55 && y > -0.1 ? 0x0b1016 : y < -0.18 || (z < -2 && z > -3.4) ? c2 : c) });
    b.box(0.07, 1.25, 0.6, [0, 1.05, -5.1], [0.35, 0, 0], { c: c2 }); b.box(1.5, 0.05, 0.36, [0, 0.62, -4.3], [0, 0, 0], { c: c1 }); b.cyl(0.09, 0.13, 0.6, 8, [0, 1.2, 0], [0, 0, 0], { c: 0x333940 }); b.sphere(0.2, 10, 8, [0, -0.85, 1.55], null, { c: 0x15181c });
    for (const s of [1, -1]) { b.rod([s * 0.85, -1.2, -1.2], [s * 0.85, -1.2, 1.5], 0.04, 0.04, 6, { c: 0x4a4f55 }); for (const z of [-0.7, 0.8]) b.rod([s * 0.55, -0.55, z], [s * 0.85, -1.2, z], 0.03, 0.03, 5, { c: 0x4a4f55 }); }
    const h = this.heli = new THREE.Group(); const body = new THREE.Mesh(b.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.15 })); body.castShadow = true; h.add(body);
    const rb = new Builder(); for (let i = 0; i < 3; i++) rb.box(0.22, 0.025, 4.6, [Math.sin(i * 2.094) * 2.4, 1.52, Math.cos(i * 2.094) * 2.4], [0, i * 2.094, 0], { c: 0x22262a }); this.rotor = new THREE.Mesh(rb.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })); const disc = new THREE.Mesh(new THREE.CircleGeometry(4.7, 40).rotateX(-Math.PI / 2).translate(0, 1.53, 0), new THREE.MeshBasicMaterial({ color: 0x20262c, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false })); this.rotor.castShadow = true; h.add(this.rotor, disc); this.tail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.1, 0.09), new THREE.MeshStandardMaterial({ color: 0x22262a })); this.tail.position.set(0.13, 0.72, -5.15); h.add(this.tail); h.visible = false; this.hp = new THREE.Vector3(); this.hv = new THREE.Vector3(); this.group.add(h);
  }
  _eagles() {
    const g = new Builder({ aW: 1 }), c = 0x2a1d13, w = (x) => Math.abs(x) / 1; const v = [], nx = 7; for (const s of [1, -1]) for (let i = 0; i < nx; i++) { const x0 = i / nx, x1 = (i + 1) / nx, ch = (x) => 0.3 * (1 - x * x * 0.55), sw = (x) => 0.1 * x - 0.22 * x * x; v.push([s * x0, sw(x0) + ch(x0) / 2], [s * x1, sw(x1) + ch(x1) / 2], [s * x1, sw(x1) - ch(x1) / 2], [s * x0, sw(x0) + ch(x0) / 2], [s * x1, sw(x1) - ch(x1) / 2], [s * x0, sw(x0) - ch(x0) / 2]); } v.push([-0.05, 0.36], [0.05, 0.36], [0.06, -0.3], [-0.05, 0.36], [0.06, -0.3], [-0.06, -0.3], [-0.05, -0.25], [0.05, -0.25], [0.17, -0.55], [-0.05, -0.25], [0.17, -0.55], [-0.17, -0.55]);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap(([x, z]) => [x, 0, z]), 3)); pg.setAttribute('normal', new THREE.Float32BufferAttribute(v.flatMap(() => [0, 1, 0]), 3)); const m = new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.9 }); patch(m, 'eagle', (sh) => { sh.uniforms.uTime = U.uTime; sh.vertexShader = rep(sh.vertexShader, '#include <common>', '#include <common>\nuniform float uTime;'); sh.vertexShader = rep(sh.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\n{float a=abs(position.x),f=max(0.,sin(uTime*.35+instanceMatrix[0].x*5.)-.55)*2.2;transformed.y+=a*a*(.16+f*.5*sin(uTime*9.));}'); });
    this.birds = new THREE.InstancedMesh(pg, m, 5); this.birds.frustumCulled = false; this.group.add(this.birds); this.bc = new THREE.Vector3(1e9, 0, 0);
  }
  update(dt) {
    const { camera, car, env, game, world: W } = this.ctx, cp = camera.position, t = U.uTime.value;
    for (const s of this.crowd) s.update(cp); for (const c of this.cells || []) c.update(cp);
    for (const T of this.sets) {
      for (let k = T.act.length - 1; k >= 0; k--) { const a = T.act[k]; if (dt <= 0) break; a.t += dt; a.v.y -= 9.81 * dt; a.p.addScaledVector(a.v, dt); a.q.premultiply(Qt.setFromAxisAngle(a.ax, a.w * dt)); const g = this.ground.y(a.p.x, a.p.z) + 0.06; if (a.p.y < g) { a.p.y = g; a.v.y = Math.abs(a.v.y) * 0.3; a.v.x *= 0.55; a.v.z *= 0.55; a.w *= 0.55; if (a.t > 1 && a.v.length() < 0.8) T.act.splice(k, 1); } T.mesh.setMatrixAt(a.i, M.compose(a.p, a.q, S1)); T.mesh.instanceMatrix.needsUpdate = true; }
    }
    const day = clamp(env.sunDir.y * 3 + 0.25, 0.03, 1); this.smoke.uniforms.uK.value = day * (1 - env.cloud * 0.35);
    // helicopter shadows the race leader
    const fly = car && (game.mode === 'race' || game.mode === 'finish') && !car.tunnel && env.fog < 0.35 && env.snowfall < 0.6 && env.dust < 0.5 && env.night < 0.6; const h = this.heli;
    if (fly && dt > 0) {
      const tx = car.pos.x + Math.sin(t * 0.11) * 46 + car.vel.x * 0.8, tz = car.pos.z + Math.cos(t * 0.083) * 46 + car.vel.z * 0.8, ty = Math.max(W.heightAt(tx, tz) + 24, car.pos.y + 34 + 6 * Math.sin(t * 0.2)); if (!h.visible) { this.hp.set(tx + 120, ty + 40, tz); this.hv.set(0, 0, 0); h.visible = true; }
      P.set(tx, ty, tz).sub(this.hp).multiplyScalar(0.55).sub(this.hv).multiplyScalar(Math.min(1, dt * 1.6)); this.hv.add(P); this.hv.clampLength(0, 70); this.hp.addScaledVector(this.hv, dt); this.hp.y = Math.max(this.hp.y, W.heightAt(this.hp.x, this.hp.z) + 12);
      h.position.copy(this.hp); const sp = Math.hypot(this.hv.x, this.hv.z), yaw = sp > 6 ? Math.atan2(this.hv.x, this.hv.z) : Math.atan2(car.pos.x - this.hp.x, car.pos.z - this.hp.z); Qt.setFromAxisAngle(Y, yaw).multiply(Q2.setFromAxisAngle(P.set(1, 0, 0), Math.min(0.32, sp * 0.007))); h.quaternion.slerp(Qt, Math.min(1, dt * 1.5));
    } else if (!fly) h.visible = false;
    if (h.visible) { this.rotor.rotation.y = t * 38; this.tail.rotation.x = t * 60; }
    if (this.bc.distanceTo(cp) > 700) { this.bc.set(cp.x + 90, 0, cp.z + 120); this.bc.y = Math.max(cp.y, W.heightAt(this.bc.x, this.bc.z)) + 62; }
    this.birds.visible = env.night < 0.5 && env.rain < 0.4 && env.snowfall < 0.3; for (let i = 0; i < 5; i++) { const a = t * (0.16 + i * 0.013) + i * 1.9, r = 34 + i * 13; Qt.setFromAxisAngle(Y, -a).multiply(Q2.setFromAxisAngle(P.set(0, 0, 1), 0.38)); this.birds.setMatrixAt(i, M.compose(P.set(this.bc.x + Math.cos(a) * r, this.bc.y + i * 7 + Math.sin(t * 0.2 + i) * 4, this.bc.z + Math.sin(a) * r), Qt, S1)); } this.birds.instanceMatrix.needsUpdate = true;
  }
}
