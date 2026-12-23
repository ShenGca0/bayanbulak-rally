// Keyboard, gamepad and scripted input -> raw driver demand. Edge keys are latched until consumed.
import { rawInput } from './aids.js';
const DRIVE = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hand' };
const EDGE = { KeyQ: 'shiftDown', KeyE: 'shiftUp', KeyR: 'reset', KeyC: 'camera', KeyL: 'lights' };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const dz = (v, d) => Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d);

export function createInput(ctx) {
  const raw = rawInput(), held = new Set(), edge = new Set(), padPrev = [];
  let script = null, padOn = false, orbit = null;
  const I = { raw, look: { yaw: 0, pitch: 0, back: false, t: 9 }, horn: false, pad: null };
  const driving = () => { const m = ctx.game.mode; return m === 'race' || m === 'free' || m === 'countdown' || m === 'finish'; };

  addEventListener('keydown', e => {
    if (!driving() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (DRIVE[e.code]) { held.add(e.code); padOn = false; e.preventDefault(); }
    else if (e.code === 'KeyF' || e.code === 'ShiftRight') held.add('nitro');
    else if (e.code === 'KeyV') held.add('back');
    else if (e.code === 'KeyH') held.add('horn');
    else if (e.code === 'ShiftLeft') held.add('clutch');
    else if (EDGE[e.code] && !e.repeat) edge.add(EDGE[e.code]);
  });
  addEventListener('keyup', e => {
    if (DRIVE[e.code]) {
      held.delete(e.code); // physical keys are stored, so W and ArrowUp release independently
    } else if (e.code === 'KeyV') held.delete('back');
    else if (e.code === 'KeyH') held.delete('horn');
    else if (e.code === 'KeyF' || e.code === 'ShiftRight') held.delete('nitro');
    else if (e.code === 'ShiftLeft') held.delete('clutch');
  });
  addEventListener('blur', () => held.clear());
  ctx.canvas.addEventListener('pointerdown', e => { if (driving() && !(e.pointerType === 'touch' && e.clientY > innerHeight * 0.55)) orbit = [e.clientX, e.clientY, I.look.yaw, I.look.pitch]; });
  addEventListener('pointerup', () => { orbit = null; });
  addEventListener('pointermove', e => {
    if (!orbit || !driving()) return;
    I.look.yaw = orbit[2] - (e.clientX - orbit[0]) * 0.006; I.look.pitch = clamp(orbit[3] + (e.clientY - orbit[1]) * 0.004, -0.5, 0.9); I.look.t = 0;
  });

  const touch = touchPad(edge);

  /** scripted demand for tests: set({throttle:1,steer:.2}) ... set(null) hands back control */
  I.set = o => { script = o ? { ...o } : null; };
  I.take = k => edge.delete(k);
  I.press = k => edge.add(k);

  I.poll = dt => {
    raw.shiftUp = raw.shiftDown = false;
    if (!driving()) held.clear();
    const kb = k => { if (held.has(k) || touch.on.has(k)) return 1; for (const c of held) if (DRIVE[c] === k) return 1; return 0; };
    raw.throttle = kb('up'); raw.brake = kb('down'); raw.steer = kb('left') - kb('right'); raw.handbrake = kb('hand'); raw.clutch = kb('clutch'); raw.nitro = kb('nitro'); raw.digital = true;
    touch.show(driving() && !script); if (touch.steer) { raw.steer = touch.steer; raw.digital = false; }
    I.look.back = !!kb('back'); I.horn = !!kb('horn');
    // --- gamepad ---
    I.pad = null;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected && p.axes.length >= 2) { I.pad = p; break; }
    let lookPad = false;
    if (I.pad) {
      const b = i => I.pad.buttons[i]?.value || 0, x = dz(I.pad.axes[0] || 0, 0.07), rt = b(7), lt = b(6);
      if (Math.abs(x) > 0.02 || rt > 0.05 || lt > 0.05 || b(0) > 0.5) padOn = true;
      if (padOn && driving()) {
        raw.digital = false; raw.throttle = Math.max(raw.throttle, rt); raw.brake = Math.max(raw.brake, lt); raw.handbrake = Math.max(raw.handbrake, b(0)); raw.nitro = Math.max(raw.nitro, b(2));
        raw.steer = raw.steer || -Math.sign(x) * Math.pow(Math.abs(x), 1.3);
        const rx = dz(I.pad.axes[2] || 0, 0.14), ry = dz(I.pad.axes[3] || 0, 0.14);
        if (rx || ry) { I.look.yaw = -rx * 2.4; I.look.pitch = ry * 0.6; I.look.t = 0; lookPad = true; }
        const hit = (i, k) => { const on = b(i) > 0.5; if (on && !padPrev[i]) edge.add(k); padPrev[i] = on; };
        hit(4, 'shiftDown'); hit(5, 'shiftUp'); hit(3, 'camera'); hit(1, 'reset'); hit(12, 'lights');
        if (b(11) > 0.5) I.look.back = true;
      } else for (const i of [1, 2, 3, 4, 5]) padPrev[i] = b(i) > 0.5;
    }
    if (!orbit && !lookPad) { I.look.t += dt; if (I.look.t > 0.6) { const k = Math.exp(-dt * 5); I.look.yaw *= k; I.look.pitch *= k; } }
    if (script) { Object.assign(raw, { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 0, nitro: 0, digital: false }, script); }
    raw.shiftUp = edge.delete('shiftUp') || !!script?.shiftUp; raw.shiftDown = edge.delete('shiftDown') || !!script?.shiftDown;
    if (script) script.shiftUp = script.shiftDown = false;
    if (!driving()) edge.clear();
    return raw;
  };

  let rumbleT = 0;
  I.rumble = (strong, weak, dt) => {
    rumbleT -= dt;
    if (!padOn || rumbleT > 0 || !I.pad?.vibrationActuator?.playEffect) return;
    if (strong < 0.02 && weak < 0.02) return;
    rumbleT = 0.09;
    I.pad.vibrationActuator.playEffect('dual-rumble', { duration: 120, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }).catch(() => {});
  };
  return I;
}

/** on-screen controls, created on the first touch (or at once on coarse-pointer devices) */
function touchPad(edge) {
  const t = { on: new Set(), steer: 0, el: null, vis: false };
  const build = () => {
    if (t.el) return;
    const el = t.el = document.createElement('div'); el.id = 'touch';
    el.innerHTML = `<style>#touch{position:fixed;inset:0;pointer-events:none;z-index:30;font:600 15px system-ui,sans-serif;color:#fff;display:none;touch-action:none;user-select:none;-webkit-user-select:none}
#touch>div{position:absolute;pointer-events:auto;touch-action:none;display:flex;align-items:center;justify-content:center;background:rgba(14,17,22,.42);border:1.5px solid rgba(255,255,255,.38);border-radius:14px}
#touch>div.d{background:rgba(255,176,32,.55)}#touch .st{left:3vw;bottom:4vh;width:34vw;max-width:300px;height:84px;border-radius:42px}#touch .kn{position:absolute;width:66px;height:66px;border-radius:50%;background:rgba(255,255,255,.72);left:calc(50% - 33px);top:8px}
#touch .th{right:3vw;bottom:4vh;width:86px;height:132px}#touch .br{right:calc(3vw + 100px);bottom:4vh;width:86px;height:100px}#touch .hb{right:calc(3vw + 200px);bottom:4vh;width:70px;height:70px}#touch .ni{right:calc(3vw + 10px);bottom:calc(4vh + 146px);width:70px;height:58px;color:#7fe9ff}#touch .rs{right:3vw;bottom:calc(4vh + 146px);width:62px;height:44px}#touch .cm{right:calc(3vw + 74px);bottom:calc(4vh + 146px);width:62px;height:44px}</style>
<div class="st"><i class="kn"></i></div><div class="th" data-k="up">油门</div><div class="br" data-k="down">刹车</div><div class="hb" data-k="hand">手刹</div><div class="ni" data-k="nitro">氮气</div><div class="rs" data-e="reset">复位</div><div class="cm" data-e="camera">视角</div>`;
    document.body.appendChild(el);
    for (const b of el.querySelectorAll('[data-k],[data-e]')) {
      const down = e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch {} b.classList.add('d'); if (b.dataset.k) t.on.add(b.dataset.k); else edge.add(b.dataset.e); };
      const up = () => { b.classList.remove('d'); if (b.dataset.k) t.on.delete(b.dataset.k); };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    }
    const st = el.querySelector('.st'), kn = el.querySelector('.kn'); let id = null;
    const mv = e => { const r = st.getBoundingClientRect(), x = clamp((e.clientX - r.left - r.width / 2) / (r.width / 2 - 30), -1, 1); t.steer = -Math.sign(x) * Math.pow(Math.abs(x), 1.4) || 0; kn.style.transform = `translateX(${x * (r.width / 2 - 38)}px)`; };
    st.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); id = e.pointerId; try { st.setPointerCapture(id); } catch {} mv(e); });
    st.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
    const end = e => { if (e.pointerId === id) { id = null; t.steer = 0; kn.style.transform = ''; } };
    st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
  };
  t.show = v => { if (!t.el || v === t.vis) return; t.vis = v; t.el.style.display = v ? 'block' : 'none'; if (!v) { t.on.clear(); t.steer = 0; } };
  if (matchMedia('(pointer: coarse)').matches) build();
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') build(); }, true);
  return t;
}
