// Temporary structures standing on the road: a kicker (jump) on a straight, a banked velodrome board on the outside of a bend.
// Pure geometry shared by the physics (World.groundAt) and the visible mesh, so what you see is what you drive on.
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ease = x => x * x * (3 - 2 * x);

/** straights and bends between s0 and s1 (driving in direction dir) that can carry something; chance 0..1 each, but never more than about 450 m of nothing where the road allows it */
export function planDecks(world, s0, s1, dir, rnd = Math.random, chance = .6) {
  const T = world.track.tunnel, o = {}, L = Math.abs(s1 - s0), all = [], at = q => world.sample(s0 + dir * q, o), tun = q => { const s = s0 + dir * q; return s > T[0] - 25 && s < T[1] + 25; };
  // jumps: up to 45 m of run-up and at least 80 m of straight road to come down on; the slightly bent straights (second pass) only fill gaps
  for (const [r0, p] of [[330, chance * 1.6], [210, 0]]) for (let q = 60; q < L - 150; q += 5) {
    let run = 0; while (run < 170 && q + run < L - 20 && !tun(q + run) && Math.abs(at(q + run).k) < 1 / r0) run += 5;
    if (run < 105) { q += Math.max(0, run - 5); continue; }
    const k = cl((run - 105) / 60), len = 13 + 3 * k, a = q + Math.max(25, Math.min(45, run - 80 - len)); all.push({ p, kind: 'jump', dir, q0: a, q1: a + len, s0: s0 + dir * a, len, H: .78 + .34 * k, side: 0, room: q + run - a - len }); q += run + 60;
  }
  // banked boards: one per bend, on the outside; the wide bends (tier 2) are only used to fill a gap
  for (const [r0, r1, p] of [[85, 130, chance * .85], [150, 210, 0]]) for (let q = 40; q < L - 60; q += 4) {
    if (Math.abs(at(q).k) < 1 / r0 || tun(q)) continue; const sg = Math.sign(o.k), a = q; let pk = 0;
    while (q < L - 40 && !tun(q) && at(q).k * sg > 1 / r1) { pk = Math.max(pk, Math.abs(o.k)); q += 4; }
    const b = q; if (b - a < 24 || b - a > 190) continue; const q0 = a - 12, q1 = b + 10; all.push({ p, kind: 'bank', dir, q0, q1, s0: s0 + dir * q0, len: q1 - q0, H: 1.45 + .6 * cl((pk - 1 / 85) * 28), side: -sg });
  }
  const list = [], fits = c => !list.some(d => c.q0 < d.q1 + (d.kind === 'jump' ? 92 : 42) && d.q0 < c.q1 + (c.kind === 'jump' ? 92 : 42));
  for (const c of all) if (c.p && rnd() < Math.min(1, c.p) && fits(c)) list.push(c);
  // long gaps: the fitting piece nearest to the middle of the widest one goes in, until none is wide or nothing fits
  for (let n = 0, dead = []; n < 24; n++) {
    list.sort((x, y) => x.q0 - y.q0); let w = 450, g = null; for (let i = 0; i <= list.length; i++) { const a = i ? list[i - 1].q1 : 0, b = i < list.length ? list[i].q0 : L; if (b - a > w && !dead.includes(a)) { w = b - a; g = [a, b]; } }
    if (!g) break; const m = (g[0] + g[1]) / 2, c = all.filter(x => !list.includes(x) && x.q0 > g[0] && x.q1 < g[1] && fits(x)).sort((x, y) => Math.abs(x.q0 - m) - Math.abs(y.q0 - m))[0]; if (c) list.push(c); else dead.push(g[0]);
  }
  return list.sort((x, y) => x.q0 - y.q0);
}

const R = { h: 0, hs: 0, hd: 0, deck: null };
/** height above the road and its slopes along s and d */
export function deckAt(list, s, d, hw) {
  for (let i = 0; i < list.length; i++) {
    const k = list[i], x = (s - k.s0) * k.dir; if (x <= 0 || x >= k.len) continue; const u = x / k.len;
    if (k.kind === 'jump') { if (Math.abs(d) > hw + .25) return null; R.h = k.H * u * u * (3 - u) * .5; R.hs = k.dir * k.H * (3 * u - 1.5 * u * u) / k.len; R.hd = 0; R.deck = k; return R; }
    const w = 1.32 * hw + .3, t = cl((k.side * d + .32 * hw) / w); if (t <= 0) return null; const f = Math.min(20, k.len * .4), a = cl(x / f), b = cl((k.len - x) / f), E = ease(a) * ease(b);
    R.h = k.H * t * t * E; R.hd = t < 1 ? k.side * k.H * 2 * t / w * E : 0; R.hs = k.dir * k.H * t * t * (a < 1 ? 6 * a * (1 - a) / f * ease(b) : b < 1 ? -6 * b * (1 - b) / f * ease(a) : 0); R.deck = k; return R;
  }
  return null;
}
