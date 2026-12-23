// Per-car chassis/driveline tuning on top of the real numbers in cars/specs.js. Pure: no DOM.

// cdA/clA in m²; na = fraction of torque available with zero boost; izz = yaw inertia / (m*a*b);
// fF/fR = ride frequencies Hz; arbF/arbR N/m; cDiff/fDiff/rDiff = [preload Nm, lock ramp per Nm drive torque, viscous Nm/(rad/s)]
export const TUNING = {
  polo: {
    cdA: 1.62, na: 0.52, spool: [1800, 4600], izz: 1.04, fF: 2.25, fR: 2.45, zb: 0.50, zr: 0.75, arbF: 21000, arbR: 15000,
    cDiff: [120, 0.55, 220], fDiff: [60, 0.30, 90], rDiff: [80, 0.45, 110], bias: 0.63, lock: 33, mu: 1.0, muR: 1.02, lx: 0.995,
    aeroF: 0.43, launch: 4300, antiLag: 0.65, boostBar: 2.4, eff: 0.86, hRoll: [0.11, 0.15], ls: 0.085,
  },
  quattro: {
    cdA: 2.38, na: 0.40, spool: [2800, 5400], izz: 0.90, fF: 2.05, fR: 2.2, zb: 0.45, zr: 0.68, arbF: 18000, arbR: 15000,
    cDiff: [200, 0.60, 260], fDiff: [40, 0.20, 70], rDiff: [120, 0.55, 130], bias: 0.60, lock: 34, mu: 0.988, muR: 1.0, lx: 1.14,
    aeroF: 0.40, launch: 6100, antiLag: 0.45, boostBar: 2.1, eff: 0.85, hRoll: [0.11, 0.16], ls: 0.10,
  },
  delta: {
    cdA: 1.90, na: 0.46, spool: [2000, 4300], izz: 0.98, fF: 2.1, fR: 2.25, zb: 0.48, zr: 0.72, arbF: 17500, arbR: 15500,
    cDiff: [100, 0.45, 180], fDiff: [40, 0.22, 70], rDiff: [100, 0.50, 120], bias: 0.61, lock: 34, mu: 0.99, muR: 0.995, lx: 1.0,
    aeroF: 0.45, launch: 4100, antiLag: 0.6, boostBar: 1.9, eff: 0.85, hRoll: [0.11, 0.15], ls: 0.095,
  },
  impreza: {
    cdA: 1.60, na: 0.50, spool: [1900, 4200], izz: 1.08, fF: 2.15, fR: 2.3, zb: 0.52, zr: 0.78, arbF: 20000, arbR: 15000,
    cDiff: [130, 0.50, 200], fDiff: [60, 0.28, 90], rDiff: [90, 0.45, 110], bias: 0.62, lock: 33, mu: 0.995, muR: 1.015, lx: 0.995,
    aeroF: 0.44, launch: 4200, antiLag: 0.6, boostBar: 2.0, eff: 0.85, hRoll: [0.10, 0.14], ls: 0.085,
  },
};

export const WHEEL_I = 1.2;      // kg m² per wheel (wheel, tyre, hub, shaft share)
export const BUMP = 0.11, DROOP = 0.10; // suspension travel from static, m

/** Everything the simulation needs, derived once per car. */
export function derive(spec) {
  const t = TUNING[spec.id] || TUNING.polo;
  const m = spec.mass, wb = spec.wheelbase, a = wb * (1 - spec.weightF), b = wb * spec.weightF, R = spec.wheelR, h = spec.cgH;
  const wheels = [0, 1, 2, 3].map(i => {
    const front = i < 2, x = (i % 2 ? -1 : 1) * (front ? spec.trackF : spec.trackR) / 2, z = front ? a : -b;
    const sprung = m * (front ? spec.weightF : 1 - spec.weightF) / 2, f = front ? t.fF : t.fR;
    const k = sprung * (2 * Math.PI * f) ** 2, cc = 2 * Math.sqrt(k * sprung);
    return { x, z, front, F0: sprung * 9.81, k, cb: cc * t.zb, cr: cc * t.zr, arb: front ? t.arbF : t.arbR };
  });
  const over = spec.L - wb, zf = a + over * 0.52, zr = -(b + over * 0.48), hw = spec.W / 2;
  const yl = -h + 0.24, yb = -h + 0.80, yr = spec.H - h - 0.03;
  const hull = [ // [x,y,z]  body points that may touch terrain
    [hw - .06, yl, zf], [-hw + .06, yl, zf], [0, yl, zf + .04], [hw - .06, yl, zr], [-hw + .06, yl, zr], [0, yl, zr - .04],
    [hw, yl, 0], [-hw, yl, 0],
    [hw - .08, yb, zf - .12], [-hw + .08, yb, zf - .12], [hw - .06, yb, zr + .1], [-hw + .06, yb, zr + .1], [hw, yb, 0], [-hw, yb, 0],
    [0.62, yr, 0.2], [-0.62, yr, 0.2], [0.62, yr, -1.0], [-0.62, yr, -1.0],
    [0.55, -h + .17, a - .42], [-0.55, -h + .17, a - .42], [0.55, -h + .17, -b + .42], [-0.55, -h + .17, -b + .42],
  ];
  const izz = m * a * b * t.izz;
  return {
    spec, t, m, a, b, wb, R, h, wheels, hull, zf, zr, hw,
    I: [izz * 0.95, izz, m * 0.36] /* pitch(X), yaw(Y), roll(Z) */,
    lock: t.lock * Math.PI / 180, Fz0: m * 9.81 / 4,
  };
}
