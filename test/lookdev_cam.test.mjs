import test from 'node:test';
import assert from 'node:assert/strict';
import { yawPitch, dirOf, hfov, frameDistance, azimuthCam, sunCams, gridCells, pages, spanOf, frontCam } from '../src/lookdev_cam.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('yawPitch inverts dirOf (the player.js aimDir convention)', () => {
  for (const [yaw, pitch] of [[0, 0], [1, 0.3], [-2.5, -0.7], [3, 1.2]]) {
    const d = dirOf(yaw, pitch), r = yawPitch([0, 0, 0], d);
    near(r.pitch, pitch); near(Math.atan2(Math.sin(r.yaw - yaw), Math.cos(r.yaw - yaw)), 0);
  }
  const fwd = yawPitch([0, 0, 0], [0, 0, -1]);
  near(fwd.yaw, 0); near(fwd.pitch, 0);
  assert.deepEqual(yawPitch([1, 1, 1], [1, 1, 1]), { yaw: 0, pitch: 0 });
});

test('horizontal fov and framing distance', () => {
  near(hfov(90, 1), 90, 1e-9);
  assert.ok(hfov(60, 16 / 9) > 60);
  const d = frameDistance(10, 1, 90, 1, 1);
  near(d, 5, 1e-9); // half width 5 m at 45 deg half angle
  assert.ok(frameDistance(10, 20, 90, 1, 1) >= 10 - 1e-9, 'the taller span wins');
});

test('azimuth and sun cameras', () => {
  const c = azimuthCam([0, 0, 0], [1, 0, 0], 10, 2);
  assert.deepEqual(c.pos, [-10, 2, 0]);
  const s = sunCams([0, 0.5, -1], [0, 0, 0], 20, 1.7, 60);
  // looking into the sun: the camera stands on the far side and its look point lies towards the sun
  assert.ok(s.sun.pos[2] > 0 && s.sun.look[2] < s.sun.pos[2]);
  assert.ok(s.sun.look[1] >= 1.7, 'pitched up for a high sun');
  assert.ok(s.back.pos[2] < 0 && s.back.look[2] > s.back.pos[2], 'sun behind');
});

test('grid cells are centred and ordered', () => {
  const g = gridCells(5, 3, 2, 3);
  assert.equal(g.length, 5);
  assert.deepEqual(g[0], [-2, 1.5]);
  assert.deepEqual(g[2], [2, 1.5]);
  assert.deepEqual(g[3], [-2, -1.5]);
  assert.deepEqual(pages(7, 3), [[0, 1, 2], [3, 4, 5], [6]]);
  assert.deepEqual(pages(0, 3), []);
});

test('span and front camera', () => {
  const s = spanOf([[-2, 0], [4, 2]], 1);
  assert.deepEqual(s, { cx: 1, cz: 1, w: 8, d: 4 });
  assert.deepEqual(spanOf([]), { cx: 0, cz: 0, w: 0, d: 0 });
  const c = frontCam(s, 60, 16 / 9, 1, 0.5);
  assert.ok(c.pos[2] > s.cz && c.pos[1] > 0.5);
  assert.deepEqual(c.look, [1, 0.5, 1]);
});

test('local frames and lit yaw', async () => {
  const { toWorld, litYaw } = await import('../src/lookdev_cam.js');
  const p = toWorld([1, 0, 1], Math.PI / 2, [0, 2, 3]);
  near(p[0], 4); near(p[1], 2); near(p[2], 1);
  const q = toWorld([0, 0, 0], Math.PI / 2, [1, 0, 0]);
  near(q[0], 0); near(q[2], -1);
  const y = litYaw([1, 0.5, 0], 0); // facing straight at the sun
  const f = toWorld([0, 0, 0], y, [0, 0, 1]);
  near(f[0], 1); near(f[2], 0);
});

test('a high sun keeps the horizon in frame', () => {
  const s = sunCams([0.2, 0.95, -0.2], [0, 0, 0], 20, 1.7, 75, 20);
  const pitch = Math.atan2(s.sun.look[1] - 1.7, Math.hypot(s.sun.look[0] - s.sun.pos[0], s.sun.look[2] - s.sun.pos[2]));
  assert.ok(pitch <= 20 * Math.PI / 180 + 1e-9);
});
