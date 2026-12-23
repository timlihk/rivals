// Road furniture and slope drainage of The Peak's roads: the lower road's divider island as a
// built planter (granite cope, masonry, kerbed plinth, keep-left bollards), delineator posts on the outer verge,
// chevron boards round the hairpin, and the stepped concrete channels that carry the water down every netted
// slope in Hong Kong to an open drain at its foot. Drawn only, apart from the island's unchanged collider.
import { boxGeo, cylGeo, place } from './geo.js';
import { noCast } from './peak_far.js';
import { hash2 } from './peak_noise.js';
import { PEAK_GEO as G } from './config_peak_geo.js';
import { PEAK_LEVELS as L } from './peak_config.js';

const NO = { collide: false };
const lite = () => ['tablet', 'low'].includes(globalThis.__game?.qualityLevel);

// The island's footprint (the collider is the same box as before, src/peak_road.js).
export const ISLAND = Object.freeze({ x0: -4.5, x1: 4.5, z0: 64.8, z1: 68.8, y: 0, h: 2.15 });

// Masonry planter: kerbed plinth, coursed body with a slight batter look from the plinth step, granite cope
// with a drip overhang, and a yellow-and-black keep-left bollard at each end.
export function dividerIsland(b, P) {
  const I = ISLAND, cx = (I.x0 + I.x1) / 2, cz = (I.z0 + I.z1) / 2, w = I.x1 - I.x0, d = I.z1 - I.z0;
  b.collider(I.x0, I.y, I.z0, I.x1, I.y + I.h, I.z1, { surface: 'stone' });
  // tablet and low keep the old plain block (no added triangles on the lite tiers)
  if (lite()) { b.box(P.paveBand, cx, I.y + I.h / 2, cz, w, I.h, d, NO); return; }
  b.box(noCast(P.kerb), cx, I.y + 0.09, cz, w + 0.12, 0.18, d + 0.12, { collide: false, c: 0.03 });
  b.box(P.masonry, cx, I.y + 0.18 + (I.h - 0.42) / 2, cz, w - 0.04, I.h - 0.42, d - 0.04, NO);
  b.box(P.paveBand, cx, I.y + I.h - 0.12, cz, w + 0.08, 0.24, d + 0.08, { collide: false, c: 0.035 });
  b.box(noCast(P.dark), cx, I.y + I.h - 0.255, cz, w - 0.02, 0.03, d - 0.02, NO); // shadow line under the drip
  for (const s of [-1, 1]) keepLeft(b, P, cx + s * (w / 2 + 0.55), I.y, cz, s);
}

function keepLeft(b, P, x, y, z, s) {
  const yel = noCast(P.roadYellow), dark = noCast(P.dark);
  b.add(dark, place(cylGeo(0.2, 0.22, 0.08, 12), x, y + 0.04, z));
  for (let i = 0; i < 4; i++) b.add(i % 2 ? dark : yel, place(cylGeo(0.13, 0.13, 0.22, 12), x, y + 0.19 + i * 0.22, z));
  b.add(dark, place(cylGeo(0.14, 0.13, 0.05, 12), x, y + 1.06, z));
  // the white-on-blue arrow plate faces the traffic coming from that end
  b.add(noCast(P.trim), place(boxGeo(0.02, 0.36, 0.36), x + s * 0.15, y + 0.75, z, 0, 0, 0));
}

// White delineator posts with a red reflector, along the outer verge of the lower road.
function delineators(b, P) {
  const post = noCast(P.trim), red = noCast(P.tramRed), geo = boxGeo(0.09, 1.0, 0.09, 0.02);
  for (let x = -98, k = 0; x <= 58; x += G.postStep, k++) {
    if (Math.abs(x) < 7) continue;
    const px = x + (hash2(k, 3) - 0.5) * 0.6, lean = (hash2(k, 8) - 0.5) * 0.05;
    b.add(post, place(geo.clone(), px, 0.16 + 0.5, 72.35, 0, lean, 0));
    b.add(red, place(boxGeo(0.095, 0.12, 0.02), px, 0.16 + 0.84, 72.3, 0, lean, 0));
  }
}

// Chevron boards round the outside of the hairpin, facing the bend (+x).
function chevrons(b, P) {
  const board = noCast(P.roadYellow), ink = noCast(P.dark), post = noCast(P.galv);
  for (const z of [38.5, 43.6, 47.8]) {
    if (Math.abs(z - 43) < 1) continue; // the convex mirror stands at z = 43
    const x = -103.75, y = L.hairpinY;
    b.add(post, place(cylGeo(0.04, 0.045, 1.75, 6), x, y + 0.875, z));
    b.add(board, place(boxGeo(0.025, 0.6, 0.75), x + 0.045, y + 1.42, z));
    for (const dy of [-0.13, 0.13]) {
      b.add(ink, place(boxGeo(0.01, 0.09, 0.42), x + 0.062, y + 1.42 + dy, z - 0.13, 0, (dy > 0 ? 1 : -1) * 0.8, 0));
      b.add(ink, place(boxGeo(0.01, 0.09, 0.42), x + 0.062, y + 1.42 + dy, z + 0.17, 0, (dy > 0 ? 1 : -1) * 0.8, 0));
    }
  }
}

// One stepped channel down a batter (top z/y to foot z/y) at x: a concrete trough whose floor steps down the
// slope, with side walls standing proud of the netting, so it reads from the road and from the air.
function steppedChannel(b, P, x, zTop, zBot, yTop, yBot) {
  const conc = P.retain, wet = noCast(P.dark), n = Math.max(4, Math.round((yTop - yBot) / 0.45));
  const dz = (zBot - zTop) / n, dy = (yTop - yBot) / n, run = Math.abs(dz) + 0.02;
  for (let i = 0; i < n; i++) {
    const z = zTop + dz * (i + 0.5), y = yTop - dy * (i + 1);
    b.box(conc, x, y + 0.04 + dy * 0.5, z, 1.1, 0.08 + dy, run, NO);
    for (const s of [-1, 1]) b.box(conc, x + s * 0.5, y + 0.2 + dy * 0.5, z, 0.12, 0.4 + dy, run, NO);
    b.box(wet, x, y + 0.085 + dy, z, 0.84, 0.01, run - 0.06, NO);
  }
}

// The netted batters (src/peak_terrain.js slopeBatter): channels every G.stepChannel, foot drain on the road.
const BATTERS = Object.freeze([
  { x0: -24, x1: 54, zTop: 49.75, zBot: 55.2, yTop: L.upperRoadY - 0.3, yBot: L.lowRoadY },
  { x0: -88, x1: -56, zTop: 50.0, zBot: 56.0, yTop: L.hairpinY - 0.2, yBot: L.lowRoadY },
]);

function batterDrainage(b, P) {
  const grate = P.ironGrate, edge = noCast(P.kerb);
  for (const s of BATTERS) {
    // tablet and low: the foot drain only (no added triangles on the lite tiers)
    if (!lite()) for (let x = s.x0 + G.stepChannel / 2; x < s.x1 - 2; x += G.stepChannel) steppedChannel(b, P, x, s.zTop, s.zBot, s.yTop, s.yBot);
    const cx = (s.x0 + s.x1) / 2, w = s.x1 - s.x0;
    b.box(grate, cx, s.yBot + 0.004, s.zBot + 0.25, w, 0.008, 0.28, NO);
    for (const e of [-1, 1]) b.box(edge, cx, s.yBot + 0.006, s.zBot + 0.25 + e * 0.18, w, 0.012, 0.07, NO);
  }
}

export function dressRoads(b, P) {
  batterDrainage(b, P);
  if (lite()) return;
  delineators(b, P);
  chevrons(b, P);
}
