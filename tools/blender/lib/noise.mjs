// Periodic (tileable) noise used by the texture geometry generators. All coordinates u,v are in tile units [0,1).
export { rng, hash2, clamp, lerp, smoothstep } from '../../../src/core/noise.js';
import { hash2 } from '../../../src/core/noise.js';

const G = 256, GX = new Float32Array(G), GY = new Float32Array(G);
for (let i = 0; i < G; i++) { const a = (i + 0.5) / G * Math.PI * 2; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
const wrap = (i, n) => { i %= n; return i < 0 ? i + n : i; };
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);

/** periodic gradient noise, lattice period px,py. ~[-1,1] */
export function pperlin(x, y, px, py, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const x0 = wrap(ix, px), x1 = wrap(ix + 1, px), y0 = wrap(iy, py), y1 = wrap(iy + 1, py);
  const g = (i, j, dx, dy) => { const h = (hash2(i, j, seed) * G) | 0; return GX[h] * dx + GY[h] * dy; };
  const a = g(x0, y0, fx, fy), b = g(x1, y0, fx - 1, fy), c = g(x0, y1, fx, fy - 1), d = g(x1, y1, fx - 1, fy - 1);
  const u = fade(fx), v = fade(fy);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.41;
}
/** fractal periodic noise; fx,fy = lattice cells per tile at the first octave (integers) */
export function pfbm(u, v, fx, fy, oct = 4, gain = 0.5, seed = 0) {
  let s = 0, a = 1, t = 0;
  for (let i = 0; i < oct; i++) { s += a * pperlin(u * fx, v * fy, fx, fy, seed + i * 37); t += a; a *= gain; fx *= 2; fy *= 2; }
  return s / t;
}
export function pridged(u, v, fx, fy, oct = 4, gain = 0.55, seed = 0) {
  let s = 0, a = 1, t = 0;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(pperlin(u * fx, v * fy, fx, fy, seed + i * 53)); s += a * n * n; t += a; a *= gain; fx *= 2; fy *= 2; }
  return s / t;
}
/** periodic Worley. Cell grid nx*ny over the tile; cw,ch = cell size in metres for distance metric.
 *  returns into out: f1,f2 (metres), id (0..1 hash of nearest cell), dx,dy (metres from nearest feature point) */
export function pworley(u, v, nx, ny, cw, ch, seed, out) {
  const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y);
  let f1 = 1e9, f2 = 1e9, id = 0, bx = 0, by = 0;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const cx = ix + i, cy = iy + j, wx = wrap(cx, nx), wy = wrap(cy, ny);
    const px = cx + hash2(wx, wy, seed), py = cy + hash2(wx, wy, seed + 1);
    const dx = (x - px) * cw, dy = (y - py) * ch, d = Math.sqrt(dx * dx + dy * dy);
    if (d < f1) { f2 = f1; f1 = d; id = hash2(wx, wy, seed + 2); bx = dx; by = dy; } else if (d < f2) f2 = d;
  }
  out.f1 = f1; out.f2 = f2; out.id = id; out.dx = bx; out.dy = by; return out;
}
/** non-periodic 3D value noise (stone prototypes, trees). ~[-1,1] */
export function noise3(x, y, z, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
  const h = (i, j, k) => hash2(i + k * 157, j - k * 113, seed + k * 31) * 2 - 1;
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h(ix, iy, iz), h(ix + 1, iy, iz), fx), l(h(ix, iy + 1, iz), h(ix + 1, iy + 1, iz), fx), fy),
    l(l(h(ix, iy, iz + 1), h(ix + 1, iy, iz + 1), fx), l(h(ix, iy + 1, iz + 1), h(ix + 1, iy + 1, iz + 1), fx), fy), fz);
}
export function fbm3(x, y, z, oct = 3, seed = 0) { let s = 0, a = 1, t = 0; for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z, seed + i * 19); t += a; a *= 0.55; x *= 2.03; y *= 2.03; z *= 2.03; } return s / t; }
