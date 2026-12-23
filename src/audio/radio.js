// The car radio: a tape of songs (shipped next to the local edition, or brought by the player) and live internet stations.
//  - files stay on the player's machine: imported songs live in this browser's IndexedDB and are never uploaded
//  - nothing is fetched from a station before the player tunes in
//  - spectrum and beat come from measured data (tools/songs.mjs), else from an analyser where the browser allows it, else from a clock
import songs, { base } from 'virtual:songs';
import { env } from '../core/env.js';

// Radio Paradise publishes these addresses for use in other players: https://radioparadise.com/listen/stream-links
const RP = (id, mount, genre) => ({ id: 'rp-' + id, name: 'Radio Paradise', genre, url: 'https://stream.radioparadise.com/' + mount, home: 'https://radioparadise.com', cors: true });
export const STATIONS = [RP('main', 'aac-128', 'Main Mix'), RP('rock', 'rock-128', 'Rock Mix'), RP('mellow', 'mellow-128', 'Mellow Mix'), RP('globe', 'global-128', 'The Globe'), RP('beyond', 'beyond-128', 'Beyond'), RP('serenity', 'serenity', 'Serenity')];
const DIRECTORY = 'https://all.api.radio-browser.info/json/'; // community directory, public domain data
const AUDIO = /\.(mp3|m4a|aac|ogg|oga|opus|flac|wav|webm)$/i;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** "A_B - Song" is how music apps write several artists (no slash in file names): AC_DC is one band, a name without any space uses _ for spaces */
export const artists = a => { const p = a.split('_').map(x => x.trim()).filter(Boolean); if (p.length < 2) return a.trim(); if (!/\s/.test(a) && p.length > 2) return p.join(' '); return p.join(p.every(x => x.length < 4) ? '/' : ' / '); };
export const splitName = f => { const n = f.replace(/\.\w+$/, ''), m = n.match(/^(.*?) - (.*)$/); return m ? { title: (/\s/.test(m[2].trim()) ? m[2] : m[2].replace(/_/g, ' ')).trim(), artist: artists(m[1]) } : { title: n.trim(), artist: '' }; };

/** title and artist out of an ID3v2 header; anything odd returns {} */
async function id3(file) {
  try {
    const b = new Uint8Array(await file.slice(0, 65536).arrayBuffer()); if (b[0] !== 73 || b[1] !== 68 || b[2] !== 51) return {};
    const v = b[3], ss = i => (b[i] & 127) << 21 | (b[i + 1] & 127) << 14 | (b[i + 2] & 127) << 7 | b[i + 3] & 127, end = Math.min(b.length, 10 + ss(6)), out = {}; if (v < 3) return {};
    for (let i = 10; i + 10 < end;) {
      const id = String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]), n = v === 4 ? ss(i + 4) : (b[i + 4] << 24 | b[i + 5] << 16 | b[i + 6] << 8 | b[i + 7]) >>> 0; if (!/^[A-Z0-9]{4}$/.test(id) || !n || i + 10 + n > b.length) break;
      const key = id === 'TIT2' ? 'title' : id === 'TPE1' ? 'artist' : null;
      if (key) { const e = b[i + 10], d = b.subarray(i + 11, i + 10 + n); let t = ''; if (e === 0) { try { t = new TextDecoder('utf-8', { fatal: true }).decode(d); } catch { t = new TextDecoder('gb18030').decode(d); } } else t = new TextDecoder(e === 1 ? (d[0] === 254 ? 'utf-16be' : 'utf-16le') : e === 2 ? 'utf-16be' : 'utf-8').decode(d); t = t.replace(/^\uFEFF/, '').split('\0')[0].trim(); if (t) out[key] = t; }
      i += 10 + n;
    }
    return out;
  } catch { return {}; }
}

/** imported songs, kept between visits where the browser permits it */
const shelf = {
  db: null,
  open() { return this.db ||= new Promise((ok, no) => { try { const r = indexedDB.open('bbr.radio', 1); r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); } catch (e) { no(e); } }); },
  async run(mode, fn) { const db = await this.open(); return new Promise((ok, no) => { const t = db.transaction('songs', mode), r = fn(t.objectStore('songs')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); },
  all() { return this.run('readonly', s => s.getAll()).catch(() => []); },
  put(o) { return this.run('readwrite', s => s.put(o)).then(() => true, () => false); },
  del(id) { return this.run('readwrite', s => s.delete(id)).catch(() => {}); }
};

export class Radio {
  constructor(ctx, getAC) {
    this.ctx = ctx; this.getAC = getAC; this.tracks = new Map(); this.levels = new Float32Array(8); this.beat = 0; this.bass = 0; this.avg = .3; this.fade = 0; this.vol = 1; this.duck = 1; this.heard = false; this.song = null;
    this.state = 'off'; this.note = ''; this.track = null; this.fails = 0; this.retry = 0; this.stall = 0; this.lastT = -1; this.clock = 0; this.saved = null; this.listeners = new Set();
    for (const s of songs) this.tracks.set('b:' + s.file, { id: 'b:' + s.file, title: s.title, artist: s.artist, url: base + encodeURIComponent(s.file), dur: s.dur, db: s.db, env64: s.env, builtin: true });
    this.s = { ch: songs.length ? 'tape' : 'off', last: songs.length ? 'tape' : 'rp-main', mode: 'order', order: [], hidden: [], stations: [], track: null };
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.state === 'play' || this.state === 'load') { this.held = true; this._stop(true); } } else if (this.held) { this.held = false; this._start(this.pos || 0); } });
  }
  /** settings object of the interface: the radio keeps its own part in it */
  async init(settings, persist) {
    const d = this.s; this.s = settings.radio = { ...d, ...(settings.radio || {}) }; this.persist = persist; if (!this.channel()) this.s.ch = d.ch;
    for (const o of await shelf.all() || []) this.tracks.set(o.id, { ...o, kept: true });
    this._order(); this.changed(); if (this.s.ch !== 'off') this._tune();
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  changed(save) { if (save) this.persist?.(); for (const f of this.listeners) f(this); }

  // ---- channels
  channels() { const l = [{ id: 'off', name: '关闭', genre: '' }]; if (this.list().length || this.s.ch === 'tape') l.push({ id: 'tape', name: 'MY TAPE', genre: '我的歌单' }); return l.concat(STATIONS, this.s.stations); }
  channel(id = this.s.ch) { return id === 'tape' ? { id, name: 'MY TAPE', genre: '我的歌单' } : id === 'off' ? { id, name: '关闭', genre: '' } : [...STATIONS, ...this.s.stations].find(c => c.id === id) || null; }
  get live() { return this.s.ch !== 'off' && this.s.ch !== 'tape'; }
  get on_() { return this.s.ch !== 'off'; }
  tune(id) { if (!this.channel(id)) return; if (id !== 'off') this.s.last = id; this.s.ch = id; this.fails = 0; this.heard = false; const c = this.channel(); if (c) c.wasRich = false; this._tune(); this.changed(true); }
  cycle(d = 1) { const l = this.channels(), i = l.findIndex(c => c.id === this.s.ch); this.tune(l[(i + d + l.length) % l.length].id); }
  power() { this.tune(this.on_ ? 'off' : this.channel(this.s.last) && (this.s.last !== 'tape' || this.list().length) ? this.s.last : 'rp-main'); }
  /** previous / next song; on a live station the neighbouring channel */
  skip(d) { if (!this.on_) return this.power(); if (this.live) return this.cycle(d); this.fails = 0; this._advance(d, true); }

  // ---- the tape
  _order() { const s = this.s, seen = new Set(); s.order = s.order.filter(id => this.tracks.has(id) && !seen.has(id) && seen.add(id)); for (const id of this.tracks.keys()) if (!seen.has(id)) s.order.push(id); s.hidden = s.hidden.filter(id => this.tracks.has(id)); }
  list() { const h = new Set(this.s.hidden); return this.s.order.filter(id => !h.has(id)).map(id => this.tracks.get(id)).filter(Boolean); }
  play(id) { const t = this.tracks.get(id); if (!t) return; this.s.ch = this.s.last = 'tape'; this.s.track = id; this.fails = 0; this._start(0); this.changed(true); }
  move(id, d) { const l = this.list().map(t => t.id), i = l.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= l.length) return; const o = this.s.order, a = o.indexOf(id), b = o.indexOf(l[j]);[o[a], o[b]] = [o[b], o[a]]; this.changed(true); }
  remove(id) { const t = this.tracks.get(id); if (!t) return; const was = this.s.track === id && this.s.ch === 'tape'; if (was) this._advance(1, true); if (t.builtin) this.s.hidden.push(id); else { this.tracks.delete(id); shelf.del(id); this.s.order = this.s.order.filter(x => x !== id); } if (!this.list().length && this.s.ch === 'tape') this.tune('off'); this.changed(true); }
  restore() { this.s.hidden = []; const b = [...this.tracks.values()].filter(t => t.builtin).map(t => t.id), r = this.s.order.filter(id => !b.includes(id)); this.s.order = [...b, ...r]; this.changed(true); }
  async add(files) {
    let n = 0, kept = true;
    for (const f of files) {
      if (!AUDIO.test(f.name) && !/^audio\//.test(f.type || '')) continue; const id = 'u:' + f.name + ':' + f.size; if (this.tracks.has(id)) continue;
      const name = splitName(f.name), tag = await id3(f), o = { id, title: tag.title || name.title, artist: tag.artist || name.artist, blob: new Blob([f], { type: f.type || 'audio/mpeg' }) }; const ok = await shelf.put(o); kept &&= ok; this.tracks.set(id, { ...o, kept: ok }); n++;
    }
    if (n) { this._order(); if (!this.on_) this.play(this.list().at(-n).id); else this.changed(true); }
    this.told?.(n, kept); return { n, kept };
  }

  // ---- stations
  addStation(st) { if (!/^https:\/\//i.test(st.url) || this.s.stations.some(x => x.url === st.url)) return false; this.s.stations.push({ id: st.id || 'c-' + Date.now().toString(36), name: st.name.slice(0, 48), genre: (st.genre || '').slice(0, 40), url: st.url, home: st.home || '', uuid: st.uuid }); this.changed(true); return true; }
  dropStation(id) { if (this.s.ch === id) this.tune('off'); this.s.stations = this.s.stations.filter(x => x.id !== id); this.changed(true); }
  async search(q) {
    const get = async p => { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { const r = await fetch(DIRECTORY + 'stations/search?hidebroken=true&is_https=true&order=clickcount&reverse=true&limit=40&' + p, { signal: c.signal, referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } };
    const e = encodeURIComponent(q.trim()), seen = new Set(), a = await Promise.all([get('name=' + e), get('tag=' + encodeURIComponent(q.trim().toLowerCase()))]);
    // HLS lists need an extra player; SomaFM asks others not to link to its streams
    return a.flat().filter(x => !x.hls && /^https:/.test(x.url_resolved || '') && !/somafm/i.test(x.url_resolved + x.name) && !/\.m3u8?(\?|$)|\.pls(\?|$)/i.test(x.url_resolved) && !seen.has(x.url_resolved) && seen.add(x.url_resolved)).slice(0, 24)
      .map(x => ({ id: 'd-' + x.stationuuid, uuid: x.stationuuid, name: x.name.trim().slice(0, 60) || 'Station', genre: [x.countrycode, (x.tags || '').split(',').slice(0, 2).join(' / '), x.bitrate ? x.bitrate + 'k' : ''].filter(Boolean).join(' · '), url: x.url_resolved, home: x.homepage || '' }));
  }

  // ---- playback. Two elements: `rich` runs through an analyser (needs same origin or CORS), `plain` plays anything
  _el(kind) {
    this.els ||= {}; if (this.els[kind]) return this.els[kind];
    const a = this.els[kind] = new Audio(); a.preload = 'auto'; if (kind === 'rich') a.crossOrigin = 'anonymous';
    a.addEventListener('ended', () => { if (a === this.cur && !this.live) this._advance(1, false); else if (a === this.cur) this._fail(); });
    a.addEventListener('error', () => { if (a === this.cur && a.src && !this._quiet) this._fail(); });
    a.addEventListener('playing', () => { if (a === this.cur) { this.state = 'play'; this.fails = 0; this.stall = 0; this.heard = true; this.titleIn = .5; this.changed(); } });
    return a;
  }
  _stop(keep) { const a = this.cur; this.song = null; this.titleIn = 0; this.reader?.abort(); this.reader = null; if (keep) this.pos = this.live ? 0 : a?.currentTime || 0; this.cur = null; if (a) { a.pause(); a.removeAttribute('src'); try { a.load(); } catch { /* nothing loaded */ } } if (this.blobUrl) { URL.revokeObjectURL(this.blobUrl); this.blobUrl = null; } this.retry = 0; if (!keep) { this.state = 'off'; this.track = null; } }
  _tune() { if (this.s.ch === 'off') { this._stop(); return; } this._start(0); }
  _start(at = 0) {
    this._stop(true); if (!this.on_) { this.state = 'off'; return; } let url, rich, a; this.fade = 0; this.stall = 0; this.lastT = -1; this.env = null; this.state = 'load';
    if (this.live) { const c = this.channel(); this.track = null; url = c.url; rich = c.cors !== false; if (c.uuid && this.counted !== c.uuid) { this.counted = c.uuid; fetch(DIRECTORY + 'url/' + c.uuid, { referrerPolicy: 'no-referrer' }).catch(() => {}); } } // the directory asks players to report a tuned station
    else {
      const l = this.list(); if (!l.length) { this.s.ch = 'off'; this.state = 'off'; return; } const t = this.track = l.find(x => x.id === this.s.track) || l[0]; this.s.track = t.id;
      if (t.blob) { url = this.blobUrl = URL.createObjectURL(t.blob); rich = true; } else { url = t.url; rich = false; if (t.env64 && !t.env) t.env = Uint8Array.from(atob(t.env64), c => c.charCodeAt(0)); this.env = t.env; }
    }
    a = this.cur = this._el(rich ? 'rich' : 'plain'); a.volume = 0; a.src = url; if (at) a.currentTime = at; if (rich) this._wire(); this._go();
  }
  _go() { const a = this.cur; if (!a) return; const p = a.play(); this.blocked = false; p?.catch(e => { if (a === this.cur && e?.name === 'NotAllowedError') this.blocked = true; }); }
  _wire() { const ac = this.getAC(), a = this.els?.rich; if (!ac || !a || this.node) return; try { this.node = ac.createMediaElementSource(a); this.an = ac.createAnalyser(); this.an.fftSize = 1024; this.an.smoothingTimeConstant = .5; this.an.minDecibels = -82; this.an.maxDecibels = -14; this.bins = new Uint8Array(512); this.amp = ac.createGain(); this.amp.gain.value = 0; this.node.connect(this.an); this.an.connect(this.amp); this.amp.connect(ac.destination); } catch { this.node = null; } }
  /** what is on air: stations that allow it send the song's name inside the stream (ICY metadata). One short read, then the connection is closed again */
  async _title() {
    const c = this.channel(), key = this.s.ch; if (!c || c.cors === false || c.noTitle || this.reader) return; const ab = this.reader = new AbortController(), stop = setTimeout(() => ab.abort(), 9000); let got = false;
    try {
      const r = await fetch(c.url, { headers: { 'Icy-MetaData': '1' }, signal: ab.signal, referrerPolicy: 'no-referrer', cache: 'no-store' }), every = +r.headers.get('icy-metaint'); if (!every || every > 65536) throw 0;
      const rd = r.body.getReader(); let left = every, size = -1, meta = [];
      out: for (;;) {
        const { done, value: b } = await rd.read(); if (done) break;
        for (let i = 0; i < b.length;) {
          if (left) { const n = Math.min(left, b.length - i); left -= n; i += n; continue; }
          if (size < 0) { size = b[i++] * 16; if (!size) { left = every; size = -1; } continue; }
          meta.push(b[i++]); if (meta.length === size) { const m = new TextDecoder().decode(new Uint8Array(meta)).match(/StreamTitle='(.*?)';/s); got = true; if (this.s.ch === key && this.live) { const t = (m?.[1] || '').replace(/[\x00-\x1f]/g, '').slice(0, 120), k = t.indexOf(' - '), song = !t ? null : k > 0 ? { artist: t.slice(0, k).trim(), title: t.slice(k + 3).trim() } : { artist: '', title: t }; if (song?.title !== this.song?.title) { this.song = song; this.changed(); } } break out; }
        }
      }
    } catch { /* no name on this station */ } finally { clearTimeout(stop); ab.abort(); if (this.reader === ab) this.reader = null; if (!got && !this.song) c.noTitle = true; else if (this.s.ch === key) this.titleIn = 40; }
  }
  _fail() {
    if (this.live) { // one more try (without the analyser where the station has no CORS), then say so. A station that has been playing gets longer to come back
      const c = this.channel(); if (c && c.cors !== false && !c.wasRich && this.state !== 'play') { c.wasRich = true; if (!STATIONS.includes(c)) { c.cors = false; this.fails++; this._start(); return; } }
      const end = ++this.fails > (this.heard ? 4 : 1); this.state = end ? 'error' : 'load'; this.retry = end ? 0 : [0, 1, 4, 8, 14][this.fails]; if (end) { const a = this.cur; this.cur = null; if (a) { a.pause(); a.removeAttribute('src'); try { a.load(); } catch { /* nothing loaded */ } } } this.changed(); return;
    }
    if (++this.fails >= Math.min(4, this.list().length)) { this.state = 'error'; this.changed(); return; } this._advance(1, true);
  }
  _advance(d, manual) {
    const l = this.list(); if (!l.length) return this.tune('off'); const i = l.findIndex(t => t.id === this.s.track); let j = i;
    if (this.s.mode === 'shuffle' && l.length > 1) { if (d < 0 && this.back?.length) { const p = l.findIndex(t => t.id === this.back[this.back.length - 1]); this.back.pop(); j = p < 0 ? (i - 1 + l.length) % l.length : p; } else { (this.back ||= []).push(this.s.track); if (this.back.length > 30) this.back.shift(); while (j === i) j = Math.floor(Math.random() * l.length); } }
    else if (this.s.mode !== 'one' || manual) j = (i + d + l.length) % l.length;
    this.s.track = l[j].id; this._start(0); this.changed(true);
  }
  get now() { const c = this.channel() || {}; return { on: this.on_, live: this.live, state: this.blocked ? 'wait' : this.state, channel: c.name || '', genre: c.genre || '', title: this.live ? this.song?.title || c.name : this.track?.title || '', artist: this.live ? this.song ? this.song.artist || c.name : c.genre : this.track?.artist || '', song: !!this.song, t: this.cur?.currentTime || 0, dur: this.track?.dur || (isFinite(this.cur?.duration) ? this.cur.duration : 0) }; }
  /** true while something can be heard: the built-in menu music steps aside */
  get audible() { return this.on_ && !this.blocked && (this.state === 'play' || this.state === 'load'); }

  /** o: {volume 0..1, talk: the co-driver is speaking, menu} */
  update(dt, o) {
    const a = this.cur; this.clock += dt; if (this.retry > 0 && (this.retry -= dt) <= 0 && this.on_) this._start();
    if (this.blocked && navigator.userActivation?.hasBeenActive) this._go(); if (!this.node && a && a === this.els?.rich) this._wire();
    this.duck += ((o.talk ? .38 : 1) - this.duck) * (1 - Math.exp(-dt * (o.talk ? 9 : 2.5))); this.vol += ((o.menu ? .7 : 1) - this.vol) * (1 - Math.exp(-dt * 4));
    const playing = this.state === 'play' && a && !a.paused; this.fade = clamp(this.fade + (playing ? dt / .7 : -dt / .3), 0, 1);
    if (a) { const g = this.track?.db ? 10 ** ((-10 - this.track.db) / 20) : 1; const v = clamp(o.volume * g * this.duck * this.vol * this.fade, 0, 1); if (this.node && a === this.els.rich) { a.volume = 1; this.amp.gain.value = v; } else a.volume = v; }
    if (playing && this.live) { if (a.currentTime === this.lastT) { if ((this.stall += dt) > 10) { this.stall = 0; this._fail(); } } else { this.stall = 0; this.lastT = a.currentTime; } } else if (this.live && this.state === 'load' && !this.retry && !this.blocked && a) { if ((this.stall += dt) > 7) { this.stall = 0; this._fail(); } }
    if (playing && this.live && this.titleIn > 0 && (this.titleIn -= dt) <= 0) this._title();
    // spectrum and beat
    const L = this.levels, k = 1 - Math.exp(-dt * 18); let b = 0;
    if (playing && this.env) { const f = a.currentTime * 15 - .35, i = clamp(Math.floor(f), 0, this.env.length / 8 - 2), u = clamp(f - i, 0, 1); for (let n = 0; n < 8; n++) { const v = (this.env[i * 8 + n] * (1 - u) + this.env[i * 8 + 8 + n] * u) / 255; L[n] += (v - L[n]) * (v > L[n] ? 1 - Math.exp(-dt * 40) : k * .6); } b = (this.env[i * 8] * .6 + this.env[i * 8 + 1] * .4) / 255; }
    else if (playing && a === this.els?.rich && this.node && this.an) { this.an.getByteFrequencyData(this.bins); const E = [1, 3, 6, 11, 21, 42, 84, 160, 260]; for (let n = 0; n < 8; n++) { let s = 0; for (let i = E[n]; i < E[n + 1]; i++) s += this.bins[i]; const v = clamp((s / (E[n + 1] - E[n]) / 255 - .18) * (1.12 + n * .09), 0, 1); L[n] += (v - L[n]) * (v > L[n] ? 1 : k * .6); } b = L[0] * .6 + L[1] * .4; }
    else for (let n = 0; n < 8; n++) { const v = playing ? .30 + .28 * Math.abs(Math.sin(this.clock * (2.1 + n * .37) + n * 1.7)) + .25 * Math.exp(-(this.clock * 2 % 1) * 5) * (n < 3) : 0; L[n] += (v - L[n]) * k; b = L[0]; }
    this.avg += (b - this.avg) * (1 - Math.exp(-dt * .9)); const hit = clamp((b - this.avg - .05) * 3.4, 0, 1); this.beat = playing ? Math.max(hit, this.beat * Math.exp(-dt * 6)) : this.beat * Math.exp(-dt * 6); this.bass = b;
    const e = env.music ||= { on: 0, beat: 0 }; e.on += ((playing ? 1 : 0) - e.on) * (1 - Math.exp(-dt * 3)); e.beat = this.beat;
  }
}
