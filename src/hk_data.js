// Decoded OpenStreetMap data for the Hong Kong Central map (assets/maps/hk_central/central_data.js, made by
// tools/hk-map-build.mjs) plus the two helpers only Central needs: rectangle subtraction for the walkway
// level, and street name splitting. The polygon and polyline helpers it shares with the Nam Wai village
// (src/namwai_geo.js) live in src/map_geo.js and are re-exported here for the city, façade, street, square
// and park builders that already import this module. No THREE / DOM.
// Map data © OpenStreetMap contributors (ODbL).
import { HK_META, HK_ROAD_CLASSES, HK_POINT_KINDS, HK_TREES, HK_SURFACES, HK_BARRIERS, HK_BARRIER_MATS, HK_NAMES, HK_LOOKS, HK_IDS, HK_B, HK_R, HK_F, HK_T, HK_A, HK_P, HK_W } from '../assets/maps/hk_central/central_data.js';

export {
  extent, pointInPoly, polyArea, centroid, overlaps, isConvex, rectCover,
  polyLength, samplePolyline, offsetPolyline, clipPolylineInside,
} from './map_geo.js';

export { HK_META };
const DM = 0.1; // data unit (decimetre) in metres
const pairs = (a, from) => { const out = []; for (let i = from; i + 1 < a.length; i += 2) out.push([a[i] * DM, a[i + 1] * DM]); return out; };

// Building flags (see the data module header).
export const BF = { part: 1, assumed: 2, roof: 4, lowRise: 8, civic: 16, glass: 32, masonry: 64, podium: 128 };

// One appearance row per distinct tag combination (see the data module header).
const lookRow = (r) => ({
  type: r[0], colour: r[1] >= 0 ? r[1] : null, material: r[2], roofShape: r[3], roofColour: r[4] >= 0 ? r[4] : null, roofMaterial: r[5],
  roofH: r[6] >= 0 ? r[6] * DM : null, roofDir: r[7] >= 0 ? r[7] : null, year: r[8] >= 0 ? r[8] : null,
  levels: r[9] >= 0 ? r[9] : null, roofLevels: r[10] >= 0 ? r[10] : null, architecture: r[11], use: r[12], roofOrientation: r[13],
});

let cache = null;
export function hkData() {
  if (cache) return cache;
  cache = {
    buildings: HK_B.map((b, i) => ({ id: i, osm: HK_IDS[i], h: b[0] * DM, min: b[1] * DM, flags: b[2], look: lookRow(HK_LOOKS[b[3]]), pts: pairs(b, 4) })),
    roads: HK_R.map((r) => ({ cls: HK_ROAD_CLASSES[r[0]], width: r[1] * DM, bridge: !!(r[2] & 1), oneway: !!(r[2] & 2), lit: !!(r[2] & 4), name: HK_NAMES[r[3]] || '', layer: r[4], lanes: r[5], surface: HK_SURFACES[r[6]] || '', pts: pairs(r, 7) })),
    footways: HK_F.map((f) => ({ elevated: !!(f[0] & 1), covered: !!(f[0] & 2), steps: !!(f[0] & 4), layer: f[1], name: HK_NAMES[f[2]] || '', stepCount: f[3], pts: pairs(f, 4) })),
    tram: HK_T.map((t) => pairs(t, 0)),
    areas: HK_A.map((a) => ({ kind: ['green', 'water', 'plaza'][a[0]], pts: pairs(a, 1) })),
    barriers: HK_W.map((w) => ({ kind: HK_BARRIERS[w[0]], height: w[1] >= 0 ? w[1] * DM : null, material: HK_BARRIER_MATS[w[2]] || '', pts: pairs(w, 3) })),
    points: [],
  };
  for (let i = 0; i + 3 < HK_P.length; i += 4) {
    const kind = HK_POINT_KINDS[HK_P[i]], extra = HK_P[i + 3];
    cache.points.push({ kind, x: HK_P[i + 1] * DM, z: HK_P[i + 2] * DM, extra: kind === 'tree' ? HK_TREES[extra] : extra });
  }
  return cache;
}

// "德輔道中 Des Voeux Road Central" -> { zh: '德輔道中', en: 'Des Voeux Road Central' }
export function splitName(name) {
  const m = /^([^A-Za-z]*?)\s*([A-Za-z].*)$/.exec(name || '');
  return m ? { zh: m[1].trim(), en: m[2].trim() } : { zh: (name || '').trim(), en: '' };
}

// ---------------------------------------------------------------- rectangles
// Rectangle minus a hole, both [x0, z0, x1, z1] -> up to four rectangles.
export function subtractRect(r, h) {
  if (h[0] >= r[2] || h[2] <= r[0] || h[1] >= r[3] || h[3] <= r[1]) return [r];
  const out = [], cx0 = Math.max(r[0], h[0]), cx1 = Math.min(r[2], h[2]);
  if (h[1] > r[1]) out.push([r[0], r[1], r[2], h[1]]);
  if (h[3] < r[3]) out.push([r[0], h[3], r[2], r[3]]);
  const zA = Math.max(r[1], h[1]), zB = Math.min(r[3], h[3]);
  if (cx0 > r[0]) out.push([r[0], zA, cx0, zB]);
  if (cx1 < r[2]) out.push([cx1, zA, r[2], zB]);
  return out.filter((q) => q[2] - q[0] > 1e-6 && q[3] - q[1] > 1e-6);
}
export function subtractAll(rects, holes) {
  let cur = rects;
  for (const h of holes) cur = cur.flatMap((r) => subtractRect(r, h));
  return cur;
}
