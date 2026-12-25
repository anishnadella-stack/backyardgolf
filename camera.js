/* ============================================================================
 * CameraSystem — distinct, smoothed camera behaviors:
 *   intro    : hole flyover (green → tee), skippable
 *   address  : behind golfer & ball looking down the target line (orbitable)
 *   putt     : low, close, behind the ball on the putting line
 *   overhead : high aerial view over the target for planning
 *   flight   : chase cam trailing the ball's direction of travel
 *   landing  : placed beside the landing zone, watching the ball come in and roll
 *   replay   : side-on tracking shot of the last shot
 * All positions are game coords converted to three; motion is exponentially
 * smoothed so transitions never snap.
 * ==========================================================================*/
(function () {
  const T = THREE, U = Golf.util;
  const V = (x, y, z) => new T.Vector3(x, z, y);

  const Cam = {
    mode: "address", t: 0,
    pos: new T.Vector3(), look: new T.Vector3(),
    user: { yaw: 0, pitch: 0, zoom: 1 },
    snapNext: true,

    init(camera) { this.camera = camera; },
    setMode(mode, opts = {}) { if (this.mode !== mode) { this.mode = mode; this.t = 0; } Object.assign(this, { opts }); if (opts.snap) this.snapNext = true; if (opts.resetUser) this.user = { yaw: 0, pitch: 0, zoom: 1 }; },

    desired(ctx) {
      const H = ctx.hole, b = ctx.ball, a = ctx.aim;
      const dir = { x: Math.sin(a), y: -Math.cos(a) };
      const hAt = (x, y) => H.heightAt(x, y);
      const yaw = this.user.yaw, zoom = this.user.zoom;
      const orbit = (back, up, side = 0) => {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        const bx = -dir.x * back, by = -dir.y * back;
        const rx = bx * c - by * s, ry = bx * s + by * c;
        const px = { x: -dir.y, y: dir.x };
        return V(b.x + rx * zoom + px.x * side, b.y + ry * zoom + px.y * side, b.z + (up + this.user.pitch * 4) * zoom);
      };
      switch (this.mode) {
        case "intro": {
          // v30: opening hole of a fantasy round: a wide, high orbit over the landscape first, then the usual flyover
          const GR = this.opts && this.opts.grand ? 5 : 0;
          if (GR && this.t < GR) {
            const mid0 = H.at(H.total * 0.5), u = this.t / GR, a = Math.atan2(dir.y, dir.x) + Math.PI * (0.35 + u * 0.8);
            const R0 = Math.max(160, H.total * 0.55) * (1.15 - u * 0.25), hz = hAt(mid0.x, mid0.y);
            return { pos: V(mid0.x + Math.cos(a) * R0, mid0.y + Math.sin(a) * R0, hz + 110 - u * 40), look: V(mid0.x, mid0.y, hz + 4), snap: true };
          }
          const k = U.smooth(0, 1, (this.t - GR) / 4.2);
          const g = H.green, mid = H.at(H.total * 0.5);
          const p0 = V(g.x - dir.x * 20, g.y - dir.y * 20, hAt(g.x, g.y) + 45);
          const p1 = V(mid.x, mid.y, hAt(mid.x, mid.y) + 90);
          const p2 = orbit(7.5, 2.5, 0.6);
          const pos = k < 0.5 ? p0.clone().lerp(p1, k * 2) : p1.clone().lerp(p2, (k - 0.5) * 2);
          const l0 = V(g.x, g.y, hAt(g.x, g.y)), l1 = V(b.x + dir.x * 40, b.y + dir.y * 40, hAt(b.x + dir.x * 40, b.y + dir.y * 40));
          return { pos, look: l0.clone().lerp(l1, U.smooth(0.35, 1, k)), snap: true };
        }
        case "address": {
          const tgt = ctx.target || { x: b.x + dir.x * 40, y: b.y + dir.y * 40, z: b.z };
          const td = Math.hypot(tgt.x - b.x, tgt.y - b.y);
          const lookD = Math.min(td, 45);
          const lx = b.x + dir.x * lookD, ly = b.y + dir.y * lookD;
          return { pos: orbit(7.2, 2.35, 0.55), look: V(lx, ly, Math.min(hAt(lx, ly), b.z + 3) + 0.6) };
        }
        case "hold": {     // just after the strike: stay on the golfer while the ball climbs away
          const o = this.opts.at || b, c = Math.cos(yaw), sn = Math.sin(yaw);
          const bx = -dir.x * 6.4, by = -dir.y * 6.4, rx = bx * c - by * sn, ry = bx * sn + by * c;
          const side = 0.55, px = { x: -dir.y, y: dir.x };
          const rise = Math.min(14, Math.max(0, b.z - o.z) * 0.35);
          const lx = o.x + dir.x * 45, ly = o.y + dir.y * 45;
          return { pos: V(o.x + rx + px.x * side, o.y + ry + px.y * side, o.z + 2.2), look: V(lx, ly, Math.min(hAt(lx, ly), o.z + 3) + 1.2 + rise) };
        }
        case "putt": {
          const d = ctx.pinDist || 5;
          const lookD = Math.min(d, 9);
          const lx = b.x + dir.x * lookD, ly = b.y + dir.y * lookD;
          return { pos: orbit(5.0 + Math.min(d, 20) * 0.1, 1.55 + Math.min(d, 20) * 0.05, 0.85), look: V(lx, ly, hAt(lx, ly) + 0.05) };
        }
        case "overhead": { // bird's-eye view over the target / landing area
          const tgt = ctx.target || H.pin;
          const d = Math.hypot(tgt.x - b.x, tgt.y - b.y);
          const putt = ctx.putting;
          const h = (putt ? 7 + d * 0.35 : U.clamp(32 + d * 0.16, 36, 85)) * zoom;
          const cx = putt ? (b.x + tgt.x) / 2 : tgt.x, cy = putt ? (b.y + tgt.y) / 2 : tgt.y;
          const back = h * 0.42;
          return { pos: V(cx - dir.x * back, cy - dir.y * back, hAt(cx, cy) + h), look: V(cx + dir.x * h * 0.06, cy + dir.y * h * 0.06, hAt(cx, cy)) };
        }
        case "flight": {
          const fd = ctx.flightDir || dir;
          const back = 14 + Math.min(20, b.z - hAt(b.x, b.y)) * 0.2;
          return { pos: V(b.x - fd.x * back, b.y - fd.y * back, b.z + 4.5), look: V(b.x + fd.x * 6, b.y + fd.y * 6, b.z) };
        }
        case "landing": {
          const L = ctx.landingPoint || b, fd = ctx.flightDir || dir;
          const side = { x: -fd.y, y: fd.x }, sgn = this.opts && this.opts.side ? this.opts.side : 1;
          const px = L.x + side.x * 20 * sgn - fd.x * 16, py = L.y + side.y * 20 * sgn - fd.y * 16;
          return { pos: V(px, py, Math.max(hAt(px, py), L.z) + 6.5), look: V(b.x, b.y, b.z + 0.3) };
        }
        case "spincam": { // low, close, side-on at the landing spot to watch it skip and zip back
          const L = ctx.landingPoint || b, fd = ctx.shotDir || dir;
          const side = { x: -fd.y, y: fd.x }, sg = this.opts && this.opts.side ? this.opts.side : 1;
          const px = L.x + side.x * 6.5 * sg + fd.x * 1.5, py = L.y + side.y * 6.5 * sg + fd.y * 1.5;
          return { pos: V(px, py, Math.max(hAt(px, py), L.z) + 0.9), look: V(b.x, b.y, b.z + 0.05) };
        }
        case "follow": { // ground roll / short shots: trail behind at low height
          const fd = ctx.flightDir || dir;
          return { pos: V(b.x - fd.x * 7, b.y - fd.y * 7, b.z + 2.3), look: V(b.x + fd.x * 3, b.y + fd.y * 3, b.z) };
        }
        case "greenBird": { // bird's-eye over the green as an approach drops in
          const P = ctx.pin || H.pin, sd = ctx.shotDir || dir;
          return { pos: V(P.x - sd.x * 7, P.y - sd.y * 7, hAt(P.x, P.y) + 26), look: V(b.x * 0.35 + P.x * 0.65, b.y * 0.35 + P.y * 0.65, hAt(P.x, P.y)) };
        }
        case "flagView": { // from behind the flag looking back down the line of the shot
          const P = ctx.pin || H.pin, sd = ctx.shotDir || dir;
          const px = P.x + sd.x * 16, py = P.y + sd.y * 16;
          return { pos: V(px, py, Math.max(hAt(px, py), hAt(P.x, P.y)) + 3.2), look: V(b.x, b.y, b.z + 0.3) };
        }
        case "replay": {
          const S = ctx.replay, ang = ctx.replayAngle || 0;
          const fd = { x: S.carryPoint.x - S.start.x, y: S.carryPoint.y - S.start.y }; const l = Math.hypot(fd.x, fd.y) || 1;
          const u = { x: fd.x / l, y: fd.y / l }, side = { x: -u.y, y: u.x };
          if (ang === 0) {   // from the point of the shot: behind the golfer
            return { pos: V(S.start.x - u.x * 6, S.start.y - u.y * 6, hAt(S.start.x, S.start.y) + 2.4), look: V(b.x, b.y, b.z) };
          }
          if (ang === 1) {   // following the ball
            const f2 = ctx.flightDir || u;
            return { pos: V(b.x - f2.x * 10, b.y - f2.y * 10, b.z + 3.5), look: V(b.x + f2.x * 4, b.y + f2.y * 4, b.z) };
          }
          if (ang === 4) {   // swing camera: face-on to the golfer, framed head to toe
            const gs = ctx.golferSide || 1, st = S.start, gx = st.x - side.x * 0.75 * gs, gy = st.y - side.y * 0.75 * gs;
            const cx = st.x + side.x * 4.2 * gs, cy = st.y + side.y * 4.2 * gs, z0 = hAt(st.x, st.y);
            const kf = U.smooth(0.6, 2.2, ctx.playT || 0);   // after the strike, swing round to pick up the flight
            return { pos: V(cx - u.x * 1.5 * kf, cy - u.y * 1.5 * kf, z0 + 1.0 + kf * 0.8), look: V(U.lerp(gx, b.x, kf), U.lerp(gy, b.y, kf), U.lerp(z0 + 0.95, b.z, kf)) };
          }
          if (ang === 2) {   // flagstick view
            const P = ctx.pin || H.pin, px = P.x + u.x * 14, py = P.y + u.y * 14;
            return { pos: V(px, py, Math.max(hAt(px, py), hAt(P.x, P.y)) + 2.8), look: V(b.x, b.y, b.z + 0.3) };
          }
          // broadcast: elevated tower beside the hole
          const off = Math.max(25, l * 0.55);
          const mx = (S.start.x + S.carryPoint.x) / 2, my = (S.start.y + S.carryPoint.y) / 2;
          return { pos: V(mx + side.x * off, my + side.y * off, hAt(mx, my) + Math.max(8, S.apex * 0.6)), look: V(b.x, b.y, b.z) };
        }
      }
      return { pos: this.pos.clone(), look: this.look.clone() };
    },

    update(dt, ctx) {
      this.t += dt;
      const d = this.desired(ctx);
      if (this.snapNext || d.snap) { this.pos.copy(d.pos); this.look.copy(d.look); this.snapNext = false; }
      else {
        const rates = { hold: 4, address: 3.2, putt: 3.2, overhead: 2.5, flight: 2.2, landing: 1.6, follow: 2.6, replay: 2.6, spincam: 3.5, greenBird: 2.2, flagView: 2.4 };
        const kp = 1 - Math.exp(-dt * (rates[this.mode] || 3));
        const kl = 1 - Math.exp(-dt * (this.mode === "flight" || this.mode === "landing" || this.mode === "replay" || this.mode === "spincam" || this.mode === "flagView" || this.mode === "greenBird" ? 9 : 4));
        this.pos.lerp(d.pos, kp); this.look.lerp(d.look, kl);
      }
      // never go underground
      const gx = this.pos.x, gy = this.pos.z;
      const floor = ctx.hole.heightAt(gx, gy) + 0.6;
      if (this.pos.y < floor) this.pos.y = floor;
      this.camera.position.copy(this.pos);
      this.camera.lookAt(this.look);
    },
  };

  Golf.Camera = Cam;
})();
