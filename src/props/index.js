// props: vegetation, rocks, wildlife, camps and rally dressing.
import * as THREE from 'three';
import { RoadIndex, Sat, QUALITY } from './util.js';
import { Grass } from './grass.js';
import { Ground } from './ground.js';
import { Trees } from './trees.js';
import { Shrubs } from './shrubs.js';
import { Rocks } from './rocks.js';
import { Animals } from './animals.js';
import { EventDressing } from './event.js';

export async function create(ctx) {
  const Q = QUALITY[ctx.quality] || QUALITY.high;
  const group = new THREE.Group();
  group.name = 'props';
  ctx.scene.add(group);
  const road = new RoadIndex(ctx.world);
  const sat = await Sat.create(ctx.world);
  const ground = new Ground(ctx.world, road, ctx.mods.terrain);
  const parts = [];
  const add = (p) => { if (p.group) group.add(p.group); parts.push(p); return p; };
  const grass = add(new Grass(ctx, road, sat, ground, Q));
  const ms = {}, timed = (k, fn) => { const t = performance.now(), r = add(fn()); ms[k] = Math.round(performance.now() - t); return r; };
  const trees = timed('trees', () => new Trees(ctx, road, sat, ground, Q));
  const shrubs = timed('shrubs', () => new Shrubs(ctx, road, ground, Q));
  const rocks = timed('rocks', () => new Rocks(ctx, road, ground, Q, sat));
  const event = timed('event', () => new EventDressing(ctx, road, sat, ground, Q));
  const animals = timed('animals', () => new Animals(ctx, road, sat, ground, Q));
  ctx.bus.on('prop', (e) => { const r = e?.collider?.ref; if (r) event.break_(r[0], r[1], e.vel || { x: 4, z: 0 }); });
  ctx.bus.on('race', (e) => { if (/countdown|go|free|menu/.test(e?.type || e?.phase || e?.state || '')) event.restore(); });
  // pre-fill around the start position so the first frames are complete
  const s0 = ctx.world.sample(+(ctx.params.get('s') ?? ctx.game.stage.from));
  grass.field.fill(s0.x, s0.z); grass.far.fill(s0.x, s0.z);
  return {
    group, road, event, animals, get herds() { return animals.herds; },
    update(dt) {
      for (let i = 0; i < parts.length; i++) parts[i].update(dt);
    },
    field: grass.field, ground, trees, stats() { return { grass: grass.stats, trees: trees.count, shrubs: shrubs.count, rocks: rocks.count, animals: animals.count, herds: animals.herds.map((h) => [h.x | 0, h.z | 0, h.k]), ...event.stats, ms }; },
  };
}
