// Nitrous on the road: a soap-powder carton from a 1960s supermarket shelf with a bottle standing in it. Printed in flat inks with coarse dots and
// a black outline, turning in steps of a twelfth of a second. Driving through one half fills the bottle; the car's drawn self runs over it from nose to tail.
import * as THREE from 'three';
import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const YEL = '#fff012', PNK = '#ff2f8a', CYN = '#12b5e6', INK = '#14101c', PAP = '#fff8e6', RED = '#f0281e', FT = 'Impact,"Arial Black",sans-serif';
export const FILL = .5, W = 1.02, H = .92, D = .66;
const POOL = 4, SEE = 170, BACK = 120; // seconds until a box returns on a free drive

/** where they stand: s and distance from the centre line. o: {from, to, dir} */
export function planCrates(world, from, to, rnd = Math.random) {
  const o = {}, dir = to < from ? -1 : 1, L = Math.abs(to - from), list = []; let q = 500 + 600 * rnd(), side = rnd() < .5 ? 1 : -1;
  while (q < L - 70) {
    let best = null; for (let i = 0; i < 9; i++) { const c = q + i * 14; if (c > L - 70) break; const k = Math.abs(world.sample(from + dir * c, o).k); if (!best || k < best.k) best = { q: c, k, hw: o.hw, kk: o.k }; if (k < 1 / 160) break; } if (!best) break;
    const wide = best.hw - 1.25, bend = Math.abs(best.kk) > 1 / 90, d = bend ? Math.sign(best.kk) * wide * (.15 + .45 * rnd()) : side * wide * (.25 + .75 * rnd()); side = rnd() < .7 ? -side : side;
    list.push({ s: from + dir * best.q, d, gone: 0, seed: rnd() }); q = best.q + 1700 + 1500 * rnd();
  }
  return list;
}

// ---- print
function burst(g, x, y, r0, r1, n, rot = 0, jag = .16) { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, r = i % 2 ? r0 : r1 * (1 - jag * ((i * 7) % 5) / 4); g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); }
function dots(g, x, y, w, h, step, col, f) { g.fillStyle = col; for (let j = 0, r = 0; j < h; j += step * .866, r++) for (let i = r % 2 ? step / 2 : 0; i < w; i += step) { const k = f(i / w, j / h); if (k > .04) { g.beginPath(); g.arc(x + i, y + j, step * .56 * Math.sqrt(k), 0, 7); g.fill(); } } }
function word(g, t, x, y, size, fill, { edge = INK, shadow = null, skew = -.12, rot = -.05, w = .17, max } = {}) { g.save(); g.translate(x, y); g.rotate(rot); g.transform(1, 0, skew, 1, 0, 0); g.font = `400 ${size}px ${FT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; if (max) { const m = g.measureText(t).width; if (m > max) g.scale(max / m, 1); } if (shadow) { g.fillStyle = g.strokeStyle = shadow; g.lineWidth = size * w; g.strokeText(t, size * .06, size * .08); g.fillText(t, size * .06, size * .08); } if (edge) { g.strokeStyle = edge; g.lineWidth = size * w; g.strokeText(t, 0, 0); } g.fillStyle = fill; g.fillText(t, 0, 0); g.restore(); }
/** 1024 x 1024: front (top left), back (top right), side (bottom left), lid and flaps (bottom right) */
function print() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), S = 512;
  const cell = (i, j, f) => { g.save(); g.beginPath(); g.rect(i * S, j * S, S, S); g.clip(); g.translate(i * S, j * S); f(); g.restore(); }, frame = () => { g.strokeStyle = INK; g.lineWidth = 26; g.strokeRect(0, 0, S, S); };
  cell(0, 0, () => { // front: rays, starburst, NITRO
    g.fillStyle = YEL; g.fillRect(0, 0, S, S); g.fillStyle = RED; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.moveTo(256, 262); g.lineTo(256 + 520 * Math.cos(a), 262 + 520 * Math.sin(a)); g.lineTo(256 + 520 * Math.cos(a + .26), 262 + 520 * Math.sin(a + .26)); g.fill(); }
    dots(g, 0, 0, S, S, 17, 'rgba(255,248,230,.95)', (x, y) => Math.max(0, .9 - Math.hypot(x - .5, y - .5) * 1.9)); burst(g, 256, 250, 178, 246, 15, .1); g.fillStyle = INK; g.fill(); burst(g, 256, 250, 162, 226, 15, .1); g.fillStyle = PAP; g.fill(); dots(g, 70, 250, 372, 210, 15, CYN, (x, y) => y * .8 * (Math.hypot(x - .5, y * .8 - .1) < .5));
    word(g, 'NITRO', 256, 244, 190, PNK, { shadow: CYN, max: 420 }); g.fillStyle = INK; g.fillRect(0, 26, S, 62); word(g, 'NEW!  GIANT SIZE', 256, 58, 44, YEL, { edge: null, rot: 0, max: 440 }); g.fillStyle = INK; g.fillRect(0, 418, S, 76); word(g, '3X FASTER', 256, 457, 58, '#fff', { edge: null, rot: 0, max: 430 }); frame();
  });
  cell(1, 0, () => { // back: BOOST! in a speech balloon
    g.fillStyle = CYN; g.fillRect(0, 0, S, S); dots(g, 0, 0, S, S, 20, PAP, (x, y) => .75 * (1 - y)); g.lineWidth = 15; g.strokeStyle = INK; g.fillStyle = PAP; g.beginPath(); g.ellipse(256, 214, 208, 148, 0, 0, 7); g.moveTo(330, 330); g.lineTo(420, 452); g.lineTo(236, 352); g.fill(); g.stroke(); g.fillStyle = PAP; g.beginPath(); g.ellipse(256, 214, 200, 140, 0, 0, 7); g.fill(); word(g, 'BOOST!', 256, 214, 150, YEL, { shadow: PNK, max: 340 }); g.fillStyle = INK; g.fillRect(0, 436, 330, 58); word(g, 'SHAKE WELL', 160, 466, 42, '#fff', { edge: null, rot: 0, max: 270 }); frame();
  });
  cell(0, 1, () => { // sides: N2O and stripes
    g.fillStyle = PNK; g.fillRect(0, 0, S, S); g.fillStyle = PAP; for (let i = -6; i < 12; i++) { g.beginPath(); g.moveTo(i * 86, 512); g.lineTo(i * 86 + 43, 512); g.lineTo(i * 86 + 343, 0); g.lineTo(i * 86 + 300, 0); g.fill(); } g.fillStyle = INK; g.beginPath(); g.arc(256, 256, 196, 0, 7); g.fill(); g.fillStyle = YEL; g.beginPath(); g.arc(256, 256, 176, 0, 7); g.fill(); dots(g, 80, 80, 352, 352, 16, RED, (x, y) => Math.hypot(x - .5, y - .5) < .48 ? Math.max(0, x + y - .95) : 0); word(g, 'N', 178, 250, 200, INK, { edge: null, rot: 0, skew: 0 }); word(g, 'O', 338, 250, 200, INK, { edge: null, rot: 0, skew: 0 }); word(g, '2', 260, 318, 100, INK, { edge: null, rot: 0, skew: 0 }); frame();
  });
  cell(1, 1, () => { g.fillStyle = YEL; g.fillRect(0, 0, S, S); dots(g, 0, 0, S, S, 24, RED, () => .42); frame(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function halo() { // paper starburst behind the box and the dot ring on the road, side by side
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); burst(g, 256, 256, 156, 250, 14, 0, .22); g.fillStyle = INK; g.fill(); burst(g, 256, 256, 144, 234, 14, 0, .22); g.fillStyle = PNK; g.fill(); burst(g, 256, 256, 112, 196, 14, .11, .22); g.fillStyle = YEL; g.fill(); g.save(); g.clip(); dots(g, 40, 40, 432, 432, 18, PAP, (x, y) => 1 - Math.hypot(x - .5, y - .5) * 2.4); g.restore();
  g.save(); g.translate(512, 0); dots(g, 0, 0, 512, 512, 21, INK, (x, y) => { const r = Math.hypot(x - .5, y - .5) * 2; return r < .52 ? .85 - r * .5 : 0; }); g.lineWidth = 20; g.strokeStyle = CYN; g.setLineDash([58, 34]); g.beginPath(); g.arc(256, 256, 206, 0, 7); g.stroke(); g.lineWidth = 9; g.strokeStyle = PNK; g.setLineDash([]); g.beginPath(); g.arc(256, 256, 236, 0, 7); g.stroke(); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const paint = (geo, col) => { const c = new THREE.Color(col), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; };
/** flat ink that keeps its colour in any light: undoes the exposure of the picture. dots: shade by the way the surface faces */
function inkMat(uE, o, shade) {
  const m = new THREE.MeshBasicMaterial(o); m.onBeforeCompile = function (sh, r) {
    THREE.Material.prototype.onBeforeCompile.call(this, sh, r); sh.uniforms.uCE = uE;
    if (shade) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCN=normalize(normalMatrix*normal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uCE;' + (shade ? 'varying vec3 vCN;' : '')).replace('#include <opaque_fragment>', `#include <opaque_fragment>
{vec3 c=gl_FragColor.rgb;${shade ? 'float l=dot(normalize(vCN),normalize(vec3(-.45,.62,.64)));vec2 q=mat2(.866,.5,-.5,.866)*gl_FragCoord.xy/7.;float hd=length(fract(q)-.5)*1.42;c=mix(c,c*vec3(.38,.22,.55),step(hd,clamp(.62-l*.95,0.,.9)));c=mix(c,vec3(1.),step(.93,l));' : ''}c=pow(clamp(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.32),0.,1.),vec3(1.18));gl_FragColor.rgb=-log(1.-clamp(c*uCE.y,0.,.965)*.97)/uCE.x;}`);
  }; m.customProgramCacheKey = () => 'crate' + (shade ? 's' : ''); return m;
}
function shapes() {
  const box = new BoxGeometry(W, H, D), uv = box.attributes.uv, put = (f, i, j) => { for (let k = f * 4; k < f * 4 + 4; k++) uv.setXY(k, (i + uv.getX(k)) / 2, (1 - j + uv.getY(k)) / 2); };
  put(0, 0, 1); put(1, 0, 1); put(2, 1, 1); put(3, 1, 1); put(4, 0, 0); put(5, 1, 0);
  // lid open: four flaps leaning out
  const flap = (w, x, z, ry) => { const f = new THREE.PlaneGeometry(w, .30), u = f.attributes.uv; for (let k = 0; k < 4; k++) u.setXY(k, .52 + .46 * u.getX(k), .02 + .24 * u.getY(k)); f.translate(0, .15, 0); f.rotateX(.85); f.rotateY(ry); f.translate(x, H / 2, z); return f; };
  const flaps = [flap(W, 0, D / 2, 0), flap(W, 0, -D / 2, Math.PI), flap(D, W / 2, 0, Math.PI / 2), flap(D, -W / 2, 0, -Math.PI / 2)], carton = mergeGeometries([box, ...flaps]);
  const at = (g, x, y, z) => g.translate(x, y, z), bottle = (x, z, col, y = .50) => [paint(at(new CylinderGeometry(.165, .165, .52, 20), x, y, z), col), paint(at(new SphereGeometry(.165, 20, 8, 0, 7, 0, 1.6), x, y + .26, z), col), paint(at(new CylinderGeometry(.168, .168, .07, 20), x, y + .16, z), PAP), paint(at(new CylinderGeometry(.052, .06, .15, 12), x, y + .47, z), '#d8dde2'), paint(at(new CylinderGeometry(.115, .115, .045, 8), x, y + .565, z), RED)];
  const tubes = mergeGeometries([...bottle(-.24, .02, CYN, .47), ...bottle(.22, -.03, PNK, .40)]);
  // outline: the same shapes grown along their normals, seen from behind
  const grow = (g, w) => { const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * w, p.getY(i) + n.getY(i) * w, p.getZ(i) + n.getZ(i) * w); return g; }, strip = g => { const x = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k); return x; };
  const line = mergeGeometries([strip(new BoxGeometry(W + .075, H + .075, D + .075)), grow(strip(tubes), .028)]); return { carton, tubes, line };
}

export function createCrates(ctx) {
  const { world, bus, env, scene, camera } = ctx, uE = { value: new THREE.Vector2(1, 1) }, tex = print(), glow = halo(), G = shapes(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), o = {}, m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), sc = new THREE.Vector3(), zv = new THREE.Vector3(), fwd = new THREE.Vector3();
  const mats = { carton: inkMat(uE, { map: tex, side: THREE.DoubleSide }), tubes: inkMat(uE, { vertexColors: true }, true), line: inkMat(uE, { color: 0x0a0712, side: THREE.BackSide }), card: inkMat(uE, { map: glow, alphaTest: .5, side: THREE.DoubleSide }), ring: inkMat(uE, { map: glow, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }) };
  const half = k => { const g = new THREE.PlaneGeometry(1, 1), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setX(i, (k + u.getX(i)) / 2); return g; }, cardG = half(0), ringG = half(1); ringG.rotateX(-Math.PI / 2);
  const root = new THREE.Group(); root.name = 'nitro-boxes'; scene.add(root);
  const slots = Array.from({ length: POOL }, () => { const g = new THREE.Group(), body = new THREE.Group(), c = new THREE.Mesh(G.carton, mats.carton), t = new THREE.Mesh(G.tubes, mats.tubes), l = new THREE.Mesh(G.line, mats.line), star = new THREE.Mesh(cardG, mats.card), ring = new THREE.Mesh(ringG, mats.ring); c.castShadow = t.castShadow = true; body.add(c, t, l); ring.scale.setScalar(2.7); ring.position.y = .035; ring.renderOrder = 3; g.add(body, star, ring); g.visible = false; root.add(g); return { g, body, star, ring, at: null, k: 0 }; });
  // what is left of a box: flat scraps of carton flying on with the car
  const N = 22, scraps = new THREE.InstancedMesh(new THREE.PlaneGeometry(.30, .24), inkMat(uE, { side: THREE.DoubleSide }), N), bits = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Vector3(), r: 0, w: 0, y: 0 })), COL = [YEL, PNK, CYN, PAP, RED].map(c => new THREE.Color(c)); for (let i = 0; i < N; i++) scraps.setColorAt(i, COL[i % 5]); scraps.frustumCulled = false; scraps.visible = false; root.add(scraps); let bt = 9;
  let list = [], t = 0, scan = 0, near = [];
  const plain = () => ctx.game.settings?.mode === 'plain'; // no boxes there: the bottle refills with time (src/vehicle/nitro.js)
  const live = () => ctx.game.mode === 'race' || ctx.game.mode === 'free' || ctx.game.mode === 'countdown';
  const plan = e => { if (e === 'free') list = [...planCrates(world, 60, world.track.length - 60)]; else { const g = ctx.game.stage; list = planCrates(world, g.from, g.to); } near = []; scan = 0; for (const s of slots) { s.at = null; s.g.visible = false; } };
  bus.on('race', e => { if (e.phase === 'countdown' || e.phase === 'free') plan(e.phase); if (e.phase === 'menu') { list = []; plan.none = 1; for (const s of slots) { s.at = null; s.g.visible = false; } } });
  function take(slot) {
    const b = slot.at, c = ctx.car; b.gone = ctx.game.mode === 'free' ? BACK : 1e9; const p = slot.g.position; slot.at = null; slot.g.visible = false; near = near.filter(x => x !== b);
    fwd.set(0, 0, 1).applyQuaternion(c.quat); const sp = c.vel.length(); bt = 0; scraps.visible = true; bits.forEach((x, i) => { const a = i / N * 6.283 + Math.random() * .4, r = .5 + Math.random(); x.p.set(p.x, p.y + .7 + Math.random() * .5, p.z); x.v.copy(c.vel).multiplyScalar(.62 + .3 * Math.random()); x.v.x += Math.cos(a) * 3.6 * r; x.v.z += Math.sin(a) * 3.6 * r; x.v.y += 2.4 + 4.2 * Math.random(); x.a.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(); x.r = Math.random() * 6; x.w = 7 + 9 * Math.random(); x.y = p.y + .03; });
    const N2 = ctx.mods.vehicle.nitro; N2.fill(FILL); bus.emit('nitrobox', { pos: p.clone().add(up), tank: N2.tank, speed: sp });
  }
  return {
    get list() { return list; }, plan, slots,
    /** boxes for the small map */
    get open() { return plain() ? [] : list.filter(b => b.gone <= 0); },
    update(dt) {
      const car = ctx.car, on = live() && !ctx.game.noBoxes && !plain(); root.visible = on; if (!on || !car) return; t += dt; uE.value.x = Math.max(.05, env.exposure || 1) * 1.25; uE.value.y = 1 - .28 * (env.night || 0) * (1 - (env.inTunnel || 0)); // a little quieter at night
      const free = ctx.game.mode === 'free'; if (free) for (const b of list) if (b.gone > 0) b.gone -= dt;
      if ((scan -= dt) <= 0) { scan = .2; near = list.filter(b => b.gone <= 0 && Math.abs(b.s - car.s) < SEE).sort((a, b) => Math.abs(a.s - car.s) - Math.abs(b.s - car.s)).slice(0, POOL); for (const s of slots) if (s.at && !near.includes(s.at)) { s.at = null; s.g.visible = false; } }
      const step = Math.floor(t * 12) / 12;
      for (const b of near) { if (slots.some(s => s.at === b)) continue; const s = slots.find(x => !x.at); if (!s) break; s.at = b; s.k = 0; s.y = null; }
      for (const s of slots) {
        const b = s.at; if (!b) continue; world.sample(b.s, o); const x = o.x + o.nx * b.d, z = o.z + o.nz * b.d, y = world.roadY(o, b.d) + world.deckY(o, b.d); s.g.position.set(x, y, z); s.g.visible = true; s.k = Math.min(1, s.k + dt * 2.2);
        const ph = b.seed * 6.28, e = s.k < 1 ? 1 - (1 - s.k) ** 3 : 1, hop = Math.abs(Math.sin(step * 2.6 + ph)); s.body.rotation.set(.10 * Math.sin(step * 2.1 + ph), step * 1.5 + ph, .10 * Math.cos(step * 1.7 + ph)); s.body.position.y = .72 + .20 * hop; s.body.scale.set(e * (1 + .05 * (1 - hop)), e * (1 - .07 * (1 - hop)), e * (1 + .05 * (1 - hop)));
        s.ring.scale.setScalar(2.7 * e * (1 - .12 * hop)); s.ring.rotation.y = step * -.8;
        v.copy(camera.position).sub(s.g.position); v.y = 0; const far = v.length() || 1; v.multiplyScalar(1 / far); s.star.position.set(-v.x * .85, .98 + .2 * hop, -v.z * .85); s.star.rotation.set(0, Math.atan2(v.x, v.z), Math.floor(t * 6) * .19, 'YXZ'); s.star.scale.setScalar(2.35 * e * (1 + .06 * (Math.floor(t * 12) % 2)));
        // hit test in the car's own directions
        const dx = x - car.pos.x, dz = z - car.pos.z; fwd.set(0, 0, 1).applyQuaternion(car.quat); const f = Math.hypot(fwd.x, fwd.z) || 1, lz = (dx * fwd.x + dz * fwd.z) / f, lx = (dx * fwd.z - dz * fwd.x) / f, L = (car.spec?.L || 4) / 2; if (dt > 0 && Math.abs(lx) < (car.spec?.W || 1.8) / 2 + .62 && lz < L + .45 && lz > -L - .2 - car.speed * dt && Math.abs(car.pos.y - y) < 2.6) take(s);
      }
      const bx = ctx.mods.fx.comic?.zone?.u?.uBx?.value; if (bx) slots.forEach((s, i) => bx[i]?.set(s.g.position.x, s.g.position.y, s.g.position.z, s.at ? 1 : 0));
      if (bt < 1.5) { bt += dt; const k = bt > 1.1 ? Math.max(0, 1 - (bt - 1.1) / .4) : 1; bits.forEach((x, i) => { x.v.y -= 9.8 * dt * .8; x.v.multiplyScalar(1 - 1.5 * dt); x.p.addScaledVector(x.v, dt); if (x.p.y < x.y) { x.p.y = x.y; x.v.set(x.v.x * .5, 0, x.v.z * .5); x.w *= .8; } x.r += x.w * dt; q4.setFromAxisAngle(x.a, Math.floor(x.r * 2.5) / 2.5); m4.compose(x.p, q4, sc.setScalar(k * (.7 + (i % 4) * .22))); scraps.setMatrixAt(i, m4); }); scraps.instanceMatrix.needsUpdate = true; if (bt >= 1.5) scraps.visible = false; }
    }
  };
}
