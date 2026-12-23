// Dressing of the two spawn areas of Headland Park (visual only, no colliders): painted dado bands on
// rear/side walls, benches behind spawns, and overhead archway signage so neither team ever spawns
// staring at a blank concrete wall.
import { oceanparkGround } from './oceanpark_ground.js';
import { opPaint } from './oceanpark_look.js';
import { signFace } from './oceanpark_signs.js';
import { stationHall } from './oceanpark_station.js';
import { OP_SPAWN, OP_STATION, OP_PAINT } from './oceanpark_config.js';

export function dressSpawnRooms(b, M, P) {
  const g = oceanparkGround(), D = OP_SPAWN.dress, dado = opPaint(M, OP_PAINT.canopy, 3);
  const band = (x, z, w, d) => b.box(dado, x, g.yAt(x, z) + D.dado / 2, z, w, D.dado, d, { collide: false });
  const bench = (x, z) => {
    const y = g.yAt(x, z), [len, h, dep] = D.bench;
    b.box(P.hoist, x, y + h, z, len, 0.06, dep, { collide: false, c: 0.01 });
    for (const s of [-1, 1]) b.box(P.galv, x + s * (len / 2 - 0.15), y + h / 2, z, 0.06, h, dep - 0.06, { collide: false });
  };
  // Blue: open-fronted entrance pavilion (dado on west rear wall & south flank wall, benches along south wall)
  const A = OP_SPAWN.A, tw = OP_SPAWN.wallT;
  band(A.x0 + tw + 0.015, (A.z0 + A.z1) / 2, 0.03, A.z1 - A.z0);
  band((A.x0 + A.x1) / 2, A.z1 - tw - 0.015, A.x1 - A.x0, 0.03);
  for (const dx of D.benchAt) bench(A.x0 + dx, A.z1 - tw - D.bench[2] / 2 - 0.05);

  // Red: station concourse spawn bay (dado on north/south walls and flank piers, overhead sign above archway)
  const R = OP_SPAWN.B, H = stationHall(), S = OP_STATION, sx = S.spineX, st = S.wallT;
  band(sx + st / 2 + 0.015, (R.doorZ0 + R.doorZ1) / 2, 0.03, R.doorZ1 - R.doorZ0);
  band(sx + st / 2 + 0.015, (R.doorZ2 + R.doorZ3) / 2, 0.03, R.doorZ3 - R.doorZ2);
  band((sx + R.x1) / 2, S.coreZ0 + st / 2 + 0.015, R.x1 - sx, 0.03);
  band((sx + R.x1) / 2, H.z1 - st - 0.015, R.x1 - sx, 0.03);
  for (const dx of D.benchAt) bench(sx + dx, H.z1 - st - D.bench[2] / 2 - 0.05);
  signFace(b, M, 'cable', sx + st / 2 + 0.04, H.y + S.coreH - 0.25, 0, 2.0, 0.72, -Math.PI / 2);
}
