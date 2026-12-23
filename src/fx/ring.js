// Instanced ring buffer of spawn attributes. The CPU only writes a particle once, when it is born.
import * as THREE from 'three';

export class Ring {
  constructor(n, layout, base) {
    this.n = n; this.head = 0; this.written = 0; this.used = 0; this.deadAt = 0;
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    this.attrs = [];
    this.a = {};
    for (const [name, size] of layout) {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, at);
      this.attrs.push(at);
      this.a[name] = at.array;
    }
    g.instanceCount = 0;
  }

  next(deadAt) {
    const i = this.head;
    this.head = i + 1 === this.n ? 0 : i + 1;
    if (this.written < this.n) this.written++;
    if (this.used < this.n) this.used++;
    if (deadAt > this.deadAt) this.deadAt = deadAt;
    return i;
  }

  /** upload what was written since the last flush; returns true when anything is still alive */
  flush(time) {
    const w = this.written;
    if (w) {
      const start = (this.head - w + this.n) % this.n, first = Math.min(w, this.n - start);
      for (let k = 0; k < this.attrs.length; k++) {
        const at = this.attrs[k], s = at.itemSize;
        if (at.updateRanges.length > 24) at.clearUpdateRanges(); // nothing consumed them: upload everything once
        else { at.addUpdateRange(start * s, first * s); if (w > first) at.addUpdateRange(0, (w - first) * s); }
        at.needsUpdate = true;
      }
      this.written = 0;
    }
    this.geo.instanceCount = this.used;
    return time < this.deadAt;
  }

  clear() {
    for (const at of this.attrs) { at.array.fill(0); at.clearUpdateRanges(); at.needsUpdate = true; }
    this.head = this.written = this.used = 0; this.deadAt = 0;
  }
}

export function quadGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** ShaderMaterial wired to the engine fog. Fog uniform objects are shared by reference, never cloned. */
export function fogShader(opts, uniforms) {
  const fog = THREE.UniformsLib.fog, u = {};
  for (const k in fog) u[k] = {value: fog[k].value?.clone ? fog[k].value.clone() : fog[k].value};
  Object.assign(u, uniforms);
  return new THREE.ShaderMaterial({fog: true, transparent: true, depthWrite: false, uniforms: u, ...opts});
}

export const PREMULTIPLIED = {
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
};
export const ADDITIVE = {
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};
