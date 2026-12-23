// Arcing projectiles (pure: no THREE / DOM): flat-fire drop, the launch angle that lands a lob on a
// point, and one integration step of a bouncing grenade (frag and 40 mm) against injected collision.

// Drop (m) below the line of fire after dist metres at speed v (m/s) under gravity g, ignoring drag.
export function dropAt(dist, v, g) {
  const t = dist / v;
  return 0.5 * g * t * t;
}

// Low-arc launch elevation (rad) that hits a point dx metres away horizontally and dy metres up, at
// launch speed v under gravity g. Returns null when the point is out of reach.
export function lobAngle(dx, dy, v, g) {
  if (dx <= 1e-6) return dy >= 0 ? Math.PI / 2 : -Math.PI / 2;
  if (g <= 0) return Math.atan2(dy, dx);
  const v2 = v * v, disc = v2 * v2 - g * (g * dx * dx + 2 * dy * v2);
  if (disc < 0) return null;
  return Math.atan((v2 - Math.sqrt(disc)) / (g * dx));
}

// Reflect velocity v {x,y,z} off a surface with unit normal (nx,ny,nz): the normal part comes back
// scaled by restitution and the horizontal part loses (1 - friction). Returns the impact speed into
// the surface (0 when moving away from it). Mutates v.
export function bounce(v, nx, ny, nz, restitution, friction) {
  const vn = v.x * nx + v.y * ny + v.z * nz;
  if (vn >= 0) return 0;
  v.x -= (1 + restitution) * vn * nx;
  v.y -= (1 + restitution) * vn * ny;
  v.z -= (1 + restitution) * vn * nz;
  v.x *= friction; v.z *= friction;
  return -vn;
}

// Advance a grenade g = { pos: {x,y,z}, vel: {x,y,z} } by dt. o = { gravity, restitution, friction,
// skin, floorY, raycast(x, y, z, dx, dy, dz, max, hit) -> bool (fills hit.t / hit.nx / hit.ny / hit.nz),
// hit }. Returns the impact speed of a bounce this step (0 if none).
export function stepGrenade(g, dt, o) {
  const p = g.pos, v = g.vel, skin = o.skin ?? 0.06, hit = o.hit;
  v.y -= o.gravity * dt;
  let impact = 0;
  const sp = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  if (sp > 0.01) {
    const dx = v.x / sp, dy = v.y / sp, dz = v.z / sp, step = sp * dt;
    if (o.raycast(p.x, p.y, p.z, dx, dy, dz, step + skin, hit)) {
      const t = Math.max(0, hit.t - skin);
      p.x += dx * t; p.y += dy * t; p.z += dz * t;
      impact = bounce(v, hit.nx, hit.ny, hit.nz, o.restitution, o.friction);
    } else { p.x += dx * step; p.y += dy * step; p.z += dz * step; }
  }
  const floor = o.floorY ?? 0.05;
  if (p.y < floor) { p.y = floor; if (v.y < 0) v.y *= -o.restitution; }
  return impact;
}
