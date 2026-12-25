/* Backyard Golf — interactive tutorial (v29).
 * A practice hole where each lesson waits for the player to actually do the thing: look around,
 * aim, use the target view, change club and shot type, shape a shot, take a practice swing, hit
 * a real shot, then hole a putt. The same lessons run on desktop (keys + mouse) and on touch
 * (buttons + gestures); only the wording and the highlighted controls change.
 * Nothing in a tutorial round is scored or saved. A small coach card sits at the top so the
 * golfer, ball and controls stay usable.
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const G = () => Golf.Game.state;
  const touch = () => !!(Golf.Touch && Golf.Touch.on);

  const STEPS = [
    {
      id: "welcome", title: "Welcome to Backyard Golf",
      touch: "This is a practice hole — nothing counts. Each step asks you to try a control; it ticks off when you've done it.",
      desk: "This is a practice hole — nothing counts. Each step asks you to try a control; it ticks off when you've done it.",
      next: true,
    },
    {
      id: "camera", title: "Look around",
      touch: "Put <b>two fingers</b> on the course and drag to look around, or pinch to zoom.",
      desk: "Hold the <b>right mouse button</b> and drag to look around, or <b>scroll</b> to zoom.",
      init(s) { const C = Golf.Camera.user; s.y0 = C.yaw; s.p0 = C.pitch; s.z0 = C.zoom; },
      check(s) { const C = Golf.Camera.user; return Math.abs(C.yaw - s.y0) > 0.2 || Math.abs(C.pitch - s.p0) > 0.12 || Math.abs(C.zoom - s.z0) > 0.07; },
      done: (t) => `Nice. ${t ? "<b>⌖</b>" : "Double-check: <b>R</b> resets the shot,"} resets the camera any time.`,
      after() { const C = Golf.Camera.user; C.yaw = 0; C.pitch = 0; C.zoom = 1; },
    },
    {
      id: "aim", title: "Aim",
      touch: "Hold <b>◀</b> or <b>▶</b> to move the target left or right. <b>▲ ▼</b> move it longer or shorter — the club follows.",
      desk: "Hold <b>A</b> or <b>D</b> (or ← →) to move the target. <b>W</b>/<b>S</b> move it longer or shorter — the club follows.",
      hi: { touch: ['[data-act="aim-l"]', '[data-act="aim-r"]'] },
      init(s) { s.a0 = G().aim; s.t0 = G().target && { ...G().target }; },
      check(s) { const g = G(); return Math.abs(g.aim - s.a0) > 0.04 || (s.t0 && g.target && Math.hypot(g.target.x - s.t0.x, g.target.y - s.t0.y) > 8); },
    },
    {
      id: "view", title: "Target view",
      touch: "Tap <b>◎</b> for the bird's-eye view. Tap or drag on it to place the target, then tap <b>◎</b> again to come back.",
      desk: "Press <b>Space</b> for the bird's-eye view. Click to place the target (or use WASD), then <b>Space</b> again to come back.",
      hi: { touch: ['[data-act="view"]'], desk: ["#btnView"] },
      check(s) { const v = G().view; if (v === "target") s.seen = true; return s.seen && v !== "target"; },
    },
    {
      id: "club", title: "Change club",
      touch: "Tap <b>‹</b> or <b>›</b> on the club card. Tap the card itself to see the whole bag.",
      desk: "Press <b>Q</b> / <b>E</b> to change club (or click ‹ › on the club card).",
      hi: { touch: ["#hudClub .arr"], desk: ["#hudClub .arr"] },
      init(s) { s.c0 = Golf.Game.club().id; },
      check(s) { return Golf.Game.club().id !== s.c0 && !Golf.UI.isOpen(); },
    },
    {
      id: "type", title: "Shot type",
      touch: "Tap the <b>shot-type bar</b> above the club to cycle shots — punch, pitch, chip, flop, stinger and more, depending on the club.",
      desk: "Press <b>Z</b> / <b>X</b> (or click the shot-type bar) to cycle shots — punch, pitch, chip, flop, stinger and more.",
      hi: { touch: ["#typeCur"], desk: ["#typeCur"] },
      init(s) {
        s.t0 = G().type;
        // make sure there's something to cycle: an iron always has a few shot types
        if (Golf.Clubs.shotTypesFor(Golf.Game.club(), G().lie).length < 2) {
          const i = Golf.Clubs.clubs.findIndex((c) => Golf.Clubs.shotTypesFor(c, G().lie).length > 1 && !c.putter);
          if (i >= 0) { Golf.Game.setClub(i, true); Golf.UI.refresh(); }
          s.t0 = G().type;
        }
      },
      check(s) { return G().type !== s.t0; },
    },
    {
      id: "shape", title: "Shape the shot",
      touch: "Tap <b>↻ Shape</b>, then drag on the course: sideways = draw / fade, up / down = top / backspin. Tap <b>↻</b> again to close.",
      desk: "Hold <b>Shift</b> and press <b>←</b> / <b>→</b> for draw / fade (<b>↑ ↓</b> = spin, W / S = height). Let go of Shift when you're done.",
      hi: { touch: ['[data-act="shape"]'] },
      check(s) { const g = G(), sh = g.shape; if (sh.curve || sh.spin || sh.height) s.moved = true; return s.moved && !g.shapeMenu && !g.shapePinned; },
      done: (t) => `That's a ${G().shape.curve < 0 ? "draw" : G().shape.curve > 0 ? "fade" : "shaped shot"}. ${t ? "" : "<b>R</b> straightens it out."} We'll reset it for now.`,
      after() { Golf.Game.resetShape(false); },
    },
    {
      id: "practice", title: "Practice swing",
      touch: "Tap <b>∿</b> for practice mode. Then put a finger on the course, <b>swipe down</b> and <b>push up</b> — the ball won't move.",
      desk: "Press <b>C</b> for practice mode. Then click and <b>drag down</b>, and <b>push up</b> through the ball — it won't move.",
      hi: { touch: ['[data-act="practice"]'] },
      check(s) { const g = G(); if (g.practice && g.practiceBusy) s.swung = true; return !!s.swung; },
      done: () => "Smooth and straight back-and-through = PERFECT. Too slow a backswing cancels itself.",
    },
    {
      id: "swing", title: "Hit it for real",
      touch: "Tap <b>∿</b> to leave practice mode, then hit the ball: <b>swipe down</b>, <b>push up</b>. Watch the result dial for tempo and path.",
      desk: "Press <b>C</b> to leave practice mode, then hit the ball: <b>drag down</b>, <b>push up</b>. Watch the result dial for tempo and path.",
      hi: { touch: ['[data-act="practice"]'] },
      init(s) { s.k0 = G().strokes || 0; },
      check(s) { const g = G(); if ((g.strokes || 0) > s.k0) s.hit = true; return s.hit && g.state === "address"; },
      done: () => { const L = G().lastShot; return L && L.sw ? `${L.sw.grade}! ${L.sim ? Math.round(L.sim.carry) + " yds carry." : ""}` : "Good."; },
    },
    {
      id: "green", title: "On the green",
      touch: "You're on the green. The <b>grid</b> shows slope — dots drift downhill. The cup label gives distance and up / down. <b>▦</b> toggles the grid.",
      desk: "We've dropped you on the green. The <b>grid</b> shows the slope (dots drift downhill) and the label over the cup shows distance and up / downhill. <b>G</b> toggles the grid.",
      hi: { touch: ["#btnRead"], desk: ["#btnRead"] },
      init() { Tut.toGreen(); },
      next: true,
    },
    {
      id: "putt", title: "Hole the putt",
      touch: "The meter shows putt length — <b>swipe back</b> about that far, then <b>push through</b>. Hold <b>◌ Preview</b> to see the line first.",
      desk: "The meter shows putt length — <b>drag back</b> about that far, then <b>push through</b>. Hold <b>R</b> to preview the line first.",
      hi: { touch: ['[data-act="preview"]'] },
      init(s) { s.k0 = G().strokes || 0; },
      check(s) { if (Tut.holedIt) return true; const g = G(); const n = (g.strokes || 0) - s.k0; if (n >= 3 && g.state === "address") { s.close = true; return true; } return false; },
      done: (t, s) => s.close ? "Close enough — that's the idea." : "In the hole!",
    },
    {
      id: "end", title: "You're ready",
      touch: "Menu, scorecard, map, settings and <b>◷ Calibrate</b> (tunes timing to your thumb) are behind <b>⋯</b>. <b>⛶</b> = fullscreen. Replay this from Settings.",
      desk: "<b>☰ Menu</b> for everything · <b>Tab</b> scorecard · <b>M</b> map · <b>F</b> flagstick · <b>K</b> calibrate the swing timing. Replay this tutorial any time from Settings.",
      final: true,
    },
  ];

  const Tut = (Golf.Tutorial = {
    active: false,
    /** Ask once per device type: touch devices get their own prompt even if the account finished the desktop tour. */
    shouldOffer() {
      if (touch()) return !(Golf.Touch.prefs && Golf.Touch.prefs.tutDone);
      return !(Golf.Game.prefs && Golf.Game.prefs.tutorialDone);
    },
    markDone() {
      if (touch()) Golf.Touch.save({ tutDone: 1 });
      else Golf.Game.savePrefs({ tutorialDone: true });
    },
    offer() {
      if (this._offered || !this.shouldOffer()) return;
      this._offered = true;
      const t = touch();
      Golf.UI.modal(`<h2>${t ? "Playing on touch?" : "First time here?"}</h2>
        <p>${t ? "Phone and tablet controls work differently from the computer." : "Learn the controls on a practice hole."} Take the <b>2-minute interactive tutorial</b> — you try each control as you go, and nothing counts.</p>
        <div class="row2"><button class="btn" id="tutGo">Start tutorial</button><button class="btn alt" id="tutNo">Skip</button></div>`);
      $("tutGo").onclick = () => this.start();
      $("tutNo").onclick = () => { this.markDone(); Golf.UI.showHome(); };
    },

    start() {
      Golf.UI.close();
      this.active = true; this.holedIt = false; this.i = 0;
      const g = Golf.Game;
      const ci = Math.max(0, COURSES.findIndex((c) => !c.fantasy));
      g.startRound(ci, { tees: "tips", wind: "calm", weather: "clear", holes: "all", start: 0 });
      G().tutorial = true;
      this.card();
      this.waitAddress(() => this.go(0));
    },
    waitAddress(fn) {
      clearInterval(this._w);
      this._w = setInterval(() => {
        if (!this.active) return clearInterval(this._w);
        const g = G();
        if (g.state === "intro") Golf.Game.endIntro();
        if (Golf.UI.isOpen() && g.state !== "menu") Golf.UI.close();
        if (g.state === "address") { clearInterval(this._w); fn(); }
      }, 250);
    },
    card() {
      let el = $("coach");
      if (!el) {
        el = document.createElement("div"); el.id = "coach";
        el.innerHTML = `<div class="cTop"><span class="cStep"></span><button class="cX" id="coachX" aria-label="Exit tutorial">✕ Exit</button></div>
          <h3 class="cT"></h3><p class="cB"></p><div class="cOk hidden"></div>
          <div class="cBtns"><button class="btn small" id="coachNext">Next</button><button class="linkbtn" id="coachSkip">Skip step</button></div>`;
        $("game").appendChild(el);
        el.addEventListener("pointerdown", (e) => e.stopPropagation());
        $("coachX").onclick = () => this.exit(false);
        $("coachSkip").onclick = () => this.go(this.i + 1);
        $("coachNext").onclick = () => this.nextClick();
      }
      el.classList.remove("hidden");
      document.body.classList.add("inTutorial");
    },
    go(i) {
      const prev = STEPS[this.i]; if (prev && prev.after && this.state && this.state.ok) prev.after();
      this.hi(null);
      clearInterval(this._p); clearTimeout(this._adv);
      if (i >= STEPS.length) return this.exit(true);
      this.i = i; const S = STEPS[i], t = touch(), st = (this.state = {});
      if (S.init) S.init(st);
      $("coach").querySelector(".cStep").textContent = `TUTORIAL · ${i + 1} / ${STEPS.length}`;
      $("coach").querySelector(".cT").textContent = S.title;
      $("coach").querySelector(".cB").innerHTML = t ? S.touch : S.desk;
      const ok = $("coach").querySelector(".cOk"); ok.classList.add("hidden");
      const nx = $("coachNext"), sk = $("coachSkip");
      nx.classList.toggle("hidden", !(S.next || S.final)); nx.textContent = S.final ? "Finish" : "Next";
      sk.classList.toggle("hidden", !!(S.next || S.final));
      if (S.final) { sk.classList.remove("hidden"); sk.textContent = "Play a round →"; sk.onclick = () => { this.exit(true); Golf.UI.showCourses(); }; }
      else { sk.textContent = "Skip step"; sk.onclick = () => this.go(this.i + 1); }
      this.hi(S.hi && (t ? S.hi.touch : S.hi.desk));
      if (S.check) this._p = setInterval(() => this.poll(), 150);
    },
    poll() {
      const S = STEPS[this.i], st = this.state;
      if (!S || st.ok || !this.active) return;
      let pass = false; try { pass = S.check(st); } catch (e) { pass = false; }
      if (!pass) return;
      st.ok = true; clearInterval(this._p); this.hi(null);
      const ok = $("coach").querySelector(".cOk");
      ok.innerHTML = "✓ " + (S.done ? S.done(touch(), st) : "Got it!");
      ok.classList.remove("hidden");
      Golf.Audio && Golf.Audio.typeTick && Golf.Audio.typeTick();
      this._adv = setTimeout(() => this.go(this.i + 1), 1700);
    },
    nextClick() { if (STEPS[this.i].final) this.exit(true); else this.go(this.i + 1); },
    hi(sels) {
      document.querySelectorAll(".coachHi").forEach((e) => e.classList.remove("coachHi"));
      (sels || []).forEach((q) => document.querySelectorAll(q).forEach((e) => e.classList.add("coachHi")));
    },
    /** Drop the ball ~15 ft from the cup with the putter, for the green lesson. */
    toGreen() {
      const g = G(), H = g.hole; if (!H) return;
      const p = H.pin, from = g.ball, dx = from.x - p.x, dy = from.y - p.y, d = Math.hypot(dx, dy) || 1, r = 4.6 / d;
      const x = p.x + dx * r, y = p.y + dy * r;
      g.ball = { x, y, z: H.heightAt(x, y) };
      const pi = Golf.Clubs.clubs.findIndex((c) => c.putter); if (pi >= 0) g.clubIdx = pi;
      g.practice = false; Golf.UI.practiceBadge && Golf.UI.practiceBadge(false);
      Golf.Game.toAddress();
    },
    holed() { this.holedIt = true; },
    exit(finished) {
      this.active = false;
      clearInterval(this._p); clearInterval(this._w); clearTimeout(this._adv);
      this.hi(null);
      const el = $("coach"); if (el) el.classList.add("hidden");
      document.body.classList.remove("inTutorial");
      this.markDone();
      if (G().tutorial) { G().tutorial = false; Golf.Game.quitToHome(); }
      if (finished) Golf.UI.toast("Tutorial complete — have fun out there", 2200);
    },
  });
})();
