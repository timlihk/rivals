// Iron Bridge arch trusses, the members the shared truss() prefab leaves out: Pratt diagonals in every panel,
// overhead ties on the panel nodes with knee braces, plan bracing between them and portal plates at the
// entrances (all tiers: plain boxes in the steel batch, which the drone hull also reads), plus the desktop trim
// that makes the members read as built-up steel: flange plates on chords, posts and diagonals, gusset plates
// at every node (src/bridge_tier.js). No colliders: all of it stands in the truss planes or overhead.
import { boxGeo, beamGeo, place } from './geo.js';
import { bridgeKit } from './bridge_tier.js';
import { BRIDGE_GEO } from './config_bridge_geo.js';

const T = BRIDGE_GEO.truss, TI = BRIDGE_GEO.ties;
export const nodeX = (i) => T.x0 + (T.x1 - T.x0) * (i / T.panels);
export const nodeTop = (i) => T.base + T.h * Math.sin(Math.PI * i / T.panels);
export const trussZ = (W, s) => s * (W + T.zOff);
const mid = Math.round(T.panels / 2);

// a beam from (x0, y0) to (x1, y1) in the plane z, shifted by off along its in-plane normal
function planeBeam(x0, y0, x1, y1, z, w, d, off = 0) {
  const len = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / len * off, ny = (x1 - x0) / len * off;
  return beamGeo(x0 + nx, y0 + ny, z, x1 + nx, y1 + ny, z, w, d);
}

// the panel's diagonal: from the top of its outer node down to the foot of its inner node (Pratt)
function diagonal(i) {
  const outer = i < mid ? i : i + 1, inner = i < mid ? i + 1 : i;
  return [nodeX(outer), nodeTop(outer) - T.chord / 2, nodeX(inner), T.base + 0.05];
}

function diagonals(b, steel, full, z) {
  for (let i = 0; i < T.panels; i++) {
    const [x0, y0, x1, y1] = diagonal(i);
    if (y0 - y1 < 1.5) continue; // the end panels are too low for one
    b.add(steel, planeBeam(x0, y0, x1, y1, z, T.diagW, T.diagD));
    for (const s of [-1, 1]) b.add(full, planeBeam(x0, y0, x1, y1, z, T.diagFlangeW, T.flange, s * (T.diagD + T.flange) / 2));
  }
}

function chordTrim(b, full, z) {
  for (let i = 0; i < T.panels; i++) {
    const xa = nodeX(i), xb = nodeX(i + 1), ya = nodeTop(i), yb = nodeTop(i + 1);
    for (const s of [-1, 1]) b.add(full, planeBeam(xa, ya, xb, yb, z, T.chordFlangeW, T.flange, s * (T.chord + T.flange) / 2));
  }
  const len = T.x1 - T.x0, cx = (T.x0 + T.x1) / 2;
  for (const s of [-1, 1]) b.add(full, place(boxGeo(len, T.flange, T.chordFlangeW - 0.04), cx, T.chordY + s * (T.lowChord + T.flange) / 2, z));
}

function nodeTrim(b, full, z) {
  const [gw, gh] = T.gussetTop, [lw, lh] = T.gussetLow, gz = (T.chord + T.gussetT) / 2;
  for (let i = 0; i <= T.panels; i++) {
    const x = nodeX(i), top = nodeTop(i);
    for (const s of [-1, 1]) {
      b.add(full, place(boxGeo(gw, gh, T.gussetT), x, top - gh * 0.3, z + s * gz));
      b.add(full, place(boxGeo(lw, lh, T.gussetT), x, T.chordY + 0.05, z + s * gz));
    }
    const h = top - T.base - 0.5;
    if (h < 0.8) continue;
    for (const s of [-1, 1]) b.add(full, place(boxGeo(T.flange, h, T.flangeW), x + s * (T.post + T.flange) / 2, T.base + 0.25 + h / 2, z));
  }
}

// Bearing shoes under the truss ends, on the slab edge (its top at y = -0.1): a sole plate and a rocker block.
function bearings(b, M, z) {
  const { galv, conc } = bridgeKit(M);
  for (const x of [T.x0 + 0.25, T.x1 - 0.25]) {
    b.add(conc, place(boxGeo(1.1, 0.12, 0.9), x, -0.06, z));
    b.add(galv, place(boxGeo(0.8, 0.1, 0.7), x, 0.05, z));
    b.add(galv, place(boxGeo(0.5, 0.12, 0.6), x, 0.15, z));
  }
}

// One arch truss's added members at z (the truss() prefab draws its posts and chords).
export function trussMembers(b, M, steel, z) {
  const full = bridgeKit(M).truss; // flat: the plates' own shadows only aliased into stripes on the members
  diagonals(b, steel, full, z);
  chordTrim(b, full, z);
  nodeTrim(b, full, z);
  bearings(b, M, z);
}

// Overhead ties across the carriageway on every other node high enough to clear a lorry, from one truss
// plane to the other, with knee braces down onto the posts, X bracing in plan between neighbouring ties and a
// portal plate under the two outermost ties.
export function overheadBracing(b, M, steel, W) {
  const zt = W + T.zOff, nodes = [];
  for (let i = 1; i < T.panels; i += 2) if (nodeTop(i) >= TI.tieMinTop) nodes.push(i);
  const full = bridgeKit(M).truss;
  for (const i of nodes) {
    const x = nodeX(i), y = nodeTop(i);
    b.add(steel, place(boxGeo(TI.size, TI.size, 2 * zt + T.chord, 0.03), x, y, 0));
    for (const s of [-1, 1]) {
      b.add(steel, beamGeo(x, y - TI.size / 2, s * (zt - TI.kneeReach), x, y - TI.kneeReach - 0.3, s * (zt - T.post / 2), TI.knee, TI.knee));
      b.add(full, place(boxGeo(0.7, 0.6, T.gussetT), x, y - 0.25, s * (zt - T.chord / 2 - T.gussetT)));
    }
  }
  for (let k = 0; k + 1 < nodes.length; k++) {
    const xa = nodeX(nodes[k]), xb = nodeX(nodes[k + 1]), ya = nodeTop(nodes[k]), yb = nodeTop(nodes[k + 1]);
    const ins = zt - 0.35;
    b.add(steel, beamGeo(xa, ya + 0.05, -ins, xb, yb + 0.05, ins, TI.brace, TI.brace));
    b.add(steel, beamGeo(xa, ya - 0.05, ins, xb, yb - 0.05, -ins, TI.brace, TI.brace));
    b.add(full, place(boxGeo(0.62, 0.03, 0.62), (xa + xb) / 2, (ya + yb) / 2 + TI.brace / 2 + 0.065, 0)); // crossing plate
  }
  for (const i of [nodes[0], nodes[nodes.length - 1]]) {
    const x = nodeX(i), y = nodeTop(i) - TI.size / 2 - TI.portalDepth / 2;
    b.add(steel, place(boxGeo(TI.portalT, TI.portalDepth, 2 * (zt - TI.kneeReach) + 0.2), x, y, 0));
    b.add(full, place(boxGeo(0.32, 0.03, 2 * (zt - TI.kneeReach) + 0.2), x, y - TI.portalDepth / 2 - 0.015, 0));
  }
  return nodes;
}
