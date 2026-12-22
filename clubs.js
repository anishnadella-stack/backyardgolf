/* ============================================================================
 * GolfClubSystem (v24) — physical club specifications and golfer delivery.
 *
 * v23 solved each club's smash factor so a clean strike hit a carry table.
 * v24 does not: each club is a physical object (loft, lie, length, head mass,
 * face COR, MOI, CG depth/height, bulge/roll) delivered by the golfer profile
 * (club speed, attack angle, dynamic loft). Ball speed, launch, spin and
 * distance all come out of js/impact.js and js/physics.js.
 *
 * Reference speeds and attack angles: TrackMan PGA Tour averages (2023 table,
 * as published by TrackMan and reproduced by Golf Monthly). GW/SW/LW/64° and
 * the 2-iron, 7-wood, 4H, 5H have no published tour averages: those rows are
 * engineering estimates and are marked as such in tests and reports.
 *
 * `loftDelta` (dynamic loft − static loft) is the one per-club delivery value
 * fitted to TrackMan LAUNCH angles (tools/calibrate-physics.js). Carry, spin,
 * apex, landing angle and ball speed are NOT fitted per club; they emerge.
 * ==========================================================================*/
(function () {
  const U = Golf.util;

  //  id   name              type     loft  lie  len   mph  headg  COR   MOI   cgD  cgY  bulge roll  forg  disp(face sd°)
  const BAG = [
    ["D",  "Driver",         "wood",   10.5, 58,  45.5, 115, 203, 0.837, 4800, 38, -9,  290, 290, 0.55, 1.6],
    ["3W", "3 Wood",         "wood",   15,   58,  43,   110, 213, 0.815, 3200, 27, -6,  300, 300, 0.55, 1.5],
    ["5W", "5 Wood",         "wood",   18,   58.5,42,   106, 218, 0.810, 3000, 26, -5.5,300, 300, 0.62, 1.4],
    ["7W", "7 Wood",         "wood",   21,   59,  41.5, 103, 223, 0.805, 2900, 25, -5,  300, 300, 0.66, 1.35],
    ["3H", "3 Hybrid",       "hybrid", 20,   59.5,40.5, 102, 228, 0.800, 2700, 20, -4,  380, 330, 0.68, 1.3],
    ["4H", "4 Hybrid",       "hybrid", 22,   60,  40,   100, 233, 0.795, 2650, 19, -4,  380, 330, 0.70, 1.3],
    ["5H", "5 Hybrid",       "hybrid", 25,   60.5,39.5, 98,  238, 0.790, 2600, 18, -3.5,380, 330, 0.72, 1.25],
    ["2i", "2 Iron",         "iron",   18,   59.5,39.5, 102, 236, 0.790, 2350, 7,  0,   0,   0,   0.36, 1.35],
    ["3i", "3 Iron",         "iron",   21,   60,  39,   100, 239, 0.785, 2400, 7,  0,   0,   0,   0.40, 1.3],
    ["4i", "4 Iron",         "iron",   23,   60.5,38.5, 98,  245, 0.780, 2450, 7,  0,   0,   0,   0.45, 1.25],
    ["5i", "5 Iron",         "iron",   26,   61,  38,   96,  252, 0.775, 2500, 6,  0,   0,   0,   0.50, 1.2],
    ["6i", "6 Iron",         "iron",   29.5, 61.5,37.5, 94,  259, 0.770, 2550, 6,  0,   0,   0,   0.55, 1.15],
    ["7i", "7 Iron",         "iron",   33,   62,  37,   92,  266, 0.765, 2600, 6,  0,   0,   0,   0.58, 1.1],
    ["8i", "8 Iron",         "iron",   37,   62.5,36.5, 89,  273, 0.760, 2650, 5,  0,   0,   0,   0.60, 1.05],
    ["9i", "9 Iron",         "iron",   41,   63,  36,   87,  280, 0.760, 2700, 5,  0,   0,   0,   0.62, 1.0],
    ["PW", "Pitching Wedge", "wedge",  45,   63.5,35.75,84,  287, 0.765, 2750, 5,  0,   0,   0,   0.62, 1.0],
    ["GW", "Gap Wedge",      "wedge",  50,   64,  35.5, 82,  294, 0.758, 2800, 4,  0,   0,   0,   0.62, 1.0],
    ["SW", "Sand Wedge",     "wedge",  56,   64,  35.25,79,  300, 0.752, 2850, 4,  0,   0,   0,   0.60, 1.05],
    ["LW", "Lob Wedge",      "wedge",  60,   64,  35,   76,  302, 0.746, 2850, 4,  0,   0,   0,   0.58, 1.1],
    ["XW", "64° Wedge",      "wedge",  64,   64,  34.75,73,  304, 0.740, 2850, 4,  0,   0,   0,   0.55, 1.15],
    ["P",  "Putter",         "putter", 3,    70,  34,   0,   350, 0.70,  4500, 0,  0,   0,   0,   0.8,  0.6],
  ];

  // Tour delivery: attack angle (TrackMan tour averages; wedge & missing clubs estimated) and
  // loftDelta = dynamic − static loft, fitted to TrackMan launch angles by tools/calibrate-physics.js.
  const TOUR_DELIVERY = {
    D: { aa: -0.9, loftDelta: 1.35 }, "3W": { aa: -2.3, loftDelta: -2.73 }, "5W": { aa: -2.5, loftDelta: -5.2 }, "7W": { aa: -2.6, loftDelta: -6.4 },
    "3H": { aa: -2.7, loftDelta: -6.53 }, "4H": { aa: -2.8, loftDelta: -6.9 }, "5H": { aa: -2.9, loftDelta: -7.8 },
    "2i": { aa: -3.0, loftDelta: -4.67 }, "3i": { aa: -3.1, loftDelta: -5.4 }, "4i": { aa: -3.4, loftDelta: -6.7 }, "5i": { aa: -3.7, loftDelta: -8.24 },
    "6i": { aa: -4.1, loftDelta: -8.97 }, "7i": { aa: -4.3, loftDelta: -9.72 }, "8i": { aa: -4.5, loftDelta: -11.47 }, "9i": { aa: -4.7, loftDelta: -12.54 },
    PW: { aa: -5.0, loftDelta: -13.6 }, GW: { aa: -5.2, loftDelta: -14.43 }, SW: { aa: -5.4, loftDelta: -15.23 }, LW: { aa: -5.5, loftDelta: -16.43 }, XW: { aa: -5.6, loftDelta: -18.13 },   // estimates (no published tour data)
    P: { aa: 2, loftDelta: 0 },
  };

  /* Benchmarks — reference only (tests & reports compare against these; nothing is calibrated to carry).
   * tour: TrackMan PGA Tour averages, 2023 table. [clubMph, ballMph, launch°, spinRpm, apexYds, landDeg, carryYds]
   *       5W/hybrid ball speeds and spins as quoted by Golf Monthly; 3W ball speed estimated.
   * amateur: USGA "DI Golfer Performance Measurement" (2023 update) smash factors for recreational golfers
   *       (driver 1.43, 7-iron 1.37, PW 1.21) — the amateur profile is checked against those ratios. */
  const BENCH = {
    tour: {
      D: [115, 171, 10.4, 2545, 35, 37, 282], "3W": [110, 162, 9.3, 3663, 32, 43, 249], "5W": [106, 156, 9.7, 4322, 33, 47, 236],
      "3H": [102, 149, 10.2, 4587, 31, 47, 231], "3i": [100, 142, 10.3, 4404, 30, 46, 218], "4i": [98, 137, 10.8, 4782, 31, 48, 209],
      "5i": [96, 132, 11.9, 5280, 33, 50, 199], "6i": [94, 127, 14.0, 6204, 32, 49, 188], "7i": [92, 123, 16.1, 7124, 34, 50, 176],
      "8i": [89, 118, 17.8, 8078, 33, 50, 164], "9i": [87, 112, 20.0, 8793, 32, 51, 152], PW: [84, 104, 23.7, 9316, 32, 51, 142],
    },
    amateurSmash: { D: 1.43, "7i": 1.37, PW: 1.21 },
    estimated: ["2i", "7W", "4H", "5H", "GW", "SW", "LW", "XW"],
  };

  const TYPE_COLORS = { wood: "#4fa3e0", hybrid: "#9b7fe6", iron: "#e0b84f", wedge: "#e07a4f", putter: "#7fd39a" };
  const famOf = (c) => (c.id === "D" ? "driver" : c.type === "wood" ? "woods" : c.type === "hybrid" ? "hybrids" : c.type === "wedge" ? "wedges" : c.type === "putter" ? "putter" : "irons");

  const ClubSystem = {
    clubs: [],
    profileKey: "tour",
    profile: null,
    BAG, TOUR_DELIVERY, BENCH,
    typeColor: (t) => TYPE_COLORS[t] || "#fff",
    famOf,

    /** Build the bag for a profile and measure its stock numbers through the physics. */
    init(profileKey, overrides) {
      this.profileKey = Golf.CONFIG.profiles[profileKey] ? profileKey : "tour";
      this.profile = { ...Golf.CONFIG.profiles[this.profileKey], ...(overrides || {}) };
      const inBag = (id) => !this.bagIds || this.bagIds.includes(id) || id === "P";
      const sc = this.profile.speedScale || 1;
      this.clubs = BAG.filter(([id]) => inBag(id)).map(([id, name, type, loft, lie, length, mph, gram, cor, moi, cgD, cgY, bulge, roll, forgiveness, disp]) => ({
        id, name, type, loft, lie, length, forgiveness, dispersion: disp,
        clubSpeed: mph * sc,                                     // mph (reference speed × profile scale; speedPct applied per shot)
        head: { mass: gram / 1000, cor, moi, cgDepth: cgD, cgY, bulge, roll },
        putter: type === "putter",
        smash: null, stock: null,                                // measured from the physics (stock(), below)
      }));
      this.measureStock();
      return this.clubs;
    },

    /** A club object for any BAG id (even if it is not in the current 14), for equipment measurement. */
    template(id) {
      const c = this.byId(id); if (c) return c;
      const r = BAG.find((x) => x[0] === id); if (!r) return null;
      const [cid, name, type, loft, lie, length, mph, gram, cor, moi, cgD, cgY, bulge, roll, forgiveness, disp] = r;
      return { id: cid, name, type, loft, lie, length, forgiveness, dispersion: disp, clubSpeed: mph * ((this.profile && this.profile.speedScale) || 1), head: { mass: gram / 1000, cor, moi, cgDepth: cgD, cgY, bulge, roll }, putter: type === "putter" };
    },

    /** Delivery for a club with the current profile: { aa, loftDelta }. */
    deliveryFor(club) {
      const t = TOUR_DELIVERY[club.id] || { aa: -3, loftDelta: -5 }, p = this.profile || {}, f = famOf(club);
      return { aa: t.aa + ((p.aaAdj || {})[f] || 0), loftDelta: t.loftDelta + ((p.loftAdj || {})[f] || 0) };
    },

    /** Stock numbers: a centred, neutral, full swing in calm standard air on a flat fairway (what the bag screen shows). */
    measureStock() {
      if (!Golf.Shot || !Golf.Physics) return;
      const flat = Golf.Physics.FLAT;
      for (const c of this.clubs) {
        if (c.putter) continue;
        const { launch, factors } = Golf.Shot.computeLaunch({ club: c, lie: c.id === "D" ? "tee" : "fairway", type: "normal", shape: { curve: 0, height: 0, spin: 0 }, aim: 0,
          pos: { x: 0, y: 0, z: 0 }, hole: flat, deterministic: true, profile: this.profile, stock: true });
        const s = Golf.Physics.simulate(launch, flat, { rho: Golf.Physics.standardRho(), noWind: true, rng: () => 0.5 });
        c.smash = factors.smash;
        c.stock = { carry: s.carry, total: s.total, apex: s.apex, landAngle: s.landAngle, flightTime: s.flightTime, ballMph: launch.speed / Golf.MPH, launch: launch.launchDeg, spin: launch.spinRpm };
      }
    },
    calibrate() { this.measureStock(); },   // v23 name kept for callers

    /** Every club that can go in the bag (for the bag editor). */
    catalog() { return BAG.map(([id, name, type, loft]) => ({ id, name, type, loft })); },
    DEFAULT_BAG: ["D", "3W", "2i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "GW", "SW", "LW", "P"],
    bagIds: null,
    /** Choose the 14 clubs (putter always in). Re-measures. */
    setBag(ids) { this.bagIds = ids && ids.length ? ids.slice() : null; this.init(this.profileKey, this.profile); },

    byId(id) { return this.clubs.find((c) => c.id === id); },
    index(id) { return this.clubs.findIndex((c) => c.id === id); },

    /** Expected swing speed for this golfer (mph). */
    swingSpeed(club) { return club.clubSpeed * (this.profile.speedPct / 100); },

    /** Which shot types this club can play from this lie. */
    shotTypesFor(club, lie) {
      return Object.entries(Golf.SHOT_TYPES).filter(([k, t]) => {
        if (club.putter) return false;
        if (t.clubs && !t.clubs.includes(club.id)) return false;
        if (t.lies && !t.lies.includes(lie)) return false;
        if (t.liesByClub && t.liesByClub[club.id] && !t.liesByClub[club.id].includes(lie)) return false;
        return true;
      }).map(([k]) => k);
    },

    /** Shaping category used by CONFIG.shaping. */
    shapeClass(club) {
      if (club.type !== "iron") return club.type;
      const n = parseInt(club.id, 10);
      return n <= 5 ? "longIron" : n <= 7 ? "midIron" : "shortIron";
    },

    /**
     * How much the player may shape a shot with this club from this lie.
     * curve: max |draw/fade|; back: max backspin; top: max topspin (as a negative); height: max |trajectory|.
     * Workable heads (blades, tour grinds) widen the curve limit; game-improvement heads narrow it.
     */
    shapeLimits(club, lie) {
      const S = Golf.CONFIG.shaping, k = this.shapeClass(club), lf = S.lie[lie] ?? 0.6;
      let work = 1;
      try { const eq = Golf.Shot.equip ? Golf.Shot.equip(club) : null; if (eq) work = Golf.Equipment.build(club, eq, club.clubSpeed).workMul || 1; } catch (e) { /* */ }
      return {
        curve: Math.min(1, (S.curveByClub[k] ?? 0.5) * lf * work),
        back: (S.backByClub[k] ?? 0.5) * Math.min(1, lf + 0.1),
        top: -0.8 * Math.min(1, lf + 0.2),
        height: lie === "deep" || lie === "bunker" ? 0.6 : 1,
      };
    },

    trajectoryLabel(club) {
      if (club.putter) return "Roll";
      const a = club.stock ? club.stock.apex : 30;
      return a > 33 ? "High" : a > 27 ? "Mid-high" : a > 20 ? "Mid" : "Low";
    },
  };

  Golf.Clubs = ClubSystem;
})();
