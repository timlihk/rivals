// Jumping onto a ledge. The slope rewrite (src/physics.js move / _moveAxis) dropped the mid-air
// step assist: a 1.05 m lip at walking speed (the navigation's JUMP limit) landed from 101 of 110
// start offsets instead of all of them, because the hips arrive within one step of the top while
// the body is already falling. The assist has to stay a step and must not fake support.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { PLAYER as P } from '../src/config.js';
import { GROUND } from '../src/config_move.js';
import { NAV_DIMS } from '../src/nav.js';

// One jump at walking speed against a frontal ledge: the review's jump simulation in miniature.
function jump(h, speed, start) {
  const ledge = { minX: 1, maxX: 4, minY: 0, maxY: h, minZ: -3, maxZ: 3 };
  const floor = { minX: -20, maxX: 20, minY: -1, maxY: 0, minZ: -20, maxZ: 20 };
  const phys = new Physics([floor, ledge]);
  const b = { x: start, y: 0, z: 0, vx: speed, vy: 0, vz: 0, r: P.radius, h: P.height, onGround: true };
  let jumped = false, landed = false, risingSupport = 0;
  for (let i = 0; i < 120; i++) {
    if (!jumped && b.onGround) { b.vy = P.jumpVel; b.onGround = false; jumped = true; }
    b.vy -= P.gravity / 60; b.vx = speed;
    phys.move(b, 1 / 60, P.stepHeight);
    // a body that is still moving up is airborne; reporting support would let the gait and a
    // second jump fire in the air (the false-landing family the slope work removed)
    if (b.onGround && b.vy > 1e-9) risingSupport++;
    if (b.onGround) { b.vy = Math.max(b.vy, 0); if (b.y > h - 0.01 && b.x > 1 - P.radius) landed = true; }
  }
  return { landed, risingSupport, body: b };
}

function sweep(h, speed) {
  let ok = 0, n = 0, rising = 0;
  for (let s = -1.6; s <= 0.6; s += 0.02) {
    n++;
    const r = jump(h, speed, s);
    if (r.landed) ok++;
    rising += r.risingSupport;
  }
  return { ok, n, rising };
}

test('a walking jump onto the 1.05 m navigation jump limit lands from every start offset', () => {
  const v = sweep(1.05, P.walk), w = sweep(1.05, P.sprint);
  assert.equal(v.ok, v.n, `walk ${v.ok}/${v.n}`);
  assert.equal(w.ok, w.n, `sprint ${w.ok}/${w.n}`);
  assert.equal(v.rising, 0, 'no support reported while rising');
});

test('the mid-air step never lifts a body onto a front taller than one step', () => {
  // jump apex 1.096 m plus one step (PLAYER.stepHeight) is the highest lip the assist may reach, so
  // a 1.6 m front stays a wall at both gaits
  for (const speed of [P.walk, P.sprint]) {
    const high = sweep(1.6, speed);
    assert.equal(high.ok, 0, `1.6 m front at ${speed} m/s: ${high.ok}/${high.n}`);
    assert.equal(high.rising, 0);
  }
  // the assist only reaches lip tops it can actually clear
  const low = sweep(0.9, P.walk);
  assert.equal(low.ok, low.n);
});

test('a sprint down a descending flight keeps contact on every frame', () => {
  const treads = [];
  const floor = { minX: -20, maxX: 20, minY: -1, maxY: 0, minZ: -20, maxZ: 20 };
  for (let i = 0; i < 12; i++) treads.push({ minX: -0.015 + i * 0.38, maxX: (i + 1) * 0.38 + 0.015, minY: 0, maxY: (11 - i) * 0.2, minZ: -3, maxZ: 3 });
  const phys = new Physics([floor, ...treads]);
  const b = { x: 0.2, y: 2.2, z: 0, vx: P.sprint, vy: 0, vz: 0, r: P.radius, h: P.height, onGround: true };
  let airborne = 0;
  for (let i = 0; i < 60; i++) {
    b.vx = P.sprint; b.vy -= P.gravity / 60;
    phys.move(b, 1 / 60, P.stepHeight);
    if (!b.onGround) airborne++;
  }
  assert.equal(airborne, 0);
  assert.ok(b.x > 4, `walked off the flight at x ${b.x}`);
});

test('the navigation and the body agree on one step height from config', () => {
  assert.equal(NAV_DIMS.WALK, P.stepHeight);
  assert.ok(GROUND.airStep > 0 && GROUND.airStep < P.jumpVel, 'the mid-air assist is a nudge, not a jump');
});
