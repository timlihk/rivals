// Lugard Walk pieces of The Peak with real shape: the sightline piers as dressed granite piers
// (plinth, coursed body, chamfered cap with a drip) instead of plain concrete blocks. The collider is the box
// the pier always had; the plinth and cap stand at most 5 cm outside it.
import { noCast } from './peak_far.js';

export const PIER = Object.freeze({ w: 1.1, z0: -58.8, z1: -57.3, h: 2.15 });

export function walkPier(b, P, x, y) {
  const { w, z0, z1, h } = PIER, z = (z0 + z1) / 2, d = z1 - z0, NO = { collide: false };
  b.collider(x - w / 2, y, z0, x + w / 2, y + h, z1, { surface: 'stone' });
  // tablet and low keep the old plain block (no added triangles on the lite tiers)
  if (['tablet', 'low'].includes(globalThis.__game?.qualityLevel)) { b.box(P.retain, x, y + h / 2, z, w, h, d, NO); return; }
  b.box(noCast(P.paveBand), x, y + 0.16, z, w + 0.08, 0.32, d + 0.08, { collide: false, c: 0.02 });
  b.box(P.masonry, x, y + 0.32 + (h - 0.52) / 2, z, w - 0.02, h - 0.52, d - 0.02, NO);
  b.box(P.paveBand, x, y + h - 0.1, z, w + 0.1, 0.2, d + 0.1, { collide: false, c: 0.04 });
  b.box(noCast(P.dark), x, y + h - 0.215, z, w - 0.01, 0.025, d - 0.01, NO);
}
