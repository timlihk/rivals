// The shapes of broken masonry, as plain arrays (pure: no THREE / DOM; tests in test/struct_geo.test.mjs).
//   soup()            an empty triangle soup { pos, col, kind, idx }: positions, linear colours, a material kind
//                     per vertex (KIND: the break shader draws brick courses, concrete with its stones, wood
//                     fibres, a paint or plaster coat from it: src/struct_mat.js) and triangle indices
//   rock / slab       one broken lump: a knocked-about 14-point solid / a box (a brick, a board, a slab)
//   lumpOf / chunkOf  the lying lump / the flying chunk a wall of a damage class breaks into (bricks, stones, boards)
//   lining            the broken section round a hole: the coat on both faces, the core between them bulging
//                     into the opening, the coat spalled off round the outline, bars and splinters
// Shared vertices give smooth shading (the lining), a vertex per corner gives hard facets (lumps).
import { STRUCT as S } from './config_struct.js';

export const KIND = { lump: 0, brick: 1, concrete: 2, wood: 3, steel: 4, coat: 5 };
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

// A broken stone: a cube's corners pulled in unevenly, its face middles pushed out, shaded smooth (shared
// vertices) so it reads as a worn lump, not as facets. half: [x, y, z] half sizes.
export function rock(G, at, half, rnd, col, kind = KIND.lump, yaw = rnd() * 6.283, tilt = (rnd() - 0.5) * 0.9) {
  const P = [];
  for (let k = 0; k < 8; k++) { const j = () => 0.5 + rnd() * 0.5; P.push(vert(G, place([(k & 1 ? 1 : -1) * j(), (k & 2 ? 1 : -1) * j(), (k & 4 ? 1 : -1) * j()], half, at, yaw, tilt), shade(col, 0.75 + rnd() * 0.4), kind)); }
  for (let a = 0; a < 3; a++) for (let s = 0; s < 2; s++) {
    const m = [(rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6];
    m[a] = (s ? 1 : -1) * (0.8 + rnd() * 0.45);
    const mid = vert(G, place(m, half, at, yaw, tilt), shade(col, 0.8 + rnd() * 0.35), kind), f = FACE(a, s);
    // wound outwards whichever way the face's corners run (s flips it)
    for (let k = 0; k < 4; k++) { const p = P[f[k]], q = P[f[(k + 1) % 4]]; if (s) G.idx.push(mid, p, q); else G.idx.push(mid, q, p); }
  }
}
// A box with hard edges (a brick, a board, a slab). top: the colour of its +y face when it differs (mortar, paint).
export function slab(G, at, half, rnd, col, kind = KIND.lump, yaw = rnd() * 6.283, tilt = (rnd() - 0.5) * 0.5, top = null) {
  const P = [];
  for (let k = 0; k < 8; k++) P.push(place([k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1], half, at, yaw, tilt));
  for (let a = 0; a < 3; a++) for (let s = 0; s < 2; s++) {
    const f = FACE(a, s), c = top && a === 1 && s ? top : shade(col, 0.8 + rnd() * 0.3);
    facet(G, P[f[0]], P[f[1]], P[f[2]], at, c, kind); facet(G, P[f[0]], P[f[2]], P[f[3]], at, c, kind);
  }
}

const BRICK = [0.1075, 0.0325, 0.051]; // half a brick's size: bricks do not scale
const MORTAR = [0.4, 0.38, 0.34];
// The lump a wall of class cls leaves, about `size` across, lying on the ground point `base` (sunk into it by
// the share `sink` of its height). colour(dark, of): the class's broken colour.
export function lumpOf(G, cls, base, size, rnd, colour, sink = 0.12) {
  const tilt = (rnd() - 0.5) * 0.3, r = rnd(), on = (h) => [base[0], base[1] + h * (1 - 2 * sink), base[2]];
  if (cls === 'wood') {
    const h = [size * (0.9 + rnd() * 1.6), 0.009 + rnd() * 0.012, 0.02 + rnd() * 0.05];
    slab(G, on(h[1]), h, rnd, colour(0.7 + rnd() * 0.5), KIND.lump, rnd() * 6.283, tilt);
  } else if ((cls === 'brick' && r < 0.8) || (cls === 'render' && r < 0.55)) {
    const whole = rnd() < 0.55, h = [BRICK[0] * (whole ? 1 : 0.35 + rnd() * 0.4), BRICK[1], BRICK[2]];
    slab(G, on(h[1]), h, rnd, colour(0.75 + rnd() * 0.45, 'brick'), KIND.lump, rnd() * 6.283, tilt, rnd() < 0.5 ? shade(MORTAR, 0.8 + rnd() * 0.3) : null);
  } else {
    // a stone, or (one in four) a flat piece of the wall's coat or of a slab
    const h = r > 0.75 ? [size * (0.6 + rnd() * 0.5), size * (0.1 + rnd() * 0.1), size * (0.45 + rnd() * 0.5)] : [size * (0.5 + rnd() * 0.5), size * (0.28 + rnd() * 0.3), size * (0.4 + rnd() * 0.5)];
    rock(G, on(h[1] * 0.8), h, rnd, colour(0.72 + rnd() * 0.45, cls === 'render' && r > 0.75 ? 'coat' : null), KIND.lump, rnd() * 6.283, tilt);
  }
}
// what a wall of class cls throws: [kind (0 stone, 1 slab), half sizes, colour key] for a chunk about `size` across
export function chunkOf(cls, size, rnd) {
  const r = rnd();
  if (cls === 'wood') return [1, [size * (1 + rnd() * 1.8), 0.01 + rnd() * 0.012, 0.025 + rnd() * 0.05], null];
  if ((cls === 'brick' && r < 0.75) || (cls === 'render' && r < 0.5)) return [1, [BRICK[0] * (rnd() < 0.5 ? 1 : 0.35 + rnd() * 0.4), BRICK[1], BRICK[2]], 'brick'];
  if (r > 0.8) return [1, [size * (0.7 + rnd() * 0.6), size * (0.08 + rnd() * 0.08), size * (0.5 + rnd() * 0.5)], cls === 'render' || cls === 'concrete' || cls === 'tile' ? 'coat' : null];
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
    const raw = R.map(() => (rnd() < L0.spallGap ? 0 : L0.spall[0] + (L0.spall[1] - L0.spall[0]) * rnd()));
    const inner = [], outer = [];
    for (let i = 0; i < n; i++) {
      const s = (raw[(i + n - 1) % n] + 2 * raw[i] + raw[(i + 1) % n]) / 4, p = R[i];
      const q = [Math.max(0, Math.min(L, p[0] + N[i][0] * s)), Math.max(lo, Math.min(H, p[1] + N[i][1] * s))];
      const c = colour(0.85 + rnd() * 0.2);
      inner.push(vert(G, at(p[0], p[1], d + sgn * L0.lift), c, core)); outer.push(vert(G, at(q[0], q[1], d + sgn * L0.lift), c, core));
    }
    for (let i = 0; i < n; i++) { if (bare(i)) continue; const j = (i + 1) % n; G.idx.push(inner[i], inner[j], outer[j], inner[i], outer[j], outer[i]); }
  }
  const free = R.map((p, i) => i).filter((i) => !bare(i) && !bare((i + n - 1) % n));
  if (!free.length) return;
  const mid = [R.reduce((s, p) => s + p[0], 0) / n, R.reduce((s, p) => s + p[1], 0) / n, (w0 + w1) / 2];
  if (core === KIND.concrete && !thin) {
    // reinforcing bars torn out of the section: two bent lengths of four-sided rod each
    const bars = L0.bars[0] + Math.floor(rnd() * (L0.bars[1] - L0.bars[0] + 1));
    for (let b = 0; b < bars; b++) {
      const i = free[Math.floor(rnd() * free.length)], p = R[i], d = w0 + T * (0.25 + rnd() * 0.5), l1 = 0.06 + rnd() * 0.16, l2 = 0.08 + rnd() * 0.2;
      const P0 = [p[0] + N[i][0] * 0.03, p[1] + N[i][1] * 0.03, d], P1 = [p[0] - N[i][0] * l1, p[1] - N[i][1] * l1, d + (rnd() - 0.5) * 0.05];
      const P2 = [P1[0] - N[i][0] * l2 * 0.5 + (rnd() - 0.5) * l2, P1[1] - N[i][1] * l2 * 0.5 - rnd() * l2 * 0.7, P1[2] + (rnd() - 0.5) * T * 0.9];
      rod(G, at(...P0), at(...P1), L0.bar, shade(L0.rust, 0.7 + rnd() * 0.6)); rod(G, at(...P1), at(...P2), L0.bar, shade(L0.rust, 0.7 + rnd() * 0.6));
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
function rod(G, a, b, r, col) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, up = Math.abs(d[1]) > 0.9 * l ? [1, 0, 0] : [0, 1, 0];
  const s = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], sl = Math.hypot(...s) || 1;
  const t = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]], tl = Math.hypot(...t) || 1;
  const ring = (p) => [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, y]) => vert(G, [p[0] + (s[0] / sl * x + t[0] / tl * y) * r, p[1] + (s[1] / sl * x + t[1] / tl * y) * r, p[2] + (s[2] / sl * x + t[2] / tl * y) * r], col, KIND.steel));
  const A = ring(a), B = ring(b);
  for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; G.idx.push(A[k], A[j], B[j], A[k], B[j], B[k]); }
}
