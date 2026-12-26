// Areas of Headland Park: the lagoon with stone rim & planted palm islands, the open-fronted Blue
// entrance pavilion on the west promenade, mapped trees + subtropical hillside woodland (instanced via
// src/oceanpark_foliage.js), and the notice board at the mapped information point.
// Map data (c) OpenStreetMap contributors (ODbL).
import { pavilionFloor } from './oceanpark_edging.js';
import * as THREE from 'three';
import { cylGeo, planeGeo, place } from './geo.js';
import { oceanparkGround, pairs } from './oceanpark_ground.js';
import { opSpots } from './oceanpark_spots.js';
import { opPaint, parkLibrary } from './oceanpark_look.js';
import { signFace } from './oceanpark_signs.js';
import { OP_SPAWN, OP_LAGOON as L, OP_FURNITURE as F, OP_PAINT, OP_STEEL, OP_SOFFIT, OP_ROOFLIGHT, OP_TREE_PIT, OP_WOOD } from './oceanpark_config.js';
import { parkTrim, parkLeanBuild } from './oceanpark_tier.js';
import { OP_PLAY, OP_A, OP_AREA_KINDS, OP_P, OP_TREES } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { extent, pointInPoly } from './hk_data.js';
import { registryOf } from './destruct_registry.js';

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const WOOD = { wood: 1, scrub: 1.5, garden: 1.6, grass: 2.2 };

// Natural subtropical canopy tints (multiplied onto vertex-shaded green base; subtle warm/cool variation).
const TREE_TINTS = [
  [0.95, 1.02, 0.92], // lush ficus
  [1.08, 1.05, 0.85], // sunlit olive
  [0.84, 0.96, 0.90], // deep coastal jade
  [1.02, 0.98, 0.88], // warm subtropical green
  [1.18, 0.72, 0.82], // subtle bougainvillea flowering accent (rare)
];

// The lagoon: animated water flush with the paving, bevelled stone rim, and planted palm islands.
export function buildLagoon(b, M, P, foliage) {
  const g = oceanparkGround();
  for (const a of OP_A) {
    if (OP_AREA_KINDS[a[0]] !== 'water') continue;
    const pts = pairs(a, 1), e = extent(pts), cx = (e.x0 + e.x1) / 2, cz = (e.z0 + e.z1) / 2;
    if (!g.inPlay(cx, cz)) continue;
    const y = g.yAt(cx, cz), tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
    const geo = new THREE.BufferGeometry(), pos = [], nor = [], uv = [], idx = [];
    for (const [x, z] of pts) { pos.push(x, y + L.depth, z); nor.push(0, 1, 0); uv.push(x, z); }
    for (const [i0, i1, i2] of tris) {
      const [ax, az] = pts[i0], [bx, bz] = pts[i1], [dx, dz] = pts[i2];
      if ((bz - az) * (dx - ax) - (bx - ax) * (dz - az) > 0) idx.push(i0, i1, i2); else idx.push(i0, i2, i1);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    b.add(P.water, geo);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 0.2) continue;
      b.box(P.kerb, (p[0] + q[0]) / 2, y + L.rimH / 2, (p[1] + q[1]) / 2, len + L.rimW, L.rimH, L.rimW, { collide: false, ry: Math.atan2(-(q[1] - p[1]), q[0] - p[0]), c: 0.02 });
    }
    for (const [fx, fz] of L.islands) {
      const x = e.x0 + (e.x1 - e.x0) * fx, z = e.z0 + (e.z1 - e.z0) * fz, w = L.island[0], h = L.island[1];
      if (!pointInPoly(pts, x, z)) continue;
      b.box(P.kerb, x, y + h / 2, z, w, h, w, { surface: 'stone', c: 0.04 });
      b.box(P.soil, x, y + h + 0.01, z, w - 0.3, 0.04, w - 0.3, { collide: false });
      foliage.add('palm', x, y + h, z, 0.95 + 0.15 * hash(x, z), hash(z, x) * 6.28, [1, 1.04, 0.95]);
      foliage.add('shrub', x + 0.55, y + h, z - 0.4, 0.72, hash(x, z + 2) * 6.28, [1.05, 1.08, 0.92]);
      b.collider(x - 0.24, y + h, z - 0.24, x + 0.24, y + h + 5.5, z + 0.24, { surface: 'wood' });
    }
  }
}

// A canopy column of either shelter: stone plinth with a chamfered top, a square steel section with
// rounded arrises, and on the desktop tiers a bearing plate with four anchor bolts at its foot. The two
// solid boxes and their colliders are unchanged; plate and bolts are trim that never casts a shadow.
// The chamfers belong to the merged world geometry, so only a desktop-class device builds them.
// onPlinth false: the one column that stood straight on the paving gets no plinth collider, and its plinth
// is desktop trim, so the lean tiers and the collision stay exactly as they were.
export function shelterPier(b, P, x, z, y, h, onPlinth = true) {
  const w = OP_SPAWN.post, S = OP_STEEL, plinth = 0.9, pw = w + S.plate[0], off = pw / 2 - S.bolt[0] * 1.6;
  const lean = parkLeanBuild();
  b.box(onPlinth ? P.kerb : parkTrim(P.kerb), x, y + plinth / 2, z, w + 0.16, plinth, w + 0.16, { surface: 'stone', c: lean ? 0 : S.plinthChamfer, collide: onPlinth });
  b.box(P.galv, x, y + h / 2, z, w, h, w, { surface: 'metal', c: lean ? 0 : S.chamfer });
  const trim = parkTrim(P.galv);
  b.box(trim, x, y + plinth + S.plate[1] / 2, z, pw, S.plate[1], pw, { collide: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add(trim, place(cylGeo(S.bolt[0], S.bolt[0], S.bolt[1], 6), x + sx * off, y + plinth + S.plate[1] + S.bolt[1] / 2, z + sz * off));
  }
}

// Under-canopy lining of either shelter: a pale painted steel deck with its ribs and two lamp fittings,
// hung just under the roof slab so the canopy does not read as a black void from below. Desktop tiers only;
// nothing here collides or casts a shadow (src/oceanpark_tier.js).
export function canopySoffit(b, M, P, cx, cz, yRoof, w, d, lamps = true) {
  const S = OP_SOFFIT, deck = parkTrim(parkLibrary(M).paint(...S.paint)), rib = parkTrim(P.galv), lamp = parkTrim(P.lamp);
  const lw = w - 2 * S.inset, ld = d - 2 * S.inset, y = yRoof - 0.006;
  b.add(deck, place(planeGeo(lw, ld, cx, cz), cx, y, cz, 0, Math.PI));
  const n = Math.max(1, Math.round(ld / S.step));
  for (let k = 0; k <= n; k++) b.box(rib, cx, y - S.rib[1] / 2, cz - ld / 2 + (ld * k) / n, lw, S.rib[1], S.rib[0], { collide: false });
  const reg = registryOf(b);
  for (const s of lamps ? [-1, 1] : []) {
    const draw = () => b.box(lamp, cx + s * lw * 0.25, y - S.rib[1] - S.lamp[1] / 2, cz, S.lamp[0], S.lamp[1], S.lamp[2], { collide: false });
    if (reg) reg.decor('lampFit', reg.capture(draw)); else draw();
  }
}

// The pavilion's canopy: a painted steel deck with two louvred rooflights (OP_ROOFLIGHT). The deck is built as
// the strips left round the openings, each with its soffit lining and stone cap; the openings carry a curb and
// galvanised fins that stripe the sun on the floor. Only the deck strips collide.
function pavilionRoof(b, M, P, A, yTop) {
  const R = OP_ROOFLIGHT, paint = opPaint(M, OP_PAINT.canopy, 1);
  const x0 = A.x0 - 0.6, x1 = A.x1 + 1.2, z0 = A.z0 - 0.7, z1 = A.z1 + 0.7;
  const ox0 = A.x0 + R.x[0], ox1 = A.x1 - R.x[1], bands = R.z.map(([a, c]) => [A.z0 + a, A.z0 + c]);
  const edges = [z0, ...bands.flat(), z1], strips = [[x0, z0, ox0, z1, false], [ox1, z0, x1, z1, false]];
  for (let i = 0; i < edges.length; i += 2) strips.push([ox0, edges[i], ox1, edges[i + 1], i === 2]);
  for (const [ax, az, bx, bz, lamps] of strips) {
    const cx = (ax + bx) / 2, cz = (az + bz) / 2, w = bx - ax, d = bz - az;
    b.box(paint, cx, yTop + 0.14, cz, w, 0.26, d, { surface: 'metal' });
    canopySoffit(b, M, P, cx, cz, yTop + 0.01, w, d, lamps);
    b.box(P.kerb, cx, yTop + 0.34, cz, w - 0.3, 0.16, d - 0.3, { collide: false });
  }
  const [ft, fd] = R.fin, [cw, ch] = R.curb;
  for (const [az, bz] of bands) {
    const cz = (az + bz) / 2, d = bz - az, len = ox1 - ox0, n = Math.round(len / R.step);
    for (let k = 1; k < n; k++) b.box(P.galv, ox0 + (len * k) / n, yTop + 0.27 - fd / 2, cz, ft, fd, d, { collide: false });
    for (const s of [-1, 1]) {
      b.box(P.galv, (ox0 + ox1) / 2, yTop + 0.27 + ch / 2, cz + s * (d / 2 + cw / 2), len + 2 * cw, ch, cw, { collide: false });
      b.box(P.galv, (ox0 + ox1) / 2 + s * (len / 2 + cw / 2), yTop + 0.27 + ch / 2, cz, cw, ch, d, { collide: false });
    }
  }
}

// The Blue team's entrance pavilion on the west promenade: solid west and south walls behind the spawns,
// wide open colonnade facing EAST into the sunlit promenade (never staring at a blank concrete wall!),
// covered by a generous overhanging park canopy with two louvred rooflights (pavilionRoof) and bilingual signage.
export function buildPavilion(b, M, P) {
  const g = oceanparkGround(), A = OP_SPAWN.A;
  const y = g.yAt((A.x0 + A.x1) / 2, (A.z0 + A.z1) / 2), h = OP_SPAWN.wallH, t = OP_SPAWN.wallT, post = OP_SPAWN.post;
  const cx = (A.x0 + A.x1) / 2, cz = (A.z0 + A.z1) / 2, W = A.x1 - A.x0;
  const wall = (x0, z0, x1, z1) => b.box(P.hall, (x0 + x1) / 2, y + h / 2 - 0.3, (z0 + z1) / 2, x1 - x0, h + 0.6, z1 - z0, { surface: 'concrete' });
  pavilionFloor(b, P, A, y);
  // Solid rear (west) wall + south flank wall; north and east sides are an open colonnade looking into the park!
  wall(A.x0, A.z0, A.x0 + t, A.z1);
  wall(A.x0, A.z1 - t, A.x1, A.z1);
  // Open colonnade piers along the east front (facing the promenade) and north flank
  for (const z of [A.z0 + post / 2, (A.z0 + A.z1) / 2 - 2.6, (A.z0 + A.z1) / 2 + 2.6, A.z1 - post / 2]) shelterPier(b, P, A.x1 - post / 2, z, y, h);
  shelterPier(b, P, cx, A.z0 + post / 2, y, h, false); // the north-flank column never had a plinth
  // Steel roof beams + overhanging turquoise/blue coastal park canopy roof + decorative fascia
  for (const z of [A.z0 + 0.2, cz, A.z1 - 0.2]) b.box(P.galv, cx, y + h - 0.12, z, W, 0.24, 0.22, { collide: false });
  pavilionRoof(b, M, P, A, y + h);
  // Overhead bilingual sign facing both into and out of the promenade
  signFace(b, M, 'exit', A.x1 + 0.8, y + h - 0.35, cz, 2.2, 0.9, Math.PI / 2);
}

// Red's promenade shelter, east of the lagoon wall: solid east and south walls, open colonnade facing WEST
// toward the plaza stairs. Same canopy and pier language as the Blue pavilion. The station concourse (OP_SPAWN.B)
// stays where it is; this shelter is where the team now stands.
export function buildRedShelter(b, M, P) {
  const g = oceanparkGround(), A = OP_SPAWN.shelterB;
  const y = g.yAt((A.x0 + A.x1) / 2, (A.z0 + A.z1) / 2), h = OP_SPAWN.wallH, t = OP_SPAWN.wallT, post = OP_SPAWN.post;
  const cx = (A.x0 + A.x1) / 2, cz = (A.z0 + A.z1) / 2, W = A.x1 - A.x0, D = A.z1 - A.z0;
  const wall = (x0, z0, x1, z1) => b.box(P.hall, (x0 + x1) / 2, y + h / 2 - 0.3, (z0 + z1) / 2, x1 - x0, h + 0.6, z1 - z0, { surface: 'concrete' });
  wall(A.x1 - t, A.z0, A.x1, A.z1);
  wall(A.x0, A.z1 - t, A.x1, A.z1);
  // piers stand between the spawn rows (OP_SPAWN.rowsB.z), never straight in front of one
  for (const z of [A.z0 + post / 2, ...OP_SPAWN.shelterPiersB]) shelterPier(b, P, A.x0 + post / 2, z, y, h);
  for (const z of [A.z0 + 0.2, cz, A.z1 - 0.2]) b.box(P.galv, cx, y + h - 0.12, z, W, 0.24, 0.22, { collide: false });
  b.box(opPaint(M, OP_PAINT.canopy, 0), cx - 0.3, y + h + 0.14, cz, W + 1.6, 0.26, D + 1.2, { surface: 'metal', c: 0.04 });
  canopySoffit(b, M, P, cx - 0.3, cz, y + h + 0.01, W + 1.6, D + 1.2);
  b.box(P.kerb, cx - 0.3, y + h + 0.34, cz, W + 1.0, 0.16, D + 0.6, { collide: false });
  signFace(b, M, 'exit', A.x0 - 0.8, y + h - 0.35, cz, 2.2, 0.9, -Math.PI / 2);
}

// Flush stone tree pit with recessed dark soil bed so promenade palms/trees do not grow out of bare tiles.
function treePit(b, P, x, y, z) {
  const T = OP_TREE_PIT, hw = T.kerbW / 2, rt = T.rimT, mid = hw - rt / 2, inn = T.kerbW - 2 * rt;
  for (const s of [-1, 1]) {
    b.box(P.kerb, x, y + T.kerbH / 2, z + s * mid, T.kerbW, T.kerbH, rt, { collide: false, c: 0.015 });
    b.box(P.kerb, x + s * mid, y + T.kerbH / 2, z, rt, T.kerbH, inn, { collide: false, c: 0.015 });
  }
  b.box(P.soil, x, y + T.soilH / 2, z, T.soilW, T.soilH, T.soilW, { collide: false });
}

// Instanced park trees, palms, planter shrubs, and hillside backdrop forest.
export function buildTrees(b, M, P, hgt, foliage) {
  const g = oceanparkGround(), S = opSpots(), R = OP_PLAY;
  const sea = g.yOfElev(0) + 0.4;
  let n = 0;
  // 1. Mapped individual OSM trees (in stone planters with real palms / broadleaved canopies)
  for (let i = 0; i < OP_P.length; i += 4) {
    if (OP_P[i] !== 0) continue;
    const x = OP_P[i + 1] * 0.1, z = OP_P[i + 2] * 0.1;
    if (!S.free(x, z, 1.2)) continue;
    const y = g.groundY(x, z), kind = OP_TREES[OP_P[i + 3]];
    const isPalm = kind === 'palm' || hash(x, z) < 0.35;
    b.box(P.kerb, x, y + 0.22, z, 1.65, 0.44, 1.65, { surface: 'stone', c: 0.03 });
    b.box(P.soil, x, y + 0.45, z, 1.35, 0.04, 1.35, { collide: false });
    if (isPalm) {
      foliage.add('palm', x, y + 0.42, z, 0.9 + 0.24 * hash(z, x), hash(x, z) * 6.28, [1, 1.03, 0.96]);
      b.collider(x - 0.24, y, z - 0.24, x + 0.24, y + 6.0, z + 0.24, { surface: 'wood' });
    } else {
      const tint = TREE_TINTS[i % 4];
      foliage.add('broad', x, y + 0.42, z, 0.88 + 0.22 * hash(x, z), hash(z, x) * 6.28, tint);
      b.collider(x - 0.28, y, z - 0.28, x + 0.28, y + 3.8, z + 0.28, { surface: 'wood' });
    }
    n++;
  }
  // 2. Mapped woods, gardens and scrub inside play area + near margin
  for (const a of OP_A) {
    const k = WOOD[OP_AREA_KINDS[a[0]]];
    if (!k) continue;
    const pts = pairs(a, 1), e = extent(pts), step = F.treeStep * k;
    for (let gz = Math.ceil(e.z0 / step) * step; gz < e.z1; gz += step) for (let gx = Math.ceil(e.x0 / step) * step; gx < e.x1; gx += step) {
      const x = gx + (hash(gx, gz) - 0.5) * step * 0.72, z = gz + (hash(gz, gx) - 0.5) * step * 0.72;
      if (!pointInPoly(pts, x, z)) continue;
      const inside = g.inPlay(x, z);
      if (inside ? !S.free(x, z, 1.0) : (!S.freeOutside(x, z, 1.0) || x < R.minX - F.treeMargin || x > R.maxX + F.treeMargin || z < R.minZ - F.treeMargin || z > R.maxZ + F.treeMargin)) continue;
      const y = inside ? g.groundY(x, z) : hgt(x, z);
      const r = hash(x * 1.7, z * 2.3);
      if (r < 0.28) {
        if (inside) treePit(b, P, x, y, z);
        foliage.add('palm', x, y, z, 0.85 + 0.3 * hash(z, x), r * 20, [0.96, 1.02, 0.94]);
        if (inside) b.collider(x - 0.22, y, z - 0.22, x + 0.22, y + 5.5, z + 0.22, { surface: 'wood' });
      } else if (r < 0.82) {
        const tint = TREE_TINTS[Math.floor(hash(x, z + 5) * TREE_TINTS.length)];
        const sc = r < 0.42 ? 1.18 : 0.85 + 0.3 * hash(x + 3, z);
        if (inside) treePit(b, P, x, y, z);
        foliage.add('broad', x, y, z, sc, r * 25, tint);
        if (inside) b.collider(x - 0.28, y, z - 0.28, x + 0.28, y + 3.6, z + 0.28, { surface: 'wood' });
      } else {
        foliage.add('shrub', x, y, z, 0.9 + 0.5 * hash(z, x + 7), r * 30, [0.95, 1.04, 0.9]);
      }
      n++;
    }
  }
  // 3. Backdrop hillside subtropical forest clusters (gives the headland real organic texture, lean on tablet)
  for (let i = 0; i < 180; i++) {
    const ang = hash(i, 61) * Math.PI * 2, dist = 125 + Math.pow(hash(i, 73), 0.75) * 440;
    const x = Math.cos(ang) * dist * 1.25, z = -30 + Math.sin(ang) * dist;
    if (g.inPlay(x, z) || !S.freeOutside(x, z, 2.2)) continue;
    const y = hgt(x, z);
    if (y < sea + 18) continue;
    const dx = hgt(x + 6, z) - hgt(x - 6, z), dz = hgt(x, z + 6) - hgt(x, z - 6);
    if (Math.hypot(dx, dz) / 12 > 0.65) continue; // leave sheer rocky cliffs bare
    const sc = 1.1 + 0.85 * hash(i, 89);
    const tint = TREE_TINTS[i % 4];
    foliage.add('hill', x, y - 0.4, z, sc, hash(i, 97) * 6.28, tint);
    n++;
  }
  return n + buildHillWood(hgt, foliage, sea);
}

// 4. The closed subtropical wood that covers a Hong Kong headland: trunkless crowns shoulder to shoulder on
// every slope round the park that is not cliff, shore or built on. No colliders, no shadows (backdrop only).
function buildHillWood(hgt, foliage, sea) {
  const g = oceanparkGround(), S = opSpots(), R = OP_PLAY, W = OP_WOOD, step = parkLeanBuild() ? W.leanStep : W.step;
  const grow = step / W.step;
  let n = 0;
  for (let gz = R.minZ - W.reach; gz <= R.maxZ + W.reach; gz += step) {
    for (let gx = R.minX - W.reach; gx <= R.maxX + W.reach; gx += step) {
      const x = gx + (hash(gx, gz) - 0.5) * step * 0.9, z = gz + (hash(gz, gx) - 0.5) * step * 0.9;
      const out = Math.hypot(Math.max(0, x - R.maxX, R.minX - x), Math.max(0, z - R.maxZ, R.minZ - z));
      if (out < W.clear || out > W.reach || g.inPlay(x, z) || hash(x * 0.37, z * 0.53) < W.thin) continue;
      if (!S.freeOutside(x, z, 2.5)) continue;
      const y = hgt(x, z);
      if (y < sea + W.seaClear) continue;
      const e = 5, slope = Math.hypot(hgt(x + e, z) - hgt(x - e, z), hgt(x, z + e) - hgt(x, z - e)) / (2 * e);
      if (slope > W.slope) continue;
      const far = Math.min(1, out / W.reach);
      if (hash(x * 0.91, z * 0.17) < W.farThin * far) continue; // far crowns are larger: fewer close the canopy
      const sc = (W.size[0] + (W.size[1] - W.size[0]) * far) * grow * (0.8 + 0.45 * hash(x + 9, z));
      const tint = TREE_TINTS[Math.floor(hash(x, z + 5) * 4)], k = 0.78 + 0.34 * hash(z + 3, x);
      // next to the terraces a crown is seen leaf by leaf: whole trees there (fewer of them), the trunkless
      // crowns behind
      if (out < W.near) {
        if (hash(z * 0.71, x * 0.29) > W.nearShare) continue;
        foliage.add('hill', x, y - 0.4, z, 1.0 + 0.6 * hash(x + 9, z), hash(x, z) * 6.28, [tint[0] * k, tint[1] * k, tint[2] * k]);
      } else foliage.add('canopy', x, y - 0.5, z, sc, hash(x, z) * 6.28, [tint[0] * k, tint[1] * k, tint[2] * k]);
      n++;
    }
  }
  return n;
}

// Park visitor map / notice board at the mapped OSM information point.
export function buildInfoBoard(b, M, P) {
  const g = oceanparkGround(), spot = opSpots().nearest(-83.7, -17.8, 1.5);
  if (!spot) return;
  const [x, z] = spot, y = g.groundY(x, z);
  for (const s of [-1, 1]) b.box(P.galv, x + s * 1.15, y + 1.25, z, 0.09, 2.5, 0.09, { surface: 'metal' });
  b.box(P.sign, x, y + 1.65, z, 2.4, 1.25, 0.10, { surface: 'wood' });
  signFace(b, M, 'tickets', x, y + 1.65, z, 2.2, 1.05, 0);
  // Small weather hood over the notice board
  b.box(opPaint(M, OP_PAINT.canopy, 3), x, y + 2.42, z, 2.65, 0.1, 0.7, { collide: false });
}
