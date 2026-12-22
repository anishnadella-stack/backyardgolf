/* ============================================================================
 * Frame audit (v25): checks the shot timelines the renderer plays back for
 * defects a viewer would see — teleporting, kinks in flight, wrong-way
 * bounces, implausibly abrupt stops, the ball under the ground, and
 * a landing point that differs from the reported carry.
 *   node tools/audit-frames.js      (exit code 1 if any defect is found)
 * ==========================================================================*/
const vm = require("vm"), fs = require("fs"), path = require("path");
global.window = global;
const ROOT = path.join(__dirname, "..");
const find = (f) => [path.join(ROOT, "js", f), path.join(ROOT, f), path.join(__dirname, f)].find((p) => fs.existsSync(p));
const quiet = console.log; console.log = () => {};
for (const f of ["config.js", "environment.js", "physics.js", "impact.js", "clubs.js", "shot.js", "putting.js", "tests.js"]) vm.runInThisContext(fs.readFileSync(find(f), "utf8"), { filename: f });
console.log = quiet;
const YD = Golf.YD, T = Golf.Tests;
const ALL = ["D", "3W", "5W", "7W", "3H", "4H", "5H", "2i", "3i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "GW", "SW", "LW", "XW", "P"];
Golf.Clubs.setBag(ALL); Golf.Clubs.init("tour");

function audit(name, launch, hole, opts = {}) {
  const s = Golf.Physics.simulate(launch, hole, { noWind: !opts.wind, rng: opts.rng || (() => 0.5) });
  const fr = s.frames, issues = [];
  let maxStep = 0, maxDecel = 0, prevV = null, firstGround = null, airKink = 0;
  for (let k = 1; k < fr.length; k++) {
    const a = fr[k - 1], b = fr[k], dt = b.t - a.t;
    if (dt <= 0) { if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 0.02) issues.push(`zero-time jump ${(Math.hypot(b.x - a.x, b.y - a.y) * YD).toFixed(2)} m at t=${b.t.toFixed(2)}`); continue; }
    const vx = (b.x - a.x) * YD / dt, vy = (b.y - a.y) * YD / dt, vz = (b.z - a.z) * YD / dt, sp = Math.hypot(vx, vy, vz);
    maxStep = Math.max(maxStep, sp);
    if (sp > (launch.speed || 1) * 1.05 + 1) issues.push(`speed ${sp.toFixed(1)} m/s above launch speed at t=${b.t.toFixed(2)} (teleport)`);
    const gz = hole.heightAt(b.x, b.y) + Golf.CONFIG.physics.ballRadius / YD;
    if (b.z < gz - 0.02 && b.m !== 0) issues.push(`below ground ${((gz - b.z) * YD * 100).toFixed(1)} cm at t=${b.t.toFixed(2)}`);
    if (firstGround == null && b.z <= gz + 0.005 && b.t > 0.2) firstGround = b;
    const nearBounce = s.events.some((e) => (e.type === "bounce" || e.type === "plug" || e.type === "tree") && Math.abs(e.t - b.t) < 0.07);
    if (prevV && a.m === 0 && b.m === 0 && !nearBounce) {
      const dv = Math.hypot(vx - prevV[0], vy - prevV[1], vz - prevV[2]) / dt;   // in-flight acceleration magnitude
      airKink = Math.max(airKink, dv);
    }
    if (prevV && b.m !== 0 && a.m !== 0) {
      const h0 = Math.hypot(prevV[0], prevV[1]), h1 = Math.hypot(vx, vy);
      if (h0 - h1 > 0) maxDecel = Math.max(maxDecel, (h0 - h1) / dt);
    }
    prevV = [vx, vy, vz];
  }
  if (airKink > 40 * 9.81) issues.push(`in-flight acceleration ${(airKink / 9.81).toFixed(0)} g (kink)`);
  const sand = s.events.some((e) => e.surface === "bunker") || (s.restSurface === "bunker");
  if (maxDecel > 80 && !sand) issues.push(`ground deceleration ${maxDecel.toFixed(0)} m/s² (abrupt stop)`);
  // bounce direction: after each bounce the horizontal motion should keep its sign unless a spin-back is reported
  const spinback = s.events.some((e) => e.type === "spinback");
  const bounces = s.events.filter((e) => e.type === "bounce");
  for (const e of bounces) {
    const i = fr.findIndex((f) => f.t > e.t + 1e-6); if (i < 2 || i >= fr.length - 1) continue;
    const pre = fr.findIndex((f) => f.t >= e.t - 1e-6) - 1; if (pre < 1) continue;
    const dIn = [fr[pre].x - fr[pre - 1].x, fr[pre].y - fr[pre - 1].y], dOut = [fr[i + 1].x - fr[i].x, fr[i + 1].y - fr[i].y];
    const dotp = dIn[0] * dOut[0] + dIn[1] * dOut[1], m = Math.hypot(...dIn) * Math.hypot(...dOut);
    const vOut = Math.hypot(...dOut) * YD / Math.max(1e-6, fr[i + 1].t - fr[i].t);   // a near-vertical check-hop (< 0.3 m/s) is not a reversal
    if (m > 1e-6 && dotp / m < -0.2 && !spinback && vOut > 0.3) issues.push(`bounce reverses direction without spin-back at t=${e.t.toFixed(2)}`);
  }
  // reported carry vs the landing frame
  if (firstGround && s.carry > 1) { const fc = Math.hypot(firstGround.x - fr[0].x, firstGround.y - fr[0].y); if (Math.abs(fc - s.carry) > 0.75) issues.push(`carry ${s.carry.toFixed(1)} vs landing frame ${fc.toFixed(1)} yd`); }
  return { name, issues, carry: s.carry, total: s.total, frames: fr.length };
}

const out = [], hole = (surf, o = {}) => T.testHole({ surface: surf, ...o });
const launchOf = (id, o = {}) => { Golf.Shot.forceStrike = o.strike || null;
  const c = Golf.Clubs.byId(id), h = hole(o.surface || "fairway", o.hole || {});
  Golf.Env.reset({ firmness: o.firm || 1 });
  const r = Golf.Shot.computeLaunch({ club: c, lie: o.lie || (id === "D" ? "tee" : "fairway"), type: o.type || "normal", shape: { curve: o.curve || 0, height: 0, spin: o.spin || 0 }, aim: 0, pos: { x: 0, y: 0, z: 0 }, hole: h, deterministic: true, plugged: o.plugged });
  Golf.Shot.forceStrike = null; return [r.launch, h]; };
const cases = [];
for (const id of ALL.filter((x) => x !== "P")) for (const surf of ["fairway", "green", "rough", "bunker"]) cases.push([`${id} → ${surf}`, id, { surface: surf }]);
for (const id of ["D", "7i", "PW"]) for (const [k, st] of Object.entries({ toe: { x: 12 }, heel: { x: -12 }, high: { y: 10 }, low: { y: -10 }, thin: { low: -8 }, fat: { low: 9 } })) cases.push([`${id} ${k} strike`, id, { strike: st, lie: id === "D" && (k === "thin" || k === "fat") ? "fairway" : undefined }]);
for (const [id, type, lie] of [["D", "stinger", "tee"], ["7i", "punch", "fairway"], ["PW", "pitch", "fairway"], ["PW", "chip", "fairway"], ["LW", "flop", "fairway"], ["SW", "spinner", "fairway"], ["SW", "splash", "bunker"]])
  for (const surf of ["fairway", "green"]) cases.push([`${id} ${type} from ${lie} → ${surf}`, id, { type, lie, surface: surf }]);
for (const id of ["7i", "SW"]) cases.push([`${id} max backspin → green`, id, { spin: 1, surface: "green" }], [`${id} plugged lie`, id, { lie: "bunker", plugged: true }]);
for (const id of ["5i", "9i"]) for (const [nm, o] of [["downslope 5%", { hole: { slopeY: -5 } }], ["upslope 5%", { hole: { slopeY: 5 } }], ["side slope 5%", { hole: { slopeX: 5 } }], ["firm", { firm: 1.4 }]]) cases.push([`${id} → fairway ${nm}`, id, o]);
for (const [name, id, o] of cases) { const [L, h] = launchOf(id, o); out.push(audit(name, L, h)); }
// putts
for (const ft of [5, 20, 60]) for (const sl of [0, 3]) { Golf.Env.reset({}); const h = hole("green", { slopeX: sl }); const L = Golf.Putting.launch({ pos: { x: 0, y: 0, z: 0 }, aim: 0, power: Math.min(1, ft / 40), scaleYd: 40 / 3, deterministic: true }); out.push(audit(`putt ${ft} ft side ${sl}%`, L, h)); }

const bad = out.filter((o) => o.issues.length);
console.log(`frame audit: ${out.length} shot timelines, ${bad.length} with defects`);
for (const b of bad) console.log(`  ${b.name}: ${b.issues.slice(0, 4).join("; ")}`);
if (process.argv.includes("--json")) fs.writeFileSync(process.argv[process.argv.indexOf("--json") + 1], JSON.stringify(out, null, 1));
process.exitCode = bad.length ? 1 : 0;
