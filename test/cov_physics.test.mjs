// Physics.move: the step-up, the wall push, the ceiling, the stationary ground probe, and groundY.
// raycast / boxFree / los are already covered elsewhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';

function body(over = {}) {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0.3, h: 1.8, onGround: false, hitWall: false, ...over };
}

const floor = { minX: -5, maxX: 5, minY: -1, maxY: 0, minZ: -5, maxZ: 5 };

test('a low obstacle is stepped onto and the vertical speed is cleared', () => {
  const step = { minX: 1, maxX: 2, minY: 0, maxY: 0.2, minZ: -1, maxZ: 1 };
  const p = new Physics([step]);
  const b = body({ x: 0.5, vx: 2, onGround: true });
  p.move(b, 0.2, 0.36);
  assert.ok(b.y > 0.2 && b.y < 0.25, `feet at ${b.y}`);
  assert.equal(b.onGround, true);
  assert.ok(b.stepped > 0);
  assert.equal(b.vy, 0);
  assert.equal(b.hitWall, false);
  assert.ok(p.boxFree(b.x, b.y, b.z, b.r, b.h));
});

test('a wall taller than the step stops the body against the face', () => {
  const wall = { minX: 1, maxX: 3, minY: 0, maxY: 3, minZ: -1, maxZ: 1 };
  const p = new Physics([wall]);
  const b = body({ x: 0.5, vx: 3, onGround: true });
  p.move(b, 0.3, 0.36);
  assert.equal(b.vx, 0);
  assert.equal(b.hitWall, true);
  assert.ok(b.x + b.r < wall.minX, `body still overlaps the wall at x=${b.x}`);
  assert.ok(p.boxFree(b.x, b.y, b.z, b.r, b.h));
  assert.equal(b.stepped, 0);
});

test('a rising body is pushed down out of a ceiling', () => {
  const ceil = { minX: -2, maxX: 2, minY: 1.9, maxY: 2.4, minZ: -2, maxZ: 2 };
  const p = new Physics([ceil]);
  const b = body({ h: 1.7, vy: 4 });
  p.move(b, 0.1, 0.36);
  assert.equal(b.vy, 0);
  assert.ok(b.y + b.h < ceil.minY, `head ${b.y + b.h} is inside the ceiling`);
  assert.ok(p.boxFree(b.x, b.y, b.z, b.r, b.h));
});

test('a stationary step keeps onGround from a probe just under the feet', () => {
  const p = new Physics([floor]);
  const stood = body({ onGround: false });
  p.move(stood, 0.05, 0.36);
  assert.equal(stood.onGround, true);
  assert.equal(stood.y, 0);

  const air = body({ y: 2, onGround: true });
  p.move(air, 0.05, 0.36);
  assert.equal(air.onGround, false);
  assert.equal(air.y, 2);
});

test('groundY is the surface under the point, and 0 where the ray misses', () => {
  const deck = { minX: -2, maxX: 2, minY: 0, maxY: 1.25, minZ: -2, maxZ: 2 };
  const p = new Physics([deck]);
  assert.ok(Math.abs(p.groundY(0, 5, 0) - 1.25) < 1e-6);
  assert.equal(p.groundY(20, 5, 0), 0);
});

test('a zero horizontal move does not leave the body inside a solid', () => {
  const p = new Physics([floor]);
  const b = body({ vx: 0, vz: 0, vy: -2 });
  p.move(b, 1 / 60, 0.36);
  assert.ok(Number.isFinite(b.x + b.y + b.z));
  assert.ok(p.boxFree(b.x, b.y, b.z, b.r, b.h));
});
