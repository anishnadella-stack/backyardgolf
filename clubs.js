/* ============================================================================
 * GolfClubSystem — club specifications and distance calibration.
 *
 * Each club has physical strike characteristics (clubhead speed, loft, launch,
 * spin, forgiveness...). Carry distances are NOT applied to the ball directly:
 * at startup each club's smash factor is calibrated by running the real flight
 * simulation (clean strike, no wind, standard air) until its carry matches the
 * profile's target. After that, every shot's distance comes from the physics.
 *
 * Tour reference: TrackMan PGA Tour averages (2023): driver 115 mph / 282 carry,
 * 3W 249, 2i ~228, 5i 199, 7i 92 mph / 176, PW 142. Other clubs interpolated;
 * GW/SW/LW are estimates (TrackMan does not publish them).
 * ==========================================================================*/
(function () {
  const U = Golf.util;

  // id, name, type, loft°, lie°, length in, clubSpeed mph, launch°, spin rpm, forgiveness 0-1, dispersion (deg sd)
  const BAG = [
    ["D",  "Driver",         "wood",   10.5, 58,  45.5, 115, 10.4, 2550, 0.55, 1.6],
    ["3W", "3 Wood",         "wood",   15,   58,  43,   110, 9.3,  3650, 0.55, 1.5],
    ["5W", "5 Wood",         "wood",   18,   58.5,42,   106, 9.7,  4300, 0.62, 1.4],
    ["7W", "7 Wood",         "wood",   21,   59,  41.5, 103, 11.0, 4700, 0.66, 1.35],
    ["3H", "3 Hybrid",       "hybrid", 20,   59.5,40.5, 102, 11.6, 4600, 0.68, 1.3],
    ["4H", "4 Hybrid",       "hybrid", 22,   60,  40,   100, 12.4, 4750, 0.70, 1.3],
    ["5H", "5 Hybrid",       "hybrid", 25,   60.5,39.5, 98,  13.4, 5000, 0.72, 1.25],
    ["2i", "2 Iron",         "iron",   18,   59.5,39.5, 102, 11.2, 4500, 0.36, 1.35],
    ["3i", "3 Iron",         "iron",   21,   60,  39,   100, 12.6, 5100, 0.40, 1.3],
    ["4i", "4 Iron",         "iron",   23,   60.5,38.5, 98,  13.8, 5600, 0.45, 1.25],
    ["5i", "5 Iron",         "iron",   26,   61,  38,   96,  14.8, 5900, 0.50, 1.2],
    ["6i", "6 Iron",         "iron",   29.5, 61.5,37.5, 94,  16.4, 6200, 0.55, 1.15],
    ["7i", "7 Iron",         "iron",   33,   62,  37,   92,  17.9, 7100, 0.58, 1.1],
    ["8i", "8 Iron",         "iron",   37,   62.5,36.5, 89,  19.4, 8000, 0.60, 1.05],
    ["9i", "9 Iron",         "iron",   41,   63,  36,   87,  21.2, 8800, 0.62, 1.0],
    ["PW", "Pitching Wedge", "wedge",  45,   63.5,35.75,84,  23.7, 9300, 0.62, 1.0],
    ["GW", "Gap Wedge",      "wedge",  50,   64,  35.5, 82,  26.5, 9800, 0.62, 1.0],
    ["SW", "Sand Wedge",     "wedge",  56,   64,  35.25,79,  30.5, 10200,0.60, 1.05],
    ["LW", "Lob Wedge",      "wedge",  60,   64,  35,   76,  34.0, 10500,0.58, 1.1],
    ["XW", "64° Wedge",      "wedge",  64,   64,  34.75,73,  37.0, 10600,0.55, 1.15],
    ["P",  "Putter",         "putter", 3,    70,  34,   0,   2,    0,    0.8,  0.6],
  ];

  // Carry targets (yards) per profile.
  const CARRY = {
    tour:    { D: 282, "3W": 249, "5W": 236, "3H": 231, "4H": 222, "5H": 213, "7W": 224, "2i": 228, "3i": 218, "4i": 209, "5i": 199, "6i": 188, "7i": 176, "8i": 164, "9i": 152, PW: 142, GW: 126, SW: 108, LW: 90, XW: 76 },
    // Baseline amateur table from the design brief (4H/5H/2i interpolated).
    amateur: { D: 230, "3W": 215, "5W": 200, "3H": 190, "4H": 184, "5H": 177, "7W": 190, "2i": 192, "3i": 186, "4i": 180, "5i": 170, "6i": 160, "7i": 150, "8i": 140, "9i": 130, PW: 115, GW: 100, SW: 85, LW: 65, XW: 55 },
  };
  // Amateurs swing slower, launch a bit higher and spin a bit more.
  const AMATEUR_ADJ = { speed: 0.82, launchAdd: 1.2, spinMul: 1.08 };

  const TYPE_COLORS = { wood: "#4fa3e0", hybrid: "#9b7fe6", iron: "#e0b84f", wedge: "#e07a4f", putter: "#7fd39a" };

  const ClubSystem = {
    clubs: [],
    profileKey: "tour",
    profile: null,
    typeColor: (t) => TYPE_COLORS[t] || "#fff",

    /** Build the bag for a profile and calibrate it. */
    init(profileKey, overrides) {
      this.profileKey = profileKey;
      this.profile = { ...Golf.CONFIG.profiles[profileKey], ...(overrides || {}) };
      const table = CARRY[this.profile.carryTable];
      const am = this.profile.carryTable === "amateur";
      const inBag = (id) => !this.bagIds || this.bagIds.includes(id) || id === "P";
      this.clubs = BAG.filter(([id]) => inBag(id)).map(([id, name, type, loft, lie, length, mph, launch, spin, forgiveness, disp]) => ({
        id, name, type, loft, lie, length, forgiveness, dispersion: disp,
        clubSpeed: mph * (am ? AMATEUR_ADJ.speed : 1),       // mph
        launch: launch + (am && type !== "putter" ? AMATEUR_ADJ.launchAdd : 0),
        spin: spin * (am ? AMATEUR_ADJ.spinMul : 1),
        targetCarry: table[id] || 0,
        smash: 1.3,                                            // replaced by calibration
        putter: type === "putter",
        stock: null,                                           // {carry,total,apex,landAngle} after calibration
      }));
      this.calibrate();
      return this.clubs;
    },

    /** Solve each club's smash factor so a clean strike carries its target. */
    calibrate() {
      const P = Golf.Physics;
      for (const c of this.clubs) {
        if (c.putter) continue;
        let lo = 0.6, hi = 1.8;
        for (let i = 0; i < 26; i++) {
          const mid = (lo + hi) / 2;
          const carry = P.flatCarry(c.clubSpeed * Golf.MPH * mid, c.launch, c.spin);
          if (carry < c.targetCarry) lo = mid; else hi = mid;
        }
        c.smash = (lo + hi) / 2;
        c.stock = P.flatShot(c.clubSpeed * Golf.MPH * c.smash, c.launch, c.spin);
      }
    },

    /** Every club that can go in the bag (for the bag editor). */
    catalog() { return BAG.map(([id, name, type, loft]) => ({ id, name, type, loft })); },
    DEFAULT_BAG: ["D", "3W", "2i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "GW", "SW", "LW", "P"],
    bagIds: null,
    /** Choose the 14 clubs (putter always in). Re-calibrates. */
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
     */
    shapeLimits(club, lie) {
      const S = Golf.CONFIG.shaping, k = this.shapeClass(club), lf = S.lie[lie] ?? 0.6;
      return {
        curve: (S.curveByClub[k] ?? 0.5) * lf,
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
