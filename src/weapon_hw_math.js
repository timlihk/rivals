// Pure layout maths for the procedural hardware (weapon_hw.js) and the launcher / gadget models: bolt
// circles, lobed outlines (revolver drum plates, star wheels), eccentric cam outlines and point-to-point
// spans for straight strands. No THREE: plain arrays, unit-tested in test/weapon_hw_math.test.mjs.

// n points on a circle of radius r, first at angle phase (radians, measured from +y towards +x).
export function polar(n, r, phase = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = phase + (i / n) * Math.PI * 2;
    out.push([Math.sin(a) * r, Math.cos(a) * r]);
  }
  return out;
}

// Outer envelope radius at angle theta of n circles (radius rl, centres at distance rc, first at phase)
// united with a central disc of radius rv: the outline of a revolver drum plate round its chambers.
export function lobedRadius(theta, n, rc, rl, rv = 0, phase = 0) {
  let r = rv;
  for (let i = 0; i < n; i++) {
    const d = theta - (phase + (i / n) * Math.PI * 2);
    const s = rc * Math.sin(d), disc = rl * rl - s * s;
    if (disc >= 0) r = Math.max(r, rc * Math.cos(d) + Math.sqrt(disc));
  }
  return r;
}

// Closed outline [[x, y], ...] (counter-clockwise from +y) of lobedRadius() sampled at segs points.
export function lobedOutline(n, rc, rl, rv, segs, phase = 0) {
  const out = [];
  for (let i = 0; i < segs; i++) {
    const t = -(i / segs) * Math.PI * 2;
    const r = lobedRadius(t, n, rc, rl, rv, phase);
    out.push([Math.sin(t) * r, Math.cos(t) * r]);
  }
  return out;
}

// Eccentric cam outline: a circle of radius r whose centre sits ecc off the axle along +y, blended with a
// module lobe (bump of height lobe centred at angle lobeAt). Closed, counter-clockwise, [[x, y], ...].
export function camOutline(r, ecc, lobe, lobeAt, segs) {
  const out = [];
  for (let i = 0; i < segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    // distance from the axle to the offset circle along direction t
    const c = ecc * Math.cos(t), rr = c + Math.sqrt(r * r - ecc * ecc * Math.sin(t) ** 2);
    const d = Math.atan2(Math.sin(t - lobeAt), Math.cos(t - lobeAt));
    const bump = lobe * Math.exp(-(d * d) / 0.35);
    out.push([-Math.sin(t) * (rr + bump), Math.cos(t) * (rr + bump)]);
  }
  return out;
}

// Straight span between points a and b ([x, y, z]): midpoint, length and unit direction.
export function span(a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  const k = len > 1e-12 ? 1 / len : 0;
  return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], len, dir: [d[0] * k, d[1] * k, d[2] * k] };
}

// Points evenly spaced along a segment from a to b (inclusive ends when n > 1), for screw rows and rivets.
export function along(a, b, n) {
  if (n <= 1) return [[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]];
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

// Outline of the convex hull of two circles on the y axis (top radius r1 at y = 0, bottom radius r2 at
// y = -d): a yoke / frame plate round a barrel and an axis pin. n points per arc, counter-clockwise.
export function capsulePts(r1, r2, d, n = 16) {
  const phi = Math.asin(Math.max(-1, Math.min(1, (r1 - r2) / d)));
  const out = [];
  for (let i = 0; i <= n; i++) { const a = -phi + (i / n) * (Math.PI + 2 * phi); out.push([Math.cos(a) * r1, Math.sin(a) * r1]); }
  for (let i = 0; i <= n; i++) { const a = Math.PI + phi + (i / n) * (Math.PI - 2 * phi); out.push([Math.cos(a) * r2, -d + Math.sin(a) * r2]); }
  return out;
}
