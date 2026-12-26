/* ============================================================================
 * Scene renderer (three.js). World mapping: three.x = game x,
 * three.y = height (yards), three.z = game y. 1 unit = 1 yard.
 * Builds per hole: terrain mesh from the heightfield, a painted surface
 * texture (fairway stripes, rough, sand, greens), water, instanced trees,
 * distant scenery, the flag. Also owns the ball, tracer, target/landing
 * markers, dispersion ellipse, putt line and green-reading grid.
 * ==========================================================================*/
(function () {
  /** Merge two indexed BufferGeometries (position/normal/uv) into one. */
  function mergeTwo(a, b) {
    const T = THREE, g = new T.BufferGeometry(), na = a.attributes.position.count;
    for (const k of ["position", "normal", "uv"]) {
      const A = a.attributes[k], B = b.attributes[k];
      const arr = new Float32Array(A.array.length + B.array.length); arr.set(A.array); arr.set(B.array, A.array.length);
      g.setAttribute(k, new T.BufferAttribute(arr, A.itemSize));
    }
    const ia = a.index.array, ib = b.index.array, idx = new Uint32Array(ia.length + ib.length);
    idx.set(ia); for (let k = 0; k < ib.length; k++) idx[ia.length + k] = ib[k] + na;
    g.setIndex(new T.BufferAttribute(idx, 1));
    return g;
  }

  const T = THREE;
  const U = Golf.util;
  const V = (x, y, z) => new T.Vector3(x, z, y); // game (x, y, z-up) -> three

  const Scene = {
    init(canvas, opts) {
      let aa = true; try { const g = JSON.parse(localStorage.getItem("backnine.prefs") || "{}").gfx; aa = g ? g.aa !== "off" : !(opts && opts.aa === false); } catch (e) { /* default on */ }
      // v26: mobile GPUs can drop the WebGL context (backgrounded tab, memory pressure). Keep the page alive and let
      // three.js rebuild its GPU state when the browser restores it; the round itself lives in JS and is untouched.
      canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.contextLost = true; if (Golf.UI && Golf.UI.toast) Golf.UI.toast("Graphics paused by the browser — restoring…", 2500); }, false);
      canvas.addEventListener("webglcontextrestored", () => { this.contextLost = false; try { this.setGraphics({}); if (Golf.UI && Golf.UI.toast) Golf.UI.toast("Graphics restored", 1500); } catch (err) { /* next frame retries */ } }, false);
      const r = new T.WebGLRenderer({ canvas, antialias: aa, powerPreference: "high-performance" });
      r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      r.shadowMap.enabled = true;
      r.shadowMap.type = T.PCFSoftShadowMap;
      r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
      this.renderer = r;
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(50, 1, 0.05, 5000);
      this.maxAniso = r.capabilities.getMaxAnisotropy();

      // sky dome
      const skyGeo = new T.SphereGeometry(3000, 32, 16);
      // v30: sky dome with drifting procedural clouds and a sun glow, both coloured by the time of day
      const skyMat = new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new T.Color(0x4f8fd6) }, horizon: { value: new T.Color(0xcfe3f2) }, ground: { value: new T.Color(0x9fb4a6) },
          sunDir: { value: new T.Vector3(0.4, 0.6, 0.3).normalize() }, sunCol: { value: new T.Color(0xfff0d8) }, cloudCol: { value: new T.Color(0xffffff) },
          cover: { value: 0.35 }, uTime: { value: 0 } },
        vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
        fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 cloudCol; uniform float cover; uniform float uTime; varying vec3 vP;
          float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hs(i), hs(i+vec2(1.0,0.0)), f.x), mix(hs(i+vec2(0.0,1.0)), hs(i+vec2(1.0,1.0)), f.x), f.y); }
          float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * ns(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
          void main(){
            vec3 d = normalize(vP); float h = d.y;
            vec3 c = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 1.6), 0.7)) : mix(horizon, ground, min(1.0, -h * 6.0));
            float sd = max(dot(d, normalize(sunDir)), 0.0);
            float cl = 0.0;
            if (h > 0.0) {
              vec2 uv = d.xz / (h + 0.18) * 1.6 + vec2(uTime * 0.006, uTime * 0.002);
              float n = fbm(uv);
              cl = smoothstep(1.0 - cover, 1.08 - cover * 0.55, n) * smoothstep(0.0, 0.14, h);
              vec3 cc = mix(cloudCol, cloudCol * 0.68, smoothstep(0.55, 1.05, n));
              cc += sunCol * pow(sd, 8.0) * 0.35;                     // silver lining towards the sun
              c = mix(c, cc, cl * 0.92);
            }
            c += sunCol * (pow(sd, 900.0) * 3.0 + pow(sd, 14.0) * 0.22) * (1.0 - cl * 0.85);
            gl_FragColor = vec4(c, 1.0);
          }`,
      });
      this.sky = new T.Mesh(skyGeo, skyMat);
      this.scene.add(this.sky);
      this.scene.fog = new T.Fog(0xcfe3f2, 300, 1500);

      this.hemi = new T.HemisphereLight(0xdfeaf5, 0x4a5f40, 0.62);
      this.scene.add(this.hemi);
      this.sun = new T.DirectionalLight(0xfff0d8, 0.88);
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      const sc = this.sun.shadow.camera; sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 400;
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.02;
      this.scene.add(this.sun, this.sun.target);
      this.sunOffset = new T.Vector3(70, 120, 45);

      // ball
      const bc = document.createElement("canvas"); bc.width = 128; bc.height = 64;
      const bx = bc.getContext("2d"); bx.fillStyle = "#ffffff"; bx.fillRect(0, 0, 128, 64);
      bx.fillStyle = "#1d1d1d"; bx.fillRect(0, 30, 128, 4);            // alignment line so you can see it spin
      bx.fillStyle = "#d33"; bx.beginPath(); bx.arc(32, 20, 6, 0, 7); bx.fill();
      bx.fillStyle = "rgba(0,0,0,.06)"; for (let y = 4; y < 64; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < 128; x += 6) { bx.beginPath(); bx.arc(x, y, 1.4, 0, 7); bx.fill(); }
      const btex = new T.CanvasTexture(bc);
      this.ball = new T.Mesh(new T.SphereGeometry(0.042, 24, 16), new T.MeshStandardMaterial({ map: btex, roughness: 0.35 }));
      this.ball.castShadow = true;
      this.scene.add(this.ball);
      this.ballGlow = new T.Mesh(new T.SphereGeometry(0.042, 12, 8), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
      this.scene.add(this.ballGlow);
      // constant-size marker so the ball is easy to find on the ground from any camera distance
      { const mc = document.createElement("canvas"); mc.width = mc.height = 64; const x = mc.getContext("2d");
        x.fillStyle = "rgba(0,0,0,0.55)"; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
        x.fillStyle = "#ffffff"; x.beginPath(); x.arc(32, 32, 20, 0, 7); x.fill();
        x.strokeStyle = "rgba(255,230,90,0.95)"; x.lineWidth = 5; x.beginPath(); x.arc(32, 32, 27, 0, 7); x.stroke();
        this.ballMark = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(mc), sizeAttenuation: false, depthWrite: false, transparent: true }));
        this.ballMark.scale.set(0.022, 0.022, 1); this.ballMark.renderOrder = 15; this.scene.add(this.ballMark); }
      this.tee = new T.Mesh(new T.CylinderGeometry(0.012, 0.006, 0.07, 8), new T.MeshLambertMaterial({ color: 0xf0f0f0 }));
      this.scene.add(this.tee);

      // tracer
      this.tracerMat = new T.MeshBasicMaterial({ color: 0x46b4ff, transparent: true, opacity: 0.9, depthWrite: false });
      this.tracer = null; this.tracerPts = [];

      // target marker (where you aim) and landing zone (where physics says it lands)
      const ring = (r0, r1, color, op) => new T.Mesh(new T.RingGeometry(r0, r1, 64), new T.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: T.DoubleSide }));
      this.target = new T.Group();
      const t1 = ring(0.85, 1.0, 0xffffff, 0.95), t2 = ring(0.0, 0.18, 0xffffff, 0.95);
      this.target.add(t1, t2);
      this.target.children.forEach((m) => (m.rotation.x = -Math.PI / 2));
      this.scene.add(this.target);
      this.landing = new T.Group();
      const l1 = ring(0.92, 1.0, 0x46b4ff, 0.95), l2 = new T.Mesh(new T.CircleGeometry(1, 64), new T.MeshBasicMaterial({ color: 0x46b4ff, transparent: true, opacity: 0.16, depthWrite: false }));
      l1.rotation.x = l2.rotation.x = -Math.PI / 2;
      this.landing.add(l2, l1);
      this.scene.add(this.landing);
      this.landingDot = new T.Mesh(new T.SphereGeometry(0.25, 12, 8), new T.MeshBasicMaterial({ color: 0x46b4ff }));
      this.scene.add(this.landingDot);
      // predicted flight arc (faint)
      this.arc = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({ color: 0xffffff, dashSize: 1.2, gapSize: 1.0, transparent: true, opacity: 0.55 }));
      this.scene.add(this.arc);
      // aim line shown while swinging
      this.aimLine = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({ color: 0xffffff, dashSize: 0.9, gapSize: 0.6, transparent: true, opacity: 0.85, depthTest: false }));
      this.aimLine.renderOrder = 5; this.aimLine.visible = false;
      this.scene.add(this.aimLine);
      // putt line
      this.puttLine = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, toneMapped: false }));
      this.puttAim = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({ color: 0xffffff, dashSize: 0.25, gapSize: 0.2, transparent: true, opacity: 0.6 }));
      this.scene.add(this.puttLine, this.puttAim);
      // bounce markers (debug)
      this.debugGroup = new T.Group(); this.scene.add(this.debugGroup);
      this.gridGroup = new T.Group(); this.scene.add(this.gridGroup);
      this.lieGroup = new T.Group(); this.scene.add(this.lieGroup);
      this.holeGroup = null;
      this.time = 0;
    },

    /**
     * v31 performance: split every big InstancedMesh (trees, shrubs, fescue, crowd...) into ~48-yard spatial chunks with
     * real bounding spheres. three r149 culls an InstancedMesh by its *base* geometry at the mesh origin, so before this
     * every instance of every tree was drawn (and rendered again into the shadow map) every frame — ~2M triangles —
     * and big sets could even pop out when the tee left the screen. Each frame `cull()` shows only chunks in the view
     * frustum (or close enough to throw a shadow into it), lets only chunks inside the shadow box cast shadows, and
     * drops tiny detail (fescue tufts, flowers, distant crowd) past its draw distance. Nothing near the player changes.
     */
    /**
     * Distant-LOD geometry by vertex clustering: vertices are snapped to a coarse grid over the model's bounds, and
     * triangles that collapse are dropped. A 1,000-triangle pine becomes ~150-250 triangles, which is invisible at
     * 150+ yards (the silhouette and colours survive). Cached per geometry.
     */
    lodGeometry(geo, div = 7) {
      const cache = this._lod || (this._lod = new WeakMap());
      if (cache.has(geo)) return cache.get(geo);
      const src = geo.index ? geo.toNonIndexed() : geo, pos = src.attributes.position, n = pos.count;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox, sx = (bb.max.x - bb.min.x) / div || 1, sy = (bb.max.y - bb.min.y) / div || 1, sz = (bb.max.z - bb.min.z) / div || 1;
      const names = Object.keys(src.attributes), cellOf = new Int32Array(n), rep = new Map(), sum = new Map();
      for (let i = 0; i < n; i++) {
        const cx = Math.floor((pos.getX(i) - bb.min.x) / sx), cy = Math.floor((pos.getY(i) - bb.min.y) / sy), cz = Math.floor((pos.getZ(i) - bb.min.z) / sz);
        const id = (cx * 64 + cy) * 64 + cz; cellOf[i] = id;
        if (!rep.has(id)) { rep.set(id, i); sum.set(id, [0, 0, 0, 0]); }
        const a = sum.get(id); a[0] += pos.getX(i); a[1] += pos.getY(i); a[2] += pos.getZ(i); a[3]++;
      }
      const keep = [];
      for (let t = 0; t < n; t += 3) { const a = cellOf[t], b = cellOf[t + 1], c = cellOf[t + 2]; if (a !== b && b !== c && a !== c) keep.push(a, b, c); }
      if (keep.length < 12 || keep.length > n * 0.7) { cache.set(geo, null); return null; }   // nothing to gain
      const out = new T.BufferGeometry();
      for (const nm of names) {
        const A = src.attributes[nm], sz2 = A.itemSize, arr = new Float32Array(keep.length * sz2);
        keep.forEach((id, k) => { const r = rep.get(id); for (let q = 0; q < sz2; q++) arr[k * sz2 + q] = A.array[r * sz2 + q]; if (nm === "position") { const s2 = sum.get(id); arr[k * 3] = s2[0] / s2[3]; arr[k * 3 + 1] = s2[1] / s2[3]; arr[k * 3 + 2] = s2[2] / s2[3]; } });
        out.setAttribute(nm, new T.BufferAttribute(arr, sz2, A.normalized));
      }
      out.computeBoundingSphere(); out.userData.shared = true;
      cache.set(geo, out);
      return out;
    },

    chunkify(root, append) {
      this.cullList = append ? (this.cullList || []).filter((u) => u.m.parent) : [];
      const big = []; root.traverse((o) => { if (o.isInstancedMesh && o.count >= 12 && !o.userData.noChunk && !o.userData.chunk && o.parent) big.push(o); });
      const M = new T.Matrix4(), P = new T.Vector3(), Q = new T.Quaternion(), Sc = new T.Vector3(), col = new T.Color();
      const CELL = 110;   // big enough to keep draw calls low, small enough to cull most of a hole when looking along it
      for (const im of big) {
        const geo = im.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
        const gr = geo.boundingSphere.radius + geo.boundingSphere.center.length();
        const cells = new Map();
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, M); M.decompose(P, Q, Sc);
          const key = Math.floor(P.x / CELL) * 4096 + Math.floor(P.z / CELL);
          let c = cells.get(key); if (!c) cells.set(key, (c = { idx: [], sx: 0, sy: 0, sz: 0, maxS: 0, pts: [] }));
          c.idx.push(i); c.sx += P.x; c.sy += P.y; c.sz += P.z; c.pts.push(P.x, P.y, P.z); c.maxS = Math.max(c.maxS, Sc.x, Sc.y, Sc.z);
        }
        const crowd = im.userData.crowdPart, maxD = im.userData.maxD || Infinity, margin = crowd ? 12 : 1;
        const tri = (geo.index ? geo.index.count : geo.attributes.position.count) / 3, lod = tri > 180 ? this.lodGeometry(geo) : null;
        const map = crowd ? new Array(im.count) : null, chunks = [];
        for (const c of cells.values()) {
          const n = c.idx.length, cm = new T.InstancedMesh(geo, im.material, n);
          for (let a = n - 1; a > 0; a--) { const b = (a * 7919 + 13) % (a + 1), t = c.idx[a]; c.idx[a] = c.idx[b]; c.idx[b] = t; }   // stable shuffle
          cm.castShadow = im.castShadow; cm.receiveShadow = im.receiveShadow; cm.renderOrder = im.renderOrder; cm.name = im.name; cm.userData = { ...im.userData, chunk: true };
          for (let j = 0; j < n; j++) { im.getMatrixAt(c.idx[j], M); cm.setMatrixAt(j, M); if (im.instanceColor) { im.getColorAt(c.idx[j], col); cm.setColorAt(j, col); } if (map) map[c.idx[j]] = [cm, j]; }
          if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
          const cen = new T.Vector3(c.sx / n, c.sy / n, c.sz / n); let r = 0;
          for (let k = 0; k < c.pts.length; k += 3) r = Math.max(r, Math.hypot(c.pts[k] - cen.x, c.pts[k + 1] - cen.y, c.pts[k + 2] - cen.z));
          cm.frustumCulled = false;
          im.parent.add(cm); chunks.push(cm);
          this.cullList.push({ m: cm, c: cen, r: r + c.maxS * gr + margin, cast: im.castShadow, maxD, n, thin: im.userData.noThin ? 0 : 1, geo, lod });
        }
        im.parent.remove(im); im.dispose();    // instance buffers only: geometry and material are shared with the chunks
        if (crowd && this.crowdParts) {         // the crowd code moves spectators by index: route those writes to the right chunk
          const dirty = new Set();
          this.crowdParts[crowd] = { isProxy: true, setMatrixAt: (i, m) => { const e = map[i]; if (e) { e[0].setMatrixAt(e[1], m); dirty.add(e[0]); } },
            instanceMatrix: { set needsUpdate(v) { for (const ch of dirty) ch.instanceMatrix.needsUpdate = true; dirty.clear(); } } };
          if (crowd === "torso") this.crowdMesh = this.crowdParts.torso;
        }
      }
      this.cullFrame = 0;
    },
    cull() {
      const L = this.cullList; if (!L || !L.length) return;
      const cam = this.camera, F = this._fr || (this._fr = new T.Frustum()), PM = this._pm || (this._pm = new T.Matrix4()), SP = this._sp || (this._sp = new T.Sphere());
      cam.updateMatrixWorld(); PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); F.setFromProjectionMatrix(PM);
      const f = this.sun.target.position, ext = this.sun.shadow.camera.right * 1.45, cp = cam.position, shadows = this.renderer.shadowMap.enabled;
      let vis = 0; const qf = { low: 0.6, standard: 0.85, high: 1, ultra: 1.35 }[this.quality] || 1;   // graphics preset scales the detail distances
      for (const u of L) {
        const dx = u.c.x - cp.x, dz = u.c.z - cp.z, dCam = Math.sqrt(dx * dx + dz * dz) - u.r;
        if (dCam > u.maxD * qf) { u.m.visible = false; continue; }
        SP.center.copy(u.c); SP.radius = u.r + 4;
        const inView = F.intersectsSphere(SP);
        const near = shadows && u.cast && Math.hypot(u.c.x - f.x, u.c.z - f.z) < ext + u.r;
        u.m.visible = inView || near; u.m.castShadow = near;
        // distance thinning: far-off groves and galleries keep their shape with fewer instances (shuffled, so it's even)
        const dC = dCam + u.r;   // distance to the chunk's centre
        if (u.thin) { const e = dC / qf, k = e < 200 ? 1 : e < 320 ? 0.75 : e < 460 ? 0.55 : 0.4; u.m.count = Math.max(1, Math.ceil(u.n * k)); }
        if (u.lod) { const g2 = dCam > 85 * qf && !near ? u.lod : u.geo; if (u.m.geometry !== g2) u.m.geometry = g2; }
        if (u.m.visible) vis++;
      }
      this.cullVisible = vis;
    },

    resize(w, h) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); },

    // ---------------------------------------------------------------------
    paintTexture(H) {
      const th0 = H.course.theme, g = H.grid;
      // grass is graded darker and richer green (closer to real turf); everything else just gets the soft tone
      const GRASS = new Set(["fairway", "fairway2", "rough", "fringe", "green", "tee", "deep"]);
      const th = {}; for (const k in th0) th[k] = typeof th0[k] === "string" && th0[k][0] === "#" ? (GRASS.has(k) ? grass(th0[k], k) : tone(th0[k])) : th0[k];
      const tw = g.maxX - g.minX, thh = g.maxY - g.minY;
      // v31: texture density by quality with a total-pixel cap. It used to be 6 px/yd for everyone, often a ~9-megapixel
      // canvas per hole (slow to paint, slow to upload, ~40 MB of GPU memory with mipmaps). The tiled detail shader
      // supplies the close-up grass texture, so the painted map only needs to carry the course's shapes and stripes.
      const Q = this.quality || "standard", qp = { low: 3, standard: 4, high: 5, ultra: 6 }[Q] || 4, cap = { low: 3e6, standard: 5e6, high: 7.5e6, ultra: 12e6 }[Q] || 5e6;
      const ppy = Math.min(qp, Math.sqrt(cap / (tw * thh)), 8192 / Math.max(tw, thh), this.renderer.capabilities.maxTextureSize / Math.max(tw, thh));
      const cv = document.createElement("canvas");
      cv.width = Math.ceil(tw * ppy); cv.height = Math.ceil(thh * ppy);
      const c = cv.getContext("2d");
      c.fillStyle = th.oob; c.fillRect(0, 0, cv.width, cv.height);
      c.setTransform(ppy, 0, 0, ppy, -g.minX * ppy, -g.minY * ppy);
      c.lineCap = "round"; c.lineJoin = "round";
      const stroke = (pts, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(pts[0].x, pts[0].y); for (const p of pts) c.lineTo(p.x, p.y); c.stroke(); };
      stroke(H.pts, H.w + 2 * (H.roughW + H.deepW), th.deep);
      if (th0.fescue) {   // native fescue ground: golden, wind-combed drifts over green (rough and fairway paint over it)
        const fr = U.mulberry32((H.index || 0) * 13 + 7), F = th0.fescue, cols = [F.color, F.color2, "#d6c98f", "#8f8f55", "#b9a96d"];
        const N = Math.round(tw * thh * 0.02 * Math.min(1.6, F.density ?? 1));
        for (let k = 0; k < N; k++) {
          const x = g.minX + fr() * tw, y = g.minY + fr() * thh, rr = 2 + fr() * 7;
          const gr = c.createRadialGradient(x, y, 0, x, y, rr), col = cols[Math.floor(fr() * cols.length)];
          gr.addColorStop(0, col + "c0"); gr.addColorStop(1, col + "00"); c.fillStyle = gr;
          c.beginPath(); c.ellipse(x, y, rr * 1.6, rr, fr() * 0.6, 0, 7); c.fill();
        }
      }
      // ---- bold mowing stripes (rough and fairway), painted through masks
      const holeAng = Math.atan2(H.green.y, H.green.x);
      const ctr = { x: (g.minX + g.maxX) / 2, y: (g.minY + g.maxY) / 2 }, ext = Math.hypot(tw, thh);
      // mowing that follows the hole: bands across the line of play (and lengthwise passes for a checkerboard)
      const crossBands = (mx, width, E) => {
        for (let s0 = -40; s0 < H.total + 40; s0 += width * 2) {
          mx.beginPath();
          for (let k = 0; k <= 3; k++) { const s1 = s0 + (width * k) / 3, c0 = H.at(s1), n0 = H.nrm(Math.max(0, Math.min(H.total, s1))); const p = { x: c0.x + n0.x * E, y: c0.y + n0.y * E }; k ? mx.lineTo(p.x, p.y) : mx.moveTo(p.x, p.y); }
          for (let k = 3; k >= 0; k--) { const s1 = s0 + (width * k) / 3, c0 = H.at(s1), n0 = H.nrm(Math.max(0, Math.min(H.total, s1))); mx.lineTo(c0.x - n0.x * E, c0.y - n0.y * E); }
          mx.closePath(); mx.fill();
        }
      };
      const lengthBands = (mx, width, E) => {
        for (let o = -E; o < E; o += width * 2) {
          mx.beginPath();
          for (let s1 = -40; s1 <= H.total + 40; s1 += 6) { const c0 = H.at(s1), n0 = H.nrm(Math.max(0, Math.min(H.total, s1))); s1 === -40 ? mx.moveTo(c0.x + n0.x * o, c0.y + n0.y * o) : mx.lineTo(c0.x + n0.x * o, c0.y + n0.y * o); }
          for (let s1 = H.total + 40; s1 >= -40; s1 -= 6) { const c0 = H.at(s1), n0 = H.nrm(Math.max(0, Math.min(H.total, s1))); mx.lineTo(c0.x + n0.x * (o + width), c0.y + n0.y * (o + width)); }
          mx.closePath(); mx.fill();
        }
      };
      const maskCv = document.createElement("canvas"); maskCv.width = cv.width; maskCv.height = cv.height;
      const maskCx = maskCv.getContext("2d");
      const striped = (drawMask, base, light, width, ang, alpha, follow) => {
        const m = maskCv, mx = maskCx;
        mx.setTransform(1, 0, 0, 1, 0, 0); mx.globalCompositeOperation = "source-over"; mx.globalAlpha = 1; mx.clearRect(0, 0, m.width, m.height);
        mx.setTransform(ppy, 0, 0, ppy, -g.minX * ppy, -g.minY * ppy); mx.lineCap = "round"; mx.lineJoin = "round";
        drawMask(mx, base);
        mx.globalCompositeOperation = "source-atop";
        mx.save(); mx.globalAlpha = alpha; mx.fillStyle = light;
        if (follow) { crossBands(mx, width, 120); mx.globalAlpha = alpha * 0.4; lengthBands(mx, width * 1.3, 60); }
        else { mx.translate(ctr.x, ctr.y); mx.rotate(ang); for (let k = -ext; k < ext; k += width * 2) mx.fillRect(k, -ext, width, ext * 2); }
        mx.restore();
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(m, 0, 0); c.restore();
      };
      // band polygon along a polyline whose half-width follows the hole's edge wave (matches H.surfaceAt)
      const band = (ctx2, pts, half, amp, col) => {
        const L = [], R = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
          const tl = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / tl, ny = (b.x - a.x) / tl, p = pts[i];
          const hl = half * (1 + amp * H.edgeWave(p.x + nx * half, p.y + ny * half)), hr = half * (1 + amp * H.edgeWave(p.x - nx * half, p.y - ny * half));
          L.push({ x: p.x + nx * hl, y: p.y + ny * hl }); R.push({ x: p.x - nx * hr, y: p.y - ny * hr });
        }
        ctx2.fillStyle = col; ctx2.beginPath(); ctx2.moveTo(L[0].x, L[0].y);
        for (const p of L) ctx2.lineTo(p.x, p.y);
        for (let i = R.length - 1; i >= 0; i--) ctx2.lineTo(R[i].x, R[i].y);
        ctx2.closePath(); ctx2.fill();
        for (const e of [pts[0], pts[pts.length - 1]]) { ctx2.beginPath(); ctx2.arc(e.x, e.y, half, 0, 7); ctx2.fill(); }
      };
      const strokeOn = (ctx2, pts, w, col) => { ctx2.strokeStyle = col; ctx2.lineWidth = w; ctx2.beginPath(); ctx2.moveTo(pts[0].x, pts[0].y); for (const p of pts) ctx2.lineTo(p.x, p.y); ctx2.stroke(); };
      // designed holes: rough / first cut / fairway are painted straight from the course's signed-distance
      // grids (exactly what the physics classifies), anti-aliased, at up to 3 px per yard then smoothed up
      // v36: sample a signed-distance function over the raster once (the fairway field feeds two layers)
      const rp0 = Math.min(ppy, 3), RW = Math.ceil(tw * rp0), RH = Math.ceil(thh * rp0);
      const field = (fn) => { const F = new Float32Array(RW * RH); for (let j = 0; j < RH; j++) { const y = g.minY + (j + 0.5) / rp0; for (let i = 0; i < RW; i++) F[j * RW + i] = fn(g.minX + (i + 0.5) / rp0, y); } return F; };
      let fwField = null; const fwF = () => fwField || (fwField = field((x, y) => H.sdFairway(x, y)));
      const raster = (fn, col, off = 0) => {
        const rp = rp0, W2 = RW, H2 = RH, F = typeof fn === "function" ? null : fn;
        const oc = document.createElement("canvas"); oc.width = W2; oc.height = H2;
        const ox = oc.getContext("2d"), im = ox.createImageData(W2, H2), dd = im.data, cc = new T.Color(col);
        const R = Math.round(cc.r * 255), G = Math.round(cc.g * 255), B = Math.round(cc.b * 255);
        for (let j = 0; j < H2; j++) { const y = g.minY + (j + 0.5) / rp; for (let i = 0; i < W2; i++) {
          const sd = F ? F[j * W2 + i] - off : fn(g.minX + (i + 0.5) / rp, y); if (sd > 1) continue;
          const a = Math.max(0, Math.min(1, 0.5 - sd * rp)); if (!a) continue;
          const o = (j * W2 + i) * 4; dd[o] = R; dd[o + 1] = G; dd[o + 2] = B; dd[o + 3] = a * 255;
        } }
        ox.putImageData(im, 0, 0);
        return oc;
      };
      const rasterOn = (ctx2, fn, col, off) => { const oc = raster(fn, col, off); ctx2.save(); ctx2.imageSmoothingEnabled = true; ctx2.drawImage(oc, g.minX, g.minY, tw, thh); ctx2.restore(); };
      // rough: wide diagonal bands
      if (H.rGrid) striped((mx, col) => { const fw = fwF(); let j = 0; rasterOn(mx, (x, y) => Math.min(H.sdRough(x, y), fw[j++] - H.cutW), col); }, th.rough, shade(th.rough, 1.16), 7, holeAng + 0.75, 0.28);
      else striped((mx, col) => band(mx, H.pts, H.w / 2 + H.roughW, 0.25 * H.roughW / (H.w / 2 + H.roughW), col), th.rough, shade(th.rough, 1.16), 7, holeAng + 0.75, 0.28);
      // natural mottling in the deep rough / scrub only
      const mr = U.mulberry32(H.index * 13 + 5);
      for (let k = 0; k < 700; k++) {
        const s = mr() * (H.total + 60) - 30, c0 = H.at(s), n0 = H.nrm(s), sd = mr() < 0.5 ? -1 : 1;
        const off = sd * (H.w / 2 + H.roughW + mr() * H.deepW);
        c.fillStyle = mr() < 0.5 ? "rgba(0,0,0,0.07)" : "rgba(255,255,210,0.05)";
        c.beginPath(); c.ellipse(c0.x + n0.x * off, c0.y + n0.y * off, 3 + mr() * 9, 2 + mr() * 6, mr() * 3, 0, 7); c.fill();
      }
      {   // v33 ground under the trees: pine straw / bare soil and leaf litter, and the darker grass of the canopy's shade
        const bio = this.biomeOf(th0), tr = U.mulberry32((H.index || 0) * 17 + 3);
        if (bio !== "links" && bio !== "desert") for (const t of H.trees || []) {
          if (t.x < g.minX || t.x > g.maxX || t.y < g.minY || t.y > g.maxY) continue;
          const sfT = H.surfaceAt(t.x, t.y); if (sfT !== "rough" && sfT !== "deep" && sfT !== "oob") continue;
          const R = Math.max(2, (t.r || 3) * (1.05 + tr() * 0.3)), pine = t.kind === "pine";
          const sg = c.createRadialGradient(t.x, t.y, 0, t.x, t.y, R * 1.35);   // canopy shade on the grass
          sg.addColorStop(0, "rgba(14,24,10,0.30)"); sg.addColorStop(0.7, "rgba(14,24,10,0.16)"); sg.addColorStop(1, "rgba(14,24,10,0)");
          c.fillStyle = sg; c.beginPath(); c.ellipse(t.x, t.y, R * 1.35, R * 1.25, tr() * 3, 0, 7); c.fill();
          const lc = pine ? (bio === "sandhills" || th0.loblolly ? "122,78,44" : "104,74,48") : "86,70,48";   // pine straw / leaf litter and soil
          const R2 = R * (pine ? 0.75 : 0.45) * (0.8 + tr() * 0.4), lg = c.createRadialGradient(t.x, t.y, 0, t.x, t.y, R2);
          lg.addColorStop(0, `rgba(${lc},0.85)`); lg.addColorStop(0.55, `rgba(${lc},0.55)`); lg.addColorStop(1, `rgba(${lc},0)`);
          c.fillStyle = lg; c.beginPath(); c.ellipse(t.x, t.y, R2, R2 * (0.8 + tr() * 0.3), tr() * 3, 0, 7); c.fill();
        }
      }
      if (H.rGrid && H.fwPieces) {     // designed fairways: first cut collar, then mowing that follows the hole
        rasterOn(c, fwF(), shade(th.rough, 1.22), H.cutW);
        striped((mx, col) => rasterOn(mx, fwF(), col), th.fairway, shade(th.fairway, 1.14), 6, holeAng - 0.75, 0.42, true);
      } else if (H.fwPoly && H.fwPoly.length) {     // traced fairways: first cut ring, then the striped fairway
        const fillPolys = (ctx2, grow, col) => { ctx2.fillStyle = col; for (const fp of H.fwPoly) { const pl = grow ? Golf.Course.offsetPoly(fp, grow) : fp; ctx2.beginPath(); pl.forEach((p, i) => (i ? ctx2.lineTo(p.x, p.y) : ctx2.moveTo(p.x, p.y))); ctx2.closePath(); ctx2.fill(); } };
        fillPolys(c, H.cutW, shade(th.rough, 1.22));
        striped((mx, col) => fillPolys(mx, 0, col), th.fairway, shade(th.fairway, 1.14), 6, holeAng - 0.75, 0.42, true);
      }
      if (H.fwPts && !H.rGrid) {
        band(c, H.fwPts, H.w / 2 + H.cutW, 0.22 * (H.w / 2) / (H.w / 2 + H.cutW), shade(th.rough, 1.22));   // crisp first cut
        striped((mx, col) => band(mx, H.fwPts, H.w / 2, 0.22, col), th.fairway, shade(th.fairway, 1.14), 6, holeAng - 0.75, 0.42, true);
      }
      const OL = Golf.Course.outline;
      const polyPath = (ctx2, pts) => { ctx2.beginPath(); ctx2.moveTo(pts[0].x, pts[0].y); for (const p of pts) ctx2.lineTo(p.x, p.y); ctx2.closePath(); };
      const ell = (e, grow, col) => { c.fillStyle = col; polyPath(c, OL({ ...e, rx: e.rx + grow, ry: e.ry + grow }, 56)); c.fill(); };
      for (const w of H.water) { ell(w, 1.8, shade(th.rough, 0.9)); ell(w, 0.5, "#2e4532"); ell(w, 0, "#18283f"); }
      if (H.fx && H.water.length) {   // v34: land bridges and raised platforms are turf, not pond bed
        for (const pd of H.fx.pads) if (pd.dh) { ell(pd, 1.2, shade(th.rough, 1.0)); ell(pd, 0, th.fairway); }
        c.lineCap = "round";
        for (const sp of H.fx.spans) { c.strokeStyle = shade(th.rough, 1.0); c.lineWidth = sp.w + 2; c.beginPath(); c.moveTo(sp.ax, sp.ay); c.lineTo(sp.bx, sp.by); c.stroke(); c.strokeStyle = th.fairway; c.lineWidth = sp.w - 1.2; c.stroke(); }
      }
      for (const w of H.water) { // red / yellow penalty-area margin lines
        c.strokeStyle = w.color === "red" ? "rgba(214,48,40,0.95)" : "rgba(240,200,40,0.95)"; c.lineWidth = 0.35;
        polyPath(c, OL(w.poly ? { ...w, rx: w.rx0 + 0.6 } : { ...w, rx: w.rx * 1.12, ry: w.ry * 1.12 }, 56)); c.stroke();
      }
      if (H.dropZone) {
        const dz = H.dropZone; c.strokeStyle = "rgba(255,255,255,0.95)"; c.lineWidth = 0.25; c.setLineDash([0.8, 0.6]);
        c.beginPath(); c.arc(dz.x, dz.y, dz.r, 0, 7); c.stroke(); c.setLineDash([]);
        c.fillStyle = "rgba(255,255,255,0.9)"; c.font = "bold 2px sans-serif"; c.textAlign = "center"; c.fillText("DZ", dz.x, dz.y + 0.7);
      }
      for (const lp of H.landPolys || []) {   // traced islands & causeways
        c.fillStyle = "#3c4e3a"; polyPath(c, Golf.Course.offsetPoly(lp, 0.6)); c.fill();
        c.fillStyle = th.rough; polyPath(c, lp); c.fill();
      }
      for (const w of H.water) if (w.island) {
        const m = w.margin ?? (w.inner - H.green.r);
        const ring = (grow) => { const pts = []; for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2, rr = H.greenRAt(H.green.x + Math.cos(a), H.green.y + Math.sin(a)) + grow; pts.push({ x: H.green.x + Math.cos(a) * rr, y: H.green.y + Math.sin(a) * rr }); } return pts; };
        c.fillStyle = "#3c4e3a"; polyPath(c, ring(m + 0.6)); c.fill();
        c.fillStyle = th.rough; polyPath(c, ring(m)); c.fill();
      }
      for (const b of H.bunkers) { ell(b, 0.9, shade(th.rough, 0.92)); ell(b, 0.25, th.bunkerEdge); ell(b, 0, th.bunker); }
      {   // raked sand: grain speckle and soft rake lines inside each bunker
        const sr = U.mulberry32(H.index * 7 + 1);
        for (const bk of H.bunkers) {
          c.save(); polyPath(c, OL(bk, 40)); c.clip();
          const R = Math.max(bk.rx, bk.ry) * 1.3 + 2;
          for (let k = 0; k < R * R * 6; k++) { c.fillStyle = sr() < 0.5 ? "rgba(120,100,70,0.10)" : "rgba(255,255,255,0.16)"; c.fillRect(bk.x + (sr() - 0.5) * 2 * R, bk.y + (sr() - 0.5) * 2 * R, 0.12, 0.12); }
          c.strokeStyle = "rgba(150,130,95,0.12)"; c.lineWidth = 0.18; const ang = sr() * 3;
          for (let o = -R; o < R; o += 0.6) { c.beginPath(); c.moveTo(bk.x + Math.cos(ang) * -R - Math.sin(ang) * o, bk.y + Math.sin(ang) * -R + Math.cos(ang) * o); c.lineTo(bk.x + Math.cos(ang) * R - Math.sin(ang) * o, bk.y + Math.sin(ang) * R + Math.cos(ang) * o); c.stroke(); }
          c.restore();
        }
      }
      const gr = H.green;
      const greenPoly = (grow) => { const pts = []; for (let i = 0; i < 96; i++) { const a = (i / 96) * Math.PI * 2, rr = H.greenRAt(gr.x + Math.cos(a), gr.y + Math.sin(a)) + grow; pts.push({ x: gr.x + Math.cos(a) * rr, y: gr.y + Math.sin(a) * rr }); } return pts; };
      c.fillStyle = shade(th.rough, 1.08); polyPath(c, greenPoly(4)); c.fill();
      c.fillStyle = th.fringe; polyPath(c, greenPoly(2.5)); c.fill();
      c.fillStyle = th.green; polyPath(c, greenPoly(0)); c.fill();
      // green mowing pattern
      c.save(); polyPath(c, greenPoly(0)); c.clip();
      c.translate(gr.x, gr.y); c.rotate(holeAng + 0.6);
      // v35: only a faint one-way pattern is painted (it carries the stripes in wide shots); the close-up, view-dependent
      // mowing is in the turf shader. No painted checkerboard and no ring lines round the collar.
      { const R2 = gr.r * 2.4; c.fillStyle = "rgba(255,255,255,0.03)"; for (let k = -R2; k < R2; k += 2.3) c.fillRect(k, -R2, 1.15, R2 * 2); }
      c.restore();
      for (const b of H.bunkers) if (b.pit) {   // a bunker in the middle of the green (Riviera's 6th): collar, then sand
        c.fillStyle = th.fringe; polyPath(c, Golf.Course.offsetPoly(b.poly, 1.1)); c.fill();
        c.fillStyle = th.bunkerEdge; polyPath(c, Golf.Course.offsetPoly(b.poly, 0.2)); c.fill();
        c.fillStyle = th.bunker; polyPath(c, b.poly); c.fill();
      }
      for (const m of H.marks || []) if (m.type === "road") {   // tarmac road (the Road Hole)
        const [len = 60, wid = 4] = m.args;
        c.save(); c.translate(m.x, m.y); c.rotate(m.rot + (m.args[2] ?? 0)); c.fillStyle = "#6b6a66"; c.fillRect(-len / 2, -wid / 2, len, wid);
        c.fillStyle = "#cfcac0"; c.fillRect(-len / 2, -wid / 2 - 0.6, len, 0.6); c.restore();
      }
      for (const t of H.targets || []) {   // range target greens + yardage ring
        c.fillStyle = th.fringe; c.beginPath(); c.arc(t.x, t.y, t.r + 2, 0, 7); c.fill();
        c.fillStyle = th.green; c.beginPath(); c.arc(t.x, t.y, t.r, 0, 7); c.fill();
        c.strokeStyle = "rgba(255,255,255,0.35)"; c.lineWidth = 0.3; c.beginPath(); c.arc(t.x, t.y, t.r * 0.5, 0, 7); c.stroke();
      }
      // tee
      c.fillStyle = th.tee; c.fillRect(-5, -4, 10, 8);
      c.save(); c.beginPath(); c.rect(-5, -4, 10, 8); c.clip();
      c.fillStyle = "rgba(255,255,255,0.08)"; for (let k = -5; k < 5; k += 2) c.fillRect(k, -4, 1, 8);
      c.fillStyle = "rgba(0,0,0,0.05)"; for (let k = -4; k < 4; k += 2) c.fillRect(-5, k, 10, 1);
      c.restore();

      // grain + turf mottling (v31): composited with small noise canvases instead of a per-pixel JS pass over the whole
      // texture (which also forced a GPU readback of the 2D canvas). Same look: soft ±8% patches a couple of yards
      // across, plus fine per-pixel grain.
      c.setTransform(1, 0, 0, 1, 0, 0);
      let seed = 1; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return ((seed >> 16) & 255) / 255; };
      const S = Math.max(4, Math.round(2.6 * ppy)), gw = Math.ceil(cv.width / S) + 2, gh = Math.ceil(cv.height / S) + 2;
      const mc = document.createElement("canvas"); mc.width = gw; mc.height = gh; const mcx = mc.getContext("2d"), mi = mcx.createImageData(gw, gh);
      for (let k = 0; k < gw * gh; k++) { const v = Math.round(128 + (rnd() - 0.5) * 255 * 0.32); mi.data[k * 4] = mi.data[k * 4 + 1] = mi.data[k * 4 + 2] = v; mi.data[k * 4 + 3] = 255; }
      mcx.putImageData(mi, 0, 0);
      c.save(); c.globalCompositeOperation = "overlay"; c.globalAlpha = 0.5; c.imageSmoothingEnabled = true; c.drawImage(mc, 0, 0, gw * S, gh * S); c.restore();
      const gc = document.createElement("canvas"); gc.width = gc.height = 128; const gcx = gc.getContext("2d"), gi = gcx.createImageData(128, 128);
      for (let k = 0; k < 128 * 128; k++) { const v = Math.round(128 + (rnd() - 0.5) * 60); gi.data[k * 4] = gi.data[k * 4 + 1] = gi.data[k * 4 + 2] = v; gi.data[k * 4 + 3] = 255; }
      gcx.putImageData(gi, 0, 0);
      c.save(); c.globalCompositeOperation = "soft-light"; c.globalAlpha = 0.55; c.fillStyle = c.createPattern(gc, "repeat"); c.fillRect(0, 0, cv.width, cv.height); c.restore();
      return { canvas: cv, ppy, surfJob: this.surfaceJob(H, crossBands) };
    },

    /**
     * v33: what each patch of ground is, for the turf shader (1 texel per yard, bilinear so edges blend):
     *   R = grass length (0 fairway/tee/green, ~0.45 first cut, ~0.75 rough, 1 deep rough / native)
     *   G = putting surface (1 green, ~0.55 fringe)
     *   B = sand
     *   A = mowing stripe parity on fairways and tees (the shader shades it by the view direction, so stripes
     *       flip light/dark when you look from the other end, like real ones)
     */
    surfaceJob(H, crossBands) {
      const g = H.grid, tw = g.maxX - g.minX, thh = g.maxY - g.minY, s = 1;
      const w = Math.max(2, Math.ceil(tw * s)), h = Math.max(2, Math.ceil(thh * s));
      // stripe parity: the same bands the painter mows (across the line of play, following the hole)
      let par = null;
      try {
        const pc = document.createElement("canvas"); pc.width = w; pc.height = h; const px = pc.getContext("2d", { willReadFrequently: true });
        px.fillStyle = "#000"; px.fillRect(0, 0, w, h);
        px.setTransform(s, 0, 0, -s, -g.minX * s, g.maxY * s);   // row 0 = the far (maxY) edge, matching the terrain uv
        px.fillStyle = "#fff"; crossBands(px, 6, 120);
        px.setTransform(s, 0, 0, -s, -g.minX * s, g.maxY * s); px.fillStyle = "#fff";
        for (let k = -5; k < 5; k += 2) px.fillRect(k, -4, 1, 8);   // tee box stripes
        par = px.getImageData(0, 0, w, h).data;
      } catch (e) { par = null; }
      const d = new Uint8Array(w * h * 4);
      const R = { fairway: 0, tee: 0, green: 0, fringe: 25, firstCut: 115, rough: 190, deep: 255, oob: 245, bunker: 0, water: 0 };
      const Gc = { green: 255, fringe: 140, tee: 60 };   // v35: tees carry their own value so the shader can give them their own turf
      let j = 0;
      // classify some rows; returns true when the whole map is done (run in slices so a hole never hitches on it)
      const step = (budgetMs) => {
        const t0 = performance.now();
        for (; j < h; j++) {
          const y = g.minY + (1 - (j + 0.5) / h) * thh;
          for (let i = 0; i < w; i++) {
            const x = g.minX + (i + 0.5) / s, sf = H.surfaceAt(x, y), o = (j * w + i) * 4;
            d[o] = R[sf] ?? 200; d[o + 1] = Gc[sf] || 0; d[o + 2] = sf === "bunker" ? 255 : 0;
            d[o + 3] = (sf === "fairway" || sf === "tee") && par ? (par[o] > 127 ? 255 : 0) : 128;
          }
          if (budgetMs != null && performance.now() - t0 > budgetMs) { j++; return j >= h; }
        }
        return true;
      };
      return { step, w, h, data: d, done: false, run(ms) { if (!this.done) this.done = step(ms); return this.done; } };
    },
    /** Surface class at a point from the finished map (fast; falls back to the hole's own lookup). */
    surfAt(H, x, y) {
      const sj = H.texture && H.texture.surfJob;
      if (!sj || !sj.done) return null;
      const g = H.grid, i = Math.floor(x - g.minX), j = Math.floor((1 - (y - g.minY) / (g.maxY - g.minY)) * sj.h);
      if (i < 0 || j < 0 || i >= sj.w || j >= sj.h) return null;
      const o = (j * sj.w + i) * 4; return sj.data[o];   // grass length 0..255
    },

    buildHole(H) {
      this.holeHeight = (x, y) => H.heightAt(x, y);
      this.steam = []; this.fallTex = null;
      this._shForce = true;
      const oldGrp = this.holeGroup;
      if (oldGrp) { for (const u of this.cullList || []) if (u.lod && u.m.geometry === u.lod) u.m.geometry = u.geo; this.scene.remove(oldGrp); }
      const grp = new T.Group(); this.holeGroup = grp;
      const th = H.course.theme, g = H.grid;
      const sky = this.sky.material.uniforms;
      sky.ground.value.set(th.oob);
      this.scene.fog.color.set(this.fogNow || 0xcfe3f2);

      // --- terrain mesh
      const tex = H._tex || this.paintTexture(H); H._tex = null;
      H.texture = tex;
      const map = new T.CanvasTexture(tex.canvas);
      map.anisotropy = this.maxAniso;
      if (this.surfTex) { this.surfTex.dispose(); this.surfTex = null; }
      this._surfHole = H;
      this.applyBiome(H);
      this.pumpSurface(4);   // a first slice now; the rest a few ms per frame (prefetched holes arrive already done)
      const nx = g.nx, ny = g.ny;
      // normals straight from the height function (same at both sides of a patch seam)
      const nrmAt = (x, y, out, o) => { const e = 0.5, hx = (H.heightAt(x + e, y) - H.heightAt(x - e, y)) / (2 * e), hy = (H.heightAt(x, y + e) - H.heightAt(x, y - e)) / (2 * e), l = Math.hypot(hx, hy, 1); out[o] = -hx / l; out[o + 1] = 1 / l; out[o + 2] = -hy / l; };
      const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2), nrm = new Float32Array(nx * ny * 3);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, x = g.minX + i * g.step, y = g.minY + j * g.step;
        pos[k * 3] = x; pos[k * 3 + 1] = H.hGrid[k]; pos[k * 3 + 2] = y;
        uv[k * 2] = (x - g.minX) / (g.maxX - g.minX); uv[k * 2 + 1] = 1 - (y - g.minY) / (g.maxY - g.minY);
        nrmAt(x, y, nrm, k * 3);
      }
      const P = H.patches || [];
      const inPatch = (i, j) => { for (const p of P) if (i >= p.i0 && i < p.i1 && j >= p.j0 && j < p.j1) return true; return false; };
      const idxA = [];
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        if (P.length && inPatch(i, j)) continue;          // the fine patch mesh covers this cell
        const a = j * nx + i, b = a + 1, c2 = a + nx, d2 = c2 + 1;
        idxA.push(a, c2, b, b, c2, d2);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.BufferAttribute(pos, 3));
      geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
      geo.setAttribute("normal", new T.BufferAttribute(nrm, 3));
      geo.setIndex(new T.BufferAttribute(new Uint32Array(idxA), 1));
      // 0.5-yard patches round greens and bunkers: green contours, false fronts, bunker faces and lips in the mesh
      this.patchMeshes = [];
      const patchGeo = (p) => {
        const n = p.nx * p.ny, ps = new Float32Array(n * 3), us = new Float32Array(n * 2), ns = new Float32Array(n * 3), id = [];
        for (let q = 0; q < p.ny; q++) for (let r = 0; r < p.nx; r++) {
          const k = q * p.nx + r, x = p.x0 + r * p.step, y = p.y0 + q * p.step;
          ps[k * 3] = x; ps[k * 3 + 1] = p.h[k]; ps[k * 3 + 2] = y;
          us[k * 2] = (x - g.minX) / (g.maxX - g.minX); us[k * 2 + 1] = 1 - (y - g.minY) / (g.maxY - g.minY);
          nrmAt(x, y, ns, k * 3);
        }
        for (let q = 0; q < p.ny - 1; q++) for (let r = 0; r < p.nx - 1; r++) { const a = q * p.nx + r, b = a + 1, c2 = a + p.nx, d2 = c2 + 1; id.push(a, c2, b, b, c2, d2); }
        const gq = new T.BufferGeometry();
        gq.setAttribute("position", new T.BufferAttribute(ps, 3)); gq.setAttribute("uv", new T.BufferAttribute(us, 2)); gq.setAttribute("normal", new T.BufferAttribute(ns, 3));
        gq.setIndex(new T.BufferAttribute(new Uint32Array(id), 1));
        return gq;
      };
      const terrain = new T.Mesh(geo, this.turfMat(new T.MeshLambertMaterial({ map })));
      terrain.receiveShadow = true;
      grp.add(terrain);
      this.terrain = terrain;
      for (const p of P) { const pm = new T.Mesh(patchGeo(p), terrain.material); pm.receiveShadow = true; grp.add(pm); this.patchMeshes.push(pm); }
      this.buildBunkers(H, grp, th);

      // skirt / outer ground
      let minH = Infinity; for (let k = 0; k < H.hGrid.length; k += 7) minH = Math.min(minH, H.hGrid[k]);
      const FK = th.fantasy;
      const outerMat = FK === "volcanic" ? new T.MeshStandardMaterial({ color: th.water, roughness: 0.12, metalness: 0.05 }) : FK === "alpine" ? this.cloudMat() : new T.MeshLambertMaterial({ color: th.oob });
      const outer = new T.Mesh(new T.PlaneGeometry(9000, 9000), outerMat);
      outer.rotation.x = -Math.PI / 2;
      outer.position.set((g.minX + g.maxX) / 2, minH - (FK === "volcanic" ? 3 : FK === "alpine" ? 55 : 0.6), (g.minY + g.maxY) / 2);   // v34: Skyfall floats above a sea of cloud
      outer.receiveShadow = !FK;
      grp.add(outer);
      // v30: a skirt round the terrain's edge down to the outer ground, so the land never shows a paper-thin edge
      // (on the fantasy courses it reads as sea cliffs, mountain rock or sandstone)
      {
        const lv = outer.position.y - 0.5, ps = [], id = [];
        const edge = [];
        for (let i = 0; i < nx; i++) edge.push(i);
        for (let j = 1; j < ny; j++) edge.push(j * nx + nx - 1);
        for (let i = nx - 2; i >= 0; i--) edge.push((ny - 1) * nx + i);
        for (let j = ny - 2; j > 0; j--) edge.push(j * nx);
        edge.forEach((k) => { const x = pos[k * 3], z = pos[k * 3 + 2]; ps.push(x, pos[k * 3 + 1] - 0.05, z, x, lv, z); });
        for (let q = 0; q < edge.length; q++) { const a = q * 2, b = ((q + 1) % edge.length) * 2; id.push(a, a + 1, b, b, a + 1, b + 1); }
        const sk = new T.BufferGeometry(); sk.setAttribute("position", new T.Float32BufferAttribute(ps, 3)); sk.setIndex(id); sk.computeVertexNormals();
        const col = { volcanic: 0x2a2522, alpine: 0x5b6066, futuredesert: 0xa4532f }[FK] || new T.Color(th.oob).multiplyScalar(0.7).getHex();
        grp.add(new T.Mesh(sk, new T.MeshLambertMaterial({ color: col, side: T.DoubleSide })));
      }
      const cx = (g.minX + g.maxX) / 2, cz = (g.minY + g.maxY) / 2, R = Math.max(g.maxX - g.minX, g.maxY - g.minY) * 0.75 + 250;
      this._bunkerCol = th.bunker;
      if (FK) { try { this.fantasyScenery(grp, H, cx, cz, R, minH); } catch (e) { console.warn("fantasy scenery", e); } }
      if (H.fx) { try { this.addFantasyFX(grp, H); } catch (e) { console.warn("fantasy fx", e); } }
      else {
        // distant hills ring
        const hillMat = new T.MeshLambertMaterial({ color: shade(th.oob, 0.9) });
        const hr = U.mulberry32(H.index + 99), hillGeo = new T.SphereGeometry(1, 16, 8);
        for (let k = 0; k < 26; k++) {
          const a = (k / 26) * Math.PI * 2 + hr() * 0.2;
          const hill = new T.Mesh(hillGeo, hillMat);
          const sx = 120 + hr() * 160, sy = 25 + hr() * 45;
          hill.scale.set(sx, sy, sx * 0.7);
          hill.position.set(cx + Math.cos(a) * (R + hr() * 200), minH - 8, cz + Math.sin(a) * (R + hr() * 200));
          grp.add(hill);
        }
      }

      // --- water
      // water: dark, slightly see-through, with drifting ripples and sky/treeline reflections (scene.environment)
      if (!this.rippleTex) {
        const N = 256, c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"), img = g.createImageData(N, N), r = U.mulberry32(9);
        const waves = []; for (let k = 0; k < 14; k++) waves.push({ fx: Math.round((r() - 0.5) * 12), fy: Math.round((r() - 0.5) * 12), a: 0.4 + r(), ph: r() * 6.28 });
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          let dx = 0, dy = 0; for (const w of waves) { const t = (2 * Math.PI * (w.fx * x + w.fy * y)) / N + w.ph, c2 = Math.cos(t) * w.a; dx += c2 * w.fx; dy += c2 * w.fy; }
          const o = (y * N + x) * 4; img.data[o] = 128 + dx * 2.2; img.data[o + 1] = 128 + dy * 2.2; img.data[o + 2] = 255; img.data[o + 3] = 255;
        }
        g.putImageData(img, 0, 0);
        this.rippleTex = new T.CanvasTexture(c); this.rippleTex.wrapS = this.rippleTex.wrapT = T.RepeatWrapping; this.rippleTex.repeat.set(0.08, 0.08);
      }
      const waterMat = new T.MeshStandardMaterial({ color: new T.Color(th.water).multiplyScalar(0.62), roughness: 0.04, metalness: 0.15, transparent: true, opacity: 0.9,
        normalMap: this.rippleTex, normalScale: new T.Vector2(0.35, 0.35), envMapIntensity: 1.5 });
      // living water: two ripple layers drifting in different directions (world space, so ponds line up), a fresnel
      // mix from deep see-through green-blue looking down to a bright sky reflection at grazing angles, sun glints,
      // and gentle depth colour variation — instead of a flat sheet.
      waterMat.userData.sky = new T.Color(0x9cc4ec);
      waterMat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = { value: 0 }; sh.uniforms.uSky = { value: waterMat.userData.sky };
        waterMat.userData.shader = sh;
        sh.vertexShader = "varying vec3 vWPw;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vWPw = (modelMatrix * vec4(transformed,1.0)).xyz;");
        sh.fragmentShader = "varying vec3 vWPw;\nuniform float uTime;\nuniform vec3 uSky;\n" + sh.fragmentShader
          .replace("#include <normal_fragment_maps>", `
            vec2 wuv = vWPw.xz;
            vec3 n1 = texture2D(normalMap, wuv * 0.055 + vec2(uTime * 0.011, uTime * 0.006)).xyz * 2.0 - 1.0;
            vec3 n2 = texture2D(normalMap, wuv * 0.13 + vec2(-uTime * 0.008, uTime * 0.014)).xyz * 2.0 - 1.0;
            vec3 n3 = texture2D(normalMap, wuv * 0.31 + vec2(uTime * 0.02, -uTime * 0.017)).xyz * 2.0 - 1.0;
            vec2 nxy = (n1.xy * 0.55 + n2.xy * 0.35 + n3.xy * 0.2) * 0.42;
            vec3 wN = normalize(vec3(nxy.x, 1.0, nxy.y));
            normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);
            diffuseColor.rgb *= 0.88 + 0.2 * sin(vWPw.x * 0.05 + 1.3) * sin(vWPw.z * 0.043);`)
          .replace("#include <dithering_fragment>", `#include <dithering_fragment>
            vec3 V = normalize(vViewPosition);
            float fr = pow(1.0 - clamp(dot(-V, normal), 0.0, 1.0), 3.0);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, uSky * 1.05, clamp(fr * 0.75, 0.0, 0.85));
            gl_FragColor.a = mix(0.8, 0.98, fr);`);
      };
      this.waterMats = [waterMat];
      for (const w of H.water) {
        if (w.poly) {        // traced water: shape straight from the outline (islands are terrain poking through)
          const ol = Golf.Course.outline({ ...w, rx: w.rx0 + 0.5 }), sh = new T.Shape();
          ol.forEach((p, i) => (i ? sh.lineTo(p.x, -p.y) : sh.moveTo(p.x, -p.y)));
          const gq = new T.ShapeGeometry(sh, 1); gq.rotateX(-Math.PI / 2);
          const m = new T.Mesh(gq, waterMat); m.position.set(0, w.level, 0); m.receiveShadow = true; grp.add(m);
          continue;
        }
        if (w.island && H.green.table) {   // island: the bank follows the green's own outline
          const m = w.margin ?? (w.inner - H.green.r), sh = new T.Shape();
          for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2, f = Golf.Course.wobble(w.wob, a), vv = Math.sin(a) * f, u = (Math.cos(a) * f + (w.bend || 0) * vv * vv) * w.rx * 1.08, v = vv * w.ry * 1.08; const x = w.x + w.n.x * u + w.t.x * v, y = w.y + w.n.y * u + w.t.y * v; i ? sh.lineTo(x, -y) : sh.moveTo(x, -y); }
          const hole = new T.Path();
          for (let i = 0; i <= 120; i++) { const a = -(i / 120) * Math.PI * 2, rr = H.greenRAt(H.green.x + Math.cos(a), H.green.y + Math.sin(a)) + m - 0.6, x = H.green.x + Math.cos(a) * rr, y = H.green.y + Math.sin(a) * rr; i ? hole.lineTo(x, -y) : hole.moveTo(x, -y); }
          sh.holes.push(hole);
          const gq = new T.ShapeGeometry(sh, 1); gq.rotateX(-Math.PI / 2);
          const m2 = new T.Mesh(gq, waterMat); m2.position.set(0, w.level, 0); m2.receiveShadow = true; grp.add(m2);
          continue;
        }
        const shape = new T.Shape();
        for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2, f = Golf.Course.wobble(w.wob, a); const vv = Math.sin(a) * f, px = (Math.cos(a) * f + (w.bend || 0) * vv * vv) * w.rx * 1.08, py = vv * w.ry * 1.08; i ? shape.lineTo(px, py) : shape.moveTo(px, py); }
        if (w.island) { const hole = new T.Path(); hole.absarc(0, 0, w.inner - 1.0, 0, Math.PI * 2, true); shape.holes.push(hole); }
        const m = new T.Mesh(new T.ShapeGeometry(shape, 48), w.lava ? this.lavaMat() : w.cloud ? this.cloudMat() : waterMat);   // v34: chasm floors
        m.rotation.order = "YXZ";
        m.rotation.x = -Math.PI / 2;
        m.rotation.y = -w.rot;
        m.position.set(w.x, w.level, w.y);
        m.receiveShadow = true;
        grp.add(m);
      }

      // --- trees (physics trees + decor)
      this.vegGrp = new T.Group(); grp.add(this.vegGrp); this.vegHole = H; this.vegTh = th;
      this.vegModels = !!(Golf.Models && Golf.Models.ready);
      this.addTrees(this.vegGrp, H.trees, th, H.decor);
      this.addShrubs(this.vegGrp, H.shrubs || []);
      this.addCrowd(grp, H);
      this.addTargets(grp, H);
      this.addLandmarks(grp, H);
      try { this.addSurroundings(grp, H); } catch (e) { console.warn("surroundings", e); }
      this.addFescue(grp, H, th);
      try { this.addTufts(grp, H, th); } catch (e) { console.warn("tufts", e); }   // v33: taller clumps in the rough
      try { this.addReeds(grp, H, th); } catch (e) { console.warn("reeds", e); }   // v33: reeds and long grass round ponds
      if (H.stakes && H.stakes.length) {
        const im = new T.InstancedMesh(new T.CylinderGeometry(0.035, 0.035, 0.75, 6), new T.MeshLambertMaterial({ color: 0xffffff }), H.stakes.length);
        const dm = new T.Object3D(), cols = { red: 0xd63028, yellow: 0xf0c828, white: 0xffffff };
        H.stakes.forEach((st, i) => { dm.position.set(st.x, st.base + 0.37, st.y); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); im.setColorAt(i, new T.Color(cols[st.color])); });
        im.castShadow = true; grp.add(im);
      }

      // --- flag & cup
      const flag = new T.Group();
      const pole = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 2.5, 8), new T.MeshLambertMaterial({ color: 0xf5f5f5 }));
      pole.position.y = 1.25; pole.castShadow = true;
      const cloth = new T.Mesh(new T.PlaneGeometry(0.62, 0.42, 8, 4), new T.MeshLambertMaterial({ color: 0xe53935, emissive: 0x6a1010, side: T.DoubleSide }));
      cloth.position.set(0.31, 2.25, 0); cloth.castShadow = true;
      const cup = new T.Mesh(new T.CircleGeometry(0.06, 24), new T.MeshBasicMaterial({ color: 0x111111 }));
      cup.rotation.x = -Math.PI / 2; cup.position.y = 0.012;
      const cupRim = new T.Mesh(new T.RingGeometry(0.06, 0.068, 24), new T.MeshBasicMaterial({ color: 0xffffff }));
      cupRim.rotation.x = -Math.PI / 2; cupRim.position.y = 0.013;
      flag.add(pole, cloth, cup, cupRim);
      this.flag = flag; this.flagCloth = cloth; this.flagPole = pole;
      grp.add(flag);

      // tee markers
      for (const tx of [-3.2, 3.2]) {
        const m = new T.Mesh(new T.SphereGeometry(0.11, 12, 8), new T.MeshLambertMaterial({ color: 0x1d4fa0 }));
        m.position.copy(V(tx, -2.6, H.heightAt(tx, -2.6) + 0.08)); grp.add(m);
      }
      try { this.chunkify(grp); } catch (e) { console.warn("chunkify", e); this.cullList = []; }
      this.scene.add(grp);
      // the old hole is freed only after the new one has drawn once, so shared shader programs stay cached (no recompiles)
      if (oldGrp) requestAnimationFrame(() => requestAnimationFrame(() => dispose(oldGrp)));
      this.clearTracer();
      this.showGreenGrid(null);
    },

    /** Grandstands: the real model when loaded (scaffold, bench rows, back wall, canopy), else stepped blocks. */
    addStands(grp, H) {
      const GS = Golf.Models && Golf.Models.ready ? Golf.Models.get("grandstand") : null;
      if (GS) {
        const mat = new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
        for (const st of H.stands || []) {
          const side = { x: -st.u.y, y: st.u.x }, g2 = new T.Group();
          for (const k in GS) { const m = new T.Mesh(GS[k], mat); m.castShadow = true; m.receiveShadow = true; g2.add(m); }
          g2.position.set(st.x, st.base, st.y); g2.rotation.y = -Math.atan2(side.y, side.x);
          g2.scale.set(st.w, st.steps * st.stepH, st.d); grp.add(g2);
        }
      }
      for (const st of GS ? [] : H.stands || []) {
        const side = { x: -st.u.y, y: st.u.x };
        for (let k = 0; k < st.steps; k++) {
          const back = -st.d / 2 + (k + 0.5) * (st.d / st.steps), h = (k + 1) * st.stepH;
          const m = new T.Mesh(new T.BoxGeometry(st.w, h, st.d / st.steps), new T.MeshLambertMaterial({ color: k % 2 ? 0x2f5d3a : 0x3a6e47 }));
          m.position.set(st.x - st.u.x * back, st.base + h / 2, st.y - st.u.y * back);
          m.rotation.y = -Math.atan2(side.y, side.x);
          m.castShadow = true; m.receiveShadow = true; grp.add(m);
        }
      }
    },

    /** The 3D models finished loading after this hole was built: swap its trees and bushes for them. */
    refreshVegetation() {
      if (!this.vegGrp || this.vegModels || !(Golf.Models && Golf.Models.ready)) return;
      this.vegGrp.clear(); this.vegModels = true;
      this.addTrees(this.vegGrp, this.vegHole.trees, this.vegTh, this.vegHole.decor);
      this.addShrubs(this.vegGrp, this.vegHole.shrubs || []);
      if (this.standGrp && !this.standModels && this.standHole) { this.standGrp.clear(); this.standModels = true; this.addStands(this.standGrp, this.standHole); }
      try { this.chunkify(this.holeGroup || this.vegGrp, true); } catch (e) { console.warn("chunkify", e); }
    },

    /** Real 3D models (models.js) for one kind of tree: trunk + foliage (+ blossoms), instanced. */
    modelTrees(grp, parts, list, th, name) {
      const dummy = new T.Object3D(), vc = (map) => new T.MeshLambertMaterial(map ? { color: 0xffffff, vertexColors: true, map, alphaTest: 0.5, side: T.DoubleSide } : { color: 0xffffff, vertexColors: true });
      const sx = name === "liveoak" ? 0.92 : name === "palm" ? 1.05 : 1;
      const lob = name === "pine" && th.loblolly;       // Georgia pines: lift the crown up a bare trunk
      const place = (t, d) => {
        // v33: no two trees the same: width, depth and height vary independently, with a slight lean
        const h1 = (Math.sin(t.x * 12.9898 + t.y * 78.233) * 43758.5453) % 1, h2 = (Math.sin(t.x * 39.346 + t.y * 11.135) * 24634.6345) % 1;
        const wv = 0.86 + Math.abs(h1) * 0.3, dv = 0.86 + Math.abs(h2) * 0.3, hv = 0.9 + Math.abs(h1 * h2) * 0.25;
        d.position.set(t.x, t.base, t.y);
        d.rotation.set((h2 - 0.0) * (name === "palm" ? 0 : 0.03), t.v * 6.283, (t.v - 0.5) * (name === "palm" ? 0.14 : 0.05));
        d.scale.set(t.r * sx * wv, t.h * hv, t.r * sx * dv);
      };
      const tint = (t, k) => {
        if (name === "magnolia") return new T.Color(0x24452a).lerp(new T.Color(0x2f5a33), t.v).multiplyScalar(k ? 1.6 : 1.25);
        if (name === "palm") return new T.Color(0x3f7a33).lerp(new T.Color(0x6c9a3e), t.v).multiplyScalar(1.35);
        const base = new T.Color(th.tree).lerp(new T.Color(th.treeHi), U.clamp(t.v * 0.8 + k * 0.12 + 0.05, 0, 1)).multiplyScalar(k ? 1.65 : 1.35);
        const hv = (Math.sin(t.x * 3.17 + t.y * 5.31) * 1e4) % 1;   // some trees a little bluer / yellower than their neighbours
        return base.offsetHSL((hv - 0.0) * 0.025, (Math.abs(hv) - 0.5) * 0.08, 0);
      };
      const inst = (geo, mat, colorFn) => {
        if (!geo) return;
        const im = new T.InstancedMesh(geo, mat, list.length);
        list.forEach((t, i) => { place(t, dummy); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); if (colorFn) im.setColorAt(i, colorFn(t)); });
        im.castShadow = true; im.receiveShadow = name !== "pine"; grp.add(im);
      };
      inst(parts.trunk, vc(), null);
      inst(parts.core, this.swayMat(vc()), (t) => tint(t, 0));
      inst(parts.foliage, this.swayMat(vc(parts.foliageMap)), (t) => tint(t, 1));
      inst(parts.bloom, vc(), null);
    },

    addTrees(grp, trees, th, decor) {
      // in-play trees use the real models once they have loaded; far scenery keeps the light generated meshes
      const MD = Golf.Models && Golf.Models.ready && this.quality !== "low" ? Golf.Models : null;
      if (MD && decor) { trees = trees.concat(decor); decor = null; }    // scenery trees use the models too
      if (MD && trees.length) {
        const MAP = { pine: "pine", oak: "liveoak", round: "liveoak", maple: "liveoak", magnolia: "magnolia", palm: "palm" }, by = {}, rest = [];
        for (const t of trees) { const m = MAP[t.kind]; if (m && MD.has(m)) (by[m] = by[m] || []).push(t); else rest.push(t); }
        for (const m in by) this.modelTrees(grp, MD.get(m), by[m], th, m);
        trees = rest;
      }
      if (decor) trees = trees.concat(decor);
      const kinds = { pine: [], round: [], cactus: [], palm: [], magnolia: [], oak: [], maple: [], birch: [] };
      for (const t of trees) (kinds[t.kind] || kinds.round).push(t);
      const dummy = new T.Object3D();
      const trunkMat = new T.MeshLambertMaterial({ color: 0x5a4330 });
      const make = (geo, mat, list, fn) => {
        if (!list.length) return;
        const im = new T.InstancedMesh(geo, mat, list.length);
        list.forEach((t, i) => { fn(t, dummy); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); if (im.setColorAt) im.setColorAt(i, new T.Color(th.tree).lerp(new T.Color(th.treeHi), t.v)); });
        im.castShadow = true; im.receiveShadow = false;
        grp.add(im);
      };
      const crownMat = this.swayMat(new T.MeshLambertMaterial({ color: 0xffffff }));
      // lumpy foliage: an icosphere with its vertices pushed in/out (reads as clumps of leaves, not a ball)
      const lumpy = (detail, amt, seed) => {
        const g = new T.IcosahedronGeometry(1, detail), p = g.attributes.position, r = U.mulberry32(seed), cache = new Map();
        for (let i = 0; i < p.count; i++) {
          const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
          if (!cache.has(key)) cache.set(key, 1 + (r() - 0.5) * amt);
          const f = cache.get(key); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f);
        }
        g.computeVertexNormals(); return g;
      };
      const tierCone = (seed) => {   // drooping, ragged conifer tier
        const g = new T.ConeGeometry(1, 1, 11, 2, true), p = g.attributes.position, r = U.mulberry32(seed);
        for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < -0.4) { const f = 0.85 + r() * 0.3; p.setXYZ(i, p.getX(i) * f, y - r() * 0.12, p.getZ(i) * f); } }
        g.computeVertexNormals(); return g;
      };
      // lifted canopies: crown pieces are squeezed toward the top of the tree (K) and trunks stretched to meet them
      const K = 0.75, LY = (y) => 1 - (1 - y) * K, TR = 1.35;
      const varied = (t, k) => new T.Color(th.tree).lerp(new T.Color(th.treeHi), U.clamp(t.v * 0.8 + k * 0.12 + 0.05, 0, 1));
      const makeV = (geo, mat, list, fn, k = 0) => {
        if (!list.length) return;
        const im = new T.InstancedMesh(geo, mat, list.length);
        list.forEach((t, i) => { fn(t, dummy); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); im.setColorAt(i, varied(t, k)); });
        im.castShadow = true; grp.add(im);
      };
      if (th.loblolly) {
        // tall Georgia pines: long bare trunk, crown only in the top third
        make(new T.CylinderGeometry(0.1, 0.17, 1, 7), trunkMat, kinds.pine, (t, d) => { d.position.set(t.x, t.base + t.h * 0.36, t.y); d.scale.set(t.r * 0.42, t.h * 0.74, t.r * 0.42); d.rotation.set(0, 0, (t.v - 0.5) * 0.05); });
        const lb = lumpy(1, 0.5, 11);
        makeV(lb, crownMat, kinds.pine, (t, d) => { d.position.set(t.x, t.base + t.h * 0.78, t.y); d.scale.set(t.r * 0.8, t.h * 0.17, t.r * 0.8); d.rotation.set(0, t.v * 6, 0); }, 0);
        makeV(lb, crownMat, kinds.pine, (t, d) => { d.position.set(t.x + t.r * 0.4, t.base + t.h * 0.9, t.y + t.r * 0.2); d.scale.set(t.r * 0.6, t.h * 0.13, t.r * 0.6); d.rotation.set(0, t.v * 3, 0); }, 1);
        makeV(lb, crownMat, kinds.pine, (t, d) => { d.position.set(t.x - t.r * 0.35, t.base + t.h * 0.66, t.y - t.r * 0.25); d.scale.set(t.r * 0.55, t.h * 0.12, t.r * 0.55); d.rotation.set(0, t.v * 9, 0); }, 2);
      } else {
        // conifer: trunk + four ragged tiers
        make(new T.CylinderGeometry(0.1, 0.2, 1, 6), trunkMat, kinds.pine, (t, d) => { d.position.set(t.x, t.base + t.h * 0.2 * TR, t.y); d.scale.set(t.r * 0.55, t.h * 0.4 * TR, t.r * 0.55); d.rotation.set(0, 0, 0); });
        const tiers = [[0.36, 1.0, 0.42], [0.53, 0.8, 0.36], [0.69, 0.6, 0.3], [0.83, 0.38, 0.26]];
        tiers.forEach(([y, w, hh], k) => makeV(tierCone(31 + k), crownMat, kinds.pine, (t, d) => { d.position.set(t.x, t.base + t.h * LY(y), t.y); d.scale.set(t.r * w, t.h * hh * K, t.r * w); d.rotation.set(0, t.v * 6 + k, 0); }, k));
      }
      // broadleaf: short trunk + 4 leafy clumps
      make(new T.CylinderGeometry(0.13, 0.25, 1, 7), trunkMat, kinds.round, (t, d) => { d.position.set(t.x, t.base + t.h * 0.24 * TR, t.y); d.scale.set(t.r * 0.5, t.h * 0.48 * TR, t.r * 0.5); d.rotation.set(0, 0, 0); });
      const leaf = lumpy(2, 0.38, 7);
      const lobes = [[0, 0.62, 0, 0.95, 0.4], [0.42, 0.72, 0.2, 0.62, 0.3], [-0.38, 0.7, -0.22, 0.6, 0.3], [0.05, 0.85, -0.05, 0.55, 0.26]];
      lobes.forEach(([ox, y, oz, w, hh], k) => makeV(leaf, crownMat, kinds.round, (t, d) => { d.position.set(t.x + ox * t.r, t.base + t.h * LY(y), t.y + oz * t.r); d.scale.set(t.r * w, t.h * hh * K, t.r * w); d.rotation.set(t.v * k, t.v * 5 + k, 0); }, k));
      // oak: thick short trunk, wide spreading crown of six clumps
      make(new T.CylinderGeometry(0.16, 0.32, 1, 8), trunkMat, kinds.oak, (t, d) => { d.position.set(t.x, t.base + t.h * 0.2 * TR, t.y); d.scale.set(t.r * 0.55, t.h * 0.42 * TR, t.r * 0.55); d.rotation.set(0, 0, (t.v - 0.5) * 0.08); });
      const oakLobes = [[0, 0.6, 0, 1.0, 0.34], [0.62, 0.56, 0.25, 0.7, 0.26], [-0.6, 0.55, -0.2, 0.7, 0.26], [0.2, 0.58, -0.62, 0.66, 0.25], [-0.25, 0.6, 0.6, 0.66, 0.25], [0, 0.78, 0, 0.7, 0.24]];
      const oakLeaf = lumpy(2, 0.45, 11);
      oakLobes.forEach(([ox, y, oz, w, hh], k) => makeV(oakLeaf, crownMat, kinds.oak, (t, d) => { d.position.set(t.x + ox * t.r * 1.2, t.base + t.h * LY(y), t.y + oz * t.r * 1.2); d.scale.set(t.r * w * 1.15, t.h * hh * K, t.r * w * 1.15); d.rotation.set(t.v * k, t.v * 7 + k, 0); }, k * 0.6));
      // maple: rounded dense crown; the odd tree already turning
      make(new T.CylinderGeometry(0.12, 0.22, 1, 7), trunkMat, kinds.maple, (t, d) => { d.position.set(t.x, t.base + t.h * 0.22 * TR, t.y); d.scale.set(t.r * 0.45, t.h * 0.44 * TR, t.r * 0.45); });
      if (kinds.maple.length) {
        const ml = lumpy(2, 0.3, 17), im = new T.InstancedMesh(ml, crownMat, kinds.maple.length * 2);
        const mc = [0x3f6a2c, 0x4a7631, 0x365e27, 0x56802f, 0x8a5a24, 0xa8472a];
        kinds.maple.forEach((t, i) => { for (let k = 0; k < 2; k++) { dummy.position.set(t.x + (k ? 0.3 : -0.15) * t.r, t.base + t.h * LY(k ? 0.74 : 0.6), t.y + (k ? -0.2 : 0.15) * t.r); dummy.scale.set(t.r * (k ? 0.75 : 1), t.h * (k ? 0.3 : 0.38) * K, t.r * (k ? 0.75 : 1)); dummy.rotation.set(0, t.v * 9 + k, 0); dummy.updateMatrix(); im.setMatrixAt(i * 2 + k, dummy.matrix); im.setColorAt(i * 2 + k, new T.Color(mc[Math.floor(t.v * 37) % (t.v > 0.85 ? 6 : 4)]).lerp(new T.Color(th.treeHi), k * 0.15)); } });
        im.castShadow = true; grp.add(im);
      }
      // birch: slender white trunk, airy light crown
      if (kinds.birch.length) {
        const bt = new T.InstancedMesh(new T.CylinderGeometry(0.06, 0.1, 1, 6), new T.MeshLambertMaterial({ color: 0xe9e6dc }), kinds.birch.length);
        kinds.birch.forEach((t, i) => { dummy.position.set(t.x, t.base + t.h * 0.42, t.y); dummy.scale.set(t.r * 0.4, t.h * 0.84, t.r * 0.4); dummy.rotation.set(0, 0, (t.v - 0.5) * 0.18); dummy.updateMatrix(); bt.setMatrixAt(i, dummy.matrix); });
        bt.castShadow = true; grp.add(bt);
        const bl = lumpy(1, 0.5, 23);
        [[0, 0.72, 0, 0.7, 0.3], [0.25, 0.86, 0.1, 0.5, 0.2], [-0.2, 0.62, -0.1, 0.55, 0.22]].forEach(([ox, y, oz, w, hh], k) => makeV(bl, crownMat, kinds.birch, (t, d) => { d.position.set(t.x + ox * t.r, t.base + t.h * LY(y), t.y + oz * t.r); d.scale.set(t.r * w, t.h * hh * K, t.r * w); d.rotation.set(0, t.v * 4 + k, 0); }, 1.5 + k * 0.3));
      }
      // palm: tall leaning trunk + fronds (7 per tree)
      const palmTrunk = new T.MeshLambertMaterial({ color: 0x8a7458 });
      make(new T.CylinderGeometry(0.16, 0.28, 1, 7), palmTrunk, kinds.palm, (t, d) => { d.position.set(t.x, t.base + t.h * 0.47, t.y); d.scale.set(1, t.h * 0.95, 1); d.rotation.set(0, 0, (t.v - 0.5) * 0.12); });
      if (kinds.palm.length) {
        const frond = new T.ConeGeometry(0.5, 1, 4); frond.translate(0, 0.5, 0);
        const fr = []; for (const t of kinds.palm) for (let k = 0; k < 7; k++) fr.push({ t, k });
        const im = new T.InstancedMesh(frond, crownMat, fr.length);
        fr.forEach(({ t, k }, i) => {
          dummy.position.set(t.x + (t.v - 0.5) * 0.12 * -t.h * 0.95, t.base + t.h * 0.93, t.y);
          dummy.rotation.set(0, (k / 7) * Math.PI * 2 + t.v * 3, 1.25 + (k % 2) * 0.25, "YXZ");
          dummy.scale.set(t.r * 0.35, t.r * 1.05, t.r * 0.08 + 0.05);
          dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
          im.setColorAt(i, new T.Color(0x3f7a33).lerp(new T.Color(0x6c9a3e), t.v));
        });
        im.castShadow = true; grp.add(im);
      }
      // cactus: column + arm
      // magnolia: short trunk, dense dark glossy dome, big white blossoms
      if (kinds.magnolia.length) {
        const mag = kinds.magnolia;
        make(new T.CylinderGeometry(0.18, 0.3, 1, 6), trunkMat, mag, (t, d) => { d.position.set(t.x, t.base + t.h * 0.22, t.y); d.scale.set(t.r * 0.45, t.h * 0.44, t.r * 0.45); d.rotation.set(0, 0, 0); });
        const magMat = this.swayMat(new T.MeshLambertMaterial({ color: 0x1d3a1e }));
        const dome = new T.InstancedMesh(new T.IcosahedronGeometry(1, 2), magMat, mag.length);
        mag.forEach((t, i) => { dummy.position.set(t.x, t.base + t.h * 0.65, t.y); dummy.scale.set(t.r, t.h * 0.385, t.r); dummy.rotation.set(0, t.v * 6, 0); dummy.updateMatrix(); dome.setMatrixAt(i, dummy.matrix); });
        dome.castShadow = true; grp.add(dome);
        const blooms = []; const br = U.mulberry32(17);
        for (const t of mag) for (let k = 0; k < 26; k++) { const a = br() * Math.PI * 2, e = (br() - 0.15) * 1.2; blooms.push({ x: t.x + Math.cos(a) * Math.cos(e) * t.r * 1.0, y: t.y + Math.sin(a) * Math.cos(e) * t.r * 1.0, z: t.base + t.h * 0.65 + Math.sin(e) * t.h * 0.385 }); }
        const bl = new T.InstancedMesh(new T.IcosahedronGeometry(0.32, 0), new T.MeshLambertMaterial({ color: 0xfdfbf2 }), blooms.length);
        blooms.forEach((b, i) => { dummy.position.set(b.x, b.z, b.y); dummy.scale.setScalar(1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); bl.setMatrixAt(i, dummy.matrix); });
        grp.add(bl);
      }
      make(new T.CylinderGeometry(0.3, 0.34, 1, 8), crownMat, kinds.cactus, (t, d) => { d.position.set(t.x, t.base + t.h / 2, t.y); d.scale.set(t.r * 0.9, t.h, t.r * 0.9); d.rotation.set(0, 0, 0); });
      make(new T.CylinderGeometry(0.22, 0.24, 1, 6), crownMat, kinds.cactus, (t, d) => { d.position.set(t.x + t.r * 0.45, t.base + t.h * 0.6, t.y); d.scale.set(t.r * 0.8, t.h * 0.45, t.r * 0.8); d.rotation.set(0, 0, 0.0); });
    },

    /**
     * Foliage and grass blades (instanced). Vertex: wind sway with a per-tree phase plus a small, fast leaf flutter
     * that differs leaf to leaf. Fragment (v33): depth inside the canopy (leaves facing down / inward are darker),
     * colour variation across each crown, and light through the leaves when you look toward the sun.
     */
    swayMat(mat, opts) {
      const grassLit = !!(opts && opts.grass);
      this.swayU = this.swayU || { uTime: { value: 0 }, uSway: { value: 0 }, uDir: { value: new T.Vector2(1, 0) }, uSunDir: { value: new T.Vector3(0.4, 0.6, 0.3).normalize() }, uSunCol: { value: new T.Color(1, 0.95, 0.85) } };
      const U2 = this.swayU, P = this.patchTex;
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, U2, { uLeafVar: { value: this.patchTex || P }, uCam: this.camU() });
        sh.vertexShader = "uniform float uTime; uniform float uSway; uniform vec2 uDir; varying vec3 vFW; varying vec3 vFN;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            float hgt = clamp(position.y + 0.5, 0.0, 1.5);
            float ph = uTime * 1.6 + ip.x * 0.21 + ip.z * 0.17;
            float sw = uSway * hgt * (0.6 + 0.4 * sin(ph)) * (0.85 + 0.15 * sin(ph * 2.7));
            transformed.x += uDir.x * sw; transformed.z += uDir.y * sw;
            // leaf flutter: tiny, quick, different for every vertex (never in sync across a tree)
            float fl = sin(uTime * 7.3 + dot(position, vec3(13.1, 7.7, 11.3)) + ip.x) * (0.012 + uSway * 0.35) * hgt;
            transformed += normal * fl;
          #endif`).replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
          vec4 fwp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            fwp = instanceMatrix * fwp;
          #endif
          vFW = (modelMatrix * fwp).xyz;
          #ifdef USE_INSTANCING
            vFN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
          #else
            vFN = normalize(mat3(modelMatrix) * objectNormal);
          #endif`);
        sh.fragmentShader = "uniform sampler2D uLeafVar; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uCam; varying vec3 vFW; varying vec3 vFN;\n" + sh.fragmentShader
          .replace("#include <color_fragment>", `#include <color_fragment>
          {
            float lv = texture2D(uLeafVar, vFW.xz * 0.21 + vFW.y * 0.13).r * 2.0;         // patches of lighter and darker leaves
            float depth = mix(0.76, 1.08, smoothstep(-0.8, 0.8, vFN.y));                  // undersides and the inside of the crown sit in shade
            diffuseColor.rgb *= depth * mix(0.86, 1.14, smoothstep(0.75, 1.25, lv)) * vec3(1.0, 1.0 + 0.04 * (lv - 1.0), 1.0);
          }`)
          .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          {
            vec3 toCam = normalize(uCam - vFW);
            float back = pow(max(dot(-toCam, uSunDir), 0.0), 3.0);                           // sun behind the leaves, toward the viewer
            float thin = 0.55 + 0.45 * (1.0 - abs(vFN.y));
            totalEmissiveRadiance += diffuseColor.rgb * uSunCol * back * thin * 0.55;
          }`);
        // v35: grass blades are lit by the turf's up-facing normal from BOTH sides. Three flips the normal on a
        // double-sided back face, which pointed it into the ground and drew every blade seen from behind black.
        if (grassLit) sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal = normal * faceDirection;\n#endif");
      };
      if (grassLit) mat.customProgramCacheKey = () => "swayGrass35";
      return mat;
    },

    gfx: { quality: "standard", shadows: "auto", grass: "auto", res: "auto", tod: "afternoon" },
    hiQ() { return this.quality === "high" || this.quality === "ultra"; },
    /** Graphics preset (Low / Medium / High / Ultra) plus individual overrides. */
    setQuality(q) { this.setGraphics({ quality: ["low", "standard", "high", "ultra"].includes(q) ? q : "standard" }); },
    setGraphics(o) {
      Object.assign(this.gfx, o || {});
      const G = this.gfx, q = (this.quality = G.quality), r = this.renderer;
      const shadow = G.shadows !== "auto" ? G.shadows : { low: "off", standard: "medium", high: "high", ultra: "ultra" }[q];
      r.shadowMap.enabled = shadow !== "off";
      const ms = { medium: 1024, high: 2048, ultra: 4096 }[shadow] || 1024;
      if (this.sun.shadow.mapSize.x !== ms) { this.sun.shadow.mapSize.set(ms, ms); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
      const sc = this.sun.shadow.camera, ext = shadow === "ultra" ? 55 : 40; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix();
      const res = G.res !== "auto" ? +G.res : { low: 0.75, standard: 1, high: 1, ultra: 1.5 }[q];
      this.baseRes = Math.min(q === "ultra" ? 2 : 1.6, (window.devicePixelRatio || 1) * res); this.dynRes = this.dynRes || 1;
      r.setPixelRatio(this.baseRes * this.dynRes);
      this.grassDensity = G.grass !== "auto" ? { off: 0, normal: 1, dense: 1.8 }[G.grass] : { low: 0, standard: 1, high: 1.4, ultra: 2 }[q];
      this.scene.traverse((m) => { if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((mm) => (mm.needsUpdate = true)); });
      this.setTimeOfDay(G.tod);
    },
    /**
     * Dynamic resolution: when frames run slow for a couple of seconds the render scale drops a step
     * (to 60% at most), and it climbs back when there's headroom. Keeps play smooth on laptops.
     */
    perfTick(dt) {
      if (this.gfx.res !== "auto") return;
      this._ft = this._ft == null ? dt : this._ft * 0.95 + dt * 0.05;
      this._pt = (this._pt || 0) + dt; if (this._pt < 2) return; this._pt = 0;
      const old = this.dynRes || 1;
      const floor = this.dynFloor || 0.6;   // phones/tablets may drop to 50% before the frame rate suffers
      if (this._ft > 0.024 && old > floor) this.dynRes = Math.max(floor, old - 0.1);
      else if (this._ft < 0.0135 && old < 1) this.dynRes = Math.min(1, old + 0.05);
      if (this.dynRes !== old) this.renderer.setPixelRatio((this.baseRes || 1) * this.dynRes);
    },
    /**
     * v30 lighting: the time of day is a clock. Keyframes describe the sun (elevation/azimuth, colour, strength),
     * sky, haze distance, fill light and a dew factor; any hour between them is interpolated, so the sun can move
     * during a round (Game.loadHole advances it a little each hole) and shadows swing and lengthen with it.
     */
    TOD_LIST: [
      ["morning", { name: "Early morning", desc: "Golden light, long shadows, dew", h: 7.2 }],
      ["midday", { name: "Midday", desc: "High sun, crisp and bright", h: 12.8 }],
      ["afternoon", { name: "Afternoon", desc: "Warm, deeper shadows", h: 15.6 }],
      ["golden", { name: "Golden hour", desc: "Low orange sun", h: 18.35 }],
      ["evening", { name: "Evening", desc: "Fading light, cool shadows", h: 19.55 }],
    ],
    TOD_LEGACY: { midmorning: 9.6, late: 17.4, sunset: 18.35 },
    todKey(k) { return ({ midmorning: "morning", late: "afternoon", sunset: "golden" })[k] || (this.TOD_LIST.some(([x]) => x === k) ? k : "afternoon"); },
    hourFor(k) { const e = this.TOD_LIST.find(([x]) => x === k); return e ? e[1].h : this.TOD_LEGACY[k] ?? 15.6; },
    TOD_KEYS: [
      //   hour  elev  azim   sun       str    sky top   horizon   haze      fill sky  fill gnd  fill  exp   fogN  fogF  dew  cloud
      [6.6,  3,   92,  0xff9a55, 0.5,  0x4a5f8a, 0xf0b48a, 0xd9b9a6, 0xb9c4dc, 0x3a4636, 0.46, 1.16, 110, 1050, 1.0, 0xffc8a8],
      [7.2,  9,   102, 0xffb46e, 0.86, 0x6694cf, 0xf5cfa4, 0xead2b8, 0xc6d2e6, 0x475a3b, 0.48, 1.07, 170, 1250, 0.85, 0xffe6cc],
      [9.6,  33,  126, 0xffecd0, 0.9,  0x5592d8, 0xd5e5f1, 0xd3e3ef, 0xdfeaf5, 0x4a5f40, 0.6,  0.97, 260, 1550, 0.3, 0xffffff],
      [12.8, 64,  178, 0xfff7ec, 1.0,  0x3d85dc, 0xc4ddf2, 0xc8ddf0, 0xe4eef8, 0x4b6142, 0.62, 0.94, 340, 1750, 0.0, 0xffffff],
      [15.6, 38,  228, 0xffe9c8, 0.94, 0x4b8ad4, 0xd5e1ec, 0xd5e0ea, 0xe1e6ee, 0x4d5c3c, 0.58, 0.98, 300, 1600, 0.0, 0xfffaf0],
      [17.4, 18,  250, 0xffcf96, 0.88, 0x5585c8, 0xeed8bc, 0xe6d8c2, 0xe0dcd6, 0x4e583a, 0.55, 1.04, 260, 1450, 0.0, 0xfff0dc],
      [18.35, 7,  261, 0xff9a4e, 0.9,  0x46679f, 0xf4a468, 0xe8b08a, 0xdac0ae, 0x4a4834, 0.54, 1.16, 220, 1300, 0.0, 0xffd2a6],
      [19.55, 1.5, 273, 0xff7a58, 0.34, 0x283a63, 0xc8806e, 0x907f92, 0x8e9fc6, 0x2f3732, 0.6,  1.3,  160, 1000, 0.15, 0xc79aa0],
      [20.3, -2,  282, 0xff6a5a, 0.08, 0x18223f, 0x6c5a6e, 0x4c4a5e, 0x6e7ca6, 0x232a28, 0.62, 1.45, 120, 800,  0.2, 0x7a6a80],
    ],
    setTimeOfDay(key) {
      if (!key) return;
      this.gfx.tod = key;
      this.setHour(this.hourFor(key));
    },
    setHour(hour) {
      const K = this.TOD_KEYS, h = U.clamp(hour, K[0][0], K[K.length - 1][0]);
      let i = 0; while (i < K.length - 2 && h > K[i + 1][0]) i++;
      const a = K[i], b = K[i + 1], t = U.clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
      const L = (k) => a[k] + (b[k] - a[k]) * t, C = (k) => new T.Color(a[k]).lerp(new T.Color(b[k]), t).getHex();
      const P = { el: L(1), az: L(2), sun: C(3), si: L(4), top: C(5), hor: C(6), fog: C(7), hs: C(8), hg: C(9), hi: L(10), exp: L(11), near: L(12), far: L(13), dew: L(14), cloud: C(15) };
      this.hour = h;
      const el = (Math.max(P.el, 0.5) * Math.PI) / 180, az = (P.az * Math.PI) / 180;
      this.sunOffset = new T.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).multiplyScalar(150);
      this.sun.color.set(P.sun); this.sun.intensity = P.si;
      this.hemi.color.set(P.hs); this.hemi.groundColor.set(P.hg); this.hemi.intensity = P.hi;
      const u = this.sky.material.uniforms; u.top.value.set(P.top); u.horizon.value.set(P.hor);
      u.sunDir.value.copy(this.sunOffset).normalize(); u.sunCol.value.set(P.sun); u.cloudCol.value.set(P.cloud);
      this.scene.fog.color.set(P.fog); this.fogBase = P.fog;
      this.renderer.toneMappingExposure = P.exp;
      if (this.turfU) this.turfU.uDew.value = P.dew;
      this.todP = P;
      this.applyWeatherLook();
    },
    /** v32: point the sun along a world yaw (radians, in the x/z plane) at the current hour's elevation (the opening scene's lighting). */
    setSunAzimuth(yaw) {
      const P = this.todP; if (!P) return;
      const el = (Math.max(P.el, 0.5) * Math.PI) / 180;
      this.sunOffset = new T.Vector3(Math.cos(el) * Math.cos(yaw), Math.sin(el), Math.cos(el) * Math.sin(yaw)).multiplyScalar(150);
      this.sky.material.uniforms.sunDir.value.copy(this.sunOffset).normalize();
    },
    /** Weather on top of the time of day: greyer skies, flatter light, closer haze, rain. */
    setWeather(key) { this.weatherKey = key || "clear"; this.applyWeatherLook(); },
    applyWeatherLook() {
      const P = this.todP; if (!P) return;
      const W = { clear: null,
        overcast: { sun: 0.45, hemi: 1.3, top: 0x98a1aa, hor: 0xc4c9ce, k: 0.88, near: 180, far: 1100, exp: 0.95, rain: 0 },
        rain:     { sun: 0.28, hemi: 1.15, top: 0x6f7982, hor: 0x9fa7ae, k: 0.8, near: 110, far: 650, exp: 0.86, rain: 1 },
        holy:     { sun: 0.1, hemi: 0.9, top: 0x434a51, hor: 0x666e75, k: 0.92, near: 12, far: 190, exp: 0.78, rain: 2 } }[this.weatherKey || "clear"];
      const u = this.sky.material.uniforms, top = new T.Color(P.top), hor = new T.Color(P.hor), fog = new T.Color(P.fog);
      let si = P.si, hi = P.hi, near = P.near || 300, far = P.far || 1500, exp = P.exp;
      if (W) { top.lerp(new T.Color(W.top), W.k); hor.lerp(new T.Color(W.hor), W.k); fog.lerp(new T.Color(W.hor), W.k); si *= W.sun; hi *= W.hemi; near = Math.min(near, W.near); far = Math.min(far, W.far); exp *= W.exp; }
      u.cover.value = W ? (W.rain >= 2 ? 0.95 : W.rain ? 0.85 : 0.75) : 0.32;
      u.cloudCol.value.set(P.cloud || 0xffffff); if (W) u.cloudCol.value.lerp(new T.Color(W.hor), 0.7);
      if (this.waterMats) for (const m of this.waterMats) if (m.userData.sky) m.userData.sky.copy(top.clone().lerp(hor, 0.45)).lerp(new T.Color(P.sun), 0.12);
      u.top.value.copy(top); u.horizon.value.copy(hor);
      this.sun.intensity = si; this.hemi.intensity = hi;
      if (this.turfU && this.turfU.uSunK) this.turfU.uSunK.value = U.clamp(si / 0.9, 0.15, 1);   // overcast / dusk: flatter turf, softer stripes
      this.scene.fog.color.copy(fog); this.scene.fog.near = near; this.scene.fog.far = far; this.fogNow = fog.getHex();
      this.renderer.toneMappingExposure = exp;
      this.sky.material.uniforms.horizon && (this.sky.visible = !W || W.rain < 2);   // in a downpour the fog is the sky
      this.renderer.setClearColor(fog);
      this.buildEnv({ ...P, top: top.getHex(), hor: hor.getHex() });
      this.setRain(W ? W.rain : 0);
      if (Golf.Audio && Golf.Audio.rain) Golf.Audio.rain(W ? W.rain : 0);
    },
    /** Falling rain: streaks in a box that follows the camera, slanted by the wind. */
    setRain(level) {
      this.rainLevel = level;
      if (this.rain) { this.scene.remove(this.rain); this.rain.geometry.dispose(); this.rain = null; }
      if (!level) return;
      const N = level > 1 ? 9000 : 3500, pos = new Float32Array(N * 6), r = U.mulberry32(3);
      for (let i = 0; i < N; i++) { const x = (r() - 0.5) * 70, y = r() * 36, z = (r() - 0.5) * 70; pos.set([x, y, z, x, y - 0.5, z], i * 6); }
      const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.BufferAttribute(pos, 3));
      const m = new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xc8d2dc, transparent: true, opacity: level > 1 ? 0.5 : 0.35, fog: false }));
      m.frustumCulled = false; this.rain = m; this.scene.add(m);
    },
    updateRain(dt) {
      if (!this.rain) return;
      const cam = Golf.Camera && Golf.Camera.camera; if (!cam) return;
      const w = Golf.Env.windAt ? Golf.Env.windAt(5, this.time || 0) : { x: 0, y: 0 };
      const fall = this.rainLevel > 1 ? 16 : 11, a = this.rain.geometry.attributes.position, p = a.array;
      const sx = w.x * 0.9 * dt, sz = -w.y * 0.9 * dt, slx = w.x * 0.03, slz = -w.y * 0.03;
      for (let i = 0; i < p.length; i += 6) {
        p[i + 1] -= fall * dt; p[i] += sx; p[i + 2] += sz;
        if (p[i + 1] < -2) { p[i + 1] += 36; }
        if (p[i] > 35) p[i] -= 70; else if (p[i] < -35) p[i] += 70;
        if (p[i + 2] > 35) p[i + 2] -= 70; else if (p[i + 2] < -35) p[i + 2] += 70;
        p[i + 3] = p[i] - slx; p[i + 4] = p[i + 1] - (this.rainLevel > 1 ? 0.7 : 0.5); p[i + 5] = p[i + 2] - slz;
      }
      a.needsUpdate = true;
      this.rain.position.set(cam.position.x, cam.position.y - 18, cam.position.z);
    },
    /** A splash where the ball lands on wet turf. */
    wetSplash(x, y, z) {
      const N = 14, pos = new Float32Array(N * 3), vel = [];
      for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; pos.set([x, z + 0.03, y], i * 3); vel.push(new T.Vector3(Math.cos(a) * (0.8 + Math.random()), 1.5 + Math.random() * 1.5, Math.sin(a) * (0.8 + Math.random()))); }
      const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.BufferAttribute(pos, 3));
      const pts = new T.Points(geo, new T.PointsMaterial({ color: 0xdfe8ef, size: 0.06, transparent: true, opacity: 0.85 }));
      this.scene.add(pts); (this.splashes = this.splashes || []).push({ pts, vel, t: 0 });
    },
    updateSplashes(dt) {
      if (!this.splashes) return;
      this.splashes = this.splashes.filter((s) => {
        s.t += dt; const p = s.pts.geometry.attributes.position.array;
        for (let i = 0; i < s.vel.length; i++) { s.vel[i].y -= 9.8 * 1.09 * dt; p[i * 3] += s.vel[i].x * dt; p[i * 3 + 1] += s.vel[i].y * dt; p[i * 3 + 2] += s.vel[i].z * dt; }
        s.pts.geometry.attributes.position.needsUpdate = true; s.pts.material.opacity = Math.max(0, 0.85 * (1 - s.t / 0.6));
        if (s.t > 0.6) { this.scene.remove(s.pts); s.pts.geometry.dispose(); s.pts.material.dispose(); return false; }
        return true;
      });
    },
    /** Image-based reflections (water, clubs, ball) from a sky + treeline panorama matching the time of day. */
    buildEnv(P) {
      // v31: the reflection environment is regenerated only when the sky colours really change (it used to be rebuilt
      // two or three times on every hole load)
      const key = [P.top, P.hor].map((v) => new T.Color(v).getHexString().replace(/(.)./g, "$1")).join("");
      if (this._envKey === key && this.envRT) return;
      this._envKey = key;
      const c = document.createElement("canvas"); c.width = 256; c.height = 128;
      const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 128);
      const hex = (n) => "#" + new T.Color(n).getHexString();
      gr.addColorStop(0, hex(P.top)); gr.addColorStop(0.47, hex(P.hor)); gr.addColorStop(0.5, "#3b5233"); gr.addColorStop(1, "#2f4a2a");
      g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
      const r = U.mulberry32(5); g.fillStyle = "#24381f";
      for (let x = 0; x < 256; x += 3) { const h = 6 + r() * 10; g.fillRect(x, 64 - h, 4, h); }     // tree line
      const t = new T.CanvasTexture(c); t.mapping = T.EquirectangularReflectionMapping;
      if (!this.pmrem) this.pmrem = new T.PMREMGenerator(this.renderer);
      const rt = this.pmrem.fromEquirectangular(t); t.dispose();
      if (this.envRT) this.envRT.dispose();
      this.envRT = rt; this.scene.environment = rt.texture;
    },

    /** Gallery behind ropes: bodies + heads (instanced), rope line, grandstand blocks. */
    addCrowd(grp, H) {
      this.crowdMesh = null; this.crowdHeads = null; this.crowdPooled = null; this.crowdData = null; this.crowdParts = null; this.holeRef = H;
      const C = H.crowd || [];
      if (!C.length) return;
      // low-poly people: legs (trousers/shorts), torso + shoulders (shirt), arms, head, and either hair or a cap.
      // Each part is one InstancedMesh; standing fans along the ropes, seated fans in the stands.
      const shirts = [0xffffff, 0x1d4fa0, 0xd8d8d8, 0xe2c64a, 0x2d6b3a, 0xc23b3b, 0x7fb3e6, 0xf2a8c0, 0x333333, 0x9fd18b, 0xf4f1e8, 0x23395b, 0xe07a3c];
      const pants = [0x2b2f38, 0xc9b994, 0x44506a, 0x6b6b6b, 0x1f2a3a, 0xe8e2d0, 0x3d4a35];
      const skins = [0xf1d3bd, 0xe6bf9f, 0xd2a07b, 0xb07c58, 0x8a5c3c, 0x5e3d28];
      const hairs = [0x2a1c12, 0x4a3020, 0x6b4a2b, 0xb08a52, 0x1a1a1a, 0x8c8c8c, 0xd8c39a];
      const caps = [0xffffff, 0x1d4fa0, 0x111111, 0xc23b3b, 0x2d6b3a, 0xe2c64a, 0xd9d2c0];
      const lam = () => new T.MeshLambertMaterial({ color: 0xffffff });
      const legG = new T.CylinderGeometry(0.15, 0.12, 1, 7); legG.translate(0, 0.5, 0);
      const torsoG = new T.CylinderGeometry(0.21, 0.17, 1, 8); torsoG.translate(0, 0.5, 0);
      const armG = new T.BoxGeometry(0.58, 1, 0.13); armG.translate(0, 0.5, 0);
      const headG = new T.SphereGeometry(0.105, 7, 5);
      const hairG = new T.SphereGeometry(0.112, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.55);
      const capG = new T.CylinderGeometry(0.115, 0.118, 0.07, 7); const brim = new T.BoxGeometry(0.17, 0.012, 0.12); brim.translate(0, -0.03, 0.12);
      const capM = new T.InstancedMesh(mergeTwo(capG, brim), lam(), C.length);
      const mk = (g) => new T.InstancedMesh(g, lam(), C.length);
      const parts = { legs: mk(legG), torso: mk(torsoG), arms: mk(armG), head: mk(headG), hair: mk(hairG), cap: capM };
      this.crowdData = C; this.crowdParts = parts;
      C.forEach((p, i) => {
        const v = p.v;
        const shirt = new T.Color(shirts[Math.floor(v * 997) % shirts.length]);
        parts.torso.setColorAt(i, shirt); parts.arms.setColorAt(i, shirt.clone().multiplyScalar(0.92));
        parts.legs.setColorAt(i, new T.Color(pants[Math.floor(v * 613) % pants.length]));
        parts.head.setColorAt(i, new T.Color(skins[Math.floor(v * 131) % skins.length]));
        parts.hair.setColorAt(i, new T.Color(hairs[Math.floor(v * 271) % hairs.length]));
        parts.cap.setColorAt(i, new T.Color(caps[Math.floor(v * 389) % caps.length]));
        this.setSpectator(i);
      });
      parts.torso.castShadow = true; parts.legs.castShadow = true;
      for (const [k, m] of Object.entries(parts)) { m.userData.crowdPart = k; m.userData.maxD = { hair: 140, cap: 140, arms: 190, head: 280, legs: 340, torso: 360 }[k]; grp.add(m); }   // small parts fade out first
      this.crowdMesh = parts.torso; this.crowdHeads = parts.head;
      // ropes in front of the first row
      const ropePts = [];
      for (const side of [-1, 1]) {
        let prev = null;
        for (let s2 = H.total * 0.4; s2 < H.total + 4; s2 += 3) {
          const c0 = H.at(s2), n0 = H.nrm(s2), off = side * (H.w / 2 + H.roughW + 4);
          const x = c0.x + n0.x * off, y = c0.y + n0.y * off, sf = H.surfaceAt(x, y);
          const p = (sf === "deep" || sf === "oob") ? V(x, y, H.heightAt(x, y) + 0.7) : null;
          if (p && prev) ropePts.push(prev, p);
          prev = p;
        }
      }
      if (ropePts.length) grp.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(ropePts), new T.LineBasicMaterial({ color: 0xf5f5f5 })));
      this.standGrp = new T.Group(); grp.add(this.standGrp); this.standHole = H; this.standModels = !!(Golf.Models && Golf.Models.ready);
      this.addStands(this.standGrp, H);
    },

    /** A ball finished in the gallery: the nearest fans gather round in a horseshoe, leaving a clear lane
     *  from the ball toward the target (and room for the golfer). Anyone standing in that lane steps aside.
     *  The hole's crowd data moves with them so the physics matches what you see. */
    poolCrowd(ball, target, huddle) {
      this.unpoolCrowd();
      const C = this.crowdData; if (!this.crowdMesh || !C || !ball) return false;
      const tgt = target || ball, aim = Math.atan2(tgt.y - ball.y, tgt.x - ball.x);
      const ux = Math.cos(aim), uy = Math.sin(aim);
      const inLane = (x, y) => { const dx = x - ball.x, dy = y - ball.y, al = dx * ux + dy * uy, ac = Math.abs(-dx * uy + dy * ux); return al > -2 && al < 45 && ac < 3 + al * 0.12; };
      const near = C.map((p, i) => ({ i, d: Math.hypot(p.x - ball.x, p.y - ball.y) })).filter((o) => o.d < 22 && !C[o.i].seat).sort((a, b) => a.d - b.d);
      if (huddle && near.length < 4) huddle = false;
      const ring = huddle ? near.slice(0, 26) : [], ringSet = new Set(ring.map((o) => o.i));
      const tooClose = huddle ? [] : near.filter((o) => o.d < 7).map((o) => o.i);
      // also clear anyone further out who stands in the lane
      const lane = C.map((p, i) => i).filter((i) => !ringSet.has(i) && !C[i].seat && inLane(C[i].x, C[i].y));
      const saved = [];
      const moveTo = (i, x, y) => {
        const p = C[i]; saved.push([i, p.x, p.y, p.base, p.face]);
        p.x = x; p.y = y; p.base = this.holeHeight(x, y); p.face = Math.atan2(ball.x - x, ball.y - y);
        if (this.holeRef) this.holeRef._crowdMoves = (this.holeRef._crowdMoves || 0) + 1;
        this.setSpectator(i);
      };
      // horseshoe: from 55° to 305° around the aim line (the lane to the target stays open)
      ring.forEach((o, k) => {
        const a = aim + (55 + (250 * (k + 0.5)) / ring.length) * Math.PI / 180, r = 4 + (k % 3) * 0.9;
        moveTo(o.i, ball.x + Math.cos(a) * r, ball.y + Math.sin(a) * r);
      });
      // no huddle: anyone right on top of the ball steps back to a respectful 8 yards
      tooClose.forEach((i) => { const p = C[i], a = Math.atan2(p.y - ball.y, p.x - ball.x); moveTo(i, ball.x + Math.cos(a) * 8, ball.y + Math.sin(a) * 8); });
      lane.forEach((i) => {
        if (ringSet.has(i) || tooClose.includes(i)) return;
        const p = C[i], dx = p.x - ball.x, dy = p.y - ball.y, ac = -dx * uy + dy * ux, al = dx * ux + dy * uy;
        const side = ac >= 0 ? 1 : -1, push = 3.5 + al * 0.12 + 0.8;
        moveTo(i, ball.x + ux * al - uy * side * push, ball.y + uy * al + ux * side * push);
      });
      this.crowdDirty();
      this.crowdPooled = saved;
      return true;
    },
    setSpectator(i) {
      const p = this.crowdData[i], d = this._sd || (this._sd = new T.Object3D()), P = this.crowdParts; if (!P) return;
      const h = p.seat ? 1.75 : p.h, leg = p.seat ? 0.32 : h * 0.47, tor = h * 0.31, y0 = p.base;
      const hat = (p.v * 53) % 1 < 0.42;
      const put = (m, dy, sx, sy, sz, fwd = 0) => {
        d.position.set(p.x + Math.sin(p.face || 0) * fwd, y0 + dy, p.y + Math.cos(p.face || 0) * fwd);
        d.rotation.set(0, p.face || 0, 0); d.scale.set(sx, sy, sz); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      };
      put(P.legs, 0, 1.25, leg, 0.8, p.seat ? 0.12 : 0);
      put(P.torso, leg, 1, tor, 0.62);
      put(P.arms, leg + tor * 0.08, 1, tor * 0.86, 1);
      put(P.head, leg + tor + 0.13, 1, 1.1, 1);
      put(P.hair, leg + tor + 0.14, hat ? 0 : 1, hat ? 0 : 1, hat ? 0 : 1, -0.01);
      put(P.cap, leg + tor + 0.2, hat ? 1 : 0, hat ? 1 : 0, hat ? 1 : 0);
    },
    crowdDirty() { if (this.crowdParts) for (const m of Object.values(this.crowdParts)) m.instanceMatrix.needsUpdate = true; },
    unpoolCrowd() {
      if (!this.crowdPooled || !this.crowdMesh) return;
      for (let k = this.crowdPooled.length - 1; k >= 0; k--) { const [i, x, y, base, face] = this.crowdPooled[k]; const p = this.crowdData[i]; p.x = x; p.y = y; p.base = base; p.face = face; this.setSpectator(i); }
      if (this.holeRef) this.holeRef._crowdMoves = (this.holeRef._crowdMoves || 0) + 1;
      this.crowdDirty();
      this.crowdPooled = null;
    },

    /** Fescue (3-4 ft wispy grass) and brush in the native areas past the rough, on every course. */
    addFescue(grp, H, th) {
      const r = U.mulberry32((H.index || 0) * 29 + 3), hi = this.hiQ();
      const fes = th.fescue || { color: "#a9a86a", color2: "#6f8a45" };
      const pts = [], brush = [];
      const n = Math.round((hi ? 7000 : 3200) * (fes.density ?? 1)), inner = H.w / 2 + H.roughW + 2, outer = inner + H.deepW + 22;
      for (let k = 0; k < n * 4 && pts.length < n; k++) {
        const s2 = -15 + r() * (H.total + 40), c0 = H.at(U.clamp(s2, 0, H.total)), n0 = H.nrm(U.clamp(s2, 0, H.total));
        const off = (r() < 0.5 ? -1 : 1) * (inner + r() * (outer - inner));
        const x = c0.x + n0.x * off, y = c0.y + n0.y * off, sf = H.surfaceAt(x, y);
        if ((sf !== "deep" && sf !== "oob") || Math.hypot(x - H.green.x, y - H.green.y) < H.green.r + 12 || Math.hypot(x, y) < 14) continue;
        // clumps: fescue gathers in drifts
        const clump = 1 + Math.floor(r() * 4);
        for (let c = 0; c < clump; c++) { const xx = x + (r() - 0.5) * 2.2, yy = y + (r() - 0.5) * 2.2; pts.push({ x: xx, y: yy, z: this.holeHeight(xx, yy), h: 1.0 + r() * 0.35, v: r() }); }
        if (r() < 0.06) brush.push({ x: x + (r() - 0.5) * 4, y: y + (r() - 0.5) * 4, s: 0.8 + r() * 1.4, v: r() });
      }
      if (pts.length) {
        // soft drifts: crossed cards carrying a painted swathe of fine strands and seed heads (no "hairy" spikes)
        if (!this.fescueTex) {
          const W = 256, Hh = 256, cv = document.createElement("canvas"); cv.width = W; cv.height = Hh;
          const g2 = cv.getContext("2d"), rr = U.mulberry32(41);
          // a wispy drift: no solid fill. Each strand is a tapered blade (thick at the root, fine at the tip),
          // denser in the middle of the card so the silhouette is a soft mound, never a rectangle
          const pal = [[214, 196, 130], [196, 178, 112], [176, 164, 100], [226, 210, 150], [150, 152, 92], [236, 222, 172], [120, 128, 74]];
          const blade = (x0, top, bend, w, col, a) => {
            g2.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${a})`;
            const tx = x0 + bend, mx = x0 + bend * 0.35, my = (Hh + top) / 2;
            g2.beginPath(); g2.moveTo(x0 - w, Hh); g2.quadraticCurveTo(mx - w * 0.6, my, tx, top); g2.quadraticCurveTo(mx + w * 0.6, my, x0 + w, Hh); g2.closePath(); g2.fill();
          };
          for (let k = 0; k < 1500; k++) {
            const u = U.clamp(0.5 + (rr() + rr() + rr() - 1.5) * 0.42, 0.02, 0.98), x0 = u * W;
            const mid = 1 - Math.abs(u - 0.5) * 1.7;                                   // taller in the middle of the drift
            const top = Hh * (1 - (0.25 + 0.7 * mid) * (0.55 + rr() * 0.45)), bend = (rr() - 0.5) * 60;
            const p = pal[Math.floor(rr() * pal.length)], low = k < 500;
            blade(x0, low ? Hh - (Hh - top) * 0.45 : top, bend * (low ? 0.5 : 1), low ? 2.6 + rr() * 2 : 1.3 + rr() * 1.6, low ? [p[0] * 0.9, p[1] * 0.92, p[2] * 0.78] : p, 0.75 + rr() * 0.25);
            if (!low && rr() < 0.4) {   // seed heads: little golden plumes
              g2.fillStyle = `rgba(${Math.min(255, p[0] + 24)},${Math.min(255, p[1] + 18)},${p[2] + 6},0.95)`;
              g2.beginPath(); g2.ellipse(x0 + bend, top + 3, 1.8, 5 + rr() * 5, bend * 0.015, 0, 7); g2.fill();
            }
          }
          const t = new T.CanvasTexture(cv); t.anisotropy = this.maxAniso || 4; this.fescueTex = t;
        }
        const geo = new T.BufferGeometry(), pos = [], uv = [], idx = [];
        for (let q = 0; q < 3; q++) {   // three crossed cards, 2.4 yd wide x 1 yd (3 ft) tall (texture is a soft mound)
          const a = (q / 3) * Math.PI, cx = Math.cos(a) * 1.2, cz = Math.sin(a) * 1.2, o = pos.length / 3;
          pos.push(-cx, 0, -cz, cx, 0, cz, cx, 1, cz, -cx, 1, -cz); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 2, o + 1, o, o + 3, o + 2);   // both windings, normals up: lit the same from either side
        }
        geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
        geo.setAttribute("normal", new T.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [0, 1, 0]), 3));
        const mat = this.swayMat(new T.MeshLambertMaterial({ map: this.fescueTex, alphaTest: 0.4, side: T.FrontSide, color: 0xffffff }));
        const keep = pts.filter((p, i) => i % 3 === 0);    // fewer, broader drifts
        const im = new T.InstancedMesh(geo, mat, keep.length);
        const d = new T.Object3D(), c1 = new T.Color(fes.color), c2 = new T.Color(fes.color2), wh = new T.Color(0xffffff);
        keep.forEach((p, i) => {
          d.position.set(p.x, p.z - 0.06, p.y); const sc = 0.8 + p.v * 0.6; d.scale.set(sc * (0.9 + p.v * 0.5), p.h * (0.85 + p.v * 0.3), sc);
          d.rotation.set(0, p.v * 6.28, 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
          im.setColorAt(i, wh.clone().lerp(c1.clone().lerp(c2, p.v), 0.35));
        });
        im.receiveShadow = true; im.userData.maxD = 260; grp.add(im);
      }
      if (brush.length) {
        const g = new T.IcosahedronGeometry(1, 1);
        const im = new T.InstancedMesh(g, this.swayMat(new T.MeshLambertMaterial({ color: 0xffffff })), brush.length);
        const d = new T.Object3D(), c1 = new T.Color(th.shrub || "#3c5a2c"), c2 = new T.Color("#6b6a3a");
        im.userData.maxD = 320; brush.forEach((b, i) => { const z = this.holeHeight(b.x, b.y); d.position.set(b.x, z + b.s * 0.35, b.y); d.scale.set(b.s, b.s * 0.6, b.s * 0.9); d.rotation.set(0, b.v * 6, 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix); im.setColorAt(i, c1.clone().lerp(c2, b.v * 0.6)); });
        im.castShadow = true; grp.add(im);
      }
    },

    /** Long grass you can see: thick rough (Oakmont) / wispy fescue (links). theme.tufts = { color, density }. */
    /** Grass detail: a fine blade texture tiled in world space (strong close up, fading with distance)
     *  plus a broad patchy variation, multiplied over the painted course map. */
    /** Shared high-res sand texture: fine grain, soft rake furrows, a few footprints' worth of disturbance. */
    sandTexture() {
      if (this._sandTex) return this._sandTex;
      const N = 512, cv = document.createElement("canvas"); cv.width = cv.height = N; const g = cv.getContext("2d"), r = U.mulberry32(77);
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, N, N);
      // (v33: rake furrows are drawn by the sand shader now, following each bunker's outline; this is grain only)
      for (let k = 0; k < 26000; k++) { const v = r(); g.fillStyle = v < 0.45 ? `rgba(120,98,70,${0.08 + r() * 0.12})` : v < 0.9 ? `rgba(255,255,255,${0.18 + r() * 0.25})` : `rgba(70,60,50,${0.1 + r() * 0.1})`; g.fillRect(r() * N, r() * N, 1 + r() * 1.3, 1 + r() * 1.3); }
      for (let k = 0; k < 10; k++) { g.strokeStyle = `rgba(130,110,80,${0.06 + r() * 0.06})`; g.lineWidth = 6 + r() * 10; g.beginPath(); const x = r() * N, y = r() * N; g.moveTo(x, y); g.bezierCurveTo(x + r() * 80 - 40, y + r() * 80 - 40, x + r() * 120 - 60, y + r() * 120 - 60, x + r() * 160 - 80, y + r() * 160 - 80); g.stroke(); }
      const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = this.maxAniso || 4;
      return (this._sandTex = t);
    },
    /**
     * v33 sand: fine grain at two scales, raked furrows that run parallel to the bunker's edge (with a wobble, and a
     * different rake angle across the floor), tan/beige variation, and the furrows feed the lighting so they show up
     * in low sun and fade under cloud. Faces stay darker and coarser (vertex colour).
     */
    sandMat(mat) {
      const TU = this.turfU || (this.turfU = { uDew: { value: 0 } }); if (!TU.uSunK) TU.uSunK = { value: 1 };
      const tex = this.sandTexture(), P = this.patchTex || tex;
      mat.extensions = { derivatives: true };
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, { uGrain: { value: tex }, uPatchS: { value: P }, uSunK: TU.uSunK, uCam: this.camU() });
        sh.vertexShader = "attribute vec2 rake; varying vec2 vRake; varying vec3 vSW;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vRake = rake; vSW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
        sh.fragmentShader = "uniform sampler2D uGrain; uniform sampler2D uPatchS; uniform float uSunK; uniform vec3 uCam; varying vec2 vRake; varying vec3 vSW;\n" + sh.fragmentShader
          .replace("#include <map_fragment>", `
          float sd = length(vSW - uCam), sNear = 1.0 - smoothstep(18.0, 90.0, sd);
          vec3 g1 = texture2D(uGrain, vSW.xz * 0.9).rgb, g2 = texture2D(uGrain, vSW.xz * 3.7 + 0.3).rgb;
          float pv = texture2D(uPatchS, vSW.xz * 0.07).r * 2.0;
          // furrows: parallel to the edge for the first yard or so, then a straight rake across the floor
          float wob = (texture2D(uPatchS, vSW.xz * 0.6).r - 0.5) * 0.9;
          float edgeLines = vRake.x + wob * 0.25;
          vec2 rd = vec2(cos(vRake.y * 0.002 + 0.8), sin(vRake.y * 0.002 + 0.8));
          float floorLines = dot(vSW.xz, normalize(vec2(0.62, 0.78))) + wob * 0.35;
          float zone = smoothstep(0.9, 1.6, vRake.x);
          float ph = mix(edgeLines, floorLines, zone) * 6.2831 / 0.16;
          float furrow = mix(0.5, 0.5 + 0.5 * sin(ph), 1.0 - smoothstep(0.6, 1.6, fwidth(ph)));
          furrow = mix(furrow, 0.5, smoothstep(0.0, 0.18, abs(sin(ph * 0.071 + wob * 4.0)) - 0.82));   // the odd break in the rake
          vec4 sandTx = vec4(vec3(mix(1.0, g1.r * mix(1.0, g2.r * 1.1, sNear) * 1.04, 0.95)), 1.0);
          diffuseColor *= sandTx;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(mix(0.93, 1.06, smoothstep(0.7, 1.3, pv))) * vec3(1.0, 0.99, 0.965 + 0.05 * pv), 1.0);
          diffuseColor.rgb *= 1.0 - 0.15 * (1.0 - furrow) * sNear;
          float sandH = (furrow * 0.008 + (g2.r - 0.5) * 0.004) * sNear;`)
          .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          #ifdef TURF_HQ
          {
            vec3 vp = -vViewPosition, dpx = dFdx(vp), dpy = dFdy(vp);
            float dhx = dFdx(sandH), dhy = dFdy(sandH);
            vec3 R1 = cross(dpy, normal), R2 = cross(normal, dpx); float dt = dot(dpx, R1);
            normal = normalize(abs(dt) * normal - sign(dt) * (dhx * R1 + dhy * R2) * (0.35 + 0.65 * uSunK));
          }
          #endif`);
        if (this.hiQ()) sh.fragmentShader = "#define TURF_HQ\n" + sh.fragmentShader;
      };
      mat.customProgramCacheKey = () => "sand33" + (this.hiQ() ? "hq" : "");
      return mat;
    },
    /**
     * Bunkers as their own smooth meshes on top of the terrain: crisp curved edges (no texel stair-steps),
     * a fine raked-sand texture in world space, darker sand down the faces, a raised turf lip round the edge
     * that catches light on one side and shadows the sand on the other, and they take tree / golfer shadows.
     */
    buildBunkers(H, grp, th) {
      if (!H.bunkers || !H.bunkers.length) return;
      const OL = Golf.Course.outline, RINGS = 12, SEG = 96, tex = this.sandTexture();
      // polygon offset: the terrain's 0.5-yd patch mesh can sit a hair above the exact height the sand follows, and it used
      // to poke through and hide most of the sand (you saw painted terrain, not the bunker mesh)
      const sandMat = this.sandMat(new T.MeshLambertMaterial({ color: new T.Color(th.bunker).multiply(new T.Color(0.8, 0.76, 0.67)), map: tex, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
      const lipMat = new T.MeshLambertMaterial({ color: new T.Color(th.rough).multiplyScalar(0.92), vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      const sandCol = new T.Color(th.bunker), edgeCol = new T.Color(th.bunkerEdge || th.bunker);
      for (const bk of H.bunkers) {
        let edge = OL({ ...bk, rx: bk.rx + 0.08, ry: bk.ry + 0.08 }, SEG); if (edge.length !== SEG) { const e2 = []; for (let i = 0; i < SEG; i++) e2.push(edge[Math.floor(i * edge.length / SEG)]); edge = e2; }
        let cx = bk.sx ?? edge.reduce((a, p) => a + p.x, 0) / SEG, cy = bk.sy ?? edge.reduce((a, p) => a + p.y, 0) / SEG;
        // keep the sand inside what the game treats as bunker: where a bunker runs into a green / fringe / fairway,
        // pull the edge back so the outline never sits on top of the putting surface
        if (H.surfaceAt(cx, cy) !== "bunker") { const c0 = OL({ ...bk, rx: bk.rx * 0.2, ry: bk.ry * 0.2 }, 12).find((p) => H.surfaceAt(p.x, p.y) === "bunker"); if (c0) { cx = c0.x; cy = c0.y; } }
        const clipped = edge.map((p) => {
          if (H.surfaceAt(p.x, p.y) === "bunker") return { ...p, free: true };
          let lo = 0, hi = 1;   // binary search along centre -> edge for the last sand point
          for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2, x = cx + (p.x - cx) * m, y = cy + (p.y - cy) * m; if (H.surfaceAt(x, y) === "bunker") lo = m; else hi = m; }
          return { x: cx + (p.x - cx) * lo * 0.98, y: cy + (p.y - cy) * lo * 0.98, free: !["green", "fringe"].includes(H.surfaceAt(p.x, p.y)) };
        });
        edge = clipped;
        const pos = [], uv = [], col = [], idx = [], rk = [];
        let per = 0; const dist = edge.map((p) => Math.hypot(p.x - cx, p.y - cy)); for (let i = 0; i < SEG; i++) per += Math.hypot(edge[(i + 1) % SEG].x - edge[i].x, edge[(i + 1) % SEG].y - edge[i].y);
        const dMean = dist.reduce((a, b) => a + b, 0) / SEG, rkAng = (bk.x * 1.7 + bk.y * 0.9) % 3.1416;
        pos.push(cx, H.heightAt(cx, cy) + 0.008, cy); uv.push(cx / 9, cy / 9); col.push(1, 1, 1); rk.push(dMean, 0);
        for (let k = 1; k <= RINGS; k++) {
          const f = Math.pow(k / RINGS, 0.8);
          for (let i = 0; i < SEG; i++) {
            const x = cx + (edge[i].x - cx) * f, y = cy + (edge[i].y - cy) * f, h = H.heightAt(x, y);
            pos.push(x, h + 0.008 + (k === RINGS ? 0.012 : 0), y); uv.push(x / 9, y / 9);
            rk.push((1 - f) * dist[i], (i / SEG) * per);
            // faces get darker, coarser sand (and a hint of the edge colour); the floor stays bright
            const t = Math.max(0, (f - 0.62) / 0.38), s = 1 - t * 0.2;
            const cc = sandCol.clone().lerp(edgeCol, t * 0.55); col.push(cc.r / sandCol.r * s || s, cc.g / sandCol.g * s || s, cc.b / sandCol.b * s || s);
          }
        }
        const ring = (k) => (k === 0 ? 0 : 1 + (k - 1) * SEG);
        for (let i = 0; i < SEG; i++) { const j = (i + 1) % SEG; idx.push(0, ring(1) + j, ring(1) + i); }
        for (let k = 1; k < RINGS; k++) for (let i = 0; i < SEG; i++) {
          const j = (i + 1) % SEG, a = ring(k) + i, b = ring(k) + j, c2 = ring(k + 1) + i, d = ring(k + 1) + j;
          idx.push(a, b, c2, b, d, c2);
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
        geo.setAttribute("rake", new T.Float32BufferAttribute(rk, 2));
        geo.setIndex(idx); geo.computeVertexNormals();
        const m = new T.Mesh(geo, sandMat); m.receiveShadow = true; grp.add(m);
        // the grass lip: a narrow raised band just outside the sand
        const lp = [], lc = [], li = [], W2 = [0, 0.35, 0.9];
        for (let r2 = 0; r2 < W2.length; r2++) for (let i = 0; i < SEG; i++) {
          const ex = edge[i].x - cx, ey = edge[i].y - cy, L = Math.hypot(ex, ey) || 1, wk = (edge[i].free ? 1 : 0.15) * (0.75 + 0.5 * (0.5 + 0.5 * Math.sin(i * 0.71 + bk.x) * Math.sin(i * 0.23 + bk.y)));   // no raised lip against greens; irregular elsewhere
          const x = edge[i].x + ex / L * W2[r2] * wk, y = edge[i].y + ey / L * W2[r2] * wk;
          lp.push(x, H.heightAt(x, y) + (edge[i].free ? (r2 === 1 ? 0.12 : r2 === 0 ? 0.05 : 0.015) : 0.006), y);
          const jit = 0.92 + 0.16 * (0.5 + 0.5 * Math.sin(i * 1.37 + r2 * 2.1 + bk.y)), sh = (r2 === 0 ? 0.6 : r2 === 1 ? 1.04 : 0.95) * jit; lc.push(sh * 0.98, sh, sh * 0.94);
        }
        for (let r2 = 0; r2 < W2.length - 1; r2++) for (let i = 0; i < SEG; i++) { if (!edge[i].free || !edge[(i + 1) % SEG].free) continue; const j = (i + 1) % SEG, a = r2 * SEG + i, b = r2 * SEG + j, c2 = (r2 + 1) * SEG + i, d = (r2 + 1) * SEG + j; li.push(a, c2, b, b, c2, d); }
        const lg = new T.BufferGeometry(); lg.setAttribute("position", new T.Float32BufferAttribute(lp, 3)); lg.setAttribute("color", new T.Float32BufferAttribute(lc, 3)); lg.setIndex(li); lg.computeVertexNormals();
        const lip = new T.Mesh(lg, lipMat); lip.receiveShadow = true; lip.castShadow = true; grp.add(lip);
      }
    },
    /**
     * v33 course biome: links, desert, tropical, parkland, woodland or sandhills, from the course's theme. It sets how
     * strong the mowing stripes are, how dry and varied the rough is, how much the turf is bumped by light, and the
     * colour grade, so courses don't all share one green.
     */
    biomeOf(th) {
      const tr = String(th.trees || ""), fes = !!th.fescue;
      if (th.fantasy) return th.fantasy === "futuredesert" ? "desert" : th.fantasy === "alpine" ? "woodland" : "tropical";
      if (/cactus/.test(tr)) return "desert";
      if (tr === "none" || (fes && !/pine|oak|round/.test(tr))) return "links";
      if (/palm/.test(tr)) return "tropical";
      if (fes && /pine/.test(tr)) return "sandhills";
      if (/maple|birch/.test(tr)) return "woodland";
      return "parkland";
    },
    BIOMES: {
      //            stripe  dry   bump   sat   rough tint (multiplier)       green tint
      parkland:  [1.0,  0.05, 1.0,  1.0,  [0.9, 0.97, 0.9],   [0.97, 0.99, 0.9]],
      woodland:  [0.95, 0.08, 1.05, 0.97, [0.86, 0.95, 0.88], [0.96, 0.99, 0.9]],
      tropical:  [1.0,  0.08, 1.0,  1.0,  [0.9, 0.97, 0.88],  [0.96, 0.99, 0.88]],
      desert:    [1.1,  0.35, 0.95, 0.97, [1.0, 0.97, 0.84],  [0.97, 0.99, 0.88]],
      sandhills: [0.85, 0.42, 1.15, 0.95, [1.0, 0.96, 0.82],  [0.97, 0.99, 0.88]],
      links:     [0.55, 0.6,  1.2,  0.92, [1.02, 0.97, 0.8],  [0.98, 0.99, 0.86]],
    },
    applyBiome(H) {
      const TU = this.turfU || (this.turfU = { uDew: { value: 0 } });
      const th = H.course.theme, B = this.BIOMES[this.biomeOf(th)] || this.BIOMES.parkland;
      TU.uSurf = TU.uSurf || { value: null }; TU.uSurf.value = this.surfTex || this.blankSurf();
      TU.uMow = TU.uMow || { value: new T.Vector2(0, 1) };
      const gl = Math.hypot(H.green.x, H.green.y) || 1; TU.uMow.value.set(H.green.x / gl, H.green.y / gl);
      TU.uBio = TU.uBio || { value: new T.Vector4() }; TU.uBio.value.set(B[0], B[1], B[2], B[3]);
      TU.uRoughTint = TU.uRoughTint || { value: new T.Vector3() }; TU.uRoughTint.value.set(...B[4]);
      TU.uGreenTint = TU.uGreenTint || { value: new T.Vector3() }; TU.uGreenTint.value.set(...B[5]);
      TU.uSunK = TU.uSunK || { value: 1 };
      // v34: bare rock on steep faces, fantasy courses only (realistic courses keep their look)
      if (!TU.uRock) { TU.uRock = { value: 0 }; TU.uRockCol = { value: new T.Color(0x666666) }; TU.uRockBand = { value: 0 }; }
      const RK = { volcanic: [0x2e2926, 0.25], alpine: [0x7a7f86, 0.35], futuredesert: [0xb0643b, 1] }[th.fantasy];
      TU.uRock.value = RK ? 1 : 0; if (RK) { TU.uRockCol.value.set(RK[0]); TU.uRockBand.value = RK[1]; }
      this.biome = this.biomeOf(th);
    },
    /** v33: blades round the ball — built once the surface map is ready (the fast path), never during a hole load. */
    queueGrass(ball, H) {
      this._grassQ = { ball: { ...ball }, H };
      const sj = H && H.texture && H.texture.surfJob;
      if (sj && sj.done) { const q = this._grassQ; this._grassQ = null; setTimeout(() => { if (this._surfHole === q.H) this.grassNear(q.ball, q.H); }, 0); }
    },
    /** v33: finish the current hole's surface map a little at a time, then hand it to the turf shader. */
    pumpSurface(ms) {
      const H = this._surfHole, sj = H && H.texture && H.texture.surfJob; if (!sj || this.surfTex) return;
      if (!sj.run(ms)) return;
      const st = new T.DataTexture(sj.data, sj.w, sj.h, T.RGBAFormat);
      st.magFilter = T.LinearFilter; st.minFilter = T.LinearFilter; st.generateMipmaps = false; st.needsUpdate = true; st.userData.shared = true;
      this.surfTex = st; if (this.turfU && this.turfU.uSurf) this.turfU.uSurf.value = st;
      if (this._grassQ && this._grassQ.H === H) this.queueGrass(this._grassQ.ball, H);
    },
    /** v34: molten floor of a volcanic chasm: glowing, slowly flowing crust. */
    lavaMat() {
      if (this._lavaMat) return this._lavaMat;
      const N = 128, c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"), r = U.mulberry32(13);
      g.fillStyle = "#ff5a12"; g.fillRect(0, 0, N, N);
      for (let k = 0; k < 90; k++) { const x = r() * N, y = r() * N, rr = 6 + r() * 16; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, "rgba(255,210,90,0.9)"); gr.addColorStop(1, "rgba(255,120,20,0)"); g.fillStyle = gr; for (const ox of [0, -N, N]) for (const oy of [0, -N, N]) { g.beginPath(); g.arc(x + ox, y + oy, rr, 0, 7); g.fill(); } }
      g.strokeStyle = "rgba(40,18,12,0.85)"; for (let k = 0; k < 60; k++) { g.lineWidth = 1 + r() * 3; g.beginPath(); let x = r() * N, y = r() * N; g.moveTo(x, y); for (let j = 0; j < 5; j++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
      const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(0.06, 0.06); t.userData.shared = true; this.lavaTex = t;
      return (this._lavaMat = Object.assign(new T.MeshBasicMaterial({ map: t, color: 0xffffff, fog: true }), { userData: { shared: true } }));
    },
    /** v34: the cloud sea below Skyfall's floating islands (and the floor of its abysses). */
    cloudMat() {
      if (this._cloudMat) return this._cloudMat;
      const N = 128, c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"), r = U.mulberry32(21);
      g.fillStyle = "#dfe8f0"; g.fillRect(0, 0, N, N);
      for (let k = 0; k < 120; k++) { const x = r() * N, y = r() * N, rr = 8 + r() * 26, v = r() < 0.5 ? "255,255,255" : "170,186,205"; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(${v},0.55)`); gr.addColorStop(1, `rgba(${v},0)`); g.fillStyle = gr; for (const ox of [0, -N, N]) for (const oy of [0, -N, N]) { g.beginPath(); g.arc(x + ox, y + oy, rr, 0, 7); g.fill(); } }
      const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(0.012, 0.012); t.userData.shared = true; this.cloudTex = t;
      return (this._cloudMat = Object.assign(new T.MeshLambertMaterial({ map: t, color: 0xffffff, emissive: 0x8090a0, emissiveIntensity: 0.35 }), { userData: { shared: true } }));
    },
    /**
     * v34 fantasy features: rock spires and arches (the same shapes the physics collides with), and waterfalls
     * pouring off the cliffs. Cliff faces, ravine walls and land bridges are the terrain itself (rock-shaded).
     */
    addFantasyFX(grp, H) {
      const F = H.fx, th = H.course.theme, FK = th.fantasy;
      const rockCol = { volcanic: 0x2f2a27, alpine: 0x7b8088, futuredesert: 0xb2663d }[FK] || 0x6b6560;
      const C = this._fxCache || (this._fxCache = {});
      const mat = C["r" + rockCol] || (C["r" + rockCol] = Object.assign(new T.MeshLambertMaterial({ color: rockCol, flatShading: true }), { userData: { shared: true } }));
      const rng = U.mulberry32((H.index || 0) * 71 + 5);
      const jitter = (geo, amt) => { const p = geo.attributes.position, cache = new Map(); for (let i = 0; i < p.count; i++) { const k = p.getX(i).toFixed(2) + "," + p.getY(i).toFixed(2) + "," + p.getZ(i).toFixed(2); if (!cache.has(k)) cache.set(k, [(rng() - 0.5) * amt, (rng() - 0.5) * amt * 0.6, (rng() - 0.5) * amt]); const o = cache.get(k); p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]); } geo.computeVertexNormals(); return geo; };
      for (const sl of H.solids || []) {
        if (sl.kind !== "cyl") continue;
        const h = sl.top - sl.base, g = jitter(new T.CylinderGeometry(sl.r * 0.62, sl.r * 1.08, h, 9, 6), sl.r * 0.35);
        const m = new T.Mesh(g, mat); m.position.set(sl.x, sl.base + h / 2, sl.y); m.rotation.y = rng() * 6; m.castShadow = true; m.receiveShadow = true; grp.add(m);
        const cap = new T.Mesh(jitter(new T.DodecahedronGeometry(sl.r * 0.75, 0), sl.r * 0.2), mat); cap.position.set(sl.x, sl.top - sl.r * 0.2, sl.y); cap.castShadow = true; grp.add(cap);
      }
      for (const a of F.arches) {
        const pts = a.pts.map((p) => new T.Vector3(p.x, a.zBase + p.z, p.y));
        const g = jitter(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 36, a.thick, 8, false), a.thick * 0.45);
        const m = new T.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; grp.add(m);
        for (const end of [pts[0], pts[pts.length - 1]]) { const b = new T.Mesh(jitter(new T.DodecahedronGeometry(a.thick * 1.7, 1), a.thick * 0.5), mat); b.position.copy(end); b.position.y -= a.thick * 0.6; b.castShadow = true; grp.add(b); }
      }
      // waterfalls: find the drop beside the given spot and hang a cascade down it, with spray at the bottom
      if (F.falls.length) {
        const ft = this.fallTex || (() => { const c = document.createElement("canvas"); c.width = 32; c.height = 128; const g = c.getContext("2d"); g.fillStyle = "#cfe9f5"; g.fillRect(0, 0, 32, 128); for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`; g.fillRect(Math.random() * 32, Math.random() * 128, 1 + Math.random() * 2, 6 + Math.random() * 18); } const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; return t; })();
        this.fallTex = ft;
        const fm = C.fall || (C.fall = Object.assign(new T.MeshBasicMaterial({ map: ft, transparent: true, opacity: 0.9, side: T.DoubleSide, fog: true }), { userData: { shared: true } }));
        for (const f of F.falls) {
          const z0 = this.holeHeight(f.x, f.y); let best = { d: 0, x: f.x, y: f.y, z: z0 };
          for (let k = 2; k <= 26; k += 2) { const x = f.x + f.n.x * k, y = f.y + f.n.y * k, z = this.holeHeight(x, y); if (z0 - z > best.d) best = { d: z0 - z, x, y, z, k }; }
          const hgt = Math.max(6, best.d), mx = (f.x + best.x) / 2, my = (f.y + best.y) / 2;
          const plane = new T.Mesh(new T.PlaneGeometry(f.w, Math.hypot(hgt, best.k || 4), 1, 6), fm);
          plane.position.set(mx, (z0 + best.z) / 2, my);
          plane.lookAt(mx + f.t.x, (z0 + best.z) / 2, my + f.t.y);
          plane.rotateX(-Math.atan2(best.k || 4, hgt));
          grp.add(plane);
          (this.steam = this.steam || []);
          const tex = C.mist || (C.mist = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,0.9)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })());
          for (let k = 0; k < 3; k++) { const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, opacity: 0.5, depthWrite: false })); const sc = f.w * (1.2 + k * 0.4); sp.scale.set(sc, sc, 1); sp.position.set(best.x + (rng() - 0.5) * f.w, best.z + 1 + k, best.y + (rng() - 0.5) * f.w); grp.add(sp); this.steam.push({ sp, x: sp.position.x, y: sp.position.z, z0: best.z + 1, ph: rng() * 6, s: sc, rise: sc * 0.6 }); }
        }
      }
    },
    /** Camera position for our custom shading (three.js doesn't upload cameraPosition to Lambert materials). */
    camU() { return this._camU || (this._camU = { value: new T.Vector3() }); },
    blankSurf() {
      if (!this._blankSurf) { const t = new T.DataTexture(new Uint8Array([110, 0, 0, 128]), 1, 1, T.RGBAFormat) /* until a hole's map is ready: neutral, between fairway and rough */; t.needsUpdate = true; t.userData.shared = true; this._blankSurf = t; }
      return this._blankSurf;
    },

    turfMat(mat) {
      if (!this.detailTex) {
        const N = 256, c = document.createElement("canvas"); c.width = c.height = N;
        const g = c.getContext("2d"); g.fillStyle = "rgb(128,128,128)"; g.fillRect(0, 0, N, N);
        const r = U.mulberry32(77);
        for (let k = 0; k < 9000; k++) {          // short blades, mostly upright-ish strokes, light and dark
          const x = r() * N, y = r() * N, l = 2 + r() * 5, a = -Math.PI / 2 + (r() - 0.5) * 1.2, v = r();
          const col = v < 0.5 ? 70 + r() * 50 : 150 + r() * 70;
          g.strokeStyle = `rgba(${col},${col + 10},${col},${0.35 + r() * 0.4})`; g.lineWidth = 0.6 + r() * 0.8;
          for (const ox of [0, -N, N]) for (const oy of [0, -N, N]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); }
        }
        const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = this.maxAniso || 4;
        this.detailTex = t;
        const c2 = document.createElement("canvas"); c2.width = c2.height = 128;      // soft blotches (clover, wear, moisture)
        const g2 = c2.getContext("2d"); g2.fillStyle = "rgb(128,128,128)"; g2.fillRect(0, 0, 128, 128);
        for (let k = 0; k < 140; k++) {
          const x = r() * 128, y = r() * 128, rr = 4 + r() * 14, col = r() < 0.5 ? 108 : 146;
          const gr = g2.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(${col},${col},${col},0.5)`); gr.addColorStop(1, `rgba(${col},${col},${col},0)`);
          g2.fillStyle = gr;
          for (const ox of [0, -128, 128]) for (const oy of [0, -128, 128]) { g2.beginPath(); g2.arc(x + ox, y + oy, rr, 0, 7); g2.fill(); }
        }
        const t2 = new T.CanvasTexture(c2); t2.wrapS = t2.wrapT = T.RepeatWrapping; this.patchTex = t2;
        // v33: coarse rough — irregular clumps of longer, darker and lighter blades (tiles every few yards)
        const N3 = 256, c3 = document.createElement("canvas"); c3.width = c3.height = N3;
        const g3 = c3.getContext("2d"); g3.fillStyle = "rgb(118,118,118)"; g3.fillRect(0, 0, N3, N3);
        for (let k = 0; k < 90; k++) {            // clump bases (darker pockets between tufts)
          const x = r() * N3, y = r() * N3, rr = 6 + r() * 16, v = r() < 0.5 ? 80 : 150;
          const gr = g3.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(${v},${v},${v},0.55)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); g3.fillStyle = gr;
          for (const ox of [0, -N3, N3]) for (const oy of [0, -N3, N3]) { g3.beginPath(); g3.arc(x + ox, y + oy, rr, 0, 7); g3.fill(); }
        }
        for (let k = 0; k < 7000; k++) {          // long irregular blades leaning every which way
          const x = r() * N3, y = r() * N3, l = 4 + r() * 11, a = r() * 6.283, v = r(), col = v < 0.45 ? 55 + r() * 45 : 165 + r() * 75;
          g3.strokeStyle = `rgba(${col},${col},${col},${0.3 + r() * 0.45})`; g3.lineWidth = 0.7 + r() * 1.1;
          const bx = Math.cos(a) * l, by = Math.sin(a) * l, cx = (r() - 0.5) * l * 0.6, cy = (r() - 0.5) * l * 0.6;
          for (const ox of [0, -N3, N3]) for (const oy of [0, -N3, N3]) { g3.beginPath(); g3.moveTo(x + ox, y + oy); g3.quadraticCurveTo(x + ox + bx / 2 + cx, y + oy + by / 2 + cy, x + ox + bx, y + oy + by); g3.stroke(); }
        }
        const t3 = new T.CanvasTexture(c3); t3.wrapS = t3.wrapT = T.RepeatWrapping; t3.anisotropy = this.maxAniso || 4; this.roughTex = t3;
      }
      if (!this.greenTex) {
        // v35: closely mown turf. A dense, very fine stipple with a faint directional grain and NO strokes or
        // blades, so it reads as a smooth carpet of grass at any distance (mipmaps take it to flat colour far away).
        const N = 512, c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"), r = U.mulberry32(915);
        const img = g.createImageData(N, N), dd = img.data;
        for (let k = 0; k < N * N; k++) { const v = 128 + (r() + r() + r() - 1.5) * 26; dd[k * 4] = dd[k * 4 + 1] = dd[k * 4 + 2] = v; dd[k * 4 + 3] = 255; }
        g.putImageData(img, 0, 0);
        for (let k = 0; k < 26000; k++) {   // grain: tiny low-contrast streaks all leaning one way
          const x = r() * N, y = r() * N, l = 2 + r() * 4, v = r() < 0.5 ? 104 : 152;
          g.strokeStyle = `rgba(${v},${v},${v},${0.06 + r() * 0.08})`; g.lineWidth = 1;
          for (const ox of [0, -N, N]) { g.beginPath(); g.moveTo(x + ox, y); g.lineTo(x + ox + l, y + (r() - 0.5) * 0.8); g.stroke(); }
        }
        const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = this.maxAniso || 4; this.greenTex = t;
      }
      const D = this.detailTex, P = this.patchTex, RT = this.roughTex, GT = this.greenTex;
      this.turfU = this.turfU || { uDew: { value: 0 } };
      const TU = this.turfU;
      if (!TU.uRock) { TU.uRock = { value: 0 }; TU.uRockCol = { value: new T.Color(0x666666) }; TU.uRockBand = { value: 0 }; }
      if (!TU.uSurf) { TU.uSurf = { value: this.blankSurf() }; TU.uMow = { value: new T.Vector2(0, 1) }; TU.uBio = { value: new T.Vector4(1, 0, 1, 1.1) }; TU.uRoughTint = { value: new T.Vector3(0.92, 1, 0.92) }; TU.uGreenTint = { value: new T.Vector3(0.98, 1, 0.92) }; TU.uSunK = { value: 1 }; }
      mat.extensions = { derivatives: true };
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uCam = this.camU();
        Object.assign(sh.uniforms, { uRock: TU.uRock, uRockCol: TU.uRockCol, uRockBand: TU.uRockBand, uDetail: { value: D }, uPatch: { value: P }, uRough: { value: RT }, uSand: { value: this.sandTexture() }, uGreenT: { value: GT }, uDew: TU.uDew, uSurf: TU.uSurf, uMow: TU.uMow, uBio: TU.uBio, uRoughTint: TU.uRoughTint, uGreenTint: TU.uGreenTint, uSunK: TU.uSunK });
        sh.vertexShader = "varying vec3 vWP; varying vec3 vWN;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);");
        sh.fragmentShader = "varying vec3 vWN; uniform float uRock; uniform vec3 uRockCol; uniform float uRockBand;\nuniform sampler2D uDetail; uniform sampler2D uPatch; uniform sampler2D uRough; uniform sampler2D uSand; uniform sampler2D uGreenT; uniform sampler2D uSurf; uniform float uDew; uniform vec2 uMow; uniform vec4 uBio; uniform vec3 uRoughTint; uniform vec3 uGreenTint; uniform float uSunK; uniform vec3 uCam; varying vec3 vWP;\n" + sh.fragmentShader
          .replace("#include <map_fragment>", `#include <map_fragment>
          // ---- v33 turf: each surface gets its own grass (surface map: r = length, g = green, b = sand, a = stripe parity)
          // Cost control: the texture work below only runs where it can be seen (by distance) and for the surfaces
          // actually present at this pixel, so wide shots of the whole hole stay cheap.
          vec4 sf = texture2D(uSurf, vUv);
          float rgh = sf.r, sandM = sf.b;
          // v35: g channel = putting green (1), fringe / collar (0.55), tee (0.24)
          float grn = smoothstep(0.66, 0.96, sf.g);
          float frg = smoothstep(0.36, 0.5, sf.g) * (1.0 - grn);
          float teeK = smoothstep(0.15, 0.21, sf.g) * (1.0 - smoothstep(0.28, 0.36, sf.g)) * (1.0 - smoothstep(0.05, 0.2, rgh));
          float dd = length(vWP - uCam);
          float near = 1.0 - smoothstep(30.0, 240.0, dd), close = 1.0 - smoothstep(4.0, 16.0, dd);
          float isGrass = smoothstep(0.02, 0.08, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * (1.0 - sandM);   // sand / water / paths keep their look
          float roughK = smoothstep(0.3, 0.85, rgh);
          float pt = texture2D(uPatch, vWP.xz * 0.035).r * 2.0, pt2 = 1.0;
          vec3 det = vec3(1.0); float rr = 1.0, d1g = 1.0;
          if (isGrass > 0.01 && dd < 250.0) {
            vec3 d1 = texture2D(uDetail, vWP.xz * 0.38).rgb * 2.0; d1g = d1.g;
            vec3 detS = d1, detR = vec3(1.0), detG = vec3(1.0);
            if (roughK < 0.995) {          // short grass (fairway, tee, first cut): fine blades, light mottling
              vec3 d2 = texture2D(uDetail, vWP.xz.yx * 0.11 + 0.21).rgb * 2.0;
              detS = d1 * mix(vec3(1.0), d2, 0.6);
              if (teeK + frg > 0.01) {   // tees and the collar: dense fine carpet, a little coarser than the green
                float tA = texture2D(uGreenT, vWP.xz * 0.9 + 0.31).r * 2.0, tB = texture2D(uGreenT, vWP.xz.yx * 0.27).r * 2.0;
                vec3 fine = vec3(mix(1.0, tA, 0.22) * mix(1.0, tB, 0.14)) * mix(vec3(1.0), d1, 0.2);
                detS = mix(detS, fine, clamp(teeK + frg * 0.7, 0.0, 1.0));
              }
              #ifdef TURF_HQ
              if (close > 0.0) detS *= mix(vec3(1.0), texture2D(uDetail, vWP.xz * 2.2 + 0.37).rgb * 2.0, close);
              #endif
            }
            if (roughK > 0.005) {          // rough: coarse clumps of long blades at two scales, deep pockets, high contrast
              float r1 = texture2D(uRough, vWP.xz * 0.42).r * 2.0, r2 = texture2D(uRough, vWP.xz.yx * 0.15 + 0.31).r * 2.0;
              rr = r1 * mix(1.0, r2, 0.7);
              #ifdef TURF_HQ
              if (close > 0.0) rr *= mix(1.0, texture2D(uRough, vWP.xz * 1.35 + 0.7).r * 2.0, 0.35 * close);
              #endif
              detR = vec3(mix(1.0, rr, 0.7));
              pt2 = texture2D(uPatch, vWP.xz.yx * 0.11 + 0.4).r * 2.0;
            }
            if (grn > 0.005) {             // putting surface: very fine and smooth from a distance, dense right under the camera
              // v35: a smooth carpet: fine stipple at two scales plus a faint grain, no blade strokes
              float gA = texture2D(uGreenT, vWP.xz * 1.7 + 0.13).r * 2.0;
              float gB = texture2D(uGreenT, vWP.xz.yx * 0.45 + 0.57).r * 2.0;
              detG = vec3(mix(1.0, gA, 0.16 + 0.14 * close) * mix(1.0, gB, 0.1));
            }
            det = mix(mix(detS, detR, roughK), detG, grn);
            det = mix(vec3(1.0), det, mix(0.8, 1.0, roughK) * max(near, 0.35 * roughK));
          }
          float patches = mix(1.0, pt, mix(0.42, 0.75, roughK) * (1.0 - grn * 0.82 - teeK * 0.4)) * mix(1.0, pt2, 0.25 * roughK);
          diffuseColor.rgb *= mix(vec3(1.0), det * patches, isGrass);
          // colour by surface: rough darker and more varied (drying toward straw on links / desert); greens finer and less neon
          float dry = uBio.y * roughK * smoothstep(0.85, 1.25, pt * pt2);
          vec3 roughCol = diffuseColor.rgb * uRoughTint * mix(0.9, 1.0, rgh);
          roughCol = mix(roughCol, vec3(dot(roughCol, vec3(0.3, 0.59, 0.11))) * vec3(1.18, 1.05, 0.72), dry * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, roughCol, isGrass * roughK);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uGreenTint, isGrass * grn);
          {
            float lg = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
            vec3 gc = mix(vec3(lg), diffuseColor.rgb, 0.97) * vec3(0.99, 1.03, 0.95) * 0.97;          // putting surface: calmer, a touch yellow
            diffuseColor.rgb = mix(diffuseColor.rgb, gc, isGrass * grn);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(lg), diffuseColor.rgb, 0.92) * 0.9, isGrass * frg);   // collar: slightly longer, darker
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(lg), diffuseColor.rgb, 0.9) * vec3(0.92, 0.95, 0.9), isGrass * teeK);   // tee: dense, darker
          }
          // mowing stripes that depend on where you look from: light where the blades lean away from you, dark toward you
          vec3 Vd = normalize(vWP - uCam);
          float along = dot(normalize(Vd.xz + 1e-4), uMow);
          float stripe = (sf.a * 2.0 - 1.0) * along * (1.0 - roughK) * (1.0 - grn);
          diffuseColor.rgb *= 1.0 + stripe * 0.13 * uBio.x * isGrass * mix(0.6, 1.0, uSunK) * (1.0 - teeK * 0.4);
          if (grn > 0.01) {   // v35: greens are mown in narrow passes on a diagonal; the light/dark only shows from some angles
            vec2 gd = normalize(uMow + vec2(uMow.y, -uMow.x));
            float gp = dot(vWP.xz, gd) / 1.15;
            float gw = fwidth(gp);
            float par = mix(sin(gp * 3.14159) > 0.0 ? 1.0 : -1.0, 0.0, smoothstep(0.25, 0.8, gw));
            float galong = dot(normalize(Vd.xz + 1e-4), vec2(-gd.y, gd.x));
            diffuseColor.rgb *= 1.0 + par * galong * 0.045 * grn * isGrass * mix(0.5, 1.0, uSunK);
          }
          // broadcast grade: a touch richer and warmer in the light (per course)
          float l2 = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(l2), diffuseColor.rgb, uBio.w * (1.0 + 0.1 * (1.0 - roughK) * (1.0 - grn))) * vec3(1.02, 1.04 - 0.02 * grn, 0.96), isGrass);   // short grass a little richer than the rough
          // early-morning dew: a cool silvery sheen and fine glints on the grass close to the camera
          if (uDew > 0.01) {
            vec2 gq = floor(vWP.xz * 26.0); float gl = fract(sin(dot(gq, vec2(12.9898, 78.233))) * 43758.5453);
            float glint = step(0.986, gl) * (1.0 - smoothstep(6.0, 28.0, dd));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.94, 1.0, 1.07) + 0.015, uDew * 0.45 * isGrass) + vec3(0.55, 0.58, 0.6) * glint * uDew * isGrass;
          }
          // sand painted into the terrain (designed bunkers and waste areas): grain, rake lines, warmer, less paper-white
          float sandK = smoothstep(0.35, 0.9, sandM);
          float rakeW = length(fwidth(vWP.xz)) * 6.2831 / 0.16;   // how many rake periods one pixel covers (computed outside any branch)
          float sandH = 0.0;
          if (sandK > 0.001) {
            float sN = 1.0 - smoothstep(18.0, 110.0, dd);
            float sg1 = texture2D(uSand, vWP.xz * 0.9).r, sg2 = sN > 0.0 ? texture2D(uSand, vWP.xz * 3.7 + 0.3).r : 0.95;
            float swob = (texture2D(uPatch, vWP.xz * 0.6).r - 0.5) * 0.9, spv = texture2D(uPatch, vWP.xz * 0.07).r * 2.0;
            float rakeP = (dot(vWP.xz, normalize(uMow + vec2(0.35, -0.2))) + swob * 0.3 + spv * 0.4) * 6.2831 / 0.16;
            float fur = mix(0.5, 0.5 + 0.5 * sin(rakeP), (1.0 - smoothstep(0.6, 1.6, rakeW)) * smoothstep(0.55, 0.9, sandM));
            vec3 sc = diffuseColor.rgb * vec3(0.8, 0.76, 0.67) * mix(1.0, sg1 * mix(1.0, sg2 * 1.1, sN) * 1.04, 0.95);
            sc *= mix(0.93, 1.06, smoothstep(0.7, 1.3, spv)) * (1.0 - 0.15 * (1.0 - fur) * sN);
            diffuseColor.rgb = mix(diffuseColor.rgb, sc, sandK);
            sandH = (fur * 0.008 + (sg2 - 0.5) * 0.004) * sN * sandK;
          }
          // v34 fantasy: cliff faces, ravine walls and spires of bare rock (basalt, granite, banded sandstone)
          float rockK = uRock * smoothstep(0.74, 0.5, vWN.y);
          if (rockK > 0.001) {
            float rn = texture2D(uRough, vec2(vWP.x + vWP.z, vWP.y) * 0.13).r * 2.0, rn2 = texture2D(uPatch, vec2(vWP.x - vWP.z, vWP.y * 1.7) * 0.05).r * 2.0;
            float band = 0.5 + 0.5 * sin(vWP.y * 1.6 + rn2 * 2.2);
            vec3 rc = uRockCol * mix(0.72, 1.18, clamp(rn * 0.5, 0.0, 1.0)) * mix(0.9, 1.1, rn2 * 0.5) * mix(1.0, mix(0.8, 1.14, band), uRockBand);
            diffuseColor.rgb = mix(diffuseColor.rgb, rc, rockK);
          }
          // relief for the lighting: rough clumps stand up and catch the sun, fairways barely, greens not at all
          float bumpH = sandH + isGrass * (roughK * (rr - 1.0) * 0.006 * (1.0 - smoothstep(5.0, 25.0, dd)) + (1.0 - roughK) * (1.0 - grn) * (d1g - 1.0) * 0.006 * near) * uBio.z;`)
          .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          #ifdef TURF_HQ
          {
            vec3 vp = -vViewPosition, dpx = dFdx(vp), dpy = dFdy(vp);
            float dhx = dFdx(bumpH), dhy = dFdy(bumpH);
            vec3 R1 = cross(dpy, normal), R2 = cross(normal, dpx); float dt = dot(dpx, R1);
            vec3 grad = sign(dt) * (dhx * R1 + dhy * R2);
            normal = normalize(abs(dt) * normal - grad * uSunK);
          }
          #endif`);
        // High / Ultra: close-up blade layers and lit relief; Low / Medium (and phones by default) skip them
        if (this.hiQ()) sh.fragmentShader = "#define TURF_HQ\n" + sh.fragmentShader;
      };
      mat.customProgramCacheKey = () => "turf35" + (this.hiQ() ? "hq" : "");
      return mat;
    },

    /** Real blades of grass round the ball: short on fairways and greens, longer and wispier in the rough. */
    grassNear(ball, H) {
      if (this.bladeMesh) { const bm = this.bladeMesh; bm.parent && bm.parent.remove(bm); bm.geometry.dispose(); bm.material.dispose(); bm.dispose(); this.bladeMesh = null; }   // v36: material + instance buffers too
      if (!H || !H.texture || this.quality === "low" || this.gfx.grass === "off") return;
      const R = 11, tex = H.texture, g = H.grid, ppy = tex.ppy;
      const px0 = Math.floor((ball.x - R - g.minX) * ppy), py0 = Math.floor((ball.y - R - g.minY) * ppy), W = Math.ceil(2 * R * ppy);
      let img; try { img = tex.canvas.getContext("2d").getImageData(px0, py0, W, W); } catch (e) { return; }
      // v33: rough is visibly longer and thicker (more, taller, wider blades in clumps); short grass stays fine
      // v35: blades only where grass is genuinely long. Greens, collars, tees and fairways are shader turf: the old
      // centimetre-high blades there read as scattered black hairs from above.
      const H0 = { firstCut: 0.055, rough: 0.115, deep: 0.2 };
      const KEEP = { firstCut: 0.3, rough: 1, deep: 1 };
      const r = U.mulberry32(Math.floor(ball.x * 13 + ball.y * 7)), pts = [];
      const n = Math.round(7000 * (this.grassDensity ?? 1));
      // the finished surface map answers "what grass is here" far faster than the hole's own lookup
      const sj = tex.surfJob && tex.surfJob.done ? tex.surfJob : null, SD = sj && sj.data, spanY = g.maxY - g.minY;
      const kind = sj ? (x, y) => {
        const i = Math.floor(x - g.minX), j = Math.floor((1 - (y - g.minY) / spanY) * sj.h); if (i < 0 || j < 0 || i >= sj.w || j >= sj.h) return null;
        const o = (j * sj.w + i) * 4, len = SD[o], pg = SD[o + 1];
        if (SD[o + 2] > 127) return "bunker"; if (pg > 200) return "green"; if (pg > 90) return "fringe";
        if (len < 12) return SD[o + 3] === 128 ? null : "fairway";   // fairway/tee carry a stripe bit; water doesn't
        return len < 70 ? "fringe" : len < 150 ? "firstCut" : len < 220 ? "rough" : "deep";
      } : (x, y) => H.surfaceAt(x, y);
      for (let k = 0; k < n; k++) {
        const rr = Math.sqrt(r()) * R * (r() < 0.55 ? 0.35 : 1), a = r() * 6.283;   // denser right round the ball
        const x = ball.x + Math.cos(a) * rr, y = ball.y + Math.sin(a) * rr;
        const sf = kind(x, y), h0 = H0[sf]; if (!h0 || r() > KEEP[sf]) continue;
        const ix = Math.floor((x - g.minX) * ppy) - px0, iy = Math.floor((y - g.minY) * ppy) - py0;
        if (ix < 0 || iy < 0 || ix >= W || iy >= W) continue;
        const o = (iy * W + ix) * 4, f = 0.72 + r() * 0.42;
        pts.push({ x, y, z: this.holeHeight(x, y), h: h0 * (0.6 + r() * 0.8), c: [img.data[o] / 255 * f, img.data[o + 1] / 255 * f, img.data[o + 2] / 255 * f], v: r() });
      }
      if (!pts.length) return;
      const geo = new T.BufferGeometry();
      // v35: a slender blade in two segments that arches over, darker at the root (vertex colour)
      geo.setAttribute("position", new T.Float32BufferAttribute([-0.005, 0, 0, 0.005, 0, 0, 0.0035, 0.6, 0.06, -0.005, 0, 0, 0.0035, 0.6, 0.06, -0.0025, 0.6, 0.06, -0.0025, 0.6, 0.06, 0.0035, 0.6, 0.06, 0.001, 1, 0.22], 3));
      geo.setAttribute("normal", new T.Float32BufferAttribute(Array(9).fill([0, 1, 0.2]).flat(), 3));   // lit like the turf it grows from
      geo.setAttribute("color", new T.Float32BufferAttribute([0.62, 0.62, 0.62, 0.62, 0.62, 0.62, 0.92, 0.92, 0.92, 0.62, 0.62, 0.62, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 1.12, 1.12, 1.12], 3));
      const m = new T.InstancedMesh(geo, this.swayMat(new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide, vertexColors: true }), { grass: true }), pts.length);
      const d = new T.Object3D(), col = new T.Color();
      pts.forEach((p, i) => {
        d.position.set(p.x, p.z - 0.004, p.y); d.rotation.set((p.v - 0.5) * 0.7, p.v * 31, (r() - 0.5) * 0.5);
        const w = p.h > 0.1 ? 2.4 : 1.7; d.scale.set(w, p.h, 1); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
        col.setRGB(Math.min(1, p.c[0]), Math.min(1, p.c[1]), Math.min(1, p.c[2])); m.setColorAt(i, col);
      });
      m.frustumCulled = false;
      this.bladeMesh = m; (this.holeGroup || this.scene).add(m);
    },

    /** v33: a clump of long grass: seven tapered, bent blades fanning out from a small base (instanced; replaces the old cone). */
    clumpGeo() {
      if (this._clump) return this._clump;
      // v35: a fuller clump — 11 tapered blades in two segments that arch outward, dark at the root and lighter
      // toward the sunlit tips (vertex colour does the ambient occlusion), so clumps read as grass, not spikes.
      const r = U.mulberry32(5), ps = [], ns = [], cs = [];
      for (let k = 0; k < 11; k++) {
        const a = (k / 11) * 6.283 + r() * 0.6, lean = 0.08 + r() * 0.45, hgt = 0.55 + r() * 0.5, w = 0.03 + r() * 0.022;
        const bx = Math.cos(a) * 0.09 * r(), bz = Math.sin(a) * 0.09 * r(), px = -Math.sin(a), pz = Math.cos(a);
        const P = [0, 0.55, 1].map((t) => { const bend = lean * t * t; return { x: bx + Math.cos(a) * bend, y: hgt * (t - 0.12 * lean * t * t), z: bz + Math.sin(a) * bend, w: w * (1 - t * 0.92), c: 0.5 + 0.62 * Math.pow(t, 0.8) }; });
        for (let q = 0; q < 2; q++) {
          const A = P[q], B = P[q + 1];
          const a0 = [A.x - px * A.w, A.y, A.z - pz * A.w], a1 = [A.x + px * A.w, A.y, A.z + pz * A.w], b0 = [B.x - px * B.w, B.y, B.z - pz * B.w], b1 = [B.x + px * B.w, B.y, B.z + pz * B.w];
          ps.push(...a0, ...a1, ...b1, ...a0, ...b1, ...b0);
          for (const cc of [A.c, A.c, B.c, A.c, B.c, B.c]) cs.push(cc, cc, cc);
          for (let v = 0; v < 6; v++) ns.push(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35);
        }
      }
      const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(ps, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(ns, 3)); g.setAttribute("color", new T.Float32BufferAttribute(cs, 3));
      g.userData.shared = true;
      return (this._clump = g);
    },
    /** v33: natural pond margins — clumps of reeds and long grass in broken runs round the water's edge (not on greens/fairways). */
    addReeds(grp, H, th) {
      const bio = this.biomeOf(th); if (th.fantasy || !H.water || !H.water.length) return;
      const OL = Golf.Course.outline, r = U.mulberry32((H.index || 0) * 31 + 9), pts = [];
      const keep = bio === "desert" ? 0.25 : bio === "links" ? 0.35 : 0.6;
      for (const w of H.water) {
        if (w.island || w.sea || (w.rx || 0) > 140) continue;
        const ring = OL({ ...w, rx: (w.rx0 ?? w.rx) + 0.9, ry: w.ry + 0.9 }, 160);
        for (let i = 0; i < ring.length; i++) {
          const p = ring[i], run = Math.sin(i * 0.21 + w.x * 0.1) * Math.sin(i * 0.067 + w.y * 0.07);   // broken runs, not a hedge
          if (run < 1 - keep * 1.6 && r() > 0.12) continue;
          const sf = H.surfaceAt(p.x, p.y); if (sf !== "rough" && sf !== "deep" && sf !== "oob" && sf !== "firstCut") continue;
          for (let k = 0; k < 3; k++) { const x = p.x + (r() - 0.5) * 1.4, y = p.y + (r() - 0.5) * 1.4; pts.push({ x, y, z: this.holeHeight(x, y), h: 0.45 + r() * 0.6, v: r() }); }
        }
      }
      if (!pts.length) return;
      const im = new T.InstancedMesh(this.clumpGeo(), this.swayMat(new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide, vertexColors: true }), { grass: true }), pts.length);
      const d = new T.Object3D(), c1 = new T.Color(0x4f6b2c), c2 = new T.Color(bio === "links" || bio === "desert" ? 0xb8a56a : 0x8a9a4a);
      pts.forEach((p, i) => { d.position.set(p.x, p.z - 0.03, p.y); d.scale.set(0.55 + p.v * 0.4, p.h, 0.55 + p.v * 0.4); d.rotation.set(0, p.v * 41, 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix); im.setColorAt(i, c1.clone().lerp(c2, p.v * 0.8)); });
      im.userData.maxD = 220; im.castShadow = false;
      grp.add(im);
    },
    addTufts(grp, H, th) {
      // v33/v35: every grass course gets clumps of taller grass in the rough. v35: clumps come in clusters (thicker
      // patches with thinner ground between), mixed heights and green / olive / yellow-green tones.
      const bio = this.biomeOf(th);
      const tf = th.tufts || (bio === "desert" || th.fantasy ? null : { color: shade(th.rough, 0.82), color2: shade(th.rough, bio === "links" || bio === "sandhills" ? 1.25 : 1.08), density: bio === "woodland" || bio === "parkland" ? 0.9 : 1.1 });
      if (!tf) return;
      const r = U.mulberry32((H.index || 0) * 13 + 5), pts = [];
      const n = Math.round((this.hiQ() ? 11000 : 3500) * (tf.density || 1));
      const lim = H.w / 2 + H.roughW + H.deepW;
      for (let k = 0; k < n * 2 && pts.length < n; k++) {
        const s2 = r() * H.total, c0 = H.at(s2), n0 = H.nrm(s2), off = (r() * 2 - 1) * lim;
        const cx = c0.x + n0.x * off, cy = c0.y + n0.y * off;
        const csf = H.surfaceAt(cx, cy); if (csf !== "rough" && csf !== "deep") continue;
        const m = 2 + Math.floor(r() * 5), spread = 0.5 + r() * 1.3, big = r() < 0.18 ? 1.35 : 1;   // a cluster; the odd one extra thick
        for (let q = 0; q < m && pts.length < n; q++) {
          const a = r() * 6.283, rr = Math.sqrt(r()) * spread, x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr, sf = H.surfaceAt(x, y);
          if (sf !== "rough" && sf !== "deep") continue;
          pts.push({ x, y, z: this.holeHeight(x, y), h: (sf === "deep" ? 0.3 : 0.17) * (0.6 + r() * 0.8) * big, v: r(), t: r() });
        }
      }
      if (!pts.length) return;
      const geo = this.clumpGeo();
      const im = new T.InstancedMesh(geo, this.swayMat(new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide, vertexColors: true }), { grass: true }), pts.length);
      const d = new T.Object3D(), c1 = new T.Color(tf.color), c2 = new T.Color(tf.color2 || tf.color), olive = new T.Color(0x6f7434), straw = new T.Color(0x9c9650);
      const dryK = bio === "links" || bio === "sandhills" ? 0.5 : 0.18;
      im.userData.maxD = 210;
      pts.forEach((p, i) => {
        const w = p.h * (2.1 + p.v * 1.1); d.position.set(p.x, p.z - 0.025, p.y); d.scale.set(w, p.h, w); d.rotation.set((p.v - 0.5) * 0.25, p.t * 37, (p.t - 0.5) * 0.2); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
        const col = c1.clone().lerp(c2, p.v);
        if (p.t < 0.3) col.lerp(olive, 0.35); else if (p.t > 1 - dryK * 0.6) col.lerp(straw, 0.3 + dryK * 0.3);
        im.setColorAt(i, col.multiplyScalar(0.88 + ((p.v * 7.31) % 1) * 0.24));
      });
      grp.add(im);
    },

    /** Divot: a chunk of turf flies out ahead of the ball and a scar is left behind (full irons & wedges). */
    /**
     * v30 divots: a real piece of turf. An irregular sod (cut grass on top, soil and root sides) is torn out and
     * thrown forward; it leaves a scar shaped like the sod, with exposed dark soil, a pale cut edge and a slight lip,
     * and a few small soil/grass crumbs. No strands, no paint. Shape and size vary with the club, shot and lie.
     *   opts: { lie, wet }
     */
    divotTex() {
      if (this._divT) return this._divT;
      const mk = (paint) => { const c = document.createElement("canvas"); c.width = c.height = 64; paint(c.getContext("2d")); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; return t; };
      const r = U.mulberry32(41);
      const grass = mk((g) => {   // closely mown turf: fine dense speckle, slight mowing grain (no blades)
        g.fillStyle = "#e6e6e6"; g.fillRect(0, 0, 64, 64);
        for (let k = 0; k < 2200; k++) { const v = 150 + r() * 105; g.fillStyle = `rgba(${v},${v},${v},${0.35 + r() * 0.4})`; g.fillRect(r() * 64, r() * 64, 1 + r() * 1.2, 1 + r() * 0.8); }
      });
      const soil = mk((g) => {
        g.fillStyle = "#6b4f33"; g.fillRect(0, 0, 64, 64);
        for (let k = 0; k < 900; k++) { const v = r(); g.fillStyle = v < 0.5 ? `rgba(40,28,18,${0.3 + r() * 0.4})` : v < 0.85 ? `rgba(140,108,72,${0.25 + r() * 0.3})` : `rgba(90,110,60,${0.3 + r() * 0.3})`; g.fillRect(r() * 64, r() * 64, 1 + r() * 2, 1 + r() * 2); }
      });
      return (this._divT = { grass, soil });
    },
    divotOutline(rng, len, wid, jag) {
      const pts = [], n = 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, rr = 1 + (rng() - 0.5) * jag + (i % 3 === 0 ? (rng() - 0.5) * jag : 0);
        // squared-off leading end (where the club exits), rounded trailing end
        const sq = Math.cos(a) > 0 ? 1 : 0.86;
        pts.push(new T.Vector2(Math.sin(a) * wid * rr, Math.cos(a) * len * rr * sq));
      }
      return pts;
    },
    spawnDivot(ball, aim, size, turfColor, depth = 0.6, opts = {}) {
      const lie = opts.lie || "fairway", wet = !!opts.wet;
      const rng = U.mulberry32(Math.floor((ball.x * 131 + ball.y * 71) * 1000) | 0);
      const ux = Math.sin(aim), uy = -Math.cos(aim), rot = -aim;
      const rough = lie === "rough" || lie === "deep", tee = lie === "tee";
      // a 7-iron divot is ~4-5 in long and an inch wide; wedges dig longer and deeper, rough tears ragged and thin
      const len = U.clamp(0.07 * size * (0.8 + depth * 0.5), 0.035, 0.16) * (tee ? 0.75 : 1);
      const wid = U.clamp(len * (0.32 + rng() * 0.08), 0.018, 0.05);
      const thick = (0.012 + 0.016 * depth) * (rough ? 0.8 : 1) * (wet ? 1.2 : 1);
      const jag = rough ? 0.42 : 0.22;
      const outline = this.divotOutline(rng, len, wid, jag);
      const TX = this.divotTex();
      const grp = this.dynGroup || (this.dynGroup = (() => { const g = new T.Group(); this.scene.add(g); return g; })());
      const cx = ball.x + ux * len * 0.95, cy = ball.y + uy * len * 0.95;     // the scar starts at the ball and runs forward
      // --- scar: follows the ground exactly (vertex heights from the terrain), dark soil centre, pale cut edge
      const soilCol = new T.Color(wet ? 0x3e2c1c : 0x5a4129).multiplyScalar(1 - depth * 0.12);
      const sg = new T.ShapeGeometry(new T.Shape(outline));
      const pos = sg.attributes.position, colA = [];
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i), ly = pos.getY(i);
        const wx = cx + ly * ux - lx * uy, wy = cy + ly * uy + lx * ux;   // local x across the line, y along it
        pos.setXYZ(i, wx, this.holeHeight(wx, wy) + 0.004, wy);
        const e = Math.min(1, Math.hypot(lx / wid, ly / len));
        const col = soilCol.clone().lerp(new T.Color(0x8d7a52), Math.pow(e, 5) * 0.55); colA.push(col.r, col.g, col.b);
      }
      sg.setAttribute("color", new T.Float32BufferAttribute(colA, 3)); sg.computeVertexNormals();
      const scarMat = this._scarMat || (this._scarMat = new T.MeshLambertMaterial({ map: TX.soil, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      const scar = new T.Mesh(sg, scarMat); scar.receiveShadow = true; scar.userData.scar = true; grp.add(scar);
      // --- the sod: cut turf on top, soil/root sides and base
      const sod = new T.ExtrudeGeometry(new T.Shape(outline.map((p) => p.clone().multiplyScalar(0.9))), { depth: thick, bevelEnabled: false, steps: 1 });
      sod.rotateX(-Math.PI / 2); sod.translate(0, -thick, 0);
      const top = new T.MeshLambertMaterial({ map: TX.grass, color: new T.Color(rough ? opts.roughColor || turfColor : turfColor) });
      const side = this._sodSide || (this._sodSide = new T.MeshLambertMaterial({ map: TX.soil, color: 0xb59a78 }));
      const chunk = new T.Mesh(sod, [top, side]); chunk.castShadow = true; chunk.receiveShadow = true;
      const z = this.holeHeight(cx, cy);
      chunk.position.set(ball.x + ux * 0.05, z + thick, ball.y + uy * 0.05); chunk.rotation.y = rot;
      grp.add(chunk);
      const sp = (4.2 + rng() * 2.6) * (0.75 + size * 0.25) * (tee ? 0.7 : 1), sideV = (rng() - 0.5) * 1.2;
      (this.divots = this.divots || []).push({ m: chunk, thick, v: new T.Vector3(ux * sp + uy * sideV, 2.4 + rng() * 1.6 + depth, uy * sp - ux * sideV), w: new T.Vector3(5 + rng() * 6, (rng() - 0.5) * 3, (rng() - 0.5) * 3), done: false });
      // --- a few crumbs of soil and grass (small, short-lived)
      this.spawnCrumbs(ball.x + ux * 0.05, ball.y + uy * 0.05, z, ux, uy, Math.round(10 + depth * 14 * (wet ? 1.3 : 1)), turfColor, 0.6 + size * 0.3);
      // keep at most 14 scars on a hole (oldest go first)
      const scars = grp.children.filter((o) => o.userData.scar && o.isMesh);
      while (scars.length > 28) { const o = scars.shift(); grp.remove(o); o.geometry.dispose(); }
    },
    /** Tiny soil and grass crumbs: one instanced mesh per burst, removed after a couple of seconds. */
    spawnCrumbs(x, y, z, ux, uy, n, turfColor, power = 1, sand = null) {
      const geo = this._crumbGeo || (this._crumbGeo = new T.BoxGeometry(1, 0.6, 1));
      const mat = this._crumbMat || (this._crumbMat = new T.MeshLambertMaterial({ color: 0xffffff })); mat.userData.shared = true;   // one shared material for every burst
      const im = new T.InstancedMesh(geo, mat, n);
      const soil = new T.Color(0x5a4129), grass = new T.Color(turfColor || 0x5aa83a), sc = sand ? new T.Color(sand) : null;
      const P = [];
      for (let i = 0; i < n; i++) {
        const sp = (0.5 + Math.random() * 1.4) * power, side = (Math.random() - 0.5) * 0.8;
        P.push({ p: new T.Vector3(x + (Math.random() - 0.5) * 0.04, z + 0.02, y + (Math.random() - 0.5) * 0.04), v: new T.Vector3(ux * sp + uy * side, 0.8 + Math.random() * 1.6 * power, uy * sp - ux * side), s: 0.004 + Math.random() * 0.008, r: Math.random() * 6 });
        im.setColorAt(i, sc ? sc.clone().multiplyScalar(0.85 + Math.random() * 0.2) : Math.random() < 0.75 ? soil.clone().multiplyScalar(0.7 + Math.random() * 0.4) : grass.clone().multiplyScalar(0.75));
      }
      im.instanceColor.needsUpdate = true;
      const grp = this.dynGroup || (this.dynGroup = (() => { const g = new T.Group(); this.scene.add(g); return g; })());
      grp.add(im);
      (this.crumbs = this.crumbs || []).push({ im, P, t: 0 });
    },
    updateCrumbs(dt) {
      if (!this.crumbs || !this.crumbs.length) return;
      const M = this._cm || (this._cm = new T.Matrix4()), Q = this._cq || (this._cq = new T.Quaternion()), E = this._ce || (this._ce = new T.Euler()), Sv = this._cs || (this._cs = new T.Vector3());
      for (const c of this.crumbs) {
        c.t += dt;
        c.P.forEach((q, i) => {
          if (!q.rest) {
            q.v.y -= 9.8 * dt; q.p.addScaledVector(q.v, dt / 0.9144);
            const g = this.holeHeight(q.p.x, q.p.z) + 0.004;
            if (q.p.y < g) { q.p.y = g; q.rest = true; }
          }
          const k = c.t > 1.6 ? Math.max(0, 1 - (c.t - 1.6) / 0.8) : 1;
          E.set(q.r, q.r * 0.7, 0); Q.setFromEuler(E); Sv.setScalar(q.s * k);
          M.compose(q.p, Q, Sv); c.im.setMatrixAt(i, M);
        });
        c.im.instanceMatrix.needsUpdate = true;
        if (c.t > 2.4) c.dead = true;
      }
      for (const c of this.crumbs.filter((c) => c.dead)) { this.dynGroup.remove(c.im); c.im.dispose(); }
      this.crumbs = this.crumbs.filter((c) => !c.dead);
    },
    /** Where the ball lands: a pitch mark on the green, a small scuff on turf, a little crater in sand. */
    pitchMark(x, y, surface, vn) {
      if (!this.holeHeight || vn < 3) return;
      const grp = this.dynGroup || (this.dynGroup = (() => { const g = new T.Group(); this.scene.add(g); return g; })());
      const z = this.holeHeight(x, y);
      if (surface === "water" || surface === "oob") return;
      const sand = surface === "bunker";
      const r = U.clamp(0.018 + vn * 0.0025, 0.02, 0.05) * (sand ? 1.6 : 1);
      const ring = new T.Mesh(new T.RingGeometry(r * 0.35, r, 12), this._pmMat || (this._pmMat = new T.MeshLambertMaterial({ color: 0x3f5a2a, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
      if (sand) { ring.material = this._pmSand || (this._pmSand = new T.MeshLambertMaterial({ color: 0xb8a77f, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); }
      ring.rotation.x = -Math.PI / 2; ring.position.set(x, z + 0.004, y); ring.userData.scar = true; grp.add(ring);
      if (surface !== "green" && surface !== "fringe") this.spawnCrumbs(x, y, z, 0, 0, sand ? 8 : 5, sand ? null : "#4a7a32", 0.35, sand ? (this._bunkerCol || "#efe4cb") : null);
    },
    /** A spray of sand out of the bunker (explosion shots). */
    spawnSand(ball, aim, color, power = 1) {
      const N = 220, pos = new Float32Array(N * 3), vel = [];
      const ux = Math.sin(aim), uy = -Math.cos(aim), z = this.holeHeight(ball.x, ball.y);
      for (let i = 0; i < N; i++) {
        pos[i * 3] = ball.x + (Math.random() - 0.5) * 0.25; pos[i * 3 + 1] = z + 0.03; pos[i * 3 + 2] = ball.y + (Math.random() - 0.5) * 0.25;
        const sp = (2 + Math.random() * 5) * power, side = (Math.random() - 0.5) * 3.2 * power;
        vel.push(new T.Vector3(ux * sp + uy * side, (2.5 + Math.random() * 5.5) * power, uy * sp - ux * side));
      }
      const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3));
      const c = new T.Color(color || "#efe4cb").multiplyScalar(0.86);
      const pts = new T.Points(g, new T.PointsMaterial({ color: c, size: 0.11, transparent: true, opacity: 0.95, depthWrite: false }));
      this.dynGroup = this.dynGroup || (() => { const gg = new T.Group(); this.scene.add(gg); return gg; })();
      this.dynGroup.add(pts);
      (this.sands = this.sands || []).push({ pts, vel, t: 0 });
      // a crater where the club entered the sand
      const scar = new T.Mesh(new T.CircleGeometry(1, 16), new T.MeshLambertMaterial({ color: new T.Color(color || "#efe4cb").multiplyScalar(0.78), transparent: true, opacity: 0.85, depthWrite: false }));
      scar.rotation.x = -Math.PI / 2; scar.rotation.z = -aim; scar.scale.set(0.22, 0.4, 1); scar.position.set(ball.x, z + 0.012, ball.y); this.dynGroup.add(scar);
    },
    updateSand(dt) {
      for (const s of this.sands || []) {
        if (s.done) continue;
        s.t += dt; const a = s.pts.geometry.attributes.position;
        for (let i = 0; i < s.vel.length; i++) {
          const v = s.vel[i]; v.y -= 9.8 * dt; v.multiplyScalar(1 - 0.6 * dt);
          let y = a.getY(i) + v.y * dt / 0.9144; const g = this.holeHeight(a.getX(i), a.getZ(i)) + 0.02;
          if (y < g) { y = g; v.set(0, 0, 0); }
          a.setXYZ(i, a.getX(i) + v.x * dt / 0.9144, y, a.getZ(i) + v.z * dt / 0.9144);
        }
        a.needsUpdate = true;
        s.pts.material.opacity = Math.max(0, 0.95 - Math.max(0, s.t - 1.2) * 0.8);
        if (s.t > 2.6) { s.done = true; this.dynGroup.remove(s.pts); s.pts.geometry.dispose(); }
      }
    },
    clearDivots() { if (this.dynGroup) { for (const c of [...this.dynGroup.children]) { this.dynGroup.remove(c); if (c.geometry && c.geometry !== this._crumbGeo) c.geometry.dispose(); if (c.isInstancedMesh) c.dispose(); for (const m of [].concat(c.material || [])) if (m && !m.userData.shared && m !== this._scarMat && m !== this._sodSide && m !== this._pmMat && m !== this._pmSand && m !== this._crumbMat) m.dispose(); } } this.divots = []; this.sands = []; this.crumbs = []; },
    updateDivots(dt) {
      for (const d of this.divots || []) {
        if (d.done) continue;
        const m = d.m; d.v.y -= 9.8 * dt;
        m.position.addScaledVector(d.v, dt / 0.9144);
        m.rotation.x += d.w.x * dt; m.rotation.y += d.w.y * dt; m.rotation.z += d.w.z * dt;
        const g = this.holeHeight(m.position.x, m.position.z);
        if (m.position.y < g + d.thick && d.v.y < 0) {
          if (Math.abs(d.v.y) > 1.6) { d.v.y *= -0.22; d.v.x *= 0.4; d.v.z *= 0.4; d.w.multiplyScalar(0.35); }
          else {   // settles flat on the turf: usually grass up, sometimes flipped soil-side up
            const flip = Math.random() < 0.3;
            m.rotation.set(flip ? Math.PI : 0, m.rotation.y, 0);
            m.position.y = g + (flip ? d.thick + 0.002 : 0.002);
            d.done = true;
          }
        }
      }
    },

    /** The iconic bits: bridges, clubhouses, the Road Hole hotel and wall, bulkheads, leaderboard, sea cliffs. */
    addLandmarks(grp, H) {
      const hAt = (x, y) => this.holeHeight(x, y);
      const M = (c) => new T.MeshLambertMaterial({ color: c });
      const put = (mesh, x, y, z, rot) => { mesh.position.set(x, z, y); mesh.rotation.y = -rot; mesh.castShadow = true; mesh.receiveShadow = true; grp.add(mesh); return mesh; };
      const roof = (w, d, h, col) => {   // gable roof along x
        const sh = new T.Shape(); sh.moveTo(-d / 2, 0); sh.lineTo(d / 2, 0); sh.lineTo(0, h); sh.closePath();
        const g = new T.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2); g.rotateY(Math.PI / 2);
        return new T.Mesh(g, M(col));
      };
      const windows = (w, h, rows, cols, wall, win) => {
        const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128; const c = cv.getContext("2d");
        c.fillStyle = wall; c.fillRect(0, 0, 256, 128); c.fillStyle = win;
        for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) c.fillRect(8 + k * (240 / cols), 10 + r * (118 / rows), 240 / cols - 12, 118 / rows - 16);
        const tx = new T.CanvasTexture(cv); return new T.MeshLambertMaterial({ map: tx });
      };
      const STY = {
        augusta: { wall: "#f4f1e8", win: "#2f4a35", roof: 0x2f4a35, rows: 2, cols: 9, cupola: true },
        ra:      { wall: "#9b8f7d", win: "#2a2a2e", roof: 0x3d4148, rows: 3, cols: 8 },
        lodge:   { wall: "#efe6d2", win: "#3b4a3c", roof: 0x44523f, rows: 2, cols: 10 },
        tudor:   { wall: "#f2efe6", win: "#3a2a20", roof: 0x3a3a3a, rows: 2, cols: 8, timber: true },
        med:     { wall: "#e8d7b5", win: "#5b4a3a", roof: 0xb5653e, rows: 2, cols: 10 },
      };
      for (const m of H.marks || []) {
        const z = hAt(m.x, m.y), A = m.args;
        if (m.type === "bridge") {            // stone arch footbridge across a burn/creek
          const len = A[0] || 12, wid = A[1] || 2.6, rot = m.rot + (A[2] ?? Math.PI / 2);
          const g2 = new T.Group(), stone = M(0x9d978b);
          const deck = new T.Mesh(new T.BoxGeometry(len, 0.35, wid), stone); deck.position.y = 1.0; g2.add(deck);
          const arch = new T.Mesh(new T.TorusGeometry(len * 0.32, 0.45, 6, 16, Math.PI), stone); arch.scale.set(1, 0.45, wid / 0.9); arch.position.y = 0.2; g2.add(arch);
          for (const sgn of [-1, 1]) { const rail = new T.Mesh(new T.BoxGeometry(len, 0.45, 0.25), stone); rail.position.set(0, 1.35, sgn * (wid / 2 - 0.12)); g2.add(rail); }
          g2.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          g2.position.set(m.x, z - 0.4, m.y); g2.rotation.y = -rot; grp.add(g2);
        } else if (m.type === "clubhouse") {
          const [w = 40, d = 16, h = 9, style = "augusta"] = A, S = STY[style] || STY.augusta;
          const mat = windows(w, h, S.rows, S.cols, S.wall, S.win), plain = M(S.wall);
          const body = new T.Mesh(new T.BoxGeometry(w, h, d), [plain, plain, plain, plain, mat, mat]);
          put(body, m.x, m.y, z + h / 2, m.rot);
          const r = roof(w, d + 1, h * 0.45, S.roof); put(r, m.x, m.y, z + h, m.rot);
          if (S.cupola) { const cu = new T.Mesh(new T.BoxGeometry(2.4, 2.6, 2.4), M(0xffffff)); put(cu, m.x, m.y, z + h * 1.45 + 1.1, m.rot); const ct = roof(2.6, 2.6, 1.6, S.roof); put(ct, m.x, m.y, z + h * 1.45 + 2.4, m.rot); }
          if (S.timber) for (let k = -w / 2 + 2; k < w / 2; k += 3.5) { const b = new T.Mesh(new T.BoxGeometry(0.3, h * 0.9, d + 0.1), M(0x3a2a20)); const ox = Math.cos(m.rot) * k, oy = Math.sin(m.rot) * k; put(b, m.x + ox, m.y + oy, z + h / 2, m.rot); }
        } else if (m.type === "hotel") {       // the big hotel over the Road Hole corner
          const [w = 70, d = 18, h = 16] = A;
          const mat = windows(w, h, 5, 14, "#6f5a48", "#24323a"), plain = M(0x6f5a48);
          put(new T.Mesh(new T.BoxGeometry(w, h, d), [plain, plain, M(0x4a4038), plain, mat, mat]), m.x, m.y, z + h / 2, m.rot);
        } else if (m.type === "sheds") {       // dark-green sheds you drive over on the Road Hole
          const [w = 40, d = 7, h = 4.5] = A;
          put(new T.Mesh(new T.BoxGeometry(w, h, d), M(0x1f3a26)), m.x, m.y, z + h / 2, m.rot);
          put(roof(w, d + 0.6, 1.6, 0x16291b), m.x, m.y, z + h, m.rot);
        } else if (m.type === "wall") {        // old stone wall (behind the 17th green at the Old Course)
          const [len = 40, h = 1.6] = A;
          put(new T.Mesh(new T.BoxGeometry(len, h, 0.7), M(0x8d8577)), m.x, m.y, z + h / 2 - 0.1, m.rot + Math.PI / 2 * (A[2] ? 1 : 0));
        } else if (m.type === "leaderboard") { // big hand-operated leaderboard
          const [w = 14, h = 6] = A;
          const cv = document.createElement("canvas"); cv.width = 512; cv.height = 220; const c = cv.getContext("2d");
          c.fillStyle = "#f7f7f2"; c.fillRect(0, 0, 512, 220); c.fillStyle = "#1f5a33"; c.fillRect(0, 0, 512, 34);
          c.fillStyle = "#fff"; c.font = "bold 24px Georgia"; c.textAlign = "center"; c.fillText("LEADERS", 256, 25);
          c.font = "bold 18px Georgia"; c.textAlign = "left";
          const names = ["SCOTT", "WOODS", "JOHNSON", "MICKELSON", "WATSON", "GILMORE"], sc = [-11, -10, -9, -8, -8, -7];
          names.forEach((nm, i) => { c.fillStyle = "#1a1a1a"; c.fillText(nm, 20, 62 + i * 27); c.fillStyle = "#c62828"; c.fillText(String(-sc[i]), 440, 62 + i * 27); c.strokeStyle = "#ccc"; c.beginPath(); c.moveTo(0, 68 + i * 27); c.lineTo(512, 68 + i * 27); c.stroke(); });
          const board = new T.Mesh(new T.BoxGeometry(w, h, 0.4), [M(0x1f5a33), M(0x1f5a33), M(0x1f5a33), M(0x1f5a33), new T.MeshLambertMaterial({ map: new T.CanvasTexture(cv) }), M(0x1f5a33)]);
          put(board, m.x, m.y, z + 2.2 + h / 2, m.rot + (A[2] ?? 0));
          for (const k of [-w / 2 + 0.6, w / 2 - 0.6]) put(new T.Mesh(new T.BoxGeometry(0.3, 2.4, 0.3), M(0x1f5a33)), m.x + Math.cos(m.rot) * k, m.y + Math.sin(m.rot) * k, z + 1.2, m.rot);
        } else if (m.type === "lighthouse") {  // red-and-white striped octagonal tower with a lantern room (Harbour Town)
          const [h = 30, r = 3.2] = A, bands = 3, g2 = new T.Group();
          for (let k = 0; k < bands * 2; k++) {
            const t0 = k / (bands * 2), t1 = (k + 1) / (bands * 2);
            const seg = new T.Mesh(new T.CylinderGeometry(r * (1 - 0.3 * t1), r * (1 - 0.3 * t0), h * (t1 - t0), 8), M(k % 2 ? 0xffffff : 0xc0322b));
            seg.position.y = h * (t0 + t1) / 2; g2.add(seg);
          }
          const gal = new T.Mesh(new T.CylinderGeometry(r * 0.95, r * 0.95, 0.4, 8), M(0x222222)); gal.position.y = h + 0.2; g2.add(gal);
          const lan = new T.Mesh(new T.CylinderGeometry(r * 0.5, r * 0.5, 2.6, 8), new T.MeshLambertMaterial({ color: 0xfff6c8, emissive: 0x665c2a })); lan.position.y = h + 1.7; g2.add(lan);
          const cap = new T.Mesh(new T.ConeGeometry(r * 0.62, 1.8, 8), M(0x222222)); cap.position.y = h + 3.9; g2.add(cap);
          g2.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          g2.position.set(m.x, z - 0.2, m.y); grp.add(g2);
        } else if (m.type === "bulkhead") {    // railroad-tie wall round an island green
          const g = H.green, mat = new T.MeshLambertMaterial({ color: 0x4a3626, side: T.DoubleSide });
          const wl = (H.water.find((w) => w.island || w.islandLevel) || { level: hAt(g.x, g.y) - 1.2 }).level;
          // the wall follows the island's real shoreline (or a ring if there is none)
          let ol = H.islandPoly;
          if (!ol) { ol = []; const r = (A[0] ?? (g.r + 3.5)); for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2; ol.push({ x: g.x + Math.cos(a) * r, y: g.y + Math.sin(a) * r }); } }
          const ps = [], id = [];
          ol.forEach((p) => { ps.push(p.x, wl - 0.4, p.y, p.x, Math.max(wl + 0.25, hAt(p.x, p.y) - 0.05), p.y); });
          for (let i = 0; i < ol.length; i++) { const j = (i + 1) % ol.length, a = i * 2, b = j * 2; id.push(a, b, a + 1, b, b + 1, a + 1); }
          const gq = new T.BufferGeometry(); gq.setAttribute("position", new T.Float32BufferAttribute(ps, 3)); gq.setIndex(id); gq.computeVertexNormals();
          const wall = new T.Mesh(gq, mat); wall.castShadow = true; grp.add(wall);
        }
      }
      // sea cliffs: rocks along the cliff edge
      const rock = M(0x8a8478), rk = U.mulberry32(7);
      for (const sea of H.seas || []) {
        for (let s = sea.s0 - 20; s < sea.s1 + 20; s += 3) {
          const c0 = H.at(Math.max(0, Math.min(H.total, s))), n0 = H.nrm(Math.max(0, Math.min(H.total, s)));
          for (let k = 0; k < 2; k++) {
            const off = sea.side * (H.seaEdge(sea, s) + rk() * 6), x = c0.x + n0.x * off, y = c0.y + n0.y * off;
            const b = new T.Mesh(new T.DodecahedronGeometry(0.8 + rk() * 1.6, 0), rock);
            b.position.set(x, hAt(x, y) + 0.2, y); b.rotation.set(rk() * 3, rk() * 3, rk() * 3); b.scale.y = 0.6 + rk() * 0.6; b.castShadow = true; grp.add(b);
          }
        }
      }
    },

    /**
     * v30 fantasy worlds. Everything here is low-poly, shares geometry/materials and sits outside the playing
     * corridor (out of bounds / deep areas or beyond the terrain), so it never blocks a legitimate shot.
     *   volcanic     : open ocean, volcanic islands and a smoking volcano, black rock formations, steam vents, waterfalls
     *   alpine       : snow-capped peaks, forested ridges, drifting valley cloud, chalets, waterfalls
     *   futuredesert : red sandstone mesas and dunes, glass towers, glowing rings and monoliths, solar mirrors
     */
    fantasyScenery(grp, H, cx, cz, R, minH) {
      const FK = H.course.theme.fantasy, rng = U.mulberry32((H.course.seed || 1) * 97 + H.index * 13);
      const C = this._fanCache || (this._fanCache = {});
      const share = (x) => { x.userData.shared = true; return x; };
      const L = (c) => C["l" + c] || (C["l" + c] = share(new T.MeshLambertMaterial({ color: c, flatShading: true })));
      const geo = (k, f) => C[k] || (C[k] = share(f()));
      const hAt = (x, y) => this.holeHeight(x, y);
      // spots for props: outside the playing corridor, never on fairway/green/tee/bunker/water
      const outside = (x, y, pad = 6) => {
        const sf = H.surfaceAt(x, y);
        if (sf !== "oob" && sf !== "deep") return false;
        if (H.waterAt && H.waterAt(x, y)) return false;
        if (Math.hypot(x - H.green.x, y - H.green.y) < H.green.r + 28 || Math.hypot(x - H.tee.x, y - H.tee.y) < 45) return false;
        const s0 = Math.max(0, Math.min(H.total, ((x - H.tee.x) * (H.green.x - H.tee.x) + (y - H.tee.y) * (H.green.y - H.tee.y)) / Math.max(1, H.total * H.total) * H.total));
        const c0 = H.at(s0); return Math.hypot(x - c0.x, y - c0.y) > H.w / 2 + (H.roughW || 8) + pad;
      };
      const sideSpot = (minOff, maxOff) => {
        const s0 = 20 + rng() * (H.total - 30), c0 = H.at(s0), n0 = H.nrm(s0), side = rng() < 0.5 ? -1 : 1, off = side * (minOff + rng() * (maxOff - minOff));
        return { x: c0.x + n0.x * off, y: c0.y + n0.y * off, rot: Math.atan2(n0.y, n0.x) };
      };
      const ring = (k, n, r0, r1, make) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + rng() * 0.25, rr = r0 + rng() * (r1 - r0); make(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, a, i); } };
      const place = (m, x, y, z) => { m.position.set(x, z, y); grp.add(m); return m; };
      this.steam = []; this.falls = this.falls || [];

      // --- reusable pieces -----------------------------------------------------------
      const cone = geo("cone", () => new T.ConeGeometry(1, 1, 9, 3, false));
      const rockG = geo("rock", () => new T.DodecahedronGeometry(1, 0));
      const steamTex = C.steam || (C.steam = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, "rgba(255,255,255,.75)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })());
      const puff = (x, y, z, scale, warm) => {
        const sp = new T.Sprite(new T.SpriteMaterial({ map: steamTex, color: warm ? 0xe8d8cf : 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, fog: true }));
        sp.scale.set(scale, scale, 1); place(sp, x, y, z); this.steam.push({ sp, x, y, z0: z, ph: rng() * 6, s: scale, rise: scale * 0.9 });
      };
      const fallTex = C.fall || (C.fall = (() => { const c = document.createElement("canvas"); c.width = 32; c.height = 128; const g = c.getContext("2d"); g.fillStyle = "#cfe9f5"; g.fillRect(0, 0, 32, 128);
        for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`; g.fillRect(Math.random() * 32, Math.random() * 128, 1 + Math.random() * 2, 6 + Math.random() * 18); }
        const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; return t; })());
      this.fallTex = fallTex;
      const waterfall = (x, y, h, w, rot, rockCol) => {
        const z = hAt(x, y);
        const cliff = new T.Mesh(new T.BoxGeometry(w * 3.2, h * 1.15, w * 1.6), L(rockCol)); cliff.rotation.y = -rot; place(cliff, x, y, z + h * 0.5); cliff.castShadow = true;
        const fall = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0.92, fog: true }));
        fall.rotation.y = -rot + Math.PI / 2; const fx = x + Math.cos(rot) * (w * 0.82), fy = y + Math.sin(rot) * (w * 0.82); place(fall, fx, fy, z + h * 0.5);
        const pool = new T.Mesh(new T.CircleGeometry(w * 1.3, 16), new T.MeshLambertMaterial({ color: 0xe8f6fb, transparent: true, opacity: 0.55, depthWrite: false })); pool.rotation.x = -Math.PI / 2;
        const px = x + Math.cos(rot) * (w * 1.7), py = y + Math.sin(rot) * (w * 1.7); place(pool, px, py, hAt(px, py) + 0.15);
        puff(px, py, hAt(px, py) + 2, w * 1.4, false);
      };

      if (FK === "volcanic") {
        // islands on the horizon, one big smoking volcano
        const islandMat = L(0x2b2724), greenMat = L(0x2f5a2a);
        ring("isl", 7, R * 0.9, R * 1.8, (x, y, a, i) => {
          const r0 = 120 + rng() * 220, h0 = 90 + rng() * 180, big = i === 2;
          const c1 = new T.Mesh(cone, islandMat); c1.scale.set(r0 * (big ? 1.6 : 1), h0 * (big ? 2.4 : 1), r0 * (big ? 1.4 : 0.9)); place(c1, x, y, minH - 3 + h0 * (big ? 1.2 : 0.5));
          const c2 = new T.Mesh(cone, greenMat); c2.scale.set(r0 * 1.12 * (big ? 1.6 : 1), h0 * 0.35, r0 * 1.0 * (big ? 1.4 : 0.9)); place(c2, x, y, minH - 3 + h0 * 0.17);
          if (big) { const top = minH - 3 + h0 * 2.4; for (let k = 0; k < 5; k++) puff(x + (rng() - 0.5) * 30, y + (rng() - 0.5) * 30, top + 20 + k * 45, 90 + k * 30, true);
            const glow = new T.Mesh(new T.SphereGeometry(r0 * 0.18, 10, 6), new T.MeshBasicMaterial({ color: 0xff5a1a, fog: true })); place(glow, x, y, top - 4); }
        });
        // black rock formations and lava fields beside the holes
        for (let k = 0; k < 46; k++) {
          const p = sideSpot(H.w / 2 + (H.roughW || 8) + 8, H.w / 2 + (H.roughW || 8) + (H.deepW || 30) + 40);
          if (!outside(p.x, p.y)) continue;
          const r0 = 1.2 + rng() * (k % 6 === 0 ? 7 : 3), rk = new T.Mesh(rockG, L(rng() < 0.5 ? 0x1d1a18 : 0x332d29));
          rk.scale.set(r0, r0 * (0.5 + rng() * 0.9), r0 * (0.7 + rng() * 0.5)); rk.rotation.set(rng() * 3, rng() * 3, rng() * 3); rk.castShadow = r0 > 2.5; rk.receiveShadow = true;
          place(rk, p.x, p.y, hAt(p.x, p.y) + r0 * 0.15);
        }
        // steam vents from the ravines / craters on this hole (dips)
        for (const b of H.bumps || []) if (b.h < 0) for (let k = 0; k < 3; k++) puff(b.x + (rng() - 0.5) * b.rx, b.y + (rng() - 0.5) * b.ry, hAt(b.x, b.y) + 2 + k * 5, 10 + rng() * 8, true);
        if (H.index % 3 === 1) { const p = sideSpot(H.w / 2 + 40, H.w / 2 + 70); if (outside(p.x, p.y)) waterfall(p.x, p.y, 16 + rng() * 10, 4, p.rot + (rng() < 0.5 ? 0 : Math.PI), 0x26221f); }
      } else if (FK === "alpine") {
        // snow-capped peaks all round, forested ridges in front
        const rockM = L(0x6b7178), snowM = L(0xf4f7fb), forestM = L(0x1c3524);
        ring("peak", 14, R * 1.05, R * 1.9, (x, y) => {
          const r0 = 260 + rng() * 300, h0 = 420 + rng() * 520;
          const p1 = new T.Mesh(cone, rockM); p1.scale.set(r0, h0, r0 * (0.7 + rng() * 0.5)); p1.rotation.y = rng() * 3; place(p1, x, y, minH - 10 + h0 * 0.5);
          const p2 = new T.Mesh(cone, snowM); p2.scale.set(r0 * 0.47, h0 * 0.44, r0 * 0.47 * (p1.scale.z / r0) * 1.02); p2.rotation.y = p1.rotation.y; place(p2, x, y, minH - 10 + h0 * 0.78 + 2);
        });
        ring("ridge", 16, R * 0.7, R * 1.05, (x, y) => { const r0 = 140 + rng() * 140, h0 = 90 + rng() * 120; const f = new T.Mesh(cone, forestM); f.scale.set(r0, h0, r0 * 0.8); place(f, x, y, minH - 10 + h0 * 0.45); });
        // valley cloud drifting below the elevated tees
        const fogTex = C.fogT || (C.fogT = steamTex);
        for (let k = 0; k < 7; k++) { const a = rng() * 6.28, rr = R * (0.45 + rng() * 0.4); const sp = new T.Sprite(new T.SpriteMaterial({ map: fogTex, color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false })); sp.scale.set(260, 60, 1); place(sp, cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, minH + 6 + rng() * 20); this.steam.push({ sp, x: sp.position.x, y: sp.position.z, z0: sp.position.y, ph: rng() * 6, s: 260, drift: true }); }
        // chalets near the tee or green
        for (let k = 0; k < 2; k++) {
          const near = k ? H.green : H.tee, a = rng() * 6.28, x = near.x + Math.cos(a) * 55, y = near.y + Math.sin(a) * 55; if (!outside(x, y, 14)) continue;
          const gC = new T.Group(), w = 10 + rng() * 6, d = 9, hh = 4;
          const body = new T.Mesh(new T.BoxGeometry(w, hh, d), L(0x7a5236)); body.position.y = hh / 2; gC.add(body);
          const rf = new T.Mesh(new T.ConeGeometry(Math.max(w, d) * 0.78, 6, 4), L(0x3b3f46)); rf.rotation.y = Math.PI / 4; rf.scale.set(1, 1, d / w); rf.position.y = hh + 3; gC.add(rf);
          gC.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); gC.rotation.y = rng() * 3; place(gC, x, y, hAt(x, y) - 0.2);
        }
        if (H.index === 6) { const g0 = H.green, b0 = H.tan(H.total); waterfall(g0.x + b0.x * (g0.r + 30), g0.y + b0.y * (g0.r + 30), 26, 6, Math.atan2(-b0.y, -b0.x), 0x5b6066); }
        else if (H.index % 4 === 1) { const p = sideSpot(H.w / 2 + 45, H.w / 2 + 80); if (outside(p.x, p.y)) waterfall(p.x, p.y, 20 + rng() * 14, 4.5, p.rot + (rng() < 0.5 ? 0 : Math.PI), 0x5b6066); }
        for (let k = 0; k < 24; k++) { const p = sideSpot(H.w / 2 + (H.roughW || 8) + 10, H.w / 2 + 70); if (!outside(p.x, p.y)) continue; const r0 = 1 + rng() * 3.5, rk = new T.Mesh(rockG, L(0x7b8087)); rk.scale.set(r0, r0 * 0.7, r0); rk.rotation.set(rng(), rng() * 3, rng()); rk.castShadow = r0 > 2.5; place(rk, p.x, p.y, hAt(p.x, p.y)); }
      } else if (FK === "futuredesert") {
        // sandstone mesas and buttes, layered red bands
        const bandTex = C.band || (C.band = (() => { const c = document.createElement("canvas"); c.width = 8; c.height = 64; const g = c.getContext("2d"); for (let y = 0; y < 64; y++) { const v = 0.75 + 0.25 * Math.sin(y * 0.9) + (Math.random() - 0.5) * 0.12; g.fillStyle = `rgb(${Math.round(185 * v)},${Math.round(92 * v)},${Math.round(56 * v)})`; g.fillRect(0, y, 8, 1); } return new T.CanvasTexture(c); })());
        const mesaM = C.mesaM || (C.mesaM = share(new T.MeshLambertMaterial({ map: bandTex, flatShading: true })));
        const mesaG = geo("mesa", () => new T.CylinderGeometry(0.82, 1, 1, 7, 1));
        ring("mesa", 12, R * 0.85, R * 1.7, (x, y) => { const r0 = 60 + rng() * 160, h0 = 60 + rng() * 140; const m = new T.Mesh(mesaG, mesaM); m.scale.set(r0, h0, r0 * (0.6 + rng() * 0.5)); m.rotation.y = rng() * 3; place(m, x, y, minH - 4 + h0 / 2); });
        const duneM = L(0xd9a35f), sph = geo("sph", () => new T.SphereGeometry(1, 14, 7));
        ring("dune", 18, R * 0.6, R * 1.1, (x, y) => { const r0 = 80 + rng() * 120; const d0 = new T.Mesh(sph, duneM); d0.scale.set(r0, 14 + rng() * 22, r0 * 0.5); d0.rotation.y = rng() * 3; place(d0, x, y, minH - 6); });
        // glass towers + light strips, a floating glowing ring, monolith and solar mirrors
        const glass = C.glass || (C.glass = share(new T.MeshStandardMaterial({ color: 0x7fc4f0, roughness: 0.12, metalness: 0.45, emissive: 0x0c2a44 })));
        const neon = C.neon || (C.neon = share(new T.MeshBasicMaterial({ color: 0xffa64d })));
        const cyan = C.cyan || (C.cyan = share(new T.MeshBasicMaterial({ color: 0x4fe0ff })));
        const box = geo("box", () => new T.BoxGeometry(1, 1, 1));
        for (let k = 0; k < 4; k++) {
          const near = k % 2 ? H.green : H.tee, a = rng() * 6.28, rr = 90 + rng() * 90, x = near.x + Math.cos(a) * rr, y = near.y + Math.sin(a) * rr; if (!outside(x, y, 30)) continue;
          const w = 16 + rng() * 14, hh = 40 + rng() * 90, z = hAt(x, y);
          const tw = new T.Mesh(box, glass); tw.scale.set(w, hh, w * 0.8); tw.rotation.y = rng() * 3; tw.castShadow = true; place(tw, x, y, z + hh / 2);
          for (let q = 1; q < 4; q++) { const st = new T.Mesh(box, q % 2 ? neon : cyan); st.scale.set(w * 1.02, 0.5, w * 0.82); st.rotation.y = tw.rotation.y; place(st, x, y, z + hh * (q / 4)); }
        }
        if (H.index % 2 === 0) { const p = sideSpot(H.w / 2 + 50, H.w / 2 + 90); if (outside(p.x, p.y, 20)) { const rg = new T.Mesh(new T.TorusGeometry(18, 0.9, 6, 40), neon); rg.rotation.x = Math.PI / 2 - 0.25; place(rg, p.x, p.y, hAt(p.x, p.y) + 30); this.steam.push({ sp: rg, x: p.x, y: p.y, z0: rg.position.y, ph: rng() * 6, s: 1, spin: true }); } }
        if (H.index % 3 === 0) { const p = sideSpot(H.w / 2 + 40, H.w / 2 + 70); if (outside(p.x, p.y, 16)) { const mo = new T.Mesh(box, L(0x1a1a22)); mo.scale.set(3, 24, 1.2); mo.castShadow = true; place(mo, p.x, p.y, hAt(p.x, p.y) + 12); const e1 = new T.Mesh(box, cyan); e1.scale.set(3.1, 0.3, 1.3); place(e1, p.x, p.y, hAt(p.x, p.y) + 23.5); } }
        for (let k = 0; k < 18; k++) { const p = sideSpot(H.w / 2 + (H.roughW || 6) + 10, H.w / 2 + 80); if (!outside(p.x, p.y)) continue; const r0 = 2 + rng() * 6, rk = new T.Mesh(rockG, L(rng() < 0.5 ? 0xa24f2c : 0xc06a3a)); rk.scale.set(r0, r0 * (0.8 + rng() * 1.4), r0 * 0.8); rk.rotation.set(rng() * 0.4, rng() * 3, rng() * 0.4); rk.castShadow = true; place(rk, p.x, p.y, hAt(p.x, p.y) + r0 * 0.3); }
        // solar mirror field on some holes
        if (H.index % 4 === 1) { const p = sideSpot(H.w / 2 + 60, H.w / 2 + 90); if (outside(p.x, p.y, 25)) for (let a2 = 0; a2 < 4; a2++) for (let b2 = 0; b2 < 4; b2++) { const x = p.x + a2 * 6, y = p.y + b2 * 6; const mm = new T.Mesh(box, glass); mm.scale.set(4.5, 0.2, 3); mm.rotation.set(-0.6, p.rot, 0); place(mm, x, y, hAt(x, y) + 2); } }
      }
    },

    /**
     * Fill the land past the tree lines: homes / condos / resort blocks in the course's architectural style,
     * and white hospitality chalets on the tour stops' feature holes (par 3s and the closing stretch).
     */
    addSurroundings(grp, H) {
      const C0 = H.course, th = C0.theme, id = C0.id;
      if (!C0.holes || C0.id === "range" || C0.id === "pgreen" || th.fantasy) return;   // fantasy courses build their own world
      const key = th.key || ({ stadium: "southern", cliffs: "coastal", oldlinks: "links", oaks: "parkland", pine: "parkland", links: "coastal", magnolia: "none" })[id] || "parkland";
      const DENS = { parkland: 0.55, southern: 0.8, coastal: 0.45, desert: 0.7, tropical: 0.45, links: 0.18, sandhills: 0.3, none: 0 }[key] ?? 0.4;
      const STY = {
        parkland: { walls: ["#8a4a3a", "#ece8df", "#9aa3a8", "#d8c9a8", "#6f7d86"], roof: ["#3b3f44", "#2f3a2f", "#4a3a32"], kind: "gable", storeys: [2, 2, 3], chimney: true },
        sandhills: { walls: ["#f2efe8", "#e6dcc8", "#c9b79a"], roof: ["#3b3f44", "#55493d"], kind: "gable", storeys: [1, 2] },
        southern: { walls: ["#efe2c8", "#f4efe6", "#e8d3b0", "#f1e4d4", "#dfe8ea"], roof: ["#b5653e", "#a95a38", "#c27a4e"], kind: "hip", storeys: [1, 2, 2], pool: true },
        coastal: { walls: ["#f4f1ea", "#dfe3e6", "#e8dcc6", "#c9d3d8"], roof: ["#5a6470", "#3b3f44", "#7a5a44"], kind: "hip", storeys: [2, 2, 3], pool: true },
        desert: { walls: ["#d9b48a", "#c99b6c", "#e3c7a1", "#b98d62"], roof: ["#9a6a48"], kind: "flat", storeys: [1, 1, 2], pool: true },
        tropical: { walls: ["#f4f1ea", "#efe6d6"], roof: ["#a8553a", "#7a3a2a"], kind: "hip", storeys: [3, 4, 5] },
        links: { walls: ["#f2efe8", "#e8e2d4", "#b8b0a0"], roof: ["#4a4f55", "#3b3f44"], kind: "gable", storeys: [1, 2] },
      }[key];
      const rng = U.mulberry32((C0.seed || 1) * 131 + H.index * 17);
      const mats = this._surMats || (this._surMats = {});
      const M = (col) => mats[col] || (mats[col] = new T.MeshLambertMaterial({ color: col }));
      const winTex = (wall, rows, cols) => {
        const k = "w" + wall + rows + cols; if (mats[k]) return mats[k];
        const cv = document.createElement("canvas"); cv.width = 128; cv.height = 64 * rows; const g = cv.getContext("2d");
        g.fillStyle = wall; g.fillRect(0, 0, 128, cv.height);
        for (let r = 0; r < rows; r++) for (let k2 = 0; k2 < cols; k2++) { const x = 8 + k2 * (112 / cols), y = 14 + r * 64; g.fillStyle = "#26323a"; g.fillRect(x, y, 112 / cols - 10, 34); g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x, y, 112 / cols - 10, 6); g.fillStyle = "#f4f4f2"; g.fillRect(x - 2, y + 34, 112 / cols - 6, 3); }
        const t = new T.CanvasTexture(cv); return (mats[k] = new T.MeshLambertMaterial({ map: t }));
      };
      const roofGable = (w, d, h, col) => { const sh = new T.Shape(); sh.moveTo(-d / 2 - 0.4, 0); sh.lineTo(d / 2 + 0.4, 0); sh.lineTo(0, h); sh.closePath(); const g = new T.ExtrudeGeometry(sh, { depth: w + 0.8, bevelEnabled: false }); g.translate(0, 0, -(w + 0.8) / 2); g.rotateY(Math.PI / 2); return new T.Mesh(g, M(col)); };
      const roofHip = (w, d, h, col) => { const g = new T.ConeGeometry(Math.SQRT1_2, 1, 4, 1); g.rotateY(Math.PI / 4); g.scale(w + 1, h, d + 1); g.translate(0, h / 2, 0); return new T.Mesh(g, M(col)); };
      const house = (x, y, rot) => {
        if (!STY) return;
        const storeys = STY.storeys[Math.floor(rng() * STY.storeys.length)], w = 10 + rng() * 8 + (key === "tropical" ? 18 : 0), d = 8 + rng() * 5, h = storeys * 3.2;
        const wall = STY.walls[Math.floor(rng() * STY.walls.length)], rc = STY.roof[Math.floor(rng() * STY.roof.length)];
        const gH = new T.Group(), z = this.holeHeight(x, y) - 0.3;
        const wm = winTex(wall, storeys, Math.max(3, Math.round(w / 4))), plain = M(wall);
        const body = new T.Mesh(new T.BoxGeometry(w, h, d), [plain, plain, plain, plain, wm, wm]); body.position.y = h / 2; gH.add(body);
        if (STY.kind === "gable") { const r = roofGable(w, d, 2 + rng() * 1.6, rc); r.position.y = h; gH.add(r); }
        else if (STY.kind === "hip") { const r = roofHip(w, d, 1.8 + rng(), rc); r.position.y = h; gH.add(r); }
        else { const par = new T.Mesh(new T.BoxGeometry(w + 0.4, 0.7, d + 0.4), M(rc)); par.position.y = h + 0.3; gH.add(par); }
        if (STY.chimney && rng() < 0.6) { const ch = new T.Mesh(new T.BoxGeometry(1, 3, 1), M("#6a3a2e")); ch.position.set(w * 0.3, h + 1.6, 0); gH.add(ch); }
        if (STY.pool && rng() < 0.6) { const pool = new T.Mesh(new T.BoxGeometry(w * 0.5, 0.15, 4), M("#3fb6d8")); pool.position.set(0, 0.35, d / 2 + 3.5); gH.add(pool); const deck = new T.Mesh(new T.BoxGeometry(w * 0.7, 0.1, 6), M("#e8dcc4")); deck.position.set(0, 0.28, d / 2 + 3.5); gH.add(deck); }
        gH.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        gH.position.set(x, z, y); gH.rotation.y = -rot; grp.add(gH);
      };
      // homes line both sides, past the deep rough and tree line
      if (DENS > 0 && STY) {
        const outer = H.w / 2 + (H.roughW || 8) + (H.deepW || 20);
        for (let s = 25; s < H.total - 5; s += 20 + rng() * 10) for (const side of [-1, 1]) {
          if (rng() > DENS) continue;
          const c0 = H.at(s), n0 = H.nrm(s), off = side * (outer + 18 + rng() * 18), x = c0.x + n0.x * off, y = c0.y + n0.y * off;
          const sf = H.surfaceAt(x, y);
          if (sf !== "oob" && sf !== "deep") continue;
          if (H.waterAt && H.waterAt(x, y)) continue;
          if (Math.hypot(x - H.green.x, y - H.green.y) < H.green.r + 35 || Math.hypot(x - H.tee.x, y - H.tee.y) < 25) continue;
          if ((H.trees || []).some((t) => Math.hypot(t.x - x, t.y - y) < 5)) continue;
          house(x, y, Math.atan2(n0.y, n0.x) + (side > 0 ? Math.PI : 0) + Math.PI / 2);
        }
      }
      // hospitality chalets on tour stops: par 3s, 16-18 and every few holes, behind or beside the green
      if (C0.tipsYds && (H.par === 3 || H.index >= C0.holes.length - 3 || H.index % 5 === 2)) {
        const tent = new T.MeshLambertMaterial({ color: 0xf7f7f4 }), glass = M("#2a3540"), trim = M("#1d3a5c");
        const g0 = H.green, back = H.tan(H.total), side = H.nrm(H.total);
        for (const [fb, fs] of [[1, 0], [0.35, 1], [0.35, -1]]) {
          if (fs && rng() < 0.4) continue;
          const dist = g0.r + 26 + rng() * 10, x = g0.x + back.x * dist * fb + side.x * fs * dist, y = g0.y + back.y * dist * fb + side.y * fs * dist;
          const sf = H.surfaceAt(x, y); if (sf === "water" || sf === "green" || sf === "fairway" || (H.waterAt && H.waterAt(x, y))) continue;
          const w = 30 + rng() * 14, d = 11, gT = new T.Group(), z = this.holeHeight(x, y);
          const base = new T.Mesh(new T.BoxGeometry(w, 4.2, d), [tent, tent, tent, tent, glass, tent]); base.position.y = 2.1; gT.add(base);
          const band = new T.Mesh(new T.BoxGeometry(w + 0.2, 0.6, d + 0.2), trim); band.position.y = 4.1; gT.add(band);
          const n = Math.max(2, Math.round(w / 9));
          for (let k = 0; k < n; k++) { const pk = new T.Mesh(new T.ConeGeometry(d * 0.72, 3.2, 4), tent); pk.rotation.y = Math.PI / 4; pk.scale.set(w / n / d * 1.0, 1, 1); pk.position.set(-w / 2 + (k + 0.5) * (w / n), 4.4 + 1.6, 0); gT.add(pk); }
          const deck = new T.Mesh(new T.BoxGeometry(w, 0.4, 4), M("#8a6a4a")); deck.position.set(0, 0.2, -d / 2 - 2); gT.add(deck);
          gT.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          gT.position.set(x, z - 0.2, y); gT.rotation.y = -Math.atan2(g0.y - y, g0.x - x) + Math.PI / 2; grp.add(gT);
        }
      }
    },

    /** Practice venues: Topgolf (bays + glowing scoring rings) or the Titleist Performance Institute (studio building, bays, data screen). */
    rangeVenue(kind, H) {
      const grp = this.holeGroup; if (!grp) return;
      const hz = (x, y) => H.heightAt(x, y), tee = H.tee, dir = H.tan(10), nrm = H.nrm(10);
      const M = (c, e) => new T.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: e || 0x000000, emissiveIntensity: e ? 0.8 : 0 });
      const put = (m, x, y, z, rot) => { m.position.set(x, z, y); m.rotation.y = rot || 0; m.castShadow = m.receiveShadow = true; grp.add(m); return m; };
      const back = (d) => ({ x: tee.x - dir.x * d, y: tee.y - dir.y * d }), rotFace = -Math.atan2(dir.y, dir.x) + Math.PI / 2;
      if (kind === "topgolf") {
        // the bays: a three-level building behind you, with bay dividers along the front
        const b = back(24), w = 110;
        const body = put(new T.Mesh(new T.BoxGeometry(w, 13, 10), M(0x2a2e35)), b.x, b.y, hz(b.x, b.y) + 6.5, rotFace);
        for (let lv = 0; lv < 3; lv++) { const strip = put(new T.Mesh(new T.BoxGeometry(w + 0.4, 0.5, 10.4), M(0x1d6fd6, 0x1d6fd6)), b.x, b.y, hz(b.x, b.y) + 1.2 + lv * 4.2, rotFace); }
        for (let k = -w / 2; k <= w / 2; k += 5) { const p = { x: b.x + nrm.x * k, y: b.y + nrm.y * k }; put(new T.Mesh(new T.BoxGeometry(0.3, 13, 2), M(0xf4f4f4)), p.x + dir.x * 5.5, p.y + dir.y * 5.5, hz(p.x, p.y) + 6.5, rotFace); }
        // netting poles down both sides
        for (const sd of [-1, 1]) for (let d = 0; d < 230; d += 25) { const p = { x: tee.x + dir.x * d + nrm.x * sd * 60, y: tee.y + dir.y * d + nrm.y * sd * 60 }; put(new T.Mesh(new T.CylinderGeometry(0.25, 0.3, 30, 8), M(0xdddddd)), p.x, p.y, hz(p.x, p.y) + 15); }
        // scoring rings
        const TG = [["Red", 20, 0xe53935, 10, 9], ["Yellow", 50, 0xfbc02d, 15, 9], ["Green", 75, 0x43a047, 20, 11], ["Blue", 110, 0x1e88e5, 25, 13], ["Brown", 140, 0x8d6e63, 30, 14], ["White", 175, 0xf5f5f5, 35, 15], ["Pink", 215, 0xec407a, 40, 17]];
        this.tgTargets = [];
        TG.forEach(([name, d, col, pts, r], i) => {
          const lat = (i % 2 ? 1 : -1) * (i > 2 ? 14 : 6) * (i % 3 === 0 ? 0 : 1), x = tee.x + dir.x * d + nrm.x * lat, y = tee.y + dir.y * d + nrm.y * lat, z = hz(x, y);
          this.tgTargets.push({ name, x, y, r, pts });
          for (const [rr, w2] of [[r, 1.2], [r * 0.66, 1.0], [r * 0.33, 0.9]]) { const ring = new T.Mesh(new T.TorusGeometry(rr, 0.35 * w2, 8, 48), M(col, col)); ring.rotation.x = -Math.PI / 2; ring.position.set(x, z + 0.25, y); grp.add(ring); }
          const flag = put(new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 6, 8), M(col, col)), x, y, z + 3);
          const cap = put(new T.Mesh(new T.SphereGeometry(0.8, 12, 8), M(col, col)), x, y, z + 6.2);
        });
      } else if (kind === "tpi") {
        // a modern performance studio behind the tee line, glass front, plus a data screen
        const b = back(30);
        put(new T.Mesh(new T.BoxGeometry(46, 9, 16), M(0xe9ecef)), b.x, b.y, hz(b.x, b.y) + 4.5, rotFace);
        put(new T.Mesh(new T.BoxGeometry(40, 6, 0.4), new T.MeshStandardMaterial({ color: 0x1b2a38, roughness: 0.05, metalness: 0.6 })), b.x + dir.x * 8.2, b.y + dir.y * 8.2, hz(b.x, b.y) + 4, rotFace);
        put(new T.Mesh(new T.BoxGeometry(48, 0.8, 18), M(0x2b2e33)), b.x, b.y, hz(b.x, b.y) + 9.3, rotFace);
        const cv = document.createElement("canvas"); cv.width = 512; cv.height = 256; const g = cv.getContext("2d");
        g.fillStyle = "#0b1118"; g.fillRect(0, 0, 512, 256); g.fillStyle = "#e53935"; g.fillRect(0, 0, 512, 40); g.fillStyle = "#fff"; g.font = "bold 26px system-ui"; g.fillText("PERFORMANCE INSTITUTE", 18, 29);
        g.font = "22px system-ui"; ["BALL SPEED", "LAUNCH", "SPIN", "CARRY"].forEach((t, i) => { g.fillStyle = "#8fb3d1"; g.fillText(t, 18 + (i % 2) * 250, 90 + Math.floor(i / 2) * 90); g.fillStyle = "#fff"; g.fillText("— —", 18 + (i % 2) * 250, 124 + Math.floor(i / 2) * 90); });
        const s = { x: tee.x + nrm.x * 9 + dir.x * 3, y: tee.y + nrm.y * 9 + dir.y * 3 };
        put(new T.Mesh(new T.BoxGeometry(6, 3.2, 0.3), [M(0x111), M(0x111), M(0x111), M(0x111), new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv) }), M(0x111)]), s.x, s.y, hz(s.x, s.y) + 2.6, rotFace + Math.PI);
        for (const k of [-1.8, 1.8]) put(new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 1.6, 6), M(0x222)), s.x + nrm.x * k, s.y + nrm.y * k, hz(s.x, s.y) + 0.8);
        // hitting bays with mats either side
        for (const k of [-16, -8, 8, 16]) { const p = { x: tee.x + nrm.x * k, y: tee.y + nrm.y * k }; put(new T.Mesh(new T.BoxGeometry(2, 0.06, 3), M(0x2f6b3a)), p.x, p.y, hz(p.x, p.y) + 0.03, rotFace); }
      }
    },

    /** Practice-range target greens: little flags. */
    addTargets(grp, H) {
      for (const t of H.targets || []) {
        const z = H.heightAt(t.x, t.y);
        const pole = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 2.6, 6), new T.MeshLambertMaterial({ color: 0xffffff }));
        pole.position.set(t.x, z + 1.3, t.y); grp.add(pole);
        const fl = new T.Mesh(new T.PlaneGeometry(0.8, 0.5), new T.MeshLambertMaterial({ color: 0xf2c94c, side: T.DoubleSide }));
        fl.position.set(t.x + 0.4, z + 2.35, t.y); grp.add(fl);
      }
    },

    addShrubs(grp, shrubs) {
      // flowering bushes (azaleas) use the real model when it has loaded
      const MD = Golf.Models && Golf.Models.ready && this.quality !== "low" ? Golf.Models : null;
      if (MD && MD.has("azalea")) {
        const fl = shrubs.filter((s) => s.flower);
        if (fl.length && fl.length < 900) {
          const P = MD.get("azalea"), dummy = new T.Object3D(), vc = (map) => new T.MeshLambertMaterial(map ? { color: 0xffffff, vertexColors: true, map, alphaTest: 0.5, side: T.DoubleSide } : { color: 0xffffff, vertexColors: true });
          const place = (s, d) => { d.position.set(s.x, s.base - 0.05, s.y); d.rotation.set(0, s.v * 6.283, 0); d.scale.set(s.r * 1.05, s.h * 1.25, s.r * 1.05 * (0.85 + s.v * 0.3)); };
          for (const [geo, mat, col] of [[P.core, this.swayMat(vc()), (s) => new T.Color(s.color).multiplyScalar(1.15 + s.v * 0.2)], [P.foliage, this.swayMat(vc(P.foliageMap)), (s) => new T.Color(s.color).multiplyScalar(1.25 + s.v * 0.2)], [P.bloom, new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, emissive: 0x1a0010 }), (s) => new T.Color(s.flower)]]) {
            if (!geo) continue;
            const im = new T.InstancedMesh(geo, mat, fl.length);
            fl.forEach((s, i) => { place(s, dummy); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); im.setColorAt(i, col(s)); });
            im.castShadow = true; grp.add(im);
          }
          shrubs = shrubs.filter((s) => !s.flower);
        }
      }
      if (!shrubs.length) return;
      const dummy = new T.Object3D();
      // irregular clumps: three overlapping, squashed lumps per bush instead of one smooth dome
      const im = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), this.swayMat(new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true })), shrubs.length * 3);
      shrubs.forEach((s, i) => {
        for (let q = 0; q < 3; q++) {
          const a = s.v * 9 + q * 2.1, off = q === 0 ? 0 : s.r * (0.38 + 0.12 * q), sc = q === 0 ? 1 : 0.62 + 0.12 * ((s.v * (q + 3)) % 1);
          dummy.position.set(s.x + Math.cos(a) * off, s.base + s.h * (0.38 + (q ? -0.06 : 0)) * sc, s.y + Math.sin(a) * off);
          dummy.scale.set(s.r * sc, s.h * sc * (0.85 + 0.2 * ((s.v * 7 + q) % 1)), s.r * sc * (0.8 + s.v * 0.4)); dummy.rotation.set(0, s.v * 6 + q, 0);
          dummy.updateMatrix(); im.setMatrixAt(i * 3 + q, dummy.matrix);
          im.setColorAt(i * 3 + q, new T.Color(s.color).multiplyScalar(0.72 + s.v * 0.3 + q * 0.06));
        }
      });
      im.castShadow = true; grp.add(im);
      const fl = shrubs.filter((s) => s.flower);
      if (fl.length) {
        const NF = 22; const pts = []; for (const s of fl) for (let k = 0; k < NF; k++) pts.push(s);
        const fm = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0x220011 }), pts.length);
        pts.forEach((s, i) => {
          const a = i * 2.39 + s.v * 7, rr = Math.sqrt((i % NF) / NF) * 0.9;
          const x = s.x + Math.cos(a) * s.r * rr, y = s.y + Math.sin(a) * s.r * rr;
          const z = s.base + s.h * 0.45 + s.h * Math.sqrt(Math.max(0, 1 - rr * rr)) * 0.95;
          dummy.position.set(x, z, y); dummy.scale.setScalar(0.07 + ((i * 0.37) % 1) * 0.06); dummy.rotation.set(s.v, a, 0);
          dummy.updateMatrix(); fm.setMatrixAt(i, dummy.matrix);
          fm.setColorAt(i, new T.Color(s.flower));
        });
        fm.userData.maxD = 240; grp.add(fm);
      }
    },

    // ---------------------------------------------------------------------
    /** Rotate the ball about the horizontal axis right of travel (rad; + = backspin). */
    spinBall(aim, ang) {
      const ax = new T.Vector3(Math.cos(aim), 0, Math.sin(aim));
      this.ball.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(ax, ang));
    },

    setBall(p, onTee) {
      this.ball.position.copy(V(p.x, p.y, p.z + (onTee ? 0.03 : 0)));
      this.ball.visible = true;
      this.tee.visible = !!onTee;
      if (onTee) this.tee.position.copy(V(p.x, p.y, p.z - 0.005));
    },
    setPin(pin) { this.flag.position.copy(V(pin.x, pin.y, pin.z)); },
    setFlagIn(on) { if (this.flagPole) { this.flagPole.visible = on; this.flagCloth.visible = on; } },

    clearTracer() { if (this.tracer) { this.scene.remove(this.tracer); this.tracer.geometry.dispose(); this.tracer = null; } this.tracerPts = []; this._trN = 0; },
    updateTracer(frames, uptoT) {
      const pts = [];
      // v31: skip repeated / broken points: three's centripetal Catmull-Rom divides by zero on duplicates, which threw
      // inside playback every frame (the shot never finished and the hole ran up to a 10)
      for (const f of frames) { if (f.t > uptoT) break; if ((f.m === 0 || pts.length === 0) && Number.isFinite(f.x + f.y + f.z)) { const v = V(f.x, f.y, f.z); if (!pts.length || v.distanceToSquared(pts[pts.length - 1]) > 1e-6) pts.push(v); } }
      if (pts.length < 2) return;
      // v31: only rebuild the tube when the ball has added flight points (it used to be regenerated every other frame)
      if (this.tracer && pts.length === this._trN) return;
      // v36: and at most ~16 times a second unless it grew a lot (a tube rebuild + upload every frame cost a few ms in flight)
      const nowT = performance.now();
      if (this.tracer && pts.length - this._trN < 4 && nowT - (this._trT || 0) < 60) return;
      this._trT = nowT;
      if (pts[pts.length - 1].distanceTo(pts[0]) < 0.05) return;
      this._trN = pts.length;
      if (this.tracer) { this.scene.remove(this.tracer); this.tracer.geometry.dispose(); }
      const curve = new T.CatmullRomCurve3(pts);
      this.tracer = new T.Mesh(new T.TubeGeometry(curve, Math.min(200, pts.length * 2), 0.09, 6, false), this.tracerMat);
      this.scene.add(this.tracer);
    },

    showAim({ target, landing, disp, arc, visible }) {
      this.target.visible = !!(visible && target);
      this.landing.visible = false;
      this.landingDot.visible = false;
      this.arc.visible = false;
      const camPos = this.camera.position;
      if (target) {
        this.target.position.copy(V(target.x, target.y, target.z + 0.06));
        const s = U.clamp(camPos.distanceTo(this.target.position) / 28, 0.6, 9);
        this.target.scale.setScalar(s);
      }
      if (landing) {
        this.landingDot.position.copy(V(landing.x, landing.y, landing.z + 0.15));
        this.landingDot.scale.setScalar(U.clamp(camPos.distanceTo(this.landingDot.position) / 120, 0.4, 4));
      }
      if (disp) {
        this.landing.position.copy(V(disp.cx, disp.cy, disp.z + 0.08));
        this.landing.rotation.set(0, -disp.ang, 0);
        this.landing.scale.set(disp.a, 1, disp.b);
      }
      if (arc) {
        const pts = arc.map((f) => V(f.x, f.y, f.z));
        this.arc.geometry.dispose();
        this.arc.geometry = new T.BufferGeometry().setFromPoints(pts);
        this.arc.computeLineDistances();
      }
    },

    /** Glowing blue shot-shape line (opening part of the planned flight). */
    showShotLine(frames) {
      if (!this.shotLine) {
        this.shotLineMat = new T.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0.85, depthWrite: false });
        this.shotLineGlow = new T.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.22, depthWrite: false });
      }
      [this.shotLine, this.shotLineHalo].forEach((m) => { if (m) { this.scene.remove(m); m.geometry.dispose(); } });
      this.shotLine = this.shotLineHalo = null;
      if (!frames || frames.length < 3) return;
      const pts = [];
      for (const f of frames) if (f && Number.isFinite(f.x + f.y + f.z)) { const v = V(f.x, f.y, f.z + 0.03); if (!pts.length || v.distanceToSquared(pts[pts.length - 1]) > 1e-6) pts.push(v); }
      // v31: a zero-length (or broken) predicted path made three's tube code divide by zero and throw every frame
      let len = 0; for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
      if (pts.length < 3 || !(len > 0.5)) return;
      const curve = new T.CatmullRomCurve3(pts);
      this.shotLine = new T.Mesh(new T.TubeGeometry(curve, 90, 0.06, 6, false), this.shotLineMat);
      this.shotLineHalo = new T.Mesh(new T.TubeGeometry(curve, 90, 0.2, 8, false), this.shotLineGlow);
      this.scene.add(this.shotLine, this.shotLineHalo);
    },
    shotLineVisible(on) { if (this.shotLine) { this.shotLine.visible = on; this.shotLineHalo.visible = on; } },

    showAimLine(pts) {
      this.aimLine.visible = !!pts;
      if (!pts) return;
      // v36: rewrite the existing buffer in place (this runs every frame of the swing)
      const g0 = this.aimLine.geometry, pa = g0.attributes.position;
      if (pa && pa.count === pts.length) {
        for (let i = 0; i < pts.length; i++) { const p = pts[i]; pa.setXYZ(i, p.x, p.z + 0.08, p.y); }
        pa.needsUpdate = true; g0.computeBoundingSphere();
      } else {
        g0.dispose();
        this.aimLine.geometry = new T.BufferGeometry().setFromPoints(pts.map((p) => V(p.x, p.y, p.z + 0.08)));
      }
      this.aimLine.computeLineDistances();
    },

    showPutt(frames, aimPts) {
      const vis = !!frames;
      this.puttLine.visible = vis; this.puttAim.visible = !!aimPts;
      if (frames) { this.puttLine.geometry.dispose(); this.puttLine.geometry = new T.BufferGeometry().setFromPoints(frames.map((f) => V(f.x, f.y, f.z + 0.03))); }
      if (aimPts) { this.puttAim.geometry.dispose(); this.puttAim.geometry = new T.BufferGeometry().setFromPoints(aimPts.map((f) => V(f.x, f.y, f.z + 0.025))); this.puttAim.computeLineDistances(); }
    },

    /**
     * Green-reading grid (clean style): thin green lines draped over the green's
     * contours, squared to the putt line, with a few white dots drifting downhill.
     * Pass null to hide.
     */
    /** Shift held off the green: a small grid draped around the ball so you can see the lie (slope) yourself. */
    /** Shift held off the green: the same read as on the green — a green grid draped over the ground round the
     *  ball, dots drifting downhill (faster = steeper), and a label with the stance slope. */
    showLieGrid(H, ball, aim) {
      while (this.lieGroup.children.length) { const c = this.lieGroup.children.pop(); c.geometry && c.geometry.dispose(); if (c.material) { c.material.map && c.material.map.dispose(); c.material.dispose(); } }
      if (!H) { if (this._lieOwnsGrid) { this.showPuttGrid(null); this._lieOwnsGrid = false; } return; }
      this.clearGrid();
      this._lieOwnsGrid = true;
      const u = { x: Math.sin(aim), y: -Math.cos(aim) }, v = { x: -u.y, y: u.x }, R = 4.5, step = 0.5;
      const inside = (x, y) => Math.hypot(x - ball.x, y - ball.y) <= R;
      const pos = [];
      const addLine = (ax, ay, bx, by) => {
        const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.25)); let prev = null;
        for (let i = 0; i <= n; i++) {
          const x = ax + (bx - ax) * (i / n), y = ay + (by - ay) * (i / n);
          const cur = inside(x, y) ? V(x, y, H.heightAt(x, y) + 0.035) : null;
          if (prev && cur) pos.push(prev.x, prev.y, prev.z, cur.x, cur.y, cur.z);
          prev = cur;
        }
      };
      for (let a = -R; a <= R + 1e-6; a += step) addLine(ball.x + u.x * a - v.x * R, ball.y + u.y * a - v.y * R, ball.x + u.x * a + v.x * R, ball.y + u.y * a + v.y * R);
      for (let b = -R; b <= R + 1e-6; b += step) addLine(ball.x + v.x * b - u.x * R, ball.y + v.y * b - u.y * R, ball.x + v.x * b + u.x * R, ball.y + v.y * b + u.y * R);
      // soft dark disc under the grid so the lines read on any grass
      this.gridGroup.add(this.greenWash(H, (x, y) => R + 0.3 - Math.hypot(x - ball.x, y - ball.y), ball.x, ball.y, R + 1.5, 0.35));
      const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      const lines = new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xeef6e6, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
      lines.renderOrder = 3; this.gridGroup.add(lines);
      const samples = [];
      for (let a = -R; a <= R; a += 1) for (let b = -R; b <= R; b += 1) {
        const x = ball.x + u.x * a + v.x * b, y = ball.y + u.y * a + v.y * b;
        if (!inside(x, y)) continue;
        const sl = Golf.Putting.slopeAt(H, x, y);
        samples.push({ x, y, z: H.heightAt(x, y), pct: sl.pct, dir: sl.dir, ph: Math.random() });
      }
      this.addGridDots(samples, 0.09);
      // slope label (like the pin label on the green), just past the ball toward the target
      const sl = Golf.Shot.lieSlope(H, ball, aim), parts = [];
      const lefty = Golf.Golfer && Golf.Golfer.lefty, side = sl.sideDeg * (lefty ? -1 : 1);
      if (Math.abs(sl.alongDeg) >= 0.5) parts.push(`${sl.alongDeg > 0 ? "▲ UPHILL" : "▼ DOWNHILL"} ${Math.abs(sl.alongDeg).toFixed(0)}°`);
      if (Math.abs(side) >= 0.5) parts.push(`BALL ${side > 0 ? "ABOVE" : "BELOW"} FEET ${Math.abs(side).toFixed(0)}°`);
      const txt = parts.length ? parts.join("  ·  ") : "FLAT LIE";
      const cv = document.createElement("canvas"); cv.width = 512; cv.height = 64; const c = cv.getContext("2d");
      c.font = "bold 30px system-ui, sans-serif"; const w = Math.min(500, c.measureText(txt).width + 40);
      c.fillStyle = "rgba(6,20,10,.78)"; c.fillRect((512 - w) / 2, 6, w, 52); c.fillStyle = "#9dff8f"; c.textAlign = "center"; c.fillText(txt, 256, 43);
      const spr = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv), depthTest: false, transparent: true, toneMapped: false }));
      const lx = ball.x + u.x * 3.2, ly = ball.y + u.y * 3.2;
      spr.position.copy(V(lx, ly, H.heightAt(lx, ly) + 1.1)); spr.scale.set(3.6, 0.45, 1); spr.renderOrder = 20;
      this.lieGroup.add(spr);
    },

    /**
     * Green-reading grid, draped over the green itself (clipped to the real green outline, not a circle round it).
     * Overlays are unlit colours: they must not go through tone mapping (ACES turns bright green into white),
     * and they sit on the surface with a depth offset so they never z-fight or sink into the turf.
     */
    showPuttGrid(H, ball, pin) {
      this.clearGrid();
      this._lieOwnsGrid = false;
      if (!H) return;
      const dx = pin.x - ball.x, dy = pin.y - ball.y, dist = Math.hypot(dx, dy) || 1;
      const u = { x: dx / dist, y: dy / dist }, v = { x: -u.y, y: u.x };
      const ox = (ball.x + pin.x) / 2, oy = (ball.y + pin.y) / 2;
      const gR = (x, y) => (H.greenRAt ? H.greenRAt(x, y) : H.green.r);
      const edge = (x, y) => gR(x, y) - Math.hypot(x - H.green.x, y - H.green.y);   // + inside the green
      const inside = (x, y) => edge(x, y) >= -0.35;
      const halfL = dist / 2 + 6, halfW = Math.max(7, dist * 0.55);
      const pos = [];
      const addLine = (ax, ay, bx, by) => {
        const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.25));
        let prev = null;
        for (let i = 0; i <= n; i++) {
          const x = ax + (bx - ax) * (i / n), y = ay + (by - ay) * (i / n);
          const cur = inside(x, y) ? V(x, y, H.heightAt(x, y) + 0.03) : null;
          if (prev && cur) pos.push(prev.x, prev.y, prev.z, cur.x, cur.y, cur.z);
          prev = cur;
        }
      };
      const step = 1; // 1 yd = 3 ft squares
      for (let a = -halfL; a <= halfL + 1e-6; a += step) addLine(ox + u.x * a - v.x * halfW, oy + u.y * a - v.y * halfW, ox + u.x * a + v.x * halfW, oy + u.y * a + v.y * halfW);
      for (let b = -halfW; b <= halfW + 1e-6; b += step) addLine(ox + v.x * b - u.x * halfL, oy + v.y * b - u.y * halfL, ox + v.x * b + u.x * halfL, oy + v.y * b + u.y * halfL);
      // a soft dark wash under the lines, fading out at the green's edge (no hard-edged polygon)
      this.gridGroup.add(this.greenWash(H, edge));
      const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      const lines = new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xeef6e6, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
      lines.renderOrder = 3; this.gridGroup.add(lines);
      // a sparse set of dots that drift downhill (speed shows how steep it is)
      const samples = [];
      for (let a = -halfL; a <= halfL; a += 2) for (let b = -halfW; b <= halfW; b += 2) {
        const x = ox + u.x * a + v.x * b, y = oy + u.y * a + v.y * b;
        if (edge(x, y) < 0.3) continue;
        const sl = Golf.Putting.slopeAt(H, x, y);
        samples.push({ x, y, z: H.heightAt(x, y), pct: sl.pct, dir: sl.dir, ph: Math.random() });
      }
      this.addGridDots(samples, 0.07);
      this.setGridLevel(this.gridLevel);
    },
    /** Read-grid visibility only (1 full · ~0.45 subtle · 0 slope dots only). The slope data, dots and
     *  putting maths are untouched — this just fades the lines and the dark wash. */
    setGridLevel(lv) {
      this.gridLevel = lv == null ? 1 : lv;
      const k = this.gridLevel;
      for (const c of this.gridGroup.children) {
        if (c.isLineSegments) { c.material.opacity = 0.55 * k; c.visible = k > 0.01; }
        else if (c.isMesh) { c.material.opacity = Math.min(1, 0.35 + k * 0.65); c.visible = k > 0.01; }
      }
    },
    /** Remove (and free) everything in the read overlay. */
    clearGrid() {
      while (this.gridGroup.children.length) { const c = this.gridGroup.children.pop(); c.geometry && c.geometry.dispose(); c.material && c.material.dispose(); }
      this.gridDots = null; this.gridSamples = null;
    },
    addGridDots(samples, size) {
      this.gridSamples = samples;
      const dgeo = new T.BufferGeometry(); dgeo.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(samples.length * 3), 3));
      if (!this.dotTex) { const dc = document.createElement("canvas"); dc.width = dc.height = 32; const dx2 = dc.getContext("2d"); dx2.fillStyle = "#fff"; dx2.beginPath(); dx2.arc(16, 16, 13, 0, 7); dx2.fill(); this.dotTex = new T.CanvasTexture(dc); }
      this.gridDots = new T.Points(dgeo, new T.PointsMaterial({ color: 0xffffff, map: this.dotTex, size, transparent: true, opacity: 0.95, depthWrite: false, alphaTest: 0.3, toneMapped: false }));
      this.gridDots.renderOrder = 4; this.gridGroup.add(this.gridDots);
    },
    /** Dark wash over a region: per-vertex alpha from inside(x,y) (>0 inside, fades over ~1 yd), polygon-offset onto the turf. */
    greenWash(H, inside, cx = H.green.x, cy = H.green.y, R = H.green.r * 1.6 + 6, alpha = 0.32) {
      const st = 0.45, n = Math.ceil((2 * R) / st), verts = [], cols = [], idx = [], A = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const x = cx - R + i * st, y = cy - R + j * st, a = alpha * U.smooth(-0.8, 0.6, inside(x, y));
        const p = V(x, y, H.heightAt(x, y) + 0.012); verts.push(p.x, p.y, p.z); cols.push(0.047, 0.227, 0.078, a); A.push(a);
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        if (A[a] + A[a + 1] + A[a + n + 1] + A[a + n + 2] <= 0.001) continue;
        idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
      }
      const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(verts, 3)); g.setAttribute("color", new T.Float32BufferAttribute(cols, 4)); g.setIndex(idx);
      const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
      m.renderOrder = 2; return m;
    },
    showGreenGrid(x) { if (!x) this.showPuttGrid(null); },

    /** Putt preview: the full roll of the ball on the current line and intended pace. */
    showPuttPreview(frames) {
      if (this.puttPrev) { this.scene.remove(this.puttPrev); this.puttPrev.traverse((o) => { o.geometry && o.geometry.dispose(); if (o.material && !o.material.userData.shared) o.material.dispose(); }); this.puttPrev = null; }
      if (!frames || frames.length < 2) return;
      const g = new T.Group(), pts = [];
      for (let i = 0; i < frames.length; i += Math.max(1, Math.floor(frames.length / 160))) { const f = frames[i]; pts.push(V(f.x, f.y, (f.z ?? this.holeHeight(f.x, f.y)) + 0.035)); }
      const last = frames[frames.length - 1]; pts.push(V(last.x, last.y, (last.z ?? this.holeHeight(last.x, last.y)) + 0.035));
      const line = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineDashedMaterial({ color: 0xfff2a8, dashSize: 0.12, gapSize: 0.08, depthTest: false, transparent: true, opacity: 0.95 }));
      line.computeLineDistances(); line.renderOrder = 20; g.add(line);
      const dots = new T.Points(new T.BufferGeometry().setFromPoints(pts.filter((_, i) => i % 6 === 0)), new T.PointsMaterial({ color: 0xffffff, size: 4, sizeAttenuation: false, depthTest: false }));
      dots.renderOrder = 21; g.add(dots);
      const end = new T.Mesh(new T.RingGeometry(0.05, 0.08, 20), new T.MeshBasicMaterial({ color: 0xffd35c, depthTest: false, side: T.DoubleSide }));
      end.rotation.x = -Math.PI / 2; end.position.copy(pts[pts.length - 1]); end.renderOrder = 22; g.add(end);
      this.puttPrev = g; this.scene.add(g);
    },

    showDebug(sim) {
      while (this.debugGroup.children.length) this.debugGroup.remove(this.debugGroup.children[0]);
      if (!sim) return;
      const mk = (p, col, r) => { const m = new T.Mesh(new T.SphereGeometry(r, 10, 8), new T.MeshBasicMaterial({ color: col })); m.position.copy(V(p.x, p.y, p.z + r)); this.debugGroup.add(m); };
      for (const e of sim.events) if (e.type === "bounce") mk(e, 0xffd35c, 0.25);
      if (sim.apexPoint) mk(sim.apexPoint, 0xff5cf0, 0.5);
      mk(sim.rest, 0x5cff8a, 0.2);
    },

    update(dt, focus) {
      this.time += dt;
      this.camU().value.copy(this.camera.position);
      if (this._surfHole && !this.surfTex) this.pumpSurface(4);
      if (this.waterMats) for (const m of this.waterMats) if (m.userData.shader) m.userData.shader.uniforms.uTime.value = this.time;
      if (focus) {
        // v30: snap the shadow frustum to whole shadow-map texels (in light space) so shadows don't shimmer as the camera moves
        const sc = this.sun.shadow.camera, texel = (sc.right - sc.left) / this.sun.shadow.mapSize.x;
        const Ld = this._ld || (this._ld = new T.Vector3()), Rt = this._rt || (this._rt = new T.Vector3()), Up = this._up || (this._up = new T.Vector3());
        Ld.copy(this.sunOffset).normalize(); Rt.set(0, 1, 0).cross(Ld).normalize(); Up.copy(Ld).cross(Rt);
        const fr = Math.round(focus.dot(Rt) / texel) * texel - focus.dot(Rt), fu = Math.round(focus.dot(Up) / texel) * texel - focus.dot(Up);
        const f2 = this._f2 || (this._f2 = new T.Vector3()); f2.copy(focus).addScaledVector(Rt, fr).addScaledVector(Up, fu);
        this.sun.position.copy(f2).add(this.sunOffset);
        this.sun.target.position.copy(f2);
      }
      this.sky.material.uniforms.uTime.value = this.time;
      const W = Golf.Env.wind || { mph: 0, dir: 0 }, mph = W.mph || 0;
      if (this.flagCloth) {
        // the flag streams downwind; flutter grows with the wind
        const amp = 0.02 + mph * 0.005, fr = 4 + mph * 0.35;
        const p = this.flagCloth.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.31; p.setZ(i, Math.sin(this.time * fr + x * 9) * amp * x * 2.2); }
        p.needsUpdate = true;
        this.flag.rotation.y = Math.PI / 2 - W.dir;
      }
      if (this.rippleTex) { const rs = 1 + (this.rainLevel || 0) * 1.5; this.rippleTex.offset.x = this.time * 0.006 * rs; this.rippleTex.offset.y = this.time * 0.004 * rs; }
      this.updateRain(dt); this.updateSplashes(dt);
      this.updateDivots(dt); this.updateSand(dt); this.updateCrumbs(dt);
      if (this.fallTex) this.fallTex.offset.y = (this.fallTex.offset.y + dt * 0.9) % 1;
      if (this.lavaTex) { this.lavaTex.offset.x = (this.lavaTex.offset.x + dt * 0.004) % 1; this.lavaTex.offset.y = (this.lavaTex.offset.y + dt * 0.0025) % 1; }
      if (this.cloudTex) this.cloudTex.offset.x = (this.cloudTex.offset.x + dt * 0.0012) % 1;
      if (this.steam && this.steam.length) for (const q of this.steam) {
        if (q.spin) { q.sp.rotation.z += dt * 0.25; q.sp.position.y = q.z0 + Math.sin(this.time * 0.6 + q.ph) * 1.2; continue; }
        if (q.drift) { q.sp.position.x = q.x + Math.sin(this.time * 0.03 + q.ph) * 40; continue; }
        const k = ((this.time * 0.12 + q.ph) % 1); q.sp.position.y = q.z0 + k * q.rise; q.sp.material.opacity = 0.5 * Math.sin(k * Math.PI); const sc = q.s * (0.7 + k * 0.6); q.sp.scale.set(sc, sc, 1);
      }
      if (this.swayU) {
        this.swayU.uTime.value = this.time;
        if (this.swayU.uSunDir) { this.swayU.uSunDir.value.copy(this.sunOffset).normalize(); this.swayU.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity); }
        this.swayU.uSway.value = Math.max(0, mph - 5) * (this.hiQ() ? 0.022 : 0.012);
        this.swayU.uDir.value.set(Math.sin(W.dir), -Math.cos(W.dir));
      }
      if (this.gridDots && this.gridSamples) {
        const p = this.gridDots.geometry.attributes.position, S = this.gridSamples;
        for (let i = 0; i < S.length; i++) {
          const s = S[i], ph = (this.time * (0.15 + s.pct * 0.12) + s.ph) % 1;
          const L = 0.4 + Math.min(1.4, s.pct / 2);
          const x = s.x + s.dir.x * L * ph, y = s.y + s.dir.y * L * ph;
          p.setXYZ(i, x, (this.holeHeight ? this.holeHeight(x, y) : s.z) + 0.04, y);
        }
        p.needsUpdate = true;
      }
      this.ballGlow.position.copy(this.ball.position);
      const dcam = this.camera.position.distanceTo(this.ball.position);
      this.ballGlow.scale.setScalar(U.clamp(dcam / 30, 1, 14));
      this.ballGlow.visible = this.ball.visible && dcam > 12;
      this.ballMark.position.copy(this.ball.position); this.ballMark.position.y += 0.05;
      const st = Golf.Game && Golf.Game.state && Golf.Game.state.state;
      this.ballMark.visible = this.ball.visible && dcam > 9 && st !== "flight" && st !== "replay" && st !== "holed";   // no outline while following the ball
      this.ballMark.material.opacity = U.clamp((dcam - 9) / 15, 0, 1);
      if (!this.contextLost) {
        this.cull();
        const SM = this.renderer.shadowMap, upd = SM.enabled ? this.shadowDue() : true;
        SM.autoUpdate = upd;
        this.renderer.render(this.scene, this.camera);
        SM.autoUpdate = true;   // anything else that renders keeps three's default
        if (upd) this.stats.shadowPasses = (this.stats.shadowPasses || 0) + 1;
        this.stats.frames = (this.stats.frames || 0) + 1;
      }
    },
    /**
     * v36: re-render the shadow map only when it can have changed. The sun frustum follows the focus point (so any
     * camera/ball move re-renders), the golfer's pose is watched (swings, walking, reactions re-render every frame),
     * and otherwise it refreshes at a third of the frame rate for small idle motion (flag, idle sway). Holding the
     * address position, the most common state in a round, then skips two of every three shadow passes.
     */
    shadowDue() {
      const sp = this.sun.position, Gf = Golf.Golfer;
      let sig = this.sun.intensity * 7.31;
      // (breathing, the weight settle and the pre-shot looks / waggles are small idle motion: they ride the 1-in-3 refresh)
      const P = Gf && Gf.pose; if (P) for (const k in P) { if (k === "breathe" || k === "sway" || k === "look" || k === "head" || k === "waggle" || k === "hop") continue; const v = P[k]; if (typeof v === "number") sig += v * (1 + (k.charCodeAt(0) % 5)); }
      for (const gr of [Gf && Gf.root, Gf && Gf.body]) if (gr) sig += gr.position.x * 3.1 + gr.position.y * 2.3 + gr.position.z * 1.7 + gr.rotation.y;
      const last = this._shPos || (this._shPos = new T.Vector3(1e9, 0, 0));
      const due = this._shForce || last.distanceToSquared(sp) > 1e-8 || Math.abs(sig - (this._shSig ?? 1e9)) > 1e-4 || (this._shN = (this._shN | 0) + 1) >= 3;
      this._shSig = sig;
      if (due) { last.copy(sp); this._shN = 0; this._shForce = false; }
      return due;
    },
    stats: {},

    project(p) { // game coords -> screen px
      const v = V(p.x, p.y, p.z).project(this.camera);
      const el = this.renderer.domElement;
      return { x: (v.x + 1) / 2 * el.clientWidth, y: (1 - v.y) / 2 * el.clientHeight, visible: v.z < 1 && v.z > -1 };
    },
    /** Ray from screen pixel to terrain (returns game coords or null). */
    pick(px, py, H) {
      const el = this.renderer.domElement;
      const ndc = new T.Vector2((px / el.clientWidth) * 2 - 1, -(py / el.clientHeight) * 2 + 1);
      const rc = new T.Raycaster(); rc.setFromCamera(ndc, this.camera);
      const hit = rc.intersectObjects([this.terrain, ...(this.patchMeshes || [])], false)[0];
      if (!hit) return null;
      return { x: hit.point.x, y: hit.point.z, z: hit.point.y };
    },
    V,
  };

  // pull theme colors toward a natural, slightly desaturated palette
  function tone(hex) {
    const c = new T.Color(hex), l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
    c.r = (c.r * 0.92 + l * 0.08) * 0.95; c.g = (c.g * 0.92 + l * 0.08) * 0.95; c.b = (c.b * 0.92 + l * 0.08) * 0.95;
    return "#" + c.getHexString();
  }
  // turf grade: darker, natural green; fairways/greens a touch deeper than the rough
  function grass(hex, key) {
    const c = new T.Color(hex), hsl = {}; c.getHSL(hsl);
    if (hsl.h < 0.15 || hsl.h > 0.45) return tone(hex);             // straw / fescue / sand colours: leave alone
    const dark = { fairway: 0.64, fairway2: 0.67, green: 0.7, fringe: 0.67, tee: 0.68, rough: 0.7, deep: 0.76 }[key] || 0.7;
    // v33: real turf is a more muted, slightly warmer green than the theme swatches (no neon): less saturation, a nudge toward yellow
    c.setHSL(hsl.h * 0.9 + 0.265 * 0.1, Math.min(1, hsl.s * 0.92), hsl.l * dark);
    return "#" + c.getHexString();
  }
  function shade(hex, f) {
    const c = new T.Color(hex); c.r = Math.min(1, c.r * f); c.g = Math.min(1, c.g * f); c.b = Math.min(1, c.b * f);
    return "#" + c.getHexString();
  }
  // v31: shared resources (tree models, LOD geometry, fantasy-scenery geometry/materials) survive hole changes, so
  // they aren't re-uploaded and their shader programs aren't thrown away and recompiled on every hole
  function dispose(obj) {
    const seen = new Set();
    obj.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      if (o.isInstancedMesh && o.userData.chunk) o.dispose();
      if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { if (m.userData.shared || seen.has(m)) return; seen.add(m); if (m.map && !m.map.userData.shared) m.map.dispose(); m.dispose(); }); }
    });
  }

  Golf.Scene = Scene;
})();
