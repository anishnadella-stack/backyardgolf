window.Golf = window.Golf || {}; Golf.VERSION = 36;   // bump on every push — shown on the home screen
/* ============================================================================
 * CONFIG — every tunable number lives here. Nothing in the physics, shot or
 * course code hard-codes distances; change values here and reload.
 *
 * Units: world positions are YARDS (x = right, y = toward the tee / down the
 * minimap, z = up). Physics internally uses SI (m, m/s, rad/s).
 * ==========================================================================*/
window.Golf = window.Golf || {};

Golf.YD = 0.9144;            // meters per yard
Golf.MPH = 0.44704;          // m/s per mph
Golf.RPM = Math.PI / 30;     // rad/s per rpm

Golf.CONFIG = {
  physics: {
    g: 9.81,                  // m/s^2
    ballMass: 0.04593,        // kg (USGA max)
    ballRadius: 0.02134,      // m
    flightDt: 1 / 240,        // s — RK2 (midpoint) step while airborne; previews use the SAME step
    rollDt: 1 / 240,          // s — integration step on the ground (previews use the same)
    // ---- Aerodynamics (v24). S = spin ratio rω/|v_rel|, Re = ρ|v_rel|d/μ.
    // Functional forms follow golf-ball wind-tunnel work (Bearman & Harvey 1976; Smits & Smith 1994):
    //   Cd = cdA + cdS·S + drag-crisis bump below Re ≈ 7e4;  Cl = clA·S^clP (no lift without spin).
    // The coefficients were then fitted ONCE, globally, to TrackMan tour averages (D … PW) by
    // tools/calibrate-physics.js — no per-club distance targets are used at run time.
    cdA: 0.1925, cdS: 0.5, cdSat: 0.5748, cdRe: 0.01006, cdSub: 0.2498, reCrit: 69750, crisisS: 2.113, reWidth: 9e3,
    clA: 0.9147, clP: 0.7411, clMax: 0.3592,
    spinDecayK: 0.00001006,      // dω/dt = −k·ω·|v|/r  (Smits & Smith form)
    airViscosity: null,       // null = from temperature (Sutherland)
    windRefHeight: 10,        // m — wind speed is specified at this height
    windShear: 0.2,           // power-law exponent (wind weaker near the ground)
    // Bouncing / rolling
    rollThreshold: 0.9,       // m/s — normal speed below which the ball stops hopping and rolls
    slideMu: 0.32,            // sliding friction coefficient (spin vs. turf while skidding); × surface.slide
    spinAbsorb: 0.7,          // fraction of backspin that survives into the skid (turf absorbs the rest)
    maxBounces: 40,           // safety: after this many contacts the ball is forced to roll
    maxSimTime: 45,           // s
    cupRadius: 0.054,         // m (4.25 in diameter)
    cupCaptureSpeed: 1.31,    // m/s — max dead-center speed that still drops (Holmes 1991)
    treeDamping: 0.3,         // fraction of speed kept after clipping a tree
    plugChance: 0.3, 
    // speed-dependent turf drag (m/s² per (m/s)² above 2.2 m/s): a fast ball hops and skids through the grass blades.
    // Zero effect at putting/stimp speeds, so green-speed calibration is unchanged.
    turfDragV: { green: 0.06, fringe: 0.07, fairway: 0.045, tee: 0.045, firstCut: 0.07, rough: 0.12, deep: 0.2, bunker: 0.3, oob: 0.12 },         // bunker: chance a steep, fast landing plugs (scaled by steepness, wet sand)
  },

  /* Club–ball impact (js/impact.js). Fitted constants are marked [fit] (tools/calibrate-physics.js). */
  impact: {
    corRefSpeed: 48,          // m/s normal impact speed at which head.cor applies
    corSlope: 0.003934,        // [fit] COR gained per m/s slower normal impact (ball property)
    compressionK: 0.00025,    // COR per compression point, signed by impact speed (firm balls at speed, soft at low speed)
    corOff: 0.12,             // relative COR loss at 20 mm off the face's hot spot (face flex is concentrated in the middle)
    corLowK: 1.5, corHighK: 0.6,   // v25: COR-loss weighting below / above the hot spot (low strikes lose more)
    pitchTwist: 0.1,          // v25: share of the head's pitch rotation that acts while the ball is on the face (was 0.25)
    pitchMoiWood: 0.75,       // v25: vertical/horizontal MOI ratio of wood heads (modern "10K" drivers: ~4,000 vertical with ~5,500 heel–toe)
    gearEffV: 1.4,            // v25: vertical gear-effect scale (calibrated so ±10 mm on a driver face moves spin ~300–600 rpm, launch ~2°)
    hotYWood: 5,              // v25: woods' hot spot sits this far (mm) above the projected CG — variable-thickness faces are tuned where good players strike
    faceMu: 0.45,             // clean face–ball friction coefficient
    etaA: 0.4998, etaB: 1.393, etaC: -0.5458,   // [fit] spin efficiency η(δ) = A + B(δ/30) + C(δ/30)²
    gearEff: 1,            // [fit] fraction of the ideal gear-effect spin
    massMul: 1.05,            // [fit] effective head mass ÷ head mass (shaft and hands add a little effective mass at impact)
    corWoodAdj: 0.03199,         // [fit] COR offset for wood faces vs the table (impact COR with a ball in play ≠ the pendulum test value)
    corIronAdj: -0.08471,         // [fit] COR offset for iron/wedge faces vs the table (thick steel faces vs thin titanium/maraging wood faces)
    contactTime: 0.00045,     // s — the ball is on the face ~0.45 ms (head twist during contact)
    turfDrag: 0.022,          // fraction of club speed lost per mm of turf taken before the ball
    thinY: -13,               // mm below the sweet spot: leading-edge contact (thin/bladed) begins
  },
  environment: {
    tempF: 75,
    altitudeFt: 500,
    gustiness: 0.18,          // gust amplitude as a fraction of wind speed
  },

  swing: {
    mode: "stick",            // drag back / push through (the only swing input)
    backswingPx: 0.32,        // fraction of screen height for a 100% backswing (bigger = slower meter)
    meterSeconds: 1.35,       // classic meter: seconds for the power bar to fill
    commitFrac: 0.3,          // releasing the mouse after this much of the downswing still hits the ball
    maxBackswingTime: 1.3,    // seconds — a full-swing backswing slower than this is cancelled
    puttStallTime: 2.5,       // putting: cancelled only if the stroke stops progressing this long…
    puttMaxBackTime: 6,       // …or the take-back drags on past this
    maxOverswing: 1.08,
    // Downswing tempo window (seconds from top of backswing to impact)
    tempoFast: 0.10,
    tempoIdealLo: 0.13,
    tempoIdealHi: 0.36,
    tempoSlow: 0.70,
    puttTempoScale: 2.2,      // putting strokes may be slower
    pathTolerance: 0.06,      // rad of sideways drift that still counts as "straight"
    pathMax: 0.40,            // rad of drift that counts as a maximum miss
  },

  // Golfer profiles. Distances are NOT set here: they emerge from club speed, delivery and strike.
  //   speedScale : club speed vs the tour reference speeds in clubs.js
  //   strikeSd   : strike-location spread on the face (mm, 1 sd) for a good swing
  //   lowSd      : low-point (thin/fat) spread (mm, 1 sd)
  //   aaAdj/loftAdj: attack-angle and dynamic-loft offsets vs the tour delivery (degrees, by club family)
  //   bench      : which benchmark table the tests compare against (reference only)
  profiles: {
    tour:    { name: "Tour Pro", bench: "tour", speedPct: 100, speedScale: 1, consistency: 0.85, forgiveness: 0.6, strikeSd: 3.2, lowSd: 1.6, teeY: 4.5, turfWoodY: -1.773,
               aaAdj: {}, loftAdj: {} },
    amateur: { name: "Amateur (10 hcp)", bench: "amateur", speedPct: 100, speedScale: 0.82, consistency: 0.55, forgiveness: 0.4, strikeSd: 9.5, lowSd: 2.4, teeY: 0.5, turfWoodY: -4.5,
               aaAdj: { driver: -0.6, woods: 0.6, hybrids: 1.2, irons: 1.6, wedges: 1.8 },          // shallower with irons, a touch down on the driver
               loftAdj: { driver: 1.2, woods: 1.5, hybrids: 1.2, irons: 0.2, wedges: 0.6 } },      // v25: amateurs lean irons less than tour players but GI-style lofts are stronger, net ≈ +0.2° (USGA smash data)
  },

  // Shot shaping limits. Max |curve| and max backspin you can dial in, by club and lie.
  shaping: {
    curveByClub: { wood: 1.0, hybrid: 0.95, longIron: 0.88, midIron: 0.82, shortIron: 0.75, wedge: 0.62, putter: 0 },
    backByClub:  { wood: 0.35, hybrid: 0.45, longIron: 0.75, midIron: 0.9, shortIron: 0.9, wedge: 1.0, putter: 0 },
    spinBackClasses: ["shortIron", "wedge"],   // only these can actually pull the ball back
    lie: { tee: 1, fairway: 1, firstCut: 0.85, fringe: 0.8, green: 1, rough: 0.55, deep: 0.3, bunker: 0.4, oob: 0.55 },
    // Irons & wedges only spin BACK when backspin is dialed past this value; the
    // amount of pull-back scales with how far past it you go.
    spinBackThreshold: 0.45,
  },

  units: "imperial",          // "imperial" (yds/ft/mph) or "metric" (m/m/kph)
};

/* Surfaces. lie.* modify the strike FROM this surface; the rest govern a ball
 * LANDING on / rolling across it (Penner bounce model):
 *   crater   : how much the landing "digs in" (tilts the impact plane; soft = more check)
 *   eMul     : restitution multiplier (firm fairways bounce more than soft greens)
 *   mu       : impact friction (turf grip on the spinning ball)
 *   grassDrag: extra loss of along-ground speed per bounce (long grass, sand)
 *   maxBack  : max speed (m/s) a spinning ball can pull back on this surface
 *   rollRes  : rolling resistance deceleration, m/s^2 (green 0.52 ≈ stimp 11)
 *   lie.speed: ball-speed multiplier, lie.spin: spin multiplier,
 *   lie.launch: extra launch degrees, lie.disp: extra face scatter (deg sd)
 */
Golf.SURFACES = {   // v25: fairway/tee crater 0.62 — Penner's crater law (crater 1.0) was measured on receptive greens; firmer, tighter-mown
  // fairways dent less, so a short iron keeps some forward speed and releases a few yards instead of stopping dead.
  // slide: × physics.slideMu while skidding; mu: impact friction; lie.mu: face–ball friction from this lie (grass between face and ball)
  tee:      { name: "Tee Box", slide: 1,    maxBack: 1.2, crater: 0.62, eMul: 0.78, mu: 0.38, grassDrag: 0.06, rollRes: 3.0, lie: { mu: 1, speed: 1.00, spin: 1.00, launch: 0,   disp: 0.0 } },
  fairway:  { name: "Fairway", slide: 1,    maxBack: 1.3, crater: 0.62, eMul: 0.78, mu: 0.38, grassDrag: 0.06, rollRes: 3.0, lie: { mu: 1, speed: 1.00, spin: 1.00, launch: 0,   disp: 0.0 } },
  firstCut: { name: "First Cut", slide: 1.2,  maxBack: 0.6, crater: 0.85, eMul: 1.20, mu: 0.36, grassDrag: 0.15, rollRes: 2.0,  lie: { mu: 0.42, speed: 0.98, spin: 0.88, launch: 0.3, disp: 0.3 } },
  fringe:   { name: "Fringe", slide: 0.8,     maxBack: 1.6, crater: 0.90, eMul: 1.10, mu: 0.40, grassDrag: 0.05, rollRes: 1.0,  lie: { mu: 0.75, speed: 0.98, spin: 0.95, launch: 0,   disp: 0.2 } },
  green:    { name: "Green", slide: 0.62,      maxBack: 1.75, crater: 1.0, eMul: 0.87, mu: 0.37, grassDrag: 0.00, rollRes: 0.52, lie: { mu: 1, speed: 1.00, spin: 1.00, launch: 0,   disp: 0.0 } },
  rough:    { name: "Rough", slide: 1.8,      maxBack: 0.2, crater: 1.20, eMul: 0.75, mu: 0.30, grassDrag: 0.40, rollRes: 3.6,  lie: { mu: 0.17, speed: 0.93, spin: 0.7, launch: 1.2, disp: 1.2 } },
  deep:     { name: "Deep Rough", slide: 2.2, maxBack: 0.05, crater: 1.40, eMul: 0.50, mu: 0.25, grassDrag: 0.70, rollRes: 7.0,  lie: { mu: 0.11, speed: 0.82, spin: 0.55, launch: 3.0, disp: 2.4 } },
  bunker:   { name: "Bunker", slide: 3,     maxBack: 0.0, crater: 2.00, eMul: 0.25, mu: 0.50, grassDrag: 0.85, rollRes: 14,   lie: { mu: 0.7, speed: 0.92, spin: 0.82, launch: 0.5, disp: 1.8 } },
  water:    { name: "Water" },
  oob:      { name: "Out of Bounds", slide: 1.8, maxBack: 0.2, crater: 1.2, eMul: 0.75, mu: 0.3, grassDrag: 0.4, rollRes: 3.6, lie: { mu: 0.17, speed: 0.9, spin: 0.55, launch: 1, disp: 1.2 } },
};

/* Shot types (v24): each one is a change of DELIVERY — the impact model and the
 * aerodynamics decide what the ball does. No launch/spin/roll multipliers.
 *   speed : club-speed multiplier (shorter / softer swing)
 *   dLoft : dynamic loft change (° — ball back / hands forward = negative; open face = positive)
 *   dAA   : attack angle change (° — steeper = negative)
 *   fatMm : intended turf/sand contact before the ball (splash)
 *   clubs / lies / liesByClub: availability. bite: ground "check" behaviour on landing (spinner)
 */
// Club-speed kept through the rough, by loft [driver-loft (10°), sand-wedge-loft (56°)] at 2.5" rough.
// Grass wraps the hosel and slows long, flat-faced clubs most; scaled by √(rough height / 2.5").
Golf.CONFIG.roughByLoft = { rough: [0.74, 0.97], deep: [0.52, 0.9] };

Golf.SHOT_TYPES = {
  normal:  { name: "Normal",  desc: "Full swing.", speed: 1.00, dLoft: 0, dAA: 0, clubs: null },
  punch:   { name: "Punch",   desc: "Ball back, hands forward. Low, under the wind, runs out.", speed: 0.86, dLoft: -9, dAA: -2.5, clubs: ["3H","4H","5H","2i","3i","4i","5i","6i","7i","8i","9i","PW"] },
  pitch:   { name: "Pitch",   desc: "Three-quarter wedge. Controlled distance, good spin.", speed: 0.74, dLoft: 2, dAA: -0.5, clubs: ["9i","PW","GW","SW","LW","XW"] },
  chip:    { name: "Chip",    desc: "Short and low. Lands and releases like a putt.", speed: 0.42, dLoft: -9, dAA: -1, clubs: ["6i","7i","8i","9i","PW","GW","SW","LW","XW"] },
  flop:    { name: "Flop",    desc: "Open face, sky-high, lands softly and stops dead.", speed: 0.78, dLoft: 17, dAA: 1.5, openFace: true, clubs: ["SW","LW","XW"] },
  spinner: { name: "Spinner", desc: "Low, zippy wedge: skips once or twice and stops. Needs a clean lie; from the rough it usually comes out hot with no spin.", speed: 0.84, dLoft: -9, dAA: -3.5, clubs: ["GW","SW","LW","XW"], lies: ["tee","fairway","fringe","firstCut","rough","deep"], bite: 1.5 },
  stinger: { name: "Stinger", desc: "Delofted, low and boring. Stays under the wind and runs out.", speed: 0.95, dLoft: -3, dAA: -2.5, clubs: ["D","2i"], lies: ["tee","fairway","firstCut","fringe"], liesByClub: { D: ["tee"] } },
  splash:  { name: "Splash",  desc: "Bunker technique: hit the sand behind the ball.", speed: 0.96, dLoft: 10, dAA: -3, fatMm: 12, sandShot: true, openFace: true, clubs: ["GW","SW","LW","XW"], ignoreLie: "bunker" },   // playable from any lie; only suggested in bunkers
};

Golf.fmt = {
  dist(yd) { return Golf.CONFIG.units === "metric" ? `${Math.round(yd * Golf.YD)} m` : `${Math.round(yd)} yds`; },
  distShort(yd) { return Golf.CONFIG.units === "metric" ? `${Math.round(yd * Golf.YD)}` : `${Math.round(yd)}`; },
  unit() { return Golf.CONFIG.units === "metric" ? "M" : "YDS"; },
  small(yd) { // feet (or meters) for short distances
    return Golf.CONFIG.units === "metric" ? `${(yd * Golf.YD).toFixed(1)} m` : `${Math.round(yd * 3)} ft`;
  },
  elev(yd) {
    const s = yd >= 0 ? "▲" : "▼";
    return Golf.CONFIG.units === "metric" ? `${s} ${Math.abs(yd * Golf.YD).toFixed(1)} m` : `${s} ${Math.abs(Math.round(yd * 3))} ft`;
  },
  wind(mph) { return Golf.CONFIG.units === "metric" ? `${Math.round(mph * 1.609)} km/h` : `${Math.round(mph)} mph`; },
  speed(ms) { return Golf.CONFIG.units === "metric" ? `${Math.round(ms * 3.6)} km/h` : `${Math.round(ms / Golf.MPH)} mph`; },
};

Golf.util = {
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  smooth: (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); },
  dist2: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
  mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; },
  gaussFrom(rng) { let u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); },
};
