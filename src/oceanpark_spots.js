// Where things may stand on the Headland Park terraces: one shared clearance test for trees, furniture,
// standalone kiosks, crates and ride supports.
import { oceanparkGround, pairs } from './oceanpark_ground.js';
import { opBuildings } from './oceanpark_appear.js';
import { stationHall } from './oceanpark_station.js';
import { OP_SPAWN, OP_RIDES, OP_FURNITURE as F, OP_LIPS, OP_OVERLOOK as OV, OP_BRIDGE as BR } from './oceanpark_config.js';
import { lipXOf } from './oceanpark_cross.js';
import { OP_PLAY, OP_A, OP_AREA_KINDS } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { extent } from './hk_data.js';
import { insideAny } from './map_geo.js';

let cache = null;
export function opSpots() {
  if (cache) return cache;
  const g = oceanparkGround(), m = F.treeMargin, P = OP_PLAY;
  const box = { minX: P.minX - m, maxX: P.maxX + m, minZ: P.minZ - m, maxZ: P.maxZ + m };
  const polys = opBuildings().filter((b) => { const e = extent(b.pts); return !(e.x1 < box.minX || e.x0 > box.maxX || e.z1 < box.minZ || e.z0 > box.maxZ); }).map((b) => b.pts);
  const water = OP_A.filter((a) => OP_AREA_KINDS[a[0]] === 'water').map((a) => pairs(a, 1));
  const hall = stationHall(), A = OP_SPAWN.A, R = OP_SPAWN.shelterB, sw = OP_RIDES.swing, ca = OP_RIDES.carousel, Q = F.queue;
  const lipX = lipXOf(g);
  // rectangles nothing may stand in: Blue pavilion, Red promenade shelter, the two lip stairs and their cover
  // piers, station hall, swing plinth, carousel deck, station queue, standalone kiosks
  const rects = [
    [A.x0, A.z0, A.x1, A.z1],
    [R.x0, R.z0, R.x1, R.z1],
    ...OP_LIPS.stairs.map((s) => [lipX - 0.8, s.z - s.w / 2 - 0.6, lipX + 6.6, s.z + s.w / 2 + 0.6]),
    ...OP_LIPS.piers.map(([x, z, sx, sz]) => [x - sx / 2 - 0.4, z - sz / 2 - 0.4, x + sx / 2 + 0.4, z + sz / 2 + 0.4]),
    OP_LIPS.holdPad,
    [hall.x0, hall.z0, hall.x1, hall.z1],
    [OV.x0 - 6.6, OV.z0 - 0.6, OV.x1 + 6.6, OV.z1 + 0.6],
    [BR.ewX1 - 0.5, BR.ewZ - BR.ewW / 2 - 0.6, BR.ewX1 + 6.8, BR.ewZ + BR.ewW / 2 + 0.6],
    ...BR.midStairs.map((ms) => {
      const a0 = Math.min(ms.edge, ms.edge - ms.dir * 6.4) - 0.2, a1 = Math.max(ms.edge, ms.edge - ms.dir * 6.4) + 0.2;
      return ms.alongX ? [a0, ms.c - ms.w / 2 - 0.8, a1, ms.c + ms.w / 2 + 0.8] : [ms.c - ms.w / 2 - 0.8, a0, ms.c + ms.w / 2 + 0.8, a1];
    }),
    [sw.x - sw.plinth * 0.65, sw.z - sw.plinth * 0.65, sw.x + sw.plinth * 0.65, sw.z + sw.plinth * 0.65],
    [ca.x - ca.r - 1.2, ca.z - ca.r - 1.2, ca.x + ca.r + 1.2, ca.z + ca.r + 1.2],
    [Q.x0 - 0.8, Q.z[0] - 1.2, Q.x1 + 0.8, Q.z[Q.z.length - 1] + 1.2],
    ...F.kiosks.map(([kx, kz]) => [kx - 2.8, kz - 2.2, kx + 2.8, kz + 2.2]),
  ];
  const inRect = (r, x, z, pad) => x > r[0] - pad && x < r[2] + pad && z > r[1] - pad && z < r[3] + pad;
  const blocked = insideAny([...polys, ...water]);
  const hit = (x, z, r) => {
    for (const [sx, sz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      if (blocked(x + sx, z + sz)) return true;
    }
    return false;
  };
  const free = (x, z, r = F.clear) => {
    if (x < P.minX + r + 0.5 || x > P.maxX - r - 0.5 || z < P.minZ + r + 0.5 || z > P.maxZ - r - 0.5) return false;
    for (const q of rects) if (inRect(q, x, z, r)) return false;
    for (const s of g.stairRects) if (inRect(s, x, z, r + 1.3)) return false;
    if (g.closed[g.cellOf(x, z)]) return false;
    return !hit(x, z, r);
  };
  const freeOutside = (x, z, r = F.clear) => !hit(x, z, r) && !inRect(rects[1], x, z, r);
  const nearest = (x, z, r = F.clear, reach = 8) => {
    for (let k = 0; k < 80; k++) {
      const a = k * 2.399, d = 0.6 * Math.sqrt(k), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (d <= reach && free(px, pz, r)) return [px, pz];
    }
    return null;
  };
  cache = { free, freeOutside, nearest };
  return cache;
}
