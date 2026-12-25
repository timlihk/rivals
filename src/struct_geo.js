// The shapes of broken masonry, as plain arrays (pure: no THREE / DOM; tests in test/struct_geo.test.mjs).
//   soup()            an empty triangle soup { pos, col, kind, idx }: positions, linear colours, a material kind
//                     per vertex (KIND: the break shader draws brick courses, concrete with its stones, wood
//                     fibres, a paint or plaster coat from it: src/struct_mat.js) and triangle indices
//   chipped / SHAPES  a box with corners and edges broken off; the fixed set of such shapes all lumps come from
//   rock / slab / plate  one broken lump: an angular piece / a brick or board / a flat piece of wall
//   lumpOf / chunkOf  the lying lump / the flying chunk a wall of a damage class breaks into (bricks, stones, boards)
//   lining            the broken section round a hole: the coat on both faces, the core between them bulging
//                     into the opening, the coat spalled off round the outline, bars and splinters
// Shared vertices give smooth shading (the lining), a vertex per corner gives hard facets (lumps).
import { STRUCT as S } from './config_struct.js';
import { splitPoly, makeRnd } from './struct_math.js';

export const KIND = { lump: 0, brick: 1, concrete: 2, wood: 3, steel: 4, coat: 5, rubble: 6 };
// what a wall of each damage class is made of: [core kind, coat kind (its faces) or -1]
const MADE = { render: [KIND.brick, KIND.coat], brick: [KIND.brick, -1], concrete: [KIND.concrete, KIND.coat], tile: [KIND.concrete, KIND.coat], wood: [KIND.wood, -1] };
export const madeOf = (cls) => MADE[cls] || MADE.concrete;

export const soup = () => ({ pos: [], col: [], kind: [], idx: [] });
const vert = (G, p, c, k) => { G.pos.push(p[0], p[1], p[2]); G.col.push(c[0], c[1], c[2]); G.kind.push(k); return G.kind.length - 1; };
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
// a hard-edged triangle wound so that it faces away from point `from`
function facet(G, a, b, c, from, col, kind) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const out = nx * (a[0] - from[0]) + ny * (a[1] - from[1]) + nz * (a[2] - from[2]) >= 0;
  const i = vert(G, a, col, kind), j = vert(G, out ? b : c, col, kind), k = vert(G, out ? c : b, col, kind);
  G.idx.push(i, j, k);
}
// local point p scaled by half sizes h, tilted about x, turned about y, moved to `at`
function place(p, h, at, yaw, tilt) {
  const x = p[0] * h[0], y = p[1] * h[1], z = p[2] * h[2], ct = Math.cos(tilt), st = Math.sin(tilt), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const y2 = y * ct - z * st, z2 = y * st + z * ct;
  return [at[0] + x * cy + z2 * sy, at[1] + y2, at[2] - x * sy + z2 * cy];
}
// the four corners (bit patterns) of the cube face on axis a, side s, in order round it
const FACE = (a, s) => { const b = (a + 1) % 3, c = (a + 2) % 3, at = s << a; return [at, at | (1 << b), at | (1 << b) | (1 << c), at | (1 << c)]; };

// A box with corners and edges broken off: the unit cube (corners at +-1) cut by `cuts` planes. flat (0..1)
// keeps the planes upright, so a plate keeps both its faces; depth [lo, hi]: how far out a plane lies, as a
// share of the cube's reach along it (lower: more is broken off). Convex polygons { pts, face }: face 0..5 a
// part of the cube's own face (2a + s: 3 is +y), -1 a broken one.
export function chipped(rnd, cuts, flat = 0, depth = [0.5, 0.82]) {
  let polys = [];
  for (let a = 0; a < 3; a++) for (let s = 0; s < 2; s++) polys.push({ pts: FACE(a, s).map((k) => [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]), face: a * 2 + s });
  for (let c = 0; c < cuts; c++) {
    const n = [rnd() - 0.5, (rnd() - 0.5) * (1 - flat), rnd() - 0.5], l = Math.hypot(n[0], n[1], n[2]) || 1;
    n[0] /= l; n[1] /= l; n[2] /= l;
    const d = (Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2])) * (depth[0] + (depth[1] - depth[0]) * rnd());
    const next = [], cap = [];
    for (const p of polys) {
      const ins = splitPoly(p.pts, n[0], n[1], n[2], d)[0];
      if (!ins) continue;
      next.push({ pts: ins, face: p.face });
      for (const q of ins) if (Math.abs(n[0] * q[0] + n[1] * q[1] + n[2] * q[2] - d) < 1e-3 && !cap.some((o) => Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2]) < 1e-3)) cap.push(q);
    }
    if (cap.length >= 3) {
      // the break itself: the points on the plane, in order round its normal
      const m = [0, 1, 2].map((k) => cap.reduce((t, q) => t + q[k], 0) / cap.length), u = [cap[0][0] - m[0], cap[0][1] - m[1], cap[0][2] - m[2]];
      const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const ang = (q) => Math.atan2((q[0] - m[0]) * v[0] + (q[1] - m[1]) * v[1] + (q[2] - m[2]) * v[2], (q[0] - m[0]) * u[0] + (q[1] - m[1]) * u[1] + (q[2] - m[2]) * u[2]);
      next.push({ pts: cap.slice().sort((p, q) => ang(p) - ang(q)), face: -1 });
    }
    polys = next;
  }
  return polys;
}
// the broken shapes every lump and chunk is one of (turned, stretched and coloured each time): angular pieces,
// flat plates with broken edges, bricks and boards with a corner gone
const family = (n, seed, cuts, flat, depth) => Array.from({ length: n }, (_, i) => chipped(makeRnd(seed + i * 7919), cuts[0] + (i % (cuts[1] - cuts[0] + 1)), flat, depth));
export const SHAPES = { shard: family(8, 0x51a2, [5, 8], 0, [0.46, 0.8]), plate: family(6, 0x77b1, [4, 6], 0.86, [0.5, 0.86]), brick: family(4, 0x1c3d, [0, 2], 0, [0.82, 0.95]) };
const pick = (list, rnd) => list[Math.floor(rnd() * list.length) % list.length];
// one of those shapes with half sizes `half` at `at`: hard facets, its broken faces darker; top / topKind: the
// colour and kind of its +y face when that is a face of the wall (paint, plaster, mortar)
export function solid(G, shape, at, half, rnd, col, kind = KIND.lump, yaw = 0, tilt = 0, top = null, topKind = kind) {
  for (const p of shape) {
    const own = p.face === 3 && top, c = own ? top : shade(col, p.face < 0 ? 0.68 + rnd() * 0.22 : 0.88 + rnd() * 0.22);
    const P = p.pts.map((q) => place(q, half, at, yaw, tilt));
    for (let k = 1; k + 1 < P.length; k++) facet(G, P[0], P[k], P[k + 1], at, c, own ? topKind : kind);
  }
}
// A broken stone: an angular piece. half: [x, y, z] half sizes.
export function rock(G, at, half, rnd, col, kind = KIND.lump, yaw = rnd() * 6.283, tilt = (rnd() - 0.5) * 0.9) {
  solid(G, pick(SHAPES.shard, rnd), at, half, rnd, col, kind, yaw, tilt);
}
// A brick, a board: a box, sometimes with a corner gone. top: the colour of its +y face when it differs (mortar, paint).
export function slab(G, at, half, rnd, col, kind = KIND.lump, yaw = rnd() * 6.283, tilt = (rnd() - 0.5) * 0.5, top = null) {
  solid(G, pick(SHAPES.brick, rnd), at, half, rnd, col, kind, yaw, tilt, top);
}
// A flat piece of a wall or of its coat, its edges broken. top: the colour of the wall's own face on it.
export function plate(G, at, half, rnd, col, kind = KIND.lump, yaw = rnd() * 6.283, tilt = (rnd() - 0.5) * 0.5, top = null, topKind = kind) {
  solid(G, pick(SHAPES.plate, rnd), at, half, rnd, col, kind, yaw, tilt, top, topKind);
}

const BRICK = [0.1075, 0.0325, 0.051]; // half a brick's size: bricks do not scale
const MORTAR = [0.3, 0.29, 0.26];
// The lump a wall of class cls leaves, about `size` across, lying on the ground point `base` (sunk into it by
// the share `sink` of its height). colour(dark, of): the class's broken colour.
export function lumpOf(G, cls, base, size, rnd, colour, sink = 0.12) {
  const tilt = (rnd() - 0.5) * 0.3, r = rnd(), on = (h) => [base[0], base[1] + h * (1 - 2 * sink), base[2]];
  const [core, coat] = madeOf(cls);
  if (cls === 'wood') {
    const h = [size * (0.9 + rnd() * 1.6), 0.009 + rnd() * 0.012, 0.02 + rnd() * 0.05];
    slab(G, on(h[1]), h, rnd, colour(0.7 + rnd() * 0.5), KIND.wood, rnd() * 6.283, tilt);
  } else if ((cls === 'brick' && r < 0.8) || (cls === 'render' && r < 0.55)) {
    const whole = rnd() < 0.55, h = [BRICK[0] * (whole ? 1 : 0.35 + rnd() * 0.4), BRICK[1], BRICK[2]];
    slab(G, on(h[1]), h, rnd, colour(0.75 + rnd() * 0.45, 'brick'), KIND.lump, rnd() * 6.283, tilt, rnd() < 0.5 ? shade(MORTAR, 0.8 + rnd() * 0.3) : null);
  } else if (r > 0.72) {
    // a flat piece of the wall, its own face (paint, plaster, tile) up on half of them
    const h = [size * (0.7 + rnd() * 0.6), size * (0.1 + rnd() * 0.1), size * (0.5 + rnd() * 0.5)];
    plate(G, on(h[1]), h, rnd, colour(0.72 + rnd() * 0.4), KIND.lump, rnd() * 6.283, tilt, coat >= 0 && rnd() < 0.6 ? colour(0.85 + rnd() * 0.3, 'coat') : null, KIND.coat);
  } else {
    const h = [size * (0.5 + rnd() * 0.5), size * (0.3 + rnd() * 0.3), size * (0.4 + rnd() * 0.5)];
    rock(G, on(h[1] * 0.8), h, rnd, colour(0.72 + rnd() * 0.45), core === KIND.concrete ? KIND.concrete : KIND.lump, rnd() * 6.283, tilt);
  }
}
// what a wall of class cls throws: [kind (0 an angular piece, 1 a brick or board, 2 a flat plate), half sizes,
// colour key] for a chunk about `size` across
export function chunkOf(cls, size, rnd) {
  const r = rnd();
  if (cls === 'wood') return [1, [size * (1 + rnd() * 1.8), 0.01 + rnd() * 0.012, 0.025 + rnd() * 0.05], null];
  if ((cls === 'brick' && r < 0.75) || (cls === 'render' && r < 0.5)) return [1, [BRICK[0] * (rnd() < 0.5 ? 1 : 0.35 + rnd() * 0.4), BRICK[1], BRICK[2]], 'brick'];
  if (r > 0.74) return [2, [size * (0.8 + rnd() * 0.8), size * (0.09 + rnd() * 0.1), size * (0.55 + rnd() * 0.6)], cls === 'render' || cls === 'concrete' || cls === 'tile' ? 'coat' : null];
  return [0, [size * (0.5 + rnd() * 0.5), size * (0.3 + rnd() * 0.3), size * (0.4 + rnd() * 0.5)], null];
}

// The broken section round one hole. ring: its outline ([u, v], counter-clockwise, src/struct_math.js
// holeShape). o: { at(u, v, d) -> [x, y, z], L, H (the face), v0, flat (a floor threshold at v0: no lining
// along it), w0, w1 (where the wall's two faces are drawn along its thin axis), cls, rnd, colour(dark, of) }.
export function lining(G, ring, o) {
  const { at, L, H, w0, w1, cls, rnd, colour } = o, n = ring.length, e = 1e-3, T = w1 - w0;
  const [core, coat] = madeOf(cls), L0 = S.lining;
  const lo = o.flat ? o.v0 : 0, cl = (p) => [Math.max(0, Math.min(L, p[0])), Math.max(lo, Math.min(H, p[1]))];
  const R = ring.map(cl), N = ring.map((p, i) => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv) || 1;
    return [dv / l, -du / l]; // out of the hole, in the wall's plane
  });
  // an edge along the face's own edge or along a floor threshold has no section
  const bare = (i) => { const a = R[i], b = R[(i + 1) % n]; return [[0, 0], [0, L], [1, H], [1, lo]].some(([k, lim]) => Math.abs(a[k] - lim) < e && Math.abs(b[k] - lim) < e) || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.004; };
  const skin = Math.min(L0.coat, T * 0.2), thin = T < L0.thin;
  // rows from face to face: [depth, how far the section bulges into the opening there, kind]
  const rows = thin ? [[w0, 0, coat], [(w0 + w1) / 2, 1, core], [w1, 0, coat]]
    : [[w0, 0, coat], [w0 + skin, 0.15, coat], [w0 + skin, 0.15, core], [w0 + T * 0.34, 1, core], [w0 + T * 0.66, 1, core], [w1 - skin, 0.15, core], [w1 - skin, 0.15, coat], [w1, 0, coat]];
  // one point per row and ring corner; each stretch of the outline gets its own vertices (a hard arris between
  // one broken face and the next, smooth from face to face of the wall)
  const pts = rows.map(([d, bulge, kind]) => R.map((p, i) => {
    const step = core === KIND.brick ? Math.round(rnd() * 2) / 2 : rnd(); // bricks stand in or out by the half
    const b = bulge * (L0.bulge[0] + (L0.bulge[1] - L0.bulge[0]) * step), q = [p[0] - N[i][0] * b, p[1] - N[i][1] * b];
    const depth = bulge >= 1 ? d + (rnd() - 0.5) * T * 0.12 : d, kd = kind < 0 ? core : kind;
    const dark = (kd === KIND.coat ? 1 : 0.8 + 0.2 * bulge) * (0.9 + rnd() * 0.2);
    return [at(Math.max(0, Math.min(L, q[0])), Math.max(lo, Math.min(H, q[1])), depth), colour(dark, kd === KIND.coat ? 'coat' : null), kd];
  }));
  for (let i = 0; i < n; i++) {
    if (bare(i)) continue;
    const j = (i + 1) % n, col = rows.map((r, k) => [vert(G, ...pts[k][i]), vert(G, ...pts[k][j])]);
    for (let k = 0; k + 1 < rows.length; k++) {
      if (rows[k][0] === rows[k + 1][0] && rows[k][2] !== rows[k + 1][2]) continue; // the seam between coat and core
      const a = col[k][0], b = col[k][1], c = col[k + 1][1], d = col[k + 1][0];
      if ((i + k) & 1) G.idx.push(a, b, c, a, c, d); else G.idx.push(a, b, d, b, c, d);
    }
  }
  // the coat knocked off round the outline on both faces: the core shows in a band of uneven width
  if (coat >= 0 || core === KIND.brick) for (const [d, sgn] of [[w0, -1], [w1, 1]]) {
    // (wide where a sheet of it came away, narrow where it held: a slow wander, a little roughness on it)
    const ph = rnd() * 6.283, ph2 = rnd() * 6.283, k2 = 2 + Math.floor(rnd() * 2);
    const raw = R.map((p, i) => { const a = i / n * 6.283, wv = 0.5 + 0.32 * Math.sin(a + ph) + 0.18 * Math.sin(a * k2 + ph2); return rnd() < L0.spallGap ? 0 : L0.spall[0] + (L0.spall[1] - L0.spall[0]) * Math.max(0, wv) * (0.75 + 0.5 * rnd()) * (coat >= 0 ? 1 : 0.3); });
    const inner = [], outer = [], Q = [];
    for (let i = 0; i < n; i++) {
      const s = (raw[(i + n - 1) % n] + 2 * raw[i] + raw[(i + 1) % n]) / 4, p = R[i];
      const q = [Math.max(0, Math.min(L, p[0] + N[i][0] * s)), Math.max(lo, Math.min(H, p[1] + N[i][1] * s))];
      const c = colour(0.85 + rnd() * 0.2);
      inner.push(vert(G, at(p[0], p[1], d + sgn * L0.lift), c, core)); outer.push(vert(G, at(q[0], q[1], d + sgn * L0.lift), c, core)); Q.push(q);
    }
    // (a triangle squeezed flat against the face's edge is left out)
    const area = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
    for (let i = 0; i < n; i++) {
      if (bare(i)) continue;
      const j = (i + 1) % n;
      if (area(R[i], R[j], Q[j]) > 1e-6) G.idx.push(inner[i], inner[j], outer[j]);
      if (area(R[i], Q[j], Q[i]) > 1e-6) G.idx.push(inner[i], outer[j], outer[i]);
    }
  }
  const free = R.map((p, i) => i).filter((i) => !bare(i) && !bare((i + n - 1) % n));
  if (!free.length) return;
  const mid = [R.reduce((s, p) => s + p[0], 0) / n, R.reduce((s, p) => s + p[1], 0) / n, (w0 + w1) / 2];
  if (core === KIND.brick && !thin) {
    // bricks left hanging in the broken edge: half out of their course, a little askew
    const hang = Math.min(L0.hang, Math.floor(free.length / 3));
    for (let b = 0; b < hang; b++) {
      const i = free[Math.floor(rnd() * free.length)], p = R[i], inn = 0.01 + rnd() * 0.05, d = w0 + T * (0.25 + rnd() * 0.5);
      const h = [BRICK[0] * (rnd() < 0.6 ? 1 : 0.5), BRICK[1], BRICK[2]];
      if (p[1] < lo + 0.2 || p[1] > H - 0.2) continue; // (none on the floor or in the wall's top)
      slab(G, at(p[0] - N[i][0] * inn, Math.floor((p[1] - N[i][1] * inn) / 0.075) * 0.075 + BRICK[1], d), h, rnd, colour(0.8 + rnd() * 0.35, 'brick'), KIND.lump, (o.yaw || 0) + (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.35, rnd() < 0.6 ? shade(MORTAR, 0.8 + rnd() * 0.3) : null);
    }
  }
  if (core === KIND.concrete && !thin) {
    // reinforcing bars torn out of the section: two bent lengths of four-sided rod each
    const bars = L0.bars[0] + Math.floor(rnd() * (L0.bars[1] - L0.bars[0] + 1));
    for (let b = 0; b < bars; b++) {
      const i = free[Math.floor(rnd() * free.length)], p = R[i], d = w0 + T * (0.25 + rnd() * 0.5), l1 = 0.06 + rnd() * 0.16, l2 = 0.08 + rnd() * 0.2;
      const P0 = [p[0] + N[i][0] * 0.03, p[1] + N[i][1] * 0.03, d], P1 = [p[0] - N[i][0] * l1, p[1] - N[i][1] * l1, d + (rnd() - 0.5) * 0.05];
      const P2 = [P1[0] - N[i][0] * l2 * 0.5 + (rnd() - 0.5) * l2, P1[1] - N[i][1] * l2 * 0.5 - rnd() * l2 * 0.7, P1[2] + (rnd() - 0.5) * T * 0.9];
      rod(G, at(...P0), at(...P1), L0.bar, shade(L0.rust, 0.7 + rnd() * 0.6)); rod(G, at(...P1), at(...P2), L0.bar, shade(L0.rust, 0.7 + rnd() * 0.6));
      // a lump of the wall still on the bar
      if (rnd() < 0.5) { const sz = 0.035 + rnd() * 0.06; rock(G, at(...P2), [sz, sz * (0.6 + rnd() * 0.5), sz * (0.7 + rnd() * 0.5)], rnd, colour(0.75 + rnd() * 0.3), KIND.concrete); }
    }
  } else if (core === KIND.wood) {
    // splinters standing into the opening from the split boards
    const count = Math.min(L0.splinters, free.length);
    for (let s = 0; s < count; s++) {
      const i = free[Math.floor(rnd() * free.length)], p = R[i], len = 0.08 + rnd() * 0.3, d = w0 + T * rnd(), wd = 0.012 + rnd() * 0.03, up = p[1] > mid[1] ? -1 : 1;
      const c = colour(0.8 + rnd() * 0.5);
      facet(G, at(p[0] - wd, p[1], d), at(p[0] + wd, p[1], d), at(p[0] + (rnd() - 0.5) * 0.05, p[1] + up * len, d + (rnd() - 0.5) * 0.03), at(mid[0], mid[1], d - 9), c, KIND.wood);
    }
  }
}
// a four-sided rod from a to b
export function rod(G, a, b, r, col) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, up = Math.abs(d[1]) > 0.9 * l ? [1, 0, 0] : [0, 1, 0];
  const s = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], sl = Math.hypot(...s) || 1;
  const t = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]], tl = Math.hypot(...t) || 1;
  const ring = (p) => [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, y]) => vert(G, [p[0] + (s[0] / sl * x + t[0] / tl * y) * r, p[1] + (s[1] / sl * x + t[1] / tl * y) * r, p[2] + (s[2] / sl * x + t[2] / tl * y) * r], col, KIND.steel));
  const A = ring(a), B = ring(b);
  for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; G.idx.push(A[k], A[j], B[j], A[k], B[j], B[k]); }
}
