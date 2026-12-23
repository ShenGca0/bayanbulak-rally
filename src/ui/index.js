// Front end, race direction and HUD. Owns ctx.game.
//   flow: title → car → stage → conditions → countdown → race → finish → retry / menu, plus free roam,
//   pause, photo mode and settings.
import { ZONES, SURF, STAGES, World } from '../core/world.js';
import { MAP, MAPS, ALL_STAGES, mapUrl } from '../core/maps.js';
import { generateNotes, CoDriver, LEAD } from './notes.js';
import { Race, GhostTrack, PENALTY_NAME } from './race.js';
import { Voice, Subtitles } from './voice.js';
import { GhostCar } from './ghost.js';
import { MapArt, MAP_LABELS } from './map.js';
import { Hud } from './hud.js';
import { Nav } from './nav.js';
import { Cameras } from './cameras.js';
import * as screens from './screens.js';
import { injectStyle } from './style.js';
import { NowPlaying } from './radioui.js';
import { setBook, effective, readJSON, loadSettings, saveSettings, saveRun, loadRecord, loadGhost, clearRecords } from './store.js';

// A stored quality choice has to be in the address before main.js reads it (every module sizes itself at boot).
try {
  const saved = readJSON('bbr.ui.v1')?.quality;
  if (saved && !new URLSearchParams(location.search).has('q')) {
    const u = new URL(location.href);
    u.searchParams.set('q', saved);
    history.replaceState(history.state, '', u.href);
  }
} catch { /* file:// restrictions: the choice then applies after using the restart button */ }

const SHOWROOM = MAP.showroom;
const CAR_SHORT = { polo: 'Polo R WRC', quattro: 'quattro S1', delta: 'Delta HF', impreza: 'Impreza 97' };
const RENDER_SCALE = { low: .7, medium: .85, high: 1, ultra: 1 };

export async function create(ctx) {
  const ui = new UI(ctx);
  await Promise.race([ui.map.ready, new Promise(r => setTimeout(r, 1200))]);
  return ui;
}

class UI {
  constructor(ctx) {
    this.ctx = ctx;
    const M = ctx.mods, params = ctx.params;
    this.settings = loadSettings();
    const s = this.settings;
    ctx.game.settings = this.eff = effective(s);
    this.bootQuality = ctx.quality;
    if (s.renderScale !== 1) ctx.renderScale = s.renderScale;

    // --- road data ------------------------------------------------------------------------
    this.notes = generateNotes(ctx.world, ZONES, SURF.GRAVEL);
    this.codriver = new CoDriver(this.notes);
    this.codriver.lead = LEAD[s.lead] ?? LEAD.normal;
    this.map = new MapArt(ctx.world);
    this.mapInfo = { zones: ZONES, notes: this.notes, labels: MAP_LABELS };
    this.stages = ALL_STAGES;
    this.freeMap = MAP.id;
    this.atlas = { [MAP.id]: { world: ctx.world, map: this.map, info: this.mapInfo } };
    this.roadStats = this.map.stats({ from: 0, to: ctx.world.track.length - 1 }, this.mapInfo);
    this.carData = screens.carData(ctx.CARS);

    // --- state ----------------------------------------------------------------------------
    this.mode = 'menu';
    this.flow = 'race';
    this.stage = STAGES.find(x => x.id === (params.get('stage') || s.stage)) || STAGES.find(x => x.id === 'south') || STAGES[0];
    this.stageId = params.has('map') ? this.stage.id : ALL_STAGES.find(x => x.id === s.stage)?.id || this.stage.id;
    this.carId = params.get('car') || (ctx.CARS[s.car] ? s.car : 'polo');
    this.race = null;
    this.result = null;
    this.stack = [];
    this.current = null;
    this.screenName = null;
    this.pausedFrom = 'race';
    this.booted = false;
    this.pending = null;
    this.timers = [];
    this.freeSpot = MAP.freeSpot;
    this.selfReset = false;
    this.photoBack = null;
    this.hideUI = false;
    this.ghost = new GhostCar(ctx.scene);
    this.ghostTrack = null;
    this.speech = new Voice(ctx); this.codriver.measure = (g, tail, rate) => this.speech.measure(g, tail, rate);
    this.speech.volume = s.volume.voice * s.volume.master;
    this.upcoming = [];
    this.hudState = { car: null, env: ctx.env, race: null, free: null, settings: s, notes: this.upcoming, ghost: null, ghostS: null, showNotes: true, s: 0 };
    this.warnText = '';
    this.lastS = 0;
    this.drag = null;
    this.hintTime = 0;

    // --- DOM ------------------------------------------------------------------------------
    injectStyle();
    const el = tag => { const d = document.createElement('div'); d.className = tag; return d; };
    this.root = document.createElement('div');
    this.root.id = 'bbr';
    document.body.appendChild(this.root);
    this.hud = new Hud(ctx, this.root, this.map, this.mapInfo);
    ctx.bus.on('camera', e => {
      this.hud.el.classList.toggle('cockpit', e?.mode === 'cockpit');
      if ((this.mode === 'race' || this.mode === 'free') && ['cockpit', 'bonnet', 'bumper', 'chase', 'chaseFar'].includes(e?.mode)) this.settings.view = e.mode;
    });
    ctx.bus.on('car', e => { this.hud.el.classList.toggle('tft', e?.id === 'polo'); });
    this.hud.zoom = s.minimap;
    this.overlay = el('ov');
    this.countEl = el(''); this.lightsEl = el(''); this.tipEl = el(''); this.banners = el('banners'); this.warnEl = el('warn'); this.flagEl = el(''); this.subs = new Subtitles(this.overlay);
    this.overlay.append(this.countEl, this.lightsEl, this.tipEl, this.banners, this.warnEl, this.flagEl);
    this.screenHost = el('');
    this.hints = el('hints');
    this.fade = el('fade');
    this.root.append(this.overlay, this.screenHost, this.hints, this.fade);

    this.radio = ctx.mods.audio?.radio; if (this.radio) { this.radio.init(s, () => this.persist()); this.np = new NowPlaying(this.overlay, this.radio); for (const t of ['dragover', 'drop']) addEventListener(t, e => { if (![...(e.dataTransfer?.types || [])].includes('Files')) return; e.preventDefault(); if (t === 'drop') this.radio.add([...e.dataTransfer.files]); }); }
    this.cam = new Cameras(ctx);
    this.nav = new Nav(this.root, {
      modal: () => !!this.current && this.screenName !== 'photo',
      inPhoto: () => this.mode === 'photo' && this.screenName === 'photo',
      back: () => this.back(),
      tab: d => this.current?.tab?.(d),
      start: src => this.startButton(src),
      hudKey: code => this.hudKey(code),
      hudPad: b => this.hudPad(b),
      photoKey: (code, e) => this.photoKey(code, e),
      sound: type => this.sound(type),
      gesture: () => this.gesture(),
      device: () => this.drawHints()
    });
    this._wheelAndDrag();

    // --- hooks into other modules ---------------------------------------------------------
    // the camera we own is applied straight after the vehicle's, so sky, terrain and grass see it
    const V = M.vehicle;
    if (V.updateCamera) {
      const chase = V.updateCamera.bind(V);
      V.updateCamera = dt => { chase(dt); if (this.cam.mode && this.cam.mode !== 'photo') this.cam.apply(dt, this.race ? this.race.clock : 0); };
    }
    // photo mode freezes the world: everything receives dt = 0, and the photo camera is applied first
    const freeze = (m, after) => {
      if (!m?.update || m._uiFrozen) return;
      const u = m.update.bind(m);
      m._uiFrozen = true;
      m.update = (dt, ...rest) => { u(this.mode === 'photo' ? 0 : dt, ...rest); after?.(); };
    };
    this.freeze = freeze;
    freeze(V, () => { if (this.mode === 'photo') this.cam.apply(0); });
    freeze(M.sky); freeze(M.terrain); freeze(M.props); freeze(M.fx);

    ctx.bus.on('reset', e => { if (!this.selfReset && this.race && this.mode === 'race') { this.race.onReset(e?.s ?? ctx.car.s); this.codriver.reset(ctx.car.s); } });
    ctx.bus.on('car', e => { this.carId = e.id; });
    ctx.bus.on('nitroempty', () => { if ((this.emptyAt ?? -99) < ctx.time - 6 && (this.mode === 'race' || this.mode === 'free')) { this.emptyAt = ctx.time; this.banner(this.settings.mode === 'plain' ? '氮气用完了，松开一会儿会自动回满' : '氮气用完了，开过路上的氮气盒补充', '', 2.2); } });
    ctx.bus.on('resize', () => this.onResize());
    addEventListener('resize', () => this.onResize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && (this.mode === 'race' || this.mode === 'countdown')) this.pause(); });

    Object.assign(ctx.game, { mode: 'menu', stage: this.stage, time: 0, penalty: 0, splits: [], best: null, notes: this.notes, assists: s.assists, settings: this.eff });
    this.applyAssists();
    this.applyAudio();
  }

  /** road, relief and pace notes of a stage's map; other maps are read when somebody looks at them */
  async sheet(id) {
    if (this.atlas[id]) return this.atlas[id];
    const world = await World.preview(MAPS[id]), map = new MapArt(world);
    await map.ready;
    return this.atlas[id] = { world, map, info: { zones: MAPS[id].zones, notes: generateNotes(world, MAPS[id].zones, SURF.GRAVEL), labels: MAPS[id].labels } };
  }
  /** the whole world is made for one map: another one is a fresh page that opens where the player was */
  travel(id, extra) { this.persist(); this.withFade(() => { this.fade.classList.add('on'); location.href = mapUrl(id, { ...extra, ...(this.classic && { classic: 1 }), q: this.settings.quality || this.ctx.quality }); }); }

  // =====================================================================================
  // helpers used by the screens
  scale() { return Math.max(.7, Math.min(innerWidth / 1280, innerHeight / 720)) * Math.min(window.devicePixelRatio || 1, 2); }
  carShort(id) { return CAR_SHORT[id] || id; }
  speedText(ms) { return this.settings.units === 'mph' ? Math.round(ms * 2.23694) + ' mph' : Math.round(ms * 3.6) + ' km/h'; }
  persist() { saveSettings(this.settings); }
  get fromPause() { return this.mode === 'pause'; }

  sound(type) {
    this.ctx.bus.emit('ui', { type });
    this.ctx.mods.audio?.ui?.(type);
  }
  gesture() { this.ctx.mods.audio?.resume?.(); }

  applyAssists() {
    const a = this.settings.assists;
    this.ctx.mods.vehicle.setAssists?.({ abs: a.abs, tc: a.tc, stability: a.stability ? .55 : 0, steerAid: a.steering, auto: a.autoGears, damage: a.damage !== false, sens: this.settings.steer || 1 });
    this.persist();
  }
  applyAudio() {
    const v = this.settings.volume, A = this.ctx.mods.audio;
    for (const k of ['master', 'engine', 'sfx', 'ambient', 'music']) A?.setVolume?.(k, v[k]);
    this.speech.volume = v.voice * v.master;
    this.persist();
  }
  applyVideo() {
    this.ctx.renderScale = this.settings.renderScale;
    this.ctx.resize?.();
    this.persist();
  }
  setQuality(q) {
    this.ctx.quality = q;
    this.settings.quality = q;
    this.settings.renderScale = RENDER_SCALE[q] ?? 1;
    this.applyVideo();
    for (const row of this.screenHost.querySelectorAll('[data-id="scale"]')) row._refresh?.();
  }
  qualityNeedsRestart() { return this.ctx.quality !== this.bootQuality; }
  restartPage() {
    this.persist();
    const u = new URL(location.href);
    u.searchParams.set('q', this.settings.quality || this.ctx.quality);
    location.href = u.href;
  }
  get classic() { return this.settings.mode === 'plain'; }
  /** the main game (pop) or classic mode (plain); entered from the main menu */
  setLook(m) {
    setBook(m === 'plain'); if (this.settings.mode === m) return; const C = this.ctx, X = C.mods.fx?.comic;
    if (m === 'plain') { X?.zone?.leave?.(); C.popWave?.stop?.(); X?.wipe?.(); }
    this.settings.mode = m; this.hud?.skin();
  }
  applyView() { const v = this.ctx.mods.vehicle; if (v && v.cameraMode !== this.settings.view) v.cameraMode = this.settings.view; }
  applyLead() { this.codriver.lead = LEAD[this.settings.lead] ?? LEAD.normal; this.persist(); }

  /** pushes the chosen time / weather / cycle into the world */
  applyConditions(what = 'all') {
    const s = this.settings, env = this.ctx.env;
    if (what === 'all' || what === 'hour') env.hour = s.hour;
    if (what === 'all' || what === 'weather') this.ctx.mods.sky.setWeather(s.weather, true);
    // time and weather hold still while the player is choosing
    const live = s.dynamic && (this.mode === 'race' || this.mode === 'countdown' || this.mode === 'free' || this.mode === 'finish' || (this.mode === 'pause' && this.screenName !== 'cond'));
    env.timeScale = live ? s.timeScale : 0;
    env.autoCycle = live;
    this.persist();
  }
  setHour(h) { this.ctx.env.hour = h; this.settings.hour = h; }
  setWeather(w) { this.ctx.mods.sky.setWeather(w, true); this.settings.weather = w; }

  setCar(id) {
    const ctx = this.ctx;
    if (!ctx.CARS[id]) return;
    this.carId = id;
    this.settings.car = id;
    this.persist();
    if (ctx.visual && ctx.car.id === id) return;
    const at = ctx.car.s;
    ctx.setCar(id);
    this.moveCar(at);
  }

  moveCar(s) {
    this.selfReset = true;
    try { this.ctx.mods.vehicle.reset(s); } finally { this.selfReset = false; }
    this.ctx.mods.vehicle.setSpeed?.(0);
    this.lastS = s;
  }

  // =====================================================================================
  // screens
  show(name, extra) {
    if (name === 'title') this.setLook('pop'); else if (name === 'classic') this.setLook('plain');
    const build = screens[name];
    this.screenHost.replaceChildren();
    this.screenName = name;
    this.current = build(this, extra);
    this.screenHost.appendChild(this.current.el);
    this.nav.attach(this.current.el, this.current.preferred);
    this.drawHints();
    if (this.mode === 'menu') this.cam.setShot(name === 'car' ? 'car' : name === 'cond' ? 'cond' : name === 'title' ? 'title' : 'full');
  }
  hideScreen() {
    this.screenHost.replaceChildren();
    this.current = null;
    this.screenName = null;
    this.nav.attach(null);
    this.drawHints();
  }
  /** go one level deeper, remembering where we were */
  open(name, extra) { this.hud?.skin();
    if (this.screenName) {
      this.stack.push({ name: this.screenName, focus: this.nav.cur?.dataset.id, extra: this.currentExtra });
      if (this.screenName === 'title') this.lastTitle = this.nav.cur?.dataset.id; else if (this.screenName === 'classic') this.lastClassic = this.nav.cur?.dataset.id;
      if (this.screenName === 'pause') this.lastPause = this.nav.cur?.dataset.id;
    }
    this.currentExtra = extra;
    if (name === 'cond' && this.mode === 'menu') this.moveCar(SHOWROOM[this.flow === 'free' ? 'free' : this.stageId] ?? SHOWROOM.title);
    if (name === 'car' && this.mode === 'menu') this.moveCar(SHOWROOM.car);
    this.show(name, extra);
  }
  back() {
    if (this.pending) return;
    const prev = this.stack.pop();
    this.sound('back');
    if (!prev) {
      if (this.screenName === 'pause') this.resume();
      return; // title and results are the roots
    }
    const leaving = this.screenName;
    this.currentExtra = prev.extra;
    if (this.mode === 'menu') {
      if (prev.name === 'title') this.moveCar(SHOWROOM.title);
      if (prev.name === 'car') this.moveCar(SHOWROOM.car);
    }
    this.show(prev.name, prev.extra);
    if (leaving === 'cond' && this.mode === 'pause') this.applyConditions('dynamic');
    const el = prev.focus && this.current.el.querySelector(`[data-id="${prev.focus}"]`);
    if (el) this.nav.focus(el, 'init');
  }

  drawHints() {
    const dev = this.nav.device;
    const K = k => `<kbd>${k}</kbd>`, P = k => `<kbd class="pad">${k}</kbd>`;
    const kind = this.current?.hint;
    let h = '';
    if (kind) {
      if (kind === 'photo') h = dev === 'pad'
        ? `<span>${P('左摇杆')}移动</span><span>${P('右摇杆')}视角</span><span>${P('LT')}${P('RT')}降 / 升</span><span>${P('十字键')}调节</span><span>${P('X')}保存</span><span>${P('Y')}隐藏界面</span><span>${P('B')}退出</span>`
        : `<span>${K('W')}${K('A')}${K('S')}${K('D')}移动</span><span>${K('Q')}${K('E')}降 / 升</span><span>拖动鼠标 / ${K('I')}${K('J')}${K('K')}${K('L')}视角</span><span>${K('↑')}${K('↓')}${K('←')}${K('→')}调节</span><span>${K('空格')}保存</span><span>${K('H')}隐藏界面</span><span>${K('Esc')}退出</span>`;
      else {
        const nav = dev === 'pad' ? `<span>${P('十字键')}选择</span><span>${P('A')}确认</span>` : dev === 'mouse' ? '<span>点击选择</span>' : `<span>${K('↑')}${K('↓')}${K('←')}${K('→')}选择</span><span>${K('Enter')}确认</span>`;
        const back = kind === 'title' || kind === 'finish' ? '' : `<span>${dev === 'pad' ? P('B') : K('Esc')}${kind === 'pause' ? '继续' : '返回'}</span>`;
        const tabs = kind === 'settings' || kind === 'car' || kind === 'stage' ? `<span>${dev === 'pad' ? P('LB') + P('RB') : K('Q') + K('E')}${kind === 'settings' ? '切换标签' : '切换'}</span>` : '';
        const extra = kind === 'pause' && dev !== 'pad' ? `<span>${K('P')}拍照</span>` : '';
        h = nav + tabs + extra + back;
      }
    } else if (this.hintTime > 0 && (this.mode === 'race' || this.mode === 'free')) {
      h = dev === 'pad' ? `<span>${P('Start')}暂停</span><span>${P('Y')}视角</span><span>${P('B')}复位</span>` : `<span>${K('Esc')}暂停</span><span>${K('R')}复位</span><span>${K('C')}视角</span><span>${K('M')}小地图</span><span>${K('N')}语音</span><span>${K('P')}拍照</span>`;
    }
    if (this.hideUI) h = '';
    this.hints.innerHTML = h;
  }

  // =====================================================================================
  // flow
  beginFlow(kind) {
    this.flow = kind;
    this.open('car');
  }
  confirmConditions() {
    if (this.mode === 'pause') { this.stack.length = 0; this.applyConditions('all'); this.resume(); return; }
    if (this.flow === 'free') { if (this.freeMap !== MAP.id) this.travel(this.freeMap, { go: 'free' }); else this.withFade(() => this.startFree(this.freeSpot)); }
    else this.withFade(() => this.startRace({ stage: this.stageId, car: this.carId, hour: this.settings.hour, weather: this.settings.weather }));
  }
  /** fade to black, run, fade back: hides teleports and scene swaps */
  withFade(fn) {
    if (this.pending) return;
    this.fade.classList.add('on');
    this.pending = { t: .28, fn };
  }

  setMode(m) {
    this.mode = m;
    this.ctx.game.mode = m;
    this.hud.setVisible((m === 'countdown' || m === 'race' || m === 'free' || (m === 'finish' && !this.current)) && !this.hideUI);
    this.overlay.style.display = m === 'pause' || m === 'photo' || m === 'menu' ? 'none' : '';
  }

  clearOverlay() {
    for (const e of [this.countEl, this.lightsEl, this.tipEl, this.banners, this.warnEl, this.flagEl]) e.replaceChildren();
    this.lightsEl.className = '';
    this.warnText = '';
    this.timers.length = 0;
  }
  after(sec, fn) { this.timers.push({ t: sec, fn }); }

  banner(text, kind = '', sec = 2.2) {
    const b = document.createElement('div');
    b.className = 'ban ' + kind;
    b.textContent = text;
    this.banners.appendChild(b);
    while (this.banners.children.length > 3) this.banners.firstChild.remove();
    this.after(sec, () => { b.classList.add('out'); this.after(.4, () => b.remove()); });
  }
  /** contract: show a co-driver note (object or text) */
  showNote(note) {
    const text = typeof note === 'string' ? note : note?.text || note?.call || '';
    if (text) this.hud.setCall(text);
  }

  toMenu() {
    this.pending = null;
    this.fade.classList.remove('on');
    this.leaveDriving();
    this.stack.length = 0;
    this.flow = 'race';
    this.setMode('menu');
    this.cam.start('menu');
    this.cam.setShot('title', true);
    this.moveCar(SHOWROOM.title);
    this.applyConditions('all');
    this.show('title');
    this.ctx.bus.emit('race', { phase: 'menu' });
  }
  quit() { this.withFade(() => this.toMenu()); }
  changeStage() {
    this.withFade(() => { const c = this.classic; this.toMenu(); this.lastTitle = c ? 'classic' : 'race'; this.stack.push(...this.roots(c), { name: 'car', focus: this.carId }); this.moveCar(SHOWROOM[this.stageId] ?? SHOWROOM.title); this.show('stage'); });
  }

  /** the screens below the car choice; picks the mode up again after the main menu put it back */
  roots(classic) { if (!classic) return [{ name: 'title', focus: 'race' }]; this.setLook('plain'); return [{ name: 'title', focus: 'classic' }, { name: 'classic', focus: 'race' }]; }

  leaveDriving() {
    this.race = null;
    this.hudState.race = null;
    this.ghost.hide();
    this.ghostTrack = null;
    this.speech.stop();
    this.clearOverlay();
    this.hideUI = false;
  }

  startRace({ stage, car, hour, weather, skipCountdown = false, keepCar = false } = {}) {
    const ctx = this.ctx, s = this.settings;
    const st = (typeof stage === 'string' ? STAGES.find(x => x.id === stage) : stage) || this.stage;
    this.pending = null;
    this.fade.classList.remove('on');
    this.leaveDriving();
    this.hideScreen();
    this.stack.length = 0;
    this.stage = st; this.stageId = st.id;
    s.stage = st.id;
    if (hour != null) s.hour = +hour;
    if (weather) s.weather = weather;
    if (car && ctx.CARS[car]) this.setCar(car);
    this.flow = 'race';
    if (!keepCar) this.moveCar(st.from);
    const rec = loadRecord(st.id);
    this.race = new Race(ctx.world).begin(st, { countdown: !skipCountdown, best: rec.best });
    if (keepCar) { this.race.prog = this.race.localS = Math.max(st.from, Math.min(st.to - 5, ctx.car.s)); }
    this.ghostTrack = rec.best ? new GhostTrack(loadGhost(st.id)) : null;
    if (this.ghostTrack && !this.ghostTrack.valid) this.ghostTrack = null;
    if (this.ghostTrack) { this.ghost.setSpec(ctx.CARS[rec.best.car] || ctx.CARS.polo); }
    this.codriver.reset(keepCar ? ctx.car.s : st.from, st.to);
    this.hudState.race = this.race;
    this.cam.release();
    this.applyView();
    this.setMode(skipCountdown ? 'race' : 'countdown');
    this.hud.setup('race', st, ctx.CARS[this.carId], s.units);
    this.applyConditions('all');
    if (!skipCountdown) {
      this.cam.start('count');
      this.tip(this.nav.device === 'pad' ? '按住 A + RT 蓄转速，绿灯亮起松开 A' : '按住 空格 + W 蓄转速，绿灯亮起松开空格');
    } else this.hint(6);
    Object.assign(ctx.game, { stage: st, time: 0, penalty: 0, splits: this.race.splits, best: rec.best });
    ctx.bus.emit('race', { phase: skipCountdown ? 'go' : 'countdown', stage: st.id });
  }

  startFree(spot) {
    const ctx = this.ctx;
    this.pending = null;
    this.fade.classList.remove('on');
    this.leaveDriving();
    this.hideScreen();
    this.stack.length = 0;
    this.flow = 'free';
    this.cam.release();
    this.applyView();
    if (spot != null) this.moveCar(spot);
    this.setMode('free');
    this.hud.setup('free', { id: 'all', name: '自由漫游', from: 0, to: ctx.world.track.length - 1 }, ctx.CARS[this.carId], this.settings.units);
    this.codriver.reset(spot ?? ctx.car.s, ctx.world.track.length);
    this.applyConditions('all');
    this.hint(8);
    ctx.bus.emit('race', { phase: 'free' });
  }

  teleport(s) {
    this.withFade(() => {
      this.stack.length = 0;
      this.hideScreen();
      this.freeSpot = s;
      this.moveCar(s);
      this.codriver.reset(s, this.ctx.world.track.length);
      this.speech.stop();
      this.setMode('free');
      this.ctx.bus.emit('race', { phase: 'resume' });
    });
  }

  tip(text) {
    this.tipEl.className = 'tip';
    const sp = document.createElement('span');
    sp.textContent = text;
    this.tipEl.replaceChildren(sp);
  }
  hint(sec) { this.hintTime = sec; this.drawHints(); }

  pause() {
    if (this.mode !== 'race' && this.mode !== 'countdown' && this.mode !== 'free') return;
    this.pausedFrom = this.mode;
    this.stack.length = 0;
    this.lastPause = 'resume';
    this.setMode('pause');
    this.speech.pause();
    this.show('pause');
    this.ctx.bus.emit('race', { phase: 'pause' });
  }
  resume() {
    if (this.mode !== 'pause') return;
    this.stack.length = 0;
    this.hideScreen();
    this.setMode(this.pausedFrom);
    this.applyConditions('dynamic');
    this.speech.resume();
    this.hud.zoom = this.settings.minimap;
    if (this.hud.units !== this.settings.units) { this.hud.units = this.settings.units; for (const w of this.hud.widgets) w.key = NaN; }
    this.ctx.bus.emit('race', { phase: 'resume' });
  }
  restart() {
    this.withFade(() => this.startRace({ stage: this.stage, car: this.carId }));
  }
  confirmClear() {
    this.open('confirm', { title: '清除全部成绩？', text: '全部赛段的最佳时间、排行与幽灵车都会删除，且无法恢复。', yes: '确认清除', onYes: () => { clearRecords(ALL_STAGES.map(x => x.id)); this.back(); this.banner('成绩已清除'); } });
  }

  // =====================================================================================
  // photo mode
  openPhoto() {
    if (this.mode === 'race' || this.mode === 'countdown' || this.mode === 'free') this.pause();
    if (this.mode !== 'pause' && this.mode !== 'finish') return;
    this.photoBack = { mode: this.mode, screen: this.screenName, stack: this.stack.slice(), cam: this.cam.mode, saved: this.cam.savedFov };
    const v = this.ctx.visual;
    if (v && !v._uiFrozen) this.freeze(v);
    this.speech.stop();
    this.setMode('photo');
    this.cam.initPhoto();
    this.show('photo');
  }
  closePhoto() {
    const b = this.photoBack;
    if (!b) return;
    this.photoBack = null;
    this.hideUI = false;
    this.screenHost.style.display = '';
    if (b.cam) { this.cam.mode = b.cam; } else this.cam.release();
    this.cam.savedFov = b.cam ? b.saved : null;
    this.setMode(b.mode);
    this.stack = b.stack;
    this.show(b.screen || 'pause');
    this.persist();
  }
  toggleUI() {
    this.hideUI = !this.hideUI;
    this.screenHost.style.display = this.hideUI ? 'none' : '';
    this.drawHints();
  }
  shoot() {
    const ctx = this.ctx;
    try {
      ctx.mods.sky.render(0); // the drawing buffer is only guaranteed right after a render
      const url = ctx.canvas.toDataURL('image/png');
      const a = document.createElement('a'), d = new Date(), p = n => String(n).padStart(2, '0');
      a.href = url;
      a.download = `bayanbulak-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
      a.click();
      this.flash('照片已导出');
    } catch { this.flash('此浏览器不允许导出照片'); }
  }
  flash(text) {
    this.hints.innerHTML = `<span>${text}</span>`;
    this.flashT = 2;
  }
  photoKey(code, e) {
    if (code === 'Escape' || code === 'Backspace' || code === 'KeyP') { if (!e.repeat) this.closePhoto(); return true; }
    if (code === 'KeyH') { if (!e.repeat) this.toggleUI(); return true; }
    if (code === 'Space') { if (!e.repeat) this.shoot(); return true; }
    if (code === 'Enter' || code === 'NumpadEnter') { if (!e.repeat) this.nav.activate(); return true; }
    if (code.startsWith('Arrow')) { this.nav.move(code === 'ArrowLeft' ? -1 : code === 'ArrowRight' ? 1 : 0, code === 'ArrowUp' ? -1 : code === 'ArrowDown' ? 1 : 0); return true; }
    if (code === 'Tab') { this.nav.step(e.shiftKey ? -1 : 1); return true; }
    return /^(Key|Shift|Digit)/.test(code); // flying keys: tracked in nav.held, kept away from the car
  }

  hudKey(code) {
    const driving = this.mode === 'race' || this.mode === 'countdown' || this.mode === 'free';
    if (!driving || this.pending) return false;
    if (code === 'Escape') { this.pause(); return true; }
    if (code === 'KeyP') { this.openPhoto(); return true; }
    if (code === 'KeyM') {
      const order = ['near', 'far', 'off'];
      this.settings.minimap = order[(order.indexOf(this.settings.minimap) + 1) % 3];
      this.hud.zoom = this.settings.minimap;
      this.hud.mini.key = NaN;
      this.persist();
      return true;
    }
    const R = this.ctx.mods.audio?.radio;
    if (R && (code === 'KeyT' || code === 'BracketLeft' || code === 'BracketRight')) { if (code === 'KeyT') R.cycle(1); else R.skip(code === 'BracketLeft' ? -1 : 1); return true; }
    if (code === 'KeyN') {
      this.settings.voice = !this.settings.voice;
      if (!this.settings.voice) this.speech.stop();
      this.banner(this.settings.voice ? '领航语音：开' : '领航语音：关', '', 1.4);
      this.persist();
      return true;
    }
    return false;
  }
  hudPad(b) {
    if (this.mode === 'photo') { if (b === 3) this.toggleUI(); if (b === 2) this.shoot(); return; }
    if (b === 9) this.pause();
    const R = this.ctx.mods.audio?.radio; if (R && this.mode !== 'photo') { if (b === 13) R.cycle(1); else if (b === 14 || b === 15) R.skip(b === 14 ? -1 : 1); }
  }
  startButton(src) {
    if (this.screenName === 'pause') { if (src === 'KeyP') this.openPhoto(); else this.resume(); return; }
    if (this.screenName === 'photo') { this.closePhoto(); return; }
    if (src === 'KeyP') return;
    const el = this.current?.el.querySelector('[data-id="next"],[data-id="go"],[data-id="retry"]');
    if (el) el._act(); else this.nav.activate();
  }

  _wheelAndDrag() {
    const canvas = this.ctx.canvas;
    addEventListener('pointerdown', e => {
      const onScene = e.target === canvas || e.target.classList?.contains('scr') || e.target.classList?.contains('ov');
      if (onScene && (this.mode === 'photo' || this.screenName === 'car')) this.drag = { x: e.clientX, y: e.clientY };
    });
    addEventListener('pointermove', e => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      if (this.mode === 'photo') this.cam.look(dx * .004, dy * .004);
      else this.cam.angle -= dx * .008;
    });
    addEventListener('pointerup', () => { this.drag = null; });
    addEventListener('wheel', e => {
      if (this.mode !== 'photo') return;
      this.cam.photo.fov = Math.max(14, Math.min(100, this.cam.photo.fov + Math.sign(e.deltaY) * 3));
      for (const r of this.screenHost.querySelectorAll('[data-id="ph-fov"]')) r._refresh();
    }, { passive: true });
  }

  onResize() {
    this.hud.resize();
    if (this.current && this.screenName !== 'finish') {
      const id = this.nav.cur?.dataset.id;
      this.show(this.screenName, this.currentExtra);
      const el = id && this.current.el.querySelector(`[data-id="${id}"]`);
      if (el) this.nav.focus(el, 'init');
    }
  }

  // =====================================================================================
  boot() {
    this.booted = true;
    const ctx = this.ctx, p = ctx.params, raceId = p.get('race');
    if (p.get('units')) this.settings.units = p.get('units');
    if (raceId || (!p.has('s') && !p.has('v'))) {
      if (p.has('hour')) this.settings.hour = +p.get('hour');
      if (p.has('weather')) this.settings.weather = p.get('weather');
    }
    if (raceId) {
      this.startRace({ stage: raceId, car: this.carId, skipCountdown: p.get('skip') === '1' });
    } else if (p.has('s') || p.has('v')) {
      // tool / debug URLs that place the car: go straight to driving, leave the world as it is
      this.flow = 'free';
      this.setMode('free');
      this.hud.setup('free', { id: 'all', name: '自由漫游', from: 0, to: ctx.world.track.length - 1 }, ctx.CARS[this.carId], this.settings.units);
      this.codriver.reset(ctx.car.s, ctx.world.track.length);
    } else {
      if (this.carId !== ctx.car.id) this.setCar(this.carId);
      const go = p.get('go'), classic = p.has('classic');
      this.toMenu();
      if (go) { // came over from the other map: carry on where the player left off
        try { const u = new URL(location.href); u.searchParams.delete('go'); u.searchParams.delete('stage'); u.searchParams.delete('classic'); history.replaceState(history.state, '', u.href); } catch { /* file:// restrictions */ }
        const roots = this.roots(classic);
        if (go === 'free') this.startFree(this.freeSpot);
        else { this.flow = 'race'; this.stack.push(...roots, { name: 'car', focus: this.carId }, { name: 'stage', focus: this.stageId }); this.moveCar(SHOWROOM[this.stageId] ?? SHOWROOM.title); this.show('cond'); }
      }
    }
  }

  /** somebody else wrote ctx.game.mode (tests, other modules): follow it */
  adopt(m) {
    const prev = this.mode;
    if (m === 'menu') this.toMenu();
    else if (m === 'race') {
      if (prev === 'pause' || prev === 'photo') { this.mode = 'pause'; this.photoBack = null; this.pausedFrom = 'race'; this.resume(); if (!this.race) this.startRace({ stage: this.stage, skipCountdown: true, keepCar: true }); }
      else if (!this.race || this.race.state === 'finished') this.startRace({ stage: this.stage, skipCountdown: true, keepCar: true });
      else { this.hideScreen(); this.cam.release(); this.setMode('race'); }
    } else if (m === 'countdown') this.startRace({ stage: this.stage });
    else if (m === 'free') { this.startFree(null); }
    else if (m === 'pause') { this.ctx.game.mode = prev; if (prev === 'menu') { this.startFree(null); } this.pause(); }
    else if (m === 'photo') { this.ctx.game.mode = prev; if (prev === 'menu') this.startFree(null); this.openPhoto(); }
    else if (m === 'finish') { if (this.race) { this.ctx.game.mode = prev; this.finishRace({ time: this.race.time, penalty: this.race.penalty, total: this.race.total }); } else this.ctx.game.mode = prev; }
    else this.ctx.game.mode = prev;
  }

  finishRace(ev) {
    const ctx = this.ctx, race = this.race, st = this.stage, s = this.settings;
    race.state = 'finished';
    const splits = race.splits.map(p => p.time ?? ev.total);
    const run = { total: ev.total, car: this.carId, weather: ctx.env.weather, hour: ctx.env.hour, date: Date.now(), penalty: ev.penalty, splits };
    const complete = race.splits.every(p => p.time != null);
    const saved = complete ? saveRun(st.id, run, race.samples) : { isBest: false, rank: 0, previous: loadRecord(st.id).best };
    this.result = { ...run, ...saved, time: ev.time, stage: st, names: race.splits.map(p => p.name), penalties: race.penalties, avg: (st.to - st.from) / Math.max(1, ev.time) };
    this.setMode('finish');
    ctx.game.best = loadRecord(st.id).best;
    this.speech.stop();
    this.clearOverlay();
    const f = document.createElement('div');
    f.className = 'flag';
    const sm = document.createElement('small'); sm.textContent = MAP.name;
    f.append('完赛！', sm);
    this.flagEl.replaceChildren(f);
    this.cam.start('finish');
    ctx.bus.emit('race', { phase: 'finish', total: ev.total, stage: st.id });
    this.after(3.2, () => {
      if (this.mode !== 'finish') return;
      this.flagEl.replaceChildren();
      this.banners.replaceChildren();
      this.ghost.hide();
      this.stack.length = 0;
      this.show('finish');
      this.hud.setVisible(false);
    });
  }

  raceEvent(e) {
    const ctx = this.ctx, bus = ctx.bus;
    switch (e.type) {
      case 'count': {
        if (e.n > 0) {
          this.countEl.replaceChildren(this.big(String(e.n), 'count n'));
          this.lights(6 - e.n);
          bus.emit('count', { n: e.n });
          if (this.settings.voice) this.speech.word('c' + e.n, String(e.n));
        } else {
          bus.emit('count', { n: 0 });
        }
        break;
      }
      case 'go': {
        this.countEl.replaceChildren(this.big('GO!', 'count go'));
        this.lights(5, true);
        this.tipEl.replaceChildren();
        if (this.settings.voice) this.speech.word('go', 'GO!', 1.3);
        this.setMode('race');
        this.hint(7);
        this.after(1.1, () => { this.countEl.replaceChildren(); this.lightsEl.replaceChildren(); });
        bus.emit('race', { phase: 'go' });
        break;
      }
      case 'jump':
        this.setMode('race'); // the car is free to roll: it really is a false start
        break;
      case 'perfect': this.banner('完美起步', 'good'); break;
      case 'split':
        if (!e.last) {
          this.hud.splitFlash = 4;
          bus.emit('race', { phase: 'split', i: e.i, time: e.split.time, delta: e.split.delta });
        }
        break;
      case 'penalty': this.banner(`${e.name}  +${e.sec} 秒`, 'bad'); break;
      case 'return':
        this.moveCar(e.s);
        this.codriver.reset(e.s, this.stage.to);
        this.speech.stop();
        this.banner('已送回赛道', '', 1.8);
        break;
      case 'finish': this.finishRace(e); break;
    }
  }
  big(text, cls) { const d = document.createElement('div'); d.className = cls; d.textContent = text; return d; }
  lights(n, go) {
    if (!this.lightsEl.firstChild) for (let i = 0; i < 5; i++) this.lightsEl.appendChild(document.createElement('i'));
    this.lightsEl.className = 'lights' + (go ? ' go' : '');
    [...this.lightsEl.children].forEach((c, i) => c.classList.toggle('on', !go && i < n));
  }

  // =====================================================================================
  update(dt) {
    const ctx = this.ctx;
    if (!this.booted) this.boot();
    this.nav.poll(dt);
    if (this.pending && (this.pending.t -= dt) <= 0) {
      const fn = this.pending.fn;
      this.pending = null;
      fn();
      this.fade.classList.remove('on');
    }
    if (ctx.game.mode !== this.mode) this.adopt(ctx.game.mode);
    const mode = this.mode, car = ctx.car, sdt = mode === 'pause' || mode === 'photo' ? 0 : dt;

    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i];
      if ((t.t -= sdt) <= 0) { this.timers.splice(i, 1); t.fn(); }
    }
    if (this.hintTime > 0 && (this.hintTime -= sdt) <= 0 && !this.current) this.drawHints();
    if (this.flashT > 0 && (this.flashT -= dt) <= 0) this.drawHints();

    // --- race ---------------------------------------------------------------------------
    const race = this.race;
    if (race && (mode === 'countdown' || mode === 'race')) {
      const held = this.nav.held;
      this.keys ||= { throttle: false, handbrake: false };
      this.keys.throttle = held.has('KeyW') || held.has('ArrowUp');
      this.keys.handbrake = held.has('Space');
      const events = race.update(dt, car, this.keys);
      for (let i = 0; i < events.length; i++) this.raceEvent(events[i]);
    }
    this.speech.update(sdt);
    if (this.radio) { const l = this.speech.line, v = this.settings.volume; this.radio.update(dt, { volume: v.music * v.master, talk: !!l && l.t < l.len && !!this.settings.voice, menu: !!this.current }); this.np.update(dt, (mode === 'race' || mode === 'free' || mode === 'countdown') && !this.hideUI && !this.current); }
    const driving = this.mode === 'race' || this.mode === 'free';
    this.subs.update(this.speech.line, this.settings.subs, driving && !this.hideUI);

    // --- co-driver -----------------------------------------------------------------------
    let s = car.s || 0;
    if (race && this.mode !== 'free') s = race.state === 'finished' ? race.stage.to : race.localS;
    const notesOn = this.flow === 'race' ? !!race && race.state === 'race' : this.settings.freeNotes;
    if (driving && notesOn) {
      if (this.mode === 'free' && Math.abs(s - this.lastS) > 60) { this.codriver.reset(s, ctx.world.track.length); this.speech.stop(); }
      this.lastS = s;
      const o = this._o || (this._o = {});
      ctx.world.sample(s, o);
      const along = car.vel ? car.vel.x * o.tx + car.vel.z * o.tz : car.speed;
      if (along > 1.5 && !(race && race.warning)) {
        const call = this.codriver.update(dt, s, along);
        if (call) {
          this.speech.call(call, !!this.settings.voice);
          if (this.settings.subs === 'off') this.hud.setCall(call.text);
          ctx.bus.emit('note', { text: call.text, s: call.notes[0].s, notes: call.notes });
        }
      }
    }

    // --- warnings ------------------------------------------------------------------------
    let warn = '';
    if (this.mode === 'race' && race) {
      const w = race.warning;
      warn = w === 'wrongway' ? '逆行！请掉头' : w === 'offroad' ? `返回赛道！${Math.ceil(race.warnLeft)} 秒后自动送回` : w === 'stuck' ? '动弹不得？按 R 复位' : w === 'flipped' ? '车辆翻覆 · 按 R 复位' : '';
    } else if (this.mode === 'free') {
      const q = car.quat;
      this.flipT = 1 - 2 * (q.x * q.x + q.z * q.z) < .25 ? (this.flipT || 0) + dt : 0;
      if (this.flipT > 1.2) warn = '车辆翻覆 · 按 R 复位';
    }
    if (warn !== this.warnText) {
      this.warnText = warn;
      if (warn) { const sp = document.createElement('span'); sp.textContent = warn; this.warnEl.replaceChildren(sp); }
      else this.warnEl.replaceChildren();
    }

    // --- ghost ----------------------------------------------------------------------------
    const H = this.hudState;
    H.ghost = null; H.ghostS = null; H.free = null;
    if (race && this.ghostTrack && (this.mode === 'race' || this.mode === 'countdown' || this.mode === 'pause')) {
      const g = this.ghostTrack.at(this.mode === 'countdown' ? 0 : race.total);
      if (g && this.settings.ghost && !g.done) {
        this.ghost.place(g, car.pos);
        H.ghost = g; H.ghostS = g.s;
      } else this.ghost.hide();
      if (race.state === 'race' && race.prog > race.stage.from + 60) {
        const t = this.ghostTrack.timeAt(race.prog);
        if (t != null) H.free = race.total - t;
      }
    } else if (this.mode !== 'finish') this.ghost.hide();

    this.hud.skin();
    // --- HUD ------------------------------------------------------------------------------
    if (this.hud.visible) {
      H.car = car;
      H.s = race && this.mode !== 'free' ? Math.max(race.stage.from, race.localS) : car.s;
      H.showNotes = this.mode === 'free' ? this.settings.freeNotes : !!race && race.state !== 'finished';
      if (H.showNotes) this.codriver.upcoming(H.s, 3, this.upcoming); else this.upcoming.length = 0;
      this.hud.update(sdt, H);
    }

    // --- menu screens and photo controls ---------------------------------------------------
    this.current?.update?.(dt);
    if (this.mode === 'photo') this.flyPhoto(dt);
    // the camera wrapper does not run if a module lacks updateCamera
    if (this.cam.mode && this.cam.mode !== 'photo' && !ctx.mods.vehicle.updateCamera) this.cam.apply(dt, race ? race.clock : 0);
    if (this.cam.mode === 'count' && (!race || race.clock >= 4.9 || race.state !== 'countdown')) this.cam.release();

    const G = ctx.game;
    G.stage = this.stage;
    if (race) { G.time = race.time; G.penalty = race.penalty; G.splits = race.splits; }
  }

  flyPhoto(dt) {
    const k = this.nav.held, a = this.nav.pad.axes, b = this.nav.pad.buttons;
    const key = c => k.has(c) ? 1 : 0;
    const f = key('KeyW') - key('KeyS') - (a[1] || 0), r = key('KeyD') - key('KeyA') + (a[0] || 0);
    const u = key('KeyE') - key('KeyQ') + (b[7] || 0) - (b[6] || 0);
    if (f || r || u) this.cam.movePhoto(dt, f, r, u, k.has('ShiftLeft') || k.has('ShiftRight'));
    const lx = key('KeyL') - key('KeyJ') + (a[2] || 0), ly = key('KeyK') - key('KeyI') + (a[3] || 0);
    if (lx || ly) this.cam.look(lx * dt * 1.6, ly * dt * 1.2);
  }
}
