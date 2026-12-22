/* ============================================================================
 * PuttingSystem (v24) — putts are not a mini full swing.
 *   stroke → putter head speed → ball speed off the face (putter COR, head mass,
 *   off-centre strike vs the putter's MOI) → the ball SKIDS (slight backspin from
 *   the loft) until friction sets it rolling (losing ≈ 2/7 of its speed) → it
 *   rolls against the green's rolling resistance (stimp), slope and grain → cup.
 *
 * Speed modes (Settings → Putting speed):
 *   "assisted"   — the target band includes uphill/downhill (read the break only)
 *   "simulation" — the target band is the FLAT-green stroke for the distance;
 *                  judging the slope's effect on pace is the player's job.
 *
 * Stroke scale: 100% of the putting stroke = a "flat-green" distance chosen in
 * tiers from the putt length. The player still has to judge uphill/downhill
 * and break — the preview only shows the first part of the line.
 * ==========================================================================*/
(function () {
  const U = Golf.util, YD = Golf.YD;
  const TIERS_FT = [16, 25, 40, 60, 85, 120];

  const Putting = {
    /** Flat-green distance (yds) a 100% stroke rolls. */
    scaleFor(distYd, elevYd = 0) {
      const need = (distYd + Math.max(0, elevYd) * 4) * 3 * 1.3; // feet
      for (const t of TIERS_FT) if (t >= need) return t / 3;
      return TIERS_FT[TIERS_FT.length - 1] / 3;
    },

    mode: "assisted",
    /** Green speed in feet (from the current green's rolling resistance). */
    stimp() {
      const a = Golf.Env && Golf.Env.surface ? Golf.Env.surface("green").rollRes : Golf.SURFACES.green.rollRes;   // m/s^2
      return (1.83 * 1.83) / (2 * a) / 0.3048;          // feet (stimpmeter release speed 1.83 m/s)
    },
    PUTTER: { loft: 3, aa: 2, cor: 0.72, mass: 0.35, backspin: 0.12, strikeSd: 3.5 },
    /** Flat-green distance constant: distance (yd) = c · v0² for this green speed (skid included). Cached per conditions. */
    _c: new Map(),
    flatK() {
      const E = Golf.Env, key = `${E && E.cond ? E.cond.key : ""}|${E ? E.firmness + E.weather : ""}|${this.stimp().toFixed(3)}`;
      if (this._c.has(key)) return this._c.get(key);
      const L = { pos: { x: 0, y: 0, z: 0 }, speed: 2, dir: 0, putt: true, launchDeg: 0, spinRpm: 0, tiltDeg: 0, puttSpin: this.PUTTER.backspin * 2 / Golf.CONFIG.physics.ballRadius };
      const flat = { ...Golf.Physics.FLAT, surfaceAt: () => "green" };
      const sim = Golf.Physics.simulate(L, flat, { recordHz: 10 });
      const c = (-sim.rest.y) / 4;
      if (this._c.size > 40) this._c.clear();
      this._c.set(key, c);
      return c;
    },

    /** Launch conditions for a putt: power (fraction of the stroke scale) → head speed → ball speed. */
    launch({ pos, aim, power, swing, scaleYd, rng = Math.random, deterministic }) {
      const g = () => (deterministic ? 0 : U.gaussFrom(rng));
      const q = swing ? swing.quality : 1, PT = this.PUTTER, m = Golf.CONFIG.physics.ballMass, r = Golf.CONFIG.physics.ballRadius;
      const D = Math.max(0.05, power * scaleYd);                          // yards this stroke rolls on a flat green, struck centrally
      let v0 = Math.sqrt(D / this.flatK());                              // ball speed off the face for that (m/s)
      // the head speed that produces it (reported, and used for the off-centre loss)
      const eff = (1 + PT.cor) / (1 + m / PT.mass) * Math.cos((PT.loft - PT.aa) * Math.PI / 180);
      const headMs = v0 / eff;
      // career: the putter you own (MOI, stroke-aid multiplier) and putting skill
      const eq = !deterministic && Golf.Shot && Golf.Shot.equip ? Golf.Shot.equip({ type: "putter", putter: true, id: "P" }) : null;
      const build = eq && Golf.Equipment ? Golf.Equipment.build(Golf.Clubs.byId("P") || { id: "P", putter: true, type: "putter", loft: 3, length: 34, head: { mass: 0.35, moi: 4500 } }, eq, 0) : null;
      const moi = build ? build.head.moi : 4500, pm = (Golf.Shot && Golf.Shot.mods && !deterministic ? Golf.Shot.mods({ type: "putter" }).putt : 1) * (build ? build.puttMul : 1);
      // strike location along the face (toe +). Off-centre: lower effective mass → less ball speed; the face twists → line error
      const sx = deterministic ? 0 : g() * PT.strikeSd * (0.4 + 1.6 * (1 - q)) * Math.sqrt(pm) / 1000;
      const I = moi * 1e-7, Meff = 1 / (1 / PT.mass + sx * sx / I);
      v0 = headMs * (1 + PT.cor) / (1 + m / Meff) * Math.cos((PT.loft - PT.aa) * Math.PI / 180);
      const twistDeg = (sx * 1000) * 0.06 * (4500 / moi);                // toe hits open the face (≈0.5° at 8 mm on a blade)
      // putting is touchy: tempo controls pace, path controls line (and a poor stroke adds random error)
      if (swing) v0 *= 1 - swing.tempoErr * 0.025 + g() * 0.012 * (1.2 - q);
      const errDeg = ((swing ? swing.pathErr * 2.0 : 0) + g() * 0.22 * (1.2 - q)) * pm + twistDeg;
      return { pos, speed: v0, dir: aim + errDeg * Math.PI / 180, putt: true, launchDeg: 0, spinRpm: 0, tiltDeg: 0, puttSpin: PT.backspin * v0 / r, headMph: headMs / Golf.MPH, strikeX: sx * 1000 };
    },

    /** Power that would roll the ball exactly to the hole on a FLAT green. */
    flatPowerFor(distYd, scaleYd) { return U.clamp((distYd + Math.min(0.4, 0.12 + distYd * 0.04)) / scaleYd, 0, 1); }, // finish ~4-15 in past

    /**
     * Stroke power that rolls the ball `distYd` along the aim line ON THIS GREEN —
     * slope (uphill / downhill) is taken care of; the player only reads the break.
     */
    powerFor(hole, pos, aim, distYd, scaleYd) {
      const past = Math.min(0.4, 0.12 + distYd * 0.04);
      const dx = Math.sin(aim), dy = -Math.cos(aim);
      const along = (pw) => {
        const L = this.launch({ pos, aim, power: pw, scaleYd, deterministic: true });
        const s = Golf.Physics.simulate(L, { ...hole, pin: null }, { recordHz: 4 });
        return (s.rest.x - pos.x) * dx + (s.rest.y - pos.y) * dy;
      };
      const want = distYd + past;
      let lo = 0.01, hi = 1;
      if (along(hi) < want) return 1;
      for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (along(m) < want) lo = m; else hi = m; }
      return (lo + hi) / 2;
    },

    /** The power the HUD asks for: slope-compensated in "assisted" mode, the flat-green stroke in "simulation". */
    targetPower(hole, pos, aim, distYd, scaleYd) {
      return this.mode === "simulation" ? this.flatPowerFor(distYd, scaleYd) : this.powerFor(hole, pos, aim, distYd, scaleYd);
    },

    /** First part of a perfectly-struck putt at "hole speed" — the aiming guide. */
    preview(hole, pos, aim, distYd, fraction = 0.4) {
      const L = this.launch({ pos, aim, power: 1, scaleYd: distYd * 1.05, deterministic: true });
      const sim = Golf.Physics.simulate(L, hole, { recordHz: 30 });
      const n = Math.max(2, Math.floor(sim.frames.length * fraction));
      return sim.frames.slice(0, n);
    },

    /** Green read at a point: grade (%) and downhill direction (game coords). */
    slopeAt(hole, x, y) {
      const n = hole.normalAt(x, y);
      const h = Math.hypot(n.x, n.y);
      return { pct: (h / n.z) * 100, dir: h > 1e-6 ? { x: n.x / h, y: n.y / h } : { x: 0, y: 0 } };
    },

    /** Describe the putt: elevation change and break direction relative to the line. */
    read(hole, ball) {
      const pin = hole.pin, d = Math.hypot(pin.x - ball.x, pin.y - ball.y);
      const elev = pin.z - ball.z;
      const mid = { x: (ball.x + pin.x) / 2, y: (ball.y + pin.y) / 2 };
      const s = this.slopeAt(hole, mid.x, mid.y);
      const line = { x: (pin.x - ball.x) / (d || 1), y: (pin.y - ball.y) / (d || 1) };
      const cross = line.x * s.dir.y - line.y * s.dir.x; // + = slope falls to the right of the line
      let brk = "straight";
      if (s.pct > 0.4) brk = Math.abs(cross) < 0.25 ? (line.x * s.dir.x + line.y * s.dir.y > 0 ? "downhill, straight" : "uphill, straight") : (cross > 0 ? "breaks right" : "breaks left");
      return { dist: d, elev, slopePct: s.pct, breakText: brk, stimp: this.stimp() };
    },

    /** Grid of slope samples covering the green (for the green-reading overlay). */
    grid(hole, step = 1.25) {
      const out = [], g = hole.green, R = g.r - 0.3;
      for (let y = -R; y <= R; y += step) for (let x = -R; x <= R; x += step) {
        if (x * x + y * y > R * R) continue;
        const px = g.x + x, py = g.y + y;
        const s = this.slopeAt(hole, px, py);
        out.push({ x: px, y: py, z: hole.heightAt(px, py), pct: s.pct, dir: s.dir });
      }
      return out;
    },
  };

  Golf.Putting = Putting;
})();
