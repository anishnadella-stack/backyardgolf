/* ============================================================================
 * GameManager — hole progression, strokes, ball position, lie, game state,
 * input routing and the main loop.
 *
 * States: menu → intro (flyover) → address (plan & swing) → flight (playback
 * of the simulated shot) → rest (result card) → address … → holed → next hole.
 * Also: replay (re-plays the last shot with a side camera).
 * ==========================================================================*/
(function () {
  const PRACTICE_THEME = {
    oob: "#24391f", deep: "#355c2b", rough: "#3f7f2e", fairway: "#5aa83a", fairway2: "#73b752",
    fringe: "#79c057", green: "#8ad066", bunker: "#f3efe4", bunkerEdge: "#d8cfb8",
    water: "#1f4f86", waterEdge: "#5b9bd5", tee: "#78bd57", tree: "#1d4a28", treeHi: "#2f6a38",
    trees: ["pine", "pine", "oak", "maple", "birch", "pine"], treeEvery: 10, deepLabel: "Heavy Rough",
    shrub: "#2f5a2c", shrubEvery: 9, key: "parkland",
  };
  const U = Golf.util, F = Golf.fmt;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

  const G = {
    state: "menu", player: "Player",
    courseIdx: 0, course: null, holes: [], hi: 0, hole: null, scores: [],
    ball: { x: 0, y: 0, z: 0 }, lie: "tee", strokes: 0,
    clubIdx: 0, type: "normal", shape: { curve: 0, height: 0, spin: 0 },
    aim: 0, target: null, pred: null, predDirty: 0, puttScale: 5,
    lastShot: null, lastSwing: null, lastTrail: null,
    playT: 0, view: "auto", greenRead: false, debug: false, fast: false,
  };

  const Game = {
    state: G,

    // ------------------------------------------------------------------ saved preferences (this browser)
    prefs: {},
    loadPrefs() { try { this.prefs = JSON.parse(localStorage.getItem("backnine.prefs") || "{}") || {}; } catch (e) { this.prefs = {}; } return this.prefs; },
    savePrefs(patch) { this.prefs = { ...this.prefs, ...patch }; try { localStorage.setItem("backnine.prefs", JSON.stringify(this.prefs)); } catch (e) { /* storage off */ } if (Golf.Online) Golf.Online.saveProfile(); },

    init() {
      const P = this.loadPrefs();
      if (P.swingCal && Golf.Swing) Golf.Swing.cal = P.swingCal;   // mouse/trackpad; touch has its own (swingCalTouch), chosen per pointer in bindInput
      Golf.Clubs.bagIds = P.bag || Golf.Clubs.DEFAULT_BAG;
      Golf.Clubs.init("tour");
      Golf.Env.reset();
      const canvas = $("c");
      const GD = Golf.Touch && Golf.Touch.gfxDefaults(P);   // phones/tablets with no saved graphics choice: lighter defaults
      Golf.Scene.init(canvas, GD ? { aa: GD.gfx.aa !== "off" } : null);
      Golf.Golfer.create(Golf.Scene.scene);
      Golf.Golfer.setStyle(P.style || "scott", (P.looks || {})[P.style || "scott"]);
      Golf.Golfer.setBrand(P.brand || "titleist");
      Golf.Scene.setGraphics({ quality: P.quality || (GD && GD.quality) || "standard", ...(P.gfx || (GD && GD.gfx) || {}) });
      Golf.Camera.init(Golf.Scene.camera);
      Golf.UI.init(this);
      if (Golf.Touch) Golf.Touch.init(this);
      const resize = () => Golf.Scene.resize(window.innerWidth, window.innerHeight);
      window.addEventListener("resize", resize); resize();
      this.bindInput(canvas);
      Golf.Swing.onImpact = (sw) => this.strike(sw);
      Golf.Swing.onCancel = (why) => { Golf.Golfer.resetAddress(); Golf.UI.toast(why === "slow" ? (Golf.Swing.putting ? "Stroke stalled — putt cancelled" : "Backswing too slow — swing cancelled") : Golf.Swing.putting ? "Putt cancelled" : "Swing cancelled"); };
      Golf.Swing.onClick = (x, y) => { const p = Golf.Scene.pick(x, y, G.hole); if (p) this.setTarget(p, true); };
      if (P.settings) this.applySettings(P.settings, true);
      Golf.Online.boot();
      this.last = performance.now();
      requestAnimationFrame((t) => this.loop(t));
      // v32: the cinematic opening builds the home screen's first scene and hands it to the menu (js/intro.js)
      if (Golf.Intro) { Golf.Intro.fovNormal = Golf.Scene.camera.fov; Golf.Intro.start(this); }
    },

    club() { return Golf.Clubs.clubs[G.clubIdx]; },
    toPar() { let t = 0; G.scores.forEach((s, i) => { if (s != null) t += s - G.course.holes[i].par; }); return t; },

    // ------------------------------------------------------------------ round flow
    /** setup: { tees: "tips"|"standard"|"reds", wind: key of WIND_PRESETS, start: first hole index } */
    startRound(ci, setup, opts = {}) {
      setup = { tees: "tips", wind: "course", weather: "clear", start: 0, ...(setup || (G.courseIdx === ci && G.setup) || {}) };
      if (setup.weather === "changing") {   // a front that moves through (or clears) part-way round, and a breeze that builds
        const base = U.pick ? U.pick(["clear", "overcast", "rain"]) : ["clear", "overcast", "rain"][Math.floor(Math.random() * 3)];
        const to = base === "rain" ? (Math.random() < 0.6 ? "overcast" : "holy") : base === "clear" ? (Math.random() < 0.6 ? "overcast" : "rain") : (Math.random() < 0.5 ? "rain" : "clear");
        setup = { ...setup, weather: base, wxChange: { at: 4 + Math.floor(Math.random() * 10), to }, windTrend: 0.2 + Math.random() * 0.5 };
      }
      G.courseIdx = ci; G.course = COURSES[ci]; G.holes = []; G.scores = Array(COURSES[ci].holes.length).fill(null);
      G.setup = setup; G.mode = opts.mp ? "mp" : "round"; G.cups = null; Golf.UI.practiceHud(null);
      if (Golf.Net && Golf.Net.online) G.player = Golf.Net.user.name;
      G.tee = Golf.Course.teePlan(G.course, setup.tees);
      const n = G.course.holes.length;
      // which holes: all, front nine or back nine; starting hole wraps within that set
      let set = Array.from({ length: n }, (_, i) => i);
      if (n > 9 && setup.holes === "front") set = set.slice(0, 9);
      if (n > 9 && setup.holes === "back") set = set.slice(9);
      const k0 = Math.max(0, set.indexOf(setup.start));
      G.order = opts.order ? opts.order.slice() : set.map((_, k) => set[(k0 + k) % set.length]); G.roundPos = 0;
      if (!G.career) { Golf.Shot.mods = null; Golf.Shot.equip = null; Golf.Swing.pressure = 0; G.pressure = 0; }
      Golf.UI.close();
      if (opts.mp) return;                 // multiplayer: the room tells us which hole to load
      this.loadHole(G.order[0]);

    },
    /** Weather for the hole about to be played: rounds can change part-way (setup.wxChange = { at: holes played, to }). */
    weatherNow() {
      if (!((G.mode === "round" || G.mode === "mp") && G.setup)) return "clear";
      const S = G.setup, ch = S.wxChange;
      return ch && (G.roundPos || 0) >= ch.at ? ch.to : S.weather || "clear";
    },
    // ------------------------------------------------------------------ attract mode (home screen background)
    ATTRACT: [["cliffs", 6], ["stadium", 16], ["magnolia", 11], ["kapalua", 17], ["riviera", 9], ["harbour", 17], ["oldlinks", 0], ["torrey", 2], ["scottsdale", 15], ["straits", 6]],
    startAttract() {
      if (G.mode === "attract" && G.hole) return;
      if (G.hole && G.mode !== "attract") return;   // a round is paused behind the menus
      this.attractNext();
    },
    attractNext() {
      if (!document.body.classList.contains("attractOn")) { G.attractPending = true; return; }
      const list = this.ATTRACT.filter(([id]) => COURSES.some((c) => c.id === id && !c.fantasy));
      const [id, h] = list[(G.attractK = ((G.attractK ?? Math.floor(Math.random() * list.length)) + 1) % list.length)];
      const ci = COURSES.findIndex((c) => c.id === id), C = COURSES[ci];
      G.courseIdx = ci; G.course = C; G.holes = []; G.scores = Array(C.holes.length).fill(null); G.career = null;
      G.setup = { tees: "tips", wind: "calm", weather: Math.random() < 0.8 ? "clear" : "overcast" }; G.mode = "attract";
      G.tee = Golf.Course.teePlan(C, "tips"); G.order = [Math.min(h, C.holes.length - 1)]; G.roundPos = 0;
      Golf.Shot.mods = null; Golf.Shot.equip = null; G.pressure = 0; Golf.Swing.pressure = 0;
      const P = this.prefs, Gf = Golf.Golfer, pros = Golf.CareerData ? Object.entries(Golf.CareerData.LOOKS) : [];
      if (pros.length && Math.random() < 0.6) { const [pid, look] = pros[Math.floor(Math.random() * pros.length)]; Gf.setStyle(look.lefty ? "phil" : ["scott", "tiger", "rory", "scheffler"][[...String(pid)].reduce((h, c) => h + c.charCodeAt(0), 0) % 4], look); G.attractWho = (Golf.CareerData.PROS.find((p) => p.id === pid) || { name: "" }).name; }
      else { Gf.setStyle(P.style || "scott", (P.looks || {})[P.style || "scott"]); G.attractWho = P.name || ""; }
      Golf.Scene._attractTod = true; Golf.Scene.setHour([17.4, 18.35, 16.8, 7.4, 12.8][Math.floor(Math.random() * 5)]);   // broadcast looks, mostly golden hour
      this.loadHole(G.order[0]);
      this.endIntro();
      G.attractT = -2.5;
      const cap = $("attractCap"); if (cap) cap.innerHTML = `<small>NOW SHOWING</small><b>${esc(C.name)}</b><span>Hole ${G.order[0] + 1} · Par ${G.hole.par}${G.attractWho ? " · " + esc(G.attractWho) : ""}</span>`;
    },
    /** Called every frame on the home screen: the pro plays the hole by themselves. */
    attractTick(dt) {
      if (G.state === "intro" && Golf.Camera.t > (G.introLen || 4.4)) this.endIntro();
      if (G.state === "address" && G.predDirty) { G.predDirty = 0; this.computePrediction(); G.attractT = Math.min(G.attractT || 0, -1.2); }
      if (G.state === "address" && G.pred) {
        G.attractT = (G.attractT || 0) + dt;
        const p = Math.min(1, G.pred.power || 1), Gf = Golf.Golfer, putt = this.club().putter;
        const TL = Gf.timeline(), bt = TL.back, ft = TL.down;   // the player's own natural tempo
        if (G.attractT > 0 && G.attractT < bt) Gf.drive(p * U.smooth(0, 1, G.attractT / bt), 0, "back");
        else if (G.attractT >= bt && G.attractT < bt + ft) Gf.drive(p, (G.attractT - bt) / ft, "forward");
        else if (G.attractT >= bt + ft) {
          G.attractT = -2.2;
          const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.12;
          this.strike({ power: p * (1 + g() * 0.05), tempoErr: g(), pathErr: g(), quality: 0.96, overswing: 0, grade: "Perfect", tempoText: "", pathText: "" });
        }
      } else if (G.state === "address" && !G.pred) this.computePrediction();
      if (G.state === "flight") { if (this.playback(dt, G.lastShot, false)) this.onRest(); }
      if (G.state === "rest") { G.restT += dt; if (G.restT > 2.2) this.toAddress(); }
    },
    windRange() {
      const w = Game.WIND_PRESETS[(G.setup || {}).wind] || Game.WIND_PRESETS.course;
      return w.range || G.course.wind;
    },

    loadHole(i) {
      if (G.mode !== "attract" && Golf.Scene._attractTod) { Golf.Scene._attractTod = false; Golf.Scene.setTimeOfDay(Golf.Scene.gfx.tod); }
      // v30: the round's time of day, with the sun moving on ~8 minutes of clock per hole (shadows swing and lengthen)
      if ((G.mode === "round" || G.mode === "mp") && G.setup) {
        const h0 = Golf.Scene.hourFor(G.setup.tod || Golf.Scene.gfx.tod);
        Golf.Scene.setHour(Math.min(h0 + 0.13 * (G.roundPos || 0), Math.max(h0, 20.0)));
      } else if (G.mode === "range" || G.mode === "putting") Golf.Scene.setTimeOfDay(Golf.Scene.gfx.tod);
      const def = G.course.holes[i];
      const bo = this.holeBuildOpts(), pk = this.preKey(i, bo);
      // v31: use the copy built ahead of time (while the player read the hole-complete card) when it matches
      const pre = this._pre && this._pre.key === pk ? this._pre.H : null; this._pre = null;
      const H = pre || Golf.Course.buildHole(G.course, def, i, bo);
      // only the current hole keeps its heavy data; earlier holes keep what the scorecard needs
      G.holes.forEach((h, k) => { if (h && k !== i && h.grid) G.holes[k] = { total: h.total, par: h.par }; });
      // pins vary by the day: Thursday generous -> Sunday tucked (career), a random mix otherwise
      const pinTuck = G.career && Golf.Career && Golf.Career.pinTuck ? Golf.Career.pinTuck() : G.mode === "round" && G.course.tipsYds ? Math.random() * 0.8 : null;
      Golf.Course.setPin(H, Math.random, pinTuck);
      H.pinTuck = pinTuck;
      G.holes[i] = H; G.hole = H; G.hi = i;
      Golf.Scene.clearDivots && Golf.Scene.clearDivots();
      Golf.Scene.clearTracer(); Golf.Scene.showAim({ visible: false }); Golf.Scene.showPutt(null, null);   // nothing left over from the previous hole (or the home-screen attract loop)
      if (G.flagIn == null) G.flagIn = true;
      H.flagIn = G.flagIn; Golf.Scene.setFlagIn(G.flagIn);
      const prevWx = Golf.Env.weather;
      Golf.Env.weather = this.weatherNow();
      Golf.Scene.setWeather && Golf.Scene.setWeather(Golf.Env.weather);
      if (G.roundPos > 0 && prevWx !== Golf.Env.weather) setTimeout(() => Golf.UI.toast({ rain: "🌧 Rain has moved in — the turf is getting heavy", holy: "⛈ The skies have opened", clear: "☀ The rain has cleared", overcast: "☁ Clouds rolling in" }[Golf.Env.weather] || "Weather change", 3200), 3600);
      Golf.Env.randomize(this.windRange());
      if (G.setup && G.setup.windTrend && G.mode !== "mp") Golf.Env.wind.mph = Math.max(0, Math.round(Golf.Env.wind.mph * (1 + G.setup.windTrend * (G.roundPos || 0) / 17)));
      if (G.mode === "mp") Golf.Multi.applyHole(H);   // everyone gets the same pin, wind and temperature
      Golf.Env.firmness = G.course.firmness ?? 1;
      Golf.Env.applyCourse(G.course, { tournament: !!(G.career && Golf.Career && Golf.Career.ev && Golf.Career.ev.kind === "major" && G.career.kind === "event") });   // stimp, rough height, firmness, altitude
      if (G.career && Golf.Career) Golf.Career.beforeHole(i, H);     // sims skipped holes, pressure, major setup
      Golf.Scene.buildHole(H);
      Golf.Scene.setPin(H.pin);
      if (Golf.Audio && Golf.Audio.setAmbience) Golf.Audio.setAmbience(G.mode === "attract" ? null : G.course.sound || null);
      Golf.Scene.showPuttPreview && Golf.Scene.showPuttPreview(null); G.previewOn = false; G.previewUsed = null;
      Object.assign(G, { plugged: false, ball: { ...H.tee }, lie: "tee", strokes: 0, lastShot: null, lastSwing: null, lastTrail: null, view: "auto", greenRead: false, pred: null, shapeMenu: false, reliefOpts: null });
      if (G.career && Golf.Career) Golf.Career.placeBall(i, H);     // spotlight shots start mid-hole
      try { Golf.Scene.queueGrass(G.ball, H); } catch (e) { /* cosmetic */ }
      Golf.Scene.showDebug(null);
      Golf.UI.result(null);
      this.autoPlan();
      Golf.Golfer.resetAddress();
      Golf.Camera.user = { yaw: 0, pitch: 0, zoom: 1 };
      const grand = !!(G.course.fantasy && G.mode === "round" && (G.roundPos || 0) === 0);
      Golf.Camera.setMode("intro", { snap: true, grand });
      G.introLen = grand ? 9.4 : 4.4;
      G.state = "intro";
      if (grand) Golf.UI.lowerThird(`<small>${esc(G.course.location)}</small><b>${esc(G.course.name)}</b><span>${esc(G.course.tag)} · Par ${G.course.holes.reduce((a, h) => a + h.par, 0)} · ${F.dist(Golf.Course.teePlan(G.course, (G.setup && G.setup.tees) || "tips").total)}</span>`);
      if (grand) setTimeout(() => { if (G.hi === i && G.hole === H) Golf.UI.toast(`Hole ${i + 1}${def.name ? " · " + def.name : ""} · Par ${H.par} · ${F.dist(H.total)}`, 3500); }, 5200);
      $("skipHint").classList.remove("hidden");
      Golf.UI.refresh();
      if (G.mode !== "attract" && !grand) Golf.UI.toast(`Hole ${i + 1}${def.name ? " · " + def.name : ""} · Par ${H.par} · ${F.dist(H.total)}`, 3500);
    },

    holeBuildOpts() {
      return { scale: G.tee ? G.tee.scale : G.mode === "range" || G.mode === "putting" ? 1 : undefined, crowd: (G.mode === "round" || G.mode === "mp") && G.course.tipsYds ? ((q) => (q === "ultra" ? "high" : q))(this.prefs.quality || "standard") : null };
    },
    preKey(i, bo) { return `${G.course && G.course.id}|${i}|${bo.scale}|${bo.crowd}|${Golf.Scene.quality}`; },
    /**
     * v31: build a hole's geometry and paint its terrain texture ahead of time (one idle moment while a card is up),
     * so moving to the next hole doesn't freeze on a 1-1.5 s rebuild. Purely a cache: same inputs, same hole.
     */
    prefetchHole(i) {
      if (!G.course || i == null || i < 0 || i >= G.course.holes.length || G.mode === "attract") return;
      const bo = this.holeBuildOpts(), key = this.preKey(i, bo);
      if (this._pre && this._pre.key === key) return;
      clearTimeout(this._preT);
      this._preT = setTimeout(() => {
        if (G.hi === i && G.hole && G.state !== "menu") return;
        try {
          // v36: geometry now, paint on the next tick: two short pauses behind the card instead of one long one
          const H = Golf.Course.buildHole(G.course, G.course.holes[i], i, bo);
          this._preT = setTimeout(() => {
            if (G.hi === i && G.hole && G.state !== "menu") return;
            try {
              H._tex = Golf.Scene.paintTexture(H); this._pre = { key, H };
              // v33: classify the surfaces in small idle slices too (so the card never stutters)
              const sj = H._tex.surfJob, pump = () => { if (!sj || sj.run(6)) return; setTimeout(pump, 30); }; setTimeout(pump, 30);
            } catch (e) { console.warn("prefetch paint", e); this._pre = null; }
          }, 60);
        }
        catch (e) { console.warn("prefetch", e); this._pre = null; }
      }, 350);
    },

    endIntro() {
      if (G.state !== "intro") return;
      if (!this.prefs.swingCal && !this.prefs.calHint && G.mode === "round") { this.savePrefs({ calHint: 1 }); setTimeout(() => Golf.UI.toast(Golf.Touch && Golf.Touch.on ? "Tip: ◷ Calibrate tunes the timing to your swipe" : "Tip: K calibrates your swing", 5000), 1500); }
      $("skipHint").classList.add("hidden");
      if (G.introLen > 5) { Golf.UI.lowerThird(null); G.introLen = 4.4; }
      if (G.pendingCut) { const cut = G.pendingCut; G.pendingCut = null; if (this.cutaway(cut)) return; }
      G.state = "address";
      this.addressCamera(false);
      this.markPred();
    },

    nextHole() {
      if (G.mode === "mp") return;          // the host moves everyone on
      if (G.scores[G.hi] == null) return;
      if (this.roundOver()) return;
      Golf.UI.close();
      G.roundPos++;
      this.loadHole(G.order ? G.order[G.roundPos] : G.hi + 1);
    },

    /** Tutorial: the putt dropped — put the ball back near the cup so the scene stays live under the last card. */
    toAddressAfterTutorialHole() { setTimeout(() => { if (G.tutorial && G.hole) Golf.Tutorial.toGreen(); }, 900); },

    roundOver() {
      if (G.career && G.career.match && Golf.Career.matchDecided()) return true;
      return G.order ? G.roundPos >= G.order.length - 1 : G.hi >= 8;
    },

    finishHole(strokes, pickedUp) {
      if (G.tutorial) { Golf.Tutorial.holed(strokes); this.toAddressAfterTutorialHole(); return; }   // nothing is scored in the tutorial
      if (G.mode === "attract") { setTimeout(() => this.attractNext(), 1500); return; }
      G.scores[G.hi] = strokes;
      if (G.mode === "mp") {
        Golf.Multi.holed(strokes);
        const d0 = strokes - G.hole.par, nm = { "-3": "Albatross", "-2": "Eagle", "-1": "Birdie", 0: "Par", 1: "Bogey", 2: "Double Bogey" };
        Golf.UI.toast(`${strokes === 1 ? "HOLE IN ONE!" : nm[d0] || (d0 > 0 ? "+" + d0 : d0)} — waiting for the others`, 2600);
        Golf.UI.refresh(); return;
      }
      if (G.career && Golf.Career.onHoleDone(strokes)) { Golf.UI.refresh(); return; }
      if (this.roundOver() && G.mode === "round" && !G.career) {
        const c = G.course, tot = G.order.reduce((a, i) => a + (G.scores[i] || 0), 0), par = G.order.reduce((a, i) => a + c.holes[i].par, 0);
        Golf.Online.saveRound({ courseId: c.id, course: c.name, holesKey: (G.setup && G.setup.holes) || "all", holesLabel: G.order.length + " holes", total: tot, toPar: tot - par, mp: false });
      }
      const d = strokes - G.hole.par;
      const names = { "-3": "Albatross", "-2": "Eagle", "-1": "Birdie", 0: "Par", 1: "Bogey", 2: "Double Bogey", 3: "Triple Bogey" };
      const title = pickedUp ? "Picked up" : strokes === 1 ? "HOLE IN ONE!" : names[d] || (d > 0 ? `+${d}` : `${d}`);
      const last = this.roundOver();
      if (!last && G.order) this.prefetchHole(G.order[(G.roundPos || 0) + 1]);
      Golf.UI.holeComplete(strokes, last ? `Round complete — ${G.scores.reduce((a, b) => a + b, 0)} (${this.toPar() === 0 ? "E" : this.toPar() > 0 ? "+" + this.toPar() : this.toPar()})` : title, last);
      Golf.UI.refresh();
    },

    // ------------------------------------------------------------------ planning
    /** Pick a sensible club, shot type and target for the current lie. */
    autoPlan() {
      const H = G.hole, b = G.ball, pin = H.pin;
      const d = Math.hypot(pin.x - b.x, pin.y - b.y);
      const C = Golf.Clubs, idx = (id) => C.index(id);
      let ci, type = "normal", target = null;
      const lieSpeed = (Golf.SURFACES[G.lie].lie || { speed: 1 }).speed;
      if (G.lie === "green" || (G.lie === "fringe" && d < 14)) { ci = idx("P"); target = pin; }
      else if (G.lie === "bunker" && d < 60) { ci = idx("SW"); type = "splash"; target = pin; }
      else if (d <= 30 && G.lie !== "deep") {
        // chips: SW close, GW further out; PW only for long running chips with lots of green to work with
        const roll = Math.hypot(pin.x - b.x, pin.y - b.y) - Math.max(0, Math.hypot(H.green.x - b.x, H.green.y - b.y) - H.green.r);
        ci = idx(d > 26 && roll > 18 ? "PW" : d > 16 ? "GW" : "SW"); type = "chip"; target = pin;
      }
      else if (d <= 72 && G.lie !== "deep") { ci = idx("SW"); type = "pitch"; target = pin; }
      else {
        ci = -1;
        for (let i = C.clubs.length - 2; i >= 0; i--) {
          const c = C.clubs[i];
          if (c.id === "D" && G.lie !== "tee") continue;
          if (["2i", "4H", "5H", "5W"].includes(c.id)) continue; // keep the auto-bag simple
          if (c.stock.carry * lieSpeed >= d - 4) { ci = i; break; }
        }
        if (ci < 0) ci = G.lie === "tee" ? idx("D") : idx("3W");
        const c = C.clubs[ci];
        if (c.stock.carry * lieSpeed >= d - 10) target = pin;
        else {
          const reach = c.stock.carry * lieSpeed;
          let best = null, bs = -1;
          for (let k = 0; k < H.pts.length; k++) { const p = H.pts[k]; if (Math.hypot(p.x - b.x, p.y - b.y) <= reach && H.cum[k] > bs) { bs = H.cum[k]; best = p; } }
          target = best || pin;
        }
      }
      G.clubIdx = ci; G.type = type; G.planPower = null; G.retarget = false;
      G.shape = { curve: 0, height: 0, spin: 0 };
      this.configureGolfer();
      this.setTarget(target, false);
    },

    setTarget(p, user) {
      if (user && G.state !== "address") return;
      G.retarget = false;
      const H = G.hole;
      G.target = { x: p.x, y: p.y, z: H.heightAt(p.x, p.y) };
      G.aim = Math.atan2(G.target.x - G.ball.x, -(G.target.y - G.ball.y));
      Golf.Golfer.place(G.ball, G.aim);
      Golf.Swing.difficulty = this.swingDifficulty();
      this.markPred();
      if (user) Golf.Audio.ensure();
    },

    nudgeAim(dAng) {
      const d = Math.hypot(G.target.x - G.ball.x, G.target.y - G.ball.y);
      const a = G.aim + dAng;
      this.setTarget({ x: G.ball.x + Math.sin(a) * d, y: G.ball.y - Math.cos(a) * d }, true);
    },
    nudgeDist(dd) {
      const d = Math.max(1, Math.hypot(G.target.x - G.ball.x, G.target.y - G.ball.y) + dd);
      this.setTarget({ x: G.ball.x + Math.sin(G.aim) * d, y: G.ball.y - Math.cos(G.aim) * d }, true);
    },

    setClub(i, user) {
      if (user && i !== G.clubIdx) Golf.Audio.clubClick();
      const nC = Golf.Clubs.clubs.length; G.clubIdx = ((i % nC) + nC) % nC;   // wraps: past the driver -> putter and back
      const avail = Golf.Clubs.shotTypesFor(this.club(), G.lie);
      if (!avail.includes(G.type)) G.type = avail.includes("splash") && G.lie === "bunker" ? "splash" : "normal";
      if (this.club().putter) { G.target = { ...G.hole.pin }; G.aim = Math.atan2(G.target.x - G.ball.x, -(G.target.y - G.ball.y)); }
      this.clampShape();
      this.configureGolfer();
      if (!this.club().putter && G.planPower != null && user) G.retarget = true;
      this.markPred();
      Golf.UI.refresh();
    },
    cycleClub(d) { if (G.state === "address") this.setClub(G.clubIdx + d, true); },
    // (setClub with user=true re-projects the distance for the new club)
    setType(k) { if (Golf.Clubs.shotTypesFor(this.club(), G.lie).includes(k)) { if (k !== G.type) Golf.Audio.typeTick(); G.type = k; Golf.Golfer.setShot(k, G.lie); Golf.Golfer.place(G.ball, G.aim); Golf.Swing.difficulty = this.swingDifficulty(); if (G.planPower != null) G.retarget = true; this.markPred(); Golf.UI.refresh(); } },
    setShape(key, v) { G.shape[key] = Math.round(U.clamp(v, -1, 1) * 100) / 100; this.clampShape(); if (G.planPower != null && !this.club().putter) G.retarget = true; this.markPred(); Golf.UI.refresh(); },

    configureGolfer() {
      Golf.Golfer.setShot(G.type, G.lie);
      Golf.Golfer.configure(this.club());
      Golf.Golfer.place(G.ball, G.aim);
      Golf.Swing.putting = !!this.club().putter;
      Golf.Swing.difficulty = this.swingDifficulty();
    },

    shotCtx() {
      return { club: this.club(), lie: G.lie, type: G.type, shape: G.shape, aim: G.aim,
        pos: { x: G.ball.x, y: G.ball.y, z: G.ball.z + (G.lie === "tee" ? 0.03 : 0) }, hole: G.hole, profile: Golf.Clubs.profile, plugged: !!G.plugged,
        lefty: Golf.Golfer.lefty };
    },

    markPred() { G.predDirty = performance.now(); },

    computePrediction() {
      const H = G.hole, club = this.club(), b = G.ball, t = G.target;
      if (!t) return;
      const dT = Math.hypot(t.x - b.x, t.y - b.y);
      if (club.putter) {
        const dPin = Math.hypot(H.pin.x - b.x, H.pin.y - b.y);
        G.puttScale = Golf.Putting.scaleFor(Math.max(dPin, dT), H.pin.z - b.z);
        const power = Golf.Putting.targetPower(H, b, G.aim, dT, G.puttScale);   // assisted: slope handled · simulation: flat-green pace, judge the slope yourself
        const preview = Golf.Putting.preview(H, b, G.aim, dT);
        const aimPts = [];
        for (let k = 0; k <= 30; k++) { const s = (dT * k) / 30; const x = b.x + Math.sin(G.aim) * s, y = b.y - Math.cos(G.aim) * s; aimPts.push({ x, y, z: H.heightAt(x, y) }); }
        G.pred = { power, puttRoll: dT };
        Golf.Scene.showPutt(preview, aimPts);
        Golf.Scene.showAim({ visible: false });
      } else {
        // Plans for the lie, shot type and shape automatically. Wind and a sloping stance are the player's job.
        const ctx = this.shotCtx();
        const full = Golf.Shot.predict({ ...ctx, fast: true }, 1);
        G.maxCarry = full.carry;
        let power, sim;
        if (G.retarget && G.planPower != null) {
          // club / spin / trajectory / shot-type change: keep the same swing, move the projected distance
          power = G.planPower;
          sim = power >= 0.999 ? full : Golf.Shot.predict({ ...ctx, fast: true }, power);
          const nd = G.type === "chip" ? sim.total : sim.carry;
          if (nd > 1) { const x = b.x + Math.sin(G.aim) * nd, y = b.y - Math.cos(G.aim) * nd; G.target = { x, y, z: H.heightAt(x, y) }; }
        } else {
          power = G.type === "chip" ? Golf.Shot.powerForTotal(ctx, dT) : Golf.Shot.powerForCarry(ctx, dT);
          sim = power >= 0.999 ? full : Golf.Shot.predict({ ...ctx, fast: true }, power);
          G.planPower = power;
        }
        G.retarget = false;
        G.pred = { power, carry: sim.carry, total: sim.total };
        // blue shot-shape line: the opening part of the planned flight (bends with draw/fade, height)
        const air = sim.frames.filter((f) => f.m === 0);
        const cut = sim.flightTime * 0.62;
        G.shotLine = air.filter((f) => f.t <= cut);
        Golf.Scene.showPutt(null, null);
        Golf.Scene.showShotLine(G.shotLine);
        Golf.Scene.showAim({ target: G.target, visible: true });
      }
      Golf.UI.refresh();
    },

    // ------------------------------------------------------------------ the shot
    strike(sw) {
      if (G.state !== "address") return;
      const H = G.hole, club = this.club();
      G.lastTrail = Golf.Swing.trail.slice();
      Golf.UI.swingDial(sw, G.lastTrail, !!G.practice);
      if (G.calib) { this.calibSwing(sw); return; }
      if (G.practice) { // practice swing: full motion and feedback, no ball, no stroke
        Golf.Audio.whoosh(sw.power);
        Golf.Golfer.startFollow(sw.power);
        G.practiceBusy = true;
        setTimeout(() => { Golf.Golfer.resetAddress(); G.practiceBusy = false; }, 1300);
        return;
      }
      G.lastSwing = sw;
      G.view = "auto"; this.openShapeMenu(false); G.keys && G.keys.clear();
      G.strokes++;
      G.shotStart = { ...G.ball, lie: G.lie };
      Golf.Audio.impact(sw.quality, club.putter);
      Golf.Golfer.startFollow(sw.power);
      let launch, factors = null;
      if (G.previewOn) this.puttPreview(false);
      if (club.putter) launch = Golf.Putting.launch({ pos: { ...G.ball }, aim: G.aim, power: sw.power, swing: sw, scaleYd: G.puttScale });
      else ({ launch, factors } = Golf.Shot.computeLaunch({ ...this.shotCtx(), swing: sw }));
      const mpSeed = G.mode === "mp" ? Golf.Multi.shotSeed() : null;
      const sim = Golf.Physics.simulate(launch, H, mpSeed != null ? { rng: U.mulberry32(mpSeed) } : {});
      if (mpSeed != null) Golf.Multi.recordShot(launch, mpSeed, G.ball);
      G.plugged = false;
      G.lastShot = { sim, frames: sim.frames, launch, factors, clubName: club.name, clubId: club.id, putt: !!club.putter, type: G.type, sw,
        expectedCarry: G.pred ? G.pred.carry : null, start: { ...G.ball, lie: G.lie }, fired: new Set(), landSide: Math.random() < 0.5 ? -1 : 1, aim: G.aim, clubIdx: G.clubIdx };
      G.state = "flight"; G.playT = 0; G.fast = false;
      // first moment the ball's path comes within 10 ft (horizontally) of the cup, if ever
      {
        const pin = H.pin, R = 10 / 3, fr = sim.frames; G.lastShot.hbT = null;
        for (let k = 1; k < fr.length && G.lastShot.hbT == null; k++) {
          const a = fr[k - 1], b = fr[k], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
          const u = L2 > 1e-9 ? U.clamp(((pin.x - a.x) * dx + (pin.y - a.y) * dy) / L2, 0, 1) : 0;
          if (Math.hypot(a.x + dx * u - pin.x, a.y + dy * u - pin.y) < R) G.lastShot.hbT = a.t + (b.t - a.t) * u;
        }
        if (G.lastShot.hbT == null && sim.result === "holed") G.lastShot.hbT = sim.frames.length ? sim.frames[sim.frames.length - 1].t : 0;
      }
      // bunker shots throw sand (more for splash/explosion shots)
      if (G.lie === "bunker" && !club.putter) Golf.Scene.spawnSand(G.ball, G.aim, G.course.theme.bunker, G.type === "splash" ? 1 : 0.65);
      // full iron / wedge shots off turf take a divot (flies out ahead, leaves a scar)
      // divot size: wedges and short irons dig the biggest (steeper, shorter shots); long irons skim a thin strip; pitches take a small one, chips just brush
      if ((club.type === "iron" || club.type === "wedge" || club.type === "hybrid") && (sim.carry || 0) > 25 && G.type !== "chip" && ["fairway", "firstCut", "rough", "tee", "deep"].includes(G.lie)) {
        const byDist = U.clamp(1.75 - (sim.carry || 0) / 150, 0.45, 1.6), byType = { pitch: 0.75, flop: 0.6, punch: 1.15, stinger: 0.8, knock: 0.9 }[G.type] || 1;
        const sz = byDist * byType * (club.type === "hybrid" ? 0.55 : 1) * (G.lie === "tee" ? 0.6 : G.lie === "rough" || G.lie === "deep" ? 0.8 : 1) * (Golf.Env.wx().plug ? 1.25 : 1);
        Golf.Scene.spawnDivot(G.ball, G.aim, sz, G.lie === "rough" || G.lie === "deep" ? G.course.theme.rough : G.lie === "tee" ? G.course.theme.tee : G.course.theme.fairway, U.clamp((club.loft - 18) / 40, 0.2, 1), { lie: G.lie, wet: !!Golf.Env.wx().plug });
      }
      Golf.Scene.clearTracer(); Golf.Scene.showAim({ visible: false }); Golf.Scene.showPutt(null, null);
      Golf.UI.result(null);
      if (G.debug) this.showDebug();
    },

    playback(dt, shot, isReplay) {
      const frames = shot.frames, sim = shot.sim;
      if (isReplay && G.playT < 0) {   // swing pre-roll: takeaway to the top, then down to impact as playT reaches 0
        // the player's own tempo: settle at address, then backswing and downswing so impact lands on playT = 0
        const pw = Math.min(1, (shot.sw && shot.sw.power) || 1), Gf = Golf.Golfer, TL = Gf.timeline(), t = G.playT + 1.7, t0 = Math.max(0, 1.7 - TL.back - TL.down);
        if (t < t0) Gf.drive(0, 0, "back");
        else if (t < t0 + TL.back) Gf.drive(pw * TL.ease((t - t0) / TL.back), 0, "back");
        else Gf.drive(pw, U.clamp((t - t0 - TL.back) / TL.down, 0, 1), "forward");
        G.playT += dt * (G.fast ? 4 : 1);
        if (G.playT >= 0) { Gf.startFollow(pw); G.playT = 0; }
        Golf.Scene.setBall(shot.start, shot.start.lie === "tee"); Golf.Scene.ball.visible = true;
        Golf.Camera.setMode("replay");
        this._camCtx = { ball: shot.start, replay: { start: shot.start, carryPoint: sim.carryPoint || sim.rest, apex: sim.apex }, replayAngle: G.replayAngle ?? 3, pin: G.hole.pin, golferSide: Gf.lefty ? -1 : 1 };
        return false;
      }
      // slow motion around a spin-back so you can watch it skip and zip back
      const sb = sim.events.find((e) => e.type === "spinback");
      const firstB = sim.events.find((e) => e.type === "bounce");
      const slowMo = sb && firstB && !shot.putt && G.playT > firstB.t - 0.25 && G.playT < sb.t + 1.4 ? 0.5 : 1;
      const step = dt * (G.fast ? 4 : 1) * slowMo;
      G.playT += step;
      const f = Golf.Physics.sample(frames, G.playT);
      Golf.Scene.spinBall(shot.launch.dir, -(f.w || 0) * step * 0.25);
      Golf.Scene.setBall(f, false);
      Golf.Scene.ball.visible = true;
      if (!shot.putt && (this._trc = (this._trc || 0) + 1) % 2 === 0) Golf.Scene.updateTracer(frames, Math.min(G.playT, sim.flightTime || G.playT));
      if (!isReplay) {
        for (let i = 0; i < sim.events.length; i++) {
          const e = sim.events[i];
          if (e.t <= G.playT && !shot.fired.has(i)) {
            shot.fired.add(i);
            if (e.type === "bounce") { Golf.Audio.thud(e.vn); if (!shot.putt && !shot.marked) { shot.marked = true; Golf.Scene.pitchMark(e.x, e.y, e.surface, e.vn); } if (Golf.Env.wx().roll > 1 && e.vn > 2 && !["water", "bunker"].includes(e.surface)) Golf.Scene.wetSplash(e.x, e.y, G.hole.heightAt(e.x, e.y)); }
            if (e.type === "water") { Golf.Audio.splash(); Golf.UI.toast("Splash!"); }
            if (e.type === "holed") { Golf.Audio.cup(); Golf.Audio.cheer(); }
            if (e.type === "lip") Golf.UI.toast("Lipped out!");
            if (e.type === "lipin") Golf.UI.toast("Lipped in!");
            if (e.type === "tree") Golf.UI.toast(e.trunk ? "Off the trunk!" : e.bush ? "Into the bushes" : "Through the trees");
            if (e.type === "crowd") { Golf.UI.toast(e.stand ? "Off the grandstand!" : "Off a spectator!", 1600); Golf.Audio.thud(2); }
          }
        }
      }
      // camera choreography
      const back = Golf.Physics.sample(frames, Math.max(0, G.playT - 0.2));
      let fd = { x: f.x - back.x, y: f.y - back.y }; const fl = Math.hypot(fd.x, fd.y);
      fd = fl > 0.05 ? { x: fd.x / fl, y: fd.y / fl } : (this._fd || { x: Math.sin(G.aim), y: -Math.cos(G.aim) });
      this._fd = fd;
      const landT = sim.carryPoint ? sim.flightTime : 0;
      const cam = Golf.Camera, pin = G.hole.pin;
      const startD = Math.hypot(shot.start.x - pin.x, shot.start.y - pin.y);
      const landD = sim.carryPoint ? Math.hypot(sim.carryPoint.x - pin.x, sim.carryPoint.y - pin.y) : 999;
      // heartbeat: a shot from 50+ yds whose path passes within 10 ft of the hole at any point
      // (flying over it, rolling through, holing out or stopping close) — fires just before it gets there
      // the sim already knows, so it starts the moment the ball is struck and beats until the ball gets there
      if (!isReplay && !shot.putt && startD > 50 && !shot.hb && shot.hbT != null) {
        shot.hb = true; Golf.Audio.heartbeat(Math.min(16, Math.ceil(shot.hbT / 0.62) + 2)); Golf.UI.pulse(true);
      }
      // a few situational cameras (same situation -> same camera, not something new every shot)
      const par3Tee = G.hole.par === 3 && shot.start.lie === "tee";
      const approach = !par3Tee && startD > 60 && landD < 25 && sim.carry > 60;
      if (isReplay) cam.setMode("replay");
      else if (shot.putt) cam.setMode(G.playT < 0.6 ? "putt" : "follow");
      // shots over 40 yds: stay behind the golfer a moment so you see the strike, the divot and the ball climbing away
      else if (G.playT < (!shot.putt && ((sim.carry || 0) > 40 || shot.start.lie === "bunker") ? (shot.start.lie === "bunker" ? 1.3 : 1.8) : 0.5)) cam.setMode("hold", { at: { ...shot.start, z: shot.start.z ?? G.hole.heightAt(shot.start.x, shot.start.y) } });
      else if (sb && firstB && G.playT > firstB.t - 0.35) cam.setMode("spincam", { side: shot.landSide });
      else if (par3Tee && landT && G.playT > landT - 1.3) cam.setMode("flagView");
      else if (approach && landT && G.playT > landT - 1.1) cam.setMode("greenBird");
      else if (sim.carry > 60 && landT > 2 && G.playT < landT - 1.5) cam.setMode("flight");
      else if (sim.carry > 40) cam.setMode("landing", { side: shot.landSide });
      else cam.setMode("follow");
      this._camCtx = { ball: { x: f.x, y: f.y, z: f.z }, flightDir: fd, shotDir: { x: Math.sin(shot.launch.dir), y: -Math.cos(shot.launch.dir) }, landingPoint: sim.carryPoint || f,
        replay: { start: shot.start, carryPoint: sim.carryPoint || sim.rest, apex: sim.apex }, replayAngle: G.replayAngle ?? 3, pin, golferSide: Golf.Golfer.lefty ? -1 : 1, playT: G.playT };
      return G.playT >= frames[frames.length - 1].t + 0.05;
    },

    onRest() {
      const shot = G.lastShot, sim = shot.sim, H = G.hole;
      if (G.mode !== "range" && G.mode !== "putting") {   // the golfer reacts to how it finished
        const dPin = Math.hypot(sim.rest.x - H.pin.x, sim.rest.y - H.pin.y), startD = Math.hypot(shot.start.x - H.pin.x, shot.start.y - H.pin.y);
        if (sim.result === "holed" && startD > 3) Golf.Golfer.react("great");
        else if (sim.result === "water" || sim.result === "oob") Golf.Golfer.react("bad");
        else if (!shot.putt && startD > 40 && dPin < 4) Golf.Golfer.react("good");
      }
      if (shot.hb) setTimeout(() => Golf.UI.pulse(false), 900);
      if (G.mode === "range" || G.mode === "putting") { this.practiceRest(shot); return; }
      if (G.career && Golf.Career && G.career.kind !== "practice") Golf.Career.ballShot(sim, shot);   // balls wear out / get lost
      if (Golf.Announcer && G.mode !== "attract") {   // the commentary box
        const nm = (G.career && Golf.Career.st ? Golf.Career.st.name : G.player) || "the player";
        const lieAfter = ["holed", "water", "oob"].includes(sim.result) ? null : H.surfaceAt(sim.rest.x, sim.rest.y);
        try { Golf.Announcer.shot({ name: nm.split(" ")[0] === nm ? nm : nm.split(" ").slice(-1)[0], shot, sim, hole: H, lieAfter, startLie: G.shotStart && G.shotStart.lie, strokes: G.strokes, pressure: G.pressure }); } catch (e) { console.warn("announcer", e); }
      }
      if (sim.result === "holed") {
        Golf.UI.toast(G.strokes === 1 ? "HOLE IN ONE!" : "In the hole!", 2500);
        if (!shot.putt && G.shotStart.lie !== "green" && G.mode !== "attract") {   // holed from off the green: replay it until the player clicks
          G.state = "holeReplay"; G.playT = 0; Golf.Scene.clearTracer(); Golf.UI.replayBar(true);
          Golf.UI.holeOutBanner(G.strokes === 1 ? "HOLE IN ONE!" : G.strokes - G.hole.par <= -2 ? "EAGLE!" : "HOLED OUT!");
          return;
        }
        G.state = "holed";
        Golf.Scene.ball.visible = false;
        { const Hh = G.hole, n = G.strokes; setTimeout(() => { if (G.hole === Hh && G.state === "holed" && G.scores[G.hi] == null) this.finishHole(n, false); }, 1600); }   // v31: never score a hole twice
        return;
      }
      if ((sim.result === "water" || sim.result === "oob") && G.mode === "attract") { G.ball = { ...shot.start }; G.lie = shot.start.lie || "fairway"; G.state = "rest"; G.restT = 0; return; }
      if (sim.result === "water" || sim.result === "oob") { this.offerRelief(shot); return; }
      G.ball = { x: sim.rest.x, y: sim.rest.y, z: H.heightAt(sim.rest.x, sim.rest.y) };
      G.lie = H.surfaceAt(G.ball.x, G.ball.y);
      G.plugged = !!sim.plugged && G.lie === "bunker";
      if (G.plugged) setTimeout(() => Golf.UI.toast("Plugged in the bunker — a buried lie", 2400), 300);
      // finished out among the gallery: the fans crowd round to have a look
      Golf.Scene.poolCrowd(G.ball, H.pin, G.lie === "deep");   // fans only gather round the ball in the deep rough; elsewhere they just step out of the way
      if (G.strokes >= 10) { G.state = "holed"; const Hh = G.hole; setTimeout(() => { if (G.hole === Hh && G.scores[G.hi] == null) this.finishHole(10, true); }, 1200); return; }
      G.state = "rest"; G.restT = 0;
      if (G.debug) this.showDebug();
    },

    // ------------------------------------------------------------------ penalties (Rules of Golf)
    /** Build the real-life relief options for a ball in a penalty area or out of bounds. */
    offerRelief(shot) {
      const H = G.hole, sim = shot.sim, pin = H.pin;
      const dPin = (p) => Math.hypot(p.x - pin.x, p.y - pin.y);
      const inPA = (x, y) => !!Golf.Course.inPenaltyArea(H, x, y);                 // inside the red/yellow line
      const dry = (x, y) => !H.waterAt(x, y) && !inPA(x, y) && H.surfaceAt(x, y) !== "oob";
      const slopeDeg = (x, y) => { const n = H.normalAt(x, y); return Math.acos(Math.min(1, Math.abs(n.z))) * 180 / Math.PI; };
      const blocked = (x, y) => (H.treesNear ? H.treesNear(x, y) : H.trees).some((t) => Math.hypot(t.x - x, t.y - y) < Math.max(1.2, (t.trunk || 0.4) + 1));
      /** A spot you can actually hit from: dry, outside the line, not sand, not under a tree, gentle slope. */
      const playable = (x, y, maxSlope = 8) => dry(x, y) && H.surfaceAt(x, y) !== "bunker" && !blocked(x, y) && slopeDeg(x, y) <= maxSlope;
      const at = (x, y) => ({ x, y, z: H.heightAt(x, y), lie: H.surfaceAt(x, y) });
      const lieRank = { fairway: 0, fringe: 1, firstCut: 1, tee: 1, rough: 2, green: 2, deep: 3, bunker: 4 };
      const opts = [];
      const sd = { key: "sd", label: "Stroke and distance", strokes: 1, desc: "Replay the shot.", pos: { ...G.shotStart, lie: G.shotStart.lie } };

      if (sim.result === "water") {
        const ev = sim.events.find((e) => e.type === "water");
        const water = H.waterAt(ev.x, ev.y) || H.water[0];
        // estimated point where the ball last crossed the RED/YELLOW LINE (the penalty-area margin), not the water's edge
        let E = null;
        for (const f of shot.frames) { if (f.t > ev.t) break; if (!inPA(f.x, f.y) && !H.waterAt(f.x, f.y)) E = { x: f.x, y: f.y }; }
        if (!E) E = { x: shot.start.x, y: shot.start.y };
        const color = water.color || "yellow";
        opts.push(sd);
        // back-on-the-line: keep the crossing point between the hole and the drop
        const dx = E.x - pin.x, dy = E.y - pin.y, l = Math.hypot(dx, dy) || 1;
        for (let k = 1, found = false; k < 250 && !found; k += 0.5) {
          for (const lim of [8, 12]) {   // first spot back on the line you can hit from (gentle slope preferred)
            const x = E.x + (dx / l) * (k + 1.5), y = E.y + (dy / l) * (k + 1.5);
            if (playable(x, y, lim) && (lim === 8 || k > 60)) { opts.push({ key: "line", label: "Back-on-the-line relief", strokes: 1, desc: "Drop back on the line.", pos: at(x, y) }); found = true; break; }
          }
        }
        if (color === "red") { // lateral relief: two club-lengths from where it crossed the red line, no nearer the hole
          let best = null;
          const tryRing = (rMax, maxSlope) => {
            for (let r = 0.5; r <= rMax; r += 0.5) for (let a = 0; a < 32; a++) {
              const x = E.x + Math.cos((a / 32) * Math.PI * 2) * r, y = E.y + Math.sin((a / 32) * Math.PI * 2) * r;
              if (!playable(x, y, maxSlope) || dPin({ x, y }) < dPin(E) - 0.05) continue;
              const p = at(x, y), rk = (lieRank[p.lie] ?? 3) + slopeDeg(x, y) * 0.15 + r * 0.05;
              if (!best || rk < best.rk) best = { ...p, rk };
            }
          };
          tryRing(2.5, 8);
          if (!best) tryRing(2.5, 14);              // the relief area is all bank: take the flattest spot in it
          if (!best) tryRing(8, 10);                // nothing hittable: nearest playable spot just outside
          if (best) opts.push({ key: "lateral", label: "Lateral relief", strokes: 1, desc: "Two club-lengths, no nearer.", pos: best });
        }
        if (H.dropZone) opts.push({ key: "dz", label: "Drop zone", strokes: 1, desc: "Marked drop zone.", pos: at(H.dropZone.x, H.dropZone.y) });
        this.showRelief(`${color === "red" ? "Red" : "Yellow"} penalty area`, "Your ball is in the water. One penalty stroke, then choose your relief:", opts);
      } else {
        // OB: stroke and distance, or the alternative Local Rule E-5 (2 strokes)
        let X = null;
        for (const f of shot.frames) if (H.surfaceAt(f.x, f.y) !== "oob") X = { x: f.x, y: f.y };
        opts.push(sd);
        if (X) {
          // nearest fairway (or centerline) point not nearer the hole, then drop just outside its edge
          let F = null, fd = Infinity;
          for (const ref of [H.fwPts, H.pts]) {
            if (!ref || F) continue;
            for (const p of ref) { if (dPin(p) < dPin(X) - 1) continue; const d = Math.hypot(p.x - X.x, p.y - X.y); if (d < fd) { fd = d; F = p; } }
          }
          if (F) {
            const ddx = X.x - F.x, ddy = X.y - F.y, ll = Math.hypot(ddx, ddy) || 1;
            let p = null;
            for (let k = 0; k <= ll; k += 0.5) {
              const x = F.x + (ddx / ll) * k, y = F.y + (ddy / ll) * k, s = H.surfaceAt(x, y);
              if (s !== "fairway" && s !== "bunker" && s !== "tee" && dry(x, y)) { p = at(x + (ddx / ll) * 1, y + (ddy / ll) * 1); break; }
            }
            if (p && dry(p.x, p.y)) opts.push({ key: "e5", label: "Local Rule E-5", strokes: 2, desc: "Drop by the fairway edge.", pos: p });
          }
        }
        this.showRelief("Out of bounds", "Your ball is out of bounds. Choose how to continue:", opts);
      }
    },

    showRelief(title, sub, opts) {
      G.state = "penalty"; G.reliefOpts = opts;
      G.reliefTitle = title; G.reliefSub = sub;
      Golf.UI.relief(title, sub, opts.map((o) => ({ ...o, toPin: Math.hypot(o.pos.x - G.hole.pin.x, o.pos.y - G.hole.pin.y), lieName: (Golf.SURFACES[o.pos.lie] || {}).name || o.pos.lie })),
        (i) => this.previewRelief(i));
      this._camCtx = null;
    },

    /** Fly to the drop spot and show the next shot before committing to the option. */
    previewRelief(i) {
      const o = G.reliefOpts && G.reliefOpts[i]; if (!o) return;
      G.state = "penaltyPreview"; G.previewIdx = i;
      const pin = G.hole.pin, p = { x: o.pos.x, y: o.pos.y, z: G.hole.heightAt(o.pos.x, o.pos.y) };
      G.previewBall = p;
      G.previewAim = Math.atan2(pin.x - p.x, -(pin.y - p.y));
      Golf.Scene.setBall(p, o.pos.lie === "tee");
      Golf.Camera.user = { yaw: 0, pitch: 0.6, zoom: 1.6 };
      Golf.Camera.setMode("address");
      Golf.UI.reliefPreview(o, Math.hypot(pin.x - p.x, pin.y - p.y), (ok) => (ok ? this.takeRelief(i) : this.backToRelief()));
    },
    backToRelief() {
      G.state = "penalty"; G.previewBall = null;
      Golf.Camera.user = { yaw: 0, pitch: 0, zoom: 1 };
      this.showRelief(G.reliefTitle, G.reliefSub, G.reliefOpts);
    },

    takeRelief(i) {
      const o = G.reliefOpts && G.reliefOpts[i]; if (!o) return;
      Golf.UI.relief(null); G.previewBall = null; Golf.Camera.user = { yaw: 0, pitch: 0, zoom: 1 };
      G.strokes += o.strokes;
      G.ball = { x: o.pos.x, y: o.pos.y, z: G.hole.heightAt(o.pos.x, o.pos.y) };
      G.reliefOpts = null;
      Golf.UI.toast(`${o.label} · +${o.strokes} penalty stroke${o.strokes > 1 ? "s" : ""}`, 2600);
      if (G.strokes >= 10) { G.state = "holed"; const Hh = G.hole; setTimeout(() => { if (G.hole === Hh && G.scores[G.hi] == null) this.finishHole(10, true); }, 900); return; }
      G.state = "rest"; G.restT = 1.6;
    },

    toAddress() {
      G.lie = G.hole.surfaceAt(G.ball.x, G.ball.y);
      if (G.lie === "water" || G.lie === "oob") G.lie = "rough";
      if (G.mode === "mp") setTimeout(() => Golf.Multi.afterMyShot(), 0);   // my shot resolved -> publish & pass the turn
      Golf.Golfer.resetAddress();
      Golf.Scene.setBall(G.ball, G.lie === "tee");
      Golf.Scene.clearTracer();
      try { Golf.Scene.queueGrass(G.ball, G.hole); } catch (e) { /* cosmetic */ }   // v33: real blades round the ball
      if (G.career && Golf.Career) Golf.Career.shotPressure();   // tricky lies / standings raise the heart rate
      this.autoPlan();
      G.state = "address";
      Golf.Camera.user = { yaw: 0, pitch: 0, zoom: 1 };
      this.addressCamera(false);
      const onGreen = this.club().putter && (G.lie === "green" || G.lie === "fringe");
      if (onGreen !== !!G.greenRead) this.toggleGreenRead();
      else if (onGreen && G.greenRead) Golf.Scene.showPuttGrid(G.hole, G.ball, G.hole.pin);   // ball moved: redraw the grid here
      if (onGreen) Golf.UI.toast("Green read on — G to hide", 2200);
      G.view = "auto";
      Golf.UI.refresh();
      if (G.mode === "mp" && Golf.Multi.watch) Golf.Multi.startWatch(Golf.Multi.watch.uid);   // still someone else's turn
    },

    addressCamera(snap) {
      if (G.mode === "mp" && Golf.Multi.watch) return;   // the broadcast camera is on whoever is hitting
      const putt = this.club().putter;
      Golf.Camera.setMode(G.view === "target" ? "overhead" : putt ? "putt" : "address", { snap });
    },

    replay() {
      if (!G.lastShot || (G.state !== "address" && G.state !== "rest")) return;
      G.prevState = G.state; G.state = "replay";
      // the replay starts with the swing itself (golfer back over the ball, same club and shot)
      const ls = G.lastShot, club = Golf.Clubs.clubs[ls.clubIdx] || this.club();
      G.playT = ls.putt ? 0 : -1.7;
      if (!ls.putt) { Golf.Golfer.setShot(ls.type, ls.start.lie); Golf.Golfer.configure(club); Golf.Golfer.place(ls.start, ls.aim); Golf.Golfer.resetAddress(); Golf.Golfer.routine = null; }
      Golf.UI.replayBar(true);
      Golf.Scene.clearTracer(); Golf.Scene.showAim({ visible: false });
      Golf.UI.toast("Replay", 1500);
    },
    /**
     * TV cutaway: another pro (a rival, the leader…) plays this hole earlier in the day and hits a great one.
     * cut = { name, look, lefty, kind: "approach" | "par3" | "chip" | "bunker" | "putt" | "drive", caption }
     * The shot is real physics: launch power and direction are solved so the ball finishes near the planned spot.
     */
    cutaway(cut) {
      const H = G.hole, pin = H.pin, tee = H.tee, U2 = U;
      const dirTo = (a, b) => Math.atan2(b.x - a.x, -(b.y - a.y));
      const ptFromPin = (d, want, around) => {   // a spot ~d yds from the pin (back toward the tee, or anywhere round the green) on the wanted surface
        const base = dirTo(pin, tee); let best = null;
        const offs = around ? Array.from({ length: 24 }, (_, k) => (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.26) : [0, 6, -6, 12, -12, 20, -20, 30, -30].map((o) => o / Math.max(30, d));
        for (const dd of [d, d * 0.85, d * 1.15, d * 0.7, d * 1.3]) for (const off of offs) {
          const ang = base + off, x = pin.x + Math.sin(ang) * dd, y = pin.y - Math.cos(ang) * dd, s = H.surfaceAt(x, y);
          if (want.includes(s)) return { x, y, s };
          if (!best && !["water", "oob"].includes(s)) best = { x, y, s };
        }
        return best;
      };
      let kind = cut.kind, start, lie, holeIt = false, endFt;
      if (kind === "drive" && H.par === 3) kind = "par3";
      if (kind === "par3" && H.par !== 3) kind = "approach";
      if (kind === "par3") { start = { ...tee }; lie = "tee"; endFt = 2 + Math.random() * 8; holeIt = Math.random() < 0.06; }
      else if (kind === "drive") { start = { ...tee }; lie = "tee"; }
      else if (kind === "putt") { const d = 9 + Math.random() * 12, a = Math.random() * 6.28; start = { x: pin.x + Math.sin(a) * d, y: pin.y - Math.cos(a) * d }; if (H.surfaceAt(start.x, start.y) !== "green") { const r = Math.min(d, H.green.r * 0.7); start = { x: pin.x + Math.sin(a) * r, y: pin.y - Math.cos(a) * r }; } lie = "green"; holeIt = true; }
      else if (kind === "chip" || kind === "bunker") {
        const p = kind === "bunker" ? ptFromPin(12 + Math.random() * 14, ["bunker"], true) : ptFromPin(14 + Math.random() * 16, ["rough", "firstCut", "fringe"], true);
        if (!p || (kind === "bunker" && p.s !== "bunker")) kind = "approach"; else { start = p; lie = p.s; holeIt = Math.random() < 0.35; endFt = 1 + Math.random() * 3; }
      }
      if (kind === "approach") { const p = ptFromPin(150 + Math.random() * 70, ["fairway"]); if (!p) return cut.retry ? false : this.cutaway({ ...cut, kind: "putt", retry: true }); start = p; lie = p.s; endFt = 2 + Math.random() * 7; holeIt = Math.random() < 0.05; }
      start.z = H.heightAt(start.x, start.y);
      // the target: the cup (or a few feet beside it)
      const ra = Math.random() * 6.28, rr = holeIt ? 0 : (endFt || 4) / 3;
      const goal = kind === "drive" ? null : { x: pin.x + Math.sin(ra) * rr, y: pin.y - Math.cos(ra) * rr };
      const cl = Golf.Clubs.clubs, Sh = Golf.Shot, sw = (power) => ({ power, tempoErr: 0, pathErr: 0, quality: 1, overswing: 0, grade: "Perfect" });
      const savedPressure = G.pressure; G.pressure = 0;
      let sim = null, launch = null, clubIdx = 0, type = "normal";
      try {
        if (lie === "green") {
          clubIdx = cl.findIndex((c) => c.putter); const D0 = Math.hypot(goal.x - start.x, goal.y - start.y), PS = Golf.Putting.scaleFor(D0 + 2, pin.z - start.z); let aim = dirTo(start, goal), pw = Golf.Putting.powerFor(H, start, aim, D0, PS), best = null;
          for (let k = 0; k < 16; k++) {
            const L0 = Golf.Putting.launch({ pos: { ...start }, aim, power: pw, scaleYd: PS, deterministic: true });
            const s0 = Golf.Physics.simulate(L0, H, { rng: U.mulberry32(4242) });
            const ex = s0.rest.x - goal.x, ey = s0.rest.y - goal.y, err = s0.result === "holed" ? -1 : Math.hypot(ex, ey);
            if (!best || err < best.err) best = { err, L: L0, s: s0 };
            if (err < 0) break;
            const dx = Math.sin(aim), dy = -Math.cos(aim);
            aim -= (ex * -dy + ey * dx) / Math.max(2, D0) * 0.5;
            pw = U2.clamp(pw * (1 - (ex * dx + ey * dy) / Math.max(4, D0) * 0.45), 0.02, 1);
          }
          launch = best.L; sim = best.s;
        } else {
          const want = kind === "drive" ? 330 : Math.hypot(goal.x - start.x, goal.y - start.y);
          const cands = cl.map((c, i) => [c, i]).filter(([c]) => !c.putter && (lie !== "tee" || kind !== "drive" || c.id === "D"));
          type = kind === "bunker" ? "splash" : kind === "chip" ? "chip" : "normal";
          let best = cands[0];
          for (const cc of cands) { const tot = cc[0].stock ? cc[0].stock.total || cc[0].stock.carry : 0; if (Math.abs(tot - want) < Math.abs((best[0].stock ? best[0].stock.total || best[0].stock.carry : 0) - want) && (type === "normal" || cc[0].type === "wedge")) best = cc; }
          if (type !== "normal") best = cands.find(([c]) => c.id === (kind === "bunker" ? "SW" : "GW")) || best;
          const club = best[0]; clubIdx = best[1];
          let aim = goal ? dirTo(start, goal) : dirTo(start, H.green), pw = kind === "drive" ? 1 : 0.9, bestR = null;
          for (let k = 0; k < 18; k++) {
            const { launch: L0 } = Sh.computeLaunch({ club, lie, type, shape: { curve: 0, spin: 0, height: 0 }, aim, pos: { ...start, z: start.z + (lie === "tee" ? 0.03 : 0) }, hole: H, profile: Golf.Clubs.profile, swing: sw(pw), deterministic: true, ignoreSlope: true });
            const s0 = Golf.Physics.simulate(L0, H, { rng: U.mulberry32(4242) });
            if (!goal) { bestR = { L: L0, s: s0 }; break; }
            const ex = s0.rest.x - goal.x, ey = s0.rest.y - goal.y, err = s0.result === "holed" ? -1 : ["water", "oob"].includes(s0.result) ? 999 : Math.hypot(ex, ey);
            if (!bestR || err < bestR.err) bestR = { err, L: L0, s: s0 };
            if (err < 0.5) break;
            const dx = Math.sin(aim), dy = -Math.cos(aim), D2 = Math.max(10, want);
            aim -= (ex * -dy + ey * dx) / D2 * 0.45;                         // damped: bounces and slopes make it touchy
            pw = U2.clamp(pw * (1 - (ex * dx + ey * dy) / D2 * 0.45), 0.15, 1.08);
          }
          launch = bestR.L; sim = bestR.s;
        }
      } catch (e) { console.warn("cutaway", e); G.pressure = savedPressure; return cut.retry ? false : this.cutaway({ ...cut, kind: "putt", retry: true }); }
      G.pressure = savedPressure;
      if (!sim || ["water", "oob"].includes(sim.result)) return cut.retry ? false : this.cutaway({ ...cut, kind: "putt", retry: true });
      const dFt = Math.hypot(sim.rest.x - pin.x, sim.rest.y - pin.y) * 3;
      if (kind !== "drive" && sim.result !== "holed" && dFt > 18) return cut.retry ? false : this.cutaway({ ...cut, kind: cut.kind === "approach" ? "putt" : "approach", retry: true });   // not TV-worthy: try another shot
      const Gf = Golf.Golfer;
      G.cut = { saved: { style: Gf.styleKey, look: { ...Gf.look }, ball: { ...G.ball }, lie: G.lie, lastShot: G.lastShot, clubIdx: G.clubIdx } };
      Gf.setStyle(cut.lefty ? "phil" : "scott", cut.look);
      const startD = Math.round(Math.hypot(start.x - pin.x, start.y - pin.y));
      const what = sim.result === "holed" ? (lie === "green" ? `holes a ${Math.round(startD * 3)}-footer` : lie === "bunker" ? "holes it from the bunker!" : startD > 60 ? `holes it from ${startD} yds!` : "chips in!")
        : kind === "drive" ? `${Math.round(sim.total || 0)}-yard drive` : `${lie === "bunker" ? "From the sand: " : lie === "green" ? "Lag: " : lie === "tee" ? "Tee shot: " : ["rough", "deep"].includes(lie) ? "From the rough: " : ""}${startD} yds → ${Math.max(1, Math.round(dFt))} ft`;
      G.lastShot = { sim, frames: sim.frames, launch, factors: {}, clubName: cl[clubIdx].name, clubId: cl[clubIdx].id, putt: lie === "green", type, sw: sw(1),
        start: { ...start, lie }, fired: new Set(), landSide: 1, aim: launch.dir, clubIdx };
      G.ball = { ...start }; G.lie = lie; G.state = "address";
      G.cut.angle = G.replayAngle; G.replayAngle = ["bunker", "rough", "firstCut", "fringe", "deep"].includes(lie) ? 2 : 0;
      this.replay();
      Golf.UI.replayBar(false);
      Golf.UI.lowerThird(`<small>${esc(cut.caption || "Earlier on this hole")}</small><b>${esc(cut.name)}</b><span>${esc(what)}</span>`);
      if (sim.result === "holed") setTimeout(() => { if (G.cut) Golf.Audio.cheer(); }, (sim.frames[sim.frames.length - 1].t + 1.7) * 1000);
      return true;
    },
    endCutaway() {
      const c = G.cut; if (!c) return; G.cut = null; G.replayAngle = c.angle;
      Golf.UI.lowerThird(null);
      const Gf = Golf.Golfer; Gf.setStyle(c.saved.style, c.saved.look);
      G.ball = c.saved.ball; G.lie = c.saved.lie; G.lastShot = c.saved.lastShot; G.clubIdx = c.saved.clubIdx;
      Golf.Scene.clearTracer(); Golf.Scene.setBall(G.ball, G.lie === "tee");
      G.state = "address"; this.configureGolfer(); Gf.resetAddress(); this.autoPlan(); this.addressCamera(true); this.markPred();
    },
    setReplayAngle(i) { G.replayAngle = i; Golf.UI.replayBar(true); },
    // ---- save a replay: re-play the shot from the start while recording the 3D view, then download it as a video file
    saveReplay() {
      const ls = G.lastShot, cv = Golf.Scene.renderer && Golf.Scene.renderer.domElement;
      if (!ls || (G.state !== "replay" && G.state !== "holeReplay") || this._rec) return false;
      if (!cv || !cv.captureStream || typeof MediaRecorder === "undefined") { Golf.UI.toast("This browser can't record video", 2200); return false; }
      const types = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
      const mime = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || "";
      let rec;
      try { rec = new MediaRecorder(cv.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 8e6 } : undefined); } catch (e) { Golf.UI.toast("Couldn't start recording", 2000); return false; }
      const chunks = [], ext = (rec.mimeType || mime).includes("mp4") ? "mp4" : "webm";
      const name = `BackyardGolf ${G.course.name} Hole ${G.hi + 1} ${ls.clubName}${ls.sim.result === "holed" ? " HOLED" : ""}`.replace(/[^\w\- ]+/g, "").replace(/\s+/g, " ").trim();
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: rec.mimeType || "video/" + ext });
        if (!blob.size) { Golf.UI.toast("Recording failed", 1800); return; }
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${name}.${ext}`;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        Golf.UI.toast("Replay downloaded", 1800);
      };
      this._rec = rec;
      // restart the replay from the top of the swing so the file has the whole shot
      const club = Golf.Clubs.clubs[ls.clubIdx] || this.club();
      G.playT = ls.putt || G.state === "holeReplay" ? 0 : -1.7; ls.fired = new Set();
      if (!ls.putt && G.state === "replay") { Golf.Golfer.setShot(ls.type, ls.start.lie); Golf.Golfer.configure(club); Golf.Golfer.place(ls.start, ls.aim); Golf.Golfer.resetAddress(); Golf.Golfer.routine = null; }
      Golf.Scene.clearTracer();
      rec.start(250);
      Golf.UI.toast("● Recording replay…", 1500); Golf.UI.replayBar(true);
      return true;
    },
    /** Stop a replay recording (when the replay ends or is skipped); the file downloads from onstop. */
    stopRecording() { const r = this._rec; this._rec = null; if (r && r.state !== "inactive") try { r.stop(); } catch (e) { /* */ } },
    endReplay() {
      this.stopRecording();
      Golf.UI.replayBar(false);
      if (G.cut) { setTimeout(() => this.endCutaway(), 1400); G.state = "cutHold"; return; }
      G.state = G.prevState === "rest" ? "rest" : "address"; G.restT = 2;
      Golf.Scene.setBall(G.ball, G.lie === "tee");
      if (!G.lastShot.putt) Golf.Scene.updateTracer(G.lastShot.frames, G.lastShot.sim.flightTime || 0);
      if (!G.lastShot.putt) { Golf.Golfer.resetAddress(); this.configureGolfer(); }
      if (G.state === "address") { this.addressCamera(false); this.markPred(); }
    },

    exitHoleReplay() {
      if (G.state !== "holeReplay") return;
      this.stopRecording();
      Golf.UI.replayBar(false);
      Golf.UI.holeOutBanner(null);
      G.state = "holed"; Golf.Scene.ball.visible = false;
      this.finishHole(G.strokes, false);
    },

    /** Back to the main menu (course select & settings). */
    /** ☰ Menu during play: a small pause menu. Quit leaves the round for the separate home screen. */
    mainMenu() {
      Golf.Swing.reset();
      if (G.hole && !G.atHome) Golf.UI.showPause(); else Golf.UI.showHome();
    },
    quitToHome(fromCareer) {
      if (Golf.Tutorial && Golf.Tutorial.active) return Golf.Tutorial.exit(false);   // tidies the coach card, then comes back here
      if (Golf.Audio && Golf.Audio.setAmbience) Golf.Audio.setAmbience(null);
      if (G.career && !fromCareer && Golf.Career.abandon()) return;   // career: sim the rest / end practice
      Golf.Env.weather = "clear"; Golf.Scene.setWeather("clear");
      if (Golf.Multi && Golf.Multi.code) { Golf.Multi.leave(true); }
      Golf.Swing.reset(); Golf.Scene.unpoolCrowd && Golf.Scene.unpoolCrowd();
      G.hole = null; G.state = "menu"; G.mode = null; G.cups = null;
      Golf.UI.practiceHud(null); Golf.UI.replayBar(false); Golf.UI.pulse(false);
      const tut = document.getElementById("tutorial"); if (tut) tut.classList.add("hidden");
      Golf.UI.showHome();
    },

    // ------------------------------------------------------------------ practice: driving range & putting green
    startPractice(kind, venue = "course") {
      // practice venues keep the classic parkland look (it used to borrow the old 9-hole Pine Hollow's palette)
      const theme = { ...PRACTICE_THEME, treeEvery: venue === "topgolf" ? 0 : venue === "tpi" ? 30 : 16, ...(venue === "topgolf" ? { rough: "#3f9a3a", deep: "#3a8a35", oob: "#2a5a2a", fairway: "#4fb043", fairway2: "#5cbf4e", trees: "none" } : venue === "tpi" ? { rough: "#4c9a38", fairway: "#62b84a", fairway2: "#74c95a" } : {}) };
      G.venue = kind === "range" ? venue : null; G.tgScore = 0; G.tgShots = 0;
      const common = { autoDogleg: false, cornerHazard: null, firmness: 1, wind: [0, 6], theme, roughW: 10, deepW: 30 };
      const course = kind === "range"
        ? { ...common, id: "range", name: venue === "topgolf" ? "Topgolf" : venue === "tpi" ? "Titleist Performance Institute" : "Driving Range", style: "Practice", undulation: venue === "topgolf" ? 0.5 : 2, frame: venue === "topgolf" ? 2 : 8, seed: 5,
            holes: [{ par: 4, len: 330, dog: 0, end: 0, fw: [10, 330, 90], elev: { tee: 2, mid: 0, green: 2, greenLift: 1, teeLift: 1 },
              green: { r: 12, slope: [0.05, 0.05] }, haz: [], targets: [[75, -14, 7], [125, 12, 8], [175, -10, 9], [225, 14, 10], [275, -4, 11]] }] }
        : { ...common, id: "pgreen", name: "Putting Green", style: "Practice", undulation: 1, frame: 4, seed: 9,
            holes: [{ par: 2, len: 34, dog: 0, end: 0, fw: null, elev: { tee: 0, mid: 0, green: 0, greenLift: 1 }, green: { r: 24, slope: [0.16, 0.1], shape: 1.1 }, haz: [] }] };
      G.mode = kind; G.course = course; G.courseIdx = -1; G.holes = []; G.scores = [null]; G.tee = null;
      G.order = [0]; G.roundPos = 0; G.setup = { tees: "tips", wind: "calm", start: 0 };
      Golf.UI.close();
      this.loadHole(0); this.endIntro();
      const H = G.hole;
      if (kind === "putting") {
        G.cups = [];
        for (let k = 0; k < 6; k++) { Golf.Course.setPin(H, U.mulberry32(k * 7 + 3)); G.cups.push({ ...H.pin }); }
        G.cupIdx = 0;
        this.setCup(0, true);
        Golf.UI.toggleMap(true);
      }
      Golf.UI.practiceHud(kind);
      if (kind === "range" && venue !== "course") Golf.Scene.rangeVenue(venue, G.hole);
      Golf.UI.toast(kind === "range" ? "Driving range — every shot comes back to the mat" : "Putting green — 1-6 or [ ] pick a cup · M map: click the green to drop a ball", 3200);
    },
    setCup(i, newSpot) {
      const H = G.hole; if (!G.cups) return;
      G.cupIdx = ((i % G.cups.length) + G.cups.length) % G.cups.length;
      H.pin = { ...G.cups[G.cupIdx] }; Golf.Scene.setPin(H.pin);
      if (newSpot || !G.puttSpot) {
        const r0 = U.mulberry32(G.cupIdx * 11 + 1), d = 4 + G.cupIdx * 1.5;
        let p = null;
        for (let k = 0; k < 24 && !p; k++) { const a = r0() * Math.PI * 2, q = { x: H.pin.x + Math.cos(a) * d, y: H.pin.y + Math.sin(a) * d }; if (H.surfaceAt(q.x, q.y) === "green") p = q; }
        G.puttSpot = p || { x: (H.pin.x + H.green.x) / 2, y: (H.pin.y + H.green.y) / 2 };
      }
      this.placePracticeBall();
      Golf.UI.practiceHud("putting");
    },
    dropBall(p) {
      const H = G.hole, s = H.surfaceAt(p.x, p.y);
      if (s !== "green" && s !== "fringe") { Golf.UI.toast("Drop it on the green or fringe", 1400); return; }
      G.puttSpot = { x: p.x, y: p.y }; this.placePracticeBall();
    },
    placePracticeBall() {
      const H = G.hole, p = G.mode === "putting" ? G.puttSpot : H.tee;
      Golf.Swing.reset();
      G.ball = { x: p.x, y: p.y, z: H.heightAt(p.x, p.y) }; G.strokes = 0;
      Golf.Scene.ball.visible = true;
      this.toAddress();
    },
    practiceRest(shot) {
      const sim = shot.sim, H = G.hole, F = Golf.fmt;
      G.state = "practiceWait";
      if (G.mode === "range" && G.venue === "topgolf") {   // Topgolf scoring: the ring the ball finishes in (inner bullseye = more)
        const R = sim.rest || shot.start; let best = null;
        for (const t of Golf.Scene.tgTargets || []) { const d = Math.hypot(R.x - t.x, R.y - t.y); if (d < t.r && (!best || d / t.r < best.f)) best = { t, f: d / t.r }; }
        const pts = best ? (best.f < 0.33 ? 2 : 1) * best.t.pts : 0; G.tgScore += pts; G.tgShots++;
        Golf.UI.toast(best ? `${best.t.name} ${best.f < 0.33 ? "BULLSEYE " : ""}+${pts} · total ${G.tgScore} (${G.tgShots} balls)` : `No target · total ${G.tgScore} (${G.tgShots} balls) · carry ${F.dist(sim.carry || 0)}`, 3000);
        if (best) Golf.Audio.cheer && Golf.Audio.cheer();
      } else if (G.mode === "range" && G.venue === "tpi") {
        const L = shot.launch, off = sim.rest ? (sim.rest.x - shot.start.x) * Math.cos(G.aim) + (sim.rest.y - shot.start.y) * Math.sin(G.aim) : 0;
        Golf.UI.toast(`${shot.clubName} · ball ${Math.round((L.speed || 0) * 2.045)} mph · launch ${(L.launchDeg || 0).toFixed(1)}° · spin ${Math.round(L.spinRpm || 0)} rpm · carry ${F.dist(sim.carry || 0)} · total ${F.dist(sim.total || 0)} · apex ${F.small(sim.apex || 0)} · ${Math.abs(off) < 1 ? "on line" : F.dist(Math.abs(off)) + (off > 0 ? " R" : " L")}`, 4200);
      } else if (G.mode === "range") {
        const off = sim.rest ? (sim.rest.x - shot.start.x) * Math.cos(G.aim) + (sim.rest.y - shot.start.y) * Math.sin(G.aim) : 0;
        Golf.UI.toast(`${shot.clubName}: carry ${F.dist(sim.carry || 0)} · total ${F.dist(sim.total || 0)} · apex ${F.small(sim.apex || 0)} · ${Math.round(shot.launch.spinRpm || 0)} rpm · ${Math.abs(off) < 1 ? "on line" : F.dist(Math.abs(off)) + (off > 0 ? " right" : " left")}`, 3600);
      } else {
        if (sim.result === "holed") Golf.UI.toast("Holed it!", 1600);
        else {
          const r = sim.rest, pin = H.pin, d = Math.hypot(r.x - pin.x, r.y - pin.y);
          const dir = { x: Math.sin(shot.launch.dir), y: -Math.cos(shot.launch.dir) };
          const along = (r.x - pin.x) * dir.x + (r.y - pin.y) * dir.y;
          Golf.UI.toast(`Missed — ${F.small(d)} ${along > 0 ? "long" : "short"}`, 1800);
        }
      }
      setTimeout(() => { if (G.state === "practiceWait") this.placePracticeBall(); }, G.mode === "range" ? 2600 : 1700);
    },

    toggleOverhead() { if (G.state === "address") this.toggleTargetView(); },
    toggleGreenRead() {
      G.greenRead = !G.greenRead;
      if (G.greenRead) Golf.Scene.showPuttGrid(G.hole, G.ball, G.hole.pin); else Golf.Scene.showPuttGrid(null);
      Golf.UI.refresh();
    },
    showDebug() {
      const s = G.lastShot; if (!s) { Golf.UI.debug("No shot yet"); return; }
      const L = s.launch, sim = s.sim, w = Golf.Env.wind;
      Golf.UI.debug([
        `PHYSICS DEBUG  (\` to hide)`,
        `club        ${s.clubName}  type ${s.type}`,
        `ball speed  ${(L.speed / Golf.MPH).toFixed(1)} mph  (${L.speed.toFixed(1)} m/s)`,
        `launch      ${L.launchDeg.toFixed(1)}°   dir ${(L.dir * 180 / Math.PI).toFixed(1)}°`,
        `spin        ${Math.round(L.spinRpm)} rpm  axis tilt ${L.tiltDeg.toFixed(1)}°`,
        s.factors ? `club speed  ${s.factors.clubSpeed.toFixed(1)} mph  smash ${s.factors.smash.toFixed(3)}  q ${s.factors.quality.toFixed(2)}` : "",
        `swing       power ${(s.sw.power * 100).toFixed(0)}% tempo ${s.sw.tempoErr.toFixed(2)} path ${s.sw.pathErr.toFixed(2)}`,
        `wind        ${w.mph} mph toward ${(w.dir * 180 / Math.PI).toFixed(0)}°  air ρ ${Golf.Env.airDensity().toFixed(3)}`,
        `carry       ${sim.carry.toFixed(1)} yd  apex ${sim.apex.toFixed(1)} yd  land ${sim.landAngle.toFixed(0)}° @ ${sim.landSpeed.toFixed(1)} m/s`,
        `flight      ${sim.flightTime.toFixed(2)} s   total ${sim.total.toFixed(1)} yd   result ${sim.result}`,
        `bounces     ${sim.events.filter((e) => e.type === "bounce").map((e) => e.surface[0] + e.vn.toFixed(1)).join(" ")}`,
        `rest        ${sim.restSurface}`,
      ].join("\n"));
      Golf.Scene.showDebug(sim);
    },

    applySettings(o, loading) {
      // v31: older or partial saved settings get sensible defaults instead of NaN club distances
      const PR = (Golf.CONFIG && Golf.CONFIG.profiles) || {}, prof = PR[o && o.profile] ? o.profile : "tour", pf = PR[prof] || {};
      o = { player: "Player", units: "imperial", sound: true, puttSpeed: "assisted", swing: "stick", ...(o || {}), profile: prof };
      for (const [k, d] of [["speedPct", 100], ["consistency", pf.consistency ?? 0.85], ["forgiveness", pf.forgiveness ?? 0.6]]) if (!Number.isFinite(o[k])) o[k] = d;
      if (!loading) this.savePrefs({ settings: o });
      G.player = o.player;
      Golf.CONFIG.units = o.units;
      Golf.Swing.mode = "stick"; Golf.Swing.reset();
      Golf.Audio.enabled = o.sound;
      Golf.Putting.mode = o.puttSpeed === "simulation" ? "simulation" : "assisted";
      Golf.Clubs.init(o.profile, { speedPct: o.speedPct, consistency: o.consistency, forgiveness: o.forgiveness });
      if (G.hole && G.state === "address") { this.configureGolfer(); this.markPred(); }
      Golf.UI.refresh();
    },

    // ------------------------------------------------------------------ input
    bindInput(canvas) {
      let orbit = null;
      // touch: up to two fingers. One finger = the same swing / tap-to-target as the mouse; a second finger turns the
      // gesture into a camera move (drag = orbit, pinch = zoom) and cancels a swing that hasn't committed yet.
      const fingers = new Map(), ignore = new Set();
      let cam = null, aimDrag = null;
      const camStart = () => {
        const [a, b] = [...fingers.values()], C = Golf.Camera.user;
        cam = { d0: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, zoom0: C.zoom };
      };
      const camMove = () => {
        const [a, b] = [...fingers.values()], C = Golf.Camera.user;
        const d = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        C.zoom = U.clamp(cam.zoom0 * cam.d0 / d, 0.45, 3);                       // spread = closer, like the mouse wheel
        C.yaw = U.clamp(C.yaw + (cx - cam.cx) * 0.006, -2.6, 2.6);               // two-finger drag = right-drag orbit
        C.pitch = U.clamp(C.pitch + (cy - cam.cy) * 0.006, -0.3, 2.5);
        cam.cx = cx; cam.cy = cy;
      };
      canvas.addEventListener("contextmenu", (e) => e.preventDefault());
      canvas.addEventListener("pointerdown", (e) => {
        Golf.Audio.ensure();
        this.lastInput = e.pointerType === "touch" ? "touch" : "mouse";
        if (e.pointerType === "touch") {
          fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (fingers.size >= 2) {
            const S = Golf.Swing, committed = S.phase === "forward" && S.fwd >= (Golf.CONFIG.swing.commitFrac ?? 0.3);
            if (!committed && S.phase !== "idle") { S.reset(); Golf.Golfer.resetAddress(); canvas.classList.remove("dragging"); }
            orbit = null; aimDrag = null; G.stick = null;
            if (committed) { ignore.add(e.pointerId); return; }   // a committed downswing finishes; the extra finger is ignored
            for (const id of fingers.keys()) ignore.add(id);
            if (fingers.size === 2) camStart();
            return;
          }
          // the swing / calibration uses the touch timing profile (a thumb swipe is not a mouse drag)
          if (Golf.Swing.phase === "idle") Golf.Swing.cal = this.prefs.swingCalTouch || null;
        } else if (Golf.Swing.phase === "idle") Golf.Swing.cal = this.prefs.swingCal || null;
        if (Golf.UI.isOpen()) return;
        if (G.state === "intro") { this.endIntro(); return; }
        if (G.state === "flight") { G.fast = true; return; }
        if (G.state === "holeReplay") { this.exitHoleReplay(); return; }
        if (G.state === "rest") { G.restT = 99; return; }
        if (e.button === 2) {
          // Shift + right-drag: trajectory only (drag up = lower, drag down = higher); plain right-drag orbits the camera
          orbit = { x: e.clientX, y: e.clientY, height: (e.shiftKey || G.shapeMenu) && G.state === "address" && !this.club().putter };
          canvas.setPointerCapture(e.pointerId); return;
        }
        if (e.button !== 0 || G.state !== "address" || G.practiceBusy) return;
        if ((e.shiftKey || G.shapeMenu) && !this.club().putter && Golf.Swing.phase === "idle") {
          // Shift + left-drag: left/right = draw/fade, up/down = topspin/backspin
          orbit = { x: e.clientX, y: e.clientY, spin: true }; canvas.setPointerCapture(e.pointerId); return;
        }
        if (G.view === "target") {
          // touch: in the bird's-eye view, tap = put the target there, drag = move it like a joystick
          if (e.pointerType === "touch") { aimDrag = { x0: e.clientX, y0: e.clientY, moved: false }; canvas.setPointerCapture(e.pointerId); return; }
          Golf.UI.toast("Press Space to return to address", 1200); return;
        }
        if (G.mode === "mp" && !Golf.Multi.myTurn() && !G.practice) { Golf.UI.toast(Golf.Multi.room && Golf.Multi.room.turn ? `${Golf.Multi.nameOf(Golf.Multi.room.turn)} is playing` : "Waiting…", 1200); return; }
        if (Golf.Swing.pointerDown(e.clientX, e.clientY, performance.now())) { canvas.setPointerCapture(e.pointerId); canvas.classList.add("dragging"); }
      });
      canvas.addEventListener("pointermove", (e) => {
        if (e.pointerType === "touch" && fingers.has(e.pointerId)) {
          fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (cam && fingers.size >= 2) { camMove(); return; }
          if (ignore.has(e.pointerId)) return;
          if (aimDrag) {
            const dx = e.clientX - aimDrag.x0, dy = e.clientY - aimDrag.y0;
            if (Math.hypot(dx, dy) > 12) aimDrag.moved = true;
            if (aimDrag.moved) G.stick = { f: U.clamp(-dy / 90, -1, 1), r: U.clamp(dx / 90, -1, 1) };
            return;
          }
        }
        if (orbit && orbit.height) {
          orbit.acc = (orbit.acc || 0) + (e.clientY - orbit.y);
          const steps = Math.trunc(orbit.acc / 14);
          if (steps) { orbit.acc -= steps * 14; const L = this.limits(); this.setShape("height", U.clamp(G.shape.height + steps * 0.1, -L.height, L.height)); }
          orbit = { ...orbit, x: e.clientX, y: e.clientY };
          return;
        }
        if (orbit && orbit.spin) {
          const L = this.limits();
          orbit.ay = (orbit.ay || 0) + (e.clientY - orbit.y); orbit.ax = (orbit.ax || 0) + (e.clientX - orbit.x);
          const sy = Math.trunc(orbit.ay / 14), sx = Math.trunc(orbit.ax / 14);
          if (sy) { orbit.ay -= sy * 14; this.setShape("spin", U.clamp(G.shape.spin + sy * 0.1, L.top, L.back)); }
          if (sx) { orbit.ax -= sx * 14; this.setShape("curve", U.clamp(G.shape.curve + sx * 0.05, -L.curve, L.curve)); }
          orbit = { ...orbit, x: e.clientX, y: e.clientY };
          return;
        }
        if (orbit) {
          const C = Golf.Camera.user;
          C.yaw = U.clamp(C.yaw + (e.clientX - orbit.x) * 0.006, -2.6, 2.6);
          C.pitch = U.clamp(C.pitch + (e.clientY - orbit.y) * 0.006, -0.3, 2.5);
          orbit = { x: e.clientX, y: e.clientY };
          return;
        }
        if (G.state === "address") Golf.Swing.pointerMove(e.clientX, e.clientY, performance.now(), window.innerHeight);
      });
      const up = (e) => {
        if (e.pointerType === "touch") {
          fingers.delete(e.pointerId);
          if (fingers.size < 2) cam = null;
          if (ignore.has(e.pointerId)) { ignore.delete(e.pointerId); return; }   // fingers that were part of a camera gesture never swing
          if (aimDrag) {
            if (!aimDrag.moved && e.type === "pointerup" && G.view === "target") { const p = Golf.Scene.pick(e.clientX, e.clientY, G.hole); if (p) this.setTarget(p, true); }
            aimDrag = null; G.stick = null; return;
          }
        }
        if (orbit) { orbit = null; return; }
        canvas.classList.remove("dragging");
        if (G.state === "address") Golf.Swing.pointerUp(e.clientX, e.clientY, performance.now());
        else Golf.Swing.reset();
      };
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
      canvas.addEventListener("wheel", (e) => { e.preventDefault(); const C = Golf.Camera.user; C.zoom = U.clamp(C.zoom * (e.deltaY > 0 ? 1.08 : 0.93), 0.45, 3); }, { passive: false });

      G.keys = new Set();
      const MOVE = { w: "f", arrowup: "f", s: "b", arrowdown: "b", a: "l", arrowleft: "l", d: "r", arrowright: "r" };
      window.addEventListener("keydown", (e) => {
        const tag = (e.target.tagName || "").toLowerCase();
        if (tag === "input" || tag === "select") return;
        if ((e.key === "t" || e.key === "T") && Golf.Multi && Golf.Multi.code) { e.preventDefault(); Golf.Multi.chatFocus(); return; }
        Golf.Audio.ensure();
        if (Golf.UI.isOpen()) {
          if (e.key === "Enter") this.nextHole();
          if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); if (G.state !== "holed" && G.state !== "menu") Golf.UI.close(); }
          return;
        }
        const k = e.key, kl = k.toLowerCase(), addr = G.state === "address" && Golf.Swing.phase === "idle";
        if (k.startsWith("Arrow") || k === " ") e.preventDefault();

        // ---- hold Shift: shot-shaping menu ----
        if (k === "Shift") { if (addr && !e.repeat && !this.club().putter) this.openShapeMenu(true); return; }
        if (G.shapeMenu && addr) {
          const L = this.limits(), st = 0.1;
          if (kl === "s") this.setShape("height", Math.min(L.height, G.shape.height + st));      // S = higher
          else if (kl === "w") this.setShape("height", Math.max(-L.height, G.shape.height - st)); // W = lower
          else if (k === "ArrowUp") this.setShape("spin", G.shape.spin - st);      // strike higher on the ball = topspin
          else if (k === "ArrowDown") this.setShape("spin", G.shape.spin + st);    // strike lower = backspin
          else if (k === "ArrowLeft") this.setShape("curve", G.shape.curve - st);  // draw
          else if (k === "ArrowRight") this.setShape("curve", G.shape.curve + st); // fade
          else if (kl === "r" || k === "0") this.resetShape(true);
          return;
        }

        if (k === " ") {
          if (G.state === "intro") this.endIntro();
          else if (G.state === "flight") G.fast = true;
          else if (G.state === "holeReplay") this.exitHoleReplay();
          else if (G.state === "rest") G.restT = 99;
          else if (addr && !e.repeat) this.toggleTargetView();
          return;
        }
        if (G.state === "penalty") { if (/^[1-4]$/.test(k)) this.previewRelief(+k - 1); return; }
        if (G.state === "penaltyPreview") { if (k === "Enter") this.takeRelief(G.previewIdx); else if (k === "Escape" || k === "Backspace") this.backToRelief(); return; }
        if (k === "Tab") { e.preventDefault(); Golf.UI.showScorecard(); return; }
        if (G.calib && k === "Escape") { this.cancelCalibration(); Golf.UI.toast("Calibration stopped", 1400); return; }
        if (G.cut && (k === " " || k === "Escape" || k === "Enter")) { e.preventDefault && e.preventDefault(); this.endCutaway(); return; }
        if ((G.state === "holeReplay" || G.state === "replay") && /^[1-5]$/.test(k)) { this.setReplayAngle(+k - 1); return; }
        if (G.state === "holeReplay") { if (k === "Enter" || k === "Escape") this.exitHoleReplay(); return; }
        if (k === "Enter") { if (G.view === "target") this.toggleTargetView(); else this.nextHole(); return; }
        if (k === "`") { G.debug = !G.debug; if (G.debug) this.showDebug(); else { Golf.UI.debug(null); Golf.Scene.showDebug(null); } return; }
        if (k === "?" || kl === "h") { Golf.UI.toggleControls(); return; }
        if (k === "Escape") { if (G.view === "target") this.toggleTargetView(); $("spinPanel").classList.add("hidden"); Golf.UI.toggleControls(false); return; }
        if (G.mode === "putting" && (k === "[" || k === "]" || /^[1-6]$/.test(k))) { if (G.state === "address") this.setCup(k === "[" ? G.cupIdx - 1 : k === "]" ? G.cupIdx + 1 : +k - 1, true); return; }
        if (!addr) return;
        if (MOVE[kl]) { G.keys.add(MOVE[kl]); return; }
        switch (kl) {
          case "e": this.cycleClub(-1); break;   // club up (longer club)
          case "q": this.cycleClub(1); break;    // club down (shorter club)
          case "z": this.cycleType(-1); break;
          case "x": this.cycleType(1); break;
          case "c": this.togglePractice(); break;
          case "k": this.startCalibration(); break;
          case "g": this.toggleGreenRead(); break;
          case "f": this.toggleFlag(); break;
          case "m": Golf.UI.toggleMap(); break;
          case "r":
            if (this.club().putter) { if (!e.repeat) this.puttPreview(true); break; }   // hold R: one full putt preview per hole
            this.resetShape(true); break;   // back to stock shot settings (replay is the ⟲ button)
          default:
            if (/^[1-7]$/.test(k)) { const keys = Object.keys(Golf.SHOT_TYPES); this.setType(keys[+k - 1]); }
        }
      });
      window.addEventListener("keyup", (e) => {
        if (e.key === " ") G.fast = false;
        if (e.key === "Shift") this.openShapeMenu(false);
        if (e.key.toLowerCase() === "r" && G.previewOn) this.puttPreview(false);
        const m = MOVE[e.key.toLowerCase()]; if (m) G.keys.delete(m);
      });
      window.addEventListener("blur", () => { G.keys.clear(); this.openShapeMenu(false); });
    },

    /** Hold R while putting: show where this putt goes on the current line at the meter's intended pace (once per hole). */
    puttPreview(on) {
      if (!on) { G.previewOn = false; Golf.Scene.showPuttPreview(null); return; }
      if (G.state !== "address" || !G.pred || G.pred.power == null) return;
      if (G.previewUsed === G.hi && G.mode !== "putting") { Golf.UI.toast("Putt preview already used on this hole", 1600); return; }
      const L = Golf.Putting.launch({ pos: { ...G.ball }, aim: G.aim, power: G.pred.power, scaleYd: G.puttScale, deterministic: true });
      const sim = Golf.Physics.simulate(L, G.hole, { noObstacles: true, rng: () => 0.5 });
      G.previewUsed = G.hi; G.previewOn = true;
      Golf.Scene.showPuttPreview(sim.frames);
      Golf.UI.toast(sim.result === "holed" ? "Preview: that line and pace drops" : "Putt preview (hold R)", 1400);
    },

    /** Smoothly move the target with held keys (screen-relative to the aim line). */
    moveTarget(dt) {
      const st = G.stick;   // touch: drag in the target view (analog, -1..1)
      if ((!G.keys || !G.keys.size) && !st || !G.target || G.shapeMenu) return;
      const b = G.ball, t = G.target, putt = this.club().putter;
      const d = Math.hypot(t.x - b.x, t.y - b.y);
      const speed = putt ? 0.35 + d * 0.035 : d < 70 ? 2 + d * 0.12 : 12 + d * 0.12;   // yds per second (putts and chips: fine control)
      const f = U.clamp((G.keys.has("f") ? 1 : 0) - (G.keys.has("b") ? 1 : 0) + (st ? st.f : 0), -1, 1);
      const r = U.clamp((G.keys.has("r") ? 1 : 0) - (G.keys.has("l") ? 1 : 0) + (st ? st.r : 0), -1, 1);
      if (!f && !r) return;
      const dir = { x: Math.sin(G.aim), y: -Math.cos(G.aim) }, right = { x: -dir.y, y: dir.x };
      let nx = t.x + (dir.x * f + right.x * r) * speed * dt, ny = t.y + (dir.y * f + right.y * r) * speed * dt;
      let nd = Math.hypot(nx - b.x, ny - b.y);
      if (nd < 1) return;
      const cap = putt ? 40 : G.maxCarry;                     // W can't push past what this club can carry from here
      if (cap && nd > cap && f > 0) {
        if (d >= cap - 0.05 && !r) { if (!this._capT || performance.now() - this._capT > 1500) { Golf.UI.toast(`Max for ${this.club().name} from here: ${Golf.fmt.dist(cap)}`, 1400); this._capT = performance.now(); } return; }
        const k = cap / nd; nx = b.x + (nx - b.x) * k; ny = b.y + (ny - b.y) * k; nd = cap;
      }
      this.setTarget({ x: nx, y: ny }, true);
    },

    toggleFlag() {
      G.flagIn = G.flagIn === false;
      if (G.hole) G.hole.flagIn = G.flagIn;
      Golf.Scene.setFlagIn(G.flagIn);
      Golf.UI.toast(G.flagIn ? "Flagstick in (F)" : "Flagstick out (F)", 1200);
    },

    // ------------------------------------------------------------------ swing calibration
    /** On the course: take 8 relaxed full swings (no ball). The meter is re-centred on your natural tempo and hand drift. */
    startCalibration() {
      if (G.state !== "address") { Golf.UI.toast("Calibrate from address on any hole", 2000); return; }
      G.calib = { swings: [], need: 8 }; G.practice = false;
      if (Golf.Swing) Golf.Swing.cal = null;
      Golf.UI.calibHud(G.calib);
      Golf.UI.toast("Calibrating: 8 full swings", 3600);
    },
    calibSwing(sw) {
      const c = G.calib;
      Golf.Audio.whoosh(sw.power); Golf.Golfer.startFollow(sw.power); G.practiceBusy = true;
      setTimeout(() => { Golf.Golfer.resetAddress(); G.practiceBusy = false; }, 1100);
      if (sw.power < 0.6) { Golf.UI.toast("Take a fuller backswing (at least 60%)", 1600); Golf.UI.calibHud(c); return; }
      c.swings.push({ t: sw.downswingTime, a: sw.rawAng || 0 });
      Golf.UI.calibHud(c);
      if (c.swings.length < c.need) return;
      // trimmed median: drop the fastest and slowest two
      const ts = c.swings.map((s) => s.t).sort((a, b) => a - b).slice(2, -2), as = c.swings.map((s) => s.a).sort((a, b) => a - b).slice(2, -2);
      const med = (v) => v[Math.floor(v.length / 2)];
      const spread = ts[ts.length - 1] - ts[0];
      const cal = { tempo: U.clamp(med(ts), 0.12, 0.6), path: U.clamp(med(as), -0.12, 0.12), spread, at: Date.now() };
      this.savePrefs(this.lastInput === "touch" ? { swingCalTouch: cal } : { swingCal: cal }); Golf.Swing.cal = cal; G.calib = null; Golf.UI.calibHud(null);
      const pace = cal.tempo < 0.2 ? "quick" : cal.tempo > 0.38 ? "smooth and slow" : "even";
      Golf.UI.toast(`Calibrated: ${pace} tempo (${Math.round(cal.tempo * 1000)} ms downswing)${Math.abs(cal.path) > 0.02 ? `, drift ${cal.path > 0 ? "right" : "left"} corrected` : ""}. ${spread > 0.18 ? "Your timing varied a lot — recalibrate any time." : ""}`, 4200);
    },
    cancelCalibration() { G.calib = null; Golf.UI.calibHud(null); },

    togglePractice() {
      G.practice = !G.practice;
      Golf.UI.practiceBadge(G.practice);
      Golf.UI.toast(G.practice ? `Practice swing mode — swings won't hit the ball (${Golf.Touch && Golf.Touch.on ? "∿" : "C"} to exit)` : "Practice mode off — next swing is for real", 2400);
    },

    cycleType(d) {
      const avail = Golf.Clubs.shotTypesFor(this.club(), G.lie);
      if (!avail.length) return;
      const i = avail.indexOf(G.type);
      this.setType(avail[(i + d + avail.length) % avail.length]);
      Golf.UI.toast(`Shot type: ${Golf.SHOT_TYPES[G.type].name}`, 1200);
    },

    toggleTargetView() {
      G.view = G.view === "target" ? "auto" : "target";
      Golf.Camera.user = { yaw: 0, pitch: 0, zoom: 1 };
      this.addressCamera(false);
      Golf.UI.refresh();
    },

    /** How hard a pure strike is from here (>1 = tighter tempo & path windows). */
    swingDifficulty() {
      const club = this.club(); if (club.putter) return 1.25;   // putting: tighter tempo window than before
      const lie = { tee: 1, fairway: 1, fringe: 1.05, firstCut: 1.1, rough: 1.35, deep: 1.75, bunker: G.type === "splash" ? 1.15 : 1.55 }[G.lie] || 1.2;
      const deck = club.id === "D" && G.lie !== "tee" ? 1.8 : 1;            // driver off the deck
      const sl = Golf.Shot.lieSlope(G.hole, G.ball, G.aim);
      const career = G.career && Golf.Career.st ? Golf.Career.diffCfg().swing * (1 + 0.4 * (G.pressure || 0)) : 1;   // pressure: smaller "perfect" window
      return lie * deck * career * (1 + Math.abs(sl.alongDeg) * 0.03 + Math.abs(sl.sideDeg) * 0.045);
    },

    limits() { return Golf.Clubs.shapeLimits(this.club(), G.lie); },
    clampShape() {
      const L = this.limits();
      G.shape.curve = U.clamp(G.shape.curve, -L.curve, L.curve);
      G.shape.spin = U.clamp(G.shape.spin, L.top, L.back);
      G.shape.height = U.clamp(G.shape.height, -L.height, L.height);
    },
    resetShape(announce) {
      if (announce && G.state === "address" && Golf.Swing.phase === "idle") {
        // full reset: recommended club, aim, power, type and stock shape (same as arriving at the ball)
        this.autoPlan(); this.markPred(); Golf.UI.refresh(); Golf.UI.toast("Shot settings reset", 1100); return;
      }
      G.shape = { curve: 0, height: 0, spin: 0 };
      const avail = Golf.Clubs.shotTypesFor(this.club(), G.lie);
      if (announce && avail.includes("normal") && G.type !== "splash") G.type = "normal";
      if (G.planPower != null) G.retarget = true;
      this.markPred(); Golf.UI.refresh();
      if (announce) Golf.UI.toast("Shot settings reset", 1100);
    },
    openShapeMenu(on) {
      if (!!G.shapeMenu === on) return;
      G.shapeMenu = on;
      if (on) G.keys.clear();
      $("spinPanel").classList.toggle("hidden", !on && !G.shapePinned);
      const showLie = on && G.lie !== "green" && G.state === "address";
      Golf.Scene.showLieGrid(showLie ? G.hole : null, G.ball, G.aim);
      // the lie grid borrows the read overlay: give the green read back when it closes
      if (!showLie && G.greenRead && G.state === "address") Golf.Scene.showPuttGrid(G.hole, G.ball, G.hole.pin);
      Golf.UI.refresh();
    },

    // ------------------------------------------------------------------ loop
    loop(now) {
      if (Golf.Touch && Golf.Touch.skipFrame(now)) { requestAnimationFrame((t) => this.loop(t)); return; }   // battery saver (menus over the game)
      const rawDt = (now - this.last) / 1000, dt = Math.min(0.05, rawDt); this.last = now;
      requestAnimationFrame((t) => this.loop(t));
      if (rawDt < 0.25 && !document.hidden) Golf.Scene.perfTick(rawDt);
      if (Golf.Intro && Golf.Intro.active) { Golf.Intro.tick(dt); return; }   // v32: the opening scene (loading screen, then behind sign-in)
      const H = G.hole;
      G.atHome = document.body.classList.contains("atHome");
      const attract = G.atHome && document.body.classList.contains("attractOn");
      if (attract && G.attractPending) { G.attractPending = false; this.attractNext(); return; }
      if (attract && H && G.mode === "attract") {   // home screen: the background pro plays on
        this.attractTick(dt);
        Golf.Golfer.update(dt);
        const ballNow = this._camCtx && G.state === "flight" ? this._camCtx.ball : G.ball;
        if (G.state !== "flight") this._camCtx = null;
        Golf.Camera.update(dt, { hole: H, ball: ballNow, aim: G.aim, target: G.target, pinDist: Math.hypot(H.pin.x - G.ball.x, H.pin.y - G.ball.y), putting: !!this.club().putter, ...(this._camCtx || {}) });
        if (Golf.Intro && Golf.Intro.blending) Golf.Intro.blend(dt);   // v32: glide from the opening shot to this camera
        Golf.Scene.update(dt, Golf.Scene.V(ballNow.x, ballNow.y, ballNow.z));
        return;
      }
      if (Golf.Intro && Golf.Intro.blending) Golf.Intro.stopBlend();   // v32: left the home screen mid-glide: normal camera at once
      if (!H || G.atHome) return;          // home / course pages: nothing renders behind them
      if (G.mode === "mp") Golf.Multi.update(dt);
      const S = Golf.Swing;
      S.update(dt);

      if (G.state === "intro") { if (Golf.Camera.t > (G.introLen || 4.4)) this.endIntro(); }
      if (G.state === "address") {
        if (S.phase === "back" || S.phase === "meterPower") Golf.Golfer.drive(S.back, 0, "back");
        else if (S.phase === "forward" || S.phase === "meterAcc") Golf.Golfer.drive(S.power || S.back, S.fwd, "forward");
        this.moveTarget(dt);
        if ((S.phase === "back" || S.phase === "forward" || S.phase === "meterPower" || S.phase === "meterAcc") && G.target) {
          const b = G.ball, d = Math.max(3, Math.hypot(G.target.x - b.x, G.target.y - b.y)), pts = [];
          for (let k = 0; k <= 40; k++) { const s = 0.4 + (d - 0.4) * (k / 40), x = b.x + Math.sin(G.aim) * s, y = b.y - Math.cos(G.aim) * s; pts.push({ x, y, z: H.heightAt(x, y) }); }
          Golf.Scene.showAimLine(pts);
        } else Golf.Scene.showAimLine(null);
        if (G.predDirty && (now - G.predDirty > 90 || now - (G.lastPredAt || 0) > 150) && S.phase === "idle") { G.predDirty = 0; G.lastPredAt = now; this.computePrediction(); }

        Golf.Scene.setBall(G.ball, G.lie === "tee");
        if (G.practice) { Golf.Scene.ball.visible = false; Golf.Scene.tee.visible = false; }
        Golf.Scene.showAim({ target: G.target, visible: !this.club().putter && !!G.pred && !G.practice });
        Golf.Scene.shotLineVisible(!this.club().putter && !!G.shotLine && G.view !== "target" && !G.practice);
        this._camCtx = null;
      }
      if (G.mode === "mp" && Golf.Multi.watch) {   // watching someone else hit: broadcast camera on them
        const sc = Golf.Multi.spectateCtx(); if (sc) { this._camCtx = sc; Golf.Scene.showAim({ visible: false }); Golf.Scene.shotLineVisible(false); }
      }
      if (G.state !== "address") { Golf.Scene.showAimLine(null); Golf.Scene.shotLineVisible(false); }
      if (G.state === "flight") { if (this.playback(dt, G.lastShot, false)) this.onRest(); }
      if (G.state === "replay") { if (this.playback(dt, G.lastShot, true)) this.endReplay(); }
      if (G.state === "holeReplay") { if (this.playback(dt, G.lastShot, true)) { G.playT = 0; Golf.Scene.clearTracer(); } }
      if (G.state === "rest") {
        G.restT += dt;
        if (G.restT > 2.2) this.toAddress();
      }
      Golf.Golfer.update(dt);

      // camera
      const ballNow = G.state === "penaltyPreview" && G.previewBall ? G.previewBall : this._camCtx ? this._camCtx.ball : G.ball;
      Golf.Camera.update(dt, {
        hole: H, ball: ballNow, aim: G.state === "penaltyPreview" ? G.previewAim : G.aim, target: G.state === "penaltyPreview" ? H.pin : G.target,
        pinDist: Math.hypot(H.pin.x - G.ball.x, H.pin.y - G.ball.y), putting: !!this.club().putter,
        ...(this._camCtx || {}),
      });
      Golf.Scene.update(dt, Golf.Scene.V(ballNow.x, ballNow.y, ballNow.z));
      Golf.UI.labels();
      Golf.UI.swingFrame();
      if ((this._mmT = (this._mmT || 0) + dt) > 0.1) { this._mmT = 0; Golf.UI.minimap(); }
    },
  };

  Game.WEATHER = () => Golf.Env.WEATHER;
  Game.WIND_PRESETS = {
    course: { name: "Course", desc: "Typical for this course" },
    calm:   { name: "Calm",   range: [0, 3],   desc: "0–3 mph" },
    light:  { name: "Light",  range: [4, 9],   desc: "4–9 mph" },
    breezy: { name: "Breezy", range: [10, 16], desc: "10–16 mph" },
    strong: { name: "Strong", range: [17, 26], desc: "17–26 mph" },
  };
  Golf.Game = Game;
  window.addEventListener("DOMContentLoaded", () => Game.init());
  if (document.readyState !== "loading") Game.init();
})();
