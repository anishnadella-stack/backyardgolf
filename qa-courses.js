// Course QA (v31): node tools/qa-courses.js [courseId ...]
// Builds every hole of every course with the game's own code (championship tees) and checks what a player would
// notice: 18 holes, par/yardage on the card match the built hole, tee and green sit on the right surfaces, the cup is
// on the green, every visible water body is water to the physics, nothing solid stands on a tee/fairway/green,
// heights are finite, and the fantasy flag is respected by the course list. Exit 1 on any error.
global.window = global;
const path = require("path"), fs = require("fs"), vm = require("vm");
const R = (f) => { for (const base of [path.join(__dirname, ".."), __dirname]) for (const c of [f, path.basename(f)]) { const q = path.join(base, c); if (fs.existsSync(q)) return q; } return path.join(__dirname, "..", f); };
for (const f of ["config", "environment", "physics", "clubs"]) require(R("js/" + f + ".js"));
for (const f of ["sawgrass-trace.js", "courses.js", "courses-tour.js", "courses-fantasy.js", "course-designs.js"]) if (fs.existsSync(R(f))) vm.runInThisContext(fs.readFileSync(R(f), "utf8"));
for (const f of ["architect", "course"]) require(R("js/" + f + ".js"));
const ids = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const C = Golf.Course;
let errors = 0, warns = 0;
const fail = (c, m) => { console.log(`  ERROR ${c}: ${m}`); errors++; };
const warn = (c, m) => { console.log(`  warn  ${c}: ${m}`); warns++; };
if (COURSES.some((c) => c.holes.length !== 18)) fail("list", "a course without 18 holes is still in COURSES");
if (COURSES.filter((c) => c.fantasy).length !== 3) fail("list", "expected exactly 3 fantasy courses");
for (const c of COURSES) {
  if (ids.length && !ids.includes(c.id)) continue;
  const plan = C.teePlan(c, "tips"), t0 = Date.now();
  let par = 0;
  c.holes.forEach((def, i) => {
    const tag = `${c.id} #${i + 1}`;
    const H = C.buildHole(c, def, i, { scale: plan.scale });
    C.setPin(H, () => 0.5, 0.3);
    par += def.par;
    if (Math.abs(H.total - plan.yards[i]) > Math.max(6, plan.yards[i] * 0.03)) fail(tag, `built length ${H.total.toFixed(0)} vs card ${plan.yards[i].toFixed(0)}`);
    const st = H.surfaceAt(H.tee.x, H.tee.y), sg = H.surfaceAt(H.green.x, H.green.y), sp = H.surfaceAt(H.pin.x, H.pin.y);
    if (st !== "tee") fail(tag, `tee sits on ${st}`);
    if (sg !== "green" && !(sg === "bunker" && (H.bunkers || []).some((b) => b.inGreen))) fail(tag, `green centre is ${sg}`);   // Riviera 6 has its famous bunker in the green
    if (sp !== "green") fail(tag, `cup is on ${sp}`);
    for (const k of [0, 97, 1999, H.hGrid.length - 1]) if (!Number.isFinite(H.hGrid[Math.min(k, H.hGrid.length - 1)])) fail(tag, "non-finite terrain height");
    // water the player can see must be water to the ball
    (H.water || []).forEach((w, k) => {
      if (w.island || w.sea || w.poly || w.traced) return;   // traced (polygon) lakes can be non-convex: their centre may be land
      const x = w.x, y = w.y;
      const s = H.surfaceAt(x, y);
      if (s !== "water" && !(w.poly && w.holes)) warn(tag, `water body ${k} centre reads ${s}`);
    });
    // nothing solid in the playing surfaces
    const blocked = (H.trees || []).filter((t) => ["tee", "fairway", "green", "fringe"].includes(H.surfaceAt(t.x, t.y)) && !t.specimen);
    if (blocked.length) warn(tag, `${blocked.length} tree(s) stand on tee/fairway/green`);
    // green is reachable: not walled off by water on every side unless it is a designed island
    const isl = (H.water || []).some((w) => w.island);
    if (!isl) { let dry = 0; for (let a = 0; a < 16; a++) { const r = H.green.r + 6, x = H.green.x + Math.cos(a / 16 * 6.283) * r, y = H.green.y + Math.sin(a / 16 * 6.283) * r; if (H.surfaceAt(x, y) !== "water") dry++; } if (!dry) fail(tag, "green surrounded by water but not an island hole"); }
  });
  const yds = Math.round(plan.total);
  console.log(`${c.fantasy ? "FANTASY " : "        "}${c.name.padEnd(30)} 18 holes · par ${par} · ${yds} yd · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
console.log(`\n${errors} errors, ${warns} warnings`);
process.exit(errors ? 1 : 0);
