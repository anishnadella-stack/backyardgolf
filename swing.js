/* ============================================================================
 * SwingSystem — turns player input into a SwingResult:
 *   { power, tempoErr (-1 fast .. +1 slow), pathErr (-1 left .. +1 right),
 *     quality 0..1, overswing, grade, tempoText, pathText }
 *
 * Mode "stick" (default, swing-stick style):
 *   press on the course, drag DOWN to take the club back (distance = power),
 *   then push UP through the starting point. Downswing time = tempo,
 *   sideways drift during the downswing = path.
 * (The old 3-click meter mode was removed; drag-back is the only input.)
 *   click on the line for accuracy.
 *
 * The system is input-agnostic: the game forwards pointer/keyboard events.
 * ==========================================================================*/
(function () {
  const U = Golf.util;
  const S = () => Golf.CONFIG.swing;

  function grade(q, over) { if (over > 0.015) q = Math.min(q, 0.9); return q >= 0.93 ? "Perfect" : q >= 0.8 ? "Great" : q >= 0.6 ? "Good" : "Poor"; }

  const Swing = {
    mode: "stick",
    phase: "idle",          // idle | pending | back | forward | meterPower | meterAcc
    back: 0,                // 0..1.08 backswing amount
    fwd: 0,                 // 0..1 downswing progress
    trail: [],              // stick path, relative px
    putting: false,
    onImpact: null, onCancel: null, onClick: null,
    last: null,

    reset() { this.phase = "idle"; this.back = 0; this.fwd = 0; this.trail = []; },

    // ---------------- stick mode ----------------
    pointerDown(x, y, t) {
      if (this.mode !== "stick" || this.phase !== "idle") return false;
      Object.assign(this, { phase: "pending", x0: x, y0: y, maxY: y, xTop: x, tTop: t, tStart: t, back: 0, fwd: 0, trail: [[0, 0]], maxDx: 0 });
      return true;
    },
    pointerMove(x, y, t, screenH) {
      if (this.phase === "idle" || this.mode !== "stick") return;
      const dx = x - this.x0, dy = y - this.y0;
      this.trail.push([dx, dy]); if (this.trail.length > 400) this.trail.shift();
      const px = Math.max(80, screenH * S().backswingPx);
      if (this.phase === "pending") {
        if (dy > 10) { this.phase = "back"; this.tBack = t; }
        else return;
      }
      if (this.phase === "back") {
        if (y > this.maxY) { this.maxY = y; this.xTop = x; this.tTop = t; }
        this.back = U.clamp((this.maxY - this.y0) / px, 0, S().maxOverswing);
        this.maxDx = Math.max(this.maxDx, Math.abs(dx));
        if (y < this.maxY - 14 && this.back > 0.03) { this.phase = "forward"; this.power = this.back; }
      } else if (this.phase === "forward") {
        const span = Math.max(1, this.maxY - this.y0);
        this.fwd = U.clamp((this.maxY - y) / span, 0, 1);
        if (y <= this.y0 - 4) this._impact(x, y, t);
      }
    },
    pointerUp(x, y, t) {
      if (this.mode !== "stick") return;
      if (this.phase === "pending") {
        this.reset();
        if (Math.hypot(x - this.x0, y - this.y0) < 8 && this.onClick) this.onClick(x, y);
        return;
      }
      // Released during the downswing past the commit point: the swing completes,
      // judged on the motion so far (tempo extrapolated to impact).
      if (this.phase === "forward" && this.fwd >= (S().commitFrac ?? 0.3)) {
        const tEst = this.tTop + (t - this.tTop) / Math.max(this.fwd, 0.05);
        this._impact(x, y, tEst);
        return;
      }
      // Released during the backswing (or too early in the downswing): cancel.
      if (this.phase === "back" || this.phase === "forward") { this.reset(); this.onCancel && this.onCancel(); }
    },

    _impact(x, y, t) {
      const cfg = S();
      let dtDown = (t - this.tTop) / 1000;
      const sc = this.putting ? cfg.puttTempoScale : 1;
      const dif = this.putting ? 1 : Math.max(1, this.difficulty || 1);           // >1 = harder lie/club: tighter windows (never on putts)
      // calibrated players: the timing window is centred on their own natural downswing (same width, so no easier)
      const mid0 = (cfg.tempoIdealLo + cfg.tempoIdealHi) / 2, cal = this.cal || {};
      const shift = !this.putting && cal.tempo ? U.clamp(cal.tempo, 0.12, 0.6) - mid0 : 0, mid = mid0, half = (cfg.tempoIdealHi - cfg.tempoIdealLo) / 2 / (dif * 1.15);   // a touch tighter than before
      const lo = (mid - half * (this.putting ? 1.8 : 1)) * sc, hi = (mid + half * (this.putting ? 1.8 : 1)) * sc;   // putts: forgiving timing
      let tempoErr = 0;
      const dtRaw = dtDown; dtDown -= shift;
      if (dtDown < lo) tempoErr = -U.clamp((lo - dtDown) / ((cfg.tempoIdealLo - cfg.tempoFast) * sc + 0.03), 0, 1);
      else if (dtDown > hi) tempoErr = U.clamp((dtDown - hi) / ((cfg.tempoSlow - cfg.tempoIdealHi) * sc), 0, 1);
      const rawAng = Math.atan2(x - this.xTop, Math.max(1, this.maxY - y));
      const ang = rawAng - (!this.putting && cal.path ? U.clamp(cal.path, -0.12, 0.12) : 0);   // natural hand drift of this player's mouse / trackpad
      let pathErr = 0;
      const tol = this.putting ? cfg.pathTolerance * 1.25 : cfg.pathTolerance / (dif * 1.12);
      if (Math.abs(ang) > tol) pathErr = U.clamp((ang - Math.sign(ang) * tol) / (cfg.pathMax - tol), -1, 1);
      const backDrift = this.maxDx / Math.max(40, this.maxY - this.y0);
      const over = Math.max(0, this.power - 1);
      let quality = 1 - (this.putting ? 0.1 : 0.45) * Math.abs(tempoErr) - 0.5 * Math.abs(pathErr) - 0.25 * U.clamp(backDrift - 0.25, 0, 1) - over * 2 - (dif - 1) * 0.03;
      quality = U.clamp(quality, 0, 1);
      this.finish({ power: this.power, tempoErr, pathErr, quality, overswing: over, downswingTime: dtRaw, rawAng });
    },

    update(dt) {
      // a backswing dragged too slowly is cancelled
      // Full swings: the whole backswing must fit in maxBackswingTime. Putting has its own rule: a slow,
      // controlled take-back is fine — the stroke is only cancelled when it stalls (no progress for
      // puttStallTime) or drags on past puttMaxBackTime. tTop is the last time the backswing grew.
      if (this.phase === "back" && this.tBack) {
        const now = performance.now(), cfg = S();
        const slow = this.putting
          ? now - (this.tTop || this.tBack) > (cfg.puttStallTime || 2.5) * 1000 || now - this.tBack > (cfg.puttMaxBackTime || 6) * 1000
          : now - this.tBack > (cfg.maxBackswingTime || 2) * 1000;
        if (slow) { this.reset(); this.onCancel && this.onCancel("slow"); return; }
      }
    },

    finish(r) {
      r.grade = grade(r.quality, r.overswing || 0);
      // five tempo verdicts; the "Very" ones (red) carry a big hook/slice risk (see shot.js)
      // pressure (career): the tempo wobbles — the stadium pulse gets into your hands
      if (this.pressure > 0.02 && !this.putting) r.tempoErr = U.clamp(r.tempoErr + U.gaussFrom(Math.random) * 0.24 * this.pressure, -1, 1);
      if (r.tempoErr < 0) r.tempoErr *= 0.78;   // quick hands are common with a mouse/trackpad: "Very Fast" needs a genuinely rushed swing
      const te = r.tempoErr;
      r.tempoText = te < -0.6 ? "Very Fast" : te < -0.15 ? "Fast" : te > 0.6 ? "Very Slow" : te > 0.15 ? "Slow" : "Perfect";
      r.pathText = r.pathErr < -0.15 ? "Pulled" : r.pathErr > 0.15 ? "Pushed" : "On line";
      this.last = r;
      this.phase = "idle"; this.fwd = 1;
      this.onImpact && this.onImpact(r);
    },
  };

  Golf.Swing = Swing;
})();
