/* ============================================================================
 * EnvironmentSystem — wind, temperature, air density.
 * Wind is given as speed (mph) at 10 m and the direction it blows TOWARD
 * (radians, 0 = up the screen / toward -y, clockwise positive).
 * ==========================================================================*/
(function () {
  const C = () => Golf.CONFIG;

  const Env = {
    tempF: 75,
    altitudeFt: 500,
    wind: { mph: 0, dir: 0, gust: 0.18, phase: 0 },

    /** Round weather. Effects are multipliers on the ball and turf; temperature changes air density. */
    WEATHER: {
      clear:    { name: "Clear",      desc: "Sunny, dry",                faceMu: 1, moisture: 0, spin: 1,    roll: 1,    greenRoll: 1,    bounce: 1,    sand: 1,    temp: null,     turf: null },
      overcast: { name: "Overcast",   desc: "Grey and cool",             faceMu: 1, moisture: 0.1, spin: 1,    roll: 1,    greenRoll: 1,    bounce: 1,    sand: 1,    temp: [55, 68], turf: null },
      rain:     { name: "Rain",       desc: "Less spin, less rollout, heavy rough", faceMu: 0.42, moisture: 0.7, spin: 0.86, roll: 1.9,  greenRoll: 1.12, soft: 1.06, bounce: 0.72, sand: 0.95, temp: [56, 70], turf: "Wet", roughGrab: 0.93, wetLieSpin: 0.78, plug: 1.25 },
      holy:     { name: "Holy sh*t",  desc: "Downpour, fog and cold",    faceMu: 0.28, moisture: 1, spin: 0.74, roll: 2.8,  greenRoll: 1.25, soft: 1.1, bounce: 0.55, sand: 0.88, temp: [38, 46], turf: "Soaked", roughGrab: 0.87, wetLieSpin: 0.66, plug: 1.5 },
    },
    weather: "clear",
    wx() { return this.WEATHER[this.weather] || this.WEATHER.clear; },

    /**
     * Course / event playing conditions (v24). Every course can carry a `conditions` block:
     *   { stimp, firm: { fairway, green, rough }, roughHeight (in), altitudeFt, grain: { dir rad, mag 0..1 }, note }
     * Missing values come from the course's style; `tournament` set-ups (majors) speed up and firm up.
     */
    cond: { stimp: 11, firm: { fairway: 1, green: 1, rough: 1 }, roughHeight: 2.5, moisture: 0, grain: null, key: "default" },
    applyCourse(course, opts = {}) {
      const c = (course && course.conditions) || {}, firm = (course && course.firmness) || 1;
      const style = ((course && course.style) || "").toLowerCase(), links = /links/.test(style) || firm >= 1.2;
      let stimp = c.stimp ?? (links ? 10 : 11.5), rh = c.roughHeight ?? (links ? 3.2 : 2.5);
      const f = { fairway: 1, green: 1, rough: 1, ...(c.firm || {}) };
      if (opts.tournament) { stimp += c.tournamentStimp ?? 1.5; rh += 1; f.green *= 1.05; f.fairway *= 1.04; }
      const W = this.wx();
      const grain = c.grain ? { x: Math.sin(c.grain.dir), y: -Math.cos(c.grain.dir), mag: c.grain.mag } : null;
      this.cond = { stimp: stimp * (W.greenStimp || 1), firm: f, roughHeight: rh, moisture: W.moisture || 0, grain, key: `${course ? course.id : "-"}:${stimp}:${rh}:${opts.tournament ? 1 : 0}:${this.weather}` };
      this.altitudeFt = c.altitudeFt ?? Golf.CONFIG.environment.altitudeFt;
      return this.cond;
    },
    /** Rolling deceleration (m/s²) for a stimp reading (stimpmeter releases the ball at 1.83 m/s). */
    stimpToRollRes(stimp) { return (1.83 * 1.83) / (2 * stimp * 0.3048); },

    reset(opts = {}) {
      this.tempF = opts.tempF ?? C().environment.tempF;
      this.altitudeFt = opts.altitudeFt ?? C().environment.altitudeFt;
      this.wind = { mph: opts.windMph ?? 0, dir: opts.windDir ?? 0, gust: opts.gust ?? C().environment.gustiness, phase: opts.phase ?? 0 };
      this.firmness = opts.firmness ?? 1;
      if (opts.cond) this.cond = opts.cond;
      else if (!opts.keepCond) this.cond = { stimp: 10.56, firm: { fairway: 1, green: 1, rough: 1 }, roughHeight: 2.5, moisture: (this.wx().moisture || 0), grain: null, key: "default:" + this.weather };
    },

    /** Turf firmness: >1 = firm & fast (links), <1 = soft & receptive (parkland/forest). */
    firmness: 1,
    turfLabel() { if (this.wx().turf) return this.wx().turf; const f = this.firmness; return f >= 1.25 ? "Firm" : f >= 1.08 ? "Firm-ish" : f <= 0.85 ? "Soft" : f <= 0.94 ? "Receptive" : "Medium"; },

    /** Surface properties adjusted for today's firmness (firm = less check, more bounce & roll). */
    surface(name) {
      const S0 = Golf.SURFACES[name] || Golf.SURFACES.rough, cd = this.cond || {};
      let S = S0;
      // per-course conditions: green speed from the stimp, rough height, firmness by surface
      if (name === "green" && cd.stimp) S = { ...S, rollRes: this.stimpToRollRes(cd.stimp) };
      if ((name === "rough" || name === "deep") && cd.roughHeight && cd.roughHeight !== 2.5) {
        const k = Math.sqrt(cd.roughHeight / 2.5);
        S = { ...S, grassDrag: Math.min(0.9, S.grassDrag * k), rollRes: S.rollRes * k, crater: S.crater * Math.pow(k, 0.5), eMul: S.eMul / Math.pow(k, 0.3) };
      }
      const fs = cd.firm ? (name === "green" || name === "fringe" ? cd.firm.green : name === "rough" || name === "deep" ? cd.firm.rough : cd.firm.fairway) || 1 : 1;
      // greens are watered: firmness shows mostly on fairways, only a little on greens
      const f = (name === "green" || name === "fringe" ? 1 + (this.firmness - 1) * 0.3 : this.firmness) * fs;
      const W = this.wx(), wet = W.roll !== 1 && S.crater;
      if ((f === 1 || !S.crater) && !wet) return S;
      if (f === 1 || !S.crater) return this.wetSurface(name, S, W);
      const roll = name === "green" || name === "fringe" ? Math.pow(f, -0.35) : Math.pow(f, -0.7);
      // soft turf grabs spin (more pull-back), firm turf kills it (more release)
      return this.wetSurface(name, { ...S, crater: S.crater / Math.pow(f, f < 1 ? 0 : 1.3), eMul: S.eMul * Math.pow(f, 0.7), mu: S.mu / Math.pow(f, 0.6), rollRes: S.rollRes * roll, maxBack: (S.maxBack ?? 1.5) * Math.pow(f, -0.5) }, this.wx());
    },
    /** Wet ground: lower, deader bounces and more drag, so the ball rolls out less (and putts are slower). */
    wetSurface(name, S, W) {
      if (W.roll === 1 || !S.crater) return S;
      const g = name === "green" || name === "fringe";
      // wet greens are soft: the ball plugs a little and stops sooner, while putts only slow slightly
      // wet turf: the ball plugs into soft fairways and rough (deader first bounce), greens slow and soften
      return { ...S, rollRes: S.rollRes * (g ? W.greenRoll : W.roll), eMul: S.eMul * W.bounce, crater: S.crater * (g ? W.soft || 1 : W.plug || 1), maxBack: (S.maxBack ?? 1.5) * (g ? 1.08 : 1) };
    },

    randomize(range, rng = Math.random) {
      this.wind.mph = Math.round(Golf.util.lerp(range[0], range[1], rng()));
      this.wind.dir = rng() * Math.PI * 2;
      this.wind.phase = rng() * 100;
      this.tempF = Math.round(62 + rng() * 26);
      const W = this.wx(); if (W.temp) this.tempF = Math.round(Golf.util.lerp(W.temp[0], W.temp[1], rng()));
    },

    /** Air density (kg/m^3) from temperature and altitude (dry air). */
    airDensity() {
      const T = (this.tempF - 32) * 5 / 9 + 273.15;
      const h = this.altitudeFt * 0.3048;
      const P = 101325 * Math.pow(1 - 2.25577e-5 * h, 5.25588);
      return P / (287.05 * T);
    },

    /**
     * Wind velocity in the physics frame (x right, Y = -y "north", z up), m/s.
     * heightM: height above ground. t: seconds (for gusts).
     */
    windAt(heightM, t) {
      const w = this.wind;
      if (!w.mph) return { x: 0, y: 0, z: 0 };
      const P = C().physics;
      const shear = Math.pow(Math.max(0.3, heightM) / P.windRefHeight, P.windShear);
      const gust = 1 + w.gust * (0.6 * Math.sin(t * 0.9 + w.phase) + 0.4 * Math.sin(t * 2.3 + w.phase * 1.7));
      const s = w.mph * Golf.MPH * shear * gust;
      // dir 0 = toward -y in game coords = +Y in physics frame
      return { x: Math.sin(w.dir) * s, y: Math.cos(w.dir) * s, z: 0 };
    },

    /** Head/tail and cross components (mph) relative to an aim angle. +head = into the player. */
    components(aim) {
      const w = this.wind, rel = w.dir - aim;
      return { tail: Math.cos(rel) * w.mph, cross: Math.sin(rel) * w.mph };
    },

    describe(aim) {
      const { tail, cross } = this.components(aim);
      const parts = [];
      if (Math.abs(tail) >= 2) parts.push(tail > 0 ? "helping" : "into");
      if (Math.abs(cross) >= 2) parts.push(cross > 0 ? "L→R" : "R→L");
      return parts.join(", ") || "calm";
    },
  };

  Golf.Env = Env;
})();
