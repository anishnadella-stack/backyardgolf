/* ============================================================================
 * PRO SHOP (Career only) — a PGA TOUR 2K25-style equipment store.
 *
 * Built on the career gear data that already drives gameplay (no second economy):
 *   clubs   D.GEAR.models[family] rows, owned/levelled/fitted per bag slot in st.gear (own/use/fit)
 *   balls   D.GEAR.balls, stocked by the dozen in st.gear.stock, gamer ball = st.gear.ball
 *   bags &  D.APPAREL[slot], owned in st.ward.own, worn in st.ward.wear
 *   apparel
 * Club fx feed Career.mods() (ball speed, dispersion, spin, forgiveness, putting); apparel feeds eff().
 * The shop only presents that data as cards + 0–99 ratings, compares against what's equipped,
 * and buys / equips / levels / fits. Purchases never auto-equip.
 * ========================================================================== */
(function () {
  const C = Golf.Career, D = Golf.CareerData;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ATTR_N = { drive: "Power", acc: "Accuracy", app: "Approach", sg: "Short game", putt: "Putting", comp: "Composure", pot: "Potential" };

  // ---------------------------------------------------------------- extra catalog (Wilson, proper Cleveland/Odyssey badges)
  const M = (id, name, price, fx, blurb, brand, look) => [id, name, price, fx, blurb, brand, look];
  const ADD = {
    driver: [M("dynapwr", "Wilson Dynapower Titanium", 6200, { speed: 0.007, disp: -0.04, forg: 0.1 }, "Value forgiveness", "wilson", "max"),
      M("launcher", "Cleveland Launcher XL2", 5400, { speed: 0.004, disp: -0.06, forg: 0.16 }, "Light and easy", "cleveland", "draw")],
    woods: [M("dynapwrf", "Wilson Dynapower fairway", 2900, { speed: 0.006, disp: -0.03, forg: 0.08 }, "Easy off the deck", "wilson", "hl")],
    hybrids: [M("launchh", "Cleveland Launcher XL Halo", 2500, { disp: -0.05, forg: 0.15 }, "Iron-replacing hybrid", "cleveland", "rescue")],
    irons: [M("staffcb", "Wilson Staff Model CB", 11800, { disp: -0.06, spin: 0.05, forg: -0.04 }, "Forged cavity", "wilson", "t100"),
      M("staffbl", "Wilson Staff Model Blade", 13000, { disp: -0.09, spin: 0.06, forg: -0.12 }, "Tour blade", "wilson", "mb"),
      M("zipcore", "Cleveland ZipCore XL", 6800, { speed: 0.008, forg: 0.18, spin: -0.02 }, "Hot face, forgiving", "cleveland", "sgi")],
    wedges: [M("staffw", "Wilson Staff Model wedges", 4400, { spin: 0.08, disp: -0.03 }, "Tour grinds", "wilson", "stk"),
      M("kingw", "Cobra King Snakebite", 4200, { spin: 0.08, disp: -0.02 }, "Tour-standard spin", "cobra", "stk")],
    putter: [M("8802", "Wilson 8802 Classic", 4200, { putt: -0.06, feel: 1 }, "The original blade", "wilson", "tour"),
      M("huntingb", "Cleveland HB Soft 2", 3800, { putt: -0.07 }, "Milled soft face", "cleveland", "mallet")],
  };
  for (const fam in ADD) { const L = D.GEAR.models[fam]; if (L) for (const r of ADD[fam]) if (!L.some((x) => x[0] === r[0])) L.push(r); }
  for (const r of D.GEAR.models.wedges || []) if (/^Cleveland/.test(r[1])) r[5] = "cleveland";
  for (const r of D.GEAR.models.putter || []) if (/^Odyssey/.test(r[1])) r[5] = "odyssey";

  // brand -> [display, accent, dark]
  const BRAND = {
    titleist: ["Titleist", "#d9d9d9", "#141414"], taylormade: ["TaylorMade", "#e1251b", "#121212"], callaway: ["Callaway", "#f2f2f2", "#1b1b1b"],
    ping: ["PING", "#2b6ad6", "#0e1a33"], cobra: ["Cobra", "#ffb000", "#141414"], mizuno: ["Mizuno", "#1f5fd1", "#0d1730"],
    srixon: ["Srixon", "#ffd400", "#12233f"], pxg: ["PXG", "#d6d6d6", "#050505"], lab: ["L.A.B. Golf", "#9be15d", "#161616"],
    bettinardi: ["Bettinardi", "#c9a24a", "#171717"], wilson: ["Wilson", "#e03a3e", "#151515"], cleveland: ["Cleveland", "#c41e3a", "#1a1a1a"],
    odyssey: ["Odyssey", "#e8e8e8", "#101010"], scotty: ["Scotty Cameron", "#c43b3b", "#141414"], vokey: ["Vokey", "#d0d0d0", "#141414"],
  };
  const brandKey = (row) => (/^Scotty Cameron/.test(row[1]) ? "scotty" : row[5] || "titleist");
  const textBrand = (name) => { const k = Object.keys(BRAND).find((b) => name.toLowerCase().startsWith(BRAND[b][0].toLowerCase())); return k || null; };
  const KNOWN_BALL = ["Titleist", "TaylorMade", "Callaway", "Srixon", "Bridgestone", "Kirkland", "Vice", "Wilson", "Snell", "Maxfli", "Mizuno", "PXG", "Cut"];

  // ---------------------------------------------------------------- categories
  const CATS = [
    ["driver", "Drivers", ["D"]], ["woods", "Fairway Woods", ["3W", "5W", "7W"]], ["hybrids", "Hybrids", ["3H", "4H", "5H"]],
    ["irons", "Irons", ["longIrons", "shortIrons"]], ["wedges", "Wedges", ["wedges"]], ["putter", "Putters", ["putter"]],
    ["balls", "Golf Balls", null], ["bags", "Golf Bags", null], ["apparel", "Apparel", null], ["mybag", "My Bag", null],
  ];
  const APP_SLOTS = () => Object.keys(D.APPAREL_SLOTS).filter((s) => s !== "bag");
  const TIERS = [["common", "Common"], ["rare", "Rare"], ["epic", "Epic"], ["legend", "Legendary"]];
  const STATN = { dist: "Distance", acc: "Accuracy", forg: "Forgiveness", spin: "Spin", ctrl: "Control", shape: "Shot Shaping", lie: "Lie Range", cons: "Consistency", feel: "Feel" };
  const STATSET = { driver: ["dist", "acc", "forg", "shape"], woods: ["dist", "acc", "forg", "lie"], hybrids: ["dist", "acc", "forg", "lie"],
    irons: ["dist", "ctrl", "acc", "forg", "shape"], wedges: ["spin", "ctrl", "shape", "forg", "lie"], putter: ["acc", "cons", "forg", "feel"], balls: ["dist", "spin", "acc", "forg"] };
  const PLAYSTYLE = { dist: "Bombers", acc: "Fairway finders", forg: "Consistency seekers", spin: "Spin artists", ctrl: "Shot makers", shape: "Shapers", lie: "Scramblers", cons: "Steady putters", feel: "Lag specialists" };

  /** v25: what a fitting physically does (from Golf.Equipment.FITTINGS — the same spec the physics uses). */
  const fitNote = (fid) => ((Golf.Equipment && Golf.Equipment.FITTINGS[fid]) || {}).note || "";
  /** v25: the measured change vs the stock club / Pro V1-type ball, so the blurb can be checked against the physics. */
  function measuredLine(it, C) {
    if (it.attr) return "";
    const fx = it.cat === "balls" ? C.ballFx(it.id) : C.psClubFx(it.slot, it.id), p = (v, k = 100) => `${v > 0 ? "+" : ""}${(v * k).toFixed(1)}%`, bits = [];
    if (it.fam === "putter") { bits.push(`line error ${p(fx.putt || 0)}`); if (fx.forg) bits.push(`off-centre speed loss ${fx.forg > 0 ? "smaller" : "larger"}`); }
    else if (it.cat === "balls") { bits.push(`driver ball speed ${p(fx.speed || 0)}`, `wedge spin ${p(fx.spin || 0)}`); }
    else { bits.push(`ball speed ${p(fx.speed || 0)}`, `spin ${p(fx.spin || 0)}`, `heel/toe misses ${fx.forg > 0.002 ? "keep more speed" : fx.forg < -0.002 ? "lose more speed" : "≈ stock"}`); if (Math.abs(fx.disp || 0) > 0.004) bits.push(`strike/face scatter ${p(fx.disp)}`); }
    return `<div class="psMeasured" title="Measured through the impact model on a tour swing, relative to the stock club and a tour urethane ball">Measured vs stock: ${bits.join(" · ")}</div>`;
  }

  /** 0–99 ratings from the same fx numbers the physics uses. */
  function rate(fam, fx, extra = {}) {
    const s = fx.speed || 0, d = fx.disp || 0, sp = fx.spin || 0, f = fx.forg || 0, p = fx.putt || 0, r = (v) => Math.round(clamp(v, 25, 99));
    const o = {
      dist: r(62 + s * 1400), acc: r(fam === "putter" ? 62 - p * 260 : 62 - d * 230), forg: r(62 + f * 120 + (fam === "putter" ? f * 200 : 0)),
      spin: r(62 + sp * 220), ctrl: r(62 - d * 140 + sp * 110), shape: r(62 + sp * 120 - f * 70 - d * 40),
      lie: r(62 + f * 80 - sp * 30 + (extra.look === "rescue" || extra.look === "cav" ? 6 : 0)),
      cons: r(62 - p * 180 + f * 150), feel: r(62 - p * 100 + (fx.feel ? 12 : 0)),
    };
    const set = STATSET[fam] || STATSET.irons, out = {};
    for (const k of set) out[k] = o[k];
    return out;
  }
  const ovrOf = (stats) => { const v = Object.values(stats); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0; };
  const tierOf = (price, list) => {
    if (!price) return "common";
    const ps = list.map((x) => x).filter((x) => x > 0).sort((a, b) => a - b), i = ps.indexOf(price), q = ps.length > 1 ? i / (ps.length - 1) : 1;
    return q < 0.34 ? "rare" : q < 0.75 ? "epic" : "legend";
  };

  // ---------------------------------------------------------------- original product illustrations (SVG)
  const svg = (w, h, inner, cls = "") => `<svg class="psArt ${cls}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  const defs = (id, a, b) => `<defs><linearGradient id="m${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset=".45" stop-color="#a9b0b8"/><stop offset="1" stop-color="#5b6168"/></linearGradient>
    <linearGradient id="c${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b}" stop-opacity=".85"/><stop offset="1" stop-color="#000"/></linearGradient>
    <radialGradient id="g${id}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#e3e6ea"/><stop offset="1" stop-color="#9aa1a8"/></radialGradient></defs>`;
  let uid = 0;
  function art(item) {
    const id = "p" + uid++, B = BRAND[item.brand] || BRAND.titleist, acc = B[1], dk = B[2], look = item.look || "stk", fam = item.fam;
    const shaft = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="url(#m${id})" stroke-width="3.2" stroke-linecap="round"/><line x1="${x2}" y1="${y2}" x2="${x2 + (x2 - x1) * 0.12}" y2="${y2 + (y2 - y1) * 0.12}" stroke="#1d1d1d" stroke-width="6" stroke-linecap="round"/>`;
    if (fam === "driver" || fam === "woods" || fam === "hybrids") {
      const sz = fam === "driver" ? (look === "mini" ? 0.82 : look === "max" ? 1.06 : 1) : fam === "woods" ? (look === "mini" ? 0.86 : 0.76) : look === "utility" ? 0.6 : 0.64;
      const rx = 62 * sz, ry = 40 * sz, cx = 92, cy = 112;
      const util = fam === "hybrids" && look === "utility";
      const head = util ? `<path d="M${cx - 50} ${cy - 18} L${cx + 46} ${cy - 26} Q${cx + 60} ${cy} ${cx + 44} ${cy + 22} L${cx - 52} ${cy + 20} Q${cx - 60} ${cy} ${cx - 50} ${cy - 18}Z" fill="url(#m${id})" stroke="#2a2d31" stroke-width="1.5"/><path d="M${cx - 40} ${cy - 8} L${cx + 36} ${cy - 14}" stroke="${acc}" stroke-width="3"/>`
        : `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#c${id})" stroke="#2a2d31" stroke-width="1.5"/>
           <path d="M${cx - rx * 0.92} ${cy + ry * 0.15} Q${cx} ${cy + ry * 1.25} ${cx + rx * 0.92} ${cy + ry * 0.1}" fill="none" stroke="url(#m${id})" stroke-width="${6 * sz}"/>
           <ellipse cx="${cx - rx * 0.25}" cy="${cy - ry * 0.35}" rx="${rx * 0.45}" ry="${ry * 0.22}" fill="#fff" opacity=".12"/>
           <path d="M${cx - rx * 0.3} ${cy - ry * 0.05} l${rx * 0.25} -${ry * 0.25} l${rx * 0.25} ${ry * 0.25}" fill="none" stroke="${acc}" stroke-width="${3 * sz}" stroke-linecap="round"/>
           ${look === "draw" ? `<circle cx="${cx - rx * 0.6}" cy="${cy + ry * 0.4}" r="${4 * sz}" fill="${acc}"/>` : ""}${look === "tour" ? `<rect x="${cx + rx * 0.35}" y="${cy + ry * 0.3}" width="${rx * 0.3}" height="${5 * sz}" rx="2" fill="${acc}"/>` : ""}`;
      return svg(190, 190, defs(id, acc, dk) + shaft(170, 14, cx + rx * 0.55, cy - ry * 0.75) + head);
    }
    if (fam === "irons") {
      const one = (dx, dy, rot, k) => {
        const blade = look === "mb", hollow = look === "pd", sgi = look === "sgi", top = blade ? 3 : sgi ? 8 : 5;
        return `<g transform="translate(${dx} ${dy}) rotate(${rot} 70 130)">${shaft(118, 8, 96, 104)}
          <path d="M40 104 L100 98 Q116 98 112 116 L106 150 Q104 158 94 158 L30 160 Q22 160 24 150 L32 112 Q34 104 40 104Z" fill="url(#m${id})" stroke="#2a2d31" stroke-width="1.4"/>
          ${blade ? `<path d="M34 146 L104 142" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>` : `<path d="M${38 + top} ${116 + top} L${100 - top} ${112 + top} L${96 - top} ${146 - top / 2} L${36} ${148 - top / 2}Z" fill="${hollow ? dk : "#3b4047"}" opacity="${hollow ? 0.95 : 0.55}"/>`}
          ${hollow || sgi ? `<path d="M44 136 L90 133" stroke="${acc}" stroke-width="3"/>` : look === "t100" ? `<rect x="46" y="128" width="34" height="5" rx="2" fill="${acc}"/>` : ""}
          ${[0, 1, 2, 3, 4, 5].map((g) => `<line x1="${40 + g}" y1="${118 + g * 5}" x2="${66 + g}" y2="${116 + g * 5}" stroke="#2a2d31" stroke-width=".8" opacity=".5"/>`).join("")}<text x="96" y="154" font-size="9" font-weight="800" fill="#2a2d31">${k}</text></g>`;
      };
      return svg(190, 190, defs(id, acc, dk) + one(-16, 8, -10, item.slot === "shortIrons" ? 7 : 4) + one(12, 6, 0, item.slot === "shortIrons" ? 8 : 5) + one(40, 4, 10, item.slot === "shortIrons" ? 9 : 6));
    }
    if (fam === "wedges") {
      const ht = look === "ht", cav = look === "cav";
      return svg(190, 190, defs(id, acc, dk) + shaft(150, 10, 112, 98) + `<path d="M50 ${ht ? 92 : 102} Q${ht ? 120 : 110} ${ht ? 76 : 92} 124 108 L120 150 Q118 162 104 162 L46 162 Q34 162 36 148 L42 112 Q44 ${ht ? 92 : 102} 50 ${ht ? 92 : 102}Z" fill="url(#m${id})" stroke="#2a2d31" stroke-width="1.4"/>
        ${[0, 1, 2, 3, 4, 5, 6, 7].map((g) => `<line x1="${48 + g}" y1="${116 + g * 5}" x2="${108 - g}" y2="${112 + g * 5}" stroke="#2a2d31" stroke-width="1" opacity=".55"/>`).join("")}
        ${cav ? `<path d="M56 130 L100 127 L98 150 L54 152Z" fill="#3b4047" opacity=".5"/>` : ""}<text x="92" y="156" font-size="10" font-weight="800" fill="${dk}">${ht ? 60 : 56}°</text><rect x="52" y="150" width="20" height="4" rx="2" fill="${acc}"/>`);
    }
    if (fam === "putter") {
      const mallet = look === "mallet" || look === "moi", long = look === "armlock" || look === "broom";
      const head = mallet ? `<path d="M36 130 Q36 108 70 106 L124 106 Q150 108 150 132 Q150 156 122 158 L66 158 Q36 156 36 130Z" fill="url(#c${id})" stroke="#2a2d31" stroke-width="1.5"/><path d="M50 124 L136 124" stroke="${acc}" stroke-width="3"/><path d="M93 110 L93 152" stroke="#fff" stroke-width="1.6" opacity=".8"/>${look === "moi" ? `<path d="M120 112 L148 100 L150 124" fill="${dk}" stroke="#2a2d31"/>` : ""}`
        : `<path d="M32 128 L142 124 Q148 124 148 132 L146 144 Q146 150 138 150 L36 152 Q28 152 28 144 L28 134 Q28 128 32 128Z" fill="url(#m${id})" stroke="#2a2d31" stroke-width="1.5"/><path d="M40 140 L134 137" stroke="${acc}" stroke-width="2.4"/>`;
      return svg(190, 190, defs(id, acc, dk) + shaft(long ? 140 : 120, long ? 2 : 20, mallet ? 96 : 92, mallet ? 112 : 126) + (long ? `<rect x="127" y="-2" width="12" height="42" rx="5" fill="#1d1d1d" transform="rotate(14 133 20)"/>` : "") + head);
    }
    if (fam === "balls") {
      const dimples = Array.from({ length: 34 }, (_, k) => { const a = k * 2.399, r = 46 * Math.sqrt((k + 0.5) / 34); return `<circle cx="${95 + Math.cos(a) * r}" cy="${95 + Math.sin(a) * r}" r="3.4" fill="#000" opacity=".07"/>`; }).join("");
      return svg(190, 190, defs(id, acc, dk) + `<ellipse cx="95" cy="162" rx="44" ry="7" fill="#000" opacity=".35"/><circle cx="95" cy="95" r="58" fill="url(#g${id})"/>${dimples}
        <text x="95" y="100" text-anchor="middle" font-size="15" font-weight="900" font-style="italic" fill="${dk === "#141414" ? "#1b1b1b" : dk}">${esc((item.brandName || "").split(" ")[0])}</text><rect x="72" y="106" width="46" height="3" rx="1.5" fill="${acc}"/>`);
    }
    if (fam === "bags") {
      return svg(190, 190, defs(id, acc, dk) + `<path d="M70 52 L120 52 Q132 52 132 66 L128 160 Q128 172 116 172 L76 172 Q62 172 62 160 L58 66 Q58 52 70 52Z" fill="url(#c${id})" stroke="#2a2d31" stroke-width="1.5"/>
        <rect x="64" y="96" width="62" height="10" fill="${acc}"/><path d="M60 70 L40 176 M130 70 L150 176" stroke="#888" stroke-width="2.4"/>
        ${[78, 92, 106].map((x) => `<line x1="${x}" y1="52" x2="${x - 6}" y2="16" stroke="url(#m${id})" stroke-width="3"/><ellipse cx="${x - 6}" cy="14" rx="7" ry="5" fill="${dk}"/>`).join("")}<text x="95" y="135" text-anchor="middle" font-size="11" font-weight="900" fill="${acc}">${esc((item.brandName || "").toUpperCase())}</text>`);
    }
    // apparel & accessories
    const S = item.slot, ic = {
      glove: `<path d="M70 160 L66 90 Q64 70 76 70 Q84 70 84 84 L86 60 Q88 46 98 48 Q106 50 104 64 L106 54 Q110 42 120 46 Q126 50 122 70 L122 82 Q128 72 136 76 Q142 82 134 100 L118 150 Q114 162 100 162Z" fill="#f3f3f0" stroke="#999"/><rect x="70" y="148" width="46" height="12" fill="${acc}"/>`,
      shoes: `<path d="M30 132 Q34 108 64 106 L92 96 Q104 90 116 102 L134 116 Q160 120 162 138 L162 148 L30 148Z" fill="#f1f1f1" stroke="#999"/><path d="M30 148 L162 148 L160 158 L32 158Z" fill="${dk}"/><path d="M70 120 Q100 128 128 118" stroke="${acc}" stroke-width="5" fill="none"/>`,
      shirt: `<path d="M56 50 L80 40 Q95 52 110 40 L134 50 L156 78 L136 92 L132 82 L132 164 L58 164 L58 82 L54 92 L34 78Z" fill="${acc}" stroke="#333"/><path d="M80 40 L95 66 L110 40" fill="#fff" opacity=".85"/>`,
      pants: `<path d="M62 36 L128 36 L136 168 L106 168 L95 80 L84 168 L54 168Z" fill="${dk === "#141414" ? "#2f3540" : dk}" stroke="#555"/><rect x="62" y="36" width="66" height="10" fill="#222"/>`,
      hat: `<path d="M48 120 Q50 66 95 64 Q140 66 142 120Z" fill="${dk}" stroke="#444"/><path d="M40 120 Q95 112 166 132 Q120 140 40 124Z" fill="#222"/><circle cx="95" cy="98" r="9" fill="${acc}"/>`,
      rangefinder: `<rect x="44" y="72" width="104" height="66" rx="16" fill="${dk}" stroke="#555"/><circle cx="124" cy="105" r="22" fill="#111" stroke="${acc}" stroke-width="4"/><circle cx="124" cy="105" r="10" fill="#2a4d6e"/><rect x="58" y="62" width="26" height="12" rx="4" fill="${acc}"/>`,
      tech: `<rect x="50" y="56" width="92" height="84" rx="12" fill="${dk}" stroke="#555"/><rect x="60" y="66" width="72" height="44" rx="4" fill="#0f2a1e"/><path d="M64 104 Q84 70 104 92 T128 74" stroke="#7CFF6B" stroke-width="2.4" fill="none"/><circle cx="96" cy="124" r="6" fill="${acc}"/>`,
    };
    return svg(190, 190, defs(id, acc, dk) + (ic[S] || ic.tech));
  }

  // ---------------------------------------------------------------- item model
  Object.assign(C, {
    psState() { return (this.ps = this.ps || { cat: "driver", slot: null, sel: null, own: "all", sort: "rating", brand: "", tier: "" }); },
    /** fx of a club model in a slot, at its owned level + fittings (or level 1 if not owned). */
    psClubFx(slot, mid) {
      // v24: measured through the impact model from the model's construction archetype, its level and fittings
      return this.gearFx(slot, mid);
    },
    /** Every item in a category (for one club slot / apparel slot), as display records. */
    psItems(cat, slot) {
      const g = this.gear(), W = this.wardrobe(), st = this.st;
      if (CATS.find((c) => c[0] === cat)[2]) {
        // older generic models (kept for old saves) only show if you own one
        const fam = this.slotFam(slot), rows = D.GEAR.models[fam].filter((r) => r[0] === "stk" || textBrand(r[1]) || (g.own[slot] || {})[r[0]]), prices = rows.map((r) => this.modelCost(slot, r));
        return rows.map((r) => {
          const bk = brandKey(r), price = this.modelCost(slot, r), owned = !!(g.own[slot] || {})[r[0]], stats = rate(fam, this.psClubFx(slot, r[0]), { look: r[6] });
          return { key: `${slot}:${r[0]}`, cat, fam, slot, id: r[0], name: r[1], price, desc: r[4], look: r[6] || r[0], brand: bk, brandName: (BRAND[bk] || BRAND.titleist)[0],
            tier: tierOf(price, prices), stats, ovr: ovrOf(stats), owned, equipped: g.use[slot] === r[0], level: owned ? g.own[slot][r[0]] : 0, fx: r[3] };
        });
      }
      if (cat === "balls") {
        const prices = D.GEAR.balls.map((b) => b[2]);
        return D.GEAR.balls.map(([id, name, doz, fx, desc]) => {
          const bn = KNOWN_BALL.find((k) => name.startsWith(k)) || name.split(" ")[0], bk = textBrand(name) || "titleist", stats = rate("balls", this.ballFx(id));
          return { key: "ball:" + id, cat, fam: "balls", slot: "ball", id, name, price: doz, desc: desc || "Tour ball", brand: bk, brandName: bn, tier: tierOf(doz, prices), stats, ovr: ovrOf(stats),
            owned: (g.stock[id] || 0) > 0, equipped: g.ball === id, stock: g.stock[id] || 0, fx };
        });
      }
      const aslot = cat === "bags" ? "bag" : slot, list = D.APPAREL[aslot] || [], prices = list.map((x) => x[2]);
      return list.map(([id, name, price, fx, blurb, brand]) => {
        const bk = textBrand(brand) || Object.keys(BRAND).find((k) => BRAND[k][0] === brand) || null;
        return { key: `${aslot}:${id}`, cat, fam: cat === "bags" ? "bags" : "apparel", slot: aslot, id, name, price, desc: blurb, brand: bk || "titleist", brandName: brand,
          tier: tierOf(price, prices), stats: Object.fromEntries(Object.entries(fx).map(([k, v]) => [k, v])), ovr: Math.round(Object.values(fx).reduce((a, b) => a + b, 0) * 10) / 10,
          owned: W.own.includes(id), equipped: W.wear[aslot] === id, attr: true };
      });
    },
    psEquipped(items) { return items.find((x) => x.equipped) || null; },

    // ---------------------------------------------------------------- the shop tab
    tab_gear() {
      document.body.classList.add("shopWide");
      return `<div id="psRoot">${this.psHTML()}</div>`;
    },
    wire_gear() { this.psWire(); },
    psHTML() {
      const P = this.psState(), st = this.st, catDef = CATS.find((c) => c[0] === P.cat) || CATS[0];
      const rail = CATS.map(([k, n]) => `<button class="psCat ${k === P.cat ? "on" : ""} ${k === "mybag" ? "mine" : ""}" data-pscat="${k}">${n}</button>`).join("");
      const head = `<div class="psTop"><div><div class="psKicker">PRO SHOP</div><div class="psTitle">${catDef[1]}</div></div>
        <div class="psBank"><small>BANK</small><b id="psBank" class="${st.money < 0 ? "neg" : ""}">${money(st.money)}</b></div></div>`;
      if (P.cat === "mybag") return `<div class="psWrap bag"><nav class="psRail">${rail}</nav><section class="psMain">${head}${this.psBagHTML()}</section></div>`;
      // sub-slots (3W / 5W / 7W, long / short irons, apparel slots)
      const slots = catDef[2] || (P.cat === "apparel" ? APP_SLOTS() : P.cat === "bags" ? ["bag"] : ["ball"]);
      if (!slots.includes(P.slot)) P.slot = slots[0];
      const inBag = new Set((Golf.Clubs.clubs || []).map((cl) => this.gearCat(cl)));
      const slotName = (s) => (D.GEAR.slots[s] ? D.GEAR.slots[s][1] : D.APPAREL_SLOTS[s] || s);
      const sub = slots.length > 1 ? `<div class="psSlots">${slots.map((s) => `<button class="psSlot ${s === P.slot ? "on" : ""}" data-psslot="${s}">${esc(slotName(s))}${catDef[2] && !inBag.has(s) ? ' <i title="not in your 14">·</i>' : ""}</button>`).join("")}</div>` : "";
      let items = this.psItems(P.cat, P.slot);
      const brands = [...new Set(items.map((i) => i.brandName))].sort();
      const tot = items.length, ownedN = items.filter((i) => i.owned).length;
      if (P.own === "owned") items = items.filter((i) => i.owned); else if (P.own === "new") items = items.filter((i) => !i.owned);
      if (P.brand) items = items.filter((i) => i.brandName === P.brand);
      if (P.tier) items = items.filter((i) => i.tier === P.tier);
      const sorter = { rating: (a, b) => b.ovr - a.ovr, priceUp: (a, b) => a.price - b.price, priceDown: (a, b) => b.price - a.price, name: (a, b) => a.name.localeCompare(b.name) }[P.sort] || ((a, b) => b.ovr - a.ovr);
      items.sort((a, b) => (b.equipped - a.equipped) || sorter(a, b));
      const all = this.psItems(P.cat, P.slot), sel = all.find((i) => i.key === P.sel) || this.psEquipped(all) || all[0]; P.sel = sel && sel.key;
      const bar = `<div class="psBar">
        <div class="psSeg">${[["all", `All ${tot}`], ["owned", `Owned ${ownedN}`], ["new", `Not owned ${tot - ownedN}`]].map(([k, n]) => `<button class="${P.own === k ? "on" : ""}" data-psown="${k}">${n}</button>`).join("")}</div>
        <select id="psBrand"><option value="">All brands</option>${brands.map((b) => `<option ${P.brand === b ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>
        <select id="psTier"><option value="">All tiers</option>${TIERS.map(([k, n]) => `<option value="${k}" ${P.tier === k ? "selected" : ""}>${n}</option>`).join("")}</select>
        <select id="psSort">${[["rating", "Rating"], ["priceUp", "Price: low → high"], ["priceDown", "Price: high → low"], ["name", "Name"]].map(([k, n]) => `<option value="${k}" ${P.sort === k ? "selected" : ""}>Sort: ${n}</option>`).join("")}</select></div>`;
      const grid = items.length ? items.map((it, i) => this.psCard(it, i, it.key === P.sel)).join("") : `<div class="psEmpty">Nothing matches these filters.</div>`;
      return `<div class="psWrap"><nav class="psRail">${rail}</nav><section class="psMain">${head}${sub}${bar}<div class="psGrid" id="psGrid">${grid}</div></section>
        <aside class="psDetail" id="psDetail">${sel ? this.psDetailHTML(sel, all) : ""}</aside></div>`;
    },
    psCard(it, i, on) {
      const T = TIERS.find((t) => t[0] === it.tier);
      return `<button class="psCard t-${it.tier} ${on ? "on" : ""} ${it.equipped ? "eq" : ""}" data-psitem="${esc(it.key)}" style="animation-delay:${Math.min(i, 14) * 28}ms">
        <div class="psCardTop"><span class="psTier">${T[1]}</span>${it.equipped ? '<span class="psFlag eq">EQUIPPED</span>' : it.owned ? '<span class="psFlag own">OWNED</span>' : ""}</div>
        <div class="psCardArt">${art(it)}</div>
        <div class="psCardBrand">${esc(it.brandName)}</div><div class="psCardName">${esc(it.name)}</div>
        <div class="psCardFoot"><span class="psOvr">${it.attr ? "+" + it.ovr : it.ovr}<small>${it.attr ? "ATTR" : "OVR"}</small></span><span class="psPrice">${it.fam === "balls" ? `${money(it.price)}/dz` : it.owned ? (it.level ? "Lv " + it.level : "Owned") : it.price ? money(it.price) : "Free"}</span></div></button>`;
    },
    /** Big preview + stats + comparison vs the equipped item + actions. */
    psDetailHTML(it, all) {
      const st = this.st, cur = this.psEquipped(all), T = TIERS.find((t) => t[0] === it.tier), g = this.gear();
      const keys = it.attr ? [...new Set([...Object.keys(it.stats), ...Object.keys((cur && cur.stats) || {})])] : Object.keys(it.stats);
      const rows = keys.map((k) => {
        const v = it.stats[k] || 0, c = cur ? cur.stats[k] || 0 : null, d = c == null || cur.key === it.key ? 0 : +(v - c).toFixed(it.attr ? 1 : 0);
        const pct = it.attr ? clamp(v / 1.2, 0, 1) * 100 : v, cpct = c == null ? null : it.attr ? clamp(c / 1.2, 0, 1) * 100 : c;
        return `<div class="psStat"><div class="psStatN">${it.attr ? ATTR_N[k] || k : STATN[k]}</div>
          <div class="psStatBar"><i class="cur" style="width:${cpct == null ? 0 : cpct}%"></i><b data-w="${pct}" style="width:0%"></b></div>
          <div class="psStatV">${it.attr ? "+" + v : v}</div><div class="psDelta ${d > 0 ? "up" : d < 0 ? "dn" : ""}">${d > 0 ? "▲" + d : d < 0 ? "▼" + -d : "—"}</div></div>`;
      }).join("");
      const best = it.attr ? null : Object.entries(it.stats).sort((a, b) => b[1] - a[1])[0];
      const tally = cur && cur.key !== it.key ? keys.reduce((o, k) => { const d = (it.stats[k] || 0) - (cur.stats[k] || 0); if (d > 0) o[0]++; else if (d < 0) o[1]++; return o; }, [0, 0]) : null;
      const short = it.price - st.money;
      let act = "";
      if (it.fam === "balls") {
        act = `<div class="psPacks">${D.GEAR.packs.map(([pk, pn, qty, mul]) => { const c = Math.round(it.price * mul); return `<button class="btn ${st.money < c ? "dis" : ""}" data-pspack="${it.id}:${pk}">${pn} · ${money(c)}</button>`; }).join("")}</div>
          <div class="psStock">In stock: <b>${it.stock}</b>${it.stock ? ` · ${Math.max(0, Math.round(100 - (g.wear[it.id] || 0) / D.GEAR.ballLife * 100))}% life on the current ball` : ""}</div>
          ${it.equipped ? '<div class="psEqTag">GAMER BALL</div>' : it.owned ? `<button class="btn psEquip" data-psequip="1">Play this ball</button>` : '<div class="msub">Buy a pack to put it in play.</div>'}`;
      } else if (!it.owned) {
        act = short > 0 ? `<button class="btn psBuy dis" disabled>Buy · ${money(it.price)}</button><div class="psNeed">Need ${money(short)} more</div>`
          : `<button class="btn psBuy" data-psbuy="1">Buy · ${money(it.price)}</button><div class="msub">Bought items stay yours — equip whenever you like.</div>`;
      } else if (!it.equipped) act = `<button class="btn psEquip" data-psequip="1">Equip</button>`;
      else act = `<div class="psEqTag">EQUIPPED</div>${(it.attr || it.id !== "stk") ? `<button class="btn alt mini" data-psunequip="1">${it.attr ? "Unequip" : "Unequip (back to stock)"}</button>` : ""}`;
      // club progression (2K25: levels open fitting slots)
      let prog = "";
      if (it.owned && it.level) {
        const fam = it.fam, lvl = it.level, slots = fam === "putter" ? lvl - 1 : lvl, fits = (g.fit[it.slot] || {})[it.id] || [];
        prog = `<div class="psProg"><div class="psProgH">LEVEL ${lvl}/5 ${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= lvl ? "on" : ""}"></i>`).join("")}</div>
          ${lvl < 5 ? `<button class="btn mini ${st.money < this.levelCost(it.slot, lvl) ? "dis" : ""}" data-pslevel="1">Level up · ${money(this.levelCost(it.slot, lvl))}</button>` : '<span class="tag maj">MAX</span>'}
          <div class="psProgH">FITTINGS ${fits.length}/${slots}</div><div class="psFits">${D.GEAR.fittings.filter((f) => f[3].includes(fam)).map(([fid, n]) => `<button class="psFit ${fits.includes(fid) ? "on" : ""}" data-psfit="${fid}" title="${esc(fitNote(fid))}">${n.replace(" fitting", "").replace("Putt ", "")}<small>${fits.includes(fid) ? "✓" : money(D.GEAR.fitCost)}</small></button>`).join("")}</div>
          <div class="psFitNotes">${D.GEAR.fittings.filter((f) => f[3].includes(fam)).map(([fid, n]) => `<div><b>${esc(n.replace(" fitting", "").replace("Putt ", ""))}</b> ${esc(fitNote(fid))}</div>`).join("")}</div></div>`;
      }
      const inBag = !D.GEAR.slots[it.slot] || it.slot === "putter" || (Golf.Clubs.clubs || []).some((cl) => this.gearCat(cl) === it.slot);
      return `<div class="psDetIn" key="${esc(it.key)}"><div class="psDetArt t-${it.tier}">${art(it)}</div>
        <div class="psDetBrand">${esc(it.brandName)} <span class="psTier t-${it.tier}">${T[1]}</span></div><h3>${esc(it.name)}</h3>
        <div class="psDetSub">${esc(it.desc || "")}${best ? ` · Best for <b>${PLAYSTYLE[best[0]]}</b>` : ""}</div>
        ${measuredLine(it, this)}
        <div class="psCmpH"><span>${it.attr ? "ATTRIBUTE BONUS" : `RATING ${it.ovr}`}</span><span>${cur && cur.key !== it.key ? `vs ${esc(cur.name)}${tally ? ` · <em class="up">${tally[0]} better</em> <em class="dn">${tally[1]} worse</em>` : ""}` : cur ? "Currently equipped" : "Nothing equipped"}</span></div>
        <div class="psStats">${rows}</div>
        ${!inBag ? `<div class="warnTxt">${esc(D.GEAR.slots[it.slot][1])} isn't in your 14 — <button class="btn mini alt" id="psBagEdit">Edit bag</button></div>` : ""}
        <div class="psAct">${act}</div>${prog}</div>`;
    },

    // ---------------------------------------------------------------- inventory / my bag
    psBagHTML() {
      const g = this.gear(), W = this.wardrobe(), st = this.st;
      const inBag = new Set((Golf.Clubs.clubs || []).map((cl) => this.gearCat(cl)));
      const clubCards = Object.keys(D.GEAR.slots).map((slot) => {
        const it = this.psItems(CATS.find((c) => c[2] && c[2].includes(slot))[0], slot).find((x) => x.equipped), ownN = Object.keys(g.own[slot] || {}).length;
        return `<button class="psBagCard ${inBag.has(slot) ? "" : "out"}" data-psgo="${CATS.find((c) => c[2] && c[2].includes(slot))[0]}:${slot}:${esc(it.key)}"><div class="psBagSlot">${esc(D.GEAR.slots[slot][1])}${inBag.has(slot) ? "" : " · not in bag"}</div>
          <div class="psBagArt">${art(it)}</div><b>${esc(it.name)}</b><small>Lv ${it.level || 1} · ${it.ovr} OVR · ${ownN} owned</small></button>`;
      }).join("");
      const ball = this.psItems("balls").find((x) => x.equipped) || this.psItems("balls")[0];
      const wear = ["bag", ...APP_SLOTS()].map((s) => {
        const it = this.psItems(s === "bag" ? "bags" : "apparel", s).find((x) => x.equipped);
        return `<button class="psBagCard sm" data-psgo="${s === "bag" ? "bags" : "apparel"}:${s}:${it ? esc(it.key) : ""}"><div class="psBagSlot">${esc(D.APPAREL_SLOTS[s])}</div>${it ? `<div class="psBagArt">${art(it)}</div><b>${esc(it.name)}</b><small>${Object.entries(it.stats).map(([k, v]) => `${ATTR_N[k]} +${v}`).join(" · ")}</small>` : '<div class="psBagEmpty">Empty</div>'}</button>`;
      }).join("");
      // how the gear changes the golfer
      const base = st.attrs, eff = this.eff ? this.eff() : st.attrs;
      const attrRows = ["drive", "acc", "app", "sg", "putt", "comp"].map((k) => { const d = +((eff[k] || 0) - (base[k] || 0)).toFixed(1); return `<div class="psAttr"><span>${ATTR_N[k]}</span><b>${Math.round(eff[k])}</b><em class="${d > 0 ? "up" : ""}">${d > 0 ? "+" + d : ""}</em></div>`; }).join("");
      const dfx = this.psClubFx("D", g.use.D), ifx = this.psClubFx("shortIrons", g.use.shortIrons), pfx = this.psClubFx("putter", g.use.putter);
      const bfx = this.ballFx(this.ballInPlay() || "generic");
      const pct = (v) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;
      const impact = [["Driver ball speed", pct((dfx.speed || 0) + (bfx.speed || 0))], ["Driver accuracy", pct(-((dfx.disp || 0) + (bfx.disp || 0)))], ["Mishit forgiveness", pct((dfx.forg || 0) + (bfx.forg || 0))],
        ["Iron spin", pct((ifx.spin || 0) + (bfx.spin || 0))], ["Putting accuracy", pct(-(pfx.putt || 0))]].map(([n, v]) => `<div class="psImp"><span>${n}</span><b class="${v.startsWith("+") && v !== "+0%" ? "up" : v.startsWith("-") ? "dn" : ""}">${v}</b></div>`).join("");
      return `<div class="psBagTop"><div class="psBagSum"><div class="psKicker">GOLFER WITH GEAR</div><div class="psBigOvr">${Math.round(this.ovr())}<small>OVR</small></div><div class="psAttrs">${attrRows}</div></div>
          <div class="psBagSum"><div class="psKicker">EQUIPMENT IMPACT (on every shot)</div>${impact}<div class="msub">Ball: ${esc(ball ? ball.name : "generic")} (${ball ? ball.stock : 0} left)</div></div></div>
        <div class="psKicker">CLUBS · ${(Golf.Clubs.clubs || []).length}/14 in the bag <button class="btn mini alt" id="psBagEdit">Edit bag</button></div><div class="psBagGrid">${clubCards}</div>
        <div class="psKicker">BAG &amp; APPAREL</div><div class="psBagGrid">${wear}</div>`;
    },

    // ---------------------------------------------------------------- actions
    psRefresh(keepScroll = true) {
      const root = $("psRoot"); if (!root) return this.showHub("gear");
      const grid = $("psGrid"), y = grid ? grid.scrollTop : 0, main = root.querySelector(".psMain"), my = main ? main.scrollTop : 0;
      root.innerHTML = this.psHTML(); this.psWire();
      if (keepScroll) { if ($("psGrid")) $("psGrid").scrollTop = y; const m2 = root.querySelector(".psMain"); if (m2) m2.scrollTop = my; }
      // header bank in the career hub
      document.querySelectorAll(".crHeadR > div").forEach((d) => { const s = d.querySelector("small"); if (s && s.textContent === "BANK") { d.querySelector("b").textContent = money(this.st.money); d.querySelector("b").className = this.st.money < 0 ? "neg" : ""; } });
    },
    psAnimateBars() { requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll(".psStatBar b[data-w]").forEach((b) => (b.style.width = b.dataset.w + "%")))); },
    psFlash(text, kind = "ok") {
      const el = document.createElement("div"); el.className = "psFlash " + kind; el.innerHTML = text;
      ($("psRoot") || document.body).appendChild(el); setTimeout(() => el.classList.add("out"), 1300); setTimeout(() => el.remove(), 1800);
    },
    psWire() {
      const P = this.psState(), st = this.st, g = this.gear(), W = this.wardrobe();
      const root = $("psRoot"); if (!root) return;
      root.querySelectorAll("[data-pscat]").forEach((b) => (b.onclick = () => { if (P.cat !== b.dataset.pscat) { P.cat = b.dataset.pscat; P.slot = null; P.sel = null; P.brand = ""; P.tier = ""; } this.psRefresh(false); }));
      root.querySelectorAll("[data-psslot]").forEach((b) => (b.onclick = () => { P.slot = b.dataset.psslot; P.sel = null; P.brand = ""; this.psRefresh(false); }));
      root.querySelectorAll("[data-psown]").forEach((b) => (b.onclick = () => { P.own = b.dataset.psown; this.psRefresh(); }));
      if ($("psBrand")) $("psBrand").onchange = (e) => { P.brand = e.target.value; this.psRefresh(); };
      if ($("psTier")) $("psTier").onchange = (e) => { P.tier = e.target.value; this.psRefresh(); };
      if ($("psSort")) $("psSort").onchange = (e) => { P.sort = e.target.value; this.psRefresh(); };
      root.querySelectorAll("[data-psitem]").forEach((b) => (b.onclick = () => {
        P.sel = b.dataset.psitem; root.querySelectorAll(".psCard.on").forEach((x) => x.classList.remove("on")); b.classList.add("on");
        const it = this.psItems(P.cat, P.slot).find((i) => i.key === P.sel), det = $("psDetail");
        det.innerHTML = this.psDetailHTML(it, this.psItems(P.cat, P.slot)); det.classList.remove("swap"); void det.offsetWidth; det.classList.add("swap");
        this.psWireDetail(); this.psAnimateBars();
      }));
      root.querySelectorAll("[data-psgo]").forEach((b) => (b.onclick = () => { const [c, s, ...rest] = b.dataset.psgo.split(":"), k = rest.join(":"); P.cat = c; P.slot = s; P.sel = k || null; P.own = "all"; P.brand = ""; P.tier = ""; this.psRefresh(false); }));
      if ($("psBagEdit")) $("psBagEdit").onclick = () => { document.body.classList.remove("shopWide"); Golf.UI.showCustomize(false, "bag", () => this.showHub("gear")); };
      this.psWireDetail(); this.psAnimateBars();
    },
    psWireDetail() {
      const P = this.psState(), st = this.st, g = this.gear(), W = this.wardrobe(), root = $("psRoot");
      if (!root || P.cat === "mybag") return;
      const it = this.psItems(P.cat, P.slot).find((i) => i.key === P.sel); if (!it) return;
      const save = () => { st.world.me.ovr = Math.round(this.ovr()); this.save(); };
      const pay = (c) => { if (st.money < c) { this.psFlash(`Not enough money — need ${money(c - st.money)} more`, "bad"); return false; } st.money -= c; return true; };
      const det = $("psDetail");
      const on = (sel, fn) => det.querySelectorAll(sel).forEach((b) => (b.onclick = fn.bind(this, b)));
      on("[data-psbuy]", () => {
        if (it.owned || !pay(it.price)) return;
        if (it.attr) W.own.push(it.id);
        else { g.own[it.slot][it.id] = 1; g.fit[it.slot][it.id] = []; this.news(`${st.name} adds a new ${D.GEAR.slots[it.slot][1].toLowerCase()}: ${it.name}`, `Spent ${money(it.price)}.`, "press"); }
        save(); this.psFlash(`<b>PURCHASED</b>${esc(it.name)}<small>−${money(it.price)}</small>`); this.psRefresh();
      });
      on("[data-psequip]", () => {
        if (it.fam === "balls") { if (!it.stock) return; g.ball = it.id; }
        else if (it.attr) { if (!it.owned) return; W.wear[it.slot] = it.id; }
        else { if (!it.owned) return; g.use[it.slot] = it.id; }
        save(); this.psFlash(`<b>EQUIPPED</b>${esc(it.name)}`); this.psRefresh();
      });
      on("[data-psunequip]", () => { if (it.attr) W.wear[it.slot] = null; else g.use[it.slot] = "stk"; save(); this.psFlash(`Unequipped ${esc(it.name)}`, "info"); this.psRefresh(); });
      on("[data-pspack]", (b) => {
        const [id, pk] = b.dataset.pspack.split(":"), B = D.GEAR.balls.find((x) => x[0] === id), Pk = D.GEAR.packs.find((x) => x[0] === pk);
        if (!pay(Math.round(B[2] * Pk[3]))) return;
        g.stock[id] = (g.stock[id] || 0) + Pk[2]; if (!this.ballInPlay()) g.ball = id;
        save(); this.psFlash(`<b>+${Pk[2]} BALLS</b>${esc(B[1])}`); this.psRefresh();
      });
      on("[data-pslevel]", () => { const l = g.own[it.slot][it.id] || 1; if (l >= 5 || !pay(this.levelCost(it.slot, l))) return; g.own[it.slot][it.id] = l + 1; save(); this.psFlash(`<b>LEVEL ${l + 1}</b>${esc(it.name)}`); this.psRefresh(); });
      on("[data-psfit]", (b) => {
        const f = b.dataset.psfit, fits = (g.fit[it.slot][it.id] = g.fit[it.slot][it.id] || []), lvl = g.own[it.slot][it.id] || 1, slots = it.fam === "putter" ? lvl - 1 : lvl;
        if (fits.includes(f)) { fits.splice(fits.indexOf(f), 1); save(); return this.psRefresh(); }
        if (fits.length >= slots) { this.psFlash("No free fitting slot — level the club up", "bad"); return; }
        if (!pay(D.GEAR.fitCost)) return; fits.push(f); save(); this.psFlash("<b>FITTED</b>" + esc(b.textContent.replace(/\$.*/, ""))); this.psRefresh();
      });
      if ($("psBagEdit")) $("psBagEdit").onclick = () => { document.body.classList.remove("shopWide"); Golf.UI.showCustomize(false, "bag", () => this.showHub("gear")); };
    },
  });

  // leaving the Pro Shop tab drops the wide layout
  const show = C.showHub;
  C.showHub = function (tab = "home") { if (tab !== "gear") document.body.classList.remove("shopWide"); return show.call(this, tab); };
  const ui = Golf.UI && Golf.UI.showHome;
  if (ui) Golf.UI.showHome = function () { document.body.classList.remove("shopWide"); return ui.apply(this, arguments); };
  Golf.ProShop = { CATS, rate, art, BRAND };
})();
