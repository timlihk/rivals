// Adaptive bot difficulty between team matches (src/adapt_diff.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAM } from '../src/config_team.js';
import { humansSide, oneSided, nextStreak, adaptOffer, stepDiff, NO_STREAK } from '../src/adapt_diff.js';

const H = (team) => ({ team, bot: 0 }), B = (team) => ({ team, bot: 1 });

test('humansSide: all humans on one side and only bots on the other', () => {
  assert.equal(humansSide([H(0), H(0), B(0), B(1), B(1)]), 0);
  assert.equal(humansSide([H(1), B(0)]), 1);
  assert.equal(humansSide([H(0), H(1), B(0), B(1)]), -1, 'mixed teams: no humans side');
  assert.equal(humansSide([H(0), H(0)]), -1, 'nobody to fight');
  assert.equal(humansSide([B(0), B(1)]), -1, 'no humans');
  assert.equal(humansSide(null), -1);
});

test('oneSided: more than 2:1 kills either way, with enough kills', () => {
  assert.equal(TEAM.adaptRatio, 2);
  assert.equal(oneSided([10, 4], 0), 1, '10:4 humans won big');
  assert.equal(oneSided([10, 5], 0), 0, 'exactly 2:1 is not more than 2:1');
  assert.equal(oneSided([3, 10], 0), -1, 'humans lost big');
  assert.equal(oneSided([10, 3], 1), -1, 'humans on red lost big');
  assert.equal(oneSided([2, 0], 0), 0, 'too few kills to judge');
  assert.equal(oneSided([2, 0], 0, 2), 1, 'a kill limit below the minimum is enough (short test matches)');
  assert.equal(oneSided([0, 0], 0, 1), 0);
  assert.equal(oneSided([9, 1], -1), 0, 'no humans side');
});

test('nextStreak counts the same direction in a row and resets otherwise', () => {
  let s = nextStreak(NO_STREAK, -1);
  assert.deepEqual(s, { dir: -1, n: 1 });
  s = nextStreak(s, -1);
  assert.deepEqual(s, { dir: -1, n: 2 });
  assert.deepEqual(nextStreak(s, 1), { dir: 1, n: 1 }, 'the other way starts over');
  assert.deepEqual(nextStreak(s, 0), NO_STREAK, 'a close match resets');
  assert.deepEqual(nextStreak(undefined, 1), { dir: 1, n: 1 });
});

test('adaptOffer: after two in a row, one level, within the existing levels', () => {
  assert.equal(adaptOffer({ dir: -1, n: 1 }, 'normal'), null, 'one match is not enough');
  assert.deepEqual(adaptOffer({ dir: -1, n: 2 }, 'normal'), { dir: 'easier', from: 'normal', to: 'easy' });
  assert.deepEqual(adaptOffer({ dir: 1, n: 3 }, 'normal'), { dir: 'harder', from: 'normal', to: 'hard' });
  assert.equal(adaptOffer({ dir: -1, n: 2 }, 'easy'), null, 'no level below Rookie');
  assert.equal(adaptOffer({ dir: 1, n: 2 }, 'hard'), null, 'no level above Elite');
  assert.equal(stepDiff('bogus', 1), null);
});
