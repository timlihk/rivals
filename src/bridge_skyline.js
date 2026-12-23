// Iron Bridge skyline for the desktop tiers (src/bridge_tier.js): breaks the plain box office blocks of
// src/props_bridge.js officeBlock(). A tall block gets a set-back crown of two more floors with its own parapet,
// a lower one a wider podium over its ground and first floors; every block a water tank on legs and a lift
// overrun. The crown and podium are drawn with the block's own facade (same seed, the same bay grid, floors
// counted from the ground), so their windows line up with the body's.
import { boxGeo, cylGeo, place } from './geo.js';
import { bridgeFull, bridgeKit } from './bridge_tier.js';
import { FACADE, facadeMaterial, officeFrame } from './props_bridge.js';
import { BRIDGE_GEO } from './config_bridge_geo.js';

const K = BRIDGE_GEO.skyline;

function crown(b, fac, shell, x, z, f) {
  const cw = f.cells(f.bw * K.crownK), cd = f.cells(f.bd * K.crownK), ch = K.crownFloors * FACADE.floor;
  const span = f.seed * FACADE.seedSpan, y = f.bodyH + ch / 2;
  b.add(fac, place(boxGeo(cw, ch, cd, 0, span, y, span), x, y, z));
  b.add(shell, place(boxGeo(cw + 0.2, 0.8, cd + 0.2, 0.03), x, f.bodyH + ch + 0.4, z));
  return [f.bodyH + ch, cw, cd];
}

function podium(b, fac, shell, x, z, f) {
  const pw = f.bw + 2 * f.bay, pd = f.bd + 2 * f.bay, ph = FACADE.base + FACADE.floor;
  const span = f.seed * FACADE.seedSpan;
  b.add(fac, place(boxGeo(pw, ph, pd, 0, span, ph / 2, span), x, ph / 2, z));
  b.add(shell, place(boxGeo(pw + 0.2, 0.6, pd + 0.2, 0.03), x, ph + 0.3, z));
}

function roofKit(b, steel, shell, x, z, [top, fw, fd], k) {
  const tx = x + fw * (k % 2 ? 0.28 : -0.28), tz = z - fd * 0.28;
  for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) b.add(steel, place(boxGeo(0.14, K.tankLegs, 0.14), tx + dx, top + K.tankLegs / 2, tz + dz));
  b.add(shell, place(cylGeo(K.tankR, K.tankR, K.tankH, 14), tx, top + K.tankLegs + K.tankH / 2, tz));
  b.add(shell, place(boxGeo(3.2, 2.8, 2.6, 0.05), x - fw * 0.05, top + 1.4, z + fd * 0.3)); // lift overrun
}

// The extras of one block (same arguments as officeBlock).
export function officeExtras(b, M, x, z, w, h, d, tone, k) {
  const f = officeFrame(x, z, w, h, d, tone), fac = bridgeFull(facadeMaterial(), false);
  const { conc: shell, galv: steel } = bridgeKit(M);
  let roof = [f.bodyH, f.bw, f.bd];
  if (f.bodyH >= K.crownAbove) roof = crown(b, fac, shell, x, z, f); else podium(b, fac, shell, x, z, f);
  roofKit(b, steel, shell, x, z, roof, k);
}
