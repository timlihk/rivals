// Pure glue for the three specials (no THREE, no DOM). The reducers stay in special_*.js; this file is the
// checks the game and the host share: sweep radius, fall waiver, hostile-record drop, yank length, room flag.
import { DRONE, DRONE_HULL, GRAPPLE, SPECIALS_NET, SPECIALS_IDS, SPECIALS_RULES } from './config_specials.js';
import { decodeDrone, decodeGrapple, decodeShrink } from './special_net.js';

// A bad optional field is omitted. It must not fail the rest of the message (net_validate.js clean()).
export const SKIP = Symbol('skip');

const WORLD = new Set(['world', 'static', 'geom', 'solid', 'map']);

export function isSpecial(id) {
  return SPECIALS_IDS.indexOf(id) >= 0;
}

// Missing rules, or a missing flag, means the specials are allowed. Only an explicit false turns them off.
export function allowSpecials(rules) {
  if (!rules || typeof rules !== 'object') return SPECIALS_RULES.allow !== false;
  if (rules.specials === false || rules.specials === 0) return false;
  return true;
}

export function fallSafe(fallGuard) {
  return typeof fallGuard === 'number' && fallGuard > 0;
}

// Centre-ray stand-in for a sphere sweep. `raycast(ox,oy,oz,dx,dy,dz,maxDist,hit)` fills hit.t / nx / ny / nz
// and returns true. The radius is passed through: the reported t is the sphere contact, not the centre.
export function sphereSweep(raycast, x, y, z, radius, dx, dy, dz, dist) {
  if (typeof raycast !== 'function' || !(dist > 0) || !(radius >= 0)) return null;
  const hit = {};
  const ok = raycast(x, y, z, dx, dy, dz, dist + radius, hit);
  // A miss returns false and still writes hit.t = maxDist (physics.js). That distance is the end of
  // the query, not a surface. Treating it as contact reflects velocity every step and the drone hovers.
  if (!ok || typeof hit.t !== 'number' || !Number.isFinite(hit.t)) return null;
  const t = hit.t - radius;
  if (t > dist) return null;
  return {
    t: t < 0 ? 0 : t,
    nx: Number.isFinite(hit.nx) ? hit.nx : 0,
    ny: Number.isFinite(hit.ny) ? hit.ny : 0,
    nz: Number.isFinite(hit.nz) ? hit.nz : 0,
    radius,
  };
}

// Ray vs sphere. Returns the entry distance, or null. radius is the caller's (DRONE.radius for a drone).
export function sphereRay(ox, oy, oz, dx, dy, dz, centre, radius, maxT) {
  if (!centre || !(radius > 0)) return null;
  const lx = centre.x - ox, ly = centre.y - oy, lz = centre.z - oz;
  const tca = lx * dx + ly * dy + lz * dz;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  const r2 = radius * radius;
  if (d2 > r2) return null;
  const t = tca - Math.sqrt(r2 - d2);
  if (!(t >= 0) || t > maxT) return null;
  return t;
}

// decode* never throws. A hostile record is SKIP so the surrounding state message still applies.
export function cleanSpecial(raw, type) {
  if (raw == null || typeof raw !== 'object' || (type && raw.t !== type)) return SKIP;
  const dec = raw.t === 'g' ? decodeGrapple(raw) : raw.t === 'd' ? decodeDrone(raw) : raw.t === 's' ? decodeShrink(raw) : null;
  return dec || SKIP;
}

export function droneInRange(body, pose, maxRange = DRONE.maxRange, slack = 1) {
  if (!body || !pose) return false;
  const dx = (pose.x - body.x), dy = (pose.y - body.y), dz = (pose.z - body.z);
  const lim = maxRange + slack;
  return dx * dx + dy * dy + dz * dz <= lim * lim;
}

// Host check of a remote drone pose against the pilot's body. A limited drone must sit inside its sphere; an
// unlimited one is only required to be a pose (the codec already bounds every coordinate, posLimit).
export function poseAccepted(body, pose, limited = DRONE.playerRangeLimit) {
  if (!body || !pose) return false;
  return limited ? droneInRange(body, pose) : true;
}

// Receiver check of a remote drone pose against the map: inside the bounds grown by DRONE_HULL.boundsPad (the
// honest client is walled in at the bounds, src/drone_world.js), above DRONE.poseMinY and at most
// maxAlt + poseAltSlack over floorY (the floor under the pose, as the receiver's own probe finds it). No bounds:
// nothing to check against (the codec still bounds each coordinate to posLimit).
export function poseInMap(pose, bounds, floorY) {
  if (!pose || ![pose.x, pose.y, pose.z].every(Number.isFinite)) return false;
  if (pose.y < DRONE.poseMinY) return false;
  if (Number.isFinite(floorY) && pose.y > floorY + DRONE.maxAlt + DRONE.poseAltSlack) return false;
  if (!bounds || ![bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ].every(Number.isFinite)) return true;
  const pad = DRONE_HULL.boundsPad;
  return pose.x >= bounds.minX - pad && pose.x <= bounds.maxX + pad && pose.z >= bounds.minZ - pad && pose.z <= bounds.maxZ + pad;
}

export function splashOk(pose, victim, radius = DRONE.diveRadius, slack = 0.75) {
  if (!pose || !victim) return false;
  const dx = victim.x - pose.x, dy = (victim.y || 0) - pose.y, dz = victim.z - pose.z;
  const lim = radius + slack;
  return dx * dx + dy * dy + dz * dz <= lim * lim;
}

// Host yank. The client does not get to name a distance: the pull is toward the shooter, capped, and it
// stops GRAPPLE.enemyPullMargin short of a wall. raycast(ox,oy,oz,dx,dy,dz,maxDist,hit) -> boolean.
export function adjudicateYank(victim, shooter, raycast, opts = {}) {
  const max = opts.max != null ? opts.max : GRAPPLE.enemyPullMax;
  const margin = opts.margin != null ? opts.margin : GRAPPLE.enemyPullMargin;
  const gap = opts.gap != null ? opts.gap : GRAPPLE.enemyGap;
  const speed = opts.speed != null ? opts.speed : GRAPPLE.enemyPullSpeed;
  const dt = opts.dt != null ? opts.dt : 1 / 60;
  const dx = shooter.x - victim.x, dy = shooter.y - victim.y, dz = shooter.z - victim.z;
  const dist = Math.hypot(dx, dy, dz);
  if (!(dist > 1e-6)) return { move: { x: 0, y: 0, z: 0 }, dist: 0, blocked: false };
  const room = dist - gap;
  let want = Math.min(speed * dt, max, Math.max(0, room));
  let blocked = false;
  const dirx = dx / dist, diry = dy / dist, dirz = dz / dist;
  if (want > 1e-6 && typeof raycast === 'function') {
    const hit = {};
    const ok = raycast(victim.x, victim.y, victim.z, dirx, diry, dirz, want + margin, hit);
    const t = (ok || typeof hit.t === 'number') ? hit.t : null;
    if (typeof t === 'number' && t >= 0 && t < want + margin - 1e-6) {
      const allowed = Math.max(0, Math.min(want, t - margin));
      blocked = allowed + 1e-6 < want;
      want = allowed;
    }
  }
  const k = want / dist;
  return { move: { x: dx * k, y: dy * k, z: dz * k }, dist: want, blocked };
}

// A beam shrinks an enemy only. A team-mate, the shooter, or a missing ally flag is never shrunk.
export function shrinkAllows(flags) {
  const f = flags || {};
  if (f.self === true || f.friendly === true || f.ally === true) return false;
  return f.ally === false;
}

// Missing tag is world. sky / moving / broken and anything else are refused.
export function surfaceTag(solid) {
  if (!solid || solid.tag == null) return 'world';
  const tag = typeof solid.tag === 'string' ? solid.tag : 'world';
  if (WORLD.has(tag)) return 'world';
  return tag;
}

// Beam tips are presentation only. Both the packet boundary and the range from the
// sender are checked before drawing. Only the ordinary hit path affects a victim.
export function cleanBeam(v) {
  return Array.isArray(v) && v.length===3 && v.every(n=>Number.isFinite(n)&&Math.abs(n)<=SPECIALS_NET.posLimit) ? v : SKIP;
}
// the shot-down record `sx` [x, y, z, shooterId] of a state (src/drone_down.js): a bad one is left out, the state stays
export function cleanDown(v) {
  return Array.isArray(v) && v.length === 4 && v.slice(0, 3).every((n) => Number.isFinite(n) && Math.abs(n) <= SPECIALS_NET.posLimit) &&
    Number.isInteger(v[3]) && v[3] >= 0 && v[3] <= SPECIALS_NET.idLimit ? v : SKIP;
}

// maxSpeed: the fastest the match's drone flies (it may have moved on since the mark)
export function allowedMark(roster, owner, mark, origin, maxSpeed = DRONE.maxSpeed) {
  const target = roster?.get(mark.id);
  if (!target?.ent?.alive || !roster.get(owner) || !roster.hostile(owner, mark.id, false)) return false;
  if (!(mark.life > 0 && mark.life <= DRONE.markLife)) return false;
  // Marks carry the original hit point. Both the pilot and the marked body may have moved since.
  const age = DRONE.markLife - mark.life;
  return droneInRange(origin, mark, DRONE.markRange, maxSpeed * age + 2) &&
    droneInRange(target.ent.body, mark, GRAPPLE.maxSpeed * age, 3);
}
