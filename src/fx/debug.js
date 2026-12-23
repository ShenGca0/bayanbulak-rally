// Debug set: show each effect on its own. From a page or scenario:  const d = __game.ctx.mods.fx.debug;
//   d.force({speed:30, slipRatio:.6, slipAngle:.4, wetness:0, snow:0, water:0, surf:1})  override what the emitter sees
//   d.event('scrape'|'impact'|'land'|'splash'|'prop'|'backfire', {..})                    fire a one-off effect
//   d.only('dust'|'marks'|...)   hide every other fx system        d.clear()             undo all of the above
//   d.stats()
import * as THREE from 'three';

export function makeDebug(ctx, fx) {
  let forced = null, repeat = null, repeatT = 0;
  const p = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3();
  const local = (x, y, z) => p.set(x, y, z).applyQuaternion(ctx.car.quat).add(ctx.car.pos);

  function event(type, o = {}) {
    const car = ctx.car, spec = car.spec, gnd = -spec.cgH;
    if (type === 'backfire') { fx.backfire(o.level ?? 1); return; }
    if (type === 'scrape') {
      local((o.side ?? -1) * (spec.W * .5 + .05), gnd + (o.h ?? .35), o.z ?? .6);
      n.set(-(o.side ?? -1), 0, 0).applyQuaternion(car.quat);
      fx.parts.emitter.events.scrape({pos: p, normal: n, speed: o.speed ?? car.speed, type: o.type ?? 'rail'}, car);
    } else if (type === 'impact') {
      local((o.side ?? -1) * spec.W * .5, gnd + .45, spec.L * .45);
      n.set(-(o.side ?? -1), 0, -.5).normalize().applyQuaternion(car.quat);
      fx.parts.emitter.events.impact({pos: p, normal: n, speed: o.speed ?? 14, type: o.type ?? 'rail'}, car);
    } else if (type === 'land') fx.parts.emitter.events.land({speed: o.speed ?? 6}, car);
    else if (type === 'splash') { local(o.x ?? 0, gnd, o.z ?? 1.4); fx.parts.emitter.events.splash({pos: p, speed: o.speed ?? Math.max(20, car.speed), depth: o.depth ?? .1}, car); }
    else if (type === 'prop') { local(o.x ?? .9, gnd + .5, o.z ?? 2); v.copy(car.vel).multiplyScalar(.8); fx.parts.emitter.events.prop({type: o.type ?? 'cone', pos: p, vel: v}); }
  }

  const GROUPS = {
    puffs: ['puffs'], bits: ['bits'], sparks: ['sparks'], marks: ['marks'], precip: ['rain', 'rainFar', 'snow', 'grit', 'splashes'], beam: ['beam', 'glows'],
  };
  let hidden = [];
  function meshes() {
    const {puffs, bits, sparks, marks, weather, lamps} = fx.parts;
    return {puffs: puffs.mesh, bits: bits.mesh, sparks: sparks.mesh, marks: marks.mesh, rain: weather.rain.mesh, rainFar: weather.rainFar.mesh, snow: weather.snow.mesh, grit: weather.grit.mesh, splashes: weather.splashes.mesh, beam: lamps.beam, glows: lamps.glows};
  }

  return {
    force(o) {
      forced = {...(forced || {}), ...o};
      fx.parts.emitter.override = forced;
      if (o.speed !== undefined) ctx.mods.vehicle.setSpeed?.(o.speed);
      if (o.wetness !== undefined) ctx.env.wetness = o.wetness;
      if (o.puddle !== undefined) ctx.env.puddle = o.puddle;
      if (o.snowCover !== undefined) ctx.env.snowCover = o.snowCover;
    },
    event,
    /** fire an event every `every` seconds */
    loop(type, every, o) { repeat = type ? {type, every, o} : null; repeatT = 0; },
    only(group) {
      for (const [m, was] of hidden) m.layers.mask = was;
      hidden = [];
      if (!group) return;
      const all = meshes(), keep = new Set(GROUPS[group] || [group]);
      for (const k in all) if (!keep.has(k)) { hidden.push([all[k], all[k].layers.mask]); all[k].layers.mask = 0; }
    },
    lights(v) { fx.parts.lamps.setOverride(v); },
    clear() { forced = null; repeat = null; fx.parts.emitter.override = null; this.only(null); },
    stats() {
      const P = fx.parts, m = meshes(), out = {lightsOn: P.lamps.on, sunVis: +P.lit.sunVis.toFixed(2), markSegments: P.marks.commits, markMetres: P.marks.length.map(x => Math.round(x))};
      for (const k in m) out[k] = m[k].visible ? (m[k].geometry.instanceCount ?? true) : 0;
      for (const k of ['puffs', 'bits', 'sparks']) {
        const r = P[k].ring, t = P[k].time; let alive = 0;
        for (let i = 0; i < r.used; i++) { const a = t - r.a.aP0[i * 4 + 3], l = r.a.aV0[i * 4 + 3]; if (a >= 0 && a < l) alive++; }
        out[k + 'Alive'] = alive;
      }
      return out;
    },
    before(dt) {
      if (forced?.wetness !== undefined) ctx.env.wetness = forced.wetness;
      if (repeat && dt > 0) { repeatT -= dt; if (repeatT <= 0) { repeatT = repeat.every; event(repeat.type, repeat.o); } }
    },
  };
}
