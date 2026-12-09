/**
 * Club models — purely cosmetic. Brands only change how the clubs look; club performance
 * comes from clubs.js and is identical whatever brand is chosen.
 *
 * Head frame used by every builder: origin on the ground under the face centre at the leading
 * edge, +x toward the toe, +y up, face looking toward -z (the target), body extending to +z.
 * Each builder returns { group, heel } where `heel` is where the hosel meets the head.
 *
 * Add a brand by adding an entry to BRANDS (colours, finishes and a few shape knobs).
 */
(function () {
  const T = THREE;
  const v = (x, y, z) => new T.Vector3(x, y, z);

  const BRANDS = {
    // Titleist-style: GT-series dark woods, T-series chrome irons with a dark cavity badge,
    // Vokey-style teardrop wedges, Newport-style milled blade putter.
    titleist: {
      name: "Titleist",
      wood:   { crown: 0x17191c, sole: 0x9ea5ac, face: 0x2c2f33, accent: 0xb5121b, pear: 0.28, depth: 1.0 },
      hybrid: { crown: 0x17191c, sole: 0xa9afb5, face: 0x34373b, accent: 0xb5121b },
      iron:   { finish: 0xd3d7db, rough: 0.28, cavity: 0x2a2e33, accent: 0xb5121b, topline: 0.72, offset: 0.0015 },   // T100-style tour iron: thin line, short blade
      wedge:  { finish: 0xdadde1, rough: 0.2, badge: 0x1d2024, accent: 0xb5121b, toe: 1.0 },
      putter: { finish: 0xc8ccd1, rough: 0.32, sight: 0xf2f2f2, dots: 0xc8102e, grip: 0x2a2b2d, gripAccent: 0xb5121b },
      shaft:  { graphite: 0x1a1c1f, band: 0xd8dde2, steel: 0xd0d5da },
      grip:   { base: 0x1f2022, cord: 0x5a5d61 },
    },
  };

  // more brands, derived from the Titleist set with each company's signature colours
  const T0 = BRANDS.titleist, brand = (name, o) => ({ name, wood: { ...T0.wood, ...(o.wood || {}) }, hybrid: { ...T0.hybrid, ...(o.hybrid || {}) }, iron: { ...T0.iron, ...(o.iron || {}) },
    wedge: { ...T0.wedge, ...(o.wedge || {}) }, putter: { ...T0.putter, ...(o.putter || {}) }, shaft: { ...T0.shaft, ...(o.shaft || {}) }, grip: { ...T0.grip, ...(o.grip || {}) } });
  Object.assign(BRANDS, {
    taylormade: brand("TaylorMade", { wood: { crown: 0x0f1012, sole: 0xb9bec4, face: 0xc73b2c, accent: 0xd5202a }, hybrid: { crown: 0x0f1012, face: 0xc73b2c }, iron: { cavity: 0x111214, accent: 0xd5202a }, putter: { finish: 0x1c1d20, sight: 0xffffff, dots: 0xd5202a, gripAccent: 0xd5202a }, shaft: { graphite: 0x2a2c30, band: 0xd5202a } }),
    callaway: brand("Callaway", { wood: { crown: 0x14171c, sole: 0x8fa3b8, face: 0x2a3340, accent: 0x2f6fd6 }, hybrid: { crown: 0x14171c }, iron: { cavity: 0x23324a, accent: 0x2f6fd6 }, wedge: { badge: 0x23324a, accent: 0x2f6fd6 }, putter: { finish: 0xd0d4d8, dots: 0x2f6fd6, gripAccent: 0x2f6fd6 }, shaft: { band: 0x2f6fd6 } }),
    ping: brand("Ping", { wood: { crown: 0x1b1d20, sole: 0x6a6f75, face: 0x2b2d31, accent: 0x2f7fd6 }, iron: { finish: 0xbfc4c9, cavity: 0x1a1c1f, accent: 0x2f7fd6 }, wedge: { finish: 0x3a3d42, badge: 0x111, accent: 0x2f7fd6 }, putter: { finish: 0x2c2e32, dots: 0x2f7fd6 }, grip: { base: 0x111214, cord: 0x2f7fd6 } }),
    cobra: brand("Cobra", { wood: { crown: 0x121314, sole: 0xe8c22a, face: 0x2b2d31, accent: 0xf4c430 }, hybrid: { sole: 0xe8c22a }, iron: { cavity: 0x111, accent: 0xf4c430 }, wedge: { accent: 0xf4c430 }, putter: { dots: 0xf4c430, gripAccent: 0xf4c430 }, shaft: { band: 0xf4c430 } }),
    mizuno: brand("Mizuno", { wood: { crown: 0x1a2a4a, sole: 0x9fb0c8, face: 0x22262c, accent: 0x2a6bd8 }, hybrid: { crown: 0x1a2a4a }, iron: { finish: 0xe2e6ea, rough: 0.18, cavity: 0x1a2a4a, accent: 0x2a6bd8 }, wedge: { finish: 0xc9ced3, badge: 0x1a2a4a, accent: 0x2a6bd8 }, putter: { dots: 0x2a6bd8 }, shaft: { band: 0x2a6bd8 } }),
    srixon: brand("Srixon / Cleveland", { wood: { crown: 0x101114, sole: 0xa4a9af, face: 0x2b2d31, accent: 0xcf1f2e }, iron: { cavity: 0x2a2c30, accent: 0xcf1f2e }, wedge: { finish: 0xb08a5a, rough: 0.4, badge: 0x2a2c30, accent: 0xcf1f2e }, putter: { dots: 0xcf1f2e } }),
    pxg: brand("PXG", { wood: { crown: 0x0b0b0c, sole: 0x2a2a2c, face: 0x1a1a1c, accent: 0xe8e8e8 }, hybrid: { crown: 0x0b0b0c, sole: 0x2a2a2c }, iron: { finish: 0x2c2d30, rough: 0.35, cavity: 0x0b0b0c, accent: 0xe8e8e8 }, wedge: { finish: 0x2c2d30, badge: 0x0b0b0c, accent: 0xe8e8e8 }, putter: { finish: 0x1a1a1c, dots: 0xffffff }, shaft: { graphite: 0x0b0b0c, band: 0xe8e8e8 }, grip: { base: 0x0b0b0c, cord: 0x8a8a8a } }),
    lab: brand("L.A.B. Golf", { putter: { finish: 0x2a2c30, sight: 0x9bdc3a, dots: 0x9bdc3a, grip: 0x1d1e20, gripAccent: 0x9bdc3a } }),
    bettinardi: brand("Bettinardi", { putter: { finish: 0xc9b37a, rough: 0.3, sight: 0x111, dots: 0x1f6fd6, grip: 0x1d1e20, gripAccent: 0x1f6fd6 } }),
  });

  // ---- shared bits ----------------------------------------------------------------------------
  let env = null;
  function envMap() {
    if (env) return env;
    const c = document.createElement("canvas"); c.width = 128; c.height = 64;
    const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, "#9cc4ec"); gr.addColorStop(0.42, "#f4f8fc"); gr.addColorStop(0.5, "#ffffff");
    gr.addColorStop(0.56, "#7d9a64"); gr.addColorStop(1, "#3d5a2c");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 64);
    g.fillStyle = "rgba(255,255,255,0.9)"; g.fillRect(30, 8, 22, 10); g.fillRect(84, 12, 14, 6);   // soft "windows" for highlights
    env = new T.CanvasTexture(c); env.mapping = T.EquirectangularReflectionMapping;
    return env;
  }
  const mats = {};
  function mat(key, color, metal, rough, extra) {
    const k = key + color + metal + rough;
    if (!mats[k]) mats[k] = new T.MeshStandardMaterial(Object.assign({ color, metalness: metal, roughness: rough, envMap: envMap(), envMapIntensity: 0.9, side: T.DoubleSide }, extra || {}));
    return mats[k];
  }
  let grooveTex = null;
  function grooves(repY) {
    if (!grooveTex) {
      const c = document.createElement("canvas"); c.width = 4; c.height = 16;
      const g = c.getContext("2d"); g.fillStyle = "rgba(0,0,0,0)"; g.clearRect(0, 0, 4, 16);
      g.fillStyle = "rgba(25,28,32,0.85)"; g.fillRect(0, 0, 4, 4);
      grooveTex = new T.CanvasTexture(c); grooveTex.wrapS = grooveTex.wrapT = T.RepeatWrapping;
    }
    const t = grooveTex.clone(); t.needsUpdate = true; t.repeat.set(1, repY); return t;
  }
  const add = (g, m, geo, x, y, z) => { const o = new T.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); o.castShadow = true; g.add(o); return o; };

  // ---- woods / hybrids: a deformed sphere with a flat lofted face and flat sole ----------------
  function metalWood(B, a, b, c, loft, opts) {
    const geo = new T.SphereGeometry(1, 40, 24), p = geo.attributes.position;
    const tl = Math.tan(loft), f = c * 0.32, soleY = -b * 0.72;
    const col = new Float32Array(p.count * 3), crown = new T.Color(B.crown), sole = new T.Color(B.sole), face = new T.Color(B.face);
    for (let i = 0; i < p.count; i++) {
      let X = p.getX(i) * a, Y = p.getY(i) * b, Z = (p.getZ(i) + 1) * c;
      X *= 1 - (opts.pear || 0) * 0.5 + (opts.pear || 0) * (Z / (2 * c));      // wider toward the back (pear / triangle)
      X += (Z / (2 * c)) * a * 0.12;                                           // toe-heavy rear outline
      Y = Math.max(Y, soleY);
      const fz = f + (Y - soleY) * tl;                                         // lofted face plane
      const onFace = Z <= fz + 0.0015;
      Z = Math.max(Z, fz);
      p.setXYZ(i, X, Y - soleY, Z - f);
      const C = onFace ? face : Y < soleY + b * 0.28 ? sole : crown;
      col[i * 3] = C.r; col[i * 3 + 1] = C.g; col[i * 3 + 2] = C.b;
    }
    geo.setAttribute("color", new T.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const g = new T.Group();
    add(g, mat("wood", 0xffffff, 0.45, 0.3, { vertexColors: true }), geo);
    // score lines on the face
    const fw = a * 1.15, fh = (b - soleY) * 0.62;
    const fg = new T.PlaneGeometry(fw, fh); fg.rotateY(Math.PI);
    const fm = new T.MeshStandardMaterial({ map: grooves(16), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: T.DoubleSide });
    const fp = add(g, fm, fg, 0, (b - soleY) * 0.45, 0); fp.rotation.x = loft; fp.position.z = (b - soleY) * 0.45 * tl - 0.0012;
    // sole weight port and a thin accent line round the skirt
    const w = add(g, mat("port", B.sole, 0.9, 0.25), new T.CylinderGeometry(a * 0.14, a * 0.14, 0.004, 16), a * 0.25, 0.0015, c * 1.45);
    w.scale.z = 1;
    const ring = add(g, mat("acc", B.accent, 0.3, 0.4), new T.TorusGeometry(1, 0.03, 4, 40), 0, b * 0.3, c * 0.95);
    ring.rotation.x = Math.PI / 2; ring.scale.set(a * 0.95, c * 0.9, b * 0.4); ring.visible = !!opts.accentRing;
    return { group: g, heel: v(-a * 0.72, (b - soleY) * 0.85, c * 0.22) };
  }

  // ---- irons / wedges: an extruded blade profile, lofted about the leading edge ----------------
  function bladeShape(len, hHeel, hToe, round) {
    const s = new T.Shape(), x0 = -len * 0.5, x1 = len * 0.5;
    s.moveTo(x0 + 0.004, 0);
    s.lineTo(x1 - 0.012, 0);
    s.quadraticCurveTo(x1 + 0.004 * round, 0.002, x1 + 0.002, hToe * 0.45);   // rounded toe
    s.quadraticCurveTo(x1 - 0.002 + 0.006 * round, hToe * 0.98, x1 - 0.018 - 0.006 * round, hToe);
    s.lineTo(x0 + 0.006, hHeel);                                                // top line falling to the heel
    s.quadraticCurveTo(x0 - 0.006, hHeel * 0.6, x0 + 0.004, 0);
    return s;
  }
  /**
   * Iron / wedge heads by model: "mb" muscle-back blade (thin, solid back), "t100" players cavity, "pd" hollow-body
   * players distance (smooth back plate), "stk" game-improvement (thicker top line, cavity), "sgi" super
   * game-improvement (chunky, deep cavity), "utility" driving iron (dark, hollow, wide sole);
   * wedges: "stk" teardrop, "tour" raw dark finish, "ht" high-toe, "cav" cavity wedge.
   */
  function ironHead(B, loft, wedge, model) {
    const g = new T.Group(), blade = new T.Group(); g.add(blade);
    const M = model || (wedge ? "stk" : "t100");
    const big = wedge ? 1 : { mb: 0.94, t100: 1, pd: 1.04, stk: 1.07, sgi: 1.13, utility: 1.06 }[M] || 1;
    const len = (wedge ? 0.082 : 0.072 - (loft - 20) * 0.00008) * big, hHeel = (wedge ? 0.034 : 0.031) * big;
    const hToe = (wedge ? 0.062 : 0.047 + (loft - 20) * 0.0002) * (wedge ? (B.toe || 1) * (M === "ht" ? 1.18 : 1) : big);
    const chrome = wedge && M === "tour" ? mat("rawW", 0x3a3d40, 0.85, 0.42) : M === "utility" ? mat("dkI", 0x2b2e33, 0.8, 0.3) : mat("chrome", B.finish, 1, B.rough);
    const shape = bladeShape(len, hHeel, hToe, wedge ? (M === "ht" ? 2.2 : 1.6) : M === "mb" ? 0.8 : 1);
    const t = 0.009 * (B.topline || 1) * (wedge ? 1 : { mb: 0.85, pd: 1.25, stk: 1.3, sgi: 1.55, utility: 1.45 }[M] || 1);
    add(blade, chrome, new T.ExtrudeGeometry(shape, { depth: t, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0012, bevelSegments: 2, curveSegments: 10 }));
    // grooves (ShapeGeometry uv = x/y in yards)
    const face = new T.ShapeGeometry(bladeShape(len * 0.8, hHeel * 0.8, hToe * 0.8, 1));
    face.rotateY(Math.PI); face.translate(-len * 0.03, hHeel * 0.1, -0.0018);
    const gm = new T.MeshStandardMaterial({ map: grooves(1 / 0.0034), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: T.DoubleSide });
    add(blade, gm, face);
    if (!wedge && M === "mb") {
      // muscle-back: a solid bar of steel low behind the sweet spot, no cavity
      const m = new T.Shape(); m.moveTo(-len * 0.46, 0); m.lineTo(len * 0.46, 0); m.quadraticCurveTo(len * 0.5, hToe * 0.3, len * 0.36, hToe * 0.5);
      m.quadraticCurveTo(0, hHeel * 0.62, -len * 0.44, hHeel * 0.55); m.lineTo(-len * 0.46, 0);
      add(blade, chrome, new T.ExtrudeGeometry(m, { depth: 0.0085, bevelEnabled: true, bevelThickness: 0.0025, bevelSize: 0.0022, bevelSegments: 4, curveSegments: 12 }), 0, 0, t);
      add(blade, mat("acc", B.accent, 0.3, 0.4), new T.BoxGeometry(len * 0.12, 0.0016, 0.001), len * 0.15, hToe * 0.36, t + 0.0108).rotation.z = 0.1;
    } else if (!wedge && (M === "pd" || M === "utility")) {
      // hollow body: a smooth closed back plate with a satin insert
      const m = new T.Shape(); m.moveTo(-len * 0.46, 0); m.lineTo(len * 0.47, 0); m.quadraticCurveTo(len * 0.52, hToe * 0.45, len * 0.38, hToe * 0.8);
      m.quadraticCurveTo(0, hHeel * 0.9, -len * 0.44, hHeel * 0.78); m.lineTo(-len * 0.46, 0);
      const dep = M === "utility" ? 0.014 : 0.01;
      add(blade, chrome, new T.ExtrudeGeometry(m, { depth: dep, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0018, bevelSegments: 3, curveSegments: 10 }), 0, 0, t);
      add(blade, mat("satin", 0x9aa1a8, 0.85, 0.5), new T.BoxGeometry(len * 0.6, hToe * 0.34, 0.001), len * 0.04, hToe * 0.36, t + dep + 0.0022).rotation.z = 0.1;
      add(blade, mat("acc", B.accent, 0.3, 0.4), new T.BoxGeometry(len * 0.26, 0.0018, 0.0012), len * 0.12, hToe * 0.18, t + dep + 0.0025).rotation.z = 0.1;
    } else if (!wedge && (M === "stk" || M === "sgi")) {
      // cavity back: raised perimeter rim round a hollow, and a big undercut sole
      const deep = M === "sgi" ? 1.5 : 1;
      const rim = new T.Shape(); rim.moveTo(-len * 0.47, 0); rim.lineTo(len * 0.48, 0); rim.quadraticCurveTo(len * 0.54, hToe * 0.5, len * 0.4, hToe * 0.92); rim.lineTo(-len * 0.44, hHeel * 0.9); rim.lineTo(-len * 0.47, 0);
      const hole = new T.Path(); hole.moveTo(-len * 0.36, hToe * 0.22); hole.lineTo(len * 0.36, hToe * 0.22); hole.lineTo(len * 0.3, hToe * 0.75); hole.lineTo(-len * 0.34, hHeel * 0.72); hole.lineTo(-len * 0.36, hToe * 0.22);
      rim.holes.push(hole);
      add(blade, chrome, new T.ExtrudeGeometry(rim, { depth: 0.007 * deep, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0012, bevelSegments: 2, curveSegments: 8 }), 0, 0, t);
      const sole = new T.Shape(); sole.moveTo(-len * 0.46, 0); sole.lineTo(len * 0.47, 0); sole.lineTo(len * 0.44, hToe * 0.2); sole.lineTo(-len * 0.44, hToe * 0.2); sole.lineTo(-len * 0.46, 0);
      add(blade, chrome, new T.ExtrudeGeometry(sole, { depth: 0.014 * deep, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0016, bevelSegments: 3 }), 0, 0, t);
      add(blade, mat("cav", B.cavity, 0.4, 0.35), new T.BoxGeometry(len * 0.5, hToe * 0.22, 0.0012), len * 0.02, hToe * 0.47, t + 0.003);
      add(blade, mat("acc", B.accent, 0.3, 0.4), new T.BoxGeometry(len * 0.4, 0.002, 0.0012), len * 0.02, hToe * 0.33, t + 0.0034);
    } else if (!wedge) {
      // T100-style back: a slim, shallow muscle band low down (reads as a blade at address), a small
      // two-tone badge and a thin accent line — no deep cavity or chunky slab
      const m = new T.Shape(); m.moveTo(-len * 0.45, 0); m.lineTo(len * 0.47, 0); m.quadraticCurveTo(len * 0.52, hToe * 0.22, len * 0.4, hToe * 0.36);
      m.quadraticCurveTo(0, hHeel * 0.42, -len * 0.43, hHeel * 0.4); m.lineTo(-len * 0.45, 0);
      add(blade, chrome, new T.ExtrudeGeometry(m, { depth: 0.0055, bevelEnabled: true, bevelThickness: 0.0016, bevelSize: 0.0012, bevelSegments: 3, curveSegments: 10 }), 0, 0, t);
      const satin = mat("satin", 0x9aa1a8, 0.85, 0.5);
      const badge = add(blade, satin, new T.BoxGeometry(len * 0.42, hToe * 0.12, 0.0012), len * 0.08, hToe * 0.19, t + 0.0073); badge.rotation.z = 0.1;
      add(blade, mat("cav", B.cavity, 0.4, 0.35), new T.BoxGeometry(len * 0.18, hToe * 0.08, 0.0013), len * 0.2, hToe * 0.2, t + 0.0076).rotation.z = 0.1;
      add(blade, mat("acc", B.accent, 0.3, 0.4), new T.BoxGeometry(len * 0.5, 0.0016, 0.0012), len * 0.04, hToe * 0.31, t + 0.0072).rotation.z = 0.1;
    } else {
      // wide, cambered sole (bounce) and a small back badge
      const sole = new T.Shape(); sole.moveTo(-len * 0.45, 0); sole.lineTo(len * 0.44, 0); sole.quadraticCurveTo(len * 0.52, 0.008, len * 0.4, 0.014); sole.lineTo(-len * 0.42, 0.012); sole.lineTo(-len * 0.45, 0);
      add(blade, chrome, new T.ExtrudeGeometry(sole, { depth: M === "cav" ? 0.018 : 0.014, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 3 }), 0, 0, t);
      if (M === "cav") {   // cavity wedge: a perimeter rim round a shallow cavity
        const rim = new T.Shape(); rim.moveTo(-len * 0.44, 0); rim.lineTo(len * 0.44, 0); rim.lineTo(len * 0.36, hToe * 0.85); rim.lineTo(-len * 0.4, hHeel * 0.9); rim.lineTo(-len * 0.44, 0);
        const h = new T.Path(); h.moveTo(-len * 0.3, hToe * 0.3); h.lineTo(len * 0.3, hToe * 0.3); h.lineTo(len * 0.26, hToe * 0.7); h.lineTo(-len * 0.28, hHeel * 0.72); h.lineTo(-len * 0.3, hToe * 0.3); rim.holes.push(h);
        add(blade, chrome, new T.ExtrudeGeometry(rim, { depth: 0.005, bevelEnabled: false }), 0, 0, t);
      }
      add(blade, mat("cav", B.badge, 0.4, 0.35), new T.BoxGeometry(len * 0.32, hToe * 0.16, 0.0015), len * 0.12, hToe * 0.5, t + 0.002).rotation.z = 0.18;
      add(blade, mat("acc", B.accent, 0.3, 0.4), new T.CircleGeometry(0.004, 12), len * 0.3, hToe * 0.68, t + 0.0035).rotation.y = Math.PI;
    }
    const L = loft * Math.PI / 180;
    blade.rotation.x = L;                           // lay the face back by its loft (pivoting on the leading edge)
    blade.position.y = Math.sin(L) * (t + 0.01);    // keep the trailing edge out of the ground
    blade.position.z = B.offset || 0;               // a touch of offset
    // short hosel stub that blends into the heel
    return { group: g, heel: v(-len * 0.5 + 0.004, hHeel * 0.75 + blade.position.y, 0.006) };
  }

  // ---- putter: Newport-style milled blade with a plumber's neck ------------------------------
  function putterHead(B) {
    const g = new T.Group(), m = mat("putter", B.finish, 1, B.rough);
    const L = 0.112, H = 0.022, D = 0.032;
    add(g, m, new T.BoxGeometry(L, H, 0.009), 0, H / 2, 0.0045);                       // face bar
    add(g, m, new T.BoxGeometry(L * 0.9, 0.011, D - 0.009), 0, 0.0055, 0.009 + (D - 0.009) / 2);   // back flange
    for (const s of [-1, 1]) add(g, m, new T.BoxGeometry(0.014, H * 0.9, D), s * (L / 2 - 0.007), H * 0.45, D / 2);   // heel / toe weights
    add(g, mat("sight", B.sight, 0, 0.5), new T.BoxGeometry(0.0018, 0.0006, D * 0.55), 0, 0.0113, D * 0.62);       // sight line
    for (const s of [-1, 1]) add(g, mat("dots", B.dots, 0.1, 0.4), new T.CylinderGeometry(0.0022, 0.0022, 0.0008, 10), s * (L / 2 - 0.007), H * 0.9 + 0.0004, D * 0.7);
    // plumber's neck: a post up from the face bar, a short bend toward the heel
    const neck = mat("putter", B.finish, 1, B.rough);
    add(g, neck, new T.CylinderGeometry(0.0045, 0.0045, 0.014, 10), -L * 0.28, H + 0.007, 0.004);
    const bend = add(g, neck, new T.CylinderGeometry(0.0045, 0.0045, 0.016, 10), -L * 0.28 - 0.007, H + 0.014, 0.004); bend.rotation.z = Math.PI / 2;
    return { group: g, heel: v(-L * 0.28 - 0.015, H + 0.014, 0.004) };
  }

  /**
   * Putter heads by model: "stk" Newport blade, "tour" milled blade (dark, milled face), "mallet" half-moon,
   * "moi" winged high-MOI mallet, "armlock" face-balanced mallet (long shaft + forearm grip), "broom" blade on a long shaft.
   */
  function putterVariant(B, model) {
    if (!model || model === "stk") return putterHead(B);
    if (model === "tour" || model === "broom") {
      const r = putterHead(model === "tour" ? { ...B, finish: 0x3b3f44, rough: 0.45 } : B);
      if (model === "tour") add(r.group, mat("mill", 0x6c7178, 1, 0.6), new T.BoxGeometry(0.09, 0.012, 0.0006), 0, 0.011, -0.0004);
      return r;
    }
    const g = new T.Group(), m = mat("pmal", model === "moi" ? 0x2a2c30 : 0xb9bec4, 0.95, 0.35), acc = mat("pacc", model === "moi" ? 0xc8102e : 0x1d1f22, 0.3, 0.5);
    const W = model === "moi" ? 0.105 : 0.1, D = model === "moi" ? 0.085 : model === "armlock" ? 0.07 : 0.058, H = 0.02;
    add(g, m, new T.BoxGeometry(W, H, 0.012), 0, H / 2, 0.006);
    add(g, mat("insert", 0x15171a, 0.2, 0.7), new T.BoxGeometry(W * 0.7, H * 0.6, 0.001), 0, H * 0.5, -0.0006);
    if (model === "moi") {
      for (const s of [-1, 1]) { const wing = add(g, m, new T.BoxGeometry(0.02, 0.012, D), s * (W / 2 - 0.012), 0.006, D / 2); wing.rotation.y = s * 0.22; }
      add(g, acc, new T.BoxGeometry(0.03, 0.008, 0.03), 0, 0.004, D * 0.72);
      add(g, mat("sight", B.sight, 0, 0.5), new T.BoxGeometry(0.004, 0.0006, D * 0.8), 0, 0.0122, D * 0.45);
    } else {
      const half = new T.CylinderGeometry(W / 2, W / 2, 0.012, 28, 1, false, -Math.PI / 2, Math.PI); half.scale(1, 1, (D - 0.012) / (W / 2));
      add(g, m, half, 0, 0.006, 0.012);
      for (let k = 0; k < 3; k++) add(g, mat("sight", B.sight, 0, 0.5), new T.BoxGeometry(0.0016, 0.0006, D * 0.55), (k - 1) * 0.016, 0.0123, D * 0.5);
      if (model === "armlock") add(g, acc, new T.CylinderGeometry(0.006, 0.006, 0.004, 12), 0, 0.0122, D * 0.8);
    }
    add(g, m, new T.CylinderGeometry(0.0042, 0.0042, 0.02, 10), -0.006, H + 0.01, 0.01);   // center-shafted, face-balanced
    return { group: g, heel: v(-0.006, H + 0.02, 0.01) };
  }

  // ---- shaft and grip --------------------------------------------------------------------------
  function tube(a, b, r0, r1, m, seg) {
    const d = b.clone().sub(a), len = d.length();
    const o = new T.Mesh(new T.CylinderGeometry(r1, r0, len, seg || 10), m);
    o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(v(0, 1, 0), d.normalize()); o.castShadow = true;
    return o;
  }

  const ClubModels = {
    BRANDS,
    HEAD_SCALE: 1.5,
    brands() { return Object.keys(BRANDS).map((k) => ({ key: k, name: BRANDS[k].name })); },

    /**
     * Build a club into `group` (the club group in the golfer's hands; origin = hands).
     * s = unit shaft direction (hands → ball), tip = ball centre relative to the hands.
     */
    build(group, spec, s, tip, brandKey) {
      const vr = ClubModels.variant && ClubModels.variant(spec);   // career gear: { look, brand }; quick play = tour look
      const model = vr && typeof vr === "object" ? vr.look : vr || null;
      const B = BRANDS[(vr && vr.brand) || brandKey] || BRANDS.titleist, type = spec.type;
      const loftR = (spec.loft || 10) * Math.PI / 180;
      let head;
      if (type === "putter") head = putterVariant(B.putter, model);
      else if (type === "wood") {
        const D = spec.id === "D", k = { max: 1.06, mini: D ? 0.86 : 1.12, tour: 0.96, draw: 1.02, hl: 1.04 }[model] || 1;
        const Bw = model === "max" ? { ...B.wood, sole: 0xd5d9de } : model === "tour" ? { ...B.wood, crown: 0x0c0d0f } : B.wood;
        head = D ? metalWood(Bw, 0.066 * k, 0.034 * (model === "tour" ? 1.06 : 1), 0.062 * k, loftR, { pear: model === "draw" ? 0.1 : Bw.pear, accentRing: model === "max" })
                 : metalWood(Bw, 0.05 * k, 0.021 * (model === "hl" ? 0.92 : 1), 0.042 * k, loftR, { pear: Bw.pear * 0.8 });
      } else if (type === "hybrid") head = model === "utility" ? ironHead(B.iron, spec.loft || 20, false, "utility")
        : metalWood(model === "tour" ? { ...B.hybrid, crown: 0x0c0d0f } : B.hybrid, 0.046 * (model === "rescue" ? 1.1 : model === "tour" ? 0.94 : 1), 0.024, 0.033 * (model === "rescue" ? 1.15 : 1), loftR, { pear: 0.1 });
      else head = ironHead(type === "wedge" ? B.wedge : B.iron, spec.loft || 30, type === "wedge", model);

      // head sits on the ground behind the ball, face centred on it
      // the game's ball is drawn ~1.8x real size for visibility, so heads are scaled to match it
      const K = ClubModels.HEAD_SCALE, ground = tip.clone().add(v(0, -0.025, 0.04));
      head.group.position.copy(ground); head.group.scale.setScalar(K);
      group.add(head.group);
      const heelW = head.heel.clone().multiplyScalar(K).add(ground);
      const hoselLen = type === "putter" ? 0.0 : type === "wood" || type === "hybrid" ? 0.045 : 0.058;
      const hoselTop = heelW.clone().addScaledVector(s, -hoselLen);
      const metal = type === "putter" ? mat("putter", B.putter.finish, 1, B.putter.rough) : type === "wood" || type === "hybrid" ? mat("hosel", 0x2a2d31, 0.7, 0.3) : mat("chrome", (type === "wedge" ? B.wedge : B.iron).finish, 1, (type === "wedge" ? B.wedge : B.iron).rough);
      if (hoselLen) group.add(tube(heelW, hoselTop, 0.0068, 0.0058, metal, 12));
      group.add(tube(hoselTop, hoselTop.clone().addScaledVector(s, -0.012), 0.0058, 0.0056, mat("ferrule", 0x111214, 0.2, 0.4)));   // ferrule

      // shaft: graphite for woods/hybrids (with a band), stepped steel for irons, wedges and putters
      const top = s.clone().multiplyScalar(-0.07), shaftEnd = hoselTop.clone().addScaledVector(s, -0.012);
      const graphite = type === "wood" || type === "hybrid";
      const shaftM = graphite ? mat("gr", B.shaft.graphite, 0.35, 0.3) : mat("steel", B.shaft.steel, 1, 0.18);
      group.add(tube(shaftEnd, top, 0.0047, 0.0068, shaftM, 10));
      if (graphite) group.add(tube(top.clone().lerp(shaftEnd, 0.18), top.clone().lerp(shaftEnd, 0.32), 0.0067, 0.0066, mat("band", B.shaft.band, 0.5, 0.3)));
      else for (const f of [0.38, 0.5, 0.6, 0.68, 0.75]) group.add(tube(top.clone().lerp(shaftEnd, f), top.clone().lerp(shaftEnd, f + 0.012), 0.0066 - f * 0.002, 0.0066 - f * 0.002, shaftM)); // steps

      // grip
      const g0 = s.clone().multiplyScalar(-0.085), g1 = s.clone().multiplyScalar(0.19);
      if (type === "putter" && (model === "armlock" || model === "broom")) {
        // arm-lock: an extra-long thick grip running up the lead forearm; broomstick: long shaft to the chest, split grip
        const up = model === "armlock" ? 0.34 : 0.5, gTop = s.clone().multiplyScalar(-0.085 - up);
        group.add(tube(top, gTop, 0.0062, 0.0062, mat("steel", B.shaft.steel, 1, 0.18)));
        if (model === "armlock") {
          const pg = tube(gTop, g1, 0.0145, 0.0095, mat("pgrip", B.putter.grip, 0, 0.75), 4); pg.rotateY(Math.PI / 4); group.add(pg);
          group.add(tube(gTop, gTop.clone().lerp(g1, 0.08), 0.0152, 0.0148, mat("pga", B.putter.gripAccent, 0, 0.6), 4).rotateY(Math.PI / 4));
        } else {
          group.add(tube(gTop, gTop.clone().lerp(g0, 0.45), 0.0125, 0.0115, mat("pgrip", B.putter.grip, 0, 0.75), 12));
          group.add(tube(g0, g1, 0.0112, 0.009, mat("pgrip", B.putter.grip, 0, 0.75), 12));
        }
      } else if (type === "putter") {
        const pg = tube(g0, g1, 0.0115, 0.0085, mat("pgrip", B.putter.grip, 0, 0.75), 4); pg.rotateY(Math.PI / 4); group.add(pg);   // flat-front pistol
        group.add(tube(g0.clone().lerp(g1, 0.45), g0.clone().lerp(g1, 0.52), 0.0112, 0.0108, mat("pga", B.putter.gripAccent, 0, 0.6), 4).rotateY(Math.PI / 4));
      } else {
        group.add(tube(g0, g1, 0.0108, 0.0082, mat("grip", B.grip.base, 0, 0.8), 14));
        group.add(tube(g0.clone().lerp(g1, 0.05), g0.clone().lerp(g1, 0.07), 0.0111, 0.0109, mat("cord", B.grip.cord, 0, 0.8), 14));
        group.add(tube(g0, g0.clone().addScaledVector(s, -0.004), 0.0112, 0.0112, mat("cap", B.grip.cord, 0, 0.7), 14));   // butt cap
      }
    },
  };

  window.Golf = window.Golf || {};
  Golf.ClubModels = ClubModels;
})();
