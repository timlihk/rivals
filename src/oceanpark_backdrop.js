// Backdrop buildings of Headland Park (outside the play area, no colliders, no shadow casting): where OSM
// gives neither a height nor an appearance tag, a building takes a role by size, a hotel block (storeys,
// balcony slabs with coloured fronts and rails) or a low service building (one storey, hipped roof); tagged
// buildings keep their tags. Floors sit low on the downhill side so no building stands on a tall plinth.
// Also the invented pier pavilion below the south-west slope (OSM maps no pier there).
import { STYLE } from './hk_facade.js';
import { obb } from './hk_roof.js';
import { OP_BF, pairs, oceanparkGround } from './oceanpark_ground.js';
import { seaDistance } from './oceanpark_coast.js';
import { opPaint } from './oceanpark_look.js';
import { OP_BACKDROP_BLD as K, OP_PAINT } from './oceanpark_config.js';
import { OP_C } from '../assets/maps/hk_oceanpark/oceanpark_data.js';

const pick = (list, i) => list[((i % list.length) + list.length) % list.length];

function area(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}

// How close a footprint is to its oriented bounding box (1 = a rectangle).
export function rectangularity(pts) {
  const o = obb(pts), box = 4 * o.hu * o.hv;
  return box > 0 ? area(pts) / box : 0;
}

// The role of a backdrop building: 'hotel', 'service' or null (keep the tagged / usual look).
export function backdropRole(bld, look) {
  if (!(bld.flags & OP_BF.assumed) || !look.inferred || bld.flags & OP_BF.roof || bld.flags & OP_BF.animal) return null;
  return area(bld.pts) > K.hotelArea ? 'hotel' : 'service';
}

// Height, wall colour, façade style and roof of a backdrop building. Returns { look, h, role, why }.
export function backdropLook(bld, look) {
  const role = backdropRole(bld, look), rect = rectangularity(bld.pts) >= K.rectK, seed = bld.id;
  let h = Math.max(2.6, bld.h - bld.min), out = look, why = null;
  if (role === 'hotel') {
    h = K.hotelStoreys * K.storeyH + 0.6;
    const wall = pick(K.hotelWalls, seed);
    out = { ...look, style: 'punched', wall, floorH: K.storeyH, s: [STYLE.punched, look.s[1], K.storeyH, look.s[3]], roof: { ...look.roof, shape: 'flat', h: 0 } };
    why = `style inferred: hotel block, ${K.hotelStoreys} storeys with balconies (no height or appearance tag)`;
  } else if (role === 'service') {
    h = K.serviceH + (rect ? K.serviceRoofK * 6 : 0);
    const wall = pick(K.serviceWalls, seed);
    const roof = rect ? { ...look.roof, shape: 'hipped', h: K.serviceRoofK * 6, colour: pick(OP_PAINT.roofTile, seed) } : { ...look.roof, shape: 'flat', h: 0 };
    out = { ...look, style: 'punched', wall, s: [STYLE.punched, look.s[1], K.serviceH - 0.4, look.s[3]], roof };
    why = `style inferred: low service building${rect ? ', hipped tile roof' : ''} (no height or appearance tag)`;
  } else if (!look.tagged.roofShape && rect && area(bld.pts) < 900 && look.roof.shape === 'flat' && !(bld.flags & OP_BF.roof)) {
    const rh = Math.min(3, Math.max(1.4, h * 0.22));
    out = { ...look, roof: { ...look.roof, shape: 'hipped', h: rh, colour: look.roof.colour } };
    h += rh;
    why = 'roof inferred: hipped (no roof:shape tag)';
  }
  return { look: out, h, role, why };
}

// Level floor of a backdrop building on a slope: low on the downhill side, but never buried uphill.
export function backdropFloor(sr, wallH) {
  return Math.max(sr.low + 0.3, Math.min(sr.low + K.plinthMax, sr.high - wallH * K.showUp));
}

// Stepped parapet crown, rooftop penthouse box, and chiller plant on tall flat-roofed backdrop buildings.
export function addRooftopCrown(far, P, ptsCW, roofY, seed) {
  const o = obb(ptsCW);
  if (o.hu < 4.5 || o.hv < 4.5) return;
  const ry = Math.atan2(-o.uz, o.ux), ph = 1.9 + (seed % 3) * 0.45;
  const pw = Math.min(o.hu * 1.1, 8.5), pd = Math.min(o.hv * 1.1, 6.0);
  far.box(P.hall, o.cx, roofY + ph / 2, o.cz, pw, ph, pd, { collide: false, ry });
  far.box(P.kerb, o.cx, roofY + ph + 0.08, o.cz, pw + 0.35, 0.16, pd + 0.35, { collide: false, ry });
  if (o.hu > 7.5) {
    const off = pw * 0.68;
    far.box(P.shutter, o.cx + o.ux * off, roofY + 0.45, o.cz + o.uz * off, 1.8, 0.9, 1.4, { collide: false, ry });
  }
}

// Balcony slabs with coloured fronts and rails along the long outer edges of a hotel block.
export function addBalconies(far, M, P, ptsCW, floorY, storeys, seed) {
  const front = opPaint(M, K.balconyFronts, seed);
  for (let i = 0; i < ptsCW.length; i++) {
    const p = ptsCW[i], q = ptsCW[(i + 1) % ptsCW.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 8) continue;
    const dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L, nx = dz, nz = -dx, ry = Math.atan2(-dz, dx);
    const w = L - 2.4, mx = (p[0] + q[0]) / 2 + nx * K.balconyD / 2, mz = (p[1] + q[1]) / 2 + nz * K.balconyD / 2;
    for (let f = 1; f < storeys; f++) {
      const y = floorY + f * K.storeyH;
      far.box(P.kerb, mx, y, mz, w, K.balconyT, K.balconyD, { collide: false, ry });
      far.box(front, mx + nx * K.balconyD / 2, y + K.balconyRail * 0.35, mz + nz * K.balconyD / 2, w, K.balconyRail * 0.7, 0.06, { collide: false, ry });
      far.box(P.galv, mx + nx * K.balconyD / 2, y + K.balconyRail, mz + nz * K.balconyD / 2, w, 0.05, 0.06, { collide: false, ry });
      for (const u of [-w / 2 + 0.1, 0, w / 2 - 0.1]) {
        far.box(P.galv, mx + nx * K.balconyD / 2 + dx * u, y + K.balconyRail * 0.85, mz + nz * K.balconyD / 2 + dz * u, 0.05, K.balconyRail * 0.32, 0.05, { collide: false, ry });
      }
    }
  }
}

// The invented pier with an open pavilion at its end, from the coast point nearest K.pier.toward.
export function buildPier(far, M, P, hgt) {
  const g = oceanparkGround(), sea = g.yOfElev(0) + 0.4, T = K.pier;
  let best = null, bd = Infinity;
  for (const c of OP_C) for (const [x, z] of pairs(c, 0)) { const d = Math.hypot(x - T.toward[0], z - T.toward[1]); if (d < bd) { bd = d; best = [x, z]; } }
  if (!best) return null;
  // seaward: the direction in which the distance out to sea grows fastest
  const e = 10, gx = seaDistance(best[0] + e, best[1]) - seaDistance(best[0] - e, best[1]), gz = seaDistance(best[0], best[1] + e) - seaDistance(best[0], best[1] - e);
  const L = Math.hypot(gx, gz) || 1, ux = gx / L, uz = gz / L, ry = Math.atan2(-uz, ux), deck = sea + T.deckUp;
  const wood = M.wood || P.hoist, roofC = opPaint(M, OP_PAINT.roofMetal, 0), cream = opPaint(M, OP_PAINT.kiosk, 4);
  const at = (s, t) => [best[0] + ux * s - uz * t, best[1] + uz * s + ux * t];
  const [mx, mz] = at(T.len / 2, 0);
  far.box(wood, mx, deck - 0.12, mz, T.len, 0.24, T.w, { collide: false, ry });
  for (let s = 2; s < T.len; s += T.pileStep) for (const t of [-1, 1]) {
    const [px, pz] = at(s, t * (T.w / 2 - 0.3));
    far.box(P.dark, px, (deck + sea - 3) / 2, pz, 0.3, deck - sea + 3, 0.3, { collide: false });
  }
  for (const t of [-1, 1]) { const [rx, rz] = at(T.len / 2, t * (T.w / 2 - 0.05)); far.box(P.galv, rx, deck + 1.0, rz, T.len, 0.06, 0.06, { collide: false, ry }); }
  const [cx, cz] = at(T.len + T.pav / 2 - 1, 0), hp = T.pav / 2;
  far.box(wood, cx, deck - 0.12, cz, T.pav + 1, 0.24, T.pav + 1, { collide: false, ry });
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const [px, pz] = [cx + (ux * a - uz * b) * (hp - 0.3), cz + (uz * a + ux * b) * (hp - 0.3)];
    far.box(cream, px, deck + T.pavH / 2, pz, 0.32, T.pavH, 0.32, { collide: false });
  }
  far.box(cream, cx, deck + T.pavH + 0.15, cz, T.pav + 0.4, 0.3, T.pav + 0.4, { collide: false, ry });
  // pyramidal roof: four sloped faces, merged into the far builder as thin rotated slabs
  for (let k = 0; k < 4; k++) {
    const a = ry + (k * Math.PI) / 2, ox = Math.cos(a), oz = -Math.sin(a), slope = Math.atan2(T.roofH, hp + 0.3);
    const len = Math.hypot(T.roofH, hp + 0.3), g2 = far.box(roofC, 0, 0, 0, T.pav + 0.8, 0.14, len, { collide: false });
    g2.rotateX(slope); // the outer (+z) edge low
    g2.rotateY(a + Math.PI / 2);
    g2.translate(cx + ox * (hp + 0.3) / 2, deck + T.pavH + 0.3 + T.roofH / 2, cz + oz * (hp + 0.3) / 2);
  }
  return { x: cx, z: cz, deck, hgt: hgt(best[0], best[1]) };
}
