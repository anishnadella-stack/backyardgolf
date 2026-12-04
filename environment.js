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

    reset(opts = {}) {
      this.tempF = opts.tempF ?? C().environment.tempF;
      this.altitudeFt = opts.altitudeFt ?? C().environment.altitudeFt;
      this.wind = { mph: opts.windMph ?? 0, dir: opts.windDir ?? 0, gust: opts.gust ?? C().environment.gustiness, phase: opts.phase ?? 0 };
      this.firmness = opts.firmness ?? 1;
    },

    /** Turf firmness: >1 = firm & fast (links), <1 = soft & receptive (parkland/forest). */
    firmness: 1,
    turfLabel() { const f = this.firmness; return f >= 1.25 ? "Firm" : f >= 1.08 ? "Firm-ish" : f <= 0.85 ? "Soft" : f <= 0.94 ? "Receptive" : "Medium"; },

    /** Surface properties adjusted for today's firmness (firm = less check, more bounce & roll). */
    surface(name) {
      const S = Golf.SURFACES[name] || Golf.SURFACES.rough;
      // greens are watered: firmness shows mostly on fairways, only a little on greens
      const f = name === "green" || name === "fringe" ? 1 + (this.firmness - 1) * 0.3 : this.firmness;
      if (f === 1 || !S.crater) return S;
      const roll = name === "green" || name === "fringe" ? Math.pow(f, -0.35) : Math.pow(f, -0.7);
      // soft turf grabs spin (more pull-back), firm turf kills it (more release)
      return { ...S, crater: S.crater / Math.pow(f, f < 1 ? 0 : 1.3), eMul: S.eMul * Math.pow(f, 0.7), mu: S.mu / Math.pow(f, 0.6), rollRes: S.rollRes * roll, maxBack: (S.maxBack ?? 1.5) * Math.pow(f, -0.5) };
    },

    randomize(range, rng = Math.random) {
      this.wind.mph = Math.round(Golf.util.lerp(range[0], range[1], rng()));
      this.wind.dir = rng() * Math.PI * 2;
      this.wind.phase = rng() * 100;
      this.tempF = Math.round(62 + rng() * 26);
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
