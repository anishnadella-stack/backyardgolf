/* ============================================================================
 * Touch / mobile layer (v26)
 *
 * Adapts the SAME game to phones and tablets. Nothing here simulates golf:
 * every button calls an existing Game/UI action, the swing still goes through
 * Golf.Swing (drag down = backswing, push up = downswing — the same stick
 * gesture as the mouse, so tempo and path still decide the shot), and the
 * camera still uses Golf.Camera.user. Multi-touch camera gestures live in
 * Game.bindInput next to the mouse code.
 *
 *  - body.touch   : touch layout + on-screen action bar (auto on coarse
 *                   pointers / first touch; Settings → Touch controls)
 *  - body.lefty   : action bar on the left (Settings → Touch layout)
 *  - aim pad      : hold ◀ ▲ ▼ ▶ = the WASD target keys (G.keys)
 *  - landscape    : the game is built for landscape on phones — a full-screen "rotate your phone" card
 *                   covers portrait (a small "keep portrait" link stays for the stubborn); Android can lock
 *                   landscape through fullscreen
 *  - viewport     : visualViewport / orientation changes resize the renderer
 *                   without touching the round state
 *  - battery saver: 30 fps cap while a menu covers the game (auto on touch)
 *  - fullscreen   : offered only where the Fullscreen API exists (not iPhone)
 * ==========================================================================*/
(function () {
  const $ = (id) => document.getElementById(id);
  const mq = (q) => (window.matchMedia ? window.matchMedia(q).matches : false);

  const Touch = {
    on: false,
    prefs: { ui: "auto", hand: "right", saver: "auto" },
    sawTouch: false,

    /** Phones/tablets: no fine pointer and no hover; or touch points without a mouse. */
    coarse() { return mq("(pointer: coarse)") && !mq("(any-pointer: fine)") || (navigator.maxTouchPoints > 0 && mq("(hover: none)")); },
    mobileGPU() { return this.coarse() || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)); },

    init(game) {
      this.g = game;
      try { this.prefs = { ...this.prefs, ...(JSON.parse(localStorage.getItem("backnine.touch") || "{}") || {}) }; } catch (e) { /* storage off */ }
      if (this.mobileGPU() && Golf.Scene) Golf.Scene.dynFloor = 0.5;
      if (Golf.Scene) Golf.Scene.gridLevel = this.prefs.grid != null ? this.prefs.grid : (this.mobileGPU() ? 0.45 : 1);   // phones default to a subtler read grid
      this.build();
      this.apply();
      // auto: the first real touch switches the touch layout on (touch laptops, tablets with keyboards)
      window.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" && !this.sawTouch) { this.sawTouch = true; if (this.prefs.ui === "auto") this.apply(); } }, true);
      // iOS Safari only starts WebAudio from a touchend / click handler
      const unlock = () => { try { Golf.Audio.ensure(); } catch (e) { /* audio off */ } };
      window.addEventListener("touchend", unlock, { passive: true });
      // Safari's own pinch-zoom gestures must not fire over the game canvas / HUD (pages and menus can still zoom)
      document.addEventListener("gesturestart", (e) => { if (e.target && e.target.closest && e.target.closest("#c, .hud, #touchBar")) e.preventDefault(); });
      // address bar / keyboard / rotation: resize the renderer; the round itself is untouched
      const vv = window.visualViewport, onVV = () => this.onViewport();
      if (vv) vv.addEventListener("resize", onVV);
      window.addEventListener("orientationchange", () => { setTimeout(onVV, 120); setTimeout(onVV, 500); });
      setInterval(() => this.tick(), 150);
    },

    apply() {
      const P = this.prefs, on = P.ui === "on" || (P.ui === "auto" && (this.coarse() || this.sawTouch));
      this.on = on;
      document.body.classList.toggle("touch", on);
      document.body.classList.toggle("lefty", P.hand === "left");
      const cb = $("btnControls"); if (cb) cb.textContent = on ? "? Controls" : "⌨ Controls";
      const hs = document.querySelector("#holeOut span"); if (hs) hs.textContent = on ? "Replay — tap to continue" : "Replay — click or press Enter to continue";
      const sk = $("skipHint"); if (sk) sk.textContent = on ? "Tap to skip" : "Click or press Space to skip";
      const pb = document.querySelector("#practiceBadge span"); if (pb) pb.textContent = on ? "∿ to exit" : "C to exit";
      if (Golf.UI && this.g && this.g.state && this.g.state.hole) Golf.UI.refresh();
      this.tick();
    },
    // device-local on purpose: these describe this phone/tablet, not the player, so they never sync to another device
    save(patch) { this.prefs = { ...this.prefs, ...patch }; try { localStorage.setItem("backnine.touch", JSON.stringify(this.prefs)); } catch (e) { /* storage off */ } this.apply(); },

    onViewport() {
      const w = window.innerWidth, h = window.innerHeight;
      if (Golf.Scene && Golf.Scene.renderer) Golf.Scene.resize(w, h);
      document.documentElement.style.setProperty("--vh", (window.visualViewport ? window.visualViewport.height : h) / 100 + "px");
      this.tick();
    },

    // ------------------------------------------------------------------ action bar
    build() {
      const bar = document.createElement("div");
      bar.id = "touchBar"; bar.className = "hidden";
      const B = (act, label, title, cls = "") => `<button class="tb ${cls}" data-act="${act}" title="${title}" aria-label="${title}">${label}</button>`;
      bar.innerHTML = `
        <div class="tbPad" aria-label="Move target">
          ${B("aim-f", "▲", "Target farther", "pad up")}
          ${B("aim-l", "◀", "Aim left", "pad left")}
          ${B("view", "◎", "Target view", "pad mid")}
          ${B("aim-r", "▶", "Aim right", "pad right")}
          ${B("aim-b", "▼", "Target closer", "pad down")}
        </div>
        <div class="tbCol">
          ${B("shape", "↻<small>Shape</small>", "Shot shape: drag on the course to set draw/fade and spin", "notPutt")}
          ${B("flag", "⚑<small>Flag</small>", "Flagstick in / out", "puttOnly")}
          ${B("preview", "◌<small>Preview</small>", "Hold: preview the full putt (once per hole)", "puttOnly")}
          ${B("practice", "∿<small>Practice</small>", "Practice swing on / off")}
          ${B("cam", "⌖<small>Camera</small>", "Reset the camera")}
          ${B("calib", "◷<small>Calibrate</small>", "Calibrate your swing timing")}
        </div>`;
      $("game").appendChild(bar);
      this.bar = bar;

      // phone HUD: fullscreen / immersive button + a "more" sheet for the secondary controls
      const row = document.querySelector("#hudMap .iconRow");
      if (row) {
        row.insertAdjacentHTML("beforeend", `<button class="icon tOnly" id="btnFull" title="Fullscreen" aria-label="Fullscreen">⛶</button><button class="icon pOnly" id="btnMore" title="More" aria-label="More controls">⋯</button>`);
        $("btnFull").onclick = (e) => { e.stopPropagation(); this.toggleImmersive(); };
        $("btnMore").onclick = (e) => { e.stopPropagation(); this.more(!this.moreOpen); };
      }
      const sh = document.createElement("div");
      sh.id = "moreSheet"; sh.className = "hidden";
      const M = (act, ico, label) => `<button class="mItem" data-m="${act}"><span>${ico}</span><small>${label}</small></button>`;
      sh.innerHTML = `<div class="mGrid">
          ${M("menu", "☰", "Menu")}${M("card", "▤", "Scorecard")}${M("map", "🗺", "Map")}${M("settings", "⚙", "Settings")}
          ${M("replay", "⟲", "Replay")}${M("calib", "◷", "Calibrate")}${M("grid", "▦", "Grid: Full")}${M("help", "?", "Controls")}
          ${M("info", "ⓘ", "More info")}${M("full", "⛶", "Fullscreen")}
        </div>`;
      $("game").appendChild(sh);
      sh.addEventListener("pointerdown", (e) => e.stopPropagation());
      sh.querySelectorAll(".mItem").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); const a = b.dataset.m; if (a !== "grid") this.more(false); this.moreAct(a); }));
      document.addEventListener("pointerdown", (e) => { if (this.moreOpen && !e.target.closest("#moreSheet, #btnMore")) this.more(false); }, true);
      // tap the conditions strip on a phone for the full read-out
      const env = $("hudEnv"); if (env) env.addEventListener("click", () => { if (document.body.classList.contains("phoneL")) document.body.classList.toggle("envMore"); });
      // native fullscreen changes (incl. the browser's own exit gesture) flip immersive mode and re-fit the view
      const fsc = () => this.fsChanged();
      document.addEventListener("fullscreenchange", fsc); document.addEventListener("webkitfullscreenchange", fsc);
      this.fsIcon();
      const hold = { "aim-f": "f", "aim-b": "b", "aim-l": "l", "aim-r": "r" };
      bar.querySelectorAll(".tb").forEach((b) => {
        const act = b.dataset.act;
        // pointer events only (no duplicate mouse/touch), captured so a finger sliding off still releases
        b.addEventListener("pointerdown", (e) => {
          e.preventDefault(); e.stopPropagation();
          try { b.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
          b.classList.add("down"); Golf.Audio.ensure();
          if (hold[act]) { if (this.canAim()) this.g.state.keys.add(hold[act]); return; }
          if (act === "preview") { if (this.addr() && this.g.club().putter) this.g.puttPreview(true); return; }
          this.tap(act);
        });
        const up = (e) => {
          b.classList.remove("down");
          if (hold[act]) this.g.state.keys && this.g.state.keys.delete(hold[act]);
          if (act === "preview" && this.g.state.previewOn) this.g.puttPreview(false);
        };
        b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); b.addEventListener("lostpointercapture", up);
        b.addEventListener("contextmenu", (e) => e.preventDefault());
      });

      // landscape gate: phones in portrait get a full-screen rotate card (game keeps running underneath)
      const rh = document.createElement("div");
      rh.id = "rotateHint"; rh.className = "hidden";
      rh.innerHTML = `<div class="rhCard"><div class="rhPhone"><i></i></div><b>Turn your phone sideways</b><span>Backyard Golf is made for landscape.</span>
        ${this.canFullscreen() ? `<button class="btn" id="rhFull">Play fullscreen landscape</button>` : `<span class="rhTip">Tip: Share → Add to Home Screen for a full-screen game.</span>`}
        <button class="linkbtn" id="rhX">Keep playing in portrait</button></div>`;
      document.body.appendChild(rh);
      $("rhX").onclick = (e) => { e.stopPropagation(); this.rotateDismissed = true; rh.classList.add("hidden"); };
      const rf = $("rhFull"); if (rf) rf.onclick = (e) => { e.stopPropagation(); this.toggleFullscreen(true); };
    },

    more(open) {
      this.moreOpen = !!open;
      const sh = $("moreSheet"); if (!sh) return;
      sh.classList.toggle("hidden", !open);
      $("btnMore") && $("btnMore").classList.toggle("on", !!open);
      if (open) this.moreLabels();
    },
    moreLabels() {
      const q = (a) => document.querySelector(`#moreSheet [data-m="${a}"]`);
      const lv = Golf.Scene.gridLevel == null ? 1 : Golf.Scene.gridLevel;
      q("grid").querySelector("small").textContent = "Grid: " + (lv >= 1 ? "Full" : lv > 0 ? "Subtle" : "Dots only");
      q("calib").querySelector("small").textContent = this.g.state.calib ? "Stop calibrating" : "Calibrate";
      q("info").classList.toggle("on", document.body.classList.contains("envMore"));
      const imm = document.body.classList.contains("immersive");
      q("full").querySelector("small").textContent = imm ? "Exit fullscreen" : (this.canFullscreen() ? "Fullscreen" : "Immersive");
    },
    moreAct(a) {
      const click = (id) => { const b = $(id); if (b) b.click(); };
      if (a === "menu") click("btnMenu");
      else if (a === "card") click("btnCard");
      else if (a === "map") click("btnMapT");
      else if (a === "settings") click("btnSettings");
      else if (a === "replay") click("btnReplay");
      else if (a === "help") click("btnControls");
      else if (a === "calib") this.tap("calib");
      else if (a === "info") document.body.classList.toggle("envMore");
      else if (a === "full") this.toggleImmersive();
      else if (a === "grid") { const lv = Golf.Scene.gridLevel == null ? 1 : Golf.Scene.gridLevel; Golf.Scene.setGridLevel(lv >= 1 ? 0.45 : lv > 0 ? 0 : 1); this.save({ grid: Golf.Scene.gridLevel }); this.moreLabels(); }
    },
    /** Fullscreen button: real Fullscreen API where the browser has it (Android, iPad, desktop);
     *  iPhone Safari has none, so "immersive" trims the HUD to the essentials inside Safari's viewport. */
    toggleImmersive() {
      const fsNow = !!(document.fullscreenElement || document.webkitFullscreenElement);
      if (fsNow) { this.softImmersive = false; const p = (document.exitFullscreen || document.webkitExitFullscreen).call(document); Promise.resolve(p).then(() => this.fsChanged()).catch(() => this.fsChanged()); return; }
      if (this.canFullscreen()) {
        try {
          const d = document.documentElement, p = (d.requestFullscreen || d.webkitRequestFullscreen).call(d, { navigationUI: "hide" });
          Promise.resolve(p).then(() => { this.fsChanged(); if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(() => {}); }).catch(() => this.soft(true));
          return;
        } catch (e) { /* fall through to immersive */ }
      }
      this.soft(!this.softImmersive);
    },
    soft(on) {
      this.softImmersive = on;
      document.body.classList.toggle("immersive", on);
      if (on && !this.standalone() && !this.toldA2HS) {
        this.toldA2HS = true;
        Golf.UI.toast("Immersive mode on. For true full screen on iPhone: Share → Add to Home Screen, then play from the icon.", 5200);
      }
      this.fsIcon(); this.onViewport();
    },
    fsChanged() {
      const fs = !!(document.fullscreenElement || document.webkitFullscreenElement);
      if (!fs && this._wasFs) this.softImmersive = false;
      this._wasFs = fs;
      document.body.classList.toggle("immersive", fs || !!this.softImmersive);
      this.onViewport(); setTimeout(() => this.onViewport(), 350); this.fsIcon();
    },
    standalone() { return navigator.standalone === true || mq("(display-mode: standalone)") || mq("(display-mode: fullscreen)"); },
    fsIcon() {
      const b = $("btnFull"); if (!b) return;
      const on = document.body.classList.contains("immersive");
      b.textContent = on ? "⤡" : "⛶"; b.classList.toggle("on", on);
      b.title = on ? "Exit fullscreen" : (this.canFullscreen() ? "Fullscreen" : "Immersive mode");
    },

    addr() { const G = this.g.state; return G.state === "address" && Golf.Swing.phase === "idle" && !Golf.UI.isOpen(); },
    canAim() { return this.addr() && !this.g.state.shapeMenu; },

    tap(act) {
      const g = this.g, G = g.state;
      if (act === "cam") { const C = Golf.Camera.user; C.yaw = 0; C.pitch = 0; C.zoom = 1; Golf.UI.toast("Camera reset", 900); return; }
      if (act === "calib") { if (G.calib) { g.cancelCalibration(); Golf.UI.toast("Calibration stopped", 1400); } else if (this.addr()) g.startCalibration(); return; }
      if (!this.addr() && !(act === "practice" && G.practice)) return;
      if (act === "view") g.toggleTargetView();
      else if (act === "shape") { G.shapePinned = !G.shapeMenu; g.openShapeMenu(!G.shapeMenu); }
      else if (act === "flag") g.toggleFlag();
      else if (act === "practice") g.togglePractice();
    },

    /** Button states follow the game (cheap: 150 ms poll, no work when the bar is hidden). */
    tick() {
      const G = this.g && this.g.state; if (!G || !this.bar) return;
      const inRound = this.on && !!G.hole && !G.atHome && G.mode !== "attract" && !document.body.classList.contains("atHome");
      const show = inRound && ["address", "rest", "flight"].includes(G.state) && !Golf.UI.isOpen();
      const W = window.innerWidth, H = window.innerHeight;
      document.body.classList.toggle("phoneL", this.on && H <= 540 && W > H);
      document.body.classList.toggle("tinyL", this.on && H <= 300 && W > H);      // Safari with both bars showing
      document.body.classList.toggle("puttMode", !!(G.hole && this.g.club && this.g.club().putter));
      if (G.lastShot && G.lastShot !== this._lastShot) { this._lastShot = G.lastShot; this.shots = (this.shots || 0) + 1; }
      document.body.classList.toggle("hintsDone", (this.shots || 0) >= 3);   // the gesture hint steps aside once the player has the hang of it
      if (this.moreOpen && (!inRound || Golf.UI.isOpen())) this.more(false);
      this.bar.classList.toggle("hidden", !show);
      this.bar.classList.toggle("idle", G.state !== "address");
      if (show) {
        const sel = (a) => this.bar.querySelector(`[data-act="${a}"]`);
        sel("shape").classList.toggle("on", !!G.shapeMenu);
        sel("practice").classList.toggle("on", !!G.practice);
        sel("view").classList.toggle("on", G.view === "target");
        sel("flag").classList.toggle("on", G.flagIn === false);
        sel("calib").classList.toggle("on", !!G.calib);
        sel("calib").querySelector("small").textContent = G.calib ? "Stop" : "Calibrate";
      }
      const portrait = window.innerHeight > window.innerWidth * 1.05;
      const rh = $("rotateHint");
      if (rh) rh.classList.toggle("hidden", !(this.on && portrait && !this.rotateDismissed && Math.min(window.innerWidth, window.innerHeight) < 600));
    },

    // ------------------------------------------------------------------ graphics defaults (first run on a phone/tablet only)
    /** Applied when the player has never chosen graphics settings: no saved choice is ever overridden. */
    gfxDefaults(P) {
      if (!this.mobileGPU() || P.quality || P.gfx) return null;
      const dpr = window.devicePixelRatio || 1;
      // high-DPI phone screens hide aliasing, so render at ~1.25 device px, skip MSAA, keep medium shadows and grass
      return { quality: "standard", gfx: { res: String(Math.min(1, 1.25 / dpr).toFixed(2)), aa: "off", shadows: "medium" } };
    },

    /** Battery saver: while a menu covers the game (or at home), draw at most 30 frames per second. */
    skipFrame(now) {
      const P = this.prefs, saver = P.saver === "on" || (P.saver === "auto" && this.on);
      const G = this.g.state, covered = Golf.UI.isOpen() || document.body.classList.contains("atHome") || document.hidden;
      // v31: on every device, a round paused behind a menu (or the home screen's background) draws at 30 fps, not 60+
      if (!saver) { if (!covered || P.saver === "off") return false; if (this._lastDraw && now - this._lastDraw < 1000 / 30 - 1) return true; this._lastDraw = now; return false; }
      const cap = P.saver === "on" && !covered ? 1000 / 45 : covered ? 1000 / 30 : 0;
      if (!cap) return false;
      if (this._lastDraw && now - this._lastDraw < cap - 1) return true;
      this._lastDraw = now; return false;
    },

    /** Fullscreen where the browser allows it (Android Chrome, iPad); iPhone Safari has no element fullscreen. */
    canFullscreen() { const d = document.documentElement; return !!(d.requestFullscreen || d.webkitRequestFullscreen) && !/iPhone|iPod/.test(navigator.userAgent); },
    toggleFullscreen(enterOnly) {
      const d = document.documentElement;
      try {
        if (document.fullscreenElement || document.webkitFullscreenElement) { if (!enterOnly) (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
        const p = (d.requestFullscreen || d.webkitRequestFullscreen).call(d, { navigationUI: "hide" });
        // Android Chrome can then hold landscape; browsers without orientation lock just stay fullscreen
        Promise.resolve(p).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock("landscape").catch(() => {})).catch(() => {});
      } catch (e) { Golf.UI.toast("Fullscreen isn't available in this browser", 1600); }
    },

    /** Text shown in hints: touch wording when the touch layout is on. */
    hint(desk, touch) { return this.on ? touch : desk; },
  };

  Golf.Touch = Touch;
})();
