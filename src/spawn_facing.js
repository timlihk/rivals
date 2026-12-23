// Spawn facing: a life must never start looking at a wall.
// The spawn tables carry positions only, and both modes used to hand every spawn of an end the same fixed
// yaw (src/maps.js yawA / yawB: due +x for blue, due -x for red). On the large maps that leaves spawns in a
// shelter, a shed doorway or behind a kiosk staring at the wall 2-4 m ahead.
// This module measures a facing instead: rays at eye height across a 60 deg cone (SPAWN_FACE in
// src/config_spawn.js), median free distance. A facing under minFree is replaced by the one that sees
// farthest while still pointing at the enemy side (within maxTurn of it).
// The answer depends only on the map's colliders, so it is measured on a spawn's first use and cached per
// arena build: the host's bots and each client's own player reach the same yaw from the same geometry.
// Nothing new goes on the wire: a spawn's yaw already travels in the existing state packet (or is derived
// from the round / the spawn point).
import { Physics } from './physics.js';
import { PLAYER } from './config.js';
import { SPAWN_FACE } from './config_spawn.js';

const TAU = Math.PI * 2;
const angDiff = (a, b) => { const d = Math.abs(a - b) % TAU; return d > Math.PI ? TAU - d : d; };
const wrap = (a) => { const x = a % TAU; return x > Math.PI ? x - TAU : x < -Math.PI ? x + TAU : x; };

// camera forward for a yaw (three.js YXZ yaw looking down -z): (-sin yaw, 0, -cos yaw)
const fwdX = (yaw) => -Math.sin(yaw), fwdZ = (yaw) => -Math.cos(yaw);

// yaw that faces from p towards q ({ x, z }): the same formula spawn_forward.js uses for forward spawns
export function yawTowards(p, q) {
  return Math.atan2(-(q.x - p[0]), -(q.z - p[2]));
}

// Centroid of a spawn list ([x, y, z] rows) as { x, z }, or null: the point an end faces.
export function spawnCentre(list) {
  if (!list || !list.length) return null;
  let x = 0, z = 0;
  for (const p of list) { x += p[0]; z += p[2]; }
  return { x: x / list.length, z: z / list.length };
}

const hit = { t: 0, solid: null, nx: 0, ny: 0, nz: 0 }; // one record, reused: this runs at spawn only

// Metres from (x, z) to the edge of the play area along the ray, capped at SPAWN_FACE.maxFree: past the
// edge there is only backdrop, and a life looking off the map is as badly placed as one facing a wall.
function edgeAhead(bounds, x, z, dx, dz, max) {
  if (!bounds) return max;
  let t = max;
  if (dx > 1e-9) t = Math.min(t, (bounds.maxX - x) / dx);
  else if (dx < -1e-9) t = Math.min(t, (bounds.minX - x) / dx);
  if (dz > 1e-9) t = Math.min(t, (bounds.maxZ - z) / dz);
  else if (dz < -1e-9) t = Math.min(t, (bounds.minZ - z) / dz);
  return Math.max(0, t);
}

// metres to the first solid straight ahead of (x, y, z) at eye height, capped by the map edge/maxFree
export function freeAhead(physics, x, y, z, yaw, bounds) {
  const dx = fwdX(yaw), dz = fwdZ(yaw);
  const max = edgeAhead(bounds, x, z, dx, dz, SPAWN_FACE.maxFree);
  if (!physics.raycast(x, y, z, dx, 0, dz, max, hit)) return max;
  return hit.t;
}

// Median free distance across the cone a fresh life looks down (SPAWN_FACE.cone wide, eye height).
export function facingFree(physics, p, yaw, bounds) {
  const n = SPAWN_FACE.rays, half = SPAWN_FACE.cone / 2, step = SPAWN_FACE.cone / (n - 1);
  const y = p[1] + PLAYER.eye, out = [];
  for (let i = 0; i < n; i++) out.push(freeAhead(physics, p[0], y, p[2], yaw - half + step * i, bounds));
  out.sort((a, b) => a - b);
  return out[(n - 1) >> 1];
}

// A world without ray casts (unit-test stubs) cannot be measured: every spawn keeps the map's fixed yaw.
const rayable = (physics) => !!physics && typeof physics.raycast === 'function';

// Candidate facings for a spawn: aim - maxTurn .. aim + maxTurn in SPAWN_FACE.step, exact aim included.
function candidates(aim) {
  const lim = SPAWN_FACE.maxTurn, step = SPAWN_FACE.step, out = [0];
  for (let a = step; a <= lim + 1e-9; a += step) out.push(a, -a);
  return out.map((d) => ({ d, yaw: wrap(aim + d) }));
}

const cache = new WeakMap(); // physics world -> Map(spawn key -> chosen yaw)

// A team start asks about several fixed points in a single tick. Measure
// these into a separate table during loading. Use the result only if the
// point and heading match exactly and no collider was broken or replaced
// before first use. Keep the ordinary first-use cache semantics thereafter.
const previews = new WeakMap();
export function prepareFacings(physics, map, groups) {
  if (!(physics instanceof Physics) || physics.raycast !== Physics.prototype.raycast) return;
  const solids = physics.solids.slice(), probe = new Physics(solids);
  const rows = new Map();
  for (const { points, aim, fallback } of groups) {
    if (!aim) continue;
    for (const p of points) {
      const heading = yawTowards(p, aim);
      const yaw = pickFacing(probe, p, heading, fallback, map.bounds);
      rows.set(p, { heading, fallback, yaw });
    }
  }
  previews.set(physics, { map, solids, rows });
}

function previewYaw(physics, map, p, heading, fallback) {
  const prep = previews.get(physics);
  if (!prep || prep.map !== map) return;
  const row = prep.rows.get(p);
  if (!row || row.heading !== heading || row.fallback !== fallback) return;
  const list = physics.solids;
  if (list.length !== prep.solids.length) return;
  for (let i = 0; i < list.length; i++) if (list[i] !== prep.solids[i]) return;
  return row.yaw;
}

// The facing a spawn should use. p: [x, y, z]; aim: a point of the enemy side ({ x, z }) or null to aim at
// the map centre; fallback: the end's fixed yaw. Returns `fallback` when that already sees far enough.
export function spawnYaw(physics, map, p, aim, fallback) {
  if (!rayable(physics) || !p) return fallback;
  const at = aim || mapCentre(map);
  if (!at) return fallback;
  const aimYaw = yawTowards(p, at);
  let per = cache.get(physics);
  if (!per) cache.set(physics, (per = new Map()));
  const key = `${p[0].toFixed(2)},${p[1].toFixed(2)},${p[2].toFixed(2)},${aimYaw.toFixed(3)},${fallback.toFixed(3)}`;
  const got = per.get(key);
  if (got !== undefined) return got;
  const yaw = previewYaw(physics, map, p, aimYaw, fallback) ?? pickFacing(physics, p, aimYaw, fallback, map && map.bounds);
  per.set(key, yaw);
  return yaw;
}

function mapCentre(map) {
  const b = map && map.bounds;
  return b ? { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 } : null;
}

// The rule itself (exposed for the audit tool and the tests): keep the fallback unless it is cramped.
export function pickFacing(physics, p, aimYaw, fallback, bounds) {
  const now = facingFree(physics, p, fallback, bounds);
  if (now >= SPAWN_FACE.minFree) return fallback;
  let best = null;
  for (const c of candidates(aimYaw)) {
    const free = facingFree(physics, p, c.yaw, bounds);
    if (best && (free < best.free - 1e-9 || (free < best.free + 1e-9 && Math.abs(c.d) >= Math.abs(best.d)))) continue;
    best = { yaw: c.yaw, d: c.d, free };
  }
  return best && best.free > now + SPAWN_FACE.gain ? best.yaw : fallback;
}

// Measurements for one spawn, for tools/spawn-facing-audit.mjs and test/spawn_facing.test.mjs.
// -> { now, nowFree, aim, aimFree, best, bestFree, chosen, chosenFree, turned }
export function facingReport(physics, map, p, aim, fallback) {
  const at = aim || mapCentre(map);
  if (!rayable(physics) || !at) return null;
  const bounds = map && map.bounds;
  const aimYaw = yawTowards(p, at), now = facingFree(physics, p, fallback, bounds), aimFree = facingFree(physics, p, aimYaw, bounds);
  let best = { yaw: aimYaw, free: aimFree };
  for (const c of candidates(aimYaw)) {
    const free = facingFree(physics, p, c.yaw, bounds);
    if (free > best.free + 1e-9) best = { yaw: c.yaw, free };
  }
  const chosen = spawnYaw(physics, map, p, aim, fallback);
  return {
    now: fallback, nowFree: now, aim: aimYaw, aimFree, best: best.yaw, bestFree: best.free,
    chosen, chosenFree: chosen === fallback ? now : facingFree(physics, p, chosen, bounds),
    turned: angDiff(chosen, fallback),
  };
}
