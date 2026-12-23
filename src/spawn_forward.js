// Forward respawns for a large team map (src/mode_tdm_spawn.js). After a combatant's first life, the next
// point is a walkable node 45-70 m from the current fight, on the respawning team's own side of it, unseen by
// and at least forwardEnemy from every living enemy. Each team rotates through three points on different
// bearings (the combatant's id plus its life picks one), so nobody can camp one corner and no single ridge
// takes every respawn. Null means the caller keeps its base spawn.
// The fight is worked out from the living combatants' current positions, which every client mirrors, so the
// host (its bots) and each human client (its own player) apply the same rule to the same picture. The owner
// still places the body and the position leaves in the existing state packet: no spawn message.
import { TEAM } from './config_team.js';

const TAU = Math.PI * 2;
const angDiff = (a, b) => { const d = Math.abs(a - b) % TAU; return d > Math.PI ? TAU - d : d; };

// The fight now: the mean midpoint of the opposing pairs that stand within forwardBand m of the closest
// pair. a, b: living combatants of the two sides [{ x, y, z }]. Null when either side has nobody.
export function fightFront(a, b) {
  if (!a || !b || !a.length || !b.length) return null;
  let best = Infinity;
  for (const p of a) for (const q of b) best = Math.min(best, Math.hypot(p.x - q.x, p.z - q.z));
  const lim = best + TEAM.forwardBand;
  let n = 0, x = 0, y = 0, z = 0;
  for (const p of a) {
    for (const q of b) {
      if (Math.hypot(p.x - q.x, p.z - q.z) > lim) continue;
      x += (p.x + q.x) / 2; y += ((p.y || 0) + (q.y || 0)) / 2; z += (p.z + q.z) / 2; n++;
    }
  }
  return { x: x / n, y: y / n, z: z / n };
}

// Centroid of a team's main spawn points (flex points excluded), or null.
export function teamCentre(map, team, teamSpawnSet) {
  const set = teamSpawnSet(map, team);
  if (!set || !set.points.length) return null;
  const flex = new Set(set.flex || []);
  const pts = set.points.filter((_, i) => !flex.has(i));
  if (!pts.length) return null;
  let x = 0, z = 0;
  for (const p of pts) { x += p[0]; z += p[2]; }
  return { x: x / pts.length, z: z / pts.length };
}

// Metres between the two teams' main spawn centroids.
export function endsApart(map, teamSpawnSet) {
  const a = teamCentre(map, 0, teamSpawnSet), b = teamCentre(map, 1, teamSpawnSet);
  return a && b ? Math.hypot(a.x - b.x, a.z - b.z) : 0;
}

// Walkable, unseen, enemy-clear candidates on the own side of the fight, nearest that side's axis first.
function candidates(o, front, axis) {
  const near = TEAM.forwardNear, far = TEAM.forwardFar, mid = (near + far) / 2, rings = [near, mid, far];
  const enemies = o.enemies || [], mates = o.mates || [], los = o.los || (() => false);
  const out = [], seen = new Set();
  for (let i = 0; i < TEAM.forwardAngles; i++) {
    const ang = (i / TEAM.forwardAngles) * TAU;
    if (angDiff(ang, axis) > TEAM.forwardSide) continue;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    for (const r of rings) {
      for (const dy of TEAM.forwardYs) {
        const sy = front.y + dy;
        const n = o.nodeAt(front.x + cos * r, sy, front.z + sin * r, TEAM.forwardSnap);
        if (!n || Math.abs(n.h - sy) > TEAM.forwardYSlop) continue;
        const key = `${Math.round(n.x)},${Math.round(n.h)},${Math.round(n.z)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const d = Math.hypot(n.x - front.x, n.z - front.z), bear = Math.atan2(n.z - front.z, n.x - front.x);
        if (d < near || d > far || angDiff(bear, axis) > TEAM.forwardSide) continue;
        const p = [n.x, n.h, n.z];
        if (mates.some((m) => Math.hypot(p[0] - m.x, p[2] - m.z) < TEAM.spawnStackDist)) continue;
        if (enemies.some((e) => Math.hypot(p[0] - e.x, p[2] - e.z) < TEAM.forwardEnemy || los(p, e))) continue;
        out.push({ p, bear, dev: angDiff(bear, axis), ring: Math.abs(d - mid), lift: Math.abs(n.h - front.y) });
      }
    }
  }
  // own-side axis first, then the middle ring, then the fight's own level; coordinates settle exact ties
  return out.sort((a, b) => a.dev - b.dev || a.ring - b.ring || a.lift - b.lift || a.p[0] - b.p[0] || a.p[2] - b.p[2]);
}

// One forward point [x, y, z, yaw facing the fight], or null when fewer than forwardMin safe, spread and
// reachable points exist. o: { front, home: own base { x, z }, enemies, mates, los(point, enemy),
// nodeAt(x, y, z, cells) -> { x, z, h } | null, reach(point) -> bool, id, life }
export function forwardPick(o) {
  const front = o.front, home = o.home;
  if (!front || !home || !o.nodeAt) return null;
  const axis = Math.atan2(home.z - front.z, home.x - front.x);
  const cand = candidates(o, front, axis);
  if (cand.length < TEAM.forwardMin) return null;
  const reach = o.reach || (() => true);
  const apart = (a, b) => Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) >= TEAM.forwardSep && angDiff(a.bear, b.bear) >= TEAM.forwardArc;
  // A failed path check rules out its neighbourhood too (the same cut-off ledge), without another check.
  const trio = [], cut = [], ledge = TEAM.forwardSep / 2;
  let checks = 0;
  for (const c of cand) {
    if (trio.length === TEAM.forwardMin || checks >= TEAM.forwardReach) break;
    if (!trio.every((t) => apart(t, c))) continue;
    if (cut.some((q) => Math.hypot(q[0] - c.p[0], q[2] - c.p[2]) < ledge)) continue;
    checks++;
    if (reach(c.p)) trio.push(c);
    else cut.push(c.p);
  }
  if (trio.length < TEAM.forwardMin) return null;
  trio.sort((a, b) => a.bear - b.bear);
  const n = TEAM.forwardMin, turn = ((((o.life | 0) + (o.id | 0)) % n) + n) % n;
  const p = trio[turn].p;
  return [p[0], p[1], p[2], Math.atan2(-(front.x - p[0]), -(front.z - p[2]))];
}
