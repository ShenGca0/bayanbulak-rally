// Rigid-body contact: hull points against terrain, car footprint against the static colliders, tunnel lining,
// and a swept guard so nothing can pass through a wall. Impulse based (never adds energy). Pure: no DOM.
import { Vector3 } from 'three';

const UP_LIMIT = 0.62; // steeper than this, a terrain contact is treated as a wall

export function createCollision(body, world) {
  const r = new Vector3(), n = new Vector3(), vp = new Vector3(), tmp = new Vector3(), tmp2 = new Vector3(), ang = new Vector3(), jv = new Vector3(), p = new Vector3(), vt = new Vector3(), rn = new Vector3();
  const F = new Vector3(), L = new Vector3();
  const found = [], tunnelO = {}, grounds = body.D.hull.map(() => ({}));
  const C = { touching: false, scrapeSpeed: 0, hits: [] };

  // inverse-inertia product in world space: out = R I^-1 R^T v
  function invI(v, out) {
    out.copy(v).applyQuaternion(body.quatInv);
    out.x /= body.D.I[0]; out.y /= body.D.I[1]; out.z /= body.D.I[2];
    return out.applyQuaternion(body.quat);
  }
  function velocityAt(rr, out) { return out.copy(body.angVel).cross(rr).add(body.vel); }
  function applyImpulse(rr, J) {
    body.vel.addScaledVector(J, 1 / body.D.m);
    tmp2.copy(rr).cross(J); invI(tmp2, ang); body.angVel.add(ang);
  }
  function effMass(rr, dir) {
    rn.copy(rr).cross(dir); invI(rn, tmp).cross(rr);
    return 1 / (1 / body.D.m + tmp.dot(dir));
  }

  /** contact at world offset rr from CG with normal nn. Returns closing speed (>0 if it was approaching). */
  function contact(rr, nn, mu, rest, otherInvMass = 0) {
    velocityAt(rr, vp);
    const vn = vp.dot(nn);
    if (vn >= 0) return 0;
    let me = effMass(rr, nn);
    if (otherInvMass) me = 1 / (1 / me + otherInvMass);
    const e = vn < -2.5 ? rest : 0;
    const jn = -(1 + e) * vn * me;
    jv.copy(nn).multiplyScalar(jn); applyImpulse(rr, jv);
    velocityAt(rr, vp);
    vt.copy(vp).addScaledVector(nn, -vp.dot(nn));
    const vtl = vt.length();
    if (vtl > 1e-4) {
      vt.multiplyScalar(1 / vtl);
      const jt = Math.min(mu * jn, vtl * effMass(rr, vt));
      jv.copy(vt).multiplyScalar(-jt); applyImpulse(rr, jv);
      C.scrapeSpeed = Math.max(C.scrapeSpeed, vtl);
    }
    return -vn;
  }

  function hit(point, normal, speed, type, collider) {
    C.touching = true;
    let h = C.hits[C.nHits];
    if (!h) C.hits[C.nHits] = h = { pos: new Vector3(), normal: new Vector3(), speed: 0, type: '', collider: null };
    if (C.nHits < 6) { h.pos.copy(point); h.normal.copy(normal); h.speed = speed; h.type = type; h.collider = collider || null; C.nHits++; }
  }

  function terrain() {
    const hull = body.D.hull;
    for (let i = 0; i < hull.length; i++) {
      const h = hull[i];
      r.set(h[0], h[1], h[2]).applyQuaternion(body.quat);
      p.copy(body.pos).add(r);
      const g = world.groundAt(p.x, p.z, body.pos.y + 0.5, grounds[i], body.hintS);
      const dy = g.h - p.y;
      if (dy <= 0) continue;
      n.set(g.nx, g.ny, g.nz);
      const depth = dy * Math.max(0.15, g.ny);
      const flat = g.ny > UP_LIMIT;
      const speed = contact(r, n, flat ? 0.48 : 0.3, 0.08);
      body.pos.addScaledVector(n, Math.min(depth, 0.06) * (flat ? 0.3 : 0.6));
      hit(p, n, speed, flat ? 'ground' : 'rock', null);
    }
  }

  // --- static colliders against the 2D footprint -------------------------------------------------
  let cx = 0, cz = 0, fx = 0, fz = 1, lx = 1, lz = 0, hl = 2, hw = 0.9, lowY = 0, highY = 0;
  function footprint() {
    F.set(0, 0, 1).applyQuaternion(body.quat); L.set(1, 0, 0).applyQuaternion(body.quat);
    let a = Math.hypot(F.x, F.z);
    if (a > 0.25) { fx = F.x / a; fz = F.z / a; lx = fz; lz = -fx; } else { a = Math.hypot(L.x, L.z) || 1; lx = L.x / a; lz = L.z / a; fx = -lz; fz = lx; }
    const off = (body.D.zf + body.D.zr) / 2;
    cx = body.pos.x + fx * off; cz = body.pos.z + fz * off;
    hl = (body.D.zf - body.D.zr) / 2; hw = body.D.hw;
    lowY = body.pos.y - body.D.h + 0.12; highY = body.pos.y - body.D.h + body.D.spec.H;
  }

  /** push the car out along (nx,nz) by depth and apply the impulse at world (px,pz) */
  function resolve(px, pz, nx, nz, depth, o) {
    n.set(nx, 0, nz);
    // bumper beams sit below the centre of mass: a hard frontal hit dives the nose and lifts the tail
    velocityAt(r.set(px - body.pos.x, 0, pz - body.pos.z), vp);
    r.y = -0.05 - 0.17 * Math.max(0, Math.min(1, (-(vp.x * nx + vp.z * nz) - 6) / 16));
    p.set(px, body.pos.y - 0.05, pz);
    const breakable = o && o.mass < 1e5;
    if (breakable) {
      velocityAt(r, vp);
      const closing = -vp.dot(n);
      if (closing > 1) {
        const vel = vp.clone().multiplyScalar(1.05); vel.y += Math.min(3, closing * 0.15);
        contact(r, n, 0.2, 0.1, 1 / Math.max(1, o.mass));
        world.colliders.remove(o);
        C.broke.push({ type: o.type, pos: new Vector3(o.x ?? (o.ax + o.bx) / 2, o.y0, o.z ?? (o.az + o.bz) / 2), vel, collider: o });
        hit(p, n, closing * Math.min(1, o.mass / 200), o.type, o);
        return;
      }
    }
    const rail = o && (o.type === 'rail' || o.type === 'wall' || o.type === 'block' || o.type === 'tunnel');
    const speed = contact(r, n, rail ? (o.type === 'block' ? 0.32 : 0.2) : 0.35, 0.12);
    const push = Math.min(depth, 0.25);
    body.pos.x += nx * push; body.pos.z += nz * push; cx += nx * push; cz += nz * push; p.x += nx * push; p.z += nz * push;
    hit(p, n, speed, o ? o.type : 'wall', o);
  }

  // does another segment carry on from this end? looked up once per collider
  const ends = [];
  function joined(o, e, x, z) {
    const k = e ? 'jb' : 'ja';
    if (o[k] === undefined) o[k] = world.colliders.query(x, z, 0.6, ends).some(c => c !== o && c.ax !== undefined && Math.min(Math.hypot(c.ax - x, c.az - z), Math.hypot(c.bx - x, c.bz - z)) < 0.4);
    return o[k];
  }

  function circle(o) {
    const dx = o.x - cx, dz = o.z - cz, u = dx * lx + dz * lz, v = dx * fx + dz * fz;
    const qu = Math.max(-hw, Math.min(hw, u)), qv = Math.max(-hl, Math.min(hl, v));
    const eu = u - qu, ev = v - qv, d2 = eu * eu + ev * ev;
    if (d2 > o.r * o.r) return;
    let nu, nv, depth, pu = qu, pv = qv;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); nu = -eu / d; nv = -ev / d; depth = o.r - d; }
    else {
      const du = hw - Math.abs(u), dv = hl - Math.abs(v);
      if (du < dv) { nu = u > 0 ? -1 : 1; nv = 0; depth = du + o.r; pu = Math.sign(u) * hw; pv = v; }
      else { nu = 0; nv = v > 0 ? -1 : 1; depth = dv + o.r; pv = Math.sign(v) * hl; pu = u; }
    }
    resolve(cx + lx * pu + fx * pv, cz + lz * pu + fz * pv, lx * nu + fx * nv, lz * nu + fz * nv, depth, o);
  }

  const SAMPLES = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0.33], [-1, 0.33], [1, -0.33], [-1, -0.33], [0, 1], [0, -1]];
  function wall(o) {
    let ex = o.bx - o.ax, ez = o.bz - o.az;
    const len = Math.hypot(ex, ez);
    if (len < 1e-4) return;
    ex /= len; ez /= len;
    const mx = -ez, mz = ex, t = o.t;
    // the side of the wall the centre of gravity is on decides the push direction: a wall can never be crossed inwards-out
    const side = (body.pos.x - o.ax) * mx + (body.pos.z - o.az) * mz >= 0 ? 1 : -1;
    let best = 0, bx = 0, bz = 0, count = 0, sumx = 0, sumz = 0;
    for (const [su, sv] of SAMPLES) {
      const px = cx + lx * hw * su + fx * hl * sv, pz = cz + lz * hw * su + fz * hl * sv;
      const d = side * ((px - o.ax) * mx + (pz - o.az) * mz);
      if (d >= t) continue;
      const along = (px - o.ax) * ex + (pz - o.az) * ez;
      // where the CG->sample ray meets the wall line must lie on the segment (else we are just beside its end)
      const dc = side * ((body.pos.x - o.ax) * mx + (body.pos.z - o.az) * mz);
      const k = dc - d > 1e-6 ? Math.max(0, Math.min(1, dc / (dc - d))) : 1;
      const xa = (body.pos.x + (px - body.pos.x) * k - o.ax) * ex + (body.pos.z + (pz - body.pos.z) * k - o.az) * ez;
      if ((along < -t || along > len + t) && (xa < 0 || xa > len)) continue;
      if (xa < -t || xa > len + t) continue;
      const depth = t - d;
      if (depth > 1.3) continue;
      count++; sumx += px * depth; sumz += pz * depth;
      if (depth > best) best = depth;
      bx += depth;
    }
    if (count) { resolve(sumx / bx, sumz / bx, mx * side, mz * side, best, o); return; }
    // segment ends poking into a side of the car (posts, joints)
    for (let e = 0; e < 2; e++) {
      const x = e ? o.bx : o.ax, z = e ? o.bz : o.az;
      if (joined(o, e, x, z)) continue; // the rail or wall runs on: its side is what the car slides along
      const dx = x - cx, dz = z - cz, u = dx * lx + dz * lz, v = dx * fx + dz * fz;
      if (Math.abs(u) > hw + t || Math.abs(v) > hl + t) continue;
      const du = hw + t - Math.abs(u), dv = hl + t - Math.abs(v);
      let nu = 0, nv = 0, depth;
      if (du < dv) { nu = u > 0 ? -1 : 1; depth = du; } else { nv = v > 0 ? -1 : 1; depth = dv; }
      resolve(x, z, lx * nu + fx * nv, lz * nu + fz * nv, depth, o);
      return;
    }
  }

  // --- tunnel lining: a safety wall at the edge of the paved bore --------------------------------
  const lining = { type: 'tunnel', mass: Infinity };
  function tunnel() {
    const s = body.hintS;
    if (s < 0 || !world.track) return;
    const T = world.track.tunnel;
    if (!T || s < T[0] - 4 || s > T[1] + 4) return;
    let worst = 0, wx = 0, wz = 0, wnx = 0, wnz = 0;
    for (let i = 0; i < 4; i++) {
      const su = i & 1 ? -1 : 1, sv = i & 2 ? -1 : 1;
      const px = cx + lx * hw * su + fx * hl * sv, pz = cz + lz * hw * su + fz * hl * sv;
      const o = world.nearest(px, pz, tunnelO, s);
      if (!o || o.s <= T[0] + 0.5 || o.s >= T[1] - 0.5 || body.pos.y > o.y + 7) continue;
      const lim = o.hw + 0.85, over = Math.abs(o.d) - lim;
      if (over > worst) { worst = over; wx = px; wz = pz; wnx = -Math.sign(o.d) * o.nx; wnz = -Math.sign(o.d) * o.nz; }
    }
    if (worst > 0) resolve(wx, wz, wnx, wnz, worst, lining);
  }

  /** swept test of the CG path against walls: hard guarantee against tunnelling */
  function sweep(prev) {
    const x0 = prev.x, z0 = prev.z, x1 = body.pos.x, z1 = body.pos.z, dx = x1 - x0, dz = z1 - z0;
    if (dx * dx + dz * dz < 1e-6) return;
    for (let i = 0; i < found.length; i++) {
      const o = found[i];
      if (o.kind !== 'wall' || o.mass < 1e5 || o.dead || highY < o.y0 || lowY > o.y1) continue;
      const ex = o.bx - o.ax, ez = o.bz - o.az, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const k = ((o.ax - x0) * ez - (o.az - z0) * ex) / den, q = ((o.ax - x0) * dz - (o.az - z0) * dx) / den;
      if (k < 0 || k > 1 || q < 0 || q > 1) continue;
      const len = Math.hypot(ex, ez), mx = -ez / len, mz = ex / len, side = (x0 - o.ax) * mx + (z0 - o.az) * mz >= 0 ? 1 : -1;
      body.pos.x = x0; body.pos.z = z0;
      const vn = body.vel.x * mx * side + body.vel.z * mz * side;
      if (vn < 0) { body.vel.x -= 1.15 * vn * mx * side; body.vel.z -= 1.15 * vn * mz * side; }
      p.set(x0, body.pos.y, z0); n.set(mx * side, 0, mz * side);
      hit(p, n, Math.max(0, -vn), o.type, o);
      return;
    }
  }

  let near = 0;
  C.broke = [];
  C.nHits = 0;
  C.step = prevPos => {
    C.nHits = 0; C.touching = false; C.scrapeSpeed = 0; C.broke.length = 0;
    terrain();
    footprint();
    if (--near <= 0 || found.length) { world.colliders.query(body.pos.x, body.pos.z, 4.5, found); near = found.length ? 0 : 6; }
    for (let i = 0; i < found.length; i++) {
      const o = found[i];
      if (o.dead || highY < o.y0 || lowY > o.y1) continue;
      if (o.kind === 'circle') circle(o); else wall(o);
    }
    if (found.length) sweep(prevPos);
    tunnel();
  };
  C.reset = () => { found.length = 0; near = 0; C.nHits = 0; C.touching = false; };
  return C;
}
