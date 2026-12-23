// Where a respawning team member appears (pure: no THREE / DOM). The respawning client picks its own
// point from the map's team spawns, with no host round trip.
//   score = min(distance to the nearest living enemy, spawnFar) − spawnSeen·[an enemy sees the point]
//           − spawnStack·[a teammate stands on it] + spawnMate·[a teammate is near] + jitter
// A point with an enemy closer than spawnMinEnemy is never chosen while any other point is clear of that;
// when none is, the point farthest from the enemies wins. "Flex" points (forward spawns) are only used
// with no enemy within flexClear and none seeing them.
//   points: [[x, y, z]], enemies / mates: living combatants [{ x, y, z }], los(point, enemy) -> bool
import { TEAM } from './config_team.js';

const dist = (p, e) => Math.hypot(p[0] - e.x, p[1] - e.y, p[2] - e.z);

// { near: m to the nearest enemy (Infinity with none), seen: an enemy has a line of sight to the point }
export function spawnSafety(point, enemies, los) {
  let near = Infinity, seen = false;
  for (const e of enemies) {
    near = Math.min(near, dist(point, e));
    if (!seen && los(point, e)) seen = true;
  }
  return { near, seen };
}

// score without the random jitter (safety: spawnSafety's answer, worked out when not given)
export function spawnScore(point, enemies, mates, los, safety = spawnSafety(point, enemies, los)) {
  const md = mates.reduce((m, q) => Math.min(m, dist(point, q)), Infinity);
  return Math.min(safety.near, TEAM.spawnFar)
    - (safety.seen ? TEAM.spawnSeen : 0)
    - (md < TEAM.spawnStackDist ? TEAM.spawnStack : 0)
    + (md < TEAM.spawnMateDist ? TEAM.spawnMate : 0);
}

const flexOk = (s) => s.near >= TEAM.flexClear && !s.seen;

// index of the chosen point (-1 for an empty list); rnd: [0, 1) random source; opts.flex: Set / array of
// indices of flex points
export function pickSpawn(points, enemies, mates, los, rnd = Math.random, opts = {}) {
  const flex = new Set(opts.flex || []);
  const all = points.map((p, i) => ({ i, p, s: spawnSafety(p, enemies, los) }));
  const usable = all.filter((c) => !flex.has(c.i) || flexOk(c.s));
  const pool = usable.length ? usable : all;
  if (!pool.length) return -1;
  const clear = pool.filter((c) => c.s.near >= TEAM.spawnMinEnemy);
  if (!clear.length) return pool.reduce((a, b) => (b.s.near > a.s.near ? b : a)).i;
  let best = -1, bs = -Infinity;
  for (const c of clear) {
    const sc = spawnScore(c.p, enemies, mates, los, c.s) + rnd() * TEAM.spawnJitter;
    if (sc > bs) { bs = sc; best = c.i; }
  }
  return best;
}
