// Pace notes derived from the real centreline. Pure functions: no DOM, no three (tested in Node, work/ui).
//
// Grades are by the tightest radius of the corner (smoothed curvature): 1 is slowest, 6 nearly flat.
// 发卡 = 150° or more with a radius under 30 m. Short kinks (< 28°) are called one grade faster.

export const HAIRPIN = 0;
export const GRADE_RADII = [24, 34, 48, 68, 100, 190]; // upper radius (m) for grades 1..6
// spoken scale of the recorded co-driver: hairpin, square, then one (tight) to five (nearly flat)
const NUM = ['', '直角', '一', '二', '三', '四', '五'];
const DEG = 180 / Math.PI;

export const gradeOfRadius = r => { for (let g = 0; g < GRADE_RADII.length; g++) if (r < GRADE_RADII[g]) return g + 1; return 7; };

/** Rounds a gap in metres to the figures a co-driver actually says. */
export function roundDistance(m) {
  if (m < 100) return Math.round(m / 10) * 10;
  if (m < 200) return [100, 120, 150, 180, 200].reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a);
  return Math.round(m / 50) * 50;
}

/** 30 → 三十, 150 → 一百五, 250 → 两百五, 1050 → 一千零五十 */
export function numberCN(n) {
  const d = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (n < 10) return d[n];
  if (n < 100) return d[n / 10 | 0] + '十' + (n % 10 ? d[n % 10] : '');
  const lead = v => v === 2 ? '两' : d[v];
  if (n < 1000) {
    const h = n / 100 | 0, r = n % 100;
    if (!r) return lead(h) + '百';
    if (r < 10) return lead(h) + '百零' + d[r];
    if (r % 10 === 0) return lead(h) + '百' + d[r / 10];
    return lead(h) + '百' + d[r / 10 | 0] + '十' + d[r % 10];
  }
  const k = n / 1000 | 0, r = n % 1000;
  if (!r) return lead(k) + '千';
  if (r % 100 === 0) return lead(k) + '千' + d[r / 100];
  return lead(k) + '千' + (r < 100 ? '零' : '') + numberCN(r);
}

function smoothK(T) {
  const out = new Float32Array(T.n);
  for (let i = 0; i < T.n; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(T.n - 1, i + 2); j++) { s += T.k[j]; c++; }
    out[i] = s / c;
  }
  return out;
}

/** Raw corner segments: contiguous same-sign curvature with hysteresis, short same-way gaps merged. */
export function findCorners(T) {
  const k = smoothK(T), ON = 1 / 200, OFF = 1 / 300, segs = [];
  let cur = null;
  for (let i = 0; i < T.n; i++) {
    const a = Math.abs(k[i]), sg = Math.sign(k[i]);
    if (cur && (a < OFF || sg !== cur.dir)) { segs.push(cur); cur = null; }
    if (!cur && a > ON) cur = { a: i, b: i, dir: sg };
    if (cur) cur.b = i;
  }
  if (cur) segs.push(cur);
  const merged = [];
  for (const s of segs) {
    const p = merged[merged.length - 1];
    if (p && p.dir === s.dir && (s.a - p.b) * T.ds <= 14) p.b = s.b; else merged.push({ ...s });
  }
  const out = [];
  for (const s of merged) {
    // trim the long gentle tails so entry/exit points are where the driver actually turns
    let peak = 0;
    for (let i = s.a; i <= s.b; i++) peak = Math.max(peak, Math.abs(k[i]));
    const th = Math.min(peak * .3, 1 / 160);
    while (s.a < s.b && Math.abs(k[s.a]) < th) s.a++;
    while (s.b > s.a && Math.abs(k[s.b]) < th) s.b--;
    let ang = 0;
    for (let i = s.a; i <= s.b; i++) ang += k[i] * T.ds;
    const deg = Math.abs(ang) * DEG, len = (s.b - s.a) * T.ds, r = 1 / peak;
    if (deg < 10 || r > 190) continue;
    // tightest radius in the first and last third of the bend, for tightens / opens
    let p1 = 0, p3 = 0;
    const span = s.b - s.a + 1;
    for (let i = s.a; i <= s.b; i++) {
      const t = (i - s.a) / span, a = Math.abs(k[i]);
      if (t < 1 / 3) p1 = Math.max(p1, a); else if (t >= 2 / 3) p3 = Math.max(p3, a);
    }
    out.push({ s: s.a * T.ds, e: s.b * T.ds, dir: s.dir, deg, len, r, r1: p1 ? 1 / p1 : r, r3: p3 ? 1 / p3 : r });
  }
  return out;
}

function classify(c) {
  const hairpin = c.deg >= 148 && c.r < 24;
  let g = hairpin ? HAIRPIN : Math.min(6, gradeOfRadius(c.r)), tighten = 0, open = false;
  if (!hairpin && c.len >= 60 && c.deg >= 45) {
    const g1 = Math.min(6, gradeOfRadius(c.r1)), g3 = Math.min(6, gradeOfRadius(c.r3));
    if (c.r1 > c.r3 * 1.45 && g1 > g) { tighten = g; g = g1; }
    else if (c.r3 > c.r1 * 1.7 && g3 > g) open = true;
  }
  if (!hairpin && !tighten && c.deg < 28) g = Math.min(6, g + 1);
  const long = hairpin ? c.len > 100 : c.len >= 100 && c.deg >= 50;
  const short = !hairpin && c.deg < 28 && c.len < 34;
  return { grade: g, hairpin, tighten, open, long, short };
}

/** Crests where the road falls away (vertical radius < ~830 m), outside the tunnel. */
export function findCrests(T) {
  const d = 12, L = d * T.ds, out = [];
  let best = null;
  for (let i = d; i < T.n - d; i++) {
    const kv = (T.y[i - d] - 2 * T.y[i] + T.y[i + d]) / (L * L), s = i * T.ds;
    const on = kv < -1.2e-3 && !(s > T.tunnel[0] - 60 && s < T.tunnel[1] + 60) && s < T.length - 200;
    if (on) { if (!best || kv < best.kv) best = { s, kv }; }
    else if (best) { if (!out.length || best.s - out[out.length - 1].s > 250) out.push(best); best = null; }
  }
  return out;
}

/** Height difference beside the road, used for 临崖 (drop outside) and 勿切 (bank inside). */
function sideHazards(world, c) {
  const o = {};
  let drop = 0, bank = 0;
  for (let s = c.s; s <= c.e; s += 8) {
    world.sample(s, o);
    for (const [side, off] of [[-c.dir, o.hw + 6], [c.dir, o.hw + 3]]) {
      const x = o.x + o.nx * off * side, z = o.z + o.nz * off * side, dh = world.heightAt(x, z) - o.y;
      if (side === -c.dir) drop = Math.max(drop, -dh); else bank = Math.max(bank, dh);
    }
  }
  return { drop, bank };
}

/** Builds the full note list for the road, sorted by distance. */
export function generateNotes(world, zones, surfGravel = 1) {
  const T = world.track, notes = [];
  for (const c of findCorners(T)) {
    const q = classify(c);
    notes.push({ type: 'corner', s: c.s, e: c.e, dir: c.dir, deg: c.deg, r: c.r, len: c.len, ...q, extra: [] });
  }

  // caution and side hazards
  let prevEnd = 0;
  for (const n of notes) {
    const gap = n.s - prevEnd;
    prevEnd = n.e;
    const slow = n.hairpin || n.grade <= 2 || (n.tighten && n.tighten <= 2);
    const { drop, bank } = n.hairpin || n.grade <= 3 ? sideHazards(world, n) : { drop: 0, bank: 0 };
    n.drop = drop; n.bank = bank;
    const inTunnel = n.s > T.tunnel[0] - 20 && n.s < T.tunnel[1] + 20;
    n.caution = !inTunnel && slow && (gap > 130 || (n.tighten > 0 && n.tighten <= 2));
    n.hazard = inTunnel ? '' : drop > 9 ? '临崖' : bank > 3.5 && !n.hairpin ? '勿切' : '';
  }

  // events: tunnel, surface changes, crests
  const events = T.tunnel[0] < T.length ? [{ s: T.tunnel[0], word: '进隧道', kind: 'tunnel' }, { s: T.tunnel[1], word: '出隧道', kind: 'tunnelOut' }] : [];
  for (let i = 1; i < zones.length; i++) events.push({ s: zones[i][0], word: zones[i][1] === surfGravel ? '变砂石' : '变柏油', kind: zones[i][1] === surfGravel ? 'gravel' : 'asphalt' });
  for (const c of findCrests(T)) events.push({ s: c.s, word: '坡顶', kind: 'crest' });
  events.sort((a, b) => a.s - b.s);
  for (const ev of events) {
    // inside or just after a corner's braking area: speak it as part of that corner
    const host = notes.find(n => n.type === 'corner' && ev.s >= n.s - 12 && ev.s <= n.e + 4);
    if (host) { host.extra.push(ev.word); if (ev.kind !== 'crest') host.event = ev.kind; else host.crest = true; }
    else notes.push({ type: 'event', s: ev.s, e: ev.s, dir: 0, grade: -1, word: ev.word, event: ev.kind, extra: [] });
  }
  notes.sort((a, b) => a.s - b.s);
  linkNotes(notes, T.length);
  return notes;
}

/** Fills gap, link word and the spoken / displayed strings. */
export function linkNotes(notes) {
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i], nx = notes[i + 1];
    n.i = i;
    n.gap = nx ? Math.max(0, nx.s - n.e) : 0;
    n.link = !nx ? '' : n.gap < 14 && n.type === 'corner' && nx.type === 'corner' ? '紧接' : n.gap < 36 && n.type === 'corner' && nx.type === 'corner' ? '接' : n.gap >= 36 ? numberCN(roundDistance(n.gap)) : '';
    n.dist = roundDistance(n.gap); n.call = callText(n);
  }
  return notes;
}

export function headText(n) {
  if (n.type === 'event') return n.word;
  return (n.dir > 0 ? '左' : '右') + (n.hairpin ? '发卡' : NUM[n.grade]);
}

export function modWords(n) {
  if (n.type === 'event') return [];
  const m = [];
  if (n.long) m.push('长');
  if (n.short) m.push('短');
  if (n.tighten) m.push('收紧' + NUM[n.tighten]);
  if (n.open) m.push('放开');
  if (n.caution) m.push('小心');
  if (n.hazard) m.push(n.hazard);
  for (const w of n.extra) m.push(w);
  return m;
}

export const callText = n => [headText(n), ...modWords(n)].join(' ');

export function formatNote(n) {
  return `${(n.s / 1000).toFixed(3)} km  ${[n.call, n.link].filter(Boolean).join('  ')}` + (n.type === 'corner' ? `   [R${n.r.toFixed(0)} ${n.deg.toFixed(0)}° L${n.len.toFixed(0)}]` : '');
}

// ---------------------------------------------------------------------------------------------
// Co-driver: decides when to read which notes. Pure; the caller handles speech and display.

export const LEAD = { early: 5.6, normal: 4.2, late: 3.0 };
/** Seconds a Chinese voice needs for a string at a given rate (≈4.2 characters per second at rate 1). */
export const speechSeconds = (text, rate = 1) => .25 + text.replace(/\s/g, '').length / (4.3 * rate);

export class CoDriver {
  constructor(notes) { this.notes = notes; this.i = 0; this.busyUntil = 0; this.t = 0; this.lead = LEAD.normal; this.to = 1e9; this.measure = null; }
  /** Start (or restart after a reset) calling from distance s. */
  reset(s, to = this.to) {
    this.to = to;
    let i = 0;
    while (i < this.notes.length && this.notes[i].s < s + 8) i++;
    this.i = i; this.busyUntil = this.t;
  }
  /** Upcoming notes not yet passed, for the on-screen strip. */
  upcoming(s, n, out) {
    out.length = 0;
    const N = this.notes;
    let i = this.i;
    while (i > 0 && N[i - 1].s > s - 4) i--;
    for (; i < N.length && out.length < n; i++) if (N[i].s > s - 4 && N[i].s < this.to) out.push(N[i]);
    return out;
  }
  /**
   * Advance by dt at distance s and speed v (m/s). Returns null, or {text, notes, rate, urgent}.
   */
  update(dt, s, v) {
    this.t += dt;
    const N = this.notes;
    // drop anything already driven past (teleport, speech backlog)
    while (this.i < N.length && N[this.i].s < s - 2) this.i++;
    const n = N[this.i];
    if (!n || n.s >= this.to) return null;
    const speed = Math.max(v, 8), rate = speed > 42 ? 1.5 : speed > 28 ? 1.35 : speed > 16 ? 1.22 : 1.1;
    const dist = n.s - s, secs = (g, tail, text) => this.measure ? this.measure(g, tail, rate) : speechSeconds(text, rate), own = secs([n], false, n.call);
    // want to *finish* speaking roughly (lead - 1.6) s before the entry
    const due = dist <= Math.max(55, speed * (this.lead + own * .5));
    if (!due) return null;
    const urgent = dist < speed * (own + 1.1);
    if (this.t < this.busyUntil && !urgent) return null;
    // chain what follows closely so one breath covers a sequence of bends
    const group = [n];
    let text = n.call, j = this.i + 1;
    while (group.length < 3 && j < N.length && N[j].s < this.to) {
      const p = group[group.length - 1];
      if (p.gap > 36 || secs([...group, N[j]], false, text + N[j].call) > Math.max(2.4, dist / speed + 1.2)) break;
      text += (p.link ? ' ' + p.link : '') + ' ' + N[j].call;
      group.push(N[j]); j++;
    }
    const last = group[group.length - 1]; let tail = false;
    if (last.gap >= 36 && last.link && secs(group, true, text + last.link) < dist / speed + 2) { text += ' ' + last.link; tail = true; }
    this.i = j;
    this.busyUntil = this.t + secs(group, tail, text);
    return { text, notes: group, tail, rate, urgent };
  }
}
