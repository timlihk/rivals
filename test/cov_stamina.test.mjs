// Boundaries the existing stamina tests do not hit: spend() exactly, frac, a zero dt, and a breath
// that costs exactly the stamina left (the hold requires strictly more).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Stamina } from '../src/stamina.js';
import { STAMINA } from '../src/config.js';

test('spend of exactly the remaining stamina empties the bar and locks sprint', () => {
  const s = new Stamina(STAMINA);
  s.value = 20;
  assert.equal(s.spend(20), true);
  assert.equal(s.value, 0);
  assert.equal(s.exhausted, true);
  assert.equal(s.canSprint(), false);
  assert.equal(s.spend(1), false);
  assert.equal(s.value, 0);
});

test('spend refuses a short bar and an exhausted bar without changing the value', () => {
  const s = new Stamina(STAMINA);
  s.value = 10;
  assert.equal(s.spend(10.01), false);
  assert.equal(s.value, 10);
  s.value = 50;
  s.exhausted = true;
  assert.equal(s.spend(1), false);
  assert.equal(s.value, 50);
});

test('frac stays inside 0..1 and a zero-length update does not produce NaN', () => {
  const s = new Stamina(STAMINA);
  assert.equal(s.frac, 1);
  s.value = 0;
  assert.equal(s.frac, 0);
  s.value = STAMINA.max / 2;
  s.update(0, false, false);
  assert.equal(s.value, STAMINA.max / 2);
  assert.ok(s.frac > 0 && s.frac < 1);
  assert.ok(Number.isFinite(s.value));
  s.update(0, true, false);
  assert.equal(s.value, STAMINA.max / 2);
});

test('holding breath does not start when the bar equals the breath cost', () => {
  const s = new Stamina(STAMINA);
  s.value = STAMINA.breathCost;
  s.update(1 / 60, false, true);
  assert.equal(s.holding, false);
  assert.equal(s.value, STAMINA.breathCost);
  s.value = STAMINA.breathCost + 0.01;
  s.update(1 / 60, false, true);
  assert.equal(s.holding, true);
  assert.ok(s.value < STAMINA.breathCost + 0.01);
  assert.ok(s.value >= 0);
});

test('a jump that spends the last point leaves a non-negative bar', () => {
  const s = new Stamina(STAMINA);
  s.value = STAMINA.jumpCost;
  assert.equal(s.jump(), true);
  assert.equal(s.value, 0);
  assert.equal(s.exhausted, true);
  assert.ok(s.frac >= 0);
});
