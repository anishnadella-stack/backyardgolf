/* ============================================================================
 * Physics calibration (v24) — run with:  node tools/calibrate-physics.js [--fit]
 *
 * What is fitted, and to what:
 *   GLOBAL constants (one set for every club): aerodynamics (cdA, cdS, clA, clP,
 *   spinDecayK) and impact (corSlope, η(δ) = etaA + etaB·δ/30 + etaC·(δ/30)²),
 *   by Nelder–Mead against the TrackMan PGA Tour averages in Golf.Clubs.BENCH.tour
 *   (ball speed, spin, apex, landing angle, carry, for D, 3W, 5W, 3H, 3i–PW).
 *   PER CLUB: only loftDelta (dynamic − static loft, a measured delivery value),
 *   solved so the simulated LAUNCH ANGLE matches TrackMan's launch angle.
 * Nothing else is per-club: carry, ball speed, spin, apex and landing angle are
 * predictions of the model and are reported against the benchmark.
 * Without --fit it only prints the report for the constants in js/config.js.
 * ==========================================================================*/
const vm = require("vm"), fs = require("fs"), path = require("path");
global.window = global;
const ROOT = path.join(__dirname, "..");
const find = (f) => [path.join(ROOT, "js", f), path.join(ROOT, f), path.join(__dirname, f), path.join(__dirname, "js", f)].find((p) => fs.existsSync(p));
for (const f of ["config.js", "environment.js", "physics.js", "impact.js", "clubs.js", "shot.js", "putting.js", "tests.js"]) vm.runInThisContext(fs.readFileSync(find(f), "utf8"), { filename: f });
Golf.Env.reset({}); Golf.Clubs.init("tour");

const BT = Golf.Clubs.BENCH.tour, IDS = Object.keys(BT);
const PH = Golf.CONFIG.physics, IM = Golf.CONFIG.impact;
const TP = Golf.Clubs.profile;
const KEYS = [[PH, "cdA"], [PH, "cdS"], [PH, "cdSat"], [PH, "cdRe"], [PH, "clA"], [PH, "clP"], [PH, "clMax"], [PH, "cdSub"], [PH, "reCrit", 1e4], [PH, "crisisS"], [PH, "spinDecayK", 1e-5], [IM, "corSlope", 0.001], [IM, "etaA"], [IM, "etaB"], [IM, "etaC"], [IM, "gearEff"], [IM, "corIronAdj", 0.01], [IM, "corWoodAdj", 0.01], [TP, "teeY"], [TP, "turfWoodY"]];
// physically defensible ranges (penalised outside)
const BOUNDS = { cdA: [0.17, 0.27], cdS: [0, 0.5], clA: [0.2, 1.2], clP: [0.3, 1], spinDecayK: [1e-5, 4e-5], corSlope: [-0.004, 0.008], etaA: [0.5, 1.6], etaB: [-1, 2.2], cdRe: [-0.06, 0.06], etaC: [-1, 1], gearEff: [0.2, 1], corIronAdj: [-0.12, 0.05], corWoodAdj: [-0.03, 0.05], teeY: [2.5, 4.5], turfWoodY: [-9, 0], cdSat: [0.15, 3], clMax: [0.3, 0.6], cdSub: [0, 0.25], reCrit: [3.5e4, 7e4], crisisS: [0.08, 3] };
const outOfBounds = () => KEYS.reduce((a, [o, k]) => { const b = BOUNDS[k]; if (!b) return a; const v = o[k], w = (b[1] - b[0]) * 0.02; return a + (v < b[0] ? ((b[0] - v) / w) ** 2 : v > b[1] ? ((v - b[1]) / w) ** 2 : 0); }, 0);
const get = () => KEYS.map(([o, k, s]) => o[k] / (s || 1));
const set = (x) => KEYS.forEach(([o, k, s], i) => (o[k] = x[i] * (s || 1)));

function launchFor(c) {
  const { launch, factors } = Golf.Shot.computeLaunch({ club: c, lie: c.id === "D" ? "tee" : "fairway", type: "normal", shape: { curve: 0, height: 0, spin: 0 }, aim: 0, pos: { x: 0, y: 0, z: 0 }, hole: Golf.Physics.FLAT, deterministic: true, stock: true });
  return { launch, factors };
}
function solveLoft(c, target) {
  const TD = Golf.Clubs.TOUR_DELIVERY[c.id];
  let a = TD.loftDelta, fa = launchFor(c).launch.launchDeg - target;
  let b = a + 1; TD.loftDelta = b; let fb = launchFor(c).launch.launchDeg - target;
  for (let i = 0; i < 12 && Math.abs(fb) > 0.01; i++) { const n = b - fb * (b - a) / (fb - fa || 1e-9); a = b; fa = fb; b = n; TD.loftDelta = b; fb = launchFor(c).launch.launchDeg - target; }
}
function evaluate(report, stage) {
  let err = 0; const rows = [];
  for (const id of IDS) {
    const c = Golf.Clubs.byId(id), b = BT[id]; if (!c) continue;
    solveLoft(c, b[2]);
    const { launch, factors } = launchFor(c);
    const ball = launch.speed / Golf.MPH, spin = launch.spinRpm;
    if (stage === "impact") { const e1 = [(ball - b[1]) / 1.0, (spin - b[3]) / 150]; err += e1[0] ** 2 + e1[1] ** 2; continue; }
    const s = Golf.Physics.simulate(launch, Golf.Physics.FLAT, { rho: Golf.Physics.standardRho(), noWind: true, rng: () => 0.5, stopAtLanding: !report });
    const e = stage === "aero" ? [0, 0, (s.apex - b[4]) / 1.5, (s.landAngle - b[5]) / 1.5, (s.carry - b[6]) / 2] : [(ball - b[1]) / 1.5, (spin - b[3]) / 200, (s.apex - b[4]) / 1.5, (s.landAngle - b[5]) / 1.5, (s.carry - b[6]) / 2];
    // the driver and 7-iron matter most to play; v25 also weights the two V24 failures (PW carry, long-iron descent)
    if (stage !== "impact" && id === "PW") e[4] *= 1.6;
    if (stage !== "impact" && (id === "3i" || id === "4i" || id === "5i")) e[3] *= 1.5;
    err += e.reduce((a, v) => a + v * v, 0) * (id === "D" ? 3 : id === "7i" ? 2 : 1);
    rows.push({ id, ball, spin, apex: s.apex, land: s.landAngle, carry: s.carry, total: s.total, launch: launch.launchDeg, smash: factors.smash, dyn: factors.dynLoft, spinLoft: factors.spinLoft, b });
  }
  // plausibility: wedges (no benchmark) must keep smash ≥ 1.02 with the fitted COR law
  for (const id of ["GW", "SW", "LW", "XW"]) { const c = Golf.Clubs.byId(id); const sm = launchFor(c).factors.smash; if (sm < 1.0) err += ((1.0 - sm) / 0.02) ** 2; }
  if (report) {
    console.log("club |  ball (TM)   | launch (TM) |  spin (TM)    | apex (TM)  | land (TM)  | carry (TM)   | smash  dynLoft spinLoft");
    for (const r of rows) console.log(`${r.id.padEnd(4)} | ${r.ball.toFixed(1)} (${r.b[1]}) | ${r.launch.toFixed(1)} (${r.b[2]}) | ${Math.round(r.spin)} (${r.b[3]}) | ${r.apex.toFixed(1)} (${r.b[4]}) | ${r.land.toFixed(1)} (${r.b[5]}) | ${r.carry.toFixed(1)} (${r.b[6]}) | ${r.smash.toFixed(3)}  ${r.dyn.toFixed(1)}  ${r.spinLoft.toFixed(1)}`);
    console.log("rms error score", Math.sqrt(err / rows.length).toFixed(3));
  }
  return err;
}

function nelderMead(f, x0, iters = 1600, step = 0.08) {
  const n = x0.length; let P = [x0.slice()];
  for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] *= 1 + step; if (x[i] === 0) x[i] = step; P.push(x); }
  let F = P.map(f);
  for (let it = 0; it < iters; it++) {
    const idx = F.map((v, i) => i).sort((a, b) => F[a] - F[b]); P = idx.map((i) => P[i]); F = idx.map((i) => F[i]);
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += P[i][j] / n;
    const xr = c.map((v, j) => v + (v - P[n][j])), fr = f(xr);
    if (fr < F[0]) { const xe = c.map((v, j) => v + 2 * (v - P[n][j])), fe = f(xe); if (fe < fr) { P[n] = xe; F[n] = fe; } else { P[n] = xr; F[n] = fr; } }
    else if (fr < F[n - 1]) { P[n] = xr; F[n] = fr; }
    else { const xc = c.map((v, j) => v + 0.5 * (P[n][j] - v)), fc = f(xc); if (fc < F[n]) { P[n] = xc; F[n] = fc; } else { for (let i = 1; i <= n; i++) { P[i] = P[i].map((v, j) => P[0][j] + 0.5 * (v - P[0][j])); F[i] = f(P[i]); } } }
    if (it % 350 === 0) console.log("iter", it, "score", F[0].toFixed(2));
  }
  return P[0];
}

if (process.argv.includes("--fit")) {
  // stage 1: impact constants → ball speed & spin;  stage 2: aerodynamic constants → apex, landing angle, carry
  const fitSub = (idx, stage, rounds) => {
    const base = get();
    const sub = (y) => { const x = base.slice(); idx.forEach((k, i) => (x[k] = y[i])); return x; };
    let y = idx.map((k) => base[k]);
    for (let r = 0; r < rounds; r++) y = nelderMead((yy) => { set(sub(yy)); return evaluate(false, stage) + outOfBounds() * 50; }, y.map((v) => v || 0.05), 700, 0.15);
    set(sub(y));
  };
  const IMP = KEYS.map((k, i) => (k[0] === IM || k[0] === TP ? i : -1)).filter((i) => i >= 0), AER = KEYS.map((k, i) => (k[0] === PH ? i : -1)).filter((i) => i >= 0);
  for (let pass = 0; pass < 3; pass++) { fitSub(IMP, "impact", 2); fitSub(AER, "aero", 2); }
  console.log("\nFitted constants:");
  KEYS.forEach(([o, k]) => console.log(`  ${k}: ${+o[k].toPrecision(4)}`));
  console.log("  loftDelta:", Object.fromEntries(IDS.map((id) => [id, +Golf.Clubs.TOUR_DELIVERY[id].loftDelta.toFixed(2)])));
}
if (process.argv.includes("--md")) {
  // Markdown calibration report (both profiles, every club) — writes PHYSICS_V24.md tables to stdout
  const f1 = (v) => (v == null ? "—" : (+v).toFixed(1)), f3 = (v) => (+v).toFixed(3), out = [];
  for (const pk of ["tour", "amateur"]) {
    const rows = Golf.Tests.calibration(pk);
    out.push(`\n### ${pk === "tour" ? "Tour profile (benchmark: TrackMan PGA Tour averages)" : "Amateur profile (benchmark: USGA recreational smash only)"}\n`);
    out.push("| Club | Club mph | Ball mph | Smash | Launch ° | Spin rpm | Apex yd | Land ° | Carry yd | Total yd | Benchmark (ball / launch / spin / apex / land / carry) | Source |");
    out.push("|---|---|---|---|---|---|---|---|---|---|---|---|");
    for (const r of rows) {
      const b = r.bench, bm = b ? `${b[1]} / ${b[2]} / ${b[3]} / ${b[4] ?? "—"} / ${b[5]} / ${b[6]}` : "—";
      const src = pk === "tour" ? (b ? "measured benchmark (TrackMan)" + (r.id === "3W" ? "; 3W ball speed estimated" : "") : "simulated estimate") : (Golf.Clubs.BENCH.amateurSmash[r.id] ? `USGA smash ${Golf.Clubs.BENCH.amateurSmash[r.id]} (mean over mishits)` : "simulated estimate");
      out.push(`| ${r.id} | ${f1(r.mph)} | ${f1(r.ball)} | ${f3(r.smash)} | ${f1(r.launch)} | ${Math.round(r.spin)} | ${f1(r.apex)} | ${f1(r.land)} | ${f1(r.carry)} | ${f1(r.total)} | ${bm} | ${src} |`);
    }
  }
  console.log(out.join("\n"));
  Golf.Clubs.init("tour");
} else evaluate(true);
