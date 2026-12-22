/**
 * Career data, part 2: the real-brand pro shop (clubs, balls, apparel, accessories), press conferences,
 * off-course decisions, injuries, staff candidates and the gym. Loaded after career-data.js and merged into it.
 *
 * Club model rows: [id, name, price, fx, blurb, brand, look]
 *   fx   — speed / disp / spin / forg / putt (same meaning as before)
 *   look — the 3D head archetype (clubmodels.js): driver stk|tour|max|draw|mini, irons mb|t100|pd|stk|sgi,
 *          hybrids stk|tour|rescue|utility, wedges stk|tour|ht|cav, putters stk|tour|mallet|moi|armlock|broom
 */
(function () {
  const D = Golf.CareerData;
  const M = (id, name, price, fx, blurb, brand, look) => [id, name, price, fx, blurb, brand, look];

  const MODELS = {
    driver: [
      M("stk", "Stock driver", 0, {}, "Bag default", "titleist", "stk"),
      M("gt3", "Titleist GT3", 8200, { speed: 0.012, disp: -0.03, spin: -0.03 }, "Adjustable, tour-shaped", "titleist", "tour"),
      M("gt2", "Titleist GT2", 7800, { speed: 0.008, disp: -0.05, forg: 0.08 }, "Mid spin all-rounder", "titleist", "stk"),
      M("qi35ls", "TaylorMade Qi35 LS", 8400, { speed: 0.016, disp: 0.02, spin: -0.06 }, "Low spin bomber", "taylormade", "tour"),
      M("qi35max", "TaylorMade Qi35 Max", 7900, { speed: 0.004, disp: -0.08, forg: 0.18 }, "10K MOI forgiveness", "taylormade", "max"),
      M("elyte3d", "Callaway Elyte Triple Diamond", 8300, { speed: 0.015, disp: 0.01, spin: -0.05 }, "Compact, workable", "callaway", "tour"),
      M("elytex", "Callaway Elyte X", 7600, { speed: 0.006, disp: -0.05, forg: 0.1 }, "Draw-friendly", "callaway", "draw"),
      M("g440lst", "Ping G440 LST", 7900, { speed: 0.012, disp: -0.02, spin: -0.04 }, "Low spin, workable", "ping", "tour"),
      M("g440max", "Ping G440 Max", 7700, { speed: 0.003, disp: -0.1, forg: 0.2 }, "Fairway finder", "ping", "max"),
      M("dsadapt", "Cobra DS-Adapt LS", 7200, { speed: 0.013, disp: 0.01, spin: -0.04 }, "Adjustable hosel, low spin", "cobra", "tour"),
      M("zxils", "Srixon ZXi LS", 7300, { speed: 0.012, disp: -0.01, spin: -0.04 }, "Tour feel", "srixon", "tour"),
      M("stmax", "Mizuno ST-Max 230", 6900, { speed: 0.005, disp: -0.07, forg: 0.14 }, "Max forgiveness", "mizuno", "max"),
      M("blackops", "PXG Black Ops", 8600, { speed: 0.014, disp: -0.02, forg: 0.06 }, "Mid launch, mid spin", "pxg", "stk"),
      M("qi35mini", "TaylorMade Qi35 BRNR Mini", 6800, { speed: -0.012, disp: -0.13, forg: 0.08 }, "Mini driver: tighter, shorter", "taylormade", "mini"),
    ],
    woods: [
      M("stk", "Stock fairway wood", 0, {}, "Bag default", "titleist", "stk"),
      M("gt2f", "Titleist GT2 fairway", 4000, { speed: 0.008, disp: -0.03, forg: 0.06 }, "All-round fairway", "titleist", "stk"),
      M("qi35f", "TaylorMade Qi35 fairway", 4100, { speed: 0.01, disp: -0.02 }, "High launch, easy to get up", "taylormade", "hl"),
      M("elytef", "Callaway Elyte fairway", 4000, { speed: 0.009, forg: 0.08 }, "Balanced all-rounder", "callaway", "stk"),
      M("g440f", "Ping G440 fairway", 3800, { speed: 0.004, disp: -0.06, forg: 0.12 }, "Off the deck", "ping", "hl"),
      M("dsadaptf", "Cobra DS-Adapt fairway", 3500, { speed: 0.008, disp: -0.02 }, "Adjustable", "cobra", "stk"),
      M("zxif", "Srixon ZXi fairway", 3600, { speed: 0.01, spin: -0.03 }, "Penetrating", "srixon", "tour"),
      M("stmaxf", "Mizuno ST-Max fairway", 3400, { disp: -0.05, forg: 0.12 }, "Easy to hit", "mizuno", "hl"),
      M("bofw", "PXG Black Ops fairway", 4300, { speed: 0.012, disp: 0.02, forg: -0.02 }, "Tee-shot weapon", "pxg", "mini"),
    ],
    hybrids: [
      M("stk", "Stock hybrid", 0, {}, "Bag default", "titleist", "stk"),
      M("gt2h", "Titleist GT2 hybrid", 3200, { speed: 0.006, disp: -0.04, forg: 0.08 }, "Versatile", "titleist", "stk"),
      M("u505", "Titleist U505 utility", 3000, { speed: 0.006, disp: -0.03, spin: -0.04 }, "Driving iron", "titleist", "utility"),
      M("qi35r", "TaylorMade Qi35 Rescue", 3100, { disp: -0.05, forg: 0.14 }, "Out of anything", "taylormade", "rescue"),
      M("elyteh", "Callaway Elyte hybrid", 3000, { speed: 0.006, forg: 0.1 }, "Versatile all-rounder", "callaway", "stk"),
      M("g440h", "Ping G440 hybrid", 2900, { disp: -0.06, forg: 0.12 }, "Point and shoot", "ping", "rescue"),
      M("zxiu", "Srixon ZXi U", 2900, { speed: 0.008, disp: -0.03, spin: -0.04 }, "Utility iron", "srixon", "utility"),
      M("fliHi", "Mizuno Pro Fli-Hi", 2800, { speed: 0.005, disp: -0.03 }, "Hollow utility", "mizuno", "utility"),
      M("0317x", "PXG 0317 X", 3300, { speed: 0.01, disp: -0.02 }, "Tour hybrid", "pxg", "tour"),
    ],
    irons: [
      M("stk", "Stock game-improvement irons", 0, { forg: 0.08 }, "Bag default", "titleist", "stk"),
      M("t100", "Titleist T100", 12000, { disp: -0.06, spin: 0.04, forg: -0.03 }, "Tour workhorse", "titleist", "t100"),
      M("620mb", "Titleist 620 MB", 14000, { disp: -0.1, spin: 0.06, forg: -0.15 }, "Pure strikes only", "titleist", "mb"),
      M("t200", "Titleist T200", 10500, { speed: 0.012, spin: -0.03, forg: 0.05 }, "Players distance", "titleist", "pd"),
      M("p770", "TaylorMade P770", 11000, { speed: 0.014, spin: -0.04, forg: 0.05 }, "Hollow speed", "taylormade", "pd"),
      M("p7mb", "TaylorMade P7MB", 13500, { disp: -0.09, spin: 0.06, forg: -0.13 }, "Blade control", "taylormade", "mb"),
      M("apexpro", "Callaway Apex Pro", 11500, { disp: -0.05, spin: 0.03 }, "Forged control", "callaway", "t100"),
      M("apexcb", "Callaway Apex CB", 12500, { disp: -0.07, spin: 0.05, forg: -0.06 }, "Compact cavity", "callaway", "t100"),
      M("bpt", "Ping Blueprint T", 13000, { disp: -0.08, spin: 0.05, forg: -0.1 }, "Precision blade", "ping", "mb"),
      M("i240", "Ping i240", 10000, { disp: -0.04, forg: 0.04 }, "Players iron", "ping", "t100"),
      M("g440i", "Ping G440 irons", 7500, { speed: 0.01, forg: 0.2, spin: -0.04 }, "Max forgiveness", "ping", "sgi"),
      M("pro241", "Mizuno Pro 241", 13200, { disp: -0.09, spin: 0.06, forg: -0.12 }, "Grain-flow forged blade", "mizuno", "mb"),
      M("jpx925", "Mizuno JPX925 Hot Metal", 8000, { speed: 0.012, forg: 0.16 }, "Hot face", "mizuno", "sgi"),
      M("zxi7", "Srixon ZXi7", 11500, { disp: -0.06, spin: 0.04 }, "Tour cavity", "srixon", "t100"),
      M("kingtour", "Cobra King Tour", 9800, { disp: -0.05, spin: 0.03 }, "Forged MIM", "cobra", "t100"),
      M("0311p", "PXG 0311 P Gen7", 12000, { speed: 0.012, forg: 0.06 }, "Hollow forged", "pxg", "pd"),
    ],
    wedges: [
      M("stk", "Stock wedges", 0, {}, "Bag default", "titleist", "stk"),
      M("sm10", "Titleist Vokey SM10", 5200, { spin: 0.08, disp: -0.04 }, "The tour standard", "titleist", "stk"),
      M("wworks", "Titleist Vokey WedgeWorks", 6500, { spin: 0.1, disp: -0.05 }, "Tour grinds", "titleist", "tour"),
      M("rtz", "Cleveland RTZ", 4800, { spin: 0.09, disp: -0.03 }, "Tour-standard spin", "srixon", "stk"),
      M("cbx4", "Cleveland CBX4", 4000, { disp: -0.02, forg: 0.14 }, "Cavity-back forgiveness", "srixon", "cav"),
      M("mg4", "TaylorMade MG4", 4700, { spin: 0.08, disp: -0.03 }, "Milled grind", "taylormade", "stk"),
      M("hitoe", "TaylorMade Hi-Toe 3", 5000, { spin: 0.1, forg: 0.06 }, "Open-face shots", "taylormade", "ht"),
      M("opus", "Callaway Opus", 4800, { spin: 0.08, disp: -0.03 }, "Tour-standard spin", "callaway", "stk"),
      M("s159", "Ping s159", 4600, { spin: 0.07, forg: 0.04 }, "Hydropearl finish", "ping", "tour"),
      M("t24", "Mizuno T24", 4700, { spin: 0.07, disp: -0.04 }, "Forged feel", "mizuno", "stk"),
      M("sugar", "PXG Sugar Daddy III", 5300, { spin: 0.09, disp: -0.03 }, "Milled faces", "pxg", "tour"),
    ],
    putter: [
      M("stk", "Stock blade putter", 0, {}, "Bag default", "titleist", "stk"),
      M("newport2", "Scotty Cameron Newport 2", 9000, { putt: -0.08, feel: 1 }, "Classic blade", "titleist", "tour"),
      M("phantom7", "Scotty Cameron Phantom 7", 9500, { putt: -0.11 }, "Tour mallet", "titleist", "moi"),
      M("ai7", "Odyssey Ai-One #7", 6000, { putt: -0.1 }, "Ai face insert", "callaway", "mallet"),
      M("tri5k", "Odyssey Tri-Hot 5K Two", 6500, { putt: -0.08 }, "Milled blade", "callaway", "stk"),
      M("spider", "TaylorMade Spider Tour X", 7500, { putt: -0.12 }, "High MOI", "taylormade", "moi"),
      M("mezz", "L.A.B. Golf Mezz.1 Max", 8000, { putt: -0.13 }, "Lie-angle balanced", "lab", "mallet"),
      M("labarm", "L.A.B. Golf OZ.1i Armlock", 8200, { putt: -0.13, forg: 0.02 }, "Arm-lock: quiet hands", "lab", "armlock"),
      M("anser", "Ping PLD Anser", 7000, { putt: -0.08, feel: 1 }, "Milled Anser", "ping", "tour"),
      M("queenb", "Bettinardi Queen B", 7600, { putt: -0.09 }, "Honeycomb milled", "bettinardi", "stk"),
      M("broom", "Odyssey Long broomstick", 5000, { putt: -0.06, forg: 0.05 }, "Pendulum stroke", "callaway", "broom"),
    ],
  };

  const BALLS = [
    ["kirk", "Kirkland Signature 3-piece", 30, { speed: 0.002, spin: -0.02 }, 1],
    ["vice", "Vice Pro Plus", 40, { speed: 0.004, spin: 0.01 }, 1],
    ["tourbxs", "Bridgestone Tour B XS", 50, { spin: 0.05, disp: -0.01 }, 1],
    ["zstar", "Srixon Z-Star", 45, { spin: 0.04 }, 1],
    ["chrome", "Callaway Chrome Tour", 52, { speed: 0.004, spin: 0.03 }, 1],
    ["tp5", "TaylorMade TP5", 50, { speed: 0.004, spin: 0.04 }, 1],
    ["tp5x", "TaylorMade TP5x", 50, { speed: 0.008, spin: 0.01 }, 1],
    ["prov1", "Titleist Pro V1", 55, { speed: 0.004, spin: 0.05, disp: -0.01 }, 1],
    ["prov1x", "Titleist Pro V1x", 55, { speed: 0.008, spin: 0.03 }, 1],
  ];

  /** Apparel & accessories: [id, name, price, { attrs (permanent while worn), pot (potential) }, blurb, brand]. One per slot. */
  const APPAREL = {
    glove: [["fjstasof", "FootJoy StaSof glove", 30, { acc: 0.6 }, "Grip pressure feel", "FootJoy"], ["titplay", "Titleist Players glove", 28, { app: 0.6 }, "Cabretta leather", "Titleist"],
      ["calltour", "Callaway Tour Authentic glove", 26, { acc: 0.4, app: 0.3 }, "Thin and soft", "Callaway"], ["tmtour", "TaylorMade Tour Preferred glove", 26, { drive: 0.5 }, "Tacky grip", "TaylorMade"],
      ["mizpro", "Mizuno Pro glove", 25, { sg: 0.5 }, "Thin feel", "Mizuno"], ["bridge", "Bridgestone Tour glove", 22, { app: 0.4 }, "Durable", "Bridgestone"]],
    shoes: [["fjprem", "FootJoy Premiere Series", 230, { acc: 0.6, pot: 0.3 }, "Stable classic", "FootJoy"], ["fjhyper", "FootJoy HyperFlex", 200, { drive: 0.7 }, "Ground force", "FootJoy"],
      ["aj1", "Nike Air Jordan 1 Low G", 160, { comp: 0.5 }, "Style points", "Nike"], ["infinity", "Nike Infinity Tour", 180, { acc: 0.4, comp: 0.3 }, "All-day comfort", "Nike"],
      ["tour360", "adidas Tour360 24", 220, { drive: 0.6, acc: 0.3 }, "Boost foam", "adidas"], ["codechaos", "adidas Codechaos", 160, { acc: 0.4 }, "Spikeless grip", "adidas"],
      ["biom", "ECCO Biom H5", 230, { comp: 0.4, pot: 0.3 }, "Natural motion", "ECCO"], ["mg4p", "G/FORE MG4+", 225, { comp: 0.6 }, "Statement shoe", "G/FORE"],
      ["phcat", "Puma Phantomcat Nitro", 180, { drive: 0.5 }, "Nitro foam", "Puma"], ["uadrive", "Under Armour Drive Pro", 190, { drive: 0.4, acc: 0.3 }, "Locked-in", "Under Armour"]],
    shirt: [["nikedri", "Nike Dri-FIT Tour polo", 90, { comp: 0.3 }, "Sweat-wicking", "Nike"], ["adiult", "adidas Ultimate365 polo", 75, { comp: 0.2 }, "Stretch", "adidas"],
      ["fjpolo", "FootJoy ProDry polo", 85, { comp: 0.2, acc: 0.1 }, "Tour staple", "FootJoy"], ["pmpolo", "Peter Millar Crown Sport", 110, { comp: 0.4 }, "Country-club cool", "Peter Millar"],
      ["jlpolo", "J.Lindeberg Tour Tech", 120, { comp: 0.3, drive: 0.1 }, "Slim fit", "J.Lindeberg"], ["grpolo", "Greyson Saranac", 105, { comp: 0.3 }, "Lifestyle", "Greyson"],
      ["malbon", "Malbon Golf Buckets polo", 125, { comp: 0.5 }, "Streetwear", "Malbon"], ["uapolo", "Under Armour Iso-Chill", 70, { comp: 0.2 }, "Cooling", "Under Armour"],
      ["tmpolo", "TravisMathew Heater", 95, { comp: 0.3 }, "Laid back", "TravisMathew"], ["pumapolo", "Puma Cloudspun", 70, { comp: 0.2 }, "Soft", "Puma"]],
    pants: [["nikepant", "Nike Dri-FIT Victory pants", 85, { acc: 0.2 }, "Clean", "Nike"], ["adipant", "adidas Ultimate365 Tour", 100, { acc: 0.2, drive: 0.1 }, "Stretch", "adidas"],
      ["pmpant", "Peter Millar Surge", 125, { comp: 0.3 }, "Performance trouser", "Peter Millar"], ["jlpant", "J.Lindeberg Elof", 140, { comp: 0.2, acc: 0.2 }, "Tailored", "J.Lindeberg"],
      ["uapant", "Under Armour Drive", 85, { drive: 0.2 }, "Free movement", "Under Armour"], ["fjpant", "FootJoy Performance", 90, { acc: 0.2 }, "Tour fit", "FootJoy"]],
    hat: [["titcap", "Titleist Tour Performance cap", 35, { comp: 0.2 }, "Classic", "Titleist"], ["tmcap", "TaylorMade Tour Radar", 32, { comp: 0.2 }, "Lightweight", "TaylorMade"],
      ["nikecap", "Nike AeroBill Legacy91", 30, { comp: 0.2 }, "Tour cap", "Nike"], ["malcap", "Malbon Buckets rope hat", 45, { comp: 0.3 }, "Statement", "Malbon"],
      ["callcap", "Callaway Tour cap", 30, { comp: 0.2 }, "Staff look", "Callaway"], ["visor", "Under Armour Iso-Chill visor", 28, { comp: 0.1, acc: 0.1 }, "Old school", "Under Armour"]],
    rangefinder: [["prox3", "Bushnell Pro X3+", 650, { app: 1.0, pot: 0.5 }, "Slope & wind", "Bushnell"], ["tourv6", "Bushnell Tour V6", 350, { app: 0.6 }, "Locks the pin", "Bushnell"],
      ["z30", "Garmin Approach Z30", 400, { app: 0.7 }, "Green view", "Garmin"], ["s70", "Garmin Approach S70 watch", 550, { app: 0.5, putt: 0.2 }, "Data on your wrist", "Garmin"],
      ["coolshot", "Nikon Coolshot Pro II", 450, { app: 0.6 }, "Optics", "Nikon"], ["ppnx", "Precision Pro NX10", 250, { app: 0.4 }, "Value", "Precision Pro"]],
    bag: [["titstand", "Titleist Players 4 stand bag", 280, { pot: 0.2 }, "Light", "Titleist"], ["vessel", "Vessel Player IV", 400, { comp: 0.3 }, "Premium", "Vessel"],
      ["jones", "Jones Trouper", 260, { comp: 0.2 }, "Retro", "Jones"], ["hoofer", "Ping Hoofer", 280, { pot: 0.2 }, "Iconic", "Ping"], ["tourbag", "TaylorMade Tour staff bag", 650, { comp: 0.5, pot: 0.3 }, "Tour presence", "TaylorMade"]],
    tech: [["trackman", "TrackMan iO launch monitor", 20000, { app: 1.2, acc: 0.6, pot: 1.0 }, "Practise with data", "TrackMan"], ["gcquad", "Foresight GCQuad", 16000, { app: 1.0, acc: 0.5, pot: 0.8 }, "Tour-proven", "Foresight"],
      ["mevo", "FlightScope Mevo+", 2300, { app: 0.5, pot: 0.3 }, "Portable data", "FlightScope"], ["blast", "Blast Golf putting sensor", 200, { putt: 0.6 }, "Stroke analytics", "Blast"],
      ["whoop", "WHOOP 5.0", 300, { comp: 0.5, pot: 0.2 }, "Recovery tracking", "WHOOP"]],
  };
  const APPAREL_SLOTS = { glove: "Glove", shoes: "Shoes", shirt: "Polo", pants: "Trousers", hat: "Hat", rangefinder: "Rangefinder / GPS", bag: "Bag", tech: "Training tech" };

  /** Brand palettes for the 3D clubs (clubmodels.js). */
  const CLUB_BRANDS = ["titleist", "taylormade", "callaway", "ping", "cobra", "mizuno", "srixon", "pxg", "lab", "bettinardi"];

  // ---------------------------------------------------------------- press conferences (2K-style: 4 answers, personality moves)
  // answers: [text, persona (+fan favourite / -villain), followers multiplier]
  const PRESS = {
    win: [
      ["Par Pursuit Post", "Congratulations on the win! What was the key out there today?", [["Honestly, the crowd carried me. This one's for them.", 9, 1.0], ["I trusted my process and stayed present.", 4, 0.9], ["I'm the best player in this field and I just proved it.", -10, 1.5], ["Everyone else just choked. I'll take it.", -14, 1.8]]],
      ["Golf Channel", "You closed it out under pressure. Where does this rank in your career?", [["Right at the top — I'm grateful to my team.", 8, 0.9], ["It's one win. I'm here for majors.", -4, 1.2], ["It's about time people noticed.", -9, 1.4], ["I'll celebrate tonight and get back to work tomorrow.", 5, 1.0]]],
      ["The Fried Egg", "Fans were chanting your name on 18. What did that mean to you?", [["Everything. They make this game special.", 10, 1.1], ["I didn't hear them — I was locked in.", -2, 1.0], ["Some of them were chanting for the other guy. They're quiet now.", -12, 1.7], ["It gave me chills. I love this place.", 7, 1.0]]],
    ],
    major: [
      ["PGA TOUR Media", "You're a major champion. Is this the start of something bigger?", [["I mean, it's pretty much a given I'll win Rookie of the Year now.", -8, 1.6], ["I just want to keep learning and getting better.", 6, 0.9], ["This is the first of many. Get used to it.", -12, 1.8], ["I couldn't have done it without my team and family.", 10, 1.0]]],
    ],
    top10: [
      ["Golf Digest", "Solid week. What did you learn about your game?", [["My wedges are close — the scoring will come.", 3, 0.9], ["Top 10 isn't the goal. I came to win.", -6, 1.2], ["The course was set up badly, honestly.", -10, 1.4], ["Thankful for the fans this week, they were great.", 7, 1.0]]],
      ["No Laying Up", "You were in the mix on Sunday. What happened down the stretch?", [["I hit a couple loose shots. I'll own that.", 5, 0.9], ["Bad breaks. Nothing I could do.", -5, 1.1], ["The guys ahead of me got lucky.", -11, 1.5], ["I'm proud of the fight. Next week.", 4, 1.0]]],
    ],
    mc: [
      ["Golfweek", "Tough week, missing the cut. How do you bounce back?", [["Back to the range. That's on me.", 6, 0.8], ["The greens were awful. Not my fault.", -9, 1.3], ["I'll come back stronger — watch.", -2, 1.1], ["Honestly, I need a week off to reset.", 2, 0.9]]],
    ],
    rival: [
      ["Barstool Golf", "Your rival said you've 'never won anything that matters.' Response?", [["He's entitled to his opinion. I'll let my clubs talk.", 6, 1.1], ["Look at the leaderboard. Who's ahead?", -8, 1.6], ["He's scared. You can tell.", -13, 1.9], ["We're friends off the course — it's banter.", 9, 1.0]]],
    ],
    liv: [
      ["The Athletic", "There are reports LIV Golf has approached you. Any truth to that?", [["I'm focused on the PGA TOUR and winning majors.", 7, 1.0], ["Everyone has a price. We'll see.", -7, 1.5], ["I don't talk about business in public.", 0, 1.0], ["If they show me the money, I'm listening.", -11, 1.6]]],
    ],
  };

  // ---------------------------------------------------------------- off-course decisions (random weekly)
  // { id, from, title, msg, choices: [[label, effects]] } effects: money, persona, followers, rest, injury, xp, rel (all staff), attr:{k:v}, news
  const DECISIONS = [
    { id: "charity", from: "St. Jude Children's Research Hospital", msg: "Would you host a junior clinic for our patients this off week?", choices: [["Absolutely — I'll be there.", { persona: 8, followers: 0.04, rest: -1, news: "spends the week with kids at St. Jude" }], ["Send a signed flag instead.", { persona: 2, money: -500 }], ["Not this time.", { persona: -3 }]] },
    { id: "flight", from: "Your manager", msg: "Your flight's cancelled. A private charter costs $18,000 — or take the red-eye.", choices: [["Book the charter.", { money: -18000, rest: 1 }], ["Red-eye it is.", { rest: -2 }], ["Drive overnight.", { rest: -3, followers: 0.005 }]] },
    { id: "proto", from: "Equipment rep", msg: "We've got a prototype driver. Want to put it in play this week?", choices: [["Game it — let's see.", { gamble: "proto" }], ["Stick with what I know.", {}]] },
    { id: "viral", from: "Your social media team", msg: "A clip of you trick-shotting with fans is going viral. Post a follow-up?", choices: [["Post it — lean in.", { followers: 0.08, persona: 4 }], ["Post a cheeky challenge to the Tour.", { followers: 0.12, persona: -5 }], ["Keep it low key.", {}]] },
    { id: "callout", from: "Golf Twitter", msg: "A rival mocked your swing on a podcast. Clap back?", choices: [["Take the high road.", { persona: 5 }], ["Fire back on social.", { persona: -8, followers: 0.1, clutch: 1 }], ["Ignore it and grind.", { xp: 20 }]] },
    { id: "raise", from: "Your caddie", msg: "I've been looping for you all year. I'd like a raise.", choices: [["You've earned it.", { money: -15000, rel: 15 }], ["Let's revisit after the next win.", { rel: -8 }], ["No.", { rel: -20, persona: -3 }]] },
    { id: "luggage", from: "The airline", msg: "Your clubs didn't make the connection. They'll arrive Friday.", choices: [["Rent a set for the pro-am.", { money: -400, rest: -1 }], ["Practise putting only until they arrive.", { xp: 10 }]] },
    { id: "foodpoison", from: "Your physio", msg: "You picked up a stomach bug. Rest, or practise through it?", choices: [["Rest up.", { rest: 1, xp: -10 }], ["Grind through it.", { rest: -3, injury: 0.15 }]] },
    { id: "podcast", from: "Subpar podcast", msg: "We'd love to have you on the show this week.", choices: [["Do it — open up about my journey.", { persona: 6, followers: 0.05 }], ["Go on and stir the pot.", { persona: -7, followers: 0.09 }], ["Pass.", {}]] },
    { id: "proam", from: "Tournament director", msg: "A CEO wants you as his pro-am partner. He's... a lot.", choices: [["Smile and make his day.", { persona: 5, money: 8000 }], ["Politely play your own game.", { persona: 0 }], ["Skip the pro-am.", { persona: -6, rest: 1 }]] },
    { id: "lesson", from: "A Hall of Famer", msg: "I've watched your short game. Want to spend an afternoon together?", choices: [["Absolutely.", { attr: { sg: 0.6 }, rest: -1 }], ["Thanks, but I'm set.", { persona: -2 }]] },
    { id: "nightout", from: "Your playing partners", msg: "Big night out in town — you in?", choices: [["Count me in.", { persona: 5, rest: -2, followers: 0.02 }], ["Early night.", { rest: 1 }]] },
    { id: "slowplay", from: "PGA TOUR rules official", msg: "Your group was put on the clock. Media want a comment.", choices: [["Fair enough, we were slow.", { persona: 4 }], ["The groups ahead were the problem.", { persona: -6, followers: 0.03 }]] },
    { id: "fanshot", from: "A young fan", msg: "Can I get a photo? It's my birthday!", choices: [["Of course! Sign the hat too.", { persona: 6, followers: 0.01 }], ["Not now, I'm warming up.", { persona: -5 }]] },
    { id: "brandshoot", from: "A sponsor", msg: "Photo shoot Tuesday — four hours. Extra $25,000.", choices: [["Do it.", { money: 25000, rest: -1, persona: 1 }], ["I need to practise.", { xp: 15, persona: -1 }]] },
  ];

  /** Injuries: [id, name, weeksMin, weeksMax, attr penalties while injured] */
  const INJURIES = [
    ["wrist", "Wrist inflammation", 2, 5, { app: -4, sg: -3 }], ["back", "Lower back spasm", 1, 4, { drive: -6, acc: -3 }], ["thumb", "Thumb sprain", 1, 3, { putt: -3, sg: -2 }],
    ["rib", "Strained rib muscle", 2, 6, { drive: -8, acc: -2 }], ["knee", "Knee tendinitis", 2, 5, { drive: -4, acc: -2 }], ["neck", "Stiff neck", 1, 2, { acc: -3, putt: -1 }],
    ["shoulder", "Shoulder impingement", 3, 8, { drive: -7, app: -3 }], ["ankle", "Rolled ankle", 1, 3, { drive: -3, acc: -2 }],
  ];

  /** Staff candidates: names are generated; roles below. want: who they like working for (hero / villain / any). */
  const STAFF_FIRST = ["Mike", "Jim", "Steve", "Ted", "Joe", "Paul", "Kevin", "Brian", "Damon", "Austin", "Shay", "Lance", "Jordan", "Chris", "Matt", "Ricky", "Billy", "Colin", "Andy", "Tony", "Ray", "Sam", "Nick", "Gary"];
  const STAFF_LAST = ["Greller", "Mackay", "Hughes", "Scott", "LaCava", "Harmon", "Leadbetter", "Haney", "Utley", "Hogan", "Gallagher", "Bennett", "Cowen", "Foley", "Kenyon", "Stockton", "Pelz", "Yates", "Shepherd", "Clark", "Jones", "Dean", "Rotella", "Riley"];
  const STAFF_TITLES = {
    coach: ["Club pro", "Tour swing coach", "Elite swing instructor"], pcoach: ["Local putting instructor", "Tour putting coach", "Elite putting guru"],
    caddie: ["Local looper", "Tour caddie", "Veteran tour caddie", "Major-winning caddie"], manager: ["Agent", "Top agency"],
    social: ["Freelance social manager", "Digital agency", "Top digital agency"],
  };

  /** Gym: workouts are arcade drills that build power (drive) and a little composure; each costs rest. */
  const GYM = [
    ["speed", "Speed training (overspeed sticks)", { drive: 1 }, "Hit the speed zone on the swing meter"],
    ["deadlift", "Trap-bar deadlift", { drive: 0.7, comp: 0.2 }, "Time the lift in the green window"],
    ["medball", "Rotational med-ball throws", { drive: 0.8, acc: 0.2 }, "Release at the top"],
    ["mobility", "Mobility & core", { acc: 0.4, comp: 0.3 }, "Hold the balance bar steady"],
  ];

  /** Driving range venues for Practice: [id, name, blurb, env] */
  const RANGES = [["course", "Course range", "Grass tee, flags at real yardages"], ["topgolf", "Topgolf", "Bays, glowing target rings and points"], ["tpi", "Titleist Performance Institute", "Pristine turf, launch-monitor data on every shot"]];

  // real ball names on the existing ids (saves keep their stock), plus more of the tour lineup
  const REN = { distance: "Callaway Supersoft MAX", spin: "Titleist Pro V1", control: "Bridgestone Tour B X", soft: "Srixon Soft Feel", tourx: "Titleist Pro V1x Left Dash" };
  for (const b of D.GEAR.balls) if (REN[b[0]]) b[1] = REN[b[0]];
  for (const [id, name, price, fx] of BALLS) if (!D.GEAR.balls.some((b) => b[0] === id) && !["prov1"].includes(id)) D.GEAR.balls.push([id, name, price, fx, "Tour ball"]);
  Object.assign(D, { BALLS2: BALLS, APPAREL, APPAREL_SLOTS, CLUB_BRANDS, PRESS, DECISIONS, INJURIES, STAFF_FIRST, STAFF_LAST, STAFF_TITLES, GYM, RANGES });
  // the real-brand catalog replaces the generic models (same ids for "stk" so saves keep working)
  for (const fam in MODELS) {
    const old = D.GEAR.models[fam] || [];
    D.GEAR.models[fam] = MODELS[fam].concat(old.filter((o) => o[0] !== "stk" && !MODELS[fam].some((m) => m[0] === o[0])).map((o) => [...o, "titleist", o[0]]));
  }
  // staff: separate swing & putting coaches, a social media manager
  D.STAFF.coach.name = "Swing coach"; D.STAFF.coach.desc = "Growth for driving, approach and short game.";
  D.STAFF.pcoach = { name: "Putting coach", tiers: [["None", 0], ["Local putting instructor", 1000], ["Tour putting coach", 4500], ["Elite putting guru", 11000]], desc: "Putting growth." };
  D.STAFF.social = { name: "Social media manager", tiers: [["None", 0], ["Freelancer", 800], ["Digital agency", 3500], ["Top digital agency", 9000]], desc: "Followers, image control and sponsor reach." };
  D.LIFE.extras = D.LIFE.extras.filter((x) => x[0] !== "putguru" && x[0] !== "pr");
})();
