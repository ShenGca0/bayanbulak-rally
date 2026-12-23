// Per-car engine voicing. Firing orders and intervals are the real ones; header lags / bank imbalance are what
// separates the cars by ear: they put energy on the non-firing engine orders.
//   cyl, order : firing order (1-based cylinder numbers), even intervals of 720/cyl crank degrees
//   lag[c]     : extra exhaust-runner delay of cylinder c+1 in milliseconds
//   amp[c]     : pulse amplitude of cylinder c+1 (runner loss)
//   atk[c]     : multiplier on the blow-down attack of cylinder c+1 (long runners smear the pulse)
export const PROFILES = {
  // modern WRC 1.6/2.0 I4T: tight, clean, bright, very active anti-lag
  polo: {
    recTop: .8, recGain: 1.3, // the stand-in recordings stop at 3800 rpm
    cyl: 4, order: [1, 3, 4, 2], lag: [0, .03, .01, .04], amp: [1, .985, 1.01, .99], atk: [1, 1, 1, 1],
    attack: 8, decay: 48, rasp: 5.5, turb: .2, grain: .15, grainHz: 2600, jitter: .018, idleJitter: .10,
    pipe: [7.4, -.42, 3400], formants: [[135, 1.1, 1.1], [640, 2.4, 1.15], [1650, 2.8, 1.0], [3300, 3.2, .55]], dry: .55,
    drive: 1.35, asym: .12, tone: [1900, 10500], level: .95,
    intake: .55, turbo: { level: .5, base: 4200, span: 6200, rpmLo: 1600, rpmHi: 3000, down: .5, ratio: 1.503, q: 9, tone: .5, tone2: .1, air: 2.0 }, lift: 'bov', als: 1.0, crackle: 1.0, shiftBang: .75,
    whine: { teeth: 31, level: .55, gearTeeth: [13, 17, 21, 25, 28, 31] },
  },
  // Audi five: 1-2-4-5-3, 144 deg; uneven manifold gives the half-order warble
  quattro: {
    recGain: 1.6,
    cyl: 5, order: [1, 2, 4, 5, 3], lag: [0, .40, .12, .50, .22], amp: [1.08, .82, 1.11, .85, .96], atk: [1, 1.5, 1, 1.4, 1.15],
    attack: 10, decay: 62, rasp: 3.6, turb: .3, grain: .4, grainHz: 1900, jitter: .035, idleJitter: .16,
    pipe: [9.6, -.55, 2900], formants: [[120, 1.3, 1.05], [455, 3.4, 1.45], [1020, 4.0, 1.15], [2350, 3.0, .5]], dry: .5,
    drive: 1.75, asym: .22, tone: [1500, 7800], level: .92,
    intake: .8, turbo: { level: 1.75, base: 850, span: 3500, rpmLo: 3000, rpmHi: 5600, down: .7, ratio: 2.02, q: 3, tone: .42, tone2: .2, air: 3.6 }, lift: 'flutter', als: .55, crackle: .65, shiftBang: .9,
    whine: { teeth: 17, level: 1.0, gearTeeth: [12, 16, 20, 24, 27, 29] },
  },
  // Delta HF: raspy two-litre four, more mechanical
  delta: {
    recGain: 1.6,
    cyl: 4, order: [1, 3, 4, 2], lag: [0, .16, .07, .22], amp: [1, .90, 1.07, .93], atk: [1, 1.15, 1, 1.1],
    attack: 7, decay: 66, rasp: 8.5, turb: .42, grain: .55, grainHz: 2400, jitter: .045, idleJitter: .17,
    pipe: [10.8, -.58, 2600], formants: [[98, 1.4, 1.25], [345, 2.8, 1.2], [1180, 3.8, 1.35], [2750, 2.6, .7]], dry: .45,
    drive: 2.3, asym: .28, tone: [1500, 8800], level: .9,
    intake: .7, turbo: { level: 1.05, base: 2100, span: 4700, rpmLo: 2400, rpmHi: 4400, down: .4, ratio: 1.503, q: 7, tone: .55, tone2: .14, air: 2.4 }, lift: 'flutter', als: .6, crackle: .75, shiftBang: .8,
    whine: { teeth: 22, level: 1.1, gearTeeth: [13, 16, 20, 23, 27, 30] },
  },
  // EJ flat four 1-3-2-4: cylinders 2 and 4 (left bank) have the long unequal headers -> burble
  impreza: {
    recGain: 1.4,
    cyl: 4, order: [1, 3, 2, 4], lag: [0, .86, .07, .98], amp: [1.09, .70, 1.04, .66], atk: [1, 2.2, 1.05, 2.4],
    attack: 12, decay: 82, rasp: 2.6, turb: .26, grain: .35, grainHz: 1500, jitter: .05, idleJitter: .15,
    pipe: [12.6, -.6, 2100], formants: [[78, 1.5, 1.5], [176, 1.5, 1.25], [690, 2.6, .85], [1600, 2.2, .4]], dry: .6,
    drive: 1.85, asym: .3, tone: [1100, 6200], level: 1.02,
    intake: .55, turbo: { level: .8, base: 1400, span: 3900, rpmLo: 2100, rpmHi: 4100, down: .45, ratio: 2.51, q: 5, tone: .6, tone2: .1, air: 2.6 }, lift: 'bov', als: .5, crackle: .55, shiftBang: .65,
    whine: { teeth: 26, level: .7, gearTeeth: [13, 17, 21, 25, 29, 32] },
  },
};
export const profileFor = (id, spec) => {
  const base = PROFILES[id] || PROFILES[spec?.engine?.layout === 'I5T' ? 'quattro' : spec?.engine?.layout === 'F4T' ? 'impreza' : 'polo'];
  const e = spec?.engine || {}, g = spec?.gears || [];
  // spool time constant scales with the real car's turbo lag (quattro .75 s ... Polo .28 s)
  const up = .6 * (e.turboLag || .4);
  return { ...base, turbo: { ...base.turbo, up }, idle: e.idle || 1300, redline: e.redline || 7800, final: spec?.final || 4.4, wheelR: spec?.wheelR || .32, gears: g.length ? [...g] : [3, 2.1, 1.65, 1.3, 1.08, .9] };
};
