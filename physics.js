/* ============================================================================
 * GolfBallPhysics — the ball is a simulated object.
 *
 * Flight (v24): gravity + drag + Magnus lift with golf-ball coefficients that
 * depend on spin ratio S and Reynolds number (drag crisis below Re ≈ 7e4),
 * speed-dependent spin decay, wind through the RELATIVE air velocity (height
 * shear + gusts), air density and viscosity from temperature/altitude.
 * Integrated with RK2 (midpoint); previews use exactly the same step.
 * Ground: bounces off the terrain normal (restitution + tangential loss per
 * surface), then slides (spin vs. turf friction — this is what makes wedges
 * check and spin back) and rolls (rolling resistance + gravity along slope).
 * Cup capture uses ball speed and offset from cup center.
 *
 * Internal frame "R" (right-handed): X = game x, Y = -game y, Z = up.
 * Positions in yards, velocities in m/s, spin in rad/s.
 * A whole shot is simulated up front into a timeline (frames) that the game
 * plays back — which also gives us replays and a landing camera for free.
 * ==========================================================================*/
(function () {
  const YD = Golf.YD, RPM = Golf.RPM;
  const P = () => Golf.CONFIG.physics;

  const v3 = (x, y, z) => ({ x, y, z });
  const add = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
  const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
  const mul = (a, s) => v3(a.x * s, a.y * s, a.z * s);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const len = (a) => Math.hypot(a.x, a.y, a.z);
  const norm = (a) => { const l = len(a) || 1; return v3(a.x / l, a.y / l, a.z / l); };

  // Flat test range (used for calibration and tests)
  const FLAT = {
    heightAt: () => 0, normalAt: () => ({ x: 0, y: 0, z: 1 }), surfaceAt: () => "fairway",
    waterAt: () => null, trees: [], pin: null, flat: true,
  };

  /** Aerodynamic coefficients for a golf ball. V m/s (air-relative), S = rω/V, Re, ball {cd, cl} multipliers. */
  /**
   * v34: collide the ball with solid rock (fantasy spires and arches). Positions in the physics frame (y flipped),
   * solids in game coordinates. Returns { v } with the reflected velocity (and pushes the ball out), or null.
   */
  /** v34: is a rolling ball (game coords) inside a rock solid? Returns the horizontal outward normal (game frame) or null. */
  function solidNormal2D(solids, gx, gy, gz, rb) {
    for (const s of solids) {
      let cx, cy, R;
      if (s.kind === "cyl") { if (gz > s.top || gz < s.base) continue; cx = s.x; cy = s.y; R = s.r + rb; }
      else {
        const ax = s.a.x, ay = s.a.y, az = s.a.zw ?? s.a.z, bx = s.b.x, by = s.b.y, bz = s.b.zw ?? s.b.z;
        const ex = bx - ax, ey = by - ay, ez = bz - az, L2 = ex * ex + ey * ey + ez * ez || 1;
        const t = Math.max(0, Math.min(1, ((gx - ax) * ex + (gy - ay) * ey + (gz - az) * ez) / L2));
        cx = ax + ex * t; cy = ay + ey * t; const cz = az + ez * t;
        if (Math.abs(gz - cz) > s.r + rb) continue;
        R = Math.sqrt(Math.max(0, (s.r + rb) ** 2 - (gz - cz) ** 2));
      }
      const dx = gx - cx, dy = gy - cy, d = Math.hypot(dx, dy);
      if (d >= R) continue;
      return d > 1e-4 ? { x: dx / d, y: dy / d } : { x: 1, y: 0 };
    }
    return null;
  }
  function solidHit(solids, p, v, rb) {
    const gx = p.x, gy = -p.y, gz = p.z;
    for (const s of solids) {
      if (s.kind === "cyl") {
        const dx = gx - s.x, dy = gy - s.y, d2 = dx * dx + dy * dy, R = s.r + rb;
        if (d2 >= R * R || gz > s.top || gz < s.base) continue;
        const d = Math.sqrt(d2) || 1e-3, nx = dx / d, ny = dy / d;           // game frame
        const pnx = nx, pny = -ny, vn = v.x * pnx + v.y * pny;
        if (vn >= 0) continue;
        p.x = s.x + nx * (R + 0.02); p.y = -(s.y + ny * (R + 0.02));
        const e = 0.42;
        return { v: { x: (v.x - (1 + e) * vn * pnx) * 0.9, y: (v.y - (1 + e) * vn * pny) * 0.9, z: v.z * 0.85 } };
      }
      if (s.kind === "cap") {
        const ax = s.a.x, ay = s.a.y, az = s.a.zw ?? s.a.z, bx = s.b.x, by = s.b.y, bz = s.b.zw ?? s.b.z;
        const ex = bx - ax, ey = by - ay, ez = bz - az, L2 = ex * ex + ey * ey + ez * ez || 1;
        const t = Math.max(0, Math.min(1, ((gx - ax) * ex + (gy - ay) * ey + (gz - az) * ez) / L2));
        const cx = ax + ex * t, cy = ay + ey * t, cz = az + ez * t, dx = gx - cx, dy = gy - cy, dz = gz - cz, d2 = dx * dx + dy * dy + dz * dz, R = s.r + rb;
        if (d2 >= R * R) continue;
        const d = Math.sqrt(d2) || 1e-3, nx = dx / d, ny = dy / d, nz = dz / d;
        const pnx = nx, pny = -ny, vn = v.x * pnx + v.y * pny + v.z * nz;
        if (vn >= 0) continue;
        p.x = cx + nx * (R + 0.02); p.y = -(cy + ny * (R + 0.02)); p.z = cz + nz * (R + 0.02);
        const e = 0.4;
        return { v: { x: (v.x - (1 + e) * vn * pnx) * 0.88, y: (v.y - (1 + e) * vn * pny) * 0.88, z: (v.z - (1 + e) * vn * nz) * 0.88 } };
      }
    }
    return null;
  }

  function aero(S, Re, ball) { return aeroInto(S, Re, ball, { cd: 0, cl: 0 }); }
  function aeroInto(S, Re, ball, out) {
    const C = P();
    // subcritical drag rise below Re ≈ reCrit (slow ball). v25: a strongly spinning ball has an asymmetric, already
    // disturbed wake, so the rise is damped by spin ratio (Smits & Smith 1994 found little Re dependence at high S).
    const crisis = C.cdSub / (1 + Math.exp((Re - C.reCrit) / C.reWidth)) / (1 + S / (C.crisisS || 1e9));
    const cd = (C.cdA + C.cdS * S / (1 + S / (C.cdSat || 1e9)) + (C.cdRe || 0) * (1.5e5 - Re) / 1e5 + crisis) * ((ball && ball.cd) || 1);
    // v25: lift saturates smoothly towards clMax at high spin ratio (V24 used a hard cap at 0.38, so every
    // short iron and wedge flew at the same capped Cl and the slowest, spinniest club — the PW — had no more
    // lift than a 9-iron: too low an apex and too short a carry).
    const x = S > 1e-5 ? C.clA * Math.pow(S, C.clP) : 0, xr = x / C.clMax;
    const cl = x > 0 ? x / Math.sqrt(Math.sqrt(1 + xr * xr * xr * xr)) * ((ball && ball.cl) || 1) : 0;
    out.cd = cd; out.cl = cl; return out;
  }
  function viscosity() {   // Sutherland's law, Pa·s
    const C = P(); if (C.airViscosity) return C.airViscosity;
    const T = Golf.Env ? (Golf.Env.tempF - 32) * 5 / 9 + 273.15 : 297;
    return 1.458e-6 * Math.pow(T, 1.5) / (T + 110.4);
  }

  function standardRho() {
    const T = (75 - 32) * 5 / 9 + 273.15, h = 500 * 0.3048;
    return 101325 * Math.pow(1 - 2.25577e-5 * h, 5.25588) / (287.05 * T);
  }

  /**
   * Simulate a shot.
   * L: { pos:{x,y,z} game yards, speed m/s, launchDeg, dir (game aim radians),
   *      spinRpm, tiltDeg (+ = fade/right), putt:boolean }
   * hole: course hole interface (or FLAT)
   * opts: { rho, noWind, stopAtLanding, rng, recordHz }
   */
  function simulate(L, hole = FLAT, opts = {}) {
    const C = P();
    const r = C.ballRadius, rYd = r / YD, m = C.ballMass;
    const rho = opts.rho ?? (Golf.Env ? Golf.Env.airDensity() : standardRho());
    const k = 0.5 * rho * Math.PI * r * r / m;
    const rng = opts.rng || Math.random;
    const recordEvery = 1 / (opts.recordHz || 60);

    // initial state (R frame)
    let p = v3(L.pos.x, -L.pos.y, L.pos.z + (L.putt ? 0 : rYd));
    const d = v3(Math.sin(L.dir), Math.cos(L.dir), 0);
    const right = v3(d.y, -d.x, 0);
    let v, w = v3(0, 0, 0), mode = "air";
    if (L.putt) {
      v = mul(d, L.speed); mode = "roll";
    } else {
      const la = L.launchDeg * Math.PI / 180;
      v = add(mul(d, Math.cos(la) * L.speed), v3(0, 0, Math.sin(la) * L.speed));
      const tilt = (L.tiltDeg || 0) * Math.PI / 180;
      // spin axis perpendicular to the launch direction: "right" tilted toward "up-perpendicular" by the tilt
      const upPerp = v3(-d.x * Math.sin(la), -d.y * Math.sin(la), Math.cos(la));
      const axis = norm(add(mul(right, Math.cos(tilt)), mul(upPerp, -Math.sin(tilt))));
      w = mul(axis, (L.spinRpm || 0) * RPM);
    }
    const ballAero = L.ball || null, mu_air = viscosity(), dBall = 2 * r;
    const frames = [], events = [];
    const startG = { x: L.pos.x, y: L.pos.y };
    let t = 0, nextRec = 0, carryPoint = null, landSpeed = 0, landAngle = 0, flightTime = 0;
    let plugged = false; const U2 = Golf.util;
    let maxZ = p.z, apexPoint = { x: L.pos.x, y: L.pos.y, z: L.pos.z };
    let result = "timeout", restSurface = null, treeCool = 0, cupCool = 0, shrubHit = null, rockCool = 0, creepT = -1, creepP = null;
    // rolling state
    let rollDir = null, wb = 0, sliding = false, maxBack = 1.5;
    const backAllow = (L.spinBack ?? 1) * (hole && hole.backMul != null ? hole.backMul : 1);   // 0 = ball checks but never spins backward; firm links greens cut it
    // Earned spin-back: the ball skips forward a few times before the spin bites
    const skips = backAllow > 0.05 && L.spinBack != null ? (backAllow > 0.55 && !(L.bite > 1.3) ? 3 : 2) : 0;
    let contactN = 0, movedBack = false, spinRec = 0;
    // a putt leaves the face skidding: initial spin from the putter's loft/attack (wb > 0 backspin, < 0 topspin)
    if (L.putt) { rollDir = v3(d.x, d.y, 0); wb = L.puttSpin != null ? L.puttSpin : 0; sliding = L.skid !== false; maxBack = 0; }
    const cond = (Golf.Env && Golf.Env.cond) || {};

    // v25: scratch objects instead of a fresh {x, y} per integration step (each block reads it before the next call)
    const _qa = { x: 0, y: 0 }, _qb = { x: 0, y: 0 };
    const g2 = () => { _qa.x = p.x; _qa.y = -p.y; return _qa; }, g2b = () => { _qb.x = p.x; _qb.y = -p.y; return _qb; };
    const record = (force) => {
      if (force || t >= nextRec) { frames.push({ t, x: p.x, y: -p.y, z: p.z, m: mode === "air" ? 0 : 1, w: spinRec }); nextRec = t + recordEvery; }
    };
    const normalR = (gx, gy) => { const n = hole.normalAt(gx, gy); return v3(n.x, -n.y, n.z); };
    const pin = hole.pin;
    const cupR = C.cupRadius / YD;

    const _a1 = [0, 0, 0, 0], _a2 = [0, 0, 0, 0], _aero = { cd: 0, cl: 0 }, useWind = !opts.noWind && !!Golf.Env;
    record(true);
    while (t < C.maxSimTime) {
      if (mode === "air") {
        const dt = opts.dt || C.flightDt;
        // --- RK2 (midpoint) with scalar maths (no per-step allocation)
        // v25: the terrain height is only needed for the wind's height profile, so it is looked up once per step
        // (not twice) and not at all in calm previews — the course heightfield lookup was the most expensive call here.
        const groundNow = useWind ? hole.heightAt(p.x, -p.y) : 0;
        const acc = (px, py, pz, vx, vy, vz, tt, out) => {
          let wxv = 0, wyv = 0;
          if (useWind) { const W = Golf.Env.windAt(Math.max(0, (pz - groundNow) * YD), tt); wxv = W.x; wyv = W.y; }
          const rx = vx - wxv, ry = vy - wyv, rz = vz;
          const V = Math.hypot(rx, ry, rz) || 1e-6;
          const wl = Math.hypot(w.x, w.y, w.z);
          const S = (r * wl) / V, Re = rho * V * dBall / mu_air;
          const A = aeroInto(S, Re, ballAero, _aero);
          let ax = -k * A.cd * V * rx, ay = -k * A.cd * V * ry, az = -C.g - k * A.cd * V * rz;
          if (wl > 1e-3) {
            // Magnus: along ω × v_rel
            let lx = w.y * rz - w.z * ry, ly = w.z * rx - w.x * rz, lz = w.x * ry - w.y * rx;
            const ll = Math.hypot(lx, ly, lz) || 1, f = k * A.cl * V * V / ll;
            ax += lx * f; ay += ly * f; az += lz * f;
          }
          out[0] = ax; out[1] = ay; out[2] = az; out[3] = V;
        };
        const a1 = acc(p.x, p.y, p.z, v.x, v.y, v.z, t, _a1) || _a1;
        const hx = v.x + a1[0] * dt / 2, hy = v.y + a1[1] * dt / 2, hz = v.z + a1[2] * dt / 2;
        const a2 = acc(p.x + v.x * dt / 2 / YD, p.y + v.y * dt / 2 / YD, p.z + v.z * dt / 2 / YD, hx, hy, hz, t + dt / 2, _a2) || _a2;
        p.x += hx * dt / YD; p.y += hy * dt / YD; p.z += hz * dt / YD;
        v.x += a2[0] * dt; v.y += a2[1] * dt; v.z += a2[2] * dt;
        // spin decay (Smits & Smith form): dω/dt = −k·ω·V/r
        const dec = Math.exp(-C.spinDecayK * a2[3] / r * dt);
        w.x *= dec; w.y *= dec; w.z *= dec;
        spinRec = w.x * right.x + w.y * right.y + w.z * right.z;
        t += dt;
        if (!carryPoint) { flightTime = t; if (p.z > maxZ) { maxZ = p.z; apexPoint = { x: p.x, y: -p.y, z: p.z }; } }
        treeCool -= dt;

        // trees: the canopy (leaves, needles) is "soft" — it slows the ball by a random amount and nudges it;
        // the trunk is solid — the ball caroms off it like off a post
        if (treeCool <= 0 && hole.trees.length && p.z < (hole.treeTop ?? Infinity)) {
          const q = g2();
          for (const tr of (opts.noObstacles ? [] : hole.treesNear ? hole.treesNear(q.x, q.y) : hole.trees)) {
            const dx = q.x - tr.x, dy = q.y - tr.y, d2 = dx * dx + dy * dy;
            const trunkR = tr.kind === "palm" ? 0.17 : tr.kind === "cactus" ? 0.4 : 0.22;
            const crownLo = tr.base + tr.h * (tr.lo ?? 0.25);
            if (d2 < trunkR * trunkR && p.z < crownLo + 0.5 && p.z >= tr.base) {
              // trunk: reflect the horizontal velocity about the trunk's surface normal
              const dl = Math.sqrt(d2) || 1e-3, nx = dx / dl, ny = -dy / dl;   // physics frame (y flipped)
              const vn = v.x * nx + v.y * ny;
              if (vn < 0) {
                const eT = 0.45 + rng() * 0.15;
                v = v3((v.x - (1 + eT) * vn * nx) * 0.85, (v.y - (1 + eT) * vn * ny) * 0.85, v.z * 0.8);
                w = mul(w, 0.4); treeCool = 0.15;
                events.push({ type: "tree", t, x: q.x, y: q.y, z: p.z, trunk: true });
                break;
              }
            } else if (p.z > crownLo && p.z < tr.base + tr.h && (() => {
              // leaf hitbox: an ellipsoid inside the visible crown (the ragged outer leaves don't stop the ball)
              const R = tr.r * (tr.kind === "cactus" ? 1 : 0.72), zc = (crownLo + tr.base + tr.h) / 2, hz = (tr.base + tr.h - crownLo) / 2;
              const k = 1 - ((p.z - zc) / hz) ** 2; return k > 0 && d2 < R * R * k;
            })()) {
              const depth = 1 - Math.sqrt(d2) / (tr.r * 0.72);                 // deeper into the crown = denser
              if (rng() < 0.25 + 0.5 * depth) {
                if (rng() < 0.18 + 0.3 * depth) {
                  // caught a branch: knocked down and sideways, most of the pace gone
                  const ang = rng() * Math.PI * 2, sp = len(v) * C.treeDamping;
                  v = v3(Math.cos(ang) * sp * 0.6, Math.sin(ang) * sp * 0.6, -Math.abs(v.z) * C.treeDamping);
                  w = mul(w, 0.3);
                } else {
                  // through the leaves: random loss of pace, small change of direction
                  const keep = 0.5 + rng() * 0.4, jit = (rng() - 0.5) * 0.35;
                  const c = Math.cos(jit), s2 = Math.sin(jit);
                  v = v3((v.x * c - v.y * s2) * keep, (v.x * s2 + v.y * c) * keep, v.z * keep);
                  w = mul(w, 0.7);
                }
                treeCool = 0.12;
                events.push({ type: "tree", t, x: q.x, y: q.y, z: p.z });
                break;
              }
              treeCool = 0.05;
            }
          }
        }
        // spectators: the ball can clatter off someone in the gallery (lucky... or not)
        if (hole.crowdNear && treeCool <= 0 && !opts.noObstacles) {
          const q = g2();
          for (const sp of hole.crowdNear(q.x, q.y)) {
            const dx = q.x - sp.x, dy = q.y - sp.y;
            if (dx * dx + dy * dy < sp.r * sp.r && p.z >= sp.base && p.z < sp.base + sp.h) {
              const dl = Math.sqrt(dx * dx + dy * dy) || 1e-3, nx = dx / dl, ny = -dy / dl;
              const vn = v.x * nx + v.y * ny, keep = 0.2 + rng() * 0.25, jit = (rng() - 0.5) * 1.2;
              let vx = v.x - 2 * Math.min(0, vn) * nx, vy = v.y - 2 * Math.min(0, vn) * ny;
              const c = Math.cos(jit), s2 = Math.sin(jit);
              v = v3((vx * c - vy * s2) * keep, (vx * s2 + vy * c) * keep, Math.min(v.z, 0) * 0.3);
              w = mul(w, 0.2); treeCool = 0.25;
              events.push({ type: "crowd", t, x: q.x, y: q.y, z: p.z });
              break;
            }
          }
        }
        // grandstands: solid
        if (hole.stands && hole.stands.length && treeCool <= 0 && !opts.noObstacles) {
          const q = g2();
          for (const st of hole.stands) {
            const rx = q.x - st.x, ry = q.y - st.y, along = -(rx * st.u.x + ry * st.u.y), across = rx * -st.u.y + ry * st.u.x;
            if (Math.abs(across) < st.w / 2 && Math.abs(along) < st.d / 2) {
              const k = Math.floor((along + st.d / 2) / (st.d / st.steps));
              if (p.z < st.base + (k + 1) * st.stepH + 0.3) {
                const nx = st.u.x, ny = -st.u.y, vn = v.x * nx + v.y * ny;   // bounce back toward the green
                v = v3((v.x - 1.5 * Math.min(0, vn) * nx) * 0.45, (v.y - 1.5 * Math.min(0, vn) * ny) * 0.45, Math.abs(v.z) * 0.3);
                treeCool = 0.25; events.push({ type: "crowd", t, x: q.x, y: q.y, z: p.z, stand: true });
                break;
              }
            }
          }
        }
        // v34 fantasy rock: spires (vertical cylinders) and arches (capsules along the arc) are solid
        if (hole.solids && hole.solids.length && !opts.noObstacles && rockCool <= 0) {
          const hit = solidHit(hole.solids, p, v, rYd);
          if (hit) { v = hit.v; w = mul(w, 0.5); rockCool = 0.04; events.push({ type: "rock", t, x: p.x, y: -p.y, z: p.z }); }
        }
        rockCool -= dt;
        // bushes / shrubs at ground level: soak up pace
        if (hole.shrubsNear && !opts.noObstacles) {
          const q = g2();
          for (const sh of hole.shrubsNear(q.x, q.y)) {
            const dx = q.x - sh.x, dy = q.y - sh.y;
            if (dx * dx + dy * dy < sh.r * sh.r && p.z < (sh.base || 0) + sh.h && !(shrubHit && shrubHit.has(sh))) {
              (shrubHit || (shrubHit = new Set())).add(sh);
              const keep = 0.25 + rng() * 0.45;
              v = v3(v.x * keep, v.y * keep, v.z * keep); w = mul(w, 0.5);
              events.push({ type: "tree", t, x: q.x, y: q.y, z: p.z, bush: true });
              break;
            }
          }
        }

        // ground contact
        const q = g2();
        const hG = hole.heightAt(q.x, q.y);
        const water = hole.waterAt(q.x, q.y);
        if (water && p.z <= water.level + rYd) {
          p.z = water.level;
          events.push({ type: "water", t, x: q.x, y: q.y, z: water.level });
          if (!carryPoint) { carryPoint = { x: q.x, y: q.y, z: water.level }; landSpeed = len(v); }
          result = "water"; record(true); break;
        }
        if (p.z <= hG + rYd && (v.z < 0 || t > 0.25)) {
          p.z = hG + rYd;
          // v25: always keep a frame AT the contact point. Frames are otherwise 60 Hz, so the played-back ball used to
          // turn round up to ~0.4 m short of / above the real pitch mark (the bounce looked like it happened in mid-air).
          if (v.z < 0) record(true);
          const surf = hole.surfaceAt(q.x, q.y);
          if (surf === "water") {   // v34: landed on the bank of a penalty area (e.g. a chasm wall above the lava): it's in
            events.push({ type: "water", t, x: q.x, y: q.y, z: hG });
            if (!carryPoint) { carryPoint = { x: q.x, y: q.y, z: hG }; landSpeed = len(v); }
            result = "water"; record(true); break;
          }
          if (!carryPoint) {
            carryPoint = { x: q.x, y: q.y, z: hG };
            landSpeed = len(v);
            landAngle = Math.atan2(-v.z, Math.hypot(v.x, v.y)) * 180 / Math.PI;
            if (opts.stopAtLanding) { result = "landed"; record(true); break; }
            // a steep, fast landing in soft sand plugs ("fried egg"): the ball stays in its pitch mark
            if (surf === "bunker" && landAngle > 38 && landSpeed > 14) {
              const wet = Golf.Env ? (Golf.Env.cond && Golf.Env.cond.moisture) || 0 : 0;
              const pc = (C.plugChance || 0) * U2.clamp((landAngle - 38) / 20, 0, 1) * U2.clamp((landSpeed - 14) / 12, 0.3, 1) * (1 + wet);
              if (rng() < pc) { events.push({ type: "plug", t, x: q.x, y: q.y }); plugged = true; result = "rest"; restSurface = "bunker"; record(true); break; }
            }
          }
          // direct hole-out (ball lands in the cup)
          if (pin && Math.hypot(q.x - pin.x, q.y - pin.y) < cupR && len(v) < (hole.flagIn === false ? 3.5 : 7)) {   // the flagstick stops a fast one
            events.push({ type: "holed", t, x: pin.x, y: pin.y });
            p = v3(pin.x, -pin.y, pin.z - 0.05); result = "holed"; record(true); break;
          }
          const S2 = Golf.Env && Golf.Env.surface ? Golf.Env.surface(surf) : (Golf.SURFACES[surf] || Golf.SURFACES.rough);
          const n = normalR(q.x, q.y);
          if (dot(v, n) < 0) {
            // --- Penner bounce: the impact plane tilts back by a crater angle ---
            const speed = len(v);
            const vh = sub(v, mul(n, dot(v, n)));
            const vhl = len(vh);
            const fwd = vhl > 1e-6 ? mul(vh, 1 / vhl) : d;
            const ax = norm(cross(fwd, n));                 // backspin axis for this motion
            const inAngle = Math.atan2(-dot(v, n), vhl) * 180 / Math.PI;
            const thc = (15.4 * (speed / 18.6) * (inAngle / 44.4)) * S2.crater * Math.PI / 180;
            contactN++;
            const skipping = contactN <= skips;
            const thetaC = Math.min(thc, 0.6) * (skipping ? 0.8 : 1);
            const nT = norm(sub(mul(n, Math.cos(thetaC)), mul(fwd, Math.sin(thetaC))));
            const tT = norm(cross(nT, ax));                 // tangent along motion in tilted frame
            const vn = dot(v, nT);                          // negative (into surface)
            const vt = dot(v, tT);
            // landing slope: into an upslope the turf grabs more spin, on a downslope it skids
            const nhAlong = n.x * fwd.x + n.y * fwd.y;            // < 0 = ground rises ahead (upslope)
            const slopeGrip = Golf.util.clamp(1 - 7 * nhAlong, 0.55, 1.6);
            const wbNow = dot(w, ax) * slopeGrip;
            const vnA = Math.abs(vn);
            const eP = vnA <= 20 ? 0.510 - 0.0375 * vnA + 0.000903 * vnA * vnA : 0.12;
            const e = skipping ? (contactN === 1 ? 0.14 : 0.11) * (L.bite > 1.3 ? 0.6 : L.bite > 1 ? 0.8 : 1) : Golf.util.clamp(eP * S2.eMul, 0.03, 0.7);
            // friction impulse toward the rolling condition, limited by mu*(1+e)*|vn|
            const vc = vt + r * wbNow;                      // contact-point slip speed
            const maxD = S2.mu * (skipping ? (L.check ? (backAllow < 0.12 ? 2.2 : 1.25) : 0.85) : 1) * (1 + e) * vnA;   // a spinner bites hard on the first hops
            let D = Math.sign(vc) * Math.min(Math.abs(vc) * 2 / 7, maxD);
            // lateral: spin about the travel direction (a tilted axis on a descending ball, i.e. draw/fade spin) grips sideways
            const wf = dot(w, fwd), vlat = dot(v, ax), vcl = vlat - r * wf;
            let Dl = Math.sign(vcl) * Math.min(Math.abs(vcl) * 2 / 7, maxD);
            const Dt = Math.hypot(D, Dl); if (Dt > maxD && Dt > 0) { D *= maxD / Dt; Dl *= maxD / Dt; }
            let vtNew = (vt - D) * (1 - S2.grassDrag);
            // no backward hop unless spin-back is earned. v25: the un-earned case keeps a short forward hop instead of
            // killing all horizontal speed at the contact (V24's ball "hit a wall" and bounced straight up).
            if (backAllow < 1 && vtNew < 0) vtNew = vtNew * backAllow + (1 - backAllow) * 0.08 * Math.max(0, vt);
            let wbNew = skipping ? wbNow * 0.9 : wbNow - 2.5 * D / r;
            const wfNew = wf + 2.5 * Dl / r, wn = dot(w, n);
            const vnNew = vnA * e;
            events.push({ type: "bounce", t, x: q.x, y: q.y, z: hG, surface: surf, vn: vnA });
            let vOut = add(add(mul(tT, vtNew), mul(nT, vnNew)), mul(ax, (vlat - Dl) * (1 - S2.grassDrag)));
            { // energy guard: a bounce never adds speed
              const vi = len(v), vo = len(vOut); if (vo > vi * 0.98 && vo > 0) vOut = mul(vOut, vi * 0.98 / vo);
            }
            { // backward motion off a bounce is limited by what the turf can do with the spin
              const al = vOut.x * d.x + vOut.y * d.y;   // relative to the shot's original direction
              const lim = (S2.maxBack ?? 1.5) * backAllow;
              if (al < -lim) vOut = sub(vOut, v3(d.x * (al + lim), d.y * (al + lim), 0));
            }
            const vOutN = dot(vOut, n);
            if ((vOutN < C.rollThreshold && !skipping) || contactN > (C.maxBounces || 40)) {
              mode = "roll";
              const hv = sub(vOut, mul(n, vOutN));
              const hl = Math.hypot(hv.x, hv.y);
              rollDir = hl > 1e-6 ? v3(hv.x / hl, hv.y / hl, 0) : v3(fwd.x, fwd.y, 0);
              v = v3(hv.x, hv.y, 0);
              // keep the spin relative to the original direction of travel
              const sameDir = rollDir.x * fwd.x + rollDir.y * fwd.y >= 0;
              rollDir = v3(fwd.x, fwd.y, 0);
              const rl = Math.hypot(rollDir.x, rollDir.y) || 1; rollDir = v3(rollDir.x / rl, rollDir.y / rl, 0);
              const fwdOk = fwd.x * d.x + fwd.y * d.y > 0;   // still travelling forward?
              wb = fwdOk ? wbNew * (C.spinAbsorb ?? 1) * (skips ? (L.bite || 1) * (1.6 + 2 * backAllow) : 1) : 0;
              sliding = fwdOk; maxBack = 0.65 * (S2.maxBack ?? 1.5) * backAllow * Math.sqrt(L.bite || 1) * Math.sqrt(L.spinBig || 1);   // ~2-3 yds back from where it stops going forward
              if (!fwdOk && backAllow > 0.1) {
                // already reversed on the hop (steep, high-spin landing): it still has the spin to draw back
                const vb = v.x * d.x + v.y * d.y, want = -maxBack * 0.9;
                if (vb > want) v = v3(v.x + d.x * (want - vb), v.y + d.y * (want - vb), 0);
              }
              void sameDir;
            } else {
              v = vOut;
              w = add(add(mul(ax, wbNew), mul(fwd, wfNew)), mul(n, wn * 0.8));   // keep every spin component (side spin decays a little)
            }
          }
        }
        record();
      } else {
        // ---------------- rolling / sliding on the surface ----------------
        const dt = opts.rollDt || C.rollDt;
        const q = g2();
        const surf = hole.surfaceAt(q.x, q.y);
        const water = hole.waterAt(q.x, q.y);
        if (water) {
          events.push({ type: "water", t, x: q.x, y: q.y, z: water.level });
          p.z = water.level; result = "water"; record(true); break;
        }
        const S2 = Golf.Env && Golf.Env.surface ? Golf.Env.surface(surf) : (Golf.SURFACES[surf] || Golf.SURFACES.rough);
        const n = normalR(q.x, q.y);
        const slope = v3(n.x * C.g, n.y * C.g, 0);        // downhill acceleration (m/s^2)
        let a = v3(0, 0, 0);
        const sp = Math.hypot(v.x, v.y);

        if (sliding && rollDir) {
          const along = v.x * rollDir.x + v.y * rollDir.y;
          const slip = along + r * wb;                       // contact-point speed along rollDir
          const mu = C.slideMu * (S2.slide ?? (surf === "bunker" ? 3 : surf === "rough" || surf === "deep" ? 1.8 : 1)) * (skips ? (L.bite || 1) * 1.5 : 1);
          if (Math.abs(slip) < 0.02) { sliding = false; }
          else {
            const sgn = Math.sign(slip);
            a = add(a, mul(rollDir, -sgn * mu * C.g));
            wb += -sgn * 2.5 * mu * C.g / r * dt;
            if (Math.sign(along + r * wb) !== sgn) sliding = false;
            // turf can only pull the ball back so fast
            const nb = v.x * d.x + v.y * d.y + a.x * dt * d.x + a.y * dt * d.y;   // vs. the shot's direction
            if (nb < -maxBack) { const vb = v.x * d.x + v.y * d.y; v = v3(v.x - d.x * (vb + maxBack), v.y - d.y * (vb + maxBack), 0); a = v3(slope.x, slope.y, 0); sliding = false; if (maxBack < 0.02) { v = v3(0, 0, 0); } }   // keep the sideways (slope) part
          }
          a = add(a, slope);
          if (sp > 1e-4) a = add(a, mul(v3(v.x / sp, v.y / sp, 0), -S2.rollRes * 0.5 - (sp > 2.2 ? ((C.turfDragV || {})[surf] || 0) * (sp - 2.2) * (sp - 2.2) * 0.5 : 0)));
        } else {
          a = add(a, mul(slope, 5 / 7));
          let rr = S2.rollRes / (L.roll || 1);
          // grain (bermuda greens): the ball rolls faster down-grain, slower into it, and drifts with it
          if (surf === "green" && cond.grain && sp > 1e-4) {
            const gx = cond.grain.x, gy = -cond.grain.y, along = (v.x * gx + v.y * gy) / sp;
            rr *= 1 - 0.12 * cond.grain.mag * along;
            a = add(a, v3(gx * cond.grain.mag * 0.05, gy * cond.grain.mag * 0.05, 0));
          }
          if (sp > 2.2) rr += ((C.turfDragV || {})[surf] || 0) * (sp - 2.2) * (sp - 2.2);
          if (sp > 1e-4) a = add(a, mul(v3(v.x / sp, v.y / sp, 0), -rr));
        }

        // stopping
        const slopeMag = Math.hypot(slope.x, slope.y) * 5 / 7;
        if (!sliding && sp < 0.03 && slopeMag < S2.rollRes * 0.95) {
          result = "rest"; restSurface = surf; record(true); break;
        }
        // v34: a ball inching down a cliff face in deep grass settles rather than creeping forever
        if (creepT < 0 || t - creepT > 2.5) {
          if (creepP && !sliding && surf !== "green" && surf !== "fringe" && Math.hypot(p.x - creepP.x, p.y - creepP.y) < 0.9 && Math.abs(p.z - creepP.z) < 1.5) { result = "rest"; restSurface = surf; record(true); break; }
          creepT = t; creepP = { x: p.x, y: p.y, z: p.z };
        }
        const prevSp = sp;
        v = v3(v.x + a.x * dt, v.y + a.y * dt, 0);
        // rolling resistance should stop, not reverse, the ball
        const nsp = Math.hypot(v.x, v.y);
        if (!sliding && prevSp > 0 && nsp > 0 && (v.x * (v.x - a.x * dt) + v.y * (v.y - a.y * dt)) < 0 && slopeMag < S2.rollRes) {
          v = v3(0, 0, 0);
        }
        const alongD = v.x * d.x + v.y * d.y;
        spinRec = sliding ? wb : -alongD / r;
        if (!movedBack && alongD < -0.05) { movedBack = true; events.push({ type: "spinback", t, x: p.x, y: -p.y }); }
        const zPrev = p.z, pPrev = p;
        p = v3(p.x + v.x * dt / YD, p.y + v.y * dt / YD, 0);
        const q2 = g2b();
        p.z = hole.heightAt(q2.x, q2.y) + rYd;
        t += dt; cupCool -= dt; rockCool -= dt;
        if (hole.solids && hole.solids.length && !opts.noObstacles && rockCool <= 0) {   // v34: a rolling ball caroms off rock too
          const hn = solidNormal2D(hole.solids, q2.x, q2.y, p.z, rYd);
          if (hn) {
            const pnx = hn.x, pny = -hn.y, vn = v.x * pnx + v.y * pny;
            if (vn < 0) { v = v3((v.x - 1.4 * vn * pnx) * 0.7, (v.y - 1.4 * vn * pny) * 0.7, 0); }
            p = pPrev; rockCool = 0.05; events.push({ type: "rock", t, x: q2.x, y: q2.y, z: p.z });
          }
        }
        // v34: the ground falls away faster than the ball can follow (a ledge or cliff): it flies off instead of
        // sticking to the rock face
        const spNow = Math.hypot(v.x, v.y);
        if (zPrev - p.z > Math.max(0.12, spNow * dt / YD * 0.9) && spNow > 0.6) {
          p.z = zPrev; mode = "air"; sliding = false; rollDir = null;
          w = v3(0, 0, 0); record(true); continue;
        }

        // cup
        if (pin && cupCool <= 0) {
          const dc = Math.hypot(q2.x - pin.x, q2.y - pin.y) * YD; // m
          // lip-in: ride the rim part of the way round, then fall in
          const lipIn = (sp0, sweep) => {
            const cx = pin.x, cy = -pin.y, ring = cupR * 0.86;
            let th = Math.atan2(p.y - cy, p.x - cx);
            const sg = Math.sign((p.x - cx) * v.y - (p.y - cy) * v.x) || 1;
            let om = Math.max(2.5, sp0 / (ring * YD)), left = sweep;
            events.push({ type: "lipin", t, x: q2.x, y: q2.y });
            while (left > 0) {
              const st = Math.min(left, om * dt); th += sg * st; left -= st;
              om = Math.max(2.5, om * (1 - 1.6 * dt));
              const k = 1 - left / sweep;
              p = v3(cx + Math.cos(th) * ring * (1 - 0.25 * k), cy + Math.sin(th) * ring * (1 - 0.25 * k), pin.z + rYd - 0.012 * k);
              t += dt; record();
            }
            events.push({ type: "holed", t, x: pin.x, y: pin.y });
            p = v3(pin.x, -pin.y, pin.z - 0.05); result = "holed"; record(true);
          };
          if (dc >= C.cupRadius && dc < C.cupRadius + 0.009) {   // dying ball hanging on the edge catches the lip
            const sp0 = Math.hypot(v.x, v.y), rx0 = (pin.x - q2.x) * YD, ry0 = -(pin.y - q2.y) * YD;
            const off0 = sp0 > 1e-4 ? Math.abs(rx0 * v.y - ry0 * v.x) / sp0 : 0;
            if (sp0 < 0.4 && off0 > C.cupRadius * 0.85 && rng() < 0.65) { lipIn(sp0, 0.9 + rng() * 1.3); break; }
          }
          if (dc < C.cupRadius) {
            const s = Math.hypot(v.x, v.y);
            // closest-approach offset of the ball's line from the cup center (m)
            const rx = (pin.x - q2.x) * YD, ry = -(pin.y - q2.y) * YD;
            const off = s > 1e-4 ? Math.abs(rx * v.y - ry * v.x) / s : 0;
            const vcap = (C.cupCaptureSpeed * (0.32 + 0.68 * Math.sqrt(Math.max(0, 1 - (off / C.cupRadius) ** 2))) + 0.2) * (hole.flagIn === false ? 1 : 1.2);   // flag in: a firm putt can hit the stick and drop
            if (s < vcap) {
              events.push({ type: "holed", t, x: pin.x, y: pin.y });
              p = v3(pin.x, -pin.y, pin.z - 0.05); result = "holed"; record(true); break;
            }
            if (off < C.cupRadius * 0.4) {
              // too firm, dead center: hops the back edge and keeps going (slower)
              v = v3(v.x * 0.8, v.y * 0.8, 0);
              events.push({ type: "lip", t, x: q2.x, y: q2.y, over: true });
            } else if (s < vcap * 2.1 && rng() < Math.min(0.95, (2.1 - s / vcap) / 0.9) * (1.25 - 0.4 * off / C.cupRadius)) {
              // a touch too firm on the edge: spins round the lip and drops
              lipIn(s, 1.3 + (s / vcap - 1) * 4 + rng() * 1.2); break;
            } else {
              // glancing: lips out, deflected around the rim
              const side = Math.sign(rx * v.y - ry * v.x) || 1;
              const ang = -side * (0.3 + 0.7 * off / C.cupRadius);
              const c = Math.cos(ang), sn = Math.sin(ang);
              v = v3((v.x * c - v.y * sn) * 0.7, (v.x * sn + v.y * c) * 0.7, 0);
              events.push({ type: "lip", t, x: q2.x, y: q2.y });
            }
            cupCool = 0.3;
          }
        }
        record();
      }
    }

    const restG = { x: p.x, y: -p.y, z: p.z };
    if (plugged) events.push({ type: "plugged", t, x: restG.x, y: restG.y });
    if (result === "rest") {
      restSurface = restSurface || hole.surfaceAt(restG.x, restG.y);
      if (restSurface === "oob") result = "oob";
    }
    if (result === "timeout") restSurface = hole.surfaceAt(restG.x, restG.y);
    const carry = carryPoint ? Math.hypot(carryPoint.x - startG.x, carryPoint.y - startG.y) : 0;
    return {
      frames, events, result, rest: restG, restSurface,
      carry, carryPoint, total: Math.hypot(restG.x - startG.x, restG.y - startG.y),
      apex: maxZ - L.pos.z, apexPoint, landAngle, landSpeed, flightTime, duration: t, launch: L, plugged,
    };
  }

  const Physics = {
    simulate, FLAT, standardRho, aero, viscosity,
    /** Carry (yds) on the flat range, standard air, no wind. */
    flatCarry(speed, launchDeg, spinRpm) {
      return simulate({ pos: { x: 0, y: 0, z: 0 }, speed, launchDeg, dir: 0, spinRpm, tiltDeg: 0 }, FLAT, { rho: standardRho(), noWind: true, stopAtLanding: true }).carry;
    },
    flatShot(speed, launchDeg, spinRpm) {
      const s = simulate({ pos: { x: 0, y: 0, z: 0 }, speed, launchDeg, dir: 0, spinRpm, tiltDeg: 0 }, FLAT, { rho: standardRho(), noWind: true });
      return { carry: s.carry, total: s.total, apex: s.apex, landAngle: s.landAngle, flightTime: s.flightTime };
    },
    /** Sample a timeline at time t (linear interpolation). */
    sample(frames, t) {
      if (t <= frames[0].t) return frames[0];
      const last = frames[frames.length - 1];
      if (t >= last.t) return last;
      let lo = 0, hi = frames.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid; }
      const a = frames[lo], b = frames[hi], f = (t - a.t) / (b.t - a.t || 1);
      return { t, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, m: b.m };
    },
  };

  Golf.Physics = Physics;
})();
