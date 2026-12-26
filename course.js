/* ============================================================================
 * CourseSystem — turns compact hole definitions (courses.js) into playable
 * geometry: centerline, fairway, hazards, trees, a terrain heightfield, and a
 * surface classifier. Everything the physics needs (heightAt, normalAt,
 * surfaceAt, waterAt, trees, pin) is exposed on the hole object.
 *
 * Terrain = elevation profile along the hole (tee → mid → green, in feet in the
 * data) + framing mounds at the edges + smooth noise undulation + flattened,
 * raised tee boxes + green plateaus with a planar slope + bunker bowls + water
 * carved below its surface level. Distance-to-centerline and heights are
 * cached on a grid so lookups during simulation are fast.
 * ==========================================================================*/
(function () {
  const U = Golf.util;
  const FT = 1 / 3; // yards per foot
  const FX_TYPES = { plateau: 1, chasm: 1, span: 1, pad: 1, spire: 1, arch: 1, falls: 1 };
  const GRID = 1.5; // yards per terrain/distance cell

  // ---- smooth value noise ---------------------------------------------------
  function makeNoise(seed) {
    const rng = U.mulberry32(seed);
    const perm = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) perm[i] = rng() * 2 - 1;
    const h = (ix, iy) => perm[((ix * 73856093) ^ (iy * 19349663)) & 1023];
    const n2 = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
      return U.lerp(U.lerp(a, b, sx), U.lerp(c, d, sx), sy);
    };
    return (x, y) => n2(x / 70, y / 70) * 0.6 + n2(x / 31 + 17, y / 31 - 9) * 0.3 + n2(x / 13 - 5, y / 13 + 3) * 0.1;
  }

  // ---- geometry helpers ------------------------------------------------------
  function nearestOnPoly(px, py, pts, cum) {
    let best = Infinity, bs = 0, i0 = 0, list = null;
    // v36: long polylines (hole centrelines are hit for every grid cell) use per-cell candidate lists; same result bits
    if (pts.length > 24) {
      const A = pts._accL || lineAcc(pts), ci = Math.floor((px - A.x0) / A.G), cj = Math.floor((py - A.y0) / A.G);
      if (ci >= 0 && cj >= 0 && ci < A.nx && cj < A.ny) { list = A.cand; i0 = cj * A.nx + ci; }
    }
    if (list) {
      const A = pts._accL, qe = A.off[i0 + 1];
      for (let q = A.off[i0]; q < qe; q++) {
        const i = list[q], a = pts[i], b = pts[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
        let t = L ? ((px - a.x) * dx + (py - a.y) * dy) / L : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = a.x + dx * t - px, qy = a.y + dy * t - py;
        const d2 = qx * qx + qy * qy;
        if (d2 < best) { best = d2; bs = cum ? cum[i] + t * (cum[i + 1] - cum[i]) : 0; }
      }
      return { d: Math.sqrt(best), s: bs };
    }
    for (let i = i0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      let t = L ? ((px - a.x) * dx + (py - a.y) * dy) / L : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = a.x + dx * t - px, qy = a.y + dy * t - py;
      const d2 = qx * qx + qy * qy;
      if (d2 < best) { best = d2; bs = cum ? cum[i] + t * (cum[i + 1] - cum[i]) : 0; }
    }
    return { d: Math.sqrt(best), s: bs };
  }
  function lineAcc(pts) {   // candidate segments per cell for nearestOnPoly (exactness argument as polySDFast's)
    const n = pts.length - 1; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    const M = 140; x0 -= M; y0 -= M; x1 += M; y1 += M;
    const G = Math.max(1, Math.sqrt(((x1 - x0) * (y1 - y0)) / Math.min(3000, Math.max(64, n * 6))));
    const nx = Math.ceil((x1 - x0) / G), ny = Math.ceil((y1 - y0) / G), hd = G * 0.7072, dist = new Float64Array(n), off = new Uint32Array(nx * ny + 1);
    let buf = new Int32Array(Math.max(64, nx * ny * 3)), used = 0;
    for (let cj = 0; cj < ny; cj++) for (let ci = 0; ci < nx; ci++) {
      const cx = x0 + (ci + 0.5) * G, cy = y0 + (cj + 0.5) * G; let dmin = Infinity;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
        let t = L ? ((cx - a.x) * dx + (cy - a.y) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = a.x + dx * t - cx, qy = a.y + dy * t - cy, d = Math.sqrt(qx * qx + qy * qy); dist[i] = d; if (d < dmin) dmin = d;
      }
      const lim = dmin + 2 * hd + 1e-9;
      for (let i = 0; i < n; i++) if (dist[i] <= lim) { if (used === buf.length) { const nb = new Int32Array(buf.length * 2); nb.set(buf); buf = nb; } buf[used++] = i; }
      off[cj * nx + ci + 1] = used;
    }
    const A = { x0, y0, G, nx, ny, off, cand: buf.slice(0, used) };
    Object.defineProperty(pts, "_accL", { value: A, enumerable: false, writable: true });
    return A;
  }
  // organic outlines: an ellipse whose radius wobbles with angle (kidney bunkers, irregular ponds)
  function wobble(w, th) { return w ? 1 + w[0] * Math.sin(2 * th + w[1]) + w[2] * Math.sin(3 * th + w[3]) + w[4] * Math.sin(5 * th + w[5]) : 1; }
  // ---- traced (polygon) shapes ----------------------------------------------
  function polySD(px, py, poly) {          // signed distance to a closed polygon (negative inside)
    if (poly.length > 24) return polySDFast(px, py, poly, poly._acc || polyAcc(poly));
    let best = Infinity, inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j], b = poly[i];
      if ((b.y > py) !== (a.y > py) && px < ((a.x - b.x) * (py - b.y)) / (a.y - b.y) + b.x) inside = !inside;
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      let t = L ? ((px - a.x) * dx + (py - a.y) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = a.x + dx * t - px, qy = a.y + dy * t - py, d2 = qx * qx + qy * qy;
      if (d2 < best) best = d2;
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best);
  }
  /*
   * v36: the same signed distance, exact to the bit, without visiting every edge. Traced outlines (Sawgrass, the
   * architect's greens and fairways) have hundreds of vertices and polySD runs millions of times while a hole is
   * built, so it was ~65% of hole build time. Edges are bucketed once per polygon: by horizontal band for the
   * inside test (only edges spanning the query's y can cross its ray) and into a grid for the distance, searched
   * ring by ring outward until no unvisited cell can hold a closer edge. Per-edge maths is unchanged.
   */
  function polyAcc(poly) {
    const n = poly.length; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of poly) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    const M = 34; x0 -= M; y0 -= M; x1 += M; y1 += M;   // queries this far outside are common (callers look ~30 yd round a shape)
    const cellsWanted = Math.min(2500, Math.max(16, n * 3));
    const G = Math.max(0.75, Math.sqrt(((x1 - x0) * (y1 - y0)) / cellsWanted));
    const nx = Math.max(1, Math.ceil((x1 - x0) / G)), ny = Math.max(1, Math.ceil((y1 - y0) / G)), hd = G * 0.7072;
    const ax = new Float64Array(n), ay = new Float64Array(n), bx = new Float64Array(n), by = new Float64Array(n);
    for (let i = 0; i < n; i++) { const a = poly[i === 0 ? n - 1 : i - 1], b = poly[i]; ax[i] = a.x; ay[i] = a.y; bx[i] = b.x; by[i] = b.y; }
    const segD = (i, px, py) => { const dx = bx[i] - ax[i], dy = by[i] - ay[i], L = dx * dx + dy * dy; let t = L ? ((px - ax[i]) * dx + (py - ay[i]) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = ax[i] + dx * t - px, qy = ay[i] + dy * t - py; return Math.sqrt(qx * qx + qy * qy); };
    // per cell: every edge that can be the nearest edge for SOME point in the cell (exact: see polySDFast)
    // compact storage (one offsets array + one index array) keeps this to a few KB per outline
    const off = new Uint32Array(nx * ny + 1), dist = new Float64Array(n); let buf = new Int32Array(Math.max(64, nx * ny * 4)), used = 0;
    for (let cj = 0; cj < ny; cj++) for (let ci = 0; ci < nx; ci++) {
      const cx = x0 + (ci + 0.5) * G, cy = y0 + (cj + 0.5) * G; let dmin = Infinity;
      for (let i = 0; i < n; i++) { const d = segD(i, cx, cy); dist[i] = d; if (d < dmin) dmin = d; }
      const lim = dmin + 2 * hd + 1e-9;
      for (let i = 0; i < n; i++) if (dist[i] <= lim) { if (used === buf.length) { const nb = new Int32Array(buf.length * 2); nb.set(buf); buf = nb; } buf[used++] = i; }
      off[cj * nx + ci + 1] = used;
    }
    const cand = buf.slice(0, used);
    // per horizontal band: the edges whose y-span overlaps it (only those can cross the inside-test ray)
    const bands = new Array(ny);
    for (let i = 0; i < n; i++) {
      const j0 = Math.max(0, Math.floor((Math.min(ay[i], by[i]) - y0) / G)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay[i], by[i]) - y0) / G));
      for (let j = j0; j <= j1; j++) (bands[j] || (bands[j] = [])).push(i);
    }
    const bandsC = bands.map((b) => (b ? Int32Array.from(b) : null));
    const acc = { x0, y0, G, nx, ny, off, cand, bands: bandsC };
    Object.defineProperty(poly, "_acc", { value: acc, enumerable: false, writable: true });
    return acc;
  }
  function polySDBrute(px, py, poly) {
    let best = Infinity, inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j], b = poly[i];
      if ((b.y > py) !== (a.y > py) && px < ((a.x - b.x) * (py - b.y)) / (a.y - b.y) + b.x) inside = !inside;
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      let t = L ? ((px - a.x) * dx + (py - a.y) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = a.x + dx * t - px, qy = a.y + dy * t - py, d2 = qx * qx + qy * qy;
      if (d2 < best) best = d2;
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best);
  }
  /*
   * Exactness: the true nearest edge e* to a point p in cell c satisfies d(e*, centre) <= d(e*, p) + hd
   * <= d(e_c, p) + hd <= d(e_c, centre) + 2 hd, where e_c is the edge nearest the centre and hd the half
   * diagonal, so e* is always in the cell's list. Same per-edge maths, same edge order => same bits.
   */
  function polySDFast(px, py, poly, A) {
    const ci = Math.floor((px - A.x0) / A.G), cj = Math.floor((py - A.y0) / A.G);
    if (ci < 0 || cj < 0 || ci >= A.nx || cj >= A.ny) return polySDBrute(px, py, poly);
    const n = poly.length;
    let inside = false;
    const B = A.bands[cj];
    if (B) for (let q = 0; q < B.length; q++) {
      const i = B[q], a = poly[i === 0 ? n - 1 : i - 1], b = poly[i];
      if ((b.y > py) !== (a.y > py) && px < ((a.x - b.x) * (py - b.y)) / (a.y - b.y) + b.x) inside = !inside;
    }
    let best = Infinity;
    const L0 = A.cand, c0 = cj * A.nx + ci, qe = A.off[c0 + 1];
    for (let q = A.off[c0]; q < qe; q++) {
      const i = L0[q], a = poly[i === 0 ? n - 1 : i - 1], b = poly[i];
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      let t = L ? ((px - a.x) * dx + (py - a.y) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = a.x + dx * t - px, qy = a.y + dy * t - py, d2 = qx * qx + qy * qy;
      if (d2 < best) best = d2;
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best);
  }
  function polyArea(poly) { let A = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) A += (poly[j].x * poly[i].y - poly[i].x * poly[j].y); return A / 2; }
  function offsetPoly(poly, d) {            // push every vertex out along its corner normal by d
    const sg = polyArea(poly) > 0 ? 1 : -1, n = poly.length, out = [];
    for (let i = 0; i < n; i++) {
      const a = poly[(i - 1 + n) % n], b = poly[i], c = poly[(i + 1) % n];
      let e1x = b.x - a.x, e1y = b.y - a.y, e2x = c.x - b.x, e2y = c.y - b.y;
      const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1;
      let nx = (e1y / l1 + e2y / l2) * sg, ny = (-e1x / l1 - e2x / l2) * sg; const nl = Math.hypot(nx, ny) || 1;
      out.push({ x: b.x + (nx / nl) * d, y: b.y + (ny / nl) * d });
    }
    return out;
  }
  function smoothPoly(poly, iters = 2) {     // Chaikin corner cutting: map traces become soft, natural edges
    let p = poly;
    for (let k = 0; k < iters; k++) {
      const q = [];
      for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; q.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 }); }
      p = q;
    }
    return p;
  }
  function polyShape(poly, S, holes) {      // a hazard record for a traced polygon
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of poly) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const e = { poly, holes: holes && holes.length ? holes : null, S, bb: [x0, y0, x1, y1], n: { x: 1, y: 0 }, t: { x: 0, y: 1 }, rot: 0 };
    let best = { d: 0, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };   // deepest interior point (for water levels)
    const st = Math.max(1, Math.min(x1 - x0, y1 - y0) / 14);
    for (let y = y0; y <= y1; y += st) for (let x = x0; x <= x1; x += st) { const d = -sdOf(e, x, y); if (d > best.d) best = { d, x, y }; }
    e.x = best.x; e.y = best.y; e.rx = e.ry = e.rx0 = Math.max(1, best.d * 0.85);
    return e;
  }
  function sdOf(e, x, y) {
    if (x < e.bb[0] - 30 || x > e.bb[2] + 30 || y < e.bb[1] - 30 || y > e.bb[3] + 30) return 30;
    let sd = polySD(x, y, e.poly);
    if (e.holes) for (const h of e.holes) sd = Math.max(sd, -polySD(x, y, h));
    return sd;
  }
  function ellipseQ(p, e) {
    if (e.poly) return Math.max(0, 1 + sdOf(e, p.x, p.y) / e.S);
    const dx = p.x - e.x, dy = p.y - e.y;
    const v = (dx * e.t.x + dy * e.t.y) / e.ry, u = (dx * e.n.x + dy * e.n.y) / e.rx - (e.bend || 0) * v * v;   // bend: kidney / banana shapes
    const q = Math.sqrt(u * u + v * v);
    return e.wob ? q / wobble(e.wob, Math.atan2(v, u)) : q;
  }
  function makeWob(rng, k) { return [k * (0.06 + rng() * 0.1), rng() * 6.28, k * (0.04 + rng() * 0.08), rng() * 6.28, k * (0.02 + rng() * 0.04), rng() * 6.28]; }
  /** Outline points of an organic ellipse (for 2D drawing). */
  function outline(e, n = 40) {
    if (e.poly) { const g = e.rx - e.rx0; return Math.abs(g) < 0.01 ? e.poly : offsetPoly(e.poly, g); }
    const out = [];
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2, f = wobble(e.wob, th);
      const vv = Math.sin(th) * f, u = (Math.cos(th) * f + (e.bend || 0) * vv * vv) * e.rx, v = vv * e.ry;
      out.push({ x: e.x + e.n.x * u + e.t.x * v, y: e.y + e.n.y * u + e.t.y * v });
    }
    return out;
  }

  // ---- hole builder ------------------------------------------------------------
  // length along the centreline at scale 1 (same curve as buildHole; straight-dogleg courses only)
  function curveTotal(def) {
    const len = def.len, cf = def.par >= 5 ? 0.5 : 0.6;
    const C = { x: (def.dog || 0) * 1.15, y: -len * cf }, P3 = { x: def.end || 0, y: -len };
    const C2 = def.dog2 != null ? { x: def.dog2 * 1.15, y: -len * 0.82 } : C;
    let tot = 0, px = 0, py = 0;
    for (let i = 1; i <= 200; i++) {
      const t = i / 200, u = 1 - t, k1 = 3 * u * u * t, k2 = 3 * u * t * t;
      const x = k1 * C.x + k2 * C2.x + t * t * t * P3.x, y = k1 * C.y + k2 * C2.y + t * t * t * P3.y;
      tot += Math.hypot(x - px, y - py); px = x; py = y;
    }
    return tot;
  }

  function buildHole(course, def, index, opts = {}) {
    const AR = Golf.Architect, useArch = !!AR && course.architect !== false && !def.targets && course.id !== "range";
    if (useArch && !def._routed) def = { ...AR.route(course, def, index), _routed: true };
    // real-course holes give a scorecard yardage (`yds`): fit the hole so its centreline measures exactly that
    if (def.yds && !def._fit && !def.trace) {
      let d = { ...def, len: def.len || def.yds * 0.95 };
      for (let it = 0; it < 4; it++) {
        const k = def.yds / curveTotal(d);
        d = { ...d, len: d.len * k, dog: (d.dog || 0) * k, end: (d.end || 0) * k, dog2: d.dog2 != null ? d.dog2 * k : d.dog2 };
      }
      d._fit = true;
      return buildHole(course, d, index, opts);
    }
    const scale = opts.scale ?? (typeof LENGTH_SCALE === "number" ? LENGTH_SCALE : 1);
    const rng = U.mulberry32(course.seed * 1000 + index * 131 + 17);
    const len = def.len * scale, dog = (def.dog || 0) * scale, end = (def.end || 0) * scale;
    // Doglegs: a cubic curve with both control points on the "corner" so the hole runs
    // fairly straight to the landing area and then turns. Straight par 4/5s get a seeded dogleg.
    const dr = U.mulberry32(course.seed * 313 + index * 17);
    let dogY = dog, endY = end;
    if (def.par >= 4 && Math.abs(dog) < 22 && def.autoDogleg !== false && course.autoDogleg !== false) {
      const sg = dr() < 0.5 ? -1 : 1;
      dogY = sg * (38 + dr() * 34) * scale;
      endY = end + dogY * (0.25 + dr() * 0.25);
    }
    const cornerFrac = def.par >= 5 ? 0.5 : 0.6;
    const P0 = { x: 0, y: 0 }, C = { x: dogY * 1.15, y: -len * cornerFrac }, P3 = { x: endY, y: -len };
    // optional second bend (S-shaped holes): def.dog2 pulls the late part of the hole
    const C2 = def.dog2 != null ? { x: def.dog2 * scale * 1.15, y: -len * 0.82 } : C;
    const N = 200, pts = [], cum = [0];
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t, b1 = 3 * u * u * t + 3 * u * t * t;
      const k1 = 3 * u * u * t, k2 = 3 * u * t * t;
      pts.push({ x: u * u * u * P0.x + k1 * C.x + k2 * C2.x + t * t * t * P3.x, y: u * u * u * P0.y + k1 * C.y + k2 * C2.y + t * t * t * P3.y });
      void b1;
      if (i > 0) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    // traced holes: the centreline follows the plan's tee -> green path, scaled to the real yardage
    let TR = null;
    if (def.trace) {
      const tp = def.trace.path.map(([x, y]) => ({ x, y }));
      const sm = [];                       // Catmull-Rom through the plan points
      for (let i = 0; i < tp.length - 1; i++) {
        const p0 = tp[Math.max(0, i - 1)], p1 = tp[i], p2 = tp[i + 1], p3 = tp[Math.min(tp.length - 1, i + 2)];
        for (let k = 0; k < 24; k++) { const t = k / 24, t2 = t * t, t3 = t2 * t;
          sm.push({ x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
                    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3) }); }
      }
      sm.push(tp[tp.length - 1]);
      let Lpx = 0; for (let i = 1; i < sm.length; i++) Lpx += Math.hypot(sm[i].x - sm[i - 1].x, sm[i].y - sm[i - 1].y);
      const k = ((def.yds || def.len) * scale) / Lpx, t0 = tp[0], g0 = tp[tp.length - 1];
      const dl = Math.hypot(g0.x - t0.x, g0.y - t0.y), dx = (g0.x - t0.x) / dl, dy = (g0.y - t0.y) / dl;
      const map = (p) => { const ux = p.x - t0.x, uy = p.y - t0.y; return { x: (ux * -dy + uy * dx) * k, y: -(ux * dx + uy * dy) * k }; };
      const mapPoly = (pl, it) => smoothPoly(pl.map(([x, y]) => map({ x, y })), it ?? 2);
      // resample the smoothed path evenly
      const mp = sm.map(map), mc = [0];
      for (let i = 1; i < mp.length; i++) mc.push(mc[i - 1] + Math.hypot(mp[i].x - mp[i - 1].x, mp[i].y - mp[i - 1].y));
      pts.length = 0; cum.length = 0;
      for (let i = 0, j = 0; i <= N; i++) {
        const s0 = (i / N) * mc[mc.length - 1];
        while (j < mc.length - 2 && mc[j + 1] < s0) j++;
        const f = (s0 - mc[j]) / ((mc[j + 1] - mc[j]) || 1);
        pts.push({ x: U.lerp(mp[j].x, mp[j + 1].x, f), y: U.lerp(mp[j].y, mp[j + 1].y, f) });
        cum.push(i ? cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) : 0);
      }
      TR = { k, map, mapPoly, raw: def.trace };
    }
    const P2 = TR ? pts[N] : P3;
    const total = cum[N];
    const unit = (v) => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
    const at = (s) => {
      if (s <= 0) { const d = unit({ x: pts[1].x - pts[0].x, y: pts[1].y - pts[0].y }); return { x: d.x * s, y: d.y * s }; }
      if (s >= total) { const d = unit({ x: pts[N].x - pts[N - 1].x, y: pts[N].y - pts[N - 1].y }); const e = s - total; return { x: pts[N].x + d.x * e, y: pts[N].y + d.y * e }; }
      let lo = 0, hi = N;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
      const f = (s - cum[lo]) / (cum[hi] - cum[lo]);
      return { x: U.lerp(pts[lo].x, pts[hi].x, f), y: U.lerp(pts[lo].y, pts[hi].y, f) };
    };
    const tan = (s) => { const a = at(s - 1), b = at(s + 1); return unit({ x: b.x - a.x, y: b.y - a.y }); };
    const nrm = (s) => { const t = tan(s); return { x: -t.y, y: t.x }; };
    const res = (v) => (v < 0 ? total + v : v * scale);

    const H = {
      index, def, course, par: def.par, pts, cum, total, at, tan, nrm,
      w: def.fw ? def.fw[2] : 28, roughW: course.roughW, deepW: course.deepW, cutW: 2.5,
      green: { x: P2.x, y: P2.y, r: def.green.r, wob: makeWob(U.mulberry32(course.seed * 7 + index * 3), def.green.shape ?? 1.05) },
      water: [], bunkers: [], trees: [], fwPts: null, fwCum: null,
      pin: { x: P2.x, y: P2.y, z: 0 },
    };

    if (TR) {
      const R = TR.raw;
      H.traced = true;
      H.fwPoly = (R.fw || []).map((f) => TR.mapPoly(f, 3));
      if (R.green && !(def.design && def.design.greenLobes)) {   // map greens include their outline: pull them in a little round their centre
        const gp = TR.mapPoly(R.green, 3), cx = gp.reduce((a, p) => a + p.x, 0) / gp.length, cy = gp.reduce((a, p) => a + p.y, 0) / gp.length;
        const sh = R.land ? 1 : 0.82;
        H.green.poly = gp.map((p) => ({ x: cx + (p.x - cx) * sh, y: cy + (p.y - cy) * sh }));
        H.green.x = H.pin.x = cx; H.green.y = H.pin.y = cy;
        H.green.r = H.green.poly.reduce((a, p) => a + Math.hypot(p.x - cx, p.y - cy), 0) / H.green.poly.length;
      }
      const land = (R.land || []).map((l) => TR.mapPoly(l, 2));
      for (const w of R.water || []) { const e = polyShape(TR.mapPoly(w, 2), 8, land); e.traced = true; if (R.land) e.islandLevel = true; H.water.push(e); }
      for (const b of R.bunkers || []) H.bunkers.push(polyShape(TR.mapPoly(b, 2), 2.5));
      H.landPolys = land;
      for (const [x, y, kind] of R.trees || []) { const p = TR.map({ x, y }), v = rng(); H.trees.push({ x: p.x, y: p.y, r: kind === "palm" ? 3.2 : 4 + v * 2.5, h: kind === "palm" ? 12 + v * 4 : 16 + v * 8, kind, v, lo: kind === "palm" ? 0.72 : kind === "pine" ? 0.25 : 0.3 }); }
      H.traceFlowers = (R.flowers || []).map(([x, y, r]) => { const p = TR.map({ x, y }); return { x: p.x, y: p.y, r: r * TR.k }; });
    }
    if (def.fw && !TR) {
      const s0 = res(def.fw[0]), s1 = res(def.fw[1]);
      H.fwPts = [];
      for (let s = s0; s < s1; s += 3) H.fwPts.push(at(s));
      H.fwPts.push(at(s1));
    }

    // trees / hazards
    const style = course.theme.trees;
    const makeTree = (x, y) => {
      const v = rng();
      const kind = Array.isArray(style) ? style[Math.floor(rng() * style.length)] : style;
      if (kind === "cactus") return { x, y, r: 1.0 + v * 0.6, h: 3 + v * 2, kind, v, lo: 0 };
      if (kind === "round" || kind === "oak" || kind === "maple") {   // broadleaf: oaks, maples and the classic rounded tree
        const sub = kind !== "round" ? kind : v < 0.4 ? "oak" : v < 0.7 ? "maple" : "round";
        const k2 = rng();
        return sub === "oak" ? { x, y, r: 5 + k2 * 3.5, h: 13 + k2 * 9, kind: "oak", v, lo: 0.25 } : sub === "maple" ? { x, y, r: 3.6 + k2 * 2.4, h: 12 + k2 * 7, kind: "maple", v, lo: 0.3 } : { x, y, r: 4 + k2 * 3, h: 13 + k2 * 8, kind, v, lo: 0.3 };
      }
      if (kind === "birch") return { x, y, r: 2.2 + v * 1.2, h: 12 + v * 6, kind, v, lo: 0.45 };
      if (kind === "palm") return { x, y, r: 3 + v * 1.2, h: 10 + v * 6, kind, v, lo: 0.72 };
      if (kind === "magnolia") return { x, y, r: 4.5 + v * 2, h: 9 + v * 4, kind, v, lo: 0.2 };
      return { x, y, r: 3 + v * 2.5, h: 15 + v * 9, kind: "pine", v, lo: 0.25 };
    };
    const shrubCols = course.theme.shrub ? [course.theme.shrub] : ["#3f6b33"];
    const flowers = course.theme.flower || null;
    H.shrubs = [];
    const makeShrub = (x, y, big) => {
      const v = rng();
      return { x, y, r: (big ? 1.4 : 0.8) + v * 1.1, h: (big ? 1.1 : 0.6) + v * 0.7, kind: "shrub", v, color: shrubCols[0],
        flower: flowers ? flowers[Math.floor(rng() * flowers.length)] : null };
    };
    if (H.traceFlowers) {
      const fcols = flowers || ["#e0507a", "#f2a2c0", "#ffffff", "#d8406a"];
      for (const f of H.traceFlowers) for (let q = 0; q < Math.round(f.r * f.r * 0.35); q++) {
        const a2 = rng() * 6.283, rr = Math.sqrt(rng()) * f.r, sb = makeShrub(f.x + Math.cos(a2) * rr, f.y + Math.sin(a2) * rr, false);
        sb.flower = fcols[Math.floor(rng() * fcols.length)]; H.shrubs.push(sb);
      }
    }
    for (const hz of def.haz || []) {
      const [type, a, off, p3, p4] = hz;
      // at: yards from the tee (+), from the green centre (-), or "g+N" = N yards past the green centre
      const sRaw = typeof a === "string" ? total + +a.slice(1) : res(a), s = U.clamp(sRaw, 0, total), c = at(s), n = nrm(s), t = tan(s), ext = sRaw - s;
      const pos = { x: c.x + t.x * ext + n.x * off, y: c.y + t.y * ext + n.y * off };
      if (type === "island" && TR) continue;
      if (type === "island") {
        // water ring around the green: ["island", landMargin, 0, rx, ry]
        const g = H.green, tt = tan(total), nn = nrm(total);
        H.water.push({ x: g.x, y: g.y, rx: p3, ry: p4, n: nn, t: tt, rot: Math.atan2(nn.y, nn.x), sAlong: total, island: true, inner: g.r + 2.5 + a, margin: 2.5 + a });
        continue;
      }
      if (type === "shrubs") {
        for (let k = 0; k < p4; k++) {
          const ang = rng() * Math.PI * 2, r = Math.sqrt(rng()) * p3;
          H.shrubs.push(makeShrub(pos.x + Math.cos(ang) * r, pos.y + Math.sin(ang) * r, true));
        }
      } else if (type === "trees") {
        for (let k = 0; k < p4; k++) {
          const ang = rng() * Math.PI * 2, r = Math.sqrt(rng()) * p3;
          H.trees.push(makeTree(pos.x + Math.cos(ang) * r, pos.y + Math.sin(ang) * r));
        }
      } else {
        const e = { x: pos.x, y: pos.y, rx: p3, ry: p4, n, t, rot: Math.atan2(n.y, n.x), sAlong: s, wob: makeWob(rng, type === "water" ? 1.8 : 1.5), bend: (rng() - 0.5) * (type === "water" ? 0.7 : 0.9) };
        if (TR && type === "water") continue;                                           // traced holes take their water from the plan
        if (TR && H.water.some((w) => ellipseQ(pos, w) < 1.3)) continue;               // ...and never put sand in it
        (type === "water" ? H.water : H.bunkers).push(e);
      }
    }

    // ---- gallery: spectators behind ropes (and a grandstand behind the green on High quality).
    // Positions are deterministic per hole; the ball can hit them (see physics).
    H.crowd = []; H.stands = [];
    if (opts.crowd && course.crowd !== false && !opts.light) {
      const hi = opts.crowd === "high", cr = U.mulberry32(course.seed * 59 + index * 3);
      H.crowdPending = { hi, cr }; H.crowdLow = opts.crowd === "low";   // placed after surfaces/trees exist (below)
    }

    // practice-range target greens: [at, off, radius]
    H.targets = (def.targets || []).map(([a, off, r]) => { const s2 = res(a), c0 = at(s2), n0 = nrm(s2); return { x: c0.x + n0.x * off, y: c0.y + n0.y * off, r, dist: a }; });

    // ---- risk/reward: guard the inside corner of doglegs so cutting it is a gamble
    const ch = course.cornerHazard;
    if (ch && def.par >= 4 && def.autoDogleg !== false && !opts.light) {
      const lx = P3.x - P0.x, ly = P3.y - P0.y, ll = Math.hypot(lx, ly);
      let best = 0, bk = 0;
      for (let k = 10; k < pts.length - 10; k++) { const dev = ((pts[k].x - P0.x) * ly - (pts[k].y - P0.y) * lx) / ll; if (Math.abs(dev) > Math.abs(best)) { best = dev; bk = k; } }
      if (Math.abs(best) > 18 && dr() < 0.8) {
        const s = cum[bk], cpt = pts[bk], n = nrm(s), t = tan(s);
        const proj = { x: P0.x + lx * (((cpt.x - P0.x) * lx + (cpt.y - P0.y) * ly) / (ll * ll)), y: P0.y + ly * (((cpt.x - P0.x) * lx + (cpt.y - P0.y) * ly) / (ll * ll)) };
        const side = Math.sign((proj.x - cpt.x) * n.x + (proj.y - cpt.y) * n.y) || 1;   // the inside of the bend
        const base = H.w / 2 + 6;
        if (ch === "water") {
          const rx = 13, ry = 30, off = side * (base + rx);
          const pos = { x: cpt.x + n.x * off, y: cpt.y + n.y * off };
          H.water.push({ x: pos.x, y: pos.y, rx, ry, n, t, rot: Math.atan2(n.y, n.x), sAlong: s, corner: true, wob: makeWob(dr, 1.3) });
        } else if (ch === "bunker") {
          for (const [ds, dof, r1, r2] of [[-10, 2, 5, 5], [4, 6, 4.5, 4.5], [14, 1, 5, 6]]) {
            const ss = s + ds, c2 = at(ss), n2 = nrm(ss), t2 = tan(ss), off = side * (base + dof);
            H.bunkers.push({ x: c2.x + n2.x * off, y: c2.y + n2.y * off, rx: r1, ry: r2, n: n2, t: t2, rot: Math.atan2(n2.y, n2.x), sAlong: ss, wob: makeWob(dr, 1) });
          }
        } else {
          for (let k = 0; k < 16; k++) {
            const ss = s + (dr() - 0.5) * 60, c2 = at(ss), n2 = nrm(ss), off = side * (base + 6 + dr() * 26);
            H.trees.push(makeTree(c2.x + n2.x * off, c2.y + n2.y * off));
          }
        }
        H.cornerRisk = { s, side, type: ch };
      }
    }

    // ---- landmarks: the iconic bits of a famous hole --------------------------
    //  ["sea", s0, s1, side, edge, drop]    ocean beyond a cliff edge (penalty area + cliff drop + rocks)
    //  ["dip"|"mound", at, off, across, along, depth]   terrain hollows/mounds (Valley of Sin, stadium mounds)
    //  ["tree1", at, off, r, h, kind]       one specific tree (Augusta's big oak, Pebble's 18th-fairway tree)
    //  visual: bridge, clubhouse, hotel, sheds, wall, road, leaderboard, bulkhead, sign
    H.roughSeverity = course.roughSeverity || 0;   // extra speed lost from the rough (0.1 = 10%)
    // spin-back: firm links greens (Scotland, Saltmarsh) barely let a ball suck back; tour setups are firmer than the backyard
    H.backMul = course.theme && course.theme.trees === "none" ? 0.45 : course.tipsYds ? 0.8 : 1;
    H.seas = []; H.bumps = []; H.marks = [];
    // cliff line in & out: coves and headlands every 30-60 yds
    H.seaEdge = (sea, s) => sea.edge + 5 * Math.sin(s * 0.075 + sea.ph) + 2.5 * Math.sin(s * 0.21 + sea.ph * 3) - 2;
    // positions: a number is like a hazard 'at'; "t-30" = 30 yds behind the tee; "g+25" = 25 yds past the green
    const sOf = (v) => (typeof v === "string" ? (v[0] === "t" ? +v.slice(1) : total + +v.slice(1)) : res(v));
    const posAt = (v, off) => {
      const s = sOf(v), sc = U.clamp(s, 0, total), c0 = at(sc), n0 = nrm(sc), t0 = tan(sc), ext = s - sc;
      return { s, x: c0.x + t0.x * ext + n0.x * off, y: c0.y + t0.y * ext + n0.y * off, n: n0, t: t0 };
    };
    for (const mk of def.marks || []) {
      const [type, a, off] = mk;
      if (type === "sea") {
        const [, s0r, s1r, side, edge, drop] = mk, s0 = sOf(s0r), s1 = sOf(s1r), sm = U.clamp((s0 + s1) / 2, 0, total), c0 = at(sm), n0 = nrm(sm), t0 = tan(sm);
        H.seas.push({ s0, s1, side, edge, drop: drop ?? 6, ph: (s0 * 0.37 + index) % 6.28 });
        const off2 = side * (edge + 70), pos = { x: c0.x + n0.x * off2, y: c0.y + n0.y * off2 };
        H.water.push({ x: pos.x, y: pos.y, rx: 72, ry: (s1 - s0) / 2 + 30, n: n0, t: t0, rot: Math.atan2(n0.y, n0.x), sAlong: sm, sea: true, wob: [0.03, 0, 0.02, 1, 0, 0] });
        continue;
      }
      const P = posAt(a, off), s = P.s, n0 = P.n, t0 = P.t, pos = { x: P.x, y: P.y };
      if (type === "dip" || type === "mound") { H.bumps.push({ x: pos.x, y: pos.y, n: n0, t: t0, rx: mk[3], ry: mk[4], h: (type === "dip" ? -1 : 1) * mk[5] }); continue; }
      if (type === "tree1") { H.trees.push({ x: pos.x, y: pos.y, r: mk[3], h: mk[4], kind: mk[5] || "round", v: 0.5, lo: mk[5] === "pine" ? 0.25 : 0.3, specimen: true }); continue; }
      // ---- v34 fantasy terrain (real geometry: the ball, the camera and the shot preview all play on it) ----
      //  ["plateau", at, off, rx, ry, dh(ft), edge(yd)=4, rot(deg)=0]   raised (or sunken) block with cliff sides
      //  ["chasm", at, off, rx, ry, depth(ft), edge=3, rot=0, floor="water"|"lava"|"cloud"]  ravine; its floor is a penalty area
      //  ["span", at0, off0, at1, off1, width(yd), lift(ft)=0]   natural land bridge (mown fairway) across a chasm
      //  ["pad", at, off, rx, ry, rot=0, dh(ft)=0, edge=3]        extra fairway landing area (a shortcut), optionally raised
      //  ["spire", at, off, r, h(ft)]                               solid rock pillar
      //  ["arch", at, off, span(yd), h(ft), thick(yd), rot(deg)]    solid rock arch you can fly (or roll) underneath
      //  ["falls", at, off, width, rot(deg)]                        waterfall down the nearest cliff (scenery)
      if (FX_TYPES[type]) {
        const F = H.fx || (H.fx = { plateaus: [], chasms: [], spans: [], pads: [], solids: [], falls: [], arches: [], spires: [] });
        const rotOf = (deg) => { const r0 = (deg || 0) * Math.PI / 180, c = Math.cos(r0), sn = Math.sin(r0); return { n: { x: n0.x * c - t0.x * sn, y: n0.y * c - t0.y * sn }, t: { x: t0.x * c + n0.x * sn, y: t0.y * c + n0.y * sn } }; };
        if (type === "plateau") { const R = rotOf(mk[7]); F.plateaus.push({ x: pos.x, y: pos.y, n: R.n, t: R.t, rx: mk[3], ry: mk[4], dh: mk[5] * FT, edge: mk[6] ?? 4 }); }
        else if (type === "chasm") {
          const R = rotOf(mk[7]), floor = mk[8] || "water";
          const C = { x: pos.x, y: pos.y, n: R.n, t: R.t, rx: mk[3], ry: mk[4], depth: mk[5] * FT, edge: mk[6] ?? 3, floor, s };
          F.chasms.push(C);
          // the floor is a penalty area (lava / river / the cloud sea far below)
          H.water.push({ x: pos.x, y: pos.y, rx: Math.max(2, mk[3] - (mk[6] ?? 3) * 0.6), ry: Math.max(2, mk[4] - (mk[6] ?? 3) * 0.6), n: R.n, t: R.t, rot: Math.atan2(R.n.y, R.n.x), sAlong: s, chasm: C, [floor]: true, color: "red" });
        }
        else if (type === "span") {
          const Q = posAt(mk[3], mk[4]);
          F.spans.push({ ax: pos.x, ay: pos.y, bx: Q.x, by: Q.y, w: mk[5], lift: (mk[6] || 0) * FT, za: null, zb: null });
        }
        else if (type === "pad") { const R = rotOf(mk[5]); F.pads.push({ x: pos.x, y: pos.y, n: R.n, t: R.t, rx: mk[3], ry: mk[4], dh: (mk[6] || 0) * FT, edge: mk[7] ?? 3 }); }
        else if (type === "spire") F.spires.push({ x: pos.x, y: pos.y, r: mk[3], h: mk[4] * FT });
        else if (type === "arch") { const R = rotOf(mk[6]); F.arches.push({ x: pos.x, y: pos.y, n: R.n, t: R.t, span: mk[3], h: mk[4] * FT, thick: mk[5] || 2.2 }); }
        else if (type === "falls") { const R = rotOf(mk[4]); F.falls.push({ x: pos.x, y: pos.y, w: mk[3], n: R.n, t: R.t }); }
        continue;
      }
      H.marks.push({ type, x: pos.x, y: pos.y, rot: Math.atan2(t0.y, t0.x), n: n0, t: t0, s, args: mk.slice(3) });
    }

    // ---- ARCHITECT: designed greens, bunkers, fairways and landforms (see architect.js) -------------
    const D = useArch ? AR.design(course, def, index) : null;
    H.design = D;
    {   // line of play into the green
      const gIn = at(Math.max(0, total - 40)), gdx = H.green.x - gIn.x, gdy = H.green.y - gIn.y, gl = Math.hypot(gdx, gdy) || 1;
      H.greenFwd = { x: gdx / gl, y: gdy / gl };
    }
    const fwd = H.greenFwd;
    H.green.ax = { x: -fwd.y, y: fwd.x }; H.green.ay = { x: fwd.x, y: fwd.y };
    if (D && !H.green.poly) {
      if (TR && def.design && def.design.greenAt) {   // a hand-placed green inside a traced plan
        const p = TR.map({ x: def.design.greenAt[0], y: def.design.greenAt[1] }); H.green.x = H.pin.x = p.x; H.green.y = H.pin.y = p.y;
      }
      const GS = AR.greenShape(D, H.green, fwd, def.green.r);
      H.green.poly = GS.poly; H.green.ax = GS.ax; H.green.ay = GS.ay; H.green.designed = true;
    }
    // edge radius of the green in any direction (outline-following fringe, complexes and island banks)
    if (H.green.poly) {        // traced / designed green: radius by direction from a ray-cast table
      const tb = new Float32Array(180), gp = H.green.poly, gx = H.green.x, gy = H.green.y;
      for (let i = 0; i < 180; i++) {
        const a = (i / 180) * Math.PI * 2, ux = Math.cos(a), uy = Math.sin(a); let best = 0;
        for (let j = 0, k = gp.length - 1; j < gp.length; k = j++) {
          const p = gp[k], q = gp[j], ex = q.x - p.x, ey = q.y - p.y, den = ux * ey - uy * ex;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((p.x - gx) * ey - (p.y - gy) * ex) / den, u = ((p.x - gx) * uy - (p.y - gy) * ux) / den;
          if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
        }
        tb[i] = best || H.green.r;
      }
      let A = 0; for (let i = 0; i < 180; i++) A += 0.5 * tb[i] * tb[i] * (Math.PI * 2 / 180);
      if (H.green.designed) H.green.r = Math.sqrt(A / Math.PI);
      H.green.table = tb;
      H.greenRAt = (x, y) => { let a = Math.atan2(y - gy, x - gx); if (a < 0) a += Math.PI * 2; const f = (a / (Math.PI * 2)) * 180, i = Math.floor(f) % 180; return U.lerp(tb[i], tb[(i + 1) % 180], f - Math.floor(f)); };
    } else H.greenRAt = (x, y) => H.green.r * wobble(H.green.wob, Math.atan2(y - H.green.y, x - H.green.x));
    H.greenEdgeD = (x, y) => Math.hypot(x - H.green.x, y - H.green.y) - H.greenRAt(x, y);   // + outside, - inside

    if (TR && H.green.designed && def.design && def.design.island) {
      // the island follows the designed green: fringe + collar of rough + a railroad-tie bulkhead at the water
      const m = def.design.island.margin ?? 4, isl = [];
      for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2, ux = Math.cos(a), uy = Math.sin(a), rr = H.greenRAt(H.green.x + ux, H.green.y + uy) + m; isl.push({ x: H.green.x + ux * rr, y: H.green.y + uy * rr }); }
      const keep = (H.landPolys || []).filter((lp) => { const c = lp.reduce((a, p) => ({ x: a.x + p.x / lp.length, y: a.y + p.y / lp.length }), { x: 0, y: 0 }); return Math.hypot(c.x - H.green.x, c.y - H.green.y) > H.green.r + 2; });
      // walkway to the shore (direction in green-local terms: x right, y away from the tee)
      const wd = def.design.island.walk || [-0.62, 0.78], ax = H.green.ax, ay = H.green.ay;
      let wx = ax.x * wd[0] + ay.x * wd[1], wy = ax.y * wd[0] + ay.y * wd[1]; const wl = Math.hypot(wx, wy); wx /= wl; wy /= wl;
      const r0 = H.greenRAt(H.green.x + wx, H.green.y + wy) + m - 2, L = def.design.island.walkLen ?? 26, hw = 1.8, px = -wy, py = wx;
      const walk = [];
      for (let k = 0; k <= 8; k++) { const t = r0 + (L * k) / 8; walk.push({ x: H.green.x + wx * t + px * hw, y: H.green.y + wy * t + py * hw }); }
      for (let k = 8; k >= 0; k--) { const t = r0 + (L * k) / 8; walk.push({ x: H.green.x + wx * t - px * hw, y: H.green.y + wy * t - py * hw }); }
      H.landPolys = [isl, walk, ...keep]; H.islandPoly = isl;
      H.water = H.water.map((w) => (w.islandLevel && w.poly ? Object.assign(polyShape(w.poly, 8, H.landPolys), { traced: true, islandLevel: true }) : w));
    }
    // landing zones (game yards along the centreline)
    const landS = def.par >= 5 ? Math.min(total * 0.5, 280 * scale) : Math.min(total * 0.64, 275 * scale);
    const layS = def.par >= 5 ? Math.max(landS + 90, total - 100 * scale) : null;
    // inside of the bend at the landing area: +1 = right
    let turn = 0;
    {
      const c = at(landS), n = nrm(landS), ch = { x: H.green.x, y: H.green.y }, L2 = ch.x * ch.x + ch.y * ch.y || 1;
      const f = (c.x * ch.x + c.y * ch.y) / L2, px = ch.x * f, py = ch.y * f, dev = (px - c.x) * n.x + (py - c.y) * n.y;
      if (Math.abs(dev) > 6) turn = Math.sign(dev);
    }
    H.arch = D ? { land: landS, lay: layS, turn } : null;
    if (D) {
      const ctx = { total, at, tan, nrm, W: H.w, par: def.par, land: landS, lay: layS, turn, greenR: H.green.r, green: H.green, from: { x: 0, y: 0 } };
      // ---- fairway pieces (variable width, wavy independent edges, landing bulges, splits, islands)
      if (def.fw && !TR) {
        const s0 = res(def.fw[0]);
        // the fairway feeds the green unless something guards the front (sand or water across the line)
        const frontR = H.greenRAt(H.green.x - fwd.x * 50, H.green.y - fwd.y * 50), sFront = total - frontR;
        let blocked = false;
        for (let s = sFront - 26; s < sFront; s += 1.5) {
          const p = at(s);
          if (H.water.some((w) => ellipseQ(p, w) < 1.1) || H.bunkers.some((b) => ellipseQ(p, b) < 1.15)) { blocked = true; break; }
        }
        const s1 = blocked ? Math.min(res(def.fw[1]), sFront - 22) : Math.max(res(def.fw[1]), sFront + 1.5);
        ctx.s0 = s0; ctx.s1 = s1;
        if (s1 - s0 > 30) {
          H.fwPieces = AR.fairwayPieces(D, ctx);
          H.fwBlocked = blocked;
        }
      }
      // strategic sand in the middle of split fairways and across the gap of three-shot par 5s
      const addB = (s, off, rx, ry) => { const c = at(s), n = nrm(s), t = tan(s); H.bunkers.push({ x: c.x + n.x * off, y: c.y + n.y * off, rx, ry, n, t, rot: Math.atan2(n.y, n.x), sAlong: s }); };
      if (ctx.splitAt) addB((ctx.splitAt.ss + ctx.splitAt.se) / 2, 0, Math.max(3, ctx.splitAt.g * 0.6), 9);
      if (ctx.crossGap) addB(ctx.crossGap.s, (D.seed % 7) - 3, H.w * 0.42, 4);
      // ---- water: irregular shorelines (bays, points, creek bends) instead of ellipses
      H.water = H.water.map((w, wi) => {
        if (w.poly || w.sea || w.island || w.chasm || !w.n) return w;   // v34: chasm floors keep their carved outline
        const sh = polyShape(AR.waterShape(D, w, wi), 8);
        Object.assign(sh, { sAlong: w.sAlong, corner: w.corner, designed: true });
        return sh;
      });
      // ---- bunkers: re-shape every authored ellipse into a designed bunker (or a cluster of pots)
      const rebuilt = [];
      let bi = 0;
      for (const e of H.bunkers) {
        if (e.poly) {
          for (let it = 0; it < 6; it++) {
            let worst = 0; for (const p of e.poly) { const ed = H.greenEdgeD(p.x, p.y); if (ed < 1.4) worst = Math.max(worst, 1.4 - ed); }
            if (!worst) break;
            const vx = e.x - H.green.x, vy = e.y - H.green.y, vl = Math.hypot(vx, vy) || 1, mx = (vx / vl) * (worst + 0.3), my = (vy / vl) * (worst + 0.3);
            const moved = polyShape(e.poly.map((p) => ({ x: p.x + mx, y: p.y + my })), e.S); Object.assign(e, moved);
          }
        }
        if (e.poly) { e.carve = e.carve || { D: 0.85, faceW: 1.6, lip: 0.3, lipW: 2.2, fx: e.x, fy: e.y, style: "flashed" }; if (!e.carve.fdirSet) { const vx = e.x, vy = e.y, l = Math.hypot(vx, vy) || 1; e.carve.fx = vx / l; e.carve.fy = vy / l; e.carve.fdirSet = true; } e.sx = e.x; e.sy = e.y; rebuilt.push(e); continue; }
        const dG0 = Math.hypot(e.x - H.green.x, e.y - H.green.y), c0 = at(U.clamp(e.sAlong ?? 0, 0, total)), n0 = nrm(U.clamp(e.sAlong ?? 0, 0, total));
        const lat0 = (e.x - c0.x) * n0.x + (e.y - c0.y) * n0.y;
        let kind = dG0 < H.green.r + Math.max(e.rx, e.ry) + 16 ? "greenside" : Math.abs(lat0) < 7 && e.rx > e.ry * 1.6 ? "cross" : "fairway";
        const ee = { ...e };
        if (kind === "greenside") {
          // snap to the green's real edge: a collar of fringe, then sand (never on the putting surface)
          const th = Math.atan2(e.y - H.green.y, e.x - H.green.x), ux = Math.cos(th), uy = Math.sin(th);
          const rEdge = H.greenRAt(H.green.x + ux, H.green.y + uy), gap = D.style.gsGap || 2.6;
          const dist = rEdge + gap + Math.min(e.rx, e.ry) * 0.95;
          ee.x = H.green.x + ux * dist; ee.y = H.green.y + uy * dist;
        } else if (kind === "fairway" && H.fwPieces) {
          // bite into the fairway edge at the landing area (strategic), instead of sitting out in the rough
          const s = U.clamp(e.sAlong ?? 0, 0, total), side = Math.sign(lat0) || 1;
          let edge = null;
          for (const p of H.fwPieces) { const ed = AR.pieceEdges(p, s); if (ed) edge = edge == null ? (side > 0 ? ed.r : ed.l) : side > 0 ? Math.max(edge, ed.r) : Math.min(edge, ed.l); }
          if (edge != null && Math.abs(lat0) < Math.abs(edge) + e.rx + 24) {
            const off = edge + side * e.rx * (0.35 + ((bi * 37) % 10) / 40);
            ee.x = c0.x + n0.x * off; ee.y = c0.y + n0.y * off;
          }
        }
        ctx.from = at(Math.max(0, (e.sAlong ?? total) - 60));
        for (const B2 of AR.bunkerShapes(D, ee, kind, ctx, bi++)) {
          // keep the putting surface clear: push the shape out if any of it lands on the green
          let poly = B2.poly, cx = B2.cx, cy = B2.cy;
          for (let it = 0; it < 6; it++) {
            let worst = 0;
            for (const p of poly) { const ed = H.greenEdgeD(p.x, p.y); if (ed < 1.6) worst = Math.max(worst, 1.6 - ed); }
            if (!worst) break;
            const vx = cx - H.green.x, vy = cy - H.green.y, vl = Math.hypot(vx, vy) || 1, mx = (vx / vl) * (worst + 0.3), my = (vy / vl) * (worst + 0.3);
            poly = poly.map((p) => ({ x: p.x + mx, y: p.y + my })); cx += mx; cy += my;
          }
          // keep greenside sand out of the water (e.g. the front bunker between Rae's Creek and Augusta's 12th green)
          const wsd = (p) => { let m = 1e9; for (const w of H.water) { if (w.sea) continue; const q = w.poly ? sdOf(w, p.x, p.y) : (ellipseQ(p, w) - 1) * Math.min(w.rx, w.ry); m = Math.min(m, q); } return m; };
          for (let it = 0; it < 8; it++) {
            let bad = 0; for (const p of poly) if (wsd(p) < 1.2) bad++;
            if (!bad) break;
            poly = poly.map((p) => ({ x: cx + (p.x - cx) * 0.86, y: cy + (p.y - cy) * 0.86 }));
            if (it === 3 && kind === "greenside") { const vx = H.green.x - cx, vy = H.green.y - cy, vl = Math.hypot(vx, vy) || 1; const room = Math.max(0, H.greenEdgeD(cx, cy) - 4); const m = Math.min(room, 2); poly = poly.map((p) => ({ x: p.x + vx / vl * m, y: p.y + vy / vl * m })); cx += vx / vl * m; cy += vy / vl * m; }
          }
          const sh = polyShape(poly, 2.5);
          sh.carve = B2.carve; sh.kind = kind; sh.sx = cx; sh.sy = cy; sh.sAlong = e.sAlong;
          rebuilt.push(sh);
        }
      }
      // a bunker INSIDE the green (Riviera 6): design.greenBunker = { u, v, r } in green-local yards
      if (D.greenBunker) {
        const gb = D.greenBunker, gx = H.green.x + H.green.ax.x * gb.u + H.green.ay.x * gb.v, gy = H.green.y + H.green.ax.y * gb.u + H.green.ay.y * gb.v, pts2 = [];
        for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, r = gb.r * (1 + 0.06 * Math.sin(3 * a + 1) + 0.04 * Math.sin(5 * a)); pts2.push({ x: gx + Math.cos(a) * r, y: gy + Math.sin(a) * r }); }
        const sh = polyShape(pts2, 2.5); sh.carve = { D: 1.1, faceW: 0.8, lip: 0.15, lipW: 1.2, fx: fwd.x, fy: fwd.y, style: "flashed" }; sh.kind = "inGreen"; sh.inGreen = true; sh.sx = gx; sh.sy = gy;
        rebuilt.push(sh);
      }
      H.bunkers = rebuilt;
      // ---- landforms (designed terrain)
      H.landforms = AR.landforms(D, ctx);
      // ---- green contours & complex
      H.greenF = AR.greenContours(D, H.green.r, def.green.slope);
      H.complex = AR.complexParams(D);
      // design check: at least ~30% of every green must be puttable (< 2.5%) for hole locations;
      // if the contours overshoot, scale them back (keeps their shape, softens the slopes)
      if (!D.greenFeatures) for (let it = 0; it < 6; it++) {
        const g = H.green, ax = g.ax, ay = g.ay, F = H.greenF;
        const gh = (x, y) => { const lx = x - g.x, ly = y - g.y, e = H.greenRAt(x, y) - Math.hypot(lx, ly); return AR.greenHeight(F, lx * ax.x + ly * ax.y, lx * ay.x + ly * ay.y, e, g.r, lx, ly); };
        let n = 0, ok = 0;
        for (let y = g.y - g.r * 2.4; y <= g.y + g.r * 2.4; y += 1.3) for (let x = g.x - g.r * 2.4; x <= g.x + g.r * 2.4; x += 1.3) {
          if (H.greenEdgeD(x, y) > -0.5) continue;
          const hx = (gh(x + 0.5, y) - gh(x - 0.5, y)), hy = (gh(x, y + 0.5) - gh(x, y - 0.5)); n++; if (Math.hypot(hx, hy) * 100 < 2.3) ok++;
        }
        if (!n || ok / n >= 0.34) break;
        for (const f of F) { if (f.h != null) f.h *= 0.8; if (f.gu != null) { f.gu *= 0.85; f.gv *= 0.85; } if (f.gx != null) { f.gx *= 0.85; f.gy *= 0.85; } }
      }
      // fairway outline polygons (for maps / thumbnails; the game uses the exact grid below)
      if (H.fwPieces) {
        H.fwPoly = H.fwPieces.map((p) => {
          const L = [], R = [];
          for (let s = p.s0; s <= p.s1 + 0.01; s += Math.min(3, (p.s1 - p.s0) / 8)) { const e = AR.pieceEdges(p, Math.min(s, p.s1)); if (!e) continue; const c = at(s), n = nrm(s); L.push({ x: c.x + n.x * e.l, y: c.y + n.y * e.l }); R.push({ x: c.x + n.x * e.r, y: c.y + n.y * e.r }); }
          return L.concat(R.reverse());
        });
        H.fwPts = null;
      }
    }

    // ---- v34 fantasy terrain helpers ----------------------------------------------------
    const FX = H.fx || null;
    const ellSD = (o, x, y) => {   // approx. signed distance (yards) to an oriented ellipse: - inside
      const dx = x - o.x, dy = y - o.y, u = (dx * o.n.x + dy * o.n.y) / o.rx, v = (dx * o.t.x + dy * o.t.y) / o.ry;
      return (Math.sqrt(u * u + v * v) - 1) * Math.min(o.rx, o.ry);
    };
    const segSD = (sp, x, y) => {  // distance to a span's centre line minus half its width; t = position along it (0..1)
      const ex = sp.bx - sp.ax, ey = sp.by - sp.ay, L2 = ex * ex + ey * ey || 1, t = U.clamp(((x - sp.ax) * ex + (y - sp.ay) * ey) / L2, 0, 1);
      return { d: Math.hypot(x - sp.ax - ex * t, y - sp.ay - ey * t) - sp.w / 2, t };
    };
    H.onSpan = (x, y) => { if (!FX || !FX.spans.length) return false; for (const sp of FX.spans) if (segSD(sp, x, y).d < 0.4) return true; return false; };
    if (FX) {
      // solids for the physics: spire = vertical cylinder; arch = legs + a chain of capsules along an elliptical arc
      for (const sp of FX.spires) FX.solids.push({ kind: "cyl", x: sp.x, y: sp.y, r: sp.r, base: -1e3, top: null, h: sp.h, src: sp });
      for (const a of FX.arches) {
        const N = 9, pts2 = [];
        for (let i = 0; i <= N; i++) { const th = Math.PI * (i / N), lx = Math.cos(th) * a.span / 2; pts2.push({ x: a.x + a.n.x * lx, y: a.y + a.n.y * lx, z: Math.sin(th) * a.h, k: i }); }
        a.pts = pts2;
        for (let i = 0; i < N; i++) FX.solids.push({ kind: "cap", a: pts2[i], b: pts2[i + 1], r: a.thick, src: a, rel: true });
      }
    }

    // ---- elevation ------------------------------------------------------------
    const ev = def.elev || {};
    const er = U.mulberry32(course.seed * 77 + index);
    const teeE = (ev.tee ?? Math.round(er() * 12)) * FT;
    const greenE = (ev.green ?? Math.round((er() - 0.5) * 14)) * FT;
    const midE = (ev.mid ?? (teeE + greenE) / 2 / FT + (er() - 0.5) * 8) * FT;
    const teeLift = (ev.teeLift ?? 3) * FT;
    const greenLift = (ev.greenLift ?? 2) * FT;
    const undAmp = (course.undulation ?? 6) * FT;
    const frameAmp = (course.frame ?? 8) * FT;
    const noise = makeNoise(course.seed * 31 + index * 7);
    const sl = def.green.slope || [0, 0];
    const slMag = Math.hypot(sl[0], sl[1]);
    const slopePct = slMag * 10;                             // data value 0.2 => 2% grade
    const slDir = slMag > 1e-6 ? { x: sl[0] / slMag, y: sl[1] / slMag } : { x: 0, y: 0 };
    H.elev = { teeE, greenE, midE, slopePct, slDir };

    const profile = (s) => {
      const m = total * 0.55;
      if (s <= 0) return teeE;
      if (s >= total) return greenE;
      if (s < m) return U.lerp(teeE, midE, U.smooth(0, m, s));
      return U.lerp(midE, greenE, U.smooth(m, total, s));
    };
    // Green contours: base tilt + optional tier/ridge + a few crowns and hollows (seeded per hole)
    const gr = U.mulberry32(course.seed * 991 + index * 37);
    const G0 = H.green;
    const contours = { tier: null, bumps: [] };
    // two-tier greens: a real 2-3 ft step with a short ramp, running across the line of play
    // (explicit def.green.tier, or ~30% of greens on 18-hole layouts); otherwise maybe a gentle ridge
    const tierRoll = gr(), wantTier = def.green.tier != null ? !!def.green.tier : course.holes.length >= 18 && def.par > 3 ? tierRoll < 0.3 : tierRoll < 0.12;
    if (wantTier) {
      const ax = G0.x - (H.tee ? H.tee.x : 0), ay = G0.y - (H.tee ? H.tee.y : 0), al = Math.hypot(ax, ay) || 1;
      const tw = (gr() - 0.5) * 0.7;                                   // a little skew so tiers aren't dead square
      const dx = ax / al * Math.cos(tw) - ay / al * Math.sin(tw), dy = ax / al * Math.sin(tw) + ay / al * Math.cos(tw);
      const up = def.green.tier ? def.green.tier : gr() < 0.75 ? 1 : -1;   // + = back tier higher (most common)
      contours.tier = { dx, dy, off: (gr() - 0.5) * G0.r * 0.35, h: up * (0.62 + gr() * 0.25), w: 2.0 + gr() * 0.6, big: true };
    } else if (gr() < 0.5) {
      const a = gr() * Math.PI * 2;
      contours.tier = { dx: Math.cos(a), dy: Math.sin(a), off: (gr() - 0.5) * G0.r * 0.6, h: (0.09 + gr() * 0.09) * (gr() < 0.5 ? 1 : -1), w: 3.2 + gr() * 1.6 };
    }
    const nb = 2 + Math.floor(gr() * 3);
    for (let k = 0; k < nb; k++) {
      const a = gr() * Math.PI * 2, rr = Math.sqrt(gr()) * G0.r * 0.8;
      contours.bumps.push({ x: G0.x + Math.cos(a) * rr, y: G0.y + Math.sin(a) * rr, amp: (0.05 + gr() * 0.07) * (gr() < 0.6 ? 1 : -1), s: 3.6 + gr() * 2.6 });
    }
    H.contours = contours;
    const greenPlane = (x, y) => {
      let h = H.elev.greenE + greenLift - (slopePct / 100) * ((x - G0.x) * slDir.x + (y - G0.y) * slDir.y);
      const t = contours.tier;
      if (t) { const u = (x - G0.x) * t.dx + (y - G0.y) * t.dy - t.off; h += t.h * U.smooth(-t.w, t.w, u); }
      for (const b of contours.bumps) { const d2 = (x - b.x) ** 2 + (y - b.y) ** 2; h += b.amp * Math.exp(-d2 / (2 * b.s * b.s)); }
      return h;
    };

    // raw (un-cached) terrain height
    // fairway cross-slopes that change along the hole (% grade, + = falls to the right)
    const crossVals = []; for (let k = 0; k < 8; k++) crossVals.push((dr() < 0.5 ? -1 : 1) * (1.2 + dr() * 2.6));
    const crossAt = (s) => { const f = Math.max(0, s - 60) / 110, k = Math.floor(f); const a = crossVals[Math.min(k, 7)], b = crossVals[Math.min(k + 1, 7)]; return U.lerp(a, b, U.smooth(0, 1, f - k)) * U.smooth(30, 90, s); };
    const signedOff = (x, y, s) => { const c0 = at(s), n0 = nrm(s); return (x - c0.x) * n0.x + (y - c0.y) * n0.y; };
    function rawHeight(x, y, s, d) {
      let h = profile(s);
      const so = signedOff(x, y, s), lim = H.w / 2 + H.roughW + 10;
      h -= (crossAt(s) / 100) * U.clamp(so, -lim, lim);
      const edge = H.w / 2 + H.roughW * 0.5;
      h += frameAmp * U.smooth(edge, edge + 30, d);
      const fwW = 1 - U.smooth(H.w / 2 - 2, H.w / 2 + 8, d);
      // designed holes: the landforms carry the shape, so the random noise is only a soft texture under them
      h += noise(x, y) * undAmp * (1 - 0.2 * fwW) * (H.landforms ? 0.55 : 1);
      const dG = Math.hypot(x - H.green.x, y - H.green.y);
      if (H.landforms) {
        const dT0 = Math.hypot(x, y), eG = dG - H.greenRAt(x, y);
        h += AR.landHeight(H.landforms, x, y, s, so) * U.smooth(3, 14, eG) * U.smooth(8, 22, dT0);
      }
      // v34 fantasy: raised blocks with cliff sides (rock platforms, mesas, sky islands) and raised landing pads
      if (FX) {
        for (const pl of FX.plateaus) { const sd = ellSD(pl, x, y); if (sd < pl.edge + 0.5) h += pl.dh * (1 - U.smooth(-pl.edge, 0, sd)); }
        for (const pd of FX.pads) if (pd.dh) { const sd = ellSD(pd, x, y); if (sd < pd.edge + 0.5) h += pd.dh * (1 - U.smooth(0, pd.edge, sd)); }
      }
      // tee box
      const dT = Math.hypot(x, y);
      h = U.lerp(h, teeE + teeLift, 1 - U.smooth(6, 16, dT));
      // green complex
      if (H.greenF) {
        const Rd = H.greenRAt(x, y), dOut = dG - Rd, CP = H.complex;
        if (dOut < CP.bank + 14) {
          let lx = x - H.green.x, ly = y - H.green.y;
          if (dOut > 0) { const f = Rd / (dG || 1); lx *= f; ly *= f; }          // outside: hold the edge height, then the surround
          const ax = H.green.ax, ay = H.green.ay, u = lx * ax.x + ly * ax.y, v = lx * ay.x + ly * ay.y;
          let gh = H.elev.greenE + greenLift + (CP.lift || 0) + AR.greenHeight(H.greenF, u, v, -dOut, H.green.r, lx, ly);
          if (dOut > 0) gh += AR.surroundHeight(CP, dOut, (x - H.green.x) / (dG || 1), (y - H.green.y) / (dG || 1), fwd.x, fwd.y);
          h = U.lerp(h, gh, 1 - U.smooth(CP.bank + 2, CP.bank + 13, dOut));
        }
      } else h = U.lerp(h, greenPlane(x, y), 1 - U.smooth(H.green.r + 1.5, H.green.r + 11, dG));
      // landmark terrain: hollows and mounds (kept off the putting surface)
      for (const b of H.bumps) {
        const dx = x - b.x, dy = y - b.y, u = (dx * b.n.x + dy * b.n.y) / b.rx, v = (dx * b.t.x + dy * b.t.y) / b.ry;
        const q2 = u * u + v * v;
        if (q2 < 6) h += b.h * Math.exp(-q2 * 1.6) * U.smooth(H.green.r - 0.5, H.green.r + 2, dG);
      }
      // ocean cliffs: the land falls away beyond a ragged cliff edge (coves and headlands)
      for (const sea of H.seas) {
        if (s < sea.s0 - 40 || s > sea.s1 + 40) continue;
        const so2 = signedOff(x, y, s) * sea.side, e = H.seaEdge(sea, s);
        const dropH = sea.drop * (0.75 + 0.35 * Math.sin(s * 0.11 + sea.ph * 2));
        const face = U.smooth(e - 0.5, e + 3.5, so2) + 0.15 * U.smooth(e + 3.5, e + 14, so2);   // steep face, then rock shelf
        h -= dropH * face * U.smooth(sea.s0 - 40, sea.s0, s) * (1 - U.smooth(sea.s1, sea.s1 + 40, s));
      }
      // bunkers: bowls with a slight lip
      const gk = U.smooth(0.2, 1.5, dG - H.greenRAt(x, y)); // bunkers never dig into the putting surface
      for (const b of H.bunkers) {
        if (b.carve) {        // designed bunker: sand floor, flashed or revetted face, raised turf lip
          const gk2 = b.inGreen ? 1 : gk;
          if (gk2 <= 0 || x < b.bb[0] - 4 || x > b.bb[2] + 4 || y < b.bb[1] - 4 || y > b.bb[3] + 4) continue;
          const C = b.carve, sd = sdOf(b, x, y);
          if (sd > C.lipW + 0.3) continue;
          const vx = x - b.sx, vy = y - b.sy, vl = Math.hypot(vx, vy) || 1, along = (vx * C.fx + vy * C.fy), fw = Math.max(0, along / vl);
          const lipE = C.lip * (0.45 + 0.55 * fw);
          if (sd < 0) {
            let dd = C.D * U.smooth(0, C.faceW * (1 + 0.8 * fw), -sd);
            dd = Math.max(dd * 0.25, dd - C.D * 0.22 * U.clamp(along / (b.rx0 + 1.5), -1, 1));   // floor rises towards the face
            h += (lipE * (1 - U.smooth(0, 0.7, -sd)) - dd) * gk2;
          } else h += lipE * (1 - U.smooth(0, C.lipW, sd)) * gk2;
          continue;
        }
        const q = ellipseQ({ x, y }, b);
        if (q < 1.35 && gk > 0) {
          h += 0.12 * U.smooth(1.35, 1.05, q) * (q > 1 ? 1 : 0) * gk;
          if (q < 1) h -= 0.5 * Math.pow(1 - q * q, 0.6) * gk;
        }
      }
      // v34 fantasy: ravines carved after everything else (tees and greens stay solid ground, with sheer drops beside
      // them), then natural land bridges standing up out of them at the height of their two ends
      if (FX && !H._noChasm) {
        for (const C of FX.chasms) {
          const sd = ellSD(C, x, y); if (sd > 0.6) continue;
          let keep = Math.max(1 - U.smooth(9, 15, Math.hypot(x, y)), 1 - U.smooth(2.6, 4.6, H.greenEdgeD(x, y)));
          for (const pd of FX.pads) if (pd.dh) keep = Math.max(keep, 1 - U.smooth(0.2, 1.4, ellSD(pd, x, y)));   // floating platforms stand in the void
          if (keep >= 1) continue;
          if (C.floorZ == null) C.floorZ = profile(C.s) - C.depth;
          const target = U.lerp(C.floorZ, h, U.smooth(-C.edge, 0.6, sd));
          h = U.lerp(Math.min(h, target), h, keep);
        }
        for (const sp of FX.spans) {
          const q = segSD(sp, x, y); if (q.d > 1.4) continue;
          if (sp.za == null) {
            H._noChasm = true;
            try { const na = nearestOnPoly(sp.ax, sp.ay, pts, cum), nb = nearestOnPoly(sp.bx, sp.by, pts, cum); sp.za = rawHeight(sp.ax, sp.ay, na.s, na.d); sp.zb = rawHeight(sp.bx, sp.by, nb.s, nb.d); }
            finally { H._noChasm = false; }
          }
          const half = sp.w / 2, z = U.lerp(sp.za, sp.zb, U.smooth(0, 1, q.t)) + sp.lift * Math.sin(Math.PI * q.t);
          const crown = 0.18 * (1 - Math.min(1, ((q.d + half) / half) ** 2));
          const k = 1 - U.smooth(-0.3, 1.2, q.d);
          if (k > 0) h = Math.max(h, U.lerp(h, z + crown, k));
        }
      }
      return h;
    }
    H.profile = profile;

    // water levels (set before carving)
    for (const w of H.water) {
      const nc = nearestOnPoly(w.x, w.y, pts, cum);
      w.level = rawHeight(w.x, w.y, nc.s, nc.d) - 0.7;
      if (w.designed) for (let i = 0; i < w.poly.length; i += 6) { const q = offsetPoly([w.poly[(i + w.poly.length - 1) % w.poly.length], w.poly[i], w.poly[(i + 1) % w.poly.length]], 1)[1], nn = nearestOnPoly(q.x, q.y, pts, cum); w.level = Math.min(w.level, rawHeight(q.x, q.y, nn.s, nn.d) - 0.35); }
      for (const a of [0, 1.5, 3, 4.5]) { // keep the surface below the surrounding bank
        const px = w.x + Math.cos(a) * w.rx * 0.9, py = w.y + Math.sin(a) * w.ry * 0.9;
        const nn = nearestOnPoly(px, py, pts, cum);
        w.level = Math.min(w.level, rawHeight(px, py, nn.s, nn.d) - 0.35);
      }
    }

    for (const w of H.water) if (w.island || w.islandLevel) w.level = Math.min(w.level, H.elev.greenE + greenLift - 1.2);

    // ---- grids ----------------------------------------------------------------
    const pad = H.w / 2 + H.roughW + H.deepW + 40;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) { minX = Math.min(minX, p.x - pad); maxX = Math.max(maxX, p.x + pad); minY = Math.min(minY, p.y - pad); maxY = Math.max(maxY, p.y + pad); }
    minY -= 30; maxY += 20;
    const nx = Math.ceil((maxX - minX) / GRID) + 1, ny = Math.ceil((maxY - minY) / GRID) + 1;
    H.grid = { minX, minY, nx, ny, step: GRID, maxX: minX + (nx - 1) * GRID, maxY: minY + (ny - 1) * GRID };

    // one height function for everything (coarse grid, fine patches, editor previews): terrain + water carving
    const cellH = (x, y, nc) => {
      nc = nc || nearestOnPoly(x, y, pts, cum);
      let h = rawHeight(x, y, nc.s, nc.d);
      const onSpan = FX && ((FX.spans.length && H.onSpan(x, y)) || FX.pads.some((pd) => pd.dh && ellSD(pd, x, y) < 1.4));   // bridges and raised platforms stand above the water
      for (const w of H.water) {
        if (onSpan && (w.chasm || !w.sea)) continue;   // a land bridge stands above the water
        const q = ellipseQ({ x, y }, w);
        if (w.island && q < 1.45) {   // island bank follows the green's own outline
          const eG = H.greenEdgeD(x, y), m = w.margin ?? (w.inner - H.green.r);
          const bed = w.level - 1.0;
          const inWater = U.smooth(m - 1.2, m + 2.0, eG) * (1 - U.smooth(1, 1.45, q));
          h = U.lerp(h, Math.min(h, bed), inWater);
          continue;
        }
        if (q < 1.45) {
          const keep = 1 - U.smooth(2.5, 6, H.greenEdgeD(x, y)); // never carve the green
          if (keep >= 1) continue;
          const bank = U.lerp(w.level - 1.0, h, Math.max(keep, U.smooth(0.85, 1.45, q)));
          h = Math.min(h, q < 1 ? Math.min(bank, w.level - 0.25 - 0.8 * (1 - q)) : bank);
        }
      }
      return h;
    };
    H.cellH = cellH;
    // signed distance to the shaped fairway (pieces), with collars of first cut round sand and water
    const waterSD = (w, x, y) => (w.poly ? sdOf(w, x, y) : (ellipseQ({ x, y }, w) - 1) * Math.min(w.rx, w.ry));
    const fwSD = (x, y, s) => {
      const c0 = at(s), n0 = nrm(s), lat = (x - c0.x) * n0.x + (y - c0.y) * n0.y;
      let sd = AR.fairwaySD(H.fwPieces, s, lat);
      if (FX) { for (const pd of FX.pads) sd = Math.min(sd, ellSD(pd, x, y)); for (const sp of FX.spans) sd = Math.min(sd, segSD(sp, x, y).d + 0.6); }
      if (sd < 6) {
        for (const b of H.bunkers) { if (x < b.bb[0] - 4 || x > b.bb[2] + 4 || y < b.bb[1] - 4 || y > b.bb[3] + 4) continue; sd = Math.max(sd, 1.3 - sdOf(b, x, y)); }
        for (const w of H.water) if (!w.sea && !((w.chasm || FX) && (H.onSpan(x, y) || (FX && FX.pads.some((pd) => pd.dh && ellSD(pd, x, y) < 0.5))))) sd = Math.max(sd, 2.2 - waterSD(w, x, y));
      }
      return sd;
    };
    if (!opts.light) {
      const hg = new Float32Array(nx * ny), dc = new Float32Array(nx * ny), df = new Float32Array(nx * ny);
      const rg = D ? new Float32Array(nx * ny) : null;
      for (let j = 0; j < ny; j++) {
        const y = minY + j * GRID;
        for (let i = 0; i < nx; i++) {
          const x = minX + i * GRID;
          const nc = nearestOnPoly(x, y, pts, cum);
          const k = j * nx + i;
          hg[k] = cellH(x, y, nc); dc[k] = nc.d;
          let sdF = 1e4;
          if (H.fwPieces) { sdF = fwSD(x, y, nc.s); df[k] = H.w / 2 + sdF; }
          else if (H.fwPoly && H.fwPoly.length) { let sd = Infinity; for (const fp of H.fwPoly) sd = Math.min(sd, polySD(x, y, fp)); df[k] = H.w / 2 + sd; sdF = sd; }
          else df[k] = H.fwPts ? nearestOnPoly(x, y, H.fwPts, null).d : 1e4;
          if (FX && !H.fwPieces && (FX.pads.length || FX.spans.length)) {   // v34: landing pads and land bridges are fairway on any hole
            let e = 1e4; for (const pd of FX.pads) e = Math.min(e, ellSD(pd, x, y)); for (const sp of FX.spans) e = Math.min(e, segSD(sp, x, y).d + 0.6);
            if (e < 1e4) { df[k] = Math.min(df[k], H.w / 2 + e); sdF = Math.min(sdF, e); }
          }
          if (rg) {
            // rough: a band round the fairway, a walking corridor tee -> green, the green surrounds and the tee
            const eG = H.greenEdgeD(x, y);
            rg[k] = Math.min(sdF - H.roughW, nc.d - (H.w * 0.3 + H.roughW * 0.45), eG - (H.roughW * 0.6 + 6), Math.hypot(x, y) - 13);
          }
        }
      }
      H.hGrid = hg; H.dGrid = dc; H.fGrid = df; H.rGrid = rg;
      // ---- fine height patches (0.5 yd) round the green complex and every bunker: real contours, faces & lips
      const boxes = [];
      { let m = 0; for (let i = 0; i < 180; i++) m = Math.max(m, H.green.table ? H.green.table[i] : H.green.r * 1.3); const R = m + 13; boxes.push([H.green.x - R, H.green.y - R, H.green.x + R, H.green.y + R]); }
      for (const b of H.bunkers) if (b.bb) boxes.push([b.bb[0] - 3.5, b.bb[1] - 3.5, b.bb[2] + 3.5, b.bb[3] + 3.5]);
      for (let merged = true; merged;) {
        merged = false;
        for (let a = 0; a < boxes.length && !merged; a++) for (let b = a + 1; b < boxes.length; b++) {
          const A = boxes[a], B = boxes[b];
          if (A[0] <= B[2] + 3 && B[0] <= A[2] + 3 && A[1] <= B[3] + 3 && B[1] <= A[3] + 3) { boxes[a] = [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[2], B[2]), Math.max(A[3], B[3])]; boxes.splice(b, 1); merged = true; break; }
        }
      }
      const SUB = 3;
      H.patches = [];
      for (const bx of boxes) {
        const i0 = U.clamp(Math.floor((bx[0] - minX) / GRID), 1, nx - 2), i1 = U.clamp(Math.ceil((bx[2] - minX) / GRID), 1, nx - 2);
        const j0 = U.clamp(Math.floor((bx[1] - minY) / GRID), 1, ny - 2), j1 = U.clamp(Math.ceil((bx[3] - minY) / GRID), 1, ny - 2);
        if (i1 - i0 < 2 || j1 - j0 < 2) continue;
        const pnx = (i1 - i0) * SUB + 1, pny = (j1 - j0) * SUB + 1, ph = new Float32Array(pnx * pny), st = GRID / SUB;
        for (let q = 0; q < pny; q++) for (let p = 0; p < pnx; p++) {
          const x = minX + i0 * GRID + p * st, y = minY + j0 * GRID + q * st;
          const edgeX = p === 0 || p === pnx - 1, edgeY = q === 0 || q === pny - 1;
          let h;
          if (edgeX || edgeY) {   // border: exactly the coarse mesh's edge (crack-free seams, same physics both sides)
            const ci = i0 + p / SUB, cj = j0 + q / SUB;
            if (edgeY) { const a = Math.floor(ci), f = ci - a, jj = j0 + (q ? j1 - j0 : 0); h = U.lerp(hg[jj * nx + a], hg[jj * nx + Math.min(a + 1, nx - 1)], f); }
            else { const b2 = Math.floor(cj), f = cj - b2, ii = i0 + (p ? i1 - i0 : 0); h = U.lerp(hg[b2 * nx + ii], hg[Math.min(b2 + 1, ny - 1) * nx + ii], f); }
          } else h = cellH(x, y);
          ph[q * pnx + p] = h;
        }
        H.patches.push({ i0, i1, j0, j1, x0: minX + i0 * GRID, y0: minY + j0 * GRID, x1: minX + i1 * GRID, y1: minY + j1 * GRID, nx: pnx, ny: pny, step: st, h: ph });
      }
    }

    const bil = (arr, x, y) => {
      const g = H.grid;
      let fx = (x - g.minX) / g.step, fy = (y - g.minY) / g.step;
      const mx = g.nx - 1.001, my = g.ny - 1.001;
      fx = fx < 0 ? 0 : fx > mx ? mx : fx; fy = fy < 0 ? 0 : fy > my ? my : fy;   // (inlined clamp/lerp: this runs per pixel and per physics step)
      const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
      const k = j * g.nx + i, a = arr[k], b = arr[k + 1], c = arr[k + g.nx], d = arr[k + g.nx + 1];
      const top = a + (b - a) * tx, bot = c + (d - c) * tx;
      return top + (bot - top) * ty;
    };
    const patchAt = (x, y) => {
      if (H.patches) for (const P of H.patches) if (x >= P.x0 && x <= P.x1 && y >= P.y0 && y <= P.y1) return P;
      return null;
    };
    H.patchAt = patchAt;
    const pbil = (P, x, y) => {
      let fx = (x - P.x0) / P.step, fy = (y - P.y0) / P.step;
      fx = U.clamp(fx, 0, P.nx - 1.001); fy = U.clamp(fy, 0, P.ny - 1.001);
      const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, k = j * P.nx + i, a = P.h;
      return U.lerp(U.lerp(a[k], a[k + 1], tx), U.lerp(a[k + P.nx], a[k + P.nx + 1], tx), ty);
    };

    H.heightAt = (x, y) => { const P = patchAt(x, y); return P ? pbil(P, x, y) : bil(H.hGrid, x, y); };
    H.normalAt = (x, y) => {
      const e = patchAt(x, y) ? 0.5 : 0.75;
      const hx = (H.heightAt(x + e, y) - H.heightAt(x - e, y)) / (2 * e);
      const hy = (H.heightAt(x, y + e) - H.heightAt(x, y - e)) / (2 * e);
      const l = Math.hypot(hx, hy, 1);
      return { x: -hx / l, y: -hy / l, z: 1 / l };
    };
    const edgeN = makeNoise(course.seed * 97 + index * 5);
    H.edgeWave = (x, y) => edgeN(x * 3, y * 3);           // ~-0.6..0.6, wavelength ~5-25 yds
    H.waterAt = (x, y) => {
      const dG = Math.hypot(x - H.green.x, y - H.green.y);
      if (dG <= H.greenRAt(x, y) + 2.5) return null; // greens & fringes are always dry land
      if (H.onSpan && H.onSpan(x, y)) return null;      // v34: walking a land bridge over a chasm
      if (H.fx && H.fx.pads.length) for (const pd of H.fx.pads) if (pd.dh && ellSD(pd, x, y) < 0.3) return null;   // v34: standing on a platform
      for (const w of H.water) if (ellipseQ({ x, y }, w) < 1 && (!w.island || dG - H.greenRAt(x, y) > (w.margin ?? (w.inner - H.green.r)))) return w;
      return null;
    };
    H.surfaceAt = (x, y) => {
      const dG = Math.hypot(x - H.green.x, y - H.green.y);
      const gR = dG < H.green.r * 2.6 + 3 ? H.greenRAt(x, y) : H.green.r;
      if (H.design && H.design.greenBunker) for (const b of H.bunkers) if (b.inGreen && ellipseQ({ x, y }, b) < 1) return "bunker";
      if (dG <= gR) return "green";
      if (Math.abs(x) < 5 && y > -4 && y < 4) return "tee";
      if (H.waterAt(x, y)) return "water";
      if (dG <= gR + 2.5) return "fringe";
      for (const b of H.bunkers) if (ellipseQ({ x, y }, b) < 1) return "bunker";
      const dfw = H.fGrid ? bil(H.fGrid, x, y) : 1e4;
      const wv = H.edgeWave(x, y);                     // natural, wavy mowing lines
      if (H.rGrid) {        // designed hole: every boundary comes from the shaped grids (painted from the same data)
        if (dfw <= H.w / 2) return "fairway";
        if (dfw <= H.w / 2 + H.cutW) return "firstCut";
        const rv = bil(H.rGrid, x, y) - H.roughW * 0.22 * wv;
        if (rv <= 0) return "rough";
        if (rv <= H.deepW * 0.55 || bil(H.dGrid, x, y) <= H.w / 2 + H.roughW + H.deepW * (1 + 0.15 * wv)) return "deep";
        return "oob";
      }
      const fwHalf = H.w / 2 * (1 + (H.fwPoly ? 0.03 : 0.22) * wv);
      if (dfw <= fwHalf) return "fairway";
      const dc = bil(H.dGrid, x, y);
      if (dfw <= fwHalf + H.cutW || (!H.fwPts && !H.fwPoly && dc <= H.w / 2 + H.cutW && dc > H.w / 2)) return "firstCut";
      if (dc <= H.w / 2 + H.roughW * (1 + 0.25 * wv)) return "rough";
      if (dc <= H.w / 2 + H.roughW + H.deepW * (1 + 0.15 * wv)) return "deep";
      return "oob";
    };
    H.ellipseQ = ellipseQ;
    // signed distances the renderer paints from (identical to the classification above)
    H.sdFairway = (x, y) => (H.fGrid ? bil(H.fGrid, x, y) - H.w / 2 : 1e4);
    H.sdRough = (x, y) => (H.rGrid ? bil(H.rGrid, x, y) - H.roughW * 0.22 * H.edgeWave(x, y) : 1e4);

    // edge trees (only in deep rough), then tree bases
    const every = course.theme.treeEvery;
    if (every && course.theme.trees !== "none" && !opts.light) {
      // trees grow in groves with open gaps (views, wind corridors), thicker on the outside of bends
      // and framing the green — not a picket fence every N yards
      const grove = makeNoise(course.seed * 211 + index * 19);
      for (const side of [-1, 1]) {
        let s = 25 + rng() * every;
        while (s < total + 25) {
          const c = at(s), n = nrm(s);
          const g = grove(c.x * 1.6 + side * 40, c.y * 1.6) + (H.arch && H.arch.turn && side === -H.arch.turn && Math.abs(s - H.arch.land) < 70 ? 0.25 : 0) + (s > total - 40 ? 0.15 : 0);
          if (!H.design || g > -0.12) {
            const off = side * (H.w / 2 + H.roughW + 3 + rng() * (H.deepW - 5));
            const p = { x: c.x + n.x * off, y: c.y + n.y * off };
            if (H.surfaceAt(p.x, p.y) === "deep") H.trees.push(makeTree(p.x, p.y));
          }
          s += every * (H.design ? 0.35 + rng() * 0.8 : 0.5 + rng());
        }
      }
    }
    // nothing grows on a playing surface: clear trees (except named specimen trees) off greens, tees, fairways, sand, water
    const BAD = { green: 1, fringe: 1, tee: 1, fairway: 1, firstCut: 1, bunker: 1, water: 1 };
    const clearOf = (x, y, pad) => { if (H.greenEdgeD && H.greenEdgeD(x, y) < pad) return false; if (BAD[H.surfaceAt(x, y)] || H.waterAt(x, y)) return false; return true; };
    if (!opts.light && H.surfaceAt && H.grid) H.trees = H.trees.filter((t) => t.specimen || clearOf(t.x, t.y, 4 + (t.r || 3) * 0.5));
    // v34: keep trees off rock features, out of ravines and off land bridges
    if (H.fx) H.trees = H.trees.filter((t) => !H.onSpan(t.x, t.y) && !H.fx.spires.some((sp) => Math.hypot(t.x - sp.x, t.y - sp.y) < sp.r + (t.r || 3) + 2) && !H.fx.chasms.some((c) => ellSD(c, t.x, t.y) < 2) && !H.fx.arches.some((a) => Math.hypot(t.x - a.x, t.y - a.y) < a.span / 2 + 6));
    if (!opts.light) for (const tr of H.trees) tr.base = H.heightAt(tr.x, tr.y);
    // crowns sit higher (lifted canopies): you can punch out under most broadleaf trees.
    // lo = fraction of the height where the leaves start — matches the lifted render in scene.js
    const LO = { oak: 0.55, round: 0.55, maple: 0.55, birch: 0.6, magnolia: 0.27, pine: course.theme && course.theme.loblolly ? 0.6 : 0.36, palm: 0.72, cactus: 0 };
    for (const tr of H.trees) if (LO[tr.kind] != null) tr.lo = LO[tr.kind];
    // spatial hash for tree collisions (8-yard cells)
    const cells = new Map(); let treeTop = -Infinity;
    for (const tr of H.trees) {
      treeTop = Math.max(treeTop, (tr.base || 0) + tr.h);
      const r = Math.ceil(tr.r / 8);
      const cx = Math.floor(tr.x / 8), cy = Math.floor(tr.y / 8);
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const k = (cx + i) + "," + (cy + j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(tr); }
    }
    const EMPTY = [];
    H.treeTop = treeTop;
    H.treesNear = (x, y) => cells.get(Math.floor(x / 8) + "," + Math.floor(y / 8)) || EMPTY;
    if (H.fx && !opts.light) {   // v34: rock pillars and arches stand on the real ground
      for (const sl of H.fx.solids) {
        if (sl.kind === "cyl") { sl.base = H.heightAt(sl.x, sl.y) - 1; sl.top = sl.base + 1 + sl.h; }
        else if (sl.rel && !sl.done) {
          const a = sl.src; if (!a.zBase) { let zb = Infinity; for (const p of [a.pts[0], a.pts[a.pts.length - 1]]) zb = Math.min(zb, H.heightAt(p.x, p.y)); a.zBase = zb - 0.6; }
          for (const p of [sl.a, sl.b]) if (p.zw == null) p.zw = a.zBase + p.z;
          sl.done = true;
        }
      }
      H.solids = H.fx.solids;
    }
    if (H.crowdPending) {
      const { hi, cr } = H.crowdPending; delete H.crowdPending;
      const lowQ = H.crowdLow, rows = hi ? 6 : lowQ ? 2 : 3, gap = hi ? 0.78 : lowQ ? 2.6 : 1.6;   // ~2x the old gallery
      const okSpot = (x, y) => {
        const s2 = H.surfaceAt(x, y); if (s2 !== "deep" && s2 !== "oob") return false;
        for (const tr of H.treesNear(x, y)) if (Math.hypot(x - tr.x, y - tr.y) < Math.max(1.2, tr.r * 0.5)) return false;
        return true;
      };
      // fans face the action: toward the green when close to it, otherwise toward the fairway centreline
      const add = (x, y, ground, face, seat) => {
        let f = face;
        if (f == null) { const gx = H.green.x - x, gy = H.green.y - y; if (Math.hypot(gx, gy) < H.green.r + 40) f = Math.atan2(gx, gy); else { const s0 = H.sAt ? H.sAt(x, y) : null; const c1 = s0 != null ? at(s0) : H.green; f = Math.atan2(c1.x - x, c1.y - y); } }
        H.crowd.push({ x, y, r: 0.3, h: (seat ? 1.0 : 1.6) + cr() * 0.25, v: cr(), base: ground ?? H.heightAt(x, y), face: f + (cr() - 0.5) * 0.5, seat: !!seat });
      };
      for (const side of [-1, 1]) for (let s = total * (hi ? 0.4 : 0.55); s < total + 6; s += gap) {
        const c0 = at(s), n0 = nrm(s), base = H.w / 2 + H.roughW + 5;
        for (let r = 0; r < rows; r++) {
          if (cr() < 0.12) continue;
          const off = side * (base + r * 0.95 + cr() * 0.4), ds = (cr() - 0.5) * gap * 0.6;
          const t0 = tan(s), x = c0.x + n0.x * off + t0.x * ds, y = c0.y + n0.y * off + t0.y * ds;
          if (okSpot(x, y)) add(x, y, null, Math.atan2(-n0.x * side, -n0.y * side));
        }
      }
      // around the back of the green
      const g = H.green, tb = tan(total), R0 = g.r + 16;
      for (let r = 0; r < rows; r++) for (let a2 = -1.25; a2 <= 1.25; a2 += (gap / (R0 + r))) {
        const ca = Math.cos(a2), sa = Math.sin(a2), dx = tb.x * ca - tb.y * sa, dy = tb.x * sa + tb.y * ca;
        const x = g.x + dx * (R0 + r * 0.95), y = g.y + dy * (R0 + r * 0.95);
        if (okSpot(x, y) && cr() > 0.1) add(x, y);
      }
      // grandstands: 3-4 round every green, never in front (the line of play), never on water, sand,
      // greens, fairways or tees, out of the trees and on reasonably level ground
      const D2 = 9, STEPS = 6;
      const clearGround = (x, y) => { const s2 = H.surfaceAt(x, y); return (s2 === "deep" || s2 === "oob" || s2 === "rough") && !H.waterAt(x, y); };
      const treeFree = (x, y) => !H.treesNear(x, y).some((tr) => Math.hypot(x - tr.x, y - tr.y) < 3 + tr.r * 0.4);
      const stands = [];
      // big stands first; if the ground won't take 3, try smaller ones further out
      for (const [W2, dists, maxTilt] of [[30, [g.r + 24, g.r + 31, g.r + 40], 2.6], [20, [g.r + 22, g.r + 30, g.r + 40, g.r + 50], 3.4], [14, [g.r + 20, g.r + 28, g.r + 38, g.r + 50, g.r + 60], 4]])
      for (const ang of [0, 0.8, -0.8, 1.55, -1.55, 0.4, -0.4, 1.2, -1.2, 1.9, -1.9, 2.2, -2.2]) {
        if (stands.length >= 4 || (W2 < 30 && stands.length >= 3)) break;
        for (const dist of dists) {
          const ca = Math.cos(ang), sa = Math.sin(ang), ux = tb.x * ca - tb.y * sa, uy = tb.x * sa + tb.y * ca;
          const cx = g.x + ux * dist, cy = g.y + uy * dist, side2 = { x: -uy, y: ux };
          if (stands.some((s) => Math.hypot(s.x - cx, s.y - cy) < (W2 + s.w) / 2 + 6)) continue;
          // footprint check: corners, edges and middle
          let ok = true, lo = Infinity, hiZ = -Infinity;
          for (const fw of [-0.5, -0.25, 0, 0.25, 0.5]) for (const fd of [-0.5, 0, 0.5]) {
            const x = cx + side2.x * fw * W2 + ux * fd * D2, y = cy + side2.y * fw * W2 + uy * fd * D2;
            if (!clearGround(x, y) || !treeFree(x, y)) { ok = false; break; }
            const z = H.heightAt(x, y); lo = Math.min(lo, z); hiZ = Math.max(hiZ, z);
          }
          if (!ok || hiZ - lo > maxTilt) continue;
          // keep the green's front and the next tee shot clear: no stand between tee and green
          const toTee = { x: (H.tee ? H.tee.x : 0) - g.x, y: (H.tee ? H.tee.y : 0) - g.y }, tl = Math.hypot(toTee.x, toTee.y) || 1;
          if ((ux * toTee.x + uy * toTee.y) / tl > 0.35) continue;
          const st = { x: cx, y: cy, u: { x: -ux, y: -uy }, w: W2, d: D2, steps: STEPS, stepH: 0.55, base: lo };
          stands.push(st); H.stands.push(st);
          const fill = hi ? 0.97 : lowQ ? 0.55 : 0.92, face = Math.atan2(-ux, -uy);
          for (let k = 0; k < st.steps; k++) for (let w2 = -st.w / 2 + 0.6; w2 < st.w / 2; w2 += 0.72) {
            if (cr() > fill) continue;
            const back = -st.d / 2 + (k + 0.5) * (st.d / st.steps);   // front row nearest the green
            const x = cx - st.u.x * back + side2.x * w2, y = cy - st.u.y * back + side2.y * w2;
            add(x, y, st.base + (k + 1) * st.stepH, face, true);
          }
          break;
        }
      }
      // spatial hash (rebuilt if spectators move, e.g. crowding round a ball)
      let cc = null, sig = "";
      H.crowdNear = (x, y) => {
        const s0 = H.crowd.length ? H.crowd[0].x + H.crowd[H.crowd.length - 1].y + (H._crowdMoves || 0) : 0;
        if (!cc || sig !== s0) { cc = new Map(); sig = s0; for (const p of H.crowd) { const k = Math.floor(p.x / 4) + "," + Math.floor(p.y / 4); if (!cc.has(k)) cc.set(k, []); cc.get(k).push(p); } }
        return cc.get(Math.floor(x / 4) + "," + Math.floor(y / 4)) || EMPTY;
      };
    }
    // shrubs/bushes: soft obstacles near the ground (4-yard cells)
    const sCells = new Map();
    for (const sh of H.shrubs || []) {
      if (!opts.light && sh.base == null) sh.base = H.heightAt(sh.x, sh.y);
      const k = Math.floor(sh.x / 4) + "," + Math.floor(sh.y / 4);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const kk = (Math.floor(sh.x / 4) + i) + "," + (Math.floor(sh.y / 4) + j); if (!sCells.has(kk)) sCells.set(kk, []); sCells.get(kk).push(sh); }
      void k;
    }
    H.shrubsNear = (x, y) => sCells.get(Math.floor(x / 4) + "," + Math.floor(y / 4)) || EMPTY;

    // decorative scenery outside the playing corridor (no collisions)
    H.decor = [];
    if (!opts.light) {
      const outer = H.w / 2 + H.roughW + H.deepW;
      const dens = course.theme.trees === "none" ? 0 : 1;
      if (dens) for (const side of [-1, 1]) for (let s = -60; s < total + 90; s += 3 + rng() * 4) {
        const c = at(s), n = nrm(s);
        const off = side * (outer + 3 + rng() * 60);
        const t = makeTree(c.x + n.x * off, c.y + n.y * off); t.base = H.heightAt(t.x, t.y); H.decor.push(t);
      }
      // shrubbery: along the edges of play, around the tee and behind the green
      const okShrub = (x, y) => { const s = H.surfaceAt(x, y); return (s === "rough" || s === "deep" || s === "oob") && Math.hypot(x, y) > 8; };
      const se = course.theme.shrubEvery || 0;
      if (se) for (const side of [-1, 1]) for (let s = 10; s < total + 20; s += se * (0.6 + rng() * 0.8)) {
        const c = at(s), n = nrm(s), off = side * (H.w / 2 + H.roughW * (0.7 + rng() * 0.6) + rng() * 10);
        const bx = c.x + n.x * off, by = c.y + n.y * off, cnt = 1 + Math.floor(rng() * 3);
        for (let k = 0; k < cnt; k++) { const x = bx + (rng() - 0.5) * 4, y = by + (rng() - 0.5) * 4; if (okShrub(x, y)) H.shrubs.push(makeShrub(x, y, false)); }
      }
      if (se) {
        for (let k = 0; k < 14; k++) { const a = Math.PI * (0.15 + rng() * 0.7) * (rng() < 0.5 ? 1 : -1) + Math.PI / 2, r = 10 + rng() * 6; const x = Math.cos(a) * r, y = Math.abs(Math.sin(a)) * r * 0.6 + rng() * 4; if (okShrub(x, y)) H.shrubs.push(makeShrub(x, y, true)); }
        const back = tan(total);
        for (let k = 0; k < 18; k++) { const a = (rng() - 0.5) * 2.2, r = H.green.r + 9 + rng() * 14; const dx = back.x * Math.cos(a) - back.y * Math.sin(a), dy = back.x * Math.sin(a) + back.y * Math.cos(a); const x = H.green.x + dx * r, y = H.green.y + dy * r; if (okShrub(x, y)) H.shrubs.push(makeShrub(x, y, true)); }
      }
      H.shrubs = H.shrubs.filter((sb) => clearOf(sb.x, sb.y, 3));      // azaleas sit on the banks, never on the green
      for (const s of H.shrubs) s.base = H.heightAt(s.x, s.y);
      for (let k = 0; k < 60; k++) { // behind the green
        const c = at(total + 25 + rng() * 70), n = nrm(total);
        const t = makeTree(c.x + n.x * (rng() - 0.5) * 160, c.y + n.y * (rng() - 0.5) * 160);
        if (Math.hypot(t.x - H.green.x, t.y - H.green.y) > H.green.r + 22) { t.base = H.heightAt(t.x, t.y); H.decor.push(t); }
      }
      // v34: on the fantasy islands, scenery trees stay on dry land inside the terrain (never on the sea, in a ravine or on a rock)
      if (course.fantasy && H.grid) {
        const g = H.grid;
        H.decor = H.decor.filter((t) => t.x > g.minX + 3 && t.x < g.maxX - 3 && t.y > g.minY + 3 && t.y < g.maxY - 3 && !H.waterAt(t.x, t.y)
          && !(H.fx && (H.fx.chasms.some((c) => ellSD(c, t.x, t.y) < 3) || H.fx.spires.some((sp) => Math.hypot(t.x - sp.x, t.y - sp.y) < sp.r + 4) || H.onSpan(t.x, t.y))));
      }
    }

    // ---- penalty areas: red (lateral, beside the hole) or yellow (across the line of play)
    for (const w of H.water) {
      if (w.island) { w.color = "yellow"; continue; }
      let crosses = false;
      for (let k = 0; k < pts.length; k += 2) if (ellipseQ(pts[k], w) < 1) { crosses = true; break; }
      w.color = crosses ? "yellow" : "red";
    }
    // island holes get a drop zone short of the water, on the line of play
    const isl = H.water.find((w) => w.island);
    if (isl && !opts.light) {
      for (let s = total - isl.ry - 6; s > 10; s -= 2) {
        const p = at(s);
        if (!H.waterAt(p.x, p.y) && H.surfaceAt(p.x, p.y) !== "oob") {
          const z = at(s - 4);
          if (!H.waterAt(z.x, z.y)) { H.dropZone = { x: z.x, y: z.y, r: 2.5 }; break; }
        }
      }
    }
    // stakes: penalty-area stakes around each water body and white OB stakes along the boundary
    H.stakes = [];
    if (!opts.light) {
      for (const w of H.water) {
        if (w.poly) {     // stakes along the real (offset) shoreline
          const ol = offsetPoly(w.poly, 0.6); let acc = 0;
          for (let i = 0; i < ol.length; i++) { const a = ol[i], b = ol[(i + 1) % ol.length]; acc += Math.hypot(b.x - a.x, b.y - a.y); if (acc >= 7) { acc = 0; if (Math.hypot(a.x - H.green.x, a.y - H.green.y) > H.green.r + 3) H.stakes.push({ x: a.x, y: a.y, color: w.color }); } }
          continue;
        }
        const per = Math.PI * (w.rx + w.ry) * 1.12, n = Math.max(6, Math.floor(per / 7));
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2, u = Math.cos(a) * w.rx * 1.12, v = Math.sin(a) * w.ry * 1.12;
          const x = w.x + w.n.x * u + w.t.x * v, y = w.y + w.n.y * u + w.t.y * v;
          if (Math.hypot(x - H.green.x, y - H.green.y) < H.green.r + 3) continue;
          H.stakes.push({ x, y, color: w.color });
        }
      }
      const ob = H.w / 2 + H.roughW + H.deepW;
      for (const side of [-1, 1]) for (let s = 0; s < total + 25; s += 22) {
        const c0 = at(s), n0 = nrm(s);
        H.stakes.push({ x: c0.x + n0.x * ob * side, y: c0.y + n0.y * ob * side, color: "white" });
      }
      for (const st of H.stakes) st.base = H.heightAt(st.x, st.y);
    }

    H.tee = { x: 0, y: 0, z: opts.light ? 0 : H.heightAt(0, 0) };
    return H;
  }

  /** New pin position (within the safe part of the green). */
  /** New pin position: random, but on a puttable part of the green (< ~2.3% grade), like a real pin sheet. */
  /**
   * Cup position. tuck 0 = generous (middle of the green), 1 = Sunday pin (tucked near an edge, ideally
   * over a bunker or water, but always 3.5+ yds onto the green and on a puttable slope).
   */
  function setPin(H, rng = Math.random, tuck = null) {
    let best = null, bestPct = Infinity;
    const ok = [];
    const edgeInfo = (x, y) => {   // distance to the green edge and what's beyond it
      let dMin = 99, haz = 0;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        for (let r = 0.5; r < 30; r += 0.5) {
          const s = H.surfaceAt(x + Math.cos(a) * r, y + Math.sin(a) * r);
          if (s !== "green") { if (r < dMin) { dMin = r; haz = 0; for (let r2 = r; r2 < r + 6; r2 += 1) { const s2 = H.surfaceAt(x + Math.cos(a) * r2, y + Math.sin(a) * r2); if (s2 === "bunker" || H.waterAt(x + Math.cos(a) * r2, y + Math.sin(a) * r2)) { haz = 1; break; } } } break; }
        }
      }
      return { dMin, haz };
    };
    for (let k = 0; k < (tuck == null ? 40 : 60); k++) {
      // sample inside the real outline (lobes, fingers and all), never closer than ~3 yds to the edge
      const a = rng() * Math.PI * 2, Re = H.greenRAt(H.green.x + Math.cos(a), H.green.y + Math.sin(a));
      const rr = Math.sqrt(rng()) * Math.max(0.5, Re - 3) * (tuck == null ? 0.78 : 1);
      const x = H.green.x + Math.cos(a) * rr, y = H.green.y + Math.sin(a) * rr;
      if (H.surfaceAt && H.surfaceAt(x, y) !== "green") continue;
      const n = H.normalAt(x, y), pct = (Math.hypot(n.x, n.y) / n.z) * 100;
      if (pct < 2.3) ok.push({ x, y });
      if (pct < bestPct) { bestPct = pct; best = { x, y }; }
    }
    let p = ok.length ? ok[Math.floor(rng() * ok.length)] : best;
    if (tuck != null && ok.length > 3) {
      // score every legal spot: tucked pins want a short edge distance (and a hazard behind it); easy pins want the middle
      let bs = -Infinity;
      for (const q of ok) {
        const e = edgeInfo(q.x, q.y); if (e.dMin < 3.5) continue;
        const sc = tuck * (-(e.dMin) + e.haz * 4) + (1 - tuck) * e.dMin + rng() * 2.5;
        if (sc > bs) { bs = sc; p = q; }
      }
    }
    H.pin = { x: p.x, y: p.y, z: H.heightAt(p.x, p.y) };
  }

  /** Front/back of green distances along the line from a point. */
  function greenDistances(H, from) {
    const d = Math.hypot(H.green.x - from.x, H.green.y - from.y);
    if (!H.greenRAt || d < 0.5) return { front: Math.max(0, d - H.green.r), center: d, back: d + H.green.r };
    const ux = (from.x - H.green.x) / d, uy = (from.y - H.green.y) / d;
    const rf = H.greenRAt(H.green.x + ux, H.green.y + uy), rb = H.greenRAt(H.green.x - ux, H.green.y - uy);
    return { front: Math.max(0, d - rf), center: d, back: d + rb };
  }

  // ---- tee boxes ----------------------------------------------------------------
  // Full-18 yardages (a 9-hole course plays half). Every hole is scaled by the same
  // factor so the nine add up to the chosen set; layout and hazards scale with it.
  const TEES = {
    tips:     { name: "Tips",     yds18: 7200, color: "#1b1b1b" },
    standard: { name: "Standard", yds18: 6500, color: "#f2f2f2" },
    reds:     { name: "Reds",     yds18: 5800, color: "#d84a3a" },
  };
  const _base = new Map();
  function baseHoles(course) {   // light builds at scale 1 (geometry only, fast)
    if (!_base.has(course)) _base.set(course, course.holes.map((d, i) => buildHole(course, d, i, { light: true, scale: 1 })));
    return _base.get(course);
  }
  /** Scale and per-hole yardages for a course from a tee set. */
  function teePlan(course, tees) {
    const T = TEES[tees] || TEES.tips, base = baseHoles(course);
    const sum = base.reduce((a, H) => a + H.total, 0);
    // a course can set its own tips yardage (real-course tributes); other tee sets keep the same ratios
    const tips18 = course.tipsYds ? course.tipsYds * 18 / course.holes.length : TEES.tips.yds18;
    const total = tips18 * (T.yds18 / TEES.tips.yds18) * course.holes.length / 18;
    const scale = total / sum;
    return { scale, yards: base.map((H) => H.total * scale), total, base };
  }

  /** Inside the painted red/yellow line round a water hazard (the penalty-area margin)? */
  function inPenaltyArea(H, x, y) {
    for (const w of H.water) { const m = w.poly ? { ...w, rx: w.rx0 + 0.6 } : { ...w, rx: w.rx * 1.12, ry: w.ry * 1.12 }; if (ellipseQ({ x, y }, w.poly ? { ...w, S: w.S, poly: offsetPoly(w.poly, 0.6), holes: w.holes } : m) < 1) return w; }
    return null;
  }
  Golf.Course = { inPenaltyArea, ellipseQ, polySD, sdOf, polyShape, smoothPoly, offsetPoly, buildHole, setPin, greenDistances, GRID, FT, TEES, teePlan, baseHoles, outline, wobble };
})();
