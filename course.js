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
    let best = Infinity, bs = 0;
    for (let i = 0; i < pts.length - 1; i++) {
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
  // organic outlines: an ellipse whose radius wobbles with angle (kidney bunkers, irregular ponds)
  function wobble(w, th) { return w ? 1 + w[0] * Math.sin(2 * th + w[1]) + w[2] * Math.sin(3 * th + w[3]) + w[4] * Math.sin(5 * th + w[5]) : 1; }
  // ---- traced (polygon) shapes ----------------------------------------------
  function polySD(px, py, poly) {          // signed distance to a closed polygon (negative inside)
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
      if (R.green) {   // map greens include their outline: pull them in a little round their centre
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
      const s = res(a), c = at(s), n = nrm(s), t = tan(s);
      const pos = { x: c.x + n.x * off, y: c.y + n.y * off };
      if (type === "island" && TR) continue;
      if (type === "island") {
        // water ring around the green: ["island", landMargin, 0, rx, ry]
        const g = H.green, tt = tan(total), nn = nrm(total);
        H.water.push({ x: g.x, y: g.y, rx: p3, ry: p4, n: nn, t: tt, rot: Math.atan2(nn.y, nn.x), sAlong: total, island: true, inner: g.r + 2.5 + a });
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
      if (type === "tree1") { H.trees.push({ x: pos.x, y: pos.y, r: mk[3], h: mk[4], kind: mk[5] || "round", v: 0.5, lo: mk[5] === "pine" ? 0.25 : 0.3 }); continue; }
      H.marks.push({ type, x: pos.x, y: pos.y, rot: Math.atan2(t0.y, t0.x), n: n0, t: t0, s, args: mk.slice(3) });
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
      h += noise(x, y) * undAmp * (1 - 0.2 * fwW);
      // tee box
      const dT = Math.hypot(x, y);
      h = U.lerp(h, teeE + teeLift, 1 - U.smooth(6, 16, dT));
      // green plateau
      const dG = Math.hypot(x - H.green.x, y - H.green.y);
      h = U.lerp(h, greenPlane(x, y), 1 - U.smooth(H.green.r + 1.5, H.green.r + 11, dG));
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
      const gk = U.smooth(H.green.r + 0.5, H.green.r + 3.5, dG); // bunkers never dig into the putting surface
      for (const b of H.bunkers) {
        const q = ellipseQ({ x, y }, b);
        if (q < 1.35 && gk > 0) {
          h += 0.12 * U.smooth(1.35, 1.05, q) * (q > 1 ? 1 : 0) * gk;
          if (q < 1) h -= 0.5 * Math.pow(1 - q * q, 0.6) * gk;
        }
      }
      return h;
    }
    H.profile = profile;

    // water levels (set before carving)
    for (const w of H.water) {
      const nc = nearestOnPoly(w.x, w.y, pts, cum);
      w.level = rawHeight(w.x, w.y, nc.s, nc.d) - 0.7;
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

    if (!opts.light) {
      const hg = new Float32Array(nx * ny), dc = new Float32Array(nx * ny), df = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) {
        const y = minY + j * GRID;
        for (let i = 0; i < nx; i++) {
          const x = minX + i * GRID;
          const nc = nearestOnPoly(x, y, pts, cum);
          let h = rawHeight(x, y, nc.s, nc.d);
          for (const w of H.water) {
            const q = ellipseQ({ x, y }, w);
            if (w.island && q < 1.45) {
              const dGi = Math.hypot(x - H.green.x, y - H.green.y);
              const bed = w.level - 1.0;
              const inWater = U.smooth(w.inner - 1.2, w.inner + 2.0, dGi) * (1 - U.smooth(1, 1.45, q));
              h = U.lerp(h, Math.min(h, bed), inWater);
              continue;
            }
            if (q < 1.45) {
              const keep = 1 - U.smooth(H.green.r + 2.5, H.green.r + 6, Math.hypot(x - H.green.x, y - H.green.y)); // never carve the green
              if (keep >= 1) continue;
              const bank = U.lerp(w.level - 1.0, h, Math.max(keep, U.smooth(0.85, 1.45, q)));
              h = Math.min(h, q < 1 ? Math.min(bank, w.level - 0.25 - 0.8 * (1 - q)) : bank);
            }
          }
          const k = j * nx + i;
          hg[k] = h; dc[k] = nc.d;
          if (H.fwPoly && H.fwPoly.length) { let sd = Infinity; for (const fp of H.fwPoly) sd = Math.min(sd, polySD(x, y, fp)); df[k] = H.w / 2 + sd; }
          else df[k] = H.fwPts ? nearestOnPoly(x, y, H.fwPts, null).d : 1e4;
        }
      }
      H.hGrid = hg; H.dGrid = dc; H.fGrid = df;
    }

    const bil = (arr, x, y) => {
      const g = H.grid;
      let fx = (x - g.minX) / g.step, fy = (y - g.minY) / g.step;
      fx = U.clamp(fx, 0, g.nx - 1.001); fy = U.clamp(fy, 0, g.ny - 1.001);
      const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
      const k = j * g.nx + i;
      return U.lerp(U.lerp(arr[k], arr[k + 1], tx), U.lerp(arr[k + g.nx], arr[k + g.nx + 1], tx), ty);
    };

    H.heightAt = (x, y) => bil(H.hGrid, x, y);
    H.normalAt = (x, y) => {
      const e = 0.75;
      const hx = (H.heightAt(x + e, y) - H.heightAt(x - e, y)) / (2 * e);
      const hy = (H.heightAt(x, y + e) - H.heightAt(x, y - e)) / (2 * e);
      const l = Math.hypot(hx, hy, 1);
      return { x: -hx / l, y: -hy / l, z: 1 / l };
    };
    // green edge radius in a given direction (organic green shapes)
    if (H.green.poly) {        // traced green: radius by direction from a ray-cast table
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
      H.greenRAt = (x, y) => { let a = Math.atan2(y - gy, x - gx); if (a < 0) a += Math.PI * 2; const f = (a / (Math.PI * 2)) * 180, i = Math.floor(f) % 180; return U.lerp(tb[i], tb[(i + 1) % 180], f - Math.floor(f)); };
    } else H.greenRAt = (x, y) => H.green.r * wobble(H.green.wob, Math.atan2(y - H.green.y, x - H.green.x));
    const edgeN = makeNoise(course.seed * 97 + index * 5);
    H.edgeWave = (x, y) => edgeN(x * 3, y * 3);           // ~-0.6..0.6, wavelength ~5-25 yds
    H.waterAt = (x, y) => {
      const dG = Math.hypot(x - H.green.x, y - H.green.y);
      if (dG <= H.greenRAt(x, y) + 2.5) return null; // greens & fringes are always dry land
      for (const w of H.water) if (ellipseQ({ x, y }, w) < 1 && (!w.island || dG > w.inner)) return w;
      return null;
    };
    H.surfaceAt = (x, y) => {
      const dG = Math.hypot(x - H.green.x, y - H.green.y);
      const gR = dG < H.green.r * 1.5 + 3 ? H.greenRAt(x, y) : H.green.r;
      if (dG <= gR) return "green";
      if (Math.abs(x) < 5 && y > -4 && y < 4) return "tee";
      if (H.waterAt(x, y)) return "water";
      if (dG <= gR + 2.5) return "fringe";
      for (const b of H.bunkers) if (ellipseQ({ x, y }, b) < 1) return "bunker";
      const dfw = H.fGrid ? bil(H.fGrid, x, y) : 1e4;
      const wv = H.edgeWave(x, y);                     // natural, wavy mowing lines
      const fwHalf = H.w / 2 * (1 + (H.fwPoly ? 0.03 : 0.22) * wv);
      if (dfw <= fwHalf) return "fairway";
      const dc = bil(H.dGrid, x, y);
      if (dfw <= fwHalf + H.cutW || (!H.fwPts && !H.fwPoly && dc <= H.w / 2 + H.cutW && dc > H.w / 2)) return "firstCut";
      if (dc <= H.w / 2 + H.roughW * (1 + 0.25 * wv)) return "rough";
      if (dc <= H.w / 2 + H.roughW + H.deepW * (1 + 0.15 * wv)) return "deep";
      return "oob";
    };
    H.ellipseQ = ellipseQ;

    // edge trees (only in deep rough), then tree bases
    const every = course.theme.treeEvery;
    if (every && course.theme.trees !== "none" && !opts.light) {
      for (const side of [-1, 1]) {
        let s = 25 + rng() * every;
        while (s < total + 25) {
          const c = at(s), n = nrm(s);
          const off = side * (H.w / 2 + H.roughW + 3 + rng() * (H.deepW - 5));
          const p = { x: c.x + n.x * off, y: c.y + n.y * off };
          if (H.surfaceAt(p.x, p.y) === "deep") H.trees.push(makeTree(p.x, p.y));
          s += every * (0.5 + rng());
        }
      }
    }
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
      for (const s of H.shrubs) s.base = H.heightAt(s.x, s.y);
      for (let k = 0; k < 60; k++) { // behind the green
        const c = at(total + 25 + rng() * 70), n = nrm(total);
        const t = makeTree(c.x + n.x * (rng() - 0.5) * 160, c.y + n.y * (rng() - 0.5) * 160);
        if (Math.hypot(t.x - H.green.x, t.y - H.green.y) > H.green.r + 22) { t.base = H.heightAt(t.x, t.y); H.decor.push(t); }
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
      const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * H.green.r * (tuck == null ? 0.62 : 0.88);
      const x = H.green.x + Math.cos(a) * rr, y = H.green.y + Math.sin(a) * rr;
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
    return { front: Math.max(0, d - H.green.r), center: d, back: d + H.green.r };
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
  Golf.Course = { inPenaltyArea, ellipseQ, polySD, offsetPoly, buildHole, setPin, greenDistances, GRID, FT, TEES, teePlan, baseHoles, outline, wobble };
})();
