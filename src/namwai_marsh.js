// The flats north of Nam Wai Road, between the village fence and the bay: what grows on them. The ground
// shader (src/namwai_surface.js `far`) draws the marsh itself (reed drifts, wet hollows, pools); this stands
// plants in it, because from the road the flats are seen edge on and a flat sheet shows none of that: beds of
// reed and sedge that thin out with distance, bushes on the drier ground, and scrub with young trees on the rise
// to the north-east. Everything joins the map's own vegetation batches (src/namwai_flora.js): no new draw
// calls and no colliders (nothing here can be reached).
import { rng, distToPolyline } from './namwai_geo.js';
import { NW_BOUNDS as B } from './namwai_config.js';
import { floraOf } from './namwai_flora.js';

export const MARSH = Object.freeze({
  seed: 4127,
  x: [-190, 84], z: [-132, B.minZ - 1.8],   // the part of the surroundings that is planted
  wet: [0.22, 3.1],        // ground heights (m above the tide) that are marsh
  dry: 2.0,                // ground above this carries scrub and young trees
  reeds: 2100,             // tries for reed clumps
  beds: 520,               // tries for the wide far beds
  bushes: 220,             // tries for bushes on the marsh
  rise: { step: 3.4, reach: 84, share: 0.8, slope: 1.3 },   // the drier rise: grid step, how far behind the fence, share planted at the fence
  slope: 0.5,              // m of rise over 0.8 m (both ways added) that reeds stand on; scrub takes rise.slope
  road: 4.5,               // m kept clear of the mapped roads
  house: 8,                // m kept clear of the far houses
  pool: 0.554,             // the shader's water line in its pool field (src/namwai_surface.js `far`)
  poolY: 1.8,              // m: no standing water on ground above this
  tablet: 0.4,             // share of the tries kept on the tablet and low tiers
});

const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
// Smooth value noise over cells of `c` metres: where the reed drifts stand.
export function drift(x, z, c) {
  const gx = x / c, gz = z / c, ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  return (hash(ix, iz) * (1 - ux) + hash(ix + 1, iz) * ux) * (1 - uz) + (hash(ix, iz + 1) * (1 - ux) + hash(ix + 1, iz + 1) * ux) * uz;
}

// The ground shader's noise (src/surface_weathering.js ph / pn / pf) in single precision, so that plants can
// stand where the shader draws the marsh's water and not in the middle of it.
const f = Math.fround, fr = (v) => f(v - Math.floor(v));
function ph(x, y) {
  let ax = fr(f(f(x) * f(0.1031))), ay = fr(f(f(y) * f(0.11369))), az = fr(f(f(x) * f(0.13787)));
  const d = f(f(f(ax * f(ay + f(19.19))) + f(ay * f(az + f(19.19)))) + f(az * f(ax + f(19.19))));
  ax = f(ax + d); ay = f(ay + d); az = f(az + d);
  return fr(f(f(ax + ay) * az));
}
function pn(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = ph(ix, iy), b = ph(ix + 1, iy), c = ph(ix, iy + 1), d = ph(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy * (1 - ux) + (d - b) * ux * uy;
}
const pf = (x, y) => 0.56 * pn(x, y) + 0.28 * pn(x * 2.1 + 8, y * 2.1 + 8) + 0.16 * pn(x * 4.23 - 13, y * 4.23 - 13);
// The shader's pool field at a point (its `pv` without the metre-scale ripple): water above MARSH.pool.
export function marshPool(x, z) {
  const mx = x * 0.030, mz = z * 0.074;
  return pf(mx + 11, mz + 3) * 0.62 + pf(mx * 3.1 + 5, mz * 3.1 + 17) * 0.38;
}

// Where things may stand: { y, wet, low } or null. steep: the most the ground may rise over 0.8 m, both ways added.
// H: the surroundings' surface height; L: the village layout.
export function marshSpot(L, H, x, z, steep = MARSH.slope) {
  const y = H(x, z);
  if (!(y > MARSH.wet[0])) return null;
  if (Math.abs(H(x + 0.8, z) - y) + Math.abs(H(x, z + 0.8) - y) > steep) return null;
  if (L.backdrop && L.backdrop.some((h) => Math.abs(h.cx - x) < MARSH.house && Math.abs(h.cz - z) < MARSH.house)) return null;
  if (L.data && L.data.roads.some((r) => distToPolyline(r.pts, x, z) < MARSH.road + r.width / 2)) return null;
  return { y, wet: y < MARSH.wet[1], low: y < MARSH.dry };
}

// L: the village layout (with L.surfaceY from the backdrop). share: 1 on the desktop tiers. -> counts
export function plantMarsh(L, share = 1) {
  const H = L.surfaceY, F = floraOf(L), rnd = rng(MARSH.seed), out = { reeds: 0, beds: 0, bushes: 0, trees: 0 };
  if (!H) return out;
  const [x0, x1] = MARSH.x, [z0, z1] = MARSH.z, depth = z1 - z0;
  const place = (near) => { const t = rnd(); return [x0 + rnd() * (x1 - x0), z1 - depth * (near ? t * t : t)]; };
  // reed and sedge clumps: thick by the fence, in drifts, thinning with distance
  for (let i = 0; i < MARSH.reeds * share; i++) {
    const [x, z] = place(true), r = rnd(), r2 = rnd(), s = marshSpot(L, H, x, z);
    if (!s) continue;
    // reeds crowd the water's edge and stand in its shallows; the middle of a pool stays open
    const pv = s.y < MARSH.poolY ? marshPool(x, z) : 0, shore = pv > MARSH.pool - 0.05 && pv < MARSH.pool + 0.012;
    if (pv > MARSH.pool + 0.012 && r2 > 0.12) continue;
    const d = drift(x, z, 13) * 0.7 + drift(x + 31, z - 7, 4.5) * 0.3;
    if (!shore && d < (s.wet ? 0.44 : 0.56)) continue;
    const tall = s.wet && (shore || d > 0.58), sp = tall ? (r2 < 0.75 ? 2 : 1) : r2 < 0.5 ? 1 : r2 < 0.8 ? 2 : 3;
    const h = tall ? 1.05 + r * 0.95 : 0.5 + r * 0.55;
    F.grass(x, s.y, z, h, tall ? 0.7 + r2 * 0.7 : 0.7 + r2 * 0.5, rnd, tall ? 1.05 + 0.3 * r2 : 0.9, sp, 2);
    out.reeds++;
  }
  // far beds: one wide pair of cards stands for a bed of reed, where single clumps would be a pixel wide
  for (let i = 0; i < MARSH.beds * share; i++) {
    const [x, z] = place(false), r = rnd(), s = marshSpot(L, H, x, z);
    if (!s || !s.wet || z > z1 - 16 || drift(x, z, 22) < 0.42) continue;
    F.grass(x, s.y, z, 1.2 + r * 0.8, 2.6 + r * 1.6, rnd, 1.15 + 0.25 * r, 2, 2);
    out.beds++;
  }
  // bushes on the marsh's drier spots
  for (let i = 0; i < MARSH.bushes * share; i++) {
    const [x, z] = place(false), s = marshSpot(L, H, x, z);
    if (!s || !s.wet || drift(x - 9, z + 40, 17) < 0.6) continue;
    F.shrub(x, s.y - 0.1, z, 0.7 + rnd() * 0.9, rnd, 0.8 + 0.3 * rnd());
    out.bushes++;
  }
  // the drier rise to the north-east: scrub, rank grass and young trees, thick by the fence and thinning behind
  const trunk = F.trunks(0.1), crown = F.crowns('broad', rng(MARSH.seed + 3), 0.95, 1.1), R = MARSH.rise;
  for (let z = z1 - 0.6; z > z1 - R.reach; z -= R.step) for (let x = x0; x < x1; x += R.step) {
    const px = x + (rnd() - 0.5) * R.step, pz = z + (rnd() - 0.5) * R.step, r = rnd(), pick = rnd(), size = rnd();
    const s = marshSpot(L, H, px, pz, R.slope);
    if (!s || s.low || r > (R.share * (1 - 0.75 * (z1 - pz) / R.reach)) * share) continue;
    if (pick < 0.24 && pz < z1 - 4) {
      const h = 2.0 + size * 1.7, rr = 1.6 + size * 1.5;
      trunk.put(null, 0.8, h + 0.35, 0.8, 0, px, s.y + (h - 0.35) / 2, pz);
      crown.put(null, rr * 1.15, rr * 0.85, rr * 1.15, pick * 40, px, s.y + h + rr * 0.3, pz);
      out.trees++;
    } else if (pick < 0.66) {
      F.shrub(px, s.y - 0.1, pz, 0.7 + size * 0.9, rnd, 0.8 + 0.3 * rnd());
      out.bushes++;
    } else {
      F.grass(px, s.y, pz, 0.6 + size * 0.7, 0.9 + size * 0.6, rnd, 0.95, pick < 0.85 ? 1 : 2, 2);
      out.reeds++;
    }
  }
  return out;
}
