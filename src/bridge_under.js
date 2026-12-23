// What hangs under the Iron Bridge deck and what it stands on: river piers with rounded cutwaters, a darker
// tide band and a cap, the end seats on the abutments (all tiers: the piers replace the old plain boxes), and
// for the desktop tiers floor beams on every truss node, stringers, the truss posts carried down to the floor
// beams, a fascia with a drip at the slab edge, a service main on hangers, drain pipes down the piers and an
// inspection gantry on its rails (src/bridge_tier.js). Nobody can stand under the deck: visual only.
import { boxGeo, cylGeo, rodGeo, place } from './geo.js';
import { bridgeKit } from './bridge_tier.js';
import { BRIDGE_GEO } from './config_bridge_geo.js';
import { nodeX } from './bridge_truss.js';

const U = BRIDGE_GEO.under, PI = BRIDGE_GEO.piers, T = BRIDGE_GEO.truss;

// River piers: a shaft with half-round ends (reaching the shoreline foam collar, SURFACE.shoreline.bridgePierHalf),
// a darker band where the river rises and falls, and a cap under the deck slab.
export function riverPiers(b, M) {
  const h = PI.top - PI.base, cy = (PI.top + PI.base) / 2, r = PI.w / 2;
  const { dark: tide, conc: cap } = bridgeKit(M);
  for (const x of PI.xs) {
    b.box(M.wall, x, cy, 0, PI.w, h, 2 * PI.half, { collide: false, c: 0.1 });
    for (const s of [-1, 1]) b.add(M.wall, place(cylGeo(r, r, h, 16, true), x, cy, s * PI.half));
    b.add(tide, place(boxGeo(PI.w + 0.06, PI.tide, 2 * PI.half), x, PI.base + PI.tide / 2, 0));
    for (const s of [-1, 1]) b.add(tide, place(cylGeo(r + 0.03, r + 0.03, PI.tide, 16, true), x, PI.base + PI.tide / 2, s * PI.half));
    b.add(cap, place(boxGeo(PI.w + 2 * PI.capOver, PI.capH, 2 * (PI.half + r) + 0.4, 0.06), x, U.slabBottom - 0.9 - PI.capH / 2, 0));
  }
}

function floorSteel(b, M, W) {
  const full = bridgeKit(M).truss, [fw, fd] = U.floorBeam, [sw, sd] = U.stringer, len = T.x1 - T.x0;
  const zt = W + T.zOff, beamY = U.slabBottom - fd / 2;
  for (let i = 0; i <= T.panels; i++) {
    const x = nodeX(i);
    b.add(full, place(boxGeo(fw, fd, 2 * zt + 0.3), x, beamY, 0));
    for (const s of [-1, 1]) b.add(full, place(boxGeo(T.post, -U.slabBottom + fd + 0.2, T.post), x, (U.slabBottom - fd) / 2 - 0.1, s * zt));
  }
  for (const z of U.stringerZ) for (const s of [-1, 1]) b.add(full, place(boxGeo(len, sd, sw), 0, U.slabBottom - sd / 2, s * z));
}

function slabEdge(b, M) {
  const conc = bridgeKit(M).conc, len = T.x1 - T.x0;
  for (const s of [-1, 1]) {
    b.add(conc, place(boxGeo(len, 0.55, 0.14, 0.02), 0, -0.4, s * (U.slabEdge + 0.07)));
    b.add(conc, place(boxGeo(len, 0.07, 0.24, 0.01), 0, -0.7, s * (U.slabEdge + 0.1)));
  }
}

function services(b, M, W) {
  const pipe = bridgeKit(M).galv, len = T.x1 - T.x0, n = Math.round(len / U.hangerEvery);
  for (const s of [-1, 1]) {
    const z = s * U.pipeZ;
    b.add(pipe, rodGeo(-len / 2, U.pipeY, z, len / 2, U.pipeY, z, U.pipeR, 12));
    for (let i = 0; i <= n; i++) {
      const x = -len / 2 + 0.3 + (len - 0.6) * (i / n);
      b.add(pipe, place(boxGeo(0.06, -U.slabBottom + U.pipeY - 0.05, 0.06), x, (U.slabBottom + U.pipeY) / 2, z));
      b.add(pipe, place(boxGeo(0.08, 0.05, 2 * U.pipeR + 0.1), x, U.pipeY - U.pipeR - 0.02, z));
    }
    // drain pipes from the deck gutters down the pier faces into the river
    for (const x of PI.xs) {
      const px = x + (x <= 0 ? 1 : -1) * (PI.w / 2 + 0.16), top = U.slabBottom - 0.9, bot = PI.base + 0.6;
      b.add(pipe, rodGeo(px, top, s * (W - 2.45), px, bot, s * (W - 2.45), 0.11, 8));
    }
  }
}

function gantry(b, M) {
  const g = bridgeKit(M).galv, rail = g, len = T.x1 - T.x0;
  const ry = U.slabBottom - U.floorBeam[1] - 0.15, x = U.gantryX;
  for (const s of [-1, 1]) b.add(rail, place(boxGeo(len, 0.2, 0.18), 0, ry, s * U.railZ));
  for (const dx of [-0.6, 0.6]) {
    b.add(g, place(boxGeo(0.14, 0.14, 2 * U.railZ), x + dx, ry - 1.4, 0));                   // deck chords
    b.add(g, place(boxGeo(0.08, 1.2, 0.08), x + dx, ry - 0.75, U.railZ - 0.2));
    b.add(g, place(boxGeo(0.08, 1.2, 0.08), x + dx, ry - 0.75, -U.railZ + 0.2));
    b.add(g, place(boxGeo(0.06, 0.06, 2 * U.railZ), x + dx, ry - 0.45, 0));                  // hand rails
  }
  b.add(g, place(boxGeo(1.3, 0.04, 2 * U.railZ - 0.3), x, ry - 1.36, 0));                    // walkway grating
  for (const s of [-1, 1]) b.add(g, place(boxGeo(1.5, 0.25, 0.5, 0.02), x, ry - 0.05, s * U.railZ)); // trolleys
}

// End seats: the deck ends at x = +-34, the abutment's face at +-36; a bearing shelf fills the gap.
function seats(b, M) {
  for (const s of [-1, 1]) b.add(bridgeKit(M).conc, place(boxGeo(2.2, 1.6, 28.4, 0.05), s * 35.1, -1.1, 0));
}

export function underDeck(b, M, W) {
  floorSteel(b, M, W);
  slabEdge(b, M);
  services(b, M, W);
  gantry(b, M);
  seats(b, M);
}
