// Pure data and geometry helpers for the Nam Wai village map (no THREE / DOM): the decoded OpenStreetMap
// data in metres in the map frame, the elevation model, polygon tests, the minimum-area oriented box of a
// footprint, the axis-aligned rectangle cover used for colliders, and polyline sampling.
// Deliberately separate from src/hk_data.js: importing that would pull the Hong Kong Central data into the
// bundle for a handful of shared helpers.
import { NW_META, NW_TYPES, NW_ROAD_CLASSES, NW_AREA_KINDS, NW_POINT_KINDS, NW_WATER_KINDS, NW_BARRIER_KINDS,
  NW_TREE_GENERA, NW_TREE_SPECIES, NW_TREE_DENOTATION, NW_NAMES, NW_B, NW_BT, NW_BP, NW_R, NW_F, NW_W, NW_A, NW_C, NW_BAR, NW_P, NW_T, NW_H } from '../assets/maps/hk_namwai/namwai_data.js';

import { pointInPoly } from './map_geo.js';

export {
  extent, pointInPoly, polyArea, centroid, overlaps, isConvex, rectCover,
  polyLength, samplePolyline, offsetPolyline, clipPolyline,
} from './map_geo.js';

export { NW_META };
const DM = 0.1; // data unit (decimetre) in metres
const pairs = (a, from) => { const out = []; for (let i = from; i + 1 < a.length; i += 2) out.push([a[i] * DM, a[i + 1] * DM]); return out; };

// Decoded map data (cached): all coordinates in metres in the map frame.
let cache = null;
export function namwaiData() {
  if (cache) return cache;
  const tags = new Map(NW_BT);
  cache = {
    buildings: NW_B.map((b, i) => ({ id: i, flags: b[0], type: NW_TYPES[b[1]], osm: b[2], tags: tags.get(i) || {}, pts: pairs(b, 3) })),
    parts: NW_BP.map((p) => ({ height: p[0] * DM, minHeight: p[1] * DM, levels: p[2], roofShape: p[3], pts: pairs(p, 4) })),
    roads: NW_R.map((r) => ({ cls: NW_ROAD_CLASSES[r[0]], width: r[1] * DM, bridge: !!(r[2] & 1), oneway: !!(r[2] & 2), passing: !!(r[2] & 4), name: r[3] >= 0 ? NW_NAMES[r[3]] : '', pts: pairs(r, 4) })),
    footways: NW_F.map((f) => ({ steps: !!(f[0] & 1), bridge: !!(f[0] & 2), sidewalk: !!(f[0] & 4), crossing: !!(f[0] & 8), stepCount: f[1], pts: pairs(f, 2) })),
    waterways: NW_W.map((w) => ({ kind: NW_WATER_KINDS[w[0]], culvert: !!(w[1] & 1), pts: pairs(w, 2) })),
    areas: NW_A.map((a) => ({ kind: NW_AREA_KINDS[a[0]], pts: pairs(a, 1) })),
    coast: NW_C.map((c) => pairs(c, 0)),
    barriers: NW_BAR.map((b) => ({ kind: NW_BARRIER_KINDS[b[0]], height: b[1] * DM, material: b[2], pts: pairs(b, 3) })),
    trees: NW_T.map((t) => ({ x: t[0] * DM, z: t[1] * DM, height: t[2] * DM, circumference: t[3] * DM, genus: t[4] >= 0 ? NW_TREE_GENERA[t[4]] : '', species: t[5] >= 0 ? NW_TREE_SPECIES[t[5]] : '', denotation: t[6] >= 0 ? NW_TREE_DENOTATION[t[6]] : '' })),
    points: [],
  };
  for (let i = 0; i + 3 < NW_P.length; i += 4) cache.points.push({ kind: NW_POINT_KINDS[NW_P[i]], x: NW_P[i + 1] * DM, z: NW_P[i + 2] * DM, ele: NW_P[i + 3] * DM });
  return cache;
}

// ---------------------------------------------------------------- elevation
// The 30 m SRTM grid, bilinear. NW_META.groundBase (the lowest ground of the play area, less a margin) is
// subtracted so that every walkable surface of the play area is above y = 0.
const EH = NW_H.slice(0, 5), EHS = NW_H.slice(5).map((v) => v * DM);
export const ELEV_BASE = NW_META.groundBase;
export const elevAt = (x, z) => {
  const fx = (x - EH[0] * DM) / (EH[2] * DM), fz = (z - EH[1] * DM) / (EH[2] * DM);
  const i = Math.max(0, Math.min(EH[3] - 2, Math.floor(fx))), j = Math.max(0, Math.min(EH[4] - 2, Math.floor(fz)));
  const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fz - j)), nx = EH[3];
  return (EHS[j * nx + i] * (1 - u) + EHS[j * nx + i + 1] * u) * (1 - v) + (EHS[(j + 1) * nx + i] * (1 - u) + (EHS[(j + 1) * nx + i + 1] * u)) * v;
};
export const groundAt = (x, z) => elevAt(x, z) - ELEV_BASE;

// Minimum-area oriented bounding box: the footprint's edges are tried as box directions.
// -> { cx, cz, hw, hd, ang } with hw along the box's own x axis, which is turned by ang from +x.
export function orientedBox(pts) {
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, bz - az);
    if (L < 0.5) continue;
    const c = (bx - ax) / L, s = (bz - az) / L;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of pts) {
      const u = x * c + z * s, v = -x * s + z * c;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, c, s, u0, u1, v0, v1 };
  }
  const { c, s, u0, u1, v0, v1 } = best, uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
  return { cx: uc * c - vc * s, cz: uc * s + vc * c, hw: (u1 - u0) / 2, hd: (v1 - v0) / 2, ang: Math.atan2(s, c) };
}

// Distance from a point to a polyline (m).
export function distToPolyline(pts, x, z) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) best = d;
  }
  return best;
}

// Distance from a point to a polygon outline (0 inside it).
export function distToPolygon(pts, x, z) {
  if (pointInPoly(pts, x, z)) return 0;
  return distToPolyline([...pts, pts[0]], x, z);
}

// Deterministic small generator (mulberry32) for the procedural choices that must be the same on both ends.
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A repeatable 0..1 value for (n, k): the one hash the house, dressing and look code share.
export const nwHash = (n, k) => { const s = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
