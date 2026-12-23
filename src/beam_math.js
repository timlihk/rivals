// Lightning gun and ricochet disc helpers (pure: no THREE / DOM).
import { flameReach } from './flame_math.js';

// Nearest target point the arc snaps to: inside arc.cone of the aim (widened by pad m) within arc.range,
// passing clear(point). Returns { i, t } (index into points, distance along the aim) or null.
export function arcSnap(o, d, points, arc, clear, pad = 0) {
  let best = null;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const t = flameReach(o.x, o.y, o.z, d.x, d.y, d.z, p.x, p.y, p.z, arc.range, arc.cone, pad);
    if (t < 0 || (best && t >= best.t)) continue;
    if (clear && !clear(p)) continue;
    best = { i, t };
  }
  return best;
}

// Jagged bolt from a to b: segments + 1 points, the inner ones pushed sideways by up to jitter m (largest in
// the middle). rnd() -> [0,1) is injected so tests can fix it. Returns a flat [x,y,z, x,y,z, ...] array.
export function jaggedBolt(a, b, segments, jitter, rnd = Math.random) {
  const out = new Array((segments + 1) * 3);
  for (let i = 0; i <= segments; i++) {
    const f = i / segments, env = Math.sin(Math.PI * f) * jitter;
    out[i * 3] = a.x + (b.x - a.x) * f + (rnd() - 0.5) * 2 * env;
    out[i * 3 + 1] = a.y + (b.y - a.y) * f + (rnd() - 0.5) * 2 * env;
    out[i * 3 + 2] = a.z + (b.z - a.z) * f + (rnd() - 0.5) * 2 * env;
  }
  return out;
}

// Damage of a ricochet disc after `bounces` wall bounces.
export function discDamage(def, bounces) {
  return def.dmg * Math.pow(def.bounceMul, bounces);
}

// Mirror velocity v {x,y,z} off a surface with unit normal n (no energy loss). Mutates v.
export function reflect(v, nx, ny, nz) {
  const vn = v.x * nx + v.y * ny + v.z * nz;
  if (vn >= 0) return false;
  v.x -= 2 * vn * nx; v.y -= 2 * vn * ny; v.z -= 2 * vn * nz;
  return true;
}
