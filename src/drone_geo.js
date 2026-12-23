// Triangle builders for the drone (pure: no THREE, no DOM). A part is a flat list of triangle corners with
// positions (m), surface coordinates and a patch number; src/drone_bake.js turns parts into one mesh. Patches are
// laid on the texture one by one, so their coordinates are either metres (laid on by size) or 0..1 (fitted).
const TAU = Math.PI * 2;

export const newPart = () => ({ pos: [], uv: [], patch: [], edge: [], patches: 0 });

function tri(m, a, b, c, ua, ub, uc, patch, edge = 0) {
  m.pos.push(...a, ...b, ...c);
  m.uv.push(...ua, ...ub, ...uc);
  m.patch.push(patch);
  m.edge.push(edge);
}
function quad(m, a, b, c, d, ua, ub, uc, ud, patch, edge = 0) {
  tri(m, a, b, c, ua, ub, uc, patch, edge);
  tri(m, a, c, d, ua, uc, ud, patch, edge);
}

/** Box w x h x d with its edges cut at 45 degrees by `bevel`; the cuts are flagged as edges (they wear first). */
export function box([w, h, d, bevel = 0]) {
  const m = newPart(), H = [w / 2, h / 2, d / 2], r = Math.min(bevel, w * 0.45, h * 0.45, d * 0.45);
  const at = (axis, s, i, j, u, v) => { // corner (u, v = +-1) of the face `axis`, inset by the bevel
    const p = [0, 0, 0];
    p[axis] = s * H[axis]; p[i] = u * (H[i] - r); p[j] = v * (H[j] - r);
    return p;
  };
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
    // the face's own axes, chosen so that print reads upright on the sides and nose-up on the top
    const [i, j] = axis === 1 ? [0, 2] : axis === 0 ? [2, 1] : [0, 1];
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => at(axis, s, i, j, u, v));
    const flipU = axis === 0 ? s > 0 : axis === 2 ? s < 0 : s < 0, flipV = axis !== 1;
    const uv = c.map((p) => [flipU ? H[i] - p[i] : p[i] + H[i], flipV ? H[j] - p[j] : p[j] + H[j]]);
    const out = axis === 1 ? s < 0 : axis === 0 ? s < 0 : s > 0, k = m.patches++;
    if (out) quad(m, c[0], c[1], c[2], c[3], uv[0], uv[1], uv[2], uv[3], k);
    else quad(m, c[3], c[2], c[1], c[0], uv[3], uv[2], uv[1], uv[0], k);
  }
  if (r > 0) bevels(m, H, r);
  return m;
}
function outward(a, b, c) {
  const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
  return n[0] * (a[0] + b[0] + c[0]) + n[1] * (a[1] + b[1] + c[1]) + n[2] * (a[2] + b[2] + c[2]) > 0;
}
function bevels(m, H, r) {
  const k = m.patches++, pt = (axis, s) => s.map((v, i) => v * (i === axis ? H[i] : H[i] - r));
  for (let a = 0; a < 3; a++) { // the 4 edges along axis a
    const [b, c] = [(a + 1) % 3, (a + 2) % 3], L = 2 * (H[a] - r);
    for (const sb of [-1, 1]) for (const sc of [-1, 1]) {
      const s = (e) => { const v = [0, 0, 0]; v[a] = e; v[b] = sb; v[c] = sc; return v; };
      const p = [pt(b, s(-1)), pt(b, s(1)), pt(c, s(1)), pt(c, s(-1))], u = [[0, 0], [L, 0], [L, r], [0, r]];
      if (outward(p[0], p[1], p[2])) quad(m, ...p, ...u, k, 1);
      else quad(m, p[3], p[2], p[1], p[0], u[3], u[2], u[1], u[0], k, 1);
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const p = [0, 1, 2].map((a) => pt(a, [x, y, z])), u = [[0, 0], [r, 0], [0, r]];
    if (outward(...p)) tri(m, ...p, ...u, k, 1); else tri(m, p[2], p[1], p[0], u[2], u[1], u[0], k, 1);
  }
}

/** Turned part about +y: profile [[radius, y], ...] listed from the bottom up. uv 'radial' looks along the axis. */
export function lathe(profile, sides, uv = 'side') {
  const m = newPart(), k = m.patches++;
  const R = Math.max(...profile.map((p) => p[0]));
  const s = [0];
  for (let i = 1; i < profile.length; i++) s.push(s[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  const point = (i, j) => { const a = j / sides * TAU; return [profile[i][0] * Math.sin(a), profile[i][1], profile[i][0] * Math.cos(a)]; };
  const coord = (i, j) => {
    if (uv === 'radial') { const p = point(i, j); return [p[0] + R, p[2] + R]; }
    return [j / sides * TAU * R, s[s.length - 1] - s[i]];
  };
  for (let i = 0; i + 1 < profile.length; i++) for (let j = 0; j < sides; j++) {
    const a = point(i, j), b = point(i, j + 1), c = point(i + 1, j + 1), d = point(i + 1, j);
    const ua = coord(i, j), ub = coord(i, j + 1), uc = coord(i + 1, j + 1), ud = coord(i + 1, j);
    if (profile[i][0] > 1e-7) tri(m, a, b, c, ua, ub, uc, k);
    if (profile[i + 1][0] > 1e-7) tri(m, a, c, d, ua, uc, ud, k);
  }
  return m;
}

/** Skin over closed rings [{z, pts: [[x, y], ...]}] (all the same length, clockwise seen from +z), ends closed.
 *  caps false leaves the ends open for loftEnds. */
export function loft(rings, caps = true) {
  const m = newPart(), k = m.patches++, n = rings[0].pts.length, mid = rings[rings.length >> 1].pts, u = [0];
  for (let j = 0; j < n; j++) { const a = mid[j], b = mid[(j + 1) % n]; u.push(u[j] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const z0 = rings[0].z, at = (i, j) => [rings[i].pts[j % n][0], rings[i].pts[j % n][1], rings[i].z], uv = (i, j) => [u[j], rings[i].z - z0];
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < n; j++) {
    quad(m, at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), at(i, j), uv(i + 1, j), uv(i + 1, j + 1), uv(i, j + 1), uv(i, j), k);
  }
  if (caps) for (const [i, front] of [[0, false], [rings.length - 1, true]]) for (let j = 1; j + 1 < n; j++) {
    const p = [at(i, 0), at(i, j), at(i, j + 1)], q = [uv(i, 0), uv(i, j), uv(i, j + 1)];
    if (front) tri(m, p[0], p[2], p[1], q[0], q[2], q[1], k); else tri(m, ...p, ...q, k);
  }
  return m;
}

/** The flat end faces of a loft, laid on the texture by size. */
export function loftEnds(rings) {
  const m = newPart();
  for (const [{ z, pts }, back] of [[rings[0], false], [rings[rings.length - 1], true]]) {
    const k = m.patches++, p = pts.map(([x, y]) => [x, y, z]), uv = pts.map(([x, y]) => [x, -y]);
    for (let j = 1; j + 1 < p.length; j++) {
      if (back) tri(m, p[0], p[j + 1], p[j], uv[0], uv[j + 1], uv[j], k); else tri(m, p[0], p[j], p[j + 1], uv[0], uv[j], uv[j + 1], k);
    }
  }
  return m;
}

/** Round (or flat: `flat` scales one axis) tube along a path of points, ends closed. */
export function tube(path, r, sides, flat = 1) {
  const m = newPart(), k = m.patches++, rings = [], len = [0];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (let i = 0; i < path.length; i++) {
    const t = unit(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]));
    const side = unit(cross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t)), up = cross(t, side);
    if (i) len.push(len[i - 1] + Math.hypot(...sub(path[i], path[i - 1])));
    rings.push(Array.from({ length: sides }, (_, j) => { const a = j / sides * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r * flat; return path[i].map((v, q) => v + side[q] * c + up[q] * s); }));
  }
  const uv = (i, j) => [j / sides * TAU * r, len[i]];
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < sides; j++) {
    const q = (j + 1) % sides;
    quad(m, rings[i][j], rings[i][q], rings[i + 1][q], rings[i + 1][j], uv(i, j), uv(i, j + 1), uv(i + 1, j + 1), uv(i + 1, j), k);
  }
  for (const [i, front] of [[0, true], [rings.length - 1, false]]) for (let j = 1; j + 1 < sides; j++) {
    const p = [rings[i][0], rings[i][j], rings[i][j + 1]], q = [uv(i, 0), uv(i, 0), uv(i, 0)];
    if (front) tri(m, p[0], p[2], p[1], ...q, k); else tri(m, ...p, ...q, k);
  }
  return m;
}

/** Ring of a loft from half a polygon: corners [[x, y], ...] from the bottom centre line to the top one, each cut by r. */
export function ring(z, corners, r) {
  const half = [[0, corners[0][1]]], C = [half[0], ...corners, [0, corners[corners.length - 1][1]]];
  for (let i = 1; i + 1 < C.length; i++) {
    const cut = (to) => { const dx = to[0] - C[i][0], dy = to[1] - C[i][1], l = Math.hypot(dx, dy) || 1, k = Math.min(r, l * 0.45) / l; return [C[i][0] + dx * k, C[i][1] + dy * k]; };
    half.push(cut(C[i - 1]), cut(C[i + 1]));
  }
  half.push(C[C.length - 1]);
  // bottom, up the left side (-x), top, down the right side
  return { z, pts: [...half.map(([x, y]) => [-x, y]), ...half.slice(1, -1).reverse()] };
}
