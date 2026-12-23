// Unit tests for src/spectate.js: orbit->follow transition, teammate cycling, lost target, wall clipping and FOV damping.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Spectate } from '../src/spectate.js';
import { TEAM } from '../src/config_team.js';

function makeEnt(x, y, z, yaw = 0, alive = true, remote = false) {
  return { alive, remote, yaw, body: { x, y, z } };
}

function makeGame(mates = [], over = {}) {
  const byId = new Map();
  const list = [
    { id: 1, kind: 'local', team: 0, seen: true, ent: makeEnt(0, 0, 0, 0, false, false) },
    ...mates,
  ];
  for (const c of list) byId.set(c.id, c);
  return {
    player: { body: { x: 0, y: 0, z: 0 } },
    settings: { fov: 85 },
    input: { spectateNext: false },
    physics: { raycast() { return false; } },
    roster: {
      localId: 1,
      list,
      teamOf(id) { return byId.get(id)?.team ?? -1; },
      get(id) { return byId.get(id) || null; },
    },
    ...over,
  };
}

function makeCam(fov = 85) {
  let updated = 0;
  return {
    position: new THREE.Vector3(),
    fov,
    lookedAt: new THREE.Vector3(),
    lookAt(v) { this.lookedAt.copy(v); },
    updateProjectionMatrix() { updated++; },
    get updated() { return updated; },
  };
}

test('Spectate inactive state is a no-op and begin/end toggle cleanly', () => {
  const g = makeGame();
  const sp = new Spectate(g);
  const cam = makeCam();
  assert.equal(sp.active, false);
  assert.equal(sp.apply(cam, 0.016), false);

  sp.begin(9);
  assert.equal(sp.active, true);
  assert.equal(sp.killer, 9);
  assert.equal(sp.t, 0);

  sp.end();
  assert.equal(sp.active, false);
  assert.equal(sp.target, 0);
  assert.equal(sp.apply(cam, 0.016), false);
});

test('Spectate orbits for TEAM.orbit seconds then switches to living seen teammates sorted by id', () => {
  const mUnseen = { id: 2, kind: 'remote', team: 0, seen: false, ent: makeEnt(5, 0, 0, 0, true, true) };
  const mEnemy = { id: 3, kind: 'bot', team: 1, seen: true, ent: makeEnt(10, 0, 0, 0, true, false) };
  const mDead = { id: 4, kind: 'bot', team: 0, seen: true, ent: makeEnt(10, 0, 0, 0, false, false) };
  const mLate = { id: 7, kind: 'bot', team: 0, seen: true, ent: makeEnt(20, 0, 0, 0, true, false) };
  const mFirst = { id: 5, kind: 'remote', team: 0, seen: true, ent: makeEnt(15, 0, 0, 0, true, true) };
  const g = makeGame([mUnseen, mEnemy, mDead, mLate, mFirst]);
  const sp = new Spectate(g);

  sp.begin(3, true);
  sp.update(TEAM.orbit * 0.5);
  assert.equal(sp.target, 0, 'still orbiting before TEAM.orbit');

  sp.update(TEAM.orbit);
  assert.equal(sp.target, 5, 'picks lowest id living seen teammate');
  assert.equal(sp.snap, true);

  // Pressing spectateNext cycles to id 7 and wraps back to 5
  g.input.spectateNext = true;
  sp.update(0.016);
  assert.equal(sp.target, 7);
  sp.update(0.016);
  assert.equal(sp.target, 5);
  g.input.spectateNext = false;

  // lost() forces re-selection on the next tick
  sp.lost();
  assert.equal(sp.target, 0);
  assert.equal(sp.snap, true);
  sp.update(0.016);
  assert.equal(sp.target, 5);
});

test('Spectate skip-orbit mode starts immediately at TEAM.orbit and falls back to orbit if no mates live', () => {
  const g = makeGame();
  const sp = new Spectate(g);
  sp.begin(0, false);
  assert.equal(sp.t, TEAM.orbit);
  sp.update(0.016);
  assert.equal(sp.target, 0);

  const cam = makeCam(70);
  assert.equal(sp.apply(cam, 0.1), true);
  assert.ok(cam.position.length() > 1, 'orbit camera placed away from body');
  assert.ok(cam.fov > 70 && cam.fov <= 85, 'FOV damps toward settings.fov');
  assert.equal(cam.updated, 1);
});

test('Spectate orbit faces killer when present and clips camera in front of intervening walls', () => {
  const killer = { id: 9, kind: 'bot', team: 1, seen: true, ent: makeEnt(0, 0, -10, 0, true, false) };
  const g = makeGame([killer], {
    physics: {
      raycast(ox, oy, oz, dx, dy, dz, len, hit) {
        hit.t = 1.5;
        return true;
      },
    },
  });
  const sp = new Spectate(g);
  sp.begin(9, true);
  const cam = makeCam(85);
  sp.apply(cam, 0.016);

  // Camera pulled closer than raw ORBIT.dist (4.2 m) due to wall hit at 1.5 m
  const distFromBody = Math.hypot(cam.position.x, cam.position.y - 0.9, cam.position.z);
  assert.ok(distFromBody < 2.0, `expected clipped distance < 2m, got ${distFromBody}`);
  // Look target blends between killer (z=-10) and body (z=0): should be at negative z
  assert.ok(cam.lookedAt.z < -2, `expected lookAt towards killer, got z=${cam.lookedAt.z}`);
});

test('Spectate follow places camera behind and above watched teammate along their yaw', () => {
  const mate = { id: 5, kind: 'bot', team: 0, seen: true, ent: makeEnt(10, 2, 10, 0, true, false) };
  const g = makeGame([mate]);
  const sp = new Spectate(g);
  sp.begin(0, false);
  sp.update(0.016);
  assert.equal(sp.target, 5);

  const cam = makeCam(85);
  sp.apply(cam, 0.016);
  // yaw=0 -> forward is (0, 0, -1), so camera is behind (+z) and above (+y), looking ahead (-z)
  assert.ok(cam.position.z > 10, `expected camera behind mate at z>10, got ${cam.position.z}`);
  assert.ok(cam.position.y > 2, `expected camera above mate at y>2, got ${cam.position.y}`);
  assert.ok(cam.lookedAt.z < 10, `expected look ahead of mate at z<10, got ${cam.lookedAt.z}`);

  // Subsequent frames smooth rather than snapping
  mate.ent.body.x = 30;
  sp.apply(cam, 0.016);
  assert.ok(cam.position.x > 10 && cam.position.x < 30, 'smooth follow lerps toward new position');
});
