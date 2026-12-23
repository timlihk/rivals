// Pure 2D geometry behind the two OpenStreetMap-derived maps, Hong Kong Central (src/hk_data.js) and the
// Nam Wai village (src/namwai_geo.js): polygon tests, the signed area that carries the winding, the
// axis-aligned rectangle cover the colliders are made of, and polyline sampling, offsets and clipping.
// No THREE, no DOM, no map data, so importing it pulls nothing else into the bundle.
// Map frame: +x east, +z south, so the page convention is x right, z down.

// Bounding box of a polygon or polyline -> { x0, x1, z0, z1 }.
export function extent(pts) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return { x0, x1, z0, z1 };
}

// Even-odd test: is (x, z) inside the polygon [[x, z], ...]? Any winding, concave outlines included.
export function pointInPoly(pts, x, z) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// Is a point inside any of the polygons? Same answer as pointInPoly over the whole list; a polygon whose box does
// not hold the point is skipped, which is nearly all of them when a map asks for tens of thousands of points.
export function insideAny(polys) {
  const pad = 1e-6, list = polys.map((pts) => ({ pts, e: extent(pts) }));
  return (x, z) => {
    for (const { pts, e } of list) {
      if (x < e.x0 - pad || x > e.x1 + pad || z < e.z0 - pad || z > e.z1 + pad) continue;
      if (pointInPoly(pts, x, z)) return true;
    }
    return false;
  };
}

// Shoelace area: positive when the outline runs clockwise on the page (x right, z down), negative when it
// runs counter-clockwise, and the magnitude is the area in m². One convention for both maps: the façades
// (src/hk_facade.js) and the city builder (src/hk_city.js) read the sign to decide which way a wall faces,
// the Nam Wai layout only uses the magnitude.
export function polyArea(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[i][1] - pts[j][1]);
  return a / 2;
}

export const centroid = (pts) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
export const overlaps = (e, b) => !(e.x1 < b.minX || e.x0 > b.maxX || e.z1 < b.minZ || e.z0 > b.maxZ);

// Convexity test that ignores winding and collinear runs: a footprint only needs a fan when it is concave.
export function isConvex(pts) {
  const n = pts.length;
  if (n < 3) return false;
  if (n === 3) return true;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], c = pts[(i + 2) % n];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1e-9) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign && s !== sign) return false;
    sign = s;
  }
  return sign !== 0;
}

// Axis-aligned rectangles [x0, z0, x1, z1] covering a polygon: rasterised at `cell` m inside `clip`
// ({ minX, maxX, minZ, maxZ }), runs per row, rows with identical runs merged. A cell counts when its
// centre lies inside the polygon. A run is keyed by (start << 16) | end and the two row buffers are
// reused, so a building does not allocate per row (this runs for every collider of both maps).
export function rectCover(pts, cell, clip) {
  const e = extent(pts);
  const x0 = Math.max(clip.minX, Math.floor(e.x0 / cell) * cell), x1 = Math.min(clip.maxX, Math.ceil(e.x1 / cell) * cell);
  const z0 = Math.max(clip.minZ, Math.floor(e.z0 / cell) * cell), z1 = Math.min(clip.maxZ, Math.ceil(e.z1 / cell) * cell);
  if (x1 <= x0 || z1 <= z0) return [];
  const nx = Math.round((x1 - x0) / cell), nz = Math.round((z1 - z0) / cell), open = new Map(), out = [];
  const runs = [], keep = new Set();
  for (let j = 0; j <= nz; j++) {
    runs.length = 0;
    keep.clear();
    if (j < nz) {
      const z = z0 + (j + 0.5) * cell;
      let start = -1;
      for (let i = 0; i <= nx; i++) {
        const inside = i < nx && pointInPoly(pts, x0 + (i + 0.5) * cell, z);
        if (inside && start < 0) start = i;
        if (!inside && start >= 0) { const k = (start << 16) | i; runs.push(k); keep.add(k); start = -1; }
      }
    }
    for (const [k, r] of open) if (!keep.has(k)) { out.push([x0 + r.a * cell, z0 + r.j * cell, x0 + r.b * cell, z0 + j * cell]); open.delete(k); }
    for (let m = 0; m < runs.length; m++) { const k = runs[m]; if (!open.has(k)) open.set(k, { a: k >> 16, b: k & 0xffff, j }); }
  }
  return out;
}

// ---------------------------------------------------------------- polylines
export function polyLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}
// Points every `step` m along a polyline: [{ x, z, dx, dz }] (unit direction of travel).
export function samplePolyline(pts, step, offset = 0) {
  const out = [];
  let carry = offset;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const dx = (bx - ax) / L, dz = (bz - az) / L;
    for (let t = carry; t <= L; t += step) out.push({ x: ax + dx * t, z: az + dz * t, dx, dz });
    carry = (carry - L) % step; if (carry < 0) carry += step;
  }
  return out;
}
// Polyline shifted sideways by d m (positive = to the right of travel when +z is down: (-dz, dx) is left).
export function offsetPolyline(pts, d) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    out.push([pts[i][0] - ((b[1] - a[1]) / L) * d, pts[i][1] + ((b[0] - a[0]) / L) * d]);
  }
  return out;
}
// Polyline clipped to a box: the pieces inside it, each cut exactly at the box edge (Nam Wai cuts its mapped
// roads and footways at the edge of the ground with this). -> [[x, z], ...][] (pieces of two or more points)
export function clipPolyline(pts, box) {
  const out = [];
  let cur = [], open = false;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[1] - a[1];
    const p = [-dx, dx, -dz, dz], q = [a[0] - box.minX, box.maxX - a[0], a[1] - box.minZ, box.maxZ - a[1]];
    let t0 = 0, t1 = 1, hit = true;
    for (let e = 0; e < 4 && hit; e++) {
      if (p[e] === 0) { if (q[e] < 0) hit = false; continue; }
      const r = q[e] / p[e];
      if (p[e] < 0) { if (r > t1) hit = false; else if (r > t0) t0 = r; } else { if (r < t0) hit = false; else if (r < t1) t1 = r; }
    }
    if (!hit || t1 - t0 < 1e-9) { if (cur.length > 1) out.push(cur); cur = []; open = false; continue; }
    const p0 = [a[0] + dx * t0, a[1] + dz * t0], p1 = [a[0] + dx * t1, a[1] + dz * t1];
    if (open && t0 > 1e-9) { if (cur.length > 1) out.push(cur); cur = []; }
    if (!cur.length) cur.push(p0);
    cur.push(p1);
    open = t1 < 1 - 1e-9;
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
// Polyline trimmed to the vertices that lie inside a box, no cutting at the edge (Central keeps its backdrop
// work near the play area with this; the tram tracks are cut with it, and their shape must not change).
export function clipPolylineInside(pts, box) {
  const inside = (p) => p[0] >= box.minX && p[0] <= box.maxX && p[1] >= box.minZ && p[1] <= box.maxZ;
  const out = [];
  let cur = [];
  for (const p of pts) {
    if (inside(p)) cur.push(p);
    else { if (cur.length > 1) out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
