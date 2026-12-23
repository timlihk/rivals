// Sub-rectangle maths of the desktop world scale (src/world_rect.js): the world targets keep their
// full size and the world is drawn into their lower-left corner, so a level step allocates nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { worldRect, rectOf, rectUv, halfRect, scaledRect } from '../src/world_rect.js';

test('worldRect: whole pixels, the chain itself at scale 1, never above the chain or below 1', () => {
  assert.deepEqual(worldRect(1920, 1080, 1), [1920, 1080]);
  assert.deepEqual(worldRect(1920, 1080, 0.7), [1344, 756]);
  assert.deepEqual(worldRect(2565, 1443, 0.92), [2360, 1328]);
  assert.deepEqual(worldRect(1920, 1080, 1.3), [1920, 1080]);
  assert.deepEqual(worldRect(3, 3, 0.01), [1, 1]);
});

test('scaledRect: a pass at its own share of the world (GTAO at aoScale), inside its target', () => {
  // GTAO's target is round(chain * 0.5); its rect is round(world rect * 0.5), clamped to the target
  assert.deepEqual(scaledRect([1344, 756], 0.5, [960, 540]), [672, 378]);
  assert.deepEqual(scaledRect([1920, 1080], 0.5, [960, 540]), [960, 540]);
  assert.deepEqual(scaledRect([1283, 721], 0.5, [641, 360]), [641, 360]);
});

test('halfRect: the air pass\'s half-resolution rect is ceil(rect / 2), as its full-size targets are', () => {
  assert.deepEqual(halfRect([1344, 756]), [672, 378]);
  assert.deepEqual(halfRect([1345, 757]), [673, 379]);
});

test('rectUv: uv scale and the last texel centre of a rect inside its texture', () => {
  const r = rectUv([960, 540], [1920, 1080]);
  assert.deepEqual(r.k, [0.5, 0.5]);
  assert.deepEqual(r.max, [959.5 / 1920, 539.5 / 1080]);
  const full = rectUv([1920, 1080], [1920, 1080]);
  assert.deepEqual(full.k, [1, 1]);
  assert.deepEqual(full.max, [1919.5 / 1920, 1079.5 / 1080]);
});

test('rectOf: a target\'s rect at scale s (the full target at 1), from its full size', () => {
  assert.deepEqual(rectOf({ width: 1920, height: 1080 }, 1), [1920, 1080]);
  assert.deepEqual(rectOf({ width: 1920, height: 1080 }, 0.85), [1632, 918]);
});
