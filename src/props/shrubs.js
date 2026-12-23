// Creeping juniper, wild rose and pea-shrub on the open slopes, and birches with pale trunks among the lower spruce.
// Leaf clusters are painted in code; every plant is a loose dome of them, lit as one rounded body.
import * as THREE from 'three';
import { WORLD_HALF, cellRng } from './util.js';
import { TREELINE } from './trees.js';
import { rng, lerp, clamp, smoothstep, vnoise } from '../core/noise.js';
import { U } from '../core/env.js';
import { weatherize } from '../core/weatherMat.js';
import { patch, rep } from './shaders.js';
import { mipChain } from './cards.js';
import { Stream } from './stream.js';

const C = 256;
/** 2×2 cells: juniper sprays, small leaves, leaves with blossom, birch leaves */
function leafAtlas() {
  const S = C * 2, R = rng(913), d = new Uint8ClampedArray(S * S * 4);
  const px = (ox, oy, x, y, a, c, k) => { x = Math.round(x); y = Math.round(y); if (x < 2 || y < 2 || x >= C - 2 || y >= C - 2 || a <= 0) return; const p = ((oy + y) * S + ox + x) * 4; if (a > 0.4) { d[p] = c[0] * k; d[p + 1] = c[1] * k; d[p + 2] = c[2] * k; } d[p + 3] = Math.max(d[p + 3], 255 * Math.min(1, a)); };
  const leaf = (ox, oy, x, y, an, L, w, c, k) => { const ca = Math.cos(an), sa = Math.sin(an); for (let j = -w - 1; j <= w + 1; j++) for (let i = -1; i <= L + 1; i++) { const t = clamp(i / L, 0, 1), half = w * Math.sin(Math.PI * Math.pow(t, 0.75)); px(ox, oy, x + i * ca - j * sa, y + i * sa + j * ca, half + 0.5 - Math.abs(j), c, k * (Math.abs(j) < 0.6 ? 1.16 : 0.92 + 0.12 * Math.sign(j))); } };
  for (let v = 0; v < 4; v++) {
    const ox = (v & 1) * C, oy = (v >> 1) * C, tw = [];
    for (let b = 0; b < 15; b++) { const a = -Math.PI / 2 + (R() - 0.5) * 2.9, L = C * (0.24 + 0.24 * R()); tw.push([C / 2 + (R() - 0.5) * C * 0.34, C * (0.62 + 0.2 * R()), a, L, 0.5 + 0.5 * b / 15]); }
    for (const [x0, y0, a0, L, dep] of tw) {
      let a = a0; const cu = (R() - 0.5) * 0.9;
      for (let i = 0; i < L; i++) { a = a0 + cu * i / L; const x = x0 + Math.cos(a) * i, y = y0 + Math.sin(a) * i * 0.92; px(ox, oy, x, y, 0.9, [70, 52, 38], dep); px(ox, oy, x + 1, y, 0.7, [70, 52, 38], dep * 0.8);
        if (v === 0) { if (i % 2 === 0) for (const s of [-1, 1]) leaf(ox, oy, x, y, a + s * (0.45 + 0.5 * R()), 9 + 9 * R(), 1.5, [58 + 26 * R(), 86 + 30 * R(), 48 + 12 * R()], dep * (0.62 + 0.5 * i / L)); }
        else if (i % (v === 3 ? 9 : 6) === 0) for (const s of [-1, 1]) leaf(ox, oy, x, y, a + s * (0.7 + 0.5 * R()), (v === 3 ? 19 : 13) + 6 * R(), (v === 3 ? 6.5 : 4.2) + R(), v === 3 ? [104 + 34 * R(), 138 + 22 * R(), 50] : [82 + 34 * R(), 116 + 24 * R(), 46], dep * (0.66 + 0.45 * i / L)); }
      if (v === 2) for (let q = 0; q < 2; q++) { const t = 0.55 + 0.5 * R(), x = x0 + Math.cos(a) * L * t, y = y0 + Math.sin(a) * L * t * 0.92; for (let p = 0; p < 5; p++) leaf(ox, oy, x, y, p * 1.257 + a, 11, 4.6, [250, 236, 238], 0.86 + 0.14 * R()); for (let p = 0; p < 8; p++) px(ox, oy, x + (R() - 0.5) * 5, y + (R() - 0.5) * 5, 1, [226, 170, 40], 1); }
    }
  }
  const data = new Uint8Array(d.buffer), t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.mipmaps = mipChain(data, S, S); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** blobs: [x,y,z, rx,ry, cards]; cell = picture used; trunk: [height, radius] */
function plant(seed, blobs, cell, size, trunk) {
  const R = rng(seed), P = [], N = [], T = [], K = [], I = [];
  if (trunk) { // pale stem with a slight sweep, forked near the crown
    const [h, r] = trunk, stem = (x0, z0, y0, x1, z1, y1, r0, r1) => { const n = 6, b = P.length / 3; for (let j = 0; j <= 4; j++) for (let i = 0; i < n; i++) { const t = j / 4, a = i / n * 6.283, rr = lerp(r0, r1, t), cx = lerp(x0, x1, t) + Math.sin(t * 3) * 0.018, cz = lerp(z0, z1, t); P.push(cx + Math.cos(a) * rr, lerp(y0, y1, t), cz + Math.sin(a) * rr); N.push(Math.cos(a), 0.1, Math.sin(a)); T.push(-1, i / n * 2 + t * 9); K.push(1, 1, 1); } for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) { const a = b + j * n + i, c = b + j * n + (i + 1) % n; I.push(a, a + n, c, c, a + n, c + n); } };
    stem(0, 0, -0.04, 0.02, 0.01, h, r, r * 0.45); for (let k = 0; k < 5; k++) { const a = k * 2.4 + 0.5, y = h * (0.45 + 0.1 * k), l = 0.13 + 0.05 * R(); stem(0.01, 0, y, Math.cos(a) * l, Math.sin(a) * l, y + 0.16 + 0.08 * R(), r * 0.4, r * 0.12); }
  }
  for (const [bx, by, bz, rx, ry, n] of blobs) for (let k = 0; k < n; k++) {
    const u = (k + 0.5) / n, az = k * 2.39996 + R(), sy = lerp(-0.25, 1, u), cr = Math.sqrt(Math.max(0, 1 - sy * sy)), dx = Math.cos(az) * cr, dz = Math.sin(az) * cr, q = 0.62 + 0.38 * Math.sqrt(R());
    const cx = bx + dx * rx * q, cy = by + Math.max(-0.05, sy) * ry * q, cz = bz + dz * rx * q, s = size * (0.72 + 0.56 * R());
    // card: faces roughly outward, twigs point up and out
    const yaw = az + (R() - 0.5) * 1.6, tx = -Math.sin(yaw), tz = Math.cos(yaw), le = 0.25 + 0.75 * (1 - Math.abs(sy)) * R(), ux = Math.cos(yaw) * le * 0.75, uz = Math.sin(yaw) * le * 0.75, uy = Math.sqrt(Math.max(0.12, 1 - le * le)), b = P.length / 3, ao = lerp(0.34, 1.12, Math.pow(q, 1.6)) * lerp(0.6, 1.08, clamp((cy - by) / ry * 0.6 + 0.5, 0, 1)), u0 = (cell & 1) * 0.5 + 0.004, v0 = (cell >> 1) * 0.5 + 0.004, fl = R() < 0.5;
    for (const [i, j] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { P.push(cx + tx * i * s * 0.5 + ux * (j - 0.45) * s, cy + uy * (j - 0.45) * s * 0.92, cz + tz * i * s * 0.5 + uz * (j - 0.45) * s); const nx = dx * 0.85 + ux * j * 0.3, ny = 0.55 + sy * 0.7, nz = dz * 0.85 + uz * j * 0.3, l = Math.hypot(nx, ny, nz); N.push(nx / l, ny / l, nz / l); T.push(u0 + ((i > 0) !== fl ? 0.492 : 0), v0 + (1 - j) * 0.492); const e = ao * (0.72 + 0.34 * j); K.push(e, e, e); }
    I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  }
  const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', f(P, 3)); g.setAttribute('normal', f(N, 3)); g.setAttribute('uv', f(T, 2)); g.setAttribute('color', f(K, 3)); g.setIndex(I); return g;
}
const mat_ = (n, s) => Array.from({ length: 5 }, (_, i) => { const R = rng(s + i), a = i * 1.257 + R(), r = i ? 0.34 + 0.12 * R() : 0; return [Math.cos(a) * r, 0.05, Math.sin(a) * r, 0.30 + 0.1 * R(), 0.26 + 0.12 * R(), i ? n : Math.round(n * 1.5)]; });
const crown = (n, s) => { const R = rng(s), o = []; for (let i = 0; i < 9; i++) { const t = i / 8, a = i * 2.4, r = 0.17 * Math.sin(Math.PI * (0.18 + 0.72 * t)); o.push([Math.cos(a) * r, 0.36 + 0.5 * t, Math.sin(a) * r, 0.15 * (1 - 0.35 * t) + 0.03 * R(), 0.15, n]); } return o; };

export class Shrubs {
  constructor(ctx, road, ground, Q) {
    this.group = new THREE.Group(); this.group.name = 'shrubs'; this.ctx = ctx; this.count = 0;
    const W = ctx.world, H = ctx.mods?.terrain?.heights, T = W.track, M = 96, S = 7.5, half = WORLD_HALF - 80, cells = new Set(), list = [], far = 330 * Q.dist;
    for (let i = 0; i < T.n; i += 12) for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) if (a * a + b * b < 30) cells.add((Math.floor(T.x[i] / M) + a) + ',' + (Math.floor(T.z[i] / M) + b));
    for (const key of cells) {
      const [ci, cj] = key.split(',').map(Number), mx = ci * M, mz = cj * M; if (Math.abs(mx) > half || Math.abs(mz) > half || W.heightAt(mx + M / 2, mz + M / 2) > TREELINE + 420) continue;
      for (let z = mz; z < mz + M; z += S) for (let x = mx; x < mx + M; x += S) {
        const R = cellRng(Math.round(x * 2), Math.round(z * 2), 331), px = x + R() * S, pz = z + R() * S, pat = vnoise(px / 58, pz / 58, 311) * 0.6 + vnoise(px / 19, pz / 19, 312) * 0.4, roll = R();
        if (roll > smoothstep(0.46, 0.70, pat) * 0.85 * Q.scatter + 0.018) continue;
        const y = W.heightAt(px, pz); if (y > TREELINE + 330) continue;
        const gx = (W.heightAt(px + 4, pz) - W.heightAt(px - 4, pz)) / 8, gz = (W.heightAt(px, pz + 4) - W.heightAt(px, pz - 4)) / 8, sl = Math.hypot(gx, gz); if (sl > 1.0) continue;
        const gap = road.clearance(px, pz, y, 26); if (gap < 2.4) continue;
        const low = smoothstep(TREELINE + 40, TREELINE - 160, y), kind = R(), wood = vnoise(px / 130, pz / 130, 313);
        let k, s, w, c;
        if (kind < 0.16 * low * smoothstep(0.42, 0.62, wood) * 2 && gap > 6 && sl < 0.75) { k = 3; s = 5 + 5 * R(); w = s * (0.85 + 0.3 * R()); c = [0.9 + 0.35 * R(), 0.95 + 0.15 * R(), 0.7 + 0.3 * R()]; }
        else if (kind < 0.62 - 0.3 * low) { k = 0; w = (1.5 + 2.6 * R() * R()) * (gap < 6 ? 0.6 : 1); s = w * (0.55 + 0.3 * R()); const v = 0.8 + 0.35 * R(); c = [v * 0.92, v, v * 0.95]; }
        else { k = R() < 0.55 ? 1 : 2; s = (1.0 + 1.1 * R()) * (gap < 6 ? 0.7 : 1); w = s * (0.95 + 0.4 * R()); const v = 0.82 + 0.35 * R(), dry = R() < 0.18 ? 1 : 0; c = [v * (1 + 0.5 * dry), v * (1 - 0.05 * dry), v * (1 - 0.3 * dry)]; }
        const p = gap < 24 ? ground.probe(px, pz) : null; if (p?.blocked) continue;
        const yy = p ? p.y : y + (H ? H.bank(px, pz, y, sl, 1) + H.crag(px, pz, 1.25) : 0);
        list.push({ x: px, z: pz, y: yy - (k === 3 ? 0.1 : s * 0.10 + sl * w * 0.16), yaw: R() * 6.283, s, w, k, color: new THREE.Color(c[0], c[1], c[2]), r: far, f: k === 3 ? 70 : 46 });
        if (k === 3 && gap < 22) W.colliders.circle(px, pz, 0.016 * s + 0.06, yy - 1, yy + s, { type: 'tree' });
      }
    }
    this.count = list.length; if (!list.length) return;
    const map = leafAtlas(), u = this.u = { uCamW: { value: new THREE.Vector3() }, uFar: { value: far } };
    const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.6 });
    weatherize(m, { snow: 0.92, wet: 0.5, snowUp: 0.42, mask: 'mix(.25,1.,smoothstep(.35,.6,wxN(vWxW.xz*6.+vWxW.y*4.)))' });
    const vs = (sh) => { Object.assign(sh.uniforms, u, { uWind: U.uWind, uTime: U.uTime });
      sh.vertexShader = rep(sh.vertexShader, '#include <common>', '#include <common>\nuniform vec2 uWind;uniform float uTime,uFar;uniform vec3 uCamW;');
      sh.vertexShader = rep(sh.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
        {vec3 o=instanceMatrix[3].xyz;float ws=length(uWind),ph=dot(o.xz,vec2(.23,.31)),g=smoothstep(uFar*.8,uFar*.98,length(uCamW-o));
        float hh=max(0.,position.y);transformed.xz+=uWind*hh*hh*.006*(1.+.7*sin(uTime*1.7+ph));transformed+=vec3(1.,.5,.8)*sin(uTime*vec3(4.1,5.3,3.7)+ph+position.xyz*23.)*.0022*min(ws,14.)*step(0.,uv.x);transformed*=1.-g;if(g>.98)transformed=vec3(0.,-1e4,0.);}`); };
    patch(m, 'shrub', (sh) => { vs(sh);
      sh.fragmentShader = rep(sh.fragmentShader, '#include <map_fragment>', `if(vMapUv.x<0.){float bk=wxN(vec2(vMapUv.y*2.3+vWxW.x*3.,vWxW.y*13.))*.62+wxN(vec2(vMapUv.y*6.+vWxW.z*7.,vWxW.y*41.))*.38;diffuseColor.rgb=mix(vec3(.075,.062,.05),vec3(.56,.53,.47)*(.8+.4*wxN(vWxW.xy*vec2(9.,3.))),smoothstep(.30,.42,bk));}else{vec4 tx=texture2D(map,vMapUv);diffuseColor.rgb*=tx.rgb*1.25;diffuseColor.a*=tx.a;}`);
      sh.fragmentShader = rep(sh.fragmentShader, '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
      // sun through the leaves
      sh.fragmentShader = rep(sh.fragmentShader, '#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectSpecular*=.12;reflectedLight.directSpecular*=.3;`); });
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42, side: THREE.DoubleSide }); patch(dm, 'shrubD', (sh) => { vs(sh); sh.fragmentShader = rep(sh.fragmentShader, '#include <map_fragment>', 'if(vMapUv.x>=0.)diffuseColor*=texture2D(map,vMapUv);'); });
    const near = [plant(3, mat_(17, 5), 0, 0.30), plant(5, [[0, 0.45, 0, 0.46, 0.48, 62], [0.18, 0.25, 0.1, 0.3, 0.3, 14]], 1, 0.34), plant(7, [[0, 0.42, 0, 0.48, 0.46, 62], [-0.2, 0.25, 0.12, 0.3, 0.3, 14]], 2, 0.34), plant(9, crown(15, 4), 3, 0.17, [0.8, 0.017])];
    const farG = [plant(13, mat_(5, 5), 0, 0.46), plant(15, [[0, 0.42, 0, 0.42, 0.46, 18]], 1, 0.56), plant(17, [[0, 0.40, 0, 0.44, 0.44, 18]], 2, 0.56), plant(19, crown(5, 4), 3, 0.27, [0.8, 0.017])];
    this.stream = new Stream(list, near, m, { max: 5200, step: 7, cell: 64, farGeos: farG });
    this.stream.meshes.forEach((x, i) => { x.name = 'shrub-' + i; x.castShadow = i < 4 || i === 7; x.receiveShadow = true; x.customDepthMaterial = dm; this.group.add(x); });
  }
  update() { if (!this.u) return; const c = this.ctx.camera.position; this.u.uCamW.value.copy(c); this.stream.update(c); }
}
