// Unit tests for src/projectile_kinds.js: KIND_LIFE, isSpecialKind, homing guidance/loss, discBounce, kindDamage and canHitShooter.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  KIND_LIFE, isSpecialKind, kindUpdate, discBounce, kindDamage, canHitShooter, kindHitFx,
} from '../src/projectile_kinds.js';
import { LOCK } from '../src/config.js';
import { discDamage } from '../src/beam_math.js';

function makeGame(targetEnt = null) {
  const fxCalls = { spawn: [], sparks: [], energyHit: [] };
  const audioCalls = [];
  return {
    fxCalls,
    audioCalls,
    roster: {
      get: (id) => (id === 2 && targetEnt ? { id: 2, ent: targetEnt } : null),
    },
    fx: {
      S: { glow: {} },
      spawn: (o) => fxCalls.spawn.push(o),
      sparks: (...a) => fxCalls.sparks.push(a),
      energyHit: (...a) => fxCalls.energyHit.push(a),
    },
    audio: {
      special: (...a) => audioCalls.push(a),
    },
    distTo: () => 8,
    panTo: () => 0.1,
  };
}

test('KIND_LIFE, isSpecialKind, kindDamage and canHitShooter follow round-2 projectile rules', () => {
  assert.ok(KIND_LIFE.frost > 0 && KIND_LIFE.disc > 0 && KIND_LIFE.homing > 0);
  assert.equal(isSpecialKind('frost'), true);
  assert.equal(isSpecialKind('disc'), true);
  assert.equal(isSpecialKind('homing'), true);
  assert.equal(isSpecialKind('rocket'), false);
  assert.equal(isSpecialKind(''), false);

  const discDef = { dmg: 60, bounceDecay: 0.8, bounces: 3 };
  assert.equal(kindDamage({ kind: 'disc', def: discDef, bounces: 0 }), discDamage(discDef, 0));
  assert.equal(kindDamage({ kind: 'disc', def: discDef, bounces: 2 }), discDamage(discDef, 2));
  assert.equal(kindDamage({ kind: 'frost', def: { dmg: 40 } }), 40);

  // Only bounced discs may hit their own shooter
  assert.equal(canHitShooter({ kind: 'disc', bounces: 0 }), false);
  assert.equal(canHitShooter({ kind: 'disc', bounces: 1 }), true);
  assert.equal(canHitShooter({ kind: 'frost', bounces: 2 }), false);
  assert.equal(canHitShooter({ kind: 'homing', bounces: 1 }), false);
});

test('kindUpdate steers homing rockets toward live target after guideDelay and drops lock when dead or beyond loseAngle', () => {
  const target = { alive: true, chest: (out) => out.set(5, 1, -20) };
  const game = makeGame(target);
  let trailCalls = 0;
  const pr = { game, _trail: () => { trailCalls++; } };

  const p = {
    kind: 'homing',
    age: 0,
    trail: 0,
    target: 2,
    pos: new THREE.Vector3(0, 1, 0),
    vel: new THREE.Vector3(0, 0, -30),
    def: { guideDelay: 0.15, turn: 3.0 },
  };

  // Before guideDelay: velocity does not steer
  kindUpdate(pr, p, 0.1);
  assert.equal(p.vel.x, 0);
  assert.equal(trailCalls, 1);

  // After guideDelay: steers toward +X target
  kindUpdate(pr, p, 0.1);
  assert.ok(p.vel.x > 0, `expected homing to steer toward +X, got vx=${p.vel.x}`);
  assert.equal(p.target, 2);

  // Target moved behind (> LOCK.loseAngle) -> loses lock
  target.chest = (out) => out.set(0, 1, 50);
  kindUpdate(pr, p, 0.05);
  assert.equal(p.target, null);

  // Dead target also clears target
  p.target = 2;
  target.alive = false;
  kindUpdate(pr, p, 0.05);
  assert.equal(p.target, null);
});

test('kindUpdate spins discs and emits frost/disc trail particles', () => {
  const game = makeGame();
  const pr = { game, _trail() {} };

  const disc = {
    kind: 'disc',
    age: 0,
    trail: 0,
    pos: new THREE.Vector3(0, 1, 0),
    vel: new THREE.Vector3(0, 0, -20),
    mesh: { rotation: { y: 0 } },
    def: {},
  };
  kindUpdate(pr, disc, 0.05);
  assert.ok(disc.mesh.rotation.y > 1, 'disc spins');
  assert.equal(game.fxCalls.spawn.length, 1);

  const frost = {
    kind: 'frost',
    age: 0,
    trail: 0,
    pos: new THREE.Vector3(1, 1, 0),
    vel: new THREE.Vector3(0, 0, -10),
    def: {},
  };
  kindUpdate(pr, frost, 0.05);
  assert.equal(game.fxCalls.spawn.length, 2);
});

test('discBounce reflects velocity up to def.bounces and stops after exceeding limit', () => {
  const game = makeGame();
  // Non-disc never bounces
  assert.equal(discBounce(game, { kind: 'frost', pos: { x: 0, y: 0, z: 0 }, vel: new THREE.Vector3(0, 0, -10), def: { bounces: 3 } }, { nx: 0, ny: 0, nz: 1 }), false);

  const p = {
    kind: 'disc',
    bounces: 0,
    pos: new THREE.Vector3(0, 1, -5),
    vel: new THREE.Vector3(0, 0, -20),
    def: { bounces: 2 },
  };
  assert.equal(discBounce(game, p, { nx: 0, ny: 0, nz: 1 }), true);
  assert.equal(p.bounces, 1);
  assert.ok(p.vel.z > 0, 'velocity reflected across +Z normal');

  assert.equal(discBounce(game, p, { nx: 0, ny: 0, nz: -1 }), true);
  assert.equal(p.bounces, 2);
  assert.ok(p.vel.z < 0);

  // 3rd wall contact exceeds bounces=2 -> returns false without reflecting again
  const vzBefore = p.vel.z;
  assert.equal(discBounce(game, p, { nx: 0, ny: 0, nz: 1 }), false);
  assert.equal(p.vel.z, vzBefore);
  assert.equal(game.audioCalls.length, 3);
});

test('kindHitFx emits frost energy+shards+audio vs disc sparks', () => {
  const game = makeGame();
  const at = new THREE.Vector3(1, 2, 3);
  kindHitFx(game, { kind: 'frost' }, at, 0, 1, 0);
  assert.equal(game.fxCalls.energyHit.length, 1);
  assert.equal(game.fxCalls.spawn.length, 5);
  assert.equal(game.audioCalls.length, 1);

  kindHitFx(game, { kind: 'disc' }, at, 0, 1, 0);
  assert.equal(game.fxCalls.sparks.length, 1);
});
