// ============================================================================
// COURSE DATA — edit freely. All units are YARDS.
//
// Each hole is laid out with the tee at (0,0), playing "up" the screen.
// The centerline is a curve from the tee to the green center.
//
//   par   : hole par
//   len   : straight-line distance tee -> green (yards)
//   dog   : dogleg — sideways pull of the curve's midpoint (+ right, - left); corner: where the bend sits (0..1 of len)
//   end   : sideways offset of the green center (+ right, - left)
//   fw    : [startYds, endYds, widthYds] or null (no fairway, e.g. par 3s)
//           a negative number means "yards back from the green center"
//   green : { r: radius yds, slope: [x, y] } slope = break accel (yd/s^2),
//           +x breaks right, -y breaks away from the tee
//   autoDogleg: false keeps a hole straight (otherwise straight par 4/5s get a seeded dogleg)
//   elev  : optional elevation in FEET: { tee, mid, green, teeLift, greenLift }
//           (tee/mid/green = ground level along the hole; *Lift raises the tee box /
//           green complex above its surroundings). Omitted values are randomized.
//   haz   : hazards, each: [type, at, off, a, b]
//           at  = yards along the hole from the tee (negative = from green; "g+12" = 12 yds PAST the green centre)
//           off = yards left(-)/right(+) of centerline
//           "bunker" / "water": a = half-width across hole, b = half-length along hole
//           "trees":            a = scatter radius,         b = number of trees
//           "sand" / "pews":    raw sand kept exactly as drawn (Sahara, waste); pews = [.., n] strips across the hole (Church Pews)
//
// Course-level:
//   wind:   [minMph, maxMph] (randomized each round)
//   firmness: turf firmness (>1 firm & fast links, <1 soft & receptive); cornerHazard: what guards dogleg corners
//   undulation: terrain noise amplitude (ft); frame: height of framing mounds at the edges (ft)
//   roughW: width of first-cut rough on each side of the fairway
//   deepW:  width of heavy rough / scrub beyond that; past it is OUT OF BOUNDS
//   theme.trees: "pine" | "round" | "cactus" | "none"; treeEvery = spacing of edge trees
// ============================================================================

// Stretches every hole (lengths, doglegs, hazard positions measured from the tee)
// so the courses play like tour-length layouts with tour-average club distances.
// Widths and green-relative hazards are not scaled. Set to 1 to use the raw numbers.
const LENGTH_SCALE = 1.12;


// traced plans (sawgrass-trace.js), when loaded
function SG_TRACE(n) { return typeof SAWGRASS_TRACE !== "undefined" ? SAWGRASS_TRACE[n] || null : null; }

// hazard shorthands for the course tables below
function B(at, off, a, b) { return ["bunker", at, off, a, b]; }
function W(at, off, a, b) { return ["water", at, off, a, b]; }
function T(at, off, r, n) { return ["trees", at, off, r, n]; }
function S(at, off, r, n) { return ["shrubs", at, off, r, n]; }

const COURSES = [
  {
    id: "pine",
    name: "Pine Hollow",
    style: "Parkland",
    featured: true,
    firmness: 0.88,            // soft, receptive parkland: balls check and spin
    cornerHazard: "trees",
    undulation: 7,
    frame: 10,
    desc: "The featured course. Tree-lined parkland with real elevation: a plunging par 3, an uphill dogleg, a climbing par-5 finish and water on the closer.",
    wind: [0, 7],
    seed: 11,
    roughW: 22,
    deepW: 42,
    theme: {
      oob: "#24391f", deep: "#355c2b", rough: "#3f7f2e", fairway: "#5aa83a", fairway2: "#73b752",
      fringe: "#79c057", green: "#8ad066", bunker: "#f3efe4", bunkerEdge: "#d8cfb8",
      water: "#1f4f86", waterEdge: "#5b9bd5", tee: "#78bd57", tree: "#1d4a28", treeHi: "#2f6a38",
      trees: ["pine", "pine", "oak", "maple", "birch", "pine"], treeEvery: 10, deepLabel: "Heavy Rough",
      shrub: "#2f5a2c", shrubEvery: 9,
    },
    holes: [
      { par: 4, len: 390, dog: 20, end: 5, fw: [170, -22, 34], elev: { tee: 10, mid: 4, green: 6, greenLift: 3 }, green: { r: 15, slope: [0.15, -0.1] },
        haz: [["bunker", 240, 24, 7, 13], ["bunker", -6, -21, 5, 9], ["bunker", -2, 20, 5, 8], ["trees", 120, -34, 12, 6], ["shrubs", 200, 30, 10, 8]] },
      { par: 3, len: 165, dog: 0, end: -6, fw: null, elev: { tee: 48, mid: 18, green: 4, teeLift: 8, greenLift: 3 }, green: { r: 14, slope: [-0.2, 0.1] },
        haz: [["bunker", -12, -17, 6, 8], ["bunker", -4, 17, 5, 9], ["bunker", -20, 0, 12, 4], ["trees", 80, -30, 10, 4]] },
      { par: 5, len: 520, dog: -60, end: -20, fw: [180, -20, 36], elev: { tee: 0, mid: 8, green: 4, greenLift: 2 }, green: { r: 15, slope: [0.1, -0.2] },
        haz: [["bunker", 270, -26, 8, 14], ["trees", 300, 32, 14, 6], ["water", -80, 0, 40, 6], ["bunker", -3, -20, 5, 9]] },
      { par: 4, len: 420, dog: 70, end: 40, fw: [190, -22, 32], elev: { tee: 6, mid: 12, green: 20, greenLift: 6 }, green: { r: 15, slope: [-0.15, -0.15] },
        haz: [["trees", 200, 32, 12, 7], ["bunker", 250, -25, 7, 13], ["bunker", -4, 19, 5, 9]] },
      { par: 4, len: 275, dog: 0, end: -14, autoDogleg: false, fw: [140, -48, 34], elev: { tee: 14, mid: 6, green: 2, greenLift: 3 }, green: { r: 14, slope: [0.25, 0] },
        haz: [["water", -24, -26, 14, 16], ["bunker", -3, 18, 5, 8], ["bunker", -27, 13, 8, 5], ["trees", 120, -32, 12, 6], ["shrubs", -10, -40, 10, 10]] },
      { par: 3, len: 190, dog: 0, end: 8, fw: [130, -17, 24], elev: { tee: 12, mid: 0, green: 4, greenLift: 2 }, green: { r: 16, slope: [0, 0.2] },
        haz: [["water", 95, 0, 30, 22], ["bunker", -3, -20, 5, 10]] },
      { par: 4, len: 410, dog: 35, end: 25, fw: [175, -22, 34], elev: { tee: 8, mid: 18, green: 10, greenLift: 4 }, green: { r: 15, slope: [-0.2, -0.05] },
        haz: [["trees", 250, -30, 14, 6], ["bunker", 255, 22, 7, 12], ["bunker", -15, -14, 6, 6], ["water", 140, 30, 14, 30], ["shrubs", -10, 26, 8, 10]] },
      { par: 5, len: 540, dog: 50, end: -10, fw: [185, -18, 36], elev: { tee: 4, mid: 10, green: 32, greenLift: 6 }, green: { r: 16, slope: [0.15, 0.15] },
        haz: [["bunker", 280, 24, 8, 14], ["bunker", 380, -22, 8, 12], ["trees", 420, 32, 12, 5], ["bunker", -4, -21, 5, 9], ["bunker", -2, 21, 5, 9]] },
      { par: 4, len: 430, dog: -40, end: -15, fw: [190, -24, 34], elev: { tee: 30, mid: 12, green: 8, greenLift: 4 }, green: { r: 16, slope: [0.1, -0.25] },
        haz: [["water", 240, -34, 14, 40], ["bunker", 270, 23, 7, 13], ["bunker", -18, 0, 12, 4]] },
    ],
  },

  {
    id: "links",
    name: "Saltmarsh Links",
    style: "Links",
    firmness: 1.25,            // firm, fast links turf: big bounce and release
    cornerHazard: "bunker",
    undulation: 11,
    frame: 6,
    desc: "Wide, firm and treeless. Pot bunkers everywhere and the wind always blows.",
    wind: [12, 24],
    seed: 23,
    roughW: 25,
    deepW: 45,
    theme: {
      oob: "#6c7350", deep: "#a8a46a", rough: "#87a05a", fairway: "#9cc066", fairway2: "#a6c870",
      fringe: "#a9cc72", green: "#b4d87a", bunker: "#ecdcb0", bunkerEdge: "#b59d63",
      water: "#3c6f99", waterEdge: "#6d97bb", tee: "#a6c870", tree: "#4b5d34", treeHi: "#5f7442",
      trees: "none", treeEvery: 0, deepLabel: "Fescue",
      fescue: { color: "#c9b978", color2: "#a19f5e", density: 1.5 },
      shrub: "#55682b", flower: ["#e9c93a", "#f0d44c"], shrubEvery: 5,
    },
    holes: [
      { par: 4, len: 400, dog: 15, end: 20, fw: [160, -20, 44], green: { r: 17, slope: [0.2, -0.1] },
        haz: [["bunker", 230, -10, 4, 4], ["bunker", 245, 8, 4, 4], ["bunker", -25, -6, 4, 4], ["bunker", -20, 12, 3.5, 3.5]] },
      { par: 4, len: 370, dog: -30, end: -30, fw: [150, -18, 42], green: { r: 16, slope: [-0.25, 0.1] },
        haz: [["bunker", 215, -20, 5, 5], ["bunker", 230, -12, 4, 4], ["bunker", -2, -20, 4, 6], ["bunker", -30, 0, 6, 4]] },
      { par: 3, len: 175, dog: 0, end: 10, fw: [140, -18, 30], green: { r: 15, slope: [0.2, 0.2] },
        haz: [["bunker", -6, -18, 4, 6], ["bunker", -4, 18, 4, 6], ["bunker", -20, 6, 4, 4]] },
      { par: 5, len: 545, dog: 40, end: 0, fw: [170, -20, 44], green: { r: 17, slope: [0, -0.2] },
        haz: [["bunker", 270, -18, 5, 5], ["bunker", 280, 0, 4, 4], ["bunker", 290, 18, 5, 5], ["water", 430, 0, 60, 5], ["bunker", -3, 19, 4, 7]] },
      { par: 4, len: 440, dog: 0, end: -15, fw: [180, -22, 40], green: { r: 16, slope: [0.15, -0.25] },
        haz: [["bunker", 250, -22, 5, 5], ["bunker", 260, 16, 4, 4], ["bunker", -20, -8, 4, 4], ["bunker", -2, 18, 4, 6], ["water", 330, 0, 55, 5]] },
      { par: 4, len: 280, dog: 15, end: 20, autoDogleg: false, fw: [130, -55, 42], green: { r: 14, slope: [-0.2, 0] },
        haz: [["water", -45, 0, 55, 4], ["bunker", -18, 0, 5, 3.5], ["bunker", -6, -17, 4, 5], ["bunker", -4, 17, 4, 5], ["bunker", 200, -12, 4, 4], ["bunker", 210, 10, 4, 4]] },
      { par: 3, len: 210, dog: 0, end: -5, fw: [160, -18, 32], green: { r: 17, slope: [0.25, -0.1] },
        haz: [["bunker", -24, 0, 7, 3.5], ["bunker", -4, -21, 4, 8], ["bunker", -4, 21, 4, 8], ["water", -40, 26, 12, 30]] },
      { par: 4, len: 405, dog: -50, end: -45, fw: [165, -20, 42], green: { r: 16, slope: [0.1, 0.2] },
        haz: [["water", 120, 0, 50, 5], ["bunker", 225, -26, 6, 6], ["bunker", 240, -10, 4, 4], ["bunker", -2, -19, 4, 7]] },
      { par: 5, len: 520, dog: 30, end: 30, fw: [175, -20, 44], green: { r: 18, slope: [-0.15, -0.2] },
        haz: [["bunker", 265, -14, 5, 5], ["bunker", 275, 6, 4, 4], ["bunker", 395, 18, 5, 5], ["water", -30, 0, 55, 4], ["bunker", -20, 10, 4, 4]] },
    ],
  },

  // ---------------------------------------------------------------------------
  // 18-hole tributes to famous courses. Hole-by-hole par, tips yardage, dogleg
  // direction and signature hazards follow the real layouts; names are our own.
  // Short hazard helpers: B = bunker, W = water/penalty area, T = trees, S = gorse/shrubs
  // ---------------------------------------------------------------------------
  {
    id: "stadium",
    name: "TPC Sawgrass",
    style: "Stadium Course · 18 holes",
    tipsYds: 7352,
    autoDogleg: false,
    firmness: 1.05,
    cornerHazard: "water",
    undulation: 4,
    frame: 15,
    desc: "Tribute to Florida's stadium course: waste bunkers, palms and pine straw, water in play on most holes, the par-5 16th, the island-green 17th and water all down the left of 18.",
    wind: [6, 16],
    seed: 61,
    roughW: 12,
    deepW: 38,
    theme: {
      oob: "#34472b", deep: "#b49a6c", rough: "#3e7e2c", fairway: "#57a83a", fairway2: "#77b551",
      fringe: "#7dbd58", green: "#8ecf67", bunker: "#f5f2ea", bunkerEdge: "#d9d1bd",
      water: "#1d3f6b", waterEdge: "#5b9bb7", tee: "#77b551", tree: "#2e5a2c", treeHi: "#4c7c3a",
      trees: ["palm", "pine", "palm", "round"], treeEvery: 9, deepLabel: "Pine Straw",
      shrub: "#3c6a32", shrubEvery: 8,
    },
    holes: [
      // Holes traced from a satellite plan of the Stadium Course; `yds` = the real tournament-tee yardage.
      // 1 — slight dogleg right, sand left in the landing zone, sand both sides of the green
      { trace: SG_TRACE("1"), par: 4, yds: 424, dog: 20, end: 12, fw: [190, -24, 30], elev: { tee: 6, mid: 2, green: 4, greenLift: 3 }, green: { r: 13, slope: [0.15, -0.1] },
        haz: [B(255, -22, 8, 22), B(-5, -17, 5, 9), B(-12, 16, 5, 5), T(150, 32, 12, 6)] },
      // 2 — par 5 bending left along water, bunkers right of the layup, a tight green
      { trace: SG_TRACE("2"), par: 5, yds: 555, dog: -40, end: -24, fw: [185, -30, 32], elev: { tee: 4, mid: 3, green: 6, greenLift: 5 }, green: { r: 11, slope: [-0.15, 0.2] },
        haz: [W(150, -36, 12, 60), B(330, 24, 7, 18), B(-14, 13, 5, 5), B(-3, -16, 4, 7), T(250, 36, 14, 9)] },
      // 3 — raised par 3, sand left and short
      { trace: SG_TRACE("3"), par: 3, yds: 182, dog: 0, end: -4, fw: null, elev: { tee: 4, mid: 2, green: 9, greenLift: 6 }, green: { r: 12, slope: [0.2, 0.15] },
        haz: [B(-12, -15, 5, 6), B(-2, 16, 4, 6), S(80, -24, 14, 8)] },
      // 4 — short par 4, water short-left of the green, waste bunker right
      { trace: SG_TRACE("4"), par: 4, yds: 387, dog: -14, end: -10, fw: [175, -24, 30], elev: { tee: 4, mid: 2, green: 2, greenLift: 2 }, green: { r: 12, slope: [-0.2, 0] },
        haz: [W(-34, -27, 13, 36), B(245, 21, 6, 16), B(-3, 15, 4, 7)] },
      // 5 — long, nearly straight; long bunker right, sand both sides of the green
      { trace: SG_TRACE("5"), par: 4, yds: 469, dog: 6, end: 4, fw: [200, -22, 32], elev: { tee: 6, mid: 4, green: 6, greenLift: 4 }, green: { r: 13, slope: [0.1, -0.25] },
        haz: [B(285, 23, 8, 20), B(-4, -17, 5, 8), B(-4, 17, 5, 8), T(300, -34, 14, 7)] },
      // 6 — dogleg right over a pond off the tee, bunker left of the landing zone; the overhanging oak in front of
      // the back tee (replanted in the 2025 restoration)
      { trace: SG_TRACE("6"), marks: [["tree1", 24, 9, 6, 13, "round"]], par: 4, yds: 413, dog: 26, end: 16, fw: [180, -22, 30], elev: { tee: 6, mid: 3, green: 3, greenLift: 3 }, green: { r: 12, slope: [0.25, 0.1] },
        haz: [W(110, 30, 14, 34), B(255, -22, 7, 12), B(-3, -15, 4, 7), T(250, 34, 14, 7)] },
      // 7 — water all down the left, long waste bunker right
      { trace: SG_TRACE("7"), par: 4, yds: 450, dog: -12, end: -14, fw: [190, -24, 30], elev: { tee: 5, mid: 3, green: 2, greenLift: 2 }, green: { r: 13, slope: [0.2, -0.15] },
        haz: [W(-110, -33, 13, 90), B(260, 22, 7, 45), B(-2, 16, 4, 7)] },
      // 8 — long par 3, water short-left, sand left and right
      { trace: SG_TRACE("8"), par: 3, yds: 236, dog: 0, end: 5, fw: [180, -18, 26], elev: { tee: 8, mid: 3, green: 4, greenLift: 3 }, green: { r: 14, slope: [-0.15, 0.15] },
        haz: [W(120, -26, 12, 34), B(-5, -18, 5, 9), B(-18, 14, 6, 5), S(110, 26, 14, 8)] },
      // 9 — par 5 back to the clubhouse: water left of the drive, creek across the layup
      { trace: SG_TRACE("9"), par: 5, yds: 601, dog: 34, end: 22, fw: [200, -24, 32], elev: { tee: 6, mid: 3, green: 3, greenLift: 3 }, green: { r: 12, slope: [-0.2, 0.15] },
        haz: [W(330, -34, 12, 50), W(-110, 0, 34, 4), B(300, -22, 8, 14), B(-3, -16, 4, 7), B(-14, 14, 5, 5), T(260, 34, 14, 8)] },
      // 10 — mirror of 1: dogleg left, pond left by the tee, waste bunker down the left
      { trace: SG_TRACE("10"), par: 4, yds: 419, dog: -18, end: -14, fw: [185, -22, 30], elev: { tee: 5, mid: 3, green: 4, greenLift: 3 }, green: { r: 12, slope: [0.15, -0.2] },
        haz: [W(70, -30, 12, 26), B(245, -25, 7, 50), B(-3, 16, 4, 7), B(-16, -12, 5, 5)] },
      // 11 — par 5 doglegging left, water down the left by the green, waste bunker right of the layup
      { trace: SG_TRACE("11"), par: 5, yds: 573, dog: -48, end: -30, fw: [190, -26, 32], elev: { tee: 4, mid: 3, green: 3, greenLift: 2 }, green: { r: 12, slope: [-0.2, 0.15] },
        haz: [W(-62, -34, 15, 75), B(320, 25, 8, 40), B(-3, 16, 4, 7), T(200, 36, 14, 7)] },
      // 12 — short, drivable par 4: water left of the green
      { trace: SG_TRACE("12"), par: 4, yds: 365, dog: -22, end: -18, fw: [160, -40, 30], elev: { tee: 5, mid: 4, green: 3, greenLift: 3 }, green: { r: 11, slope: [0.25, 0.1] },
        haz: [W(-16, -28, 11, 30), B(205, 18, 6, 12), B(-24, 10, 6, 5)] },
      // 13 — par 3 with water all along the left
      { trace: SG_TRACE("13"), par: 3, yds: 183, dog: 0, end: -4, fw: null, elev: { tee: 6, mid: 2, green: 3, greenLift: 2 }, green: { r: 12, slope: [-0.25, 0.1] },
        haz: [W(-10, -27, 11, 28), B(-3, 16, 4, 7), B(-16, 8, 5, 4)] },
      // 14 — long par 4, waste bunker the length of the left side
      { trace: SG_TRACE("14"), par: 4, yds: 485, dog: -26, end: -20, fw: [195, -22, 30], elev: { tee: 7, mid: 3, green: 4, greenLift: 3 }, green: { r: 13, slope: [0.15, -0.2] },
        haz: [B(270, -25, 8, 70), B(-3, 16, 4, 8), T(250, 34, 14, 7)] },
      // 15 — dogleg right, bunker right of the landing zone, sand round the green
      { trace: SG_TRACE("15"), par: 4, yds: 470, dog: 16, end: 12, fw: [195, -22, 30], elev: { tee: 6, mid: 3, green: 4, greenLift: 3 }, green: { r: 12, slope: [-0.15, -0.2] },
        haz: [B(270, 22, 8, 16), B(-3, -16, 4, 7), B(-14, 14, 5, 5), T(200, -34, 14, 7)] },
      // 16 — reachable par 5, water right all the way round the green, big tree left
      { trace: SG_TRACE("16"), marks: [["mound", -30, 40, 10, 45, 3], ["mound", 250, -38, 10, 40, 2.5], ["tree1", 300, 21, 8, 17, "round"]], par: 5, yds: 537, dog: -30, end: -8, fw: [190, -20, 32], elev: { tee: 5, mid: 3, green: 2, greenLift: 2 }, green: { r: 13, slope: [0.25, 0.1] },
        haz: [W(-40, 31, 14, 60), B(260, -24, 8, 14), B(-3, -16, 4, 7)] },
      // 17 — the island green
      { trace: SG_TRACE("17"), marks: [["bulkhead", 0, 0], ["mound", "g+48", 0, 34, 9, 4], ["mound", -10, -46, 9, 26, 3.5], ["mound", -10, 44, 9, 26, 3.5]], par: 3, yds: 141, dog: 0, end: 0, fw: null, elev: { tee: 8, mid: 2, green: 3, greenLift: 2 }, 
        // hand-designed island complex (approximation from public photos & yardage-book drawings): wider than deep,
        // a bulge back-left by the walkway, pinched front-right where the "volcano" pot bunker sits; tilted back-to-front
        // and right-to-left with a soft spine, the edges shedding towards the collar and the water
        design: { arch: "carry", complex: "flush", island: { margin: 4.2 },
          greenLobes: [{ x: 0.05, y: 0.02, a: 0.98, b: 0.78, rot: 0.12 }, { x: -0.58, y: 0.42, a: 0.55, b: 0.5, rot: 0.4 }, { x: -0.45, y: -0.5, a: 0.5, b: 0.42 }, { x: 0.55, y: 0.42, a: 0.42, b: 0.36 }],
          greenFeatures: [{ k: "tilt", gu: 0.007, gv: 0.013 }, { k: "ridge", cu: 1, cv: 1, au: 0.75, av: 0.66, len: 14, w: 4.2, h: 0.17 },
            { k: "blob", cu: 6, cv: -5, r: 4, h: -0.12 }, { k: "blob", cu: -7, cv: 6, r: 4.5, h: 0.1 }, { k: "edge", du: 0, dv: 0, spread: -2, h: -0.16, w: 2.8 }] },
        green: { r: 12, slope: [-0.15, 0.15], shape: 0.4 },
        haz: [["island", 1.5, 0, 34, 30], W(70, 0, 38, 30), B(-2, 13, 2.5, 3.5), S(20, -30, 12, 10)] },
      // 18 — water all down the left to the clubhouse
      { trace: SG_TRACE("18"), marks: [["clubhouse", "g+70", 22, 64, 20, 11, "med"], ["mound", -60, 40, 10, 60, 3.5], ["mound", 200, 40, 10, 50, 2.5]], par: 4, yds: 462, dog: -42, end: -26, fw: [195, -22, 32], elev: { tee: 6, mid: 2, green: 4, greenLift: 3 }, green: { r: 13, slope: [0.15, -0.2] },
        haz: [W(260, -38, 20, 185), B(275, 24, 8, 14), B(-2, 17, 5, 9), T(200, 36, 14, 7)] },
    ],
  },

  {
    id: "magnolia",
    name: "Augusta National",
    style: "18 holes",
    tipsYds: 7555,
    autoDogleg: false,
    firmness: 0.95,
    cornerHazard: null,
    undulation: 9,
    frame: 6,
    desc: "Tribute to the famous Georgia layout: towering pine corridors, huge elevation changes, azaleas, the creek and pond at the corner of the back nine, the par-3 over water, and an uphill chute to finish.",
    wind: [1, 8],
    seed: 71,
    roughW: 6,
    deepW: 40,
    theme: {
      oob: "#253820", deep: "#94744c", rough: "#3f8030", fairway: "#5cb03e", fairway2: "#78c356",
      fringe: "#7ec85b", green: "#92d76f", bunker: "#f4efe3", bunkerEdge: "#d6cbb0",
      water: "#2a6a8a", waterEdge: "#5a98b5", tee: "#78c356", tree: "#1d4325", treeHi: "#2e5d33",
      trees: ["pine", "pine", "pine", "pine", "magnolia"], treeEvery: 5, deepLabel: "Pine Straw", loblolly: true,
      fescue: { color: "#7f8f4a", color2: "#5f7a3c", density: 0.35 },
      shrub: "#2c582c", flower: ["#e8579a", "#f3a2c6", "#ffffff", "#d3387a", "#f06aa8"], shrubEvery: 6,
    },
    holes: [
      { marks: [["clubhouse", "t-60", -20, 56, 20, 10, "augusta"], ["tree1", "t-28", -26, 15, 19, "round"], ["tree1", "t-38", 24, 6, 11, "magnolia"], ["tree1", "t-52", 24, 6, 11, "magnolia"], ["tree1", "t-66", 24, 6, 11, "magnolia"], ["tree1", "t-80", 24, 6, 11, "magnolia"]], par: 4, len: 445, yds: 445, dog: 16, end: 8, fw: [175, -24, 40], elev: { tee: 30, mid: 8, green: 45, greenLift: 6 }, green: { r: 14, slope: [0.15, 0.25] },
        haz: [B(300, 24, 10, 14), B(-10, -17, 5, 7)] },
      // Pink Dogwood: straight off a high tee, then a hard left dogleg round the pines, ~100 ft downhill to the green
      { par: 5, len: 585, yds: 585, dog: -18, end: -170, fw: [185, -26, 42], elev: { tee: 108, mid: 62, green: 8, greenLift: 3 }, green: { r: 15, slope: [-0.15, 0.2] },
        haz: [B(300, 28, 9, 14), T(330, -58, 18, 14), T(250, -48, 14, 9), B(-14, -11, 6, 4), B(-13, 12, 6, 4)] },
      { par: 4, len: 348, yds: 350, dog: -10, end: -10, fw: [140, -30, 36], elev: { tee: 12, mid: 16, green: 28, greenLift: 8 }, green: { r: 11, slope: [0.25, -0.15] },
        haz: [B(232, -14, 4, 5), B(244, -22, 4, 5), B(252, -8, 3.5, 4), B(260, -17, 4, 4), B(-12, -12, 5, 4)] },
      { marks: [["tree1", "t-26", 16, 4, 13, "palm"]], par: 3, len: 240, yds: 240, dog: 0, end: 6, fw: [170, -20, 28], elev: { tee: 35, mid: 15, green: 10, greenLift: 3 }, green: { r: 15, slope: [-0.2, 0.2] },
        haz: [B(-14, 13, 6, 6), B(-4, -18, 5, 8), S(110, -30, 15, 10)] },
      { par: 4, len: 495, yds: 495, dog: -40, end: -26, design: { arch: "offsetLanding" }, fw: [185, -24, 38], elev: { tee: 10, mid: 22, green: 36, greenLift: 5 }, green: { r: 15, slope: [-0.1, 0.3] },
        haz: [B(315, -27, 6, 9), B(330, -20, 5, 7), B("g+17", 3, 5, 3), T("g+42", 0, 30, 14)] },
      { par: 3, len: 180, yds: 180, dog: 0, end: -6, fw: null, elev: { tee: 60, mid: 30, green: 14, greenLift: 3 }, green: { r: 15, slope: [0.2, 0.25] },
        haz: [B(-16, -10, 8, 4), S(80, -28, 18, 12), S(80, 28, 18, 12)] },
      { par: 4, len: 450, yds: 450, dog: 4, end: 2, fw: [175, -20, 28], elev: { tee: 12, mid: 10, green: 28, greenLift: 8 }, green: { r: 12, slope: [-0.15, 0.2] },
        haz: [B(-15, -9, 4.5, 3), B(-17, 1, 4.5, 3), B(-15, 10, 4.5, 3), B("g+15", -8, 5, 3), B("g+16", 8, 5, 3), T(250, 24, 12, 8), T(220, -24, 12, 8)] },
      { marks: [["mound", -6, -24, 7, 9, 1.4], ["mound", -24, -20, 6, 8, 1.1], ["mound", 8, -18, 6, 7, 1.2]], par: 5, len: 570, yds: 570, dog: -26, end: -14, design: { arch: "reachable" }, fw: [185, -24, 40], elev: { tee: 6, mid: 20, green: 36, greenLift: 4 }, green: { r: 15, slope: [0.2, 0.1] },
        haz: [B(300, 25, 10, 16), S(-20, -26, 10, 10)] },
      { par: 4, len: 460, yds: 460, dog: -45, end: -32, fw: [180, -22, 38], elev: { tee: 40, mid: 12, green: 30, greenLift: 6 }, green: { r: 14, slope: [0, 0.3] },
        haz: [B(-16, -12, 6, 4), B(-6, -19, 4, 7), T(270, -44, 14, 10)] },
      { par: 4, len: 495, yds: 495, dog: -60, end: -70, fw: [190, -24, 40], elev: { tee: 118, mid: 52, green: 6, greenLift: 4 }, green: { r: 15, slope: [0.15, 0.2] },
        haz: [B(-85, 22, 10, 12), B(-3, 18, 5, 8), S(200, 40, 16, 10)] },
      { par: 4, len: 520, yds: 520, dog: 14, end: 6, fw: [190, -28, 40], elev: { tee: 40, mid: 14, green: 2, greenLift: 2 }, green: { r: 14, slope: [-0.25, 0.1] },
        haz: [W(-10, -28, 13, 22), B("g+12", 14, 5, 4), T(240, 36, 14, 10), T(150, -34, 14, 10)] },
      // Golden Bell: very shallow green angled front-left to back-right across the line, Rae's Creek in front
      // (it angles the same way), one bunker front-centre on the bank, two behind cut into the azalea ledge,
      // azaleas and tall pines on the bank behind, Hogan Bridge to the left. Shapes are approximations.
      { marks: [["bridge", -17, -27, 9, 2.4, 0.3]], par: 3, len: 155, yds: 155, dog: 0, end: 2, fw: null, elev: { tee: 8, mid: 1, green: 2, greenLift: 1.5 }, green: { r: 10.5, slope: [-0.05, -0.2] },
        design: { arch: "carry", rot: 0, contour: "falseFront", complex: "flush",
          greenLobes: [{ x: -0.78, y: -0.22, a: 0.62, b: 0.5, rot: 0.32 }, { x: 0.05, y: 0.06, a: 0.78, b: 0.36, rot: 0.32 }, { x: 0.85, y: 0.34, a: 0.55, b: 0.27, rot: 0.32 }] },
        haz: [W(-19, -14, 21, 4), W(-15, 12, 20, 4), B(-10, -3, 8, 2.6), B("g+10", -9, 5.5, 2.2), B("g+14", 9, 5, 2.2),
          S("g+21", -6, 11, 30), S("g+27", 14, 10, 22), S(-6, -40, 12, 14), T("g+44", 0, 26, 16), T(150, 36, 14, 10)] },
      // Azalea: hard dogleg left round the tributary of Rae's Creek that runs up the left; creek in front of the green,
      // four bunkers behind it; ~1,600 azaleas down the left. Nelson Bridge at the tee.
      { marks: [["bridge", 26, -16, 8, 2.4, 0]], par: 5, len: 425, yds: 545, dog: -10, end: -235, corner: 0.74, fw: [180, -26, 40], elev: { tee: 8, mid: 4, green: 2, greenLift: 2 }, green: { r: 15, slope: [0.15, -0.2] },
        haz: [W(26, -16, 24, 2.5), S(60, 40, 22, 26), W(220, -48, 6, 75), W(-20, 0, 32, 3), B("g+13", -12, 4, 3), B("g+16", -2, 4, 3), B("g+15", 8, 4, 3), B("g+9", 17, 3.5, 4), S(330, -42, 20, 22), S(200, -40, 18, 20), T(250, 42, 16, 12)] },
      // Chinese Fir: the only hole without a bunker; trees both sides, severe green contours feeding right
      { par: 4, len: 440, yds: 440, dog: -20, end: -12, fw: [180, -24, 40], elev: { tee: 10, mid: 14, green: 22, greenLift: 5 }, green: { r: 16, slope: [0.25, 0.2] },
        design: { contour: "spine" }, haz: [T(200, 34, 14, 10), T(230, -36, 14, 10)] },
      // Firethorn: pines down the right, pond in front of the green, one bunker right, downhill third
      { par: 5, len: 550, yds: 550, dog: -8, end: -8, fw: [190, -40, 40], elev: { tee: 26, mid: 18, green: 2, greenLift: 1 }, green: { r: 13, slope: [-0.15, -0.2] },
        haz: [W(-26, 0, 30, 12), W("g+30", -30, 22, 14), B(-2, 18, 4, 6), T(260, 34, 14, 12), T(330, 36, 14, 9)] },
      // Redbud: all carry over the pond on the left, green tilts hard right to left, two bunkers right
      { par: 3, len: 170, yds: 170, dog: 0, end: 8, fw: null, elev: { tee: 10, mid: 2, green: 4, greenLift: 2 }, green: { r: 15, slope: [-0.3, 0.1] },
        design: { contour: "spine", complex: "flush" },
        haz: [W(100, -12, 24, 62), B(-4, 17, 4, 7), B(-15, 12, 4, 4), S(40, 34, 14, 10)] },
      // Nandina: the Eisenhower Tree is gone (2014); two bunkers guard the front of the green
      { par: 4, len: 440, yds: 440, dog: -8, end: -4, fw: [180, -24, 38], elev: { tee: 14, mid: 18, green: 26, greenLift: 4 }, green: { r: 14, slope: [0.1, 0.25] },
        haz: [B(-16, -6, 6, 3.5), B(-16, 7, 5, 3.5), T(220, -26, 14, 8)] },
      // Holly: uphill dogleg right through a chute of pines, two bunkers at the left elbow, bunkers left-front and right of the green
      { marks: [["clubhouse", "g+64", -18, 56, 20, 10, "augusta"], ["tree1", "g+36", -34, 16, 20, "round"], ["leaderboard", -140, 42, 16, 6, 1.57]], par: 4, len: 465, yds: 465, dog: 45, end: 26, fw: [180, -22, 32], elev: { tee: 20, mid: 30, green: 55, greenLift: 5 }, green: { r: 14, slope: [0.1, 0.3] },
        haz: [B(285, -20, 6, 9), B(297, -28, 5, 7), B(-14, -15, 6, 5), B(-3, 17, 4, 7), T(200, 30, 14, 10)] },
    ],
  },

  {
    id: "cliffs",
    name: "Pebble Beach",
    style: "18 holes",
    tipsYds: 6989,
    autoDogleg: false,
    firmness: 1.05,
    cornerHazard: null,
    undulation: 7,
    frame: 5,
    desc: "Tribute to California's famous clifftop links: tiny sloping greens, cypress trees, the ocean down the right from 4 through 10, a little downhill par-3 7th, the long 17th and the ocean all down the left on 18.",
    wind: [6, 18],
    seed: 83,
    roughW: 9,
    deepW: 36,
    theme: {
      oob: "#3c5631", deep: "#7f8a4f", rough: "#4d8a34", fairway: "#62ad44", fairway2: "#7cbf58",
      fringe: "#83c35f", green: "#97d473", bunker: "#f1ead8", bunkerEdge: "#cbbd99",
      water: "#1f5a7a", waterEdge: "#79b2c9", tee: "#7cbf58", tree: "#26472b", treeHi: "#3b6a3c",
      trees: ["round", "pine", "round"], treeEvery: 14, deepLabel: "Ice plant",
      shrub: "#58702e", flower: ["#d9468f", "#f2c94c"], shrubEvery: 7,
    },
    holes: [
      { par: 4, len: 370, yds: 381, dog: 40, end: 22, fw: [150, -22, 32], elev: { tee: 4, mid: 6, green: 8, greenLift: 3 }, green: { r: 11, slope: [0.15, 0.2] },
        haz: [T(240, 28, 12, 10), B(-4, -14, 4, 6), B(-16, -10, 4, 4)] },
      { par: 5, len: 505, yds: 516, dog: -12, end: -6, fw: [185, -24, 34], elev: { tee: 6, mid: 4, green: 6, greenLift: 3 }, green: { r: 11, slope: [-0.1, 0.25] },
        haz: [W(-95, 0, 34, 4), B(-14, -8, 5, 4), B(-14, 9, 5, 4), T(290, -30, 12, 7)] },
      { par: 4, len: 395, yds: 404, dog: -40, end: -26, fw: [165, -22, 32], elev: { tee: 8, mid: 4, green: 6, greenLift: 3 }, green: { r: 11, slope: [0.2, 0.15] },
        haz: [B(230, -24, 6, 8), B(-3, 14, 4, 6), T(240, -40, 14, 10)] },
      { marks: [["sea", 60, "g+25", 1, 30, 9]], par: 4, len: 330, yds: 331, dog: 4, end: 4, fw: [140, -24, 30], elev: { tee: 4, mid: 2, green: 4, greenLift: 2 }, green: { r: 9, slope: [-0.2, 0.15] },
        haz: [W(-6, 28, 10, 26), B(200, -16, 5, 7), B(-3, -12, 3.5, 5), B(-12, 10, 4, 3)] },
      { marks: [["sea", 40, "g+30", 1, 24, 9]], par: 3, len: 192, yds: 195, dog: 0, end: -4, fw: null, elev: { tee: 8, mid: 4, green: 6, greenLift: 3 }, green: { r: 11, slope: [0.25, 0.1] },
        haz: [W(-10, 30, 14, 42), B(-13, -9, 6, 4), B(-2, -14, 3.5, 5)] },
      { marks: [["sea", 0, "g+15", 1, 34, 10]], par: 5, len: 500, yds: 540, dog: 14, end: 4, fw: [180, -22, 34], elev: { tee: 6, mid: 6, green: 44, greenLift: 10 }, green: { r: 11, slope: [-0.15, 0.25] },
        haz: [B(220, -20, 6, 8), B(-4, -13, 4, 6), B(-4, 13, 4, 6)] },
      { marks: [["sea", 30, "g+40", 1, 15, 6], ["sea", 60, "g+40", -1, 22, 6]], par: 3, len: 109, yds: 106, dog: 0, end: 0, fw: null, elev: { tee: 30, mid: 12, green: 2, greenLift: 1 }, green: { r: 8, slope: [0.2, 0.15], shape: 0.9 },
        haz: [W(124, 4, 30, 10), W(100, 22, 10, 30), B(-8, -10, 3.5, 3), B(-2, 10, 3, 4), B(-11, 6, 3, 3), B(5, -8, 3, 3)] },
      { marks: [["sea", 230, "g+20", 1, 30, 14]], par: 4, len: 425, yds: 428, dog: 6, end: 18, fw: [160, -70, 30], elev: { tee: 20, mid: 52, green: 8, greenLift: 2 }, green: { r: 10, slope: [-0.25, 0.25] },
        // blind drive to the clifftop, then the approach carries the chasm (an ocean inlet) to a small green below
        haz: [W(-48, 10, 26, 16), W(380, 42, 14, 60), B(-3, -13, 4, 6), B(-12, 10, 4, 4)] },
      { marks: [["sea", 80, "g+20", 1, 34, 10]], par: 4, len: 500, yds: 504, dog: -10, end: -10, fw: [190, -24, 32], elev: { tee: 16, mid: 10, green: 6, greenLift: 2 }, green: { r: 11, slope: [-0.25, 0.1] },
        haz: [B(-3, -14, 4, 6), B(-16, 9, 4, 4)] },
      { marks: [["sea", 80, "g+20", 1, 34, 10]], par: 4, len: 490, yds: 446, dog: -12, end: -8, fw: [190, -24, 32], elev: { tee: 12, mid: 8, green: 6, greenLift: 2 }, green: { r: 11, slope: [-0.25, 0.15] },
        haz: [B(250, -20, 6, 9), B(-3, -14, 4, 6)] },
      { par: 4, len: 385, yds: 390, dog: 6, end: 4, fw: [170, -22, 30], elev: { tee: 2, mid: 14, green: 24, greenLift: 4 }, green: { r: 10, slope: [0.2, 0.25] },
        haz: [B(-12, -10, 4, 4), B(-3, 13, 3.5, 5), T(240, -26, 12, 6)] },
      { par: 3, len: 202, yds: 202, dog: 0, end: 4, fw: [160, -18, 24], elev: { tee: 10, mid: 6, green: 8, greenLift: 3 }, green: { r: 10, slope: [-0.2, 0.15], shape: 1.1 },
        haz: [B(-13, 9, 7, 4), B(-2, -14, 3.5, 5)] },
      { par: 4, len: 440, yds: 445, dog: 8, end: 2, fw: [180, -22, 30], elev: { tee: 8, mid: 10, green: 18, greenLift: 4 }, green: { r: 11, slope: [0.25, 0.2] },
        haz: [B(255, 22, 7, 10), B(-3, -13, 4, 6), T(220, -28, 12, 7)] },
      { par: 5, len: 570, yds: 580, dog: 60, end: 34, fw: [185, -24, 34], elev: { tee: 6, mid: 12, green: 26, greenLift: 8 }, green: { r: 11, slope: [-0.15, 0.3] },
        haz: [T(300, 36, 14, 10), B(-15, 0, 8, 4), B(-3, 14, 3.5, 5), B(320, -18, 6, 9)] },
      { par: 4, len: 392, yds: 397, dog: -10, end: -6, fw: [170, -22, 30], elev: { tee: 14, mid: 10, green: 6, greenLift: 3 }, green: { r: 11, slope: [0.2, 0.2] },
        haz: [B(230, -20, 6, 8), B(-14, 9, 5, 4), B(-3, -13, 3.5, 5)] },
      { par: 4, len: 398, yds: 403, dog: 22, end: 10, fw: [170, -22, 30], elev: { tee: 10, mid: 2, green: 12, greenLift: 4 }, green: { r: 11, slope: [-0.2, 0.2] },
        haz: [W(255, 0, 34, 4), B(-13, -9, 5, 4), T(310, 30, 12, 8)] },
      { marks: [["sea", 120, "g+50", -1, 24, 8]], par: 3, len: 178, yds: 178, dog: 0, end: -6, fw: [150, -18, 26], elev: { tee: 6, mid: 4, green: 4, greenLift: 2 }, green: { r: 12, slope: [0.15, -0.1] },
        // hourglass green set diagonally (front-right to back-left), a ridge through the waist, big bunker across the front
        design: { arch: "angled", contour: "spine", greenLobes: [{ x: 0.72, y: -0.32, a: 0.62, b: 0.42, rot: -0.45 }, { x: -0.72, y: 0.34, a: 0.66, b: 0.44, rot: -0.45 }, { x: 0, y: 0.01, a: 0.4, b: 0.26, rot: -0.45 }] },
        haz: [B(-14, 0, 14, 3), W(228, -6, 40, 12), W(-4, -30, 12, 30), B(-1, 15, 3, 5)] },
      { marks: [["sea", 0, "g+25", -1, 30, 6], ["tree1", 300, 12, 6, 17, "round"], ["tree1", -30, 20, 8, 18, "round"], ["clubhouse", "g+60", 30, 60, 18, 10, "lodge"]], par: 5, len: 535, yds: 543, dog: -45, end: -16, fw: [180, -26, 34], elev: { tee: 4, mid: 6, green: 6, greenLift: 2 }, green: { r: 12, slope: [-0.2, 0.15] },
        haz: [B(250, 22, 6, 10), B(-3, 14, 4, 6), B(-100, -21, 4, 16), B(-64, -22, 4, 13)] },
    ],
  },

  {
    id: "oldlinks",
    name: "St Andrews — Old Course",
    style: "18 holes",
    tipsYds: 7313,
    autoDogleg: false,
    firmness: 1.3,
    cornerHazard: null,
    undulation: 12,
    frame: 4,
    desc: "Tribute to the oldest links in golf: enormous shared fairways and double greens, hidden pot bunkers, gorse, the burn in front of the 1st, a giant bunker on the long 14th, the Road Hole 17th and a 'valley' in front of the 18th.",
    wind: [12, 26],
    seed: 97,
    roughW: 20,
    deepW: 40,
    theme: {
      oob: "#6c7350", deep: "#a8a46a", rough: "#87a05a", fairway: "#9cc066", fairway2: "#a6c870",
      fringe: "#a9cc72", green: "#b4d87a", bunker: "#ecdcb0", bunkerEdge: "#b59d63",
      water: "#3c6f99", waterEdge: "#6d97bb", tee: "#a6c870", tree: "#4b5d34", treeHi: "#5f7442",
      trees: "none", treeEvery: 0, deepLabel: "Gorse",
      tufts: { color: "#b9b06a", color2: "#8f9a55", density: 0.9 },
      fescue: { color: "#c8b874", color2: "#9c9a5a", density: 1.6 },
      shrub: "#55682b", flower: ["#e9c93a", "#f0d44c"], shrubEvery: 4,
    },
    holes: [
      { marks: [["clubhouse", "t-55", -6, 48, 20, 14, "ra"]], par: 4, len: 370, yds: 375, dog: 0, end: -4, fw: [100, -20, 70], elev: { tee: 2, mid: 2, green: 2, greenLift: 1 }, green: { r: 18, slope: [0.05, 0.1] },
        haz: [W(-24, 0, 44, 3)] },
      { par: 4, len: 445, yds: 452, dog: 14, end: 6, fw: [150, -20, 56], elev: { tee: 2, mid: 4, green: 6, greenLift: 2 }, green: { r: 22, slope: [-0.15, 0.1], shape: 1.2 },
        haz: [B(235, -18, 3, 3), B(-12, -14, 3, 3), B(-6, 14, 3, 3), S(240, 34, 18, 14)] },
      { par: 4, len: 390, yds: 398, dog: 10, end: 4, fw: [150, -20, 56], elev: { tee: 4, mid: 2, green: 4, greenLift: 1 }, green: { r: 20, slope: [0.1, -0.1] },
        haz: [B(225, 18, 3, 3), B(255, 10, 3, 3), B(-12, -14, 5, 4), S(220, 36, 18, 14)] },
      { par: 4, len: 475, yds: 480, dog: -6, end: -4, fw: [160, -22, 52], elev: { tee: 2, mid: 6, green: 4, greenLift: 2 }, green: { r: 22, slope: [0.1, 0.15], shape: 1.2 },
        haz: [B(260, 0, 3, 3), B(275, -14, 3, 3), B(-10, 14, 3, 3), S(250, 34, 18, 14)] },
      { par: 5, len: 560, yds: 570, dog: 10, end: -6, fw: [170, -28, 56], elev: { tee: 2, mid: 4, green: 3, greenLift: 1 }, green: { r: 26, slope: [0.1, 0.05], shape: 1.3 },
        haz: [B(240, 14, 3, 3), B(-62, -4, 3, 3), B(-62, 4, 3, 3), B(-40, -16, 3, 3), S(330, 36, 18, 14)] },
      { par: 4, len: 405, yds: 414, dog: -8, end: -6, fw: [170, -20, 50], elev: { tee: 6, mid: 2, green: 2, greenLift: 1 }, green: { r: 20, slope: [0, 0.15] },
        haz: [B(210, -6, 3, 3), B(230, 4, 3, 3), S(160, 30, 20, 16)] },
      { par: 4, len: 365, yds: 371, dog: 22, end: 10, fw: [150, -20, 46], elev: { tee: 4, mid: 2, green: 4, greenLift: 2 }, green: { r: 22, slope: [-0.1, 0.15], shape: 1.2 },
        haz: [B(-13, 0, 8, 4), B(230, -14, 3, 3), S(240, 34, 16, 12)] },
      { par: 3, len: 175, yds: 187, dog: 0, end: 4, fw: null, elev: { tee: 2, mid: 2, green: 4, greenLift: 2 }, green: { r: 18, slope: [-0.1, 0.15] },
        haz: [B(-12, -2, 3, 3), S(60, -26, 16, 12)] },
      { par: 4, len: 350, yds: 352, dog: 0, end: 2, fw: [120, -20, 56], elev: { tee: 2, mid: 2, green: 2, greenLift: 1 }, green: { r: 18, slope: [0.05, 0.05] },
        haz: [B(210, -10, 3.5, 3.5), B(-50, -4, 3, 3), B(-50, 6, 3, 3), S(200, 32, 18, 14)] },
      { par: 4, len: 380, yds: 386, dog: -6, end: -4, fw: [150, -20, 52], elev: { tee: 2, mid: 2, green: 4, greenLift: 1 }, green: { r: 18, slope: [0.1, 0.1] },
        haz: [B(240, -14, 3, 3), B(-14, 10, 3, 3), S(220, -34, 18, 14)] },
      { par: 3, len: 174, yds: 174, dog: 0, end: -4, fw: null, elev: { tee: 4, mid: 2, green: 6, greenLift: 3 }, green: { r: 18, slope: [0, 0.3] },
        haz: [B(-10, 8, 3.5, 3.5), B(-6, -13, 4, 4), W("g+38", 8, 46, 14)] },
      { par: 4, len: 345, yds: 351, dog: 6, end: 4, fw: [140, -20, 50], elev: { tee: 2, mid: 2, green: 4, greenLift: 2 }, green: { r: 20, slope: [-0.1, 0.15], shape: 1.3 },
        haz: [B(225, 0, 3, 3), B(245, -6, 3, 3), B(250, 8, 3, 3), B(-14, -4, 3, 3), S(180, -32, 18, 14)] },
      { par: 4, len: 460, yds: 465, dog: -12, end: -8, fw: [160, -22, 50], elev: { tee: 4, mid: 4, green: 6, greenLift: 2 }, green: { r: 22, slope: [0.1, 0.15], shape: 1.2 },
        haz: [B(260, -12, 3, 3), B(266, -5, 3, 3), B(250, 10, 3, 3), S(250, 34, 18, 16)] },
      { par: 5, len: 600, yds: 614, dog: -10, end: -6, fw: [180, -28, 54], elev: { tee: 2, mid: 4, green: 6, greenLift: 2 }, green: { r: 24, slope: [-0.1, 0.2], shape: 1.2 },
        haz: [B(232, -14, 3, 3), B(236, -8, 3, 3), B(232, -2, 3, 3), B(-95, -8, 11, 8), B(-30, 14, 3, 3)] },
      { par: 4, len: 450, yds: 455, dog: 6, end: 2, fw: [160, -22, 52], elev: { tee: 2, mid: 4, green: 4, greenLift: 1 }, green: { r: 20, slope: [0.05, 0.1] },
        haz: [B(240, 0, 3.5, 3.5), B(-30, -10, 3, 3), S(200, 34, 18, 14)] },
      { par: 4, len: 410, yds: 418, dog: -14, end: -8, fw: [160, -22, 44], elev: { tee: 2, mid: 2, green: 4, greenLift: 2 }, green: { r: 20, slope: [-0.1, 0.1] },
        haz: [B(250, -2, 3, 3), B(254, 4, 3, 3), B(248, 10, 3, 3), B(-10, -14, 3, 3)] },
      { marks: [["sheds", 135, 26, 46, 8, 4.5], ["hotel", 165, 62, 80, 20, 16], ["road", "g+9", 4, 90, 5, 1.35], ["wall", "g+14", 4, 80, 1.6, 1]], par: 4, len: 480, yds: 495, dog: 45, end: 16, fw: [180, -26, 46], elev: { tee: 4, mid: 2, green: 6, greenLift: 3 }, green: { r: 15, slope: [-0.15, 0.1] },
        // Road Hole: drive over the hotel sheds; a long, shallow green set diagonally (front-right to back-left),
        // the Road Hole Bunker biting into its front-left, the road and stone wall just over the back
        design: { contour: "falseFront", complex: "flush", greenLobes: [{ x: 0.62, y: -0.28, a: 0.72, b: 0.33, rot: -0.42 }, { x: -0.55, y: 0.27, a: 0.75, b: 0.34, rot: -0.42 }] },
        haz: [B(-6, -12, 4, 4), B(-26, -6, 3, 3), S(180, 38, 16, 12)] },
      { marks: [["bridge", 70, -14, 9, 2.6, 0], ["dip", -27, -2, 10, 6, 1.1], ["clubhouse", "g+45", -30, 48, 20, 14, "ra"], ["clubhouse", -40, 62, 140, 14, 13, "ra"]], par: 4, len: 350, yds: 356, dog: 0, end: 0, fw: [100, -16, 70], elev: { tee: 2, mid: 2, green: 6, greenLift: 1 }, green: { r: 22, slope: [0, 0.3], shape: 1.1 },
        haz: [W(70, -14, 44, 2.5)] },
    ],
  },

  {
    id: "oaks",
    name: "Oakmont",
    style: "18 holes · par 70",
    tipsYds: 7349,
    autoDogleg: false,
    firmness: 1.15,
    cornerHazard: null,
    undulation: 8,
    frame: 5,
    desc: "Tribute to Pennsylvania's brutal championship test: almost treeless, hundreds of bunkers including rows of 'church pew' bunkers and a huge 'Sahara' bunker, ditches, thick rough and lightning-fast greens that tilt away. Par 70.",
    wind: [3, 12],
    seed: 113,
    roughSeverity: 0.1,
    roughW: 9,
    deepW: 34,
    theme: {
      oob: "#2f4628", deep: "#6f8a3d", rough: "#3f7d2c", fairway: "#59a73c", fairway2: "#6fb551",
      fringe: "#78bb57", green: "#8fcf6b", bunker: "#e9dcc0", bunkerEdge: "#b8a27a",
      water: "#355f73", waterEdge: "#6e97a7", tee: "#6fb551", tree: "#2c4f2b", treeHi: "#416b3c",
      trees: ["oak", "maple", "oak", "round"], treeEvery: 40, deepLabel: "Thick rough",
      tufts: { color: "#3b6d26", color2: "#557f30", density: 1.4 },
      shrub: "#3b6230", shrubEvery: 10,
    },
    holes: [
      { par: 4, len: 475, yds: 488, dog: 8, end: 6, fw: [190, -24, 30], elev: { tee: 44, mid: 14, green: 2, greenLift: 1 }, green: { r: 15, slope: [0, -0.3] },
        haz: [B(275, 22, 6, 20), B(-6, -17, 5, 8), B(250, -20, 5, 6)] },
      { marks: [["road", "t-28", 0, 220, 12, 1.57]], par: 4, len: 340, yds: 346, dog: 12, end: 8, fw: [150, -22, 28], elev: { tee: 4, mid: 6, green: 10, greenLift: 3 }, green: { r: 13, slope: [0.2, -0.15] },
        haz: [B(220, -16, 4, 5), B(232, -22, 4, 5), B(244, -16, 4, 5), B(-4, 15, 4, 7), B(-14, -12, 4, 4)] },
      { par: 4, len: 425, yds: 462, dog: 6, end: 4, fw: [170, -24, 30], elev: { tee: 6, mid: 4, green: 8, greenLift: 3 }, green: { r: 14, slope: [-0.2, 0.15] },
        haz: [["pews", 262, -38, 13, 46, 12], B(-4, 16, 4, 7), B(-15, -10, 4, 4)] },
      { par: 5, len: 600, yds: 611, dog: -14, end: -10, fw: [190, -28, 32], elev: { tee: 8, mid: 4, green: 6, greenLift: 2 }, green: { r: 14, slope: [0.15, -0.2] },
        haz: [["pews", 285, 36, 13, 46, 12], B(-90, -18, 5, 8), B(-4, -16, 4, 7), B(-4, 16, 4, 7)] },
      { par: 4, len: 380, yds: 408, dog: -20, end: -14, fw: [160, -22, 28], elev: { tee: 4, mid: 4, green: 6, greenLift: 3 }, green: { r: 13, slope: [-0.2, -0.15] },
        haz: [B(235, -20, 5, 7), B(245, 18, 5, 7), B(-4, 14, 4, 6), W(150, 30, 4, 40)] },
      { par: 3, len: 194, yds: 200, dog: 0, end: 4, fw: null, elev: { tee: 6, mid: 2, green: 4, greenLift: 2 }, green: { r: 13, slope: [0.2, -0.15] },
        haz: [B(-4, -16, 4, 7), B(-4, 16, 4, 7), B(-15, 0, 6, 3)] },
      { par: 4, len: 475, yds: 485, dog: 10, end: 6, fw: [185, -24, 30], elev: { tee: 6, mid: 6, green: 10, greenLift: 3 }, green: { r: 14, slope: [-0.15, -0.2] },
        haz: [B(270, 20, 5, 8), B(282, -20, 5, 8), B(-4, -16, 4, 7), B(-16, 12, 4, 4)] },
      { par: 3, len: 289, yds: 289, dog: 0, end: -4, fw: [200, -20, 28], elev: { tee: 4, mid: 2, green: 4, greenLift: 2 }, green: { r: 15, slope: [0.15, -0.15] },
        haz: [["sand", -78, -26, 13, 48], B(-4, 16, 4, 7)] },
      { marks: [["clubhouse", "g+46", -16, 54, 20, 11, "tudor"]], par: 4, len: 470, yds: 472, dog: -6, end: -4, fw: [185, -24, 30], elev: { tee: 2, mid: 8, green: 24, greenLift: 4 }, green: { r: 16, slope: [0.1, 0.2], shape: 1.1 },
        haz: [B(265, -20, 5, 8), B(270, 20, 5, 8), B(-4, -17, 4, 7), B(-4, 17, 4, 7)] },
      { par: 4, len: 455, yds: 447, dog: 8, end: 6, fw: [180, -24, 30], elev: { tee: 14, mid: 8, green: 4, greenLift: 1 }, green: { r: 14, slope: [0.1, -0.3] },
        haz: [B(255, -21, 5, 9), B(268, 21, 5, 9), B(-4, -16, 4, 7), B(-14, 12, 4, 4)] },
      { par: 4, len: 375, yds: 391, dog: -8, end: -6, fw: [160, -22, 28], elev: { tee: 4, mid: 8, green: 16, greenLift: 4 }, green: { r: 13, slope: [-0.2, 0.15] },
        haz: [B(230, 18, 5, 7), B(-4, -15, 4, 6), B(-14, 10, 4, 4)] },
      { par: 5, len: 660, yds: 632, dog: -20, end: -14, fw: [190, -28, 32], elev: { tee: 8, mid: 4, green: 10, greenLift: 3 }, green: { r: 14, slope: [0.2, -0.2] },
        haz: [B(275, -21, 5, 9), B(300, 21, 5, 9), B(-110, -20, 5, 8), B(-110, 18, 5, 8), B(-4, -15, 4, 7)] },
      { par: 3, len: 183, yds: 182, dog: 0, end: 2, fw: null, elev: { tee: 6, mid: 2, green: 4, greenLift: 2 }, green: { r: 13, slope: [-0.2, 0.15] },
        haz: [B(-4, -15, 4, 7), B(-4, 15, 4, 7), B(-15, 0, 6, 3)] },
      { par: 4, len: 355, yds: 379, dog: 10, end: 8, fw: [150, -22, 28], elev: { tee: 4, mid: 6, green: 8, greenLift: 3 }, green: { r: 13, slope: [0.2, -0.2] },
        haz: [B(215, -18, 4, 5), B(228, 18, 4, 5), B(-4, -14, 4, 6), B(-14, 10, 4, 4)] },
      { par: 4, len: 495, yds: 507, dog: -10, end: -8, fw: [190, -24, 30], elev: { tee: 8, mid: 6, green: 6, greenLift: 2 }, green: { r: 15, slope: [0.15, -0.2] },
        haz: [["pews", 268, -32, 10, 30, 8], B(285, 21, 5, 8), B(-4, 16, 4, 7)] },
      { par: 3, len: 231, yds: 236, dog: 0, end: -4, fw: [170, -18, 26], elev: { tee: 6, mid: 2, green: 4, greenLift: 2 }, green: { r: 14, slope: [-0.2, -0.15] },
        haz: [B(-4, -16, 4, 7), B(-15, 12, 5, 4)] },
      { par: 4, len: 310, yds: 312, dog: 4, end: 2, fw: [150, -46, 24], elev: { tee: 2, mid: 10, green: 22, greenLift: 4 }, green: { r: 11, slope: [0.15, 0.2] },
        haz: [B(-13, 8, 5, 6), B(-4, -13, 3.5, 6), B(-20, -6, 4, 4), B(200, -14, 4, 5), B(210, 12, 4, 5)] },
      { marks: [["clubhouse", "g+50", 12, 54, 20, 11, "tudor"]], par: 4, len: 480, yds: 502, dog: 10, end: 6, fw: [190, -24, 30], elev: { tee: 8, mid: 10, green: 20, greenLift: 3 }, green: { r: 15, slope: [0.1, 0.25] },
        haz: [B(270, -21, 5, 9), B(282, 21, 5, 9), B(-4, -16, 4, 7), B(-14, 14, 4, 4)] },
    ],
  },
];
