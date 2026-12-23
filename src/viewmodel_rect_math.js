// Screen rectangle of the first-person weapon, pure maths with no three.js. The weapon pass
// (src/render_passes.js ViewmodelPass) clears depth, draws and resolves only inside this rectangle instead of over
// the whole multisampled scene target: the weapon and hands cover a fraction of the screen, and a full-target depth
// clear plus a full MSAA resolve cost about as much as drawing them.
//
// Per box: the part in front of the near plane is projected (a projection maps a convex solid in front of the camera
// to the convex outline of its projected vertices), and that outline is clipped to the screen.

// Whole-pixel rectangle [x, y, w, h] (GL convention, origin lower left) of an NDC rectangle in a w x h target,
// padded by pad pixels and clamped to the target. null when nothing of it is on screen.
export function ndcToPixels(ndc, w, h, pad) {
  if (!ndc) return null;
  const x0 = Math.max(0, Math.floor((ndc[0] + 1) * 0.5 * w - pad)), x1 = Math.min(w, Math.ceil((ndc[2] + 1) * 0.5 * w + pad));
  const y0 = Math.max(0, Math.floor((ndc[1] + 1) * 0.5 * h - pad)), y1 = Math.min(h, Math.ceil((ndc[3] + 1) * 0.5 * h + pad));
  if (x1 <= x0 || y1 <= y0) return null;
  return [x0, y0, x1 - x0, y1 - y0];
}

// Union of two pixel rectangles (either may be null).
export function unionRect(a, b) {
  if (!a) return b;
  if (!b) return a;
  const x0 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]);
  return [x0, y0, Math.max(a[0] + a[2], b[0] + b[2]) - x0, Math.max(a[1] + a[3], b[1] + b[3]) - y0];
}

// Convex hull of 2D points [[x, y], ...] (Andrew's monotone chain), counter-clockwise.
export function hull2d(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// A convex polygon clipped to the screen square [-1, 1]^2 (Sutherland-Hodgman).
export function clipToScreen(poly) {
  let out = poly;
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    const inp = out, inside = (q) => sign * q[axis] <= 1;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], b = inp[(i + 1) % inp.length];
      if (inside(a)) out.push(a);
      if (inside(a) !== inside(b)) {
        const t = (sign - a[axis]) / (b[axis] - a[axis]);
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    if (!out.length) return out;
  }
  return out;
}

// NDC rectangle of the visible part of a box given by its 8 view-space corners (flat [x, y, z] * 8, corner c has bit 1,
// 2, 4 for its x, y, z side): the box is cut at the near plane (its corners in front plus the points where its edges
// cross the plane), projected, and the convex outline is clipped to the screen. Exact for the box: a part of it far off
// screen (an upper arm reaching past the camera) does not widen the rectangle. null when nothing of it is on screen.
export function cornersToNdc(c, e, near) {
  const pts = [];
  const proj = (x, y, d) => pts.push([e[0] * x / d - e[8], e[5] * y / d - e[9]]);
  for (let i = 0; i < 8; i++) if (-c[i * 3 + 2] >= near) proj(c[i * 3], c[i * 3 + 1], -c[i * 3 + 2]);
  for (let i = 0; i < 8; i++) {
    for (const bit of [1, 2, 4]) {
      if (i & bit) continue;
      const j = i | bit, da = -c[i * 3 + 2], db = -c[j * 3 + 2];
      if ((da - near) * (db - near) >= 0) continue;
      const t = (near - da) / (db - da);
      proj(c[i * 3] + t * (c[j * 3] - c[i * 3]), c[i * 3 + 1] + t * (c[j * 3 + 1] - c[i * 3 + 1]), near);
    }
  }
  if (!pts.length) return null;
  const vis = clipToScreen(hull2d(pts));
  if (!vis.length) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of vis) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}
