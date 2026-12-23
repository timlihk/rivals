import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTICS } from '../src/aim_optics.js';
import { Stamina } from '../src/stamina.js';
import { STAMINA } from '../src/config.js';

const run = (s, secs, sprint, breath = false) => { for (let i = 0; i < Math.round(secs * 60); i++) s.update(1 / 60, sprint, breath); return s; };

test('sprinting drains stamina and locks sprint when empty', () => {
  const s = new Stamina(STAMINA);
  run(s, 2, true);
  assert.ok(Math.abs(s.value - (STAMINA.max - 2 * STAMINA.sprintDrain)) < 0.5);
  run(s, STAMINA.max / STAMINA.sprintDrain, true);
  assert.equal(s.value, 0);
  assert.equal(s.canSprint(), false);
});

test('regenerates after a delay, sprint unlocks at recoverTo', () => {
  const s = new Stamina(STAMINA);
  run(s, 10, true);
  run(s, STAMINA.regenDelay * 0.8, false);
  assert.equal(s.value, 0, 'no regen during the delay');
  run(s, STAMINA.regenDelay * 0.2 + (STAMINA.recoverTo - 2) / STAMINA.regen, false);
  assert.equal(s.canSprint(), false);
  run(s, 0.3, false);
  assert.equal(s.canSprint(), true);
  run(s, 10, false);
  assert.equal(s.value, STAMINA.max);
});

test('jumps cost stamina; an exhausted jump reports it', () => {
  const s = new Stamina(STAMINA);
  assert.equal(s.jump(), true);
  assert.equal(s.value, STAMINA.max - STAMINA.jumpCost);
  s.value = 3;
  assert.equal(s.jump(), false);
  assert.equal(s.value, 0);
});

test('holding breath lasts at most breathMax, costs stamina, then shakes', () => {
  const s = new Stamina(STAMINA);
  s.update(1 / 60, false, true);
  assert.equal(s.holding, true);
  run(s, OPTICS.breath.maxHold + 0.2, false, true);
  assert.equal(s.holding, false);
  assert.ok(s.exhale > 0);
  assert.ok(s.value < STAMINA.max - STAMINA.breathCost - STAMINA.breathDrain * (OPTICS.breath.maxHold - 0.1));
  run(s, 0.5, false, true);
  assert.equal(s.holding, false, 'must release the key before holding again');
});
