// Unit tests for src/specials_play_fx.js: vector helpers, shrink factor application, muzzle/point/eye/aim, floorBelow and beam pool.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ONE, put, copy3, applyFactors, muzzleOf, popFx, tone, pointOf, floorBelow, keepPose, teamOf, aimBot, eyeBot, noteBeam,
} from '../src/specials_play_fx.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('ONE, put, copy3 and applyFactors copy vectors and shrink factors cleanly', () => {
  assert.equal(ONE.eye, 1);
  assert.equal(ONE.capsule, 1);
  assert.equal(ONE.speed, 1);

  const a = { x: 0, y: 0, z: 0 };
  assert.equal(put(a, 1, 2, 3), a);
  assert.deepEqual(a, { x: 1, y: 2, z: 3 });

  const b = { x: 0, y: 0, z: 0 };
  copy3(b, a);
  assert.deepEqual(b, { x: 1, y: 2, z: 3 });

  const ent = {};
  applyFactors(ent, { eye: 0.5, speed: 1.2, jump: 0.9, capsule: 0.45, pitch: 1.4 });
  assert.deepEqual(ent, {
    shrinkEye: 0.5, shrinkSpeed: 1.2, shrinkJump: 0.9, shrinkBody: 0.45, shrinkPitch: 1.4,
  });
});

test('muzzleOf, pointOf, popFx, tone, keepPose and teamOf handle present and missing collaborators', () => {
  const player = { id: 1, body: { x: 1, y: 2, z: 3, h: 1.6 } };
  const fxCalls = { exp: 0, energy: [] };
  const tones = [];
  const sp = {
    g: {
      player,
      arsenal: { muzzleWorld: (out) => out.set(10, 20, 30) },
      fx: {
        explosion: () => { fxCalls.exp++; },
        energyHit: (at, nx, ny, nz, col) => { fxCalls.energy.push(col); },
      },
      audio: { tone: (o) => tones.push(o) },
      roster: { get: (id) => (id === 2 ? { team: 1 } : id === 1 ? { team: 0 } : null) },
    },
    _hitPt: new THREE.Vector3(),
    _poses: new Map(),
  };

  const out = new THREE.Vector3();
  assert.deepEqual(muzzleOf(sp, player, out).toArray(), [10, 20, 30]);

  const botWithModel = { body: { x: 0, y: 0, z: 0, h: 1.6 }, model: { muzzleWorld: (v) => v.set(4, 5, 6) } };
  assert.deepEqual(muzzleOf(sp, botWithModel, out).toArray(), [4, 5, 6]);

  const plainBot = { body: { x: 2, y: 1, z: -3, h: 2 } };
  assert.deepEqual(muzzleOf(sp, plainBot, out).toArray(), [2, 2.5, -3]);

  // pointOf with and without body
  assert.deepEqual(pointOf(sp, plainBot).toArray(), [2, 2, -3]);
  assert.deepEqual(pointOf(sp, null).toArray(), [0, 0, 0]);

  // popFx branches: null pos ignored, blast -> explosion, shrink vs grapple colour
  popFx(sp, null, true);
  popFx(sp, new THREE.Vector3(1, 2, 3), true);
  popFx(sp, new THREE.Vector3(1, 2, 3), false, true);
  popFx(sp, new THREE.Vector3(1, 2, 3), false, false);
  assert.equal(fxCalls.exp, 1);
  assert.equal(fxCalls.energy.length, 2);
  assert.notDeepEqual(fxCalls.energy[0], fxCalls.energy[1]);

  tone(sp, { f0: 200 });
  assert.equal(tones.length, 1);
  sp.g.audio = null;
  assert.doesNotThrow(() => tone(sp, { f0: 200 }));

  // keepPose reuses stored object across updates
  keepPose(sp, 5, { x: 1, y: 2, z: 3 });
  const ref = sp._poses.get(5);
  keepPose(sp, 5, { x: 4, y: 5, z: 6 });
  assert.equal(sp._poses.get(5), ref);
  assert.deepEqual(ref, { x: 4, y: 5, z: 6 });

  assert.equal(teamOf(sp, 2), 1);
  assert.equal(teamOf(sp, 1), 0);
  assert.equal(teamOf(sp, 99), 0);
});

test('floorBelow steps out of embedded geometry, rejects steep walls, and never reports a floor above y', () => {
  const sp = { g: { physics: null }, _phit: {} };
  assert.equal(floorBelow(sp, 0, 5, 0), 0);

  // Clean floor hit at y = 2 from y = 5
  sp.g.physics = {
    raycast(_x, oy, _z, _dx, _dy, _dz, _max, hit) {
      hit.t = oy - 2;
      hit.ny = 1;
      return true;
    },
  };
  assert.equal(floorBelow(sp, 0, 5, 0), 2);

  // Embedded inside deck on first sample (t <= 0.08), then clears on second step -> clamped to <= y
  let calls = 0;
  sp.g.physics = {
    raycast(_x, oy, _z, _dx, _dy, _dz, _max, hit) {
      calls++;
      if (calls === 1) { hit.t = 0.02; hit.ny = 1; return true; }
      hit.t = 0.2; // oy - 0.2 > original y (1.0)
      hit.ny = 1;
      return true;
    },
  };
  assert.equal(floorBelow(sp, 0, 1.0, 0), 1.0);
  assert.equal(calls, 2);

  // Steep wall (ny < 0.3) across all 8 retries returns 0
  sp.g.physics = {
    raycast(_x, _oy, _z, _dx, _dy, _dz, _max, hit) {
      hit.t = 1;
      hit.ny = 0.1;
      return true;
    },
  };
  assert.equal(floorBelow(sp, 0, 3, 0), 0);
});

test('aimBot, eyeBot and noteBeam compute unit directions, eye heights and pooled beam slots', () => {
  const sp = {
    g: { time: 7.5 },
    _aim: { x: 0, y: 0, z: 0 },
    _v: new THREE.Vector3(),
    _beams: [
      { on: false, phase: 0, a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 0 } },
      { on: false, phase: 0, a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 0 } },
    ],
  };

  const dir = aimBot(sp, { yaw: Math.PI / 2, pitch: 0 });
  close(dir.x, -1);
  close(dir.y, 0);
  close(dir.z, 0);

  // eyeBot uses ent.eye when available, else body.y + 1.5 * shrinkEye
  const withEye = { body: { x: 1, y: 0, z: 2 }, eye: (v) => v.set(1, 1.65, 2) };
  assert.deepEqual(eyeBot(sp, withEye).toArray(), [1, 1.65, 2]);
  const shrunk = { body: { x: 3, y: 1, z: -2 }, shrinkEye: 0.5 };
  assert.deepEqual(eyeBot(sp, shrunk).toArray(), [3, 1.75, -2]);

  // noteBeam allocates slots in order and returns -1 when full
  assert.equal(noteBeam(sp, 1, 2, 3, 4, 5, 6), 0);
  assert.equal(sp._beams[0].on, true);
  assert.equal(sp._beams[0].phase, 7.5);
  assert.deepEqual(sp._beams[0].b, { x: 4, y: 5, z: 6 });
  assert.equal(noteBeam(sp, 0, 0, 0, 1, 1, 1), 1);
  assert.equal(noteBeam(sp, 0, 0, 0, 2, 2, 2), -1);
});
