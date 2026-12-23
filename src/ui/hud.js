// Heads-up display: a handful of small canvases, each redrawn only when its content changes.
// Design units are pixels of a 1280×720 screen; k scales them to the real window.
import * as pop from './popui.js';
import { C, popSkin, numI, num, cn, plate, text, turnGlyph, eventGlyph, weatherIcon, gradeColor, WEATHER_NAMES, SURF_NAMES } from './draw.js';
import { fmtTime, fmtDelta, fmtClock } from './store.js';
import { modWords, headText } from './notes.js';
import { placeAt } from './map.js';

class Widget {
  constructor(parent, name, w, h, ax, ay, mx, my) {
    this.w = w; this.h = h; this.ax = ax; this.ay = ay; this.mx = mx; this.my = my;
    this.c = document.createElement('canvas');
    this.c.className = 'hud-w hud-' + name;
    this.g = this.c.getContext('2d');
    parent.appendChild(this.c);
    this.key = NaN;
    this.scale = 1;
    this.shown = true;
  }
  layout(W, H, k, dpr) {
    const s = k * dpr;
    this.scale = s;
    this.c.width = Math.round(this.w * s);
    this.c.height = Math.round(this.h * s);
    const st = this.c.style;
    st.width = this.w * k + 'px';
    st.height = this.h * k + 'px';
    st.left = Math.round(this.ax === 0 ? this.mx * k : this.ax === 2 ? W - (this.w + this.mx) * k : (W - this.w * k) / 2 + this.mx * k) + 'px';
    st.top = Math.round(this.ay === 0 ? this.my * k : H - (this.h + this.my) * k) + 'px';
    this.key = NaN;
  }
  begin() {
    const g = this.g;
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    return g;
  }
  show(v) { if (v !== this.shown) { this.shown = v; this.c.style.display = v ? '' : 'none'; } }
}

/** Display shake: the dial hangs in rubber. Engine speed makes it buzz, a gear change knocks it, the road rattles it, corners lean it, crashes throw it. */
const accent = (g, x, y, w) => { if (C.pop) pop.zig(g, x, y - 1, w, C.accent); else { g.fillStyle = C.accent; g.fillRect(x, y, w, 3); } };
class Shake {
  constructor(bus) {
    this.x = this.y = this.r = this.vx = this.vy = this.vr = 0; this.s = 1; this.vs = 0; this.gear = 1; this.t = 0; this.vup = 0; this.hx = this.hy = this.hr = 0; this.out = [];
    const hit = (v, a) => { const d = Math.random() < .5 ? -1 : 1; this.vx += d * v * 26 * a; this.vy += v * 34 * a; this.vr += d * v * 1.5 * a; this.vs += v * .34 * a; };
    bus.on('impact', e => { const v = Math.min(14, e.speed || 0); if (v > 1) hit(v, 1); }); bus.on('land', e => { const v = Math.min(8, e.speed || 0); if (v > 1.2) { this.vy += v * 62; this.vs += v * .16; } }); bus.on('backfire', e => { this.vr += (Math.random() - .5) * 14 * (e?.level ?? .6); }); bus.on('popzone', e => { if (e.on) hit(12, 1); });
  }
  step(dt, car, red, k) {
    this.t += dt; const t = this.t, sp = Math.abs(car.speed || 0), rev = Math.min(1.06, (car.rpm || 0) / red), g = car.gForce || { x: 0, z: 0 };
    if (car.gear !== this.gear) { const up = car.gear > this.gear; this.gear = car.gear; this.vs += up ? 1.7 : 1.0; this.vy += up ? -95 : 70; this.vr += up ? 7 : -7; }
    // buzz grows with the cube of the revs and turns into a rattle on the limiter
    const load = .35 + .65 * (car.throttle || 0), buzz = (Math.max(0, rev - .45) / .55) ** 3 * 1.5 * load + (car.limiter ? 2.1 : 0) + (car.handbrake > .5 && sp > 5 ? .5 : 0); let rough = 0, slip = 0; for (const w of car.wheels || []) { if (w.contact) rough += w.surf >= 1 && w.surf <= 4 ? .25 : .035; slip += Math.min(1, w.slip || 0) * .25; }
    const jit = f => Math.sin(t * f) * .6 + Math.sin(t * f * 1.73 + 1.1) * .4, road = rough * Math.min(1, sp / 26) * 1.9 + slip * Math.min(1, sp / 12) * .7;
    const nx = jit(171) * buzz + jit(61) * road * .8, ny = jit(197) * buzz + jit(73) * road * 1.25, nr = jit(143) * buzz * .16 + jit(47) * road * .16;
    // leaning: it lags behind the car like a phone on a string
    const tx = Math.max(-1.6, Math.min(1.6, g.x || 0)) * 7.5, ty = Math.max(-1.6, Math.min(1.6, g.z || 0)) * 4.5, tr = Math.max(-1.6, Math.min(1.6, g.x || 0)) * 1.5; let left = Math.min(dt, .1);
    while (left > 1e-4) { const h = Math.min(left, 1 / 120); left -= h; this.vx += ((tx - this.x) * 210 - this.vx * 15) * h; this.vy += ((ty - this.y) * 260 - this.vy * 15) * h; this.vr += ((tr - this.r) * 230 - this.vr * 14) * h; this.vs += ((1 - this.s) * 420 - this.vs * 20) * h; this.x += this.vx * h; this.y += this.vy * h; this.r += this.vr * h; this.s += this.vs * h; }
    const c = (v, m) => Math.max(-m, Math.min(m, v)); this.x = c(this.x, 26); this.y = c(this.y, 26); this.r = c(this.r, 7); this.s = c(this.s - 1, .16) + 1;
    this.hx = (this.x + nx) * k; this.hy = (this.y + ny) * k; this.hr = (this.r + nr) * k; this.hs = 1 + (this.s - 1) * k;
  }
}

const RPM_A0 = Math.PI * .75, RPM_A1 = Math.PI * 2.12;

export class Hud {
  constructor(ctx, root, mapArt, info) {
    this.ctx = ctx;
    this.map = mapArt;
    this.info = info;
    this.el = document.createElement('div');
    this.el.className = 'hud';
    root.appendChild(this.el);
    this.timer = new Widget(this.el, 'timer', 330, 156, 0, 0, 24, 18);
    this.progress = new Widget(this.el, 'progress', 460, 62, 1, 0, 0, 12);
    this.strip = new Widget(this.el, 'strip', 520, 132, 1, 0, 0, 78);
    this.chip = new Widget(this.el, 'chip', 288, 66, 2, 0, 20, 18);
    this.mini = new Widget(this.el, 'mini', 196, 196, 0, 2, 22, 20);
    this.dmg = new Widget(this.el, 'damage', 92, 124, 0, 2, 228, 20);
    this.tach = new Widget(this.el, 'tach', 318, 262, 2, 2, 14, 10);
    this.gs = document.createElement('div'); this.gs.className = 'hud-gs n'; this.gs.innerHTML = '<b></b><span></span>'; this.el.appendChild(this.gs); // seat view: the car has its own dials, only the gear and speed stay on screen
    this.widgets = [this.timer, this.progress, this.strip, this.chip, this.mini, this.dmg, this.tach];
    this.k = 1; this.shake = new Shake(ctx.bus);
    this.visible = false;
    this.el.style.display = 'none';
    this.t = 0;
    this.upcoming = [];
    this.called = null; // {text, t}
    this.progressBg = document.createElement('canvas');
    this.tachBg = document.createElement('canvas');
    this.stage = null;
    this.zoom = 'near';
    this.splitFlash = 0;
    this._buildRoad();
    this.resize();
  }

  _buildRoad() {
    const T = this.ctx.world.track, step = 3, n = Math.floor((T.n - 1) / step) + 1;
    this.rx = new Float32Array(n); this.rz = new Float32Array(n); this.rs = new Float32Array(n);
    for (let i = 0; i < n; i++) { this.rx[i] = T.x[i * step]; this.rz[i] = T.z[i * step]; this.rs[i] = i * step * T.ds; }
  }

  resize() {
    const W = innerWidth, H = innerHeight;
    this.k = Math.max(.7, Math.min(W / 1280, H / 720));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const w of this.widgets) w.layout(W, H, this.k, dpr);
    this._tachStatic();
    this.progressKey = null;
  }

  /** printed look while the comic world lasts */
  skin() { const on = this.ctx.game?.settings?.uiStyle === 'pop' || !!this.ctx.mods?.fx?.comic?.zone?.on; if (popSkin(on)) { this.el.parentNode?.classList.toggle('popui', on); this._tachStatic(); this.progressKey = null; for (const w of this.widgets) w.key = w.key2 = NaN; } }

  /** moved by the compositor only: no canvas is redrawn for it */
  _shake(dt, car, settings) {
    const k = { off: 0, light: .45, std: 1 }[settings.hudShake ?? 'std'] ?? 1, S = this.shake; if (dt <= 0) return; S.step(dt, car, this.spec?.engine.redline || 7500, k);
    const px = this.k, put = (el, a, z) => { const s = el.style; s.translate = (S.hx * a * px).toFixed(2) + 'px ' + (S.hy * a * px).toFixed(2) + 'px'; s.rotate = (S.hr * a).toFixed(3) + 'deg'; s.scale = (1 + (S.hs - 1) * a * z).toFixed(4); };
    put(this.tach.c, 1, 1); put(this.gs, 1, 1); put(this.mini.c, -.30, .4); put(this.dmg.c, .34, .4); put(this.timer.c, .22, .3); put(this.chip.c, .22, .3); put(this.progress.c, .16, 0); put(this.strip.c, .16, .2);
  }

  setVisible(v) {
    if (v === this.visible) return;
    this.visible = v;
    this.el.style.display = v ? '' : 'none';
    if (v) for (const w of this.widgets) w.key = NaN;
  }

  /** mode: 'race' | 'free' */
  setup(mode, stage, spec, units) {
    this.mode = mode;
    this.stage = stage;
    this.units = units;
    if (this.spec !== spec) { this.spec = spec; this._tachStatic(); }
    this.progressKey = null;
    this.called = null;
    this.splitFlash = 0;
    for (const w of this.widgets) w.key = NaN;
  }

  _tachStatic() {
    const w = this.tach, c = this.tachBg, s = w.scale;
    c.width = w.c.width; c.height = w.c.height;
    const g = c.getContext('2d');
    g.setTransform(s, 0, 0, s, 0, 0);
    const spec = this.spec || this.ctx.CARS.polo, top = Math.ceil((spec.engine.limiter + 200) / 1000) * 1000;
    this.rpmTop = top;
    const cx = 172, cy = 140, R = 106;
    if (C.pop) { pop.tachFace(g, cx, cy, R, RPM_A0, RPM_A1, top, spec.engine.redline * .94); this.tach.key = NaN; return; }
    const rg = g.createRadialGradient(cx, cy, 30, cx, cy, R + 16);
    rg.addColorStop(0, 'rgba(9,12,17,.82)'); rg.addColorStop(.8, 'rgba(9,12,17,.66)'); rg.addColorStop(1, 'rgba(9,12,17,0)');
    if (C.pop) { g.fillStyle = C.edge; g.beginPath(); for (let i = 0; i < 48; i++) { const a = i / 48 * 6.2832, r = R + (i % 2 ? 9 : 22); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.closePath(); g.fill(); g.lineWidth = 3; g.strokeStyle = C.ink; g.stroke(); g.fillStyle = C.plate; g.beginPath(); g.arc(cx, cy, R + 7, 0, 7); g.fill(); g.lineWidth = 3; g.stroke(); g.save(); g.clip(); g.fillStyle = 'rgba(255,47,142,.55)'; for (let y = 0; y < 34; y++) for (let x = 0; x < 34; x++) { const X = 60 + x * 7 + (y % 2) * 3.5, Y = 28 + y * 7, d = Math.max(0, (Y - cy + 10) / 118) * 3.1; if (d > .3) { g.beginPath(); g.arc(X, Y, d, 0, 7); g.fill(); } } g.restore(); } else {
    g.fillStyle = rg;
    g.beginPath(); g.arc(cx, cy, R + 16, 0, 7); g.fill(); }
    const ang = r => RPM_A0 + (RPM_A1 - RPM_A0) * r / top;
    g.lineCap = 'butt';
    g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 13;
    g.beginPath(); g.arc(cx, cy, R - 7, RPM_A0, RPM_A1); g.stroke();
    g.strokeStyle = 'rgba(255,77,61,.75)'; g.lineWidth = 4;
    g.beginPath(); g.arc(cx, cy, R + 4, ang(spec.engine.redline * .94), RPM_A1); g.stroke();
    g.font = num(14, 600); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let r = 0; r <= top; r += 500) {
      const a = ang(r), major = r % 1000 === 0, ca = Math.cos(a), sa = Math.sin(a);
      g.strokeStyle = r >= spec.engine.redline * .94 ? '#ff6a5a' : 'rgba(255,255,255,.75)';
      g.lineWidth = major ? 2 : 1;
      g.beginPath(); g.moveTo(cx + ca * (R - 14), cy + sa * (R - 14)); g.lineTo(cx + ca * (R - (major ? 24 : 19)), cy + sa * (R - (major ? 24 : 19))); g.stroke();
      if (major) { g.fillStyle = r >= spec.engine.redline * .94 ? '#ff8a7a' : C.paper; g.fillText(String(r / 1000), cx + ca * (R - 35), cy + sa * (R - 35)); }
    }
    g.fillStyle = C.mute; g.font = num(9.5, 600);
    g.fillText('×1000 转/分', cx, cy - 46);
    // boost gauge arc, lower left
    g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 6;
    g.beginPath(); g.arc(cx, cy, R + 24, Math.PI * .73, Math.PI * 1.12); g.stroke();
    g.font = num(10, 600); g.fillStyle = C.mute; g.textAlign = 'right';
    g.fillText('增压', 58, 236);
    this.tach.key = NaN;
  }

  _drawTach(car, settings) {
    const rpm = car.rpm || 0, spec = this.spec, red = spec.engine.redline;
    const mph = this.units === 'mph';
    const speed = Math.round(Math.abs(car.speed || 0) * (mph ? 2.23694 : 3.6));
    const gear = car.gear, boost = Math.max(0, Math.min(2, car.boost || 0));
    const rq = Math.round(rpm / 40), bq = Math.round(boost * 40);
    const flash = rpm > red * .955 ? (Math.floor(this.t * 14) & 1) + 1 : 0;
    const key = rq + speed * 1e3 + (gear + 2) * 1e6 + bq * 1e8 + flash * 1e10 + (car.handbrake > .5 ? 3e10 : 0) + (car.lights ? 6e10 : 0) + (settings.assists.autoGears ? 0 : 12e10) + Math.round((car.nitroTank ?? 1) * 40) * 1e12 + (car.nitroOn ? 5e13 : 0);
    if (this.tach.key === key) return;
    this.tach.key = key; const nt = car.nitroTank ?? 1; this.gs.style.setProperty('--nt', (nt * 100).toFixed(0) + '%'); this.gs.classList.toggle('nos', !!car.nitroOn);
    const gt = gear < 0 ? 'R' : gear === 0 ? 'N' : String(gear); if (this.gs.k !== gt + speed) { this.gs.k = gt + speed; this.gs.firstChild.textContent = gt; this.gs.lastChild.textContent = speed + (mph ? ' mph' : ' km/h'); } this.gs.classList.toggle('over', rpm > red * .94);
    const w = this.tach, g = w.begin();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.tachBg, 0, 0);
    g.setTransform(w.scale, 0, 0, w.scale, 0, 0);
    const cx = 172, cy = 140, R = 106, frac = Math.min(1, rpm / this.rpmTop), over = rpm > red * .94;
    const lampRow = C.pop ? (x, y, l, on, c) => pop.lampTag(g, x, y, l, on, c, cn(11, 900)) : null;
    this._nitro(g, cx, cy, R, nt, !!car.nitroOn);
    if (C.pop) {
      pop.tachLive(g, cx, cy, R, RPM_A0, RPM_A1, { frac, over, flash, boost, redF: red * .94 / this.rpmTop, gear: gt, speed: String(speed), unit: mph ? 'MPH' : 'KM/H', lights: (rpm / red - .7) / .27 });
      lampRow(272, 192, '手刹', car.handbrake > .5, C.bad); lampRow(272, 217, settings.assists.autoGears ? '自动挡' : '手动挡', !settings.assists.autoGears, C.accent); lampRow(272, 242, '车灯', !!car.lights, '#22d3ff'); return;
    }
    g.lineCap = 'butt';
    g.strokeStyle = over ? C.bad : rpm > red * .8 ? C.accent : C.paper;
    g.lineWidth = 13;
    g.beginPath(); g.arc(cx, cy, R - 7, RPM_A0, RPM_A0 + (RPM_A1 - RPM_A0) * frac); g.stroke();
    // needle tip
    const a = RPM_A0 + (RPM_A1 - RPM_A0) * frac;
    g.strokeStyle = '#fff'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * (R - 16), cy + Math.sin(a) * (R - 16)); g.lineTo(cx + Math.cos(a) * (R + 2), cy + Math.sin(a) * (R + 2)); g.stroke();
    if (boost > .01) {
      g.strokeStyle = C.accent; g.lineWidth = 6;
      g.beginPath(); g.arc(cx, cy, R + 24, Math.PI * .73, Math.PI * (.73 + .39 * boost / 2)); g.stroke();
    }
    g.textAlign = 'right'; g.font = num(14, 700); text(g, boost.toFixed(1) + ' bar', 60, 252);
    // gear and speed
    g.textAlign = 'center';
    g.font = numI(62);
    text(g, gear < 0 ? 'R' : gear === 0 ? 'N' : String(gear), cx - 2, cy + 8, over ? C.bad : C.accent);
    g.font = numI(50);
    text(g, String(speed), cx + 2, cy + 68);
    g.font = num(12, 600);
    text(g, mph ? 'mph' : 'km/h', cx, cy + 86, C.mute);
    // shift lights
    const n = 11, f = (rpm / red - .7) / .27;
    for (let i = 0; i < n; i++) {
      const on = flash ? flash === 1 : f * n > i;
      g.fillStyle = on ? (flash ? '#4aa3ff' : i < 5 ? C.good : i < 8 ? C.accent : C.bad) : 'rgba(9,12,17,.7)';
      plate(g, cx - n * 8 + i * 16, 8, 13, 9, g.fillStyle, 3);
    }
    // indicators
    g.font = cn(11, 700);
    const lamp = (x, y, label, on, col) => {
      plate(g, x, y, 42, 18, on ? col : 'rgba(9,12,17,.7)', 5);
      g.textAlign = 'center'; g.fillStyle = on ? '#0a0d12' : C.mute; g.fillText(label, x + 19, y + 13);
    };
    lamp(270, 196, '手刹', car.handbrake > .5, C.bad);
    lamp(270, 219, settings.assists.autoGears ? '自动挡' : '手动挡', !settings.assists.autoGears, C.accent);
    lamp(270, 242, '车灯', !!car.lights, '#9fd0ff');
  }

  /** the bottle: ten segments around the right of the dial */
  _nitro(g, cx, cy, R, k, on) {
    const n = 10, a0 = -.34 * Math.PI, w = .046 * Math.PI, P = C.pop; g.lineCap = 'butt';
    for (let i = 0; i < n; i++) { const f = Math.max(0, Math.min(1, k * n - i)), a = a0 + (n - 1 - i) * w, b = a + w * .74; if (P) { g.lineWidth = 15; g.strokeStyle = C.ink; g.beginPath(); g.arc(cx, cy, R + 22, a - .012, b + .012); g.stroke(); } g.lineWidth = P ? 10 : 7; g.strokeStyle = P ? '#3b2370' : 'rgba(9,12,17,.6)'; g.beginPath(); g.arc(cx, cy, R + 22, a, b); g.stroke(); if (f > .02) { g.strokeStyle = on ? '#ffffff' : k < .1 ? C.bad : '#22d3ff'; g.beginPath(); g.arc(cx, cy, R + 22, b - (b - a) * f, b); g.stroke(); } }
    g.save(); g.translate(cx + Math.cos(-.375 * Math.PI) * (R + 22), cy + Math.sin(-.375 * Math.PI) * (R + 22)); g.textAlign = 'center'; g.font = num(12, 800); text(g, 'N₂O', -2, 5, on ? '#ffffff' : '#22d3ff'); g.restore();
  }

  _drawTimer(g0) {
    const { race, free, car, settings } = g0;
    if (this.mode === 'free') {
      const s = car.s || 0, y = car.pos.y + 2500;
      const key = Math.round(s / 20) + Math.round(y / 2) * 1e5 + 1e12;
      if (this.timer.key === key) return;
      this.timer.key = key;
      const g = this.timer.begin();
      plate(g, 0, 0, 318, 96);
      accent(g, 10, 0, 56);
      g.font = cn(12.5, 700); text(g, '自由漫游', 18, 26, C.accent);
      g.font = cn(27, 900); text(g, placeAt(s), 18, 60);
      g.font = num(14, 600); text(g, `G217 第 ${(s / 1000).toFixed(1)} 公里   海拔 ${Math.round(y)} m`, 18, 84, C.mute);
      return;
    }
    if (!race) return;
    const cs = Math.floor(race.time * 100 + 1e-6);
    const live = free; // live delta to the ghost
    const lq = live == null ? 0 : Math.round(live * 10) + 100000;
    const fl = this.splitFlash > 0 ? 1 : 0;
    const k0 = cs + race.penalty * 1e7, k1 = race.nextSplit + lq * 64 + fl * 67108864;
    if (this.timer.key === k0 && this.timer.key2 === k1) return;
    this.timer.key = k0; this.timer.key2 = k1;
    const g = this.timer.begin();
    plate(g, 0, 0, 318, 100);
    accent(g, 10, 0, 56);
    g.font = cn(12.5, 700);
    text(g, this.stage.name, 18, 23, C.accent);
    const best = race.best ? race.best.total : null;
    g.textAlign = 'right'; g.font = num(13, 600);
    text(g, '最佳 ' + (best != null ? fmtTime(best) : '--:--.--'), 296, 23, C.mute);
    g.textAlign = 'left';
    g.font = numI(54);
    if (C.pop) pop.bounce(g, fmtTime(race.time), 16, 73, 47, C.accent); else text(g, fmtTime(race.time), 14, 75);
    g.font = cn(12, 600);
    const n = race.splits.length, i = Math.min(race.nextSplit, n - 1);
    text(g, `分段 ${Math.min(race.nextSplit + 1, n)}/${n} · ${race.splits[i].name}`, 18, 93, C.mute);
    if (race.penalty > 0) { g.textAlign = 'right'; g.font = cn(13, 800); text(g, `罚时 +${race.penalty}`, 296, 93, C.bad); g.textAlign = 'left'; }
    // delta chip: last split right after crossing it, otherwise live against the ghost
    const last = race.nextSplit > 0 ? race.splits[race.nextSplit - 1] : null;
    let d = null, label = '';
    if (this.splitFlash > 0 && last) { d = last.delta; label = last.name; }
    else if (live != null) { d = live; label = '对比最佳'; }
    if (d != null) {
      const col = d <= 0 ? C.good : C.bad;
      plate(g, 4, 106, 132, 30, col, 8);
      g.font = numI(22);
      g.fillStyle = '#08100b'; g.textAlign = 'center';
      g.fillText(fmtDelta(d), 68, 129);
      g.textAlign = 'left'; g.font = cn(12, 700);
      text(g, label, 144, 126);
    } else if (this.splitFlash > 0 && last) {
      plate(g, 4, 106, 178, 30, C.plateSolid, 8);
      g.font = num(19, 700); text(g, fmtTime(last.time), 16, 128);
      g.font = cn(12, 700); text(g, last.name, 110, 126, C.mute);
    }
  }

  _buildProgress() {
    const w = this.progress, c = this.progressBg, st = this.stage;
    c.width = w.c.width; c.height = w.c.height;
    const g = c.getContext('2d');
    g.setTransform(w.scale, 0, 0, w.scale, 0, 0);
    plate(g, 0, 0, w.w, w.h - 4);
    this.profMap = this.map.profile(g, st, this.info, 18, 6, w.w - 128, w.h - 12, 1, { labels: false, hairpins: false, line: 1.6 });
  }

  _drawProgress(s, ghostS, splits) {
    const st = this.stage;
    const key = Math.round((s - st.from) / 8) + (ghostS != null ? Math.round(ghostS / 8) * 1e5 : 0) + (splits ? splits.length * 1e10 : 0);
    if (!this.progressKey) { this.progressKey = true; this._buildProgress(); this.progress.key = NaN; }
    if (this.progress.key === key) return;
    this.progress.key = key;
    const w = this.progress, g = w.begin();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.progressBg, 0, 0);
    g.setTransform(w.scale, 0, 0, w.scale, 0, 0);
    const P = this.profMap, q = Math.min(st.to, Math.max(st.from, s));
    if (splits) {
      for (let i = 0; i < splits.length - 1; i++) {
        g.fillStyle = splits[i].time != null ? C.accent : 'rgba(255,255,255,.55)';
        g.fillRect(P.X(splits[i].s) - .75, 6, 1.5, 9);
      }
    }
    if (ghostS != null) {
      const gs = Math.min(st.to, Math.max(st.from, ghostS));
      g.fillStyle = C.ghost; g.beginPath(); g.arc(P.X(gs), P.Y(gs), 4, 0, 7); g.fill();
    }
    const x = P.X(q), y = P.Y(q);
    if (C.pop) { g.beginPath(); g.moveTo(x, y); g.lineTo(x - 9, y - 17); g.lineTo(x, y - 12); g.lineTo(x + 9, y - 17); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = C.ink; g.stroke(); g.fillStyle = '#ff2f8e'; g.fill(); } else {
    g.fillStyle = '#fff'; g.strokeStyle = C.ink; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x, y - 2); g.lineTo(x - 6, y - 13); g.lineTo(x + 6, y - 13); g.closePath(); g.stroke(); g.fill();
    g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.stroke(); g.fill(); }
    const len = st.to - st.from, done = Math.min(1, Math.max(0, (s - st.from) / len));
    g.textAlign = 'right';
    g.font = numI(22);
    text(g, Math.floor(done * 100) + '%', w.w - 24, 28);
    g.font = cn(11, 600);
    text(g, this.mode === 'free' ? '全线' : `剩 ${(Math.max(0, st.to - s) / 1000).toFixed(1)} km`, w.w - 27, 47, C.mute);
  }

  /** note strip: the next call big, two more behind it, and the spoken line underneath */
  _drawStrip(s, list) {
    const n0 = list[0];
    const d0 = n0 ? Math.max(0, n0.s - s) : 0;
    const dq = d0 > 200 ? Math.round(d0 / 10) * 10 : Math.round(d0 / 5) * 5;
    const calling = this.called && this.called.t > 0;
    const key = (n0 ? n0.s * 1000 + list.length : -1) + dq * 1e-4 + (calling ? this.called.id * 1e7 : 0);
    if (this.strip.key === key) return;
    this.strip.key = key;
    const g = this.strip.begin();
    if (n0) {
      const col = n0.type === 'corner' ? gradeColor(n0.grade) : C.paper;
      plate(g, 92, 0, 236, 90, C.plate, 12);
      if (!C.pop) { g.fillStyle = col; g.fillRect(104, 0, 70, 4); } else pop.zig(g, 110, -1, 63, col);
      if (n0.type === 'corner') turnGlyph(g, 104, 9, 74, n0.dir, n0.grade); else eventGlyph(g, 116, 20, 50, n0.event);
      g.font = cn(27, 900);
      text(g, headText(n0), 190, 36, col);
      const mods = modWords(n0).join(' · ');
      g.font = cn(13, 700);
      text(g, mods.length > 10 ? mods.slice(0, 10) + '…' : mods, 190, 56);
      g.font = numI(22);
      text(g, dq > 0 ? dq + ' m' : '现在', 190, 82, C.paper);
      const bar = Math.max(0, Math.min(1, d0 / 200));
      if (C.pop) { for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(256 + i * 9, 78); g.lineTo(260 + i * 9, 68); g.lineTo(267 + i * 9, 68); g.lineTo(263 + i * 9, 78); g.closePath(); g.lineWidth = 3; g.strokeStyle = C.ink; g.stroke(); g.fillStyle = bar * 7 > i ? col : '#3b2370'; g.fill(); } } else {
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(262, 72, 52, 4);
      g.fillStyle = col; g.fillRect(262, 72, 52 * bar, 4); }
    }
    for (let i = 1; i < Math.min(3, list.length); i++) {
      const n = list[i], x = 332 + (i - 1) * 88;
      g.globalAlpha = i === 1 ? .95 : .7;
      plate(g, x, 4, 86, 66, C.plate, 8);
      if (n.type === 'corner') turnGlyph(g, x + 8, 8, 40, n.dir, n.grade); else eventGlyph(g, x + 14, 14, 28, n.event);
      g.font = cn(12.5, 800); g.textAlign = 'center';
      text(g, n.type === 'corner' ? (n.hairpin ? '发卡' : headText(n).slice(1)) : '', x + 66, 34);
      g.font = num(12, 600);
      text(g, Math.round(Math.max(0, n.s - s) / 10) * 10 + ' m', x + 41, 63, C.mute);
      g.textAlign = 'left';
      g.globalAlpha = 1;
    }
    if (calling) {
      let line = this.called.text;
      g.font = cn(15, 800); g.textAlign = 'center';
      while (g.measureText(line).width > 470 && line.length > 6) line = line.slice(0, -2) + '…';
      const tw = g.measureText(line).width + 34;
      plate(g, 260 - tw / 2, 100, tw, 28, C.plateSolid, 8);
      text(g, line, 260, 119);
      accent(g, 260 - tw / 2 + 8, 100, 24);
    }
  }

  _drawChip(car, env) {
    let surf = 0, snowOn = 0;
    const wh = car.wheels;
    if (wh && wh[0]) surf = wh[0].surf | 0;
    const state = env.snowCover > .25 && surf !== 6 ? '积雪' : env.ice > .25 && surf !== 6 ? '结冰' : env.wetness > .25 && surf !== 6 ? '湿滑' : '干燥';
    const minute = Math.floor(env.hour * 60), temp = Math.round(env.temperature), alt = Math.round((car.pos.y + 2500) / 5) * 5;
    const night = env.night > .5;
    const k0 = minute + (temp + 100) * 2048 + surf * 524288 + (alt + 500) * 8388608;
    const k1 = (night ? 1 : 0) + (car.tunnel ? 2 : 0) + state.charCodeAt(0) * 8;
    if (this.chip.key === k0 && this.chip.key2 === k1 && this.chip.keyW === env.weather) return;
    this.chip.key = k0; this.chip.key2 = k1; this.chip.keyW = env.weather;
    const g = this.chip.begin();
    plate(g, 0, 0, 288, 62);
    weatherIcon(g, 14, 6, 30, env.weather, C.paper, night);
    g.font = cn(14, 800); text(g, WEATHER_NAMES[env.weather] || env.weather, 52, 27);
    g.font = num(17, 700); g.textAlign = 'right';
    text(g, temp + '°C', 180, 28);
    g.font = numI(26);
    text(g, fmtClock(env.hour), 268, 31);
    g.textAlign = 'left';
    g.fillStyle = C.line; g.fillRect(14, 39, 256, 1);
    g.font = cn(12, 700);
    text(g, `路面  ${SURF_NAMES[surf] || '沥青'} · ${state}`, 14, 55, state === '干燥' ? C.paper : C.accent);
    g.textAlign = 'right'; g.font = num(12.5, 600);
    text(g, (car.tunnel ? '隧道内 · ' : '') + alt + ' m', 270, 55, C.mute);
  }

  _drawMini(car, ghost, fx, fz) {
    const range = this.zoom === 'near' ? 220 : 620;
    const w = this.mini, g = w.begin();
    const R = 92, cx = 98, cy = 98, sc = R / range;
    g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fillStyle = C.pop ? C.plate : 'rgba(9,12,17,.62)'; g.fill(); if (C.pop) { g.save(); g.clip(); pop.dotField(g, cx - R, cy - R, R * 2, R * 2, 'rgba(34,211,255,.40)', (u, v) => Math.max(0, u + v - 1.0) * .8, 9); g.restore(); }
    g.save();
    g.beginPath(); g.arc(cx, cy, R - 2, 0, 7); g.clip();
    // heading-up transform: forward (fx,fz) points to screen up
    const px = car.pos.x, pz = car.pos.z;
    const X = (x, z) => cx + (-(x - px) * fz + (z - pz) * fx) * sc;
    const Y = (x, z) => cy - ((x - px) * fx + (z - pz) * fz) * sc;
    const lim = (range * 1.3) ** 2, st = this.stage, T = this.ctx.world.track;
    const pass = (style, width, inStage, dash) => {
      g.strokeStyle = style; g.lineWidth = width; g.setLineDash(dash || []);
      g.beginPath();
      let pen = false;
      for (let i = 0; i < this.rx.length; i++) {
        const x = this.rx[i], z = this.rz[i], s = this.rs[i];
        if ((x - px) ** 2 + (z - pz) ** 2 > lim || (inStage && (s < st.from || s > st.to))) { pen = false; continue; }
        const a = X(x, z), b = Y(x, z);
        pen ? g.lineTo(a, b) : g.moveTo(a, b);
        pen = true;
      }
      g.stroke();
      g.setLineDash([]);
    };
    g.lineJoin = 'round'; g.lineCap = 'round';
    const rw = this.zoom === 'near' ? 7 : 4;
    if (C.pop) { pass(C.ink, rw + 9, false); pass(C.edge, rw + 4, false); if (this.mode !== 'free') pass('#8d7bc4', rw, false); } else {
    pass('rgba(0,0,0,.65)', rw + 3, false);
    pass('rgba(255,255,255,.4)', rw, false); }
    pass(this.mode === 'free' ? C.pop ? C.accent : '#fff' : C.accent, rw, true); if (C.pop) pass('#ff2f8e', rw * .34, true, [5, 9]);
    const o = this._o || (this._o = {});
    const mark = (s, fill, r) => {
      this.ctx.world.sample(s, o);
      if ((o.x - px) ** 2 + (o.z - pz) ** 2 > lim) return;
      g.fillStyle = fill; g.strokeStyle = C.ink; g.lineWidth = 2;
      g.beginPath(); g.arc(X(o.x, o.z), Y(o.x, o.z), r, 0, 7); g.fill(); g.stroke();
    };
    if (this.mode !== 'free') { mark(st.from, C.good, 6); mark(st.to, '#fff', 6); }
    if (this.ctx.world.hasTunnel) { mark(T.tunnel[0], '#7f92b0', 4); mark(T.tunnel[1], '#7f92b0', 4); }
    for (const b of this.ctx.mods.fx?.crates?.open || []) { this.ctx.world.sample(b.s, o); const x = o.x + o.nx * b.d, z = o.z + o.nz * b.d; if ((x - px) ** 2 + (z - pz) ** 2 > lim) continue; const a = X(x, z), c = Y(x, z), q = this.zoom === 'near' ? 5 : 3.5; g.fillStyle = '#ff2f8a'; g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.rect(a - q, c - q, q * 2, q * 2); g.fill(); g.stroke(); } // nitro boxes
    if (ghost) { g.fillStyle = C.ghost; g.beginPath(); g.arc(X(ghost.x, ghost.z), Y(ghost.x, ghost.z), 4.5, 0, 7); g.fill(); }
    g.restore();
    if (C.pop) { g.beginPath(); g.arc(cx, cy, R - 2, 0, 7); g.lineWidth = 9; g.strokeStyle = C.ink; g.stroke(); g.lineWidth = 4.5; g.strokeStyle = C.edge; g.stroke(); g.save(); g.translate(cx, cy); g.beginPath(); g.moveTo(0, -17); g.lineTo(12, 12); g.lineTo(0, 5); g.lineTo(-12, 12); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 7; g.strokeStyle = C.ink; g.stroke(); g.lineWidth = 3; g.strokeStyle = C.edge; g.stroke(); g.fillStyle = '#ff2f8e'; g.fill(); g.restore(); } else {
    g.fillStyle = '#fff'; g.strokeStyle = C.ink; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy - 9); g.lineTo(cx + 6.5, cy + 7); g.lineTo(cx, cy + 3.5); g.lineTo(cx - 6.5, cy + 7); g.closePath(); g.stroke(); g.fill(); }
    g.beginPath(); g.arc(cx, cy, R, 0, 7); g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 2; g.stroke();
    // north marker on the rim (world north = -Z)
    const nx = -fx, ny = fz; // screen direction of world north (-Z) in the heading-up frame
    g.fillStyle = C.accent; g.beginPath(); g.arc(cx + nx * R, cy + ny * R, 8.5, 0, 7); g.fill();
    g.fillStyle = C.ink; g.font = cn(10.5, 900); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('北', cx + nx * R, cy + ny * R + .5);
  }

  _drawDamage(car) {
    const d = car.damage;
    if (!d) return;
    const s = d.susp || [0, 0, 0, 0];
    const q = v => Math.round(Math.min(1, v || 0) * 20);
    const key = q(d.total) + q(d.engine) * 32 + q(d.gearbox) * 1024 + q(d.body) * 32768 + q(d.lights) * 1048576 + (q(s[0]) + q(s[1]) * 21 + q(s[2]) * 441 + q(s[3]) * 9261) * 33554432;
    if (this.dmg.key === key) return;
    this.dmg.key = key;
    const g = this.dmg.begin();
    plate(g, 0, 0, 92, 124, 'rgba(9,12,17,.55)', 8);
    if (C.pop) { pop.car(g, d, s); const h = Math.max(0, Math.round((1 - (d.total || 0)) * 100)); g.textAlign = 'center'; g.font = num(16); text(g, h + '%', 46, 116, h < 50 ? C.bad : h < 85 ? C.accent : C.good); return; }
    const col = v => v > .55 ? C.bad : v > .18 ? C.accent : 'rgba(255,255,255,.42)';
    // wheels
    for (let i = 0; i < 4; i++) { g.fillStyle = col(s[i]); g.fillRect(i % 2 ? 56 : 22, i < 2 ? 22 : 68, 9, 18); }
    g.strokeStyle = col(d.body || 0); g.lineWidth = 2;
    g.beginPath(); g.moveTo(36, 12); g.lineTo(51, 12); g.quadraticCurveTo(56, 14, 56, 24); g.lineTo(56, 88); g.quadraticCurveTo(56, 94, 50, 94); g.lineTo(37, 94); g.quadraticCurveTo(31, 94, 31, 88); g.lineTo(31, 24); g.quadraticCurveTo(31, 14, 36, 12); g.stroke();
    g.fillStyle = col(d.engine || 0); g.fillRect(36, 20, 15, 17);
    g.fillStyle = col(d.gearbox || 0); g.fillRect(39, 41, 9, 14);
    g.fillStyle = col(d.gearbox || 0); g.fillRect(42.5, 56, 2, 24);
    g.fillStyle = col(d.lights || 0); g.fillRect(34, 8, 6, 3); g.fillRect(47, 8, 6, 3);
    const health = Math.max(0, Math.round((1 - (d.total || 0)) * 100));
    g.textAlign = 'center'; g.font = cn(11, 700);
    text(g, `车况 ${health}%`, 46, 114, health < 50 ? C.bad : health < 85 ? C.accent : C.mute);
  }

  setCall(textLine) {
    this.called = { text: textLine, t: 2.6 + textLine.length * .08, id: (this.called?.id || 0) + 1 };
    this.strip.key = NaN;
  }

  /** state: {car, env, race, free: liveDelta|null, settings, noteS, notes, ghost, ghostS, showNotes} */
  update(dt, state) {
    if (!this.visible) return;
    this.t += dt; this._shake(dt, state.car, state.settings);
    if (this.called && this.called.t > 0) { this.called.t -= dt; if (this.called.t <= 0) this.strip.key = NaN; }
    if (this.splitFlash > 0) { this.splitFlash -= dt; if (this.splitFlash <= 0) this.timer.key = NaN; }
    const car = state.car, s = state.s;
    this._drawTach(car, state.settings);
    this._drawTimer(state);
    this.progress.show(true);
    this._drawProgress(s, state.ghostS, state.race ? state.race.splits : null);
    this.strip.show(state.showNotes);
    if (state.showNotes) this._drawStrip(s, state.notes);
    this._drawChip(car, state.env);
    this.mini.show(this.zoom !== 'off');
    this.miniT = (this.miniT || 0) - dt;
    if (this.zoom !== 'off' && (this.miniT <= 0 || this.mini.key !== 0)) {
      this.miniT = 1 / 30;
      this.mini.key = 0;
      const q = car.quat;
      let fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
      const l = Math.hypot(fx, fz) || 1;
      this._drawMini(car, state.ghost, fx / l, fz / l);
    }
    this._drawDamage(car);
  }
}
