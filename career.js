/**
 * CAREER MODE (single player)
 *
 * A pro's life from the Mini Tour to the majors: 3 save slots (cloud when signed in, local
 * otherwise), 14-event seasons (8 regular, 4 majors, 2 playoffs), 4-round tournaments with a
 * cut and a live leaderboard, a world ranking and season points list, pressure, money,
 * equipment, staff, sponsors, news, stats, trophies, awards, Hall of Fame, and the Ryder /
 * Presidents Cups in match play.
 *
 * The hand-played holes run through the normal game (G.career is set); every other score is
 * simulated from ratings. Ratings of real pros are estimates (see career-data.js).
 */
(function () {
  const D = Golf.CareerData, U = Golf.util;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const rnd = Math.random, pick = (a) => a[Math.floor(rnd() * a.length)];
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const money = (n) => (n < 0 ? "-" : "") + "$" + Math.abs(Math.round(n)).toLocaleString("en-US");
  const tp = (n) => (n === 0 ? "E" : n > 0 ? "+" + n : String(n));
  const ord = (n) => n + (["th", "st", "nd", "rd"][(n % 100 - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th");
  const START_YEAR = 2027;
  const POOL = () => COURSES.filter((c) => c.holes.length >= 18 && !c.fantasy).map((c) => c.id);   // fantasy courses are Quick Play only
  const ci = (id) => COURSES.findIndex((c) => c.id === id);
  const TEAMS = { US: "United States", EU: "Europe", INT: "International" };
  const NATIONS = [["USA", "US"], ["England", "EU"], ["Scotland", "EU"], ["Ireland", "EU"], ["Northern Ireland", "EU"], ["Spain", "EU"], ["Sweden", "EU"], ["Norway", "EU"], ["Denmark", "EU"],
    ["Germany", "EU"], ["France", "EU"], ["Italy", "EU"], ["Belgium", "EU"], ["Austria", "EU"], ["Canada", "INT"], ["Australia", "INT"], ["South Africa", "INT"], ["Japan", "INT"],
    ["South Korea", "INT"], ["Chile", "INT"], ["Colombia", "INT"], ["Mexico", "INT"], ["Argentina", "INT"], ["New Zealand", "INT"], ["India", "INT"], ["China", "INT"]];

  const Career = {
    // Skills Arcade: [variant, name, skills it trains]
    ARCADE: [["pin", "Closest to the pin", ["app"]], ["chip", "Chipping contest", ["sg"]], ["bunker", "Bunker blast", ["sg"]], ["flop", "Flop shot", ["sg", "comp"]],
      ["ladder", "Wedge ladder", ["sg"]], ["putt", "Putting gauntlet", ["putt"]], ["longdrive", "Long drive", ["drive"]], ["fairway", "Fairway finder", ["drive", "acc"]], ["flight", "Knockdowns in the wind", ["app", "comp"]]],
    get ARCADE_NAMES() { return Object.fromEntries(this.ARCADE.map((a) => [a[0], a[1]])); },
    get ARCADE_SKILL() { return Object.fromEntries(this.ARCADE.map((a) => [a[0], a[2]])); },
    st: null, slot: null, ev: null,

    // ================================================================== saves
    key: (n) => `backyard.career.${n}`,
    async readSlot(n) {
      let local = null, cloud = null;
      try { local = JSON.parse(localStorage.getItem(this.key(n)) || "null"); } catch (e) { local = null; }
      const N = Golf.Net;
      if (N && N.online) { try { const c = await N.get(`users/${N.user.uid}/career/s${n}`); if (c && c.json) cloud = JSON.parse(c.json); } catch (e) { console.warn("career cloud read", e); } }
      if (cloud && (!local || (cloud.saved || 0) > (local.saved || 0))) return cloud;
      return local;
    },
    save() {
      if (!this.st) return;
      this.st.saved = Date.now();
      const json = JSON.stringify(this.st);
      try { localStorage.setItem(this.key(this.slot), json); } catch (e) { console.warn("career local save", e); }
      const N = Golf.Net;
      if (N && N.online) Promise.resolve(N.set(`users/${N.user.uid}/career/s${this.slot}`, { json, saved: this.st.saved })).catch((e) => console.warn("career cloud save", e));
    },
    async deleteSlot(n) {
      try { localStorage.removeItem(this.key(n)); } catch (e) { /* */ }
      const N = Golf.Net; if (N && N.online) try { await N.remove(`users/${N.user.uid}/career/s${n}`); } catch (e) { /* */ }
    },

    // ================================================================== new career / world
    create({ name, nation, path, diff, slot, style, school, age }) {
      const P = D.PATHS[path], team = (NATIONS.find((x) => x[0] === nation) || ["USA", "US"])[1];
      const sch = path === "college" ? (D.COLLEGES.find((x) => x[0] === school) || D.COLLEGES[0]) : null;
      const b = P.base, j = () => Math.round(gauss() * 2);
      const st = {
        v: 1, name, nation, team, path, diff, style: style || "scott", year: START_YEAR, week: 0, age: age || P.age, seasonNo: 1,
        tour: P.tour, pgaSeasons: 0,
        attrs: { drive: b + j(), acc: b + j(), app: b + j(), sg: b + j(), putt: b + j(), comp: b - 4 + (P.composure || 0) + j() },
        potential: path === "phenom" ? 97 : path === "college" ? 93 : 89, growth: P.growth, focus: "app", xpBank: 0,
        money: P.money, equip: { driver: 0, irons: 0, wedges: 0, putter: 0, ball: "distance", owned: { ball: ["distance"], driver: 0, irons: 0, wedges: 0, putter: 0 } },
        college: sch ? { school: sch[0], tier: sch[1], graduated: false } : null, nil: [], exempt: null,
        staff: { coach: 0, caddie: 0, manager: 0 }, sponsors: [], offers: [], news: [], knowledge: {},
        stats: { events: 0, rounds: 0, strokes: 0, parSum: 0, wins: 0, top10: 0, cuts: 0, cutsPlayed: 0, earnings: 0, majors: 0, best: null, holeIn1: 0, cups: 0, cupPts: 0 },
        trophies: [], awards: [], rivals: {}, hof: false, history: [],
      };
      if (sch) { const CT = D.COLLEGE_TIERS[sch[1]]; st.growth = +(st.growth * CT.growth).toFixed(2); st.nil.push({ name: `${sch[0]} NIL collective`, amount: CT.nil }); }
      st.world = this.buildWorld(st);
      st.season = this.newSeason(st);
      this.st = st; this.slot = slot;
      this.gear();
      this.makeNemesis();
      if (sch) this.news(`${name} signs with ${sch[0]}`, `Senior season at ${sch[0]}: college events, NIL deals, then the NCAA Championships and the PGA Tour University ranking.`, "press");
      else this.news(`${name} turns pro`, `${D.PATHS[path].name} ${name} (${nation}) begins life on the ${this.tourName(st.tour)}. "I've dreamed about this since I was a kid."`, "press");
      this.save();
      return st;
    },

    /** LIV Golf is a 54-man league: the real roster, topped up if anyone has jumped ship. */
    fillLiv(p, names) {
      for (const [name, team, ovr] of D.LIV_MORE) {
        const id = name.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");
        if (!p[id]) { p[id] = { id, name, team, tour: "liv", ovr, form: 0, pts: 0, wins: 0, majors: 0, real: true }; names && names.add(name); }
      }
      let n = Object.values(p).filter((x) => x.tour === "liv").length, k = 0;
      while (n < 54) { const id = `gliv${k++}`; if (!p[id]) { p[id] = { id, name: `${pick(D.FIRST)} ${pick(D.LAST)}`, team: pick(["US", "EU", "INT"]), tour: "liv", ovr: 72 + Math.round(rnd() * 5), form: 0, pts: 0, wins: 0, majors: 0 }; n++; } }
    },
    /** Old saves: move onto the full 34-week calendar (missed filler weeks count as simmed) and add new systems' state. */
    migrate() {
      const st = this.st; if (!st) return;
      if (st.season && st.season.ev && st.season.ev.pga && st.season.ev.pga.length !== D.WEEKS) {
        const old = st.season.ev.pga.length, fresh = this.newSeason(st);
        st.season.ev = fresh.ev; st.season.invites = fresh.invites;
        st.week = Math.min(D.WEEKS - 1, Math.round(st.week / old * D.WEEKS));
        st.season.wins = st.season.wins || {};
        this.news("Schedule update", `The tour has moved to the full ${D.WEEKS}-week calendar. You pick up in week ${st.week + 1}; earlier events count as played.`, "press");
      }
      this.fillLiv(st.world);
      st.migV = 3;
    },
    buildWorld(st) {
      const p = {};
      const sorted = D.PROS.slice().sort((a, b) => b.ovr - a.ovr);
      sorted.forEach((x, i) => { p[x.id] = { id: x.id, name: x.name, team: x.team, tour: x.tour === "LIV" ? "liv" : "pga", ovr: x.ovr, form: 0, pts: Math.round(420 * Math.exp(-i / 11) + 40), wins: 0, majors: 0, real: true }; });
      const names = new Set([...D.PROS.map((x) => x.name), st.name]);
      const gen = (tour, n, lo, hi, pts) => {
        for (let i = 0; i < n; i++) {
          const id = `g${tour}${i}`, team = pick(["US", "US", "US", "EU", "INT"]);
          let nm; do nm = `${pick(D.FIRST)} ${pick(D.LAST)}`; while (names.has(nm));
          names.add(nm);
          p[id] = { id, name: nm, team, tour, ovr: Math.round(lo + rnd() * (hi - lo)), form: 0, pts: Math.round(pts * (0.3 + rnd())), wins: 0, majors: 0 };
        }
      };
      gen("pga", 64, 74, 80, 30); gen("kft", 90, 68, 76, 8); gen("mini", 70, 58, 69, 1);
      this.fillLiv(p, names);
      // college teams (5 players each, rated by program tier); your school gets 4 teammates
      if (st.college) {
        const schools = [D.COLLEGES.find((x) => x[0] === st.college.school), ...shuffle(D.COLLEGES.filter((x) => x[0] !== st.college.school)).slice(0, 31)];
        let k = 0;
        for (const [school, tier] of schools) {
          const CT = D.COLLEGE_TIERS[tier], n = school === st.college.school ? 4 : 5;
          for (let i = 0; i < n; i++) {
            let nm; do nm = `${pick(D.FIRST)} ${pick(D.LAST)}`; while (names.has(nm)); names.add(nm);
            const id = `gcol${k++}`;
            p[id] = { id, name: nm, team: pick(["US", "US", "US", "EU", "INT"]), tour: "college", school, ovr: Math.round(CT.lo + rnd() * (CT.hi - CT.lo)), form: 0, pts: 0, wins: 0, majors: 0 };
          }
        }
      }
      p.me = { id: "me", name: st.name, team: st.team, tour: st.tour, ovr: 0, form: 0, pts: 0, wins: 0, majors: 0, me: true, school: st.college ? st.college.school : null };
      return p;
    },
    tourName: (id) => (D.TOURS.find((t) => t.id === id) || { name: "LIV Golf" }).name,
    tourOf: (id) => D.TOURS.find((t) => t.id === id),

    /** Schedules: the PGA Tour runs the real calendar (Sentry -> FedExCup Playoffs -> Fall); the other tours fill the same weeks. */
    newSeason(st) {
      const y = st.year, pool = POOL(), ev = {}, N = D.WEEKS;
      const has = (id) => pool.includes(id);
      const off = (i) => ({ slot: "off", kind: "off", name: "Off week", course: null, purse: 0, owgr: 0, week: i });
      const majors = {};
      for (const k of ["masters", "pgachamp", "usopen", "open"]) { const v = D.MAJORS[k].venues.filter(has); majors[k] = v[(y - START_YEAR) % v.length]; }
      ev.pga = D.CALENDAR.map(([c, name, kind, fieldN], i) => {
        if (kind === "major") return { slot: c, kind: "major", key: c, name: D.MAJORS[c].name, course: majors[c], purse: D.MAJORS[c].purse, owgr: D.MAJORS[c].owgr };
        const course = has(c) ? c : pick(pool);
        if (kind === "playoff") return { slot: "play", kind: "playoff", name, course, purse: fieldN === 30 ? 40000000 : 20000000, owgr: fieldN === 30 ? 60 : 70, fieldN, noCut: true, poStage: fieldN === 70 ? 1 : fieldN === 50 ? 2 : 3 };
        if (kind === "flagship") return { slot: "reg", kind: "flagship", name, course, purse: 25000000, owgr: 80 };
        if (kind === "sig") return { slot: "reg", kind: "sig", name, course, purse: 20000000, owgr: 60, fieldN: 72, noCut: true };
        return { slot: "reg", kind: kind === "fall" ? "fall" : "reg", name, course, purse: kind === "fall" ? 6500000 : 9000000 + Math.round(rnd() * 6) * 100000, owgr: kind === "fall" ? 30 : 40 };
      });
      // Korn Ferry: most weeks, last 3 are the Finals. Mini Tour: every other week or so.
      for (const t of ["kft", "mini"]) {
        const T = this.tourOf(t), cs = shuffle(pool);
        const weeks = t === "kft" ? [...Array(N).keys()].filter((i) => i % 6 !== 5) : [...Array(N).keys()].filter((i) => i % 3 !== 2);
        const n = weeks.length;
        ev[t] = Array.from({ length: N }, (_, i) => off(i));
        weeks.forEach((w, k) => {
          const fin = t === "kft" && k >= n - 3, c = cs[k % cs.length];
          ev[t][w] = { slot: fin ? "finals" : "reg", kind: fin ? "finals" : "reg", name: `${t === "kft" ? "" : "Mini Tour "}${(COURSES[ci(c)] || { name: c }).name.replace(/ \(.*\)/, "")} ${fin ? "Finals" : pick(["Classic", "Open", "Championship", "Invitational"])}`.trim(),
            course: c, purse: T.purse * (fin ? 1.5 : 1), owgr: T.owgr * (fin ? 1.4 : 1) };
        });
      }
      // college spring: 10 events, conference, NCAA regional, NCAA stroke play, NCAA team match play (weeks 0-20)
      const cc = shuffle(pool), CW = [0, 1, 3, 5, 6, 8, 10, 11, 13, 14, 16, 17, 19, 20];
      ev.college = Array.from({ length: N }, (_, i) => off(i));
      CW.forEach((w, i) => {
        const kind = i < 10 ? "college" : i === 10 ? "conf" : i === 11 ? "regional" : i === 12 ? "ncaa" : "ncaamp";
        const name = i < 10 ? D.COLLEGE_EVENTS[i % D.COLLEGE_EVENTS.length] : { conf: "Conference Championship", regional: "NCAA Regional", ncaa: "NCAA Championship (stroke play)", ncaamp: "NCAA Championship (team match play)" }[kind];
        ev.college[w] = { slot: kind, kind, name, course: kind === "ncaa" || kind === "ncaamp" ? "muirfield" : cc[i % cc.length], purse: 0, owgr: kind === "ncaa" ? 6 : 2 };
      });
      // High School Phenom: 2-3 PGA Tour sponsor invites a year (regular events) while off the PGA Tour
      const invites = st.path === "phenom" && st.tour !== "pga" ? shuffle(ev.pga.map((e, i) => (e.kind === "reg" ? i : -1)).filter((i) => i >= 0)).slice(0, 2 + (rnd() < 0.5 ? 1 : 0)) : [];
      const season = { ev, pts: { pga: {}, kft: {}, mini: {}, college: {}, liv: {} }, results: [], winners: [], invites };
      if (st.tour === "liv") ev.liv = this.livSchedule({ season });
      return season;
    },
    weeks() { return D.WEEKS; },

    // ================================================================== ratings
    ovr(st = this.st) { const a = st.attrs; return a.drive * 0.2 + a.acc * 0.15 + a.app * 0.3 + a.sg * 0.15 + a.putt * 0.2; },
    owgrList() { return Object.values(this.st.world).filter((p) => p.tour !== "none").sort((a, b) => b.pts - a.pts); },
    owgrRank(id = "me") { return this.owgrList().findIndex((p) => p.id === id) + 1; },
    seasonList(tour) { const pts = this.st.season.pts[tour] || {}; return Object.values(this.st.world).filter((p) => p.tour === tour).map((p) => ({ ...p, sp: pts[p.id] || 0 })).sort((a, b) => b.sp - a.sp); },
    diffCfg() { return D.DIFFICULTY[this.st.diff] || D.DIFFICULTY.pro; },
    courseDiff(e) {
      const C = COURSES[ci(e.course)] || {};
      const HARD = { stadium: 0.7, oaks: 1.2, carnoustie: 1.0, bethpage: 1.0, shinnecock: 0.9, pinehurst: 0.8, kiawah: 0.8, torrey: 0.5, cliffs: 0.5, magnolia: 0.5, straits: 0.6, quail: 0.6, riviera: 0.4, muirfield: 0.4, oldlinks: 0.3 };
      const WXP = { clear: 0, overcast: 0.25, rain: 1.4, holy: 3.6 }, wxOf = (k) => WXP[k || "clear"] || 0;
      const WX = e.wxChange ? (wxOf(e.weather) * e.wxChange.at + wxOf(e.wxChange.to) * (18 - e.wxChange.at)) / 18 : wxOf(e.weather);   // rain at Sawgrass is not a birdie-fest
      const wind = C.wind ? Math.max(0, (C.wind[0] + C.wind[1]) / 2 - 8) * 0.07 : 0;
      return (HARD[e.course] || 0) - 0.7 + WX + wind + (e.kind === "major" ? 2.3 : e.kind === "playoff" || e.kind === "flagship" ? 0.6 : e.kind === "sig" ? 0.3 : 0) + (this.tourOf(e.tour) && this.tourOf(e.tour).tier < 2 ? -0.6 : 0)
        + (C.lowScore ? -2.9 : 0);   // birdie-fests (Kapalua, Waialae, PGA West): winners around -25 to -35
    },
    /** Expected round score vs par for a player. */
    mRound(p, e) {
      const isMe = p.id === "me";
      const r = isMe ? this.ovr() : p.ovr;
      let m = this.courseDiff(e) - (r + (p.form || 0) - 80) * 0.17;
      if (!isMe) m -= this.diffCfg().field;
      else m -= (this.st.knowledge[e.course] || 0) * 0.6 + (this.restPts() - 2) * 0.08 - (e.nerves || 0) * 1.2;
      return m;
    },
    simHoles(m, pars, sd = 0.66) {
      const base = m / 18 / 0.95 + 0.078;   // calibrated so the 18-hole mean comes out at m
      return pars.map((par) => {
        const x = base + (par === 5 ? -0.3 : par === 3 ? 0.12 : 0.04) + gauss() * sd;
        let d = x < -1.55 ? -2 : x < -0.5 ? -1 : x < 0.55 ? 0 : x < 1.6 ? 1 : x < 2.6 ? 2 : 3;
        if (par === 3 && d < -1) d = rnd() < 0.02 ? -2 : -1;
        return par + d;
      });
    },

    // ================================================================== week / events
    curEvent() {
      const st = this.st; if (st.week >= D.WEEKS) return null;
      if (st.tour === "liv" && !st.season.ev.liv) st.season.ev.liv = this.livSchedule(st);
      const e = { ...st.season.ev[st.tour][st.week], tour: st.tour, week: st.week };
      // a lower-tour player in the world top 50 (or exempt, e.g. NCAA champion) gets the major invite that week
      const pg = st.season.ev.pga[st.week];
      if (pg && st.tour !== "pga" && pg.kind === "major" && (this.owgrRank() <= 50 || this.exempt(pg.key) || (st.tour === "liv" && st.stats.majors > 0))) return { ...pg, tour: "pga", week: st.week, invite: true };
      if (st.tour !== "pga" && st.tour !== "college" && (st.season.invites || []).includes(st.week)) return { ...pg, tour: "pga", week: st.week, invite: true, sponsorInvite: true };
      return e;
    },
    livSchedule(st) {
      const pg = st.season.ev.pga, pool = shuffle(POOL()), cities = ["Riyadh", "Adelaide", "Hong Kong", "Singapore", "Miami", "Mexico City", "Virginia", "Dallas", "Andalucía", "UK", "Chicago", "Indianapolis", "Michigan", "Korea"];
      const weeks = [1, 3, 6, 8, 11, 15, 17, 20, 23, 26, 27, 29, 30, 31];
      let k = 0;
      return pg.map((e, i) => {
        if (!weeks.includes(i) || e.kind === "major") return { slot: "off", kind: "off", name: "Off week", course: null, purse: 0, owgr: 0 };
        const last = i === 31, j = k++;
        return { slot: "liv", kind: "liv", name: last ? "LIV Golf Team Championship" : `LIV Golf ${cities[j % cities.length]}`, course: pool[j % pool.length], purse: last ? 50000000 : 25000000, owgr: 0, noCut: true };
      });
    },
    /** Pin difficulty for the day: Thursday generous -> Sunday (and majors) tucked. */
    pinTuck() {
      const G = Golf.Game.state, cc = G.career; if (!cc) return null;
      if (cc.kind === "match" || cc.kind === "practice") return 0.5;
      const ev = this.ev; if (!ev) return 0.5;
      return U.clamp(0.15 + 0.7 * (ev.round - 1) / Math.max(1, (ev.nr || 4) - 1) + (ev.kind === "major" ? 0.15 : 0), 0, 1);
    },
    exempt(key) { const x = this.st.exempt; return !!(x && x.year === this.st.year && x.keys.includes(key)); },
    /** College fields: similar-strength programs (powerhouses play the strongest fields). */
    collegeField(e) {
      const st = this.st, W = st.world, all = Object.values(W).filter((p) => p.tour === "college" || p.me && st.tour === "college");
      const bySchool = {}; for (const p of all) if (p.school) (bySchool[p.school] = bySchool[p.school] || []).push(p.id);
      const tierOf = (s) => (D.COLLEGES.find((x) => x[0] === s) || [s, 3])[1];
      const mine = st.college ? st.college.school : null, myT = mine ? tierOf(mine) : 3;
      let schools;
      if (e.kind === "ncaa") schools = (st.college && st.college.ncaaTeams) || Object.keys(bySchool).sort((a, b) => tierOf(a) - tierOf(b)).slice(0, 30);
      else {
        const others = Object.keys(bySchool).filter((s) => s !== mine).sort((a, b) => (Math.abs(tierOf(a) - myT) + rnd() * 1.6) - (Math.abs(tierOf(b) - myT) + rnd() * 1.6));
        const n = e.kind === "conf" ? 9 : e.kind === "regional" ? 13 : 14;
        schools = (mine ? [mine] : []).concat(e.kind === "regional" ? shuffle(others).slice(0, n) : others.slice(0, n));
      }
      let ids = schools.flatMap((s) => bySchool[s] || []);
      if (e.kind === "ncaa" && st.college && st.college.indivAdv && !ids.includes("me")) ids.push("me");
      if (st.tour !== "college" || (e.kind === "ncaa" && !(st.college && (st.college.teamAdv || st.college.indivAdv)))) ids = ids.filter((id) => id !== "me");
      return ids;
    },
    /** Who tees it up this week. Returns ids; "me" included when eligible. */
    fieldFor(e) {
      const W = this.st.world, all = Object.values(W);
      if (!e || e.kind === "off") return [];
      if (e.tour === "college") return this.collegeField(e);
      if (e.tour === "liv") return this.livField();
      if (e.tour === "q") return e.qField;
      if (e.tour !== "pga") {
        const T = this.tourOf(e.tour);
        return shuffle(all.filter((p) => p.tour === e.tour)).slice(0, T.field - 1).map((p) => p.id).filter((id) => id !== "me").concat(this.st.tour === e.tour || e.invite ? ["me"] : []);
      }
      if (e.kind === "major") {
        const ow = this.owgrList(), ids = new Set(ow.slice(0, 50).map((p) => p.id));
        all.filter((p) => p.majors > 0 || this.st.season.winners.includes(p.id)).forEach((p) => ids.add(p.id));
        for (const p of shuffle(all.filter((p) => p.tour === "pga"))) { if (ids.size >= 78) break; ids.add(p.id); }
        if (this.st.tour !== "pga" && !e.invite) ids.delete("me");
        if (this.st.tour === "pga" && !(this.owgrRank() <= 50 || this.st.season.winners.includes("me") || this.st.stats.majors > 0)) {
          // PGA Tour members outside the top 50 who haven't won: only the PGA Championship takes the top of the season list
          const sl = this.seasonList("pga"), pos = sl.findIndex((p) => p.id === "me") + 1;
          if (!(e.key === "pgachamp" && pos <= 70)) ids.delete("me");
        }
        if (e.invite || this.exempt(e.key)) ids.add("me");
        return [...ids];
      }
      if (e.kind === "playoff") return this.seasonList("pga").slice(0, e.fieldN).map((p) => p.id);
      if (e.kind === "sig") {   // Signature Events: top 50 on last season's list / this season's list, the world top 30, and this season's winners
        const sl = this.seasonList("pga"), ow = this.owgrList().filter((p) => p.tour === "pga"), ids = new Set();
        const early = this.st.week < 4;
        (early ? ow.slice(0, 50) : sl.slice(0, 50)).forEach((p) => ids.add(p.id));
        ow.slice(0, 30).forEach((p) => ids.add(p.id));
        this.st.season.winners.forEach((id) => W[id] && W[id].tour === "pga" && ids.add(id));
        for (const p of (early ? sl : ow)) { if (ids.size >= e.fieldN) break; ids.add(p.id); }
        if (this.st.tour !== "pga" && !e.invite) ids.delete("me");
        if (e.invite) ids.add("me");
        return [...ids].slice(0, 80);
      }
      if (e.kind === "fall") {   // the stars sit out the Fall: it's the fight for cards (top 100)
        const ow = this.owgrList().filter((p) => p.tour === "pga"), top = new Set(ow.slice(0, 25).map((p) => p.id));
        const ids = all.filter((p) => p.tour === "pga" && !top.has(p.id) && (p.id === "me" || rnd() < 0.8)).map((p) => p.id).slice(0, 78);
        if (this.st.tour === "pga" && !ids.includes("me")) ids.push("me");
        return ids;
      }
      const tourP = all.filter((p) => p.tour === "pga").sort((a, b) => b.pts - a.pts);
      const ids = tourP.filter((p, i) => p.id === "me" || rnd() < (i < 20 ? 0.75 : 0.62)).slice(0, 78).map((p) => p.id);
      if ((this.st.tour === "pga" || e.invite) && !ids.includes("me")) ids[ids.length - 1] = "me";
      return ids;
    },

    /** Start the current week's tournament (me in the field). */
    entryFee(e) { const T = this.tourOf(e.tour); return T && T.fee && this.st.tour === e.tour ? T.fee : 0; },
    startEvent(eOver) {
      const e = eOver || this.curEvent(), st = this.st;
      const C = COURSES[ci(e.course)], pars = C.holes.map((h) => h.par);
      const field = this.fieldFor(e);
      const T = this.tourOf(e.tour), fee = eOver ? 0 : this.entryFee(e);
      if (fee > st.money) { Golf.UI.toast(`Entry fee is ${money(fee)} — not enough money`, 2200); return false; }
      st.money -= fee;
      const wx = rnd(), weather = wx < 0.78 ? "clear" : wx < 0.88 ? "overcast" : wx < 0.97 ? "rain" : "holy";
      const college = e.tour === "college", nr = (college && e.kind !== "ncaa") || e.tour === "liv" ? 3 : 4;
      const teams = {}; if (college) for (const id of field) { const s = st.world[id] && st.world[id].school; if (s) (teams[s] = teams[s] || []).push(id); }
      this.ev = { ...e, pars, par: pars.reduce((a, b) => a + b, 0), field, R: [], round: 1, nr, teams, keyUsed: [], cut: null, mc: [], weather,
        noCut: e.noCut || (college && e.kind !== "ncaa"), cutTop: e.noCut ? 999 : college ? 999 : e.tour === "pga" ? 50 : T ? T.cutTop : 999 };
      st.event = this.ev;
      const kb = this.assetFx("know"); if (kb && e.course) st.knowledge[e.course] = Math.min(1, Math.max(st.knowledge[e.course] || 0, kb) + (st.knowledge[e.course] ? kb * 0.5 : 0));
      this.prepRound();
      this.save();
      return true;
    },
    /** College team standings: best 4 of 5 scores count. */
    teamBoard(b = this.board()) {
      const ev = this.ev; if (!ev || !ev.teams) return [];
      const out = Object.entries(ev.teams).map(([school, ids]) => {
        const s = ids.map((id) => b.find((r) => r.id === id)).filter((r) => r && !r.mc).map((r) => r.tot).sort((x, y) => x - y);
        return { school, tot: s.length >= 4 ? s.slice(0, 4).reduce((a, v) => a + v, 0) : null, mine: this.st.college && school === this.st.college.school };
      }).filter((t) => t.tot != null).sort((a, b2) => a.tot - b2.tot);
      out.forEach((t, i) => (t.pos = i > 0 && out[i - 1].tot === t.tot ? out[i - 1].pos : i + 1));
      return out;
    },
    prepRound() {
      const ev = this.ev, W = this.st.world, R = {};
      // the day's weather: fronts come and go between rounds, and sometimes during one; the wind builds through the afternoon
      ev.baseWx = ev.baseWx || ev.weather || "clear";
      if (ev.round > 1) { const prev = (ev.wxChange && ev.wxChange.to) || ev.weather, r = rnd(); ev.weather = prev === "holy" ? (r < 0.6 ? "rain" : "overcast") : prev === "rain" ? (r < 0.45 ? "rain" : r < 0.8 ? "overcast" : "clear") : r < 0.82 ? (prev === "overcast" && r < 0.4 ? "clear" : prev) : r < 0.95 ? "rain" : "overcast"; }
      const steps = { clear: ["overcast", "rain"], overcast: ["rain", "clear"], rain: ["overcast", "holy"], holy: ["rain"] };
      ev.wxChange = rnd() < 0.22 ? { at: 4 + Math.floor(rnd() * 10), to: pick(steps[ev.weather] || ["clear"]) } : null;
      ev.windTrend = rnd() < 0.5 ? +(rnd() * 0.5).toFixed(2) : 0;
      for (const id of ev.field) {
        if (ev.mc.includes(id)) continue;
        R[id] = id === "me" ? Array(18).fill(null) : this.simHoles(this.mRound(W[id], ev) + gauss() * 0.9, ev.pars);
      }
      ev.R[ev.round - 1] = R;
      // tee times: early rounds in two waves; on the weekend the leaders go out last (they've played fewer holes than you)
      const off = {}, ids = Object.keys(R).filter((x) => x !== "me");
      if (ev.round <= 2 || !ev.R[0]) ids.forEach((id) => (off[id] = Math.round((rnd() - 0.5) * 12)));
      else {
        ev.roundDone = true; const prevB = (() => { ev.round--; const b = this.board(); ev.round++; return b; })(); ev.roundDone = false;
        const order = prevB.filter((r) => !r.mc).map((r) => r.id), me = Math.max(0, order.indexOf("me")), N = order.length;
        order.forEach((id, i) => { if (id !== "me") off[id] = U.clamp(Math.round((i - me) / N * 14), -9, 9); });
      }
      ev.off = off;
    },
    myThru() { const r = this.ev.R[this.ev.round - 1]; return r && r.me ? r.me.filter((x) => x != null).length : 0; },
    /** Live standings. */
    board() {
      const ev = this.ev, W = this.st.world, thru = this.myThru(), rows = [];
      for (const id of ev.field) {
        let tot = 0, rounds = [], th = 18;
        for (let r = 0; r < ev.round; r++) {
          const S = ev.R[r] && ev.R[r][id]; if (!S) continue;
          let s = 0, n = 0;
          const cur = r === ev.round - 1;
          const th2 = U.clamp(thru + ((ev.off && ev.off[id]) || 0), 0, 18);
          S.forEach((v, i) => { if (v == null) return; if (cur && id !== "me" && i >= th2 && !ev.roundDone) return; s += v - ev.pars[i]; n++; });
          if (cur) th = n;
          tot += s; rounds.push(n === 18 ? S.reduce((a, b) => a + b, 0) : null);
        }
        rows.push({ id, name: W[id] ? W[id].name : id, tot, thru: th, rounds, mc: ev.mc.includes(id), me: id === "me" });
      }
      rows.sort((a, b) => (a.mc - b.mc) || a.tot - b.tot);
      let pos = 0, last = null;
      rows.forEach((r, i) => { if (r.mc) { r.pos = "MC"; return; } if (r.tot !== last) { pos = i + 1; last = r.tot; } r.posN = pos; });
      rows.forEach((r) => { if (!r.mc) r.pos = (rows.filter((q) => !q.mc && q.tot === r.tot).length > 1 ? "T" : "") + r.posN; });
      return rows;
    },

    // ================================================================== playing a round
    /** Key moments: 4 holes a day, a different mix each day (e.g. 2 6 10 13 Thursday, 1 3 6 9 Friday). Hole 18 only comes up as a spotlight. */
    keyHoles() {
      const ev = this.ev, C = COURSES[ci(ev.course)], h = C.holes.map((d, i) => ({ i, par: d.par })).filter((x) => x.i < 17);
      const fresh = shuffle(h.filter((x) => !ev.keyUsed.includes(x.i))), pool = fresh.length >= 4 ? fresh : shuffle(h);
      const pick4 = [];
      const want = [pool.find((x) => x.par === 5), pool.find((x) => x.par === 3)].filter(Boolean);
      for (const x of want.concat(pool)) { if (pick4.length >= 4) break; if (!pick4.includes(x.i)) pick4.push(x.i); }
      ev.keyUsed.push(...pick4);
      return pick4.sort((a, b) => a - b);
    },
    /** mode: "all" | "key" | "sim" */
    playRound(mode) {
      const ev = this.ev;
      if (mode === "sim") { this.simMyHoles(18); this.roundComplete(); return; }
      const order = mode === "all" ? [...Array(18).keys()] : this.keyHoles(ev.round);
      this.launch(order, { kind: "event", mode });
    },
    launch(order, extra) {
      const ev = this.ev || {}, G = Golf.Game.state;
      Golf.Game.prefs.style !== this.st.style && Golf.Golfer.setStyle(this.st.style, (Golf.Game.prefs.looks || {})[this.st.style]);
      G.career = { live: true, ...extra };
      Golf.Shot.mods = (club) => this.mods(club);
      Golf.Shot.equip = (club) => this.equipSpec(club);
      Golf.ClubModels.variant = (club) => {   // clubs look like the models (and brands) you own
        try { const cat = this.gearCat(club), id = this.gear().use[cat] || "stk", row = (D.GEAR.models[this.slotFam(cat)] || []).find((m) => m[0] === id); return row ? { look: row[6] || id, brand: row[5] || "titleist" } : id; } catch (e) { return null; }
      };
      const same = !extra.weather || extra.weather === ev.weather;
      Golf.Game.startRound(ci(extra.course || ev.course), { tees: "tips", wind: "course", weather: extra.weather || ev.weather || "clear", wxChange: same && extra.kind === "event" ? ev.wxChange : null, windTrend: same && extra.kind === "event" ? ev.windTrend : 0, start: order[0], holes: "all" }, { order });
      this.hud(true);
    },
    /** Fill my simulated holes up to (not including) hole i. */
    simMyHoles(upto) {
      const ev = this.ev, S = ev && ev.R[ev.round - 1] && ev.R[ev.round - 1].me;
      if (!S) return;
      let m = this.mRound(this.st.world.me, ev), sd = 0.66;
      // momentum: how you've played the hand-played holes carries into the simulated ones
      // (e.g. -4 through 4 key holes -> ~68; +4 -> ~78), with steadier scoring but a small chance it still unravels
      const hand = (ev.hand && ev.hand[ev.round]) || [];
      if (hand.length) {
        // the rest of the round follows the pace you've shown by hand: even through 4 ~ 72-73, -4 ~ 63-64, +4 ~ 79-80
        const n = hand.length, toPar = hand.reduce((a, i) => a + S[i] - ev.pars[i], 0), pace = toPar / n * 18;
        const w = pace < m ? Math.min(0.42, 0.105 * n) : Math.min(0.2, 0.05 * n);
        m = m * (1 - w) + pace * w; sd = 0.5;
      }
      const sim = this.simHoles(m, ev.pars, sd);
      const G = Golf.Game.state;
      let n = 0;
      for (let k = 0; k < Math.min(18, upto); k++) if (S[k] == null) { S[k] = sim[k]; n++; if (G.career && G.scores) G.scores[k] = sim[k]; }
      this.ballSimHoles(n);
    },

    /** Game hook: about to load hole i. */
    beforeHole(i, H) {
      const G = Golf.Game.state, cc = G.career; if (!cc) return;
      if (cc.kind === "event") this.simMyHoles(i);
      if (cc.kind === "match") this.matchCatchUp(i);
      if (cc.kind === "event" && (this.ev.kind === "major")) { H.roughSeverity = (H.roughSeverity || 0) + 0.06; Golf.Env.firmness *= 1.07; }
      G.pressure = cc.kind === "practice" ? 0 : this.pressure(i);
      Golf.Swing.pressure = G.pressure;
      this.hud(true);
      if (cc.kind === "event") this.maybeCutaway(i);
    },
    /** A pro's look: their signature one, or a stable generated one for everyone else. */
    lookFor(p) {
      if (D.LOOKS[p.id]) return D.LOOKS[p.id];
      let h = 0; for (const ch of p.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      const r = (k) => ((h >>> (k * 3)) % 1000) / 1000;
      const skins = p.team === "INT" ? ["#e2b690", "#c79068", "#a8714c", "#efcbae", "#7a5136"] : ["#f0cfb5", "#e9c2a2", "#d9a680", "#a8714c", "#7a5136"];
      const shirts = ["#ffffff", "#1d2a44", "#d9e4ee", "#2f6b46", "#c4202c", "#7fb1dd", "#f2c94c", "#111111", "#9fd6c1", "#e7a1b0"];
      return { skin: skins[Math.floor(r(1) * skins.length)], hair: ["#151010", "#3b2a1d", "#5b402c", "#c9a463", "#7a4628"][Math.floor(r(2) * 5)], hairStyle: ["short", "short", "buzz", "curly", "shaggy"][Math.floor(r(3) * 5)],
        hat: r(4) < 0.85 ? "cap" : "none", hatColor: ["#f4f4f4", "#111111", "#14233c"][Math.floor(r(5) * 3)], shirt: shirts[Math.floor(r(6) * shirts.length)], pants: ["#1f252f", "#e9e6dd", "#2a2f37", "#c7c7c2"][Math.floor(r(7) * 4)],
        shoes: "#f4f4f4", beard: r(8) < 0.25 ? "stubble" : r(8) < 0.35 ? "beard" : "none", build: { h: 0.95 + r(9) * 0.12, sh: 0.96 + r(10) * 0.1, girth: 0.92 + r(11) * 0.2 } };
    },
    /** Now and then the broadcast cuts to a rival / the leader / a big name who played this hole earlier and stuffed it. */
    maybeCutaway(i) {
      const G = Golf.Game.state, ev = this.ev, st = this.st; if (!ev || G.mode !== "round") return;
      ev.cuts = ev.cuts || {}; const rk = "r" + ev.round; ev.cuts[rk] = ev.cuts[rk] || 0;
      if (ev.cuts[rk] >= 2 || (Golf.Game.prefs.cutaways === false) || rnd() > (ev.round >= 3 ? 0.16 : 0.1)) return;
      const W = st.world, inField = new Set(ev.field);
      const rivals = Object.keys(st.rivals || {}).filter((id) => st.rivals[id].on && inField.has(id) && W[id]);
      const b = this.board().filter((r) => !r.me && !r.mc);
      let pid = rivals.length && rnd() < 0.55 ? pick(rivals) : rnd() < 0.5 && b[0] ? b[0].id : (pick(b.slice(0, 15)) || {}).id;
      const p = W[pid]; if (!p) return;
      ev.cuts[rk]++;
      const look = this.lookFor(p), H = G.hole;
      const kinds = H.par === 3 ? ["par3", "par3", "putt", "chip", "bunker"] : H.par === 5 ? ["approach", "drive", "chip", "bunker", "putt"] : ["approach", "approach", "chip", "bunker", "putt", "drive"];
      const isRiv = rivals.includes(pid), pos = (b.find((r) => r.id === pid) || {}).pos;
      G.pendingCut = { name: p.name, look, lefty: !!look.lefty, kind: pick(kinds), caption: isRiv ? `Your rival · earlier on ${i + 1}` : pos === 1 || pos === "T1" ? `Tournament leader · earlier on ${i + 1}` : `Earlier on ${i + 1}` };
    },
    /** Game hook: hole finished. Returns true when Career handled the flow. */
    onHoleDone(strokes) {
      const G = Golf.Game.state, cc = G.career; if (!cc) return false;
      if (cc.kind === "practice") { cc.holes = (cc.holes || 0) + 1; return false; }
      if (cc.kind === "match") return this.matchHole(G.hi, strokes);
      if (cc.kind === "playoff") return this.playoffHole(strokes);
      const ev = this.ev; ev.R[ev.round - 1].me[G.hi] = strokes;
      ev.hand = ev.hand || {}; (ev.hand[ev.round] = ev.hand[ev.round] || []).push(G.hi);
      if (strokes === 1) this.st.stats.holeIn1++;
      this.hud(true);
      // SPOTLIGHT: in key-moments mode, if the 18th decides the cut or the tournament, you play it
      if (cc.mode === "key" && Golf.Game.roundOver() && G.hi !== 17 && !G.order.includes(17) && !cc.spotDone) {
        this.simMyHoles(17);
        const why = this.spotlightReason();
        cc.spotDone = true;
        if (why) {
          G.order.push(17); cc.spotlight = why;
          Golf.UI.toast(`SPOTLIGHT — ${why}`, 4200);
          Golf.Announcer && Golf.Announcer.say(`Spotlight moment. ${why}`, 2);
          return false;
        }
      }
      if (Golf.Game.roundOver()) {
        this.simMyHoles(18);
        setTimeout(() => this.roundComplete(), 1300);
        Golf.UI.toast(`Round ${ev.round} in: ${this.myRoundLine()}`, 2400);
        return true;
      }
      return false;
    },
    spotlightReason() {
      const ev = this.ev, b = this.board(), me = b.find((r) => r.me);
      if (ev.round === 2 && !ev.noCut) {
        const line = b[Math.min(ev.cutTop, b.length) - 1].tot, d = me.tot - line;
        if (d >= -1 && d <= 1) return `18th hole on Friday, the cut line is ${tp(line)}. ${d < 0 ? "Par and you're through." : d === 0 ? "Don't drop a shot." : "You need a birdie to make the weekend."}`;
      }
      if (ev.round === ev.nr) {
        const best = Math.min(...b.filter((r) => !r.me && !r.mc).map((r) => r.tot)), g = me.tot - best;
        if (g === -1) return "One-shot lead on 18. Par wins it.";
        if (g === 0) return "Tied for the lead on 18. Birdie wins it, par forces a playoff.";
        if (g === 1) return "One back on 18. Birdie forces a playoff.";
      }
      return null;
    },
    /** Game hook after a hole loads: spotlight holes start with the deciding shot (approach or putt). */
    placeBall(i, H) {
      const G = Golf.Game.state, cc = G.career;
      if (!cc || !cc.spotlight || i !== 17 || cc.spotPlaced) return;
      cc.spotPlaced = true;
      const pin = H.pin;
      if (H.par >= 4 && rnd() < 0.5) {   // the approach
        const d = H.par === 5 ? 95 + rnd() * 40 : 130 + rnd() * 45;
        const p = H.at(Math.max(20, H.total - d));
        G.ball = { x: p.x, y: p.y, z: H.heightAt(p.x, p.y) }; G.strokes = H.par === 5 ? 2 : 1;
      } else {   // the putt: 6-22 ft for birdie
        const g = H.green, ang = Math.atan2(g.y - pin.y, g.x - pin.x) + (rnd() - 0.5) * 1.6;
        let d = (6 + rnd() * 16) / 3, x, y;
        for (let k = 0; k < 20; k++) { x = pin.x + Math.cos(ang) * d; y = pin.y + Math.sin(ang) * d; if (H.surfaceAt(x, y) === "green") break; d *= 0.85; }
        G.ball = { x, y, z: H.heightAt(x, y) }; G.strokes = H.par - 2;   // on in regulation: this putt is for birdie
      }
      G.lie = H.surfaceAt(G.ball.x, G.ball.y);
    },
    /** Sudden-death playoff on 18 (by hand). */
    playoffHole(strokes) {
      const ev = this.ev, W = this.st.world, po = ev.po;
      const sc = po.alive.map((id) => ({ id, s: this.simHoles(this.mRound(W[id], ev) + 0.3, [ev.pars[17]])[0] }));
      const best = Math.min(...sc.map((x) => x.s));
      let winner = null;
      if (strokes < best) winner = "me";
      else if (strokes > best) { const left = sc.filter((x) => x.s === best); winner = left.length === 1 ? left[0].id : pick(left).id; }
      else po.alive = sc.filter((x) => x.s === best).map((x) => x.id);
      po.holes++;
      if (winner) {
        Golf.UI.toast(winner === "me" ? "YOU WIN THE PLAYOFF!" : `${W[winner].name} wins the playoff`, 3200);
        Golf.Announcer && Golf.Announcer.say(winner === "me" ? "And that wins it! What a finish!" : "That's heartbreak. The playoff is over.", 2);
        setTimeout(() => { this.leaveGame(); ev.playoffWinner = winner; this.finishEvent(); }, 2400);
      } else {
        Golf.UI.toast(`Halved with ${strokes} — back to the 18th tee`, 2600);
        setTimeout(() => this.launch([17], { kind: "playoff", course: ev.course, weather: ev.weather }), 2600);
      }
      return true;
    },
    myRoundLine() { const ev = this.ev, S = ev.R[ev.round - 1].me; const s = S.reduce((a, b) => a + (b || 0), 0); return `${s} (${tp(s - ev.par)})`; },
    /** Quitting mid-round: sim the rest so the event carries on. */
    abandon() {
      const G = Golf.Game.state, cc = G.career; if (!cc) return false;
      if (cc.kind === "practice") { this.endPractice(); return true; }
      if (cc.kind === "match") { this.matchSimRest(); return true; }
      if (cc.kind === "playoff") { const ev = this.ev; this.leaveGame(); ev.playoffWinner = [...ev.po.alive, "me"].sort((x, y) => this.mRound(this.st.world[x], ev) + gauss() - this.mRound(this.st.world[y], ev) - gauss())[0]; this.finishEvent(); return true; }
      this.simMyHoles(18); Golf.UI.toast("Simulating the rest of your round…", 1800);
      this.roundComplete(); return true;
    },
    leaveGame() {
      const G = Golf.Game.state;
      G.career = null; G.pressure = 0; Golf.Swing.pressure = 0; Golf.Shot.mods = null; Golf.Shot.equip = null; Golf.ClubModels.variant = null;
      this.hud(false);
      Golf.Golfer.setStyle(Golf.Game.prefs.style || "scott", (Golf.Game.prefs.looks || {})[Golf.Game.prefs.style || "scott"]);
      Golf.Game.quitToHome(true);
    },
    roundComplete() {
      const ev = this.ev, st = this.st, S = ev.R[ev.round - 1].me;
      if (ev.round === (ev.nr || 4) && !ev.clubhouseDone && ev.kind !== "qschool") {
        ev.clubhouseDone = true;
        const b = this.board(), me = b.find((r) => r.me), others = b.filter((r) => !r.me && !r.mc);
        const lead = others.length ? Math.min(...others.map((r) => r.tot)) : 99, chasers = others.filter((r) => r.thru < 18 && r.tot <= me.tot + 2);
        if (me.tot <= lead && chasers.length) { if (Golf.Game.state.career) this.leaveGame(); this.save(); return this.showClubhouse(me, chasers); }
      }
      st.stats.rounds++; st.stats.strokes += S.reduce((a, b) => a + b, 0); st.stats.parSum += ev.par;
      ev.roundDone = true;
      if (ev.round === 2 && !ev.noCut && ev.kind === "ncaa") {
        const b = this.board(), tb = this.teamBoard(b), keep = new Set(tb.slice(0, 15).flatMap((t) => ev.teams[t.school]));
        b.filter((r) => !keep.has(r.id)).slice(0, 9).forEach((r) => keep.add(r.id));
        ev.cutLine = null; ev.teamCut = true;
        ev.mc = b.filter((r) => !keep.has(r.id)).map((r) => r.id);
      } else if (ev.round === 2 && !ev.noCut) {
        const b = this.board(), line = b[Math.min(ev.cutTop, b.length) - 1].tot;
        ev.cutLine = line;
        ev.mc = b.filter((r) => r.tot > line).map((r) => r.id);
      }
      this.save();
      if (Golf.Game.state.career) this.leaveGame();
      this.showRoundSummary();
    },
    nextRound() {
      const ev = this.ev;
      const nr = ev.nr || 4;
      if (ev.mc.includes("me") || ev.round >= nr) {
        // finish everyone else's remaining rounds
        while (ev.round < nr) { ev.round++; ev.roundDone = false; this.prepRound(); }
        ev.roundDone = true;
        this.finishEvent(); return;
      }
      ev.round++; ev.roundDone = false; this.prepRound(); this.save(); this.showEvent();
    },

    // ================================================================== pressure
    pressure(i, withLie) {
      const st = this.st, G = Golf.Game.state, cc = G.career;
      let P = 0;
      if (cc.kind === "playoff") P = 0.8 + ((this.ev && this.ev.nerves) || 0) * 0.25;
      else if (cc.kind === "match") {
        const m = cc.match, rem = 18 - i;
        P = 0.3 + (Math.abs(m.status) <= 1 ? 0.25 : 0.1) + (rem <= 4 ? 0.2 : 0) + (m.session === "singles" ? 0.1 : 0);
      } else {
        const ev = this.ev, b = this.board(), me = b.find((r) => r.me), lead = b[0].tot, gap = me.tot - lead;
        const nr = ev.nr || 4, late = ev.round >= nr - 1;
        P = 0.08 + 0.32 * (ev.round - 1) / (nr - 1) + (ev.kind === "major" || ev.kind === "ncaa" || ev.kind === "qschool" ? 0.15 : ev.kind === "playoff" || ev.kind === "flagship" ? 0.08 : ev.kind === "sig" ? 0.05 : 0);
        if (late && gap <= 2) P += 0.25;
        else if (late && gap <= 5) P += 0.1;
        if (ev.round === nr && i >= 9) P += 0.12;
        if (ev.round === nr && i >= 15 && gap <= 2) P += 0.12;
        if (cc.spotlight && i === 17) P += 0.15;
        if (ev.round >= 2 && gap <= 2 && !late) P += 0.12;                 // near the top early: the cameras find you
        if (gap <= 0) P += 0.05;                                              // leading
        if (ev.tour === "pga" && st.tour === "pga" && ev.round >= 3) {   // FedExCup bubble: playoff cut lines and the top-100 card line
          const sl = this.seasonList("pga"), pos = sl.findIndex((p) => p.me) + 1, line = ev.kind === "fall" ? 100 : ev.poStage === 1 ? 50 : ev.poStage === 2 ? 30 : st.week >= 26 ? 70 : 0;
          if (line && Math.abs(pos - line) <= 6) P += 0.1;
        }
        P -= this.assetFx("calm");
        P += this.imagePressure ? this.imagePressure() : 0;
        if (st.clutchWk === st.year * 100 + st.week) P -= 0.08;
        if (ev.warmRound === ev.round && i < 6) P += (0.45 - Math.min(1, ev.warm || 0)) * 0.2;   // good warm-up = calmer start, bad one = jittery
        if (ev.round === 2 && ev.cutLine == null && !ev.noCut && ev.kind !== "ncaa") {   // the cut line
          const cl = b[Math.min(ev.cutTop, b.length) - 1].tot, d = Math.abs(me.tot - cl);
          if (d <= 2) P += 0.1; if (d <= 1 && i >= 12) P += 0.15;
        }
        if (ev.tour === "college") {                                          // your team chasing the title
          const tb = this.teamBoard(b), mt = tb.find((t) => t.mine);
          if (mt && tb[0]) { const tg = tb[0] === mt ? 0 : mt.tot - tb[0].tot; if (tg <= 3) P += late ? 0.18 : 0.1; }
        }
        if (ev.kind === "qschool") {                                          // the card line
          const line = b[Math.min(ev.stage === "final" ? 5 : 20, b.length) - 1].tot;
          if (Math.abs(me.tot - line) <= 2) P += late ? 0.25 : 0.12;
        }
        P *= 1 - 0.35 * (st.knowledge[ev.course] || 0);                       // practice rounds calm the heartbeat
      }
      if (withLie) P += this.lieStress();
      P *= this.diffCfg().pressure;
      P *= U.clamp(1 - (st.attrs.comp - 50) * 0.008, 0.45, 1.2);
      P *= 1 - 0.08 * st.staff.caddie;
      P *= 1 - 0.02 * (this.restPts() - 2) - ((this.life().extras || []).includes("psych") ? 0.08 : 0);
      return U.clamp(P, 0, 1);
    },

    /** Tricky spots raise the heart rate: deep rough, sand (worst greenside), sidehill lies, water in the way, knee-knocker putts. */
    lieStress() {
      const G = Golf.Game.state, H = G.hole, b = G.ball; if (!H || !b) return 0;
      let s = 0; const pin = H.pin, d = Math.hypot(pin.x - b.x, pin.y - b.y);
      if (G.lie === "deep") s += 0.14; else if (G.lie === "rough") s += 0.04;
      if (G.lie === "bunker") s += d < 45 ? 0.18 : 0.1;
      try { const sl = Golf.Shot.lieSlope(H, b, G.aim); if (Math.abs(sl.sideDeg) > 6 || Math.abs(sl.alongDeg) > 7) s += 0.08; } catch (e) { /* */ }
      if (G.lie !== "green" && d < 240) { for (let k = 1; k < 12; k++) { const x = b.x + (pin.x - b.x) * k / 12, y = b.y + (pin.y - b.y) * k / 12; if (H.waterAt(x, y)) { s += 0.1; break; } } }
      if (G.lie === "green" && d * 3 >= 3 && d * 3 <= 8) s += 0.06;
      if ((H.trees || []).some((t) => Math.hypot(t.x - b.x, t.y - b.y) < (t.r || 3) + 2)) s += 0.06;
      return s;
    },
    /** Game hook at every address: pressure for this shot (hole situation + the lie). */
    shotPressure() {
      const G = Golf.Game.state, cc = G.career; if (!cc || cc.kind === "practice") return;
      G.pressure = this.pressure(G.hi, true); Golf.Swing.pressure = G.pressure; this.hud(true);
    },
    /** Equipment + attribute effects on a shot (career only). */
    /** Which shop slot a club belongs to (woods/hybrids individually, irons split long/short). */
    gearCat(club) {
      if (club.putter || club.type === "putter") return "putter";
      if (club.id === "D") return "D";
      if (club.type === "wood" || club.type === "hybrid") return D.GEAR.slots[club.id] ? club.id : club.type === "wood" ? "3W" : "3H";
      if (club.type === "wedge") return "wedges";
      return (club.loft || 30) <= 30 ? "longIrons" : "shortIrons";
    },
    slotFam(slot) { return D.GEAR.slots[slot][0]; },
    modelCost(slot, m) { const S = D.GEAR.slots[slot]; return Math.round(m[2] * (S[0] === "irons" ? S[2] : 1)); },
    levelCost(slot, lvl) { return Math.round(D.GEAR.levelCost[lvl] * D.GEAR.slots[slot][2] / 50) * 50; },
    /** Summed effects of the model in this slot + its level + its fittings. */
    /** Representative club for a shop slot (for measuring equipment). */
    slotClub(slot) {
      const id = { longIrons: "5i", shortIrons: "8i", wedges: "SW", putter: "P" }[slot] || slot;
      return (Golf.Clubs.template && Golf.Clubs.template(id)) || Golf.Clubs.byId(id);
    },
    /** v24: equipment effects are MEASURED through the impact model (ball speed, spin, mishit retention, dispersion, putting). */
    gearFx(slot, midOver) {
      const g = this.gear(), fam = this.slotFam(slot), mid = midOver || g.use[slot] || "stk";
      const row = (D.GEAR.models[fam] || []).find((x) => x[0] === mid) || (D.GEAR.models[fam] || [])[0] || [];
      const club = this.slotClub(slot); if (!club || !Golf.Equipment) return { speed: 0, disp: 0, spin: 0, forg: 0, putt: 0 };
      const eq = { look: row[6] || "stk", fittings: ((g.fit[slot] || {})[mid] || []).slice(), level: ((g.own[slot] || {})[mid] || 1) };
      const fx = { ...Golf.Equipment.measure(club, eq, "spin") };
      if (row[3] && row[3].feel) fx.feel = 1;
      return fx;
    },
    /** Measured ball effects (driver ball speed / spin, wedge spin, mishit). */
    ballFx(id) {
      const D0 = this.slotClub("D"), W = this.slotClub("wedges"); if (!D0 || !Golf.Equipment) return {};
      const d = Golf.Equipment.measure(D0, null, id), w = Golf.Equipment.measure(W, null, id);
      return { speed: d.speed, spin: w.spin, disp: d.spin * 0.4, forg: d.forg };
    },
    gear() {
      const st = this.st, SL = Object.keys(D.GEAR.slots);
      if (!st.gear) {   // very old saves: tiers -> levels
        const e = st.equip || { owned: {} }, o = e.owned || {}, lv = (t) => 1 + (t || 0) * 2;
        st.gear = { use: {}, own: {}, fit: {}, ball: e.ball || "distance", balls: o.ball || ["distance"], cons: {}, consActive: null };
        for (const cat of ["driver", "woods", "hybrids", "irons", "wedges", "putter"]) { st.gear.use[cat] = "stk"; st.gear.own[cat] = { stk: lv(o[cat] != null ? o[cat] : (e[cat] || 0)) }; st.gear.fit[cat] = { stk: [] }; }
      }
      const g = st.gear;
      if (!g.v2) {   // family categories -> per-club slots (keeps everything you'd bought)
        const from = { D: "driver", "3W": "woods", "5W": "woods", "7W": "woods", "3H": "hybrids", "4H": "hybrids", "5H": "hybrids", longIrons: "irons", shortIrons: "irons", wedges: "wedges", putter: "putter" };
        for (const s of SL) { const f = from[s]; g.use[s] = g.use[s] || g.use[f] || "stk"; g.own[s] = g.own[s] || JSON.parse(JSON.stringify(g.own[f] || { stk: 1 })); g.fit[s] = g.fit[s] || JSON.parse(JSON.stringify(g.fit[f] || { stk: [] })); }
        g.stock = g.stock || {}; for (const b of g.balls || []) g.stock[b] = (g.stock[b] || 0) + 12;   // a dozen of each ball you owned
        if (!Object.keys(g.stock).length) g.stock.distance = 12;
        g.wear = g.wear || {}; g.v2 = true;
      }
      for (const s of SL) { g.use[s] = g.use[s] || "stk"; g.own[s] = g.own[s] || { stk: 1 }; g.fit[s] = g.fit[s] || { stk: [] }; }
      return g;
    },
    /** The ball actually in play: your gamer ball if you have any left, else a scuffed generic one. */
    ballInPlay() { const g = this.gear(); return (g.stock[g.ball] || 0) > 0 ? g.ball : null; },
    /** A ball was hit (hand play): wear it, or lose it to water / OB. */
    ballShot(sim, shot) {
      const g = this.gear(), b = this.ballInPlay(); if (!b) return;
      const lost = sim.result === "water" || sim.result === "oob";
      g.wear[b] = (g.wear[b] || 0) + (shot && shot.putt ? 0.3 : 1);
      if (lost || g.wear[b] >= D.GEAR.ballLife) { g.stock[b]--; g.wear[b] = 0; this.ballLow(b, lost); }
    },
    /** Simulated golf uses balls too (about 4 swings a hole, the odd one lost). */
    ballSimHoles(n) {
      const g = this.gear(), b = this.ballInPlay(); if (!b || !n) return;
      g.wear[b] = (g.wear[b] || 0) + n * 3.5;
      let lostN = 0; for (let k = 0; k < n; k++) if (rnd() < 0.025) lostN++;
      while (g.wear[b] >= D.GEAR.ballLife) { g.wear[b] -= D.GEAR.ballLife; lostN++; }
      if (lostN) { g.stock[b] = Math.max(0, g.stock[b] - lostN); this.ballLow(b); }
    },
    ballLow(b, lost) {
      const g = this.gear(), n = g.stock[b] || 0, nm = (D.GEAR.balls.find((x) => x[0] === b) || [0, "ball"])[1];
      if (lost && Golf.Game.state.career) Golf.UI.toast(`Ball lost — ${n} ${nm}${n === 1 ? "" : "s"} left`, 1800);
      if (n === 0) { const alt = Object.keys(g.stock).find((k) => g.stock[k] > 0); if (alt) { g.ball = alt; const an = D.GEAR.balls.find((x) => x[0] === alt)[1]; this.news(`Out of ${nm}s`, `Switched to your ${an}s. Restock in the Pro Shop.`, "sponsor"); if (Golf.Game.state.career) Golf.UI.toast(`Out of ${nm}s — switching to ${an}s`, 2400); return; } }
      if (n === 0) { this.news(`Out of ${nm}s`, "You're playing scuffed generic balls until you restock in the Pro Shop.", "sponsor"); if (Golf.Game.state.career) Golf.UI.toast(`Out of ${nm}s! Generic ball until you restock`, 2600); }
    },
    /** The physical equipment for a club (v24): head archetype ("look"), fittings, level, and the ball in play. */
    equipSpec(club) {
      const g = this.gear(), cat = this.gearCat(club), fam = this.slotFam(cat), mid = g.use[cat] || "stk";
      const row = (D.GEAR.models[fam] || []).find((m) => m[0] === mid) || (D.GEAR.models[fam] || [])[0] || [];
      const cons = g.consActive ? (D.GEAR.consumables.find((x) => x[0] === g.consActive) || [0, 0, 0, {}])[3] : {};
      return { slot: cat, model: mid, look: row[6] || "stk", fittings: ((g.fit[cat] || {})[mid] || []).slice(), level: (g.own[cat] || {})[mid] || 1,
        ball: this.ballInPlay() || "generic", ballAdj: { cd: cons.speed ? 1 - cons.speed * 3 : 1, coverEta: cons.spin ? 1 + cons.spin * 0.6 : 1 } };
    },
    /** Attribute, pressure and consumable effects on a shot (career only). Equipment is physical: see equipSpec(). */
    mods(club) {
      const st = this.st, a = this.eff ? this.eff() : st.attrs, g = this.gear(), cat = this.gearCat(club);
      const cons = g.consActive ? (D.GEAR.consumables.find((x) => x[0] === g.consActive) || [0, 0, 0, {}])[3] : {};
      const fam = this.slotFam(cat), wood = fam === "driver" || fam === "woods" || fam === "hybrids", wedge = fam === "wedges";
      const P = Golf.Game.state.pressure || 0;
      const skill = wood ? 1 - (a.acc - 75) * 0.012 : wedge ? 1 - (a.sg - 75) * 0.011 : 1 - (a.app - 75) * 0.012;
      return {
        speed: 1 + (wood ? (a.drive - 75) * 0.0022 : (a.drive - 75) * 0.0009) + (st.protoWk && st.protoWk.wk === st.year * 100 + st.week && club.id === "D" ? (st.protoWk.good ? 0.02 : -0.015) : 0),
        disp: U.clamp(skill, 0.5, 1.5),
        spin: 1,
        forg: U.clamp(cons.forg || 0, 0, 0.3),
        putt: U.clamp(1 - (a.putt - 75) * 0.012, 0.5, 1.5),
        spinless: 0.4 * P,
        tempoWobble: 0.24 * P,
      };
    },

    // ================================================================== finishing an event
    finishEvent() {
      const ev = this.ev, st = this.st, W = st.world, b = this.board();
      const made = b.filter((r) => !r.mc);
      // playoff for a tie at the top: sim it (or the player, if involved, wins/loses on a coin weighted by rating)
      const top = made.filter((r) => r.tot === made[0].tot);
      if (top.length > 1 && top.some((r) => r.me) && !ev.playoffWinner && ev.kind !== "qschool") { this.showPlayoff(top); return; }
      if (top.length > 1) {
        const winner = ev.playoffWinner ? top.find((r) => r.id === ev.playoffWinner) || top[0] : top.slice().sort((x, y) => (this.mRound(W[x.id], ev) + gauss()) - (this.mRound(W[y.id], ev) + gauss()))[0];
        made.splice(made.indexOf(winner), 1); made.unshift(winner);
        ev.playoff = top.map((r) => r.id);
      }
      const pay = ev.tour === "liv" ? made.map((r, i) => Math.round(ev.purse * (i === 0 ? 0.16 : Math.max(0.0048, 0.09 * Math.exp(-i / 7))))) : this.payouts(made, ev.purse);
      const res = { year: st.year, week: st.week, name: ev.name, course: ev.course, kind: ev.kind, key: ev.key, tour: ev.tour, rows: [] };
      // your week in numbers (for challenges / records)
      const my = { birdies: 0, bogeyFree: 0, best: null, rounds: 0 };
      for (const Rd of ev.R) { const S = Rd && Rd.me; if (!S || S.some((x) => x == null)) continue; my.rounds++; let bog = 0, tot = 0;
        S.forEach((s, i) => { tot += s; if (s < ev.pars[i]) my.birdies++; if (s > ev.pars[i]) bog++; }); if (!bog) my.bogeyFree++; if (my.best == null || tot < my.best) my.best = tot; }
      res.my = my;
      made.forEach((r, i) => {
        const pos = i === 0 ? 1 : (made[i - 1].tot === r.tot && i > 1 ? res.rows[i - 1].pos : i + 1);
        res.rows.push({ id: r.id, pos, tot: r.tot, money: pay[i] });
      });
      b.filter((r) => r.mc).forEach((r) => res.rows.push({ id: r.id, pos: "MC", tot: r.tot, money: 0 }));
      const mine = res.rows.find((r) => r.id === "me");
      if (ev.kind === "qschool") { st.event = null; this.ev = null; this.qResult(ev, res, mine); return; }
      if (ev.tour === "college") res.teams = this.teamBoard(b);
      this.applyResults(res, ev);
      if (ev.tour === "college") this.collegeAfterEvent(ev, res, mine);
      st.event = null; this.ev = null;
      this.afterWeek(res, mine);
    },
    payouts(rows, purse) {
      const out = [];
      for (let i = 0; i < rows.length;) {
        let j = i; while (j + 1 < rows.length && rows[j + 1].tot === rows[i].tot && i > 0) j++;
        let s = 0; for (let k = i; k <= j; k++) s += D.PAYOUT[k] || 0.0021;
        for (let k = i; k <= j; k++) out[k] = Math.round(purse * s / (j - i + 1));
        i = j + 1;
      }
      return out;
    },
    applyResults(res, ev) {
      const st = this.st, W = st.world, n = res.rows.length;
      let spMul = ev.kind === "major" ? 1.5 : ev.kind === "playoff" ? 4 : ev.kind === "flagship" ? 1.5 : ev.kind === "sig" ? 1.4 : ev.kind === "fall" ? 0.8 : 1;
      const ptsTour = ev.tour;
      if (ptsTour && !st.season.pts[ptsTour]) st.season.pts[ptsTour] = {};
      if (ev.tour === "college") {   // PGA Tour U points: stronger fields and the NCAAs are worth more
        const avg = res.rows.reduce((a, r) => a + (W[r.id] ? (r.id === "me" ? this.ovr() : W[r.id].ovr) : 0), 0) / res.rows.length;
        spMul = U.clamp(0.5 + (avg - 62) / 14, 0.45, 1.3) * (ev.kind === "ncaa" ? 2.2 : ev.kind === "regional" ? 1.4 : ev.kind === "conf" ? 1.2 : 1);
      }
      for (const r of res.rows) {
        const p = W[r.id]; if (!p) continue;
        if (r.pos !== "MC") {
          const pos = r.pos;
          p.pts += ev.owgr * (pos === 1 ? 1 : 0.62 * Math.pow(Math.max(0, 1 - (pos - 1) / (n * 0.55)), 2));
          if (ptsTour) st.season.pts[ptsTour][r.id] = (st.season.pts[ptsTour][r.id] || 0) + (D.POINTS[pos - 1] || Math.max(3, 30 - pos * 0.3)) * spMul;
          if (pos === 1) { p.wins++; if (ev.kind === "major") p.majors++; if (ev.tour === "pga") st.season.winners.push(r.id);
            if (ptsTour) { const sw = (st.season.wins = st.season.wins || {}); sw[ptsTour] = sw[ptsTour] || {}; sw[ptsTour][r.id] = (sw[ptsTour][r.id] || 0) + 1; } }
        }
        // form: how they did against their own expectation
        if (!p.me) { const exp = this.mRound(p, ev) * 4, act = r.tot; p.form = U.clamp(p.form * 0.6 + (exp - act) * 0.08, -3, 3); }
      }
      res.winner = res.rows[0].id;
      st.season.results.push({ ...res, rows: res.rows.slice(0, 40) });
      if (st.season.results.length > 90) st.season.results.splice(Math.max(0, st.season.results.findIndex((r) => r.tour !== st.tour)), 1);
    },
    /** Quick sim of an event the player isn't in (other tours / weeks off). */
    simQuick(e) {
      const ev = { ...e, pars: COURSES[ci(e.course)].holes.map((h) => h.par) };
      const W = this.st.world, ids = this.fieldFor(e).filter((id) => id !== "me");
      const rows = ids.map((id) => { const m = this.mRound(W[id], ev); const r = [0, 1, 2, 3].map(() => Math.round(m + gauss() * 2.9)); return { id, r }; });
      const cutTop = e.noCut ? 999 : e.tour === "pga" ? 50 : this.tourOf(e.tour).cutTop;
      rows.forEach((x) => (x.t2 = x.r[0] + x.r[1]));
      rows.sort((a, b) => a.t2 - b.t2);
      const line = rows[Math.min(cutTop, rows.length) - 1].t2;
      const made = rows.filter((x) => x.t2 <= line).map((x) => ({ id: x.id, tot: x.r.reduce((a, b) => a + b, 0) })).sort((a, b) => a.tot - b.tot);
      const pay = this.payouts(made, e.purse);
      const res = { year: this.st.year, week: this.st.week, name: e.name, course: e.course, kind: e.kind, tour: e.tour, rows: made.map((r, i) => ({ id: r.id, pos: i + 1, tot: r.tot, money: pay[i] })) };
      this.applyResults(res, { ...e, pars: ev.pars });
      return res;
    },

    afterWeek(res, mine) {
      const st = this.st, W = st.world;
      // the other tours this week
      for (const t of ["pga", "kft", "mini"].concat(st.tour === "college" ? ["college"] : [], st.tour === "liv" ? ["liv"] : [])) if (!res || res.tour !== t) {
        const e = { ...st.season.ev[t][st.week], tour: t };
        if (e.kind === "off" || (t === "college" && e.kind === "ncaamp")) continue;
        this.simQuick(e);
      }
      // world ranking decay
      for (const p of Object.values(W)) p.pts *= 0.975;
      let exp = this.expenses();
      const livPay = this.livPay(), inc = this.sponsorIncome() + livPay.amount + this.assetFx("income"), won = mine ? mine.money : 0;
      if (this.ballSponsor()) { const g = this.gear(); g.stock[g.ball] = Math.min(96, (g.stock[g.ball] || 0) + 24); }
      const cut = Math.round(won * ((D.STAFF.caddie.tiers[st.staff.caddie] || [])[2] || 0));   // the caddie's percentage
      exp += cut;
      if (this.gear().consActive && mine) this.gear().consActive = null;   // consumable balls last one event
      let bal = st.money + inc + won - exp;
      const lines = [];
      // never below zero: staff you can't pay walk, and the family covers any travel shortfall
      while (bal < 0) {
        const k = ["coach", "pcoach", "caddie", "manager", "social"].filter((s) => st.staff[s] > 0).sort((a, b) => D.STAFF[b].tiers[st.staff[b]][1] - D.STAFF[a].tiers[st.staff[a]][1])[0];
        if (!k) break;
        const sal = D.STAFF[k].tiers[st.staff[k]][1];
        bal += sal; exp -= sal; lines.push(`⚠ Couldn't make payroll — your ${D.STAFF[k].name.toLowerCase()} (${D.STAFF[k].tiers[st.staff[k]][0]}) left.`);
        this.news(`${D.STAFF[k].name} parts ways with ${st.name}`, "Money ran out for wages.", "press");
        st.staff[k] = 0; if (st.crew) st.crew[k] = null;
      }
      if (bal < 0) { lines.push("Family covered this week's travel."); exp += bal; bal = 0; }
      st.money = bal;
      let xp = 14;
      if (mine) {
        const S = st.stats, pos = mine.pos;
        S.events++; S.cutsPlayed += res.kind === "playoff" || res.kind === "sig" || res.tour === "liv" ? 0 : 1;
        S.earnings += mine.money;
        if (pos !== "MC") { S.cuts++; xp += 20 + Math.max(0, 60 - pos) * 0.9; if (pos <= 10) S.top10++; if (S.best == null || pos < S.best) S.best = pos; }
        if (res.my && res.my.best != null && (S.lowRound == null || res.my.best < S.lowRound)) S.lowRound = res.my.best;
        if (pos === 1) {
          S.wins++; xp += 40;
          if (res.tour === "pga") S.pgaWins = (S.pgaWins || 0) + 1;
          const prev = st.history[st.history.length - 1];
          if (prev && prev.pos === 1 && prev.year === st.year && prev.week === st.week - 1) S.b2b = (S.b2b || 0) + 1;
          if (res.kind === "major") {
            S.majors++; S.majorSet = S.majorSet || {}; if (res.key) S.majorSet[res.key] = 1;
            if (st.age < 22) S.youngMajor = 1;
            const second = res.rows.find((r) => r.id !== "me" && r.pos !== "MC"); if (second) S.bestMajorMargin = Math.max(S.bestMajorMargin || 0, second.tot - mine.tot);
          }
          st.trophies.push({ year: st.year, name: res.name, course: res.course, kind: res.kind, tour: res.tour, tot: mine.tot });
          this.news(`${st.name} wins the ${res.name}!`, `${st.name} closed it out at ${tp(mine.tot)} for ${res.kind === "major" ? "a first major title" : "the title"} and ${money(mine.money)}.${res.kind === "major" ? " A career-defining week." : ""}`, "win");
          this.press(`"I've worked my whole life for this. Thanks to my team, my family and everyone who believed in me."`);
        } else if (pos !== "MC" && pos <= 10) this.news(`${st.name} ${ord(pos)} at the ${res.name}`, `A ${tp(mine.tot)} week earns ${money(mine.money)} and ${Math.round(this.lastPts(res) || 0)} points.`, "result");
        else if (pos === "MC") this.news(`Missed cut for ${st.name}`, `${st.name} misses the weekend at the ${res.name}. "Back to work this week."`, "result");
        st.history.push({ year: st.year, week: st.week, name: res.name, pos, tot: mine.tot, money: mine.money, kind: res.kind, tour: res.tour });
        S.bestTop10Season = Math.max(S.bestTop10Season || 0, st.history.filter((h) => h.year === st.year && h.kind !== "team" && h.pos !== "MC" && h.pos <= 10).length);
        lines.push(...this.weeklyResult(res, mine));
        lines.push(...this.sponsorBonuses(res, mine));
        if (st.history.length > 300) st.history.shift();
        this.rivalryCheck(res);
        lines.push(`Finish: <b>${pos === "MC" ? "Missed cut" : ord(pos)}</b> · ${money(mine.money)}`);
      } else if (res) lines.push(`You weren't in the field for the ${res.name}.`);
      if (res && res.winner !== "me" && W[res.winner]) { const w = W[res.winner]; this.news(`${w.name} wins the ${res.name}`, `${w.name} finished at ${tp(res.rows[0].tot)}.${res.kind === "major" ? " Another major name on the list." : ""}`, "tour"); }
      this.storylines(res);
      this.grow(xp, st.drillBonus || 0); st.drillBonus = 0;
      for (const k in st.boosts || {}) if (--st.boosts[k].left <= 0) delete st.boosts[k];   // arcade growth boosts wear off
      if (st.tour === "college") this.nilOffers(mine); else this.sponsorOffers(mine);
      this.pressRelease(mine, res);
      this.livCheck(mine);
      lines.push(`${st.tour === "college" ? "NIL" : "Sponsors"} +${money(inc - livPay.amount)}${livPay.amount ? ` · LIV salary +${money(livPay.amount)} (performance x${livPay.f})` : ""} · Staff, training & travel -${money(exp)}${cut ? ` (incl. caddie's cut ${money(cut)})` : ""}`);
      const rk = this.owgrRank(); if (rk === 1) st.stats.weeksNo1 = (st.stats.weeksNo1 || 0) + 1; st.stats.bestRank = Math.min(st.stats.bestRank || 9999, rk);
      lines.push(...this.checkGoals());
      st.weekly = null;
      const gradNow = st.tour === "college" && (st.season.ev.college[st.week] || {}).kind === "ncaamp";
      st.week++;
      if (gradNow) lines.push(...this.graduateMid());
      if (st.week >= D.WEEKS) { this.quiet = null; this.save(); this.endSeason(lines); return; }
      this.save();
      if (this.quiet) { this.quiet.push({ wk: st.week, res, lines }); return; }
      this.showWeekSummary(res, mine, lines);
    },
    nextEventName() {
      const st = this.st, L = st.season.ev[st.tour] || [];
      for (let i = st.week + 1; i < L.length; i++) if (L[i] && L[i].kind !== "off") return `${L[i].name} (week ${i + 1})`;
      return "season's end";
    },
    simAheadBtn() {
      const st = this.st; if (st.tour === "college" || this.ev) return "";
      return `<button class="hbtn" id="crSimA"><b>Sim to my next event</b><small>Skips weeks you're not playing</small></button><button class="hbtn" id="crSimM"><b>Sim to next big event</b><small>Major, Signature, PLAYERS or Playoffs</small></button>`;
    },
    /** Fast-forward: sims weeks (you skip them) until the next event you're in ("event") or the next big one ("big"). */
    simAhead(mode) {
      const st = this.st, log = (this.quiet = []);
      const stop = () => {
        if (st.week >= D.WEEKS || st.qPending || this.ev) return true;
        const e = this.curEvent(); if (!e || e.kind === "off") return false;
        if (mode === "big") return ["major", "sig", "flagship", "playoff"].includes(e.kind) && this.fieldFor(e).includes("me");
        return this.fieldFor(e).includes("me");
      };
      let n = 0, startYear = st.year;
      do { this.afterWeek(null, null); n++; } while (this.quiet && st.year === startYear && st.week < D.WEEKS && !stop() && n < 40);
      this.quiet = null;
      if (st.year !== startYear || st.week >= D.WEEKS) return;   // the season ended — its own summary is up
      const W = st.world, rows = log.filter((x) => x.res).map((x) => `<tr><td>${x.wk}</td><td>${esc(x.res.name)}</td><td>${esc(x.res.winner === "me" ? st.name : (W[x.res.winner] || {}).name || "")}</td></tr>`).join("");
      Golf.UI.modal(`<h2>${n} week${n > 1 ? "s" : ""} simulated</h2><table class="crTbl"><tr><th>Wk</th><th>Event</th><th>Winner</th></tr>${rows}</table><div class="btns"><button class="btn" id="crOk">Continue</button></div>`, true);
      $("crOk").onclick = () => this.showHub();
    },
    lastPts(res) { const pts = this.st.season.pts[res.tour] || {}; return pts.me; },
    expenses() {
      const st = this.st; let s = 0;
      const wk = 14 / D.WEEKS;   // salaries were priced for a 14-week season: same yearly total over the full calendar
      for (const k of ["coach", "pcoach", "caddie", "manager", "social"]) s += (this.staffSalary && this.team()[k] ? this.staffSalary(k) : (D.STAFF[k].tiers[st.staff[k] || 0] || [0, 0])[1]) * wk;
      s += (D.GEAR.intensity[st.intensity || "standard"] || [0, 0])[1] * wk;
      s += this.travelling() ? this.lifeCost() : this.lifeCost(true);
      s += this.ownCosts();
      return Math.round(s);
    },
    sponsorIncome() { const st = this.st; return st.tour === "college" ? (st.nil || []).reduce((a, s) => a + s.amount / D.WEEKS, 0) : st.sponsors.reduce((a, s) => a + s.amount / D.WEEKS, 0); },
    /** Travel & lifestyle: weekly cost (bigger for Hawaii / Scotland trips) and rest points. */
    life() { const st = this.st; st.life = st.life || { travel: 1, lodging: 1, extras: [], owned: [] }; return st.life; },
    /** Are you on the road this week (playing an event)? Off weeks only cost the weekly extras. */
    travelling() { const e = this.st.week < D.WEEKS ? this.curEventSafe() : null; return !!(e && e.kind !== "off" && e.course && (this.st.tour === "college" || this.fieldForSafe(e))); },
    fieldForSafe(e) { try { return this.fieldFor(e).includes("me"); } catch (x) { return true; } },
    lifeCost(homeOnly) {
      const st = this.st, L = D.LIFE, l = this.life(), base = L.base[st.tour] || [0, 0];
      if (homeOnly) return Math.round(l.extras.reduce((a, id) => a + (L.extras.find((q) => q[0] === id) || [0, 0, 0])[2], 0) * 0.5);
      const e = st.week < D.WEEKS ? this.curEventSafe() : null, far = e && ["kapalua", "waialae", "oldlinks", "carnoustie"].includes(e.course) ? 1.7 : 1;
      let t = l.owned.includes("jet") && l.travel === 3 ? 2000 : base[0] * L.travel[l.travel][1] * far;
      let h = l.owned.includes("rv") && l.lodging <= 1 && (st.tour === "mini" || st.tour === "kft") ? 200 : base[1] * L.lodging[l.lodging][1];
      const x = l.extras.reduce((a, id) => a + (L.extras.find((q) => q[0] === id) || [0, 0, 0])[2], 0);
      return Math.round(t + h + x);
    },
    curEventSafe() { try { return this.curEvent(); } catch (e) { return null; } },
    restPts() {
      const l = this.life(), L = D.LIFE, ex = l.extras.reduce((a, id) => a + ((L.extras.find((q) => q[0] === id) || [])[3] || 0), 0);
      const rb = this.st.restBonus && this.st.restBonus.wk === this.st.year * 100 + this.st.week ? this.st.restBonus.v : 0;
      if (!this.travelling()) return 3 + ex + this.assetFx("homeRest") + rb;   // at home
      return L.travel[l.travel][2] + L.lodging[l.lodging][2] + ex + rb;
    },
    /** Summed effect k of everything you own (assets) and the specialists you employ. */
    assetFx(k) {
      const l = this.life(), L = D.LIFE; let s = 0;
      for (const id of l.owned) { const A = L.assets.find((x) => x[0] === id); if (A && A[5][k]) s += A[5][k]; }
      for (const id of l.extras) { const E = L.extras.find((x) => x[0] === id); if (E && E[4] && E[4][k]) s += E[4][k]; }
      return s;
    },
    ownCosts() { const l = this.life(); return l.owned.reduce((a, id) => a + ((D.LIFE.assets.find((x) => x[0] === id) || [])[3] || 0), 0); },
    /** NIL (college only — no sponsorships until you graduate). */
    nilOffers(mine) {
      const st = this.st, CT = D.COLLEGE_TIERS[st.college.tier];
      const boost = mine && mine.pos === 1 ? 3 : mine && mine.pos !== "MC" && mine.pos <= 5 ? 1.8 : 1;
      if (st.offers.length >= 2 || rnd() > 0.12 * boost * (1.4 - st.college.tier * 0.15)) return;
      const have = new Set(st.nil.map((n) => n.name).concat(st.offers.map((o) => o.name)));
      const b = shuffle(D.NIL_BRANDS).find(([n]) => !have.has(n)); if (!b) return;
      const amount = Math.round(CT.nil * 0.35 * b[1] * boost * (1 + 0.3 * st.staff.manager) / 500) * 500;
      st.offers.push({ nil: true, name: b[0], amount, years: 1 });
      this.news(`NIL offer: ${b[0]}`, `${b[0]} offers ${st.name} an NIL deal worth ${money(amount)} this season. (NIL tab)`, "sponsor");
    },
    /** College: NCAA regional advancement, NCAA titles, match play qualification. */
    collegeAfterEvent(ev, res, mine) {
      const st = this.st, C = st.college, tb = res.teams || [], my = tb.find((t) => t.mine);
      if (my) st.history.push({ year: st.year, week: st.week, name: ev.name + " (team)", pos: my.pos, tot: my.tot, money: 0, kind: "team" });
      if (ev.kind === "regional") {
        C.teamAdv = !!(my && my.pos <= 5);
        const advIds = new Set(tb.slice(0, 5).flatMap((t) => ev.teams[t.school]));
        const indiv = res.rows.filter((r) => r.pos !== "MC" && !advIds.has(r.id))[0];
        C.indivAdv = !C.teamAdv && indiv && indiv.id === "me";
        const others = Object.keys(this.collegeSchools()).filter((s) => !tb.slice(0, 5).some((t) => t.school === s) && s !== C.school);
        const tierOf = (s) => (D.COLLEGES.find((x) => x[0] === s) || [s, 3])[1];
        C.ncaaTeams = tb.slice(0, 5).map((t) => t.school).concat(others.sort((a, b) => tierOf(a) + rnd() * 1.5 - tierOf(b) - rnd() * 1.5).slice(0, 25));
        this.news(C.teamAdv ? `${C.school} advance to the NCAA Championship` : C.indivAdv ? `${st.name} advances as an individual` : `${C.school}'s season ends at regionals`, C.teamAdv || C.indivAdv ? "On to the national championship." : "The team finished outside the top five.", "result");
      }
      if (ev.kind === "ncaa") {
        if (mine && mine.pos === 1) {
          st.exempt = { year: st.year + 1, keys: ["masters", "usopen"] };
          st.trophies.push({ year: st.year, name: "NCAA Individual Championship", course: ev.course, kind: "major", tour: "college", tot: mine.tot });
          this.news(`${st.name} wins the NCAA individual title!`, "The national champion earns invitations to next year's Masters and U.S. Open — tour card or not.", "win");
        }
        C.mpTeams = tb.slice(0, 8).map((t) => t.school);
        C.mp = C.mpTeams.includes(C.school) ? { round: 0, alive: true, log: [] } : null;
        if (C.mp) this.news(`${C.school} make the match play bracket`, `Seeded ${C.mpTeams.indexOf(C.school) + 1} of 8.`, "result");
      }
    },
    collegeSchools() { const s = {}; for (const p of Object.values(this.st.world)) if (p.school && p.tour === "college") (s[p.school] = s[p.school] || []).push(p.id); return s; },

    trainMul(k) {   // training aids + weekly intensity
      const st = this.st, aids = st.aids || [];
      let m = 1;
      for (const id of aids) { const A = D.GEAR.aids.find((x) => x[0] === id); if (A) m += (A[3][k] || 0) + (A[3].all || 0); }
      return m + this.assetFx(k);
    },
    grow(xp, focusBonus = 0) {
      const st = this.st, a = st.attrs, mul = st.growth * 0.6;   // a long career: growth is earned (slower since the difficulty pass)
      const coachMul = (k) => 1 + 0.35 * (k === "putt" ? st.staff.pcoach || 0 : k === "comp" ? 0 : st.staff.coach || 0);
      const potB = this.potBonus ? this.potBonus() : 0;
      const I = D.GEAR.intensity[st.intensity || "standard"] || D.GEAR.intensity.standard;
      xp *= mul * (1 + 0.03 * (this.restPts() - 2)) * this.ageGrowth() * (1 + this.assetFx("growth"));
      const keys = ["drive", "acc", "app", "sg", "putt", "comp"];
      for (const k of keys) {
        const bst = 1 + (((st.boosts || {})[k] || {}).pct || 0);   // arcade medal boost
        const share = (k === st.focus ? 0.5 * I[2] + focusBonus : 0.1) * this.trainMul(k) * coachMul(k) * bst * (k === "drive" ? 0.4 : 1);   // power comes from the gym
        const gain = (share * xp * 2) / (10 + Math.max(0, a[k] - 60) * 1.2) / 10;
        const cap = k === "comp" ? 99 : st.potential + potB;
        a[k] = Math.min(cap, +(a[k] + gain * (a[k] > cap - 4 ? 0.4 : 1)).toFixed(2));
      }
      st.world.me.ovr = Math.round(this.ovr());
    },

    /** Young players improve fastest; growth tapers in your 30s and stops after ~37. */
    ageGrowth() { const a = this.st.age; return a <= 21 ? 1.2 : a <= 26 ? 1.05 : a <= 31 ? 0.9 : a <= 34 ? 0.7 : a <= 37 ? 0.45 : 0.25; },
    /** Ratings dip from the late 30s: power and putting first, experience (composure) holds. Returns a news line or null. */
    ageDecline() {
      const st = this.st, a = st.attrs, age = st.age; if (age < 36) return null;
      const k = Math.min(3.5, 0.55 + (age - 36) * 0.35);
      a.drive -= k * 1.3; a.putt -= k * 0.9; a.acc -= k * 0.5; a.app -= k * 0.7; a.sg -= k * 0.5; a.comp = Math.min(99, a.comp + 0.4);
      for (const x in a) a[x] = +Math.max(40, a[x]).toFixed(2);
      st.world.me.ovr = Math.round(this.ovr());
      return `Age ${age}: ratings slip (power −${(k * 1.3).toFixed(1)}, putting −${(k * 0.9).toFixed(1)}). Experience keeps your composure sharp.`;
    },
    // ================================================================== story
    news(title, body, type = "tour") { this.st.news.unshift({ y: this.st.year, w: this.st.week, title, body, type }); if (this.st.news.length > 80) this.st.news.length = 80; },
    press(quote) { this.news(`Press release: Team ${this.st.name}`, quote, "press"); },
    rivalryCheck(res) {
      const st = this.st, mine = res.rows.find((r) => r.id === "me"); if (!mine) return;
      const P = (r) => (r.pos === "MC" ? 999 : r.pos);
      for (const [id, R] of Object.entries(st.rivals)) {
        if (!R.on) continue; const r = res.rows.find((x) => x.id === id); if (!r || !st.world[id]) continue;
        if (P(r) < P(mine)) R.l++; else if (P(r) > P(mine)) R.w++;
        if ((P(r) <= 10 || P(mine) <= 10) && rnd() < 0.6) this.news(`${P(r) < P(mine) ? st.world[id].name + " edges " + st.name : st.name + " beats " + st.world[id].name}`, `Rivalry head-to-head now ${R.w}-${R.l} (${st.name} first).`, "rival");
      }
      if (mine.pos === "MC" || mine.pos > 20) return;
      for (const r of res.rows) {
        if (r.id === "me" || r.pos === "MC" || !st.world[r.id] || !st.world[r.id].real) continue;
        if (Math.abs(r.pos - mine.pos) <= 3) {
          const R = st.rivals[r.id] = st.rivals[r.id] || { heat: 0, w: 0, l: 0, on: false };
          if (R.on) continue;
          R.heat++;
          if (R.heat >= 2 && Object.values(st.rivals).filter((x) => x.on).length < 4) {
            R.on = true; R.w = r.pos > mine.pos ? 1 : 0; R.l = r.pos < mine.pos ? 1 : 0;
            this.news(`A rivalry is born: ${st.name} vs ${st.world[r.id].name}`, `They've traded blows near the top of leaderboards.`, "rival");
          }
        }
      }
    },
    storylines(res) {
      if (!res) return;
      const W = this.st.world, top5 = res.rows.slice(0, 5).map((r) => r.id);
      for (const [a, b] of D.RIVALS) if (top5.includes(a) && top5.includes(b) && W[a] && W[b]) {
        const ra = res.rows.find((r) => r.id === a).pos, rb = res.rows.find((r) => r.id === b).pos;
        this.news(`${W[ra < rb ? a : b].name} gets the better of ${W[ra < rb ? b : a].name}`, `The rivalry renewed at the ${res.name}: ${ord(Math.min(ra, rb))} vs ${ord(Math.max(ra, rb))}.`, "rival");
      }
    },
    /** This season's obligation counters. */
    obl() { const st = this.st; if (!st.obl || st.obl.year !== st.year) st.obl = { year: st.year, events: 0, top10: 0, cuts: 0, appear: 0, wins: 0 }; return st.obl; },
    reqText(r) { return r ? { events: `Play ${r[1]} events`, top10: `${r[1]} top-10${r[1] > 1 ? "s" : ""}`, cuts: `Make ${r[1]} cuts`, appear: `${r[1]} sponsor appearances (off weeks)` }[r[0]] : ""; },
    /** Bonuses after an event you played; returns summary lines. */
    sponsorBonuses(res, mine) {
      const st = this.st, o = this.obl(), out = []; if (!mine || st.tour === "college") return out;
      o.events++; if (mine.pos !== "MC") o.cuts++; if (mine.pos !== "MC" && mine.pos <= 10) o.top10++; if (mine.pos === 1) o.wins++;
      let b = 0;
      for (const s of st.sponsors) { if (!s.bonus) continue; if (mine.pos === 1) b += res.kind === "major" ? s.bonus.major : s.bonus.win; else if (mine.pos !== "MC" && mine.pos <= 10) b += s.bonus.top10; }
      if (b) { st.money += b; out.push(`Sponsor bonuses: <b>+${money(b)}</b>`); }
      return out;
    },
    /** End of season: sponsor obligations (fine + contract cut if missed) and tour rules (PGA Tour 15-event minimum). */
    obligationsReview() {
      const st = this.st, o = this.obl(), out = [];
      for (const s of st.sponsors.slice()) {
        if (!s.req) continue;
        const have = o[s.req[0]] || 0, nm = (D.SPONSORS.find((x) => x.id === s.id) || { name: s.id }).name;
        if (have >= s.req[1]) { out.push(`✓ ${esc(nm)}: ${this.reqText(s.req)} (${have})`); continue; }
        const fine = Math.round(s.amount * 0.25 / 1000) * 1000; st.money -= fine; s.years = Math.min(s.years, 1); s.amount = Math.round(s.amount * 0.8 / 1000) * 1000;
        out.push(`✗ ${esc(nm)}: missed "${this.reqText(s.req)}" (${have}/${s.req[1]}) — fined ${money(fine)}, deal cut 20% and not renewed`);
        this.news(`${nm} unhappy with ${st.name}`, `Contract obligations missed: ${this.reqText(s.req)}. Fine and a pay cut.`, "sponsor");
      }
      if (st.tour === "pga" && o.events < 15 && st.cardSafe !== st.year) { st.money -= 100000; out.push(`✗ PGA Tour minimum is 15 events (you played ${o.events}) — $100,000 fine`); }
      return out;
    },
    prestige() { const st = this.st, t = this.tourOf(st.tour); return (t ? t.tier : 2) + (this.owgrRank() <= 50 ? 1 : 0) + Math.min(2, st.stats.wins * 0.5) + st.stats.majors; },
    sponsorOffers(mine) {
      const st = this.st, pr = this.prestige(), cats = new Set(st.sponsors.map((s) => s.cat).concat(st.offers.map((o) => o.cat)));
      if (st.tour === "college") return;
      const boost = mine && mine.pos === 1 ? 2.5 : mine && mine.pos !== "MC" && mine.pos <= 10 ? 1.5 : 1;
      const phenom = st.path === "phenom", hype = phenom ? 1.8 : 1, payMul = phenom ? 1.5 : 1;   // the teenage phenom is marketable
      for (const s of shuffle(D.SPONSORS)) {
        if (cats.has(s.cat) || pr < s.need - (phenom ? 1 : 0)) continue;
        const I = this.img ? this.img() : { followers: 5000, persona: 0 };
        const fans = this.assetFx("fans") + (st.staff.social || 0) * 1.5 + U.clamp(Math.log10(Math.max(10, I.followers)) - 4, -1, 3) + (I.persona < -40 ? -1.5 : I.persona > 40 ? 1 : 0);
        if (rnd() < 0.07 * boost * hype * (1 + 0.5 * st.staff.manager) * (1 + 0.1 * fans)) {
          const amount = Math.round(s.base * (0.6 + Math.max(0, pr) * 0.35) * payMul * (1 + 0.3 * st.staff.manager) * (1 + 0.04 * fans) * this.diffCfg().money / 1000) * 1000;
          const reqs = [["events", st.tour === "pga" ? 18 : 14], ["top10", Math.max(1, Math.min(6, Math.round(pr)))], ["cuts", st.tour === "pga" ? 12 : 9], ["appear", 3]];
          const req = pick(reqs);
          st.offers.push({ id: s.id, cat: s.cat, amount, years: 2, req, bonus: { win: Math.round(amount * 0.2 / 1000) * 1000, major: Math.round(amount * 0.5 / 1000) * 1000, top10: Math.round(amount * 0.03 / 100) * 100 } });
          this.news(`Sponsor offer: ${s.name}`, `${s.name} wants ${st.name} on board: ${money(amount)} a year for 2 years, with win & top-10 bonuses. (Sponsors tab)`, "sponsor");
          cats.add(s.cat);
          break;
        }
      }
    },

    /** Occasional press releases and storylines between events. */
    pressRelease(mine, res) {
      const st = this.st, n = st.name.split(" ").slice(-1)[0];
      if (rnd() > 0.28) return;
      const form = st.history.slice(-3).filter((h) => h.pos !== "MC" && h.pos <= 10).length;
      const gear = this.gear(), irons = (D.GEAR.models.irons.find((m) => m[0] === gear.use.irons) || [])[1];
      const opts = [
        [`${st.name} at the pre-tournament presser`, form >= 2 ? `"I'm swinging it as well as I ever have. The confidence is there." ${n} has ${form} top-10s in the last three starts.` : `"It's a long season. I'm just trying to stay patient and trust the work."`],
        [`Inside the bag: ${st.name}`, `${n} is gaming ${irons ? irons.toLowerCase() : "a new set of irons"} this week${gear.ball ? ` and a ${(D.GEAR.balls.find((b) => b[0] === gear.ball) || [0, "new ball"])[1].toLowerCase()}` : ""}.`],
        [`${st.name} hosts junior clinic`, `${n} spent Tuesday with local juniors before the event. "Somebody did this for me once."`],
        [`${st.name} on the practice range`, `Spotted working on ${({ drive: "speed training", acc: "start lines off the tee", app: "iron distance control", sg: "wedge trajectories", putt: "start-line drills on the putting green", comp: "pre-shot routine" })[st.focus]} with ${st.staff.coach ? "the coach" : "nobody but a bucket of balls"}.`],
        [`Charity pledge from ${st.name}`, `${n} will donate $1,000 per birdie this week to a children's hospital.`],
      ];
      const riv = Object.entries(st.rivals).filter(([, r]) => r.on);
      if (riv.length) { const [id, r] = pick(riv); opts.push([`${st.name} on ${st.world[id].name}`, `"We push each other. ${r.w >= r.l ? "I like where the head-to-head is." : "I owe him one."}" (${r.w}-${r.l})`]); }
      const [t, b] = pick(opts);
      this.news(t, b, "press");
    },
    /** LIV Golf recruiting: big signing bonus to leave the PGA Tour. */
    livCheck(mine) {
      const st = this.st;
      if (st.tour !== "pga" || st.livOffer || st.liv || rnd() > 0.05) return;
      const rk = this.owgrRank();
      if (rk > 60 && st.stats.wins < 1) return;
      const bonus = Math.round(U.clamp(160e6 * Math.exp(-rk / 14), 8e6, 220e6) * (1 + 0.5 * st.stats.majors) / 1e6) * 1e6;
      const team = pick(["Crushers GC", "Legion XIII", "Smash GC", "Fireballs GC", "Torque GC", "Stinger GC", "Majesticks GC", "RangeGoats GC", "4Aces GC", "HyFlyers GC", "Cleeks GC", "Ripper GC", "Southern Guards GC"]);
      st.livOffer = { bonus, team, years: 3, wk: st.week, year: st.year };
      this.news(`LIV Golf comes calling for ${st.name}`, `Reports: ${team} have offered a ${money(bonus)} signing bonus on a 3-year deal. 54-hole, no-cut events with $25M purses — but no PGA Tour membership. (This week tab)`, "sponsor");
    },
    acceptLiv() {
      const st = this.st, o = st.livOffer;
      st.liv = { team: o.team, years: o.years, bonus: o.bonus, salary: Math.round(U.clamp(o.bonus * 0.12, 2e6, 30e6) / 1e5) * 1e5 };
      st.money += o.bonus; st.stats.earnings += 0;
      st.tour = "liv"; st.world.me.tour = "liv"; st.livOffer = null;
      this.news(`${st.name} joins LIV Golf`, `Signs with ${o.team} for a reported ${money(o.bonus)}. "It was the right decision for my family."`, "press");
      this.save(); this.showHub();
    },
    declineLiv() {
      const st = this.st; st.livOffer = { ...st.livOffer, declined: true };
      this.news(`${st.name} turns down LIV`, `"I want to compete against the best, every week, on the PGA Tour."`, "press");
      this.save(); this.showHub();
    },
    /** LIV events: 54 players, 54 holes, no cut. Fills the field with generated players if needed. */
    livField() {
      const W = this.st.world;
      let ids = Object.values(W).filter((p) => p.tour === "liv" && !p.me).map((p) => p.id);
      for (let k = 0; ids.length < 53; k++) {
        const id = `gliv${k}`;
        if (!W[id]) W[id] = { id, name: `${pick(D.FIRST)} ${pick(D.LAST)}`, team: pick(["US", "EU", "INT"]), tour: "liv", ovr: Math.round(72 + rnd() * 8), form: 0, pts: 20, wins: 0, majors: 0 };
        if (!ids.includes(id)) ids.push(id);
      }
      return ids.slice(0, 53).concat(this.st.tour === "liv" ? ["me"] : []);
    },

    /** LIV weekly pay: guaranteed salary scaled by recent form (last 4 LIV events). */
    livPay() {
      const st = this.st; if (st.tour !== "liv" || !st.liv) return { amount: 0, f: 1 };
      const h = st.history.filter((x) => x.kind === "liv").slice(-4), avg = h.length ? h.reduce((a, x) => a + (x.pos === "MC" ? 54 : x.pos), 0) / h.length : 25;
      const f = avg <= 5 ? 1.5 : avg <= 10 ? 1.3 : avg <= 20 ? 1.1 : avg <= 35 ? 0.9 : 0.7;
      return { amount: Math.round((st.liv.salary || 0) / D.WEEKS * f), f };
    },
    // ---- goals / stat chasing
    goalVal(key) {
      const st = this.st, S = st.stats;
      return { proWins: S.wins, pgaWins: S.pgaWins || 0, majors: S.majors, slam: Object.keys(S.majorSet || {}).length, bestRank1: S.bestRank === 1 ? 1 : 0, weeksNo1: S.weeksNo1 || 0,
        earnM: S.earnings / 1e6, fedex: S.fedex || 0, top10Season: S.bestTop10Season || 0, lowRound62: S.lowRound != null && S.lowRound <= 62 ? 1 : 0, lowRound59: S.lowRound != null && S.lowRound <= 59 ? 1 : 0,
        aces: S.holeIn1, b2b: S.b2b || 0, cups: S.cups, youngMajor: S.youngMajor || 0, hof: st.hof ? 1 : 0, lowRound: S.lowRound, bestMajorMargin: S.bestMajorMargin || 0 }[key];
    },
    checkGoals() {
      const st = this.st, out = []; st.goalsDone = st.goalsDone || {};
      for (const [id, name, desc, key, target, reward] of D.GOALS) {
        if (st.goalsDone[id] || (this.goalVal(key) || 0) < target) continue;
        st.goalsDone[id] = st.year; st.money += reward;
        this.news(`Milestone: ${name}`, `${desc}. Sponsors pay a ${money(reward)} bonus.`, "award");
        out.push(`🏅 Goal complete: <b>${name}</b> (+${money(reward)})`);
      }
      return out;
    },
    // ---- weekly challenges
    weeklyList() {
      const st = this.st, key = st.year * 100 + st.week;
      if (!st.weekly || st.weekly.key !== key) {
        const hasRival = Object.values(st.rivals).some((r) => r.on), pool = D.WEEKLY.filter(([id]) => id !== "beatRival" || hasRival);
        st.weekly = { key, ids: shuffle(pool).slice(0, 3).map((x) => x[0]) };
      }
      return st.weekly.ids.map((id) => D.WEEKLY.find((x) => x[0] === id));
    },
    weeklyReward(mult) { const base = { mini: 1500, kft: 6000, pga: 30000, liv: 30000, college: 0, q: 0 }[this.st.tour] || 0; return Math.round(base * mult / 100) * 100; },
    weeklyResult(res, mine) {
      const st = this.st; if (!st.weekly || st.weekly.key !== st.year * 100 + st.week) return [];
      const my = res.my || {}, pos = mine.pos === "MC" ? 999 : mine.pos, out = [];
      const ok = {
        top10: pos <= 10, top25: pos <= 25, cut: pos < 999, win: pos === 1, birdies18: (my.birdies || 0) >= 18, round66: my.best != null && my.best <= 66,
        noBogeyRound: (my.bogeyFree || 0) > 0, under4: mine.tot <= -4,
        beatRival: Object.entries(st.rivals).some(([id, r]) => r.on && (() => { const x = res.rows.find((y) => y.id === id); return x && (x.pos === "MC" ? 999 : x.pos) > pos; })()),
      };
      for (const [id, txt, mult] of this.weeklyList()) {
        if (!ok[id]) { out.push(`✗ Challenge missed: ${txt}`); continue; }
        const r = this.weeklyReward(mult); st.money += r; st.drillBonus = (st.drillBonus || 0) + 0.08 * mult;
        st.stats.challenges = (st.stats.challenges || 0) + 1;
        out.push(`✓ Challenge: ${txt}${r ? ` (+${money(r)})` : ""} · extra focus growth`);
      }
      return out;
    },
    /** A rival from day one — a prospect your age who climbs the same ladder. */
    makeNemesis() {
      const st = this.st, W = st.world, id = "gnemesis";
      const nm = `${pick(D.FIRST)} ${pick(D.LAST)}`;
      W[id] = { id, name: nm, team: pick(["US", "EU", "INT"]), tour: st.tour, ovr: Math.round(this.ovr() + 1 + rnd() * 2), form: 0, pts: 0, wins: 0, majors: 0, nemesis: true, school: st.college ? pick(D.COLLEGES.filter((x) => x[0] !== st.college.school))[0] : null };
      st.rivals[id] = { heat: 9, w: 0, l: 0, on: true, nemesis: true };
      this.news(`Rival: ${nm}`, `${nm} came up through the same junior circuit — and has been one step ahead of ${st.name} ever since. Expect to see a lot of each other.`, "rival");
    },
    nemesisSeason() {
      const st = this.st, n = st.world.gnemesis; if (!n) return;
      n.ovr = Math.min(96, n.ovr + (st.age < 27 ? 1 + Math.round(rnd() * 2) : Math.round(gauss())));
      if (n.tour !== "pga" && n.tour !== "liv" && (st.tour === "pga" || this.tourOf(st.tour).tier > this.tourOf(n.tour === "college" ? "mini" : n.tour).tier || n.tour === "college")) n.tour = st.tour === "college" ? "mini" : st.tour;
    },

    // ================================================================== season end
    endSeason(lines) {
      const st = this.st, W = st.world, out = [];
      const tour = st.tour, list = this.seasonList(tour), pos = list.findIndex((p) => p.id === "me") + 1;
      out.push(`${tour === "college" ? "PGA Tour University ranking" : this.tourName(tour) + " season points"}: <b>${ord(pos)}</b>`);
      if (tour === "college") return this.graduate(lines, out, pos);
      if (st.liv) {   // LIV salary moves with performance
        const L = this.seasonList("liv"), lp = L.findIndex((p) => p.me) + 1, f = lp <= 3 ? 1.35 : lp <= 10 ? 1.15 : lp <= 25 ? 1 : lp <= 40 ? 0.85 : 0.7;
        const old = st.liv.salary || 0; st.liv.salary = Math.round(old * f / 1e5) * 1e5; st.liv.rank = lp;
        out.push(`LIV season: ${ord(lp)} — salary ${f >= 1 ? "up" : "down"} to ${money(st.liv.salary)}/yr`);
        this.news(`LIV ${f >= 1 ? "raises" : "cuts"} ${st.name}'s salary`, `${ord(lp)} in the individual standings: ${money(old)} → ${money(st.liv.salary)} a year.`, "sponsor");
      }
      if (st.liv) { st.liv.years--; out.push(`LIV Golf with ${st.liv.team}: ${st.liv.years > 0 ? st.liv.years + " season(s) left on the deal" : "contract up — you can return to the PGA Tour or re-sign"}`); }
      if (st.livOffer && st.livOffer.year < st.year) st.livOffer = null;
      // awards
      const pga = this.seasonList("pga"), poy = pga[0];
      if (poy.id === "me") st.stats.fedex = (st.stats.fedex || 0) + 1;
      this.nemesisSeason();
      st.awards.push({ year: st.year, name: "PGA Tour Player of the Year", who: poy.id, whoName: poy.name });
      if (poy.id === "me") this.news(`${st.name} named Player of the Year`, `A season to remember.`, "award");
      if (tour === "pga" && st.pgaSeasons === 0 && pos <= 60) { st.awards.push({ year: st.year, name: "Rookie of the Year", who: "me", whoName: st.name }); this.news(`${st.name} is Rookie of the Year`, `${ord(pos)} on the season list in a debut year.`, "award"); out.push("🏅 Rookie of the Year"); }
      if (tour === "pga") st.pgaSeasons++;
      // promotion / relegation
      const T = this.tourOf(tour);
      let moved = null;
      if (T.promote && pos <= T.promote) { moved = T.promoteTo; out.push(`⬆ Promoted to the ${this.tourName(moved)}!`); this.news(`${st.name} earns ${this.tourName(moved)} status`, `Top ${T.promote} on the ${T.name} season list.`, "press"); }
      else if (st.cardSafe === st.year && (tour === "pga" || tour === "kft")) out.push(`Rookie status protected: you keep your ${this.tourName(tour)} card for next season.`);
      else if (tour === "pga" && pos > T.keep) { moved = "kft"; out.push(`⬇ Lost PGA Tour card (${ord(pos)}). Back to the Korn Ferry Tour.`); }
      else if (tour === "kft" && pos > T.keep) { moved = "mini"; out.push(`⬇ Dropped to the Mini Tour.`); }
      // world tours: promote the best generated players / relegate the worst so tour strength stays put
      for (const [from, to, n] of [["kft", "pga", 12], ["mini", "kft", 6]]) {
        const up = this.seasonList(from).filter((p) => !p.me && !p.real).slice(0, n), down = this.seasonList(to).filter((p) => !p.me && !p.real).slice(-n);
        up.forEach((p) => (W[p.id].tour = to)); down.forEach((p) => (W[p.id].tour = from));
      }
      if (moved) { st.tour = moved; W.me.tour = moved; }
      // aging & development of the world
      for (const p of Object.values(W)) if (!p.me) { p.ovr = U.clamp(p.ovr + Math.round(gauss() * 1.1), 50, 98); p.form *= 0.5; }
      // Hall of Fame
      const hofPts = st.stats.wins + st.stats.majors * 4 + st.awards.filter((a) => a.who === "me").length * 2 + st.stats.cups + this.assetFx("hof");
      if (!st.hof && hofPts >= 25) { st.hof = true; this.news(`${st.name} elected to the Hall of Fame`, `${st.stats.wins} wins and ${st.stats.majors} majors seal it.`, "award"); out.push("🏛 Elected to the Hall of Fame"); }
      out.push(...this.obligationsReview());
      // sponsor contracts tick down
      st.sponsors.forEach((s) => s.years--); st.sponsors = st.sponsors.filter((s) => s.years > 0);
      st.seasonSummary = { year: st.year, lines: lines.concat(out) };
      this.postSeason();
    },
    /** Mid-season graduation (after the NCAAs, late May): turn pro straight away and play the summer — status is protected through next season. */
    graduateMid() {
      const st = this.st, W = st.world, C = st.college, L = this.seasonList("college"), pos = L.findIndex((p) => p.me) + 1, out = [];
      C.graduated = true; st.nil = []; st.offers = st.offers.filter((o) => !o.nil);
      let to = "mini";
      if (pos === 1) { to = "pga"; out.push("🎓 No. 1 in PGA Tour University — you join the PGA Tour right now!"); st.awards.push({ year: st.year, name: "PGA Tour University No. 1", who: "me", whoName: st.name }); }
      else if (pos <= 5) { to = "kft"; out.push(`🎓 ${ord(pos)} in PGA Tour University — straight onto the Korn Ferry Tour.`); }
      else if (pos <= 20) { st.qFinalExempt = true; out.push(`🎓 ${ord(pos)} in PGA Tour University — Mini Tour for the summer, exempt into Q-School Final Stage.`); }
      else out.push(`🎓 Graduated (${ord(pos)} in PGA Tour U). Mini Tour for the summer, Q-School in the fall.`);
      st.tour = to; W.me.tour = to; st.cardSafe = st.year;
      this.news(`${st.name} turns pro`, `${C.school} graduate tees it up on the ${this.tourName(to)} this summer. Sponsorships are now open.`, "press");
      return out;
    },
    /** PGA Tour University: No. 1 = PGA Tour card, 2-5 = Korn Ferry Tour, 6-20 = straight into Q-School Final Stage. */
    graduate(lines, out, pos) {
      const st = this.st, W = st.world, C = st.college;
      C.graduated = true; st.nil = []; st.offers = st.offers.filter((o) => !o.nil);
      let to = "mini";
      if (pos === 1) { to = "pga"; out.push("🎓 No. 1 in PGA Tour University — PGA Tour card!"); st.awards.push({ year: st.year, name: "PGA Tour University No. 1", who: "me", whoName: st.name }); }
      else if (pos <= 5) { to = "kft"; out.push(`🎓 Top 5 in PGA Tour University — Korn Ferry Tour card.`); }
      else if (pos <= 20) { st.qFinalExempt = true; out.push("🎓 Top 20 in PGA Tour University — exempt into Q-School Final Stage."); }
      else out.push("🎓 Graduated. Turning pro without status — Mini Tour, with Q-School as the way up.");
      if (st.exempt && st.exempt.year === st.year + 1) out.push("⛳ NCAA champion: invited to next year's Masters and U.S. Open.");
      st.tour = to; W.me.tour = to; this.nemesisSeason();
      this.news(`${st.name} turns pro`, `${C.school} graduate starts out on the ${this.tourName(to)}. Sponsorships are now open.`, "press");
      st.seasonSummary = { year: st.year, lines: lines.concat(out) };
      this.postSeason();
    },
    /** Q-School for anyone without a PGA Tour card, then the cups, then next season. */
    postSeason() {
      const st = this.st;
      if (st.liv && st.liv.years <= 0 && !st.livDecided) { this.save(); return this.showLivRenew(); }
      if (st.tour !== "pga" && st.tour !== "liv" && !st.qDone) {
        st.qPending = { stage: st.tour === "kft" || st.qFinalExempt ? "final" : "second" };
        this.save(); this.showQOffer(); return;
      }
      const cup = this.cupThisYear();
      this.save();
      if (cup) this.showCupIntro(cup); else this.startNextSeason();
    },
    showLivRenew() {
      const st = this.st, lp = st.liv.rank || 30, re = Math.round(st.liv.bonus * (lp <= 5 ? 0.7 : lp <= 15 ? 0.45 : lp <= 30 ? 0.3 : 0.15) / 1e6) * 1e6;
      Golf.UI.modal(`<h2>LIV contract is up</h2><p>${esc(st.liv.team)} want you back: ${money(re)} to re-sign for 2 more seasons. Or return to the PGA Tour (Returning Member Program).</p>
        <div class="homeBtns"><button class="hbtn" id="lvRe"><b>Re-sign</b><small>${money(re)}</small></button><button class="hbtn" id="lvBack"><b>Return to the PGA Tour</b><small>Full status next season</small></button></div>`, true);
      $("lvRe").onclick = () => { st.liv.years = 2; st.liv.bonus = re; st.money += re; st.livDecided = true; this.postSeason(); };
      $("lvBack").onclick = () => { st.liv = null; st.tour = "pga"; st.world.me.tour = "pga"; st.livDecided = true; this.news(`${st.name} returns to the PGA Tour`, "Back with full status.", "press"); this.postSeason(); };
    },
    startQ(stage) {
      const st = this.st, Q = D.QSCHOOL[stage], W = st.world;
      if (st.money < Q.fee) { Golf.UI.toast("Not enough money for the entry fee", 2000); return; }
      st.money -= Q.fee;
      const pool = Object.values(W).filter((p) => !p.me && (p.tour === "kft" || p.tour === "mini")).sort((a, b) => (stage === "final" ? b.ovr - a.ovr : 0) + rnd() * 8 - 4);
      const qField = pool.slice(0, 77).map((p) => p.id).concat(["me"]);
      const course = stage === "final" ? "stadium" : pick(POOL());
      this.startEvent({ kind: "qschool", stage, name: Q.name, course, tour: "q", purse: 0, owgr: 0, noCut: true, week: st.week, qField });
      this.showEvent();
    },
    qResult(ev, res, mine) {
      const st = this.st, Q = D.QSCHOOL[ev.stage], pos = mine.pos;
      const tieTot = (n) => (res.rows[Math.min(n, res.rows.length) - 1] || {}).tot;
      const line = [];
      if (ev.stage === "second") {
        if (mine.tot <= tieTot(Q.advance)) { st.qPending = { stage: "final" }; line.push(`Q-School Second Stage: ${ord(pos)} — advanced to the Final Stage!`); this.news(`${st.name} advances at Q-School`, "On to the Final Stage.", "press"); }
        else { st.qPending = null; st.qDone = true; line.push(`Q-School Second Stage: ${ord(pos)} — didn't advance. Another year on the ${this.tourName(st.tour)}.`); }
      } else {
        st.qPending = null; st.qDone = true;
        if (mine.tot <= tieTot(Q.pga)) { st.tour = "pga"; line.push(`Q-School Final Stage: ${ord(pos)} — PGA TOUR CARD!`); this.news(`${st.name} earns a PGA Tour card at Q-School!`, `Top 5 and ties at the Final Stage.`, "win"); }
        else if (mine.tot <= tieTot(Q.kft) && st.tour === "mini") { st.tour = "kft"; line.push(`Q-School Final Stage: ${ord(pos)} — Korn Ferry Tour card.`); this.news(`${st.name} earns Korn Ferry Tour status`, "From Q-School's Final Stage.", "press"); }
        else line.push(`Q-School Final Stage: ${ord(pos)} — no new card. Staying on the ${this.tourName(st.tour)}.`);
        st.world.me.tour = st.tour;
      }
      st.seasonSummary.lines.push(...line);
      this.save();
      Golf.UI.modal(`<h2>${esc(ev.name)}</h2>${line.map((l) => `<p>${l}</p>`).join("")}${this.boardTable(this.boardFromRes(res))}<div class="btns"><button class="btn" id="crOk">Continue</button></div>`, true);
      $("crOk").onclick = () => (st.qPending ? this.showQOffer() : this.postSeason());
    },
    boardFromRes(res) { return res.rows.slice(0, 12).concat(res.rows.slice(0, 12).some((r) => r.id === "me") ? [] : res.rows.filter((r) => r.id === "me")).map((r) => ({ id: r.id, name: r.id === "me" ? this.st.name : this.st.world[r.id].name, pos: r.pos, tot: r.tot, thru: 18, rounds: [], me: r.id === "me" })); },
    showQOffer() {
      const st = this.st, stage = st.qPending.stage, Q = D.QSCHOOL[stage];
      Golf.UI.modal(`<div class="crKind">PGA TOUR Q-SCHOOL</div><h2>${esc(Q.name)}</h2>
        <p>${stage === "second" ? `72 holes, no cut. Top ${Q.advance} and ties advance to the Final Stage (another entry fee).` : `72 holes, no cut. <b>Top ${Q.pga} and ties earn PGA Tour cards.</b> The next 40 earn Korn Ferry Tour status.`}</p>
        <p>Entry fee: <b>${money(Q.fee)}</b> · Bank: ${money(st.money)}</p>
        <p class="msub">Skip it and you stay on the ${esc(this.tourName(st.tour))} next season.</p>
        <div class="homeBtns"><button class="hbtn" id="qGo" ${st.money < Q.fee ? "disabled" : ""}><b>Enter</b><small>${st.money < Q.fee ? "Can't afford the fee" : "Pay " + money(Q.fee)}</small></button>
        <button class="hbtn" id="qSkip"><b>Skip Q-School</b><small>Stay on the ${esc(this.tourName(st.tour))}</small></button></div>`, true);
      $("qGo").onclick = () => this.startQ(stage);
      $("qSkip").onclick = () => { st.qPending = null; st.qDone = true; st.seasonSummary.lines.push("Skipped Q-School."); this.postSeason(); };
    },
    startNextSeason() {
      const st = this.st;
      st.year++; st.week = 0; st.age++; st.seasonNo++;
      const dec = this.ageDecline(); if (dec) { st.seasonSummary.lines.push(dec); this.news(`${st.name} feels the years`, dec, "press"); } st.qDone = false; st.qPending = null; st.qFinalExempt = false; st.livDecided = false;
      st.season = this.newSeason(st);
      st.knowledge = {};
      this.news(`${st.year} season preview`, `${st.name} starts the year ${ord(this.owgrRank())} in the world, on the ${this.tourName(st.tour)}.`, "tour");
      this.save();
      this.showSeasonSummary();
    },

    // ================================================================== Ryder / Presidents Cup (match play)
    cupThisYear() {
      const st = this.st, ryder = st.year % 2 === 1;
      if (!ryder && st.team === "EU") return null;
      if (ryder && st.team === "INT") return null;
      const other = ryder ? "EU" : "INT", name = ryder ? "Ryder Cup" : "Presidents Cup";
      const homeUS = ryder ? st.year % 4 === 1 : st.year % 4 === 2;
      // Ryder Cup venues rotate like the real event (US: Bethpage, Hazeltine, Straits — Europe: Adare, Le Golf National, Marco Simone)
      const has = (id) => COURSES.some((c) => c.id === id), cyc = Math.floor(st.year / 4);
      const pickV = (list) => { const L = list.filter(has); return L.length ? L[((cyc % L.length) + L.length) % L.length] : null; };
      const course = ryder ? (homeUS ? pickV(["bethpage", "hazeltine", "straits"]) || "straits" : pickV(["adare", "legolfnational", "marcosimone"]) || "carnoustie") : (homeUS ? "quail" : "pinehurst");
      const team = (t) => {
        const pool = Object.values(st.world).filter((p) => p.team === t && p.tour !== "mini").sort((a, b) => b.pts - a.pts);
        const auto = pool.slice(0, 6), rest = pool.slice(6, 22).sort((a, b) => (b.pts + b.form * 30 + (b.real ? 20 : 0)) - (a.pts + a.form * 30 + (a.real ? 20 : 0)));
        return { auto: auto.map((p) => p.id), picks: rest.slice(0, 6).map((p) => p.id) };
      };
      const A = team(st.team === "US" ? "US" : st.team), B = team(st.team === "US" ? other : "US");
      const mine = A.auto.includes("me") ? "auto" : A.picks.includes("me") ? "pick" : null;
      return { name, course, home: homeUS ? "US" : other, teams: { [st.team]: A, [st.team === "US" ? other : "US"]: B }, my: st.team, opp: st.team === "US" ? other : "US", mine };
    },
    startCup(cup) {
      const A = [...cup.teams[cup.my].auto, ...cup.teams[cup.my].picks], B = [...cup.teams[cup.opp].auto, ...cup.teams[cup.opp].picks];
      const sh = (a) => shuffle(a.filter((x) => x !== "me"));
      const sessions = [];
      for (const [day, fmt] of [[1, "fourball"], [1, "foursomes"], [2, "foursomes"], [2, "fourball"]]) {
        const a = sh(A), b = sh(B), m = [];
        for (let k = 0; k < 4; k++) m.push({ a: [a[2 * k], a[2 * k + 1]], b: [b[2 * k], b[2 * k + 1]] });
        sessions.push({ day, fmt, m });
      }
      const sa = shuffle(A), sb = shuffle(B);
      sessions.push({ day: 3, fmt: "singles", m: sa.map((x, k) => ({ a: [x], b: [sb[k]] })) });
      // the player plays Friday fourballs, Saturday foursomes and Sunday singles
      if (cup.mine) for (const si of [0, 2]) sessions[si].m[0].a[0] = "me";
      cup.sessions = sessions; cup.si = 0; cup.score = { [cup.my]: 0, [cup.opp]: 0 }; cup.log = [];
      this.st.cup = cup; this.save();
      this.showCup();
    },
    /** Per-hole team score for a pairing, simulated. */
    teamHoles(ids, fmt, pars, course) {
      const W = this.st.world, e = { kind: "cup", course: course || (this.st.cup && this.st.cup.course), tour: "pga" };
      const sc = ids.map((id) => this.simHoles(this.mRound(W[id], e) + 0.4, pars));
      return pars.map((p, i) => fmt === "fourball" ? Math.min(...sc.map((s) => s[i])) : fmt === "foursomes" ? Math.round((sc[0][i] + sc[1][i]) / 2 + 0.2) : sc[0][i]);
    },
    simMatch(m, fmt, pars, course) {
      const a = this.teamHoles(m.a, fmt, pars, course), b = this.teamHoles(m.b, fmt, pars, course);
      let st = 0, i = 0;
      for (; i < 18; i++) { st += a[i] < b[i] ? 1 : a[i] > b[i] ? -1 : 0; if (Math.abs(st) > 17 - i) { i++; break; } }
      return this.matchResult(st, i);
    },
    matchResult(st, played) {
      const left = 18 - played;
      const txt = st === 0 ? "Halved" : left === 0 ? `${Math.abs(st)} up` : `${Math.abs(st)}&${left}`;
      return { st, txt, pa: st > 0 ? 1 : st === 0 ? 0.5 : 0, pb: st < 0 ? 1 : st === 0 ? 0.5 : 0 };
    },
    playCupSession(handPlay) {
      const cup = this.st.cup, S = cup.sessions[cup.si], pars = COURSES[ci(cup.course)].holes.map((h) => h.par);
      const myM = S.m.find((m) => m.a.includes("me"));
      for (const m of S.m) if (m !== myM) { m.res = this.simMatch(m, S.fmt, pars); }
      if (myM && handPlay) {
        const opp = this.teamHoles(myM.b, S.fmt, pars), partner = S.fmt === "singles" ? null : this.teamHoles(myM.a.filter((x) => x !== "me"), "singles", pars);
        this.ev = null;
        this.launch([...Array(18).keys()], { kind: "match", course: cup.course, weather: "clear", match: { title: cup.name, fmt: S.fmt, opp, partner, status: 0, played: 0, session: S.fmt, mine: Array(18).fill(null) } });
        return;
      }
      if (myM) myM.res = this.simMatch(myM, S.fmt, pars);
      this.closeSession();
    },
    teamScore(m, i, s) { if (!m.partner) return s; return m.fmt === "fourball" ? Math.min(s, m.partner[i]) : Math.round((s + m.partner[i]) / 2 + 0.2); },
    matchHole(i, strokes) {
      const G = Golf.Game.state, m = G.career.match;
      m.mine[i] = strokes;
      const us = this.teamScore(m, i, strokes), them = m.opp[i];
      m.status += us < them ? 1 : us > them ? -1 : 0; m.played = i + 1;
      this.hud(true);
      Golf.UI.toast(`${us < them ? "Hole won" : us > them ? "Hole lost" : "Halved"} (${us} vs ${them}) · ${this.matchTxt(m)}`, 2400);
      if (this.matchDecided()) { if (!G.career.matchOver) { G.career.matchOver = true; setTimeout(() => this.matchDone(), 1500); } return true; }
      return false;
    },
    matchTxt(m) { const left = 18 - m.played; return m.status === 0 ? `All square thru ${m.played}` : `${Math.abs(m.status)} ${m.status > 0 ? "UP" : "DOWN"} thru ${m.played}${Math.abs(m.status) > left ? " — match over" : left && Math.abs(m.status) === left ? " (dormie)" : ""}`; },
    matchDecided() { const cc = Golf.Game.state.career; if (!cc || !cc.match) return false; const m = cc.match; return m.played >= 18 || Math.abs(m.status) > 18 - m.played; },
    matchCatchUp() { /* match holes are always hand played in order */ },
    matchSimRest() {
      const m = Golf.Game.state.career.match;
      const course = Golf.Game.state.career.course || (this.st.cup && this.st.cup.course), pars = COURSES[ci(course)].holes.map((h) => h.par);
      const me = this.simHoles(this.mRound(this.st.world.me, { kind: "cup", tour: "pga", course }), pars);
      for (let i = m.played; i < 18 && !(Math.abs(m.status) > 18 - m.played); i++) { const us = this.teamScore(m, i, me[i]); m.status += us < m.opp[i] ? 1 : us > m.opp[i] ? -1 : 0; m.played = i + 1; }
      this.matchDone();
    },
    matchDone() {
      if (!Golf.Game.state.career) return;
      const m = Golf.Game.state.career.match;
      if (m.ncaa) { const r = this.matchResult(m.status, m.played); this.leaveGame(); this.ncaaRound(r); return; }
      const cup = this.st.cup, S = cup.sessions[cup.si];
      S.m.find((x) => x.a.includes("me")).res = this.matchResult(m.status, m.played);
      this.leaveGame();
      this.closeSession();
    },
    closeSession() {
      const cup = this.st.cup, S = cup.sessions[cup.si];
      for (const m of S.m) { cup.score[cup.my] += m.res.pa; cup.score[cup.opp] += m.res.pb; if (m.a.includes("me")) { this.st.stats.cupPts += m.res.pa; } }
      cup.si++;
      this.save();
      this.showCup();
    },
    finishCup() {
      const cup = this.st.cup, st = this.st, a = cup.score[cup.my], b = cup.score[cup.opp];
      const won = a > b || (a === b && cup.holder === cup.my);
      if (cup.mine) { st.stats.cups++; if (won) st.trophies.push({ year: st.year, name: cup.name, course: cup.course, kind: "cup", tour: "team", tot: `${a}–${b}` }); }
      this.news(`${won ? TEAMS[cup.my] : TEAMS[cup.opp]} win the ${cup.name}`, `Final score ${TEAMS[cup.my]} ${a} – ${b} ${TEAMS[cup.opp]}.${cup.mine ? ` ${st.name} contributed ${st.stats.cupPts} career points.` : ""}`, "tour");
      st.cup = null; this.save();
      this.startNextSeason();
    },

    // ================================================================== NCAA team match play (QF / SF / Final, 5 singles per tie)
    ncaaLineup(school) {
      const W = this.st.world;
      return Object.values(W).filter((p) => p.school === school && (p.tour === "college" || p.me)).sort((a, b) => (b.me ? this.ovr() : b.ovr) - (a.me ? this.ovr() : a.ovr)).slice(0, 5).map((p) => p.id);
    },
    ncaaTie() {
      const C = this.st.college, mp = C.mp;
      if (!mp.field) { const s = C.mpTeams; mp.field = [s[0], s[7], s[3], s[4], s[1], s[6], s[2], s[5]]; }
      const i = mp.field.indexOf(C.school), opp = mp.field[i % 2 ? i - 1 : i + 1];
      const A = this.ncaaLineup(C.school), B = this.ncaaLineup(opp), slot = A.indexOf("me");
      return { opp, A, B, slot, oppId: B[Math.min(slot, B.length - 1)] };
    },
    showNcaaMP() {
      const st = this.st, C = st.college, mp = C.mp, T = this.ncaaTie(), W = st.world;
      const rnd2 = ["Quarterfinal", "Semifinal", "National Final"][mp.round];
      Golf.UI.modal(`<div class="crKind">NCAA CHAMPIONSHIP · MATCH PLAY</div><h2>${rnd2}: ${esc(C.school)} vs ${esc(T.opp)}</h2>
        ${mp.log.map((l) => `<p class="msub">${l}</p>`).join("")}
        <p>Five singles matches — first team to 3 points wins. You're in match ${T.slot + 1} against <b>${esc(W[T.oppId].name)}</b>.</p>
        <div class="homeBtns"><button class="hbtn" id="nmPlay"><b>Play your match</b><small>Hole by hole until it's decided</small></button><button class="hbtn" id="nmSim"><b>Sim your match</b><small></small></button></div>`, true);
      $("nmPlay").onclick = () => this.playNcaa(true);
      $("nmSim").onclick = () => this.playNcaa(false);
    },
    playNcaa(hand) {
      const course = "muirfield", pars = COURSES[ci(course)].holes.map((h) => h.par), T = this.ncaaTie();
      if (hand) {
        const opp = this.teamHoles([T.oppId], "singles", pars, course);
        this.ev = null;
        this.launch([...Array(18).keys()], { kind: "match", course, weather: "clear", match: { title: "NCAA Match Play", ncaa: true, fmt: "singles", opp, partner: null, status: 0, played: 0, session: "singles", mine: Array(18).fill(null) } });
        return;
      }
      this.ncaaRound(this.simMatch({ a: ["me"], b: [T.oppId] }, "singles", pars, course));
    },
    ncaaRound(myRes) {
      const st = this.st, C = st.college, mp = C.mp, T = this.ncaaTie(), course = "muirfield", pars = COURSES[ci(course)].holes.map((h) => h.par);
      let us = myRes.pa, them = myRes.pb;
      for (let k = 0; k < 5; k++) { if (k === T.slot || !T.A[k] || !T.B[k]) continue; const r = this.simMatch({ a: [T.A[k]], b: [T.B[k]] }, "singles", pars, course); us += r.pa; them += r.pb; }
      const won = us > them || (us === them && rnd() < 0.5);
      const rn = ["Quarterfinal", "Semifinal", "Final"][mp.round];
      mp.log.push(`${rn}: you ${myRes.pa > myRes.pb ? "won" : myRes.pa < myRes.pb ? "lost" : "halved"} ${myRes.txt} · ${C.school} ${us}–${them} ${T.opp} — ${won ? "advance" : "eliminated"}`);
      if (!won) { mp.alive = false; this.news(`${C.school} fall in the NCAA ${rn.toLowerCase()}`, `Beaten ${them}–${us} by ${T.opp}.`, "result"); return this.ncaaEnd(); }
      if (mp.round === 2) {
        mp.alive = false;
        st.trophies.push({ year: st.year, name: "NCAA Team Championship", course, kind: "playoff", tour: "college", tot: `${us}–${them}` });
        this.news(`${C.school} are national champions!`, `${st.name} and teammates win the NCAA team title.`, "win");
        return this.ncaaEnd();
      }
      // other ties in the bracket
      const tierOf = (s) => (D.COLLEGES.find((x) => x[0] === s) || [s, 3])[1];
      const next = [];
      for (let i = 0; i < mp.field.length; i += 2) {
        const a = mp.field[i], b = mp.field[i + 1];
        if (a === C.school || b === C.school) next.push(C.school);
        else next.push(rnd() < 0.5 + (tierOf(b) - tierOf(a)) * 0.08 ? a : b);
      }
      mp.field = next; mp.round++;
      this.save(); this.showNcaaMP();
    },
    ncaaEnd() {
      const mp = this.st.college.mp;
      Golf.UI.modal(`<h2>NCAA Match Play</h2>${mp.log.map((l) => `<p>${l}</p>`).join("")}<div class="btns"><button class="btn" id="crOk">Continue</button></div>`, true);
      $("crOk").onclick = () => { this.st.college.mp = null; this.afterWeek(null, null); };
    },
    showPlayoff(top) {
      const ev = this.ev, W = this.st.world;
      ev.po = { alive: top.filter((r) => !r.me).map((r) => r.id), holes: 0 };
      this.save();
      Golf.UI.modal(`<div class="crKind">${esc(ev.name)}</div><h2>Playoff!</h2>
        <p>You're tied at ${tp(top[0].tot)} with ${ev.po.alive.map((id) => `<b>${esc(W[id].name)}</b>`).join(", ")}. Sudden death on the 18th.</p>
        <div class="homeBtns"><button class="hbtn" id="poPlay"><b>Play the playoff</b><small>Hole 18, sudden death</small></button><button class="hbtn" id="poSim"><b>Sim it</b><small></small></button></div>`, true);
      $("poPlay").onclick = () => this.launch([17], { kind: "playoff", course: ev.course, weather: ev.weather });
      $("poSim").onclick = () => { ev.playoffWinner = [...ev.po.alive, "me"].sort((x, y) => this.mRound(W[x], ev) + gauss() - this.mRound(W[y], ev) - gauss())[0]; this.finishEvent(); };   // mRound(me) includes range nerves
    },

    // ================================================================== ARCADE RANGE CHALLENGE (quick practice / training drill)
    /**
     * Range arcade. variant: "pin" closest-to-the-pin (default), "ladder" wedge ladder 50-100 yds, "fairway" driver into a
     * fairway corridor (distance + accuracy), "putt" putting gauntlet (lag and holes), "flight" knockdowns under the wind.
     * Drills feed growth in the matching skill (pin/flight: approach, ladder: short game, fairway: power + accuracy, putt: putting).
     */
    arcade(mode, onDone, variant) {
      if (!variant && (mode === "free" || mode === "drill")) return this.arcadeHub(mode);
      variant = variant || "pin";
      const st = this.st, e = st ? this.curEventSafe() : null, W = st ? st.world : null;
      const V = variant, VN = Golf.Career.ARCADE_NAMES, SHORTV = ["chip", "bunker", "flop"].includes(V), RF = { chip: 0.8, bunker: 0.3, flop: 0.12 }[V] || 0;
      const myName = st ? st.name : (Golf.Game.prefs.name || "You");
      const pros = shuffle(W ? Object.values(W).filter((p) => p.real) : D.PROS.slice()).slice(0, 3).map((p) => ({ name: p.name, ovr: p.ovr, score: 0 }));
      const TITLE = { drill: "TRAINING DRILL", nerves: "WAITING ON THE FIELD", warmup: "PRE-ROUND WARM-UP", shootout: "SPONSOR SKILLS SHOOTOUT", free: "ARCADE", practice: "QUICK PRACTICE" };
      const short = V === "ladder" || mode === "warmup" || (mode === "free" && V === "pin" && rnd() < 0.35);   // wedges & chips
      Golf.UI.modal(`<div class="crKind">${TITLE[mode] || "RANGE"} · RANGE</div><h2>${mode === "nerves" ? "Stay loose" : mode === "warmup" ? "Dial in the wedges" : mode === "shootout" ? "Closest to the pin — for cash" : VN[V] || "Closest to the pin"}</h2>
        <div class="arcWrap"><canvas id="arc" width="640" height="380"></canvas><div class="arcSide"><div class="lbl">PRACTICE GROUP</div><div id="arcLb"></div><div class="msub" id="arcHelp">Click/Space ×3: start · power · accuracy</div></div></div>
        <div class="btns"><button class="btn alt" id="arcQuit">Quit</button></div>`, true);
      const cv = $("arc"), g = cv.getContext("2d"), Wd = cv.width, Ht = cv.height;
      const S = { shot: 0, n: mode === "nerves" ? 5 : mode === "warmup" ? 4 : mode === "free" ? 8 : 6, phase: "idle", t: 0, power: 0, acc: 0, total: 0, msg: "", msgT: 0, fly: null, marks: [] };
      const MAXC = V === "longdrive" ? 360 : V === "fairway" ? 330 : V === "putt" ? 16 : V === "chip" ? 28 : V === "bunker" ? 26 : V === "flop" ? 22 : 240, SC = V === "longdrive" ? 0.92 : V === "fairway" ? 1.0 : V === "putt" ? 19 : SHORTV ? 6.5 : 1.45, XS = V === "putt" ? 19 : SHORTV ? 6.5 : 1.45;
      const newTarget = () => {
        if (V === "ladder") { S.dist = 50 + Math.min(S.shot, 5) * 10; S.lat = 0; S.wind = Math.round((rnd() - 0.5) * 12); return; }
        if (V === "fairway") { S.dist = Math.round(270 + rnd() * 30); S.lat = Math.round((rnd() - 0.5) * 20); S.wind = Math.round((rnd() - 0.5) * 30); return; }
        if (V === "chip") { S.dist = Math.round(14 + rnd() * 30); S.lat = Math.round((rnd() - 0.5) * 6); S.wind = 0; return; }
        if (V === "bunker") { S.dist = Math.round(10 + rnd() * 18); S.lat = Math.round((rnd() - 0.5) * 6); S.wind = 0; return; }
        if (V === "flop") { S.dist = Math.round(9 + rnd() * 12); S.lat = Math.round((rnd() - 0.5) * 4); S.wind = 0; return; }
        if (V === "longdrive") { S.dist = 320; S.lat = 0; S.wind = Math.round((rnd() - 0.5) * 24); return; }
        if (V === "putt") { S.dist = +(1.5 + rnd() * 12).toFixed(1); S.lat = 0; S.wind = 0; S.brk = +((rnd() - 0.5) * 2.2).toFixed(1); return; }
        if (V === "flight") { S.dist = Math.round(130 + rnd() * 50); S.lat = 0; S.wind = Math.round((rnd() < 0.5 ? -1 : 1) * (18 + rnd() * 14)); return; }
        S.dist = Math.round(short ? 30 + rnd() * 80 : 70 + rnd() * 140); S.lat = Math.round((rnd() - 0.5) * 30); S.wind = Math.round((rnd() - 0.5) * 30);
      };
      newTarget();
      const Y = (yd) => Ht - 34 - yd * SC, X = (yd) => Wd / 2 + yd * XS;
      const lb = () => { $("arcLb").innerHTML = [{ name: myName, score: S.total, me: 1 }, ...pros].sort((a, b) => b.score - a.score).map((p, i) => `<div class="arcRow ${p.me ? "me" : ""}"><span>${i + 1}</span><b>${esc(p.name)}</b><i>${p.score}</i></div>`).join(""); };
      lb();
      const shoot = () => {
        const carry = S.power * MAXC, err = (S.acc - 0.5) * 2;
        let lat = err * (12 + carry * 0.08) + S.wind * 0.45 * carry / 150 + gauss() * 1.2;
        let dl = (Math.abs(err) > 0.75 ? -10 : 0) + gauss() * 2;
        if (V === "putt") { lat = err * 1.2 + S.brk * (1 - Math.abs(S.power * MAXC - S.dist) / Math.max(3, S.dist)) * 0.35 + gauss() * 0.05; dl = gauss() * 0.15; }
        if (V === "flight") lat -= S.wind * 0.3 * carry / 150 * (1 - Math.min(1, Math.abs(err) * 0.5));   // a knockdown holds its line better
        S.tag = "";
        if (SHORTV) {   // short game: a small carry, then it releases
          lat = err * (2.2 + carry * 0.06) + gauss() * 0.3; dl = gauss() * 0.4;
          let roll = carry * RF * (1 + gauss() * 0.12);
          if (V === "bunker" && err < -0.55) { dl = -carry * 0.75; roll = 0; S.tag = "LEFT IT IN THE SAND"; }      // fat
          else if (V === "bunker" && err > 0.55) { roll += carry * 1.4; S.tag = "SKULLED IT"; }                     // thin
          if (V === "flop" && Math.abs(err) > 0.6) { dl = -carry * 0.5; roll = 0; S.tag = "INTO THE BUNKER"; }
          S.fly = { t: 0, x: lat, y: carry + dl + roll, cy: carry + dl };
        } else S.fly = { t: 0, x: lat, y: carry + dl };
        if (V === "longdrive") S.fly.y += 18 + gauss() * 4;      // rollout on a firm grid
        S.phase = "fly";
      };
      const click = () => {
        if (S.phase === "idle") { S.phase = "power"; S.t = 0; }
        else if (S.phase === "power") { S.phase = "acc"; S.t = 0; }
        else if (S.phase === "acc") shoot();
      };
      const land = () => {
        const d = Math.hypot(S.fly.x - S.lat, S.fly.y - S.dist);
        let pts = d < 1.5 ? 150 : Math.max(0, Math.round(100 - d * 5));
        if (SHORTV) { const ft = d * 3; pts = S.tag ? 0 : ft < 1 ? 150 : Math.max(0, Math.round(100 - ft * 6)); S.msg = (S.tag || (ft < 1 ? "HOLED IT!" : ft < 3 ? "KICK-IN" : ft < 8 ? "NICE TOUCH" : ft < 15 ? "ON THE DANCE FLOOR" : "LONG WAY TO GO")) + ` +${pts}  (${ft.toFixed(0)} ft)`; }
        else if (V === "longdrive") { const off = Math.abs(S.fly.x); pts = off > 22 ? 0 : Math.max(0, Math.round((S.fly.y - 240) * 1.4)); S.msg = (off > 22 ? "OUT OF THE GRID" : S.fly.y > 340 ? "MONSTER!" : "IN THE GRID") + ` +${pts}  (${Math.round(S.fly.y)} yds)`; }
        else if (V === "fairway") { const off = Math.abs(S.fly.x - S.lat); pts = off > 18 ? 0 : Math.max(0, Math.round(60 - off * 2 + (S.fly.y - 250) * 1.2)); S.msg = off > 18 ? "IN THE ROUGH" : off < 6 ? "SPLIT THE FAIRWAY" : "FAIRWAY"; S.msg += ` +${pts}  (${Math.round(S.fly.y)} yds)`; }
        else if (V === "putt") { const ft = d * 3; pts = ft < 0.5 ? 150 : Math.max(0, Math.round(100 - ft * 18)); S.msg = ft < 0.5 ? "IN THE HOLE!" : ft < 2 ? "TAP-IN" : ft < 4 ? "GOOD LAG" : "WORK TO DO"; S.msg += ` +${pts}  (${ft.toFixed(1)} ft)`; }
        else { S.msg = d < 1.5 ? "JACKPOT!" : d < 4 ? "PIN SEEKER!" : d < 8 ? "NICE SHOT" : d < 15 ? "ON THE GREEN" : "MISS"; S.msg += ` +${pts}  (${(d * 3).toFixed(0)} ft)`; }
        S.total += pts; S.marks.push({ x: S.fly.x, y: S.fly.y }); S.msgT = 1.6;
        pros.forEach((p) => {
          if (V === "longdrive") { p.score += Math.max(0, Math.round((285 + (p.ovr - 75) * 1.5 + gauss() * 22 - 240) * 1.4 * (rnd() < 0.2 ? 0 : 1))); return; }
          if (SHORTV) { const ft = Math.abs(gauss() * (14 - (p.ovr - 70) * 0.3)); p.score += rnd() < 0.08 ? 0 : ft < 1 ? 150 : Math.max(0, Math.round(100 - ft * 6)); return; }
          const pd = Math.abs(gauss() * (16 - (p.ovr - 70) * 0.35)); p.score += pd < 1.5 ? 150 : Math.max(0, Math.round(100 - pd * 5));
        });
        lb(); S.shot++; S.phase = S.shot >= S.n ? "done" : "wait"; S.waitT = 1.4;
      };
      let last = performance.now(), raf;
      const draw = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        // range
        g.fillStyle = V === "putt" ? "#5fb34a" : "#3f8a35"; g.fillRect(0, 0, Wd, Ht);
        for (let k = 0; k < 12; k++) { g.fillStyle = V === "putt" ? (k % 2 ? "#66bb50" : "#5fb34a") : k % 2 ? "#469a3b" : "#3f8a35"; g.fillRect(0, Ht - 34 - k * 30, Wd, 30); }
        if (V === "fairway") { g.fillStyle = "#58ad46"; g.fillRect(X(S.lat - 18), 0, 36 * 1.45, Ht - 34); g.fillStyle = "rgba(255,255,255,.08)"; for (let k = 0; k < 8; k++) g.fillRect(X(S.lat - 18), k * 40, 36 * 1.45, 20); }
        if (V === "longdrive") { g.fillStyle = "#58ad46"; g.fillRect(X(-22), 0, 44 * XS, Ht - 34); g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 2; g.strokeRect(X(-22), -2, 44 * XS, Ht - 32); }
        if (SHORTV) {
          g.fillStyle = "#6cc254"; g.beginPath(); g.ellipse(X(S.lat), Y(S.dist), 18 * XS, 12 * SC, 0, 0, 7); g.fill();
          if (V === "bunker") { g.fillStyle = "#e6d3a0"; g.beginPath(); g.ellipse(Wd / 2, Ht - 22, 90, 22, 0, 0, 7); g.fill(); }
          if (V === "flop") { g.fillStyle = "#e6d3a0"; g.beginPath(); g.ellipse(X(S.lat), Y(S.dist * 0.45), 60, 14, 0, 0, 7); g.fill(); }
        }
        if (V === "putt" && S.brk) { g.fillStyle = "rgba(255,255,255,.7)"; g.font = "12px system-ui"; g.fillText(`Break: ${Math.abs(S.brk).toFixed(1)} ft ${S.brk > 0 ? "right" : "left"} — aim the other way`, 14, 42); }
        g.fillStyle = "rgba(255,255,255,.35)"; g.font = "11px system-ui"; const step = V === "putt" ? 3 : SHORTV ? 10 : 50; for (let yd = step; yd <= (V === "putt" ? 15 : SHORTV ? 50 : V === "fairway" || V === "longdrive" ? 380 : 250); yd += step) { g.fillRect(0, Y(yd), 14, 1); g.fillText(V === "putt" ? `${yd * 3} ft` : yd + "", 18, Y(yd) + 4); }
        // target green + rings
        const tx = X(S.lat), ty = Y(S.dist);
        if (V === "putt") { g.fillStyle = "#111"; g.beginPath(); g.arc(tx, ty, 6, 0, 7); g.fill(); }
        else if (V !== "fairway" && V !== "longdrive") {
          g.fillStyle = "#79c95a"; g.beginPath(); g.ellipse(tx, ty, 24 * 1.45 / 1.2, 18 * 1.45 / 1.2, 0, 0, 7); g.fill();
          for (const [r, col] of [[15, "rgba(255,255,255,.25)"], [8, "rgba(255,230,120,.45)"], [3, "rgba(255,120,80,.7)"]]) { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(tx, ty, r * 1.45, 0, 7); g.stroke(); }
        }
        if (V !== "longdrive") { g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx, ty - 26); g.stroke(); g.fillStyle = "#e53935"; g.fillRect(tx, ty - 26, 12, 8); }
        for (const m of S.marks) { g.fillStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.arc(X(m.x), Y(m.y), 3, 0, 7); g.fill(); }
        // golfers on the range
        for (let k = -2; k <= 2; k++) { const gx = Wd / 2 + k * 70; g.fillStyle = k ? "#c9d4cd" : "#ffd54a"; g.beginPath(); g.arc(gx, Ht - 18, 6, 0, 7); g.fill(); g.fillStyle = k ? "#6b7a72" : "#f0a020"; g.fillRect(gx - 5, Ht - 12, 10, 10); }
        // wind
        g.fillStyle = "#fff"; g.font = "bold 13px system-ui"; g.fillText(`Wind ${Math.abs(S.wind)} mph ${S.wind < 0 ? "◀" : S.wind > 0 ? "▶" : ""}`, Wd - 150, 22);
        g.fillText(`Shot ${Math.min(S.shot + 1, S.n)}/${S.n} · ${V === "longdrive" ? "Stay in the grid" : V === "putt" ? Math.round(S.dist * 3) + " ft" : S.dist + " yds"} · Score ${S.total}`, 14, 22);
        // meters
        if (S.phase === "power" || S.phase === "acc") {
          S.t += dt;
          if (S.phase === "power") S.power = Math.abs(((S.t * 0.75) % 2) - 1) * 0 + (1 - Math.abs(1 - ((S.t * 0.75) % 2)));
          else S.acc = 1 - Math.abs(1 - ((S.t * 1.6) % 2));
        }
        const bx = 120, by = Ht - 64, bw = 400;
        g.fillStyle = "rgba(0,0,0,.55)"; g.fillRect(bx - 6, by - 8, bw + 12, 38);
        g.fillStyle = "#2e9b57"; g.fillRect(bx, by, bw * S.power, 10);
        g.fillStyle = "#fff"; if (V !== "longdrive") g.fillRect(bx + bw * Math.min(1, S.dist / (1 + RF) / MAXC) - 1, by - 3, 2, 16);
        g.font = "10px system-ui"; g.fillText(V === "putt" ? `ROLL ${Math.round(S.power * MAXC * 3)} ft` : `POWER ${Math.round(S.power * MAXC)} yds`, bx, by - 1 + 26);
        g.fillStyle = "#555"; g.fillRect(bx, by + 14, bw, 6); g.fillStyle = "#d32f2f"; g.fillRect(bx + bw * 0.46, by + 14, bw * 0.08, 6);
        if (S.phase === "acc" || S.phase === "fly") { g.fillStyle = "#4fc3f7"; g.fillRect(bx + bw * S.acc - 2, by + 11, 4, 12); }
        // ball flight
        if (S.phase === "fly") {
          S.fly.t += dt / 1.1; const k = Math.min(1, S.fly.t), cy = S.fly.cy ?? S.fly.y, air = 0.7, ka = Math.min(1, k / (S.fly.cy != null ? air : 1));
          const yy = S.fly.cy != null && k > air ? cy + (S.fly.y - cy) * ((k - air) / (1 - air)) : cy * ka;
          const x = X(S.fly.x * Math.min(1, k)), y = Y(yy), h = V === "putt" ? 0 : (S.fly.cy != null && k > air ? 0 : Math.sin(ka * Math.PI) * (V === "flight" ? 30 : V === "flop" ? 90 : SHORTV ? 35 : 60));
          g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill();
          g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y - h, 4 + h / 40, 0, 7); g.fill();
          if (k >= 1) land();
        } else if (S.phase === "wait") { S.waitT -= dt; if (S.waitT <= 0) { newTarget(); S.phase = "idle"; S.power = 0; S.acc = 0; } }
        if (S.msgT > 0) { S.msgT -= dt; g.font = "900 28px system-ui"; g.textAlign = "center"; g.fillStyle = "#ffd54a"; g.fillText(S.msg, Wd / 2, Ht / 2 - 40); g.textAlign = "left"; }
        if (S.phase === "done") return finish();
        raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
      const key = (ev) => { if (ev.code === "Space") { ev.preventDefault(); click(); } };
      cv.onclick = click; window.addEventListener("keydown", key);
      const close = () => { cancelAnimationFrame(raf); window.removeEventListener("keydown", key); };
      const back = () => (mode === "free" || mode === "drill" ? this.arcadeHub(mode) : this.showHub("home"));
      $("arcQuit").onclick = () => { close(); if (onDone) onDone(S.total / (S.n * 100)); else back(); };
      const finish = () => {
        close();
        const frac = U.clamp(S.total / (S.n * 100), 0, 1.3), rank = [S.total, ...pros.map((p) => p.score)].sort((a, b) => b - a).indexOf(S.total) + 1;
        if (onDone) {
          Golf.UI.modal(`<h2>${frac > 0.6 ? "Calm and dialed in" : frac > 0.3 ? "A few loose ones" : "Nerves are showing"}</h2><p>Range score ${S.total}. ${mode === "warmup" ? (frac > 0.6 ? "Swing feels great — to the first tee." : "Not quite there. It'll have to do.") : frac > 0.6 ? "You're ready if it goes extra holes." : "That could carry into a playoff."}</p><div class="btns"><button class="btn" id="crOk">${mode === "warmup" ? "To the first tee" : "Back to the leaderboard"}</button></div>`, true);
          $("crOk").onclick = () => onDone(frac); return;
        }
        let reward;
        if (mode === "free") {
          let bests = {}; try { bests = JSON.parse(localStorage.getItem("backyard.arcadeBests") || "{}"); } catch (x) { /* */ }
          const best = bests[V] || 0, nb = S.total > best; if (nb) try { bests[V] = S.total; localStorage.setItem("backyard.arcadeBests", JSON.stringify(bests)); } catch (x) { /* */ }
          Golf.UI.modal(`<h2>Arcade: ${ord(rank)} of 4</h2><p>Score <b>${S.total}</b>${nb ? " — <b>new best!</b>" : ` · best ${best}`}</p><div class="btns"><button class="btn alt" id="arcAgain">Again</button><button class="btn" id="crOk">Done</button></div>`, true);
          $("arcAgain").onclick = () => this.arcade("free", null, V); $("crOk").onclick = () => this.arcadeHub("free"); return;
        }
        if (mode === "shootout") {
          const prize = [60000, 25000, 10000, 0][rank - 1] * (st.tour === "pga" || st.tour === "liv" ? 2 : st.tour === "kft" ? 0.5 : 0.2);
          st.money += Math.round(prize); st.shootWeek = st.year * 100 + st.week;
          reward = prize ? `Prize money: <b>${money(Math.round(prize))}</b>` : "No prize this time.";
        } else if (mode === "practice" && e) {
          const know = (st.aids || []).includes("sim") ? 0.15 : 0;
          const k = U.clamp(0.25 + 0.6 * frac + know, 0.25, 0.85 + know);
          st.knowledge[e.course] = Math.max(st.knowledge[e.course] || 0, k);
          reward = `Course knowledge for ${esc(e.name)}: ${Math.round(st.knowledge[e.course] * 100)}%`;
        } else {
          st.drillBonus = +(0.1 + 0.5 * Math.min(1, frac)).toFixed(2); st.drillWeek = st.week + st.year * 100;
          const skill = Golf.Career.ARCADE_SKILL[V] || ["app"], NM = { sg: "Short game", drive: "Power", acc: "Accuracy", putt: "Putting", app: "Approach", comp: "Composure" };
          const gain = +(0.08 + 0.32 * Math.min(1.2, frac)).toFixed(2);
          for (const k of skill) st.attrs[k] = Math.min(st.potential + (this.potBonus ? this.potBonus() : 0), +(st.attrs[k] + gain / skill.length).toFixed(2));
          st.world.me.ovr = Math.round(this.ovr());
          // medal -> growth boost on that skill for a few weeks (stronger medal replaces a weaker one)
          const medal = frac >= 0.8 || rank === 1 ? ["GOLD", 0.35, 4] : frac >= 0.55 ? ["SILVER", 0.2, 3] : frac >= 0.3 ? ["BRONZE", 0.1, 2] : null;
          st.boosts = st.boosts || {};
          if (medal) for (const k of skill) { const b = st.boosts[k]; if (!b || b.pct <= medal[1]) st.boosts[k] = { pct: medal[1], left: medal[2] }; }
          const ab = (st.arcadeBest = st.arcadeBest || {}); if (S.total > (ab[V] || 0)) ab[V] = S.total;
          reward = `${medal ? `<span class="medal ${medal[0].toLowerCase()}">${medal[0]}</span> ` : ""}${skill.map((k) => NM[k]).join(" & ")} +${gain}${medal ? `<br>+${Math.round(medal[1] * 100)}% growth for ${medal[2]} weeks` : "<br>No medal — 30% of max for bronze"}`;
          st.drillsDone = (st.drillsDone || 0) + 1;
        }
        if (rank === 1 && mode !== "shootout") this.news(`${st.name} wins the range challenge`, `Beat ${pros.map((p) => p.name).join(", ")} in a closest-to-the-pin game on the range.`, "press");
        this.save();
        Golf.UI.modal(`<h2>Range challenge: ${ord(rank)} of 4</h2><p>Score <b>${S.total}</b></p><p>${reward}</p><div class="btns"><button class="btn" id="crOk">Continue</button></div>`, true);
        $("crOk").onclick = () => (mode === "drill" ? this.arcadeHub("drill") : this.showHub("home"));
      };
    },

    showClubhouse(me, chasers) {
      const ev = this.ev, W = this.st.world;
      Golf.UI.modal(`<div class="crKind">${esc(ev.name)}</div><h2>Clubhouse leader at ${tp(me.tot)}</h2>
        <p>${chasers.slice(0, 4).map((r) => `<b>${esc(W[r.id].name)}</b> ${tp(r.tot)} thru ${r.thru}`).join(" · ")} — still on the course.</p>
        <p class="msub">Head to the range and stay loose. Bad range shots = more nerves if it goes to a playoff.</p>
        <div class="btns"><button class="btn" id="chRange">Go to the range (5 balls)</button></div>`, true);
      $("chRange").onclick = () => this.arcade("nerves", (frac) => { ev.nerves = +U.clamp(1 - frac, 0, 1).toFixed(2); this.save(); this.roundComplete(); });
    },

    // ================================================================== practice rounds
    practice(sim) {
      const st = this.st, e = this.curEvent();
      if (sim) { st.knowledge[e.course] = Math.max(st.knowledge[e.course] || 0, 0.5); this.save(); Golf.UI.toast("Practice round done: course knowledge 50%", 2200); this.showHub(); return; }
      this.ev = null;
      this.launch([...Array(18).keys()], { kind: "practice", course: e.course, weather: "clear" });
    },
    endPractice() {
      const G = Golf.Game.state, cc = G.career, e = this.curEvent();
      const k = Math.min(1, (cc.holes || 0) / 18);
      this.st.knowledge[e.course] = Math.max(this.st.knowledge[e.course] || 0, k);
      this.save();
      this.leaveGame();
      Golf.UI.toast(`Knowledge ${Math.round(this.st.knowledge[e.course] * 100)}% · pressure −${Math.round(this.st.knowledge[e.course] * 35)}%`, 2600);
      this.showHub();
    },

    // ================================================================== HUD (live leaderboard / match / pressure)
    hud(on) {
      let el = $("careerHud");
      if (!on) { if (el) el.classList.add("hidden"); const pm = $("pressMeter"); if (pm) pm.classList.add("hidden"); return; }
      if (!el) { el = document.createElement("div"); el.id = "careerHud"; document.body.appendChild(el); }
      el.classList.remove("hidden");
      const G = Golf.Game.state, cc = G.career;
      if (cc.kind === "playoff") el.innerHTML = `<div class="chT">${esc(this.ev.name)} · PLAYOFF</div><div class="chM">Sudden death · 18th hole</div><div class="chS">vs ${this.ev.po.alive.map((id) => esc(this.st.world[id].name)).join(", ")}</div>`;
      else if (cc.kind === "practice") el.innerHTML = `<div class="chT">Practice round</div><div class="chS">${cc.holes || 0}/18 · calm ${Math.min(100, Math.round(((cc.holes || 0) / 18) * 100))}%</div>`;
      else if (cc.kind === "match") el.innerHTML = `<div class="chT">${esc(cc.match.title || (this.st.cup && this.st.cup.name) || "Match play")} · ${cc.match.fmt}</div><div class="chM ${cc.match.status > 0 ? "up" : cc.match.status < 0 ? "dn" : ""}">${this.matchTxt(cc.match)}</div>`;
      else {
        const b = this.board(), me = b.find((r) => r.me), ev = this.ev;
        const top = b.slice(0, 5); if (!top.includes(me)) top.push(me);
        const tb = ev.tour === "college" ? this.teamBoard(b) : null, mt = tb && tb.find((t) => t.mine);
        el.innerHTML = `<div class="chT">${esc(ev.name)} · R${ev.round}${ev.round === ev.nr ? " · Final round" : ""}${cc.spotlight && G.hi === 17 ? " · SPOTLIGHT" : ""}</div>` + top.map((r) => `<div class="chR${r.me ? " me" : ""}"><span>${r.pos}</span><b>${esc(r.me ? this.st.name : r.name)}</b><i class="${r.tot < 0 ? "u" : ""}">${tp(r.tot)}</i><em>${r.thru >= 18 ? "F" : r.thru}</em></div>`).join("") + (ev.round === 2 && !ev.noCut && !ev.teams.length && ev.kind !== "ncaa" ? `<div class="chS">Projected cut: ${tp(b[Math.min(ev.cutTop, b.length) - 1].tot)}</div>` : "") + (mt ? `<div class="chS">Team: ${esc(mt.school)} ${ord(mt.pos)} (${tp(mt.tot)})</div>` : "");
      }
      // stadium-pulse pressure meter
      let pm = $("pressMeter");
      if (!pm) { pm = document.createElement("div"); pm.id = "pressMeter"; pm.innerHTML = `<div class="pmL">PRESSURE</div><div class="pmBar"><div class="pmFill"></div></div><div class="pmBpm"><span class="pmHeart">♥</span> <b></b> bpm</div>`; document.body.appendChild(pm); }
      const P = G.pressure || 0;
      pm.classList.toggle("hidden", cc.kind === "practice");
      pm.querySelector(".pmFill").style.width = Math.round(P * 100) + "%";
      pm.querySelector(".pmFill").style.background = P > 0.6 ? "#e53935" : P > 0.35 ? "#f0a020" : "#45d483";
      pm.querySelector("b").textContent = Math.round(68 + 72 * P);
      pm.querySelector(".pmHeart").style.animationDuration = (60 / (68 + 72 * P)).toFixed(2) + "s";
    },

    // ================================================================== screens
    async showSlots() {
      const UI = Golf.UI;
      UI.modal(`<h2>Career</h2><div class="msub">Loading saves…</div>`, true);
      const slots = await Promise.all([1, 2, 3].map((n) => this.readSlot(n)));
      const card = (s, n) => s ? `<div class="crSlot"><div class="crSlotN">SLOT ${n}</div><h3>${esc(s.name)}</h3>
          <div class="meta">${esc(this.tourName(s.tour))} · ${s.year} · week ${s.week + 1} · ${esc(D.DIFFICULTY[s.diff].name)}</div>
          <div class="meta">${s.stats.wins} wins · ${s.stats.majors} majors · ${money(s.money)}</div>
          <div class="btns"><button class="btn" data-load="${n}">Continue</button><button class="btn alt" data-del="${n}">Delete</button></div></div>`
        : `<div class="crSlot empty" data-new="${n}"><div class="crSlotN">SLOT ${n}</div><h3>+ New career</h3><div class="meta">Create a pro and start the climb</div></div>`;
      UI.modal(`<h2>Career</h2><div class="msub">${Golf.Net && Golf.Net.online ? "Saves sync to your account." : "Saves are stored on this device (sign in to sync)."}</div>
        <div class="crSlots">${slots.map((s, i) => card(s, i + 1)).join("")}</div><div class="btns"><button class="btn alt" id="crBack">Back</button></div>`, true);
      $("crBack").onclick = () => UI.showHome();
      document.querySelectorAll("[data-new]").forEach((b) => (b.onclick = () => this.showCreate(+b.dataset.new)));
      document.querySelectorAll("[data-load]").forEach((b) => (b.onclick = () => { const n = +b.dataset.load; this.st = slots[n - 1]; this.slot = n; this.ev = this.st.event || null; try { this.migrate(); } catch (e) { console.warn("migrate", e); } this.resume(); }));
      document.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => { if (b.dataset.sure) { await this.deleteSlot(+b.dataset.del); this.showSlots(); } else { b.dataset.sure = 1; b.textContent = "Really delete?"; } }));
    },
    resume() {
      const st = this.st;
      st.money = Math.max(0, st.money);
      for (const k of ["driver", "irons", "wedges", "putter"]) if (st.equip.owned[k] == null) st.equip.owned[k] = st.equip[k];   // older saves
      if (!st.nil) st.nil = [];
      if (st.cup) return this.showCup();
      if (this.ev) return this.ev.roundDone ? this.showRoundSummary() : this.showEvent();
      if (st.qPending) return this.showQOffer();
      if (st.college && st.college.mp && st.college.mp.alive && st.season.ev.college[st.week] && st.season.ev.college[st.week].kind === "ncaamp") return this.showNcaaMP();
      this.showHub();
    },
    showCreate(slot) {
      const UI = Golf.UI, Gf = Golf.Golfer;
      const f = { name: (Golf.Net && Golf.Net.online && Golf.Net.user.name) || "", nation: "USA", path: "college", diff: "pro", style: Golf.Game.prefs.style || "scott", school: "Oklahoma State", age: null };
      const ageRange = { phenom: [16, 19], college: [18, 23], grinder: [22, 34] };
      const paint = () => {
        UI.modal(`<h2>Create your pro</h2>
          <div class="setupRow"><div class="lbl">NAME</div><input id="crName" class="crIn" maxlength="24" value="${esc(f.name)}" placeholder="Your name"></div>
          <div class="setupRow"><div class="lbl">AGE <small>(${ageRange[f.path][0]}–${ageRange[f.path][1]})</small></div><input id="crAge" class="crIn" type="number" min="${ageRange[f.path][0]}" max="${ageRange[f.path][1]}" value="${f.age || D.PATHS[f.path].age}" style="max-width:110px"></div>
          <div class="setupRow"><div class="lbl">NATIONALITY <small>(cup team)</small></div><select id="crNat" class="crIn">${NATIONS.map(([n, t]) => `<option ${n === f.nation ? "selected" : ""}>${n}</option>`).join("")}</select></div>
          <div class="setupRow"><div class="lbl">STARTING PATH</div><div class="opts">${Object.entries(D.PATHS).map(([k, p]) => `<button class="opt ${f.path === k ? "on" : ""}" data-path="${k}"><b>${p.name}</b><small>${p.desc}</small></button>`).join("")}</div></div>
          ${f.path === "college" ? `<div class="setupRow"><div class="lbl">COLLEGE <small>(bigger = more NIL, tougher fields)</small></div>
            <select id="crSchool" class="crIn">${D.COLLEGES.map(([n, t]) => `<option value="${esc(n)}" ${n === f.school ? "selected" : ""}>${esc(n)} — ${"★".repeat(6 - t)}${"☆".repeat(t - 1)} · NIL ~${money(D.COLLEGE_TIERS[t].nil)}/yr</option>`).join("")}</select></div>` : ""}
          <div class="setupRow"><div class="lbl">DIFFICULTY</div><div class="opts">${Object.entries(D.DIFFICULTY).map(([k, d]) => `<button class="opt ${f.diff === k ? "on" : ""}" data-diff="${k}"><b>${d.name}</b><small>${k === "rookie" ? "Weaker fields, gentler pressure" : k === "pro" ? "Tour-realistic" : "Stronger fields, heavy pressure"}</small></button>`).join("")}</div></div>
          <div class="setupRow"><div class="lbl">SWING</div><div class="opts">${Gf.STYLE_KEYS.map((k) => [k, Gf.STYLES[k]]).map(([k, s]) => `<button class="opt ${f.style === k ? "on" : ""}" data-sty="${k}"><b>${esc(s.name || k)}</b></button>`).join("")}</div></div>
          <div class="msub">Your look (face, build, outfit) comes from Customize — you can change it any time from the career hub.</div>
          <div class="btns"><button class="btn alt" id="crLook">Customize look</button><button class="btn" id="crGo">${f.path === "college" ? "Start senior season" : "Turn pro"}</button><button class="btn alt" id="crBack">Back</button></div>`, true);
        const keep = () => { f.name = $("crName").value; f.nation = $("crNat").value; if ($("crSchool")) f.school = $("crSchool").value; const a = +$("crAge").value; f.age = a ? U.clamp(Math.round(a), ...ageRange[f.path]) : null; };
        document.querySelectorAll("[data-path]").forEach((b) => (b.onclick = () => { keep(); f.path = b.dataset.path; f.age = null; paint(); }));
        document.querySelectorAll("[data-diff]").forEach((b) => (b.onclick = () => { keep(); f.diff = b.dataset.diff; paint(); }));
        document.querySelectorAll("[data-sty]").forEach((b) => (b.onclick = () => { keep(); f.style = b.dataset.sty; paint(); }));
        $("crBack").onclick = () => this.showSlots();
        $("crLook").onclick = () => { keep(); Golf.UI.showCustomize(false, "player", () => paint()); };
        $("crGo").onclick = () => { keep(); if (!f.name.trim()) { $("crName").focus(); return; } this.create({ ...f, name: f.name.trim(), slot }); this.showHub(); };
      };
      paint();
    },

    badge(sid, size = 34) {
      const s = D.SPONSORS.find((x) => x.id === sid); if (!s) return "";
      const ini = s.name.replace(/[^A-Za-z&]/g, "").slice(0, s.name.length > 5 ? 2 : 3).toUpperCase();
      const shape = { shield: `<path d="M17 2 L31 7 L29 22 Q24 30 17 33 Q10 30 5 22 L3 7 Z"/>`, diamond: `<path d="M17 1 L33 17 L17 33 L1 17 Z"/>`, circle: `<circle cx="17" cy="17" r="15.5"/>`, hex: `<path d="M9 2 H25 L33 17 L25 32 H9 L1 17 Z"/>`, crown: `<path d="M3 26 L5 9 L11 16 L17 5 L23 16 L29 9 L31 26 Z"/>` }[s.shape];
      return `<svg class="crBadge" width="${size}" height="${size}" viewBox="0 0 34 34" title="${esc(s.name)}"><g fill="${s.col}" stroke="${s.col2}" stroke-width="1.5">${shape}</g><text x="17" y="${s.shape === "crown" ? 23 : 21}" text-anchor="middle" font-size="${ini.length > 2 ? 9 : 11}" font-weight="900" fill="${s.col2}" font-family="system-ui">${ini}</text></svg>`;
    },

    showHub(tab = "home") {
      const UI = Golf.UI, st = this.st; this.tab = tab;
      const e = this.curEvent();
      const col = st.tour === "college";
      const tabs = [["home", "This week"], ["sched", "Schedule"], ["stand", col ? "PGA Tour U" : "Standings"], ["owgr", "World Ranking"], ["gear", "Pro Shop"], ["team", "Team & Image"], ["train", "Training"], ["life", "Life & Money"], ["spons", col ? "NIL" : "Sponsors"], ["goals", "Goals & Rivals"], ["news", "News"], ["stats", "Career Stats"], ["troph", "Trophy Room"]];
      UI.modal(`<div class="crHead"><div><div class="crName">${esc(st.name)} ${st.hof ? '<span class="crHof">HALL OF FAME</span>' : ""}</div>
          <div class="meta">${esc(st.nation)} · ${col ? esc(st.college.school) + " · " : ""}${esc(this.tourName(st.tour))} · ${st.year} season, week ${Math.min(D.WEEKS, st.week + 1)} of ${D.WEEKS} · Age ${st.age}</div></div>
          <div class="crHeadR"><div><small>WORLD</small><b>${ord(this.owgrRank())}</b></div><div><small>OVR</small><b>${Math.round(this.ovr())}</b></div><div><small>BANK</small><b class="${st.money < 0 ? "neg" : ""}">${money(st.money)}</b></div><div class="crBadges">${st.sponsors.map((s) => this.badge(s.id, 28)).join("")}</div></div></div>
        <div class="crTabs">${tabs.map(([k, n]) => `<button class="crTab ${k === tab ? "on" : ""}" data-tab="${k}">${n}</button>`).join("")}</div>
        <div class="crBody">${this["tab_" + tab](e)}</div>
        <div class="btns"><button class="btn alt" id="crLookH">Appearance &amp; bag</button><button class="btn alt" id="crExit">Save & exit</button></div>`, true);
      document.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => this.showHub(b.dataset.tab)));
      $("crExit").onclick = () => { this.save(); this.st = null; this.ev = null; UI.showHome(); };
      $("crLookH").onclick = () => UI.showCustomize(false, "player", () => this.showHub(this.tab));
      this["wire_" + tab] && this["wire_" + tab](e);
    },
    tab_home(e) {
      const st = this.st;
      if (this.ev) return `<div class="homeBtns"><button class="hbtn" id="crBackEv"><b>Back to ${esc(this.ev.name)}</b><small>Round ${this.ev.round}</small></button></div>`;
      if (st.qPending) return `<div class="homeBtns"><button class="hbtn" id="crBackQ"><b>Q-School</b><small>${esc(D.QSCHOOL[st.qPending.stage].name)}</small></button></div>`;
      if (!e) return `<p>Season complete.</p>`;
      const C = COURSES[ci(e.course)], inField = this.fieldFor(e).includes("me"), kn = Math.round((st.knowledge[e.course] || 0) * 100);
      const kind = { sig: "SIGNATURE EVENT · LIMITED FIELD", fall: "FEDEXCUP FALL · CARD RACE", major: "MAJOR CHAMPIONSHIP", playoff: "FEDEXCUP PLAYOFFS", flagship: "FLAGSHIP EVENT", finals: "SEASON FINALS", reg: "TOUR EVENT", college: "COLLEGE EVENT · 54 HOLES · TEAM + INDIVIDUAL", conf: "CONFERENCE CHAMPIONSHIP", regional: "NCAA REGIONAL · TOP 5 TEAMS + LOW INDIVIDUAL ADVANCE", ncaa: "NCAA CHAMPIONSHIP · STROKE PLAY", ncaamp: "NCAA CHAMPIONSHIP · TEAM MATCH PLAY" }[e.kind] || "EVENT";
      if (e.kind === "off") return `<div class="crEvent off"><div class="crKind">OFF WEEK</div><h3>No ${esc(this.tourName(st.tour))} event this week</h3><div class="meta">Rest, train and spend your money. Next up: ${esc(this.nextEventName())}</div></div>
          <div class="homeBtns"><button class="hbtn" id="crSkip"><b>Rest &amp; train</b><small>Go to next week</small></button><button class="hbtn" id="crDrill"><b>Range session</b><small>Arcade drill for bonus growth</small></button>${st.tour !== "college" && st.sponsors.length ? '<button class="hbtn" id="crAppear"><b>Sponsor appearance</b><small>Sponsor day · small fee</small></button>' : ""}${st.shootWeek === st.year * 100 + st.week || st.tour === "college" ? "" : '<button class="hbtn" id="crShoot"><b>Sponsor shootout</b><small>Closest-to-the-pin for prize money</small></button>'}${this.simAheadBtn()}</div>
          <div class="setupRow"><div class="lbl">TRAINING FOCUS</div><div class="opts">${[["drive", "Power"], ["acc", "Driving accuracy"], ["app", "Approach"], ["sg", "Short game"], ["putt", "Putting"], ["comp", "Composure"]].map(([k, n]) => `<button class="opt mini ${st.focus === k ? "on" : ""}" data-focus="${k}">${n} <small>${Math.round(st.attrs[k])}</small></button>`).join("")}</div></div>`;
      if (e.kind === "ncaamp") {
        const alive = st.college && st.college.mp && st.college.mp.alive;
        return `<div class="crEvent"><div class="crKind">${kind}</div><h3>${esc(e.name)}</h3><div class="meta">Top 8 teams from stroke play. Quarterfinals, semifinals and the final in one week.</div></div>
          <div class="homeBtns">${alive ? '<button class="hbtn" id="crNcaa"><b>Go to the bracket</b><small>Your team is in the match play</small></button>' : '<button class="hbtn" id="crSkip"><b>Sim the week</b><small>Your team didn\'t make the bracket</small></button>'}</div>`;
      }
      const fee = this.entryFee(e), nr = e.tour === "college" && e.kind !== "ncaa" ? 3 : 4;
      const lo = st.livOffer && !st.livOffer.declined && st.tour === "pga" ? `<div class="crEvent" style="background:linear-gradient(135deg,#3b1d0a,#0c0c0c)"><div class="crKind">LIV GOLF OFFER</div><h3>${esc(st.livOffer.team)}: ${money(st.livOffer.bonus)}</h3><div class="meta">3-year deal · 54-hole, no-cut events, $25M purses · you give up PGA Tour membership (majors only via world ranking or past wins)</div>
          <div class="btns"><button class="btn" id="lvYes">Sign with LIV</button><button class="btn alt" id="lvNo">Turn it down</button></div></div>` : "";
      const ns = st.news.slice(0, 3).map((n) => `<div class="crNews ${n.type}"><b>${esc(n.title)}</b><span>${esc(n.body)}</span></div>`).join("");
      return `<div class="crEvent ${e.kind}" style="background:linear-gradient(135deg, ${C.theme.fairway}cc, ${C.theme.oob}ee)">
          <div class="crKind">${kind}${e.sponsorInvite ? " · SPONSOR INVITE" : e.invite ? " · INVITATION" : ""}</div><h3>${esc(e.name)}</h3>
          <div class="meta">${esc(C.name)}${C.approx ? " (approximation)" : ""} · Par ${C.holes.reduce((a, h) => a + h.par, 0)} · ${Golf.Course.teePlan(C, "tips").total | 0} yds · ${e.tour === "college" ? "Amateur — no prize money" : "Purse " + money(e.purse)}${fee ? ` · Entry fee ${money(fee)}` : ""}</div>
          <div class="meta">Knowledge ${kn}%${e.kind === "major" ? " · Major setup" : ""}</div></div>
        ${inField ? `<div class="homeBtns">
          <button class="hbtn" id="crPlay" ${fee > st.money ? "disabled" : ""}><b>Play tournament</b><small>${fee > st.money ? "Can't afford the entry fee" : nr === 3 ? "3 rounds, no cut" : e.kind === "ncaa" ? "4 rounds · team cut" : "4 rounds, cut after round 2"}</small></button>
          <button class="hbtn" id="crPrac"><b>Practice round</b><small>All 18 — lowers pressure</small></button>
          <button class="hbtn" id="crPracSim"><b>Quick practice</b><small>Range game · up to 85%</small></button>
          <button class="hbtn" id="crSkip"><b>Skip this week</b><small>Rest and train — the event is simulated</small></button>${this.simAheadBtn()}</div>`
        : `<p class="msub">You're not in this week's field (${e.kind === "major" ? "majors invite the world top 50, this season's PGA Tour winners and past champions" : e.kind === "ncaa" ? "your team didn't advance from regionals" : "playoff fields come from the season points list"}).</p>
           <div class="homeBtns"><button class="hbtn" id="crSkip"><b>Sim the week</b><small>Train at home while it's played</small></button>${this.simAheadBtn()}</div>`}
        <div class="setupRow"><div class="lbl">TRAINING FOCUS</div><div class="opts">${[["drive", "Power"], ["acc", "Driving accuracy"], ["app", "Approach"], ["sg", "Short game"], ["putt", "Putting"], ["comp", "Composure"]].map(([k, n]) => `<button class="opt mini ${st.focus === k ? "on" : ""}" data-focus="${k}">${n} <small>${Math.round(st.attrs[k])}</small></button>`).join("")}</div></div>
        ${inField ? `<div class="lbl">THIS WEEK'S CHALLENGES</div>${this.weeklyList().map(([id, t, m]) => `<div class="crChal">◎ ${t}${this.weeklyReward(m) ? ` <small>${money(this.weeklyReward(m))} + focus growth</small>` : " <small>focus growth</small>"}</div>`).join("")}` : ""}
        ${lo}<div class="lbl">LATEST</div>${ns}`;
    },
    wire_home(e) {
      const go = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
      go("crBackEv", () => this.resume());
      go("crBackQ", () => this.showQOffer());
      if (!e) return;
      go("crPlay", () => { if (this.startEvent()) this.showEvent(); });
      go("crNcaa", () => this.showNcaaMP());
      go("crPrac", () => this.practice(false));
      go("crPracSim", () => this.arcade("practice"));
      go("crDrill", () => this.arcade("drill"));
      go("crAppear", () => { const o = this.obl(); o.appear++; const fee = Math.round(5000 * Math.max(1, this.prestige()) / 1000) * 1000; this.st.money += fee; Golf.UI.toast(`Sponsor day done · +${money(fee)}`, 1800); this.afterWeek(null, null); });
      go("crShoot", () => this.arcade("shootout"));
      go("crSimA", () => this.simAhead("event"));
      go("crSimM", () => this.simAhead("big"));
      document.querySelectorAll("[data-focus]").forEach((b) => (b.onclick = () => { this.st.focus = b.dataset.focus; this.save(); this.showHub("home"); }));
      go("lvYes", () => this.acceptLiv());
      go("lvNo", () => this.declineLiv());
      go("crSkip", () => { this.afterWeek(null, null); });
      document.querySelectorAll("[data-focus]").forEach((b) => (b.onclick = () => { this.st.focus = b.dataset.focus; this.save(); this.showHub("home"); }));
    },
    tab_sched() {
      const st = this.st; this.curEvent(); const evs = st.season.ev[st.tour];
      return `<table class="crTbl"><tr><th>Wk</th><th>Event</th><th>Course</th><th>Purse</th><th>Result</th></tr>${evs.map((e, i) => {
        const h = st.history.find((x) => x.year === st.year && x.week === i);
        const res = st.season.results.find((r) => r.week === i && r.tour === st.tour);
        return `<tr class="${i === st.week ? "cur" : ""} ${e.kind}"><td>${i + 1}</td><td>${esc(e.name)}${e.kind === "major" ? ' <span class="tag maj">MAJOR</span>' : e.kind === "playoff" ? ' <span class="tag po">PLAYOFF</span>' : e.kind === "sig" ? ' <span class="tag sig">SIGNATURE</span>' : e.kind === "fall" ? ' <span class="tag">FALL</span>' : ""}</td><td>${e.course ? esc((COURSES[ci(e.course)] || {}).name || e.course) : "—"}</td><td>${e.purse ? money(e.purse) : ""}</td><td>${h ? (h.pos === "MC" ? "MC" : ord(h.pos)) : res ? "W: " + esc(st.world[res.winner].name) : ""}</td></tr>`;
      }).join("")}</table>`;
    },
    tab_stand() {
      const st = this.st, t = st.tour, T = this.tourOf(t), L = this.seasonList(t), me = L.findIndex((p) => p.me);
      const sw = (st.season.wins || {})[t] || {};
      const show = L.slice(0, 30); if (me >= 30) show.push(L[me]);
      if (t === "college") return `<div class="msub">PGA Tour University ranking: No. 1 = PGA Tour card · 2–5 = Korn Ferry Tour card · 6–20 = exempt into Q-School Final Stage</div>
        <table class="crTbl"><tr><th>#</th><th>Player</th><th>School</th><th>Points</th></tr>${show.map((p) => `<tr class="${p.me ? "me" : ""}"><td>${L.indexOf(p) + 1}</td><td>${esc(p.me ? st.name : p.name)}</td><td>${esc(p.me ? st.college.school : p.school || "")}</td><td>${Math.round(p.sp)}</td></tr>`).join("")}</table>`;
      return `<div class="msub">${esc(T.name)} season points${T.promote ? ` · top ${T.promote} promoted` : ""}${T.keep ? ` · top ${T.keep} keep their card` : ""}${t === "pga" ? " · FedExCup: top 70 → St. Jude, top 50 → BMW, top 30 → TOUR Championship · top 100 keep cards after the Fall" : ""}</div>
        <table class="crTbl"><tr><th>#</th><th>Player</th><th>Points</th><th>Wins (season)</th></tr>${show.map((p, k) => `<tr class="${p.me ? "me" : ""} ${t === "pga" && [70, 50, 30, 100].includes(L.indexOf(p) + 1) ? "cutline" : ""}"><td>${L.indexOf(p) + 1}</td><td>${esc(p.me ? st.name : p.name)}</td><td>${Math.round(p.sp)}</td><td>${sw[p.id] || ""}</td></tr>`).join("")}</table>`;
    },
    tab_owgr() {
      const st = this.st, L = this.owgrList(), me = L.findIndex((p) => p.me), show = L.slice(0, 30); if (me >= 30) show.push(L[me]);
      return `<div class="msub">Official World Golf Ranking (game estimate). Top 50 at the time of a major get the invite.</div>
        <table class="crTbl"><tr><th>#</th><th>Player</th><th>Team</th><th>Tour</th><th>Points</th><th>Form</th></tr>${show.map((p) => `<tr class="${p.me ? "me" : ""}"><td>${L.indexOf(p) + 1}</td><td>${esc(p.me ? st.name : p.name)}${st.rivals[p.id] && st.rivals[p.id].on ? ' <span class="tag riv">RIVAL</span>' : ""}</td><td>${p.team}</td><td>${p.tour.toUpperCase()}</td><td>${(p.pts / 10).toFixed(2)}</td><td>${p.me ? "" : p.form > 0.8 ? "🔥" : p.form < -0.8 ? "❄" : "–"}</td></tr>`).join("")}</table>`;
    },
    // ---------------------------------------------------------------- PRO SHOP (club sets, levels, fittings, balls)
    tab_gear() {
      const st = this.st, g = this.gear(), GR = D.GEAR, slot = this.shopCat && (GR.slots[this.shopCat] || this.shopCat === "balls") ? this.shopCat : "D";
      const inBag = new Set((Golf.Clubs.clubs || []).map((cl) => this.gearCat(cl)));
      const fxTxt = (fx) => Object.entries(fx).filter(([k]) => k !== "feel").map(([k, v]) => `${{ speed: "Distance", disp: "Accuracy", spin: "Spin", forg: "Forgiveness", putt: "Putting" }[k]} ${(k === "disp" || k === "putt" ? -v : v) > 0 ? "+" : ""}${Math.round((k === "disp" || k === "putt" ? -v : v) * 100)}%`).join(" · ") || "Baseline";
      const tabs = Object.entries(GR.slots).map(([k, S]) => `<button class="crTab ${k === slot ? "on" : ""} ${inBag.has(k) ? "" : "dim"}" data-scat="${k}">${S[1]}</button>`).join("") + `<button class="crTab ${slot === "balls" ? "on" : ""}" data-scat="balls">Balls (${Object.values(g.stock).reduce((a, b) => a + b, 0)})</button>`;
      let body = "";
      if (slot === "balls") {
        const free = this.ballSponsor();
        body = `<div class="msub">~${GR.ballLife} hits per ball · water/OB = lost${free ? ` · ${esc(free)} restock you weekly` : ""}</div>
          <table class="crTbl"><tr><th>Ball</th><th>In stock</th><th>Current ball</th><th>Buy</th></tr>${GR.balls.map(([id, n, doz, fx, d]) => `<tr class="${g.ball === id ? "me" : ""}"><td title="${esc(d + " · " + fxTxt(fx))}"><b>${n}</b></td><td>${g.stock[id] || 0}</td><td>${g.stock[id] ? `${Math.max(0, Math.round(100 - (g.wear[id] || 0) / GR.ballLife * 100))}% life` : "—"}</td>
            <td>${GR.packs.map(([pk, pn, qty, mul]) => `<button class="btn mini" data-pack="${id}:${pk}">${pn} ${money(Math.round(doz * mul))}</button>`).join(" ")} ${g.ball === id ? '<span class="tag maj">GAMER</span>' : g.stock[id] ? `<button class="btn alt mini" data-ball="${id}">Play this</button>` : ""}</td></tr>`).join("")}</table>
          ${!this.ballInPlay() ? '<p class="neg"><b>You have none of your gamer ball left.</b> Buy some or switch balls.</p>' : ""}
          <div class="lbl">ONE-EVENT BOOST BALLS</div><div class="opts">${GR.consumables.map(([id, n, cost, fx]) => `<button class="opt mini ${g.consActive === id ? "on" : ""}" data-cons="${id}" title="${fxTxt(fx)} · tap again to load for next event">${n} <small>×${g.cons[id] || 0} · ${money(cost)}</small></button>`).join("")}</div>`;
      } else {
        const fam = this.slotFam(slot), own = g.own[slot] || {}, use = g.use[slot];
        const m = GR.models[fam].find((x) => x[0] === use) || GR.models[fam][0], lvl = own[use] || 1, slots = fam === "putter" ? lvl - 1 : lvl, fits = (g.fit[slot] || {})[use] || [];
        body = `${inBag.has(slot) ? "" : '<p class="msub">This club isn\'t in your current bag (change your bag in Settings).</p>'}
          <div class="opts">${GR.models[fam].map((mm) => `<button class="opt ${use === mm[0] ? "on" : ""}" data-model="${mm[0]}" title="${esc(mm[4] + " · " + fxTxt(mm[3]))}"><b>${mm[1]}</b><small>${own[mm[0]] ? `Lv ${own[mm[0]]}${use === mm[0] ? " · in bag" : ""}` : money(this.modelCost(slot, mm))}</small></button>`).join("")}</div>
          <div class="crShopBox"><div><b>${esc(GR.slots[slot][1])}: ${esc(m[1])}</b> · Level ${lvl}/5 · ${slots} fitting slot${slots === 1 ? "" : "s"}${fam === "putter" ? " (putters open their first slot at Lv 2)" : ""}</div>
            <div class="msub">${fxTxt(this.gearFx(slot))}</div>
            ${lvl < 5 ? `<button class="btn" id="gLvl">Level up to ${lvl + 1} — ${money(this.levelCost(slot, lvl))}</button>` : '<span class="tag maj">MAX LEVEL</span>'}
            <div class="lbl">FITTINGS</div><div class="opts">${GR.fittings.filter((f) => f[3].includes(fam)).map(([id, n, fx]) => `<button class="opt mini ${fits.includes(id) ? "on" : ""}" data-fit="${id}" title="${fxTxt(fx)}">${n.replace(" fitting", "")} <small>${fits.includes(id) ? "✓" : money(GR.fitCost)}</small></button>`).join("")}</div>
            <div class="msub">${fits.length}/${slots} slots</div></div>`;
      }
      const staffOld = Object.entries(D.STAFF).map(([k, s]) => `<div class="setupRow"><div class="lbl">${s.name.toUpperCase()}</div><div class="opts">${s.tiers.map(([n, sal, pct], i) => `<button class="opt mini ${st.staff[k] === i ? "on" : ""}" data-staff="${k}" data-i="${i}" title="${esc(s.desc)}">${n} <small>${sal ? money(sal) + "/wk" : "Free"}${pct ? ` +${Math.round(pct * 100)}%` : ""}</small></button>`).join("")}</div></div>`).join("");
      const notIn = Object.keys(GR.slots).filter((k) => !inBag.has(k) && k !== "putter" && Object.keys((g.own[k] || {})).some((m) => m !== "stk"));
      return `<div class="msub">Bank ${money(st.money)} · weekly ${money(this.expenses())} · <button class="btn mini" id="gBag">My bag (${(Golf.Clubs.clubs || []).length}/14)</button>${notIn.length ? ` <span class="warnTxt">Bought but not in your bag: ${notIn.map((k) => GR.slots[k][1]).join(", ")}</span>` : ""}</div>
        <div class="crTabs">${tabs}</div>${body}${this.apparelUI ? this.apparelUI() : ""}<div class="msub">Staff are hired in <b>Team &amp; Image</b> — they choose who they work for.</div>`;
    },
    /** An equipment sponsor that makes balls keeps you stocked. */
    ballSponsor() { const s = this.st.sponsors.find((x) => ["titleist", "taylormade", "callaway", "srixon"].includes(x.id)); return s ? D.SPONSORS.find((x) => x.id === s.id).name : null; },
    wire_gear() {
      const st = this.st, g = this.gear(), GR = D.GEAR, slot = this.shopCat && GR.slots[this.shopCat] ? this.shopCat : "D";
      const pay = (c) => { if (st.money < c) { Golf.UI.toast("Not enough money", 1600); return false; } st.money -= c; return true; };
      const done = () => { this.save(); this.showHub("gear"); };
      if ($("gBag")) $("gBag").onclick = () => Golf.UI.showCustomize(false, "bag", () => this.showHub("gear"));
      if (this.wire_apparel) this.wire_apparel();
      document.querySelectorAll("[data-scat]").forEach((b) => (b.onclick = () => { this.shopCat = b.dataset.scat; this.showHub("gear"); }));
      document.querySelectorAll("[data-model]").forEach((b) => (b.onclick = () => {
        const id = b.dataset.model, m = GR.models[this.slotFam(slot)].find((x) => x[0] === id);
        if (!g.own[slot][id]) { const cost = this.modelCost(slot, m); if (!pay(cost)) return; g.own[slot][id] = 1; g.fit[slot][id] = []; this.news(`${st.name} adds a new ${GR.slots[slot][1].toLowerCase()}: ${m[1]}`, `Spent ${money(cost)}.`, "press"); }
        g.use[slot] = id; done();   // bought once = yours for good; switch freely
      }));
      const lv = $("gLvl"); if (lv) lv.onclick = () => { const id = g.use[slot], l = g.own[slot][id] || 1; if (l >= 5 || !pay(this.levelCost(slot, l))) return; g.own[slot][id] = l + 1; done(); };
      document.querySelectorAll("[data-fit]").forEach((b) => (b.onclick = () => {
        const id = g.use[slot], f = b.dataset.fit, fits = g.fit[slot][id] = g.fit[slot][id] || [];
        const lvl = g.own[slot][id] || 1, slots = this.slotFam(slot) === "putter" ? lvl - 1 : lvl;
        if (fits.includes(f)) { fits.splice(fits.indexOf(f), 1); return done(); }
        if (fits.length >= slots) { Golf.UI.toast("No free fitting slot — level the club up", 1800); return; }
        if (!pay(GR.fitCost)) return; fits.push(f); done();
      }));
      document.querySelectorAll("[data-pack]").forEach((b) => (b.onclick = () => {
        const [id, pk] = b.dataset.pack.split(":"), B = GR.balls.find((x) => x[0] === id), P = GR.packs.find((x) => x[0] === pk);
        if (!pay(Math.round(B[2] * P[3]))) return;
        g.stock[id] = (g.stock[id] || 0) + P[2];
        if (!this.ballInPlay()) g.ball = id;
        Golf.UI.toast(`+${P[2]} ${B[1]}s`, 1200); done();
      }));
      document.querySelectorAll("[data-ball]").forEach((b) => (b.onclick = () => { g.ball = b.dataset.ball; done(); }));
      document.querySelectorAll("[data-cons]").forEach((b) => (b.onclick = () => {
        const k = b.dataset.cons, C = GR.consumables.find((x) => x[0] === k);
        if (g.consActive === k) { g.consActive = null; return done(); }
        if (!(g.cons[k] > 0)) { if (!pay(C[2])) return; g.cons[k] = (g.cons[k] || 0) + 1; return done(); }
        g.cons[k]--; g.consActive = k; Golf.UI.toast(`${C[1]} loaded for your next event`, 1800); done();
      }));
      document.querySelectorAll("[data-staff]").forEach((b) => (b.onclick = () => {
        const k = b.dataset.staff, i = +b.dataset.i, sal = D.STAFF[k].tiers[i][1];
        if (i > st.staff[k] && st.money < sal * 2) { Golf.UI.toast(`Need ${money(sal * 2)}`, 2400); return; }
        st.staff[k] = i; this.save(); this.showHub("gear");
      }));
    },
    // ---------------------------------------------------------------- TRAINING (focus, intensity, aids, drills)
    tab_train() {
      const st = this.st, GR = D.GEAR, aids = st.aids || [], I = st.intensity || "standard";
      const attrs = [["drive", "Power"], ["acc", "Driving accuracy"], ["app", "Approach"], ["sg", "Short game"], ["putt", "Putting"], ["comp", "Composure"]];
      return `<div class="msub">Your focus gets most of each week's growth. Speed it up with training intensity, training aids and the range-challenge drill (better score = bonus growth).</div>
        <div class="setupRow"><div class="lbl">TRAINING FOCUS</div><div class="opts">${attrs.map(([k, n]) => `<button class="opt mini ${st.focus === k ? "on" : ""}" data-focus="${k}">${n} <small>${Math.round(st.attrs[k])} · x${this.trainMul(k).toFixed(2)}</small></button>`).join("")}</div></div>
        <div class="setupRow"><div class="lbl">WEEKLY INTENSITY</div><div class="opts">${Object.entries(GR.intensity).map(([k, [n, cost, mul]]) => `<button class="opt ${I === k ? "on" : ""}" data-int="${k}"><b>${n}</b><small>Focus growth x${mul}${cost ? " · " + money(cost) + "/week" : " · free"}</small></button>`).join("")}</div></div>
        <div class="setupRow"><div class="lbl">TRAINING AIDS <small>(one-time buys, permanent)</small></div><div class="opts">${GR.aids.map(([id, n, cost, fx]) => `<button class="opt ${aids.includes(id) ? "on" : ""}" data-aid="${id}"><b>${n}</b><small>${Object.entries(fx).map(([k, v]) => `${k === "all" ? "All" : k === "know" ? "Course knowledge" : ({ drive: "Power", acc: "Accuracy", app: "Approach", sg: "Short game", putt: "Putting", comp: "Composure" })[k]} +${Math.round(v * 100)}%`).join(", ")} · ${aids.includes(id) ? "Owned" : money(cost)}</small></button>`).join("")}</div></div>
        ${this.trainingCenterUI ? this.trainingCenterUI() : ""}`;
    },
    tab_life() {
      const st = this.st, L = D.LIFE, l = this.life(), base = L.base[st.tour] || [0, 0], o = this.obl();
      const fx = (f) => Object.entries(f || {}).map(([k, v]) => ({ app: `Approach growth +${v * 100}%`, acc: `Accuracy growth +${v * 100}%`, putt: `Putting growth +${v * 100}%`, drive: `Power growth +${v * 100}%`, know: `Course knowledge +${v * 100}%`, fans: `Fans +${v}` }[k] || "")).filter(Boolean).join(" · ");
      return `<div class="msub">Bank ${money(st.money)} · this week ${money(this.expenses())} · rest ${this.restPts()} ${this.travelling() ? "(on the road)" : "(home)"}</div>
        <div class="setupRow"><div class="lbl">TRAVEL <small>per event week</small></div><div class="opts">${L.travel.map(([n, m, r], i) => `<button class="opt mini ${l.travel === i ? "on" : ""}" data-trav="${i}">${n} <small>${l.owned.includes("jet") && i === 3 ? "$2,000" : money(base[0] * m)} · rest +${r}</small></button>`).join("")}</div>
        <div class="opts">${L.lodging.map(([n, m, r], i) => `<button class="opt mini ${l.lodging === i ? "on" : ""}" data-lodg="${i}">${n} <small>${money(base[1] * m)} · rest +${r}</small></button>`).join("")}</div></div>
        <div class="setupRow"><div class="lbl">YOUR TEAM <small>weekly</small></div><div class="opts">${L.extras.map(([id, n, cost, r, f]) => `<button class="opt mini ${l.extras.includes(id) ? "on" : ""}" data-ext="${id}" title="${esc(fx(f))}">${n} <small>${money(cost)}/wk${r ? ` · rest +${r}` : ""}${f ? " · " + fx(f) : ""}</small></button>`).join("")}</div></div>
        <div class="setupRow"><div class="lbl">BIG PURCHASES</div><div class="crAssets">${L.buys.map(([id, n, cost, desc]) => [id, n, cost, 0, desc]).concat(L.assets).map(([id, n, cost, up, desc]) => `<button class="crAsset ${l.owned.includes(id) ? "own" : ""}" data-lbuy="${id}"><b>${n}</b><small>${esc(desc)}</small><i>${l.owned.includes(id) ? "Owned" + (up ? ` · ${money(up)}/wk upkeep` : "") : money(cost) + (up ? ` + ${money(up)}/wk` : "")}</i></button>`).join("")}</div></div>
        <div class="setupRow"><div class="lbl">OBLIGATIONS THIS SEASON</div>
          ${st.sponsors.filter((s) => s.req).map((s) => `<div class="crChal">${(o[s.req[0]] || 0) >= s.req[1] ? "✓" : "◎"} ${esc((D.SPONSORS.find((x) => x.id === s.id) || {}).name || s.id)}: ${this.reqText(s.req)} <small>${o[s.req[0]] || 0}/${s.req[1]}</small></div>`).join("") || '<p class="msub">No sponsor obligations yet.</p>'}
          ${st.tour === "pga" ? `<div class="crChal">${o.events >= 15 ? "✓" : "◎"} PGA Tour membership: play 15 events <small>${o.events}/15</small></div>` : ""}
          ${st.tour === "liv" ? `<div class="crChal">◎ LIV contract: play every event — salary is paid on performance</div>` : ""}</div>`;
    },
    wire_life() {
      const st = this.st, l = this.life(), re = () => { this.save(); this.showHub("life"); };
      document.querySelectorAll("[data-trav]").forEach((b) => (b.onclick = () => { l.travel = +b.dataset.trav; re(); }));
      document.querySelectorAll("[data-lodg]").forEach((b) => (b.onclick = () => { l.lodging = +b.dataset.lodg; re(); }));
      document.querySelectorAll("[data-ext]").forEach((b) => (b.onclick = () => { const id = b.dataset.ext; l.extras = l.extras.includes(id) ? l.extras.filter((x) => x !== id) : l.extras.concat([id]); re(); }));
      document.querySelectorAll("[data-lbuy]").forEach((b) => (b.onclick = () => {
        const id = b.dataset.lbuy, B = D.LIFE.buys.find((x) => x[0] === id) || D.LIFE.assets.find((x) => x[0] === id);
        if (l.owned.includes(id)) {   // sell it back (60%)
          const back = Math.round(B[2] * 0.6); if (!confirmSell(B[1], back)) return;
          l.owned = l.owned.filter((x) => x !== id); st.money += back; if (id === "jet" && l.travel === 3) l.travel = 2; re(); return;
        }
        if (st.money < B[2]) { Golf.UI.toast("Not enough money", 1500); return; }
        st.money -= B[2]; l.owned.push(id); if (id === "jet") l.travel = 3;
        this.news(`${st.name} buys ${B[1].toLowerCase().replace("your own ", "a ")}`, B[3] && typeof B[3] === "string" ? B[3] : B[4], "press"); re();
      }));
      const confirmSell = (n, v) => { if (this._sellArm === n) { this._sellArm = null; return true; } this._sellArm = n; Golf.UI.toast(`Click again to sell ${n} for ${money(v)}`, 2200); return false; };
    },
    wire_train() {
      const st = this.st, GR = D.GEAR, l = this.life();
      const re = () => { this.save(); this.showHub("train"); };
      document.querySelectorAll("[data-trav]").forEach((b) => (b.onclick = () => { l.travel = +b.dataset.trav; re(); }));
      document.querySelectorAll("[data-lodg]").forEach((b) => (b.onclick = () => { l.lodging = +b.dataset.lodg; re(); }));
      document.querySelectorAll("[data-ext]").forEach((b) => (b.onclick = () => { const id = b.dataset.ext; l.extras = l.extras.includes(id) ? l.extras.filter((x) => x !== id) : l.extras.concat([id]); re(); }));
      document.querySelectorAll("[data-lbuy]").forEach((b) => (b.onclick = () => {
        const id = b.dataset.lbuy, B = D.LIFE.buys.find((x) => x[0] === id); if (l.owned.includes(id)) return;
        if (st.money < B[2]) { Golf.UI.toast("Not enough money", 1500); return; }
        st.money -= B[2]; l.owned.push(id); if (id === "jet") l.travel = 3;
        this.news(`${st.name} buys ${B[1].toLowerCase().replace("your own ", "a ")}`, B[3], "press"); re();
      }));
      document.querySelectorAll("[data-focus]").forEach((b) => (b.onclick = () => { st.focus = b.dataset.focus; this.save(); this.showHub("train"); }));
      document.querySelectorAll("[data-int]").forEach((b) => (b.onclick = () => {
        const k = b.dataset.int, cost = GR.intensity[k][1];
        if (cost && st.money < cost * 2) { Golf.UI.toast(`You need ${money(cost * 2)} in the bank for that`, 2000); return; }
        st.intensity = k; this.save(); this.showHub("train");
      }));
      document.querySelectorAll("[data-aid]").forEach((b) => (b.onclick = () => {
        const id = b.dataset.aid, A = GR.aids.find((x) => x[0] === id); st.aids = st.aids || [];
        if (st.aids.includes(id)) return;
        if (st.money < A[2]) { Golf.UI.toast("Not enough money", 1600); return; }
        st.money -= A[2]; st.aids.push(id); this.save(); this.showHub("train");
      }));
      if (this.wire_trainCenter) this.wire_trainCenter();
      const d = $("trDrill"); if (d) d.onclick = () => this.arcadeHub("drill");
    },
    tab_spons() {
      const st = this.st, S = (id) => D.SPONSORS.find((s) => s.id === id);
      if (st.tour === "college") return `<div class="msub">College athletes earn NIL deals, not sponsorships. Sponsors open up once you graduate.</div>
        <h3>Your NIL deals</h3>${st.nil.map((n) => `<div class="crSp"><b>${esc(n.name)}</b><span>${money(n.amount)} this season</span></div>`).join("") || '<p class="msub">None.</p>'}
        <h3>Offers</h3>${st.offers.filter((o) => o.nil).length ? st.offers.map((o, i) => o.nil ? `<div class="crSp"><b>${esc(o.name)}</b><span>${money(o.amount)} this season</span><button class="btn" data-acc="${i}">Sign</button><button class="btn alt" data-dec="${i}">Decline</button></div>` : "").join("") : '<p class="msub">No open offers — play well.</p>'}`;
      return `<div class="msub">Real brand names, original badge artwork. One sponsor per category; paid weekly.</div>
        <h3>Your sponsors</h3>${st.sponsors.length ? st.sponsors.map((s) => `<div class="crSp">${this.badge(s.id)}<b>${esc(S(s.id).name)}</b><span>${money(s.amount)}/yr · ${s.years} season${s.years > 1 ? "s" : ""} left${s.req ? `<br><small>Must: ${this.reqText(s.req)} — ${this.obl()[s.req[0]] || 0}/${s.req[1]} · Bonus: win ${money(s.bonus.win)}, major ${money(s.bonus.major)}, top-10 ${money(s.bonus.top10)}</small>` : ""}</span></div>`).join("") : '<p class="msub">None yet — play well and offers will come.</p>'}
        <h3>Offers</h3>${st.offers.length ? st.offers.map((o, i) => `<div class="crSp">${this.badge(o.id)}<b>${esc(S(o.id).name)}</b><span>${money(o.amount)}/yr for ${o.years} seasons${o.req ? `<br><small>Must: ${this.reqText(o.req)} each season · win bonus ${money(o.bonus.win)}</small>` : ""}</span><button class="btn" data-acc="${i}">Sign</button><button class="btn alt" data-dec="${i}">Decline</button></div>`).join("") : '<p class="msub">No open offers.</p>'}`;
    },
    wire_spons() {
      const st = this.st;
      document.querySelectorAll("[data-acc]").forEach((b) => (b.onclick = () => { const o = st.offers.splice(+b.dataset.acc, 1)[0]; if (o.nil) { st.nil.push(o); this.save(); this.showHub("spons"); return; } st.sponsors.push(o); this.press(`"Proud to join the ${D.SPONSORS.find((s) => s.id === o.id).name} family."`); this.save(); this.showHub("spons"); }));
      document.querySelectorAll("[data-dec]").forEach((b) => (b.onclick = () => { st.offers.splice(+b.dataset.dec, 1); this.save(); this.showHub("spons"); }));
    },
    tab_goals() {
      const st = this.st, W = st.world, S = st.stats, done = st.goalsDone || {};
      const rivals = Object.entries(st.rivals).filter(([, r]) => r.on && W[r.id || ""] !== null).map(([id, r]) => ({ id, r, p: W[id] })).filter((x) => x.p);
      const riv = rivals.length ? rivals.map(({ id, r, p }) => `<div class="crRiv"><div><b>${esc(p.name)}</b>${r.nemesis ? ' <span class="tag riv">NEMESIS</span>' : ""}<br><small>${p.tour.toUpperCase()} · world ${ord(this.owgrRank(id))} · ${p.wins} wins · ${p.majors} majors</small></div>
          <div class="crRivH2H"><b>${r.w}–${r.l}</b><small>head-to-head</small></div><div><small>You: ${S.wins} wins · ${S.majors} majors · world ${ord(this.owgrRank())}</small></div></div>`).join("") : '<p class="msub">No rivals yet — finish near the same pros a few times and it gets personal.</p>';
      const goals = D.GOALS.map(([id, name, desc, key, target, reward]) => {
        const v = Math.min(target, Math.floor((this.goalVal(key) || 0) * (key === "earnM" ? 10 : 1)) / (key === "earnM" ? 10 : 1)), pct = Math.round(v / target * 100);
        return `<div class="crGoal ${done[id] ? "done" : ""}"><div><b>${done[id] ? "✓ " : ""}${name}</b><small>${desc} · reward ${money(reward)}${done[id] ? ` · done ${done[id]}` : ""}</small></div><div class="crGoalBar"><i style="width:${pct}%"></i></div><span>${key === "earnM" ? "$" + v + "M" : v}/${key === "earnM" ? "$" + target + "M" : target}</span></div>`;
      }).join("");
      const rec = D.RECORDS.map(([lbl, holder, key, val]) => { const v = this.goalVal(key); return `<tr><td>${lbl}</td><td>${holder}</td><td><b>${v == null ? "–" : key === "earnM" ? "$" + v.toFixed(1) + "M" : v}</b></td></tr>`; }).join("");
      return `<h3>Rivals</h3>${riv}
        <h3>Career goals <small class="msub">${Object.keys(done).length}/${D.GOALS.length}</small></h3><div class="crGoals">${goals}</div>
        <h3>Record book</h3><table class="crTbl"><tr><th>Record</th><th>Holder</th><th>You</th></tr>${rec}</table>
        <div class="msub">Weekly challenges completed: ${S.challenges || 0}</div>`;
    },
    tab_news() { return this.st.news.map((n) => `<div class="crNews ${n.type}"><small>${n.y} · wk ${n.w + 1}</small><b>${esc(n.title)}</b><span>${esc(n.body)}</span></div>`).join(""); },
    tab_stats() {
      const st = this.st, S = st.stats, a = st.attrs;
      const avg = S.rounds ? (S.strokes / S.rounds).toFixed(2) : "–", vp = S.rounds ? ((S.strokes - S.parSum) / S.rounds).toFixed(2) : "–";
      const bar = (n, k) => `<div class="crAt"><span>${n}</span><div><i style="width:${a[k]}%"></i></div><b>${Math.round(a[k])}</b></div>`;
      const hofPts = S.wins + S.majors * 4 + st.awards.filter((x) => x.who === "me").length * 2 + S.cups + this.assetFx("hof");
      return `<div class="crGrid"><div>${bar("Power", "drive")}${bar("Accuracy", "acc")}${bar("Approach", "app")}${bar("Short game", "sg")}${bar("Putting", "putt")}${bar("Composure", "comp")}
          <div class="msub">Potential ${st.potential} · growth x${st.growth}</div></div>
        <table class="crTbl"><tr><td>Events</td><td>${S.events}</td></tr><tr><td>Wins / Majors</td><td>${S.wins} / ${S.majors}</td></tr><tr><td>Top 10s</td><td>${S.top10}</td></tr>
          <tr><td>Cuts made</td><td>${S.cuts}/${S.cutsPlayed}</td></tr><tr><td>Scoring avg</td><td>${avg} (${vp} vs par)</td></tr><tr><td>Career earnings</td><td>${money(S.earnings)}</td></tr>
          <tr><td>Best finish</td><td>${S.best ? ord(S.best) : "–"}</td></tr><tr><td>Holes in one</td><td>${S.holeIn1}</td></tr><tr><td>Cup appearances</td><td>${S.cups} (${S.cupPts} pts)</td></tr>
          <tr><td>Hall of Fame</td><td>${st.hof ? "Inducted" : `${hofPts} / 25 points`}</td></tr></table></div>
        <h3>Season awards</h3>${st.awards.length ? `<table class="crTbl">${st.awards.slice().reverse().map((x) => `<tr class="${x.who === "me" ? "me" : ""}"><td>${x.year}</td><td>${esc(x.name)}</td><td>${esc(x.whoName)}</td></tr>`).join("")}</table>` : '<p class="msub">Awarded at the end of each season.</p>'}`;
    },
    tab_troph() {
      const T = this.st.trophies;
      return T.length ? `<div class="crTrophies">${T.map((t) => `<div class="crTro ${t.kind}"><div class="cup"></div><b>${esc(t.name)}</b><small>${t.year} · ${esc((COURSES[ci(t.course)] || {}).name || "")} · ${typeof t.tot === "number" ? tp(t.tot) : t.tot}</small></div>`).join("")}</div>` : '<p class="msub">Your trophy cabinet is empty. Go win something.</p>';
    },

    showEvent() {
      const UI = Golf.UI, ev = this.ev, b = this.board(), me = b.find((r) => r.me);
      const sunday = ev.round === (ev.nr || 4), tb = ev.tour === "college" ? this.teamBoard(b) : null;
      const rows = b.slice(0, 30); if (!rows.includes(me)) rows.push(me);
      UI.modal(`<div class="crKind">${esc(ev.name)} · ${esc(COURSES[ci(ev.course)].name)}</div><h2>Round ${ev.round}${sunday ? " — Final round" : ""}</h2>
        <div class="msub">You: ${me.pos} at ${tp(me.tot)}${ev.cutLine != null ? ` · cut fell at ${tp(ev.cutLine)}` : ""} · forecast: ${ev.weather}${ev.wxChange ? ` → ${ev.wxChange.to} later in the round` : ""}${ev.windTrend > 0.2 ? " · wind building in the afternoon" : ""}</div>
        ${ev.warmRound === ev.round ? `<div class="msub">Warm-up: ${ev.warm > 0.6 ? "dialed in — calmer opening holes" : ev.warm > 0.3 ? "a few loose ones" : "rusty — nerves early"}</div>` : `<div class="btns"><button class="btn mini" id="crWarm">Warm up on the range first (4 balls)</button></div>`}
        <div class="homeBtns">
          <button class="hbtn" data-mode="all"><b>Play it out</b><small>All 18 holes by hand</small></button>
          <button class="hbtn" data-mode="key"><b>Key moments</b><small>4 holes + key moments</small></button>
          <button class="hbtn" data-mode="sim"><b>Sim round</b><small>Simulate the whole round</small></button></div>
        ${tb ? `<div class="lbl">TEAM STANDINGS (best 4 of 5)</div><table class="crTbl">${tb.slice(0, 8).concat(tb.slice(0, 8).some((t) => t.mine) ? [] : tb.filter((t) => t.mine)).map((t) => `<tr class="${t.mine ? "me" : ""}"><td>${t.pos}</td><td>${esc(t.school)}</td><td>${tp(t.tot)}</td></tr>`).join("")}</table><div class="lbl">INDIVIDUAL</div>` : ""}
        ${this.boardTable(rows)}
        <div class="btns"><button class="btn alt" id="crHub">Save & back to hub</button></div>`, true);
      document.querySelectorAll("[data-mode]").forEach((x) => (x.onclick = () => this.playRound(x.dataset.mode)));
      $("crHub").onclick = () => { this.save(); this.showHub(); };
      if ($("crWarm")) $("crWarm").onclick = () => this.arcade("warmup", (frac) => { ev.warm = U.clamp(frac, 0, 1.2); ev.warmRound = ev.round; this.save(); this.showEvent(); });
    },
    boardTable(rows) {
      return `<table class="crTbl lb"><tr><th>Pos</th><th>Player</th><th>To par</th><th>Thru</th><th>R1</th><th>R2</th><th>R3</th><th>R4</th></tr>${rows.map((r) => `<tr class="${r.me ? "me" : ""} ${r.mc ? "mc" : ""}"><td>${r.pos}</td><td>${esc(r.me ? this.st.name : r.name)}${this.st.rivals[r.id] && this.st.rivals[r.id].on ? ' <span class="tag riv">RIVAL</span>' : ""}</td><td class="${r.tot < 0 ? "u" : ""}">${tp(r.tot)}</td><td>${r.thru >= 18 ? "F" : r.thru}</td>${[0, 1, 2, 3].map((k) => `<td>${r.rounds[k] || ""}</td>`).join("")}</tr>`).join("")}</table>`;
    },
    showRoundSummary() {
      const UI = Golf.UI, ev = this.ev, b = this.board(), me = b.find((r) => r.me);
      const missed = ev.mc.includes("me");
      UI.modal(`<div class="crKind">${esc(ev.name)}</div><h2>Round ${ev.round} complete</h2>
        <div class="msub">You shot ${this.myRoundLine()} · ${missed ? "<b class='neg'>Missed the cut</b>" : `${me.pos} at ${tp(me.tot)}`}${ev.round === 2 && !ev.noCut && ev.cutLine != null ? ` · cut: ${tp(ev.cutLine)}` : ev.teamCut && ev.round === 2 ? " · NCAA cut: top 15 teams + 9 individuals" : ""}</div>
        ${this.boardTable(b.slice(0, 15).concat(b.slice(0, 15).includes(me) ? [] : [me]))}
        <div class="btns"><button class="btn" id="crNext">${missed || ev.round >= (ev.nr || 4) ? "Final results" : `On to round ${ev.round + 1}`}</button></div>`, true);
      $("crNext").onclick = () => this.nextRound();
    },
    showWeekSummary(res, mine, lines) {
      const UI = Golf.UI, W = this.st.world;
      const my = res && res.teams && res.teams.find((t) => t.mine);
      if (my) lines = lines.concat([`Team: ${esc(my.school)} ${ord(my.pos)} of ${res.teams.length} (${tp(my.tot)})`]);
      UI.modal(`<h2>${res ? esc(res.name) : "A week off"}</h2>${res ? `<div class="msub">Winner: <b>${esc(res.winner === "me" ? this.st.name : W[res.winner].name)}</b> (${tp(res.rows[0].tot)})${res.playoff ? " — in a playoff" : ""}</div>` : ""}
        ${lines.map((l) => `<p>${l}</p>`).join("")}
        ${res ? `<table class="crTbl">${res.rows.slice(0, 10).concat(mine && (mine.pos === "MC" || mine.pos > 10) ? [mine] : []).map((r) => `<tr class="${r.id === "me" ? "me" : ""}"><td>${r.pos === "MC" ? "MC" : r.pos}</td><td>${esc(r.id === "me" ? this.st.name : W[r.id].name)}</td><td>${tp(r.tot)}</td><td>${money(r.money)}</td></tr>`).join("")}</table>` : ""}
        <div class="btns"><button class="btn" id="crOk">Continue</button></div>`, true);
      $("crOk").onclick = () => this.showHub();
    },
    showSeasonSummary() {
      const UI = Golf.UI, s = this.st.seasonSummary || { year: this.st.year - 1, lines: [] };
      UI.modal(`<h2>${s.year} season review</h2>${s.lines.map((l) => `<p>${l}</p>`).join("")}<p>World ranking: <b>${ord(this.owgrRank())}</b></p>
        <div class="btns"><button class="btn" id="crOk">Start the ${this.st.year} season</button></div>`, true);
      $("crOk").onclick = () => this.showHub();
    },
    showCupIntro(cup) {
      const UI = Golf.UI, W = this.st.world, nm = (id) => esc(id === "me" ? this.st.name : W[id].name);
      const list = (t) => `<div><h3>${TEAMS[t]}</h3>${cup.teams[t].auto.map((id) => `<div class="${id === "me" ? "me" : ""}">${nm(id)}</div>`).join("")}<div class="msub">Captain's picks</div>${cup.teams[t].picks.map((id) => `<div class="${id === "me" ? "me" : ""}">${nm(id)}</div>`).join("")}</div>`;
      UI.modal(`<h2>${cup.name} ${this.st.year}</h2><div class="msub">${esc(COURSES[ci(cup.course)].name)} (venue stand-in) · ${cup.mine === "auto" ? "You qualified automatically!" : cup.mine === "pick" ? "You're a captain's pick!" : "You didn't make the team this time."}</div>
        <div class="crTeams">${list(cup.my)}${list(cup.opp)}</div>
        <div class="btns"><button class="btn" id="crCup">${cup.mine ? "Head to the first tee" : "Watch the results"}</button></div>`, true);
      $("crCup").onclick = () => this.startCup(cup);
    },
    showCup() {
      const UI = Golf.UI, cup = this.st.cup, W = this.st.world, nm = (id) => esc(id === "me" ? this.st.name : W[id].name);
      if (cup.si >= cup.sessions.length) return this.showCupFinal();
      const S = cup.sessions[cup.si], myM = S.m.find((m) => m.a.includes("me"));
      const prev = cup.si > 0 ? cup.sessions[cup.si - 1] : null;
      UI.modal(`<h2>${cup.name}</h2><div class="crScore"><span>${TEAMS[cup.my]} <b>${cup.score[cup.my]}</b></span><span><b>${cup.score[cup.opp]}</b> ${TEAMS[cup.opp]}</span></div>
        ${prev ? `<div class="lbl">LAST SESSION (${prev.fmt})</div><table class="crTbl">${prev.m.map((m) => `<tr class="${m.a.includes("me") ? "me" : ""}"><td>${m.a.map(nm).join(" / ")}</td><td>${m.res.pa > m.res.pb ? "won" : m.res.pa < m.res.pb ? "lost" : "halved"} ${m.res.txt}</td><td>${m.b.map(nm).join(" / ")}</td></tr>`).join("")}</table>` : ""}
        <div class="lbl">NEXT: DAY ${S.day} ${S.fmt.toUpperCase()}</div>
        ${myM ? `<p>You${myM.a.length > 1 ? " and " + nm(myM.a.find((x) => x !== "me")) : ""} vs ${myM.b.map(nm).join(" & ")}</p>
          <div class="homeBtns"><button class="hbtn" id="cpPlay"><b>Play the match</b><small>Hole by hole until it's decided</small></button><button class="hbtn" id="cpSim"><b>Sim the match</b><small></small></button></div>`
        : `<div class="homeBtns"><button class="hbtn" id="cpSim"><b>Sim the session</b><small>${cup.mine ? "You're sitting this one out" : ""}</small></button></div>`}`, true);
      const a = $("cpPlay"); if (a) a.onclick = () => this.playCupSession(true);
      $("cpSim").onclick = () => this.playCupSession(false);
    },
    showCupFinal() {
      const cup = this.st.cup, a = cup.score[cup.my], b = cup.score[cup.opp];
      Golf.UI.modal(`<h2>${cup.name}: ${a > b ? TEAMS[cup.my] + " win!" : a < b ? TEAMS[cup.opp] + " win" : "Tied"}</h2><div class="crScore"><span>${TEAMS[cup.my]} <b>${a}</b></span><span><b>${b}</b> ${TEAMS[cup.opp]}</span></div>
        <div class="btns"><button class="btn" id="crOk">On to next season</button></div>`, true);
      $("crOk").onclick = () => this.finishCup();
    },
  };

  Golf.Career = Career;
})();
