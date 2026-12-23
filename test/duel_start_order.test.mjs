// Duel start order (owner's report of 2026-12-18): a round begun behind the loading overlay keeps its intro ("Round
// 1", the banner) until the overlay has gone; between rounds the intro plays at once as before. The 3-2-1 itself is
// unchanged (RULES.countdown, main.js update).
import test from 'node:test';
import assert from 'node:assert/strict';

const { DuelPart } = await import('../src/mode_duel.js');
const { RULES } = await import('../src/config.js');

const S = [[0, 0, 0]];
function duelGame({ deploying }) {
  const seq = [];
  const g = Object.assign(Object.create(DuelPart.prototype), {
    deploying, mp: null, round: 0, score: [0, 0], winsNeeded: 3, settings: { difficulty: 'normal' },
    map: { spawnsA: S, spawnsB: S, yawA: 0, yawB: Math.PI, roundTime: 90 }, physics: null,
    player: { reset() {}, frozen: false }, bot: { reset() {} },
    netSync: { reset() {} }, arsenal: { reset() {} }, input: { resetToggles() {} }, fx: { reset() {} }, ballistics: { reset() {} },
    destruct: { reset() {} }, trails: { reset() {} }, seek: { reset() {} }, _clearGrenades() {}, _clearProjectiles() {},
    hud: { hideBanner() { seq.push(['hideBanner']); }, banner(t, s) { seq.push(['banner', t, s]); } },
    audio: { say(t) { seq.push(['say', t]); } },
  });
  return { g, seq };
}

test('a round begun behind the overlay holds its intro; the countdown state is set and the clock untouched', () => {
  const { g, seq } = duelGame({ deploying: true });
  g.nextRound();
  assert.equal(g.state, 'countdown');
  assert.equal(g.countT, RULES.countdown + 0.7, 'the duel countdown length is unchanged');
  assert.equal(g.player.frozen, true);
  assert.deepEqual(seq.filter((e) => e[0] !== 'hideBanner'), [], 'no banner or "Round 1" behind the overlay');
  g.deploying = false;
  g._releaseRoundIntro();
  assert.deepEqual(seq.filter((e) => e[0] !== 'hideBanner'), [['banner', 'ROUND 1', 'FIRST TO 3'], ['say', 'Round 1']]);
  g._releaseRoundIntro();
  assert.equal(seq.filter((e) => e[0] === 'say').length, 1, 'played once');
});

test('the held intro is dropped when the start never reaches its countdown (left for the menu)', () => {
  const { g, seq } = duelGame({ deploying: true });
  g.nextRound();
  g.deploying = false;
  g.state = 'menu';
  g._releaseRoundIntro();
  assert.deepEqual(seq.filter((e) => e[0] === 'say'), []);
});

test('between rounds (no overlay) the intro plays at once, as before', () => {
  const { g, seq } = duelGame({ deploying: false });
  g.round = 1;
  g.nextRound();
  assert.deepEqual(seq.filter((e) => e[0] !== 'hideBanner'), [['banner', 'ROUND 2', 'FIRST TO 3'], ['say', 'Round 2']]);
  assert.equal(g._roundIntro, null);
});

test('the release does nothing while the overlay is still up', () => {
  const { g, seq } = duelGame({ deploying: true });
  g.nextRound();
  g._releaseRoundIntro();
  assert.deepEqual(seq.filter((e) => e[0] === 'say'), []);
});
