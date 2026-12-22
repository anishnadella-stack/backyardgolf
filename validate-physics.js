/* ============================================================================
 * Physics validation suite (v25) — reproducible launch-monitor style report.
 *
 *   node tools/validate-physics.js                → prints a summary
 *   node tools/validate-physics.js --json out.json → writes every measurement
 *   node tools/validate-physics.js --compare base.json --md → before/after markdown
 *
 * Every number comes from the game's own shared engine (Shot.delivery →
 * Impact.impact → Physics.simulate). Nothing here is fitted or adjusted.
 * Measured: club speed, ball speed, smash, launch, spin, carry, total,
 * apex, descent angle, lateral, rollout — for all 20 full-swing clubs, both
 * profiles; strike matrix (centre/heel/toe/high/low/thin/fat); equipment
 * configurations; ground conditions.
 * ==========================================================================*/
const vm = require("vm"), fs = require("fs"), path = require("path");
global.window = global;
const ROOT = path.join(__dirname, "..");
const find = (f) => [path.join(ROOT, "js", f), path.join(ROOT, f), path.join(__dirname, f)].find((p) => fs.existsSync(p));
const quiet = console.log; console.log = () => {};
for (const f of ["config.js", "environment.js", "physics.js", "impact.js", "clubs.js", "shot.js", "putting.js", "tests.js"]) vm.runInThisContext(fs.readFileSync(find(f), "utf8"), { filename: f });
console.log = quiet;

const T = Golf.Tests, MPH = Golf.MPH, ALL = ["D", "3W", "5W", "7W", "3H", "4H", "5H", "2i", "3i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "GW", "SW", "LW", "XW"];
const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;

function clubFor(id) { Golf.Clubs.setBag([...ALL, "P"].slice(0, 21)); return Golf.Clubs.byId(id); }

/** A centred, neutral shot through the full game chain onto a given surface. */
function stockShot(club, { surface = "fairway", firmness = 1, slopeY = 0, weather = "clear", eq = null, ball = null } = {}) {
  Golf.Env.weather = weather; Golf.Env.reset({ firmness });
  const hole = T.testHole({ surface, slopeY });
  const prevEq = Golf.Shot.equip;
  if (eq || ball) Golf.Shot.equip = () => ({ look: eq && eq.look, fittings: (eq && eq.fittings) || [], level: 1, ball: ball || "spin", ballAdj: null });
  const ctx = { club, lie: club.id === "D" ? "tee" : "fairway", type: "normal", shape: { curve: 0, height: 0, spin: 0 }, aim: 0, pos: { x: 0, y: 0, z: 0 }, hole, deterministic: true, stock: !(eq || ball) };
  const { launch, factors } = Golf.Shot.computeLaunch(ctx);
  const s = Golf.Physics.simulate(launch, hole, { noWind: true, rng: () => 0.5 });
  Golf.Shot.equip = prevEq; Golf.Env.weather = "clear"; Golf.Env.reset({});
  return { clubMph: r1(club.clubSpeed), ball: r1(launch.speed / MPH), smash: r3(factors.smash), launch: r1(launch.launchDeg), spin: Math.round(launch.spinRpm),
    carry: r1(s.carry), total: r1(s.total), roll: r1(s.total - s.carry), apex: r1(s.apex), land: r1(s.landAngle), lateral: r1(s.rest.x), result: s.result };
}

/** Strike matrix through the raw impact model (same head, delivery and ball as the game). */
function strikes(club) {
  const y0 = club.id === "D" ? Golf.Clubs.profile.teeY || 0 : 0, wood = club.type === "wood" || club.type === "hybrid";
  const loftNow = club.loft + Golf.Clubs.deliveryFor(club).loftDelta;
  const cases = { centre: {}, toe10: { strikeX: 10 }, heel10: { strikeX: -10 }, high10: { strikeY: y0 + 10 }, low10: { strikeY: y0 - 10 },
    thin: wood ? { strikeY: y0 - 15 } : { strikeY: -14, dynLoft: loftNow - 3, friction: 0.6 }, fat6: { fatMm: 6, friction: 0.6 } };
  const out = {};
  for (const [k, d] of Object.entries(cases)) {
    const r = T.impactRaw(club, { strikeY: y0, ...d });
    out[k] = { ball: r1(r.I.speed / MPH), launch: r1(r.I.launchDeg), start: r1(r.I.startDeg), spin: Math.round(r.I.spinRpm), tilt: r1(r.I.tiltDeg), carry: r1(r.carry), total: r1(r.total), lateral: r1(r.lat) };
  }
  return out;
}

function run() {
  const res = { version: Golf.VERSION, profiles: {}, strikes: {}, equipment: {}, ground: {} };
  for (const pk of ["tour", "amateur"]) {
    Golf.Clubs.init(pk); Golf.Clubs.setBag([...ALL, "P"]); Golf.Clubs.init(pk);
    res.profiles[pk] = {}; res.strikes[pk] = {};
    for (const id of ALL) {
      const c = Golf.Clubs.byId(id); if (!c) continue;
      res.profiles[pk][id] = stockShot(c);
      res.strikes[pk][id] = strikes(c);
    }
  }
  Golf.Clubs.init("tour");
  // equipment configurations (tour profile, measured through the engine)
  const C = (id) => Golf.Clubs.byId(id);
  const eqs = { "7i stock": ["7i", null], "7i blade (mb)": ["7i", { look: "mb" }], "7i SGI": ["7i", { look: "sgi" }], "7i players-distance": ["7i", { look: "pd" }],
    "D stock": ["D", null], "D low-spin": ["D", { look: "lowspin" }], "D max": ["D", { look: "max" }], "D draw": ["D", { look: "draw" }],
    "D power fitting": ["D", { fittings: ["power"] }], "D correction fitting": ["D", { fittings: ["correction"] }], "D launch fitting": ["D", { fittings: ["launch"] }] };
  for (const [k, [id, eq]] of Object.entries(eqs)) {
    const c = C(id), s = stockShot(c, { eq }), B = Golf.Equipment.build(c, eq, c.clubSpeed);
    const mis = T.impactRaw(c, { strikeX: 12, strikeY: id === "D" ? Golf.Clubs.profile.teeY : 0, eq }), cen = T.impactRaw(c, { strikeY: id === "D" ? Golf.Clubs.profile.teeY : 0, eq });
    res.equipment[k] = { ...s, mishitKeep: r3(mis.I.speed / cen.I.speed), mishitCarryLoss: r1(cen.carry - mis.carry), strikeSdMul: r3(B.strikeMul), faceMul: r3(B.faceMul) };
  }
  for (const ball of ["spin", "distance", "generic"]) res.equipment[`SW ball ${ball}`] = stockShot(C("SW"), { ball });
  // ground conditions: stock shots landing on each surface / firmness / slope
  for (const id of ["D", "5i", "7i", "9i", "PW", "SW"]) {
    const g = (res.ground[id] = {});
    g.fairway = stockShot(C(id)); g.fairwayFirm = stockShot(C(id), { firmness: 1.3 }); g.fairwaySoft = stockShot(C(id), { firmness: 0.85 });
    g.fairwayWet = stockShot(C(id), { weather: "rain" }); g.green = stockShot(C(id), { surface: "green" }); g.rough = stockShot(C(id), { surface: "rough" });
    g.downslope3 = stockShot(C(id), { slopeY: -3 }); g.upslope3 = stockShot(C(id), { slopeY: 3 });
  }
  return res;
}

function md(cur, base) {
  const L = [], BT = Golf.Clubs.BENCH.tour;
  const d = (a, b, k = 1) => (b == null || a == null ? "" : ` (${a - b >= 0 ? "+" : ""}${(a - b).toFixed(k)})`);
  for (const pk of ["tour", "amateur"]) {
    L.push(`\n### ${pk === "tour" ? "Tour" : "Amateur"} profile — centred stock shot, fairway${base ? " (V24 → V25, change in brackets)" : ""}\n`);
    L.push("| Club | Ball mph | Smash | Launch ° | Spin | Apex yd | Land ° | Carry | Total | Roll | Benchmark carry / land |");
    L.push("|---|---|---|---|---|---|---|---|---|---|---|");
    for (const id of ALL) {
      const c = cur.profiles[pk][id], b = base && base.profiles[pk][id]; if (!c) continue;
      const bm = pk === "tour" && BT[id] ? `${BT[id][6]} / ${BT[id][5]}° (TrackMan)` : "estimate";
      const f = (k, n = 1) => (b ? `${b[k]} → ${c[k]}${d(c[k], b[k], n)}` : `${c[k]}`);
      L.push(`| ${id} | ${f("ball")} | ${f("smash", 3)} | ${f("launch")} | ${f("spin", 0)} | ${f("apex")} | ${f("land")} | ${f("carry")} | ${f("total")} | ${f("roll")} | ${bm} |`);
    }
  }
  L.push("\n### Strike matrix (tour driver, 7-iron, PW; ±10 mm from the player's mean strike)\n");
  L.push("| Club | Strike | Ball mph | Launch ° | Start ° | Spin | Tilt ° | Carry | Total | Lateral |"); L.push("|---|---|---|---|---|---|---|---|---|---|");
  for (const id of ["D", "7i", "PW"]) for (const [k, v] of Object.entries(cur.strikes.tour[id])) {
    const b = base && base.strikes.tour[id] && base.strikes.tour[id][k];
    const f = (kk, n = 1) => (b ? `${b[kk]} → ${v[kk]}` : `${v[kk]}`);
    L.push(`| ${id} | ${k} | ${f("ball")} | ${f("launch")} | ${f("start")} | ${f("spin")} | ${f("tilt")} | ${f("carry")} | ${f("total")} | ${f("lateral")} |`);
  }
  L.push("\n### Equipment configurations (tour, centred stock shot; mishit = 12 mm toe)\n");
  L.push("| Config | Ball mph | Spin | Carry | Mishit keeps ball speed | Mishit carry loss | Strike scatter × | Face error × |"); L.push("|---|---|---|---|---|---|---|---|");
  for (const [k, v] of Object.entries(cur.equipment)) L.push(`| ${k} | ${v.ball} | ${v.spin} | ${v.carry} | ${v.mishitKeep != null ? (v.mishitKeep * 100).toFixed(1) + "%" : "—"} | ${v.mishitCarryLoss ?? "—"} | ${v.strikeSdMul ?? "—"} | ${v.faceMul ?? "—"} |`);
  L.push("\n### Ground conditions (roll after landing, yd)\n");
  const gk = ["fairway", "fairwayFirm", "fairwaySoft", "fairwayWet", "green", "rough", "downslope3", "upslope3"];
  L.push("| Club | " + gk.join(" | ") + " |"); L.push("|---|" + gk.map(() => "---").join("|") + "|");
  for (const [id, g] of Object.entries(cur.ground)) L.push(`| ${id} | ` + gk.map((k) => { const b = base && base.ground[id] && base.ground[id][k]; return b ? `${b.roll} → ${g[k].roll}` : `${g[k].roll}`; }).join(" | ") + " |");
  return L.join("\n");
}

const res = run();
const ai = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
if (ai("--json")) fs.writeFileSync(ai("--json"), JSON.stringify(res, null, 1));
const base = ai("--compare") ? JSON.parse(fs.readFileSync(ai("--compare"), "utf8")) : null;
if (process.argv.includes("--md")) console.log(md(res, base));
else if (!ai("--json")) { const t = res.profiles.tour; console.log(ALL.map((id) => `${id} carry ${t[id].carry} land ${t[id].land} roll ${t[id].roll}`).join("\n")); }
module.exports = { run, md };
