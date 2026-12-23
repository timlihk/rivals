// Homing rocket pod (pure: no THREE / DOM): lock-on progress while the aim stays on the target, the
// aim test, and steering of a rocket towards its target with a limited turn rate (so it can be dodged).
const DEG = Math.PI / 180;

// Lock-on progress 0..1: rises over l.time s (x timeMul) while on target, drains at l.decay per s off it.
export class LockState {
  constructor(l) { this.l = l; this.reset(); }
  reset() { this.p = 0; }
  update(dt, onTarget, timeMul = 1) {
    if (onTarget) this.p = Math.min(1, this.p + dt / (this.l.time * timeMul));
    else this.p = Math.max(0, this.p - dt * this.l.decay);
    return this.p;
  }
  get locked() { return this.p >= 1; }
  get locking() { return this.p > 0 && this.p < 1; }
}

// Is the target at offset (tx,ty,tz) from the eye inside coneDeg of the unit aim (dx,dy,dz) and within range?
export function onTarget(dx, dy, dz, tx, ty, tz, coneDeg, range) {
  const len = Math.hypot(tx, ty, tz);
  if (len < 1e-6 || len > range) return false;
  return (dx * tx + dy * ty + dz * tz) / len >= Math.cos(coneDeg * DEG);
}

// Angle (rad) between two vectors.
export function angleBetween(ax, ay, az, bx, by, bz) {
  const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
  if (la < 1e-9 || lb < 1e-9) return 0;
  return Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (la * lb))));
}

// Turn velocity v {x,y,z} towards direction (tx,ty,tz) by at most maxTurn rad, keeping its speed.
// Writes into out (may be v) and returns the angle actually turned.
export function steer(v, tx, ty, tz, maxTurn, out = v) {
  const sp = Math.hypot(v.x, v.y, v.z), tl = Math.hypot(tx, ty, tz);
  if (sp < 1e-9 || tl < 1e-9) { out.x = v.x; out.y = v.y; out.z = v.z; return 0; }
  const ux = v.x / sp, uy = v.y / sp, uz = v.z / sp, wx = tx / tl, wy = ty / tl, wz = tz / tl;
  const ang = Math.acos(Math.max(-1, Math.min(1, ux * wx + uy * wy + uz * wz)));
  if (ang <= maxTurn) { out.x = wx * sp; out.y = wy * sp; out.z = wz * sp; return ang; }
  // rotate u towards w by maxTurn inside their common plane
  let px = wx - ux * Math.cos(ang), py = wy - uy * Math.cos(ang), pz = wz - uz * Math.cos(ang);
  const pl = Math.hypot(px, py, pz);
  if (pl < 1e-9) { px = -uz; py = 0; pz = ux; } else { px /= pl; py /= pl; pz /= pl; }
  const c = Math.cos(maxTurn), s = Math.sin(maxTurn);
  out.x = (ux * c + px * s) * sp; out.y = (uy * c + py * s) * sp; out.z = (uz * c + pz * s) * sp;
  return maxTurn;
}
