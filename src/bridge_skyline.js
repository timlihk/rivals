// Iron Bridge skyline for the desktop tiers (src/bridge_tier.js): breaks the plain box office blocks of
// src/props_bridge.js officeBlock(). A tall block gets a set-back crown of two more floors with its own parapet,
// a lower one a wider podium over its ground and first floors; every block a water tank on legs and a lift
// overrun. The crown and podium are drawn with the block's own facade (same seed, the same bay grid, floors
// counted from the ground), so their windows line up with the body's.
// The blocks a player sees from the deck and the footways (within BRIDGE_GEO.skyline.modelled metres of the
// river) get a modelled front (src/bridge_fronts.js): glass set back behind real piers, sills, balconies and
// shopfronts. The far ones keep the drawn front on plain boxes.
import { boxGeo, cylGeo, place } from './geo.js';
import { bridgeFull, bridgeKit } from './bridge_tier.js';
import { FACADE, facadeMaterial, officeFrame } from './bridge_facade.js';
import { modelledBlock } from './bridge_fronts.js';
import { BRIDGE_GEO } from './config_bridge_geo.js';

const K = BRIDGE_GEO.skyline;

// The massing of a block: a crown [w, d, floors] on a tall one, else a podium [w, d, height].
export function massing(f) {
  if (f.bodyH >= K.crownAbove) return { crown: [f.cells(f.bw * K.crownK), f.cells(f.bd * K.crownK), K.crownFloors], podium: null };
  return { crown: null, podium: [f.bw + 2 * f.bay, f.bd + 2 * f.bay, FACADE.base + FACADE.floor] };
}

function plainBlock(b, fac, x, z, f, { crown, podium }) {
  const span = f.seed * FACADE.seedSpan, box = (w, h, d, y) => b.add(fac, place(boxGeo(w, h, d, 0, span, y, span), x, y, z));
  box(f.bw, f.bodyH, f.bd, f.bodyH / 2);
  if (crown) box(crown[0], crown[2] * FACADE.floor, crown[1], f.bodyH + crown[2] * FACADE.floor / 2);
  if (podium) box(podium[0], podium[2], podium[1], podium[2] / 2);
}

function roofKit(b, steel, shell, x, z, [top, fw, fd], k) {
  const tx = x + fw * (k % 2 ? 0.28 : -0.28), tz = z - fd * 0.28;
  for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) b.add(steel, place(boxGeo(0.14, K.tankLegs, 0.14), tx + dx, top + K.tankLegs / 2, tz + dz));
  b.add(shell, place(cylGeo(K.tankR, K.tankR, K.tankH, 14), tx, top + K.tankLegs + K.tankH / 2, tz));
  b.add(shell, place(boxGeo(3.2, 2.8, 2.6, 0.05), x - fw * 0.05, top + 1.4, z + fd * 0.3)); // lift overrun
}

export const isModelled = (x) => Math.abs(x) <= K.modelled;

// The desktop version of one block (same arguments as officeBlock). -> boxes modelled (0 for a far block)
export function officeExtras(b, M, x, z, w, h, d, seed, k) {
  const f = officeFrame(x, z, w, h, d, seed), fac = bridgeFull(facadeMaterial()), detail = bridgeFull(facadeMaterial(), false);
  const { conc: shell, galv: steel } = bridgeKit(M), mass = massing(f);
  let roof = [f.bodyH + (mass.crown ? mass.crown[2] * FACADE.floor : 0), ...(mass.crown ? mass.crown.slice(0, 2) : [f.bw, f.bd])], boxes = 0;
  if (isModelled(x)) {
    const m = modelledBlock(f, x, z, mass, k);
    for (const g of m.glass) b.add(fac, g);   // casts the block's shadow, as the plain box does on the other tiers
    b.add(detail, m.pieces);
    roof = m.roof; boxes = m.boxes;
  } else plainBlock(b, fac, x, z, f, mass);
  if (mass.crown && !isModelled(x)) b.add(shell, place(boxGeo(mass.crown[0] + 0.2, 0.8, mass.crown[1] + 0.2, 0.03), x, roof[0] + 0.4, z));
  if (mass.podium) b.add(shell, place(boxGeo(mass.podium[0] + 0.2, 0.6, mass.podium[1] + 0.2, 0.03), x, mass.podium[2] + 0.3, z));
  roofKit(b, steel, shell, x, z, roof, k);
  return boxes;
}
