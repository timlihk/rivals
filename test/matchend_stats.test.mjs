// Pure match-end stats tracking and formatting (src/matchend_stats.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTracker, noteTrackHit, noteTrackShot, noteTrackKill, noteTrackAlive,
  formatAcc, formatDist, formatDuration, formatInt, normalizeRow, sortBoardRows,
} from '../src/matchend_stats.js';

const deepFreeze = (o) => {
  if (o && typeof o === 'object') {
    Object.values(o).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
};

test('tracker records assists within the assist window, clears on death, and never mutates', () => {
  let s = deepFreeze(createTracker());
  // Player 2 and Player 3 hurt victim 100 on life 1; Player 2 hurts at t=10, Player 3 at t=16
  s = noteTrackHit(s, { victim: 100, shooter: 2, life: 1, time: 10, dmg: 35, head: false, hostile: true });
  s = noteTrackHit(s, { victim: 100, shooter: 3, life: 1, time: 16, dmg: 25, head: false, hostile: true });
  // Player 1 kills victim 100 at t=22 -> Player 2 is 12s old (expired for 10s window), Player 3 is 6s old (assist!)
  s = noteTrackKill(s, {
    victim: 100, shooter: 1, life: 1, time: 22, distM: 42.6, hostile: true,
    teamOf: (id) => (id < 100 ? 0 : 1), assistWindowS: 10,
  });
  assert.equal(s.kills[1], 1);
  assert.equal(s.deaths[100], 1);
  assert.equal(s.assists[3], 1);
  assert.equal(s.assists[2] || 0, 0, 'expired hit does not credit assist');
  assert.equal(s.assists[1] || 0, 0, 'killer never gets an assist on own kill');
  assert.equal(s.longest[1], 43);
  assert.equal(s.bestStreak[1], 1);
  assert.equal(s.hurtBy[100], undefined, 'victim hurt log cleared on death');
});

test('tracker tracks best streak across multiple kills and resets current streak on death', () => {
  let s = deepFreeze(createTracker());
  const teamOf = (id) => (id === 1 ? 0 : 1);
  s = noteTrackKill(s, { victim: 100, shooter: 1, life: 1, time: 5, distM: 12, hostile: true, teamOf });
  s = noteTrackKill(s, { victim: 101, shooter: 1, life: 1, time: 8, distM: 71.2, hostile: true, teamOf });
  s = noteTrackKill(s, { victim: 100, shooter: 1, life: 2, time: 15, distM: 28, hostile: true, teamOf });
  assert.equal(s.streak[1], 3);
  assert.equal(s.bestStreak[1], 3);
  assert.equal(s.longest[1], 71);
  // Player 1 dies to 100
  s = noteTrackKill(s, { victim: 1, shooter: 100, life: 1, time: 20, distM: 18, hostile: true, teamOf });
  assert.equal(s.streak[1], 0);
  assert.equal(s.bestStreak[1], 3, 'best streak preserved after death');
  assert.equal(s.deaths[1], 1);
  // Player 1 gets 1 more kill: bestStreak stays 3
  s = noteTrackKill(s, { victim: 101, shooter: 1, life: 2, time: 25, distM: 10, hostile: true, teamOf });
  assert.equal(s.streak[1], 1);
  assert.equal(s.bestStreak[1], 3);
});

test('tracker ignores suicides and friendly hits for kills, streaks and assists', () => {
  let s = deepFreeze(createTracker());
  s = noteTrackHit(s, { victim: 2, shooter: 1, life: 1, time: 5, dmg: 20, hostile: false });
  assert.deepEqual(s.hurtBy, {});
  s = noteTrackKill(s, { victim: 1, shooter: 1, life: 1, time: 6, distM: 0, hostile: false });
  assert.equal(s.deaths[1], 1);
  assert.equal(s.kills[1] || 0, 0);
  assert.equal(s.streak[1] || 0, 0);
});

test('tracker counts shots, hits, damage and time alive', () => {
  let s = deepFreeze(createTracker());
  s = noteTrackShot(s, 100);
  s = noteTrackShot(s, 100);
  s = noteTrackHit(s, { victim: 1, shooter: 100, life: 1, time: 2, dmg: 28.4, head: true, hostile: true, recordHit: true, recordDmg: true });
  s = noteTrackAlive(s, [1, 100], 1.5);
  s = noteTrackAlive(s, [1], 2.0);
  assert.equal(s.shots[100], 2);
  assert.equal(s.hits[100], 1);
  assert.equal(s.heads[100], 1);
  assert.equal(Math.round(s.dmg[100]), 28);
  assert.equal(s.aliveS[1], 3.5);
  assert.equal(s.aliveS[100], 1.5);
  // invalid dt ignored
  assert.equal(noteTrackAlive(s, [1], 0), s);
  assert.equal(noteTrackAlive(s, [1], -1), s);
  assert.equal(noteTrackAlive(s, [1], NaN), s);
});

test('formatting helpers handle zero, missing, negative, and boundary inputs cleanly', () => {
  assert.equal(formatAcc(0, 0), '\u2014');
  assert.equal(formatAcc(0, 10), '0%');
  assert.equal(formatAcc(3, 8), '38%');
  assert.equal(formatAcc(12, 8), '100%');
  assert.equal(formatAcc(0, 0, 0.45), '45%');
  assert.equal(formatAcc(0, 0, 0), '\u2014');

  assert.equal(formatDist(0, 'en'), '\u2014');
  assert.equal(formatDist(-5, 'en'), '\u2014');
  assert.equal(formatDist(62.6, 'en'), '63 m');
  assert.equal(formatDist(62.6, 'zh'), '63\u7c73');

  assert.equal(formatDuration(null), '\u2014');
  assert.equal(formatDuration(NaN), '\u2014');
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(5.9), '0:05');
  assert.equal(formatDuration(125.2), '2:05');

  assert.equal(formatInt(0), '0');
  assert.equal(formatInt(420.6), '421');
  assert.equal(formatInt(NaN), '\u2014');
});

test('normalizeRow and sortBoardRows produce clean deterministic order', () => {
  const rows = [
    normalizeRow({ id: 101, name: 'ACE', team: 0, bot: true, k: 4, d: 2, dmg: 410 }),
    normalizeRow({ id: 2, name: 'IVY', team: 0, bot: false, k: 4, d: 1, dmg: 390 }),
    normalizeRow({ id: 1, name: 'ADA', team: 0, bot: false, k: 4, d: 1, dmg: 450, shots: 20, hits: 10 }),
  ];
  assert.equal(rows[2].acc, 0.5);
  assert.equal(rows[0].a, 0);
  assert.equal(rows[0].aliveS, 0);
  const sorted = sortBoardRows(rows);
  assert.deepEqual(sorted.map((r) => r.id), [1, 2, 101]);
});
