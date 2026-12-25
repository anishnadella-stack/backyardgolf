/* ============================================================================
 * GameplayUI — all HUD overlays and modals. Reads game state, never runs
 * physics itself. Contextual: the #game element carries ctx-tee /
 * ctx-approach / ctx-bunker / ctx-putt so CSS can show what matters.
 * ==========================================================================*/
(function () {
  const $ = (id) => document.getElementById(id);
  const U = Golf.util, F = Golf.fmt;

  const UI = {
    init(game) {
      this.g = game;
      this.mm = $("minimap"); this.mmx = this.mm.getContext("2d");
      this.wa = $("windArrow").getContext("2d");
      this.spinMini = $("spinMini").getContext("2d");
      this.spinBig = $("spinBig").getContext("2d");

      $("clubPrev").onclick = () => game.cycleClub(-1);
      $("clubNext").onclick = () => game.cycleClub(1);
      $("clubMain").onclick = () => this.showBag();
      $("btnSpin").onclick = () => { const G = game.state; G.shapePinned = $("spinPanel").classList.contains("hidden"); $("spinPanel").classList.toggle("hidden", !G.shapePinned); };
      $("shapeReset").onclick = () => game.resetShape();
      $("btnControls").onclick = () => this.toggleControls();
      // drag (or click) the trajectory marker
      const trajAt = (e) => { const r = $("trajBar").getBoundingClientRect(); const L = game.limits(); game.setShape("height", U.clamp(Math.round((1 - 2 * (e.clientY - r.top) / r.height) * 10) / 10, -L.height, L.height)); };
      $("trajBar").addEventListener("pointerdown", (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); this._trajDrag = true; trajAt(e); });
      $("trajBar").addEventListener("pointermove", (e) => { if (this._trajDrag) trajAt(e); });
      $("trajBar").addEventListener("pointerup", () => (this._trajDrag = false));
      $("btnCard").onclick = () => this.showScorecard();
      $("btnView").onclick = () => game.toggleOverhead();
      $("btnRead").onclick = () => game.toggleGreenRead();
      $("btnReplay").onclick = () => game.replay();
      $("btnMapT").onclick = () => this.toggleMap();
      $("btnSettings").onclick = () => this.showSettings();
      $("btnMenu").onclick = () => game.mainMenu();
      document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => $(b.dataset.close).classList.add("hidden")));

      // drag (or click) the strike dot on the ball
      const spinAt = (e) => {
        const r = $("spinBig").getBoundingClientRect(), R = 70 * 0.8, L = game.limits();
        const x = ((e.clientX - r.left) / r.width) * 170 - 85, y = ((e.clientY - r.top) / r.height) * 170 - 85;
        game.setShape("curve", U.clamp(Math.round((x / R) * 20) / 20, -L.curve, L.curve));
        game.setShape("spin", U.clamp(Math.round((y / R) * 20) / 20, L.top, L.back));
      };
      $("spinBig").addEventListener("pointerdown", (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); this._spinDrag = true; spinAt(e); });
      $("spinBig").addEventListener("pointermove", (e) => { if (this._spinDrag) spinAt(e); });
      $("spinBig").addEventListener("pointerup", () => (this._spinDrag = false));
      $("spinBig").addEventListener("pointercancel", () => (this._spinDrag = false));
      this.mm.addEventListener("pointerdown", (e) => {   // pointer events: mouse, pen and touch alike (no duplicate mouse event after a tap)
        e.preventDefault();
        const r = this.mm.getBoundingClientRect();
        const w = this.mmToWorld(e.clientX - r.left, e.clientY - r.top);
        if (w) { if (game.state.mode === "putting") game.dropBall(w); else game.setTarget(w, true); }
      });
    },

    togglePanel(id) { $(id).classList.toggle("hidden"); },

    // ------------------------------------------------------------------ HUD
    refresh() {
      const g = this.g, G = g.state, H = G.hole; if (!H) return;
      const club = g.club();
      const putt = club.putter;
      const ctx = putt ? "putt" : G.lie === "tee" ? "tee" : G.lie === "bunker" ? "bunker" : "approach";
      const el = $("game"); el.className = `ctx-${ctx}` + (ctx === "bunker" ? " ctx-approach" : "");

      // hole
      $("hHole").textContent = G.hi + 1;
      $("hPar").textContent = `PAR ${H.par}`;
      $("hYds").textContent = `${F.distShort(H.total)} ${F.unit()}`;
      $("hStroke").textContent = Math.min(G.strokes + 1, 99);
      const tp = g.toPar(); const tpe = $("hToPar");
      tpe.textContent = tp === 0 ? "E" : tp > 0 ? `+${tp}` : `${tp}`; tpe.className = "topar " + (tp < 0 ? "under" : tp > 0 ? "over" : "");
      $("hPlayer").textContent = `${G.player} · ${G.course.name}`;

      // environment
      const env = Golf.Env;
      $("eWind").textContent = F.wind(env.wind.mph);
      $("eWindDesc").textContent = env.describe(G.aim);
      this.drawWind();
      const dPin = Math.hypot(H.pin.x - G.ball.x, H.pin.y - G.ball.y);
      $("ePin").textContent = putt || dPin < 30 ? F.small(dPin) : F.dist(dPin);
      $("eElev").textContent = F.elev(H.pin.z - G.ball.z);
      $("eStimp").textContent = `Stimp ${Golf.Putting.stimp().toFixed(1)}`;
      $("eLie").textContent = (Golf.SURFACES[G.lie] || {}).name || G.lie;
      $("eTemp").textContent = (Golf.CONFIG.units === "metric" ? `${Math.round((env.tempF - 32) * 5 / 9)}°C` : `${env.tempF}°F`) + ` · ${env.turfLabel()}`;

      // club
      $("clubName").textContent = club.name;
      const tag = $("clubTag"); tag.textContent = club.type.toUpperCase(); tag.style.background = Golf.Clubs.typeColor(club.type);
      $("clubLoft").textContent = `${club.loft}°`;
      if (putt) { $("clubCarry").textContent = "—"; $("clubTotal").textContent = F.small(G.puttScale || 0); $("clubTraj").textContent = "(100% stroke)"; }
      else {
        const lf = (Golf.SURFACES[G.lie].lie || { speed: 1 }).speed;
        $("clubCarry").textContent = F.distShort(club.stock.carry * (Golf.SHOT_TYPES[G.type].ignoreLie && (Golf.SHOT_TYPES[G.type].ignoreLie === true || Golf.SHOT_TYPES[G.type].ignoreLie === G.lie) ? 1 : lf) * Golf.SHOT_TYPES[G.type].speed ** 1.6);
        $("clubTotal").textContent = F.distShort(club.stock.total * Golf.SHOT_TYPES[G.type].speed ** 1.6);
        $("clubTraj").textContent = Golf.Clubs.trajectoryLabel(club);
      }

      // shot types
      const avail = Golf.Clubs.shotTypesFor(club, G.lie);
      const tc = $("typeCur"); tc.textContent = Golf.SHOT_TYPES[G.type].name; tc.title = Golf.SHOT_TYPES[G.type].desc + "  (Z / X to change)";
      tc.onclick = () => g.cycleType(1);
      void avail;
      const segOn = (id, val) => $(id).querySelectorAll("button").forEach((b) => b.classList.toggle("on", Math.abs(+b.dataset.v - val) < 0.01));

      const curveName = G.shape.curve < -0.7 ? "Hook" : G.shape.curve < -0.05 ? "Draw" : G.shape.curve > 0.7 ? "Slice" : G.shape.curve > 0.05 ? "Fade" : "";
      const spinName = G.shape.spin > 0.05 ? "Backspin" : G.shape.spin < -0.05 ? "Topspin" : "";
      $("spinLbl").textContent = [curveName, spinName].filter(Boolean).join(" · ") || "Stock";
      this.shapePanel(club);
      this.drawSpinBall(this.spinMini, 84, 34);

      // shot info
      $("sLie").textContent = ((Golf.SURFACES[G.lie] || {}).name || "").toUpperCase();
      $("sType").textContent = putt ? "PUTT" : Golf.SHOT_TYPES[G.type].name.toUpperCase();
      this.shotInfo();
      $("btnReplay").style.opacity = G.lastShot ? 1 : 0.35;
      $("btnRead").classList.toggle("on", !!G.greenRead);
      $("btnView").classList.toggle("on", G.view === "target");
      const TO = Golf.Touch && Golf.Touch.on;
      $("swingHint").innerHTML = Golf.Swing.mode !== "stick" ? "<b>Click</b>: start · set power · hit accuracy"
        : TO ? (G.view === "target" ? "<b>Tap</b> to place the target · <b>drag</b> to move it · <b>◎</b> back to the ball"
          : G.shapeMenu ? "<b>Drag</b> on the course: ←→ draw/fade · ↑↓ top/backspin · <b>↻</b> done"
          : putt ? "<b>↓</b> swipe back for length · <b>↑</b> push through · <b>2 fingers</b> camera"
          : "<b>↓</b> swipe back · <b>↑</b> push through · <b>2 fingers</b> camera")
        : (G.view === "target" ? "<b>WASD / arrows</b> move target · <b>Space</b> back to the ball" : putt ? "Drag <b>down</b> for stroke length · push <b>up</b> smoothly · <b>Space</b> read from above" : "Drag <b>down</b> · push <b>up</b> · <b>Space</b> target view · hold <b>Shift</b> shape");
    },

    shotInfo() {
      const g = this.g, G = g.state, P = G.pred, club = g.club();
      const t = G.target;
      if (!t) return;
      const dT = Math.hypot(t.x - G.ball.x, t.y - G.ball.y);
      if (club.putter) {
        $("sTarget").textContent = F.small(dT);
        $("sPlays").textContent = "";
        $("sCarry").textContent = "—";
        $("sTotal").textContent = P && P.puttRoll != null ? F.small(P.puttRoll) : "—";
        $("sPower").textContent = P ? `${Math.round(P.power * 100)}%` : "—";
        const rd = Golf.Putting.read(G.hole, G.ball);
        $("sFoot").textContent = `${F.elev(rd.elev)} · ${rd.breakText} · 100% = ${F.small(G.puttScale)}`;
        return;
      }
      const elev = (t.z - G.ball.z);
      $("sTarget").textContent = F.distShort(dT);
      $("sPlays").textContent = Math.abs(elev) > 1 ? `plays ${F.distShort(dT + elev)}` : "";
      $("sCarry").textContent = P ? F.distShort(P.carry) : "…";
      $("sTotal").textContent = P ? F.distShort(P.total) : "…";
      $("sPower").textContent = P ? `${Math.round(P.power * 100)}%` : "…";
      const shapeTxt = G.shape.curve ? (G.shape.curve < 0 ? "draw" : "fade") : "straight";
      const sl = Golf.Shot.lieSlope(G.hole, G.ball, G.aim);
      const slTxt = Math.abs(sl.alongDeg) >= 1 || Math.abs(sl.sideDeg) >= 1 ? ` · ${[Math.abs(sl.alongDeg) >= 1 ? `${sl.alongDeg > 0 ? "uphill" : "downhill"} ${Math.abs(sl.alongDeg).toFixed(0)}°` : "", Math.abs(sl.sideDeg) >= 1 ? `ball ${sl.sideDeg > 0 ? "above" : "below"} feet ${Math.abs(sl.sideDeg).toFixed(0)}°` : ""].filter(Boolean).join(", ")}` : "";
      $("sFoot").textContent = `${club.name} · ${shapeTxt} · max ${F.distShort(G.maxCarry || 0)}${slTxt} · wind not included`;
    },

    drawWind() {
      const c = this.wa, w = Golf.Env.wind, G = this.g.state;
      c.clearRect(0, 0, 52, 52);
      c.fillStyle = "rgba(255,255,255,.08)"; c.beginPath(); c.arc(26, 26, 24, 0, 7); c.fill();
      if (!w.mph) return;
      const a = w.dir - G.aim; // relative to the view (up = away from player)
      c.save(); c.translate(26, 26); c.rotate(a);
      c.fillStyle = "#7fd3ff"; c.strokeStyle = "#7fd3ff"; c.lineWidth = 4; c.lineCap = "round";
      c.beginPath(); c.moveTo(0, 14); c.lineTo(0, -8); c.stroke();
      c.beginPath(); c.moveTo(0, -18); c.lineTo(9, -6); c.lineTo(-9, -6); c.closePath(); c.fill();
      c.restore();
    },

    drawSpinBall(c, S, R) {
      const G = this.g.state, cx = S / 2, cy = S / 2;
      c.clearRect(0, 0, S, S);
      const gr = c.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R);
      gr.addColorStop(0, "#ffffff"); gr.addColorStop(1, "#b9c4be");
      c.fillStyle = gr; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill();
      c.fillStyle = "rgba(0,0,0,.07)";
      const st = R / 5;
      for (let y = -R; y <= R; y += st) for (let x = -R; x <= R; x += st) if (x * x + y * y < (R - 3) ** 2) { c.beginPath(); c.arc(cx + x + ((y / st) % 2 ? st / 2 : 0), cy + y, R / 22, 0, 7); c.fill(); }
      c.strokeStyle = "rgba(0,0,0,.2)"; c.lineWidth = 1;
      c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
      const px = cx + G.shape.curve * R * 0.8, py = cy + G.shape.spin * R * 0.8;
      c.fillStyle = "#45d483"; c.beginPath(); c.arc(px, py, Math.max(4, R * 0.17), 0, 7); c.fill();
      c.strokeStyle = "#0b3d22"; c.lineWidth = 2; c.stroke();
    },

    // per-frame power / distance meter
    swingFrame() {
      const S = Golf.Swing, G = this.g.state, club = this.g.club();
      // ball in the air / rolling: the meter makes way for a running distance
      const shot = G.lastShot, flying = (G.state === "flight" || G.state === "rest") && shot && shot.start;
      $("hudSwing").classList.toggle("inFlight", !!flying);
      $("game").classList.toggle("flying", !!flying || G.state === "replay");
      const locked = G.view === "target" || (G.mode === "mp" && Golf.Multi.watch);
      $("hudSwing").classList.toggle("locked", !!locked);
      $("hudSwing").dataset.lockMsg = G.view === "target" ? (Golf.Touch && Golf.Touch.on ? "Tap ◎ to return to the ball" : "Press Space to return to address") : locked ? "Waiting for your turn" : "";
      if (flying) {
        const b = Golf.Scene.ball.position, d = Math.hypot(b.x - shot.start.x, b.z - shot.start.y);
        const shortD = shot.putt || d < 30;
        $("liveNum").textContent = shortD ? (Golf.CONFIG.units === "metric" ? (d * Golf.YD).toFixed(1) : Math.round(d * 3)) : F.distShort(d);
        $("liveUnit").textContent = shortD ? (Golf.CONFIG.units === "metric" ? "M" : "FT") : F.unit();
        $("liveDist").classList.remove("hidden");
        return;
      }
      $("liveDist").classList.add("hidden");
      const swinging = S.phase !== "idle";
      const pw = swinging ? S.back : (G.lastSwing && G.state !== "address" ? G.lastSwing.power : 0);
      const pct = (p) => (Math.min(p, 1.08) / 1.08) * 100;
      $("pFill").style.width = `calc(${pct(pw)}% - 6px)`;
      const P = G.pred, z = $("pZone"), lbl = $("pNeedLbl");
      const show = P && P.power != null && G.state === "address";
      if (show) {
        const w = 2.6; // ± % band
        const lo = Math.max(0, P.power - w / 100), hi = Math.min(1.08, P.power + w / 100);
        z.style.display = "block"; z.style.left = `${pct(lo)}%`; z.style.width = `${pct(hi) - pct(lo)}%`;
        const partial = P.power < 0.97 && !club.putter;
        lbl.style.display = partial ? "block" : "none"; lbl.style.left = `${pct(P.power)}%`;
        if (club.putter) lbl.textContent = `${F.small(P.puttRoll || 0)} · ${Math.round(P.power * 100)}%`;
        else lbl.textContent = `${Math.round(P.power * 100)}% · ${Math.round(Golf.Clubs.swingSpeed(club) * Math.pow(P.power, 0.95))} mph`;
      } else { z.style.display = "none"; lbl.style.display = "none"; }
      const live = swinging ? S.back : show ? P.power : pw;
      $("pNum").textContent = club.putter && G.puttScale ? `${Math.round(live * 100)}% · ${F.small(live * G.puttScale)}` : `${Math.round(live * 100)}%`;
      $("pNum").style.color = swinging && show && Math.abs(S.back - P.power) < 0.026 ? "#ffffff" : swinging && S.back > 1 ? "#ff8a7a" : "";
    },

    /** Shift menu: ball with the club/lie limits, trajectory bar, readouts. */
    shapePanel(club) {
      const G = this.g.state, L = Golf.Clubs.shapeLimits(club, G.lie), sh = G.shape;
      const c = this.spinBig, S = 170, R = 70, cx = 85, cy = 85;
      this.drawSpinBall(c, S, R);
      // shade what this club/lie can't do
      c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.clip();
      c.fillStyle = "rgba(10,14,12,.45)";
      const x0 = cx - L.curve * R * 0.8, x1 = cx + L.curve * R * 0.8, y0 = cy + L.top * R * 0.8, y1 = cy + L.back * R * 0.8;
      c.fillRect(0, 0, S, y0); c.fillRect(0, y1, S, S - y1); c.fillRect(0, y0, x0, y1 - y0); c.fillRect(x1, y0, S - x1, y1 - y0);
      c.strokeStyle = "rgba(69,212,131,.8)"; c.setLineDash([4, 3]); c.lineWidth = 1.5; c.strokeRect(x0, y0, x1 - x0, y1 - y0); c.setLineDash([]);
      const thr = Golf.CONFIG.shaping.spinBackThreshold;
      if ((club.type === "iron" || club.type === "wedge") && L.back > thr) {
        const ty = cy + thr * R * 0.8; c.strokeStyle = "rgba(255,211,92,.85)"; c.beginPath(); c.moveTo(x0, ty); c.lineTo(x1, ty); c.stroke();
      }
      c.restore();
      const px = cx + sh.curve * R * 0.8, py = cy + sh.spin * R * 0.8;
      c.fillStyle = "#45d483"; c.beginPath(); c.arc(px, py, 12, 0, 7); c.fill(); c.strokeStyle = "#0b3d22"; c.lineWidth = 2; c.stroke();
      // trajectory bar
      const hz = L.height;
      $("trajZone").style.top = `${(1 - hz) * 50}%`; $("trajZone").style.bottom = `${(1 - hz) * 50}%`;
      $("trajMark").style.top = `${(1 - sh.height) * 50}%`;
      const nm = (v, neg, pos, mid) => Math.abs(v) < 0.05 ? mid : `${v < 0 ? neg : pos} ${Math.abs(v).toFixed(1)}`;
      $("vSpin").textContent = nm(sh.spin, "Top", "Back", "Stock");
      $("vCurve").textContent = nm(sh.curve, "Draw", "Fade", "Straight");
      $("vTraj").textContent = sh.height > 0.25 ? "High" : sh.height < -0.25 ? "Low" : "Standard";
      let sb = "None";
      if (club.type === "iron" || club.type === "wedge") {
        const ex = Math.max(0, sh.spin - thr) / (1 - thr);
        sb = ex <= 0 ? "None (checks)" : ex < 0.35 ? "Light" : ex < 0.7 ? "Medium" : "Strong";
      } else sb = "—";
      $("vBack").textContent = sb;
      const sl = Golf.Shot.lieSlope(G.hole, G.ball, G.aim), lp = [];
      if (Math.abs(sl.alongDeg) >= 0.8) lp.push(`${sl.alongDeg > 0 ? "Uphill" : "Downhill"} ${Math.abs(sl.alongDeg).toFixed(0)}°`);
      if (Math.abs(sl.sideDeg) >= 0.8) lp.push(`Ball ${sl.sideDeg > 0 ? "above" : "below"} feet ${Math.abs(sl.sideDeg).toFixed(0)}°`);
      $("vLie").textContent = lp.length ? lp.join(" · ") : "Flat";
      const lieName = (Golf.SURFACES[G.lie] || {}).name || G.lie;
      $("spinNote").textContent = `${club.name} from the ${lieName.toLowerCase()}: curve up to ±${L.curve.toFixed(2)}, backspin up to ${L.back.toFixed(2)}.` +
        ((club.type === "iron" || club.type === "wedge") ? (L.back > thr ? " Past the gold line the ball spins back." : " Can't spin back from here.") : "");
    },

    toggleControls(force) {
      const p = $("ctrlPanel"), on = force ?? p.classList.contains("hidden");
      if (on) $("ctrlKeys").innerHTML = this.controlsHTML();
      p.classList.toggle("hidden", !on);
      $("btnControls").classList.toggle("on", on);
    },
    controlsHTML() {
      const touchRows = [
        ["Swipe ↓ then ↑", "Swing: the same stick gesture as the mouse — pull down for power, push up through the start point. Tempo and straightness still decide the shot"],
        ["Lift early", "Lifting your finger in the backswing cancels; past ~30% of the downswing it still hits"],
        ["Tap the course", "Put the target there (also the minimap 🗺)"],
        ["◀ ▲ ▼ ▶", "Hold to move the target (▲ stops at the club's max carry)"],
        ["◎", "Bird's-eye target view: tap to place the target, drag to move it"],
        ["‹ › and the club card", "Change club / open the bag · tap the shot-type bar to cycle"],
        ["↻ Shape", "Then drag on the course: ←→ draw/fade, ↑↓ top/backspin (height: the bar in the panel)"],
        ["Two fingers", "Drag = look around · pinch = zoom · ⌖ resets the camera"],
        ["∿ Practice", "Practice swings (feedback only, no ball)"],
        ["◷ Calibrate", "Eight relaxed swipes tune the timing window to your thumb"],
        ["⚑ / ◌", "On the green: flagstick · hold for a one-time putt preview"],
        ["Tap during flight", "Fast-forward / skip the flyover"],
        ["▤ ▦ ⟲ ⚙ ☰", "Scorecard · green read · replay · settings · menu (pause)"],
      ];
      if (Golf.Touch && Golf.Touch.on) return touchRows.map(([k, v]) => `<kbd>${k}</kbd><span>${v}</span>`).join("");
      const rows = [
        ["Drag ↓ then ↑", "Swing: pull back for power, push up through the start point"],
        ["Release early", "Let go in the backswing to cancel. Past ~30% of the downswing it still hits"],
        ["Space", "Bird's-eye target view (Space / Enter / Esc to return)"],
        ["W A S D / arrows", "Move your landing target (aim + power update; W stops at the club's max carry)"],
        ["Click course", "Set target directly (also the minimap)"],
        ["Hold Shift", "Shot shape: S higher / W lower · ↑↓ top/backspin · ←→ draw/fade"],
        ["E / Q", "Club up (longer) / club down (shorter)"],
        ["Z / X", "Previous / next shot type"],
        ["C", "Practice swing mode on/off (feedback only, no ball)"],
        ["1 – 4", "Preview a relief option after a penalty · Enter confirm · Esc back"],
        ["G", "Green-reading grid (auto on when putting)"],
        ["R", "Reset shot settings to stock (replay: ⟲ button)"],
        ["Shift + left-drag", "Left/right = draw/fade, down = backspin, up = topspin"],
        ["Shift + right-drag", "Up = lower flight, down = higher"],
        ["Shape panel", "Drag the dot on the ball or the height marker"],
        ["T", "Multiplayer chat (Enter sends, Esc closes)"],
        ["Hold Shift", "Shows the lie grid around your ball (slope is not auto-adjusted)"],
        ["Right-drag · wheel", "Look around · zoom"],
        ["Tab", "Scorecard"],
        ["Space / click", "Skip flyover, fast-forward ball"],
        ["H", "Show / hide this panel"],
      ];
      return rows.map(([k, v]) => `<kbd>${k}</kbd><span>${v}</span>`).join("");
    },

    grade(sw) {
      const el = $("swingGrade");
      el.className = "show g-" + sw.grade;
      el.innerHTML = `${sw.grade.toUpperCase()}<span class="sub">Tempo ${sw.tempoText} · ${sw.pathText}</span>`;
      clearTimeout(this._gt); this._gt = setTimeout(() => el.classList.remove("show"), 3200);
    },

    // ------------------------------------------------------------------ labels
    labels() {
      const g = this.g, G = g.state, H = G.hole, sc = Golf.Scene; if (!H) return;
      if ((this._lblN = (this._lblN || 0) + 1) % 2 && G.state !== "address") return;   // half-rate while the ball's in the air
      const pin = sc.project({ x: H.pin.x, y: H.pin.y, z: H.pin.z + 2.7 });
      const lp = $("lblPin");
      const dPin = Math.hypot(H.pin.x - G.ball.x, H.pin.y - G.ball.y);
      lp.style.display = pin.visible && G.state !== "intro" ? "flex" : "none";
      lp.style.left = pin.x + "px"; lp.style.top = pin.y + "px";
      let lbl = dPin < 30 ? F.small(dPin) : F.dist(dPin);
      if (g.club().putter) {   // putting: distance + rise/fall to the cup, e.g. "20 ft ▼2 in"
        const dz = (H.pin.z - G.ball.z) * 36;   // inches
        if (Golf.CONFIG.units === "metric") lbl += ` ${dz >= 0 ? "▲" : "▼"}${Math.abs(dz * 2.54).toFixed(0)} cm`;
        else if (Math.abs(dz) < 0.5) lbl += " · level";
        else lbl += Math.abs(dz) < 12 ? ` ${dz >= 0 ? "▲" : "▼"}${Math.abs(Math.round(dz))} in` : ` ${dz >= 0 ? "▲" : "▼"}${(Math.abs(dz) / 12).toFixed(1)} ft`;
      }
      lp.querySelector("b").textContent = lbl;
      const lt = $("lblTarget");
      const showT = G.state === "address" && G.target && !g.club().putter;
      if (showT) {
        const p = sc.project({ x: G.target.x, y: G.target.y, z: G.target.z + 1.2 });
        lt.style.display = p.visible ? "block" : "none";
        lt.style.left = p.x + "px"; lt.style.top = p.y + "px";
        const d = Math.hypot(G.target.x - G.ball.x, G.target.y - G.ball.y);
        const el = G.target.z - G.ball.z;
        lt.querySelector("b").textContent = `${F.distShort(d)} ${F.unit()}`;
        lt.querySelector("small").textContent = Math.abs(el) > 0.7 ? `${F.elev(el)}` : "";
        if (Math.hypot(p.x - pin.x, p.y - pin.y) < 70) lp.style.top = (Math.min(pin.y, p.y) - 46) + "px";
      } else lt.style.display = "none";
    },

    // ------------------------------------------------------------------ minimap
    minimap() {
      const g = this.g, G = g.state, H = G.hole; if (!H || !H.texture) return;
      const c = this.mmx, W = this.mm.width, Hh = this.mm.height, gr = H.grid;
      // fit the playing corridor (not the full scenery bounds)
      const pad = H.w / 2 + H.roughW + 8;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of H.pts) { minX = Math.min(minX, p.x - pad); maxX = Math.max(maxX, p.x + pad); minY = Math.min(minY, p.y - pad); maxY = Math.max(maxY, p.y + pad); }
      const s = Math.min(W / (maxX - minX), Hh / (maxY - minY));
      const ox = (W - (maxX - minX) * s) / 2 - minX * s, oy = (Hh - (maxY - minY) * s) / 2 - minY * s;
      this._mm = { s, ox, oy };
      c.clearRect(0, 0, W, Hh);
      const tex = H.texture;
      c.drawImage(tex.canvas, ox + gr.minX * s, oy + gr.minY * s, (gr.maxX - gr.minX) * s, (gr.maxY - gr.minY) * s);
      const P = (p) => [ox + p.x * s, oy + p.y * s];
      c.fillStyle = "rgba(10,40,20,.55)";
      for (const t of H.trees) { const [x, y] = P(t); c.beginPath(); c.arc(x, y, Math.max(1, t.r * s), 0, 7); c.fill(); }
      const [bx, by] = P(G.ball);
      if (G.target) {
        const [tx, ty] = P(G.target);
        c.strokeStyle = "rgba(255,255,255,.85)"; c.setLineDash([3, 3]); c.lineWidth = 1.2; c.beginPath(); c.moveTo(bx, by); c.lineTo(tx, ty); c.stroke(); c.setLineDash([]);
        c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.beginPath(); c.arc(tx, ty, 4, 0, 7); c.stroke();
      }
      const d = null;
      if (d) {
        const [dx, dy] = P({ x: d.cx, y: d.cy });
        c.fillStyle = "rgba(70,180,255,.35)"; c.strokeStyle = "#46b4ff"; c.beginPath(); c.ellipse(dx, dy, Math.max(2, d.b * s), Math.max(2, d.a * s), d.ang, 0, 7); c.fill(); c.stroke();
      }
      if (G.lastShot && G.lastShot.frames) {
        c.strokeStyle = "#46b4ff"; c.lineWidth = 1.5; c.beginPath();
        G.lastShot.frames.forEach((f, i) => { const [x, y] = P(f); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke();
      }
      const [px, py] = P(H.pin);
      c.fillStyle = "#e53935"; c.beginPath(); c.arc(px, py, 3, 0, 7); c.fill();
      c.fillStyle = "#fff"; c.strokeStyle = "#111"; c.lineWidth = 1; c.beginPath(); c.arc(bx, by, 3.2, 0, 7); c.fill(); c.stroke();
    },
    mmToWorld(px, py) { const m = this._mm; if (!m) return null; const x = (px - m.ox) / m.s, y = (py - m.oy) / m.s; return { x, y, z: this.g.state.hole.heightAt(x, y) }; },

    // ------------------------------------------------------------------ result
    result(info) {
      $("result").classList.add("hidden"); return; // shot result card retired — see swingDial
      const r = $("result");
      if (!info) { r.classList.add("hidden"); return; }
      const rows = info.rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("");
      r.innerHTML = `<h4>${info.title}</h4><div class="rsub">${info.sub}</div><table>${rows}</table>${info.why ? `<div class="why">${info.why}</div>` : ""}`;
      r.classList.remove("hidden");
    },

    /** Side dial: swing path trace + tempo verdict (PERFECT / FAST / SLOW). */
    swingDial(sw, trail, practice) {
      $("dialWrap").classList.remove("hidden");
      const cv = $("swingDial"), c = cv.getContext("2d"), S = cv.width, cx = S / 2, cy = S / 2 + 4, R = S / 2 - 10;
      c.clearRect(0, 0, S, S);
      // dark dial
      c.fillStyle = "rgba(40,44,46,.95)"; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill();
      c.fillStyle = "rgba(26,29,31,.96)"; c.beginPath(); c.arc(cx, cy, R * 0.78, 0, 7); c.fill();
      // tempo arc across the top with the white "perfect" box at 12 o'clock
      const a0 = -Math.PI * 0.86, a1 = -Math.PI * 0.14, Ra = R - 5;
      c.lineWidth = 10; c.strokeStyle = "rgba(70,74,76,.95)"; c.beginPath(); c.arc(cx, cy, Ra, a0, a1); c.stroke();
      c.fillStyle = "#ffffff"; c.fillRect(cx - 5, cy - Ra - 7, 10, 14);
      c.fillStyle = "#1f2224"; c.fillRect(cx - 2, cy - Ra - 4, 4, 8);
      // where the tempo landed: a white tick on the arc (left = fast, right = slow)
      const ta = -Math.PI / 2 + U.clamp(sw.tempoErr, -1, 1) * Math.PI * 0.36;
      c.strokeStyle = "#ffffff"; c.lineWidth = 3; c.beginPath();
      c.moveTo(cx + Math.cos(ta) * (Ra - 8), cy + Math.sin(ta) * (Ra - 8)); c.lineTo(cx + Math.cos(ta) * (Ra + 9), cy + Math.sin(ta) * (Ra + 9)); c.stroke();
      // guide lane + the stick path in blue (straight down the middle = on line)
      const top = cy - R * 0.62, bot = cy + R * 0.82;
      c.fillStyle = "rgba(255,255,255,.07)"; c.fillRect(cx - 9, top, 18, bot - top);
      c.fillStyle = "rgba(255,255,255,.9)"; c.fillRect(cx - 3, bot - 4, 6, 4);
      if (trail && trail.length > 2) {
        const ys = trail.map((p) => p[1]), ymin = Math.min(...ys), ymax = Math.max(...ys), span = Math.max(30, ymax - ymin);
        const k = (bot - top) / span, kx = k * 0.9;
        c.strokeStyle = practice ? "#7fe0a3" : "#2f8cff"; c.lineWidth = 4; c.lineCap = "round"; c.lineJoin = "round"; c.beginPath();
        trail.forEach((p, i) => { const x = U.clamp(cx + p[0] * kx, cx - R * 0.7, cx + R * 0.7), y = top + (p[1] - ymin) * k; i ? c.lineTo(x, y) : c.moveTo(x, y); });
        c.stroke();
      } else { c.strokeStyle = "#2f8cff"; c.lineWidth = 4; c.beginPath(); c.moveTo(cx, top); c.lineTo(cx, bot); c.stroke(); }
      const t = sw.tempoText || (sw.tempoErr < -0.15 ? "Fast" : sw.tempoErr > 0.15 ? "Slow" : "Perfect");
      const el = $("dialTempo"); el.textContent = t; el.className = "t-" + t.toLowerCase().replace(" ", "");
      $("dialPath").textContent = (practice ? "Practice · " : "") + sw.pathText + (sw.overswing > 0.015 ? " · overswing" : "");
    },

    /** TV-style lower third (cutaways). */
    lowerThird(html) {
      let el = $("lowerThird"); if (!el) { el = document.createElement("div"); el.id = "lowerThird"; el.className = "hidden"; $("game").appendChild(el); el.onclick = () => Golf.Game.endCutaway(); }
      if (!html) { el.classList.add("hidden"); return; }
      el.innerHTML = `<div class="ltBar"></div><div class="ltTxt">${html}</div><div class="ltSkip">${Golf.Touch && Golf.Touch.on ? "Tap to skip" : "Space to skip"}</div>`; el.classList.remove("hidden");
    },
    holeOutBanner(text) { const el = $("holeOut"); if (!text) { el.classList.add("hidden"); return; } el.querySelector("b").textContent = text; el.classList.remove("hidden"); },

    /** Calibration progress pill (8 dots) above the swing meter. */
    calibHud(c) {
      let el = $("calibHud");
      if (!c) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement("div"); el.id = "calibHud"; document.body.appendChild(el); }
      const ts = c.swings.map((s) => Math.round(s.t * 1000));
      el.innerHTML = `<b>SWING CALIBRATION</b> <span>${Array.from({ length: c.need }, (_, i) => `<i class="${i < c.swings.length ? "on" : ""}"></i>`).join("")}</span>
        <small>${ts.length ? "last downswing " + ts[ts.length - 1] + " ms" : "full, relaxed swings"} · ${Golf.Touch && Golf.Touch.on ? "◷ to stop" : "Esc to stop"}</small>`;
    },
    practiceBadge(on) { $("practiceBadge").classList.toggle("hidden", !on); },

    relief(title, sub, opts, onPick) {
      const p = $("reliefPanel");
      if (!title) { p.classList.add("hidden"); return; }
      p.classList.remove("preview");
      const cls = /Red/.test(title) ? "pen-red" : /Yellow/.test(title) ? "pen-yellow" : "pen-white";
      p.innerHTML = `<h3 class="${cls}">${title}</h3><div class="rsub">${sub}</div>` + opts.map((o, i) =>
        `<button class="rel" data-i="${i}"><kbd>${i + 1}</kbd><div><b>${o.label}</b><span>${o.desc}<br>${F.dist(o.toPin)} to pin · ${o.lieName}</span></div><em>+${o.strokes}</em></button>`).join("") + ``;
      p.classList.remove("hidden");
      p.querySelectorAll(".rel").forEach((b) => (b.onclick = () => onPick(+b.dataset.i)));
    },

    reliefPreview(o, toPin, onDecide) {
      const p = $("reliefPanel");
      p.classList.add("preview");
      p.innerHTML = `<h3>${o.label} <em style="color:#ff8a7a;font-style:normal">+${o.strokes}</em></h3>
        <div class="rsub">Your next shot: ${F.dist(toPin)} to the pin from the ${((Golf.SURFACES[o.pos.lie] || {}).name || o.pos.lie).toLowerCase()}.</div>
        <div class="prevBtns"><button class="ok" id="relOk">Select${Golf.Touch && Golf.Touch.on ? "" : " (Enter)"}</button><button class="back" id="relBack">Back to options${Golf.Touch && Golf.Touch.on ? "" : " (Esc)"}</button></div>`;
      p.classList.remove("hidden");
      $("relOk").onclick = () => onDecide(true); $("relBack").onclick = () => onDecide(false);
    },

    toast(msg, ms = 2400) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove("show"), ms); },

    debug(text) { const d = $("debug"); if (text == null) d.classList.add("hidden"); else { d.classList.remove("hidden"); d.textContent = text; } },

    // ------------------------------------------------------------------ modals
    modal(html, home) { document.body.classList.toggle("atHome", !!home); if (!this._attractKeep) document.body.classList.remove("attractOn"); this._attractKeep = false; $("modal").innerHTML = html; $("overlay").classList.remove("hidden"); },
    close() { $("overlay").classList.add("hidden"); document.body.classList.remove("atHome"); },
    isOpen() { return !$("overlay").classList.contains("hidden"); },

    showCourses(canResume) {
      const card = (c) => {
        const i = COURSES.indexOf(c), par = c.holes.reduce((a, h) => a + h.par, 0);
        const yds = Golf.Course.teePlan(c, "tips").total;
        if (c.fantasy) return `<div class="ccard fcard" data-i="${i}" style="background:${this.fantasyBg(c)}">
          <div class="flogo">${this.courseLogo(c, 64)}</div>
          <div class="ftxt"><span class="feat fan">FANTASY</span><h3>${c.name}</h3><div class="floc">${c.location}</div>
          <div class="meta">${c.holes.length} holes · Par ${par} · ${F.dist(yds)}</div><div class="ftag">${c.tag}</div></div></div>`;
        return `<div class="ccard" data-i="${i}" style="background:linear-gradient(135deg, ${c.theme.fairway}, ${c.theme.oob})">
          ${c.featured ? '<span class="feat">FEATURED</span>' : ""}
          <h3>${c.name}</h3><div class="meta">${c.holes.length} holes · Par ${par} · ${F.dist(yds)}</div></div>`;
      };
      const std = COURSES.filter((c) => !c.fantasy && c.holes.length === 18), fan = COURSES.filter((c) => c.fantasy);
      // fantasy courses are Quick Play only: never offered when setting up an online game
      const fanHtml = this._mpSetup || !fan.length ? "" : `<div class="cSec fanSec"><h3>Fantasy Courses <small>Quick Play only · original, extreme layouts</small></h3><div class="courses fcourses">${fan.map(card).join("")}</div></div>`;
      this.modal(`<h2>Choose a course</h2>${fanHtml}
        <div class="cSec"><h3>Standard Courses <small>${std.length} championship 18-hole layouts</small></h3><div class="courses">${std.map(card).join("")}</div></div>
        <div class="btns"><button class="btn alt" id="mBackHome">Back</button></div>`, true);
      document.querySelectorAll(".ccard").forEach((el) => (el.onclick = () => this.showSetup(+el.dataset.i, canResume)));
      $("mBackHome").onclick = () => (this._mpSetup ? Golf.Multi.showMenu() : this.showHome());
    },
    /** v31: a light loading veil for the one heavy moment (building the first hole), so the page never looks frozen. */
    withLoading(text, fn) {
      let v = $("loadVeil"); if (!v) { v = document.createElement("div"); v.id = "loadVeil"; v.innerHTML = '<div class="lvSpin"></div><b></b>'; document.body.appendChild(v); }
      v.querySelector("b").textContent = text; v.classList.add("on");
      requestAnimationFrame(() => setTimeout(() => { try { fn(); } finally { setTimeout(() => v.classList.remove("on"), 120); } }, 30));
    },
    fantasyBg(c) {
      return { volcanic: "linear-gradient(135deg,#0f2a2e 0%,#1b1714 55%,#3a1d10 100%)", alpine: "linear-gradient(160deg,#cfe6ff 0%,#3a5a7a 45%,#13233a 100%)",
        futuredesert: "linear-gradient(150deg,#2a0f3a 0%,#b0502a 55%,#f2a650 100%)" }[c.theme.fantasy] || "#222";
    },
    /** Course emblem (SVG) for the fantasy courses: a ring with the course's motif and initials. */
    courseLogo(c, size = 64) {
      const L = c.logo || { bg: "#111", ring: "#fff", fg: "#fff", mark: "flag" };
      const mark = {
        volcano: `<path d="M14 46 L27 24 L31 27 L35 22 L50 46 Z" fill="${L.fg}"/><path d="M27 24 L31 27 L35 22 L33 20 L29 21 Z" fill="#ff6a2a"/><circle cx="36" cy="14" r="3" fill="${L.fg}" opacity=".5"/><circle cx="40" cy="9" r="2.2" fill="${L.fg}" opacity=".35"/><path d="M10 50 Q32 44 54 50" stroke="${L.ring}" stroke-width="2.5" fill="none"/>`,
        peak: `<path d="M10 46 L24 22 L30 30 L38 16 L54 46 Z" fill="${L.fg}"/><path d="M38 16 L33 25 L37 23 L40 26 L43 22 Z" fill="${L.ring}"/><path d="M24 22 L21 28 L25 27 L27 29 Z" fill="${L.ring}"/>`,
        ring: `<ellipse cx="32" cy="24" rx="15" ry="5" stroke="${L.ring}" stroke-width="2.5" fill="none"/><path d="M14 47 Q20 36 26 40 Q32 30 40 38 Q46 33 52 47 Z" fill="${L.fg}"/><rect x="30" y="26" width="4" height="15" fill="${L.ring}"/>`,
        flag: `<path d="M30 14 V46" stroke="${L.fg}" stroke-width="2"/><path d="M31 14 L44 19 L31 24 Z" fill="${L.ring}"/>`,
      }[L.mark];
      const ini = c.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
      return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-label="${c.name} logo"><circle cx="32" cy="32" r="30" fill="${L.bg}" stroke="${L.ring}" stroke-width="2.5"/>${mark}<text x="32" y="58" text-anchor="middle" font-size="7" font-weight="800" letter-spacing="1.5" fill="${L.fg}">${ini}</text></svg>`;
    },

    // ---------------------------------------------------------------- main menu
    showHome() {
      this._attractKeep = true; document.body.classList.add("attractOn"); this.g.state.attractPending = true;
      this.modal(`<div class="home"><div class="homeTag">THE TOUR IS CALLING</div><div class="logo">BACKYARD<span>GOLF</span></div><div id="verTag">v${Golf.VERSION}</div>
        <div class="homeBtns">
          <button class="hbtn" id="hPlay">Quick Play</button>
          <button class="hbtn" id="hMulti">Multiplayer</button>
          <button class="hbtn" id="hCareer">Career</button>
          <button class="hbtn" id="hPractice">Practice</button>
          <button class="hbtn" id="hArcade">Arcade</button>
          <button class="hbtn" id="hSettings">Settings</button>
        </div></div>`, true);
      $("hPlay").onclick = () => { this._mpSetup = false; this.showCourses(); };
      $("hMulti").onclick = () => Golf.Multi.showMenu();
      $("hCareer").onclick = () => Golf.Career.showSlots();
      this.accountChip();
      $("hPractice").onclick = () => this.showPractice();
      $("hSettings").onclick = () => this.showSettingsHub(false);
      const ar = $("hArcade"); if (ar) ar.onclick = () => Golf.Career.arcadeHub("free");
      if (Golf.Tutorial && Golf.Tutorial.shouldOffer()) setTimeout(() => { if (document.querySelector("#modal .home")) Golf.Tutorial.offer(); }, 700);
      let cap = $("attractCap"); if (!cap) { cap = document.createElement("div"); cap.id = "attractCap"; $("overlay").appendChild(cap); }
    },
    /** Small "signed in as" line on the home screen. */
    accountChip() {
      const host = document.querySelector(".home"); if (!host) return;
      let el = $("acctChip"); if (!el) { el = document.createElement("div"); el.id = "acctChip"; host.appendChild(el); }
      const N = Golf.Net;
      el.innerHTML = N.online ? `Signed in as <b>${N.user.name.replace(/</g, "&lt;")}</b> · <a href="#" id="acctLink">Account</a>` : `Offline · <a href="#" id="acctLink">Sign in</a>`;
      $("acctLink").onclick = (e) => { e.preventDefault(); N.online ? Golf.Online.showAccount(false) : Golf.Online.showSignIn(); };
    },
    /** In-round pause menu (the course stays behind it; Quit goes to the home screen). */
    showPause() {
      const G = this.g.state, practice = G.mode === "range" || G.mode === "putting";
      this.modal(`<h2>Paused</h2><div class="homeBtns col">
          <button class="hbtn" id="pResume">Resume</button>
          ${practice ? "" : '<button class="hbtn" id="pCard">Scorecard</button>'}
          <button class="hbtn" id="pSettings">Settings</button>
          <button class="hbtn" id="pCalib">Calibrate swing timing${this.g.prefs.swingCal ? " ✓" : ""}</button>
          <button class="hbtn danger" id="pQuit">${practice ? "Leave practice" : G.mode === "mp" ? "Leave game" : "Quit round"}</button>
        </div>`);
      $("pResume").onclick = () => this.close();
      if (!practice) $("pCard").onclick = () => { this.close(); this.showScorecard(); };
      $("pSettings").onclick = () => this.showSettingsHub(true);
      $("pCalib").onclick = () => { this.close(); this.g.startCalibration(); };
      $("pQuit").onclick = () => this.g.quitToHome();
    },

    /** Plain-language guide: swing meter, shot types, rules, career. */
    showHowTo(back, home) {
      const sec = (t, body) => `<div class="howSec"><h3>${t}</h3>${body}</div>`;
      this.modal(`<h2>How to play</h2>
        ${sec("The swing", `<p>Drag <b>down</b> to take the club back and push <b>up</b> to swing through. How far back sets power; the speed of the downswing sets <b>tempo</b>: <span style="color:#2e9b57">Perfect</span>, <span style="color:#e08a1e">Fast / Slow</span>, or <span style="color:#d32f2f">Very Fast / Very Slow</span> — the red ones carry a big hook or slice risk. Swinging straight up keeps the path on line.</p>`)}
        ${sec("Shot types & shaping", `<p>Cycle shot types (Normal, Punch, Stinger, Flop, Chip, Splash…). Hold <b>Shift</b> to shape: draw/fade and height, and drag the strike dot for spin. Chips never spin back — at most they check and stop.</p>`)}
        ${sec("Reading the course", `<p><b>Space</b> shows the landing zone (you can't swing in that view). The green read shows the slope; two-tier greens have a real step between levels.</p>`)}
        ${sec("Penalties", `<p>Water uses real relief: stroke and distance, back-on-the-line, drop zones and — for red penalty areas — lateral relief within two club-lengths of where the ball crossed the <b>red line</b>, always on a hittable spot.</p>`)}
        ${sec("Career", `<p>Create a pro, climb from the Mini Tour or Korn Ferry Tour to the PGA Tour. Each week: practice round (course knowledge), then four rounds — <b>Play it out</b>, <b>Key moments</b> or <b>Sim</b>. Sunday's back nine is played by hand unless you sim the round. The <b>pressure</b> meter tightens the perfect window, wobbles your tempo and can make spin shots come off spinless; composure and a good caddie soften it. Prize money buys equipment that actually changes the numbers (in Career only), and pays your coach, caddie and manager.</p>`)}
        <div class="btns"><button class="btn alt" id="howBack">Back</button></div>`, home);
      $("howBack").onclick = back;
    },
    showPractice() {
      this.modal(`<h2>Practice</h2>
        <div class="homeBtns">
          <button class="hbtn" id="pRange"><b>Course range</b><small>Grass tee, flags at real yardages</small></button>
          <button class="hbtn" id="pTop"><b>Topgolf</b><small>Hitting bays, glowing target rings, points</small></button>
          <button class="hbtn" id="pTpi"><b>Titleist Performance Institute</b><small>Pristine turf, full launch-monitor read-out</small></button>
          <button class="hbtn" id="pGreen"><b>Putting Green</b><small>Six cups, read the slopes</small></button>
          <button class="hbtn" id="pTut"><b>Interactive tutorial</b><small>Try every control on a practice hole</small></button>
        </div><div class="btns"><button class="btn alt" id="mBackHome">Back</button></div>`, true);
      $("pRange").onclick = () => this.g.startPractice("range", "course");
      $("pTop").onclick = () => this.g.startPractice("range", "topgolf");
      $("pTpi").onclick = () => this.g.startPractice("range", "tpi");
      $("pGreen").onclick = () => this.g.startPractice("putting");
      $("pTut").onclick = () => Golf.Tutorial.start();
      $("mBackHome").onclick = () => this.showHome();
    },
    /** inRound: opened from the pause menu (course behind) vs from the home screen. */
    showGraphics(inRound) {
      const g = this.g, cur = () => ({ quality: g.prefs.quality || "standard", ...(g.prefs.gfx || {}) });
      const row = (label, key, opts) => `<div class="setupRow"><div class="lbl">${label}</div><div class="opts">${opts.map(([v, t]) => `<button class="opt" data-gk="${key}" data-gv="${v}">${t}</button>`).join("")}</div></div>`;
      this.modal(`<h2>Graphics</h2>
        ${row("QUALITY", "quality", [["low", "Low"], ["standard", "Medium"], ["high", "High"], ["ultra", "Ultra"]])}
        ${row("TIME OF DAY", "tod", Golf.Scene.TOD_LIST.map(([k, t]) => [k, t.name]))}
        ${row("SHADOWS", "shadows", [["auto", "Auto"], ["off", "Off"], ["medium", "Medium"], ["high", "High"], ["ultra", "Ultra"]])}
        ${row("RESOLUTION", "res", [["auto", "Auto"], ["0.75", "75%"], ["1", "100%"], ["1.5", "150%"]])}
        ${row("ANTI-ALIASING", "aa", [["on", "On"], ["off", "Off"]])}
        <div class="msub">Anti-aliasing changes apply the next time the game loads.</div>
        <div class="btns"><button class="btn alt" id="gBack">Back</button></div>`, !inRound);
      const paint = () => { const c = cur(); document.querySelectorAll("[data-gk]").forEach((b) => b.classList.toggle("on", String(c[b.dataset.gk] ?? (b.dataset.gk === "aa" ? "on" : b.dataset.gk === "tod" ? "afternoon" : "auto")) === b.dataset.gv)); };
      document.querySelectorAll("[data-gk]").forEach((b) => (b.onclick = () => {
        const k = b.dataset.gk, val = b.dataset.gv;
        if (k === "quality") g.savePrefs({ quality: val }); else g.savePrefs({ gfx: { ...(g.prefs.gfx || {}), [k]: val } });
        Golf.Scene.setGraphics(k === "quality" ? { quality: val } : { [k]: val });
        paint();
      }));
      paint();
      $("gBack").onclick = () => this.showSettingsHub(inRound);
    },

    showSettingsHub(inRound) {
      const back = () => (inRound ? this.showPause() : this.showHome());
      const sub = (fn) => (inRound ? fn : fn);
      this.modal(`<h2>Settings</h2>
        <div class="homeBtns">
          <button class="hbtn" id="sControls">Controls</button>
          <button class="hbtn" id="sCustom">Customize</button>
          <button class="hbtn" id="sGame">Gameplay</button>
          <button class="hbtn" id="sAcct">Account &amp; stats</button>
          <button class="hbtn" id="sTut">Interactive tutorial</button>
        </div>
        <div class="homeBtns"><button class="hbtn" id="sGfx">Graphics</button><button class="hbtn" id="sHow">How to play</button><button class="hbtn" id="sAnn">Announcer: ${this.g.prefs.announcer === false ? "Off" : "On"}</button></div>
        <div class="btns"><button class="btn alt" id="mBackHome">Back</button></div>`, !inRound);
      void sub;
      $("sGfx").onclick = () => this.showGraphics(inRound);
      $("sAnn").onclick = () => { const on = this.g.prefs.announcer === false; this.g.savePrefs({ announcer: on }); $("sAnn").textContent = `Announcer: ${on ? "On" : "Off"}`; if (on) Golf.Announcer.say("Welcome to the broadcast.", 2); else speechSynthesis && speechSynthesis.cancel(); };
      $("sHow").onclick = () => this.showHowTo(() => this.showSettingsHub(inRound), !inRound);
      $("sControls").onclick = () => this.showHelp(true, false, () => this.showSettingsHub(inRound), !inRound);
      $("sCustom").onclick = () => this.showCustomize(inRound);
      $("sGame").onclick = () => this.showSettings(true, false, () => this.showSettingsHub(inRound), !inRound);
      $("sAcct").onclick = () => Golf.Online.showAccount(inRound);
      $("sTut").onclick = () => Golf.Tutorial.start();
      $("mBackHome").onclick = back;
    },

    // ---------------------------------------------------------------- customize: player, swing, bag
    showCustomize(canResume, tab = "player", onDone) {
      if (onDone) this._custDone = onDone; else if (tab === "player" && !this._custKeep) this._custDone = null;
      this._custKeep = false;
      const g = this.g, Gf = Golf.Golfer, L = { ...Gf.look };
      const skins = ["#f1d3bd", "#e0b393", "#c4916c", "#9a6b48", "#6e4a31", "#4a3122"];
      const tabs = `<div class="opts tabs"><button class="opt" data-tab="player">Player</button><button class="opt" data-tab="swing">Swing</button><button class="opt" data-tab="bag">Bag</button></div>`;
      let body = "";
      if (tab === "player") {
        const col = (id, label, v) => `<div><label>${label}</label><input type="color" id="${id}" value="${v}"></div>`;
        body = `<div class="settings">
          <div><label>Skin tone</label><div class="opts">${skins.map((s) => `<button class="sw" data-skin="${s}" style="background:${s}"></button>`).join("")}</div></div>
          ${col("cShirt", "Shirt", L.shirt)}${col("cPants", "Trousers / skirt", L.pants)}
          <div><label>Headwear</label><div class="opts"><button class="opt" data-hat="cap">Cap</button><button class="opt" data-hat="visor">Visor</button><button class="opt" data-hat="none">None</button></div></div>
          ${col("cHat", "Hat colour", L.hatColor)}${col("cShoes", "Shoes", L.shoes)}${col("cHair", "Hair", L.hair)}
          <div><label>Hair</label><div class="opts">${["short", "buzz", "curly", "shaggy", "long", "bald"].map((h) => `<button class="opt mini" data-hs="${h}">${h}</button>`).join("")}</div></div>
          <div><label>Facial hair</label><div class="opts">${[["none", "Clean"], ["stubble", "Stubble"], ["beard", "Beard"], ["full", "Full beard"], ["mustache", "Moustache"]].map(([k, n]) => `<button class="opt mini" data-bd="${k}">${n}</button>`).join("")}</div></div>
          <div><label>Shirt pattern</label><div class="opts">${[["solid", "Solid"], ["stripes", "Stripes"], ["pinstripe", "Pinstripe"], ["block", "Chest band"], ["dots", "Dots"]].map(([k, n]) => `<button class="opt mini" data-pat="${k}">${n}</button>`).join("")}</div></div>
          ${col("cStripe", "Pattern colour", L.stripe || "#1d2b45")}
          <div><label>Sunglasses</label><div class="opts"><button class="opt mini" data-gl="1">On</button><button class="opt mini" data-gl="0">Off</button></div></div>
          <div><label>Height <small id="bhV"></small></label><input type="range" id="bH" min="0.9" max="1.1" step="0.01" value="${(L.build && L.build.h) || Gf.bld().h}"></div>
          <div><label>Shoulders</label><input type="range" id="bS" min="0.9" max="1.15" step="0.01" value="${(L.build && L.build.sh) || Gf.bld().sh}"></div>
          <div><label>Build</label><input type="range" id="bG" min="0.86" max="1.22" step="0.01" value="${(L.build && L.build.girth) || Gf.bld().girth}"></div>
        </div>`;
      } else if (tab === "swing") {
        const st = g.prefs.style || "scott", lefty = (Gf.STYLES[st] || {}).hand < 0;
        const list = Gf.STYLE_KEYS.filter((k) => (Gf.STYLES[k].hand < 0) === lefty);
        body = `<div class="setupRow"><div class="opts"><button class="opt" data-hand="R">Right-handed</button><button class="opt" data-hand="L">Left-handed</button></div></div>
          <div class="opts">${list.map((k) => `<button class="opt" data-style="${k}">${Gf.STYLES[k].name}</button>`).join("")}</div>`;
      } else {
        const cat = Golf.Clubs.catalog(), bag = new Set(g.prefs.bag || Golf.Clubs.DEFAULT_BAG);
        body = `<div class="msub">Pick up to 14 clubs (the putter is always in). <b id="bagN"></b></div><div class="bagPick">${cat.map((c) => `<label class="bagC ${c.id === "P" ? "lock" : ""}"><input type="checkbox" data-club="${c.id}" ${bag.has(c.id) ? "checked" : ""} ${c.id === "P" ? "disabled" : ""}><span style="color:${Golf.Clubs.typeColor(c.type)}">${c.name}</span><small>${c.loft}°</small></label>`).join("")}</div>
          <div class="lbl" style="margin-top:12px">LOADOUTS <small>pick before each round</small></div>
          <div class="loadEdit">${(Golf.Career.loadouts ? Golf.Career.loadouts() : []).map((l, i) => `<div class="ldRow"><input class="crIn" data-ldn="${i}" value="${l.name.replace(/"/g, "&quot;")}"><button class="btn mini" data-lds="${i}">Save current bag here</button><button class="btn mini alt" data-ldu="${i}">Use</button><small>${l.bag.length} clubs</small></div>`).join("")}</div>`;
      }
      this.modal(`<h2>Customize</h2>${tabs}<div class="custBody">${body}</div><div class="btns"><button class="btn" id="cDone">Done</button></div>`, !canResume);
      document.querySelectorAll("[data-tab]").forEach((b) => { b.classList.toggle("on", b.dataset.tab === tab); b.onclick = () => { this._custKeep = true; this.showCustomize(canResume, b.dataset.tab); }; });
      const saveLook = (patch) => { Gf.setLook(patch); const st0 = g.prefs.style || "scott", looks = { ...(g.prefs.looks || {}) }; looks[st0] = { ...(looks[st0] || {}), ...patch }; g.savePrefs({ looks }); paint(); };
      const paint = () => {
        document.querySelectorAll("[data-g]").forEach((b) => b.classList.toggle("on", b.dataset.g === Gf.look.gender));
        document.querySelectorAll("[data-hat]").forEach((b) => b.classList.toggle("on", b.dataset.hat === Gf.look.hat));
        document.querySelectorAll("[data-skin]").forEach((b) => b.classList.toggle("on", b.dataset.skin === Gf.look.skin));
        document.querySelectorAll("[data-hs]").forEach((b) => b.classList.toggle("on", b.dataset.hs === (Gf.look.hairStyle || "short")));
        document.querySelectorAll("[data-bd]").forEach((b) => b.classList.toggle("on", b.dataset.bd === (Gf.look.beard || "none")));
        document.querySelectorAll("[data-pat]").forEach((b) => b.classList.toggle("on", b.dataset.pat === (Gf.look.pattern || "solid")));
        document.querySelectorAll("[data-gl]").forEach((b) => b.classList.toggle("on", (b.dataset.gl === "1") === !!Gf.look.glasses));
        const st = g.prefs.style || "scott";
        document.querySelectorAll("[data-style]").forEach((b) => b.classList.toggle("on", Gf.STYLES[b.dataset.style] === Gf.STYLES[st]));
        document.querySelectorAll("[data-hand]").forEach((b) => b.classList.toggle("on", (b.dataset.hand === "L") === ((Gf.STYLES[st] || {}).hand < 0)));
      };
      document.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => saveLook({ gender: b.dataset.g })));
      document.querySelectorAll("[data-hat]").forEach((b) => (b.onclick = () => saveLook({ hat: b.dataset.hat })));
      document.querySelectorAll("[data-skin]").forEach((b) => (b.onclick = () => saveLook({ skin: b.dataset.skin })));
      for (const [id, key] of [["cShirt", "shirt"], ["cPants", "pants"], ["cHat", "hatColor"], ["cShoes", "shoes"], ["cHair", "hair"], ["cStripe", "stripe"]]) if ($(id)) $(id).oninput = (e) => saveLook({ [key]: e.target.value });
      document.querySelectorAll("[data-hs]").forEach((b) => (b.onclick = () => saveLook({ hairStyle: b.dataset.hs })));
      document.querySelectorAll("[data-bd]").forEach((b) => (b.onclick = () => saveLook({ beard: b.dataset.bd })));
      document.querySelectorAll("[data-pat]").forEach((b) => (b.onclick = () => saveLook({ pattern: b.dataset.pat })));
      document.querySelectorAll("[data-gl]").forEach((b) => (b.onclick = () => saveLook({ glasses: b.dataset.gl === "1" })));
      const fmtH = () => { if ($("bhV")) $("bhV").textContent = (() => { const inch = Math.round(71 * +$("bH").value); return `${Math.floor(inch / 12)}'${inch % 12}"`; })(); };
      for (const id of ["bH", "bS", "bG"]) if ($(id)) { $(id).oninput = fmtH; $(id).onchange = () => saveLook({ build: { h: +$("bH").value, sh: +$("bS").value, girth: +$("bG").value } }); }
      if ($("bH")) fmtH();
      const setStyle = (k) => { g.savePrefs({ style: k }); Gf.setStyle(k, (g.prefs.looks || {})[k]); if (g.state.hole && g.state.state === "address") { g.configureGolfer(); g.markPred(); } };
      document.querySelectorAll("[data-style]").forEach((b) => (b.onclick = () => { setStyle(b.dataset.style); paint(); }));
      document.querySelectorAll("[data-hand]").forEach((b) => (b.onclick = () => { setStyle(b.dataset.hand === "L" ? "phil" : "scott"); this._custKeep = true; this.showCustomize(canResume, "swing"); }));
      const bagCount = () => { const ids = [...document.querySelectorAll("[data-club]")].filter((x) => x.checked).map((x) => x.dataset.club); if ($("bagN")) $("bagN").textContent = `${ids.length} / 14`; return ids; };
      document.querySelectorAll("[data-club]").forEach((x) => (x.onchange = () => {
        const ids = bagCount();
        if (ids.length > 14) { x.checked = false; this.toast("14 clubs max — take one out first", 1600); bagCount(); return; }
        if (!ids.some((id) => id !== "P")) { x.checked = true; bagCount(); return; }
        g.savePrefs({ bag: ids }); Golf.Clubs.setBag(ids);
        if (g.state.hole && g.state.state === "address") g.autoPlan();
      }));
      bagCount(); paint();
      document.querySelectorAll("[data-lds]").forEach((b) => (b.onclick = () => { const L = Golf.Career.loadouts(), i = +b.dataset.lds; L[i] = { name: ($(`[data-ldn="${i}"]`) || {}).value || L[i].name, bag: bagCount() }; g.savePrefs({ loadouts: L }); this.toast(`Saved to "${L[i].name}"`, 1500); this._custKeep = true; this.showCustomize(canResume, "bag"); }));
      document.querySelectorAll("[data-ldu]").forEach((b) => (b.onclick = () => { const L = Golf.Career.loadouts(), l = L[+b.dataset.ldu]; g.savePrefs({ bag: l.bag.slice() }); Golf.Clubs.setBag(l.bag); this._custKeep = true; this.showCustomize(canResume, "bag"); }));
      document.querySelectorAll("[data-ldn]").forEach((x) => (x.onchange = () => { const L = Golf.Career.loadouts(); L[+x.dataset.ldn].name = x.value; g.savePrefs({ loadouts: L }); }));
      $("cDone").onclick = () => { const d = this._custDone; this._custDone = null; if (d) d(); else this.showSettingsHub(canResume); };
    },

    /** Pulsing red vignette (heartbeat moment). */
    pulse(on) {
      let el = $("pulseFx");
      if (!el) { el = document.createElement("div"); el.id = "pulseFx"; document.getElementById("game").appendChild(el); }
      el.classList.toggle("on", !!on);
    },
    /** Replay camera picker (1-4). */
    replayBar(on) {
      let el = $("replayBar");
      if (!el) { el = document.createElement("div"); el.id = "replayBar"; el.className = "hud"; document.getElementById("game").appendChild(el); }
      if (!on) { el.classList.add("hidden"); return; }
      const cur = this.g.state.replayAngle ?? 3, names = ["Shot", "Follow", "Flagstick", "Broadcast", "Swing"];
      el.classList.remove("hidden");
      el.innerHTML = `<span>REPLAY</span>${names.map((n, i) => `<button class="opt mini ${i === cur ? "on" : ""}" data-ra="${i}">${i + 1} · ${n}</button>`).join("")}${this.g._rec ? '<span class="recDot">● REC</span>' : '<button class="opt mini" id="rSave">⬇ Save</button>'}`;
      el.querySelectorAll("[data-ra]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); this.g.setReplayAngle(+b.dataset.ra); }));
      const sv = el.querySelector("#rSave"); if (sv) sv.onclick = (e) => { e.stopPropagation(); if (this.g.saveReplay()) { sv.textContent = "● Recording"; sv.disabled = true; } };
    },

    // ---------------------------------------------------------------- practice HUD
    practiceHud(kind) {
      let el = $("practiceHud");
      if (!el) { el = document.createElement("div"); el.id = "practiceHud"; el.className = "hud"; document.getElementById("game").appendChild(el); }
      if (!kind) { el.classList.add("hidden"); return; }
      el.classList.remove("hidden");
      const G = this.g.state;
      if (kind === "range") el.innerHTML = `<b>DRIVING RANGE</b><span>Targets 75–275 yds · ☰ Menu to leave</span>`;
      else el.innerHTML = `<b>PUTTING GREEN</b><div class="opts">${(G.cups || []).map((_, i) => `<button class="opt mini ${i === G.cupIdx ? "on" : ""}" data-cup="${i}">${i + 1}</button>`).join("")}</div><span>M: map → click to drop a ball</span>`;
      el.querySelectorAll("[data-cup]").forEach((b) => (b.onclick = () => this.g.setCup(+b.dataset.cup, true)));
    },

    // ---------------------------------------------------------------- first-time tutorial
    tutorial(onDone) {
      const steps = [
        ["Welcome to Backyard Golf", "A quick tour of the controls. You can skip it, and replay it any time from Settings → Tutorial."],
        ["Aim and target", "Press <kbd>Space</kbd> for the bird's-eye target view and move the target with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or the arrows. The club and power follow the target; wind is up to you."],
        ["Clubs and shot types", "<kbd>Q</kbd>/<kbd>E</kbd> change clubs (they wrap round), <kbd>Z</kbd>/<kbd>X</kbd> change the shot type — punch, pitch, chip, flop, spinner, stinger, splash."],
        ["Shape the shot", "Hold <kbd>Shift</kbd>: <kbd>W</kbd>/<kbd>S</kbd> lower/higher, <kbd>↑</kbd>/<kbd>↓</kbd> top/backspin, <kbd>←</kbd>/<kbd>→</kbd> draw/fade — or drag with the mouse. The grid on the ground shows your lie; sloping lies aren't auto-adjusted."],
        ["Swing", "Press and <b>drag down</b> to take the club back, then <b>push up</b> through the ball. Smooth and straight = PERFECT. Too slow a backswing cancels; let go during the backswing to cancel."],
        ["On the green", "The putting grid shows the slope; the label tells you how far uphill or downhill the cup is. The stroke already allows for up/downhill — you read the break."],
        ["Handy keys", "<kbd>R</kbd> resets the shot · <kbd>F</kbd> flagstick in/out · <kbd>M</kbd> map · <kbd>G</kbd> green grid · <kbd>Tab</kbd> scorecard · <kbd>C</kbd> practice swings · ☰ Menu for everything else. Have fun!"],
      ];
      if (Golf.Touch && Golf.Touch.on) {   // same lessons, touch wording
        const T = {
          "Aim and target": "<b>Tap the course</b> to put the target there, or hold <b>◀ ▲ ▼ ▶</b>. <b>◎</b> opens the bird's-eye view: tap or drag to move the target. The club and power follow the target; wind is up to you.",
          "Clubs and shot types": "Tap <b>‹ ›</b> to change clubs (or the club card for the whole bag), and tap the shot-type bar to cycle punch, pitch, chip, flop, spinner, stinger, splash.",
          "Shape the shot": "Tap <b>↻ Shape</b>, then drag on the course: left/right = draw/fade, up/down = top/backspin; the bar in the panel sets the height. Tap ↻ again when you're done.",
          "Swing": "Put a finger on the course, <b>swipe down</b> to take the club back, then <b>push up</b> through where you started. Smooth and straight = PERFECT; lift early to cancel. <b>◷ Calibrate</b> tunes the timing to your thumb.",
          "Handy keys": "<b>Two fingers</b>: look around and pinch to zoom (⌖ resets) · <b>⚑</b> flagstick · <b>∿</b> practice swings · ▤ scorecard · ☰ Menu pauses the round. Landscape gives the best view. Have fun!",
        };
        for (const st of steps) if (T[st[0]]) st[1] = T[st[0]];
      }
      let i = 0;
      let el = $("tutorial");
      if (!el) { el = document.createElement("div"); el.id = "tutorial"; el.className = "hud"; document.getElementById("game").appendChild(el); }
      const done = () => { el.classList.add("hidden"); this.g.savePrefs({ tutorialDone: true }); onDone && onDone(); };
      const show = () => {
        const [t, b] = steps[i];
        el.classList.remove("hidden");
        el.innerHTML = `<div class="tStep">${i + 1} / ${steps.length}</div><h3>${t}</h3><p>${b}</p><div class="btns"><button class="btn" id="tNext">${i === steps.length - 1 ? "Let's play" : "Next"}</button><button class="btn alt" id="tSkip">Skip tutorial</button></div>`;
        $("tNext").onclick = () => { i++; if (i >= steps.length) done(); else show(); };
        $("tSkip").onclick = done;
      };
      show();
    },

    /** Pre-round setup: tee box, wind and starting hole (with a bird's-eye thumbnail of each hole). */
    showSetup(ci, canResume) {
      const c = COURSES[ci], G = this.g.state;
      const prev = G.courseIdx === ci && G.setup ? G.setup : {};
      const n = c.holes.length;
      const st = { tees: prev.tees || "tips", wind: prev.wind || "course", weather: prev.weather || "clear", start: prev.start || 0, holes: prev.holes || "18", tod: prev.tod || Golf.Scene.todKey(Golf.Scene.gfx.tod) };
      const TODS = Golf.Scene.TOD_LIST;
      const TE = Golf.Course.TEES, WP = this.g.WIND_PRESETS;
      const teeBtns = Object.entries(TE).map(([k, t]) => `<button class="opt" data-tee="${k}"><i class="teeDot" style="background:${t.color}"></i>${t.name}<small id="teeY_${k}"></small></button>`).join("");
      const windBtns = Object.entries(WP).map(([k, w]) => `<button class="opt" data-wind="${k}">${w.name}<small>${k === "course" ? `${c.wind[0]}–${c.wind[1]} mph` : w.desc}</small></button>`).join("");
      const holeCards = c.holes.map((h, i) => `<button class="holePick" data-h="${i}"><canvas width="96" height="150"></canvas><b>${i + 1}</b><small>Par ${h.par} · <span class="hy"></span></small></button>`).join("");
      const info = c.fantasy ? `<div class="setupInfo">${this.courseLogo(c, 72)}<div><div class="sLoc">${c.location.toUpperCase()} · ${c.tag.toUpperCase()}</div><p>${c.desc}</p></div></div>` : "";
      this.modal(`<h2>${c.name}</h2>${info}
        <div class="setupRow"><div class="lbl">TIME OF DAY</div><div class="opts">${TODS.map(([k, t]) => `<button class="opt" data-tod="${k}">${t.name}<small>${t.desc}</small></button>`).join("")}</div></div>
        <div class="setupRow"><div class="lbl">TEES</div><div class="opts">${teeBtns}</div></div>
        <div class="setupRow"><div class="lbl">WIND</div><div class="opts">${windBtns}</div></div>
        <div class="setupRow"><div class="lbl">WEATHER</div><div class="opts">${Object.entries(Golf.Env.WEATHER).map(([k, w]) => `<button class="opt" data-wx="${k}">${w.name}<small>${w.desc}</small></button>`).join("")}<button class="opt" data-wx="changing">Changing<small>Wind builds mid-round</small></button></div></div>
        ${n > 9 ? `<div class="setupRow"><div class="lbl">HOLES</div><div class="opts"><button class="opt" data-set="18">18 holes</button><button class="opt" data-set="front">Front 9</button><button class="opt" data-set="back">Back 9</button></div></div>` : ""}
        <div class="lbl">STARTING HOLE</div><div class="holePicks">${holeCards}</div><p class="holeNote" id="holeNote"></p>
        <div class="btns"><button class="btn" id="mTeeOff">${this._mpSetup ? "Create game" : "Tee off"}</button><button class="btn alt" id="mBack">Back</button></div>`, true);
      const base = Golf.Course.baseHoles(c);
      document.querySelectorAll(".holePick canvas").forEach((cv, i) => this.drawHoleThumb(cv, base[i], c));
      const paint = () => {
        const plan = Golf.Course.teePlan(c, st.tees);
        for (const k of Object.keys(TE)) $(`teeY_${k}`).textContent = `${Math.round(Golf.Course.teePlan(c, k).total).toLocaleString()} ${F.unit().toLowerCase()}${n < 18 ? ` (${n} holes)` : ""}`;
        const inSet = (i) => n <= 9 || st.holes === "18" || (st.holes === "front" ? i < 9 : i >= 9);
        if (!inSet(st.start)) st.start = st.holes === "back" ? 9 : 0;
        document.querySelectorAll("[data-set]").forEach((b) => b.classList.toggle("on", b.dataset.set === st.holes));
        document.querySelectorAll(".holePick").forEach((b, i) => b.classList.toggle("na", !inSet(i)));
        document.querySelectorAll("[data-tee]").forEach((b) => b.classList.toggle("on", b.dataset.tee === st.tees));
        document.querySelectorAll("[data-wind]").forEach((b) => b.classList.toggle("on", b.dataset.wind === st.wind));
        document.querySelectorAll("[data-wx]").forEach((b) => b.classList.toggle("on", b.dataset.wx === st.weather));
        document.querySelectorAll(".holePick").forEach((b, i) => { b.classList.toggle("on", i === st.start); b.querySelector(".hy").textContent = F.dist(plan.yards[i]); });
        document.querySelectorAll("[data-tod]").forEach((b) => b.classList.toggle("on", b.dataset.tod === st.tod));
        const hd = c.holes[st.start];   // hole-by-hole information (fantasy holes are named)
        $("holeNote").innerHTML = `<b>Hole ${st.start + 1}${hd.name ? " · " + hd.name : ""}</b> — Par ${hd.par} · ${F.dist(plan.yards[st.start])}${hd.note ? ". " + hd.note : ""}`;
      };
      document.querySelectorAll("[data-tod]").forEach((b) => (b.onclick = () => { st.tod = b.dataset.tod; paint(); }));
      document.querySelectorAll("[data-tee]").forEach((b) => (b.onclick = () => { st.tees = b.dataset.tee; paint(); }));
      document.querySelectorAll("[data-wind]").forEach((b) => (b.onclick = () => { st.wind = b.dataset.wind; paint(); }));
      document.querySelectorAll("[data-wx]").forEach((b) => (b.onclick = () => { st.weather = b.dataset.wx; paint(); }));
      document.querySelectorAll(".holePick").forEach((b) => (b.onclick = () => { if (!b.classList.contains("na")) { st.start = +b.dataset.h; paint(); } }));
      document.querySelectorAll("[data-set]").forEach((b) => (b.onclick = () => { st.holes = b.dataset.set; paint(); }));
      $("mTeeOff").onclick = () => (this._mpSetup ? Golf.Multi.create({ ci, ...st }).catch((e) => this.toast(String(e.message || e), 2500))
        : this.chooseLoadout(`${COURSES[ci].name} · ${(Golf.Env.WEATHER[st.weather] || { name: st.weather === "changing" ? "Changing weather" : "Clear" }).name} · wind ${st.wind || "course"}`, () => this.withLoading(`Loading ${COURSES[ci].name}…`, () => this.g.startRound(ci, st))));
      $("mBack").onclick = () => this.showCourses();
      paint();
    },

    /** Vector bird's-eye of a hole (tee at the bottom, green at the top). */
    drawHoleThumb(cv, H, course) {
      const c = cv.getContext("2d"), W = cv.width, Hh = cv.height, th = course.theme;
      const pad = H.w / 2 + H.roughW + 6;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of H.pts) { minX = Math.min(minX, p.x - pad); maxX = Math.max(maxX, p.x + pad); minY = Math.min(minY, p.y - pad); maxY = Math.max(maxY, p.y + pad); }
      const s = Math.min(W / (maxX - minX), Hh / (maxY - minY));
      const ox = (W - (maxX - minX) * s) / 2 - minX * s, oy = (Hh - (maxY - minY) * s) / 2 - minY * s;
      const P = (p) => [ox + p.x * s, oy + p.y * s];
      c.fillStyle = th.deep || th.oob; c.fillRect(0, 0, W, Hh);
      const path = (pts, w, col) => { c.strokeStyle = col; c.lineWidth = Math.max(1, w * s); c.lineCap = "round"; c.lineJoin = "round"; c.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); };
      path(H.pts, H.w + 2 * H.roughW, th.rough);
      if (H.fwPts) path(H.fwPts, H.w, th.fairway);
      for (const fp of H.fwPoly || []) { c.fillStyle = th.fairway; c.beginPath(); fp.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fill(); }
      const ell = (e, col) => { const pts = Golf.Course.outline(e, 28); c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fill(); };
      for (const w of H.water) ell(w, th.water);
      for (const b of H.bunkers) ell(b, th.bunker);
      const gPoly = (grow, col) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, rr = H.greenRAt(H.green.x + Math.cos(a), H.green.y + Math.sin(a)) + grow; const [x, y] = P({ x: H.green.x + Math.cos(a) * rr, y: H.green.y + Math.sin(a) * rr }); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.closePath(); c.fill(); };
      gPoly(2.5, th.fringe); gPoly(0, th.green);
      { const [gx, gy] = P(H.green); c.fillStyle = "#e53935"; c.beginPath(); c.arc(gx, gy, 2, 0, 7); c.fill(); }
      const [tx, ty] = P({ x: 0, y: 0 }); c.fillStyle = th.tee || th.fairway; c.fillRect(tx - 3, ty - 3, 6, 6); c.strokeStyle = "#fff"; c.lineWidth = 1; c.strokeRect(tx - 3, ty - 3, 6, 6);
    },

    toggleMap(on) { const m = $("minimap"); m.classList.toggle("off", on == null ? !m.classList.contains("off") : !on); },

    scorecardHTML(cur) {
      const G = this.g.state, defs = G.course.holes, n = defs.length;
      const yd = (i) => G.holes[i] ? G.holes[i].total : G.tee ? G.tee.yards[i] : defs[i].len * (typeof LENGTH_SCALE === "number" ? LENGTH_SCALE : 1);
      const nine = (from, label) => {
        const idx = []; for (let i = from; i < Math.min(n, from + 9); i++) idx.push(i);
        let h = `<table class="sc"><tr><th>HOLE</th>`; for (const i of idx) h += `<th>${i + 1}</th>`; h += `<th>${label}</th></tr>`;
        h += `<tr><td class="rl">${F.unit()}</td>`; let ty = 0; for (const i of idx) { h += `<td>${F.distShort(yd(i))}</td>`; ty += yd(i); } h += `<td>${F.distShort(ty)}</td></tr>`;
        h += `<tr><td class="rl">PAR</td>`; let tp = 0; for (const i of idx) { h += `<td>${defs[i].par}</td>`; tp += defs[i].par; } h += `<td>${tp}</td></tr>`;
        const people = G.mode === "mp" && Golf.Multi.room ? Golf.Multi.scorecardRows().map((x) => ({ name: x.name, color: x.color, get: (i) => x.scores[i] }))
          : [{ name: G.player, get: (i) => G.scores[i] }];
        for (const P of people) {
          h += `<tr><td class="rl"${P.color ? ` style="color:${P.color}"` : ""}>${String(P.name).toUpperCase().replace(/</g, "&lt;")}</td>`; let ts = 0;
          for (const i of idx) {
            const s = P.get(i); let cls = i === cur ? "cur " : "";
            if (G.order && !G.order.includes(i)) cls += "na ";
            if (s != null) { ts += s; const d = s - defs[i].par; cls += d <= -2 ? "s-eagle" : d === -1 ? "s-birdie" : d === 1 ? "s-bogey" : d >= 2 ? "s-double" : ""; }
            h += `<td class="${cls}"><span>${s ?? ""}</span></td>`;
          }
          h += `<td>${ts || ""}</td></tr>`;
        }
        return h + `</table>`;
      };
      let h = nine(0, n > 9 ? "OUT" : "TOT");
      if (n > 9) h += `<div style="height:8px"></div>` + nine(9, "IN");
      const tpv = this.g.toPar(), tot = G.scores.reduce((a, s) => a + (s || 0), 0);
      h += `<div class="msub" style="margin-top:8px">Total: <b>${tot || "—"}</b> · To par: <b>${tpv === 0 ? "E" : tpv > 0 ? "+" + tpv : tpv}</b></div>`;
      return h;
    },
    showScorecard() {
      if (this.isOpen()) { this.close(); return; }
      this.modal(`<h2>Scorecard — ${this.g.state.course.name}</h2><div class="msub">${this.g.state.player}</div>${this.scorecardHTML(this.g.state.hi)}<div class="btns"><button class="btn" id="mClose">Close</button></div>`);
      $("mClose").onclick = () => this.close();
    },

    showBag() {
      const G = this.g.state, clubs = Golf.Clubs.clubs, groups = { wood: "WOODS", hybrid: "HYBRIDS", iron: "IRONS", wedge: "WEDGES", putter: "PUTTER" };
      let html = "", last = "";
      clubs.forEach((c, i) => {
        if (c.type !== last) { html += `<div class="bagGroup" style="color:${Golf.Clubs.typeColor(c.type)}">${groups[c.type]}</div>`; last = c.type; }
        const d = c.putter ? "—" : `${F.distShort(c.stock.carry)} / ${F.distShort(c.stock.total)}`;
        html += `<button class="bagItem ${i === G.clubIdx ? "on" : ""}" data-i="${i}"><b>${c.name}</b><span>${c.loft}° · ${d}${c.putter ? "" : " carry/total"}</span><br><span>${c.putter ? "" : `${Math.round(Golf.Clubs.swingSpeed(c))} mph · ${Math.round(c.launch)}° · ${Math.round(c.spin)} rpm`}</span></button>`;
      });
      this.modal(`<h2>Club bag</h2><div class="msub">${Golf.Clubs.profile.name} — measured from the physics: centred strike, neutral swing, calm, 75°F.</div><div class="bag">${html}</div><div class="btns"><button class="btn alt" id="mClose">Close</button></div>`);
      document.querySelectorAll(".bagItem").forEach((b) => (b.onclick = () => { this.g.setClub(+b.dataset.i, true); this.close(); }));
      $("mClose").onclick = () => this.close();
    },

    showSettings(fromMenu, canResume, back, home) {
      const G = this.g.state, pr = Golf.Clubs.profile, cfg = Golf.CONFIG;
      this.modal(`<h2>Gameplay</h2>
        <div class="settings">
          <div><label>Player name</label><input type="text" id="stName" value="${G.player}"></div>
          <div><label>Golfer profile</label><select id="stProfile"><option value="tour">Tour Pro (TrackMan tour averages)</option><option value="amateur">Amateur (10 handicap delivery)</option></select></div>
          <div><label>Putting speed</label><select id="stPutt"><option value="assisted">Assisted — the stroke allows for uphill/downhill</option><option value="simulation">Simulation — flat-green stroke, judge the slope yourself</option></select></div>
          <div><label>Swing speed: <b id="vSpeed">${pr.speedPct}%</b></label><input type="range" id="stSpeed" min="80" max="115" value="${pr.speedPct}"></div>
          <div><label>Consistency: <b id="vCons">${Math.round(pr.consistency * 100)}</b></label><input type="range" id="stCons" min="20" max="100" value="${Math.round(pr.consistency * 100)}"></div>
          <div><label>Forgiveness: <b id="vForg">${Math.round(pr.forgiveness * 100)}</b></label><input type="range" id="stForg" min="0" max="100" value="${Math.round(pr.forgiveness * 100)}"></div>
          <div><label>Units</label><select id="stUnits"><option value="imperial">Yards / feet / mph</option><option value="metric">Meters / km/h</option></select></div>
          <div><label>Sound</label><select id="stSound"><option value="1">On</option><option value="0">Off</option></select></div>
          <div><label>Touch controls</label><select id="stTouch"><option value="auto">Auto — on phones, tablets and the first touch</option><option value="on">Always on</option><option value="off">Off (mouse and keyboard only)</option></select></div>
          <div><label>Touch layout</label><select id="stHand"><option value="right">Right-handed — action buttons on the right</option><option value="left">Left-handed — action buttons on the left</option></select></div>
          <div><label>Battery saver</label><select id="stSaver"><option value="auto">Auto — 30 fps behind menus on touch devices</option><option value="on">On — 45 fps in play, 30 fps behind menus</option><option value="off">Off</option></select></div>
          <div><label>Green read grid</label><select id="stGrid"><option value="1">Full</option><option value="0.45">Subtle</option><option value="0">Slope dots only</option></select></div>
          ${Golf.Touch && Golf.Touch.canFullscreen() ? `<div><label>Screen</label><button class="btn alt" id="stFull" type="button">Toggle fullscreen</button></div>` : ""}
        </div>
        <div class="btns"><button class="btn" id="mSave">Save</button><button class="btn alt" id="mCancel">Cancel</button></div>`, home);
      if (Golf.Touch) { const T = Golf.Touch.prefs; $("stTouch").value = T.ui; $("stHand").value = T.hand; $("stSaver").value = T.saver; const gl = Golf.Scene.gridLevel == null ? 1 : Golf.Scene.gridLevel; $("stGrid").value = gl >= 1 ? "1" : gl > 0 ? "0.45" : "0"; if ($("stFull")) $("stFull").onclick = () => Golf.Touch.toggleImmersive(); }
      $("stProfile").value = Golf.Clubs.profileKey; $("stUnits").value = cfg.units; $("stSound").value = Golf.Audio.enabled ? "1" : "0"; $("stPutt").value = Golf.Putting.mode || "assisted";
      for (const [id, out, f] of [["stSpeed", "vSpeed", (v) => v + "%"], ["stCons", "vCons", (v) => v], ["stForg", "vForg", (v) => v]]) $(id).oninput = (e) => ($(out).textContent = f(e.target.value));
      $("stProfile").onchange = (e) => { const p = cfg.profiles[e.target.value]; $("stCons").value = Math.round(p.consistency * 100); $("vCons").textContent = $("stCons").value; $("stForg").value = Math.round(p.forgiveness * 100); $("vForg").textContent = $("stForg").value; };
      $("mSave").onclick = () => {
        this.g.applySettings({
          player: $("stName").value.trim() || "Player", profile: $("stProfile").value,
          speedPct: +$("stSpeed").value, consistency: +$("stCons").value / 100, forgiveness: +$("stForg").value / 100,
          swing: "stick", units: $("stUnits").value, sound: $("stSound").value === "1", puttSpeed: $("stPutt").value,
        });
        if (Golf.Touch) { Golf.Scene.setGridLevel(+$("stGrid").value); Golf.Touch.save({ ui: $("stTouch").value, hand: $("stHand").value, saver: $("stSaver").value, grid: Golf.Scene.gridLevel }); }
        back ? back() : fromMenu ? this.showHome(canResume) : this.close();
      };
      $("mCancel").onclick = () => (back ? back() : fromMenu ? this.showHome(canResume) : this.close());
    },

    showHelp(fromMenu, canResume, back, home) {
      this.modal(`<h2>Controls</h2>
        <div class="keys">${this.controlsHTML()}</div><div class="btns"><button class="btn" id="mClose">Got it</button></div>`, home);
      $("mClose").onclick = () => (back ? back() : fromMenu ? this.showHome(canResume) : this.close());
    },

    holeComplete(strokes, title, last) {
      const G = this.g.state;
      this.modal(`<h2>${title}</h2><div class="msub">Hole ${G.hi + 1} · Par ${G.hole.par} · ${strokes} strokes</div>${this.scorecardHTML(G.hi)}
        <div class="btns">${last ? `<button class="btn" id="mAgain">Play again</button><button class="btn alt" id="mCourses">Choose course</button>` : `<button class="btn" id="mNext">Next hole${Golf.Touch && Golf.Touch.on ? "" : " (Enter)"}</button>`}</div>`);
      if (last && G.career) { $("mAgain").textContent = "Finish practice round"; $("mCourses").remove(); $("mAgain").onclick = () => Golf.Career.endPractice(); }
      else if (last) { $("mAgain").onclick = () => this.showSetup(G.courseIdx); $("mCourses").onclick = () => this.g.quitToHome(); }
      else $("mNext").onclick = () => this.g.nextHole();
    },
  };

  Golf.UI = UI;
})();
