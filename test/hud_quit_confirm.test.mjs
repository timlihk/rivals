// "Quit to menu" asks once more in a running solo match (src/hud_quit_confirm.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { quitNeedsConfirm, quitStep, QUIT_CONFIRM_SECS } from '../src/hud_quit_confirm.js';

test('B7: a running solo match asks before it is left; a second press inside three seconds leaves', () => {
  const solo = { mode: 'duel', state: 'live', net: { room: null } };
  assert.equal(quitNeedsConfirm(solo), true);
  assert.equal(quitNeedsConfirm({ ...solo, state: 'countdown' }), true);
  assert.equal(quitNeedsConfirm({ ...solo, state: 'matchEnd' }), false, 'the match is over: nothing to lose');
  assert.equal(quitNeedsConfirm({ ...solo, net: { room: 'ABCD' } }), false, 'an online duel leaves as before');
  assert.equal(quitNeedsConfirm({ ...solo, mode: 'tdm' }), false);
  const first = quitStep(null, 100, true);
  assert.deepEqual(first, { go: false, armedAt: 100 });
  assert.deepEqual(quitStep(first.armedAt, 100 + QUIT_CONFIRM_SECS - 0.1, true), { go: true, armedAt: null });
  assert.deepEqual(quitStep(first.armedAt, 100 + QUIT_CONFIRM_SECS + 0.5, true), { go: false, armedAt: 100 + QUIT_CONFIRM_SECS + 0.5 }, 'too late: it asks again');
  assert.deepEqual(quitStep(null, 5, false), { go: true, armedAt: null });
});
