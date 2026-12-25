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
    desc: "A resort strung across a chain of volcanic islands. Elevated lava-rock tees, carries over turquoise surf and steaming ravines, black-sand bunkers and greens perched on rocky points. The 4th splits around a ravine, the 9th sits alone in the ocean and the 16th flies a smoking caldera.",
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
      { name: "Kīpuka", note: "Gentle opener off a lava shelf; black sand guards the left of the landing.", par: 4, yds: 420, dog: 18, end: 10, fw: [170, -20, 34],
        elev: { tee: 40, mid: 22, green: 18, teeLift: 6, greenLift: 3 }, green: { r: 14, slope: [0.12, -0.08] },
        haz: [B(250, -22, 7, 12), B(-4, 18, 5, 8), T(150, 34, 12, 6), S(120, -40, 14, 10)] },
      { name: "Black Sands", note: "The beach runs the whole right side. Bail left and you face a long approach.", par: 4, yds: 462, dog: -24, end: -12, fw: [180, -22, 32],
        marks: [["sea", 120, "g+30", 1, 32, 9]], elev: { tee: 30, mid: 16, green: 14, teeLift: 5, greenLift: 3 }, green: { r: 13, slope: [-0.15, 0.1] },
        haz: [B(262, 20, 6, 14), B(-6, 17, 6, 9), B(-3, -19, 4, 7), T(240, -36, 12, 6)] },
      { name: "Steam Vent", note: "Downhill par 3 over a fissure that hisses steam. Short is dead.", par: 3, yds: 212, dog: 0, end: 6, fw: null,
        marks: [["dip", 120, 0, 28, 14, 7]], elev: { tee: 70, mid: 30, green: 22, teeLift: 8, greenLift: 4 }, green: { r: 14, slope: [0.18, 0.05] },
        haz: [W(118, 0, 30, 9), B(-10, -16, 6, 6), B(-2, 18, 4, 8)] },
      { name: "The Split", note: "Two fairways split by a volcanic ravine. The right is safe but long; the left cuts 60 yards off and leaves a carry.", par: 5, yds: 612, dog: -46, end: -30, fw: [190, -20, 34],
        design: { arch: "split5" }, marks: [["dip", 300, -18, 12, 70, 9], ["bridge", 300, -18, 22, 3, 0]], elev: { tee: 50, mid: 26, green: 30, teeLift: 6, greenLift: 6 }, green: { r: 15, slope: [0.15, -0.18], tier: 1 },
        haz: [W(300, -18, 8, 62), B(250, 26, 7, 13), B(-22, 14, 9, 4), B(-3, -18, 5, 8), T(380, 34, 14, 8)] },
      { name: "Lava Tube", note: "Narrow drive between lava flows; a plinth green that sheds everything.", par: 4, yds: 448, dog: 22, end: 14, fw: [175, -22, 28],
        elev: { tee: 24, mid: 30, green: 38, teeLift: 4, greenLift: 6 }, green: { r: 13, slope: [-0.12, -0.16] },
        haz: [B(240, -18, 6, 12), B(270, 20, 6, 10), B(-4, 17, 5, 8), S(200, -34, 14, 12), S(260, 36, 14, 12)] },
      { name: "Driftwood", note: "Drivable risk-reward par 4 along the surf. Lay up short of the black sand or go for it.", par: 4, yds: 352, dog: 12, end: 18, fw: [140, -50, 32],
        marks: [["sea", 60, "g+40", 1, 30, 8]], elev: { tee: 26, mid: 12, green: 10, teeLift: 5, greenLift: 2 }, green: { r: 13, slope: [0.2, 0.08] },
        haz: [B(-30, -6, 12, 6), B(-6, -18, 5, 9), B(-2, 16, 4, 6), T(150, -38, 12, 6)] },
      { name: "Hōkū", note: "Long par 4 that climbs to a green cut into the cliff.", par: 4, yds: 472, dog: -14, end: -18, fw: [185, -24, 32],
        elev: { tee: 12, mid: 26, green: 46, teeLift: 3, greenLift: 6 }, green: { r: 14, slope: [-0.14, 0.18], tier: -1 },
        haz: [B(255, -22, 7, 12), B(-16, 0, 11, 4), B(-3, 18, 5, 8), T(200, 36, 14, 8)] },
      { name: "Waterfall Bay", note: "A par 5 that runs past a waterfall. Reach it in two only with a carry over the lagoon.", par: 5, yds: 578, dog: 40, end: 24, fw: [190, -18, 34],
        elev: { tee: 36, mid: 18, green: 10, teeLift: 6, greenLift: 2 }, green: { r: 15, slope: [0.14, 0.16] },
        haz: [W(-48, 6, 30, 16), B(270, -24, 7, 13), B(-6, 20, 5, 8), B(-3, -18, 4, 7), T(300, 36, 14, 8)] },
      { name: "Ocean Crown", note: "Signature. An elevated par 3 to a green alone in the ocean. Only the bridge path leads out.", par: 3, yds: 205, dog: 0, end: -4, fw: null,
        marks: [["sea", 20, "g+60", 1, 26, 10], ["sea", 40, "g+60", -1, 26, 10]], elev: { tee: 80, mid: 20, green: 10, teeLift: 10, greenLift: 1 }, green: { r: 14, slope: [0.1, 0.12] },
        haz: [ISL(32, 32, 2.5), B(-4, -15, 4, 5)] },
      { name: "Fire Garden", note: "Gentle dogleg through flowering lava gardens, with a green set below a rock wall.", par: 4, yds: 452, dog: 34, end: 20, fw: [180, -22, 32],
        elev: { tee: 20, mid: 16, green: 20, teeLift: 4, greenLift: 4 }, green: { r: 14, slope: [-0.16, 0.08] },
        haz: [B(245, 22, 7, 12), B(-5, -18, 5, 8), B(-14, 14, 7, 4), S(150, -36, 16, 14), T(260, 38, 14, 7)] },
      { name: "Ravine", note: "Short par 3 played over a ravine to a wide, shallow green.", par: 3, yds: 188, dog: 0, end: 8, fw: null,
        marks: [["dip", 100, 0, 26, 22, 10], ["bridge", 100, -16, 26, 3, 0]], elev: { tee: 40, mid: 14, green: 30, teeLift: 6, greenLift: 4 }, green: { r: 13, slope: [0.16, -0.1], shape: 1.25 },
        haz: [W(100, 0, 26, 12), B(-3, -18, 4, 7), B(-14, 12, 6, 4)] },
      { name: "Trade Winds", note: "The longest hole, played into the trade wind. Bunkers cross the fairway in the lay-up zone.", par: 5, yds: 596, dog: -30, end: -14, fw: [195, -20, 34],
        elev: { tee: 18, mid: 28, green: 22, teeLift: 4, greenLift: 4 }, green: { r: 15, slope: [0.16, 0.1] },
        haz: [B(260, 22, 7, 13), B(380, 0, 18, 4), B(-5, -19, 5, 9), B(-4, 18, 5, 8), T(320, -38, 14, 8)] },
      { name: "Obsidian", note: "Glossy black rock frames the drive; the green tilts hard toward the sea.", par: 4, yds: 438, dog: 20, end: 16, fw: [175, -22, 30],
        marks: [["sea", 200, "g+30", 1, 34, 9]], elev: { tee: 28, mid: 22, green: 18, teeLift: 5, greenLift: 3 }, green: { r: 13, slope: [0.22, 0.06] },
        haz: [B(250, -22, 7, 12), B(-4, -18, 5, 8), S(180, -36, 14, 12)] },
      { name: "Tide Pool", note: "A cape hole. The more surf you carry off the tee, the shorter the approach.", par: 4, yds: 418, dog: -48, end: -32, fw: [170, -20, 32],
        design: { arch: "cape" }, marks: [["sea", 40, 230, -1, 26, 7]], elev: { tee: 22, mid: 10, green: 14, teeLift: 4, greenLift: 3 }, green: { r: 13, slope: [-0.18, 0.1] },
        haz: [B(225, 22, 6, 11), B(-3, -17, 4, 7), B(-15, 14, 7, 4)] },
      { name: "Moon Crater", note: "Par 3 into a punchbowl green inside an old crater rim.", par: 3, yds: 230, dog: 0, end: -6, fw: [180, -16, 24],
        design: { arch: "punchbowl" }, marks: [["mound", -6, -24, 10, 18, 3], ["mound", -6, 24, 10, 18, 3]], elev: { tee: 34, mid: 20, green: 14, teeLift: 6, greenLift: 1 }, green: { r: 15, slope: [0.08, 0.08] },
        haz: [B(-16, -10, 6, 5), B(-16, 12, 6, 5)] },
      { name: "The Caldera", note: "Signature. The tee shot flies a smoking crater lake. Too short and you're in it; the safe line skirts the rim to the right.", par: 4, yds: 466, dog: 30, end: 12, fw: [215, -22, 32],
        marks: [["dip", 120, -10, 40, 40, 12]], elev: { tee: 60, mid: 26, green: 34, teeLift: 8, greenLift: 5 }, green: { r: 14, slope: [-0.14, 0.14], tier: 1 },
        haz: [W(120, -10, 36, 34), B(260, -20, 6, 11), B(-4, 18, 5, 8), B(-3, -18, 4, 7), S(90, 48, 14, 10)] },
      { name: "Kaimana", note: "A long, gently rising par 4 to a ridge-top green. Little fuss, plenty of length.", par: 4, yds: 444, dog: -16, end: -10, fw: [180, -22, 32],
        elev: { tee: 22, mid: 26, green: 36, teeLift: 4, greenLift: 5 }, green: { r: 14, slope: [0.12, 0.16] },
        haz: [B(250, 22, 7, 12), B(-5, -18, 5, 8), T(200, -36, 14, 8), T(330, 38, 14, 8)] },
      { name: "Last Light", note: "Signature. A finishing par 5 along the coastline, ending at an elevated green over the ocean at sunset.", par: 5, yds: 612, dog: -40, end: -22, fw: [195, -24, 34],
        marks: [["sea", 30, "g+50", -1, 34, 10], ["clubhouse", "g+70", 30, 54, 18, 10, "med"]], elev: { tee: 26, mid: 18, green: 44, teeLift: 5, greenLift: 8 }, green: { r: 15, slope: [-0.12, 0.2], tier: -1 },
        haz: [B(270, 22, 7, 13), B(400, -18, 6, 10), B(-6, 19, 5, 8), B(-22, -10, 8, 4), T(320, 40, 14, 9)] },
    ], 7512),
  });

  // --------------------------------------------------------------------------------------------
  // 2. SKYFALL PEAKS — extreme alpine mountain golf (7,600 ft: the ball flies a little further)
  // --------------------------------------------------------------------------------------------
  const skyfall = make({
    id: "skyfall", name: "Skyfall Peaks", location: "Aurelian Alps, 7,600 ft", style: "Fantasy · 18 holes",
    tag: "Extreme alpine golf", seed: 902, firmness: 0.95, undulation: 11, frame: 10, roughW: 8, deepW: 26, wind: [4, 14],
    desc: "Built into a huge mountain range: holes drop off cliffs into valleys and climb back to plateau greens. Glacial rivers, waterfalls, wooden bridges, alpine forest, and cloud drifting through the valleys. The thin air adds carry, so judging the elevation matters on every shot.",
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
      { name: "Base Camp", note: "A friendly start across a meadow. The mountains rise straight ahead.", par: 4, yds: 432, dog: -16, end: -8, fw: [175, -22, 34],
        elev: { tee: 20, mid: 16, green: 24, teeLift: 4, greenLift: 4 }, green: { r: 14, slope: [0.1, 0.12] },
        haz: [B(245, -22, 7, 12), B(-4, 18, 5, 8), T(150, 36, 14, 8), T(300, -36, 14, 8)] },
      { name: "Pine Corridor", note: "A narrow chute through tall pines. Accuracy beats length.", par: 4, yds: 408, dog: 26, end: 16, fw: [170, -22, 26],
        elev: { tee: 24, mid: 34, green: 30, teeLift: 4, greenLift: 4 }, green: { r: 13, slope: [-0.14, 0.1] },
        haz: [T(160, -26, 14, 12), T(250, 26, 14, 12), B(-4, -17, 5, 7), B(-14, 14, 6, 4)] },
      { name: "Cliffhanger", note: "Signature. A downhill par 4 with the tee shot over a deep valley. The ball hangs for ages.", par: 4, yds: 486, dog: 10, end: 6, fw: [215, -22, 32],
        marks: [["dip", 120, 0, 50, 40, 14]], elev: { tee: 120, mid: 30, green: 22, teeLift: 10, greenLift: 4 }, green: { r: 14, slope: [0.14, -0.14] },
        haz: [W(120, 0, 30, 16), B(270, 22, 7, 12), B(-4, -18, 5, 8), T(330, -36, 14, 8)] },
      { name: "Edelweiss", note: "Par 3 to a shelf green on the mountainside. Long is a lost ball in the meadow.", par: 3, yds: 198, dog: 0, end: -6, fw: null,
        elev: { tee: 34, mid: 30, green: 40, teeLift: 6, greenLift: 6 }, green: { r: 13, slope: [-0.18, 0.12], shape: 1.2 },
        haz: [B(-12, -14, 6, 5), B(-3, 17, 4, 7), S(-10, 30, 10, 10)] },
      { name: "Switchback", note: "A double-dogleg par 5 climbing up the valley floor beside the river.", par: 5, yds: 588, dog: 40, end: -10, dog2: -40, fw: [190, -20, 32],
        elev: { tee: 10, mid: 24, green: 44, teeLift: 3, greenLift: 5 }, green: { r: 15, slope: [0.12, 0.18] },
        haz: [W(300, -40, 10, 120), B(250, 24, 7, 12), B(-5, 18, 5, 8), T(380, 36, 14, 9)] },
      { name: "Lodge View", note: "Long par 4 back toward the chalets, with the green tucked beside a pond.", par: 4, yds: 458, dog: -28, end: -16, fw: [180, -22, 32],
        marks: [["clubhouse", "g+60", -36, 48, 16, 10, "lodge"]], elev: { tee: 40, mid: 28, green: 24, teeLift: 6, greenLift: 3 }, green: { r: 14, slope: [0.16, 0.1] },
        haz: [W(-14, -24, 14, 18), B(255, 22, 7, 12), B(-3, 18, 5, 8)] },
      { name: "The Waterfall", note: "Signature. A par 3 with a waterfall behind the green and a glacial river across the approach.", par: 3, yds: 186, dog: 0, end: 4, fw: null,
        marks: [["bridge", 110, 14, 22, 3, 0]], elev: { tee: 28, mid: 14, green: 22, teeLift: 6, greenLift: 4 }, green: { r: 13, slope: [0.08, 0.18], tier: 1 },
        haz: [W(110, 0, 38, 7), B(-3, -17, 4, 7), B(-14, 14, 6, 4), T(-5, 38, 12, 6)] },
      { name: "Glacier", note: "Downhill drive into a wide valley, then a pitch up to a crowned green.", par: 4, yds: 438, dog: 18, end: 10, fw: [180, -22, 34],
        elev: { tee: 70, mid: 24, green: 34, teeLift: 8, greenLift: 6 }, green: { r: 13, slope: [-0.12, -0.12] },
        haz: [B(250, -22, 7, 12), B(-5, 18, 5, 8), B(-16, -8, 7, 4), T(200, 38, 14, 8)] },
      { name: "Avalanche", note: "A downhill par 5 that's reachable for the brave. The green sits below a scree slope.", par: 5, yds: 596, dog: -34, end: -20, fw: [195, -20, 34],
        elev: { tee: 90, mid: 40, green: 20, teeLift: 8, greenLift: 3 }, green: { r: 15, slope: [0.16, -0.1] },
        haz: [B(270, 22, 7, 13), B(-24, -12, 9, 4), B(-4, 18, 5, 8), W(-60, 22, 12, 18), T(360, -38, 14, 8)] },
      { name: "Timberline", note: "Uphill dogleg where the forest thins out. The plateau green is tilted back to front.", par: 4, yds: 462, dog: 30, end: 18, fw: [180, -22, 30],
        elev: { tee: 22, mid: 36, green: 54, teeLift: 4, greenLift: 7 }, green: { r: 14, slope: [0.1, 0.2] },
        haz: [B(245, -22, 7, 12), B(-4, -18, 5, 8), T(170, 36, 14, 10), T(260, -34, 14, 9)] },
      { name: "Crevasse", note: "A long par 3 across a crack in the mountain. A bridge carries the path.", par: 3, yds: 228, dog: 0, end: 6, fw: [190, -16, 24],
        marks: [["dip", 110, 0, 32, 14, 9], ["bridge", 110, -18, 18, 3, 0]], elev: { tee: 36, mid: 20, green: 32, teeLift: 6, greenLift: 4 }, green: { r: 14, slope: [-0.12, 0.1] },
        haz: [W(110, 0, 32, 7), B(-4, 17, 5, 8), B(-13, -12, 6, 4)] },
      { name: "Echo Valley", note: "Plays straight down the valley with the river on the right and cloud below the tee.", par: 4, yds: 424, dog: -12, end: -6, fw: [175, -22, 32],
        elev: { tee: 64, mid: 30, green: 28, teeLift: 8, greenLift: 4 }, green: { r: 13, slope: [0.16, 0.08] },
        haz: [W(240, 40, 12, 110), B(255, -22, 7, 12), B(-4, 17, 5, 8)] },
      { name: "Thin Air", note: "Signature. An extremely difficult uphill par 5 with a narrow landing area and a plateau green up in the clouds.", par: 5, yds: 640, dog: 24, end: 14, fw: [190, -22, 24],
        elev: { tee: 10, mid: 48, green: 92, teeLift: 3, greenLift: 9 }, green: { r: 14, slope: [-0.14, 0.18], tier: 1 },
        haz: [B(245, -18, 6, 12), B(262, 18, 6, 11), B(420, -16, 7, 10), B(-4, -17, 5, 8), B(-16, 12, 7, 4), T(330, 34, 14, 10)] },
      { name: "Marmot", note: "Mid-length par 4. Bunkers pinch the landing area at 260.", par: 4, yds: 440, dog: -22, end: -14, fw: [180, -22, 30],
        elev: { tee: 40, mid: 34, green: 32, teeLift: 6, greenLift: 4 }, green: { r: 13, slope: [0.14, -0.12] },
        haz: [B(255, -18, 6, 10), B(268, 18, 6, 10), B(-4, 17, 5, 8), T(150, -36, 14, 8)] },
      { name: "Gondola", note: "A short, steeply downhill par 3 under the gondola wires. Club down by two.", par: 3, yds: 172, dog: 0, end: -4, fw: null,
        elev: { tee: 96, mid: 40, green: 14, teeLift: 10, greenLift: 3 }, green: { r: 12, slope: [0.12, 0.14], shape: 0.95 },
        haz: [W(-18, 4, 26, 8), B(-3, -16, 4, 6), B(-4, 16, 4, 6)] },
      { name: "Riverbend", note: "The river bends round the left of the green. Bail-out room is short and right.", par: 4, yds: 452, dog: -36, end: -22, fw: [180, -22, 32],
        elev: { tee: 28, mid: 20, green: 18, teeLift: 4, greenLift: 2 }, green: { r: 14, slope: [-0.16, 0.1] },
        haz: [W(-20, -30, 14, 40), B(250, 22, 7, 12), B(-16, 14, 7, 4)] },
      { name: "Ridgeline", note: "The tee shot is blind over a ridge; the fairway falls away to an open green.", par: 4, yds: 418, dog: 16, end: 10, fw: [190, -22, 34],
        marks: [["mound", 150, 0, 30, 14, 4]], elev: { tee: 24, mid: 34, green: 20, teeLift: 4, greenLift: 3 }, green: { r: 13, slope: [0.1, 0.16] },
        haz: [B(240, 22, 7, 12), B(-4, -17, 5, 8), T(300, -36, 14, 8)] },
      { name: "Summit", note: "Signature. A finishing hole from the highest tee on the mountain toward a green overlooking the valley.", par: 4, yds: 500, dog: -20, end: -14, fw: [220, -22, 34],
        marks: [["clubhouse", "g+70", 20, 60, 18, 12, "lodge"]], elev: { tee: 140, mid: 50, green: 40, teeLift: 12, greenLift: 6 }, green: { r: 15, slope: [0.14, 0.12], tier: -1 },
        haz: [B(285, 22, 7, 13), B(-4, -19, 5, 8), B(-18, 12, 8, 4), T(340, -38, 14, 9)] },
    ], 7310),
  });

  // --------------------------------------------------------------------------------------------
  // 3. MIRAGE 9X — futuristic desert fantasy golf
  // --------------------------------------------------------------------------------------------
  const mirage = make({
    id: "mirage", name: "Mirage 9X", location: "Al-Sahra Free Zone, Arabian Desert", style: "Fantasy · 18 holes",
    tag: "Futuristic desert golf", seed: 903, firmness: 1.1, undulation: 10, frame: 8, roughW: 6, deepW: 34, wind: [6, 16],
    desc: "A futuristic golf destination in the middle of a vast desert. Red sandstone towers, golden dunes, glass architecture and illuminated rings, with deep-blue water and green oases set against the sand. Split fairways, routes around rock formations and island greens.",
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
      { name: "Arrival", note: "A wide opener, framed by glass towers. Find the right half of the fairway.", par: 4, yds: 452, dog: 20, end: 12, fw: [175, -22, 36],
        elev: { tee: 18, mid: 14, green: 20, teeLift: 4, greenLift: 4 }, green: { r: 14, slope: [0.12, -0.1] },
        haz: [B(250, -22, 8, 14), B(-4, 18, 5, 8), T(180, 36, 12, 5)] },
      { name: "The Mirage", note: "Signature. A short par 4 with a huge canyon between tee and green. Fly it for eagle or play round it on the long route.", par: 4, yds: 338, dog: -30, end: -20, fw: [110, -40, 30],
        design: { arch: "split" }, marks: [["dip", 210, 6, 26, 60, 12]], elev: { tee: 34, mid: 12, green: 30, teeLift: 6, greenLift: 6 }, green: { r: 13, slope: [-0.16, 0.1] },
        haz: [W(210, 6, 18, 50), B(-4, 16, 5, 7), B(-14, -12, 6, 4)] },
      { name: "Dune Sea", note: "A par 5 over rolling dunes. Every lie is a sidehill one.", par: 5, yds: 612, dog: 36, end: 20, fw: [190, -20, 34],
        marks: [["mound", 250, -40, 26, 30, 5], ["mound", 400, 40, 26, 30, 5]], elev: { tee: 20, mid: 30, green: 24, teeLift: 4, greenLift: 4 }, green: { r: 15, slope: [0.14, 0.12] },
        haz: [B(270, -24, 9, 16), B(-6, 19, 6, 9), B(-24, 0, 12, 4)] },
      { name: "Sandstone", note: "A long par 3 under a red rock arch to a green that falls away on three sides.", par: 3, yds: 222, dog: 0, end: 6, fw: [180, -16, 24],
        elev: { tee: 26, mid: 22, green: 28, teeLift: 4, greenLift: 6 }, green: { r: 13, slope: [0.1, -0.14] },
        haz: [B(-14, -12, 7, 5), B(-3, 17, 4, 7), B(-20, 10, 8, 4)] },
      { name: "Glass Canyon", note: "A dogleg round a sandstone tower. The shortcut flies the rock.", par: 4, yds: 468, dog: -58, end: -36, fw: [180, -22, 32],
        design: { arch: "cape" }, elev: { tee: 30, mid: 18, green: 22, teeLift: 6, greenLift: 4 }, green: { r: 14, slope: [-0.14, 0.12] },
        haz: [B(230, 24, 7, 12), B(-5, -18, 5, 8), S(180, -40, 18, 14)] },
      { name: "Oasis", note: "Signature. A par 3 to a small green ringed by an oasis. Palms and blue water on every side.", par: 3, yds: 168, dog: 0, end: -4, fw: null,
        elev: { tee: 30, mid: 18, green: 12, teeLift: 6, greenLift: 1 }, green: { r: 12, slope: [0.1, 0.1] },
        haz: [ISL(28, 28, 2), T("g+26", -18, 8, 4), T("g+22", 20, 8, 4), B(-4, -13, 3.5, 5)] },
      { name: "Monolith", note: "A tall glowing monolith marks the line. Bunkers lurk where the fairway narrows.", par: 4, yds: 444, dog: 16, end: 10, fw: [180, -22, 28],
        elev: { tee: 22, mid: 26, green: 32, teeLift: 4, greenLift: 5 }, green: { r: 13, slope: [-0.12, -0.16] },
        haz: [B(255, -18, 7, 12), B(265, 20, 6, 10), B(-4, 17, 5, 8)] },
      { name: "Hourglass", note: "A long par 5 squeezed in the middle by waste areas.", par: 5, yds: 600, dog: -24, end: -14, fw: [190, -20, 34],
        design: { arch: "hourglass" }, elev: { tee: 26, mid: 22, green: 30, teeLift: 4, greenLift: 5 }, green: { r: 15, slope: [0.14, 0.14], tier: 1 },
        haz: [B(330, -20, 10, 20), B(330, 20, 10, 20), B(-5, -18, 5, 8), B(-4, 18, 5, 8)] },
      { name: "Lagoon", note: "Water runs down the right to the green. The safe line left leaves a downhill chip.", par: 4, yds: 478, dog: 30, end: 18, fw: [185, -22, 32],
        elev: { tee: 28, mid: 18, green: 14, teeLift: 5, greenLift: 2 }, green: { r: 14, slope: [0.16, 0.08] },
        haz: [W(330, 30, 14, 90), W(-8, 26, 12, 22), B(255, -22, 7, 12), B(-4, -17, 5, 8)] },
      { name: "Solar Field", note: "Downhill drive toward the solar mirrors; the green is surrounded by waste.", par: 4, yds: 456, dog: -18, end: -10, fw: [180, -22, 34],
        elev: { tee: 48, mid: 24, green: 20, teeLift: 6, greenLift: 3 }, green: { r: 14, slope: [-0.14, 0.12] },
        haz: [B(250, 22, 8, 13), B(-16, 0, 14, 5), B(-4, -18, 6, 9), B(-4, 18, 6, 9)] },
      { name: "Halo", note: "A par 3 under a floating illuminated ring. The green is long and thin.", par: 3, yds: 236, dog: 0, end: -6, fw: [190, -16, 24],
        elev: { tee: 22, mid: 18, green: 26, teeLift: 4, greenLift: 5 }, green: { r: 14, slope: [0.08, 0.16], shape: 0.8 },
        haz: [W(-30, -10, 22, 10), B(-3, 16, 4, 8), B(-14, -14, 6, 4)] },
      { name: "The Maze", note: "Signature. A par 5 through rock formations that open several routes to the green. Pick a lane.", par: 5, yds: 632, dog: 50, end: -20, dog2: -50, fw: [190, -20, 32],
        marks: [["mound", 270, -6, 10, 18, 6], ["mound", 380, 26, 10, 18, 6], ["mound", 450, -24, 10, 18, 6]], elev: { tee: 24, mid: 30, green: 34, teeLift: 4, greenLift: 5 }, green: { r: 15, slope: [-0.14, 0.16] },
        haz: [B(240, 26, 7, 12), B(330, -24, 7, 12), B(-5, 18, 5, 8), B(-18, -12, 8, 4), S(270, -6, 8, 6), S(380, 26, 8, 6), S(450, -24, 8, 6)] },
      { name: "Red Wall", note: "A long par 4 into the face of a red sandstone cliff. Short right is the only miss.", par: 4, yds: 446, dog: 14, end: 8, fw: [180, -22, 30],
        elev: { tee: 20, mid: 26, green: 34, teeLift: 4, greenLift: 5 }, green: { r: 13, slope: [0.12, 0.18] },
        haz: [B(250, -22, 7, 12), B(-4, -18, 5, 8), B(-15, 14, 7, 4)] },
      { name: "Floating Isle", note: "A raised island green in a deep-blue pool. A long carry or a lay-up to the drop zone.", par: 3, yds: 204, dog: 0, end: 4, fw: null,
        elev: { tee: 30, mid: 16, green: 20, teeLift: 6, greenLift: 6 }, green: { r: 14, slope: [0.1, 0.12] },
        haz: [ISL(32, 30, 2.5), B(-3, -14, 4, 5)] },
      { name: "Sidewinder", note: "S-bend par 4 round two dunes. Cut the first corner and the second opens up.", par: 4, yds: 482, dog: -40, end: 10, dog2: 40, fw: [180, -22, 30],
        elev: { tee: 24, mid: 30, green: 22, teeLift: 4, greenLift: 4 }, green: { r: 14, slope: [-0.12, 0.12] },
        haz: [B(230, -22, 7, 12), B(340, 22, 7, 12), B(-4, 18, 5, 8)] },
      { name: "Sandstorm", note: "A reachable par 5 for the brave. A carry over a waste canyon sets up eagle.", par: 5, yds: 588, dog: 28, end: 18, fw: [195, -20, 34],
        marks: [["dip", -90, 0, 30, 22, 8]], elev: { tee: 22, mid: 18, green: 26, teeLift: 4, greenLift: 6 }, green: { r: 15, slope: [0.16, 0.1] },
        haz: [B(-90, 0, 22, 14), B(270, -22, 8, 13), B(-4, 18, 5, 8), B(-4, -18, 5, 8)] },
      { name: "Neon Dusk", note: "A long par 4 toward illuminated towers. Water short left.", par: 4, yds: 470, dog: -22, end: -12, fw: [180, -22, 32],
        elev: { tee: 26, mid: 20, green: 18, teeLift: 4, greenLift: 3 }, green: { r: 14, slope: [-0.14, 0.12] },
        haz: [W(-26, -20, 16, 16), B(255, 22, 7, 12), B(-4, 18, 5, 8)] },
      { name: "Infinity", note: "Signature. A brutal finishing par 4 with a split fairway, an infinity pool and an elevated green in front of the glass clubhouse.", par: 4, yds: 502, dog: 24, end: 14, fw: [195, -22, 32],
        design: { arch: "split" }, marks: [["clubhouse", "g+70", 0, 70, 20, 14, "med"]], elev: { tee: 30, mid: 22, green: 38, teeLift: 6, greenLift: 7 }, green: { r: 14, slope: [0.12, 0.16], tier: 1 },
        haz: [W(-30, 0, 30, 10), W(240, 0, 10, 40), B(-4, -18, 5, 8), B(-4, 18, 5, 8)] },
    ], 7604),
  });

  COURSES.push(obsidian, skyfall, mirage);
})();
