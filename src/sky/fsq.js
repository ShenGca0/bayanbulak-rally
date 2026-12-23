// Full-screen-triangle passes (GLSL3, raw).
import * as THREE from 'three';

const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const mesh = new THREE.Mesh(geo); mesh.frustumCulled = false;
const scene = new THREE.Scene(); scene.add(mesh); scene.matrixWorldAutoUpdate = false;
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export const HEAD = 'precision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler3D;\nout vec4 o;\nin vec2 vUv;\n';
export const VERT = 'precision highp float;\nin vec3 position;\nout vec2 vUv;\nvoid main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';

export function pass(frag, uniforms = {}, extra = {}) {
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: HEAD + frag, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...extra });
}
export function draw(renderer, material, target, layer) {
  mesh.material = material;
  renderer.setRenderTarget(target, layer);
  renderer.render(scene, cam);
}
export function target(w, h, opts = {}) {
  return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...opts });
}
