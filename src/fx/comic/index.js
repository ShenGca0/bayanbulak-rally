// Comic director. The picture stays photographic while you cruise; "ink" builds up with speed, sliding and danger,
// and only then do outlines, dots, speed lines, tracers, lettering and panels break in. Nothing here touches physics or timing.
import * as THREE from 'three';
import { makeWorldInk } from './world.js';
import { makePanels } from './panels.js';
import { makePopZone } from './popzone.js';

const LEVEL = { off: 0, light: .5, std: 1, max: 1.5 };
const C = h => { const n = parseInt(h.slice(1), 16); return new THREE.Color().setRGB((n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, THREE.LinearSRGBColorSpace); }; // display values, kept as they are
const PAL = { polo: ['#00b7ff', '#ff2e88'], quattro: ['#ffd60a', '#ff3b1f'], delta: ['#ff2b3a', '#00c2b2'], impreza: ['#ffd60a', '#2453ff'] };
const RED = C('#ff2233'), WHITE = C('#fff8e2'), YEL = C('#ffd60a'), ORANGE = C('#ff7a1a'), ICE = C('#8fdcff'), DUST = C('#e6a552');
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ss = (a, b, v) => { v = cl((v - a) / (b - a)); return v * v * (3 - 2 * v); };

export function makeComic(ctx, fx) {
  const { bus, camera, renderer, env } = ctx, post = ctx.mods.sky.post, cu = post.cu;
  const shared = { uDepthT: { value: null }, uNF: cu.uNF, uRes: { value: new THREE.Vector2(1, 1) }, uTick: { value: 0 }, uLit: { value: new THREE.Vector3(1, 1, 1) } };
  const ink = makeWorldInk(ctx, shared), panels = makePanels(ctx.assets), zone = makePopZone(ctx, shared, ink); post.zone = zone;
  let now = 0, tick = 0, pal = PAL.polo, c1 = C(pal[0]), c2 = C(pal[1]), id = 'polo', heat = 0, frame = 0, frameT = 0, flash = 0, flashT = 0, slip = 0, reg = 0, burst = 0, drift = 0, driftEnd = 0, driftWord = 0, air = 0, eyesAt = -99, panelAt = -99, nearAt = -99, gearWas = 1, limT = 0, stopInk = 0, trS = -1, spark = 0, brakeWas = 0, sprint = false;
  const cool = {}, ready = (k, s) => { if (now < (cool[k] ?? -1)) return false; cool[k] = now + s; return true; };
  const corners = [], items = [], v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), fw = new THREE.Vector3(), rt = new THREE.Vector3(), up = new THREE.Vector3(), m4 = new THREE.Matrix4(), smp = {}, vpt = new THREE.Vector2(), echo = new THREE.Vector2();
  const level = () => LEVEL[ctx.game.settings?.comic ?? ctx.params.get('comic') ?? 'std'] ?? 1;
  const mode = () => ctx.game.mode, live = () => mode() === 'race' || mode() === 'free' || mode() === 'countdown', inside = () => { const m = ctx.mods.vehicle?.cameraMode; return m === 'cockpit'; }, outside = () => /chase/.test(ctx.mods.vehicle?.cameraMode || '');
  const look = o => ({ c1: pal[0], c2: pal[1], car: id, ...o });

  const say = (text, pos, o = {}) => { if (level() <= 0) return; const d = pos.distanceTo(camera.position); if (d < 1.2 || d > 160) return; return ink.word(text, { pos, size: Math.min(cl(d * .13, .5, 3.2) * (o.k || 1), d * .17), c1: o.c1 || pal[0], c2: o.c2 || pal[1], ...o }); };
  /** three-tone impact frame for a tenth of a second; never twice within 1.4 s, never on the light setting */
  function hitFrame(k, T = .10) { if (env.night > .35 && env.inTunnel < .5) k = Math.abs(k) * .55; /* never a white flash in the dark */ if (level() < 1 || now - flashT < 1.4) return; flashT = now; flash = k; stopInk = T; }
  function eyes(o, where, T = 1.15, gap = 11) { if (level() <= 0 || now - eyesAt < gap || panels.busy && where !== 'wide') return false; eyesAt = panelAt = now; panels.show('eyes', where, T, look({ shake: .5, ...o })); return true; }
  function side(kind, where, T, o, gap = 7) { if (level() < 1 || now - panelAt < gap || panels.busy) return false; panelAt = now; panels.show(kind, where, T, look(o)); return true; }
  const opp = d => d > 0 ? 'right' : 'left'; // panel sits away from the inside of the corner: that is where you are looking

  bus.on('car', e => { id = e.id; pal = PAL[id] || PAL.polo; c1 = C(pal[0]); c2 = C(pal[1]); ink.clear(); });
  const wipe = () => { ink.clear(); panels.clear(); heat = drift = air = frame = frameT = flash = reg = burst = 0; corners.length = 0; trS = -1; sprint = false; };
  bus.on('reset', wipe);
  let planned = null;
  bus.on('race', e => {
    if (e.phase === 'countdown' || e.phase === 'menu' || e.phase === 'free') { zone.leave(); if (e.phase === 'countdown') { planned = ctx.game.stage?.id; zone.plan(ctx.game.stage); if (level() > 0) zone.warm(); } }
    if (e.phase === 'go') { if (planned !== ctx.game.stage?.id) { zone.leave(); zone.plan(ctx.game.stage); } planned = null; } // a start without a countdown needs its own plan
    if (e.phase === 'menu' || e.phase === 'countdown' || e.phase === 'free') wipe();
    if (e.phase === 'go' && level() > 0) { panels.clear(); burst = 1.5; hitFrame(1, .12); }
    if (e.phase === 'finish' && level() > 0) { panels.clear(); eyesAt = -99; eyes({ wide: true, sweat: true }, 'wide', 1.5); burst = 1; hitFrame(1, .12); }
  });
  bus.on('nitro', e => { if (!live() || level() <= 0 || !e.on) return; const car = ctx.car; burst = Math.max(burst, 1.25); heat = Math.min(1.4, heat + .7); reg = Math.max(reg, .7); hitFrame(1, .07); if (ready('nos', 3.5)) say(['NITRO!', 'FWOOOSH!', 'BOOST!'][tick % 3], v0.copy(car.pos).addScaledVector(rt, tick % 2 ? 2.7 : -2.7).add(v1.set(0, 1.35, 0)), { k: 1.0, c1: '#22d3ff', c2: '#ff2f8e', life: .9, vel: car.vel.clone().multiplyScalar(.92) }); });
  bus.on('nitrobox', e => { if (!live() || level() <= 0) return; const car = ctx.car; heat = Math.min(1.4, heat + .5); reg = Math.max(reg, .5); burst = Math.max(burst, .8); say(['POP!', 'GULP!', 'FIZZ!', 'GOTCHA!'][tick % 4], v0.copy(e.pos).add(v1.set(0, 1.0, 0)), { k: 1.0, c1: '#ffe500', c2: '#ff2f8e', life: .8, style: 'burst', vel: car.vel.clone().multiplyScalar(.9) }); });
  // every kind of ink once on the screen (rehearsal, painted over by the next frame)
  zone.extra = () => {
    ink.warm([...['POP ZONE!', 'JUMP!', 'AIRTIME!', 'WOOOSH!', 'LIFT OFF!'].map(t => [t, '#ffe500', '#ff2f8e', 'burst']), ['BANK IT!', '#22dcf5', '#ff2f8e', 'burst'], ...['FASTER!', 'GO GO GO!', 'NO BRAKES!', 'FLAT OUT!', 'WOOO!', 'YEAH!'].map((t, i) => [t, ['#ffe500', '#5ff0ff', '#ff6ab4'][i % 3], '#17093a', 'burst'])], t => renderer.initTexture(t));
    const was = ink.scene.children.map(m => m.visible); for (const m of ink.scene.children) m.visible = true;
    shared.uDepthT.value = post.hdr.depthTexture; shared.uRes.value.set(post.w, post.h); const a = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(null); renderer.clearDepth(); renderer.render(ink.scene, camera); renderer.autoClear = a;
    ink.scene.children.forEach((m, k) => { m.visible = was[k]; });
  };
  bus.on('popzone', e => { if (e.exit) { panels.clear(); corners.length = 0; burst = 1.2; hitFrame(1, .1); return; } if (!e.on || e.snap) return; panels.clear(); corners.length = 0; burst = 1.6; heat = 1.4; frameT = Math.max(frameT, 1.2); hitFrame(1, .1); const car = ctx.car; say('POP ZONE!', v0.copy(car.pos).addScaledVector(v1.set(0, 0, 1).applyQuaternion(car.quat), 13).add(v2.set(0, 3.2, 0)), { k: 2.1, c1: '#ffe500', c2: '#ff2f8e', life: 1.5, roll: -.08, vel: car.vel.clone() }); });
  bus.on('count', e => { if (level() <= 0) return; if (e.n === 3) panels.show('fist', 'tri', 3.0, look({}), 0); if (e.n === 2) panels.show('tacho', 'tri', 2.0, look({}), 1); if (e.n === 1) panels.show('eyes', 'tri', 1.0, look({ shake: .4 }), 2); });
  bus.on('note', e => { for (const n of e.notes || []) if (n.dir && (n.hairpin || n.grade <= 3)) corners.push({ s: n.s, dir: n.dir, hair: n.hairpin, grade: n.grade, text: e.text }); });
  bus.on('impact', e => {
    if (!live() || level() <= 0) return; const v = e.speed || 0; if (v < 2.2) return; heat = Math.min(1.4, heat + v * .10); reg = Math.max(reg, cl(v / 11));
    if (ready('hit', .45)) say(v > 9 ? 'KRASH!!' : v > 5 ? 'BAM!' : 'CLANG!', v0.copy(e.pos).lerp(camera.position, .12).add(v1.set(0, .7, 0)), { vel: ctx.car.vel.clone().multiplyScalar(.88), k: (.7 + cl(v / 12) * .7) * (1 - .3 * ss(16, 30, ctx.car.speed)), c1: '#ffd60a', c2: '#ff2233', life: .85, roll: (Math.random() - .5) * .4 });
    if (v > 5) { hitFrame(v > 9 ? -1 : 1); frameT = Math.max(frameT, .7); } // standing still the whole width is free; at speed the road must stay in view
    if (v > 8) { const l = v2.copy(e.pos).sub(ctx.car.pos).dot(rt); eyes({ wince: true, shake: 1.6, sweat: false }, ctx.car.speed < 5 ? 'wide' : l > 0 ? 'right' : 'left', .9, 6); }
  });
  bus.on('scrape', e => { if (live() && level() > 0 && (e.speed || 0) > 6 && ready('scrape', 1.7)) say('SKRAAAPE', v0.copy(e.pos).add(v1.set(0, .5, 0)), { k: .55, c1: '#fff8e2', c2: '#ff7a1a', style: 'tag', life: .7 }); });
  bus.on('land', e => {
    const car = ctx.car; if (!live() || level() <= 0 || !car) return; const v = e.speed; if (v < 1.9) return; v0.copy(car.wheels[2].contactPos).add(car.wheels[3].contactPos).multiplyScalar(.5); ink.ring(v0.clone().addScaledVector(up.set(0, 1, 0), .08), car.wheels[2].contactNormal, 1.7 + v * .5, .5, c1);
    if (v > 2.6 && ready('land', 1)) say(v > 4 ? 'WHAM!!' : 'THUD!', v1.copy(v0).addScaledVector(rt, tick % 2 ? 2.5 : -2.5).add(v2.set(0, 1.0, 0)), { k: .72 + v * .06, life: .8, vel: car.vel.clone().multiplyScalar(.7) }); if (v > 3.6) hitFrame(1); reg = Math.max(reg, cl(v / 6));
  });
  bus.on('splash', e => { if (live() && level() > 0 && e.speed > 14 && ready('splash', 5)) say('SPLOOSH!', v0.copy(e.pos).add(v1.set(0, .9, 0)), { k: .75, c1: '#8fdcff', c2: '#0a5bd6', life: .8, style: 'tag' }); });
  bus.on('backfire', e => {
    const a = fx.parts.lamps.anchors?.exhaust, car = ctx.car; if (!live() || level() <= 0 || !outside() || !a?.length || (e?.level ?? .6) < .62 || !ready('pop', 7)) return; const p = a[0].isVector3 ? a[0] : v2.fromArray(a[0]);
    say(['BANG!', 'POP!', 'KRAK!'][tick % 3], v0.copy(p).applyQuaternion(car.quat).add(car.pos).add(v1.set(0, .25, 0)), { k: .42, c1: '#ffd60a', c2: '#ff5a1a', life: .45, vel: car.vel.clone().multiplyScalar(.55) });
  });
  bus.on('lightning', () => { if (live() && env.inTunnel < .5 && ready('bolt', 9)) hitFrame(-1, .09); });

  /** objects passed at arm's length without touching */
  function nearMiss(car, spd) {
    if (spd < 20 || now - nearAt < 12 || drift > .3 || frame > .5) return; const col = ctx.world.colliders.query(car.pos.x, car.pos.z, 4, items), hw = (car.spec?.W || 1.8) / 2; let best = 9, sd = 0, bp = null;
    for (const o of col) {
      if (o.y1 !== undefined && o.y1 < car.pos.y - .2 || o.mass < 200) continue; let x, z, r;
      if (o.kind === 'circle') { x = o.x; z = o.z; r = o.r; } else { const ex = o.bx - o.ax, ez = o.bz - o.az, t = cl(((car.pos.x - o.ax) * ex + (car.pos.z - o.az) * ez) / (ex * ex + ez * ez || 1)); x = o.ax + ex * t; z = o.az + ez * t; r = o.t; }
      x -= car.pos.x; z -= car.pos.z; const a = x * fw.x + z * fw.z, l = x * rt.x + z * rt.z, gap = Math.abs(l) - r - hw; if (Math.abs(a) > 1.6 || gap < .02 || gap > (o.kind === 'circle' ? .75 : .34) || gap >= best) continue; best = gap; sd = Math.sign(l); bp = v2.set(x + car.pos.x, car.pos.y + .8, z + car.pos.z);
    }
    if (!bp) return; nearAt = now; heat = Math.min(1.4, heat + .5); reg = Math.max(reg, .6); say('CLOSE!', v0.copy(bp).addScaledVector(fw, spd * .28), { k: .8, style: 'tag', c1: '#fff8e2', c2: pal[1], life: .8 }); eyes({ turn: -sd, wide: true }, opp(sd), 1.0, 8);
  }

  const api = {
    ink, panels, zone, wipe, get heat() { return heat; },
    /** for tests and the photo tool */
    demo: { eyes: (o = {}, where = 'left', T = 1.2) => panels.show('eyes', where, T, look({ shake: .5, ...o })), panel: (k, where = 'left', T = 1.2, o = {}, i) => panels.show(k, where, T, look(o), i), frame: k => { flash = k; stopInk = .2; }, say, border: T => { frameT = T; }, burst: k => { burst = k; } },
    update(dt) {
      const I = level(), car = ctx.car; panels.compact = inside(); if (!car || dt <= 0) return; now += dt; tick = Math.floor(now * 12); shared.uTick.value = tick % 997;
      { const L = shared.uLit.value, n = cl(env.night) * (1 - env.inTunnel), q = zone.on ? 0 : ss(.22, .02, env.sunDir.y) * (1 - n) * (1 - env.inTunnel), z = zone.on ? 0 : n; L.set(1 - .36 * z - .04 * q, 1 - .33 * z - .13 * q, 1 - .20 * z - .24 * q); } // lettering and ink smoke take the light of the hour
      if (I <= 0 || !live()) { zone.update(dt, car, mode()); heat = 0; ink.trimTracers(camera.position, fw, true); ink.update(dt, now, tick); panels.update(dt, tick); return; }
      zone.update(dt, car, mode());
      const spd = car.speed, wet = env.wetness > .35, snow = env.snowCover > .3; fw.set(0, 0, 1).applyQuaternion(car.quat); rt.set(1, 0, 0).applyQuaternion(car.quat); const grounded = car.wheels.some(w => w.contact);
      if (zone.on && spd > 12 && car.s > zone.wordS - 60 && !(zone.exitS >= 0 && Math.abs(zone.exitS - zone.wordS) < 130)) { const s = zone.wordS; zone.wordS = s + 380 + Math.random() * 320; if (s < ctx.world.track.length - 80 && !(s > ctx.world.track.tunnel[0] - 30 && s < ctx.world.track.tunnel[1] + 30)) { const o = ctx.world.sample(s + 40, {}); say(['FASTER!', 'GO GO GO!', 'NO BRAKES!', 'FLAT OUT!', 'WOOO!', 'YEAH!'][tick % 6], v0.set(o.x + o.nx * (tick % 2 ? 7 : -7), o.y + 3.4, o.z + o.nz * (tick % 2 ? 7 : -7)), { k: 1.35, c1: ['#ffe500', '#5ff0ff', '#ff6ab4'][tick % 3], c2: '#17093a', life: 3 }); } }
      // --- something to drive on is coming up
      if (zone.on && spd > 10) { const k = zone.stunts.next(car.s, 25 + spd * 1.5); if (k && !k.said) { k.said = true; const o = ctx.world.sample(k.s0 + k.dir * k.len * .6, {}), h = k.kind === 'jump'; say(h ? 'JUMP!' : 'BANK IT!', v0.set(o.x + o.nx * k.side * 3, o.y + 4.6, o.z + o.nz * k.side * 3), { k: 1.35, life: 1.5, c1: h ? '#ffe500' : '#22dcf5', c2: '#ff2f8e', roll: -.08 }); burst = Math.max(burst, .6); } }
      // --- sliding: counts only a real slide, held
      const sa = Math.abs(car.slipAngle || 0), sliding = grounded && car.fwd > 6 && spd > 8.5 && sa > .15 && sa < 1.4; slip += ((sliding ? ss(.11, .42, sa) : 0) - slip) * (1 - Math.exp(-dt * (sliding ? 7 : 4)));
      if (sliding) { if (drift === 0) driftWord = 0; drift += dt; driftEnd = now; } else if (drift > 0 && now - driftEnd > .35) {
        if (drift > 1.5 && spd > 6) { v0.copy(car.pos).addScaledVector(fw, 10 + spd * .75); const g = ctx.world.groundAt(v0.x, v0.z, car.pos.y + 1, {}); ctx.world.sample(car.s + 10 + spd * .75, smp); if (Math.abs(g.h - car.pos.y) < 6) ink.word(drift > 3 ? 'INSANE!!' : drift > 2.2 ? 'SICK!' : 'DRIFT!', { pos: new THREE.Vector3(smp.x, Math.max(g.h, smp.y) + .06, smp.z), up: new THREE.Vector3(g.nx ?? 0, g.ny ?? 1, g.nz ?? 0), fwd: new THREE.Vector3(smp.tx, 0, smp.tz), size: 3.4, life: 5, style: 'tag', c1: pal[0], c2: pal[1], bias: .7 }); }
        drift = 0;
      }
      if (sliding && drift > .55 && driftWord === 0) { driftWord = 1; const out = Math.sign(car.slipAngle) || 1; say(snow ? 'FWOOSH!' : wet ? 'HISSSS' : 'SKRRT!', v0.copy(car.pos).addScaledVector(fw, -1.6).addScaledVector(rt, out * 2.1).add(v1.set(0, 1.0, 0)), { k: .95, vel: car.vel.clone().multiplyScalar(.6), life: 1.0, roll: -.12 * out }); }
      if (sliding && drift > 1.0 && driftWord === 1) { driftWord = 2; frameT = Math.max(frameT, 1.3); const d = Math.sign(car.angVel.y) || 1; if (tick % 2 || !eyes({ turn: d }, opp(d), 1.15, 14)) side('tyre', opp(d), 1.0, {}, 6); }
      // --- air
      if (!grounded && spd > 8) { air += dt; if (zone.on && air > .32 && air - dt <= .32) say(['AIRTIME!', 'WOOOSH!', 'LIFT OFF!'][tick % 3], v0.copy(car.pos).addScaledVector(rt, 2.6).add(v1.set(0, 1.4, 0)), { k: 1.1, c1: '#ffe500', c2: '#ff2f8e', life: 1.1, vel: car.vel.clone().multiplyScalar(.9) }); if (air > .38) frameT = Math.max(frameT, .35); if (air > .62) eyes({ wide: true, shake: .3 }, 'left', 1.0, 9); } else air = 0;
      // --- corners called by the co-driver
      while (corners.length && corners[0].s < car.s - 5) corners.shift();
      if (corners.length > 6) corners.splice(0, corners.length - 6);
      const n = corners[0]; if (n && !n.done && spd > 13) { const t = (n.s - car.s) / spd; if (t < (n.hair ? 1.9 : 1.35)) { n.done = true; if (n.hair) { eyes({ turn: n.dir }, opp(n.dir), 1.25, 9); heat = Math.min(1.4, heat + .25); } else if (n.grade <= 2 || tick % 3 === 0) side('shout', opp(n.dir), 1.15, { text: (n.hair ? 'HAIRPIN ' : ['', 'SQUARE ', 'ONE ', 'TWO '][n.grade] || '') + (n.dir > 0 ? 'LEFT!' : 'RIGHT!') }, 9); } }
      nearMiss(car, spd);
      // --- gearbox and engine
      if (car.gear !== gearWas) { if (car.gear > gearWas && gearWas >= 2 && car.throttle > .8 && spd > 16 && ready('gear', 26)) side('fist', 'right', .85, {}, 8); gearWas = car.gear; }
      limT = car.limiter ? limT + dt : Math.max(0, limT - dt * .5); if (limT > .45 && spd > 10 && ready('lim', 34)) side('tacho', 'right', .9, {}, 8);
      // --- hands at work: only where artwork was supplied
      if (spd > 7 && car.handbrake > .6 && panels.has('handbrake', { car: id }) && ready('hbp', 14)) side('handbrake', 'right', .95, {}, 5);
      if (spd > 5 && Math.abs(car.steer) > .62 && panels.has('cross', { car: id }) && ready('crs', 18)) side('cross', opp(Math.sign(car.steer)), 1.05, {}, 6);
      // --- the last stretch
      const st = ctx.game.stage; if (mode() === 'race' && st && !sprint) { const left = Math.abs((st.to ?? 1e9) - car.s); if (left < 320 && spd > 15) { sprint = true; eyesAt = -99; eyes({ turn: 0 }, 'left', 1.3); burst = .8; } }

      // --- how much ink the moment deserves
      let want = cl(ss(16, 42, spd) * .66 + slip * .9 + cl(air * 1.6) * .8 + ss(.45, 1, Math.hypot(car.gForce.x, car.gForce.z) / 1.6) * .25 * ss(10, 25, spd)); if (zone.on && spd > 8) want = Math.max(want, .55); heat += (Math.max(want, Math.min(heat, 1.4) * .0) - heat) * (1 - Math.exp(-dt * (want > heat ? 3.2 : 1.1)));
      burst = Math.max((car.nitro || 0) * .85, burst - dt * 1.3); reg = Math.max(0, reg - dt * 2.4); frameT = Math.max(0, frameT - dt); frame += ((frameT > 0 ? 1 : 0) - frame) * (1 - Math.exp(-dt * (frameT > 0 ? 13 : 6)));

      // --- lamps drawn as tracers
      const A = fx.parts.lamps.anchors, tl = A?.tail, dark = env.night > .35 || env.inTunnel > .5, br = car.brake > .12; if (br && !brakeWas && spd > 16) heat = Math.min(1.4, heat + .12); brakeWas = br;
      for (let k = 0; k < 2; k++) { const a = tl?.[k]; const on = a && spd > 9 && outside() && (br || dark || heat > .16 || spd > 27); if (on) v0.copy(a.isVector3 ? a : v1.fromArray(a)).applyQuaternion(car.quat).add(car.pos); ink.ribbon(k, !!on, v0, (.045 + .05 * cl(heat) + (br ? .035 : 0)) * Math.min(1.2, .6 + I * .4), br || dark ? RED : k ? c2 : c1, now); }
      // --- tyres paint the road
      for (let k = 0; k < 2; k++) { const w = car.wheels[2 + k], on = w.contact && slip > .22 && w.slipSpeed > 1.5; if (on) v0.copy(w.contactPos).addScaledVector(up.set(0, 1, 0), .09); ink.ribbon(2 + k, on, v0, (.10 + .13 * slip) * (.6 + .4 * I), k ? c2 : c1, now); }
      // --- wing tips cut the air
      const S = car.spec; for (let k = 0; k < 2; k++) { const on = spd > 29 && outside() && S; if (on) v0.set((k ? -1 : 1) * S.W * .44, S.H - S.cgH - .10, -S.L * .46).applyQuaternion(car.quat).add(car.pos); ink.ribbon(4 + k, !!on, v0, .016 + .02 * ss(30, 54, spd), WHITE, now, .30); }
      // --- inked smoke rolls out of a slide
      spark -= dt; if (slip > .3 && spark <= 0) { spark = .045 / I; const k = 2 + (Math.random() * 2 | 0), w = car.wheels[k]; if (w.contact) { const surf = w.surf, col = snow ? ICE : surf === 1 || surf === 2 || surf === 3 ? DUST : wet ? ICE : k === 2 ? c1 : c2; ink.puff(v0.copy(w.contactPos).add(v1.set((Math.random() - .5) * .5, .1, (Math.random() - .5) * .5)), v1.copy(car.vel).multiplyScalar(.22).add(v2.set((Math.random() - .5) * 2, .9 + Math.random(), (Math.random() - .5) * 2).addScaledVector(rt, (car.slipAngle > 0 ? 1 : -1) * (1.5 + Math.random() * 3))), .34 + Math.random() * .34 + slip * .3, .45 + Math.random() * .3, col); } }
      // --- tracers hang beside the road ahead and whip past
      uClr(); const alive = ink.trimTracers(camera.position, fw, spd < 11), dirS = Math.sign(fw.x * (smp0().tx) + fw.z * smp0().tz) || 1, step = (27 - 13 * cl(heat)) / I * (dark ? .75 : 1); if (trS < 0 || Math.abs(trS - car.s) > 400) trS = car.s + 60 * dirS;
      if (spd > 15 && alive < 28 && car.onRoad !== false) while ((trS - car.s) * dirS < 150) { trS += step * (.6 + Math.random() * .8) * dirS; const o = ctx.world.sample(trS, {}), sd = Math.random() < .5 ? -1 : 1, d = sd * (4.6 + Math.random() * 3.2), h = env.inTunnel > .5 ? .5 + Math.random() * 2.6 : .35 + Math.random() ** 1.6 * 3.4; ink.tracer(v0.set(o.x + o.nx * d, o.y + h, o.z + o.nz * d), v1.set(-o.tx * dirS, -(o.grade || 0) * dirS, -o.tz * dirS), 1.6 + spd * .06 + Math.random() * 2, .026 + Math.random() * .045, dark ? (Math.random() < .5 ? YEL : ORANGE) : Math.random() < .25 ? WHITE : Math.random() < .5 ? c1 : c2); }
      ink.update(dt, now, tick); panels.update(dt, tick);
    },
    /** right before the picture is composed: hand the moment over to the screen shader */
    pre(dt) {
      const I = level(), car = ctx.car, V = ctx.visual?.root, S = car?.spec, on = I > 0 && live(), z = v => on ? v : 0, cock = inside(), spd = car ? car.speed : 0, H = cl(heat, 0, 1.2), t = env.inTunnel * ss(12, 34, spd);
      if (stopInk > 0) stopInk -= dt; else flash = 0;
      const lines = Math.max(ss(22, 47, spd) * .85, burst * .75, cl(air * 1.4) * .5, reg * .8) + (H > .5 ? (H - .5) * .3 : 0);
      cu.uCx.value.set(I > 0 ? .42 + .38 * Math.min(1.2, H) * I : 0, on ? flash : 0, z(cl(H * .85 + frame * .3 - .12) * Math.min(1.1, I)), z(outside() ? cl(slip * 1.05 - .12) * Math.min(1.1, I) : 0));
      cu.uCy.value.set(z(cl(lines * Math.min(1.25, .35 + I * .65))), z(cl(ss(24, 50, spd) * .5 + H * .35 + reg * .5) * I), z((ss(24, 60, spd) * .006 + reg * .020 + H * .002) * I), z(outside() || cock ? frame * (I < 1 ? 0 : 1) : 0));
      if (zone.on) { cu.uCx.value.x = cu.uCx.value.z = cu.uCz.value.z = cu.uCy.value.y = cu.uCz.value.w = 0; }
      cu.uCin.value = cock ? 1 : 0; cu.uCrate.value = (cu.uCrate.value + dt * spd * .055) % 512; cu.uCk1.value.set(c1.r, c1.g, c1.b); cu.uCk2.value.set(c2.r, c2.g, c2.b);
      // the point you are really heading for: lines converge there, not on the middle of the screen
      if (car && spd > 4) { v0.copy(car.vel).multiplyScalar(60 / spd).add(camera.position).project(camera); if (v0.z < 1) { const x = cl(v0.x, -.8, .8) * .5 * camera.aspect, y = cl(v0.y, -.7, .7) * .5; vpt.x += (x - vpt.x) * Math.min(1, dt * 6); vpt.y += (y - vpt.y) * Math.min(1, dt * 6); } }
      cu.uCz.value.set(vpt.x, vpt.y, tick % 512, z(t * (1 - .94 * (env.show || 0)) * Math.min(1.2, I))); // the light show has arches of its own
      if (V && S && outside()) {
        V.updateMatrixWorld(); cu.uCcar.value.copy(m4.copy(V.matrixWorld).invert()).multiply(camera.matrixWorld); cu.uCbox.value.set(S.W / 2 + .12, -S.cgH + .05, S.H - S.cgH + .22, S.L / 2 + .2); v0.copy(car.pos).applyMatrix4(camera.matrixWorldInverse); cu.uCcarZ.value = Math.max(.1, -v0.z);
        if (slip > .05) { v1.copy(car.vel).addScaledVector(fw, -car.vel.dot(fw)); v2.copy(car.pos).project(camera); v0.copy(car.pos).addScaledVector(v1, .045).project(camera); const ex = (v0.x - v2.x) * .5, ey = (v0.y - v2.y) * .5, l = Math.hypot(ex, ey) || 1, k = cl(l, .016, .045) / l; echo.lerp(v0.set(ex * k, ey * k, 0), Math.min(1, dt * 8)); }
        cu.uCdir.value.copy(echo);
      } else cu.uCcarZ.value = 0;
    },
    /** ink over the finished frame */
    post() {
      if (level() <= 0 || !ink.busy || !(live() || mode() === 'photo' || mode() === 'pause')) return;
      shared.uDepthT.value = post.hdr.depthTexture; shared.uRes.value.set(post.w, post.h); const a = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(null); renderer.clearDepth(); renderer.render(ink.scene, camera); renderer.autoClear = a;
    },
  };
  function uClr() { ink.clear0.value = Math.max(3.4, Math.min(7, camera.position.distanceTo(ctx.car.pos) * .86)); }
  const s0 = {}; let s0t = -1; function smp0() { if (s0t !== now) { s0t = now; ctx.world.sample(ctx.car.s, s0); } return s0; }
  ink.warm([['SKRRT!', ...pal, 'burst'], ['DRIFT!', ...pal, 'tag'], ['SICK!', ...pal, 'tag'], ['BAM!', '#ffd60a', '#ff2233', 'burst'], ['THUD!', ...pal, 'burst'], ['CLOSE!', '#fff8e2', pal[1], 'tag']]);
  return api;
}
