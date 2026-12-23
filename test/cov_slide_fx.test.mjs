// surfaceAt and snapDown against a real collider. The dust puff is checked only at its spawn call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { surfaceAt, slideDust, slideSound, snapDown } from '../src/slide_fx.js';

const floor = { minX: -4, maxX: 4, minY: -1, maxY: 0, minZ: -4, maxZ: 4, surface: 'concrete' };

test('surfaceAt reads the collider under the feet and is empty in the air', () => {
  const p = new Physics([floor]);
  assert.equal(surfaceAt(p, 0, 0, 0), 'concrete');
  assert.equal(surfaceAt(p, 0, 5, 0), '');
  const bare = new Physics([{ ...floor, surface: undefined }]);
  assert.equal(surfaceAt(bare, 0, 0, 0), '');
});

test('snapDown pulls a sliding body onto a step within reach and leaves a high body alone', () => {
  const p = new Physics([floor]);
  const low = { x: 0, y: 0.2, z: 0, vy: 0, r: 0.3, h: 1.8, onGround: false };
  assert.equal(snapDown(p, low, 0.42), true);
  assert.equal(low.onGround, true);
  assert.equal(low.vy, 0);
  assert.ok(low.y < 0.01 && low.y > -0.01);

  const high = { x: 0, y: 2, z: 0, vy: 0, r: 0.3, h: 1.8, onGround: false };
  assert.equal(snapDown(p, high, 0.42), false);
  assert.equal(high.y, 2);
  assert.equal(high.onGround, false);

  const stood = { ...low, y: 0, onGround: true };
  assert.equal(snapDown(p, stood, 0.42), false);
  const rising = { ...low, y: 0.2, onGround: false, vy: 1 };
  assert.equal(snapDown(p, rising, 0.42), false);
  assert.equal(rising.y, 0.2);
});

test('slideSound without a running context is silent, and a weak puff spawns nothing', () => {
  assert.equal(slideSound(null, 'concrete', 1, 0, 0), null);
  assert.equal(slideSound({}, 'concrete', 1, 0, 0), null);
  assert.equal(slideSound({ ctx: { state: 'suspended' } }, 'metal', 1, 0, 0), null);
  const spawned = [];
  const fx = { spawn(o) { spawned.push(o); }, S: { glow: { k: 'glow' }, smoke: { k: 'smoke' } } };
  slideDust(null, 0, 0, 0, 1, 0, 1, 'metal');
  slideDust(fx, 0, 0, 0, 1, 0, 0.02, 'metal');
  assert.equal(spawned.length, 0);
  slideDust(fx, 1, 0, 2, 1, 0, 1, 'metal');
  assert.ok(spawned.length >= 1);
  assert.equal(spawned[0].map, fx.S.glow);
  const n = spawned.length;
  slideDust(fx, 1, 0, 2, 0, 1, 0.5, 'sand');
  assert.ok(spawned.length > n);
  assert.equal(spawned[n].map, fx.S.smoke);
});
