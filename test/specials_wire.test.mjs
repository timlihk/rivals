// Wiring contracts for the three specials. The reducers have their own tests; this file checks the glue
// the game and the host must honour: sweep radius, fall waiver, hostile records, yank length, room flag.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRONE, GRAPPLE } from '../src/config_specials.js';
import { encodeDrone, encodeGrapple, encodeShrink } from '../src/special_net.js';
import { createDrone } from '../src/special_drone.js';
import { createGrapple } from '../src/special_grapple.js';
import { createShrink } from '../src/special_shrink.js';
import {
  SKIP, allowSpecials, adjudicateYank, cleanSpecial, droneInRange, fallSafe,
  poseAccepted, shrinkAllows, sphereRay, sphereSweep, splashOk,
} from '../src/specials_logic.js';
import { cleanMsg } from '../src/net_validate.js';

test('room flag defaults on and an explicit false turns the specials off', () => {
  assert.equal(allowSpecials(undefined), true);
  assert.equal(allowSpecials({}), true);
  assert.equal(allowSpecials({ specials: true }), true);
  assert.equal(allowSpecials({ specials: false }), false);
  assert.equal(allowSpecials({ specials: 0 }), false);
});

test('fall waiver is only while the timer is still running', () => {
  assert.equal(fallSafe(0), false);
  assert.equal(fallSafe(0.6), true);
  assert.equal(fallSafe(undefined), false);
});

test('sphere sweep passes the radius through and reports the sphere contact', () => {
  let seen = null;
  const raycast = (x, y, z, dx, dy, dz, max, hit) => {
    seen = { x, y, z, dx, dy, dz, max };
    hit.t = 1; hit.nx = 0; hit.ny = 1; hit.nz = 0;
    return true;
  };
  const hit = sphereSweep(raycast, 0, 2, 0, DRONE.radius, 0, -1, 0, 3);
  assert.equal(seen.max, 3 + DRONE.radius);
  assert.ok(Math.abs(hit.t - (1 - DRONE.radius)) < 1e-9);
  assert.equal(hit.radius, DRONE.radius);
  const far = sphereSweep((...a) => { a[7].t = 10; return true; }, 0, 0, 0, DRONE.radius, 1, 0, 0, 2);
  assert.equal(far, null);
  // physics.js writes the query length and returns false when nothing is there.
  const miss = sphereSweep((...a) => { a[7].t = a[6]; a[7].nx = 0; a[7].ny = 0; a[7].nz = 0; return false; }, 0, 2, 0, DRONE.radius, 0, 1, 0, 3);
  assert.equal(miss, null);
});

test('a drone sphere hit honours DRONE.radius', () => {
  const t = sphereRay(0, 1, 5, 0, 0, -1, { x: 0, y: 1, z: 0 }, DRONE.radius, 40);
  assert.ok(Math.abs(t - (5 - DRONE.radius)) < 1e-6);
  assert.equal(sphereRay(0, 1, 5, 0, 0, -1, { x: 3, y: 1, z: 0 }, DRONE.radius, 40), null);
});

test('a hostile specials record is dropped and a good one round-trips', () => {
  assert.equal(cleanSpecial({ t: 'g', p: 99 }), SKIP);
  assert.equal(cleanSpecial({ t: 'd', p: 0, x: 1e9 }), SKIP);
  assert.equal(cleanSpecial(null), SKIP);
  const g = cleanSpecial(encodeGrapple(createGrapple()));
  assert.equal(g.phase, 'idle');
  const d = cleanSpecial(encodeDrone(createDrone()));
  assert.equal(d.phase, 'idle');
  assert.ok(Array.isArray(d.marks));
  const s = cleanSpecial(encodeShrink(createShrink()));
  assert.equal(s.phase, 'normal');
  assert.equal(s.scale, 1);
});

test('a drone pose outside the bubble is refused; a splash far from the pose is refused', () => {
  assert.equal(droneInRange({ x: 0, y: 1, z: 0 }, { x: 10, y: 1, z: 0 }), true);
  assert.equal(droneInRange({ x: 0, y: 1, z: 0 }, { x: DRONE.maxRange + 5, y: 1, z: 0 }), false);
  // host pose check: a limited drone is refused past its sphere; an unlimited one anywhere in the map is accepted
  assert.equal(poseAccepted({ x: 0, y: 1, z: 0 }, { x: 200, y: 1, z: 0 }, true), false);
  assert.equal(poseAccepted({ x: 0, y: 1, z: 0 }, { x: 200, y: 1, z: 0 }, false), true);
  assert.equal(poseAccepted({ x: 0, y: 1, z: 0 }, { x: 10, y: 1, z: 0 }, true), true);
  assert.equal(poseAccepted(null, { x: 1, y: 1, z: 0 }, false), false);
  assert.equal(splashOk({ x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 }), true);
  assert.equal(splashOk({ x: 0, y: 1, z: 0 }, { x: 30, y: 1, z: 0 }), false);
});

test('a yank ignores any client distance and stops short of a wall', () => {
  const victim = { x: 0, y: 1, z: 0 }, shooter = { x: 10, y: 1, z: 0 };
  const raycast = (x, y, z, dx, dy, dz, max, hit) => { hit.t = 2; return true; };
  const yank = adjudicateYank(victim, shooter, raycast, { dt: 10 });
  assert.ok(Math.abs(yank.dist - (2 - GRAPPLE.enemyPullMargin)) < 1e-6, yank.dist);
  assert.equal(yank.blocked, true);
  assert.ok(yank.move.x > 0 && yank.move.x < 2);
  assert.equal(yank.move.y, 0);
});

test('the shrink beam never takes a team-mate, the shooter, or a missing ally flag', () => {
  assert.equal(shrinkAllows({ ally: false }), true);
  assert.equal(shrinkAllows({ ally: true }), false);
  assert.equal(shrinkAllows({ self: true, ally: false }), false);
  assert.equal(shrinkAllows({ friendly: true }), false);
  assert.equal(shrinkAllows({}), false);
  assert.equal(shrinkAllows(null), false);
});

test('a hostile specials record is omitted and the rest of the state still applies', () => {
  const base = { t: 'st', x: 1, y: 2, z: 3, yaw: 0.2, w: 'ar', l: 1, ts: 4, hp: 80 };
  const bad = cleanMsg({ ...base, sg: { t: 'no' }, sd: { t: 'd', hp: 1e9 } });
  assert.ok(bad);
  assert.equal(bad.sg, undefined);
  assert.equal(bad.sd, undefined);
  assert.equal(bad.hp, 80);
  assert.equal(bad.x, 1);
  const good = cleanMsg({ ...base, sg: encodeGrapple(createGrapple()) });
  assert.equal(good.sg.phase, createGrapple().phase);
  const hit = cleanMsg({ t: 'hit', v: 2, s: 1, l: 0, dmg: 5, w: 'grapple', x: 0, z: 0, ts: 1, dk: 1 });
  assert.equal(hit.dk, 1);
  assert.equal(cleanMsg({ t: 'hit', v: 2, s: 1, l: 0, dmg: 5, w: 'grapple', x: 0, z: 0, ts: 1, dk: 3 }), null);
  assert.equal(cleanSpecial({ t: 'no' }), SKIP);
});
