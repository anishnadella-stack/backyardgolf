/* ============================================================================
 * Architect — the permanent golf-course geometry standard.
 *
 * Every hole of every course (hand-authored, tour shorthand, traced or future)
 * passes through here before it is turned into terrain. The architect decides,
 * per course style and per hole:
 *
 *   - a hole ARCHETYPE (cape, narrow landing, offset landing, split fairway,
 *     three-shot par 5, redan par 3 ...) — no two neighbouring holes share one
 *   - FAIRWAY pieces: variable-width, independently wavy left/right edges,
 *     rounded noses, landing-zone bulges, pinches at hazards, split routes,
 *     target islands and an approach that feeds the green
 *   - LANDFORMS: ridges, swales, plateaus, sidehills, framing mounds,
 *     links humps & hollows — designed, not random noise
 *   - GREEN OUTLINE built from overlapping lobes (kidney, pear, peanut,
 *     boomerang, redan, clover with fingers, double green ...), area-matched
 *   - GREEN CONTOURS: tilt, tiers, false fronts, spines, swales, crowns,
 *     shoulders, backstops, saddles + micro undulation, in real mesh height
 *   - GREEN COMPLEX: plinth, runoff/collection, bowl or flush surrounds
 *   - BUNKER STYLE + SHAPE: flashed parkland, links pots, sandy waste,
 *     cross bunkers — irregular perimeters with real depth, faces and lips
 *
 * A hole may override any part with `def.design` (see COURSE_DESIGNS /
 * editor.html). Everything is deterministic from the course seed so online
 * play and replays stay in sync.
 * ==========================================================================*/
(function () {
  const U = Golf.util;
  const TAU = Math.PI * 2;
  const sm = (a, b, x) => U.smooth(a, b, x);
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

  // ---------------------------------------------------------------------------
  // Course styles: how a course "thinks" about greens, bunkers and ground.
  // weights: higher = more likely. Course ids override the theme default.
  // ---------------------------------------------------------------------------
  const BASE = {
    shapes: { kidney: 3, pear: 2, peanut: 2, boomerang: 1.4, angled: 2, clover: 1.6, wide: 1.2, shelf: 1.2 },
    contours: { tiered: 3, falseFront: 2.2, spine: 2, saddle: 1.4, backstop: 1.5, bowl: 1, shelf3: 1.2, subtle: 0.8 },
    complex: { plinth: 3, runoff: 1.5, bowl: 1, flush: 1 },
    p4: { cape: 3, narrowLanding: 2, offsetLanding: 2.4, hourglass: 1.6, diagonal: 1.6, funnel: 1.4, split: 0.7 },
    p5: { threeShot: 2, reachable: 2, doubleDogleg: 1.6, hourglass: 1, split5: 0.8 },
    p3: { carry: 2, plateau: 2, redan: 1.2, punchbowl: 0.8, angled: 1.6, biarritz: 0.6 },
    land: { ridge: 2, plateau: 1.5, sidehill: 2, bowl: 1, upslope: 1.2, downslope: 1.4 },
    bunker: "flashed", fwMul: 1, edgeAmp: 1, landAmp: 1, contourAmp: 1, humps: 0, frameMounds: 1, gsGap: 2.6,
  };
  const THEME_STYLE = {
    parkland: {},
    southern: { contours: { tiered: 2.5, falseFront: 2, spine: 1.6, saddle: 1.4, backstop: 1.8, bowl: 1.2, shelf3: 1, subtle: 1 } },
    tropical: { complex: { plinth: 2, runoff: 2, bowl: 1, flush: 1 }, landAmp: 1.2 },
    coastal: { bunker: "rugged", shapes: { kidney: 2, pear: 2, peanut: 2, angled: 2, clover: 1, wide: 1.5, boomerang: 1, shelf: 1 }, complex: { plinth: 1.5, runoff: 2.5, bowl: 1, flush: 1 }, edgeAmp: 1.3, landAmp: 1.2 },
    links: { bunker: "pot", fwMul: 1.25, edgeAmp: 1.5, humps: 1, frameMounds: 0.4, gsGap: 3,
      shapes: { wide: 2, peanut: 2, angled: 1.8, kidney: 1.5, redanShape: 1, double: 1.1, pear: 1, clover: 0.6 },
      contours: { subtle: 1, falseFront: 2.4, crowned: 1.2, spine: 2, saddle: 2, bowl: 1.4, tiered: 1 },
      complex: { flush: 3, runoff: 2.5, bowl: 1.2, plinth: 0.4 },
      p4: { broad: 3, offsetLanding: 2, diagonal: 2, cape: 1.5, hourglass: 1.2, split: 1 } },
    sandhills: { bunker: "waste", shapes: { kidney: 1.4, pear: 1.6, wide: 1.2, peanut: 1.2, angled: 1.3, shelf: 1 },
      contours: { crowned: 4, falseFront: 2, spine: 1, saddle: 1, tiered: 0.6 },
      complex: { runoff: 4, plinth: 1.2, flush: 0.4 }, edgeAmp: 1.3 },
    desert: { bunker: "flashed", p4: { target: 2.5, cape: 2, offsetLanding: 2, diagonal: 1.5, narrowLanding: 1.5, funnel: 1 }, edgeAmp: 1.2,
      complex: { plinth: 2.5, runoff: 2, bowl: 1, flush: 0.5 } },
  };
  const COURSE_STYLE = {
    // Augusta: big, bold contours, false fronts, rolling ground, few but large flashed bunkers
    magnolia: { contourAmp: 1.35, landAmp: 1.5, contours: { tiered: 3, falseFront: 3, spine: 3, saddle: 2, backstop: 1.5, bowl: 1 }, complex: { plinth: 3, runoff: 2, bowl: 1 } },
    // Pinehurst No. 2: turtlebacks shedding the ball into collection areas, sandy waste
    pinehurst: { contours: { crowned: 6, falseFront: 1.5 }, complex: { runoff: 6, plinth: 1 }, contourAmp: 1.15 },
    // St Andrews / links: humps and hollows, double greens, pots
    oldlinks: { shapes: { double: 3, wide: 2, peanut: 1.5, angled: 1 }, contourAmp: 1.1, landAmp: 1.4, humps: 1.4 },
    links: { humps: 1.2 },
    carnoustie: { humps: 1.1 }, straits: { humps: 1.3, bunker: "rugged" }, birkdale: { humps: 1 },
    shinnecock: { complex: { runoff: 3, flush: 1.5 }, contours: { crowned: 2, falseFront: 2.5, spine: 2 } },
    // Oakmont: lightning-fast, tilted greens
    oaks: { contours: { tiered: 1.5, spine: 2.5, falseFront: 2, saddle: 2 }, contourAmp: 1.2 },
    // TPC Sawgrass (traced): small, tilted, shelved greens
    stadium: { contours: { tiered: 2, spine: 2, falseFront: 1.6, backstop: 1.2, shelf3: 1.5 }, complex: { plinth: 2, runoff: 2, bowl: 1.5 } },
    cliffs: { complex: { plinth: 1, runoff: 2.5, flush: 1.5 } },
    harbour: { shapes: { pear: 2, kidney: 2, clover: 1.5, angled: 1 }, contourAmp: 0.85 },
  };
  function merge(base, over) {
    const out = { ...base };
    for (const k in over) out[k] = over[k] && typeof over[k] === "object" && !Array.isArray(over[k]) ? { ...over[k] } : over[k];
    return out;
  }
  function styleFor(course) {
    const theme = (course.theme && course.theme.key) || themeGuess(course);
    let st = merge(BASE, THEME_STYLE[theme] || {});
    if (COURSE_STYLE[course.id]) st = merge(st, COURSE_STYLE[course.id]);
    if (course.archStyle) st = merge(st, course.archStyle);       // a course can carry its own style block
    st.theme = theme;
    return st;
  }
  function themeGuess(course) {
    const t = course.theme || {};
    if (t.trees === "none") return "links";
    if (Array.isArray(t.trees) && t.trees.includes("cactus")) return "desert";
    if (Array.isArray(t.trees) && t.trees[0] === "palm") return "tropical";
    if (t.fescue) return "coastal";
    return "parkland";
  }

  function pick(rng, weights, avoid = [], cap = null, counts = null) {
    const ent = Object.entries(weights).filter(([k, w]) => w > 0 && !avoid.includes(k) && !(cap && counts && (counts[k] || 0) >= cap));
    const list = ent.length ? ent : Object.entries(weights).filter(([, w]) => w > 0);
    let tot = 0; for (const [, w] of list) tot += w;
    let r = rng() * tot;
    for (const [k, w] of list) { r -= w; if (r <= 0) return k; }
    return list[list.length - 1][0];
  }

  // ---------------------------------------------------------------------------
  // Course plan: archetypes per hole with variety rules
  // ---------------------------------------------------------------------------
  const _plans = new WeakMap();
  function planCourse(course) {
    if (_plans.has(course)) return _plans.get(course);
    const st = styleFor(course), rng = U.mulberry32((course.seed || 1) * 7919 + 13);
    const n = course.holes.length, cap = Math.ceil(n / 5) + 1;
    const used = { arch: {}, shape: {}, contour: {}, complex: {} }, recent = { arch: [], shape: [], contour: [], complex: [] };
    const plans = [];
    for (let i = 0; i < n; i++) {
      const def = course.holes[i], par = def.par;
      const archW = par === 3 ? st.p3 : par >= 5 ? st.p5 : st.p4;
      const take = (key, weights, k = 2) => {
        const v = pick(rng, weights, recent[key].slice(-k), cap, used[key]);
        used[key][v] = (used[key][v] || 0) + 1; recent[key].push(v); return v;
      };
      const arch = take("arch", archW, 2);
      let shapeW = st.shapes;
      if (arch === "redan") shapeW = { redanShape: 1 };
      else if (arch === "punchbowl") shapeW = { kidney: 1, pear: 1, wide: 1, clover: 1 };
      const shape = take("shape", shapeW, 3);
      let contourW = st.contours;
      if (arch === "punchbowl") contourW = { bowl: 1 };
      else if (arch === "biarritz") contourW = { biarritz: 1 };
      else if (arch === "redan") contourW = { redan: 1 };
      const contour = take("contour", contourW, 2);
      let complexW = st.complex;
      if (arch === "plateau") complexW = { plinth: 2, runoff: 1 };
      else if (arch === "punchbowl") complexW = { bowl: 1 };
      const complex = take("complex", complexW, 1);
      plans.push({ arch, shape, contour, complex, mirror: rng() < 0.5 ? -1 : 1, rot: (rng() - 0.5) * 0.7, land: pick(rng, st.land), seed: Math.floor(rng() * 1e9) });
    }
    const out = { style: st, holes: plans };
    _plans.set(course, out);
    return out;
  }

  /** Full design for one hole: the course plan merged with any hand-made overrides. */
  function design(course, def, index) {
    const plan = planCourse(course);
    const base = { ...plan.holes[index] };
    const ext = (typeof COURSE_DESIGNS !== "undefined" && COURSE_DESIGNS[course.id] && COURSE_DESIGNS[course.id][index]) || null;
    const d = { ...base, ...(ext || {}), ...(def.design || {}) };
    d.style = plan.style;
    return d;
  }

  /** Route tweaks that must happen before the centreline is laid out (double doglegs). */
  function route(course, def, index) {
    const d = design(course, def, index);
    // editor / data overrides that live on the hole itself
    if (d.haz) def = { ...def, haz: d.haz };
    if (d.marks) def = { ...def, marks: (def.marks || []).concat(d.marks) };
    if (d.elev) def = { ...def, elev: { ...(def.elev || {}), ...d.elev } };
    if (d.routeDog != null) def = { ...def, dog: d.routeDog, end: d.routeEnd ?? def.end, straight: true };
    if (def.trace || def.dog2 != null) return def;
    // no default straight lines: near-straight par 4/5s get a gentle designed bend (and the green set
    // off the line), unless the hole is marked straight. Yardage is re-fitted afterwards.
    if (def.par >= 4 && !def.straight && Math.abs(def.dog || 0) < 14 && d.arch !== "doubleDogleg") {
      const r = U.mulberry32(d.seed + 9), sg = def.dog ? Math.sign(def.dog) : r() < 0.5 ? -1 : 1;
      const bend = sg * (22 + r() * 18);
      def = { ...def, dog: (def.dog || 0) + bend, end: (def.end || 0) + bend * (0.4 + r() * 0.35) };
    }
    if (d.arch === "doubleDogleg" && def.par >= 5) {
      const dog = def.dog || 0, r = U.mulberry32(d.seed + 5);
      const sg = dog ? -Math.sign(dog) : r() < 0.5 ? -1 : 1;
      return { ...def, dog2: sg * (34 + r() * 24) + dog * 0.3, end: (def.end || 0) + sg * 10 };
    }
    return def;
  }

  // ---------------------------------------------------------------------------
  // Shapes from lobes: signed distance of overlapping ellipses, sampled radially
  // round the deepest interior point (so the outline is star-shaped and can be
  // used for fast "radius in direction" lookups).
  // ---------------------------------------------------------------------------
  // v31: each lobe's rotation (cos/sin) and min axis are computed once and cached on the lobe, instead of on every
  // call (this function runs millions of times while greens and bunkers are built). Same numbers as before.
  function prepLobe(L) {
    if (L._c === undefined || L._rot !== L.rot) { L._rot = L.rot; L._c = Math.cos(L.rot || 0); L._s = Math.sin(L.rot || 0); L._m = Math.min(L.a, L.b); }
    return L;
  }
  function lobeSD(lobes, x, y, k) {
    let d = Infinity;
    for (let i = 0; i < lobes.length; i++) {
      const L = lobes[i]; if (L._c === undefined || L._rot !== L.rot) prepLobe(L);
      const c = L._c, s = L._s, dx = x - L.x, dy = y - L.y;
      const u = (dx * c + dy * s) / L.a, v = (-dx * s + dy * c) / L.b;
      const di = (Math.sqrt(u * u + v * v) - 1) * L._m;
      d = d === Infinity ? di : smin(d, di, k);
    }
    return d;
  }
  function radialShape(lobes, opts = {}) {
    const N = opts.N || 120, k = opts.k ?? 0.25, rng = opts.rng || Math.random;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const L of lobes) { const R = Math.max(L.a, L.b); x0 = Math.min(x0, L.x - R); x1 = Math.max(x1, L.x + R); y0 = Math.min(y0, L.y - R); y1 = Math.max(y1, L.y + R); }
    // deepest interior point (the star centre)
    let best = { d: Infinity, x: 0, y: 0 };
    const st = Math.max(x1 - x0, y1 - y0) / 40;
    for (let y = y0; y <= y1; y += st) for (let x = x0; x <= x1; x += st) {
      const d = lobeSD(lobes, x, y, k);
      // prefer points near the centroid among the deep ones, so lobes are seen "head on"
      const score = d + 0.08 * Math.hypot(x - (x0 + x1) / 2, y - (y0 + y1) / 2);
      if (score < best.d) best = { d: score, x, y };
    }
    const cx = opts.center ? opts.center.x : best.x, cy = opts.center ? opts.center.y : best.y;
    const maxR = Math.hypot(x1 - x0, y1 - y0);
    const r = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, ux = Math.cos(a), uy = Math.sin(a);
      let last = 0;
      const step = maxR / 260;
      // the outermost inside sample wins; scanning from the outside in finds it first (identical to scanning out)
      const nS = Math.ceil(maxR / step - 1e-9) - 1;
      let tS = step; const ts = []; for (let q = 0; q < 300 && tS < maxR; q++, tS += step) ts.push(tS);
      for (let q = ts.length - 1; q >= 0; q--) { const t = ts[q]; if (lobeSD(lobes, cx + ux * t, cy + uy * t, k) < 0) { last = t; break; } }
      void nS;
      r[i] = Math.max(last, step);
    }
    // perimeter irregularity: a few high harmonics (mowing lines / sand edges are never perfect curves)
    const jag = opts.jag || 0;
    if (jag) {
      const H = []; for (let h = 0; h < 4; h++) H.push({ f: 4 + Math.floor(rng() * 7) + h * 2, a: jag * (0.4 + rng() * 0.6) / (1 + h * 0.5), p: rng() * TAU });
      for (let i = 0; i < N; i++) { const a = (i / N) * TAU; let f = 1; for (const h of H) f += h.a * Math.sin(h.f * a + h.p); r[i] *= f; }
    }
    // soften spikes (3-tap)
    const r2 = new Float32Array(N);
    for (let i = 0; i < N; i++) r2[i] = (r[(i - 1 + N) % N] + 2 * r[i] + r[(i + 1) % N]) / 4;
    return { cx, cy, r: r2, N };
  }
  function radialArea(sh) { let A = 0; const da = TAU / sh.N; for (let i = 0; i < sh.N; i++) A += 0.5 * sh.r[i] * sh.r[i] * da; return A; }

  // ---------------------------------------------------------------------------
  // GREENS
  // ---------------------------------------------------------------------------
  // lobes in a unit frame: x = across (right +), y = along the line of play (away from the tee +)
  const GREEN_SHAPES = {
    kidney: (r) => [{ x: -0.55, y: 0.02, a: 0.62, b: 0.58, rot: 0.35 }, { x: 0.55, y: 0.02, a: 0.62, b: 0.58, rot: -0.35 }, { x: 0, y: 0.38, a: 0.5, b: 0.34 }],
    pear: (r) => [{ x: 0, y: -0.5, a: 0.42, b: 0.4 }, { x: 0.05, y: 0.22, a: 0.82, b: 0.68 }],
    peanut: (r) => [{ x: -0.5, y: -0.38, a: 0.6, b: 0.55, rot: 0.3 }, { x: 0.45, y: 0.45, a: 0.66, b: 0.6, rot: 0.2 }],
    boomerang: (r) => [{ x: 0, y: 0.55, a: 1.02, b: 0.4 }, { x: 0.68, y: -0.12, a: 0.4, b: 0.86 }],
    angled: (r) => [{ x: 0, y: 0, a: 0.55, b: 1.18, rot: 0.55 }, { x: -0.25, y: 0.35, a: 0.4, b: 0.45 }],
    redanShape: (r) => [{ x: 0, y: 0.05, a: 0.48, b: 1.35, rot: -0.75 }, { x: 0.3, y: -0.35, a: 0.38, b: 0.4 }],
    clover: (r) => {
      const L = [{ x: 0, y: 0, a: 0.78, b: 0.72 }], n = 2 + Math.floor(r() * 2);
      for (let k = 0; k < n; k++) { const a = (k / n) * TAU + r() * 1.2, d = 0.72; L.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, a: 0.24 + r() * 0.08, b: 0.42, rot: a + Math.PI / 2 }); }
      return L;
    },
    wide: (r) => [{ x: 0, y: 0, a: 1.25, b: 0.55 }, { x: 0.45, y: 0.3, a: 0.5, b: 0.4 }],
    shelf: (r) => [{ x: -0.5, y: -0.38, a: 0.56, b: 0.5 }, { x: 0.42, y: -0.18, a: 0.56, b: 0.54 }, { x: 0, y: 0.55, a: 0.72, b: 0.45 }],
    double: (r) => [{ x: -0.95, y: 0, a: 0.75, b: 0.62 }, { x: 0.95, y: 0.12, a: 0.8, b: 0.6 }, { x: 0, y: 0.05, a: 0.6, b: 0.45 }],
  };

  /**
   * Green outline in world coordinates. g = { x, y } is where the centreline ends (kept as the
   * green's reference point); dir = unit vector of the line of play into the green.
   */
  function greenShape(d, g, dir, rTarget) {
    const rng = U.mulberry32(d.seed + 101);
    const make = GREEN_SHAPES[d.shape] || GREEN_SHAPES.kidney;
    const base = d.greenLobes ? d.greenLobes : make(rng);
    if (!d.greenLobes && rng() < 0.65) {   // every green gets its own quirk: a finger, a shoulder or a bite-sized bulge
      const a = rng() * TAU, r0 = 0.55 + rng() * 0.3;
      base.push({ x: Math.cos(a) * r0, y: Math.sin(a) * r0, a: 0.22 + rng() * 0.18, b: 0.32 + rng() * 0.2, rot: a + Math.PI / 2 });
    }
    const lobes = base.map((L) => ({
      x: L.x * d.mirror + (d.greenLobes ? 0 : (rng() - 0.5) * 0.3), y: L.y + (d.greenLobes ? 0 : (rng() - 0.5) * 0.3),
      a: L.a * (d.greenLobes ? 1 : 0.8 + rng() * 0.4), b: L.b * (d.greenLobes ? 1 : 0.8 + rng() * 0.4), rot: (L.rot || 0) * d.mirror + (d.greenLobes ? 0 : (rng() - 0.5) * 0.5),
    }));
    const sh = radialShape(lobes, { N: 180, k: 0.22, jag: 0.018, rng, center: d.greenLobes ? { x: 0, y: 0 } : null });
    // area-match to the authored green size
    const s = Math.sqrt((Math.PI * rTarget * rTarget) / radialArea(sh));
    const rot = (d.rot || 0) * 0.6;   // whole green angled a little off the line of play
    const fx = { x: -dir.y, y: dir.x }, fy = { x: dir.x, y: dir.y };      // local x (right) and y (forward) in world
    const c = Math.cos(rot), sn = Math.sin(rot);
    const ax = { x: fx.x * c + fy.x * sn, y: fx.y * c + fy.y * sn }, ay = { x: -fx.x * sn + fy.x * c, y: -fx.y * sn + fy.y * c };
    const poly = [];
    for (let i = 0; i < sh.N; i++) {
      const a = (i / sh.N) * TAU, rr = sh.r[i] * s;
      const lx = (Math.cos(a) * rr), ly = (Math.sin(a) * rr);
      poly.push({ x: g.x + ax.x * lx + ay.x * ly, y: g.y + ax.y * lx + ay.y * ly });
    }
    // the star centre sits on the centreline end: shift so (cx,cy) maps to g
    const ox = -(ax.x * sh.cx + ay.x * sh.cy) * s, oy = -(ax.y * sh.cx + ay.y * sh.cy) * s;
    void ox; void oy;
    return { poly, ax, ay, lobes, scale: s, rTarget };
  }

  /** Contour features for a green, in its local frame (yards). */
  function greenContours(d, R, slope) {
    const rng = U.mulberry32(d.seed + 202), A = (d.style.contourAmp || 1) * (d.contourAmp || 1);
    const F = [];
    const tilt = (gv, gu) => F.push({ k: "tilt", gu, gv });
    const sg = () => (rng() < 0.5 ? -1 : 1);
    const micro = (n, amp) => { for (let i = 0; i < n; i++) { const a = rng() * TAU, r = Math.sqrt(rng()) * R * 0.8; F.push({ k: "blob", cu: Math.cos(a) * r, cv: Math.sin(a) * r, r: 3.8 + rng() * 2.6, h: amp * 0.6 * (0.5 + rng()) * sg() }); } };
    const c = d.contour;
    // base tilt: most greens fall back-to-front so approaches are held (percent grade -> yd/yd)
    const b2f = (0.011 + rng() * 0.008) * A, side = (rng() - 0.5) * 0.012 * A;
    if (c === "tiered") {
      tilt(b2f * 0.9, side);
      const tw = (rng() - 0.5) * 0.7, up = rng() < 0.75 ? 1 : -1;
      F.push({ k: "tier", au: Math.sin(tw), av: Math.cos(tw), off: (rng() - 0.45) * R * 0.45, curve: (rng() - 0.5) * 0.5, h: up * Math.min(0.8, (0.55 + rng() * 0.25) * A), w: 3.4 + rng() * 0.9 });
      micro(2, 0.05 * A);
    } else if (c === "falseFront") {
      tilt(b2f * 1.1, side);
      F.push({ k: "edge", du: 0, dv: -1, spread: 0.35, h: -Math.min(0.6, (0.38 + rng() * 0.15) * A), w: 4.8 + rng() * 1.4 });
      F.push({ k: "blob", cu: sg() * R * 0.35, cv: R * 0.35, r: R * 0.32, h: -0.12 * A });
      micro(2, 0.05 * A);
    } else if (c === "spine") {
      tilt(b2f * 0.7, side * 1.5);
      const a = (rng() - 0.5) * 1.6 + (rng() < 0.5 ? 0 : Math.PI / 2);
      F.push({ k: "ridge", cu: (rng() - 0.5) * R * 0.3, cv: (rng() - 0.5) * R * 0.3, au: Math.cos(a), av: Math.sin(a), len: R * 1.1, w: 3.6 + rng() * 1.4, h: (0.24 + rng() * 0.12) * A });
      micro(2, 0.05 * A);
    } else if (c === "saddle") {
      tilt(b2f * 0.6, side);
      F.push({ k: "saddle", rot: rng() * Math.PI, h: (0.22 + rng() * 0.12) * A });
      micro(2, 0.05 * A);
    } else if (c === "backstop") {
      tilt(b2f * 1.2, side);
      F.push({ k: "edge", du: 0, dv: 1, spread: 0.2, h: (0.45 + rng() * 0.2) * A, w: 4.5 });
      F.push({ k: "blob", cu: (rng() - 0.5) * R * 0.5, cv: -R * 0.2, r: R * 0.35, h: -0.12 * A });
      micro(2, 0.04 * A);
    } else if (c === "bowl") {
      tilt(b2f * 0.4, side * 0.5);
      F.push({ k: "edge", du: 0, dv: 0, spread: -1.01, h: (0.32 + rng() * 0.15) * A, w: 5 });
      F.push({ k: "blob", cu: 0, cv: 0, r: R * 0.5, h: -0.1 * A });
      micro(1, 0.04 * A);
    } else if (c === "shelf3") {
      tilt(b2f * 0.8, side);
      F.push({ k: "tier", au: 0.15, av: 1, off: R * 0.15, curve: 0.3, h: Math.min(0.75, (0.5 + rng() * 0.2) * A), w: 3.4 });
      F.push({ k: "ridge", cu: 0, cv: -R * 0.35, au: 0.1, av: 1, len: R * 0.55, w: 3.4, h: 0.2 * A });
      micro(2, 0.04 * A);
    } else if (c === "crowned") {
      tilt(b2f * 0.35, side * 0.5);
      F.push({ k: "crown", h: (0.3 + rng() * 0.12) * A });
      F.push({ k: "edge", du: 0, dv: 0, spread: -1.01, h: -(0.35 + rng() * 0.15) * A, w: 3.8 });
      micro(2, 0.04 * A);
    } else if (c === "redan") {   // falls hard from front-right to back-left (mirrored per hole)
      const m = d.mirror;
      tilt(-0.008 * A, -m * 0.02 * A);
      F.push({ k: "edge", du: m * 0.7, dv: -0.7, spread: 0.35, h: 0.32 * A, w: 4 });
      micro(1, 0.04 * A);
    } else if (c === "biarritz") {   // a deep swale across the middle
      tilt(b2f * 0.5, side);
      F.push({ k: "ridge", cu: 0, cv: 0, au: 1, av: 0.05, len: R * 1.3, w: 3.2, h: -(0.55 + rng() * 0.15) * A });
    } else {   // subtle: gentle, but never a tilted table — a broad swell and a soft swale
      tilt(b2f, side);
      F.push({ k: "blob", cu: (rng() - 0.5) * R * 0.6, cv: (rng() - 0.5) * R * 0.6, r: R * 0.55, h: 0.16 * A * sg() });
      F.push({ k: "saddle", rot: rng() * Math.PI, h: 0.1 * A });
      micro(3, 0.05 * A);
    }
    // authored slope data (old format, break accel) adds a little extra tilt in world space
    if (d.greenFeatures) return d.greenFeatures.map((f) => ({ ...f }));
    if (slope && (slope[0] || slope[1])) F.push({ k: "wtilt", gx: -slope[0] * 0.03, gy: -slope[1] * 0.03 });
    // keep the plane of the green under ~1.7% so there are always hole locations (features add local slope)
    let tu = 0, tv = 0, tw = 0;
    for (const f of F) { if (f.k === "tilt") { tu += f.gu; tv += f.gv; } if (f.k === "wtilt") tw += Math.hypot(f.gx, f.gy); }
    const mag = Math.hypot(tu, tv) + tw, cap = c === "redan" ? 0.019 : 0.015;
    if (mag > cap) for (const f of F) { if (f.k === "tilt") { f.gu *= cap / mag; f.gv *= cap / mag; } if (f.k === "wtilt") { f.gx *= cap / mag; f.gy *= cap / mag; } }
    return F;
  }

  /**
   * Height of the green surface (relative), local coords (u right, v forward), eIn = distance
   * inside the edge (negative outside), Rdir = edge radius in this direction.
   */
  function greenHeight(F, u, v, eIn, R, wx, wy) {
    let h = 0;
    const pr = Math.hypot(u, v);
    for (const f of F) {
      switch (f.k) {
        case "tilt": h += f.gu * u + f.gv * v; break;
        case "wtilt": h += f.gx * wx + f.gy * wy; break;
        case "tier": { const d = u * f.au + v * f.av - f.off - f.curve * ((u * f.av - v * f.au) ** 2) / R; h += f.h * sm(-f.w, f.w, d); break; }
        case "ridge": { const du = u - f.cu, dv = v - f.cv, a = du * f.au + dv * f.av, b = du * f.av - dv * f.au; h += f.h * Math.exp(-(b * b) / (f.w * f.w)) * (1 - sm(f.len * 0.6, f.len, Math.abs(a))); break; }
        case "blob": { const d2 = (u - f.cu) ** 2 + (v - f.cv) ** 2; h += f.h * Math.exp(-d2 / (f.r * f.r)); break; }
        case "edge": {
          const al = f.spread < -1 ? 1 : sm(f.spread, 1, (u * f.du + v * f.dv) / (pr + 0.5));
          h += f.h * al * (1 - sm(0, f.w, eIn)); break;
        }
        case "crown": { const q = Math.min(1, pr / R); h += f.h * (1 - q * q * q * q); break; }
        case "saddle": { const c = Math.cos(f.rot), s = Math.sin(f.rot), a = u * c + v * s, b = -u * s + v * c; h += f.h * (a * a - b * b) / (R * R); break; }
        case "sculpt": { const d2 = (u - f.cu) ** 2 + (v - f.cv) ** 2; h += f.h * Math.exp(-d2 / (f.r * f.r)); break; }
      }
    }
    return h;
  }

  /** Surround of a green complex, as a height offset by distance outside the green edge (dOut >= 0). */
  function complexParams(d) {
    const rng = U.mulberry32(d.seed + 303), k = d.complex;
    if (k === "plinth") return { k, drop: 0.85 + rng() * 0.7, bank: 5 + rng() * 3, front: 0.35 + rng() * 0.3, lift: 0.5 + rng() * 0.5 };
    if (k === "runoff") { const dirs = []; const n = 2 + Math.floor(rng() * 2); for (let i = 0; i < n; i++) dirs.push(rng() * TAU); return { k, drop: 0.9 + rng() * 0.6, bank: 4 + rng() * 2.5, dirs, all: rng() < 0.4, front: 0.5, lift: 0.4 }; }
    if (k === "bowl") return { k, rise: 0.9 + rng() * 0.6, bank: 6 + rng() * 3, front: 0.15, lift: -0.2 };
    return { k: "flush", drop: 0.15, bank: 4, front: 1, lift: 0 };
  }
  function surroundHeight(P, dOut, ux, uy, fwdX, fwdY) {
    // frontness: +1 when this point is between the green and the tee
    const front = -(ux * fwdX + uy * fwdY);
    const fr = sm(0.2, 0.85, front);
    if (P.k === "plinth") return -P.drop * (1 - fr * (1 - P.front)) * sm(1.8, 1.8 + P.bank, dOut);
    if (P.k === "runoff") {
      let w = P.all ? 1 : 0;
      if (!P.all) for (const a of P.dirs) w = Math.max(w, sm(0.35, 0.95, ux * Math.cos(a) + uy * Math.sin(a)));
      w = Math.max(w * (1 - fr * 0.5), 0.25);
      return -P.drop * w * sm(1.2, 1.2 + P.bank, dOut);
    }
    if (P.k === "bowl") return P.rise * (1 - fr * 0.85) * sm(2.5, 2.5 + P.bank, dOut);
    return -P.drop * sm(1, 1 + P.bank, dOut);
  }

  // ---------------------------------------------------------------------------
  // BUNKERS
  // ---------------------------------------------------------------------------
  const BUNKER_PARAMS = {
    flashed: { D: [0.75, 1.15], faceW: [1.2, 1.8], lip: [0.25, 0.42], lipW: 2.2, jag: 0.05, fingers: 1 },
    rugged: { D: [0.8, 1.2], faceW: [1.0, 1.5], lip: [0.3, 0.5], lipW: 2.6, jag: 0.11, fingers: 1 },
    pot: { D: [1.3, 1.7], faceW: [0.5, 0.7], lip: [0.25, 0.35], lipW: 1.3, jag: 0.04, fingers: 0 },
    waste: { D: [0.25, 0.45], faceW: [2.2, 3.2], lip: [0.05, 0.1], lipW: 2, jag: 0.16, fingers: 0 },
    fairway: { D: [0.55, 0.85], faceW: [1.4, 2.2], lip: [0.2, 0.35], lipW: 2.4, jag: 0.05, fingers: 1 },
  };
  const rr = (rng, [a, b]) => a + rng() * (b - a);

  /**
   * Re-shape one authored bunker. e = { x, y, rx (across), ry (along), n, t } in world, kind =
   * "greenside" | "fairway" | "cross". Returns an array of { poly (world), cx, cy, carve }.
   */
  function bunkerShapes(d, e, kind, ctx, idx) {
    const st = d.style, rng = U.mulberry32(d.seed + 404 + idx * 97);
    let style = st.bunker;
    if (kind === "fairway" && style === "flashed") style = "fairway";
    if (kind === "cross" && style !== "pot") style = st.bunker === "waste" ? "waste" : "fairway";
    const P = BUNKER_PARAMS[style] || BUNKER_PARAMS.flashed;
    const out = [];
    const carve = (fx, fy) => ({ D: rr(rng, P.D), faceW: rr(rng, P.faceW), lip: rr(rng, P.lip), lipW: P.lipW, fx, fy, style });
    // frame: ax = along the long axis, ay = across
    let ax, ay, a, b;
    if (kind === "greenside") {
      // long axis wraps the green (tangent), short axis points at the green
      const gx = e.x - ctx.green.x, gy = e.y - ctx.green.y, gl = Math.hypot(gx, gy) || 1;
      ay = { x: gx / gl, y: gy / gl }; ax = { x: -ay.y, y: ay.x };
      a = Math.max(e.rx, e.ry) * 1.05; b = Math.min(e.rx, e.ry) * 0.95;
    } else if (kind === "cross") {
      ax = e.n; ay = e.t; a = e.rx; b = e.ry;
    } else {
      // fairway bunkers lie along the line, angled a little (diagonal bunkers read as "designed")
      const tw = (rng() - 0.5) * 0.7, c = Math.cos(tw), s = Math.sin(tw);
      ax = { x: e.t.x * c + e.n.x * s, y: e.t.y * c + e.n.y * s }; ay = { x: -ax.y, y: ax.x };
      a = e.ry; b = e.rx;
    }
    const toWorld = (cx0, cy0, sh, sc = 1) => {
      const poly = [];
      for (let i = 0; i < sh.N; i++) { const t = (i / sh.N) * TAU, r = sh.r[i] * sc, lx = Math.cos(t) * r + sh.cx, ly = Math.sin(t) * r + sh.cy; poly.push({ x: cx0 + ax.x * lx + ay.x * ly, y: cy0 + ax.y * lx + ay.y * ly }); }
      return { poly, cx: cx0 + ax.x * sh.cx + ay.x * sh.cy, cy: cy0 + ax.y * sh.cx + ay.y * sh.cy };
    };
    // face: the side the player looks into — away from the line of play (towards the green for greensiders)
    const fdir = kind === "greenside" ? { x: -ay.x, y: -ay.y } : (() => { const vx = e.x - ctx.from.x, vy = e.y - ctx.from.y, l = Math.hypot(vx, vy) || 1; return { x: vx / l, y: vy / l }; })();

    if (style === "pot") {
      // links: one to three small, deep, steep-faced pots instead of one large shape
      const n = kind === "cross" ? 3 : Math.min(3, Math.max(1, Math.round((a * b) / 14)));
      for (let k = 0; k < n; k++) {
        const off = n === 1 ? 0 : ((k / (n - 1)) - 0.5) * a * 1.5, r0 = 1.8 + rng() * 1.1;
        const lob = [{ x: 0, y: 0, a: r0 * (1 + rng() * 0.25), b: r0 * (0.85 + rng() * 0.2), rot: rng() * 0.8 }];
        const sh = radialShape(lob, { N: 64, k: 0.3, jag: P.jag, rng, center: { x: 0, y: 0 } });
        // flatten the revetted face side a touch
        const fa = Math.atan2(fdir.x * ay.x + fdir.y * ay.y, fdir.x * ax.x + fdir.y * ax.y);
        for (let i = 0; i < sh.N; i++) { const t = (i / sh.N) * TAU; sh.r[i] *= 1 - 0.12 * Math.max(0, Math.cos(t - fa)); }
        const w = toWorld(e.x + ax.x * off + ay.x * (rng() - 0.5) * b * 0.8, e.y + ax.y * off + ay.y * (rng() - 0.5) * b * 0.8, sh);
        out.push({ ...w, carve: carve(fdir.x, fdir.y) });
      }
      return out;
    }
    // multi-lobe "capes and bays" bunker
    const lobes = [];
    const nl = kind === "cross" ? 3 + Math.floor(rng() * 2) : a > b * 1.8 ? 3 : 2;
    for (let k = 0; k < nl; k++) {
      const f = nl === 1 ? 0 : (k / (nl - 1)) - 0.5;
      const bend = kind === "greenside" ? -0.35 * f * f * a : (rng() - 0.5) * b * 0.5;   // greensiders curve round the green
      lobes.push({ x: f * a * 1.25, y: bend + (rng() - 0.5) * b * 0.25, a: a / nl * (1.0 + rng() * 0.45), b: b * (0.75 + rng() * 0.35), rot: (rng() - 0.5) * 0.6 });
    }
    if (P.fingers && a > 3.5) {   // grass "capes" between sand "bays": a finger or two of sand reaching out
      const nf = 1 + Math.floor(rng() * 2);
      for (let k = 0; k < nf; k++) {
        const side = rng() < 0.5 ? -1 : 1, ang = side * (0.9 + rng() * 0.8) + (kind === "greenside" ? Math.PI : 0) * (rng() < 0.7 ? 0 : 1);
        const px = (rng() - 0.5) * a * 1.2, py = side * b * 0.6;
        lobes.push({ x: px, y: py, a: b * (0.35 + rng() * 0.2), b: b * (0.75 + rng() * 0.4), rot: ang });
      }
    }
    const sh = radialShape(lobes, { N: 96, k: Math.min(a, b) * 0.35, jag: P.jag, rng });
    // keep the authored footprint area
    const want = Math.PI * a * b * (kind === "cross" ? 0.85 : 0.95), sc = Math.sqrt(want / radialArea(sh));
    const w = toWorld(e.x, e.y, { ...sh, cx: sh.cx * sc, cy: sh.cy * sc, r: sh.r.map((v) => v * sc) });
    out.push({ ...w, carve: carve(fdir.x, fdir.y) });
    return out;
  }

  /**
   * Irregular pond / lake / creek outline for an authored water ellipse (rx across, ry along the hole):
   * a chain of overlapping lobes along its length with bays and points, sampled radially.
   */
  function waterShape(d, e, idx) {
    const rng = U.mulberry32(d.seed + 707 + idx * 31);
    if (e.rx > e.ry * 1.6) {   // long across the hole (a creek or burn): swap axes so the chain runs across
      const poly = waterShape(d, { ...e, rx: e.ry, ry: e.rx, n: e.t, t: { x: -e.n.x, y: -e.n.y } }, idx);
      return poly;
    }
    const long = e.ry > e.rx * 1.6, n = long ? Math.max(3, Math.min(7, Math.round(e.ry / (e.rx * 0.9)))) : 2 + Math.floor(rng() * 2);
    const lobes = [];
    for (let k = 0; k < n; k++) {
      const f = n === 1 ? 0 : k / (n - 1) - 0.5, wob = Math.sin(f * 5 + rng() * 6) * e.rx * 0.25;
      lobes.push({ x: wob + (rng() - 0.5) * e.rx * 0.3, y: f * e.ry * 1.7, a: e.rx * (0.6 + rng() * 0.5), b: (e.ry / n) * (1.1 + rng() * 0.6), rot: (rng() - 0.5) * 0.8 });
    }
    if (rng() < 0.6) { const f = rng() - 0.5; lobes.push({ x: (rng() < 0.5 ? -1 : 1) * e.rx * 0.8, y: f * e.ry, a: e.rx * 0.45, b: e.rx * 0.6, rot: rng() * 3 }); }
    const sh = radialShape(lobes, { N: 120, k: Math.min(e.rx, e.ry) * 0.4, jag: 0.035, rng });
    const sc = Math.sqrt((Math.PI * e.rx * e.ry) / radialArea(sh));
    const poly = [];
    for (let i = 0; i < sh.N; i++) { const t = (i / sh.N) * TAU, r = sh.r[i] * sc, lx = Math.cos(t) * r + sh.cx * sc, ly = Math.sin(t) * r + sh.cy * sc; poly.push({ x: e.x + e.n.x * lx + e.t.x * ly, y: e.y + e.n.y * lx + e.t.y * ly }); }
    return poly;
  }

  // ---------------------------------------------------------------------------
  // FAIRWAYS
  // ---------------------------------------------------------------------------
  /**
   * Fairway pieces for a hole. ctx: { total, s0, s1, W, land, lay, par, turn (+1 right turn), greenFront }
   * Each piece: { s0, s1, knots: [[s, halfLeft, halfRight]], capA, capB, jit: {L,R} }
   * Half widths are measured from the centreline (left half positive = extends to the left).
   */
  function fairwayPieces(d, ctx) {
    if (d.fairway) return d.fairway.map((p) => ({ ...p, jit: p.jit || jitter(U.mulberry32(d.seed + 77), d.style) }));
    const rng = U.mulberry32(d.seed + 505), st = d.style;
    const h = (ctx.W / 2) * (st.fwMul || 1), T = ctx.total, s0 = ctx.s0, s1 = ctx.s1, L = ctx.land;
    const inside = ctx.turn || (rng() < 0.5 ? -1 : 1);      // +1: inside of the bend is on the right
    const K = (s, l, r) => [s, l, r];
    const sym = (s, k) => K(s, h * k, h * k);
    const side = (s, kIn, kOut, inSide = inside) => (inSide > 0 ? K(s, h * kOut, h * kIn) : K(s, h * kIn, h * kOut));
    const apr = Math.min(h * 0.62, ctx.greenR * 0.72);
    let pieces = [];
    const one = (knots) => pieces.push({ s0, s1, knots });
    switch (d.arch) {
      case "cape": one([sym(s0, 0.85), side(L - 45, 0.95, 1.0), side(L, 0.68, 1.3), side(L + 40, 0.85, 1.1), sym(s1 - 50, 0.8), sym(s1, apr / h)]); break;
      case "narrowLanding": one([sym(s0, 0.95), sym(L - 55, 1.1), sym(L, 0.64), sym(L + 45, 1.12), sym(s1 - 40, 0.78), sym(s1, apr / h)]); break;
      case "offsetLanding": { const o = rng() < 0.5 ? -1 : 1; one([sym(s0, 0.9), side(L - 40, 0.8, 1.15, o), side(L + 10, 0.45, 1.45, o), side(L + 60, 0.75, 1.0, o), sym(s1 - 40, 0.76), sym(s1, apr / h)]); break; }
      case "hourglass": one([sym(s0, 1.05), sym(L - 30, 1.2), sym(L + 25, 0.62), sym(L + 75, 1.15), sym(s1 - 30, 0.82), sym(s1, apr / h)]); break;
      case "diagonal": { const o = rng() < 0.5 ? -1 : 1, k = 0.45; const dk = (s, f, w = 1) => K(s, h * w * (1 - o * k * f), h * w * (1 + o * k * f)); one([dk(s0, -1), dk(L - 40, -0.4, 1.05), dk(L, 0.2, 1.1), dk(L + 60, 0.8), dk(s1 - 30, 0.6, 0.85), sym(s1, apr / h)]); break; }
      case "funnel": one([sym(s0, 1.15), sym(L, 1.3), sym(L + 60, 0.95), sym(s1 - 40, 0.62), sym(s1, apr / h)]); break;
      case "broad": one([sym(s0, 1.25), side(L - 30, 1.35, 1.5), sym(L + 40, 1.3), side(s1 - 60, 1.0, 1.3, -inside), sym(s1, Math.max(apr / h, 0.9))]); break;
      case "target": {
        const a1 = Math.max(s0, L - 60), b1 = Math.min(L + 55, s1 - 60);
        pieces.push({ s0: a1, s1: b1, knots: [sym(a1, 0.95), side(L, 0.9, 1.2), sym(b1, 0.85)] });
        if (s1 - (b1 + 30) > 25) pieces.push({ s0: b1 + 30, s1, knots: [sym(b1 + 30, 0.85), sym(s1 - 30, 0.75), sym(s1, apr / h)] });
        break;
      }
      case "split": case "split5": {
        const ss = d.arch === "split5" ? Math.min(ctx.lay - 40, s1 - 80) : L - 35, se = Math.min(ss + 95, s1 - 30);
        pieces.push({ s0, s1: ss + 15, knots: [sym(s0, 0.95), sym(ss - 30, 1.15), sym(ss + 15, 1.2)] });
        const g = h * 0.38, out = h * 1.45;
        // the two routes are separated by a lens-shaped island (rough + sand), narrow at its tips
        const mid = (ss + se) / 2;
        pieces.push({ s0: ss - 10, s1: se, knots: [K(ss - 10, h * 1.2, g * 0.1), K(ss + 15, h * 1.3, -g * 0.7), K(mid, out, -g), K(se - 20, h * 1.15, -g * 0.6), K(se, h * 1.0, g * 0.1)], capA: 4 });
        pieces.push({ s0: ss - 10, s1: se, knots: [K(ss - 10, g * 0.1, h * 1.2), K(ss + 15, -g * 0.7, h * 1.25), K(mid, -g, out * 0.9), K(se - 20, -g * 0.6, h * 1.1), K(se, g * 0.1, h * 1.0)], capA: 4 });
        pieces.push({ s0: se - 15, s1, knots: [sym(se - 15, 1.0), sym(s1 - 30, 0.78), sym(s1, apr / h)] });
        ctx.splitAt = { ss, se, g };
        break;
      }
      case "threeShot": {
        const gapA = L + 55, gapB = L + 100;
        if (gapB + 60 < s1) {
          pieces.push({ s0, s1: gapA, knots: [sym(s0, 0.95), side(L, 0.9, 1.2), sym(gapA, 1.0)] });
          pieces.push({ s0: gapB, s1, knots: [sym(gapB, 0.85), sym(ctx.lay, 1.05), sym(s1 - 40, 0.68), sym(s1, apr / h)] });
          ctx.crossGap = { s: (gapA + gapB) / 2, len: gapB - gapA };
        } else one([sym(s0, 0.95), sym(L, 1.15), sym(ctx.lay, 0.9), sym(s1, apr / h)]);
        break;
      }
      case "reachable": one([sym(s0, 1.0), side(L, 0.95, 1.3), sym(L + 70, 1.05), sym(s1 - 90, 0.8), sym(s1 - 35, 0.52), sym(s1, apr / h)]); break;
      case "doubleDogleg": one([sym(s0, 0.9), side(L, 0.75, 1.25), sym(L + 70, 0.95), side(ctx.lay, 1.2, 0.8), sym(s1 - 40, 0.75), sym(s1, apr / h)]); break;
      default: one([sym(s0, 0.95), sym(L, 1.15), sym(s1 - 40, 0.8), sym(s1, apr / h)]);
    }
    // knots must be in order and inside the piece
    for (const p of pieces) { p.knots = p.knots.filter((k) => k[0] >= p.s0 - 1 && k[0] <= p.s1 + 1).sort((a, b) => a[0] - b[0]); if (!p.knots.length || p.knots[0][0] > p.s0) p.knots.unshift([p.s0, h, h]); if (p.knots[p.knots.length - 1][0] < p.s1) p.knots.push([p.s1, ...p.knots[p.knots.length - 1].slice(1)]); }
    pieces = pieces.filter((p) => p.s1 - p.s0 > 12);
    for (const p of pieces) p.jit = jitter(rng, st);
    return pieces;
  }
  function jitter(rng, st) {
    const amp = st.edgeAmp || 1, side = () => [
      { l: 45 + rng() * 50, a: (1.8 + rng() * 1.6) * amp, p: rng() * TAU },
      { l: 16 + rng() * 12, a: (0.6 + rng() * 0.7) * amp, p: rng() * TAU },
      { l: 7 + rng() * 5, a: 0.18 * amp, p: rng() * TAU },
    ];
    return { L: side(), R: side() };
  }
  const jit = (J, s) => { let v = 0; for (const w of J) v += w.a * Math.sin((TAU * s) / w.l + w.p); return v; };
  /** Left/right edge offsets of a piece at s (left negative). Returns null outside the piece. */
  function pieceEdges(p, s) {
    if (s < p.s0 || s > p.s1) return null;
    const K = p.knots;
    let i = 0; while (i < K.length - 2 && K[i + 1][0] < s) i++;
    const a = K[i], b = K[Math.min(i + 1, K.length - 1)], f = b[0] > a[0] ? sm(a[0], b[0], s) : 0;
    let hl = U.lerp(a[1], b[1], f), hr = U.lerp(a[2], b[2], f);
    // rounded noses (an ellipse cap) at each end of the piece
    const capA = p.capA ?? 16, capB = p.capB ?? 10;
    const ca = s - p.s0 < capA ? Math.sqrt(Math.max(0, 1 - (1 - (s - p.s0) / capA) ** 2)) : 1;
    const cb = p.s1 - s < capB && !p.openEnd ? Math.sqrt(Math.max(0, 1 - (1 - (p.s1 - s) / capB) ** 2)) : 1;
    const c = Math.min(ca, cb);
    // a piece whose inner edge is negative (split routes) shrinks towards its outer edge
    const l = -hl + jit(p.jit.L, s) * (hl > 0 ? 1 : 0.4), r = hr + jit(p.jit.R, s) * (hr > 0 ? 1 : 0.4);
    const mid = (l + r) / 2;
    return { l: mid + (l - mid) * c, r: mid + (r - mid) * c };
  }
  /** Signed distance (yards, negative inside) to the union of fairway pieces at centreline coords (s, lat). */
  function fairwaySD(pieces, s, lat) {
    let best = Infinity;
    for (const p of pieces) {
      let sd;
      if (s < p.s0) sd = p.s0 - s + Math.max(0, Math.abs(lat) - 4);
      else if (s > p.s1) sd = s - p.s1 + Math.max(0, Math.abs(lat) - 4);
      else { const e = pieceEdges(p, s); sd = e.r - e.l < 0.5 ? 5 : Math.max(e.l - lat, lat - e.r); }
      if (sd < best) best = sd;
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // LANDFORMS (world space). ctx gives at/tan/nrm, total, landing, widths.
  // ---------------------------------------------------------------------------
  function landforms(d, ctx) {
    if (d.landforms) return d.landforms.map((f) => placeForm(f, ctx));
    const rng = U.mulberry32(d.seed + 606), st = d.style, out = []; let A = st.landAmp || 1;
    const T = ctx.total, L = ctx.land, W = ctx.W;
    const sg = () => (rng() < 0.5 ? -1 : 1);
    if (ctx.par >= 4) {
      const lf = d.land; A *= 1.25;
      if (lf === "ridge") out.push({ type: "ridge", s: L - 22 - rng() * 15, off: (rng() - 0.5) * 6, ang: (rng() - 0.5) * 0.7, len: W * 1.4, w: 8 + rng() * 4, h: (0.7 + rng() * 0.6) * A });
      else if (lf === "plateau") out.push({ type: "blob", s: L + 5, off: (rng() - 0.5) * 8, rx: W * 0.75, ry: 34 + rng() * 14, h: (0.7 + rng() * 0.5) * A, p: 3 });
      else if (lf === "sidehill") out.push({ type: "tilt", s0: L - 70, s1: L + 70, pct: sg() * (2.8 + rng() * 2) * A });
      else if (lf === "bowl") out.push({ type: "blob", s: L + 5, off: (rng() - 0.5) * 8, rx: W * 0.65, ry: 30, h: -(0.6 + rng() * 0.4) * A, p: 2 });
      else if (lf === "upslope") out.push({ type: "ramp", s0: L - 35, s1: L + 30, dh: (1.0 + rng() * 0.8) * A });
      else if (lf === "downslope") out.push({ type: "ramp", s0: L - 20, s1: L + 45, dh: -(1.2 + rng() * 0.9) * A });
      // a drainage swale angled across the fairway past the landing area
      if (L + 110 < T - 40) out.push({ type: "ridge", s: L + 70 + rng() * 40, off: (rng() - 0.5) * 6, ang: (rng() - 0.5) * 1.1, len: W * 1.6, w: 6 + rng() * 3, h: -(0.45 + rng() * 0.35) * A });
      // par-5 layup feature
      if (ctx.par >= 5 && ctx.lay) out.push({ type: rng() < 0.5 ? "tilt" : "blob", s0: ctx.lay - 40, s1: ctx.lay + 40, pct: sg() * 2.5 * A, s: ctx.lay, off: 0, rx: W * 0.6, ry: 26, h: sg() * 0.6 * A, p: 2 });
      // framing mounds on the outside of the bend and along the corridor
      const nm = Math.round((2 + rng() * 3) * (st.frameMounds ?? 1));
      for (let k = 0; k < nm; k++) {
        const s = 40 + rng() * (T - 90), sd = k === 0 && ctx.turn ? -ctx.turn : sg();
        out.push({ type: "blob", s, off: sd * (W / 2 + 9 + rng() * 9), rx: 5 + rng() * 5, ry: 10 + rng() * 14, h: (0.6 + rng() * 0.8) * A, p: 2, keepFw: true });
      }
    }
    // approach: dips, false-front aprons and swales in front of the green
    const ga = rng();
    if (ga < 0.3) out.push({ type: "blob", s: T - ctx.greenR - 9, off: (rng() - 0.5) * 6, rx: ctx.greenR * 0.85, ry: 6, h: -(0.4 + rng() * 0.3) * A, p: 2 });
    else if (ga < 0.5 && ctx.par >= 4) out.push({ type: "ridge", s: T - ctx.greenR - 22, off: 0, ang: (rng() - 0.5) * 0.6, len: W, w: 5, h: (0.35 + rng() * 0.25) * A });
    // links: humps and hollows everywhere in play
    if (st.humps) {
      const n = Math.round((T / 9) * st.humps);
      for (let k = 0; k < n; k++) {
        const s = 20 + rng() * (T - 20), off = (rng() - 0.5) * (W + 30);
        out.push({ type: "blob", s, off, rx: 3 + rng() * 5, ry: 3 + rng() * 6, h: (0.18 + rng() * 0.32) * sg() * A, p: 2, rot: rng() * 3 });
      }
    }
    return out.map((f) => placeForm(f, ctx));
  }
  function placeForm(f, ctx) {
    if (f.type === "tilt" || f.type === "ramp") return { ...f };
    const s = U.clamp(f.s, 0, ctx.total), c = ctx.at(s), n = ctx.nrm(s), t = ctx.tan(s);
    const x = c.x + n.x * (f.off || 0), y = c.y + n.y * (f.off || 0);
    if (f.type === "ridge") {
      const ca = Math.cos(f.ang || 0), sa = Math.sin(f.ang || 0);
      const dx = n.x * ca + t.x * sa, dy = n.y * ca + t.y * sa;     // runs across the hole, angled
      return { ...f, x, y, dx, dy, R: f.len / 2 + f.w * 2 };
    }
    const r = f.rot || 0, cr = Math.cos(r), sr = Math.sin(r);
    const nx = n.x * cr + t.x * sr, ny = n.y * cr + t.y * sr;
    return { ...f, x, y, nx, ny, tx: -ny, ty: nx, R: Math.max(f.rx, f.ry) * 2.2 };
  }
  /** Height contribution of the landforms at (x, y) with centreline coords (s, lat). */
  function landHeight(forms, x, y, s, lat) {
    let h = 0;
    for (const f of forms) {
      if (f.type === "tilt") { h -= (f.pct / 100) * U.clamp(lat, -45, 45) * sm(f.s0 - 30, f.s0 + 10, s) * (1 - sm(f.s1 - 10, f.s1 + 30, s)); continue; }
      if (f.type === "ramp") { h += f.dh * sm(f.s0, f.s1, s); continue; }
      const dx = x - f.x, dy = y - f.y;
      if (dx * dx + dy * dy > f.R * f.R) continue;
      if (f.type === "ridge") {
        const a = dx * f.dx + dy * f.dy, b = -dx * f.dy + dy * f.dx;
        h += f.h * Math.exp(-(b * b) / (f.w * f.w)) * (1 - sm(f.len * 0.35, f.len * 0.6, Math.abs(a)));
      } else {
        const u = (dx * f.nx + dy * f.ny) / f.rx, v = (dx * f.tx + dy * f.ty) / f.ry, q2 = u * u + v * v;
        h += f.h * Math.exp(-Math.pow(q2, (f.p || 2) / 2));
      }
    }
    return h;
  }

  Golf.Architect = {
    styleFor, planCourse, design, route, greenShape, greenContours, greenHeight, complexParams, surroundHeight,
    bunkerShapes, waterShape, fairwayPieces, pieceEdges, fairwaySD, landforms, landHeight, radialShape, radialArea, lobeSD,
    GREEN_SHAPES, BUNKER_PARAMS,
  };
})();
