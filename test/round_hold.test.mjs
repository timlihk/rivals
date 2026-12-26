// The duel's round clock waits for a drone in the air (src/round_hold.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { stepHold, dronesAloft, roundHold, holdMax, ROUND_HOLD_MAX } from '../src/round_hold.js';
import { droneTune } from '../src/drone_rules.js';

const MAX = holdMax(droneTune({}));
const drone = (phase, present = true) => ({ drone: { phase, present } });
const game = (slots, remote = [], round = 1) => ({ round, state: 'live', specials: { slots: new Map(slots), remote: new Map(remote) } });

test('each pilot has 90 s of waiting a round, never more than the battery (one constant; 300 is the old rule)', () => {
  assert.equal(ROUND_HOLD_MAX, 90);
  assert.equal(MAX, 90);
  assert.equal(droneTune({}).drone.batteryMax, 300, 'the flight itself keeps its five minutes');
  assert.equal(holdMax({ drone: { batteryMax: 40 } }), 40);
});

test('no drone: the clock runs and nothing is spent', () => {
  const used = {}, r = stepHold(used, [], 0.1, MAX);
  assert.equal(r.held, false); assert.equal(r.used, used);
});

test('a drone out: the clock waits and that pilot pays, the input is not changed', () => {
  const used = Object.freeze({}), r = stepHold(used, [1], 0.5, MAX);
  assert.equal(r.held, true); assert.deepEqual(r.used, { 1: 0.5 }); assert.deepEqual(used, {});
});

test('one allowance of waiting a round each: after it the flight runs on the clock', () => {
  let used = {};
  for (let i = 0; i < MAX * 10 + 2; i++) used = stepHold(used, [1], 0.1, MAX).used;
  assert.equal(stepHold(used, [1], 0.1, MAX).held, false);
  assert.equal(stepHold(used, [1, 2], 0.1, MAX).held, true, 'the other player still has theirs');
  assert.ok(used[1] >= MAX && used[1] < MAX + 0.3);
});

test('a round is at most its own time plus one allowance, however many fly', () => {
  let used = {}, clock = 90, t = 0;
  while (clock > 0 && t < 5000) { const r = stepHold(used, [1, 2], 0.1, MAX); used = r.used; if (!r.held) clock -= 0.1; t += 0.1; }
  assert.ok(Math.abs(t - (90 + MAX)) < 1, `both flying all the time: ${t.toFixed(1)} s`);
});

test('who is aloft: own drones by their phase, remote ones by their last state', () => {
  const g = game([[1, drone('flying')], [2, drone('idle')], [5, drone('flying', false)]], [[3, { sd: { phase: 'diving', pos: {} } }], [4, { sd: null }]]);
  assert.deepEqual(dronesAloft(g).sort(), [1, 3]);
  assert.deepEqual(dronesAloft({}), []);
});

test('roundHold: waits while live, starts afresh with a new round', () => {
  const g = game([[1, drone('flying')]]);
  assert.equal(roundHold(g, 1), true);
  assert.equal(g._hold.used[1], 1);
  g.round = 2;
  assert.equal(roundHold(g, 1), true);
  assert.equal(g._hold.used[1], 1, 'the new round has its own allowance');
  g.state = 'roundEnd';
  assert.equal(roundHold(g, 1), false);
  g.state = 'live'; g.specials.slots.set(1, drone('idle'));
  assert.equal(roundHold(g, 1), false);
});

// the belt is empty after 73 s of held fire and the battery lasts 300 s
test('a five-minute flight in a 90 s round: the clock waits 90 s, then the round times out while the drone still flies', () => {
  const g = game([[1, drone('flying')]]);
  let clock = 90, t = 0, heldFor = 0;
  while (clock > 0 && t < 400) { const held = roundHold(g, 0.1); if (held) heldFor += 0.1; else clock -= 0.1; t += 0.1; }
  assert.ok(Math.abs(heldFor - ROUND_HOLD_MAX) < 0.3, `the clock stood still for ${heldFor.toFixed(1)} s`);
  assert.ok(Math.abs(t - (90 + ROUND_HOLD_MAX)) < 0.5, `the round ended after ${t.toFixed(1)} s, not 390`);
  assert.ok(t < 300, 'before the battery is out: the drone is still in the air when time is called');
});

test('both pages count the same from the same flights (host and guest agree on the wait)', () => {
  const host = game([[1, drone('flying')]], [[2, { sd: { phase: 'flying', pos: {} } }]]);
  const guest = game([[2, drone('flying')]], [[1, { sd: { phase: 'flying', pos: {} } }]]);
  for (let i = 0; i < 1200; i++) assert.equal(roundHold(host, 0.1), roundHold(guest, 0.1), 'step ' + i);
  assert.deepEqual(host._hold.used, guest._hold.used);
});
