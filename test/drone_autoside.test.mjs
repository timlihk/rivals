// Drone lost: the sidearm comes up by itself and the controller returns when the drone is ready.
import test from 'node:test';
import assert from 'node:assert/strict';
import { autoSide, DRONE_AUTOSIDE, DRONE_AUTOSIDE_MIN } from '../src/drone_autoside.js';
import { DRONE_TUNES } from '../src/config_drone_sortie.js';

const base = { was: 'idle', phase: 'idle', cooldown: 0, canLaunch: true, current: 'drone', pending: null, side: 'revolver', shots: 0, busy: false };
const S = DRONE_TUNES.sortie.drone, C = DRONE_TUNES.classic.drone;

test('it is on, and every loss of a sortie drone is a wait worth a weapon change', () => {
  assert.equal(DRONE_AUTOSIDE, true);
  for (const wait of [S.destroyCooldown, S.batteryCooldown, S.rearmCooldown, S.recallCooldown, C.destroyCooldown, C.batteryCooldown]) assert.ok(wait > DRONE_AUTOSIDE_MIN, wait + ' s');
  assert.ok(C.recallCooldown <= DRONE_AUTOSIDE_MIN, "the classic drone's 1.5 s recall is not");
});

test('shot down, battery out or a long rearm: the sidearm comes up; a short wait leaves the controller', () => {
  const r = autoSide(null, { ...base, was: 'flying', cooldown: 8 });
  assert.deepEqual(r, { st: { st: 'on', shots: 0 }, select: 'revolver' });
  assert.equal(autoSide(null, { ...base, was: 'diving', cooldown: 8 }).select, 'revolver');
  assert.equal(autoSide(null, { ...base, was: 'flying', cooldown: 1.5 }).select, null);
  assert.equal(autoSide(null, { ...base, was: 'flying', cooldown: 0, canLaunch: false }).select, 'revolver', 'the last drone is gone');
  assert.equal(autoSide(null, { ...base, cooldown: 8 }).select, null, 'nothing was flying');
  assert.equal(autoSide(null, { ...base, was: 'flying', cooldown: 8, current: 'revolver' }).select, null, 'not holding the controller');
});

test('the controller comes back when the drone is ready, to a player who left the sidearm alone', () => {
  const on = autoSide(null, { ...base, was: 'flying', cooldown: 8, shots: 4 }).st;
  const side = { ...base, current: 'drone', pending: 'revolver', shots: 4 };
  assert.deepEqual(autoSide(on, { ...side, cooldown: 7.9 }), { st: on, select: null }, 'while it comes up');
  const held = { ...side, current: 'revolver', pending: null };
  assert.equal(autoSide(on, { ...held, cooldown: 3 }).select, null);
  assert.deepEqual(autoSide(on, { ...held, cooldown: 0 }), { st: { st: 'off', shots: 0 }, select: 'drone' });
  assert.equal(autoSide(on, { ...held, cooldown: 0, busy: true }).select, null, 'not out of an aiming hand');
  assert.equal(autoSide(on, { ...held, cooldown: 0, canLaunch: false }).select, null, 'no drone left: the sidearm stays');
});

test('a player who fires the sidearm or picks another weapon keeps what they hold', () => {
  const on = autoSide(null, { ...base, was: 'flying', cooldown: 8, shots: 4 }).st;
  const fired = autoSide(on, { ...base, current: 'revolver', cooldown: 5, shots: 5 });
  assert.equal(fired.st.st, 'off');
  assert.equal(autoSide(fired.st, { ...base, current: 'revolver', cooldown: 0, shots: 5 }).select, null);
  assert.equal(autoSide(on, { ...base, current: 'revolver', pending: 'knife', cooldown: 5, shots: 4 }).st.st, 'off');
  assert.equal(autoSide(on, { ...base, current: 'drone', cooldown: 0, shots: 4 }).st.st, 'off', 'a new life starts with the controller');
});

test('one constant switches it off', () => {
  assert.deepEqual(autoSide(null, { ...base, was: 'flying', cooldown: 8 }, false), { st: { st: 'off', shots: 0 }, select: null });
});
