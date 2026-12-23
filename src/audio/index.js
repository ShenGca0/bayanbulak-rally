// AUDIO module: recorded engines, wind and metal (rec.js) over WebAudio synthesis. Lifecycle only; the mix lives in system.js.
//  - no AudioContext exists before a user gesture (so no autoplay warnings)
//  - fades and suspends while the tab is hidden, resumes when it returns
//  - public: update(dt), resume(), setVolume(kind, 0..1)   kinds: master engine sfx ambient music ui
import { createSystem, camKind, DEFAULT_VOLUME } from './system.js';
import { Radio } from './radio.js';

const EVENTS = ['camera', 'ui', 'count', 'race', 'backfire', 'gear', 'impact', 'scrape', 'land', 'splash', 'prop', 'reset', 'lightning', 'note', 'popzone', 'nitro', 'nitrobox', 'nitroempty'];

export async function create(ctx) {
  let ac = null, sys = null, starting = null, camMode = null, hideTimer = 0, lastError = null;
  const volume = {}, queued = [];
  const activated = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
  const wake = () => { if (ac && ac.state !== 'running' && ac.state !== 'closed' && !document.hidden) ac.resume().catch(() => {}); };

  /** create/resume the context. Without a prior user gesture this does nothing (force is for offline-style tests). */
  function resume(force = false) {
    if (ac) { wake(); return starting; }
    if (!force && !activated()) return null;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ac = new AC({ latencyHint: 'interactive' });
    wake();
    starting = createSystem(ac, ctx).then(s => {
      sys = s;
      for (const k in volume) s.setVolume(k, volume[k]);
      if (camMode !== null) s.on('camera', { mode: camMode });
      s.fadeG.gain.value = 0; s.fade(1, .25);
      for (const [n, d] of queued) s.on(n, d);
      queued.length = 0;
      return s;
    }).catch(e => { lastError = e; console.warn('audio unavailable:', e?.message || e); return null; });
    return starting;
  }

  for (const name of EVENTS) ctx.bus.on(name, d => {
    if (name === 'camera') camMode = d?.mode;
    if (sys) { if (ac.state === 'running') sys.on(name, d); }
    else if (ac && (name === 'ui' || name === 'race') && queued.length < 4) queued.push([name, d]);  // the click that started us
  });

  const onGesture = () => { if (ac) wake(); else if (activated()) resume(true); };
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click']) addEventListener(type, onGesture, { capture: true, passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    clearTimeout(hideTimer);
    if (document.hidden) {
      sys?.fade(0, .05);
      hideTimer = setTimeout(() => { if (document.hidden && ac.state === 'running') ac.suspend().catch(() => {}); }, 260);
    } else {
      ac.resume().then(() => sys?.fade(1, .3)).catch(() => {});  // if refused, the next gesture resumes
      sys?.fade(1, .3);
    }
  });

  const radio = new Radio(ctx, () => ac);
  return {
    radio,
    update(dt) {
      if (sys) { if (ac.state === 'running') sys.frame(dt); }
      else if (!ac && navigator.userActivation?.hasBeenActive) resume();  // gamepad-only activation
    },
    resume,
    setVolume(kind, v) { volume[kind] = v; sys?.setVolume(kind, v); },
    getVolume: kind => volume[kind] ?? DEFAULT_VOLUME[kind],
    get state() { return ac ? ac.state : 'not-started'; },
    get context() { return ac; },
    get system() { return sys; },
    get error() { return lastError; },
    stats: () => (sys ? { state: ac.state, sampleRate: ac.sampleRate, baseLatency: ac.baseLatency, ...sys.stats() } : { state: ac ? ac.state : 'not-started' }),
    /** build the identical mix on an OfflineAudioContext with a synthetic ctx (used by work/audio tests) */
    createOffline: (offline, fakeCtx, opts) => createSystem(offline, fakeCtx, opts),
    camKind,
  };
}
