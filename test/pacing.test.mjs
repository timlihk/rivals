// Pacing aid for the large maps: quiet-time clock and compass-strip maths (src/pacing.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PacingClock, relBearing, stripPos } from '../src/pacing.js';
import { PACING } from '../src/config.js';

const CFG = { revealAfter: 25, pingEvery: 6 };

test('no ping before revealAfter s of quiet, then one every pingEvery s', () => {
  const c = new PacingClock(CFG), pings = [];
  for (let i = 1; i <= 400; i++) if (c.step(0.1, false)) pings.push(+(i * 0.1).toFixed(1));
  assert.deepEqual(pings, [25, 31, 37]);
  assert.equal(c.active, true);
});

test('contact resets the clock and deactivates', () => {
  const c = new PacingClock(CFG);
  for (let i = 0; i < 300; i++) c.step(0.1, false);
  assert.equal(c.active, true);
  assert.equal(c.step(0.1, true), false);
  assert.equal(c.active, false);
  let first = -1;
  for (let i = 1; i <= 300 && first < 0; i++) if (c.step(0.1, false)) first = i * 0.1;
  assert.ok(Math.abs(first - 25) < 1e-6, `first ping after reset at ${first}`);
});

test('constant contact never pings', () => {
  const c = new PacingClock(CFG);
  for (let i = 0; i < 1000; i++) assert.equal(c.step(0.1, true), false);
});

test('relBearing follows forward = (-sin yaw, -cos yaw), positive to the left', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  near(relBearing(0, 0, 0, 0, -10), 0);                      // straight ahead
  near(relBearing(0, 0, 0, -10, 0), Math.PI / 2);            // left
  near(relBearing(0, 0, 0, 10, 0), -Math.PI / 2);            // right
  near(Math.abs(relBearing(0, 0, 0, 0, 10)), Math.PI);       // behind
  near(relBearing(0, 0, -Math.PI / 2, 10, 0), 0);            // yaw -PI/2 faces +x
  near(Math.abs(relBearing(5, 5, 7 * Math.PI, 5, -5)), Math.PI); // wraps large yaws into -PI..PI
  near(relBearing(0, 0, 4 * Math.PI + 0.3, 0, -10), -0.3);
});

test('stripPos maps the bearing onto the strip and pins beyond it', () => {
  const r = stripPos(0, 180);
  assert.ok(Math.abs(r.x) < 1e-12); assert.equal(r.edge, false);
  assert.ok(Math.abs(stripPos(Math.PI / 4, 180).x + 0.5) < 1e-9);   // left of view -> left half
  assert.ok(Math.abs(stripPos(-Math.PI / 4, 180).x - 0.5) < 1e-9);
  const back = stripPos(Math.PI * 0.9, 180);
  assert.equal(back.x, -1); assert.equal(back.edge, true);
  assert.equal(stripPos(-Math.PI * 0.9, 180).x, 1);
});

test('PACING config is sane', () => {
  assert.ok(PACING.revealAfter >= 8 && PACING.revealAfter <= 30 && PACING.pingEvery > 0);
  assert.ok(PACING.roundTimeLarge > 0 && PACING.navMaxH > 5.2 && PACING.navWeight >= 1);
});
