// A tablet turned to portrait during a solo match (src/touch_rotate.js): the "rotate" notice covers the game, so the
// match pauses behind it instead of letting the bot shoot a player who cannot see. Online play cannot pause.
import test from 'node:test';
import assert from 'node:assert/strict';
import { portraitPause } from '../src/touch_rotate.js';

const game = (extra) => ({ touchMode: true, mp: null, paused: false, state: 'live', pauses: 0,
  _inMatch() { return this.state === 'live' || this.state === 'countdown' || this.state === 'roundEnd'; },
  pause() { this.pauses++; this.paused = true; }, ...extra });

test('portrait in a solo touch match pauses', () => {
  const g = game();
  portraitPause(g, 820, 1180);
  assert.equal(g.pauses, 1);
});
test('landscape, the menu, online play, a desktop and an already paused game do not', () => {
  for (const [g, w, h] of [[game(), 1180, 820], [game({ state: 'menu' }), 820, 1180], [game({ mp: { role: 'host' } }), 820, 1180],
    [game({ touchMode: false }), 820, 1180], [game({ paused: true }), 820, 1180]]) {
    portraitPause(g, w, h);
    assert.equal(g.pauses, 0);
  }
});
