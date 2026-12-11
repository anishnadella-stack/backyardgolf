/* ============================================================================
 * CourseValidate — automated quality gate for course geometry.
 *
 * Builds every hole with the real game code and measures it. Flags lazy
 * defaults (not legitimate architecture): a straight hole, round green or
 * pot bunker is fine on its own; the validator only fails a course when it
 * leans on them, or when something is flat, repeated or pointless.
 *
 *   Golf.CourseValidate.hole(H)          -> { metrics, flags[] }
 *   Golf.CourseValidate.course(course)   -> { holes[], flags[], score, pass }
 *
 * Node:  node tools/validate-courses.js     (every course, summary table)
 * Page:  editor.html shows the same report per hole.
 * ==========================================================================*/
(function () {
  const TAU = Math.PI * 2;

  // radial signature of an outline (centroid-based), normalised by mean radius, aligned to the line of play
  function signature(poly, ref = 0, N = 36) {
    let cx = 0, cy = 0; for (const p of poly) { cx += p.x; cy += p.y; } cx /= poly.length; cy /= poly.length;
    const r = new Float32Array(N);
    for (const p of poly) { let a = Math.atan2(p.y - cy, p.x - cx) - ref; a = ((a % TAU) + TAU) % TAU; const i = Math.floor((a / TAU) * N) % N; r[i] = Math.max(r[i], Math.hypot(p.x - cx, p.y - cy)); }
    for (let i = 0; i < N; i++) if (!r[i]) r[i] = (r[(i + N - 1) % N] + r[(i + 1) % N]) / 2 || 1;
    let m = 0; for (const v of r) m += v; m /= N;
    return Array.from(r, (v) => v / m);
  }
  /** How well a best-fit ellipse (second moments) explains the outline: mean |r - r_ellipse| / r. ~0 = oval. */
  function ellipseResidual(poly) {
    let cx = 0, cy = 0; for (const p of poly) { cx += p.x; cy += p.y; } cx /= poly.length; cy /= poly.length;
    let sxx = 0, syy = 0, sxy = 0; for (const p of poly) { const dx = p.x - cx, dy = p.y - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), c = Math.cos(th), s = Math.sin(th);
    let a2 = 0, b2 = 0; for (const p of poly) { const u = (p.x - cx) * c + (p.y - cy) * s, v = -(p.x - cx) * s + (p.y - cy) * c; a2 += u * u; b2 += v * v; }
    const a = Math.sqrt((2 * a2) / poly.length), b = Math.sqrt((2 * b2) / poly.length);
    let err = 0, mr = 0;
    for (const p of poly) {
      const u = (p.x - cx) * c + (p.y - cy) * s, v = -(p.x - cx) * s + (p.y - cy) * c, r = Math.hypot(u, v), t = Math.atan2(v, u);
      const re = (a * b) / Math.hypot(b * Math.cos(t), a * Math.sin(t));
      err += Math.abs(r - re); mr += r;
    }
    return { res: err / mr, aspect: Math.max(a, b) / Math.max(1e-6, Math.min(a, b)) };
  }
  function corr(a, b) { let best = -1; const N = a.length; for (const flip of [1, -1]) { let s = 0, sa = 0, sb = 0; for (let i = 0; i < N; i++) { const j = flip > 0 ? i : (N - i) % N; s += (a[i] - 1) * (b[j] - 1); sa += (a[i] - 1) ** 2; sb += (b[j] - 1) ** 2; } best = Math.max(best, s / Math.sqrt(sa * sb + 1e-9)); } return best; }
  // relief after removing a best-fit plane
  function relief(samples) {
    const n = samples.length; if (n < 4) return 0;
    let mx = 0, my = 0, mz = 0; for (const p of samples) { mx += p.x; my += p.y; mz += p.z; } mx /= n; my /= n; mz /= n;
    let sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0;
    for (const p of samples) { const x = p.x - mx, y = p.y - my, z = p.z - mz; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; }
    const det = sxx * syy - sxy * sxy || 1, gx = (sxz * syy - syz * sxy) / det, gy = (syz * sxx - sxz * sxy) / det;
    let lo = Infinity, hi = -Infinity, ss = 0;
    for (const p of samples) { const r = p.z - mz - gx * (p.x - mx) - gy * (p.y - my); lo = Math.min(lo, r); hi = Math.max(hi, r); ss += r * r; }
    return { range: hi - lo, sd: Math.sqrt(ss / n), grade: Math.hypot(gx, gy) * 100 };
  }

  function hole(H) {
    const m = {}, flags = [];
    const flag = (code, msg, sev = "warn") => flags.push({ code, msg, sev });
    // routing
    const g = H.green, L = Math.hypot(g.x, g.y) || 1;
    let dev = 0; for (const p of H.pts) dev = Math.max(dev, Math.abs((p.x * g.y - p.y * g.x) / L));
    m.bend = dev / H.total;
    // fairway width profile
    if (H.fwPieces) {
      const w = [];
      for (let s = H.fwPieces[0].s0 + 15; s < H.total - 30; s += 8) {
        let lo = Infinity, hi = -Infinity; for (const p of H.fwPieces) { const e = Golf.Architect.pieceEdges(p, s); if (e) { lo = Math.min(lo, e.l); hi = Math.max(hi, e.r); } }
        if (hi > lo) w.push({ s, w: hi - lo, c: (hi + lo) / 2 });
      }
      if (w.length) {
        const ws = w.map((v) => v.w), mean = ws.reduce((a, b) => a + b, 0) / ws.length;
        m.fwMean = mean; m.fwMin = Math.min(...ws); m.fwMax = Math.max(...ws);
        m.fwSd = Math.sqrt(ws.reduce((a, b) => a + (b - mean) ** 2, 0) / ws.length);
        const cs = w.map((v) => v.c); m.fwShift = Math.max(...cs) - Math.min(...cs);
        if (m.fwSd < 2 && m.fwShift < 5) flag("FW_UNIFORM", `fairway is a uniform strip (width sd ${m.fwSd.toFixed(1)} yd)`);
        if (m.fwMin < 14) flag("FW_NARROW", `fairway pinches to ${m.fwMin.toFixed(0)} yd`, "info");
        if (m.fwMax > 80) flag("FW_WIDE", `fairway reaches ${m.fwMax.toFixed(0)} yd wide`, "info");
      }
    }
    if (H.par >= 4 && m.bend < 0.03 && !(m.fwShift > 8)) flag("STRAIGHT", `straight line tee to green (bend ${(m.bend * 100).toFixed(1)}%) with no shaping`);
    // green outline
    const gp = H.green.poly;
    if (gp) {
      const er = ellipseResidual(gp); m.greenOval = er.res; m.greenAspect = er.aspect;
      if (er.res < 0.025) flag("GREEN_OVAL", `green outline is ${er.aspect < 1.12 ? "a circle" : "an oval"} (residual ${(er.res * 100).toFixed(1)}%)`);
      const ref = Math.atan2(H.greenFwd ? H.greenFwd.y : -1, H.greenFwd ? H.greenFwd.x : 0);
      m.greenSig = signature(gp, ref);
    } else flag("GREEN_TEMPLATE", "green has no designed outline (wobbled circle)");
    // green relief (after removing the plane) and slopes on the putting surface
    if (H.heightAt) {
      const S = [], gr = H.green; let maxPct = 0, puttable = 0, n = 0;
      for (let y = gr.y - gr.r * 2.6; y <= gr.y + gr.r * 2.6; y += 1) for (let x = gr.x - gr.r * 2.6; x <= gr.x + gr.r * 2.6; x += 1) {
        if (H.surfaceAt(x, y) !== "green") continue;
        S.push({ x, y, z: H.heightAt(x, y) });
        const nn = H.normalAt(x, y), pct = (Math.hypot(nn.x, nn.y) / nn.z) * 100; maxPct = Math.max(maxPct, pct); n++; if (pct < 2.5) puttable++;
      }
      const rl = relief(S); m.greenRelief = rl.range; m.greenGrade = rl.grade; m.greenMaxPct = maxPct; m.pinnable = n ? puttable / n : 0;
      if (rl.range < 0.15) flag("GREEN_FLAT", `green is flat once tilted (relief ${(rl.range * 3).toFixed(2)} ft)`);
      if (m.pinnable < 0.2) flag("GREEN_UNPINNABLE", `only ${(m.pinnable * 100).toFixed(0)}% of the green is under 2.5%`, "error");
      // fairway / corridor terrain
      const F = [];
      for (let s = 30; s < H.total - 30; s += 6) for (const off of [-14, -7, 0, 7, 14]) { const c = H.at(s), nn = H.nrm(s), x = c.x + nn.x * off, y = c.y + nn.y * off; F.push({ x, y, z: H.heightAt(x, y) }); }
      const fr = relief(F); m.terrainRelief = fr.range; m.terrainSd = fr.sd;
      if (fr.sd < 0.18) flag("TERRAIN_FLAT", `corridor is flat (relief sd ${(fr.sd * 3).toFixed(1)} ft)`);
      // edge transitions: no cliffs where grass meets grass (sea cliffs and bunker faces excepted)
      let cliff = 0;
      for (let k = 0; k < 120; k++) { const a = (k / 120) * TAU, rr = H.greenRAt(gr.x + Math.cos(a), gr.y + Math.sin(a)) + 3, x = gr.x + Math.cos(a) * rr, y = gr.y + Math.sin(a) * rr; const sf = H.surfaceAt(x, y); if (sf === "bunker" || sf === "water") continue; let skip = false; for (const q of [[2, 0], [-2, 0], [0, 2], [0, -2], [4, 0], [-4, 0], [0, 4], [0, -4]]) { const s2 = H.surfaceAt(x + q[0], y + q[1]); if (s2 === "bunker" || s2 === "water" || H.waterAt(x + q[0], y + q[1])) skip = true; } if (skip) continue; const nn = H.normalAt(x, y); if (Math.hypot(nn.x, nn.y) / nn.z > 0.6) cliff++; }
      const seaside = (H.seas || []).some((sea) => sea.s1 > H.total - 40);
      m.cliffs = cliff; if (cliff > 6 && !seaside) flag("HARSH_EDGE", `green surround has ${cliff} cliff-steep points`);
    }
    // bunkers
    const B = H.bunkers || [];
    m.bunkers = B.length; let round = 0, irrelevant = 0;
    for (const b of B) {
      const ol = b.poly || Golf.Course.outline(b, 48), er = ellipseResidual(ol);
      if (er.res < 0.02 && !(b.carve && b.carve.style === "pot")) round++;
      // strategic relevance: near the green, or near the landing / layup zone, or in the line of play
      const dG = H.greenEdgeD ? H.greenEdgeD(b.sx ?? b.x, b.sy ?? b.y) : Math.hypot(b.x - gr0(H).x, b.y - gr0(H).y);
      let near = dG < 18;
      if (!near && H.arch) { const s = b.sAlong ?? 0; near = Math.abs(s - H.arch.land) < 75 || (H.arch.lay && Math.abs(s - H.arch.lay) < 70); }
      if (!near) { const c = H.at(b.sAlong ?? 0); near = Math.hypot((b.sx ?? b.x) - c.x, (b.sy ?? b.y) - c.y) < 30; }
      if (!near) irrelevant++;
      if (!b.carve) flag("BUNKER_FLAT", "a bunker has no designed depth profile", "info");
    }
    m.roundBunkers = round;
    if (B.length >= 2 && round / B.length > 0.6) flag("BUNKER_TEMPLATE", `${round}/${B.length} bunkers are plain ellipses`);
    if (irrelevant) flag("BUNKER_POINTLESS", `${irrelevant} bunker(s) far from any landing area or the green`, "info");
    // water
    for (const w of H.water) if (!w.poly && !w.island && !w.sea) { flag("WATER_ELLIPSE", "a water hazard is still a plain ellipse"); break; }
    return { metrics: m, flags, design: H.design ? { arch: H.design.arch, shape: H.design.shape, contour: H.design.contour, complex: H.design.complex } : null };
  }
  const gr0 = (H) => H.green;

  function course(c, opts = {}) {
    const C = Golf.Course, tp = C.teePlan(c, opts.tees || "tips"), holes = [];
    for (let i = 0; i < c.holes.length; i++) {
      const H = C.buildHole(c, c.holes[i], i, { scale: tp.scale });
      holes.push({ i, par: H.par, yds: Math.round(H.total), ...hole(H) });
    }
    const flags = [];
    // repeated outlines and layouts across the course
    for (let a = 0; a < holes.length; a++) for (let b = a + 1; b < holes.length; b++) {
      const A = holes[a].metrics.greenSig, Bs = holes[b].metrics.greenSig;
      if (A && Bs && corr(A, Bs) > 0.97) flags.push({ code: "GREEN_REPEAT", msg: `greens ${a + 1} and ${b + 1} share an outline`, sev: "warn" });
    }
    const sigs = holes.map((h) => (h.design ? `${h.par}:${h.design.arch}:${h.design.shape}:${h.design.contour}` : `${h.par}:none`));
    sigs.forEach((s, i) => { const j = sigs.indexOf(s); if (j !== i && !s.endsWith("none")) flags.push({ code: "LAYOUT_REPEAT", msg: `holes ${j + 1} and ${i + 1} have the same design`, sev: "warn" }); });
    for (let i = 1; i < holes.length; i++) if (holes[i].design && holes[i - 1].design && holes[i].design.arch === holes[i - 1].design.arch) flags.push({ code: "BACK_TO_BACK", msg: `holes ${i} and ${i + 1} use the same archetype`, sev: "info" });
    const count = (code) => holes.reduce((a, h) => a + h.flags.filter((f) => f.code === code).length, 0);
    if (count("GREEN_OVAL") > c.holes.length * 0.25) flags.push({ code: "OVAL_OVERUSE", msg: `${count("GREEN_OVAL")} greens are ovals`, sev: "error" });
    if (count("STRAIGHT") > c.holes.length * 0.3) flags.push({ code: "STRAIGHT_OVERUSE", msg: `${count("STRAIGHT")} holes are straight strips`, sev: "error" });
    if (count("GREEN_FLAT") > 2) flags.push({ code: "FLAT_GREENS", msg: `${count("GREEN_FLAT")} flat greens`, sev: "error" });
    if (count("TERRAIN_FLAT") > c.holes.length * 0.3) flags.push({ code: "FLAT_COURSE", msg: `${count("TERRAIN_FLAT")} flat holes`, sev: "error" });
    const all = flags.concat(...holes.map((h) => h.flags));
    const score = Math.max(0, 100 - all.reduce((a, f) => a + (f.sev === "error" ? 15 : f.sev === "warn" ? 4 : 0.5), 0));
    return { id: c.id, name: c.name, holes, flags, score: Math.round(score), pass: !all.some((f) => f.sev === "error") };
  }

  Golf.CourseValidate = { hole, course, ellipseResidual, signature, relief };
})();
