// Buildings of the Headland Park map from the OpenStreetMap footprints: every building and building part as
// a solid, level, outward-wound prism with a grounded concrete plinth following the slope (never inside-out
// or floating), roof forms and colours from OSM tags (src/oceanpark_appear.js, src/hk_roof.js), shuttered
// kiosk fronts with service counters, striped canopies and generic bilingual menu boards, and collision
// boxes for play-area buildings. The cable car station hall is built by src/oceanpark_station.js.
// Map data (c) OpenStreetMap contributors (ODbL).
import { FacadeBatch, STYLE } from './hk_facade.js';
import { parkFacade } from './oceanpark_facade.js';
import { addRoof } from './hk_roof.js';
import { opBuildings, opLook } from './oceanpark_appear.js';
import { oceanparkGround, OP_BF } from './oceanpark_ground.js';
import { opPaint } from './oceanpark_look.js';
import { backdropLook, backdropFloor, addBalconies, addRooftopCrown } from './oceanpark_backdrop.js';
import { signFace } from './oceanpark_signs.js';
import { OP_APPEAR as A, OP_PAINT, OP_FAR, OP_BACKDROP_BLD as BK, OP_SHELTER } from './oceanpark_config.js';
import { buildShelter } from './oceanpark_shelter.js';
import { srgbToLinear, wallRing, dressWindows } from './oceanpark_wallgeo.js';
import { OP_PLAY } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { extent, overlaps, rectCover } from './hk_data.js';
import { parkDetail } from './oceanpark_detail.js';
import { roofPlant, wallServices } from './oceanpark_roof_detail.js';
import { OP_GEO_NEAR } from './oceanpark_geo_config.js';

const PLINTH_COL = [0.50, 0.49, 0.46];
const PARAPET_COL = [0.56, 0.55, 0.52];
const SOFFIT_COL = OP_SHELTER.soffit.map(srgbToLinear);

// Signed area in (+x east, +z south): positive when vertices run clockwise on screen.
// With CW points, FacadeBatch.wall(a, b) faces OUTWARD along ((bz - az)/L, 0, -(bx - ax)/L).
export function shoelaceCW(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

// Removes consecutive near-duplicate vertices and returns points strictly clockwise in (+x, +z).
export function cleanCW(pts) {
  const out = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.05) out.push(p);
  }
  while (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 0.05) out.pop();
  if (out.length < 3) return out;
  return shoelaceCW(out) >= 0 ? out : out.slice().reverse();
}

// Solid outward-facing prism over CW footprint `pts` from y0 to y1 (does NOT call FacadeBatch.prism,
// whose winding check is inverted for (+x, +z) CW polygons).
export function addSolidPrism(batch, ptsCW, y0, y1, wallC, s, roofC = null, soffit = false) {
  if (y1 - y0 < 0.04 || ptsCW.length < 3) return;
  const n = ptsCW.length;
  for (let i = 0; i < n; i++) {
    const a = ptsCW[i], b = ptsCW[(i + 1) % n];
    batch.wall(a[0], a[1], b[0], b[1], y0, y1, wallC, s);
  }
  const rs = [STYLE.roof, s[1], s[2], s[3]];
  if (roofC) batch.cap(ptsCW, y1, true, roofC, rs);
  if (soffit) batch.cap(ptsCW, y0, false, roofC || wallC, rs);
}

// Samples ground height across vertices, edge midpoints, quarter-points and centroid -> { low, high, mid }.
export function slopeRange(ground, pts, cx, cz) {
  const mid = ground(cx, cz);
  let low = mid, high = mid;
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
    for (const t of [0, 0.25, 0.5, 0.75]) {
      const y = ground(x + (x2 - x) * t, z + (z2 - z) * t);
      if (y < low) low = y;
      if (y > high) high = y;
    }
  }
  return { low, high, mid };
}

// Posts along the edges of a canopy, one every `step` metres (the corners included).
export function edgePosts(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(L / step));
    for (let k = 0; k < n; k++) out.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]);
  }
  return out;
}

// Generic menu sign key from a building's OSM ground use / type (no real names/brands).
function kioskSignKey(bld) {
  const u = bld.look.use || '', t = bld.look.type || '';
  if (u === 'fast_food' || u === 'restaurant' || u === 'cafe') return 'snacks';
  if (u === 'beverages') return 'drinks';
  if (u === 'gift' || t === 'retail') return 'gifts';
  if (u === 'toilets') return 'toilets';
  return ['snacks', 'drinks', 'gifts', 'tickets'][bld.id % 4];
}

// Shuttered kiosk / retail front on exterior walls facing walkable ground: tiled service counter,
// corrugated roller shutter, shutter box, sloped striped canopy on brackets, and generic bilingual board.
function dressKioskFront(b, P, M, bld, ptsCW, floorY, wallH, ground) {
  const n = ptsCW.length, sTop = Math.min(wallH - 0.65, A.shutterH), cH = A.counterH;
  if (sTop <= cH + 0.5) return;
  const signKey = kioskSignKey(bld);
  for (let i = 0; i < n; i++) {
    const p = ptsCW[i], q = ptsCW[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 3.0) continue;
    const dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L;
    // Outward normal for CW polygon in (+x, +z)
    const nx = dz, nz = -dx, ry = Math.atan2(-dz, dx);
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    // Only dress walls facing ground at roughly the same level (skip retaining-wall backs)
    const frontY = ground(mx + nx * 1.4, mz + nz * 1.4);
    if (Math.abs(frontY - floorY) > 1.2) continue;
    const w = Math.min(L - 1.0, 6.2), shutH = sTop - cH;
    const apronMat = opPaint(M, OP_PAINT.kiosk, bld.id + 2);
    const canopyMat = opPaint(M, OP_PAINT.canopy, bld.id + i);
    const trimMat = opPaint(M, OP_PAINT.ride, (bld.id + i + 2) % OP_PAINT.ride.length);
    // Service counter base + overhanging stone countertop
    b.box(apronMat, mx + nx * 0.28, floorY + cH / 2, mz + nz * 0.28, w + 0.2, cH, 0.56, { collide: false, ry, c: 0.01 });
    b.box(P.kerb, mx + nx * 0.34, floorY + cH + 0.04, mz + nz * 0.34, w + 0.36, 0.08, 0.72, { collide: false, ry, c: 0.01 });
    // Dark recessed frame + corrugated steel roller shutter + horizontal lock bar + top hood box
    b.box(P.dark, mx + nx * 0.04, floorY + cH + shutH / 2, mz + nz * 0.04, w + 0.24, shutH + 0.16, 0.08, { collide: false, ry });
    b.box(P.shutterCorr, mx + nx * 0.08, floorY + cH + shutH / 2, mz + nz * 0.08, w, shutH, 0.06, { collide: false, ry });
    b.box(P.galv, mx + nx * 0.13, floorY + cH + 0.14, mz + nz * 0.13, w - 0.1, 0.07, 0.06, { collide: false, ry });
    b.box(P.dark, mx + nx * 0.16, floorY + sTop + 0.14, mz + nz * 0.16, w + 0.28, 0.24, 0.28, { collide: false, ry });
    // Sloped park canopy awning + front valance + support brackets
    const awY = floorY + sTop + 0.44;
    b.box(canopyMat, mx + nx * 0.74, awY, mz + nz * 0.74, w + 0.7, 0.09, 1.48, { collide: false, ry, c: 0.01 });
    b.box(trimMat, mx + nx * 1.46, awY - 0.14, mz + nz * 1.46, w + 0.72, 0.22, 0.06, { collide: false, ry });
    for (const s of [-1, 1]) {
      const bx = mx + dx * s * (w / 2 + 0.18), bz = mz + dz * s * (w / 2 + 0.18);
      b.box(P.galv, bx + nx * 0.62, awY - 0.12, bz + nz * 0.62, 0.06, 0.08, 1.2, { collide: false, ry });
    }
    // Generic bilingual menu / stall fascia board mounted cleanly above the awning
    const signW = Math.min(w - 0.2, 2.8), signH = 0.66, signY = awY + 0.56;
    b.box(P.dark, mx + nx * 0.12, signY, mz + nz * 0.12, signW + 0.12, signH + 0.1, 0.09, { collide: false, ry });
    signFace(b, M, signKey, mx + nx * 0.18, signY, mz + nz * 0.18, signW, signH, ry);
  }
}

// Architectural sun-louvres and cornice trim on closed large buildings (like the closed aquarium exterior).
function dressClosedHall(b, P, ptsCW, floorY, wallTop, ground) {
  for (let i = 0; i < ptsCW.length; i++) {
    const p = ptsCW[i], q = ptsCW[(i + 1) % ptsCW.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 6) continue;
    const dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L, nx = dz, nz = -dx, ry = Math.atan2(-dz, dx);
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    if (Math.abs(ground(mx + nx * 1.5, mz + nz * 1.5) - floorY) > 4.5) continue;
    const h = wallTop - floorY;
    const n = Math.floor(L / 3.2);
    for (let k = 1; k < n; k++) {
      const t = k / n, fx = p[0] + (q[0] - p[0]) * t, fz = p[1] + (q[1] - p[1]) * t;
      b.box(P.kerb, fx + nx * 0.18, floorY + h / 2, fz + nz * 0.18, 0.28, h, 0.36, { collide: false, ry });
    }
    b.box(P.kerb, mx + nx * 0.22, wallTop - 0.25, mz + nz * 0.22, L + 0.3, 0.5, 0.48, { collide: false, ry });
  }
}

// Desktop detail of one building near the play area: roof plant when the roof is flat (roofY), services on
// every wall that stands over open ground rather than against a higher terrace (kind: see wallServices).
function dressServices(D, P, bld, ptsCW, floorY, wallTop, roofY, ground, kind, floorH, hk, plinthTop) {
  if (roofY !== null) roofPlant(D, P, ptsCW, roofY, bld.id);
  for (let i = 0; i < ptsCW.length; i++) {
    const a = ptsCW[i], b = ptsCW[(i + 1) % ptsCW.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.1) continue;
    const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
    const gy = ground((a[0] + b[0]) / 2 + nx * 1.5, (a[1] + b[1]) / 2 + nz * 1.5);
    if (gy > floorY + 1.2) continue;
    wallServices(D, P, a, b, floorY, wallTop, kind, bld.id * 7 + i, gy, floorH);
    if (kind === 'windows') dressWindows(D, P.kerb, a, b, hk, plinthTop, wallTop);
  }
}

// Adds every building to WorldBuilder b. hgt(x, z) is the backdrop's ground height outside the play area.
export function buildBuildings(b, M, P, hgt, far = b) {
  const g = oceanparkGround(), nearBatch = new FacadeBatch(), farBatch = new FacadeBatch(), mat = parkFacade(M);
  const ground = (x, z) => (g.inPlay(x, z) ? g.groundY(x, z) : hgt(x, z));
  const near = { minX: OP_PLAY.minX - 1, maxX: OP_PLAY.maxX + 1, minZ: OP_PLAY.minZ - 1, maxZ: OP_PLAY.maxZ + 1 };
  let drawn = 0, colliders = 0;
  for (const bld of opBuildings()) {
    if (bld.pts.length < 3 || bld.flags & OP_BF.station) continue;
    const ptsCW = cleanCW(bld.pts);
    if (ptsCW.length < 3) continue;
    const e = extent(ptsCW);
    const off = Math.hypot(Math.max(0, e.x0 - OP_PLAY.maxX, OP_PLAY.minX - e.x1), Math.max(0, e.z0 - OP_PLAY.maxZ, OP_PLAY.minZ - e.z1));
    if (off > A.backdropR) continue;
    const casts = off <= OP_FAR.margin, batch = casts ? nearBatch : farBatch, o = casts ? b : far;
    const cx = (e.x0 + e.x1) / 2, cz = (e.z0 + e.z1) / 2, inPlay = g.inPlay(cx, cz);
    const sr = slopeRange(ground, ptsCW, cx, cz);
    // Level floor elevation: in-play buildings sit on their terrace/pad; backdrop buildings sit low on the
    // downhill side (src/oceanpark_backdrop.js), and take a role when OSM gives no height or appearance.
    // Buildings touching the play rectangle keep their old placement (their colliders are gameplay).
    const far0 = !inPlay && off > 1, pre = far0 ? backdropLook(bld, opLook(bld, 0)) : null;
    const floorY = inPlay ? Math.max(sr.mid, sr.high - 0.5) : far0 ? backdropFloor(sr, pre.h - pre.look.roof.h) : Math.min(sr.high, sr.mid + 1.8);
    const bd = far0 ? backdropLook(bld, opLook(bld, floorY)) : null;
    const look = bd ? bd.look : opLook(bld, floorY);
    const baseSink = sr.low - (inPlay ? A.sink : far0 ? BK.sink : A.backdropSink);
    const minH = bd ? bd.h : Math.max(2.6, bld.h - bld.min);
    const top = floorY + minH, wallTop = Math.max(floorY + 2.4, top - look.roof.h);
    const plinthS = [STYLE.roof, look.s[1], look.s[2], floorY];
    if (bld.flags & OP_BF.roof) {
      // Open shelter: portal frames, a thin deck with a pale lining, a painted fascia (src/oceanpark_shelter.js)
      const near0 = inPlay && casts;
      const yDeck = buildShelter(o, off <= OP_GEO_NEAR ? parkDetail(b) : null, P, opPaint(M, OP_PAINT.canopy, bld.id), ptsCW, top, ground, near0);
      for (let i = 0; i < ptsCW.length; i++) { const p = ptsCW[i], q = ptsCW[(i + 1) % ptsCW.length]; batch.wall(p[0], p[1], q[0], q[1], yDeck, top, look.roof.colour, plinthS); }
      batch.cap(ptsCW, top, true, look.roof.colour, plinthS);
      batch.cap(ptsCW, yDeck, false, SOFFIT_COL, plinthS);
      if (overlaps(e, near)) {
        for (const r of rectCover(ptsCW, A.colliderCell, near)) { b.collider(r[0], yDeck - OP_SHELTER.rafter[1], r[1], r[2], top + 0.03, r[3], { surface: 'metal' }); colliders++; }
      }
      drawn++;
      continue;
    } else {
      // 1. Solid grounded concrete plinth extending deep into the slope (eliminates any hovering corners)
      const plinthTop = Math.min(wallTop - 0.5, floorY + A.plinthBand);
      // (near the play area it is the terrace walls' own coursed masonry: the building grows out of its terrace)
      if (casts) o.add(P.retain, wallRing(ptsCW, baseSink, plinthTop));
      else addSolidPrism(batch, ptsCW, baseSink, plinthTop, PLINTH_COL, plinthS, null, false);
      // 2. Level architectural volume above the plinth, with horizontal window rows anchored to floorY
      const wallS = [look.s[0], look.s[1], look.s[2], floorY];
      addSolidPrism(batch, ptsCW, plinthTop, wallTop, look.wall, wallS, null, false);
      // 3. Roof form (flat roofs get a subtle parapet edge band so they read solid from above)
      const flat = look.roof.shape === 'flat' && look.roof.h <= 0.05;
      if (off <= OP_GEO_NEAR) dressServices(parkDetail(b), P, bld, ptsCW, floorY, wallTop, flat ? wallTop + A.parapetH : null, ground, look.shutter ? 'kiosk' : wallTop - floorY >= A.minWindowH ? 'windows' : 'blank', Math.max(2.5, look.s[2]), wallS, plinthTop);
      if (flat) {
        addSolidPrism(batch, ptsCW, wallTop, wallTop + A.parapetH, PARAPET_COL, plinthS, look.roof.colour, false);
        if (far0 && (bd?.role === 'hotel' || minH >= 10)) addRooftopCrown(o, P, ptsCW, wallTop + A.parapetH, bld.id);
      } else {
        addRoof(batch, ptsCW, wallTop, look, look.wall);
      }
      if (bd && bd.role === 'hotel') addBalconies(o, M, P, ptsCW, floorY, BK.hotelStoreys, bld.id);
      // 4. In-play exterior dressing: shuttered kiosks vs closed architectural halls (no animal interior!)
      if (inPlay && !(bld.flags & OP_BF.animal)) {
        if (look.shutter || bld.id === 42) dressKioskFront(b, P, M, bld, ptsCW, floorY, wallTop - floorY, ground);
      } else if (inPlay && (bld.flags & OP_BF.animal)) {
        dressClosedHall(b, P, ptsCW, floorY, wallTop + A.parapetH, ground);
      }
    }
    if (overlaps(e, near)) {
      for (const r of rectCover(ptsCW, A.colliderCell, near)) {
        b.collider(r[0], sr.low - 1, r[1], r[2], top + A.parapetH, r[3], { surface: 'concrete' });
        colliders++;
      }
    }
    drawn++;
  }
  if (!nearBatch.empty) b.add(mat, nearBatch.build());
  if (!farBatch.empty) far.add(mat, farBatch.build());
  return { drawn, colliders };
}
