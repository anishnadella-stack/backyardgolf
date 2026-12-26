/* ============================================================================
 * Audio — small synthesized sound set (no audio files needed):
 * swing whoosh, club impact (crisper for better strikes), landing thud,
 * splash, cup rattle, ambient birds/wind bed. Starts after first user input.
 * ==========================================================================*/
(function () {
  const A = {
    ctx: null, enabled: true, master: null,
    ensure() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.enabled = false; return null; }
        this.master = this.ctx.createGain(); this.master.gain.value = 0.55; this.master.connect(this.ctx.destination);
        this._ambient();
        if (this._rainWant) { const w = this._rainWant; this._rainWant = 0; setTimeout(() => this.rain(w), 0); }
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
      return this.ctx;
    },
    noise(dur) {
      // v36: white-noise buffers are cached per length (a 4 s bed was 190k random samples generated on every call);
      // each sound still gets its own source node, and sources may share a buffer freely
      const c = this.ctx, key = Math.round(dur * 1000), cache = this._noiseBufs || (this._noiseBufs = new Map());
      let b = cache.get(key);
      if (!b) { b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; cache.set(key, b); }
      const s = c.createBufferSource(); s.buffer = b; return s;
    },
    env(node, t0, a, peak, dec) {
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dec);
      node.connect(g); g.connect(this.master); return g;
    },
    /** Rain bed: looping filtered noise. level 0 = off, 1 = rain, 2 = downpour. */
    rain(level) {
      const c = this.ensure(); if (!c) { this._rainWant = level; return; }
      if (!this._rain) {
        const src = this.noise(2.5); src.loop = true;
        const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1800; f.Q.value = 0.5;
        const g = c.createGain(); g.gain.value = 0.0001; src.connect(f); f.connect(g); g.connect(this.master); src.start();
        this._rain = { src, f, g };
      }
      const R = this._rain, t = c.currentTime;
      R.g.gain.cancelScheduledValues(t); R.g.gain.setTargetAtTime(level ? (level > 1 ? 0.22 : 0.09) : 0.0001, t, 0.6);
      R.f.frequency.setTargetAtTime(level > 1 ? 1300 : 2100, t, 0.6);
    },
    /** Bag sounds: a soft metallic clack when the club changes, a lighter tick for shot types. */
    clubClick() {
      const c = this.ensure(); if (!c) return; const t = c.currentTime;
      const n = this.noise(0.05), f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 3200; f.Q.value = 6; n.connect(f); this.env(f, t, 0.002, 0.18, 0.05); n.start(t);
      const o = c.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(1850, t); o.frequency.exponentialRampToValueAtTime(1200, t + 0.06); this.env(o, t, 0.002, 0.06, 0.07); o.start(t); o.stop(t + 0.1);
    },
    typeTick() {
      const c = this.ensure(); if (!c) return; const t = c.currentTime;
      const o = c.createOscillator(); o.type = "sine"; o.frequency.value = 1400; this.env(o, t, 0.002, 0.05, 0.035); o.start(t); o.stop(t + 0.05);
    },
    whoosh(power = 1) {
      const c = this.ensure(); if (!c) return; const t = c.currentTime;
      const n = this.noise(0.5), f = c.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 1.2;
      f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1800 + 1500 * power, t + 0.22);
      n.connect(f); this.env(f, t, 0.12, 0.35 * power + 0.05, 0.3); n.start(t);
    },
    impact(quality = 1, putter = false) {
      const c = this.ensure(); if (!c) return; const t = c.currentTime;
      const n = this.noise(0.12), f = c.createBiquadFilter(); f.type = putter ? "lowpass" : "highpass"; f.frequency.value = putter ? 1800 : 1200 + quality * 2500;
      n.connect(f); this.env(f, t, 0.002, putter ? 0.25 : 0.7, putter ? 0.05 : 0.09); n.start(t);
      const o = c.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(putter ? 900 : 2400 + quality * 1200, t);
      this.env(o, t, 0.002, putter ? 0.12 : 0.2 * quality + 0.05, 0.08); o.start(t); o.stop(t + 0.12);
    },
    /** Heartbeat: a few deep "lub-dub" thumps (ball closing in on the hole). */
    heartbeat(beats = 4) {
      const c = this.ensure(); if (!c) return; const t0 = c.currentTime;
      for (let k = 0; k < beats; k++) for (const [dt, pk] of [[0, 0.75], [0.17, 0.5]]) {
        const t = t0 + k * 0.62 + dt, o = c.createOscillator(); o.type = "sine";
        o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
        this.env(o, t, 0.008, pk, 0.16); o.start(t); o.stop(t + 0.25);
      }
    },
    thud(v = 1) {
      const c = this.ensure(); if (!c) return; const t = c.currentTime;
      const o = c.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.1);
      this.env(o, t, 0.003, Math.min(0.5, 0.1 + v * 0.03), 0.12); o.start(t); o.stop(t + 0.2);
    },
    splash() {
      const c = this.ensure(); if (!c) return; const t = c.currentTime;
      const n = this.noise(0.8), f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1400;
      n.connect(f); this.env(f, t, 0.01, 0.5, 0.6); n.start(t);
    },
    cup() {
      const c = this.ensure(); if (!c) return; const t = c.currentTime;
      [0, 0.07, 0.15].forEach((d, i) => { const o = c.createOscillator(); o.type = "square"; o.frequency.value = 520 - i * 90; this.env(o, t + d, 0.002, 0.12, 0.06); o.start(t + d); o.stop(t + d + 0.1); });
    },
    cheer() {
      const c = this.ensure(); if (!c) return; const t = c.currentTime;
      const n = this.noise(2.2), f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 0.6;
      n.connect(f); this.env(f, t, 0.25, 0.25, 1.8); n.start(t);
    },
    /**
     * v30 course ambience on top of the base bed: "surf" (rolling ocean swells), "alpine" (mountain wind and a
     * distant river), "desert" (dry wind and a faint low hum). null = just the birds.
     */
    setAmbience(kind) {
      if (!this.ctx || this._ambKind === kind) { this._ambWant = kind; return; }
      this._ambKind = kind;
      if (this._amb) { const old = this._amb; old.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.6); setTimeout(() => { try { old.stop(); } catch (e) { /* gone */ } }, 3000); this._amb = null; }
      if (!kind) return;
      const c = this.ctx, t = c.currentTime, out = c.createGain(); out.gain.value = 0; out.connect(this.master);
      const nodes = [];
      const bed = (freq, q, gain, type = "bandpass") => { const n = this.noise(4); n.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = gain; n.connect(f); f.connect(g); g.connect(out); n.start(t); nodes.push(n); return { f, g }; };
      const lfo = (target, rate, depth) => { const o = c.createOscillator(); o.frequency.value = rate; const g = c.createGain(); g.gain.value = depth; o.connect(g); g.connect(target); o.start(t); nodes.push(o); };
      if (kind === "surf") { const w = bed(500, 0.6, 0.06, "lowpass"); lfo(w.g.gain, 0.09, 0.05); lfo(w.f.frequency, 0.09, 260); bed(2400, 0.8, 0.008); }
      else if (kind === "alpine") { const w = bed(700, 1.6, 0.03); lfo(w.f.frequency, 0.05, 350); lfo(w.g.gain, 0.07, 0.02); bed(1800, 0.5, 0.012); }
      else if (kind === "desert") { const w = bed(1100, 2.2, 0.022); lfo(w.f.frequency, 0.04, 600); const o = c.createOscillator(); o.type = "sine"; o.frequency.value = 55; const g = c.createGain(); g.gain.value = 0.006; o.connect(g); g.connect(out); o.start(t); nodes.push(o); }
      out.gain.setTargetAtTime(1, t, 1.2);
      this._amb = { g: out, stop: () => nodes.forEach((n) => n.stop()) };
    },
    _ambient() {
      const c = this.ctx, t = c.currentTime;
      if (this._ambWant) setTimeout(() => this.setAmbience(this._ambWant), 100);
      const n = this.noise(4); n.loop = true; const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 400;
      const g = c.createGain(); g.gain.value = 0.035; n.connect(f); f.connect(g); g.connect(this.master); n.start(t);
      const bird = () => {
        if (!this.enabled || !this.ctx) return; const tt = c.currentTime;
        const o = c.createOscillator(); o.type = "sine"; const f0 = 2200 + Math.random() * 1600;
        o.frequency.setValueAtTime(f0, tt); o.frequency.exponentialRampToValueAtTime(f0 * 1.3, tt + 0.08); o.frequency.exponentialRampToValueAtTime(f0 * 0.9, tt + 0.16);
        this.env(o, tt, 0.01, 0.025, 0.15); o.start(tt); o.stop(tt + 0.2);
        setTimeout(bird, 2500 + Math.random() * 6000);
      };
      setTimeout(bird, 2000);
    },
  };
  Golf.Audio = A;
})();
