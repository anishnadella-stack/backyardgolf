// ============================================================================
// COURSE DESIGNS — hand-made overrides on top of the automatic architect.
// Written by editor.html ("Export") and by hand from real-course research.
// Format: see COURSE_DESIGN.md. Hole keys are 0-based indexes.
// Real courses are tributes/approximations: shapes follow published hole
// descriptions & yardage guides; they are not surveys.
// ============================================================================
var COURSE_DESIGNS = typeof COURSE_DESIGNS !== "undefined" ? COURSE_DESIGNS : {};
Object.assign(COURSE_DESIGNS, {
  // Pebble Beach
  cliffs: {
    5: { complex: "plinth", contour: "falseFront" },                         // 6: up the cliff to a perched green
    6: { arch: "carry", shape: "pear", contour: "subtle", complex: "runoff", mirror: -1 }, // 7: tiny green, sand all round, the ocean behind
    7: { contour: "falseFront", complex: "plinth", shape: "pear" },            // 8: across the chasm to a small, back-to-front green
    16: { shape: "peanut", contour: "spine", complex: "flush", rot: 0.45 },    // 17: hourglass green with a ridge across its waist
    17: { contour: "tiered", complex: "flush", shape: "kidney" },             // 18: the bay down the left
  },
  // St Andrews Old Course
  oldlinks: {
    0: { contour: "subtle", complex: "flush", shape: "wide" },                // 1: Swilcan Burn in front of a wide, flat-ish green
    10: { shape: "angled", contour: "redan", complex: "flush" },              // 11: the High Hole, Strath & Hill bunkers
    16: { shape: "redanShape", contour: "falseFront", complex: "runoff", mirror: -1 }, // 17 Road Hole: shallow diagonal green, Road Bunker eating its front-left
    17: { contour: "falseFront", complex: "flush", shape: "wide",            // 18: the Valley of Sin in front of the green
      landforms: [{ type: "blob", s: 330, off: -6, rx: 14, ry: 9, h: -1.1, p: 2 }] },
  },
  // Riviera
  riviera: {
    5: { arch: "carry", shape: "kidney", contour: "bowl", complex: "plinth", greenBunker: { u: 0, v: 0, r: 2.6 } },   // 6: the bunker in the middle of the green
    9: { arch: "split", shape: "angled", contour: "spine", complex: "runoff", mirror: 1, rot: 0.5 },               // 10: drivable, split by sand, a sliver of a green angled away
  },
  // Shinnecock 7 — the redan
  shinnecock: { 6: { arch: "redan", shape: "redanShape", contour: "redan", complex: "runoff" } },
  // Pinehurst 2: every green is a turtleback
  pinehurst: { 17: { contour: "crowned", complex: "runoff", shape: "pear" } },
  // Oakmont 3 Church Pews: long cross-hatched bunker on the left
  oaks: { 2: { arch: "diagonal" } },
  // TPC Sawgrass
  stadium: {
    15: { contour: "tiered", complex: "flush" },                              // 16: reachable par 5, water right of the green
    17: { contour: "falseFront", complex: "flush" },                          // 18: lake all down the left
  },
  // TPC Scottsdale 16: stadium par 3
  scottsdale: { 15: { arch: "carry", shape: "kidney", contour: "tiered", complex: "plinth" } },
  // PGA West 17 Alcatraz, Southwind 11: island greens (ISL)
  pgawest: { 16: { arch: "carry", shape: "kidney", contour: "spine", complex: "flush" } },
  southwind: { 10: { arch: "carry", shape: "pear", contour: "subtle", complex: "flush" } },
  // Muirfield Village 11: double dogleg across the creek
  muirfield: { 10: { arch: "doubleDogleg" } },
  // Harbour Town 18: lighthouse finish along the Sound
  harbour: { 17: { arch: "offsetLanding", complex: "flush", contour: "subtle" } },
  // Kiawah 17 and Straits 17: long par 3s along water
  kiawah: { 16: { arch: "carry", shape: "wide", contour: "falseFront", complex: "runoff" } },
  straits: { 16: { arch: "carry", shape: "angled", contour: "redan", complex: "runoff" } },
});
