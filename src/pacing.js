// Pure pacing logic for the large maps (no THREE / DOM): a quiet-time clock that fires "pings" once
// the duelists have had no contact for a while, and the maths that turn a ping position into a
// compass-strip offset. src/seek.js drives it from the game; tunables in PACING (src/config.js).

// Quiet-time clock. step() returns true on the frame a ping fires; `active` stays true from the first
// ping until contact is made again.
export class PacingClock {
  constructor(cfg) { this.cfg = cfg; this.reset(); }

  reset() {
    this.quiet = 0;                       // s since the last contact
    this.next = this.cfg.revealAfter;     // quiet time at which the next ping fires
    this.active = false;
  }

  step(dt, contact) {
    if (contact) { this.reset(); return false; }
    this.quiet += dt;
    if (this.quiet < this.next) return false;
    this.next = this.quiet + this.cfg.pingEvery;
    this.active = true;
    return true;
  }
}

const TAU = Math.PI * 2;

// Angle (rad, -PI..PI) of the point (tx, tz) relative to a view yaw at (x, z); positive = to the left.
// Yaw follows the game convention: forward = (-sin yaw, -cos yaw).
export function relBearing(x, z, yaw, tx, tz) {
  const want = Math.atan2(-(tx - x), -(tz - z));
  let d = (want - yaw) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

// Horizontal position on a compass strip covering `fovDeg` of view: -1 (left end) .. 1 (right end).
// Beyond the strip the pip stays pinned to the nearer end (`edge` = true) so the player knows which
// way to turn.
export function stripPos(rel, fovDeg, out = {}) {
  const half = (fovDeg * Math.PI) / 360;
  const x = -rel / half;
  out.x = Math.max(-1, Math.min(1, x));
  out.edge = Math.abs(x) > 1;
  return out;
}
