# Backyard Golf v24 — physics reference and calibration report

Generated from the code in this release (`node tools/calibrate-physics.js --md`, `tests.html`). Numbers are simulated by the game unless a column says *benchmark*.

## 1. Pipeline

```
swing input + club + lie + shot type + shape + equipment + weather
   → Golf.Shot.delivery()        club speed, dynamic loft, attack angle, path, face, strike x/y, fat mm, face friction
   → Golf.Impact.impact()        ball speed, launch, start line, spin rate, spin-axis tilt, smash (output)
   → Golf.Physics.simulate()     flight (RK2, 240 Hz) → bounce → skid → roll → cup
```
The same chain runs for Quick Play, Career, Practice, Range, Multiplayer (remote clients re-simulate the JSON launch with the shared seed), replays, the aim preview and AI-free shot previews.

## 2. Impact model (`js/impact.js`)

- Face normal **N** from face angle and dynamic loft; club path **P** from path and attack angle (D-plane). Spin loft δ = ∠(P, N).
- Effective head mass at the strike point: 1/M_eff = 1/M + x²/I_yaw + y²/I_pitch (M = head mass × `massMul`).
- COR: e = (e_club + wood/iron offset) · (1 − corOff·r²) − corSlope·(v_n − 48 m/s) − compression term; r is the distance from the hot spot (+3 mm on woods), low strikes weighted 1.5, high 0.9.
- Normal ball speed: u_n = (1+e)·V·cos δ / (1 + m/M_eff).
- Tangential: rolling limit u_t = (2/7)·V·sin δ / (1 + 2m/7M), capped by friction μ·u_n (lie, wet face, grooves, fat contact). A friction-limited strike is a flyer.
- Spin: ω = η(δ)·2.5·u_t / r about T×N; η(δ) = etaA + etaB·(δ/30) + etaC·(δ/30)², scaled by cover softness.
- Gear effect: head rotation Ω = J·d/I acting through CG depth; toe → hook spin, heel → slice spin, high → less backspin, low → more. Bulge/roll set the start line and loft only.
- Smash factor is an output. Physical bound tested: smash ≤ (1+e)/(1+m/M).

## 3. Aerodynamics (`js/physics.js`)

- S = rω/|v_rel|, Re = ρ|v_rel|d/μ (Sutherland viscosity), v_rel = ball − wind (height shear, gusts).
- C_d = cdA + cdS·S/(1+S/cdSat) + cdRe·(1.5e5 − Re)/1e5 + cdSub/(1+exp((Re − 7e4)/9e3)).
- C_l = clA·S^clP, capped at 0.38; zero with no spin.
- Spin decay dω/dt = −k·ω·|v|/r.
- Fitted constants: cdA 0.1851, cdS 0.5001, cdSat 0.6585, cdRe 0.01005, clA 0.5083, clP 0.469, spinDecayK 9.5e-6; impact corSlope 0.00383, etaA 0.4998, etaB 1.549, etaC −0.6628, gearEff 1.0.

## 4. Club-by-club calibration

### Tour profile (benchmark: TrackMan PGA Tour averages)

| Club | Club mph | Ball mph | Smash | Launch ° | Spin rpm | Apex yd | Land ° | Carry yd | Total yd | Benchmark (ball / launch / spin / apex / land / carry) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D | 115.0 | 168.9 | 1.469 | 10.0 | 2565 | 32.6 | 39.6 | 276.9 | 291.5 | 171 / 10.4 / 2545 / 35 / 37 / 282 | measured benchmark (TrackMan) |
| 3W | 110.0 | 159.9 | 1.454 | 9.5 | 4178 | 34.8 | 45.3 | 253.6 | 258.7 | 162 / 9.3 / 3663 / 32 / 43 / 249 | measured benchmark (TrackMan); 3W ball speed estimated |
| 5W | 106.0 | 154.8 | 1.461 | 9.9 | 4303 | 33.4 | 44.9 | 244.0 | 249.3 | 156 / 9.7 / 4322 / 33 / 47 / 236 | measured benchmark (TrackMan) |
| 7W | 103.0 | 150.3 | 1.460 | 11.1 | 4787 | 35.7 | 47.3 | 234.2 | 237.2 | — | simulated estimate |
| 3H | 102.0 | 149.0 | 1.460 | 10.2 | 4467 | 31.3 | 44.1 | 232.6 | 238.4 | 149 / 10.2 / 4587 / 31 / 47 / 231 | measured benchmark (TrackMan) |
| 4H | 100.0 | 145.9 | 1.459 | 11.2 | 4903 | 33.5 | 46.4 | 225.8 | 229.2 | — | simulated estimate |
| 5H | 98.0 | 142.1 | 1.450 | 12.9 | 5618 | 37.2 | 49.6 | 215.7 | 216.8 | — | simulated estimate |
| 2i | 102.0 | 144.2 | 1.414 | 8.3 | 3611 | 21.0 | 33.6 | 221.1 | 238.6 | — | simulated estimate |
| 3i | 100.0 | 140.1 | 1.401 | 10.3 | 4466 | 26.5 | 41.0 | 215.5 | 223.6 | 142 / 10.3 / 4404 / 30 / 46 / 218 | measured benchmark (TrackMan) |
| 4i | 98.0 | 137.0 | 1.398 | 10.8 | 4741 | 26.8 | 41.8 | 209.2 | 216.1 | 137 / 10.8 / 4782 / 31 / 48 / 209 | measured benchmark (TrackMan) |
| 5i | 96.0 | 133.4 | 1.390 | 11.9 | 5282 | 28.6 | 44.3 | 201.6 | 206.0 | 132 / 11.9 / 5280 / 33 / 50 / 199 | measured benchmark (TrackMan) |
| 6i | 94.0 | 128.7 | 1.369 | 14.0 | 6305 | 32.3 | 48.6 | 188.9 | 189.9 | 127 / 14 / 6204 / 32 / 49 / 188 | measured benchmark (TrackMan) |
| 7i | 92.0 | 123.8 | 1.345 | 16.1 | 7193 | 34.5 | 51.3 | 176.0 | 176.0 | 123 / 16.1 / 7124 / 34 / 50 / 176 | measured benchmark (TrackMan) |
| 8i | 89.0 | 117.9 | 1.325 | 17.8 | 7754 | 34.0 | 52.0 | 163.3 | 163.3 | 118 / 17.8 / 8078 / 33 / 50 / 164 | measured benchmark (TrackMan) |
| 9i | 87.0 | 112.4 | 1.292 | 20.0 | 8522 | 34.1 | 53.2 | 150.6 | 150.6 | 112 / 20 / 8793 / 32 / 51 / 152 | measured benchmark (TrackMan) |
| PW | 84.0 | 102.4 | 1.219 | 23.7 | 9569 | 32.0 | 54.0 | 130.0 | 130.0 | 104 / 23.7 / 9316 / 32 / 51 / 142 | measured benchmark (TrackMan) |
| GW | 82.0 | 95.3 | 1.162 | 26.4 | 10080 | 29.8 | 54.1 | 116.4 | 116.4 | — | simulated estimate |
| SW | 79.0 | 85.1 | 1.077 | 29.9 | 10254 | 25.7 | 53.5 | 98.0 | 98.0 | — | simulated estimate |
| LW | 76.0 | 78.0 | 1.026 | 31.6 | 9932 | 22.3 | 52.5 | 86.1 | 86.1 | — | simulated estimate |
| XW | 73.0 | 71.7 | 0.982 | 32.9 | 9476 | 19.3 | 51.3 | 75.6 | 75.6 | — | simulated estimate |

### Amateur profile (benchmark: USGA recreational smash only)

| Club | Club mph | Ball mph | Smash | Launch ° | Spin rpm | Apex yd | Land ° | Carry yd | Total yd | Benchmark (ball / launch / spin / apex / land / carry) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D | 94.3 | 141.1 | 1.496 | 10.1 | 2918 | 21.0 | 32.4 | 216.9 | 238.0 | — | USGA smash 1.43 (mean over mishits) |
| 3W | 90.2 | 132.6 | 1.470 | 10.8 | 3763 | 21.6 | 35.7 | 201.0 | 215.0 | — | simulated estimate |
| 5W | 86.9 | 128.2 | 1.475 | 11.2 | 3858 | 20.6 | 35.3 | 191.9 | 206.0 | — | simulated estimate |
| 7W | 84.5 | 124.4 | 1.473 | 12.4 | 4252 | 22.2 | 38.1 | 185.3 | 195.9 | — | simulated estimate |
| 3H | 83.6 | 123.5 | 1.476 | 11.8 | 3881 | 19.7 | 34.8 | 182.2 | 196.5 | — | simulated estimate |
| 4H | 82.0 | 120.8 | 1.473 | 12.9 | 4237 | 21.2 | 37.5 | 178.0 | 189.0 | — | simulated estimate |
| 5H | 80.4 | 117.6 | 1.463 | 14.6 | 4821 | 23.8 | 41.4 | 172.2 | 179.0 | — | simulated estimate |
| 2i | 83.6 | 120.3 | 1.439 | 10.0 | 2961 | 12.8 | 24.8 | 165.8 | 194.5 | — | simulated estimate |
| 3i | 82.0 | 116.8 | 1.424 | 12.0 | 3662 | 16.4 | 31.4 | 166.4 | 184.7 | — | simulated estimate |
| 4i | 80.4 | 114.2 | 1.421 | 12.5 | 3887 | 16.6 | 32.4 | 161.7 | 178.3 | — | simulated estimate |
| 5i | 78.7 | 111.2 | 1.412 | 13.6 | 4331 | 17.9 | 35.1 | 157.1 | 169.4 | — | simulated estimate |
| 6i | 77.1 | 107.1 | 1.390 | 15.7 | 5170 | 20.5 | 39.9 | 150.2 | 157.3 | — | simulated estimate |
| 7i | 75.4 | 103.0 | 1.365 | 17.8 | 5898 | 22.4 | 43.6 | 141.2 | 144.9 | — | USGA smash 1.37 (mean over mishits) |
| 8i | 73.0 | 98.0 | 1.343 | 19.5 | 6358 | 22.3 | 45.1 | 130.4 | 132.9 | — | simulated estimate |
| 9i | 71.3 | 93.4 | 1.309 | 21.7 | 6988 | 22.7 | 47.0 | 120.0 | 120.9 | — | simulated estimate |
| PW | 68.9 | 84.7 | 1.230 | 25.7 | 7881 | 21.9 | 49.0 | 101.6 | 101.7 | — | USGA smash 1.21 (mean over mishits) |
| GW | 67.2 | 78.8 | 1.171 | 28.4 | 8290 | 20.5 | 49.5 | 89.7 | 89.7 | — | simulated estimate |
| SW | 64.8 | 70.2 | 1.083 | 31.9 | 8416 | 17.8 | 49.6 | 74.0 | 74.0 | — | simulated estimate |
| LW | 62.3 | 64.2 | 1.031 | 33.6 | 8143 | 15.5 | 49.0 | 64.2 | 64.2 | — | simulated estimate |
| XW | 59.9 | 59.0 | 0.985 | 34.9 | 7761 | 13.5 | 48.3 | 55.9 | 56.1 | — | simulated estimate |


**How it was fitted.** One global set of impact and aero constants (two-stage bounded Nelder–Mead, driver weighted ×3, 7-iron ×2). Per club, only the dynamic loft (shaft lean, a measured delivery quantity) is solved, so that launch angle matches TrackMan. Carry, ball speed, spin, apex and landing angle are predictions.

**Benchmarks.** TrackMan PGA Tour 2023 averages (secondhand, via Golf Monthly); 3-wood ball speed estimated. USGA recreational smash (driver 1.43, 7-iron 1.37, PW 1.21) is matched as a mean over 200 realistic swings including mishits: model 1.458 / 1.321 / 1.191. Wedges GW–XW, 7W, 4H, 5H and 2i have no published tour data; they are simulated estimates.

**Residuals (honest).** Driver ~5 yd short and lands ~2.6° steep; 3W/5W/3H long by 2–8 yd and 3W spins ~500 rpm high; long irons land 5–6° shallower than TrackMan with apex 3.5–4.5 yd low; PW carries 12 yd short of 142. Very-high-loft wedges have centred smash just under 1.0 (XW 0.98), which is physical at ~50° spin loft. Short irons stop dead on a firm fairway in the stock measurement (no roll), which is softer than real.

## 5. Strike location (tour driver, centred = 168.9 mph, 2565 rpm)

| Strike | Ball speed | Start | Spin | Spin-axis tilt | Notes |
|---|---|---|---|---|---|
| Toe 15 mm | 160.5 mph | +3.3° | 2941 | −16.3° (draw) | gear effect |
| Heel 15 mm | 160.5 mph | −3.3° | 2941 | +16.3° (fade) | gear effect |
| High +10 mm | 160.4 mph | launch 11.7° | 2108 | — | less spin; 262.0 carry |
| Low −10 mm | 167.6 mph | launch 8.3° | 3163 | — | more spin; 270.2 carry |

7-iron: centred 176.0 carry; toe 15 mm 164.6; thin (leading edge) 150.4 at 12.8° launch; 8 mm fat 141.5 at 5927 rpm. A blade keeps 93.4% of ball speed on a 15 mm toe strike, a super game-improvement iron 94.9%.

## 6. Test results (`tests.html`, also `node` harness) — 48/48 pass

| Result | Test | Measured |
|---|---|---|
| PASS | 1. Driver — flat, calm, neutral lie | carry 276.9, total 291.5, apex 32.6, land 40°, ball 169 mph |
| PASS | 2. 7-iron — flat, calm | carry 176.0, total 176.0, spin 7193 rpm |
| PASS | 3. 7-iron — 15 mph headwind | carry 142.6 (-33.3) |
| PASS | 4. 7-iron — 15 mph tailwind | carry 192.3 (+16.4) |
| PASS | 5. 7-iron — 15 mph L→R crosswind | lateral 25.9 yd |
| PASS | 6. 7-iron — rough vs fairway | fairway 176 carry / 7193 rpm — rough 158 carry / 5670 rpm |
| PASS | 7a. Putting — flat green | 10.0 / 19.9 / 38.4 ft |
| PASS | 7b. Putting — 2% uphill / downhill | uphill 15.8 ft, downhill 27.2 ft |
| PASS | 7c. Putting — 2% side slope | break 3.0 ft |
| PASS | 8. Wedge spin — PW onto green | stock roll -0.0 yd, +spin roll -2.9 yd |
| PASS | 9. Temperature — 45°F vs 75°F | carry 173.6 vs 176.0 |
| PASS | 10. Shot shape — draw vs fade | draw lands -18.6, fade lands 18.6 |
| PASS | 11. Trajectory — punch vs high | punch apex 10.2, std 34.5, high 38.6 |
| PASS | 12. Variability — 40 good 7-iron swings | mean 175.3, sd 0.9 yd |
| PASS | Smash factor plausibility — tour (centred strike, all 20 clubs) | D 1.469 · 3W 1.454 · 5W 1.461 · 7W 1.460 · 3H 1.460 · 4H 1.459 · 5H 1.450 · 2i 1.414 · 3i 1.401 · 4i 1.398 · 5i 1.390 · 6i 1.369 · 7i 1.345 · 8i 1.325 · 9i 1.292 · PW 1.219 · GW 1.162 · SW 1.077 · LW 1.026 · XW 0.982 |
| PASS | Smash factor plausibility — amateur (centred strike, all 20 clubs) | D 1.496 · 3W 1.470 · 5W 1.475 · 7W 1.473 · 3H 1.476 · 4H 1.473 · 5H 1.463 · 2i 1.439 · 3i 1.424 · 4i 1.421 · 5i 1.412 · 6i 1.390 · 7i 1.365 · 8i 1.343 · 9i 1.309 · PW 1.230 · GW 1.171 · SW 1.083 · LW 1.031 · XW 0.985 |
| PASS | Ball speed ≤ momentum/COR bound for every club | all clubs within bound |
| PASS | Aerodynamic coefficients (golf ball) | Cd 0.229 Cl 0.173 · S=0: Cl 0.000 · Re 4e4: Cd 0.462 · S 0.35: Cd 0.303 Cl 0.311 |
| PASS | Lift needs spin (knuckleball) | 0 rpm: apex 10.9 carry 132.5 · 7000 rpm: apex 33.5 carry 175.5 |
| PASS | Numerical stability — time step | D, 7i, SW converged |
| PASS | Energy — calm air never adds energy | monotonic within sampling noise |
| PASS | Spin decay | 7000 → 6473 rpm in 6.4 s (1.2 %/s) |
| PASS | Tour calibration — 12 benchmark clubs vs TrackMan | D 276.9 · 3W 253.6 · 5W 244.0 · 3H 232.6 · 3i 215.5 · 4i 209.2 · 5i 201.6 · 6i 188.9 · 7i 176.0 · 8i 163.3 · 9i 150.6 · PW 130.0 |
| PASS | Tour — clubs without published data (estimates) | 7W 234.2 · 4H 225.8 · 5H 215.7 · 2i 221.1 · GW 116.4 · SW 98.0 · LW 86.1 · XW 75.6 |
| PASS | Amateur — mean smash over 200 realistic swings vs USGA recreational data | D mean 1.458 (USGA 1.43) · 7i mean 1.321 (USGA 1.37) · PW mean 1.191 (USGA 1.21) |
| PASS | Amateur vs tour — distance comes from speed & delivery | D 216.9 vs 276.9 · 7i 141.2 vs 176.0 |
| PASS | Driver — toe strike (gear effect) | ball 160.5 vs 168.9 · start 3.3° · tilt -16.3° |
| PASS | Driver — heel strike | ball 160.5 · start -3.3° · tilt 16.3° |
| PASS | Driver — high vs low on the face | high 11.7° 2108 rpm 160.4 mph · centre 10.0° 2565 · low 8.3° 3163 rpm |
| PASS | 7-iron — toe / thin / fat | centre 176.0 · toe 164.6 (start 1.3°) · thin 150.4 (launch 12.8°) · fat 8 mm 141.5 (5927 rpm) |
| PASS | MOI governs mishit loss | blade keeps 93.4% · SGI keeps 94.9% |
| PASS | Altitude — Denver (5,280 ft) vs 500 ft | 185.7 vs 176.0 (+5.5%) |
| PASS | Temperature — 95°F vs 75°F | 177.1 vs 176.0 |
| PASS | Wind acts through relative air velocity | head -20.1 · tail +12.5 |
| PASS | Rain — water between face and ball | 6588 vs 7193 rpm |
| PASS | Landing surfaces — same mid-iron landing | fairway 6.6 · rough 1.6 · deep 0.3 · bunker 0.0 · green 20.4 yd |
| PASS | Firmness — firm vs soft fairway | firm 10.5 · soft 6.1 yd |
| PASS | No ground penetration, bounded bounces | 4 bounces, rest at 269.8 yd |
| PASS | Bunker — steep landings sometimes plug | 11/60 plugged |
| PASS | Putting — skid then roll | launch 3.369 m/s, initial spin 19 rad/s backspin; head 5.0 mph |
| PASS | Putting speed modes — 20 ft uphill (2%) | assisted 67% → 21.2 ft · simulation 53% → 16.7 ft |
| PASS | Putting — off-centre strikes vs putter MOI | blade keeps 99.1% · mallet 99.6% |
| PASS | Preview = execution | preview carry 176.0 total 176.0 · shot 176.0 / 176.0 |
| PASS | Multiplayer/replay determinism | rest 0.0,-176.0 vs 0.0,-176.0 |
| PASS | Every club × lie × allowed shot type | all combinations finite |
| PASS | Shot types emerge from delivery | stinger apex 18.7 vs 32.6 · flop launch 40.2° · pitch 25.1° · chip 16.9° roll 43.2 vs pitch 4.4 |
| PASS | Equipment trade-offs (measured through the impact model) | SGI speed 1.4% spin -7.2% forg 0.015 · blade -2.9% 11.6% -0.050 · SW spin urethane 0.0% vs ionomer -20.0% |
| PASS | Fittings are physical with trade-offs | power speed×1.008 strike×1.040 · correction speed×0.994 strike×0.891 face×0.940 |

## 7. Known limitations

- Equipment is modelled by archetype (game-improvement, players distance, blade, low-spin driver…), not by manufacturer data; two models with the same archetype perform alike. Real brand names are labels only.
- Shaft flex is auto-fitted to swing speed; there is no shaft shop.
- η(δ) (spin efficiency) and turf drag are empirical fits, not first-principles.
- AI opponents' scores still come from the statistical hole simulator, not from simulated shots.
- Driver: a 10 mm low strike loses less ball speed (−1.3 mph) than a 10 mm high strike (−8.5 mph). On real drivers low strikes usually cost more; the hot-spot weighting needs another pass.
- The old spin-back / bite gates for Spinner and max-backspin shots are kept on top of the impact model.
