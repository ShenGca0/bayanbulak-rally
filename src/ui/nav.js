// One focus system for keyboard, gamepad and mouse. Elements with class "f" are focusable:
//   el._act()        activate (Enter / A / click)
//   el._adj(dir)     left/right on a value row (returns nothing)
//   el._focus(via)   called when focus lands on it ('key' | 'mouse')
const DIRS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };

export class Nav {
  /** host: {modal():boolean, back(), tab(dir):boolean, start(), hudKey(code, ev):boolean, hudPad(button), photoKey(code, ev):boolean, inPhoto(), sound(type), gesture(), device(name)} */
  constructor(root, host) {
    this.root = root;
    this.host = host;
    this.screen = null;
    this.cur = null;
    this.held = new Set();
    this.device = 'kb';
    this.pad = { buttons: [], axes: [0, 0, 0, 0], prev: [], armed: [], dirT: 0, dir: null, connected: false, seen: false };
    this.drag = null;

    // capture phase on window so menu keys never reach the car controls
    addEventListener('keydown', e => this._key(e), true);
    addEventListener('keyup', e => { this.held.delete(e.code); }, true);
    addEventListener('blur', () => { this.held.clear(); this.drag = null; });
    root.addEventListener('pointermove', e => this._move(e));
    root.addEventListener('pointerdown', e => this._down(e));
    addEventListener('pointerup', () => { this.drag = null; });
    addEventListener('pointermove', e => { if (this.drag) this._slide(e); });
    root.addEventListener('click', e => this._click(e));
    addEventListener('pointerdown', () => host.gesture(), true);
  }

  attach(screenEl, preferred) {
    this.screen = screenEl;
    this.cur = null;
    this.drag = null;
    if (screenEl) this.focus(preferred && preferred.isConnected ? preferred : this.items()[0], 'init');
  }

  items() {
    if (!this.screen) return [];
    return [...this.screen.querySelectorAll('.f')].filter(el => el.offsetParent !== null || el.getClientRects().length);
  }

  focus(el, via = 'key') {
    if (via === 'key' && el?.closest?.('.pbody')) el.scrollIntoView({ block: 'nearest' });
    if (!el || el === this.cur) return;
    this.cur?.classList.remove('foc');
    this.cur = el;
    el.classList.add('foc');
    if (via !== 'init') this.host.sound('move');
    el._focus?.(via);
  }

  move(dx, dy) {
    const list = this.items();
    if (!list.length) return;
    if (!this.cur || !this.cur.isConnected) { this.focus(list[0]); return; }
    if (dx && this.cur._adj) { this.cur._adj(dx); this.host.sound('adjust'); return; }
    const r = this.cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bs = Infinity, wrap = null, ws = Infinity;
    for (const el of list) {
      if (el === this.cur) continue;
      const q = el.getBoundingClientRect(), ex = q.left + q.width / 2 - cx, ey = q.top + q.height / 2 - cy;
      const along = ex * dx + ey * dy;
      const off = dx ? Math.abs(ey) : Math.abs(ex);
      const gap = Math.max(0, off - (dx ? r.height + q.height : r.width + q.width) / 2);
      if (along > 3) {
        const score = along + gap * 4 + off * .25;
        if (score < bs) { bs = score; best = el; }
      } else {
        const score = along + gap * 4 + off * .05; // most negative = far end, for wrap-around
        if (score < ws) { ws = score; wrap = el; }
      }
    }
    const t = best || wrap;
    if (t) this.focus(t);
  }

  step(dir) { // Tab / shoulder cycling in reading order
    const list = this.items();
    if (!list.length) return;
    const i = list.indexOf(this.cur);
    this.focus(list[(i + dir + list.length) % list.length]);
  }

  activate() {
    const el = this.cur;
    if (el && el.isConnected && el._act) { this.host.sound('select'); el._act(); }
  }

  _key(e) {
    const code = e.code || '';
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target?.tagName === 'INPUT' && e.target.type === 'text') { if (code === 'ArrowDown' || code === 'ArrowUp' || code === 'Tab') e.target.blur(); else return; }
    this.host.gesture();
    this._setDevice('kb');
    this.held.add(code);
    if (this.host.inPhoto()) {
      if (this.host.photoKey(code, e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    }
    if (!this.host.modal()) {
      if (this.host.hudKey(code, e)) { e.preventDefault(); e.stopImmediatePropagation(); }
      return;
    }
    let used = true;
    if (DIRS[code]) this.move(DIRS[code][0], DIRS[code][1]);
    else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') { if (!e.repeat) this.activate(); }
    else if (code === 'Escape' || code === 'Backspace') { if (!e.repeat) this.host.back(); }
    else if (code === 'KeyQ' || code === 'PageUp') this.host.tab(-1);
    else if (code === 'KeyE' || code === 'PageDown') this.host.tab(1);
    else if (code === 'Tab') this.step(e.shiftKey ? -1 : 1);
    else if (code === 'KeyP' && !e.repeat) this.host.start('KeyP');
    else used = !/^F\d/.test(code); // swallow driving keys, leave browser function keys alone
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  }

  _setDevice(d) { if (d !== this.device) { this.device = d; this.host.device(d); } }

  _move(e) {
    if (!e.movementX && !e.movementY && e.pointerType === 'mouse' && e.isTrusted) return;
    const f = e.target.closest?.('.f');
    if (f && this.screen?.contains(f)) { this._setDevice('mouse'); this.focus(f, 'mouse'); }
  }

  _down(e) {
    const sl = e.target.closest?.('.slider');
    if (sl && sl._set) {
      const f = sl.closest('.f') || sl;
      this.focus(f, 'mouse');
      this.drag = sl;
      this._slide(e);
      e.preventDefault();
    }
  }

  _slide(e) {
    const t = this.drag.querySelector('.trk').getBoundingClientRect();
    this.drag._set(Math.min(1, Math.max(0, (e.clientX - t.left) / Math.max(1, t.width))));
  }

  _click(e) {
    if (e.target.closest?.('.slider')) return;
    const arrow = e.target.closest?.('s[data-dir]');
    const f = e.target.closest?.('.f');
    if (!f || !this.screen?.contains(f)) return;
    this._setDevice(e.pointerType === 'mouse' || e.isTrusted ? 'mouse' : this.device);
    this.focus(f, 'mouse');
    if (arrow && f._adj) { f._adj(+arrow.dataset.dir); this.host.sound('adjust'); return; }
    this.activate();
  }

  /** gamepad polling; called every frame */
  poll(dt) {
    const P = this.pad;
    let gp = null;
    try { const list = navigator.getGamepads?.() || []; for (const g of list) if (g && g.connected !== false) { gp = g; break; } } catch { /* blocked */ }
    if (!gp) { P.connected = false; P.seen = false; P.axes[0] = P.axes[1] = P.axes[2] = P.axes[3] = 0; P.buttons.length = 0; return; }
    P.connected = true;
    const b = gp.buttons, n = b.length;
    for (let i = 0; i < n; i++) P.buttons[i] = b[i].value !== undefined ? b[i].value : +b[i].pressed;
    for (let i = 0; i < 4; i++) { const v = gp.axes[i] || 0; P.axes[i] = Math.abs(v) < .14 ? 0 : v; }
    const down = i => (P.buttons[i] || 0) > .5;
    if (!P.seen) { // first sight of this pad: do not treat held buttons as presses
      P.seen = true;
      for (let i = 0; i < n; i++) { P.prev[i] = down(i); P.armed[i] = false; }
      return;
    }
    let any = false;
    const pressed = i => down(i) && !P.prev[i];
    // a release only counts if the press happened on a menu too (Start pauses on press, for instance)
    const released = i => !down(i) && P.prev[i] && P.armed[i];
    for (let i = 0; i < n; i++) if (pressed(i)) any = true;
    if (any) { this._setDevice('pad'); this.host.gesture(); }
    const photo = this.host.inPhoto(), modal = this.host.modal();
    if (photo || modal) {
      for (let i = 0; i < n; i++) if (pressed(i)) P.armed[i] = true;
      // directions with auto-repeat: d-pad always, left stick only outside photo mode
      let d = null;
      if (down(12)) d = 12; else if (down(13)) d = 13; else if (down(14)) d = 14; else if (down(15)) d = 15;
      else if (!photo) {
        const x = P.axes[0], y = P.axes[1];
        if (Math.abs(y) > .55 && Math.abs(y) >= Math.abs(x)) d = y < 0 ? 12 : 13;
        else if (Math.abs(x) > .55) d = x < 0 ? 14 : 15;
      }
      if (d !== null) {
        P.dirT -= dt;
        if (d !== P.dir || P.dirT <= 0) {
          P.dirT = d !== P.dir ? .36 : .11;
          P.dir = d;
          this._setDevice('pad');
          this.move(d === 14 ? -1 : d === 15 ? 1 : 0, d === 12 ? -1 : d === 13 ? 1 : 0);
        }
      } else P.dir = null;
      // confirm / back act on release so the car never sees the held button when we return to driving
      if (released(0)) this.activate();
      if (released(1)) this.host.back();
      if (!photo) {
        if (pressed(4)) this.host.tab(-1);
        if (pressed(5)) this.host.tab(1);
      }
      if (released(9)) this.host.start('pad');
      if (photo) { if (released(3)) this.host.hudPad(3); if (released(2)) this.host.hudPad(2); }
    } else {
      for (let i = 0; i < n; i++) P.armed[i] = false;
      for (const i of [9, 13, 14, 15]) if (pressed(i)) this.host.hudPad(i);
    }
    for (let i = 0; i < n; i++) { P.prev[i] = down(i); if (!P.prev[i]) P.armed[i] = false; }
  }
}
