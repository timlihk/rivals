// Award selection rules (src/matchend_awards.js): max 2 per player, friendly names EN/ZH,
// deterministic tie-breaks, bots included, and true positive awards for struggling beginners.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickAwards } from '../src/matchend_awards.js';
import { MATCHEND } from '../src/config_matchend.js';

const row = (over) => ({
  id: 1, name: 'PLAYER', team: 0, bot: false, me: false,
  k: 0, d: 0, a: 0, shots: 0, hits: 0, acc: null, heads: 0, dmg: 0,
  longest: 0, bestStreak: 0, aliveS: 0, cap: 0, def: 0, holdS: 0,
  ...over,
});

test('no player ever gets more than two awards, and a runner-up is never falsely crowned in a stat they lost', () => {
  const rows = [
    row({ id: 1, name: 'SUPER', me: true, k: 20, d: 1, a: 8, shots: 40, hits: 36, acc: 0.9, heads: 12, dmg: 2200, longest: 95, bestStreak: 11, aliveS: 300, cap: 5, def: 4, holdS: 120 }),
    row({ id: 100, name: 'ACE', bot: true, team: 1, k: 3, d: 8, a: 1, shots: 30, hits: 9, acc: 0.3, heads: 1, dmg: 350, longest: 25, bestStreak: 2, aliveS: 180 }),
  ];
  const res = pickAwards(rows, { mode: 'hold', localId: 1, lang: 'en' });
  const counts = {};
  for (const aw of res.awards) {
    counts[aw.playerId] = (counts[aw.playerId] || 0) + 1;
    assert.ok(aw.title.length > 0, 'award has friendly title');
    assert.ok(aw.proof.length > 0, 'award has stat proof');
  }
  for (const [pid, n] of Object.entries(counts)) {
    assert.ok(n <= MATCHEND.maxAwardsPerPlayer, `player ${pid} got ${n} > ${MATCHEND.maxAwardsPerPlayer}`);
  }
  assert.equal(counts[1], 2, 'dominant player capped at 2');
  assert.equal(counts[100] || 0, 0, 'runner-up bot is not falsely crowned in stats it lost');
});

test('a struggling beginner with 0 kills still receives a true, positive award', () => {
  // Case A: player landed a few hits and dealt chip damage, 0 kills, 7 deaths
  const rowsA = [
    row({ id: 1, name: 'ADA', team: 0, k: 12, d: 2, a: 3, shots: 40, hits: 22, acc: 0.55, heads: 4, dmg: 1300, longest: 58, bestStreak: 5, aliveS: 210 }),
    row({ id: 2, name: 'BEN', team: 0, me: true, k: 0, d: 7, a: 0, shots: 24, hits: 4, acc: 4 / 24, heads: 0, dmg: 95, longest: 0, bestStreak: 0, aliveS: 80 }),
    row({ id: 100, name: 'BLAZE', team: 1, bot: true, k: 8, d: 5, a: 2, shots: 50, hits: 20, acc: 0.4, heads: 2, dmg: 900, longest: 44, bestStreak: 3, aliveS: 170 }),
    row({ id: 101, name: 'HAWK', team: 1, bot: true, k: 6, d: 7, a: 1, shots: 45, hits: 14, acc: 14 / 45, heads: 1, dmg: 650, longest: 30, bestStreak: 2, aliveS: 140 }),
  ];
  const resA = pickAwards(rowsA, { mode: 'tdm', localId: 2, lang: 'en' });
  const kidAwardsA = resA.byPlayer[2] || [];
  assert.equal(kidAwardsA.length, 1, 'struggling local player gets a positive award');
  assert.equal(kidAwardsA[0].encouraging, true);
  assert.match(kidAwardsA[0].proof, /4|95/, 'proof cites real hits or damage');

  // Case B: player fired shots but missed everything (0 kills, 0 hits, 0 dmg, 5 deaths)
  const rowsB = [
    row({ id: 1, name: 'ADA', team: 0, k: 10, d: 1, shots: 30, hits: 15, acc: 0.5, dmg: 1000, longest: 40, bestStreak: 4, aliveS: 180 }),
    row({ id: 2, name: 'BEN', team: 0, me: true, k: 0, d: 5, shots: 12, hits: 0, acc: 0, dmg: 0, aliveS: 60 }),
    row({ id: 100, name: 'ACE', team: 1, bot: true, k: 6, d: 5, shots: 30, hits: 10, acc: 1 / 3, dmg: 600, longest: 32, bestStreak: 3, aliveS: 140 }),
  ];
  const resB = pickAwards(rowsB, { mode: 'tdm', localId: 2, lang: 'en' });
  const kidAwardsB = resB.byPlayer[2] || [];
  assert.equal(kidAwardsB.length, 1);
  assert.equal(kidAwardsB[0].id, 'boldFighter');
  assert.match(kidAwardsB[0].proof, /12/, 'cites real shot count');

  // Case C: player fired 0 shots, 0 kills, died 4 times -> Never Gave Up
  const rowsC = [
    row({ id: 1, name: 'ADA', team: 0, k: 10, d: 0, shots: 20, hits: 12, acc: 0.6, dmg: 1000, longest: 50, bestStreak: 10, aliveS: 150 }),
    row({ id: 2, name: 'BEN', team: 0, me: true, k: 0, d: 4, shots: 0, hits: 0, acc: null, dmg: 0, aliveS: 8 }),
    row({ id: 100, name: 'ACE', team: 1, bot: true, k: 4, d: 10, shots: 20, hits: 8, acc: 0.4, dmg: 400, longest: 20, bestStreak: 2, aliveS: 100 }),
  ];
  const resC = pickAwards(rowsC, { mode: 'tdm', localId: 2, lang: 'zh' });
  const kidAwardsC = resC.byPlayer[2] || [];
  assert.equal(kidAwardsC.length, 1);
  assert.equal(kidAwardsC[0].id, 'neverGaveUp');
  assert.ok(/[\u4e00-\u9fff]/.test(kidAwardsC[0].title), 'Chinese award title rendered');
  assert.ok(/[\u4e00-\u9fff]/.test(kidAwardsC[0].proof), 'Chinese award proof rendered');
});

test('picks classic named awards accurately (Sharpest Shooter, Most Helpful, Longest Shot, Survivor)', () => {
  const rows = [
    row({ id: 1, name: 'SHARP', team: 0, me: true, k: 5, d: 3, a: 1, shots: 20, hits: 15, acc: 0.75, heads: 1, dmg: 520, longest: 22, bestStreak: 2, aliveS: 120 }),
    row({ id: 2, name: 'HELPER', team: 0, k: 3, d: 2, a: 7, shots: 20, hits: 6, acc: 0.3, heads: 0, dmg: 410, longest: 18, bestStreak: 1, aliveS: 150 }),
    row({ id: 100, name: 'SNIPER', team: 1, bot: true, k: 6, d: 4, a: 0, shots: 20, hits: 10, acc: 0.5, heads: 2, dmg: 600, longest: 88, bestStreak: 3, aliveS: 110 }),
    row({ id: 101, name: 'TANK', team: 1, bot: true, k: 2, d: 1, a: 1, shots: 20, hits: 5, acc: 0.25, heads: 0, dmg: 220, longest: 15, bestStreak: 1, aliveS: 235 }),
  ];
  const res = pickAwards(rows, { mode: 'tdm', localId: 1, lang: 'en' });
  const byId = Object.fromEntries(res.awards.map((a) => [a.id, a]));
  assert.equal(byId.sharpShooter?.playerId, 1);
  assert.equal(byId.mostHelpful?.playerId, 2);
  assert.equal(byId.longestShot?.playerId, 100);
  assert.equal(byId.survivor?.playerId, 101);
});

test('accuracy award requires minimum shots unless nobody met the threshold', () => {
  const rows = [
    row({ id: 1, name: 'LUCKY1', shots: 1, hits: 1, acc: 1.0, dmg: 25, aliveS: 60 }),
    row({ id: 2, name: 'STEADY', shots: 15, hits: 10, acc: 10 / 15, dmg: 400, aliveS: 120 }),
  ];
  const res = pickAwards(rows, { mode: 'duel', localId: 1, lang: 'en' });
  const sharp = res.awards.find((a) => a.id === 'sharpShooter');
  assert.equal(sharp?.playerId, 2, '10/15 beats 1/1 under minShotsAccuracy');
});

test('Hold mode includes Point Keeper award when objective stats exist', () => {
  const rows = [
    row({ id: 1, name: 'CAPPER', team: 0, me: true, k: 2, d: 3, shots: 10, hits: 3, acc: 0.3, dmg: 200, cap: 4, def: 3, holdS: 92, aliveS: 150 }),
    row({ id: 100, name: 'FRAGGER', team: 1, bot: true, k: 12, d: 2, shots: 30, hits: 18, acc: 0.6, dmg: 1200, longest: 45, bestStreak: 5, cap: 0, def: 0, holdS: 5, aliveS: 190 }),
  ];
  const res = pickAwards(rows, { mode: 'hold', localId: 1, lang: 'en' });
  const keeper = res.awards.find((a) => a.id === 'pointKeeper');
  assert.equal(keeper?.playerId, 1);
  assert.match(keeper.proof, /4/);
});

test('empty roster returns empty awards safely without throwing', () => {
  const res = pickAwards([], { mode: 'tdm', localId: 1, lang: 'en' });
  assert.deepEqual(res.awards, []);
  assert.deepEqual(res.byPlayer, {});
});
