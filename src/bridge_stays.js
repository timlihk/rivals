// Iron Bridge stay cables, pylons and the furniture fixed to the trusses. The tablet and lower tiers keep the
// square cables; the desktop tiers draw round sheathed cables with anchor sockets at both ends and a damper
// sleeve over the deck anchorage (src/bridge_tier.js). Pylons get a footing at the waterline, haunches under
// the cross beams, anchor housings and a cap; the trusses carry bracket lamps over the footways. All
// visual only.
import { boxGeo, cylGeo, beamGeo, rodGeo, place } from './geo.js';
import { bridgeKit } from './bridge_tier.js';
import { BRIDGE_GEO } from './config_bridge_geo.js';
import { nodeX, nodeTop } from './bridge_truss.js';

const C = BRIDGE_GEO.cables, L = BRIDGE_GEO.lamps;

// a sleeve of radius r and length len on the line a -> b, centred at distance at from a
function sleeve(a, b, at, len, r, seg) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), u = (at - len / 2) / d, v = (at + len / 2) / d;
  const p = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  return rodGeo(...p(u), ...p(v), r, seg);
}

// A stay from the pylon anchorage a to the deck anchorage b.
export function stay(b, M, a, e, r) {
  const len = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]);
  b.add(M.steel, beamGeo(...a, ...e, r * 2, r * 2)); // the square cable every tier draws
  const full = bridgeKit(M).galv;
  b.add(full, rodGeo(...a, ...e, r * C.sheathK, C.seg)); // the round sheath round it: fatter, so it stays sharp far off
  b.add(full, sleeve(a, e, C.socketLen / 2, C.socketLen, r * C.socketK, C.seg));
  b.add(full, sleeve(a, e, len - C.socketLen / 2, C.socketLen, r * C.socketK, C.seg));
  b.add(full, sleeve(a, e, len - C.damperAt, C.damperLen, r * C.damperK, C.seg));
}

// Footing, haunches, anchor housings and cap of the pylon at x (legs at z = +-legZ, cross beams at ys).
export function pylonDetail(b, M, x, legZ, top, base) {
  const { conc: full, galv: steel } = bridgeKit(M), foot = full;
  b.add(foot, place(boxGeo(5.2, 1.6, 2 * legZ + 5.4, 0.25), x, base + 0.8, 0));               // pile cap at the waterline
  b.add(foot, place(cylGeo(2.6, 2.6, 1.6, 16), x, base + 0.8, legZ + 2.7));                  // rounded cutwater ends
  b.add(foot, place(cylGeo(2.6, 2.6, 1.6, 16), x, base + 0.8, -(legZ + 2.7)));
  for (const s of [-1, 1]) {
    const z = s * legZ;
    b.add(full, place(boxGeo(1.9, 1.4, 1.9, 0.08), x, base + 2.3, z));                       // leg plinth
    b.add(full, place(boxGeo(1.6, 0.35, 1.6, 0.05), x, top + 0.12, z));                      // leg cap
    b.add(steel, place(boxGeo(1.0, 1.5, 0.5, 0.03), x, top - 1.0, z - s * 0.85));            // anchor housing
    for (const yy of [top * 0.35, top * 0.7]) {
      b.add(full, beamGeo(x, yy - 1.6, z - s * 0.6, x, yy - 0.45, z - s * 1.7, 0.7, 0.55));    // haunch
    }
    b.add(full, place(boxGeo(1.46, 0.12, 1.46, 0.02), x, top * 0.5, z));                     // lift joint bands
    b.add(full, place(boxGeo(1.46, 0.12, 1.46, 0.02), x, top * 0.18, z));
    for (const f of [-1, 1]) b.add(full, place(boxGeo(0.1, top - base - 3.2, 0.7, 0.02), x + f * 0.68, (top + base + 3.2) / 2 - 0.2, z)); // pilaster strips on the river faces
  }
  b.add(steel, place(boxGeo(0.32, 0.36, 0.32, 0.04), x, top + 0.48, 0)); // aviation lamp
  b.add(steel, place(boxGeo(0.5, 0.18, 0.5, 0.02), x, top + 0.33, 0));
  b.add(full, place(boxGeo(0.7, 0.3, 2 * legZ - 1.2, 0.03), x, top + 0.1, 0));               // lamp plinth beam
}

// Bracket lamps on the truss posts over the footways.
export function trussLamps(b, M, W, zOff) {
  const { galv: pole } = bridgeKit(M), lens = pole;
  for (const i of L.nodes) {
    const x = nodeX(i);
    if (nodeTop(i) < L.y + 1) continue;
    for (const s of [-1, 1]) {
      const zp = s * (W + zOff - 0.17), ze = zp - s * L.reach;
      b.add(pole, place(boxGeo(0.36, 0.5, 0.06, 0.01), x, L.y, zp));                          // clamp plate
      b.add(pole, rodGeo(x, L.y, zp, x, L.y + L.rise, ze, L.arm, 8));
      b.add(pole, beamGeo(x, L.y - 0.2, zp, x, L.y + L.rise - 0.02, ze + s * 0.5, 0.04, 0.04)); // stay strut
      b.add(pole, place(boxGeo(0.34, 0.14, 0.7, 0.04), x, L.y + L.rise, ze - s * 0.2));        // luminaire
      b.add(lens, place(boxGeo(0.26, 0.03, 0.56, 0.01), x, L.y + L.rise - 0.08, ze - s * 0.2));
    }
  }
}
