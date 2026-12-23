// The loading veil after a match deploy waits for steady frames (src/veil_hold.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVeilHold } from '../src/veil_hold.js';
import { VEIL_HOLD } from '../src/config_prep.js';

const cfg = { need: 3, maxMs: 34, capMs: 2500 };

test('the veil goes after `need` steady frames in a row', () => {
  const h = createVeilHold(cfg, 0);
  assert.equal(h.frame(16.7, 17), false);
  assert.equal(h.frame(16.7, 34), false);
  assert.equal(h.frame(16.6, 50), true);
  assert.equal(h.done, true);
  assert.equal(h.frame(500, 600), true, 'stays done');
});

test('a slow frame starts the count again', () => {
  const h = createVeilHold(cfg, 0);
  h.frame(16.7, 17); h.frame(16.7, 34);
  assert.equal(h.frame(516, 550), false);
  assert.equal(h.frame(16.7, 567), false);
  assert.equal(h.frame(33.3, 600), false);
  assert.equal(h.frame(16.7, 617), true);
});

test('34 ms and over is not steady; zero or negative intervals do not count', () => {
  const h = createVeilHold(cfg, 0);
  for (let i = 0; i < 5; i++) assert.equal(h.frame(34, i * 34), false);
  for (let i = 0; i < 5; i++) assert.equal(h.frame(0, 200 + i), false);
});

test('the cap ends the hold with frames or without them', () => {
  const h = createVeilHold(cfg, 1000);
  assert.equal(h.frame(200, 3400), false);
  assert.equal(h.frame(200, 3500), true);
  const h2 = createVeilHold(cfg, 1000);
  assert.equal(h2.due(3499), false);
  assert.equal(h2.due(3500), true);
});

test('the shipped hold stays well inside the 5 s countdown', () => {
  assert.ok(VEIL_HOLD.need >= 2 && VEIL_HOLD.need <= 6);
  assert.ok(VEIL_HOLD.maxMs > 16.7 * 2 && VEIL_HOLD.maxMs < 50);
  assert.ok(VEIL_HOLD.capMs <= 3000);
});
