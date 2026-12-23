import { spawnSafety } from './spawn_pick.js';
import { TEAM } from './config_team.js';
import { HOLD } from './config_hold.js';
import { DOM } from './dom_config.js';

// Test the exact node, including its floor. A safe anchor is necessary but
// cannot vouch for its neighbours around a corner.
export function holdSpawn(anchors, body, {enemies, mates}, los, nav) {
  const distance = a => Math.hypot(a.x - body.x, a.z - body.z);
  const safe = p => {
    if (!p.every(Number.isFinite)) return false;
    const s = spawnSafety(p, enemies, los);
    return !s.seen && s.near >= TEAM.forwardEnemy;
  };
  const free = p => mates.every(m =>
    Math.hypot(m.x - p[0], m.y - p[1], m.z - p[2]) >= TEAM.spawnStackDist);
  for (const a of [...anchors].sort((a,b) => distance(a) - distance(b))) {
    const centre = [a.x, a.y, a.z];
    if (!safe(centre)) continue;
    for (let i = 0; i < HOLD.spawnAttempts && nav?.randomNear; i++) {
      const n = nav.randomNear(...centre, HOLD.spawnMin, DOM.radius * HOLD.spawnRadiusShare, HOLD.spawnSamples);
      if (!n) continue;
      const point = [n.x, n.h, n.z];
      if (safe(point) && free(point)) return point;
    }
    if (free(centre)) return centre;
  }
  return null;
}
