// Nitrous turns the car into its Pop Space self on the spot; when the bottle closes, the drawing blows off from the nose to the tail
// and the real paint comes out from under it. The surface does this itself, so nothing else in the picture changes.
import * as THREE from 'three';
const U = { uPWm: { value: new THREE.Matrix4() }, uPW: { value: new THREE.Vector4(0, 9, 0, 0) }, uPWe: { value: 1 }, uPWi: { value: -9 }, uPWa: { value: new THREE.Color('#ff2f8e') }, uPWb: { value: new THREE.Color('#22d3ff') } };
const HEAD = `
uniform mat4 uPWm;uniform vec4 uPW;uniform float uPWe,uPWi;uniform vec3 uPWa,uPWb;float pwK=0.,pwF=9.;
float pwH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float pwN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(pwH(i),pwH(i+vec2(1,0)),f.x),mix(pwH(i+vec2(0,1)),pwH(i+vec2(1,1)),f.x),f.y);}
float pwDot(float s){vec2 q=mat2(.866,.5,-.5,.866)*gl_FragCoord.xy/s;return length(fract(q)-.5);}
void pwInit(vec3 vp){if(uPW.x<.5)return;vec3 L=(uPWm*vec4(vp,1.)).xyz;float t=floor(uPW.z*12.);
  float tn=(pwN(vec2(L.x*2.6+L.y*3.1,t*.7))-.5)*.62+(pwN(vec2(L.y*9.+t,L.x*8.))-.5)*.22;pwF=min(uPW.y-L.z,L.z-uPWi)+tn; // brush-torn fronts: uPWi runs ahead and draws, uPW.y follows and wipes
  pwK=step(pwDot(11.)*1.42,smoothstep(-.06,.62,pwF)*1.08);}
`;
const TAIL = `
if(pwK>.5){const vec3 W=vec3(.2126,.7152,.0722);vec3 N_=normalize(normal),V_=normalize(vViewPosition);float E=uPWe*1.25,lit=1.-exp(-dot(gl_FragColor.rgb,W)*E),al=dot(diffuseColor.rgb,W);
  float rel=clamp(lit/(1.-exp(-(al*.62+.05)*E)+.02),0.,1.6);
  vec3 c=diffuseColor.rgb;c=max(mix(vec3(al),c,1.55),0.);c=pow(c,vec3(.80));float mx=max(c.r,max(c.g,c.b));c=mix(c*1.12,c/max(mx,.001)*max(mx,.10),.4);
  float dk=1.-smoothstep(.05,.16,al); // black trim has no colour of its own: the way it faces picks one
  vec3 tc=N_.y>.36?uPWb:N_.x>.05?uPWa:vec3(.42,.16,.86);float td=1.-step(pwDot(13.)*1.42,clamp(rel*.62,.24,.82));vec3 trim=mix(tc*.62,vec3(.022,.014,.045),td);
  float d=pwDot(9.5),mid=1.-smoothstep(.62,.98,rel),dark=1.-smoothstep(.24,.44,rel);
  vec3 sh=c*mix(vec3(.46,.30,.72),uPWb*.55+.22,.25);
  c=mix(c,sh,step(d*1.42,mid*1.0));c=mix(c,c*vec3(.34,.24,.52),step(.5,dark));
  c=mix(c,trim,dk*.94);
  c=mix(c,vec3(1.,.98,.92),(1.-dk*.8)*step(1.30,rel)*step(d*1.5,smoothstep(1.28,1.55,rel)+.25)*.9);
  float nv=abs(dot(N_,V_)),ew=length(fwidth(N_));float ink=max(1.-smoothstep(.16,.32,nv),smoothstep(.30,.60,ew));
  c=mix(c,vec3(.010,.005,.022),ink);
  c=mix(c,vec3(1.,.93,.25),uPW.w*(1.-ink*.7));
  float b=1.-smoothstep(.10,.30,abs(pwF-.14));c=mix(c,mix(vec3(1.,.90,.0),uPWa,step(.13,pwF)),b*step(min(uPW.y,-uPWi),8.)); // hot rim where the drawing burns away
  gl_FragColor.rgb=-log(1.-clamp(c,0.,.965)*.97)/E;}
`;
/** every lit opaque material of a car gets the treatment before its first compile */
export function dress(visual, mats) {
  const seen = new Set(); visual.root.traverse(o => { for (const m of o.material ? [].concat(o.material) : []) {
    if (seen.has(m) || !m.isMeshStandardMaterial || m.transparent) continue; seen.add(m);
    const prev = m.onBeforeCompile, key = m.customProgramCacheKey(), pop = m.userData.popMap;
    m.onBeforeCompile = function (sh, r) {
      prev.call(this, sh, r); Object.assign(sh.uniforms, U); if (pop) sh.uniforms.uPWt = pop;
      let f = sh.fragmentShader.replace('#include <common>', () => '#include <common>\n' + (pop ? 'uniform sampler2D uPWt;' : '') + HEAD);
      const at = '#include <map_fragment>', init = '\npwInit(-vViewPosition);\n'; let ok = f.includes(at) && f.includes('#include <opaque_fragment>');
      if (ok) f = f.replace(at, () => init + at + (pop ? '\n#ifdef USE_MAP\nif(pwK>.5)diffuseColor.rgb=diffuse*texture2D(uPWt,vMapUv).rgb;\n#endif\n' : '')).replace('#include <opaque_fragment>', () => '#include <opaque_fragment>\n' + TAIL);
      else console.warn('[popwave] skipped', this.name || key); if (ok) sh.fragmentShader = f;
    };
    m.customProgramCacheKey = () => key + '+pw' + (pop ? 't' : ''); m.needsUpdate = true;
  } });
  return seen.size;
}
export function createWave(ctx) {
  const gp = new THREE.Vector3(), fd = new THREE.Vector3(); let rad = 0, st = 'off', t = 0, held = 0, L = 2.2, pend = false; const inv = new THREE.Matrix4(), W = U.uPW.value;
  ctx.bus.on('car', e => { L = e.spec.L / 2; st = 'off'; W.x = 0; });
  // a nitrous box: the drawing comes in over the nose, runs back over the body and is wiped off behind it
  ctx.bus.on('nitrobox', () => { if (ctx.game.settings?.comic === 'off' || st === 'hold') { W.w = Math.max(W.w, .6); return; } ctx.visual?.popPrep?.(); rad = 0; ctx.mods.fx?.comic?.zone?.patch(ctx.car.pos, 0); st = 'pass'; t = held = 0; W.x = 1; W.y = 9; W.w = 0; pend = false; });
  const start = () => { U.uPWi.value = -9; ctx.visual?.popPrep?.(); st = 'hold'; t = held = 0; W.x = 1; W.y = 9; W.w = 1; pend = false; };
  ctx.bus.on('nitro', e => { if (ctx.game.settings?.comic === 'off') return; if (e.on) start(); else pend = true; });
  ctx.bus.on('race', e => { if (e.phase === 'countdown') ctx.visual?.popPrep?.(); if (e.phase !== 'pause' && e.phase !== 'resume' && e.phase !== 'split' && e.phase !== 'go' && e.phase !== 'finish') { st = 'off'; W.x = 0; } });
  ctx.bus.on('reset', () => { st = 'off'; W.x = 0; pend = false; }); // put back on the road: in its own paint
  return {
    stop() { st = 'off'; W.x = 0; pend = false; }, get state() { return st; }, get front() { return W.y; }, start, U,
    update(dt) {
      const Z = ctx.mods.fx?.comic?.zone, car = ctx.car; if (st === 'off') { if (rad > 0) { rad = 0; Z?.patch(car.pos, 0); } return; } W.z += dt; W.w = Math.max(0, W.w - dt / .13); held += dt;
      if (st === 'hold' && pend && held > .45) { st = 'fade'; t = 0; pend = false; }
      if (st === 'pass') { t += dt; const a = Math.min(1, t / .5), z = Math.min(1, Math.max(0, (t - .62) / 1.0)); U.uPWi.value = a < 1 ? L + .5 - (2 * L + 1.4) * a * a * (3 - 2 * a) : -9; W.y = z > 0 ? L + .45 - (2 * L + 1.35) * z * z * (1.7 - .7 * z) : 9; if (z >= 1) { st = 'off'; W.x = 0; return; } }
      if (st === 'fade') { t += dt / 1.35; const k = t < 1 ? t * t * (1.7 - .7 * t) : 1; W.y = L + .45 - (2 * L + 1.35) * k; if (t >= 1) { st = 'off'; W.x = 0; return; } }
      W.x = ctx.mods.fx?.comic?.zone?.on ? 0 : 1; // inside Pop Space it is all drawn anyway
      // with nitrous the road under the car turns with it: bursts open, breathes, and is left behind as the paint comes back. A box only touches the car
      if (st !== 'pass') { const open = 1 - Math.exp(-held * 9) * Math.cos(held * 13), shut = st === 'fade' ? Math.max(0, 1 - t * 1.05) : 1; rad = 3.5 * open * shut * shut * (1 + .05 * Math.sin(W.z * 17));
      const w0 = car.wheels; gp.set(0, 0, 0); for (const w of w0) gp.addScaledVector(w.contactPos, .25); fd.set(0, 0, 1).applyQuaternion(car.quat); gp.addScaledVector(fd, st === 'fade' ? -t * 5 : -1.2); Z?.patch(gp, car.airborne ? 0 : Math.max(.01, rad), fd.x, fd.z); }
      const V = ctx.visual?.root; if (!V) return; V.updateMatrixWorld(); U.uPWm.value.copy(inv.copy(V.matrixWorld).invert()).multiply(ctx.camera.matrixWorld); U.uPWe.value = Math.max(.05, ctx.env.exposure || 1);
    },
  };
}
