// Fixed interior structure of the Hillside School blocks (src/school_blocks.js makes the shells): the atrium
// gallery with its glass balustrade, the two atrium stairs, the lift core and the canteen servery; the
// partition between the art and music rooms; the learner pool (raised deck, wading-depth water, lane
// ropes); and the ceiling light panels of every room.
import { stairRun } from './school_ground.js';
import { flatRect, wallQuad, boxAt, railing, sidesBox } from './school_geo.js';
import { SC_ATRIUM, SC_PAVILION, SC_HALL, SC_SHELL } from './school_config.js';
import { SC_ROOFLIGHT } from './school_day.js';
import { FIT, fitPanel } from './school_fit.js';
import { registryOf } from './destruct_registry.js';
import { laneRopes } from './school_pool.js';
import { fanConduit } from './school_steel.js';

export const SC_LAMP_DROP = 0.45; // how far a hall fitting hangs under the roof deck
export const SC_LAMP_FRAME = 0.03;   // m a ceiling fitting's frame stands below the ceiling

export function buildRooms(b, P, blocks) {
  atriumInside(b, P);
  partition(b, P);
  pool(b, P);
  for (const blk of blocks) for (const v of blk.voids) if (v[6] && v[6] !== 'door') lights(b, P, v);
  const g = (u) => Math.round(u / 3.2) * 3.2; // the fans' places: src/school_models.js
  for (const blk of blocks) for (const v of blk.voids) if (v[6] === 'class' || v[6] === 'lab') fanConduit(b, P, v, [g((v[0] + v[1]) / 2 - 1.7), g((v[0] + v[1]) / 2 + 1.7)], g((v[4] + v[5]) / 2));
}

function atriumInside(b, P) {
  const A = SC_ATRIUM, h = A.hall, g = A.gallery, y = g.y, yb = y - g.t;
  const x0 = h[0], x1 = h[1], z0 = h[4], z1 = g.z1;
  b.collider(x0, yb, z0, x1, y, z1, { surface: 'concrete', foot: 'interior' });
  flatRect(b, P.hallFloor, x0, x1, z0, z1, y);
  flatRect(b, P.ceilIn, x0, x1, z0, z1, yb, false);
  lights(b, P, [x0, x1, A.y0, yb, z0, z1]); // fittings under the gallery
  wallQuad(b, P.plaster, x0, z1, x1, z1, yb, y); // the slab edge faces the hall (south)
  const sx = A.stairX, sw = A.stairW, inner = sx - sw / 2;
  railing(b, P, 'x', z1 + 0.05, -inner, inner, y, { glass: true });
  for (const s of [-1, 1]) {
    stairRun(b, P, s * sx, A.stairZ, A.y0, y, sw);
  }
  const [c0, c1, cz0, cz1] = A.core;
  b.box(P.core, (c0 + c1) / 2, (A.y0 + h[3]) / 2, (cz0 + cz1) / 2, c1 - c0, h[3] - A.y0, cz1 - cz0, { surface: 'concrete' });
  // lift doors: a steel architrave, two brushed leaves with the gap between them, a lit indicator and a call plate
  for (const [fy, fz, d] of [[A.y0, cz1, 1], [y, cz0, -1]]) {
    const part = (mat, x0, x1, y0, y1, t0, t1) => boxAt(b, mat, x0, fy + y0, Math.min(fz + d * t0, fz + d * t1), x1, fy + y1, Math.max(fz + d * t0, fz + d * t1));
    part(P.metalDark, -0.95, 0.95, 0, 2.45, 0, 0.03);
    for (const e of [-1, 1]) part(P.steelIn, Math.min(e * 0.012, e * 0.8), Math.max(e * 0.012, e * 0.8), 0.02, 2.22, 0.03, 0.045);
    part(P.light, -0.3, 0.3, 2.27, 2.39, 0.03, 0.04);
    part(P.steelIn, 1.12, 1.24, 1.0, 1.3, 0, 0.015);
    part(P.light, 1.165, 1.195, 1.17, 1.2, 0.015, 0.02);
  }
  // canteen servery under the gallery: counter with a steel top, shutters half down on the back wall
  b.box(P.timber, 0, A.y0 + 0.47, -23.8, 14, 0.94, 0.7, { surface: 'wood' });
  boxAt(b, P.rail, -7.05, A.y0 + 0.94, -24.2, 7.05, A.y0 + 0.98, -23.4);
  boxAt(b, P.shutter, -6.5, A.y0 + 1.3, z0, 6.5, yb - 0.2, z0 + 0.06);
  servery(b, P, A.y0, yb, z0);
}

// What makes the servery a servery (drawn only): the hatch in four bays between steel guides under a shutter box,
// a steel sill, a three-tube tray slide on brackets along the counter front and a kick plinth under it.
function servery(b, P, y0, yb, z0) {
  const zf = -23.45, top = y0 + 0.98;
  for (let i = 0; i <= 4; i++) { const x = -6.5 + i * 3.25; boxAt(b, P.rail, x - 0.045, y0 + 1.22, z0, x + 0.045, yb - 0.2, z0 + 0.1); }
  boxAt(b, P.steelIn, -6.62, yb - 0.5, z0, 6.62, yb - 0.02, z0 + 0.26);
  boxAt(b, P.rail, -6.56, y0 + 1.22, z0, 6.56, y0 + 1.3, z0 + 0.16);
  boxAt(b, P.metalDark, -7, y0, zf, 7, y0 + 0.11, zf + 0.006);
  boxAt(b, P.rail, -7.07, top - 0.05, zf - 0.02, 7.07, top, zf + 0.035);          // the top's turned-down front edge
  for (const dz of [0.1, 0.2, 0.3]) boxAt(b, P.rail, -6.9, y0 + 0.86, zf + dz - 0.013, 6.9, y0 + 0.886, zf + dz + 0.013);
  for (let x = -6.8; x <= 6.81; x += 1.7) {
    boxAt(b, P.rail, x - 0.015, y0 + 0.835, zf, x + 0.015, y0 + 0.86, zf + 0.33);
    boxAt(b, P.rail, x - 0.015, y0 + 0.66, zf, x + 0.015, y0 + 0.835, zf + 0.02);
  }
}

// Art room / music room partition with a wide opening.
function partition(b, P) {
  const C = SC_PAVILION, x = C.partition, [g0, g1] = C.partitionGap, z0 = C.rect[2] + SC_SHELL.wall, z1 = C.rect[3] - SC_SHELL.wall, top = C.y1 - 0.4;
  for (const [a, c] of [[z0, g0], [g1, z1]]) b.box(P.plasterWarm, x, (C.y0 + top) / 2, (a + c) / 2, 0.2, top - C.y0, c - a, { surface: 'concrete' });
  b.box(P.plasterWarm, x, top - 0.4, (g0 + g1) / 2, 0.2, 0.8, g1 - g0, { collide: false });
}

// Learner pool in the pool hall: a deck raised by deck m round a wading-depth basin.
function pool(b, P) {
  const H = SC_HALL, p = H.pool, [px0, px1, pz0, pz1] = p.rect, d = p.deck;
  const hx0 = -H.rect[1] + SC_SHELL.wall, hx1 = -H.rect[0] - SC_SHELL.wall, hz0 = H.rect[2] + SC_SHELL.wall, hz1 = H.rect[3] - SC_SHELL.wall;
  // deck pieces round the basin, kept 1.5 m off the door walls so the doors open onto the hall floor
  const deck = [[hx0 + 1.5, hx1 - 1.5, hz0 + 3, pz0], [hx0 + 1.5, hx1 - 1.5, pz1, hz1 - 1.2], [hx0 + 1.5, px0, pz0, pz1], [px1, hx1 - 1.5, pz0, pz1]];
  for (const [x0, x1, z0, z1] of deck) {
    b.collider(x0, 0, z0, x1, d, z1, { surface: 'concrete', foot: 'tile' });
    flatRect(b, P.poolDeck, x0, x1, z0, z1, d);
    wallQuad(b, P.kerb, x0, z0, x1, z0, 0, d); wallQuad(b, P.kerb, x1, z0, x1, z1, 0, d);
    wallQuad(b, P.kerb, x1, z1, x0, z1, 0, d); wallQuad(b, P.kerb, x0, z1, x0, z0, 0, d);
  }
  flatRect(b, P.poolTile, px0, px1, pz0, pz1, 0.01);
  P.water.userData.waterDepth = p.water - 0.01;
  flatRect(b, P.water, px0, px1, pz0, pz1, p.water);
  laneRopes(b, P);
}

// Ceiling light panels of a room void, on a world grid of 3.2 m (the indoor finishes draw the pool of light
// under each: school_surface.js POOL).
function lights(b, P, v) {
  const [x0, x1, y0, y1, z0, z1] = v, G = 3.2, w = 1.2, d = 0.6, F = SC_LAMP_FRAME, reg = registryOf(b), hall = y1 - y0 > 6;
  for (let i = Math.ceil(x0 / G - 0.2); (i + 0.5) * G < x1 - 0.7; i++) for (let k = Math.ceil(z0 / G - 0.3); (k + 0.5) * G < z1 - 0.4; k++) {
    const cx = (i + 0.5) * G, cz = (k + 0.5) * G;
    // a recessed louvre fitting: its white frame stands SC_LAMP_FRAME below the tiles, the dark housing shows only when the louvre is shot out
    // under a hall's deck the fitting is a steel body hung SC_LAMP_DROP down on two rods; in a room it sits in the tiles
    const [rx0, rx1, rz0, rz1] = SC_ROOFLIGHT.rect, hung = hall && !(y1 === SC_ROOFLIGHT.y && cx > rx0 && cx < rx1 && cz > rz0 && cz < rz1); // none hangs under the rooflight's glass
    const D = hung ? SC_LAMP_DROP : 0, B = hung ? 0.08 : F, yb = y1 - D;
    sidesBox(b, P.steelIn, cx - w / 2, yb - B, cz - d / 2, cx + w / 2, yb, cz + d / 2);
    if (hung) { flatRect(b, P.steelIn, cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, yb); for (const s of [-1, 1]) boxAt(b, P.rail, cx + s * 0.45 - 0.008, yb, cz - 0.008, cx + s * 0.45 + 0.008, y1, cz + 0.008); }
    flatRect(b, P.metalDark, cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, yb - 0.004, false);
    const draw = () => b.add(P.fit, fitPanel(FIT.lamp, [cx - w / 2, yb - B - 0.002, cz - d / 2], [1, 0, 0], [0, 0, 1], w, d)); // the louvre and tubes, lit by its own state (scLampK)
    if (reg) reg.decor('lampFit', reg.capture(draw)); else draw();
  }
}
