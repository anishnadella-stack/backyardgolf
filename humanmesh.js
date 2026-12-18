/* ============================================================================
 * HumanMesh — a smooth, organic golfer body built from a signed-distance model.
 *
 * The old body was ~60 separate tubes and spheres, which read as a mannequin. Here the figure is one
 * continuous surface: anatomical volumes (ribcage, pecs, deltoids, glutes, calves, cranium, jaw, nose…)
 * are blended with smooth unions into a signed-distance field and meshed with Surface Nets. Normals come
 * from the field's gradient, so shading is smooth everywhere.
 *
 * Every volume carries a bone (and, along a limb, the child bone it blends into) and a material, so the
 * result is a skinned mesh for the existing skeleton (4 influences per vertex) with clothing regions:
 * polo (with a real sleeve hem), trousers, belt line, shoes with soles, skin, and a gloved lead hand.
 *
 * Three passes at different resolutions: body (≈1.1 cm), head (≈4.5 mm, for the face), hands (≈3.5 mm,
 * modelled closed around a grip).
 * ==========================================================================*/
(function () {
  const T = THREE;
  const v = (x, y, z) => new T.Vector3(x, y, z);

  // ---------------------------------------------------------------- signed distance primitives
  function ellipsoid(c, r) {   // iq's bound (good enough near the surface)
    return (x, y, z) => {
      const px = (x - c.x) / r.x, py = (y - c.y) / r.y, pz = (z - c.z) / r.z;
      const k0 = Math.sqrt(px * px + py * py + pz * pz);
      const qx = px / r.x, qy = py / r.y, qz = pz / r.z, k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
      return k1 < 1e-9 ? -Math.min(r.x, r.y, r.z) : (k0 * (k0 - 1)) / k1;
    };
  }
  /** Tapered capsule from a (radius ra) to b (radius rb). */
  function roundCone(a, b, ra, rb) {
    const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, l2 = bx * bx + by * by + bz * bz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
    return (x, y, z) => {
      const px = x - a.x, py = y - a.y, pz = z - a.z, yv = px * bx + py * by + pz * bz, zv = yv - l2;
      const wx = px * l2 - bx * yv, wy = py * l2 - by * yv, wz = pz * l2 - bz * yv, x2 = wx * wx + wy * wy + wz * wz;
      const y2 = yv * yv * l2, z2 = zv * zv * l2, k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(zv) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
      if (Math.sign(yv) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
      return (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - ra;
    };
  }
  function roundBox(c, h, r, rot) {   // half extents h, rounding r, optional rotation matrix (Matrix3, world->local)
    const e = rot ? rot.elements : null;
    return (x, y, z) => {
      let px = x - c.x, py = y - c.y, pz = z - c.z;
      if (e) { const a = e[0] * px + e[3] * py + e[6] * pz, b = e[1] * px + e[4] * py + e[7] * pz, d = e[2] * px + e[5] * py + e[8] * pz; px = a; py = b; pz = d; }
      const qx = Math.abs(px) - h.x + r, qy = Math.abs(py) - h.y + r, qz = Math.abs(pz) - h.z + r;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
      return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
    };
  }
  const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

  // ---------------------------------------------------------------- surface nets
  /**
   * prims: [{ f, k (blend into the running union), w(x,y,z) -> [[bone, weight]…], mat, box:[x0,y0,z0,x1,y1,z1] }]
   * Returns arrays for a skinned, material-grouped mesh.
   */
  function mesh(prims, bounds, h, out) {
    const [x0, y0, z0, x1, y1, z1] = bounds;
    const nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1;
    const field = new Float32Array(nx * ny * nz), owner = new Int16Array(nx * ny * nz);
    const idx = (i, j, k) => i + nx * (j + ny * k);
    const pad = h * 3;
    for (const p of prims) p._b = p.box ? [p.box[0] - pad, p.box[1] - pad, p.box[2] - pad, p.box[3] + pad, p.box[4] + pad, p.box[5] + pad] : null;
    // volumes in different groups (left leg / right leg) don't melt into each other, only into the trunk
    const groups = [...new Set(prims.map((p) => p.grp || ""))].filter((x) => x), gd = {};
    const evalAt = (x, y, z, wantOwner) => {
      let own = -1, best = 1e9, cut = -1e9; gd[""] = 1e9; for (const G of groups) gd[G] = 1e9;
      for (let q = 0; q < prims.length; q++) {
        const p = prims[q], b = p._b;
        if (b && (x < b[0] || y < b[1] || z < b[2] || x > b[3] || y > b[4] || z > b[5])) continue;
        const di = p.f(x, y, z);
        if (p.cut) { cut = Math.max(cut, -di); continue; }     // subtractive volume (blended below)
        const G = p.grp || ""; gd[G] = smin(gd[G], di, p.k ?? 0.02);
        if (di < best) { best = di; own = q; }
      }
      let d = gd[""]; for (const G of groups) d = Math.min(d, smin(gd[""], gd[G], 0.045));
      if (cut > -1e8) { const k = 0.006, h = Math.max(k - Math.abs(d - cut), 0) / k; d = Math.max(d, cut) + h * h * k * 0.25; }
      return wantOwner ? [d, own] : d;
    };
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const r = evalAt(x0 + i * h, y0 + j * h, z0 + k * h, true); field[idx(i, j, k)] = r[0]; owner[idx(i, j, k)] = r[1];
    }
    // one vertex per sign-changing cell, at the mean of its edge crossings
    const vid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1), cidx = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const base = out.pos.length / 3, verts = [];
    const vals = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let inside = 0;
      for (let c = 0; c < 8; c++) { vals[c] = field[idx(i + C[c][0], j + C[c][1], k + C[c][2])]; if (vals[c] < 0) inside++; }
      if (inside === 0 || inside === 8) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const [a, b] of E) {
        const va = vals[a], vb = vals[b]; if ((va < 0) === (vb < 0)) continue;
        const t = va / (va - vb);
        sx += C[a][0] + (C[b][0] - C[a][0]) * t; sy += C[a][1] + (C[b][1] - C[a][1]) * t; sz += C[a][2] + (C[b][2] - C[a][2]) * t; n++;
      }
      let px = x0 + (i + sx / n) * h, py = y0 + (j + sy / n) * h, pz = z0 + (k + sz / n) * h;
      // one Newton step onto the surface (sharper silhouettes)
      const e = h * 0.25, d0 = evalAt(px, py, pz);
      let gx = evalAt(px + e, py, pz) - evalAt(px - e, py, pz), gy = evalAt(px, py + e, pz) - evalAt(px, py - e, pz), gz = evalAt(px, py, pz + e) - evalAt(px, py, pz - e);
      let gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
      const step = Math.max(-h * 0.5, Math.min(h * 0.5, d0)); px -= gx * step; py -= gy * step; pz -= gz * step;
      vid[cidx(i, j, k)] = base + verts.length;
      verts.push([px, py, pz, gx, gy, gz]);
    }
    // skin weights & material per vertex: the nearest volume (and the runner-up, blended across seams)
    const vmat = [];
    for (const V of verts) {
      const [px, py, pz] = V;
      let b1 = 1e9, b2 = 1e9, q1 = -1, q2 = -1;
      for (let q = 0; q < prims.length; q++) {
        const p = prims[q], b = p._b; if (p.cut) continue;
        if (b && (px < b[0] || py < b[1] || pz < b[2] || px > b[3] || py > b[4] || pz > b[5])) continue;
        const di = p.f(px, py, pz);
        if (di < b1) { b2 = b1; q2 = q1; b1 = di; q1 = q; } else if (di < b2) { b2 = di; q2 = q; }
      }
      const W = new Map(), addW = (list, s) => { for (const [bn, w] of list) W.set(bn, (W.get(bn) || 0) + w * s); };
      const P1 = prims[q1];
      const g1 = P1.grp || "", g2 = q2 >= 0 ? prims[q2].grp || "" : "", f2 = q2 >= 0 && prims[q2].bone !== P1.bone && (g1 === g2 || !g1 || !g2) ? 0.5 * Math.exp(-(b2 - b1) / (P1.soft || 0.016)) : 0;
      addW(P1.w(px, py, pz), 1 - f2); if (f2 > 0) addW(prims[q2].w(px, py, pz), f2);
      const top = [...W.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4), tot = top.reduce((s, a) => s + a[1], 0) || 1;
      out.pos.push(px, py, pz); out.nor.push(V[3], V[4], V[5]);
      for (let c = 0; c < 4; c++) { out.si.push(top[c] ? top[c][0] : 0); out.sw.push(top[c] ? top[c][1] / tot : 0); }
      vmat.push(typeof P1.mat === "function" ? P1.mat(px, py, pz) : P1.mat);
    }
    // quads across every sign-changing grid edge
    const tri = (a, b, c) => { const m = vmat[a - base] === vmat[b - base] ? vmat[a - base] : vmat[c - base]; (out.tris[m] = out.tris[m] || []).push(a, b, c); };
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) { tri(a, c, b); tri(a, d, c); } else { tri(a, b, c); tri(a, c, d); } };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const d = field[idx(i, j, k)], ins = d < 0;
      if (ins !== (field[idx(i + 1, j, k)] < 0)) quad(vid[cidx(i, j - 1, k - 1)], vid[cidx(i, j, k - 1)], vid[cidx(i, j, k)], vid[cidx(i, j - 1, k)], !ins);
      if (ins !== (field[idx(i, j + 1, k)] < 0)) quad(vid[cidx(i - 1, j, k - 1)], vid[cidx(i - 1, j, k)], vid[cidx(i, j, k)], vid[cidx(i, j, k - 1)], !ins);
      if (ins !== (field[idx(i, j, k + 1)] < 0)) quad(vid[cidx(i - 1, j - 1, k)], vid[cidx(i, j - 1, k)], vid[cidx(i, j, k)], vid[cidx(i - 1, j, k)], !ins);
    }
  }

  // ---------------------------------------------------------------- the figure
  /**
   * P: rest joint positions (absolute), I: bone name -> index, b: build {h, sh, girth}, look.
   * Returns { pos, nor, si, sw, tris: {matName: [indices]} }.
   */
  function build(P, I, b, look) {
    const g = b.girth, sh = b.sh;
    const out = { pos: [], nor: [], si: [], sw: [], tris: {} };
    const rigid = (bone) => () => [[I[bone], 1]];
    /** weight along a limb segment a->b: bone A, blending into child B over the last part. */
    const limb = (a, bb, A, B, start = 0.7) => {
      const dx = bb.x - a.x, dy = bb.y - a.y, dz = bb.z - a.z, L2 = dx * dx + dy * dy + dz * dz;
      return (x, y, z) => { const t = ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / L2, s = Math.max(0, Math.min(1, (t - start) / (1.08 - start))), w = 0.5 * s * s * (3 - 2 * s); return [[I[A], 1 - w], [I[B], w]]; };
    };
    const torsoW = (x, y) => {   // hips -> spine -> chest, smooth through the waist and back
      const a = Math.max(0, Math.min(1, (y - 0.99) / 0.14)), c = Math.max(0, Math.min(1, (y - 1.2) / 0.18));
      if (y < 1.13) return [[I.hips, 1 - 0.5 * a * a], [I.spine, 0.5 * a * a]];
      return [[I.spine, 1 - c], [I.chest, c]];
    };
    const boxOf = (a, bb, r) => [Math.min(a.x, bb.x) - r, Math.min(a.y, bb.y) - r, Math.min(a.z, bb.z) - r, Math.max(a.x, bb.x) + r, Math.max(a.y, bb.y) + r, Math.max(a.z, bb.z) + r];
    const eBox = (c, r) => [c.x - r.x, c.y - r.y, c.z - r.z, c.x + r.x, c.y + r.y, c.z + r.z];
    const E = (c, r, bone, mat, k = 0.035, w) => ({ f: ellipsoid(c, r), box: eBox(c, r), k, bone, w: w || (typeof bone === "function" ? bone : rigid(bone)), mat });
    const RC = (a, bb, ra, rb, bone, mat, k = 0.03, w) => ({ f: roundCone(a, bb, ra, rb), box: boxOf(a, bb, Math.max(ra, rb)), k, bone, w: w || rigid(bone), mat });
    const beltY = 1.0, shirt = (x, y) => (y < beltY + 0.012 ? "pants" : "shirt");

    // ===== body pass
    const body = [];
    // trunk: pelvis, waist, ribcage, shoulder girdle; polo is a touch loose so it softens the shapes
    body.push(E(v(-0.005, 0.925, 0), v(0.112 * g, 0.105, 0.168 * g), "hips", "pants", 0.06, torsoW));
    for (const zs of [-1, 1]) body.push(E(v(-0.062 * g, 0.885, zs * 0.072 * g), v(0.072 * g, 0.088, 0.078 * g), "hips", "pants", 0.05, torsoW));   // glutes
    body.push(E(v(0.004, 1.075, 0), v(0.108 * g, 0.13, 0.152 * g), "spine", shirt, 0.07, torsoW));
    body.push(E(v(-0.004, 1.275, 0), v(0.118 * g, 0.175, 0.163 * g * (0.9 + 0.1 * sh)), "chest", shirt, 0.07, torsoW));
    body.push(E(v(-0.012, 1.43, 0), v(0.098 * g, 0.085, 0.2 * sh), "chest", "shirt", 0.06, torsoW));
    for (const zs of [-1, 1]) {
      body.push(E(v(0.058 * g, 1.365, zs * 0.075 * sh), v(0.05 * g, 0.062, 0.08 * sh), "chest", "shirt", 0.045, torsoW));                 // pecs
      body.push(E(v(-0.058 * g, 1.38, zs * 0.085 * sh), v(0.05 * g, 0.1, 0.08 * sh), "chest", "shirt", 0.05, torsoW));                    // lats / shoulder blades
      body.push(E(v(-0.01, 1.47, zs * 0.12 * sh), v(0.055, 0.04, 0.08 * sh), "chest", "shirt", 0.05, torsoW));                           // traps
    }
    // neck
    body.push(RC(v(-0.008, 1.47, 0), v(0.012, 1.67, 0), 0.06 * (0.92 + 0.08 * g), 0.05, "neck", "skin", 0.04, (x, y) => [[I.neck, 1 - Math.max(0, Math.min(1, (y - 1.6) / 0.07))], [I.head, Math.max(0, Math.min(1, (y - 1.6) / 0.07))]]));
    // legs: trousers (straight, a touch loose), knee, a break over the shoe; shoes with soles
    for (const s of ["L", "R"]) {
      const th = P["thigh" + s].clone().add(v(0, 0.01, 0)), kn = P["shin" + s], an = P["foot" + s];
      const tw = limb(th, kn, "thigh" + s, "shin" + s, 0.72), sw = limb(kn, an, "shin" + s, "foot" + s, 0.88);
      const L0 = body.length;
      body.push(RC(th, kn, 0.086 * g, 0.064 * g, "thigh" + s, "pants", 0.05, tw));
      body.push(E(th.clone().lerp(kn, 0.3).add(v(0.02, 0, 0)), v(0.07 * g, 0.13, 0.068 * g), "thigh" + s, "pants", 0.06, tw));     // quads
      body.push(E(kn.clone().add(v(0.012, 0, 0)), v(0.06 * g, 0.065, 0.06 * g), "shin" + s, "pants", 0.04, (x, y, z) => [[I["thigh" + s], 0.5], [I["shin" + s], 0.5]]));
      body.push(RC(kn, an.clone().add(v(0.005, 0.06, 0)), 0.062 * g, 0.056 * (0.92 + 0.08 * g), "shin" + s, "pants", 0.04, sw));
      body.push(E(kn.clone().lerp(an, 0.3).add(v(-0.018, 0, 0)), v(0.05 * g, 0.11, 0.052 * g), "shin" + s, "pants", 0.05, sw));    // calves under the trousers
      // shoe: a last-shaped volume with a flat sole
      const f = an, sole = f.y - 0.072;
      const shoeMat = (x, y) => (y < sole + 0.016 ? "sole" : "shoe");
      body.push({ ...E(v(f.x + 0.075, f.y - 0.02, f.z), v(0.145, 0.045, 0.052), "foot" + s, shoeMat, 0.03), soft: 0.008 });   // upper
      body.push({ ...E(v(f.x + 0.005, f.y - 0.005, f.z), v(0.065, 0.055, 0.048), "foot" + s, shoeMat, 0.035), soft: 0.008 });   // heel counter / ankle
      body.push({ f: roundBox(v(f.x + 0.07, sole + 0.014, f.z), v(0.15, 0.014, 0.055), 0.012), box: [f.x - 0.09, sole, f.z - 0.06, f.x + 0.23, sole + 0.03, f.z + 0.06], k: 0.02, bone: "foot" + s, w: rigid("foot" + s), mat: shoeMat, soft: 0.008 });   // sole           // heel counter / ankle
      for (let q = L0; q < body.length; q++) body[q].grp = s;
    }
    mesh(body, [-0.24, 0.0, -0.3, 0.26, 1.73, 0.3], 0.011, out);
    // arms: deltoid + a roomy polo sleeve with a hem, then bare arm (biceps, forearm) to the wrist
    for (const s of ["L", "R"]) {
      const armP = [];
      const zs = s === "L" ? -1 : 1, a = P["uArm" + s], e = P["fArm" + s], hnd = P["hand" + s];
      const sleeveEnd = a.clone().lerp(e, 0.5);
      const arm = limb(a, e, "uArm" + s, "fArm" + s, 0.62), fore = limb(e, hnd, "fArm" + s, "hand" + s, 0.86);
      const ad = e.clone().sub(a), aL2 = ad.lengthSq();
      const sleeveMat = (x, y, z) => (((x - a.x) * ad.x + (y - a.y) * ad.y + (z - a.z) * ad.z) / aL2 < 0.47 ? "shirt" : "skin");
      armP.push({ ...E(a.clone().add(v(0, -0.02, zs * 0.012)), v(0.052 * (0.9 + 0.1 * g), 0.066, 0.054 * (0.9 + 0.1 * g)), "uArm" + s, "shirt", 0.05, (x, y, z) => [[I["uArm" + s], 0.75], [I.chest, 0.25]]), soft: 0.03 });
      armP.push({ ...RC(a.clone().add(v(0, 0.01, 0)), sleeveEnd, 0.06 * (0.9 + 0.1 * g), 0.056 * (0.9 + 0.1 * g), "uArm" + s, sleeveMat, 0.012, arm) });
      armP.push(RC(a, e, 0.05 * g, 0.039, "uArm" + s, sleeveMat, 0.02, arm));
      armP.push(E(a.clone().lerp(e, 0.62).add(v(0.014, 0, 0)), v(0.036 * g, 0.075, 0.034 * g), "uArm" + s, sleeveMat, 0.03, arm));       // biceps
      armP.push(RC(e, hnd.clone().add(v(0, 0.012, 0)), 0.041, 0.027, "fArm" + s, "skin", 0.02, fore));
      armP.push(E(e.clone().lerp(hnd, 0.28).add(v(0.006, 0, zs * -0.004)), v(0.036 * g, 0.08, 0.033 * g), "fArm" + s, "skin", 0.035, fore));   // forearm muscle
      const lo = a.clone().min(hnd), hi = a.clone().max(hnd);
      mesh(armP, [lo.x - 0.1, lo.y - 0.04, lo.z - 0.1, hi.x + 0.1, hi.y + 0.1, hi.z + 0.1], 0.0095, out);
    }


    // ===== head pass (finer): cranium, face, jaw, chin, cheekbones, brow, nose, ears, lips
    const hc = P.head.clone().add(v(0, 0.1, 0)), hw = rigid("head");
    const head = [];
    const HE = (c, r, k = 0.02, mat = "skin") => ({ f: ellipsoid(c, r), box: eBox(c, r), k, bone: "head", w: hw, mat });
    const hs = (look && look.hairStyle) || "short", bald = hs === "bald";
    const hairMat = (x, y, z) => {
      if (bald) return "skin";
      const dx = x - hc.x, dy = y - hc.y, dz = Math.abs(z - hc.z);
      const front = hs === "buzz" ? 0.055 : 0.045;
      let hl = dx > 0 ? front + 0.45 * dx : front + 1.05 * dx;          // forehead hairline, dropping toward the nape
      if (dz > 0.06 && dx < 0.035) hl = Math.min(hl, 0.005 - (dx < -0.02 ? 0.03 : 0));   // above the ears / sideburns
      return dy > Math.max(hl, -0.085) ? "hair" : "skin";
    };
    head.push({ ...HE(hc.clone().add(v(-0.008, 0.012, 0)), v(0.1, 0.112, 0.082), 0.03), mat: hairMat });   // cranium (+ hair)
    head.push(HE(hc.clone().add(v(0.04, -0.035, 0)), v(0.07, 0.078, 0.07), 0.04));                       // mid-face
    head.push(HE(hc.clone().add(v(0.03, -0.082, 0)), v(0.064, 0.042, 0.06), 0.035));                     // jaw
    head.push(HE(hc.clone().add(v(0.078, -0.1, 0)), v(0.026, 0.024, 0.031), 0.025));                     // chin
    for (const zs of [-1, 1]) {
      head.push(HE(hc.clone().add(v(0.072, -0.018, zs * 0.048)), v(0.024, 0.02, 0.026), 0.022));        // cheekbones
      head.push(HE(hc.clone().add(v(0.079, -0.055, zs * 0.03)), v(0.02, 0.022, 0.024), 0.02));          // cheeks
      head.push({ ...HE(hc.clone().add(v(-0.005, -0.005, zs * 0.083)), v(0.022, 0.032, 0.01), 0.008) });   // ears
      head.push({ f: ellipsoid(hc.clone().add(v(0.089, 0.011, zs * 0.033)), v(0.009, 0.0085, 0.015)), box: eBox(hc.clone().add(v(0.089, 0.011, zs * 0.033)), v(0.02, 0.02, 0.02)), cut: true });   // eye sockets
    }
    head.push(HE(hc.clone().add(v(0.085, 0.036, 0)), v(0.018, 0.014, 0.062), 0.02));                    // brow ridge
    head.push({ f: roundCone(hc.clone().add(v(0.094, 0.016, 0)), hc.clone().add(v(0.113, -0.028, 0)), 0.009, 0.014), box: eBox(hc.clone().add(v(0.104, -0.006, 0)), v(0.03, 0.04, 0.03)), k: 0.012, bone: "head", w: hw, mat: "skin" });   // nose
    head.push(HE(hc.clone().add(v(0.104, -0.034, 0)), v(0.011, 0.01, 0.019), 0.01));                     // nostrils / alae
    head.push(HE(hc.clone().add(v(0.094, -0.056, 0)), v(0.011, 0.008, 0.024), 0.008, "lip"));            // upper lip
    head.push(HE(hc.clone().add(v(0.091, -0.067, 0)), v(0.011, 0.008, 0.021), 0.008, "lip"));            // lower lip
    head.push({ f: ellipsoid(hc.clone().add(v(0.1, -0.0615, 0)), v(0.008, 0.002, 0.02)), box: eBox(hc.clone().add(v(0.1, -0.0615, 0)), v(0.012, 0.006, 0.024)), cut: true });   // mouth line
    head.push({ ...RC(v(0.0, 1.61, 0), v(0.008, 1.69, 0), 0.054, 0.05, "neck", "skin", 0.05, (x, y) => [[I.neck, 1 - Math.max(0, Math.min(1, (y - 1.63) / 0.06))], [I.head, Math.max(0, Math.min(1, (y - 1.63) / 0.06))]]) });
    mesh(head, [hc.x - 0.13, 1.6, -0.12, hc.x + 0.14, hc.y + 0.14, 0.12], 0.0045, out);

    // ===== hands, closed around a grip that runs along local +X (toward the ball) below the wrist
    for (const s of ["L", "R"]) {
      const zs = s === "L" ? -1 : 1, w = P["hand" + s], hwt = rigid("hand" + s), mat = s === "L" ? "glove" : "skin";
      const gc = w.clone().add(v(0, -0.077, 0)), inw = -zs;     // grip centre; inward = palm side
      const H = [];
      const HP = (f, box, k = 0.012) => ({ f, box, k, bone: "hand" + s, w: hwt, mat });
      H.push(HP(roundBox(w.clone().add(v(0, -0.036, inw * 0.002)), v(0.039, 0.032, 0.017), 0.013), [w.x - 0.05, w.y - 0.09, w.z - 0.03, w.x + 0.05, w.y + 0.005, w.z + 0.03], 0.02));   // palm/back of hand
      // four fingers wrapping the grip: three phalanges each, curling round the grip axis
      for (let f = 0; f < 4; f++) {
        const x = 0.028 - f * 0.019, r = [0.0098, 0.0102, 0.0098, 0.0085][f];
        const pts = [], R0 = 0.03;
        for (const a of [-0.45, -1.55, -2.65, -3.65]) pts.push(gc.clone().add(v(x, Math.cos(a) * R0, inw * Math.sin(a) * R0)));
        for (let k = 0; k < 3; k++) H.push(HP(roundCone(pts[k], pts[k + 1], r, r * 0.92), [Math.min(pts[k].x, pts[k + 1].x) - 0.02, Math.min(pts[k].y, pts[k + 1].y) - 0.02, Math.min(pts[k].z, pts[k + 1].z) - 0.02, Math.max(pts[k].x, pts[k + 1].x) + 0.02, Math.max(pts[k].y, pts[k + 1].y) + 0.02, Math.max(pts[k].z, pts[k + 1].z) + 0.02], 0.006));
      }
      // thumb down the grip
      const t0 = w.clone().add(v(0.022, -0.03, inw * 0.016)), t1 = gc.clone().add(v(0.042, 0.016, inw * 0.022)), t2 = gc.clone().add(v(0.066, 0.008, inw * 0.016));
      H.push(HP(roundCone(t0, t1, 0.014, 0.011), [t0.x - 0.03, t1.y - 0.03, t0.z - 0.04, t1.x + 0.03, t0.y + 0.03, t0.z + 0.04], 0.012));
      H.push(HP(roundCone(t1, t2, 0.011, 0.0095), [t1.x - 0.03, t2.y - 0.03, t1.z - 0.04, t2.x + 0.03, t1.y + 0.03, t1.z + 0.04], 0.006));
      // wrist into the forearm
      H.push({ ...HP(roundCone(w.clone().add(v(0, 0.035, 0)), w.clone().add(v(0, -0.02, 0)), 0.027, 0.03), [w.x - 0.04, w.y - 0.04, w.z - 0.04, w.x + 0.04, w.y + 0.05, w.z + 0.04], 0.02), w: (x, y) => [[I["hand" + s], Math.max(0, Math.min(1, (w.y + 0.01 - y) / 0.035))], [I["fArm" + s], 1 - Math.max(0, Math.min(1, (w.y + 0.01 - y) / 0.035))]], mat: (x, y) => (y > w.y + 0.004 ? "skin" : mat) });
      mesh(H, [w.x - 0.07, w.y - 0.12, w.z - 0.07, w.x + 0.12, w.y + 0.06, w.z + 0.07], 0.0036, out);
    }
    return out;
  }

  // meshing takes a moment, so bodies are cached per build + hair style (style changes in attract mode reuse them)
  const cache = new Map();
  function cached(P, I, b, look) {
    const key = JSON.stringify([b.h, b.sh, b.girth, (look && look.hairStyle) || "short"]);
    if (!cache.has(key)) { if (cache.size > 10) cache.delete(cache.keys().next().value); cache.set(key, build(P, I, b, look)); }
    return cache.get(key);
  }
  Golf.HumanMesh = { build: cached, raw: build, GRIP_OFFSET: v(0, -0.077, 0) };
})();
