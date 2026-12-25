// Course quality gate: node tools/validate-courses.js [courseId ...] [--verbose]
// Builds every hole with the game's own code and prints the validator's findings. Exit code 1 on errors.
global.window = global;
const path = require("path"), fs = require("fs"), vm = require("vm");
// works from the repo layout (tools/, js/) and from the flat GitHub Pages upload (everything in one folder)
const R = (f) => { for (const base of [path.join(__dirname, ".."), __dirname]) for (const c of [f, path.basename(f)]) { const q = path.join(base, c); if (fs.existsSync(q)) return q; } return path.join(__dirname, "..", f); };
for (const f of ["config", "environment", "physics", "clubs"]) require(R("js/" + f + ".js"));
for (const f of ["sawgrass-trace.js", "courses.js", "courses-tour.js", "courses-fantasy.js", "course-designs.js"]) if (fs.existsSync(R(f))) vm.runInThisContext(fs.readFileSync(R(f), "utf8"));
for (const f of ["architect", "course", "course-validate"]) require(R("js/" + f + ".js"));
const args = process.argv.slice(2), verbose = args.includes("--verbose"), ids = args.filter((a) => !a.startsWith("--"));
let bad = 0;
for (const c of COURSES) {
  if (ids.length && !ids.includes(c.id)) continue;
  const r = Golf.CourseValidate.course(c);
  const all = r.flags.concat(...r.holes.map((h) => h.flags.map((f) => ({ ...f, msg: `#${h.i + 1}: ${f.msg}` }))));
  const e = all.filter((f) => f.sev === "error").length, w = all.filter((f) => f.sev === "warn").length;
  console.log(`${r.pass ? "PASS" : "FAIL"} ${String(r.score).padStart(3)}  ${c.name.padEnd(32)} errors ${e}  warnings ${w}`);
  if (verbose || !r.pass) for (const f of all.filter((f) => verbose || f.sev !== "info")) console.log(`      [${f.sev}] ${f.code} ${f.msg}`);
  if (!r.pass) bad++;
}
process.exit(bad ? 1 : 0);
