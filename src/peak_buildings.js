// Multi-storey West Lookout Building (1F/2F/3F/Top Viewing Deck y=16..28), East Tram Terminus &
// double-height vaulted Tram Shed (1F/2F/Roof y=16..24), and Glazed Plaza Skybridge (y=20).
import { crownGeometry } from './peak_crown.js';
import { slab, wallRun } from './prefabs_large.js';
import { noCast } from './peak_far.js';
import { addStair } from './peak_terrain.js';
import { signFace } from './peak_signs.js';
import { PEAK_LEVELS as L, PEAK_STAIRS } from './peak_config.js';
import { PEAK_ROOMS } from './peak_indoor.js';
import { dressFacades, onWall, wallXZ } from './peak_arch.js';
import { buildInteriors } from './peak_interior.js';
import { registryOf } from './destruct_registry.js';

// Every wall of the two buildings as it is built: { axis, at, a0, a1, y0, h, t, ops, out, ins, bays }. out is the
// side the open air is on (+1 / -1 across the wall, 0 for a wall between two rooms), ins the sides with a room.
// The architecture (src/peak_arch.js) and the interiors (src/peak_interior.js) are dressed from this list.
const WALLS = [];
function wall(b, P, mat, axis, at, a0, a1, y0, h, t, ops, out, ins = out ? [-out] : [-1, 1]) {
  wallRun(b, mat, axis, at, a0, a1, y0, h, t, ops, { surface: 'concrete', frame: P.frame });
  WALLS.push({ axis, at, a0, a1, y0, h, t, ops, out, ins, bays: [] });
}

// Shop front on a blank stretch of wall: a room seen through two panes between bronze frames (the pane's
// plane is the room's opening, src/peak_arch_mats.js shopRoom), a stone stall riser, a canopy with a lit soffit
// and a generic trade board standing on its front edge. Drawn only.
function shopfrontBay(b, M, P, axis, at, c, w, y0, out, signKey) {
  const ax = axis === 'z' ? 'z' : 'x', rec = WALLS.find((q) => q.axis === ax && q.at === at && q.y0 === y0);
  if (rec) rec.bays.push({ c, w });
  const face = at + out * 0.19, h = 2.75, riser = 0.44, mid = y0 + (riser + h) / 2, gh = h - riser;
  onWall(b, noCast(P.shopInterior), ax, face + out * 0.012, c, mid, w - 0.08, gh, 0.02);
  for (const e of [-1, 1]) {
    onWall(b, P.glazing, ax, face + out * 0.07, c + (e * w) / 4, mid, w / 2 - 0.1, gh - 0.06, 0.03);
    onWall(b, P.frame, ax, face + out * 0.07, c + (e * w) / 2, y0 + h / 2, 0.09, h, 0.14);
  }
  onWall(b, P.frame, ax, face + out * 0.07, c, mid, 0.06, gh, 0.12);
  onWall(b, P.frame, ax, face + out * 0.07, c, y0 + h + 0.04, w + 0.09, 0.1, 0.14);
  onWall(b, P.paveBand, ax, face + out * 0.08, c, y0 + riser / 2, w + 0.09, riser, 0.16);
  onWall(b, noCast(P.canopyBronze), ax, face + out * 1.15, c, y0 + h + 0.35, w + 0.4, 0.12, 2.3);
  onWall(b, noCast(P.frame), ax, face + out * 2.3, c, y0 + h + 0.33, w + 0.44, 0.2, 0.05);
  const reg = registryOf(b);
  for (const e of [-1, 0, 1]) {
    const draw = () => onWall(b, P.lamp, ax, face + out * 1.3, c + e * w * 0.3, y0 + h + 0.28, 0.16, 0.02, 0.16);
    if (reg) reg.decor('lampFit', reg.capture(draw)); else draw();
  }
  const [sx, sz] = wallXZ(ax, face + out * 2.26, c);
  onWall(b, noCast(P.frame), ax, face + out * 2.26, c, y0 + h + 0.7, 2.0, 0.56, 0.05);
  signFace(b, M, signKey, sx, y0 + h + 0.7, sz, 1.9, 0.46, ax === 'z' ? (out > 0 ? Math.PI / 2 : -Math.PI / 2) : (out > 0 ? 0 : Math.PI));
}

// Low viewing balustrade (1.15 m high, bulletPass: true above 0.36 m stone kerb).
function viewingBalustrade(b, M, P, axis, at, a0, a1, y) {
  const len = a1 - a0, mid = (a0 + a1) / 2, rail = noCast(P.galv);
  if (axis === 'x') {
    slab(b, P.paveBand, a0, y, at - 0.12, a1, y + 0.36, at + 0.12, { surface: 'stone' });
    b.box(rail, mid, y + 1.12, at, len, 0.06, 0.07, { collide: false });
    b.box(P.glazing, mid, y + 0.72, at, len - 0.1, 0.68, 0.03, { collide: false });
    const n = Math.max(1, Math.round(len / 2.8));
    for (let i = 0; i <= n; i++) b.box(rail, a0 + (len * i) / n, y + 0.74, at, 0.07, 0.76, 0.07, { collide: false });
    b.collider(a0, y + 0.36, at - 0.08, a1, y + 1.15, at + 0.08, { bulletPass: true, surface: 'metal' });
  } else {
    slab(b, P.paveBand, at - 0.12, y, a0, at + 0.12, y + 0.36, a1, { surface: 'stone' });
    b.box(rail, at, y + 1.12, mid, 0.07, 0.06, len, { collide: false });
    b.box(P.glazing, at, y + 0.72, mid, 0.03, 0.68, len - 0.1, { collide: false });
    const n = Math.max(1, Math.round(len / 2.8));
    for (let i = 0; i <= n; i++) b.box(rail, at, y + 0.74, a0 + (len * i) / n, 0.07, 0.76, 0.07, { collide: false });
    b.collider(at - 0.08, y + 0.36, a0, at + 0.08, y + 1.15, a1, { bulletPass: true, surface: 'metal' });
  }
}

// Floor slabs assembled from non-overlapping rectangles around a stairwell hole (each slab cx,cz stays solid).
function floorAroundStair(b, mat, x0, x1, z0, z1, hole, yTop, thick = 0.32) {
  const yBot = yTop - thick;
  slab(b, mat, x0, yBot, z0, x1, yTop, hole.z0, { surface: 'concrete' });
  slab(b, mat, x0, yBot, hole.z1, x1, yTop, z1, { surface: 'concrete' });
  slab(b, mat, x0, yBot, hole.z0, hole.x0, yTop, hole.z1, { surface: 'concrete' });
  slab(b, mat, hole.x1, yBot, hole.z0, x1, yTop, hole.z1, { surface: 'concrete' });
}

function buildWestLookout(b, M, P) {
  const x0 = -56, x1 = -26, z0 = -22, z1 = 10, T1 = 0.19, T2 = 0.18;

  // 1F Retail Arcade (y = 16 -> 20)
  wall(b, P, P.tileLookout, 'z', x0, z0, z1, L.plazaY, 4.0, 0.38, [
    { c: -6, w: 6.4, y: 0, h: 3.1 }, // West entry from Harlech Terrace
    { c: -16, w: 3.4, y: 0.9, h: 2.2 }, { c: 4, w: 3.6, y: 0.9, h: 2.2 },
  ], -1);
  wall(b, P, P.tileLookout, 'z', x1, z0, z1, L.plazaY, 4.0, 0.38, [
    { c: -13, w: 4.8, y: 0, h: 3.1 }, // Plaza doors flanking shopfront bays
    { c: -1, w: 4.8, y: 0, h: 3.1 },
  ], 1);
  wall(b, P, P.tileLookout, 'x', z1, x0 + T1, x1 - T1, L.plazaY, 4.0, 0.38, [
    { c: -41, w: 5.8, y: 0, h: 3.1 }, // South arcade entry from Findlay stairs
  ], 1);
  wall(b, P, P.tileLookout, 'x', z0, x0 + T1, x1 - T1, L.plazaY, 4.0, 0.38, [
    { c: -48, w: 4.2, y: 0.9, h: 2.2 },
    { c: -40, w: 4.8, y: 0, h: 3.1 }, // North door toward Lugard Link
    { c: -32, w: 4.2, y: 0.9, h: 2.2 },
  ], -1);
  // Inhabited glass shopfronts & projecting canopies on Plaza & South facades
  shopfrontBay(b, M, P, 'z', x1, -7.0, 4.2, L.plazaY, 1, 'tea');
  shopfrontBay(b, M, P, 'z', x1, 5.2, 4.2, L.plazaY, 1, 'books');
  shopfrontBay(b, M, P, 'x', z1, -49.5, 4.6, L.plazaY, 1, 'cafe');
  shopfrontBay(b, M, P, 'x', z1, -32.5, 4.6, L.plazaY, 1, 'souvenirs');

  // 1F columns & retail counter cover
  for (const cx of [-49, -35]) for (const cz of [-14, 2]) {
    slab(b, P.paveBand, cx - 0.36, L.plazaY, cz - 0.36, cx + 0.36, L.upperY, cz + 0.36, { surface: 'concrete' });
  }
  slab(b, P.paveBand, -38.5, L.plazaY, -10.5, -37.2, L.plazaY + 1.05, -4.5, { surface: 'stone' });

  // 2F Viewing Gallery (y = 20 -> 24) around interior stair hole2W
  const hole2 = { x0: -48.0, x1: -44.0, z0: -2.2, z1: 5.2 };
  floorAroundStair(b, P.indoorFloor, x0 + T1, x1 - T1, z0 + T1, z1 - T1, hole2, L.upperY);
  viewingBalustrade(b, M, P, 'z', hole2.x0, hole2.z0, hole2.z1, L.upperY);
  viewingBalustrade(b, M, P, 'z', hole2.x1, hole2.z0, hole2.z1, L.upperY);
  // Exterior Plaza stair landing (y = 20)
  slab(b, P.pavePlaza, -25.8, L.upperY - 0.32, 4.2, -22.2, L.upperY, 10.0, { surface: 'stone' });

  wall(b, P, P.tileLookout, 'z', x0, z0, z1, L.upperY, 4.0, 0.36, [
    { c: -14, w: 4.2, y: 1.0, h: 2.1 }, { c: -4, w: 4.4, y: 1.0, h: 2.1 }, { c: 5, w: 4.0, y: 1.0, h: 2.1 },
  ], -1);
  wall(b, P, P.tileLookout, 'z', x1, z0, z1, L.upperY, 4.0, 0.36, [
    { c: -10, w: 10.0, y: 0, h: 3.2 }, // Open balcony overlooking Central Plaza
    { c: 7.2, w: 4.8, y: 0, h: 3.2 },   // Open entry to Plaza Skybridge & exterior stair
  ], 1);
  viewingBalustrade(b, M, P, 'z', x1 - 0.32, -15.0, -5.0, L.upperY);
  wall(b, P, P.tileLookout, 'x', z0, x0 + T2, x1 - T2, L.upperY, 4.0, 0.36, [
    { c: -41, w: 14.0, y: 0.9, h: 2.2 },
  ], -1);
  wall(b, P, P.tileLookout, 'x', z1, x0 + T2, x1 - T2, L.upperY, 4.0, 0.36, [
    { c: -41, w: 10.0, y: 0.9, h: 2.2 },
  ], 1);
  slab(b, P.paveBand, -40.5, L.upperY, -16.5, -35.0, L.upperY + 1.02, -15.4, { surface: 'stone' });

  // 3F Roof Deck (y = 24) split at x = -41 around TWO roof stairwells
  const holeRA = { x0: -52.3, x1: -48.7, z0: -12.4, z1: -4.8 };
  const holeRB = { x0: -32.3, x1: -28.7, z0: -5.2, z1: 2.4 };
  floorAroundStair(b, P.pavePlaza, x0 + 0.4, -41.0, z0 + 0.4, z1 - 0.4, holeRA, L.roofY);
  floorAroundStair(b, P.pavePlaza, -41.0, x1 - 0.4, z0 + 0.4, z1 - 0.4, holeRB, L.roofY);
  viewingBalustrade(b, M, P, 'z', holeRA.x1, holeRA.z0, holeRA.z1, L.roofY);
  viewingBalustrade(b, M, P, 'x', holeRA.z1, holeRA.x0, holeRA.x1, L.roofY);
  viewingBalustrade(b, M, P, 'z', holeRB.x0, holeRB.z0, holeRB.z1, L.roofY);
  viewingBalustrade(b, M, P, 'x', holeRB.z1, holeRB.x0, holeRB.x1, L.roofY);
  // 3F Perimeter viewing rails + West anti-spawncamp screen
  slab(b, P.stuccoSlate, x0 + 0.4, L.roofY, z0 + 0.4, x0 + 0.9, L.roofY + 2.35, z1 - 0.4, { surface: 'concrete' });
  viewingBalustrade(b, M, P, 'z', x1 - 0.55, z0 + 0.5, z1 - 0.5, L.roofY);
  viewingBalustrade(b, M, P, 'x', z0 + 0.55, x0 + 0.9, x1 - 0.5, L.roofY);
  viewingBalustrade(b, M, P, 'x', z1 - 0.55, x0 + 0.9, x1 - 0.5, L.roofY);
  slab(b, P.stuccoSlate, -53.0, L.roofY, 4.0, -48.5, L.roofY + 1.2, 7.5, { surface: 'metal' });

  // Top Viewing Deck (y = 28, cantilevered steel-and-glass observation crown x = -46..-28, z = -12..+0.5)
  slab(b, P.pavePlaza, -46.0, L.topDeckY - 0.36, -12.0, -28.0, L.topDeckY, 0.5, { surface: 'stone' });
  // Flared architectural bronze soffit overhang & support piers from 3F (clear of stairs)
  b.box(noCast(P.canopyBronze), -37.0, L.topDeckY - 0.48, -5.75, 20.6, 0.24, 15.0, { collide: false });
  b.add(noCast(P.canopyBronze), crownGeometry()); // the crescent the deck sits in (src/peak_crown.js)
  for (const px of [-45.4, -28.6]) for (const pz of [-11.4, -0.1]) {
    slab(b, P.stuccoSlate, px - 0.35, L.roofY, pz - 0.35, px + 0.35, L.topDeckY - 0.36, pz + 0.35, { surface: 'metal' });
  }
  viewingBalustrade(b, M, P, 'z', -45.85, -11.9, 0.4, L.topDeckY);
  viewingBalustrade(b, M, P, 'z', -28.15, -11.9, 0.4, L.topDeckY);
  viewingBalustrade(b, M, P, 'x', -11.85, -45.8, -40.2, L.topDeckY);
  viewingBalustrade(b, M, P, 'x', -11.85, -35.8, -28.2, L.topDeckY);
  viewingBalustrade(b, M, P, 'x', 0.35, -45.8, -38.8, L.topDeckY);
  viewingBalustrade(b, M, P, 'x', 0.35, -34.2, -28.2, L.topDeckY);
  // Central skylight cover & viewing plinth on Top Deck
  // (the brass marker stands on the plinth's north edge; it used to hang 1 m over the open deck at z = -10.8)
  slab(b, P.stuccoSlate, -39.5, L.topDeckY, -8.5, -35.0, L.topDeckY + 1.05, -4.5, { surface: 'metal' });
  b.box(P.brass, -37.2, L.topDeckY + 1.05 + 0.19, -8.2, 0.24, 0.38, 0.42, { collide: false });

}

function buildEastTerminus(b, M, P) {
  const x0 = 26, x1 = 46, xShed = 64, z0 = -26, z1 = 12, T1 = 0.19, T2 = 0.18;

  // 1F Ticket Hall West Wing (x = 26..46, y = 16 -> 20)
  wall(b, P, P.tileTerminus, 'z', x0, z0, z1, L.plazaY, 4.0, 0.38, [
    { c: -18, w: 4.8, y: 0, h: 3.1 },
    { c: -2, w: 5.2, y: 0, h: 3.1 },
  ], -1);
  wall(b, P, P.tileTerminus, 'z', x1, z0, z1, L.plazaY, 4.0, 0.38, [
    { c: -18, w: 5.2, y: 0, h: 3.1 }, // Wide arches into Tram Shed platform
    { c: -5, w: 5.4, y: 0, h: 3.1 },
    { c: 6, w: 4.4, y: 0, h: 3.1 },
  ], 0);
  wall(b, P, P.tileTerminus, 'x', z1, x0 + T1, x1 - T1, L.plazaY, 4.0, 0.38, [
    { c: 34, w: 5.2, y: 0, h: 3.1 },
  ], 1);
  wall(b, P, P.tileTerminus, 'x', z0, x0 + T1, x1 - T1, L.plazaY, 4.0, 0.38, [
    { c: 31, w: 4.0, y: 0, h: 3.1 },
    { c: 40, w: 4.2, y: 0.9, h: 2.2 },
  ], -1);
  shopfrontBay(b, M, P, 'z', x0, -10.5, 4.2, L.plazaY, -1, 'info');
  shopfrontBay(b, M, P, 'z', x0, 5.0, 4.2, L.plazaY, -1, 'snacks');
  slab(b, P.paveBand, 31.0, L.plazaY, -11.5, 34.5, L.plazaY + 1.05, -7.0, { surface: 'stone' });

  // 2F Concourse Mezzanine (y = 20 -> 24) around interior stair hole2E
  const hole2 = { x0: 33.1, x1: 36.9, z0: 0.3, z1: 7.7 };
  floorAroundStair(b, P.indoorFloor, x0 + T1, x1 - T1, z0 + T1, z1 - T1, hole2, L.upperY);
  viewingBalustrade(b, M, P, 'z', hole2.x0, hole2.z0, hole2.z1, L.upperY);
  viewingBalustrade(b, M, P, 'z', hole2.x1, hole2.z0, hole2.z1, L.upperY);
  slab(b, P.pavePlaza, 22.2, L.upperY - 0.32, 4.2, 25.8, L.upperY, 10.0, { surface: 'stone' });

  wall(b, P, P.tileTerminus, 'z', x0, z0, z1, L.upperY, 4.0, 0.36, [
    { c: -10, w: 10.0, y: 0, h: 3.2 },
    { c: 7.2, w: 4.8, y: 0, h: 3.2 },
  ], -1);
  viewingBalustrade(b, M, P, 'z', x0 + 0.32, -15.0, -5.0, L.upperY);
  wall(b, P, P.tileTerminus, 'z', x1, z0, z1, L.upperY, 4.0, 0.36, [
    { c: -12, w: 14.0, y: 0, h: 3.2 }, // Open mezzanine balcony overlooking Tram Shed
  ], 0, [-1]);
  viewingBalustrade(b, M, P, 'z', x1 - 0.32, -19.0, -5.0, L.upperY);
  wall(b, P, P.tileTerminus, 'x', z0, x0 + T2, x1 - T2, L.upperY, 4.0, 0.36, [
    { c: 36, w: 10.0, y: 0.9, h: 2.2 },
  ], -1);
  wall(b, P, P.tileTerminus, 'x', z1, x0 + T2, x1 - T2, L.upperY, 4.0, 0.36, [
    { c: 35, w: 8.0, y: 0.9, h: 2.2 },
  ], 1);

  // Roof Terrace (y = 24) split at z = -7.0 around TWO roof stairwells
  const holeRN = { x0: 29.2, x1: 32.8, z0: -20.8, z1: -13.3 };
  const holeRS = { x0: 39.2, x1: 42.8, z0: 0.5, z1: 8.7 };
  floorAroundStair(b, P.pavePlaza, x0 + 0.4, x1 - 0.4, z0 + 0.4, -7.0, holeRN, L.roofY);
  floorAroundStair(b, P.pavePlaza, x0 + 0.4, x1 - 0.4, -7.0, z1 - 0.4, holeRS, L.roofY);
  viewingBalustrade(b, M, P, 'z', holeRN.x1, holeRN.z0, holeRN.z1, L.roofY);
  viewingBalustrade(b, M, P, 'x', holeRN.z0, holeRN.x0, holeRN.x1, L.roofY);
  viewingBalustrade(b, M, P, 'z', holeRS.x0, holeRS.z0, holeRS.z1, L.roofY);
  viewingBalustrade(b, M, P, 'x', holeRS.z1, holeRS.x0, holeRS.x1, L.roofY);
  viewingBalustrade(b, M, P, 'z', x0 + 0.55, z0 + 0.5, z1 - 0.5, L.roofY);
  viewingBalustrade(b, M, P, 'z', x1 - 0.55, z0 + 0.5, z1 - 0.5, L.roofY);
  viewingBalustrade(b, M, P, 'x', z0 + 0.55, x0 + 0.5, x1 - 0.5, L.roofY);
  viewingBalustrade(b, M, P, 'x', z1 - 0.55, x0 + 0.5, x1 - 0.5, L.roofY);
  slab(b, P.stuccoSlate, 34.0, L.roofY, -9.5, 38.5, L.roofY + 1.25, -5.0, { surface: 'metal' });

  // Double-height Vaulted Open-North Tram Shed (x = 46..64, z = -26..+12, height 16 -> 24.8)
  wall(b, P, P.tileTerminus, 'z', xShed, z0, z1, L.plazaY, 8.0, 0.38, [
    { c: -16, w: 5.2, y: 0, h: 3.2 }, // East entries from East Ridge Terrace
    { c: 2, w: 5.6, y: 0, h: 3.2 },
    { c: -7, w: 6.0, y: 4.5, h: 2.4 },
  ], 1);
  wall(b, P, P.tileTerminus, 'x', z1, x1 + T1, xShed - T1, L.plazaY, 8.0, 0.38, [
    { c: 55, w: 6.4, y: 0, h: 3.4 }, // South entry from Findlay E
  ], 1);
  // North Tram Portal (z = -26): wide open portal (x = 48..62, y = 16..24)
  wall(b, P, P.tileTerminus, 'x', z0, x1 + T1, xShed - T1, L.plazaY, 8.0, 0.38, [
    { c: 55, w: 14.0, y: 0, h: 7.4 },
  ], -1);
  // Vaulted standing-seam metal shed roof (two side wings + raised clerestory skylight monitor)
  slab(b, P.canopyMetal, 46.2, L.roofY, z0 - 0.4, 52.6, L.roofY + 0.36, z1 + 0.4, { surface: 'metal' });
  slab(b, P.canopyMetal, 57.4, L.roofY, z0 - 0.4, xShed + 0.4, L.roofY + 0.36, z1 + 0.4, { surface: 'metal' });
  slab(b, P.canopyBronze, 51.8, L.roofY + 1.15, z0 - 0.4, 58.2, L.roofY + 1.48, z1 + 0.4, { surface: 'metal' });
  for (const rz of [-25, -16, -7, 2, 11]) {
    b.box(noCast(P.stuccoSlate), 55.0, L.roofY - 0.15, rz, 18.0, 0.35, 0.35, { collide: false });
    b.box(noCast(P.stuccoSlate), 52.2, L.roofY + 0.65, rz, 0.25, 1.1, 0.28, { collide: false });
    b.box(noCast(P.stuccoSlate), 57.8, L.roofY + 0.65, rz, 0.25, 1.1, 0.28, { collide: false });
  }
}

function buildSkybridge(b, M, P) {
  // Glazed Elevated Plaza Skybridge linking West Lookout 2F (-26) and East Terminus 2F (+26) at y = 20, z = +5..+10
  slab(b, P.pavePlaza, -25.82, L.upperY - 0.34, 5.0, 25.82, L.upperY, 10.0, { surface: 'stone' });
  viewingBalustrade(b, M, P, 'x', 5.15, -22.2, 22.2, L.upperY);
  viewingBalustrade(b, M, P, 'x', 9.85, -25.5, 25.5, L.upperY);
  b.box(noCast(P.canopyBronze), 0, L.upperY + 3.15, 7.5, 51.6, 0.16, 5.4, { collide: false });
  for (const px of [-14.0, 14.0]) {
    slab(b, P.stuccoSlate, px - 0.45, L.plazaY, 5.3, px + 0.45, L.upperY - 0.34, 6.1, { surface: 'concrete' });
    slab(b, P.stuccoSlate, px - 0.45, L.plazaY, 8.9, px + 0.45, L.upperY - 0.34, 9.7, { surface: 'concrete' });
  }
  for (const px of [-9.5, 0, 9.5]) {
    slab(b, P.paveBand, px - 1.2, L.upperY, 7.0, px + 1.2, L.upperY + 0.88, 7.9, { surface: 'stone' });
  }
}

// Ceiling fittings: the same list the indoor lamp light is computed from (src/peak_indoor.js).
function ceilingLamps(b, P) {
  const reg = registryOf(b);
  for (const room of PEAK_ROOMS) {
    for (const [x, y, z] of room.lamps) {
      const draw = () => b.box(P.lamp, x, y, z, 2.4, 0.06, 0.5, { collide: false });
      if (reg) reg.decor('lampFit', reg.capture(draw)); else draw();
    }
  }
}

export function buildBuildings(b, M, P) {
  WALLS.length = 0;
  ceilingLamps(b, P);
  buildWestLookout(b, M, P);
  buildEastTerminus(b, M, P);
  buildSkybridge(b, M, P);
  for (const s of PEAK_STAIRS.filter((q) => q.y0 >= L.plazaY)) {
    addStair(b, P.stairStone, P.galv, s.x, s.z, s.y0, s.y1, s.dir, s.w, noCast(P.nosing));
  }
  dressFacades(b, M, P, WALLS);
  buildInteriors(b, M, P, WALLS);
}
