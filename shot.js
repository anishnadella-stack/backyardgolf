/* ============================================================================
 * ShotCalculationSystem (v24) — builds the club DELIVERY for a shot and runs it through
 * the impact model (js/impact.js). Previously it converted (club, swing result, lie, shot type, shot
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

  // face-to-path the shape slider asks for at full curve (°), and the path swing that goes with it
  const SHAPE_PATH = 4.0, SHAPE_F2P = 5.0;
  const LIE_TURF = { tee: 0.02, fairway: 0.022, firstCut: 0.02, fringe: 0.022, green: 0.022, rough: 0.018, deep: 0.016, bunker: 0.03, oob: 0.018 };

  /**
   * Delivery for a shot (degrees / mph / mm), before the impact model. Pure function of ctx + rng.
   * ctx: { club, lie, type, shape, aim, pos, swing, rng, deterministic, profile, hole, lefty, ignoreSlope, plugged }
   */
  function delivery(ctx) {
    const { club, shape } = ctx;
    const sw = ctx.swing || NEUTRAL_SWING;
    const rng = ctx.rng || Math.random;
    const det = !!ctx.deterministic;
    const gauss = () => (det ? 0 : U.gaussFrom(rng));
    const profile = ctx.profile || Golf.Clubs.profile;
    const T = Golf.SHOT_TYPES[ctx.type] || Golf.SHOT_TYPES.normal;
    const surf = Golf.SURFACES[ctx.lie] || Golf.SURFACES.fairway;
    const ign = T.ignoreLie && (T.ignoreLie === true || T.ignoreLie === ctx.lie);
    const lie = ign ? { mu: 0.7, disp: 0.5 } : (surf.lie || Golf.SURFACES.fairway.lie);
    const q = U.clamp(sw.quality, 0, 1);
    const consistency = profile.consistency ?? 0.8;
    const forgiveness = (club.forgiveness + (profile.forgiveness ?? 0.5)) / 2;
    const M = !ctx.stock && Golf.Shot.mods ? Golf.Shot.mods(club) : null;                 // career: attributes, pressure, consumables
    const eq = !ctx.stock && Golf.Shot.equip ? Golf.Shot.equip(club) : null;               // career: the clubs/ball you own
    const baseMph = club.clubSpeed * (profile.speedPct / 100);
    const B = Golf.Equipment.build(club, eq, baseMph);
    const ball = Golf.Equipment.ball(eq ? eq.ball : (ctx.ball || "spin"));
    if (eq && eq.ballAdj) { ball.cd = (ball.cd || 1) * (eq.ballAdj.cd || 1); ball.coverEta = (ball.coverEta || 1) * (eq.ballAdj.coverEta || 1); }
    const dl = Golf.Clubs.deliveryFor(club);
    const hand = ctx.lefty ? -1 : 1;
    const wood = B.fam === "driver" || B.fam === "woods" || B.fam === "hybrids";

    // ---- club speed: swing length, golfer, shaft/length, attributes, tempo, grass grabbing the hosel
    const power = U.clamp(sw.power, 0.02, Golf.CONFIG.swing.maxOverswing);
    let mph = baseMph * Math.pow(power, 0.95) * B.speedMul * (M ? M.speed : 1) * T.speed;
    mph *= 1 - 0.06 * Math.max(0, sw.tempoErr) + 0.015 * Math.max(0, -sw.tempoErr);   // slow = decelerating, quick = a touch more speed
    const roughK = !ign && Golf.CONFIG.roughByLoft[ctx.lie];
    let lieKeep = 1;
    if (roughK) {
      const h = (Golf.Env.cond && Golf.Env.cond.roughHeight) || 2.5, depthK = Math.sqrt(h / 2.5) * (1 + ((ctx.hole && ctx.hole.roughSeverity) || 0) * 3) * (2 - (Golf.Env.wx().roughGrab || 1));
      const keep = U.lerp(roughK[0], roughK[1], Math.pow(U.clamp((club.loft - 10) / 46, 0, 1), 0.6)) + (club.type === "hybrid" ? 0.04 : 0);
      lieKeep = U.clamp(1 - (1 - keep) * depthK, 0.3, 1);
    }
    if (ctx.lie === "bunker" && !ign) lieKeep *= 0.97 - Math.max(0, 30 - club.loft) * 0.006;   // a clean pick from sand still costs a little; long clubs grab
    mph *= lieKeep;

    // ---- attack angle & dynamic loft: the shot type, the shape sliders and partial swings change the delivery
    let aa = dl.aa + T.dAA + shape.spin * -2.2 + shape.height * 0.6;
    let loft = B.loft + dl.loftDelta + B.loftDyn + T.dLoft + shape.height * 3.6 + (shape.spin >= 0 ? 1.5 : 3.0) * shape.spin;
    if (power < 1) { const k = club.loft >= 40 ? 7 : 2.5; loft += (1 - power) * k; aa += (1 - power) * 1.5; }   // partial swings: hands less forward, shallower
    loft += sw.tempoErr * 1.2 + gauss() * 0.5 * (1.2 - q);                // late/early release
    const offDeck = club.id === "D" && ctx.lie !== "tee";
    if (offDeck) { loft -= 1.5; aa -= 2.5; }
    if (T.openFace && eq) { /* high-toe / tour grinds handle an open face better */ }

    // ---- sloping lies (NOT planned for by previews): the whole delivery tilts with the ground; lie-angle on sidehills turns the face
    const sl = ctx.ignoreSlope || ctx.lie === "tee" ? { alongDeg: 0, sideDeg: 0 } : lieSlope(ctx.hole, ctx.pos, ctx.aim);
    sl.sideDeg *= hand;
    loft += sl.alongDeg * 0.85; aa += sl.alongDeg * 0.85;
    const loftR = Math.max(4, loft) * Math.PI / 180;
    const slopeK = (club.type === "wedge" ? 0.35 : club.loft >= 34 ? 0.6 : club.loft >= 26 ? 0.85 : 1) * (ctx.type === "chip" ? 0.25 : ctx.type === "pitch" || ctx.type === "flop" || ctx.type === "splash" ? 0.45 : 1);
    const slopeFace = (-Math.atan(Math.tan(Math.min(loftR, 0.6)) * Math.sin(sl.sideDeg * Math.PI / 180)) * 180 / Math.PI - sl.alongDeg * 0.08) * slopeK;
    mph *= 1 - Math.abs(sl.sideDeg) * (sl.sideDeg < 0 ? 0.004 : 0.0025);

    // ---- path & face (right-handed frame; + = right). Intended shapes + swing errors.
    const missF = { D: 1 }[club.id] ?? (club.type === "wood" ? 0.95 : club.type === "hybrid" ? 0.8 : club.type === "wedge" ? 0.5 : club.loft >= 34 ? 0.55 : 0.7);
    const faceSd = (club.dispersion * (1.15 - consistency) + lie.disp) * (1.25 - q) * (1 - 0.35 * forgiveness) * (M ? M.disp : 1) * B.faceMul;
    let path = -shape.curve * SHAPE_PATH + sw.pathErr * 5.5 * missF;
    const f2pK = U.clamp((B.loft + dl.loftDelta - dl.aa) / 25, 0.5, 1.2);     // the same face-to-path curves a low-spin-loft club far more: scale the intent
    let face = path + shape.curve * SHAPE_F2P * f2pK + slopeFace + (sw.pathErr * -1.5 - sw.tempoErr * 1.8) * missF + gauss() * faceSd;
    if (sw.overswing > 0 && !det) face += gauss() * 0.8 * Math.min(1, sw.overswing / 0.08) * missF;
    // a "Very Fast" / "Very Slow" tempo usually turns into a real hook (fast: face shut) or slice (slow: face open)
    if (Math.abs(sw.tempoErr || 0) > 0.6 && !det) { const k = (Math.abs(sw.tempoErr) - 0.6) / 0.4; if (rng() < 0.55 + 0.35 * k) face += Math.sign(sw.tempoErr) * (2.2 + 2.6 * k + rng() * 1.5) * missF; }
    // overswing: sometimes the face gets away from you
    if (!det && sw.overswing > 0.03 && rng() < U.clamp((sw.overswing - 0.03) / 0.08, 0, 1) * 0.35) face += (rng() < 0.5 ? -1 : 1) * (1.5 + rng() * 2.2) * missF;

    // ---- strike location (mm on the face; +x toe, +y high) and low point (+ = club too low → fat; − = too high → thin)
    const fsd = (profile.strikeSd ?? 4) * B.strikeMul * (0.45 + 1.4 * (1 - q)) * (1.25 - 0.5 * forgiveness) * (M && M.forg ? 1 - M.forg : 1) * (M ? Math.sqrt(M.disp) : 1);
    const lieSd = ign ? 1 : ctx.lie === "rough" ? 1.25 : ctx.lie === "deep" ? 1.5 : ctx.lie === "bunker" ? 1.6 : 1;
    const te = sw.tempoErr || 0;
    let sx = det ? 0 : gauss() * fsd + (te < 0 ? -te * 2.5 : -te * 2.5), sy = det ? 0 : gauss() * fsd * 0.7;
    let low = det ? 0 : gauss() * (profile.lowSd ?? 2) * (0.5 + 1.5 * (1 - q)) * lieSd + te * 3.0;
    { const FS = ctx.forceStrike || Golf.Shot.forceStrike; if (FS) { sx += FS.x || 0; sy += FS.y || 0; low += FS.low || 0; } }   // test/visual-review hook (never set by gameplay)
    if (wood && ctx.lie !== "tee") sy += profile.turfWoodY ?? -3;   // woods off the turf are struck below centre
    if (offDeck) sy -= 2;
    if (ctx.plugged) low += 9;                                            // a buried ball: you have to dig it out
    let fat = T.fatMm || 0, friction = lie.mu ?? 1;
    if (ctx.lie === "tee") { sy -= low * 0.8; low = 0; if (wood) sy += profile.teeY ?? 2; }   // teed woods are struck a little above centre
    else if (low > 2.5) fat += low - 2.5;
    else if (low < 0) sy += low * 1.1;
    if (T.sandShot) { fat = Math.max(2, fat + low * 0.8); friction = 0.42 * (1 - Math.min(0.5, Math.max(0, fat - 12) * 0.03)); }
    else if (fat > 0) friction *= Math.max(0.35, 1 - fat * 0.05);
    if (T.fatMm && !T.sandShot) { /* */ }
    // leading-edge contact (thin / bladed): little groove engagement, the face is effectively delofted
    const thinY = Golf.CONFIG.impact.thinY;
    if (!wood && sy < thinY) { loft -= (thinY - sy) * 1.1; friction *= 0.6; sy = Math.max(sy, thinY - 5); }
    if (wood && sy < thinY + 2 && ctx.lie !== "tee") { loft -= (thinY + 2 - sy) * 1.3; sy = Math.max(sy, thinY - 3); }   // topped off the deck
    // wet conditions: water between face and ball; a groove-less moment under pressure ("spinless")
    friction *= Golf.Env.wx().faceMu ?? 1;
    friction *= B.grooveMu;
    if (M && M.spinless && !det && (shape.spin > 0.25 || ctx.type === "flop" || club.loft >= 46) && rng() < M.spinless) { friction *= 0.3; loft -= 1.5; ctx._spinless = true; }
    if (ctx.plugged) friction *= 0.5;
    const turfDrag = (ign && T.sandShot ? LIE_TURF.bunker / (Golf.Env.wx().sand || 1) : LIE_TURF[ctx.lie] || 0.022);
    return { mph, aa, loft, path, face, sx, sy, fat, friction, turfDrag, B, ball, hand, wood, lieKeep, power, q, offDeck, T, ign, lie, slopeK, sl };
  }

  /**
   * ctx: { club, lie, type, shape, aim, pos, swing, rng, deterministic, profile, hole, lefty }
   * returns { launch, factors }
   */
  function computeLaunch(ctx) {
    const { club, shape } = ctx;
    const sw = ctx.swing || NEUTRAL_SWING;
    const rng = ctx.rng || Math.random;
    const d = delivery(ctx);
    const head = { ...d.B.head, mass: club.head.mass, bulge: club.head.bulge, roll: club.head.roll };
    const I = Golf.Impact.impact({ speedMph: d.mph, dynLoft: d.loft, aa: d.aa, path: d.path, face: d.face, strikeX: d.sx, strikeY: d.sy, fatMm: d.fat,
      turfDrag: d.turfDrag, friction: d.friction, wood: d.wood }, head, d.ball);

    // Spin-back allowance (ground behaviour): irons & wedges only pull back once backspin is dialed
    // past the threshold; pull-back grows with the excess (and needs a clean lie).
    const thr = Golf.CONFIG.shaping.spinBackThreshold, T = d.T;
    let spinBack = 0;
    if ((Golf.CONFIG.shaping.spinBackClasses || []).includes(Golf.Clubs.shapeClass(club))) {
      const excess = Math.max(0, shape.spin - thr) / (1 - thr);
      spinBack = Math.pow(excess, 0.8) * Math.min(1, (d.ign ? 0.8 : d.friction) + 0.1);
    }
    let bite = club.loft >= 54 ? 1.6 : club.loft >= 50 ? 1.25 : 1;
    if (T.bite) {
      if (!I.frictionLimited && d.friction > 0.5) { bite = Math.max(bite, 1) * T.bite; ctx._spinnerGrip = true; }
      else bite = 0.85;
    }
    if (ctx._spinnerGrip) spinBack = (!ctx.deterministic && spinBack > 0 && rng() < 0.18) ? spinBack : 0.08;
    let spinBig = 1;
    if (spinBack > 0.1 && !ctx.deterministic && rng() < 0.12) spinBig = 2.2 + rng();
    if (ctx.type === "chip") { spinBack = 0; spinBig = 1; }

    const wx = Golf.Env.wx();
    // a water film on face and ball (rain) lowers spin efficiency even where friction isn't the limit (grooves clear most of it)
    const wetK = 1 - 0.12 * ((Golf.Env.cond && Golf.Env.cond.moisture) ?? wx.moisture ?? 0);
    const tilt = I.tiltDeg * d.hand;
    const launch = {
      pos: ctx.pos, speed: I.speed, launchDeg: I.launchDeg, dir: ctx.aim + d.hand * I.startDeg * Math.PI / 180, spinRpm: I.spinRpm * wetK, tiltDeg: tilt,
      putt: false, spinBack, spinBig, bite, roll: 1, check: !!ctx._spinnerGrip, noBack: ctx.type === "chip",
      ball: { cd: d.ball.cd || 1, cl: d.ball.cl || 1 },
    };
    return {
      launch,
      factors: { clubSpeed: d.mph, smash: I.smash, power: d.power, lieSpeed: d.lieKeep, lieSpin: d.friction, typeSpeed: T.speed, faceDeg: I.faceAtImpact, tilt, quality: d.q,
        dynLoft: I.dynLoft, attack: d.aa, path: d.path, face: d.face, spinLoft: I.spinLoft, strikeX: d.sx, strikeY: d.sy, fatMm: d.fat, cor: I.e, eta: I.eta, frictionLimited: I.frictionLimited },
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
  // Previews run the SAME physics (same integrator and time steps) as the real shot; the only
  // deliberate differences are the planning assumptions: centred strike, no wind, level stance, no obstacles.
  const cache = new Map(), holeIds = new WeakMap(); let holeN = 0;
  const holeId = (h) => { if (!h) return 0; if (!holeIds.has(h)) holeIds.set(h, ++holeN); return holeIds.get(h); };
  function ckey(ctx, power, kind) {
    const p = ctx.pos, h = ctx.hole, E = Golf.Env, eq = Golf.Shot.equip ? Golf.Shot.equip(ctx.club) : null, m = Golf.Shot.mods ? Golf.Shot.mods(ctx.club) : null;
    return [kind, ctx.club.id, ctx.club.clubSpeed, ctx.lie, ctx.type, ctx.shape.curve, ctx.shape.height, ctx.shape.spin, power.toFixed(4), p.x.toFixed(2), p.y.toFixed(2), (p.z || 0).toFixed(2), ctx.aim.toFixed(4),
      holeId(h), E.tempF, E.altitudeFt, E.weather, E.firmness, E.cond && E.cond.key, eq && JSON.stringify(eq), m && m.speed, ctx.lefty ? 1 : 0, ctx.profile && ctx.profile.speedPct].join("|");
  }
  function memo(key, fn) {
    if (cache.has(key)) { const v = cache.get(key); cache.delete(key); cache.set(key, v); return v; }
    const v = fn(); cache.set(key, v); if (cache.size > 240) cache.delete(cache.keys().next().value); return v;
  }
  function predict(ctx, power = 1) {
    return memo(ckey(ctx, power, "p"), () => {
      const { launch } = computeLaunch({ ...ctx, swing: { ...NEUTRAL_SWING, power }, deterministic: true, ignoreSlope: true });
      return Golf.Physics.simulate(launch, ctx.hole, { noWind: true, noObstacles: true, rng: () => 0.5 });
    });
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
      const s = Golf.Physics.simulate(launch, ctx.hole, { stopAtLanding: true, rng, recordHz: 4 });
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
    const carryAt = (pw) => memo(ckey(ctx, pw, "c"), () => {
      const { launch } = computeLaunch({ ...ctx, swing: { ...NEUTRAL_SWING, power: pw }, deterministic: true, ignoreSlope: true });
      return Golf.Physics.simulate(launch, ctx.hole, { noWind: true, noObstacles: true, stopAtLanding: true, recordHz: 4 }).carry;
    });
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
    const totalAt = (pw) => memo(ckey(ctx, pw, "t"), () => {
      const { launch } = computeLaunch({ ...ctx, swing: { ...NEUTRAL_SWING, power: pw }, deterministic: true, ignoreSlope: true });
      return Golf.Physics.simulate(launch, ctx.hole, { noWind: true, noObstacles: true, recordHz: 4, rng: () => 0.5 }).total;
    });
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

  Golf.Shot = { lieSlope, computeLaunch, delivery, clearCache: () => cache.clear(), predict, dispersion, powerForCarry, powerForTotal, shapeName, explain, NEUTRAL_SWING };
})();
