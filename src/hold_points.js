// Capture point placement for a map, cached per map object (src/dom_points.js does the work).
//   holdPlacement(map, physics, nav) -> { ok: true, points: [{ name, x, y, z } x3], fairness, mirrored }
//                                     | { ok: false, reason, fairness }
// The lobby asks this before it offers Hold on a map, and the match start uses the same answer, so the
// host and every client place A, B, C identically and a map that cannot host the mode says why.
// placePoints costs 15-37 ms per map (two nav distance fields), which is why the result is cached on the
// map object for the life of the page.
import { placePoints, navPathLen } from './dom_points.js';
import { teamSpawnSet } from './maps.js';

const CACHE = new WeakMap();

export function holdPlacement(map, physics, nav) {
  if (!map || !physics || !nav || typeof nav.nodeAt !== 'function') return { ok: false, reason: 'no-nav', fairness: {} };
  const hit = CACHE.get(map);
  if (hit) return hit;
  let out;
  try {
    out = placePoints({
      bounds: map.bounds,
      spawns: { A: teamSpawnSet(map, 0).points, B: teamSpawnSet(map, 1).points },
      colliders: physics.solids,
      nodeAt: (x, y, z, cells) => nav.nodeAt(x, y, z, cells),
      pathLen: navPathLen(nav),
    });
  } catch (e) {
    out = { ok: false, reason: 'error', fairness: {} };
  }
  if (out && out.ok) CACHE.set(map, out);
  else CACHE.set(map, out || { ok: false, reason: 'error', fairness: {} });
  return out;
}

// does this map offer Hold? (a cache hit after the first call, cheap enough for a lobby render)
export function holdOffered(map, physics, nav) {
  const r = holdPlacement(map, physics, nav);
  return !!(r && r.ok);
}

// the three [x, y, z] the rules state keeps (the shapes dom_rules.createState accepts)
export const pointTriples = (pts) => pts.map((p) => [p.x, p.y, p.z]);
