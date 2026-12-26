# Backyard Golf: 3D golf simulation (prototype)

Backyard Golf is a full-screen 3D golf game for the browser. The ball is simulated: its flight comes out of the physics rather than a fixed distance per club. Clubs are calibrated to TrackMan PGA Tour averages, with an amateur profile as an option.

## Launch

- **Double-click `index.html`.** It runs in Chrome, Edge or Firefox with no server, no build step and no internet (three.js ships in `lib/`).
- **Optional local server:** run `python3 -m http.server` in this folder, then open <http://localhost:8000>.
- **Physics test range:** open `tests.html`. Run the same suite from the command line with `node js/tests.js` after loading the modules (see the top of `js/tests.js`).

A GPU-accelerated browser is recommended. The game targets 60 fps on any recent laptop GPU.

## Performance & stability pass (v36)
Nothing was removed or simplified: courses, physics, lighting, shadows and grass are unchanged. Every terrain and physics result is bit-identical to v35, checked on 288 holes plus a 1,440-shot physics sweep.
- **Exact spatial acceleration for terrain queries.**
  - Traced outlines (Sawgrass, the architect's greens, fairways and bunkers) and hole centrelines are now bucketed into per-cell candidate lists, so a query only visits the edges that can possibly be nearest.
  - The per-edge maths is the same, so results are the same to the bit.
  - Hole builds are 30–60% faster (Sawgrass about 2.7× faster).
  - `Physics.simulate` is up to 3× faster, which shortens the hitch on the frame the ball is struck.
- **Terrain painting.** The fairway distance field is sampled once and reused for two layers, and the bilinear lookup is inlined (it runs per pixel and per physics step). Paint time is down 5–35%.
- **Shadows on demand.**
  - The sun's shadow map re-renders when the sun frustum moves (camera or ball), when the golfer actually moves (swing, walk, reaction), or when the hole changes.
  - Otherwise, for idle motion such as breathing, waggles and the flag, it refreshes at a third of the frame rate.
  - At address, the most common state in a round, about two of three shadow passes are skipped. Flight and swings still update every frame.
- **Smaller hitches.**
  - The flight tracer tube rebuilds at most ~16 times a second instead of every frame.
  - The aim line rewrites its buffer in place during the swing.
  - Next-hole prefetch is split into two short steps behind the card.
  - Audio noise buffers are cached instead of generating up to 190k random samples per sound.
- **Leaks fixed.** Materials and instance buffers of the ball-side grass, the lie grid and the putt preview are now released.
- **UI.** Pro shop filter buttons and the sort select are 40 px tall on touch screens.
- **Measured** (SwiftShader harness; JS times are comparable, absolute FPS isn't):
  - First-hole load: Augusta 868→681 ms, Kapalua 746→558, Sawgrass 1143→621, Obsidian 694→519, Skyfall 671→494, Mirage 770→498.
  - Strike frame: up to 15→4–10 ms.
  - 18 consecutive holes: geometries 76–108, textures 22–27 and JS heap all stable, with no growth.

## Greens, tees & rough realism (v35)
- **The "hairs" on greens are gone, fixed at the source.** Thousands of centimetre-high instanced blade triangles were scattered on greens, collars, tees and fairways. Seen from above, each one resolved to a dark dash, and blades seen from behind were drawn black because three.js flips the normal on a double-sided back face. Short grass is now pure shader turf. The remaining blades (rough and first cut only) are lit from both sides like the turf they grow in.
- **Putting greens:** a smooth, dense carpet.
  - A new fine stipple texture with a faint directional grain, sampled at two scales, with no strokes or blades.
  - Restrained colour variation and a calmer, slightly yellow-green tone (no neon).
  - Narrow diagonal mowing passes that only show from some angles and fade out where they would alias.
  - The painted checkerboard and the collar ring lines are removed.
- **Tees** now have their own surface code: dense, fine, darker turf with subtle stripes. **Collars** are slightly darker and longer than the green, so the green has a clear edge without looking pasted on.
- **Rough:**
  - Fuller clumps: 11 tapered, arching blades, dark at the root and lighter at the tip.
  - Clumps are placed in clusters, with thicker patches and thinner ground between.
  - Mixed heights, in green, olive and yellow-green.
  - Slender two-segment blades round the ball.
- **Putting read grid** is kept but drawn in soft white instead of neon green.
- Draw calls are unchanged. Physics suite 59/59; desktop and mobile touch checks pass.

## Fantasy courses rebuilt (v34)
Obsidian Archipelago, Skyfall Peaks and Mirage 9X (Quick Play only; Career Mode and the real courses are unchanged) were redesigned as adventure courses. The new features are real terrain and real collision, so the ball, the camera and the shot preview all play on them.
- **New terrain marks** (course data, `marks`):
  - `plateau`: a raised block with cliff sides (mesas, terraces, canyon walls, slot canyons).
  - `chasm`: a ravine carved up to 150 ft deep, with a lava, river or cloud-sea floor that counts as a penalty area.
  - `span`: a natural land bridge, mown as fairway, across a chasm or water.
  - `pad`: an extra fairway landing area for a shortcut, which can be raised into a platform or mesa.
  - `spire`: a solid rock pillar (sea stacks, hoodoos, the monolith).
  - `arch`: a solid rock arch you can fly through or over.
  - `falls`: a waterfall with mist, hung on the nearest cliff.
- **Physics.**
  - Spires and arches are collision solids, in the air and on the ground; the ball deflects off them and never passes through.
  - A rolling ball that runs off a cliff edge launches into the air instead of sticking to the face.
  - A ball inching down a steep face settles instead of creeping forever.
  - A ball that comes to rest on a chasm wall below the water line is a penalty, as it should be.
- **Look.**
  - Steep faces blend to rock: black basalt, grey granite or banded red sandstone.
  - Chasm floors are animated lava or drifting cloud.
  - Skyfall floats above a cloud sea.
  - Scenery trees stay on dry land.
- **54 redesigned holes.** Over 100 ft of elevation change on most holes (the Gondola drop is over 300 ft). Every hole has an alternate route or a hazard to take on. Easier holes are mixed in so a round still flows.
- **Checks.** Route check passes (every hole is playable from every tee within the carry limits) and course QA shows 0 errors. A 1,440-shot physics sweep over all 54 holes found no stuck balls, no NaN and no pass-through, and close-range pillar tests found no pass-through either. Physics suite 59/59.

## Realistic turf, sand & vegetation (v33)
- **Every surface has its own grass.** Each hole now builds a small *surface map* (1 texel per yard: grass length, putting surface, sand, mowing-stripe parity), sliced over a few frames or done ahead in the hole prefetch. The turf shader uses it to give each surface its own look:
  - **Fairways and tees:** fine blades with light mottling.
  - **First cut and rough:** coarse clumps of long blades at two scales, with darker pockets and more colour variation.
  - **Greens:** very fine and smooth from a distance, a dense texture right underfoot.
  - **Fringe:** blends between the two.
- **Mowing stripes that behave like real ones.** They follow the hole and depend on where you look from: bands flip light and dark when you look back from the green. They soften under cloud.
- **Colour.** Turf is less neon (muted, slightly warmer green). Each course gets a biome from its theme — parkland, woodland, tropical, desert, sandhills or links — which sets stripe strength, how dry and straw-tinged the rough is, relief and grade. A links course and Augusta no longer share one green.
- **Rough you can see.** Clumps of taller grass are scattered through the rough, and blades round the ball are longer and thicker in the rough. Pond margins get broken runs of reeds and long grass.
- **Sand.** Bunkers are warm beige, not paper white, with grain at two scales and fine rake lines. On the bunker meshes the rake follows the outline near the edge, then runs straight across the floor. The lines fade out before they can shimmer, and they catch low sun. Bunker lips are irregular.
- **Fixed:** the terrain's 0.5-yard patch mesh poked through and hid most bunker meshes.
- **Trees.**
  - Every model tree varies in width, depth, height and lean, and in hue.
  - Crowns have depth: undersides and the inside are darker, with lighter and darker patches across each crown.
  - Sun glows through the leaves when you look toward it.
  - Leaves flutter slightly, never in sync.
  - The ground under trees gets pine straw or leaf litter and canopy shade.
- **Lighting.** Grass and sand relief responds to the sun and goes flat under cloud and at dusk. Morning dew, golden hour and overcast all change the turf.
- **Bug fixed:** three.js never uploads `cameraPosition` to Lambert materials, so every distance fade in the turf shader had been measured from the tee. Close-up detail away from the tee was missing. All the new shaders use their own camera uniform.
- **Performance.**
  - All texture work is gated by distance and by which surfaces are present, so wide shots stay cheap.
  - On High/Ultra, the close-up blade layers and lit relief are added; Medium/Low and phones skip them.
  - Clumps are 14-triangle instanced meshes in the existing chunk culling.
  - Emulated frame times are on par with v32 on desktop and mobile, with about 9% more triangles.

## Cinematic opening (v32)
- **A real loading screen.** The opening scene is the game itself: Augusta's 11th fairway at golden hour, with a golfer in a navy polo standing over his approach. While the scripts download, a still of that exact frame (`intro/golden-*.jpg`, made by `tools/render-posters.py`) sits behind the logo. As soon as the engine is up the course is built and the still cross-fades into the live 3D view from the same camera. The framing matches at any screen shape because the camera reproduces the image's cover crop with a view offset. Then the camera drifts slowly, the trees move in a light breeze and the golfer goes through his waggles and looks down the fairway.
- **Nothing is loaded twice.** The opening hole *is* the home screen's first attract hole. When loading finishes, the menu fades in over it and the camera glides to the broadcast angle, then the pro plays the shot. Behind the sign-in screen or the touch-tutorial prompt the opening keeps playing; starting a round (e.g. the tutorial) ends it cleanly.
- **Honest progress.** The bar is staged on completed work: one step per script file (56%) and per model (8%), then engine, course build, shader warm-up and the menu being ready. It never reaches 100% until the menu is genuinely up, and it eases between steps by time, not by frame. A spinner shows the game is working during long synchronous steps.
- **Branding.** BACKYARD / GOLF lock-up in self-hosted Barlow Condensed (OFL, `fonts/`), with tracked caps, a gold GOLF with a one-time sheen and a small flag crest. The entrance is pure CSS, so it plays even while scripts are parsing. A warm grade, vignette and a sun glow that tracks the sun sit over both the still and the live view.
- **Tips** rotate one per launch and only describe mechanics the game has (wind, lie slope, green speed, rough spin, Splash, shaping, calibration, rain, career playoffs).
- **Failures:** a file that fails to download, or no WebGL, shows a clear message with Reload (and Continue where it makes sense). A 25-second watchdog offers Keep waiting / Reload / Continue. If the scene itself fails, the loader still completes into the plain menu.
- Fixed while building it: the intro's breeze replaced the wind object and dropped its gust field, which made every later shot NaN. It now sets fields in place.

## Performance & QA pass (v31)
- **Culling that actually works.** three.js r149 decides whether to draw an InstancedMesh from its *base* geometry at the mesh origin, so every tree, bush, fescue tuft and spectator was drawn every frame, and drawn again into the shadow map. Big instanced sets are now split into ~110-yard chunks with real bounds. Each frame only the chunks in view are drawn, only those near the golfer cast shadows, distant groves and galleries are thinned evenly, and model trees past ~85 yards use a vertex-clustered low-poly version. Triangles per frame are roughly halved (e.g. Augusta 2.31M → 1.39M, Mirage 9X 1.63M → 0.65M from the tee). The graphics preset scales these distances.
- **No more freeze between holes.** The next hole is built and its terrain painted while the hole-complete card is up. Hole transitions measured ~1.0–1.5 s before, ~0.05–0.17 s after (SwiftShader). The first hole of a round shows a loading veil. Terrain textures are sized by graphics preset (no more ~9-megapixel canvases), the grain/mottling pass no longer reads the canvas back pixel by pixel, green/bunker shape maths caches its trig, and the reflection map and shader programs are reused instead of rebuilt each hole.
- **Memory.** Finished holes keep only their scorecard data, shared tree models aren't disposed and re-uploaded every hole, and per-divot materials are freed. Over two full 18-hole autopiloted rounds the heap stayed between 80 and 130 MB, with textures (~21) and shader programs (~46) flat.
- **Bugs fixed:** the shot tracer / predicted-line tube could throw every frame on duplicate or zero-length points (the shot never finished and the hole ran up to a pick-up 10); a hole could be scored twice if the delayed hole-out timer fired after moving on; partial or old saved settings produced NaN club distances; nothing was left over from the home-screen attract loop (tracer, aim) when a round started. A paused round behind a menu now renders at 30 fps on every device.
- **Tests:** `node tools/qa-courses.js` checks every course (18 holes, card vs built yardage, tee/green/cup surfaces, visible water is physics water, nothing solid on tees/fairways/greens). `node tools/route-check.js` checks that every hole has a playable route.

## Courses, lighting & turf (v30)
- **9-hole courses removed.** Pine Hollow and Saltmarsh Links are gone from the game; all 45 standard courses are full 18-hole layouts. Career mode is unchanged (it only ever used 18-hole courses).
- **Three fantasy courses — Quick Play only** (never in Career mode, the career schedule or online games). They have their own section in the course list, with emblems, location, description, named holes and a wide opening flyover:
  - **Obsidian Archipelago** (Kaʻelo Islands, par 72, 7,512 yd): volcanic islands, black-sand bunkers, turquoise ocean, steam vents. Signature holes: 4 The Split, 9 Ocean Crown, 16 The Caldera, 18 Last Light.
  - **Skyfall Peaks** (Aurelian Alps, par 71, 7,310 yd, played at 7,600 ft): huge elevation drops, glacial rivers, snow peaks. Signature holes: 3 Cliffhanger, 7 The Waterfall, 13 Thin Air, 18 Summit.
  - **Mirage 9X** (Arabian Desert, par 72, 7,604 yd): red sandstone, dunes, glass towers, oasis island greens. Signature holes: 2 The Mirage, 6 Oasis, 12 The Maze, 18 Infinity.
  Every hole passes `node tools/route-check.js` (a dry route to the green in regulation, with no forced carry beyond 240 yd from the tips, 215 from the standards or 185 from the reds) as well as `tools/validate-courses.js`.
- **Time of day** is picked on the round setup screen: Early morning (dew, long golden shadows), Midday, Afternoon, Golden hour or Evening. The sun moves a little each hole, so shadows swing and lengthen through the round. The sky has drifting clouds and a sun glow, water picks up the sky colour, and shadows are snapped to the shadow-map grid so they don't shimmer when the camera moves.
- **Divots** are displaced turf now: an irregular sod (mown grass on top, soil underneath) thrown forward from a scar of exposed soil, plus a few small crumbs. They vary with club, shot, lie and wet weather, and the last 14 scars stay on the hole. The ball also leaves a pitch mark on greens, a scuff on turf and a small crater in sand where it lands.

## Interactive tutorial (v29)
A practice hole where every step waits for you to try the control: look around, aim, target view, clubs, shot types, shaping, a practice swing, a real shot, then holing a putt. Nothing is scored. Desktop and touch run the same lessons with their own controls. It's offered on first visit — and again the first time you play on a phone or tablet, even if your account finished it on a computer. Replay it from **Settings → Interactive tutorial** or **Practice → Interactive tutorial**.

## Phone HUD & fullscreen (v28)
Held sideways, a phone gets its own HUD layout: hole / conditions / buttons along the top, the club card bottom-left, the power or stroke meter bottom-centre, and the aim pad + shot buttons on the right. Menu, scorecard, map, settings, replay, calibrate, controls, grid intensity and fullscreen sit behind **⋯**. Tap the conditions strip for the full read-out.
- **⛶ Fullscreen** — real fullscreen on Android and iPad (Android also locks landscape). iPhone Safari can't go fullscreen from a web page, so the button switches to *immersive mode* (a trimmed HUD inside Safari). For true full screen on iPhone: Share → **Add to Home Screen** and launch from the icon.
- **Green read grid** — Full / Subtle / Slope dots only (⋯ sheet or Settings). Only the look changes; the read itself doesn't.

## Signing in (v27)
Tap **Sign in with Google** on the first screen (or use email, guest, or offline). Your look, swing, bag, settings and round history sync to your account. On iPhone home-screen apps the sign-in opens as a full-page redirect instead of a popup.

## Playing on a phone or tablet (v26)
**Play in landscape.** On a phone held upright the game shows a "turn your phone sideways" screen; on Android, *Play fullscreen landscape* goes fullscreen and locks the rotation.

Open the same address in **Safari (iPhone/iPad)** or **Chrome (Android)**: <https://anishnadella-stack.github.io/backyardgolf/>. Nothing to install. It is the same game: same physics, courses, career, shop and saves.

- **Orientation:** menus work in portrait and landscape. A round reads best in **landscape**; portrait is fully playable, and a small dismissible hint suggests rotating. Rotating mid-round keeps your hole, ball and score.
- **Add to Home Screen** (Safari share menu / Chrome menu) to get the game without the browser bars. iPhone Safari has no fullscreen API; Android Chrome and iPad can use **Settings → Screen → Toggle fullscreen**.
- **Sound** starts after your first tap (browsers require a touch before audio).

### Touch controls

| Action | Touch |
|---|---|
| **Swing** | Put a finger on the course, **swipe down** (backswing length = power), then **push up** through where you started. It is the same stick swing as the mouse, so downswing tempo and straightness still grade the shot (Perfect / Fast / Pushed…). Lifting in the backswing cancels; past ~30% of the downswing it still hits. |
| **Putt** | Same gesture, shorter: swipe length = stroke length (the meter shows it), push up smoothly. Putts have their own, more forgiving timing. |
| **Aim** | **Tap the course** to put the target there, tap the 🗺 minimap, or **hold ◀ ▲ ▼ ▶** to move it. **◎** opens the bird's-eye view: tap to place the target, drag to slide it. |
| **Camera** | **Two fingers**: drag to look around, pinch to zoom. **⌖** resets. A second finger during a backswing cancels the swing, so camera moves never hit the ball. |
| **Clubs / shot type** | **‹ ›** on the club card (tap the card for the whole bag); tap the shot-type bar to cycle punch, pitch, chip, flop, spinner, stinger, splash. |
| **Shot shape** | **↻ Shape**, then drag on the course (←→ draw/fade, ↑↓ top/backspin; height bar in the panel). Tap ↻ again to finish. |
| **Other** | **∿** practice swings · **◷** calibrate your swipe timing (8 swings, stored separately from mouse calibration) · **⚑** flagstick and **◌** (hold) putt preview on the green · tap during flight to fast-forward · ▤ scorecard · ▦ green read · ⟲ replay · ⚙ settings · ☰ menu/pause. |

**Settings:**
- **Touch controls:** Auto / Always / Off.
- **Touch layout:** right- or left-handed. Left-handed puts the action buttons on the left.
- **Battery saver:** Auto (30 fps behind menus on touch devices) / On / Off.

These three are stored on the device only.

**Graphics on phones:** the first run uses lighter defaults: about 1.25× render scale on high-DPI screens, no MSAA, medium shadows. Dynamic resolution can drop to 50% when frames run slow. Everything stays adjustable in Settings → Graphics, and a saved choice is never overridden.

## How to play

Each hole opens with a flyover; click or press Space to skip it. The **⌨ Controls** button (top-left, or press H) opens a small panel listing every control.

| Action | Control |
|---|---|
| Swing | Press on the course, **drag down** (power), then **push up** through your start point. Tempo is how fast you come down; path is how straight you push. |
| Shot shape (mouse) | **Shift + left-drag**: left/right = draw/fade, down = backspin, up = topspin · **Shift + right-drag**: up = lower, down = higher · or drag the dot / height marker in the panel |
| Reset shot settings | **R** (replay is the ⟲ button) |
| Cancel a swing | Let go of the mouse during the backswing, or take longer than 2 seconds to bring it back (auto-cancels) |
| Commit early | Let go once you're past ~30% of the downswing: the shot still happens, graded on your motion so far |
| Target view | **Space** opens a bird's-eye view of the landing area (or of the green when putting). Space, Enter or Esc returns. |
| Move the target | **W A S D / arrow keys** (hold to slide). Aim and required power update live. **W stops at the club's maximum carry from your current lie.** Clicking the course or the map (M) also sets it. |
| Shot shape | **Hold Shift**: S higher / W lower trajectory · ↑/↓ topspin/backspin · ←/→ draw/fade. Off the green, holding Shift also drapes a grid around your ball so you can read the lie, and the panel shows it (e.g. "Uphill 3° · Ball below feet 2°"). Release Shift to close. The ball-shaped button bottom-right keeps the panel pinned open. |
| Change club | **E** club up (longer) · **Q** club down (shorter), or click the club card for the full bag |
| Shot type | **Z / X** cycle through the shot types this club and lie allow (the yellow box on top of the club card; click it to cycle) |
| Practice swing | **C** toggles practice mode: swings show your tempo and path on the dial but don't hit the ball |
| Penalty relief | Click an option or press **1–4** to preview the drop, then **Enter** to confirm or **Esc** to go back |
| Green reading | Turns on automatically when you putt on the green; G turns it off and on |
| Look around / zoom | Right-drag / mouse wheel |
| Scorecard | Tab |
| Fast-forward | Space or click while the ball is moving |
| Physics debug | ` (backtick) |
| Main menu | **☰ Menu** (top right): resume, switch course, golfer & settings, controls |

**The power/distance meter** (bottom center):
- The grey fill is your backswing, and the white tick marks 100%.
- The bright white band is the power you need for your target. On partial shots it's labeled with the percentage and the clubhead speed to swing at; on putts, with the putt length.
- Overswinging past the tick adds speed but costs control.

**Shot-shape line.** The glowing blue line rising from the ball is the opening of your planned flight. It bends and rises as you dial draw, fade or trajectory. There's no landing marker; reading the result is up to you.

**Projected distance follows your setup.** The target marker sits at the carry of your planned swing. Change club (E/Q), spin, trajectory or shot type and it moves to where that same swing now carries. For example, 3-wood at 249 yds becomes 4-iron at 209, and a high 4-iron 205. Moving the target yourself sets a new planned swing.

**What's planned for you, and what isn't.** The required-power marker and the carry and total estimates account for elevation, the lie itself (rough, sand...), the shot type and the shape. **Wind and a sloping stance are not included**; play them yourself.

**Swing dial.** After every swing (real or practice), the dial on the left traces your swing path against the ideal vertical line. A marker on the top arc shows your tempo, with the verdict underneath: **PERFECT**, **FAST** or **SLOW**. A dashed aim line on the ground shows your line while you take the club back.

**Penalties (Rules of Golf).** Water is staked and painted **red** (beside the hole) or **yellow** (crossing the line of play); OB has white stakes. When your ball goes in, you choose your relief:

| Situation | Options |
|---|---|
| Yellow penalty area (+1) | Stroke and distance · Back-on-the-line relief · Drop zone (where the hole has one, e.g. the island green) |
| Red penalty area (+1) | Stroke and distance · Back-on-the-line relief · Lateral relief within two club-lengths, no nearer the hole |
| Out of bounds | Stroke and distance (+1) · Local Rule E-5 (+2): drop near where it went out, up to the fairway edge |

**Course conditions.** Each course has its own turf firmness, shown as AIR · TURF in the top bar:

| Course | Turf | Wind | Effect |
|---|---|---|---|
| Coquina Stadium | Medium | 6–16 mph | Neutral |
| Magnolia Ridge | Soft | 1–8 mph | Balls check and spin back more |

**Risk and reward.** Every course has a driveable par 4 with trouble around the green. Several par 5s have water to carry if you go for the green in two. Dogleg corners are guarded: water at Coquina, pot bunkers on the links, trees on the parkland courses. Cutting the corner is a gamble.

**Hole-outs from off the green** replay automatically in a loop until you click or press Enter.

**Holes.** Par 4s and 5s are doglegs that run toward the landing area and then turn. Fairways tilt side to side in sections and have rolling terrain, so you'll get uphill, downhill and sidehill lies.

**Putting.** The suggested stroke accounts for uphill and downhill, so you only read the break. The green-reading grid (on automatically when you putt; G to hide) is a square grid draped over the contours with dots drifting downhill. The pin label shows the rise or fall to the cup, e.g. "21 ft ▼4 in". Putting aim moves in fine steps.

**Rough.** Short clubs cut through the grass; long clubs get grabbed. Carry kept from a clean fairway distance:

| Club | Rough | Deep rough |
|---|---|---|
| Sand wedge | ~94% | ~80% |
| 7-iron | ~89% | ~69% |
| 5-wood | ~69% | ~40% |
| Driver | ~59% | ~28% |

Hybrids do slightly better than irons of the same loft. Tune it in `CONFIG.roughByLoft` (config.js).

**Round setup.** Picking a course opens a setup screen:
- **Tees:** Tips (the default), Standard or Reds. The original nines play 3,600 / 3,250 / 2,900 yds; the 18-hole tributes play their real tips yardage, scaled by the same ratios for the shorter sets.
- **Wind:** the course's usual range, or Calm, Light, Breezy or Strong.
- **Holes:** 18, front 9 or back 9 on the 18-hole courses.
- **Starting hole:** pick from bird's-eye thumbnails; you play the whole set, wrapping round.

**Lies and slopes.** Stance slope changes the shot like real golf, and the plan doesn't allow for it:
- Ball above your feet: the face points left, so it pulls and draws (more with lofted clubs). Below your feet: it pushes and fades, and contact is thinner.
- Uphill: more loft, higher, more spin, shorter, tends left. Downhill: less loft, lower, less spin, runs out, tends right.
- On a 6% sidehill a stock 7-iron finishes about 9–10 yds offline.

- Pure strikes are harder from the rough, deep rough, sand, sloped lies and especially with a driver off the deck: the tempo and path windows shrink.
- Overswinging sometimes costs you the clubface.
- Landing into an upslope grabs more spin; landing on a downslope skids and releases.

**Greens.** Every green has a base tilt plus seeded tiers, crowns and hollows (typical slopes of 2–3%, tier faces up to about 6%). Pins are only cut where the green is 2.3% or flatter.

**Shot-shaping limits.** How much you can curve or spin the ball depends on the club and the lie, as in real golf:
- Drivers and woods curve the most; wedges barely curve.
- Wedges and short irons can carry the most backspin.
- Rough, deep rough and sand shrink every limit.

The Shift panel shades what's out of reach for the current shot.

**Release.** Irons now launch higher (apex 30–37 yds). Onto a green from the fairway, a stock 7-iron releases about 15 ft. Max backspin cuts that to about 3 ft, and topspin stretches it to 20–30 ft. Long irons release more; wedges check.

**Stinger** (driver and 2-iron, from the tee, fairway, first cut or fringe): launches at about half the normal angle with a little extra spin so it stays flat, peaks around 18 yds instead of 33–35, and runs out. A driver stinger carries about 245 and runs ~40; a 2-iron stinger carries about 200 and runs ~35.

**Spinner** (PW–LW): a low flight with lots of spin that skips once or twice and stops (a PW releases about 2 yds). Add backspin and it zips back. It needs a clean lie: from the fairway, tee or fringe it always grips; from the first cut usually; from the rough only about 1 in 5; from deep rough almost never. When it doesn't grip, it comes out as a flier and releases 20–30 yds.

**Spin-back.** Irons and wedges never spin back on stock settings; they land, check and stop. Dial backspin past the gold line in the Shift panel (0.45) and the ball starts to pull back. How far it pulls back grows with how far past the line you go, up to about 4–8 yards for a full wedge onto a green. Only the 8-iron and shorter can pull back. Sand and lob wedges pull back at least ~3 yds at max spin, even on partial swings (more on soft greens, less on firm ones). When one does, it skips forward 2–3 times before biting, and the game drops into slow motion with a low camera beside the landing spot.

## Courses

| Course | Character |
|---|---|
| **Pine Hollow** (featured, custom) | Tree-lined parkland with real elevation: a plunging par 3, an uphill dogleg, a climbing par-5 finish, water on several holes |
| **Saltmarsh Links** (custom) | Treeless, windy, pot bunkers, gorse in bloom, burns crossing fairways |
| **Coquina Stadium** | Original layout inspired by Florida stadium golf: spectator mounds, palms and pine straw, water down the closing holes, and an island-green par 3 (hole 8) |
| **Magnolia Ridge** | Original layout inspired by classic Georgia golf: wide fairways, big elevation changes, tall pines, flowering azaleas, creeks in front of a par 5 (hole 8) and a short par 3 (hole 9) |

The last two capture the feel of famous championship courses without copying their actual hole designs or names.

## Architecture

All modules are plain scripts sharing a `window.Golf` namespace, so the game works from `file://` without ES-module/CORS issues.

| File | System | Responsibility |
|---|---|---|
| `js/config.js` | config | **Every tunable**: physics constants, surfaces, shot types, swing timing, golfer profiles, units |
| `js/clubs.js` | GolfClubSystem | Club specs (loft, lie, length, head mass, COR, MOI, CG, bulge/roll), tour delivery, TrackMan benchmarks; stock numbers measured through the physics |
| `js/impact.js` | Impact + Equipment | Club–ball collision model; equipment archetypes, shafts, balls and fittings as physical specs |
| `js/environment.js` | EnvironmentSystem | Wind (speed and direction at 10 m, height shear, gusts), temperature, altitude, air density |
| `js/course.js` | CourseSystem | Hole geometry, 3D terrain heightfield (elevation profile, mounds, greens, bunker bowls, water), surface classification, trees |
| `js/physics.js` | GolfBallPhysics | Flight (gravity, drag, Magnus lift, spin decay, wind), Penner crater bounce, skid/spin-back, roll on slopes, cup capture |
| `js/shot.js` | ShotCalculationSystem | Club, swing, lie, shot type, shape and equipment → club delivery → impact → launch; predictions (cached), power-for-target, shot explanations |
| `js/swing.js` | SwingSystem | Drag-back swing input → power, tempo, path, quality, grade |
| `js/putting.js` | PuttingSystem | Stroke-to-speed, green speed (stimp), break read, putt preview line, slope grid |
| `js/camera.js` | CameraSystem | Intro flyover, address, putting, overhead, chase, landing, replay; all smoothed |
| `js/render/scene.js` | renderer | three.js terrain, painted surfaces, water, trees, sky, shadows, flag, tracer, markers |
| `js/render/golfer.js` | golfer | Procedural golfer rig with a swing-plane arm/club pivot, wrist hinge and body turn |
| `js/ui.js` | GameplayUI | HUD overlays, club bag, spin panel, minimap, result card, scorecard, settings, help |
| `js/audio.js` | audio | Synthesized swing, impact, landing, splash and cup sounds |
| `js/game.js` | GameManager | State machine, strokes, penalties, scoring, input, main loop |
| `courses.js` | data | Four 9-hole courses (Pine Hollow is the featured one, with full elevation design) |

A shot is simulated end to end the moment you strike it. That produces a timeline of frames which the game plays back. The same timeline drives the landing camera, the tracer, the replay and the debug view.

## The physics, briefly (v24, validated and recalibrated in v25)

Full detail, formulas and the club-by-club calibration tables are in **`PHYSICS_V24.md`**; the v25 validation, before/after calibration, visual review and test results are in **`PHYSICS_V25.md`**.

1. **Delivery.** `Golf.Shot.delivery` turns club, swing, lie, shot type, shape and equipment into what a launch monitor measures at the club: club speed, dynamic loft, attack angle, path, face, strike location on the face (heel/toe, high/low), fat/thin and face–ball friction.
2. **Impact** (`js/impact.js`). An impulse-momentum collision of the ball with a rigid head (mass, MOI, CG depth, bulge/roll). Ball speed comes from the effective mass at the strike point and a COR that falls with impact speed and away from the hot spot; spin comes from the tangential impulse (rolling limit vs friction limit, so rough produces flyers) along the D-plane spin axis, plus gear effect. Smash factor is an output, never a table.
3. **Flight.** Drag and Magnus lift with golf-ball coefficients that depend on the spin ratio S and Reynolds number (including the drag crisis), relative to the wind (with height shear and gusts); air density from temperature, altitude and humidity; spin decays with airspeed. Integrated with RK2 at 240 Hz. Previews use exactly the same integrator.
4. **Ground.** Penner crater bounce with an energy guard, lateral friction from spin, firmness and moisture by surface, bunker plugging, speed-dependent turf drag on chips, rolling resistance from the green's stimp, grain, slopes.
5. **Putting.** Putter impact (COR, mass, loft, MOI off-centre loss and twist) → skid → roll. Settings → *Putting speed*: **Assisted** (the stroke meter allows for slope, as before) or **Simulation** (the meter shows flat-green distance; you read the slope).
6. **Course conditions.** `Golf.Env.applyCourse` sets stimp, rough height, firmness, grain and altitude per course (majors play firmer and faster in career).

### Calibration and validation

One set of aerodynamic and impact constants for every club, fitted to TrackMan PGA Tour averages; per club only the dynamic loft (shaft lean) is solved to match launch angle. Tour driver 170.7 mph ball / 1.484 smash / 277 carry; 7-iron 176.3 carry at 7193 rpm (TrackMan 176 / 7124); PW 135 (TrackMan 2023: 142, see PHYSICS_V25.md).

- `tests.html` (also `node`): 59 checks — physical validity, calibration, strikes, environment, ground, putting, integration, equipment, and a regression test for every V24 issue.
- `node tools/validate-physics.js [--json f] [--md] [--compare v24.json]`: launch-monitor report for all 20 clubs, both profiles, strike matrix, equipment and ground conditions.
- `node tools/calibrate-physics.js [--fit|--md]`: TrackMan calibration report / refit.
- `node tools/audit-frames.js`: checks 130 playback timelines for teleporting, kinks, wrong-way bounces, abrupt stops and landing mismatches.

### Tuning

Change values in `js/config.js` and reload; clubs re-measure their stock numbers through the physics automatically.

- `CONFIG.physics`: aerodynamic coefficients, integration step, turf drag, cup.
- `CONFIG.impact`: COR, friction, spin efficiency, gear effect.
- `CONFIG.profiles`: tour/amateur club-speed scale, strike scatter, attack/loft habits.
- `SURFACES`: bounce, slide friction, lie friction, roll.
- `SHOT_TYPES`: Punch, Pitch, Chip, Flop, Spinner, Stinger and Splash as **delivery changes** (speed, loft, attack, open face).
- `CONFIG.swing`, `CONFIG.shaping`: input timing and shaping limits.
- `LENGTH_SCALE` in `courses.js`: stretches all holes to tour length (1.12 by default).

## Status

**Implemented:**
- Full-screen 3D gameplay with a contextual HUD (tee, approach, bunker and putting layouts).
- An original procedural golfer whose swing animation is driven by your input.
- Seven shot types, plus draw/fade, trajectory and spin controls, all of which change the physics.
- Physically simulated flight, bounce, check/spin-back and roll on real terrain slopes.
- A dedicated putting system with break preview, green-reading grid and cup physics.
- Landing prediction with a dispersion zone, plays-like distance and front/back of green.
- Shot tracer and replay, a result card that explains each shot, and a debug overlay.
- Scorecard and scoring names; water drops and stroke-and-distance out of bounds; pick-up after 10 strokes.
- Tour and amateur profiles, metric units, synthesized sound.
- Four 9-hole courses, a physics test page and a node test runner.

**Not yet / next steps:**
- Sidehill and uphill lies don't yet tilt the launch direction. Elevation does affect carry, landing and roll.
- Gamepad support.
- Real grass, sand and water shaders. Surfaces are painted textures with noise.
- Proper skinned character animation. The golfer is a rigid-limb rig.
- Unplayable-lie relief and lost-ball searches (only penalty areas and OB are handled).
- Ball-flagstick collisions.
- Saving rounds.
- 18-hole courses.


## December update

**Menus.** The home screen has Play (course → setup), Practice (driving range, putting green) and Settings (Controls, Customize, Golfer & gameplay, Graphics quality, Tutorial). Choices are saved in the browser. A first-time tutorial runs on your first round (Skip any time).

**Courses.** Five 18-hole tributes, with the real hole-by-hole par, yardage, dogleg direction and signature hazards under our own names: Coquina Stadium (Florida stadium course), Magnolia Ridge (Georgia pines), Carmel Cliffs (California clifftop), Old Fife Links (the oldest links), Allegheny Oaks (Pennsylvania, par 70). Pine Hollow and Saltmarsh Links stay as 9-hole originals. Greens, bunkers and ponds have organic outlines and the mowing lines are wavy. Holes can now be S-shaped (`dog2`).

**Practice.** Driving range with target greens at 75–275 yds and a stats readout after every shot. Putting green with six cups (1–6 or [ ]); press M and click the green to drop your ball.

**Customize.** Body, skin tone, shirt, trousers, headwear, shoes and hair; right- or left-handed; swing style (Smooth Classic, Power Coil, Bowed & Shut, Run-Up, Lefty Feel, Lefty Freestyle — each a different motion and rhythm; the Run-Up adds ~5% speed but is much harder to time); and the bag (any 14, putter always in; 7-wood, 3-iron and a 64° wedge are available).

**Controls.** F flagstick in/out (in: a firm putt can hit the stick and drop). R resets club, aim, power, type and shape to the recommended setup. Q/E and Z/X wrap round. M toggles the map. Shift + left-drag = draw/fade and spin; Shift + right-drag = height. The swing is drag-back only (the 3-click meter was removed). A backswing slower than 1.3 s cancels. The estimates panel and spin button are gone; the tempo dial sits bottom-right.

**Physics.**
- Backspin carries a little further and spins more; topspin flies lower, carries shorter and runs. A fade adds spin (and launches a touch higher), a draw takes spin off and runs.
- Drivers, woods, hybrids and long irons never spin back. Spin-back is ~2–3 yds measured from where the ball stops going forward, follows the green's slope, and now and then really sucks back (the downside of too much spin).
- Spinner: checks after 2–3 hops; only occasionally zips back.
- Stinger: driver from the tee only; runs out 30–40 yds. Driver off the deck: low, little spin, ~250 carry and ~300 total when flush, and easy to top.
- Splash: unless the strike is Perfect, it's a coin flip whether the sand kills the spin.
- Chips and pitches release more. Putting is less forgiving of tempo and path.
- Trees: leaves slow the ball by a random amount; trunks are solid and deflect it. Bushes soak up pace. Spectators and grandstands deflect the ball.

**Presentation.** A heartbeat (sound + red pulse) whenever a shot from 50+ yds passes within 10 ft of the hole at any point — flying over it, rolling through, holing out or stopping close. A flagstick camera on par-3 tee shots and a bird's-eye over the green on approaches. Replays have four cameras (1 Shot, 2 Follow, 3 Flagstick, 4 Broadcast). Flags stream with the wind; trees and shrubs sway when it blows. Tour courses have galleries behind ropes; balls that finish in the gallery draw a crowd. Graphics quality: High (deep galleries, grandstands, stronger sway) or Standard (lighter).


## Course icons & menus update

- Real course names. Iconic features: TPC Sawgrass (island-green bulkhead, stadium mounds, clubhouse on 18), Augusta National (Hogan and Nelson bridges, azaleas at Amen Corner, magnolias and the big oak by the clubhouse, white clubhouse, leaderboard on 18), Pebble Beach (ragged ocean cliffs with coves, headlands and rocks on 4–10, 17 and 18; the 18th-fairway tree; the lodge), St Andrews (R&A clubhouse, Swilcan Bridge and burn on 18, Valley of Sin, Road Hole sheds, hotel, road and wall), Oakmont (Church Pews, Sahara, thick rough you can see and that costs ~10% more speed, the turnpike, Tudor clubhouse).
- Landmarks live in each hole's `marks` list in courses.js: `sea`, `dip`/`mound`, `tree1`, `bridge`, `clubhouse`, `hotel`, `sheds`, `road`, `wall`, `leaderboard`, `bulkhead`. Positions: a number like a hazard `at`, or `"t-30"` (behind the tee) / `"g+25"` (past the green).
- Swing styles are cosmetic only: Adam Scott, Tiger Woods (squat, short backswing, club twirl), Dustin Johnson (bowed/shut at the top), Happy Gilmore (run-up), Phil Mickelson and Bubba Watson (left-handed; lead heel lift, Bubba's footwork).
- Divots: full iron and wedge shots over 80 yds take a divot that flies out ahead and leaves a scar.
- ☰ Menu in a round opens a pause menu (Resume, Scorecard, Settings, Quit). Quit goes to a separate home screen; nothing runs behind it.
- Fans crowding a ball in the gallery form a horseshoe that leaves a clear lane to the hole.


## Accounts & multiplayer (Firebase)

- `js/net.js` talks to Firebase (Auth + Realtime Database) through Google's CDN — no build step. Open the game with `?local=1` to use a local stand-in backend (two tabs of one browser) for testing without Firebase.
- Sign in with Google, email/password, or as a guest (Firebase anonymous sign-in), or play offline. Your look, swing, bag and settings sync to your account; finished rounds go into your history with best scores per course (Settings → Account & stats).
- Multiplayer: Home → Multiplayer → Create game (pick course/tees/wind/holes) → share the 4-letter code → friends Join → host presses Start. 2–4 players, stroke play. Everyone gets the same pins, wind and temperature. Honor on the tee, then furthest from the hole plays. Each shot is replayed on everyone's screen (ghost ball + tracer); the shooter's final ball position counts. Disconnected players are skipped and can rejoin with the code; if the host leaves, the next player takes over.
- Live chat in the lobby and during play: press T (Enter sends, Esc closes) or tap a quick reaction (👏 Nice shot, 🔥, 😬 Unlucky, 😂, ⛳ GG).
- Database rules: paste `database.rules.json` into Firebase → Realtime Database → Rules.


## Look & feel update

- Name is now Backyard Golf.
- Turf is graded darker and richer, with soft mottled patches. Fescue (3–4 ft wispy grass) and brush fill the native areas past the rough on every course (golden on the links, greener inland; set per course with `theme.fescue`). Trees: ragged multi-tier conifers, lumpy broadleaf crowns, and tall bare-trunk Georgia pines at Augusta (`theme.loblolly`).
- Holding Shift off the green shows the slope like the green read: a green grid draped round the ball, dots drifting downhill (faster = steeper) and a label such as "▲ UPHILL 3° · BALL ABOVE FEET 2°".
- Every tee box is flat (Augusta 16's pond no longer reaches the tee).
- The ball has a constant-size marker so you can spot it from far cameras.
- Adam Scott's swing follows his photo sequence: one-piece takeaway, club just short of parallel at the top, held lag, hips open at impact, tall finish with the club behind the neck and the trail foot up on its toe.


## Clubs, Sawgrass, rollout

- Clubs: new `js/render/clubmodels.js`. Clubs look like Titleist's: GT-style dark driver and woods with a flat lofted face, score lines and a sole weight port; T-series chrome cavity-back irons with a dark badge; Vokey-style teardrop wedges with a wide sole; a Newport-style milled blade putter with a plumber's neck and sight line. There are also graphite or stepped-steel shafts, a ferrule and cord grips. Brands are only for looks: add one to `ClubModels.BRANDS` and pick it with `Golf.Golfer.setBrand(key)` (saved as `prefs.brand`). Performance never changes.
- TPC Sawgrass: each hole now has a real tournament-tee yardage (`yds`, totalling 7,352). The builder bends and stretches each hole so its centreline measures exactly that yardage. Water and sand were re-traced from a satellite plan.
- Driver and woods roll out less: fairway and tee turf bounces less and grips more. A drive is now about 282 carry and 302 total, and a 3-wood about 18 yds of roll. Stinger rollout is still 30–40 yds.

## Golfer & presentation overhaul

- **Skeletal golfer** (`js/render/golfer.js`): one skinned mesh on a 19-bone skeleton. Two-bone IK keeps both hands on the grip (if an arm can't reach, the club moves with the lead hand, so the two never separate) and plants the feet (feet stay locked; heels roll up on the toes). The head watches the ball until impact, then follows the flight. Impact happens on the same frame the ball launches.
- **Players** each have their own look, build, pre-shot routine, swing signature and reaction. The swing traits come from published swing-sequence analysis:
  - Scott: one-piece takeaway, holds the top, tall finish.
  - Tiger: big coil over quiet hips, a squat into the downswing, whip release, club twirl.
  - Phil (lefty): long loose swing, lead heel up, late set, soft hands.
  - Bubba (lefty): late set, vertical hands, heel slam, shuffle-through.
  - Happy Gilmore: run-up slap shot.
- **Shot set-ups** change stance, ball position, posture and swing size for: driver, woods, long/mid/short irons, wedges, chip, pitch, flop, bunker splash, punch/stinger and putt (shoulder-rocking pendulum). Swing size follows power.
- **Replays** start with the swing. Camera 5 is a face-on swing view.
- **Graphics**: Low / Medium / High / Ultra, with separate shadows, grass, resolution and anti-aliasing settings, plus five times of day (early morning to sunset). Filmic tone mapping and sky/treeline reflections. Water has moving ripples. Mowing stripes follow each hole, bunkers are raked, and oaks, maples and birches are added.
- **TPC Sawgrass** is traced from a routing map (`sawgrass-trace.js`, scaled to the real yardages). It's an approximation from images, not survey data.

## Weather & greens

- Weather is chosen on the round setup screen (the host's choice applies in multiplayer). It lasts all round.
  - **Clear** is the default.
  - **Overcast** is grey and cooler.
  - **Rain**: about 14% less spin, wet turf (lower bounces, less rollout), slightly slower putts, falling rain and splashes when the ball lands.
  - **Holy sh*t**: about 26% less spin, soaked turf, heavy wet sand, 38–46°F, a downpour and thick fog.
  - The values are in `Env.WEATHER` (environment.js).
- Greens are a little less receptive: approach shots release a few more yards, and spin-back still works with full spin.
- Splash can be chosen from any lie but is only suggested in bunkers. Outside sand it doesn't skip the lie penalty.

## Career update
- **Menu:** Quick Play · Multiplayer · Career · Practice · Settings (Settings has a new *How to play* page).
- **Career** (`js/career.js`, data in `js/career-data.js`): 3 save slots (Firebase `users/<uid>/career/sN` when signed in, `localStorage` otherwise), Rookie/Pro/Legend per save.
  - Paths: High School Phenom (Mini Tour, high ceiling), College / PGA Tour U (Korn Ferry), Mini Tour Grinder. Ladder: Mini Tour top 5 → Korn Ferry, KFT top 20 → PGA Tour, PGA top 100 keep cards.
  - 14-event seasons: 8 regular, 4 majors (set up harder), 2 playoffs (top 70 → top 30). 18-course pool, ~14 used per year.
  - 4 rounds, cut after R2, live leaderboard HUD. Each round: Play it out / Key moments / Sim. Sunday back nine is hand-played unless you sim the round. Quitting mid-round sims the rest.
  - Practice rounds: all 18 holes = full course knowledge and up to 35% less pressure (lower heart rate) that week.
  - Field of real pros (ratings are game estimates from public stats), world ranking (top 50 → majors), season points, form, rivalries.
  - Pressure meter: tighter perfect window, tempo wobble, spinless spin shots; softened by composure, caddie, course knowledge.
  - Money buys equipment tiers (stock / tour-fitted / custom; distance / spin / control balls) that change the numbers in Career only. Staff: coach, caddie, manager with weekly salaries. Sponsors use real names with original badge art.
  - News/press releases, sponsor offers, rivalries, stats, trophy room, season awards, Hall of Fame.
  - Ryder Cup (odd years, US vs Europe) and Presidents Cup (even years, US vs International): top 6 + 6 captain's picks, foursomes / fourballs / singles in match play.
- **13 new courses** (`courses-tour.js`, approximations): Torrey Pines South, Bethpage Black, Pinehurst No. 2, Riviera, Harbour Town, Whistling Straits, Kiawah Ocean, Muirfield Village, Bay Hill, Quail Hollow, Shinnecock Hills, Carnoustie, East Lake.
- Two-tier greens (real 2–3 ft steps), sharper doglegs, bigger elevation (Augusta 2 drops ~100 ft, Augusta 10 ~110 ft).
- 3–4 grandstands round every tour green (never in the line of play, on water or sand), low-poly spectators with legs, shirts, caps and hair, facing the action.
- Fescue drifts and irregular gorse/brush; T100-style irons; red-line penalty relief on hittable ground; harder five-result swing meter; multiplayer up-to-hit banner and broadcast spectate camera; 5-message chat with scroll.

## Putting, trees, formats & announcer
- Fewer lip-outs (≈15% → ≈2% of near-misses in the test), putts judged on the stroke (drag length + straightness) far more than timing.
- Tree canopies lifted (punch out under most broadleaf trees); leaf hitbox is an ellipsoid ~70% of the visible crown, thinner trunks.
- Multiplayer: away player plays, honors on the tee, you watch every other shot (putts too). Formats: Stroke, Match play (1v1v1…), Four-ball 2v2, Scramble (team best ball). Matches end early when decided.
- Gallery doubled; fans only crowd round the ball in deep rough, elsewhere they step back.
- Announcer (Web Speech API) — Settings → Announcer On/Off.

## Career: pro shop, training, LIV, birdie-fests
- Pro shop modelled on PGA TOUR 2K25's equipment progression: club sets per type (driver, woods, hybrids, irons, wedges, putter) with levels 1–5, a fitting slot per level (putters from Lv 2), fittings (Power, Correction, Forgiveness, Spin, Launch; Putt Weight/Path/Rhythm/Contact), 5 gamer balls and consumable balls (one-event boost). Bought = owned forever.
- Training tab: focus, weekly intensity (Light → Elite camp), one-time training aids, arcade range-challenge drill. Quick practice = the same arcade game vs 3 pros for course knowledge.
- Caddies: higher wages per level plus 3–10% of winnings.
- Weekly press releases; LIV Golf offers (signing bonus, 3-year deal, 54-hole no-cut events, return/re-sign when it ends).
- Kapalua, Waialae, PGA West open each PGA Tour season (winners ≈ -25 to -35). Majors play harder (winners ≈ -7). Key-moments momentum: -4 through 4 ≈ 64.
- Shop v2: every wood, hybrid and putter sold individually; irons split into long (2i–6i) and short (7i–9i) sets; wedges as a set. Balls sold by sleeve/dozen/box, wear out (~90 hits) or get lost (water/OB); equipment ball sponsors restock you weekly.
- LIV salary scales with recent finishes and is re-set each season by standings.
- Goals & Rivals tab: 29 career goals (18 majors, 83 wins, Grand Slam, No. 1, 683 weeks, sub-60…), record book, weekly challenges, nemesis rival + head-to-head tracking.

## Full PGA TOUR season update
- 20 more courses from the 2026 rotation (approximations): TPC Scottsdale, PGA National, Innisbrook, Memorial Park, TPC San Antonio, Doral (Blue Monster), TPC Louisiana, Aronimink, TPC Craig Ranch, Colonial, TPC River Highlands, TPC Deere Run, Royal Birkdale, Detroit GC, TPC Twin Cities, Sedgefield, TPC Southwind, Bellerive, Sea Island (Seaside), Black Desert.
- Career runs the real 34-week calendar: Sentry → Signature Events (limited field, no cut, $20M) → majors on rotating venues → FedExCup Playoffs (St. Jude top 70, BMW top 50, TOUR Championship top 30) → FedExCup Fall card race (top 100 keep cards). Korn Ferry / Mini Tour / LIV fill the same weeks with off weeks; college plays the spring and graduates straight onto a tour after the NCAAs.
- "Sim to my next event" / "Sim to next big event"; off weeks: rest, range drill, sponsor shootout, sponsor appearance.
- Standings show this season's wins on that tour only, with FedExCup cut lines.
- Age is chosen at creation; growth tapers through the 30s and ratings decline from 36.
- Sponsors come with obligations (events, top-10s, cuts or appearances) and win/major/top-10 bonuses; missing them = fine + pay cut. PGA Tour 15-event minimum.
- Life & Money tab: travel, lodging, a team of specialists (swing analyst, putting guru, strength trainer, statistician, publicist) and big purchases (homes, cars, boats, club membership, sim bay, foundation, academy, design firm) with upkeep and real effects.
- Bag builder in the Pro Shop ("My bag"): pick any 14 (e.g. a utility iron and a 3 wood).
- TV cutaways: a rival / the leader / a big name stuffs it on the hole you're about to play (approach, par-3 tee shot, chip, bunker, holed putt or a bomb) — real physics, real pro looks (build, skin, hair, beard, outfit). Space skips.
- In-round weather: fronts move through mid-round, wind builds in the afternoon (Quick Play: "Changing"). Rain = heavy rough, flyer lies, plugged fairways.
- Divots scale with the shot (wedges dig, long irons skim, pitches small, chips none).
- Bunkers are separate smooth meshes: crisp curved edges, fine raked sand, darker faces, a raised turf lip, take shadows.
- Golfers: cheekbones, chin, brow, eyes with whites, nostrils, ears, eyebrows, biceps/forearms, collar & placket; beards/stubble/moustache, long hair, sunglasses, striped/pinstripe/dot polos, height/shoulders/build sliders.
- Home screen plays a live hole behind the menu; vibrant startup splash; Arcade on the main menu; pre-round warm-up arcade.
- Dynamic resolution (drops render scale when frames run slow).

## Career life update
- New file `js/career-life.js` (off-course systems) and `js/career-data2.js` (brands, press, decisions, injuries, staff, gym) keep `career.js` from growing.
- **Image**: Villain ↔ Fan favourite meter + followers. Villains get clutch (less pressure); favourites get more staff/sponsor options but feel expectation.
- **Press conferences & decisions** in a 2K-style dialogue (chat bubbles, 4 answers, personality meter). Random weekly decisions (charity, viral clips, call-outs, raises, lost luggage, prototype drivers…). LIV offers arrive as a dialogue.
- **Staff are people**: swing coach, putting coach, caddie, manager, social media manager. A market refreshes every 5 weeks; each candidate says yes or no based on your image, tour, results and the pay you offer. Rapport rises/falls with results and your persona; staff quit if it sours.
- **Injuries** (random, more likely when older/fatigued/overtraining): rest, see a specialist, or play through it.
- **Monday qualifiers** for Mini Tour / Korn Ferry players into PGA TOUR (4 spots) or Korn Ferry (8 spots) events.
- **Training center**: weekly energy; drills (closest to the pin, wedge ladder, fairway finder, putting gauntlet, knockdowns) and a **gym** (timing reps) — the main way to gain power. Growth overall is slower so careers take longer.
- **Pro shop with real brands** (Titleist, TaylorMade, Callaway, Ping, Cobra, Mizuno, Srixon/Cleveland, PXG, Scotty Cameron, Odyssey, L.A.B., Bettinardi…), clubs look like the brand/model; **apparel & accessories** (FootJoy, Nike, adidas, Peter Millar, Bushnell, Garmin, TrackMan…) add attribute and potential boosts.
- **Bag loadouts** (4): pick one before every round (career and quick play); edit in Customize → Bag.
- **Range venues**: course range, Topgolf (scoring rings), Titleist Performance Institute (launch-monitor read-out).
- Career home shows a **course preview** of the signature hole, points/field/purse tiles and a season timeline. Old saves migrate onto the 34-week calendar. LIV is a full 54-man league.
- Visuals: animated fresnel water, richer turf grading, homes/condos in each course's style past the tree lines, hospitality chalets on feature holes, fuller golfer bodies with cloth/skin materials, bunkers clipped so they never overlap greens.

## Course geometry overhaul (permanent standard)
Every course, including existing ones, tour approximations, traced plans and anything added later, now goes through `js/architect.js`. Full details are in **COURSE_DESIGN.md**.
- **Holes:** each hole gets an archetype per course style: cape, narrow or offset landing, hourglass, diagonal, funnel, split fairway, three-shot or reachable par 5, double dogleg, redan, plateau, punchbowl or biarritz par 3. Near-straight holes get a designed bend, and neighbouring holes never share a design.
- **Fairways:** variable-width pieces with independently wavy edges, rounded noses, landing bulges and pinches, split routes and target islands. A first-cut collar wraps round the sand and water, and the approach feeds the green unless the front is guarded.
- **Greens:** lobed outlines (kidney, pear, peanut, boomerang, redan, clover with fingers, double ...), area-matched to the old sizes. Real mesh contours include tiers, false fronts, spines, swales, crowns, shoulders and backstops. The complexes (plinth, runoff/collection, bowl, flush) follow the actual outline. A self-check keeps at least about a third of every green puttable for hole locations.
- **Bunkers:** capes-and-bays shapes carved into the terrain, with styles for flashed parkland, rugged coastal, links pots and sandy waste. Greensiders snap to the green edge (never on the putting surface), and fairway bunkers bite into the landing zone.
- **Terrain:** designed landforms (ridges, plateaus, sidehills, swales, framing mounds, links humps & hollows). Green complexes and bunkers sit on 0.5-yard height patches, and the same grid drives both the mesh and the physics.
- **Water:** irregular shorelines, stakes on the real edge, and island banks that follow the green.
- **TPC Sawgrass 17:** a hand-designed island complex with a bulkhead that follows the shoreline, a walkway and the front-right pot bunker.
- **Tools:**
  - `editor.html` is a course inspector/editor: plan with contours, sculpt green, drag lobes and fairway edges, add hazards, validate and export `course-designs.js`.
  - `node tools/validate-courses.js` is the quality gate.
  - `tools/osm-import.js` converts OpenStreetMap golf features to traced plans.

## Swing calibration, harder career, real-course pass (Dec 11)
- **Swing calibration:** press **K** on any hole (or Menu → Calibrate swing timing) and take 8 relaxed swings. No ball is hit. The timing window then centres on your natural tempo and corrects mouse/trackpad drift. The window stays the same width, so it isn't easier.
- **Harder career:**
  - On Pro, the field scores about 0.9 strokes per round better.
  - Timing windows and pressure are tighter, and prize money is slightly lower.
  - Only the top 3 on the mini tour are promoted, and attributes grow more slowly.
- **Accuracy fixes:**
  - Nothing grows on playing surfaces any more (no shrubs on greens). Greenside bunkers can no longer vanish into water, and hazards can sit behind greens (`"g+N"` positions).
  - Augusta: 12 Golden Bell is rebuilt (shallow diagonal green, creek, front bunker, two back bunkers, azalea bank behind). 5, 7, 11 and 13 have their bunkers where they really are, and 16's green falls towards the pond.
  - Other signature holes in `course-designs.js`: Pebble 6/7/8/17/18, St Andrews 1/11/17/18, Riviera 6 (bunker inside the green) and 10, Shinnecock 7 redan, PGA West 17 and Southwind 11 (true island greens, `ISL` flag), Kiawah 17, Straits 17, Harbour Town 18, TPC Scottsdale 16, Sawgrass 16 and 18, Pinehurst 18.
- **Hole-by-hole pass using published course guides (AP, USGA/PGA of America, GolfPass, club sites):**
  - Fully re-checked: Pinehurst No. 2, Shinnecock Hills, Torrey Pines South, Royal Birkdale (2026 routing, par 70), Quail Hollow, Muirfield Village, TPC Scottsdale (island 15th), Aronimink (2026 routing, par 70), Bellerive.
  - Signature-hole fixes: Riviera, Harbour Town, PGA National (Bear Trap), Colonial (Horrible Horseshoe).
  - Already matched their real layouts: Augusta (after these fixes), TPC Sawgrass (traced from the course map), Pebble Beach, St Andrews and Oakmont (hand-built), plus Bethpage, Carnoustie, Whistling Straits and Kiawah.
  - The remaining tour courses keep their scorecard pars/yardages with approximate hazard sides.

### Ryder Cup venues
Adare Manor (2027), Le Golf National (2018), Marco Simone (2023) and Hazeltine (2016/2028) are now real courses, alongside Bethpage and Whistling Straits. The Ryder Cup rotates through them by year and home side.

### v20
- **Version tag** on the home screen (bottom right) — bumped every push.
- **Multiplayer shot clock** (lobby: Off/30/45/60s, default 45). Run it out and you sit out like a dropped player; play passes to the next person until you tap **I'm back**. Players who leave are skipped the same way until they rejoin with the code.
- **Skills Arcade**: Closest to the pin, Chipping contest, Bunker blast, Flop shot, Wedge ladder, Putting gauntlet, Long drive, Fairway finder, Knockdowns. In career, each costs 1 energy; Bronze/Silver/Gold medals give +10/20/35% growth on that skill for 2/3/4 weeks.

### v21 — Pro Shop (career)
A PGA TOUR 2K25-style shop under Career → Pro Shop. It runs on the gear data that already drives play.
- **Categories:** Drivers, Fairway Woods (3W/5W/7W), Hybrids (3H/4H/5H), Irons (long/short), Wedges, Putters, Golf Balls, Golf Bags, Apparel, plus **My Bag**.
- **Cards:** an original drawing of each item, plus brand, Common/Rare/Epic/Legendary tier, 0–99 rating and price/owned/level.
- **Filters:** owned / not owned, brand, tier. **Sort:** rating, price or name.
- **Item detail:** stat bars (Distance, Accuracy, Forgiveness, Spin, Control, Shot Shaping, Lie Range, Consistency, Feel, depending on category). Each bar is compared with what's equipped, with ▲/▼ differences, a better/worse count and a "Best for" play style.
- **Buying:** buy deducts from your career bank, and you can't buy without the cash ("Need $X more"). New items are never auto-equipped. Equip and unequip separately; owned clubs keep the 2K25-style levels and fitting slots.
- **My Bag:** golfer OVR and attributes with gear applied, how much equipment changes each shot, and every slot with its equipped item.
- The ratings come from the same numbers the shot physics uses (ball speed, dispersion, spin, forgiveness, putting). Apparel adds to golfer attributes.

### v22: Golfer bodies and swing animation
- **Body:** each golfer is now one smooth skinned surface built from anatomical volumes (`js/render/humanmesh.js`). It replaces the old tube-and-sphere figure and includes:
  - a face with brow, nose, lips, ears and eye sockets
  - hair painted on to fit the head
  - polo sleeves with hems, and trousers
  - shoes with soles
  - fists closed around the grip
- **Swing model** (`js/render/golfer.js`):
  - Kinematic sequence: the pelvis starts the downswing, then chest, then arms, then club.
  - The arms ride the torso turn and lift inside the turning chest frame, so the top position and finish come from body rotation, not one fixed plane.
  - The wrists hold their angle and release late.
  - The pelvis slides laterally while the spine counter-tilts, so the head stays steady.
  - Feet stay locked to the ground unless a footwork move says otherwise (lead-foot spin, trail-foot slide or roll).
  - Hands are oriented to the grip.
  - Impact is pinned to the ball (within about 1 cm).
  - The finish holds, then relaxes slightly.
- **Swing profiles:** Adam Scott, Tiger Woods, Rory McIlroy and Scottie Scheffler (plus Gilmore, Phil and Bubba). Each has its own tempo, turn, separation, arm height, wrist set and release, weight shift, pelvis drop and lift, sequence timing, finish and footwork.
- **Shot-specific setups:** driver, wood, hybrid, long iron, short iron, wedge, pitch, chip, flop, bunker and putt.
- **Idle and walking:** breathing and weight settling at address, and a walk-in to each new ball position. Attract mode and replays use each player's natural tempo.
- **`swinglab.html`:** a test page with every golfer and shot, face-on, down-the-line, side, rear and overhead cameras, plus a timeline scrubber.

### v23: Putting-green read fix, putt stroke timing, replay download
- **Green-read grid:**
  - Clipped to the real green outline instead of a circle round it.
  - Drawn without tone mapping, so it stays green instead of washing out to white.
  - The dark backing fades out at the green's edge instead of ending in hard polygons.
  - It comes back after the shot-shape menu closes.
  - The overlay is rebuilt and fully freed each time it changes.
- **Putting input:** putts no longer use the full-swing 1.3 s backswing limit. A putt is only cancelled if the stroke stalls for 2.5 s or the take-back runs past 6 s.
- **Walk-in:** re-aiming no longer restarts the walk-in. It triggers only when the ball has moved.
- **Replays:** the Save button in a replay now records the replay from the start and downloads it as a video (MP4 or WebM, depending on the browser). The old in-game "Saved shots" list is gone.

### v24: unified golf physics

- One impact engine (`js/impact.js`) for every shot in every mode: club delivery → collision → launch. No per-club smash, launch or spin tables; no distance multipliers.
- New aerodynamics (spin- and Reynolds-dependent drag and lift, spin decay with airspeed), RK2 integration; previews match real shots exactly.
- All 21 clubs recalibrated for tour and amateur profiles (tables in `PHYSICS_V24.md`).
- Heel/toe/high/low/thin/fat strikes with gear effect; equipment (heads, shafts, balls, fittings) changes the physics, with trade-offs.
- Ground: energy-safe bounces, lateral spin friction, bunker plugging, turf drag for chips, stimp/firmness/rough height per course.
- Putting: skid-to-roll, putter MOI; *Putting speed* setting (Assisted / Simulation).
- `tests.html`: 48 checks; `node tools/calibrate-physics.js [--fit|--md]`.

### v25: physics validation, calibration and visual polish

- **Driver strike height.** Lever arms now come from the CG projected onto the face, face roll follows TrackMan (≈2° per 10 mm), and wood heads have realistic vertical MOI and vertical gear effect. High strikes launch higher with less spin, low strikes launch lower with more spin, both lose ball speed, and low strikes lose the most total distance (as in launch-monitor studies).
- **Aerodynamics.** Lift saturates smoothly (no hard cap) and the low-speed drag rise is damped by spin. PW carry is +5 yd and long irons land 2–2.5° steeper; refit rms 4.39 → 4.08.
- **Short irons release on fairways.** Fairway crater 0.62 instead of the green value: 7i 2.6 yd, 5i 7.3 yd.
- **Playback.** A frame is recorded at every ground contact (no more bounces in mid-air), and checking shots keep a short forward hop.
- **Equipment.**
  - Per-head COR area; forgiveness measured over heel/toe misses.
  - Fixed a reversed shaft-length sign: the mini driver now tightens strikes.
  - 15 shop descriptions corrected to match the measured effects.
  - The shop shows measured deltas and what each fitting does.
- **Performance.** Physics cost is at parity with v24 despite the heavier model; calm previews are ~15% faster.
- **New tools.** `validate-physics.js`, `audit-frames.js`.
