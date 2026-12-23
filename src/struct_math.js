// Geometry of structural destruction (pure: no THREE / DOM; tests in test/struct_math.test.mjs).
//   splitPoly / carve     cut triangles (vertex records: world x, y, z first, then any attributes) by convex
//                         regions; every attribute is interpolated, so a cut wall keeps its texture and light
//   subtractRects         a wall's face minus its holes, as rectangles (the colliders that stay)
//   holeOutline           the ragged convex outline of a hole, always containing its collision rectangle
//   boxPlanes / prismPlanes  convex regions as plane lists [nx, ny, nz, d]: inside where n.p <= d
// the generator of src/destruct_fx.js makeRnd (kept here so this file stays free of THREE)
export function makeRnd(seed) {
  let r = (seed >>> 0) || 0x9e3779b9;
  return () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; };
}

const EPS = 1e-5;

// Split a convex polygon (array of vertex records) by the plane n.p = d. Returns [inside, outside]: either may
// be null. A vertex on the plane goes to both.
export function splitPoly(poly, nx, ny, nz, d) {
  const n = poly.length, dist = new Array(n);
  let neg = 0, pos = 0;
  for (let i = 0; i < n; i++) {
    const p = poly[i], s = nx * p[0] + ny * p[1] + nz * p[2] - d;
    dist[i] = s;
    if (s < -EPS) neg++; else if (s > EPS) pos++;
  }
  if (!pos) return [poly, null];
  if (!neg) return [null, poly];
  const ins = [], out = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], da = dist[i], db = dist[(i + 1) % n];
    if (da <= EPS) ins.push(a);
    if (da >= -EPS) out.push(a);
    if ((da < -EPS && db > EPS) || (da > EPS && db < -EPS)) {
      const t = da / (da - db), m = new Float32Array(a.length);
      for (let k = 0; k < a.length; k++) m[k] = a[k] + (b[k] - a[k]) * t;
      ins.push(m); out.push(m);
    }
  }
  return [ins.length >= 3 ? ins : null, out.length >= 3 ? out : null];
}

// Cut polygons by a convex region (planes). Returns { inside, outside }: the parts in the region and the rest.
export function carve(polys, planes) {
  const inside = [], outside = [];
  for (const poly of polys) {
    let rest = poly;
    for (let k = 0; k < planes.length && rest; k++) {
      const P = planes[k], [a, b] = splitPoly(rest, P[0], P[1], P[2], P[3]);
      if (b) outside.push(b);
      rest = a;
    }
    if (rest) inside.push(rest);
  }
  return { inside, outside };
}

// the six planes of an axis-aligned box
export function boxPlanes(b) {
  return [[1, 0, 0, b.maxX], [-1, 0, 0, -b.minX], [0, 1, 0, b.maxY], [0, -1, 0, -b.minY], [0, 0, 1, b.maxZ], [0, 0, -1, -b.minZ]];
}

// The planes of a prism through a wall: outline (convex, counter-clockwise [u, v] points in the wall's frame:
// u along world z when the wall is thin in x (ax 0), along world x when thin in z (ax 2); v up), from depth
// w0 to w1 along the thin axis. origin: [u, v] of the frame's zero in the world.
export function prismPlanes(outline, ax, origin, w0, w1) {
  const planes = [];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const eu = b[0] - a[0], ev = b[1] - a[1], l = Math.hypot(eu, ev);
    if (l < 1e-6) continue;
    const nu = ev / l, nv = -eu / l; // outward of a counter-clockwise outline
    const d = nu * (a[0] + origin[0]) + nv * (a[1] + origin[1]);
    planes.push(ax === 0 ? [0, nv, nu, d] : [nu, nv, 0, d]);
  }
  planes.push(ax === 0 ? [1, 0, 0, w1] : [0, 0, 1, w1], ax === 0 ? [-1, 0, 0, -w0] : [0, 0, -1, -w0]);
  return planes;
}

// convex hull (counter-clockwise) of [u, v] points
export function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 1e-9) lower.pop(); lower.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 1e-9) upper.pop(); upper.push(q); }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

// The drawn outline of a hole whose collision opening is rect [u0, u1, v0, v1] on a face L long and H high:
// a convex ring that contains the opening and runs jag[0]..jag[1] outside it, ragged from the seed. An edge
// of the opening on the face's own edge (a notch through the top, a hole to the wall's end) is pushed well
// past it, and the bottom of a hole that stands on a floor (flat) stays a straight threshold.
export function holeOutline(rect, L, H, seed, jag, flat = false) {
  const [u0, u1, v0, v1] = rect, rnd = makeRnd(seed * 2654435761 + 97), FAR = 0.6;
  const j = () => jag[0] + rnd() * (jag[1] - jag[0]);
  const left = u0 <= 1e-3 ? -FAR : null, right = u1 >= L - 1e-3 ? FAR : null, top = v1 >= H - 1e-3 ? FAR : null, bot = v0 <= 1e-3 ? -FAR : null;
  const pts = [], n = 5;
  const lo = (bot !== null) ? v0 + bot : flat ? v0 : null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, mid = i > 0 && i < n, v = v0 + (v1 - v0) * t, u = u0 + (u1 - u0) * t;
    pts.push([left !== null ? u0 + left : u0 - j() * (mid ? 1 : 0.5), v]);
    pts.push([right !== null ? u1 + right : u1 + j() * (mid ? 1 : 0.5), v]);
    pts.push([u, top !== null ? v1 + top : v1 + j() * (mid ? 1 : 0.5)]);
    pts.push([u, lo !== null ? lo : v0 - j() * (mid ? 1 : 0.5)]);
  }
  // the corners of the opening pushed out along both axes, clamped to a flat threshold
  for (const [cu, su] of [[u0, -1], [u1, 1]]) for (const [cv, sv] of [[v0, -1], [v1, 1]]) {
    const du = (su < 0 ? left : right), dv = (sv < 0 ? (bot !== null ? bot : flat ? 0 : null) : top);
    pts.push([cu + (du !== null ? du : su * j() * 0.5), cv + (dv !== null ? dv : sv * j() * 0.5)]);
  }
  return hull(lo !== null ? pts.map((p) => [p[0], Math.max(lo, p[1])]) : pts);
}

// Face [0, L] x [0, H] minus the holes ([u0, u1, v0, v1] each): rectangles that tile what is left, made from
// the grid of every hole edge and merged along u then v, in a fixed order (every client makes the same list).
export function subtractRects(L, H, holes) {
  const us = [0, L], vs = [0, H];
  for (const h of holes) { us.push(Math.max(0, Math.min(L, h[0])), Math.max(0, Math.min(L, h[1]))); vs.push(Math.max(0, Math.min(H, h[2])), Math.max(0, Math.min(H, h[3]))); }
  const uniq = (a) => a.sort((x, y) => x - y).filter((x, i, s) => i === 0 || x - s[i - 1] > 1e-4);
  const U = uniq(us), V = uniq(vs);
  const gone = (u, v) => holes.some((h) => u > h[0] && u < h[1] && v > h[2] && v < h[3]);
  const rows = [];
  for (let j = 0; j + 1 < V.length; j++) {
    const runs = [];
    let start = -1;
    for (let i = 0; i + 1 <= U.length; i++) {
      const solid = i + 1 < U.length && !gone((U[i] + U[i + 1]) / 2, (V[j] + V[j + 1]) / 2);
      if (solid && start < 0) start = i;
      if (!solid && start >= 0) { runs.push([U[start], U[i]]); start = -1; }
    }
    rows.push(runs);
  }
  const out = [], open = new Map(); // "u0,u1" -> rect still growing upward
  for (let j = 0; j < rows.length; j++) {
    const next = new Map();
    for (const [a, b] of rows[j]) {
      const key = a + ',' + b, r = open.get(key);
      if (r) { r[3] = V[j + 1]; next.set(key, r); }
      else { const nr = [a, b, V[j], V[j + 1]]; out.push(nr); next.set(key, nr); }
    }
    open.clear();
    for (const [k, r] of next) open.set(k, r);
  }
  return out;
}

// polygons (vertex records) as a flat triangle list (fans): returns the number of triangles written
export function fanCount(polys) { let n = 0; for (const p of polys) n += p.length - 2; return n; }

// integer hash of a few integers (seeds that every client derives the same way)
export function mixSeed(...v) {
  let h = 0x9e3779b9;
  for (const x of v) { h = Math.imul(h ^ (x | 0), 2654435761) >>> 0; h = (h ^ (h >>> 15)) >>> 0; }
  return h & 0xffff;
}
