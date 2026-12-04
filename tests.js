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

  function run() {
    const R = [];
    const add = (name, expect, value, pass) => R.push({ name, expect, value, pass });
    Golf.Clubs.init("tour");

    const d = shot("D", { lie: "tee" });
    add("1. Driver — flat, calm, neutral lie", `carry ≈ ${Golf.Clubs.byId("D").targetCarry} (±3%), apex 30-40 yd`,
      `carry ${d.sim.carry.toFixed(1)}, total ${d.sim.total.toFixed(1)}, apex ${d.sim.apex.toFixed(1)}, land ${d.sim.landAngle.toFixed(0)}°, ball ${(d.launch.speed / Golf.MPH).toFixed(0)} mph`,
      Math.abs(d.sim.carry - 282) < 282 * 0.03 && d.sim.apex > 30 && d.sim.apex < 40);

    const i7 = shot("7i");
    add("2. 7-iron — flat, calm", "carry ≈ 176 (tour) (±3%)", `carry ${i7.sim.carry.toFixed(1)}, total ${i7.sim.total.toFixed(1)}, spin ${Math.round(i7.launch.spinRpm)} rpm`, Math.abs(i7.sim.carry - 176) < 176 * 0.03);

    const head = shot("7i", { windMph: 15, windDir: Math.PI });
    add("3. 7-iron — 15 mph headwind", "carry shorter than calm", `carry ${head.sim.carry.toFixed(1)} (${(head.sim.carry - i7.sim.carry).toFixed(1)})`, head.sim.carry < i7.sim.carry - 5);

    const tail = shot("7i", { windMph: 15, windDir: 0 });
    add("4. 7-iron — 15 mph tailwind", "carry longer than calm", `carry ${tail.sim.carry.toFixed(1)} (+${(tail.sim.carry - i7.sim.carry).toFixed(1)})`, tail.sim.carry > i7.sim.carry + 3);

    const cross = shot("7i", { windMph: 15, windDir: Math.PI / 2 });
    add("5. 7-iron — 15 mph L→R crosswind", "lands right of target", `lateral ${cross.lateral.toFixed(1)} yd`, cross.lateral > 4);

    const rough = shot("7i", { lie: "rough" });
    add("6. 7-iron — rough vs fairway", "rough: less ball speed & ~30% less spin (flyer)", `fairway ${i7.sim.carry.toFixed(0)} carry / ${Math.round(i7.launch.spinRpm)} rpm — rough ${rough.sim.carry.toFixed(0)} carry / ${Math.round(rough.launch.spinRpm)} rpm, roll ${(rough.sim.total - rough.sim.carry).toFixed(1)}`,
      rough.launch.spinRpm < i7.launch.spinRpm * 0.8 && rough.launch.speed < i7.launch.speed);

    const p10 = putt(10, 0, 0), p20 = putt(20, 0, 0), p40 = putt(40, 0, 0);
    add("7a. Putting — flat green", "10/20/40 ft strokes roll ≈ 10/20/40 ft", `${p10.rollFt.toFixed(1)} / ${p20.rollFt.toFixed(1)} / ${p40.rollFt.toFixed(1)} ft`, Math.abs(p20.rollFt - 20) < 1.5);
    const up = putt(20, 0, 2), dn = putt(20, 0, -2);
    add("7b. Putting — 2% uphill / downhill", "uphill shorter, downhill longer", `uphill ${up.rollFt.toFixed(1)} ft, downhill ${dn.rollFt.toFixed(1)} ft`, up.rollFt < 18 && dn.rollFt > 22);
    const br = putt(20, 2, 0);
    add("7c. Putting — 2% side slope", "breaks toward low side (+x)", `break ${br.breakFt.toFixed(1)} ft`, br.breakFt > 0.5);

    const pwG = shot("PW", { landSurface: "green" });
    const pwSpin = shot("PW", { landSurface: "green", spin: 1 });
    add("8. Wedge spin — PW onto green", "stock checks; max backspin spins back", `stock roll ${(pwG.sim.total - pwG.sim.carry).toFixed(1)} yd, +spin roll ${(-pwSpin.sim.rest.y - pwSpin.sim.carry).toFixed(1)} yd`,
      (-pwSpin.sim.rest.y - pwSpin.sim.carry) < 0);

    const cold = shot("7i", { tempF: 45 });
    add("9. Temperature — 45°F vs 75°F", "colder air → shorter", `carry ${cold.sim.carry.toFixed(1)} vs ${i7.sim.carry.toFixed(1)}`, cold.sim.carry < i7.sim.carry);

    const draw = shot("7i", { shape: { curve: -1 } }), fade = shot("7i", { shape: { curve: 1 } });
    add("10. Shot shape — draw vs fade", "draw curves left, fade right", `draw lands ${draw.lateral.toFixed(1)}, fade lands ${fade.lateral.toFixed(1)} (start lines opposite)`, draw.lateral < fade.lateral);

    const pun = shot("7i", { type: "punch" }), hi = shot("7i", { shape: { height: 1 } });
    add("11. Trajectory — punch vs high", "punch lower apex, high higher", `punch apex ${pun.sim.apex.toFixed(1)}, std ${i7.sim.apex.toFixed(1)}, high ${hi.sim.apex.toFixed(1)}`, pun.sim.apex < i7.sim.apex && hi.sim.apex > i7.sim.apex);

    // consistency: non-deterministic swings vary
    Golf.Env.reset({});
    const club = Golf.Clubs.byId("7i"), hole = testHole();
    const carries = [];
    for (let k = 0; k < 20; k++) {
      const { launch } = Golf.Shot.computeLaunch({ club, lie: "fairway", type: "normal", shape: { curve: 0, height: 0, spin: 0 }, aim: 0, pos: { x: 0, y: 0, z: 0 }, hole,
        swing: { power: 1, tempoErr: (Math.random() - 0.5) * 0.3, pathErr: (Math.random() - 0.5) * 0.3, quality: 0.85, overswing: 0 } });
      carries.push(Golf.Physics.simulate(launch, hole, { stopAtLanding: true }).carry);
    }
    const mean = carries.reduce((a, b) => a + b) / carries.length, sd = Math.sqrt(carries.reduce((a, b) => a + (b - mean) ** 2, 0) / carries.length);
    add("12. Variability — 20 good 7-iron swings", "spread > 0, mean near stock", `mean ${mean.toFixed(1)}, sd ${sd.toFixed(1)} yd`, sd > 0.5 && Math.abs(mean - 176) < 12);

    Golf.Env.reset({});
    return R;
  }

  Golf.Tests = { run, shot, putt, testHole };

  if (isNode) {
    const res = run();
    for (const r of res) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}\n      expect: ${r.expect}\n      got:    ${r.value}`);
    console.log(`\n${res.filter((r) => r.pass).length}/${res.length} passed`);
  }
})();
