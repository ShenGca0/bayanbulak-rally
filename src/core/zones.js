// Where the comic world lies on a stage. Short stages: one stretch, about a third of the way. The whole road: two to four stretches that
// together cover a third to a half of it. Never in or near the tunnel, never over the start or the finish. Pure.
export const zoneShare = L => L > 15000 ? [1 / 3, 1 / 2] : [.31, .36];
export function planZones(st, tunnel, rnd = Math.random) {
  const L = Math.abs(st.to - st.from), dir = st.to < st.from ? -1 : 1, big = L > 15000, lead = Math.min(420, L * .08), tail = Math.min(320, L * .08), gap = 650, MIN = 1100;
  // free stretches measured along the way from the start
  const q = s => (s - st.from) * dir, ta = Math.min(q(tunnel[0]), q(tunnel[1])) - 130, tb = Math.max(q(tunnel[0]), q(tunnel[1])) + 170, free = [];
  if (ta > lead) free.push([lead, Math.min(ta, L - tail)]); if (tb < L - tail) free.push([Math.max(tb, lead), L - tail]); if (!free.length || ta > L - tail || tb < lead) { free.length = 0; free.push([lead, L - tail]); }
  const [lo, hi] = zoneShare(L), room = free.map(f => f[1] - f[0]), out = (a, b) => ({ a: st.from + dir * a, b: st.from + dir * b, len: b - a });
  for (let i = 0; i < 400; i++) {
    const n = big ? 2 + Math.min(2, Math.floor(rnd() * 3)) : 1, total = L * (lo + (hi - lo) * rnd()), w = Array.from({ length: n }, () => .6 + rnd()), sw = w.reduce((a, b) => a + b, 0), len = w.map(x => x / sw * total);
    if (len.some(x => x < Math.min(MIN, total))) continue;
    // hand the stretches out in order, then spread what is left over as gaps
    const cut = free.length < 2 ? 0 : Math.floor(rnd() * (n + 1)), sets = free.length < 2 ? [len] : [len.slice(0, cut), len.slice(cut)], list = []; let ok = true;
    sets.forEach((g, k) => { const spare = room[k] - g.reduce((a, b) => a + b, 0) - gap * Math.max(0, g.length - 1); if (g.length && spare < 0) { ok = false; return; } const c = g.map(() => rnd()).sort((a, b) => a - b); let at = free[k][0]; g.forEach((x, j) => { const a = at + spare * (c[j] - (j ? c[j - 1] : 0)); list.push(out(a, a + x)); at = a + x + gap; }); });
    if (ok) return list;
  }
  const f = free[room[0] > (room[1] || 0) ? 0 : 1] || free[0], x = Math.min(f[1] - f[0], L * lo); return [out(f[0], f[0] + x)];
}
