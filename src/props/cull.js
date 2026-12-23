// Draw only what a camera can see. Instances stay grouped by map cell; every frame the main camera and each shadow cascade gets
// just the cells inside its own frustum. Nothing on screen changes: what is skipped was outside the picture (or outside that shadow map).
import * as THREE from 'three';
const PS = new THREE.Matrix4(), F = new THREE.Frustum();

export class Culler {
  constructor(ctx) {
    this.list = []; this.on = true; const self = this, scene = ctx.scene, prev = scene.onBeforeRender;
    scene.onBeforeRender = function (r, s, cam, rt) {
      prev?.call(this, r, s, cam, rt); if (!self.on) F.planes.forEach((p) => { p.normal.set(0, 1, 0); p.constant = 1e9; }); else F.setFromProjectionMatrix(PS.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
      for (const e of self.list) { e.st.pick(F, e.st.meshes, 0); for (const c of e.sh) for (const m of c) m.layers.mask = 0; } // the shadow copies stay out of the picture itself
    };
    // cascades: their frustums are known once the light has been fitted to the view, which is after the main list was built
    const shadow = (ctx.mods.sky?.sun || scene.getObjectByProperty('isSunLight', true)).shadow, fit = shadow.updateMatrices, get = shadow.getFrustum; this.shadow = shadow;
    shadow.updateMatrices = function (light, view) { fit.call(this, light, view); if (!view) return; for (const e of self.list) e.sh.forEach((ms, i) => { if (i < this.splits.length) { if (!self.on) F.planes.forEach((p) => { p.normal.set(0, 1, 0); p.constant = 1e9; }); else F.copy(this._frustums[i]); e.st.pick(F, ms, 1); } }); };
    shadow.getFrustum = function (i = 0) { for (const e of self.list) e.sh.forEach((ms, c) => { for (const m of ms) m.layers.mask = c === i && m.count > 0 ? 1 : 0; }); return get.call(this, i); };
  }
  /** st: a Stream made with cull:true. cast: does it throw shadows */
  add(st, group, cast) {
    const sh = []; if (cast) for (let c = 0; c < 3; c++) sh.push(st.meshes.map((m) => { const x = new THREE.InstancedMesh(m.geometry, m.material, st.max); x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); x.count = 0; x.frustumCulled = false; x.castShadow = true; x.receiveShadow = false; x.customDepthMaterial = m.customDepthMaterial; x.name = m.name; x.layers.mask = 0; x.matrixAutoUpdate = false; group.add(x); return x; }));
    for (const m of st.meshes) m.castShadow = false; this.list.push({ st, sh });
  }
}
