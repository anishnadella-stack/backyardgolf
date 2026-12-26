/* ============================================================================
 * Models — real 3D models (binary glTF) for trees, azaleas and grandstands.
 *
 * pine.glb, liveoak.glb, magnolia.glb, palm.glb, azalea.glb and grandstand.glb sit next to index.html
 * (built by make-models.py). They are loaded once with THREE.GLTFLoader (gltf-loader.js) and their
 * meshes are kept as plain geometries ("trunk", "foliage", "bloom", "frame", "seats", "wall") that
 * scene.js instances per hole. Until they have loaded — or when the page is opened from file://, where
 * browsers refuse to fetch local files — scene.js keeps using its generated meshes, so nothing breaks.
 * ==========================================================================*/
(function () {
  const NAMES = ["pine", "liveoak", "magnolia", "palm", "azalea", "grandstand"];
  const Models = {
    lib: {},          // name -> { partName: BufferGeometry }
    ready: false,
    failed: false,
    onReady: [],
    has(name) { return !!this.lib[name]; },
    get(name) { return this.lib[name] || null; },
    load() {
      if (this._started) return; this._started = true;
      if (typeof THREE === "undefined" || !THREE.GLTFLoader || typeof fetch === "undefined" || location.protocol === "file:") { this.failed = true; return; }
      const loader = new THREE.GLTFLoader();
      let left = NAMES.length;
      const done = () => { if (window.__boot && window.__boot.step) window.__boot.step("model"); if (--left === 0) { this.done = true; this.ready = Object.keys(this.lib).length > 0; this.onReady.splice(0).forEach((f) => { try { f(); } catch (e) { /* ignore */ } }); if (this.ready && Golf.Scene && Golf.Scene.refreshVegetation) Golf.Scene.refreshVegetation(); } };
      for (const n of NAMES) {
        fetch(n + ".glb").then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
          .then((buf) => new Promise((res, rej) => loader.parse(buf, "", res, rej)))
          .then((g) => {
            const parts = {};
            g.scene.updateMatrixWorld(true);
            g.scene.traverse((o) => { if (o.isMesh) { const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); geo.userData.shared = true; parts[o.name] = geo; if (o.material && o.material.map) { o.material.map.userData.shared = true; parts[o.name + "Map"] = o.material.map; } } });
            this.lib[n] = parts;
          })
          .catch(() => { /* fall back to generated meshes for this one */ })
          .finally(done);
      }
    },
  };
  Golf.Models = Models;
  Models.load();
})();
