// 车内动作层。角度用弧度，手指用度，位移用米。输出由实例持有，逐帧覆写。
const PI = Math.PI, DEG = PI / 180;
const REST = [PI - .10, .10], CLOSED = [52, 80, 34], OPEN = [14, 18, 10];
const RIM = 0, STICK = 1, BRAKE = 2;

// 调校区。跟随率的单位为 1/s，数值越小，身体或视线跟随越缓。
const REACH = .245, RETURN = .255, GRAB = .190, STROKE = .084;
const DWELL = .29, ROLL = 4.8 * DEG, HIT = 5.1 * DEG, DROP = .024;
const BODY_RATE = 11, GAZE_RATE = 7, ROAD = .0015;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sat = x => clamp(x, 0, 1);
const mix = (a, b, u) => a + (b - a) * u;
const follow = (a, b, rate, dt) => mix(a, b, 1 - Math.exp(-rate * dt));
function ease(a, b, t) {
  const u = sat((t - a) / (b - a));
  return u * u * u * (10 + u * (6 * u - 15));
}
function pulse(a, peak, end, t) {
  return ease(a, peak, t) - ease(peak, end, t);
}
function angles() { return { rx: 0, ry: 0, rz: 0 }; }
function torso() { return { rx: 0, ry: 0, rz: 0, dy: 0 }; }
function hand() {
  return {
    rim: 1, lever: 0, hb: 0, rimAngle: 0,
    off: [0, 0, 0], rot: [0, 0, 0], curl: Array.from({length: 4}, () => [...CLOSED]),
    thumb: 0, elbow: 0, shoulder: [0, 0, 0]
  };
}
function pose() {
  return {
    hands: [hand(), hand()], lever: 0, hb: 0,
    chest: torso(), neck: angles(), head: angles(), blink: 0,
    feet: [{x: 0, lift: 0, press: 0}, {x: 0, lift: 0, press: 0}],
    co: { chest: torso(), head: angles(), book: torso(), page: 0, reach: 0,
          curl: Array.from({length: 4}, () => [46, 48, 30]), brace: 0 }
  };
}
// reset 也保留调用方已缓存的向量及关节引用。
function restore(dst, src) {
  for (const k in src) {
    if (typeof src[k] === 'object') restore(dst[k], src[k]);
    else dst[k] = src[k];
  }
}
function arm() {
  return { angle: 0, lift: 0, slide: 0, micro: 0, period: 0, amp: 0, phase: 0,
           speed: 0, motion: 0, loosen: [0, 0, 0, 0], spread: 0, lead: 0, arc: 1, duration: 1 };
}

export function createMotion(cfg = {}) {
  const rest = cfg.rest || REST, paddle = !!cfg.paddle;
  const radius = cfg.wheel?.r || .168, tilt = cfg.wheel?.tilt ?? .36;
  const out = pose(), initial = pose(), arms = [arm(), arm()];
  const L = arms[0], R = arms[1], co = out.co;
  const seed = (cfg.seed ?? 1) >>> 0;
  let rng, time, count, steer, steerSpeed, lastSteer, gx, gy, gz, hx, hz, look;
  let flight, wasAir, landTime, landStrength, hitTime, hitX, hitY, hitZ, shock;
  let blinkIn, blinkAge, breath, vibration, load, landing, nod, side, strain;
  let upIn, upTime, upLength, flipIn, flipTime, flipLength, glance, footHold;
  let gear, shifting, shiftAge, direction, stroke, dwell, pending, shiftKick, flick;
  let from, to, travel, duration, arc, departure, departSteer, departSlide, departLift, departSpeed, progress, twisting, gripTime;
  let brakeHold, brakeDemand, brakeAge, brakePeak, preload, primed, preTime, preLength;
  let solo, soloAnchor, soloBlend, soloStart, soloEnd, still;

  function rnd() {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  }
  function variation() { return .9 + .2 * rnd(); }
  function correction(a, i) {
    a.period = .30 + .60 * rnd();
    a.amp = (rnd() < .5 ? -1 : 1) * (.0014 + .0014 * rnd()) * (i ? .82 : 1);
    a.phase = 2 * PI * rnd();
    if (!a.motion) { a.arc = variation(); a.duration = variation(); }
  }
  function reset() {
    restore(out, initial);
    rng = seed;
    time = count = steer = lastSteer = steerSpeed = gx = gy = gz = hx = hz = look = 0;
    flight = landStrength = hitX = hitY = hitZ = shock = 0;
    wasAir = shifting = pending = primed = solo = false;
    landTime = hitTime = blinkAge = shiftAge = brakeAge = 10;
    breath = vibration = load = landing = nod = side = strain = footHold = 0;
    gear = undefined;
    direction = 1; stroke = STROKE; dwell = shiftKick = flick = 0;
    from = to = RIM; travel = duration = arc = progress = twisting = gripTime = 1;
    departSpeed = departSteer = departSlide = departLift = 0; departure = rest[1]; brakeHold = brakeDemand = 0; brakePeak = 1;
    still = preload = preTime = soloAnchor = soloBlend = soloStart = soloEnd = 0;
    preLength = .3;
    for (let i = 0; i < 2; ++i) {
      const a = arms[i];
      out.hands[i].rimAngle = a.angle = rest[i];
      a.loosen.fill(0);
      a.motion = a.speed = a.lift = a.slide = a.spread = a.lead = 0;
      correction(a, i); a.micro = rnd() * a.period;
    }
    blinkIn = 1.5 + rnd() * 2;
    upIn = 2 + rnd() * 3; upTime = 10; upLength = .6; glance = 0;
    flipIn = 4.5 + rnd() * 2; flipTime = 10; flipLength = 1;
  }

  // 手和杆分开计时。无预告时缓存一次换挡，接触后才让杆动。
  function controls(dt, q) {
    const changed = gear != null && q.gear != null && q.gear !== gear;
    const event = (q.shifting && !shifting) || (changed && !shifting && shiftAge > .16);
    const preview = !paddle && q.shiftSoon > .015;
    shiftAge += dt;
    if (event) {
      direction = changed ? Math.sign(q.gear - gear) : (q.shiftDir < 0 ? -1 : 1);
      stroke = STROKE * variation();
      shiftAge = 0; pending = !paddle;
      dwell = DWELL * variation();
    }
    shifting = !!q.shifting; gear = q.gear;
    const down = direction < 0 && q.brake > .12 && q.speed > 1;
    if (preview) dwell = Math.max(dwell, .12);
    else if (!pending && !down) dwell = Math.max(0, dwell - dt);
    const hb = sat(q.handbrake || 0);
    brakeHold = hb > .025 ? .08 : Math.max(0, brakeHold - dt);
    brakeDemand = hb > .025 ? hb : (brakeHold > 0 ? brakeDemand : 0);
    // 手刹优先，短点按也应完成一次抓握。
    if (hb > .025) brakePeak = to === BRAKE ? Math.max(brakePeak, hb) : hb;
    const want = brakeHold > 0 || (to === BRAKE && (progress < 1 || gripTime < .163))
      ? BRAKE : !paddle && (pending || dwell > 0 || preview) ? STICK : RIM;
    if (want !== to && progress >= 1) {
      from = to; to = want; travel = gripTime = 0;
      departure = out.hands[1].rimAngle;
      departSteer = lastSteer; departSlide = R.slide; departLift = R.lift; departSpeed = R.speed;
      const T = to === BRAKE ? GRAB : to === RIM ? RETURN : REACH;
      duration = T * variation(); arc = variation();
      // 远侧手位到手刹的距离大，不能用近侧的时间硬拉过去。
      if (from === RIM) {
        const c = cfg.wheel?.c, dest = (to === STICK ? cfg.shift : cfg.hbar)?.top;
        if (c && dest) {
          const y = radius * Math.sin(departure);
          const x = c[0] - radius * Math.cos(departure) - dest[0];
          const dy = c[1] + y * Math.cos(tilt) - dest[1];
          const z = c[2] + y * Math.sin(tilt) - dest[2];
          duration = Math.max(duration, .022 + .58 * Math.sqrt(x*x + dy*dy + z*z)
            + .027 * ease(.35, 3, Math.abs(steerSpeed)) * (departSlide ? .22 : 1));
        }
      }
    }
    // 左手在空中换握时，先让它落掌，右手才能离盘。
    if (travel || from !== RIM || L.motion < .54) travel += dt;
    const u = travel / duration;
    progress = ease(.17, 1, u);
    twisting = ease(from === RIM ? .09 : .19, .73, u);
    gripTime = Math.max(0, travel - duration);
    const h = out.hands[1];
    h.lever = from === STICK ? 1 - progress : to === STICK ? progress : 0;
    h.hb = from === BRAKE ? 1 - progress : to === BRAKE ? progress : 0;
    h.rim = 1 - h.lever - h.hb;

    if (pending && h.lever > .995 && to === STICK) {
      pending = false; shiftAge = 0;
    }
    const k = pending ? 10 : shiftAge / stroke;
    const pull = pulse(0, 1, 2.63, k) - .055 * pulse(2.28, 2.8, 3.65, k);
    out.lever = paddle ? 0 : -.17 * direction * pull;
    shiftKick = -direction * (paddle ? .38 : 1) * (pulse(0, 1.24, 3, k) - .18 * pulse(2.7, 3.6, 5, k));
    flick = paddle ? pulse(0, .65, 2.05, k) : 0;
    if (to === BRAKE && progress >= 1) {
      brakeAge = gripTime;
      const tension = mix(brakePeak, brakeDemand, ease(.087, .163, brakeAge));
      out.hb = follow(out.hb, -.30 * tension * ease(0, .085, brakeAge), 44, dt);
    } else {
      out.hb = follow(out.hb, 0, 32, dt);
    }
  }

  function dynamics(dt, q, bend) {
    const G = q.g;
    gx = follow(gx, clamp(G?.x || 0, -1.8, 1.8), BODY_RATE, dt);
    gz = follow(gz, clamp(G?.z || 0, -1.8, 1.8), BODY_RATE, dt);
    gy = follow(gy, clamp((G?.y ?? 1) - 1, -1, 2.8), 20, dt);
    // 二级低通让头盔比肩带晚约 75 ms。
    hx = follow(hx, gx, 12, dt); hz = follow(hz, gz, 12, dt);
    look = follow(look, clamp(.15 * steer + .4 * (q.slipAngle || 0) + .19 * bend, -.59, .59), GAZE_RATE, dt);
    landTime += dt; hitTime += dt;
    if (wasAir && !q.airborne) {
      landStrength = clamp(.51 + .18 * ((G?.y ?? 1) - 1) + .08 * flight, .50, 1.24);
      landTime = 0;
    }
    wasAir = !!q.airborne;
    flight = follow(flight, wasAir ? 1 : 0, wasAir ? 9 : 36, dt);
    landing = landStrength * (pulse(0, .086, .29, landTime) - .19 * pulse(.23, .34, .54, landTime));
    if (q.impact > 0) {
      const d = q.impactDir;
      const x = d?.[0] ?? d?.x ?? 0, y = d?.[1] ?? d?.y ?? 0, z = d?.[2] ?? d?.z ?? 1;
      const mag = Math.sqrt(x*x + y*y + z*z);
      shock = sat(q.impact); hitTime = blinkAge = 0;
      hitX = mag ? x / mag : 0; hitY = mag ? y / mag : 0; hitZ = mag ? z / mag : 1;
    }
    const snap = shock * (pulse(0, .09, .28, hitTime) - .32 * pulse(.22, .34, .66, hitTime));
    const whip = shock * (pulse(.027, .145, .365, hitTime) - .28 * pulse(.32, .47, .84, hitTime));
    strain = Math.max(shock * (1 - ease(.12, .62, hitTime)), sat(landing), .36 * Math.abs(gx));
    nod = HIT * snap * (-hitZ + .48 * hitY);
    side = HIT * snap * hitX;
    const headHit = .164 * whip * (-hitZ + .5 * hitY);
    vibration = ROAD * sat(q.rough || 0) * sat(Math.abs(q.speed || 0) / 14) * (1 - flight);
    breath = .003 * Math.sin(time * 1.9) + .015 * pulse(0, 1.15, 2.85, count % 3.5);
    const b = out.chest, n = out.neck, h = out.head;
    b.rx = .051 * gz + breath + nod + .018 * shiftKick + .026 * landing - .008 * (q.nitro || 0);
    b.ry = .035 * look - .022 * out.hands[1].lever - .034 * out.hands[1].hb + .012 * shiftKick;
    b.rz = gx * ROLL + side;
    b.dy = .015 * flight - DROP * landing - .0023 * gy + .12 * breath
         + vibration * Math.sin(51 * time) - .012 * hitY * snap;
    h.rx = -.02 + .062 * hz + headHit + .031 * landing + .006 * shiftKick;
    h.ry = look - .048 * hitX * whip;
    h.rz = -.058 * hx + .16 * hitX * whip - .023 * look;
    n.rx = .46 * h.rx; n.ry = .41 * look; n.rz = .48 * h.rz;
    blinkIn -= dt; blinkAge += dt;
    if (blinkIn <= 0) { blinkAge = 0; blinkIn = 2.2 + 3.4 * rnd(); }
    out.blink = pulse(0, .045, .146, blinkAge);
  }

  // 分段描述抓点。角度区间随转向速度自然伸缩，反打时沿原轨迹反向接盘。
  // 两段换手首尾相接。区间之外只有常量偏角，握住的手与盘保持刚性约束。
  function onWheel(a, i, s) {
    const x = Math.abs(s), sign = s < 0 ? -1 : 1;
    const inside = (i === 0) === (sign > 0);
    const begin = inside ? 1.34 : 2.52;
    const end = inside ? 2.52 : 4.24;
    const catchAt = inside ? .52 : .48;
    const u = sat((x - begin) / (end - begin));
    // 三次曲线在换手前后与盘等速。过顶一侧留出前臂上下交错的空间。
    const weight = u * u * (3 - 2 * u);
    a.angle = rest[i] + s - sign * (end - catchAt) * weight;
    const loose = u > 0 && u < 1;
    // 回正时掌心贴盘滑过。弯中稳住方向后落掌，不能一直悬着。
    const motion = ease(.035, .45, Math.abs(steerSpeed));
    const settle = 1 - ease(.035, .20 * a.duration, still);
    const advance = ease(0, 1.6, sign * steerSpeed);
    const envelope = 16 * u*u * (1-u)*(1-u);
    a.slide = loose ? Math.max(motion, settle) * (.72 + .28 * advance) : 0;
    a.lift = envelope * (.10 + .90 * advance) * a.arc * settle;
  }

  function steering(dt, q) {
    const s = steer, turn = q.turn;
    still = Math.abs(steerSpeed) < .035 ? still + dt : 0;
    onWheel(L, 0, s); onWheel(R, 1, s);
    const leaving = to !== RIM || progress < 1;
    // 低速发卡提前把左手移到上方，给右手留出通往手刹的近侧通道。
    const hint = turn?.grade === 0 && turn.dir && turn.tta < .64 && turn.tta > 0
              && Math.abs(s) < .42 && q.speed < 27 && q.brake > .15;
    if (!primed && !leaving && hint) {
      primed = true; preTime = 0; preLength = .29 * variation();
      soloStart = preload; soloEnd = turn.dir > 0 ? -1.36 : .98;
    }
    if (primed) {
      preTime += dt;
      if (soloEnd && !leaving && preTime > preLength &&
          ((Math.abs(s) < .46 && s * steerSpeed < -.08) || (Math.abs(s) < .46 && preTime > 1.45))) {
        soloStart = preload; soloEnd = 0; preTime = 0; preLength = .235 * variation();
      }
      const u = sat(preTime / preLength);
      preload = mix(soloStart, soloEnd, ease(0, 1, u));
      if (leaving && u < 1) {
        // 突发指令打断预备，立刻以当前抓点锁盘。
        soloEnd = preload; preTime = preLength;
      }
      L.angle = rest[0] + s + preload;
      L.slide = u < 1 && !leaving ? 1 : 0;
      L.lift = L.slide * .86 * Math.sin(PI * u) ** 2;
      if (soloEnd && preTime >= preLength) {
        const guide = ease(.46, 1.54, Math.abs(s));
        R.angle = rest[1] + (1 - .94 * guide) * s;
        R.slide = guide > 0 ? .68 : 0; R.lift = 0;
      }
      if (!soloEnd && u === 1) primed = false;
    }

    // 右手离盘时保存左手在盘缘的抓点。重新双手控盘后再回到常规抓点。
    if (leaving && (!solo || soloBlend < 1)) {
      soloAnchor = solo ? out.hands[0].rimAngle - (s - steerSpeed * dt) : L.angle - s;
      solo = true; soloBlend = 1;
    }
    if (solo) {
      // 先在方向盘近侧接住，再顺着盘缘找到下一抓点，避免追逐远侧的活动目标。
      if (from !== RIM && to === RIM && !primed && gripTime < .30) {
        const guide = ease(.24, 1.35, Math.abs(s)) * (1 - ease(0, .30, gripTime));
        R.angle = mix(R.angle, rest[1] + .09 * s, guide);
        R.lift *= 1 - guide;
        if (guide > 0 && progress > .94) R.slide = .72;
      }
      if (!leaving && !R.slide) soloBlend = Math.max(0, soloBlend - dt / .25);
      const anchored = soloAnchor + s;
      const diff = anchored - L.angle;
      if (Math.abs(diff) < .00001 && !leaving && !L.slide) soloBlend = 0;
      const release = ease(1, 0, soloBlend);
      L.angle = mix(anchored, L.angle, release);
      if (soloBlend > 0) {
        L.slide = soloBlend < 1 ? 1 : 0;
        L.lift = L.slide * .66 * Math.sin(PI * release) ** 2;
      }
      if (soloBlend <= 0) solo = false;
    }
    if (from === RIM && to !== RIM && progress < 1) {
      // 开指后留在离盘点，不被仍在转动的方向盘甩走。
      const track = (1 - ease(.05, .155, travel)) * (departSlide > 0 ? 0 : 1);
      const coast = departSlide > 0 ? departSpeed * .028 * (1 - Math.exp(-travel / .028)) : 0;
      R.angle = departure + (s - departSteer) * track + coast;
      R.slide = departSlide * (1 - ease(.20, .45, progress));
      R.lift = departLift * (1 - ease(0, .65, progress));
    }
    if (to !== RIM && progress >= 1) {
      R.angle = rest[1]; R.lift = R.slide = 0;
    }
  }

  // 突然反打时限制换手角加速度。落后于抓点时松指，追上后才重新扣紧。
  function catchWheel(a, h, dt) {
    const wanted = (a.angle - h.rimAngle) / dt;
    const maxChange = 445 * dt;
    const next = clamp(wanted, a.speed - maxChange, a.speed + maxChange);
    a.speed = clamp(next, -21, 21);
    if (Math.abs(a.speed - wanted) > 1e-6) {
      a.angle = h.rimAngle + a.speed * dt;
      a.slide = Math.max(.70, a.slide);
    }
  }

  function fingers(i, h, a, moving, dt) {
    let widest = 0;
    for (let f = 0; f < 4; ++f) {
      // 松开由食指到小指，收回顺序相反。松杆时先张指再转腕。
      const delay = .013 * f * a.duration;
      const start = from === RIM ? .023 : .002;
      const open = moving ? ease(start + delay, start + delay + .043, travel)
        * (1 - ease(duration * .60 + .010 * (3-f), duration * .94 + .010 * (3-f), travel)) : 0;
      const tap = count > 0 ? .68 * pulse(0, .075, .175, count % 2.65 - .29 - i * .37 - .092 * f) : 0;
      const pad = f === 0 && (direction > 0 ? i === 1 : i === 0) ? .94 * flick : 0;
      // 盘面滑过时先解除指根锁定，远端四指依次舒展，重新握紧由小指带头。
      const rate = a.slide > a.loosen[f] ? 62 - 11 * f : 33 + 10 * f;
      a.loosen[f] = follow(a.loosen[f], a.slide, rate, dt);
      const loose = Math.max(Math.min(a.slide, .49), a.loosen[f]);
      const spread = Math.max(open, loose, tap, pad);
      widest = Math.max(widest, spread);
      const squeeze = (1 - spread) * (strain * .09 + .06 * h.hb + .042 * Math.abs(shiftKick) * h.lever);
      const curl = h.curl[f], scale = .955 + .03 * f;
      for (let j = 0; j < 3; ++j) {
        const extension = j ? Math.max(open, a.loosen[f], tap, pad) : spread;
        curl[j] = mix(CLOSED[j] * (scale + squeeze), OPEN[j], extension);
      }
    }
    a.spread = follow(a.spread, widest, 43, dt);
    h.thumb = -25 * a.spread - 4 * h.lever + 2 * strain;
  }

  function animateArm(i, dt, q) {
    const a = arms[i], h = out.hands[i], mirror = i ? 1 : -1;
    if (h.rim > .9999 && (i === 0 || (to === RIM && progress === 1))) catchWheel(a, h, dt);
    else a.speed = to === RIM ? clamp((a.angle - h.rimAngle) / dt, -20, 20) : 0;
    const u = travel / duration, moving = i && from !== to && u < 1.14;
    // 反打的一帧内不突然切换「离盘」与「贴盘」两种高度。
    a.motion += clamp(a.lift - a.motion, -dt * 12, dt * 11);
    a.lift = a.motion;
    const path = moving ? arc * pulse(.12, .54, 1, u) : 0;
    const prep = moving ? .005 * arc * pulse(0, .145, .32, u) : 0;
    const settle = i && to === RIM && from !== RIM ? .0034 * arc * pulse(.9, 1.04, 1.28, u) : 0;
    const right = i === 1, bar = right ? h.lever + h.hb : 0;
    a.micro += dt;
    if (a.micro >= a.period) {
      a.micro -= a.period;
      correction(a, i);
    }
    const small = (1 - ease(.16, .74, Math.abs(steer))) * sat((q.speed || 0) / 6);
    const tweak = small * a.amp * pulse(0, .37 + .075 * Math.sin(a.phase), 1, a.micro / a.period);
    const buzz = vibration * (.76 * Math.sin(48 * time + i * 2) + .24 * Math.sin(73 * time + i));
    const c = Math.cos(a.angle), s = Math.sin(a.angle);
    const radial = .021 * a.lift + .58 * tweak + buzz + prep - settle;
    h.rimAngle = a.angle;
    h.off[0] = c * radial - s * tweak + .014 * path;
    h.off[1] = s * radial + c * tweak + .036 * path;
    h.off[2] = .044 * a.lift + .042 * path + .47 * buzz + .6 * tweak - prep;
    const side = a.angle - rest[i];
    const reach = right ? mix(+(from !== RIM), +(to !== RIM), ease(0, .57, u)) : 0;
    const wrist = right ? mix(+(from !== RIM), +(to !== RIM), twisting) : 0;
    const brake = right ? mix(+(from === BRAKE), +(to === BRAKE), twisting) : 0;
    const shoulder = right ? shiftKick : .18 * shiftKick;
    const extension = (1 - bar) * Math.sin(side) * mirror;
    const tension = right ? -out.hb / .30 : 0;
    const over = right && to !== RIM ? arc * pulse(.88, 1.04, 1.34, u) : 0;
    h.shoulder[0] = -.019 * reach - .008 * mirror * extension - gx * .003;
    h.shoulder[1] = .017 * extension - .009 * reach + .005 * flight - .007 * landing;
    h.shoulder[2] = .018 * extension + .011 * shoulder - .021 * tension + .004 * over
                  + .008 * strain - .004 * prep / .005;
    a.lead = follow(a.lead, reach, 38, dt);
    h.elbow = .105 * a.lead + .13 * flight + .11 * landing + .078 * a.lift + .066 * tension
            + .036 * strain + .033 * extension;
    const leadTurn = clamp(steerSpeed * .007, -.1, .1);
    h.rot[0] = clamp(.09 * extension - .17 * wrist + .08 * path + .09 * shoulder - .09 * tension, -.49, .49);
    h.rot[1] = .22 * wrist + .085 * brake - .09 * mirror * a.lift + .03 * over;
    h.rot[2] = clamp((-.14 * side - leadTurn) * (1 - wrist) + .26 * wrist + .12 * brake, -.48, .48);
    fingers(i, h, a, moving, dt);
  }

  function pedals(dt, q) {
    const left = out.feet[0], right = out.feet[1];
    const br = sat(q.brake || 0), gas = sat(q.throttle || 0);
    footHold = br > .02 ? .24 : Math.max(0, footHold - dt);
    const waiting = q.turn?.grade <= 2 && q.turn.tta < .82 && q.turn.tta > 0;
    left.x = follow(left.x, footHold > 0 || waiting ? 1 : 0, footHold > 0 ? 29 : 14, dt);
    left.press = follow(left.press, br, 32, dt);
    left.lift = sat(.84 * Math.sin(PI * left.x) + .15 * left.x * (1 - left.press));
    right.press = follow(right.press, gas, 29, dt);
    right.lift = follow(right.lift, .50 * (1 - gas) + .47 * Math.max(0, right.press - gas), 23, dt);
  }

  function navigator(dt, q, bend) {
    const danger = Math.max(Math.abs(bend), sat((Math.abs(gx) - .46) * 1.9), strain,
        q.airborne ? 1 : sat(-gy * 1.45), sat(landing), shock * (1 - ease(.33, .91, hitTime)));
    co.brace = follow(co.brace, danger, danger > co.brace ? 24 : 5, dt);
    const brace = co.brace;
    const driving = Math.abs(q.speed || 0) > 3 && q.mode !== 'finish';
    if (driving) { upIn -= dt; flipIn -= dt; }
    upTime += dt;
    if (upIn <= 0 && flipTime >= flipLength) {
      upLength = .4 + .5 * rnd(); upTime = 0; upIn = 2 + 3 * rnd();
    }
    const looking = upTime < upLength || danger > .76 || q.mode === 'finish';
    glance = follow(glance, looking ? 1 : 0, 12, dt);
    if (flipIn <= 0 && !looking && brace < .32 && driving) {
      flipTime = 0; flipLength = 1.05 * variation(); flipIn = 7 + 6 * rnd();
    }
    // 危险中先护住书，放慢当前翻页，不从半页跳回首页。
    flipTime += dt * (1 - .84 * brace);
    const u = flipTime / flipLength;
    const pinch = pulse(.12, .23, .38, u);
    const rub = pinch * Math.sin(2 * PI * (u - .12) / .105);
    co.reach = sat(ease(0, .2, u) - ease(.62, .98, u) - .036 * pinch + .03 * rub);
    co.page = u >= 1 ? 0 : .038 * pinch + ease(.285, .84, u) * (1 - .038 * pinch);
    for (let f = 0; f < 4; ++f) {
      const grip = co.curl[f], tip = (f < 2 ? 1 : .28) * (pinch + .17 * rub);
      const hold = (1 - .14 * f) * brace;
      grip[0] = 46 - 15 * co.reach + 18 * tip + 6 * hold;
      grip[1] = 48 - 18 * co.reach + 24 * tip + 10 * hold;
      grip[2] = 30 - 10 * co.reach + 13 * tip + 4 * hold;
    }
    const b = co.chest, h = co.head, book = co.book;
    b.rx = .065 * gz + 1.18 * nod + .044 * brace + .004 * Math.sin(1.68 * time);
    b.ry = .021 * glance * look - .031 * co.reach;
    b.rz = .101 * gx * (1 - .26 * brace) + 1.14 * side;
    b.dy = out.chest.dy * 1.09 - .006 * brace;
    h.rx = .49 * (1 - glance) + .078 * hz + 1.1 * (out.head.rx + .02 - .062 * hz);
    h.ry = .75 * look * glance + .024 * Math.sin(1.73 * time) * (1 - glance);
    h.rz = -.068 * hx + .11 * hitX * shock * pulse(.04, .16, .46, hitTime);
    const damp = 1 - .74 * brace;
    book.rx = damp * (.041 * gz + .013 * Math.sin(time * 2.3) + nod) - .033 * brace;
    book.ry = -.021 * co.reach + .007 * rub;
    book.rz = damp * (.059 * gx + side) + .012 * pinch;
    book.dy = damp * (.55 * b.dy + 1.8 * vibration * Math.sin(43 * time)) - .018 * brace;
  }

  function update(dt, q) {
    dt = clamp(dt, .00001, .05);
    time += dt;
    count = q.mode === 'countdown' ? count + dt : 0;
    steer = q.steer || 0;
    steerSpeed = (steer - lastSteer) / dt;
    const turn = q.turn;
    const bend = turn && turn.grade <= 2 && turn.tta >= 0
      ? Math.sign(turn.dir) * (1 - .18 * turn.grade) * ease(1.22, .34, turn.tta) : 0;
    controls(dt, q);
    lastSteer = steer;
    dynamics(dt, q, bend);
    steering(dt, q);
    animateArm(0, dt, q); animateArm(1, dt, q);
    pedals(dt, q);
    navigator(dt, q, bend);
    return out;
  }
  reset();
  return { update, reset, out };
}
