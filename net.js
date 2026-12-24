/* ============================================================================
 * Net — accounts + realtime database.
 *  - Firebase (Auth + Realtime Database), loaded from Google's CDN with dynamic
 *    import(), so the game stays plain files (GitHub Pages / double-click).
 *  - A local stand-in backend (localStorage, works across tabs of one browser)
 *    for testing without Firebase: open the game with ?local=1.
 * Everything the game needs goes through this small API:
 *    Net.ready, Net.user, Net.onUser(cb)
 *    Net.signInGoogle(), Net.signInEmail(e,p), Net.signUpEmail(e,p,name), Net.signInGuest(), Net.signOut()
 *    Net.get(path) / set / update / push / remove / on(path, cb) -> unsubscribe / onDisconnectSet(path, value)
 * ==========================================================================*/
(function () {
  const FIREBASE_VERSION = "13.4.0";
  const CONFIG = {
    apiKey: "AIzaSyBHiWtllux--dm2PBHnhVEElmLEmKLeoks",
    authDomain: "backyardgolf-e24b5.firebaseapp.com",
    databaseURL: "https://backyardgolf-e24b5-default-rtdb.firebaseio.com",
    projectId: "backyardgolf-e24b5",
    storageBucket: "backyardgolf-e24b5.firebasestorage.app",
    messagingSenderId: "1037662899417",
    appId: "1:1037662899417:web:d712640106db09b68602c8",
  };

  const listeners = new Set();
  const Net = {
    mode: "none",        // "firebase" | "local" | "none" (offline)
    user: null,          // { uid, name, email, guest }
    ready: null,         // Promise resolved once the backend has started (or failed)
    error: null,
    onUser(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    _setUser(u) { this.user = u; for (const cb of listeners) try { cb(u); } catch (e) { console.error(e); } },
    get online() { return this.mode !== "none" && !!this.user; },
    now() { return Date.now(); },
  };

  // ------------------------------------------------------------------ Firebase backend
  async function startFirebase() {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/`;
    const [A, Au, D] = await Promise.all([import(base + "firebase-app.js"), import(base + "firebase-auth.js"), import(base + "firebase-database.js")]);
    const app = A.initializeApp(CONFIG);
    const auth = Au.getAuth(app), db = D.getDatabase(app);
    const R = (p) => D.ref(db, p);
    Object.assign(Net, {
      mode: "firebase",
      get: async (p) => (await D.get(R(p))).val(),
      set: (p, v) => D.set(R(p), v),
      update: (p, v) => D.update(R(p), v),
      push: (p, v) => D.push(R(p), v).key,
      remove: (p) => D.remove(R(p)),
      on: (p, cb) => D.onValue(R(p), (s) => cb(s.val())),
      onDisconnectSet: (p, v) => D.onDisconnect(R(p)).set(v),
      serverTime: () => D.serverTimestamp(),
      signInGoogle: async () => {
        const prov = new Au.GoogleAuthProvider(); prov.setCustomParameters({ prompt: "select_account" });
        // Home-screen web apps on iOS can't open popups: go straight to the redirect flow there.
        const standalone = navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
        if (standalone) { sessionStorage.setItem("bn.gRedirect", "1"); return Au.signInWithRedirect(auth, prov); }
        try { return await Au.signInWithPopup(auth, prov); }
        catch (e) {
          if (/popup-blocked|operation-not-supported-in-this-environment|web-storage-unsupported/.test(e && e.code || "")) { sessionStorage.setItem("bn.gRedirect", "1"); return Au.signInWithRedirect(auth, prov); }
          throw e;
        }
      },
      signInEmail: (e, pw) => Au.signInWithEmailAndPassword(auth, e, pw),
      signUpEmail: async (e, pw, name) => { const c = await Au.createUserWithEmailAndPassword(auth, e, pw); if (name) await Au.updateProfile(c.user, { displayName: name }); Net._fromFb(c.user); return c; },
      signInGuest: () => Au.signInAnonymously(auth),
      signOut: () => Au.signOut(auth),
      setName: async (name) => { if (auth.currentUser) { await Au.updateProfile(auth.currentUser, { displayName: name }); Net._fromFb(auth.currentUser); } },
      _fromFb(u) { Net._setUser(u ? { uid: u.uid, name: u.displayName || (u.email ? u.email.split("@")[0] : "Guest " + u.uid.slice(0, 4)), email: u.email || null, guest: u.isAnonymous } : null); },
    });
    if (sessionStorage.getItem("bn.gRedirect")) {   // coming back from a Google redirect sign-in
      sessionStorage.removeItem("bn.gRedirect");
      try { await Au.getRedirectResult(auth); } catch (e) { Net.authError = e; }
    }
    await new Promise((res) => { let first = true; Au.onAuthStateChanged(auth, (u) => { Net._fromFb(u); if (first) { first = false; res(); } }); });
  }

  // ------------------------------------------------------------------ local stand-in (testing)
  function startLocal() {
    const KEY = "bn.localdb";
    const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; } };
    const write = (t) => { localStorage.setItem(KEY, JSON.stringify(t)); fire(); };
    const parts = (p) => p.split("/").filter(Boolean);
    const getAt = (t, p) => parts(p).reduce((o, k) => (o == null ? null : o[k] ?? null), t);
    const setAt = (t, p, v) => {
      const ks = parts(p); let o = t;
      for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== "object") o[ks[i]] = {}; o = o[ks[i]]; }
      if (v === null || v === undefined) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = JSON.parse(JSON.stringify(v));
    };
    const subs = new Set();
    const fire = () => { const t = read(); for (const s of subs) { const j = JSON.stringify(getAt(t, s.p)); if (j !== s.last) { s.last = j; try { s.cb(getAt(t, s.p)); } catch (e) { console.error(e); } } } };
    window.addEventListener("storage", (e) => { if (e.key === KEY) fire(); });
    let pushN = 0;
    const SK = "bn.localuser";
    let u = null; try { u = JSON.parse(sessionStorage.getItem(SK) || "null"); } catch (e) { u = null; }
    const login = (name, email) => { u = { uid: "u" + Math.random().toString(36).slice(2, 9), name, email: email || null, guest: !email }; sessionStorage.setItem(SK, JSON.stringify(u)); Net._setUser(u); };
    Object.assign(Net, {
      mode: "local",
      get: async (p) => getAt(read(), p),
      set: async (p, v) => { const t = read(); setAt(t, p, v); write(t); },
      update: async (p, obj) => { const t = read(); for (const [k, v] of Object.entries(obj)) setAt(t, p + "/" + k, v); write(t); },
      push: (p, v) => { const k = Date.now().toString(36) + (pushN++).toString(36).padStart(3, "0") + Math.random().toString(36).slice(2, 5); const t = read(); setAt(t, p + "/" + k, v); write(t); return k; },
      remove: async (p) => { const t = read(); setAt(t, p, null); write(t); },
      on: (p, cb) => { const s = { p, cb, last: undefined }; subs.add(s); setTimeout(fire, 0); return () => subs.delete(s); },
      onDisconnectSet: (p, v) => window.addEventListener("beforeunload", () => { const t = read(); setAt(t, p, v); localStorage.setItem(KEY, JSON.stringify(t)); }),
      serverTime: () => Date.now(),
      signInGoogle: async () => login("Player " + Math.floor(Math.random() * 90 + 10), "test@local"),
      signInEmail: async (e) => login(e.split("@")[0], e),
      signUpEmail: async (e, pw, name) => login(name || e.split("@")[0], e),
      signInGuest: async () => login("Guest " + Math.floor(Math.random() * 900 + 100)),
      signOut: async () => { u = null; sessionStorage.removeItem(SK); Net._setUser(null); },
      setName: async (name) => { if (u) { u.name = name; sessionStorage.setItem(SK, JSON.stringify(u)); Net._setUser({ ...u }); } },
    });
    Net._setUser(u);
  }

  function offline() {
    const no = async () => { throw new Error("Online features need an internet connection."); };
    Object.assign(Net, { mode: "none", get: no, set: no, update: no, push: () => null, remove: no, on: () => () => {}, onDisconnectSet: () => {}, serverTime: () => Date.now(),
      signInGoogle: no, signInEmail: no, signUpEmail: no, signInGuest: no, signOut: async () => {}, setName: async () => {} });
  }

  const useLocal = /[?&]local=1/.test(location.search);
  Net.ready = (async () => {
    try { if (useLocal) startLocal(); else await startFirebase(); }
    catch (e) { console.warn("Online features unavailable:", e); Net.error = e; offline(); }
  })();

  Golf.Net = Net;
})();
