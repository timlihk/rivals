// A solo match on a tablet pauses when the app is sent to the background (src/lobby_net.js _onVisibility), as it
// does on a desktop, so a player coming back finds the pause card instead of a fight already running. Touch turns
// pointer lock off (noLock) for its own reasons; that must not also switch this pause off. ?nolock automation on a
// desktop keeps running as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TeamNetPart } from '../src/lobby_net.js';

function game(extra) {
  globalThis.document = { hidden: true };
  const g = { net: {}, mp: null, paused: false, noLock: false, touchMode: false, state: 'live', pauses: 0,
    _inMatch() { return true; }, pause() { this.pauses++; this.paused = true; }, ...extra };
  TeamNetPart.prototype._onVisibility.call(g);
  return g;
}

test('a tablet solo match pauses when hidden', () => {
  assert.equal(game({ noLock: true, touchMode: true }).pauses, 1);
});
test('a desktop solo match pauses when hidden', () => {
  assert.equal(game({}).pauses, 1);
});
test('?nolock automation on a desktop does not pause', () => {
  assert.equal(game({ noLock: true }).pauses, 0);
});
