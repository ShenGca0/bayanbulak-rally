// Menu screens (DOM). Each builder returns {el, preferred, hint, update?(dt)}; `app` is the controller in index.js.
import { MAP, MAPS } from '../core/maps.js';
import { C, num, cn, weatherIcon, WEATHER_NAMES } from './draw.js';
import { fmtTime, fmtDelta, fmtClock, loadRecord } from './store.js';
import { CREDITS, LICENCES } from '../audio/rec.js';
import { MAP_CREDITS, TEX_CREDITS } from '../data/credits.js';
import { PLACES, placeAt, MAP_LABELS } from './map.js';
import { musicPage } from './radioui.js';

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k[0] === '_') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}
const rise = (el, delay) => { el.classList.add('rise'); el.style.animationDelay = delay + 'ms'; return el; };
const btn = (label, act, { primary = false, big = false, id } = {}) =>
  h('button', { class: 'btn f' + (primary ? ' primary' : '') + (big ? ' big' : ''), type: 'button', tabindex: '-1', 'data-id': id, _act: act }, h('i', null, label));

/** canvas with a CSS size in design units, backed at device resolution */
function canvas(w, hh, app, cls) {
  const k = app.scale(), c = h('canvas', { class: cls });
  c.width = Math.round(w * k); c.height = Math.round(hh * k);
  c.style.width = `calc(${w}*var(--u))`; c.style.height = `calc(${hh}*var(--u))`;
  const g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, 0, 0);
  return [c, g];
}

/** value row changed with left/right */
function stepper(label, sub, values, get, set, id) {
  const span = h('span');
  const row = h('div', { class: 'opt f', 'data-id': id });
  const index = () => Math.max(0, values.findIndex(v => v.v === get()));
  const draw = () => { span.textContent = values[index()].label; };
  row._adj = d => { const i = Math.min(values.length - 1, Math.max(0, index() + d)); if (values[i].v !== get()) set(values[i].v); draw(); };
  row._act = () => { set(values[(index() + 1) % values.length].v); draw(); };
  row._refresh = draw; row._values = l => { values = l.map(c => values.find(v => v.v === c.id) || { v: c.id, label: c.name.slice(0, 16) }); };
  row.append(h('label', null, label, sub ? h('small', null, sub) : null), h('div', { class: 'val' }, h('s', { 'data-dir': -1 }, '‹'), span, h('s', { 'data-dir': 1 }, '›')));
  draw();
  return row;
}

function sliderRow(label, sub, { min, max, step, get, set, fmt, id }) {
  const fill = h('i'), knob = h('div', { class: 'knob' }), out = h('em', { class: 'n' });
  const sl = h('div', { class: 'slider' }, h('div', { class: 'trk' }, fill), knob);
  const draw = () => {
    const t = Math.min(1, Math.max(0, (get() - min) / (max - min)));
    fill.style.width = t * 100 + '%';
    knob.style.left = `calc(${t * 100}% + ${8 - t * 16}*var(--u))`;
    out.textContent = fmt(get());
  };
  const put = v => { set(Math.min(max, Math.max(min, Math.round(v / step) * step))); draw(); };
  sl._set = t => put(min + t * (max - min));
  const row = h('div', { class: 'opt f', 'data-id': id, _adj: d => put(get() + d * step), _refresh: draw }, h('label', null, label, sub ? h('small', null, sub) : null), h('div', { class: 'val' }, sl, out));
  draw();
  return row;
}

const head = (kicker, title) => h('div', { class: 'head rise' }, h('div', { class: 'kicker' }, kicker), h('div', { class: 'h1' }, title));
const steps = (names, at) => h('div', { class: 'steps' }, names.map((n, i) => h('span', { class: i === at ? 'on' : i < at ? 'done' : '' }, `${i + 1} ${n}`)));

// ---------------------------------------------------------------------------------------------
/** main menu; classic = the front page of classic mode: same view, its own two ways in and its own book of times */
export const classic = app => title(app, true);
export function title(app, own) {
  const item = (label, sub, act, id) => h('div', { class: 'mi f', 'data-id': id, _act: act }, h('b', null, label), h('span', null, sub));
  const menu = own === true ? h('div', { class: 'menu' },
    item('计时比赛', '选车 · 选赛段 · 单独的成绩榜', () => app.beginFlow('race'), 'race'),
    item('自由漫游', '两张实景地图任你跑', () => app.beginFlow('free'), 'free'),
    item('返回', '回到主菜单', () => app.back(), 'back')) : h('div', { class: 'menu' },
    item('开始比赛', '选车 · 选赛段 · 计时冲刺', () => app.beginFlow('race'), 'race'),
    item('自由漫游', '两张实景地图任你跑', () => app.beginFlow('free'), 'free'),
    item('经典模式', '纯写实 · 氮气自动回复', () => app.open('classic'), 'classic'),
    item('设置', '画质 · 辅助 · 声音', () => app.open('settings'), 'settings'),
    item('操作说明', '键盘与手柄', () => app.open('help'), 'help'));
  [...menu.children].forEach((c, i) => rise(c, 180 + i * 60));
  const fact = (v, l) => h('div', null, h('b', { class: 'n' }, v), h('span', null, l));
  const T = app.ctx.world.track, st = app.roadStats;
  const bests = app.stages.map(s => ({ s, r: loadRecord(s.id).best }));
  const board = h('div', { class: 'abs', style: 'right:calc(48*var(--u));bottom:calc(52*var(--u));width:calc(320*var(--u))' },
    h('table', { class: 'tbl' }, h('tr', null, h('th', null, own === true ? '经典模式最佳' : '赛段最佳'), h('th', null, '赛车'), h('th', null, '成绩')),
      bests.map(({ s, r }) => h('tr', null, h('td', null, s.name), h('td', null, r ? app.carShort(r.car) : '—'), h('td', { class: 'n' }, r ? fmtTime(r.total) : '--:--.--')))));
  const el = h('div', { class: 'scr scrim-left' },
    h('div', { class: 'logo rise' },
      h('div', { class: 'kicker' }, MAP.kicker),
      h('div', { class: 'big' }, '巴音布鲁克'),
      h('div', { class: 'sub' }, h('b', null, own === true ? '经典模式' : '天山拉力'), h('i', null, own === true ? 'CLASSIC' : 'BAYANBULAK RALLY'))),
    rise(h('div', { class: 'facts' },
      fact((T.length / 1000).toFixed(2) + ' km', '真实赛道全长'),
      fact(st.hairpins + ' 个', '发卡弯'),
      fact(Math.round(st.hi) + ' m', '最高海拔'),
      app.ctx.world.hasTunnel ? fact(((T.tunnel[1] - T.tunnel[0]) / 1000).toFixed(2) + ' km', '铁力买提隧道') : fact(st.corners + ' 个', '高速弯')), 100),
    menu, rise(board, 420));
  return { el, preferred: menu.querySelector(`[data-id="${(own === true ? app.lastClassic : app.lastTitle) || 'race'}"]`), hint: own === true ? 'classic' : 'title' };
}

// ---------------------------------------------------------------------------------------------
const AXES = ['动力', '响应', '换挡', '下压力', '稳定', '轻量'];

export function carData(CARS) {
  const raw = {};
  for (const id in CARS) {
    const c = CARS[id], e = c.engine;
    let p = 0;
    for (const [rpm, k] of e.curve) p = Math.max(p, k * e.peakTq * rpm * Math.PI / 30);
    const ps = p / 735.5;
    const vGear = e.redline * Math.PI / 30 / (c.gears[c.gears.length - 1] * c.final) * c.wheelR * 3.6;
    const vDrag = Math.cbrt(2 * p * .86 / (1.2 * c.cd)) * 3.6;
    raw[id] = { ps, tq: e.peakTq, mass: c.mass, wb: c.wheelbase, lag: e.turboLag, shift: c.shiftTime, vmax: Math.min(vGear, vDrag), cl: c.clA, layout: { I4T: '直列四缸涡轮', I5T: '直列五缸涡轮', F4T: '水平对置四缸涡轮' }[e.layout] || e.layout };
  }
  const ids = Object.keys(raw);
  // each axis spans the four cars: the best one reaches the rim, the worst sits near the centre
  const axis = (f, lowerIsBetter) => { const v = ids.map(i => f(raw[i])), lo = Math.min(...v), hi = Math.max(...v); return r => { const t = hi > lo ? (f(r) - lo) / (hi - lo) : .5; return .28 + .72 * (lowerIsBetter ? 1 - t : t); }; };
  const fs = [axis(r => r.ps), axis(r => r.lag, true), axis(r => r.shift, true), axis(r => r.cl), axis(r => r.wb), axis(r => r.mass, true)];
  for (const id of ids) raw[id].radar = fs.map(f => f(raw[id]));
  raw.mean = AXES.map((_, i) => ids.reduce((m, id) => m + raw[id].radar[i], 0) / ids.length);
  return raw;
}

function drawRadar(g, w, hh, values, mean) {
  const cx = w / 2, cy = hh / 2 + 1, R = hh / 2 - 20, n = AXES.length;
  const P = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
  const ring = vals => { g.beginPath(); vals.forEach((v, i) => { const [x, y] = P(i, v); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); };
  g.clearRect(0, 0, w, hh);
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(255,255,255,.16)';
  for (const r of [.28, .52, .76, 1]) { ring(Array(n).fill(r)); g.stroke(); }
  g.beginPath(); for (let i = 0; i < n; i++) { g.moveTo(cx, cy); g.lineTo(...P(i, 1)); } g.stroke();
  ring(values);
  g.fillStyle = 'rgba(255,178,26,.34)'; g.fill(); g.strokeStyle = C.accent; g.lineWidth = 2; g.stroke();
  g.fillStyle = C.accent; values.forEach((v, i) => { const [x, y] = P(i, v); g.fillRect(x - 2.5, y - 2.5, 5, 5); });
  ring(mean); g.setLineDash([3, 3]); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.2; g.stroke(); g.setLineDash([]);
  g.font = cn(11.5, 700); g.fillStyle = C.paper; g.textBaseline = 'middle';
  AXES.forEach((name, i) => { const [x, y] = P(i, 1.2); g.textAlign = Math.abs(x - cx) < 4 ? 'center' : x > cx ? 'left' : 'right'; g.fillText(name, x + (Math.abs(x - cx) < 4 ? 0 : x > cx ? -4 : 4), y); });
  g.textAlign = 'left'; g.font = cn(10, 400); g.fillStyle = C.mute;
  g.setLineDash([3, 3]); g.strokeStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.moveTo(w - 70, hh - 8); g.lineTo(w - 52, hh - 8); g.stroke(); g.setLineDash([]);
  g.fillText('四车平均', w - 47, hh - 8);
}

export function car(app) {
  const CARS = app.ctx.CARS, data = app.carData, ids = Object.keys(CARS);
  const race = app.flow === 'race';
  const yr = h('div', { class: 'yr n' }), nm = h('div', { class: 'nm' }), bl = h('div', { class: 'bl' });
  const [cv, g] = canvas(330, 168, app);
  // [label, key, format, lower figure ranks first]
  const rows = [['功率', 'ps', v => `${Math.round(v)} 马力`], ['扭矩', 'tq', v => `${v} N·m`], ['车重', 'mass', v => `${v} kg`, true], ['轴距', 'wb', v => `${v.toFixed(2)} m`], ['涡轮迟滞', 'lag', v => `${v.toFixed(2)} s`, true], ['换挡用时', 'shift', v => `${Math.round(v * 1000)} ms`, true], ['极速', 'vmax', v => app.settings.units === 'mph' ? `${Math.round(v * .621371)} mph` : `${Math.round(v)} km/h`]];
  const bars = {}, vals = {}, ranks = {};
  const spec = h('div', { class: 'spec' }, rows.map(([l, key]) => { bars[key] = h('i'); vals[key] = h('b', { class: 'n' }); ranks[key] = h('u', { class: 'n' }); return [h('span', null, l), h('em', null, bars[key]), vals[key], ranks[key]]; }));
  const engine = h('div', { class: 'bl', style: 'margin-top:calc(8*var(--u))' });
  let shown = null, pending = null, wait = 0;
  const show = id => {
    const c = CARS[id], d = data[id];
    shown = id;
    yr.textContent = c.year + ' · 拉力传奇';
    nm.textContent = c.name;
    bl.textContent = c.blurb;
    drawRadar(g, 330, 168, d.radar, data.mean);
    for (const [, key, f, low] of rows) {
      const all = ids.map(i => data[i][key]);
      bars[key].style.width = d[key] / Math.max(...all) * 100 + '%';
      vals[key].textContent = f(d[key]);
      const rank = 1 + all.filter(v => low ? v < d[key] - 1e-6 : v > d[key] + 1e-6).length;
      ranks[key].textContent = '#' + rank;
      ranks[key].className = 'n' + (rank === 1 ? ' top' : '');
    }
    engine.textContent = `${d.layout} · 全时四驱 · 6 速序列式变速箱`;
    for (const card of cards.children) card.classList.toggle('sel', card.dataset.id === id);
  };
  const choose = id => { pending = id; wait = .16; show(id); };
  const next = () => { app.setCar(shown); race ? app.open('stage') : app.open('cond'); };
  const cards = h('div', { class: 'cards' }, ids.map((id, i) => h('div', {
    class: 'card f', 'data-id': id,
    _focus: via => { if (via !== 'mouse') choose(id); },
    _act: () => { if (shown !== id) { choose(id); return; } next(); }
  }, h('small', { class: 'n' }, `0${i + 1} · ${CARS[id].year}`), h('b', null, CARS[id].name))));
  [...cards.children].forEach((c, i) => rise(c, 100 + i * 50));
  const el = h('div', { class: 'scr scrim-car' },
    head(race ? '比赛' : '自由漫游', '选择赛车'),
    steps(race ? ['赛车', '赛段', '条件'] : ['赛车', '条件'], 0),
    rise(h('div', { class: 'carinfo' }, yr, nm, bl, cv, spec, engine), 60),
    cards,
    h('div', { class: 'foot' }, btn('返回', () => app.back(), { id: 'back' }), btn(race ? '下一步 · 选择赛段' : '下一步 · 时间与天气', next, { primary: true, id: 'next' })));
  show(app.carId);
  return {
    el, hint: 'car', preferred: cards.querySelector(`[data-id="${app.carId}"]`),
    update(dt) { if (pending && (wait -= dt) <= 0) { const id = pending; pending = null; app.setCar(id); } },
    tab(d) { const i = (ids.indexOf(shown) + d + ids.length) % ids.length; app.nav.focus(cards.children[i], 'key'); choose(ids[i]); }
  };
}

// ---------------------------------------------------------------------------------------------

export function stage(app) {
  const race = app.stages, W = 802, H = 418, PH = 112;
  const k = app.scale();
  const [mc, mg] = canvas(W, H, app), [ov, og] = canvas(W, H, app), [pc, pg] = canvas(W, PH, app), [po, pog] = canvas(W, PH, app);
  let sel = app.stageId, view = null, prof = null, t = 0, S = null;
  const desc = h('p'), stats = h('div', { class: 'stats' });
  const show = async id => {
    sel = id;
    for (const c of list.children) c.classList.toggle('sel', c.dataset.id === id);
    const st = race.find(s => s.id === id), sheet = app.atlas[st.map] || await app.sheet(st.map);
    if (sel !== id) return;
    S = sheet;
    const info = S.info;
    view = S.map.fit(st, Math.round(W * k), Math.round(H * k), 40 * k);
    mg.setTransform(1, 0, 0, 1, 0, 0);
    S.map.draw(mg, view, st, info, k);
    pg.clearRect(0, 0, W, PH);
    prof = S.map.profile(pg, st, info, 16, 6, W - 32, PH - 10, 1);
    desc.textContent = st.text;
    const s = S.map.stats(st, info), rec = loadRecord(id).best;
    const cell = (v, l) => h('div', null, h('b', { class: 'n' }, v), h('span', null, l));
    stats.replaceChildren(
      cell((s.length / 1000).toFixed(1) + ' km', '赛段长度'), cell(s.hairpins + ' / ' + s.corners, '发卡弯 / 弯道'), cell(rec ? fmtTime(rec.total) : '--:--.--', '个人最佳'),
      cell('+' + Math.round(s.up) + ' m', '累计爬升'), cell('−' + Math.round(s.down) + ' m', '累计下降'), cell(Math.round(s.gravel / s.length * 100) + '%', '砂石路面'));
  };
  const next = () => { app.stageId = sel; const to = race.find(s => s.id === sel).map; if (to !== MAP.id) app.travel(to, { go: 'race', stage: sel, car: app.carId }); else app.open('cond'); };
  const list = h('div', { class: 'stages' }, race.map(st => h('div', {
    class: 'stage f', 'data-id': st.id,
    _focus: () => { if (sel !== st.id) show(st.id); },
    _act: () => { sel = st.id; next(); }
  }, h('b', null, st.name), h('div', { class: 'meta' }, h('span', null, `${MAPS[st.map].name} · ${st.tag}`), h('span', { class: 'n' }, ((st.to - st.from) / 1000).toFixed(1) + ' km')))));
  [...list.children].forEach((c, i) => rise(c, 60 + i * 50));
  const leg = (col, l) => h('span', null, h('i', { style: 'background:' + col }), l);
  const el = h('div', { class: 'scr scrim-full' },
    head('比赛', '选择赛段'), steps(['赛车', '赛段', '条件'], 1),
    list,
    rise(h('div', { class: 'sinfo' }, desc, stats, h('div', { class: 'legend' }, leg(C.accent, '柏油'), leg('#e9cf95', '砂石'), leg('#7f92b0', '隧道'), leg('#ff4d3d', '发卡弯'))), 200),
    rise(h('div', { class: 'mapbox' }, mc, ov), 80),
    rise(h('div', { class: 'profbox' }, pc, po), 140),
    h('div', { class: 'foot' }, btn('返回', () => app.back(), { id: 'back' }), btn('下一步 · 时间与天气', next, { primary: true, id: 'next' })));
  show(sel);
  app.map.ready.then(() => { if (el.isConnected) show(sel); });
  return {
    el, hint: 'stage', preferred: list.querySelector(`[data-id="${sel}"]`),
    tab(d) { const i = (race.findIndex(s => s.id === sel) + d + race.length) % race.length; app.nav.focus(list.children[i]); show(race[i].id); },
    update(dt) { // a runner tracing the route on map and profile together
      if (S?.world.map.id !== race.find(s => s.id === sel).map) return;
      t = (t + dt / 9) % 1;
      const st = race.find(s => s.id === sel), s = st.from + (st.to - st.from) * t, p = S.world.sample(s);
      const [x, y] = S.map.px(view, p.x, p.z);
      og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, ov.width, ov.height);
      og.fillStyle = 'rgba(255,255,255,.22)'; og.beginPath(); og.arc(x, y, 12 * k, 0, 7); og.fill();
      og.fillStyle = '#fff'; og.strokeStyle = '#111'; og.lineWidth = 2 * k; og.beginPath(); og.arc(x, y, 5 * k, 0, 7); og.fill(); og.stroke();
      pog.clearRect(0, 0, W, PH);
      const px = prof.X(s), py = prof.Y(s);
      pog.fillStyle = 'rgba(255,255,255,.35)'; pog.fillRect(px - .5, py, 1, prof.bottom - py);
      pog.fillStyle = '#fff'; pog.beginPath(); pog.arc(px, py, 4, 0, 7); pog.fill();
      pog.font = num(11.5, 700); pog.textAlign = px > W - 90 ? 'right' : 'left';
      const under = py < 34 && (px < 130 || px > W - 130); // keep clear of the highest / lowest captions
      pog.fillText(`${Math.round(p.y + 2500)} m`, px + (px > W - 90 ? -8 : 8), under ? py + 20 : Math.max(12, py - 6));
    }
  };
}

// ---------------------------------------------------------------------------------------------
const WEATHER_ORDER = ['clear', 'cloudy', 'overcast', 'rain', 'storm', 'fog', 'snow', 'blizzard', 'dust'];
export const DAY_LENGTHS = [{ v: 180, label: '8 分钟' }, { v: 60, label: '24 分钟' }, { v: 30, label: '48 分钟' }, { v: 12, label: '2 小时' }, { v: 1, label: '真实时间' }];
const PRESETS = [[6.5, '清晨'], [12, '正午'], [18.8, '黄昏'], [23, '深夜']];

export function cond(app) {
  const s = app.settings, inPause = app.fromPause, race = app.flow === 'race';
  const clock = h('span', { class: 'clock n' });
  const fill = h('i'), knob = h('div', { class: 'knob' });
  const sl = h('div', { class: 'slider sky' }, h('div', { class: 'trk' }, fill), knob);
  const drawTime = () => {
    const t = s.hour / 24;
    knob.style.left = `calc(${t * 100}% + ${8 - t * 16}*var(--u))`;
    clock.textContent = fmtClock(s.hour);
    for (const c of presets.children) c.classList.toggle('sel', Math.abs(+c.dataset.h - s.hour) < .05);
  };
  const setHour = v => { s.hour = ((Math.round(v * 4) / 4) % 24 + 24) % 24; app.applyConditions('hour'); drawTime(); };
  sl._set = t => setHour(Math.min(23.75, t * 24));
  const timeRow = h('div', { class: 'f', 'data-id': 'hour', _adj: d => setHour(s.hour + d * .5), style: 'border:0' }, sl);
  sl.classList.add('inrow');
  const presets = h('div', { class: 'presets' }, PRESETS.map(([hr, name]) => h('div', { class: 'chipbtn f', 'data-h': hr, 'data-id': 'h' + hr, _act: () => { s.hour = hr; app.applyConditions('hour'); drawTime(); } }, name, h('small', { class: 'n' }, fmtClock(hr)))));
  const tiles = h('div', { class: 'wgrid' }, WEATHER_ORDER.map(w => {
    const [c, g] = canvas(26, 26, app);
    weatherIcon(g, 1, 1, 24, w, C.paper);
    const tile = h('div', { class: 'chipbtn wt f', 'data-w': w, 'data-id': 'w-' + w, _act: () => { s.weather = w; app.applyConditions('weather'); mark(); } }, c, h('span', null, WEATHER_NAMES[w]));
    tile._icon = (col) => { g.clearRect(0, 0, 26, 26); weatherIcon(g, 1, 1, 24, w, col); };
    return tile;
  }));
  const mark = () => { for (const c of tiles.children) c.classList.toggle('sel', c.dataset.w === s.weather); };
  const opts = h('div', null,
    !race && !inPause ? stepper('地图', '换地图要重新加载一次', Object.values(MAPS).map(m => ({ v: m.id, label: m.name })), () => app.freeMap, v => { app.freeMap = v; }, 'map') : null,
    stepper('昼夜与天气动态变化', '时间流逝，天气随机转换', [{ v: true, label: '开' }, { v: false, label: '关' }], () => s.dynamic, v => { s.dynamic = v; app.applyConditions('dynamic'); }, 'dynamic'),
    stepper('一昼夜时长', null, DAY_LENGTHS, () => s.timeScale, v => { s.timeScale = v; app.applyConditions('dynamic'); }, 'daylen'),
    race && !inPause ? stepper('幽灵车', '显示本赛段最佳成绩的回放', [{ v: true, label: '显示' }, { v: false, label: '隐藏' }], () => s.ghost, v => { s.ghost = v; app.persist(); }, 'ghost') : null);
  const go = () => app.confirmConditions();
  const el = h('div', { class: 'scr scrim-left' },
    head(inPause ? '自由漫游' : race ? '比赛' : '自由漫游', '时间与天气'),
    inPause ? null : steps(race ? ['赛车', '赛段', '条件'] : ['赛车', '条件'], race ? 2 : 1),
    rise(h('div', { class: 'cond' },
      h('div', { class: 'sec' }, h('span', null, '出发时间'), clock), timeRow, presets,
      h('div', { class: 'sec' }, h('span', null, '天气')), tiles, opts), 60),
    h('div', { class: 'foot' }, btn('返回', () => app.back(), { id: 'back' }), btn(inPause ? '应用并返回' : race ? '出 发' : '开始漫游', go, { primary: true, big: true, id: 'go' })));
  drawTime(); mark();
  return { el, hint: 'cond', preferred: el.querySelector('[data-id="go"]') };
}

// ---------------------------------------------------------------------------------------------
const TABS = [['video', '画质'], ['assist', '驾驶辅助'], ['audio', '声音'], ['music', '音乐'], ['game', '游戏'], ['credits', '素材署名']];
const ON_OFF = [{ v: true, label: '开' }, { v: false, label: '关' }];

export function settings(app) {
  const s = app.settings, ctx = app.ctx;
  let tab = app.settingsTab || 'video';
  const body = h('div', { class: 'pbody' }), note = h('div', { class: 'note' });
  const tabs = h('div', { class: 'tabs' }, TABS.map(([id, label]) => h('div', { class: 'tab f', 'data-id': 'tab-' + id, _act: () => show(id) }, label)));
  const pct = v => Math.round(v * 100) + '%';
  const vol = (key, label, sub) => sliderRow(label, sub, { min: 0, max: 1, step: .05, fmt: pct, id: 'vol-' + key, get: () => s.volume[key], set: v => { s.volume[key] = v; app.applyAudio(); } });
  const assist = (key, label, sub) => stepper(label, sub, ON_OFF, () => s.assists[key], v => { s.assists[key] = v; app.applyAssists(); syncPreset(); }, 'as-' + key);
  const PRESET = {
    easy: { abs: true, tc: true, stability: true, steering: true, autoGears: true },
    sport: { abs: true, tc: false, stability: false, steering: true, autoGears: true },
    pro: { abs: false, tc: false, stability: false, steering: false, autoGears: false }
  };
  const presetOf = () => Object.keys(PRESET).find(p => Object.keys(PRESET[p]).every(k => PRESET[p][k] === s.assists[k])) || 'custom';
  let presetRow = null;
  const syncPreset = () => presetRow?._refresh();
  const restartBtn = () => btn('立即重启应用画质', () => app.restartPage(), { primary: true, id: 'restart' });
  const restartBox = h('div', { class: 'row', style: 'justify-content:center;margin-top:calc(10*var(--u))' });
  const quality = () => {
    const changed = app.qualityNeedsRestart();
    note.className = 'note' + (changed ? ' warn' : '');
    note.textContent = changed ? '渲染分辨率已即时生效；地形、植被、阴影等细节需要重启页面后完全生效。' : '画面质量影响地形、植被、阴影与粒子数量。';
    if (changed && !restartBox.firstChild) restartBox.append(restartBtn());
    if (!changed) restartBox.replaceChildren();
  };
  function show(id) {
    tab = app.settingsTab = id;
    for (const t of tabs.children) t.classList.toggle('sel', t.dataset.id === 'tab-' + id);
    note.textContent = ''; note.className = 'note';
    restartBox.replaceChildren();
    let rows = [];
    if (id === 'video') {
      rows = [
        stepper('画面质量', null, [{ v: 'low', label: '低' }, { v: 'medium', label: '中' }, { v: 'high', label: '高' }, { v: 'ultra', label: '极致' }], () => ctx.quality, v => { app.setQuality(v); quality(); }, 'quality'),
        sliderRow('渲染分辨率', '降低可明显提升帧率', { min: .5, max: 1, step: .05, fmt: pct, id: 'scale', get: () => s.renderScale, set: v => { s.renderScale = v; app.applyVideo(); } })
      ];
      body.replaceChildren(...rows, note, restartBox);
      quality();
      return;
    }
    if (id === 'assist') {
      presetRow = stepper('辅助预设', null, [{ v: 'easy', label: '新手' }, { v: 'sport', label: '运动' }, { v: 'pro', label: '专业' }, { v: 'custom', label: '自定义' }], presetOf,
        v => { if (PRESET[v]) { Object.assign(s.assists, PRESET[v]); app.applyAssists(); for (const r of body.children) r._refresh?.(); } else presetRow._refresh(); }, 'preset');
      rows = [presetRow, assist('abs', '防抱死 ABS', '重刹时保持转向'), assist('tc', '牵引力控制', '抑制起步与出弯空转'), assist('stability', '车身稳定控制', '自动修正甩尾'), assist('steering', '转向辅助', '弯里抓地更足，车头更容易转进去；漂移时方向键管角度，油门管维持，松手自己回正'), assist('autoGears', '自动换挡', '关闭后用 Q / E 换挡'),
        sliderRow('转向灵敏度', '键盘与手柄共用；数值越大，打方向越快、角度越大', { min: .7, max: 1.3, step: .05, fmt: pct, id: 'steer', get: () => s.steer, set: v => { s.steer = v; app.applyAssists(); } }),
        stepper('车辆损伤', '撞击影响转向、悬挂与动力', ON_OFF, () => s.assists.damage !== false, v => { s.assists.damage = v; app.applyAssists(); }, 'as-damage')];
    } else if (id === 'credits') {
      const a = (t, url) => h('a', { href: url, target: '_blank', rel: 'noopener', style: 'color:inherit;text-decoration:underline;pointer-events:auto' }, t);
      const line = (l, ...r) => h('div', { style: 'display:grid;grid-template-columns:calc(190*var(--u)) 1fr;gap:calc(14*var(--u));padding:calc(7*var(--u)) calc(4*var(--u));font-size:calc(14*var(--u));line-height:1.45;border-bottom:1px solid rgba(255,255,255,.09)' }, h('span', { style: 'opacity:.65' }, l), h('span', null, ...r));
      body.replaceChildren(...CREDITS.map(([use, title, who, lic, url]) => line(use, a(title, url), ' — ' + who + '，', a(lic, LICENCES[lic]))),
        line('网络电台', a('Radio Paradise', 'https://radioparadise.com/listen/stream-links'), ' 公开的播放地址；电台目录 ', a('Radio Browser', 'https://www.radio-browser.info'), '，公有领域'),
        ...[...MAP_CREDITS, ...TEX_CREDITS].map(c => line(c.use, a(c.text, c.url), '，', a(c.lic, c.licUrl))));
      note.textContent = '录音取自 Wikimedia Commons，路书语音取自 Freesound，均经过剪辑、滤波、变速与响度处理；CC BY-SA 录音的改编片段仍按原许可发布。车名与车标归各自所有者，本作是免费的爱好者项目，与任何车厂或赛事方无关。';
      body.append(note); return;
    } else if (id === 'music') {
      body.replaceChildren(...musicPage({ stepper, slider: vol('music', '音乐音量', '领航员说话时自动压低'), btn, app, note }), note); return;
    } else if (id === 'audio') {
      rows = [vol('master', '总音量'), vol('engine', '引擎'), vol('sfx', '轮胎与撞击'), vol('ambient', '环境与天气'), vol('music', '音乐'),
        stepper('领航员语音', app.speech.recorded ? '真人英文录音朗读路书' : app.speech.available ? '真人录音尚未装入，暂用系统语音' : '仅显示字幕', ON_OFF, () => s.voice, v => { s.voice = v; app.persist(); if (!v) app.speech.stop(); }, 'voice'),
        vol('voice', '领航语音量'),
        stepper('路书字幕', '领航员喊路时显示整句', [{ v: 'zh', label: '中文' }, { v: 'en', label: '英文' }, { v: 'off', label: '关闭' }], () => s.subs, v => { s.subs = v; app.persist(); }, 'subs')];
    } else {
      rows = [
        stepper('驾驶视角', '行驶中按 C 键或手柄 Y 键随时切换', [{ v: 'cockpit', label: '座舱' }, { v: 'bonnet', label: '引擎盖' }, { v: 'bumper', label: '车头' }, { v: 'chase', label: '车后' }, { v: 'chaseFar', label: '车后远' }], () => s.view, v => { s.view = v; app.applyView(); app.persist(); }, 'view'),
        stepper('速度单位', null, [{ v: 'kmh', label: 'km/h' }, { v: 'mph', label: 'mph' }], () => s.units, v => { s.units = v; app.persist(); }, 'units'),
        stepper('路书提前量', '领航员报弯的早晚', [{ v: 'early', label: '早' }, { v: 'normal', label: '标准' }, { v: 'late', label: '晚' }], () => s.lead, v => { s.lead = v; app.applyLead(); }, 'lead'),
        stepper('漫游时领航', null, ON_OFF, () => s.freeNotes, v => { s.freeNotes = v; app.persist(); }, 'freeNotes'),
        stepper('一昼夜时长', '动态昼夜开启时生效', DAY_LENGTHS, () => s.timeScale, v => { s.timeScale = v; app.applyConditions('daylen'); }, 'daylen'),
        ...(s.mode === 'plain' ? [] : [stepper('漫画特效', '速度线、拟声字、眼部特写与冲击帧；「轻」没有闪帧', [{ v: 'off', label: '关闭' }, { v: 'light', label: '轻' }, { v: 'std', label: '标准' }, { v: 'max', label: '爆裂' }], () => s.comic, v => { s.comic = v; app.persist(); }, 'comic'),
        stepper('波普空间', '短赛段出现一次，约占全程三分之一；全程赛出现 2–4 次，合计三分之一到一半。穿过入口后整个世界变成美漫并抽帧，界面和操控不抽帧', [{ v: 'off', label: '关闭' }, { v: 'random', label: '开启' }], () => s.popZone === 'off' ? 'off' : 'random', v => { s.popZone = v; app.persist(); }, 'popZone'),
        stepper('隧道灯光秀', '长隧道里的天鹅湖夜空、紫光涂鸦、九曲落日和超光速；收音机开着时跟着鼓点闪', [{ v: 'on', label: '开启' }, { v: 'off', label: '关闭' }], () => s.tunnelShow === 'off' ? 'off' : 'on', v => { s.tunnelShow = v; app.persist(); }, 'tunnelShow')]),
        stepper('界面风格', '「波普」让仪表、地图和菜单一直用漫画画法；「默认」只在波普空间里切换', [{ v: 'default', label: '默认' }, { v: 'pop', label: '波普' }], () => s.uiStyle, v => { s.uiStyle = v; app.persist(); app.hud?.skin(); }, 'uiStyle'),
        stepper('仪表抖动', '转速、换挡、颠簸和撞击会让仪表跟着抖', [{ v: 'off', label: '关闭' }, { v: 'light', label: '轻' }, { v: 'std', label: '标准' }], () => s.hudShake, v => { s.hudShake = v; app.persist(); }, 'hudShake'),
        stepper('小地图', null, [{ v: 'near', label: '近距' }, { v: 'far', label: '远距' }, { v: 'off', label: '关闭' }], () => s.minimap, v => { s.minimap = v; app.persist(); }, 'minimap'),
        h('div', { class: 'opt f', 'data-id': 'clear', _act: e => app.confirmClear(e) }, h('label', null, '清除成绩与幽灵车'), h('div', { class: 'val' }, h('span', { class: 'bad' }, '清除…')))];
    }
    body.replaceChildren(...rows);
  }
  show(tab);
  const el = h('div', { class: 'scr scrim-full' },
    head(app.fromPause ? '暂停' : '主菜单', '设置'),
    rise(h('div', { class: 'panel long' }, tabs, body), 60),
    h('div', { class: 'foot' }, btn('返回', () => app.back(), { id: 'back' }), h('span')));
  return {
    el, hint: 'settings', preferred: tabs.querySelector(`[data-id="tab-${tab}"]`),
    tab(d) { const i = (TABS.findIndex(t => t[0] === tab) + d + TABS.length) % TABS.length; show(TABS[i][0]); app.nav.focus(tabs.children[i]); }
  };
}

// ---------------------------------------------------------------------------------------------
const K = (...keys) => keys.map(k => h('kbd', null, k));
const P = (...keys) => keys.map(k => h('kbd', { class: 'pad' }, k));

export function help(app) {
  const table = rows => h('table', null, rows.map(([a, b]) => h('tr', null, h('td', null, a), h('td', null, b))));
  const el = h('div', { class: 'scr scrim-full' },
    head(app.fromPause ? '暂停' : '主菜单', '操作说明'),
    rise(h('div', { class: 'help' },
      h('div', null, h('h3', null, '键盘'), table([
        [K('W', '↑'), '油门'], [K('S', '↓'), '刹车 / 倒车'], [K('A', 'D', '←', '→'), '转向'], [K('空格'), '手刹（配合方向甩尾，之后给油漂移）'],
        [K('F', '右 Shift'), '氮气加速（开过氮气盒补半瓶；经典模式随时间自动回复）'], [K('Q', 'E'), '降挡 / 升挡（手动挡）'], [K('R'), '复位车辆（比赛中罚时 10 秒）'], [K('C'), '切换视角'], [K('V'), '回头看'],
        [K('L'), '车灯'], [K('H'), '喇叭'], [K('M'), '小地图缩放 / 关闭'], [K('N'), '领航语音开关'], [K('T'), '收音机换台 / 关闭'], [K('[', ']'), '上一首 / 下一首'], [K('P'), '拍照模式'], [K('Esc'), '暂停 / 返回']])),
      h('div', null, h('h3', null, '手柄'), table([
        [P('RT'), '油门'], [P('LT'), '刹车 / 倒车'], [P('左摇杆'), '转向'], [P('A'), '手刹'], [P('X'), '氮气加速'],
        [P('LB', 'RB'), '降挡 / 升挡'], [P('Y'), '切换视角'], [P('B'), '复位车辆'], [P('十字键 ↑'), '车灯'], [P('十字键 ↓'), '收音机换台'], [P('十字键 ← →'), '上一首 / 下一首'], [P('Start'), '暂停'], [P('十字键', 'A', 'B'), '菜单：选择 / 确认 / 返回'], [P('LB', 'RB'), '菜单：切换标签页']]),
        h('p', null, '起步技巧：倒计时时按住 空格 + 油门 蓄转速，绿灯亮起的瞬间松开手刹。提前松开判抢跑，罚时 10 秒。'),
        h('p', null, '路书读法：数字表示弯的缓急——一最急、五最缓；比一更急的叫“直角”（Square），回头弯叫“发卡”（Hairpin）。“紧接”表示两弯之间没有直线，“收紧 / 放开”表示弯中半径变化，其后的数字是到下一弯的距离（米）。'))), 60),
    h('div', { class: 'foot' }, btn('返回', () => app.back(), { id: 'back', primary: true }), h('span')));
  return { el, hint: 'back', preferred: el.querySelector('[data-id="back"]') };
}

// ---------------------------------------------------------------------------------------------
export function pause(app) {
  const race = app.race, isRace = app.flow === 'race' && race;
  const item = (label, act, id) => h('div', { class: 'mi compact f', 'data-id': id, _act: act }, h('b', null, label));
  const menu = h('div', { class: 'pmenu' },
    item('继续', () => app.resume(), 'resume'),
    isRace ? item('重新开始', () => app.restart(), 'restart') : item('传送到…', () => app.open('teleport'), 'teleport'),
    isRace ? null : item('时间与天气', () => app.open('cond'), 'cond'),
    item('拍照模式', () => app.openPhoto(), 'photo'),
    item('设置', () => app.open('settings'), 'settings'),
    item('操作说明', () => app.open('help'), 'help'),
    item(isRace ? '放弃比赛 · 返回主菜单' : '返回主菜单', () => app.quit(), 'menu'));
  [...menu.children].forEach((c, i) => rise(c, 30 + i * 35));
  const [pc, pg] = canvas(472, 120, app);
  const car = app.ctx.car;
  let sum;
  if (isRace) {
    const st = app.stage;
    const m = app.map.profile(pg, st, app.mapInfo, 4, 4, 464, 112, 1);
    const x = m.X(race.prog), y = m.Y(race.prog);
    pg.fillStyle = '#fff'; pg.beginPath(); pg.arc(x, y, 5, 0, 7); pg.fill();
    const done = race.splits.filter(p => p.time != null);
    sum = h('div', { class: 'psum' },
      h('div', { class: 'kicker' }, st.name + ' · ' + app.ctx.CARS[app.carId].name),
      h('div', { class: 't n' }, fmtTime(race.time)),
      h('div', { class: 'bl', style: 'color:var(--mute)' }, `已完成 ${Math.round(race.fraction * 100)}% · 罚时 ${race.penalty} 秒 · 最佳 ${race.best ? fmtTime(race.best.total) : '暂无'}`),
      pc,
      done.length ? h('table', { class: 'tbl' }, done.slice(-4).map(p => h('tr', null, h('td', null, p.name), h('td', { class: 'n' }, fmtTime(p.time)), h('td', { class: 'n ' + (p.delta <= 0 ? 'good' : 'bad') }, p.delta == null ? '—' : fmtDelta(p.delta))))) : null);
  } else {
    const st = { id: 'all', from: 0, to: app.ctx.world.track.length - 1 };
    const m = app.map.profile(pg, st, app.mapInfo, 4, 4, 464, 112, 1);
    const x = m.X(car.s), y = m.Y(car.s);
    pg.fillStyle = '#fff'; pg.beginPath(); pg.arc(x, y, 5, 0, 7); pg.fill();
    sum = h('div', { class: 'psum' },
      h('div', { class: 'kicker' }, '自由漫游 · ' + app.ctx.CARS[app.carId].name),
      h('div', { class: 't' }, placeAt(car.s)),
      h('div', { class: 'bl', style: 'color:var(--mute)' }, `G217 第 ${(car.s / 1000).toFixed(1)} 公里 · 海拔 ${Math.round(car.pos.y + 2500)} m`),
      pc);
  }
  const el = h('div', { class: 'scr scrim-dim' }, head(app.pausedFrom === 'countdown' ? '倒计时' : isRace ? '比赛中' : '自由漫游', '已暂停'), menu, rise(sum, 80));
  return { el, hint: 'pause', preferred: menu.querySelector(`[data-id="${app.lastPause || 'resume'}"]`) };
}

export function confirm(app, { title: t, text, yes, onYes }) {
  const el = h('div', { class: 'scr scrim-full' },
    h('div', { class: 'panel', style: 'top:36%;text-align:center' },
      h('div', { class: 'h1' }, t), h('p', { style: 'margin:calc(12*var(--u)) 0 calc(26*var(--u));color:var(--mute)' }, text),
      h('div', { class: 'row', style: 'justify-content:center' }, btn('取消', () => app.back(), { id: 'back' }), btn(yes, onYes, { primary: true, id: 'yes' }))));
  return { el, hint: 'back', preferred: el.querySelector('[data-id="back"]') };
}

// ---------------------------------------------------------------------------------------------
export const TELEPORTS = MAP.teleports;

export function teleport(app) {
  const [mc, mg] = canvas(700, 500, app);
  const k = app.scale(), st = { id: 'all', from: 60, to: app.ctx.world.track.length - 60 };
  const view = app.map.fit(st, Math.round(700 * k), Math.round(500 * k), 40 * k);
  const draw = s => {
    mg.setTransform(1, 0, 0, 1, 0, 0);
    app.map.draw(mg, view, st, { ...app.mapInfo, labels: [] }, k);
    const p = app.ctx.world.sample(s), [x, y] = app.map.px(view, p.x, p.z);
    mg.strokeStyle = '#fff'; mg.lineWidth = 3 * k; mg.beginPath(); mg.arc(x, y, 14 * k, 0, 7); mg.stroke();
    mg.fillStyle = C.accent; mg.beginPath(); mg.arc(x, y, 7 * k, 0, 7); mg.fill();
  };
  const nm = TELEPORTS.map(s => placeAt(s + 40)), title = i => nm[i] === nm[i + 1] ? nm[i] + ' · 上段' : i && nm[i] === nm[i - 1] ? nm[i] + ' · 下段' : nm[i];
  const list = h('div', { class: 'places' }, TELEPORTS.map((s, i) => h('div', { class: 'mi compact f', 'data-id': 's' + s, _focus: () => draw(s), _act: () => app.teleport(s) },
    h('b', null, title(i)), h('span', { class: 'n' }, `${(s / 1000).toFixed(1)} km · ${Math.round(app.ctx.world.sample(s).y + 2500)} m`))));
  const el = h('div', { class: 'scr scrim-full' },
    head('自由漫游', '传送到…'), list,
    rise(h('div', { class: 'mapbox', style: 'left:auto;right:calc(48*var(--u));top:calc(100*var(--u));width:calc(700*var(--u));height:calc(500*var(--u))' }, mc), 60),
    h('div', { class: 'foot' }, btn('返回', () => app.back(), { id: 'back' }), h('span')));
  let near = TELEPORTS[0];
  for (const s of TELEPORTS) if (Math.abs(s - app.ctx.car.s) < Math.abs(near - app.ctx.car.s)) near = s;
  draw(near);
  app.map.ready.then(() => { if (el.isConnected) draw(near); });
  return { el, hint: 'back', preferred: list.querySelector(`[data-id="s${near}"]`) };
}

// ---------------------------------------------------------------------------------------------
export function finish(app) {
  const r = app.result, st = r.stage, c = app.ctx.CARS[r.car];
  const sectors = r.splits.map((p, i) => p - (i ? r.splits[i - 1] : 0));
  const prevSectors = r.previous?.splits ? r.previous.splits.map((p, i) => p - (i ? r.previous.splits[i - 1] : 0)) : null;
  const rows = r.names.map((name, i) => {
    const d = r.previous?.splits?.[i] != null ? r.splits[i] - r.previous.splits[i] : null;
    const sd = prevSectors && prevSectors[i] != null ? sectors[i] - prevSectors[i] : null;
    const tr = h('tr', null, h('td', null, `${i + 1}  ${name}`), h('td', { class: 'n' }, fmtTime(r.splits[i])),
      h('td', { class: 'n ' + (sd == null ? '' : sd <= 0 ? 'good' : 'bad') }, fmtTime(sectors[i])),
      h('td', { class: 'n ' + (d == null ? '' : d <= 0 ? 'good' : 'bad') }, d == null ? '—' : fmtDelta(d)));
    tr.style.animationDelay = 250 + i * 60 + 'ms';
    return tr;
  });
  const pen = r.penalties.length ? r.penalties.reduce((m, p) => (m[p.kind] = (m[p.kind] || 0) + 1, m), {}) : null;
  const penText = pen ? Object.entries(pen).map(([k, n]) => `${({ jump: '抢跑', reset: '复位', cut: '抄近道', offroad: '冲出赛道' })[k]}×${n}`).join('  ') : '零罚时，干净利落';
  const delta = r.previous ? r.total - r.previous.total : null;
  const rec = loadRecord(st.id);
  const board = h('div', { class: 'board' },
    h('div', { class: 'sec' }, h('span', null, `本地排行 · ${st.name}`)),
    h('table', { class: 'tbl' }, h('tr', null, h('th', null, '名次'), h('th', null, '赛车'), h('th', null, '天气'), h('th', null, '成绩')),
      rec.list.map((e, i) => h('tr', { class: e.date === r.date ? 'good' : '' }, h('td', { class: 'n' }, '第 ' + (i + 1)), h('td', null, app.carShort(e.car)), h('td', null, `${WEATHER_NAMES[e.weather] || e.weather} ${fmtClock(e.hour)}`), h('td', { class: 'n' }, fmtTime(e.total))))));
  const el = h('div', { class: 'scr', style: 'background:linear-gradient(90deg,rgba(5,8,12,.9),rgba(5,8,12,.72) 58%,rgba(5,8,12,.22))' },
    h('div', { class: 'res' },
      h('div', { class: 'kicker rise' }, `完赛 · ${st.name} · ${c.name}`),
      rise(h('div', { class: 'time n' }, fmtTime(r.total)), 60),
      rise(h('div', { class: 'row', style: 'margin:calc(4*var(--u)) 0 calc(10*var(--u))' },
        r.isBest ? h('span', { class: 'badge' }, r.previous ? '新纪录！' : '首个纪录！') : h('span', { class: 'badge plain' }, '第 ' + (r.rank || '—') + ' 名'),
        delta != null ? h('span', { class: 'n ' + (delta <= 0 ? 'good' : 'bad'), style: 'font-weight:700;font-size:calc(20*var(--u))' }, fmtDelta(delta)) : null,
        h('span', { style: 'color:var(--mute)' }, `用时 ${fmtTime(r.time)}  +  罚时 ${r.penalty} 秒 （${penText}）  ·  均速 ${app.speedText(r.avg)}`)), 120),
      h('table', { class: 'tbl' }, h('tr', null, h('th', null, '分段'), h('th', null, '累计'), h('th', null, '本段'), h('th', null, r.previous ? '对比最佳' : '')), rows)),
    rise(board, 200),
    h('div', { class: 'resfoot' }, btn('再来一次', () => app.restart(), { primary: true, big: true, id: 'retry' }), btn('更换赛段', () => app.changeStage(), { id: 'stage' }), btn('拍照', () => app.openPhoto(), { id: 'photo' }), btn('返回主菜单', () => app.toMenu(), { id: 'menu' })));
  return { el, hint: 'finish', preferred: el.querySelector('[data-id="retry"]') };
}

// ---------------------------------------------------------------------------------------------
export function photo(app) {
  const p = app.cam.photo, env = app.ctx.env;
  const rows = [
    sliderRow('时间', null, { min: 0, max: 23.75, step: .25, fmt: fmtClock, id: 'ph-hour', get: () => env.hour, set: v => app.setHour(v) }),
    stepper('天气', null, WEATHER_ORDER.map(w => ({ v: w, label: WEATHER_NAMES[w] })), () => env.weather, v => app.setWeather(v), 'ph-weather'),
    sliderRow('视野', null, { min: 14, max: 100, step: 2, fmt: v => Math.round(v) + '°', id: 'ph-fov', get: () => p.fov, set: v => { p.fov = v; } }),
    sliderRow('倾斜', null, { min: -30, max: 30, step: 2, fmt: v => Math.round(v) + '°', id: 'ph-roll', get: () => p.roll, set: v => { p.roll = v; } })
  ];
  const el = h('div', { class: 'scr', style: 'pointer-events:none' },
    h('div', { class: 'photo', style: 'pointer-events:auto' },
      h('div', { class: 'kicker', style: 'margin-bottom:calc(8*var(--u))' }, '拍照模式'),
      rows,
      h('div', { class: 'row', style: 'margin-top:calc(8*var(--u));justify-content:flex-end' },
        btn('保存照片', () => app.shoot(), { primary: true, id: 'shoot' }), btn('退出', () => app.closePhoto(), { id: 'exit' }))));
  let shownHour = env.hour, shownWeather = env.weather;
  return {
    el, hint: 'photo', preferred: el.querySelector('[data-id="ph-hour"]'),
    update() { // the world may be changed from outside (or by the sky itself)
      if (env.hour !== shownHour || env.weather !== shownWeather) { shownHour = env.hour; shownWeather = env.weather; rows[0]._refresh(); rows[1]._refresh(); }
    }
  };
}
