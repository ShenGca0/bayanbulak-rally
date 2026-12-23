// Ghost of the stored best run: a translucent silhouette with a bright outline (two draw calls).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function shell(spec) {
  const W = spec.W, L = spec.L, H = spec.H, g = -spec.cgH; // ground height in the car frame
  // side profile (z forward, y up), extruded across the width
  const prof = [[-.5, .2], [.5, .2], [.5, .42], [.44, .52], [.2, .62], [.02, .97], [-.3, 1], [-.47, .7], [-.5, .58]];
  const half = prof.map(([z, y], i) => (i >= 4 && i <= 7 ? W * .39 : W * .48));
  const pos = [], idx = [], n = prof.length;
  for (const side of [1, -1]) prof.forEach(([z, y], i) => pos.push(half[i] * side, g + y * H, z * L));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(i, j, n + j, i, n + j, n + i);
  }
  for (let i = 1; i < n - 1; i++) { idx.push(0, i + 1, i); idx.push(n, n + i, n + i + 1); }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setIndex(idx);
  const parts = [body.toNonIndexed()];
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const w = new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, spec.tireW, 14);
    w.rotateZ(Math.PI / 2);
    w.translate(x * (W / 2 - spec.tireW / 2), g + spec.wheelR, z * spec.wheelbase / 2);
    w.deleteAttribute('uv'); w.deleteAttribute('normal');
    parts.push(w.toNonIndexed());
    w.dispose();
  }
  const merged = mergeGeometries(parts);
  body.dispose(); parts.forEach(p => p.dispose());
  return merged;
}

export class GhostCar {
  constructor(scene, color = 0x8fe3ff) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'ui-ghost';
    this.group.visible = false;
    this.fill = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .22, depthWrite: false });
    this.line = new THREE.LineBasicMaterial({ color, transparent: true, opacity: .8, depthWrite: false });
    scene.add(this.group);
    this.specId = null;
  }
  setSpec(spec) {
    if (this.specId === spec.id) return;
    this.specId = spec.id;
    for (const c of [...this.group.children]) { c.geometry.dispose(); this.group.remove(c); }
    const geo = shell(spec);
    const mesh = new THREE.Mesh(geo, this.fill);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 24), this.line);
    mesh.renderOrder = edges.renderOrder = 5;
    this.group.add(mesh, edges);
  }
  /** fades out when it would sit on top of the player */
  place(p, playerPos) {
    const g = this.group;
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = p.yaw;
    const d = Math.hypot(p.x - playerPos.x, p.z - playerPos.z);
    const k = Math.min(1, Math.max(.12, (d - 2) / 9));
    this.fill.opacity = .22 * k;
    this.line.opacity = .8 * k;
    g.visible = true;
  }
  hide() { this.group.visible = false; }
}
