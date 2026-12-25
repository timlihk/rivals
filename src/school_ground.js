// Ground of the Hillside School map: the four terraces stepping down the slope (colliders, paving and
// retaining walls), the bus-loop road, the stairs and ramps between the levels, the covered walkway and the
// two link bridges on the teaching level, the railings along every drop and the containment walls.
import { beamGeo } from './geo.js';
import { boundary } from './prefabs.js';
import { solidStairs, ramp } from './prefabs_large.js';
import { rectMinus } from './school_shell.js';
import { wallQuad, flatRect, boxAt, railing, parapet } from './school_geo.js';
import { SC_PLAY, SC_Y, SC_WELLS, SC_STAIRS, SC_STAIR, SC_RAMPS, SC_WALK, SC_BRIDGE, SC_LOOP, SC_RAIL, SC_HALL, SC_PAVILION, SC_TEACH, SC_ATRIUM } from './school_config.js';
import { schoolRoadRects, schoolRoadFoot } from './step_ground.js';

const { low: Y0, court: Y1, mid: Y2, top: Y3 } = SC_Y;
const [W0, W1] = SC_WELLS[0];
// Terraces [x0, x1, z0, z1, y, paving]. Their footprints minus the buildings standing on them get paving.
export const SC_TERRACES = [
  [-60, 60, 17, 45, Y0, 'deck'],
  [-60, 60, -3, 17, Y1, 'paveCourt'],
  [-60, W0, -27, -3, Y2, 'deck'], [W1, -W1, -27, -3, Y2, 'deck'], [-W0, 60, -27, -3, Y2, 'deck'],
  [W0, W1, -27, -3, Y1, 'paveCourt'], [-W1, -W0, -27, -3, Y1, 'paveCourt'],
  [-60, 60, -45, -27, Y3, 'paveTop'],
];
const mirrorRect = (r) => [-r[1], -r[0], r[2], r[3]];
const T = SC_TEACH.rect, A = SC_ATRIUM.rect, PV = SC_PAVILION.rect, H = SC_HALL.rect;
// footprints that hide the paving (buildings, the court, the road and the island)
const COURT = [-11, 11, 5.5, 16.5];
const L = SC_LOOP, ROAD = schoolRoadRects();
const COVER = [T, mirrorRect(T), A, PV, mirrorRect(PV), H, mirrorRect(H), COURT, L.island, ...ROAD];

export function buildGround(b, P) {
  b.collider(SC_PLAY.minX, -3, SC_PLAY.minZ, SC_PLAY.maxX, Y0, SC_PLAY.maxZ, { surface: 'concrete' });
  for (const [x0, x1, z0, z1, y, mat] of SC_TERRACES) {
    // terrace fill starts under the base slab: the minimap counts it as ground, not as a wall
    if (y > Y0) b.collider(x0, -3, z0, x1, y, z1, y === Y3 ? { surface: 'concrete', footAt: schoolRoadFoot } : { surface: 'concrete' });
    for (const r of rectMinus([x0, x1, z0, z1], COVER)) flatRect(b, P[mat], r[0], r[1], r[2], r[3], y);
    if (y > Y0) {
      // retaining faces on all four sides (the parts against higher ground are never seen)
      wallQuad(b, P.retain, x0, z0, x1, z0, Y0 - 0.2, y);
      wallQuad(b, P.retain, x1, z0, x1, z1, Y0 - 0.2, y);
      wallQuad(b, P.retain, x1, z1, x0, z1, Y0 - 0.2, y);
      wallQuad(b, P.retain, x0, z1, x0, z0, Y0 - 0.2, y);
    }
  }
  copings(b, P);
  for (const r of ROAD) flatRect(b, P.road, r[0], r[1], r[2], r[3], Y3);
  for (const [x, z, y0, y1, w, cheek] of SC_STAIRS) stairRun(b, P, x, z, y0, y1, w, cheek);
  for (const r of SC_RAMPS) rampRun(b, P, r);
  walkway(b, P);
  for (const s of [-1, 1]) linkBridge(b, P, s);
  railings(b, P);
  boundary(b, SC_PLAY.minX, SC_PLAY.minZ, SC_PLAY.maxX, SC_PLAY.maxZ, 30);
}

// Stone coping along the top of every retaining edge that faces down the slope.
function copings(b, P) {
  for (const [z, y] of [[17, Y1], [-3, Y2], [-27, Y3]]) boxAt(b, P.kerb, -60, y, z - 0.25, 60, y + 0.05, z + 0.05);
}

export function stairRun(b, P, x, z, y0, y1, w, cheek = 0) {
  const end = solidStairs(b, P.stair, x, z, y0, y1, '-z', w, SC_STAIR);
  if (cheek) { cheeks(b, P, x, z, end.z, y0, y1, w, cheek); return; }
  for (const s of [-1, 1]) {
    const sx = x + s * (w / 2 - 0.08);
    b.add(P.rail, beamGeo(sx, y0 + 1.0, z, sx, y1 + 1.0, end.z, 0.06, 0.06));
    const n = Math.max(2, Math.round((z - end.z) / 1.6));
    for (let i = 0; i <= n; i++) {
      const zz = z + ((end.z - z) * i) / n, yy = y0 + ((y1 - y0) * i) / n;
      b.add(P.rail, beamGeo(sx, yy, zz, sx, yy + 1.0, zz, 0.05, 0.05));
    }
    // cheek wall under the open side of the flight (visual), and a bullet-pass guard along it
    b.collider(sx - 0.05, y0, end.z, sx + 0.05, y1 + 1.0, z, { bulletPass: true, surface: 'metal' });
  }
}

// Solid side walls of a stair, stepped in 0.8 m lengths so their tops stay cheek m above the treads.
function cheeks(b, P, x, z0, z1, y0, y1, w, cheek) {
  const len = z0 - z1, n = Math.ceil(len / 0.8);
  for (const s of [-1, 1]) {
    const cx = x + s * (w / 2 + 0.15);
    for (let i = 0; i < n; i++) {
      const a = z0 - (len * i) / n, c = z0 - (len * (i + 1)) / n, top = y0 + ((y1 - y0) * (i + 1)) / n + cheek;
      b.box(P.retain, cx, (y0 + top) / 2, (a + c) / 2, 0.3, top - y0, a - c, { surface: 'concrete' });
      b.box(P.kerb, cx, top + 0.025, (a + c) / 2 + 0.01, 0.36, 0.05, a - c + 0.02, { collide: false }); // precast coping, a drip's width over each face
    }
    boxAt(b, P.rail, cx - 0.04, y1 + cheek, z1, cx + 0.04, y1 + cheek + 0.04, z1 + 0.6);
  }
}

function rampRun(b, P, r) {
  ramp(b, P.stair, r.x, r.z, Y0, Y1, r.dir, r.w, r.len, { surface: 'concrete' });
  const [l0, l1] = r.land, z1 = r.z + r.w / 2;
  b.box(P.paveCourt, (l0 + l1) / 2, Y1 / 2, r.z, l1 - l0, Y1, r.w, { surface: 'concrete' });
  const xa = r.x, xb = r.dir === '+x' ? r.x + r.len : r.x - r.len, lo = Math.min(xa, xb), hi = Math.max(xa, xb);
  // the open (south) side gets a sloped rail and a guard; the north side runs along the retaining wall
  b.add(P.rail, beamGeo(xa, Y0 + 1.0, z1 - 0.06, xb, Y1 + 1.0, z1 - 0.06, 0.06, 0.06));
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, xx = xa + (xb - xa) * t, yy = Y0 + (Y1 - Y0) * t;
    b.add(P.rail, beamGeo(xx, yy, z1 - 0.06, xx, yy + 1.0, z1 - 0.06, 0.05, 0.05));
  }
  b.collider(lo, Y0, z1 - 0.11, hi, Y1 + 1.0, z1 - 0.01, { bulletPass: true, surface: 'metal' });
  railing(b, P, 'x', z1 - 0.06, l0, l1, Y1);
}

// Covered walkway on the teaching level: a deck over each well mouth (the walkway bridges), a canopy on
// slim columns along the whole front.
function walkway(b, P) {
  const [z0, z1] = SC_WALK.z, cy = SC_WALK.canopyY;
  for (const [w0, w1] of SC_WELLS) {
    b.box(P.deck, (w0 + w1) / 2, Y2 - 0.2, (z0 + z1) / 2, w1 - w0, 0.4, z1 - z0, { surface: 'concrete' });
    boxAt(b, P.retain, w0, Y2 - 0.9, z0, w1, Y2 - 0.4, z0 + 0.5);
    boxAt(b, P.retain, w0, Y2 - 0.9, z1 - 0.5, w1, Y2 - 0.4, z1);
  }
  const [x0, x1] = SC_WALK.x;
  b.box(P.ceiling, 0, cy + 0.12, (z0 + z1) / 2 + 0.2, x1 - x0, 0.24, z1 - z0 + 0.4, { surface: 'metal' });
  boxAt(b, P.metalDark, x0, cy + 0.24, z1 + 0.25, x1, cy + 0.5, z1 + 0.4);
  for (let x = x0 + 1; x <= x1 - 1 + 1e-6; x += SC_WALK.colStep) {
    if (Math.abs(x) < 3.5) continue; // the central stair head stays clear
    // South lip. A 0.22 m post left a clear eye-line just south of it (measured 100 m
    // at z = -3.7). The deeper post fills that strip. The posts at x = ±39 stand
    // beside a planter, so they stop short of it; the neighbours still close the line.
    const byPlanter = Math.abs(Math.abs(x) - 39) < 1;
    const cz = byPlanter ? z1 - 0.32 : z1 - 0.55;
    const cd = byPlanter ? 0.36 : 0.62;
    b.box(P.rail, x, (Y2 + cy) / 2, cz, 0.34, cy - Y2, cd, { surface: 'metal' });
  }
}

// Glazed link bridge from a teaching block's corridor door to the atrium's side door (s = -1 west, +1 east).
function linkBridge(b, P, s) {
  const [w0, w1] = SC_WELLS[s < 0 ? 0 : 1], [z0, z1] = SC_BRIDGE.z, ry = SC_BRIDGE.roofY;
  b.box(P.deck, (w0 + w1) / 2, Y2 - SC_BRIDGE.t / 2, (z0 + z1) / 2, w1 - w0, SC_BRIDGE.t, z1 - z0, { surface: 'concrete' });
  boxAt(b, P.retain, w0, Y2 - 0.9, z0, w1, Y2 - SC_BRIDGE.t, z0 + 0.35);
  boxAt(b, P.retain, w0, Y2 - 0.9, z1 - 0.35, w1, Y2 - SC_BRIDGE.t, z1);
  railing(b, P, 'x', z0 + 0.05, w0, w1, Y2, { glass: true });
  railing(b, P, 'x', z1 - 0.05, w0, w1, Y2, { glass: true });
  b.box(P.ceiling, (w0 + w1) / 2, ry + 0.1, (z0 + z1) / 2, w1 - w0, 0.2, z1 - z0 + 0.6, { surface: 'metal' });
  for (const x of [w0 + 0.4, (w0 + w1) / 2, w1 - 0.4]) for (const z of [z0 + 0.1, z1 - 0.1]) {
    b.box(P.metalDark, x, (Y2 + ry) / 2, z, 0.14, ry - Y2, 0.14, { collide: false });
  }
}

// Railings along every drop a player could walk off (gaps where stairs, ramps and roof decks meet).
function railings(b, P) {
  const cuts = (lo, hi, gaps) => rectMinus([lo, hi, 0, 1], gaps.map((g) => [g[0], g[1], -1, 2])).map((r) => [r[0], r[1]]).sort((p, q) => p[0] - q[0]);
  const both = (g) => [...g, ...g.map(mirrorRect).map((r) => [r[0], r[1]])];
  const stairGap = (k) => [SC_STAIRS[k][0] - SC_STAIRS[k][4] / 2 - 0.2, SC_STAIRS[k][0] + SC_STAIRS[k][4] / 2 + 0.2];
  const lowBase = stairGap(0), midBase = stairGap(2), topBase = stairGap(4);
  const ctr = [-3.2, 3.2], side = [-18.2, -13.8], land = [-19, -16], deck = [PV[0], PV[1]];
  const edge = (z, y, lo, hi, gaps, solid) => {
    for (const [a, c] of cuts(lo, hi, gaps)) {
      if (solid) parapet(b, P, 'x', z, a, c, y, solid, P.retain); else railing(b, P, 'x', z + 0.1, a, c, y);
    }
  };
  // the base columns (outside the blocks, |x| > 46) get solid parapets: no straight line runs down the hill
  for (const s of [-1, 1]) {
    const lo = s < 0 ? -60 : 46, hi = s < 0 ? -46 : 60, sg = (g) => (s < 0 ? g : [-g[1], -g[0]]);
    // 1.85 m is above eye height (1.64). The old 1.3 m parapet and the glass infill
    // left a shot from these edges onto the next terrace, up to 76 m.
    edge(16.85, Y1, lo, hi, [sg(lowBase)], 1.85);
    edge(-3.38, Y2, lo, hi, [sg(midBase)], 1.85);
    edge(-27.15, Y3, lo, hi, [sg(topBase)], SC_RAIL.h);
  }
  edge(16.95, Y1, -46, 46, both([land]).concat([ctr]), 1.85);
  edge(-3.38, Y2, -46, 46, both([side, deck]).concat([ctr]), 1.85);
  // A post in the middle of each stair opening. The opening stays walkable on both
  // sides; the post stops the shot that ran through the middle of the gap.
  const newel = (x, y, z) => b.box(P.retain, x, y + 0.925, z, 2.2, 1.85, 0.3, { surface: 'concrete' });
  for (const s of [-1, 1]) {
    newel(s * SC_STAIRS[0][0], Y1, 16.85);
    newel(s * SC_STAIRS[2][0], Y2, -3.38);
    newel(s * 16, Y2, -3.38);
  }
  newel(0, Y1, 16.95);
  newel(0, Y2, -3.38);
  for (const s of [-1, 1]) {
    const [w0, w1] = SC_WELLS[s < 0 ? 0 : 1];
    railing(b, P, 'x', SC_WALK.z[0] + 0.05, w0, w1, Y2);
    parapet(b, P, 'x', -27.15, w0, w1, Y3, SC_RAIL.h, P.retain);
  }
  railing(b, P, 'x', 44.85, -18, 18, Y0);
  for (const s of [-1, 1]) railing(b, P, 'x', 44.85, s < 0 ? -60 : 46, s < 0 ? -46 : 60, Y0);
}
