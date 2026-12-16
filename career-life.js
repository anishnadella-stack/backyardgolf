/**
 * Career, part 2 — the off-course life (kept out of career.js so that file stops growing):
 *   image & followers · press conferences & decisions (2K-style dialogue) · staff you have to win over ·
 *   injuries & random events · Monday qualifiers · bag loadouts · apparel & accessories · the gym ·
 *   weekly energy for training.
 *
 * Image: st.img.persona runs from -100 (villain) to +100 (fan favourite).
 *   villain  → calmer under pressure (clutch), but most staff and family-friendly sponsors won't work with you
 *   favourite → more staff and sponsors will sign, the crowd is on your side, but you feel the weight of expectation
 */
(function () {
  const C = Golf.Career, D = Golf.CareerData, U = Golf.util;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  const rnd = Math.random, pick = (a) => a[Math.floor(rnd() * a.length)];
  const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");
  const fmtK = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "K" : Math.round(n) + "");
  const ROLES = ["coach", "pcoach", "caddie", "manager", "social"];
  const ATTR_N = { drive: "Power", acc: "Accuracy", app: "Approach", sg: "Short game", putt: "Putting", comp: "Composure" };
  const absWeek = (st) => st.year * 100 + st.week;

  Object.assign(C, {
    // ================================================================== image & followers
    img() {
      const st = this.st;
      if (!st.img) st.img = { persona: 0, followers: st.path === "phenom" ? 40000 : st.path === "college" ? 12000 : 4000 };
      return st.img;
    },
    personaLabel(p = this.img().persona) { return p <= -60 ? "Villain" : p <= -20 ? "Bad boy" : p < 20 ? "Unknown" : p < 60 ? "Crowd favourite" : "Fan favourite"; },
    addPersona(d) { const I = this.img(); I.persona = U.clamp(Math.round(I.persona + d * (1 - 0.25 * ((this.st.staff.social || 0) > 0 && d < 0 ? 1 : 0))), -100, 100); },
    addFollowers(mul) { const I = this.img(); I.followers = Math.round(I.followers * (1 + mul) + 200); },
    /** Pressure tweak from your image: villains thrive on it, favourites carry expectation. */
    imagePressure() { const p = this.img().persona; return p < 0 ? (p / 100) * 0.12 : (p / 100) * 0.035; },
    likeability() { const I = this.img(); return U.clamp(50 + I.persona * 0.4 + Math.log10(Math.max(10, I.followers)) * 3 - 12, 0, 100); },

    // ================================================================== dialogue UI (press, decisions, offers)
    /**
     * opts: { kind: "PRESS CONFERENCE", title, from, lines: [{who, text, me}], choices: [{label, sub, act()}] }
     * Rendered like a broadcast chat with your avatar and the personality meter.
     */
    dialog(opts) {
      const st = this.st, I = this.img(), L = (Golf.Game.prefs.looks || {})[Golf.Game.prefs.style || "scott"] || Golf.Golfer.look || {};
      const avatar = `<svg viewBox="0 0 200 240" class="dlgAv"><defs><linearGradient id="avs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${L.shirt || "#e8edf2"}"/><stop offset="1" stop-color="${L.shirt || "#c8ced4"}" stop-opacity=".85"/></linearGradient></defs>
        <path d="M30 240 q0 -70 70 -78 q70 8 70 78z" fill="url(#avs)"/><path d="M84 160 l16 22 l16 -22z" fill="rgba(0,0,0,.12)"/>
        <rect x="88" y="128" width="24" height="30" rx="8" fill="${L.skin || "#d9a882"}"/>
        <ellipse cx="100" cy="98" rx="34" ry="40" fill="${L.skin || "#d9a882"}"/>
        ${L.beard && L.beard !== "none" ? `<path d="M68 104 q32 ${L.beard === "full" ? 52 : 40} 64 0 q-4 22 -32 26 q-28 -4 -32 -26z" fill="${L.hair || "#3b2a1d"}" opacity="${L.beard === "stubble" ? 0.35 : 0.95}"/>` : ""}
        <ellipse cx="88" cy="96" rx="4" ry="3" fill="#222"/><ellipse cx="112" cy="96" rx="4" ry="3" fill="#222"/><path d="M90 122 q10 6 20 0" stroke="#8a4a3a" stroke-width="3" fill="none"/>
        ${L.hat !== "none" ? `<path d="M64 84 q36 -46 72 0z" fill="${L.hatColor || "#1d2a44"}"/><path d="M64 84 q36 -4 82 8 q-40 -2 -82 0z" fill="${L.hatColor || "#1d2a44"}"/>` : `<path d="M66 86 q34 -50 68 0 q-34 -18 -68 0z" fill="${L.hair || "#3b2a1d"}"/>`}
        ${L.glasses ? `<rect x="76" y="90" width="20" height="10" rx="4" fill="#111"/><rect x="104" y="90" width="20" height="10" rx="4" fill="#111"/>` : ""}</svg>`;
      const meterX = (I.persona + 100) / 2;
      Golf.UI.modal(`<div class="dlg">
        <div class="dlgL"><div class="dlgKind">${esc(opts.kind || "")}</div><h2>${esc(opts.title || "")}</h2>
          <div class="dlgChat">${(opts.lines || []).map((l) => `<div class="dlgMsg ${l.me ? "me" : ""}"><div class="dlgWho"><span class="dlgDot">${esc((l.who || "?")[0])}</span>${esc(l.who)}</div><div class="dlgTxt">${esc(l.text)}</div></div>`).join("")}</div></div>
        <div class="dlgR">${avatar}<div class="dlgName">${esc(st.name)}</div>
          <div class="dlgMeter"><div class="lbl">PERSONALITY · ${esc(this.personaLabel())}</div><div class="dlgBar"><i style="left:${meterX}%"></i></div><div class="dlgEnds"><span>VILLAIN</span><span>FAN FAVOURITE</span></div>
          <div class="msub">${fmtK(I.followers)} followers</div></div></div>
        <div class="dlgChoices">${opts.choices.map((ch, i) => `<button class="dlgCh" data-ch="${i}"><b>${esc(ch.label)}</b>${ch.sub ? `<small>${esc(ch.sub)}</small>` : ""}</button>`).join("")}</div></div>`, true);
      document.querySelectorAll("[data-ch]").forEach((b) => (b.onclick = () => { const ch = opts.choices[+b.dataset.ch]; this.save(); ch.act(); }));
    },

    /** Press conference after an event (or about a rival / LIV rumour). */
    press(kind, then) {
      const st = this.st, bank = D.PRESS[kind] || D.PRESS.top10, [outlet, q, answers] = pick(bank);
      const lines = [{ who: outlet, text: q }];
      this.dialog({ kind: "PRESS CONFERENCE", title: kind === "major" ? "Major champion's presser" : kind === "win" ? "Winner's press conference" : kind === "mc" ? "Missed cut" : kind === "rival" ? "The rivalry" : kind === "liv" ? "LIV rumours" : "Post-round interview", lines,
        choices: answers.map(([text, dp, fm]) => ({ label: text, sub: dp > 4 ? "Fan favourite +" : dp < -4 ? "Villain + · more clicks" : "Neutral", act: () => {
          this.addPersona(dp); this.addFollowers(0.01 * fm * (kind === "win" || kind === "major" ? 6 : 1));
          if (dp <= -8) this.news(`${st.name} fires back`, `"${text}" — the quote is everywhere this week.`, "press");
          else if (dp >= 8) this.news(`${st.name} wins over the crowd`, `"${text}"`, "press");
          this.staffMood(dp); then && then();
        } })) });
    },

    // ================================================================== staff: people, not tiers
    team() { const st = this.st; st.crew = st.crew && typeof st.crew === "object" ? st.crew : {}; for (const r of ROLES) if (!(r in st.crew)) st.crew[r] = (st.staff[r] || 0) > 0 ? this.makeStaff(r, st.staff[r], "any") : null; return st.crew; },
    makeStaff(role, tier, want) {
      const T = D.STAFF[role].tiers[tier] || ["", 0, 0];
      return { name: `${pick(D.STAFF_FIRST)} ${pick(D.STAFF_LAST)}`, role, tier, title: T[0], salary: Math.round(T[1] * (0.85 + rnd() * 0.3) / 50) * 50, pct: T[2] || 0, want: want || pick(["hero", "hero", "hero", "any", "villain"]), rel: 60 };
    },
    market() {
      const st = this.st, now = absWeek(st);
      if (!st.market || now - st.market.wk >= 5 || st.market.year !== st.year && st.week === 0) {
        const cands = [];
        for (const r of ROLES) {
          const n = D.STAFF[r].tiers.length - 1;
          for (let k = 0; k < 3; k++) {
            const t = 1 + Math.min(n - 1, Math.floor(Math.pow(rnd(), 1.7) * n));   // elite staff are rare
            cands.push({ id: `${r}${now}${k}`, ...this.makeStaff(r, t) });
          }
        }
        st.market = { wk: now, year: st.year, cands };
      }
      return st.market;
    },
    /** Chance a candidate says yes: elite staff are picky, they care about your image, your tour and your results. */
    offerChance(c, sweet) {
      const st = this.st, I = this.img(), p = I.persona / 100;
      let x = 0.78 - 0.16 * c.tier;
      x += c.want === "hero" ? p * 0.4 : c.want === "villain" ? -p * 0.4 : 0;
      x += U.clamp((Math.log10(Math.max(10, I.followers)) - 4) * 0.06, -0.1, 0.18);
      x += ({ pga: 0.12, liv: 0.1, kft: 0, mini: -0.12, college: -0.22 })[st.tour] || 0;
      x += Math.min(0.12, st.stats.wins * 0.02) + (st.stats.majors ? 0.08 : 0);
      if (sweet) x += 0.15;
      return U.clamp(x, 0.03, 0.96);
    },
    hire(id, sweet) {
      const st = this.st, M = this.market(), c = M.cands.find((x) => x.id === id); if (!c || c.asked) return;
      c.asked = true;
      const pay = Math.round(c.salary * (sweet ? 1.25 : 1));
      if (st.money < pay * 2) { c.asked = false; Golf.UI.toast(`Need ${money(pay * 2)}`, 2400); return; }
      if (rnd() < this.offerChance(c, sweet)) {
        const T = this.team(); if (T[c.role]) this.news(`${st.name} parts ways with ${T[c.role].name}`, `${T[c.role].title} replaced.`, "press");
        T[c.role] = { ...c, salary: pay, rel: 65 }; st.staff[c.role] = c.tier;
        M.cands = M.cands.filter((x) => x.id !== id);
        this.news(`${c.name} joins Team ${st.name.split(" ").pop()}`, `${c.title} signs on at ${money(pay)} a week.`, "press");
        Golf.UI.toast(`${c.name} accepted!`, 2000);
      } else {
        c.declined = pick(c.want === "hero" && this.img().persona < 0 ? ["I don't love how you carry yourself in the press.", "Not a fit for my reputation."] : c.want === "villain" && this.img().persona > 30 ? ["You're a bit too nice for me, kid.", "I need someone with an edge."] : ["I'm looking for a player with more status.", "Come back with a few more results.", "Timing's not right."]);
        Golf.UI.toast(`${c.name} declined`, 1800);
      }
      this.save();
    },
    fire(role) {
      const st = this.st, T = this.team(), s = T[role]; if (!s) return;
      this.news(`${st.name} fires ${s.title.toLowerCase()} ${s.name}`, "A change in the team.", "press");
      T[role] = null; st.staff[role] = 0; this.addPersona(-3); this.staffMood(-3); this.save();
    },
    /** Your answers in public move how your team feels about you too. */
    staffMood(dp) {
      for (const s of Object.values(this.team())) if (s) s.rel = U.clamp(s.rel + (s.want === "hero" ? dp * 0.4 : s.want === "villain" ? -dp * 0.4 : 0), 0, 100);
    },
    staffWeek(mine, lines) {
      const st = this.st, T = this.team(), p = this.img().persona;
      for (const r of ROLES) {
        const s = T[r]; if (!s) continue;
        let d = 0;
        if (mine) d += mine.pos === "MC" ? -3 : mine.pos === 1 ? 6 : mine.pos <= 10 ? 3 : mine.pos <= 30 ? 0.5 : -1;
        if (s.want === "hero" && p < -30) d -= 1.5; if (s.want === "villain" && p > 30) d -= 1.5;
        s.rel = U.clamp(s.rel + d, 0, 100);
        if (s.rel < 12) { lines.push(`💼 ${s.name} (${s.title}) has quit the team.`); this.news(`${s.name} walks away from ${st.name}`, "Sources say the relationship had soured.", "press"); T[r] = null; st.staff[r] = 0; }
      }
    },
    tab_team() {
      const st = this.st, T = this.team(), M = this.market(), I = this.img();
      const rel = (v) => `<span class="relBar"><i style="width:${v}%;background:${v > 60 ? "#46b36b" : v > 30 ? "#e0b84f" : "#d9534f"}"></i></span>`;
      const fx = { coach: "Swing growth", pcoach: "Putting growth", caddie: "Calmer under pressure, course knowledge", manager: "Sponsor offers", social: "Followers & image control" };
      return `<div class="msub">${esc(this.personaLabel())} · ${fmtK(I.followers)} followers · likeability ${Math.round(this.likeability())}/100 — staff pick who they work for. Villains get clutch; favourites get options.</div>
        <div class="teamGrid">${ROLES.map((r) => { const s = T[r]; return `<div class="teamCard ${s ? "" : "empty"}"><div class="lbl">${D.STAFF[r].name.toUpperCase()}</div>${s ? `<b>${esc(s.name)}</b><small>${esc(s.title)} · ${money(s.salary)}/wk${s.pct ? ` + ${Math.round(s.pct * 100)}%` : ""}</small><div class="msub">Rapport ${rel(s.rel)} · likes ${s.want === "any" ? "anyone" : s.want === "hero" ? "good guys" : "edgy players"}</div><button class="btn mini alt" data-fire="${r}">Let go</button>` : `<b>Vacant</b><small>${fx[r]}</small>`}</div>`; }).join("")}</div>
        <div class="setupRow"><div class="lbl">AVAILABLE NOW <small>refreshes every 5 weeks</small></div><div class="candList">${M.cands.map((c) => {
          const ch = Math.round(this.offerChance(c) * 100);
          return `<div class="cand ${c.asked ? "asked" : ""}"><div><b>${esc(c.name)}</b> <small>${esc(D.STAFF[c.role].name)} · ${esc(c.title)}</small><div class="msub">${money(c.salary)}/wk${c.pct ? ` + ${Math.round(c.pct * 100)}%` : ""} · wants ${c.want === "any" ? "results" : c.want === "hero" ? "a good guy" : "a player with an edge"}${c.declined ? ` · <i>"${esc(c.declined)}"</i>` : ""}</div></div>
            ${c.asked ? `<span class="tag">${c.declined ? "Declined" : ""}</span>` : `<div class="candBtns"><button class="btn mini" data-hire="${c.id}">Offer <small>${ch}%</small></button><button class="btn mini alt" data-hire2="${c.id}">+25% pay <small>${Math.round(this.offerChance(c, 1) * 100)}%</small></button></div>`}</div>`; }).join("")}</div></div>`;
    },
    wire_team() {
      document.querySelectorAll("[data-hire]").forEach((b) => (b.onclick = () => { this.hire(b.dataset.hire, false); this.showHub("team"); }));
      document.querySelectorAll("[data-hire2]").forEach((b) => (b.onclick = () => { this.hire(b.dataset.hire2, true); this.showHub("team"); }));
      document.querySelectorAll("[data-fire]").forEach((b) => (b.onclick = () => { this.fire(b.dataset.fire); this.showHub("team"); }));
    },
    staffSalary(r) { const s = this.team()[r]; return s ? s.salary : 0; },

    // ================================================================== injuries & random events
    eff(st = this.st) {
      const a = { ...st.attrs }, inj = st.injury;
      if (inj && inj.weeks > 0) for (const k in inj.pen) a[k] = Math.max(30, a[k] + inj.pen[k] * (inj.mode === "play" ? 1.3 : 1));
      const b = this.apparelBonus(); for (const k in b) if (k in a) a[k] = Math.min(99, a[k] + b[k]);
      return a;
    },
    injuryRisk() {
      const st = this.st, l = this.life ? this.life() : { extras: [] };
      let p = 0.005 + Math.max(0, st.age - 30) * 0.0012 + (st.fatigue || 0) * 0.004 + (st.intensity === "hard" ? 0.006 : st.intensity === "light" ? -0.002 : 0);
      if (l.extras.includes("physio")) p -= 0.003; if (l.extras.includes("strength")) p -= 0.0015;
      return U.clamp(p, 0.002, 0.05);
    },
    injure(lines, force) {
      const st = this.st; if (st.injury && st.injury.weeks > 0) return;
      const [id, name, lo, hi, pen] = force || pick(D.INJURIES);
      st.injury = { id, name, weeks: lo + Math.floor(rnd() * (hi - lo + 1)), pen, mode: null };
      st.stats.injuries = (st.stats.injuries || 0) + 1;
      lines && lines.push(`🩹 Injury: ${name} (${st.injury.weeks} weeks)`);
      this.news(`${st.name} injured`, `${name}. Expected out ${st.injury.weeks} weeks — or will ${st.name.split(" ")[0]} play through it?`, "press");
      st.pendingInjury = true;
    },
    injuryDecision(then) {
      const st = this.st, inj = st.injury; st.pendingInjury = false;
      const pen = Object.entries(inj.pen).map(([k, v]) => `${ATTR_N[k]} ${v}`).join(", ");
      this.dialog({ kind: "MEDICAL", title: inj.name, lines: [{ who: "Tour physio", text: `It's a ${inj.name.toLowerCase()}. Rest is ${inj.weeks} week${inj.weeks > 1 ? "s" : ""}. Playing on it will hurt your numbers (${pen}) and could make it worse.` }],
        choices: [
          { label: "Rest and rehab", sub: "Withdraw from events until healed", act: () => { inj.mode = "rest"; then && then(); } },
          { label: "See a specialist ($20,000)", sub: "Heals twice as fast, still rest", act: () => { st.money -= 20000; inj.mode = "rest"; inj.weeks = Math.max(1, Math.ceil(inj.weeks / 2)); then && then(); } },
          { label: "Play through it", sub: "Bigger penalties, may get worse · villain-approved", act: () => { inj.mode = "play"; this.addPersona(-2); this.addFollowers(0.01); then && then(); } },
        ] });
    },
    injuryWeek(played, lines) {
      const st = this.st, inj = st.injury;
      if (inj && inj.weeks > 0) {
        inj.weeks -= inj.mode === "rest" && !played ? 1 : played && inj.mode === "play" ? (rnd() < 0.25 ? -1 : 0.5) : 0.5;
        inj.weeks = Math.round(inj.weeks * 2) / 2;
        if (inj.weeks <= 0) { lines.push(`✅ Healed: ${inj.name}`); this.news(`${st.name} is back to full health`, `${inj.name} cleared.`, "press"); st.injury = null; }
        else if (inj.weeks > 0 && inj.mode === "play" && played && rnd() < 0.2) lines.push(`⚠ The ${inj.name.toLowerCase()} flared up (${inj.weeks} weeks)`);
      } else if (st.tour !== "college" || rnd() < 0.5) {
        if (rnd() < this.injuryRisk() * (played ? 1.4 : 1)) this.injure(lines);
      }
      st.fatigue = Math.max(0, (st.fatigue || 0) - (played ? 0 : 1.5));
    },
    /** A random off-course decision (about one week in five), shown next time the hub opens. */
    randomDecision() {
      const st = this.st; if (st.pendingDecision || rnd() > 0.2) return;
      const d = pick(D.DECISIONS.filter((x) => x.id !== st.lastDecision));
      st.pendingDecision = d.id; st.lastDecision = d.id;
    },
    showDecision(then) {
      const st = this.st, d = D.DECISIONS.find((x) => x.id === st.pendingDecision); st.pendingDecision = null;
      if (!d) return then && then();
      this.dialog({ kind: "DECISION", title: d.from, lines: [{ who: d.from, text: d.msg }], choices: d.choices.map(([label, fx]) => ({ label, sub: this.fxText(fx), act: () => { this.applyFx(fx); then && then(); } })) });
    },
    fxText(fx) {
      const o = [];
      if (fx.money) o.push(`${fx.money > 0 ? "+" : ""}${money(fx.money)}`); if (fx.persona) o.push(fx.persona > 0 ? "Fan favourite +" : "Villain +");
      if (fx.followers) o.push("Followers +"); if (fx.rest) o.push(`Rest ${fx.rest > 0 ? "+" : ""}${fx.rest}`); if (fx.xp) o.push(fx.xp > 0 ? "Practice +" : "Practice −");
      if (fx.injury) o.push("Injury risk"); if (fx.rel) o.push(`Caddie ${fx.rel > 0 ? "happier" : "unhappy"}`); if (fx.attr) o.push(Object.keys(fx.attr).map((k) => ATTR_N[k] + " +").join(" ")); if (fx.gamble) o.push("Gamble"); if (fx.clutch) o.push("Fired up (clutch this week)");
      return o.join(" · ");
    },
    applyFx(fx) {
      const st = this.st;
      if (fx.money) st.money += fx.money; if (fx.persona) this.addPersona(fx.persona); if (fx.followers) this.addFollowers(fx.followers);
      if (fx.rest) st.restBonus = { wk: absWeek(st), v: fx.rest }; if (fx.xp) this.grow(fx.xp);
      if (fx.injury && rnd() < fx.injury) this.injure([]);
      if (fx.rel) { const c = this.team().caddie; if (c) c.rel = U.clamp(c.rel + fx.rel, 0, 100); }
      if (fx.attr) for (const k in fx.attr) st.attrs[k] = Math.min(st.potential + this.potBonus(), +(st.attrs[k] + fx.attr[k]).toFixed(2));
      if (fx.clutch) st.clutchWk = absWeek(st);
      if (fx.gamble === "proto") { const good = rnd() < 0.5; st.protoWk = { wk: absWeek(st), good }; Golf.UI.toast(good ? "The prototype feels incredible on the range…" : "Hmm. The prototype launches a bit funny.", 2600); }
      if (fx.news) this.news(`${st.name} ${fx.news}`, "", "press");
    },

    // ================================================================== Monday qualifiers
    mondayOptions() {
      const st = this.st; if (!["mini", "kft"].includes(st.tour) || st.week >= D.WEEKS) return [];
      const out = [], pg = st.season.ev.pga[st.week], kf = st.season.ev.kft[st.week];
      if (pg && ["reg", "fall"].includes(pg.kind)) out.push({ tour: "pga", e: pg, spots: 4, field: 110, fee: 500 });
      if (st.tour === "mini" && kf && kf.kind === "reg") out.push({ tour: "kft", e: kf, spots: 8, field: 130, fee: 300 });
      return st.mq && st.mq.wk === absWeek(st) ? [] : out;
    },
    mondayQ(tour) {
      const st = this.st, o = this.mondayOptions().find((x) => x.tour === tour); if (!o) return;
      st.money -= o.fee;
      const C2 = COURSES.find((c) => c.id === o.e.course) || COURSES[0], pars = C2.holes.map((h) => h.par), par = pars.reduce((a, b) => a + b, 0);
      const ev = { ...o.e, tour: o.tour, kind: "reg", weather: "clear" };
      const me = st.world.me, m = this.mRound(me, ev) + 0.6 + (this.pressure ? 0.2 : 0);   // Monday nerves
      const mine = this.simHoles(m, pars, 0.7).reduce((a, b) => a + b, 0) - par;
      const others = Array.from({ length: o.field }, () => Math.round(this.mRound({ ovr: (o.tour === "pga" ? 76 : 70) + rnd() * 6, form: 0 }, ev) + (rnd() - 0.5) * 6)).sort((a, b) => a - b);
      const line = others[o.spots - 1], ok = mine < line || (mine === line && rnd() < 0.4);
      st.mq = { wk: absWeek(st), ok, tour: o.tour };
      if (ok) { this.addFollowers(0.02); this.news(`${st.name} Monday-qualifies for the ${o.e.name}`, `Shot ${mine <= 0 ? (mine === 0 ? "E" : mine) : "+" + mine} to grab one of ${o.spots} spots.`, "press"); }
      this.save();
      Golf.UI.modal(`<div class="crKind">MONDAY QUALIFIER · ${esc(C2.name)}</div><h2>${ok ? "You're in!" : "Just missed"}</h2>
        <p>You shot <b>${mine === 0 ? "E" : mine > 0 ? "+" + mine : mine}</b>. The ${o.spots} spots went at ${line === 0 ? "E" : line > 0 ? "+" + line : line} or better (${o.field} players).</p>
        <p>${ok ? `You'll tee it up in the <b>${esc(o.e.name)}</b> this week.` : "Back to your own tour this week."}</p><div class="btns"><button class="btn" id="crOk">Continue</button></div>`, true);
      $("crOk").onclick = () => this.showHub("home");
    },

    // ================================================================== energy, gym
    energy() { const st = this.st, w = absWeek(st); if (!st.en || st.en.wk !== w) st.en = { wk: w, left: 3 + (this.restPts && this.restPts() >= 5 ? 1 : 0) }; return st.en; },
    spend(n = 1) { const E = this.energy(); if (E.left < n) { Golf.UI.toast("Out of energy this week — rest or play to recharge", 2200); return false; } E.left -= n; return true; },
    /** Gym: timing reps on a moving needle. Hit the zone; misses and grinding while tired raise injury risk. */
    gym(id) {
      if (!this.spend()) return;
      const st = this.st, W = D.GYM.find((g) => g[0] === id) || D.GYM[0];
      Golf.UI.modal(`<div class="crKind">GYM · ${esc(W[1])}</div><h2>${esc(W[3])}</h2>
        <div class="gymWrap"><canvas id="gymC" width="620" height="200"></canvas><div class="msub" id="gymMsg">Space / click when the needle is in the green. 8 reps — the zone shrinks as you tire.</div></div>
        <div class="btns"><button class="btn alt" id="gymQuit">Stop</button></div>`, true);
      const cv = $("gymC"), g = cv.getContext("2d"), S = { rep: 0, n: 8, t: 0, hits: 0, score: 0, flash: 0, txt: "" };
      const zone = () => { const w = Math.max(0.05, 0.16 - S.rep * 0.012 - (st.fatigue || 0) * 0.01); return [0.5 - w / 2 + Math.sin(S.rep * 1.7) * 0.25, w]; };
      let raf, last = performance.now();
      const pos = () => (id === "mobility" ? 0.5 + Math.sin(S.t * 2.1) * 0.38 + Math.sin(S.t * 5.3) * 0.08 : 1 - Math.abs(1 - ((S.t * (1.1 + S.rep * 0.08)) % 2)));
      const press = () => {
        if (S.rep >= S.n) return;
        const [z0, w] = zone(), p = pos(), d = Math.abs(p - (z0 + w / 2));
        const hit = d < w / 2, pts = hit ? Math.round(100 - (d / (w / 2)) * 40) : Math.max(0, Math.round(30 - d * 100));
        S.score += pts; S.hits += hit ? 1 : 0; S.rep++; S.flash = 0.6; S.txt = hit ? (d < w / 6 ? "PERFECT REP" : "GOOD REP") : "SLOPPY";
        if (S.rep >= S.n) setTimeout(done, 700);
      };
      const draw = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000); last = now; S.t += dt;
        g.fillStyle = "#14181d"; g.fillRect(0, 0, 620, 200);
        g.fillStyle = "#2a2f36"; g.fillRect(40, 90, 540, 26);
        const [z0, w] = zone(); g.fillStyle = "#2e9b57"; g.fillRect(40 + z0 * 540, 90, w * 540, 26);
        g.fillStyle = "#ffd54a"; g.fillRect(40 + pos() * 540 - 3, 80, 6, 46);
        g.fillStyle = "#fff"; g.font = "bold 14px system-ui"; g.fillText(`Rep ${Math.min(S.rep + 1, S.n)}/${S.n} · score ${S.score}`, 40, 40);
        for (let k = 0; k < S.n; k++) { g.fillStyle = k < S.rep ? "#ffd54a" : "#3a4048"; g.fillRect(40 + k * 22, 150, 16, 16); }
        if (S.flash > 0) { S.flash -= dt; g.font = "900 26px system-ui"; g.textAlign = "center"; g.fillStyle = S.txt === "SLOPPY" ? "#ff7a6a" : "#9fe2b0"; g.fillText(S.txt, 310, 64); g.textAlign = "left"; }
        raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
      const key = (ev) => { if (ev.code === "Space") { ev.preventDefault(); press(); } };
      cv.onclick = press; window.addEventListener("keydown", key);
      const stop = () => { cancelAnimationFrame(raf); window.removeEventListener("keydown", key); };
      $("gymQuit").onclick = () => { stop(); this.showHub("train"); };
      const done = () => {
        stop();
        const frac = S.score / (S.n * 100), out = [];
        for (const k in W[2]) { const gain = +(W[2][k] * (0.15 + 0.55 * frac) * this.ageGrowth()).toFixed(2); st.attrs[k] = Math.min((k === "comp" ? 99 : st.potential + this.potBonus()), +(st.attrs[k] + gain).toFixed(2)); out.push(`${ATTR_N[k]} +${gain}`); }
        st.fatigue = (st.fatigue || 0) + 1; st.stats.gym = (st.stats.gym || 0) + 1;
        if (S.hits < 4 && rnd() < 0.08 + (st.fatigue || 0) * 0.03) this.injure([], D.INJURIES.find((x) => x[0] === (id === "deadlift" ? "back" : "shoulder")));
        st.world.me.ovr = Math.round(this.ovr()); this.save();
        Golf.UI.modal(`<h2>Workout done</h2><p>${S.hits}/${S.n} clean reps · ${out.join(" · ")}</p><p class="msub">Fatigue ${st.fatigue} — too much in one week raises injury risk.</p><div class="btns"><button class="btn" id="crOk">Back to training</button></div>`, true);
        $("crOk").onclick = () => (st.pendingInjury ? this.injuryDecision(() => this.showHub("train")) : this.showHub("train"));
      };
    },
    /** Arcade games list (skills games + contests). Shared by the career training center and the free arcade. */
    arcadeGrid(withBoosts) {
      const st = this.st, A = Golf.Career.ARCADE, best = (st && st.arcadeBest) || {};
      let fb = {}; try { fb = JSON.parse(localStorage.getItem("backyard.arcadeBests") || "{}"); } catch (x) { /* */ }
      return `<div class="drillGrid">${A.map(([v, n, sk]) => { const b = withBoosts && st && st.boosts && sk.map((k) => st.boosts[k]).find(Boolean); const bs = (withBoosts ? best[v] : fb[v]) || 0;
        return `<button class="drill ${b ? "boosted" : ""}" data-drill="${v}"><b>${n}</b><small>${sk.map((k) => ATTR_N[k]).join(" · ")}${bs ? ` · best ${bs}` : ""}</small>${b ? `<em>+${Math.round(b.pct * 100)}% · ${b.left}w</em>` : ""}</button>`; }).join("")}</div>`;
    },
    arcadeHub(mode) {
      const career = mode === "drill" && this.st, E = career ? this.energy() : null;
      Golf.UI.modal(`<div class="crKind">${career ? "TRAINING" : "ARCADE"}</div><h2>Skills Arcade</h2>
        ${career ? `<div class="msub">Energy ${"⚡".repeat(E.left)}${"·".repeat(Math.max(0, 4 - E.left))} · Bronze/Silver/Gold = +10/20/35% growth</div>` : ""}
        ${this.arcadeGrid(career)}<div class="btns"><button class="btn alt" id="arcBack">Back</button></div>`, true);
      document.querySelectorAll("[data-drill]").forEach((b) => (b.onclick = () => { if (!career) this.arcade("free", null, b.dataset.drill); else if (this.spend()) this.arcade("drill", null, b.dataset.drill); }));
      $("arcBack").onclick = () => (career ? this.showHub("train") : Golf.UI.showHome());
    },
    trainingCenterUI() {
      const st = this.st, E = this.energy();
      return `<div class="setupRow"><div class="lbl">SKILLS ARCADE · energy ${"⚡".repeat(E.left)}${"·".repeat(Math.max(0, 4 - E.left))} <small>medals boost growth</small></div>
        ${this.arcadeGrid(true)}
        <div class="lbl" style="margin-top:10px">GYM <small>the only real way to add power</small></div>
        <div class="drillGrid">${D.GYM.map(([id, n, fx]) => `<button class="drill gym" data-gym="${id}"><b>${n}</b><small>${Object.keys(fx).map((k) => ATTR_N[k]).join(" · ")}</small></button>`).join("")}</div>
        ${st.injury && st.injury.weeks > 0 ? `<div class="warnTxt">🩹 ${esc(st.injury.name)} — ${st.injury.weeks} week(s) left (${st.injury.mode === "play" ? "playing through it" : "resting"}) <button class="btn mini alt" data-injm="${st.injury.mode === "play" ? "rest" : "play"}">${st.injury.mode === "play" ? "Shut it down and rest" : "Play through it"}</button></div>` : ""}</div>`;
    },
    wire_trainCenter() {
      document.querySelectorAll("[data-drill]").forEach((b) => (b.onclick = () => { if (this.spend()) this.arcade("drill", null, b.dataset.drill); }));
      document.querySelectorAll("[data-gym]").forEach((b) => (b.onclick = () => this.gym(b.dataset.gym)));
      document.querySelectorAll("[data-injm]").forEach((b) => (b.onclick = () => { this.st.injury.mode = b.dataset.injm; this.save(); this.showHub("train"); }));
    },

    // ================================================================== apparel & accessories
    wardrobe() { const st = this.st; st.ward = st.ward || { own: [], wear: {} }; return st.ward; },
    apparelBonus() {
      const W = this.st && this.st.ward; const b = {}; if (!W) return b;
      for (const slot in W.wear) { const it = (D.APPAREL[slot] || []).find((x) => x[0] === W.wear[slot]); if (it) for (const k in it[3]) if (k !== "pot") b[k] = (b[k] || 0) + it[3][k]; }
      return b;
    },
    potBonus() {
      const W = this.st && this.st.ward; let p = 0; if (!W) return 0;
      for (const slot in W.wear) { const it = (D.APPAREL[slot] || []).find((x) => x[0] === W.wear[slot]); if (it && it[3].pot) p += it[3].pot; }
      return +p.toFixed(1);
    },
    apparelUI() {
      const W = this.wardrobe(), st = this.st;
      const fx = (f) => Object.entries(f).map(([k, v]) => (k === "pot" ? `Potential +${v}` : `${ATTR_N[k]} +${v}`)).join(" · ");
      return `<div class="setupRow"><div class="lbl">APPAREL & ACCESSORIES <small>active while worn</small></div>
        ${Object.entries(D.APPAREL_SLOTS).map(([slot, nm]) => `<div class="appRow"><div class="appSlot">${nm}</div><div class="opts">${D.APPAREL[slot].map(([id, n, price, f, blurb, brand]) => {
          const own = W.own.includes(id), on = W.wear[slot] === id;
          return `<button class="opt mini ${on ? "on" : ""}" data-app="${slot}:${id}" title="${esc(blurb)}">${esc(n)} <small>${own ? (on ? "Wearing" : "Owned") : money(price)} · ${fx(f)}</small></button>`; }).join("")}</div></div>`).join("")}</div>`;
    },
    wire_apparel() {
      const W = this.wardrobe(), st = this.st;
      document.querySelectorAll("[data-app]").forEach((b) => (b.onclick = () => {
        const [slot, id] = b.dataset.app.split(":"), it = D.APPAREL[slot].find((x) => x[0] === id);
        if (!W.own.includes(id)) { if (st.money < it[2]) { Golf.UI.toast("Not enough money", 1500); return; } st.money -= it[2]; W.own.push(id); }
        W.wear[slot] = W.wear[slot] === id ? null : id;
        st.world.me.ovr = Math.round(this.ovr()); this.save(); this.showHub("gear");
      }));
    },

    // ================================================================== bag loadouts (global, used in career and quick play)
    loadouts() {
      const P = Golf.Game.prefs;
      if (!P.loadouts) {
        const base = (Golf.Clubs.bagIds || Golf.Clubs.DEFAULT_BAG).slice();
        const swap = (bag, out, inn) => { const b = bag.filter((x) => !out.includes(x)); for (const c of inn) if (!b.includes(c) && b.length < 14) b.push(c); return b; };
        P.loadouts = [{ name: "Standard", bag: base }, { name: "Windy (low flight)", bag: swap(base, ["LW", "5W"], ["2i", "3i"]) },
          { name: "Wet & soft", bag: swap(base, ["2i", "3i"], ["5W", "4H"]) }, { name: "Links", bag: swap(base, ["XW", "5W"], ["2i", "LW"]) }];
        Golf.Game.savePrefs && Golf.Game.savePrefs();
      }
      return P.loadouts;
    },
  });

  // ================================================================== course preview (career pages)
  const _prev = {};
  C.coursePreview = function (cv, courseId, holeIdx) {
    if (!cv) return;
    const key = courseId + ":" + holeIdx, g = cv.getContext("2d"), W = cv.width, Hh = cv.height;
    if (_prev[key]) { g.putImageData(_prev[key], 0, 0); return; }
    const course = COURSES.find((x) => x.id === courseId); if (!course) return;
    let H; try { H = Golf.Course.buildHole(course, course.holes[holeIdx], holeIdx, {}); } catch (e) { return; }
    const th = course.theme, col = { fairway: th.fairway, rough: th.rough, firstCut: th.firstCut || th.fairway, green: th.green, fringe: th.fringe || th.green, bunker: th.bunker, water: "#2f7fb5", deep: th.deep || th.rough, oob: th.deep || "#355a2c", tee: th.tee || th.fairway, path: "#c8c0a8" };
    // fit tee -> green, tee at the bottom
    const a = Math.atan2(H.pin.x - H.tee.x, -(H.pin.y - H.tee.y)), ca = Math.cos(-a), sa = Math.sin(-a);
    const len = Math.hypot(H.pin.x - H.tee.x, H.pin.y - H.tee.y) + 60, s = Math.min(Hh / len, W / 140);
    const img = g.createImageData(W, Hh), rgb = {};
    const toRGB = (h) => rgb[h] || (rgb[h] = [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    const mx = (H.tee.x + H.pin.x) / 2, my = (H.tee.y + H.pin.y) / 2;
    for (let py = 0; py < Hh; py += 2) for (let px = 0; px < W; px += 2) {
      const u = (px - W / 2) / s, v = (py - Hh / 2) / s, x = mx + u * ca - v * sa, y = my + u * sa + v * ca;
      const sf = H.waterAt && H.waterAt(x, y) ? "water" : H.surfaceAt(x, y), c0 = toRGB((col[sf] || th.rough).length === 7 ? col[sf] || th.rough : "#3f7a35");
      const hx = H.heightAt(x + 1, y) - H.heightAt(x - 1, y), hy = H.heightAt(x, y + 1) - H.heightAt(x, y - 1), shade = U.clamp(1 + (-hx * 0.6 - hy * 0.4) * 0.8, 0.7, 1.3) * (sf === "fairway" && Math.floor((u + v) / 6) % 2 ? 1.06 : 1);
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const i = ((py + dy) * W + px + dx) * 4; img.data[i] = Math.min(255, c0[0] * shade); img.data[i + 1] = Math.min(255, c0[1] * shade); img.data[i + 2] = Math.min(255, c0[2] * shade); img.data[i + 3] = 255; }
    }
    g.putImageData(img, 0, 0);
    const P = (p) => { const u = (p.x - mx) * ca + (p.y - my) * sa, v = -(p.x - mx) * sa + (p.y - my) * ca; return [W / 2 + u * s, Hh / 2 + v * s]; };
    g.fillStyle = "rgba(14,44,20,.75)"; for (const t of H.trees || []) { const [x, y] = P(t); if (x > -5 && x < W + 5 && y > -5 && y < Hh + 5) { g.beginPath(); g.arc(x, y, Math.max(1.5, t.r * s), 0, 7); g.fill(); } }
    const [px, py] = P(H.pin); g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px, py); g.lineTo(px, py - 14); g.stroke(); g.fillStyle = "#e53935"; g.fillRect(px, py - 14, 8, 5);
    const [tx, ty] = P(H.tee); g.fillStyle = "#fff"; g.beginPath(); g.arc(tx, ty, 3, 0, 7); g.fill();
    const grad = g.createLinearGradient(0, 0, W, 0); grad.addColorStop(0, "rgba(6,14,30,.85)"); grad.addColorStop(0.45, "rgba(6,14,30,0)"); g.fillStyle = grad; g.fillRect(0, 0, W, Hh);
    _prev[key] = g.getImageData(0, 0, W, Hh);
  };
  const origTabHome = C.tab_home, origWireHome = C.wire_home;
  C.tab_home = function (e) {
    const st = this.st, html = origTabHome.call(this, e);
    if (this.ev || !e) return html;
    const strip = `<div class="wkStrip">${st.season.ev[st.tour].map((x, i) => `<i class="${i < st.week ? "past" : i === st.week ? "now" : ""} ${x.kind}" title="Week ${i + 1}: ${esc(x.name)}"></i>`).join("")}</div>`;
    const C2 = e.course && COURSES.find((x) => x.id === e.course);
    const pv = C2 ? `<div class="evPrev"><canvas id="crPrev" width="560" height="230"></canvas><div class="evPrevTxt"><div class="crKind">${esc(C2.name)}</div><h3>${esc(e.name)}</h3><div class="evTiles"><div><b>${e.kind === "major" ? 750 : e.kind === "sig" ? 700 : e.kind === "playoff" ? 2000 : e.kind === "flagship" ? 750 : 500}</b><small>POINTS</small></div><div><b>${this.fieldForSafe ? (this.fieldFor(e).length || this.fieldFor(e).size || "—") : "—"}</b><small>FIELD</small></div><div><b>${e.purse ? "$" + (e.purse / 1e6).toFixed(1) + "M" : "—"}</b><small>PURSE</small></div></div></div></div>` : "";
    const mq = this.mondayOptions().map((o) => `<button class="hbtn mq" data-mq="${o.tour}"><b>Monday qualifier · ${esc(o.e.name)}</b><small>${o.field} players for ${o.spots} spots · $${o.fee} entry · ${o.tour === "pga" ? "PGA TOUR" : "Korn Ferry Tour"} start if you get in</small></button>`).join("");
    const inj = st.injury && st.injury.weeks > 0 ? `<div class="warnTxt">🩹 ${esc(st.injury.name)} · ${st.injury.weeks} week(s) · ${st.injury.mode === "rest" ? "resting — you'll withdraw from events" : "playing through it"}</div>` : "";
    const mqRes = st.mq && st.mq.wk === absWeek(st) ? `<div class="msub">${st.mq.ok ? "✅ Monday-qualified for this week's event" : "Missed this Monday's qualifier"}</div>` : "";
    return strip + pv + inj + mqRes + (mq ? `<div class="homeBtns">${mq}</div>` : "") + html;
  };
  C.wire_home = function (e) {
    origWireHome && origWireHome.call(this, e);
    const st = this.st;
    if (e && e.course) try { this.coursePreview($("crPrev"), e.course, (COURSES.find((x) => x.id === e.course) || { holes: [] }).holes.findIndex((h, i, arr) => h.par === 3 && i > arr.length / 2) >= 0 ? (COURSES.find((x) => x.id === e.course)).holes.findIndex((h, i, arr) => h.par === 3 && i > arr.length / 2) : 17); } catch (x) { console.warn("preview", x); }
    document.querySelectorAll("[data-mq]").forEach((b) => (b.onclick = () => this.mondayQ(b.dataset.mq)));
    const play = $("crPlay");
    if (play && st.injury && st.injury.weeks > 0 && st.injury.mode === "rest") { play.classList.add("dim"); play.onclick = () => Golf.UI.toast("Resting injury", 2600); }
  };

  // ================================================================== bag chooser (shown before rounds)
  Golf.UI.chooseLoadout = function (info, cb) {
    const L = C.loadouts(), cur = (Golf.Clubs.bagIds || []).join(",");
    const name = (id) => (Golf.Clubs.catalog().find((x) => x.id === id) || { name: id }).name.replace(" Wood", "W").replace(" Hybrid", "H").replace(" Iron", "i");
    this.modal(`<div class="crKind">PICK YOUR BAG</div><h2>${esc(info || "Today's conditions")}</h2>
      <div class="loadGrid">${L.map((l, i) => `<button class="loadCard ${l.bag.join(",") === cur ? "on" : ""}" data-ld="${i}"><b>${esc(l.name)}</b><small>${l.bag.filter((x) => x !== "P").map(name).join(" · ")}</small></button>`).join("")}</div>
      <div class="msub">Edit loadouts in Settings → Customize → Bag (save the current bag into a slot).</div>
      <div class="btns"><button class="btn" id="ldGo">Tee off</button></div>`, true);
    document.querySelectorAll("[data-ld]").forEach((b) => (b.onclick = () => { Golf.Clubs.setBag(L[+b.dataset.ld].bag); Golf.Game.prefs.bag = L[+b.dataset.ld].bag.slice(); Golf.Game.savePrefs && Golf.Game.savePrefs(); document.querySelectorAll("[data-ld]").forEach((x) => x.classList.toggle("on", x === b)); }));
    $("ldGo").onclick = () => cb();
  };

  // ================================================================== hooks into the existing career flow
  const orig = {
    afterWeek: C.afterWeek, showHub: C.showHub, showWeekSummary: C.showWeekSummary, curEvent: C.curEvent, ovr: C.ovr,
    livCheck: C.livCheck, playRound: C.playRound,
  };
  C.ovr = function (st = this.st) { const a = this.eff ? this.eff(st) : st.attrs; return a.drive * 0.2 + a.acc * 0.15 + a.app * 0.3 + a.sg * 0.15 + a.putt * 0.2; };
  C.curEvent = function () {
    const st = this.st, e = orig.curEvent.call(this);
    if (e && st.mq && st.mq.ok && st.mq.wk === absWeek(st)) { const T = st.mq.tour, base = st.season.ev[T][st.week]; if (base) return { ...base, tour: T, week: st.week, invite: true, mondayQ: true }; }
    return e;
  };
  C.afterWeek = function (res, mine) {
    const st = this.st;
    try {
      const lines = [];
      this.staffWeek(mine, lines);
      this.injuryWeek(!!mine, lines);
      // followers: organic + social manager + results
      const soc = st.staff.social || 0;
      this.addFollowers(0.003 + soc * 0.008 + (mine ? (mine.pos === 1 ? 0.2 : mine.pos !== "MC" && mine.pos <= 10 ? 0.03 : 0) : 0));
      this.randomDecision();
      st._lifeLines = lines;
    } catch (e) { console.warn("life week", e); }
    return orig.afterWeek.call(this, res, mine);
  };
  C.showWeekSummary = function (res, mine, lines) {
    const st = this.st;
    if (st._lifeLines && st._lifeLines.length) { lines.push(...st._lifeLines); st._lifeLines = null; }
    const go = () => orig.showWeekSummary.call(this, res, mine, lines);
    if (mine && res && st.tour !== "college") {
      const kind = mine.pos === 1 ? (res.kind === "major" ? "major" : "win") : mine.pos === "MC" ? (rnd() < 0.45 ? "mc" : null) : mine.pos <= 10 ? (rnd() < 0.6 ? "top10" : null) : null;
      if (kind) return this.press(kind, go);
    }
    go();
  };
  C.showHub = function (tab) {
    const st = this.st;
    if (st && !this.ev) {
      if (st.pendingInjury && st.injury) return this.injuryDecision(() => this.showHub(tab));
      if (st.pendingDecision) return this.showDecision(() => this.showHub(tab));
      if (st.livOffer && !st.livOffer.shown && !st.livOffer.declined && st.tour === "pga") { st.livOffer.shown = true; return this.livDialog(() => this.showHub(tab)); }
    }
    return orig.showHub.call(this, tab);
  };
  C.livDialog = function (then) {
    const st = this.st, o = st.livOffer;
    this.dialog({ kind: "LIV GOLF", title: o.team, lines: [{ who: "LIV Golf", text: `We'd like ${st.name} to captain the next chapter of ${o.team}. ${money(o.bonus)} signing bonus, three years, 54-hole no-cut events with $25M purses.` }, { who: "Your manager", text: "It's life-changing money. But you'd lose your PGA TOUR card and the press will crucify you." }],
      choices: [{ label: "Sign it.", sub: `+${money(o.bonus)} · villain ++ · lose PGA TOUR membership`, act: () => { this.addPersona(-25); this.acceptLiv(); } },
        { label: "Tell them I'm thinking about it.", sub: "Offer stays on the table this season", act: () => then && then() },
        { label: "Turn it down publicly.", sub: "Fan favourite ++", act: () => { this.addPersona(14); this.addFollowers(0.05); this.declineLiv(); } }] });
  };
  // more frequent LIV interest when you're good (and a press question about it)
  C.livCheck = function (mine) {
    const st = this.st, had = !!st.livOffer;
    orig.livCheck.call(this, mine);
    if (!had && !st.livOffer && st.tour === "pga" && this.owgrRank() <= 40 && rnd() < 0.05) orig.livCheck.call(this, mine);
  };
  // the bag for the day before each tournament round
  C.playRound = function (mode) {
    const ev = this.ev;
    if (!ev || ev.bagRound === ev.round) return orig.playRound.call(this, mode);
    const wx = { clear: "Clear", overcast: "Overcast", rain: "Rain", holy: "Downpour" }[ev.weather] || ev.weather;
    Golf.UI.chooseLoadout(`Round ${ev.round} forecast: ${wx}${ev.wxChange ? ` turning to ${ev.wxChange.to}` : ""}${ev.windTrend > 0.2 ? " · wind building" : ""}`, () => { ev.bagRound = ev.round; this.save(); orig.playRound.call(this, mode); });
  };
})();
