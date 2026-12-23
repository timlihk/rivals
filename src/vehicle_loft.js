// Vehicle modelling kit, pure maths (no materials, no scene): smooth 1D curves, rounded cross-section
// profiles and a station loft that skins them into one closed, smooth-shaded body grid.
// Vehicle space: x along the length (+x = front), y up (ground at 0), z across (symmetric about z = 0).
// A body is described by a list of stations (x positions) and a ring function giving, at each x, the
// half cross-section from the bottom centre (z = 0) round the +z side to the top centre (z = 0). The
// loft mirrors it, joins consecutive rings into quads and closes both ends with flat caps.

// Monotone cubic interpolation (Fritsch-Carlson) through [x, y] points: smooth, no overshoot, clamped
// to the end values outside the range.
export function curve(points) {
  const p = [...points].sort((a, b) => a[0] - b[0]);
  const n = p.length;
  if (n === 1) return () => p[0][1];
  const d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / Math.max(1e-9, p[i + 1][0] - p[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0;
    while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

const smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
export { smooth as smoothstep };

// Half-width of a rounded rectangle in plan (length L, half-width hw, corner radii rf front / rr rear).
// n = 2 gives circular corners; larger n a squarer, fuller superellipse corner (a modern crowned nose).
export function planHalfWidth(x, L, hw, rf, rr, n = 2) {
  const r = x >= 0 ? rf : rr, dx = Math.abs(x) - (L / 2 - r);
  if (dx <= 0) return hw;
  return hw - r + r * Math.max(0, 1 - (Math.min(dx, r) / r) ** n) ** (1 / n);
}

// Bottom line of a body side with semicircular wheel arches: base height elsewhere, the top of the arch
// circle (centre [ax, cy], radius R) over the wheel.
export function archBottom(x, base, arches) {
  let y = base;
  for (const a of arches) {
    const dx = x - a.x;
    if (Math.abs(dx) < a.r) y = Math.max(y, a.cy + Math.sqrt(a.r * a.r - dx * dx));
  }
  return y;
}

// Tangent points of the rounded interior corners of polyline ctrl: for corner i (1 .. n - 2) the
// quadratic Bezier { a, b, c } from tangent point a round the corner point b to tangent point c.
// A corner of radius Infinity is a sweep: it takes (nearly) all of both its runs, up to its neighbours'
// tangent points, so the two runs become one parabolic arc whose curvature never jumps to zero. That
// is what a crowned roof or a barrelled door is, and what keeps a highlight from breaking into bands
// where a flat run would meet a fillet.
const SWEEP = 0.96;
function cornerArcs(ctrl, radii) {
  const n = ctrl.length, len = new Array(n - 1), ta = new Array(n).fill(0), tc = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) len[i] = Math.hypot(ctrl[i + 1][0] - ctrl[i][0], ctrl[i + 1][1] - ctrl[i][1]);
  for (let i = 1; i < n - 1; i++) {
    const r = radii[i] || 0, la = len[i - 1], lc = len[i];
    if (r === Infinity || r === 0 || la < 1e-9 || lc < 1e-9) continue;
    const b = ctrl[i], a = ctrl[i - 1], c = ctrl[i + 1];
    const cos = Math.max(-1, Math.min(1, ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (la * lc))), half = Math.acos(cos) / 2;
    ta[i] = tc[i] = half > 1e-4 ? Math.min(r / Math.tan(half), 0.45 * la, 0.45 * lc) : 0;
  }
  for (let i = 1; i < n - 1; i++) {
    if (radii[i] !== Infinity) continue;
    ta[i] = (len[i - 1] - tc[i - 1]) * SWEEP; tc[i] = (len[i] - ta[i + 1]) * SWEEP; // ends and plain corners first: sweeps do not chain
  }
  const out = new Array(n - 2);
  for (let i = 1; i < n - 1; i++) {
    const b = ctrl[i], a = ctrl[i - 1], c = ctrl[i + 1], ka = len[i - 1] > 1e-9 ? ta[i] / len[i - 1] : 0, kc = len[i] > 1e-9 ? tc[i] / len[i] : 0;
    out[i - 1] = { a: [b[0] + (a[0] - b[0]) * ka, b[1] + (a[1] - b[1]) * ka], b, c: [b[0] + (c[0] - b[0]) * kc, b[1] + (c[1] - b[1]) * kc] };
  }
  return out;
}
const unit2 = (x, y) => { const l = Math.hypot(x, y); return l > 1e-9 ? [x / l, y / l] : null; };

// Open polyline ctrl ([[u, v]...]) with rounded interior corners. Every corner gives `arc` samples (a
// quadratic Bezier between its tangent points, so a degenerate corner still yields the same count) and
// every straight run `seg` interior samples, so rings built from the same counts always line up.
// Returns { pts, tags, tan }: one tag per cell (between pts[k] and pts[k + 1]): 's<i>' run i, 'c<i>'
// corner i; tan = the exact unit tangent of the rounded curve at every point (runs and corner arcs
// meet tangentially, so it is continuous along the whole path).
export function roundedPath(ctrl, radii, arc, seg) {
  const n = ctrl.length, tan = cornerArcs(ctrl, radii);
  const pts = [], tags = [], dir = [];
  const run = (p, q, i) => {
    const d = unit2(q[0] - p[0], q[1] - p[1]);
    for (let k = 0; k <= seg[i]; k++) { const t = k / (seg[i] + 1); pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); tags.push('s' + i); dir.push(d); }
    return d;
  };
  let start = ctrl[0];
  for (let i = 1; i < n - 1; i++) {
    const c = tan[i - 1];
    run(start, c.a, i - 1);
    const k = arc[i] || 3;
    for (let s = 0; s < k - 1; s++) {
      const t = s / (k - 1), u = 1 - t;
      pts.push([u * u * c.a[0] + 2 * u * t * c.b[0] + t * t * c.c[0], u * u * c.a[1] + 2 * u * t * c.b[1] + t * t * c.c[1]]);
      tags.push('c' + i);
      dir.push(unit2(u * (c.b[0] - c.a[0]) + t * (c.c[0] - c.b[0]), u * (c.b[1] - c.a[1]) + t * (c.c[1] - c.b[1])));
    }
    start = c.c;
  }
  dir.push(run(start, ctrl[n - 1], n - 2));
  pts.push([ctrl[n - 1][0], ctrl[n - 1][1]]);
  // a collapsed run or corner has no direction of its own: it takes its neighbour's
  for (let k = 1; k < dir.length; k++) if (!dir[k]) dir[k] = dir[k - 1];
  for (let k = dir.length - 2; k >= 0; k--) if (!dir[k]) dir[k] = dir[k + 1];
  return { pts, tags: tags.slice(0, pts.length - 1), tan: dir.map((d) => d || [1, 0]) };
}

// u of the rounded path where it climbs through height v (the first rising piece that spans v), exact on
// the runs and the corner arcs alike; null when no piece does.
export function pathAtV(ctrl, radii, v) {
  const arcs = cornerArcs(ctrl, radii), n = ctrl.length;
  const line = (p, q) => (q[1] > p[1] && v >= p[1] && v <= q[1] ? p[0] + (q[0] - p[0]) * (v - p[1]) / (q[1] - p[1]) : null);
  let start = ctrl[0];
  for (let i = 0; i < n - 1; i++) {
    const c = arcs[i], end = c ? c.a : ctrl[n - 1];
    const u = line(start, end);
    if (u !== null) return u;
    if (!c) break;
    if (c.c[1] > c.a[1] && v >= c.a[1] && v <= c.c[1]) {
      // a t^2 + 2 b t + (a.v - v) = 0 on the Bezier's height
      const qa = c.a[1] - 2 * c.b[1] + c.c[1], qb = c.b[1] - c.a[1], qc = c.a[1] - v;
      let t;
      if (Math.abs(qa) < 1e-12) t = Math.abs(qb) < 1e-12 ? 0 : -qc / (2 * qb);
      else { const d = Math.sqrt(Math.max(0, qb * qb - qa * qc)), t0 = (-qb + d) / qa, t1 = (-qb - d) / qa; t = t0 >= -1e-9 && t0 <= 1 + 1e-9 ? t0 : t1; }
      t = Math.min(1, Math.max(0, t));
      const w = 1 - t;
      return w * w * c.a[0] + 2 * w * t * c.b[0] + t * t * c.c[0];
    }
    start = c.c;
  }
  return null;
}

// Stations: the given key x positions plus a base spacing, refined where `f(x)` (returning numbers to
// track, e.g. roof and floor height) changes by more than `maxStep` between neighbours. Keys closer than
// 1 mm merge; other stations closer than `minGap` to a key are dropped.
export function makeStations(x0, x1, keys, base, f, maxStep = 0.05, minGap = 0.02) {
  const key = [...new Set([x0, x1, ...keys.filter((k) => k > x0 && k < x1)].map((v) => Math.round(v * 1e4) / 1e4))].sort((a, b) => a - b);
  let xs = [...key];
  for (let i = 0; i < key.length - 1; i++) {
    const n = Math.floor((key[i + 1] - key[i]) / base);
    for (let k = 1; k < n; k++) {
      const x = key[i] + (key[i + 1] - key[i]) * k / n;
      if (key.every((q) => Math.abs(q - x) >= minGap)) xs.push(x);
    }
  }
  xs.sort((a, b) => a - b);
  for (let pass = 0; pass < 4; pass++) {
    const out = [xs[0]];
    for (let i = 1; i < xs.length; i++) {
      const a = xs[i - 1], b = xs[i], fa = f(a), fb = f(b);
      if (b - a > 0.012 && fa.some((v, k) => Math.abs(v - fb[k]) > maxStep)) out.push((a + b) / 2);
      out.push(b);
    }
    if (out.length === xs.length) break;
    xs = out;
  }
  return xs;
}

// Adds a station at the middle of every gap where a tracked line f(x) -> [numbers] stands more than `tol`
// off the straight chord between its neighbours (curved runs get stations, straight ones none), down to
// gaps of `minGap`.
export function refineStations(xs, f, tol, minGap = 0.012, passes = 6) {
  let cur = xs;
  for (let pass = 0; pass < passes; pass++) {
    const out = [cur[0]];
    let fa = f(cur[0]);
    for (let i = 1; i < cur.length; i++) {
      const a = cur[i - 1], b = cur[i], fb = f(b);
      if (b - a > 2 * minGap) {
        const fm = f((a + b) / 2);
        if (fm.some((v, k) => Math.abs(v - (fa[k] + fb[k]) / 2) > tol)) out.push((a + b) / 2);
      }
      out.push(b); fa = fb;
    }
    if (out.length === cur.length) break;
    cur = out;
  }
  return cur;
}

// Skins rings into a closed grid. ring(x) -> { pts: [[z, y]...] half profile, bottom centre first and
// top centre last, z >= 0 }; every station must return the same count. warp(x, y, z) -> [x, y, z]
// (optional) displaces the skinned points (wheel-arch flares, dents) before the normals are taken.
// Returns the grid with smooth outward normals, and per-cell tags (from the first ring's `tags`, mirrored).
export function loftGrid(xs, ring, warp = null) {
  const rings = xs.map((x) => ring(x));
  const h = rings[0].pts.length, R = 2 * h - 2, S = xs.length;
  const pos = new Float32Array(S * R * 3), mid = [];
  for (let i = 0; i < S; i++) {
    const pts = rings[i].pts;
    if (pts.length !== h) throw new Error('loftGrid: ring sizes differ');
    for (let j = 0; j < R; j++) {
      const hj = j < h ? j : R - j, s = j < h ? 1 : -1, o = (i * R + j) * 3;
      pos[o] = xs[i]; pos[o + 1] = pts[hj][1]; pos[o + 2] = s * pts[hj][0];
    }
    mid.push((pts[0][1] + pts[h - 1][1]) / 2);
  }
  if (warp) for (let k = 0; k < S * R; k++) { const q = warp(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); pos[k * 3] = q[0]; pos[k * 3 + 1] = q[1]; pos[k * 3 + 2] = q[2]; }
  const grid = { xs, S, R, h, pos, mid, tags: rings[0].tags, rings };
  grid.nor = rings[0].tan ? surfaceNormals(grid, ring, warp) : gridNormals(grid);
  return grid;
}

// Normals of the lofted surface itself, not of its facets: at every grid point the cross product of the
// surface's own two tangents, along the stations (the ring function sampled a millimetre either side of
// the station) and round the section (the ring's exact tangent), both carried through the warp. The
// shading is then that of the true curved panel however coarse the grid is, and creases appear only
// where the section or the profile curves really have one. The section is mirrored, so on the centre
// line the tangent round the section is taken across the car (a crowned roof, never a ridge).
export function surfaceNormals(g, ring, warp = null, eps = 1e-3) {
  const { xs, S, R, h } = g, nor = new Float32Array(g.pos.length);
  let fallback = null;
  for (let i = 0; i < S; i++) {
    const x = xs[i], xa = Math.max(xs[0], x - eps), xb = Math.min(xs[S - 1], x + eps);
    const pa = ring(xa).pts, pb = ring(xb).pts, pts = g.rings[i].pts, tan = g.rings[i].tan;
    for (let j = 0; j < R; j++) {
      const hj = j < h ? j : R - j, s = j < h ? 1 : -1;
      let a = [xa, pa[hj][1], s * pa[hj][0]], b = [xb, pb[hj][1], s * pb[hj][0]];
      const t = hj === 0 ? [1, 0] : hj === h - 1 ? [-1, 0] : tan[hj];
      let tp = [0, t[1], s * t[0]];
      if (warp) {
        const p = [x, pts[hj][1], s * pts[hj][0]];
        a = warp(a[0], a[1], a[2]); b = warp(b[0], b[1], b[2]);
        tp = sub(warp(p[0], p[1] + tp[1] * eps, p[2] + tp[2] * eps), warp(p[0], p[1] - tp[1] * eps, p[2] - tp[2] * eps));
      }
      const n = cross(sub(b, a), tp), l = len(n) * s, o = (i * R + j) * 3;
      if (Math.abs(l) > 1e-12) { nor[o] = n[0] / l; nor[o + 1] = n[1] / l; nor[o + 2] = n[2] / l; continue; }
      if (!fallback) fallback = gridNormals(g);
      nor[o] = fallback[o]; nor[o + 1] = fallback[o + 1]; nor[o + 2] = fallback[o + 2];
    }
  }
  return nor;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const gridIndex = (g, i, j) => i * g.R + (((j % g.R) + g.R) % g.R);
const P = (g, i, j) => { const o = gridIndex(g, i, j) * 3; return [g.pos[o], g.pos[o + 1], g.pos[o + 2]]; };

// Central differences along the ring and along the stations (stepping further where points coincide),
// oriented away from the body centre line.
export function gridNormals(g) {
  const nor = new Float32Array(g.pos.length);
  for (let i = 0; i < g.S; i++) for (let j = 0; j < g.R; j++) {
    const p = P(g, i, j);
    let tp = [0, 0, 0];
    for (let k = 1; k < 4 && len(tp) < 1e-6; k++) tp = sub(P(g, i, j + k), P(g, i, j - k));
    let ts = [0, 0, 0];
    for (let k = 1; k < 4 && len(ts) < 1e-6; k++) ts = sub(P(g, Math.min(g.S - 1, i + k), j), P(g, Math.max(0, i - k), j));
    let n = cross(ts, tp);
    if (len(n) < 1e-9) n = [0, p[1] - g.mid[i], p[2]];
    if (len(n) < 1e-9) n = [i === 0 ? -1 : 1, 0, 0];
    const out = [0, p[1] - g.mid[i], p[2]];
    const l = len(n) * (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1);
    const o = (i * g.R + j) * 3;
    nor[o] = n[0] / l; nor[o + 1] = n[1] / l; nor[o + 2] = n[2] / l;
  }
  return nor;
}

// Tag of ring cell j (between ring points j and j + 1) and which side it is on.
export function cellTag(g, j) {
  const jj = ((j % g.R) + g.R) % g.R;
  if (jj < g.h - 1) return { tag: g.tags[jj], hj: jj, side: 1 };
  const hj = g.R - jj - 1;
  return { tag: g.tags[hj], hj, side: -1 };
}

// Triangles of cell (i, j) as vertex grid indices, wound outward.
export function cellTris(g, i, j) {
  const a = gridIndex(g, i, j), b = gridIndex(g, i + 1, j), c = gridIndex(g, i + 1, j + 1), d = gridIndex(g, i, j + 1);
  return [[a, b, c], [a, c, d]];
}

// End cap fan of station i (0 or S - 1): ring points plus a centre, flat normal along -x / +x.
export function capFan(g, i) {
  const sgn = i === 0 ? -1 : 1, ring = [];
  let cy = 0;
  for (let j = 0; j < g.R; j++) { const p = P(g, i, j); ring.push(p); cy += p[1]; }
  const centre = [g.xs[i], cy / g.R, 0];
  const tris = [];
  for (let j = 0; j < g.R; j++) {
    const a = ring[j], b = ring[(j + 1) % g.R];
    tris.push(sgn > 0 ? [centre, b, a] : [centre, a, b]);
  }
  return { tris, normal: [sgn, 0, 0] };
}

// Signed volume of a triangle soup ([[p, q, r]...]): positive when every face is wound outward.
export function signedVolume(tris) {
  let v = 0;
  for (const [a, b, c] of tris) v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  return v;
}

// Every triangle of the closed loft (cells and caps) as point triples, for tests and volume checks.
export function gridSoup(g) {
  const out = [];
  for (let i = 0; i < g.S - 1; i++) for (let j = 0; j < g.R; j++) for (const t of cellTris(g, i, j)) out.push(t.map((k) => [g.pos[k * 3], g.pos[k * 3 + 1], g.pos[k * 3 + 2]]));
  for (const i of [0, g.S - 1]) out.push(...capFan(g, i).tris);
  return out;
}
