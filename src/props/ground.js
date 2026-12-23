// What the ground under a prop looks like and where it really is. Mirrors the terrain module (same de-lit satellite,
// same tileable noise, same material weights, same road clamp) so vegetation reads as one surface with the mountain.
import * as THREE from 'three';
import { SHOULDER_W, SURF } from '../core/world.js';
import { hash2, smoothstep, clamp } from '../core/noise.js';

function pnoise(u, v, p, seed) {
  const x = u * p, y = v * p, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, a = ix % p, b = iy % p, c = (ix + 1) % p, d = (iy + 1) % p, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const h0 = hash2(a, b, seed), h1 = hash2(c, b, seed), h2 = hash2(a, d, seed), h3 = hash2(c, d, seed);
  return h0 + (h1 - h0) * sx + (h2 - h0) * sy + (h0 - h1 - h2 + h3) * sx * sy;
}
function pfbm(u, v, p, oct, seed) { let s = 0, a = 0.5, t = 0; for (let o = 0; o < oct; o++) { s += a * pnoise(u, v, p << o, seed + o * 13); t += a; a *= 0.5; } return s / t; }

/** 256² RGBA tileable fbm, identical to the terrain's macro noise */
export function noiseTexture() {
  const S = 256, d = new Uint8Array(S * S * 4), f = new Float32Array(S * S);
  for (let c = 0; c < 4; c++) {
    let mn = 1, mx = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const v = pfbm(x / S, y / S, c === 3 ? 8 : 4, c === 3 ? 6 : 5, 101 + c * 31); f[y * S + x] = v; if (v < mn) mn = v; if (v > mx) mx = v; }
    for (let p = 0; p < S * S; p++) d[p * 4 + c] = ((f[p] - mn) / (mx - mn)) * 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const L2S = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) { const v = i / 4096; L2S[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); }
const S2L = new Float32Array(256);
for (let i = 0; i < 256; i++) { const v = i / 255; S2L[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }

/** divide the baked low-sun shading out of the satellite image (in place, sRGB bytes, N×N over ±5120 m) */
export function delight(d, N, world) {
  const H = world.dem, M = world.N, k0 = M / N;
  const a = (155 * Math.PI) / 180, e = (20 * Math.PI) / 180, lx = Math.sin(a) * Math.cos(e), ly = Math.sin(e), lz = -Math.cos(a) * Math.cos(e);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const p = j * N + i, gi = (i * k0) | 0, gj = (j * k0) | 0;
    const i0 = gi > 1 ? gi - 2 : gi, i1 = gi < M - 2 ? gi + 2 : gi, j0 = gj > 1 ? gj - 2 : gj, j1 = gj < M - 2 ? gj + 2 : gj;
    const nx = (H[gj * M + i0] - H[gj * M + i1]) / 40, nz = (H[j0 * M + gi] - H[j1 * M + gi]) / 40, il = 1 / Math.sqrt(nx * nx + nz * nz + 1), ndl = Math.max(0, (nx * lx + ly + nz * lz) * il);
    let f = 0.208 / (0.0865 + 0.354 * ndl); f = f < 0.62 ? 0.62 : f > 1.85 ? 1.85 : f; f = 1 + (f - 1) * 0.88;
    let r = S2L[d[p * 4]] * f, g = S2L[d[p * 4 + 1]] * f, b = S2L[d[p * 4 + 2]] * f;
    const l = r * 0.21 + g * 0.72 + b * 0.07, k = l > 0.42 ? (0.42 + (l - 0.42) * 0.35) / l : l < 0.045 ? (0.045 - (0.045 - l) * 0.4) / Math.max(l, 0.004) : 1;
    r *= k; g *= k; b *= k;
    d[p * 4] = L2S[Math.min(4096, r * 4096) | 0]; d[p * 4 + 1] = L2S[Math.min(4096, g * 4096) | 0]; d[p * 4 + 2] = L2S[Math.min(4096, b * 4096) | 0];
  }
}

/** Height of the surface that is actually drawn at (x,z).
 *  Beside the road the terrain module draws its own verge strip (cross-section rows every metre, fixed lateral
 *  offsets); we reproduce that exactly from its Heights / layout objects so nothing floats or sinks at the edge.
 *  Without the terrain module (isolated tests) the carved DEM clamped under the road is used. */
const GAPS = [0, 0.35, 0.8, 1.3, 1.9, 2.6, 3.4];
export class Ground {
  constructor(world, road, terrain = null) {
    this.world = world; this.road = road;
    this.heights = terrain?.heights || null;
    this.layout = terrain?.layout || null;
    this.o = {};
    this.gm = [new Float32Array(world.track.n).fill(-1), new Float32Array(world.track.n).fill(-1)];
    this.info = { y: 0, gap: 1000, side: 1, s: -1, wall: 0, blocked: false };
  }
  _raw(x, z) { return this.heights ? this.heights.rawTop(x, z) : this.world.heightAt(x, z); }
  /** terrain chunk surface: raw height + micro relief, clamped under the road ribbon */
  mesh(x, z) {
    const W = this.world;
    let h = this._raw(x, z);
    const rd = W.roadDist(x, z);
    if (rd >= 8) h += W.roughness(x, z, SURF.GRASS) * smoothstep(8, 11, rd);
    if (rd < 13) {
      const q = this.road.query(x, z, 10, h);
      if (q && !q.tunnel) {
        const e = q.hw + SHOULDER_W;
        if (q.d < e + 1.8) {
          const dc = Math.min(q.d, e) * q.side, cam = W.track.camber[q.i];
          h = Math.min(h, q.y - cam * dc - (q.d > q.hw ? (Math.min(q.d, e) - q.hw) * 0.045 : 0) - 0.26);
        }
      }
    }
    return h;
  }
  _column(o, side, e, edge, gp, wall) {
    if (gp === 0) return edge;
    const d = side * (e + gp);
    let y = this._raw(o.x + o.nx * d, o.z + o.nz * d);
    if (wall === 2 && gp <= 2) y = Math.min(y, edge - (gp > 0.5 && gp < 1.6 ? 0.15 : 0.015));
    else if (wall === 1) y = Math.min(y, edge - 0.02);
    return gp === 3.4 ? y - 0.45 : y + 0.012;
  }
  /** how far beyond the shoulder the masonry wall and its backfill reach at sample i */
  _wallReach(o, side, e, i, si) {
    let v = this.gm[si][i];
    if (v >= 0) return v;
    const W = this.world, H = Math.max(0.8, this.layout.wallH[si][i]), yt = W.roadY(o, side * (e + 0.38)) + H;
    let gm = 0.38 + H * 0.12 + 0.4;
    while (gm < 7) { const d = side * (e + gm); if (W.heightAt(o.x + o.nx * d, o.z + o.nz * d) >= yt) break; gm += 0.3; }
    return (this.gm[si][i] = gm + 1.1);
  }
  /** surface height plus roadside facts: distance beyond the shoulder, wall type, whether plants are impossible */
  probe(x, z, out = this.info) {
    const W = this.world;
    out.gap = 1000; out.wall = 0; out.blocked = false; out.s = -1;
    if (W.roadDist(x, z) >= 24) { out.y = this.mesh(x, z); return out; }
    const h = this.mesh(x, z);
    const q = this.road.query(x, z, 18, h);
    if (!q) { out.y = h; return out; }
    out.gap = q.edge; out.side = q.side; out.s = q.s;
    const T = W.track.tunnel, d = q.d, edgeGap = q.edge, side = q.side, s = q.s, si = side > 0 ? 0 : 1;
    if (d < 17 && (Math.abs(s - T[0]) < 17 || Math.abs(s - T[1]) < 17)) out.blocked = true; // portal cut-outs
    if (q.tunnel) { out.y = h; return out; }
    const i = Math.min(W.track.n - 1, Math.round(s / 2));
    const wall = this.layout ? this.layout.wall[si][i] : 0;
    out.wall = wall;
    if (edgeGap >= 9 && !wall) { out.y = h; return out; }
    const o = W.sample(s, this.o), e = o.hw + SHOULDER_W;
    let y = h;
    if (edgeGap <= 0) y = W.roadY(o, side * Math.min(d, e));
    else if (edgeGap < 3.4 && this.heights) {
      const edge = W.roadY(o, side * e);
      let k = 1;
      while (k < 6 && GAPS[k] < edgeGap) k++;
      const a = this._column(o, side, e, edge, GAPS[k - 1], wall), b = this._column(o, side, e, edge, GAPS[k], wall);
      y = a + (b - a) * clamp((edgeGap - GAPS[k - 1]) / (GAPS[k] - GAPS[k - 1]), 0, 1);
      if (edgeGap > 2.6) y = Math.max(y, h);
    }
    if (wall === 1) { if (edgeGap < this._wallReach(o, side, e, i, si)) out.blocked = true; }
    else if (wall === 2) {
      if (edgeGap < 2.1) out.blocked = true; // lined drainage ditch
      else if (edgeGap < 9) {
        const d2 = side * (e + edgeGap);
        if (W.heightAt(o.x + o.nx * d2, o.z + o.nz * d2) - W.roadY(o, side * e) < this.layout.wallH[si][i]) y = Math.max(y, W.heightAt(x, z) + 0.12); // planted lattice cells
      }
    }
    out.y = y;
    return out;
  }
  y(x, z) { return this.probe(x, z).y; }
  /** unit normal of the drawn surface (into a Vector3) */
  normal(x, z, out, e = 0.8) {
    const hx = this.y(x + e, z) - this.y(x - e, z), hz = this.y(x, z + e) - this.y(x, z - e);
    return out.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
  }
  slope(x, z, e = 1.5) { return Math.hypot(this.y(x + e, z) - this.y(x - e, z), this.y(x, z + e) - this.y(x, z - e)) / (2 * e); }
}

/** GLSL twin of the terrain material weights (no chute/curvature maps): grass, rock, scree and ground albedo. */
export const GROUND_GLSL = /* glsl */`
uniform sampler2D uSat, uNoise;
struct Gnd { float grass, rock, scree, green, lush, el, verge; vec3 col, cVerge; vec4 n2, n3; };
Gnd groundAt(vec2 p, float y, float ny, float gap){
  Gnd g;
  vec4 n1=textureLod(uNoise,p/431.,0.), n2=textureLod(uNoise,p/67.,0.), n3=textureLod(uNoise,p/11.3,0.);
  float slope=1.-ny;
  float el=y+2500.+(n1.r-.5)*240.+(n2.r-.5)*70.;
  vec3 sat=textureLod(uSat,(p+5120.)/10240.,0.).rgb*.78;
  float slum=dot(sat,vec3(.2126,.7152,.0722));
  float green=(sat.g-.5*(sat.r+sat.b))/(slum+.02);
  float rock=smoothstep(.17,.29,slope+(n2.g-.5)*.13+(n3.r-.5)*.09+smoothstep(3280.,3700.,el)*.07);
  float high=smoothstep(3020.,3380.,el);
  float scree=max(smoothstep(.05,.15,slope+(n2.a-.5)*.16)*high,smoothstep(.56,.72,n1.g)*smoothstep(.07,.17,slope));
  scree=max(scree,smoothstep(3320.,3560.,el+(n2.b-.5)*300.)*.9);
  scree*=1.-rock;
  float vegN=(n1.b-.5)*1.3+(n2.a-.5)*.9+(n3.g-.5)*.5;
  float veg=smoothstep(3460.,3180.,el)*(1.-smoothstep(.13,.27,slope))*smoothstep(-.28,.22,vegN+green*2.2+smoothstep(3300.,2850.,el)*.18+.08);
  float grass=veg*(1.-rock)*(1.-scree*.75);
  float lush=smoothstep(3380.,2900.,el);
  vec3 meadow=mix(vec3(.105,.108,.036),vec3(.048,.088,.019),clamp((n1.a-.3)*1.8+green*1.6,0.,1.)*lush);
  meadow=mix(meadow,vec3(.17,.135,.055),smoothstep(.55,.75,n2.b)*.65);
  vec3 cGrass=mix(meadow,sat*vec3(.78,.98,.68),.32)*(.82+n3.b*.36);
  vec3 cDirt=mix(sat,vec3(.17,.12,.072),.3)*(.85+n2.r*.3);
  cDirt=mix(cDirt,cDirt*vec3(1.16,.9,.76),smoothstep(2950.,2620.,el)*smoothstep(.45,.65,n1.g));
  scree*=1.-grass;
  float dirt=max(0.,1.-rock-scree-grass);
  float verge=smoothstep(3.6,.5,gap+(n3.a-.5)*2.6+(n2.g-.5)*1.5);
  grass*=1.-verge; scree*=1.-verge; rock*=1.-verge*smoothstep(.3,.12,slope);
  float vergeW=verge*(1.-rock); dirt*=1.-verge;
  vec3 cScree=mix(vec3(.165,.148,.128),sat,.42);
  vec3 cVerge=mix(vec3(.155,.13,.1),sat,.18)*(.86+n3.r*.28);
  vec3 cRock=mix(vec3(.155,.142,.126),sat*.9,.42);
  g.grass=grass; g.rock=rock; g.scree=scree; g.green=green; g.lush=lush; g.el=el; g.verge=verge; g.cVerge=cVerge; g.n2=n2; g.n3=n3;
  g.col=(cGrass*grass+cDirt*dirt+cScree*scree+cVerge*vergeW+cRock*rock)/max(grass+dirt+scree+vergeW+rock,1e-3);
  return g;
}
/** terrain's snow cover formula */
float groundSnow(Gnd g, float ny, float snow){
  if(snow<=.001) return 0.;
  float th=ny*.78+g.n2.g*.24+g.n3.b*.16-.13+smoothstep(2700.,3500.,g.el)*.12-g.grass*.04;
  float w=smoothstep(1.02-snow*.98,1.2-snow*.88,th)*smoothstep(.40,.70,ny+(g.n3.b-.5)*.24);
  return max(w,smoothstep(.62,.9,g.n3.a+.15)*smoothstep(.25,.75,snow)*smoothstep(.3,.6,ny)*.7);
}
`;
