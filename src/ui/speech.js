// Co-driver voice through speechSynthesis (zh-CN). One utterance at a time, at most one waiting.
export class Speech {
  constructor() {
    this.voice = null;
    this.synth = null;
    this.current = null;
    this.pending = null;
    this.left = 0; // watchdog: seconds until we give up waiting for onend
    this.volume = 1;
    try {
      const s = window.speechSynthesis;
      if (s && window.SpeechSynthesisUtterance) {
        this.synth = s;
        const pick = () => {
          const v = s.getVoices().filter(x => /^(zh|cmn)/i.test(x.lang));
          this.voice = v.find(x => /zh[-_]CN/i.test(x.lang) && x.localService) || v.find(x => /zh[-_]CN/i.test(x.lang)) || v[0] || null;
        };
        pick();
        s.addEventListener?.('voiceschanged', pick);
      }
    } catch { /* no speech on this machine */ }
  }
  get available() { return !!(this.synth && this.voice); }
  get speaking() { return !!this.current; }

  say(text, { rate = 1.15, urgent = false } = {}) {
    if (!this.available || this.volume <= 0) return false;
    if (this.current) {
      if (!urgent) { this.pending = { text, rate }; return true; }
      this.stop();
    }
    return this._start(text, rate);
  }
  _start(text, rate) {
    try {
      const u = new window.SpeechSynthesisUtterance(text);
      u.voice = this.voice;
      u.lang = this.voice.lang || 'zh-CN';
      u.rate = rate;
      u.pitch = 1.02;
      u.volume = Math.min(1, this.volume);
      const done = () => { if (this.current === u) this._next(); };
      u.onend = done;
      u.onerror = done;
      this.current = u;
      this.left = 2 + text.length / (3.2 * rate);
      this.synth.speak(u);
      return true;
    } catch { this.current = null; return false; }
  }
  _next() {
    this.current = null;
    const p = this.pending;
    this.pending = null;
    if (p) this._start(p.text, p.rate);
  }
  update(dt) {
    if (this.current && (this.left -= dt) <= 0) this._next();
  }
  stop() {
    this.current = null;
    this.pending = null;
    try { this.synth?.cancel(); } catch { /* ignore */ }
  }
  pause() { try { this.synth?.pause(); } catch { /* ignore */ } }
  resume() { try { this.synth?.resume(); } catch { /* ignore */ } }
}
