// Playability gate: node tools/route-check.js [courseId ...]
// For every hole, from each tee set, walks the line of play with a realistic carry limit and checks that a
// dry route to the green exists in the regulation number of full shots (par - 2), and that no forced carry
// (water / out of bounds / cliff) on that route is longer than the player can fly.
// Tips: 260 yd max carry · Standard: 235 · Reds: 205.  Exit 1 on any failure.
global.window = global;
const path = require("path"), fs = require("fs"), vm = require("vm");
const R = (f) => { for (const base of [path.join(__dirname, ".."), __dirname]) for (const c of [f, path.basename(f)]) { const q = path.join(base, c); if (fs.existsSync(q)) return q; } return path.join(__dirname, "..", f); };
for (const f of ["config", "environment", "physics", "clubs"]) require(R("js/" + f + ".js"));
for (const f of ["sawgrass-trace.js", "courses.js", "courses-tour.js", "courses-fantasy.js", "course-designs.js"]) if (fs.existsSync(R(f))) vm.runInThisContext(fs.readFileSync(R(f), "utf8"));
for (const f of ["architect", "course"]) require(R("js/" + f + ".js"));
const ids = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const C = Golf.Course, CARRY = { tips: 260, standard: 235, reds: 205 };
let bad = 0;
for (const c of COURSES) {
  if (ids.length && !ids.includes(c.id)) continue;
  const issues = [];
  for (const tees of Object.keys(CARRY)) {
    const plan = C.teePlan(c, tees), max = CARRY[tees];
    c.holes.forEach((def, i) => {
      const H = C.buildHole(c, def, i, { scale: plan.scale });
      const L = H.total, step = 2;
      const dry = (s) => {
        const p = H.at(Math.min(L, s));
        const sf = H.surfaceAt(p.x, p.y);
        if (sf === "water" || sf === "oob") return false;
        return sf === "green" || sf === "fringe" || !C.inPenaltyArea(H, p.x, p.y);   // island greens sit inside their water ring
      };
      // greedy: from the current spot fly as far as possible (<= max) onto dry ground; approach shots land on the green
      let s = 0, shots = 0, worstCarry = 0;
      const allowed = Math.max(1, def.par - 2) + (tees === "reds" ? 1 : 0) + 1;   // regulation + one recovery shot
      while (L - s > 1 && shots < 8) {
        if (L - s <= max && dry(L)) { shots++; s = L; break; }
        let best = -1;
        for (let t = Math.min(L - 15, s + max); t > s + 40; t -= step) if (dry(t)) { best = t; break; }
        if (best < 0) { issues.push(`${tees} #${i + 1}: no dry landing within ${max} yd of ${Math.round(s)} yd`); s = L; shots = 99; break; }
        // longest forced carry over hazard on this flight
        let run = 0; for (let t = s; t <= best; t += step) { if (!dry(t)) { run += step; worstCarry = Math.max(worstCarry, run); } else run = 0; }
        s = best; shots++;
      }
      if (shots !== 99 && shots > allowed) issues.push(`${tees} #${i + 1}: green needs ${shots} shots on the line of play (par ${def.par}, ${Math.round(L)} yd)`);
      if (worstCarry > max - 20) issues.push(`${tees} #${i + 1}: forced carry ${worstCarry} yd`);
    });
  }
  const pars = c.holes.reduce((a, h) => a + h.par, 0), yds = Math.round(C.teePlan(c, "tips").total);
  console.log(`${issues.length ? "FAIL" : "PASS"}  ${c.name.padEnd(30)} ${c.holes.length} holes · par ${pars} · ${yds} yd${c.fantasy ? " · fantasy" : ""}`);
  for (const m of issues) console.log("      " + m);
  if (issues.length) bad++;
}
process.exit(bad ? 1 : 0);
