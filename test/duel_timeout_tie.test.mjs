// Duel time-out verdict: the host compares its own health with the guest's, and the guest's reaches it as the
// whole number its HUD shows (src/net_states.js fillState -> displayHp). Both sides must be compared the same
// way, or a true tie (60.5 each) is handed to the guest. Drives the real fillState and the real _roundClock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DuelPart } from '../src/mode_duel.js';
import { fillState } from '../src/net_states.js';

// the state message the guest sends for its own player: the only health the host ever sees
function guestState(hp) {
  const g = {
    mode: 'duel', round: 2, tdm: null, time: 0,
    player: { body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true }, yaw: 0, pitch: 0, hp, alive: true, life: 1 },
    arsenal: { current: 'ar', states: {}, spin: { spin: 0 }, flameT: 0, ads: 0, arcT: 0 },
    gadgets: { lock: { locking: false, locked: false } },
    netSync: { pingField: () => undefined },
  };
  return fillState(g, {});
}

// the host's clock runs out with its own exact health and the guest's health as it arrived on the wire
function hostAtTimeout(myHp, theirHp) {
  const ends = [], sent = [];
  const g = Object.assign(Object.create(DuelPart.prototype), {
    mode: 'duel', state: 'live', roundTime: 0.01, round: 2, mp: { role: 'host' },
    player: { hp: myHp }, bot: { hp: theirHp },
    net: { send: (m) => sent.push(m) }, endRound: (w) => ends.push(w),
  });
  g._roundClock(0.1);
  return { ends, sent };
}

test('the guest sends the health its HUD shows (60.5 goes out as 61)', () => {
  assert.equal(guestState(60.5).hp, 61);
  assert.equal(guestState(0.4).hp, 1, 'a living player below 1 HP still shows 1');
  assert.equal(guestState(-3).hp, 0);
});

test('a tie on health at time-out is a draw, not a win for the side whose health was rounded up', () => {
  const onWire = guestState(60.5).hp;
  const { ends, sent } = hostAtTimeout(60.5, onWire);
  assert.deepEqual(ends, ['draw']);
  assert.equal(sent[0].w, 'draw');
  assert.equal(sent[0].timeout, true);
});

test('the comparison is symmetric in both directions', () => {
  // the host holds the fraction this time, the guest the whole number
  assert.deepEqual(hostAtTimeout(60.5, guestState(61).hp).ends, ['draw']);
  // and a real difference still decides the round, the same way round for round
  assert.deepEqual(hostAtTimeout(62.2, guestState(61).hp).ends, ['player']);
  assert.deepEqual(hostAtTimeout(60.5, guestState(62).hp).ends, ['bot']);
  assert.equal(hostAtTimeout(60.5, guestState(62).hp).sent[0].w, 'guest');
  // two fractions that show the same number are a tie (both sides show 61)
  assert.deepEqual(hostAtTimeout(60.2, guestState(60.9).hp).ends, ['draw']);
});
