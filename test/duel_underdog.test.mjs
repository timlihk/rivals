// The duel's underdog shield (src/duel_underdog.js): whoever trails by two rounds or more takes less damage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../src/config.js';
import { underdogTaken, underdogOf, underdogLine } from '../src/duel_underdog.js';

const U = { from: 2, taken: [0.8, 0.65, 0.55] };

test('nobody is shielded while the score is level or one apart', () => {
  for (const d of [-3, -1, 0, 1]) assert.equal(underdogTaken(d, U), 1);
});

test('the shield grows with the gap and stops at its last step', () => {
  assert.equal(underdogTaken(2, U), 0.8);
  assert.equal(underdogTaken(3, U), 0.65);
  assert.equal(underdogTaken(4, U), 0.55);
  assert.equal(underdogTaken(9, U), 0.55);
});

test('an empty table or a missing rule switches it off', () => {
  assert.equal(underdogTaken(4, { from: 2, taken: [] }), 1);
  assert.equal(underdogTaken(4, null), 1);
  assert.equal(underdogTaken(NaN, U), 1);
});

test('a step that is not a share between 0 and 1 is ignored', () => {
  assert.equal(underdogTaken(2, { from: 2, taken: [0] }), 1);
  assert.equal(underdogTaken(2, { from: 2, taken: [1.4] }), 1);
});

const game = (o) => ({ mode: 'duel', score: [0, 0], matchRules: null, ...o });

test('only the side behind in a standard duel is shielded', () => {
  assert.deepEqual(underdogOf(game({ score: [0, 2] }), U), { me: 0.8, foe: 1 });
  assert.deepEqual(underdogOf(game({ score: [4, 1], mp: { role: 'guest' } }), U), { me: 1, foe: 0.65 });
  assert.deepEqual(underdogOf(game({ score: [2, 2] }), U), { me: 1, foe: 1 });
});

test('no shield outside a duel or under the realistic rules', () => {
  assert.deepEqual(underdogOf(game({ mode: 'tdm', score: [0, 4] }), U), { me: 1, foe: 1 });
  assert.deepEqual(underdogOf(game({ score: [0, 4], matchRules: { id: 'realistic' } }), U), { me: 1, foe: 1 });
  assert.deepEqual(underdogOf(null, U), { me: 1, foe: 1 });
});

test('against the computer only the person is shielded', () => {
  assert.deepEqual(underdogOf(game({ score: [3, 0] }), U), { me: 1, foe: 1 });
  assert.deepEqual(underdogOf(game({ score: [3, 0], mp: { role: 'host' } }), U), { me: 1, foe: 0.65 });
});

test('the round intro names the shield and its size', () => {
  const t = (k, v) => k + ':' + JSON.stringify(v || {});
  assert.equal(underdogLine({ me: 1, foe: 1 }, t), '');
  assert.equal(underdogLine({ me: 0.8, foe: 1 }, t), 'duel.shieldYou:{"n":20}');
  assert.equal(underdogLine({ me: 1, foe: 0.65 }, t), 'duel.shieldFoe:{"n":35}');
});

test('the shipped rule is two rounds behind and never more than half', () => {
  assert.equal(RULES.underdog.from, 2);
  assert.ok(RULES.underdog.taken.every((v, i, a) => v >= 0.5 && v < 1 && (i === 0 || v <= a[i - 1])));
});
