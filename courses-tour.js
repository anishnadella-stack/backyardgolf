// ============================================================================
// TOUR COURSES — added for Career mode (also playable in Quick Play / online).
// These are APPROXIMATIONS: hole-by-hole par and tips yardage follow the real
// layouts as closely as public scorecards allow, dogleg direction, elevation and
// signature hazards are hand-tuned; exact shapes are our own.
//
// Hole shorthand: [par, yards, bend, "flags"]
//   bend  : + right / - left. Small values = gentle bend, |bend| > 60 = sharp dogleg
//   flags : space-separated tokens
//     FL FR       fairway bunker left / right at the landing zone
//     GL GR GF GB greenside bunker left / right / front / back
//     WL WR       water down the left / right of the hole
//     WGL WGR WF  water left / right / in front of the green
//     OL OR       ocean / lake along the whole left / right side
//     TL TR       a stand of trees at the corner, left / right
//     TC          a tree in the middle of the fairway at the landing area
//     XB          cross bunker short of the green
//     E+40 E-60   elevation change tee -> green in FEET (uphill / downhill)
//     TIER        two-tier green
//     SH          gorse / scrub patches
//     ISL         island green (water all round, outline-following bank)
// ============================================================================
(function () {
  const THEMES = {
    parkland: {
      oob: "#233a1f", deep: "#3a6230", rough: "#418331", fairway: "#5aab3c", fairway2: "#73bd53",
      fringe: "#7cc35a", green: "#8fd36c", bunker: "#f4efe3", bunkerEdge: "#d6cbb0",
      water: "#245a80", waterEdge: "#5a96bd", tee: "#74bd53", tree: "#1d4526", treeHi: "#2f6236",
      trees: ["oak", "maple", "pine", "oak", "birch"], treeEvery: 8, deepLabel: "Heavy Rough",
      shrub: "#2f5a2c", shrubEvery: 10,
    },
    coastal: {
      oob: "#55613c", deep: "#7f8a4c", rough: "#5f9a3d", fairway: "#69b04a", fairway2: "#7fc15c",
      fringe: "#86c562", green: "#9ad673", bunker: "#efe6cf", bunkerEdge: "#cbbd95",
      water: "#1d5f8c", waterEdge: "#5aa0c8", tee: "#7fc15c", tree: "#3b5a30", treeHi: "#4d7040",
      trees: ["round", "pine"], treeEvery: 22, deepLabel: "Native Area",
      fescue: { color: "#c4b072", color2: "#9c9558", density: 0.8 }, shrub: "#57702f", shrubEvery: 8,
    },
    links: {
      oob: "#6c7350", deep: "#a8a46a", rough: "#87a05a", fairway: "#9cc066", fairway2: "#a6c870",
      fringe: "#a9cc72", green: "#b4d87a", bunker: "#ecdcb0", bunkerEdge: "#b59d63",
      water: "#3c6f99", waterEdge: "#6d97bb", tee: "#a6c870", tree: "#4b5d34", treeHi: "#5f7442",
      trees: "none", treeEvery: 0, deepLabel: "Fescue",
      fescue: { color: "#c9b978", color2: "#a19f5e", density: 1.5 }, shrub: "#55682b", flower: ["#e9c93a", "#f0d44c"], shrubEvery: 5,
    },
    sandhills: {
      oob: "#5b5a3a", deep: "#c9b88c", rough: "#7a9a4a", fairway: "#69a844", fairway2: "#7db857",
      fringe: "#83bd5c", green: "#95cf6b", bunker: "#efe4cb", bunkerEdge: "#cdb98f",
      water: "#2e5f80", waterEdge: "#6a98b4", tee: "#7db857", tree: "#2a4a26", treeHi: "#3b6232",
      trees: ["pine", "pine", "pine", "oak"], treeEvery: 7, deepLabel: "Sandy Waste",
      fescue: { color: "#b9a46a", color2: "#8f8a52", density: 0.6 }, shrub: "#6b7a3a", shrubEvery: 7,
    },
    tropical: {
      oob: "#2f5a2a", deep: "#4f8a38", rough: "#4d9a36", fairway: "#62b544", fairway2: "#76c458",
      fringe: "#7fca5e", green: "#90d66e", bunker: "#f7f0de", bunkerEdge: "#d8cba8",
      water: "#1b6fa0", waterEdge: "#58b1d6", tee: "#76c458", tree: "#2b5a2a", treeHi: "#3c7238",
      trees: ["palm", "palm", "round"], treeEvery: 14, deepLabel: "Rough",
      shrub: "#3a6a2e", flower: ["#ff6fa8", "#ffd84d"], shrubEvery: 9,
    },
    desert: {
      oob: "#9b8a62", deep: "#c2ad7c", rough: "#6c9a42", fairway: "#66b246", fairway2: "#7cc25a",
      fringe: "#82c660", green: "#93d46e", bunker: "#f2e6c8", bunkerEdge: "#cfbb90",
      water: "#2d7da8", waterEdge: "#6db6d8", tee: "#7cc25a", tree: "#4b6a35", treeHi: "#5e8044",
      trees: ["palm", "palm", "cactus"], treeEvery: 16, deepLabel: "Desert",
      shrub: "#7a8a48", shrubEvery: 7,
    },
    southern: {
      oob: "#24391f", deep: "#4a6b30", rough: "#3f7f2e", fairway: "#5aa83a", fairway2: "#6eb84e",
      fringe: "#79c057", green: "#8ad066", bunker: "#f5f1e6", bunkerEdge: "#d9cfb6",
      water: "#235a70", waterEdge: "#5a96a8", tee: "#78bd57", tree: "#1f4426", treeHi: "#305d36",
      trees: ["oak", "pine", "oak", "magnolia"], treeEvery: 7, deepLabel: "Heavy Rough",
      shrub: "#2c582c", flower: ["#e8579a", "#ffffff"], shrubEvery: 9,
    },
  };

  /** Expand one shorthand hole into the engine's hole table. */
  function hole([par, yds, bend, flags = ""], i) {
    const f = new Set(flags.split(/\s+/).filter(Boolean));
    const elev = [...f].find((t) => /^E[+-]\d+/.test(t));
    const dz = elev ? parseInt(elev.slice(1), 10) : 0;
    const len = yds * 0.94;
    const sharp = Math.abs(bend) > 60;
    // sharp doglegs: run straight to the corner, then turn hard (green swings well off the tee line)
    const dog = sharp ? Math.sign(bend) * 18 : bend;
    const end = sharp ? bend * 1.35 : Math.round(bend * 0.7);
    const gr = par === 3 ? (yds > 210 ? 15 : 13.5) : par === 5 ? 15.5 : 14.5;
    const land = Math.min(300, Math.round(len * (par === 5 ? 0.5 : 0.66)));
    const haz = [];
    const side = (c) => (c === "L" ? -1 : 1);
    for (const c of ["L", "R"]) {
      if (f.has("F" + c)) haz.push(["bunker", land, side(c) * 24, 7, 13]);
      if (f.has("G" + c)) haz.push(["bunker", -4, side(c) * 19, 5, 8]);
      if (f.has("W" + c)) haz.push(["water", Math.round(len * 0.5), side(c) * 42, 14, Math.round(len * 0.22)]);
      if (f.has("WG" + c)) haz.push(["water", -10, side(c) * 30, 12, 22]);
      if (f.has("O" + c)) haz.push(["water", Math.round(len * 0.55), side(c) * 70, 30, Math.round(len * 0.42)]);
      if (f.has("T" + c)) haz.push(["trees", sharp ? land - 20 : land, side(c) * (sharp ? 30 : 36), 14, 9]);
    }
    if (f.has("GF")) haz.push(["bunker", -17, 0, 9, 3.5]);
    if (f.has("GB")) haz.push(["bunker", "g+16", 0, 8, 3.5]);   // behind the green
    if (f.has("TC")) haz.push(["trees", land, 0, 5, 5]);   // a tree in the middle of the landing area (Deere Run 4)
    if (f.has("ISL")) haz.push(["island", 1.5, 0, 30, 27]);   // true island green (Alcatraz, Southwind 11)
    else if (f.has("WF")) haz.push(["water", -26, 0, 26, 9]);
    if (f.has("XB")) haz.push(["bunker", -70, 0, 16, 4]);
    if (f.has("SH")) haz.push(["shrubs", Math.round(len * 0.4), (i % 2 ? 1 : -1) * 40, 16, 12]);
    if (!haz.some((h) => h[0] === "bunker" && h[1] < 0)) haz.push(["bunker", -3, (i % 2 ? -1 : 1) * 19, 5, 8]);
    const teeZ = dz < 0 ? -dz + 6 : 6, greenZ = dz > 0 ? dz + 6 : 6;
    return {
      par, len, dog, end, autoDogleg: false, yds,
      fw: par === 3 ? null : [Math.min(180, Math.round(len * 0.42)), -22, 36],
      elev: { tee: teeZ, mid: (teeZ + greenZ) / 2 + (i % 3) * 2, green: greenZ, greenLift: 3 + (i % 3) },
      green: { r: gr, slope: [((i * 37) % 7 - 3) * 0.06, ((i * 53) % 7 - 3) * 0.06], tier: f.has("TIER") ? (i % 2 ? 1 : -1) : 0 },
      haz,
    };
  }

  function course(o) {
    const th = { ...THEMES[o.theme], ...(o.themeOver || {}), key: o.theme };
    return {
      id: o.id, name: o.name, style: "Tour approximation · 18 holes", approx: true, tour: true,
      tipsYds: o.holes.reduce((a, h) => a + h[1], 0), autoDogleg: false, firmness: o.firm ?? 1, cornerHazard: null,
      undulation: o.und ?? 7, frame: o.frame ?? 8, seed: o.seed, roughW: o.roughW ?? 10, deepW: o.deepW ?? 38,
      wind: o.wind || [2, 10], theme: th, region: o.region || "US",
      desc: o.desc,
      holes: o.holes.map(hole),
    };
  }

  const TOUR = [
    course({ id: "torrey", name: "Torrey Pines (South)", theme: "coastal", seed: 101, und: 8, wind: [6, 14], firm: 1.02,
      desc: "Clifftop municipal muscle on the Pacific: kikuyu rough, canyons and a pond-guarded par-5 finish.",
      holes: [[4, 450, 12, "FR FL GR TR"], [4, 389, -6, "FR FL TIER"], [3, 200, 0, "OL GL GF E-30 TIER"], [4, 488, -10, "OL FR GL"], [4, 453, 8, "FL FR GR"], [5, 560, 22, "TR FL GL GR"],
        [4, 462, 10, "FL GR E+10"], [3, 177, 0, "GF GB TIER"], [5, 614, 20, "FL FR GL GR TIER"], [4, 405, -10, "GL GR"], [3, 221, 0, "GL GR"], [4, 504, 6, "FL FR GR"],
        [5, 614, -16, "GF GL E+20"], [4, 435, -10, "TL FR GL GR"], [4, 478, 12, "GL GR E+8"], [3, 227, 0, "GL GR"], [4, 442, -16, "TL FR GL GR E+10"], [5, 570, -8, "WGL FL FR GR TIER"]] }),
    course({ id: "bethpage", name: "Bethpage Black", theme: "parkland", seed: 102, und: 9, frame: 12, firm: 0.97, deepW: 34,
      desc: "The public brute. Huge bunker complexes, thick rough and a climbing 15th.",
      holes: [[4, 430, 70, "FL TR GL"], [4, 389, -10, "FL GR E+18"], [3, 230, 0, "GL GR GF"], [5, 517, -14, "XB FR GL E+25 TIER"], [4, 478, 14, "XB FL GR"], [4, 408, -10, "FR GL"],
        [4, 524, 70, "FL TR GR"], [3, 210, 0, "WF GL E-20"], [4, 460, -12, "FR GL"], [4, 502, 8, "FL FR GL"], [4, 435, 6, "FL GR"], [4, 515, -14, "FL GR"],
        [5, 608, 10, "FR GL"], [3, 161, 0, "GF GL GR"], [4, 484, -8, "FR GL GF E+45 TIER"], [4, 490, 12, "FL GR E-25"], [3, 207, 0, "GL GR GF"], [4, 411, -6, "FL FR GL GR E+15"]] }),
    course({ id: "pinehurst", name: "Pinehurst No. 2", theme: "sandhills", seed: 103, und: 6, firm: 1.18, roughW: 4, deepW: 44,
      desc: "Turtleback greens that shrug the ball off every edge, sandy waste and wiregrass instead of rough.",
      holes: [[4, 402, 6, "FL GR"], [4, 503, 14, "FL GR"], [4, 388, 8, "FR GL E+10"], [4, 529, -14, "FL FR GL"], [5, 576, -24, "FL GR TL E+15"], [3, 220, 0, "GL"],
        [4, 424, 70, "FR TR GR"], [4, 502, 10, "FL GR"], [3, 191, 0, "GF GL"], [5, 617, -16, "FR FL GL TL"], [4, 483, 8, "FR GL"], [4, 484, -6, "FR GL"],
        [4, 377, 14, "FL GR E+18"], [4, 473, -8, "FL GL"], [3, 206, 0, "GR"], [4, 537, -10, "FR GL"], [3, 205, 0, "GR GF"], [4, 494, 12, "FR GR E+12"]] }),
    course({ id: "riviera", name: "Riviera", theme: "southern", seed: 104, und: 8, frame: 14, firm: 1.03, themeOver: { trees: ["round", "pine", "round"], deepLabel: "Kikuyu" },
      desc: "Barranca, kikuyu and eucalyptus. The tee shot on 1 drops off the clubhouse cliff; the 10th is the best short par 4 in golf.",
      holes: [[5, 503, 6, "FL GR E-75"], [4, 471, -8, "FR GL TIER"], [4, 434, 10, "FL GR"], [3, 236, 0, "GF GL"], [4, 434, 12, "FL GR"], [3, 199, 0, "GL GR GF"],
        [4, 408, -10, "FR GL"], [4, 433, 14, "FL GR"], [4, 458, -12, "FR GL"], [4, 315, -20, "FL GL GR"], [5, 583, 10, "TR GL"], [4, 479, -10, "TR WGR GL"],
        [4, 459, -18, "WL FR GL"], [3, 192, 0, "GL GR"], [4, 487, 12, "FL GR TIER"], [3, 166, 0, "GL GR GF"], [5, 590, 10, "FL GR"], [4, 475, 75, "TR GL E+45"]] }),
    course({ id: "harbour", name: "Harbour Town", theme: "southern", seed: 105, und: 4, frame: 6, firm: 0.95, roughW: 6,
      desc: "Tiny greens, overhanging live oaks and the lighthouse finish along Calibogue Sound.",
      holes: [[4, 410, -6, "TL TR GL"], [5, 502, -14, "TR GL"], [4, 469, 8, "TL GR"], [3, 200, 0, "WF GL"], [5, 535, -16, "TL GR"], [4, 419, 10, "TR GL"],
        [3, 195, 0, "WF GR"], [4, 470, -20, "WL TR GL"], [4, 332, 6, "TL GR"], [4, 436, 8, "WL GR"], [4, 436, -8, "TR GL"], [4, 430, 10, "TL GR"],
        [4, 373, -10, "TR GF GL GR"], [3, 192, 0, "WF GL"], [5, 588, -14, "TL GR"], [4, 434, -40, "FL TL GL"], [3, 192, 0, "WGL GL"], [4, 472, -10, "OL FR GL"]] }),
    course({ id: "straits", name: "Whistling Straits", theme: "links", seed: 106, und: 12, frame: 10, firm: 1.12, wind: [8, 20],
      desc: "Lake Michigan shoreline, hundreds of bunkers and dunes stacked like the Irish coast.",
      holes: [[4, 408, 8, "FL FR GL"], [5, 593, -10, "FL FR GR"], [3, 181, 0, "OL GR"], [4, 489, -8, "OL FR GL"], [5, 603, 72, "WR FL GL"], [4, 355, -6, "FL GF"],
        [3, 221, 0, "OR GL"], [4, 507, 10, "OR FL GL"], [4, 449, -12, "WL FR GL"], [4, 389, 10, "FL GR"], [5, 619, -10, "FL FR GL"], [3, 163, 0, "OR GL"],
        [4, 404, 12, "OR FL GL"], [4, 373, -8, "FR GL"], [4, 518, 8, "FL GR"], [5, 569, -10, "OL FR GL"], [3, 223, 0, "OL GR E-20"], [4, 520, -10, "WGL FL FR GR"]] }),
    course({ id: "kiawah", name: "Kiawah Island (Ocean)", theme: "coastal", seed: 107, und: 9, wind: [10, 22], firm: 1.05, deepW: 30, themeOver: { deepLabel: "Sandy Waste" },
      desc: "The windiest test in America: sandy waste areas, marsh carries and every green looking at the Atlantic.",
      holes: [[4, 395, 8, "WL GR"], [5, 543, -14, "WR FL GL"], [4, 390, 10, "FL GR"], [4, 453, -8, "WL GR"], [3, 207, 0, "GL GR"], [4, 455, 10, "FL GR"],
        [5, 527, -12, "FR GL"], [3, 197, 0, "GL GF"], [4, 464, 10, "WL GR"], [4, 439, -8, "WR GL"], [5, 562, 12, "FL GR"], [4, 466, -10, "WL FR GL"],
        [4, 404, 10, "WL GR"], [3, 194, 0, "OR GL"], [4, 421, -8, "OR GL"], [5, 579, 10, "OR FL GL"], [3, 221, 0, "WF GL"], [4, 439, 12, "OR FL GL TIER"]] }),
    course({ id: "muirfield", name: "Muirfield Village", theme: "parkland", seed: 108, und: 8, frame: 12, firm: 0.95,
      desc: "Jack's place: creeks, ponds and fast, sloping greens on rolling Ohio farmland.",
      holes: [[4, 470, 8, "FL GR"], [4, 455, -10, "FR WGL"], [4, 401, 14, "WL GR"], [3, 200, 0, "GL GR E-25"], [5, 527, 16, "WL WGL GB E-10"], [4, 447, 10, "WGL FR GR"],
        [5, 563, -14, "FL GR GB"], [3, 185, 0, "GL GR GF GB"], [4, 412, 10, "WGL FL"], [4, 471, -8, "FR GL GR"], [5, 567, 10, "WR WL GL"], [3, 184, 0, "WF GF GB"],
        [4, 455, -10, "FR GL"], [4, 363, 6, "WR GL"], [5, 529, -12, "FL GR"], [3, 215, 0, "WGL GR"], [4, 478, 14, "FL FR GF GL"], [4, 480, 18, "FR WL GL GR GB E+20 TIER"]] }),
    course({ id: "bayhill", name: "Bay Hill", theme: "southern", seed: 109, und: 3, frame: 6, firm: 1.04,
      desc: "Arnie's place: firm and fast, with the big lake wrapped round the 6th and the closing stretch.",
      holes: [[4, 461, 6, "FL GR"], [3, 231, 0, "GL GR"], [4, 395, -10, "WL GR"], [5, 593, -14, "FR GL"], [4, 390, 10, "FL GR"], [5, 555, -85, "WL FR GL"],
        [3, 199, 0, "GL GR"], [4, 460, 10, "WGR FL"], [4, 477, -8, "FR GL"], [4, 400, 10, "FL GR"], [4, 438, -10, "WGL FR"], [5, 574, 12, "FL GR"],
        [4, 367, -8, "WR GL"], [3, 206, 0, "GL GR"], [4, 425, 72, "TR GL"], [5, 511, -10, "WF FR"], [3, 221, 0, "WF GL"], [4, 458, -12, "WGR FL TIER"]] }),
    course({ id: "quail", name: "Quail Hollow", theme: "southern", seed: 110, und: 8, frame: 12, firm: 1.0,
      desc: "The Green Mile: three of the toughest closing holes on tour, with Lake Norman water on 16 and 17 and a creek down 18.",
      holes: [[4, 524, 14, "FR FL WL GL GR E-20"], [4, 452, -22, "FR"], [4, 483, 0, "FL GF GL GR TIER"], [3, 184, 0, "GF GL GR"], [4, 449, 6, "FR FL GR"], [3, 249, 0, "GL GR E-25"],
        [5, 546, 8, "WR GL"], [4, 346, -10, "GF TIER"], [4, 530, 6, "GL GR"], [5, 592, -8, "FL GL GR"], [4, 462, 6, "FL GL"], [4, 456, -6, "GL E-20 TIER"],
        [3, 208, 0, "WF GR"], [4, 344, 8, "WGL GR"], [5, 577, -14, "FR GL"], [4, 529, -10, "FR WGL GR"], [3, 223, 0, "WF WGL GR"], [4, 494, 14, "WL FR GR E+15 TIER"]] }),
    course({ id: "shinnecock", name: "Shinnecock Hills", theme: "links", seed: 111, und: 11, frame: 10, firm: 1.15, wind: [10, 20],
      desc: "Rolling Long Island links: wind, fescue on every hillside and greens that repel the ball.",
      holes: [[4, 399, 10, "FR GL E-8"], [3, 252, 0, "GR"], [4, 500, -8, "FR GL E+12"], [4, 475, 10, "FR GL E+10"], [5, 589, -12, "FL FR GL GR"], [4, 491, 12, "FR GL E+12"],
        [3, 189, 0, "GL GR"], [4, 439, -10, "FL FR GR"], [4, 485, -10, "FL GR GL E+30"], [4, 415, -8, "FL FR GR E-15"], [3, 159, 0, "GL GR E+10"], [4, 469, 10, "FR GL"],
        [4, 374, -8, "FL GR GL"], [4, 519, 10, "FR GL GR"], [4, 409, -10, "FL GR E+8"], [5, 616, 12, "FR FL GL GR"], [3, 180, 0, "GL GR GF"], [4, 485, -10, "FL FR GL E+15 TIER"]] }),
    course({ id: "carnoustie", name: "Carnoustie", theme: "links", seed: 112, und: 9, frame: 6, firm: 1.25, wind: [10, 24],
      desc: "Carnasty: Hogan's Alley, the Spectacles and the Barry Burn winding through the most brutal finish in golf.",
      holes: [[4, 396, 8, "FL GR"], [4, 463, -8, "FR GL"], [4, 350, 6, "WF GL"], [4, 415, -8, "FL GR"], [4, 412, 10, "FR GL"], [5, 580, 6, "OL FL FR GL"],
        [4, 410, -8, "OL GR"], [3, 187, 0, "GL GR"], [4, 478, 10, "FL GR"], [4, 465, -8, "WF GL"], [4, 383, 8, "FR GL"], [4, 503, -10, "FL GR"],
        [3, 175, 0, "GL GR"], [5, 513, 10, "XB FL GL"], [4, 472, -8, "FR GL"], [3, 248, 0, "GL GR"], [4, 461, 10, "WL WR GL"], [4, 499, -8, "WF WL GR"]] }),
    course({ id: "eastlake", name: "East Lake", theme: "southern", seed: 113, und: 6, frame: 10, firm: 1.0,
      desc: "The Tour Championship home: Bermuda rough, the lake in play on the back nine and a par-5 finish.",
      holes: [[4, 510, 6, "FR GR"], [3, 205, 0, "GL GR"], [4, 415, -6, "FL FR GL"], [4, 465, 6, "FL FR GR E+15"], [4, 450, -14, "FL GR"], [5, 525, 14, "FL FR GL GR"],
        [4, 495, 0, "WL FR GL"], [4, 390, 6, "WL GR"], [3, 260, 0, "GL GB"], [4, 425, -6, "FL GR"], [3, 225, 0, "GF GL"], [4, 390, 10, "FL GL"],
        [4, 450, -6, "GL GR"], [4, 530, 6, "FR GL E-20"], [3, 215, 0, "WF WGL WGR"], [4, 460, -6, "FL"], [4, 445, 6, "FL GR"], [5, 585, -10, "WL GL FR TIER"]] }),
  ];

  // 2026 PGA TOUR rotation additions (approximations — scorecard pars/yardages, our own shapes)
  const ROT = [
    course({ id: "scottsdale", name: "TPC Scottsdale (Stadium)", theme: "desert", seed: 201, und: 5, frame: 6, firm: 1.02, roughW: 5, deepW: 24, wind: [2, 9],
      desc: "The greatest show on grass: desert target golf, the drivable 17th and the 20,000-seat stadium 16th.",
      holes: [[4, 403, 10, "FL"], [4, 442, -6, "FL FR GL GR GF"], [5, 558, -10, "FL XB GR"], [3, 183, 0, "GL GR GF"], [4, 470, 6, "FR WF GL"], [4, 432, -10, "FL FR GL GR"],
        [3, 215, 0, "GL GR"], [4, 475, -24, "FL TL GR"], [4, 453, 0, "FR GF GR"], [4, 428, 20, "FR GL"], [4, 472, -8, "WL TR GL GR"], [3, 192, 0, "WF WGR GL"],
        [5, 558, 14, "WR GL GR"], [4, 490, -20, "FL GB"], [5, 553, -12, "ISL WL"], [3, 163, 0, "GL GR GF GB"], [4, 332, -8, "FL FR WGL"], [4, 442, -18, "WL FR GL GR GF"]] }),
    course({ id: "pganational", name: "PGA National (Champion)", theme: "southern", seed: 202, und: 3, frame: 6, firm: 1.0, wind: [8, 16],
      desc: "Jack Nicklaus' redesign with the Bear Trap — water-lined 15, 16 and 17 into the Florida wind.",
      holes: [[4, 365, 6, "FL GR"], [4, 505, -8, "WL GL"], [5, 538, 10, "WR FL GL"], [4, 376, -8, "FR GL"], [3, 217, 0, "WF GL"], [4, 479, 10, "WL GR"],
        [3, 226, 0, "WF GR"], [4, 431, -10, "FR GL"], [4, 405, 8, "FL GR"], [4, 488, -8, "WR GL"], [4, 444, 10, "WL GR"], [4, 431, -8, "FR GL"],
        [4, 383, 8, "WL GR"], [4, 465, -10, "FR GL"], [3, 179, 0, "WF WGR GL"], [4, 434, 40, "FL WR GL"], [3, 175, 0, "WF WGR GB"], [5, 556, -12, "WL FR GL"]] }),
    course({ id: "innisbrook", name: "Innisbrook (Copperhead)", theme: "parkland", seed: 203, und: 10, frame: 12, firm: 0.98, themeOver: { trees: ["pine", "pine", "oak"] },
      desc: "Tree-lined Florida hills (yes, hills) and the Snake Pit: 16, 17 and 18 are the hardest finish of the swing.",
      holes: [[5, 560, 8, "FL GR"], [4, 448, -10, "FR GL"], [4, 451, 10, "WGL FL"], [3, 195, 0, "WF GR"], [5, 568, -14, "FR GL E+20"], [4, 432, 8, "FL GR"],
        [4, 445, -8, "FR GL"], [3, 237, 0, "GL GR"], [4, 397, 10, "FL GR"], [4, 437, -10, "FR GL"], [5, 573, 12, "FL GR"], [4, 397, -8, "FR GL"],
        [3, 172, 0, "WF GL"], [5, 590, 10, "FL GR"], [3, 215, 0, "GL GR"], [4, 475, 72, "WR TR GL"], [3, 215, 0, "GL GR GF E-15"], [4, 445, -10, "FR GL E+25"]] }),
    course({ id: "memorialpark", name: "Memorial Park", theme: "parkland", seed: 204, und: 4, frame: 10, firm: 1.04, roughW: 4, deepW: 30, themeOver: { deepLabel: "Bermuda Rough" },
      desc: "Houston's municipal makeover: wide, firm, run-off greens and a bayou down the closing holes.",
      holes: [[4, 440, 8, "FL GR"], [5, 575, -10, "FR GL"], [3, 177, 0, "WF GL"], [4, 444, 10, "FL GR"], [4, 467, -8, "FR GL"], [4, 434, 10, "FL GR"],
        [3, 227, 0, "GL GR"], [5, 621, -12, "FR GL"], [4, 482, 8, "FL GR"], [4, 488, -10, "WL FR GL"], [3, 166, 0, "GL GR"], [4, 467, 10, "FL GR"],
        [5, 587, -12, "FR GL"], [4, 482, 8, "FL GR"], [3, 238, 0, "WF GL"], [4, 346, -8, "WL GR"], [4, 482, 10, "WR FL GL"], [4, 474, -10, "WL FR GL"]] }),
    course({ id: "sanantonio", name: "TPC San Antonio (Oaks)", theme: "desert", seed: 205, und: 10, frame: 10, firm: 1.02, roughW: 5, deepW: 28, wind: [8, 18], themeOver: { trees: ["oak", "round"], treeEvery: 14, deepLabel: "Hill Country Scrub" },
      desc: "Greg Norman's hill-country beast: windy, long and lined with Texas live oaks and native scrub.",
      holes: [[4, 454, 10, "FL GR"], [4, 302, -8, "GL GR"], [3, 213, 0, "GL GF"], [4, 467, 10, "FR GL"], [3, 183, 0, "GL GR"], [4, 413, -10, "FL GR"],
        [3, 197, 0, "GL GR"], [5, 588, 12, "FL GR E+20"], [4, 474, -8, "FR GL"], [4, 434, 10, "FL GR"], [4, 382, -8, "FR GL"], [4, 433, 10, "FL GR"],
        [3, 196, 0, "WF GL"], [5, 594, -12, "XB FR GL"], [4, 460, 10, "FL GR"], [3, 192, 0, "GL GR"], [4, 343, -8, "GL GR"], [5, 602, 12, "WL FR GL"]] }),
    course({ id: "doral", name: "Doral (Blue Monster)", theme: "southern", seed: 206, und: 2, frame: 6, firm: 1.0, wind: [8, 18],
      desc: "The Blue Monster is back: flat, windy Miami with water on almost every hole and the brutal lake-lined 18th.",
      holes: [[5, 529, 8, "WL FL GR"], [4, 448, -8, "FR GL"], [4, 405, 10, "WR GL"], [3, 237, 0, "WF GL"], [4, 433, -8, "FR GL"], [4, 457, 10, "WL GR"],
        [4, 470, -8, "WR GL"], [5, 559, 10, "WL FL GR"], [3, 205, 0, "WF GR"], [5, 586, -12, "WR GL"], [4, 375, 8, "FL GR"], [5, 603, -10, "FR GL"],
        [3, 246, 0, "GL GR"], [4, 467, 10, "FL GR"], [3, 177, 0, "WF WGL WGR"], [4, 359, -8, "WL GR"], [4, 425, 10, "FR GL"], [4, 491, -14, "OL WGL FR"]] }),
    course({ id: "tpclouisiana", name: "TPC Louisiana", theme: "southern", seed: 207, und: 2, frame: 6, firm: 0.96, wind: [6, 14],
      desc: "Pete Dye in the bayou: pot bunkers, cypress, alligators and a gettable finish for the two-man teams.",
      holes: [[4, 399, 6, "FL GL GR"], [5, 548, -8, "WR FL GL GR"], [3, 221, 0, "GL GR GF"], [4, 482, -10, "FL FR GL"], [4, 438, 8, "WL FL GR"], [4, 476, -30, "WL FR GL"],
        [5, 561, 10, "FL FR GL GR"], [4, 372, -6, "FL GR GF"], [3, 207, 0, "WGL GR"], [4, 390, 8, "FR GL GR"], [5, 575, -10, "FL FR GL GR"], [4, 492, 6, "FL FR GL GR"],
        [4, 403, -8, "WL FR GL"], [3, 216, 0, "GL GR GF"], [4, 490, -6, "FL FR XB GL GR"], [4, 355, 8, "FR GL GR GF"], [3, 215, 0, "WGL GR"], [5, 585, 12, "WR XB GL GR"]] }),
    course({ id: "aronimink", name: "Aronimink", theme: "parkland", seed: 208, und: 11, frame: 12, firm: 1.06, deepW: 34,
      desc: "Donald Ross on the Philadelphia Main Line: rolling, tree-framed and full of deep-faced bunkers. 2026 PGA Championship host.",
      holes: [[4, 434, 6, "FR GL GR"], [4, 413, -18, "FL FR GL GR"], [4, 455, 6, "FL FR XB"], [4, 457, -6, "FL FR E+12"], [3, 171, 0, "GF GL GR"], [4, 402, 20, "FR FL E+10"],
        [4, 431, 18, "GL GF TIER"], [3, 242, 0, "GL GR E-20"], [5, 605, -8, "FL FR GL E+25"], [4, 472, 6, "FR WGL E-25"], [4, 425, -8, "FL FR GL GR E+8"], [4, 466, 6, "FL FR GR"],
        [4, 385, -8, "FL FR GF"], [3, 216, 0, "GL GR GF GB"], [4, 546, 8, "FR"], [5, 555, -10, "GL GR"], [3, 229, 0, "WGL GR"], [4, 490, -6, "FR GL E+15"]] }),
    course({ id: "craigranch", name: "TPC Craig Ranch", theme: "parkland", seed: 209, und: 4, frame: 6, firm: 0.97, roughW: 6, wind: [8, 16],
      desc: "Wide, soft and windy north of Dallas — the low numbers come out at the Byron Nelson.",
      holes: [[4, 409, 8, "FL GR"], [4, 433, -8, "WR GL"], [5, 565, 10, "FL GR"], [4, 380, -10, "FR GL"], [4, 475, 8, "WL GR"], [3, 202, 0, "WF GL"],
        [4, 463, -8, "FR GL"], [4, 441, 10, "FL GR"], [3, 186, 0, "GL GR"], [4, 461, -10, "FR GL"], [4, 365, 8, "FL GR"], [5, 589, -12, "WR GL"],
        [3, 197, 0, "WF GL"], [4, 357, 10, "FL GR"], [4, 495, -8, "FR GL"], [4, 455, 8, "WL GR"], [3, 189, 0, "WF GR"], [5, 586, -12, "WL FR GL"]] }),
    course({ id: "colonial", name: "Colonial", theme: "parkland", seed: 210, und: 4, frame: 14, firm: 1.03, roughW: 6,
      desc: "Ben Hogan's Alley: tight, tree-lined and all about position, with the Horrible Horseshoe on 3, 4 and 5.",
      holes: [[5, 565, 8, "TL GR"], [4, 395, -10, "TR GL"], [4, 476, -62, "TL FL GL"], [3, 247, 0, "GL GR GF"], [4, 481, 62, "WR TR GL"], [4, 393, -8, "TR GL"],
        [4, 438, 10, "TL GR"], [3, 192, 0, "WF GL"], [4, 391, -10, "WL GR"], [4, 404, 8, "TL GR"], [5, 635, -12, "TR GL"], [4, 433, 10, "TL GR"],
        [3, 178, 0, "WF GR"], [4, 465, -8, "TR GL"], [4, 430, 8, "TL GR"], [3, 191, 0, "GL GR"], [4, 387, -10, "TR GL"], [4, 433, 12, "WL TR GL"]] }),
    course({ id: "riverhighlands", name: "TPC River Highlands", theme: "parkland", seed: 211, und: 9, frame: 12, firm: 0.97, roughW: 6,
      desc: "Short, hilly Connecticut layout by the river — the drivable 15th and island-ish 16th invite late charges.",
      holes: [[4, 434, 8, "FL GR"], [4, 341, -8, "FR GL"], [4, 444, 10, "FL GR E+15"], [4, 487, -10, "FR GL"], [3, 223, 0, "GL GR"], [4, 431, 8, "FL GR"],
        [4, 446, -10, "FR GL"], [3, 228, 0, "GL GF"], [4, 418, 10, "FL GR"], [4, 462, -8, "FR GL"], [3, 157, 0, "GL GR"], [4, 411, 10, "FL GR"],
        [5, 523, -12, "WL FR GL"], [4, 421, 8, "FL GR"], [4, 296, -8, "WL GL"], [3, 171, 0, "WF GR"], [4, 420, 10, "WL FR GL"], [4, 444, -8, "FL GR E+20"]] }),
    course({ id: "deererun", name: "TPC Deere Run", theme: "parkland", seed: 212, und: 7, frame: 10, firm: 0.95, roughW: 6,
      desc: "Rolling farmland above the Rock River in Illinois — a birdie-friendly midsummer stop.",
      holes: [[4, 395, -6, "FL FR GL GR E+12"], [5, 561, 8, "GL E-17"], [3, 186, 0, "GR E+10"], [4, 454, -6, "TC FL TR"], [4, 433, 8, "FL GF"], [4, 367, -6, "TL TR"],
        [3, 226, 0, "GL WGR"], [4, 428, 6, "FR GL"], [4, 503, -6, "TL TR"], [5, 596, 8, "GL WGR"], [4, 432, -6, "FL FR"], [3, 215, 0, "GL GR"],
        [4, 414, 6, "FL GR"], [4, 361, -10, "GL GF"], [4, 484, 8, "FR GL"], [3, 158, 0, "OL GR"], [5, 569, -10, "FL GR"], [4, 476, 8, "FR WGL"]] }),
    course({ id: "birkdale", name: "Royal Birkdale", theme: "links", seed: 213, und: 13, frame: 10, firm: 1.2, wind: [10, 24],
      desc: "Flat fairways threaded between towering dunes on England's Lancashire coast. 2026 Open Championship host.",
      holes: [[4, 447, -10, "FL GL GR"], [4, 419, 6, "FR GL GR"], [4, 450, 10, "FL GF GL"], [3, 219, 0, "GL GR"], [4, 321, 6, "WGR GL GF"], [4, 514, 22, "FR FL GL"],
        [3, 151, 0, "GL GR GF"], [4, 459, -8, "FL FR GL GR"], [4, 414, 12, "GR"], [4, 397, -24, "FR GL"], [4, 434, 8, "FL FR GL"], [3, 186, 0, "GF GL"],
        [4, 502, -6, "FL FR GF"], [5, 602, 8, "FL FR GF XB"], [3, 241, 0, "GF GL"], [4, 393, 10, "GR"], [5, 566, -18, "FR GL"], [4, 508, 0, "FL FR GF GL GR"]] }),
    course({ id: "detroit", name: "Detroit Golf Club", theme: "parkland", seed: 214, und: 4, frame: 12, firm: 0.95, roughW: 6,
      desc: "Donald Ross parkland in the city — short, soft and target-practice for the Rocket Classic.",
      holes: [[4, 397, 6, "FL GR"], [4, 453, -6, "FL FR XB GL"], [4, 393, 6, "GL GR TIER"], [5, 635, -12, "FL GL TR"], [3, 167, 0, "GL GR GF GB"], [4, 461, 6, "GL GR"],
        [5, 552, 8, "TL GR"], [4, 372, -6, "GL GF"], [3, 207, 0, "GL GR"], [4, 425, -18, "GR"], [3, 233, 0, "GL GR"], [4, 489, 6, "GF GL"],
        [4, 393, -10, "GR"], [5, 555, 8, "WF GL"], [3, 160, 0, "GF GL GR"], [4, 446, -6, "FL FR GR"], [5, 577, 8, "GL GR"], [4, 455, -8, "FR GL"]] }),
    course({ id: "twincities", name: "TPC Twin Cities", theme: "parkland", seed: 215, und: 4, frame: 8, firm: 0.95, roughW: 6,
      desc: "Arnold Palmer design wrapped round Minnesota lakes — water on most of the back nine.",
      holes: [[4, 425, 8, "WL GR"], [4, 455, -8, "FR GL"], [3, 221, 0, "WF GL"], [4, 445, 10, "FL GR"], [4, 390, -10, "WR GL"], [5, 607, 12, "FL GR"],
        [4, 475, -8, "WL GR"], [3, 225, 0, "WF GR"], [4, 455, 10, "FL GR"], [4, 425, -10, "WR GL"], [4, 403, 8, "FL GR"], [5, 541, -12, "WL FR GL"],
        [3, 213, 0, "WF GL"], [4, 360, 10, "FL GR"], [4, 455, -8, "WR GL"], [4, 383, 10, "FL GR"], [3, 178, 0, "WF GL"], [5, 590, -14, "WL FR GL"]] }),
    course({ id: "sedgefield", name: "Sedgefield", theme: "southern", seed: 216, und: 7, frame: 12, firm: 0.97, roughW: 6, themeOver: { trees: ["pine", "oak"] },
      desc: "Donald Ross in Greensboro: short, tree-lined, Bermuda greens and the last chance for the playoffs.",
      holes: [[4, 398, 8, "FL GR"], [4, 393, -8, "FR GL"], [3, 207, 0, "GL GR"], [4, 365, 10, "FL GR"], [5, 529, -12, "FR GL"], [4, 455, 8, "FL GR"],
        [3, 172, 0, "GL GR"], [4, 431, -10, "FR GL"], [4, 404, 8, "FL GR"], [4, 431, -8, "FR GL"], [4, 472, 10, "FL GR"], [3, 203, 0, "WF GL"],
        [4, 390, -8, "FR GL"], [4, 459, 10, "FL GR"], [5, 553, -12, "WL FR GL"], [3, 222, 0, "WF GR"], [4, 497, 10, "FL GR"], [4, 507, -10, "FL FR GL"]] }),
    course({ id: "southwind", name: "TPC Southwind", theme: "southern", seed: 217, und: 4, frame: 10, firm: 1.0,
      desc: "Memphis heat, Bermuda rough and water everywhere — the island-ish par-3 11th opens the FedExCup Playoffs.",
      holes: [[4, 422, 8, "FL GR"], [4, 397, -8, "FR GL"], [5, 554, 10, "WL FL GR"], [3, 196, 0, "WF GL"], [4, 482, -10, "WR GL"], [4, 445, 8, "FL GR"],
        [4, 472, -10, "FR GL"], [3, 177, 0, "GL GR"], [4, 443, 10, "FL GR"], [4, 465, -8, "FR GL"], [3, 162, 0, "ISL GB"], [4, 406, 10, "WR GL"],
        [4, 472, -8, "FR GL"], [3, 239, 0, "WF GL"], [4, 401, 10, "FL GR"], [5, 530, -12, "WL FR GL"], [4, 476, 8, "FL GR"], [4, 453, -10, "WL FR GL"]] }),
    course({ id: "bellerive", name: "Bellerive", theme: "parkland", seed: 218, und: 8, frame: 12, firm: 1.0, roughW: 8,
      desc: "St. Louis' championship host: big, sloping greens, creek crossings and summer heat. 2026 BMW Championship host.",
      holes: [[4, 424, 6, "FL FR GF"], [4, 411, -8, "WL GR"], [3, 150, 0, "WF GB"], [4, 515, -10, "FR XB GF"], [4, 470, 8, "GL GR GF"], [3, 213, 0, "WF GL GR"],
        [4, 390, 8, "WGL GL GR"], [5, 610, -16, "WL GL GR GF"], [4, 437, 6, "FL"], [4, 500, -8, "FL FR GL"], [4, 355, -6, "WL WGR"], [4, 460, -18, "GL GR"],
        [3, 180, 0, "WGR GL GR"], [4, 410, -12, "FR TL"], [4, 490, 6, "FL GF GB"], [3, 230, 0, "GL GR"], [5, 600, 22, "WR XB"], [4, 460, -14, "FL XB"]] }),
    course({ id: "seaside", name: "Sea Island (Seaside)", theme: "coastal", seed: 219, und: 4, frame: 6, firm: 1.02, wind: [8, 18], themeOver: { deepLabel: "Marsh Grass" },
      desc: "Low-country links on St. Simons Sound — marsh, live oaks and sea breezes at the RSM Classic.",
      holes: [[4, 417, -10, "FR"], [4, 415, 6, "WL WR WGR GR"], [3, 204, 0, "GF"], [4, 429, -6, "WL WR GL"], [4, 409, 40, "WR GR WGR"], [3, 180, 0, "GF WGR GB"],
        [5, 582, 8, "WR FL WGR"], [4, 368, 6, "GR GF"], [4, 452, -6, "FL GL"], [4, 418, -8, "WL FR GF GR"], [4, 425, 6, "FL FR GL GR"], [3, 223, 0, "WGL GR"],
        [4, 408, -8, "WL FR GF"], [4, 409, 22, "WL TL WGL"], [5, 539, -8, "FL GL GR"], [4, 403, -8, "WL GR GF"], [3, 175, 0, "GL GR"], [4, 438, 8, "FL FR GL"]] }),
    course({ id: "blackdesert", name: "Black Desert", theme: "desert", seed: 220, und: 6, frame: 6, firm: 1.03, roughW: 4, deepW: 20, wind: [3, 10], themeOver: { deepLabel: "Lava Rock" },
      desc: "Tom Weiskopf's last design, routed through black lava fields under red Utah cliffs. Wide and scoreable.",
      holes: [[4, 444, 8, "FL GR"], [5, 543, -10, "FR GL"], [4, 360, 10, "FL GR"], [3, 192, 0, "GL GR"], [4, 474, -8, "FR GL"], [4, 342, 10, "FL GR"],
        [3, 236, 0, "GL GF"], [5, 604, -12, "FR GL"], [4, 460, 8, "FL GR"], [4, 411, -8, "FR GL"], [4, 359, 10, "FL GR"], [3, 172, 0, "GL GR"],
        [5, 609, -12, "FR GL"], [4, 476, 8, "FL GR"], [4, 302, -8, "GL GR"], [3, 230, 0, "WF GL"], [4, 444, 10, "FL GR"], [5, 562, -12, "WL FR GL"]] }),
  ];
  ROT.forEach((c2) => { c2.rotation = true; });
  TOUR.push(...ROT);
  // birdie-fests: wide, soft and gettable — tour winners routinely go -25 to -35 here
  const LOW = [
    course({ id: "kapalua", name: "Kapalua (Plantation)", theme: "tropical", seed: 114, und: 14, frame: 6, firm: 0.9, roughW: 4, deepW: 24, wind: [8, 18],
      desc: "Maui's mountain-side par 73: giant fairways, huge elevation swings and the downhill 663-yard closer. Scores go very low.",
      holes: [[4, 520, -10, "FR GL E-30"], [3, 218, 0, "GL"], [4, 380, 8, "FL GR E+20"], [4, 382, -8, "FR GL"], [5, 528, 70, "WR FL GL E-35"], [4, 398, -10, "OR GL E-40"],
        [4, 516, 8, "FL GR E-25"], [3, 203, 0, "GF GL"], [5, 549, -12, "FR GL E+30"], [4, 425, 10, "FL GR E-20"], [3, 164, 0, "GL GR"], [4, 424, -8, "FR GL"],
        [4, 407, 10, "FL GR E-15"], [4, 305, -12, "GL GR E-25"], [5, 545, 12, "FL GR E+20"], [4, 371, -8, "FR GL"], [4, 548, 10, "FL GR E-30"], [5, 663, -14, "FR GL E-60"]] }),
    course({ id: "waialae", name: "Waialae", theme: "tropical", seed: 115, und: 3, frame: 8, firm: 0.95, roughW: 6, deepW: 26, wind: [8, 16],
      desc: "Flat, palm-lined Honolulu layout that plays short and soft — a birdie-fest when the trade winds drop.",
      holes: [[4, 480, 8, "FL GR"], [4, 425, -8, "FR GL"], [4, 425, 10, "FL GR"], [3, 202, 0, "GL GR"], [4, 470, -10, "FR GL"], [4, 460, 12, "FL GR"],
        [3, 176, 0, "GF GL"], [4, 454, -8, "FR GL"], [5, 506, 70, "FL GR"], [4, 351, -8, "GL GR"], [3, 194, 0, "GL GR"], [4, 450, 10, "FL GR"],
        [4, 480, -8, "FR GL"], [4, 430, 8, "FL GR"], [4, 398, -10, "FR GL"], [4, 417, 8, "FL GR"], [3, 185, 0, "OR GL"], [5, 551, -72, "WL FR GL"]] }),
    course({ id: "pgawest", name: "PGA West (Stadium)", theme: "desert", seed: 116, und: 6, frame: 6, firm: 1.0, roughW: 4, deepW: 22, wind: [2, 8],
      desc: "Desert target golf under the Santa Rosa mountains, ending with the island-green 17th, Alcatraz. Soft conditions and low scores.",
      holes: [[4, 451, 8, "FL GR"], [4, 380, -8, "FR GL"], [4, 395, 10, "FL GR"], [4, 467, -8, "FR GL"], [3, 196, 0, "WF GL"], [5, 532, 12, "WR FL GL"],
        [4, 461, -10, "FR GL"], [3, 168, 0, "GL GR GF"], [5, 553, 10, "FL GR"], [4, 444, -8, "FR GL"], [5, 591, -12, "WL FR GL"], [4, 406, 8, "FL GR"],
        [3, 227, 0, "GL GR"], [4, 422, -10, "FR GL"], [4, 470, 10, "FL GR"], [5, 543, -70, "GL GR XB"], [3, 168, 0, "ISL GF"], [4, 439, -12, "WL FR GL"]] }),
  ];
  LOW.forEach((c2) => { c2.lowScore = true; c2.style = "Tour approximation · birdie-fest"; });
  // ---- Ryder Cup venues (match-play stages; scorecards from the clubs/Ryder Cup setups, hazard placement approximate)
  const RYDER = [
    course({ id: "adare", name: "Adare Manor", theme: "parkland", seed: 141, und: 6, frame: 8, firm: 0.98, wind: [6, 16], cup: "ryder",
      desc: "2027 Ryder Cup. Fazio's Irish parkland on the River Maigue — drivable 1st, river closing stretch.",
      holes: [[4, 433, -8, "FL GL GR"], [4, 460, 8, "WL FR GL"], [4, 411, -6, "FL GR"], [3, 177, 0, "WF GL"], [4, 420, 8, "FR GL"], [3, 217, 0, "GL GR"],
        [5, 533, -12, "WR FL GL"], [4, 471, 6, "FL GR"], [5, 633, -10, "FL FR GL WGR"], [4, 398, 8, "FL GR"], [3, 224, 0, "WF GL"], [5, 619, -10, "FR GL GR"],
        [4, 452, 8, "WL GR"], [4, 465, -8, "FR WGL"], [4, 341, -14, "WL FR GL"], [3, 196, 0, "WGL GR"], [4, 456, 10, "WR FL GL"], [5, 562, -24, "WR WGR GL"]] }),
    course({ id: "legolfnational", name: "Le Golf National", theme: "links", seed: 142, und: 7, frame: 9, firm: 1.08, wind: [8, 18], cup: "ryder",
      desc: "2018 Ryder Cup outside Paris: stadium mounds, wispy rough and water on the brutal 15-16-18 finish.",
      holes: [[4, 419, 8, "WGL FR GL"], [3, 211, 0, "WF GR"], [5, 560, -10, "FL FR GL"], [4, 488, 8, "FL GR"], [4, 395, -8, "FR GL"], [3, 182, 0, "GL GR"],
        [4, 459, 10, "FL GR"], [3, 182, 0, "GF GL"], [5, 591, -8, "FR GL GR"], [4, 375, 8, "FL GR"], [3, 192, 0, "WF GL"], [4, 435, -10, "FR GL"],
        [4, 421, -8, "WGL FR"], [4, 465, 8, "FL GR"], [4, 404, -8, "WGL WF GR"], [3, 177, 0, "WF GL"], [4, 480, 10, "FL GR"], [4, 471, -12, "WL WGL GR"]] }),
    course({ id: "marcosimone", name: "Marco Simone", theme: "parkland", seed: 143, und: 11, frame: 8, firm: 1.04, wind: [6, 14], cup: "ryder",
      desc: "2023 Ryder Cup in the hills above Rome — big elevation, a drivable 5th and the lakeside 16th.",
      holes: [[4, 448, 8, "FL GR E-15"], [4, 426, -8, "FR GL E+10"], [3, 176, 0, "GL GR E-20"], [4, 461, 10, "FL GR"], [4, 311, -10, "FR GL GF"], [3, 207, 0, "GL GR"],
        [4, 461, -8, "FL GR E+10"], [5, 597, 12, "FR GL"], [4, 467, -8, "FL GR"], [4, 433, 8, "FR GL"], [5, 579, -10, "FL GR E+15"], [5, 566, 10, "FR GL"],
        [3, 181, 0, "WF GL"], [4, 469, -8, "FL GR"], [3, 210, 0, "GL GR"], [4, 302, -14, "WL WGL GR"], [3, 190, 0, "WF GR"], [5, 594, 10, "WR GL GR"]] }),
    course({ id: "hazeltine", name: "Hazeltine National", theme: "parkland", seed: 144, und: 8, frame: 8, firm: 1.0, wind: [8, 18], cup: "ryder",
      desc: "2016 and 2028 Ryder Cup in Minnesota: long, open and finished by the lakeside 16th and the 17th over water.",
      holes: [[4, 448, 8, "FL GR"], [4, 437, -10, "FR GL"], [5, 642, 12, "FL FR GL"], [3, 204, 0, "WF GL"], [4, 421, -8, "FR GL"], [4, 421, 10, "FL GR"],
        [5, 572, -14, "WL WGL GR"], [3, 176, 0, "WF GL"], [4, 432, 8, "FL GR"], [4, 452, -10, "FR GL"], [5, 590, 12, "FL FR GL"], [4, 518, -8, "FR GL"],
        [3, 248, 0, "GL GR"], [4, 352, -12, "FR GL"], [5, 642, 10, "FL GR"], [4, 402, -8, "WR WGR GL"], [3, 182, 0, "WF GL GR"], [4, 475, 10, "FL GR E+15"]] }),
  ];
  RYDER.forEach((c2) => { c2.style = "Ryder Cup venue"; });
  TOUR.push(...RYDER);
  TOUR.push(...LOW);
  if (typeof COURSES !== "undefined") COURSES.push(...TOUR);
})();
