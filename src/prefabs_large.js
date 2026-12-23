// Building blocks shared by the large maps: walls with door / window openings, solid stairs, stepped
// ramps (smooth to look at, small steps to walk on), sandbag walls, boulders and perimeter fences.
// Colliders are axis-aligned boxes like everywhere else; every helper adds the colliders it needs.
import { stairFlight } from './stair_motion.js';
import * as THREE from 'three';
import { boxGeo, place } from './geo.js';
import { makeRng } from './textures.js';
import { SURFACE } from './config_surface.js';

const DIRS = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
const STEP = { rise: 0.2, run: 0.28 }, RAMP_RISE = 0.15, RAMP_OVERLAP = 0.02;

// Box from (x0, y0, z0) to (x1, y1, z1): visual with world-continuous UVs plus a collider.
export function slab(b, mat, x0, y0, z0, x1, y1, z1, o = {}) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  if (w <= 0.001 || h <= 0.001 || d <= 0.001) return;
  b.box(mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, w, h, d, o);
}

// Straight wall along `axis` at the fixed coordinate `at`, running from a0 to a1, base y0, height h,
// thickness t. openings: [{ c: centre along the wall, w, y: bottom above the base, h }]. The solid
// piers, sills and lintels all collide (o.surface); o.frame adds a thin visual frame to each opening.
export function wallRun(b, mat, axis, at, a0, a1, y0, h, t, openings = [], o = {}) {
  const L = SURFACE.lightSeal, skirt = o.skirt || 0;
  const put = (s0, s1, yb, yt) => {
    if (axis === 'x') slab(b, mat, s0, yb, at - t / 2, s1, yt, at + t / 2, o);
    else slab(b, mat, at - t / 2, yb, s0, at + t / 2, yt, s1, o);
  };
  const putSkirt = (s0, s1) => {
    if (!skirt || s1 - s0 <= 0.01) return;
    const ti = Math.max(0.04, t - 2 * L.inset);
    if (axis === 'x') slab(b, mat, s0, y0 - skirt, at - ti / 2, s1, y0 + L.overlap, at + ti / 2, { collide: false, lightSkirt: true });
    else slab(b, mat, at - ti / 2, y0 - skirt, s0, at + ti / 2, y0 + L.overlap, s1, { collide: false, lightSkirt: true });
  };
  let cur = a0;
  for (const op of [...openings].sort((p, q) => p.c - q.c)) {
    const s0 = op.c - op.w / 2, s1 = op.c + op.w / 2;
    put(cur, s0, y0, y0 + h);
    putSkirt(cur, s0);
    if (op.y > 0) { put(s0, s1, y0, y0 + op.y); putSkirt(s0, s1); }
    if (op.y + op.h < h) put(s0, s1, y0 + op.y + op.h, y0 + h);
    if (o.frame) openingFrame(b, o.frame, axis, at, op, y0, t);
    cur = s1;
  }
  put(cur, a1, y0, y0 + h);
  putSkirt(cur, a1);
}

// The frame lines the reveal: its inner faces stand FRAME_PROUD m into the opening instead of in the same plane
// as the wall's reveal, soffit and sill, which made the two surfaces fight for the same depth (they flickered
// as the camera moved). Drawn only: the opening's colliders stay the wall's own.
const FRAME_PROUD = 0.008;
function openingFrame(b, mat, axis, at, op, y0, t) {
  const f = 0.07, e = FRAME_PROUD, d = t + 0.04, yb = y0 + op.y, yt = yb + op.h, ff = f + e, jb = op.y > 0 ? yb + e : yb;
  const jamb = (yt - e + jb) / 2, jh = yt - e - jb;
  const pieces = [[op.c, yt - e + ff / 2, op.w + 2 * f, ff], [op.c - op.w / 2 - f / 2 + e / 2, jamb, ff, jh], [op.c + op.w / 2 + f / 2 - e / 2, jamb, ff, jh]];
  if (op.y > 0) pieces.push([op.c, yb + e - ff / 2, op.w + 2 * f, ff]);
  for (const [c, y, len, hh] of pieces) {
    if (axis === 'x') b.box(mat, c, y, at, len, hh, d, { collide: false });
    else b.box(mat, at, y, c, d, hh, len, { collide: false });
  }
}

// Solid stairs climbing from y0 to y1 along `dir`, starting at (x, z) (centre of the bottom edge).
// Each step is a block down to y0, so there is nothing to fall through. Returns the far end {x, z}.
export function solidStairs(b, mat, x, z, y0, y1, dir, width, o = {}) {
  const [dx, dz] = DIRS[dir], n = Math.max(1, Math.round((y1 - y0) / (o.rise || STEP.rise))), rise = (y1 - y0) / n, run = o.run || STEP.run;
  const stair = stairFlight(x, z, y0, dx, dz, width, n, run, rise);
  for (let i = 0; i < n; i++) {
    const a = i * run, cx = x + dx * (a + run / 2), cz = z + dz * (a + run / 2), top = y0 + (i + 1) * rise;
    const w = dx ? run : width, d = dz ? run : width;
    slab(b, mat, cx - w / 2, y0, cz - d / 2, cx + w / 2, top, cz + d / 2, { surface: o.surface || 'concrete', c: 0.01, stair });
  }
  return { x: x + dx * n * run, z: z + dz * n * run };
}

// Ramp from y0 up to y1 over `len` m along `dir`, starting at (x, z) (centre of the low edge), `width`
// across. Drawn as a smooth wedge; it collides as RAMP_RISE-high steps whose tops straddle the slope, so
// feet stay within a few centimetres of the surface and the AI's grid sees an ordinary staircase.
export function ramp(b, mat, x, z, y0, y1, dir, width, len, o = {}) {
  const [dx, dz] = DIRS[dir], H = y1 - y0, n = Math.max(1, Math.ceil(H / RAMP_RISE)), run = len / n;
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(len, 0); s.lineTo(len, H); s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
  g.translate(0, 0, -width / 2);
  g.rotateY(-Math.atan2(dz, dx));
  g.translate(x, y0, z);
  b.add(mat, g);
  // steps overlap by RAMP_OVERLAP: with exactly touching boxes a nav cell centred on a step edge lies in
  // neither and the AI's grid got a hole there (a flight of steps was unreachable)
  for (let i = 0; i < n; i++) {
    const a0 = Math.max(0, i * run - RAMP_OVERLAP), a1 = (i + 1) * run + (i < n - 1 ? RAMP_OVERLAP : 0), top = y0 + (i + 0.5) * (H / n);
    const xa = x + dx * a0, xb = x + dx * a1, za = z + dz * a0, zb = z + dz * a1;
    const hw = width / 2;
    b.collider(Math.min(xa, xb) - (dx ? 0 : hw), y0 - 0.5, Math.min(za, zb) - (dz ? 0 : hw), Math.max(xa, xb) + (dx ? 0 : hw), top, Math.max(za, zb) + (dz ? 0 : hw), { surface: o.surface || 'stone' });
  }
}

// Sandbag wall: staggered rows of soft bags along x (or z), `h` high. Stops bullets.
export function sandbags(b, mat, x, z, len, axis = 'x', h = 1.05, o = {}) {
  const rows = Math.max(1, Math.round(h / 0.15)), bag = 0.56, rnd = makeRng(Math.round(Math.abs(x * 13 + z * 7)) + 5);
  const t = o.t || 0.62, y0 = o.y || 0;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * bag / 2, n = Math.floor((len - off) / bag);
    for (let i = 0; i < n; i++) {
      const a = -len / 2 + off + bag * (i + 0.5), y = y0 + r * (h / rows) + h / rows / 2;
      const g = boxGeo(bag - 0.03, h / rows + 0.02, t * (0.86 + rnd() * 0.1), 0.06);
      g.rotateY((rnd() - 0.5) * 0.12);
      if (axis === 'x') g.translate(x + a, y, z); else { g.rotateY(Math.PI / 2); g.translate(x, y, z + a); }
      b.add(mat, g);
    }
  }
  if (axis === 'x') b.collider(x - len / 2, y0, z - t / 2, x + len / 2, y0 + h, z + t / 2, { surface: 'sand' });
  else b.collider(x - t / 2, y0, z - len / 2, x + t / 2, y0 + h, z + len / 2, { surface: 'sand' });
}

// Weathered boulder: a jittered icosphere. The collider sits a little inside the rock so nobody hangs
// on thin air at its edges. y lifts the whole rock (it is sunk 15% into the ground).
// Averages the face normals of coincident vertices (non-indexed geometry keeps its uv seams).
function smoothNormals(g) {
  const pos = g.attributes.position, nor = g.attributes.normal, acc = new Map();
  const key = (i) => pos.getX(i).toFixed(4) + ',' + pos.getY(i).toFixed(4) + ',' + pos.getZ(i).toFixed(4);
  for (let i = 0; i < pos.count; i++) {
    const k = key(i), a = acc.get(k) || [0, 0, 0];
    a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); acc.set(k, a);
  }
  for (let i = 0; i < pos.count; i++) {
    const a = acc.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1;
    nor.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
}

export function boulder(b, mat, x, z, w, h, d, o = {}) {
  const rnd = makeRng(Math.round(Math.abs(x * 31 + z * 17)) + 11);
  const g = new THREE.IcosahedronGeometry(0.5, 1);
  const pos = g.attributes.position, cache = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = pos.getX(i).toFixed(3) + pos.getY(i).toFixed(3) + pos.getZ(i).toFixed(3);
    if (!cache.has(key)) cache.set(key, 0.82 + rnd() * 0.3);
    const k = cache.get(key);
    pos.setXYZ(i, pos.getX(i) * k * w, Math.max(pos.getY(i) * k, -0.35) * h, pos.getZ(i) * k * d);
  }
  g.computeVertexNormals();
  smoothNormals(g); // weathered rock, not cut facets
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w + d) * 1.5, uv.getY(i) * h * 1.5);
  const y = (o.y || 0) + h * 0.35;
  b.add(mat, place(g, x, y, z, rnd() * 6.28));
  if (o.collide !== false) {
    const k = 0.36;
    b.collider(x - w * k, o.y || 0, z - d * k, x + w * k, y + h * 0.4, z + d * k, { surface: 'stone' });
  }
}

// Chain-link style perimeter fence (visual posts, rails and a see-through mesh band), no collider:
// the map boundary keeps players in.
export function fence(b, M, x0, z0, x1, z1, h = 2.6, mesh = null) {
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = Math.max(1, Math.round(len / 3));
  for (let i = 0; i <= n; i++) {
    const a = -len / 2 + (len * i) / n;
    b.box(M.steel, alongX ? cx + a : cx, h / 2, alongX ? cz : cz + a, 0.08, h, 0.08, { collide: false });
  }
  for (const y of [0.15, h - 0.05]) b.box(M.steel, cx, y, cz, alongX ? len : 0.05, 0.05, alongX ? 0.05 : len, { collide: false });
  if (mesh) b.box(mesh, cx, h / 2, cz, alongX ? len : 0.01, h - 0.2, alongX ? 0.01 : len, { collide: false });
}
