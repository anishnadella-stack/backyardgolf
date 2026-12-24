/* ============================================================================
 * Online — sign-in screen, cloud profile, stats & round history.
 * Multi  — multiplayer rooms: lobby, shared conditions, turns (furthest away
 *          plays; honor on the tee), shot sync (each shot's launch + seed is
 *          replayed by everyone, the shooter's final ball position is what
 *          counts), ghost balls, shared scorecard, disconnects.
 * Room data (Realtime Database, rooms/<CODE>):
 *   host, status (lobby|playing|done), created, setup {ci,tees,wind,holes,start},
 *   players {uid: {name,color,look,style,joined,connected}}, order [uid],
 *   hole {pos,hi,pinSeed,windSeed}, balls {uid: {x,y,z,lie,strokes,holed}},
 *   turn uid, scores {uid: {hi: strokes}}, shots {key: {uid,hi,pos,launch,seed,start}}
 * ==========================================================================*/
(function () {
  const $ = (id) => document.getElementById(id);
  const U = Golf.util;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const COLORS = ["#ffd54a", "#4fc3f7", "#ff8a65", "#ba68c8", "#81c784", "#f06292"];
  // game formats. Team formats use teams A (Blue) and B (Red)
  const FORMATS = {
    stroke: { name: "Stroke play", desc: "Lowest total wins", team: false },
    match: { name: "Match play", desc: "Win holes, not strokes (1v1v1…)", team: false, match: true },
    fourball: { name: "Four-ball (2v2)", desc: "Best ball of each team wins the hole", team: true, match: true },
    scramble: { name: "Scramble (2v2)", desc: "Everyone hits, the team plays the best ball", team: true },
  };
  const TEAMS = { A: { name: "Blue", color: "#4fc3f7" }, B: { name: "Red", color: "#ff8a65" } };

  // ======================================================================== accounts
  const Online = {
    profileTimer: null,

    /** After the game has started: sign-in screen unless already signed in (or they chose offline). */
    async boot() {
      const N = Golf.Net, game = Golf.Game;
      N.onUser((u) => { if (u) this.onSignIn(u); Golf.UI.accountChip && Golf.UI.accountChip(); });
      await N.ready;
      if (N.user || game.prefs.offline || N.mode === "none") Golf.UI.showHome();
      else this.showSignIn(N.authError ? this.niceError(N.authError) : null);
    },

    showSignIn(err) {
      const N = Golf.Net;
      Golf.UI.modal(`<div class="home"><div class="logo">BACKYARD<span>GOLF</span></div>
        <div class="signin">
          <div class="siCol">
          <button class="hbtn gbtn" id="siGoogle"><svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg><span>Sign in with Google</span></button>
          <button class="hbtn small" id="siGuest">Play as guest</button>
          <button class="linkbtn" id="siOffline">Play offline (no account)</button>
          </div>
          <div class="siCol">
          <div class="orline">or use email</div>
          <input id="siName" placeholder="Name (new accounts)" maxlength="20">
          <input id="siEmail" type="email" placeholder="Email">
          <input id="siPass" type="password" placeholder="Password (6+ characters)">
          <div class="row2"><button class="btn" id="siIn">Sign in</button><button class="btn alt" id="siUp">Create account</button></div>
          </div>
          <div class="err" id="siErr">${esc(err || (N.mode === "none" ? "Can't reach the online service — offline play only." : ""))}</div>
        </div></div>`, true);
      const run = async (fn) => { $("siErr").textContent = "…"; try { await fn(); Golf.UI.showHome(); } catch (e) { $("siErr").textContent = this.niceError(e); } };
      $("siGoogle").onclick = () => run(async () => { await N.signInGoogle(); if (!N.user) await new Promise((r) => { const off = N.onUser((u) => { if (u) { off(); r(); } }); setTimeout(r, 4000); }); });
      $("siIn").onclick = () => run(() => N.signInEmail($("siEmail").value.trim(), $("siPass").value));
      $("siUp").onclick = () => run(() => N.signUpEmail($("siEmail").value.trim(), $("siPass").value, $("siName").value.trim()));
      $("siGuest").onclick = () => run(() => N.signInGuest());
      $("siOffline").onclick = () => { Golf.Game.savePrefs({ offline: true }); Golf.UI.showHome(); };
    },
    niceError(e) {
      const c = (e && (e.code || e.message)) || String(e);
      if (/invalid-credential|wrong-password|user-not-found/.test(c)) return "Email or password is wrong.";
      if (/email-already-in-use/.test(c)) return "That email already has an account — sign in instead.";
      if (/weak-password/.test(c)) return "Password needs at least 6 characters.";
      if (/invalid-email/.test(c)) return "That email doesn't look right.";
      if (/popup-closed|cancelled-popup/.test(c)) return "Sign-in window was closed.";
      if (/popup-blocked/.test(c)) return "Your browser blocked the Google window — allow popups for this site and try again.";
      if (/network-request-failed/.test(c)) return "No connection to Google — check your internet and try again.";
      if (/account-exists-with-different-credential/.test(c)) return "That email already has a password account — sign in with email instead.";
      if (/unauthorized-domain/.test(c)) return "This site isn't on Firebase's authorized domains list yet.";
      if (/operation-not-allowed|admin-restricted/.test(c)) return "That sign-in method isn't switched on in Firebase yet.";
      return c.replace(/^Firebase: /, "");
    },

    /** Load the cloud profile (look, swing, bag, settings) or seed it from this browser. */
    async onSignIn(u) {
      const N = Golf.Net, game = Golf.Game;
      try {
        const prof = await N.get(`users/${u.uid}/profile`);
        if (prof) {
          const keep = ["looks", "style", "bag", "settings", "quality", "tutorialDone"];
          const patch = {}; for (const k of keep) if (prof[k] != null) patch[k] = prof[k];
          Object.assign(game.prefs, patch);
          try { localStorage.setItem("backnine.prefs", JSON.stringify(game.prefs)); } catch (e) { /* ignore */ }
          if (patch.style || patch.looks) Golf.Golfer.setStyle(game.prefs.style || "scott", (game.prefs.looks || {})[game.prefs.style || "scott"]);
          if (patch.bag) Golf.Clubs.setBag(patch.bag);
          if (patch.quality) Golf.Scene.setQuality(patch.quality);
          if (patch.settings) game.applySettings(patch.settings, true);
        } else this.saveProfile(true);
        await N.update(`users/${u.uid}`, { name: u.name, lastSeen: N.serverTime() });
      } catch (e) { console.warn("profile sync", e); }
    },
    saveProfile(now) {
      const N = Golf.Net; if (!N.online) return;
      clearTimeout(this.profileTimer);
      const go = () => { const p = Golf.Game.prefs; N.set(`users/${N.user.uid}/profile`, { looks: p.looks || null, style: p.style || "scott", bag: p.bag || null, settings: p.settings || null, quality: p.quality || "standard", tutorialDone: !!p.tutorialDone }).catch((e) => console.warn(e)); };
      if (now) go(); else this.profileTimer = setTimeout(go, 1500);
    },

    /** A finished round -> history + best score per course. */
    async saveRound(r) {
      const N = Golf.Net; if (!N.online) return;
      try {
        const uid = N.user.uid;
        N.push(`users/${uid}/rounds`, { ...r, date: Date.now() });
        const key = `${r.courseId}_${r.holesKey}`;
        const best = await N.get(`users/${uid}/best/${key}`);
        if (!best || r.total < best.total) await N.set(`users/${uid}/best/${key}`, { total: r.total, toPar: r.toPar, course: r.course, holes: r.holesLabel, date: Date.now() });
      } catch (e) { console.warn("saveRound", e); }
    },

    async showAccount(inRound) {
      const N = Golf.Net, back = () => Golf.UI.showSettingsHub(inRound);
      if (!N.online) { this.showSignIn(); return; }
      Golf.UI.modal(`<h2>Account</h2><div class="msub">Loading…</div>`, !inRound);
      let rounds = {}, best = {};
      try { rounds = (await N.get(`users/${N.user.uid}/rounds`)) || {}; best = (await N.get(`users/${N.user.uid}/best`)) || {}; } catch (e) { /* offline */ }
      const list = Object.values(rounds).sort((a, b) => b.date - a.date);
      const avg = list.length ? (list.reduce((a, r) => a + r.toPar, 0) / list.length) : null;
      const tp = (v) => (v === 0 ? "E" : v > 0 ? "+" + v : String(v));
      Golf.UI.modal(`<h2>Account</h2>
        <div class="setupRow"><div class="lbl">NAME</div><div class="row2"><input id="acName" value="${esc(N.user.name)}" maxlength="20"><button class="btn alt" id="acSave">Save</button></div>
          <div class="msub" style="margin:6px 0 0">${N.user.email ? esc(N.user.email) : "Guest account"}</div></div>
        <div class="stats3"><div><b>${list.length}</b><small>Rounds</small></div><div><b>${avg == null ? "—" : tp(Math.round(avg * 10) / 10)}</b><small>Avg to par</small></div><div><b>${Object.keys(best).length}</b><small>Courses played</small></div></div>
        <div class="lbl">BEST SCORES</div>
        <table class="sc small">${Object.values(best).map((b) => `<tr><td class="rl">${esc(b.course)}</td><td>${esc(b.holes)}</td><td>${b.total}</td><td>${tp(b.toPar)}</td></tr>`).join("") || "<tr><td>None yet</td></tr>"}</table>
        <div class="lbl" style="margin-top:10px">RECENT ROUNDS</div>
        <table class="sc small">${list.slice(0, 12).map((r) => `<tr><td class="rl">${new Date(r.date).toLocaleDateString()}</td><td>${esc(r.course)}</td><td>${esc(r.holesLabel)}</td><td>${r.total}</td><td>${tp(r.toPar)}</td><td>${r.mp ? "MP" : ""}</td></tr>`).join("") || "<tr><td>None yet</td></tr>"}</table>
        <div class="btns"><button class="btn alt" id="acBack">Back</button><button class="btn alt danger" id="acOut">Sign out</button></div>`, !inRound);
      $("acSave").onclick = async () => { const n = $("acName").value.trim(); if (n) { await N.setName(n); await N.update(`users/${N.user.uid}`, { name: n }); Golf.UI.toast("Name saved", 1200); } };
      $("acBack").onclick = back;
      $("acOut").onclick = async () => { await N.signOut(); Golf.Game.savePrefs({ offline: false }); if (Multi.code) Multi.leave(true); this.showSignIn(); };
    },
  };

  // ======================================================================== multiplayer
  const Multi = {
    code: null, room: null, started: false, holePos: -1, seenShots: new Set(), ghosts: new Map(), anims: new Map(),
    myTurnShown: false, pending: false, doneShown: false, unsub: null,

    get me() { return Golf.Net.user && Golf.Net.user.uid; },
    active() { return !!this.code && Golf.Game.state.mode === "mp"; },
    myTurn() { return this.room && this.room.turn === this.me; },
    nameOf(uid) { const p = this.room && this.room.players && this.room.players[uid]; return p ? p.name : "Player"; },
    effectiveHost(r = this.room) {
      if (!r || !r.players) return null;
      if (r.players[r.host] && r.players[r.host].connected !== false) return r.host;
      const ids = (r.order || Object.keys(r.players)).filter((id) => this.on(id, r));
      return ids.sort()[0] || r.host;
    },
    isHost() { return this.effectiveHost() === this.me; },
    /** In the game right now: connected and not skipped by the shot clock. */
    on(id, r = this.room) { const p = r && r.players && r.players[id]; return !!p && p.connected !== false && !p.away; },
    clockSecs(r = this.room) { const c = r && r.setup && r.setup.clock; return c === 0 ? 0 : c || 45; },
    fmt(r = this.room) { return (r && r.setup && r.setup.format) || "stroke"; },
    F(r = this.room) { return FORMATS[this.fmt(r)]; },
    teamOf(id, r = this.room) { return (r.players[id] && r.players[id].team) || "A"; },
    /** Sides of the competition: teams (team formats) or each player. */
    sides(r = this.room) {
      const ids = r.order || Object.keys(r.players || {});
      if (!this.F(r).team) return ids.map((id) => ({ key: id, name: (r.players[id] || {}).name || "?", color: (r.players[id] || {}).color || "#fff", ids: [id] }));
      return ["A", "B"].map((t) => ({ key: t, name: "Team " + TEAMS[t].name, color: TEAMS[t].color, ids: ids.filter((id) => this.teamOf(id, r) === t) })).filter((s) => s.ids.length);
    },
    /** A side's score on hole hi (null if not finished). Four-ball: best ball; scramble: the team ball. */
    sideHole(r, side, hi) {
      const sc = side.ids.map((id) => ((r.scores || {})[id] || {})[hi]).filter((v) => v != null);
      if (!sc.length) return null;
      return Math.min(...sc);
    },
    holesDone(r = this.room) {
      const holes = this.holeOrder(r), pos = r.hole ? r.hole.pos : 0;
      const allIn = (r.order || []).every((id) => (r.balls || {})[id] && r.balls[id].holed);
      return holes.slice(0, Math.min(holes.length, pos + (allIn || r.status === "done" ? 1 : 0)));
    },
    /** Match-play table: holes won per side; with two sides, the classic "2 UP thru 7". */
    matchTable(r = this.room) {
      const sides = this.sides(r), done = this.holesDone(r), total = this.holeOrder(r).length;
      const won = Object.fromEntries(sides.map((s) => [s.key, 0])); let halved = 0;
      for (const hi of done) {
        const v = sides.map((s) => this.sideHole(r, s, hi));
        if (v.some((x) => x == null)) continue;
        const m = Math.min(...v), w = sides.filter((s, i) => v[i] === m);
        if (w.length === 1) won[w[0].key]++; else halved++;
      }
      const out = { sides, won, thru: done.length, total, halved };
      if (sides.length === 2) {
        const d = won[sides[0].key] - won[sides[1].key], left = total - done.length;
        out.diff = d; out.left = left; out.decided = Math.abs(d) > left;
        const lead = d > 0 ? sides[0] : sides[1];
        out.text = d === 0 ? (left ? `All square thru ${done.length}` : "Halved") : out.decided || !left ? `${lead.name} wins ${Math.abs(d)}${left ? "&" + left : " up"}` : `${lead.name} ${Math.abs(d)} UP thru ${done.length}${Math.abs(d) === left ? " (dormie)" : ""}`;
      } else {
        const best = Math.max(...Object.values(won));
        out.text = `Holes won thru ${done.length}: ` + sides.map((s) => `${s.name} ${won[s.key]}`).join(" · ");
        out.leaders = sides.filter((s) => won[s.key] === best);
      }
      return out;
    },

    // ---------------------------------------------------------------- menus
    showMenu() {
      const N = Golf.Net;
      if (!N.online) { Online.showSignIn(N.mode === "none" ? null : "Sign in (or play as guest) to play online."); return; }
      Golf.UI.modal(`<h2>Multiplayer</h2>
        <div class="homeBtns col">
          <button class="hbtn" id="mpCreate">Create game</button>
          <div class="joinRow"><input id="mpCode" maxlength="4" placeholder="CODE" autocomplete="off"><button class="btn" id="mpJoin">Join</button></div>
          <div class="err" id="mpErr"></div>
        </div><div class="btns"><button class="btn alt" id="mpBack">Back</button></div>`, true);
      $("mpCreate").onclick = () => { Golf.UI._mpSetup = true; Golf.UI.showCourses(); };
      $("mpJoin").onclick = () => this.join($("mpCode").value.trim().toUpperCase()).catch((e) => ($("mpErr").textContent = e.message || String(e)));
      $("mpCode").oninput = (e) => (e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ""));
      $("mpBack").onclick = () => Golf.UI.showHome();
    },

    playerEntry(color) {
      const N = Golf.Net, gf = Golf.Golfer;
      return { name: N.user.name, color, look: gf.look, style: Golf.Game.prefs.style || "scott", joined: Date.now(), connected: true };
    },

    async create(setup) {
      const N = Golf.Net; Golf.UI._mpSetup = false;
      const L = "ABCDEFGHJKLMNPQRSTUVWXYZ";
      let code = "";
      for (let tries = 0; tries < 6; tries++) {
        code = Array.from({ length: 4 }, () => L[Math.floor(Math.random() * L.length)]).join("");
        if (!(await N.get(`rooms/${code}/host`))) break;
      }
      await N.set(`rooms/${code}`, { host: this.me, status: "lobby", created: N.serverTime(), setup, players: { [this.me]: { ...this.playerEntry(COLORS[0]), team: "A" } } });
      this.enter(code);
    },
    async join(code) {
      const N = Golf.Net;
      if (!/^[A-Z]{4}$/.test(code)) throw new Error("Codes are 4 letters.");
      const r = await N.get(`rooms/${code}`);
      if (!r) throw new Error("No game with that code.");
      const member = r.players && r.players[this.me];
      if (!member && r.status !== "lobby") throw new Error("That game has already started.");
      if (!member && Object.keys(r.players || {}).length >= 4) throw new Error("That game is full (4 players).");
      if (member) await N.update(`rooms/${code}/players/${this.me}`, { connected: true, away: false });
      else { const used = Object.values(r.players || {}).map((p) => p.color); await N.set(`rooms/${code}/players/${this.me}`, { ...this.playerEntry(COLORS.find((c) => !used.includes(c)) || COLORS[5]), team: Object.keys(r.players || {}).length % 2 ? "B" : "A" }); }
      this.enter(code);
    },
    enter(code) {
      const N = Golf.Net;
      this._chatLast = undefined;
      Object.assign(this, { code, room: null, started: false, holePos: -1, seenShots: new Set(), myTurnShown: false, pending: false, doneShown: false });
      N.onDisconnectSet(`rooms/${code}/players/${this.me}/connected`, false);
      this.unsub && this.unsub();
      this.unsub = N.on(`rooms/${code}`, (r) => this.onRoom(r));
      clearInterval(this._tick); this._tick = setInterval(() => this.tick(), 250);
    },

    // ---------------------------------------------------------------- shot clock
    /** Skip a player who ran out the clock: they sit out (like a dropped player) until they tap "I'm back". */
    async skip(uid) {
      const r = this.room; if (!r || r.turn !== uid || this._skipping) return;
      this._skipping = true;
      try {
        const r2 = { ...r, players: { ...r.players, [uid]: { ...r.players[uid], away: true } } };
        await Golf.Net.update(`rooms/${this.code}`, { [`players/${uid}/away`]: true, turn: this.nextTurn(r.balls || {}, r2) });
        if (uid === this.me) { this.myTurnShown = false; Golf.UI.toast("Out of time — tap I'm back to rejoin", 2400); }
      } finally { this._skipping = false; }
    },
    back() { if (this.code) Golf.Net.update(`rooms/${this.code}/players/${this.me}`, { away: false }); },
    tick() {
      const r = this.room, el = $("mpClock"), cs = this.clockSecs(r);
      if (!r || r.status !== "playing" || !cs || !r.turn || !this.turnAt) { if (el) el.textContent = ""; return; }
      const left = Math.max(0, cs - (Date.now() - this.turnAt) / 1000), G = Golf.Game.state;
      if (el) { el.textContent = `${Math.ceil(left)}s`; el.className = left <= 10 ? "low" : ""; }
      const big = $("mpUp");
      if (big && r.turn === this.me) big.dataset.clock = left <= 10 ? Math.ceil(left) : "";
      // my own clock: only while I'm standing over the ball (not mid-swing or while the ball is moving)
      if (r.turn === this.me && left <= 0 && !this.pending && ["address", "rest", "intro"].includes(G.state) && (!Golf.Swing || Golf.Swing.phase === "idle" || !Golf.Swing.phase)) this.skip(this.me);
    },
    async leave(silent) {
      const N = Golf.Net, code = this.code;
      clearInterval(this._tick); this.unsub && this.unsub(); this.unsub = null; this.code = null; this.room = null; this.clearGhosts(); this.hud(null);
      if ($("mpChat")) $("mpChat").classList.add("hidden"); this._chatLast = undefined;
      if (code && N.online) {
        try {
          const r = await N.get(`rooms/${code}`);
          if (r && r.status === "lobby") { if (r.host === this.me) await N.remove(`rooms/${code}`); else await N.remove(`rooms/${code}/players/${this.me}`); }
          else if (r) await N.update(`rooms/${code}/players/${this.me}`, { connected: false });
        } catch (e) { /* ignore */ }
      }
      if (!silent) Golf.Game.quitToHome();
    },

    lobby(r) {
      const ids = Object.keys(r.players || {}).sort((a, b) => r.players[a].joined - r.players[b].joined);
      const c = COURSES[r.setup.ci], host = r.host === this.me;
      const holes = c.holes.length > 9 ? ({ "18": "18 holes", front: "Front 9", back: "Back 9" }[r.setup.holes] || "18 holes") : "9 holes";
      Golf.UI.modal(`<h2>Game lobby</h2>
        <div class="codeBig">${this.code}</div><div class="msub" style="text-align:center">Friends join with this code</div>
        <div class="msub" style="text-align:center">${esc(c.name)} · ${holes} · ${esc(Golf.Course.TEES[r.setup.tees].name)} tees · ${esc((Golf.Env.WEATHER[r.setup.weather] || Golf.Env.WEATHER.clear).name)}</div>
        <div class="setupRow"><div class="lbl">FORMAT</div><div class="opts">${Object.entries(FORMATS).map(([k, f]) => `<button class="opt ${this.fmt(r) === k ? "on" : ""}" data-fmt="${k}" ${host ? "" : "disabled"}><b>${f.name}</b><small>${f.desc}</small></button>`).join("")}</div></div>
        <div class="setupRow"><div class="lbl">SHOT CLOCK</div><div class="opts">${[0, 30, 45, 60].map((k) => `<button class="opt ${this.clockSecs(r) === k ? "on" : ""}" data-clock="${k}" ${host ? "" : "disabled"}><b>${k ? k + "s" : "Off"}</b></button>`).join("")}</div></div>
        <div class="plist">${ids.map((id) => { const tm = this.teamOf(id, r); return `<div class="pl"><i style="background:${r.players[id].color}"></i>${esc(r.players[id].name)}${id === r.host ? ' <small>host</small>' : ""}${id === this.me ? ' <small>you</small>' : ""}${this.F(r).team ? ` <button class="teamTag" data-team="${id}" style="background:${TEAMS[tm].color}" ${host || id === this.me ? "" : "disabled"}>${TEAMS[tm].name}</button>` : ""}</div>`; }).join("")}</div>
        ${this.F(r).team ? '<div class="msub" style="text-align:center">Tap a team badge to switch teams</div>' : ""}
        <div class="btns">${host ? `<button class="btn" id="lbStart">Start (${ids.length} player${ids.length > 1 ? "s" : ""})</button>` : '<div class="msub">Waiting for the host to start…</div>'}<button class="btn alt" id="lbLeave">Leave</button></div>`, true);
      if (host) $("lbStart").onclick = () => this.start();
      document.querySelectorAll("[data-fmt]").forEach((b) => (b.onclick = () => host && Golf.Net.update(`rooms/${this.code}/setup`, { format: b.dataset.fmt })));
      document.querySelectorAll("[data-clock]").forEach((b) => (b.onclick = () => host && Golf.Net.update(`rooms/${this.code}/setup`, { clock: +b.dataset.clock })));
      document.querySelectorAll("[data-team]").forEach((b) => (b.onclick = () => { const id = b.dataset.team; Golf.Net.update(`rooms/${this.code}/players/${id}`, { team: this.teamOf(id, r) === "A" ? "B" : "A" }); }));
      $("lbLeave").onclick = () => this.leave();
    },

    // ---------------------------------------------------------------- game flow
    holeOrder(r) {
      const c = COURSES[r.setup.ci], n = c.holes.length;
      let set = Array.from({ length: n }, (_, i) => i);
      if (n > 9 && r.setup.holes === "front") set = set.slice(0, 9);
      if (n > 9 && r.setup.holes === "back") set = set.slice(9);
      const k0 = Math.max(0, set.indexOf(r.setup.start));
      return set.map((_, k) => set[(k0 + k) % set.length]);
    },
    seeds() { return { pinSeed: (Math.random() * 1e9) | 0, windSeed: (Math.random() * 1e9) | 0 }; },
    async start() {
      const N = Golf.Net, r = this.room;
      let order = Object.keys(r.players).sort((a, b) => r.players[a].joined - r.players[b].joined);
      if (this.F(r).team) {
        const A = order.filter((id) => this.teamOf(id, r) === "A"), B = order.filter((id) => this.teamOf(id, r) === "B");
        if (!A.length || !B.length) { Golf.UI.toast("Team formats need at least one player on each team", 2200); return; }
        order = []; for (let i = 0; i < Math.max(A.length, B.length); i++) { if (A[i]) order.push(A[i]); if (B[i]) order.push(B[i]); }
      } else if (this.fmt(r) === "match" && order.length < 2) { Golf.UI.toast("Match play needs at least 2 players", 2000); return; }
      const hi = this.holeOrder(r)[0];
      const balls = {}; for (const id of order) balls[id] = { x: 0, y: 0, z: 0, lie: "tee", strokes: 0, holed: false, atTee: true };
      await N.update(`rooms/${this.code}`, { status: "playing", order, hole: { pos: 0, hi, ...this.seeds() }, balls, turn: order[0], scores: null, shots: null });
    },

    onRoom(r) {
      const game = Golf.Game, G = game.state;
      if (!r) { if ($("mpChat")) $("mpChat").classList.add("hidden"); this._chatLast = undefined; if (this.code) { Golf.UI.toast("The game was closed", 2000); this.code = null; this.unsub && this.unsub(); this.clearGhosts(); this.hud(null); game.quitToHome(); } return; }
      this.room = r;
      this.renderChat(r);
      if (r.status === "lobby") { this.lobby(r); return; }
      if (!this.started) {
        this.started = true;
        game.startRound(r.setup.ci, { ...r.setup }, { mp: true });   // sets mode "mp" and order; hole loads below
      }
      if (r.hole && r.hole.pos !== this.holePos) {
        this.holePos = r.hole.pos; this.myTurnShown = false; this.pending = false;
        G.roundPos = r.hole.pos;
        game.loadHole(r.hole.hi); game.endIntro();
        this.anims.clear();
      }
      // other players' new shots on this hole -> replay them
      for (const [k, s] of Object.entries(r.shots || {})) {
        if (this.seenShots.has(k)) continue;
        this.seenShots.add(k);
        if (s.uid !== this.me && s.pos === this.holePos) this.replayShot(s);
      }
      this.syncGhosts();
      const tk = `${r.hole && r.hole.pos}|${r.turn}|${Object.keys(r.shots || {}).length}`;
      if (tk !== this.turnKey) { this.turnKey = tk; this.turnAt = Date.now() + (r.turn === this.me ? 0 : 3000); }   // others get a beat for the replay
      // my turn?
      const mine = r.balls && r.balls[this.me];
      if (r.turn === this.me && mine && !mine.holed && !this.pending) {
        if (!this.myTurnShown && ["address", "rest", "intro"].includes(G.state)) {
          this.myTurnShown = true; this.endWatch();
          if (!mine.atTee) { G.ball = { x: mine.x, y: mine.y, z: mine.z }; G.strokes = mine.strokes; }
          if (G.state === "address" || G.state === "rest") game.toAddress();
          this.turnAt = Date.now(); Golf.UI.toast("Your turn", 1400);
        }
      } else if (r.turn !== this.me) this.myTurnShown = false;
      this.hud(r);
      // host keeps things moving
      if (this.isHost()) this.hostDuties(r);
      if (r.status === "done" && !this.doneShown) { this.doneShown = true; this.showFinal(r); }
    },

    /** loadHole hook: everyone uses the room's seeds -> same pin, wind and temperature. */
    applyHole(H) {
      const r = this.room; if (!r || !r.hole) return;
      Golf.Course.setPin(H, U.mulberry32(r.hole.pinSeed));
      Golf.Env.randomize(Golf.Game.windRange(), U.mulberry32(r.hole.windSeed));
    },

    /** strike hook: a seed so everyone's replay bounces the same way. */
    shotSeed() { return (Math.random() * 1e9) | 0; },
    recordShot(launch, seed, start) {
      if (!this.code) return;
      this.pending = true;
      Golf.Net.push(`rooms/${this.code}/shots`, { uid: this.me, hi: Golf.Game.state.hi, pos: this.holePos, launch: JSON.parse(JSON.stringify(launch)), seed, start: { x: start.x, y: start.y, z: start.z } });
    },
    /** After my shot has fully resolved (penalties/relief done): publish my ball and pass the turn. */
    async afterMyShot() {
      if (!this.code || !this.pending) return;
      const G = Golf.Game.state, N = Golf.Net;
      this.pending = false; this.myTurnShown = false;
      const ball = { x: G.ball.x, y: G.ball.y, z: G.ball.z, lie: G.lie, strokes: G.strokes, holed: false, atTee: false };
      let balls = { ...(this.room.balls || {}), [this.me]: ball };
      if (this.fmt() === "scramble") {
        ball.done = true;
        const res = this.scrambleResolve(balls);
        await N.update(`rooms/${this.code}`, { balls: res.balls, ...res.scores, turn: this.nextTurn(res.balls) });
        return;
      }
      await N.update(`rooms/${this.code}`, { [`balls/${this.me}`]: ball, turn: this.nextTurn(balls) });
    },
    async holed(strokes) {
      if (!this.code) return;
      const N = Golf.Net, G = Golf.Game.state;
      this.pending = false;
      const ball = { x: G.hole.pin.x, y: G.hole.pin.y, z: G.hole.pin.z, lie: "green", strokes, holed: true, atTee: false };
      const balls = { ...(this.room.balls || {}), [this.me]: ball };
      if (this.fmt() === "scramble") {   // one holed ball holes the team
        const sc = {};
        for (const id of this.room.order || []) if (this.teamOf(id) === this.teamOf(this.me)) { balls[id] = { ...ball }; sc[`scores/${id}/${G.hi}`] = strokes; }
        await N.update(`rooms/${this.code}`, { balls, ...sc, turn: this.nextTurn(balls) });
        return;
      }
      await N.update(`rooms/${this.code}`, { [`balls/${this.me}`]: ball, [`scores/${this.me}/${G.hi}`]: strokes, turn: this.nextTurn(balls) });
    },
    /**
     * Scramble: once every (connected) teammate has hit this stroke, the team takes the best ball —
     * fewest strokes (penalties count), then a holed ball, then the best lie, then closest to the hole —
     * and every teammate plays the next stroke from there.
     */
    scrambleResolve(balls, r = this.room) {
      const team = this.teamOf(this.me, r), pin = Golf.Game.state.hole.pin, scores = {};
      const mates = (r.order || []).filter((id) => this.teamOf(id, r) === team && this.on(id, r));
      if (!mates.every((id) => balls[id] && (balls[id].done || balls[id].holed))) return { balls, scores };
      const rank = { green: 0, fringe: 1, fairway: 1, firstCut: 2, tee: 2, rough: 3, deep: 4, bunker: 4 };
      const best = mates.map((id) => balls[id]).sort((a, b) => (a.strokes - b.strokes) || ((b.holed ? 1 : 0) - (a.holed ? 1 : 0)) ||
        ((rank[a.lie] ?? 3) - (rank[b.lie] ?? 3)) * 0.4 + (Math.hypot(a.x - pin.x, a.y - pin.y) - Math.hypot(b.x - pin.x, b.y - pin.y)) / 30)[0];
      const out = { ...balls };
      for (const id of mates) out[id] = { x: best.x, y: best.y, z: best.z, lie: best.lie, strokes: best.strokes, holed: !!best.holed, atTee: false, done: false };
      if (best.holed) for (const id of mates) scores[`scores/${id}/${Golf.Game.state.hi}`] = best.strokes;
      return { balls: out, scores };
    },
    /** Honor on the tee (order), then whoever is furthest from the hole. Skips holed / disconnected players. */
    nextTurn(balls, r = this.room) {
      const pin = Golf.Game.state.hole.pin;
      const live = (r.order || []).filter((id) => balls[id] && !balls[id].holed && !balls[id].done && this.on(id, r));
      if (!live.length) return null;
      const onTee = live.filter((id) => balls[id].atTee);
      if (onTee.length) return onTee[0];
      return live.sort((a, b) => Math.hypot(balls[b].x - pin.x, balls[b].y - pin.y) - Math.hypot(balls[a].x - pin.x, balls[a].y - pin.y))[0];
    },
    hostDuties(r) {
      if (r.status !== "playing" || !r.balls || this._hostBusy) return;
      const N = Golf.Net, live = (r.order || []).filter((id) => this.on(id, r));
      // stuck turn (player left or already holed) -> repair
      const t = r.turn;
      if (t && (!this.on(t, r) || (r.balls[t] && r.balls[t].holed))) { N.update(`rooms/${this.code}`, { turn: this.nextTurn(r.balls, r) }); return; }
      if (!t && live.some((id) => r.balls[id] && !r.balls[id].holed && !r.balls[id].done)) { N.update(`rooms/${this.code}`, { turn: this.nextTurn(r.balls, r) }); return; }
      // shot clock backstop: a player whose own clock never fired (tab asleep) is skipped after a grace period
      const cs = this.clockSecs(r);
      if (cs && t && this.turnAt && t !== this.me && Date.now() - this.turnAt > (cs + 20) * 1000) { this.skip(t); return; }
      // everyone (still connected) holed -> next hole or finish
      if (live.length && live.every((id) => r.balls[id] && r.balls[id].holed)) {
        this._hostBusy = true;
        setTimeout(async () => {
          try {
            const holes = this.holeOrder(r), pos = r.hole.pos;
            const mt = this.F(r).match ? this.matchTable(r) : null;
            if (pos + 1 >= holes.length || (mt && mt.decided)) await N.update(`rooms/${this.code}`, { status: "done", turn: null });
            else {
              const hi = r.hole.hi;
              const sc = (id) => (r.scores && r.scores[id] && r.scores[id][hi]) ?? 99;
              const order = [...r.order].sort((a, b) => sc(a) - sc(b));   // honor: best score on the last hole
              const balls = {}; for (const id of order) balls[id] = { x: 0, y: 0, z: 0, lie: "tee", strokes: 0, holed: false, atTee: true };
              await N.update(`rooms/${this.code}`, { order, hole: { pos: pos + 1, hi: holes[pos + 1], ...this.seeds() }, balls, turn: order.find((id) => live.includes(id)) || order[0] });
            }
          } finally { this._hostBusy = false; }
        }, 2500);
      }
    },

    // ---------------------------------------------------------------- ghosts (other players' balls)
    ghost(uid) {
      if (this.ghosts.has(uid)) return this.ghosts.get(uid);
      const T = THREE, p = this.room.players[uid];
      const grp = new T.Group();
      const ball = new T.Mesh(new T.SphereGeometry(0.06, 14, 10), new T.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.85 }));
      grp.add(ball);
      const cv = document.createElement("canvas"); cv.width = 256; cv.height = 64; const c = cv.getContext("2d");
      c.fillStyle = "rgba(0,0,0,.55)"; c.beginPath(); c.roundRect ? c.roundRect(8, 10, 240, 44, 12) : c.rect(8, 10, 240, 44); c.fill();
      c.fillStyle = p.color; c.font = "bold 28px system-ui, sans-serif"; c.textAlign = "center"; c.fillText(p.name.slice(0, 14), 128, 43);
      const spr = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv), depthTest: false, transparent: true }));
      spr.scale.set(1.3, 0.33, 1); spr.position.y = 0.7; spr.renderOrder = 10; grp.add(spr);
      const trail = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: p.color, transparent: true, opacity: 0.8 }));
      Golf.Scene.scene.add(grp, trail);
      const g = { grp, ball, spr, trail };
      this.ghosts.set(uid, g);
      return g;
    },
    clearGhosts() {
      for (const g of this.ghosts.values()) { Golf.Scene.scene.remove(g.grp, g.trail); }
      this.ghosts.clear(); this.anims.clear();
    },
    syncGhosts() {
      const r = this.room; if (!r || !r.balls) return;
      for (const [uid, b] of Object.entries(r.balls)) {
        if (uid === this.me) continue;
        const g = this.ghost(uid);
        if (this.anims.has(uid)) continue;
        const H = Golf.Game.state.hole;
        const k = (this.room.order || []).indexOf(uid) + 1;
        const pos = b.atTee ? { x: (k % 2 ? 1 : -1) * 1.6 * Math.ceil(k / 2), y: 0.4, z: H.heightAt(0, 0) } : b;   // side by side on the tee
        g.grp.visible = !b.holed;
        g.grp.position.set(pos.x, pos.z + 0.06, pos.y);
        g.trail.visible = false;
      }
    },
    replayShot(s) {
      const H = Golf.Game.state.hole;
      const sim = Golf.Physics.simulate(s.launch, H, { rng: U.mulberry32(s.seed) });
      const watched = this.watch && this.watch.uid === s.uid;   // putts too: you watch them stroke it
      // watching them: their golfer swings first (1.6 s), then the ball flies
      const b0 = (this.room.balls || {})[s.uid] || {};
      this.anims.set(s.uid, { frames: sim.frames, sim, start: s.start, t: watched ? -1.6 : 0, swing: watched, putt: !!s.launch.putt, end: sim.frames.length ? sim.frames[sim.frames.length - 1].t : 0, startLie: b0.atTee ? "tee" : b0.lie, strokes: (b0.strokes || 0) + 1 });
      if (watched) return;
      Golf.UI.toast(`${this.nameOf(s.uid)} hits`, 1200);
      Golf.Audio.impact && Golf.Audio.impact(0.9, false);
    },
    // ---------------------------------------------------------------- spectating (broadcast view of whoever is hitting)
    /** Who should I be watching right now? (their turn, I'm waiting at address) */
    watchTarget() {
      const r = this.room, G = Golf.Game.state;
      if (!r || r.status !== "playing" || !r.turn || r.turn === this.me || !G.hole) return null;
      if (G.state !== "address" && G.state !== "rest") return null;
      const b = (r.balls || {})[r.turn];
      if (!b || b.holed) return null;
      return r.turn;
    },
    /** Put the golfer rig over the other player's ball, in their style and look. */
    startWatch(uid) {
      const r = this.room, G = Golf.Game.state, H = G.hole, p = r.players[uid] || {}, b = r.balls[uid];
      const k = (r.order || []).indexOf(uid) + 1;
      const pos = b.atTee ? { x: 0, y: 0, z: H.heightAt(0, 0) } : { x: b.x, y: b.y, z: b.z };
      const aim = Math.atan2(H.pin.x - pos.x, -(H.pin.y - pos.y));
      const d = Math.hypot(H.pin.x - pos.x, H.pin.y - pos.y), lie = b.atTee ? "tee" : b.lie || "fairway";
      // the club they'd likely hit from here
      const C = Golf.Clubs.clubs; let club = C.find((c) => c.putter);
      if (lie !== "green") {
        const cands = C.filter((c) => !c.putter && c.stock && c.stock.carry);
        club = cands.filter((c) => c.stock.carry >= d * 0.96).sort((a, b2) => a.stock.carry - b2.stock.carry)[0] || cands.sort((a, b2) => b2.stock.carry - a.stock.carry)[0] || club;
        if (b.atTee && H.par > 3) club = cands.find((c) => c.id === "D") || club;
      }
      const Gf = Golf.Golfer;
      Gf.setStyle(p.style || "scott", p.look);
      Gf.setShot("normal", lie); Gf.configure(club); Gf.place(pos, aim); Gf.resetAddress();
      this.watch = { uid, pos, aim, lie, club, k };
      Golf.Camera.setMode(club.putter ? "putt" : "address", { snap: false });
    },
    endWatch() {
      if (!this.watch) return;
      this.watch = null;
      const game = Golf.Game, P = game.prefs;
      Golf.Golfer.setStyle(P.style || "scott", (P.looks || {})[P.style || "scott"]);
      if (game.state.state === "address") { game.configureGolfer(); Golf.Golfer.place(game.state.ball, game.state.aim); game.addressCamera(false); }
    },
    /** Camera context while watching: address over their ball, then follow their flight like the broadcast camera. */
    spectateCtx() {
      const w = this.watch; if (!w) return null;
      const H = Golf.Game.state.hole, a = this.anims.get(w.uid);
      if (a && a.t >= 0 && !a.putt) {
        const fr = a.frames; let k = 0; while (k < fr.length - 1 && fr[k + 1].t < a.t) k++;
        const f = fr[k] || w.pos;
        Golf.Camera.setMode("replay");
        return { ball: { x: f.x, y: f.y, z: f.z }, replay: { start: a.start || w.pos, carryPoint: a.sim.carryPoint || a.sim.rest, apex: a.sim.apex }, replayAngle: 3, pin: H.pin, golferSide: Golf.Golfer.lefty ? -1 : 1, playT: a.t, aim: w.aim, target: H.pin };
      }
      return { ball: w.pos, aim: w.aim, target: H.pin, putting: !!w.club.putter, pinDist: Math.hypot(H.pin.x - w.pos.x, H.pin.y - w.pos.y) };
    },

    update(dt) {
      // follow whoever is hitting
      const wt = this.watchTarget();
      if (wt && (!this.watch || this.watch.uid !== wt) && !this.anims.size) this.startWatch(wt);
      else if (!wt && this.watch && !this.anims.size) this.endWatch();
      for (const [uid, a] of this.anims) {
        const g = this.ghost(uid); a.t += dt;
        if (a.swing && a.t < 0) {   // their swing, synced so impact lands as the ball leaves
          const Gf = Golf.Golfer, t = a.t + 1.6;
          if (t < 0.95) Gf.drive(Golf.util.smooth(0.05, 0.95, t / 0.95), 0, "back"); else Gf.drive(1, Golf.util.clamp((t - 0.95) / 0.65, 0, 1), "forward");
          if (a.t + dt >= 0) { Gf.startFollow(1); Golf.Audio.impact && Golf.Audio.impact(0.9, false); }
          g.grp.visible = true; const st = a.start || (this.watch && this.watch.pos); if (st) g.grp.position.set(st.x, st.z + 0.06, st.y);
          continue;
        }
        const fr = a.frames; let k = 0; while (k < fr.length - 1 && fr[k + 1].t < a.t) k++;
        const f = fr[k] || { x: 0, y: 0, z: 0 };
        g.grp.visible = true; g.grp.position.set(f.x, f.z + 0.06, f.y);
        const pts = []; for (let i = 0; i <= k; i += 2) pts.push(new THREE.Vector3(fr[i].x, fr[i].z + 0.05, fr[i].y));
        if (pts.length > 1) { g.trail.geometry.dispose(); g.trail.geometry = new THREE.BufferGeometry().setFromPoints(pts); g.trail.visible = true; }
        if (!a.called && a.t > a.end + 0.2) {
          a.called = true;
          const H = Golf.Game.state.hole, rest = a.sim.rest;
          try { Golf.Announcer && Golf.Announcer.shot({ name: this.nameOf(uid), other: null, shot: { start: a.start, putt: a.putt }, sim: a.sim, hole: H, lieAfter: ["holed", "water", "oob"].includes(a.sim.result) ? null : H.surfaceAt(rest.x, rest.y), startLie: a.startLie, strokes: a.strokes }); } catch (e) { /* */ }
        }
        if (a.t > a.end + 1.2) { this.anims.delete(uid); g.trail.visible = false; this.syncGhosts(); }
      }
    },

    // ---------------------------------------------------------------- live chat (lobby + in game)
    chatEl() {
      let el = $("mpChat");
      if (!el) {
        el = document.createElement("div"); el.id = "mpChat";
        el.innerHTML = `<div class="chLog" id="chLog"></div>
          <div class="chReact">${["👏 Nice shot", "🔥", "😬 Unlucky", "😂", "⛳ GG"].map((t) => `<button data-react="${t}">${t}</button>`).join("")}</div>
          <div class="chIn"><input id="chInput" maxlength="200" placeholder="Chat… (T to type, Enter to send)"><button id="chSend">Send</button></div>`;
        document.body.appendChild(el);
        $("chInput").addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") { this.sendChat($("chInput").value); $("chInput").value = ""; $("chInput").blur(); }
          if (e.key === "Escape") $("chInput").blur();
        });
        $("chInput").addEventListener("focus", () => el.classList.add("focus"));
        $("chInput").addEventListener("blur", () => el.classList.remove("focus"));
        $("chSend").onclick = () => { this.sendChat($("chInput").value); $("chInput").value = ""; };
        el.querySelectorAll("[data-react]").forEach((b) => (b.onclick = () => this.sendChat(b.dataset.react)));
      }
      return el;
    },
    chatFocus() { if (!this.code) return; this.chatEl(); $("chInput").focus(); },
    sendChat(text) {
      text = String(text || "").trim().slice(0, 200);
      if (!text || !this.code) return;
      const now = Date.now(); if (now - (this._lastChat || 0) < 700) return; this._lastChat = now;
      const p = (this.room && this.room.players && this.room.players[this.me]) || {};
      Golf.Net.push(`rooms/${this.code}/chat`, { uid: this.me, name: Golf.Net.user.name, color: p.color || "#fff", text, t: now });
    },
    renderChat(r) {
      const el = this.chatEl();
      el.classList.toggle("hidden", !this.code || !r);
      if (!r) return;
      const msgs = Object.entries(r.chat || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-200);
      const last = msgs.length ? msgs[msgs.length - 1][0] : null;
      if (last === this._chatLast) return;
      const fresh = this._chatLast !== undefined;
      this._chatLast = last;
      const log = $("chLog"), atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 12;   // reading history? don't yank them down
      log.innerHTML = msgs.map(([k, m]) => `<div class="chMsg" data-t="${m.t || 0}"><b style="color:${esc(m.color)}">${esc(m.name)}</b> ${esc(m.text)}</div>`).join("");
      if (atBottom || !fresh || msgs[msgs.length - 1][1].uid === this.me) log.scrollTop = 1e6;
      el.classList.add("recent"); clearTimeout(this._chatFade); this._chatFade = setTimeout(() => el.classList.remove("recent"), 9000);
      if (fresh && msgs.length && msgs[msgs.length - 1][1].uid !== this.me) Golf.Audio.click && Golf.Audio.click();
    },

    // ---------------------------------------------------------------- HUD + scorecard
    hud(r) {
      let el = $("mpHud");
      if (!el) { el = document.createElement("div"); el.id = "mpHud"; el.className = "hud"; $("game").appendChild(el); }
      if (!r || r.status !== "playing") { el.classList.add("hidden"); const up = $("mpUp"); if (up) up.className = "hidden"; return; }
      el.classList.remove("hidden");
      const par = Golf.Game.state.hole ? Golf.Game.state.hole.par : 4;
      const rows = (r.order || []).map((id) => {
        const p = r.players[id] || { name: "?", color: "#fff" }, b = (r.balls || {})[id] || {};
        const tot = Object.entries((r.scores || {})[id] || {}).reduce((a, [hi, s]) => a + s - COURSES[r.setup.ci].holes[+hi].par, 0);
        const tm = this.F(r).team ? `<em class="tmDot" style="background:${TEAMS[this.teamOf(id, r)].color}"></em>` : "";
        return `<div class="mpRow ${r.turn === id ? "turn" : ""} ${p.connected === false || p.away ? "off" : ""}">${tm}<i style="background:${p.color}"></i><span>${esc(p.name)}</span><small>${b.holed ? "✓" : b.done ? "…" : b.strokes || 0}</small><b>${tot === 0 ? "E" : tot > 0 ? "+" + tot : tot}</b></div>`;
      }).join("") + (this.F(r).match ? `<div class="mpMatch">${esc(this.matchTable(r).text)}</div>` : this.fmt(r) === "scramble" ? `<div class="mpMatch">${this.sides(r).map((s) => `${esc(s.name)} ${this.fmtTp(this.sideTotal(r, s))}`).join(" · ")}</div>` : "");
      const t = r.turn === this.me ? '<div class="mpTurn you">YOUR TURN</div>' : r.turn ? `<div class="mpTurn">${esc(this.nameOf(r.turn))} to play</div>` : '<div class="mpTurn">Hole finished</div>';
      const meP = r.players[this.me] || {};
      el.innerHTML = `${t}<span id="mpClock"></span><div class="mpCode">Game ${this.code} · ${esc(this.F(r).name)}</div>${rows}${meP.away ? '<button class="btn" id="mpBack">I\'m back</button>' : ""}`;
      if ($("mpBack")) $("mpBack").onclick = () => this.back();
      let up = $("mpUp");
      if (!up) { up = document.createElement("div"); up.id = "mpUp"; $("game").appendChild(up); }
      const done = !r.turn;
      up.className = r.turn === this.me ? "you" : done ? "hidden" : "";
      up.innerHTML = r.turn === this.me ? "You're up to hit" : done ? "" : `<i style="background:${esc((r.players[r.turn] || {}).color || "#fff")}"></i>${esc(this.nameOf(r.turn))} is up to hit`;
      void par;
    },
    scorecardRows() {
      const r = this.room; if (!r) return "";
      const G = Golf.Game.state, defs = G.course.holes;
      return (r.order || []).map((id) => {
        const p = r.players[id], s = (r.scores || {})[id] || {};
        const tot = Object.values(s).reduce((a, b) => a + b, 0);
        const tp = Object.entries(s).reduce((a, [hi, v]) => a + v - defs[+hi].par, 0);
        return { name: p.name, color: p.color, scores: s, tot, tp };
      });
    },
    fmtTp(v) { return v === 0 ? "E" : v > 0 ? "+" + v : String(v); },
    sideTotal(r, s) { const defs = COURSES[r.setup.ci].holes; return this.holesDone(r).reduce((a, hi) => { const v = this.sideHole(r, s, hi); return v == null ? a : a + v - defs[hi].par; }, 0); },
    showFinal(r) {
      const rows = this.scorecardRows().sort((a, b) => a.tp - b.tp);
      const tp = (v) => (v === 0 ? "E" : v > 0 ? "+" + v : v);
      const c = COURSES[r.setup.ci];
      const F = this.F(r);
      const head = F.match ? (() => { const m = this.matchTable(r); return `<div class="mpFinal">${esc(m.sides.length === 2 ? m.text : (m.leaders.length === 1 ? m.leaders[0].name + " wins" : "Tied") + " — " + m.text)}</div>`; })()
        : F.team ? (() => { const s = this.sides(r).map((x) => ({ ...x, t: this.sideTotal(r, x) })).sort((a, b) => a.t - b.t); return `<div class="mpFinal">${s[0].t === s[1].t ? "Tied" : esc(s[0].name) + " wins"} · ${s.map((x) => `${esc(x.name)} ${tp(x.t)}`).join(" · ")}</div>`; })() : "";
      Golf.UI.modal(`<h2>Final — ${esc(c.name)}</h2><div class="msub">${esc(F.name)}</div>${head}
        <div class="plist">${rows.map((x, i) => `<div class="pl big"><span class="pos">${i + 1}</span><i style="background:${x.color}"></i>${esc(x.name)}<b>${x.tot}</b><small>${tp(x.tp)}</small></div>`).join("")}</div>
        <div class="btns"><button class="btn" id="fnHome">Main menu</button></div>`);
      $("fnHome").onclick = () => this.leave();
      const me = rows.find((x) => x.name === Golf.Net.user.name);
      const G = Golf.Game.state;
      if (me) Online.saveRound({ courseId: c.id, course: c.name, holesKey: r.setup.holes || "all", holesLabel: (G.order || []).length + " holes", total: me.tot, toPar: me.tp, mp: true, players: rows.length });
    },
  };

  Golf.Online = Online;
  Golf.Multi = Multi;
})();
