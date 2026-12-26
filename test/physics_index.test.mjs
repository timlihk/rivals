// The movement loops visit only the hulls near the probe (src/physics_index.js). Everything they return
// must be what the walk over the whole collider list returned: bodies driven through the real maps end
// in the same place to the last bit, with and without the index.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { INDEX_MIN, buildHullIndex, hullsNear } from '../src/physics_index.js';
import { PLAYER } from '../src/config.js';
import { makeRng } from '../src/textures.js';
import { loadMaps } from './helpers/map_harness.mjs';

const box = (minX, minZ, maxX, maxZ, minY = 0, maxY = 1) => ({ minX, minY, minZ, maxX, maxY, maxZ, surface: 'concrete' });
const H = await loadMaps();

function randomWorld(rnd, n, endless = false) {
  const solids = [box(-300, -300, 300, 300, -1, 0)];
  if (endless) solids.push(box(-Infinity, -Infinity, Infinity, Infinity, -5, 0)); // (the index takes it; the ray grid does not)
  for (let i = 0; i < n; i++) {
    const x = (rnd() - 0.5) * 200, z = (rnd() - 0.5) * 200, w = 0.2 + rnd() * (i % 9 ? 6 : 60), d = 0.2 + rnd() * (i % 7 ? 6 : 60);
    solids.push(box(x, z, x + w, z + d, 0, rnd() * 4));
  }
  return solids;
}

test('hullsNear lists every hull that overlaps the rectangle, ascending, each once', () => {
  const rnd = makeRng(4), solids = randomWorld(rnd, 600, true), ix = buildHullIndex(solids);
  assert.ok(ix.wide.length >= 2, 'the slabs are kept apart');
  for (let q = 0; q < 3000; q++) {
    const x = (rnd() - 0.5) * 260, z = (rnd() - 0.5) * 260, w = rnd() * (q % 5 ? 1 : 30), d = rnd() * (q % 3 ? 1 : 30);
    const n = hullsNear(ix, x, z, x + w, z + d);
    const got = Array.from(ix.out.subarray(0, n));
    for (let k = 1; k < n; k++) assert.ok(got[k] > got[k - 1], 'ascending and unique');
    const set = new Set(got);
    for (let i = 0; i < solids.length; i++) {
      const c = solids[i];
      if (x + w > c.minX && x < c.maxX && z + d > c.minZ && z < c.maxZ) assert.ok(set.has(i), `query ${q} misses hull ${i}`);
    }
    // the same rectangle again: the remembered answer
    assert.equal(hullsNear(ix, x, z, x + w, z + d), n);
  }
});

test('a list rewritten in place is noticed; small and scratch worlds are not indexed', () => {
  const rnd = makeRng(9), solids = randomWorld(rnd, 100), ix = buildHullIndex(solids);
  const n = hullsNear(ix, 0, 0, 1, 1);
  assert.ok(n > 0);
  solids[ix.out[0]] = box(0, 0, 1, 1);
  assert.equal(hullsNear(ix, 0, 0, 1, 1), -1);
  const world = new Physics(solids);
  assert.equal(world.indexed, true);
  assert.ok(world._near(0, 0, 1, 1) > 0, 'Physics indexes again');
  assert.equal(new Physics([]).indexed, false, 'a view that starts empty (a bot\'s near set) keeps the plain loop');
  assert.equal(new Physics(randomWorld(rnd, INDEX_MIN - 10)).indexed, false);
  const view = new Physics([]);
  for (const c of solids) view.solids.push(c);
  assert.equal(view._near(0, 0, 1, 1), -1, 'even when it grows');
});

test('a collider that changes is seen: its height at once, its footprint after physics._g is cleared', () => {
  const rnd = makeRng(12), solids = randomWorld(rnd, 80);
  const lift = box(500, 500, 502, 502, 0, 1);
  solids.push(lift);
  const world = new Physics(solids), body = { x: 501, y: 1, z: 501, r: 0.3, h: 1.8 };
  assert.equal(world.supportBelow(body, 0.4), lift);
  lift.maxY = 1.2; // a platform rises: Y is read from the live collider
  assert.equal(world.supportBelow(body, 0.4, 0.4).maxY, 1.2);
  lift.minX = 510; lift.maxX = 512; // it moves away (what a wall hole does to its boxes, src/struct.js)
  world._g = null;
  assert.equal(world.supportBelow(body, 0.4, 0.4), null);
  body.x = 511;
  assert.equal(world.supportBelow(body, 0.4, 0.4), lift);
  solids.pop(); // and a broken prop leaves the list
  assert.equal(world.supportBelow(body, 0.4, 0.4), null);
});

const FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'onGround', 'hitWall', 'landSpeed', 'stepped', 'support', 'stair', 'gradeX', 'gradeZ'];
function drive(key, natural, seed, bodies, frames) {
  const { physics, nav, map } = H.build(key);
  const plain = new Physics(physics.solids), fast = new Physics(physics.solids);
  plain.indexed = false;
  assert.equal(fast.indexed, true, `${key} is indexed`);
  const rnd = makeRng(seed);
  let moved = 0, walls = 0, air = 0;
  for (let n = 0; n < bodies; n++) {
    const id = nav.mainList[Math.floor(rnd() * nav.mainList.length)];
    const make = () => ({ x: nav.x(id), y: nav.nodeH[id] + 0.001, z: nav.z(id), vx: 0, vy: 0, vz: 0, r: PLAYER.radius, h: PLAYER.height, onGround: true });
    const a = make(), b = make();
    let yaw = rnd() * Math.PI * 2;
    for (let f = 0; f < frames; f++) {
      if (rnd() < 0.04) yaw += (rnd() - 0.5) * 3;
      const sp = rnd() < 0.2 ? 9 : 4.5, dt = 1 / (rnd() < 0.1 ? 30 : 60);
      const jump = rnd() < 0.02;
      for (const [w, body] of [[plain, a], [fast, b]]) {
        body.vx = Math.cos(yaw) * sp; body.vz = Math.sin(yaw) * sp;
        if (jump && body.onGround) body.vy = 6;
        if (natural) w.moveNatural(body, dt, PLAYER.stepHeight, PLAYER.gravity, 0.22);
        else { if (!body.onGround) body.vy -= PLAYER.gravity * dt; w.move(body, dt, PLAYER.stepHeight); }
      }
      for (const k of FIELDS) assert.ok(Object.is(a[k], b[k]), `${key} ${natural ? 'natural' : 'standard'} body ${n} frame ${f}: ${k} ${a[k]} vs ${b[k]}`);
      assert.equal(plain.boxFree(a.x, a.y + 0.5, a.z, a.r, a.h), fast.boxFree(b.x, b.y + 0.5, b.z, b.r, b.h));
      assert.equal(plain.supportBelow(a, 3, 0.5, a.x + 1, a.z - 1), fast.supportBelow(b, 3, 0.5, b.x + 1, b.z - 1));
      moved += Math.hypot(a.vx, a.vz) * dt; if (a.hitWall) walls++; if (!a.onGround) air++;
      if (a.y < map.bounds.minY - 50 || Math.abs(a.x) > 2000) break;
    }
  }
  return { moved, walls, air };
}

for (const key of ['town', 'hkcentral', 'namwai']) {
  test(`${key}: bodies walk, run into walls, jump and fall the same with and without the index`, () => {
    const s = drive(key, false, 31, 10, 700), n = drive(key, true, 32, 10, 700);
    for (const r of [s, n]) {
      assert.ok(r.moved > 500, `covered ground (${r.moved.toFixed(0)} m)`);
      assert.ok(r.walls > 20, `hit walls (${r.walls})`);
      assert.ok(r.air > 20, `left the ground (${r.air})`);
    }
  });
}
