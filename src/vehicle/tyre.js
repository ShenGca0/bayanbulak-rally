// Surfaces and the combined-slip tyre. Pure: no DOM.
// Model: similarity-method magic formula. Slips are normalised by their peak values (sx = kappa/kappaPeak,
// sy = tan(alpha)/tan(alphaPeak)), one curve F(rho) = mu*Fz*sin(C*atan(B*rho)) is evaluated on rho = |(sx,sy)| and split by
// direction. B = tan(pi/2C) puts the peak at rho = 1. Loose surfaces add a "wedge" that keeps the force rising at large slip.

export const SURF_N = 7; // ASPHALT, GRAVEL, SHOULDER, GRASS, ROCK, SNOW, CONCRETE (core/world.js order)
export const TUNNEL = SURF_N; // extra table slot: concrete inside the tunnel, never weathered

const P = (mu, kp, apDeg, C, rr, wedge, loose, sigX, sigY, lx) => ({ mu, lx, kp, ta: Math.tan(apDeg * Math.PI / 180), C, rr, wedge, loose, sigX, sigY, B: 0, snow: 0 });
//                    mu    kPeak aPeak  C    roll  wedge loose sigX  sigY  long/lat
const DRY = [
  /* asphalt  */ P(1.285, 0.10, 7.5, 1.45, 0.013, 0.00, 0.0, 0.12, 0.30, 0.885),
  /* gravel   */ P(0.785, 0.20, 14.0, 1.22, 0.028, 0.12, 1.0, 0.18, 0.40, 0.87),
  /* shoulder */ P(0.710, 0.20, 14.0, 1.22, 0.045, 0.10, 1.0, 0.18, 0.40, 0.87),
  /* grass    */ P(0.560, 0.17, 12.0, 1.32, 0.065, 0.06, 0.7, 0.18, 0.40, 0.90),
  /* rock     */ P(0.800, 0.13, 10.0, 1.35, 0.035, 0.00, 0.3, 0.14, 0.32, 0.92),
  /* snow     */ P(0.505, 0.135, 9.5, 1.20, 0.034, 0.13, 0.8, 0.14, 0.31, 0.93),
  /* concrete */ P(1.245, 0.10, 7.5, 1.45, 0.012, 0.00, 0.0, 0.12, 0.30, 0.895),
];
const WET_LOSS = [0.24, 0.07, 0.16, 0.30, 0.26, 0.02, 0.24];
const sstep = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a + (b - a) * t;

/** Weather-adjusted surface table. Call update(env) once per frame (or whenever env changes). */
export function createGripTable() {
  const table = Array.from({ length: SURF_N + 1 }, () => ({ ...DRY[0] }));
  const set = (o, src) => { for (const k in src) o[k] = src[k]; };
  function update(env) {
    const wet = Math.min(1, env?.wetness || 0), sc = sstep(0.05, 0.7, env?.snowCover || 0), ice = Math.min(1, env?.ice || 0);
    for (let i = 0; i < SURF_N; i++) {
      const o = table[i]; set(o, DRY[i]);
      o.mu *= 1 - wet * WET_LOSS[i];
      o.snow = i === 5 ? 1 : sc;
      if (i !== 5 && sc > 0) { // settled snow buries the surface
        const s = DRY[5];
        o.mu = mix(o.mu, s.mu, sc); o.lx = mix(o.lx, s.lx, sc); o.kp = mix(o.kp, s.kp, sc); o.ta = mix(o.ta, s.ta, sc); o.C = mix(o.C, s.C, sc);
        o.rr = mix(o.rr, Math.max(s.rr, o.rr), sc); o.wedge = mix(o.wedge, s.wedge, sc); o.loose = mix(o.loose, 1, sc);
        o.sigX = mix(o.sigX, s.sigX, sc); o.sigY = mix(o.sigY, s.sigY, sc);
      }
      if (ice > 0) { const k = ice * 0.8; o.mu = mix(o.mu, 0.36, k); o.kp = mix(o.kp, 0.11, k); o.ta = mix(o.ta, Math.tan(8 * Math.PI / 180), k); o.wedge *= 1 - 0.5 * k; }
      o.B = Math.tan(Math.PI / (2 * o.C));
    }
    set(table[TUNNEL], DRY[6]); table[TUNNEL].B = Math.tan(Math.PI / (2 * DRY[6].C)); table[TUNNEL].snow = 0;
  }
  update(null);
  return { table, update };
}

/** Normalised force curve: 0 at rho=0, 1 at rho=1. */
export function curve(p, rho) {
  let f = Math.sin(p.C * Math.atan(p.B * rho));
  if (p.wedge > 0 && rho > 1) f += p.wedge * sstep(1, 3.5, rho);
  return f;
}
