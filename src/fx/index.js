// FX module: particles, precipitation, tyre marks, lamps and beams, exhaust flames, sparks and debris.
import { createCrates } from './crates.js';
import * as THREE from 'three';
import {Puffs} from './puffs.js';
import {Streaks, BIT} from './streaks.js';
import {Marks} from './marks.js';
import {makeLamps} from './lamps.js';
import {makeLighting} from './lighting.js';
import {makeEmitter, COL} from './emit.js';
import {makeWeather} from './weather.js';
import {makeFlames} from './flames.js';
import {makePuffFlipbook} from './tex.js';
import {makeDebug} from './debug.js';
import {makeComic} from './comic/index.js';
import {makeContact} from './contact.js';

const QK = {low: .35, medium: .65, high: 1, ultra: 1.35};

export async function create(ctx) {
  const {scene, camera, renderer, env, bus} = ctx;
  const qk = QK[ctx.quality] ?? 1;

  // render's volumetric flip-book when it exists, a procedural one otherwise
  const flip = ctx.assets.has('smoke_flip')
    ? {map: ctx.assets.tex('smoke_flip', {repeat: false, aniso: 2}), cols: 8, rows: 8}
    : makePuffFlipbook();

  const lampsRef = {spots: [], rear: null};
  const lit = makeLighting(ctx, lampsRef);
  const lamps = makeLamps(ctx, lit);
  lampsRef.spots = lamps.spots; lampsRef.rear = lamps.rear;
  lit.register(lamps.beamMat);

  const puffs = new Puffs(Math.round(4200 * Math.max(qk, .5)), lit, flip);
  const bits = new Streaks(Math.round(4000 * Math.max(qk, .5)), lit);
  const sparks = new Streaks(Math.round(1400 * Math.max(qk, .5)), lit, {additive: true});
  const marks = new Marks(ctx.quality === 'low' ? 1400 : 2200, () => 0);
  scene.add(marks.mesh, puffs.mesh, bits.mesh, sparks.mesh);

  const emitter = makeEmitter(ctx, {puffs, bits, sparks, marks});
  emitter.quality = qk;
  const weather = makeWeather(ctx, lit, puffs, emitter, qk);
  const flames = makeFlames();
  bits.mat.uniforms.uPix = puffUniformPix();
  sparks.mat.uniforms.uPix = bits.mat.uniforms.uPix;
  bits.mat.uniforms.uCamVel = sparks.mat.uniforms.uCamVel = weather.shared.uCamVel;
  puffs.mat.uniforms.uWind.value = env.wind;
  bits.mat.uniforms.uWind.value = env.wind;
  sparks.mat.uniforms.uWind.value = env.wind;
  function puffUniformPix() { return {value: .001}; }

  let time = 1, lastQuality = ctx.quality, depthBound = null;
  const size = new THREE.Vector2();

  function bindCar(visual, spec) {
    lamps.setCar(visual, spec);
    flames.attach(visual?.root, lamps.anchors.exhaust);
    emitter.reset(); weather.reset();
  }

  bus.on('car', e => bindCar(e.visual, e.spec));
  if (ctx.visual) bindCar(ctx.visual, ctx.car?.spec);
  bus.on('reset', () => { emitter.reset(); weather.reset(); puffs.ring.clear(); bits.ring.clear(); sparks.ring.clear(); });
  bus.on('scrape', e => emitter.events.scrape(e, ctx.car));
  bus.on('impact', e => emitter.events.impact(e, ctx.car));
  bus.on('land', e => emitter.events.land(e, ctx.car));
  bus.on('splash', e => emitter.events.splash(e, ctx.car));
  bus.on('prop', e => emitter.events.prop(e));
  bus.on('backfire', e => backfire(e?.level ?? .6));
  bus.on('race', e => { if (e?.phase === 'countdown' || e?.phase === 'menu') { marks.clear(); puffs.ring.clear(); bits.ring.clear(); sparks.ring.clear(); } });

  const pa = new THREE.Vector3(), back = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  function backfire(level) {
    const car = ctx.car; if (!car) return;
    level = Math.max(0, Math.min(1, level));
    flames.fire(level, emitter.R);
    lamps.flash(.45 + .75 * level);
    back.set(0, 0, -1).applyQuaternion(car.quat);
    const gy = car.wheels[2].contactPos.y;
    for (const ex of lamps.anchors.exhaust) {
      pa.copy(ex).applyQuaternion(car.quat).add(car.pos);
      puffs.spawn(4, pa.x, pa.y, pa.z, car.vel.x * .7 + back.x * 3, .5, car.vel.z * .7 + back.z * 3, .5 + .5 * level, .12, .9, .16 * level, COL.soot, gy, 0, 0, emitter.R());
      const n = Math.round((3 + level * 9) * qk);
      for (let i = 0; i < n; i++) sparks.spawn(BIT.SPARK, pa.x, pa.y, pa.z,
        car.vel.x * .75 + back.x * emitter.rr(2, 9) + emitter.sym(1.2), emitter.rr(-.8, 1.8), car.vel.z * .75 + back.z * emitter.rr(2, 9) + emitter.sym(1.2),
        emitter.rr(.08, .35), emitter.rr(.006, .012), .018, COL.spark, emitter.rr(.4, 1), gy, 0, 0);
    }
  }

  // soft-particle depth: only when the sky module offers a depth texture that is safe to read
  function bindDepth() {
    const sky = ctx.mods.sky, t = sky?.depthTexture || null;
    if (t !== depthBound) {
      depthBound = t;
      for (const m of [puffs.mat, lamps.beamMat]) {
        if (t) m.defines.USE_DEPTH = ''; else delete m.defines.USE_DEPTH;
        m.uniforms.uDepth.value = t; m.needsUpdate = true;
      }
    }
    if (t) {
      renderer.getDrawingBufferSize(size);
      puffs.mat.uniforms.uDepthPrm.value.set(1 / Math.max(1, size.x), 1 / Math.max(1, size.y), 0, 0);
      lamps.beamMat.uniforms.uDepthPrm.value.copy(puffs.mat.uniforms.uDepthPrm.value);
    }
  }

  function pixelSize() {
    renderer.getDrawingBufferSize(size);
    return 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) * .5) / Math.max(1, size.y) / (camera.zoom || 1);
  }

  const api = {
    update(dt) {
      const car = ctx.car; if (!car || !car.spec) return;
      time += dt;
      if (ctx.quality !== lastQuality) { lastQuality = ctx.quality; emitter.quality = QK[ctx.quality] ?? 1; lamps.applyQuality(); }
      const pix = pixelSize();
      bits.mat.uniforms.uPix.value = pix;
      debug.before(dt);
      puffs.mat.uniforms.uCarMid.value.copy(car.pos).y += .15;
      lamps.update(dt, car, camera, emitter.info.dustNear > 0 ? Math.min(.012, emitter.info.dustNear * .004) : 0);
      lit.update(dt);
      marks.time = time;
      emitter.update(dt, car);
      weather.update(dt, time, car, camera, lamps.anchors, pix);
      { // seen through the windscreen, near drops are thin glints: the big bright streaks belong to an open camera
        const inC = ctx.mods.vehicle?.cameraMode === 'cockpit', w = weather; for (const [p, a, b] of [[w.rain, .22, .6], [w.rainFar, .32, .7]]) if (p) { p.op0 ??= p.u.uOpacity.value; p.sz0 ??= p.u.uSize.value; p.u.uOpacity.value = p.op0 * (inC ? a : 1); p.u.uSize.value = p.sz0 * (inC ? b : 1); } }
      { const k = ctx.car?.nitro || 0; if (k > .05) { flames.jet(k, emitter.R); lamps.flash(.35 * k); } } flames.update(dt); api.contact.update(); api.crates.update(dt); api.comic.update(dt);
      puffs.update(time); bits.update(time); sparks.update(time); marks.update(time);
      bindDepth();
    },
    get lightsOn() { return lamps.on; },
    backfire,
    parts: {puffs, bits, sparks, marks, lamps, lit, emitter, weather, flames},
  };
  api.comic = makeComic(ctx, api); api.crates = createCrates(ctx); api.contact = makeContact(ctx);
  const debug = makeDebug(ctx, api);
  api.debug = debug;
  return api;
}
