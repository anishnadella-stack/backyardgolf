// ============================================================================
// Real-world course reconstruction: OpenStreetMap golf features -> traced plan
//
//   1. Fetch the course from Overpass (run this query at https://overpass-turbo.eu
//      or with curl on a machine with internet access) and save the JSON:
//
//        [out:json][timeout:60];
//        ( way["leisure"="golf_course"]["name"="TPC Sawgrass"]; )->.c;
//        .c map_to_area->.a;
//        ( way(area.a)["golf"]; relation(area.a)["golf"]; way(area.a)["natural"="water"]; );
//        out geom;
//
//   2. node tools/osm-import.js course.json > my-course-trace.js
//
// Output: a JS file defining <NAME>_TRACE = { "1": { path, green, fw, bunkers, water, land, trees }, ... }
// in the same format as sawgrass-trace.js, so a course entry can use { trace: MY_TRACE["7"], yds: ... }.
// Coordinates are local metres (east, south); buildHole rescales every hole so its tee-to-green line
// matches the scorecard yardage, so units only need to be consistent.
//
// What OSM usually has: golf=hole lines (tee -> green, with ref & par), golf=green, golf=fairway,
// golf=bunker, golf=tee, golf=water_hazard / lateral_water_hazard, natural=water, natural=tree.
// What it usually lacks: elevation, green contours, bunker depth. Those come from the architect
// (course style + per-hole designs) and from manual work in editor.html. Elevation can be added per
// hole with `elev` (feet) from a DEM such as USGS 3DEP (1 m lidar where available) — see COURSE_DESIGN.md.
//
// Public data is often incomplete: holes without a golf=hole line are skipped and reported, and every
// imported hole should be inspected in editor.html before it is called accurate.
// ============================================================================
const fs = require("fs");
const file = process.argv[2];
if (!file) { console.error("usage: node tools/osm-import.js overpass.json [VARNAME]"); process.exit(2); }
const name = (process.argv[3] || "IMPORTED") + "_TRACE";
const data = JSON.parse(fs.readFileSync(file, "utf8"));

// local equirectangular projection round the data's centre (metres)
const pts = []; for (const e of data.elements) for (const g of e.geometry || []) pts.push(g);
if (!pts.length) { console.error("no geometry in file (use `out geom;`)"); process.exit(1); }
const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length, lon0 = pts.reduce((a, p) => a + p.lon, 0) / pts.length;
const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
const P = (g) => [Math.round((g.lon - lon0) * kx * 10) / 10, Math.round(-(g.lat - lat0) * ky * 10) / 10];
const ring = (e) => (e.geometry || []).map(P);

const tag = (e, k) => (e.tags || {})[k];
const holes = data.elements.filter((e) => tag(e, "golf") === "hole" && e.geometry && e.geometry.length >= 2);
const kinds = { green: [], fairway: [], bunker: [], water: [], tee: [], tree: [] };
for (const e of data.elements) {
  const g = tag(e, "golf"), n = tag(e, "natural");
  if (g === "green") kinds.green.push(ring(e));
  else if (g === "fairway") kinds.fairway.push(ring(e));
  else if (g === "bunker") kinds.bunker.push(ring(e));
  else if (g === "tee") kinds.tee.push(ring(e));
  else if (g === "water_hazard" || g === "lateral_water_hazard" || n === "water") kinds.water.push(ring(e));
  else if (n === "tree" && e.type === "node") kinds.tree.push([P(e), "round"]);
}
const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); };
const lineD = (p, line) => { let d = Infinity; for (let i = 0; i < line.length - 1; i++) d = Math.min(d, segD(p, line[i], line[i + 1])); return d; };
const centroid = (r) => [r.reduce((a, p) => a + p[0], 0) / r.length, r.reduce((a, p) => a + p[1], 0) / r.length];

const out = {}, report = [];
for (const h of holes) {
  const ref = tag(h, "ref") || String(Object.keys(out).length + 1), path = h.geometry.map(P), end = path[path.length - 1];
  // nearest green to the end of the hole line
  let green = null, gd = Infinity; for (const g of kinds.green) { const d = Math.hypot(...centroid(g).map((v, i) => v - end[i])); if (d < gd) { gd = d; green = g; } }
  const near = (r, lim) => r.some((p) => lineD(p, path) < lim);
  out[ref] = {
    path, green: gd < 60 ? green : undefined,
    fw: kinds.fairway.filter((r) => near(r, 25)),
    bunkers: kinds.bunker.filter((r) => near(r, 45)),
    water: kinds.water.filter((r) => near(r, 70)),
    trees: kinds.tree.filter(([p]) => lineD(p, path) < 70).map(([p, k]) => [p[0], p[1], k]),
    par: +tag(h, "par") || undefined,
  };
  report.push(`hole ${ref}: green ${gd < 60 ? "yes" : "MISSING"}, fairways ${out[ref].fw.length}, bunkers ${out[ref].bunkers.length}, water ${out[ref].water.length}`);
}
console.error(report.join("\n") || "no golf=hole lines found — trace holes manually in editor.html");
process.stdout.write(`// Imported from OpenStreetMap (© OpenStreetMap contributors, ODbL). Approximate plan — inspect in editor.html.\nconst ${name} = ${JSON.stringify(out)};\n`);
