// Street furniture of Headland Park: lamp posts, slatted park benches, litter bins, stone planters with
// instanced palms/tropical shrubs (no smooth sphere blobs), standalone shuttered promenade kiosk booths
// with counters, canopies and generic bilingual menu boards, queue corrals with shade canopies, direction
// signs, and breakable maintenance supply crates.
// Map data (c) OpenStreetMap contributors (ODbL).
import { hutWalls, roofAndEaves, cornerBoards, battens, serviceDoor, louvre, conduit, awning } from './oceanpark_kiosk.js';
import { guardrail, streetLamp, litterBin } from './hk_props.js';
import { crate } from './world.js';
import { oceanparkGround } from './oceanpark_ground.js';
import { opSpots } from './oceanpark_spots.js';
import { lift, opPaint } from './oceanpark_look.js';
import { signPost, signFace } from './oceanpark_signs.js';
import { OP_FURNITURE as F, OP_PAINT, OP_RIDES } from './oceanpark_config.js';
import { heavyProp } from './destruct_heavy.js';

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// Terrace edge spots [x, z, nx, nz] just inside edges that drop to a lower terrace or boundary.
function edgeSpots(g) {
  const out = [], X = (i) => g.x0 + i * g.cx, Z = (j) => g.z0 + j * g.cz;
  const lv = (i, j) => (i >= 0 && j >= 0 && i < g.nx && j < g.nz ? g.level[j * g.nx + i] : -1);
  for (const [i0, j0, i1, j1, l] of g.rects) {
    for (let i = i0; i <= i1; i++) {
      if (lv(i, j0 - 1) < l) for (let x = X(i) + 2; x < X(i + 1) - 1; x += 4) out.push([x, Z(j0) + F.edgeInset, 0, 1]);
      if (lv(i, j1 + 1) < l) for (let x = X(i) + 2; x < X(i + 1) - 1; x += 4) out.push([x, Z(j1 + 1) - F.edgeInset, 0, -1]);
    }
    for (let j = j0; j <= j1; j++) {
      if (lv(i0 - 1, j) < l) for (let z = Z(j) + 2; z < Z(j + 1) - 1; z += 4) out.push([X(i0) + F.edgeInset, z, 1, 0]);
      if (lv(i1 + 1, j) < l) for (let z = Z(j) + 2; z < Z(j + 1) - 1; z += 4) out.push([X(i1 + 1) - F.edgeInset, z, -1, 0]);
    }
  }
  return out;
}

// A slatted park bench facing (nx, nz).
const bench = heavyProp('bench', function bench(b, P, x, y, z, nx, nz) { // a rocket breaks it (src/destruct_heavy.js)
  const [len, dep, sh] = F.bench, alongX = nx === 0, w = alongX ? len : dep, d = alongX ? dep : len;
  b.box(P.hoist, x, y + sh, z, w, 0.08, d, { surface: 'wood', c: 0.02 });
  b.box(P.hoist, x - nx * (dep / 2 - 0.04), y + sh + 0.3, z - nz * (dep / 2 - 0.04), alongX ? len : 0.07, 0.5, alongX ? 0.07 : len, { collide: false, c: 0.02 });
  for (const s of [-1, 1]) b.box(P.dark, x + (alongX ? s * (len / 2 - 0.15) : 0), y + (sh - 0.04) / 2, z + (alongX ? 0 : s * (len / 2 - 0.15)), alongX ? 0.08 : dep - 0.1, sh - 0.04, alongX ? dep - 0.1 : 0.08, { collide: false });
  b.collider(x - w / 2, y, z - d / 2, x + w / 2, y + sh + 0.35, z + d / 2, { surface: 'wood' });
});

// Stone planter box with an instanced seaside palm or fanned tropical shrub.
function planter(b, P, foliage, x, y, z, h) {
  const [w, ph] = F.planter;
  b.box(P.kerb, x, y + ph / 2, z, w, ph, w, { surface: 'stone', c: 0.05 });
  b.box(P.soil, x, y + ph + 0.01, z, w - 0.3, 0.04, w - 0.3, { collide: false });
  if (h < F.palmShare) {
    foliage.add('palm', x, y + ph, z, 0.85 + 0.25 * hash(x, z), hash(z, x) * 6.28, [0.98, 1.04, 0.94]);
    b.collider(x - 0.22, y + ph, z - 0.22, x + 0.22, y + ph + 5.2, z + 0.22, { surface: 'wood' });
  } else {
    foliage.add('shrub', x, y + ph, z, 0.95 + 0.28 * hash(x, z), hash(z, x) * 6.28, [0.96, 1.05, 0.92]);
  }
}

// Standalone closed promenade kiosk booth: painted body, stone counter shelf, corrugated roller shutter,
// overhanging striped canopy, and generic bilingual menu board (axis-aligned for clean colliders).
function kioskBooth(b, M, P, x, y, z, ry, signKey, ci) {
  const w = 4.2, d = 2.6, h = 3.15;
  const body = opPaint(M, OP_PAINT.kiosk, ci);
  const canopy = opPaint(M, OP_PAINT.canopy, ci);
  const trim = opPaint(M, OP_PAINT.ride, (ci + 2) % OP_PAINT.ride.length);
  const fz = Math.cos(ry) >= 0 ? 1 : -1; // front direction along +z or -z
  const W = hutWalls(x, z, w, d, fz), front = z + fz * d / 2;
  // Main closed kiosk volume + plinth; the roof, eaves, boards and awning are dressing (src/oceanpark_kiosk.js)
  b.box(P.kerb, x, y + 0.14, z, w + 0.2, 0.28, d + 0.2, { collide: false });
  b.box(body, x, y + h / 2, z, w, h, d, { surface: 'concrete', c: 0.03 });
  roofAndEaves(b, P, trim, x, y, z, w, d, h, fz);
  cornerBoards(b, trim, x, y + 0.28, z, w, d, h - 0.28);
  const doorAt = z - fz * 0.35;
  battens(b, body, W.left, z - d / 2, z + d / 2, y + 0.28, y + h - 0.2, [doorAt - 0.62, doorAt + 0.62]);
  battens(b, body, W.right, z - d / 2, z + d / 2, y + 0.28, y + h - 0.2);
  battens(b, body, W.back, x - w / 2, x + w / 2, y + 0.28, y + h - 0.2);
  serviceDoor(b, P, trim, W.left, doorAt, y + 0.28);
  louvre(b, P, W.right, z - fz * 0.5, y + 2.5);
  conduit(b, P, W.right, z + fz * 0.85, y, h - 0.2);
  awning(b, P, canopy, trim, x, y + h - 0.24, front, fz, w + 0.5);
  // Service counter + countertop projecting on the front face
  b.box(P.kerb, x, y + 1.02, z + fz * (d / 2 + 0.24), w - 0.4, 0.1, 0.56, { collide: false });
  b.box(trim, x, y + 0.5, z + fz * (d / 2 + 0.14), w - 0.55, 0.98, 0.32, { collide: false });
  // Dark shutter frame + corrugated steel roller shutter + bottom lock bar + hood box
  b.box(P.dark, x, y + 1.78, z + fz * (d / 2 + 0.03), w - 0.6, 1.48, 0.08, { collide: false });
  b.box(P.shutterCorr, x, y + 1.78, z + fz * (d / 2 + 0.07), w - 0.82, 1.32, 0.06, { collide: false });
  b.box(P.galv, x, y + 1.18, z + fz * (d / 2 + 0.11), w - 0.86, 0.07, 0.06, { collide: false });
  b.box(P.dark, x, y + 2.55, z + fz * (d / 2 + 0.14), w - 0.55, 0.22, 0.24, { collide: false });
  // Generic bilingual menu fascia board standing on the roof's front edge on two angle legs
  const sz = z + fz * (d / 2 - 0.12);
  for (const s of [-1, 1]) b.box(P.galv, x + s * 1.2, y + h + 0.14, sz - fz * 0.07, 0.05, 0.2, 0.05, { collide: false });
  b.box(P.dark, x, y + h + 0.58, sz, 3.1, 0.78, 0.1, { collide: false });
  signFace(b, M, signKey, x, y + h + 0.58, sz + fz * 0.06, 2.95, 0.68, 0);
}

// Switchback queue corral with overhead shade canopy (used at station entrance & ride queues).
function queueCanopy(b, M, P, x0, x1, zs, y, h, canopyIdx, signKey) {
  const z0 = zs[0] - 0.8, z1 = zs[zs.length - 1] + 0.8, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (const z of zs) guardrail(lift(b, y), P, 'x', z, x0, x1, { h: 1.05 });
  for (const x of [x0 - 0.3, x1 + 0.3]) for (const z of [z0, z1]) b.box(P.galv, x, y + h / 2, z, F.queue.post, h, F.queue.post, { surface: 'metal' });
  b.box(opPaint(M, OP_PAINT.canopy, canopyIdx), cx, y + h + 0.12, cz, x1 - x0 + 1.5, 0.22, z1 - z0 + 0.9, { collide: false, c: 0.05 });
  b.box(opPaint(M, OP_PAINT.ride, 4), cx, y + h + 0.26, cz, x1 - x0 + 1.1, 0.1, z1 - z0 + 0.5, { collide: false });
  if (signKey) signFace(b, M, signKey, x0 - 0.8, y + h - 0.18, cz, 1.9, 0.78, Math.PI / 2);
}

export function buildFurniture(b, M, P, foliage, lamps = []) {
  const g = oceanparkGround(), S = opSpots();
  const clearCol = (x, y, z, rx, rz, h) => !b.colliders.some((c) =>
    c.maxY > y + 0.05 && c.minY < y + h && c.maxX > x - rx && c.minX < x + rx && c.maxZ > z - rz && c.minZ < z + rz);
  let n = 0;
  // 1. Edge-aligned street lamps, slatted benches, litter bins & stone planters
  edgeSpots(g).forEach(([x, z, nx, nz], k) => {
    const y = g.groundY(x, z);
    if (k % 11 === 0) {
      if (!S.free(x, z, 0.55) || !clearCol(x, y, z, 0.55, 0.55, F.lampH)) return;
      streetLamp(lift(b, y), P, x, z, nx, nz, F.lampH);
      lamps.push({ x, y, z });
    } else if (k % 13 === 5) {
      if (!S.free(x, z, 1.15) || !clearCol(x, y, z, 1.05, 1.05, 1.0)) return;
      bench(b, P, x, y, z, nx, nz);
      const bx = x - nz * 1.4, bz = z + nx * 1.4;
      if (hash(x, z) < F.binShare && S.free(bx, bz, 0.5) && clearCol(bx, g.groundY(bx, bz), bz, 0.45, 0.45, 1.0)) {
        litterBin(lift(b, g.groundY(bx, bz)), P, bx, bz);
      }
    } else if (hash(x, z) < F.planterShare && S.free(x, z, 1.15) && clearCol(x, y, z, 1.0, 1.0, 1.2)) {
      planter(b, P, foliage, x, y, z, hash(z, x));
    } else return;
    n++;
  });
  // 2. Standalone shuttered promenade kiosk booths
  for (const [kx, kz, ry, key, ci] of F.kiosks) {
    const ky = g.groundY(kx, kz);
    // Ensure flat terrace across the kiosk footprint before placing
    if (g.levelAt(kx - 2.2, kz) !== g.levelAt(kx + 2.2, kz) || g.levelAt(kx, kz - 1.4) !== g.levelAt(kx, kz + 1.4)) continue;
    kioskBooth(b, M, P, kx, ky, kz, ry, key, ci);
    n++;
  }
  // 3. Queue corrals with shade canopies before the cable car station & swing tower
  const Q = F.queue;
  queueCanopy(b, M, P, Q.x0, Q.x1, Q.z, g.groundY((Q.x0 + Q.x1) / 2, Q.z[1]), Q.h, 0, 'cable');
  const sw = OP_RIDES.swing, qsx0 = sw.x + 4.0, qsx1 = sw.x + 6.3, qsz = [sw.z + 5.8, sw.z + 8.2];
  if (g.levelAt(qsx0, qsz[0]) === g.levelAt(qsx1, qsz[1])) {
    queueCanopy(b, M, P, qsx0, qsx1, qsz, g.groundY((qsx0 + qsx1) / 2, qsz[0]), 3.0, 2, null);
  }
  // 4. Direction signposts at promenade junctions (poles end cleanly beneath the plate!)
  for (const [key, x, z, ry] of F.signs) {
    const spot = S.nearest(x, z, 0.85, 6);
    if (!spot) continue;
    signPost(b, M, key, spot[0], g.groundY(spot[0], spot[1]), spot[1], ry);
    n++;
  }
  // 5. Destructible park maintenance / delivery supply crates (nothing resting on them!)
  for (const [cx, cz] of F.crates) {
    if (!S.free(cx, cz, 0.75)) continue;
    const cy = g.groundY(cx, cz);
    if (g.levelAt(cx - 0.6, cz) !== g.levelAt(cx + 0.6, cz) || g.levelAt(cx, cz - 0.6) !== g.levelAt(cx, cz + 0.6)) continue;
    crate(b, M, cx, cz, 0.95, { y: cy });
    n++;
  }
  return n;
}
