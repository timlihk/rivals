// The kill replay's long-shot close-up camera (src/killcam_shot.js) and the cut used with reduced motion or a
// moved camera (src/killcam_plan.js cutWeight).
import test from 'node:test';
import assert from 'node:assert/strict';
import { closeUpSpot } from '../src/killcam_shot.js';
import { cutWeight, zoomWeight } from '../src/killcam_plan.js';
import { KILLCAM } from '../src/config_killcam.js';

const eye = { x: 0, y: 1.6, z: 0 }, far = { x: 80, y: 1.25, z: 0 };
const clear = () => true;
// a wall across the line at x = wallX, from y = 0 to y = top, z in [-zw, zw]
const wall = (wallX, top, zw = 50) => (ax, ay, az, bx, by, bz) => {
  if ((ax - wallX) * (bx - wallX) > 0) return true;
  const k = (wallX - ax) / (bx - ax), y = ay + (by - ay) * k, z = az + (bz - az) * k;
  return !(y < top && Math.abs(z) < zw);
};

test('a short shot keeps the killer eye', () => {
  assert.equal(closeUpSpot(eye, { x: 20, y: 1.25, z: 0 }, clear), false);
  assert.equal(closeUpSpot(eye, far, null), false, 'no line test: the eye');
});

test('a clear long shot: the first distance on the shot line, not nudged', () => {
  const out = { x: 0, y: 0, z: 0 };
  assert.equal(closeUpSpot(eye, far, clear, KILLCAM, out), true);
  const d = Math.hypot(far.x - out.x, far.y - out.y, far.z - out.z);
  assert.ok(Math.abs(d - KILLCAM.closeDist[0]) < 1e-9, 'closeDist from the victim');
  assert.ok(Math.abs(out.z) < 1e-9, 'on the line');
});

test('a post on the line: nudged sideways until clear', () => {
  const post = wall(70, 10, 0.3), out = { x: 0, y: 0, z: 0 };
  assert.equal(closeUpSpot(eye, far, post, KILLCAM, out), true);
  assert.ok(Math.abs(out.z) >= 1, 'moved off the line sideways');
  assert.ok(post(out.x, out.y, out.z, far.x, far.y, far.z));
});

test('a low wall in front of the victim: nudged up', () => {
  const low = wall(75, 1.5), out = { x: 0, y: 0, z: 0 };
  assert.equal(closeUpSpot(eye, far, low, KILLCAM, out), true);
  assert.ok(out.y > eye.y + 0.5, 'raised over the wall');
});

test('blocked everywhere: the killer eye', () => {
  assert.equal(closeUpSpot(eye, far, wall(79, 100)), false);
});

test('the spot must be reachable from the eye (no camera inside a building)', () => {
  const behind = wall(30, 100); // between the eye and every candidate
  assert.equal(closeUpSpot(eye, far, behind), false);
});

test('cut: 0 before the zoom midpoint, 1 from it, against the zoom it replaces', () => {
  const mid = -(KILLCAM.zoomFrom + KILLCAM.zoomTo) / 2;
  assert.equal(cutWeight(mid - 0.01), 0);
  assert.equal(cutWeight(mid), 1);
  assert.equal(cutWeight(0.3), 1);
  assert.ok(Math.abs(zoomWeight(mid) - 0.5) < 1e-9);
});
