/* ============================================================================
 * ShotCalculationSystem — converts (club, swing result, lie, shot type, shot
 * shape, aim) into physical launch conditions: ball speed, launch angle,
 * start direction, spin rate and spin-axis tilt. Also provides predictions:
 * a deterministic "stock" landing for the aim marker, a Monte-Carlo dispersion
 * zone, and the power needed to carry a target.
 *
 * Shape (player settings):
 *   shape.curve  -1 (draw) .. +1 (fade)   → spin-axis tilt
 *   shape.height -1 (low)  .. +1 (high)   → launch / spin
 *   shape.spin   -1 (less/top) .. +1 (more backspin)
 * Swing result (SwingSystem): { power, tempoErr, pathErr, quality, overswing }
 * ==========================================================================*/
(function () {
  const U = Golf.util;

  const NEUTRAL_SWING = { power: 1, tempoErr: 0, pathErr: 0, quality: 1, overswing: 0 };

  /**
   * ctx: { club, lie, type, shape, aim, pos, swing, rng, deterministic, profile }
   * returns { launch, factors }
   */
  function computeLaunch(ctx) {
    const { club, shape } = ctx;
    const sw = ctx.swing || NEUTRAL_SWING;
    const rng = ctx.rng || Math.random;
    const gauss = () => (ctx.deterministic ? 0 : U.gaussFrom(rng));
    const profile = ctx.profile || Golf.Clubs.profile;
    const T = Golf.SHOT_TYPES[ctx.type] || Golf.SHOT_TYPES.normal;
    const surf = Golf.SURFACES[ctx.lie] || Golf.SURFACES.fairway;
    const ign = T.ignoreLie && (T.ignoreLie === true || T.ignoreLie === ctx.lie);
    const lie = ign ? { speed: 1, spin: 1, launch: 0, disp: 0.5 } : (surf.lie || Golf.SURFACES.fairway.lie);
    const q = U.clamp(sw.quality, 0, 1);
    const consistency = profile.consistency ?? 0.8;
    const forgiveness = (club.forgiveness + (profile.forgiveness ?? 0.5)) / 2;

    // clubhead speed from power (slight sub-linearity keeps partial swings controllable)
    const power = U.clamp(sw.power, 0.02, Golf.CONFIG.swing.maxOverswing);
    const clubSpeed = club.clubSpeed * (profile.speedPct / 100) * Math.pow(power, 0.95); // mph
    // contact: poor strikes lose smash; forgiving clubs lose less
    const missHit = (1 - q) * (1 - 0.5 * forgiveness);
    // strike-to-strike speed variation (bigger for poor strikes and less consistent golfers)
    const speedSd = (0.015 + 0.04 * (1 - q)) * (1.4 - consistency);
    const smash = club.smash * (1 - 0.11 * missHit) * (1 + gauss() * speedSd);
    // fairway bunkers punish long clubs more (harder to pick clean)
    // rough: short irons and wedges cut through the grass; long clubs and woods get grabbed
    //   (carry kept from deep rough: SW ~80%, 7i ~70%, 5W ~40%, driver ~30%; hybrids a bit better)
    const roughK = Golf.CONFIG.roughByLoft[ctx.lie];
    const lieSpeed = ign ? lie.speed
      : roughK ? (U.lerp(roughK[0], roughK[1], Math.pow(U.clamp((club.loft - 10) / 46, 0, 1), 0.6)) + (club.type === "hybrid" ? 0.04 : 0)) * (1 - (ctx.hole && ctx.hole.roughSeverity || 0)) * (Golf.Env.wx().roughGrab || 1)
      : ctx.lie === "bunker" ? lie.speed - Math.max(0, 30 - club.loft) * 0.007 : lie.speed;
    const M = Golf.Shot.mods ? Golf.Shot.mods(club) : null;                 // career: attributes, equipment, pressure
    let speed = clubSpeed * smash * lieSpeed * T.speed * Golf.MPH * (M ? M.speed : 1);          // m/s
    speed *= 1 - 0.06 * Math.max(0, sw.tempoErr) + 0.015 * Math.max(0, -sw.tempoErr); // slow = decelerating, fast = a touch more speed

    // launch: club launch × type, plus shape height, lie, strike
    // backspin climbs a touch higher, topspin flies lower; a fade launches a little higher, a draw lower
    let launch = club.launch * T.launch + T.launchAdd + shape.height * 3.2 + lie.launch
      + (shape.spin >= 0 ? 0.9 : 3.0) * shape.spin + shape.curve * 0.8;
    // game feel (as in 2K): backspin carries a bit further, topspin carries shorter and runs out
    speed *= shape.spin >= 0 ? 1 + 0.06 * shape.spin : 1 + 0.07 * shape.spin;
    launch += (power - 1) * -1.5;                 // partial swings launch slightly higher
    launch += sw.tempoErr * -1.0 + gauss() * 0.6 * (1.2 - q);
    launch = U.clamp(launch, 1, 62);
    // driver off the deck: no tee, so it comes out low with very little spin. Flush = ~250 carry and runs to ~300;
    // anything less than a great strike tends to get topped.
    const offDeck = club.id === "D" && ctx.lie !== "tee";
    if (offDeck) {
      launch -= 3.5; speed *= 0.965;
      if (!ctx.deterministic && q < 0.85 && rng() < (0.85 - q) * 2.2) { speed *= 0.72; launch = 3 + rng() * 3; }
    }

    // sloping lies. NOT planned for: predictions pass ignoreSlope, the player has to allow for it.
    //  uphill: adds loft (higher, more spin, shorter) and pulls it left; downhill: delofts, lower, less spin, pushes right
    //  ball above the feet: face points left -> pull/draw; below the feet: face points right -> push/fade (and thinner)
    const hand = ctx.lefty ? -1 : 1;     // a left-hander's swing is the mirror image
    // teeing grounds are level: the terrain slope under a tee box (elevated / downhill tees) never affects the strike
    const sl = ctx.ignoreSlope || ctx.lie === "tee" ? { alongDeg: 0, sideDeg: 0 } : lieSlope(ctx.hole, ctx.pos, ctx.aim);
    sl.sideDeg *= hand;                 // 'ball above the feet' depends on which side you stand
    launch = U.clamp(launch + sl.alongDeg * 0.85, 1, 64);
    const loftR = Math.max(4, club.loft) * Math.PI / 180;
    // sidehill effect by club: full for long clubs, much less for wedges, tiny for chips/pitches (short, controlled swings)
    const slopeK = (club.type === "wedge" ? 0.35 : club.loft >= 34 ? 0.6 : club.loft >= 26 ? 0.85 : 1) * (ctx.type === "chip" ? 0.25 : ctx.type === "pitch" || ctx.type === "flop" || ctx.type === "splash" ? 0.45 : 1);
    const slopeFace = (-Math.atan(Math.tan(Math.min(loftR, 0.6)) * Math.sin(sl.sideDeg * Math.PI / 180)) * 180 / Math.PI * 0.85 - sl.alongDeg * 0.08) * slopeK;
    const slopeTilt = (-sl.sideDeg * 0.8 - sl.alongDeg * 0.15) * slopeK;
    speed *= 1 - Math.abs(sl.sideDeg) * (sl.sideDeg < 0 ? 0.005 : 0.003) - Math.max(0, sl.alongDeg) * 0.004 - Math.max(0, -sl.alongDeg) * 0.003;
    // spin: scales with speed actually delivered, type, lie, shape
    const speedRatio = clubSpeed / club.clubSpeed;
    // backspin setting: up to +60% spin; topspin setting (negative) removes up to ~20%
    // high-lofted wedges keep most of their spin on partial swings (a crisp half-wedge still zips)
    const spinRatio = club.loft >= 50 ? Math.pow(speedRatio, 0.35) : speedRatio;
    // backspin setting: more spin (and lift -> more carry); topspin: less spin, lower, shorter carry, more run.
    // a fade adds spin (steeper, higher), a draw takes it off (lower, more run)
    const wetLie = !ign && (Golf.Env.wx().wetLieSpin || 1) < 1 && ["rough", "deep", "firstCut"].includes(ctx.lie) ? Golf.Env.wx().wetLieSpin : 1;   // wet grass between face and ball: flyers
    let spin = club.spin * spinRatio * T.spin * lie.spin * wetLie * (shape.spin >= 0 ? 1 + 0.45 * shape.spin : 1 + 0.3 * shape.spin) * (1 + 0.08 * shape.height) * (1 + 0.12 * shape.curve);
    if (M) {
      spin *= M.spin;
      // under pressure a spin shot can come off "spinless" (a flier / no bite)
      if (!ctx.deterministic && M.spinless && (shape.spin > 0.25 || ctx.type === "flop" || club.loft >= 46) && rng() < M.spinless) { spin *= 0.45; ctx._spinless = true; }
    }
    if (offDeck) spin *= 0.8;
    spin *= 1 - 0.25 * missHit;                   // thin/heel strikes spin less
    spin *= 1 + gauss() * 0.05 * (1.2 - consistency);
    // grass/sand between ball and face reduces spin, but a struck ball keeps a floor of spin
    spin = Math.max(300, spin, club.spin * speedRatio * T.spin * 0.45);
    spin *= 1 + sl.alongDeg * 0.02;
    // spinner from a bad lie: grass gets between face and ball — usually a no-spin flier, sometimes it still checks
    let bite = club.loft >= 54 ? 1.6 : club.loft >= 50 ? 1.25 : 1;
    if (T.bite) {
      const clean = ["tee", "fairway", "fringe"].includes(ctx.lie) ? 1 : ctx.lie === "firstCut" ? 0.7 : ctx.lie === "rough" ? 0.2 : 0.08;
      const grips = ctx.deterministic ? clean >= 0.5 : rng() < clean;
      if (grips) { bite = Math.max(bite, 1) * T.bite; ctx._spinnerGrip = true; }
      else { spin *= 0.8; bite = 0.85; launch += 2; }
    }

    // splash out of sand: only a perfect strike is sure to grip; otherwise a coin flip whether sand kills the spin
    if (ctx.type === "splash" && ctx.lie === "bunker" && !ctx.deterministic && sw.grade !== "Perfect" && rng() < 0.5) {
      spin *= 0.4; bite = Math.min(bite, 0.9);
    }

    // direction: face error + path error; curvature from shape + path relative to face
    const faceSd = (club.dispersion * (1.15 - consistency) + lie.disp) * (1.25 - q) * (1 - 0.35 * forgiveness) * (M ? M.disp : 1);
    const missF = { D: 1 }[club.id] ?? (club.type === "wood" ? 0.95 : club.type === "hybrid" ? 0.8 : club.type === "wedge" ? 0.5 : club.loft >= 34 ? 0.55 : 0.7);
    const faceDeg = slopeFace + (sw.pathErr * 4.0 + sw.tempoErr * -1.6) * missF + gauss() * faceSd + (sw.overswing > 0 ? gauss() * 1.0 * Math.min(1, sw.overswing / 0.08) * missF : 0);
    // a "Very Fast"/"Very Slow" tempo usually turns into a real hook (fast) or slice (slow)
    let tempoMiss = 0;
    if (Math.abs(sw.tempoErr || 0) > 0.6 && !ctx.deterministic) { const k = (Math.abs(sw.tempoErr) - 0.6) / 0.4; if (rng() < 0.55 + 0.35 * k) tempoMiss = Math.sign(sw.tempoErr) * (12 + 14 * k + rng() * 8); }
    // mishit severity scales with the club: big curve off a driver, a short-iron miss stays near the green
    const missK = { D: 1 }[club.id] ?? (club.type === "wood" ? 0.9 : club.type === "hybrid" ? 0.7 : club.type === "wedge" ? 0.28 : club.loft >= 34 ? 0.36 : club.loft >= 26 ? 0.5 : 0.62);
    let tilt = (tempoMiss + sw.pathErr * 15 + sw.tempoErr * 8) * missK * (M && M.forg ? 1 - M.forg : 1) + slopeTilt + shape.curve * 19 + gauss() * faceSd * 2.2;
    tilt *= (T.name === "Chip" ? 0.4 : 1);
    // overswing: a chance of losing the club face — a random big hook or slice (no warning, it just happens)
    let faceExtra = 0;
    if (!ctx.deterministic && sw.overswing > 0.03 && rng() < U.clamp((sw.overswing - 0.03) / 0.08, 0, 1) * 0.35) {
      const dirn = rng() < 0.5 ? -1 : 1;
      tilt += dirn * (5 + rng() * 7) * missK;
      faceExtra = dirn * (0.8 + rng() * 1.2) * missF;
    }
    const startDeg = faceDeg + faceExtra - shape.curve * 3.2;  // intentional shapes start the other way
    tilt *= hand;
    const dir = ctx.aim + hand * startDeg * Math.PI / 180;

    // Spin-back allowance: irons & wedges only pull back once backspin is dialed
    // past the threshold; pull-back grows with the excess (and needs a clean lie).
    const thr = Golf.CONFIG.shaping.spinBackThreshold;
    let spinBack = 0;   // drivers, woods, hybrids and long irons never spin back, whatever the spin setting
    if ((Golf.CONFIG.shaping.spinBackClasses || []).includes(Golf.Clubs.shapeClass(club))) {
      const excess = Math.max(0, shape.spin - thr) / (1 - thr);
      spinBack = Math.pow(excess, 0.8) * Math.min(1, lie.spin + 0.1);
    }
    // spinner: built to check, not to zip back. A clean strike stops in its tracks after 2-3 hops;
    // only now and then does a heavily spun one suck back.
    if (ctx._spinnerGrip) spinBack = (!ctx.deterministic && spinBack > 0 && rng() < 0.18) ? spinBack : 0.08;
    // now and then the spin really bites (shows the downside of too much spin)
    let spinBig = 1;
    if (spinBack > 0.1 && !ctx.deterministic && rng() < 0.12) spinBig = 2.2 + rng();
    // chips never pull back: at most a check-and-stop or a check-and-release
    if (ctx.type === "chip") { spinBack = 0; spinBig = 1; }

    return {
      launch: { pos: ctx.pos, speed: speed * (ctx.lie === "bunker" ? Golf.Env.wx().sand : 1), launchDeg: launch, dir, spinRpm: spin * Golf.Env.wx().spin, tiltDeg: tilt, putt: false, spinBack, spinBig, bite, roll: ((T.rollByClub && T.rollByClub[club.id]) || T.roll || 1) * (offDeck ? 0.75 : 1), check: !!ctx._spinnerGrip, noBack: ctx.type === "chip" },
      factors: { clubSpeed, smash, power, lieSpeed, lieSpin: lie.spin, typeSpeed: T.speed, faceDeg, tilt, quality: q },
    };
  }

  /**
   * Slope of the ground at the ball relative to the aim line (degrees).
   * alongDeg > 0 = uphill lie; sideDeg > 0 = ball above the feet (right-handed golfer).
   */
  function lieSlope(hole, pos, aim) {
    if (!hole || !hole.normalAt || !pos) return { alongDeg: 0, sideDeg: 0 };
    const n = hole.normalAt(pos.x, pos.y);
    const d = { x: Math.sin(aim), y: -Math.cos(aim) }, r = { x: -d.y, y: d.x };
    const gx = -n.x / n.z, gy = -n.y / n.z;                   // terrain gradient
    const along = gx * d.x + gy * d.y, side = gx * r.x + gy * r.y;
    return { alongDeg: Math.atan(along) * 180 / Math.PI, sideDeg: Math.atan(side) * 180 / Math.PI };
  }

  /** Deterministic stock flight for the current setup (power p, perfect strike). */
  function predict(ctx, power = 1) {
    const { launch } = computeLaunch({ ...ctx, swing: { ...NEUTRAL_SWING, power }, deterministic: true, ignoreSlope: true });
    return Golf.Physics.simulate(launch, ctx.hole, { noWind: true, noObstacles: true, rng: () => 0.5, dt: ctx.fast ? 1 / 150 : undefined, rollDt: ctx.fast ? 1 / 120 : undefined });
  }

  /** Dispersion: N noisy swings at "good" execution → landing points + ellipse. */
  function dispersion(ctx, power = 1, N = 24) {
    const rng = U.mulberry32(1234);
    const pts = [];
    const cons = (ctx.profile || Golf.Clubs.profile).consistency ?? 0.8;
    for (let i = 0; i < N; i++) {
      const sw = {
        power: power * (1 + U.gaussFrom(rng) * 0.015),
        tempoErr: U.clamp(U.gaussFrom(rng) * 0.25 * (1.2 - cons), -1, 1),
        pathErr: U.clamp(U.gaussFrom(rng) * 0.25 * (1.2 - cons), -1, 1),
        quality: U.clamp(0.9 - Math.abs(U.gaussFrom(rng)) * 0.12, 0, 1), overswing: 0,
      };
      const { launch } = computeLaunch({ ...ctx, swing: sw, rng });
      const s = Golf.Physics.simulate(launch, ctx.hole, { stopAtLanding: true, rng, recordHz: 4, dt: 1 / 120 });
      if (s.carryPoint) pts.push(s.carryPoint);
    }
    if (pts.length < 3) return null;
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    let sxx = 0, syy = 0, sxy = 0;
    for (const p of pts) { sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; sxy += (p.x - mx) * (p.y - my); }
    sxx /= pts.length; syy /= pts.length; sxy /= pts.length;
    const tr = sxx + syy, det = sxx * syy - sxy * sxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    const l1 = tr / 2 + disc, l2 = tr / 2 - disc;
    const ang = Math.atan2(l1 - sxx, sxy || 1e-9);
    const k = 1.6; // ~ 70-75% of shots inside
    return { cx: mx, cy: my, a: Math.max(1.5, Math.sqrt(l1) * k), b: Math.max(1.5, Math.sqrt(Math.max(l2, 0)) * k), ang, pts };
  }

  /** Power (0..1) that carries the ball `dist` yards with a perfect strike (secant search). */
  function powerForCarry(ctx, dist) {
    const carryAt = (pw) => {
      const { launch } = computeLaunch({ ...ctx, swing: { ...NEUTRAL_SWING, power: pw }, deterministic: true, ignoreSlope: true });
      return Golf.Physics.simulate(launch, ctx.hole, { noWind: true, noObstacles: true, stopAtLanding: true, recordHz: 4, dt: 1 / 150 }).carry;
    };
    const full = carryAt(1);
    if (dist >= full) return 1;
    let p0 = 1, c0 = full;
    let p1 = U.clamp(Math.pow(dist / full, 0.9), 0.03, 1), c1 = carryAt(p1);
    for (let i = 0; i < 6 && Math.abs(c1 - dist) > 0.4; i++) {
      const slope = (c1 - c0) / (p1 - p0 || 1e-6);
      const p2 = U.clamp(p1 + (dist - c1) / (slope || 1), 0.02, 1);
      p0 = p1; c0 = c1; p1 = p2; c1 = carryAt(p1);
    }
    return p1;
  }

  /** Power that makes the ball FINISH (carry + roll) `dist` yards away — used for chips. */
  function powerForTotal(ctx, dist) {
    const totalAt = (pw) => {
      const { launch } = computeLaunch({ ...ctx, swing: { ...NEUTRAL_SWING, power: pw }, deterministic: true, ignoreSlope: true });
      return Golf.Physics.simulate(launch, ctx.hole, { noWind: true, noObstacles: true, recordHz: 4, dt: 1 / 150, rollDt: 1 / 120, rng: () => 0.5 }).total;
    };
    const full = totalAt(1);
    if (dist >= full) return 1;
    let p0 = 1, c0 = full;
    let p1 = U.clamp(Math.pow(dist / full, 0.6), 0.03, 1), c1 = totalAt(p1);
    for (let i = 0; i < 7 && Math.abs(c1 - dist) > 0.3; i++) {
      const slope = (c1 - c0) / (p1 - p0 || 1e-6);
      const p2 = U.clamp(p1 + (dist - c1) / (slope || 1), 0.02, 1);
      p0 = p1; c0 = c1; p1 = p2; c1 = totalAt(p1);
    }
    return p1;
  }

  /** Classify shot shape from tilt + start line. */
  function shapeName(tiltDeg, faceDeg) {
    const t = tiltDeg;
    if (Math.abs(t) < 3) return Math.abs(faceDeg) > 2.5 ? (faceDeg < 0 ? "Pull" : "Push") : "Straight";
    if (t < -14) return "Hook";
    if (t < 0) return "Draw";
    if (t > 14) return "Slice";
    return "Fade";
  }

  /** Human-readable reasons a shot came up short/long compared to stock. */
  function explain({ club, factors, sim, stockCarry, env, aim, lie, type }) {
    const out = [];
    const diff = sim.carry - stockCarry;
    if (factors.power < 0.97) out.push(`${Math.round(factors.power * 100)}% swing`);
    if (factors.power > 1.01) out.push("overswing (extra speed, less control)");
    if (factors.quality < 0.8) out.push("poor contact");
    if (factors.lieSpeed < 0.99) out.push(`${(Golf.SURFACES[lie] || {}).name || lie} lie`);
    if (type !== "normal") out.push(`${Golf.SHOT_TYPES[type].name.toLowerCase()} shot`);
    const wc = env.components(aim);
    if (wc.tail < -3) out.push(`headwind ${Math.round(-wc.tail)} mph`);
    if (wc.tail > 3) out.push(`tailwind ${Math.round(wc.tail)} mph`);
    if (Math.abs(wc.cross) > 4) out.push(`crosswind ${Math.round(Math.abs(wc.cross))} mph`);
    if (sim.carryPoint) {
      const dz = (sim.carryPoint.z - sim.launch.pos.z) * 3;
      if (Math.abs(dz) > 6) out.push(`${dz > 0 ? "uphill" : "downhill"} ${Math.abs(Math.round(dz))} ft`);
    }
    if (env.tempF < 65) out.push(`cool air (${env.tempF}°F)`);
    if (env.tempF > 85) out.push(`warm air (${env.tempF}°F)`);
    return { diff, reasons: out };
  }

  Golf.Shot = { lieSlope, computeLaunch, predict, dispersion, powerForCarry, powerForTotal, shapeName, explain, NEUTRAL_SWING };
})();
