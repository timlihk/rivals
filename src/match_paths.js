// Exercise A*, waypoint pulling and visibility queries on the real grid before
// the first wave of bot decisions. Never choose a spawn, advance a bot or call
// randomNear. Use only fresh search scratch and an independent ray buffer.
import { Physics } from './physics.js';
import { PLAYER } from './config.js';

const ROUTES = 8, PROBES = 64, EXPAND = 1800;
export function preparePaths(nav) {
  if (!nav?.mainList?.length || nav.tick !== 0) return;
  const { mainList } = nav;
  const at = (t) => { const id = mainList[Math.floor(t * mainList.length)]; return { x: nav.x(id), z: nav.z(id), h: nav.nodeH[id] }; };
  const phys = new Physics(nav.physics.solids);
  const hit = {}, reuse = { pool: [], path: [] };
  try {
    for (let i = 0; i < PROBES; i++) {
      const f = i / PROBES;
      const a = at(f), b = at((f + 0.5) % 1);
      phys.los(a.x, a.h + PLAYER.eye, a.z, b.x, b.h + PLAYER.eye, b.z);
      phys.raycast(a.x, a.h + PLAYER.eye, a.z, 0, -1, 0, PLAYER.height, hit);
      if (i % (PROBES / ROUTES) === 0) nav.findPath(a.x, a.h, a.z, b.x, b.h, b.z, EXPAND, reuse);
    }
  } finally {
    nav.tick = 0;
    nav.stamp.fill(0);
    nav.closed.fill(0);
    nav.from.fill(0);
    nav.g.fill(0);
    if (nav.heap) nav.heap.size = 0;
    if (nav.raw) nav.raw.length = 0;
  }
}
