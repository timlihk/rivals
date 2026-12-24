// The soldier's weight rules (src/soldier_weight.js): standing stance, catch-up step, stride swing, idle drift.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catchLift, idleShift, settleStep, standWeight, strideSwing } from '../src/soldier_weight.js';
import { BODY, LEGS, SOLDIER } from '../src/soldier_config.js';
import { Locomotion } from '../src/soldier_motion.js';

const DT = 1 / 60;

test('the standing stance comes in at rest, leaves as he moves off, and never applies off the ground', () => {
  let w = 0;
  for (let i = 0; i < 60; i++) w = standWeight(w, 0, true, DT);
  assert.ok(w > 0.99);
  for (let i = 0; i < 60; i++) w = standWeight(w, LEGS.standBelow * 2, true, DT);
  assert.ok(w < 0.01);
  assert.equal(standWeight(0, 0, true, 0), 1, 'a snap update takes the stance at once');
  assert.equal(standWeight(1, 0, false, 0), 0);
  const half = standWeight(0.5, LEGS.standBelow / 2, true, 0);
  assert.ok(Math.abs(half - 0.5) < 1e-12);
  assert.ok(LEGS.stand.lead > 0 && LEGS.stand.trail < 0 && LEGS.stand.width > 0, 'staggered and wider than the bind pose');
  assert.ok(LEGS.stand.lead - LEGS.stand.trail < LEGS.maxStretch, 'a planted foot is never torn loose by the stance alone');
});

test('a foot catching up is lifted in proportion to the gap, up to a cap, and is down when it arrives', () => {
  assert.equal(catchLift(0, 0), 0);
  assert.ok(catchLift(0.1, 0) > 0.03 && catchLift(0.1, 0) <= 0.1);
  assert.ok(Math.abs(catchLift(0.06, 0.08) - catchLift(0.1, 0)) < 1e-12);
  assert.equal(catchLift(3, 0), LEGS.catchLiftMax);
});

test('the shoulders swing once a stride, the weapon bobs twice, and both vanish at rest', () => {
  const o = { twist: 0, bob: 0, gun: 0 };
  strideSwing(0, 1, o);
  assert.ok(Math.abs(o.twist - BODY.strideTwist) < 1e-12 && Math.abs(o.bob) < 1e-12);
  const left = o.twist;
  strideSwing(0.5, 1, o);
  assert.ok(Math.abs(o.twist + left) < 1e-12, 'the other foot swings the other shoulder');
  strideSwing(0.125, 1, o);
  assert.ok(Math.abs(o.bob - BODY.strideBob) < 1e-12);
  assert.ok(Math.abs(o.gun - o.twist * BODY.strideGun) < 1e-12 && BODY.strideGun < 1, 'the muzzle follows only part of it');
  strideSwing(0.3, 0, o);
  assert.ok(o.twist === 0 && o.bob === 0 && o.gun === 0);
});

test('idle drift stays within its amplitude and stops with the stance', () => {
  for (let t = 0; t < 30; t += 0.37) assert.ok(Math.abs(idleShift(t, 1)) <= BODY.idleShift + 1e-12);
  assert.equal(idleShift(3, 0), 0);
});

test('landing brings the legs down faster than a jump lifts them', () => {
  assert.ok(SOLDIER.landRate > SOLDIER.airRate * 2);
});

test('moving off from rest starts the stride with the lead foot down', () => {
  const clip = (name) => ({ name, duration: 1, tracks: [] });
  const l = new Locomotion({ traverse() {} }, [clip('Idle'), clip('Walk'), clip('Run'), clip('Sprint')]);
  l.phase = 0.7;
  l.update(DT, 0, -3, 0, true, 1);
  assert.ok(l.phase > 0.1 && l.phase < 0.25, 'phase ' + l.phase);
  const p = l.phase;
  l.update(DT, 0, -3, 0, true, 1);
  assert.ok(l.phase > p, 'and then runs on');
});

test('a stopped man steps into his stance one boot at a time', () => {
  const far = LEGS.settle.gap + 0.03;
  assert.equal(settleStep(1, far, true), true);
  assert.equal(settleStep(1, far, false), false, 'never while the other boot is in the air');
  assert.equal(settleStep(LEGS.settle.stance - 0.1, far, true), false, 'not before the stance has come in');
  assert.equal(settleStep(1, LEGS.settle.gap * 0.5, true), false, 'a boot near its place stays');
  // the stance's own offsets are far enough to ask for the step, and within a planted foot's reach
  assert.ok(LEGS.stand.lead > LEGS.settle.gap && -LEGS.stand.trail > LEGS.settle.gap);
  assert.ok(LEGS.stand.lead < LEGS.maxStretch);
});
