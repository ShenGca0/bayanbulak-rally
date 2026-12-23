// Car lamps: two main SpotLights + auxiliary pod SpotLight + a rear PointLight (tail/brake/flame flash).
// The light count never changes (only intensities), so no shader ever recompiles when lamps are switched.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {makeCookie} from './tex.js';
import {fogShader, ADDITIVE} from './ring.js';
import {NOISE, DEPTH_PARS} from './glsl.js';

const GLOWS = 12;
// THE one brightness constant for the car's lamps. The sky module publishes the candela that reads well at its
// night exposure (headlightCandela); everything below is relative to that, so re-tune here only.
export const LAMP_POWER = 1;
const MAIN_I = 1.3, AUX_I = .8;        // share of headlightCandela per lamp (cookie peak = 1)
const MAIN_HALF = .62, AUX_HALF = .27;  // spot half angles, rad
const MAIN_PITCH = .021, AUX_PITCH = .012; // below horizontal, rad

const glowVert = /* glsl */`
attribute float aIdx;
uniform vec4 uGP[${GLOWS}], uGD[${GLOWS}]; uniform vec3 uGC[${GLOWS}]; uniform float uSpread;
varying vec2 vQ; varying vec3 vCol;
#include <common>
#include <fog_pars_vertex>
void main(){
  int i=int(aIdx+.5); vec3 p=uGP[i].xyz; float size=uGP[i].w*uSpread;
  vec3 c=uGC[i];
  if(c.r+c.g+c.b<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 V=cameraPosition-p; float d=length(V); V/=d;
  float f=1.;
  if(uGD[i].w>0.) f=pow(max(dot(V,uGD[i].xyz),0.),uGD[i].w);
  if(f<.002){gl_Position=vec4(2.,2.,2.,1.);return;}
  // distant lamps keep a minimum apparent size
  size=max(size,d*.006);
  vec3 transformed=p;
  vec4 mvPosition=viewMatrix*vec4(p,1.);
  mvPosition.xyz+=normalize(-mvPosition.xyz)*min(.22,size*.6);
  mvPosition.xy+=position.xy*size;
  gl_Position=projectionMatrix*mvPosition;
  vQ=position.xy*2.; vCol=c*f/(uSpread*uSpread*.6+.4);
  #include <fog_vertex>
}`;
const glowFrag = /* glsl */`
varying vec2 vQ; varying vec3 vCol;
#include <common>
#include <fog_pars_fragment>
vec3 fxFog(vec3 c){ gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  return gl_FragColor.rgb; }
void main(){
  float r2=dot(vQ,vQ); if(r2>1.) discard;
  float g=(exp(-r2*34.)+.07*exp(-r2*6.5))*(1.-r2);
  float streak=exp(-abs(vQ.y)*38.)*exp(-vQ.x*vQ.x*3.5)*.08;
  vec3 col=vCol*(g+streak);
  gl_FragColor=vec4(max(fxFog(col)-fxFog(vec3(0.)),0.),0.);
}`;

const beamVert = /* glsl */`
varying vec3 vW;
#include <common>
#include <fog_pars_vertex>
void main(){
  vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz;
  vec3 transformed=position;
  vec4 mvPosition=viewMatrix*w;
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`;
const beamFrag = /* glsl */`
uniform vec3 uApex,uAxis,uCamFwd,uDrift,uUp,uLeft; uniform float uCos2,uLen,uInside,uDens,uNoise,uAuxK; uniform vec4 uPlane;
uniform vec4 uSpotPos[3],uSpotDir[3]; uniform vec3 uSpotCol[3]; uniform vec2 uSpotCone[3];
varying vec3 vW;
#include <common>
#include <fog_pars_fragment>
${NOISE}
${DEPTH_PARS}
float hg(float c,float g){return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5);}
void main(){
  if((uInside>.5)==gl_FrontFacing) discard;
  vec3 ro=cameraPosition, rd=vW-ro; float tHit=length(rd); rd/=tHit;
  float t0=tHit, t1;
  if(uInside>.5){t0=.3; t1=tHit;}
  else{
    vec3 co=ro-uApex; float dv=dot(rd,uAxis), cv=dot(co,uAxis);
    float A=dv*dv-uCos2, B=2.*(dv*cv-dot(rd,co)*uCos2), C=cv*cv-dot(co,co)*uCos2;
    t1=t0+uLen;
    float disc=B*B-4.*A*C;
    if(disc>0.&&abs(A)>1e-6){
      float sq=sqrt(disc), r1=(-B-sq)/(2.*A), r2=(-B+sq)/(2.*A);
      if(r1>t0+.05&&cv+dv*r1>0.) t1=min(t1,r1);
      if(r2>t0+.05&&cv+dv*r2>0.) t1=min(t1,r2);
    }
    if(abs(dv)>1e-4){float tp=(uLen-cv)/dv; if(tp>t0+.05) t1=min(t1,tp);}
  }
  float dn=dot(uPlane.xyz,rd);
  if(dn<-1e-4){float tg=(uPlane.w-dot(uPlane.xyz,ro))/dn; if(tg>0.) t1=min(t1,tg);}
  #ifdef USE_DEPTH
  t1=min(t1,fxSceneZ()/max(dot(rd,uCamFwd),.05));
  #endif
  if(t1<=t0+.05) discard;
  float step_=(t1-t0)/float(STEPS);
  float jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 sum=vec3(0.);
  for(int i=0;i<STEPS;i++){
    vec3 x=ro+rd*(t0+step_*(float(i)+jit));
    vec3 E=vec3(0.);
    for(int k=0;k<3;k++){
      vec3 L=x-uSpotPos[k].xyz; float d=length(L); if(d>uSpotPos[k].w) continue; L/=max(d,1e-3);
      float c=dot(L,uSpotDir[k].xyz); if(c<.5) continue;
      float az=dot(L,uLeft)/c, el=dot(L,uUp)/c+(k==2?.012:.021);
      float shape=k==2 ? uAuxK*exp(-az*az/.012-el*el/.006) : exp(-az*az/.085)*exp(-max(-el,0.)*max(-el,0.)/.03)*(1.-.88*smoothstep(-.02,.06,el));
      if(shape<.004) continue;
      float w=clamp(1.-pow(d/uSpotPos[k].w,4.),0.,1.);
      float cth=-dot(L,rd);
      float ph=mix(hg(cth,.62),hg(cth,-.2),.55);
      E+=uSpotCol[k]*(shape*ph*w*w*smoothstep(.6,6.,d)/max(pow(d,uSpotDir[k].w),22.));
    }
    float dens=1.+uNoise*(fxN3(x*.55+uDrift)+.5*fxN3(x*1.9+uDrift*2.3)-.75)*1.7;
    float ground=1.+.7*exp(-max(dot(uPlane.xyz,x)-uPlane.w,0.)*1.4);
    sum+=E*(max(dens,0.)*ground);
  }
  vec3 col=sum*step_*uDens*smoothstep(0.,1.5,uLen-dot(ro+rd*t0-uApex,uAxis));
  col*=1.-smoothstep(uLen*.45,uLen,dot(ro+rd*(t0+(t1-t0)*.5)-uApex,uAxis));
  col+=(jit-.5)*.0015*step(.0015,col.g);
  vec3 a=col; gl_FragColor=vec4(a,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef USE_FOG
  vec3 lit=gl_FragColor.rgb;
  #include <fog_fragment>
  vec3 f1=gl_FragColor.rgb; gl_FragColor=vec4(0.,0.,0.,1.);
  {
    #include <fog_fragment>
  }
  gl_FragColor.rgb=max(f1-gl_FragColor.rgb,0.);
  #endif
}`;

export function makeLamps(ctx, lit, shared) {
  const {scene, env} = ctx;
  const q = ctx.quality;
  const lowCookie = makeCookie({halfAngle: MAIN_HALF, pitch: MAIN_PITCH, low: true});
  const auxCookie = makeCookie({halfAngle: AUX_HALF, pitch: AUX_PITCH, low: false});
  const mk = (intensity, dist, angle, pen, decay, map) => {
    const l = new THREE.SpotLight(0xffe9c8, 0, dist, angle, pen, decay);
    l.map = map; l.userData.full = intensity * LAMP_POWER * (ctx.mods.sky?.headlightCandela ?? 2400);
    l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = .6; l.shadow.camera.far = 90; l.shadow.bias = -.0006; l.shadow.normalBias = .03;
    scene.add(l, l.target);
    return l;
  };
  // main lamps: inverse-square; the long-range pod falls off a little slower so it reaches without glaring up close
  const spots = [mk(MAIN_I, 240, MAIN_HALF, .35, 2, lowCookie), mk(MAIN_I, 240, MAIN_HALF, .35, 2, lowCookie), mk(AUX_I, 340, AUX_HALF, .6, 1.68, auxCookie)];
  spots[2].color.set(0xfff0dc);
  const shadowsOn = () => ctx.quality === 'ultra';
  spots[0].castShadow = spots[1].castShadow = shadowsOn();
  const rear = new THREE.PointLight(0xff1c08, 0, 4.2, 2);
  scene.add(rear);
  // stray light from the lenses and off the road: the first metres around the nose are never pitch black
  const spill = new THREE.PointLight(0xffe2bd, 0, 26, 1.55); scene.add(spill);

  // ---- glows
  const gu = {
    uGP: {value: Array.from({length: GLOWS}, () => new THREE.Vector4())},
    uGD: {value: Array.from({length: GLOWS}, () => new THREE.Vector4())},
    uGC: {value: Array.from({length: GLOWS}, () => new THREE.Color(0, 0, 0))},
    uSpread: {value: 1},
  };
  const gg = new THREE.BufferGeometry();
  {
    const pos = [], idx = [], ai = [];
    for (let i = 0; i < GLOWS; i++) {
      pos.push(-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0); ai.push(i, i, i, i);
      const b = i * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    gg.setAttribute('aIdx', new THREE.Float32BufferAttribute(ai, 1));
    gg.setIndex(idx);
  }
  const glowMat = fogShader({vertexShader: glowVert, fragmentShader: glowFrag, ...ADDITIVE, name: 'fx-glow'}, gu);
  Object.assign(glowMat.uniforms, gu);
  const glows = new THREE.Mesh(gg, glowMat);
  glows.frustumCulled = false; glows.renderOrder = 30; glows.name = 'fx-glow';
  scene.add(glows);

  // ---- volumetric beam: one bounding cone, ray-marched against the three spot lights
  const beamLen = 46, beamHalf = .5;
  const cone = new THREE.ConeGeometry(Math.tan(beamHalf) * beamLen, beamLen, 32, 1, false);
  cone.translate(0, -beamLen / 2, 0); cone.rotateX(-Math.PI / 2); // apex at origin, opening towards +Z
  const bu = {
    uApex: {value: new THREE.Vector3()}, uAxis: {value: new THREE.Vector3(0, 0, 1)}, uCamFwd: {value: new THREE.Vector3()},
    uUp: {value: new THREE.Vector3(0, 1, 0)}, uLeft: {value: new THREE.Vector3(1, 0, 0)}, uAuxK: {value: 1},
    uDrift: {value: new THREE.Vector3()}, uCos2: {value: Math.cos(beamHalf) ** 2}, uLen: {value: beamLen}, uInside: {value: 0},
    uDens: {value: 0}, uNoise: {value: .5}, uPlane: {value: new THREE.Vector4(0, 1, 0, -1e5)},
    uDepth: {value: null}, uDepthPrm: {value: new THREE.Vector4()},
  };
  const beamMat = fogShader({
    vertexShader: beamVert, fragmentShader: beamFrag, ...ADDITIVE, side: THREE.DoubleSide, name: 'fx-beam',
    defines: {STEPS: q === 'low' ? 8 : q === 'medium' ? 11 : q === 'high' ? 14 : 20},
  }, bu);
  Object.assign(beamMat.uniforms, bu, {uSpotPos: lit.u.uSpotPos, uSpotDir: lit.u.uSpotDir, uSpotCol: lit.u.uSpotCol, uSpotCone: lit.u.uSpotCone});
  beamMat.forceSinglePass = true;
  const beam = new THREE.Mesh(cone, beamMat);
  beam.frustumCulled = false; beam.renderOrder = 26; beam.visible = false; beam.name = 'fx-beam';
  scene.add(beam);

  // ---- auxiliary lamp pod, sat on the bonnet of whatever car is loaded
  const podDark = new THREE.MeshStandardMaterial({color: 0x0b0b0d, roughness: .42, metalness: .55});
  const podMetal = new THREE.MeshStandardMaterial({color: 0x505660, roughness: .36, metalness: .72});
  const lens = new THREE.MeshStandardMaterial({color: 0x9aa4ad, roughness: .08, metalness: .9, emissive: 0xfff4e0, emissiveIntensity: 0});
  const podLocal = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let pod = null, visual = null;
  const anchors = {
    head: [new THREE.Vector3(.6, .2, 1.95), new THREE.Vector3(-.6, .2, 1.95)],
    tail: [new THREE.Vector3(.62, .3, -1.95), new THREE.Vector3(-.62, .3, -1.95)],
    exhaust: [new THREE.Vector3(-.5, -.15, -2)],
    aux: new THREE.Vector3(0, .3, 1.9),
  };

  function disposePod() {
    if (!pod) return;
    pod.removeFromParent();
    pod.traverse(o => o.geometry?.dispose());
    pod = null;
  }

  function surfaceHeight(root, x, z, fallback) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 4, z).applyMatrix4(root.matrixWorld), new THREE.Vector3(0, -1, 0).transformDirection(root.matrixWorld), 0, 8);
    const hit = ray.intersectObject(root, true).find(h => h.object.isMesh);
    return hit ? root.worldToLocal(hit.point.clone()).y : fallback;
  }

  function setCar(v, spec) {
    disposePod(); visual = v;
    const a = v?.anchors || {}, W = spec?.W ?? 1.8, L = spec?.L ?? 4, cg = spec?.cgH ?? .45;
    const pick = (list, fb) => { if (!list || !list.length) return fb; return list; };
    const hl = pick(a.headlights, [new THREE.Vector3(W * .33, .66 - cg, L / 2 - .08), new THREE.Vector3(-W * .33, .66 - cg, L / 2 - .08)]);
    // left (+x) and right outermost lamps
    const srt = [...hl].sort((p, r) => r.x - p.x);
    anchors.head[0].copy(srt[0]); anchors.head[1].copy(srt[srt.length - 1]);
    const tl = pick(a.taillights, [new THREE.Vector3(W * .36, .78 - cg, -L / 2 + .02), new THREE.Vector3(-W * .36, .78 - cg, -L / 2 + .02)]);
    const st = [...tl].sort((p, r) => r.x - p.x);
    anchors.tail[0].copy(st[0]); anchors.tail[1].copy(st[st.length - 1]);
    anchors.exhaust = pick(a.exhaust, [new THREE.Vector3(spec?.exhaust === 'left' ? .5 : -.5, .3 - cg, -L / 2)]).map(p => p.clone());
    const zPod = Math.min(anchors.head[0].z, L / 2) - .2;
    anchors.aux.set(0, .8 - cg, zPod);
    if (!v?.root) return;
    v.root.updateMatrixWorld(true);
    const xs = [-.42, -.145, .145, .42];
    const hSurf = xs.map(x => surfaceHeight(v.root, x, zPod, .72 - cg));
    const hRear = xs.map(x => surfaceHeight(v.root, x, zPod - .14, .74 - cg));
    let top = -1e9;
    for (const h of hSurf) top = Math.max(top, h);
    top = Math.min(top, 1.0 - cg);
    const y = top + .082;
    const bodies = [], metal = [], lenses = [];
    xs.forEach((x, i) => {
      const r = i === 1 || i === 2 ? .108 : .092;
      const h0 = Math.min(hSurf[i], y - r - .015);
      const can = new THREE.CylinderGeometry(r, r * .72, .11, 24, 1, false); can.rotateX(Math.PI / 2); can.translate(x, y, zPod);
      const rim = new THREE.TorusGeometry(r * .93, r * .085, 8, 28); rim.translate(x, y, zPod + .056);
      const disc = new THREE.CircleGeometry(r * .9, 24); disc.translate(x, y, zPod + .058);
      // vertical pedestal leg down into the actual bonnet surface so lamps never float
      const legH = Math.max(.04, (y - r * .55) - (h0 - .015));
      const stem = new THREE.BoxGeometry(.032, legH, .036); stem.translate(x, h0 - .015 + legH * .5, zPod - .018);
      // moulded rear fairing wedge connecting lamp bucket back onto the bonnet (clearly visible from cockpit)
      const backH = Math.max(.05, (y + r * .25) - (hRear[i] - .015));
      const shroud = new THREE.BoxGeometry(r * 1.62, backH, .14); shroud.rotateX(.36); shroud.translate(x, hRear[i] + backH * .42, zPod - .078);
      bodies.push(can, rim, shroud); metal.push(stem); lenses.push(disc);
      podLocal[i].set(x, y, zPod + .07);
    });
    // crossbar + twin diagonal rally stabilizer struts anchored onto the bonnet behind the pod
    const barY = Math.min(...hSurf) + .018;
    const bar = new THREE.BoxGeometry(1.02, .032, .09); bar.translate(0, Math.min(barY, y - .095), zPod - .03); metal.push(bar);
    for (const [sx, tx] of [[-.32, -.38], [.32, .38]]) {
      const a = new THREE.Vector3(sx, y + .04, zPod - .04), b = new THREE.Vector3(tx, surfaceHeight(v.root, tx, zPod - .24, top - .01) - .008, zPod - .24);
      const d = b.clone().sub(a), len = d.length();
      const strut = new THREE.CylinderGeometry(.011, .012, len, 8);
      strut.applyMatrix4(new THREE.Matrix4().compose(a.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, 1, 1)));
      const foot = new THREE.CylinderGeometry(.026, .028, .014, 10); foot.translate(b.x, b.y + .007, b.z);
      metal.push(strut, foot);
    }
    pod = new THREE.Group(); pod.name = 'fx-lamp-pod';
    const b = new THREE.Mesh(mergeGeometries(bodies), podDark), m = new THREE.Mesh(mergeGeometries(metal), podMetal), l = new THREE.Mesh(mergeGeometries(lenses), lens);
    b.castShadow = true; m.castShadow = true;
    bodies.forEach(g => g.dispose()); metal.forEach(g => g.dispose()); lenses.forEach(g => g.dispose());
    pod.add(b, m, l); pod.visible = false;
    v.root.add(pod);
    anchors.aux.set(0, y, zPod + .1);
  }

  // ---- state
  let on = false, level = 0, override = null, prevAuto = null, prevCarLights = null, autoChangedAt = -10, time = 0, flash = 0;
  let clear = 80, clearT = 0, clearTarget = 80;

  // distance to whatever the lamps would hit first (mountain wall, tunnel lining), so a wall a few metres
  // ahead does not burn out - the eye would have stopped down too
  function probeAhead(car) {
    if (car.tunnel) return 26;
    const x = car.pos.x, y = car.pos.y + .25, z = car.pos.z;
    for (let d = 5; d < 70; d *= 1.28) {
      const px = x + fwd.x * d, pz = z + fwd.z * d;
      if (ctx.world.heightAt(px, pz) > y + fwd.y * d + .15) return d;
    }
    return 80;
  }
  const fwd = new THREE.Vector3(), left = new THREE.Vector3(), up = new THREE.Vector3(), tmp = new THREE.Vector3(), dirW = new THREE.Vector3(), pa = new THREE.Vector3();

  const worldOf = (car, local, out) => out.copy(local).applyQuaternion(car.quat).add(car.pos);

  function wantAuto(car) {
    return env.night > .5 || env.sunDir.y < .085 || car.tunnel || env.inTunnel > .15 || env.fog > .35 || env.rain > .35 ||
      env.snowfall > .3 || env.dust > .35 || env.weather === 'storm' || env.weather === 'blizzard';
  }

  function glow(i, pos, size, color, k, dir, sharp) {
    gu.uGP.value[i].set(pos.x, pos.y, pos.z, size);
    gu.uGC.value[i].copy(color).multiplyScalar(k);
    if (dir) gu.uGD.value[i].set(dir.x, dir.y, dir.z, sharp); else gu.uGD.value[i].set(0, 0, 0, 0);
  }
  const WARM = new THREE.Color(1, .93, .8), RED = new THREE.Color(1, .055, .02), HOT = new THREE.Color(1, .32, .04), BACK = new THREE.Vector3();

  function update(dt, car, camera, medium) {
    time += dt;
    const auto = wantAuto(car);
    if (auto !== prevAuto) { prevAuto = auto; override = null; autoChangedAt = time; }
    if (prevCarLights === null) prevCarLights = car.lights;
    else if (car.lights !== prevCarLights) { prevCarLights = car.lights; if (time - autoChangedAt > 1) override = !on; }
    const want = override ?? (auto || car.lights);
    if (want !== on) { on = want; visual?.setLights?.(on); }
    level += ((on ? 1 : 0) - level) * Math.min(1, (dt || .016) * 14);
    if (level < .002) level = 0;

    fwd.set(0, 0, 1).applyQuaternion(car.quat); left.set(1, 0, 0).applyQuaternion(car.quat); up.set(0, 1, 0).applyQuaternion(car.quat);
    const dark = Math.max(0, Math.min(1, 1 - (env.sunDir.y - .02) * 7), env.inTunnel, car.tunnel ? 1 : 0);
    const gloom = Math.max(env.fog, env.rain * .7, env.snowfall, env.dust);
    const broken = car.damage ? Math.max(0, Math.min(1, car.damage.lights || 0)) : 0;
    clearT -= dt;
    if (clearT <= 0) { clearT = .08; clearTarget = probeAhead(car); }
    clear += (clearTarget - clear) * Math.min(1, dt * (clearTarget < clear ? 9 : 3));
    const nearMain = Math.max(.4, Math.min(1, clear / 22)), nearAux = Math.max(.12, Math.min(1, (clear - 6) / 40));
    // in daylight the lamps are on but barely register on surfaces
    const day = .16 + .84 * Math.max(dark, gloom * .45);

    for (let i = 0; i < 2; i++) {
      const l = spots[i], side = i ? -1 : 1;
      worldOf(car, anchors.head[i], l.position).addScaledVector(fwd, .06);
      dirW.copy(fwd).addScaledVector(left, side * .018).addScaledVector(up, -MAIN_PITCH).normalize();
      l.target.position.copy(l.position).addScaledVector(dirW, 20);
      l.intensity = l.userData.full * level * (1 - broken * (i ? .9 : .5)) * day * nearMain;
    }
    worldOf(car, anchors.head[0], spill.position).add(worldOf(car, anchors.head[1], dirW)).multiplyScalar(.5).addScaledVector(fwd, 1.5).addScaledVector(up, .55); spill.intensity = 7.5 * level * Math.max(dark, gloom * .3) * (1 - broken * .6);
    const aux = spots[2];
    const auxOn = level * Math.max(0, Math.min(1, dark * 1.4 - .2)) * (1 - broken * .7);
    worldOf(car, anchors.aux, aux.position).addScaledVector(fwd, .08);
    dirW.copy(fwd).addScaledVector(up, -AUX_PITCH).normalize();
    aux.target.position.copy(aux.position).addScaledVector(dirW, 40);
    aux.intensity = aux.userData.full * auxOn * nearAux * (1 - Math.min(.75, env.fog * .9 + env.snowfall * .5 + env.dust * .6));
    for (const l of spots) l.target.updateMatrixWorld();

    if (pod) { pod.visible = auxOn > .02 || (on && dark > .55); }
    lens.emissiveIntensity = auxOn * 9;

    // head glows (visible from the front) + pod
    for (let i = 0; i < 2; i++) {
      worldOf(car, anchors.head[i], pa).addScaledVector(fwd, .07);
      glow(i, pa, .85, WARM, level * (1.6 + 4.5 * dark) * (1 - broken), fwd, 5);
    }
    for (let i = 0; i < 4; i++) {
      if (pod) { worldOf(car, podLocal[i], pa); glow(2 + i, pa, .62, WARM, auxOn * 5, fwd, 6); }
      else glow(2 + i, pa, 0, WARM, 0);
    }
    // tail / brake
    const braking = car.brake > .08 || car.handbrake > .3;
    BACK.copy(fwd).negate();
    for (let i = 0; i < 2; i++) {
      worldOf(car, anchors.tail[i], pa).addScaledVector(fwd, -.05);
      const k = (braking ? .75 + .72 * dark : 0) + level * (.14 + .32 * dark);
      glow(6 + i, pa, braking ? .34 : .24, RED, k * (1 - broken * .6), BACK, 2.2);
    }
    // hot brake discs haze
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i], hot = Math.max(0, Math.min(1, (w.brakeTemp - 420) / 350));
      if (hot > 0) {
        pa.copy(w.pos).addScaledVector(left, i % 2 ? -.12 : .12);
        dirW.copy(left).multiplyScalar(i % 2 ? -1 : 1);
        glow(8 + i, pa, .34, HOT, hot * (.5 + 1.4 * dark), dirW, 1.3);
      } else glow(8 + i, w.pos, 0, HOT, 0);
    }
    gu.uSpread.value = 1 + env.fog * 2.2 + env.snowfall * .9 + env.rain * .6 + env.dust * 1.2;

    // rear light: subtle tail spill directly behind bumper (keeps bodywork and roadside neutral), plus bright exhaust flash
    flash = Math.max(0, flash - dt * 11);
    pa.set(0, -.04, anchors.tail[0].z - .55);
    worldOf(car, pa, rear.position);
    const tailI = level * (.004 * dark) + (braking ? .022 + .014 * dark : 0);
    if (flash > .01) {
      worldOf(car, anchors.exhaust[0], rear.position).addScaledVector(fwd, -.25);
      const inside = ctx.mods?.vehicle?.cameraMode === 'cockpit'; // the light has no shadow: from the seat it would flood the cabin through the bulkhead
      rear.distance = 8;
      rear.color.setRGB(1, .45, .12); rear.intensity = 26 * flash * (inside ? .02 : 1) + tailI;
    } else { rear.distance = 4.2; rear.color.copy(RED); rear.intensity = tailI; }

    // beams
    const dens = .000016 * dark + env.fog * .0017 + env.dust * .0009 + env.rain * .00026 + env.snowfall * .00075 + env.inTunnel * .00004 + medium * .02;
    // from the driver's seat you look along the beam, not across it: far less of the haze shows
    const scatter = dens * level * (.1 + .9 * dark) * (ctx.mods?.vehicle?.cameraMode === 'cockpit' ? .3 : 1);
    beam.visible = scatter > 9e-6;
    if (beam.visible) {
      bu.uApex.value.copy(spots[0].position).add(spots[1].position).multiplyScalar(.5).addScaledVector(fwd, -1.1);
      bu.uAxis.value.copy(fwd).addScaledVector(up, -MAIN_PITCH).normalize();
      bu.uUp.value.copy(up); bu.uLeft.value.copy(left);
      beam.position.copy(bu.uApex.value);
      beam.quaternion.setFromUnitVectors(tmp.set(0, 0, 1), bu.uAxis.value);
      beam.updateMatrixWorld();
      camera.getWorldDirection(bu.uCamFwd.value);
      tmp.subVectors(camera.position, bu.uApex.value);
      const along = tmp.dot(bu.uAxis.value), inside = along > 0 && along < beamLen && along / (tmp.length() || 1) > Math.cos(beamHalf + .03);
      bu.uInside.value = inside ? 1 : 0;
      beamMat.depthTest = !inside;
      bu.uDens.value = scatter;
      bu.uNoise.value = Math.min(.9, .25 + env.fog * .3 + env.dust * .5 + env.snowfall * .4 + medium * 20);
      bu.uAuxK.value = auxOn > .05 ? 1 : 0;
      bu.uDrift.value.x -= (env.wind.x * .35 + car.vel.x * .02) * dt; bu.uDrift.value.z -= (env.wind.y * .35 + car.vel.z * .02) * dt;
      bu.uDrift.value.y += (env.snowfall * .7 + env.rain * 2.5) * dt;
      // ground plane under the car from the contact points
      let cx = 0, cy = 0, cz = 0;
      for (const w of car.wheels) { cx += w.contactPos.x; cy += w.contactPos.y; cz += w.contactPos.z; }
      cx /= 4; cy /= 4; cz /= 4;
      bu.uPlane.value.set(up.x, up.y, up.z, up.x * cx + up.y * cy + up.z * cz - .05);
    }
  }

  return {
    spots, rear, anchors, beam, beamMat, glows, setCar,
    update,
    flash(v) { flash = Math.min(1.4, Math.max(flash, v)); },
    applyQuality() { spots[0].castShadow = spots[1].castShadow = shadowsOn(); },
    get on() { return on; }, get level() { return level; },
    setOverride(v) { override = v; },
  };
}
