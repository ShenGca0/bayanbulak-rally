// The radio's face: the "music" page of the settings, and the card that slides in when a song or a channel changes.
import { h } from './screens.js';

const small = (t, act, title, cls = '') => h('u', { class: 'rb f ' + cls, title, _act: act }, t);

/** page of the settings screen. ui: {stepper, slider, btn, app, note} */
export function musicPage({ stepper, slider, btn, app, note }) {
  const R = app.ctx.mods.audio.radio, s = R.s, list = h('div', { class: 'rlist' }), bar = h('div', { class: 'row rbar' }); let view = app.radioView || (R.live ? 'net' : 'tape'), found = null, busy = false, off = null;
  const chan = stepper('频道', '行驶中按 T 换台、[ 和 ] 换歌；手柄用十字键 ↓ 和 ← →', R.channels().map(c => ({ v: c.id, label: c.id === 'off' ? '关闭' : c.id === 'tape' ? '我的歌单' : c.name === 'Radio Paradise' ? 'RP · ' + c.genre : c.name.slice(0, 16) })), () => s.ch, v => { R.tune(v); fill(); }, 'radio-ch');
  const mode = stepper('播放顺序', null, [{ v: 'order', label: '按歌单' }, { v: 'shuffle', label: '随机' }, { v: 'one', label: '单曲循环' }], () => s.mode, v => { s.mode = v; R.changed(true); }, 'radio-mode');
  const say = (t, warn) => { note.textContent = t; note.className = 'note' + (warn ? ' warn' : ''); };
  const pick = (dir) => { const i = h('input', { type: 'file', multiple: '', accept: 'audio/*,.mp3,.m4a,.flac,.ogg,.opus,.wav,.aac' }); if (dir) i.webkitdirectory = true; i.onchange = async () => { say('正在导入…'); const r = await R.add([...i.files]); view = 'tape'; fill(); say(r.n ? `已导入 ${r.n} 首${r.kept ? '，下次打开仍在。歌曲只存在这台电脑的浏览器里，不会上传。' : '。浏览器不允许保存，关闭页面后需要重新导入。'}` : '没有找到新的音频文件。', !r.n || !r.kept); }; i.click(); };
  const box = h('input', { class: 'rin', type: 'text', placeholder: '电台名或风格，如 synthwave、jazz、CNR', spellcheck: 'false', maxlength: '60' });
  const go = async () => { const q = box.value.trim(); if (!q || busy) return; busy = true; box.blur(); say('正在公共电台目录里查找…'); try { found = await R.search(q); say(found.length ? `找到 ${found.length} 个。点电台试听，点「收藏」加入频道。电台内容由各台提供。` : '没有找到能在网页里播放的电台，换个词试试。', !found.length); } catch { found = null; say('连不上公共电台目录，请检查网络后再试。', true); } busy = false; fill(); };
  box.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } else if (e.key === 'Escape') box.blur(); });
  const inp = h('div', { class: 'rinw f', 'data-id': 'radio-q', _act: () => box.focus() }, box);
  const row = (on, title, sub, act, ...tools) => { const r = h('div', { class: 'opt rrow f' + (on ? ' on' : ''), _act: act, _focus: via => { if (via === 'key') r.scrollIntoView({ block: 'nearest' }); } }, h('label', null, title, sub ? h('small', null, sub) : null), h('div', { class: 'val' }, ...tools)); return r; };
  function fill() {
    app.radioView = view; const keep = list.scrollTop, focus = app.nav.cur?.dataset?.rk;
    chan._values?.(R.channels()); chan._refresh();
    bar.replaceChildren(btn('我的歌单', () => { view = 'tape'; fill(); }, { primary: view === 'tape', id: 'radio-tape' }), btn('网络电台', () => { view = 'net'; fill(); }, { primary: view === 'net', id: 'radio-net' }),
      ...(view === 'tape' ? [btn('导入歌曲', () => pick(false), { id: 'radio-add' }), btn('导入文件夹', () => pick(true), { id: 'radio-dir' }), s.hidden.length ? btn('恢复默认', () => { R.restore(); fill(); }, { id: 'radio-reset' }) : null].filter(Boolean) : [inp, btn('查找', go, { id: 'radio-go' })]), ...(R.live && R.now.state === 'error' ? [btn('换下一台', () => { R.cycle(1); fill(); say('正在连接下一台…'); }, { primary: true, id: 'radio-next' })] : []));
    const L = [];
    if (view === 'tape') {
      const l = R.list(); if (!l.length) L.push(h('div', { class: 'rnone' }, '歌单还是空的。点「导入歌曲」，或把音频文件拖进窗口。'));
      l.forEach((t, i) => { const cur = R.s.ch === 'tape' && R.s.track === t.id; L.push(row(cur, `${i + 1}. ${t.title}`, t.artist || '未知歌手', () => { R.play(t.id); fill(); }, small('▲', () => { R.move(t.id, -1); fill(); }, '上移'), small('▼', () => { R.move(t.id, 1); fill(); }, '下移'), small('移除', () => { R.remove(t.id); fill(); }, '移出歌单', 'w'))); });
    } else {
      if (found) { for (const c of found) { const own = s.stations.some(x => x.url === c.url); L.push(row(own && s.ch === s.stations.find(x => x.url === c.url).id, c.name, c.genre, () => { if (!s.stations.some(x => x.url === c.url)) R.addStation(c); R.tune(s.stations.find(x => x.url === c.url).id); fill(); }, own ? h('span', null, '已收藏') : small('收藏', () => { R.addStation(c); fill(); }, '加入频道', 'w'))); } L.push(h('div', { class: 'rnone' }, '目录来自 Radio Browser（公有领域数据）')); }
      const mine = new Set(s.stations.map(x => x.id)); const rest = R.channels().filter(c => c.id !== 'off' && c.id !== 'tape'); const rows = rest.map(c => row(s.ch === c.id, c.name, s.ch === c.id && R.now.song ? c.genre + ' · 正在播：' + R.now.title + (R.now.artist && R.now.artist !== c.name ? ' — ' + R.now.artist : '') : c.genre, () => { R.tune(c.id); fill(); }, mine.has(c.id) ? small('移除', () => { R.dropStation(c.id); fill(); }, '移出频道', 'w') : h('span', null, '预置'))); L.unshift(...(found ? [] : rows)); if (found) L.push(btn('回到我的频道', () => { found = null; fill(); }, { id: 'radio-mine' }));
    }
    L.forEach((e, i) => { e.dataset.rk = 'r' + i; }); list.replaceChildren(...L); list.scrollTop = keep;
    if (focus && !document.contains(app.nav.cur)) app.nav.focus(list.querySelector(`[data-rk="${focus}"]`) || list.firstChild, 'init');
  }
  fill(); say(R.now.state === 'error' ? '这个电台现在连不上，换一个试试。' : '导入的歌曲只存在这台电脑的浏览器里，不会上传。');
  const off_ = R.on(() => { if (!list.isConnected && off) { off_(); return; } off = true; if (list.isConnected) { for (const c of list.children) c.classList?.contains('on') && 0; const st = R.now.state, ti = R.now.title; if (st === 'error') say('这个电台现在连不上，点「换下一台」试试别的。', true); else if (st === 'play' && lastState !== 'play' && R.live) say('正在收听：' + R.now.channel + (R.now.genre ? ' · ' + R.now.genre : '')); if (st !== lastState || ti !== lastTitle) { lastState = st; lastTitle = ti; fill(); } else if (lastTrack !== R.s.track || lastCh !== R.s.ch) { lastTrack = R.s.track; lastCh = R.s.ch; fill(); } } });
  let lastTrack = R.s.track, lastCh = R.s.ch, lastState = R.now.state, lastTitle = R.now.title;
  return [chan, mode, slider, bar, list];
}

/** the card on the left edge while driving */
export class NowPlaying {
  constructor(root, radio) {
    this.R = radio; this.t = 0; this.key = ''; this.bars = Array.from({ length: 8 }, () => h('i')); this.el = h('div', { class: 'np' }, h('div', { class: 'npb' }, this.bars), h('div', { class: 'npt' }, this.a = h('small'), this.b = h('b'), this.c = h('em'))); root.append(this.el);
    radio.on(() => this.check()); this.key = this.sig(); radio.told = (n, kept) => this.say(n ? 'IMPORTED' : 'NOT IMPORTED', n ? `已导入 ${n} 首歌` : '没有找到新的音频文件', n ? kept ? '在「设置 → 音乐」里排序' : '浏览器不允许保存，关闭后需重新导入' : '支持 mp3、m4a、flac、ogg、wav');
  }
  /** a line of its own, shown on every screen */
  say(a, b, c) { this.own = [a, b, c]; this.t = 5; }
  sig() { const n = this.R.now; return n.on ? [n.channel, n.genre, n.title, n.artist].join('|') : 'off'; }
  check() { const k = this.sig(); if (k !== this.key) { this.key = k; if (!this.own) this.t = 5.5; } const n = this.R.now; if (n.state === 'error' && this.err !== k) { this.err = k; this.t = 5.5; } else if (n.state === 'play') this.err = ''; }
  update(dt, show) {
    this.t = Math.max(0, this.t - dt); if (this.t <= 0 && !this.shown) this.own = null; const on = (show || !!this.own) && this.t > 0; if (on !== this.shown) { this.shown = on; this.el.classList.toggle('in', on); } if (!on) return;
    const n = this.R.now, w = this.own, a = w ? w[0] : !n.on ? 'RADIO' : n.live ? n.state === 'error' ? 'NO SIGNAL' : n.state === 'play' ? 'ON AIR' : 'TUNING…' : 'NOW PLAYING', b = w ? w[1] : n.on ? n.title || n.channel : 'OFF', c = w ? w[2] : n.live && n.state === 'error' ? '连不上 · 按 T 换下一台' : n.on ? n.artist : ''; if (this.a.textContent !== a) this.a.textContent = a; if (this.b.textContent !== b) this.b.textContent = b; if (this.c.textContent !== c) this.c.textContent = c;
    this.bars.forEach((e, i) => { e.style.transform = `scaleY(${(.08 + .92 * this.R.levels[i]).toFixed(3)})`; });
  }
}
export const RADIO_CSS = `
.rbar{margin:8u 0 8u;flex-wrap:nowrap}.rbar .btn{min-width:0;padding:7u 15u;font-size:13u}
.rlist{max-height:262u;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.35) transparent;padding-right:4u}
.rrow .val{min-width:0}.rrow .val span{min-width:0;color:var(--mute);font-size:12u;font-weight:600}.rrow.on{border-left-color:var(--accent)}.rrow.on label{color:var(--accent)}
.rrow label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rb{text-decoration:none;cursor:pointer;min-width:26u;height:24u;padding:0 5u;display:inline-flex;align-items:center;justify-content:center;font-size:11u;font-weight:800;background:rgba(255,255,255,.1)}.rb.w{padding:0 10u}.rb.foc,.rb:hover{background:var(--accent);color:#0a0d12}
.rinw{flex:1;height:34u;background:rgba(14,19,27,.88);border-bottom:2u solid rgba(255,255,255,.25)}.rinw.foc{border-bottom-color:var(--accent)}
.rin{width:100%;height:100%;box-sizing:border-box;background:none;border:0;outline:0;color:var(--paper);font:600 13.5u inherit;font-family:inherit;padding:0 12u;user-select:text}
.rin::placeholder{color:rgba(255,255,255,.42)}
.rnone{font-size:12.5u;color:var(--mute);padding:12u}
.np{position:absolute;left:22u;bottom:232u;display:flex;align-items:center;gap:12u;padding:8u 18u 8u 12u;background:rgba(9,12,17,.74);transform:translateX(-120%) skewX(-10deg);opacity:0;transition:transform .45s cubic-bezier(.2,.9,.25,1),opacity .3s;max-width:330u;border-left:4u solid var(--accent)}
.np.in{transform:skewX(-10deg);opacity:1}.np>*{transform:skewX(10deg)}
.npb{display:flex;align-items:flex-end;gap:2.5u;height:34u}.npb i{width:4u;height:100%;background:var(--accent);transform-origin:50% 100%}
.npt{min-width:0;line-height:1.22}.npt small{display:block;font-size:9.5u;font-weight:800;letter-spacing:.16em;color:var(--accent)}.npt b{display:block;font-size:15.5u;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.npt em{display:block;font-style:normal;font-size:11.5u;color:#c8ced6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bbr.popui .np,.hud.pop~.np{background:#fffaf0;border:3u solid #14101c;box-shadow:5u 5u 0 #ff2f8a}
#bbr.popui .npt b{color:#14101c;font-style:italic;font-weight:900}#bbr.popui .npt em{color:#4a4256}#bbr.popui .npt small{color:#e0126e}#bbr.popui .npb i{background:#12b5e6;outline:1.5u solid #14101c}
`;
