// Where the instanced subtropical woodland of The Peak stands: a dense ring right up to the play edges
// (the canopy reaches the railings), a sparser scatter over the north face (the canopy shader of the
// hillside carries the rest), and none in the tram gorge. Below the North Lookout trees stay under the
// railing so the view stays open.
import { peakHillY } from './peak_hill.js';
import { hash2 } from './peak_noise.js';
import { PEAK_WOODS as W, PEAK_HILL as H } from './peak_hill_config.js';

const PLAY = { x0: -104, x1: 104, z0: -60, z1: 74 };
const TREE_TOP = 8.2; // height of a unit-scale woodland prototype

function inPlay(x, z) {
  const z0 = x > -17 && x < 17 ? -72 : PLAY.z0;
  return x > PLAY.x0 - 1 && x < PLAY.x1 + 1 && z > z0 - 1 && z < PLAY.z1 + 1;
}
const inGorge = (x, z) => Math.abs(x - H.gorgeX) < 8.5 && z < -54;

function distOut(x, z) {
  const dx = Math.max(0, PLAY.x0 - x, x - PLAY.x1), dz = Math.max(0, PLAY.z0 - z, z - PLAY.z1);
  return Math.hypot(dx, dz);
}

// Tallest top (y) a tree may have at (x, z), or Infinity.
function topLimit(x, z) {
  if (z < -72 && Math.abs(x) < W.viewHalfW + (-72 - z) * 0.45) return W.viewTopY - (-72 - z) * 0.12;
  if (x > -58 && x < -14 && z < -54 && z > -66) return 14.5; // under the viaduct deck
  return Infinity;
}

function place(woodland, x, z, seed, sMin, sSpan, extraShare) {
  if (inPlay(x, z) || inGorge(x, z)) return;
  const d = distOut(x, z);
  if (d < W.edgeClear) return;
  const y = peakHillY(x, z);
  if (y < H.landY + 6) return;
  // near the edge only smaller trees, so crowns do not reach over the walkways
  let s = Math.min(sMin + hash2(seed, 3) * sSpan, 0.7 + d * 0.06);
  const lim = topLimit(x, z);
  if (y + TREE_TOP * s > lim) s = (lim - y) / TREE_TOP;
  if (s < 0.75) return;
  // each tree its own green: a few paler and yellower (new growth), most a deep evergreen
  const shade = 0.74 + 0.4 * hash2(seed, 5);
  const warm = hash2(seed, 13) < 0.2 ? 1.14 : 1;
  const extra = hash2(seed, 21) < extraShare;
  // far down the slopes the canopy shader carries the density: no extra trees there on any tier
  if (extra && Math.hypot(x, z) > W.extraDropR) return;
  // the tint is the tree's own leaf colour, near full strength: the crown's light and dark sides come from the
  // light on it (src/peak_foliage.js), not from a dark albedo
  woodland.add(x, y - 0.8, z, s, hash2(seed, 9) * 6.283, [shade * 0.9 * warm, shade, shade * 0.86], extra, d > W.lodOut);
}

export function plantWoods(woodland) {
  let id = 1;
  const R = W.ringReach, st = W.ringStep;
  for (let z = PLAY.z0 - R; z <= PLAY.z1 + R; z += st) {
    for (let x = PLAY.x0 - R; x <= PLAY.x1 + R; x += st) {
      const jx = x + (hash2(x, z) - 0.5) * st * 0.9, jz = z + (hash2(z, x) - 0.5) * st * 0.9;
      const d = distOut(jx, jz);
      if (d > R) continue;
      place(woodland, jx, jz, id++, 1.25, 1.1, d < 30 ? 0.25 : W.extraShare);
    }
  }
  const S = W.slopeStep;
  for (let z = PLAY.z0 - R; z > PLAY.z0 - W.slopeReach; z -= S) {
    for (let x = -520; x <= 520; x += S) {
      const jx = x + (hash2(x, z + 1) - 0.5) * S, jz = z + (hash2(z, x + 1) - 0.5) * S;
      place(woodland, jx, jz, id++, 1.6, 1.3, W.extraShare);
    }
  }
  return id - 1;
}

// Undergrowth in the strip the woodland leaves clear beside the walks and terraces: grass tufts and shrubs
// from 1 m outside the edge, saplings further out (none in the lookout's view cone or under the viaduct).
export function plantEdge(flora) {
  let k = 0;
  const put = (x, z, d) => {
    if (inPlay(x, z) || inGorge(x, z)) return;
    const y = peakHillY(x, z), h = hash2(x * 1.7, z * 2.3);
    k++;
    if (h < 0.5) flora.add('tuft', x, y - 0.05, z, 0.8 + h, k);
    else if (h < 0.86 || d < 3) flora.add('shrub', x, y + 0.1, z, 0.7 + 0.6 * hash2(z, x), k);
    else if (topLimit(x, z) === Infinity && topLimit(x, z - 14) === Infinity) flora.add('broad', x, y - 0.3, z, 0.42 + 0.2 * hash2(x, 7), k);
  };
  const D = [1.0, 2.3, 3.7], st = 1.8, j = (a, c) => (hash2(a, c) - 0.5) * 1.3;
  for (const d of D) {
    for (let x = PLAY.x0; x <= PLAY.x1; x += st) put(x + j(x, d), (Math.abs(x) < 17 ? -72 : PLAY.z0) - 1 - d - hash2(d, x), d);
    for (let z = -72; z < PLAY.z0; z += st) for (const sx of [-1, 1]) put(sx * (18 + d + hash2(z, d)), z + j(z, d), d);
    for (let z = PLAY.z0; z < 24; z += st) for (const sx of [-1, 1]) put(sx * (PLAY.x1 + 1 + d + hash2(z, sx)), z + j(z, d), d);
  }
  return k;
}
