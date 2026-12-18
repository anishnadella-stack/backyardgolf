window.Golf = window.Golf || {}; Golf.VERSION = 23;   // bump on every push — shown on the home screen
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
    flightDt: 1 / 400,        // s — integration step while airborne
    rollDt: 1 / 240,          // s — integration step on the ground
    // Aerodynamics. S = spin factor = r*omega / airspeed.
    // Fitted to TrackMan tour averages (smash, apex, landing angle) for D / 7i / PW.
    cd0: 0.20,                // base drag coefficient (dimpled ball, supercritical)
    cdSpin: 0.35,             // extra drag per unit spin factor
    clBase: 0.10,             // lift coefficient at zero spin factor
    clSlope: 0.80,            // lift coefficient per unit spin factor (Magnus)
    clMax: 0.30,
    spinDecayTau: 24,         // s — spin e-folding time in flight
    windRefHeight: 10,        // m — wind speed is specified at this height
    windShear: 0.2,           // power-law exponent (wind weaker near the ground)
    // Bouncing / rolling
    rollThreshold: 0.9,       // m/s — normal speed below which the ball stops hopping and rolls
    slideMu: 0.32,            // sliding friction coefficient (spin vs. turf while skidding)
    spinAbsorb: 0.7,          // fraction of backspin that survives into the skid (turf absorbs the rest)
    maxSimTime: 45,           // s
    cupRadius: 0.054,         // m (4.25 in diameter)
    cupCaptureSpeed: 1.31,    // m/s — max dead-center speed that still drops (Holmes 1991)
    treeDamping: 0.3,         // fraction of speed kept after clipping a tree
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

  // Golfer profiles. "carryTable" picks the calibration targets in clubs.js.
  profiles: {
    tour:    { name: "Tour Pro",     carryTable: "tour",    speedPct: 100, consistency: 0.85, forgiveness: 0.6 },
    amateur: { name: "Amateur (10 hcp)", carryTable: "amateur", speedPct: 100, consistency: 0.55, forgiveness: 0.4 },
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
Golf.SURFACES = {
  tee:      { name: "Tee Box",    maxBack: 1.2, crater: 1.0, eMul: 0.78, mu: 0.38, grassDrag: 0.06, rollRes: 3.0, lie: { speed: 1.00, spin: 1.00, launch: 0,   disp: 0.0 } },
  fairway:  { name: "Fairway",    maxBack: 1.3, crater: 1.0, eMul: 0.78, mu: 0.38, grassDrag: 0.06, rollRes: 3.0, lie: { speed: 1.00, spin: 1.00, launch: 0,   disp: 0.0 } },
  firstCut: { name: "First Cut",  maxBack: 0.6, crater: 0.85, eMul: 1.20, mu: 0.36, grassDrag: 0.15, rollRes: 2.0,  lie: { speed: 0.98, spin: 0.88, launch: 0.3, disp: 0.3 } },
  fringe:   { name: "Fringe",     maxBack: 1.6, crater: 0.90, eMul: 1.10, mu: 0.40, grassDrag: 0.05, rollRes: 1.0,  lie: { speed: 0.98, spin: 0.95, launch: 0,   disp: 0.2 } },
  green:    { name: "Green",      maxBack: 1.75, crater: 1.0, eMul: 0.87, mu: 0.37, grassDrag: 0.00, rollRes: 0.52, lie: { speed: 1.00, spin: 1.00, launch: 0,   disp: 0.0 } },
  rough:    { name: "Rough",      maxBack: 0.2, crater: 1.20, eMul: 0.75, mu: 0.30, grassDrag: 0.40, rollRes: 3.6,  lie: { speed: 0.93, spin: 0.7, launch: 1.2, disp: 1.2 } },
  deep:     { name: "Deep Rough", maxBack: 0.05, crater: 1.40, eMul: 0.50, mu: 0.25, grassDrag: 0.70, rollRes: 7.0,  lie: { speed: 0.82, spin: 0.55, launch: 3.0, disp: 2.4 } },
  bunker:   { name: "Bunker",     maxBack: 0.0, crater: 2.00, eMul: 0.25, mu: 0.50, grassDrag: 0.85, rollRes: 14,   lie: { speed: 0.92, spin: 0.82, launch: 0.5, disp: 1.8 } },
  water:    { name: "Water" },
  oob:      { name: "Out of Bounds", maxBack: 0.2, crater: 1.2, eMul: 0.75, mu: 0.3, grassDrag: 0.4, rollRes: 3.6, lie: { speed: 0.9, spin: 0.55, launch: 1, disp: 1.2 } },
};

/* Shot types. They change real launch conditions (speed, launch, spin) —
 * the physics decides the result.
 *   speed   : ball-speed multiplier (shorter swing)
 *   launch  : launch angle multiplier, launchAdd: extra degrees
 *   spin    : spin multiplier
 *   clubs   : which club ids can play it (null = all except putter)
 *   lies    : restrict to these lies (null = any)
 *   ignoreLie: the technique already accounts for this lie (splash: bunker only)
 */
// Ball-speed multiplier out of the rough by loft: [driver-loft (10°), sand-wedge-loft (56°)].
// Short clubs cut through the grass; long clubs and woods get grabbed. Curve favours the short clubs.
Golf.CONFIG.roughByLoft = { rough: [0.70, 0.95], deep: [0.46, 0.85] };

Golf.SHOT_TYPES = {
  normal:  { name: "Normal",  desc: "Full swing.",                                            speed: 1.00, launch: 1.00, launchAdd: 0,  spin: 1.00, clubs: null },
  punch:   { name: "Punch",   desc: "Ball back, hands forward. Low, under the wind, runs out.", speed: 0.84, launch: 0.55, launchAdd: 0,  spin: 0.70, clubs: ["3H","4H","5H","2i","3i","4i","5i","6i","7i","8i","9i","PW"] },
  pitch:   { name: "Pitch",   desc: "Three-quarter wedge. Controlled distance, good spin.",   speed: 0.72, launch: 1.08, launchAdd: 0,  spin: 1.0, roll: 1.2, clubs: ["9i","PW","GW","SW","LW","XW"] },
  chip:    { name: "Chip",    desc: "Short and low. Lands and releases like a putt.",          speed: 0.42, launch: 0.75, launchAdd: 0,  spin: 0.7, roll: 1.2, clubs: ["6i","7i","8i","9i","PW","GW","SW","LW","XW"] },
  flop:    { name: "Flop",    desc: "Open face, sky-high, lands softly and stops dead.",        speed: 0.58, launch: 1.0,  launchAdd: 18, spin: 0.55, clubs: ["SW","LW","XW"] },
  spinner: { name: "Spinner", desc: "Low, zippy wedge: skips once or twice and stops. Needs a clean lie; from the rough it usually comes out hot with no spin.", speed: 0.86, launch: 0.70, launchAdd: 0, spin: 1.45, clubs: ["GW","SW","LW","XW"], lies: ["tee","fairway","fringe","firstCut","rough","deep"], bite: 1.5 },   // gap wedge is the strongest club that can spin it
  stinger: { name: "Stinger", desc: "Delofted, low and boring. Stays under the wind and runs out.", speed: 0.95, launch: 0.52, launchAdd: 0, spin: 1.12, clubs: ["D","2i"], lies: ["tee","fairway","firstCut","fringe"], liesByClub: { D: ["tee"] }, roll: 2.6, rollByClub: { D: 1.25 } },
  splash:  { name: "Splash",  desc: "Bunker technique: hit the sand behind the ball.",        speed: 0.62, launch: 1.25, launchAdd: 0,  spin: 0.70, clubs: ["GW","SW","LW","XW"], ignoreLie: "bunker" },   // playable from any lie; only suggested in bunkers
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
