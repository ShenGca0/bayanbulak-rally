// Anti-lag / backfire flames: short-lived crossed planes at each exhaust tip, parented to the car so they
// travel with it at any speed.
import * as THREE from 'three';
import {fogShader, ADDITIVE} from './ring.js';
import {NOISE} from './glsl.js';

const vert = /* glsl */`
uniform float uLen,uWid,uSeed;
varying vec2 vQ;
#include <common>
#include <fog_pars_vertex>
void main(){
  // position: x = across (-.5..5), z = along the flame (0..1), planes are rotated in the geometry
  vec3 transformed=vec3(position.x*uWid*(.55+position.z*1.1)*(1.-position.z*.45), position.y*uWid*(.55+position.z*1.1)*(1.-position.z*.45), -position.z*uLen);
  vec4 mvPosition=modelViewMatrix*vec4(transformed,1.);
  gl_Position=projectionMatrix*mvPosition;
  vQ=vec2((abs(position.x)>abs(position.y)?position.x:position.y)*2.,position.z);
  #include <fog_vertex>
}`;
const frag = /* glsl */`
uniform float uLife,uSeed,uPower,uBlue;
varying vec2 vQ;
#include <common>
#include <fog_pars_fragment>
${NOISE}
vec3 fxFog(vec3 c){ gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  return gl_FragColor.rgb; }
void main(){
  float n=fxN3(vec3(vQ.x*2.6,vQ.y*5.5-uLife*9.,uSeed*13.));
  float n2=fxN3(vec3(vQ.x*6.,vQ.y*13.-uLife*17.,uSeed*7.));
  float shape=1.-smoothstep(.25,1.,abs(vQ.x)+(n-.5)*.9+(n2-.5)*.45);
  float tip=1.-smoothstep(.45,1.,vQ.y+(n-.5)*.75);
  float a=shape*tip*smoothstep(0.,.06,vQ.y)*(1.-smoothstep(.55,1.,uLife));
  if(a<.004) discard;
  float core=clamp((1.-vQ.y*1.8)*(1.-abs(vQ.x)*1.3),0.,1.);
  vec3 col=mix(vec3(3.4,.62,.05),vec3(9.,6.2,3.2),core);
  col=mix(col,vec3(1.1,2.2,7.),core*smoothstep(.18,0.,vQ.y)*.6);
  col=mix(col,mix(vec3(.10,.55,4.6),vec3(2.6,5.4,9.5),core),uBlue);
  col*=a*uPower*(.6+.8*n2);
  gl_FragColor=vec4(max(fxFog(col)-fxFog(vec3(0.)),0.),0.);
}`;

export function makeFlames() {
  const g = new THREE.BufferGeometry(), pos = [], idx = [];
  const SEG = 8;
  for (let plane = 0; plane < 3; plane++) {
    const a = plane * Math.PI / 3, cx = Math.cos(a), cy = Math.sin(a), base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) for (const s of [-.5, .5]) pos.push(cx * s, cy * s, i / SEG);
    for (let i = 0; i < SEG; i++) { const k = base + i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -.5), 2);

  const flames = [];
  function attach(root, anchors) {
    for (const f of flames) { f.mesh.removeFromParent(); f.mesh.material.dispose(); }
    flames.length = 0;
    if (!root) return;
    for (let i = 0; i < Math.min(anchors.length, 4); i++) {
      const u = {uLen: {value: .5}, uWid: {value: .16}, uSeed: {value: 0}, uLife: {value: 1}, uPower: {value: 1}, uBlue: {value: 0}};
      const mat = fogShader({vertexShader: vert, fragmentShader: frag, ...ADDITIVE, side: THREE.DoubleSide, name: 'fx-flame'}, u);
      Object.assign(mat.uniforms, u);
      mat.forceSinglePass = true;
      const mesh = new THREE.Mesh(g, mat);
      mesh.position.copy(anchors[i]); mesh.visible = false; mesh.renderOrder = 28; mesh.name = 'fx-flame';
      root.add(mesh);
      flames.push({mesh, t: 0, dur: .1});
    }
  }

  return {
    attach,
    fire(level, rnd) {
      for (const f of flames) {
        const u = f.mesh.material.uniforms;
        f.t = 0; f.dur = .07 + .09 * rnd() + .04 * level;
        u.uLen.value = (.28 + .5 * rnd()) * (.5 + level * .8);
        u.uWid.value = .11 + .11 * rnd() + .06 * level;
        u.uSeed.value = rnd() * 10; u.uPower.value = .55 + .7 * level;
        u.uLife.value = 0; u.uBlue.value = 0; f.mesh.visible = true;
      }
    },
    /** the bottle is open: a steady blue jet */
    jet(k, rnd) { for (const f of flames) { const u = f.mesh.material.uniforms; if (f.mesh.visible && f.t < f.dur * .45) continue; f.t = 0; f.dur = .10; u.uLen.value = (.75 + .30 * rnd()) * k; u.uWid.value = .15 + .05 * rnd(); u.uSeed.value = rnd() * 10; u.uPower.value = 1.15 * k; u.uBlue.value = 1; u.uLife.value = 0; f.mesh.visible = true; } },
    update(dt) {
      for (const f of flames) {
        if (!f.mesh.visible) continue;
        f.t += dt;
        const k = f.t / f.dur;
        if (k >= 1) f.mesh.visible = false;
        else f.mesh.material.uniforms.uLife.value = k;
      }
    },
  };
}
