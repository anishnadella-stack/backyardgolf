/* ============================================================================
 * Golfer — a skinned, skeletal golfer with IK, and a swing built per player and per shot.
 *
 * Rig: one SkinnedMesh (body, clothes, head, hands) bound to a skeleton of 20 bones
 *   hips > spine > chest > neck > head, chest > clav > upper arm > forearm > hand (x2),
 *   hips > thigh > shin > foot (x2).
 * Every frame the swing model gives a set of body parameters (pelvis turn/shift/drop, chest turn
 * and side bend, posture, knee flex, heel lifts, head) plus the club's position in the swing plane.
 * The bones are posed from those parameters, then:
 *   - two-bone IK puts both hands on the grip (the club is moved to the lead hand if it cannot reach,
 *     so club and hands never separate),
 *   - two-bone IK plants the feet (feet stay locked to the ground; the pelvis drops if a leg would stretch),
 *   - the head aims at the ball until impact, then turns to follow the shot.
 * The strike happens when the downswing input reaches 1, which is exactly the impact pose, so the
 * clubhead meets the ball on the frame the ball launches.
 *
 * Local frame: +X toward the ball, +Y up, -Z toward the target (right-handed). A left-hander is the
 * same rig mirrored in X — stance, grip (left hand low), club and every motion mirror together.
 *
 * Swing signatures come from published swing-sequence analysis (see STYLES). They are cosmetic only.
 * ==========================================================================*/
(function () {
  const T = THREE;
  const U = Golf.util;
  const v = (x, y, z) => new T.Vector3(x, y, z);
  const sm = U.smooth, cl = U.clamp, lerp = U.lerp;
  // motion curves (cubic): no linear blends between phases
  const ease = (x) => x * x * (3 - 2 * x), easeOut = (x) => 1 - (1 - x) * (1 - x) * (1 - x), easeIn = (x, p = 2) => Math.pow(x, p);
  const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const seg = (x, d) => cl((x - d) / (1 - d), 0, 1);

  // ---------------------------------------------------------------------------
  // Swing profiles. Each player is a set of independent biomechanical parameters (not a speed change):
  //  tempo     back / down / follow / hold (s, natural timing; the game's swing input drives back & down)
  //  turn      shoulders & hips at the top, hips & chest open at impact, chest & hips at the finish (rad)
  //  arms      top (arm swing in the plane, rad), plane (backswing plane, + = more upright), shallow (downswing drop)
  //  wrist     hinge (rad), set (0 early … 1 late), lag (how long the angle is held), release (start of release)
  //  weight    back (load into the trail side), through (finish over the lead side), bump (lateral pelvis move)
  //  pelvis    drop (squat in transition), lift (lead-leg "jump" through impact), tilt (spine tilt at address)
  //  seq       downswing start delays for chest / arms / club after the pelvis (kinematic sequence)
  //  finish    arms (rad past impact), stand (how tall), bend (reverse-C), recoil (club drop after the hold)
  //  feet      leadHeel (lifts going back), leadSpin (lead foot opens through the ball), trailSlide (trail foot
  //            slides toward the target), trailRoll (up on the trail toe), step (walks through)
  // Reference: published face-on / down-the-line swing sequences of each player. These are visual,
  // reference-informed approximations — they are not motion-capture data.
  const P0 = {
    tempo: { back: 0.85, down: 0.28, follow: 0.75, hold: 1.0 },
    turn: { shoulders: 1.55, hips: 0.72, impHips: 0.72, impChest: 0.3, finChest: 1.75, finHips: 1.35 },
    arms: { top: 1.7, plane: 0.0, shallow: 0.08, ride: 0.8 },
    wrist: { hinge: 1.85, set: 0.55, lag: 3.0, release: 0.33 },
    weight: { back: 0.55, through: 1.0, bump: 0.5 },
    pelvis: { drop: 0.04, lift: 0.05, tilt: 1.0 },
    seq: { chest: 0.08, arms: 0.16, club: 0.42 },
    finish: { arms: 1.55, stand: 0.85, bend: 0.06, recoil: 0.25 },
    feet: { leadHeel: 0, leadSpin: 0.18, trailSlide: 0, trailRoll: 1, step: 0 },
  };
  const prof = (o) => { const r = {}; for (const k in P0) r[k] = { ...P0[k], ...(o[k] || {}) }; for (const k in o) if (!(k in P0)) r[k] = o[k]; return r; };
  const STYLES = {
    // Adam Scott — one-piece, wide takeaway with the triangle intact and a late set; upright, controlled
    // backswing with the hands high; a balanced, unhurried transition where the lower body starts first;
    // posture held through the ball; a tall, classic finish with the chest high and left, held.
    scott: prof({ name: "Adam Scott", hand: 1, tempo: { back: 0.9, down: 0.29, follow: 0.85, hold: 1.4 },
      turn: { shoulders: 1.55, hips: 0.72, impHips: 0.68, impChest: 0.25, finChest: 1.78, finHips: 1.38 },
      arms: { top: 1.72, plane: 0.06, shallow: 0.07, ride: 0.8 }, wrist: { hinge: 1.85, set: 0.7, lag: 3.0, release: 0.38 },
      weight: { back: 0.5, through: 1.0, bump: 0.45 }, pelvis: { drop: 0.03, lift: 0.05, tilt: 1.0 },
      seq: { chest: 0.1, arms: 0.2, club: 0.45 }, finish: { arms: 1.6, stand: 0.95, bend: 0.04, recoil: 0.2 },
      feet: { leadHeel: 0, leadSpin: 0.14, trailSlide: 0, trailRoll: 1, step: 0 },
      routine: { waggles: 1, looks: 2 }, react: "nod", build: { h: 1.04, sh: 1.02, girth: 0.97 },
      look: { skin: "#d9a882", shirt: "#8f9aa3", pants: "#f2f2ef", hat: "cap", hatColor: "#f4f4f4", shoes: "#f6f6f6", hair: "#4a3523", hairStyle: "short" } }),
    // Tiger Woods — compact, athletic set-up; shaft parallel and on line at the top; a very big shoulder coil
    // over a restricted hip turn (big separation); in transition he squats and the arms drop while the chest
    // stays closed; violent hip rotation and a whip-like release; balanced, held finish (and the club twirl).
    tiger: prof({ name: "Tiger Woods", hand: 1, tempo: { back: 0.82, down: 0.25, follow: 0.7, hold: 0.9 },
      turn: { shoulders: 1.72, hips: 0.6, impHips: 0.82, impChest: 0.3, finChest: 1.72, finHips: 1.42 },
      arms: { top: 1.6, plane: 0.0, shallow: 0.14, ride: 0.84 }, wrist: { hinge: 1.95, set: 0.4, lag: 3.6, release: 0.43 },
      weight: { back: 0.45, through: 1.05, bump: 0.6 }, pelvis: { drop: 0.085, lift: 0.08, tilt: 0.97 },
      seq: { chest: 0.14, arms: 0.22, club: 0.5 }, finish: { arms: 1.45, stand: 0.75, bend: 0.05, recoil: 0.3 },
      feet: { leadHeel: 0, leadSpin: 0.32, trailSlide: 0, trailRoll: 1, step: 0 }, twirl: 1,
      routine: { waggles: 2, looks: 1 }, react: "fist", build: { h: 1.02, sh: 1.08, girth: 1.03 },
      look: { skin: "#7a5136", shirt: "#141518", pants: "#b9b8b2", hat: "cap", hatColor: "#141518", shoes: "#f2f2f2", hair: "#120d0a", hairStyle: "buzz" } }),
    // Rory McIlroy — explosive rotation: a full shoulder turn with a big hip turn, a free, slightly flowing
    // transition with a pronounced bump, very high speed, then he snaps the lead leg straight (the "jump")
    // and rotates to a high, athletic finish with the club behind his head and the trail foot up on its toe.
    rory: prof({ name: "Rory McIlroy", hand: 1, tempo: { back: 0.8, down: 0.235, follow: 0.7, hold: 1.0 },
      turn: { shoulders: 1.78, hips: 0.85, impHips: 0.9, impChest: 0.38, finChest: 1.92, finHips: 1.52 },
      arms: { top: 1.8, plane: 0.05, shallow: 0.12, ride: 0.82 }, wrist: { hinge: 1.8, set: 0.5, lag: 3.3, release: 0.43 },
      weight: { back: 0.55, through: 1.1, bump: 0.75 }, pelvis: { drop: 0.07, lift: 0.12, tilt: 1.0 },
      seq: { chest: 0.12, arms: 0.2, club: 0.48 }, finish: { arms: 1.7, stand: 0.98, bend: 0.1, recoil: 0.2 },
      feet: { leadHeel: 0.12, leadSpin: 0.26, trailSlide: 0.03, trailRoll: 1.15, step: 0 },
      routine: { waggles: 1, looks: 1 }, react: "fist", build: { h: 0.98, sh: 1.03, girth: 0.98 },
      look: { skin: "#e2b08d", shirt: "#e98aa8", pants: "#e9e7e1", hat: "cap", hatColor: "#f4f4f4", shoes: "#f4f4f4", hair: "#3a2a1c", hairStyle: "short" } }),
    // Scottie Scheffler — the footwork is the signature: lots of lateral pelvis movement into the lead side, the
    // lead foot spins out open through the ball and the trail foot slides and steps toward the target after
    // impact. A slightly flatter, shorter backswing, an early-ish release with the body still rotating, and a
    // balanced finish that ends with the trail foot walked through.
    scheffler: prof({ name: "Scottie Scheffler", hand: 1, tempo: { back: 0.9, down: 0.27, follow: 0.75, hold: 0.9 },
      turn: { shoulders: 1.6, hips: 0.78, impHips: 0.85, impChest: 0.34, finChest: 1.75, finHips: 1.48 },
      arms: { top: 1.55, plane: -0.06, shallow: 0.08, ride: 0.82 }, wrist: { hinge: 1.8, set: 0.45, lag: 2.6, release: 0.28 },
      weight: { back: 0.7, through: 1.25, bump: 1.0 }, pelvis: { drop: 0.05, lift: 0.04, tilt: 0.97 },
      seq: { chest: 0.08, arms: 0.16, club: 0.38 }, finish: { arms: 1.5, stand: 0.82, bend: 0.03, recoil: 0.3 },
      feet: { leadHeel: 0.05, leadSpin: 0.95, trailSlide: 0.24, trailRoll: 1.25, step: 0.32 },
      routine: { waggles: 2, looks: 2 }, react: "nod", build: { h: 1.05, sh: 1.04, girth: 1.02 },
      look: { skin: "#e0b08f", shirt: "#f1d9d6", pants: "#1d2a44", hat: "cap", hatColor: "#f4f4f4", shoes: "#f4f4f4", hair: "#6a4a2e", hairStyle: "short" } }),
    // Happy Gilmore — backs away from the ball with the club already up, shuffles a run at it hockey-style,
    // and slap-shots it at the end of the run; big exaggerated follow-through and a cocky held pose.
    gilmore: prof({ name: "Happy Gilmore", hand: 1, run: 4.5, walk: 0.6, tempo: { back: 1.3, down: 0.6, follow: 0.75, hold: 0.7 },
      arms: { top: 2.1, plane: 0.1, shallow: 0, ride: 0.7 }, wrist: { hinge: 1.85, set: 0.2, lag: 2.2, release: 0.28 },
      finish: { arms: 1.7, stand: 0.8, bend: 0.05, recoil: 0.2 }, feet: { leadHeel: 0.2, leadSpin: 0.3, trailSlide: 0, trailRoll: 1, step: 0.6 },
      routine: { waggles: 0, looks: 1, bounce: 1 }, react: "celebrate", build: { h: 1.0, sh: 1.0, girth: 1.0 },
      look: { skin: "#e6b896", shirt: "#7a1f1f", pants: "#8a7d5c", hat: "none", hatColor: "#111111", shoes: "#2d2d2d", hair: "#2b1d12", hairStyle: "shaggy" } }),
    // Phil Mickelson (left-handed) — long, loose "old school" backswing past parallel, lead heel up early,
    // late wrist set and huge lag; great extension and a free, flowing finish. Soft hands round the greens.
    phil: prof({ name: "Phil Mickelson", hand: -1, flair: 1, tempo: { back: 0.95, down: 0.29, follow: 0.8, hold: 0.9 },
      turn: { shoulders: 1.6, hips: 0.85, impHips: 0.7, impChest: 0.25, finChest: 1.9, finHips: 1.45 },
      arms: { top: 2.05, plane: 0.05, shallow: 0.08, ride: 0.76 }, wrist: { hinge: 2.05, set: 0.8, lag: 3.4, release: 0.38 },
      weight: { back: 0.55, through: 0.95, bump: 0.45 }, finish: { arms: 1.55, stand: 0.75, bend: 0.06, recoil: 0.25 },
      feet: { leadHeel: 0.45, leadSpin: 0.2, trailSlide: 0, trailRoll: 1, step: 0 },
      routine: { waggles: 2, looks: 2 }, react: "thumbs", build: { h: 1.04, sh: 1.06, girth: 1.12 },
      look: { skin: "#e0b08c", shirt: "#f4f4f4", pants: "#5b5e63", hat: "cap", hatColor: "#f2f2f2", shoes: "#151515", hair: "#5a4632", hairStyle: "short" } }),
    // Bubba Watson (left-handed) — wide takeaway, very late set, hands to the sky, lead heel high and a massive
    // hip turn; violent hip clearance, then the trail foot comes off the ground and he shuffles round.
    bubba: prof({ name: "Bubba Watson", hand: -1, walk: 0.35, tempo: { back: 0.95, down: 0.27, follow: 0.75, hold: 0.6 },
      turn: { shoulders: 1.65, hips: 1.0, impHips: 0.95, impChest: 0.35, finChest: 2.1, finHips: 1.7 },
      arms: { top: 2.15, plane: 0.12, shallow: 0.05, ride: 0.76 }, wrist: { hinge: 1.9, set: 0.95, lag: 2.8, release: 0.33 },
      weight: { back: 0.6, through: 1.1, bump: 0.6 }, finish: { arms: 1.65, stand: 0.85, bend: 0.12, recoil: 0.2 },
      feet: { leadHeel: 0.6, leadSpin: 0.55, trailSlide: 0.1, trailRoll: 1.3, step: 0.35 },
      routine: { waggles: 1, looks: 2 }, react: "point", build: { h: 1.08, sh: 1.0, girth: 0.94 },
      look: { skin: "#e3b48f", shirt: "#f7f7f7", pants: "#16171a", hat: "visor", hatColor: "#f7f7f7", shoes: "#f2f2f2", hair: "#2d2018", hairStyle: "curly" } }),
  };
  STYLES.smooth = STYLES.scott; STYLES.power = STYLES.tiger; STYLES.runup = STYLES.gilmore; STYLES.dj = STYLES.tiger;   // old saved keys
  STYLES.bowed = STYLES.tiger; STYLES.leftyFeel = STYLES.phil; STYLES.leftyFree = STYLES.bubba;
  const STYLE_KEYS = ["scott", "tiger", "rory", "scheffler", "gilmore", "phil", "bubba"];

  // ---------------------------------------------------------------------------
  // Shot set-ups: stance width, ball position, how big the swing can get, finish size, face, posture.
  // turnK / hipK scale body rotation, footK the footwork, wK the weight shift, armK the arm swing.
  function setupFor(club, type, lie, S) {
    const t = club.type, id = club.id;
    const base = { stance: 0.21, ballZ: 0, maxTop: 1, maxHinge: 1, fin: 1, open: 0, roll: 0, tilt: 0.64, flex: 0.22, press: 0, punch: 0, putt: false, chip: false, dig: 0,
      turnK: 1, hipK: 1, footK: 1, wK: 1, family: t };
    if (t === "putter") return { ...base, putt: true, stance: 0.15, tilt: 0.82, flex: 0.18, fin: 0.5, family: "putt" };
    if (id === "D") Object.assign(base, { stance: 0.27, ballZ: -0.16, tilt: 0.56, flex: 0.2, family: "driver" });
    else if (t === "wood" || t === "hybrid") Object.assign(base, { stance: 0.25, ballZ: -0.1, tilt: 0.6, maxTop: 0.97, fin: 0.96 });
    else if (t === "iron") {
      const k = cl((club.loft - 18) / 28, 0, 1);   // long -> short irons: narrower, ball back, more bent over, a touch shorter
      Object.assign(base, { stance: lerp(0.24, 0.19, k), ballZ: lerp(-0.07, 0, k), tilt: lerp(0.62, 0.7, k), maxTop: lerp(0.97, 0.92, k), fin: lerp(0.95, 0.88, k), turnK: lerp(1, 0.95, k), footK: lerp(1, 0.8, k), family: k < 0.45 ? "longiron" : "iron" });
    } else if (t === "wedge") Object.assign(base, { stance: 0.18, ballZ: 0.02, tilt: 0.72, flex: 0.24, maxTop: 0.86, maxHinge: 0.96, fin: 0.8, turnK: 0.9, hipK: 0.85, footK: 0.55, wK: 0.85, family: "wedge" });
    if (type === "chip") Object.assign(base, { stance: 0.1, ballZ: 0.06, maxTop: 0.3, maxHinge: 0.22, fin: 0.3, tilt: 0.76, press: 0.4, chip: true, open: 0.15, turnK: 0.38, hipK: 0.15, footK: 0, wK: 0.2, family: "chip" });
    else if (type === "pitch") Object.assign(base, { stance: 0.14, maxTop: 0.6, maxHinge: 0.78, fin: 0.58, tilt: 0.73, press: 0.15, open: 0.12, turnK: 0.65, hipK: 0.5, footK: 0.2, wK: 0.5, family: "pitch" });
    else if (type === "flop") Object.assign(base, { stance: 0.22, ballZ: -0.04, maxTop: 0.86, maxHinge: 1.05, fin: 0.9, open: 0.38, roll: 0.65 * (S.flair ? 1.15 : 1), tilt: 0.7, flex: 0.3, turnK: 0.72, hipK: 0.6, footK: 0.15, wK: 0.5, family: "flop" });
    else if (type === "punch") Object.assign(base, { ballZ: base.ballZ + 0.07, maxTop: 0.68, maxHinge: 0.8, fin: 0.42, press: 0.25, punch: 1, footK: 0.5 });
    else if (type === "stinger") Object.assign(base, { ballZ: base.ballZ + 0.03, fin: 0.9, press: 0.08, lowFin: 1 });   // full swing, hands finish a touch lower
    else if (type === "splash" || lie === "bunker") Object.assign(base, { stance: Math.max(base.stance, 0.23), open: 0.32, roll: 0.45, dig: 0.035, maxTop: Math.min(base.maxTop, 0.88), fin: 0.85, flex: 0.3, turnK: 0.82, footK: 0.25, wK: 0.6, family: "bunker" });
    return base;
  }

  // ---------------------------------------------------------------------------
  // Skeleton + skinned body
  const BONES = ["hips", "spine", "chest", "neck", "head", "clavL", "uArmL", "fArmL", "handL", "clavR", "uArmR", "fArmR", "handR", "thighL", "shinL", "footL", "thighR", "shinR", "footR"];
  // rest (bind) layout, absolute, standing tall facing +X. L = lead (target, -Z) side.
  function restLayout(b) {
    const g = b.girth, sh = b.sh;
    const P = {
      hips: v(0, 0.97, 0), spine: v(0, 1.09, 0), chest: v(0, 1.33, 0), neck: v(0.0, 1.55, 0), head: v(0.01, 1.64, 0),
      clavL: v(0, 1.5, -0.04 * sh), uArmL: v(0, 1.5, -0.205 * sh), fArmL: v(0, 1.19, -0.215 * sh), handL: v(0, 0.92, -0.22 * sh),
      clavR: v(0, 1.5, 0.04 * sh), uArmR: v(0, 1.5, 0.205 * sh), fArmR: v(0, 1.19, 0.215 * sh), handR: v(0, 0.92, 0.22 * sh),
      thighL: v(0, 0.93, -0.1 * g), shinL: v(0.01, 0.5, -0.105 * g), footL: v(0, 0.075, -0.11 * g),
      thighR: v(0, 0.93, 0.1 * g), shinR: v(0.01, 0.5, 0.105 * g), footR: v(0, 0.075, 0.11 * g),
    };
    const parent = { spine: "hips", chest: "spine", neck: "chest", head: "neck", clavL: "chest", uArmL: "clavL", fArmL: "uArmL", handL: "fArmL",
      clavR: "chest", uArmR: "clavR", fArmR: "uArmR", handR: "fArmR", thighL: "hips", shinL: "thighL", footL: "shinL", thighR: "hips", shinR: "thighR", footR: "shinR" };
    return { P, parent };
  }

  // A tiny geometry builder that records which bone(s) each vertex follows.
  function Builder() {
    const pos = [], nor = [], uvs = [], si = [], sw = [], idx = [], groups = []; let mat = 0, gStart = 0;
    return {
      setMat(m) { if (idx.length > gStart) groups.push({ start: gStart, count: idx.length - gStart, mat }); gStart = idx.length; mat = m; },
      add(geo, weightFn) {   // geo: non-indexed or indexed BufferGeometry already in rest space
        const g = geo.index ? geo : geo; const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, base = pos.length / 3;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i); pos.push(x, y, z); nor.push(n.getX(i), n.getY(i), n.getZ(i));
          uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : y * 6);
          const w = weightFn(x, y, z); si.push(w[0], w[2] ?? 0, 0, 0); sw.push(1 - (w[3] || 0), w[3] || 0, 0, 0);
        }
        if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
        else for (let i = 0; i < p.count; i++) idx.push(base + i);
        geo.dispose();
      },
      /** Pre-skinned triangles (4 influences per vertex) from HumanMesh, grouped by material name. */
      addRaw(o, matIndex) {
        const base = pos.length / 3;
        for (let i = 0; i < o.pos.length; i++) pos.push(o.pos[i]);
        for (let i = 0; i < o.nor.length; i++) nor.push(o.nor[i]);
        for (let i = 0; i < o.pos.length / 3; i++) { uvs.push(0, o.pos[i * 3 + 1] * 6); for (let c = 0; c < 4; c++) { si.push(o.si[i * 4 + c]); sw.push(o.sw[i * 4 + c]); } }
        for (const [m, list] of Object.entries(o.tris)) { this.setMat(matIndex(m)); for (const k of list) idx.push(base + k); }
      },
      build() {
        this.setMat(-1);
        const G = new T.BufferGeometry();
        G.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
        G.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
        G.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
        G.setAttribute("skinIndex", new T.Uint16BufferAttribute(si, 4));
        G.setAttribute("skinWeight", new T.Float32BufferAttribute(sw, 4));
        G.setIndex(idx);
        for (const gr of groups) if (gr.mat >= 0) G.addGroup(gr.start, gr.count, gr.mat);
        return G;
      },
    };
  }
  // geometry helpers in rest space
  const segGeo = (a, b, r0, r1, seg = 12, ex = 1) => {      // tapered capsule-ish tube from a to b (ex = elliptical depth)
    const d = b.clone().sub(a), L = d.length();
    const g = new T.CylinderGeometry(r1, r0, L, seg, 4, false);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) * ex);
    g.computeVertexNormals();
    const q = new T.Quaternion().setFromUnitVectors(v(0, 1, 0), d.clone().normalize());
    g.applyQuaternion(q); g.translate(a.x + d.x / 2, a.y + d.y / 2, a.z + d.z / 2);
    return g;
  };
  const sphGeo = (c, r, sx = 1, sy = 1, sz = 1, ws = 14, hs = 10) => { const g = new T.SphereGeometry(r, ws, hs); g.scale(sx, sy, sz); g.translate(c.x, c.y, c.z); return g; };
  const boxGeo = (c, w, h, d) => { const g = new T.BoxGeometry(w, h, d, 2, 2, 2); g.translate(c.x, c.y, c.z); return g; };
  // weight along a segment: follows bone A, blending into bone B near B's end
  const along = (a, b, iA, iB, start = 0.72) => {
    const d = b.clone().sub(a), L2 = d.lengthSq();
    return (x, y, z) => { const t = ((x - a.x) * d.x + (y - a.y) * d.y + (z - a.z) * d.z) / L2; const w = 0.5 * sm(start, 1.05, t); return [iA, 0, iB, w]; };
  };
  const rigid = (i) => () => [i, 0, i, 0];

  const MATS = () => ({
    // skin: a soft sheen and a little warm "subsurface" glow; fabrics: cloth sheen so they read as fabric, not plastic
    skin: new T.MeshPhysicalMaterial({ color: 0xc4916c, roughness: 0.55, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new T.Color(0xffc9a8), emissive: 0x2a0c04, emissiveIntensity: 0.25, side: T.DoubleSide }),
    shirt: new T.MeshPhysicalMaterial({ color: 0xeef1f4, roughness: 0.78, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new T.Color(0xffffff), side: T.DoubleSide }),
    pants: new T.MeshPhysicalMaterial({ color: 0x27303f, roughness: 0.8, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new T.Color(0x9aa4b4), side: T.DoubleSide }),
    shoe: new T.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.42, side: T.DoubleSide }),
    sole: new T.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.7, side: T.DoubleSide }),
    glove: new T.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.55, side: T.DoubleSide }),
    belt: new T.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, side: T.DoubleSide }),
    hair: new T.MeshStandardMaterial({ color: 0x2a1d14, roughness: 0.95, side: T.DoubleSide }),
    hat: new T.MeshStandardMaterial({ color: 0x23402f, roughness: 0.7, side: T.DoubleSide }),
    eye: new T.MeshStandardMaterial({ color: 0x151515, roughness: 0.25, side: T.DoubleSide }),
    lip: new T.MeshStandardMaterial({ color: 0x9a5a4a, roughness: 0.6, side: T.DoubleSide }),
    eyeW: new T.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.3 }),
    stubble: new T.MeshStandardMaterial({ color: 0x2a1d14, roughness: 1, transparent: true, opacity: 0.38, depthWrite: false }),
    button: new T.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.3 }),
    lens: new T.MeshStandardMaterial({ color: 0x15181c, roughness: 0.08, metalness: 0.6 }),
  });
  const MAT_ORDER = ["skin", "shirt", "pants", "shoe", "sole", "glove", "belt", "hair", "hat", "eye", "lip", "eyeW", "stubble", "button", "lens"];
  // striped / patterned polos (canvas textures, cached per colour pair)
  const _tex = {};
  function shirtTex(pattern, base, stripe) {
    const k = pattern + base + stripe; if (_tex[k]) return _tex[k];
    const cv = document.createElement("canvas"); cv.width = 64; cv.height = 256; const g = cv.getContext("2d");
    g.fillStyle = base; g.fillRect(0, 0, 64, 256); g.fillStyle = stripe;
    if (pattern === "stripes") for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 64, 10);
    else if (pattern === "pinstripe") for (let y = 0; y < 256; y += 16) g.fillRect(0, y, 64, 3);
    else if (pattern === "block") g.fillRect(0, 96, 64, 64);
    else if (pattern === "dots") for (let y = 8; y < 256; y += 20) for (let x = (y / 20) % 2 ? 6 : 16; x < 64; x += 20) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1, 1); return (_tex[k] = t);
  }

  function buildBody(build, look) {
    const { P, parent } = restLayout(build);
    const I = {}; BONES.forEach((n, i) => (I[n] = i));
    const B = Builder(), M = (n) => B.setMat(MAT_ORDER.indexOf(n));
    const torsoW = (x, y) => (y < 1.09 ? [I.hips, 0, I.spine, 0.5 * sm(0.99, 1.12, y)] : [I.spine, 0, I.chest, 0.5 * sm(1.22, 1.4, y)]);
    const g = build.girth, sh = build.sh;
    // --- the body itself: one smooth skinned surface (anatomy + polo + trousers + shoes + face + hands)
    const HM = Golf.HumanMesh.build(P, I, build, look);
    B.addRaw(HM, (m) => MAT_ORDER.indexOf(m));
    // --- polo details: collar band and points, placket and buttons, sleeve hems
    M("shirt");
    for (const sd of ["L", "R"]) {   // hem bands hide the sleeve/skin seam
      const a = P["uArm" + sd], e = P["fArm" + sd], c = a.clone().lerp(e, 0.47), r = 0.06 * (0.9 + 0.1 * g);
      const hem = new T.TorusGeometry(r * 0.96, 0.009, 6, 22); hem.rotateX(Math.PI / 2); hem.translate(c.x, c.y, c.z);
      B.add(hem, () => [I["uArm" + sd], 0, I["uArm" + sd], 0]);
    }
    { const col = new T.TorusGeometry(0.068, 0.016, 8, 28); col.rotateX(Math.PI / 2); col.scale(0.95, 2.0, 1.14); col.translate(-0.006, 1.555, 0); B.add(col, rigid(I.chest)); }
    for (const zs of [-1, 1]) { const pt = new T.ConeGeometry(0.024, 0.055, 3); pt.rotateZ(Math.PI * 0.62); pt.rotateY(zs * 0.5); pt.translate(0.06, 1.532, zs * 0.03); B.add(pt, rigid(I.chest)); }
    B.add(boxGeo(v(0.077 * g + 0.012, 1.48, 0), 0.005, 0.11, 0.026), rigid(I.chest));
    M("button"); for (const y of [1.51, 1.465]) B.add(sphGeo(v(0.077 * g + 0.016, y, 0), 0.0055, 0.5, 1, 1, 6, 5), rigid(I.chest));
    // --- belt with a buckle
    M("belt"); { const bt = new T.CylinderGeometry(0.14 * g, 0.14 * g, 0.036, 28, 1, true); bt.scale(0.79, 1, 1.19); bt.translate(-0.002, 1.004, 0); bt.computeVertexNormals(); B.add(bt, torsoW); }
    M("button"); B.add(boxGeo(v(0.112 * g, 1.004, 0), 0.008, 0.03, 0.038), torsoW);
    // --- eyes (in the sockets), brows
    const hc = P.head.clone().add(v(0.0, 0.1, 0));
    M("eyeW"); for (const zs of [-1, 1]) B.add(sphGeo(hc.clone().add(v(0.0815, 0.011, zs * 0.033)), 0.0118, 0.62, 0.7, 1, 14, 10), rigid(I.head));
    M("eye"); for (const zs of [-1, 1]) B.add(sphGeo(hc.clone().add(v(0.0882, 0.011, zs * 0.033)), 0.0054, 0.3, 1, 1, 10, 8), rigid(I.head));
    M("hair"); for (const zs of [-1, 1]) { const eb = new T.CapsuleGeometry(0.0045, 0.026, 3, 6); eb.rotateX(Math.PI / 2 + zs * 0.12); eb.translate(hc.x + 0.096, hc.y + 0.032, hc.z + zs * 0.034); B.add(eb, rigid(I.head)); }
    // facial hair
    const bd = look.beard || "none";
    if (bd === "stubble") { M("stubble"); B.add(sphGeo(hc.clone().add(v(0.04, -0.07, 0)), 0.067, 0.95, 0.8, 0.94, 16, 12), rigid(I.head)); }
    if (bd === "beard" || bd === "full") {
      M("hair"); const k = bd === "full" ? 1.12 : 1;
      B.add(sphGeo(hc.clone().add(v(0.042, -0.078, 0)), 0.066 * k, 0.95, 0.82, 0.95, 16, 12), rigid(I.head));
      B.add(sphGeo(hc.clone().add(v(0.08, -0.104, 0)), 0.031 * k, 0.95, 0.95, 1.2, 12, 8), rigid(I.head));
      B.add(sphGeo(hc.clone().add(v(0.096, -0.046, 0)), 0.02, 0.5, 0.35, 1.6, 10, 6), rigid(I.head));   // moustache
    }
    if (bd === "mustache") { M("hair"); B.add(sphGeo(hc.clone().add(v(0.097, -0.046, 0)), 0.022, 0.5, 0.38, 1.7, 10, 6), rigid(I.head)); }
    // hair
    M("hair");
    const hs = look.hairStyle || "short";
    if (hs !== "bald") {
      // short and buzz cuts are painted onto the head surface (HumanMesh); longer styles add volume on top
      if (hs !== "short" && hs !== "buzz") { const cap = new T.SphereGeometry(0.107, 22, 14, 0, Math.PI * 2, 0, 1.45); cap.scale(1, 1.08, 0.84); cap.rotateZ(0.2); cap.translate(hc.x - 0.012, hc.y + 0.014, hc.z); B.add(cap, rigid(I.head)); }
      if (hs === "shaggy" || hs === "curly") for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; B.add(sphGeo(hc.clone().add(v(-0.03 + Math.cos(a) * 0.075, 0.06 + (hs === "shaggy" ? -0.04 : 0.01), Math.sin(a) * 0.08)), hs === "shaggy" ? 0.04 : 0.034, 1, 0.8, 1, 8, 6), rigid(I.head)); }
      if (hs === "shaggy") B.add(sphGeo(hc.clone().add(v(-0.07, -0.03, 0)), 0.07, 0.7, 1.1, 1.1), rigid(I.head));   // over the collar
      if (hs === "long") {
        // flowing hair to the collar: layered locks, not one block
        for (let k = 0; k < 11; k++) {
          const a = -1.25 + (k / 10) * 2.5, z = Math.sin(a) * 0.085, x = -Math.cos(a) * 0.075 - 0.01;
          B.add(sphGeo(hc.clone().add(v(x, -0.06 - Math.abs(Math.cos(a)) * 0.02, z)), 0.03, 0.75, 2.1, 0.85, 8, 8), (xx, y) => [I.head, 0, I.neck, 0.35 * sm(1.66, 1.56, y)]);
        }
        for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; B.add(sphGeo(hc.clone().add(v(-0.02 + Math.cos(a) * 0.07, 0.07, Math.sin(a) * 0.075)), 0.035, 1, 0.75, 1, 8, 6), rigid(I.head)); }
      }
    }
    if (look.glasses) { M("lens"); for (const zs of [-1, 1]) B.add(sphGeo(hc.clone().add(v(0.092, 0.012, zs * 0.034)), 0.022, 0.3, 0.75, 1.1, 12, 8), rigid(I.head)); B.add(boxGeo(hc.clone().add(v(0.097, 0.016, 0)), 0.004, 0.005, 0.03), rigid(I.head)); }
    // headwear
    M("hat");
    if (look.hat === "cap") {
      const cap = new T.SphereGeometry(0.108, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2); cap.scale(1.02, 0.9, 0.96); cap.translate(hc.x - 0.005, hc.y + 0.03, hc.z); B.add(cap, rigid(I.head));
      const brim = new T.CylinderGeometry(0.075, 0.075, 0.01, 18, 1, false, 0, Math.PI); brim.scale(1.15, 1, 1.25); brim.rotateY(Math.PI / 2); brim.rotateZ(-0.12); brim.translate(hc.x + 0.085, hc.y + 0.035, hc.z); B.add(brim, rigid(I.head));
      B.add(sphGeo(hc.clone().add(v(-0.008, 0.128, 0)), 0.01, 1, 0.6, 1, 8, 6), rigid(I.head));   // button on top
      const band = new T.TorusGeometry(0.106, 0.006, 4, 24); band.rotateX(Math.PI / 2); band.scale(1.02, 1, 0.96); band.translate(hc.x - 0.005, hc.y + 0.03, hc.z); B.add(band, rigid(I.head));
    } else if (look.hat === "visor") {
      const band = new T.TorusGeometry(0.1, 0.012, 6, 22); band.rotateX(Math.PI / 2); band.scale(1, 1, 0.92); band.translate(hc.x - 0.005, hc.y + 0.04, hc.z); B.add(band, rigid(I.head));
      const brim = new T.CylinderGeometry(0.075, 0.075, 0.008, 18, 1, false, 0, Math.PI); brim.scale(1.1, 1, 1.25); brim.rotateY(Math.PI / 2); brim.rotateZ(-0.15); brim.translate(hc.x + 0.085, hc.y + 0.035, hc.z); B.add(brim, rigid(I.head));
    }
    const geo = B.build();
    // bones
    const bones = {}; const list = BONES.map((n) => (bones[n] = new T.Bone()));
    BONES.forEach((n) => { bones[n].name = n; const p = parent[n]; if (p) { bones[n].position.copy(P[n].clone().sub(P[p])); bones[p].add(bones[n]); } else bones[n].position.copy(P[n]); });
    const mats = MATS(); const matArr = MAT_ORDER.map((k) => mats[k]);
    const mesh = new T.SkinnedMesh(geo, matArr);
    mesh.add(bones.hips); mesh.bind(new T.Skeleton(list));
    mesh.castShadow = true; mesh.frustumCulled = false;
    // rest directions (bone local == rest world, no rotations in the bind pose)
    const rest = {}; for (const n of BONES) { const kid = bones[n].children.find((c) => c.isBone); rest[n] = kid ? kid.position.clone().normalize() : v(0, 1, 0); }
    return { mesh, bones, mats, rest, P };
  }

  // ---------------------------------------------------------------------------
  // IK & orientation helpers (all in the body group's space)
  const _m1 = new T.Matrix4(), _m2 = new T.Matrix4(), _q = new T.Quaternion(), _q2 = new T.Quaternion();
  /** World rotation that maps local axis a0 (with reference r0) onto world axis a1 (with reference r1). */
  function basisRot(a0, r0, a1, r1, out) {
    const x0 = a0.clone().normalize(), z0 = x0.clone().cross(r0).normalize(), y0 = z0.clone().cross(x0);
    const x1 = a1.clone().normalize(); let z1 = x1.clone().cross(r1); if (z1.lengthSq() < 1e-8) z1 = x1.clone().cross(v(0, 0, 1)); z1.normalize(); const y1 = z1.clone().cross(x1);
    _m1.makeBasis(x0, y0, z0); _m2.makeBasis(x1, y1, z1);
    return out.setFromRotationMatrix(_m2.multiply(_m1.transpose()));
  }
  function setWorldQuat(bone, qWorld) {
    bone.parent.getWorldQuaternion(_q2);
    bone.quaternion.copy(_q2.invert().multiply(qWorld));
    bone.updateMatrixWorld(true);
  }
  function wpos(o) { return o.getWorldPosition(new T.Vector3()); }
  /** Two-bone IK: root bone, its child and grandchild end positions. Returns the reached end point. */
  function twoBone(rootB, midB, endB, target, pole, refAxis) {
    const A = wpos(rootB), la = A.distanceTo(wpos(midB)), lb = wpos(midB).distanceTo(wpos(endB));
    let d = target.clone().sub(A); const dl = Math.min(d.length(), la + lb - 1e-4); d.normalize();
    const Tt = A.clone().addScaledVector(d, dl);
    const cosA = cl((la * la + dl * dl - lb * lb) / (2 * la * dl), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    let pv = pole.clone().sub(A); pv.addScaledVector(d, -pv.dot(d)); if (pv.lengthSq() < 1e-8) pv = v(1, 0, 0).addScaledVector(d, -d.x); pv.normalize();
    const E = A.clone().addScaledVector(d, cosA * la).addScaledVector(pv, sinA * la);
    const rRoot = rootB.userData.rest, rMid = midB.userData.rest;
    setWorldQuat(rootB, basisRot(rRoot, refAxis, E.clone().sub(A), pv, new T.Quaternion()));
    setWorldQuat(midB, basisRot(rMid, refAxis, Tt.clone().sub(E), pv, new T.Quaternion()));
    return Tt;
  }

  // ---------------------------------------------------------------------------
  const Golfer = {
    STYLES, STYLE_KEYS,
    style: STYLES.scott, styleKey: "scott",
    look: { ...STYLES.scott.look },
    brand: "titleist",
    shot: { type: "normal", lie: "tee" },

    create(scene) {
      this.scene = scene;
      const root = new T.Group();      // at the golfer's stance; mirrored for left-handers
      const body = new T.Group();      // the run-up moves this
      root.add(body);
      const club = new T.Group(); body.add(club);
      Object.assign(this, { root, body, club, pose: this.zeroPose(), follow: null, routine: null, reaction: null });
      scene.add(root);
      this.rebuildBody();
      return this;
    },

    rebuildBody() {
      if (this.mesh) { this.body.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.forEach((m) => m.dispose()); }
      const R = buildBody(this.bld(), this.look);
      this.mesh = R.mesh; this.bones = R.bones; this.mats = R.mats; this.restP = R.P;
      for (const n of BONES) this.bones[n].userData.rest = R.rest[n];
      this.body.add(this.mesh);
      this.mesh.scale.setScalar(this.bld().h || 1);
      this.applyMaterials();
      this.setMirror();
      if (this.clubSpec) this.configure(this.clubSpec); else this.applyPose();
    },

    zeroPose() { return { alpha: 0, hinge: 0, turn: 0, hip: 0, shift: 0, lead: 0, trail: 0, heel: 0, lheel: 0, drop: 0, run: 0, head: 0, roll: 0, hop: 0, stride: 0, twirl: 0, step: 0, stand: 0, bend: 0, waggle: 0, look: 0, slump: 0, fist: 0, carry: 0, aturn: 0, lside: 1, walk: 0, plane: 0, lspin: 0, tslide: 0, lift: 0, lock: 0, breathe: 0, sway: 0, face: 0 }; },

    applyMaterials() {
      const L = this.look, M = this.mats; if (!M) return;
      M.skin.color.set(L.skin).multiplyScalar(0.84);   // sunlit skin reads lighter on screen: keep it warm and natural
      M.shirt.color.set(L.shirt); M.pants.color.set(L.pants); M.hat.color.set(L.hatColor || "#222");
      M.shoe.color.set(L.shoes); M.hair.color.set(L.hair); M.belt.color.set(L.belt || (this.styleKey === "bubba" ? "#c8202a" : "#1a1a1a"));
      const lipC = new T.Color(L.skin).multiplyScalar(0.78); M.lip.color.copy(lipC);
      M.stubble.color.set(L.hair); M.button.color.set(new T.Color(L.shirt).getHSL({}).l > 0.6 ? "#d8d8d8" : "#f2f2f2");
      if (L.pattern && L.pattern !== "solid") { M.shirt.map = shirtTex(L.pattern, L.shirt, L.stripe || "#1d2b45"); M.shirt.color.set("#ffffff"); } else { M.shirt.map = null; M.shirt.color.set(L.shirt); }
      M.shirt.needsUpdate = true;
    },

    /** Appearance on top of the player's own look (colours, headwear, hair). */
    setLook(look) {
      const hatChanged = look && ((look.hat && look.hat !== this.look.hat) || (look.hairStyle && look.hairStyle !== this.look.hairStyle) || (look.beard !== undefined && look.beard !== this.look.beard) || (look.glasses !== undefined && !!look.glasses !== !!this.look.glasses) || (look.build && JSON.stringify(look.build) !== JSON.stringify(this.look.build)));
      this.look = { ...this.look, ...(look || {}) };
      if (hatChanged && this.mesh) this.rebuildBody(); else this.applyMaterials();
    },

    setStyle(key, lookOverride) {
      const st = STYLES[key] || STYLES.scott;
      this.styleKey = STYLE_KEYS.find((k) => STYLES[k] === st) || "scott";
      this.style = st;
      this.look = { ...st.look, ...(lookOverride || {}) };
      if (this.root) this.rebuildBody();
    },
    get lefty() { return this.style.hand < 0; },
    /** Body build: the look's own (height / shoulders / girth) wins over the swing style's. */
    bld() { const b = { h: 1, sh: 1, girth: 1, ...(this.style.build || {}), ...(this.look.build || {}) }; return b; },
    setMirror() { if (this.root) this.root.scale.set(this.style.hand < 0 ? -1 : 1, 1, 1); },

    setBrand(key) { this.brand = Golf.ClubModels.BRANDS[key] ? key : "titleist"; },

    /** What kind of shot is being played (changes the set-up and the motion, not the ball). */
    setShot(type, lie) {
      const ch = type !== this.shot.type || lie !== this.shot.lie;
      this.shot = { type: type || "normal", lie: lie || "fairway" };
      if (ch && this.clubSpec) this.configure(this.clubSpec);
    },

    /** Set up to a club: stance, posture and club length change the address. */
    configure(clubSpec) {
      this.clubSpec = clubSpec;
      const club = this.club;
      [...club.children].forEach((c) => { club.remove(c); c.traverse((o) => o.geometry && o.geometry.dispose()); });
      const type = clubSpec.type, putter = type === "putter";
      const SU = (this.setup = setupFor(clubSpec, this.shot.type, this.shot.lie, this.style));
      const L = { wood: clubSpec.id === "D" ? 1.18 : 1.1, hybrid: 1.04, iron: 1.0 - (clubSpec.loft - 21) * 0.0016, wedge: 0.95, putter: 0.93 }[type] * (SU.chip ? 0.97 : 1);
      // address, measured on the real skeleton: posture from the set-up, the lead arm hanging nearly straight
      this.tilt0 = SU.tilt;
      const sc = this.bld().h || 1;
      this.hipBase = v(-0.07, 0.95 * sc, 0);
      const saved = this.pose; this.pose = this.zeroPose();
      const mir = this.root.scale.x; this.root.scale.x = 1; this.poseTrunk();
      const toBody = (o) => this.body.worldToLocal(wpos(o));
      const shL = toBody(this.bones.uArmL), shR = toBody(this.bones.uArmR), mid = shL.clone().lerp(shR, 0.5);
      const armLen = wpos(this.bones.uArmL).distanceTo(wpos(this.bones.fArmL)) + wpos(this.bones.fArmL).distanceTo(wpos(this.bones.handL));
      this.root.scale.x = mir; this.root.updateMatrixWorld(true); this.pose = saved;
      const reach = armLen * (putter ? 0.93 : 0.975);
      const hx = mid.x + (putter ? 0.08 : 0.13) * sc - (SU.press || 0) * 0.02, hz = -0.03 - (SU.press || 0) * 0.08 - (putter ? 0 : 0.02);
      const dx = hx - shL.x, dz = hz - shL.z, hy = shL.y - Math.sqrt(Math.max(0.01, reach * reach - dx * dx - dz * dz));
      const handsAbs = v(hx, hy, hz).addScaledVector(v(0, 0, 0), 0);
      const chest = mid.clone(), H = handsAbs.clone().sub(chest);
      this.addrMid = mid.clone();
      this.spineAxis = toBody(this.bones.neck).sub(toBody(this.bones.hips)).normalize();   // turning axis at address
      const drop = handsAbs.y - 0.025;
      const horiz = Math.sqrt(Math.max(0.01, L * L - drop * drop));
      const ballLocal = v(handsAbs.x + horiz, 0.025, handsAbs.z + (SU.press ? 0.06 : 0.03));
      const s = ballLocal.clone().sub(handsAbs).normalize();
      const n = s.clone().cross(v(0, 0, 1)).normalize();
      Object.assign(this, { n, s, ballLocal, putter, clubType: type, H0: H, chest0: chest, clubLen: L });
      // feet: stance width, ball position (forward = toward the target), open stance for flops/bunkers
      const w = SU.stance * sc, bz = SU.ballZ;
      const fx = 0.05 * sc - (SU.chip ? 0.03 : 0);
      this.feet = {
        L: { x: fx - SU.open * 0.08, z: -w - bz, flare: -0.45 - SU.open * 0.5 },
        R: { x: fx, z: w - bz, flare: -0.15 },
      };
      if (SU.dig) this.feet.L.y = this.feet.R.y = -SU.dig;
      // club
      const tip = s.clone().multiplyScalar(L);
      Golf.ClubModels.build(club, clubSpec, s, tip, this.brand);
      club.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
      this.applyPose();
    },

    /** Place the golfer addressing a ball (game coords) toward aim (radians). Left-handers stand on the other side. */
    place(ballG, aim) {
      const fx = Math.cos(-aim), fz = -Math.sin(-aim);
      this.root.rotation.set(0, -aim, 0);
      const side = this.style.hand < 0 ? -1 : 1;
      this.root.position.set(ballG.x - fx * this.ballLocal.x * side, ballG.z - 0.02, ballG.y - fz * this.ballLocal.x * side);
      // a new ball position (re-aiming swings the body round the ball, so compare the ball, not the body): walk in and set up
      const lb = this._lastBall, moved = lb && Math.hypot(ballG.x - lb.x, ballG.y - lb.y) > 1.5;
      this._lastBall = { x: ballG.x, y: ballG.y };
      if (moved && !this.noWalk) { this.follow = null; this.reaction = null; this.approach = { t: 0, dur: 1.85, dist: 2.25 }; this.routine = null; }
      if (!this.follow && !this.routine && !this.approach) this.startRoutine();
    },

    // -------------------------------------------------------------------------
    // swing model -> parameters.  back: 0..1(+overswing) backswing length;  fwd: 0..1 downswing progress.
    // The game's swing input drives both, so the strike lands exactly on the frame the downswing reaches 1.
    drive(back, fwd, phase) {
      const S = this.style, P = this.pose, SU = this.setup || {};
      this.routine = null; this.reaction = null; this.approach = null; this._driving = performance.now();
      P.run = 0; P.stride = 0; P.face = 0; P.walk = 0; P.carry = 0; P.breathe = 0; P.sway = 0; P.lside = 1;
      if (this.putter) {   // pendulum from the shoulders: wrists quiet, lower body and head still
        const a = (0.26 + back * 0.46) * back;
        for (const k of Object.keys(P)) P[k] = 0;
        P.alpha = phase === "back" ? a : phase === "forward" ? a * (1 - Math.pow(fwd, 1.25)) : 0;
        P.turn = P.alpha * 0.34;            // the rock comes from the shoulders
        P.bend = P.alpha * 0.05;
        this.applyPose(); return;
      }
      P.twirl = 0; P.step = 0; P.waggle = 0; P.look = 0; P.slump = 0; P.fist = 0; P.tslide = 0;
      const sc = cl(back, 0, 1.08), A = S.arms, Wr = S.wrist, Tn = S.turn, Wt = S.weight, Pv = S.pelvis, F = S.feet, Q = S.seq;
      const foot = SU.footK ?? 1, small = (SU.maxTop || 1) < 0.9;
      // values at the top for this swing length
      const aTop = A.top * SU.maxTop * Math.pow(sc, 0.85);
      const hTop = Wr.hinge * SU.maxHinge * sm(lerp(0.1, 0.42, Wr.set), lerp(0.62, 0.96, Wr.set), sc);
      const cTop = Tn.shoulders * SU.turnK * Math.pow(sc, 0.95), hipTop = Tn.hips * SU.hipK * Math.pow(sm(0.08, 1, sc), 1.15);
      const shTop = -Wt.back * SU.wK * sm(0.05, 0.85, sc) + SU.press, plTop = A.plane * sm(0.15, 1, sc);
      const leadTop = 0.38 * sc * foot, lhTop = F.leadHeel * sm(0.45, 1, sc) * (small ? 0 : 1);
      if (phase === "back") {
        if (S.run && !SU.chip && SU.maxTop >= 0.9) {   // Happy Gilmore's run-up
          P.alpha = A.top * sm(0, 0.35, sc); P.hinge = Wr.hinge * sm(0, 0.35, sc); P.turn = P.alpha * 0.55; P.hip = P.alpha * 0.2; P.aturn = P.alpha * 0.4;
          P.run = S.run * sm(0.1, 1, sc); P.stride = P.run * 2.2;
          Object.assign(P, { shift: 0, lead: 0.15, trail: 0, heel: 0, lheel: 0, drop: 0, roll: 0, head: 0.25, hop: 0, stand: 0.25, bend: 0, plane: 0, lspin: 0, lift: 0, lock: 0 });
        } else {
          // takeaway: shoulders, arms and club move together (the triangle holds); the hips follow later
          P.alpha = aTop; P.hinge = hTop; P.turn = cTop; P.hip = hipTop; P.aturn = cTop * A.ride;
          P.shift = shTop; P.plane = plTop;
          P.lead = leadTop; P.trail = 0.05 * sc;
          P.lheel = lhTop; P.heel = 0; P.drop = 0; P.lift = 0; P.lock = 0; P.lspin = 0;
          P.roll = SU.roll * sm(0.3, 1, sc);
          P.bend = 0.12 * sm(0.3, 1, sc) * SU.turnK;   // lead shoulder works down
          P.stand = 0; P.head = 0; P.hop = 0;
        }
      } else if (phase === "forward") {
        const f = cl(fwd, 0, 1);
        if (S.run && !SU.chip && SU.maxTop >= 0.9) {
          const k = sm(0, 0.78, f), sw = sm(0.72, 1, f);
          P.run = S.run * (1 - k); P.stride = S.run * 2.2 + (1 - P.run / S.run) * 9;
          P.hop = 0.12 * Math.abs(Math.sin(P.stride * Math.PI)) * (1 - sw);
          P.alpha = A.top * (1 - sw); P.hinge = Wr.hinge * (1 - Math.pow(sw, 2.5)); P.aturn = A.top * 0.4 * (1 - sw);
          P.turn = A.top * 0.55 * (1 - sw) - 0.3 * sw; P.hip = A.top * 0.2 * (1 - sw) - 0.85 * sw;
          Object.assign(P, { shift: 0.6 * sw, lead: -0.1 * sw, trail: 0.35 * sw, heel: 0, lheel: 0, drop: 0, roll: 0, head: 0.25 * (1 - sw), stand: 0.25 * (1 - sw), bend: -0.15 * sw, plane: 0, lspin: 0, lift: 0, lock: sw });
        } else {
          // kinematic sequence: pelvis first, then chest, then arms, then the club (each starts later and catches up)
          const gp = f, gc = seg(f, Q.chest), ga = seg(f, Q.arms), gr = seg(f, Wr.release);
          const tr = Math.sin(Math.PI * cl(f / 0.22, 0, 1));           // transition: the arms still finishing going back
          P.hip = lerp(hipTop, -Tn.impHips * SU.hipK, ease(Math.pow(gp, 0.8)));
          P.turn = lerp(cTop, -Tn.impChest * SU.turnK, ease(gc));
          // the arms drop first (shallowing, chest still closed), then they turn back square with the body
          P.alpha = aTop * (1 + 0.045 * tr * sc) * (1 - easeIn(seg(f, Q.arms * 0.5), 1.35));
          P.aturn = cTop * A.ride * (1 - easeIn(ga, 1.55));
          P.hinge = hTop * (1 + 0.1 * tr) * (1 - Math.pow(gr, 0.75 + 0.28 * Wr.lag));    // lag held, then released into impact
          P.plane = lerp(plTop, -A.shallow * sc, sm(0, 0.4, f)) * (1 - sm(0.62, 1, f));   // shallows, back on plane at impact
          P.shift = lerp(shTop, Wt.through * 0.72 * SU.wK + SU.press, sm(0, 0.78, f)) + Wt.bump * 0.22 * SU.wK * Math.sin(Math.PI * cl(f / 0.7, 0, 1));
          P.drop = Pv.drop * (small ? 0.3 : 1) * Math.sin(Math.PI * cl(f * 1.25, 0, 1)) + SU.dig * sm(0.8, 1, f);
          P.lift = Pv.lift * foot * sm(0.62, 1, f);
          P.lead = lerp(leadTop, -0.16 * foot, sm(0.15, 0.9, f));
          P.trail = 0.42 * sm(0.25, 1, f) * foot;
          P.heel = 0.22 * sm(0.55, 1, f) * foot;
          P.lheel = lhTop * (1 - sm(0, 0.22, f));                      // lead heel replants first
          P.lspin = F.leadSpin * 0.3 * foot * sm(0.82, 1, f);
          P.roll = SU.roll * (SU.roll > 0.3 ? 1 : 1 - sm(0, 0.8, f));
          P.bend = lerp(0.12 * SU.turnK, -0.2 * SU.turnK, sm(0.15, 1, f));   // trail shoulder lower into impact
          P.stand = -0.05 * Math.sin(Math.PI * f);                          // posture held (a touch more bend) through the ball
          P.lock = sm(0.5, 1, f);
          P.run = 0; P.stride = 0; P.hop = 0; P.head = 0;
        }
      } else {
        for (const k of Object.keys(P)) P[k] *= 0.85;
      }
      this.applyPose();
    },

    /** Natural timing of a full swing for this player and shot (attract mode, replays, the swing lab). */
    timeline(club) {
      const S = this.style, Tp = S.tempo, SU = this.setup || {}, k = SU.maxTop || 1;
      if (this.putter) return { back: 0.62, down: 0.48, follow: 1.15, total: 2.25, ease: (x) => sm(0, 1, x) };
      const back = Tp.back * (0.45 + 0.55 * k), down = Tp.down * (0.65 + 0.35 * k), follow = Tp.follow * (0.6 + 0.4 * (SU.fin || 1)) + Tp.hold;
      // the backswing starts slowly and keeps a smooth, even speed to the top (no snatch, no stop)
      return { back, down, follow, total: back + down + follow, ease: (x) => { const e = x * x * (3 - 2 * x); return lerp(x, e, 0.65); } };
    },

    startFollow(power) {
      const S = this.style, SU = this.setup || {};
      this.routine = null; this.approach = null;
      const dur = this.putter ? 0.65 : S.tempo.follow * (0.6 + 0.4 * (SU.fin || 1));
      this.follow = { t: 0, dur, hold: this.putter ? 0.6 : S.tempo.hold, power: this.putter ? cl(power, 0.2, 1) : Math.max(0.35, power), from: { ...this.pose } };
    },

    /** Celebrations and frustration after the ball stops. kind: "great" | "good" | "bad" */
    react(kind) { this.reaction = { kind, t: 0 }; },

    startRoutine() { const r = this.style.routine; this.routine = r ? { t: 0, ...r } : null; },

    update(dt) {
      const P = this.pose, S = this.style, SU = this.setup || {};
      this._clock = (this._clock || 0) + dt;
      if (this.follow) {
        const f = this.follow; f.t += dt;
        const Fm = f.from, d = f.dur, t = f.t;
        const kp = easeOut(cl(t / (d * 0.5), 0, 1)), kc = easeOut(cl(t / (d * 0.68), 0, 1)), ka = easeOut(cl(t / d, 0, 1)), kk = t / d;
        if (this.putter) {
          P.alpha = lerp(Fm.alpha, -0.48 * f.power, ka); P.turn = P.alpha * 0.34; P.bend = P.alpha * 0.05; P.hinge = 0;
          P.head = 0.65 * sm(0.75, 1.6, kk);   // head stays down until the ball is well on its way
        } else {
          const Fn = S.finish, Tn = S.turn, F = S.feet, foot = SU.footK ?? 1;
          const pw = (0.55 + 0.45 * f.power) * SU.fin, full = Math.min(1, pw + 0.15);
          const finA = Fn.arms * (SU.punch ? 0.45 : SU.lowFin ? 0.82 : 1);
          P.lside = -1;
          P.alpha = lerp(Fm.alpha, finA * pw, ka);
          P.aturn = lerp(Fm.aturn || 0, -Tn.finChest * SU.turnK * full * S.arms.ride, kc);
          P.hinge = lerp(Fm.hinge, 2.25 * f.power * (SU.punch ? 0.2 : SU.chip ? 0 : 1) * (SU.roll > 0.4 ? 0.4 : 1), easeInOut(cl((t - d * 0.12) / (d * 0.88), 0, 1)));
          P.turn = lerp(Fm.turn, -Tn.finChest * SU.turnK * full, kc);
          P.hip = lerp(Fm.hip, -Tn.finHips * (SU.hipK ?? 1) * full, kp);
          P.shift = lerp(Fm.shift, S.weight.through * (SU.wK ?? 1) + (SU.press || 0) * 0.5, kp);
          P.lead = lerp(Fm.lead, -0.2 * foot, kp);
          P.trail = lerp(Fm.trail, 0.72 * pw * foot, kc);
          P.heel = lerp(Fm.heel, F.trailRoll * pw * foot, kc);
          P.lheel = 0;
          P.lspin = lerp(Fm.lspin, F.leadSpin * foot * Math.min(1, pw), kp);
          P.tslide = F.trailSlide * foot * pw * sm(0.2, 1, kk);
          P.lift = lerp(Fm.lift, S.pelvis.lift * 0.4 * foot, kc);
          P.drop = lerp(Fm.drop, 0, kp); P.plane = lerp(Fm.plane, 0, kp); P.lock = 1 - sm(0, 0.35, kk);
          P.roll = (SU.roll || 0) * (1 - 0.5 * ka);
          P.bend = lerp(Fm.bend, Fn.bend * full, kc);
          P.stand = (Fn.stand ?? 0.5) * sm(0.25, 1, kk) * full * sm(0.25, 0.85, SU.fin || 1);   // short shots stay down
          P.head = (SU.chip ? 0.5 : 1.1) * sm(0.12, 0.75, kk) * (SU.fin < 0.5 ? 0.8 : 1);
          P.run = 0; P.hop = 0; P.stride = 0;
          if (S.twirl && pw > 0.7) P.twirl = Math.PI * 4 * sm(d, d + Math.max(0.4, f.hold), t);
          const stp = (F.step || S.walk || 0) * foot;
          if (stp && pw > 0.7) { P.step = stp * sm(d * 0.55, d + 0.35, t); P.heel = Math.max(P.heel, 0.95 * P.step / stp); }
          // after holding the finish, the club relaxes down a little (recoil) — no frozen statue
          const rc = Fn.recoil * sm(d + f.hold * 0.55, d + f.hold, t);
          P.alpha -= rc * finA * 0.3; P.stand -= rc * 0.1;
        }
        if (t >= d + (f.hold || 0)) { f.t = d + (f.hold || 0); f.done = true; }
      }
      // walking in to the ball with the club in the lead hand, then setting up
      if (this.approach) {
        const ap = this.approach; ap.t += dt;
        const k = cl(ap.t / ap.dur, 0, 1), walkK = sm(0, 0.78, k);
        P.run = ap.dist * (1 - walkK); P.stride = (ap.dist - P.run) / 0.75;
        P.hop = 0.012 * Math.abs(Math.sin(P.stride * Math.PI)) * (1 - sm(0.7, 0.8, k));
        P.face = (Math.PI / 2) * (1 - sm(0.68, 0.92, k)); P.walk = 1 - sm(0.66, 0.9, k);
        P.carry = 1 - sm(0.8, 1, k); P.stand = 0.9 * (1 - sm(0.78, 1, k)); P.head = 0.1 * (1 - k);
        for (const q of ["alpha", "hinge", "aturn", "turn", "hip", "shift", "lead", "trail", "heel", "lheel", "drop", "bend", "lspin", "tslide", "lift", "plane", "roll"]) P[q] = 0;
        if (k >= 1) { this.approach = null; Object.assign(P, { run: 0, stride: 0, hop: 0, face: 0, walk: 0, carry: 0, stand: 0, head: 0 }); this.startRoutine(); }
      }
      // pre-shot routine: waggles and looks at the target, while the player hasn't started the swing
      const idle = !this.follow && !this.approach && (!this._driving || performance.now() - this._driving > 400);
      if (this.routine && idle) {
        const r = this.routine; r.t += dt;
        const W = (r.waggles || 0) * 0.55, Lk = (r.looks || 0) * 0.9;
        P.waggle = r.t < W ? Math.sin((r.t / 0.55) * Math.PI) * (this.putter ? 0.12 : 0.32) : 0;
        P.look = r.t > W && r.t < W + Lk ? Math.sin(((r.t - W) % 0.9) / 0.9 * Math.PI) : 0;
        P.hop = r.bounce && r.t < 1.2 ? Math.abs(Math.sin(r.t * 9)) * 0.03 : 0;
        if (r.t > W + Lk + 0.2) { this.routine = null; P.waggle = P.look = P.hop = 0; }
      }
      // standing over the ball: breathing and a small, slow settling of the weight
      if (idle) { P.breathe = Math.sin(this._clock * (Math.PI * 2) / 3.8); P.sway = Math.sin(this._clock * (Math.PI * 2) / 5.7) * (this.putter ? 0.2 : 1); }
      else { P.breathe *= 0.9; P.sway *= 0.9; }
      if (this.reaction) {
        const R = this.reaction; R.t += dt;
        const k = sm(0, 0.5, R.t) * (1 - sm(2.2, 3, R.t));
        if (R.kind === "bad") { P.slump = k; P.head = lerp(P.head, -0.2, k); }
        else { P.carry = k; P.fist = R.kind === "great" ? k : 0; }
        if (R.t > 3) this.reaction = null;
      }
      this.applyPose();
    },

    resetAddress() { this.follow = null; this.reaction = null; this.approach = null; this.pose = this.zeroPose(); this.applyPose(); },

    // -------------------------------------------------------------------------
    // parameters -> bones
    /** Pelvis, spine and shoulder girdle (also used to measure the address). Angles are in radians:
     *  p.hip = pelvis turn away from the target, p.turn = chest turn (both relative to address). */
    poseTrunk() {
      const p = this.pose, b = this.bones, S = this.style, SU = this.setup || {}, sc = this.bld().h || 1;
      const inv = 1 / sc;
      for (const n of BONES) b[n].quaternion.identity();
      const stand = cl(p.stand, -0.2, 1);
      const tilt = this.tilt0 * ((S.pelvis && S.pelvis.tilt) || 1) * (1 - stand * 0.75) * (1 - p.slump * 0.3);
      const pelvisTilt = tilt * 0.6, spineTilt = tilt * 0.4;
      const hip0 = this.hipBase;
      // weight transfer: the pelvis slides laterally (feet stay planted); the spine tilts back the other way so the head stays put
      const slide = p.shift * 0.075 + p.sway * 0.006;
      const hipY = hip0.y - (SU.flex || 0.22) * 0.12 - p.drop - p.lead * 0.012 + stand * 0.035 + p.lift * 0.045 + Math.max(0, p.hop);
      const hipX = hip0.x - 0.02 + stand * 0.05 - p.lift * 0.012;
      b.hips.position.set(hipX * inv, hipY * inv, -slide * inv);
      // pelvis: turn, forward tilt, and the lead hip rising as the weight moves forward
      b.hips.quaternion.setFromEuler(new T.Euler(-p.shift * 0.045 + p.lift * 0.05, -p.hip - (SU.open || 0) * 0.35, -pelvisTilt, "YZX"));
      // chest turns further than the pelvis (separation), split through the spine
      const rel = -(p.turn - p.hip) - (SU.open || 0) * 0.12 + (this.putter ? 0 : -p.waggle * 0.05);
      const counter = slide * 0.85;                                  // lean away from the slide (head steady)
      const sb = p.bend;
      b.spine.quaternion.setFromEuler(new T.Euler(sb * 0.45 + counter * 0.5, rel * 0.42, -spineTilt * 0.45 + p.breathe * 0.004, "YXZ"));
      b.chest.quaternion.setFromEuler(new T.Euler(sb * 0.55 + counter * 0.5 + p.slump * 0.1, rel * 0.58, -spineTilt * 0.55 - p.slump * 0.25 - p.breathe * 0.008, "YXZ"));
      // shoulder girdle: the lead shoulder works down and across at the top, the trail shoulder at the finish; breathing lifts both
      const a = cl(p.alpha / 2.4 * (this.putter ? 1 : p.lside || 1), -1.2, 1.2), up = Math.max(0, a), dn = Math.max(0, -a);
      b.clavL.quaternion.setFromEuler(new T.Euler(-0.06 * up + 0.1 * dn + p.breathe * 0.012, -0.22 * up + 0.1 * dn, 0, "XYZ"));
      b.clavR.quaternion.setFromEuler(new T.Euler(-0.1 * up + 0.06 * dn - p.breathe * 0.012, 0.1 * up - 0.22 * dn, 0, "XYZ"));
      this.body.position.set(0, 0, p.run);
      this.body.rotation.set(0, p.face || 0, 0);
      this.root.updateMatrixWorld(true);
    },

    applyPose() {
      if (!this.n || !this.bones) return;
      const mir = this.root.scale.x; this.root.scale.x = 1;     // solve unmirrored; a lefty is the mirror image of the same pose
      try { this._solve(); } finally { this.root.scale.x = mir; this.root.updateMatrixWorld(true); }
    },

    /** Lift axis for the arms: from the swing-plane normal (club moves along the line near impact) toward the
     *  shoulder line (arms rise up in front of the turned chest) — mix k, tilted by plane. */
    liftAxis(plane, side = 1) {   // side -1 after impact: the arms rise in front of a chest that has turned through
      const k = (this.liftMix ?? 0.45) * cl(((this.setup && this.setup.maxTop) || 1) / 0.85 - 0.25, 0, 1);   // short shots stay in the plane
      return this.n.clone().multiplyScalar(side).lerp(v(0, 0, 1), k).normalize().applyAxisAngle(v(0, 0, 1), plane * side);
    },

    _solve() {
      const p = this.pose, b = this.bones, S = this.style, SU = this.setup || {};
      this.poseTrunk();
      const body = this.body, sc = this.bld().h || 1;
      const toBody = (wv) => body.worldToLocal(wv.clone());
      const shL = toBody(wpos(b.uArmL)), shR = toBody(wpos(b.uArmR));
      const cMid = shL.clone().lerp(shR, 0.5);
      // pivot: the address chest point, following the real chest — but locked back toward the address point
      // through impact so the clubhead returns exactly to the ball while the body has moved forward
      const pivot = this.chest0.clone().add(cMid.clone().sub(this.addrMid).multiplyScalar(1 - (p.lock || 0)));
      // swing plane: the address plane, tilted steeper/flatter about the target line (backswing / shallowing)
      // putting: a pendulum in the address plane. Full swings: the arms lift about the shoulder line (body Z) inside
      // the turning chest frame, so at the top the arm/club plane contains the target line; p.plane tilts that lift axis
      const alpha = p.alpha + p.waggle * (this.putter ? 1 : 0.6), hinge = p.hinge + p.waggle * 0.5;
      const nP = this.putter ? this.n.clone() : this.liftAxis(p.plane || 0, p.lside || 1);
      const qArm = new T.Quaternion().setFromAxisAngle(nP, alpha);
      const qClub = new T.Quaternion().setFromAxisAngle(nP, hinge);
      if (p.roll) qClub.multiply(new T.Quaternion().setFromAxisAngle(this.s, p.roll));
      if (p.twirl) qClub.multiply(new T.Quaternion().setFromAxisAngle(this.s, p.twirl));
      // arms ride the turn: the arm/club frame rotates about the spine axis (p.aturn), inside it the arms lift
      // in the swing plane (alpha) and the wrists hinge the club (hinge)
      const qTurn = new T.Quaternion().setFromAxisAngle(this.spineAxis || v(0, 1, 0), -(p.aturn || 0));
      qArm.premultiply(qTurn);
      let grip = pivot.clone().add(this.H0.clone().applyQuaternion(qArm));
      let clubQ = qArm.clone().multiply(qClub);
      // walking / post-shot: club carried in the lead hand by the side, head down (and a fist pump)
      if (p.carry > 0) {
        const down = new T.Quaternion().setFromAxisAngle(v(0, 0, 1), -0.35);
        const gC = shL.clone().add(v(0.12, -0.6, -0.04));
        grip.lerp(gC, p.carry); clubQ.slerp(down, p.carry);
      }
      const sW = this.s.clone().applyQuaternion(clubQ);              // shaft direction (hands -> head), body space
      const sWw = sW.clone().transformDirection(body.matrixWorld);
      const GO = Golf.HumanMesh.GRIP_OFFSET;
      const handOn = (side, fist, pole) => {
        // fist centre on the shaft; hand turned so its grip axis runs down the shaft and the forearm flows into it
        const hb = b["hand" + side], fa = b["fArm" + side], ua = b["uArm" + side];
        const fistW = body.localToWorld(fist.clone());
        let R = new T.Quaternion(); hb.getWorldQuaternion(R);
        let reached = null;
        for (let it = 0; it < 3; it++) {
          const off = GO.clone().multiplyScalar(sc).applyQuaternion(R);
          reached = twoBone(ua, fa, hb, fistW.clone().sub(off), pole, v(1, 0, 0));
          const fore = wpos(fa).sub(wpos(hb)).normalize();
          R = basisRot(v(1, 0, 0), v(0, 1, 0), sWw, fore, new T.Quaternion());
          setWorldQuat(hb, R);
        }
        return reached.clone().add(GO.clone().multiplyScalar(sc).applyQuaternion(R));   // where the fist actually is
      };
      // elbow directions: lead elbow points down and slightly out, the trail elbow folds down (into the "slot")
      const a = cl(p.alpha / 2.4 * (this.putter ? 1 : p.lside || 1), -1.3, 1.3);
      const poleL = body.localToWorld(shL.clone().add(v(0.18 + 0.1 * Math.max(0, -a), -0.75, -0.35 + 0.25 * Math.max(0, -a))));
      const poleR = body.localToWorld(shR.clone().add(v(0.2 - 0.1 * Math.max(0, a), -0.85, 0.3 + 0.1 * Math.max(0, a))));
      // ---- through impact the club is pinned to the ball: if the body has moved so the arms can't reach the
      // grip, the upper body is brought toward it (more knee flex / less "jump") rather than the club moving
      const leadFist = grip.clone().addScaledVector(sW, 0.045);
      if (p.lock > 0.01) {
        const la = wpos(b.uArmL).distanceTo(wpos(b.fArmL)) + wpos(b.fArmL).distanceTo(wpos(b.handL)) + GO.length() * sc * 0.55;
        for (let it = 0; it < 5; it++) {
          const sh = wpos(b.uArmL), fw = body.localToWorld(leadFist.clone()), d = fw.clone().sub(sh), ex = d.length() - la * 0.985;
          if (ex <= 0.001) break;
          const mv = toBody(sh.clone().addScaledVector(d.normalize(), ex * p.lock)).sub(toBody(sh)); mv.z *= 0.25;   // keep the lateral weight shift
          b.hips.position.addScaledVector(mv, 1 / sc); this.root.updateMatrixWorld(true);
        }
        shL.copy(toBody(wpos(b.uArmL))); shR.copy(toBody(wpos(b.uArmR)));
      }
      // ---- lead hand at the top of the grip; if the arm can't reach, the club follows the hand (they never separate)
      const gotL = toBody(handOn("L", leadFist, poleL));
      grip.add(gotL.sub(leadFist));
      // ---- trail hand just below (or a fist pump after a great shot)
      let trailFist = grip.clone().addScaledVector(sW, 0.125);
      if (p.fist > 0) trailFist.lerp(shR.clone().add(v(0.15, 0.1 + 0.08 * Math.sin(performance.now() / 90), 0.05)), p.fist);
      handOn("R", trailFist, poleR);
      // ---- club mesh at the grip
      this.club.position.copy(grip);
      this.club.quaternion.copy(clubQ);
      // ---- legs: feet planted (no sliding) unless a footwork move says so; knees by IK
      const F = this.feet, step = p.step, sw = p.stride ? Math.sin(p.stride * Math.PI) : 0;
      for (const side of ["L", "R"]) {
        const f = F[side], lead = side === "L";
        const lift = lead ? p.lheel * 0.6 : Math.min(1.35, p.heel * 1.3);
        const wk = p.walk || 0, gait = p.stride ? sw * 0.3 * (lead ? 1 : -1) : 0;   // walking gait runs along the facing direction (local X)
        const fz = lerp(f.z + gait + (!lead ? -step * 0.55 - (p.tslide || 0) * 0.5 : 0), lead ? -0.1 : 0.1, wk);
        const fy = (f.y || 0) + (p.stride ? Math.max(0, (lead ? 1 : -1) * Math.cos(p.stride * Math.PI)) * (wk ? 0.06 : 0.07) : 0);
        // lead foot spins open on its heel (Scheffler); the trail foot rolls up onto its toe
        const spin = lead ? -(p.lspin || 0) * 0.9 : -(p.tslide || 0) * 0.6;
        const yaw = (f.flare * 0.5 + (!lead ? -p.heel * 0.55 : 0) + spin) * (1 - wk);
        const heelP = v(lerp(f.x - 0.01, -0.12, wk), 0.02, fz);
        let toe = lead ? heelP.clone().add(v(0.15, 0, 0).applyAxisAngle(v(0, 1, 0), f.flare * 0.5 + spin)) : v(f.x + 0.14 + (step * 0.1), 0.02, fz);
        if (wk) toe.lerp(v(0.04 + gait * 1.1, 0.02, fz), wk);
        const back = v(-0.14, 0.075, 0).applyAxisAngle(v(0, 0, 1), -lift).applyAxisAngle(v(0, 1, 0), yaw);
        const ankle = toe.clone().add(back).add(v(0, fy, 0));
        const kick = lead ? p.lead : -p.trail * 0.6;
        const hipJ = toBody(wpos(b["thigh" + side]));
        const kp = hipJ.clone().add(v(1, -0.2, (lead ? 1 : -1) * 0.35 * kick));
        twoBone(b["thigh" + side], b["shin" + side], b["foot" + side], body.localToWorld(ankle.clone()), body.localToWorld(kp), v(1, 0, 0));
        const fd = v(1, 0, 0).applyAxisAngle(v(0, 0, 1), -lift).applyAxisAngle(v(0, 1, 0), yaw);
        const fu = v(0, 1, 0).applyAxisAngle(v(0, 0, 1), -lift).applyAxisAngle(v(0, 1, 0), yaw);
        setWorldQuat(b["foot" + side], basisRot(v(1, 0, 0), v(0, 1, 0), fd.transformDirection(body.matrixWorld), fu.transformDirection(body.matrixWorld), new T.Quaternion()));
      }
      // ---- head & neck: eyes on the ball until impact, then the head rotates to watch the flight
      const headB = toBody(wpos(b.head));
      let look = this.ballLocal.clone().sub(headB).normalize();
      if (p.walk) look.lerp(v(0.95, -0.3, 0).normalize(), p.walk).normalize();   // walking: look where you're going
      const tgt = v(0.4, 0.15, -1).normalize();
      look.lerp(tgt, cl(p.head, 0, 1)).normalize();
      if (p.look) look.lerp(v(0.15, 0.05, -1).normalize(), p.look).normalize();
      if (p.slump) look.lerp(v(0.6, -0.8, 0.1).normalize(), p.slump * 0.6).normalize();
      const lw = look.transformDirection(body.matrixWorld), up = v(0, 1, 0).transformDirection(body.matrixWorld);
      const qh = basisRot(v(1, 0, 0), v(0, 1, 0), lw, up, new T.Quaternion());
      b.neck.parent.getWorldQuaternion(_q);
      setWorldQuat(b.neck, _q.clone().slerp(qh, 0.4)); setWorldQuat(b.head, qh);
    },
  };

  Golf.Golfer = Golfer;
})();
