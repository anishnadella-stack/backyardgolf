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

  // ---------------------------------------------------------------------------
  // Players. Swing keys (all cosmetic):
  //  top/hinge   arm swing at the top (rad) & wrist set     coil/hips  shoulder & hip turn per arm swing
  //  setLate     how late the wrists set (0 early .. 1 very late)       lag   how long the hinge is held down
  //  drop        downswing squat (yd)                       bend   side bend at the top (lead shoulder down)
  //  leadHeel    lead heel lifts going back                  feet   general footwork
  //  holdTop     pause/hold at the top before the downswing starts (s of input-independent blending)
  //  finA/finT   finish arm/turn; stand = how tall the finish is; hold = how long it is held
  //  twirl walk run  club twirl, steps through after impact, run-up distance
  //  routine     pre-shot waggles / looks;  react = celebration style
  const STYLES = {
    // Adam Scott — one-piece takeaway with the triangle intact and no early set; wide, upright arm plane
    // with hands high; holds the top into the downswing, re-flexes the knees and adds forward bend in
    // transition, level belt line into the ball, hips open at impact and the lead side extends ("jump");
    // a free, tall finish with the chest pointing high and left.
    scott: { name: "Adam Scott", hand: 1, top: 2.35, hinge: 1.95, coil: 0.55, hips: 0.2, setLate: 0.65, lag: 3.2, drop: 0.03, bend: 0.12,
      leadHeel: 0, feet: 0.6, finA: 3.05, finT: 1.85, stand: 0.9, hold: 1.4, twirl: 0, walk: 0, run: 0, tempo: 0.92, postHip: 0.9, roll: 0.05, holdTop: 0.12,
      routine: { waggles: 1, looks: 2 }, react: "nod",
      build: { h: 1.04, sh: 1.0, girth: 0.96 },
      look: { skin: "#d9a882", shirt: "#8ec5e8", pants: "#f2f2ef", hat: "cap", hatColor: "#1d2430", shoes: "#f6f6f6", hair: "#4a3523", hairStyle: "short" } },
    // Tiger Woods — athletic, compact setup; shaft about parallel and on line at the top, flat lead wrist,
    // stable lower body, very big shoulder coil over a restricted hip turn; in transition the arms drop with
    // the chest still closed while he moves into his lead side and squats; violent hip rotation and a whip-like
    // release through the ball; balanced, held finish (and the club twirl).
    tiger: { name: "Tiger Woods", hand: 1, top: 2.3, hinge: 2.05, coil: 0.6, hips: 0.13, setLate: 0.35, lag: 3.6, drop: 0.09, bend: 0.1,
      leadHeel: 0, feet: 0.8, finA: 2.45, finT: 1.5, stand: 0.7, hold: 0.9, twirl: 1, walk: 0, run: 0, tempo: 1.12, postHip: 1.05, roll: 0, holdTop: 0.04,
      routine: { waggles: 2, looks: 1 }, react: "fist",
      build: { h: 1.02, sh: 1.08, girth: 1.04 },
      look: { skin: "#7a5136", shirt: "#c4202c", pants: "#17181b", hat: "cap", hatColor: "#17181b", shoes: "#17181b", hair: "#120d0a", hairStyle: "buzz" } },
    // Happy Gilmore — backs away from the ball with the club already up, shuffles a run at it hockey-style,
    // and slap-shots it at the end of the run; big exaggerated follow-through and a cocky held pose.
    gilmore: { name: "Happy Gilmore", hand: 1, top: 2.8, hinge: 2.0, coil: 0.5, hips: 0.32, setLate: 0.2, lag: 2.2, drop: 0.0, bend: 0.05,
      leadHeel: 0.2, feet: 1.0, finA: 3.1, finT: 2.0, stand: 0.8, hold: 0.7, twirl: 0, walk: 0.6, run: 4.5, tempo: 1.25, postHip: 1.0, roll: 0, holdTop: 0,
      routine: { waggles: 0, looks: 1, bounce: 1 }, react: "celebrate",
      build: { h: 1.0, sh: 1.0, girth: 1.0 },
      look: { skin: "#e6b896", shirt: "#7a1f1f", pants: "#8a7d5c", hat: "none", hatColor: "#111111", shoes: "#2d2d2d", hair: "#2b1d12", hairStyle: "shaggy" } },
    // Phil Mickelson (left-handed) — very good posture with the hands under the chin; long, loose,
    // "old school" backswing: the lead heel comes up early, extra flex in the trail knee, late wrist set with
    // the driver and the club past parallel and a touch across the line; huge lag ("pulling on a rope"),
    // great extension through the ball and a free, flowing finish. Lovely soft hands round the greens.
    phil: { name: "Phil Mickelson", hand: -1, top: 2.8, hinge: 2.15, coil: 0.48, hips: 0.25, setLate: 0.8, lag: 3.4, drop: 0.02, bend: 0.14,
      leadHeel: 0.45, feet: 0.85, finA: 2.8, finT: 1.6, stand: 0.75, hold: 0.9, twirl: 0, walk: 0, run: 0, tempo: 0.95, postHip: 0.8, roll: 0.1, holdTop: 0.1, flair: 1,
      routine: { waggles: 2, looks: 2 }, react: "thumbs",
      build: { h: 1.04, sh: 1.06, girth: 1.12 },
      look: { skin: "#e0b08c", shirt: "#f4f4f4", pants: "#5b5e63", hat: "cap", hatColor: "#f2f2f2", shoes: "#151515", hair: "#5a4632", hairStyle: "short" } },
    // Bubba Watson (left-handed) — self-taught. Wide takeaway with almost no wrist set until very late, hands
    // reaching to the sky so the lead arm is nearly vertical, lead heel high and a massive hip turn (belt buckle
    // facing away); he slams the heel down to start down while the arms are still going back; violent hip
    // clearance, then the trail foot comes off the ground and he shuffles round to face the target.
    bubba: { name: "Bubba Watson", hand: -1, top: 2.95, hinge: 2.0, coil: 0.52, hips: 0.34, setLate: 0.95, lag: 2.8, drop: 0.0, bend: 0.08,
      leadHeel: 0.6, feet: 1.4, finA: 3.0, finT: 1.95, stand: 0.85, hold: 0.6, twirl: 0, walk: 0.35, run: 0, tempo: 1.05, postHip: 1.15, roll: 0.25, holdTop: 0.06,
      routine: { waggles: 1, looks: 2 }, react: "point",
      build: { h: 1.08, sh: 1.0, girth: 0.94 },
      look: { skin: "#e3b48f", shirt: "#f7f7f7", pants: "#16171a", hat: "visor", hatColor: "#f7f7f7", shoes: "#f2f2f2", hair: "#2d2018", hairStyle: "curly" } },
  };
  STYLES.smooth = STYLES.scott; STYLES.power = STYLES.tiger; STYLES.runup = STYLES.gilmore; STYLES.dj = STYLES.tiger;   // old saved keys
  STYLES.bowed = STYLES.tiger; STYLES.leftyFeel = STYLES.phil; STYLES.leftyFree = STYLES.bubba;
  const STYLE_KEYS = ["scott", "tiger", "gilmore", "phil", "bubba"];

  // ---------------------------------------------------------------------------
  // Shot set-ups: stance width, ball position, how big the swing can get, finish size, face, posture.
  function setupFor(club, type, lie, S) {
    const t = club.type, id = club.id;
    const base = { stance: 0.21, ballZ: 0, maxTop: 1, maxHinge: 1, fin: 1, open: 0, roll: 0, tilt: 0.64, flex: 0.22, press: 0, punch: 0, putt: false, chip: false, dig: 0, wideArc: 1 };
    if (t === "putter") return { ...base, putt: true, stance: 0.15, tilt: 0.82, flex: 0.18, fin: 0.5 };
    if (id === "D") Object.assign(base, { stance: 0.27, ballZ: -0.16, tilt: 0.56, flex: 0.2 });
    else if (t === "wood" || t === "hybrid") Object.assign(base, { stance: 0.25, ballZ: -0.1, tilt: 0.6 });
    else if (t === "iron") { const k = cl((club.loft - 18) / 28, 0, 1); Object.assign(base, { stance: lerp(0.24, 0.19, k), ballZ: lerp(-0.07, 0, k), tilt: lerp(0.62, 0.7, k) }); }
    else if (t === "wedge") Object.assign(base, { stance: 0.18, ballZ: 0.02, tilt: 0.72, flex: 0.24 });
    if (type === "chip") Object.assign(base, { stance: 0.1, ballZ: 0.06, maxTop: 0.32, maxHinge: 0.25, fin: 0.28, tilt: 0.74, press: 0.35, chip: true, open: 0.15 });
    else if (type === "pitch") Object.assign(base, { stance: 0.14, maxTop: 0.62, maxHinge: 0.75, fin: 0.55, tilt: 0.72, press: 0.15, open: 0.12 });
    else if (type === "flop") Object.assign(base, { stance: 0.22, ballZ: -0.04, maxTop: 0.85, maxHinge: 1.05, fin: 0.85, tilt: 0.6, open: 0.35, roll: 0.65 * (S.flair ? 1.15 : 1), tilt: 0.7, flex: 0.3 });
    else if (type === "punch") Object.assign(base, { ballZ: base.ballZ + 0.07, maxTop: 0.68, maxHinge: 0.8, fin: 0.42, press: 0.25, punch: 1 });
    else if (type === "stinger") Object.assign(base, { ballZ: base.ballZ + 0.03, fin: 0.9, press: 0.08, lowFin: 1 });   // full swing, hands finish a touch lower
    else if (type === "splash" || lie === "bunker") Object.assign(base, { stance: Math.max(base.stance, 0.23), open: 0.3, roll: 0.45, dig: 0.035, fin: 0.85, flex: 0.3 });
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
    const g = build.girth, sh = build.sh;
    // --- torso: shirt from belt to shoulders, elliptical, blended hips -> spine -> chest
    M("shirt");
    const torsoW = (x, y) => (y < 1.09 ? [I.hips, 0, I.spine, 0.5 * sm(0.99, 1.12, y)] : y < 1.33 ? [I.spine, 0, I.chest, 0.5 * sm(1.22, 1.4, y)] : [I.chest, 0, I.neck, 0.4 * sm(1.52, 1.6, y)]);
    {
      const prof = [[1.0, 0.168], [1.06, 0.166], [1.13, 0.17], [1.22, 0.182], [1.3, 0.197], [1.4, 0.207], [1.47, 0.206], [1.515, 0.182], [1.545, 0.12], [1.565, 0.068]].map(([y, r]) => new T.Vector2(r * g * (y > 1.25 ? sh : 1), y));
      const lg = new T.LatheGeometry(prof, 32); const p = lg.attributes.position;
      for (let i = 0; i < p.count; i++) { p.setX(i, p.getX(i) * 0.7); }   // chest depth vs width (lathe: x/z radial)
      lg.computeVertexNormals(); B.add(lg, torsoW);
      // chest & back shape under the polo: pecs, lats, shoulder blades
      for (const zs of [-1, 1]) {
        B.add(sphGeo(v(0.045 * g, 1.4, zs * 0.07 * sh), 0.075 * g, 0.6, 0.6, 1.0, 14, 10), torsoW);
        B.add(sphGeo(v(-0.045 * g, 1.42, zs * 0.075 * sh), 0.075 * g, 0.55, 0.8, 0.95, 12, 8), torsoW);
      }
      // shoulders: rounded deltoids under the sleeves
      B.add(sphGeo(P.uArmL.clone().add(v(0, -0.005, 0.02)), 0.057 * sh * (0.92 + 0.08 * g), 1, 0.9, 0.95), rigid(I.uArmL));
      B.add(sphGeo(P.uArmR.clone().add(v(0, -0.005, -0.02)), 0.057 * sh * (0.92 + 0.08 * g), 1, 0.9, 0.95), rigid(I.uArmR));
      // short polo sleeves
      for (const s of ["L", "R"]) { const a = P["uArm" + s], b = P["fArm" + s]; B.add(segGeo(a.clone().lerp(b, -0.04), a.clone().lerp(b, 0.5), 0.076 * (0.9 + 0.1 * g), 0.068 * (0.9 + 0.1 * g), 18), along(a, b, I["uArm" + s], I["fArm" + s])); }   // roomy polo sleeves
      // collar (raised band + two points) and the button placket
      const col = new T.TorusGeometry(0.068, 0.016, 8, 20); col.rotateX(Math.PI / 2); col.scale(0.85, 1.3, 1.1); col.translate(0.0, 1.56, 0); B.add(col, rigid(I.chest));
      for (const zs of [-1, 1]) { const pt = new T.ConeGeometry(0.026, 0.06, 3); pt.rotateZ(Math.PI * 0.62); pt.rotateY(zs * 0.5); pt.translate(0.062, 1.525, zs * 0.03); B.add(pt, rigid(I.chest)); }
      B.add(boxGeo(v(0.104 * g * 0.66 + 0.006, 1.47, 0), 0.006, 0.12, 0.028), rigid(I.chest));
      M("button"); for (const y of [1.505, 1.455]) B.add(sphGeo(v(0.104 * g * 0.66 + 0.011, y, 0), 0.006, 0.5, 1, 1, 6, 5), rigid(I.chest));
      M("shirt");
    }
    // --- belt & trousers
    M("belt"); { const bt = new T.CylinderGeometry(0.157 * g, 0.157 * g, 0.045, 20, 1, true); bt.scale(0.68, 1, 1); bt.translate(0, 0.995, 0); bt.computeVertexNormals(); B.add(bt, rigid(I.hips)); }
    M("pants");
    {
      const prof = [[0.8, 0.13], [0.86, 0.178], [0.92, 0.183], [0.97, 0.174], [1.0, 0.17]].map(([y, r]) => new T.Vector2(r * g, y));
      const lg = new T.LatheGeometry(prof, 20); const p = lg.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * 0.7); lg.computeVertexNormals();
      B.add(lg, (x, y, z) => { const side = z < 0 ? "L" : "R", w = 0.6 * sm(0.93, 0.83, y) * sm(0.02, 0.09, Math.abs(z)); return [I.hips, 0, I["thigh" + side], w]; });
      for (const s of ["L", "R"]) {
        const a = P["thigh" + s].clone().add(v(0, 0.02, 0)), k = P["shin" + s], f = P["foot" + s];
        // tailored trousers: full through the thigh, a soft knee, straight to a break over the shoe
        B.add(segGeo(a, k, 0.112 * g, 0.076 * g, 20, 0.95), along(a, k, I["thigh" + s], I["shin" + s]));
        B.add(sphGeo(k, 0.076 * g, 1, 1, 1, 16, 10), (x, y) => [I["thigh" + s], 0, I["shin" + s], 0.5]);
        B.add(segGeo(k, f.clone().add(v(0, 0.045, 0)), 0.073 * g, 0.066 * (0.9 + 0.1 * g), 20, 0.95), along(k, f, I["shin" + s], I["foot" + s], 0.85));
        B.add(sphGeo(f.clone().add(v(0.02, 0.05, 0)), 0.068 * (0.9 + 0.1 * g), 1.15, 0.45, 1, 14, 8), along(k, f, I["shin" + s], I["foot" + s], 0.9));   // the break
      }
    }
    // --- skin: neck, arms
    M("skin");
    B.add(segGeo(P.neck.clone().add(v(0, -0.045, 0)), P.head.clone().add(v(0, 0.02, 0)), 0.06 * (0.9 + 0.1 * g), 0.052, 16), (x, y) => [I.neck, 0, I.head, 0.5 * sm(1.6, 1.68, y)]);
    for (const s of ["L", "R"]) {
      const a = P["uArm" + s], e = P["fArm" + s], h = P["hand" + s];
      B.add(segGeo(a.clone().lerp(e, 0.35), e, 0.06 * g, 0.047, 18), along(a, e, I["uArm" + s], I["fArm" + s]));
      B.add(sphGeo(a.clone().lerp(e, 0.62).add(v(0.012, 0, 0)), 0.047 * g, 0.85, 1.6, 0.85, 12, 8), along(a, e, I["uArm" + s], I["fArm" + s]));   // biceps
      B.add(sphGeo(e.clone().lerp(h, 0.25), 0.045 * g, 0.85, 1.7, 0.9, 12, 8), along(e, h, I["fArm" + s], I["hand" + s], 0.8));             // forearm
      B.add(sphGeo(e, 0.048, 1, 1, 1, 14, 10), () => [I["uArm" + s], 0, I["fArm" + s], 0.5]);
      B.add(segGeo(e, h.clone().add(v(0, 0.01, 0)), 0.048, 0.033, 18), along(e, h, I["fArm" + s], I["hand" + s], 0.8));
    }
    // --- hands (lead hand gloved): palm, wrapped fingers, thumb — in a gripping shape
    for (const s of ["L", "R"]) {
      M(s === "L" ? "glove" : "skin");
      const h = P["hand" + s], zs = s === "L" ? -1 : 1;
      B.add(boxGeo(h.clone().add(v(0, -0.045, 0)), 0.03, 0.08, 0.072), rigid(I["hand" + s]));
      const fing = new T.TorusGeometry(0.026, 0.0135, 6, 10, Math.PI * 1.25); fing.rotateY(Math.PI / 2); fing.rotateX(-0.2); fing.scale(1, 1.25, 1);
      fing.translate(h.x + 0.018, h.y - 0.085, h.z); B.add(fing, rigid(I["hand" + s]));
      B.add(segGeo(h.clone().add(v(0.012, -0.02, -zs * 0.03)), h.clone().add(v(0.03, -0.07, -zs * 0.018)), 0.012, 0.01, 8), rigid(I["hand" + s]));
    }
    // --- shoes
    for (const s of ["L", "R"]) {
      const f = P["foot" + s];
      M("shoe"); const shoe = new T.SphereGeometry(1, 16, 10); shoe.scale(0.155, 0.055, 0.058); shoe.translate(f.x + 0.07, f.y - 0.03, f.z);
      const sp = shoe.attributes.position; for (let i = 0; i < sp.count; i++) if (sp.getY(i) < f.y - 0.045) sp.setY(i, f.y - 0.045); shoe.computeVertexNormals();
      B.add(shoe, rigid(I["foot" + s]));
      M("sole"); B.add(boxGeo(v(f.x + 0.07, f.y - 0.067, f.z), 0.29, 0.016, 0.1), rigid(I["foot" + s]));
    }
    // --- head: skull, cheekbones, jaw & chin, brow, nose with bridge, ears, eyes (white + iris), lips, eyebrows
    const hc = P.head.clone().add(v(0.0, 0.1, 0));
    M("skin");
    B.add(sphGeo(hc, 0.098, 0.98, 1.1, 0.86, 24, 18), rigid(I.head));
    B.add(sphGeo(hc.clone().add(v(0.036, -0.068, 0)), 0.064, 0.95, 0.78, 0.9, 16, 12), rigid(I.head));                 // jaw
    B.add(sphGeo(hc.clone().add(v(0.078, -0.098, 0)), 0.028, 0.9, 0.8, 1.15, 12, 8), rigid(I.head));                  // chin
    for (const zs of [-1, 1]) B.add(sphGeo(hc.clone().add(v(0.07, -0.02, zs * 0.052)), 0.03, 0.8, 0.7, 0.9, 10, 8), rigid(I.head));   // cheekbones
    B.add(sphGeo(hc.clone().add(v(0.083, 0.035, 0)), 0.04, 0.5, 0.42, 1.55, 12, 8), rigid(I.head));                   // brow ridge
    { const br = new T.BoxGeometry(0.018, 0.04, 0.016); br.rotateZ(-0.3); br.translate(hc.x + 0.1, hc.y + 0.0, hc.z); B.add(br, rigid(I.head)); }   // nose bridge
    { const n = new T.ConeGeometry(0.017, 0.042, 10); n.rotateZ(-Math.PI / 2 - 0.4); n.translate(hc.x + 0.108, hc.y - 0.022, hc.z); B.add(n, rigid(I.head)); }
    for (const zs of [-1, 1]) B.add(sphGeo(hc.clone().add(v(0.103, -0.036, zs * 0.009)), 0.008, 1, 0.8, 1, 8, 6), rigid(I.head));   // nostrils
    for (const zs of [-1, 1]) { const ear = new T.TorusGeometry(0.016, 0.006, 6, 10); ear.scale(0.8, 1.35, 0.6); ear.translate(hc.x - 0.008, hc.y - 0.006, hc.z + zs * 0.087); B.add(ear, rigid(I.head)); B.add(sphGeo(hc.clone().add(v(-0.006, -0.006, zs * 0.085)), 0.017, 0.55, 1.15, 0.45), rigid(I.head)); }
    M("eyeW"); for (const zs of [-1, 1]) B.add(sphGeo(hc.clone().add(v(0.079, 0.012, zs * 0.033)), 0.0135, 0.55, 0.7, 1.05, 10, 8), rigid(I.head));
    M("eye"); for (const zs of [-1, 1]) B.add(sphGeo(hc.clone().add(v(0.0865, 0.012, zs * 0.033)), 0.0068, 0.4, 1, 1, 8, 6), rigid(I.head));
    M("lip"); B.add(sphGeo(hc.clone().add(v(0.09, -0.056, 0)), 0.017, 0.45, 0.28, 1.45), rigid(I.head)); B.add(sphGeo(hc.clone().add(v(0.087, -0.066, 0)), 0.016, 0.45, 0.3, 1.3), rigid(I.head));
    M("hair"); for (const zs of [-1, 1]) { const eb = new T.BoxGeometry(0.008, 0.007, 0.03); eb.rotateX(zs * 0.18); eb.translate(hc.x + 0.094, hc.y + 0.034, hc.z + zs * 0.033); B.add(eb, rigid(I.head)); }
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
      const cap = new T.SphereGeometry(0.104, 22, 14, 0, Math.PI * 2, 0, hs === "buzz" ? 1.25 : 1.45); cap.scale(1, 1.08, 0.92);
      cap.rotateZ(0.2); cap.translate(hc.x - 0.01, hc.y + 0.005, hc.z); B.add(cap, rigid(I.head));
      for (const zs of [-1, 1]) B.add(sphGeo(hc.clone().add(v(0.0, -0.01, zs * 0.088)), 0.03, 0.9, 1.3, 0.35, 8, 6), rigid(I.head));   // sideburns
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

    zeroPose() { return { alpha: 0, hinge: 0, turn: 0, hip: 0, shift: 0, lead: 0, trail: 0, heel: 0, lheel: 0, drop: 0, run: 0, head: 0, roll: 0, hop: 0, stride: 0, twirl: 0, step: 0, stand: 0, bend: 0, waggle: 0, look: 0, slump: 0, fist: 0, carry: 0 }; },

    applyMaterials() {
      const L = this.look, M = this.mats; if (!M) return;
      M.skin.color.set(L.skin).multiplyScalar(0.84);   // sunlit skin reads lighter on screen: keep it warm and natural M.shirt.color.set(L.shirt); M.pants.color.set(L.pants); M.hat.color.set(L.hatColor || "#222");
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
      if (!this.follow && !this.routine) this.startRoutine();
    },

    // -------------------------------------------------------------------------
    // swing model -> parameters
    drive(back, fwd, phase) {
      const S = this.style, P = this.pose, SU = this.setup || {};
      this.routine = null; this.reaction = null; this._driving = performance.now();
      if (this.putter) {   // pendulum: shoulders rock, wrists quiet, head still
        const a = (0.3 + back * 0.5) * back;
        if (phase === "back") P.alpha = a; else if (phase === "forward") P.alpha = a * (1 - Math.pow(fwd, 1.15)); else P.alpha *= 0.85;
        for (const k of ["hinge", "hip", "shift", "lead", "trail", "heel", "lheel", "drop", "run", "head", "roll", "stride", "twirl", "step", "stand", "bend", "waggle", "look", "slump", "fist", "carry"]) P[k] = 0;
        P.turn = P.alpha * 0.32;          // the rock comes from the shoulders
        this.applyPose(); return;
      }
      const sc = cl(back, 0, 1.08);
      const topMax = S.top * SU.maxTop, hingeMax = S.hinge * SU.maxHinge;
      const aTop = topMax * Math.pow(sc, 0.85);
      // wrist set timing: late-setters (Bubba, Phil, Scott) keep the triangle long before setting
      const set0 = lerp(0.1, 0.45, S.setLate), set1 = lerp(0.7, 0.98, S.setLate);
      const hTop = hingeMax * sm(set0, set1, sc);
      const coilTop = aTop * S.coil * (SU.chip ? 0.6 : 1), hipTop = aTop * S.hips * (SU.chip ? 0.2 : SU.punch ? 0.7 : 1);
      const foot = S.feet * (SU.chip ? 0.2 : SU.maxTop < 0.7 ? 0.5 : 1);
      P.twirl = 0; P.step = 0; P.waggle = 0; P.look = 0; P.slump = 0; P.fist = 0; P.carry = 0;
      if (phase === "back") {
        if (S.run && !SU.chip && SU.maxTop >= 0.9) {
          P.alpha = S.top * sm(0, 0.35, sc); P.hinge = S.hinge * sm(0, 0.35, sc);
          P.turn = P.alpha * S.coil; P.hip = P.alpha * S.hips * 0.6;
          P.run = S.run * sm(0.1, 1, sc); P.stride = P.run * 2.2;
          P.shift = 0; P.lead = 0.15; P.trail = 0; P.heel = 0; P.lheel = 0; P.drop = 0; P.roll = 0; P.head = 0.25; P.hop = 0; P.stand = 0.25; P.bend = 0;
        } else {
          P.alpha = aTop; P.hinge = hTop; P.turn = coilTop; P.hip = hipTop;
          P.shift = -0.25 * sc * (1 - SU.press) + SU.press;   // weight loads the trail side (chips stay forward)
          P.lead = 0.35 * sc * foot; P.trail = 0.05 * sc;
          P.lheel = S.leadHeel * sm(0.4, 1, sc) * (SU.maxTop < 0.9 ? 0 : 1);
          P.heel = 0; P.drop = 0; P.roll = (S.roll + SU.roll) * sm(0.3, 1, sc);
          P.bend = S.bend * sm(0.3, 1, sc); P.stand = 0;
          P.run = 0; P.stride = 0; P.head = 0; P.hop = 0;
        }
      } else if (phase === "forward") {
        if (S.run && !SU.chip && SU.maxTop >= 0.9) {
          const k = sm(0, 0.78, fwd), sw = sm(0.72, 1, fwd);
          P.run = S.run * (1 - k); P.stride = S.run * 2.2 + (1 - P.run / S.run) * 9;
          P.hop = 0.12 * Math.abs(Math.sin(P.stride * Math.PI)) * (1 - sw);
          P.alpha = S.top * (1 - sw); P.hinge = S.hinge * (1 - Math.pow(sw, 2.5));
          P.turn = S.top * S.coil * (1 - sw) - 0.3 * sw; P.hip = S.top * S.hips * 0.6 * (1 - sw) - 0.85 * sw;
          P.shift = 0.6 * sw; P.lead = -0.1 * sw; P.trail = 0.35 * sw; P.heel = 0; P.lheel = 0; P.drop = 0; P.roll = 0; P.head = 0.25 * (1 - sw); P.stand = 0.25 * (1 - sw); P.bend = -0.15 * sw;
        } else {
          // transition: hips lead, the arms and the hinge lag behind (holdTop delays the arms)
          const ht = S.holdTop || 0, af = sm(ht, 1, fwd);
          const hf = sm(0, 0.5, fwd);
          P.hip = hipTop * (1 - hf) - S.postHip * (SU.chip ? 0.25 : SU.punch ? 0.7 : 1) * sm(0.2, 1, fwd);
          P.turn = coilTop * (1 - sm(0.12, 0.95, fwd)) - 0.25 * sm(0.7, 1, fwd) * (SU.chip ? 0.3 : 1);
          P.alpha = aTop * (1 - af);
          P.hinge = hTop * (1 - Math.pow(af, S.lag || 2.5));
          P.shift = lerp(-0.25 * sc * (1 - SU.press) + SU.press, 0.6, sm(0.15, 1, fwd));
          P.lead = 0.35 * sc * foot * (1 - sm(0, 0.45, fwd)) - 0.12 * sm(0.5, 1, fwd);
          P.trail = 0.35 * sm(0.3, 1, fwd) * (SU.chip ? 0.4 : 1);
          P.lheel = S.leadHeel * (1 - sm(0, 0.3, fwd)) * (SU.maxTop < 0.9 ? 0 : 1);   // replant ("slam") the lead heel
          P.heel = 0.15 * sm(0.7, 1, fwd) * (SU.chip ? 0 : 1);
          P.drop = (S.drop + SU.dig) * Math.sin(Math.PI * cl(fwd * 1.1, 0, 1)) + SU.dig * sm(0.8, 1, fwd);
          P.roll = (S.roll + SU.roll) * (1 - sm(0, 0.8, fwd)) + SU.roll * sm(0.8, 1, fwd);   // flops keep the face open
          P.bend = lerp(S.bend, -0.22 * (SU.chip ? 0.3 : 1), sm(0.2, 1, fwd));          // trail side bend into impact
          P.stand = -0.06 * Math.sin(Math.PI * fwd);   // increases forward bend in transition (Scott), then rises
          P.run = 0; P.stride = 0; P.hop = 0; P.head = 0;
        }
      } else {
        for (const k of Object.keys(P)) P[k] *= 0.85;
      }
      this.applyPose();
    },

    startFollow(power) {
      const S = this.style, SU = this.setup || {};
      this.routine = null;
      this.follow = { t: 0, dur: this.putter ? 0.6 : (0.8 / (S.tempo || 1)) * (0.6 + 0.4 * SU.fin), hold: this.putter ? 0.5 : S.hold, power: this.putter ? cl(power, 0.2, 1) : Math.max(0.35, power) };
    },

    /** Celebrations and frustration after the ball stops. kind: "great" | "good" | "bad" */
    react(kind) { this.reaction = { kind, t: 0 }; },

    startRoutine() { const r = this.style.routine; this.routine = r ? { t: 0, ...r } : null; },

    update(dt) {
      const P = this.pose, S = this.style, SU = this.setup || {};
      if (this.follow) {
        const f = this.follow; f.t += dt;
        const k = sm(0, 1, f.t / f.dur), kk = f.t / f.dur;
        if (this.putter) { P.alpha = -0.5 * f.power * k; P.hinge = 0; P.turn = -0.16 * f.power * k; P.head = 0.6 * sm(0.6, 1.4, kk); }
        else {
          const pw = (0.55 + 0.45 * f.power) * SU.fin;
          const finA = S.finA * (SU.punch ? 0.45 : SU.lowFin ? 0.82 : 1);
          P.alpha = -finA * k * pw;
          P.hinge = -1.5 * sm(0.25, 1, kk) * f.power * (SU.punch ? 0.2 : SU.chip ? 0 : 1) * (SU.roll > 0.4 ? 0.4 : 1);
          P.turn = -0.25 - (S.finT - 0.25) * k * pw;
          P.hip = -0.75 - 0.6 * k * pw;
          P.shift = 0.6 + 0.4 * k * Math.min(1, pw + 0.2);
          P.lead = -0.12 - 0.05 * k;
          P.trail = 0.35 + 0.35 * k * pw;
          P.heel = 0.95 * k * pw;
          P.drop = SU.dig * (1 - k); P.run = 0; P.hop = 0; P.stride = 0; P.lheel = 0;
          P.roll = SU.roll * (1 - 0.5 * k);
          P.bend = lerp(-0.22, 0.05, k) * Math.min(1, pw);
          P.head = (SU.chip ? 0.5 : 1.1) * sm(0.15, 0.8, kk);
          P.stand = (S.stand ?? 0.5) * sm(0.3, 1, kk) * Math.min(1, pw + 0.15);
          if (S.twirl && pw > 0.7) P.twirl = Math.PI * 4 * sm(f.dur, f.dur + Math.max(0.4, f.hold), f.t);
          if (S.walk && pw > 0.7) { P.step = S.walk * sm(f.dur * 0.6, f.dur + 0.3, f.t); P.heel = Math.max(P.heel, 0.95 * P.step / S.walk); }
        }
        if (f.t >= f.dur + (f.hold || 0)) { f.t = f.dur + (f.hold || 0); f.done = true; }
      }
      // pre-shot routine: waggles and looks at the target, while the player hasn't started the swing
      if (this.routine && !this.follow && (!this._driving || performance.now() - this._driving > 400)) {
        const r = this.routine; r.t += dt;
        const W = (r.waggles || 0) * 0.55, Lk = (r.looks || 0) * 0.9;
        P.waggle = r.t < W ? Math.sin((r.t / 0.55) * Math.PI) * (this.putter ? 0.12 : 0.32) : 0;
        P.look = r.t > W && r.t < W + Lk ? Math.sin(((r.t - W) % 0.9) / 0.9 * Math.PI) : 0;
        P.hop = r.bounce && r.t < 1.2 ? Math.abs(Math.sin(r.t * 9)) * 0.03 : 0;
        if (r.t > W + Lk + 0.2) { this.routine = null; P.waggle = P.look = P.hop = 0; }
      }
      if (this.reaction) {
        const R = this.reaction; R.t += dt;
        const k = sm(0, 0.5, R.t) * (1 - sm(2.2, 3, R.t));
        if (R.kind === "bad") { P.slump = k; P.head = lerp(P.head, -0.2, k); }
        else { P.carry = k; P.fist = R.kind === "great" ? k : 0; }
        if (R.t > 3) this.reaction = null;
      }
      this.applyPose();
    },

    resetAddress() { this.follow = null; this.reaction = null; this.pose = this.zeroPose(); this.applyPose(); },

    // -------------------------------------------------------------------------
    // parameters -> bones
    /** Pelvis and spine only (also used to measure the address). */
    poseTrunk() {
      const p = this.pose, b = this.bones, S = this.style, SU = this.setup || {}, sc = (S.build && S.build.h) || 1;
      const inv = 1 / sc;
      for (const n of BONES) b[n].quaternion.identity();
      const stand = cl(p.stand, -0.2, 1);
      const tilt = this.tilt0 * (1 - stand * 0.75) * (1 - p.slump * 0.3);
      const pelvisTilt = tilt * 0.6, spineTilt = tilt * 0.4;
      const hip0 = this.hipBase;
      const shiftZ = -p.shift * 0.065 * (1 + (S.feet - 1) * 0.3);
      const hipY = hip0.y - (SU.flex || 0.22) * 0.12 - p.drop - p.lead * 0.015 + stand * 0.035 + Math.max(0, p.hop);
      const hipX = hip0.x - 0.02 + stand * 0.05;
      b.hips.position.set(hipX * inv, hipY * inv, shiftZ * inv);
      b.hips.quaternion.setFromEuler(new T.Euler(0, -p.hip * 0.95 - (SU.open || 0) * 0.35, -pelvisTilt, "YZX"));
      const twist = (-p.turn * 0.85 + p.hip * 0.95) * 0.5 - (SU.open || 0) * 0.08 + (this.putter ? 0 : -p.waggle * 0.05);
      const sb = p.bend;
      b.spine.quaternion.setFromEuler(new T.Euler(sb * 0.5, twist, -spineTilt * 0.45, "YXZ"));
      b.chest.quaternion.setFromEuler(new T.Euler(sb * 0.5 + p.slump * 0.1, twist, -spineTilt * 0.55 - p.slump * 0.25, "YXZ"));
      this.body.position.set(0, 0, p.run);
      this.root.updateMatrixWorld(true);
    },

    applyPose() {
      if (!this.n || !this.bones) return;
      const mir = this.root.scale.x; this.root.scale.x = 1;     // solve unmirrored; a lefty is the mirror image of the same pose
      try { this._solve(); } finally { this.root.scale.x = mir; this.root.updateMatrixWorld(true); }
    },

    _solve() {
      const p = this.pose, b = this.bones, S = this.style, SU = this.setup || {};
      this.poseTrunk();
      // ---- club in the swing plane, pivoting at the chest
      const body = this.body;
      const toBody = (wv) => body.worldToLocal(wv.clone());
      const shL = toBody(wpos(b.uArmL)), shR = toBody(wpos(b.uArmR));
      const cMid = shL.clone().lerp(shR, 0.5);
      // pivot: the address chest point, following the real chest as it turns, rises and shifts
      const pivot = this.chest0.clone().add(cMid.clone().sub(this.addrMid));
      const alpha = p.alpha + p.waggle * (this.putter ? 1 : 0.6);
      const qArm = new T.Quaternion().setFromAxisAngle(this.n, alpha);
      const hinge = p.hinge + p.waggle * 0.5;
      const qClub = new T.Quaternion().setFromAxisAngle(this.n, hinge);
      if (p.roll) qClub.multiply(new T.Quaternion().setFromAxisAngle(this.s, p.roll));
      if (p.twirl) qClub.multiply(new T.Quaternion().setFromAxisAngle(this.s, p.twirl));
      let grip = pivot.clone().add(this.H0.clone().applyQuaternion(qArm));
      let clubQ = qArm.clone().multiply(qClub);
      // post-shot: carry the club down by the side (and a fist pump with the free trail hand)
      if (p.carry > 0) {
        const down = new T.Quaternion().setFromAxisAngle(v(0, 0, 1), -0.25).multiply(new T.Quaternion().setFromAxisAngle(v(1, 0, 0), 0.0));
        const gC = shL.clone().add(v(0.18, -0.55, 0.02));
        grip.lerp(gC, p.carry); clubQ.slerp(down, p.carry);
      }
      // ---- lead arm to the grip (lead hand sits at the top of the grip)
      const sW = this.s.clone().applyQuaternion(clubQ);              // shaft direction (hands -> head), body space
      const faceN = v(0, 0, -1).applyQuaternion(clubQ);              // club-face normal (target at address)
      const hipsW = wpos(b.hips);
      const pole = (sideZ) => body.localToWorld(toBody(hipsW).add(v(-0.25, -0.35, sideZ)));
      const gripW = body.localToWorld(grip.clone().addScaledVector(sW, -0.05));     // lead wrist just above the top of the grip
      const leadReached = twoBone(b.uArmL, b.fArmL, b.handL, gripW, pole(-0.1), v(1, 0, 0));
      // club follows the lead hand if the arm couldn't reach (hands never leave the grip)
      const reachedB = toBody(leadReached).addScaledVector(sW, 0.05);
      const slip = reachedB.clone().sub(grip); grip.add(slip);
      // hand orientation: fingers wrap the grip; back of the lead hand faces the target, trail palm faces it
      void faceN;
      // ---- trail arm: just below the lead hand on the grip (or a fist pump after a great shot)
      let trailT = body.localToWorld(grip.clone().addScaledVector(sW, 0.035));
      if (p.fist > 0) trailT.lerp(body.localToWorld(shR.clone().add(v(0.15, 0.1 + 0.08 * Math.sin(performance.now() / 90), 0.05))), p.fist);
      twoBone(b.uArmR, b.fArmR, b.handR, trailT, pole(0.15), v(1, 0, 0));
      // ---- club mesh at the grip
      this.club.position.copy(grip);
      this.club.quaternion.copy(clubQ);
      // ---- legs: feet locked to the ground (run-up/step-through move them), knees by IK
      const F = this.feet, step = p.step, sw = p.stride ? Math.sin(p.stride * Math.PI) : 0;
      for (const side of ["L", "R"]) {
        const f = F[side], lead = side === "L";
        const lift = lead ? p.lheel * 0.6 : Math.min(1.35, p.heel * 1.3);
        const fz = f.z + (p.stride ? sw * 0.32 * (lead ? 1 : -1) : 0) + (!lead ? -step * 0.55 : 0);
        const fy = (f.y || 0) + (p.stride ? Math.max(0, (lead ? 1 : -1) * Math.cos(p.stride * Math.PI)) * 0.08 : 0);
        // toe pivot: ankle sits 0.07 behind and 0.075 above the toe; rotate about the toe by the heel lift
        const yaw = f.flare * (lead ? 1 : 1) * 0.5 + (!lead ? -p.heel * 0.55 : 0);
        const toe = v(f.x + 0.14 + (!lead ? step * 0.1 : 0), 0.02, fz);
        const back = v(-0.14, 0.075, 0).applyAxisAngle(v(0, 0, 1), -lift).applyAxisAngle(v(0, 1, 0), yaw);
        const ankle = toe.clone().add(back).add(v(0, fy, 0));
        // knee pole: forward over the toes, lead knee kicks in toward the ball on the way back, trail knee in through impact
        const kick = lead ? p.lead : -p.trail * 0.6;
        const hipJ = toBody(wpos(b["thigh" + side]));
        const kp = hipJ.clone().add(v(1, -0.2, (lead ? 1 : -1) * 0.35 * kick));
        const reached = twoBone(b["thigh" + side], b["shin" + side], b["foot" + side], body.localToWorld(ankle.clone()), body.localToWorld(kp), v(1, 0, 0));
        // foot: flat (or rolled up on the toe), pointing toward the ball with its flare
        const fd = v(1, 0, 0).applyAxisAngle(v(0, 0, 1), -lift).applyAxisAngle(v(0, 1, 0), yaw);
        const fu = v(0, 1, 0).applyAxisAngle(v(0, 0, 1), -lift).applyAxisAngle(v(0, 1, 0), yaw);
        const qf = basisRot(v(1, 0, 0), v(0, 1, 0), fd.transformDirection(body.matrixWorld), fu.transformDirection(body.matrixWorld), new T.Quaternion());
        setWorldQuat(b["foot" + side], qf);
        void reached;
      }
      // ---- head & neck: eyes on the ball until impact, then rotate to watch the flight
      const ballB = this.ballLocal.clone();
      const headW = wpos(b.head);
      const headB = toBody(headW);
      let look = ballB.clone().sub(headB).normalize();
      const tgt = v(0.4, 0.15, -1).normalize();
      look.lerp(tgt, cl(p.head, 0, 1)).normalize();
      if (p.look) look.lerp(v(0.15, 0.05, -1).normalize(), p.look).normalize();     // pre-shot look down the target line
      if (p.slump) look.lerp(v(0.6, -0.8, 0.1).normalize(), p.slump * 0.6).normalize();
      const lw = look.transformDirection(body.matrixWorld);
      const up = v(0, 1, 0).transformDirection(body.matrixWorld);
      const qh = basisRot(v(1, 0, 0), v(0, 1, 0), lw, up, new T.Quaternion());
      // split between neck and head
      b.neck.parent.getWorldQuaternion(_q);
      const qn = _q.clone().slerp(qh, 0.4); setWorldQuat(b.neck, qn); setWorldQuat(b.head, qh);
      // ---- whole body: run-up translation
    },
  };

  Golf.Golfer = Golfer;
})();
