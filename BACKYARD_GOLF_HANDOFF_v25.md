# Backyard Golf v25 — handoff

**Release:** v25, physics validation, calibration and visual polish. This builds on v24's unified engine; no mode got a
separate physics path.
**Full numbers:** `PHYSICS_V25.md` (before/after tables for all 20 clubs × 2 profiles, strike matrix, equipment, ground,
test list, screenshots). V24 reference: `PHYSICS_V24.md`, `BACKYARD_GOLF_HANDOFF_v24.md`.

## 1. Plan that was followed

1. Capture a V24 baseline with a new reproducible validator, run on the shipped V24 files (commit `b8d07a6`).
2. Find the root cause of each documented issue in the code.
3. Fix the issues.
4. Refit the global constants.
5. Re-measure.
6. Review equipment and shop text against measured effects.
7. Visual review in real gameplay.
8. Performance.
9. Regression tests.
10. Production build QA.
11. Release.

## 2. Root causes and fixes

| V24 issue | Root cause | Fix | Before → after |
|---|---|---|---|
| **A. Driver high/low strikes** (high −8.5 mph, low −1.3 mph; high lost more total than low) | Lever arms (effective mass, gear effect, COR hot spot) were measured from face centre / CG height instead of the **CG projected onto the lofted face**. Face roll too flat (400 mm). Wood vertical MOI too low. Pitch twist double-counted loft. Vertical gear effect too weak. | Projected-CG lever arms; wood hot spot 5 mm above the projected CG; asymmetric off-centre COR loss; driver bulge/roll 290 mm (TrackMan ≈2°/10 mm), woods 300 mm; vertical MOI 0.75; pitch twist 0.1; vertical gear factor 1.4; lower wood CG heights; refit. | ±10 mm: high −6.1 mph, +1.7°, −735 rpm, total −6.2 yd; low −3.1 mph, −1.9°, +832 rpm, total −13.4 yd. Matches the published impact-location pattern (both lose speed; high keeps distance via launch/spin; low loses most). |
| **B. PW 12 yd short** | Hard lift cap (Cl ≤ 0.38) gave every short club the same lift; the low-Reynolds drag rise (where wedges fly) was not damped by spin; PW COR slightly low (smash 1.219 vs 1.238). Integration ruled out (dt test). | Smooth lift saturation; spin-damped drag crisis; PW–XW COR +0.012–0.015; refit. | 130.0 → 135.1 yd. Residual −6.9 vs TrackMan 2023 (142). That figure is inconsistent with the same set's 9-iron; TrackMan's older internally consistent PW (102 mph → 136) is within 1 yd. Not forced. |
| **C. Long irons 5–6° shallow** | The same lift cap (S ≈ 0.4 late in flight) plus too little late drag. | The same aero changes. | 3i/4i/5i 41.0/41.8/44.3° → 43.4/44.2/46.2° (TrackMan 46/48/50). Residual 2.6–3.8°, documented: closing it with one global model costs driver/wedge accuracy (tested over 5 refits). |
| **D. Short irons stop dead** | Penner's green-calibrated crater depth (1.0) was used on fairways, killing forward speed at the first bounce. | Fairway/tee crater 0.62 (firmness, wetness, slope and course settings still apply on top). Checking bounces keep a short forward hop. | 7i 0 → 2.6, 8i 0 → 1.7, 9i 0 → 0.9, PW 0 → 0.3 yd (firm: 7i 5.1); 5i 4.4 → 7.3; green still ~0. |

Calibration rms vs TrackMan: 4.391 → **4.083**. Driver 277.1 carry / 170.7 mph (TM 282 / 171), 7-iron 176.3
(TM 176).

## 3. Exact changes (files)

**`js/impact.js`:**
- Projected-CG lever arms; wood hot spot; asymmetric COR loss (`corLowK`/`corHighK`); separate vertical gear effect
  (`gearEffV`); pitch twist; wood vertical MOI.
- Per-archetype `corOff` for every head.
- Driver archetype COR +0.012 and lower CG heights for drivers/woods/hybrids.
- Forgiveness fitting widens the hot zone; launch fitting softened.
- Shaft-length sign bug fixed.
- Fitting notes rewritten; putter fitting notes added.
- Shop forgiveness metric (heel/toe misses around the mean strike) and launch delta.

**`js/physics.js`:**
- Smooth lift saturation; spin-damped drag crisis.
- A frame at every ground contact; forward check-hop.
- Performance: one terrain lookup per step (none when calm), no per-step allocations, `aeroInto`, sqrt instead of pow.

**`js/config.js`:**
- v25 aero/impact constants (refit); new impact terms; fairway/tee crater 0.62.
- Tour `teeY` 4.5; amateur iron/wedge/hybrid delivery.
- `Golf.VERSION = 25`.

**`js/clubs.js`:** driver/wood face radii, CG heights and COR; PW–XW COR; refit dynamic lofts.

**`js/shot.js`:** `forceStrike` review hook (test/visual tooling only, never set by gameplay).

**Shop:**
- `js/proshop.js`: measured line and fitting notes in the Pro Shop.
- `js/career-data.js`, `js/career-data2.js`: 15 descriptions corrected.
- `style.css`: styles for the measured line and fitting notes.

**Tests:**
- `js/tests.js`: +11 regression checks (48 → 59).
- `tests.html` now loads the career data, so the shop-text test runs in the browser.

**Tools (new):**
- `tools/validate-physics.js`
- `tools/audit-frames.js`
- `tools/calibrate-physics.js`: extended fit set and bounds; flat-repo path fix carried over.

**Docs:** `PHYSICS_V25.md`, `README.md` (v25 section, calibration/validation), `v25-visual-review.jpg`.

**Local only:** `pack.sh` now ships the new tools, the docs and the screenshot sheet.

## 4. Equipment

- **Effects are physical and measurable.**
  - Blade 7i keeps 95.1% of ball speed on a 12 mm toe miss vs SGI 97.1% (V24: 95.7 / 96.7).
  - MAX driver forgiveness +0.030 vs stock, low-spin −0.028.
  - Power fitting: +0.7% speed, ×1.04 strike scatter.
  - Correction fitting: ×0.89 scatter, ×0.94 face error.
  - Mini driver: ×0.91 scatter (was ×1.09 because of the sign bug).
- **Descriptions.** 15 descriptions no longer claim effects the physics doesn't have (e.g. "Hot face" on a head that
  measures −1.8% speed; "Longer" on a ball that is shorter at tour speed; spin claims on wedges identical to stock).
  A permanent test checks all 32 claims.
- **Shop UI.** The detail panel shows "Measured vs stock: …"; each fitting lists what it physically does.

## 5. Visual review — defects found and fixed

| Defect | Cause | Fix |
|---|---|---|
| Ball turned round in mid-air up to ~0.4 m short of / above the pitch mark | Frames only at 60 Hz; the contact frame was not kept | Frame recorded at every ground contact |
| A checking shot "hit a wall" (all horizontal speed gone, vertical hop) | The un-earned spin-back clamp zeroed tangential speed | Keeps a short forward hop (fairways); greens keep the realistic hop-and-stop |
| Short irons dead-stopped on fairways | Issue D | Crater 0.62 |

**Verified, no defect:**
- In-game ball vs simulated frame: 0.000 difference at mid-flight and landing in 15 scenarios.
- `audit-frames.js`: 130 timelines, 0 defects (teleport / below ground / kinks / wrong-way bounces / abrupt stops /
  carry mismatch).
- Club head at the ball in the impact pose (7-iron 0.02 m, driver 0.00 m) at the exact moment the ball leaves
  (`playT = 0`).
- Screenshots: `v25-visual-review.jpg`.

**Limits of the visual review:** headless software WebGL at ~2–3 fps; no human playtest at full frame rate; no mobile
check.

## 6. Tests

- **`tests.html`: 59/59** (the 48 V24 checks unchanged plus 11 new). They run in Node and in Chromium on the production
  package.
- **New checks:**
  - driver high/low and heel/toe
  - PW calibration
  - long-iron descent
  - short-iron rollout (firm/soft/green)
  - all 20 clubs for both profiles
  - bag numbers = gameplay shot
  - forgiveness ordering
  - shop descriptions vs physics
  - ground conditions
- **Cross-mode:** the identical shot gave identical numbers in Home, Quick Play, Range, Putting Practice and Career.
  - Preview equals a neutral shot exactly on a real hole.
  - Multiplayer JSON + seed replay is identical.
  - Replay plays the same frames.
- **Builds:** 828/828 holes build.
- **Errors:** no console errors, failed requests or HTTP errors in production-package sessions.
- **Saves:** testing used throwaway browser profiles; no real saves or settings were touched.

## 7. Performance

| Path | V24 | V25 |
|---|---|---|
| Driver simulate, flat | 1.08–1.15 ms | 1.16–1.18 ms |
| Calm preview miss | 1.75–1.82 ms | 1.43–1.54 ms (−15%) |
| Driver with wind on real holes | parity (1.8–3.3 ms) | parity (1.8–3.3 ms) |
| Clubs init (stock shots now roll out; runs only on a profile or bag change) | 31–35 ms | 40–47 ms |

V25's richer aerodynamics are paid for by halving terrain lookups and removing per-step allocations. Per-frame JS is
small; the headless frame rate is limited by software WebGL.

## 8. Remaining limitations / not verified

- **Driver:** spin +282 rpm vs TrackMan (V24 +20), landing 41° vs 37°.
- **Fairway woods / 3-hybrid:** apex 2–4 yd high, carry 3–10 yd long.
- **Long irons:** land 2.6–3.8° shallow.
- **PW:** −6.9 yd vs the 2023 TrackMan figure (see §2).
- **Driver strikes:** high strikes lose more *carry* than low; only total distance follows the published study.
- **Empirical terms:** η(δ), turf drag, crater depths and the vertical gear factor are calibrated, not derived.
  Equipment is archetype-level.
- **Not verified:** live online multiplayer rooms (Firebase unreachable from the sandbox); full-frame-rate human
  playtest; mobile.

## 9. Release

Pushed with `ship.sh`; the commit hash and live check are recorded in the chat report for this release.
