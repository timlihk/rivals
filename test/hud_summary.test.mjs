// Summary maths: accuracy, medal chips, MVP ties, and the top three.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accuracyRatio, formatAccuracy, formatMetres, pickMvp, topThree, medalChips, buildSummary,
} from '../src/hud_summary.js';

test('accuracy is a dash when nobody fired, and it clamps above one', () => {
  assert.equal(accuracyRatio(0, 0), null);
  assert.equal(accuracyRatio(3, -1), null);
  assert.equal(accuracyRatio(0, 4), 0);
  assert.equal(accuracyRatio(1, 4), 0.25);
  assert.equal(accuracyRatio(8, 4), 1);
  assert.equal(formatAccuracy(null), '\u2014');
  assert.equal(formatAccuracy(0.256), '26%');
  assert.equal(formatMetres(0), '\u2014');
  assert.equal(formatMetres(60.4), '60 m');
});

test('MVP tie breaks are damage, then fewer deaths, then the lower id', () => {
  const rows = [
    { id: 3, name: 'Cee', k: 4, d: 1, dmg: 100 },
    { id: 2, name: 'Bee', k: 4, d: 2, dmg: 300 },
    { id: 1, name: 'Aye', k: 4, d: 0, dmg: 100 },
  ];
  const byDmg = pickMvp(rows);
  assert.equal(byDmg.id, 2);
  assert.equal(byDmg.reason, 'Tied on 4 kills, most damage');
  const noDmgEdge = [
    { id: 5, name: 'High', k: 2, d: 9, dmg: 10 },
    { id: 4, name: 'Low', k: 2, d: 1, dmg: 10 },
  ];
  const byDeath = pickMvp(noDmgEdge);
  assert.equal(byDeath.id, 4);
  assert.equal(byDeath.reason, 'Tied on 2 kills, fewer deaths');
  const full = [
    { id: 8, name: 'Late', k: 3, d: 1, dmg: 40 },
    { id: 6, name: 'Early', k: 3, d: 1, dmg: 40 },
  ];
  const tied = pickMvp(full);
  assert.equal(tied.id, 6);
  assert.equal(tied.reason, 'Tied on 3 kills');
  const solo = pickMvp([{ id: 1, name: 'Ace', k: 7, d: 2, dmg: 50 }]);
  assert.equal(solo.reason, 'Highest score (7 kills)');
  assert.deepEqual(pickMvp([]), { id: 0, name: '', reason: 'No score yet', score: 0 });
});

test('duel MVP uses the round score and its own unit word', () => {
  const mvp = pickMvp([
    { id: 1, name: 'YOU', score: 3, k: 2, d: 1, dmg: 80, unit: 'rounds' },
    { id: 2, name: 'SOLDIER', score: 3, k: 1, d: 2, dmg: 40, unit: 'rounds' },
  ], 'rounds');
  assert.equal(mvp.id, 1);
  assert.equal(mvp.reason, 'Tied on 3 rounds, most damage');
  const ahead = pickMvp([
    { id: 1, name: 'YOU', score: 5, k: 3, d: 2, dmg: 10, unit: 'rounds' },
    { id: 2, name: 'SOLDIER', score: 3, k: 2, d: 3, dmg: 90, unit: 'rounds' },
  ], 'rounds');
  assert.equal(ahead.reason, 'Highest score (5 rounds)');
  const one = pickMvp([{ id: 1, name: 'YOU', score: 1, k: 1, d: 0, dmg: 10, unit: 'rounds' }], 'rounds');
  assert.equal(one.reason, 'Highest score (1 round)');
});

test('top three keeps a short list and a missing side stays empty', () => {
  const rows = [
    { id: 1, team: 0, name: 'A', k: 1, d: 0 },
    { id: 2, team: 0, name: 'B', k: 5, d: 1 },
    { id: 3, team: 0, name: 'C', k: 5, d: 2 },
    { id: 4, team: 0, name: 'D', k: 4, d: 0 },
    { id: 5, team: 0, name: 'E', k: 0, d: 3 },
  ];
  const top = topThree(rows, 0);
  assert.deepEqual(top.map((r) => r.id), [2, 3, 4]);
  assert.deepEqual(topThree(rows, 1), []);
  assert.equal(topThree([{ id: 1, team: 0, name: 'Only', k: 1, d: 0 }], 0).length, 1);
});

test('the summary uses a dash for zero shots and keeps medal counts in priority order', () => {
  const model = buildSummary({
    snap: { kills: 2, deaths: 4, shots: 0, hits: 0, heads: 1, dealt: 40, longest: 0, bestStreak: 2, medals: { HEADSHOT: 2, FIRST_BLOOD: 1, CLOSE: 0 } },
    rows: [
      { id: 1, name: 'YOU', team: 0, k: 9, d: 9, dmg: 40 },
      { id: 2, name: 'Red', team: 1, k: 3, d: 1, dmg: 10 },
    ],
    myId: 1,
    unit: 'kills',
  });
  assert.equal(model.you.kills, 2);
  assert.equal(model.you.deaths, 4);
  assert.equal(model.you.accuracy, null);
  assert.equal(model.you.accuracyText, '\u2014');
  assert.equal(model.you.longestText, '\u2014');
  assert.equal(model.you.damage, 40);
  assert.deepEqual(medalChips(model.medals.reduce((b, c) => ({ ...b, [c.id]: c.count }), {})).map((c) => c.id), ['FIRST_BLOOD', 'HEADSHOT']);
  assert.equal(model.mvp.id, 1);
  assert.equal(model.teams.length, 2);
  assert.equal(model.teams[1].rows[0].name, 'Red');
});

test('without a snapshot, zero accuracy stays a dash and a positive one is kept', () => {
  const none = buildSummary({ rows: [{ id: 1, name: 'YOU', k: 0, d: 0, acc: 0 }], myId: 1 });
  assert.equal(none.you.accuracy, null);
  const some = buildSummary({ rows: [{ id: 1, name: 'YOU', k: 1, d: 0, acc: 0.5, dmg: 12, heads: 1 }], myId: 1 });
  assert.equal(some.you.accuracy, 0.5);
  assert.equal(some.you.headshots, 1);
  assert.equal(some.teams, null);
});
