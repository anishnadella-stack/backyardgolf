/**
 * Career data: real pros, tours, schedule, sponsors, equipment, staff.
 *
 * Player skill values are ESTIMATES built from public stats (world ranking and
 * strokes-gained profiles through late 2026). They are game ratings, not
 * official numbers. ovr ~ overall (strokes gained vs a tour field), then
 * drive (distance), acc (accuracy), app (approach), sg (short game), putt.
 * team: "US" | "EU" | "INT" (Ryder Cup = US vs EU, Presidents Cup = US vs INT).
 */
(function () {
  const P = (name, team, ovr, drive, acc, app, sg, putt, tour = "PGA") => ({ id: name.toLowerCase().replace(/[^a-z]/g, ""), name, team, ovr, drive, acc, app, sg, putt, tour, real: true });
  const PROS = [
    P("Scottie Scheffler", "US", 97, 88, 90, 98, 92, 84),
    P("Rory McIlroy", "EU", 92, 97, 78, 91, 84, 83),
    P("Matt Fitzpatrick", "EU", 88, 82, 86, 88, 86, 88),
    P("Cameron Young", "US", 87, 96, 74, 86, 80, 84),
    P("Jon Rahm", "EU", 89, 90, 82, 90, 87, 83, "LIV"),
    P("Chris Gotterup", "US", 86, 94, 72, 85, 79, 83),
    P("Tommy Fleetwood", "EU", 87, 82, 88, 88, 85, 84),
    P("Xander Schauffele", "US", 88, 87, 84, 88, 85, 86),
    P("Ludvig Åberg", "EU", 87, 90, 86, 89, 80, 82),
    P("Collin Morikawa", "US", 86, 82, 92, 92, 80, 78),
    P("Bryson DeChambeau", "US", 87, 99, 70, 86, 82, 85, "LIV"),
    P("Russell Henley", "US", 85, 78, 90, 87, 83, 86),
    P("J.J. Spaun", "US", 84, 84, 84, 85, 82, 85),
    P("Robert MacIntyre", "EU", 84, 85, 80, 84, 86, 84),
    P("Justin Thomas", "US", 85, 86, 78, 88, 87, 81),
    P("Ben Griffin", "US", 84, 83, 85, 85, 81, 85),
    P("Sam Burns", "US", 84, 87, 78, 83, 84, 88),
    P("Tyrrell Hatton", "EU", 84, 82, 82, 86, 86, 83),
    P("Viktor Hovland", "EU", 84, 88, 82, 87, 72, 82),
    P("Patrick Cantlay", "US", 84, 84, 84, 85, 82, 87),
    P("Hideki Matsuyama", "INT", 85, 85, 80, 90, 89, 78),
    P("Akshay Bhatia", "US", 83, 84, 80, 84, 84, 86),
    P("Wyndham Clark", "US", 82, 92, 70, 82, 80, 85),
    P("Justin Rose", "EU", 83, 80, 82, 85, 85, 86),
    P("Shane Lowry", "EU", 83, 80, 82, 85, 89, 81),
    P("Sepp Straka", "EU", 83, 82, 86, 86, 80, 82),
    P("Keegan Bradley", "US", 82, 84, 82, 85, 79, 80),
    P("Harris English", "US", 82, 82, 80, 83, 84, 86),
    P("Maverick McNealy", "US", 81, 82, 82, 83, 80, 85),
    P("Corey Conners", "INT", 81, 80, 92, 86, 78, 77),
    P("Jason Day", "INT", 81, 84, 76, 82, 86, 85),
    P("Adam Scott", "INT", 81, 85, 82, 85, 80, 80),
    P("Min Woo Lee", "INT", 81, 92, 72, 81, 84, 83),
    P("Tom Kim", "INT", 80, 80, 84, 83, 81, 81),
    P("Sungjae Im", "INT", 81, 82, 84, 83, 80, 83),
    P("Si Woo Kim", "INT", 81, 81, 86, 84, 81, 79),
    P("Byeong Hun An", "INT", 80, 90, 76, 83, 79, 78),
    P("Taylor Pendrith", "INT", 79, 90, 74, 80, 78, 82),
    P("Nick Taylor", "INT", 79, 78, 82, 80, 83, 84),
    P("Aaron Rai", "EU", 81, 74, 95, 86, 80, 79),
    P("Nicolai Højgaard", "EU", 80, 88, 74, 82, 79, 81),
    P("Rasmus Højgaard", "EU", 80, 86, 78, 83, 79, 80),
    P("Thomas Detry", "EU", 80, 86, 76, 83, 80, 82),
    P("Tom McKibbin", "EU", 79, 90, 76, 80, 78, 80, "LIV"),
    P("Brooks Koepka", "US", 82, 88, 78, 85, 80, 82),
    P("Patrick Reed", "US", 79, 80, 74, 80, 89, 85, "LIV"),
    P("Joaquín Niemann", "INT", 83, 89, 80, 86, 82, 82, "LIV"),
    P("Cameron Smith", "INT", 80, 82, 76, 81, 90, 88, "LIV"),
    P("Max Homa", "US", 78, 82, 78, 80, 80, 83),
    P("Tony Finau", "US", 80, 90, 78, 84, 78, 78),
    P("Brian Harman", "US", 80, 74, 88, 82, 82, 86),
    P("Sahith Theegala", "US", 79, 86, 72, 81, 85, 82),
    P("Daniel Berger", "US", 81, 82, 84, 85, 80, 82),
    P("Davis Thompson", "US", 79, 86, 80, 82, 77, 80),
    P("Michael Kim", "US", 79, 80, 82, 81, 81, 83),
    P("Andrew Novak", "US", 79, 82, 80, 81, 80, 83),
    P("Jordan Spieth", "US", 80, 82, 72, 82, 90, 84),
    P("Rickie Fowler", "US", 77, 82, 74, 79, 82, 83),
    P("Billy Horschel", "US", 79, 78, 82, 81, 83, 84),
    P("Ryan Fox", "INT", 79, 88, 74, 81, 79, 80),
    P("Jacob Bridgeman", "US", 80, 84, 80, 82, 80, 83),
    P("Kurt Kitayama", "US", 79, 86, 74, 82, 80, 80),
    P("Lucas Glover", "US", 77, 80, 84, 82, 77, 76),
    P("Denny McCarthy", "US", 78, 76, 82, 79, 82, 90),
    P("Rico Hoey", "INT", 77, 82, 86, 82, 74, 76),
    P("Matt McCarty", "US", 77, 82, 78, 80, 79, 81),
  ];

  // rivalries between real pros (storylines; the player gets their own rivals as the career goes)
  const RIVALS = [["scottieschefler", "rorymcilroy"], ["jonrahm", "brysondechambeau"], ["xanderschauffele", "patrickcantlay"], ["ludvigberg", "viktorhovland"],
    ["collinmorikawa", "justinthomas"], ["tommyfleetwood", "mattfitzpatrick"], ["cameronyoung", "chrisgotterup"], ["brookskoepka", "brysondechambeau"]];

  // generated names for the rest of the field and the lower tours
  const FIRST = ["Jake", "Ethan", "Carson", "Mason", "Luke", "Noah", "Tyler", "Owen", "Caleb", "Hunter", "Blake", "Grant", "Cole", "Reid", "Logan", "Chase", "Wes", "Drew", "Kai", "Nils",
    "Oliver", "Harry", "Felix", "Mateo", "Hugo", "Lars", "Jonas", "Takumi", "Ren", "Jae", "Liam", "Callum", "Rhys", "Finn", "Arjun", "Diego", "Marco", "Pablo", "Sven", "Theo"];
  const LAST = ["Walker", "Hayes", "Brooks", "Turner", "Bennett", "Collins", "Ward", "Price", "Ellis", "Foster", "Graham", "Hughes", "Palmer", "Shaw", "Stone", "Wells", "Bishop", "Lawson", "Pierce", "Quinn",
    "Hartley", "Lindqvist", "Moreau", "Novak", "Okafor", "Ishikawa", "Park", "Castillo", "Ferreira", "Van Dyk", "Larsen", "Kowalski", "Russo", "Moreno", "Sato", "Chen", "O'Neill", "McAllister", "Brandt", "Reyes"];

  // tours: tier 0 -> 2. Fields, purses (USD), world-ranking points for a win, entry fee
  const TOURS = [
    { id: "mini", name: "Mini Tour", tier: 0, field: 60, purse: 120000, owgr: 1.5, fee: 1200, promote: 5, promoteTo: "kft", cutTop: 30 },
    { id: "kft", name: "Korn Ferry Tour", tier: 1, field: 72, purse: 1000000, owgr: 14, fee: 0, promote: 20, promoteTo: "pga", keep: 75, cutTop: 50 },
    { id: "pga", name: "PGA Tour", tier: 2, field: 78, purse: 9000000, owgr: 40, fee: 0, keep: 100, cutTop: 50 },
    { id: "college", name: "NCAA / PGA Tour University", tier: -1, field: 75, purse: 0, owgr: 2, fee: 0, cutTop: 999 },
  ];
  // Q-School (2025+ format): Second Stage -> Final Stage. Final: top 5 & ties = PGA Tour cards, next 40 = Korn Ferry Tour
  const QSCHOOL = { second: { name: "PGA Tour Q-School — Second Stage", fee: 4500, advance: 20 }, final: { name: "PGA Tour Q-School — Final Stage", fee: 5500, pga: 5, kft: 45 } };

  // colleges: tier 1 (powerhouse) -> 5 (small program). Better school = bigger NIL, stronger teammates,
  // better coaching and invites to the strongest fields (more PGA Tour U points). Programs listed by
  // general reputation only — tiers are a game simplification.
  const COLLEGES = [
    ["Oklahoma State", 1], ["Vanderbilt", 1], ["Stanford", 1], ["Texas", 1], ["Auburn", 1], ["Arizona State", 1], ["Florida", 1], ["Georgia Tech", 1], ["North Carolina", 1],
    ["Alabama", 2], ["Georgia", 2], ["LSU", 2], ["Arkansas", 2], ["Illinois", 2], ["Pepperdine", 2], ["Texas Tech", 2], ["Ole Miss", 2], ["Virginia", 2], ["Tennessee", 2], ["Oklahoma", 2], ["Duke", 2], ["Arizona", 2],
    ["Florida State", 3], ["Ohio State", 3], ["Notre Dame", 3], ["Clemson", 3], ["TCU", 3], ["Wake Forest", 3], ["SMU", 3], ["Missouri", 3], ["Purdue", 3], ["BYU", 3], ["San Diego State", 3], ["Louisville", 3],
    ["Saint Louis University", 4], ["Kent State", 4], ["UNLV", 4], ["Liberty", 4], ["Kansas", 4], ["Iowa State", 4], ["Colorado", 4], ["New Mexico", 4],
    ["Missouri State", 5], ["Eastern Kentucky", 5], ["Southern Utah", 5], ["Lipscomb", 5], ["UT Martin", 5], ["Little Rock", 5],
  ];
  // per tier: NIL collective money per year, teammate rating range, growth bonus, field strength
  const COLLEGE_TIERS = { 1: { nil: 150000, lo: 70, hi: 76, growth: 1.15 }, 2: { nil: 80000, lo: 68, hi: 74, growth: 1.08 }, 3: { nil: 40000, lo: 65, hi: 72, growth: 1.02 }, 4: { nil: 15000, lo: 62, hi: 69, growth: 0.97 }, 5: { nil: 5000, lo: 59, hi: 66, growth: 0.92 } };
  const COLLEGE_EVENTS = ["The Carmel Cup", "Jones Cup Invitational", "Southern Highlands Collegiate", "Valspar Collegiate", "Western Intercollegiate", "Jerry Pate Invitational", "The Prestige", "Calusa Cup", "Fighting Illini Invitational", "Golf Club of Georgia Collegiate"];
  const NIL_BRANDS = [["Raising Cane's", 0.6], ["Dick's Sporting Goods", 0.8], ["Bojangles", 0.5], ["Smoothie King", 0.5], ["Local car dealership", 0.4], ["Titleist (NIL)", 1.0], ["Oakley", 0.8], ["Bose", 0.7], ["Dollar Shave Club", 0.5], ["Celsius", 0.7]];

  // season: 14 events — 8 regular, 4 majors, 2 playoffs
  const SLOTS = ["reg", "reg", "reg", "masters", "reg", "reg", "pgachamp", "reg", "usopen", "reg", "open", "reg", "play1", "play2"];
  const MAJORS = {
    masters: { name: "The Masters", venues: ["magnolia"], purse: 21000000, owgr: 100 },
    pgachamp: { name: "PGA Championship", venues: ["quail", "kiawah", "straits", "bethpage", "oaks"], purse: 19000000, owgr: 100 },
    usopen: { name: "U.S. Open", venues: ["cliffs", "oaks", "shinnecock", "pinehurst", "torrey", "bethpage"], purse: 21500000, owgr: 100 },
    open: { name: "The Open", venues: ["oldlinks", "carnoustie"], purse: 17000000, owgr: 100 },
  };
  const PLAYOFFS = {
    play1: { name: "FedEx St. Jude Championship", field: 70, purse: 20000000, owgr: 70, venues: ["bayhill", "quail", "muirfield", "torrey", "riviera"] },
    play2: { name: "Tour Championship", field: 30, purse: 40000000, owgr: 60, venues: ["eastlake"], noCut: true },
  };
  const EVENT_NAMES = {
    stadium: "THE PLAYERS Championship", torrey: "Farmers Insurance Open", riviera: "The Genesis Invitational", bayhill: "Arnold Palmer Invitational",
    harbour: "RBC Heritage", muirfield: "the Memorial Tournament", quail: "Truist Championship", cliffs: "AT&T Pebble Beach Pro-Am", bethpage: "Northeast Classic",
    pinehurst: "Sandhills Invitational", kiawah: "Lowcountry Classic", straits: "Lakeshore Championship", shinnecock: "Long Island Invitational",
    carnoustie: "Links Championship", oldlinks: "Old Course Classic", oaks: "Allegheny Open", eastlake: "Atlanta Classic", magnolia: "Augusta Invitational",
    pine: "Pine Hollow Open", links: "Saltmarsh Classic",
  };

  // prize-money split (share of the purse by finishing position, PGA Tour style, top 65)
  const PAYOUT = [0.18, 0.109, 0.069, 0.049, 0.041, 0.03625, 0.03375, 0.03125, 0.02925, 0.02725, 0.02525, 0.02325, 0.02125, 0.01925, 0.01825, 0.01725, 0.01625, 0.01525, 0.01425, 0.01325,
    0.01225, 0.01145, 0.01065, 0.00985, 0.00905, 0.00825, 0.00795, 0.00765, 0.00735, 0.00705, 0.00675, 0.00645, 0.00615, 0.0059, 0.00565, 0.0054, 0.00515, 0.00495, 0.00475, 0.00455,
    0.00435, 0.00415, 0.00395, 0.00375, 0.00355, 0.00335, 0.00315, 0.00297, 0.00281, 0.00269, 0.00261, 0.00255, 0.00249, 0.00245, 0.00241, 0.00237, 0.00235, 0.00233, 0.00231, 0.00229,
    0.00227, 0.00225, 0.00223, 0.00221, 0.00219];
  // season points (FedEx-style) by position
  const POINTS = [500, 300, 190, 135, 110, 100, 90, 85, 80, 75, 70, 65, 60, 57, 56, 55, 54, 53, 52, 51, 50, 49, 48, 47, 46, 45, 44, 43, 42, 41, 40, 39, 38, 37, 36.5, 36, 35.5, 35, 34.5, 34];

  // starting paths
  const PATHS = {
    phenom: { name: "High School Phenom", desc: "Skips college. Mini Tour start, 2-3 PGA Tour sponsor invites a year, more and bigger sponsor offers, fastest growth.", tour: "mini", base: 62, growth: 1.45, money: 15000, age: 18 },
    college: { name: "College / PGA Tour U", desc: "Pick a school. One senior season of college events and NIL deals, then the NCAA Championships and the PGA Tour U ranking: No. 1 = PGA Tour card, 2-5 = Korn Ferry card.", tour: "college", base: 68, growth: 1.1, money: 3000, age: 21 },
    grinder: { name: "Mini Tour Grinder", desc: "Seasoned and tough. Mini Tour start, better ratings and composure, slower growth.", tour: "mini", base: 68, growth: 0.95, money: 25000, age: 26, composure: 8 },
  };

  const DIFFICULTY = {
    rookie: { name: "Rookie", field: -1.6, swing: 0.85, pressure: 0.6, money: 1.25 },
    pro: { name: "Pro", field: 0, swing: 1, pressure: 1, money: 1 },
    legend: { name: "Legend", field: 1.2, swing: 1.12, pressure: 1.25, money: 0.85 },
  };

  // equipment: tiers change the numbers in Career only (brands are cosmetic everywhere)
  const EQUIP = {
    tiers: [{ id: 0, name: "Stock" }, { id: 1, name: "Tour-fitted" }, { id: 2, name: "Custom" }],
    cats: {
      driver: { name: "Driver & woods", cost: [0, 4500, 14000], fx: ["speed", 0.012] },
      irons: { name: "Irons", cost: [0, 6500, 18000], fx: ["disp", -0.07] },
      wedges: { name: "Wedges", cost: [0, 2500, 8000], fx: ["spin", 0.05] },
      putter: { name: "Putter", cost: [0, 1800, 7000], fx: ["putt", -0.08] },
    },
    balls: {
      distance: { name: "Distance ball", cost: 0, speed: 0.015, spin: -0.1, disp: 0.03, desc: "Longer off the tee, spins less, a bit harder to hold greens." },
      spin: { name: "Tour spin ball", cost: 3000, speed: 0, spin: 0.08, disp: 0, desc: "More bite and check around the greens." },
      control: { name: "Control ball", cost: 3000, speed: -0.006, spin: 0.02, disp: -0.06, desc: "Tighter dispersion, slightly shorter." },
    },
  };
  const STAFF = {
    coach: { name: "Swing coach", tiers: [["None", 0], ["Club pro", 1500], ["Tour coach", 6000], ["Elite instructor", 15000]], desc: "Weekly skill growth." },
    caddie: { name: "Caddie", tiers: [["Bag carrier", 0], ["Local looper", 1200], ["Tour caddie", 5000], ["Major-winning caddie", 12000]], desc: "Softens pressure and sharpens course knowledge." },
    manager: { name: "Manager", tiers: [["Self-managed", 0], ["Agent", 2000], ["Top agency", 8000]], desc: "Better and more sponsor offers, appearance fees." },
  };
  // sponsors: real brand names, ORIGINAL badge artwork (initials in a shape — never the real logo)
  const SPONSORS = [
    { id: "titleist", name: "Titleist", cat: "equipment", shape: "shield", col: "#101010", col2: "#d7d7d7", base: 60000, need: 1 },
    { id: "taylormade", name: "TaylorMade", cat: "equipment", shape: "diamond", col: "#c8102e", col2: "#ffffff", base: 55000, need: 1 },
    { id: "callaway", name: "Callaway", cat: "equipment", shape: "circle", col: "#1c1c1c", col2: "#f2f2f2", base: 50000, need: 1 },
    { id: "ping", name: "PING", cat: "equipment", shape: "hex", col: "#0b3d91", col2: "#ffffff", base: 45000, need: 1 },
    { id: "nike", name: "Nike", cat: "apparel", shape: "circle", col: "#111111", col2: "#ff6a00", base: 80000, need: 2 },
    { id: "adidas", name: "adidas", cat: "apparel", shape: "shield", col: "#111111", col2: "#ffffff", base: 65000, need: 1 },
    { id: "footjoy", name: "FootJoy", cat: "apparel", shape: "hex", col: "#0e2a47", col2: "#ffffff", base: 35000, need: 0 },
    { id: "rolex", name: "Rolex", cat: "watch", shape: "crown", col: "#0b5d3b", col2: "#d4af37", base: 150000, need: 3 },
    { id: "rbc", name: "RBC", cat: "bank", shape: "shield", col: "#005daa", col2: "#ffd200", base: 90000, need: 2 },
    { id: "srixon", name: "Srixon", cat: "equipment", shape: "diamond", col: "#003a70", col2: "#ffffff", base: 30000, need: 0 },
    { id: "stjude", name: "Monster Energy", cat: "drink", shape: "hex", col: "#111111", col2: "#7ed321", base: 40000, need: 1 },
    { id: "bmw", name: "BMW", cat: "auto", shape: "circle", col: "#1c69d4", col2: "#ffffff", base: 120000, need: 3 },
  ];

  Golf.CareerData = { QSCHOOL, COLLEGES, COLLEGE_TIERS, COLLEGE_EVENTS, NIL_BRANDS, PROS, RIVALS, FIRST, LAST, TOURS, SLOTS, MAJORS, PLAYOFFS, EVENT_NAMES, PAYOUT, POINTS, PATHS, DIFFICULTY, EQUIP, STAFF, SPONSORS };
})();
