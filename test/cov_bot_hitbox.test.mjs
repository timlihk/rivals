// Unit tests for src/bot_hitbox.js: raycastSoldier broadphase, oriented hitboxes, nearest zone selection and out reuse.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { raycastSoldier } from '../src/bot_hitbox.js';

function makePart(zone, min, max, pos = [0, 0, 0], rotY = 0) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
    new THREE.Vector3(1, 1, 1),
  );
  return {
    matrixWorld: m,
    geometry: {
      boundingBox: new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)),
    },
    userData: { zone },
  };
}

function makeBot(parts, over = {}) {
  return {
    alive: true,
    body: { x: 0, y: 0, z: 0 },
    model: { parts },
    ...over,
  };
}

test('raycastSoldier returns null for dead bots, behind-ray targets, out-of-range and broadphase misses', () => {
  const torso = makePart('body', [-0.25, 0.7, -0.2], [0.25, 1.4, 0.2]);
  const bot = makeBot([torso]);

  // Dead bot
  assert.equal(raycastSoldier({ ...bot, alive: false }, 0, 1, 5, 0, 0, -1, 20), null);
  // Ray pointing away (along < -1.3)
  assert.equal(raycastSoldier(bot, 0, 1, 5, 0, 0, 1, 20), null);
  // Target past maxT + 1.3
  assert.equal(raycastSoldier(bot, 0, 1, 5, 0, 0, -1, 2), null);
  // Perpendicular offset > 1.3 m
  assert.equal(raycastSoldier(bot, 2, 1, 5, 0, 0, -1, 20), null);
  // Broadphase passes (within 1.3 m) but misses actual hitbox
  assert.equal(raycastSoldier(bot, 0.8, 1, 5, 0, 0, -1, 20), null);
});

test('raycastSoldier picks nearest hit zone among overlapping parts and writes exact hit point', () => {
  const head = makePart('head', [-0.12, -0.12, -0.12], [0.12, 0.12, 0.12], [0, 1.6, 0]);
  const body = makePart('body', [-0.25, -0.35, -0.15], [0.25, 0.35, 0.15], [0, 1.05, 0]);
  const shieldArm = makePart('limb', [-0.1, -0.2, -0.1], [0.1, 0.2, 0.1], [0, 1.05, 0.35]);
  const bot = makeBot([body, head, shieldArm]);

  // Ray along -Z at y=1.6 hits head front face at z=+0.12 (t = 5 - 0.12 = 4.88)
  const hHead = raycastSoldier(bot, 0, 1.6, 5, 0, 0, -1, 20);
  assert.ok(hHead);
  assert.equal(hHead.zone, 'head');
  assert.ok(Math.abs(hHead.t - 4.88) < 1e-6);
  assert.ok(Math.abs(hHead.point.z - 0.12) < 1e-6);

  // Ray at y=1.05 hits limb in front of torso (z=0.45 -> t=4.55)
  const out = { point: new THREE.Vector3() };
  const hLimb = raycastSoldier(bot, 0, 1.05, 5, 0, 0, -1, 20, out);
  assert.equal(hLimb, out);
  assert.equal(hLimb.zone, 'limb');
  assert.ok(Math.abs(hLimb.t - 4.55) < 1e-6);

  // maxT shorter than hit distance returns null
  assert.equal(raycastSoldier(bot, 0, 1.6, 5, 0, 0, -1, 4.5), null);
});

test('raycastSoldier handles rotated hitboxes and axis-parallel rays cleanly', () => {
  // Narrow box rotated 45 deg around Y
  const part = makePart('body', [-0.5, -0.3, -0.05], [0.5, 0.3, 0.05], [0, 1.0, 0], Math.PI / 4);
  const bot = makeBot([part]);

  // Ray through rotated end at x=0.3, y=1.0 hits the angled slab
  const hit = raycastSoldier(bot, 0.3, 1.0, 5, 0, 0, -1, 20);
  assert.ok(hit);
  assert.equal(hit.zone, 'body');
  assert.ok(hit.t > 4.5 && hit.t < 5.5);

  // Ray parallel to X and Y (dx=0, dy=0, dz=-1) outside Y bounds misses cleanly
  assert.equal(raycastSoldier(bot, 0, 1.5, 5, 0, 0, -1, 20), null);
});
