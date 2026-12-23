// Surface queries on a body shape (vehicle_body.js bodyShape): inside test, ray hits and outward
// normals, so lamps, grilles, bumpers, handles and mirrors can be laid onto the lofted skin.

export function inside(sh, x, y, z) {
  if (x < -sh.L / 2 || x > sh.L / 2) return false;
  if (y > sh.top(x) || y < sh.botY(x)) return false;
  return Math.abs(z) <= sh.surfaceZ(x, y);
}

// First surface point from (ox, oy, oz) (inside the body) along the direction (dx, dy, dz).
export function rayHit(sh, ox, oy, oz, dx, dy, dz, tMax = 4, steps = 24) {
  let a = 0, b = tMax;
  for (let k = 0; k < steps; k++) {
    const t = (a + b) / 2;
    if (inside(sh, ox + dx * t, oy + dy * t, oz + dz * t)) a = t; else b = t;
  }
  return [ox + dx * a, oy + dy * a, oz + dz * a];
}

// How far inside the body a point is (negative outside): the least of its clearances to the ends, roof,
// floor and side. depth >= 0 exactly where inside() is true; unlike it, it says how near the skin is.
export function depth(sh, x, y, z) {
  const d = Math.min(sh.L / 2 - Math.abs(x), sh.top(x) - y, y - sh.botY(x));
  return d < 0 ? d : Math.min(d, sh.surfaceZ(x, y) - Math.abs(z)); // past an end, the roof or the floor there is no side
}

// rayHit to the same tolerance (tMax / 2^steps) in a third of the surface samples: the crossing is
// bracketed as in rayHit, but each new sample is taken where the two depths say it lies (false position,
// halving the stale end's weight; every third step is a plain bisection so the bracket always closes).
export function rayHitFast(sh, ox, oy, oz, dx, dy, dz, tMax = 4, steps = 24) {
  const tol = tMax / 2 ** steps, at = (t) => depth(sh, ox + dx * t, oy + dy * t, oz + dz * t);
  let a = 0, b = tMax, fa = at(0), fb = at(tMax);
  if (!(fa >= 0) || !(fb < 0)) return rayHit(sh, ox, oy, oz, dx, dy, dz, tMax, steps);
  let side = 0;
  for (let k = 0; k < steps * 2 && b - a > tol; k++) {
    const slope = (fa - fb) / (b - a);
    let t = k % 3 === 2 ? (a + b) / 2 : a + fa / slope;
    if (!(t > a && t < b)) t = (a + b) / 2;
    const f = at(t);
    if (f >= 0) { a = t; fa = f; if (side === 1) fb /= 2; side = 1; } else { b = t; fb = f; if (side === -1) fa /= 2; side = -1; }
    if (Math.abs(f) < slope * tol * 0.5) { // on the skin to within the tolerance: close the bracket round it
      const u = f >= 0 ? Math.min(b, t + tol) : Math.max(a, t - tol), g = at(u);
      if (g >= 0) { a = u; fa = g; } else { b = u; fb = g; }
    }
  }
  return [ox + dx * a, oy + dy * a, oz + dz * a];
}
