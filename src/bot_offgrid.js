// A bot whose feet are off the navigation grid: the node nearest its body (Nav.nodeIdAt weighs height only
// 1.5x) can be a tread or ledge metres above it, which it cannot climb. Seen on Ocean Park: a bot in the 1 m
// slot beside the step stair took the stair tread over its head as its path start and hopped against the
// stair's side for 40 s (bughunt2 #5). Such a bot starts its route from the nearest main-area node at its own
// level that it can walk to in a straight line instead.
import { NAV_DIMS } from './nav.js';

const OFFGRID = {
  reach: 16,   // m: how far around the body a node at its own level is looked for (a 1 m channel can run 13 m)
  level: 0.45, // m: a node within this height of the feet is at the body's level
  knee: 0.6,   // m: the straight-line check runs this far above the feet and the node
};

// the node a route should start from: the nearest one, unless it is out of reach above the feet; then the
// nearest level node in plain sight, or null when there is none (the plain start is used)
export function offGridStart(nav, physics, b) {
  const near = nav.nodeAt(b.x, b.y, b.z);
  if (!near || near.h - b.y <= NAV_DIMS.JUMP) return null;
  const c = nav.cell, k = Math.ceil(OFFGRID.reach / c);
  const ix = Math.floor((b.x - nav.minX) / c), iz = Math.floor((b.z - nav.minZ) / c);
  let best = -1, bd = Infinity;
  for (let jz = iz - k; jz <= iz + k; jz++) for (let jx = ix - k; jx <= ix + k; jx++) {
    if (jx < 0 || jz < 0 || jx >= nav.nx || jz >= nav.nz) continue;
    const cc = jz * nav.nx + jx, x = nav.minX + (jx + 0.5) * c, z = nav.minZ + (jz + 0.5) * c;
    const d = Math.hypot(x - b.x, z - b.z);
    if (d >= bd || d > OFFGRID.reach) continue;
    for (let id = nav.cellLo[cc]; id < nav.cellHi[cc]; id++) {
      if (!nav.main[id] || Math.abs(nav.nodeH[id] - b.y) > OFFGRID.level) continue;
      if (!physics.los(b.x, b.y + OFFGRID.knee, b.z, x, nav.nodeH[id] + OFFGRID.knee, z)) continue;
      best = id; bd = d;
    }
  }
  return nav.node(best);
}
