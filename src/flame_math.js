// Flamethrower geometry and damage (pure: no THREE / DOM). The stream is a cone from the nozzle:
// a target point is exposed when it lies within def.flame.range along the aim and inside the cone
// (widened by the target's own radius). Walls are checked by the caller (line of sight per point).
import { falloff } from './ballistics_math.js';

const DEG = Math.PI / 180;

// Distance along the aim (m) of an exposed point, or -1 when (tx,ty,tz) is outside the flame.
// (ox,oy,oz) origin, (dx,dy,dz) unit aim, range m, coneDeg half-angle, pad m of target radius.
export function flameReach(ox, oy, oz, dx, dy, dz, tx, ty, tz, range, coneDeg, pad = 0) {
  const vx = tx - ox, vy = ty - oy, vz = tz - oz;
  const along = vx * dx + vy * dy + vz * dz;
  if (along <= 0 || along > range) return -1;
  const perp2 = Math.max(0, vx * vx + vy * vy + vz * vz - along * along);
  const allowed = along * Math.tan(coneDeg * DEG) + pad;
  return perp2 <= allowed * allowed ? along : -1;
}

// Nearest exposed point of a list [{x,y,z}, ...] that passes clear(point); returns its distance or -1.
export function flameExposure(o, d, points, def, clear, pad = 0) {
  const f = def.flame;
  let best = -1;
  for (const p of points) {
    const t = flameReach(o.x, o.y, o.z, d.x, d.y, d.z, p.x, p.y, p.z, f.range, f.cone, pad);
    if (t < 0 || (best >= 0 && t >= best)) continue;
    if (clear && !clear(p)) continue;
    best = t;
  }
  return best;
}

// Damage of one tick (def.interval s) at distance dist (m), times an optional multiplier.
export function flameTick(def, dist, mul = 1) {
  return def.dmg * falloff(def, dist) * mul;
}
