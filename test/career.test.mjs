// The career's pure rules (src/career_rules.js, src/career_goals.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAREER, CAREER_MAPS, CAREER_MODES } from '../src/config_career.js';
import { emptyCareer, cleanCareer, cleanRun, starsFor, rankOf, applyMatch, STICKERS, MEDAL_IDS } from '../src/career_rules.js';
import { pickGoal, goalProgress, goalPool } from '../src/career_goals.js';
import { CAREER_TEXT } from '../src/text_career.js';
import { MEDAL_PRIORITY } from '../src/medal_rules.js';
import { MAP_ORDER } from '../src/maps.js';

const S = CAREER.stars;
const run = (o = {}) => ({ mode: 'tdm', map: 'pier', won: false, kills: 0, heads: 0, assists: 0, shots: 0, hits: 0, bestStreak: 0, medals: {}, wave: 0, cleared: 0, revives: 0, bosses: 0, humans: 1, goal: { id: 'kills', done: false }, ...o });

test('the lists the career keeps of its own match the game', () => {
  assert.deepEqual([...CAREER_MAPS], MAP_ORDER);
  assert.deepEqual([...MEDAL_IDS].sort(), [...MEDAL_PRIORITY].sort());
  assert.deepEqual([...CAREER_MODES], ['duel', 'tdm', 'hold', 'ctf', 'coop']);
});

test('ranks start at 0, rise strictly, and every rank and sticker has words in both languages', () => {
  assert.equal(CAREER.ranks[0].at, 0);
  for (let i = 1; i < CAREER.ranks.length; i++) assert.ok(CAREER.ranks[i].at > CAREER.ranks[i - 1].at);
  for (const lang of ['en', 'zh']) {
    for (const r of CAREER.ranks) assert.ok(CAREER_TEXT[lang]['career.rank.' + r.id], lang + ' rank ' + r.id);
    for (const s of STICKERS) { assert.ok(CAREER_TEXT[lang]['career.s.' + s.id], lang + ' sticker ' + s.id); assert.ok(CAREER_TEXT[lang]['career.h.' + s.id], lang + ' hint ' + s.id); }
    for (const m of CAREER_MODES) for (const id of goalPool(m, 99)) assert.ok(CAREER_TEXT[lang]['career.g.' + id], lang + ' goal ' + id);
    for (const id of ['play', 'win', 'kills', 'heads', 'assists', 'medals', 'waves', 'revives', 'bosses', 'goal']) assert.ok(CAREER_TEXT[lang]['career.p.' + id], lang + ' part ' + id);
  }
  assert.deepEqual(Object.keys(CAREER_TEXT.en).sort(), Object.keys(CAREER_TEXT.zh).sort());
  assert.equal(new Set(STICKERS.map((s) => s.id)).size, STICKERS.length);
});

test('a match always gives stars for playing; a loss with nothing else gives exactly that', () => {
  const g = starsFor(run());
  assert.deepEqual(g, { parts: [{ id: 'play', n: S.play }], total: S.play });
});

test('stars: every line is capped, the goal adds its bonus, a co-op run has a win line only for a won mission', () => {
  const g = starsFor(run({ won: true, kills: 500, heads: 500, assists: 500, medals: Object.fromEntries(MEDAL_IDS.map((id) => [id, 2])), goal: { id: 'kills', done: true } }));
  const by = Object.fromEntries(g.parts.map((p) => [p.id, p.n]));
  assert.equal(by.kills, S.killCap); assert.equal(by.heads, S.headCap); assert.equal(by.assists, S.assistCap); assert.equal(by.medals, S.medalCap);
  assert.equal(by.win, S.win); assert.equal(by.goal, S.goal);
  assert.ok(g.total <= S.matchCap);
  const c = starsFor(run({ mode: 'coop', won: false, cleared: 4, revives: 1, bosses: 1 }));
  assert.deepEqual(starsFor(run({ mode: 'coop', won: true, cleared: 10 })).parts.map((p) => p.id), ['play', 'win', 'waves']);
  assert.deepEqual(c.parts.map((p) => p.id), ['play', 'waves', 'revives', 'bosses']);
  assert.equal(c.total, S.play + 4 * S.wave + S.revive + S.boss);
  assert.equal(starsFor(run({ mode: 'tdm', cleared: 9, revives: 9, bosses: 9 })).total, S.play, 'wave lines only in co-op');
});

test('stars: nonsense in, nothing out', () => {
  for (const bad of [null, 'x', [], { kills: -5, heads: NaN, medals: 'no', cleared: 1e99, mode: 'weird' }]) {
    const g = starsFor(bad);
    assert.ok(Number.isInteger(g.total) && g.total >= S.play && g.total <= S.matchCap);
  }
  assert.equal(cleanRun({ shots: 3, hits: 99 }).hits, 3);
});

test('rankOf: the edges of each rank, and the last one', () => {
  assert.equal(rankOf(0).id, 'recruit'); assert.equal(rankOf(0).frac, 0);
  const second = CAREER.ranks[1];
  assert.equal(rankOf(second.at - 1).index, 0); assert.equal(rankOf(second.at).index, 1); assert.equal(rankOf(second.at).nextId, CAREER.ranks[2].id);
  const top = rankOf(1e9);
  assert.equal(top.index, CAREER.ranks.length - 1); assert.ok(top.last); assert.equal(top.frac, 1);
  assert.equal(rankOf(-4).index, 0); assert.equal(rankOf(NaN).index, 0);
});

test('applyMatch counts the match, leaves its input alone and reports a rank up', () => {
  const c0 = { ...emptyCareer(), stars: CAREER.ranks[1].at - 5 }, frozen = JSON.stringify(c0);
  const out = applyMatch(c0, run({ won: true, kills: 3 }));
  assert.equal(JSON.stringify(c0), frozen);
  assert.equal(out.career.matches, 1); assert.equal(out.career.wins, 1);
  assert.equal(out.career.stars, c0.stars + S.play + S.win + 3 * S.kill);
  assert.ok(out.rankUp); assert.equal(out.rank.index, 1); assert.equal(out.before.index, 0);
  assert.deepEqual(out.career.maps, { pier: 1 }); assert.deepEqual(out.career.modes, { tdm: 1 });
});

test('stickers: earned once, by what the match and the profile show', () => {
  const a = applyMatch(emptyCareer(), run({ won: true, heads: 5, humans: 2, medals: { DOUBLE: 1 }, goal: { id: 'heads', done: true } }));
  assert.deepEqual(a.stickers, ['firstMatch', 'firstWin', 'together', 'goal', 'sharp', 'double']);
  const b = applyMatch(a.career, run({ won: true, heads: 5, humans: 2, medals: { DOUBLE: 1 } }));
  assert.deepEqual(b.stickers, []);
  const c = applyMatch(b.career, run({ mode: 'coop', wave: 6, cleared: 5, revives: 1, bosses: 1 }));
  assert.deepEqual(c.stickers, ['wave3', 'wave5', 'lifesaver', 'boss']);
  assert.equal(c.career.bestWave, 6);
});

test('stickers: every map and every mode', () => {
  let c = emptyCareer(), got = [];
  for (const map of CAREER_MAPS) { const o = applyMatch(c, run({ map })); c = o.career; got.push(...o.stickers); }
  assert.ok(got.includes('explorer'));
  assert.ok(!got.includes('allModes'));
  for (const mode of CAREER_MODES) { const o = applyMatch(c, run({ mode })); c = o.career; got.push(...o.stickers); }
  assert.ok(got.includes('allModes'));
});

test('a stored profile is checked field by field', () => {
  assert.deepEqual(cleanCareer('not json'), emptyCareer());
  assert.deepEqual(cleanCareer({ v: 99, stars: 500 }), emptyCareer());
  const c = cleanCareer(JSON.stringify({ v: 1, stars: 1e12, matches: 3, wins: 9, bestWave: -2, totals: { kills: 'x', heads: 4 }, stickers: { firstWin: 1, hacked: 1, __proto__: 1 }, maps: { pier: 1, moon: 1 }, modes: [], medals: { DOUBLE: true } }));
  assert.equal(c.stars, CAREER.starsMax); assert.equal(c.wins, 3); assert.equal(c.bestWave, 0);
  assert.equal(c.totals.kills, 0); assert.equal(c.totals.heads, 4);
  assert.deepEqual(c.stickers, { firstWin: 1 }); assert.deepEqual(c.maps, { pier: 1 }); assert.deepEqual(c.modes, {}); assert.deepEqual(c.medals, { DOUBLE: 1 });
  const again = applyMatch(c, run()).career;
  assert.deepEqual(cleanCareer(JSON.stringify(again)), again, 'what is written reads back the same');
});

test('goals take turns and fit the mode', () => {
  for (const mode of CAREER_MODES) {
    const pool = goalPool(mode, 99), seen = new Set();
    for (let seq = 0; seq < pool.length; seq++) { const g = pickGoal({ mode, seq, bestWave: 99 }); seen.add(g.id); assert.ok(g.need >= 1, mode + ' ' + g.id); }
    assert.equal(seen.size, pool.length);
    assert.deepEqual(pickGoal({ mode, seq: pool.length, bestWave: 99 }), pickGoal({ mode, seq: 0, bestWave: 99 }));
  }
  assert.ok(!goalPool('coop', 0).includes('boss'), 'no leader goal before a leader has ever been met');
  assert.ok(goalPool('coop', CAREER.goal.bossFrom).includes('boss'));
  assert.ok(!goalPool('duel').includes('wave'));
  assert.equal(pickGoal({ mode: 'nonsense', seq: -3 }).id, goalPool('duel')[0]);
});

test('the co-op wave goal is one more than the best, inside its limits', () => {
  const at = (bestWave) => pickGoal({ mode: 'coop', seq: 0, bestWave }).need;
  assert.equal(pickGoal({ mode: 'coop', seq: 0 }).id, 'wave');
  assert.equal(at(0), CAREER.goal.waveMin); assert.equal(at(6), 7); assert.equal(at(999), CAREER.goal.waveMax);
});

test('goal progress: counts are reached at once, the win and the accuracy only at the end', () => {
  const kills = { id: 'kills', need: 3 };
  assert.deepEqual(goalProgress(kills, { kills: 2 }), { have: 2, need: 3, done: false });
  assert.deepEqual(goalProgress(kills, { kills: 7 }), { have: 3, need: 3, done: true });
  assert.ok(goalProgress({ id: 'double', need: 1 }, { medals: { TRIPLE: 1 } }).done);
  assert.ok(!goalProgress({ id: 'double', need: 1 }, { medals: { HEADSHOT: 4 } }).done);
  const win = { id: 'win', need: 1 };
  assert.ok(!goalProgress(win, { won: true }).done); assert.ok(goalProgress(win, { won: true, over: true }).done); assert.ok(!goalProgress(win, { won: false, over: true }).done);
  const acc = { id: 'accuracy', need: 30 };
  assert.equal(goalProgress(acc, { shots: 5, hits: 5, over: true }).done, false, 'too few shots');
  assert.equal(goalProgress(acc, { shots: 20, hits: 6 }).done, false, 'not before the end');
  assert.equal(goalProgress(acc, { shots: 20, hits: 6, over: true }).done, true);
  assert.equal(goalProgress(acc, { shots: 20, hits: 5, over: true }).done, false);
  assert.ok(goalProgress({ id: 'wave', need: 4 }, { wave: 4 }).done);
  assert.ok(goalProgress({ id: 'boss', need: 1 }, { bosses: 1 }).done);
  assert.deepEqual(goalProgress(null, {}), { have: 0, need: 0, done: false });
});
