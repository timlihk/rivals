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

// o.under: an understorey sapling (small, dark, never dropped for being small); o.tall: share of emergent trees
function place(woodland, x, z, seed, sMin, sSpan, extraShare, o = {}) {
  if (inPlay(x, z) || inGorge(x, z)) return;
  const d = distOut(x, z);
  if (d < W.edgeClear) return;
  const y = peakHillY(x, z);
  if (y < H.landY + 6) return;
  // near the edge only smaller trees, so crowns do not reach over the walkways
  let s = Math.min(sMin + hash2(seed, 3) * sSpan, 0.7 + d * 0.06);
  // a wood is not one height: a share of emergent trees stands well above the rest, and every tree has its own
  // proportions (tall and narrow to broad), so crowns overlap in depth instead of lining up as a field of bushes
  const emergent = !o.under && d > (z < PLAY.z0 ? W.viewKeep : 9) && hash2(seed, 31) < W.tallShare;
  let tall = o.under ? 0.8 + 0.5 * hash2(seed, 33) : (emergent ? W.tallBy[0] + W.tallBy[1] * hash2(seed, 37) : 0.92 + (z < PLAY.z0 && d < W.viewKeep ? 0.14 : 0.42) * hash2(seed, 33));
  const lim = topLimit(x, z);
  if (y + TREE_TOP * s * tall > lim) { tall = Math.min(tall, 1); s = Math.min(s, (lim - y) / TREE_TOP); }
  if (s < (o.under ? 0.3 : 0.75)) return;
  // each tree its own green: a few paler and yellower (new growth), most a deep evergreen; the understorey stands
  // in the shade of the trees over it (the only albedo-darkened foliage: nothing casts a shadow on it)
  const shade = (0.74 + 0.4 * hash2(seed, 5)) * (o.under ? W.underTone : 1);
  const warm = hash2(seed, 13) < 0.2 ? 1.14 : 1;
  const extra = !o.under && hash2(seed, 21) < extraShare;
  // far down the slopes the canopy shader carries the density: no extra trees there on any tier
  if (extra && Math.hypot(x, z) > W.extraDropR) return;
  // the tint is the tree's own leaf colour, near full strength: the crown's light and dark sides come from the
  // light on it (src/peak_foliage.js), not from a dark albedo
  // the first row behind the edge strip is built as real trees (trunk, limbs, leaf cards: src/peak_foliage.js
  // 'broad') where nothing limits their height: a photograph of a tree on three planes smears at arm's length
  const strip = () => woodland.add(x, y - 0.8, z, s, hash2(seed, 9) * 6.283, [shade * 0.9 * warm, shade, shade * 0.86], extra, d > W.lodOut || !!o.under, tall); // a sapling takes the light prototype at any distance
  if (!o.under && d < W.nearBuilt && lim === Infinity && woodland.near) { woodland.near.push({ x, y, z, d, sc: Math.min((TREE_TOP * s * tall - 2.2) / 4.7, z < PLAY.z0 ? W.nearNorthMax : 9), seed, strip }); return; }
  strip();
}

// woodland.near (optional array) receives the trees that may be built as real ones: { x, y, z, d, sc, seed, strip }
// where strip() places the scanned strip tree instead (plantNear decides).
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
  // the understorey: saplings and shrubs between the trunks of the near wood, where a player sees the floor
  for (let z = PLAY.z0 - W.underReach; z <= PLAY.z1 + W.underReach; z += W.underStep) {
    for (let x = PLAY.x0 - W.underReach; x <= PLAY.x1 + W.underReach; x += W.underStep) {
      const jx = x + (hash2(x + 3, z) - 0.5) * W.underStep, jz = z + (hash2(z + 3, x) - 0.5) * W.underStep;
      if (distOut(jx, jz) > W.underReach) continue;
      place(woodland, jx, jz, id++, 0.34, 0.3, 0, { under: true });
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

// The near row collected by plantWoods: the W.nearMax trees closest to the play edge become built trees with
// shrubs and grass at their feet (each is about 4,000 triangles, drawn again into the sun's shadow: 99 of them
// cost 3 ms a frame on High); the rest, and all of them on the tablet and low tiers, stay strip trees.
export const nearCount = (q = globalThis.__game?.qualityLevel) => (['high', 'ultra'].includes(q) ? W.nearMax : 0);
export function plantNear(flora, near, max = nearCount()) {
  const order = [...near].sort((a, b) => a.d - b.d);
  order.forEach((t, k) => {
    if (k >= max) { t.strip(); return; }
    const { x, y, z, seed } = t;
    flora.add('broad', x, y - 0.35, z, Math.max(0.7, Math.min(1.7, t.sc)), seed);
    for (let i = 0; i < 3; i++) {
      const a = hash2(seed, i) * 6.283, r = 0.7 + 1.3 * hash2(i, seed);
      const fx = x + Math.cos(a) * r, fz = z + Math.sin(a) * r;
      if (!inPlay(fx, fz)) flora.add(i ? 'tuft' : 'shrub', fx, peakHillY(fx, fz) - 0.05, fz, 0.6 + 0.5 * hash2(seed + i, 2), seed + i);
    }
  });
  return Math.min(max, near.length);
}
