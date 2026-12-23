// Iron Bridge deck-level detail for the desktop tiers (src/bridge_tier.js): a pedestrian top rail on the
// guard-rail posts, cast access covers over the footway service troughs, a lighting conduit along the inside of
// each truss's bottom chord with a junction box and a riser at every lamp, bolt groups on the low gussets, and
// patched trench reinstatements in the asphalt. All visual only, none of it higher than the guard rail's own
// collider or wider than a few centimetres off the surfaces it sits on.
import { boxGeo, rodGeo, place } from './geo.js';
import { bridgeKit } from './bridge_tier.js';
import { stain } from './props_decals.js';
import { BRIDGE_GEO } from './config_bridge_geo.js';
import { nodeX } from './bridge_truss.js';

const P = BRIDGE_GEO.parapet, CV = BRIDGE_GEO.covers, T = BRIDGE_GEO.truss, L = BRIDGE_GEO.lamps, D = BRIDGE_GEO.deck;

// Pedestrian top rail on the guard-rail posts (every P.every-th post), length len along x.
export function topRail(b, M, len) {
  const galv = bridgeKit(M).galv, n = Math.max(1, Math.round(len / 2));
  for (const s of [-1, 1]) {
    const z = s * P.z;
    for (let i = 0; i <= n; i += P.every) {
      const x = (i / n - 0.5) * (len - 0.2);
      b.add(galv, place(boxGeo(0.06, P.top - P.y0, 0.06), x, (P.top + P.y0) / 2, z));
    }
    b.add(galv, rodGeo(-len / 2, P.top + 0.02, z, len / 2, P.top + 0.02, z, P.rail * 1.3, 8));
    b.add(galv, rodGeo(-len / 2, P.mid, z, len / 2, P.mid, z, P.rail, 6));
  }
}

// Cast access covers over the service troughs in both footways (footway top at y = 0.15).
export function footwayCovers(b, M, W) {
  const iron = bridgeKit(M).dark, [w, d] = CV.size;
  for (const s of [-1, 1]) for (const x of CV.xs) {
    const z = s * (W - 1.0), xx = s * x;
    b.add(iron, place(boxGeo(w + 0.08, 0.01, d + 0.08), xx, 0.152, z));
    b.add(iron, place(boxGeo(w - 0.02, 0.012, d - 0.02), xx, 0.156, z));
  }
}

// Lighting conduit on the inside face of each bottom chord, a junction box and a riser up the post at each lamp.
export function chordConduit(b, M, W) {
  const grey = bridgeKit(M).galv, len = T.x1 - T.x0 - 1;
  for (const s of [-1, 1]) {
    const z = s * (W + T.zOff - T.lowChord / 2 - 0.1);
    b.add(grey, rodGeo(-len / 2, D.conduitY, z, len / 2, D.conduitY, z, 0.035, 6));
    for (let x = -len / 2 + 1; x < len / 2; x += 2.4) b.add(grey, place(boxGeo(0.05, 0.1, 0.1), x, D.conduitY, z + s * 0.04)); // saddles
    for (const i of L.nodes) {
      const x = nodeX(i), zr = s * (W + T.zOff - T.post / 2 - 0.035);
      b.add(grey, place(boxGeo(0.22, 0.26, 0.11, 0.01), x + 0.32, D.conduitY + 0.05, z - s * 0.02));
      b.add(grey, rodGeo(x + 0.32, D.conduitY + 0.18, z, x + 0.06, D.conduitY + 0.5, zr, 0.03, 6));
      b.add(grey, rodGeo(x + 0.06, D.conduitY + 0.5, zr, x + 0.06, L.y - 0.3, zr, 0.03, 6));
    }
  }
}

// Bolt groups on the inner faces of the low gussets (eye level from the footway).
export function gussetBolts(b, M, W) {
  const steel = bridgeKit(M).truss, [gw, gh] = T.gussetLow;
  for (const s of [-1, 1]) {
    const z = s * (W + T.zOff) - s * ((T.chord + T.gussetT) / 2 + T.gussetT / 2 + 0.012);
    for (let i = 1; i < T.panels; i++) {
      const x0 = nodeX(i);
      for (const dx of [-0.3, 0.3]) for (const dy of [-0.2, 0.2]) {
        b.add(steel, place(boxGeo(0.045, 0.045, 0.025), x0 + dx * (gw / 1.0), T.chordY + 0.05 + dy * (gh / 0.7), z));
      }
    }
  }
}

// Trench reinstatements: rectangles of newer, darker asphalt let into the deck (lines are painted over them).
export function asphaltPatches(b, M) {
  const fresh = bridgeKit(M).dark;
  for (const [x, z, w, d] of D.patches) b.add(fresh, place(boxGeo(w, 0.004, d), x, 0.003, z));
}

// Grime where water stands: blotches along the gutters and at the expansion joints (the map's own stain decal).
export function gutterGrime(b, W, kerbInner) {
  for (const [x, s, size, ry] of D.grime) stain(b, x, s * (kerbInner - 0.45), size, ry);
}
