// Settings, best times and ghosts. Every storage access is guarded: file:// pages may throw.
const KEY = 'bbr.ui.v1';
const memory = new Map();

export function readJSON(key) {
  try {
    const v = window.localStorage.getItem(key);
    if (v != null) return JSON.parse(v);
  } catch { /* storage blocked or corrupt: fall back to this session's memory */ }
  return memory.has(key) ? memory.get(key) : null;
}
export function writeJSON(key, value) {
  memory.set(key, value);
  try { window.localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
export function removeKey(key) {
  memory.delete(key);
  try { window.localStorage.removeItem(key); } catch { /* ignore */ }
}

export const DEFAULTS = {
  quality: null, // null = whatever the page was opened with
  renderScale: 1,
  assists: { abs: true, tc: true, stability: true, steering: true, autoGears: true },
  volume: { master: .8, engine: .9, sfx: .9, ambient: .8, music: .5, voice: 1 },
  voice: true,
  steer: 1, // steering sensitivity .7 - 1.3
  subs: 'zh', // co-driver subtitles, one language at a time: zh | en | off
  units: 'kmh',
  lead: 'normal',
  timeScale: 60,
  dynamic: true,
  ghost: true,
  minimap: 'near',
  mode: 'pop', // pop | plain: plain is classic mode, a game of its own in the main menu: no comic effects, Pop Space, nitro boxes or painted tunnel. Never saved
  comic: 'std', // off | light | std | max. Always full by default: remote desktops report reduced motion although nobody asked for it
  popZone: 'random', // random | off: where on the stage the comic stretches lie is drawn anew for every race
  tunnelShow: 'on', // on | off: the light show inside the long tunnel
  uiStyle: 'default', // default | pop: printed look for the display and the menus all the time, not only in the comic world
  hudShake: 'std', // off | light | std
  view: 'cockpit', // the seat you start in; C / Y changes it and the choice is remembered
  freeNotes: true,
  car: 'polo',
  stage: 'south',
  hour: 16.5,
  weather: 'clear'
};

export function loadSettings() {
  const s = readJSON(KEY) || {}; if (s.mode) { delete s.mode; delete s.uiStyle; } // an early build tied the printed menus to the mode
  return {
    ...DEFAULTS, ...s,
    assists: { ...DEFAULTS.assists, ...(s.assists || {}) },
    volume: { ...DEFAULTS.volume, ...(s.volume || {}) }
  };
}
const PLAIN = { comic: 'off', popZone: 'off', tunnelShow: 'off' };
/** what the game reads: in classic mode every comic switch answers "off", while the player's own choices stay as they were */
export const effective = s => new Proxy(s, { get: (t, k) => t.mode === 'plain' && k in PLAIN ? PLAIN[k] : t[k] });
export const saveSettings = ({ mode, ...s }) => writeJSON(KEY, s);

// records: per stage the best run (with splits and ghost) and a short local leaderboard
let book = ''; // classic mode has a book of its own: its bottle refills by itself, so the times do not compare
export const setBook = classic => { book = classic ? 'classic.' : ''; };
const recKey = (id, b = book) => 'bbr.rec.v1.' + b + id;
const ghostKey = (id, b = book) => 'bbr.ghost.v1.' + b + id;

export function loadRecord(stageId) {
  const r = readJSON(recKey(stageId));
  return r && Array.isArray(r.list) ? r : { best: null, list: [] };
}
export const loadGhost = stageId => readJSON(ghostKey(stageId));

/** Stores a finished run. Returns {isBest, rank, previous} */
export function saveRun(stageId, run, samples) {
  const r = loadRecord(stageId), previous = r.best;
  const entry = { total: run.total, car: run.car, weather: run.weather, hour: run.hour, date: run.date, penalty: run.penalty };
  r.list.push(entry);
  r.list.sort((a, b) => a.total - b.total);
  r.list = r.list.slice(0, 5);
  const isBest = !previous || run.total < previous.total;
  if (isBest) {
    r.best = { ...entry, splits: run.splits };
    writeJSON(ghostKey(stageId), samples);
  }
  writeJSON(recKey(stageId), r);
  return { isBest, rank: r.list.indexOf(entry) + 1, previous };
}

export function clearRecords(stageIds) {
  for (const id of stageIds) for (const b of ['', 'classic.']) { removeKey(recKey(id, b)); removeKey(ghostKey(id, b)); }
}

export function fmtTime(t, digits = 2) {
  if (t == null || !isFinite(t)) return '--:--.--';
  const neg = t < 0; t = Math.abs(t);
  const p = 10 ** digits, c = Math.round(t * p);
  const m = Math.floor(c / (60 * p)), s = Math.floor(c / p) % 60, f = c % p;
  return (neg ? '-' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + (digits ? '.' + String(f).padStart(digits, '0') : '');
}
export const fmtDelta = d => (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d).toFixed(2);
export const fmtClock = h => { const m = Math.floor(((h % 24) + 24) % 24 * 60 + .001); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
