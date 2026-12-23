// What the pop zone builds on the road: painted kickers on the straights, velodrome boards round the outside of the bends.
import * as THREE from 'three';
import { planDecks, deckAt } from '../../core/decks.js';

const F = px => `900 italic ${px}px "Arial Black","Impact",sans-serif`;
function sheet(w, h, paint) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.lineJoin = 'round'; paint(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
function word(g, t, x, y, px, c, rot = 0) { g.save(); g.translate(x, y); g.rotate(rot); g.font = F(px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = px * .30; g.strokeStyle = '#0d0718'; g.strokeText(t, px * .05, px * .06); g.lineWidth = px * .15; g.strokeStyle = '#fff6dc'; g.strokeText(t, 0, 0); g.fillStyle = c; g.fillText(t, 0, 0); g.restore(); }
const planks = (g, w, h, n, vert) => { g.globalAlpha = .55; g.strokeStyle = '#1a0b33'; g.lineWidth = 2.5; for (let i = 0; i <= n; i++) { g.beginPath(); if (vert) { g.moveTo(i * w / n, 0); g.lineTo(i * w / n, h); } else { g.moveTo(0, i * h / n); g.lineTo(w, i * h / n); } g.stroke(); } g.globalAlpha = 1; };
const dots = (g, x0, y0, x1, y1, c, f) => { g.fillStyle = c; for (let y = y0, r = 0; y < y1; y += 15, r++) for (let x = x0 + (r % 2) * 7.5; x < x1; x += 15) { const q = f((x - x0) / (x1 - x0), (y - y0) / (y1 - y0)); if (q > .04) { g.beginPath(); g.arc(x, y, 8.5 * Math.sqrt(q), 0, 7); g.fill(); } } };

export function makeStunts(ctx, uDk) {
  const { world, scene } = ctx, group = new THREE.Group(); group.name = 'stunts'; scene.add(group); let list = [], mats = null, into = null, sawS = -1e9;
  function materials() {
    if (mats) return mats;
    const jump = sheet(1024, 1024, (g, w, h) => {
      g.fillStyle = '#ffd400'; g.fillRect(0, 0, w, h); dots(g, 0, 0, w, h * .55, '#ff5a00', (x, y) => .75 - y);
      for (let i = 0; i < 4; i++) { const y = 110 + i * 235; g.beginPath(); g.moveTo(60, y + 210); g.lineTo(w / 2, y); g.lineTo(w - 60, y + 210); g.lineTo(w - 60, y + 330); g.lineTo(w / 2, y + 120); g.lineTo(60, y + 330); g.closePath(); g.fillStyle = i % 2 ? '#ff1f7a' : '#00b4ff'; g.fill(); g.lineWidth = 16; g.strokeStyle = '#140826'; g.stroke(); }
      planks(g, w, h, 16); g.fillStyle = '#140826'; for (let i = 0; i < 16; i++) if (i % 2) g.fillRect(i * w / 16, 0, w / 16, 46); g.fillStyle = '#fff6dc'; for (let i = 0; i < 16; i++) if (!(i % 2)) g.fillRect(i * w / 16, 0, w / 16, 46);
    });
    // across the board runs v: 0 at the inside edge, 1 at the top. Track lines like a velodrome, letters running with the car
    const bank = sheet(2048, 512, (g, w, h) => {
      g.fillStyle = '#ff8a1c'; g.fillRect(0, 0, w, h); dots(g, 0, 0, w, h * .62, '#ff1f7a', (x, y) => .95 - y * 1.05); g.fillStyle = '#00a4f5'; g.fillRect(0, h * .86, w, h * .14);
      for (const [y, c, l] of [[.80, '#140826', 13], [.66, '#fff6dc', 11], [.40, '#00a4f5', 16]]) { g.fillStyle = c; g.fillRect(0, h * y, w, l); }
      word(g, 'ZOOM!', 400, 170, 200, '#ffe500', -.05); word(g, 'LEAN IN', 1360, 180, 165, '#4dff88', -.03); for (const x of [800, 900, 1000, 1830, 1930]) { g.beginPath(); g.moveTo(x - 50, 60); g.lineTo(x + 40, 170); g.lineTo(x - 50, 280); g.lineTo(x - 5, 280); g.lineTo(x + 85, 170); g.lineTo(x - 5, 60); g.closePath(); g.fillStyle = '#fff6dc'; g.fill(); g.lineWidth = 9; g.strokeStyle = '#140826'; g.stroke(); }
      planks(g, w, h, 18);
    });
    const side = sheet(1024, 256, (g, w, h) => { g.fillStyle = '#6a22e8'; g.fillRect(0, 0, w, h); dots(g, 0, 0, w, h, '#ff62cd', (x, y) => y * .8); word(g, 'POP!', 190, 128, 150, '#ffe500', -.08); word(g, 'WHAM!', 690, 128, 140, '#22dcf5', .05); g.fillStyle = '#140826'; g.fillRect(0, 0, w, 12); g.fillRect(0, h - 12, w, 12); });
    const sign = sheet(1024, 512, (g, w, h) => { g.fillStyle = '#ff1f7a'; g.fillRect(0, 0, w, h); dots(g, 0, 0, w, h, '#ffd400', (x, y) => y * .9); word(g, 'JUMP!', w / 2, h / 2, 270, '#ffe500', -.06); g.lineWidth = 26; g.strokeStyle = '#140826'; g.strokeRect(13, 13, w - 26, h - 26); });
    const M = (map, o) => new THREE.MeshStandardMaterial({ map, roughness: .62, metalness: 0, side: THREE.DoubleSide, ...o });
    return mats = { jump: M(jump), bank: M(bank), side: M(side), sign: M(sign), rail: new THREE.MeshStandardMaterial({ color: '#ffe000', roughness: .4 }) };
  }
  const o = {}, pt = (k, x, d, lift, out) => { world.sample(k.s0 + k.dir * x, o); const q = deckAt([k], k.s0 + k.dir * Math.min(k.len - 1e-3, Math.max(1e-3, x)), d(o.hw), o.hw), dd = d(o.hw); out.push(o.x + o.nx * dd, world.roadY(o, dd) + (q && lift ? q.h : 0) + (lift ? .035 : -.25), o.z + o.nz * dd); };
  function strip(k, rows, cols, dOf, uv, lift = () => 1) {
    const P = [], T = [], I = []; for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const x = k.len * r / rows, t = c / cols; pt(k, x, hw => dOf(t, hw), lift(t), P); T.push(...uv(x, t)); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + cols + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
  }
  const put = (g, m) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; into.obj.push(x); group.add(x); return x; };
  function build(k) {
    const M = materials(); into = k; k.obj = []; k.walls = [];
    if (k.kind === 'jump') {
      const w = hw => hw + .2; put(strip(k, 14, 2, (t, hw) => (t * 2 - 1) * w(hw), (x, t) => [k.dir > 0 ? 1 - t : t, x / k.len]), M.jump);
      for (const s of [-1, 1]) put(strip(k, 14, 1, (t, hw) => s * w(hw), (x, t) => [(s * k.dir > 0 ? -x : x) / 6, t], t => t), M.side);
      { const P = [], T = [], I = [0, 1, 2, 1, 3, 2]; for (const s of [-1, 1]) for (const l of [0, 1]) { pt(k, k.len - 1e-3, hw => s * w(hw), l, P); T.push((s + 1) * .9, l); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals(); put(g, M.side); }
      // a board on either side tells you from far away
      for (const s of [-1, 1]) { world.sample(k.s0 + k.dir * (k.len - 1), o); const d = s * (o.hw + 2.3), b = put(new THREE.BoxGeometry(4.2, 2.1, .08), M.sign), y = world.roadY(o, s * (o.hw + 1)); b.position.set(o.x + o.nx * d, y + 3.5, o.z + o.nz * d); b.lookAt(b.position.x - o.tx * k.dir, b.position.y, b.position.z - o.tz * k.dir); for (const e of [-1.1, 1.1]) { const p = put(new THREE.CylinderGeometry(.05, .05, 3.2, 8), M.rail); p.position.set(b.position.x + o.nx * e, y + 1.4, b.position.z + o.nz * e); } }
      return;
    }
    const rows = Math.ceil(k.len / 1.4), run = x => k.dir * k.side > 0 ? x : -x;
    put(strip(k, rows, 12, (t, hw) => k.side * (-.32 * hw + t * (1.32 * hw + .3)), (x, t) => [run(x) / 21, t]), M.bank);
    put(strip(k, rows, 1, (t, hw) => k.side * (hw + .3), (x, t) => [-run(x) / 7, t], t => t), M.side);
    const P = [], v = []; for (let r = 0; r <= rows; r++) pt(k, k.len * r / rows, hw => k.side * (hw + .3), 1, v); for (let i = 0; i < v.length; i += 3) P.push(new THREE.Vector3(v[i], v[i + 1] + .05, v[i + 2]));
    put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), rows * 2, .075, 8), M.rail);
    for (let i = 2; i < P.length - 2; i += 2) { const a = P[i], b = P[Math.min(P.length - 3, i + 2)]; if (a === b) continue; k.walls.push(world.colliders.wall(a.x, a.z, b.x, b.z, a.y - 3, a.y + 2.2, { t: .1, type: 'rail' })); }
  }
  function drop(k) { for (const w of k.walls || []) world.colliders.remove(w); for (const m of k.obj || []) { group.remove(m); m.geometry.dispose(); } k.obj = k.walls = null; }
  const ahead = (k, s) => (k.s0 - s) * k.dir; // metres to its foot, negative once the car is on it or past it
  const blank = () => uDk.value.forEach((v, i) => { const x = i % 4 === 0 ? 1e9 : 0; v.set(x, x, x, x); }); blank();
  return {
    group, get list() { return list; },
    /** fill the comic stretch between two places */
    raise(s0, s1, dir, chance = .6, rnd = Math.random) {
      this.clear(); list = planDecks(world, s0, s1, dir, rnd, chance); if (!list.length) return list; sawS = -1e9; this.update(s0, 9); return list;
    },
    /** a long stretch is built as the car comes along: what stands within half a kilometre exists, what lies well behind is taken away */
    update(s, max = 1) {
      if (!list.length || Math.abs(s - sawS) < 6) return; let n = 0, ch = false;
      for (const k of list) { const q = ahead(k, s), near = q < 520 && q > -k.len - 140; if (near && !k.obj && n < max) { build(k); n++; ch = true; } else if (!near && k.obj) { drop(k); ch = true; } }
      if (!n) sawS = s; if (!ch) return; blank(); const live = list.filter(k => k.obj).slice(0, 8); world.decks = live.length ? live : null; world.deckAt = deckAt;
      live.forEach((k, i) => { const v = i > 3 ? 4 : 0, c = 'xyzw'[i % 4], e = k.s0 + k.dir * k.len; uDk.value[v][c] = Math.min(k.s0, e); uDk.value[v + 1][c] = Math.max(k.s0, e); uDk.value[v + 2][c] = k.side; uDk.value[v + 3][c] = k.kind === 'jump' ? 1 : 2; });
    },
    warm() { materials(); },
    /** one of each, whatever the road is like (rehearsal only) */
    sample(s, dir) { this.clear(); list = [{ kind: 'jump', dir, s0: s, len: 13, H: .8, side: 0 }, { kind: 'bank', dir, s0: s + dir * 16, len: 30, H: 1.4, side: 1 }]; for (const k of list) build(k); },
    clear() { for (const k of list) drop(k); world.decks = null; list = []; blank(); },
    /** the next thing ahead of s, within reach metres */
    next(s, reach) { for (const k of list) { const q = (k.s0 - s) * k.dir; if (q > 0 && q < reach) return k; } return null; },
  };
}
