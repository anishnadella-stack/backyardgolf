/* ============================================================================
 * Golfer — procedural low-poly golfer with a swing-plane rig.
 * Local frame: +X = toward the ball, +Y = up, -Z = toward the target
 * (right-handed golfer; a left-hander is the same rig mirrored left-right,
 * standing on the other side of the ball). Arms + club rotate about the swing-plane normal through the
 * chest; the wrists hinge the club about the same axis; shoulders and hips
 * turn about the spine; knees flex, the lead knee kicks in on the way back,
 * the lead leg posts and the trail heel releases through impact.
 *
 * Swing styles change the shape and rhythm of the motion:
 *   smooth   — long, flowing, on-plane; full balanced finish
 *   power    — deep coil, hips held back, a "squat" into the downswing, short held finish
 *   bowed    — shut (bowed-wrist) club face at the top, huge hip clearance, high finish
 *   runup    — takes a run at the ball (hockey-style), extra speed, much harder to time
 *   leftyFeel / leftyFree — left-handed: long loose swing / big lift and lively footwork
 * ==========================================================================*/
(function () {
  const T = THREE;
  const U = Golf.util;
  const v = (x, y, z) => new T.Vector3(x, y, z);

  const MAT = {
    shirt: new T.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.8 }),
    pants: new T.MeshStandardMaterial({ color: 0x27303f, roughness: 0.85 }),
    skin: new T.MeshStandardMaterial({ color: 0xc4916c, roughness: 0.7 }),
    hair: new T.MeshStandardMaterial({ color: 0x2a1d14, roughness: 0.9 }),
    cap: new T.MeshStandardMaterial({ color: 0x23402f, roughness: 0.7 }),
    shoe: new T.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.5 }),
    glove: new T.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.6 }),
    belt: new T.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5 }),
    shaft: new T.MeshStandardMaterial({ color: 0xbfc6cc, metalness: 0.8, roughness: 0.3 }),
    head: new T.MeshStandardMaterial({ color: 0x2b2f33, metalness: 0.6, roughness: 0.35 }),
    iron: new T.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.9, roughness: 0.25 }),
  };

  // style table: top = arm swing angle at the top (rad), hinge = wrist set, coil = shoulder turn per arm swing,
  // hips = hip turn per arm swing, drop = downswing squat (yd), roll = club-face roll at the top (bowed = shut),
  // finA/finT = finish arm/turn, hold = seconds the finish is held, run = run-up distance (yd), feet = footwork
  // Signature traits (all cosmetic — no style changes the ball):
  //  top/hinge = how far the arms swing and the wrists set; coil/hips = shoulder & hip turn;
  //  drop = downswing squat; roll = face roll at the top (negative = shut / bowed wrist);
  //  leadHeel = lead heel lifts going back; finA/finT = finish arms/turn; hold = seconds the finish is held;
  //  twirl = club twirl in the finish; run = run-up distance (yds); feet = footwork; walk = steps through after impact
  const STYLES = {
    // Adam Scott (from the reference sequence): one-piece takeaway, hands high at the top with the club just short of
    // parallel, lots of lag into a shallow delivery, hips well open at impact, tall balanced finish facing the target
    // with the club wrapped behind the neck and the trail foot straight up on its toe.
    scott:   { name: "Adam Scott",     hand: 1,  top: 2.35, hinge: 1.65, coil: 0.53, hips: 0.18, drop: 0.0,  roll: 0.0,   leadHeel: 0,    finA: 3.05, finT: 1.8,  hold: 1.4, twirl: 0, run: 0,   feet: 0.6, walk: 0,   tempo: 0.92, postHip: 0.85, lag: 3.2, stand: 0.85 },
    tiger:   { name: "Tiger Woods",    hand: 1,  top: 2.25, hinge: 1.7,  coil: 0.56, hips: 0.13, drop: 0.08, roll: 0.0,   leadHeel: 0,    finA: 2.3,  finT: 1.35, hold: 0.9, twirl: 1, run: 0,   feet: 0.8, walk: 0,   tempo: 1.15, postHip: 0.75 },
    dj:      { name: "Dustin Johnson", hand: 1,  top: 2.2,  hinge: 1.35, coil: 0.5,  hips: 0.26, drop: 0.03, roll: -0.8,  leadHeel: 0,    finA: 2.85, finT: 1.65, hold: 1.0, twirl: 0, run: 0,   feet: 0.7, walk: 0,   tempo: 1.05, postHip: 0.95 },
    gilmore: { name: "Happy Gilmore",  hand: 1,  top: 2.75, hinge: 1.6,  coil: 0.52, hips: 0.3,  drop: 0.0,  roll: 0.0,   leadHeel: 0.2,  finA: 2.9,  finT: 1.8,  hold: 0.5, twirl: 0, run: 4.5, feet: 1.0, walk: 0.6, tempo: 1.25, postHip: 0.9 },
    phil:    { name: "Phil Mickelson", hand: -1, top: 2.85, hinge: 1.7,  coil: 0.47, hips: 0.24, drop: 0.0,  roll: 0.1,   leadHeel: 0.35, finA: 2.7,  finT: 1.5,  hold: 0.8, twirl: 0, run: 0,   feet: 0.8, walk: 0,   tempo: 0.95, postHip: 0.75 },
    bubba:   { name: "Bubba Watson",   hand: -1, top: 3.0,  hinge: 1.8,  coil: 0.52, hips: 0.32, drop: 0.0,  roll: 0.25,  leadHeel: 0.55, finA: 2.95, finT: 1.85, hold: 0.6, twirl: 0, run: 0,   feet: 1.4, walk: 0.35, tempo: 1.05, postHip: 1.0 },
  };
  STYLES.smooth = STYLES.scott; STYLES.power = STYLES.tiger; STYLES.bowed = STYLES.dj; STYLES.runup = STYLES.gilmore;   // old saved keys
  STYLES.leftyFeel = STYLES.phil; STYLES.leftyFree = STYLES.bubba;
  const STYLE_KEYS = ["scott", "tiger", "dj", "gilmore", "phil", "bubba"];

  function limb(a, b, r1, r2, mat) {
    const dir = b.clone().sub(a), L = dir.length();
    const m = new T.Mesh(new T.CylinderGeometry(r2, r1, L, 10), mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(v(0, 1, 0), dir.normalize());
    m.castShadow = true;
    return m;
  }
  function ball(p, r, mat, sx = 1, sy = 1, sz = 1) {
    const m = new T.Mesh(new T.SphereGeometry(r, 14, 10), mat);
    m.position.copy(p); m.scale.set(sx, sy, sz); m.castShadow = true; return m;
  }

  const HIP = v(-0.12, 0.96, 0);
  const TILT = 0.5;
  const SPINE = v(Math.sin(TILT), Math.cos(TILT), 0);
  const CHEST = HIP.clone().addScaledVector(SPINE, 0.46);

  const Golfer = {
    STYLES, STYLE_KEYS,
    style: STYLES.scott,
    look: { gender: "m", skin: "#c4916c", shirt: "#eef1f4", pants: "#27303f", hat: "cap", hatColor: "#23402f", shoes: "#f4f4f4", hair: "#2a1d14" },

    create(scene) {
      const root = new T.Group();          // placed at the ball; mirrored for left-handers
      const body = new T.Group();          // the run-up moves this
      root.add(body);
      // legs: hip joint -> thigh -> knee joint -> shin; shoes stay planted on the ground
      this.legs = [];
      for (const s of [-1, 1]) {   // s = -1 lead (target) side, +1 trail side
        const hipJ = new T.Group(); hipJ.position.set(HIP.x, HIP.y - 0.02, s * 0.11); body.add(hipJ);
        const kneeRel = v(0.15, -0.42, s * 0.06), ankleRel = v(-0.07, -0.44, s * 0.02);
        hipJ.add(limb(v(0, 0, 0), kneeRel, 0.085, 0.07, MAT.pants), ball(kneeRel, 0.068, MAT.pants));
        const kneeJ = new T.Group(); kneeJ.position.copy(kneeRel); hipJ.add(kneeJ);
        kneeJ.add(limb(v(0, 0, 0), ankleRel, 0.065, 0.05, MAT.pants));
        const shoe = new T.Mesh(new T.BoxGeometry(0.3, 0.08, 0.11), MAT.shoe);
        shoe.position.set(0.02, 0.04, s * 0.2); shoe.castShadow = true; body.add(shoe);
        this.legs.push({ s, hipJ, kneeJ, shoe });
      }
      // pelvis / upper body (tilted, then twisted about the spine)
      const pelvis = new T.Group(); pelvis.position.copy(HIP); body.add(pelvis);
      this.pelvisMesh = ball(v(0, 0, 0), 0.17, MAT.pants, 0.85, 0.7, 1.15); pelvis.add(this.pelvisMesh);
      const belt = new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 0.05, 16), MAT.belt); belt.scale.set(0.85, 1, 1.15); belt.position.y = 0.08; pelvis.add(belt);
      const tilt = new T.Group(); tilt.position.copy(HIP); tilt.rotation.z = -TILT; body.add(tilt);
      const twist = new T.Group(); tilt.add(twist);
      const torso = new T.Mesh(new T.CapsuleGeometry(0.16, 0.3, 6, 14), MAT.shirt);
      torso.position.y = 0.27; torso.scale.set(0.82, 1, 1.18); torso.castShadow = true; twist.add(torso);
      this.torso = torso;
      // head (kept steady, looking at the ball until after impact)
      const headG = new T.Group();
      headG.position.copy(CHEST).addScaledVector(SPINE, 0.14).add(v(0.05, 0.06, 0));
      headG.add(limb(v(-0.05, -0.12, 0), v(0, 0, 0), 0.05, 0.05, MAT.skin));
      headG.add(ball(v(0.02, 0.06, 0), 0.105, MAT.skin, 1, 1.12, 0.95));
      const hair = new T.Mesh(new T.SphereGeometry(0.11, 14, 10, 0, Math.PI * 2, 0, Math.PI / 1.7), MAT.hair);
      hair.position.set(0.0, 0.075, 0); headG.add(hair);
      const pony = ball(v(-0.12, 0.05, 0), 0.05, MAT.hair, 1.6, 0.8, 0.8); headG.add(pony);
      const cap = new T.Mesh(new T.SphereGeometry(0.112, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), MAT.cap);
      cap.position.set(0.02, 0.09, 0); cap.castShadow = true; headG.add(cap);
      const brim = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 0.012, 16, 1, false, -Math.PI / 2, Math.PI), MAT.cap);
      brim.position.set(0.09, 0.09, 0); brim.scale.set(1.2, 1, 1.4); headG.add(brim);
      const visor = new T.Mesh(new T.TorusGeometry(0.1, 0.014, 6, 20), MAT.cap); visor.rotation.x = Math.PI / 2; visor.position.set(0.02, 0.1, 0); headG.add(visor);
      headG.rotation.z = -0.55;
      body.add(headG);
      Object.assign(this, { hairMesh: hair, pony, capMesh: cap, brim, visor });

      // arms + club group, pivoting at the chest
      const arms = new T.Group(); arms.position.copy(CHEST); body.add(arms);
      const club = new T.Group(); arms.add(club);

      Object.assign(this, { root, body, pelvis, tilt, twist, arms, club, headG, pose: this.zeroPose(), follow: null });
      scene.add(root);
      this.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.setLook(this.look);
      return this;
    },

    zeroPose() { return { stand: 0, alpha: 0, hinge: 0, turn: 0, hip: 0, shift: 0, lead: 0, trail: 0, heel: 0, lheel: 0, drop: 0, run: 0, head: 0, roll: 0, hop: 0, stride: 0, twirl: 0, step: 0 }; },

    /** Appearance: gender ("m"/"f"), skin, shirt, pants, hat ("cap"/"visor"/"none"), hatColor, shoes, hair colors. */
    setLook(look) {
      this.look = { ...this.look, ...look };
      const L = this.look;
      MAT.skin.color.set(L.skin); MAT.shirt.color.set(L.shirt); MAT.pants.color.set(L.pants);
      MAT.cap.color.set(L.hatColor); MAT.shoe.color.set(L.shoes); MAT.hair.color.set(L.hair);
      if (!this.root) return;
      const f = L.gender === "f";
      this.torso.scale.set(f ? 0.78 : 0.82, f ? 0.95 : 1, f ? 1.05 : 1.18);
      this.pelvisMesh.scale.set(f ? 0.9 : 0.85, 0.7, f ? 1.22 : 1.15);
      this.body.scale.setScalar(f ? 0.95 : 1);
      this.pony.visible = f;
      this.capMesh.visible = this.brim.visible = L.hat === "cap";
      this.visor.visible = L.hat === "visor";
      if (L.hat === "visor") this.brim.visible = true;
      this.hairMesh.visible = L.hat !== "cap" || f;
    },

    brand: "titleist",
    /** Club brand: looks only, no performance difference. */
    setBrand(key) { this.brand = Golf.ClubModels.BRANDS[key] ? key : "titleist"; },

    setStyle(key) {
      this.style = STYLES[key] || STYLES.scott;
      const lefty = this.style.hand < 0;
      this.root.scale.set(lefty ? -1 : 1, 1, 1);          // mirror: stand on the other side of the ball, same target
      for (const m of Object.values(MAT)) m.side = lefty ? T.DoubleSide : T.FrontSide;
      this.applyPose();
    },
    get lefty() { return this.style.hand < 0; },

    /** Rebuild arms and club for a club (length/head shape change the address). */
    configure(clubSpec) {
      const arms = this.arms, club = this.club;
      [...arms.children].forEach((c) => { if (c !== club) { arms.remove(c); c.geometry && c.geometry.dispose(); } });
      [...club.children].forEach((c) => { club.remove(c); c.traverse((o) => o.geometry && o.geometry.dispose()); });
      const type = clubSpec.type, putter = type === "putter";
      const L = { wood: clubSpec.id === "D" ? 1.18 : 1.1, hybrid: 1.04, iron: 1.0 - (clubSpec.loft - 21) * 0.0016, wedge: 0.95, putter: 0.93 }[type];
      const H = putter ? v(0.12, -0.66, 0) : v(0.17, -0.58, 0);
      const handsAbs = CHEST.clone().add(H);
      const drop = handsAbs.y - 0.025;
      const horiz = Math.sqrt(Math.max(0.01, L * L - drop * drop));
      const ballLocal = v(handsAbs.x + horiz, 0.025, 0);
      const s = ballLocal.clone().sub(handsAbs).normalize();
      const n = s.clone().cross(v(0, 0, 1)).normalize();
      this.n = n; this.s = s; this.ballLocal = ballLocal; this.putter = putter; this.clubType = type;

      // arms (shoulders -> hands); the lead arm stays straight, the trail arm folds a little
      const Ls = v(-0.02, 0.03, -0.19), Rs = v(-0.02, 0.03, 0.19);
      arms.add(ball(Ls, 0.075, MAT.shirt), ball(Rs, 0.075, MAT.shirt));
      arms.add(limb(Ls, Rs, 0.07, 0.07, MAT.shirt));
      const hand = H.clone();
      const elbowL = Ls.clone().lerp(hand, 0.5).add(v(0.0, 0, -0.02)), elbowR = Rs.clone().lerp(hand, 0.5).add(v(0.02, -0.02, 0.03));
      arms.add(limb(Ls, elbowL, 0.055, 0.05, MAT.shirt), limb(elbowL, hand, 0.045, 0.035, MAT.skin));
      arms.add(limb(Rs, elbowR, 0.055, 0.05, MAT.shirt), limb(elbowR, hand.clone().add(v(0.02, -0.03, 0)), 0.045, 0.035, MAT.skin));
      arms.add(ball(hand, 0.05, MAT.glove, 1, 1.3, 1));
      // club in the hands
      club.position.copy(hand);
      const tip = s.clone().multiplyScalar(L);
      Golf.ClubModels.build(club, clubSpec, s, tip, this.brand);   // cosmetic only
      club.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.applyPose();
    },

    /** Place the golfer addressing a ball (game coords) toward aim (radians). Left-handers stand on the other side. */
    place(ballG, aim) {
      const fx = Math.cos(-aim), fz = -Math.sin(-aim);    // local +X in world (three)
      this.root.rotation.set(0, -aim, 0);
      const side = this.style.hand < 0 ? -1 : 1;  // a mirrored (left-handed) rig has the ball on its other side
      this.root.position.set(ballG.x - fx * this.ballLocal.x * side, ballG.z - 0.02, ballG.y - fz * this.ballLocal.x * side);
    },

    /** Swing input -> pose. back 0..1.08, fwd 0..1 */
    drive(back, fwd, phase) {
      const S = this.style, P = this.pose;
      if (this.putter) {
        const a = (0.32 + back * 0.5) * back;
        if (phase === "back") P.alpha = a; else if (phase === "forward") P.alpha = a * (1 - fwd); else P.alpha *= 0.85;
        for (const k of ["hinge", "hip", "shift", "lead", "trail", "heel", "lheel", "drop", "run", "head", "roll", "stride", "twirl", "step"]) P[k] = 0;
        P.turn = P.alpha * 0.15;
        this.applyPose(); return;
      }
      const sc = U.clamp(back, 0, 1.08);
      const aTop = S.top * Math.pow(sc, 0.85);
      const hTop = S.hinge * U.smooth(0.15, 0.85, sc);
      const coilTop = aTop * S.coil, hipTop = aTop * S.hips;
      P.twirl = 0; P.step = 0;
      if (phase === "back") {
        if (S.run) {
          // run-up: club goes straight to the top while he backs away from the ball to start his run
          P.alpha = S.top * U.smooth(0, 0.35, sc); P.hinge = S.hinge * U.smooth(0, 0.35, sc);
          P.turn = P.alpha * S.coil; P.hip = P.alpha * S.hips * 0.6;
          P.run = S.run * U.smooth(0.1, 1, sc); P.stride = P.run * 2.2;   // backing up: shuffle steps
          P.shift = 0; P.lead = 0.15; P.trail = 0; P.heel = 0; P.lheel = 0; P.drop = 0; P.roll = 0; P.head = 0.25; P.hop = 0;
        } else {
          P.alpha = aTop; P.hinge = hTop; P.turn = coilTop; P.hip = hipTop;
          P.shift = -0.25 * sc;
          P.lead = 0.35 * sc * S.feet;
          P.trail = 0.05 * sc;
          P.lheel = S.leadHeel * U.smooth(0.4, 1, sc);   // Phil / Bubba: lead heel comes off the ground
          P.heel = 0; P.drop = 0; P.roll = S.roll * U.smooth(0.3, 1, sc);
          P.run = 0; P.stride = 0; P.head = 0; P.hop = 0;
        }
      } else if (phase === "forward") {
        if (S.run) {
          // the run: crossover shuffle steps toward the ball with the club up, then the swing at the end
          const k = U.smooth(0, 0.78, fwd), sw = U.smooth(0.72, 1, fwd);
          P.run = S.run * (1 - k); P.stride = S.run * 2.2 + (1 - P.run / S.run) * 9;
          P.hop = 0.12 * Math.abs(Math.sin(P.stride * Math.PI)) * (1 - sw);
          P.alpha = S.top * (1 - sw); P.hinge = S.hinge * (1 - Math.pow(sw, 2.5));
          P.turn = S.top * S.coil * (1 - sw) - 0.3 * sw; P.hip = S.top * S.hips * 0.6 * (1 - sw) - 0.8 * sw;
          P.shift = 0.6 * sw; P.lead = -0.1 * sw; P.trail = 0.35 * sw; P.heel = 0; P.lheel = 0; P.drop = 0; P.roll = 0; P.head = 0.25 * (1 - sw);
        } else {
          const hf = U.smooth(0, 0.55, fwd);
          P.hip = hipTop * (1 - hf) - S.postHip * U.smooth(0.25, 1, fwd);
          P.turn = coilTop * (1 - U.smooth(0.1, 0.95, fwd)) - 0.25 * U.smooth(0.7, 1, fwd);
          P.alpha = aTop * (1 - fwd);
          P.hinge = hTop * (1 - Math.pow(fwd, S.lag || 2.5));   // holding the lag
          P.shift = -0.25 * sc * (1 - hf) + 0.6 * U.smooth(0.2, 1, fwd);
          P.lead = 0.35 * sc * S.feet * (1 - U.smooth(0, 0.5, fwd)) - 0.1 * U.smooth(0.5, 1, fwd);
          P.trail = 0.35 * U.smooth(0.3, 1, fwd);
          P.lheel = S.leadHeel * (1 - U.smooth(0, 0.35, fwd));   // heel replants to start the downswing
          P.heel = 0;
          P.drop = S.drop * Math.sin(Math.PI * U.clamp(fwd * 1.1, 0, 1));   // Tiger's squat
          P.roll = S.roll * (1 - U.smooth(0, 0.8, fwd));
          P.run = 0; P.stride = 0; P.hop = 0; P.head = 0;
        }
      } else {
        for (const k of Object.keys(P)) P[k] *= 0.85;
      }
      this.applyPose();
    },

    startFollow(power) {
      const S = this.style;
      this.follow = { t: 0, dur: this.putter ? 0.6 : 0.8 / (S.tempo || 1), hold: this.putter ? 0.3 : S.hold, power: this.putter ? U.clamp(power, 0.2, 1) : Math.max(0.4, power) };
    },

    update(dt) {
      if (!this.follow) return;
      const f = this.follow, S = this.style, P = this.pose; f.t += dt;
      const k = U.smooth(0, 1, f.t / f.dur);
      if (this.putter) { P.alpha = -0.5 * f.power * k; P.hinge = 0; P.turn = -0.1 * k; P.head = 0.4 * U.smooth(0.5, 1, f.t / f.dur); }
      else {
        const pw = 0.55 + 0.45 * f.power;
        P.alpha = -S.finA * k * pw;
        P.hinge = -1.5 * U.smooth(0.25, 1, f.t / f.dur) * f.power;
        P.turn = -0.25 - (S.finT - 0.25) * k * pw;
        P.hip = -0.7 - 0.6 * k * pw;
        P.shift = 0.6 + 0.4 * k;
        P.lead = -0.1 - 0.05 * k;
        P.trail = 0.35 + 0.35 * k;               // trail knee drives into the lead leg
        P.heel = 0.9 * k * pw;                   // trail heel up, up on the toe
        P.drop = 0; P.roll = 0; P.run = 0; P.hop = 0; P.stride = 0; P.lheel = 0;
        P.head = 1.1 * U.smooth(0.15, 0.8, f.t / f.dur); // head comes up to watch the flight
        P.stand = (S.stand ?? 0.5) * U.smooth(0.3, 1, f.t / f.dur);   // rises out of the posture into a tall finish
        // signature finishes: Tiger's club twirl, Bubba/Gilmore stepping through
        if (S.twirl) P.twirl = Math.PI * 4 * U.smooth(f.dur, f.dur + Math.max(0.4, f.hold), f.t);
        if (S.walk) { P.step = S.walk * U.smooth(f.dur * 0.6, f.dur + 0.3, f.t); P.heel = Math.max(P.heel, 0.9 * P.step / S.walk); }
      }
      this.applyPose();
      if (f.t >= f.dur + (f.hold || 0)) this.follow = { ...f, done: true, t: f.dur + (f.hold || 0) };
    },

    resetAddress() { this.follow = null; this.pose = this.zeroPose(); this.applyPose(); },

    /** Lift the heel by angle th, pivoting at the toe (shoe is 0.3 long, 0.08 tall, toe toward +X). */
    footOnToe(shoe, th, dx) {
      const toeX = 0.02 + 0.15 + dx, half = 0.15, hh = 0.04, c = Math.cos(th), sn = Math.sin(th);
      shoe.rotation.z = -th;                                   // negative z rotation lifts the -X (heel) end
      shoe.position.x = toeX - half * c + hh * sn;             // keep the toe's bottom edge on the ground
      shoe.position.y = half * sn + hh * c;
    },

    applyPose() {
      if (!this.n) return;
      const p = this.pose;
      this.arms.quaternion.setFromAxisAngle(this.n, p.alpha);
      const q = new T.Quaternion().setFromAxisAngle(this.n, p.hinge);
      if (p.roll && this.s) q.multiply(new T.Quaternion().setFromAxisAngle(this.s, p.roll));   // club-face roll (bowed / shut)
      if (p.twirl && this.s) q.multiply(new T.Quaternion().setFromAxisAngle(this.s, p.twirl));  // finish twirl
      this.club.quaternion.copy(q);
      this.twist.rotation.y = -p.turn * 0.8;
      const tt = TILT * (1 - (p.stand || 0) * 0.75);
      this.tilt.rotation.z = -tt;
      // chest, arms and head ride on the spine as it straightens up
      const cx = HIP.x + Math.sin(tt) * 0.46, cy = HIP.y + Math.cos(tt) * 0.46;
      this.arms.position.set(cx, cy, 0);
      this.headG.position.x = cx + Math.sin(tt) * 0.14 + 0.05; this.headG.position.y = cy + Math.cos(tt) * 0.14 + 0.06;
      this.headG.rotation.z = -0.55 * (1 - (p.stand || 0) * 0.6);
      this.pelvis.rotation.y = -p.hip;
      this.pelvis.position.z = HIP.z - p.shift * 0.06;
      this.tilt.position.z = HIP.z - p.shift * 0.05;
      this.headG.rotation.y = -p.head * 0.9;
      this.headG.position.z = -p.shift * 0.02;
      this.body.position.set(0, -p.drop + Math.max(0, p.hop), p.run);
      for (const L of this.legs) {
        // shuffle stride (run-up): legs swing alternately along the target line
        const sw = p.stride ? Math.sin(p.stride * Math.PI) * 0.45 * L.s : 0;
        if (L.s < 0) {
          L.hipJ.rotation.x = -p.lead * 0.35 + sw; L.kneeJ.rotation.x = p.lead * 0.35 + Math.abs(sw) * 0.6;
          L.hipJ.rotation.z = -p.drop * 2;
          this.footOnToe(L.shoe, p.lheel * 0.55, 0);
          L.shoe.position.z = L.s * 0.2 + sw * 0.35;
        } else {
          L.hipJ.rotation.x = p.trail * 0.4 + sw; L.kneeJ.rotation.x = -p.trail * 0.3 + Math.abs(sw) * 0.6;
          L.hipJ.rotation.z = -p.drop * 2;
          // trail foot rolls up onto its toe (vertical at a full finish), pivoting at the toe
          this.footOnToe(L.shoe, Math.min(1.35, p.heel * 1.3), p.step * 0.12);
          L.shoe.rotation.x = p.heel * 0.12;
          L.shoe.position.z = L.s * 0.2 + sw * 0.35 - p.step * 0.55;   // steps through toward the target
        }
      }
    },
  };

  Golf.Golfer = Golfer;
})();
