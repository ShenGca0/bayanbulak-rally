// CPU side of the lighting that particles see. Reads the sky module's sun light / environment map when present,
// falls back to env values and whatever hemisphere / ambient lights are in the scene.
import * as THREE from 'three';
import {hasSky} from './glsl.js';

export function makeLighting(ctx, lamps) {
  const {env, scene} = ctx;
  const u = {
    uSunDirW: {value: new THREE.Vector3(.4, .8, .2)}, uSunRad: {value: new THREE.Color()},
    uAmbUp: {value: new THREE.Color()}, uAmbDn: {value: new THREE.Color()},
    uEnvK: {value: 0}, uEnvLod: {value: 0}, uEnv: {value: null}, uFlash: {value: 0},
    uSpotPos: {value: [0, 1, 2].map(() => new THREE.Vector4(0, -9999, 0, 1))},
    uSpotDir: {value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 1, 2))},
    uSpotCol: {value: [0, 1, 2].map(() => new THREE.Color(0, 0, 0))},
    uSpotCone: {value: [0, 1, 2].map(() => new THREE.Vector2(.9, .95))},
    uRearPos: {value: new THREE.Vector3(0, -9999, 0)}, uRearCol: {value: new THREE.Color(0, 0, 0)}, uRearRange: {value: 10},
  };
  const defines = {};
  const mats = [];
  const sky3 = hasSky();
  const tmp = new THREE.Vector3(), ambLights = [];
  let scanT = 0, sunVis = 1, sunVisTarget = 1, visT = 0;

  function scan() {
    ambLights.length = 0;
    scene.traverse(o => { if (o.isHemisphereLight || o.isAmbientLight) ambLights.push(o); });
  }

  function findEnv() {
    const sky = ctx.mods.sky;
    const list = [scene.environment, sky?.envMap, sky?.envMap?.texture];
    for (const t of list) if (t && t.isPMREMTexture && t.mipmaps?.length) return t;
    return null;
  }

  // is the car in the shadow of a mountain? marched on the height field a few times a second
  function sunOcclusion(p) {
    const d = u.uSunDirW.value;
    if (d.y <= .01) return 1;
    let dist = 4, vis = 1;
    for (let i = 0; i < 14; i++) {
      const x = p.x + d.x * dist, z = p.z + d.z * dist, y = p.y + 1 + d.y * dist;
      const over = ctx.world.heightAt(x, z) - y;
      if (over > 0) { vis = Math.min(vis, Math.max(0, 1 - over / (1 + dist * .03))); if (vis <= 0) break; }
      dist *= 1.55;
    }
    return vis;
  }

  return {
    u, defines,
    /** register a material that includes LIGHT_PARS so it can pick up the environment map define */
    register(m) { Object.assign(m.defines, defines); mats.push(m); },
    get sunVis() { return sunVis; },
    update(dt) {
      scanT -= dt;
      if (scanT <= 0) { scan(); scanT = 2; }
      const night = env.sunDir.y < -.04;
      const dir = u.uSunDirW.value.copy(night ? env.moonDir : env.sunDir).normalize();
      const sun = ctx.mods.sky?.sun;
      const col = u.uSunRad.value;
      if (sun) col.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
      else col.copy(env.sunColor).multiplyScalar((night ? .05 : env.sunIntensity * Math.max(0, Math.min(1, env.sunDir.y * 6 + .3))) / Math.PI);
      visT -= dt;
      if (visT <= 0 && !sky3) { visT = .2; sunVisTarget = ctx.car ? sunOcclusion(ctx.car.pos) : 1; }
      sunVis += (sunVisTarget - sunVis) * Math.min(1, dt * 3);
      const inT = sky3 ? 0 : env.inTunnel;
      col.multiplyScalar((dir.y > 0 ? sunVis : .3) * (1 - inT));

      // ambient: sum of hemisphere/ambient lights (irradiance / PI = radiance of a white card) + env map
      const up = u.uAmbUp.value.setRGB(0, 0, 0), dn = u.uAmbDn.value.setRGB(0, 0, 0);
      for (const l of ambLights) {
        if (!l.visible) continue;
        const k = l.intensity / Math.PI;
        up.r += l.color.r * k; up.g += l.color.g * k; up.b += l.color.b * k;
        const g = l.groundColor || l.color;
        dn.r += g.r * k; dn.g += g.g * k; dn.b += g.b * k;
      }
      const e = findEnv();
      if (e) {
        if (!defines.USE_ENVAMB) { defines.USE_ENVAMB = ''; for (const m of mats) { m.defines.USE_ENVAMB = ''; m.needsUpdate = true; } }
        u.uEnv.value = e; u.uEnvLod.value = e.mipmaps.length - 1;
        u.uEnvK.value = (scene.environmentIntensity ?? 1) * (1 - inT * .85);
      } else u.uEnvK.value = 0;
      up.multiplyScalar(1 - inT * .7); dn.multiplyScalar(1 - inT * .7);
      if (inT > 0) { // warm white lamps in the tunnel, matching vault fixtures
        up.r += .175 * inT; up.g += .162 * inT; up.b += .142 * inT;
        dn.r += .088 * inT; dn.g += .081 * inT; dn.b += .071 * inT;
      }
      if (!e && !ambLights.length) {
        const day = Math.max(0, Math.min(1, env.sunDir.y * 4 + .25));
        up.setRGB(.3, .38, .5).multiplyScalar(.05 + day); dn.setRGB(.16, .14, .11).multiplyScalar(.05 + day);
      }
      u.uFlash.value = env.lightning * (1 - env.inTunnel);

      // mirror the real lamps into the particle uniforms
      for (let i = 0; i < 3; i++) {
        const l = lamps.spots[i];
        u.uSpotPos.value[i].set(l.position.x, l.position.y, l.position.z, l.distance || 200);
        tmp.subVectors(l.target.position, l.position).normalize();
        u.uSpotDir.value[i].set(tmp.x, tmp.y, tmp.z, l.decay);
        u.uSpotCol.value[i].copy(l.color).multiplyScalar(l.intensity);
        u.uSpotCone.value[i].set(Math.cos(l.angle), Math.cos(l.angle * (1 - l.penumbra)));
      }
      const r = lamps.rear;
      u.uRearPos.value.copy(r.position); u.uRearCol.value.copy(r.color).multiplyScalar(r.intensity * .28); u.uRearRange.value = r.distance || 10; // keep dust behind the car only faintly red
    },
  };
}
