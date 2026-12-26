// ============================================================================
// FANTASY COURSES (v30) — Quick Play only. Original, invented layouts.
//
// They're added to COURSES with `fantasy: true`. Career mode's course pool, the
// online lobby and the home-screen attract loop all skip that flag, so these
// never show up anywhere but Quick Play's "Fantasy Courses" section.
//
// Same hole format as courses.js, plus:
//   yds   : scorecard yardage from the championship tees (the hole is fitted to it)
//   name  : hole name, note : one-line description (shown in the setup screen and on the tee)
//   design: architect overrides (e.g. { arch: "split5" } for a two-route par 5)
// Every forced carry is checked by tools/validate-courses.js --play (route test).
// ============================================================================
(function () {
  if (typeof COURSES === "undefined") return;
  const B = (at, off, a, b) => ["bunker", at, off, a, b];
  const W = (at, off, a, b) => ["water", at, off, a, b];
  const T = (at, off, r, n) => ["trees", at, off, r, n];
  const S = (at, off, r, n) => ["shrubs", at, off, r, n];
  const ISL = (rx, ry, margin = 1.5) => ["island", margin, 0, rx, ry];
  const fit = (holes, total) => {   // scale the scorecard so the card adds up to the advertised length
    const sum = holes.reduce((a, h) => a + h.yds, 0), k = total / sum;
    holes.forEach((h) => (h.yds = Math.round(h.yds * k)));
    return holes;
  };
  const make = (o) => ({ fantasy: true, approx: false, autoDogleg: false, cornerHazard: null, architect: true, ...o, tipsYds: o.holes.reduce((a, h) => a + h.yds, 0) });

  // --------------------------------------------------------------------------------------------
  // 1. OBSIDIAN ARCHIPELAGO — volcanic islands, black sand, turquoise ocean
  // --------------------------------------------------------------------------------------------
  const obsidian = make({
    id: "obsidian", name: "Obsidian Archipelago", location: "Kaʻelo Islands, Pacific Ocean", style: "Fantasy · 18 holes",
    tag: "Volcanic island golf", seed: 901, firmness: 1.02, undulation: 9, frame: 6, roughW: 8, deepW: 30, wind: [8, 18],
    desc: "Tropical volcanic chaos. Tees on 150-foot lava shelves, rivers of molten rock, basalt sea stacks and sea arches, waterfalls off black cliffs and greens on pedestals in the surf. Natural rock bridges and hidden ledges reward the brave: the 4th has a lava-bridge shortcut, the 9th drops 160 feet to an ocean green, the 15th sits in a molten crater.",
    logo: { bg: "#10171a", ring: "#1aa3b8", fg: "#f2efe8", mark: "volcano" },
    sound: "surf",
    conditions: { stimp: 12, roughHeight: 2.8 },
    archStyle: { bunker: "rugged", edgeAmp: 1.35, landAmp: 1.3, contourAmp: 1.05 },
    theme: {
      key: "tropical", fantasy: "volcanic",
      oob: "#24201d", deep: "#3b3632", rough: "#3e8a36", fairway: "#5aaf3f", fairway2: "#71c153",
      fringe: "#7cc75a", green: "#8fd56b", bunker: "#3a3633", bunkerEdge: "#1f1c19",
      water: "#138fa6", waterEdge: "#5fd8e2", tee: "#71c153", tree: "#22512a", treeHi: "#357039",
      trees: ["palm", "palm", "round", "palm"], treeEvery: 15, deepLabel: "Lava Rock",
      shrub: "#2f6a2c", flower: ["#ff5a7a", "#ffd23f", "#ff8a3d"], shrubEvery: 7,
    },
    holes: fit([
      { name: "Lava Shelf", note: "Downhill off a 130-foot lava shelf, over a glowing vent. Two sea stacks stand in the landing zone: find the gap, or bank one off them.", par: 4, yds: 420, dog: 18, end: 10, fw: [170, -20, 34],
        marks: [["chasm", 150, 0, 60, 14, 60, 4, 0, "lava"], ["spire", 250, -8, 3, 45], ["spire", 232, 15, 2.6, 38]], elev: { tee: 130, mid: 60, green: 40, teeLift: 8, greenLift: 4 }, green: { r: 14, slope: [0.12, -0.08] },
        haz: [B(250, -22, 7, 12), B(-4, 18, 5, 8), T(150, 34, 12, 6), S(120, -40, 14, 10)] },
      { name: "Black Sands", note: "Thread the sea arch at 300, or fly it. The surf shelf on the right is the shortcut to a flick wedge, if you can hold it above the ocean.", par: 4, yds: 462, dog: -24, end: -12, fw: [180, -22, 32],
         marks: [["sea", 120, "g+30", 1, 32, 9], ["arch", 300, -2, 30, 48, 2.2, 0], ["pad", 255, 30, 12, 16, 0, 0, 3]], elev: { tee: 40, mid: 18, green: 14, teeLift: 6, greenLift: 3 }, green: { r: 13, slope: [-0.15, 0.1] },
        haz: [B(262, 20, 6, 14), B(-6, 17, 6, 9), B(-3, -19, 4, 7), T(240, -36, 12, 6)] },
      { name: "Steam Vent", note: "All carry from a 150-foot perch over a lava pit. The ledge on the left is the bail-out; anything short is molten.", par: 3, yds: 212, dog: 0, end: 6, fw: null,
         marks: [["chasm", 105, 0, 42, 40, 70, 4, 0, "lava"], ["pad", 150, -34, 12, 14, 0, 0, 3], ["spire", -14, 24, 3, 40]], elev: { tee: 150, mid: 60, green: 30, teeLift: 10, greenLift: 4 }, green: { r: 14, slope: [0.18, 0.05] },
        haz: [B(-10, -16, 6, 6), B(-2, 18, 4, 8)] },
      { name: "The Split", note: "Two routes split by a lava ravine. Safe and long on the right; on the left, carry the gap, or run it across the natural rock bridge, and save 60 yards.", par: 5, yds: 612, dog: -46, end: -30, fw: [190, -20, 34],
        design: { arch: "split5" },  marks: [["chasm", 330, -34, 24, 12, 70, 3, 0, "lava"], ["span", 312, -34, 348, -34, 7, 0]], elev: { tee: 60, mid: 30, green: 40, teeLift: 6, greenLift: 6 }, green: { r: 15, slope: [0.15, -0.18], tier: 1 },
        haz: [B(250, 26, 7, 13), B(-22, 14, 9, 4), B(-3, -18, 5, 8), T(380, 34, 14, 8)] },
      { name: "The Gauntlet", note: "Thirty yards of fairway between two rivers of lava, climbing to a green on a rock plinth 50 feet up. There is no bail-out.", par: 4, yds: 448, dog: 22, end: 14, fw: [175, -22, 28],
        marks: [["chasm", 240, -31, 10, 115, 60, 3, 0, "lava"], ["chasm", 240, 31, 10, 115, 60, 3, 0, "lava"]], elev: { tee: 24, mid: 40, green: 75, teeLift: 4, greenLift: 6 }, green: { r: 13, slope: [-0.12, -0.16] },
        haz: [B(240, -18, 6, 12), B(270, 20, 6, 10), B(-4, 17, 5, 8), S(200, -34, 14, 12), S(260, 36, 14, 12)] },
      { name: "Driftwood", note: "Drivable along the surf. The direct line flies the cove to a hidden ledge pin-high; the fairway route is longer but dry.", par: 4, yds: 352, dog: 12, end: 18, fw: [140, -50, 32],
         marks: [["sea", 60, "g+40", 1, 30, 8], ["pad", -36, 22, 12, 12, 0, 0, 3]], elev: { tee: 26, mid: 12, green: 10, teeLift: 5, greenLift: 2 }, green: { r: 13, slope: [0.2, 0.08] },
        haz: [B(-30, -6, 12, 6), B(-6, -18, 5, 9), B(-2, 16, 4, 6), T(150, -38, 12, 6)] },
      { name: "Stairway", note: "A 140-foot climb up three volcanic terraces to a green cut into the summit. Land on a terrace, not the wall below it, and take two extra clubs.", par: 4, yds: 472, dog: -14, end: -18, fw: [185, -24, 32],
        marks: [["plateau", 190, 0, 46, 40, 35, 5, 0], ["plateau", 330, 0, 44, 40, 35, 5, 0]], elev: { tee: 10, mid: 40, green: 150, teeLift: 3, greenLift: 6 }, green: { r: 14, slope: [-0.14, 0.18], tier: -1 },
        haz: [B(255, -22, 7, 12), B(-16, 0, 11, 4), B(-3, 18, 5, 8), T(200, 36, 14, 8)] },
      { name: "Waterfall Bay", note: "A waterfall pours off the lava cliff into the lagoon. A rock causeway across the lagoon is the hero's route to the green in two.", par: 5, yds: 578, dog: 40, end: 24, fw: [190, -18, 34],
        marks: [["plateau", -70, -46, 20, 24, 70, 4, 0], ["falls", -70, -46, 10, 0], ["span", -80, -12, -26, 14, 5, 0]], elev: { tee: 36, mid: 18, green: 10, teeLift: 6, greenLift: 2 }, green: { r: 15, slope: [0.14, 0.16] },
        haz: [W(-48, 6, 30, 16), B(270, -24, 7, 13), B(-6, 20, 5, 8), B(-3, -18, 4, 7), T(300, 36, 14, 8)] },
      { name: "Ocean Crown", note: "Signature. A 160-foot drop to a green alone in the Pacific, ringed by three sea stacks. Clip a stack and it's anyone's guess.", par: 3, yds: 205, dog: 0, end: -4, fw: null,
         marks: [["sea", 20, "g+60", 1, 26, 10], ["sea", 40, "g+60", -1, 26, 10], ["spire", 95, -22, 4, 60], ["spire", 130, 24, 3, 45], ["spire", -34, 30, 3.5, 50]], elev: { tee: 160, mid: 30, green: 10, teeLift: 10, greenLift: 1 }, green: { r: 14, slope: [0.1, 0.12] },
        haz: [ISL(32, 32, 2.5), B(-4, -15, 4, 5)] },
      { name: "The Fortress", note: "A 110-foot fortress of lava rock fills the corner. Play round it, or take it on: clear the wall and you're left a flick to the green.", par: 4, yds: 452, dog: 34, end: 20, fw: [180, -22, 32],
        marks: [["plateau", 215, 26, 26, 32, 110, 5, 0]], elev: { tee: 20, mid: 16, green: 20, teeLift: 4, greenLift: 4 }, green: { r: 14, slope: [-0.16, 0.08] },
        haz: [B(245, 22, 7, 12), B(-5, -18, 5, 8), B(-14, 14, 7, 4), S(150, -36, 16, 14), T(260, 38, 14, 7)] },
      { name: "Ravine", note: "A 100-foot-deep lava ravine between tee and green. The natural rock bridge on the left is fairway, for those who'd rather walk.", par: 3, yds: 188, dog: 0, end: 8, fw: null,
         marks: [["chasm", 100, 0, 40, 18, 100, 3, 0, "lava"], ["span", 76, -22, 124, -22, 5, 0]], elev: { tee: 60, mid: 20, green: 50, teeLift: 6, greenLift: 4 }, green: { r: 13, slope: [0.16, -0.1], shape: 1.25 },
        haz: [B(-3, -18, 4, 7), B(-14, 12, 6, 4)] },
      { name: "Trade Winds", note: "Island-hopping par 5: two inlets of open sea to carry and a sea arch to thread on the way to the cape green.", par: 5, yds: 596, dog: -30, end: -14, fw: [195, -20, 34],
        marks: [["chasm", 225, 0, 70, 13, 45, 4, 0, "water"], ["chasm", -140, 0, 70, 12, 45, 4, 0, "water"], ["arch", 330, 0, 34, 50, 2.4, 0]], elev: { tee: 18, mid: 28, green: 22, teeLift: 4, greenLift: 4 }, green: { r: 15, slope: [0.16, 0.1] },
        haz: [B(260, 22, 7, 13), B(380, 0, 18, 4), B(-5, -19, 5, 9), B(-4, 18, 5, 8), T(320, -38, 14, 8)] },
      { name: "Spire Garden", note: "A forest of basalt spires in the landing zone. Fire through the gaps or go over the top; hit one and the ball goes anywhere.", par: 4, yds: 438, dog: 20, end: 16, fw: [175, -22, 30],
         marks: [["sea", 200, "g+30", 1, 34, 9], ["spire", 230, -10, 2.6, 50], ["spire", 255, 6, 3, 55], ["spire", 270, -18, 2.4, 40], ["spire", 290, 14, 2.8, 48], ["spire", 212, 16, 2.2, 36], ["spire", 305, -4, 2.5, 44]], elev: { tee: 28, mid: 22, green: 18, teeLift: 5, greenLift: 3 }, green: { r: 13, slope: [0.22, 0.06] },
        haz: [B(250, -22, 7, 12), B(-4, -18, 5, 8), S(180, -36, 14, 12)] },
      { name: "Tide Pool", note: "Dogleg left round a sea cove. Cut the corner over the surf to a hidden ledge, and it's a wedge in.", par: 4, yds: 418, dog: -48, end: -32, fw: [170, -20, 32],
        design: { arch: "cape" },  marks: [["sea", 40, 230, -1, 26, 7], ["chasm", 210, -50, 34, 44, 40, 4, 0, "water"], ["pad", -80, -30, 14, 14, 0, 0, 3]], elev: { tee: 22, mid: 10, green: 14, teeLift: 4, greenLift: 3 }, green: { r: 13, slope: [-0.18, 0.1] },
        haz: [B(225, 22, 6, 11), B(-3, -17, 4, 7), B(-15, 14, 7, 4)] },
      { name: "Moon Crater", note: "The green sits on a pedestal in the middle of a molten crater. Land it on the platform, or don't bother.", par: 3, yds: 230, dog: 0, end: -6, fw: [180, -16, 24],
        design: { arch: "punchbowl" },  marks: [["mound", -6, -24, 10, 18, 3], ["mound", -6, 24, 10, 18, 3], ["chasm", -1, 0, 32, 30, 60, 3, 0, "lava"]], elev: { tee: 70, mid: 40, green: 30, teeLift: 6, greenLift: 4 }, green: { r: 15, slope: [0.08, 0.08] },
        haz: [B(-16, -10, 6, 5), B(-16, 12, 6, 5)] },
      { name: "The Caldera", note: "Drive from the crater rim to the caldera floor 120 feet below, then climb back out to a green on the far rim.", par: 4, yds: 466, dog: 30, end: 12, fw: [215, -22, 32],
         marks: [["dip", 120, -10, 40, 40, 12]], elev: { tee: 130, mid: 10, green: 90, teeLift: 8, greenLift: 6 }, green: { r: 14, slope: [-0.14, 0.14], tier: 1 },
        haz: [W(120, -10, 36, 34), B(260, -20, 6, 11), B(-4, 18, 5, 8), B(-3, -18, 4, 7), S(90, 48, 14, 10)] },
      { name: "Kaimana", note: "A waterfall spills off the lava cliff on the left into a pool beside the landing zone. The right side is the sea.", par: 4, yds: 444, dog: -16, end: -10, fw: [180, -22, 32],
        marks: [["plateau", 210, -56, 26, 60, 80, 5, 0], ["falls", 210, -52, 12, 0]], elev: { tee: 22, mid: 26, green: 36, teeLift: 4, greenLift: 5 }, green: { r: 14, slope: [0.12, 0.16] },
        haz: [B(250, 22, 7, 12), B(-5, -18, 5, 8), T(200, -36, 14, 8), T(330, 38, 14, 8), W(215, -27, 8, 16)] },
      { name: "Last Light", note: "The finale runs along the sea cliffs: a cove to cut, a sea arch to thread, and a headland green above the surf.", par: 5, yds: 612, dog: -40, end: -22, fw: [195, -24, 34],
         marks: [["sea", 30, "g+50", -1, 34, 10], ["clubhouse", "g+70", 30, 54, 18, 10, "med"], ["arch", 420, 4, 30, 50, 2.4, 0], ["chasm", 300, -36, 26, 30, 50, 4, 0, "water"]], elev: { tee: 26, mid: 18, green: 44, teeLift: 5, greenLift: 8 }, green: { r: 15, slope: [-0.12, 0.2], tier: -1 },
        haz: [B(270, 22, 7, 13), B(400, -18, 6, 10), B(-6, 19, 5, 8), B(-22, -10, 8, 4), T(320, 40, 14, 9)] },
    ], 7512),
  });

  // --------------------------------------------------------------------------------------------
  // 2. SKYFALL PEAKS — extreme alpine mountain golf (7,600 ft: the ball flies a little further)
  // --------------------------------------------------------------------------------------------
  const skyfall = make({
    id: "skyfall", name: "Skyfall Peaks", location: "Aurelian Alps, 7,600 ft", style: "Fantasy · 18 holes",
    tag: "Extreme alpine golf", seed: 902, firmness: 0.95, undulation: 11, frame: 10, roughW: 8, deepW: 26, wind: [4, 14],
    desc: "Islands floating above a sea of cloud. Tees 250 feet above the fairways, land bridges between islands, a green that floats on its own, knife-edge ridges and rock needles. Miss the land and the ball is gone into the clouds. Thin air adds carry, so judging the drop matters on every shot.",
    logo: { bg: "#0f1a2a", ring: "#9fd3ff", fg: "#ffffff", mark: "peak" },
    sound: "alpine",
    conditions: { stimp: 11.5, roughHeight: 2.6, altitudeFt: 7600 },
    archStyle: { landAmp: 1.4, contourAmp: 1.1, edgeAmp: 1.15, frameMounds: 1.4 },
    theme: {
      key: "parkland", fantasy: "alpine",
      oob: "#2b392c", deep: "#4f6440", rough: "#468a3a", fairway: "#5bad45", fairway2: "#71bf57",
      fringe: "#7cc461", green: "#8fd26f", bunker: "#ece8dc", bunkerEdge: "#cdc5ad",
      water: "#2a86ad", waterEdge: "#8fd8ef", tee: "#71bf57", tree: "#1b3d26", treeHi: "#2c5a36",
      trees: ["pine", "pine", "pine", "birch", "pine"], treeEvery: 7, deepLabel: "Alpine Meadow",
      shrub: "#36572f", flower: ["#7a66d8", "#ffffff", "#f2d14a"], shrubEvery: 8,
    },
    holes: fit([
      { name: "Base Camp", note: "A gentle start on the summit plateau. The island's edge falls 120 feet into the clouds all down the right side.", par: 4, yds: 432, dog: -16, end: -8, fw: [175, -22, 34],
        marks: [["chasm", 250, 47, 16, 150, 120, 3, 0, "cloud"]], elev: { tee: 30, mid: 20, green: 26, teeLift: 4, greenLift: 4 }, green: { r: 14, slope: [0.1, 0.12] },
        haz: [B(245, -22, 7, 12), B(-4, 18, 5, 8), T(150, 36, 14, 8), T(300, -36, 14, 8)] },
      { name: "Needle's Eye", note: "A rock arch frames the fairway at 230. Through it is perfect; the rock needles either side are not.", par: 4, yds: 408, dog: 26, end: 16, fw: [170, -22, 26],
        marks: [["arch", 230, 0, 22, 40, 2, 0], ["spire", 200, -20, 2.4, 45], ["spire", 260, 20, 2.4, 50]], elev: { tee: 24, mid: 34, green: 30, teeLift: 4, greenLift: 4 }, green: { r: 13, slope: [-0.14, 0.1] },
        haz: [T(160, -26, 14, 12), T(250, 26, 14, 12), B(-4, -17, 5, 7), B(-14, 14, 6, 4)] },
      { name: "Cliffhanger", note: "From a tee 220 feet up, carry 80 yards of open sky to the island below. The safe line is right.", par: 4, yds: 486, dog: 10, end: 6, fw: [215, -22, 32],
         marks: [["chasm", 110, 0, 70, 40, 140, 4, 0, "cloud"]], elev: { tee: 220, mid: 40, green: 30, teeLift: 10, greenLift: 4 }, green: { r: 14, slope: [0.14, -0.14] },
        haz: [B(270, 22, 7, 12), B(-4, -18, 5, 8), T(330, -36, 14, 8)] },
      { name: "Floating Green", note: "The green floats alone in the sky. A footbridge is the only way on, and the only margin for error.", par: 3, yds: 198, dog: 0, end: -6, fw: null,
        marks: [["chasm", -2, 0, 34, 32, 160, 3, 0, "cloud"], ["span", -44, 0, -16, 0, 4, 0]], elev: { tee: 60, mid: 30, green: 40, teeLift: 6, greenLift: 4 }, green: { r: 13, slope: [-0.18, 0.12], shape: 1.2 },
        haz: [B(-12, -14, 6, 5), B(-3, 17, 4, 7), S(-10, 30, 10, 10)] },
      { name: "Switchback", note: "Two islands joined by a 40-yard land bridge. Lay up on the first island, or run it across the bridge.", par: 5, yds: 588, dog: 40, end: -10, dog2: -40, fw: [190, -20, 32],
        marks: [["chasm", 300, 0, 70, 22, 140, 4, 0, "cloud"], ["span", 276, 0, 324, 0, 10, 0]], elev: { tee: 10, mid: 24, green: 44, teeLift: 3, greenLift: 5 }, green: { r: 15, slope: [0.12, 0.18] },
        haz: [W(300, -40, 10, 120), B(250, 24, 7, 12), B(-5, 18, 5, 8), T(380, 36, 14, 9)] },
      { name: "Lodge View", note: "Waterfalls tumble off the island's edge beside the green; the lodge pond guards the tee.", par: 4, yds: 458, dog: -28, end: -16, fw: [180, -22, 32],
         marks: [["clubhouse", "g+60", -36, 48, 16, 10, "lodge"], ["plateau", -40, 46, 22, 26, 60, 4, 0], ["falls", -40, 46, 10, 180]], elev: { tee: 40, mid: 28, green: 24, teeLift: 6, greenLift: 3 }, green: { r: 14, slope: [0.16, 0.1] },
        haz: [W(-14, -24, 14, 18), B(255, 22, 7, 12), B(-3, 18, 5, 8)] },
      { name: "The Waterfall", note: "A par 3 to a green beneath a 70-foot waterfall. The plunge pool eats anything short.", par: 3, yds: 186, dog: 0, end: 4, fw: null,
         marks: [["bridge", 110, 14, 22, 3, 0], ["plateau", "g+18", 0, 30, 12, 70, 4, 0], ["falls", "g+16", 0, 12, 90]], elev: { tee: 28, mid: 14, green: 22, teeLift: 6, greenLift: 4 }, green: { r: 13, slope: [0.08, 0.18], tier: 1 },
        haz: [W(110, 0, 38, 7), B(-3, -17, 4, 7), B(-14, 14, 6, 4), T(-5, 38, 12, 6)] },
      { name: "Glacier", note: "A 100-foot drop off the glacier shelf to a fairway between two needles of grey rock.", par: 4, yds: 438, dog: 18, end: 10, fw: [180, -22, 34],
        marks: [["spire", 240, -18, 3, 60], ["spire", 260, 16, 2.6, 50]], elev: { tee: 110, mid: 30, green: 24, teeLift: 8, greenLift: 4 }, green: { r: 13, slope: [-0.12, -0.12] },
        haz: [B(250, -22, 7, 12), B(-5, 18, 5, 8), B(-16, -8, 7, 4), T(200, 38, 14, 8)] },
      { name: "Avalanche", note: "The longest drop on the course: 260 feet from the summit tee. The ball hangs forever, and then the wind takes it.", par: 5, yds: 596, dog: -34, end: -20, fw: [195, -20, 34],
        elev: { tee: 260, mid: 60, green: 30, teeLift: 12, greenLift: 3 }, green: { r: 15, slope: [0.16, -0.1] },
        haz: [B(270, 22, 7, 13), B(-24, -12, 9, 4), B(-4, 18, 5, 8), W(-60, 22, 12, 18), T(360, -38, 14, 8)] },
      { name: "Timberline", note: "Cut the dogleg across the void to a floating platform. Miss it and you're in the clouds.", par: 4, yds: 462, dog: 30, end: 18, fw: [180, -22, 30],
        marks: [["chasm", 230, 52, 26, 60, 140, 4, 0, "cloud"], ["pad", 235, 52, 11, 13, 0, 6, 2]], elev: { tee: 22, mid: 36, green: 54, teeLift: 4, greenLift: 7 }, green: { r: 14, slope: [0.1, 0.2] },
        haz: [B(245, -22, 7, 12), B(-4, -18, 5, 8), T(170, 36, 14, 10), T(260, -34, 14, 9)] },
      { name: "Crevasse", note: "A crevasse 150 feet deep splits the hole. Two needles of rock guard the carry.", par: 3, yds: 228, dog: 0, end: 6, fw: [190, -16, 24],
         marks: [["dip", 110, 0, 32, 14, 9], ["bridge", 110, -18, 18, 3, 0], ["chasm", 140, 0, 60, 12, 150, 3, 0, "cloud"], ["spire", 160, -15, 2, 40], ["spire", 160, 15, 2, 40]], elev: { tee: 36, mid: 20, green: 32, teeLift: 6, greenLift: 4 }, green: { r: 14, slope: [-0.12, 0.1] },
        haz: [W(110, 0, 32, 7), B(-4, 17, 5, 8), B(-13, -12, 6, 4)] },
      { name: "Echo Valley", note: "Down a valley between two rock walls 100 feet high. The echo is free.", par: 4, yds: 424, dog: -12, end: -6, fw: [175, -22, 32],
        marks: [["plateau", 220, -46, 14, 170, 100, 4, 0], ["plateau", 220, 46, 14, 170, 100, 4, 0]], elev: { tee: 64, mid: 30, green: 28, teeLift: 8, greenLift: 4 }, green: { r: 13, slope: [0.16, 0.08] },
        haz: [W(240, 40, 12, 110), B(255, -22, 7, 12), B(-4, 17, 5, 8)] },
      { name: "Thin Air", note: "Three islands, two land bridges, and thin air that carries the ball. The bridges are fairway; the gaps are not.", par: 5, yds: 640, dog: 24, end: 14, fw: [190, -22, 24],
        marks: [["chasm", 230, 0, 70, 14, 140, 4, 0, "cloud"], ["span", 212, 0, 248, 0, 9, 0], ["chasm", 430, 0, 70, 14, 140, 4, 0, "cloud"], ["span", 412, 0, 448, 0, 9, 0]], elev: { tee: 10, mid: 48, green: 92, teeLift: 3, greenLift: 9 }, green: { r: 14, slope: [-0.14, 0.18], tier: 1 },
        haz: [B(245, -18, 6, 12), B(262, 18, 6, 11), B(420, -16, 7, 10), B(-4, -17, 5, 8), B(-16, 12, 7, 4), T(330, 34, 14, 10)] },
      { name: "Marmot", note: "A natural arch stands over the landing zone. Through it the green opens up; around it, trees.", par: 4, yds: 440, dog: -22, end: -14, fw: [180, -22, 30],
        marks: [["arch", 250, 0, 28, 45, 2.2, 0]], elev: { tee: 40, mid: 34, green: 32, teeLift: 6, greenLift: 4 }, green: { r: 13, slope: [0.14, -0.12] },
        haz: [B(255, -18, 6, 10), B(268, 18, 6, 10), B(-4, 17, 5, 8), T(150, -36, 14, 8)] },
      { name: "Gondola", note: "A 230-foot plunge from the gondola station to a green on a ledge. Club down three, or four.", par: 3, yds: 172, dog: 0, end: -4, fw: null,
        marks: [["chasm", -38, 0, 40, 20, 100, 3, 0, "cloud"]], elev: { tee: 260, mid: 60, green: 30, teeLift: 12, greenLift: 3 }, green: { r: 12, slope: [0.12, 0.14], shape: 0.95 },
        haz: [W(-18, 4, 26, 8), B(-3, -16, 4, 6), B(-4, 16, 4, 6)] },
      { name: "Riverbend", note: "The void bends round the left. Carry the corner to the hidden shelf and it's a short iron in.", par: 4, yds: 452, dog: -36, end: -22, fw: [180, -22, 32],
        marks: [["chasm", 200, -48, 30, 70, 140, 4, 0, "cloud"], ["pad", -90, -28, 13, 14, 0, 0, 3]], elev: { tee: 28, mid: 20, green: 18, teeLift: 4, greenLift: 2 }, green: { r: 14, slope: [-0.16, 0.1] },
        haz: [W(-20, -30, 14, 40), B(250, 22, 7, 12), B(-16, 14, 7, 4)] },
      { name: "Ridgeline", note: "A knife-edge ridge with the void on both sides, twenty-six yards wide. Breathe.", par: 4, yds: 418, dog: 16, end: 10, fw: [190, -22, 34],
         marks: [["mound", 150, 0, 30, 14, 4], ["chasm", 230, -31, 12, 150, 150, 3, 0, "cloud"], ["chasm", 230, 31, 12, 150, 150, 3, 0, "cloud"]], elev: { tee: 24, mid: 34, green: 20, teeLift: 4, greenLift: 3 }, green: { r: 13, slope: [0.1, 0.16] },
        haz: [B(240, 22, 7, 12), B(-4, -17, 5, 8), T(300, -36, 14, 8)] },
      { name: "Summit", note: "Finish 160 feet up at the summit lodge: two terraces, a final wall, and the whole range below.", par: 4, yds: 500, dog: -20, end: -14, fw: [220, -22, 34],
         marks: [["clubhouse", "g+70", 20, 60, 18, 12, "lodge"], ["plateau", 200, 0, 46, 40, 40, 5, 0], ["plateau", 340, 0, 42, 40, 40, 5, 0]], elev: { tee: 20, mid: 60, green: 180, teeLift: 4, greenLift: 6 }, green: { r: 15, slope: [0.14, 0.12], tier: -1 },
        haz: [B(285, 22, 7, 13), B(-4, -19, 5, 8), B(-18, 12, 8, 4), T(340, -38, 14, 9)] },
    ], 7310),
  });

  // --------------------------------------------------------------------------------------------
  // 3. MIRAGE 9X — futuristic desert fantasy golf
  // --------------------------------------------------------------------------------------------
  const mirage = make({
    id: "mirage", name: "Mirage 9X", location: "Al-Sahra Free Zone, Arabian Desert", style: "Fantasy · 18 holes",
    tag: "Futuristic desert golf", seed: 903, firmness: 1.1, undulation: 10, frame: 8, roughW: 6, deepW: 34, wind: [6, 16],
    desc: "A futuristic resort run through a red-rock canyon. Sandstone arches to thread, slot canyons between 100-foot walls, hoodoo fields, a 150-foot monolith, mesas with fairway on top and river ravines with natural bridges. Every wall you dare to fly is a shortcut.",
    logo: { bg: "#140c1e", ring: "#ff9b3d", fg: "#ffe7c4", mark: "ring" },
    sound: "desert",
    conditions: { stimp: 12.5, roughHeight: 2.2 },
    archStyle: { bunker: "waste", edgeAmp: 1.3, landAmp: 1.35, complex: { plinth: 3, runoff: 2, bowl: 1, flush: 0.5 } },
    theme: {
      key: "desert", fantasy: "futuredesert",
      oob: "#b96a3e", deep: "#d7a463", rough: "#6c9c44", fairway: "#5db446", fairway2: "#74c55b",
      fringe: "#80ca62", green: "#92d670", bunker: "#f3dfb0", bunkerEdge: "#cfae76",
      water: "#0d5aa8", waterEdge: "#49b4ff", tee: "#74c55b", tree: "#3f6a30", treeHi: "#56843f",
      trees: ["palm", "palm", "cactus", "palm"], treeEvery: 18, deepLabel: "Desert Waste",
      shrub: "#7d8c47", shrubEvery: 8,
    },
    holes: fit([
      { name: "Arrival", note: "Welcome to the canyon. A 60-foot sandstone arch frames the drive.", par: 4, yds: 452, dog: 20, end: 12, fw: [175, -22, 36],
        marks: [["arch", 190, 0, 40, 60, 3, 0]], elev: { tee: 18, mid: 14, green: 20, teeLift: 4, greenLift: 4 }, green: { r: 14, slope: [0.12, -0.1] },
        haz: [B(250, -22, 8, 14), B(-4, 18, 5, 8), T(180, 36, 12, 5)] },
      { name: "The Mirage", note: "Drivable, via the Table: a 90-foot mesa rising out of the canyon lake with a fairway on its summit. That's the shortcut; the long way round is safe.", par: 4, yds: 338, dog: -30, end: -20, fw: [110, -40, 30],
        design: { arch: "split" },  marks: [["dip", 210, 6, 26, 60, 12], ["pad", 205, 6, 15, 15, 0, 90, 4]], elev: { tee: 34, mid: 12, green: 30, teeLift: 6, greenLift: 6 }, green: { r: 13, slope: [-0.16, 0.1] },
        haz: [W(210, 6, 18, 50), B(-4, 16, 5, 7), B(-14, -12, 6, 4)] },
      { name: "Dune Sea", note: "A river canyon cuts across the second shot. Carry it, or take the natural bridge on the left.", par: 5, yds: 612, dog: 36, end: 20, fw: [190, -20, 34],
         marks: [["mound", 250, -40, 26, 30, 5], ["mound", 400, 40, 26, 30, 5], ["chasm", 360, 0, 70, 14, 80, 4, 0, "water"], ["span", 346, -20, 374, -20, 8, 0]], elev: { tee: 20, mid: 30, green: 24, teeLift: 4, greenLift: 4 }, green: { r: 15, slope: [0.14, 0.12] },
        haz: [B(270, -24, 9, 16), B(-6, 19, 6, 9), B(-24, 0, 12, 4)] },
      { name: "Sandstone", note: "Uphill to a green perched on a sandstone pillar 80 feet above the canyon floor.", par: 3, yds: 222, dog: 0, end: 6, fw: [180, -16, 24],
        marks: [["chasm", -2, 0, 30, 28, 70, 3, 0, "water"]], elev: { tee: 60, mid: 20, green: 110, teeLift: 6, greenLift: 6 }, green: { r: 13, slope: [0.1, -0.14] },
        haz: [B(-14, -12, 7, 5), B(-3, 17, 4, 7), B(-20, 10, 8, 4)] },
      { name: "Glass Canyon", note: "A slot canyon twenty yards wide between 100-foot walls. Or fly the left wall and cut 80 yards off.", par: 4, yds: 468, dog: -58, end: -36, fw: [180, -22, 32],
        design: { arch: "cape" }, marks: [["plateau", 240, -34, 10, 90, 100, 3, 0], ["plateau", 240, 34, 10, 90, 100, 3, 0], ["pad", -90, -42, 14, 14, 0, 0, 3]], elev: { tee: 30, mid: 18, green: 22, teeLift: 6, greenLift: 4 }, green: { r: 14, slope: [-0.14, 0.12] },
        haz: [B(230, 24, 7, 12), B(-5, -18, 5, 8), S(180, -40, 18, 14)] },
      { name: "Oasis", note: "Signature. A par 3 to a small green ringed by an oasis. Palms and blue water on every side.", par: 3, yds: 168, dog: 0, end: -4, fw: null,
        elev: { tee: 30, mid: 18, green: 12, teeLift: 6, greenLift: 1 }, green: { r: 12, slope: [0.1, 0.1] },
        haz: [ISL(28, 28, 2), T("g+26", -18, 8, 4), T("g+22", 20, 8, 4), B(-4, -13, 3.5, 5)] },
      { name: "Monolith", note: "A 150-foot monolith stands in the middle of the fairway. Left or right, or off it and into the sand.", par: 4, yds: 444, dog: 16, end: 10, fw: [180, -22, 28],
        marks: [["spire", 250, 0, 6, 150]], elev: { tee: 22, mid: 26, green: 32, teeLift: 4, greenLift: 5 }, green: { r: 13, slope: [-0.12, -0.16] },
        haz: [B(255, -18, 7, 12), B(265, 20, 6, 10), B(-4, 17, 5, 8)] },
      { name: "Hourglass", note: "The fairway pinches to an hourglass waist between two hoodoos, then a ravine guards the green. The bridge is fairway.", par: 5, yds: 600, dog: -24, end: -14, fw: [190, -20, 34],
        design: { arch: "hourglass" }, marks: [["spire", 300, -15, 3, 60], ["spire", 300, 15, 3, 60], ["chasm", -60, 0, 60, 12, 60, 3, 0, "water"], ["span", -74, 12, -46, 12, 6, 0]], elev: { tee: 26, mid: 22, green: 30, teeLift: 4, greenLift: 5 }, green: { r: 15, slope: [0.14, 0.14], tier: 1 },
        haz: [B(330, -20, 10, 20), B(330, 20, 10, 20), B(-5, -18, 5, 8), B(-4, 18, 5, 8)] },
      { name: "Lagoon", note: "A waterfall drops off the canyon wall into the lagoon beside the green.", par: 4, yds: 478, dog: 30, end: 18, fw: [185, -22, 32],
        marks: [["plateau", -40, 42, 20, 24, 60, 4, 0], ["falls", -40, 42, 10, 180]], elev: { tee: 28, mid: 18, green: 14, teeLift: 5, greenLift: 2 }, green: { r: 14, slope: [0.16, 0.08] },
        haz: [W(330, 30, 14, 90), W(-8, 26, 12, 22), B(255, -22, 7, 12), B(-4, -17, 5, 8)] },
      { name: "Solar Field", note: "A field of hoodoos, sandstone spires, in the landing zone. Pick a gap.", par: 4, yds: 456, dog: -18, end: -10, fw: [180, -22, 34],
        marks: [["spire", 220, -12, 2.6, 55], ["spire", 245, 10, 3, 65], ["spire", 265, -20, 2.4, 45], ["spire", 285, 4, 2.8, 60], ["spire", 240, -30, 2.2, 40]], elev: { tee: 48, mid: 24, green: 20, teeLift: 6, greenLift: 3 }, green: { r: 14, slope: [-0.14, 0.12] },
        haz: [B(250, 22, 8, 13), B(-16, 0, 14, 5), B(-4, -18, 6, 9), B(-4, 18, 6, 9)] },
      { name: "Halo", note: "Fire through the great arch to the green set behind it, or loft it over the top.", par: 3, yds: 236, dog: 0, end: -6, fw: [190, -16, 24],
        marks: [["arch", -42, 0, 36, 70, 3, 0]], elev: { tee: 22, mid: 18, green: 26, teeLift: 4, greenLift: 5 }, green: { r: 14, slope: [0.08, 0.16], shape: 0.8 },
        haz: [W(-30, -10, 22, 10), B(-3, 16, 4, 8), B(-14, -14, 6, 4)] },
      { name: "The Maze", note: "A switchback canyon. Follow the walls, or go over them: every wall you clear saves 60 yards.", par: 5, yds: 632, dog: 50, end: -20, dog2: -50, fw: [190, -20, 32],
         marks: [["mound", 270, -6, 10, 18, 6], ["mound", 380, 26, 10, 18, 6], ["mound", 450, -24, 10, 18, 6], ["plateau", 200, 42, 10, 60, 90, 3, 0], ["plateau", 420, -42, 10, 60, 90, 3, 0]], elev: { tee: 24, mid: 30, green: 34, teeLift: 4, greenLift: 5 }, green: { r: 15, slope: [-0.14, 0.16] },
        haz: [B(240, 26, 7, 12), B(330, -24, 7, 12), B(-5, 18, 5, 8), B(-18, -12, 8, 4), S(270, -6, 8, 6), S(380, 26, 8, 6), S(450, -24, 8, 6)] },
      { name: "Red Wall", note: "A 120-foot wall of red rock crosses the fairway. Find the 16-yard slot through it, or go over the top.", par: 4, yds: 446, dog: 14, end: 8, fw: [180, -22, 30],
        marks: [["plateau", 250, -38, 30, 10, 120, 3, 0], ["plateau", 250, 38, 30, 10, 120, 3, 0]], elev: { tee: 20, mid: 26, green: 34, teeLift: 4, greenLift: 5 }, green: { r: 13, slope: [0.12, 0.18] },
        haz: [B(250, -22, 7, 12), B(-4, -18, 5, 8), B(-15, 14, 7, 4)] },
      { name: "Floating Isle", note: "A green on a mesa top, 60 feet above a blue pool. A long carry, or lay up to the drop zone.", par: 3, yds: 204, dog: 0, end: 4, fw: null,
        elev: { tee: 40, mid: 16, green: 60, teeLift: 6, greenLift: 6 }, green: { r: 14, slope: [0.1, 0.12] },
        haz: [ISL(32, 30, 2.5), B(-3, -14, 4, 5)] },
      { name: "Sidewinder", note: "An S-bend canyon with two walls you can cut, if you dare.", par: 4, yds: 482, dog: -40, end: 10, dog2: 40, fw: [180, -22, 30],
        marks: [["plateau", 180, -42, 12, 50, 90, 3, 0], ["plateau", -150, 42, 12, 50, 90, 3, 0]], elev: { tee: 24, mid: 30, green: 22, teeLift: 4, greenLift: 4 }, green: { r: 14, slope: [-0.12, 0.12] },
        haz: [B(230, -22, 7, 12), B(340, 22, 7, 12), B(-4, 18, 5, 8)] },
      { name: "Sandstorm", note: "A 150-foot descent into the canyon past sandstone hoodoos.", par: 5, yds: 588, dog: 28, end: 18, fw: [195, -20, 34],
         marks: [["dip", -90, 0, 30, 22, 8], ["spire", 260, -16, 3, 60], ["spire", 400, 14, 3, 55]], elev: { tee: 160, mid: 60, green: 10, teeLift: 10, greenLift: 3 }, green: { r: 15, slope: [0.16, 0.1] },
        haz: [B(-90, 0, 22, 14), B(270, -22, 8, 13), B(-4, 18, 5, 8), B(-4, -18, 5, 8)] },
      { name: "Neon Dusk", note: "A river canyon runs down the right, with an arch to thread at the turn.", par: 4, yds: 470, dog: -22, end: -12, fw: [180, -22, 32],
        marks: [["chasm", 240, 42, 14, 120, 70, 3, 0, "water"], ["arch", 300, 0, 30, 50, 2.4, 0]], elev: { tee: 26, mid: 20, green: 18, teeLift: 4, greenLift: 3 }, green: { r: 14, slope: [-0.14, 0.12] },
        haz: [W(-26, -20, 16, 16), B(255, 22, 7, 12), B(-4, 18, 5, 8)] },
      { name: "Infinity", note: "Over the final ravine to a green on a mesa beneath the clubhouse. The bridge is the brave way home.", par: 4, yds: 502, dog: 24, end: 14, fw: [195, -22, 32],
        design: { arch: "split" },  marks: [["clubhouse", "g+70", 0, 70, 20, 14, "med"], ["chasm", -60, 0, 70, 16, 90, 4, 0, "water"], ["span", -76, -20, -44, -20, 6, 0]], elev: { tee: 40, mid: 30, green: 80, teeLift: 6, greenLift: 6 }, green: { r: 14, slope: [0.12, 0.16], tier: 1 },
        haz: [W(-30, 0, 30, 10), W(240, 0, 10, 40), B(-4, -18, 5, 8), B(-4, 18, 5, 8)] },
    ], 7604),
  });

  COURSES.push(obsidian, skyfall, mirage);
})();
