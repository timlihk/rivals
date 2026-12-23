// Per-player team match stats (src/match_stats.js): damage tallies, the clients' 'ps' reports, the host's
// rows for 'end' / 'sc' and the boundary checks of both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAT_MAX, addDamage, countShot, countHit, shotTotals, psMsg, cleanPs, statRows, cleanStatRows, statsById, psChanged } from '../src/match_stats.js';
import { TEAM } from '../src/config_team.js';

const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };

test('addDamage credits the shooter, ignores self damage, bad ids and amounts, never mutates', () => {
  const t0 = deepFreeze({});
  const t1 = addDamage(t0, 3, 25);
  assert.deepEqual(t1, { 3: 25 });
  assert.deepEqual(t0, {});
  assert.deepEqual(addDamage(t1, 3, 10.5), { 3: 35.5 });
  assert.equal(addDamage(t1, 0, 10), t1, 'no shooter (a fall)');
  assert.equal(addDamage(t1, 3, 0), t1);
  assert.equal(addDamage(t1, 3, -4), t1);
  assert.equal(addDamage(t1, 3, NaN), t1);
  assert.equal(addDamage(t1, 3, Infinity), t1);
  assert.equal(addDamage(t1, 2.5, 10), t1);
  assert.equal(addDamage(t1, 3, 10, 3), t1, 'self damage (own rocket) is not credited');
  assert.deepEqual(addDamage(t1, 7, 10, 3), { 3: 25, 7: 10 });
});

test('countShot / countHit: one hit and one headshot at most per shot', () => {
  let s = deepFreeze({});
  s = countShot(s, 101);
  s = countHit(s, 101, false);
  s = countHit(s, 101, true);   // a second pellet of the same shot, on the head
  s = countHit(s, 101, true);
  assert.deepEqual(shotTotals(s, 101), { sh: 1, hi: 1, hd: 1 });
  s = countShot(s, 101);
  s = countHit(s, 101, false);
  s = countShot(s, 101);
  assert.deepEqual(shotTotals(s, 101), { sh: 3, hi: 2, hd: 1 });
  assert.deepEqual(shotTotals(s, 102), { sh: 0, hi: 0, hd: 0 });
  assert.deepEqual(shotTotals(countHit({}, 105, true), 105), { sh: 0, hi: 0, hd: 0 }, 'a hit with no shot counted (a charge thrown before the match) is ignored');
});

test('psMsg rounds, clamps hits to shots and lists the damage tally', () => {
  const m = psMsg({ sh: 10, hi: 12, hd: 13 }, { 3: 25.46, 101: 74.9, 0: 5 });
  assert.equal(m.t, 'ps');
  assert.equal(m.sh, 10); assert.equal(m.hi, 10); assert.equal(m.hd, 10);
  assert.deepEqual(m.dm, [[3, 25], [101, 75]]);
  assert.ok(JSON.stringify(m).length < 80, 'small');
});

test('psChanged: only a different report goes out', () => {
  const a = psMsg({ sh: 1, hi: 0, hd: 0 }, { 3: 10 }), b = psMsg({ sh: 1, hi: 0, hd: 0 }, { 3: 10 });
  assert.equal(psChanged(null, a), true);
  assert.equal(psChanged(a, b), false);
  assert.equal(psChanged(a, psMsg({ sh: 2, hi: 0, hd: 0 }, { 3: 10 })), true);
  assert.equal(psChanged(a, psMsg({ sh: 1, hi: 0, hd: 0 }, { 3: 11 })), true);
});

test('cleanPs: integers within bounds, unique shooters, capped list; else null', () => {
  assert.deepEqual(cleanPs({ sh: 10, hi: 4, hd: 1, dm: [[3, 20], [101, 5]] }), { sh: 10, hi: 4, hd: 1, dm: { 3: 20, 101: 5 } });
  assert.deepEqual(cleanPs({ sh: 0, hi: 0, hd: 0 }), { sh: 0, hi: 0, hd: 0, dm: {} });
  assert.deepEqual(cleanPs({ sh: 3, hi: 9, hd: 9, dm: [] }), { sh: 3, hi: 3, hd: 3, dm: {} }, 'hits clamped to shots');
  for (const bad of [null, 5, [], { sh: -1, hi: 0, hd: 0 }, { sh: 1.5, hi: 0, hd: 0 }, { sh: STAT_MAX + 1, hi: 0, hd: 0 }, { sh: 'a', hi: 0, hd: 0 },
    { sh: 1, hi: 0 }, { sh: 1, hi: 0, hd: 0, dm: 'x' }, { sh: 1, hi: 0, hd: 0, dm: [[3, -1]] }, { sh: 1, hi: 0, hd: 0, dm: [[3, NaN]] },
    { sh: 1, hi: 0, hd: 0, dm: [[3, 1], [3, 2]] }, { sh: 1, hi: 0, hd: 0, dm: [[0, 1]] }, { sh: 1, hi: 0, hd: 0, dm: [[3]] }, { sh: 1, hi: 0, hd: 0, dm: [[3, STAT_MAX + 1]] },
    { sh: 1, hi: 0, hd: 0, dm: Array.from({ length: TEAM.scRowsMax + 1 }, (_, i) => [i + 1, 1]) }]) {
    assert.equal(cleanPs(bad), null, JSON.stringify(bad));
  }
});

test('statRows: damage summed over the host and every report, shots from the shooter\'s owner', () => {
  const rows = statRows({
    ids: [1, 2, 3, 100],
    own: { 2: 30, 100: 12.4 },                 // the host's tally (its player and bots took these)
    shots: { 1: { sh: 20, hi: 8, hd: 2 }, 100: { sh: 15, hi: 5, hd: 0 } }, // the host's player and its bot
    reports: { 2: { sh: 30, hi: 10, hd: 3, dm: { 1: 50, 100: 25 } }, 3: { sh: 5, hi: 1, hd: 0, dm: { 1: 10.6 } } },
  });
  assert.deepEqual(rows, [[1, 61, 20, 8, 2], [2, 30, 30, 10, 3], [3, 0, 5, 1, 0], [100, 37, 15, 5, 0]]);
  assert.deepEqual(cleanStatRows(rows), rows, 'the host output passes its own check');
});

test('statRows: a reporter not in ids keeps its damage credited to the shooters, has no row itself', () => {
  const rows = statRows({ ids: [1], own: {}, shots: {}, reports: { 9: { sh: 3, hi: 1, hd: 0, dm: { 1: 40 } } } });
  assert.deepEqual(rows, [[1, 40, 0, 0, 0]]);
});

test('cleanStatRows: bounded integer rows, unique ids, hits <= shots; else null', () => {
  assert.deepEqual(cleanStatRows([[1, 10, 4, 6, 9]]), [[1, 10, 4, 4, 4]]);
  assert.deepEqual(cleanStatRows([]), []);
  for (const bad of [null, {}, [[1, 2, 3, 4]], [[1, -1, 0, 0, 0]], [[1, 1.5, 0, 0, 0]], [[0, 1, 1, 1, 1]], [[1, STAT_MAX + 1, 0, 0, 0]],
    [[1, 1, 1, 1, 1], [1, 2, 2, 2, 2]], [['1', 1, 1, 1, 1]], [[1, 1, 1, 1, Infinity]],
    Array.from({ length: TEAM.scRowsMax + 1 }, (_, i) => [i + 1, 0, 0, 0, 0])]) {
    assert.equal(cleanStatRows(bad), null, JSON.stringify(bad));
  }
});

test('statsById: damage, headshots and accuracy (0 with no shots)', () => {
  const s = statsById([[1, 61, 20, 8, 2], [3, 0, 0, 0, 0]]);
  assert.deepEqual(s[1], { dmg: 61, heads: 2, acc: 0.4 });
  assert.deepEqual(s[3], { dmg: 0, heads: 0, acc: 0 });
  assert.deepEqual(statsById(null), {});
});
