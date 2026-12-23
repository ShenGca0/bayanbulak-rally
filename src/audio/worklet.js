// AudioWorklet processors. This function is stringified into a Blob module, so it MUST stay self-contained:
// no imports, no outer-scope references (only AudioWorklet globals).
export function workletMain() {
  const TAU = Math.PI * 2;
  class Biquad {
    constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; }
    bp(f, q) { const w = TAU * Math.min(f, sampleRate * .45) / sampleRate, al = Math.sin(w) / (2 * q), a0 = 1 + al; this.b0 = al / a0; this.b1 = 0; this.b2 = -al / a0; this.a1 = -2 * Math.cos(w) / a0; this.a2 = (1 - al) / a0; return this; }
    run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
  }
  const sat = x => x < -3 ? -1 : x > 3 ? 1 : x * (27 + x * x) / (27 + 9 * x * x);
  const pole = f => 1 - Math.exp(-TAU * Math.min(f, sampleRate * .45) / sampleRate);
  const PARAMS = [['rpm', 1200, 0, 14000], ['throttle', 0, 0, 1], ['load', 0, 0, 1], ['boost', 0, 0, 1], ['speed', 0, 0, 160], ['gear', 1, -1, 9],
    ['limiter', 0, 0, 1], ['cut', 0, 0, 1], ['bang', 0, 0, 1e9], ['doppler', 1, .5, 2], ['damage', 0, 0, 1], ['run', 1, 0, 1]];

  class Engine extends AudioWorkletProcessor {
    static get parameterDescriptors() { return PARAMS.map(([name, defaultValue, minValue, maxValue]) => ({ name, defaultValue, minValue, maxValue, automationRate: 'k-rate' })); }
    constructor(options) {
      super();
      this.alive = true; this.seed = (options?.processorOptions?.seed ?? 0x2545f491) >>> 0;
      this.port.onmessage = e => { const d = e.data; if (d.profile) { if (this.started) this.pending = d.profile; else this.setProfile(d.profile); } if (d.stop) this.alive = false; };
      this.pending = null; this.swapG = 1;
      this.rpm = 0; this.thr = 0; this.load = 0; this.boost = 0; this.speed = 0; this.run = 0; this.spool = 0;
      this.thrHi = 0; this.bangSeen = 0; this.cutG = 1; this.limPh = 0; this.alsT = 0; this.alsS = 0;
      this.theta = 0; this.fireAng = 0; this.started = false;
      this.w1 = 0; this.w2 = 0; this.wj = 0; this.t1 = 0; this.t2 = 0;
      this.setProfile(options?.processorOptions?.profile);
    }
    rnd() { let x = this.seed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; this.seed = x >>> 0; return this.seed / 4294967296; }
    setProfile(p) {
      if (!p) return;
      this.p = p; const n = p.cyl;
      this.n = n; this.off = new Float64Array(n); this.base = new Float64Array(n); this.next = new Float64Array(n);
      for (let k = 0; k < n; k++) this.off[p.order[k] - 1] = k * 720 / n;
      this.d = new Float64Array(n); this.a = new Float64Array(n); this.kd = new Float64Array(n); this.ka = new Float64Array(n); this.norm = new Float64Array(n); this.lagDeg = new Float64Array(n);
      for (let c = 0; c < n; c++) { this.base[c] = Math.floor(this.theta / 720) * 720 + this.off[c]; while (this.base[c] < this.theta) this.base[c] += 720; this.next[c] = this.base[c]; }
      this.form = p.formants.map(f => new Biquad().bp(f[0], f[1]));
      this.pipeA = new Float32Array(4096); this.pipeB = new Float32Array(4096); this.pw = 0; this.lpA = 0; this.lpB = 0;
      this.pd = Math.min(4000, p.pipe[0] * .001 * sampleRate);
      this.dcxA = 0; this.dcyA = 0; this.dcxB = 0; this.dcyB = 0; this.toA1 = 0; this.toA2 = 0; this.toB1 = 0; this.toB2 = 0;
      this.xPrev = 0; this.turbLp = 0; this.turbLp2 = 0; this.turbHp = 0; this.tickEnv = 0; this.tickBq = new Biquad().bp(3600, 2.2);
      this.inBq = new Biquad(); this.inBq2 = new Biquad(); this.tnBq = new Biquad(); this.lfBq = new Biquad();
      // frozen turbulence: every cylinder replays its own band-limited burst on each firing, gated by the blow-down
      // pulse, so the grit is periodic (harmonic) instead of a stationary hiss. `grain` = how unlike the cylinders are.
      const band = (len, lpHz, hpHz) => { const t = new Float32Array(len), kl = pole(lpHz), kh = pole(hpHz); let a = 0, b = 0, c = 0; for (let i = 0; i < len; i++) { a += kl * (this.rnd() * 2 - 1 - a); b += kl * (a - b); c += kh * (b - c); t[i] = b - c; } let e = 0; for (let i = 0; i < len; i++) e += t[i] * t[i]; const g = 1 / Math.sqrt(e / len || 1); for (let i = 0; i < len; i++) t[i] *= g; return t; };
      const common = band(1024, p.grainHz, 320);
      this.grain = []; for (let c = 0; c < n; c++) { const own = band(1024, p.grainHz, 320), u = p.grain, m = Math.hypot(1 - u, u); this.grain.push(common.map((v, i) => ((1 - u) * v + u * own[i]) / m)); }
      this.gp = new Int32Array(n);
      this.inTab = band(2048, 6000, 90);
      this.bEnv = 0; this.bThump = 0; this.bPh = 0; this.bF = 90; this.pops = []; for (let i = 0; i < 12; i++) this.pops.push({ t: -1, amp: 0 });
      this.liftT = -1; this.liftS = 0; this.liftPh = 0; this.hp = 0;
      this.setRec(p.rec); this.recLp = 0; this.recLp2 = 0; this.recCyc = Math.floor(this.theta / 720);
    }
    // ---- recorded engine: whole combustion cycles of a real pull / overrun, warped onto our own crankshaft phase.
    // Two readers overlap by a couple of cycles, so the jump from one part of the recording to another is never heard.
    setRec(list) {
      this.rec = null; if (!list || !list.length) return;
      this.rec = { on: [], off: [] };
      for (const s of list) { const n = s.mk.length - 1, rpm = new Float32Array(n), at = new Float64Array(n + 1); let p = 0; for (let i = 0; i <= n; i++) { p += s.mk[i]; at[i] = p; } for (let i = 0; i < n; i++) rpm[i] = 120 * s.sr / (at[i + 1] - at[i]); for (let r = 0; r < 2; r++) for (let i = 1; i < n - 1; i++) rpm[i] = (rpm[i - 1] + 2 * rpm[i] + rpm[i + 1]) / 4; this.rec[s.kind === 'off' ? 'off' : 'on'].push({ x: s.pcm, at, rpm, n }); }
      const cover = a => { let lo = 1e9, hi = 0; for (const s of a) for (const r of s.rpm) { if (r < lo) lo = r; if (r > hi) hi = r; } return [lo, hi]; };
      this.recOn = cover(this.rec.on); this.recOff = this.rec.off.length ? cover(this.rec.off) : [1e9, 0];
      this.rv = { on: this.reader(), off: this.reader() }; this.recPh = 0;
    }
    reader() { return { a: null, b: null, x: 0 }; }
    /** a place in the recording whose own speed is closest to the wanted one, with enough cycles left to play */
    pick(set, rpm, avoid) {
      let best = null, bs = 1e9;
      for (let t = 0; t < 26; t++) { const s = set[(this.rnd() * set.length) | 0], i = (this.rnd() * Math.max(1, s.n - 7)) | 0, e = Math.abs(Math.log(s.rpm[Math.min(s.n - 1, i + 3)] / rpm)) * 12 + (avoid && avoid.s === s && Math.abs(avoid.i - i) < 5 ? .8 : 0) + this.rnd() * .25; if (e < bs) { bs = e; best = { s, i }; } }
      return { s: best.s, i: best.i, left: 7 + ((this.rnd() * 7) | 0), ph: 0 };
    }
    read(v, ph) {
      const s = v.s, i = Math.min(v.i, s.n - 1), p = s.at[i] + ph * (s.at[i + 1] - s.at[i]), k = p | 0, f = p - k, x = s.x, a = x[k - 1] || 0, b = x[k] || 0, c = x[k + 1] || 0, d = x[k + 2] || 0;
      return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    }
    /** one sample of a layer. wrap = the crankshaft just completed 720 degrees */
    layer(R, set, rpm, ph, wrap) {
      if (!R.a) R.a = this.pick(set, rpm, null);
      if (wrap) {
        R.a.i++; R.a.left--; if (R.b) R.b.i++;
        if (R.b && R.x >= 1) { R.a = R.b; R.b = null; R.x = 0; }
        const s = R.a.s, off = Math.abs(Math.log(s.rpm[Math.min(s.n - 1, R.a.i)] / rpm)), ends = R.a.i >= s.n - 4;
        if (!R.b && (ends || R.a.left <= 0 || off > .10)) { R.b = this.pick(set, rpm, R.a); R.x = 0; }
      }
      const a = this.read(R.a, ph); if (!R.b) return a;
      R.x = Math.min(1, R.x + this.recStep); const u = R.x * R.x * (3 - 2 * R.x); return a * Math.sqrt(1 - u) + this.read(R.b, ph) * Math.sqrt(u);
    }
    pop(delay, amp) { for (const q of this.pops) if (q.t < 0) { q.t = Math.max(1, delay * sampleRate | 0); q.amp = amp; return; } }
    fire(c, over, dTheta, amp) {
      const frac = dTheta > 0 ? Math.min(1, over / dTheta) : 0, v = amp * this.norm[c];
      this.gp[c] = 0;
      this.d[c] += v * Math.pow(this.kd[c], frac); this.a[c] += v * Math.pow(this.ka[c], frac);
    }
    process(inputs, outputs, P) {
      if (!this.alive) return false;
      // car swap: fade to silence, rebuild the voice, fade back in (never a click)
      if (this.pending && this.swapG <= 0) { this.setProfile(this.pending); this.pending = null; }
      const p = this.p; if (!p) return true;
      const swapStep = this.pending ? -1 / (.03 * sampleRate) : 1 / (.09 * sampleRate);
      const out = outputs[0], L = out[0], R = out[1] || out[0], I = outputs[1][0], W = outputs[2][0], N = L.length, sr = sampleRate, dt = N / sr;
      const kS = 1 - Math.exp(-dt / .012), kF = 1 - Math.exp(-dt / .014);
      const tRpm = P.rpm[0] * P.doppler[0], tThr = P.throttle[0], tLoad = P.load[0];
      if (!this.started) { this.rpm = tRpm; this.thr = tThr; this.load = tLoad; this.boost = P.boost[0]; this.speed = P.speed[0]; this.run = P.run[0]; this.thrHi = tThr; this.bangSeen = P.bang[0]; this.spool = P.boost[0]; this.started = true; }
      const rpm0 = this.rpm, run0 = this.run, load0 = this.load;
      this.rpm += (tRpm - this.rpm) * kF; this.thr += (tThr - this.thr) * kS; this.load += (tLoad - this.load) * kS;
      this.boost += (P.boost[0] - this.boost) * kF; this.speed += (P.speed[0] * P.doppler[0] - this.speed) * kF; this.run += (P.run[0] - this.run) * kF;
      const rpm = Math.max(300, this.rpm), thr = this.thr, load = this.load, boost = this.boost, speed = this.speed;
      const tu = p.turbo;
      // a turbo only spools with exhaust flow (rpm window); anti-lag keeps it spinning off throttle
      const flow = Math.max(0, Math.min(1, (rpm - tu.rpmLo) / (tu.rpmHi - tu.rpmLo)));
      const spoolT = this.alsT > 0 ? Math.max(boost, this.alsS * .85) : boost * flow * flow * (3 - 2 * flow);
      this.spool += (spoolT - this.spool) * (1 - Math.exp(-dt / (spoolT > this.spool ? tu.up : tu.down)));
      // ---- throttle lift -> blow-off / compressor flutter + anti-lag crackle
      this.thrHi = Math.max(tThr, this.thrHi - dt * 3.2);
      if (this.thrHi > .55 && tThr < .2) {
        const s = Math.max(this.spool, boost);
        if (s > .3) { this.liftT = 0; this.liftS = s; this.liftPh = 0; this.alsT = .35 + .75 * p.als * s; this.alsS = p.als * s; }
        this.thrHi = 0;
      }
      if (this.alsT > 0) {
        this.alsT -= dt;
        if (tThr > .35) this.alsT = 0;
        else if (rpm > 2500 && this.rnd() < dt * 17 * this.alsS * Math.min(1, this.alsT * 2.2)) this.pop(this.rnd() * .01, (.3 + .7 * this.rnd()) * p.crackle * (.55 + .45 * this.alsS));
      }
      // ---- backfire events (value = counter*10 + level)
      const bang = P.bang[0];
      if (bang !== this.bangSeen) {
        this.bangSeen = bang; const lv = Math.min(2, bang % 10);
        if (lv > 0) { this.pop(0, .55 + .55 * lv); const extra = Math.floor(lv * 3 * p.als * (.5 + this.rnd())); let t = 0; for (let i = 0; i < extra; i++) { t += .028 + this.rnd() * .06; this.pop(t, lv * (.35 + .5 * this.rnd())); } }
      }
      // ---- pulse shape for this block
      const degPerSec = rpm * 6;
      for (let c = 0; c < this.n; c++) {
        const td = Math.min(p.decay / degPerSec, .0048), ta = Math.min(p.attack * p.atk[c] / degPerSec, td * .55);
        this.kd[c] = Math.exp(-1 / (td * sr)); this.ka[c] = Math.exp(-1 / (ta * sr));
        const tp = Math.log(td / ta) * td * ta / (td - ta); this.norm[c] = 1 / (Math.exp(-tp / td) - Math.exp(-tp / ta));
        this.lagDeg[c] = p.lag[c] * .001 * degPerSec;
      }
      const idleness = Math.max(0, 1 - Math.max(0, rpm - p.idle) / 1400), dmg = P.damage[0];
      const jit = p.jitter + p.idleJitter * idleness + .04 * (1 - load) * (1 - idleness) + .25 * dmg;
      const rev = Math.min(1.15, rpm / p.redline);
      const combust = (.42 + .58 * Math.pow(load, .8)) * (1 + .18 * boost) * (1 + .7 * idleness * (1 - load));
      const limiting = P.limiter[0] > .5, cutT = P.cut[0] > .5 ? .1 : 1;
      // ---- filters for this block
      const tone = p.tone[0] + p.tone[1] * Math.min(1, .12 + .72 * load + .3 * rev * rev);
      const kTone = pole(tone), pipeFb = p.pipe[1], kPipe = pole(p.pipe[2]);
      const drive = p.drive * (.55 + .8 * load + .2 * boost), driveN = .78 / sat(Math.max(.8, drive * .8));
      const asym = p.asym, level = p.level * (.50 + .34 * load + .16 * Math.min(1, rev)), rasp = p.rasp * (.35 + .65 * load) * sr / 48000;
      const turbA = p.turb * (.3 + .7 * load), kTurb = pole(900 + 1500 * load);
      this.inBq.bp(190 + rpm * .075, 1.6); this.inBq2.bp(900 + rpm * .22, 1.1);
      const inLv = p.intake * (.06 + .94 * Math.pow(thr, 1.4)) * (.25 + .75 * rev);
      const spool = this.spool, tf = tu.base + tu.span * Math.pow(spool, .8), tLv = tu.level * spool * spool * .055;
      this.tnBq.bp(tf * 1.02, tu.q);
      const fA = tf / sr, fB = tf * tu.ratio / sr;
      // gearbox: final-drive mesh follows road speed, gear pair follows rpm
      const wheelRps = speed / (TAU * p.wheelR), f1 = wheelRps * p.final * p.whine.teeth, gi = Math.max(0, Math.min(5, (P.gear[0] | 0) - 1));
      const f2 = rpm / 60 * p.whine.gearTeeth[gi];
      const wG = p.whine.level * Math.min(1, speed / 9) * Math.min(1.25, .45 + speed / 75) * (.55 + .45 * Math.max(load, speed > 12 ? .55 * (1 - thr) : 0));
      const kN = this.n;
      // recorded layer: full inside the speeds that were really recorded, handing over to the synthesis beyond them
      const rec = this.rec; let recG = 0, recOn = 0, recOff = 0, setOff = null, offOwn = false;
      if (rec) {
        const lo = Math.min(this.recOn[0], this.recOff[0]), hi = this.recOn[1], ramp = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
        recG = ramp(lo * .55, lo * .85, rpm) * (1 - (p.recTop ?? .45) * ramp(hi * 1.05, hi * 1.7, rpm)); offOwn = rec.off.length > 0; setOff = offOwn ? rec.off : rec.on;
        recOn = Math.sqrt(Math.min(1, load * 1.25)); recOff = Math.sqrt(1 - Math.min(1, load * 1.25)) * (offOwn ? .62 : .42);
        this.recStep = rpm / 120 / sr / 2.4;
      }
      const synG = 1 - .84 * recG, recLv = recG * p.level * (p.recGain ?? 1) * (.62 + .26 * load + .22 * Math.min(1, rev)), kRec = pole(1500 + 11000 * load + 1500 * rev);
      for (let i = 0; i < N; i++) {
        const u = (i + 1) / N, r = rpm0 + (this.rpm - rpm0) * u, dTheta = Math.max(0, r) * 6 / sr, run = run0 + (this.run - run0) * u, ld = load0 + (this.load - load0) * u;
        this.theta += dTheta;
        this.fireAng += dTheta * kN * (Math.PI / 360); if (this.fireAng > TAU) this.fireAng -= TAU;
        // ignition gate (limiter stutter + shift cut)
        let gate = cutT;
        if (limiting) { this.limPh += 17 / sr; if (this.limPh >= 1) { this.limPh -= 1; if (this.rnd() < .45) this.pop(.004, (.3 + .4 * this.rnd()) * p.crackle); } if (this.limPh < .55) gate *= .08; }
        this.cutG += (gate - this.cutG) * .02;
        for (let c = 0; c < kN; c++) {
          const over = this.theta - this.lagDeg[c] - this.next[c];
          if (over >= 0) {
            let amp = p.amp[c] * combust * this.cutG * (1 + (this.rnd() - .5) * 2 * jit);
            if (load < .12 && r > 3000) { const q = this.rnd(); if (q < .025 * p.crackle) amp *= 1.8; else if (q < .1) amp *= .55; }
            if (dmg > .3 && this.rnd() < dmg * .18) amp *= .15;
            this.fire(c, over, dTheta, Math.max(.02, amp));
            this.tickEnv += .35 + .3 * this.rnd();
            this.base[c] += 720; if (this.base[c] < this.theta - 1440) this.base[c] += Math.floor((this.theta - this.base[c]) / 720) * 720;
            this.next[c] = this.base[c] + (this.rnd() - .5) * (.5 + 9 * idleness + 14 * dmg);
          }
        }
        let x = 0, grit = 0;
        for (let c = 0; c < kN; c++) {
          this.d[c] *= this.kd[c]; this.a[c] *= this.ka[c]; const q = this.d[c] - this.a[c]; x += q;
          const g = this.gp[c]; if (g < 1024) { grit += this.grain[c][g] * q; this.gp[c] = g + 1; }
        }
        const white = this.rnd() * 2 - 1;
        // small stochastic remainder: two-pole low-passed, DC removed, and only present while a pulse is blowing down
        this.turbLp += kTurb * (white - this.turbLp); this.turbLp2 += kTurb * (this.turbLp - this.turbLp2); this.turbHp += .045 * (this.turbLp2 - this.turbHp);
        let exc = x + (x - this.xPrev) * rasp + (grit * .55 + (this.turbLp2 - this.turbHp) * Math.min(1.2, x * x) * .22) * turbA;
        this.xPrev = x;
        // anti-lag / backfire: sharp crack + low thump fed through the whole exhaust
        for (let q = 0; q < 12; q++) { const o = this.pops[q]; if (o.t > 0 && --o.t === 0) { this.bEnv = Math.min(2.2, this.bEnv + o.amp); this.bThump = Math.min(1.8, this.bThump + o.amp); this.bF = 75 + 45 * this.rnd(); this.bPh = 0; o.t = -1; } }
        let bangX = 0;
        if (this.bEnv > 1e-4 || this.bThump > 1e-4) {
          this.bEnv *= .9962; this.bThump *= .99945; this.bPh += this.bF / sr; this.bF *= .99985;
          bangX = white * this.bEnv * 1.7 + Math.sin(TAU * this.bPh) * this.bThump * .75;
        }
        exc += bangX * 1.5;
        let y = exc * p.dry;
        for (let k = 0; k < this.form.length; k++) y += this.form[k].run(exc) * p.formants[k][2];
        // two slightly different pipe lengths -> width
        const w = this.pw; this.pw = (w + 1) & 4095;
        let rp = w - this.pd; const ia = Math.floor(rp), fa = rp - ia; const dA = this.pipeA[ia & 4095] * (1 - fa) + this.pipeA[(ia + 1) & 4095] * fa;
        rp = w - this.pd * 1.085; const ib = Math.floor(rp), fb = rp - ib; const dB = this.pipeB[ib & 4095] * (1 - fb) + this.pipeB[(ib + 1) & 4095] * fb;
        this.lpA += kPipe * (dA - this.lpA); this.lpB += kPipe * (dB - this.lpB);
        const sA = y + pipeFb * this.lpA, sB = y + pipeFb * this.lpB;
        this.pipeA[w] = sA; this.pipeB[w] = sB;
        let a = sA * .62, b = sB * .62;
        a = sat(drive * (a + asym * a * Math.abs(a))) * driveN; b = sat(drive * (b + asym * b * Math.abs(b))) * driveN;
        // DC blocker (~22 Hz) then load dependent tone
        const ya = a - this.dcxA + .9971 * this.dcyA; this.dcxA = a; this.dcyA = ya;
        const yb = b - this.dcxB + .9971 * this.dcyB; this.dcxB = b; this.dcyB = yb;
        this.toA1 += kTone * (ya - this.toA1); this.toA2 += kTone * (this.toA1 - this.toA2);
        this.toB1 += kTone * (yb - this.toB1); this.toB2 += kTone * (this.toB1 - this.toB2);
        this.swapG = Math.max(0, Math.min(1, this.swapG + swapStep)); const sw = this.swapG;
        const eg = level * run * sw * .66;
        let rs = 0;
        if (recG > .001) {
          const cyc = Math.floor(this.theta / 720), ph = this.theta / 720 - cyc, wrap = cyc !== this.recCyc; this.recCyc = cyc;
          if (recOn > .01 || wrap) rs = this.layer(this.rv.on, rec.on, r, ph, wrap) * recOn;
          if (recOff > .01 || wrap) rs += this.layer(this.rv.off, setOff, r, ph, wrap) * recOff;
          this.recLp += kRec * (rs - this.recLp); this.recLp2 += kRec * (this.recLp - this.recLp2); rs = (this.recLp2 * .8 + rs * .2 * ld) * recLv * this.cutG * run * sw;
          const q = this.recD || (this.recD = new Float32Array(1024)), wi = this.recW = ((this.recW || 0) + 1) & 1023; q[wi] = rs; this.recR = q[(wi - ((sr * .0007) | 0)) & 1023];
        } else this.recR = 0;
        L[i] = (this.toA2 * .82 + ya * .18) * eg * synG + rs + bangX * .10 * run * sw;
        R[i] = (this.toB2 * .82 + yb * .18) * eg * synG + rs * .72 + this.recR * .28 + bangX * .10 * run * sw;
        // ---- intake, valvetrain, turbo, dump valve
        const fm = Math.cos(this.fireAng);
        const gate2 = fm > 0 ? fm * fm : 0, air = this.inTab[((this.theta % 720) * (2048 / 720)) | 0] * .34 + white * .07;
        let s = (this.inBq.run(air) * 1.5 + this.inBq2.run(air) * .5) * inLv * (.16 + .84 * gate2) * (.55 + .45 * ld);
        s += Math.sin(this.fireAng + .7 * Math.sin(this.fireAng)) * inLv * .055;
        this.tickEnv *= .988; s += this.tickBq.run(white * this.tickEnv) * (.05 + .06 * idleness);
        if (tLv > 1e-5) {
          this.t1 += fA; if (this.t1 >= 1) this.t1 -= 1; this.t2 += fB; if (this.t2 >= 1) this.t2 -= 1;
          s += (Math.sin(TAU * this.t1) * tu.tone + Math.sin(TAU * this.t2) * tu.tone2 + this.tnBq.run(white) * tu.air) * tLv;
        }
        if (this.liftT >= 0) {
          this.liftT += 1 / sr; const t = this.liftT, st = this.liftS; let e = 0;
          if (p.lift === 'flutter') {
            const rate = 27 - 24 * t; this.liftPh += Math.max(9, rate) / sr; const ph = this.liftPh % 1;
            e = Math.exp(-ph * 5.5) * Math.min(1, ph * 22) * Math.exp(-t * 4.2) * 1.5;
            if (t > .62) this.liftT = -1;
            if ((i & 31) === 0) this.lfBq.bp(2900 - 2300 * t - 700 * ph, 2.6);
          } else {
            e = Math.min(1, t * 120) * Math.exp(-t * 11) * 1.2;
            if (t > .45) this.liftT = -1;
            if ((i & 31) === 0) this.lfBq.bp(5200 - 6000 * t, 1.1);
          }
          s += this.lfBq.run(white) * e * st * p.turbo.level * (p.lift === 'bov' && p.rec ? .22 : .75);
        }
        I[i] = s * run * sw;
        // ---- straight cut gears
        this.wj += (white - this.wj) * .0006;
        const j = 1 + this.wj * .05;
        this.w1 += f1 * j / sr; if (this.w1 >= 1) this.w1 -= Math.floor(this.w1);
        this.w2 += f2 * j / sr; if (this.w2 >= 1) this.w2 -= Math.floor(this.w2);
        let wh = 0;
        if (wG > .001) {
          if (f1 > 25) wh += Math.sin(TAU * this.w1) * .6 + (f1 < 7000 ? Math.sin(2 * TAU * this.w1) * .28 : 0) + (f1 < 4500 ? Math.sin(3 * TAU * this.w1) * .13 : 0);
          if (f2 > 60 && f2 < 9000) wh += Math.sin(TAU * this.w2) * .24;
        }
        W[i] = wh * wG * .11 * run * sw;
      }
      return true;
    }
  }
  registerProcessor('rally-engine', Engine);

  // Stereo look-ahead brick-wall limiter: sliding minimum of the required gain followed by a box filter of the
  // same length can never exceed the requirement at the delayed sample, so |out| <= ceiling is guaranteed.
  class Limiter extends AudioWorkletProcessor {
    constructor(options) {
      super();
      this.ceil = options?.processorOptions?.ceiling ?? .891;
      const n = this.n = Math.max(32, Math.round(sampleRate * .0022));
      this.dl = [new Float32Array(n), new Float32Array(n)]; this.qv = new Float64Array(n + 1); this.qi = new Float64Array(n + 1); this.qh = 0; this.qt = 0;
      this.box = new Float64Array(n).fill(1); this.sum = n; this.g = 1; this.t = 0; this.rel = 1 - Math.exp(-1 / (.09 * sampleRate)); this.min = 1; this.cnt = 0;
    }
    process(inputs, outputs) {
      const inp = inputs[0], out = outputs[0], n = this.n, M = n + 1, C = this.ceil;
      const L = inp && inp[0], R = inp && (inp[1] || inp[0]), oL = out[0], oR = out[1] || out[0];
      for (let i = 0; i < oL.length; i++) {
        let l = L ? L[i] : 0, r = R ? R[i] : 0; if (!(l > -1e4 && l < 1e4)) l = 0; if (!(r > -1e4 && r < 1e4)) r = 0;
        const pk = Math.max(Math.abs(l), Math.abs(r)), req = pk > C ? C / pk : 1, t = this.t++;
        while (this.qt !== this.qh && this.qv[(this.qt + M - 1) % M] >= req) this.qt = (this.qt + M - 1) % M;
        this.qv[this.qt] = req; this.qi[this.qt] = t; this.qt = (this.qt + 1) % M;
        if (this.qi[this.qh] <= t - n) this.qh = (this.qh + 1) % M;
        const k = t % n, m = this.qv[this.qh];
        this.sum += m - this.box[k]; this.box[k] = m;
        if (k === 0) { let s = 0; for (let q = 0; q < n; q++) s += this.box[q]; this.sum = s; }
        const target = this.sum / n;
        this.g = target < this.g ? target : this.g + (target - this.g) * this.rel;
        this.dl[0][k] = l; this.dl[1][k] = r;
        const j = (t + 1) % n;
        oL[i] = Math.max(-C, Math.min(C, this.dl[0][j] * this.g)); oR[i] = Math.max(-C, Math.min(C, this.dl[1][j] * this.g));
        if (this.g < this.min) this.min = this.g;
      }
      if (++this.cnt >= 37) { this.cnt = 0; if (this.min < .999) this.port.postMessage(this.min); this.min = 1; }
      return true;
    }
  }
  registerProcessor('rally-limiter', Limiter);
}
