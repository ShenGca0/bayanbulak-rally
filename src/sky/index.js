// SKY: solar/lunar time of day, physically based atmosphere and clouds, weather, global fog + cascaded shadows
// (see shared.js: installed at import time), image based lighting and the post chain that owns the final frame.
import * as THREE from 'three';
import { G, setTunnel, sunMapRT } from './shared.js';
import { solve } from './astro.js';
import { Atmosphere, transmittance } from './atmo.js';
import { makeNoise } from './noise.js';
import { Dome } from './dome.js';
import { KeyLight, SunMap } from './shadows.js';
import { Weather } from './weather.js';
import { WATER } from '../cars/water.js';
import { Post } from './post.js';
import { GpuTimer } from './gputimer.js';
import { Bolt } from './bolt.js';
import { clamp, lerp, smoothstep } from '../core/noise.js';
import { SSR } from '../core/env.js';

const DEG = 180 / Math.PI, E0 = 6.2;
const SHADOWS = { low: [[26, 140], 1024], medium: [[20, 80, 260], 1024], high: [[16, 68, 280], 1280], ultra: [[14, 48, 170, 560], 2048] };
const lum = v => v.x * .2126 + v.y * .7152 + v.z * .0722;

export async function create(ctx) {
  const { renderer, scene, camera, env, bus, world } = ctx;
  setTunnel(world);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false; // __game.info() then reports the whole frame

  const timer = new GpuTimer(renderer);
  const noise = makeNoise(renderer);
  const cover = { tNoise: { value: noise.n2 }, uCloudP: { value: new THREE.Vector4(.2, 0, 1750, 560) }, uWindOff: { value: new THREE.Vector2(3100, -1700) } };
  const atmo = new Atmosphere(renderer);
  const dome = new Dome(renderer, scene, camera, noise, atmo.texture, cover);
  const sunMap = new SunMap(renderer, world, cover);
  const post = new Post(renderer, ctx.quality, timer);
  const weather = new Weather(env, bus);
  const bolt = new Bolt(scene);

  const sun = new KeyLight(); scene.add(sun);
  scene.fog = new THREE.Fog(0x9db3cd, 400, 24000); // enables USE_FOG; also the fallback for foreign shaders
  scene.background = null;

  // scratch (no per-frame allocation)
  const astro = { sun: new THREE.Vector3(), moon: new THREE.Vector3(), moonIllum: .8, eq: new THREE.Matrix3() };
  const camPos = new THREE.Vector3(), keyDir = new THREE.Vector3(), sunE = new THREE.Vector3(), moonE = new THREE.Vector3(), keyE = new THREE.Vector3();
  const amb = new THREE.Vector3(), air = new THREE.Vector3(), tmp = new THREE.Vector3(), fogTint = new THREE.Vector3();
  const tr = [0, 0, 0], shaftColor = new THREE.Vector3(1, .9, .7);
  const state = { reset: true, dt: 1 / 60, adaptDt: 1 / 60, adaptUp: 1, adaptDown: 2.2, exposure: 1, key: .16, bloom: .05, shaft: 0, sunDir: astro.sun, shaftColor, car: null, box: new THREE.Vector4(), speed: 0, mb: 1 };
  const groundAt = (x, z) => world.heightAt(x, z);
  let lastHour = -99, instant = true, envAge = 99, qualityDone = '', camMode = 'chase', rainL = 0, snowL = 0, mudL = 0;
  const envKey = new Float32Array(10), envNow = new Float32Array(10);
  bus.on('camera', e => { camMode = e && e.mode || camMode; });
  bus.on('reset', () => { state.reset = true; mudL = 0; });

  function applyQuality() {
    const q = SHADOWS[ctx.quality] ? ctx.quality : 'high';
    if (q === qualityDone) return;
    qualityDone = q;
    sun.shadow.configure(SHADOWS[q][0], SHADOWS[q][1]);
    if (post.setQuality(q)) resizeSky();
  }
  function resizeSky() { dome.setSize(post.w, post.h, post.q.sky, post.q.steps); }
  function setSize(w, h, pixelRatio) {
    const s = renderer.getDrawingBufferSize(tmp2);
    post.setSize(s.x, s.y); resizeSky(); state.reset = true;
  }
  const tmp2 = new THREE.Vector2();

  function lighting(dt) {
    const p = weather.p;
    solve(env.day, env.hour, astro);
    camPos.setFromMatrixPosition(camera.matrixWorld);
    const el = Math.asin(clamp(astro.sun.y, -1, 1)) * DEG, elM = Math.asin(clamp(astro.moon.y, -1, 1)) * DEG;
    const cloud = p.cloud, strat = p.strat, dark = p.dark, fog = p.fog, dust = p.dust, rain = p.rain, snow = p.snowfall;
    const night = 1 - smoothstep(-12, 2, el);
    const bliz = smoothstep(.62, 1, snow);
    env.sunDir.copy(astro.sun); env.moonDir.copy(astro.moon); env.night = night;
    const alt = Math.max(.3, (camPos.y + 2500) / 1000);
    const turb = 1 + dust * 7 + rain * .7 + fog * .5 + strat * .35 + snow * .4;

    // ---- direct light
    const overcast = smoothstep(.5, .99, cloud) * (.55 + .45 * strat);
    const directK = (1 - overcast * (.9 + .08 * dark)) * (1 - dust * .6) * (1 - bliz * .7) * (1 - fog * .12);
    transmittance(alt, Math.max(astro.sun.y, -.028), 1 + dust * 2 + rain * .3, tr);
    const golden = Math.exp(-(((el - 4) / 7) ** 2)) * smoothstep(-2.5, 2.5, el);
    // the real sky loses ~0.4 decades of light per degree below the horizon; keep part of that so civil and
    // nautical twilight stay readable for their full hour and more, then hand over to the night floor
    const twGain = lerp(Math.pow(10, .28 * clamp(-el - .2, 0, 9)), 1, smoothstep(-12, -17, el));
    const dusk = smoothstep(4, -1.5, el) * (1 - smoothstep(-9, -13, el));
    const sunGate = smoothstep(-3.4, .4, el);
    sunE.set(tr[0], tr[1], tr[2]).multiplyScalar(E0 * sunGate * directK * (1 + .45 * golden));
    sunE.y *= lerp(1, .74, dust); sunE.z *= lerp(1, .45, dust);
    sunE.y *= 1 - .05 * golden; sunE.z *= 1 - .12 * golden;
    const moonGate = smoothstep(-2, 9, elM) * (1 - smoothstep(-7.5, -3.65, el));
    const skyglow = 1 - smoothstep(-7.5, -3.65, el); moonE.set(.56, .7, 1).multiplyScalar((.26 + .30 * astro.moonIllum) * Math.max(moonGate, .42 * skyglow) * (1 - overcast * .8) * (1 - dust * .6) * (1 - bliz * .6));
    const useSun = el > -3.6;
    keyDir.copy(useSun ? astro.sun : astro.moon); if (!useSun && keyDir.y < .42) { keyDir.y = .42; keyDir.normalize(); } // starlight from above when the moon is down
    if (keyDir.y < .045) { keyDir.y = .045; keyDir.normalize(); }
    keyE.copy(useSun ? sunE : moonE);
    const ki = Math.max(keyE.x, keyE.y, keyE.z, 1e-5);
    env.sunColor.setRGB(keyE.x / ki, keyE.y / ki, keyE.z / ki); env.sunIntensity = ki;
    sun.color.copy(env.sunColor); sun.intensity = ki; sun.position.copy(keyDir);
    sun.shadow.intensity = 1 - .35 * overcast;

    // ---- atmosphere LUTs
    const A = atmo.u;
    A.uTurb.value = turb; A.uAlt.value = alt;
    A.uSunDir.value.copy(astro.sun); A.uMoonDir.value.copy(astro.moon);
    A.uSunE.value.set(1, .97, .94).multiplyScalar(E0 * 1.5 * (1 - dust * .35) * (1 - dark * .55) * twGain);
    A.uMoonE.value.set(.55, .7, 1).multiplyScalar(.055 * (.3 + .7 * astro.moonIllum) * (1 - smoothstep(-8, 0, el)) * smoothstep(-6, 6, elM));
    atmo.update(instant);
    const P = atmo.probe;

    // ---- clouds
    const D = dome.u, cp = cover.uCloudP.value;
    cp.set(clamp(cloud, 0, 1), strat, lerp(1750, 1250, smoothstep(.55, 1, cloud) * (.4 + .6 * strat)) - dark * 120, lerp(1050, 760, strat) * lerp(.72, 1.12, smoothstep(.2, .55, cloud))); // fair weather: real cumulus with heaped tops over flat bases
    D.uDens.value = lerp(.021, .0085, strat) * (1 + dark * .5);
    D.uCirrus.value = p.cirrus * (1 - dust * .7) * (1 - fog * .3);
    D.uKeyDir.value.copy(keyDir);
    // irradiance from the clear sky above the deck, then greyed for stratiform cover
    amb.copy(P.irr).multiplyScalar(1 / Math.PI);
    const floorK = smoothstep(-2, -10, el);
    amb.x += .006 * floorK; amb.y += .0088 * floorK; amb.z += .0145 * floorK;
    const al = lum(amb);
    amb.lerp(tmp.set(al, al * 1.02, al * 1.08), strat * .85 + dark * .15);
    const sunOnDeck = strat * lum(sunE.set(tr[0], tr[1], tr[2]).multiplyScalar(E0 * sunGate)) * Math.max(astro.sun.y, .08) * .11; // light diffused through the sheet
    transmittance((cp.z + 2700) / 1000, Math.max(astro.sun.y, -.07), 1 + dust, tr);
    D.uSunCloud.value.set(tr[0], tr[1], tr[2]).multiplyScalar(E0 * .78 * smoothstep(-4.6, -.5, el) * (1 - dark * .82) * (1 - strat * .55) * (1 - dust * .5));
    transmittance(7.6, Math.max(astro.sun.y, -.09), 1, tr);
    D.uSunCirrus.value.set(tr[0], tr[1], tr[2]).multiplyScalar(E0 * .85 * smoothstep(-6.5, -2, el) * (1 - strat * .7));
    if (moonGate > 0) { tmp.copy(moonE).multiplyScalar(.14); D.uSunCloud.value.add(tmp); D.uSunCirrus.value.add(tmp); }
    D.uCloudAmb.value.copy(amb).multiplyScalar(1.12 * (1 - dark * .72));
    D.uCloudAmb.value.addScalar(sunOnDeck * (1 - dark * .8));
    D.uCloudBot.value.copy(D.uCloudAmb.value).multiplyScalar(lerp(lerp(.60, .82, strat), .62, dark));
    D.uTime.value += dt;

    // ---- aerial perspective
    const mie = 7e-6 * (1 + cloud * .6 + rain * 2 + snow * 2 + fog);
    const H = G.uSkyHaze.value;
    H.set(5.8e-6 * 1.7 + mie, 13.5e-6 * 1.7 + mie, 33.1e-6 * 1.55 + mie * 1.05, 1 / 2600);
    const greyK = clamp(strat * .9 + rain * .3 + bliz, 0, 1);
    const cg = tmp.copy(D.uCloudAmb.value).multiplyScalar(1.05);
    air.copy(P.anti).lerp(cg, greyK);
    air.x += .0016 * floorK; air.y += .0026 * floorK; air.z += .005 * floorK;
    air.lerp(tmp.set(.86, .94, 1.27).multiplyScalar(lum(air)), dusk * .7); // shade side of the dusk sky is blue, not red
    G.uSkyAir.value.set(air.x, air.y, air.z, 1);
    air.copy(P.sun).lerp(cg, greyK);
    air.x += .0016 * floorK; air.y += .0026 * floorK; air.z += .005 * floorK;
    G.uSkyAirSun.value.set(air.x, air.y, air.z, .66);
    if (dusk > 0) { tmp.set(.86, .94, 1.27).multiplyScalar(lum(air)); const v = G.uSkyAirSun.value, k = dusk * .4; v.x += (tmp.x - v.x) * k; v.y += (tmp.y - v.y) * k; v.z += (tmp.z - v.z) * k; }

    // ---- fog layers: valley fog (height based) + precipitation / dust (uniform)
    const h = env.hour, morning = smoothstep(3.6, 5.4, h) * (1 - smoothstep(7.2, 9.8, h));
    const haze = (.00006 + .00026 * morning) * (1 - cloud * .6) * (1 - rain);
    const dens = lerp(haze, .019, smoothstep(0, 1, fog));
    const top = lerp(115, 680, smoothstep(0, .6, fog)), fall = lerp(120, 140, smoothstep(0, .6, fog));
    const uni = rain * rain * .0021 + rain * .00018 + snow * .0011 + bliz * .03 + dust * .0036 + fog * fog * .0048 + fog * .0014 + strat * .000025;
    G.uSkyFog.value.set(dens, 1 / fall, top, uni);
    // fog radiance: ambient sky light + the (dimmed) key light scattering inside
    fogTint.set(.93, .97, 1.02);
    fogTint.lerp(tmp.set(.74, .82, .93), Math.min(1, rain * 1.2));
    fogTint.lerp(tmp.set(.98, 1.0, 1.05), Math.min(1, snow * 1.2));
    fogTint.lerp(tmp.set(1.18, .7, .34), dust);
    const kl = tmp.copy(keyE).multiplyScalar(Math.max(keyDir.y, .14) * .5);
    const fc = G.uSkyFogCol.value;
    const skyK = (1 - dark * .68) * (1 + strat * .1);
    fc.set((amb.x * Math.PI * skyK + kl.x) / Math.PI, (amb.y * Math.PI * skyK + kl.y) / Math.PI, (amb.z * Math.PI * skyK + kl.z) / Math.PI, 0);
    // fog scatters all wavelengths: pull the blue sky light toward grey
    const fl = fc.x * .2126 + fc.y * .7152 + fc.z * .0722;
    fc.x = lerp(fc.x, fl, .6) * fogTint.x; fc.y = lerp(fc.y, fl, .6) * fogTint.y; fc.z = lerp(fc.z, fl, .6) * fogTint.z;
    G.uSkyFogSun.value.set(keyE.x * fogTint.x, keyE.y * fogTint.y, keyE.z * fogTint.z, 0).multiplyScalar(.024 * (1 - strat * .6));
    G.uSkyKey.value.set(keyDir.x, keyDir.y, keyDir.z, 0);

    // ---- night sky floor, sun / moon / stars
    D.uNightSky.value.set(.0022, .0036, .0078).multiplyScalar(smoothstep(-3, -11, el) * (1 - strat * .55));
    const B = dome.bgU;
    B.uSunDir.value.copy(astro.sun);
    transmittance(alt, Math.max(astro.sun.y, 0), 1 + dust * 3, tr);
    B.uSunDisk.value.set(tr[0], tr[1], tr[2]).multiplyScalar(90 * smoothstep(-1.6, .3, el) * (1 - dust * .9) * (1 - dark));
    B.uMoonDir.value.copy(astro.moon);
    B.uMoonCol.value.set(.93, .95, 1).multiplyScalar(lerp(.16, .62, night) * smoothstep(-1, 3, elM) * (1 - dust * .9));
    B.uEq.value.copy(astro.eq);
    B.uStar.value = smoothstep(-5, -13, el) * (1 - dust) * (1 - fog * .5) * (1 - .45 * astro.moonIllum * smoothstep(-2, 18, elM));

    // ---- lightning
    const fl2 = weather.flash * (1 - env.inTunnel);
    env.lightning = Math.min(1, weather.flash);
    G.uSkyFlash.value.set(.55, .64, .95, 0).multiplyScalar(fl2 * 5);
    D.uBolt.value.set(0, 0, 0, 0);
    if (weather.bolt && weather.flash > 0) {
      const b = weather.bolt;
      D.uBolt.value.set(b.x, lerp(b.y1, b.y0, .85), b.z, weather.flash);
      fc.x += .05 * fl2; fc.y += .062 * fl2; fc.z += .095 * fl2;
      D.uCloudAmb.value.x += .25 * fl2; D.uCloudAmb.value.y += .3 * fl2; D.uCloudAmb.value.z += .45 * fl2;
    }
    bolt.update(weather.bolt, weather.flash, camera);

    // ---- shadows from terrain and clouds
    const s = sunMap.compose.uniforms;
    s.uKey.value.copy(keyDir);
    s.uShadow.value = smoothstep(.04, .3, cloud) * (1 - strat) * .82;
    s.uFogAtt.value.set(dens * .55, top);
    G.uSkyMapInfo.value.w = 1;
    sunMapDir.copy(useSun ? astro.sun : keyDir);

    // ---- ground colour for image based lighting
    const snowy = env.snowCover, floorSun = smoothstep(1, 18, el > -3.6 ? el : elM); // low sun never reaches the valley floor
    D.uDusk.value = dusk * (1 - strat);
    D.uSunXZ.value.set(astro.sun.x, astro.sun.z).normalize();
    D.uGround.value.set(lerp(.17, .68, snowy), lerp(.155, .72, snowy), lerp(.11, .8, snowy));
    D.uGround.value.x *= (keyE.x * Math.max(keyDir.y, .08) * .8 * floorSun + amb.x * Math.PI) / Math.PI;
    D.uGround.value.y *= (keyE.y * Math.max(keyDir.y, .08) * .8 * floorSun + amb.y * Math.PI) / Math.PI;
    D.uGround.value.z *= (keyE.z * Math.max(keyDir.y, .08) * .8 * floorSun + amb.z * Math.PI) / Math.PI;

    // ---- exposure, grade
    const illum = lum(keyE) * Math.max(keyDir.y, .22) + lum(amb) * Math.PI + .045;
    let ex = clamp(Math.pow(4.4 / illum, .4), .86, 3.1);
    ex *= 1 - dark * .34 - bliz * .12;
    const tun = env.inTunnel;
    { const c = env.showCol, k = env.show > .5 && c ? 1 : 0; G.uSkyShowA.value.set(c ? c[0] : 0, c ? c[1] : 0, c ? c[2] : 0, k); if (c) G.uSkyShowB.value.set(c[3], c[4], c[5], c[6]); }
    env.exposure = state.exposure = lerp(ex, 2.5 - .95 * (env.show || 0), tun * .92);
    state.key = lerp(lerp(.17, .045, night) * (1 - dark * .55) * (1 - strat * .12), .11 - .062 * (env.show || 0), tun);
    state.adaptUp = lerp(1.1, .55, tun); state.adaptDown = lerp(2.4, 1.5, tun);
    // light bounced between the slopes of the valley: modest lift at low sun so shaded cockpits stay rich
    const lowSun = smoothstep(34, 6, el) * smoothstep(-1, 6, el);
    scene.environmentIntensity = 1.15 + .30 * lowSun + .35 * dusk - .22 * strat;
    state.bloom = .065 + night * .04 + fog * .04 + rain * .04 + bliz * .03;
    state.shaft = sunGate * (1 - overcast) * (1 - tun) * (1 - dust * .5) * (.22 + .34 * golden + .2 * fog + .12 * morning);
    const sm = Math.max(sunE.x, 1e-4);
    shaftColor.set(1, tr[1] / Math.max(tr[0], 1e-4), tr[2] / Math.max(tr[0], 1e-4)).lerp(tmp.set(1, .93, .82), .25);

    const cu = post.cu, blue = dusk;
    cu.uTint.value.set(1, 1, 1);
    cu.uTint.value.lerp(tmp.set(1.1, 1.0, .87), lowSun * (1 - overcast));
    cu.uTint.value.lerp(tmp.set(.92, .96, 1.14), blue * .85);
    cu.uTint.value.lerp(tmp.set(.82, .98, 1.24), night * (1 - blue) * (1 - tun));
    cu.uTint.value.lerp(tmp.set(.95, .99, 1.05), Math.max(overcast, bliz) * .7);
    cu.uTint.value.lerp(tmp.set(1.08, .97, .84), dust * .7);
    cu.uSat.value = 1.3 - night * .55 * (1 - tun) - overcast * .16 - fog * .08 - bliz * .2;
    cu.uContrast.value = 1.13 - bliz * .08 - fog * .05;
    cu.uLift.value.set(.0018, .0035, .0085).multiplyScalar(night * (1 - tun));
    { const V = ctx.mods.vehicle, on = V && V.cameraMode === 'cockpit' && !(ctx.game && ctx.game.mode === 'photo') && ctx.car && ctx.camera.position.distanceToSquared(ctx.car.pos) < 4 ? 1 : 0; cu.uHelm.value = on; const hm = V && V.helmet; if (on && hm) cu.uHelmO.value.set(hm.x, hm.y); }
    cu.uVig.value = .24 + night * .08 + dark * .12;
  }
  const sunMapDir = new THREE.Vector3(0, 1, 0);

  function lens(dt) {
    const car = ctx.car, mode = (ctx.mods.vehicle && ctx.mods.vehicle.cameraMode) || camMode;
    const on = String(mode) === 'cockpit' ? 0 : 1 - smoothstep(0, .25, env.inTunnel);
    const sp = car ? Math.abs(car.speed) : 0;
    const rt = env.rain * on * (.55 + .45 * smoothstep(0, 30, sp));
    const st = env.snowfall * on * (.6 + .4 * smoothstep(0, 30, sp));
    let gravel = 0;
    if (car && car.wheels) for (const w of car.wheels) if (w.surf === 1 || w.surf === 2 || w.surf === 3) gravel += .25;
    const mt = on * clamp(gravel * smoothstep(10, 28, sp) * smoothstep(.2, .7, env.wetness) * .8 + env.dust * .18, 0, .8);
    const snap = state.reset || instant;
    const ease = (v, t, up, dn) => snap ? t : v + (t - v) * (1 - Math.exp(-dt * (t > v ? up : dn)));
    rainL = ease(rainL, rt, 1.2, on ? .5 : 3); snowL = ease(snowL, st, .8, on ? .6 : 3); mudL = ease(mudL, mt, .5, on ? .08 : 3);
    const cu = post.cu;
    cu.uRainL.value = rainL; cu.uSnowL.value = snowL; cu.uMudL.value = mudL; cu.uFlow.value = smoothstep(4, 42, sp);
    { const L = WATER.lens; if (state.reset || snap) L.wipeAll(); const e = { rain: rainL, snow: snowL, speed: sp, warm: .75, vib: WATER.vib, f: WATER.fCam.copy(WATER.fWorld).transformDirection(ctx.camera.matrixWorldInverse).multiplyScalar(WATER.fWorld.length() * .85) }; if (on > 0 || !L.empty) { if (L.empty && (rainL > .02 || snowL > .02)) WATER._warm(L, renderer, e); L.step(renderer, dt, e); } if (L.rt) cu.tLens.value = L.rt.texture; cu.uLens.value = L.rt && !L.empty ? on : 0; }
    cu.uFlowT.value = (cu.uFlowT.value + dt * (.1 + 1.6 * cu.uFlow.value)) % 512;
  }

  const api = {
    sun, timings: timer.timings, post, dome,
    /** motion blur strength, 0 = off, 1 = default (108 degree shutter); ctx.game.settings.motionBlur overrides it */
    motionBlur: 1,
    setMotionBlur(x) { api.motionBlur = clamp(+x || 0, 0, 1.5); },
    get envMap() { return dome.envMap; },
    /** last frame's picture at half resolution, linear HDR: water on the glass refracts it */
    get prevFrame() { return post.down && post.down[0] ? post.down[0].texture : null; },
    /** previous frame's linear view-space depth in metres (r channel, half resolution) for soft particles */
    get depthTexture() { return post.lin.texture; },
    uniforms: { uDepth: { value: post.lin.texture }, uDepthSize: { value: new THREE.Vector2(1, 1) }, uNear: { value: camera.near }, uFar: { value: camera.far } },
    softParticleGLSL: 'uniform sampler2D uDepth;uniform vec2 uDepthSize;float softFade(float viewDepth,float range){float z=texture2D(uDepth,gl_FragCoord.xy/uDepthSize).r;return clamp((z-viewDepth)/range,0.,1.);}',
    U: ctx.U,
    weather,
    /** nominal values for fx: headlight SpotLight intensity (candela, decay 2) that reads well at night exposure */
    headlightCandela: 2600,
    setWeather(name, now = false) { const ok = weather.set(name, now); if (ok && now) instant = true; return ok; },
    strike() { weather.strike(camPos, groundAt, cover.uCloudP.value.z); },
    setSize,
    /** synchronous read-back for tests only */
    debug() {
      const b = new Uint16Array(4); renderer.readRenderTargetPixels(post.expTarget, 0, 0, 1, 1, b);
      return { exposure: +THREE.DataUtils.fromHalfFloat(b[0]).toFixed(3), avgLum: +THREE.DataUtils.fromHalfFloat(b[1]).toFixed(4), base: +env.exposure.toFixed(3), sunI: +env.sunIntensity.toFixed(3), night: +env.night.toFixed(2), irr: atmo.probe.irr.toArray().map(x => +x.toFixed(3)), anti: atmo.probe.anti.toArray().map(x => +x.toFixed(3)), zen: atmo.probe.zenith.toArray().map(x => +x.toFixed(3)) };
    },
    update(dt) {
      applyQuality();
      if (dt > 0) env.hour = (env.hour + dt * env.timeScale / 3600) % 24;
      let jump = Math.abs(env.hour - lastHour); jump = Math.min(jump, 24 - jump);
      if (jump > .05 + dt * env.timeScale / 3600 * 2) instant = true;
      lastHour = env.hour;
      weather.update(dt, camPos.setFromMatrixPosition(camera.matrixWorld), smoothstep(-.02, .3, astro.sun.y), groundAt, cover.uCloudP.value.z);
      cover.uWindOff.value.x += env.wind.x * dt * 3.2; cover.uWindOff.value.y += env.wind.y * dt * 3.2;
      lighting(dt);
    },
    render(dt) {
      applyQuality();
      camera.updateMatrixWorld();
      renderer.info.reset();
      timer.poll();
      const s = renderer.getDrawingBufferSize(tmp2);
      if (s.x !== post.w || s.y !== post.h || !post.hdr) { post.setSize(s.x, s.y); resizeSky(); }
      api.uniforms.uDepthSize.value.set(post.w, post.h); api.uniforms.uNear.value = camera.near; api.uniforms.uFar.value = camera.far;

      // world-space sun map, sky, IBL
      timer.begin('sky');
      const el = Math.asin(clamp(env.sunDir.y, -1, 1)) * DEG;
      sunMap.update(sunMapDir, el > -3.6 ? 120 + Math.max(0, .6 - el) ** 2 * 120 : -1e4, instant || env.sunSync);
      dome.setCamera(camera);
      dome.renderSky(camera, ctx.mods.terrain?.lod?.mesh);
      envAge += dt;
      envNow[0] = env.sunDir.y; envNow[1] = env.cloud; envNow[2] = weather.p.strat; envNow[3] = env.fog; envNow[4] = env.dust;
      envNow[5] = env.rain; envNow[6] = env.snowfall; envNow[7] = env.snowCover; envNow[8] = weather.p.dark; envNow[9] = env.sunDir.x;
      let changed = false;
      for (let i = 0; i < 10; i++) if (Math.abs(envNow[i] - envKey[i]) > (i === 0 || i === 9 ? .006 : .025)) changed = true;
      const start = instant || (changed && envAge > 1.2) || envAge > 12;
      if (start) { envKey.set(envNow); envAge = 0; }
      dome.updateEnv(start, instant);
      if (dome.envMap && scene.environment !== dome.envMap) scene.environment = dome.envMap;
      timer.end();

      timer.begin('scene');
      if (post.ssrValid && !instant && !state.reset && post.down[0]) {
        SSR.uSsrCol.value = G.uSsrCol.value = post.down[0].texture; SSR.uSsrDepth.value = G.uSsrDepth.value = post.lin.texture;
        G.uSsrVP.value.copy(post.prevVP); G.uSsrV.value.copy(post.prevV);
        G.uSsrInfo.value.set(post.w, post.h, 0, ctx.quality === 'low' ? 0 : 1);
      } else G.uSsrInfo.value.w = 0;
      renderer.setRenderTarget(post.hdr); sun.shadow.drawing = renderer.shadowMap.autoUpdate;
      renderer.render(scene, camera);
      timer.end();

      // state for the post chain
      lens(Math.min(dt, .1));
      post.cu.uTime.value = (post.cu.uTime.value + dt) % 3600;
      const set = ctx.game && ctx.game.settings && ctx.game.settings.motionBlur;
      state.mb = set === undefined || set === null ? api.motionBlur : clamp(+set || 0, 0, 1.5);
      if (post.zone?.on) state.mb = 0;
      state.speed = ctx.car ? Math.abs(ctx.car.speed) : 0;
      state.dt = ctx.dt; state.adaptDt = Math.min(dt, .1); state.reset = state.reset || instant;
      const v = ctx.visual && ctx.visual.root, spec = ctx.car && ctx.car.spec;
      if (v && spec) { state.car = v; state.box.set(spec.W / 2 + .12, -spec.cgH + .05, spec.H - spec.cgH + .2, spec.L / 2 + .15); } else state.car = null;
      post.run(camera, state);
      renderer.setRenderTarget(null);
      state.reset = false; instant = false;
    },
  };
  applyQuality();
  setSize();
  api.update(0);
  return api;
}
