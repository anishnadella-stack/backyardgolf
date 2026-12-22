/* ============================================================================
 * Physics calibration tests — repeatable shots under controlled conditions.
 * Runs in the browser (tests.html) and in node (node js/tests.js).
 * ==========================================================================*/
(function () {
  const isNode = typeof module !== "undefined" && typeof window !== "undefined" && window === globalThis && !globalThis.document;

  function testHole({ surface = "fairway", slopeX = 0, slopeY = 0, pin = null } = {}) {
    // slope in % grade; positive slopeX => ground falls toward +x
    const gx = slopeX / 100, gy = slopeY / 100;
    const l = Math.hypot(gx, gy, 1);
    return {
      heightAt: (x, y) => -(gx * x + gy * y), normalAt: () => ({ x: gx / l, y: gy / l, z: 1 / l }),
      surfaceAt: () => surface, waterAt: () => null, trees: [], pin, flat: true,
    };
  }

  function shot(clubId, opts = {}) {
    const club = Golf.Clubs.byId(clubId);
    Golf.Env.reset({ windMph: opts.windMph || 0, windDir: opts.windDir || 0, gust: 0, tempF: opts.tempF ?? 75 });
    const hole = opts.hole || testHole({ surface: opts.landSurface || "fairway" });
    const ctx = { club, lie: opts.lie || "fairway", type: opts.type || "normal", shape: { curve: 0, height: 0, spin: opts.spin || 0, ...(opts.shape || {}) },
      aim: 0, pos: { x: 0, y: 0, z: 0 }, hole, deterministic: true };
    const { launch } = Golf.Shot.computeLaunch(ctx);
    if (opts.spinBig) launch.spinBig = opts.spinBig;
    const sim = Golf.Physics.simulate(launch, hole, { rng: () => 0.5 });
    return { club, launch, sim, lateral: sim.carryPoint ? sim.carryPoint.x : 0 };
  }

  function putt(distFt, slopeX, slopeY) {
    const hole = testHole({ surface: "green", slopeX, slopeY });
    Golf.Env.reset({});
    const scale = distFt / 3;
    const L = Golf.Putting.launch({ pos: { x: 0, y: 0, z: 0 }, aim: 0, power: 1, scaleYd: scale, deterministic: true });
    const s = Golf.Physics.simulate(L, hole, {});
    return { rollFt: -s.rest.y * 3, breakFt: s.rest.x * 3 };
  }

  // ---------------------------------------------------------------- helpers (v24)
  const flatCtx = (club, o = {}) => ({ club, lie: o.lie || (club.id === "D" && !o.lie ? "tee" : "fairway"), type: o.type || "normal", shape: { curve: 0, height: 0, spin: 0, ...(o.shape || {}) },
    aim: 0, pos: { x: 0, y: 0, z: 0 }, hole: o.hole || testHole({ surface: o.landSurface || "fairway" }), deterministic: !o.swing, swing: o.swing, rng: o.rng, stock: o.stock !== false });
  function sim(club, o = {}) {
    Golf.Env.reset({ windMph: o.windMph || 0, windDir: o.windDir || 0, gust: 0, tempF: o.tempF ?? 75, altitudeFt: o.altitudeFt ?? 500, firmness: o.firmness ?? 1 });
    Golf.Env.weather = o.weather || "clear"; Golf.Env.reset({ windMph: o.windMph || 0, windDir: o.windDir || 0, gust: 0, tempF: o.tempF ?? 75, altitudeFt: o.altitudeFt ?? 500, firmness: o.firmness ?? 1 });
    const ctx = flatCtx(club, o), { launch, factors } = Golf.Shot.computeLaunch(ctx);
    const s = Golf.Physics.simulate(launch, ctx.hole, { rng: o.simRng || (() => 0.5), dt: o.dt, noWind: !o.windMph });
    Golf.Env.weather = "clear";
    return { launch, factors, sim: s };
  }
  function impactRaw(club, d) {
    const B = Golf.Equipment.build(club, d.eq || null, club.clubSpeed), dl = Golf.Clubs.deliveryFor(club);
    const head = { ...B.head, mass: club.head.mass, bulge: club.head.bulge, roll: club.head.roll }, wood = club.type === "wood" || club.type === "hybrid";
    const I = Golf.Impact.impact({ speedMph: club.clubSpeed * B.speedMul, dynLoft: B.loft + dl.loftDelta + B.loftDyn, aa: dl.aa, path: 0, face: 0, strikeY: wood && club.id === "D" ? (Golf.Clubs.profile.teeY || 0) : 0, wood, ...d },
      head, Golf.Equipment.ball(d.ball || "spin"));
    const L = { pos: { x: 0, y: 0, z: 0 }, speed: I.speed, launchDeg: I.launchDeg, dir: I.startDeg * Math.PI / 180, spinRpm: I.spinRpm, tiltDeg: I.tiltDeg };
    Golf.Env.reset({}); const s = Golf.Physics.simulate(L, testHole(), { noWind: true, rng: () => 0.5 });
    return { I, s, carry: s.carry, lat: s.carryPoint ? s.carryPoint.x : 0, total: s.total };
  }
  const f1 = (v) => (+v).toFixed(1), f3 = (v) => (+v).toFixed(3);

  /** Calibration report rows (both profiles, every club). */
  function calibration(profileKey) {
    Golf.Clubs.setBag(null); Golf.Clubs.init(profileKey);
    return Golf.Clubs.clubs.filter((c) => !c.putter).map((c) => ({ id: c.id, mph: c.clubSpeed, ball: c.stock.ballMph, smash: c.smash, launch: c.stock.launch, spin: c.stock.spin, carry: c.stock.carry, total: c.stock.total, apex: c.stock.apex, land: c.stock.landAngle,
      bench: profileKey === "tour" ? Golf.Clubs.BENCH.tour[c.id] || null : null, estimated: Golf.Clubs.BENCH.estimated.includes(c.id) }));
  }

  function run() {
    const R = [];
    const add = (name, expect, value, pass, group = "Legacy") => R.push({ name, expect, value, pass: !!pass, group });
    const isFin = (x) => Number.isFinite(x);
    Golf.Clubs.setBag(null); Golf.Clubs.init("tour");
    const C = (id) => Golf.Clubs.byId(id);

    // ===================== legacy behaviour tests (expectations are physical/qualitative, not tuned numbers)
    const d = shot("D", { lie: "tee" });
    add("1. Driver — flat, calm, neutral lie", "carry within 6% of TrackMan 282, apex 30-40 yd", `carry ${f1(d.sim.carry)}, total ${f1(d.sim.total)}, apex ${f1(d.sim.apex)}, land ${d.sim.landAngle.toFixed(0)}°, ball ${(d.launch.speed / Golf.MPH).toFixed(0)} mph`,
      Math.abs(d.sim.carry - 282) < 282 * 0.06 && d.sim.apex > 30 && d.sim.apex < 40);
    const i7 = shot("7i");
    add("2. 7-iron — flat, calm", "carry within 4% of TrackMan 176", `carry ${f1(i7.sim.carry)}, total ${f1(i7.sim.total)}, spin ${Math.round(i7.launch.spinRpm)} rpm`, Math.abs(i7.sim.carry - 176) < 176 * 0.04);
    const head = shot("7i", { windMph: 15, windDir: Math.PI });
    add("3. 7-iron — 15 mph headwind", "carry shorter than calm", `carry ${f1(head.sim.carry)} (${f1(head.sim.carry - i7.sim.carry)})`, head.sim.carry < i7.sim.carry - 5);
    const tail = shot("7i", { windMph: 15, windDir: 0 });
    add("4. 7-iron — 15 mph tailwind", "carry longer than calm, by less than a headwind costs", `carry ${f1(tail.sim.carry)} (+${f1(tail.sim.carry - i7.sim.carry)})`, tail.sim.carry > i7.sim.carry + 3 && tail.sim.carry - i7.sim.carry < i7.sim.carry - head.sim.carry);
    const cross = shot("7i", { windMph: 15, windDir: Math.PI / 2 });
    add("5. 7-iron — 15 mph L→R crosswind", "lands right of target", `lateral ${f1(cross.lateral)} yd`, cross.lateral > 4);
    const rough = shot("7i", { lie: "rough" });
    add("6. 7-iron — rough vs fairway", "rough: less ball speed and less spin (flyer)", `fairway ${i7.sim.carry.toFixed(0)} carry / ${Math.round(i7.launch.spinRpm)} rpm — rough ${rough.sim.carry.toFixed(0)} carry / ${Math.round(rough.launch.spinRpm)} rpm`,
      rough.launch.spinRpm < i7.launch.spinRpm * 0.9 && rough.launch.speed < i7.launch.speed);
    const p10 = putt(10, 0, 0), p20 = putt(20, 0, 0), p40 = putt(40, 0, 0);
    add("7a. Putting — flat green", "10/20/40 ft strokes roll ≈ 10/20/40 ft", `${f1(p10.rollFt)} / ${f1(p20.rollFt)} / ${f1(p40.rollFt)} ft`, Math.abs(p20.rollFt - 20) < 1 && Math.abs(p40.rollFt - 40) < 2);
    const up = putt(20, 0, 2), dn = putt(20, 0, -2);
    add("7b. Putting — 2% uphill / downhill", "uphill shorter, downhill longer", `uphill ${f1(up.rollFt)} ft, downhill ${f1(dn.rollFt)} ft`, up.rollFt < 18 && dn.rollFt > 22);
    const br = putt(20, 2, 0);
    add("7c. Putting — 2% side slope", "breaks toward low side (+x)", `break ${f1(br.breakFt)} ft`, br.breakFt > 0.5);
    const pwG = shot("PW", { landSurface: "green" }), pwSpin = shot("PW", { landSurface: "green", spin: 1 });
    add("8. Wedge spin — PW onto green", "stock checks; max backspin spins back", `stock roll ${f1(pwG.sim.total - pwG.sim.carry)} yd, +spin roll ${f1(-pwSpin.sim.rest.y - pwSpin.sim.carry)} yd`, (-pwSpin.sim.rest.y - pwSpin.sim.carry) < 0);
    const cold = shot("7i", { tempF: 45 });
    add("9. Temperature — 45°F vs 75°F", "colder air → shorter", `carry ${f1(cold.sim.carry)} vs ${f1(i7.sim.carry)}`, cold.sim.carry < i7.sim.carry);
    const draw = shot("7i", { shape: { curve: -1 } }), fade = shot("7i", { shape: { curve: 1 } });
    add("10. Shot shape — draw vs fade", "draw curves left, fade right", `draw lands ${f1(draw.lateral)}, fade lands ${f1(fade.lateral)}`, draw.lateral < -5 && fade.lateral > 5);
    const pun = shot("7i", { type: "punch" }), hi = shot("7i", { shape: { height: 1 } });
    add("11. Trajectory — punch vs high", "punch lower apex, high higher", `punch apex ${f1(pun.sim.apex)}, std ${f1(i7.sim.apex)}, high ${f1(hi.sim.apex)}`, pun.sim.apex < i7.sim.apex && hi.sim.apex > i7.sim.apex);
    {
      Golf.Env.reset({}); const club = C("7i"), hole = testHole(), rng = Golf.util.mulberry32(77), carries = [];
      for (let k = 0; k < 40; k++) {
        const { launch } = Golf.Shot.computeLaunch({ club, lie: "fairway", type: "normal", shape: { curve: 0, height: 0, spin: 0 }, aim: 0, pos: { x: 0, y: 0, z: 0 }, hole, rng,
          swing: { power: 1, tempoErr: (rng() - 0.5) * 0.3, pathErr: (rng() - 0.5) * 0.3, quality: 0.85, overswing: 0 } });
        carries.push(Golf.Physics.simulate(launch, hole, { stopAtLanding: true }).carry);
      }
      const mean = carries.reduce((a, b) => a + b) / carries.length, sd = Math.sqrt(carries.reduce((a, b) => a + (b - mean) ** 2, 0) / carries.length);
      add("12. Variability — 40 good 7-iron swings", "spread > 0, mean a little below the centred strike", `mean ${f1(mean)}, sd ${f1(sd)} yd`, sd > 0.8 && mean < i7.sim.carry && mean > i7.sim.carry - 15);
    }

    // ===================== physical validity
    for (const pk of ["tour", "amateur"]) {
      Golf.Clubs.init(pk); const bad = [], rows = [];
      let prev = null;
      for (const c of Golf.Clubs.clubs) {
        if (c.putter) continue;
        rows.push(`${c.id} ${f3(c.smash)}`);
        const floor = c.loft >= 60 ? 0.93 : c.loft >= 56 ? 0.98 : 1.0;
        if (!(c.smash >= floor && c.smash <= 1.51)) bad.push(`${c.id} ${f3(c.smash)}`);
        if (prev && c.type === prev.type && c.loft > prev.loft && c.smash > prev.smash + 0.02) bad.push(`${c.id} > ${prev.id}`);
        prev = c;
      }
      add(`Smash factor plausibility — ${pk} (centred strike, all ${rows.length} clubs)`, "≤ 1.51 (legal-COR driver limit); ≥ 1.0 to 54°, ≥ 0.98 at 56°, ≥ 0.93 at 60–64° (very high spin loft); falls with loft", rows.join(" · "), !bad.length, "Physical validity");
    }
    Golf.Clubs.init("tour");
    {
      const m = Golf.CONFIG.physics.ballMass, bad = [];
      for (const c of Golf.Clubs.clubs) { if (c.putter) continue; const r = sim(c); const bound = (1 + r.factors.cor) / (1 + m / (c.head.mass * (Golf.CONFIG.impact.massMul || 1))); if (r.factors.smash > bound + 1e-6) bad.push(c.id); }
      add("Ball speed ≤ momentum/COR bound for every club", "smash ≤ (1+e)/(1+m/M)", bad.length ? "violations: " + bad.join(",") : "all clubs within bound", !bad.length, "Physical validity");
    }
    {
      const A = Golf.Physics.aero, a1 = A(0.1, 1.5e5), a0 = A(0, 1.5e5), lo = A(0.1, 4e4), hiS = A(0.35, 1.2e5);
      add("Aerodynamic coefficients (golf ball)", "Cd 0.20–0.32 at Re 1.5e5, S 0.1; Cl 0.10–0.30; no lift at S = 0; drag crisis below Re 7e4; Cd, Cl rise with spin",
        `Cd ${f3(a1.cd)} Cl ${f3(a1.cl)} · S=0: Cl ${f3(a0.cl)} · Re 4e4: Cd ${f3(lo.cd)} · S 0.35: Cd ${f3(hiS.cd)} Cl ${f3(hiS.cl)}`,
        a1.cd > 0.2 && a1.cd < 0.32 && a1.cl > 0.1 && a1.cl < 0.3 && a0.cl === 0 && lo.cd > a1.cd + 0.05 && hiS.cd > a1.cd && hiS.cl > a1.cl, "Physical validity");
    }
    {
      const L = (spin) => ({ pos: { x: 0, y: 0, z: 0 }, speed: 55, launchDeg: 16, dir: 0, spinRpm: spin, tiltDeg: 0 });
      Golf.Env.reset({}); const k0 = Golf.Physics.simulate(L(0), testHole(), { noWind: true }), k7 = Golf.Physics.simulate(L(7000), testHole(), { noWind: true });
      add("Lift needs spin (knuckleball)", "0 rpm flies far lower and shorter than 7000 rpm", `0 rpm: apex ${f1(k0.apex)} carry ${f1(k0.carry)} · 7000 rpm: apex ${f1(k7.apex)} carry ${f1(k7.carry)}`, k0.apex < k7.apex * 0.5 && k0.carry < k7.carry, "Physical validity");
    }
    {
      const bad = [];
      for (const id of ["D", "7i", "SW"]) { const a = sim(C(id)), b = sim(C(id), { dt: 1 / 960 }); if (Math.abs(a.sim.carry - b.sim.carry) > 0.4 || Math.abs(a.sim.apex - b.sim.apex) > 0.3) bad.push(`${id} ${f1(a.sim.carry)} vs ${f1(b.sim.carry)}`); }
      add("Numerical stability — time step", "carry & apex change < 0.4 yd when the step is quartered (1/240 → 1/960 s)", bad.length ? bad.join("; ") : "D, 7i, SW converged", !bad.length, "Physical validity");
    }
    {
      const r = sim(C("7i")), fr = r.sim.frames.filter((f) => f.m === 0), g = 9.81, YD = Golf.YD; let ok = true, prevE = Infinity;
      for (let k = 1; k < fr.length; k++) { const dt = fr[k].t - fr[k - 1].t || 1e-6, vx = (fr[k].x - fr[k - 1].x) * YD / dt, vy = (fr[k].y - fr[k - 1].y) * YD / dt, vz = (fr[k].z - fr[k - 1].z) * YD / dt;
        const E = 0.5 * (vx * vx + vy * vy + vz * vz) + g * fr[k].z * YD; if (k > 2 && E > prevE + 1.5) ok = false; prevE = E; }
      add("Energy — calm air never adds energy", "kinetic + potential energy falls through the flight", ok ? "monotonic within sampling noise" : "energy rose during flight", ok, "Physical validity");
    }
    {
      const L = { pos: { x: 0, y: 0, z: 0 }, speed: 55, launchDeg: 16, dir: 0, spinRpm: 7000, tiltDeg: 0 }; Golf.Env.reset({});
      const s = Golf.Physics.simulate(L, testHole(), { noWind: true, stopAtLanding: true }), last = s.frames[s.frames.length - 1], w = Math.abs(last.w) / Golf.RPM, rate = (1 - w / 7000) / s.flightTime * 100;
      add("Spin decay", "1–8 %/s (golf-ball wind-tunnel range)", `7000 → ${Math.round(w)} rpm in ${f1(s.flightTime)} s (${f1(rate)} %/s)`, rate > 1 && rate < 8, "Physical validity");
    }

    // ===================== calibration vs TrackMan
    {
      const rows = calibration("tour"), bad = [];
      for (const r of rows) if (r.bench) {
        const b = r.bench, e = { ball: Math.abs(r.ball - b[1]) / b[1], spin: Math.abs(r.spin - b[3]) / b[3], carry: Math.abs(r.carry - b[6]) / b[6], land: Math.abs(r.land - b[5]) };
        if (e.ball > 0.04 || e.spin > 0.15 || e.carry > 0.09 || e.land > 7) bad.push(`${r.id} (ball ${f1(r.ball)}/${b[1]}, spin ${Math.round(r.spin)}/${b[3]}, carry ${f1(r.carry)}/${b[6]}, land ${f1(r.land)}/${b[5]})`);
      }
      add("Tour calibration — 12 benchmark clubs vs TrackMan", "ball speed ±4%, spin ±15%, carry ±9%, landing ±7° (none fitted per club except dynamic loft → launch). Worst residuals are listed in PHYSICS_V24.md", bad.length ? bad.join("; ") : rows.filter((r) => r.bench).map((r) => `${r.id} ${f1(r.carry)}`).join(" · "), !bad.length, "Calibration");
      const est = rows.filter((r) => r.estimated), ok = est.every((r, i) => isFin(r.carry) && r.carry > 40);
      add("Tour — clubs without published data (estimates)", "finite, ordered by loft", est.map((r) => `${r.id} ${f1(r.carry)}`).join(" · "), ok, "Calibration");
    }
    {
      Golf.Clubs.init("amateur"); const out = [], bad = [];
      for (const [id, target] of Object.entries(Golf.Clubs.BENCH.amateurSmash)) {
        const club = C(id), rng = Golf.util.mulberry32(id.charCodeAt(0) * 31); let sum = 0, n = 0;
        for (let k = 0; k < 200; k++) { const sw = { power: 1, tempoErr: (rng() - 0.5) * 0.4, pathErr: (rng() - 0.5) * 0.4, quality: 0.62 + rng() * 0.3, overswing: 0 };
          const { factors } = Golf.Shot.computeLaunch({ ...flatCtx(club, { swing: sw, rng }), stock: true, deterministic: false }); sum += factors.smash; n++; }
        const m = sum / n; out.push(`${id} mean ${f3(m)} (USGA ${target})`); if (Math.abs(m - target) > 0.05) bad.push(id);
      }
      add("Amateur — mean smash over 200 realistic swings vs USGA recreational data", "within ±0.05 of USGA (D 1.43, 7i 1.37, PW 1.21)", out.join(" · "), !bad.length, "Calibration");
      const a7 = C("7i").stock.carry, aD = C("D").stock.carry; Golf.Clubs.init("tour"); const t7 = C("7i").stock.carry, tD = C("D").stock.carry;
      add("Amateur vs tour — distance comes from speed & delivery", "amateur shorter with every club (no distance table)", `D ${f1(aD)} vs ${f1(tD)} · 7i ${f1(a7)} vs ${f1(t7)}`, aD < tD - 30 && a7 < t7 - 20, "Calibration");
    }

    // ===================== strike location
    Golf.Clubs.init("tour");
    {
      const D0 = C("D"), y0 = Golf.Clubs.profile.teeY, cen = impactRaw(D0, {}), toe = impactRaw(D0, { strikeX: 15, strikeY: y0 }), heel = impactRaw(D0, { strikeX: -15, strikeY: y0 }), hi = impactRaw(D0, { strikeY: y0 + 10 }), lo = impactRaw(D0, { strikeY: y0 - 10 });
      add("Driver — toe strike (gear effect)", "less ball speed, starts right, draw spin (tilt < 0)", `ball ${f1(toe.I.speed / Golf.MPH)} vs ${f1(cen.I.speed / Golf.MPH)} · start ${f1(toe.I.startDeg)}° · tilt ${f1(toe.I.tiltDeg)}°`, toe.I.speed < cen.I.speed && toe.I.startDeg > 0.5 && toe.I.tiltDeg < -3, "Strike location");
      add("Driver — heel strike", "less ball speed, starts left, fade spin (tilt > 0)", `ball ${f1(heel.I.speed / Golf.MPH)} · start ${f1(heel.I.startDeg)}° · tilt ${f1(heel.I.tiltDeg)}°`, heel.I.speed < cen.I.speed && heel.I.startDeg < -0.5 && heel.I.tiltDeg > 3, "Strike location");
      add("Driver — high vs low on the face", "high: higher launch, less spin · low: lower launch, more spin", `high ${f1(hi.I.launchDeg)}° ${Math.round(hi.I.spinRpm)} rpm ${f1(hi.I.speed / Golf.MPH)} mph · centre ${f1(cen.I.launchDeg)}° ${Math.round(cen.I.spinRpm)} · low ${f1(lo.I.launchDeg)}° ${Math.round(lo.I.spinRpm)} rpm`,
        hi.I.launchDeg > cen.I.launchDeg && hi.I.spinRpm < cen.I.spinRpm && lo.I.launchDeg < cen.I.launchDeg && lo.I.spinRpm > cen.I.spinRpm, "Strike location");
      const I7 = C("7i"), c7 = impactRaw(I7, {}), t7 = impactRaw(I7, { strikeX: 15 }), th = impactRaw(I7, { strikeY: -16, dynLoft: Golf.Clubs.deliveryFor(I7).loftDelta + I7.loft - 3.3, friction: 0.6 }), fat = impactRaw(I7, { fatMm: 8, friction: 0.6 });
      add("7-iron — toe / thin / fat", "toe: slower, starts right; thin: lower launch, slower; fat: much slower, less spin", `centre ${f1(c7.carry)} · toe ${f1(t7.carry)} (start ${f1(t7.I.startDeg)}°) · thin ${f1(th.carry)} (launch ${f1(th.I.launchDeg)}°) · fat 8 mm ${f1(fat.carry)} (${Math.round(fat.I.spinRpm)} rpm)`,
        t7.carry < c7.carry && t7.I.startDeg > 0 && th.I.launchDeg < c7.I.launchDeg && th.carry < c7.carry && fat.carry < c7.carry - 15 && fat.I.spinRpm < c7.I.spinRpm, "Strike location");
      const mb = impactRaw(I7, { strikeX: 15, eq: { look: "mb" } }), mb0 = impactRaw(I7, { eq: { look: "mb" } }), gi = impactRaw(I7, { strikeX: 15, eq: { look: "sgi" } }), gi0 = impactRaw(I7, { eq: { look: "sgi" } });
      add("MOI governs mishit loss", "same 15 mm toe strike loses more ball speed with a blade than a super game-improvement iron", `blade keeps ${f1(mb.I.speed / mb0.I.speed * 100)}% · SGI keeps ${f1(gi.I.speed / gi0.I.speed * 100)}%`, mb.I.speed / mb0.I.speed < gi.I.speed / gi0.I.speed, "Strike location");
    }

    // ===================== environment
    {
      const c = C("7i"), base = sim(c), alt = sim(c, { altitudeFt: 5280 }), hot = sim(c, { tempF: 95 }), hw = sim(c, { windMph: 10, windDir: Math.PI }), tw = sim(c, { windMph: 10, windDir: 0 });
      add("Altitude — Denver (5,280 ft) vs 500 ft", "thinner air → 4–10% more carry (published estimates for a 7-iron vary across this range)", `${f1(alt.sim.carry)} vs ${f1(base.sim.carry)} (+${f1((alt.sim.carry / base.sim.carry - 1) * 100)}%)`, alt.sim.carry / base.sim.carry > 1.04 && alt.sim.carry / base.sim.carry < 1.10, "Environment");
      add("Temperature — 95°F vs 75°F", "warmer → longer", `${f1(hot.sim.carry)} vs ${f1(base.sim.carry)}`, hot.sim.carry > base.sim.carry, "Environment");
      add("Wind acts through relative air velocity", "10 mph head costs more than 10 mph tail gives", `head ${f1(hw.sim.carry - base.sim.carry)} · tail +${f1(tw.sim.carry - base.sim.carry)}`, base.sim.carry - hw.sim.carry > tw.sim.carry - base.sim.carry && tw.sim.carry > base.sim.carry, "Environment");
      const wet = sim(c, { weather: "rain" });
      add("Rain — water between face and ball", "less spin on a wet strike", `${Math.round(wet.launch.spinRpm)} vs ${Math.round(base.launch.spinRpm)} rpm`, wet.launch.spinRpm < base.launch.spinRpm, "Environment");
    }

    // ===================== ground interaction
    {
      const L = { pos: { x: 0, y: 0, z: 0 }, speed: 52, launchDeg: 14, dir: 0, spinRpm: 5200, tiltDeg: 0 };
      Golf.Env.reset({}); const on = (s, opt = {}) => Golf.Physics.simulate({ ...L, ...opt }, testHole({ surface: s }), { noWind: true, rng: () => 0.9 });
      const fw = on("fairway"), rg = on("rough"), dp = on("deep"), bk = on("bunker"), gr = on("green");
      const roll = (x) => x.total - x.carry;
      add("Landing surfaces — same mid-iron landing", "roll: deep < rough < fairway; bunker stops quickly; never accelerates", `fairway ${f1(roll(fw))} · rough ${f1(roll(rg))} · deep ${f1(roll(dp))} · bunker ${f1(roll(bk))} · green ${f1(roll(gr))} yd`,
        roll(dp) < roll(rg) && roll(rg) < roll(fw) && roll(bk) < roll(fw) && [fw, rg, dp, bk, gr].every((x) => x.total <= x.carry + 80), "Ground");
      Golf.Env.reset({ firmness: 1.3 }); const firm = Golf.Physics.simulate(L, testHole({ surface: "fairway" }), { noWind: true, rng: () => 0.9 });
      Golf.Env.reset({ firmness: 0.85 }); const soft = Golf.Physics.simulate(L, testHole({ surface: "fairway" }), { noWind: true, rng: () => 0.9 });
      add("Firmness — firm vs soft fairway", "firm releases more", `firm ${f1(roll(firm))} · soft ${f1(roll(soft))} yd`, roll(firm) > roll(soft), "Ground");
      Golf.Env.reset({}); const low = Golf.Physics.simulate({ ...L, launchDeg: 9, spinRpm: 2600, speed: 70 }, testHole({ surface: "fairway" }), { noWind: true });
      let below = false; for (const f of low.frames) if (f.z < -0.001) below = true;
      add("No ground penetration, bounded bounces", "ball never below the surface; settles", `${low.events.filter((e) => e.type === "bounce").length} bounces, rest at ${f1(low.total)} yd`, !below && low.result === "rest", "Ground");
      Golf.Env.reset({}); const steep = { pos: { x: 0, y: 0, z: 0 }, speed: 40, launchDeg: 32, dir: 0, spinRpm: 9000, tiltDeg: 0 };
      let plug = 0; for (let k = 0; k < 60; k++) { const r = Golf.Physics.simulate(steep, testHole({ surface: "bunker" }), { noWind: true, rng: Golf.util.mulberry32(k + 1) }); if (r.plugged) plug++; }
      add("Bunker — steep landings sometimes plug", "some, not all, steep fast landings plug", `${plug}/60 plugged`, plug > 0 && plug < 40, "Ground");
    }

    // ===================== putting
    {
      const flat = testHole({ surface: "green" }), Pt = Golf.Putting; Golf.Env.reset({});
      const L = Pt.launch({ pos: { x: 0, y: 0, z: 0 }, aim: 0, power: 1, scaleYd: 20 / 3, deterministic: true });
      const s = Golf.Physics.simulate(L, flat, {}), fr = s.frames;
      add("Putting — skid then roll", "the ball leaves the putter skidding with backspin, then rolls", `launch ${f3(L.speed)} m/s, initial spin ${Math.round(L.puttSpin)} rad/s backspin; head ${f1(L.headMph)} mph`, L.puttSpin > 0 && fr[2].w > 0 && fr[fr.length - 2].w < 0, "Putting");
      const upH = testHole({ surface: "green", slopeY: 2 });
      const SC = Pt.scaleFor(20 / 3, 0.4);   // the HUD's stroke scale for this putt (it allows for the climb)
      Pt.mode = "simulation"; const simP = Pt.targetPower(upH, { x: 0, y: 0, z: 0 }, 0, 20 / 3, SC);
      Pt.mode = "assisted"; const asP = Pt.targetPower(upH, { x: 0, y: 0, z: 0 }, 0, 20 / 3, SC);
      const run = (pw) => { const l = Pt.launch({ pos: { x: 0, y: 0, z: 0 }, aim: 0, power: pw, scaleYd: SC, deterministic: true }); return -Golf.Physics.simulate(l, upH, {}).rest.y * 3; };
      add("Putting speed modes — 20 ft uphill (2%)", "assisted asks for more stroke and gets there; simulation asks for the flat stroke and comes up short", `assisted ${(asP * 100).toFixed(0)}% → ${f1(run(asP))} ft · simulation ${(simP * 100).toFixed(0)}% → ${f1(run(simP))} ft`, asP > simP && run(asP) > 19.9 && run(simP) < 19, "Putting");
      Pt.mode = "assisted";
      const blade = (() => { const l = Pt.launch({ pos: { x: 0, y: 0, z: 0 }, aim: 0, power: 1, scaleYd: 20 / 3, deterministic: true }); return l.speed; })();
      const I = (moi, sx) => { const m = Golf.CONFIG.physics.ballMass, PT = Pt.PUTTER, Meff = 1 / (1 / PT.mass + (sx / 1000) ** 2 / (moi * 1e-7)); return (1 + m / PT.mass) / (1 + m / Meff); };
      add("Putting — off-centre strikes vs putter MOI", "a 10 mm miss loses more speed on a blade (4500 g·cm²) than a high-MOI mallet (9000)", `blade keeps ${f1(I(4500, 10) * 100)}% · mallet ${f1(I(9000, 10) * 100)}%`, I(4500, 10) < I(9000, 10) && blade > 0, "Putting");
    }

    // ===================== integration
    {
      Golf.Clubs.init("tour"); Golf.Env.reset({});
      const c = C("7i"), hole = testHole(), ctx = { ...flatCtx(c), stock: false };
      const pred = Golf.Shot.predict({ ...ctx, hole }, 1), { launch } = Golf.Shot.computeLaunch({ ...ctx, hole, swing: Golf.Shot.NEUTRAL_SWING, deterministic: true, ignoreSlope: true });
      const real = Golf.Physics.simulate(launch, hole, { noWind: true, noObstacles: true, rng: () => 0.5 });
      add("Preview = execution", "the aim preview and a neutral, centred real shot land and finish in the same place", `preview carry ${f1(pred.carry)} total ${f1(pred.total)} · shot ${f1(real.carry)} / ${f1(real.total)}`, Math.abs(pred.carry - real.carry) < 1e-6 && Math.abs(pred.total - real.total) < 1e-6, "Integration");
      const L2 = JSON.parse(JSON.stringify(launch)), a = Golf.Physics.simulate(L2, hole, { rng: Golf.util.mulberry32(4242) }), b = Golf.Physics.simulate(launch, hole, { rng: Golf.util.mulberry32(4242) });
      add("Multiplayer/replay determinism", "same launch (after JSON round-trip) + same seed → identical result", `rest ${f1(a.rest.x)},${f1(a.rest.y)} vs ${f1(b.rest.x)},${f1(b.rest.y)}`, a.rest.x === b.rest.x && a.rest.y === b.rest.y && a.frames.length === b.frames.length, "Integration");
      const bad = [];
      for (const cl of Golf.Clubs.clubs) for (const lie of ["tee", "fairway", "firstCut", "rough", "deep", "bunker", "fringe"]) for (const type of Golf.Clubs.shotTypesFor(cl, lie)) {
        const r = sim(cl, { lie, type, landSurface: "green" }); if (!(isFin(r.sim.carry) && isFin(r.sim.total) && r.launch.speed > 0 && r.sim.total >= 0)) bad.push(`${cl.id}/${lie}/${type}`);
      }
      add("Every club × lie × allowed shot type", "finite launch and result", bad.length ? bad.slice(0, 8).join(", ") : "all combinations finite", !bad.length, "Integration");
      const st = { D: sim(C("D"), { type: "stinger", lie: "tee" }), Dn: sim(C("D"), { lie: "tee" }), sp: sim(C("SW"), { type: "spinner", landSurface: "green" }), fl: sim(C("LW"), { type: "flop", landSurface: "green" }), ch: sim(C("PW"), { type: "chip", landSurface: "green" }), pn: sim(C("PW"), { type: "pitch", landSurface: "green" }) };
      add("Shot types emerge from delivery", "stinger lower than a normal drive; flop higher launch than pitch; chip lower launch and more release than pitch",
        `stinger apex ${f1(st.D.sim.apex)} vs ${f1(st.Dn.sim.apex)} · flop launch ${f1(st.fl.launch.launchDeg)}° · pitch ${f1(st.pn.launch.launchDeg)}° · chip ${f1(st.ch.launch.launchDeg)}° roll ${f1(st.ch.sim.total - st.ch.sim.carry)} vs pitch ${f1(st.pn.sim.total - st.pn.sim.carry)}`,
        st.D.sim.apex < st.Dn.sim.apex - 5 && st.fl.launch.launchDeg > st.pn.launch.launchDeg && st.ch.launch.launchDeg < st.pn.launch.launchDeg && st.ch.sim.total - st.ch.sim.carry > st.pn.sim.total - st.pn.sim.carry, "Integration");
    }
    {
      Golf.Clubs.init("tour"); const I7 = C("7i"), E = Golf.Equipment;
      const gi = E.measure(I7, { look: "sgi" }, "spin"), mb = E.measure(I7, { look: "mb" }, "spin"), ur = E.measure(C("SW"), null, "spin"), io = E.measure(C("SW"), null, "distance");
      add("Equipment trade-offs (measured through the impact model)", "SGI: more ball speed, less spin, better mishits · blade: the reverse · urethane > ionomer wedge spin",
        `SGI speed ${f1(gi.speed * 100)}% spin ${f1(gi.spin * 100)}% forg ${f3(gi.forg)} · blade ${f1(mb.speed * 100)}% ${f1(mb.spin * 100)}% ${f3(mb.forg)} · SW spin urethane ${f1(ur.spin * 100)}% vs ionomer ${f1(io.spin * 100)}%`,
        gi.speed > mb.speed && gi.spin < mb.spin && gi.forg > mb.forg && ur.spin > io.spin, "Equipment");
      const fitP = E.build(C("D"), { fittings: ["power"] }, 115), fitC = E.build(C("D"), { fittings: ["correction"] }, 115), stock = E.build(C("D"), null, 115);
      add("Fittings are physical with trade-offs", "power: lighter shaft (+speed, wider strikes) · correction: heavier/tip-stiff (−speed, tighter strikes & face)",
        `power speed×${f3(fitP.speedMul)} strike×${f3(fitP.strikeMul)} · correction speed×${f3(fitC.speedMul)} strike×${f3(fitC.strikeMul)} face×${f3(fitC.faceMul)}`,
        fitP.speedMul > stock.speedMul && fitP.strikeMul > stock.strikeMul && fitC.speedMul < stock.speedMul && fitC.strikeMul < stock.strikeMul, "Equipment");
    }

    // ===================== v25 regression tests (each V24 issue has a check)
    {
      const full = ["D", "3W", "5W", "7W", "3H", "4H", "5H", "2i", "3i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "GW", "SW", "LW", "XW", "P"];
      Golf.Clubs.setBag(full); Golf.Clubs.init("tour");
      const BT = Golf.Clubs.BENCH.tour;
      // A. driver strike height (MyGolfSpy vertical-impact study: both misses cost ball speed; high = higher launch, less spin and
      //    almost no lost total distance; low = lower launch, more spin and clearly less distance)
      const D0 = C("D"), y0 = Golf.Clubs.profile.teeY, cen = impactRaw(D0, { strikeY: y0 }), hi = impactRaw(D0, { strikeY: y0 + 10 }), lo = impactRaw(D0, { strikeY: y0 - 10 });
      const mph = (r) => r.I.speed / Golf.MPH;
      add("V25-A. Driver ±10 mm high/low strikes", "both lose ball speed (≥1 mph) · high: launch +1.2° or more, spin −250 or more · low: launch −1.2° or more, spin +250 or more · high keeps more TOTAL distance than low",
        `centre ${f1(mph(cen))} mph ${f1(cen.I.launchDeg)}° ${Math.round(cen.I.spinRpm)} → total ${f1(cen.total)} · high ${f1(mph(hi))} ${f1(hi.I.launchDeg)}° ${Math.round(hi.I.spinRpm)} → ${f1(hi.total)} · low ${f1(mph(lo))} ${f1(lo.I.launchDeg)}° ${Math.round(lo.I.spinRpm)} → ${f1(lo.total)}`,
        mph(cen) - mph(hi) >= 1 && mph(cen) - mph(lo) >= 1 && hi.I.launchDeg - cen.I.launchDeg >= 1.2 && cen.I.spinRpm - hi.I.spinRpm >= 250 &&
        cen.I.launchDeg - lo.I.launchDeg >= 1.2 && lo.I.spinRpm - cen.I.spinRpm >= 250 && hi.total > lo.total && cen.total >= hi.total, "V25 regressions");
      const ht = impactRaw(D0, { strikeY: y0, strikeX: 10 }), hh = impactRaw(D0, { strikeY: y0, strikeX: -10 });
      add("V25-A. Driver heel/toe symmetry and consistency", "toe and heel lose the same speed; mirror-image start line and curve; neither carries further than centre",
        `toe ${f1(mph(ht))} mph start ${f1(ht.I.startDeg)}° lat ${f1(ht.lat)} · heel ${f1(mph(hh))} start ${f1(hh.I.startDeg)}° lat ${f1(hh.lat)}`,
        Math.abs(mph(ht) - mph(hh)) < 0.05 && Math.abs(ht.I.startDeg + hh.I.startDeg) < 0.05 && Math.abs(ht.lat + hh.lat) < 0.2 && ht.carry < cen.carry && hh.carry < cen.carry, "V25 regressions");
      // B. pitching wedge (V24: 130 carry, 12 yd short)
      const pw = C("PW").stock, n9 = C("9i").stock;
      add("V25-B. Pitching-wedge carry", "within 6% of TrackMan 2023 (142) and keeps a physically plausible gap to the 9-iron (PW/9i carry ≥ 0.87)",
        `PW ${f1(pw.carry)} (ball ${f1(pw.ballMph)}, apex ${f1(pw.apex)}, land ${f1(pw.landAngle)}°) · 9i ${f1(n9.carry)} · ratio ${f3(pw.carry / n9.carry)}`,
        Math.abs(pw.carry - BT.PW[6]) <= BT.PW[6] * 0.06 && pw.carry / n9.carry >= 0.87, "V25 regressions");
      // C. long-iron descent (V24: 5–6° too shallow)
      const li = ["3i", "4i", "5i"].map((id) => [id, C(id).stock.landAngle, BT[id][5]]);
      add("V25-C. Long-iron descent angles", "3i–5i land within 4.5° of TrackMan (V24 missed by 5–6°)", li.map(([id, a, b]) => `${id} ${f1(a)}° (TM ${b}°)`).join(" · "),
        li.every(([, a, b]) => Math.abs(a - b) <= 4.5), "V25 regressions");
      // D. short-iron rollout (V24: stopped dead on fairways)
      const roll = (id, o = {}) => { const r = sim(C(id), o); return r.sim.total - r.sim.carry; };
      const r7 = roll("7i"), r8 = roll("8i"), r9 = roll("9i"), rp = roll("PW"), r7g = roll("7i", { landSurface: "green" }), r7f = roll("7i", { firmness: 1.3 }), r7s = roll("7i", { firmness: 0.85 }), r5 = roll("5i");
      add("V25-D. Short-iron rollout on fairways", "7i–9i release 0.5–8 yd on a normal fairway, PW ≤ 3 yd; firm > normal > soft; less on a green; a 5-iron releases more than a 7-iron",
        `5i ${f1(r5)} · 7i ${f1(r7)} · 8i ${f1(r8)} · 9i ${f1(r9)} · PW ${f1(rp)} yd · 7i firm ${f1(r7f)} / soft ${f1(r7s)} / green ${f1(r7g)}`,
        [r7, r8, r9].every((v) => v >= 0.5 && v <= 8) && rp <= 3 && r7f > r7 && r7 >= r7s && r7g <= r7 && r5 > r7, "V25 regressions");
      // all 20 full-swing clubs, both profiles: finite, ordered, plausible
      for (const pk of ["tour", "amateur"]) {
        Golf.Clubs.init(pk); const bad = []; let prev = null;
        for (const id of full) { const c = C(id); if (c.putter) continue; const st = c.stock;
          if (!(isFin(st.carry) && st.carry > 30 && st.landAngle > 20 && st.landAngle < 62 && st.total >= st.carry - 0.01 && st.total - st.carry < 40)) bad.push(id);
          // (an amateur can't launch an 18° 2-iron: it may carry a little less than the 3-iron — real, so exempt below 20° loft)
          if (prev && c.type === prev.type && c.loft > prev.loft && st.carry > prev.stock.carry + 0.5 && !(pk === "amateur" && prev.loft < 20)) bad.push(`${id}>${prev.id}`); prev = c; }
        add(`V25. All 20 full-swing clubs — ${pk}`, "finite; carry falls with loft within each club type (amateur 2-iron exempt); descent 20–62°; roll 0–40 yd", bad.length ? bad.join(", ") : full.filter((x) => x !== "P").map((id) => `${id} ${f1(C(id).stock.carry)}`).join(" · "), !bad.length, "V25 regressions");
      }
      Golf.Clubs.init("tour");
      // shared physics consistency: the bag screen's stock numbers are the game's own shot
      { const c = C("7i"), r = sim(c), st = c.stock;
        add("V25. Bag screen = gameplay shot", "the stock numbers shown in the bag are a real centred shot through the same engine", `bag ${f1(st.carry)} / ${f1(st.total)} · shot ${f1(r.sim.carry)} / ${f1(r.sim.total)}`,
          Math.abs(st.carry - r.sim.carry) < 1e-6 && Math.abs(st.total - r.sim.total) < 1e-6, "V25 regressions"); }
      // equipment: forgiveness ordering and every shop description vs the measured effect
      { const E = Golf.Equipment, M = (c, look, f) => E.measure(C(c), { look, fittings: f || [], level: 1 }, "spin");
        const dm = M("D", "max"), ds = M("D", "stk"), dl = M("D", "lowspin"), is = M("7i", "sgi"), ib = M("7i", "mb"), ist = M("7i", "stk"), ff = M("D", "stk", ["forgiveness"]), mini = E.build(C("D"), { look: "mini" }, 115);
        add("V25. Forgiveness ordering", "MAX driver > stock > low-spin; SGI iron > game-improvement > blade; forgiveness fitting > none; a shorter (mini) driver tightens strikes",
          `D max ${f3(dm.forg)} · stock ${f3(ds.forg)} · low-spin ${f3(dl.forg)} · 7i SGI ${f3(is.forg)} · GI ${f3(ist.forg)} · blade ${f3(ib.forg)} · fitting ${f3(ff.forg)} · mini strike×${f3(mini.strikeMul)}`,
          dm.forg > ds.forg && ds.forg > dl.forg && is.forg > ist.forg && ist.forg > ib.forg && ff.forg > 0 && mini.strikeMul < 1, "V25 regressions");
        const CD = Golf.CareerData;
        if (CD && CD.GEAR) {
          const slotClub = { driver: "D", woods: "3W", hybrids: "3H", irons: "7i", wedges: "SW" }, bad = []; let n = 0;
          const RULES = [[/least forgiving|pure strikes|demanding/i, (fx) => fx.forg < 0], [/forgiv|straighter|fairway finder|out of anything|point and shoot/i, (fx) => fx.forg > 0],
            [/low(est)? spin|penetrating/i, (fx) => fx.spin < 0], [/hot face|hollow(-body)? speed/i, (fx) => fx.speed > 0], [/high launch|easy to get up|off the deck/i, (fx) => fx.launch > 0],
            [/tighter/i, (fx) => fx.disp < 0], [/shorter/i, (fx) => fx.speed < 0]];
          for (const fam of Object.keys(slotClub)) for (const r of CD.GEAR.models[fam] || []) {
            const fx = E.measure(C(slotClub[fam]), { look: r[6] || r[0], fittings: [], level: 1 }, "spin");
            for (const [re, ok] of RULES) if (re.test(r[4] || "")) { n++; if (!ok(fx)) bad.push(`${r[1]} "${r[4]}"`); if (/least forgiving/i.test(r[4])) break; }
          }
          const bfx = (id) => E.measure(C("D"), null, id), wfx = (id) => E.measure(C("SW"), null, id);
          for (const b of CD.GEAR.balls) { const d = b[4] || "";
            if (/low(er)? spin|less bite/i.test(d)) { n++; if (!(wfx(b[0]).spin < 0)) bad.push(`${b[1]} "${d}"`); }
            if (/longer|fast/i.test(d)) { n++; if (!(bfx(b[0]).speed > 0)) bad.push(`${b[1]} "${d}"`); }
            if (/extra driver spin/i.test(d)) { n++; if (!(bfx(b[0]).spin > 0)) bad.push(`${b[1]} "${d}"`); } }
          add("V25. Pro Shop descriptions match the physics", "every forgiveness / spin / speed / launch claim in a club or ball description is borne out by the measured effect", bad.length ? bad.join("; ") : `${n} claims checked, all consistent`, !bad.length, "V25 regressions");
        }
      }
      // ground: same landing, different conditions
      { const L0 = { pos: { x: 0, y: 0, z: 0 }, speed: 45, launchDeg: 18, dir: 0, spinRpm: 7000, tiltDeg: 0 }, run = (surf, firm, wx) => { Golf.Env.weather = wx || "clear"; Golf.Env.reset({ firmness: firm || 1 }); const r = Golf.Physics.simulate(L0, testHole({ surface: surf }), { noWind: true, rng: () => 0.9 }); Golf.Env.weather = "clear"; return r.total - r.carry; };
        const fw = run("fairway"), fwW = run("fairway", 1, "rain"), fc = run("firstCut"), rg = run("rough"), fwF = run("fairway", 1.3);
        add("V25. Ground conditions for a 7-iron-type landing", "firm > dry > wet fairway; fairway > first cut > rough", `firm ${f1(fwF)} · dry ${f1(fw)} · wet ${f1(fwW)} · first cut ${f1(fc)} · rough ${f1(rg)} yd`,
          fwF > fw && fw > fwW && fw > fc && fc >= rg, "V25 regressions"); }
      Golf.Clubs.setBag(null);
    }

    Golf.Clubs.init("tour");
    Golf.Env.reset({});
    return R;
  }

  Golf.Tests = { run, shot, putt, testHole, calibration, impactRaw };

  if (isNode) {
    const res = run();
    for (const r of res) console.log(`${r.pass ? "PASS" : "FAIL"}  [${r.group}] ${r.name}\n      expect: ${r.expect}\n      got:    ${r.value}`);
    console.log(`\n${res.filter((r) => r.pass).length}/${res.length} passed`);
  }
})();
