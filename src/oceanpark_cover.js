// Cover and height on the Headland Park plazas: closed-park objects wherever a walkable spot has no cover
// within a few metres, a footbridge over the lagoon at the upper terrace's height, and a service kiosk whose
// roof deck overlooks the plaza from the level-5 promenade. All boxes are axis aligned (box colliders).
import { hutWalls, roofAndEaves, cornerBoards, battens, serviceDoor, louvre, conduit, awning, plinthCourse, barredWindow } from './oceanpark_kiosk.js';
import { rodGeo } from './geo.js';
import { oceanparkGround } from './oceanpark_ground.js';
import { opSpots } from './oceanpark_spots.js';
import { opPaint } from './oceanpark_look.js';
import { signFace } from './oceanpark_signs.js';
import { buildLips } from './oceanpark_cross.js';
import { OP_COVER as C, OP_BRIDGE as BR, OP_OVERLOOK as OV, OP_KIOSKS as KI, OP_GROUND as G, OP_PAINT } from './oceanpark_config.js';
import { OP_PLAY } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { heavyProp } from './destruct_heavy.js';

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// Horizontal distance from (x, z) to a collider's footprint.
const boxDist = (c, x, z) => Math.hypot(Math.max(0, c.minX - x, x - c.maxX), Math.max(0, c.minZ - z, z - c.maxZ));

// True when a solid (not see-through) at least minH tall above ground y stands within `near` m of (x, z).
export function hasCover(colliders, x, y, z, o = C) {
  for (const c of colliders) {
    if (c.bulletPass || c.maxY < y + o.minH || c.minY > y + 0.5) continue;
    if (boxDist(c, x, z) <= o.near) return true;
  }
  return false;
}

// Probe points of a `step` grid over `bounds` that are walkable (free) but have no cover nearby. Each placed
// object counts as cover for the probes after it. keep: [[x, z, r], ...] points to stay away from.
export function coverGaps(colliders, bounds, groundY, free, keep, o = C) {
  const out = [], placed = [];
  for (let z = bounds.minZ + o.step / 2; z < bounds.maxZ; z += o.step) {
    for (let x = bounds.minX + o.step / 2; x < bounds.maxX; x += o.step) {
      let spot = null;
      for (let k = 0; k < 24 && !spot; k++) {
        const a = k * 2.399, d = k ? o.reach * Math.sqrt(k / 24) : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        if (free(px, pz, o.r) && !keep.some(([kx, kz, kr]) => Math.hypot(px - kx, pz - kz) < kr)) spot = [px, pz];
      }
      if (!spot) continue;
      const y = groundY(spot[0], spot[1]);
      if (hasCover(colliders, spot[0], y, spot[1], o) || hasCover(placed, spot[0], y, spot[1], o)) continue;
      out.push(spot);
      placed.push({ minX: spot[0] - 1, maxX: spot[0] + 1, minZ: spot[1] - 1, maxZ: spot[1] + 1, minY: y, maxY: y + 2 });
    }
  }
  return out;
}

// A parked park service cart: painted body, cargo bed, four wheels, tow bar. Waist-high cover.
const cart = heavyProp('cart', function cart(b, M, P, x, y, z, alongX, i) { // a rocket breaks it (src/destruct_heavy.js)
  const [l, h, w] = C.cart, sx = alongX ? l : w, sz = alongX ? w : l, body = opPaint(M, OP_PAINT.kiosk, i);
  b.box(body, x, y + 0.3 + (h - 0.3) / 2, z, sx, h - 0.3, sz, { surface: 'metal' });
  b.box(P.dark, x, y + h + 0.02, z, sx - 0.12, 0.05, sz - 0.12, { collide: false });
  for (const a of [-1, 1]) for (const c of [-1, 1]) {
    const wx = alongX ? x + a * (l / 2 - 0.4) : x + c * (w / 2 - 0.02), wz = alongX ? z + c * (w / 2 - 0.02) : z + a * (l / 2 - 0.4);
    b.box(P.dark, wx, y + 0.22, wz, alongX ? 0.44 : 0.16, 0.44, alongX ? 0.16 : 0.44, { collide: false });
  }
  b.box(P.galv, alongX ? x + l / 2 + 0.3 : x, y + 0.45, alongX ? z : z + l / 2 + 0.3, alongX ? 0.6 : 0.05, 0.05, alongX ? 0.05 : 0.6, { collide: false });
  b.collider(x - sx / 2, y, z - sz / 2, x + sx / 2, y + h, z + sz / 2, { surface: 'metal' });
});

// A closed ticket booth: painted cabin, shuttered window, small overhanging roof. Full-height cover.
function booth(b, M, P, x, y, z, i) {
  const [w, h, d] = C.booth, body = opPaint(M, OP_PAINT.kiosk, i + 1), roof = opPaint(M, OP_PAINT.canopy, i);
  b.box(body, x, y + h / 2, z, w, h, d, { surface: 'metal' });
  b.box(P.shutterCorr, x, y + 1.55, z + d / 2 + 0.02, w - 0.4, 0.8, 0.04, { collide: false });
  b.box(P.kerb, x, y + 1.1, z + d / 2 + 0.12, w - 0.2, 0.06, 0.26, { collide: false });
  roofAndEaves(b, P, roof, x, y, z, w, d, h, 1); // thin zinc roof on a painted fascia (was a slab)
  cornerBoards(b, roof, x, y, z, w, d, h);
  signFace(b, M, 'tickets', x, y + h - 0.32, z + d / 2 + 0.03, w - 0.3, 0.38, 0);
  // back: a service door with its frame; sides: louvred vents
  b.box(P.dark, x, y + 1.05, z - d / 2 - 0.02, 0.86, 2.06, 0.04, { collide: false });
  b.box(P.shutter, x, y + 1.02, z - d / 2 - 0.035, 0.74, 1.96, 0.03, { collide: false });
  b.box(P.galv, x + 0.26, y + 1.0, z - d / 2 - 0.06, 0.12, 0.04, 0.03, { collide: false });
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) b.box(P.dark, x + s * (w / 2 + 0.015), y + 1.7 + k * 0.12, z, 0.03, 0.05, 0.7, { collide: false });
}

// A raised stone planter with shrubs (waist-high cover).
function raisedPlanter(b, P, foliage, x, y, z, alongX) {
  const [l, h, w] = C.planter, sx = alongX ? l : w, sz = alongX ? w : l;
  b.box(P.kerb, x, y + h / 2, z, sx, h, sz, { surface: 'stone' });
  b.box(P.soil, x, y + h + 0.01, z, sx - 0.24, 0.03, sz - 0.24, { collide: false });
  for (const s of [-0.28, 0.28]) foliage.add('shrub', x + (alongX ? s * l : 0), y + h, z + (alongX ? 0 : s * l), 0.8, hash(x, s) * 6.28, [0.96, 1.04, 0.92]);
}

// A raised planter filling the slot between the side of a stair along x (foot x0, top edge x1) and a retaining
// wall at z `to`, so the slot is no dead end: a kerb box the length of the flight with soil and shrubs on top.
function slotPlanter(b, P, foliage, x0, x1, side, to, y) {
  const h = C.slotPlanter, lo = Math.min(side, to), hi = Math.max(side, to), mx = (x0 + x1) / 2, mz = (lo + hi) / 2;
  b.box(P.kerb, mx, y + h / 2, mz, x1 - x0, h, hi - lo, { surface: 'stone' });
  b.box(P.soil, mx, y + h + 0.01, mz, x1 - x0 - 0.24, 0.03, hi - lo - 0.24, { collide: false });
  for (let x = x0 + C.slotShrubStep / 2; x < x1; x += C.slotShrubStep) foliage.add('shrub', x, y + h, mz, 0.7, hash(x, mz) * 6.28, [0.96, 1.04, 0.92]);
}

// Two stacked delivery boxes on a pallet (waist to chest-high cover; not breakable).
function boxes(b, M, P, x, y, z, i) {
  const [w, h, d] = C.boxes, wood = M.wood || P.hoist;
  b.box(wood, x, y + 0.07, z, w + 0.2, 0.14, d + 0.2, { surface: 'wood' });
  b.box(wood, x, y + 0.14 + h / 2, z, w, h, d, { surface: 'wood' });
  const off = (i % 2 ? 1 : -1) * 0.12;
  b.box(wood, x + off, y + 0.14 + h + 0.35, z - off, w * 0.75, 0.7, d * 0.75, { surface: 'wood' });
}

// Stair of 14 risers whose foot is at a0 and which rises toward dir (+1 / -1) along x or z, centred on `c`.
function stair(b, P, alongX, a0, dir, c, w, yLo) {
  const n = Math.round(G.step / G.riser);
  for (let t = 0; t < n; t++) {
    const s0 = a0 + dir * t * G.tread, s1 = a0 + dir * ((t + 1) * G.tread + G.treadOverlap), top = yLo + (t + 1) * G.riser;
    const lo = Math.min(s0, s1), hi = Math.max(s0, s1), mid = (lo + hi) / 2;
    if (alongX) b.box(P.slab, mid, (yLo - 0.2 + top) / 2, c, hi - lo, top - yLo + 0.2, w, { surface: 'concrete', c: 0.01 });
    else b.box(P.slab, c, (yLo - 0.2 + top) / 2, mid, w, top - yLo + 0.2, hi - lo, { surface: 'concrete', c: 0.01 });
  }
  return a0 + dir * n * G.tread;
}

// See-through railing (posts + top and mid rail) along x or z; blocks walking, not bullets.
function rail(b, P, alongX, at, s0, s1, y, h) {
  const len = s1 - s0, mid = (s0 + s1) / 2, put = (yy, hh, t) => (alongX
    ? b.box(P.galv, mid, y + yy, at, len, hh, t, { collide: false })
    : b.box(P.galv, at, y + yy, mid, t, hh, len, { collide: false }));
  put(h, 0.06, 0.07); put(h * 0.5, 0.04, 0.04);
  for (let k = 0, n = Math.max(1, Math.round(len / 2)); k <= n; k++) {
    const a = s0 + (len * k) / n;
    if (alongX) b.box(P.galv, a, y + h / 2, at, 0.06, h, 0.06, { collide: false });
    else b.box(P.galv, at, y + h / 2, a, 0.06, h, 0.06, { collide: false });
  }
  if (alongX) b.collider(s0, y, at - 0.1, s1, y + h, at + 0.1, { bulletPass: true, surface: 'metal' });
  else b.collider(at - 0.1, y, s0, at + 0.1, y + h, s1, { bulletPass: true, surface: 'metal' });
}

// The terrace railing gaps where the bridge and added plaza stairs cross terrace edges: [{ key, cut }, ...].
export function bridgeGaps() {
  const g = oceanparkGround(), q = g.cellOf(BR.x, BR.z0 - 1), i = q % g.nx, j = (q / g.nx) | 0;
  const qw = g.cellOf(BR.ewX0 - 0.5, BR.ewZ), iw = qw % g.nx, jw = (qw / g.nx) | 0;
  const gaps = [
    { key: `${i},${j},0,1`, cut: [BR.x - BR.w / 2 - 0.2, BR.x + BR.w / 2 + 0.2] },
    { key: `${iw},${jw},1,0`, cut: [BR.ewZ - BR.ewW / 2 - 0.2, BR.ewZ + BR.ewW / 2 + 0.2] },
  ];
  for (const ms of BR.midStairs) {
    const qm = ms.alongX ? g.cellOf(ms.edge + ms.dir * 0.5, ms.c) : g.cellOf(ms.c, ms.edge + ms.dir * 0.5);
    const im = qm % g.nx, jm = (qm / g.nx) | 0, sgn = ms.dir > 0 ? -1 : 1;
    gaps.push({ key: ms.alongX ? `${im},${jm},${sgn},0` : `${im},${jm},0,${sgn}`, cut: [ms.c - ms.w / 2 - 0.4, ms.c + ms.w / 2 + 0.4] });
  }
  return gaps;
}
export function bridgeGap() { return bridgeGaps()[0]; }

// T-junction lagoon bridge: N-S span from the level-6 north rim meeting an E-W span from the west upper
// plaza to an east stair down to the dry east bank (level 5) right above the z = -20 lip stair.
function lagoonBridge(b, P) {
  const g = oceanparkGround(), y = g.groundY(BR.x, BR.z0 - 1), yLo = y - G.step, hw = BR.w / 2;
  const mid = (BR.z0 + BR.z1) / 2, len = BR.z1 - BR.z0;
  b.box(P.slab, BR.x, y - BR.deckT / 2, mid, BR.w, BR.deckT, len, { surface: 'concrete' });
  b.box(P.kerb, BR.x, y - BR.deckT - 0.2, mid, BR.w - 0.6, 0.4, len, { collide: false });
  for (let z = BR.z0 + 2; z < BR.z1; z += BR.pierStep) {
    for (const s of [-1, 1]) b.box(P.kerb, BR.x + s * (hw - 0.4), (yLo + y - BR.deckT) / 2, z, BR.pier, y - BR.deckT - yLo, BR.pier, { surface: 'concrete' });
  }
  // N-S side rails stop at the E-W deck north edge so walkers turn freely east/west at the T-junction
  const ewZ0 = BR.ewZ - BR.ewW / 2, ewZ1 = BR.ewZ + BR.ewW / 2;
  for (const s of [-1, 1]) rail(b, P, false, BR.x + s * (hw - 0.05), BR.z0, ewZ0, y, BR.railH);
  // E-W lagoon crossing deck (y = 22.0) + piers + north/south railings + east stair to y = 18.5
  const ewLen = BR.ewX1 - BR.ewX0, ewMid = (BR.ewX0 + BR.ewX1) / 2;
  b.box(P.slab, ewMid, y - BR.deckT / 2, BR.ewZ, ewLen, BR.deckT, BR.ewW, { surface: 'concrete' });
  b.box(P.kerb, ewMid, y - BR.deckT - 0.2, BR.ewZ, ewLen, 0.4, BR.ewW - 0.6, { collide: false });
  for (let x = BR.ewX0 + 4; x < BR.ewX1 - 2; x += BR.pierStep) {
    if (Math.abs(x - BR.x) < hw + 0.6) continue;
    for (const s of [-1, 1]) b.box(P.kerb, x, (yLo + y - BR.deckT) / 2, BR.ewZ + s * (BR.ewW / 2 - 0.4), BR.pier, y - BR.deckT - yLo, BR.pier, { surface: 'concrete' });
  }
  rail(b, P, true, ewZ1 - 0.05, BR.ewX0, BR.ewX1, y, BR.railH);
  rail(b, P, true, ewZ0 + 0.05, BR.ewX0, BR.x - hw, y, BR.railH);
  rail(b, P, true, ewZ0 + 0.05, BR.x + hw, BR.ewX1, y, BR.railH);
  const nStair = Math.round(G.step / G.riser), xFoot = BR.ewX1 + nStair * G.tread;
  stair(b, P, true, xFoot, -1, BR.ewZ, BR.ewW, yLo); // rises westward from east bank onto deck
  for (const s of [-1, 1]) {
    const zAt = BR.ewZ + s * (BR.ewW / 2 - 0.08);
    b.add(P.galv, rodGeo(xFoot, yLo + 0.96, zAt, BR.ewX1, y + 0.96, zAt, 0.032, 6));
    for (const t of [0, 0.5, 1]) {
      const px = xFoot + (BR.ewX1 - xFoot) * t, py = yLo + (y - yLo) * t;
      b.box(P.galv, px, py + 0.48, zAt, 0.05, 0.96, 0.05, { collide: false });
    }
  }
  return xFoot;
}

// Closed service kiosk with a two-way roof deck: solid south parapet, railing north, stairs on both west and east flanks.
function overlook(b, M, P) {
  const g = oceanparkGround(), y = g.groundY((OV.x0 + OV.x1) / 2, (OV.z0 + OV.z1) / 2), top = y + G.step;
  const cx = (OV.x0 + OV.x1) / 2, cz = (OV.z0 + OV.z1) / 2, w = OV.x1 - OV.x0, d = OV.z1 - OV.z0, T = OV.parapetT;
  b.box(opPaint(M, OP_PAINT.kiosk, 4), cx, (y + top) / 2, cz, w, G.step, d, { surface: 'concrete' });
  b.box(P.kerb, cx, top + 0.03, cz, w + 0.1, 0.06, d + 0.1, { collide: false });
  b.box(P.shutterCorr, cx, y + 1.35, OV.z0 - 0.03, w - 1.6, 2.5, 0.05, { collide: false });
  b.box(opPaint(M, OP_PAINT.canopy, 1), cx, y + 2.85, OV.z0 - 0.7, w - 1.2, 0.1, 1.4, { collide: false });
  signFace(b, M, 'drinks', cx, y + 3.15, OV.z0 - 0.04, 2.6, 0.5, Math.PI);
  const ph = OV.parapetH, wall = opPaint(M, OP_PAINT.kiosk, 4);
  const sz0 = OV.z1 - T - OV.stairW / 2 - 0.1, open = [OV.z0 + 0.1, sz0 - OV.stairW / 2];
  const eastWLen = Math.max(0.4, open[1] - OV.z0);
  b.box(wall, OV.x1 - T / 2, top + ph / 2, OV.z0 + eastWLen / 2, T, ph, eastWLen, { surface: 'concrete' });
  b.box(wall, cx, top + ph / 2, OV.z1 - T / 2, w, ph, T, { surface: 'concrete' });
  rail(b, P, true, OV.z0 + 0.05, OV.x0, OV.x1 - T, top, 1.1);
  rail(b, P, false, OV.x0 + 0.05, open[0], open[1], top, 1.1);
  const n = Math.round(G.step / G.riser);
  stair(b, P, true, OV.x0 - n * G.tread, 1, sz0, OV.stairW, y);
  stair(b, P, true, OV.x1 + n * G.tread, -1, sz0, OV.stairW, y);
}

// Closed snack kiosks on the south promenade (OP_KIOSKS): a shuttered counter on the open face, a canopy over it,
// a menu board above, and a roof cap. Each stands against the wall or rail at its own edge of the promenade.
function promenadeKiosks(b, M, P) {
  const body = opPaint(M, OP_PAINT.kiosk, 3), cream = opPaint(M, OP_PAINT.kiosk, 4), y = KI.y, w = KI.len, h = KI.h;
  for (const [x, z0, z1, face] of KI.items) {
    const d = z1 - z0, cz = (z0 + z1) / 2, front = face > 0 ? z1 : z0, W = hutWalls(x, cz, w, d, face), doorAt = cz - face * 1.4;
    b.box(body, x, y + h / 2, cz, w, h, d, { surface: 'concrete' });
    roofAndEaves(b, P, cream, x, y, cz, w, d, h, face);
    cornerBoards(b, cream, x, y, cz, w, d, h);
    battens(b, body, W.left, z0, z1, y, y + h - 0.2, [doorAt - 0.62, doorAt + 0.62]);
    battens(b, body, W.right, z0, z1, y, y + h - 0.2);
    serviceDoor(b, P, cream, W.left, doorAt, y);
    plinthCourse(b, P, x, y, cz, w, d, face, { wall: W.left, at: doorAt, w: 1.4 });
    barredWindow(b, P, cream, W.left, doorAt + face * 2.2, y + 1.75);
    louvre(b, P, W.right, cz - face * 1.2, y + 2.15);
    louvre(b, P, W.right, cz + face * 1.2, y + 2.15);
    conduit(b, P, W.right, cz, y, h - 0.2);
    b.box(P.shutterCorr, x, y + 1.2, front + face * 0.03, w - 1.2, 1.5, 0.05, { collide: false });
    awning(b, P, opPaint(M, OP_PAINT.canopy, 2), cream, x, y + 2.24, front, face, w - 0.6, 0.6);
    signFace(b, M, 'drinks', x, y + h - 0.25, front + face * 0.04, 2.2, 0.42, face > 0 ? 0 : Math.PI);
  }
}

// Adds the bridge, the overlook, plaza connector stairs and the cover objects (after everything else that collides was built).
export function buildCover(b, M, P, foliage, spawns) {
  buildLips(b, P);
  lagoonBridge(b, P);
  overlook(b, M, P);
  const nStair = Math.round(G.step / G.riser);
  for (const ms of BR.midStairs) {
    const g0 = oceanparkGround();
    const yLo = ms.alongX ? g0.groundY(ms.edge - ms.dir * 1.5, ms.c) : g0.groundY(ms.c, ms.edge - ms.dir * 1.5);
    const a0 = ms.edge - ms.dir * nStair * G.tread;
    stair(b, P, ms.alongX, a0, ms.dir, ms.c, ms.w, yLo);
    if (ms.slotTo !== undefined && ms.alongX) {
      const side = ms.c + Math.sign(ms.slotTo - ms.c) * (ms.w / 2 + 0.01);
      slotPlanter(b, P, foliage, Math.min(a0, ms.edge), Math.max(a0, ms.edge), side, ms.slotTo, yLo);
    }
  }
  promenadeKiosks(b, M, P);
  const g = oceanparkGround(), S = opSpots();
  const keep = [
    ...spawns.map(([x, , z]) => [x, z, C.spawnKeep]),
    [BR.x, (BR.z0 + BR.z1) / 2, 14], [BR.ewX0, BR.ewZ, 6], [BR.ewX1 + 3, BR.ewZ, 7],
    [(OV.x0 + OV.x1) / 2, (OV.z0 + OV.z1) / 2, 11],
    ...BR.midStairs.map((ms) => [ms.alongX ? ms.edge - ms.dir * 3.2 : ms.c, ms.alongX ? ms.c : ms.edge - ms.dir * 3.2, 6]),
  ];
  const gaps = coverGaps(b.colliders, OP_PLAY, (x, z) => g.groundY(x, z), S.free, keep);
  gaps.forEach(([x, z], i) => {
    const y = g.groundY(x, z), k = Math.floor(hash(x, z) * 4), alongX = hash(z, x) > 0.5;
    if (k === 0) cart(b, M, P, x, y, z, alongX, i);
    else if (k === 1) booth(b, M, P, x, y, z, i);
    else if (k === 2) raisedPlanter(b, P, foliage, x, y, z, alongX);
    else boxes(b, M, P, x, y, z, i);
  });
  return gaps.length;
}
