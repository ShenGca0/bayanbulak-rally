// Schrenk spruce (雪岭云杉): needle-level geometry. Written z-up for Blender (x, -z, y); custom normals stay in the three.js frame.
import * as THREE from 'three';
import { rng, clamp, lerp, smoothstep } from './lib/noise.mjs';
import { Soup, writeGeo } from './lib/geo.mjs';
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

/** needles around the segment a->b; add(p3[3], color, normal) */
function dress(out, r, a, b, len, step, rad, tone, crown) {
  const d = b.clone().sub(a), L = d.length(); d.divideScalar(L);
  const s = V().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), t = V().crossVectors(s, d);
  const n = Math.max(1, Math.round(L / step));
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) {
    const p = a.clone().addScaledVector(d, L * (i + r()) / n), an = r() * 6.283, dir = s.clone().multiplyScalar(Math.cos(an)).addScaledVector(t, Math.sin(an) * 0.75 + 0.12).addScaledVector(d, 0.75 + r() * 0.35).normalize();
    const side = V().crossVectors(dir, V(r() - 0.5, r() - 0.5, r() - 0.5)).normalize().multiplyScalar(rad), e = p.clone().addScaledVector(dir, len * (0.75 + r() * 0.5));
    const c = tone(p, r); out(p.clone().add(side), e, p.clone().sub(side), c, crown ? crown(p, dir) : dir);
  }
}
function sink(soup) {
  return (a, b, c, col, n) => {
    const w = p => [p.x, -p.z, p.y], cn = [n.x, n.y, n.z], dk = [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7];
    const i = soup.vert(w(a), dk, 0.8, w(a), 0, cn); soup.vert(w(b), col, 0.8, w(b), 0, cn); soup.vert(w(c), dk, 0.8, w(c), 0, cn); soup.tri(i, i + 1, i + 2);
  };
}
function stick(soup, a, b, ra, rb, col, n = 6) {
  const d = b.clone().sub(a).normalize(), s = V().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), t = V().crossVectors(s, d), base = soup.count, w = p => [p.x, -p.z, p.y];
  for (let i = 0; i < n; i++) { const an = i / n * 6.283, o = s.clone().multiplyScalar(Math.cos(an)).addScaledVector(t, Math.sin(an)); for (const [p, r] of [[a, ra], [b, rb]]) { const q = p.clone().addScaledVector(o, r); soup.vert(w(q), col, 0.9, [q.x * 90, q.y * 40, q.z * 90], 0.5, [o.x, o.y, o.z]); } }
  for (let i = 0; i < n; i++) { const p = base + i * 2, q = base + ((i + 1) % n) * 2; soup.quad(p, q, q + 1, p + 1); }
}

/** flat-lying branch, stem at (0,0,0), tip at (0,1,0); drawn from +z */
export function branchGeo(file) {
  const r = rng(77), S = new Soup({ customNormal: true }), out = sink2(S), bark = [0.075, 0.055, 0.04];
  // here the branch is authored directly in blender space: x right, y along the branch, z towards the camera
  function sink2(soup) { return (a, b, c, col, n) => { const cn = [n.x, n.z, n.y], dk = col.map(v => v * 0.72); const i = soup.vert([a.x, a.y, a.z], dk, 0.8, [a.x, a.y, a.z], 0, cn); soup.vert([b.x, b.y, b.z], col, 0.8, [b.x, b.y, b.z], 0, cn); soup.vert([c.x, c.y, c.z], dk, 0.8, [c.x, c.y, c.z], 0, cn); soup.tri(i, i + 1, i + 2); }; }
  const tone = (tip) => (p, q) => { const k = 0.75 + q() * 0.5, y = clamp(tip + q() * 0.4 - 0.2, 0, 1); return [lerp(0.026, 0.066, y) * k, lerp(0.05, 0.098, y) * k, lerp(0.022, 0.034, y) * k]; };
  const axis = t => V(0.018 * Math.sin(t * 5), t * 0.985, 0.03 * Math.sin(t * 3)), seg = (a, b, ra, rb) => { const n = 5, d = b.clone().sub(a).normalize(), s = V(d.y, -d.x, 0).normalize(), base = S.count; for (const [p, w] of [[a, ra], [b, rb]]) for (const e of [-1, 1]) { const u = p.clone().addScaledVector(s, w * e); S.vert([u.x, u.y, u.z + 0.002], bark, 0.9, [u.x * 60, u.y * 20, 0], 0.6, [0, 1, 0]); } S.quad(base, base + 1, base + 3, base + 2); };
  for (let i = 0; i < 24; i++) seg(axis(i / 24), axis((i + 1) / 24), lerp(0.009, 0.002, i / 24), lerp(0.009, 0.002, (i + 1) / 24));
  const twig = (a, dir, len, depth) => {
    let p = a.clone(); const n = Math.max(2, Math.round(len / 0.05));
    for (let i = 0; i < n; i++) { const q = p.clone().addScaledVector(dir, len / n); q.z -= 0.004 * i * (depth ? 1 : 0.6); q.x += (r() - 0.5) * 0.006; dress(out, r, p, q, 0.026, 0.0021, 0.0011, tone(i / n * (depth ? 0.5 : 0.75) + 0.1)); if (!depth) seg(p, q, 0.0022, 0.0014);
      if (!depth && i < n - 1 && len > 0.12) for (const s of [1, -1]) if (r() < 0.8) { const a2 = 0.65 * s, d2 = V(dir.x * Math.cos(a2) - dir.y * Math.sin(a2), dir.x * Math.sin(a2) + dir.y * Math.cos(a2), 0); twig(q, d2, len * (0.36 - 0.2 * i / n) * (0.8 + r() * 0.4), 1); }
      p = q; }
  };
  for (let i = 1; i < 30; i++) { const t = i / 30, len = (0.27 * Math.pow(1 - t, 0.62) + 0.03) * smoothstep(0.02, 0.16, t) * (0.82 + r() * 0.36); for (const s of [1, -1]) { const a = (0.95 - 0.3 * t) * s + (r() - 0.5) * 0.12; twig(axis(t + r() * 0.012), V(Math.sin(a), Math.cos(a), 0), len, 0); } }
  dress(out, r, axis(0.05), axis(0.5), 0.026, 0.0018, 0.0011, tone(0.1)); dress(out, r, axis(0.5), axis(1), 0.026, 0.0016, 0.0011, tone(0.6));
  writeGeo(file, { L: 1 }, [{ soup: S, flat: true }]); return S.count / 3;
}

/** crown profile shared with the game's near mesh: relative radius at relative height */
export const crownR = (h, wide = 1) => wide * 0.125 * Math.pow(clamp((1 - h) / 0.93, 0, 1), 0.72) * smoothstep(0.03, 0.13, h) + 0.004;

export function treeGeo(file, seed, wide) {
  const r = rng(seed), S = new Soup({ customNormal: true }), out = sink(S), bark = [0.085, 0.066, 0.052];
  for (let i = 0; i < 14; i++) { const a = i / 14, b = (i + 1) / 14; stick(S, V(0, a, 0), V(0, b, 0), 0.0135 * (1 - a) + 0.001, 0.0135 * (1 - b) + 0.001, bark, 8); }
  const crown = (p, dir) => { const q = V(p.x, 0, p.z), l = q.length() || 1e-3; return q.divideScalar(l).multiplyScalar(0.85).add(V(0, 0.42, 0)).addScaledVector(dir, 0.35).normalize(); };
  const levels = 58;
  for (let i = 0; i < levels; i++) {
    const h = 0.05 + 0.935 * Math.pow(i / (levels - 1), 0.93), R = crownR(h, wide), n = Math.round(lerp(9, 5, h)), a0 = r() * 6.283;
    for (let k = 0; k < n; k++) {
      const az = a0 + k / n * 6.283 + (r() - 0.5) * 0.5, L = R * (0.72 + r() * 0.5), ca = Math.cos(az), sa = Math.sin(az), hh = h + (r() - 0.5) * 0.012, droop = lerp(0.42, -0.35, Math.pow(h, 1.6)) + (r() - 0.5) * 0.16;
      // drooping bough with a lifted tip
      const at = t => V(ca * L * t, hh - L * (droop * t - 0.28 * t * t * t), sa * L * t), m = Math.max(3, Math.round(L / 0.016));
      const tone = tip => (p, q) => { const k2 = 0.7 + q() * 0.6, y = clamp(tip * 0.8 + q() * 0.4 - 0.15, 0, 1); return [lerp(0.021, 0.052, y) * k2, lerp(0.041, 0.08, y) * k2, lerp(0.02, 0.031, y) * k2]; };
      for (let j = 0; j < m; j++) {
        const t0 = j / m, t1 = (j + 1) / m, p = at(t0), q = at(t1); dress(out, r, p, q, 0.0062, 0.0016, 0.0008, tone(t0), crown);
        for (const s of [1, -1]) { if (j === 0) continue; const w = L * 0.42 * (1 - t0 * 0.75) * (0.7 + r() * 0.6), dir = V(ca * 0.72 - sa * 0.7 * s, -0.28 - r() * 0.22, sa * 0.72 + ca * 0.7 * s).normalize(), e = p.clone().addScaledVector(dir, w); dress(out, r, p, e, 0.0062, 0.0017, 0.0008, tone(t0 + 0.25), crown); }
      }
    }
  }
  dress(out, r, V(0, 0.955, 0), V(0, 0.998, 0), 0.006, 0.0008, 0.0008, () => [0.045, 0.075, 0.03], crown);
  writeGeo(file, { L: 1 }, [{ soup: S, flat: true }]); return S.count / 3;
}
