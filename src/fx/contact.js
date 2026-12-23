// What keeps a car on the ground: the dark under the sills and the darker patch where each tyre meets the road.
// One quad on the plane of the four tyre contacts, multiplied over the finished ground.
import * as THREE from 'three';
export function makeContact(ctx) {
  const wheels = Array.from({ length: 4 }, () => new THREE.Vector4()), u = { uW: { value: wheels }, uB: { value: new THREE.Vector2(.9, 2) }, uK: { value: 1 } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendEquation: THREE.AddEquation,
    vertexShader: 'varying vec2 p;uniform vec2 uB;void main(){p=vec2(position.x,-position.y)*(uB+vec2(.75));gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(p.x,0.,p.y,1.);}',
    fragmentShader: `varying vec2 p;uniform vec4 uW[4];uniform vec2 uB;uniform float uK;void main(){vec2 q=abs(p)-(uB-vec2(.22,.30));float d=length(max(q,0.))+min(max(q.x,q.y),0.);float under=(1.-smoothstep(-.42,.46,d));under*=under*.80;float t=0.;
      for(int i=0;i<4;i++){vec2 e=p-uW[i].xy;float r=length(e/vec2(.21,.27)),s=length(e/vec2(.42,.55));t=max(t,uW[i].z*max(.86*exp(-r*r*.9),.42*exp(-s*s)));}float k=(1.-under*uK)*(1.-t);if(k>.996)discard;gl_FragColor=vec4(vec3(k),1.);}` });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); mesh.name = 'contact-shade'; mesh.frustumCulled = false; mesh.renderOrder = -2; ctx.scene.add(mesh);
  const c = new THREE.Vector3(), f = new THREE.Vector3(), r = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), M = new THREE.Matrix4();
  return { mesh, update() {
    const car = ctx.car, W = car?.wheels, S = car?.spec; mesh.visible = !!S && !!W; if (!mesh.visible) return; const on = W.filter(w => w.contact).length; if (on < 3) { mesh.visible = false; return; }
    const P = i => W[i].contactPos; c.copy(P(0)).add(P(1)).add(P(2)).add(P(3)).multiplyScalar(.25); f.copy(P(0)).add(P(1)).sub(P(2)).sub(P(3)).normalize(); r.copy(P(0)).add(P(2)).sub(P(1)).sub(P(3)); r.addScaledVector(f, -r.dot(f)).normalize(); n.crossVectors(f, r).normalize(); if (n.y < .2) { mesh.visible = false; return; }
    a.copy(car.pos).sub(c); const h = a.dot(n), dx = a.dot(r), dz = a.dot(f); if (!(h > 0 && h < 2)) { mesh.visible = false; return; }
    for (let i = 0; i < 4; i++) { a.copy(P(i)).sub(c); wheels[i].set(a.dot(r) - dx, a.dot(f) - dz, W[i].contact ? 1 : 0, 0); }
    u.uB.value.set(S.W / 2, S.L / 2); u.uK.value = Math.max(0, 1 - Math.max(0, h - S.cgH) * 2.2); c.addScaledVector(r, dx).addScaledVector(f, dz).addScaledVector(n, .012); M.makeBasis(r, n, f); mesh.position.copy(c); mesh.quaternion.setFromRotationMatrix(M);
  }, dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); m.dispose(); } };
}
