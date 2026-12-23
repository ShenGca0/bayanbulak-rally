// Schrenk spruce (雪岭云杉): needle boughs beside the road, then four real low-poly models that get coarser with distance.
// Nothing in the distance is a picture: every far tree is geometry with vertex colours.
import * as THREE from 'three';
import { U } from '../core/env.js';
import { rng, smoothstep, clamp, lerp } from '../core/noise.js';
import { weatherize } from '../core/weatherMat.js';
import { patch, rep } from './shaders.js';
import { cellRng, WORLD_HALF } from './util.js';
import { Stream } from './stream.js';
import { Culler } from './cull.js';
import { TU, woodMap } from '../terrain/glsl.js';

export const TREELINE = 370; // world y (2870 m)
const crownR = (h, wide = 1) => wide * 0.125 * Math.pow(clamp((1 - h) / 0.93, 0, 1), 0.72) * smoothstep(0.03, 0.13, h) + 0.006;

/** unit-height tree: trunk + drooping bough cards */
function nearGeometry(seed, wide) {
  const R = rng(seed), P = [], N = [], T = [], I = [];
  const vert = (x, y, z, nx, ny, nz, u, v) => { P.push(x, y, z); const l = Math.hypot(nx, ny, nz) || 1; N.push(nx / l, ny / l, nz / l); T.push(u, v); return P.length / 3 - 1; };
  // trunk samples the bark strip in the middle of the branch image
  const seg = 7, rows = [0, 0.03, 0.12, 0.4, 0.96];
  rows.forEach((h, j) => { const r = (j ? 0.0125 : 0.019) * (1 - h) + 0.0008; for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832; vert(Math.cos(a) * r, h, Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), 0.513 + 0.008 * Math.sin(a * 2), 0.12 + h * 0.3); } });
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const levels = 24;
  for (let i = 0; i < levels; i++) {
    const h = 0.06 + 0.915 * Math.pow(i / (levels - 1), 0.93), n = Math.round(lerp(8, 4, h)), a0 = R() * 6.283, L0 = crownR(h, wide) * 1.24;
    for (let k = 0; k < n; k++) {
      const az = a0 + k / n * 6.283 + (R() - 0.5) * 0.45, L = L0 * (0.78 + R() * 0.45) + 0.012, w = L * (0.44 + 0.1 * R()), ca = Math.cos(az), sa = Math.sin(az), droop = lerp(0.58, -0.4, Math.pow(h, 1.7)) + (R() - 0.5) * 0.16, roll = (R() - 0.5) * 0.7, base = P.length / 3;
      for (let j = 0; j <= 2; j++) {
        const t = j / 2, r = L * t, y = h + (R() - 0.5) * 0.002 - L * (droop * t - 0.26 * t * t * t);
        for (const s of [-1, 1]) { const x = ca * r - sa * s * w * 0.98, z = sa * r + ca * s * w * 0.98, yy = y - Math.abs(w) * 0.42 + s * roll * w * 0.5; vert(x, yy, z, x * 6 + ca * 0.25, 0.5 + t * 0.2, z * 6 + sa * 0.25, s < 0 ? 0.01 : 0.99, 0.02 + 0.97 * t); }
        vert(ca * r, y, sa * r, ca * 0.7, 0.65, sa * 0.7, 0.5, 0.02 + 0.97 * t);
      }
      for (let j = 0; j < 2; j++) { const a = base + j * 3; I.push(a, a + 2, a + 3, a + 3, a + 2, a + 5, a + 2, a + 1, a + 5, a + 5, a + 1, a + 4); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
  return g;
}

/** coarse Schrenk spruce, unit height: spiral-staggered heavily drooping shaggy boughs so no level reads as stacked flat discs */
function coarseGeometry(seed, wide, o) {
  const R = rng(seed), P = [], N = [], C = [], I = [];
  const put = (x, y, z, nx, ny, nz, c) => { P.push(x, y, z); const l = Math.hypot(nx, ny, nz) || 1; N.push(nx / l, ny / l, nz / l); C.push(...c); return P.length / 3 - 1; };
  // rich alpine conifer green: deeper core, warm olive-emerald sunlit tips
  const leaf = (k, w = 0) => [(0.020 + 0.011 * w) * k, (0.048 + 0.015 * w) * k, (0.019 - 0.003 * w) * k], bark = [0.068, 0.048, 0.034];
  if (o.trunk) { const a = []; for (const [h, r] of [[-0.02, 0.019], [0.22, 0.012], [0.92, 0.003]]) for (let i = 0; i < o.trunk; i++) { const t = i / o.trunk * 6.2832; a.push(put(Math.cos(t) * r, h, Math.sin(t) * r, Math.cos(t), 0, Math.sin(t), bark)); } for (let j = 0; j < 2; j++) for (let i = 0; i < o.trunk; i++) { const b = (i + 1) % o.trunk, r0 = j * o.trunk, r1 = r0 + o.trunk; I.push(a[r0 + i], a[r1 + i], a[r0 + b], a[r0 + b], a[r1 + i], a[r1 + b]); } }
  if (o.fold) {
    // spiral phyllotaxis (golden angle) breaks up horizontal disc layering completely
    const total = o.boughs;
    const GA = 2.3999632;
    let az0 = R() * 6.283;
    for (let i = 0; i < total; i++) {
      const u = (i + 0.35 + (R() - 0.5) * 0.65) / total;
      const h0 = 0.065 + 0.905 * Math.pow(clamp(u, 0, 1), 0.92);
      const az = az0 + i * GA + (R() - 0.5) * 0.42;
      const L = crownR(h0, wide) * o.r * (0.72 + R() * 0.58) + 0.010;
      const w = L * o.w * (0.82 + R() * 0.36);
      const ca = Math.cos(az), sa = Math.sin(az);
      // Schrenk spruce boughs hang steeply downward along the narrow spire, never flat plates
      const droop = lerp(0.92, 0.30, Math.pow(h0, 1.35)) + (R() - 0.5) * 0.24;
      const sh = 0.78 + R() * 0.44, vBias = 0.65 + 0.45 * h0;
      const yRoot = h0 + L * 0.28 + (R() - 0.5) * 0.018;
      const at = (r, s, dy, c, up) => put(
        ca * r - sa * s,
        yRoot - r * droop + (r * r / Math.max(L, 0.01)) * 0.14 + dy,
        sa * r + ca * s,
        ca * 0.85 - sa * (s / Math.max(w, 0.01)) * 0.55, up, sa * 0.85 + ca * (s / Math.max(w, 0.01)) * 0.55,
        leaf(c * sh * vBias, c > 0.95 ? 1 : 0)
      );
      if (o.simple) {
        // 4-triangle drooping bough fin (for LOD1, zero disc bands!)
        const a = at(0, 0, 0.012, 0.24, 0.35), m = at(L * 0.55, 0, 0.008, 0.85, 0.55);
        const l = at(L * 0.52, w, -w * 0.85, 0.55, 0.20), r = at(L * 0.52, -w, -w * 0.85, 0.55, 0.20);
        const e = at(L, 0, -L * 0.12, 1.24, 0.35);
        I.push(a, l, m, a, m, r, m, l, e, m, e, r);
      } else {
        // 6-triangle folded shaggy bough with hanging side skirts (for LOD0)
        const a = at(0, 0, 0.014, 0.24, 0.38), m = at(L * 0.50, 0, 0.006, 0.90, 0.62);
        const l = at(L * 0.44, w, -w * 0.82, 0.54, 0.22), r = at(L * 0.44, -w, -w * 0.82, 0.54, 0.22);
        const l2 = at(L * 0.78, w * 0.65, -w * 0.72, 0.92, 0.30), r2 = at(L * 0.78, -w * 0.65, -w * 0.72, 0.92, 0.30);
        const e = at(L, 0, -L * 0.10, 1.28, 0.42);
        I.push(a, l, m, a, m, r, l, l2, m, r, m, r2, m, l2, e, m, e, r2);
      }
    }
    // vertical crown spire tip
    const ty0 = 0.88, ty1 = 1.02, tr = 0.022 * wide;
    const tip = put(0, ty1, 0, 0, 1, 0, leaf(1.15, 1));
    const ring = [];
    for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283; ring.push(put(Math.cos(a) * tr, ty0, Math.sin(a) * tr, Math.cos(a), 0.35, Math.sin(a), leaf(0.65))); }
    for (let k = 0; k < 5; k++) I.push(tip, ring[(k + 1) % 5], ring[k]);
  } else {
    // distant LOD2/LOD3: jagged overlapping conical spire tiers with deep vertical irregularity (no flat horizontal discs)
    for (let t = 0; t < o.tiers; t++) {
      const u = t / o.tiers, h0 = 0.05 + 0.84 * Math.pow(u, 0.9), h1 = 0.05 + 0.94 * Math.pow((t + 1) / o.tiers, 0.86);
      const n = Math.max(4, Math.round(o.boughs * (1 - 0.35 * u))), a0 = R() * 6.283, L0 = crownR(h0 + 0.02, wide) * o.r;
      const top = Math.min(1.01, h1 + (h1 - h0) * o.lap + 0.08);
      const c = put(0, top, 0, 0, 0.9, 0, leaf(0.48 + 0.32 * u));
      const ring = [];
      for (let k = 0; k < n * 2; k++) {
        const az = a0 + (k + (R() - 0.5) * 0.45) / (n * 2) * 6.283, tip = k % 2 === 0;
        const L = L0 * (tip ? 0.85 + R() * 0.38 : 0.42 + R() * 0.14);
        const ca = Math.cos(az), sa = Math.sin(az);
        const yOff = tip ? -L * (0.72 + R() * 0.35) - (R() * 0.04) : L * 0.25 + (R() - 0.5) * 0.03;
        ring.push(put(ca * L, h0 + yOff, sa * L, ca * 0.9, 0.28, sa * 0.9, leaf((tip ? 1.12 : 0.36) * (0.72 + 0.35 * u), tip ? 1 : 0)));
      }
      for (let k = 0; k < ring.length; k++) I.push(c, ring[(k + 1) % ring.length], ring[k]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  return g;
}
const COARSE = [
  { boughs: 48, fold: true, simple: true, w: 0.58, r: 1.26, trunk: 4 },       // ~215 triangles, spiral shaggy drooping boughs
  { boughs: 18, fold: true, simple: true, w: 0.68, r: 1.24, trunk: 0 },       // ~77 triangles, spiral drooping fins (zero disc layers!)
  { tiers: 3, boughs: 4, r: 1.18, lap: 1.25 },                                // ~24 triangles, tall overlapping spires
  { tiers: 2, boughs: 3, r: 1.05, lap: 0.95 }                                 // ~12 triangles: beyond 850 m
];

export class Trees {
  constructor(ctx, road, sat, ground, Q) {
    this.ctx = ctx; this.group = new THREE.Group(); this.group.name = 'trees';
    const crag = ctx.mods?.terrain?.heights, W = ctx.world, near = this.near = (ctx.quality === 'low' ? 125 : ctx.quality === 'medium' ? 160 : 215) * Q.dist, list = [], S = 10.5, half = WORLD_HALF - 60;
    // ---- placement: shaded slopes and gullies under the tree line, in stands with ragged edges
    const nz = (x, z, f, s) => { const X = x / f, Z = z / f, i = Math.floor(X), j = Math.floor(Z), u = X - i, v = Z - j, h = (a, b) => cellRng(a, b, s)(), su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v); return (h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv; };
    const macro = 130, keep = 1;
    for (let mz = -half; mz < half; mz += macro) for (let mx = -half; mx < half; mx += macro) {
      if (W.heightAt(mx + macro / 2, mz + macro / 2) > TREELINE + 90) continue;
      const stand0 = nz(mx, mz, 520, 71) * 0.6 + nz(mx, mz, 210, 72) * 0.4;
      if (stand0 < 0.3) continue;
      for (let z = mz; z < mz + macro; z += S) for (let x = mx; x < mx + macro; x += S) {
        const R = cellRng(Math.round(x), Math.round(z), 77), px = x + R() * S, pz = z + R() * S, y = W.heightAt(px, pz);
        if (y > TREELINE) continue;
        const gx = (W.heightAt(px + 6, pz) - W.heightAt(px - 6, pz)) / 12, gz = (W.heightAt(px, pz + 6) - W.heightAt(px, pz - 6)) / 12, sl = Math.hypot(gx, gz);
        if (sl > 1.05) continue;
        const north = (gz * 0.9 + gx * 0.35) / (sl + 0.12); // ground rising to the south = facing north
        const alt = smoothstep(TREELINE, TREELINE - 170, y), stand = nz(px, pz, 520, 71) * 0.55 + nz(px, pz, 170, 73) * 0.45;
        const d = smoothstep(0.40, 0.56, stand + north * 0.24 - (sl < 0.12 ? 0.16 : 0)) * (0.25 + 0.75 * alt);
        if (R() > d * 0.8 * Q.trees * keep) continue;
        const gap = road.clearance(px, pz, y, 26);
        if (gap < 4.5) continue;
        const H = lerp(6, 19, Math.pow(R(), 0.8)) * (0.55 + 0.45 * alt) * (gap < 10 ? 0.7 : 1) * lerp(0.5, 1, smoothstep(0.02, 0.45, d)); // young trees where a stand thins out
        list.push({ x: px, z: pz, y: (gap < 24 ? ground.y(px, pz) : y + (crag ? crag.bank(px, pz, y, sl, 1) + crag.crag(px, pz, 1.25) : 0)) - 0.12 - sl * 0.12, H, yaw: R() * 6.2832, v: R() < 0.55 ? 0 : 1, tint: 0.78 + R() * 0.4, w: 1.0 + R() * 0.38, gap });
      }
    }
    this.count = list.length;
    for (const t of list) if (t.gap < 22) W.colliders.circle(t.x, t.z, 0.012 * t.H + 0.07, t.y - 1, t.y + t.H, { type: 'tree' });
    if (!list.length) return;
    this._floor(list, ctx.quality === 'low' ? 1024 : ctx.quality === 'medium' ? 2048 : 4096);
    this.cull = new Culler(ctx);
    this._coarse(list, near, Q);
    this._near(list, near);
  }
  /** paints the woods from above for the terrain material: crowns one by one, and how closed the stand is around them */
  _floor(list, N) {
    const data = new Uint8Array(N * N * 2), k = N / 10240, add = (i, v) => { data[i] = Math.min(255, data[i] + v); };
    const M = N >> 2, wide = new Float32Array(M * M), kw = M / 10240;
    for (const t of list) {
      const x = (t.x + 5120) * k - 0.5, z = (t.z + 5120) * k - 0.5, r = Math.max(0.75, t.H * 0.15 * k), a = Math.min(1, (t.H * 0.15 * k / r) ** 2) * 255; // crown at true size, never finer than the map
      for (let j = Math.floor(z - r - 0.5); j <= z + r + 0.5; j++) for (let i = Math.floor(x - r - 0.5); i <= x + r + 0.5; i++) { if (i < 0 || j < 0 || i >= N || j >= N) continue; const q = clamp(r + 0.5 - Math.hypot(i - x, j - z), 0, 1); if (q > 0) add((j * N + i) * 2 + 1, a * q); }
      const X = (t.x + 5120) * kw - 0.5, Z = (t.z + 5120) * kw - 0.5, i0 = Math.floor(X), j0 = Math.floor(Z), u = X - i0, v = Z - j0, w = 0.35 + t.H / 24;
      for (const [i, j, q] of [[i0, j0, (1 - u) * (1 - v)], [i0 + 1, j0, u * (1 - v)], [i0, j0 + 1, (1 - u) * v], [i0 + 1, j0 + 1, u * v]]) if (i >= 0 && j >= 0 && i < M && j < M) wide[j * M + i] += q * w;
    }
    const blur = (s) => { const o = new Float32Array(M * M); for (let j = 1; j < M - 1; j++) for (let i = 1; i < M - 1; i++) { const p = j * M + i; o[p] = (s[p] * 4 + (s[p - 1] + s[p + 1] + s[p - M] + s[p + M]) * 2 + s[p - M - 1] + s[p - M + 1] + s[p + M - 1] + s[p + M + 1]) / 16; } return o; };
    const den = blur(blur(wide)), full = 255 * 100 * kw * kw / 0.55; // a tree on every 180 m2 closes the stand
    for (let j = 0; j < N; j++) { const Z = clamp((j + 0.5) / 4 - 0.5, 0, M - 1.001), j0 = Z | 0, v = Z - j0; for (let i = 0; i < N; i++) { const X = clamp((i + 0.5) / 4 - 0.5, 0, M - 1.001), i0 = X | 0, p = j0 * M + i0, a = den[p], b = den[p + 1], c = den[p + M], e = den[p + M + 1]; if (a + b + c + e === 0) continue; const u = X - i0; data[(j * N + i) * 2] = Math.min(255, full * ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + e * u) * v)); } }
    TU.uWood.value = woodMap(N, data);
  }
  _coarse(list, near, Q) {
    const D = Q.dist, r1 = 430 * D, r2 = 1150 * D, r3 = 2600 * D, u = this.u = { uNear: { value: new THREE.Vector2(near * 0.82, near) }, uCamW: { value: new THREE.Vector3() } };
    this.rings = [r1, r2, r3]; const cast = this.ctx.quality !== 'low';
    // lo/hi: distances over which this level fades in and out, dithered against its neighbours
    const mk = (key, lo, hi) => {
      const m = weatherize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.5 }), { snow: 0.86, wet: 0.5, snowUp: 0.46, mask: 'mix(.12,1.,smoothstep(.25,.7,wxN(vWxW.xz*1.7+vWxW.y*1.3)*.6+wxN(vWxW.zx*5.+vWxW.y*4.)*.4))' }), R = { uLo: { value: new THREE.Vector2(...lo) }, uHi: { value: new THREE.Vector2(...hi) } };
      const vs = (sh, tone = '') => { Object.assign(sh.uniforms, R, { uCamW: u.uCamW, uWind: U.uWind, uTime: U.uTime });
        sh.vertexShader = rep(sh.vertexShader, '#include <common>', '#include <common>\nuniform vec2 uLo,uHi,uWind;uniform vec3 uCamW;uniform float uTime;');
        sh.vertexShader = rep(sh.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
          {vec3 o=instanceMatrix[3].xyz;float dl=length(uCamW-o);float gi=clamp((dl-uLo.x)/(uLo.y-uLo.x)*2.,0.,1.),go=clamp((dl-uHi.x)/(uHi.y-uHi.x)*2.-1.,0.,1.);gi*=gi*(3.-2.*gi);go=1.-go*go*(3.-2.*go);transformed.xz*=min(gi,go);if(min(gi,go)<=.02)transformed=vec3(0.,-1e4,0.); // the new model grows inside the old one, then the old one draws in: no holes, no screen pattern
          // with distance the needles take on the olive of the slope, and the skirt of the tree sinks into the litter it stands in
          ${tone}
          transformed.xz+=uWind*(position.y*position.y*.0011*(1.+.6*sin(uTime*1.3+dot(o.xz,vec2(.13,.19)))));}`); };
      patch(m, 'spruceCoarse' + key, (sh) => { vs(sh, 'float fk=smoothstep(180.,900.,dl),ft=1.-smoothstep(0.,.30,position.y);vColor.rgb*=mix(vec3(1.),vec3(1.62,1.24,.80),fk);vColor.rgb=mix(vColor.rgb,vec3(.046,.050,.024),ft*(.35+.45*fk));');
        sh.fragmentShader = rep(sh.fragmentShader, '#include <color_fragment>', '#include <color_fragment>\nif(!gl_FrontFacing)diffuseColor.rgb*=.48;');
        sh.fragmentShader = rep(sh.fragmentShader, '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
        // suppress dielectric white Fresnel sheen on dark pine needles so shaded spruce stays deep green instead of turning grey-white
        sh.fragmentShader = rep(sh.fragmentShader, '#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=.08;reflectedLight.directSpecular*=.22;'); });
      const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); patch(d, 'spruceCoarseD' + key, (sh) => vs(sh));
      return [m, d];
    };
    const geo = (l) => [coarseGeometry(31 + l, 1, COARSE[l]), coarseGeometry(57 + l, 0.8, COARSE[l])], item = (t, r) => ({ x: t.x, y: t.y, z: t.z, yaw: t.yaw, s: t.H, w: t.w * t.H, k: t.v, tint: t.tint, r });
    // the two nearer models follow the camera
    this.streams = [[0, [near * 0.82, near], [r1 * 0.86, r1], near * 0.8, 5200], [1, [r1 * 0.86, r1], [r2 * 0.9, r2], r1 * 0.85, 16000]].map(([l, lo, hi, rMin, max]) => {
      const [m, d] = mk(l, lo, hi), st = new Stream(list.map((t) => item(t, hi[1])), geo(l), m, { max, step: 8 + l * 34, cell: 48 + l * 48, rMin, cull: true });
      for (const x of st.meshes) { x.name = 'spruce-' + l; x.castShadow = cast && l === 0; x.receiveShadow = true; x.customDepthMaterial = d; this.group.add(x); } this.cull.add(st, this.group, cast && l === 0); return st;
    });
    // the farther two are fixed in map tiles, culled and switched as a tile
    const [mf, df] = mk('far', [r2 * 0.9, r2], [1e6, 2e6]), G2 = geo(2), G3 = geo(3), T = 640, tiles = new Map(), M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const t of list) { const k = Math.floor(t.x / T) + ',' + Math.floor(t.z / T); let a = tiles.get(k); if (!a) tiles.set(k, a = []); a.push(t); }
    this.tiles = [];
    for (const a of tiles.values()) {
      const m = new THREE.InstancedMesh(G2[this.tiles.length & 1], mf, a.length); a.forEach((t, i) => { m.setMatrixAt(i, M.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(Y, t.yaw), sc.set(t.w * t.H, t.H, t.w * t.H))); m.setColorAt(i, c.setScalar(t.tint)); });
      m.computeBoundingSphere(); m.name = 'spruce-far'; m.castShadow = false; m.receiveShadow = true; m.customDepthMaterial = df; m.userData.g = [G2[this.tiles.length & 1], G3[this.tiles.length & 1]]; m.matrixAutoUpdate = false; this.group.add(m); this.tiles.push(m);
    }
    this.castFar = false;
  }
  _near(list, near) {
    const map = this.ctx.assets.tex('spruce_branch', { srgb: true, repeat: false, aniso: 8 }), u = this.u;
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.85, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, envMapIntensity: 0.55 });
    weatherize(m, { snow: 0.9, wet: 0.5, snowUp: 0.5, // snow lies in clumps on the outer half of a bough; its underside and the core of the tree stay dark
      mask: '(gl_FrontFacing?1.:.16)*mix(.06,1.,smoothstep(.18,.72,vMapUv.y))*smoothstep(.22,.62,wxN(vWxW.xz*7.+vWxW.y*5.)*.65+wxN(vWxW.zx*23.+vWxW.y*17.)*.35)' });
    const sway = (sh) => {
      sh.uniforms.uWind = U.uWind; sh.uniforms.uTime = U.uTime;
      sh.vertexShader = rep(sh.vertexShader, '#include <common>', '#include <common>\nuniform vec2 uWind;uniform float uTime;uniform vec2 uNear;uniform vec3 uCamW;');
      sh.vertexShader = rep(sh.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
        {vec3 o=instanceMatrix[3].xyz;float ws=length(uWind),ph=dot(o.xz,vec2(.13,.19)),r=length(position.xz);
        transformed.xz+=uWind*(position.y*position.y*.0011*(1.+.6*sin(uTime*1.3+ph)));
        transformed.y+=r*.05*min(ws,14.)*.07*sin(uTime*3.1+ph+position.x*31.+position.y*17.);float go=clamp((length(uCamW-o)-uNear.x)/(uNear.y-uNear.x)*2.-1.,0.,1.);transformed.xz*=1.-go*go*(3.-2.*go);if(go>=.98)transformed=vec3(0.,-1e4,0.);}`);
      Object.assign(sh.uniforms, { uNear: u.uNear, uCamW: u.uCamW });
    };
    patch(m, 'spruceNear', (sh) => {
      sway(sh);
      sh.fragmentShader = rep(sh.fragmentShader, '#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=1.6;');
      sh.fragmentShader = rep(sh.fragmentShader, '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
      sh.fragmentShader = rep(sh.fragmentShader, '#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=.10;reflectedLight.directSpecular*=.26;');
    });
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.4, side: THREE.DoubleSide });
    patch(dm, 'spruceNearD', sway);
    this.stream = new Stream(list.map((t) => ({ x: t.x, y: t.y, z: t.z, yaw: t.yaw, s: t.H, w: t.w * t.H, k: t.v, tint: t.tint, r: near + 6 })), [nearGeometry(11, 1), nearGeometry(23, 0.8)], m, { max: 620, step: 5, cell: 40, cull: true });
    for (const x of this.stream.meshes) { x.name = 'spruce-near'; x.receiveShadow = true; x.customDepthMaterial = dm; this.group.add(x); }
    this.cull.add(this.stream, this.group, true);
  }
  update() {
    if (!this.u) return;
    const c = this.ctx.camera.position; this.u.uCamW.value.copy(c); this.stream.update(c); for (const st of this.streams) st.update(c);
    for (const m of this.tiles) { const b = m.boundingSphere, d = Math.hypot(b.center.x - c.x, b.center.z - c.z) - b.radius; m.geometry = m.userData.g[d > this.rings[2] ? 1 : 0]; }
  }
}
