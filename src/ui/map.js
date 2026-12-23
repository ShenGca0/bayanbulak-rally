// Stage map and elevation profile, drawn from the real DEM, satellite colour and centreline.
import { MAP } from '../core/maps.js';
import { C, num, cn, plate } from './draw.js';

export class MapArt {
  constructor(world) {
    this.world = world;
    this.sat = null;
    this.cache = new Map();
    this.ready = new Promise(res => {
      const im = new Image();
      im.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = im.width; c.height = im.height;
          const g = c.getContext('2d', { willReadFrequently: true });
          g.drawImage(im, 0, 0);
          this.sat = g.getImageData(0, 0, c.width, c.height);
          this.cache.clear();
        } catch { /* keep the plain relief map */ }
        res();
      };
      im.onerror = () => res();
      im.src = world.map.sat;
    });
  }

  /** view that frames a stage inside a w×h box */
  fit(stage, w, h, pad = 40) {
    const T = this.world.track;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = Math.floor(stage.from / T.ds); i <= Math.ceil(stage.to / T.ds) && i < T.n; i++) {
      x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]);
    }
    const scale = Math.min((w - pad * 2) / Math.max(400, x1 - x0), (h - pad * 2) / Math.max(400, z1 - z0));
    return { w, h, scale, x0: (x0 + x1) / 2 - w / 2 / scale, z0: (z0 + z1) / 2 - h / 2 / scale };
  }
  px(view, x, z) { return [(x - view.x0) * view.scale, (z - view.z0) * view.scale]; }

  /** dark stylised relief: satellite colour × hill shading + 50 m contours */
  terrain(view) {
    const key = [view.w, view.h, view.scale.toFixed(4), view.x0 | 0, view.z0 | 0, this.sat ? 1 : 0, C.pop ? 1 : 0].join();
    let c = this.cache.get(key);
    if (c) return c;
    const w = this.world, W = view.w, H = view.h;
    c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
    const N = w.N, dem = w.dem, cell = w.cell, half = w.half, sat = this.sat, step = 1 / view.scale;
    const hAt = (x, z) => {
      let fx = (x + half) / cell, fz = (z + half) / cell;
      fx = fx < 0 ? 0 : fx > N - 1.001 ? N - 1.001 : fx; fz = fz < 0 ? 0 : fz > N - 1.001 ? N - 1.001 : fz;
      const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, p = j * N + i;
      return (dem[p] * (1 - u) + dem[p + 1] * u) * (1 - v) + (dem[p + N] * (1 - u) + dem[p + N + 1] * u) * v;
    };
    const e = Math.max(cell, step), el0 = 2500;
    for (let py = 0; py < H; py++) {
      const z = view.z0 + py * step;
      for (let px = 0; px < W; px++) {
        const x = view.x0 + px * step, q = (py * W + px) * 4;
        const h = hAt(x, z), dx = (hAt(x + e, z) - hAt(x - e, z)) / (2 * e), dz = (hAt(x, z + e) - hAt(x, z - e)) / (2 * e);
        const sh = Math.max(0, (dx * .6 + .65 + dz * .46) / Math.hypot(dx, 1, dz)); // light from the north-west
        let r = 96, gg = 100, b = 104;
        if (sat) {
          const S = sat.width, u = Math.min(S - 1.001, Math.max(0, (x + half) / (half * 2) * S - .5)), v = Math.min(S - 1.001, Math.max(0, (z + half) / (half * 2) * S - .5));
          const i = u | 0, j = v | 0, a = u - i, bb = v - j, p = (j * S + i) * 4, s = sat.data, r2 = p + S * 4;
          const k = n => (s[p + n] * (1 - a) + s[p + 4 + n] * a) * (1 - bb) + (s[r2 + n] * (1 - a) + s[r2 + 4 + n] * a) * bb;
          r = k(0); gg = k(1); b = k(2);
          const l = r * .3 + gg * .59 + b * .11;
          r = l + (r - l) * .5; gg = l + (gg - l) * .55; b = l + (b - l) * .6;
          r = 38 + r * .42; gg = 40 + gg * .43; b = 46 + b * .44;
        }
        const lum = .22 + .92 * sh;
        r *= lum * .84; gg *= lum * .89; b *= lum * .98;
        // contour lines every 50 m of true elevation
        const el = h + el0, grad = Math.hypot(dx, dz) * step, lv = Math.round(el / 50);
        const dist = Math.abs(el - lv * 50) / Math.max(grad, .02);
        if (dist < 1.1) {
          const a = (1.1 - dist) * (lv % 5 === 0 ? .34 : .14) * Math.min(1, 14 / Math.max(grad, 1));
          r += (225 - r) * a; gg += (232 - gg) * a; b += (240 - b) * a;
        }
        if (C.pop) { // flat ink steps with a screen between them
          const t = Math.max(0, Math.min(.999, (r * .3 + gg * .59 + b * .11 - 14) / 74 + .20 * (h / 1400))), c1 = [[28, 10, 72], [92, 24, 150], [214, 30, 122], [255, 112, 74]], q4 = t * 3, n = q4 | 0, f = q4 - n, cx = ((px + (py / 5 & 1) * 2.5) % 5) - 2.5, cy = (py % 5) - 2.5, k = Math.hypot(cx, cy) < Math.sqrt(f) * 3.3 ? n + 1 : n; [r, gg, b] = c1[k]; if (dist < 1.1 && lv % 5 === 0) { r = 255; gg = 229; b = 0; }
        }
        const out = x < -half || x > half || z < -half || z > half;
        d[q] = out ? 14 : r; d[q + 1] = out ? 18 : gg; d[q + 2] = out ? 24 : b; d[q + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    if (this.cache.size > 6) this.cache.delete(this.cache.keys().next().value);
    this.cache.set(key, c);
    return c;
  }

  path(g, view, a, b, step = 6) {
    const o = this._o || (this._o = {});
    g.beginPath();
    for (let s = a; ; s += step) {
      const q = Math.min(s, b);
      this.world.sample(q, o);
      const x = (o.x - view.x0) * view.scale, y = (o.z - view.z0) * view.scale;
      s === a ? g.moveTo(x, y) : g.lineTo(x, y);
      if (q >= b) break;
    }
  }

  /** full map: relief, whole road, highlighted stage, markers and names */
  draw(g, view, stage, info, k = 1) {
    const w = this.world, T = w.track;
    g.drawImage(this.terrain(view), 0, 0);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const line = (a, b, col, width, dash) => {
      if (b <= a) return;
      g.setLineDash(dash || []); g.strokeStyle = col; g.lineWidth = width;
      this.path(g, view, a, b); g.stroke(); g.setLineDash([]);
    };
    line(0, Math.min(T.length, T.tunnel[0]), 'rgba(0,0,0,.55)', 4.5 * k); if (w.hasTunnel) line(T.tunnel[1], T.length, 'rgba(0,0,0,.55)', 4.5 * k);
    line(0, Math.min(T.length, T.tunnel[0]), 'rgba(255,255,255,.55)', 1.8 * k); if (w.hasTunnel) line(T.tunnel[1], T.length, 'rgba(255,255,255,.55)', 1.8 * k);
    if (w.hasTunnel) line(T.tunnel[0], T.tunnel[1], 'rgba(255,255,255,.45)', 1.6 * k, [3 * k, 6 * k]);
    // the selected stage
    const seg = [];
    const cuts = [stage.from, stage.to, ...info.zones.map(z => z[0]), T.tunnel[0], T.tunnel[1]].filter(s => s >= stage.from && s <= stage.to).sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) if (cuts[i] > cuts[i - 1]) {
      const mid = (cuts[i] + cuts[i - 1]) / 2;
      seg.push([cuts[i - 1], cuts[i], mid > T.tunnel[0] && mid < T.tunnel[1] ? 'tunnel' : w.roadSurface(mid) === 1 ? 'gravel' : 'asphalt']);
    }
    for (const [a, b, kind] of seg) if (kind !== 'tunnel') line(a, b, 'rgba(0,0,0,.75)', 8 * k);
    g.save(); g.shadowColor = C.accent; g.shadowBlur = 10 * k;
    for (const [a, b, kind] of seg) if (kind === 'asphalt') line(a, b, C.accent, 3.8 * k);
    for (const [a, b, kind] of seg) if (kind === 'gravel') line(a, b, '#ffe7b0', 3.8 * k);
    g.restore();
    for (const [a, b, kind] of seg) if (kind === 'gravel') line(a, b, '#8a5a12', 1.6 * k, [3 * k, 5 * k]);
    for (const [a, b, kind] of seg) if (kind === 'tunnel') line(a, b, C.accent, 3 * k, [7 * k, 7 * k]);

    // hairpins
    const o = {};
    g.fillStyle = '#ff4d3d'; g.strokeStyle = '#fff'; g.lineWidth = 1.2 * k;
    for (const n of info.notes) if (n.hairpin && n.s >= stage.from && n.s <= stage.to) {
      w.sample((n.s + n.e) / 2, o);
      const [x, y] = this.px(view, o.x, o.z);
      g.beginPath(); g.arc(x, y, 3.4 * k, 0, 7); g.fill(); g.stroke();
    }
    const flag = (s, kind) => {
      w.sample(s, o);
      const [x, y] = this.px(view, o.x, o.z);
      g.save();
      g.translate(x, y);
      g.beginPath(); g.arc(0, 0, 9 * k, 0, 7);
      g.fillStyle = kind === 'start' ? C.good : '#fff'; g.fill();
      g.lineWidth = 2.5 * k; g.strokeStyle = 'rgba(0,0,0,.8)'; g.stroke();
      if (kind === 'start') { g.fillStyle = '#06210f'; g.beginPath(); g.moveTo(-2.5 * k, -4.5 * k); g.lineTo(5 * k, 0); g.lineTo(-2.5 * k, 4.5 * k); g.fill(); }
      else { g.fillStyle = '#111'; const u = 3.4 * k; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) g.fillRect(-2 * u + i * u, -2 * u + j * u, u, u); }
      g.restore();
    };
    flag(stage.from, 'start'); flag(stage.to, 'finish');

    // names, placed beside the road; skipped when outside the frame
    g.textBaseline = 'middle';
    const label = (s, str, dx, dy) => {
      w.sample(s, o);
      const [x, y] = this.px(view, o.x, o.z);
      if (x < 0 || y < 0 || x > view.w || y > view.h) return;
      g.font = cn(11.5 * k, 700);
      const tw = g.measureText(str).width + 14 * k;
      let bx = x + dx * k - (dx < 0 ? tw : 0), by = y + dy * k;
      bx = Math.max(4, Math.min(view.w - tw - 4, bx)); by = Math.max(12 * k, Math.min(view.h - 12 * k, by));
      g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1 * k;
      g.beginPath(); g.moveTo(x, y); g.lineTo(dx < 0 ? bx + tw : bx, by); g.stroke();
      plate(g, bx, by - 9 * k, tw, 18 * k, 'rgba(8,11,16,.82)', 4 * k);
      g.fillStyle = C.paper; g.textAlign = 'left';
      g.fillText(str, bx + 7 * k, by + .5);
    };
    for (const l of info.labels) if (l.s >= stage.from - 200 && l.s <= stage.to + 200) label(l.s, l.text, l.dx, l.dy);

    // north arrow and scale bar
    g.textAlign = 'center';
    g.font = num(12 * k);
    g.fillStyle = C.paper;
    const nx = view.w - 22 * k, ny = 26 * k;
    g.beginPath(); g.moveTo(nx, ny - 12 * k); g.lineTo(nx + 6 * k, ny + 6 * k); g.lineTo(nx, ny + 2 * k); g.lineTo(nx - 6 * k, ny + 6 * k); g.fill();
    g.fillText('北', nx, ny + 16 * k);
    const nice = [200, 500, 1000, 2000].find(m => m * view.scale > 60 * k) || 2000;
    const sw = nice * view.scale, sx = view.w - sw - 14 * k, sy = view.h - 14 * k;
    g.strokeStyle = C.paper; g.lineWidth = 2 * k;
    g.beginPath(); g.moveTo(sx, sy - 4 * k); g.lineTo(sx, sy); g.lineTo(sx + sw, sy); g.lineTo(sx + sw, sy - 4 * k); g.stroke();
    g.fillText(nice >= 1000 ? nice / 1000 + ' km' : nice + ' m', sx + sw / 2, sy - 10 * k);
  }

  stats(stage, info) {
    const T = this.world.track;
    let lo = 1e9, hi = -1e9, up = 0, down = 0, gravel = 0, prev = null;
    for (let s = stage.from; s <= stage.to; s += 20) {
      const y = this.world.sample(s).y;
      lo = Math.min(lo, y); hi = Math.max(hi, y);
      if (prev !== null) { if (y > prev) up += y - prev; else down += prev - y; }
      prev = y;
      if (this.world.roadSurface(s) === 1) gravel += 20;
    }
    const inside = info.notes.filter(n => n.type === 'corner' && n.s >= stage.from && n.s <= stage.to);
    return {
      length: stage.to - stage.from, lo: lo + 2500, hi: hi + 2500, up, down,
      corners: inside.length, hairpins: inside.filter(n => n.hairpin).length,
      gravel, tunnel: Math.max(0, Math.min(stage.to, T.tunnel[1]) - Math.max(stage.from, T.tunnel[0]))
    };
  }

  /** elevation profile of a stage inside a box; returns the mapping used (for markers) */
  profile(g, stage, info, x, y, w, h, k = 1, { labels = true, hairpins = true, line = 2 } = {}) {
    const world = this.world, T = world.track, n = Math.max(40, Math.round(w / 2));
    const ys = new Array(n + 1);
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i <= n; i++) { const v = world.sample(stage.from + (stage.to - stage.from) * i / n).y; ys[i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const top = y + (labels ? 16 * k : 3 * k), bottom = y + h - (labels ? 20 * k : 6 * k);
    const X = s => x + (s - stage.from) / (stage.to - stage.from) * w;
    const Y = v => bottom - (v - lo) / Math.max(30, hi - lo) * (bottom - top);
    const base = bottom + 2 * k;
    // tunnel shading
    const t0 = Math.max(stage.from, T.tunnel[0]), t1 = Math.min(stage.to, T.tunnel[1]);
    if (t1 > t0) { g.fillStyle = 'rgba(120,140,170,.28)'; g.fillRect(X(t0), y, X(t1) - X(t0), base - y); }
    const grd = g.createLinearGradient(0, top, 0, base);
    if (C.pop) { grd.addColorStop(0, '#ff2f8e'); grd.addColorStop(.55, '#ff2f8e'); grd.addColorStop(.56, '#7a2cff'); grd.addColorStop(1, '#7a2cff'); line *= 1.7; } else { grd.addColorStop(0, 'rgba(255,178,26,.42)'); grd.addColorStop(1, 'rgba(255,178,26,.04)'); }
    g.beginPath(); g.moveTo(x, base);
    for (let i = 0; i <= n; i++) g.lineTo(x + w * i / n, Y(ys[i]));
    g.lineTo(x + w, base); g.closePath(); g.fillStyle = grd; g.fill();
    g.beginPath();
    for (let i = 0; i <= n; i++) i ? g.lineTo(x + w * i / n, Y(ys[i])) : g.moveTo(x, Y(ys[0]));
    if (C.pop) { g.lineJoin = 'round'; g.strokeStyle = C.ink; g.lineWidth = (line + 3) * k; g.stroke(); }
    g.strokeStyle = C.accent; g.lineWidth = line * k; g.lineJoin = 'round'; g.stroke();
    // surface strip
    const cuts = [stage.from, stage.to, ...info.zones.map(z => z[0]), T.tunnel[0], T.tunnel[1]].filter(s => s >= stage.from && s <= stage.to).sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1], b = cuts[i], mid = (a + b) / 2;
      if (b <= a) continue;
      g.fillStyle = mid > T.tunnel[0] && mid < T.tunnel[1] ? '#7f92b0' : world.roadSurface(mid) === 1 ? '#d9b36c' : '#5d6673';
      g.fillRect(X(a), base, X(b) - X(a) - .5, 3.5 * k);
    }
    if (hairpins) {
      g.fillStyle = '#ff4d3d';
      for (const nt of info.notes) if (nt.hairpin && nt.s >= stage.from && nt.s <= stage.to) g.fillRect(X(nt.s) - 1 * k, base - 5 * k, 2 * k, 5 * k);
    }
    if (labels) {
      g.font = num(11.5 * k, 600); g.textBaseline = 'alphabetic'; g.fillStyle = C.mute;
      g.textAlign = 'left'; g.fillText(`最高 ${Math.round(hi + 2500)} m`, x, y + 11 * k);
      g.textAlign = 'right'; g.fillText(`最低 ${Math.round(lo + 2500)} m`, x + w, y + 11 * k);
      const len = (stage.to - stage.from) / 1000, stepKm = len > 10 ? 4 : len > 5 ? 2 : 1;
      g.textAlign = 'center';
      for (let km = 0; km < len - stepKm * .35; km += stepKm) g.fillText(km + ' km', x + km / len * w + (km ? 0 : 12 * k), y + h - 3 * k);
      g.textAlign = 'right'; g.fillText(len.toFixed(1) + ' km', x + w, y + h - 3 * k);
    }
    return { X, Y: s => Y(world.sample(s).y), top, bottom };
  }
}

/** place names shown on the maps and in free roam */
export const PLACES = MAP.places.map(([from, name]) => ({ from, name }));
export const placeAt = s => { let p = PLACES[0]; for (const q of PLACES) if (s >= q.from) p = q; return p.name; };
export const MAP_LABELS = MAP.labels;
