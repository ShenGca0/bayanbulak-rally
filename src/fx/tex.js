// Procedural textures: a fallback volumetric puff flip-book (when render has not delivered smoke_flip) and the lamp cookie.
import * as THREE from 'three';
import {fbm, vnoise, rng, smoothstep, clamp} from '../core/noise.js';

/** 4x4 flip-book, 128 px cells. RGB = puff lit from above (self shadowed), A = density. Soft, feathered outline. */
export function makePuffFlipbook() {
  const C = 4, S = 128, W = C * S;
  const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const g = cv.getContext('2d'), img = g.createImageData(W, W), px = img.data;
  const R = rng(9127);
  const blobs = [];
  for (let i = 0; i < 16; i++) {
    const a = R() * Math.PI * 2, r = Math.sqrt(R()) * .46;
    blobs.push({x: Math.cos(a) * r, y: Math.sin(a) * r * .9, r: .2 + R() * .24, vx: (R() - .5) * .22, vy: (R() - .35) * .2});
  }
  const dens = new Float32Array(S * S);
  for (let f = 0; f < C * C; f++) {
    const t = f / (C * C - 1);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + .5) / S * 2 - 1, v = 1 - (y + .5) / S * 2;
      // warp the lookup so the outline breaks up into billows
      const wx = fbm(u * 2.4 + 11, v * 2.4 + t * 1.7, 4, 5) - .5, wy = fbm(u * 2.4 - 7, v * 2.4 - t * 1.3, 4, 8) - .5;
      const uu = u + wx * .5, vv = v + wy * .5;
      let m = 0;
      for (const b of blobs) {
        const bx = b.x * (.85 + .3 * t) + b.vx * t, by = b.y * (.85 + .3 * t) + b.vy * t, br = b.r * (.95 + .3 * t);
        const q = ((uu - bx) ** 2 + (vv - by) ** 2) / (br * br);
        if (q < 2.6) m += Math.exp(-q * 2.1) * .55;
      }
      const detail = fbm(uu * 5.5 + t * 2.1, vv * 5.5 - t * 1.4, 4, 31);
      let d = (1 - Math.exp(-m * m * 1.6)) * clamp(.15 + 1.7 * detail * detail + detail * .35, 0, 1.25);
      d *= 1 - smoothstep(.5, .99, Math.hypot(u, v));
      dens[y * S + x] = clamp(d, 0, 1);
    }
    const ox = (f % C) * S, oy = Math.floor(f / C) * S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = dens[y * S + x];
      let shadow = 0;
      for (let k = 1; k <= 7; k++) { const yy = y - k * 5; if (yy >= 0) shadow += dens[yy * S + x]; }
      const l = dens[y * S + Math.max(0, x - 5)], r = dens[y * S + Math.min(S - 1, x + 5)];
      const lit = clamp(Math.exp(-shadow * .3) * .55 + .45 + (l - r) * .22 + (vnoise(x * .17 + f, y * .17, 3) - .5) * .12, 0, 1);
      const p = ((oy + y) * W + ox + x) * 4;
      px[p] = px[p + 1] = px[p + 2] = Math.round(lit * 255);
      px[p + 3] = Math.round(d * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = false; t.anisotropy = 2;
  return {map: t, cols: C, rows: C};
}

const DEG = 180 / Math.PI;

/**
 * Lamp cookie in the projection space of a SpotLight with the given half angle.
 * pitch = how far below horizontal the lamp axis points (rad), so the pattern can put a level cut-off
 * and an even road illumination where they belong.
 *   low  : dipped-beam shape, flat cut-off just under horizontal, hot spot reaching 25-60 m, wide soft spill
 *   !low : long-range pod, narrow oval, foreground suppressed
 */
export function makeCookie({halfAngle, pitch, low}) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), img = g.createImageData(S, S), px = img.data;
  const T = Math.tan(halfAngle);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + .5) / S * 2 - 1, v = 1 - (y + .5) / S * 2; // v up
    const r = Math.hypot(u, v);
    const az = Math.atan(u * T) * DEG;                       // degrees left / right of the axis
    const el = (Math.atan(v * T) - pitch) * DEG;             // degrees above horizontal
    const down = Math.max(-el, 0);
    const grain = fbm(x / 15, y / 15, 3, 61) - .5;
    let i;
    if (low) {
      const kink = smoothstep(1, 6, az) * .5;                // cut-off rises a little towards the kerb (right) side
      const above = smoothstep(-.75, .55, el - kink);
      const road = Math.min(1, (1.3 / Math.max(down, 1e-3)) ** 1.25); // falls off towards the bumper
      const hot = Math.exp(-((az / 9.5) ** 2)), wide = Math.exp(-((az / 22) ** 2)), far = Math.exp(-((az / 34) ** 2));
      i = (hot * .68 + wide * .27 + far * .06) * road + far * .012;
      i *= 1 - above * .93;
      i += above * .016 * wide * Math.exp(-((el / 9) ** 2));
    } else {
      const road = Math.min(1, (.9 / Math.max(down, 1e-3)) ** 1.6);
      const hot = Math.exp(-((az / 3.6) ** 2) - ((el + .2) / 2.1) ** 2);
      const spill = Math.exp(-((az / 9) ** 2) - ((el + .4) / 4.5) ** 2);
      i = (hot * .82 + spill * .18) * Math.max(road, el > 0 ? 1 : .03);
    }
    i *= 1 + grain * .16;
    i *= 1 - smoothstep(.7, .99, r);
    const c = clamp(i, 0, 1), p = (y * S + x) * 4;
    // three.js reads the map as linear colour; dither so the soft tail does not band
    const d = (vnoise(x * 1.7, y * 1.7, 9) - .5) / 255;
    px[p] = Math.round(clamp(c + d, 0, 1) * 255); px[p + 1] = Math.round(clamp(c * .97 + d, 0, 1) * 255); px[p + 2] = Math.round(clamp(c * .92 + d, 0, 1) * 255); px[p + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
