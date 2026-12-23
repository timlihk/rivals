// Flag bases for a map, cached per map object for the life of the page (src/ctf_bases.js does the work).
//   ctfPlacement(key, map, physics, nav) -> { ok, bases: [[x, y, z] blue, red], fairness } | { ok: false, reason }
// The host places the bases and sends them in its 'start', so a guest never needs this.
import { placeBases } from './ctf_bases.js';
import { teamSpawnSet } from './maps.js';
import { CTF } from './config_ctf.js';

const CACHE = new WeakMap();

export function ctfPlacement(key, map, physics, nav) {
  if (!map || !physics || !nav || typeof nav.nodeAt !== 'function') return { ok: false, reason: 'no-nav', fairness: {} };
  const hit = CACHE.get(map);
  if (hit) return hit;
  let out;
  try {
    out = placeBases({
      spawns: { A: teamSpawnSet(map, 0).points, B: teamSpawnSet(map, 1).points }, nav,
      los: (ax, ay, az, bx, by, bz) => physics.los(ax, ay, az, bx, by, bz),
      override: CTF.overrides[key], measure: false,
    });
  } catch (e) {
    out = { ok: false, reason: 'error', fairness: {} };
  }
  CACHE.set(map, out);
  return out;
}
