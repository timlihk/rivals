// Range checks for the slide and the vault costs. The modules are constants; this locks the relationships
// the controllers assume (a slide can start, can end, and cannot spend more stamina than a full bar).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLIDE, MOVE } from '../src/config_move.js';
import { STAMINA } from '../src/config.js';

const pos = (n) => Number.isFinite(n) && n > 0;

test('slide speeds are ordered and the costs fit in one stamina bar', () => {
  assert.ok(pos(SLIDE.minSpeed));
  assert.ok(pos(SLIDE.endSpeed));
  assert.ok(SLIDE.endSpeed < SLIDE.minSpeed);
  assert.ok(SLIDE.maxStart <= SLIDE.maxSpeed);
  assert.ok(SLIDE.maxStart > SLIDE.minSpeed);
  assert.ok(pos(SLIDE.friction));
  assert.ok(pos(SLIDE.staminaCost) && SLIDE.staminaCost < STAMINA.max);
  assert.ok(SLIDE.cooldown >= 0);
  assert.ok(SLIDE.jumpKeep > 0 && SLIDE.jumpKeep <= 1);
  assert.ok(SLIDE.wallKeep > 0 && SLIDE.wallKeep <= 1);
  assert.ok(pos(SLIDE.airGrace) && pos(SLIDE.snapDown) && pos(SLIDE.maxTime));
  assert.ok(SLIDE.steerMaxAngle > 0 && SLIDE.steerMaxAngle < Math.PI);
});

test('lean and vault costs are positive and finite', () => {
  for (const n of [MOVE.probeH, MOVE.probeDrop, MOVE.vaultCost, MOVE.mantleCost, MOVE.exitSpeed, MOVE.landDip, MOVE.hintEvery]) {
    assert.ok(pos(n), String(n));
  }
  assert.ok(MOVE.vaultCost < STAMINA.max);
  assert.ok(MOVE.mantleCost < STAMINA.max);
  assert.equal(typeof MOVE.autoVault, 'boolean');
  assert.ok(Number.isInteger(MOVE.probeSteps) && MOVE.probeSteps > 0);
  assert.ok(Number.isInteger(MOVE.pathSteps) && MOVE.pathSteps > 0);
});
