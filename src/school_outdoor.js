// Outdoor dressing and cover of the Hillside School map: the bus loop (planted island with a closed
// waiting pavilion, drop-off canopy, parked bus), the plazas of the top terrace, the staggered cover along
// the covered walkway, the planted light wells, the terrace court with its hoops, the lower pool deck, room
// and level signs, the SUMMER BREAK banner, and trees and shrubs on the terraces and slope edges.
// Cover is placed so that no straight line runs the length of a lane (test/school_map.test.mjs measures it).
import { flatRect, boxAt, parapet } from './school_geo.js';
import { scPlanter, scBench, scVending, scNotice, scStore, scHoop, scBus, scPavilion, scCanopy } from './school_props.js';
import { signFace, wallSign } from './school_signs.js';
import { buildHallTrim } from './school_halltrim.js';
import { coverBlock } from './school_geo_out.js';
import { SC_Y, SC_LOOP, SC_WELLS, SC_PAVILION, SC_COURT, SC_HALL, SC_BASE_STORE, SC_BASE_SHED, SC_BASE_PUMP, SC_HALL_SCREEN, SC_NOTICE_EAVE, SC_STORE_FRONT } from './school_config.js';
import { SURFACE } from './config_surface.js';

const { low: Y0, court: Y1, mid: Y2, top: Y3 } = SC_Y;
const both = (fn) => { fn(-1); fn(1); };

export function buildOutdoor(b, P, M, foliage) {
  busLoop(b, P, M, foliage);
  topPlazas(b, P, M, foliage);
  walkwayCover(b, P, M, foliage);
  roofDecks(b, P, foliage);
  wells(b, P, foliage);
  court(b, P, M, foliage);
  lowerDeck(b, P, M, foliage);
  flowCover(b, P, M);
  signs(b, P, M);
  slopePlanting(foliage);
}

// Road paint of the bus loop: the crossing's x span and bar width, the margin of the bay outline round the bus.
export const SC_LOOP_PAINT = { zebra: [-8.4, -5.4], bar: 0.45, bay: 0.5 };
function busLoop(b, P, M, foliage) {
  const L = SC_LOOP, [x0, x1, z0, z1] = L.island;
  // island: low kerbed bed, closed waiting pavilion in the middle, trees either side
  for (const [a, c] of [[x0, -6.2], [6.2, x1]]) scPlanter(b, P, null, (a + c) / 2, Y3, (z0 + z1) / 2, c - a, z1 - z0, 0.4, null);
  flatRect(b, P.grass, x0 + 0.15, -6.35, z0 + 0.15, z1 - 0.15, Y3 + 0.42);
  flatRect(b, P.grass, 6.35, x1 - 0.15, z0 + 0.15, z1 - 0.15, Y3 + 0.42);
  for (const [a, c] of [[x0 + 0.3, -6.5], [6.5, x1 - 0.3]]) foliage.turf.lawn(a, c, z0 + 0.3, z1 - 0.3, Y3 + 0.42, 5, 0.3);
  const s = L.shelter;
  scPavilion(b, P, -6, 6, z0, z1 - 0.2, Y3, s[4], 0.01, P.render);
  scNotice(b, P, M, 0, Y3, z1 - 0.2 + 0.15, 10, 'x', P.render, SC_NOTICE_EAVE.walled);   // its south face stands flush on the pavilion
  for (const x of [-11, -8.5, 8.5, 11]) for (const z of [-42, -37]) {
    foliage.add('broad', x, Y3 + 0.4, z, 0.8, x + z, [1, 1, 1]);
    b.collider(x - 0.2, Y3 + 0.4, z - 0.2, x + 0.2, Y3 + 3.6, z + 0.2, { surface: 'wood' });
  }
  scCanopy(b, P, L.canopy[0], L.canopy[1], L.canopy[2], L.canopy[3], Y3, L.canopyY, 24);
  const [bx, bz, bl, bw, bh] = L.bus;
  scBus(b, P, bx, Y3, bz, bl, bw, bh);
  const [i0, i1, iz0, iz1] = L.bayIsland;
  both((sx) => {
    scPlanter(b, P, foliage, sx * (i0 + i1) / 2, Y3, (iz0 + iz1) / 2, i1 - i0, iz1 - iz0, 0.45, null);
    scNotice(b, P, M, sx * (i0 + i1) / 2, Y3 + 0.45, (iz0 + iz1) / 2, iz1 - iz0 - 0.2, 'z');
  });
  // painted kerb line and drop-off bay marks on the road
  for (const z of [z1 + 0.15, z1 + SC_LOOP.road - 0.15]) boxAt(b, P.line, x0 - SC_LOOP.road, Y3 + 0.004, z - 0.06, x1 + SC_LOOP.road, Y3 + 0.01, z + 0.06);
  // a zebra crossing from the island to the entrance canopy, west of the bus bay, and the bay's outline
  const K = SC_LOOP_PAINT, zr0 = z1 + 0.35, zr1 = z1 + SC_LOOP.road - 0.35;
  for (let z = zr0; z + K.bar <= zr1 + 1e-6; z += K.bar * 2) boxAt(b, P.line, K.zebra[0], Y3 + 0.004, z, K.zebra[1], Y3 + 0.01, z + K.bar);
  const bx0 = bx - bl / 2 - K.bay, bx1 = bx + bl / 2 + K.bay, bz0 = bz - bw / 2 - K.bay / 2, bz1 = Math.min(bz + bw / 2 + K.bay / 2, zr1 + 0.2);
  for (const z of [bz0, bz1]) boxAt(b, P.line, bx0, Y3 + 0.004, z - 0.05, bx1, Y3 + 0.01, z + 0.05);
  for (const x of [bx0, bx1]) boxAt(b, P.line, x - 0.05, Y3 + 0.004, bz0, x + 0.05, Y3 + 0.01, bz1);
}

function topPlazas(b, P, M, foliage) {
  both((s) => {
    scPlanter(b, P, foliage, s * 30, Y3, -35.5, 3.2, 1.4, 0.8, 'broad');
    scPlanter(b, P, foliage, s * 40.5, Y3, -30.2, 1.6, 4.2, 0.8, 'shrub');
    scPlanter(b, P, foliage, s * 24, Y3, -43.6, 4.4, 1.4, 0.8, 'broad');
    scBench(b, P, s * 34.5, Y3, -28.4, 2.0, 'x');
    scStore(b, P, s * 47.2, Y3, -43, 3.6, 2.6, 2.5, 1);
    scVending(b, P, s * 21.6, Y3, -28.2, 'x', -1);
    scNotice(b, P, M, s * 36.5, Y3, -40.5, 3.4, 'z');
    scBench(b, P, s * 52, Y3, -32, 2.0, 'z');
  });
}

// Staggered cover on the walkway: tall display cases on the north half near the blocks, vending boxes on
// the south half near the stairs, so the 6 m wide walkway never offers a straight 90 m line.
function walkwayCover(b, P, M, foliage) {
  both((s) => {
    scNotice(b, P, M, s * 30, Y2, -6.75, 4.2, 'z');
    porchWall(b, P, s * 3.4);
    scVending(b, P, s * 17.5, Y2, -8.4, 'x', 1);
    scPlanter(b, P, foliage, s * 40.5, Y2, -4.4, 3.0, 1.6, 0.8, 'shrub');
    scNotice(b, P, M, s * 49, Y2, -6.2, 3.0, 'z');
    scBench(b, P, s * 49.5, Y2, -24, 2.0, 'x');
  });
}

// One solid side wall of the atrium's south porch (the porch roof is the walkway canopy).
function porchWall(b, P, x) {
  coverBlock(b, P, x, Y2 + 1.6, -7.1, 0.35, 3.2, 3.8, false);
  boxAt(b, P.kerb, x - 0.22, Y2 + 3.2, -9.0, x + 0.22, Y2 + 3.3, -5.15);
}

// Roof decks of the two terrace pavilions: solid parapets on the open sides, a closed plant room and
// planters (the deck joins the walkway along its north edge).
function roofDecks(b, P, foliage) {
  const C = SC_PAVILION, [x0, x1, z0, z1] = C.rect, h = C.parapet, [p0, p1, pz0, pz1, ph] = C.plant;
  both((s) => {
    const a = s < 0 ? x0 : -x1, c = s < 0 ? x1 : -x0;
    // South edge is the downhill side. 1.05 m sat below eye height, so the roof
    // deck could see the lower deck 60 m away. 1.85 m stops that shot.
    parapet(b, P, 'x', z1 - 0.15, a, c, Y2, 1.85, P.retain);
    parapet(b, P, 'z', a + 0.15, z0, z1 - 0.3, Y2, s < 0 ? h : C.screen, P.retain);
    parapet(b, P, 'z', c - 0.15, z0, z1 - 0.3, Y2, s < 0 ? C.screen : h, P.retain);
    const q0 = s < 0 ? p0 : -p1, q1 = s < 0 ? p1 : -p0;
    scStore(b, P, (q0 + q1) / 2, Y2, (pz0 + pz1) / 2, q1 - q0, pz1 - pz0, ph, 1);
    const [l0, l1, lz0, lz1, lh] = C.lantern, r0 = s < 0 ? l0 : -l1, r1 = s < 0 ? l1 : -l0;
    scStore(b, P, (r0 + r1) / 2, Y2, (lz0 + lz1) / 2, r1 - r0, lz1 - lz0, lh, -1, true);   // backs onto the south parapet
    scPlanter(b, P, foliage, s * 30.6, Y2, 10.6, 3.2, 1.4, 0.7, 'shrub');
    scPlanter(b, P, foliage, s * 41, Y2, 6, 1.4, 3.2, 0.7, 'shrub');
  });
}

function wells(b, P, foliage) {
  for (const [w0, w1] of SC_WELLS) {
    const cx = (w0 + w1) / 2;
    scPlanter(b, P, foliage, cx, Y1, -24.5, w1 - w0 - 2.4, 2.2, 0.7, 'broad');
    scPlanter(b, P, foliage, cx - 2.2, Y1, -12.5, 2.4, 1.4, 0.7, 'shrub');
    scBench(b, P, cx + 2.4, Y1, -12.4, 1.8, 'x');
    scBench(b, P, w0 + 0.7, Y1, -21.5, 1.8, 'z');
  }
}

function court(b, P, M, foliage) {
  const [x0, x1, z0, z1] = SC_COURT.rect, lw = 0.06, ly = Y1 + 0.008;
  courtCover(b, P, M);
  flatRect(b, P.courtOut, x0, x1, z0, z1, Y1 + 0.004);
  flatRect(b, P.court, x0 + 1, x1 - 1, z0 + 1, z1 - 1, Y1 + 0.006);
  // Lines as geometry for the tiers whose court shader has no markings; the high and ultra tiers paint the
  // whole set in the surface (src/school_court.js).
  const L = P.split(P.courtLine).lo, line = (a0, a1, c0, c1) => boxAt(b, L, a0, Y1 + 0.004, c0, a1, ly, c1);
  line(x0 + 1, x1 - 1, z0 + 1 - lw, z0 + 1 + lw); line(x0 + 1, x1 - 1, z1 - 1 - lw, z1 - 1 + lw);
  line(x0 + 1 - lw, x0 + 1 + lw, z0 + 1, z1 - 1); line(x1 - 1 - lw, x1 - 1 + lw, z0 + 1, z1 - 1);
  line(-lw, lw, z0 + 1, z1 - 1);
  for (const s of [-1, 1]) line(s > 0 ? x1 - 5.8 : x0 + 1, s > 0 ? x1 - 1 : x0 + 5.8, 9.1, 9.1 + 2 * lw), line(s > 0 ? x1 - 5.8 : x0 + 1, s > 0 ? x1 - 1 : x0 + 5.8, 12.9 - 2 * lw, 12.9);
  both((s) => {
    scHoop(b, P, s * 10.85, Y1, 11, -s);
    scStore(b, P, s * 14.1, Y1, 15.15, 3.0, 3.1, 2.9, 1);
    scNotice(b, P, M, s * 18.2, Y1, 12, 4, 'z');
    scBench(b, P, s * 7, Y1, 4.6, 2.2, 'x');
    scPlanter(b, P, foliage, s * 21.4, Y1, 7.2, 1.6, 3.4, 0.8, 'broad');
    scVending(b, P, s * 23.3, Y1, 15.4, 'x', -1);
  });
}

// Scoreboard on a court end wall, switched off for the holiday: a steel case, two pairs of seven-segment
// digits with their unlit segments showing, a period lamp. n: the side it faces (in x).
function scoreboard(b, P, x, y, z, n) {
  const bx = (mat, d0, d1, y0, y1, z0, z1) => boxAt(b, mat, Math.min(x + n * d0, x + n * d1), y + y0, z + z0, Math.max(x + n * d0, x + n * d1), y + y1, z + z1);
  bx(P.metalDark, 0, 0.12, -0.55, 0.55, -1.7, 1.7);
  bx(P.plant, 0.12, 0.13, -0.5, 0.5, -1.65, 1.65);
  bx(P.pane, 0.13, 0.135, -0.42, 0.42, -1.55, 1.55);
  const seg = [[-0.3, -0.27, -0.14, 0.14], [0.27, 0.3, -0.14, 0.14], [-0.015, 0.015, -0.14, 0.14], [0.02, 0.27, -0.18, -0.15], [0.02, 0.27, 0.15, 0.18], [-0.27, -0.02, -0.18, -0.15], [-0.27, -0.02, 0.15, 0.18]];
  for (const dz of [-1.2, -0.75, 0.75, 1.2]) for (const [y0, y1, z0, z1] of seg) bx(P.rail, 0.135, 0.14, y0, y1, dz + z0, dz + z1);
  for (const dy of [-0.12, 0.12]) bx(P.light, 0.135, 0.14, dy - 0.025, dy + 0.025, -0.025, 0.025);
}

// Roof over the terrace court: solid end walls with a wide opening each, slim columns along the sides.
function courtCover(b, P, M) {
  const C = SC_COURT, [wz0, wz1] = C.wallZ, [o0, o1, oh] = C.opening, ry = C.roofY, t = 0.4;
  both((s) => {
    const x = s * C.wallX;
    for (const [a, c] of [[wz0, o0], [o1, wz1]]) b.box(P.retain, x, (Y1 + ry) / 2, (a + c) / 2, t, ry - Y1, c - a, { surface: 'concrete' });
    b.box(P.retain, x, (Y1 + oh + ry) / 2, (o0 + o1) / 2, t, ry - Y1 - oh, o1 - o0, { surface: 'concrete' });
    scoreboard(b, P, x - s * 0.2, Y1 + 5.3, 11, -s);
  });
  b.box(P.ceiling, 0, ry + 0.2, (wz0 + wz1) / 2, 2 * C.wallX + 0.6, 0.4, wz1 - wz0 + 0.6, { surface: 'metal' });
  boxAt(b, P.metalDark, -C.wallX - 0.3, ry + 0.4, wz0 - 0.3, C.wallX + 0.3, ry + 0.55, wz1 + 0.3);
  flatRect(b, P.roof, -C.wallX - 0.24, C.wallX + 0.24, wz0 - 0.24, wz1 + 0.24, ry + 0.554);
  for (const x of [-6, 0, 6]) for (const z of [wz0 - 0.1, wz1 + 0.1]) {
    b.box(P.metalDark, x, (Y1 + ry) / 2, z, 0.25, ry - Y1, 0.25, { surface: 'metal' });
  }
}

// Door canopies of the two halls (west originals mirrored): a slab over each door on two posts.
function hallPorches(b, P) {
  const H = SC_HALL, [x0, x1, z0] = H.rect, d = H.doors, { depth, y } = H.porch;
  both((s) => {
    const X = (x) => s * x;
    const slab = (a0, a1, c0, c1) => {
      const xa = Math.min(X(a0), X(a1)), xb = Math.max(X(a0), X(a1));
      b.box(P.soffit0, (xa + xb) / 2, Y0 + y + 0.15, (c0 + c1) / 2, xb - xa, 0.3, c1 - c0, { surface: 'metal' });
    };
    slab(d.north[0] - 0.8, d.north[1] + 0.8, z0 - depth, z0);
    slab(x1, x1 + depth, d.inside[0] - 0.8, d.inside[1] + 0.8);
    slab(x0 - depth, x0, d.outer[0] - 0.8, d.outer[1] + 0.8);
  });
}

function lowerDeck(b, P, M, foliage) {
  hallPorches(b, P);
  buildHallTrim(b, P);
  both((s) => {
    const [a, c, z0, z1, h] = SC_BASE_SHED, q0 = s < 0 ? a : -c, q1 = s < 0 ? c : -a;
    scStore(b, P, (q0 + q1) / 2, Y2, (z0 + z1) / 2, q1 - q0, z1 - z0, h, 1);
    const [p0, p1, pz0, pz1, ph] = SC_BASE_PUMP, r0 = s < 0 ? p0 : -p1, r1 = s < 0 ? p1 : -p0;
    scStore(b, P, (r0 + r1) / 2, Y0, (pz0 + pz1) / 2, r1 - r0, pz1 - pz0, ph, -1);
    const [dx, sz0, sz1, sh] = SC_HALL_SCREEN, x = s * (-SC_HALL.rect[1] + dx), L = SURFACE.lightSeal;
    b.box(P.plaster, x, Y0 + sh / 2, (sz0 + sz1) / 2, 0.3, sh, sz1 - sz0, { surface: 'concrete' });
    b.box(P.plaster, x, Y0 + (L.overlap - L.skirt) / 2, (sz0 + sz1) / 2, 0.3 - 2 * L.inset, L.skirt + L.overlap, sz1 - sz0 - 2 * L.inset, { collide: false, lightSkirt: true });
  });
  both((s) => {
    const [a, c, sz0, sz1, sh] = SC_BASE_STORE, q0 = s < 0 ? a : -c, q1 = s < 0 ? c : -a;
    scStore(b, P, (q0 + q1) / 2, Y1, (sz0 + sz1) / 2, q1 - q0, sz1 - sz0, sh, 1);
    // The store's outer wall is what every team spawn of this terrace looks at from 3 to 10 m: a clipped hedge in a
    // low planter along its south half and a bench by the door, clear of the door, the cupboard and the spawn marks.
    const [pw, pz0, pz1, bz] = SC_STORE_FRONT, wx = s < 0 ? a : -a;
    scPlanter(b, P, foliage, wx + s * (pw / 2 + 0.04), Y1, (pz0 + pz1) / 2, pw, pz1 - pz0, 0.55, 'shrub');
    scBench(b, P, wx + s * 0.42, Y1, bz, 1.8, 'z');
  });
  scPavilion(b, P, -3, 3, 29.5, 41.6, Y0, 3.4, 0.01);   // closed pool-deck store in the middle
  scNotice(b, P, M, 0, Y0, 29.35, 5.4, 'x', P.retain, SC_NOTICE_EAVE.walled);   // its north face stands flush on the pool-deck store
  both((s) => {
    scPlanter(b, P, foliage, s * 9.5, Y0, 29, 3.0, 3.0, 0.8, 'palm');
    scPlanter(b, P, foliage, s * 6.5, Y0, 39, 2.4, 2.4, 0.8, 'broad');
    scStore(b, P, s * 13.6, Y0, 34.5, 2.6, 4.0, 2.5, 1);
    scBench(b, P, s * 3.5, Y0, 43.6, 2.2, 'x');
    scVending(b, P, s * 16.8, Y0, 26, 'z', -s);
    scPlanter(b, P, foliage, s * 50, Y0, 36, 3.0, 2.4, 0.8, 'palm');
    scVending(b, P, s * 25.5, Y0, 22.55, 'x', -1);
    scVending(b, P, s * 35.5, Y0, 20.65, 'x', 1);
  });
}

// Breaks the long open lines measured on the bus loop and the lower apron.
// Top: the plaza diagonal (-59, -44) -> (8, -28) and the east-west road south of the island.
// Lower: the apron in front of the halls, south of the ramp so the boards are not inside it.
// Each board leaves a walking gap. Mirrors so the two ends stay the same length.
function flowCover(b, P, M) {
  both((s) => {
    scNotice(b, P, M, s * 54, Y3, -42.5, 2.6, 'z');
    scNotice(b, P, M, s * 15, Y3, -33.3, 2.8, 'z');
    for (const x of [24, 38, 48]) scNotice(b, P, M, s * x, Y3, -33.6, 1.8, 'x');
    // The 66 m plaza diagonal crosses z = -33.6 at x = ±33, in the gap between
    // the boards at 24 and 38.
    scNotice(b, P, M, s * 31, Y3, -33.6, 6.0, 'x');
  });
  // Piers on the apron between the ramp and the halls. A 2.3 m board is below the
  // eye of someone standing on the ramp, so these are tall enough to stop it, and
  // they sit clear of the ramp and the hall walls.
  for (const x of [-42, -28, -14, 14, 28, 42]) {
    const near = Math.abs(x) < 20;
    const z = 21.15 + (near ? 2.0 : Math.abs(x) < 36 ? 0.85 : 0.15);
    coverBlock(b, P, x, 1.7, z, near ? 3.2 : 1.6, 3.4, 0.7);
  }
  // The apron line (-48, 0, 18) -> (16, 0, 28) passes between the posts above.
  both((s) => coverBlock(b, P, s * 22, 1.6, 22, 2.6, 3.2, 0.8));
  // Base of each end stair: a line off the top terrace comes down just inside the column.
  both((s) => coverBlock(b, P, s * 54, 1.3, 33, 3.4, 2.6, 0.8));
  // Court terrace, beside the court. Catches the walkway shot that slips the stair post.
  both((s) => coverBlock(b, P, s * 16, Y1 + 1.4, 11, 3.2, 2.8, 0.45));
  // Across the lower deck, split so the centre route stays open. A walkway eye is
  // still about 4.3 m high when it reaches z = 26, so the screens rise past that.
  // The side gaps (past x = ±8) and the middle gap stay walkable.
  for (const x of [-5.4, 5.4]) coverBlock(b, P, x, 2.45, 26, 5.6, 4.9, 0.6);
  // North-west (and mirrored) top corner onto the pavilion roof. The shot clears
  // the 1.85 m walkway parapet between the columns at x = ±45 and ±39.
  both((s) => coverBlock(b, P, s * 44.2, Y2 + 1.55, -3.38, 1.8, 3.1, 0.36));
}

function signs(b, P, M) {
  const sw = 1.6, sh = 0.4;
  wallSign(b, M, 'library', 24.0 - 0.0, Y1 + 3.1, 4.75, sw, sh, [-1, 0], P);
  wallSign(b, M, 'art', -24.0, Y1 + 3.1, 4.75, sw, sh, [1, 0], P);
  wallSign(b, M, 'music', -31.25, Y1 + 3.1, 13, sw, sh, [0, 1], P);
  wallSign(b, M, 'gym', -18, Y0 + 3.9, 34, sw, sh, [1, 0], P);
  wallSign(b, M, 'gym', -32, Y0 + 3.7, 23, sw, sh, [0, -1], P);
  wallSign(b, M, 'pool', 18, Y0 + 3.9, 34, sw, sh, [-1, 0], P);
  wallSign(b, M, 'pool', 32, Y0 + 3.7, 23, sw, sh, [0, -1], P);
  wallSign(b, M, 'canteen', 0, Y2 + 3.5, -9, sw, sh, [0, 1], P);
  wallSign(b, M, 'lab2', 22, Y2 + 3.0, -18, sw, sh, [-1, 0], P);
  wallSign(b, M, 'level4', 0, Y3 + 3.5, -27, sw, sh, [0, -1], P);
  for (const s of [-1, 1]) {
    wallSign(b, M, 'level1', s * 54.5, Y1 - 0.9, 17, 1.4, 0.35, [0, 1], P);
    wallSign(b, M, 'level2', s * 54.5, Y2 - 0.9, -3, 1.4, 0.35, [0, 1], P);
    wallSign(b, M, 'level3', s * 54.5, Y3 - 0.9, -27, 1.4, 0.35, [0, 1], P);
  }
  signFace(b, M, 'banner', 9.2, Y2 + 0.62, -3.21, 7.6, 0.95, 0, 0.012);
  // a second banner on a solid board hung inside the atrium over its south door
  boxAt(b, P.timber, -3.9, Y2 + 2.25, -9.62, 3.9, Y2 + 3.45, -9.42, { collide: true, surface: 'wood' });
  signFace(b, M, 'banner', 0, Y2 + 2.85, -9.64, 7.6, 0.95, Math.PI, 0.012);
}

// Shrubs along the top of each retaining edge and trees on the lower deck's side strips.
function slopePlanting(foliage) {
  for (let x = -58; x <= 58; x += 4.6) {
    if (Math.abs(x) < 4) continue;
    foliage.add('shrub', x, Y3, -44.3, 0.7, x, [0.85, 0.95, 0.85]);
  }
}
