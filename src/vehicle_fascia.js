// Front and rear fascia panels: the moulded bumper cover with its grille, intakes, lamp wells, plate
// recess and split lines, as one dense panel wrapped round the nose or tail of a lofted body. The
// panel is sampled on the body surface in polar coordinates about a point on the centre line level
// with the arch edge (so it wraps the corners to the wheel arch), stands a few mm proud, carries the
// bumper's bulge, and closes onto the body along the beltline, whose rise towards the wings gives the
// lamps and the bonnet edge their sweep. Features are cell ranges between named rows and columns:
//   rows: [name, y] absolute height | [name, { t }] metres below the closing edge | [name, { f: [a, b, k] }]
//   cols: [name, z] nominal half-width at the nose | [name, { a }] degrees round the corner |
//         [name, { z: [[y, z]...] }] a slanted line (z varies with height)
//   cells: [class, rowA, rowB, colA, colB, name?] painted over 'paint' in order, mirrored to both sides.
// Classes (vehicle_fascia FACE table): paint, black, gap, grille, slat, intake, lamp, fog, tail, rev,
// amber, chrome, plate. Lamp classes are sunk wells with a clear or red lens over them.
import { rayHitFast } from './vehicle_surface.js';
import { archWarp } from './vehicle_body.js';
import { curve, smoothstep } from './vehicle_loft.js';
import { patchMeshes, fromArrays, lin } from './vehicle_mesh.js';

const STEP = { near: [7, 0.06, 16], mid: [26, 0.3], far: [46, 0.6] }; // max degrees between columns, metres between rows
const DA = 0.008, DY = 0.004; // steps (rad, m) of the surface differences the normals are taken from
// class -> [inset m, linear rgb, trim aux]; paint has no entry.
export const FACE = {
  black: [0, lin([0.045, 0.045, 0.048]), [0.75, 0, -0.25]], gap: [0.006, lin([0.02, 0.02, 0.02]), [0.9, 0, 0]],
  grille: [0.03, lin([0.012, 0.012, 0.013]), [0.85, 0, 0]], slat: [0.008, lin([0.04, 0.04, 0.045]), [0.3, 0, 0]],
  intake: [0.04, lin([0.02, 0.02, 0.022]), [0.8, 0, 0]], lamp: [0.05, lin([0.62, 0.64, 0.66]), [0.26, 0.55, 0]],
  fog: [0.03, lin([0.5, 0.52, 0.54]), [0.3, 0.5, 0]], tail: [0.016, lin([0.48, 0.025, 0.02]), [0.22, 0.35, 0]],
  rev: [0.016, lin([0.72, 0.72, 0.7]), [0.2, 0.4, 0]], amber: [0.016, lin([0.66, 0.34, 0.06]), [0.22, 0.3, 0]],
  chrome: [-0.004, lin([0.8, 0.8, 0.81]), [0.1, 1, 0]], steel: [-0.02, lin([0.07, 0.07, 0.075]), [0.5, 0.3, -0.3]],
  plate: [0.004, lin([0.03, 0.03, 0.03]), [0.4, 0, 0]],
};
const WALL = { lamp: 'bezel', tail: 'bezel', rev: 'bezel', amber: 'bezel', grille: 'slat', intake: 'black', fog: 'black' };
const BEZEL = [lin([0.03, 0.03, 0.033]), [0.25, 0.2, 0]];
// lens tints (glass colour, aux) over the lamp wells
const LENS = { lamp: [[0.07, 0.085, 0.1], 'lensC'], fog: [[0.07, 0.085, 0.1], 'lensC'], tail: [[0.46, 0.03, 0.024], 'lensR'], amber: [[0.46, 0.03, 0.024], 'lensR'], rev: [[0.46, 0.03, 0.024], 'lensR'] };

const CACHE = new WeakMap();

function layout(sh, e, lod) {
  const spec = sh.spec, def = e ? spec.rear : spec.front, end = e ? -1 : 1, xo = sh.wrapX[e], R0 = Math.abs(end * sh.L / 2 - xo);
  const [maxA, maxY] = STEP[lod];
  const colFn = ([, s]) => {
    if (typeof s === 'number') { const a = Math.atan2(s, R0); return () => a; }
    if (s.a !== undefined) { const a = s.a * Math.PI / 180; return () => a; }
    const f = curve(s.z); return (y) => Math.atan2(f(y), R0);
  };
  // key lines plus even subdivisions; each line = { name, fn } (fn(y) angle | fn(edgeY, rowsSoFar) height)
  const cols = [];
  def.cols.forEach((c, k) => {
    const fn = colFn(c);
    if (k) {
      const prev = cols[cols.length - 1], n = Math.ceil((fn(def.yRef) - prev.fn(def.yRef)) * 180 / Math.PI / maxA - 1e-6);
      for (let q = 1; q < n; q++) cols.push({ name: null, fn: (y) => prev.fn(y) + (fn(y) - prev.fn(y)) * q / n });
    }
    cols.push({ name: c[0], fn });
  });
  const rowFn = ([, s], named) => {
    if (typeof s === 'number') return (E) => Math.min(s, E - 0.02);
    if (s.t !== undefined) return (E) => E - s.t;
    const [a, b, k] = s.f; return (E) => named[a](E) + (named[b](E) - named[a](E)) * k;
  };
  const rows = [], named = {};
  const E0 = sh.edgeAt(end * sh.L / 2 - end * 0.05)[1];
  def.rows.forEach((r, k) => {
    const fn = rowFn(r, named); named[r[0]] = fn;
    if (k) {
      const prev = rows[rows.length - 1], n = Math.ceil((fn(E0) - prev.fn(E0)) / maxY - 1e-6);
      for (let q = 1; q < n; q++) rows.push({ name: null, fn: (E) => prev.fn(E) + (fn(E) - prev.fn(E)) * q / n });
    }
    rows.push({ name: r[0], fn });
  });
  return { def, end, xo, R0, cols, rows };
}

// Extra columns where the plan outline turns more than maxTurn degrees at one column (the body corners,
// which evenly spaced rays cross in two or three steps): the gaps either side of it are halved.
function roundCorners(cols, at, yRef, maxTurn, passes = 2) {
  if (!maxTurn) return cols;
  let out = cols;
  for (let pass = 0; pass < passes; pass++) {
    const p = out.map((c) => at(c.fn(yRef))), dir = p.map((q, k) => (k ? Math.atan2(q[0] - p[k - 1][0], q[2] - p[k - 1][2]) : 0));
    const split = new Set();
    for (let k = 1; k < out.length - 1; k++) if (Math.abs(dir[k + 1] - dir[k]) * 180 / Math.PI > maxTurn) { split.add(k); split.add(k + 1); }
    if (!split.size) break;
    const next = [];
    out.forEach((c, k) => {
      if (split.has(k)) { const a = out[k - 1], b = c; next.push({ name: null, fn: (y) => (a.fn(y) + b.fn(y)) / 2 }); }
      next.push(c);
    });
    out = next;
  }
  return out;
}

// The panel grid for one end (e = 0 front, 1 rear) and detail level: P, N, cls, plus the corner points
// of every named feature (anchors) for lamps and plates.
export function fasciaGrid(sh, e, lod) {
  let c = CACHE.get(sh);
  if (!c) CACHE.set(sh, c = {});
  const key = e + lod;
  if (c[key]) return c[key];
  const { def, end, xo, cols: cols0, rows } = layout(sh, e, lod), spec = sh.spec;
  const flare = archWarp(sh, spec.flare), bulge = curve(def.bulge), lift = def.lift ?? 0.004, yFloor = Math.max(spec.bot.front, spec.bot.rear, sh.botY(xo)) + 0.015;
  const hit = (a, y) => rayHitFast(sh, xo, Math.max(y, yFloor), 0, end * Math.cos(a), 0, Math.sin(a), 3, 18);
  const cols = roundCorners(cols0, (a) => hit(a, def.yRef), def.yRef, STEP[lod][2]);
  const edgeFor = (col) => { // height of the closing edge along this column
    let y = def.yRef, a = col.fn(y);
    for (let k = 0; k < 4; k++) { y = sh.edgeAt(hit(a, y)[0])[1]; a = col.fn(y); }
    return y;
  };
  // the panel surface at polar angle a and height y, for a column whose closing edge is at height E
  const surf = (a, y, E) => {
    const p = hit(a, y), off = lift + bulge(y) * smoothstep(0, 0.06, E - y) * (1 - smoothstep(0.95, 1.5, a));
    const w = flare(p[0], y, p[2]); // the panel follows the arch flare of the wing it meets
    return [w[0] + end * Math.cos(a) * off, y, w[2] + Math.sin(a) * off];
  };
  // its normal at surface point p, from the surface itself (a step along each of its two directions, not
  // the neighbouring grid points), so the panel shades as the smooth moulding it is at any grid density
  const normal = (p, a, y, E) => {
    const q = surf(a + DA, y, E), d = surf(a, y - DY, E);
    const t1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], t2 = [p[0] - d[0], p[1] - d[1], p[2] - d[2]];
    const n = [t1[1] * t2[2] - t1[2] * t2[1], t1[2] * t2[0] - t1[0] * t2[2], t1[0] * t2[1] - t1[1] * t2[0]];
    if (a < 1e-6) n[2] = 0; // on the centre line by symmetry
    const l = Math.hypot(n[0], n[1], n[2]) * (n[0] * end * Math.cos(a) + n[2] * Math.sin(a) < 0 ? -1 : 1) || 1;
    return n.map((v) => v / l);
  };
  const half = cols.map((col) => {
    const E = edgeFor(col);
    return rows.map((row, i) => {
      const y = i === rows.length - 1 ? E : row.fn(E), a = col.fn(y);
      const p = surf(a, y, E);
      return { p, n: normal(p, a, y, E) };
    });
  });
  // full width: -z side mirrored, columns running from -z to +z
  const nc = cols.length, C = 2 * nc - 1, S = rows.length, P = [], N = [];
  for (let i = 0; i < S; i++) {
    const row = [], nrow = [];
    for (let j = 0; j < C; j++) {
      const k = Math.abs(j - (nc - 1)), { p, n } = half[k][i], m = j < nc - 1 ? -1 : 1;
      row.push([p[0], p[1], m * p[2]]); nrow.push([n[0], n[1], m * n[2]]);
    }
    P.push(row); N.push(nrow);
  }
  // a feature's facing (plates, lamp units, grille bars are set along it): the panel's overall lie round
  // grid point (i, j), from its neighbours, not the local slope of a bumper bulge
  const facing = (i, j) => {
    const a = P[i][Math.min(C - 1, j + 1)], b = P[i][Math.max(0, j - 1)], u = P[Math.min(S - 1, i + 1)][j], d = P[Math.max(0, i - 1)][j];
    const t1 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], t2 = [u[0] - d[0], u[1] - d[1], u[2] - d[2]];
    const n = [t1[1] * t2[2] - t1[2] * t2[1], t1[2] * t2[0] - t1[0] * t2[2], t1[0] * t2[1] - t1[1] * t2[0]];
    const q = P[i][j], l = Math.hypot(n[0], n[1], n[2]) * (n[0] * (q[0] - xo) + n[2] * q[2] < 0 ? -1 : 1) || 1;
    return n.map((v) => v / l);
  };
  const ri = (name) => { const k = rows.findIndex((r) => r.name === name); if (k < 0) throw new Error('fascia: no row ' + name); return k; };
  const ci = (name) => { const k = cols.findIndex((r) => r.name === name); if (k < 0) throw new Error('fascia: no column ' + name); return k; };
  const cls = [], anchors = {};
  for (let i = 0; i < S - 1; i++) cls.push(new Array(C - 1).fill('paint'));
  for (const [k, ra, rb, ca, cb, name] of def.cells) {
    const i0 = ri(ra), i1 = ri(rb), k0 = ci(ca), k1 = ci(cb);
    for (const s of [1, -1]) {
      const j0 = s > 0 ? nc - 1 + k0 : nc - 1 - k1, j1 = s > 0 ? nc - 1 + k1 : nc - 1 - k0;
      for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) cls[i][j] = k;
      // corners: inner-bottom, outer-bottom, outer-top, inner-top
      const jin = s > 0 ? j0 : j1, jout = s > 0 ? j1 : j0, nm = facing((i0 + i1) >> 1, (j0 + j1) >> 1);
      if (name) anchors[name + (k0 === 0 ? '' : s > 0 ? 'R' : 'L')] = { q: [P[i0][jin], P[i0][jout], P[i1][jout], P[i1][jin]], n: nm, s, k,
        rows: [P[i0].slice(j0, j1 + 1), P[i1].slice(j0, j1 + 1)] };
      if (k0 === 0) break; // centre features are painted once across both halves
    }
    if (k0 === 0) { const j0 = nc - 1 - k1; for (let i = i0; i < i1; i++) for (let j = j0; j < nc - 1; j++) cls[i][j] = k; }
  }
  return (c[key] = { P, N, cls, anchors, end });
}

// Adds one end's panel to parts P for this vehicle: body-colour cells through paintFn, the rest as trim,
// lenses as glass. Returns the anchors. lit: lamp glow at night for this vehicle.
export function addFascia(sh, P, e, lod, look) {
  const g = fasciaGrid(sh, e, lod), flat = lod !== 'near';
  const inset = {}, over = {};
  if (!flat) for (const [k, v] of Object.entries(FACE)) { inset[k] = v[0]; if (LENS[k]) over[k] = [LENS[k][1], -0.002]; }
  const parts = patchMeshes(g.P, g.N, g.cls, { inset, wall: WALL, over, lip: lod === 'far' ? 0 : 0.045 });
  const geo = (b, fn) => fromArrays(b.pos, b.nor, b.idx, fn);
  for (const [k, b] of Object.entries(parts)) {
    if (k === 'paint') P.paint.push(geo(b, look.paintFn));
    else if (k === 'lensC' || k === 'lensR') { const t = k === 'lensC' ? LENS.lamp[0] : LENS.tail[0]; P.glass.push(geo(b, () => ({ c: t, a: [0, look.glassAux ? look.glassAux[1] * 0.6 : 0, k === 'lensC' ? 1 : 0.75] }))); }
    else {
      const [, c, a] = k === 'bezel' ? [0, ...BEZEL] : FACE[k];
      const lit = look.lit && (k === 'tail' || (k === 'lamp' && look.lit > 1)) ? [a[0], a[1], k === 'tail' ? 0.9 : 0.5] : flat && LENS[k] ? [0.12, a[1], 0] : a;
      P.trim.push(geo(b, () => ({ c, a: lit })));
    }
  }
  return g.anchors;
}
