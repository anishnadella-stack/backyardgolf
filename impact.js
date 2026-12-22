/* ============================================================================
 * ImpactEngine (v24) — club delivery → ball launch.
 *
 * Replaces the old "solved smash factor × table launch × multipliers" model.
 * A shot is described by its DELIVERY (club speed, dynamic loft, attack angle,
 * club path, face angle, strike location, turf contact) and the physical
 * properties of the club head, shaft and ball. Launch conditions come out of
 * an oblique-impact model:
 *
 *   • Face normal N (from dynamic loft + face angle) and club path P (attack
 *     angle + path) define the D-plane. Spin loft δ = angle(P, N).
 *   • Normal impulse:  u_n = (1 + e)·V·cosδ / (1 + m/M_eff)
 *       e      : impact COR, falls with normal impact speed (ball property) and
 *                off-centre (face property), plus ball compression effect
 *       M_eff  : effective head mass at the strike point:
 *                1/M_eff = 1/M + x²/I_yaw + y²/I_pitch   (MOI governs mishits)
 *   • Tangential: rolling limit u_t = (2/7)·V·sinδ / (1 + 2m/7M_eff), capped
 *     by friction μ·u_n (grass, sand or water between face and ball → flyers)
 *   • Spin ω = η(δ)·(5/2)·u_t / r about the D-plane normal (T × N).
 *       η(δ) is an empirical spin-efficiency factor (tangential compliance of
 *       the ball), fitted to TrackMan tour data — see tools/calibrate-physics.js
 *   • Gear effect: an off-centre strike rotates the head about its CG
 *     (Ω = J·d / I); with the CG behind the face (cgDepth) that rotation spins
 *     the ball the other way: toe → hook spin, heel → slice spin, high → less
 *     backspin, low → more. Bulge/roll curvature on woods tilts the face normal
 *     at the strike point; head twist during contact opens/closes the face.
 *   • Thin (club too high: strike low on the face / leading edge) and fat
 *     (turf before the ball: club speed lost to the ground, debris reduces
 *     friction) come from one "low-point height" error.
 *
 * All angles in degrees at the interface, SI internally. Positive path/face =
 * right of target (right-handed golfer; lefties are mirrored by the caller).
 *
 * Golf.Equipment (bottom of file) holds the physical spec archetypes for clubs,
 * shafts and balls, and measures them through this same engine for the shop.
 * ==========================================================================*/
(function () {
  const U = Golf.util, DEG = Math.PI / 180, MPH = Golf.MPH;
  const P = () => Golf.CONFIG.impact;

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const sc = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const ad = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  // local frame: x = right, y = target line, z = up
  const dirVec = (azDeg, elDeg) => [Math.sin(azDeg * DEG) * Math.cos(elDeg * DEG), Math.cos(azDeg * DEG) * Math.cos(elDeg * DEG), Math.sin(elDeg * DEG)];

  /** Impact COR of ball+face at a normal impact speed (m/s). */
  function corAt(head, ball, vn) {
    const C = P();
    // ball-governed speed dependence (COR rises at lower impact speeds), referenced at 48 m/s normal
    let e = head.cor + C.corSlope * (C.corRefSpeed - vn);
    // compression: firm balls keep energy at tour speeds, soft balls give some of it back at low speeds
    const comp = ((ball && ball.compression) ?? 85) - 85;
    e += comp * C.compressionK * U.clamp((vn - 30) / 25, -1, 1);
    e += (ball && ball.corAdj) || 0;
    return U.clamp(e, 0.4, 0.9);
  }

  /** η(δ): empirical spin efficiency vs spin loft (degrees). Cover softness scales it at high spin loft. */
  function spinEff(delta, ball) {
    const C = P();
    let eta = C.etaA + C.etaB * (delta / 30) + C.etaC * (delta / 30) * (delta / 30);
    const cov = (ball && ball.coverEta) ?? 1;
    eta *= 1 - (1 - cov) * U.clamp((delta - 10) / 35, 0, 1);
    return Math.max(0.2, eta);
  }

  /**
   * Core impact. d = delivery:
   *   speedMph, dynLoft, aa (attack), path, face   — degrees
   *   strikeX (mm, +toe), strikeY (mm, +high), fatMm (turf before ball), friction (0..1 face-ball μ scale)
   * head: { mass kg, cor, moi g·cm², moiPitch, cgDepth mm, cgY mm, bulge mm, roll mm, wood }
   * ball: { compression, coverEta, corAdj, longSpin }
   * returns { speed m/s, launchDeg, startDeg, spinRpm, tiltDeg, smash, spinLoft, ... }
   */
  function impact(d, head, ball) {
    const C = P(), m = Golf.CONFIG.physics.ballMass, r = Golf.CONFIG.physics.ballRadius;
    let V = d.speedMph * MPH;
    const x = (d.strikeX || 0) / 1000, y = (d.strikeY || 0) / 1000;
    // --- turf before the ball: the club loses speed digging, and debris gets between face and ball
    const fat = Math.max(0, d.fatMm || 0);
    if (fat > 0) V *= Math.max(0.35, 1 - fat * (d.turfDrag ?? C.turfDrag));
    // --- face orientation at the strike point (bulge & roll on woods, twist during contact)
    let face = d.face, loft = d.dynLoft, bulgeDeg = 0;
    if (head.bulge) { bulgeDeg = (x / (head.bulge / 1000)) / DEG; face += bulgeDeg; }   // toe hits: face points right (sets the start line)
    if (head.roll) loft += (y / (head.roll / 1000)) / DEG;             // high hits: more loft
    const Iy = (head.moi || 3000) * 1e-7, Ip = (head.moiPitch || (head.moi || 3000) * 0.6) * 1e-7, M = head.mass * (C.massMul || 1);
    // v25: every lever arm is measured from the CG PROJECTED onto the face along the face normal. The CG sits
    // cgDepth behind the face and cgY below centre; on a lofted face its projection lands higher:
    //   cgProjY = cgY + cgDepth·sin(loft).  (Driver: −9 + 38·sin 13° ≈ 0 mm.)  A strike there has the full head
    // mass behind it and no vertical gear effect; above it → less spin, below it → more spin (TrackMan / USGA).
    const cgPX = (head.cgX || 0) / 1000, cgPY = ((head.cgY || 0) + (head.cgDepth || 0) * Math.sin(Math.max(0, d.dynLoft) * DEG)) / 1000;
    const gx = x - cgPX, gy = y - cgPY;
    const invM = 1 / M + gx * gx / Iy + gy * gy / Ip, Meff = 1 / invM;
    // head twist during contact (≈ half the post-impact rotation acts while the ball is on the face)
    const Jest = m * V * 1.4;                                            // rough normal impulse for the twist estimate
    face += (Jest * gx / Iy) * C.contactTime * 0.5 / DEG;                // toe opens
    loft += (Jest * gy / Ip) * C.contactTime * (C.pitchTwist ?? 0.25) / DEG;   // high adds a little loft (TrackMan: ~2° per 10 mm in all, mostly face roll)
    const N = dirVec(face, loft), Pth = dirVec(d.path, d.aa);
    const cosD = U.clamp(dot(Pth, N), -1, 1), delta = Math.acos(cosD) / DEG;
    // tangential direction of the club across the face (down the face for loft)
    let T = ad(Pth, sc(N, -cosD));
    const tl = Math.hypot(T[0], T[1], T[2]);
    T = tl > 1e-6 ? sc(T, 1 / tl) : [0, 0, -1];
    const Vn = V * cosD, Vt = V * Math.sin(delta * DEG);
    // off-centre COR loss (face flex is concentrated in the middle)
    // COR peaks at the face's hot spot (default: the projected CG, plus hotY if a head defines it). Below it the
    // face is backed by the stiff sole/leading edge and loses more COR than the same distance above it.
    const hy = y - cgPY - ((head.hotY ?? (d.wood ? C.hotYWood || 0 : 0)) / 1000);
    const vk = hy < 0 ? (C.corLowK ?? 1.5) : (C.corHighK ?? 0.9);
    const offR2 = (x * x + (vk * hy) * (vk * hy)) / (0.02 * 0.02);
    const head2 = { ...head, cor: (head.cor + (d.wood ? C.corWoodAdj || 0 : C.corIronAdj || 0)) * (1 - (head.corOff ?? C.corOff) * offR2) };
    const e = corAt(head2, ball, Vn);
    const un = (1 + e) * Vn / (1 + m / Meff);
    const utRoll = (2 / 7) * Vt / (1 + (2 * m) / (7 * Meff));
    const mu = (d.friction ?? 1) * C.faceMu;
    const ut = Math.min(utRoll, mu * un);                                 // friction-limited (grass/sand/water)
    const vBall = ad(sc(N, un), sc(T, ut));
    const speed = Math.hypot(vBall[0], vBall[1], vBall[2]);
    const launchDeg = Math.asin(U.clamp(vBall[2] / speed, -1, 1)) / DEG;
    const startDeg = Math.atan2(vBall[0], vBall[1]) / DEG;
    // spin: rolling-off-the-face spin about T × N, scaled by spin efficiency. The axis uses the face WITHOUT the
    // bulge angle: bulge is there to start toe/heel shots outward so the gear effect brings them back.
    let spinAxis = nrm(crs(T, N));
    if (bulgeDeg) {
      const N2 = dirVec(face - bulgeDeg, loft), c2 = U.clamp(dot(Pth, N2), -1, 1);
      let T2 = ad(Pth, sc(N2, -c2)); const l2 = Math.hypot(T2[0], T2[1], T2[2]); T2 = l2 > 1e-6 ? sc(T2, 1 / l2) : T;
      spinAxis = nrm(crs(T2, N2));
    }
    let w = (5 / 2) * ut / r * spinEff(delta, ball) * (ball && ball.longSpin && d.wood ? ball.longSpin : 1);
    let wv = sc(spinAxis, w);
    // gear effect: head rotation about the CG, felt through the CG depth
    const depth = (head.cgDepth || 0) / 1000;
    if (depth > 0) {
      const J = m * (un + Vn * 0.0);                                     // normal impulse delivered to the ball
      const Om_yaw = J * gx / Iy, Om_pitch = J * gy / Ip;
      // the face surface at the contact point moves sideways/up with Ω·depth; the ball rolls the other way
      const k = (5 / 7) * depth / r * C.gearEff;
      // hook spin (axis tilted up = negative tilt) for toe; less backspin for high strikes
      const right = nrm(crs(vBall, [0, 0, 1]));                            // horizontal right of the ball's direction
      const upPerp = nrm(crs(right, vBall));                               // up, perpendicular to the flight
      wv = ad(wv, sc(upPerp, Om_yaw * k));                                 // toe → +up component → draw spin
      wv = ad(wv, sc(right, -Om_pitch * k * (C.gearEffV ?? 1)));          // high → less backspin (v25: own vertical factor, see config)
    }
    // decompose spin into rate + tilt (relative to the ball's right/up frame)
    const right = nrm(crs(vBall, [0, 0, 1])), upPerp = nrm(crs(right, vBall));
    const wb = dot(wv, right), wu = dot(wv, upPerp);
    const spinRad = Math.hypot(wb, wu);
    const tiltDeg = Math.atan2(-wu, wb) / DEG;                            // + = fade/slice axis
    return {
      speed, launchDeg, startDeg, spinRpm: spinRad / Golf.RPM, tiltDeg, smash: speed / (d.speedMph * MPH),
      clubMs: V, spinLoft: delta, dynLoft: loft, faceAtImpact: face, e, Meff, eta: spinEff(delta, ball), frictionLimited: utRoll > ut + 1e-6,
    };
  }

  Golf.Impact = { impact, corAt, spinEff, dirVec };

  /* ==========================================================================
   * Golf.Equipment — physical spec archetypes.
   *
   * These are REPRESENTATIVE CATEGORY SPECS (typical of the construction type),
   * not manufacturer data: every model in the shop maps to its construction
   * archetype ("look"), so two brands' players-cavity irons perform alike.
   * Deltas are relative to the bag's baseline club in js/clubs.js.
   * ========================================================================*/
  const HEADS = {
    // drivers / woods / hybrids: cgY = CG height vs face centre (mm, − = below → less spin at centre strikes via gear effect)
    driver: {
      stk:     { corOff: 0.12, moi: 4800, cgDepth: 38, cgY: -9,  cor: 0.837, loft: 0 },
      tour:    { corOff: 0.135, moi: 4300, cgDepth: 31, cgY: -11,  cor: 0.842, loft: 0 },
      lowspin: { corOff: 0.145, moi: 3900, cgDepth: 27, cgY: -12,  cor: 0.842, loft: 0 },
      max:     { corOff: 0.1, moi: 5900, cgDepth: 44, cgY: -7.5, cor: 0.834, loft: 0 },
      draw:    { corOff: 0.11, moi: 5200, cgDepth: 40, cgY: -8.5, cgX: -4, cor: 0.834, loft: 0 },
      mini:    { corOff: 0.13, moi: 4000, cgDepth: 30, cgY: -10,  cor: 0.837, loft: 3, length: -1.5 },
    },
    woods: {
      stk:  { corOff: 0.13, moi: 3200, cgDepth: 27, cgY: -6,  cor: 0.815 },
      tour: { corOff: 0.14, moi: 2800, cgDepth: 22, cgY: -7.5, cor: 0.820 },
      hl:   { corOff: 0.12, moi: 3500, cgDepth: 31, cgY: -4.5, cor: 0.810, loft: 1 },
      mini: { corOff: 0.13, moi: 3600, cgDepth: 29, cgY: -6.5, cor: 0.822, loft: -2, length: 0.75 },
    },
    hybrids: {
      stk:     { corOff: 0.13, moi: 2700, cgDepth: 20, cgY: -4,  cor: 0.800 },
      tour:    { corOff: 0.14, moi: 2400, cgDepth: 16, cgY: -5,  cor: 0.805 },
      rescue:  { corOff: 0.115, moi: 3100, cgDepth: 24, cgY: -3,  cor: 0.795, loft: 1 },
      utility: { corOff: 0.15, moi: 2200, cgDepth: 9,  cgY: -4.5, cor: 0.800, loft: 0 },
    },
    // irons: MOI multiplier on the bag baseline, loft change (game-improvement irons have stronger lofts)
    irons: {
      stk:  { corOff: 0.11, moiMul: 1.15, cgDepth: 9, cor: 0.010, loft: -2, workMul: 0.92 },
      sgi:  { corOff: 0.09, moiMul: 1.32, cgDepth: 12, cor: 0.015, loft: -3.5, workMul: 0.85 },
      pd:   { corOff: 0.1, moiMul: 1.10, cgDepth: 8, cor: 0.020, loft: -2.5, workMul: 0.95 },
      t100: { corOff: 0.13, moiMul: 1.00, cgDepth: 6, cor: 0.0, loft: 0, workMul: 1.0 },
      mb:   { corOff: 0.16, moiMul: 0.80, cgDepth: 4, cor: -0.008, loft: 0.5, workMul: 1.1 },
    },
    wedges: {
      stk:  { corOff: 0.13, moiMul: 1.0, grooveMu: 1.0, workMul: 1.0 },
      tour: { corOff: 0.135, moiMul: 0.97, grooveMu: 1.02, workMul: 1.06, openFace: 0.85 },
      cav:  { corOff: 0.11, moiMul: 1.25, grooveMu: 0.95, workMul: 0.92 },
      ht:   { corOff: 0.12, moiMul: 1.10, grooveMu: 1.0, workMul: 1.0, openFace: 0.75 },
    },
    // putters: MOI (g·cm²) governs speed loss and face twist on off-centre putts; stroke = line-error multiplier
    putter: {
      stk: { moi: 4500, stroke: 1.0 }, tour: { moi: 4300, stroke: 0.97 }, mallet: { moi: 6500, stroke: 0.95 },
      moi: { moi: 9000, stroke: 0.93 }, armlock: { moi: 7000, stroke: 0.9 }, broom: { moi: 7500, stroke: 0.94 },
    },
  };
  // Fittings: physical adjustments with trade-offs (they replace the old flat % bonuses)
  const FITTINGS = {
    power:       { shaftWeight: -10, note: "10 g lighter shaft: more club and ball speed, but a wider strike pattern" },
    correction:  { shaftWeight: +8, tipStiff: 1, note: "8 g heavier, tip-stiff shaft: a tighter strike pattern and steadier face, slightly less speed and spin" },
    forgiveness: { moiMul: 1.08, cgDepthAdd: 3, corOffMul: 0.93, note: "Perimeter/back weighting: higher MOI and a wider hot zone — mishits keep more speed; slightly more spin" },
    spinf:       { cgYAdd: 1.2, grooveMul: 1.04, note: "Woods: higher CG for more spin and a higher flight. Irons/wedges: sharper grooves that keep spin from wet or grassy lies (clean lies unchanged)" },
    launch:      { kick: -0.5, loftAdd: 0.75, note: "Softer-tip shaft + ¾° loft sleeve: higher launch and more spin, a little less ball speed" },
    weight:      { putt: 0.96, note: "Heavier head weights: a steadier stroke (4% less line error)" },
    path:        { putt: 0.96, note: "Face-balanced set-up: less face rotation (4% less line error)" },
    rhythm:      { putt: 0.97, note: "Counter-balanced grip: smoother tempo (3% less line error)" },
    contact:     { putt: 0.97, moiMul: 1.05, note: "Insert + perimeter weight: 5% more MOI, off-centre putts keep more speed" },
  };
  // Balls: category-level construction (cover, compression) — not manufacturer test data
  const BALLS = {
    distance: { name: "2-piece low compression", cover: "ionomer", compression: 38, coverEta: 0.80, longSpin: 0.92, cd: 1.00, cl: 1.00 },
    spin:     { cover: "urethane", compression: 90, coverEta: 1.0, longSpin: 1.0 },
    control:  { cover: "urethane", compression: 102, coverEta: 0.98, longSpin: 0.97 },
    soft:     { cover: "ionomer", compression: 60, coverEta: 0.86, longSpin: 0.95 },
    tourx:    { cover: "urethane", compression: 100, coverEta: 1.02, longSpin: 1.06 },
    kirk:     { cover: "urethane", compression: 85, coverEta: 0.98, longSpin: 1.0 },
    vice:     { cover: "urethane", compression: 90, coverEta: 0.98, longSpin: 1.0 },
    tourbxs:  { cover: "urethane", compression: 88, coverEta: 1.0, longSpin: 1.0 },
    zstar:    { cover: "urethane", compression: 90, coverEta: 1.0, longSpin: 1.0 },
    chrome:   { cover: "urethane", compression: 90, coverEta: 1.0, longSpin: 1.0 },
    tp5:      { cover: "urethane", compression: 85, coverEta: 1.0, longSpin: 1.01 },
    tp5x:     { cover: "urethane", compression: 97, coverEta: 0.99, longSpin: 0.98 },
    prov1x:   { cover: "urethane", compression: 100, coverEta: 1.0, longSpin: 1.04 },
    generic:  { cover: "ionomer", compression: 70, coverEta: 0.78, longSpin: 0.97, corAdj: -0.012, cd: 1.04, cl: 0.97 },   // scuffed range-quality ball
  };
  const DEFAULT_BALL = { cover: "urethane", compression: 90, coverEta: 1.0, longSpin: 1.0, cd: 1, cl: 1 };

  const Equipment = {
    HEADS, FITTINGS, BALLS, DEFAULT_BALL,
    famOf(club) {
      if (!club || club.putter) return "putter";
      if (club.id === "D") return "driver";
      return club.type === "wood" ? "woods" : club.type === "hybrid" ? "hybrids" : club.type === "wedge" ? "wedges" : "irons";
    },
    ball(id) { return id ? { ...DEFAULT_BALL, ...(BALLS[id] || {}) } : { ...DEFAULT_BALL }; },
    /** Default shaft for a club speed (auto-fitted flex). */
    shaftFor(club, speedMph) {
      const fam = this.famOf(club);
      const flex = speedMph >= (fam === "driver" ? 110 : 88) ? "X" : speedMph >= (fam === "driver" ? 97 : 78) ? "S" : "R";
      const weight = fam === "driver" ? (flex === "X" ? 65 : flex === "S" ? 60 : 55) : fam === "woods" ? 70 : fam === "hybrids" ? 80 : fam === "putter" ? 120 : flex === "X" ? 125 : flex === "S" ? 115 : 100;
      return { flex, weight, kick: 0, tipStiff: 0, fitted: true };
    },
    /**
     * The physical club used for a shot: the bag baseline + head archetype + fittings + shaft.
     * eq = { look, fittings: [ids], level, ball } (from career) or null (stock).
     */
    build(club, eq, speedMph) {
      const fam = this.famOf(club), A = (HEADS[fam] || {})[(eq && eq.look) || "stk"] || (HEADS[fam] || {}).stk || {};
      const base = club.head || {};
      const head = { ...base };
      if (fam === "driver" || fam === "woods" || fam === "hybrids") {
        for (const k of ["moi", "cgDepth", "cgY", "cgX", "cor", "corOff"]) if (A[k] != null) head[k] = A[k];
      } else if (fam !== "putter") {
        head.moi = base.moi * (A.moiMul || 1); head.cgDepth = A.cgDepth ?? base.cgDepth; head.cor = base.cor + (A.cor || 0); if (A.corOff != null) head.corOff = A.corOff;
      } else head.moi = A.moi || base.moi;
      head.moiPitch = head.moi * (fam === "driver" || fam === "woods" || fam === "hybrids" ? Golf.CONFIG.impact.pitchMoiWood ?? 0.62 : 0.42);   // v25: woods 0.75 (high vertical MOI)
      let loft = club.loft + (A.loft || 0), length = club.length + (A.length || 0);
      const shaft = this.shaftFor(club, speedMph || club.clubSpeed);
      let workMul = A.workMul || 1, grooveMu = A.grooveMu || 1, puttMul = A.stroke || 1, openFace = A.openFace || 1;
      for (const f of (eq && eq.fittings) || []) {
        const F = FITTINGS[f]; if (!F) continue;
        if (F.shaftWeight) shaft.weight += F.shaftWeight;
        if (F.tipStiff) shaft.tipStiff += F.tipStiff;
        if (F.kick) shaft.kick += F.kick;
        if (F.loftAdd) loft += F.loftAdd;
        if (F.moiMul) { head.moi *= F.moiMul; head.moiPitch *= F.moiMul; }
        if (F.cgDepthAdd && head.cgDepth) head.cgDepth += F.cgDepthAdd;
        if (F.corOffMul) head.corOff = (head.corOff ?? Golf.CONFIG.impact.corOff) * F.corOffMul;
        if (F.cgYAdd && (fam === "driver" || fam === "woods" || fam === "hybrids")) head.cgY = (head.cgY || 0) + F.cgYAdd;
        if (F.grooveMul && fam !== "driver") grooveMu *= F.grooveMul;
        if (F.putt) puttMul *= F.putt;
      }
      const lvl = Math.max(1, (eq && eq.level) || 1);
      // shaft effects on delivery: weight vs speed, tip stiffness → face/strike control, kick point → dynamic loft
      const sw0 = this.shaftFor(club, speedMph || club.clubSpeed).weight;
      const speedMul = (1 - (shaft.weight - sw0) * 0.0008) * (1 + (length - club.length) * 0.012);
      const strikeMul = (1 + (shaft.weight - sw0) * -0.004) * (1 - 0.08 * shaft.tipStiff) * Math.pow(0.97, lvl - 1) * (1 + (length - club.length) * 0.06);   // v25 fix: a SHORTER shaft tightens the strike pattern (V24 had the sign reversed)
      const faceMul = 1 - 0.06 * shaft.tipStiff;
      const loftDyn = -shaft.kick * 1.1 - shaft.tipStiff * 0.4;          // low kick (−1) launches it higher
      return { fam, head, shaft, loft, length, speedMul, strikeMul, faceMul, loftDyn, workMul, grooveMu, puttMul, openFace, look: (eq && eq.look) || "stk", level: lvl };
    },

    /**
     * Measure an equipment build through the impact engine (for the shop's 0–99 ratings), relative to stock.
     * Returns fx-style numbers: speed (ball speed), spin, forg (mishit speed retention), disp (dispersion), putt.
     */
    _mc: new Map(),
    measure(club, eq, ballId) {
      const key = `${club.id}|${JSON.stringify(eq || {})}|${ballId || ""}`;
      if (this._mc.has(key)) return this._mc.get(key);
      const fam = this.famOf(club), sp = club.clubSpeed;
      if (fam === "putter") {
        const b = this.build(club, eq, sp), b0 = this.build(club, null, sp);
        const loss = (I) => 0.012 * 0.012 / (I * 1e-7) * 0.35;            // relative speed loss at 12 mm off centre
        const out = { putt: b.puttMul / b0.puttMul - 1, forg: (loss(b0.head.moi) - loss(b.head.moi)) * 8, speed: 0, disp: 0, spin: 0 };
        this._mc.set(key, out); return out;
      }
      const run = (build, ball, sx, sy) => {
        const dl = build.loft + (Golf.Clubs.profile ? Golf.Clubs.deliveryFor(club).loftDelta : 0) + build.loftDyn;
        return impact({ speedMph: sp * build.speedMul, dynLoft: dl, aa: Golf.Clubs.profile ? Golf.Clubs.deliveryFor(club).aa : -3, path: 0, face: 0, strikeX: sx, strikeY: sy, wood: fam !== "irons" && fam !== "wedges" },
          { ...build.head, mass: club.head.mass, bulge: club.head.bulge, roll: club.head.roll }, ball);
      };
      const B = this.ball(ballId), B0 = this.ball("spin");
      const b = this.build(club, eq, sp), b0 = this.build(club, null, sp);
      // v25: around the player's mean strike (tee height on a driver), averaged over
      // 12–14 mm heel and toe misses — V24 used one low-toe point measured from the face centre, which favoured heads by
      // their CG height rather than their MOI and face, so some "forgiving" heads measured as less forgiving.
      const y0 = fam === "driver" ? ((Golf.Clubs.profile && Golf.Clubs.profile.teeY) || 0) : 0;
      const c = run(b, B, 0, y0), c0 = run(b0, B0, 0, y0);
      const MISS = [[12, 0], [-12, 0], [14, 0], [-14, 0]];   // heel/toe: vertical misses change launch and spin more than speed (see spin)
      let keep = 0, keep0 = 0, line = 0, line0 = 0;
      for (const [mx, my] of MISS) {
        const t = run(b, B, mx, y0 + my), t0 = run(b0, B0, mx, y0 + my);
        keep += t.speed / c.speed / 4; keep0 += t0.speed / c0.speed / 4;
        line += Math.abs(t.startDeg + t.tiltDeg * 0.25) / 4; line0 += Math.abs(t0.startDeg + t0.tiltDeg * 0.25) / 4;
      }
      const out = {
        speed: c.speed / c0.speed - 1,
        launch: c.launchDeg - c0.launchDeg,                                  // v25: degrees vs stock (for the shop text checks)
        spin: (fam === "wedges" ? (c.spinRpm / c0.spinRpm) * b.grooveMu / b0.grooveMu : c.spinRpm / c0.spinRpm) - 1,
        forg: (keep - keep0) * 4 + (line0 - line) * 0.02,
        disp: (b.strikeMul * b.faceMul) / (b0.strikeMul * b0.faceMul) - 1 + (b.workMul - b0.workMul) * -0.3,
        putt: 0,
      };
      this._mc.set(key, out);
      return out;
    },
  };

  Golf.Equipment = Equipment;
})();
