// Unit tests for HUD scale (80%..150%) and large-text maths (src/access_scale.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { HUD_SCALE } from '../src/config_access.js';
import { cleanHudScale, hudScalePercent, applyHudScale } from '../src/access_scale.js';

test('cleanHudScale clamps to [0.8, 1.5], snaps to 0.05 steps, and rejects invalid inputs', () => {
  assert.equal(cleanHudScale(1), 1);
  assert.equal(cleanHudScale(0.8), 0.8);
  assert.equal(cleanHudScale(1.5), 1.5);
  assert.equal(cleanHudScale(0.3), 0.8);
  assert.equal(cleanHudScale(3.2), 1.5);
  assert.equal(cleanHudScale(1.13), 1.15);
  assert.equal(cleanHudScale('1.25'), 1.25);
  assert.equal(cleanHudScale(NaN), HUD_SCALE.def);
  assert.equal(cleanHudScale('bogus'), HUD_SCALE.def);
  assert.equal(cleanHudScale(undefined), HUD_SCALE.def);
  assert.equal(cleanHudScale(Infinity), HUD_SCALE.def);
});

test('hudScalePercent formats the clamped scale', () => {
  assert.equal(hudScalePercent(0.8), '80%');
  assert.equal(hudScalePercent(1.0), '100%');
  assert.equal(hudScalePercent(1.5), '150%');
  assert.equal(hudScalePercent(99), '150%');
});

test('applyHudScale sets CSS variables and body classes cleanly', () => {
  const props = new Map();
  const classes = new Set();
  const doc = {
    documentElement: { style: { setProperty: (k, v) => props.set(k, v) } },
    body: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } },
  };
  const r1 = applyHudScale({ hudScale: 1.0, largeText: false }, doc);
  assert.deepEqual(r1, { scale: 1, large: false });
  assert.equal(props.get('--hud-scale'), '1');
  assert.equal(classes.has('hud-scaled'), false);
  assert.equal(classes.has('large-text'), false);

  const r2 = applyHudScale({ hudScale: 1.35, largeText: true }, doc);
  assert.deepEqual(r2, { scale: 1.35, large: true });
  assert.equal(props.get('--hud-scale'), '1.35');
  assert.equal(classes.has('hud-scaled'), true);
  assert.equal(classes.has('large-text'), true);
});
