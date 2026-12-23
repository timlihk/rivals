// Network codec & boundary validation for host-synced match-end extended stats (src/matchend_net.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAM } from '../src/config_team.js';
import {
  packExtraRows, cleanExtraRows, extraById,
  packDuelEndRows, cleanDuelEndMsg, duelEndById,
} from '../src/matchend_net.js';

test('packExtraRows / cleanExtraRows / extraById round-trip cleanly and reject invalid inputs', () => {
  const tracker = {
    assists: { 1: 3, 100: 1 },
    longest: { 1: 64.4, 100: 29.8 },
    bestStreak: { 1: 5, 100: 2 },
    aliveS: { 1: 185.7, 100: 142.1 },
  };
  const holdBoard = { byId: { 1: { cap: 2, def: 1, time: 45.6 } } };
  const mx = packExtraRows({ ids: [100, 1], tracker, holdBoard });
  assert.deepEqual(mx, [
    [1, 3, 64, 5, 186, 2, 1, 46],
    [100, 1, 30, 2, 142, 0, 0, 0],
  ]);
  assert.deepEqual(cleanExtraRows(mx), mx);
  const by = extraById(mx);
  assert.deepEqual(by[1], { a: 3, longest: 64, bestStreak: 5, aliveS: 186, cap: 2, def: 1, holdS: 46 });

  for (const bad of [
    null, {}, 'x',
    [[1, 0, 0, 0, 0, 0, 0]], // too short
    [[1, 0, 0, 0, 0, 0, 0, 0, 0]], // too long
    [[0, 0, 0, 0, 0, 0, 0, 0]], // id 0
    [[1, -1, 0, 0, 0, 0, 0, 0]], // negative
    [[1, 1.5, 0, 0, 0, 0, 0, 0]], // float
    [[1, 0, 999999, 0, 0, 0, 0, 0]], // dist > max
    [[1, 0, 0, 0, 999999, 0, 0, 0]], // time > max
    [[1, 0, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0, 0]], // duplicate id
    Array.from({ length: TEAM.scRowsMax + 1 }, (_, i) => [i + 1, 0, 0, 0, 0, 0, 0, 0]),
  ]) {
    assert.equal(cleanExtraRows(bad), null, JSON.stringify(bad));
  }
});

test('packDuelEndRows / cleanDuelEndMsg / duelEndById validate strictly and clamp hits/heads', () => {
  const rows = packDuelEndRows({
    ids: [2, 1],
    tracker: { kills: { 1: 5, 2: 3 }, deaths: { 1: 3, 2: 5 }, longest: { 1: 48.2, 2: 21.9 }, bestStreak: { 1: 3, 2: 2 }, aliveS: { 1: 112.4, 2: 98.1 } },
    shots: { 1: { sh: 30, hi: 15, hd: 4 }, 2: { sh: 20, hi: 25, hd: 99 } },
    dmgByShooter: { 1: 520.4, 2: 310.6 },
  });
  assert.deepEqual(rows, [
    [1, 5, 3, 520, 30, 15, 4, 48, 3, 112],
    [2, 3, 5, 311, 20, 20, 20, 22, 2, 98],
  ]);
  const msg = cleanDuelEndMsg({ t: 'me', ts: 123456, rows, junk: 'drop' });
  assert.deepEqual(msg, { t: 'me', ts: 123456, rows });
  const by = duelEndById(msg.rows);
  assert.equal(by[1].acc, 0.5);
  assert.equal(by[2].heads, 20);

  for (const bad of [
    null,
    { t: 'me', rows }, // missing ts
    { t: 'me', ts: 1, rows: [] }, // empty
    { t: 'me', ts: 1, rows: [[1, 0, 0, 0, 0, 0, 0, 0, 0, 0], [2, 0, 0, 0, 0, 0, 0, 0, 0, 0], [3, 0, 0, 0, 0, 0, 0, 0, 0, 0]] }, // > 2 rows
    { t: 'me', ts: 1, rows: [[1, 0, 0, 0, 0, 0, 0, 0, 0]] }, // wrong len
    { t: 'me', ts: 1, rows: [[1, -1, 0, 0, 0, 0, 0, 0, 0, 0]] }, // negative
    { t: 'me', ts: 1, rows: [[1, 0, 0, 0, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0, 0, 0, 0]] }, // dup id
  ]) {
    assert.equal(cleanDuelEndMsg(bad), null, JSON.stringify(bad));
  }
});
