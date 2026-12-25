// Ground of The Peak's terraces and the lower road's outer edge: tree pits with cast-iron grates
// and granite edging round the trees that stood straight on the paving, and a masonry toe wall with weep pipes
// where the south hillside rises out of the lower road's verge, with grass and shrubs on the verge. Drawn only;
// the toe wall and verge are behind the boundary collider (z >= 74.2), the pits are flush.
import { cylGeo, place } from './geo.js';
import { noCast } from './peak_far.js';
import { hash2 } from './peak_noise.js';
import { banyanRoots } from './peak_geo_litter.js';
import { catchFence } from './peak_catch_fence.js';
import { peakHillY } from './peak_hill.js';
import { PEAK_GEO as G } from './config_peak_geo.js';
import { PEAK_LEVELS as L } from './peak_config.js';

const NO = { collide: false };
const lite = () => ['tablet', 'low'].includes(globalThis.__game?.qualityLevel);

// Trees standing on the terraces and in the garden (src/peak_cover.js, src/peak_road.js): x, y, z.
export const PAVED_TREES = Object.freeze([
  [-98, L.plazaY, -28], [-98, L.plazaY, 4], [96, L.plazaY, -28], [96, L.plazaY, 6],
  [-100, L.upperRoadY, 19.5], [-76, L.upperRoadY, 19.5], [-60, L.upperRoadY, 19.5], [-100, L.upperRoadY, 34],
]);

// A 1.6 m square pit: granite edging, the grate (flush), the soil ring round the trunk.
export function treePit(b, P, x, y, z, seed) {
  const s = 1.6, band = noCast(P.paveBand), grate = P.ironCover;
  b.box(grate, x, y + 0.004, z, s - 0.16, 0.008, s - 0.16, NO);
  for (const [dx, dz, w, d] of [[0, -(s - 0.08) / 2, s, 0.16], [0, (s - 0.08) / 2, s, 0.16], [-(s - 0.08) / 2, 0, 0.16, s - 0.32], [(s - 0.08) / 2, 0, 0.16, s - 0.32]]) {
    b.box(band, x + dx, y + 0.012, z + dz, w, 0.024, d, { collide: false, c: lite() ? 0 : 0.006 });
  }
  b.add(noCast(P.soil), place(cylGeo(0.42, 0.42, 0.02, 12), x, y + 0.01, z));
  // short surface roots across the grate and over the edging (all round)
  // low collars that run under the grate, not stalks rising out of it (they read as dark spikes in shade)
  if (!lite()) banyanRoots(b, P, x, y - 0.02, z, seed, 0, Math.PI * 2 * 0.8, { rise: 0.07, len: 0.35, n: 5 });
}

// Masonry toe wall where the south hillside rises out of the lower road's verge (face at z = 77.6, behind the
// boundary collider at z = 74.2): built in stepped bays whose cope follows the slope behind.
export const TOE = Object.freeze({ x0: -104, x1: 84, z: 77.6, t: 0.5, bay: 11.75 });

export function toeBays() {
  const out = [];
  for (let x = TOE.x0; x < TOE.x1 - 0.01; x += TOE.bay) {
    // the cope sits a little above the slope 1.8 m behind the face, so the wall holds the bank up
    const x1 = Math.min(TOE.x1, x + TOE.bay), top = Math.max(1.6, peakHillY((x + x1) / 2, TOE.z + 1.8) + 0.35);
    out.push([x, x1, +top.toFixed(2)]);
  }
  return out;
}

function roadToeWall(b, P) {
  const zc = TOE.z + TOE.t / 2, band = noCast(P.paveBand), pipe = noCast(P.dark), geo = cylGeo(G.weepR, G.weepR, 0.1, 7, true);
  toeBays().forEach(([x0, x1, top], k) => {
    const w = x1 - x0 + 0.02, cx = (x0 + x1) / 2;
    b.box(P.masonry, cx, (top - 0.3) / 2, zc, w, top + 0.3, TOE.t, NO);
    b.box(band, cx, top + 0.06, zc - 0.03, w + 0.04, 0.12, TOE.t + 0.1, { collide: false, c: lite() ? 0 : 0.02 });
    if (lite()) return;
    for (let x = x0 + 1.5; x < x1 - 1; x += G.weepStep * 1.4) {
      for (const h of [0.45, 1.6]) b.add(pipe, place(geo.clone(), x + (hash2(k, x + h) - 0.5) * 0.6, h, TOE.z - 0.03, 0, Math.PI / 2, 0));
    }
  });
}

// A small seeded random sequence for the flora's card scatter.
const seq = (seed) => { let v = (seed * 2654435761) >>> 0; return () => { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; return v / 4294967296; }; };

// Grass and shrubs on the soft verge in front of the toe wall and on the slope just above it.
function southVerge(flora) {
  for (let x = TOE.x0 + 1, k = 0; x < TOE.x1 - 1; x += 1.7, k++) {
    const h = hash2(x * 0.7, 3.1), z = 74.9 + 2.4 * hash2(k, 5);
    if (h < 0.55) flora.add('tuft', x, 0, z, 0.7 + 0.6 * h, k);
    else if (h < 0.8) flora.add('shrub', x, 0.05, z, 0.6 + 0.5 * hash2(x, k), k);
  }
  // dense undergrowth on the bank above the wall, so the slope reads as planted from the road and the air
  for (let z = TOE.z + 1.4, r = 0; z < TOE.z + G.bankDepth; z += G.bankStep, r++) {
    for (let x = TOE.x0 + 1 + (r % 2) * G.bankStep / 2, k = 0; x < TOE.x1 - 1; x += G.bankStep, k++) {
      const jx = x + (hash2(k, r) - 0.5) * 1.2, jz = z + (hash2(r, k) - 0.5) * 1.0;
      const h = hash2(k * 3, r), gy = peakHillY(jx, jz);
      // large, sunlit-toned shrubs with grass in the gaps: from the road and the drone the bank reads as
      // planted undergrowth, not dark dots on a black slope
      if (h < 0.78 && !flora.F) flora.add('shrub', jx, gy + 0.05, jz, 1.4 + 1.3 * h, k + r * 211);
      else if (h < 0.78) flora.F.shrub(jx, gy - 0.05, jz, 1.2 + 1.1 * h, seq(k + r * 211), 1.12 + 0.25 * hash2(r, k * 5));
      else flora.add('tuft', jx, gy, jz, 1.3 + h, k + r * 211);
    }
  }
}

// Granite bands laid into the two spawn terraces, as on the plaza (src/peak_cover.js): the big flagged fields
// get a design instead of one unbroken surface. [x0, z0, x1, z1] each.
export const TERRACE_BANDS = Object.freeze([
  [-92.3, -35.6, -91.7, 7.6], [-74.3, -35.6, -73.7, 7.6], [-103.6, -26.3, -56.4, -25.7], [-103.6, -8.3, -56.4, -7.7],
  [79.7, -35.6, 80.3, 11.6], [95.7, -35.6, 96.3, 11.6], [64.4, -24.3, 103.6, -23.7], [64.4, -4.3, 103.6, -3.7],
]);

export function dressGround(b, P, flora) {
  const band = noCast(P.paveBand);
  if (!lite()) for (const [x0, z0, x1, z1] of TERRACE_BANDS) b.box(band, (x0 + x1) / 2, L.plazaY + 0.008, (z0 + z1) / 2, x1 - x0, 0.016, z1 - z0, NO);
  PAVED_TREES.forEach(([x, y, z], i) => treePit(b, P, x, y, z, 70 + i));
  roadToeWall(b, P);
  if (P.catchMesh) catchFence(b, P, toeBays(), TOE.z + TOE.t / 2, lite());
  if (flora && !lite()) southVerge(flora);
}
