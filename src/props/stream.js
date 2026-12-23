// Camera-centred streaming of static instances: items live in a hash grid, the InstancedMeshes only hold what is in range.
import * as THREE from 'three';
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color(), B0 = new THREE.Vector3();
export class Stream {
  /** items: {x,y,z,yaw|q,s,w,k (geometry index),tint|color,r (draw radius)} */
  constructor(items, geos, mat, { max = 400, step = 8, cell = 64, rMin = 0, farGeos = null, farMat = null, cull = false } = {}) {
    this.cell = cell; this.step = step; this.max = max; this.rMin = rMin; this.g = new Map(); this.rMax = 0;
    for (const o of items) { this.rMax = Math.max(this.rMax, o.r); const k = Math.floor(o.x / cell) * 65536 + Math.floor(o.z / cell); let a = this.g.get(k); if (!a) this.g.set(k, a = []); a.push(o); }
    this.kn = farGeos ? geos.length : 0; const all = farGeos ? [...geos, ...farGeos] : geos;
    this.meshes = all.map((g, gi) => { const m = new THREE.InstancedMesh(g, gi >= geos.length ? farMat || mat : mat, max); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3); m.count = 0; m.frustumCulled = false; return m; });
    this.p = new THREE.Vector3(1e9, 0, 0);
    if (cull) this.master = this.meshes.map(() => ({ M: new Float32Array(max * 16), C: new Float32Array(max * 3), cells: [] })); // see cull.js
  }
  update(c, force) {
    if (!force && Math.hypot(c.x - this.p.x, c.z - this.p.z) < this.step) return false;
    this.p.copy(c);
    const R = this.rMax, z = this.cell, n = this.meshes.map(() => 0);
    for (let i = Math.floor((c.x - R) / z); i <= Math.floor((c.x + R) / z); i++) for (let j = Math.floor((c.z - R) / z); j <= Math.floor((c.z + R) / z); j++) {
      const a = this.g.get(i * 65536 + j); if (!a) continue; const n0 = this.master && n.slice();
      for (const o of a) {
        const d2 = (o.x - c.x) ** 2 + (o.z - c.z) ** 2; if (o.dead || d2 > (o.r + this.step) ** 2 || (this.rMin && d2 < Math.max(0, this.rMin - this.step - 10) ** 2)) continue;
        const k = (o.k || 0) + (this.kn && d2 > o.f * o.f ? this.kn : 0); if (n[k] >= this.max) continue;
        const m = this.meshes[k];
        if (this.master) { const e = this.master[k]; M.compose(P.set(o.x, o.y, o.z), Q.setFromAxisAngle(Y, o.yaw || 0), S.set(o.w ?? o.s, o.s, o.d ?? o.w ?? o.s)); M.toArray(e.M, n[k] * 16); e.C.fill(o.tint ?? 1, n[k] * 3, n[k] * 3 + 3); n[k]++; continue; }
        M.compose(P.set(o.x, o.y, o.z), o.q || Q.setFromAxisAngle(Y, o.yaw || 0), S.set(o.w ?? o.s, o.s, o.d ?? o.w ?? o.s)); m.setMatrixAt(n[k], M);
        if (o.color) C.copy(o.color); else C.setScalar(o.tint ?? 1); m.setColorAt(n[k], C); n[k]++;
      }
      if (n0) this.master.forEach((e, k) => { if (n[k] > n0[k]) { const b = new THREE.Box3(); for (let q = n0[k]; q < n[k]; q++) { const w = q * 16, x = e.M[w + 12], y = e.M[w + 13], z = e.M[w + 14], h = e.M[w + 5], r = h * .42 + 1; B0.set(x - r, y - 2, z - r); b.expandByPoint(B0); B0.set(x + r, y + h * 1.08 + 1, z + r); b.expandByPoint(B0); } (e.next ??= []).push({ a: n0[k], n: n[k] - n0[k], b, d: (b.min.x + b.max.x - 2 * c.x) ** 2 + (b.min.z + b.max.z - 2 * c.z) ** 2 }); } });
    }
    if (this.master) { for (const e of this.master) { e.cells = (e.next || []).sort((a, b) => a.d - b.d); e.next = null; } return true; } // nearest cells first: what they hide need not be shaded
    this.meshes.forEach((m, k) => { m.count = n[k]; m.visible = n[k] > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
    return true;
  }
  /** copy the cells inside frustum F into the meshes (one per geometry) */
  pick(F, meshes, shadow) {
    this.master.forEach((e, k) => {
      const m = meshes[k], A = m.instanceMatrix.array, K = shadow ? null : m.instanceColor.array; let n = 0;
      for (const c of e.cells) if (F.intersectsBox(c.b)) { A.set(e.M.subarray(c.a * 16, (c.a + c.n) * 16), n * 16); K?.set(e.C.subarray(c.a * 3, (c.a + c.n) * 3), n * 3); n += c.n; }
      m.count = n; if (!shadow) m.visible = n > 0; if (n) for (const [t, w] of [[m.instanceMatrix, 16], [m.instanceColor, 3]]) if (t) { t.clearUpdateRanges(); t.addUpdateRange(0, n * w); t.needsUpdate = true; }
    });
  }
}
