// Spawn facing: a life never starts looking at a wall (src/spawn_facing.js, tuning in src/config_spawn.js).
// Every map's spawn lists carry positions only; both modes used to hand all spawns of an end the same fixed
// yaw (maps.js yawA / yawB), which left the large maps' spawns inside a shelter staring at the wall 2-4 m
// ahead. Here every spawn a mode can use, on every map, must look into at least SPAWN_FACE.minFree metres of
// open space (median over the 60 deg cone at eye height) - or sit in SPAWN_FACE_ALLOW with a reason.
// Worlds are built in plain Node, as test/colliders_pinned.test.mjs does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPAWN_FACE } from '../src/config_spawn.js';
import { facingFree, freeAhead, spawnCentre, spawnYaw, yawTowards } from '../src/spawn_facing.js';

// A wall two metres north of the origin (z = -2), everything else open: a ray heading at it stops there.
function wallWorld(wz = -2) {
  const hits = [];
  return {
    hits,
    raycast(ox, oy, oz, dx, dy, dz, maxDist, hit) {
      hits.push({ dx, dz });
      if (dz >= 0) return false; // heading away from the wall
      const t = (wz - oz) / dz;
      if (t < 0 || t > maxDist) return false;
      hit.t = t;
      return true;
    },
  };
}

test('the camera forward for a yaw is (-sin, -cos), so yawTowards faces the point', () => {
  const fwd = (yaw) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
  for (const q of [{ x: 10, z: 0 }, { x: -6, z: 4 }, { x: 0, z: -7 }]) {
    const p = [1, 0, 2], yaw = yawTowards(p, q), f = fwd(yaw);
    const len = Math.hypot(q.x - p[0], q.z - p[2]);
    assert.ok(Math.abs(f.x - (q.x - p[0]) / len) < 1e-9 && Math.abs(f.z - (q.z - p[2]) / len) < 1e-9);
  }
});

test('spawnCentre: the mean of a spawn list, null when there is none', () => {
  assert.equal(spawnCentre([]), null);
  assert.deepEqual(spawnCentre([[0, 0, 4], [2, 3, 6]]), { x: 1, z: 5 });
});

test('facingFree: rays at eye height across the cone, median distance to the first solid', () => {
  const world = wallWorld(-2);
  const p = [0, 0, 0];
  // facing -z: every ray of the cone meets the wall within 2 / cos(half cone) of it
  const into = facingFree(world, p, 0);
  assert.ok(into > 1.9 && into <= 2 / Math.cos(SPAWN_FACE.cone / 4) + 1e-9, `median into the wall ${into}`);
  // facing +z: nothing to hit, capped at maxFree
  assert.equal(facingFree(world, p, Math.PI), SPAWN_FACE.maxFree);
  // rays start at the eye, not at the feet
  assert.equal(freeAhead(world, 0, 0, 0, 0), 2);
});

test('spawnYaw: keeps a facing that already sees out, turns one that does not', () => {
  const world = wallWorld(-2);
  const open = [0, 0, 10]; // aim south: nothing in the way
  assert.equal(spawnYaw(world, { bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 } }, [0, 0, 0], open, 0), 0);
  // facing north into the wall, enemy due north: the wall blocks everything ahead, so the rule turns the
  // facing (never further than maxTurn off the enemy) until the cone is clear
  const yaw = spawnYaw(world, { bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 } }, [0, 0, 0], { x: 0, z: -25 }, 0);
  assert.ok(Math.abs(yaw) <= SPAWN_FACE.maxTurn + 1e-9, `turn ${yaw}`);
  assert.ok(facingFree(world, [0, 0, 0], yaw) >= SPAWN_FACE.minFree, `free ${facingFree(world, [0, 0, 0], yaw)}`);
});

test('spawnYaw: the same spawn always gets the same yaw (cached, no per-client drift)', () => {
  const world = wallWorld(-2);
  const map = { bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 } };
  const a = spawnYaw(world, map, [0, 0, 0], { x: 0, z: -25 }, 0);
  const rays = world.hits.length;
  const b = spawnYaw(world, map, [0, 0, 0], { x: 0, z: -25 }, 0);
  assert.equal(a, b);
  assert.equal(world.hits.length, rays, 'the second call is served from the cache');
});

test('spawnYaw: a world without ray casts keeps the map yaw (unit-test stubs)', () => {
  assert.equal(spawnYaw({ los: () => false }, {}, [1, 0, 2], { x: 0, z: 0 }, 1.5), 1.5);
  assert.equal(spawnYaw(null, {}, [1, 0, 2], { x: 0, z: 0 }, 1.5), 1.5);
});

// Real-map spawn-facing checks run in test/maps.test.mjs (via test/helpers/map_suites/spawn_facing_maps.mjs).

test('team loading prepares matching facings without mutating live ray scratch or caching broken geometry', async () => {
  const { Physics } = await import('../src/physics.js');
  const { prepareFacings } = await import('../src/spawn_facing.js');
  const wall = { minX: -5, maxX: 5, minY: 0, maxY: 3, minZ: -3, maxZ: -2 };
  const map = {}, aim = { x: 10, z: -5 }, p = [0, 0, 0], groups = [{ points: [p], aim, fallback: 0 }];
  const ph = new Physics([wall]);
  ph.ray.fill(4);
  const initial = ph.ray.slice();
  prepareFacings(ph, map, groups);
  assert.deepEqual(ph.ray, initial);
  const expected = spawnYaw(new Physics([wall]), map, p, aim, 0);
  assert.notEqual(expected, 0);
  assert.equal(spawnYaw(ph, map, p, aim, 0), expected);
  assert.deepEqual(ph.ray, initial);
  const changed = new Physics([wall]);
  prepareFacings(changed, map, groups);
  changed.solids.pop();
  assert.equal(spawnYaw(changed, map, p, aim, 0), 0);
});
