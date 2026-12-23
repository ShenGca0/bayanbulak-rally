// Bedrock: ONE continuous wrapped height field (2048 x 2048 over 8 m) from three layers of "chipped planes"
// (anisotropic periodic cells, each with its own tilted plane; max/min of neighbouring planes gives sharp facets with
// irregular edges), three long oblique fractures and fine ridged noise. Colour is derived from the height only.
import { rng, pfbm, pridged, pperlin, clamp, smoothstep } from './lib/noise.mjs';

export const ROCK_L = 8;
const BED = Math.atan2(1, 3); // bedding dips along the lattice vector 3:1

/** periodic noise sampled on a coarse grid then bilinearly upsampled (fast for smooth fields) */
function field(N, res, fn) {
  const c = new Float32Array(res * res), out = new Float32Array(N * N);
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) c[j * res + i] = fn(i / res, j / res);
  for (let j = 0; j < N; j++) {
    const y = j / N * res, y0 = y | 0, fy = y - y0, y1 = (y0 + 1) % res;
    for (let i = 0; i < N; i++) {
      const x = i / N * res, x0 = x | 0, fx = x - x0, x1 = (x0 + 1) % res;
      out[j * N + i] = (c[y0 * res + x0] * (1 - fx) + c[y0 * res + x1] * fx) * (1 - fy) + (c[y1 * res + x0] * (1 - fx) + c[y1 * res + x1] * fx) * fy;
    }
  }
  return out;
}

/** periodic box blur (three passes ~ gaussian) */
function blur(a, N, rad) {
  let src = Float32Array.from(a), dst = new Float32Array(N * N);
  const w = 2 * rad + 1;
  for (let pass = 0; pass < 2; pass++) {
    for (const horizontal of [true, false]) {
      for (let l = 0; l < N; l++) {
        const at = t => horizontal ? l * N + t : t * N + l;
        let s = 0;
        for (let t = -rad; t <= rad; t++) s += src[at((t + N) % N)];
        for (let t = 0; t < N; t++) { dst[at(t)] = s / w; s += src[at((t + rad + 1) % N)] - src[at((t - rad + N) % N)]; }
      }
      [src, dst] = [dst, src];
    }
  }
  return src;
}

/** one layer: h = max over the nearest cells' tilted planes (planar facets, crisp creases, small fracture steps) */
function chipLayer(N, L, { along, across, off, slopeA, slopeC, seed, wx, wy, angle = BED, join = 0.42, steep = 2.6 }) {
  const r = rng(seed), px = L / N, n = N * N;
  const d1 = new Float32Array(n).fill(1e9), d2 = new Float32Array(n).fill(1e9), d3 = new Float32Array(n).fill(1e9);
  const v1 = new Float32Array(n), v2 = new Float32Array(n), v3 = new Float32Array(n), id = new Float32Array(n);
  const count = Math.round(L * L / (along * across)), side = Math.max(3, Math.round(Math.sqrt(count)));
  const Ra = along * 0.66, Rc = across * 0.66, DM = 3.2;
  for (let q = 0; q < side * side; q++) {
    const cx = ((q % side) + r()) / side * L, cy = (((q / side) | 0) + r()) / side * L;
    const an = angle + (r() - 0.5) * 0.45, ca = Math.cos(an), sa = Math.sin(an);
    const ra = Ra * (0.7 + r() * 0.7), rc = Rc * (0.7 + r() * 0.7);
    const z = (r() - 0.5) * 2 * off, ga = (r() - 0.5) * 2 * slopeA, gc = (r() - 0.5) * 2 * slopeC, tag = r() - 0.5;
    const ex = Math.sqrt((ra * ca) ** 2 + (rc * sa) ** 2) * DM + 0.15, ey = Math.sqrt((ra * sa) ** 2 + (rc * ca) ** 2) * DM + 0.15;
    for (let j = Math.floor((cy - ey) / px); j <= Math.ceil((cy + ey) / px); j++) {
      const jj = ((j % N) + N) % N, row = jj * N, y = j * px - cy;
      for (let i = Math.floor((cx - ex) / px); i <= Math.ceil((cx + ex) / px); i++) {
        const k = row + (((i % N) + N) % N), dx = i * px - cx + wx[k], dy = y + wy[k];
        const a = dx * ca + dy * sa, c = dy * ca - dx * sa, d = Math.sqrt((a * a) / (ra * ra) + (c * c) / (rc * rc));
        if (d >= d3[k]) continue;
        const v = z + ga * a + gc * c;
        if (d < d1[k]) { d3[k] = d2[k]; v3[k] = v2[k]; d2[k] = d1[k]; v2[k] = v1[k]; d1[k] = d; v1[k] = v; id[k] = tag; }
        else if (d < d2[k]) { d3[k] = d2[k]; v3[k] = v2[k]; d2[k] = d; v2[k] = v; }
        else { d3[k] = d; v3[k] = v; }
      }
    }
  }
  const h = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    // a neighbour's plane loses smoothly as it gets farther than the nearest one: continuous, creased, no steps
    const t2 = (d2[k] - d1[k]) / join, t3 = (d3[k] - d1[k]) / join, K = off * steep;
    h[k] = Math.max(v1[k], v2[k] - K * t2 * t2, v3[k] - K * t3 * t3);
  }
  return { h, id };
}

export function rockField(N = 2048) {
  const L = ROCK_L, px = L / N;
  const warp = (amp1, f1, amp2, f2, seed) => field(N, 1024, (u, v) => amp1 * pfbm(u, v, f1, f1, 3, 0.55, seed) + amp2 * pfbm(u, v, f2, f2, 3, 0.55, seed + 5));
  const wx = warp(0.2, 6, 0.026, 34, 101), wy = warp(0.2, 6, 0.026, 34, 202);
  // three scales, stretched ~1:2.5 along the bedding
  const A = chipLayer(N, L, { along: 2.4, across: 0.95, off: 0.17, slopeA: 0.12, slopeC: 0.34, seed: 11, wx, wy });
  const B = chipLayer(N, L, { along: 0.85, across: 0.35, off: 0.034, slopeA: 0.16, slopeC: 0.32, seed: 23, wx, wy });
  const C = chipLayer(N, L, { along: 0.28, across: 0.13, off: 0.008, slopeA: 0.2, slopeC: 0.36, seed: 37, wx, wy });
  // second joint set at a steep angle breaks the beds into angular pieces
  const J = chipLayer(N, L, { along: 1.3, across: 0.5, off: 0.09, slopeA: 0.14, slopeC: 0.34, seed: 41, wx: wy, wy: wx, angle: 1.02 });
  const ridge = field(N, 2048, (u, v) => pridged(u + 0.01 * pperlin(u * 9, v * 9, 9, 9, 7), v, 34, 34, 4, 0.6, 61) - 0.55);
  const fine = field(N, 1024, (u, v) => pfbm(u, v, 170, 170, 3, 0.65, 62));
  const bumps = field(N, 512, (u, v) => pfbm(u, v, 3, 3, 4, 0.55, 63));
  const fw = field(N, 1024, (u, v) => pfbm(u, v, 9, 9, 5, 0.6, 71));
  const fm = field(N, 256, (u, v) => smoothstep(-0.2, 0.15, pfbm(u, v, 3, 3, 3, 0.55, 72)));
  const H = new Float32Array(N * N);
  // long oblique fractures: integer lattice directions, so they wrap without a break
  const cracks = [{ a: 2, b: -1, c: 0.31, depth: 0.075, w: 0.055 }, { a: 1, b: 1, c: 0.77, depth: 0.05, w: 0.04 }, { a: 1, b: -3, c: 0.12, depth: 0.04, w: 0.03 }];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, u = i / N, v = j / N;
    // max of two joint-set layers, then min against a lifted copy: ridges as well as hollows
    let h = Math.max(A.h[k], J.h[k] - 0.02) + B.h[k] + C.h[k];
    h += 0.09 * bumps[k] + 0.019 * ridge[k] + 0.0028 * fine[k];
    for (let q = 0; q < cracks.length; q++) {
      const cr = cracks[q];
      let t = cr.a * u + cr.b * v + cr.c + fw[(k + q * 977 * N) % (N * N)] * 0.11 + fine[k] * 0.0006;
      t -= Math.floor(t);
      const d = Math.min(t, 1 - t) * L / Math.hypot(cr.a, cr.b);
      const w = cr.w * (0.4 + 0.9 * fm[(k + q * 613) % (N * N)]);
      if (d < w) h -= cr.depth * Math.pow(1 - d / w, 1.4) * (0.25 + 0.75 * fm[(k + q * 311 * N) % (N * N)]);
    }
    H[k] = h;
  }
  // ---- colour, derived from the height
  const s1 = blur(H, N, 3), s2 = blur(H, N, 14), s3 = blur(H, N, 46);
  const tone1 = field(N, 512, (u, v) => smoothstep(-0.3, 0.3, pfbm(u, v, 3, 3, 4, 0.6, 81)));
  const tone2 = field(N, 512, (u, v) => smoothstep(-0.1, 0.4, pfbm(u, v, 5, 5, 4, 0.6, 82)));
  const mott = field(N, 1024, (u, v) => pfbm(u, v, 24, 24, 4, 0.65, 83));
  const grain = field(N, 2048, (u, v) => pfbm(u, v, 250, 250, 2, 0.7, 84));
  const rustN = field(N, 512, (u, v) => smoothstep(0.05, 0.45, pfbm(u, v, 8, 8, 4, 0.6, 85)));
  const lichN = field(N, 512, (u, v) => smoothstep(0.34, 0.55, pfbm(u, v, 11, 11, 4, 0.6, 86)));
  const lichS = field(N, 2048, (u, v) => smoothstep(0.12, 0.3, pfbm(u, v, 150, 150, 3, 0.7, 87)));
  const col = new Float32Array(N * N * 3), rough = new Float32Array(N * N);
  const base = [0.222, 0.198, 0.16], grey = [0.178, 0.174, 0.164], brown = [0.19, 0.158, 0.122];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, u = i / N, v = j / N;
    const small = H[k] - s1[k], mid = H[k] - s2[k], big = H[k] - s3[k];
    const cav = clamp(-mid / 0.035 - big / 0.16, 0, 1);
    const edge = clamp(small / 0.016 * 0.25 + mid / 0.045 * 0.75, 0, 1);
    // faint beds parallel to the dip (value only)
    const bed = pperlin((3 * v - u) * 6, (u + 3 * v) * 0.0 + 0.5, 6, 1, 91) * 0.6 + pperlin((3 * v - u) * 17 + mott[k], 0.5, 17, 1, 92) * 0.4;
    const facet = clamp(0.1 * B.id[k] + 0.06 * A.id[k], -0.08, 0.08);
    let value = (1 + facet) * (1 + 0.05 * bed) * (1 + 0.2 * mott[k]) * (1 + 0.13 * grain[k]);
    value *= (1 - 0.3 * cav) * (1 + 0.11 * edge);
    for (let c = 0; c < 3; c++) {
      let q = base[c] + (grey[c] - base[c]) * tone1[k];
      q += (brown[c] - q) * tone2[k] * 0.8;
      q *= value;
      q *= 1 + edge * [0.05, 0.01, -0.05][c]; // worn edges are a touch warmer
      q += ([0.2, 0.125, 0.065][c] - q) * rustN[k] * clamp(cav * 1.6, 0, 1) * 0.45; // faint rust, cavities only
      const li = lichN[k] * lichS[k] * (1 - cav);
      q += ([0.27, 0.28, 0.235][c] - q) * li * 0.55;
      col[k * 3 + c] = q;
    }
    rough[k] = clamp(0.87 - 0.08 * edge + 0.06 * cav + 0.04 * bed, 0.6, 0.97);
  }
  return { N, L, H, col, rough };
}

/** the field as a three.js-style triangle soup (typed arrays), padded past the tile edges */
export function rockSoup(f, grainFreq = 55) {
  const { N, L, H, col, rough } = f, pad = 8, M = N + pad * 2, step = L / N, nv = (M + 1) * (M + 1);
  const s = { v: new Float32Array(nv * 3), c: new Float32Array(nv * 3), r: new Float32Array(nv), lp: new Float32Array(nv * 3), g: new Float32Array(nv), f: new Uint32Array(M * M * 6), cn: null };
  for (let j = 0, p = 0; j <= M; j++) for (let i = 0; i <= M; i++, p++) {
    const wi = (i - pad + N) % N, wj = (j - pad + N) % N, k = wj * N + wi;
    s.v[p * 3] = (i - pad) * step - L / 2; s.v[p * 3 + 1] = (j - pad) * step - L / 2; s.v[p * 3 + 2] = H[k];
    s.c[p * 3] = col[k * 3]; s.c[p * 3 + 1] = col[k * 3 + 1]; s.c[p * 3 + 2] = col[k * 3 + 2];
    s.r[p] = rough[k]; s.g[p] = 0.6;
    s.lp[p * 3] = wi * step * grainFreq; s.lp[p * 3 + 1] = wj * step * grainFreq;
  }
  for (let j = 0, p = 0; j < M; j++) for (let i = 0; i < M; i++, p += 6) {
    const a = j * (M + 1) + i;
    s.f[p] = a; s.f[p + 1] = a + 1; s.f[p + 2] = a + M + 2; s.f[p + 3] = a; s.f[p + 4] = a + M + 2; s.f[p + 5] = a + M + 1;
  }
  return s;
}
