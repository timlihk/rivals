// Unit tests for src/soldier_motion.js: Locomotion gait blending, stride phase, hip/backpedal angles and turn-in-place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Locomotion } from '../src/soldier_motion.js';
import { GAIT, IDLE_CLIP, SOLDIER } from '../src/soldier_config.js';

function makeRigAndClips() {
  const bone = {
    name: 'Hips',
    position: { x: 0, y: 1, z: 0 },
    quaternion: { _x: 0, _y: 0, _z: 0, _w: 1 },
  };
  const root = {
    getObjectByName(name) { return name === 'Hips' ? bone : null; },
  };
  const makeClip = (name, duration) => ({
    name,
    duration,
    tracks: [
      { name: 'Hips.quaternion', times: [0, duration], values: [0, 0, 0, 1, 0, 0, 0, 1] },
      { name: 'Hips.position', times: [0, duration], values: [0, 1, 0, 0, 1, 0] },
    ],
  });
  const clips = [
    makeClip(IDLE_CLIP, 2.0),
    ...GAIT.map((g, i) => makeClip(g.clip, 0.9 - i * 0.15)),
  ];
  return { root, clips };
}

test('Locomotion resets cleanly and stays idle when standing still facing legsYaw', () => {
  const { root, clips } = makeRigAndClips();
  const loco = new Locomotion(root, clips);
  loco.reset(1.2);
  assert.equal(loco.phase, 0);
  assert.equal(loco.legsYaw, 1.2);
  assert.equal(loco.turning, false);
  assert.equal(loco.speed, 0);

  const hip = loco.update(1 / 60, 0, 0, 1.2, true, 1);
  assert.ok(Math.abs(hip) < 1e-9);
  assert.equal(loco.turning, false);
  assert.equal(loco.scale, 0);
  assert.ok(loco.player.weights[0] > 0.99, 'idle weight dominates at rest');
});

test('Locomotion advances stride phase on ground, freezes phase in air, and scales with body scale', () => {
  const { root, clips } = makeRigAndClips();
  const loco = new Locomotion(root, clips);
  loco.reset(0);

  // Forward run (yaw=0 -> forward is -z)
  for (let i = 0; i < 30; i++) loco.update(1 / 60, 0, -5, 0, true, 1);
  const phaseAfterRun = loco.phase;
  assert.ok(phaseAfterRun > 0 && phaseAfterRun < 1);
  assert.ok(loco.speed > 4, `expected speed near 5, got ${loco.speed}`);
  assert.ok(loco.back < 0.01, 'running forward is not backpedaling');

  // Airborne: phase does not advance
  loco.update(1 / 60, 0, -5, 0, false, 1);
  assert.equal(loco.phase, phaseAfterRun);

  // Backpedal (+z while facing yaw=0) raises back factor and aligns dir
  loco.reset(0);
  for (let i = 0; i < 60; i++) loco.update(1 / 60, 0, 4, 0, true, 1);
  assert.ok(Math.abs(loco.hip) <= SOLDIER.maxLegYaw + 0.05);
  assert.ok(loco.scale > 0);
});

test('Locomotion triggers turn-in-place when facing diverges past SOLDIER.turnStep and settles back', () => {
  const { root, clips } = makeRigAndClips();
  const loco = new Locomotion(root, clips);
  loco.reset(0);

  // Rotate upper-body yaw past turnStep while stationary
  const bigYaw = SOLDIER.turnStep + 0.5;
  loco.update(1 / 60, 0, 0, bigYaw, true, 1);
  assert.equal(loco.turning, true);
  assert.ok(loco.speed > 0, 'virtual turn speed activates while stepping round');

  // Step until legs catch up and turning clears
  for (let i = 0; i < 120; i++) loco.update(1 / 60, 0, 0, bigYaw, true, 1);
  assert.equal(loco.turning, false);
  assert.ok(Math.abs(loco.hip) < 0.07);
});

test('Locomotion handles dt=0 without NaN and clamps scale when speed drops', () => {
  const { root, clips } = makeRigAndClips();
  const loco = new Locomotion(root, clips);
  loco.reset(0);
  const hip = loco.update(0, 0, -3, 0, true, 1);
  assert.ok(Number.isFinite(hip));
  assert.ok(Number.isFinite(loco.phase));
  assert.ok(Number.isFinite(loco.stride));
  assert.ok(loco.scale <= 1.15);
});
