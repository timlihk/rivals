import test from 'node:test';
import assert from 'node:assert/strict';
import { ChillState, chillDuration } from '../src/chill_math.js';
import { LockState, onTarget, steer, angleBetween } from '../src/homing_math.js';
import { arcSnap, jaggedBolt, discDamage, reflect } from '../src/beam_math.js';
import { WEAPONS, CHILL, LOCK, PRIMARIES, BOT_KITS, WEAPON_CATS } from '../src/config.js';

const run = (s, secs, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) s.update(dt); };

test('chill stacks to a cap that never fully freezes and is gone within a few seconds', () => {
  const c = new ChillState(CHILL);
  for (let i = 0; i < 20; i++) c.hit();
  assert.equal(c.chill, CHILL.cap);
  assert.ok(c.moveMul() >= 0.4, 'keeps at least 40% of movement speed: ' + c.moveMul());
  assert.ok(c.turnMul() >= 0.55, 'keeps at least 55% of turn speed: ' + c.turnMul());
  assert.ok(chillDuration(CHILL) <= 3, 'wears off within 3 s of the last hit');
  run(c, CHILL.hold * 0.9);
  assert.equal(c.chill, CHILL.cap, 'held briefly after a hit');
  run(c, chillDuration(CHILL) + 0.1);
  assert.equal(c.chill, 0);
  assert.equal(c.moveMul(), 1);
  assert.equal(c.active, false);
});

test('one chill hit is mild', () => {
  const c = new ChillState(CHILL);
  c.hit();
  assert.ok(c.moveMul() > 0.75 && c.moveMul() < 1);
});

test('lock-on needs the aim held on target for the lock time and drains off target', () => {
  const l = new LockState(LOCK);
  let t = 0;
  while (!l.locked && t < 5) { l.update(1 / 60, true); t += 1 / 60; }
  assert.ok(Math.abs(t - LOCK.time) < 0.05, 'locks after LOCK.time, got ' + t.toFixed(3));
  l.update(0.2, false);
  assert.equal(l.locked, false);
  assert.ok(l.locking);
  const slow = new LockState(LOCK);
  slow.update(LOCK.time, true, 1.4);
  assert.equal(slow.locked, false, 'the AI time multiplier makes it slower');
});

test('aim cone test respects cone and range', () => {
  assert.equal(onTarget(0, 0, -1, 0, 0, -20, 5, 70), true);
  assert.equal(onTarget(0, 0, -1, 0, 3, -20, 5, 70), false, '8.5 deg off is outside a 5 deg cone');
  assert.equal(onTarget(0, 0, -1, 0, 0, -80, 5, 70), false, 'out of range');
});

test('homing steer turns at most maxTurn and keeps speed', () => {
  const v = { x: 0, y: 0, z: -20 };
  const turned = steer(v, 20, 0, 0, 0.1);
  assert.ok(Math.abs(turned - 0.1) < 1e-9);
  assert.ok(Math.abs(Math.hypot(v.x, v.y, v.z) - 20) < 1e-9);
  assert.ok(Math.abs(angleBetween(v.x, v.y, v.z, 0, 0, -1) - 0.1) < 1e-9);
  assert.ok(v.x > 0, 'turned towards +x');
  const w = { x: 0, y: 0, z: -20 };
  steer(w, 0.01, 0, -1, 0.5);
  assert.ok(Math.abs(angleBetween(w.x, w.y, w.z, 0.01, 0, -1)) < 1e-9, 'small corrections snap onto the target');
});

test('a homing rocket at full turn cannot reverse inside a short dodge: its turn radius is several metres', () => {
  const H = WEAPONS.homing, radius = H.speed / H.turn;
  assert.ok(radius > 8, 'turn radius ' + radius.toFixed(1) + ' m');
  assert.ok(H.speed < WEAPONS.bazooka.speed / 1.5, 'clearly slower than the bazooka rocket');
});

test('the arc snaps to the nearest clear point in its cone and range, never through walls', () => {
  const A = WEAPONS.tesla.arc, o = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: -1 };
  const pts = [{ x: 0.5, y: 0, z: -10 }, { x: 0, y: 0.2, z: -6 }, { x: 0, y: 0, z: -30 }];
  assert.deepEqual(arcSnap(o, d, pts, A, null), { i: 1, t: 6 });
  assert.equal(arcSnap(o, d, [pts[2]], A, null), null, 'beyond range');
  assert.equal(arcSnap(o, d, pts, A, () => false), null, 'all blocked');
  assert.equal(arcSnap(o, d, [{ x: 4, y: 0, z: -6 }], A, null), null, 'outside the cone');
});

test('the lightning reaches further but hurts less per second than the flamethrower and has no falloff', () => {
  const T = WEAPONS.tesla, F = WEAPONS.flamer;
  assert.ok(T.arc.range > F.flame.range);
  assert.ok(T.dmg / T.interval < F.dmg / F.interval);
  assert.ok(T.falloffStart >= T.arc.range);
});

test('jagged bolt starts and ends exactly on its endpoints', () => {
  const pts = jaggedBolt({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -10 }, 8, 0.4, () => 0.99);
  assert.equal(pts.length, 27);
  assert.deepEqual(pts.slice(0, 3), [0, 0, 0]);
  assert.ok(Math.abs(pts[24]) < 1e-9 && Math.abs(pts[26] + 10) < 1e-9);
  assert.ok(Math.abs(pts[12]) > 0.3, 'middle point pushed sideways');
});

test('disc damage drops per bounce and it mirrors off walls', () => {
  const D = WEAPONS.disc;
  assert.equal(discDamage(D, 0), D.dmg);
  assert.ok(discDamage(D, D.bounces) < D.dmg && discDamage(D, D.bounces) > D.dmg * 0.5);
  const v = { x: 3, y: 0, z: -4 };
  assert.equal(reflect(v, 0, 0, 1), true);
  assert.deepEqual(v, { x: 3, y: 0, z: 4 });
  assert.equal(reflect(v, 0, 0, 1), false, 'already moving away');
});

test('explosive weapons keep self-damage', () => {
  for (const id of ['bazooka', 'gl', 'sticky', 'homing']) assert.ok(WEAPONS[id].selfMul >= 0.4, id);
});

test('every primary has a menu group and every kit weapon is a primary', () => {
  const cats = WEAPON_CATS.map((c) => c[0]);
  assert.equal(PRIMARIES.filter(id => WEAPONS[id].cat === 'service').length, 7);
  for (const id of PRIMARIES) assert.ok(cats.includes(WEAPONS[id].cat), id + ' cat ' + WEAPONS[id].cat);
  for (const slot of Object.values(BOT_KITS)) for (const id of slot) assert.ok(PRIMARIES.includes(id), id);
});
