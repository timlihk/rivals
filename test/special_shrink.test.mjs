// Shrink ray reducer (src/special_shrink.js): meter, grow-back, immunity, multipliers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHRINK } from '../src/config_specials.js';
import { SHRINK_BOUNDS, createShrink, shrinkFactors, shrinkStep } from '../src/special_shrink.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);

function walkFinite(value, path = 'root') {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} is not finite`);
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const k of Object.keys(value)) walkFinite(value[k], `${path}.${k}`);
}

function freezeDeep(o) {
  if (!o || typeof o !== 'object' || Object.isFrozen(o)) return o;
  for (const k of Object.keys(o)) freezeDeep(o[k]);
  return Object.freeze(o);
}

function inBounds(f) {
  assert.ok(f.scale >= SHRINK_BOUNDS.scale[0] && f.scale <= SHRINK_BOUNDS.scale[1]);
  assert.ok(f.speed >= SHRINK_BOUNDS.speed[0] && f.speed <= SHRINK_BOUNDS.speed[1]);
  assert.ok(f.dmg >= SHRINK_BOUNDS.dmg[0] && f.dmg <= SHRINK_BOUNDS.dmg[1]);
  assert.ok(f.pitch >= SHRINK_BOUNDS.pitch[0] && f.pitch <= SHRINK_BOUNDS.pitch[1]);
  assert.ok(f.jump >= SHRINK_BOUNDS.jump[0] && f.jump <= SHRINK_BOUNDS.jump[1]);
  assert.ok(f.k >= 0 && f.k <= 1);
  assert.ok(f.hitbox === f.scale && f.eye === f.scale && f.capsule === f.scale);
}

test('the meter fills, waits, then decays, and a full meter shrinks once', () => {
  let s = shrinkStep(createShrink(), { beam: true }, 0.4);
  assert.equal(s.phase, 'normal');
  close(s.meter, 0.4, 1e-9);
  s = shrinkStep(s, { beam: false }, SHRINK.decayDelay);
  close(s.meter, 0.4, 1e-9);
  s = shrinkStep(s, { beam: false }, 0.5);
  close(s.meter, 0.4 - SHRINK.decayRate * 0.5, 1e-9);
  s = shrinkStep(createShrink(), { beam: true }, SHRINK.exposeTime);
  assert.equal(s.phase, 'small');
  assert.equal(s.meter, 1);
  close(s.scale, SHRINK.scale, 1e-9);
  close(s.timeLeft, SHRINK.duration, 1e-9);
  assert.ok(s.events.some((e) => e.type === 'shrink'));
  assert.equal(s.factors.canDrone, false);
  assert.equal(s.factors.canGrapple, false);
  inBounds(s.factors);
  const held = shrinkStep(s, { beam: true }, 1);
  close(held.timeLeft, SHRINK.duration - 1, 1e-9);
  assert.ok(!held.events.some((e) => e.type === 'shrink'));
});

test('growth waits for room, then a free spot, and a blocked wait can nudge', () => {
  let room = false;
  let s = shrinkStep(createShrink(), { beam: true, roomToGrow: () => room }, SHRINK.exposeTime);
  s = shrinkStep(s, { beam: true, roomToGrow: () => room }, SHRINK.duration);
  assert.equal(s.phase, 'blocked');
  close(s.scale, SHRINK.scale, 1e-6);
  assert.ok(!s.events.some((e) => e.type === 'grow'));
  s = shrinkStep(s, { roomToGrow: () => false }, SHRINK.retryEvery * 0.5);
  assert.equal(s.phase, 'blocked');
  room = true;
  s = shrinkStep(s, { roomToGrow: () => true }, SHRINK.retryEvery);
  assert.equal(s.phase, 'growing');
  s = shrinkStep(s, { roomToGrow: () => true }, SHRINK.growTime);
  assert.equal(s.phase, 'immune');
  close(s.scale, 1, 1e-9);
  assert.equal(s.meter, 0);
  close(s.immuneLeft, SHRINK.immunity, 1e-9);
  assert.ok(s.events.some((e) => e.type === 'grow'));

  let blocked = shrinkStep(createShrink(), { beam: true, roomToGrow: () => false }, SHRINK.exposeTime);
  blocked = shrinkStep(blocked, { roomToGrow: () => false }, SHRINK.duration);
  assert.equal(blocked.phase, 'blocked');
  const nudged = shrinkStep(blocked, {
    roomToGrow: () => ({ ok: false, spot: { x: 3, y: 1, z: -2 } }),
  }, SHRINK.blockCap);
  assert.ok(nudged.events.some((e) => e.type === 'nudge'));
  assert.ok(nudged.nudge);
  close(nudged.nudge.x, 3, 1e-9);
  close(nudged.nudge.z, -2, 1e-9);
  // a step as long as the wait also finishes the grow interpolation
  assert.equal(nudged.phase, 'immune');
  assert.ok(nudged.events.some((e) => e.type === 'grow'));
});

test('a thrown room check blocks growth, and nudges stop after the cap', () => {
  let s = shrinkStep(createShrink(), { beam: true }, SHRINK.exposeTime);
  s = shrinkStep(s, { roomToGrow: () => { throw new Error('no mesh'); } }, SHRINK.duration);
  assert.equal(s.phase, 'blocked');
  let waits = s;
  for (let i = 0; i < SHRINK.maxNudges; i++) {
    waits = shrinkStep(waits, { roomToGrow: () => ({ ok: false }) }, SHRINK.blockCap);
    assert.equal(waits.phase, 'blocked');
    assert.ok(!waits.events.some((e) => e.type === 'nudge'));
  }
  const stuck = shrinkStep(waits, {
    roomToGrow: () => ({ ok: false, spot: { x: 1, y: 1, z: 1 } }),
  }, SHRINK.blockCap);
  assert.equal(stuck.phase, 'blocked');
  assert.equal(stuck.nudge, null);
});

test('immunity ignores the beam, then a later beam can shrink again', () => {
  let s = shrinkStep(createShrink(), { beam: true, roomToGrow: () => true }, SHRINK.exposeTime);
  s = shrinkStep(s, { roomToGrow: () => true }, SHRINK.duration + SHRINK.growTime);
  assert.equal(s.phase, 'immune');
  s = shrinkStep(s, { beam: true }, SHRINK.immunity * 0.5);
  assert.equal(s.phase, 'immune');
  assert.equal(s.meter, 0);
  close(s.immuneLeft, SHRINK.immunity * 0.5, 1e-6);
  // finish the window with the beam off, so this frame does not fill the meter
  s = shrinkStep(s, { beam: false }, SHRINK.immunity * 0.5);
  assert.equal(s.phase, 'normal');
  assert.equal(s.meter, 0);
  s = shrinkStep(s, { beam: true }, SHRINK.exposeTime);
  assert.equal(s.phase, 'small');
  assert.ok(s.events.some((e) => e.type === 'shrink'));
});

test('team-mates and the shooter are never shrunk', () => {
  for (const input of [{ ally: true }, { friendly: true }, { self: true }]) {
    const s = shrinkStep(createShrink(), { beam: true, ...input }, 5);
    assert.equal(s.phase, 'normal');
    assert.equal(s.meter, 0);
    assert.equal(s.scale, 1);
    assert.equal(s.events.length, 0);
  }
});

test('multipliers stay inside their bounds, including a healed corrupt scale', () => {
  assert.throws(() => shrinkFactors(NaN), TypeError);
  assert.throws(() => shrinkFactors(Infinity), TypeError);
  for (const scale of [0, SHRINK.minScale, 0.5, 0.75, 1, 5]) {
    const f = shrinkFactors(scale);
    inBounds(f);
    walkFinite(f);
  }
  const half = shrinkFactors(0.5);
  assert.equal(half.canDrone, false);
  assert.equal(half.canGrapple, false);
  close(half.speed, SHRINK.speedMul, 1e-9);
  close(half.dmg, SHRINK.dmgMul, 1e-9);
  close(half.pitch, SHRINK.pitchMul, 1e-9);
  const edge = shrinkFactors(0.75);
  assert.equal(edge.k, 0.5);
  assert.equal(edge.canDrone, true);
  const full = shrinkFactors(1);
  close(full.speed, 1, 1e-9);
  close(full.pitch, 1, 1e-9);
  assert.equal(full.canGrapple, true);
  const healed = shrinkStep({ phase: 'small', scale: NaN, meter: NaN, timeLeft: 4 }, { beam: false }, 0.1);
  assert.ok(Number.isFinite(healed.scale));
  inBounds(healed.factors);
  close(healed.timeLeft, 3.9, 1e-9);
});

test('the reducer does not mutate its arguments', () => {
  const state = freezeDeep(createShrink());
  let open = false;
  const input = freezeDeep({ beam: true, roomToGrow: () => open });
  const before = JSON.stringify(state);
  const out = shrinkStep(state, input, 0.25);
  assert.equal(JSON.stringify(state), before);
  assert.notEqual(out, state);
  assert.equal(out.phase, 'normal');
  walkFinite(out);
  assert.throws(() => shrinkStep(createShrink(), { beam: true }, -0.1), RangeError);
  assert.throws(() => shrinkStep(createShrink(), 1, 0.1), TypeError);
  // a missing room callback means there is room, so a forgotten wire cannot trap anyone
  let s = shrinkStep(createShrink(), { beam: true }, SHRINK.exposeTime);
  s = shrinkStep({ ...s, timeLeft: 0.02 }, {}, 0.05);
  assert.equal(s.phase, 'growing');
  assert.ok(s.scale < 1);
});
