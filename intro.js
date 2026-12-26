/* Backyard Golf — v32 cinematic opening.
 *
 * The loading screen is drawn by the game itself. While the files download, a still image rendered from this
 * same scene (the "poster", made with tools/render-posters.js) sits behind the logo and loader. As soon as
 * the engine is up, the real course is built and the poster cross-fades into the live render from the same
 * camera, framed to match the image's crop. After that the camera drifts and the golfer goes through his
 * routine. The scene is the home screen's first attract hole, so nothing is loaded twice: the main menu fades
 * in over it, the camera glides to the broadcast angle and the pro plays the shot.
 *
 * Progress is real: window.__boot (index.html) counts script files and models; this file reports the engine,
 * course, shader and menu stages. The bar never runs ahead of the work actually done.
 */
(function () {
  const T = THREE, U = Golf.util;
  const $ = (id) => document.getElementById(id);
  const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

  // Poster image aspect and vertical field of view (the live camera reproduces this framing exactly).
  const A0 = 16 / 9, FOV0 = 34;

  /**
   * The opening scenes. Camera poses are in the ball's frame: f = yards toward the target, s = yards to the
   * golfer's side (+ = the side he stands on), h = height above the ball. sunRel = the sun's direction relative
   * to the camera's view (deg, + = to the right). A slow dolly runs from cam/look to cam2/look2.
   */
  const SCENES = {
    golden: {
      name: "Golden hour", course: "magnolia", hole: 10, along: 0.5, hour: 18.25, sunRel: 20, seed: 7, style: "scott",
      outfit: { shirt: "#1f2d4a", pants: "#ebe5d6", hat: "cap", hatColor: "#1f2d4a", shoes: "#f4f4f2" },
      cam: { f: -6.5, s: -1.2, h: 1.75 }, look: { f: 55, s: 3.2, h: 0.5 },
      cam2: { f: -8.2, s: -2.1, h: 2.1 }, look2: { f: 58, s: 4.4, h: 0.4 },
      wind: 8,
    },
  };

  const Intro = {
    SCENES, A0, FOV0,
    active: false,        // the opening owns the frame (loading, then backdrop until the menu takes over)
    live: false,          // the 3D scene is visible (poster faded)
    blending: false,      // after the handoff: camera gliding to the attract camera
    t: 0, tLive: 0,

    boot() { return window.__boot || { set() {}, step() {}, done() {}, fail() {} }; },
    sceneId() { const id = window.__posterMode || this.boot().scene; return SCENES[id] ? id : "golden"; },

    /** Called from Game.init once the renderer, golfer and UI exist. Builds the scene in stages so the loader can paint. */
    async start(game) {
      const B = this.boot();
      const n = document.querySelectorAll("script[src]").length;   // the loader's file count is written into index.html
      if (B.total && n !== B.total) console.warn(`boot tracker counts ${B.total} scripts but the page has ${n}: update __boot.total in index.html`);
      this.game = game; this.active = true; this.t = 0;
      const id = this.sceneId(), S = (this.S = { id, ...SCENES[id], ...(window.__introOverride || {}) });
      try {
        // models: wait for the tree/stand models (they load in parallel with the scripts), so the course is built once
        if (Golf.Models && !Golf.Models.ready && !Golf.Models.failed) {
          B.set("models", "Loading course scenery…");
          const t0 = performance.now(); B.modelWaitFrom = t0;
          await new Promise((res) => { const iv = setInterval(() => { if (Golf.Models.ready || Golf.Models.failed || Golf.Models.done || performance.now() - t0 > 6000) { clearInterval(iv); res(); } }, 40); });
        }
        B.set("course", "Preparing the course…");
        await nextFrame(); await nextFrame();   // let the status line paint before the (synchronous) build
        this.buildScene(S);
        B.set("shaders", "Lighting the scene…");
        await nextFrame();
        this.applyCamera(0);
        try { Golf.Scene.renderer.compile(Golf.Scene.scene, Golf.Scene.camera); } catch (e) { /* compiles on first draw instead */ }
        this.render(0);
        this.built = true; this.hole = this.game.state.hole;
        B.set("menu", "Finalizing your experience…");
        this.reveal();
      } catch (e) {
        console.error("intro", e);
        this.built = false;
        this.active = false;
        B.fail && B.fail("scene", e);   // the loader still completes into the menu (without the 3D opening)
      }
    },

    /** The opening hole, set up the way the attract loop would (so the menu can take it over unchanged). */
    buildScene(S) {
      const game = this.game, G = game.state;
      const ci = COURSES.findIndex((c) => c.id === S.course && !c.fantasy);
      if (ci < 0) throw new Error("intro course missing: " + S.course);
      const C = COURSES[ci];
      const rnd = Math.random, r = U.mulberry32(S.seed || 1);
      Math.random = r;   // same pin, same trees, same everything: the live scene matches the poster
      try {
        G.courseIdx = ci; G.course = C; G.holes = []; G.scores = Array(C.holes.length).fill(null); G.career = null;
        G.setup = { tees: "tips", wind: "calm", weather: "clear" }; G.mode = "attract";
        G.tee = Golf.Course.teePlan(C, "tips"); G.order = [Math.min(S.hole, C.holes.length - 1)]; G.roundPos = 0;
        Golf.Shot.mods = null; Golf.Shot.equip = null; G.pressure = 0; Golf.Swing.pressure = 0;
        Golf.Golfer.setStyle(S.style || "scott", S.outfit || null);
        G.attractWho = "";
        Golf.Scene._attractTod = true;
        game.loadHole(G.order[0]);
        game.endIntro();
        if (Golf.Scene.pumpSurface) Golf.Scene.pumpSurface(1e9);   // the opening is on screen at once: finish its surface map now
        // walk the ball out to the fairway: the golfer stands over his approach
        const H = G.hole, pos = this.fairwaySpot(H, S.along);
        G.ball = { x: pos.x, y: pos.y, z: H.heightAt(pos.x, pos.y) }; G.lie = H.surfaceAt(pos.x, pos.y) || "fairway";
        Golf.Golfer.noWalk = true;   // he's already standing there (no walk-in)
        game.autoPlan();
        Golf.Golfer.resetAddress();
        game.addressCamera(true);
        Golf.Scene.setBall(G.ball, false);
        if (Golf.Scene.queueGrass) Golf.Scene.queueGrass(G.ball, H);   // blades round the golfer's ball, not the tee
        Golf.Scene.showAim({ visible: false }); Golf.Scene.shotLineVisible(false);
        Object.assign(Golf.Env.wind, { mph: S.wind || 0, dir: G.aim + 0.6 });   // a light breeze in the trees (keep gust/phase)
        Golf.Scene.setHour(S.hour);
        this.aimSun(S);
        G.attractT = -9;   // the pro waits: his routine is the intro's idle animation
      } finally { Math.random = rnd; }
      this.routineT = 1.2;
    },

    /** A point on the fairway about `along` of the way down the hole (falls back to the centreline). */
    fairwaySpot(H, along) {
      const pts = H.pts, cum = H.cum, total = cum[cum.length - 1];
      for (const da of [0, 0.04, -0.04, 0.08, -0.08, 0.12, -0.12]) {
        const want = total * Math.max(0.15, Math.min(0.85, along + da));
        let k = 0; while (k < cum.length - 1 && cum[k] < want) k++;
        const p = pts[k];
        if (H.surfaceAt(p.x, p.y) === "fairway") return { x: p.x, y: p.y };
      }
      const k = Math.floor(pts.length * along); return { x: pts[k].x, y: pts[k].y };
    },

    /** Ball-frame offsets -> world point (x, y-up, z). */
    worldAt(o) {
      const G = this.game.state, b = G.ball, a = G.aim, H = G.hole;
      const fx = Math.sin(a), fy = -Math.cos(a);
      const side = this.golferSide();
      const sx = -fy * side, sy = fx * side;
      const x = b.x + fx * o.f + sx * o.s, y = b.y + fy * o.f + sy * o.s;
      return new T.Vector3(x, H.heightAt(b.x, b.y) + o.h, y);
    },
    /** Which side of the ball the golfer stands on, in the (-fy, fx) basis: +1 or -1. */
    golferSide() {
      const Gf = Golf.Golfer, G = this.game.state, b = G.ball, a = G.aim;
      const root = Gf.root || Gf.group || Gf.obj;
      if (!root || !root.position) return 1;
      const fx = Math.sin(a), fy = -Math.cos(a);
      const dx = root.position.x - b.x, dy = root.position.z - b.y;
      return dx * -fy + dy * fx >= 0 ? 1 : -1;
    },
    aimSun(S) {
      const sc = Golf.Scene, cam = this.worldAt(S.cam), look = this.worldAt(S.look);
      const yaw = Math.atan2(look.z - cam.z, look.x - cam.x) + (S.sunRel || 0) * Math.PI / 180;
      sc.setSunAzimuth(yaw);
    },

    /** Camera pose for intro time k (0 = poster frame). */
    pose(k) {
      const S = this.S, e = smooth(k);
      const lerpO = (a, b) => ({ f: a.f + (b.f - a.f) * e, s: a.s + (b.s - a.s) * e, h: a.h + (b.h - a.h) * e });
      return { pos: this.worldAt(lerpO(S.cam, S.cam2 || S.cam)), look: this.worldAt(lerpO(S.look, S.look2 || S.look)) };
    },
    applyCamera(k, zoom) {
      const cam = Golf.Scene.camera, P = this.pose(k);
      cam.position.copy(P.pos); cam.lookAt(P.look);
      this.frame(cam, zoom || 1, 1);
      this._last = { pos: P.pos.clone(), q: cam.quaternion.clone() };
    },
    /**
     * Reproduce the poster's framing in the live view. The poster is a 16:9 image shown with object-fit: cover
     * and object-position (gx, gy); the camera renders the same virtual 16:9 frame and crops it with a view
     * offset, so the 3D scene lines up with the image at any screen shape. w = 1 full intro framing, 0 = normal.
     */
    frame(cam, zoom, w) {
      const W = window.innerWidth, Hh = window.innerHeight, S = this.S;
      let Wv, Hv;
      if (W / Hh > A0) { Wv = W; Hv = W / A0; } else { Hv = Hh; Wv = Hh * A0; }
      Wv *= zoom; Hv *= zoom;
      const [gx, gy] = this.crop();
      let ox = (Wv - W) * gx, oy = (Hv - Hh) * gy;
      if (zoom !== 1) { ox = ((Wv / zoom - W) * gx + W / 2) * zoom - W / 2; oy = ((Hv / zoom - Hh) * gy + Hh / 2) * zoom - Hh / 2; }
      if (w < 1) {   // blend toward the normal full-frame view (handoff)
        const fovN = this.fovNormal || 50;
        Wv = W + (Wv - W) * w; Hv = Hh + (Hv - Hh) * w; ox *= w; oy *= w;
        cam.fov = fovN + (FOV0 - fovN) * w;
      } else cam.fov = FOV0;
      cam.aspect = Wv / Hv;
      if (w <= 0.0005) { cam.clearViewOffset(); cam.aspect = W / Hh; cam.fov = this.fovNormal || 50; }
      else cam.setViewOffset(Wv, Hv, ox, oy, W, Hh);
      cam.updateProjectionMatrix();
    },
    /** The poster's object-position (style.css is the one place it's set), read once per screen shape. */
    crop() {
      const key = innerWidth + "x" + innerHeight;
      if (this._crop && this._crop.key === key) return this._crop.v;
      const img = $("spPoster");
      let v = this._crop ? this._crop.v : [0.27, 0.55];
      if (img) { const p = getComputedStyle(img).objectPosition.split(" "); const a = parseFloat(p[0]) / 100, b = parseFloat(p[1] || "50") / 100; if (isFinite(a) && isFinite(b)) v = [a, b]; }
      this._crop = { key, v }; return v;
    },
    render(dt) {
      const G = this.game.state;
      Golf.Scene.update(dt, Golf.Scene.V(G.ball.x, G.ball.y, G.ball.z));
    },

    /** Keep the loader's sun-glow layer on the sun as the camera drifts. */
    placeSunGlow() {
      const B = this.boot(); if (!B.sunAt || B.removed) return;
      const s = Golf.Scene, cam = s.camera, v = (this._sv || (this._sv = new T.Vector3())).copy(s.sunOffset).normalize().multiplyScalar(2000).add(cam.position).project(cam);
      if (v.z < 1) B.sunAt((v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight);
    },
    /** The live scene is ready: fade the poster out over it and start the slow camera move. */
    reveal() {
      this.live = true; this.tLive = 0;
      document.body.classList.add("introLive");
      const B = this.boot(); B.live && B.live();
    },

    // ------------------------------------------------------------------ per frame (Game.loop hands over while active)
    tick(dt) {
      if (!this.built) { if (this.boot().finished) this.abandon(); return; }   // forced past a stuck load: plain menu
      if (window.__posterMode) return;   // tools/render-posters.py: hold the poster frame
      const G = this.game.state;
      if (G.hole !== this.hole || G.mode !== "attract") { this.abandon(); return; }   // something started a round (e.g. the touch tutorial)
      this.t += dt;
      if (this.live) this.tLive += dt;
      const Gf = Golf.Golfer;
      this.routineT -= dt;
      if (this.routineT <= 0 && !Gf.routine) { Gf.startRoutine(); this.routineT = 4.5 + Math.random() * 2.5; }
      Gf.update(dt);
      // the dolly starts once the poster has handed over (so the first live frame matches the image)
      const k = this.live ? Math.max(0, this.tLive - 0.9) / 22 : 0;
      this.applyCamera(Math.min(1, k), this.boot().zoom ? this.boot().zoom() : 1);
      this.render(dt);
      this.placeSunGlow();
      this.maybeHandoff();
    },

    /** The menu is up and the loader has finished: give the scene to the home screen's attract loop. */
    maybeHandoff() {
      const B = this.boot();
      if (!B.finished) return;
      const attract = document.body.classList.contains("atHome") && document.body.classList.contains("attractOn");
      if (!attract) return;   // e.g. the sign-in screen: the opening keeps playing behind it
      this.handoff();
    },
    handoff() {
      const game = this.game, G = game.state;
      this.active = false;
      Golf.Golfer.noWalk = false;
      G.attractPending = false;
      G.attractT = -2.6;
      const C = G.course, cap = $("attractCap");
      if (cap) cap.innerHTML = `<small>NOW SHOWING</small><b>${C.name.replace(/[<&]/g, "")}</b><span>Hole ${G.hi + 1} · Par ${G.hole.par}</span>`;
      game.addressCamera(true);
      this.blending = true; this.blendT = 0;
      this.from = this._last || { pos: Golf.Scene.camera.position.clone(), q: Golf.Scene.camera.quaternion.clone() };
    },
    /** After Camera.update in the attract loop: glide from the intro shot to the broadcast camera (2.2 s). */
    blend(dt) {
      const cam = Golf.Scene.camera;
      this.blendT += dt;
      const k = smooth(this.blendT / 2.2);
      if (k >= 1) { this.blending = false; this.frame(cam, 1, 0); return; }
      const tq = cam.quaternion.clone(), tp = cam.position.clone();
      cam.position.copy(this.from.pos).lerp(tp, k);
      cam.quaternion.copy(this.from.q).slerp(tq, k);
      this.frame(cam, 1, 1 - k);
    },

    stopBlend() { this.blending = false; this.frame(Golf.Scene.camera, 1, 0); },
    /** Skip the opening entirely (loading failed or WebGL is unavailable). */
    abandon() {
      this.active = false; this.blending = false; document.body.classList.remove("introLive");
      if (Golf.Golfer) Golf.Golfer.noWalk = false;
      if (Golf.Scene && Golf.Scene.camera) this.frame(Golf.Scene.camera, 1, 0);   // back to the normal full-frame view
    },

  };

  Golf.Intro = Intro;
})();
