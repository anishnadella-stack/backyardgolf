/**
 * Announcer — a TV-style commentator who reacts to each shot (Web Speech API).
 * Lines depend on the situation: tee shots, approaches, short game, putts, penalties,
 * trees, lip-outs, the score on the hole, pressure in Career, other players online.
 * Settings → Announcer turns it on/off. Falls back silently where speech isn't available.
 */
(function () {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const ft = (yd) => Math.max(1, Math.round(yd * 3));
  const SCORE = { "-3": "an albatross", "-2": "an eagle", "-1": "a birdie", "0": "a par", "1": "a bogey", "2": "a double bogey", "3": "a triple bogey" };

  const A = {
    voice: null, lastT: 0,
    get on() { return Golf.Game.prefs.announcer !== false && typeof speechSynthesis !== "undefined" && Golf.Audio.enabled !== false; },

    pickVoice() {
      if (this.voice || typeof speechSynthesis === "undefined") return this.voice;
      const vs = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
      const pref = ["Google UK English Male", "Daniel", "Microsoft Guy", "Microsoft Ryan", "Microsoft David", "Arthur", "Alex", "Google US English"];
      this.voice = pref.map((n) => vs.find((v) => v.name.includes(n))).find(Boolean) || vs[0] || null;
      return this.voice;
    },

    /** Speak a line. prio 2 = big moment (interrupts), 1 = normal, 0 = filler (skipped if busy). */
    say(text, prio = 1) {
      if (!this.on || !text) return;
      const now = performance.now(), busy = speechSynthesis.speaking;
      if (busy && prio < 2) { if (prio === 0 || now - this.lastT < 1800) return; }
      if (busy) speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pickVoice(); if (v) u.voice = v;
      u.rate = prio === 2 ? 1.08 : 1.0; u.pitch = prio === 2 ? 1.05 : 0.95; u.volume = 0.9;
      speechSynthesis.speak(u); this.lastT = now;
    },

    /**
     * React to a finished shot.
     * o: { name, shot, sim, hole, lieAfter, startLie, strokes, pressure, other }
     */
    shot(o) {
      if (!this.on) return;
      const { sim, hole: H, shot } = o, pin = H.pin, nm = o.name || "he";
      const start = shot.start, startD = Math.hypot(start.x - pin.x, start.y - pin.y);
      const dPin = Math.hypot(sim.rest.x - pin.x, sim.rest.y - pin.y);
      const tree = sim.events.some((e) => e.type === "tree" && !e.bush), lip = sim.events.some((e) => e.type === "lip");
      const P = o.pressure || 0, big = P > 0.45;
      const tot = Math.round(Math.hypot(sim.rest.x - start.x, sim.rest.y - start.y));
      const lie = o.lieAfter, res = sim.result;
      let line = null, prio = 1;

      if (res === "holed") {
        const toPar = o.strokes - H.par;
        if (o.strokes === 1) { line = pick(["Hole in one! Unbelievable! It's in the hole!", "In! A hole in one! You won't see many better than that!"]); prio = 2; }
        else if (!shot.putt && o.startLie !== "green") { line = pick([`Holed it from ${Math.round(startD)} yards! What a shot!`, `It's gone in! ${nm} holes out from ${Math.round(startD)}!`]) + (toPar <= -2 ? ` That's ${SCORE[toPar] || "a remarkable score"}.` : ""); prio = 2; }
        else {
          const f = ft(startD);
          if (f >= 25) { line = pick([`From ${f} feet... it's in! ${big ? "The place erupts!" : "What a putt!"}`, `Drains it from ${f} feet!`, `All the way across the green, and down it goes!`]); prio = 2; }
          else if (f >= 10) line = pick([`Rolls it in from ${f} feet.`, `Never in doubt, center cut.`, `That's a good putt.${toPar < 0 ? ` ${SCORE[toPar]} for ${nm}.` : ""}`]);
          else if (f >= 4) line = pick(["Knocks it in.", "Solid putt.", big ? "Nerves of steel there." : "Holes the short one."]);
          if (lip && !line) line = "Around the edge and in!";
          if (toPar <= -1 && f < 25 && line && !line.includes("for")) line += ` ${SCORE[toPar] ? SCORE[toPar][0].toUpperCase() + SCORE[toPar].slice(1) : "Under par"}.`;
          if (toPar >= 2) line = `${line || "In the hole."} That one stings, ${SCORE[toPar] || "a big number"}.`;
        }
        return this.say(line, prio);
      }
      if (res === "water") return this.say(pick(["Oh no... that's wet.", "Splash. That's found the water.", `That's in the hazard. ${nm === "he" ? "A" : nm + " has a"} penalty to deal with.`]), 2);
      if (res === "oob") return this.say(pick(["That's out of bounds.", "Way off line... that's gone, out of bounds.", "Oh, that's not good. Re-load."]), 2);

      if (shot.putt) {
        const f0 = ft(startD), f1 = ft(dPin), past = (sim.rest.x - start.x) * (pin.x - start.x) + (sim.rest.y - start.y) * (pin.y - start.y) > startD * startD;
        if (lip) line = pick(["Oh! Lipped out!", "How did that stay out?", "Horseshoe! Around the cup and out!"]);
        else if (f1 <= 2) line = f0 >= 20 ? pick(["Beautiful lag.", "Lovely speed, that's tap-in range.", "Cozied it up nicely."]) : null;
        else if (!past) line = pick([`Left it ${f1} feet short.`, "Never had the legs.", "Didn't hit that hard enough."]);
        else line = f1 >= 6 ? pick([`Ran it ${f1} feet by.`, "A bit too aggressive there.", `That's a nervy one coming back, ${f1} feet.`]) : pick(["Just slid past.", "Burned the edge."]);
        return this.say(line, lip ? 2 : 1);
      }

      const tee = o.startLie === "tee" && H.par > 3, short = startD <= 35;
      if (tree) line = pick(["That's clipped the trees.", "Rattled around in the branches.", "Found the timber, that's going to be a problem."]);
      else if (tee) {
        if (lie === "fairway") line = tot >= 310 ? pick([`Absolutely crushed! ${tot} yards, middle of the fairway.`, `Big drive, ${tot} out there.`]) : pick(["Right down the middle.", "That's in the short grass.", "Fairway found. Perfect position."]);
        else if (lie === "firstCut" || lie === "fringe") line = pick(["Just caught the first cut.", "Barely off the fairway, should be fine."]);
        else if (lie === "rough") line = pick(["That's in the rough.", "Missed the fairway, it's in the rough."]);
        else if (lie === "deep") line = pick(["That's in the thick stuff.", "Way off line, deep rough.", "That's going to be a tough lie."]);
        else if (lie === "bunker") line = pick(["Found the fairway bunker.", "That's in the sand."]);
        else if (lie === "green") line = "Drove the green!";
      } else if (short) {
        if (lie === "green" && dPin * 3 <= 3) line = pick(["Lovely touch.", "Great feel, that's a tap-in.", "Deft little shot."]);
        else if (lie === "green" && dPin * 3 <= 8) line = pick(["Nice chip, makeable putt.", "Good up-and-down chance."]);
        else if (lie === "green" && dPin * 3 > 20) line = pick(["Didn't quite come off.", "That's left a long putt."]);
        else if (lie === "bunker") line = "Oh, into the sand.";
        else if (lie !== "green" && lie !== "fringe") line = pick(["Chunked it.", "Didn't get there.", "Well, that's not ideal."]);
      } else {
        // approach
        const f = ft(dPin);
        if (lie === "green") {
          if (f <= 4) { line = pick(["Stuck it! Right at the flag!", "Oh, that's tight! Tap-in range.", `Darts it, ${f} feet away!`]); prio = big ? 2 : 1; }
          else if (f <= 12) line = pick([`Great shot, birdie look from ${f} feet.`, `Pin seeking, ${f} feet.`, "That'll be a good chance."]);
          else if (f <= 30) line = pick(["On the green.", `Safely on, ${f} feet.`, "Hits the green."]);
          else line = pick(["On, but a long way from the hole.", "Hits the putting surface, but it's a long one."]);
        } else if (lie === "fringe") line = pick(["Just on the fringe.", "Just off the green."]);
        else if (lie === "bunker") line = pick(["That's found the greenside bunker.", "Short-sided in the sand.", "Into the trap."]);
        else if (lie === "deep" || lie === "rough") line = pick(["Missed the green.", "That one got away from the target.", "Not the result that was wanted."]);
        else if (lie === "fairway" && H.par === 5 && o.strokes === 2) line = pick(["Laid up nicely.", "Good layup, wedge in."]);
      }
      if (line && o.other) line = `${o.other}. ${line}`;
      if (line) this.say(line, prio);
    },

    /** Hole result (spoken when it adds something). */
    hole(strokes, par, name) {
      if (!this.on) return;
      const d = strokes - par;
      if (d >= 2) this.say(`${name ? name + " makes" : "That's"} ${SCORE[d] || "a big number"}.`, 0);
    },
    intro(H, courseName) {
      if (!this.on || !H) return;
      if (Math.random() < 0.5) this.say(pick([`Hole ${H.index + 1}, a par ${H.par}.`, `Here at ${courseName}, the ${["1st", "2nd", "3rd"][H.index] || H.index + 1 + "th"}, par ${H.par}.`]), 0);
    },
  };
  Golf.Announcer = A;
  if (typeof speechSynthesis !== "undefined") speechSynthesis.onvoiceschanged = () => { A.voice = null; A.pickVoice(); };
})();
