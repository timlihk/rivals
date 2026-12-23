// Pure bullet maths (no THREE, no DOM): integration step, closed forms, penetration and falloff.
// Used by src/ballistics.js and by test/ballistics.test.mjs.

// Advance a bullet state { x, y, z, vx, vy, vz } by h seconds under gravity g and quadratic drag
// (deceleration = drag * speed^2 along -v, drag in 1/m). Constant acceleration over the step
// (exact for drag = 0). Mutates and returns b: bullets are pooled, so no allocation.
export function stepBullet(b, h, g, drag) {
  const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
  const k = drag * sp;
  const ax = -k * b.vx, ay = -g - k * b.vy, az = -k * b.vz;
  const hh = 0.5 * h * h;
  b.x += b.vx * h + ax * hh; b.y += b.vy * h + ay * hh; b.z += b.vz * h + az * hh;
  b.vx += ax * h; b.vy += ay * h; b.vz += az * h;
  return b;
}

// Time to travel horizontal distance x for flat fire with quadratic drag: v(x) = v0 e^(-drag x).
export function flightTime(x, v0, drag) {
  if (drag <= 0) return x / v0;
  return (Math.exp(drag * x) - 1) / (drag * v0);
}

// Speed after flat-fire distance x.
export function speedAt(x, v0, drag) { return v0 * Math.exp(-drag * x); }

// Gravity drop (m) after time t with no drag: g t^2 / 2. With drag the drop at a given distance is
// close to dropAfter(flightTime(...)) for flat fire.
export function dropAfter(t, g) { return 0.5 * g * t * t; }

// Damage multiplier for distance travelled (linear between falloffStart and falloffEnd).
export function falloff(def, dist) {
  const span = def.falloffEnd - def.falloffStart;
  if (!(span > 0)) return dist >= def.falloffEnd ? def.falloffMin : 1;
  const t = Math.min(1, Math.max(0, (dist - def.falloffStart) / span));
  return 1 + (def.falloffMin - 1) * t;
}

// Resistance per metre of a surface; unknown / missing surfaces count as concrete.
export function resistOf(surface, resist) {
  const r = surface ? resist[surface] : undefined;
  return r === undefined ? resist.concrete : r;
}

// Decide whether a bullet with `power` left passes `thickness` metres of `surface`.
// pen0 = the weapon's full power. Fills out { pass, power, cost, frac } (frac = power left / pen0).
export function penetrate(surface, thickness, power, pen0, cfg, out) {
  const cost = resistOf(surface, cfg.resist) * thickness;
  const left = power - cost;
  out.cost = cost;
  out.pass = left > cfg.minLeft * pen0;
  out.power = out.pass ? left : 0;
  out.frac = out.pass ? left / pen0 : 0;
  return out;
}

// Exit of a ray starting inside (or on) the AABB c {minX..maxZ}: fills out { t, nx, ny, nz }
// with the distance to the far side and the outward normal there.
export function boxExit(c, x, y, z, dx, dy, dz, out) {
  let t = Infinity, ax = 0, s = 0;
  if (dx > 1e-9) { const v = (c.maxX - x) / dx; if (v < t) { t = v; ax = 0; s = 1; } }
  else if (dx < -1e-9) { const v = (c.minX - x) / dx; if (v < t) { t = v; ax = 0; s = -1; } }
  if (dy > 1e-9) { const v = (c.maxY - y) / dy; if (v < t) { t = v; ax = 1; s = 1; } }
  else if (dy < -1e-9) { const v = (c.minY - y) / dy; if (v < t) { t = v; ax = 1; s = -1; } }
  if (dz > 1e-9) { const v = (c.maxZ - z) / dz; if (v < t) { t = v; ax = 2; s = 1; } }
  else if (dz < -1e-9) { const v = (c.minZ - z) / dz; if (v < t) { t = v; ax = 2; s = -1; } }
  out.t = Math.max(0, t);
  out.nx = ax === 0 ? s : 0; out.ny = ax === 1 ? s : 0; out.nz = ax === 2 ? s : 0;
  return out;
}

// First solid (not bulletPass) that contains the point, or null.
export function solidAt(solids, x, y, z) {
  for (let i = 0; i < solids.length; i++) {
    const c = solids[i];
    if (c.bulletPass) continue;
    if (x > c.minX && x < c.maxX && y > c.minY && y < c.maxY && z > c.minZ && z < c.maxZ) return c;
  }
  return null;
}

// Ray vs AABB entry distance (>= 0) or -1. Used for the player's hit box.
export function rayAabb(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  let tmin = 0, tmax = Infinity;
  if (Math.abs(dx) < 1e-9) { if (ox < x0 || ox > x1) return -1; }
  else { let a = (x0 - ox) / dx, b = (x1 - ox) / dx; if (a > b) { const t = a; a = b; b = t; } tmin = Math.max(tmin, a); tmax = Math.min(tmax, b); }
  if (Math.abs(dy) < 1e-9) { if (oy < y0 || oy > y1) return -1; }
  else { let a = (y0 - oy) / dy, b = (y1 - oy) / dy; if (a > b) { const t = a; a = b; b = t; } tmin = Math.max(tmin, a); tmax = Math.min(tmax, b); }
  if (Math.abs(dz) < 1e-9) { if (oz < z0 || oz > z1) return -1; }
  else { let a = (z0 - oz) / dz, b = (z1 - oz) / dz; if (a > b) { const t = a; a = b; b = t; } tmin = Math.max(tmin, a); tmax = Math.min(tmax, b); }
  return tmin <= tmax ? tmin : -1;
}
