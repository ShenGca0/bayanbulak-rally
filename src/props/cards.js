// Painted turf atlas (2×3 cells: four side views, two top views), rasterised in code: fine blades on every card.
// R = brightness, G = dryness of that blade, B = height along the blade, A = coverage.  Mipmaps keep coverage.
import * as THREE from 'three';
import { rng } from '../core/noise.js';

const CELL = 256, COLS = 2, ROWS = 3;

/** cells 0-3: a clump seen from the side (ragged base, fine blades); cells 4-5: a cushion seen from above */
function paint(seed) {
  const R = rng(seed);
  const W = CELL * COLS, H = CELL * ROWS;
  const data = new Uint8ClampedArray(W * H * 4);
  // analytic blade rasteriser (deterministic, independent of the browser's canvas anti-aliasing)
  const dot = (ox, oy, x, y, half, shade, dry, t) => {
    const yi = Math.round(y);
    if (yi < 1 || yi >= CELL - 1) return;
    for (let xi = Math.floor(x - half - 1); xi <= Math.ceil(x + half + 1); xi++) {
      if (xi < 1 || xi >= CELL - 1) continue;
      const cov = Math.max(0, Math.min(1, half + 0.5 - Math.abs(xi - x)));
      if (cov <= 0) continue;
      const p = ((oy + yi) * W + ox + xi) * 4;
      if (cov * 255 >= data[p + 3] * 0.6) {
        const rim = 1 - 0.25 * Math.min(1, Math.abs(xi - x) / Math.max(half, 0.6));
        data[p] = 255 * shade * rim;
        data[p + 1] = 255 * dry;
        data[p + 2] = 255 * t;
      }
      data[p + 3] = Math.max(data[p + 3], cov * 255);
    }
  };
  for (let v = 0; v < 4; v++) {
    const ox = (v % COLS) * CELL, oy = ((v / COLS) | 0) * CELL;
    const list = [];
    for (let b = 0; b < 170; b++) {
      const g = R() + R() - 1; // denser in the middle
      const bx = CELL * (0.5 + g * 0.36);
      const by = CELL * (0.99 - R() * 0.24 - Math.abs(g) * 0.05); // ragged base: no straight line where the card meets the soil
      const h = CELL * (0.18 + 0.56 * Math.pow(R(), 0.9)) * (1 - Math.abs(g) * 0.4) + (by - CELL * 0.76) * 0.5;
      const lean = g * CELL * (0.18 + R() * 0.42) + (R() - 0.5) * CELL * 0.3;
      list.push({ bx, by, h, lean, w: 2.2 + 2.6 * R(), dry: R(), shade: 0.42 + R() * 0.58 });
    }
    list.sort((a, b) => a.shade - b.shade); // darker blades behind
    for (const bl of list) {
      const steps = Math.ceil(bl.h * 1.2);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = bl.bx + bl.lean * t * t, y = bl.by - bl.h * (t - 0.2 * t * t * Math.min(1, Math.abs(bl.lean) / (CELL * 0.25)));
        dot(ox, oy, x, y, Math.max(0.5, (bl.w * (1 - t * t * 0.85)) / 2), bl.shade * (0.55 + 0.45 * Math.min(1, t * 1.8)), bl.dry, t);
      }
    }
  }
  for (let v = 4; v < 6; v++) {
    const ox = (v % COLS) * CELL, oy = ((v / COLS) | 0) * CELL;
    const list = [];
    for (let b = 0; b < 150; b++) {
      const an = R() * Math.PI * 2, r0 = Math.pow(R(), 0.8) * CELL * 0.2, len = CELL * (0.09 + R() * 0.2);
      list.push({ an, r0, len, bend: (R() - 0.5) * 0.9, w: 2.4 + 3 * R(), dry: R(), shade: 0.45 + R() * 0.55 });
    }
    list.sort((a, b) => a.shade - b.shade);
    for (const bl of list) {
      const steps = Math.ceil(bl.len * 1.3);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, an = bl.an + bl.bend * t, r = bl.r0 + bl.len * t;
        const x = CELL / 2 + Math.cos(an) * r, y = CELL / 2 + Math.sin(an) * r;
        const half = Math.max(0.5, (bl.w * (1 - t * t * 0.8)) / 2), c = bl.shade * (0.6 + 0.4 * t);
        // stamp a small disc so blades at any angle keep their width
        for (let yy = -Math.floor(half); yy <= Math.floor(half); yy++) dot(ox, oy, x, y + yy, Math.sqrt(Math.max(0.2, half * half - yy * yy)), c, bl.dry, 0.35 + 0.65 * t);
      }
    }
  }
  return { data: new Uint8Array(data.buffer), W, H };
}

/** box-filtered mip chain whose alpha is rescaled so that the alpha-tested coverage does not shrink with distance */
export function mipChain(data, W, H, ref = 128) {
  const coverage = (d, k) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * k >= ref) n++; return n / (d.length / 4); };
  const target = coverage(data, 1);
  const mips = [{ data, width: W, height: H }];
  let cur = data, w = W, h = H;
  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), out = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++) {
        let a = 0, r = 0, g = 0, b = 0, wsum = 0;
        for (let j = 0; j < 2; j++)
          for (let i = 0; i < 2; i++) {
            const p = (Math.min(h - 1, y * 2 + j) * w + Math.min(w - 1, x * 2 + i)) * 4, al = cur[p + 3];
            a += al; const wt = al + 1; r += cur[p] * wt; g += cur[p + 1] * wt; b += cur[p + 2] * wt; wsum += wt;
          }
        const q = (y * nw + x) * 4;
        out[q] = r / wsum; out[q + 1] = g / wsum; out[q + 2] = b / wsum; out[q + 3] = a / 4;
      }
    cur = out; w = nw; h = nh;
    let lo = 0.5, hi = 8;
    for (let it = 0; it < 10; it++) { const m = (lo + hi) / 2; if (coverage(out, m) > target) hi = m; else lo = m; }
    const k = (lo + hi) / 2, scaled = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i += 4) { scaled[i] = out[i]; scaled[i + 1] = out[i + 1]; scaled[i + 2] = out[i + 2]; scaled[i + 3] = Math.min(255, out[i + 3] * k); }
    mips.push({ data: scaled, width: nw, height: nh });
  }
  return mips;
}

/** flower clumps, same cells: 0 daisies, 1 spikes, 2 umbels, 3 cups; 4-5 heads seen from above.  G = 1 marks a petal */
function paintFlowers(seed) {
  const R = rng(seed), W = CELL * COLS, H = CELL * ROWS, d = new Uint8ClampedArray(W * H * 4);
  const px = (ox, oy, x, y, a, shade, g, b) => { x |= 0; y |= 0; if (x < 2 || y < 2 || x >= CELL - 2 || y >= CELL - 2 || a <= 0) return; const p = ((oy + y) * W + ox + x) * 4; if (a > 0.45) { d[p] = 255 * shade; d[p + 1] = 255 * g; d[p + 2] = 255 * b; } d[p + 3] = Math.max(d[p + 3], 255 * Math.min(1, a)); };
  const blob = (ox, oy, x, y, rx, ry, an, shade, g) => { const m = Math.max(rx, ry) + 1, c = Math.cos(an), s = Math.sin(an); for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) { const u = (i * c + j * s) / rx, v = (-i * s + j * c) / ry, q = Math.hypot(u, v); px(ox, oy, x + i, y + j, (1 - q) * Math.min(rx, ry) + 0.5, shade * (0.8 + 0.25 * (1 - q) - 0.1 * v), g, 1); } };
  const head = (ox, oy, x, y, r, kind, sq) => {
    const sh = 0.78 + R() * 0.22;
    if (kind === 0) { const n = 9 + (R() * 4 | 0), a0 = R() * 6; for (let k = 0; k < n; k++) { const a = a0 + k / n * 6.283; blob(ox, oy, x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62 * sq, r * 0.46, r * 0.2 * (0.5 + 0.5 * sq), Math.atan2(Math.sin(a) * sq, Math.cos(a)), sh * (0.86 + 0.14 * R()), 1); } blob(ox, oy, x, y - 1, r * 0.3, r * 0.26 * (0.5 + 0.5 * sq), 0, 0.42, 1); }
    else if (kind === 1) { for (let k = 0; k < 15; k++) { const t = k / 14; for (let q = 0; q < 3; q++) blob(ox, oy, x + (R() - 0.5) * r * 1.5 * (1 - t * 0.75), y - t * r * 4.6 + (R() - 0.5) * 3, r * 0.42 * (1 - t * 0.6), r * 0.27 * (1 - t * 0.5), R() * 3, (0.62 + 0.38 * R()) * sh, 1); } }
    else if (kind === 2) { for (let k = 0; k < 24; k++) { const a = R() * 6.283, q = Math.sqrt(R()); blob(ox, oy, x + Math.cos(a) * q * r * 1.45, y + Math.sin(a) * q * r * 0.62, 2.6 + R() * 1.8, 2.3 + R() * 1.4, 0, (0.72 + 0.28 * R()) * sh, 1); } }
    else { for (let k = 0; k < 5; k++) { const a = -2.6 + k * 0.52; blob(ox, oy, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.42, r * 0.52, r * 0.36, a, sh * (0.7 + 0.3 * R()), 1); } blob(ox, oy, x, y + r * 0.12, r * 0.42, r * 0.22, 0, 0.5, 1); }
  };
  for (let v = 0; v < 4; v++) {
    const ox = (v % COLS) * CELL, oy = ((v / COLS) | 0) * CELL, st = [];
    for (let k = 0; k < 46; k++) { const g = R() + R() - 1, bx = CELL * (0.5 + g * 0.34), h = CELL * (0.14 + 0.26 * R()), le = g * CELL * 0.3 + (R() - 0.5) * 40, sh = 0.4 + 0.5 * R(); for (let i = 0; i <= h * 1.3; i++) { const t = i / (h * 1.3), w = 2.4 * (1 - t) + 0.6, x = bx + le * t * t; for (let q = -w; q <= w; q++) px(ox, oy, x + q, CELL * 0.985 - h * t, w + 0.5 - Math.abs(q), sh * (0.6 + 0.4 * t), 0, t * 0.8); } }
    const n = [9, 7, 8, 10][v];
    for (let k = 0; k < n; k++) st.push({ x: CELL * (0.13 + 0.74 * (k + R() * 0.8) / n), h: CELL * (v === 1 ? 0.42 + 0.2 * R() : 0.5 + 0.38 * R()), r: [12, 9, 12, 12][v] * (0.8 + R() * 0.45) });
    st.sort((a, b) => b.h - a.h);
    for (const s of st) { const bx = CELL * 0.5 + (s.x - CELL * 0.5) * 0.6; for (let i = 0; i <= s.h * 1.2; i++) { const t = i / (s.h * 1.2), x = bx + (s.x - bx) * t * t; for (let q = -1; q <= 1; q++) px(ox, oy, x + q, CELL * 0.985 - s.h * t, 1.3 - Math.abs(q) * 0.7, 0.7, 0, 0.3 + 0.5 * t); } head(ox, oy, s.x, CELL * 0.985 - s.h, s.r, v, 0.45 + 0.4 * R()); }
  }
  for (let v = 4; v < 6; v++) { const ox = (v % COLS) * CELL, oy = ((v / COLS) | 0) * CELL; for (let k = 0; k < 17; k++) { const a = R() * 6.283, q = Math.sqrt(R()) * CELL * 0.42; head(ox, oy, CELL / 2 + Math.cos(a) * q, CELL / 2 + Math.sin(a) * q, 9 + R() * 5, 0, 0.95); } }
  return { data: new Uint8Array(d.buffer), W, H };
}

export function turfAtlas(flowers = false) {
  const { data, W, H } = flowers ? paintFlowers(77) : paint(4242);
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.mipmaps = mipChain(data, W, H);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = false;
  t.flipY = false;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
