# Course geometry standard

Every hole in Backyard Golf, including existing, new and imported ones, is built by the same pipeline:

```
course data (courses.js / courses-tour.js / traces)
   └─ js/architect.js     designs the hole: archetype, fairway pieces, landforms,
   │                      green outline + contours + complex, bunker & water shapes
   └─ js/course.js        turns it into ONE representation used by everything:
                          height grid (1.5 yd) + 0.5 yd patches round greens & bunkers,
                          surface classification, signed-distance grids
   ├─ physics / putting   heightAt / normalAt / surfaceAt (the same numbers)
   ├─ js/render/scene.js  terrain mesh = that grid (patches stitched crack-free),
   │                      turf painted from the same signed distances
   └─ js/course-validate.js + editor.html  inspect and gate the result
```

Because rendering and physics read the same grids, the visual course and the physical course cannot drift apart. A ball rolling over a ridge on a green follows the mesh you can see.

## What the architect guarantees (applies automatically to every course)

| Rule | How it is enforced |
|---|---|
| No default straight holes | Near-straight par 4/5s get a designed bend (`def.straight: true` opts out). The fairway also shifts its centre (offset landings, diagonals, capes). |
| No circular or oval greens | Each green is built from 2–5 overlapping lobes (kidney, pear, peanut, boomerang, angled, redan, clover with fingers, wide, shelf, double) plus a per-green quirk, then area-matched to `green.r`. |
| No flat greens | The contours are real mesh height: tilt, tiers, false fronts, spines, swales, saddles, crowns, shoulders, backstops and bowls. The plane is capped at about 1.5% so that hole locations always exist. |
| Fringe and surrounds follow the outline | The fringe, collar and complex (plinth, runoff/collection areas, bowl, flush) are measured from the green's real edge, not from a circle. |
| No circular bunkers | Bunkers have capes-and-bays lobes and fingers and an irregular edge. Their depth, face and lip depend on the style: flashed (parkland), rugged (coastal), revetted pots (links), shallow waste (sandhills). They are carved into the terrain, snapped to the green edge, never on the putting surface, and they bite into fairway edges at the landing zone. |
| No uniform fairways | Fairways are made of pieces with knot-based widths and independently wavy left and right edges. They have rounded noses, landing bulges, pinches, splits, target islands and an approach that feeds the green unless sand or water guards the front. |
| No flat corridors | Fairways get designed landforms: landing ridges, plateaus, sidehills, bowls, up- and downslopes, crossing swales, framing mounds, and humps and hollows on links. Noise is only a soft texture underneath. |
| No identical holes | The course planner picks archetypes, green shapes, contour sets and complexes per hole. A pick can't repeat within 2–3 holes and has a per-course cap. |
| Trees fit the architecture | Trees grow in groves with gaps, thicker outside bends and behind greens. |
| Water has real shorelines | Ponds and creeks are lobe chains with bays and points. Stakes follow the shoreline, and island banks follow the green outline. |

Course style is chosen by theme and can be overridden per course id (see `COURSE_STYLE` in architect.js): Augusta-style bold contours, Pinehurst turtlebacks with runoffs, links pots with humps and double greens, and so on. A course can also carry its own `archStyle: {...}` block.

## Adding a course

Add an entry to `courses.js` or `courses-tour.js` with pars, yardages, bend and hazards. Nothing else is needed: the architect designs it to the standard above. Then:

1. Run `node tools/validate-courses.js <courseId> --verbose`.
2. Open `editor.html`, pick the course, step through the holes and fix anything you don't like.
3. Click **Export** and save the result as `course-designs.js` next to `index.html`. It's loaded by every mode.

### `course-designs.js` format

```js
var COURSE_DESIGNS = {
  stadium: {
    16: {                          // hole index (0-based)
      arch: "carry", shape: "kidney", contour: "spine", complex: "flush", mirror: -1, rot: 0.2, seed: 123,
      greenLobes:    [{ x, y, a, b, rot }],     // unit frame: x right, y away from the tee
      greenFeatures: [{ k: "tilt", gu, gv }, { k: "tier", au, av, off, curve, h, w }, { k: "ridge", cu, cv, au, av, len, w, h },
                      { k: "blob", cu, cv, r, h }, { k: "edge", du, dv, spread, h, w }, { k: "crown", h },
                      { k: "saddle", rot, h }, { k: "sculpt", cu, cv, r, h }],   // yards, heights in yards
      fairway:   [{ s0, s1, knots: [[s, halfLeft, halfRight], ...] }],    // yards along the centreline
      landforms: [{ type: "ridge", s, off, ang, len, w, h }, { type: "blob", s, off, rx, ry, h, p }, { type: "tilt", s0, s1, pct }, { type: "ramp", s0, s1, dh }],
      haz: [...], marks: [...], elev: {...}, routeDog, routeEnd, pin: [x, y],
      island: { margin, walk: [dx, dy], walkLen },   // island complexes inside traced plans
    },
  },
};
```

A hole can also carry the same object inline as `design: {...}`. TPC Sawgrass 17 does this.

## Validation

`Golf.CourseValidate` builds holes with the game's own code and flags the following:

- Straight unshaped holes.
- Uniform fairways and extreme fairway widths.
- Oval or circular greens. It uses the best-fit ellipse residual, so legitimate round-ish greens only fail when overused.
- Repeated green outlines and repeated hole designs.
- Flat greens (relief after removing the plane).
- Greens with too little pinnable area (under 2.5%).
- Flat corridors.
- Cliff-steep green surrounds.
- Plain elliptical bunkers.
- Bunkers far from any landing zone or green.
- Water that is still an ellipse.

Run it from the command line with `node tools/validate-courses.js [ids...] [--verbose]` (the exit code is 1 on errors), or in `editor.html` per hole and per course.

## Real-world reconstruction

- **Plan.** `tools/osm-import.js` converts an Overpass export of OpenStreetMap golf features into the traced-plan format used by `sawgrass-trace.js`. That covers hole lines, greens, fairways, bunkers, water and trees. Missing pieces are reported. Data © OpenStreetMap contributors (ODbL).
- **Elevation.** USGS 3DEP 1 m lidar covers most US courses. Sample the DEM along each hole to set `elev` (tee, mid and green, in feet), and use `landforms` for larger features. Green contours aren't in public DEMs at useful precision, so they come from the architect and the editor.
- **Accuracy labels.** Real-course entries are tributes and approximations. They follow scorecard pars and yardages, signature hazards and the routing where traced. Shapes, contours and elevation are our own or approximated from public imagery. No game assets or proprietary course scans are used.

## Editor

`editor.html` uses the same scripts as the game. It provides:

- A plan view with exaggerated hillshade and 1-ft contours, plus a centreline profile.
- Pickers for archetype, green shape, contours and complex.
- Pin placement and green sculpting (raise/lower in 0.1-ft steps of real mesh height).
- Adding and deleting bunkers, water and trees.
- Dragging green lobes (shift-drag resizes) and dragging fairway edge knots.
- Live validation and export.
