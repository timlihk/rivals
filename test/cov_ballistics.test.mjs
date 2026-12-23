// Ballistics class paths the maths tests never enter: reset, a non-positive dt, water, a remote
// round (visual only), a near miss, and the invariants that a dead body and a teammate take no hit.
import { Water } from '../src/water.js';
import { WorldBuilder } from '../src/geo.js';
import { waterPlane } from '../src/prefabs.js';
import { MeshStandardMaterial } from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Ballistics } from '../src/ballistics.js';
import { Physics } from '../src/physics.js';
import { Roster, LOCAL_ID } from '../src/combatants.js';
import { WEAPONS, BALLISTICS } from '../src/config.js';

const AR = { ...WEAPONS.ar };

function ent(over = {}) {
  return {
    alive: true, hp: 100, yaw: 0, life: 1,
    head(out) { out.set(0.3, 1.6, 1.5); },
    raycast() { return null; },
    ...over,
  };
}

function world(physics) {
  const impacts = [], hits = [], whiz = [];
  const R = new Roster();
  const arsenal = { hits: 0, heads: 0, dealt: 0 };
  const g = {
    myId: LOCAL_ID, state: 'live', roster: R, arsenal, destruct: null,
    physics: physics || { solids: [], raycast() { return false; } },
    fx: { impact(p, nx, ny, nz, surf) { impacts.push({ x: p.x, y: p.y, z: p.z, surf }); }, tracer() {} },
    audio: { whiz(pan, dist) { whiz.push({ pan, dist }); } },
    hit(id, dmg, zone) { hits.push({ id, dmg, zone }); },
  };
  const ball = new Ballistics(g);
  ball.rnd = () => 0.5;
  return { g, R, ball, impacts, hits, whiz, arsenal };
}

function fire(ball, o) {
  return ball.fire({
    origin: { x: 0, y: 1.6, z: 0 }, dir: { x: 0, y: 0, z: 1 }, def: AR, owner: LOCAL_ID, tracer: false, shot: 1, ...o,
  });
}

test('reset clears every bullet and lets the next headshot count again', () => {
  const { ball, R, arsenal } = world();
  const foe = ent({ raycast: () => ({ t: 0.2, zone: 'head', point: { x: 0, y: 1.6, z: 0.2 } }) });
  R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent() });
  R.add({ id: 3, team: 1, kind: 'bot', ent: foe });
  fire(ball);
  assert.equal(ball.live, 1);
  ball.update(0.01);
  assert.equal(arsenal.heads, 1);
  ball.reset();
  assert.equal(ball.live, 0);
  fire(ball, { shot: 2 });
  ball.update(0.01);
  assert.equal(arsenal.heads, 2);
  assert.equal(arsenal.hits, 2);
});

test('update ignores a clock that did not advance', () => {
  const { ball } = world();
  const b = fire(ball, { origin: { x: 0, y: 4, z: 0 }, dir: { x: 0, y: -1, z: 0 } });
  const y = b.y;
  ball.update(0);
  ball.update(NaN);
  ball.update(-1);
  ball.update(Number.POSITIVE_INFINITY - Number.POSITIVE_INFINITY);
  assert.equal(b.on, true);
  assert.equal(b.y, y);
  assert.equal(ball.live, 1);
});

test('a round splashes on the harbour and exhausts its energy within a metre', () => {
  const w = world();
  const wb = new WorldBuilder(), mat = new MeshStandardMaterial();
  waterPlane(wb, { water:mat }, 30, 0);
  w.g.fx.water = new Water(wb.build(), mat);
  const b = fire(w.ball, { origin: { x: 1, y: 2, z: 3 }, dir: { x: 0, y: -1, z: 0 } });
  w.ball.update(0.01);
  assert.equal(w.ball.live, 0);
  assert.ok(b.y < -0.9 && b.y > -1);
  assert.equal(w.impacts.length, 1);
  assert.equal(w.impacts[0].surf, 'water');
  assert.ok(Math.abs(w.impacts[0].y) < 1e-6);
  assert.equal(w.impacts[0].x, 1);
  assert.equal(w.hits.length, 0);
  assert.equal(w.arsenal.hits, 0);
});

test('another client\'s round stops in a body and never deals damage or scores a hit', () => {
  const w = world();
  const point = { x: 0, y: 1.6, z: 0.4 };
  w.R.add({ id: 9, team: 1, kind: 'remote', owner: 9, ent: ent() });
  w.R.add({ id: 3, team: 0, kind: 'bot', ent: ent({ raycast: () => ({ t: 0.4, zone: 'body', point }) }) });
  fire(w.ball, { owner: 9 });
  w.ball.update(0.01);
  assert.equal(w.ball.live, 0);
  assert.equal(w.impacts.length, 1);
  assert.equal(w.impacts[0].surf, 'flesh');
  assert.equal(w.hits.length, 0);
  assert.equal(w.arsenal.dealt, 0);
});

test('a remote round that meets the local player stops with no flesh puff and no damage', () => {
  const w = world();
  const point = { x: 0, y: 1.6, z: 0.3 };
  w.R.add({ id: 9, team: 1, kind: 'remote', owner: 9, ent: ent() });
  w.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent({ raycast: () => ({ t: 0.3, zone: 'body', point }) }) });
  fire(w.ball, { owner: 9 });
  w.ball.update(0.01);
  assert.equal(w.ball.live, 0);
  assert.equal(w.impacts.length, 0);
  assert.equal(w.hits.length, 0);
});

test('an owned miss within whizDist of a living hostile head whizzes once', () => {
  const w = world();
  w.R.add({ id: 100, team: 1, kind: 'bot', owner: LOCAL_ID, ent: ent({ raycast: () => null }) });
  w.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent() });
  fire(w.ball, { owner: 100 });
  w.ball.update(0.02);
  assert.equal(w.whiz.length, 1);
  assert.ok(w.whiz[0].dist <= BALLISTICS.whizDist);
  assert.equal(w.hits.length, 0);
  w.ball.update(0.02);
  assert.equal(w.whiz.length, 1);
});

test('the local sight reacts once to an exposed hostile pass and stays steady behind cover', () => {
  for (const covered of [false, true]) {
    const divider = { minX: 0.1, maxX: 0.2, minY: 0, maxY: 3, minZ: 0, maxZ: 4, surface: 'concrete' };
    const w = world(new Physics(covered ? [divider] : []));
    const pressure = [];
    w.R.add({ id: 9, team: 1, kind: 'remote', owner: 9, ent: ent() });
    w.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent({ nearMiss: k => pressure.push(k) }) });
    fire(w.ball, { owner: 9 });
    for (let i = 0; i < 4; i++) w.ball.update(0.01);
    assert.equal(w.whiz.length, 1);
    assert.equal(w.hits.length, 0);
    assert.equal(pressure.length, covered ? 0 : 1);
    if (!covered) assert.ok(pressure[0] > 0 && pressure[0] <= 1);
  }
});

test('a miss between whizDist and passHear is heard (a crack) without the flinch', () => {
  const w = world(), pressure = [];
  w.R.add({ id: 100, team: 1, kind: 'bot', owner: LOCAL_ID, ent: ent() });
  w.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent({ head(out) { out.set(5, 1.6, 1.5); }, nearMiss: (k) => pressure.push(k) }) });
  fire(w.ball, { owner: 100 });
  for (let i = 0; i < 4; i++) w.ball.update(0.01);
  assert.equal(w.whiz.length, 1);
  assert.ok(w.whiz[0].dist > BALLISTICS.whizDist && w.whiz[0].dist <= BALLISTICS.passHear);
  assert.equal(pressure.length, 0);
});

test('a guest hears the crack of a remote round from its own copy; the flinch waits for the pass report', () => {
  for (const x of [6, 1]) {
    const w = world(), pressure = [];
    w.g.mp = { role: 'guest' };
    w.R.add({ id: 9, team: 1, kind: 'remote', owner: 9, ent: ent() });
    w.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent({ head(out) { out.set(x, 1.6, 1.5); }, nearMiss: (k) => pressure.push(k) }) });
    fire(w.ball, { owner: 9 });
    for (let i = 0; i < 4; i++) w.ball.update(0.01);
    assert.equal(w.whiz.length, 1);
    assert.ok(Math.abs(w.whiz[0].dist - x) < 0.01);
    assert.equal(pressure.length, 0);
  }
});

test('a miss past passHear, a dead listener, and your own head do not whiz', () => {
  const far = world();
  far.R.add({ id: 100, team: 1, kind: 'bot', owner: LOCAL_ID, ent: ent() });
  far.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent({ head(out) { out.set(BALLISTICS.passHear + 2, 1.6, 1.5); } }) });
  fire(far.ball, { owner: 100 });
  far.ball.update(0.02);
  assert.equal(far.whiz.length, 0);

  const dead = world();
  dead.R.add({ id: 100, team: 1, kind: 'bot', owner: LOCAL_ID, ent: ent() });
  dead.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent({ alive: false, hp: 0 }) });
  fire(dead.ball, { owner: 100 });
  dead.ball.update(0.02);
  assert.equal(dead.whiz.length, 0);

  const self = world();
  self.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent() });
  fire(self.ball, { owner: LOCAL_ID });
  self.ball.update(0.02);
  assert.equal(self.whiz.length, 0);
});

test('a dead combatant takes no damage, and a teammate takes none while friendly fire is off', () => {
  const w = world();
  const corpse = ent({ alive: false, hp: 0, raycast: () => ({ t: 0.2, zone: 'body', point: { x: 0, y: 1, z: 0.2 } }) });
  const mate = ent({ raycast: () => ({ t: 0.2, zone: 'body', point: { x: 0, y: 1, z: 0.2 } }) });
  w.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent({ raycast: () => null }) });
  w.R.add({ id: 3, team: 1, kind: 'bot', ent: corpse });
  w.R.add({ id: 4, team: 0, kind: 'bot', ent: mate });
  fire(w.ball);
  w.ball.update(0.01);
  assert.equal(w.hits.length, 0);
  assert.equal(corpse.hp, 0);
  assert.equal(mate.hp, 100);
  assert.equal(w.arsenal.hits, 0);

  w.R.ff = true;
  w.ball.reset();
  fire(w.ball, { shot: 2 });
  w.ball.update(0.01);
  assert.equal(w.hits.length, 1);
  assert.equal(w.hits[0].id, 4);
  assert.ok(w.hits[0].dmg > 0);
  assert.equal(w.arsenal.hits, 1);
});

test('one shot credits a single hit even when two of its rounds connect, and dealt stays non-negative', () => {
  const w = world();
  const foe = ent({ raycast: () => ({ t: 0.2, zone: 'body', point: { x: 0, y: 1.6, z: 0.2 } }) });
  w.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent() });
  w.R.add({ id: 3, team: 1, kind: 'bot', ent: foe });
  fire(w.ball, { shot: 7 });
  fire(w.ball, { shot: 7, origin: { x: 0.01, y: 1.6, z: 0 } });
  w.ball.update(0.01);
  assert.equal(w.arsenal.hits, 1);
  assert.equal(w.hits.length, 2);
  assert.ok(w.arsenal.dealt > 0);
  assert.ok(w.hits.every((h) => h.dmg > 0));
});

test('hit credit is not recorded once the match is no longer live', () => {
  const w = world();
  w.g.state = 'matchEnd';
  w.R.add({ id: LOCAL_ID, team: 0, kind: 'local', ent: ent() });
  w.R.add({ id: 3, team: 1, kind: 'bot', ent: ent({ raycast: () => ({ t: 0.2, zone: 'head', point: { x: 0, y: 1, z: 0.2 } }) }) });
  fire(w.ball);
  w.ball.update(0.01);
  assert.equal(w.hits.length, 1);
  assert.equal(w.arsenal.hits, 0);
  assert.equal(w.arsenal.heads, 0);
  assert.equal(w.arsenal.dealt, 0);
});

test('the same seed deflects two penetrating rounds onto the same point', () => {
  const slab = { minX: 3, maxX: 3.2, minY: -2, maxY: 4, minZ: -2, maxZ: 2, surface: 'wood' };
  const run = () => {
    const w = world(new Physics([slab]));
    w.ball.rnd = () => 0.25;
    const b = fire(w.ball, { dir: { x: 1, y: 0, z: 0 } });
    w.ball.update(0.02);
    return { on: b.on, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, n: w.impacts.length };
  };
  const a = run(), b = run();
  assert.ok(a.n > 0);
  assert.deepEqual(a, b);
  for (const n of [a.x, a.y, a.z, a.vx, a.vy, a.vz]) assert.ok(Number.isFinite(n));
});

test('the pool never grows past its size', () => {
  const { ball } = world();
  for (let i = 0; i < BALLISTICS.pool + 5; i++) fire(ball, { origin: { x: i, y: 1, z: 0 } });
  assert.equal(ball.live, BALLISTICS.pool);
  assert.equal(ball.pool.length, BALLISTICS.pool);
});
