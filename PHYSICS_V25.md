# Backyard Golf v25 — physics validation, calibration and visual review

V25 keeps V24's single shared engine (`Shot.delivery → Impact.impact → Physics.simulate`) for every mode and fixes the
four documented V24 inaccuracies. Every number below is produced by the game's own code:

- `node tools/validate-physics.js --md --compare <v24.json>` — launch-monitor style report, all 20 full-swing clubs, both profiles, strikes, equipment, ground
- `node tools/calibrate-physics.js [--fit|--md]` — TrackMan calibration report / refit
- `node tools/audit-frames.js` — playback-frame defect audit (130 shot timelines)
- `tests.html` (also runs in Node) — 59 automated checks

"Benchmark" means a published measurement; "estimate" means a simulated value with no published data. V24 values were
measured by running the same tools on the shipped V24 files (commit b8d07a6).

## 1. The four V24 issues — root cause and fix

### A. Driver strike height (highest priority)

**V24 behaviour:** ±10 mm from the player's mean strike: high −8.5 mph, low −1.3 mph; high strikes lost more *total*
distance (−10.3 yd) than low strikes (−8.8 yd).

**Root causes (in `js/impact.js`):**
1. Effective mass, gear-effect lever arms and the COR "hot spot" were all measured from the geometric face centre /
   the CG height (`cgY`), not from the CG **projected onto the face along the face normal**. On a lofted driver with the
   CG 38 mm deep, the projection sits ~7 mm higher than the CG itself, so the model's lever arms were wrong.
2. The driver's face roll radius was 400 mm (≈1.4° of loft per 10 mm); TrackMan's definition gives ≈2° per 10 mm
   (≈290 mm).
3. Wood heads used a vertical MOI of 0.62 × heel-toe MOI; modern drivers are closer to 0.75.
4. Head pitch during contact added 0.25 of the post-impact rotation to the loft, double counting with the roll.
5. The vertical gear effect shared one factor with the horizontal one and was too weak to produce the measured
   spin change, so low strikes barely gained spin (+598 rpm in V24, partly cancelled by the roll).

**Fix:** projected-CG lever arms (`cgProjY = cgY + cgDepth·sin(loft)`) for effective mass, head twist and gear effect;
a wood hot spot 5 mm above the projected CG (`hotYWood`); asymmetric off-centre COR loss (below ×1.5, above ×0.6);
driver bulge/roll 290 mm, fairway woods 300 mm; wood vertical MOI 0.75; pitch twist 0.1; a separate vertical gear factor
(1.4). Driver/wood/hybrid CG heights were lowered so the projected CG sits near face centre, and the whole set
was refitted.

**Behaviour now (tour driver, ±10 mm from the mean strike):**

| Strike | Ball mph | Launch | Spin | Carry | Total |
|---|---|---|---|---|---|
| Centre | 170.7 | 10.4° | 2829 | 277.0 | 293.9 |
| High +10 mm | 164.6 (−6.1) | 12.1° (+1.7) | 2094 (−735) | 262.7 | 287.7 (−6.2) |
| Low −10 mm | 167.6 (−3.1) | 8.5° (−1.9) | 3661 (+832) | 268.3 | 280.5 (−13.4) |
| Toe 10 mm | 166.8 | start +2.3° | 2999, tilt −11.5° (draw) | 268.5 | 285.2 |
| Heel 10 mm | 166.8 | start −2.3° | 2999, tilt +11.5° (fade) | 268.5 | 285.2 |

**Reference behaviour used:** MyGolfSpy's vertical impact study (Foresight GC2/HMT): across all testers ball speed
dropped by more than 6 mph on high-face shots and 2.73 mph on low-face shots, yet high-face shots went further thanks to
higher launch and lower spin; for swing speeds over 100 mph, low-face shots lost 10.7 yd of total distance and high-face
shots about 1 yd. TrackMan: a 10 mm low impact lowers dynamic loft by about 2°. V25 therefore keeps "high loses more ball
speed than low" (the published pattern) but fixes everything that made V24 incoherent: low strikes now lose real ball
speed, launch lower and spin much more, and **total distance now ranks centre > high > low** as in the study. V24's
"low strikes lose almost nothing" (−1.3 mph) is gone. Carry still ranks high below low; the study reports total distance
only.

Sources: https://mygolfspy.com/mygolfspy-labs-the-impact-location-study/ ·
https://www.trackman.com/blog/golf/club-data-definitions ·
https://usga.org/content/dam/usga/pdf/Equipment/R22-07%20The%20effect%20of%20impact%20position%20on%20driving%20distance.pdf

### B. Pitching-wedge carry

**V24:** 130.0 yd vs TrackMan 2023 142 (−12.0).

**Diagnosis (component by component):**

| Component | V24 | Benchmark | Finding |
|---|---|---|---|
| Club speed | 84 | 84 | ok |
| Ball speed | 102.4 | 104 | 1.6 mph short (~2.5 yd); PW COR estimate too low (smash 1.219 vs TrackMan 1.238) |
| Launch | 23.7 | 23.7 | solved per club |
| Spin | 9569 | 9316 | +3% (minor) |
| Aerodynamics | apex 32.0, land 54° | apex 32, land 51° | **main cause**: the lift coefficient was hard-capped at 0.38, so every short iron and wedge flew at the same capped Cl — the slower, spinnier PW had no more lift than a 9-iron; and the low-Reynolds drag rise (below Re 7×10⁴, where a wedge spends its whole flight) was not damped by spin |
| Integration | — | — | not a cause: quartering the time step changes carry < 0.4 yd |

**Fix:** smooth lift saturation `Cl = x/(1+(x/clMax)⁴)^¼` instead of the hard cap; a spin-damped drag-crisis term
(`/(1 + S/crisisS)`); PW–XW COR raised by +0.012–0.015 (TrackMan smash); global refit.

**Now:** PW 135.1 yd (+5.1), ball 103.3 mph, apex 31.5, land 51.8°. **Remaining −6.9 yd** against the 2023 figure. That
figure looks inconsistent with the same dataset's 9-iron: 112 → 104 mph (−7%) costs only 10 yd (152 → 142, −6.6%), while
TrackMan's own older table (102 mph, 24.2°, 9304 rpm) carries 136 yd. V25 sits 1 yd from that older, internally
consistent benchmark and keeps a PW/9-iron carry ratio of 0.884 (V24 0.863). The physics was not forced to 142.

### C. Long-iron descent

**V24:** 3i 41.0° / 4i 41.8° / 5i 44.3° vs TrackMan 46/48/50 (5–6° shallow, apex 3–4 yd low).

**Cause:** the same lift cap (long irons reach S ≈ 0.4 late in flight and were capped), plus too little drag late in
flight at low Reynolds number.

**Now:** 43.4 / 44.2 / 46.2° (2.4 / 2.4 / 1.9° steeper; residual 2.6–3.8°), apex 29.0 / 29.4 / 31.1 yd (TM 30/31/33).
Closing the rest with a single global aero model would cost driver and wedge accuracy (tested in five refits); it is
documented as a remaining discrepancy.

### D. Short-iron rollout

**V24:** 7i, 8i, 9i, PW all rolled exactly 0 yd on fairways. The first bounce killed all forward speed: Penner's crater law
(crater depth 1.0) was measured on receptive greens and was applied unchanged to fairways.

**Fix:** fairway and tee crater 0.62 (firmer, tighter turf dents less). Firmness, wetness, slope and course-specific ground
settings act on top of it unchanged. Visual follow-up: when spin-back is not earned, a bounce now keeps a short forward hop
instead of stopping dead.

**Now (normal fairway):** 5i 7.3 · 7i 2.6 · 8i 1.7 · 9i 0.9 · PW 0.3 yd. On a firm fairway: 7i 5.1, PW 2.5. On a green:
0 (checks). Driver: 16.9 yd.

## 2. Calibration — tour profile vs TrackMan (model vs benchmark in brackets)

```
club |  ball (TM)   | launch (TM) |  spin (TM)    | apex (TM)  | land (TM)  | carry (TM)   | smash  dynLoft spinLoft
D    | 170.7 (171) | 10.4 (10.4) | 2827 (2545) | 33.9 (35) | 41.3 (37) | 277.1 (282) | 1.484  12.9  13.8
3W   | 161.4 (162) | 9.3 (9.3) | 4022 (3663) | 36.2 (32) | 46.1 (43) | 256.3 (249) | 1.467  11.9  14.2
5W   | 156.1 (156) | 9.7 (9.7) | 4178 (4322) | 35.3 (33) | 46.1 (47) | 246.4 (236) | 1.472  12.4  14.9
3H   | 149.5 (149) | 10.2 (10.2) | 4392 (4587) | 33.9 (31) | 46.0 (47) | 233.9 (231) | 1.466  13.1  15.8
3i   | 140.1 (142) | 10.3 (10.3) | 4478 (4404) | 29.0 (30) | 43.4 (46) | 216.3 (218) | 1.401  13.5  16.6
4i   | 137.0 (137) | 10.8 (10.8) | 4745 (4782) | 29.4 (31) | 44.2 (48) | 209.7 (209) | 1.398  14.2  17.6
5i   | 133.4 (132) | 11.9 (11.9) | 5278 (5280) | 31.1 (33) | 46.2 (50) | 201.2 (199) | 1.390  15.6  19.3
6i   | 128.5 (127) | 14.0 (14) | 6298 (6204) | 33.7 (32) | 49.1 (49) | 188.4 (188) | 1.367  18.4  22.5
7i   | 123.4 (123) | 16.1 (16.1) | 7193 (7124) | 34.7 (34) | 50.5 (50) | 176.3 (176) | 1.342  21.1  25.4
8i   | 117.5 (118) | 17.8 (17.8) | 7772 (8078) | 33.3 (33) | 50.5 (50) | 164.1 (164) | 1.320  23.3  27.8
9i   | 112.2 (112) | 20.0 (20) | 8571 (8793) | 32.9 (32) | 51.2 (51) | 152.8 (152) | 1.289  26.3  31.0
PW   | 103.3 (104) | 23.7 (23.7) | 9528 (9316) | 31.5 (32) | 51.8 (51) | 135.1 (142) | 1.230  31.3  36.3
rms error score 4.083
```

V24 rms score was 4.391; V25 is 4.083. Per club only dynamic loft is solved (to match launch angle). One global set of
aero and impact constants serves every club.

## 3. Before / after — every full-swing club, both profiles, strikes, equipment, ground

### Tour profile — centred stock shot, fairway (V24 → V25, change in brackets)

| Club | Ball mph | Smash | Launch ° | Spin | Apex yd | Land ° | Carry | Total | Roll | Benchmark carry / land |
|---|---|---|---|---|---|---|---|---|---|---|
| D | 168.9 → 170.7 (+1.8) | 1.469 → 1.484 (+0.015) | 10 → 10.4 (+0.4) | 2565 → 2829 (+264) | 32.6 → 33.9 (+1.3) | 39.6 → 41.3 (+1.7) | 276.9 → 277 (+0.1) | 291.5 → 293.9 (+2.4) | 14.6 → 16.9 (+2.3) | 282 / 37° (TrackMan) |
| 3W | 159.9 → 161.4 (+1.5) | 1.454 → 1.467 (+0.013) | 9.5 → 9.3 (-0.2) | 4178 → 4020 (-158) | 34.8 → 36.2 (+1.4) | 45.3 → 46.1 (+0.8) | 253.6 → 256.3 (+2.7) | 258.7 → 266.2 (+7.5) | 5.1 → 9.9 (+4.8) | 249 / 43° (TrackMan) |
| 5W | 154.8 → 156.1 (+1.3) | 1.461 → 1.472 (+0.011) | 9.9 → 9.7 (-0.2) | 4303 → 4177 (-126) | 33.4 → 35.3 (+1.9) | 44.9 → 46.1 (+1.2) | 244 → 246.4 (+2.4) | 249.3 → 255.9 (+6.6) | 5.3 → 9.5 (+4.2) | 236 / 47° (TrackMan) |
| 7W | 150.3 → 150.7 (+0.4) | 1.46 → 1.463 (+0.003) | 11.1 → 11.1 (+0.0) | 4787 → 4858 (+71) | 35.7 → 39.1 (+3.4) | 47.3 → 49.4 (+2.1) | 234.2 → 233.3 (-0.9) | 237.2 → 239.5 (+2.3) | 3 → 6.2 (+3.2) | estimate |
| 3H | 149 → 149.5 (+0.5) | 1.46 → 1.466 (+0.006) | 10.2 → 10.2 (+0.0) | 4467 → 4389 (-78) | 31.3 → 33.9 (+2.6) | 44.1 → 46 (+1.9) | 232.6 → 233.9 (+1.3) | 238.4 → 243 (+4.6) | 5.8 → 9.1 (+3.3) | 231 / 47° (TrackMan) |
| 4H | 145.9 → 145.7 (-0.2) | 1.459 → 1.457 (-0.002) | 11.2 → 11.5 (+0.3) | 4903 → 4980 (+77) | 33.5 → 37.2 (+3.7) | 46.4 → 48.9 (+2.5) | 225.8 → 224.2 (-1.6) | 229.2 → 230.5 (+1.3) | 3.5 → 6.3 (+2.8) | estimate |
| 5H | 142.1 → 141.3 (-0.8) | 1.45 → 1.442 (-0.008) | 12.9 → 13.1 (+0.2) | 5618 → 5741 (+123) | 37.2 → 40.1 (+2.9) | 49.6 → 51.2 (+1.6) | 215.7 → 212.2 (-3.5) | 216.8 → 216.1 (-0.7) | 1.1 → 3.9 (+2.8) | estimate |
| 2i | 144.2 → 144.3 (+0.1) | 1.414 → 1.415 (+0.001) | 8.3 → 8.5 (+0.2) | 3611 → 3709 (+98) | 21 → 23.1 (+2.1) | 33.6 → 36.6 (+3.0) | 221.1 → 223.4 (+2.3) | 238.6 → 240.3 (+1.7) | 17.6 → 16.9 (-0.7) | estimate |
| 3i | 140.1 → 140.1 (+0.0) | 1.401 → 1.401 (+0.000) | 10.3 → 10.3 (+0.0) | 4466 → 4477 (+11) | 26.5 → 29 (+2.5) | 41 → 43.4 (+2.4) | 215.5 → 216.3 (+0.8) | 223.6 → 226.8 (+3.2) | 8.2 → 10.5 (+2.3) | 218 / 46° (TrackMan) |
| 4i | 137 → 137 (+0.0) | 1.398 → 1.398 (+0.000) | 10.8 → 10.8 (+0.0) | 4741 → 4746 (+5) | 26.8 → 29.4 (+2.6) | 41.8 → 44.2 (+2.4) | 209.2 → 209.7 (+0.5) | 216.1 → 219.1 (+3.0) | 6.9 → 9.4 (+2.5) | 209 / 48° (TrackMan) |
| 5i | 133.4 → 133.4 (+0.0) | 1.39 → 1.39 (+0.000) | 11.9 → 11.9 (+0.0) | 5282 → 5279 (-3) | 28.6 → 31.1 (+2.5) | 44.3 → 46.2 (+1.9) | 201.6 → 201.2 (-0.4) | 206 → 208.4 (+2.4) | 4.4 → 7.3 (+2.9) | 199 / 50° (TrackMan) |
| 6i | 128.7 → 128.5 (-0.2) | 1.369 → 1.367 (-0.002) | 14 → 14 (+0.0) | 6305 → 6298 (-7) | 32.3 → 33.7 (+1.4) | 48.6 → 49.1 (+0.5) | 188.9 → 188.4 (-0.5) | 189.9 → 192.7 (+2.8) | 1.1 → 4.3 (+3.2) | 188 / 49° (TrackMan) |
| 7i | 123.8 → 123.4 (-0.4) | 1.345 → 1.342 (-0.003) | 16.1 → 16.1 (+0.0) | 7193 → 7194 (+1) | 34.5 → 34.7 (+0.2) | 51.3 → 50.5 (-0.8) | 176 → 176.3 (+0.3) | 176 → 178.9 (+2.9) | 0 → 2.6 (+2.6) | 176 / 50° (TrackMan) |
| 8i | 117.9 → 117.5 (-0.4) | 1.325 → 1.32 (-0.005) | 17.8 → 17.8 (+0.0) | 7754 → 7774 (+20) | 34 → 33.3 (-0.7) | 52 → 50.5 (-1.5) | 163.3 → 164.1 (+0.8) | 163.3 → 165.8 (+2.5) | 0 → 1.7 (+1.7) | 164 / 50° (TrackMan) |
| 9i | 112.4 → 112.2 (-0.2) | 1.292 → 1.289 (-0.003) | 20 → 20 (+0.0) | 8522 → 8573 (+51) | 34.1 → 32.9 (-1.2) | 53.2 → 51.2 (-2.0) | 150.6 → 152.8 (+2.2) | 150.6 → 153.7 (+3.1) | 0 → 0.9 (+0.9) | 152 / 51° (TrackMan) |
| PW | 102.4 → 103.3 (+0.9) | 1.219 → 1.23 (+0.011) | 23.7 → 23.7 (+0.0) | 9569 → 9528 (-41) | 32 → 31.5 (-0.5) | 54 → 51.8 (-2.2) | 130 → 135.1 (+5.1) | 130 → 135.4 (+5.4) | 0 → 0.3 (+0.3) | 142 / 51° (TrackMan) |
| GW | 95.3 → 95.7 (+0.4) | 1.162 → 1.167 (+0.005) | 26.4 → 26.7 (+0.3) | 10080 → 10205 (+125) | 29.8 → 29.5 (-0.3) | 54.1 → 52 (-2.1) | 116.4 → 120.6 (+4.2) | 116.4 → 120.8 (+4.4) | 0 → 0.2 (+0.2) | estimate |
| SW | 85.1 → 85.3 (+0.2) | 1.077 → 1.08 (+0.003) | 29.9 → 30.1 (+0.2) | 10254 → 10607 (+353) | 25.7 → 25.7 (+0.0) | 53.5 → 51.6 (-1.9) | 98 → 101.6 (+3.6) | 98 → 101.9 (+3.9) | 0 → 0.3 (+0.3) | estimate |
| LW | 78 → 78.1 (+0.1) | 1.026 → 1.027 (+0.001) | 31.6 → 31.8 (+0.2) | 9932 → 10433 (+501) | 22.3 → 22.4 (+0.1) | 52.5 → 50.8 (-1.7) | 86.1 → 89.1 (+3.0) | 86.1 → 89.7 (+3.6) | 0 → 0.6 (+0.6) | estimate |
| XW | 71.7 → 71.7 (+0.0) | 0.982 → 0.982 (+0.000) | 32.9 → 33.1 (+0.2) | 9476 → 10108 (+632) | 19.3 → 19.4 (+0.1) | 51.3 → 49.8 (-1.5) | 75.6 → 78.2 (+2.6) | 75.6 → 79 (+3.4) | 0 → 0.9 (+0.9) | estimate |

### Amateur profile — centred stock shot, fairway (V24 → V25, change in brackets)

| Club | Ball mph | Smash | Launch ° | Spin | Apex yd | Land ° | Carry | Total | Roll | Benchmark carry / land |
|---|---|---|---|---|---|---|---|---|---|---|
| D | 141.1 → 141.8 (+0.7) | 1.496 → 1.504 (+0.008) | 10.1 → 10.6 (+0.5) | 2918 → 3249 (+331) | 21 → 24.3 (+3.3) | 32.4 → 36.8 (+4.4) | 216.9 → 221.1 (+4.2) | 238 → 239.2 (+1.2) | 21.2 → 18.1 (-3.1) | estimate |
| 3W | 132.6 → 131.6 (-1.0) | 1.47 → 1.459 (-0.011) | 10.8 → 10.1 (-0.7) | 3763 → 3845 (+82) | 21.6 → 21.5 (-0.1) | 35.7 → 36.3 (+0.6) | 201 → 199.6 (-1.4) | 215 → 215.9 (+0.9) | 14 → 16.3 (+2.3) | estimate |
| 5W | 128.2 → 127.1 (-1.1) | 1.475 → 1.462 (-0.013) | 11.2 → 10.5 (-0.7) | 3858 → 3956 (+98) | 20.6 → 20.6 (+0.0) | 35.3 → 36 (+0.7) | 191.9 → 190.4 (-1.5) | 206 → 206.5 (+0.5) | 14.1 → 16.1 (+2.0) | estimate |
| 7W | 124.4 → 122.3 (-2.1) | 1.473 → 1.448 (-0.025) | 12.4 → 11.9 (-0.5) | 4252 → 4496 (+244) | 22.2 → 22.7 (+0.5) | 38.1 → 39.5 (+1.4) | 185.3 → 181.6 (-3.7) | 195.9 → 194 (-1.9) | 10.6 → 12.5 (+1.9) | estimate |
| 3H | 123.5 → 122.1 (-1.4) | 1.476 → 1.46 (-0.016) | 11.8 → 10.9 (-0.9) | 3881 → 3780 (-101) | 19.7 → 18.5 (-1.2) | 34.8 → 33.8 (-1.0) | 182.2 → 179.6 (-2.6) | 196.5 → 197.6 (+1.1) | 14.3 → 18 (+3.7) | estimate |
| 4H | 120.8 → 118.7 (-2.1) | 1.473 → 1.448 (-0.025) | 12.9 → 12.2 (-0.7) | 4237 → 4252 (+15) | 21.2 → 20.7 (-0.5) | 37.5 → 37.5 (+0.0) | 178 → 174.4 (-3.6) | 189 → 188.5 (-0.5) | 11 → 14 (+3.0) | estimate |
| 5H | 117.6 → 114.8 (-2.8) | 1.463 → 1.429 (-0.034) | 14.6 → 13.9 (-0.7) | 4821 → 4862 (+41) | 23.8 → 22.8 (-1.0) | 41.4 → 41 (-0.4) | 172.2 → 166.6 (-5.6) | 179 → 177.2 (-1.8) | 6.8 → 10.6 (+3.8) | estimate |
| 2i | 120.3 → 121 (+0.7) | 1.439 → 1.447 (+0.008) | 10 → 9 (-1.0) | 2961 → 2668 (-293) | 12.8 → 10.7 (-2.1) | 24.8 → 21.3 (-3.5) | 165.8 → 160.5 (-5.3) | 194.5 → 193.7 (-0.8) | 28.7 → 33.1 (+4.4) | estimate |
| 3i | 116.8 → 117.6 (+0.8) | 1.424 → 1.434 (+0.010) | 12 → 10.8 (-1.2) | 3662 → 3285 (-377) | 16.4 → 14.8 (-1.6) | 31.4 → 28.7 (-2.7) | 166.4 → 166.6 (+0.2) | 184.7 → 189.7 (+5.0) | 18.3 → 23.1 (+4.8) | estimate |
| 4i | 114.2 → 115 (+0.8) | 1.421 → 1.431 (+0.010) | 12.5 → 11.4 (-1.1) | 3887 → 3506 (-381) | 16.6 → 15.4 (-1.2) | 32.4 → 30.3 (-2.1) | 161.7 → 163 (+1.3) | 178.3 → 184 (+5.7) | 16.6 → 21.1 (+4.5) | estimate |
| 5i | 111.2 → 112 (+0.8) | 1.412 → 1.422 (+0.010) | 13.6 → 12.5 (-1.1) | 4331 → 3942 (-389) | 17.9 → 17.1 (-0.8) | 35.1 → 33.8 (-1.3) | 157.1 → 159.3 (+2.2) | 169.4 → 176.4 (+7.0) | 12.4 → 17.1 (+4.7) | estimate |
| 6i | 107.1 → 107.9 (+0.8) | 1.39 → 1.4 (+0.010) | 15.7 → 14.6 (-1.1) | 5170 → 4779 (-391) | 20.5 → 20.1 (-0.4) | 39.9 → 39 (-0.9) | 150.2 → 152.3 (+2.1) | 157.3 → 164 (+6.7) | 7 → 11.6 (+4.6) | estimate |
| 7i | 103 → 103.7 (+0.7) | 1.365 → 1.375 (+0.010) | 17.8 → 16.7 (-1.1) | 5898 → 5525 (-373) | 22.4 → 21.7 (-0.7) | 43.6 → 42 (-1.6) | 141.2 → 143.4 (+2.2) | 144.9 → 151.8 (+6.9) | 3.7 → 8.5 (+4.8) | estimate |
| 8i | 98 → 98.7 (+0.7) | 1.343 → 1.353 (+0.010) | 19.5 → 18.4 (-1.1) | 6358 → 6020 (-338) | 22.3 → 21.3 (-1.0) | 45.1 → 42.9 (-2.2) | 130.4 → 132.7 (+2.3) | 132.9 → 139.8 (+6.9) | 2.4 → 7 (+4.6) | estimate |
| 9i | 93.4 → 94.3 (+0.9) | 1.309 → 1.322 (+0.013) | 21.7 → 20.6 (-1.1) | 6988 → 6702 (-286) | 22.7 → 21.6 (-1.1) | 47 → 44.5 (-2.5) | 120 → 123.3 (+3.3) | 120.9 → 128.6 (+7.7) | 0.9 → 5.3 (+4.4) | estimate |
| PW | 84.7 → 86.9 (+2.2) | 1.23 → 1.261 (+0.031) | 25.7 → 24.7 (-1.0) | 7881 → 7579 (-302) | 21.9 → 21.6 (-0.3) | 49 → 46.6 (-2.4) | 101.6 → 107.8 (+6.2) | 101.7 → 111.1 (+9.4) | 0 → 3.3 (+3.3) | estimate |
| GW | 78.8 → 80.6 (+1.8) | 1.171 → 1.198 (+0.027) | 28.4 → 27.7 (-0.7) | 8290 → 8184 (-106) | 20.5 → 20.5 (+0.0) | 49.5 → 47.5 (-2.0) | 89.7 → 95.4 (+5.7) | 89.7 → 97.5 (+7.8) | 0 → 2.1 (+2.1) | estimate |
| SW | 70.2 → 71.9 (+1.7) | 1.083 → 1.11 (+0.027) | 31.9 → 31.2 (-0.7) | 8416 → 8591 (+175) | 17.8 → 18.2 (+0.4) | 49.6 → 47.9 (-1.7) | 74 → 79.4 (+5.4) | 74 → 81 (+7.0) | 0 → 1.6 (+1.6) | estimate |
| LW | 64.2 → 65.9 (+1.7) | 1.031 → 1.057 (+0.026) | 33.6 → 33 (-0.6) | 8143 → 8494 (+351) | 15.5 → 16 (+0.5) | 49 → 47.5 (-1.5) | 64.2 → 68.9 (+4.7) | 64.2 → 70.6 (+6.4) | 0 → 1.7 (+1.7) | estimate |
| XW | 59 → 60.6 (+1.6) | 0.985 → 1.012 (+0.027) | 34.9 → 34.4 (-0.5) | 7761 → 8266 (+505) | 13.5 → 14 (+0.5) | 48.3 → 47 (-1.3) | 55.9 → 60.1 (+4.2) | 56.1 → 62 (+5.9) | 0.2 → 1.8 (+1.6) | estimate |

### Strike matrix (tour driver, 7-iron, PW; ±10 mm from the player's mean strike)

| Club | Strike | Ball mph | Launch ° | Start ° | Spin | Tilt ° | Carry | Total | Lateral |
|---|---|---|---|---|---|---|---|---|---|
| D | centre | 168.9 → 170.7 | 10 → 10.4 | 0 → 0 | 2565 → 2829 | 0 → 0 | 276.9 → 277 | 291.5 → 293.9 | 0 → 0 |
| D | toe10 | 165.1 → 166.8 | 10 → 10.4 | 2.2 → 2.3 | 2743 → 2999 | -12.2 → -11.5 | 267 → 268.5 | 282.6 → 285.2 | -14.3 → -14 |
| D | heel10 | 165.1 → 166.8 | 10 → 10.4 | -2.2 → -2.3 | 2743 → 2999 | 12.2 → 11.5 | 267 → 268.5 | 282.6 → 285.2 | 14.3 → 14 |
| D | high10 | 160.4 → 164.6 | 11.7 → 12.1 | 0 → 0 | 2108 → 2094 | 0 → 0 | 262 → 262.7 | 281.2 → 287.7 | 0 → 0 |
| D | low10 | 167.6 → 167.6 | 8.3 → 8.5 | 0 → 0 | 3163 → 3661 | 0 → 0 | 270.2 → 268.3 | 282.7 → 280.5 | 0 → 0 |
| D | thin | 161.4 → 160.5 | 7.3 → 7.6 | 0 → 0 | 3438 → 4021 | 0 → 0 | 255.4 → 253.5 | 270.6 → 265.8 | 0 → 0 |
| D | fat6 | 148.6 → 150.2 | 10 → 10.4 | 0 → 0 | 2194 → 2438 | 0 → 0 | 230 → 231.7 | 257.5 → 257.7 | 0 → 0 |
| 7i | centre | 123.8 → 123.4 | 16.1 → 16.1 | 0 → 0 | 7193 → 7194 | 0 → 0 | 176 → 176.3 | 175.7 → 178.9 | 0 → 0 |
| 7i | toe10 | 120.7 → 120.5 | 16 → 16 | 0.9 → 0.9 | 7164 → 7161 | 0.7 → 0.6 | 170.9 → 171.4 | 171 → 174.6 | 3.7 → 3.6 |
| 7i | heel10 | 120.7 → 120.5 | 16 → 16 | -0.9 → -0.9 | 7164 → 7161 | -0.7 → -0.6 | 170.9 → 171.4 | 171 → 174.6 | -3.7 → -3.6 |
| 7i | high10 | 117.7 → 121.7 | 17 → 16.5 | 0 → 0 | 7025 → 6551 | 0 → 0 | 165.8 → 175.2 | 165.9 → 178.7 | 0 → 0 |
| 7i | low10 | 117.9 → 113.1 | 14.8 → 15.3 | 0 → 0 | 7212 → 7620 | 0 → 0 | 166.3 → 157.2 | 166.9 → 161.3 | 0 → 0 |
| 7i | thin | 112.7 → 106.9 | 13.4 → 14.1 | 0 → 0 | 6809 → 7360 | 0 → 0 | 157.4 → 145.1 | 160.7 → 152.3 | 0 → 0 |
| 7i | fat6 | 108.6 → 108.3 | 16.2 → 16.2 | 0 → 0 | 6243 → 6254 | 0 → 0 | 151.5 → 151.1 | 154.5 → 157.6 | 0 → 0 |
| PW | centre | 102.4 → 103.3 | 23.7 → 23.7 | 0 → 0 | 9569 → 9528 | 0 → 0 | 130 → 135.1 | 129.3 → 135.4 | 0 → 0 |
| PW | toe10 | 99.8 → 100.6 | 23.5 → 23.5 | 0.8 → 0.9 | 9526 → 9484 | 1.1 → 1 | 126.1 → 130.8 | 125.4 → 131.4 | 2.9 → 3 |
| PW | heel10 | 99.8 → 100.6 | 23.5 → 23.5 | -0.8 → -0.9 | 9526 → 9484 | -1.1 → -1 | 126.1 → 130.8 | 125.4 → 131.4 | -2.9 → -3 |
| PW | high10 | 96.6 → 101 | 24.4 → 24 | 0 → 0 | 9467 → 9207 | 0 → 0 | 120.5 → 131.5 | 119.8 → 132 | 0 → 0 |
| PW | low10 | 98 → 94.6 | 22.3 → 22.7 | 0 → 0 | 9444 → 9610 | 0 → 0 | 123.8 → 120.5 | 123.1 → 122.2 | 0 → 0 |
| PW | thin | 95.9 → 91.4 | 19.4 → 20 | 0 → 0 | 8580 → 8811 | 0 → 0 | 122.1 → 114.8 | 122.4 → 119.5 | 0 → 0 |
| PW | fat6 | 89.6 → 90.4 | 23.8 → 23.8 | 0 → 0 | 8306 → 8275 | 0 → 0 | 110.4 → 114 | 110.2 → 116.3 | 0 → 0 |

### Equipment configurations (tour, centred stock shot; mishit = 12 mm toe)

| Config | Ball mph | Spin | Carry | Mishit keeps ball speed | Mishit carry loss | Strike scatter × | Face error × |
|---|---|---|---|---|---|---|---|
| 7i stock | 123.4 | 7194 | 176.3 | 96.6% | 7 | 1 | 1 |
| 7i blade (mb) | 120.3 | 7870 | 168.4 | 95.1% | 9.5 | 1 | 1 |
| 7i SGI | 124.9 | 6799 | 180.3 | 97.1% | 6.2 | 1 | 1 |
| 7i players-distance | 124.8 | 6983 | 179.2 | 96.6% | 6.9 | 1 | 1 |
| D stock | 170.7 | 2829 | 277 | 96.7% | 12.3 | 1 | 1 |
| D low-spin | 168.7 | 2260 | 268.2 | 96.1% | 12.2 | 1 | 1 |
| D max | 170.8 | 3283 | 276.6 | 97.3% | 10.2 | 1 | 1 |
| D draw | 170.5 | 3003 | 276.5 | 96.3% | 14.7 | 1 | 1 |
| D power fitting | 171.9 | 2852 | 279.4 | 96.7% | 12.3 | 1.04 | 1 |
| D correction fitting | 169.9 | 2618 | 273.7 | 96.7% | 12.2 | 0.891 | 0.94 |
| D launch fitting | 170 | 3464 | 274.8 | 96.7% | 11.5 | 1 | 1 |
| SW ball spin | 85.3 | 10607 | 101.6 | — | — | — | — |
| SW ball distance | 85.4 | 8499 | 103.1 | — | — | — | — |
| SW ball generic | 84.8 | 8288 | 100 | — | — | — | — |

### Ground conditions (roll after landing, yd)

| Club | fairway | fairwayFirm | fairwaySoft | fairwayWet | green | rough | downslope3 | upslope3 |
|---|---|---|---|---|---|---|---|---|
| D | 14.6 → 16.9 | 21.2 → 21.1 | 13.2 → 15.7 | 10.1 → 13.7 | 37.2 → 31.8 | 3.6 → 2.7 | 12 → 16 | 17.8 → 18 |
| 5i | 4.4 → 7.3 | 8.2 → 10.4 | 4.2 → 6.7 | 2.4 → 4.5 | 13 → 8.7 | 0.8 → 0.4 | 6.4 → 9.4 | 2.6 → 5.1 |
| 7i | 0 → 2.6 | 1.5 → 5.1 | 0 → 2.1 | 0 → 1.3 | 0 → 0 | 0 → 0 | 1 → 4.9 | 0 → 0.6 |
| 9i | 0 → 0.9 | 0 → 3.5 | 0 → 0.9 | 0 → 0.5 | 0 → 0 | 0 → 0 | 0 → 3.3 | 0 → 0 |
| PW | 0 → 0.3 | 0 → 2.5 | 0 → 0.3 | 0 → 0.1 | 0 → 0 | 0 → 0 | 0 → 2.3 | 0 → 0 |
| SW | 0 → 0.3 | 0.1 → 2.4 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 1.1 | 0 → 0 |


**Amateur profile:** the only benchmark is the USGA recreational smash factor (driver 1.43, 7-iron 1.37, PW 1.21),
matched as a mean over 200 realistic swings including mishits: 1.465 / 1.324 / 1.214 (test tolerance ±0.05). Amateur iron
delivery was changed from +1.6° to +0.2° added loft. An amateur 2-iron carries a little less than the amateur 3-iron;
this is realistic (it cannot be launched) and is exempted in the ordering test.

## 4. Equipment (measured through the same impact engine)

| Item | V24 | V25 |
|---|---|---|
| Blade 7i: ball speed kept on a 12 mm toe miss | 95.7% | 95.1% |
| SGI 7i: ball speed kept on a 12 mm toe miss | 96.7% | 97.1% |
| Carry lost on a toe miss: blade / SGI | 8.0 / 7.2 yd | 9.5 / 6.2 yd |
| MAX driver forgiveness score vs stock | +0.016 | +0.030 |
| Low-spin driver forgiveness score vs stock | −0.020 | −0.028 |
| Launch fitting, driver spin | +28.4% | +22.5% |
| Mini driver strike scatter | ×1.09 (wider — sign bug) | ×0.91 (tighter) |

**Physics changes:**
- Each head archetype now has its own off-centre COR loss (face design and size). Blades and low-spin heads lose more;
  SGI, MAX and rescue heads lose less.
- The shop's forgiveness metric is averaged over 12–14 mm heel/toe misses around the player's mean strike. V24 used a
  single low-toe point measured from the face centre. Once lever arms are measured from the projected CG, that point
  ranked heads by CG height instead of MOI and face (during development the MAX driver briefly measured *less* forgiving
  than stock), so it was replaced.
- The forgiveness fitting widens the hot zone (×0.93 COR loss).
- The launch fitting is softer (¾° loft, half the kick change): +22.5% driver spin instead of +28.4% in V24.

**Bug fixed:** a shorter shaft (mini driver) *widened* the strike pattern because the sign was reversed. It now tightens
it (×0.91).

**Descriptions corrected (15):**
- GT2 "Forgiving, mid spin" → "Mid spin all-rounder"
- G440 LST "very stable" → "workable"
- Black Ops "Premium speed" → "Mid launch, mid spin"
- Low-spin tour driver "Fastest" → "Lowest spin, least forgiving"
- Qi35 fairway "Hot face" (measured −1.8% speed) → "High launch, easy to get up"
- GT2 fairway / Elyte fairway / Elyte hybrid claims that measured identical to stock → neutral
- ZipCore "Easy launch" → "Hot face, forgiving"
- RTZ / Opus / Snakebite spin claims (identical to stock) → "Tour-standard spin"
- Distance ball "Longer" (measured −0.6% driver speed at tour speed) → "Low spin, less bite"
- Soft ball "Forgiving feel" → "Soft feel, lower spin"
- Tour X "Fast and spinny" → "Extra driver spin, firm feel"

**Pro Shop UI:**
- The detail panel now shows a measured line ("Measured vs stock: ball speed · spin · heel/toe misses …").
- Every fitting shows what it physically does.
- An automated test checks every forgiveness, spin, speed and launch claim in the shop against the measured effect:
  32 claims, all consistent.

## 5. Visual physics review

Gameplay sessions ran in headless Chromium (SwiftShader WebGL) on the production package, with screenshots per
scenario: driver centre / toe / heel / high / low, 7-iron onto a green, PW approach, SW spinner, PW chip, LW flop, 9-iron
onto the fairway, bunker splash, plugged lie and a 25 ft putt. In-game ball positions were compared with the simulated
frames at mid-flight and at landing: the difference was 0.000 in every scenario.

**Defects found and fixed:**
1. **Bounce in mid-air.** Frames were kept at 60 Hz only, so the played-back ball turned round up to ~0.4 m short of and
   above the real pitch mark. A frame is now always recorded at every ground contact.
2. **Wall stop.** A checking shot lost all horizontal speed on contact and hopped straight up when spin-back was not
   earned. It now keeps a short forward hop on fairways; on greens the tilted crater still gives a near-vertical
   hop-and-stop, which is realistic for a high-spin wedge.
3. **Dead stop on fairways.** Short irons stopped dead on fairways (issue D).

**Automated audit (`tools/audit-frames.js`, 130 timelines across every club, surface, strike, shot type, slope and putt):**
no teleporting, no ball below the ground, no in-flight kinks, no wrong-way bounces, and no landing-frame vs carry
mismatch.

**Swing contact:** the club head is 0.02 m (7-iron) and 0.00 m (driver) from the ball in the impact pose. The ball starts
moving exactly when the downswing reaches impact (`playT = 0`).


**Representative screenshots:** `v25-visual-review.jpg` (15 gameplay captures).

![V25 visual review](v25-visual-review.jpg)

### Mode regression (production package, Chromium)

One reference shot (7-iron, centred, neutral, standard air, same seed) was run in Home, Quick Play, Practice Range,
Putting Practice and Career. Ball speed, launch, spin, carry, total and smash were **identical in all 5 modes**
(123.44 mph, 16.10°, 7194 rpm, 176.30 / 178.92 yd).

Other checks:
- **Preview vs shot:** on a real Quick Play hole the preview matches a neutral centred shot exactly (276.338 / 293.255 yd).
- **Multiplayer:** the shot sent as JSON and re-simulated with the shared seed is identical (the path a remote client
  uses). Live online rooms were **not** tested: Firebase is not reachable from the sandbox.
- **Replay:** plays the same frames (max ball offset 0.023 yd, which is the ball radius at the pre-roll start).
- **Practice:** a range 7-iron shot carries 179.6 yd. Putting practice works in both speed modes.
- **Career:** throwaway career in a fresh browser profile. The Pro Shop renders with measured lines and fitting notes, a
  round starts, the equipment hook is active during play and cleared on exit.
- **Other pages:** `tests.html` 59/59; Swing Lab and Course Editor load with no errors (neither runs shots, so there is
  nothing physical to compare).
- **Errors:** no console errors, no failed requests, no HTTP errors across the whole session.

## 6. Performance

Measured in Node (median of 3 runs; course = a real Pine Hollow / Augusta hole with wind):

| Path | V24 | V25 |
|---|---|---|
| Driver flight + ground, flat | 1.08–1.15 ms | 1.16–1.18 ms |
| Preview miss, flat | 1.75–1.82 ms | 1.43–1.54 ms |
| Driver with wind on a real hole | 1.8–2.3 ms | 1.8–2.3 ms |
| Clubs init (14 stock shots) | 31–35 ms | 40–47 ms |

**Changes:**
- The terrain height is looked up once per integration step (V24: twice), and not at all in calm previews.
- No per-step object allocation: aero output and ground-position scratch objects.
- `pow(·, ¼)` replaced by two square roots.

These pay for V25's heavier aerodynamics and extra contact frames, so physics cost is **at parity** with V24 and calm
previews are ~15% faster. Clubs init is ~30% slower: the stock shots now roll out. It only runs on a profile or bag change.

In headless SwiftShader the game renders ~2–3 fps on full courses. This is a limit of the test environment (software
WebGL, ~1M triangles): per-frame JS is ~4 ms.

## 7. Tests — 59/59 pass

| Result | Test | Measured |
|---|---|---|
| PASS | 1. Driver — flat, calm, neutral lie | carry 277.0, total 293.9, apex 33.9, land 41°, ball 171 mph |
| PASS | 2. 7-iron — flat, calm | carry 176.3, total 178.9, spin 7194 rpm |
| PASS | 3. 7-iron — 15 mph headwind | carry 142.6 (-33.7) |
| PASS | 4. 7-iron — 15 mph tailwind | carry 192.3 (+16.0) |
| PASS | 5. 7-iron — 15 mph L→R crosswind | lateral 25.1 yd |
| PASS | 6. 7-iron — rough vs fairway | fairway 176 carry / 7194 rpm — rough 158 carry / 5691 rpm |
| PASS | 7a. Putting — flat green | 10.0 / 19.9 / 38.4 ft |
| PASS | 7b. Putting — 2% uphill / downhill | uphill 15.8 ft, downhill 27.2 ft |
| PASS | 7c. Putting — 2% side slope | break 3.0 ft |
| PASS | 8. Wedge spin — PW onto green | stock roll -0.0 yd, +spin roll -1.1 yd |
| PASS | 9. Temperature — 45°F vs 75°F | carry 173.8 vs 176.3 |
| PASS | 10. Shot shape — draw vs fade | draw lands -18.1, fade lands 18.1 |
| PASS | 11. Trajectory — punch vs high | punch apex 11.6, std 34.7, high 37.6 |
| PASS | 12. Variability — 40 good 7-iron swings | mean 175.1, sd 1.7 yd |
| PASS | Smash factor plausibility — tour (centred strike, all 20 clubs) | D 1.484 · 3W 1.467 · 5W 1.472 · 7W 1.463 · 3H 1.466 · 4H 1.457 · 5H 1.442 · 2i 1.415 · 3i 1.401 · 4i 1.398 · 5i 1.390 · 6i 1.367 · 7i 1.342 · 8i 1.320 · 9i 1.289 · PW 1.230 · GW 1.167 · SW 1.080 · LW 1.027 · XW 0.982 |
| PASS | Smash factor plausibility — amateur (centred strike, all 20 clubs) | D 1.504 · 3W 1.459 · 5W 1.462 · 7W 1.448 · 3H 1.460 · 4H 1.448 · 5H 1.429 · 2i 1.447 · 3i 1.434 · 4i 1.431 · 5i 1.422 · 6i 1.400 · 7i 1.375 · 8i 1.353 · 9i 1.322 · PW 1.261 · GW 1.198 · SW 1.110 · LW 1.057 · XW 1.012 |
| PASS | Ball speed ≤ momentum/COR bound for every club | all clubs within bound |
| PASS | Aerodynamic coefficients (golf ball) | Cd 0.235 Cl 0.164 · S=0: Cl 0.000 · Re 4e4: Cd 0.476 · S 0.35: Cd 0.305 Cl 0.323 |
| PASS | Lift needs spin (knuckleball) | 0 rpm: apex 10.9 carry 131.2 · 7000 rpm: apex 34.1 carry 176.2 |
| PASS | Numerical stability — time step | D, 7i, SW converged |
| PASS | Energy — calm air never adds energy | monotonic within sampling noise |
| PASS | Spin decay | 7000 → 6441 rpm in 6.4 s (1.2 %/s) |
| PASS | Tour calibration — 12 benchmark clubs vs TrackMan | D 277.0 · 3W 256.3 · 5W 246.4 · 3H 233.9 · 3i 216.3 · 4i 209.7 · 5i 201.2 · 6i 188.4 · 7i 176.3 · 8i 164.1 · 9i 152.8 · PW 135.1 |
| PASS | Tour — clubs without published data (estimates) | 7W 233.3 · 4H 224.2 · 5H 212.2 · 2i 223.4 · GW 120.6 · SW 101.6 · LW 89.1 · XW 78.2 |
| PASS | Amateur — mean smash over 200 realistic swings vs USGA recreational data | D mean 1.465 (USGA 1.43) · 7i mean 1.326 (USGA 1.37) · PW mean 1.212 (USGA 1.21) |
| PASS | Amateur vs tour — distance comes from speed & delivery | D 221.1 vs 277.0 · 7i 143.4 vs 176.3 |
| PASS | Driver — toe strike (gear effect) | ball 162.1 vs 170.7 · start 3.5° · tilt -15.4° |
| PASS | Driver — heel strike | ball 162.1 · start -3.5° · tilt 15.4° |
| PASS | Driver — high vs low on the face | high 12.1° 2094 rpm 164.6 mph · centre 10.4° 2829 · low 8.5° 3661 rpm |
| PASS | 7-iron — toe / thin / fat | centre 176.3 · toe 165.3 (start 1.3°) · thin 136.9 (launch 13.6°) · fat 8 mm 141.2 (5940 rpm) |
| PASS | MOI governs mishit loss | blade keeps 92.5% · SGI keeps 95.5% |
| PASS | Altitude — Denver (5,280 ft) vs 500 ft | 186.0 vs 176.3 (+5.5%) |
| PASS | Temperature — 95°F vs 75°F | 177.5 vs 176.3 |
| PASS | Wind acts through relative air velocity | head -20.3 · tail +12.3 |
| PASS | Rain — water between face and ball | 6590 vs 7194 rpm |
| PASS | Landing surfaces — same mid-iron landing | fairway 9.1 · rough 1.2 · deep 0.1 · bunker 0.0 · green 16.9 yd |
| PASS | Firmness — firm vs soft fairway | firm 12.6 · soft 8.4 yd |
| PASS | No ground penetration, bounded bounces | 3 bounces, rest at 268.1 yd |
| PASS | Bunker — steep landings sometimes plug | 11/60 plugged |
| PASS | Putting — skid then roll | launch 3.369 m/s, initial spin 19 rad/s backspin; head 5.0 mph |
| PASS | Putting speed modes — 20 ft uphill (2%) | assisted 67% → 21.2 ft · simulation 53% → 16.7 ft |
| PASS | Putting — off-centre strikes vs putter MOI | blade keeps 99.1% · mallet 99.6% |
| PASS | Preview = execution | preview carry 176.3 total 178.9 · shot 176.3 / 178.9 |
| PASS | Multiplayer/replay determinism | rest 0.0,-178.9 vs 0.0,-178.9 |
| PASS | Every club × lie × allowed shot type | all combinations finite |
| PASS | Shot types emerge from delivery | stinger apex 16.6 vs 33.9 · flop launch 40.3° · pitch 25.2° · chip 17.0° roll 43.9 vs pitch 6.9 |
| PASS | Equipment trade-offs (measured through the impact model) | SGI speed 1.2% spin -5.5% forg 0.031 · blade -2.6% 9.4% -0.088 · SW spin urethane 0.0% vs ionomer -19.9% |
| PASS | Fittings are physical with trade-offs | power speed×1.008 strike×1.040 · correction speed×0.994 strike×0.891 face×0.940 |
| PASS | V25-A. Driver ±10 mm high/low strikes | centre 170.7 mph 10.4° 2829 → total 293.9 · high 164.6 12.1° 2094 → 287.7 · low 167.6 8.5° 3661 → 280.5 |
| PASS | V25-A. Driver heel/toe symmetry and consistency | toe 166.8 mph start 2.3° lat -14.0 · heel 166.8 start -2.3° lat 14.0 |
| PASS | V25-B. Pitching-wedge carry | PW 135.1 (ball 103.3, apex 31.5, land 51.8°) · 9i 152.8 · ratio 0.884 |
| PASS | V25-C. Long-iron descent angles | 3i 43.4° (TM 46°) · 4i 44.2° (TM 48°) · 5i 46.2° (TM 50°) |
| PASS | V25-D. Short-iron rollout on fairways | 5i 7.3 · 7i 2.6 · 8i 1.7 · 9i 0.9 · PW 0.3 yd · 7i firm 5.1 / soft 2.1 / green 0.0 |
| PASS | V25. All 20 full-swing clubs — tour | D 277.0 · 3W 256.3 · 5W 246.4 · 7W 233.3 · 3H 233.9 · 4H 224.2 · 5H 212.2 · 2i 223.4 · 3i 216.3 · 4i 209.7 · 5i 201.2 · 6i 188.4 · 7i 176.3 · 8i 164.1 · 9i 152.8 · PW 135.1 · GW 120.6 · SW 101.6 · LW 89.1 · XW 78.2 |
| PASS | V25. All 20 full-swing clubs — amateur | D 221.1 · 3W 199.6 · 5W 190.4 · 7W 181.6 · 3H 179.6 · 4H 174.4 · 5H 166.6 · 2i 160.5 · 3i 166.6 · 4i 163.0 · 5i 159.3 · 6i 152.3 · 7i 143.4 · 8i 132.7 · 9i 123.3 · PW 107.8 · GW 95.4 · SW 79.4 · LW 68.9 · XW 60.1 |
| PASS | V25. Bag screen = gameplay shot | bag 176.3 / 178.9 · shot 176.3 / 178.9 |
| PASS | V25. Forgiveness ordering | D max 0.030 · stock 0.000 · low-spin -0.028 · 7i SGI 0.031 · GI 0.000 · blade -0.088 · fitting 0.009 · mini strike×0.910 |
| PASS | V25. Pro Shop descriptions match the physics | 32 claims checked, all consistent |
| PASS | V25. Ground conditions for a 7-iron-type landing | firm 8.9 · dry 5.6 · wet 2.7 · first cut 3.8 · rough 0.5 yd |

## 8. Known limitations

- **Driver:** spin 2827 rpm vs TrackMan 2545 (+282; V24 2565) and landing 41° vs 37°. Carry and ball speed match (277 vs
  282 carry, 170.7 vs 171 mph).
- **Fairway woods and 3-hybrid:** apex 2–4 yd high, carry 3–10 yd long; 3W spin +360 rpm.
- **Long irons:** land 2.6–3.8° shallower than TrackMan.
- **PW:** 6.9 yd short of the 2023 TrackMan figure (see §1B for why the figure looks inconsistent).
- **Driver strikes:** high strikes still lose more *carry* than low strikes; only total distance follows the published
  study.
- **Equipment:** remains archetype-level (brands are labels).
- **Model terms:** the spin-efficiency curve η(δ), turf drag, crater depths and the vertical gear factor are calibrated
  empirical terms.
