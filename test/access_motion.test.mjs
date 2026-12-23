// Unit tests for reduced-motion multipliers and DOM class toggling (src/access_motion.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { REDUCED_MOTION } from '../src/config_access.js';
import {
  isReducedMotionSetting, motionShakeMul, motionBobMul,
  motionSwayMul, motionScreenFlashMul, motionExplosionFlashMul, motionLightningFlashMul,
  applyReducedMotionClass,
} from '../src/access_motion.js';

test('normal mode keeps all motion multipliers at 1.0', () => {
  const s = { reducedMotion: false };
  assert.equal(isReducedMotionSetting(s), false);
  assert.equal(motionShakeMul(s), 1);
  assert.equal(motionBobMul(s), 1);
  assert.equal(motionSwayMul(s), 1);
  assert.equal(motionScreenFlashMul(s), 1);
  assert.equal(motionExplosionFlashMul(s), 1);
  assert.equal(motionLightningFlashMul(s), 1);
});

test('reducedMotion lowers shake, bob and screen flash and eliminates explosion & lightning flashes', () => {
  const s = { reducedMotion: true };
  assert.equal(isReducedMotionSetting(s), true);
  assert.ok(motionShakeMul(s) > 0 && motionShakeMul(s) <= 0.35);
  assert.ok(motionBobMul(s) > 0 && motionBobMul(s) <= 0.3);
  assert.ok(motionSwayMul(s) > 0 && motionSwayMul(s) <= 0.5);
  assert.ok(motionScreenFlashMul(s) > 0 && motionScreenFlashMul(s) <= 0.4);
  assert.equal(motionExplosionFlashMul(s), 0);
  assert.equal(motionLightningFlashMul(s), 0);
  assert.equal(motionShakeMul(s), REDUCED_MOTION.shakeMul);
  // Legacy viewBob: false also engages reduced motion
  assert.equal(isReducedMotionSetting({ viewBob: false }), true);
});

test('applyReducedMotionClass toggles body.reduced-motion live', () => {
  const classes = new Set();
  const doc = { body: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } } };
  assert.equal(applyReducedMotionClass({ reducedMotion: true }, doc), true);
  assert.equal(classes.has('reduced-motion'), true);
  assert.equal(applyReducedMotionClass({ reducedMotion: false }, doc), false);
  assert.equal(classes.has('reduced-motion'), false);
});
